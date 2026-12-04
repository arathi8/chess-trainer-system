# 03 — Fluxos

## 3.1 Navegação entre telas

```mermaid
stateDiagram-v2
    [*] --> home
    home --> color_selection: Novo jogo
    home --> pgn_loader: Carregar PGN
    pgn_loader --> home: Voltar
    pgn_loader --> color_selection: PGN válido
    color_selection --> home: Cancelar
    color_selection --> game_training: cor escolhida (sem PGN)
    color_selection --> game_review: cor escolhida (com PGN)
    game_training --> color_selection: Novo jogo
    game_review --> color_selection: Novo jogo
    game_training --> home: logo
    game_review --> home: logo
    home --> repertoire_picker: Aprender repertório
    repertoire_picker --> home: fechar
    repertoire_picker --> repertoire: Começar treino (abertura + cor)
    repertoire --> repertoire_picker: Trocar abertura
    repertoire --> home: logo
    home --> profile: nome do usuário (logado)
    profile --> home: Voltar / Sair
    profile --> color_selection: abrir partida do histórico
    profile --> repertoire: treinar uma abertura do repertório

    state "game (mode=training)" as game_training
    state "game (mode=review)" as game_review
```

"Entrar" abre o `AuthModal` por cima da tela inicial; com login, a barra de amigos fica visível em todas as telas.

## 3.2 Ciclo de vida da partida de treino

```mermaid
stateDiagram-v2
    [*] --> EmAndamento
    state EmAndamento {
        [*] --> VezDoUsuario
        VezDoUsuario --> MotorPensando: onDrop válido<br/>(+ análise do lance em 2º plano)
        MotorPensando --> VezDoUsuario: /engine/move<br/>(+ análise do lance do motor em 2º plano)
    }
    EmAndamento --> Encerrada: isGameOver() ou Encerrar partida
    state Encerrada {
        [*] --> AguardandoAnalises: Promise.allSettled(pendentes)
        AguardandoAnalises --> ReanalisandoFalhas: lances do usuário sem análise
        ReanalisandoFalhas --> CalculandoEstatisticas: /report/stats
        ReanalisandoFalhas --> ReanalisandoOponente: em paralelo, só falhas
        CalculandoEstatisticas --> EstatisticasNaTela
        EstatisticasNaTela --> GerandoNarrativa: /coach/report
        GerandoNarrativa --> RelatorioCompleto
        GerandoNarrativa --> ErroNarrativa: LLM falhou / sem chave
        ErroNarrativa --> GerandoNarrativa: Gerar novamente
    }
```

Ao encerrar, com login, a partida é salva no histórico do perfil (`saveGame`). Depois de encerrada, ela aceita navegação, variantes e pedidos de explicação de lance (seção 3.6) a qualquer momento.

## 3.3 Novo jogo: um lance do usuário

Duas requisições independentes partem a cada lance do usuário: a resposta do motor (bloqueia o turno) e a classificação (segundo plano, não aparece na tela até o fim). Quando o lance do motor chega, ele também é classificado em segundo plano. Tudo isso fica no hook `useEngineGame`, que o play-out do repertório também usa (lá, só os lances do usuário são classificados): as análises pendentes ficam num conjunto, e o fim da partida espera por elas (`waitForAnalyses`).

```mermaid
sequenceDiagram
    autonumber
    actor U as Jogador
    participant GB as GameBoard
    participant API as FastAPI
    participant ES as engine_service
    participant SF as Stockfish

    U->>GB: arrasta ou clica (onDrop)
    GB->>GB: chess.js valida e aplica lance
    GB->>GB: useEngineGame.playUserMove (lance na árvore)

    par Resposta do motor
        GB->>API: POST /engine/move {fen depois, training:true}
        API->>ES: get_engine_move
        ES->>SF: analyse(MultiPV=3, depth=20)
        SF-->>ES: 3 candidatos
        alt lance ≤ 12 e melhor lance > 70% Win%
            ES->>ES: choose_lenient_move (grace)
        else
            ES->>ES: choose_varied_move (sorteio entre quase-iguais)
        end
        ES-->>API: (uci, grace_applied)
        API-->>GB: {engine_move, grace_applied}
        GB->>GB: aplica lance; se grace, guarda ply em lenient_plies
        GB-->>U: tabuleiro atualizado
        GB-)API: POST /engine/analysis (lance do motor, 2º plano)
    and Classificação em segundo plano
        GB->>API: POST /engine/analysis {fen antes, move}
        API->>ES: get_move_analysis
        ES->>SF: analyse(posição antes)
        ES->>SF: analyse(posição depois)
        ES->>ES: cp → Win% → delta → classificação
        API-->>GB: MoveAnalysis
        GB->>GB: setAnalysis no nó da árvore (classificação oculta)
    end
```

