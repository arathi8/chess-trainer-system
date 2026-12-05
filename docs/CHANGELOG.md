# Documentation changelog

Each entry records one sync of this folder with the code. The most recent is at the top. File names are given as they are today (the files were renamed to English in the 2026-12-03 sync up to `7041105`).

## 2026-12-04 — synced up to `fe57a53` (branch `feat/saved-game-analysis`)

| Commit(s) | Change in the code | Documents updated |
|---|---|---|
| `fe57a53` | The repertoire's end-of-line card holds only the choices and takes the centre's width, so the board keeps its size when a line ends | 07 (Phase 5) |

## 2026-12-04 — synced up to `8423fd4` (branch `feat/saved-game-analysis`)

| Commit(s) | Change in the code | Documents updated |
|---|---|---|
| `422c791` | Saved game analyses: `game_analyses` and `game_analysis_texts` tables, `/users/me/analyses`, `analysis_service`; own, imported and famous games reopen with their engine analyses, stats and coach texts, and whatever is missing shows as not computed with a way to compute it (`useGameArchive`, `SavedAnalyses`, `has_analysis` in the history) | 01 (F16, F21), 02 (modules, API, data model), 03 (3.5b), 05 (C11), 06 (invariant 4, map, contracts), `CLAUDE.md` |
| `a318fa3`, `97f7600` | The material edge beside each player's name in every game (`PlayerRow`); an evaluation bar beside the board when Stockfish's evaluation of the position is known and may show (`EvalBar`, `evaluationAt`) | 01 (F8), 02 (modules), 06 (map) |
| `e0c7699` | The evaluation graph at the top of the report (`EvalGraph`), from the moves' analyses | 01 (F6), 02 (modules) |
| `b85c076`, `96e2d4d` | The report in sections that open and close (`ReportSection`), and each section of the coach's report too (`splitCoachSections`) | 01 (F6), 02 (modules) |
| `a2b40f5` | Move explanations and "why this move?" written in short titled sections (`SHORT_SECTIONS`), shown as a "Coach's analysis" part that opens and closes with its sections inside; the opening's presentation in sections too | 01 (F7), 02 (modules) |
| `8423fd4` | The profile's games in one "Saved games" section with three parts (against Stockfish, famous, imported); `Collapsible` shared by the report, the move explanation and the profile | 01 (F6, F16, F21), 02 (modules) |

## 2026-12-04 — synced up to `af5307a` (branch `feat/learning-path`)

| Commit(s) | Change in the code | Documents updated |
|---|---|---|
| `cb8b3e2` | "Prompt only": every coach panel shows only the prompt; texts are asked again on a language change instead of translated, and failed ones again when the LLM settings change | 01 (F10), 02 (`useCoachTexts`) — in the same commit |
| `302bd87` | A loaded game opens on its starting position; the user's side is read from the PGN headers (`recognisedSide`); a study mode for games the user did not play, always used for famous games (`StudiedGame`, `study` in `/coach/move` and `/coach/report`) | 01 (F2, F5, F7, F20), 02 (API, modules), 03 (3.5, 3.6), 04, 06, README; HTML |
| `af5307a` | A neutral report on a studied game: both sides' stats (`opponent_stats`), `generate_study_report_prompt`, both players side by side on the report screen | 01 (F5), 02 (API), 03 (3.5), 06, README; HTML |

## 2026-12-04 — synced up to `dee785b` (branch `feat/learning-path`)

