# 06 — Guia para assistentes de IA

Contexto condensado para uma sessão nova (Claude ou outra IA generativa) começar a trabalhar no projeto sem reler todo o código. Para detalhes, siga os links para os outros documentos.

> **Antes de confiar neste guia**, confira se o código mudou desde a última sincronização (commit registrado em [README.md](README.md)): `git log --oneline <commit>..HEAD`. Se houver commits novos, leia os diffs e atualize esta pasta seguindo a seção 6.7.

## 6.1 O que é o projeto (em 5 linhas)

- Treinador de xadrez web para a disciplina MC857A (UNICAMP, 2026/2). Frontend React + TypeScript, backend FastAPI + Python, Stockfish local via UCI, LLM via API compatível com OpenAI com chave do próprio usuário (BYOK).
- Três pontos de entrada: **Novo jogo** (partida de treino contra o Stockfish), **Carregar PGN** (análise de partida importada) e **Aprender repertório** (drill de linhas teóricas do catálogo Lichess + partida a partir da posição + explicações da LLM; detalhes em [07-modo-repertorio.md](07-modo-repertorio.md)).
- Ao fim, o jogador recebe estatísticas determinísticas (precisão, classificação dos lances, fases, temas táticos, abertura, momentos-chave) e um relatório escrito pela LLM; pode também pedir a explicação de qualquer lance, seu ou do oponente.
- Conta opcional (perfil, histórico de partidas, progresso no repertório, amigos, configuração de LLM salva), guardada num banco SQL via SQLAlchemy (SQLite por padrão).
- Aplicação em português e inglês (seletor PT | EN; o idioma vai em cada requisição como `Accept-Language` e fica salvo no perfil); código, comentários e mensagens de commit em inglês.

## 6.2 Invariantes — não quebrar

1. **Stockfish decide, LLM explica.** Classificação, precisão, temas táticos e teoria são calculados de forma determinística e passados ao prompt. Nunca peça à LLM para avaliar uma posição sem dados do motor nem deixe a LLM decidir se um lance é bom. Nas rotas, isso é estrutural: **só `/api/engine/*` roda o Stockfish e só `/api/coach/*` chama a LLM**, recebendo a análise do motor na requisição. Um endpoint novo do treinador herda `LLMRequest`, usa `answer()` e responde `CoachResponse {text}`.
2. **Prompts ancorados.** Os prompts proíbem citar lances ou linhas que não estejam nos dados. Ao mexer em prompts (`llm_service.generate_prompt`, `report_service.generate_report_prompt`), mantenha essa restrição.
3. **BYOK.** A chave da LLM vem da requisição (`provider`, `api_key`, `model`, `base_url`; no navegador fica em `sessionStorage`) ou, se a requisição não trouxer nenhuma e o usuário estiver logado, da configuração salva no perfil, criptografada. A da requisição sempre vence (`resolve_llm_settings`). O servidor nunca lê chave de variável de ambiente e nunca devolve a chave salva (só `has_api_key`).
4. **Requisições autossuficientes.** O servidor não guarda nada em memória entre requisições: qualquer dado necessário vem na requisição (ex.: `/coach/report` recebe de volta as `stats` geradas por `/report/stats`). O que persiste fica no banco e é encontrado pelo token.
5. **Feedback oculto durante o treino.** Os lances são analisados enquanto se joga, mas badges e explicações só aparecem quando a partida termina.
6. **Estatísticas antes da narrativa.** `/report/stats` (rápido, sem LLM) e `/coach/report` (LLM) são separados para que as estatísticas apareçam sem esperar a LLM e para que "Gerar novamente" refaça só a narrativa.
7. **O modo leniente nunca entrega a partida.** O motor só alivia dentro de `[GRACE_WIN_FLOOR, GRACE_WIN_CAP]` = [50%, 70%] de chance de vitória, nos primeiros 12 lances, e o relatório trata esses erros como reais (`lenient_plies`).
8. **Validação nos dois lados.** `chess.js` valida no cliente; `python-chess` revalida no servidor.

## 6.3 Mapa: onde mexer para…

