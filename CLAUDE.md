# Chess Trainer System

A web chess trainer (MC857A, UNICAMP 2026/2): React + TypeScript (`frontend/`), FastAPI + Python (`backend/`), a local Stockfish over UCI, and an LLM with the user's own key (BYOK). The main path is the **training plan** (learning path): an assessment game gives a FIDE-like rating and a category, then a cycle of repertoire lines, coached games and game analysis leads to the next assessment. The tools it orbits stay directly at hand: **Free game** (against Stockfish), **Coached game**, **Analyse a game** (PGN, own or famous games) and **Repertoire** (opening drills from the Lichess catalog).

## Before you start

1. Read [docs/06-ai-guide.md](docs/06-ai-guide.md): context, invariants, a map of where to change things, how to run and test, pitfalls.
2. Check that the documentation is up to date: the last commit it covers is in [docs/README.md](docs/README.md). Run `git log --oneline <commit>..HEAD`; if there are newer commits, take them into account and, if the task involves the documentation, update `docs/` following section 6.7 of the guide.
3. **Learn repertoire** mode: decisions and implementation in [docs/07-repertoire-mode.md](docs/07-repertoire-mode.md).
4. For details: [features](docs/01-features.md), [architecture and API](docs/02-architecture.md), [flows](docs/03-flows.md), [design patterns](docs/04-design-patterns.md), [technical debt](docs/05-technical-notes.md).

## Essential rules

- **Stockfish decides, the LLM explains.** Evaluations, classifications and statistics are deterministic and go into the prompt ready-made; the LLM only puts them into teaching language and must not make up moves outside the data. In the routes: only `/api/engine/*` runs Stockfish and only `/api/coach/*` calls the LLM, receiving the engine's analysis in the request and answering `{text}`.
- **Self-contained requests**: the server keeps nothing in memory between requests; everything comes in the request, and what persists (account, history, repertoire progress, friends, saved LLM settings, saved game analyses) is in the database, found through the token. The only in-memory data are caches of the static openings dataset (catalog, theory trees), which give the same answer to every request. **BYOK**: the LLM key comes from the request or, without one, from the settings saved in the profile (encrypted, never sent back to the client); it is never read from the environment.
- **Feedback hidden during a training game**; everything shows at the end. Statistics (`/api/report/stats`) show before the narrative (`/api/coach/report`).
- Changes to data formats that cross frontend ↔ backend (`PositionAnalysis`, `stats`, classification and theme codes) must be made on both sides: contracts in `backend/app/schemas.py`, client in `frontend/src/api/` (the only place that calls `fetch`).
- `frontend/src/components/GameBoard.tsx` serves the `training` and `review` (imported PGN) modes: test both flows. The repertoire mode has its own screen (`RepertoireTrainer.tsx`); do not mix it into `GameBoard`. What they have in common lives in shared components and hooks (`ChessBoardView`, `MoveList`, `BoardControls`, `MoveCoachPanel`/`CoachTextView`, `StatsSummary`, `useMoveNavigation`, `useEngineGame`, `useCoachTexts`) and helpers (`chess/utils.ts`, `i18n/labels.ts`): change them there and test the three modes, instead of copying code.
- In the coached game, **the coach never suggests a move**: it gets the position's facts and Stockfish's evaluation (never its best move), and its answer is checked against the player's legal moves (`position_service.move_mentions`).
- **The rating, the learning path and its recommendations are deterministic** (`rating_service`, `learning_path_service`): the LLM only gets the category, as guidance for its language (`LEVEL_GUIDANCE`). The path is derived on each request from what the user did (lines, games, assessments, reviews, skips), never stored as a stage, so free use of the tools counts. The tools know nothing about the plan: they receive the next-step card as a prop (`nextStep(refreshKey)`) and say when their activity is recorded.
- In the repertoire mode, **theory defines the right move** (the `repertoire_service` tree); a move outside it always asks for confirmation before leaving theory.

## Conventions

- **Portuguese and English**: no interface text written in a component; everything in `frontend/src/i18n/locales/` (`pt.ts` defines the keys, `en.ts` is typed with the same shape). LLM prompts written once, in English, all in `backend/app/prompts.py`, each one saying which language to answer in (`answer_language`: the request's language). Backend errors are `ApiError` with a code, translated in the frontend. Code, comments, commits and documentation in English.
- Commits: Conventional Commits (`feat:`, `fix:`, `perf:`, `refactor:`, `chore:`), imperative, with a body explaining why.
- Backend: `cd backend && python -m app.main` (the app lives in `backend/app/`; local data in `backend/data/`, the app's own files in `backend/app/resources/`, paths only in `app/paths.py`, database connection and tables in `app/database.py`, every prompt in `app/prompts.py`).
- Tests: `cd backend && python -m pytest tests -q` (dependencies in `requirements-dev.txt`; engine tests are skipped without Stockfish; `conftest.py` uses a temporary database).
- Frontend: `cd frontend && yarn dev` (Yarn, not npm).
