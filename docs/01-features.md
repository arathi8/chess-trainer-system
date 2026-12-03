# 01 — Catálogo de features

Funcionalidades extraídas da leitura do código. Cada item indica onde está implementado e os parâmetros que governam o comportamento.

## Visão geral

```mermaid
mindmap
  root((Chess Trainer))
    Novo jogo
      Escolha de cor
      Partida de treino vs Stockfish
        Modo leniente na abertura
        Variedade de lances
      Análise contínua dos dois lados
      Feedback oculto até o fim
      Encerrar partida
    Carregar PGN
      Colar texto ou upload
      Escolha do lado jogado
      Análise automática em lote
    Análise
      Classificação de lances
      Precisão por lance e por fase
      Temas táticos dos erros
      Abertura e desvio da teoria
      Momentos-chave
    Navegação
      Botões e teclado
      Variantes na análise
      Mover clicando
    Treinador LLM
      Relatório pós-partida
      Explicação de lance do usuário
      Explicação de lance do oponente
      Lances citados viram links
      Modo somente prompt
    Aprender repertório
      Catálogo Lichess
      Árvore de teoria
      Drill e partida a partir da posição
    Conta e perfil
      Cadastro e login
      Histórico de partidas
      Amigos e presença
      Configuração de LLM salva
    Idioma
      Português e inglês
      Seletor e perfil
      Treinador no idioma escolhido
      Tradução dos textos já na tela
    Configuração
      BYOK por provedor
      Catálogo de provedores do backend
    Ferramentas
      CLI de análise
      Testes pytest
      Pré-carga das aberturas
```

---

## F1. Tela inicial

- Três caminhos: **Novo jogo**, **Carregar PGN** e **Aprender repertório** ([LandingPage.tsx](../frontend/src/components/LandingPage.tsx)), além de **Entrar** (ou o atalho para o perfil, com login).
- Navegação entre telas controlada por um estado `screen` em [App.tsx](../frontend/src/App.tsx) (ver [03-fluxos.md](03-fluxos.md), 3.1).

## F2. Escolha de cor

- Modal reutilizado nos dois fluxos ([ColorSelector.tsx](../frontend/src/components/ColorSelector.tsx)).
- Em **Novo jogo**: "com qual cor você quer jogar". Em **PGN importado**: "com quais peças você jogou" — define quais lances são do usuário e serão analisados no relatório.
- Tabuleiro é orientado conforme a cor escolhida.

## F3. Partida de treino contra o Stockfish

Implementado em [GameBoard.tsx](../frontend/src/components/GameBoard.tsx) (modo `training`) e [engine_service.py](../backend/app/services/engine_service.py) (`get_engine_move`).

- O usuário move peças arrastando ou clicando na peça e depois na casa (desde `3cfb08a`, com as casas possíveis marcadas); `chess.js` valida o lance localmente antes de qualquer chamada ao servidor. Promoção é sempre para dama.
- Se o usuário joga de pretas, o motor faz o primeiro lance automaticamente.
- O motor responde via `POST /api/engine/move` com `training: true`, profundidade 20.
- **Modo leniente (grace)** — nos primeiros `GRACE_FULLMOVES = 12` lances, se o melhor lance do motor levaria a sua chance de vitória acima de `GRACE_WIN_CAP = 70%`, ele escolhe o candidato mais forte que fique entre `GRACE_WIN_FLOOR = 50%` e 70%. Objetivo: não punir de imediato os erros iniciais de quem está aprendendo, sem nunca entregar a partida. Quando isso acontece, o lance do usuário é marcado (`lenient_plies`) e o relatório avisa que aquele erro era real.
- **Variedade** — para não repetir sempre a mesma linha, o motor sorteia entre os candidatos (MultiPV = 3) cuja chance de vitória esteja a até 3,0 p.p. do melhor (até o lance 10) ou 1,5 p.p. (depois). Mate forçado é sempre jogado.
- **Análise contínua, feedback oculto** — cada lance, do usuário *e* do motor, é classificado em segundo plano assim que é jogado (enquanto o usuário pensa no próximo). Durante a partida não aparecem badges nem análise; o painel informa que o sistema está avaliando o nível do jogador. Tudo é revelado no fim.
- **Fim de partida** — detectado automaticamente (xeque-mate, afogamento, tripla repetição, material insuficiente, empate) ou pelo botão **Encerrar partida** (abandono), que pede confirmação num diálogo do próprio app (`095e1cc`).
- Com login, a partida terminada vai para o histórico do perfil (F16).