| Objetivo | Arquivo(s) | Função / símbolo |
|---|---|---|
| Mudar faixas de classificação (Blunder, Mistake…) | [engine_service.py](../backend/app/services/engine_service.py) | `get_move_classification`; cores e glifos em `CLASSIFICATIONS` ([chess/classifications.ts](../frontend/src/chess/classifications.ts)) |
| Mudar força/comportamento do motor no treino | [engine_service.py](../backend/app/services/engine_service.py) | constantes `GRACE_*`, `VARIETY_*`, `TRAINING_MULTIPV`; `choose_lenient_move`, `choose_varied_move`, `get_engine_move` |
| Mudar fórmula de precisão, fases, temas táticos, momentos-chave | [report_service.py](../backend/app/services/report_service.py) | `move_accuracy`, `game_phase`, `error_tags`, `compute_game_stats`, `KEY_MOMENTS` |
| Mudar o texto de qualquer prompt (relatório, lance, repertório) | [llm_service.py](../backend/app/services/llm_service.py), [report_service.py](../backend/app/services/report_service.py) | texto em inglês, só aqui; a instrução de idioma em [language.py](../backend/app/services/language.py) (`answer_language`); `generate_report_prompt` ([report_service.py](../backend/app/services/report_service.py)), `generate_prompt`, `format_analysis_block` e os do repertório ([llm_service.py](../backend/app/services/llm_service.py)) |
| Mudar um texto da interface | [i18n/locales/](../frontend/src/i18n/locales) | `pt.ts` **e** `en.ts`; rótulos de códigos do backend em [i18n/labels.ts](../frontend/src/i18n/labels.ts) |
| Novo erro mostrado ao usuário | [routers/errors.py](../backend/app/routers/errors.py) | `ApiError(status, code, detail, **params)` + chave `errors.<code>` nos dois idiomas |
| Idioma: escolha, perfil, requisição | [i18n/index.ts](../frontend/src/i18n/index.ts), [useLanguage.ts](../frontend/src/i18n/useLanguage.ts), [routers/coach.py](../backend/app/routers/coach.py) | `currentLanguage`, `useLanguage`; `request_language` (Accept-Language) |
| Adicionar provedor LLM | [llm_service.py](../backend/app/services/llm_service.py) | entrada em `PROVIDER_DEFAULTS` (o frontend lê o catálogo de `/api/coach/providers` automaticamente) |
| Mudar identificação de abertura | [openings_service.py](../backend/app/services/openings_service.py) | `identify_opening`, `book_moves_from`; dados em `backend/resources/openings.tsv` |
| Regras do drill de repertório (resposta do oponente, cobertura, dica) | [drill.ts](../frontend/src/repertoire/drill.ts) | `pickOpponentMove`, `hintMove`, `classifyUserMove` |
| Progresso por variante (agrupamento, rótulo das linhas) | [drill.ts](../frontend/src/repertoire/drill.ts), [RepertoireTrainer.tsx](../frontend/src/components/RepertoireTrainer.tsx) | `listLines`, `groupLines`, `subOpeningName`; `progressPanel`, `lineLabel`, `MAX_OPEN_GROUPS` |
| Tela de treino de repertório (fases, modal fora da teoria, resumo) | [RepertoireTrainer.tsx](../frontend/src/components/RepertoireTrainer.tsx) | `onDrop`, `advance`, `stayInTheory`, `leaveTheory`, `startLine`, `enterPlayout`, `finishPlayout`, `showPgnMove` |
| Apresentação da abertura e "por que esse lance?" | [llm_service.py](../backend/app/services/llm_service.py) | `generate_opening_intro_prompt`, `generate_theory_move_prompt` (dados vêm de `opening_overview` / `theory_move_context`) |
| Catálogo e árvore do modo repertório | [repertoire_service.py](../backend/app/services/repertoire_service.py) | `list_repertoire_catalog`, `build_repertoire_tree`, `belongs_to`, `side_of_last_move` |
| Novo endpoint | `backend/app/routers/<grupo>.py` + [schemas.py](../backend/app/schemas.py) + `frontend/src/api/<grupo>.ts` | contrato Pydantic + rota no router do grupo certo (motor em `engine`, LLM em `coach`); lógica num serviço, não na rota; uma função tipada no módulo `api/` correspondente |
| Chamadas HTTP do frontend | [api/client.ts](../frontend/src/api/client.ts) | `apiFetch`, `apiRequest`, `apiGet`, `apiPost`, `ApiError`; nunca chame `fetch` fora daqui |
| Partida contra o Stockfish (treino e play-out do repertório) | [useEngineGame.ts](../frontend/src/useEngineGame.ts) | `start`, `playUserMove`, `requestEngineMove`, `analyse`, `waitForAnalyses`, `stop`, `runToken` |
| Fluxo da partida, fim de jogo, relatório | [GameBoard.tsx](../frontend/src/components/GameBoard.tsx) | `onDrop`, `playAnalysisMove`, `finishGame`, `analyseMoves`, `analyseImportedGame`, `submitReport`, `requestGameStats`, `requestCoachReport`, `explainMove` |
| Tabuleiro (os três modos) | [ChessBoardView.tsx](../frontend/src/components/ChessBoardView.tsx), [useFitSquare.ts](../frontend/src/useFitSquare.ts) | `movable`, `onMove`, `lastMove`, `above`/`below`; mover clicando (`pick`) |
| Navegação, variantes, lista de lances | [moveTree.ts](../frontend/src/moveTree.ts), [useMoveNavigation.ts](../frontend/src/useMoveNavigation.ts), [MoveList.tsx](../frontend/src/components/MoveList.tsx), [BoardControls.tsx](../frontend/src/components/BoardControls.tsx) | `addMove`, `navigate`, `variationsAt`, `lineTo`; `cursorId`/`tipId`; `KEYS` dos atalhos |
| Textos do treinador na tela (estado, erro, tradução ao trocar de idioma) | [useCoachTexts.ts](../frontend/src/useCoachTexts.ts), [CoachTextView.tsx](../frontend/src/components/CoachTextView.tsx), [MoveCoachPanel.tsx](../frontend/src/components/MoveCoachPanel.tsx) | `request`, `translate`, `view`; chaves `move:<id>`, `report`, `intro`, `theory:<ucis>`; prompt de tradução em `generate_translation` (`llm_service`) |
| Lances citados pelo treinador como links | [pgnLinks.ts](../frontend/src/pgnLinks.ts), [CoachMarkdown.tsx](../frontend/src/components/CoachMarkdown.tsx), [theoryTree.ts](../frontend/src/repertoire/theoryTree.ts) | `splitPgn`, `resolvePgnLine`, `playableMoves`; no repertório, `theoryMoveTree`; regra de notação em `PGN_NOTATION_RULE` (`report_service`) |
| De onde vem a configuração de LLM | [useCoachSettings.ts](../frontend/src/useCoachSettings.ts), [llm_settings_service.py](../backend/app/services/llm_settings_service.py) | `coach.source`; `resolve_llm_settings` |
| Progresso do repertório (salvo no perfil) | [routers/users.py](../backend/app/routers/users.py), [repertoire_service.py](../backend/app/services/repertoire_service.py), [api/account.ts](../frontend/src/api/account.ts) | `list_repertoire_progress`, `complete_line`; `line_keys` (mesmo formato do `pathKey` do drill), `opening_entry`; `fetchCompletedLines`, `saveCompletedLine` |
| PGN salvo no histórico | [gameHistory.ts](../frontend/src/gameHistory.ts), [game_service.py](../backend/app/services/game_service.py) | `historyPgn`; `HISTORY_HEADERS` / `read_headers` |
| Conta, perfil, amigos, presença | [routers/users.py](../backend/app/routers/users.py), [api/account.ts](../frontend/src/api/account.ts), [ProfilePage.tsx](../frontend/src/components/ProfilePage.tsx) | modelos em [models.py](../backend/app/models.py) |
| Exibição do relatório | [GameReport.tsx](../frontend/src/components/GameReport.tsx), [api/report.ts](../frontend/src/api/report.ts) | tipo `GameStats` (em `api/report.ts`), `CoachReport`; `TAG_LABELS`, `PHASE_LABELS`, `COUNT_ROWS` |
| Navegação entre telas | [App.tsx](../frontend/src/App.tsx) | estado `screen`, handlers `handle*` |
| Tema/cores | `frontend/src/index.css`, [CUSTOMIZATION.md](../frontend/CUSTOMIZATION.md) | variáveis CSS em `:root` |

