# 06 — Guide for AI assistants

Condensed context for a new session (Claude or another generative AI) to start working on the project without rereading all the code. For details, follow the links to the other documents.

> **Before trusting this guide**, check whether the code changed since the last sync (the commit recorded in [README.md](README.md)): `git log --oneline <commit>..HEAD`. If there are newer commits, read the diffs and update this folder following section 6.7.

## 6.1 What the project is (in 5 lines)

- A web chess trainer for the MC857A course (UNICAMP, 2026/2). React + TypeScript frontend, FastAPI + Python backend, a local Stockfish over UCI, an LLM through an OpenAI-compatible API with the user's own key (BYOK).
- The **training plan** is the main path (signed in): an assessment game gives a FIDE-like rating and its category, and a cycle of repertoire lines, coached games and game analysis leads to the next assessment; every tool's report ends with the plan's next step. The tools it orbits stay directly at hand: **Free game** (against Stockfish), **Coached game** (the coach comments each position, never giving a move), **Analyse a game** (an imported PGN, an own or a famous game) and **Repertoire** (drill of theory lines from the Lichess catalog + a game from the position + the LLM's explanations; details in [07-repertoire-mode.md](07-repertoire-mode.md)).
- At the end, the player gets deterministic statistics (accuracy, move classification, phases, tactical themes, opening, key moments) and a report written by the LLM; they can also ask for an explanation of any move, theirs or the opponent's.
- An optional account (profile, game history, repertoire progress, friends, saved LLM settings), kept in a SQL database through SQLAlchemy (SQLite by default).
- The app in Portuguese and English (PT | EN switcher; the language goes with every request as `Accept-Language` and is saved in the profile); code, comments, commit messages and documentation in English.

## 6.2 Invariants — do not break

1. **Stockfish decides, the LLM explains.** Classification, accuracy, tactical themes and theory are computed deterministically and passed to the prompt. Never ask the LLM to evaluate a position without the engine's data, nor let the LLM decide whether a move is good. In the routes this is structural: **only `/api/engine/*` runs Stockfish and only `/api/coach/*` calls the LLM**, receiving the engine's analysis in the request. A new coach endpoint inherits `LLMRequest`, uses `answer()` and answers `CoachResponse {text}`.
2. **Anchored prompts.** The prompts forbid citing moves or lines that are not in the data. When changing prompts (`app/prompts.py`), keep that restriction.
3. **BYOK.** The LLM key comes from the request (`provider`, `api_key`, `model`, `base_url`; in the browser it lives in `sessionStorage`) or, if the request brings none and the user is signed in, from the settings saved in the profile, encrypted. The request's always win (`resolve_llm_settings`). The server never reads a key from an environment variable and never sends the saved key back (only `has_api_key`).
4. **Self-contained requests.** The server keeps nothing in memory between requests: any data needed comes in the request (e.g. `/coach/report` receives back the `stats` produced by `/report/stats`). What persists is in the database and found through the token (account, history, repertoire progress, the plan's data, friends, saved LLM settings and saved game analyses). The only memory kept is cached static data (the openings index, the repertoire catalog and trees), which gives every request the same answer — never per-user or per-game state.
5. **The coached game never suggests a move.** The comment gets the position's facts and Stockfish's evaluation, never its best move or line, and its answer is checked against the user's legal moves (`move_mentions`). Keep both when changing it.
6. **The rating, the path and the recommendations are deterministic.** `rating_service` and `learning_path_service` compute them from the stats and the database; the LLM only receives the category, as a level guidance for its language. The path is derived, not stored: keep counting from what happened (lines, games, assessments, reviews, skips), so free use of the tools keeps counting.
7. **Feedback hidden during training.** Moves are analysed while playing, but badges and explanations only show when the game ends.
8. **Statistics before the narrative.** `/report/stats` (fast, no LLM) and `/coach/report` (LLM) are separate so the statistics show without waiting for the LLM and "Generate again" redoes only the narrative.
9. **Lenient mode never throws the game.** The engine only eases off within `[GRACE_WIN_FLOOR, GRACE_WIN_CAP]` = [50%, 70%] win chance, in the first 12 moves, and the report treats those mistakes as real (`lenient_plies`).
10. **Validation on both sides.** `chess.js` validates in the client; `python-chess` validates again on the server.

## 6.3 Map: where to change things to…

| Goal | File(s) | Function / symbol |
|---|---|---|
| Change the classification bands (Blunder, Mistake…) | [engine_service.py](../backend/app/services/engine_service.py) | `get_move_classification`; colours and glyphs in `CLASSIFICATIONS` ([chess/classifications.ts](../frontend/src/chess/classifications.ts)) |
| Change the engine's strength/behaviour in training | [engine_service.py](../backend/app/services/engine_service.py) | the `GRACE_*`, `VARIETY_*`, `TRAINING_MULTIPV` constants; `scored_candidates`, `choose_lenient_move`, `choose_varied_move`, `get_engine_move` |
| Change the accuracy formula, phases, tactical themes, key moments | [report_service.py](../backend/app/services/report_service.py) | `move_accuracy`, `game_phase`, `error_tags`, `compute_game_stats`, `KEY_MOMENTS` |
| Change the text of any prompt (report, move, repertoire, translation), what data goes in and how | [prompts.py](../backend/app/prompts.py) | one function per prompt (`generate_prompt`, `generate_report_prompt`, `generate_opening_intro_prompt`, `generate_theory_move_prompt`, `generate_translation_prompt`); shared pieces at the top (`system_prompt`, `PGN_NOTATION_RULE`, `answer_language`, `SECTION_TITLES`, `REPERTOIRE_COACH`, `TAG_DESCRIPTIONS`). To see the result, the **Prompt only** provider shows the prompt on screen |
| Change an interface text | [i18n/locales/](../frontend/src/i18n/locales) | `pt.ts` **and** `en.ts`; labels for the backend's codes and for colours in [i18n/labels.ts](../frontend/src/i18n/labels.ts) |
| A new error shown to the user | [routers/errors.py](../backend/app/routers/errors.py) | `ApiError(status, code, detail, **params)` + an `errors.<code>` key in both languages |
| Language: choice, profile, request | [i18n/index.ts](../frontend/src/i18n/index.ts), [useLanguage.ts](../frontend/src/i18n/useLanguage.ts), [routers/coach.py](../backend/app/routers/coach.py) | `currentLanguage`, `useLanguage`; `request_language` (Accept-Language) |
| Add an LLM provider | [llm_service.py](../backend/app/services/llm_service.py) | an entry in `PROVIDER_DEFAULTS` (the frontend reads the catalog from `/api/coach/providers` automatically) |
| Change opening identification | [openings_service.py](../backend/app/services/openings_service.py) | `identify_opening`, `book_moves_from`; data in `backend/app/resources/openings.tsv` |
| Rules of the repertoire drill (opponent's reply, coverage, hint) | [drill.ts](../frontend/src/repertoire/drill.ts) | `pickOpponentMove`, `hintMove`, `classifyUserMove` |
| Progress per variation (grouping, line labels) | [drill.ts](../frontend/src/repertoire/drill.ts), [RepertoireTrainer.tsx](../frontend/src/components/RepertoireTrainer.tsx) | `listLines`, `groupLines`, `subOpeningName`; `progressPanel`, `lineLabel`, `MAX_OPEN_GROUPS` |
| The repertoire training screen (phases, leaving-theory dialog, summary) | [RepertoireTrainer.tsx](../frontend/src/components/RepertoireTrainer.tsx) | `onDrop`, `advance`, `stayInTheory`, `leaveTheory`, `startLine`, `enterPlayout`, `finishPlayout`, `showPgnMove` |
| The opening's presentation and "why this move?" | [prompts.py](../backend/app/prompts.py), [llm_service.py](../backend/app/services/llm_service.py) | `generate_opening_intro_prompt`, `generate_theory_move_prompt` (data from `opening_overview` / `theory_move_context`) |
| The repertoire mode's catalog and tree | [repertoire_service.py](../backend/app/services/repertoire_service.py) | `list_repertoire_catalog`, `build_repertoire_tree` (both cached: do not change what they return), `belongs_to`, `side_of_last_move` |
| A new endpoint | `backend/app/routers/<group>.py` + [schemas.py](../backend/app/schemas.py) + `frontend/src/api/<group>.ts` | a Pydantic contract + a route in the right group's router (engine in `engine`, LLM in `coach`); logic in a service, not in the route; a typed function in the matching `api/` module |
| The frontend's HTTP calls | [api/client.ts](../frontend/src/api/client.ts) | `apiFetch`, `apiRequest`, `apiGet`, `apiPost`, `ApiError`; never call `fetch` outside it |
| The coached game (facts, comment, guard) | [position_service.py](../backend/app/services/position_service.py), [prompts.py](../backend/app/prompts.py), [GameBoard.tsx](../frontend/src/components/GameBoard.tsx) | `strategic_features`, `move_mentions`; `generate_position_comment_prompt`, `POSITION_COMMENT_RULE`; `generate_position_comment` (`llm_service`); `commentPosition`, `CommentMode` |
| The rating (tables, update, categories) | [rating_service.py](../backend/app/services/rating_service.py), [routers/users.py](../backend/app/routers/users.py) | `ACCURACY_TO_RATING`, `BLUNDER_PENALTY`, `PLATFORM_OFFSETS`, `FIRST_WEIGHT`/`LATER_WEIGHT`, `CATEGORIES`; `add_assessment`, `report_rating` |
| The coach's language per level | [prompts.py](../backend/app/prompts.py), [routers/coach.py](../backend/app/routers/coach.py) | `LEVEL_GUIDANCE`, `closing_lines`; `player_level` |
| The learning path (stages, targets, recommendations, next step) | [learning_path_service.py](../backend/app/services/learning_path_service.py) | `STAGES`, `REPERTOIRE_TARGETS`, `COACHED_TARGET`, `CURATED_OPENINGS`, `opening_to_study`, `_next_step`, `learning_path` |
| The famous games | [famous_games.pgn](../backend/app/resources/famous_games.pgn), [famous_games_service.py](../backend/app/services/famous_games_service.py) | headers `Id`, `Name`, `Level`, `Theme`; `THEMES`; a test checks every game is legal |
| The plan in the interface (invite, screen, next step) | [TrainingPlan.tsx](../frontend/src/components/TrainingPlan.tsx), [NextStepCard.tsx](../frontend/src/components/NextStepCard.tsx), [AssessmentInvite.tsx](../frontend/src/components/AssessmentInvite.tsx), [learningPath.ts](../frontend/src/learningPath.ts), [App.tsx](../frontend/src/App.tsx) | `nextAction`, `runPathAction`, `fromPath`; the tools' `nextStep(refreshKey)` prop; labels in `i18n/labels.ts` (`nextStepLabel`, `stageProgressLabel`) |
| The game against Stockfish (training and the repertoire's play-out) | [useEngineGame.ts](../frontend/src/useEngineGame.ts) | `start`, `playUserMove`, `requestEngineMove`, `analyse`, `waitForAnalyses`, `stop`, `runToken` |
| The game flow, end of game, report | [GameBoard.tsx](../frontend/src/components/GameBoard.tsx) | `onDrop`, `playAnalysisMove`, `finishGame`, `analyseMoves`, `analyseImportedGame`, `submitReport`, `requestGameStats`, `requestCoachReport`, `explainMove` |
| The board (the three modes) | [ChessBoardView.tsx](../frontend/src/components/ChessBoardView.tsx), [useFitSquare.ts](../frontend/src/useFitSquare.ts) | `movable`, `onMove`, `lastMove`, `above`/`below`; click to move (`pick`) |
| Navigation, variations, move list | [moveTree.ts](../frontend/src/moveTree.ts), [useMoveNavigation.ts](../frontend/src/useMoveNavigation.ts), [MoveList.tsx](../frontend/src/components/MoveList.tsx), [BoardControls.tsx](../frontend/src/components/BoardControls.tsx) | `addMove`, `navigate`, `variationsAt`, `lineTo`, `keepLine`; `cursorId`/`tipId`; the shortcuts' `KEYS` |
| Coach texts on screen (state, error, translation on a language switch) | [useCoachTexts.ts](../frontend/src/useCoachTexts.ts), [CoachTextView.tsx](../frontend/src/components/CoachTextView.tsx), [MoveCoachPanel.tsx](../frontend/src/components/MoveCoachPanel.tsx) | `request`, `translate`, `view`; keys `move:<id>`, `report`, `intro`, `theory:<ucis>`; the translation prompt in `generate_translation` (`llm_service`) |
| Moves the coach cites as links | [pgnLinks.ts](../frontend/src/pgnLinks.ts), [CoachMarkdown.tsx](../frontend/src/components/CoachMarkdown.tsx), [theoryTree.ts](../frontend/src/repertoire/theoryTree.ts) | `splitPgn`, `resolvePgnLine`, `playableMoves`; in the repertoire, `theoryMoveTree`; the notation rule in `PGN_NOTATION_RULE` (`app/prompts.py`) |
| Where the LLM settings come from | [useCoachSettings.ts](../frontend/src/useCoachSettings.ts), [llm_settings_service.py](../backend/app/services/llm_settings_service.py) | `coach.source`; `resolve_llm_settings` |
| Repertoire progress (saved in the profile) | [routers/users.py](../backend/app/routers/users.py), [repertoire_service.py](../backend/app/services/repertoire_service.py), [api/account.ts](../frontend/src/api/account.ts) | `list_repertoire_progress`, `complete_line`, `_progress_of`; `line_keys` (same format as the drill's `pathKey`), `opening_entry`; `fetchCompletedLines`, `saveCompletedLine` |
| The PGN saved to the history | [gameHistory.ts](../frontend/src/gameHistory.ts), [game_service.py](../backend/app/services/game_service.py) | `historyPgn`, `recognisedSide` (the user's side in a loaded PGN), `importedPlayers`; `HISTORY_HEADERS` / `read_headers` |
| Saved game analyses (what is saved, how a game is recognised, restoring) | [analysis_service.py](../backend/app/services/analysis_service.py), [routers/analyses.py](../backend/app/routers/analyses.py), [useGameArchive.ts](../frontend/src/useGameArchive.ts), [GameBoard.tsx](../frontend/src/components/GameBoard.tsx) | `open_analysis`, `imported_ref`, `save_engine`, `save_text`; `open`, `saveText`, `saveEngine`; `openReview`, `restoreSaved`, `unanalysedPanel`, `reportActions` |
| Account, profile, friends, presence | [routers/users.py](../backend/app/routers/users.py), [api/account.ts](../frontend/src/api/account.ts), [ProfilePage.tsx](../frontend/src/components/ProfilePage.tsx) | tables in [database.py](../backend/app/database.py) |
| Displaying the report | [GameReport.tsx](../frontend/src/components/GameReport.tsx), [api/report.ts](../frontend/src/api/report.ts), [StatsSummary.tsx](../frontend/src/components/StatsSummary.tsx) | the `GameStats` type (in `api/report.ts`), `OpeningCard`; labels from `i18n/labels.ts` |
| Small shared rules (whose move, dataset line, percentage, material, evaluation bar) | [chess/utils.ts](../frontend/src/chess/utils.ts) | `isPlyOf`, `gameFromPgn`, `percent`, `cloneGame`, `plyFromFen`, `formatMoves`, `materialBalance`, `evaluationBar` (the same Win% curve as `cp_to_win_percent`) |
| File paths of the backend | [app/paths.py](../backend/app/paths.py) | `DATA_DIR`, `RESOURCES_DIR`, `OPENINGS_FILE`, `STOCKFISH_DIR` |
| Navigation between screens | [App.tsx](../frontend/src/App.tsx) | the `screen` state; handlers named by action (`startFreeGame`, `startCoachedGame`, `startAssessment`, `trainOpening`, `openRepertoire`, `openPgnLoader`, `reviewOwnGame`, `goBack`, `goHome`) |
| Theme/colours | `frontend/src/index.css`, [CUSTOMIZATION.md](../frontend/CUSTOMIZATION.md) | CSS variables in `:root` |

**Contracts that cross the boundary (change both sides):**

- The format of `PositionAnalysis` and `MoveAnalysis` (`engine_service.stringfy_engine_analysis` ↔ `schemas.py` ↔ `report_service` *parses* `best_move` and `evaluation` with regexes ↔ `api/types.ts`; the move tree keeps the analysis in that same format).
- A repertoire line's key: the UCIs from the starting position, space-separated (`pathKey` in `drill.ts` ↔ `line_keys` in `repertoire_service`, stored in `repertoire_progress`).
- A saved analysis's move path: the UCIs from the start, space-separated (`pathOf`/`nodeAtPath` in `moveTree.ts` ↔ `MOVE_PATH_PATTERN` in `schemas.py`), the `target` of `move`/`why` texts; `SavedAnalysis` and friends in `api/analyses.ts` ↔ `AnalysisOut` in `schemas.py`.
- The repertoire tree node's format (`repertoire_service.build_repertoire_tree` ↔ `RepertoireNode` in `schemas.py` ↔ `api/repertoire.ts`).
- The format of `stats` (`report_service.compute_game_stats` + `opening` ↔ `GameStats` in `api/report.ts` ↔ `generate_report_prompt`, which reads the keys back).
- Coach answers: always `{text}` (`CoachResponse`).
- A studied game's players: `StudiedGame` (`schemas.py`, optional `study` of `CoachMoveRequest` and `CoachReportRequest`, with `opponent_stats` in the latter) ↔ `StudiedGame` and `ReportContext` in `api/coach.ts`, filled by `importedPlayers` (`gameHistory.ts`); `generate_study_report_prompt` reads both sides' `stats`.
- Classification codes (`"Best Move"`, …) ↔ [chess/classifications.ts](../frontend/src/chess/classifications.ts); themes (`"hung_piece"`, …), phases and terminations ↔ translation keys (`tag`, `phase`, `outcome`) and `TAG_DESCRIPTIONS`.
- Error codes (`ApiError`) ↔ `errors.<code>` keys in both language files.
- The learning path's shapes: `LearningPathOut`, `RatingOut`, `AssessmentOut` in `schemas.py` ↔ `api/learningPath.ts`; `Category` (`schemas.py` = `CATEGORY_NAMES` in `rating_service`, a test checks it) ↔ `Category` in `api/types.ts` and `path.category.*`; the history's `Event` of coached games (`GAME_EVENTS` in `gameHistory.ts` ↔ `COACHED_EVENT` in `learning_path_service`).
- Languages offered: `Language` in `schemas.py` = `LANGUAGES` in `app/prompts.py` (there is a test) = `LANGUAGES` in `frontend/src/i18n`.

## 6.4 How to run and test

```bash
# backend (port 8000; Swagger at /docs)
cd backend
python -m venv .venv && .venv/Scripts/activate   # Linux/macOS: source .venv/bin/activate
# (there may already be a .venv at the repository ROOT: then use ../.venv/Scripts/python.exe)
pip install -r requirements-dev.txt               # requirements.txt + pytest, httpx2 and requests (tests and CLI)
python -m app.main                                # the app lives in backend/app/; creates backend/data/chess_trainer.db (and encryption.key) if missing

# tests (engine tests are skipped if Stockfish is not found)
cd backend && python -m pytest tests -q

# frontend (port 5173)
cd frontend && yarn install && yarn dev
```

Stockfish: `STOCKFISH_PATH`, or a binary in `backend/stockfish/`, or on the `PATH`. To use the app without an LLM key, pick the **Prompt only** provider in "Configure LLM": the answers show the prompt generated.

## 6.5 Conventions in the repository

- Commits in the *Conventional Commits* style, in English and in the imperative: `feat:`, `fix:`, `perf:`, `refactor:`, `chore:`. The body explains *why*. Commits made with Claude's help end with `Co-Authored-By: Claude ...`.
- Branches: `feat/<name>`; integration in `develop`; main branch `main`.
- UI texts only in `frontend/src/i18n/locales/` (`t('key')`; TypeScript rejects a missing key and a missing translation). Sentences with a highlighted part use `<Trans>`; counts use plurals (`_one`/`_other`). State that becomes text (the game's result, the play-out's messages) is kept as a code and translated when shown. Identifiers, comments, logs and documentation in English.
- Backend: pure functions whenever possible, tuning constants in UPPER CASE at the top of the module, tests in `backend/tests/` with synthetic analyses (no engine) and `@needs_stockfish` for those that need the engine. Coach endpoints receive the analysis in the request, so their tests do not need the engine. Tests that use the database take the `api` fixture (empty database) and `register` from [conftest.py](../backend/tests/conftest.py), which points the database at a temporary file.
- Prompts: all in `backend/app/prompts.py`, written once, in English, one function per prompt that receives data already computed and picks and formats what goes in; each includes `answer_language(language)`, so the coach answers in the request's language. A new prompt keeps the persona, "do not make up moves outside the data", a length limit and the language instruction.
- Errors the user sees: `raise ApiError(status, "code", "English detail", **params)` ([routers/errors.py](../backend/app/routers/errors.py)) and the code's translation in `errors` in both language files.
- Frontend: function components with hooks; no state library nor router; state used in async code lives in a `useRef`; calls to the backend only through the `api/` package.

## 6.6 Known pitfalls

- `GameBoard.tsx` (~700 lines) serves the free, assessment and coached games and the imported PGN (`mode: 'training' | 'coached' | 'review'`, `purpose: 'assessment'`, `study` for an imported game the user did not play): test those flows. What it shares with `RepertoireTrainer` (`ChessBoardView`, `MoveList`, `useMoveNavigation`, `MoveCoachPanel`, `useCoachTexts`, `useEngineGame`, `StatsSummary`, the helpers in `chess/utils.ts`) affects the three modes.
- With the game in progress, a line opened from the latest move (a coach link in the repertoire) temporarily becomes the tree's main line. That is why the game's moves use `addMove(…, main = true)` and the tip comes from `tipId`/`tipRef` (`useEngineGame`), not from `lineEnd(tree, ROOT)`. In the drill, such a line is dropped (`keepLine`) when the user is back at the current position, so it does not show the answer.
- The repertoire catalog and trees are cached (`lru_cache`) and shared by every request: never change the dicts `list_repertoire_catalog`/`build_repertoire_tree` return; copy them if a caller needs to.
- React `StrictMode` runs effects twice in development: start-up effects use guard *refs* (`gameStartedRef`, `autoAnalysisStartedRef`).
- Do not derive the move number/colour from React state inside async callbacks (it may be stale); use the tree node's id, the `chess.js` `Move` object or the FEN (`plyFromFen`), and read the current tree through `treeRef`.
- There are no migrations: after changing a table in `database.py`, delete `backend/data/chess_trainer.db` (the tests use a temporary database of their own).
- File paths only in [app/paths.py](../backend/app/paths.py): do not work out paths from `__file__` in a module (that is how Stockfish was looked for in `backend/services/stockfish/`, fixed in `e11a80f`). The app's own files go in `backend/app/resources/`; `backend/data/` is local state only and is entirely outside git.
- The backend runs from inside `backend/` (`python -m app.main`, `python -m pytest`), and internal imports use the `app.` prefix (`from app.schemas import …`).
- Ply is 0-based: even = White. `turnNumber = floor(ply/2) + 1`; `isPlyOf(ply, color)` tells whose move it is.
- Evaluations in `PositionAnalysis.evaluation` are always from White's point of view; `move_delta` is from the mover's point of view.
- The report needs at least 3 analysed user moves (`MIN_MOVES_FOR_REPORT` in `GameBoard.tsx`).
- Each call to the engine opens a Stockfish process (depth 20, ~1–2 s). Avoid multiplying calls.
- The engine's data inside the prompts (`+0.30 pawns`, `Mate in 1 moves`, `e2e4 (e4)`) keeps a fixed format (the prompt is in English); the interface formats it with `evaluationLabel` ([i18n/labels.ts](../frontend/src/i18n/labels.ts)).
- Full list of debts: [05-technical-notes.md](05-technical-notes.md).

## 6.7 How to keep this documentation up to date

When syncing with new commits:

1. `git log --oneline <last commit covered>..HEAD` and `git diff <last commit covered> HEAD` to see what changed.
2. Update the affected files:
   - a new feature or a change in behaviour → [01-features.md](01-features.md)
   - endpoint, DTO, module, dependency → [02-architecture.md](02-architecture.md)
   - a sequence of calls or states → [03-flows.md](03-flows.md)
   - a new or removed pattern → [04-design-patterns.md](04-design-patterns.md)
   - a debt resolved or new → [05-technical-notes.md](05-technical-notes.md)
   - map, invariants, pitfalls → this file
   - diagrams → also in [architecture.html](architecture.html) (the Mermaid blocks are duplicated in `<script type="text/plain">`)
3. Update the sync table in [README.md](README.md) and the header of [architecture.html](architecture.html). If an essential rule or convention changes, update the root [CLAUDE.md](../CLAUDE.md) too.
4. Record the sync in [CHANGELOG.md](CHANGELOG.md).

Always write from the code, not from assumptions; cite the commit when the behaviour changed. Write in English.