## F4. Classificação de lances (motor)

[engine_service.py](../backend/app/services/engine_service.py) — `get_move_analysis` e `get_move_classification`. Exposto em `POST /api/engine/analysis`.

1. Stockfish avalia a posição **antes** e **depois** do lance (profundidade 20 cada).
2. A avaliação em centipawns, do ponto de vista de quem jogou, é convertida em probabilidade de vitória por uma sigmoide (mesma curva usada pelo Lichess):
   `Win% = 50 + 50 · (2 / (1 + e^(−0,00368208·cp)) − 1)`; mate vale ±10000 cp.
3. `delta = max(0, Win%_antes − Win%_depois)` é a perda de chance de vitória causada pelo lance.

| Classificação | Regra | Badge |
|---|---|---|
| Best Move | lance igual ao 1º lance da linha principal do Stockfish | `!` |
| Good Move | delta ≤ 5 | `★` |
| Inaccuracy | 5 < delta ≤ 12 | `?!` |
| Mistake | 12 < delta ≤ 25 | `?` |
| Blunder | delta > 25 | `??` |

Quando cada lance é classificado:

| Situação | Lances do usuário | Lances do oponente |
|---|---|---|
| Partida de treino | em segundo plano, logo após o lance | em segundo plano, logo após o lance do motor (desde `2247f0c`) |
| Fim da partida de treino | só os que falharam são reanalisados | só os que falharam são reanalisados, em paralelo com o relatório |
| PGN importado | em lote, com barra de progresso, antes do relatório | em lote, em segundo plano, depois que o relatório começa |

As classificações dos dois lados colorem os lances do histórico (com o glifo da classificação, `a0ffa0f`) e permitem pedir a explicação de qualquer lance.

## F5. Importação de PGN

[LoadPGNPage.tsx](../frontend/src/components/LoadPGNPage.tsx), [App.tsx](../frontend/src/App.tsx), [GameBoard.tsx](../frontend/src/components/GameBoard.tsx) (modo `review`).

- PGN colado em texto ou carregado de arquivo `.pgn`/`.txt`; validado com `chess.js` antes de avançar.
- O histórico é reconstruído lance a lance; nomes dos jogadores vêm dos cabeçalhos `White`/`Black`.
- A partida já começa no estado "encerrada": todos os lances do usuário são analisados automaticamente com **concorrência 2** e barra de progresso ("Analisando seus lances: X de Y"), depois o relatório é gerado (`imported: true`), e em paralelo os lances do oponente são classificados.

## F6. Relatório pós-partida

Cálculo em [report_service.py](../backend/app/services/report_service.py) e [openings_service.py](../backend/app/services/openings_service.py); exibição em [GameReport.tsx](../frontend/src/components/GameReport.tsx).

Exige pelo menos 3 lances analisados do usuário. Desde o commit `2ab6da0`, é dividido em **duas requisições sequenciais**, para que as estatísticas apareçam na tela sem esperar a LLM:

1. `POST /api/report/stats` — parte determinística, rápida, sem LLM. Assim que responde, a tela mostra estatísticas e classificações.
2. `POST /api/coach/report` — recebe as estatísticas já calculadas e devolve só a narrativa do treinador. O botão **Gerar novamente** reenvia apenas esta requisição.

**a) Estatísticas determinísticas (`/api/report/stats`)**