| Commit(s) | Change in the code | Documents updated |
|---|---|---|
| `a210f78` | `rating_service`: a FIDE-like rating from assessment games, seeded by a reported rating; `player_ratings` and `assessments` tables; `/users/me/rating` and `/users/me/assessments` | 01 (F20), 02 (modules, API, data model), 05 (D6), 06 |
| `9a178ea` | The coach's language follows the player's category (`LEVEL_GUIDANCE`, `closing_lines`, `level` in `LLMRequest`) | 01 (F20), 02 (API), 04, 06 |
| `777e4a2` | Ten famous games bundled in `app/resources/famous_games.pgn`; `GET /repertoire/famous-games` | 01 (F20), 02, 06 |
| `c6e4066` | `learning_path_service`: the cycle derived on each request, deterministic recommendations, reviews, skips and settings (`game_reviews`, `path_skips`, `learning_path_settings`) | 01 (F20), 02, 03 (3.7c), 04, 05 (C11), 06, `CLAUDE.md`; HTML |
| `d333dcb` | The interface: the assessment invite, the "Training plan" screen and the next-step card in every tool's report | 01 (F20), 02 (components), 03 (3.1, 3.7c), 04, 06; HTML |
| `dee785b` | The home screen centred on the plan, with the tools beside it and renamed; "Back to the plan"; handlers named by action | 01 (F1), 02, 03 (3.1), 04, 06, `CLAUDE.md`, README; HTML |

## 2026-12-04 — synced up to `452f731` (branch `feat/coached-game`)

| Commit(s) | Change in the code | Documents updated |
|---|---|---|
| `85d5068` | `position_service`: a position's strategic facts and the moves a text names | 01 (F19), 02, 04, 06 |
| `896b5fe` | `POST /api/coach/position`: the comment without suggesting moves, with a deterministic guard | 01 (F19), 02 (API), 03 (3.7b), 04, 06, `CLAUDE.md`; HTML |
| `452f731` | The coached game mode in `GameBoard` (every move / on demand), its home entry and history Event | 01 (F19), 02, 03, README |

## 2026-12-03 — synced up to `b568288` (branch `integration-layout`)

| Commit(s) | Change in the code | Documents updated |
|---|---|---|
| `5d918af` | `openings.tsv` in `backend/app/resources/`, inside the app package (`RESOURCES_DIR` relative to `app/`) | 02, 06, 07, README, `CLAUDE.md` |
| `4362357` | The tables join the connection and sessions in `database.py` (`models.py` is gone: "model" also means an LLM model here) | 02 (modules, data model, diagram), 06, `CLAUDE.md`; HTML |
| `b568288` | Every prompt in `app/prompts.py` (from `llm_service`, `report_service` and `services/language.py`), unchanged | 01 (F7, F18), 02, 03 (3.4, 3.6), 04, 05 (D1, D2), 06 (map, conventions), `CLAUDE.md`; HTML |

## 2026-12-03 — synced up to `7041105` (branch `integration-layout`)

The whole documentation (this folder and `CLAUDE.md`) is now in English, and the files have English names: `02-architecture.md`, `03-flows.md`, `05-technical-notes.md`, `06-ai-guide.md`, `07-repertoire-mode.md`, `architecture.html`. The branch `refactor/backend-layout` was renamed `integration-layout`, carrying every integration phase for a single PR.

| Commit(s) | Change in the code | Documents updated |
|---|---|---|
| `e0b0b00` | Removed code nothing used: `countLines`, the `repertoire.tryAgain` key, six CSS rules, `get_move_analysis`'s `time_limit` | 05 (C13), 07 |
| `a9905f0` | Shared frontend helpers: `gameFromPgn`, `percent`, `isPlyOf` (`chess/utils.ts`), `colorLabel` (`i18n/labels.ts`) | 02, 04, 06, `CLAUDE.md` |
| `df85e23` | Backend repetition removed: `scored_candidates` (engine), `build_repertoire_tree` uses `opening_lines_of`, `_progress_of` (progress routes) | 02, 04, 06 |
| `88e3133` | The profile's progress summary in one database query; a test pins its result | 02 (API), 05 (P6) |
| `7041105` | The repertoire catalog and theory trees built once and cached | 01 (F12), 02, 04, 05 (P6), 06 (pitfalls), `CLAUDE.md`; HTML |

## 2026-12-03 — synced up to `51abefc` (branch `refactor/backend-layout`)