## 3.4 Fim da partida e relatório

```mermaid
sequenceDiagram
    autonumber
    participant GB as GameBoard
    participant API as FastAPI
    participant RS as report_service
    participant OS as openings_service
    participant LS as llm_service
    participant LLM as Provedor LLM

    GB->>GB: finishGame(termination)
    GB->>GB: aguarda análises pendentes (waitForAnalyses)
    GB->>API: analyseMoves(usuário) — reanalisa só os que falharam
    GB-)API: analyseMoves(oponente) — idem, em segundo plano (2 workers)

    Note over GB,OS: Etapa 1 — estatísticas (rápida, sem LLM)
    GB->>API: POST /report/stats {moves do usuário, pgn, total_user_moves}
    API->>RS: compute_game_stats(moves)
    RS->>RS: precisão, fases, error_tags, momentos-chave
    API->>OS: identify_opening(pgn, cor)
    OS->>OS: load_openings() (já pré-carregado na inicialização)
    API-->>GB: {stats}
    GB-->>GB: GameReport mostra estatísticas e badges
    GB->>GB: guarda ReportContext (stats, result, pgn, lenient_plies...)

    Note over GB,LLM: Etapa 2 — narrativa do treinador
    GB->>API: POST /coach/report {stats, result, termination, pgn, lenient_plies, imported, LLM}
    API->>LS: generate_game_report(stats, ...)
    LS->>RS: generate_report_prompt(stats)
    alt provider = "prompt"
        LS-->>API: prompt formatado
    else provedor LLM
        LS->>LLM: chat.completions(system + prompt)
        LLM-->>LS: Markdown
    end
    alt sucesso
        API-->>GB: {text}
    else sem chave / stats incompleto
        API-->>GB: HTTP 400 {detail}
    else erro do provedor
        API-->>GB: HTTP 502 {detail}
    end
    GB-->>GB: coach = {text} ou {error} + botões Configurar LLM / Gerar novamente
```

"Gerar novamente" reenvia apenas a etapa 2 a partir do `ReportContext` guardado; as estatísticas não são recalculadas.

## 3.5 Carregar PGN

```mermaid
sequenceDiagram
    autonumber
    actor U as Jogador
    participant LP as LoadPGNPage
    participant App
    participant CS as ColorSelector
    participant GB as GameBoard (review)
    participant API as FastAPI

    U->>LP: cola texto ou envia arquivo
    LP->>LP: chess.js loadPgn (validação)
    LP->>App: onPGNLoaded(pgn)
    App->>CS: "Com quais peças você jogou?"
    U->>CS: escolhe lado
    CS->>App: onSelectColor
    App->>App: carrega o PGN num Chess
    App->>GB: mode=review (GameBoard monta a árvore com treeFromGame)
    loop lances do usuário (fila, 2 workers)
        GB->>API: POST /engine/analysis
        API-->>GB: MoveAnalysis
        GB-->>U: "Analisando seus lances: X de Y"
    end
    GB-)API: lances do oponente em segundo plano
    GB->>API: POST /report/stats {moves do usuário, pgn}
    API-->>GB: {stats}
    GB->>API: POST /coach/report {stats, imported:true, result do cabeçalho}
    API-->>GB: {text}
```

## 3.6 Explicação de um lance