| Métrica | Como é calculada |
|---|---|
| Precisão por lance | Fórmula do Lichess: `103,1668·e^(−0,04354·delta) − 3,1669`, limitada a [0, 100] |
| Precisão média | Média das precisões dos lances analisados |
| Contagem por classificação | Best / Good / Inaccuracy / Mistake / Blunder |
| Fase do jogo | `endgame` se material não-peão total ≤ 26; `opening` até o lance 10; senão `middlegame` |
| Estatísticas por fase | Lances, precisão e erros em abertura, meio-jogo e final |
| Temas táticos dos erros | `hung_piece`, `missed_capture`, `missed_check`, `missed_mate`, `allowed_mate`, `walked_into_tactic` — calculados com `python-chess` a partir das posições e da linha do Stockfish |
| Momentos-chave | Os 3 erros com maior perda de Win%, com FEN, melhor lance, linha ideal e refutação |
| Abertura | ECO + nome, linha de referência, lances dentro da teoria, onde e por quem a partida saiu da teoria e quais lances teóricos existiam |

**b) Narrativa do treinador (`/api/coach/report`, LLM)** em 6 seções fixas: avaliação geral (faixa de nível, sem Elo), abertura e teoria (com recomendações de estudo), pontos fortes, pontos a melhorar (citando lances), orientações de treino e explicação dos momentos-chave. O prompt proíbe inventar lances fora dos dados.

Se a LLM falhar ou não estiver configurada, `/api/coach/report` responde com erro HTTP (400 sem configuração, 502 erro do provedor), as estatísticas já exibidas continuam na tela e o painel oferece **Configurar LLM** e **Gerar novamente**.

Os momentos-chave são clicáveis e levam o tabuleiro para a posição anterior ao erro.

## F7. Explicação de lance pelo treinador

Endpoint `POST /api/coach/move`; prompt em `generate_prompt` ([llm_service.py](../backend/app/services/llm_service.py)). O painel ([MoveCoachPanel.tsx](../frontend/src/components/MoveCoachPanel.tsx)) é o mesmo do "por que esse lance?" do repertório; muda só a pergunta.

- Disponível após o fim da partida. Ao selecionar um lance classificado (clicando no histórico ou navegando), o painel do treinador aparece acima do relatório (`5cdcc58`, `9395507`) com **Avaliar lance selecionado**.
- Vale para qualquer lance, seu ou do oponente, inclusive de uma variante criada na análise.
- O prompt inclui FEN antes/depois, melhor lance, avaliação, profundidade, linha principal, classificação e delta.
- Muda conforme quem jogou (`mover`):
  - `user`: compara o lance jogado com o melhor lance.
  - `opponent`: explica a ideia do oponente e diz como o usuário pode punir o erro ou se defender da ameaça.

## F8. Navegação e variantes

