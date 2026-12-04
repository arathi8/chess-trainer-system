# 05 — Technical notes

Points found during the analysis that are worth considering before the next changes. Resolved items are marked with the commit that resolved them.

## 5.1 Alignment with the teaching goal

| # | Note | Where | Impact |
|---|---|---|---|
| D1 | ~~The report prompt asked for output "in English" with the interface in Portuguese, and the move prompt set no language.~~ **Resolved in the i18n phase** (`bbe934a`): the prompts are written once, in English, and ask for the answer in the interface's language (`answer_language` in `app/prompts.py`) | `app/prompts.py` | Resolved |
| D2 | The system prompt (`system_prompt`) is generic ("chess expert assistant"), apart from the answer's language. It sets no teacher persona, student level, tone, length or format (the repertoire prompts do have a persona, `REPERTOIRE_COACH`) | [prompts.py](../backend/app/prompts.py) | Medium — it is the main lever for teaching quality |
| D3 | The move explanation receives the evaluation and lines, but **not** the tactical themes (`error_tags`), the game phase or the opening, which are already computed for the report | `generate_prompt` vs. `report_service.error_tags` | Medium — the LLM has fewer concrete facts to anchor the explanation |
| D4 | During a training game there is no feedback at all; learning only happens at the end. It is a deliberate product decision (assessing the level). ~~The README described "Evaluate move" during the game.~~ **README fixed** in the 2026-12-03 sync | [GameBoard.tsx](../frontend/src/components/GameBoard.tsx), [README.md](../README.md) | Resolved in the documentation |
| D5 | Book (theory) moves that differ from Stockfish's first move can be classified as Good Move or even Inaccuracy, with no "theory move" mark | `get_move_classification` | Low/medium |
| D6 | The rating is an **estimate**, not an official rating: the accuracy → rating table, the blunder penalty, the platforms' offsets and the update weights are approximations from public comparisons, kept as constants at the top of `rating_service.py` to be calibrated with real games. One assessment game is a small sample; the weight that falls over the first assessments softens that | [rating_service.py](../backend/app/services/rating_service.py) | Medium — it decides the category, hence the coach's language and the recommendations |

## 5.2 Code quality and maintenance

