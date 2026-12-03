# 02 — Arquitetura

Descrição em níveis, no estilo do [modelo C4](https://c4model.com/): contexto → containers → componentes → contratos e dados.

## 2.1 Contexto

```mermaid
flowchart TB
    user(["👤 Jogador<br/>navegador"])
    subgraph sys["Chess Trainer System"]
        spa["SPA React<br/>localhost:5173"]
        api["API FastAPI<br/>localhost:8000"]
        db[("Banco SQL<br/>SQLite por padrão")]
    end
    sf["Stockfish<br/>processo local via UCI"]
    llm["Provedor LLM<br/>Gemini ou qualquer API compatível com OpenAI"]
    tsv[("openings.tsv<br/>Lichess, CC0")]
    cli(["🖥️ Desenvolvedor<br/>CLI"])

    user -- "joga, importa PGN,<br/>treina repertório, gerencia a conta" --> spa
    spa -- "HTTP/JSON" --> api
    cli -- "HTTP/JSON" --> api
    api -- "UCI (stdin/stdout)" --> sf
    api -- "HTTPS, chave do usuário" --> llm
    api -- "leitura no 1º uso" --> tsv
    api -- "SQLAlchemy" --> db
```

- Tudo roda localmente; o único serviço externo é o provedor de LLM (ou nem isso, com "Somente prompt" ou um provedor local compatível).
- **Requisições autossuficientes**: o servidor não guarda nada em memória entre requisições. O estado da partida e as análises acumuladas vivem no navegador e viajam em cada requisição. O que persiste (contas, logins, histórico de partidas, progresso no repertório, amigos, foto e configuração de LLM salva) fica no banco, encontrado pelo token da requisição (desde o perfil de usuário, `7532b78`).
- A conta é opcional: sem login, o app funciona como antes, com a configuração de LLM só no navegador.

## 2.2 Containers e componentes

```mermaid
flowchart LR
    subgraph FE["Frontend — React 19 + TypeScript + Vite"]
        direction TB
        App["App.tsx<br/>máquina de telas + estado global"]
        Screens["LandingPage · LoadPGNPage · ColorSelector<br/>RepertoirePicker · ProfilePage · AuthModal"]
        Board["GameBoard<br/>treino e análise de PGN"]
        Rep["RepertoireTrainer<br/>modo repertório"]
        Shared["MoveList · BoardControls · GameReport<br/>CoachMarkdown · LLMSettings · Modal"]
        Hooks["useCoachSettings · useFriends<br/>useFitSquare · useExitTransition"]
        Logic["moveTree.ts · pgnLinks.ts<br/>repertoire/drill.ts · chess/utils.ts"]
        Api["api/<br/>client · engine · coach · report<br/>repertoire · account · types"]
        ChessJs[["chess.js"]]
        RCB[["react-chessboard"]]

        App --> Screens & Board & Rep & Hooks
        Board & Rep --> Shared & Logic
        Board & Rep & Screens & Hooks --> Api
        Board & Rep --> ChessJs & RCB
    end

    subgraph BE["Backend — Python 3.10+ / FastAPI"]
        direction TB
        Server["app/main.py<br/>app, CORS, pré-carga"]
        Routers["routers/<br/>engine · coach · report · repertoire<br/>auth · users"]
        Schemas["schemas.py<br/>contratos Pydantic"]
        Svc["services/<br/>engine · llm · report · openings · repertoire<br/>auth · llm_settings · crypto · presence · photo · game"]
        DBL["database.py · models.py"]
        PyChess[["python-chess"]]
        OpenAI[["SDK openai"]]

        Server --> Routers
        Routers --> Schemas & Svc
        Svc --> DBL & PyChess & OpenAI
    end

    Api -- "/api/engine · /api/coach · /api/report<br/>/api/repertoire · /api/auth · /api/users/me" --> Routers
    Svc --> SF["Stockfish"]
    Svc --> TSV[("openings.tsv")]
    DBL --> DB[("Banco SQL")]
    OpenAI --> LLM["Provedor LLM"]
```

### Frontend

| Componente | Responsabilidade |
|---|---|
| [App.tsx](../frontend/src/App.tsx) | Máquina de telas (`home`, `pgn-loader`, `color-selection`, `game`, `profile`, `repertoire-picker`, `repertoire`); guarda cor, partida inicial, modo (`training`/`review`), seleção de repertório, `llmConfig`, usuário logado e foto; salva no histórico as partidas terminadas contra o Stockfish, do treino e do repertório (`saveFinishedGame`) |
| [gameHistory.ts](../frontend/src/gameHistory.ts) | O PGN que vai para o histórico: cabeçalhos `Event`, `Date`, jogadores, `Result` e, nos play-outs, `Opening` e `ECO` (`historyPgn`) |
| [LandingPage.tsx](../frontend/src/components/LandingPage.tsx) | Tela inicial com os três modos e o acesso à conta (Entrar ou o atalho para o perfil) |
| [LoadPGNPage.tsx](../frontend/src/components/LoadPGNPage.tsx) | Entrada de PGN (texto ou arquivo) e validação com `chess.js` |
| [ColorSelector.tsx](../frontend/src/components/ColorSelector.tsx) | Escolha de lado, texto adaptado ao fluxo |
| [GameBoard.tsx](../frontend/src/components/GameBoard.tsx) | **Modos de partida** (treino e PGN importado, ~600 linhas): monta a tela com as peças compartilhadas; fila de análise do PGN, estatísticas e narrativa, painel do treinador por lance, variantes na análise pós-partida |
| [ChessBoardView.tsx](../frontend/src/components/ChessBoardView.tsx) | O tabuleiro dos três modos: coordenadas, destaque do último lance, mover arrastando ou clicando, setas e casas marcadas, e o maior tamanho que cabe (`useFitSquare`); conteúdo acima e abaixo por props (`above`, `below`) |
| [MoveList.tsx](../frontend/src/components/MoveList.tsx) | Lista de lances da árvore (`moveTree`), com variantes em bloco, cor e glifo por classificação (ocultos durante o treino) e lances marcados em dourado (`marked`: no repertório, os fora da teoria) |
| [MoveCoachPanel.tsx](../frontend/src/components/MoveCoachPanel.tsx), [CoachTextView.tsx](../frontend/src/components/CoachTextView.tsx) | Painel do treinador sobre um lance ("Avaliar lance", "Por que esse lance?") e a exibição de um texto do treinador (carregando, erro com "Tentar de novo", tradução ao trocar de idioma) |
| [StatsSummary.tsx](../frontend/src/components/StatsSummary.tsx) | Bloco de precisão (`AccuracyCard`) e contagem por classificação (`ClassificationCounts`), usados pelo relatório, pelo play-out e pelo resumo da sessão |
| [LLMProviderFields.tsx](../frontend/src/components/LLMProviderFields.tsx), [icons.tsx](../frontend/src/components/icons.tsx) | Campos do formulário de LLM (provedor, modelo, URL, chave), usados pela configuração da aba e pela do perfil; ícones SVG compartilhados |
| [BoardControls.tsx](../frontend/src/components/BoardControls.tsx) | Botões e atalhos de teclado de navegação (← → para lance anterior/próximo, ↑/Home início, ↓/End fim) |
| [GameReport.tsx](../frontend/src/components/GameReport.tsx) | Relatório em duas partes independentes: `stats` (precisão, abertura, contagens, tabela por fase, momentos-chave) e `coach`, a narrativa do treinador já montada pelo `GameBoard` (`CoachTextView`) |
| [CoachMarkdown.tsx](../frontend/src/components/CoachMarkdown.tsx) | Texto do treinador em Markdown, com os lances citados em PGN como links para as posições (usa `pgnLinks.ts`) |
| [LLMSettings.tsx](../frontend/src/components/LLMSettings.tsx) | Diálogo "Configurar LLM" da aba (BYOK), montado a partir do catálogo do backend; avisa quando a configuração do perfil está em uso |
| [Modal.tsx](../frontend/src/components/Modal.tsx), [ConfirmDialog.tsx](../frontend/src/components/ConfirmDialog.tsx) | Moldura de modal e diálogo de confirmação (ex.: encerrar partida) |
| [RepertoirePicker.tsx](../frontend/src/components/RepertoirePicker.tsx) | Modo repertório: catálogo pesquisável (família → variante), prévia da linha de referência e escolha de cor |
| [RepertoireTrainer.tsx](../frontend/src/components/RepertoireTrainer.tsx) | Modo repertório: fases `intro → drill → line-complete → playout → summary`, apresentação da abertura e "por que esse lance?" pela LLM, modal ao sair da teoria, dica/seta, partida contra o Stockfish depois da teoria e resumo; usa o mesmo tabuleiro, lista de lances, navegação e partida contra o motor do `GameBoard` (detalhes em [07-modo-repertorio.md](07-modo-repertorio.md)) |
| [AuthModal.tsx](../frontend/src/components/AuthModal.tsx) | Cadastro e login |
| [ProfilePage.tsx](../frontend/src/components/ProfilePage.tsx) | Perfil: dados e foto, amigos e pedidos, repertório (aberturas treinadas com o progresso, e o botão para treinar), histórico de partidas (abre no modo análise) e configuração de LLM salva ([LLMProfileSettings.tsx](../frontend/src/components/LLMProfileSettings.tsx)) |
| [FriendsBar.tsx](../frontend/src/components/FriendsBar.tsx), [Avatar.tsx](../frontend/src/components/Avatar.tsx) | Barra de amigos no canto inferior esquerdo de todas as telas (logado), com quem está online e pedidos pendentes |
| [api/](../frontend/src/api) | **Cliente único da API**, um módulo por grupo do backend: `client.ts` (`apiFetch`/`apiRequest`, token, `Accept-Language`, `ApiError` com a mensagem traduzida a partir do código do backend, `errorText` — é o único lugar que chama `fetch`), `engine.ts`, `coach.ts` (pede ao motor antes do treinador quando preciso), `report.ts`, `repertoire.ts`, `account.ts` (conta, perfil, amigos, foto, partidas, LLM salva) e `types.ts` (`Color`, `PositionAnalysis`, `MoveAnalysis`, `AnalysedMove`) |
| [useEngineGame.ts](../frontend/src/useEngineGame.ts) | A partida contra o Stockfish do treino e do play-out: posição e árvore, lance do usuário e resposta do motor, classificação em segundo plano (dos dois lados ou só do usuário), espera das análises no fim, ponta da partida (`tipId`) e `grace_applied` |
| [useMoveNavigation.ts](../frontend/src/useMoveNavigation.ts) | O lance mostrado: segue a ponta da partida até o usuário ir para outro lance (lista, botões, teclado, link); voltar à ponta volta a segui-la |
| [useCoachTexts.ts](../frontend/src/useCoachTexts.ts) | Os textos do treinador de uma tela, por chave e idioma: pede, guarda, mostra o estado e traduz (`/coach/translate`) os que estão na tela quando o idioma muda |
| [useCoachSettings.ts](../frontend/src/useCoachSettings.ts) | Carrega a configuração de LLM salva no perfil (só se há chave, nunca a chave) e diz de onde vem a do treinador: `session` (da aba, tem prioridade), `profile` ou nenhuma |
| [useFriends.ts](../frontend/src/useFriends.ts) | Amigos, pedidos e presença (heartbeat a cada 30 s; atualização a cada 20 s) |
| [useFitSquare.ts](../frontend/src/useFitSquare.ts), [useExitTransition.ts](../frontend/src/useExitTransition.ts), [useSlideOnShift.ts](../frontend/src/useSlideOnShift.ts) | Tabuleiro do maior tamanho que cabe sem rolar; animações dos painéis do treinador |
| [moveTree.ts](../frontend/src/moveTree.ts) | A partida como árvore imutável de lances com cursor: `addMove` (com `main` para os lances da partida), `navigate`, `mainline`, `lineTo`, `variationsAt`, `setAnalysis` (a análise fica no formato da API) |
| [pgnLinks.ts](../frontend/src/pgnLinks.ts) | Encontra sequências em PGN no texto do treinador (`splitPgn`) e as resolve numa árvore de lances (`resolvePgnLine`, `playableMoves`): a da partida ou, no repertório, a do tabuleiro e a da teoria inteira |
| [llmConfig.ts](../frontend/src/llmConfig.ts) | Configuração de LLM da aba e sua persistência em `sessionStorage` |
| [i18n/](../frontend/src/i18n) | `index.ts` (react-i18next: idioma do `localStorage` ou do navegador, `<html lang>`, `currentLanguage`), `locales/pt.ts` e `locales/en.ts` (todos os textos; `en` tipado pela forma de `pt`), `labels.ts` (nomes de classificações, fases, temas, avaliações e provedores), `useLanguage.ts` (aplica o idioma do perfil ao entrar e salva a troca) |
| [LanguageSwitcher.tsx](../frontend/src/components/LanguageSwitcher.tsx) | Seletor PT \| EN no cabeçalho de cada tela |
| [chess/classifications.ts](../frontend/src/chess/classifications.ts), [chess/outcome.ts](../frontend/src/chess/outcome.ts) | Lista única das classificações (cor, glifo, classe do contador) e o término da partida como código (`detectTermination`, `pgnResult`, `outcomeOf`, `importedOutcome`) |
| [repertoire/drill.ts](../frontend/src/repertoire/drill.ts) | Lógica pura do drill sobre a árvore de teoria: classificar lance, resposta do oponente com cobertura, dica, linhas e grupos |
| [repertoire/theoryTree.ts](../frontend/src/repertoire/theoryTree.ts) | A teoria como árvore de lances (`theoryMoveTree`, onde os lances citados são procurados) e quais lances do tabuleiro estão na teoria (`theoryNodes`) |
| [chess/utils.ts](../frontend/src/chess/utils.ts) | Utilitários compartilhados: `cloneGame`, `plyFromFen`, `moveNumberLabel`, `formatMoves`; [focus.ts](../frontend/src/focus.ts) (`keepFocusOff`) |

### Backend

Pastas (desde a reorganização final, `33cf9c1` e `f74cf62`), no layout da documentação do FastAPI (*Bigger Applications*) e do seu template full-stack:

```
backend/
  app/                 a aplicação: main.py, paths.py, database.py, models.py, schemas.py, routers/, services/
  resources/           arquivos do projeto (versionados): openings.tsv
  data/                estado desta máquina (fora do git): chess_trainer.db, encryption.key
  stockfish/           binário do Stockfish incluído (opcional, fora do git)
  cli.py  inputs/      cliente de linha de comando e seus exemplos
  tests/               pytest; configuração em pyproject.toml
  requirements.txt     o que o servidor precisa; requirements-dev.txt acrescenta testes e CLI
```

| Módulo | Responsabilidade | Depende de |
|---|---|---|
| [app/main.py](../backend/app/main.py) | Só monta o app: `lifespan` (cria tabelas e dispara a pré-carga das aberturas em *thread*), CORS e registro dos routers; `python -m app.main` o sobe com reload | `routers/` |
| [app/paths.py](../backend/app/paths.py) | Todos os caminhos de arquivo do backend: `DATA_DIR` (banco e chave locais), `RESOURCES_DIR` (`openings.tsv`), `STOCKFISH_DIR`. Nenhum módulo calcula caminho a partir da própria localização | — |
| [routers/engine.py](../backend/app/routers/engine.py) | `/api/engine/*`: **os únicos endpoints que rodam o Stockfish** | `engine_service` |
| [routers/coach.py](../backend/app/routers/coach.py) | `/api/coach/*`: **os únicos que chamam a LLM**. Recebem os resultados do motor prontos; `answer()` resolve a configuração de LLM (da requisição ou do perfil) e traduz os erros da LLM em `ApiError` para todos; `request_language` lê o idioma do `Accept-Language` |
| [routers/errors.py](../backend/app/routers/errors.py) | `ApiError(status, code, detail, **params)` e os handlers que respondem `{code, params, detail}`, inclusive para erros de validação (`validation_error` com os campos) | `llm_service`, `llm_settings_service`, `repertoire_service` |
| [routers/report.py](../backend/app/routers/report.py) | `/api/report/stats`: estatísticas determinísticas | `report_service`, `openings_service` |
| [routers/repertoire.py](../backend/app/routers/repertoire.py) | `/api/repertoire/*`: catálogo e árvore de teoria | `repertoire_service` |
| [routers/auth.py](../backend/app/routers/auth.py), [routers/users.py](../backend/app/routers/users.py) | Conta, login, perfil, partidas, amigos, presença, foto e configuração de LLM salva | serviços de conta, `database` |
| [schemas.py](../backend/app/schemas.py) | Contratos Pydantic de todos os routers (conta e perfil; motor; relatório; treinador, com a base `LLMRequest` e a resposta única `CoachResponse {text}`; repertório) | — |
| [database.py](../backend/app/database.py), [models.py](../backend/app/models.py) | SQLAlchemy: banco escolhido por `DATABASE_URL` (SQLite em `backend/data/` por padrão), tabelas criadas na subida (sem migrações) | `sqlalchemy` |
| [engine_service.py](../backend/app/services/engine_service.py) | Localizar o Stockfish, validar FEN/UCI, escolher lance do motor (normal, leniente, variado), analisar antes/depois (`get_move_analysis`) ou uma posição isolada (`get_position_analysis`), converter cp → Win%, classificar | `python-chess`, Stockfish |
| [language.py](../backend/app/services/language.py) | Os idiomas em que o treinador responde (`LANGUAGES`, `DEFAULT_LANGUAGE`) e a instrução de idioma que fecha cada prompt (`answer_language`); os prompts são escritos uma vez, em inglês | — |
| [llm_service.py](../backend/app/services/llm_service.py) | Catálogo de provedores, cliente OpenAI-compatível, modo somente prompt, os prompts de lance e do repertório (em inglês, com a instrução de idioma), fachadas `generate_move_evaluation`, `generate_game_report`, `generate_opening_intro`, `generate_theory_move_explanation` | `openai`, `report_service` |
| [report_service.py](../backend/app/services/report_service.py) | Funções puras: precisão, fase, temas táticos, estatísticas da partida, momentos-chave, prompt do relatório, regra de notação PGN | `python-chess` |
| [openings_service.py](../backend/app/services/openings_service.py) | Indexar `openings.tsv` uma única vez (`load_openings`: cache global + `threading.Lock`) num `OpeningsIndex(named, book, lines)`; identificar abertura, ponto de desvio e lances teóricos | `python-chess`, TSV |
| [repertoire_service.py](../backend/app/services/repertoire_service.py) | Catálogo família → variante com cor sugerida, árvore de teoria, dados da apresentação (`opening_overview`) e contexto de um lance teórico (`theory_move_context`) | `openings_service`, `python-chess` |
| [auth_service.py](../backend/app/services/auth_service.py) | Senhas (Argon2), logins por token (só o hash SHA-256 é guardado; 30 dias), dependências `get_current_user` e `OptionalUser` | `argon2`, `database` |
| [llm_settings_service.py](../backend/app/services/llm_settings_service.py) | `resolve_llm_settings`: a configuração da requisição vence; sem nenhuma, um usuário logado usa a salva | `crypto_service` |
| [crypto_service.py](../backend/app/services/crypto_service.py) | Criptografia (Fernet) das chaves de API salvas; chave de `ENCRYPTION_KEY` ou de `backend/data/encryption.key` | `cryptography` |
| [presence_service.py](../backend/app/services/presence_service.py), [photo_service.py](../backend/app/services/photo_service.py), [game_service.py](../backend/app/services/game_service.py) | Online por heartbeat (janela de 90 s); tipo da foto detectado pelos bytes; validação e cabeçalhos do PGN salvo | `database`, `python-chess` |
| [cli.py](../backend/cli.py) | Cliente de linha de comando (`/engine/analysis` + `/coach/move` com o provedor "Somente prompt"); fora do `app/`, sobe o servidor se preciso | `requests` |

Grafo de dependências entre os módulos de xadrez do backend (não há ciclos):

```mermaid
flowchart LR
    engine_router --> engine_service
    coach_router --> llm_service
    coach_router --> llm_settings_service
    coach_router --> repertoire_service
    report_router --> report_service
    report_router --> openings_service
    repertoire_router --> repertoire_service
    llm_service --> report_service
    llm_settings_service --> llm_service
    repertoire_service --> openings_service
```

## 2.3 API REST

Base: `http://localhost:8000/api`. Documentação interativa em `http://localhost:8000/docs`.

Desde `4694e18`, as rotas seguem uma regra: **só `/engine` roda o Stockfish e só `/coach` chama a LLM**. O treinador recebe os resultados do motor prontos, pedidos antes pelo cliente; todos os endpoints do treinador herdam os campos de LLM (`LLMRequest`) e respondem `{text}`.

| Método e rota | Entrada | Saída | Erros | Custo |
|---|---|---|---|---|
| `POST /engine/move` | `fen`, `training` | `engine_move` (UCI), `grace_applied` | 400 FEN inválida / jogo terminado; 500 motor | 1 busca prof. 20 (MultiPV 3 em treino) |
| `POST /engine/analysis` | `fen`, `move` (UCI ou SAN) | `MoveAnalysis`: `before_move_analysis`, `after_move_analysis`, `move_classification`, `move_delta` | 400 FEN/lance inválido ou motor ausente | 2 buscas prof. 20 |
| `POST /engine/position` | `fen` | `PositionAnalysis` | 400 FEN inválida ou motor ausente | 1 busca prof. 20 |
| `POST /report/stats` | `user_color`, `pgn`, `moves[]` (`AnalysedMove`), `total_user_moves` | `stats` | 400 sem lances ou dados inválidos | só CPU local |
| `GET /coach/providers` | — | `default_provider`, `providers{label, model, base_url, requires_api_key, uses_llm}` | — | nenhum |
| `POST /coach/move` | `move_analysis` (do `/engine/analysis`), `mover` (`user`/`opponent`), LLM | `text` | 400 LLM não configurada; 502 erro do provedor; 500 config | 1 chamada LLM |
| `POST /coach/report` | `stats` (do `/report/stats`), `result`, `termination`, `pgn`, `lenient_plies`, `imported`, LLM | `text` | 400 `stats` incompleto; demais como `/coach/move` | 1 chamada LLM |
| `POST /coach/opening-intro` | `name`, `color`, `position_analysis` (do `/engine/position`, ou `null`), LLM | `text` | 404 abertura desconhecida; demais como `/coach/move` | 1 chamada LLM |
| `POST /coach/theory-move` | `name`, `color`, `moves` (UCIs da posição inicial até o lance), `move_analysis` (ou `null`), LLM | `text` | 404; 400 se `moves` sair da teoria; demais como `/coach/move` | 1 chamada LLM |
| `POST /coach/translate` | `text` (um texto que o treinador já escreveu, até 20 000 caracteres), LLM | `text` no idioma do `Accept-Language`, com Markdown e lances em PGN intactos | como `/coach/move` | 1 chamada LLM |
| `GET /repertoire/catalog` | — | `families[]` (`name`, `eco`, `reference_line`, `lines`, `default_color`, `variations[]`) | — | CPU local; ~220 KB |
| `GET /repertoire/tree?name=` | nome de família ou variante, como no catálogo | `name`, `eco`, `reference_line`, `lines`, `tree` (nó recursivo) | 404 nome desconhecido | CPU local; 6–70 ms |

LLM = `provider`, `api_key`, `model`, `base_url` (opcionais). O idioma da resposta vem do header `Accept-Language` de cada requisição (`pt` ou `en`; outro ou nenhum → `pt`).

Erros: todo erro que o usuário pode ver responde `{"code", "params", "detail"}`, com um código estável (ex.: `llm_not_configured`, `unknown_opening` com `params.name`, `username_taken`), os parâmetros e um `detail` em inglês. O frontend traduz o código; o backend nunca escolhe o idioma de uma mensagem. Se a requisição não trouxer nenhum e o usuário estiver logado com configuração salva, vale a salva; modelo e URL vazios usam o padrão do provedor. Sem `position_analysis`/`move_analysis` (o Stockfish falhou), o prompt avisa a LLM para não citar avaliações.

Conta e perfil (todas as rotas de `/users/me` exigem `Authorization: Bearer <token>`):

| Rotas | Uso |
|---|---|
| `POST /auth/register`, `/auth/login`, `/auth/logout` | Conta e login (token de 30 dias) |
| `GET`, `PATCH /users/me` | Perfil (nome de jogador, nome real, idade, idioma da interface) |
| `GET`, `POST /users/me/games`; `GET`, `DELETE /users/me/games/{id}` | Histórico de partidas em PGN; a listagem lê do PGN `event`, `white`, `black`, `result`, `opening` e `eco` |
| `GET /users/me/repertoire-progress` | Cada abertura e cor treinadas: `opening` (como no catálogo), `color`, `completed`, `total` (fins de linha da árvore), `updated_at` |
| `GET /users/me/repertoire-progress/lines?opening=&color=`; `POST …/lines {opening, color, line_key}` | Linhas concluídas de uma abertura e cor (UCIs desde o início, separados por espaço, como o drill as identifica); registrar de novo não muda nada; 400 `not_a_line`, 404 `unknown_opening` |
| `GET`, `PUT`, `DELETE /users/me/photo` | Foto (JPEG, PNG ou WebP, até 1 MB) |
| `GET`, `PUT`, `DELETE /users/me/llm-settings` | Configuração de LLM salva; a chave nunca é devolvida (só `has_api_key`) |
| `GET /users/me/friends`, `DELETE /users/me/friends/{id}` | Amigos (com `online`) e remoção |
| `GET`, `POST /users/me/friends/requests`; `POST …/{id}/accept`; `DELETE …/{id}` | Pedidos de amizade |
| `POST /users/me/presence` | Heartbeat de presença |

Nó da árvore de repertório (`RepertoireNode`): `san`, `uci` (ambos `null` na raiz), `fen`, `ply`, `popularity`, `opening` (`{eco, name}` se uma linha termina ali) e `children` (mais populares primeiro).

Observações:

- Nenhum endpoint de relatório **reanalisa** posições no motor: `/report/stats` recebe as análises que o frontend acumulou durante a partida.
- `/coach/report` recebe de volta as estatísticas que o próprio servidor calculou e confia nelas (só checa as chaves usadas no prompt).
- Todos os endpoints de `/coach` têm a mesma política de erros (400/502/500), aplicada num só lugar (`answer()`).

## 2.4 Modelo de dados

Contratos de xadrez (em [schemas.py](../backend/app/schemas.py), espelhados em [api/types.ts](../frontend/src/api/types.ts) e [api/report.ts](../frontend/src/api/report.ts)):

```mermaid
classDiagram
    class PositionAnalysis {
        fen: str
        best_move: str
        evaluation: str
        depth: int
        line: str
    }
    class MoveAnalysis {
        before_move_analysis: PositionAnalysis
        after_move_analysis: PositionAnalysis
        move_classification: str
        move_delta: float
    }
    class AnalysedMove {
        ply: int
        san: str
    }
    class GameStats {
        analysed_moves
        total_user_moves
        accuracy
        classification_counts
        phases
        key_moments[]
        error_tags
        opening
    }
    class KeyMoment {
        ply, move_number, san
        fen, classification
        win_percent_loss, phase
        best_move, eval_before, eval_after
        tags[]
    }
    class Opening {
        eco, name
        book_moves[]
        deviation
    }
    class LLMRequest {
        provider, api_key
        model, base_url
    }
    class CoachResponse {
        text: str
    }
    MoveAnalysis *-- "2" PositionAnalysis
    AnalysedMove --|> MoveAnalysis
    GameStats *-- "0..3" KeyMoment
    GameStats *-- "0..1" Opening
```

Formatos dos campos de `PositionAnalysis` (gerados por `stringfy_engine_analysis`):

| Campo | Exemplo | Observação |
|---|---|---|
| `best_move` | `e2e4 (e4)` | UCI + SAN; o `report_service` extrai a parte UCI com regex |
| `evaluation` | `+0.35 pawns`, `Mate in -3 moves` | Sempre do ponto de vista das brancas |
| `line` | `1. e4 e5 2. Nf3 ...` | Linha principal em SAN numerada |
| `move_delta` | `18.42` | Perda de Win% do jogador que moveu |

Banco de dados ([models.py](../backend/app/models.py)):

```mermaid
erDiagram
    users ||--o{ auth_sessions : "logins"
    users ||--o{ games : "histórico"
    users ||--o| user_photos : "foto"
    users ||--o| user_llm_settings : "LLM salva"
    users ||--o| user_presence : "visto por último"
    users ||--o| user_preferences : "idioma"
    users ||--o{ repertoire_progress : "linhas concluídas"
    users ||--o{ friend_requests : "envia / recebe"
    users ||--o{ friendships : "amizade (uma linha por direção)"
    users {
        int id
        string username "único, sem diferenciar maiúsculas"
        string real_name
        int age
        string email "único, minúsculas"
        string password_hash "Argon2"
    }
    auth_sessions {
        string token_hash "SHA-256"
        datetime expires_at
    }
    games {
        text pgn
        datetime created_at
    }
    user_llm_settings {
        string provider
        text api_key_encrypted "Fernet"
        string model
        string base_url
    }
    repertoire_progress {
        string opening "nome do catálogo"
        string color
        text line_key "UCIs desde o início"
        datetime completed_at
    }
```

No frontend, a partida é uma **árvore de lances imutável com cursor** ([moveTree.ts](../frontend/src/moveTree.ts), desde `39afe66`): cada `MoveNode` guarda SAN, UCI, casas, FEN antes e depois e, depois de analisado, a `MoveAnalysis` no formato da API. A linha principal é o primeiro filho de cada nó; os demais são variantes (criadas ao jogar na análise pós-partida). Depois das estatísticas, um `ReportContext` (`stats`, `result`, `termination`, `pgn`, `lenient_plies`, `imported`) fica guardado em `useRef` para reenviar só a narrativa.

## 2.5 Implantação (desenvolvimento)

```mermaid
flowchart LR
    subgraph maquina["Máquina do desenvolvedor"]
        browser["Navegador"] -- ":5173" --> vite["Vite dev server<br/>yarn dev"]
        browser -- ":8000 (CORS liberado só para :5173)" --> uv["Uvicorn + FastAPI<br/>reload=True"]
        uv -- "subprocesso por requisição" --> sf["stockfish(.exe)"]
        uv --> sqlite[("backend/data/chess_trainer.db<br/>+ encryption.key")]
        uv -.-> local["LLM local compatível<br/>(opcional)"]
    end
    uv -- "HTTPS" --> gem["API Gemini<br/>(opcional)"]
```

- Cada requisição ao motor abre e fecha um processo do Stockfish (`with SimpleEngine.popen_uci(...)`). É simples e isolado, mas paga o custo de inicialização a cada chamada.
- O FastAPI usa rotas síncronas (`def`), executadas no pool de threads; por isso duas análises paralelas do frontend realmente rodam em paralelo.
- Durante uma partida de treino, até 3 processos do Stockfish podem rodar ao mesmo tempo: a resposta do motor, a análise do lance do usuário e a análise do lance anterior do motor.
- Na inicialização, as tabelas que faltam são criadas e uma *thread daemon* (`openings-preload`) indexa `openings.tsv` (~5 s) sem atrasar a subida do servidor.
- Como não há migrações, mudar um modelo exige recriar o banco local (apagar `backend/data/chess_trainer.db`) ou alterar a tabela à mão.