```mermaid
sequenceDiagram
    autonumber
    actor U as Jogador
    participant GB as GameBoard
    participant API as FastAPI
    participant LS as llm_service
    participant LLM as Provedor LLM

    U->>GB: clica num lance ou navega até ele
    GB->>GB: destaca as casas; painel do treinador acima do relatório
    U->>GB: "Avaliar lance selecionado"
    GB->>GB: move_analysis = análise guardada no nó<br/>mover = user | opponent
    GB->>API: POST /coach/move {move_analysis, mover, LLM}
    API->>LS: generate_move_evaluation
    LS->>LS: generate_prompt (instrução varia por mover)
    LS->>LLM: chat.completions
    LLM-->>LS: explicação
    API-->>GB: {text}
    GB-->>U: Markdown no painel, com os lances citados como links
```

## 3.7 Drill de repertório: lance do usuário

Tudo roda no navegador sobre a árvore carregada uma vez (`GET /api/repertoire/tree`); o backend só é chamado para avaliar um lance fora da teoria.

```mermaid
sequenceDiagram
    autonumber
    actor U as Jogador
    participant RT as RepertoireTrainer
    participant D as drill.ts
    participant API as FastAPI

    RT->>D: pickOpponentMove(nó, linhas concluídas)
    D-->>RT: resposta teórica (ponderada, prioriza linhas novas)
    U->>RT: arrasta peça
    RT->>D: classifyUserMove(nó, uci)
    alt lance teórico
        D-->>RT: theory + nó filho
        RT->>RT: avança; se fim de linha → line-complete
    else fora da teoria
        D-->>RT: off-book
        RT-->>U: modal "Sair da teoria?" + lances teóricos
        RT-)API: POST /engine/analysis (avaliação do lance)
        API-->>RT: classificação e avaliações
        alt Não
            U->>RT: seguir a teoria
            RT->>RT: desfaz, registra erro, dica (peça) → seta (lance)
        else Sim
            U->>RT: sair da teoria
            RT->>RT: mantém lance, registra desvio → playout
        end
    end
```

Depois da teoria (Sim no modal ou "Jogar a partir daqui" no fim da linha), a partida continua contra o Stockfish:

```mermaid
sequenceDiagram
    autonumber
    actor U as Jogador
    participant RT as RepertoireTrainer
    participant API as FastAPI

    opt vez do motor
        RT->>API: POST /engine/move {fen, training:true}
        API-->>RT: lance do Stockfish
    end
    loop até fim de jogo ou "Encerrar partida"
        U->>RT: lance
        RT-)API: POST /engine/analysis (2º plano)
        RT->>API: POST /engine/move
        API-->>RT: resposta
    end
    RT->>RT: aguarda análises pendentes
    RT->>API: POST /report/stats {lances do usuário fora da teoria, pgn}
    API-->>RT: precisão + contagens
```

"Por que esse lance?" (qualquer lance teórico da linha) e a apresentação da abertura seguem o mesmo padrão ancorado:

```mermaid
sequenceDiagram
    autonumber
    actor U as Jogador
    participant RT as RepertoireTrainer
    participant API as FastAPI
    participant RS as repertoire_service
    participant LS as llm_service

    U->>RT: seleciona um lance da teoria → "Por que esse lance?"
    Note over RT,API: Stockfish decide: o motor primeiro
    RT->>API: POST /engine/analysis {fen antes, lance}
    API-->>RT: MoveAnalysis (ou erro → segue sem ela)
    Note over RT,LS: LLM explica: o treinador com a análise pronta
    RT->>API: POST /coach/theory-move {name, color, moves (UCIs), move_analysis, LLM}
    API->>RS: theory_move_context(name, moves)
    RS-->>API: alternativas, respostas teóricas, variante
    API->>LS: generate_theory_move_explanation (prompt em português)
    LS-->>API: explicação (ou prompt, no modo somente prompt)
    API-->>RT: {text}
    RT-->>U: Markdown no painel (guardado em cache na sessão), lances citados como links
```

A apresentação da abertura segue o mesmo caminho: `POST /engine/position` na posição final da linha de referência e depois `POST /coach/opening-intro`.

## 3.8 Decisão do lance do motor

