# 02 — Architecture

A description in levels, in the style of the [C4 model](https://c4model.com/): context → containers → components → contracts and data.

## 2.1 Context

```mermaid
flowchart TB
    user(["👤 Player<br/>browser"])
    subgraph sys["Chess Trainer System"]
        spa["React SPA<br/>localhost:5173"]
        api["FastAPI API<br/>localhost:8000"]
        db[("SQL database<br/>SQLite by default")]
    end
    sf["Stockfish<br/>local process over UCI"]
    llm["LLM provider<br/>Gemini or any OpenAI-compatible API"]
    tsv[("openings.tsv<br/>Lichess, CC0")]
    cli(["🖥️ Developer<br/>CLI"])

    user -- "plays, imports PGN,<br/>trains a repertoire, manages the account" --> spa
    spa -- "HTTP/JSON" --> api
    cli -- "HTTP/JSON" --> api
    api -- "UCI (stdin/stdout)" --> sf
    api -- "HTTPS, the user's key" --> llm
    api -- "read on first use" --> tsv
    api -- "SQLAlchemy" --> db
```

- Everything runs locally; the only external service is the LLM provider (not even that, with "Prompt only" or a compatible local provider).
- **Self-contained requests**: the server keeps nothing in memory between requests. The game's state and the analyses collected live in the browser and travel with each request. What persists (accounts, logins, game history, repertoire progress, friends, photo and saved LLM settings) is in the database, found through the request's token (since the user profile, `7532b78`). The only memory kept between requests is cached static data (the openings index, the repertoire catalog and theory trees), which answers every request the same way.
- The account is optional: without signing in, the app works as before, with the LLM settings in the browser only.

## 2.2 Containers and components

```mermaid
flowchart LR
    subgraph FE["Frontend — React 19 + TypeScript + Vite"]
        direction TB
        App["App.tsx<br/>screen machine + global state"]
        Screens["LandingPage · LoadPGNPage · ColorSelector<br/>RepertoirePicker · ProfilePage · AuthModal"]
        Board["GameBoard<br/>training and PGN analysis"]
        Rep["RepertoireTrainer<br/>repertoire mode"]
        Shared["ChessBoardView · MoveList · BoardControls<br/>MoveCoachPanel · GameReport · CoachMarkdown · LLMSettings · Modal"]
        Hooks["useEngineGame · useMoveNavigation · useCoachTexts<br/>useCoachSettings · useFriends · useFitSquare"]
        Logic["moveTree.ts · pgnLinks.ts · repertoire/<br/>chess/utils.ts · i18n/labels.ts"]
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
        Server["app/main.py<br/>app, CORS, preload"]
        Routers["routers/<br/>engine · coach · report · repertoire<br/>auth · users"]
        Schemas["schemas.py<br/>Pydantic contracts"]
        Svc["services/<br/>engine · llm · report · openings · repertoire<br/>auth · llm_settings · crypto · presence · photo · game"]
        DBL["database.py<br/>connection, sessions, tables"]
        PyChess[["python-chess"]]
        OpenAI[["openai SDK"]]

        Server --> Routers
        Routers --> Schemas & Svc
        Svc --> DBL & PyChess & OpenAI
    end

    Api -- "/api/engine · /api/coach · /api/report<br/>/api/repertoire · /api/auth · /api/users/me" --> Routers
    Svc --> SF["Stockfish"]
    Svc --> TSV[("openings.tsv")]
    DBL --> DB[("SQL database")]
    OpenAI --> LLM["LLM provider"]
```

### Frontend

| Component | Responsibility |
|---|---|
| [App.tsx](../frontend/src/App.tsx) | Screen machine (`home`, `training-plan`, `pgn-loader`, `color-selection`, `game`, `profile`, `repertoire-picker`, `repertoire`); keeps the colour, the starting game, the mode (`training`/`coached`/`review`), whether it is an assessment or a review the plan counts, the repertoire selection, `llmConfig`, the signed-in user and the photo; saves finished games against Stockfish to the history (`saveFinishedGame`); opens the tools from the plan's actions (`runPathAction`) and remembers it (`fromPath`) to lead back; shows the assessment invite after the login |
| [learningPath.ts](../frontend/src/learningPath.ts), [commentMode.ts](../frontend/src/commentMode.ts) | What the plan's buttons open (`PathAction`, `nextAction`); the coached game's comment mode in the browser, fed by the plan's setting |
| [TrainingPlan.tsx](../frontend/src/components/TrainingPlan.tsx) | The "Training plan" screen: rating, category and reported rating ([ReportedRatingForm.tsx](../frontend/src/components/ReportedRatingForm.tsx)), the cycle's stages with the next action and skipping, recommendations, assessment history, focus openings and comment mode |
| [NextStepCard.tsx](../frontend/src/components/NextStepCard.tsx) | The plan's "next step" (or "your path" on the home screen): fetches the plan when its `refreshKey` changes and offers one action; signed out, an invitation to sign in. Every tool's report renders it through a `nextStep(refreshKey)` prop |
| [AssessmentInvite.tsx](../frontend/src/components/AssessmentInvite.tsx), [PlanButton.tsx](../frontend/src/components/PlanButton.tsx), [ToolsMenu.tsx](../frontend/src/components/ToolsMenu.tsx) | The invite to the assessment after the login; the headers' "Training plan" / "Back to the plan"; the home screen's tools |
| [gameHistory.ts](../frontend/src/gameHistory.ts) | The PGN that goes to the history: `Event`, `Date`, players and `Result` headers and, for play-outs, `Opening` and `ECO` (`historyPgn`); read back from a loaded PGN: the user's side (`recognisedSide`) and the players (`importedPlayers`) |
| [LandingPage.tsx](../frontend/src/components/LandingPage.tsx) | Home screen: the plan's card and the tools (both given by `App`), and access to the account (Sign in, or the plan and the profile) |
| [LoadPGNPage.tsx](../frontend/src/components/LoadPGNPage.tsx) | PGN input (text or file) and validation with `chess.js`; signed in, the saved analyses of imported and famous games below it |
| [SavedAnalyses.tsx](../frontend/src/components/SavedAnalyses.tsx), [useSavedAnalyses.ts](../frontend/src/useSavedAnalyses.ts) | The imported and famous games analysed before (own games are in the history), each with what is saved (analysed moves, stats, report), to open again or delete: `SavedAnalysisList` (the list, used by the profile per source) and the default export (both sources, under "Load PGN"); the hook loads them and removes one |
| [Collapsible.tsx](../frontend/src/components/Collapsible.tsx) | A part that opens and closes (a native `<details>`, with an optional count): the report's sections, a move's explanation, the profile's saved games |
| [ColorSelector.tsx](../frontend/src/components/ColorSelector.tsx) | Side choice, with text adapted to the flow; for an imported game, the players' names and "I did not play this game" (study) |
| [GameBoard.tsx](../frontend/src/components/GameBoard.tsx) | **Game modes** (training, coached and imported PGN, ~650 lines; the coached game adds the position comments): builds the screen from the shared pieces; `study` frames an imported game as other players' (names on the board, the report and the coach requests); the PGN analysis queue, statistics and narrative, the per-move coach panel, variations in post-game analysis |
| [ChessBoardView.tsx](../frontend/src/components/ChessBoardView.tsx) | The board of the three modes: coordinates, the last move highlighted, moves by dragging or clicking, arrows and marked squares, the evaluation bar when given an `evaluation`, and the largest size that fits (`useFitSquare`); content above and below through props (`above`, `below`) |
| [EvalGraph.tsx](../frontend/src/components/EvalGraph.tsx) | The report's evaluation graph (an SVG of its own): White's Win% after each move of the game, gaps where a move is not analysed, the weaker moves as dots, crosshair and tooltip, a click or Enter selecting the move (`GameReport`'s `graph`, built by `GameBoard` with `evaluationAt`) |
| [PlayerRow.tsx](../frontend/src/components/PlayerRow.tsx), [EvalBar.tsx](../frontend/src/components/EvalBar.tsx) | A player beside the board (colour, name, role, the engine thinking) with the material edge in the position shown; the evaluation bar (White's Win%, the value at the better side's end), outside the board's square so it never resizes it |
| [MoveList.tsx](../frontend/src/components/MoveList.tsx) | List of the tree's moves (`moveTree`), with variations as blocks, colour and glyph per classification (hidden during training) and moves marked in gold (`marked`: in the repertoire, the ones outside theory) |
| [MoveCoachPanel.tsx](../frontend/src/components/MoveCoachPanel.tsx), [CoachTextView.tsx](../frontend/src/components/CoachTextView.tsx) | The coach panel about a move ("Evaluate move", "Why this move?"), whose written text is a part that opens and closes with its sections inside (`expandable`), and the display of a coach text (loading, error with "Try again", translation when the language changes; `sections` for a text written in sections) |
| [StatsSummary.tsx](../frontend/src/components/StatsSummary.tsx) | Accuracy block (`AccuracyCard`) and count per classification (`ClassificationCounts`), used by the report, the play-out and the session summary |
| [LLMProviderFields.tsx](../frontend/src/components/LLMProviderFields.tsx), [icons.tsx](../frontend/src/components/icons.tsx) | The LLM form's fields (provider, model, URL, key), used by the tab's settings and the profile's; shared SVG icons |
| [BoardControls.tsx](../frontend/src/components/BoardControls.tsx) | Navigation buttons and keyboard shortcuts (← → previous/next move, ↑/Home start, ↓/End end) |
| [GameReport.tsx](../frontend/src/components/GameReport.tsx) | The report: a summary always in view (result, accuracy, opening) and the rest in sections that open and close (`Collapsible`: graph, comparison, classifications, phases, key moments, coach), in two independent parts: `stats` (accuracy, opening, counts, table per phase, key moments) and `coach`, the coach's narrative already built by `GameBoard` (`CoachTextView`) |
| [CoachMarkdown.tsx](../frontend/src/components/CoachMarkdown.tsx), [coachSections.ts](../frontend/src/coachSections.ts) | A coach text in Markdown, with the moves cited in PGN as links to their positions (uses `pgnLinks.ts`); with `sections` (the report), each section the prompt asks for (`SECTION_TITLES`: a bold title and a colon on its own line, or a heading; list items and move labels stay inside) opens and closes (`splitCoachSections`) |
| [LLMSettings.tsx](../frontend/src/components/LLMSettings.tsx) | The tab's "Configure LLM" dialog (BYOK), built from the backend's catalog; says when the profile's settings are in use |
| [Modal.tsx](../frontend/src/components/Modal.tsx), [ConfirmDialog.tsx](../frontend/src/components/ConfirmDialog.tsx) | Modal frame and confirmation dialog (e.g. ending a game) |
| [RepertoirePicker.tsx](../frontend/src/components/RepertoirePicker.tsx) | Repertoire mode: searchable catalog (family → variation), preview of the reference line and colour choice |
| [RepertoireTrainer.tsx](../frontend/src/components/RepertoireTrainer.tsx) | Repertoire mode: phases `intro → drill → line-complete → playout → summary`, the opening's presentation and "why this move?" by the LLM, the dialog before leaving theory, hint/arrow, the game against Stockfish after theory and the summary; uses the same board, move list, navigation and game against the engine as `GameBoard` (details in [07-repertoire-mode.md](07-repertoire-mode.md)) |
| [AuthModal.tsx](../frontend/src/components/AuthModal.tsx) | Sign up and log in |
| [ProfilePage.tsx](../frontend/src/components/ProfilePage.tsx) | Profile: data and photo, friends and requests, repertoire (openings trained with their progress, and the button to train them), saved games in three parts that open and close (against Stockfish: the history, opened in analysis mode and tagged when its analysis is saved; famous; imported: `useSavedAnalyses`, `SavedAnalysisList`) and saved LLM settings ([LLMProfileSettings.tsx](../frontend/src/components/LLMProfileSettings.tsx)) |
| [FriendsBar.tsx](../frontend/src/components/FriendsBar.tsx), [Avatar.tsx](../frontend/src/components/Avatar.tsx) | Friends bar in the bottom left corner of every screen (signed in), with who is online and the pending requests |
| [api/](../frontend/src/api) | **The single API client**, one module per backend group: `client.ts` (`apiFetch`/`apiRequest`, token, `Accept-Language`, `ApiError` with the message translated from the backend's code, `errorText` — the only place that calls `fetch`), `engine.ts`, `coach.ts` (asks the engine before the coach when needed), `report.ts`, `repertoire.ts` (catalog, trees, famous games), `account.ts` (account, profile, friends, photo, games, saved LLM settings, repertoire progress), `analyses.ts` (saved game analyses), `learningPath.ts` (rating, assessments, reviews, the plan and its settings) and `types.ts` (`Color`, `Category`, `PositionAnalysis`, `MoveAnalysis`, `AnalysedMove`) |
| [useEngineGame.ts](../frontend/src/useEngineGame.ts) | The game against Stockfish of training and the play-out: position and tree, the user's move and the engine's reply, background classification (both sides or the user's only), waiting for the analyses at the end, the moves being analysed (`analysingIds`; `analyse` says whether it worked), the game's tip (`tipId`) and `grace_applied` |
| [useGameArchive.ts](../frontend/src/useGameArchive.ts) | A game's saved analysis (`/users/me/analyses`): `open` finds or creates the record and gives back what is saved; `saveText` stores each coach text as it arrives (queued until the record exists) and `saveEngine` the engine's data (debounced, flushed on unmount); `saveFailed` when a save did not go through |
| [useMoveNavigation.ts](../frontend/src/useMoveNavigation.ts) | The move shown: it follows the game's tip until the user goes to another move (list, buttons, keyboard, link); going back to the tip follows it again |
| [useCoachTexts.ts](../frontend/src/useCoachTexts.ts) | A screen's coach texts, per key and language: requests them, keeps them, shows their state and translates (`/coach/translate`) the ones on screen when the language changes; with the prompt-only provider it asks for them again in the new language instead. Each text is written by a function of the LLM settings, called with the current ones, so asking again (another language, or the failed texts when the settings change) never uses stale settings. `seed` puts saved texts back and an `onText` listener hears each new one (not in prompt-only mode), which is how they are saved |
| [useCoachSettings.ts](../frontend/src/useCoachSettings.ts) | Loads the LLM settings saved in the profile (only whether there is a key, never the key) and says where the coach's settings come from: `session` (the tab's, which win), `profile` or none |
| [useFriends.ts](../frontend/src/useFriends.ts) | Friends, requests and presence (heartbeat every 30 s; refresh every 20 s) |
| [useFitSquare.ts](../frontend/src/useFitSquare.ts), [useExitTransition.ts](../frontend/src/useExitTransition.ts), [useSlideOnShift.ts](../frontend/src/useSlideOnShift.ts) | The largest board that fits without scrolling; the coach panels' animations |
| [moveTree.ts](../frontend/src/moveTree.ts) | The game as an immutable tree of moves with a cursor: `addMove` (with `main` for the game's own moves), `navigate`, `mainline`, `lineTo`, `variationsAt`, `setAnalysis` (the analysis is kept in the API's format), `evaluationAt` (the engine's evaluation of a position, from its move's analysis or a following move's), `pathOf`/`nodeAtPath` (a move as the UCIs from the start, how a saved analysis identifies it; missing moves become variations) |
| [pgnLinks.ts](../frontend/src/pgnLinks.ts) | Finds PGN sequences in the coach's text (`splitPgn`) and resolves them in a tree of moves (`resolvePgnLine`, `playableMoves`): the game's or, in the repertoire, the board's and the whole theory's |
| [llmConfig.ts](../frontend/src/llmConfig.ts) | The tab's LLM settings and their persistence in `sessionStorage` |
| [i18n/](../frontend/src/i18n) | `index.ts` (react-i18next: language from `localStorage` or the browser, `<html lang>`, `currentLanguage`), `locales/pt.ts` and `locales/en.ts` (every text; `en` typed with `pt`'s shape), `labels.ts` (names of colours, classifications, phases, themes, evaluations and providers), `useLanguage.ts` (applies the profile's language on sign-in and saves a change) |
| [LanguageSwitcher.tsx](../frontend/src/components/LanguageSwitcher.tsx) | PT \| EN switcher in each screen's header |
| [chess/classifications.ts](../frontend/src/chess/classifications.ts), [chess/outcome.ts](../frontend/src/chess/outcome.ts) | The single list of classifications (colour, glyph, counter class) and the game's termination as a code (`detectTermination`, `pgnResult`, `outcomeOf`, `importedOutcome`) |
| [repertoire/drill.ts](../frontend/src/repertoire/drill.ts) | Pure drill logic over the theory tree: classifying a move, the opponent's reply with coverage, hint, lines and groups |
| [repertoire/theoryTree.ts](../frontend/src/repertoire/theoryTree.ts) | The theory as a tree of moves (`theoryMoveTree`, where cited moves are looked for) and which of the board's moves are in theory (`theoryNodes`) |
| [chess/utils.ts](../frontend/src/chess/utils.ts) | Shared helpers: `cloneGame`, `plyFromFen`, `isPlyOf` (whose move a ply is), `gameFromPgn` (a dataset line played out), `percent`, `moveNumberLabel`, `formatMoves`; [focus.ts](../frontend/src/focus.ts) (`keepFocusOff`) |

### Backend

Folders (since the final reorganisation, `33cf9c1` and `f74cf62`), in the layout of the FastAPI documentation (*Bigger Applications*) and its full-stack template:

```
backend/
  app/                 the application: main.py, paths.py, database.py, schemas.py, prompts.py, routers/, services/
    resources/         the app's own files (versioned): openings.tsv, famous_games.pgn
  data/                this machine's state (outside git): chess_trainer.db, encryption.key
  stockfish/           bundled Stockfish binary (optional, outside git)
  cli.py  inputs/      command-line client and its examples
  tests/               pytest; configuration in pyproject.toml
  requirements.txt     what the server needs; requirements-dev.txt adds the tests and the CLI
```

| Module | Responsibility | Depends on |
|---|---|---|
| [app/main.py](../backend/app/main.py) | Only assembles the app: `lifespan` (creates the tables and starts the openings preload in a *thread*), CORS and the routers; `python -m app.main` starts it with reload | `routers/` |
| [app/paths.py](../backend/app/paths.py) | Every file path of the backend: `DATA_DIR` (local database and key), `RESOURCES_DIR` (`openings.tsv`), `STOCKFISH_DIR`. No module works out a path from its own location | — |
| [routers/engine.py](../backend/app/routers/engine.py) | `/api/engine/*`: **the only endpoints that run Stockfish** | `engine_service` |
| [routers/coach.py](../backend/app/routers/coach.py) | `/api/coach/*`: **the only ones that call the LLM**. They receive the engine's results ready-made; `answer()` resolves the LLM settings (the request's or the profile's) and turns LLM errors into `ApiError` for all of them; `request_language` reads the language from `Accept-Language` |
| [routers/errors.py](../backend/app/routers/errors.py) | `ApiError(status, code, detail, **params)` and the handlers that answer `{code, params, detail}`, validation errors included (`validation_error` with the fields) | `llm_service`, `llm_settings_service`, `repertoire_service` |
| [routers/report.py](../backend/app/routers/report.py) | `/api/report/stats`: deterministic statistics | `report_service`, `openings_service` |
| [routers/repertoire.py](../backend/app/routers/repertoire.py) | `/api/repertoire/*`: catalog, theory tree and the famous games | `repertoire_service`, `famous_games_service` |
| [routers/auth.py](../backend/app/routers/auth.py), [routers/users.py](../backend/app/routers/users.py) | Account, login, profile, games, repertoire progress, rating and assessments, reviews, the learning path and its settings, friends, presence, photo and saved LLM settings | account services, `rating_service`, `learning_path_service`, `repertoire_service`, `database` |
| [routers/analyses.py](../backend/app/routers/analyses.py) | `/api/users/me/analyses`: what was worked out on a game (engine analyses, stats, coach texts), saved to open it again without recomputing | `analysis_service` |
| [schemas.py](../backend/app/schemas.py) | Pydantic contracts of every router (account and profile; engine; report; coach, with the `LLMRequest` base and the single `CoachResponse {text}` answer; repertoire) | — |
| [database.py](../backend/app/database.py) | SQLAlchemy, everything about the database: the connection (chosen by `DATABASE_URL`, SQLite in `backend/data/` by default), the sessions and the tables, created at startup (no migrations). Not `models.py`: here "model" also means an LLM model | `sqlalchemy` |
| [engine_service.py](../backend/app/services/engine_service.py) | Finding Stockfish, validating FEN/UCI, choosing the engine's move (normal, lenient, varied, from the same `scored_candidates`), analysing before/after (`get_move_analysis`) or a single position (`get_position_analysis`), converting cp → Win%, classifying | `python-chess`, Stockfish |
| [prompts.py](../backend/app/prompts.py) | Everything sent to the LLM, written once in English: the system prompt and the closing line that ask for the answer's language (`system_prompt`, `answer_language`, `LANGUAGES`), the PGN notation rule, how section titles are written (`SECTION_TITLES`: the model writes them in the answer's language), and one function per prompt that picks and formats its data (`generate_prompt`, `generate_report_prompt`, `generate_opening_intro_prompt`, `generate_theory_move_prompt`, `generate_translation_prompt`) | `report_service` (move helpers) |
| [llm_service.py](../backend/app/services/llm_service.py) | Provider catalog, OpenAI-compatible client, prompt-only mode, and the facades that take a prompt from `prompts.py` and send it: `generate_move_evaluation`, `generate_game_report`, `generate_opening_intro`, `generate_theory_move_explanation`, `generate_translation` | `openai`, `prompts` |
| [position_service.py](../backend/app/services/position_service.py) | The strategic facts of a position for the coached game (`strategic_features`), and the legal moves a text names (`move_mentions`, `without_move_mentions`), which keep the coach from hinting at the player's next move | `python-chess`, `report_service` |
| [rating_service.py](../backend/app/services/rating_service.py) | The rating on a FIDE-like scale, pure: performance of an assessment (`performance_rating`), a reported rating converted (`reported_to_fide`), the Elo-like update (`updated_rating`), the category (`category`); the constants are approximations to calibrate | — |
| [learning_path_service.py](../backend/app/services/learning_path_service.py) | The learning path, worked out on each request from the database (`learning_path`): stages and their targets, the current one, the deterministic recommendations (`CURATED_OPENINGS`, `opening_to_study`) and the next step | `rating_service`, `repertoire_service`, `famous_games_service`, `game_service`, `database` |
| [analysis_service.py](../backend/app/services/analysis_service.py) | Saved game analyses: one record per user, game (`source`/`ref`), side and study (`open_analysis`, get-or-create); an imported game's `ref` is a hash of its identity headers and moves (`imported_ref`); the engine's data merged by move path (`save_engine`), texts upserted per kind, target and language (`save_text`) | `famous_games_service`, `python-chess`, `database` |
| [famous_games_service.py](../backend/app/services/famous_games_service.py) | Reads, validates (legal moves, known level and theme, unique ids) and caches `famous_games.pgn` | `python-chess`, `rating_service` |
| [report_service.py](../backend/app/services/report_service.py) | Pure functions: accuracy, phase, tactical themes, the game's statistics, key moments, and move helpers (`pgn_move`, `played_move`, `format_san_line`) | `python-chess` |
| [openings_service.py](../backend/app/services/openings_service.py) | Indexes `openings.tsv` only once (`load_openings`: global cache + `threading.Lock`) into an `OpeningsIndex(named, book, lines)`; identifies the opening, where the game left theory and the theory moves | `python-chess`, TSV |
| [repertoire_service.py](../backend/app/services/repertoire_service.py) | Catalog family → variation with the suggested colour, theory tree (both built once and cached), the presentation's data (`opening_overview`), the context of a theory move (`theory_move_context`), and the lines the progress counts (`line_keys`) | `openings_service`, `python-chess` |
| [auth_service.py](../backend/app/services/auth_service.py) | Passwords (Argon2), logins by token (only the SHA-256 hash is kept; 30 days), the `get_current_user` and `OptionalUser` dependencies | `argon2`, `database` |
| [llm_settings_service.py](../backend/app/services/llm_settings_service.py) | `resolve_llm_settings`: the request's settings win; without any, a signed-in user uses the saved ones | `crypto_service` |
| [crypto_service.py](../backend/app/services/crypto_service.py) | Encryption (Fernet) of the saved API keys; key from `ENCRYPTION_KEY` or from `backend/data/encryption.key` | `cryptography` |
| [presence_service.py](../backend/app/services/presence_service.py), [photo_service.py](../backend/app/services/photo_service.py), [game_service.py](../backend/app/services/game_service.py) | Online by heartbeat (90 s window); photo type detected from its bytes; validation and headers of the saved PGN | `database`, `python-chess` |
| [cli.py](../backend/cli.py) | Command-line client (`/engine/analysis` + `/coach/move` with the "Prompt only" provider); outside `app/`, it starts the server if needed | `requests` |

Dependency graph of the backend's chess modules (no cycles):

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

## 2.3 REST API

Base: `http://localhost:8000/api`. Interactive documentation at `http://localhost:8000/docs`.

Since `4694e18`, the routes follow one rule: **only `/engine` runs Stockfish and only `/coach` calls the LLM**. The coach receives the engine's results ready-made, requested by the client beforehand; every coach endpoint inherits the LLM fields (`LLMRequest`) and answers `{text}`.

| Method and route | Input | Output | Errors | Cost |
|---|---|---|---|---|
| `POST /engine/move` | `fen`, `training` | `engine_move` (UCI), `grace_applied` | 400 invalid FEN / game over; 500 engine | 1 search, depth 20 (MultiPV 3 in training) |
| `POST /engine/analysis` | `fen`, `move` (UCI or SAN) | `MoveAnalysis`: `before_move_analysis`, `after_move_analysis`, `move_classification`, `move_delta` | 400 invalid FEN/move or engine missing | 2 searches, depth 20 |
| `POST /engine/position` | `fen` | `PositionAnalysis` | 400 invalid FEN or engine missing | 1 search, depth 20 |
| `POST /report/stats` | `user_color`, `pgn`, `moves[]` (`AnalysedMove`), `total_user_moves` | `stats` | 400 no moves or invalid data | local CPU only |
| `GET /coach/providers` | — | `default_provider`, `providers{label, model, base_url, requires_api_key, uses_llm}` | — | none |
| `POST /coach/move` | `move_analysis` (from `/engine/analysis`), `mover` (`user`/`opponent`), `study` (optional: `{white, black}`, the players of a game the user studies), LLM | `text` | 400 LLM not configured; 502 provider error; 500 settings | 1 LLM call |
| `POST /coach/report` | `stats` (from `/report/stats`), `result`, `termination`, `pgn`, `lenient_plies`, `imported`, `study` (optional, as in `/coach/move`: a neutral report on the game), `opponent_stats` (with `study`: the other side's stats, so the report covers both players), LLM | `text` | 400 incomplete `stats`; otherwise as `/coach/move` | 1 LLM call |
| `POST /coach/opening-intro` | `name`, `color`, `position_analysis` (from `/engine/position`, or `null`), LLM | `text` | 404 unknown opening; otherwise as `/coach/move` | 1 LLM call |
| `POST /coach/theory-move` | `name`, `color`, `moves` (UCIs from the starting position up to the move), `move_analysis` (or `null`), LLM | `text` | 404; 400 if `moves` leaves theory; otherwise as `/coach/move` | 1 LLM call |
| `POST /coach/position` | `fen`, `color` (the user's side), `last_move` (the opponent's, SAN), `position_analysis` (from `/engine/position`, or `null`; only its evaluation is used), LLM | `text`: the position's strategic concepts, never a move for the user (checked against the user's legal moves) | 400 `invalid_position`; otherwise as `/coach/move` | 1 LLM call (2 if the first answer named a move) |
| `POST /coach/translate` | `text` (a text the coach already wrote, up to 20,000 characters), LLM | `text` in the `Accept-Language` language, with the Markdown and PGN moves intact | as `/coach/move` | 1 LLM call |
| `GET /repertoire/catalog` | — | `families[]` (`name`, `eco`, `reference_line`, `lines`, `default_color`, `variations[]`) | — | built once, then from memory; ~220 KB |
| `GET /repertoire/tree?name=` | a family or variation name, as in the catalog | `name`, `eco`, `reference_line`, `lines`, `tree` (recursive node) | 404 unknown name | 6–115 ms the first time per opening, then from memory |
| `GET /repertoire/famous-games` | — | `games[]` (`id`, `name`, `white`, `black`, `event`, `year`, `result`, `level`, `theme`, `pgn`), beginner first | — | read once, then from memory |

LLM = `provider`, `api_key`, `model`, `base_url` (optional), and `level` (optional: `beginner` … `expert`; without it, a signed-in user's category applies, and with neither the prompt has no level guidance). The answer's language comes from each request's `Accept-Language` header (`pt` or `en`; anything else or none → `pt`).

Errors: every error the user can see answers `{"code", "params", "detail"}`, with a stable code (e.g. `llm_not_configured`, `unknown_opening` with `params.name`, `username_taken`), the parameters and a `detail` in English. The frontend translates the code; the backend never picks a message's language. If the request brings no LLM settings and the user is signed in with saved ones, the saved ones apply; an empty model or URL uses the provider's default. Without `position_analysis`/`move_analysis` (Stockfish failed), the prompt tells the LLM not to quote evaluations.

Account and profile (every `/users/me` route needs `Authorization: Bearer <token>`):

| Routes | Use |
|---|---|
| `POST /auth/register`, `/auth/login`, `/auth/logout` | Account and login (30-day token) |
| `GET`, `PATCH /users/me` | Profile (player name, real name, age, interface language) |
| `GET`, `POST /users/me/games`; `GET`, `DELETE /users/me/games/{id}` | PGN game history; the listing reads `event`, `white`, `black`, `result`, `opening` and `eco` from the PGN, and says whether the game's analysis is saved (`has_analysis`) |
| `POST /users/me/analyses {source, ref?, pgn?, user_color, study}` | Opens (or creates) a game's saved analysis: `own` (the history's id), `famous` (its id) or `imported` (the PGN; the server works out `ref`). Answers the whole record: `moves` (`{path, analysis}`), `stats`, `opponent_stats`, `report_context`, `texts` (`{kind, target, language, text}`). 404 `game_not_found`, 400 `invalid_pgn` |
| `GET /users/me/analyses?source=&limit=`; `GET`, `DELETE /users/me/analyses/{id}` | Summaries (players, result, analysed moves, `has_stats`, `has_report`); one record; deleting it (the game stays). 404 `analysis_not_found` |
| `PUT /users/me/analyses/{id}/engine {moves, stats?, opponent_stats?, report_context?}`; `PUT …/{id}/texts {kind, target, language, text}` | Saves the engine's data (moves merged by path; stats left out keep the saved ones) and a coach text (`report` without target, `move`/`why` with a move path). 204 |
| `GET /users/me/repertoire-progress` | Each opening and colour trained: `opening` (as in the catalog), `color`, `completed`, `total` (the tree's line ends), `updated_at`; one database query |
| `GET /users/me/repertoire-progress/lines?opening=&color=`; `POST …/lines {opening, color, line_key}` | Completed lines of one opening and colour (UCIs from the start, space-separated, as the drill identifies them); recording one again changes nothing; 400 `not_a_line`, 404 `unknown_opening` |
| `GET`, `PUT`, `DELETE /users/me/photo` | Photo (JPEG, PNG or WebP, up to 1 MB) |
| `GET`, `PUT`, `DELETE /users/me/llm-settings` | Saved LLM settings; the key is never sent back (only `has_api_key`) |
| `GET /users/me/friends`, `DELETE /users/me/friends/{id}` | Friends (with `online`) and removal |
| `GET`, `POST /users/me/friends/requests`; `POST …/{id}/accept`; `DELETE …/{id}` | Friend requests |
| `POST /users/me/presence` | Presence heartbeat |
| `GET`, `PUT /users/me/rating` | The estimated rating, its category and the number of assessments; `PUT {platform, rating}` records a rating from another platform, which becomes the estimate only before any assessment |
| `GET`, `POST /users/me/assessments` | `POST {stats, color}`: an assessment game's stats (from `/report/stats`); the server computes the performance and the new rating (400 `invalid_game_stats`, `assessment_too_short`); `GET`: the history |
| `POST /users/me/reviews {source, ref}` | A game analysed for the plan: `own` (the history's game id; 404 `game_not_found`) or `famous` (404 `unknown_famous_game`) |
| `GET /users/me/learning-path` | The current cycle: `cycle`, `rating`, `category`, `current_stage`, `stages[]` (`progress`, `target`, `done`, `skipped`), `recommendations` (openings, own game, famous game), `next` (the action), `settings` |
| `PUT /users/me/learning-path/settings`; `POST /users/me/learning-path/skip {stage}` | Focus openings and default comment mode (404 `unknown_opening`); skipping the repertoire, coached or analysis stage until the next assessment (409 `assessment_needed`). Both answer the updated path |

Repertoire tree node (`RepertoireNode`): `san`, `uci` (both `null` at the root), `fen`, `ply`, `popularity`, `opening` (`{eco, name}` if a line ends there) and `children` (most popular first).

Notes:

- No report endpoint **re-analyses** positions with the engine: `/report/stats` receives the analyses the frontend collected during the game.
- `/coach/report` receives back the statistics the server itself computed and trusts them (it only checks the keys the prompt uses).
- Every `/coach` endpoint has the same error policy (400/502/500), applied in one place (`answer()`).

## 2.4 Data model

Chess contracts (in [schemas.py](../backend/app/schemas.py), mirrored in [api/types.ts](../frontend/src/api/types.ts) and [api/report.ts](../frontend/src/api/report.ts)):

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

Formats of the `PositionAnalysis` fields (produced by `stringfy_engine_analysis`):

| Field | Example | Note |
|---|---|---|
| `best_move` | `e2e4 (e4)` | UCI + SAN; `report_service` takes the UCI part with a regex |
| `evaluation` | `+0.35 pawns`, `Mate in -3 moves` | Always from White's point of view |
| `line` | `1. e4 e5 2. Nf3 ...` | Main line in numbered SAN |
| `move_delta` | `18.42` | Win% lost by the player who moved |

Database ([database.py](../backend/app/database.py)):

```mermaid
erDiagram
    users ||--o{ auth_sessions : "logins"
    users ||--o{ games : "history"
    users ||--o| user_photos : "photo"
    users ||--o| user_llm_settings : "saved LLM"
    users ||--o| user_presence : "last seen"
    users ||--o| user_preferences : "language"
    users ||--o{ repertoire_progress : "completed lines"
    users ||--o| player_ratings : "rating"
    users ||--o{ assessments : "rating history"
    users ||--o{ game_reviews : "games analysed"
    users ||--o{ game_analyses : "saved analyses"
    games ||--o| game_analyses : "own game (cascade)"
    game_analyses ||--o{ game_analysis_texts : "coach texts"
    users ||--o| learning_path_settings : "plan settings"
    users ||--o{ path_skips : "skipped stages"
    users ||--o{ friend_requests : "sends / receives"
    users ||--o{ friendships : "friendship (one row per direction)"
    users {
        int id
        string username "unique, case-insensitive"
        string real_name
        int age
        string email "unique, lowercase"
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
        string opening "catalog name"
        string color
        text line_key "UCIs from the start"
        datetime completed_at
    }
    player_ratings {
        int rating "FIDE-like, null before an estimate"
        int assessments
        string reported_platform
        int reported_rating
    }
    assessments {
        float accuracy
        int performance
        int rating_before
        int rating_after
        string color
        string opening_to_study
        datetime created_at
    }
    game_reviews {
        string source "own or famous"
        string ref
        datetime created_at
    }
    game_analyses {
        string source "own, famous or imported"
        string ref "id or PGN hash"
        string user_color
        bool study
        text pgn
        text moves "JSON: path + MoveAnalysis"
        text stats "JSON"
        text opponent_stats "JSON"
        text report_context "JSON"
    }
    game_analysis_texts {
        string kind "report, move or why"
        text target "move path"
        string language
        text text
    }
```

In the frontend, the game is an **immutable tree of moves with a cursor** ([moveTree.ts](../frontend/src/moveTree.ts), since `39afe66`): each `MoveNode` keeps the SAN, UCI, squares, FEN before and after and, once analysed, the `MoveAnalysis` in the API's format. The main line is each node's first child; the others are variations (created by playing in post-game analysis). After the statistics, a `ReportContext` (`stats`, `result`, `termination`, `pgn`, `lenient_plies`, `imported`) is kept in a `useRef` to resend only the narrative.

## 2.5 Deployment (development)

```mermaid
flowchart LR
    subgraph machine["Developer's machine"]
        browser["Browser"] -- ":5173" --> vite["Vite dev server<br/>yarn dev"]
        browser -- ":8000 (CORS open to :5173 only)" --> uv["Uvicorn + FastAPI<br/>python -m app.main (reload)"]
        uv -- "subprocess per request" --> sf["stockfish(.exe)"]
        uv --> sqlite[("backend/data/chess_trainer.db<br/>+ encryption.key")]
        uv -.-> local["Compatible local LLM<br/>(optional)"]
    end
    uv -- "HTTPS" --> gem["Gemini API<br/>(optional)"]
```

- Each request to the engine opens and closes a Stockfish process (`with SimpleEngine.popen_uci(...)`). It is simple and isolated, but pays the startup cost on every call.
- FastAPI uses synchronous routes (`def`), run in the thread pool; so two parallel analyses from the frontend really do run in parallel.
- During a training game, up to 3 Stockfish processes can run at once: the engine's reply, the analysis of the user's move and the analysis of the engine's previous move.
- At startup, missing tables are created and a *daemon thread* (`openings-preload`) indexes `openings.tsv` (~5 s) without delaying the server.
- As there are no migrations, changing a model means recreating the local database (deleting `backend/data/chess_trainer.db`) or altering the table by hand.