**Contratos que cruzam a fronteira (mudar dos dois lados):**

- Formato de `PositionAnalysis` e `MoveAnalysis` (`engine_service.stringfy_engine_analysis` ↔ `schemas.py` ↔ `report_service` faz *parse* por regex de `best_move` e `evaluation` ↔ `api/types.ts`; a árvore de lances guarda a análise nesse mesmo formato).
- Chave de uma linha do repertório: UCIs desde a posição inicial, separados por espaço (`pathKey` em `drill.ts` ↔ `line_keys` no `repertoire_service`, guardada em `repertoire_progress`).
- Formato do nó da árvore de repertório (`repertoire_service.build_repertoire_tree` ↔ `RepertoireNode` em `schemas.py` ↔ `api/repertoire.ts`).
- Formato de `stats` (`report_service.compute_game_stats` + `opening` ↔ `GameStats` em `api/report.ts` ↔ `generate_report_prompt`, que lê as chaves de volta).
- Respostas do treinador: sempre `{text}` (`CoachResponse`).
- Códigos de classificação (`"Best Move"`, …) ↔ [chess/classifications.ts](../frontend/src/chess/classifications.ts); temas (`"hung_piece"`, …), fases e términos ↔ chaves de tradução (`tag`, `phase`, `outcome`) e `TAG_DESCRIPTIONS`.
- Códigos de erro (`ApiError`) ↔ chaves `errors.<code>` nos dois arquivos de idioma.
- Idiomas oferecidos: `Language` em `schemas.py` = `LANGUAGES` em `services/language.py` (há teste) = `LANGUAGES` em `frontend/src/i18n`.