| # | Note | Where |
|---|---|---|
| C1 | `GameBoard.tsx` (~600 lines) still holds the PGN analysis queue, the report's assembly, the review mode and the coach's UI. Already out of it: the navigation (`moveTree`, `MoveList`, `BoardControls`, `useMoveNavigation`), the board (`ChessBoardView`), the game against Stockfish (`useEngineGame`), the coach's texts (`useCoachTexts`) and the HTTP calls (`api/`) | [GameBoard.tsx](../frontend/src/components/GameBoard.tsx) |
| C2 | ~~There is no API layer in the frontend: `fetch` scattered and payloads built by hand.~~ **Resolved in `b60ea63`**: a single client in `frontend/src/api/`, one typed function per endpoint | [api/](../frontend/src/api) |
| C3 | ~~Types duplicated across files (`MoveDetail`, `MoveRow`, `PlayerColor`…).~~ **Resolved**: the move tree replaced `MoveDetail`/`MoveRow` (`39afe66`), and `Color`, `PositionAnalysis` and `MoveAnalysis` live only in `api/types.ts` (`b60ea63`) | [api/types.ts](../frontend/src/api/types.ts) |
| C4 | ~~`HomePage.tsx` is not used anywhere.~~ **Resolved**: removed in `7532b78` | — |
| C5 | Coupling through formatted strings: the engine produces `"e2e4 (e4)"` and `"Mate in -3 moves"`, and `report_service` takes them apart with regexes (`parse_uci_prefix`, `is_mate_for`). Structured fields (`best_move_uci`, `score_cp`, `mate_in`) would remove that parsing | `stringfy_engine_analysis` ↔ `report_service` |
| C6 | `stats` (in `GameStatsResponse` and `CoachReportRequest`) is still a `dict` without a schema in the backend; in the frontend, `GameStats` is typed in `api/report.ts`. Position analyses are typed on both sides (`PositionAnalysis`, since `4694e18`) | [schemas.py](../backend/app/schemas.py) |
| C7 | Logging through `print(..., file=sys.stderr)` instead of `logging`; `get_move_analysis` swallows exceptions and returns `None`, and the route answers a generic 400 even when the problem is the Stockfish binary | [engine_service.py](../backend/app/services/engine_service.py) |
| C8 | ~~Languages mixed in the backend's error messages.~~ **Resolved** (`5228d6d`): coded errors (`ApiError`), translated in the frontend; no interface text in the backend | [routers/errors.py](../backend/app/routers/errors.py) |
| C9 | `/coach/report` trusts the statistics the client sends back; it only detects missing keys (`KeyError` → 400). Inconsistent values would reach the prompt without validation | `routers/coach.py` |
| C10 | ~~`GameBoard` and `RepertoireTrainer` duplicate the board, the per-move coach panel and the game against Stockfish.~~ **Resolved** (`68c49ae` … `d3242e7`): `ChessBoardView`, `MoveList`/`BoardControls` with `useMoveNavigation`, `MoveCoachPanel`, `StatsSummary` and `useEngineGame` serve both; the play-out records `grace_applied` too | [GameBoard.tsx](../frontend/src/components/GameBoard.tsx), [RepertoireTrainer.tsx](../frontend/src/components/RepertoireTrainer.tsx) |
| C11 | There are no migrations: the database is created with `create_all`, which creates new tables but does not alter existing ones. So new data goes into tables of its own (`user_preferences`, `repertoire_progress`, and the learning path's `player_ratings`, `assessments`, `game_reviews`, `learning_path_settings`, `path_skips`, and the saved analyses' `game_analyses`, `game_analysis_texts`) or is read from what already exists (the play-out's opening read from the PGN), instead of new columns. Changing an existing table means recreating the local database or altering it by hand | [database.py](../backend/app/database.py) |
| C12 | ~~`find_stockfish` looked for the bundled binary in `backend/services/stockfish/`, while the docs say `backend/stockfish/`; each module worked out its own paths.~~ **Resolved** (`e11a80f`, `9f55084`): every path is in `app/paths.py` | [paths.py](../backend/app/paths.py) |
| C13 | ~~Leftovers and repeated code: an unused function, translation key, CSS rules and parameter; small helpers written several times (loading a dataset line, percentages, whose move a ply is, colour names, the engine's scored candidates, the progress filter).~~ **Resolved** (`e0b0b00`, `a9905f0`, `df85e23`) | `chess/utils.ts`, `i18n/labels.ts`, `engine_service`, `routers/users.py` |

## 5.3 Dependencies and environment

| # | Note |
|---|---|
| A1 | ~~`requests` (used by the CLI) and `httpx` (required by the tests' `TestClient`) are not in `requirements.txt`.~~ **Resolved** (`51abefc`): `requirements-dev.txt`, with `httpx2`, which Starlette 1.6 uses instead of `httpx` |
| A2 | ~~`requirements.txt` does not include `pytest` (and there is no `requirements-dev.txt`).~~ **Resolved** (`51abefc`): `pytest` is in `requirements-dev.txt`; the pytest configuration lives in `backend/pyproject.toml` |
| A3 | The `diagramas/` folder (not versioned) has outdated diagrams: they cite `/api/engine-feedback`, which does not exist, and `diagram_5_semantic_explain.png` is a copy of diagram 4. The diagrams in this `docs/` folder replace them |
| A4 | There are unversioned files at the root: `package-lock.json` (the frontend uses Yarn) and `input/` (sample FENs, moves and PGNs, different from the `backend/inputs/` the CLI reads) |
| A5 | Ollama provider (local LLM) **planned for later**: it was tried locally, did not work and was removed on purpose. Today there are only Gemini and "Prompt only". When picking it up again, start from an entry in `PROVIDER_DEFAULTS` (`base_url` `http://localhost:11434/v1/`) and find out why the first attempt failed |
| A6 | Fixed URLs: `API_BASE_URL = http://localhost:8000/api` in the frontend and CORS for `localhost:5173` only. There are no environment variables (`VITE_API_URL`) |
| A7 | The repertoire catalog (`/api/repertoire/catalog`) is ~220 KB, because it carries the reference line of all 1,306 variations. If it weighs on the screen's loading, it could send only names and fetch details on demand |

## 5.4 Performance and robustness

| # | Note |
|---|---|
| P1 | A Stockfish process is opened and closed on every request. A 40-move game (training or PGN) means ~80 analysis processes and ~160 depth-20 searches; training adds ~40 `/engine/move` processes, with up to 3 processes at once |
| P2 | Each `/engine/analysis` makes two searches (before and after). As both sides' moves are now analysed (since `2247f0c`, during training too), the "after" position of half-move N is always the "before" position of half-move N+1, and the "before" search of the engine's move analysis repeats the one `/engine/move` has just made on the same position. A per-FEN cache in the backend would cut the cost almost in half |
| P3 | Promotion is always to a queen (`promotion: 'q'`), with no under-promotion |
| P4 | If an analysis fails during the game, it is logged to the console and retried once at the end (`analyseMoves` only queues moves without an analysis). If it fails again, the report considers only the analysed moves (it shows "X of Y moves analysed") |
| P5 | There is no explicit timeout on the engine's search apart from the depth; the LLM's timeout is 60 s |
| P6 | ~~The repertoire catalog and each theory tree were rebuilt on every request (the Sicilian's tree ~115 ms, also on every "why this move?"), and the profile's progress summary made one database query per opening.~~ **Resolved** (`7041105`, `88e3133`): built once and cached; one query |

## 5.5 Security (local context)

- The tab's API key goes through the backend on each request and is neither stored nor logged; in the browser it stays in `sessionStorage`. The key saved in the profile is stored in the database encrypted (Fernet) and never goes back to the browser; whoever has the database **and** the `ENCRYPTION_KEY` (or `backend/data/encryption.key`) can read it. Fine for local use; a public deployment would need HTTPS, care with logs, and the encryption key kept apart from the database.
- Passwords with Argon2; login tokens kept only as a SHA-256 hash; the login in the browser lives in `localStorage`.
- `base_url` is free-form: the backend will make requests to any URL the user gives (SSRF), irrelevant for local use, relevant if the backend is exposed.
