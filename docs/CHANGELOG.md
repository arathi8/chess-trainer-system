# Changelog da documentação

Cada entrada registra uma sincronização desta pasta com o código. A mais recente fica no topo.

## 2026-12-03 — sincronizado até `51abefc` (branch `refactor/backend-layout`)

| Commit(s) | Mudança no código | Documentos atualizados |
|---|---|---|
| `e11a80f` | O Stockfish incluído é procurado em `backend/stockfish/` (procurava em `backend/services/stockfish/`) | 06 (armadilhas) |
| `9f55084` | `paths.py`: todos os caminhos de arquivo do backend num módulo | 02, 06 |
| `33cf9c1` | Aplicação em `backend/app/` (`main.py` no lugar de `chess_trainer_system_server.py`, imports com `app.`); `pyproject.toml` com a configuração do pytest | todos os que citam caminhos do backend; `CLAUDE.md`; README da raiz; HTML |
| `f74cf62` | `openings.tsv` em `backend/resources/`; `backend/data/` inteira fora do git | 02, 06 |
| `fc257c3`, `61cdbe5` | CLI renomeado para `cli.py`; passa a pedir o provedor "Somente prompt" | 01 (F11), 02 |
| `51abefc` | `requirements-dev.txt` (pytest, httpx2, requests) | 05 (A1, A2), 06, `CLAUDE.md`, README da raiz |

## 2026-12-03 — sincronizado até `b0f4bdd` (branch `feat/repertoire-profile`)

| Commit(s) | Mudança no código | Documentos atualizados |
|---|---|---|
| `ae8f7f4` | No drill, a linha citada aberta a partir da posição atual sai da lista ao voltar a ela (não mostra a resposta) | 06, 07 |
| `eb6ea2a` | Play-outs do repertório no histórico (`saveFinishedGame`, `gameHistory.ts`), com `Event`, `Opening` e `ECO`; o histórico lê esses cabeçalhos do PGN | 01 (F15, F16), 02 (módulos, API), 03 (3.1), 07 |
| `e30e080` | Tabela `repertoire_progress` e `/api/users/me/repertoire-progress` (resumo por abertura; `/lines` lista e registra linhas); `line_keys` e `opening_entry` no `repertoire_service`; erro `not_a_line` | 02 (API, banco), 05 (C11), 06; HTML |
| `d353fba` | O treinador carrega e salva as linhas concluídas (com login) | 01 (F15), 07 |
| `b0f4bdd` | Seção "Repertório" no perfil, com botão para treinar | 01 (F16), 02, 03 (3.1) |

## 2026-12-03 — sincronizado até `d3242e7` (branch `refactor/shared-board`)

| Commit(s) | Mudança no código | Documentos atualizados |
|---|---|---|
| `3d06a3d` | Ícones, `keepFocusOff` e os campos do formulário de LLM (`LLMProviderFields`) compartilhados | 02 |
| `68c49ae` | Tabuleiro (`ChessBoardView`) e navegação (`useMoveNavigation`) extraídos do `GameBoard` | 02, 04, 06 |
| `adc9f50` | Blocos de precisão e contagem por classificação (`StatsSummary`) usados pelo relatório, pelo play-out e pelo resumo da sessão | 02 |
| `2cc6e01`, `402e676` | `POST /api/coach/translate`; `useCoachTexts` guarda cada texto do treinador por idioma e traduz os que estão na tela ao trocar de idioma (`CoachTextView`, `MoveCoachPanel`) | 01 (F7, F18), 02 (API, módulos), 03 (3.10), 04, 06; HTML |
| `940a5cd`, `c09532a` | Coordenadas desenhadas uma vez; seletor de idioma no cabeçalho de cada tela | 01 (F18), 02 |
| `b7cc78f` | `useEngineGame`: a partida contra o Stockfish do treino e do play-out do repertório (o play-out passa a registrar `grace_applied`) | 02, 03 (3.3, 3.4), 04, 05 (C10), 06, 07; HTML |
| `d3242e7` | O repertório usa o tabuleiro, a lista de lances, a navegação e os links da árvore; "por que esse lance?" segue o lance do tabuleiro; lances fora da teoria em dourado. Fim da prévia separada e de `resolvePgnOnLines`/`moveToUci` | 01 (F8, F15, F17), 02, 05 (C1, C10), 06, 07; `CLAUDE.md` |

## 2026-12-03 — sincronizado até `f4a4098` (branch `feat/i18n`)