```mermaid
flowchart TD
    A["POST /engine/move"] --> B{"training?"}
    B -- não --> P["engine.play depth 20<br/>(lance mais forte)"]
    B -- sim --> C["analyse MultiPV=3, depth 20"]
    C --> D{"lance ≤ 12?"}
    D -- não --> V
    D -- sim --> E{"Win% do melhor lance > 70?"}
    E -- não --> V
    E -- sim --> F["candidatos com Win% ≥ 50"]
    F --> G{"algum ≤ 70?"}
    G -- sim --> H["joga o mais forte ≤ 70<br/>grace_applied = true"]
    G -- não --> I["joga o mais fraco dos sólidos<br/>grace_applied = true"]
    V{"melhor é mate a favor?"} -- sim --> M["joga o mate"]
    V -- não --> W["sorteia entre candidatos a até<br/>3,0 p.p. (lance ≤ 10) ou 1,5 p.p. do melhor"]
```

> Detalhe: se o lance leniente escolhido coincidir com o melhor, `grace_applied` fica `false` e o fluxo segue para a variedade.

## 3.9 Qual configuração de LLM o treinador usa

```mermaid
sequenceDiagram
    autonumber
    participant App
    participant H as useCoachSettings
    participant Tela as GameBoard / RepertoireTrainer
    participant API as FastAPI
    participant LS as llm_settings_service

    App->>API: login (token no localStorage)
    H->>API: GET /users/me/llm-settings
    API-->>H: {provider, model, base_url, has_api_key} (nunca a chave)
    H-->>Tela: coach.source = session (aba) | profile | null
    Tela->>API: POST /coach/... {dados, + LLM da aba se houver} + Bearer
    API->>LS: resolve_llm_settings(requisição, usuário)
    alt a requisição traz LLM
        LS-->>API: a da requisição (a aba tem prioridade)
    else nada na requisição e usuário logado com LLM salva
        LS-->>API: a salva (chave descriptografada só no servidor)
    else nada
        LS-->>API: provedor padrão sem chave → 400
    end
```

## 3.10 Idioma

```mermaid
sequenceDiagram
    autonumber
    actor U as Jogador
    participant L as useLanguage / i18n
    participant C as api/client
    participant API as FastAPI

    U->>L: PT | EN
    L->>L: i18n.changeLanguage (interface muda na hora; localStorage)
    opt logado
        L->>API: PATCH /users/me {language}
    end
    Note over C,API: em toda requisição seguinte
    C->>API: Accept-Language: en
    API->>API: request_language → answer_language("en")
    API-->>C: texto do treinador em inglês
    API-->>C: erro {code, params, detail}
    C-->>U: mensagem traduzida pelo código (errors.<code>)
```

Ao entrar (ou ao restaurar o login), o idioma salvo no perfil, se houver, é aplicado. O backend nunca lê o idioma do banco para responder: ele vem sempre da requisição.

**Textos do treinador já na tela** (`402e676`): cada texto (relatório, explicação de lance, apresentação da abertura, "por que esse lance?") é guardado por idioma em `useCoachTexts`. Ao trocar de idioma, só os painéis visíveis pedem tradução, uma vez; os outros, quando forem abertos. Voltar a um idioma já pedido não chama a LLM. Enquanto traduz, o texto antigo continua com "Traduzindo..."; se falhar, ele fica e aparece "Tentar de novo". É uma tradução, não uma resposta nova: o conteúdo é o mesmo que o usuário já leu.

```mermaid
sequenceDiagram
    autonumber
    actor U as Jogador
    participant T as useCoachTexts
    participant V as CoachTextView (painel na tela)
    participant API as FastAPI
    participant LLM as Provedor LLM

    Note over T: cada texto guardado por idioma: {pt, en}
    U->>V: troca PT → EN
    V->>T: view(key): sem texto em EN
    alt texto em EN já pedido antes
        T-->>V: mostra o guardado, sem requisição
    else ainda não existe
        V->>T: translate(key)
        T->>API: POST /coach/translate {text em PT} (Accept-Language: en)
        API->>LLM: prompt de tradução (Markdown e lances em PGN intactos)
        LLM-->>API: texto em EN
        API-->>T: {text}
        T-->>V: guarda em EN e mostra
    end
```