## 6.4 Como rodar e testar

```bash
# backend (porta 8000; Swagger em /docs)
cd backend
python -m venv .venv && .venv/Scripts/activate   # Linux/macOS: source .venv/bin/activate
# (pode já existir um .venv na RAIZ do repositório: nesse caso use ../.venv/Scripts/python.exe)
pip install -r requirements-dev.txt               # requirements.txt + pytest, httpx2 e requests (testes e CLI)
python -m app.main                                # o app fica em backend/app/; cria backend/data/chess_trainer.db (e encryption.key) se faltarem

# testes (testes com motor são pulados se o Stockfish não for encontrado)
cd backend && python -m pytest tests -q

# frontend (porta 5173)
cd frontend && yarn install && yarn dev
```

Stockfish: `STOCKFISH_PATH`, ou binário em `backend/stockfish/`, ou no `PATH`. Para usar o app sem chave de LLM, escolha o provedor **Somente prompt** em "Configurar LLM": as respostas mostram o prompt gerado.

## 6.5 Convenções observadas no repositório

- Commits no padrão *Conventional Commits*, em inglês e no imperativo: `feat:`, `fix:`, `perf:`, `refactor:`, `chore:`. Corpo explica o *porquê*. Commits feitos com ajuda do Claude terminam com `Co-Authored-By: Claude ...`.
- Branches: `feat/<nome>`; integração em `develop`; principal `main`.
- Textos de UI só em `frontend/src/i18n/locales/` (`t('chave')`; o TypeScript recusa chave inexistente e tradução faltando). Frases com trecho em destaque usam `<Trans>`; contagens usam plural (`_one`/`_other`). Estado que vira texto (resultado da partida, mensagens do play-out) é guardado como código e traduzido ao mostrar. Identificadores, comentários e logs em inglês.
- Backend: funções puras sempre que possível, constantes de ajuste em MAIÚSCULAS no topo do módulo, testes em `backend/tests/` com análises sintéticas (sem motor) e `@needs_stockfish` para os que precisam do motor. Endpoints do treinador recebem a análise na requisição, então seus testes não precisam do motor. Testes que usam o banco pegam a fixture `api` (banco vazio) e `register` do [conftest.py](../backend/tests/conftest.py), que aponta o banco para um arquivo temporário.
- Prompts: escritos uma vez, em inglês, em `llm_service`/`report_service` (`backend/app/services/`), terminando com `answer_language(language)`; o treinador responde no idioma da requisição. Um prompt novo mantém persona, "não invente lances fora dos dados", limite de tamanho e a instrução de idioma.
- Erros que o usuário vê: `raise ApiError(status, "codigo", "English detail", **params)` ([routers/errors.py](../backend/app/routers/errors.py)) e a tradução do código em `errors` nos dois arquivos de idioma.
- Frontend: componentes funcionais com hooks; sem biblioteca de estado nem roteador; estado usado em código assíncrono fica em `useRef`; chamadas ao backend só pelo pacote `api/`.