Desde `enhance-board-navigation` (PR #5), em [GameBoard.tsx](../frontend/src/components/GameBoard.tsx), [MoveList.tsx](../frontend/src/components/MoveList.tsx), [BoardControls.tsx](../frontend/src/components/BoardControls.tsx) e [moveTree.ts](../frontend/src/moveTree.ts):

- A partida é uma árvore de lances com cursor (`39afe66`). Clicar num lance mostra a posição; os botões e o teclado navegam: ← / → lance anterior e próximo, ↑ / Home início, ↓ / End fim da linha.
- **Variantes** (`d4abddb`): depois da partida, jogar um lance numa posição anterior cria uma variante, mostrada em bloco na lista, como no Lichess. Os lances da variante também são classificados e podem ser explicados.
- As casas do lance mostrado ficam destacadas (`4a18800`); o tabuleiro tem o maior tamanho que cabe na coluna central sem rolar (`f2441f9`, `useFitSquare`).
- Durante o treino, a navegação só mostra posições anteriores; jogar só vale na posição atual.
- Desde a fase de componentes compartilhados (`68c49ae`, `d3242e7`), o tabuleiro (`ChessBoardView`), a lista de lances e a navegação (`useMoveNavigation`) são os mesmos nos três modos, inclusive no repertório.

## F9. Configuração de LLM (BYOK — *bring your own key*)

[LLMSettings.tsx](../frontend/src/components/LLMSettings.tsx), [llmConfig.ts](../frontend/src/llmConfig.ts), [useCoachSettings.ts](../frontend/src/useCoachSettings.ts), `GET /api/coach/providers`.

- O backend publica o catálogo de provedores e seus padrões; o frontend monta o formulário a partir dele.
- Provedores: **Gemini** (`gemini-2.5-flash`, exige chave) e **Somente prompt**. Qualquer outro provedor compatível com a API da OpenAI (ex.: Ollama local) entra com uma nova entrada em `PROVIDER_DEFAULTS`.
- Modelo e URL em branco usam o padrão do provedor.
- **Na aba** ("Configurar LLM"): fica em `sessionStorage` (sobrevive a recarregar a página, some ao fechar a aba) e é enviada a cada requisição ao treinador.
- **No perfil** (com login): fica no banco, com a chave criptografada, e nunca volta ao navegador (só `has_api_key`). Quando a requisição não traz configuração, o backend usa a salva.
- A da aba tem prioridade. O app sabe de onde vem a configuração em uso (`useCoachSettings`, `201052c`): o modo repertório apresenta a abertura também para quem só tem a do perfil, e o diálogo da aba avisa quando a do perfil está em uso.
- O servidor nunca lê chaves de variáveis de ambiente.

## F10. Modo "Somente prompt"

Provedor `prompt`: nenhuma LLM é chamada e a resposta é o prompt completo (system + user) em um bloco de código. Útil para depurar e calibrar os prompts e para usar sem chave.

## F11. CLI de análise

[cli.py](../backend/cli.py) (`python backend/cli.py`, de qualquer pasta; dependências em `requirements-dev.txt`)

- `--mode interactive`: pede FEN e lance UCI no terminal.
- `--mode files`: processa todos os `.json` (`{"fen", "move"}`) de `backend/inputs/` e grava em `backend/output/`.
- Sobe o servidor FastAPI automaticamente se estiver offline e consome `/engine/analysis` + `/coach/move` com o provedor "Somente prompt" (`61cdbe5`): mostra o prompt que o treinador enviaria. Antes, sem configuração de LLM, o pedido caía no provedor padrão sem chave e terminava em `llm_not_configured`.

## F12. Pré-carga da base de aberturas

Indexar `openings.tsv` leva ~5 s. Desde `5ceeb35`, o servidor faz isso em uma *thread* de fundo ao iniciar (`lifespan` do FastAPI), protegida por *lock*: uma requisição que chegue durante a indexação espera por ela em vez de indexar uma segunda cópia. Antes, o custo caía no primeiro relatório após cada reinício.

## F13. Localização do Stockfish

`find_stockfish` procura, nesta ordem: variável `STOCKFISH_PATH` → binários dentro de `backend/stockfish/` → `/usr/games/stockfish` → `stockfish` no `PATH`.

## F15. Aprender repertório

Novo modo de jogo para estudar uma abertura ou defesa do catálogo Lichess: drill das linhas teóricas no tabuleiro e, ao fim da linha (ou se o jogador confirmar que quer sair da teoria), partida contra o Stockfish a partir da posição. Plano completo e status por fase em [07-modo-repertorio.md](07-modo-repertorio.md).

Fluxo completo:

1. **Escolha** da abertura (família ou variante) e da cor.
2. **Apresentação pelo treinador (LLM)**: ideia, planos para o lado do aluno, estrutura de peões, cuidados e como treinar, ancorada na linha de referência, nas principais variantes e na avaliação do Stockfish. É opcional e continua disponível durante o treino.
3. **Drill** das linhas, com dica e seta.
4. **Confirmação ao sair da teoria**, com a avaliação do Stockfish do lance.
5. **Partida contra o Stockfish** depois da teoria, com a precisão dos lances fora dela; com login, vai para o histórico se algo foi jogado fora da teoria. Pode começar a qualquer momento: no fim da linha, ao confirmar a saída da teoria, pelo botão "Jogar contra o Stockfish a partir daqui" no drill ou pelo resumo da sessão.
6. **"Por que esse lance?"**: explicação da LLM do lance teórico mostrado no tabuleiro (o último, ou o escolhido na lista ou pela navegação), seu ou do oponente.
7. **Navegação como nos outros modos** (`d3242e7`): lista de lances, botões e teclado, mover clicando; vendo outra posição, o tabuleiro só mostra, e voltar à posição atual retoma o treino. Os lances fora da teoria ficam em dourado na lista.
8. **Progresso por variante**: porcentagem geral e por variante/subvariante, lista de linhas concluídas e pendentes, e um clique para treinar uma linha específica. Com login, as linhas concluídas ficam salvas no perfil (`d353fba`) e voltam ao abrir a abertura de novo, em qualquer dispositivo; sem login, valem até fechar a página.
9. **Resumo da sessão** (botão "Resumo da sessão" na barra superior): não encerra nada; dá para voltar de onde parou.

Detalhes de implementação em [07-modo-repertorio.md](07-modo-repertorio.md).

Como nos outros modos, o treinador do repertório recebe a análise do Stockfish pronta: o frontend pede `/api/engine/position` (apresentação) ou `/api/engine/analysis` (lance) e depois `/api/coach/opening-intro` ou `/api/coach/theory-move` (`4694e18`). Os lances que o treinador cita em PGN viram links (F17).

Backend (Fase 1, commit `a719b4c`), em [repertoire_service.py](../backend/app/services/repertoire_service.py):

- **Catálogo** (`GET /api/repertoire/catalog`): 150 famílias e 1.306 variantes, agrupadas pelo nome do dataset (`Família: Variante, Subvariante`). Cada item traz ECO, linha de referência, número de linhas e a **cor sugerida**: o lado que joga o lance que define a família (Siciliana → pretas, Ruy Lopez → brancas); variantes herdam a cor da família.
- **Árvore de teoria** (`GET /api/repertoire/tree?name=...`): todas as linhas da abertura (incluindo subvariantes) fundidas numa árvore de lances a partir da posição inicial. Cada nó tem SAN, UCI, FEN, ply, popularidade (quantas linhas do dataset passam pela posição) e o nome da linha que termina ali; filhos ordenados do mais popular ao menos popular; nó sem filhos = fim da linha. Ex.: Najdorf = 33 linhas, 86 nós, 16 KB; Siciliana inteira = 400 linhas, 900 nós, 174 KB.

## F14. Testes automatizados

56 testes pytest em `backend/tests/`. O [conftest.py](../backend/tests/conftest.py) aponta o banco para um arquivo temporário antes de qualquer teste (`7ac7236`), então os testes nunca tocam `backend/data/chess_trainer.db`.

- [test_training_game.py](../backend/tests/test_training_game.py): limites da precisão, fase, temas táticos, estatísticas e prompt do relatório, modo leniente, variedade de lances, identificação de abertura, prompt de lance do oponente, os endpoints do motor (com Stockfish) e `/report/stats` e `/coach/report` (somente prompt, 400 sem chave, 400 com estatísticas incompletas).
- [test_repertoire.py](../backend/tests/test_repertoire.py): catálogo, árvore, endpoints de repertório, resumo da abertura, contexto de um lance teórico e prompts de apresentação e de explicação. Como o treinador recebe a análise na requisição, esses testes não precisam do Stockfish.
- [test_coach.py](../backend/tests/test_coach.py): qual configuração de LLM o treinador usa (da requisição, a salva no perfil, ou nenhuma) e o catálogo de provedores.
- [test_friends.py](../backend/tests/test_friends.py): pedidos de amizade, amizade mútua, remoção e presença.

A maioria usa análises sintéticas (sem motor); os que precisam do Stockfish real são marcados com `@needs_stockfish` e pulados quando ele não está instalado.

## F16. Conta e perfil

Desde o PR #7 (`7532b78`, `83861b9`): [AuthModal.tsx](../frontend/src/components/AuthModal.tsx), [ProfilePage.tsx](../frontend/src/components/ProfilePage.tsx), [FriendsBar.tsx](../frontend/src/components/FriendsBar.tsx); backend em [routers/auth.py](../backend/app/routers/auth.py) e [routers/users.py](../backend/app/routers/users.py).

- **Opcional**: sem conta, o app funciona como antes.
- **Cadastro e login** por email e senha (Argon2). O login é um token de 30 dias guardado no `localStorage`; o servidor guarda só o hash dele.
- **Perfil**: nome de jogador (único), nome real, idade e foto (o navegador reduz para 256×256; o servidor aceita JPEG, PNG ou WebP até 1 MB).
- **Histórico**: as partidas de treino terminadas e as partidas contra o Stockfish do repertório (desde `eb6ea2a`, com a abertura) são salvas em PGN; pelo perfil dá para abrir uma no modo análise ou apagá-la.
- **Repertório** (`b0f4bdd`): as aberturas treinadas, por cor, com as linhas concluídas de cada uma e a data do último treino, e um botão que abre o treino delas.
- **Amigos**: pedido pelo nome de jogador; a amizade só existe quando o outro aceita. A barra de amigos, no canto inferior esquerdo, mostra quem está online (app aberto nos últimos 90 s) e os pedidos pendentes.
- **Configuração de LLM salva** (F9).

## F17. Lances citados viram links

Desde `0c6296a` e `e25f3a3` (modo repertório em `ab665b6`): os prompts pedem que o treinador cite lances em PGN numerado ("14. Nxe5", "14... Nf6", "6. Be3 e5 7. Nb3"), e [CoachMarkdown.tsx](../frontend/src/components/CoachMarkdown.tsx) transforma cada lance citado num link.

- No treino e na análise de PGN, o clique joga a sequência na árvore da partida (criando uma variante se preciso) e mostra a posição; no painel do treinador, o painel continua no lance explicado.
- No repertório (desde `d3242e7`), o clique também abre a sequência como uma linha na árvore do tabuleiro, procurada primeiro no tabuleiro e depois em toda a teoria da abertura; o drill continua na posição atual, com um aviso e o botão para voltar a ela.
- Lances que não podem ser jogados a partir das posições conhecidas ficam como texto comum.

## F18. Português e inglês

Desde a fase de i18n (`bbe934a` … `f4a4098`):

- **Toda a interface** existe nos dois idiomas, com o seletor **PT | EN** no cabeçalho de todas as telas ([LanguageSwitcher.tsx](../frontend/src/components/LanguageSwitcher.tsx)). Os textos ficam em [i18n/locales/](../frontend/src/i18n/locales) (`react-i18next`); o TypeScript recusa chave inexistente e tradução faltando.
- **Escolha do idioma:** a do navegador (guardada no `localStorage`) ou, sem escolha, o idioma do próprio navegador, com português como reserva. Com login, a escolha fica no perfil (`user_preferences`) e acompanha o usuário em outro dispositivo.
- **Treinador:** os prompts são escritos uma vez, em inglês, e terminam com a instrução do idioma da resposta ([language.py](../backend/app/services/language.py)); o frontend envia o idioma em cada requisição (`Accept-Language`), e o treinador responde nele. Os dados do prompt (classificações, fases, temas, término da partida) ficam em inglês; a resposta sai no idioma pedido.
- **Erros:** o backend responde com um código estável (`ApiError`), e o frontend mostra a mensagem no idioma da interface; erros de validação dizem quais campos estão errados.
- **Troca no meio do uso:** resultado da partida e mensagens que viram texto são guardados como código e traduzidos ao mostrar, então mudam junto com o idioma.
- **Textos do treinador já gerados** (`2cc6e01`, `402e676`): ao trocar de idioma, os que estão na tela são traduzidos pela LLM (`POST /api/coach/translate`), uma vez cada, mantendo o Markdown e os lances em PGN (os links continuam funcionando). Cada texto fica guardado nos dois idiomas, então voltar ao anterior não faz nova requisição. Enquanto traduz, mostra o texto antigo com "Traduzindo..."; se falhar, ele fica, com "Tentar de novo".