| Commit(s) | Change in the code | Documents updated |
|---|---|---|
| `e11a80f` | The bundled Stockfish is looked for in `backend/stockfish/` (it was looked for in `backend/services/stockfish/`) | 06 (pitfalls) |
| `9f55084` | `paths.py`: every file path of the backend in one module | 02, 06 |
| `33cf9c1` | The application in `backend/app/` (`main.py` instead of `chess_trainer_system_server.py`, imports with `app.`); `pyproject.toml` with the pytest configuration | every document citing backend paths; `CLAUDE.md`; root README; HTML |
| `f74cf62` | `openings.tsv` in `backend/resources/`; `backend/data/` entirely outside git | 02, 06 |
| `fc257c3`, `61cdbe5` | The CLI renamed to `cli.py`; it asks for the "Prompt only" provider | 01 (F11), 02 |
| `51abefc` | `requirements-dev.txt` (pytest, httpx2, requests) | 05 (A1, A2), 06, `CLAUDE.md`, root README |

## 2026-12-03 — synced up to `b0f4bdd` (branch `feat/repertoire-profile`)

| Commit(s) | Change in the code | Documents updated |
|---|---|---|
| `ae8f7f4` | In the drill, a cited line opened from the current position leaves the list when the user goes back to it (it does not show the answer) | 06, 07 |
| `eb6ea2a` | Repertoire play-outs in the history (`saveFinishedGame`, `gameHistory.ts`), with `Event`, `Opening` and `ECO`; the history reads those headers from the PGN | 01 (F15, F16), 02 (modules, API), 03 (3.1), 07 |
| `e30e080` | The `repertoire_progress` table and `/api/users/me/repertoire-progress` (summary per opening; `/lines` lists and records lines); `line_keys` and `opening_entry` in `repertoire_service`; the `not_a_line` error | 02 (API, database), 05 (C11), 06; HTML |
| `d353fba` | The trainer loads and saves the completed lines (signed in) | 01 (F15), 07 |
| `b0f4bdd` | A "Repertoire" section in the profile, with a button to train | 01 (F16), 02, 03 (3.1) |

## 2026-12-03 — synced up to `d3242e7` (branch `refactor/shared-board`)

| Commit(s) | Change in the code | Documents updated |
|---|---|---|
| `3d06a3d` | Shared icons, `keepFocusOff` and the LLM form's fields (`LLMProviderFields`) | 02 |
| `68c49ae` | The board (`ChessBoardView`) and navigation (`useMoveNavigation`) taken out of `GameBoard` | 02, 04, 06 |
| `adc9f50` | Accuracy and count-per-classification blocks (`StatsSummary`) used by the report, the play-out and the session summary | 02 |
| `2cc6e01`, `402e676` | `POST /api/coach/translate`; `useCoachTexts` keeps each coach text per language and translates the ones on screen when the language changes (`CoachTextView`, `MoveCoachPanel`) | 01 (F7, F18), 02 (API, modules), 03 (3.10), 04, 06; HTML |
| `940a5cd`, `c09532a` | Coordinates drawn once; the language switcher in each screen's header | 01 (F18), 02 |
| `b7cc78f` | `useEngineGame`: the game against Stockfish of training and the repertoire's play-out (the play-out records `grace_applied` too) | 02, 03 (3.3, 3.4), 04, 05 (C10), 06, 07; HTML |
| `d3242e7` | The repertoire uses the tree's board, move list, navigation and links; "why this move?" follows the board's move; moves outside theory in gold. The separate preview, `resolvePgnOnLines` and `moveToUci` are gone | 01 (F8, F15, F17), 02, 05 (C1, C10), 06, 07; `CLAUDE.md` |

## 2026-12-03 — synced up to `f4a4098` (branch `feat/i18n`)

| Commit(s) | Change in the code | Documents updated |
|---|---|---|
| `bbe934a` | Prompts written once, in English, with the instruction on the answer's language (`services/language.py`), which comes from `Accept-Language` | 01 (F18), 02, 04, 05 (D1), 06 (map, conventions), `CLAUDE.md` |
| `ed8d70b` | react-i18next with typed messages; the client sends the language | 02, 04, 06 |
| `5228d6d` | Coded errors (`ApiError`), translated in the frontend; a single `errorText` | 02 (API), 04, 05 (C8), 06 |
| `052dda2` | PT \| EN switcher and the language saved in the profile (`user_preferences`) | 01, 02 (database, API), 03 (3.10) |
| `f44ec9a` | Classifications, terminations and labels shared between screens | 02, 04 |
| `5ca2626` … `f4a4098` | Every screen translated; room for the switcher in the coach panel | 01 (F18), 06 |