## 6.6 Armadilhas conhecidas

- `GameBoard.tsx` (~600 linhas) serve ao treino e ao PGN importado (`mode: 'training' | 'review'`): teste os dois fluxos. O que ele divide com o `RepertoireTrainer` (`ChessBoardView`, `MoveList`, `useMoveNavigation`, `MoveCoachPanel`, `useCoachTexts`, `useEngineGame`, `StatsSummary`) afeta os três modos.
- Com a partida em andamento, uma linha aberta a partir do último lance (link do treinador no repertório) vira temporariamente a linha principal da árvore. Por isso os lances da partida usam `addMove(…, main = true)` e a ponta vem de `tipId`/`tipRef` (`useEngineGame`), não de `lineEnd(tree, ROOT)`.
- React `StrictMode` executa efeitos duas vezes em desenvolvimento: efeitos de inicialização usam *refs* de guarda (`gameStartedRef`, `autoAnalysisStartedRef`).
- Não derive número do lance/cor do estado do React dentro de callbacks assíncronos (ele pode estar desatualizado); use o id do nó da árvore, o objeto `Move` do `chess.js` ou a FEN (`plyFromFen`), e leia a árvore atual por `treeRef`.
- Não há migrações: depois de mudar um modelo em `models.py`, apague `backend/data/chess_trainer.db` (os testes usam um banco temporário próprio).
- Caminhos de arquivo só em [app/paths.py](../backend/app/paths.py): não calcule caminhos a partir de `__file__` num módulo (foi assim que o Stockfish era procurado em `backend/services/stockfish/`, corrigido em `e11a80f`). Arquivos do projeto vão em `backend/resources/`; `backend/data/` é só estado local e fica inteira fora do git.
- O backend roda de dentro de `backend/` (`python -m app.main`, `python -m pytest`), e os imports internos usam o prefixo `app.` (`from app.schemas import …`).
- Ply é 0-based: par = brancas. `turnNumber = floor(ply/2) + 1`.
- Avaliações em `PositionAnalysis.evaluation` são sempre do ponto de vista das brancas; `move_delta` é do ponto de vista de quem jogou.
- O relatório exige pelo menos 3 lances do usuário analisados (`MIN_MOVES_FOR_REPORT`).
- Cada chamada ao motor abre um processo do Stockfish (profundidade 20, ~1–2 s). Evite multiplicar chamadas.
- Os dados do motor dentro dos prompts (`+0.30 pawns`, `Mate in 1 moves`, `e2e4 (e4)`) ficam em formato fixo (o prompt é em inglês); a interface os formata com `evaluationLabel` ([i18n/labels.ts](../frontend/src/i18n/labels.ts)).
- Lista completa de débitos: [05-observacoes-tecnicas.md](05-observacoes-tecnicas.md).

## 6.7 Como manter esta documentação atualizada

Ao sincronizar com novos commits:

1. `git log --oneline <último commit coberto>..HEAD` e `git diff <último commit coberto> HEAD` para ver o que mudou.
2. Atualize os arquivos afetados:
   - nova feature ou mudança de comportamento → [01-features.md](01-features.md)
   - endpoint, DTO, módulo, dependência → [02-arquitetura.md](02-arquitetura.md)
   - sequência de chamadas ou estados → [03-fluxos.md](03-fluxos.md)
   - padrão novo ou removido → [04-design-patterns.md](04-design-patterns.md)
   - débito resolvido ou novo → [05-observacoes-tecnicas.md](05-observacoes-tecnicas.md)
   - mapa, invariantes, armadilhas → este arquivo
   - diagramas → também em [arquitetura.html](arquitetura.html) (os blocos Mermaid estão duplicados em `<script type="text/plain">`)
3. Atualize o quadro de sincronização em [README.md](README.md) e o cabeçalho de [arquitetura.html](arquitetura.html). Se mudar alguma regra essencial ou convenção, ajuste também o [CLAUDE.md](../CLAUDE.md) da raiz.
4. Registre a sincronização em [CHANGELOG.md](CHANGELOG.md).

Escreva sempre a partir do código, não de suposições; cite o commit quando o comportamento mudou.