| Commit(s) | Mudança no código | Documentos atualizados |
|---|---|---|
| `bbe934a` | Prompts escritos uma vez, em inglês, com a instrução do idioma da resposta (`services/language.py`), que vem do `Accept-Language` | 01 (F18), 02, 04, 05 (D1), 06 (mapa, convenções), `CLAUDE.md` |
| `ed8d70b` | react-i18next com mensagens tipadas; o cliente envia o idioma | 02, 04, 06 |
| `5228d6d` | Erros com código (`ApiError`), traduzidos no frontend; `errorText` único | 02 (API), 04, 05 (C8), 06 |
| `052dda2` | Seletor PT \| EN e idioma salvo no perfil (`user_preferences`) | 01, 02 (banco, API), 03 (3.10) |
| `f44ec9a` | Classificações, términos e rótulos compartilhados entre as telas | 02, 04 |
| `5ca2626` … `f4a4098` | Todas as telas traduzidas; espaço para o seletor no painel do treinador | 01 (F18), 06 |

## 2026-12-03 — sincronizado até `201052c` (branch `refactor/coach-settings`)

Primeira sincronização depois dos merges na `develop`; cobre também o que entrou por outras branches sem passar por esta pasta.

| Commit(s) | Mudança no código | Documentos atualizados |
|---|---|---|
| PR #5 (`39afe66` … `9395507`) | Navegação: árvore de lances com cursor, botões e teclado, variantes na análise, destaque do lance, mover clicando, tabuleiro que cabe na tela, painel do treinador acima do relatório | 01 (F3, F7, F8), 02, 03, 04, 06 |
| PR #7 (`7532b78`, `83861b9`) | Conta e perfil: banco SQL, login por token, perfil e foto, histórico de partidas, amigos e presença, configuração de LLM salva com a chave criptografada; `HomePage.tsx` removido | 01 (F9, F16), 02 (contexto, módulos, API, banco), 03 (3.1), 04, 05 (C4, C11, segurança), 06 |
| PR #9 (`0c6296a`, `e25f3a3`, `ab665b6`) | Treinador cita lances em PGN numerado, e eles viram links (treino, análise e repertório) | 01 (F17), 02, 06, 07 |
| `7ac7236` | Banco dos testes isolado num `conftest.py` | 01 (F14), 06 (convenções) |
| `4694e18` | Rotas agrupadas: `/engine` (só ele roda o Stockfish), `/coach` (só ele chama a LLM, recebe a análise pronta, responde `{text}`), `/report`, `/repertoire`; um router por grupo e contratos em `schemas.py` | todos; HTML; `CLAUDE.md`; README da raiz |
| `b60ea63` | Cliente único da API no frontend (`src/api/`), tipos compartilhados, árvore guarda a análise no formato da API | 02, 04, 05 (C2, C3), 06 |
| `201052c` | `useCoachSettings`: configuração de LLM do perfil reconhecida em todos os modos | 01 (F9), 02, 03 (3.9), 06 |

## 2026-11-12 — sincronizado até `3d79911` (branch `feat/learn-repertoire`)

| Commit | Mudança no código | Documentos atualizados |
|---|---|---|
| `3d79911` fix: let the repertoire drill hand over to Stockfish at any point | Correções do primeiro teste manual: progresso recolhido por padrão, botão "Jogar contra o Stockfish a partir daqui" no drill, resumo da sessão com "voltar de onde parei" e "jogar a posição atual" | README, 01 (F15), 07 (seção "Correções do primeiro teste manual"), HTML |

## 2026-11-11 — sincronizado até `beca22e` (branch `feat/learn-repertoire`)

| Commit | Mudança no código | Documentos atualizados |
|---|---|---|
| `beca22e` feat: show repertoire progress per variation and train a chosen line | Painel de progresso (geral e por variante/subvariante, linhas concluídas e pendentes) e treino de uma linha escolhida | README, 01 (F15), 06 (mapa), 07 (nova seção "Progresso por variante"), HTML |

## 2026-11-11 — sincronizado até `0eedac7` (branch `feat/learn-repertoire`)

| Commit | Mudança no código | Documentos atualizados |
|---|---|---|
| `0eedac7` feat: let the coach present the opening and explain theory moves | `POST /api/repertoire/intro` e `/explain-move`; `opening_overview`, `theory_move_context`, `get_position_analysis`; prompts em português; fase `intro` e painel "Por que esse lance?" no frontend; testes com o Stockfish substituído | README, 01 (F15, testes), 02 (API, módulos, componentes), 03 (sequência do explain-move), 05 (D1), 06 (mapa, convenções), 07 (Fases 4 e 6), HTML, `CLAUDE.md` |

Com isso o modo repertório está completo (Fase 6); falta só o teste manual no navegador.

## 2026-11-11 — sincronizado até `7bcd979` (branch `feat/learn-repertoire`)