## 2026-12-03 — synced up to `201052c` (branch `refactor/coach-settings`)

The first sync after the merges into `develop`; it also covers what came in through other branches without going through this folder.

| Commit(s) | Change in the code | Documents updated |
|---|---|---|
| PR #5 (`39afe66` … `9395507`) | Navigation: a tree of moves with a cursor, buttons and keyboard, variations in analysis, the move highlighted, click to move, a board that fits the screen, the coach panel above the report | 01 (F3, F7, F8), 02, 03, 04, 06 |
| PR #7 (`7532b78`, `83861b9`) | Account and profile: SQL database, login by token, profile and photo, game history, friends and presence, saved LLM settings with the key encrypted; `HomePage.tsx` removed | 01 (F9, F16), 02 (context, modules, API, database), 03 (3.1), 04, 05 (C4, C11, security), 06 |
| PR #9 (`0c6296a`, `e25f3a3`, `ab665b6`) | The coach cites moves in numbered PGN, and they become links (training, analysis and repertoire) | 01 (F17), 02, 06, 07 |
| `7ac7236` | The tests' database isolated in a `conftest.py` | 01 (F14), 06 (conventions) |
| `4694e18` | Routes grouped: `/engine` (the only one that runs Stockfish), `/coach` (the only one that calls the LLM, receives the analysis ready, answers `{text}`), `/report`, `/repertoire`; one router per group and contracts in `schemas.py` | all; HTML; `CLAUDE.md`; root README |
| `b60ea63` | A single API client in the frontend (`src/api/`), shared types, the tree keeps the analysis in the API's format | 02, 04, 05 (C2, C3), 06 |
| `201052c` | `useCoachSettings`: the profile's LLM settings recognised in every mode | 01 (F9), 02, 03 (3.9), 06 |

## 2026-11-12 — synced up to `3d79911` (branch `feat/learn-repertoire`)

| Commit | Change in the code | Documents updated |
|---|---|---|
| `3d79911` fix: let the repertoire drill hand over to Stockfish at any point | Fixes from the first manual test: progress collapsed by default, a "Play against Stockfish from here" button in the drill, a session summary with "go back to where I was" and "play the current position" | README, 01 (F15), 07 (section "Fixes from the first manual test"), HTML |

## 2026-11-11 — synced up to `beca22e` (branch `feat/learn-repertoire`)

| Commit | Change in the code | Documents updated |
|---|---|---|
| `beca22e` feat: show repertoire progress per variation and train a chosen line | Progress panel (overall and per variation/subvariation, completed and pending lines) and training of a chosen line | README, 01 (F15), 06 (map), 07 (new section "Progress per variation"), HTML |

## 2026-11-11 — synced up to `0eedac7` (branch `feat/learn-repertoire`)

| Commit | Change in the code | Documents updated |
|---|---|---|
| `0eedac7` feat: let the coach present the opening and explain theory moves | `POST /api/repertoire/intro` and `/explain-move`; `opening_overview`, `theory_move_context`, `get_position_analysis`; prompts in Portuguese; the `intro` phase and the "Why this move?" panel in the frontend; tests with Stockfish replaced | README, 01 (F15, tests), 02 (API, modules, components), 03 (explain-move sequence), 05 (D1), 06 (map, conventions), 07 (Phases 4 and 6), HTML, `CLAUDE.md` |

With that the repertoire mode is complete (Phase 6); only the manual browser test is missing.

## 2026-11-11 — synced up to `7bcd979` (branch `feat/learn-repertoire`)

| Commit | Change in the code | Documents updated |
|---|---|---|
| `7bcd979` feat: play on against Stockfish when the repertoire line ends | A real game against Stockfish after theory (Phase 5 brought forward): replies through `/engine-move`, analysis of the moves outside theory, accuracy through `/game-stats`, continuation options below the board | README, 01 (F15), 02 (components), 03 (3.7, playout sequence), 07 (Phase 5), HTML |

