# Documentation — Chess Trainer System

Technical documentation of the project's current state, taken directly from reading the code. It is common ground for the team and context for future sessions with AI assistants (Claude or others).

| Sync | |
|---|---|
| Branch | `feat/saved-game-analysis` (on top of `feat/learning-path`, `feat/coached-game` and `develop`) |
| Last commit covered | `a2b40f5` — *feat: write move explanations in sections that open and close* |
| Date | 2026-12-04 |
| Uncommitted changes considered | none |
| Status | The training plan is the main path: an assessment game gives a FIDE-like rating and category, which set the coach's language, and a cycle of repertoire lines, coached games and game analysis (own and famous games) leads to the next assessment; every tool's report ends with the plan's next step, and the tools stay directly at hand. The modes share the board, the navigation and the coach panel; training and the repertoire play-out share the game against Stockfish (debt C10 closed). The coach's texts are translated when the language changes (in "prompt only" mode they are asked again in the new language). A loaded game opens on its starting position, the user's side is read from its headers when it can be, and a game the user did not play (always a famous one) is studied, the coach speaking of its players, with a neutral report on the game that covers both of them. Signed in, every analysed game (own, imported or famous) keeps its engine analyses, stats and coach texts to be opened again without recomputing; every game shows the material edge beside the players, an evaluation bar beside the board once the engine's evaluation may show, and an evaluation graph on top of the report, whose parts, like the coach's texts, are sections that open and close; repertoire play-outs go to the history and line progress is saved in the profile. The backend follows the layout FastAPI expects (`backend/app/` with its `resources/`, apart from the local `data/`), with every prompt in `app/prompts.py`. Every phase of the integration plan is done; the documentation is in English |

To see what changed in the code since this documentation: `git log --oneline a2b40f5..HEAD` and `git diff a2b40f5 HEAD --stat`.

## Core principle

> **Stockfish is the source of truth; the LLM is the teacher who translates.**

Every statement that reaches the player comes from concrete data computed deterministically (Stockfish's evaluation, win probability, `python-chess` tactical heuristics, the Lichess openings dataset). The LLM receives that data ready-made in a structured prompt, and its only job is to explain it in a teaching way. It is never the one deciding whether a move is good or bad.

```mermaid
flowchart LR
    SF["Stockfish<br/>(numeric evaluation)"] --> DET["Deterministic layer<br/>classification · statistics · openings · tactical themes"]
    DB[("openings.tsv<br/>Lichess")] --> DET
    DET --> PR["Structured prompt<br/>(anchored data)"]
    PR --> LLM["LLM<br/>(teaching narrative)"]
    LLM --> J(["Player"])
    DET -- "badges, accuracy, tables" --> J
```

## Index

| Document | Content |
|---|---|
| [01-features.md](01-features.md) | Catalog of the features found in the code, with their rules and parameters |
| [02-architecture.md](02-architecture.md) | Context, containers, components, API contracts and data model |
| [03-flows.md](03-flows.md) | Sequence and state diagrams of the main flows |
| [04-design-patterns.md](04-design-patterns.md) | Design and architectural patterns found (backend and frontend) |
| [05-technical-notes.md](05-technical-notes.md) | Technical debt, inconsistencies and points of attention before evolving the code |
| [architecture.html](architecture.html) | Visual version (opens in the browser) with every diagram rendered |
| [06-ai-guide.md](06-ai-guide.md) | Condensed context, invariants and conventions for AI assistants working on the project |
| [07-repertoire-mode.md](07-repertoire-mode.md) | Plan, decisions and implementation of the "Learn repertoire" mode |
| [CHANGELOG.md](CHANGELOG.md) | Record of each sync of the documentation with the code |

The diagrams are in [Mermaid](https://mermaid.js.org/): they render on GitHub, in VS Code (*Markdown Preview Mermaid Support* extension) and in [architecture.html](architecture.html).

## One-page summary

| Layer | Technology | Responsibility |
|---|---|---|
| Frontend (SPA) | React 19 + TypeScript + Vite, `chess.js`, `react-chessboard`, `react-markdown` | Interactive board with navigation and variations, local move validation, orchestration of the calls (single client in `src/api/`), report, profile and friends |
| API | FastAPI + Pydantic (`backend/app/routers/`, contracts in `backend/app/schemas.py`) | Groups `/engine` (the only one that runs Stockfish), `/coach` (the only one that calls the LLM), `/report`, `/repertoire`, `/auth` and `/users/me`; errors translated into HTTP; openings preloaded at startup |
| Services | Python (`backend/app/services/`) | `engine_service` (Stockfish), `report_service` (statistics + report prompt), `openings_service` (theory), `repertoire_service` (catalog and tree), `llm_service` (LLM providers and prompts), `llm_settings_service` (settings from the request or the profile), account services (`auth`, `crypto`, `presence`, `photo`, `game`) |
| Database | SQLAlchemy; SQLite in `backend/data/` by default (`DATABASE_URL` for another one) | Accounts, logins, game history, repertoire progress, friends, presence, photo and saved LLM settings (encrypted key) |
| Engine | Stockfish over the UCI protocol (`python-chess`) | Playing and evaluating positions (depth 20) |
| LLM | Any OpenAI-compatible API (Gemini configured by default) — the user's own key (BYOK), from the tab or saved in the profile | Move explanation, post-game report, opening presentation and "why this move?" |
| Data | `backend/app/resources/openings.tsv` (Lichess chess-openings, CC0) | Opening identification and leaving theory |

Entry points:

- **New game** → training game against Stockfish, every move analysed during the game but with feedback hidden until the end → immediate statistics + the coach's narrative.
- **Coached game** → a game against Stockfish in which the coach comments on the position after each opponent move (concepts, never a move), every move or on demand.
- **Load PGN** → game import → automatic analysis of every move → report.
- **Learn repertoire** → pick an opening/defence from the Lichess catalog → presentation by the coach (LLM) → drill of the theory lines (with confirmation before leaving theory and "why this move?") → game against Stockfish from the position → session summary.
- **Language** → PT | EN switcher on every screen; the coach answers in the chosen language, which is saved in the profile.
- **Account (optional)** → sign up and log in → profile with game history (opens in analysis mode), repertoire progress, friends with online status and saved LLM settings.
- **CLI** (`backend/cli.py`) → evaluation of a move (FEN + UCI) through the API, interactive or from files.