| Commit | Mudança no código | Documentos atualizados |
|---|---|---|
| `7bcd979` feat: play on against Stockfish when the repertoire line ends | Partida real contra o Stockfish depois da teoria (Fase 5 adiantada): respostas via `/engine-move`, análise dos lances fora da teoria, precisão via `/game-stats`, opções de continuação abaixo do tabuleiro | README, 01 (F15), 02 (componentes), 03 (3.7, sequência do playout), 07 (Fase 5), HTML |

## 2026-11-11 — sincronizado até `c86cf8e` (branch `feat/learn-repertoire`)

| Commit | Mudança no código | Documentos atualizados |
|---|---|---|
| `c86cf8e` feat: drill repertoire lines with a confirmation before leaving theory | Drill completo (`drill.ts` + `RepertoireTrainer`), modal ao sair da teoria com avaliação do Stockfish, dica/seta, resumo da sessão; `playout` provisório; utilitários em `chess/utils.ts` | README, 02 (componentes), 03 (3.7 nova; decisão do motor virou 3.8), 04 (padrões do frontend), 06 (mapa), 07 (Fase 3), HTML |

## 2026-11-11 — sincronizado até `49cd306` (branch `feat/learn-repertoire`)

| Commit | Mudança no código | Documentos atualizados |
|---|---|---|
| `36f0327` chore: name the browser tab and mention the LLM on the landing page | Título da aba e legenda da tela inicial (alterações locais que estavam pendentes) | README (nenhuma alteração pendente) |
| `49cd306` feat: add the learn-repertoire entry point and opening picker | Botão "Aprender repertório", `RepertoirePicker`, `RepertoireTrainer` (por enquanto só carrega a árvore), cliente tipado `repertoire/api.ts`, telas novas no `App` | 02 (componentes, telas), 03 (navegação), 07 (Fase 2 concluída), README, HTML |

Também: 05 (A5) registra que o provedor Ollama foi removido de propósito e está planejado para depois.

## 2026-11-11 — sincronizado até `a719b4c` (branch `feat/learn-repertoire`)

| Commit | Mudança no código | Documentos atualizados |
|---|---|---|
| `a719b4c` feat: add repertoire catalog and theory tree endpoints | Novo `repertoire_service` com catálogo (família → variante, cor sugerida) e árvore de teoria; `GET /api/repertoire/catalog` e `GET /api/repertoire/tree`; índice de aberturas virou `OpeningsIndex(named, book, lines)` | README, 01 (F15, testes), 02 (módulos, API, dependências), 04 (trie, índice tipado), 05 (A7), 06 (mapa, contratos), HTML |

Também nesta sincronização:

- Criado [07-modo-repertorio.md](07-modo-repertorio.md) com o plano aprovado do novo modo e a tabela de status por fase.
- Corrigida a menção ao provedor Ollama: a alteração local nunca foi commitada e não está mais no código (05, A5).
- [CLAUDE.md](../CLAUDE.md) passa a apontar para o trabalho em andamento.

## 2026-11-11 — sincronizado até `2ab6da0`

Commits cobertos: `5ceeb35`, `2247f0c`, `2ab6da0`.

| Commit | Mudança no código | Documentos atualizados |
|---|---|---|
| `5ceeb35` perf: preload the openings dataset when the server starts | `lifespan` do FastAPI dispara uma *thread* que indexa `openings.tsv` (~5 s) ao iniciar; `load_openings` passou de `@lru_cache` para cache global + `threading.Lock` (`build_openings_index` faz o trabalho) | 01 (F12), 02, 04, HTML |
| `2247f0c` feat: analyse the engine's moves during training games | Lances do motor são classificados em segundo plano assim que jogados (`analyseInBackground`); no fim, `analyseMoves` só reprocessa falhas; `requestEngineAnalysis(move)` deriva ply/cor do `Move` (corrige *closure* desatualizada) | 01 (F3, F4), 02, 03 (3.2, 3.3, 3.4), 04, 05 (P1, P2, P4), HTML |
| `2ab6da0` feat: split the game report into stats and the coach's narrative | Novo `POST /api/game-stats` (determinístico); `POST /api/game-report` recebe `stats` e devolve só `report`, com erros HTTP 400/502/500 (antes: `report_error` em HTTP 200); frontend com estados `stats` e `coach: CoachReport` e `ReportContext` para reenviar só a narrativa | 01 (F6, F14), 02 (API, modelo de dados), 03 (3.2, 3.4, 3.5), 04, 05 (C6, C9), HTML |

Também nesta sincronização: criados [06-guia-para-ia.md](06-guia-para-ia.md) e este changelog; quadro de sincronização adicionado ao [README.md](README.md); criado o [CLAUDE.md](../CLAUDE.md) na raiz, que aponta para o guia e é carregado automaticamente pelo Claude Code.

## 2026-11-11 — versão inicial, até `3d0bcf8`

Primeira versão da documentação, extraída da leitura do código: features, arquitetura, fluxos, design patterns e observações técnicas.