## 2026-11-11 — synced up to `c86cf8e` (branch `feat/learn-repertoire`)

| Commit | Change in the code | Documents updated |
|---|---|---|
| `c86cf8e` feat: drill repertoire lines with a confirmation before leaving theory | The full drill (`drill.ts` + `RepertoireTrainer`), a dialog before leaving theory with Stockfish's evaluation, hint/arrow, session summary; a placeholder `playout`; helpers in `chess/utils.ts` | README, 02 (components), 03 (new 3.7; the engine's decision became 3.8), 04 (frontend patterns), 06 (map), 07 (Phase 3), HTML |

## 2026-11-11 — synced up to `49cd306` (branch `feat/learn-repertoire`)

| Commit | Change in the code | Documents updated |
|---|---|---|
| `36f0327` chore: name the browser tab and mention the LLM on the landing page | The tab's title and the home screen's caption (local changes that were pending) | README (no pending changes) |
| `49cd306` feat: add the learn-repertoire entry point and opening picker | A "Learn repertoire" button, `RepertoirePicker`, `RepertoireTrainer` (for now it only loads the tree), the typed client `repertoire/api.ts`, new screens in `App` | 02 (components, screens), 03 (navigation), 07 (Phase 2 done), README, HTML |

Also: 05 (A5) records that the Ollama provider was removed on purpose and is planned for later.

## 2026-11-11 — synced up to `a719b4c` (branch `feat/learn-repertoire`)

| Commit | Change in the code | Documents updated |
|---|---|---|
| `a719b4c` feat: add repertoire catalog and theory tree endpoints | A new `repertoire_service` with a catalog (family → variation, suggested colour) and a theory tree; `GET /api/repertoire/catalog` and `GET /api/repertoire/tree`; the openings index became `OpeningsIndex(named, book, lines)` | README, 01 (F15, tests), 02 (modules, API, dependencies), 04 (trie, typed index), 05 (A7), 06 (map, contracts), HTML |

Also in this sync:

- Created [07-repertoire-mode.md](07-repertoire-mode.md) with the approved plan of the new mode and the status table per phase.
- Fixed the mention of the Ollama provider: the local change was never committed and is no longer in the code (05, A5).
- [CLAUDE.md](../CLAUDE.md) points to the work in progress.

## 2026-11-11 — synced up to `2ab6da0`

Commits covered: `5ceeb35`, `2247f0c`, `2ab6da0`.

| Commit | Change in the code | Documents updated |
|---|---|---|
| `5ceeb35` perf: preload the openings dataset when the server starts | FastAPI's `lifespan` starts a *thread* that indexes `openings.tsv` (~5 s) at startup; `load_openings` went from `@lru_cache` to a global cache + `threading.Lock` (`build_openings_index` does the work) | 01 (F12), 02, 04, HTML |
| `2247f0c` feat: analyse the engine's moves during training games | The engine's moves are classified in the background as soon as they are played (`analyseInBackground`); at the end, `analyseMoves` only retries failures; `requestEngineAnalysis(move)` derives the ply/colour from the `Move` (fixes a stale *closure*) | 01 (F3, F4), 02, 03 (3.2, 3.3, 3.4), 04, 05 (P1, P2, P4), HTML |
| `2ab6da0` feat: split the game report into stats and the coach's narrative | A new `POST /api/game-stats` (deterministic); `POST /api/game-report` receives `stats` and returns only `report`, with HTTP errors 400/502/500 (before: `report_error` in an HTTP 200); the frontend with `stats` and `coach: CoachReport` states and a `ReportContext` to resend only the narrative | 01 (F6, F14), 02 (API, data model), 03 (3.2, 3.4, 3.5), 04, 05 (C6, C9), HTML |

Also in this sync: created [06-ai-guide.md](06-ai-guide.md) and this changelog; a sync table added to [README.md](README.md); created the root [CLAUDE.md](../CLAUDE.md), which points to the guide and is loaded automatically by Claude Code.

## 2026-11-11 — initial version, up to `3d0bcf8`

The documentation's first version, taken from reading the code: features, architecture, flows, design patterns and technical notes.
