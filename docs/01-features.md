# 01 — Feature catalog

Features found by reading the code. Each item says where it is implemented and which parameters govern its behaviour.

## Overview

```mermaid
mindmap
  root((Chess Trainer))
    Training plan
      Assessment game and FIDE-like rating
      Rating reported from Lichess, Chess.com, FIDE
      Cycle: repertoire, coached games, analysis, reassessment
      Deterministic recommendations
      Next step in every report
      Coach language matched to the level
    Free game
      Colour choice
      Training game vs Stockfish
        Lenient opening
        Move variety
      Both sides analysed during the game
      Feedback hidden until the end
      End game
    Analyse a game
      Paste text or upload
      Side played
      Batch analysis
    Analysis
      Move classification
      Accuracy per move and per phase
      Tactical themes of mistakes
      Opening and leaving theory
      Key moments
    Navigation
      Buttons and keyboard
      Variations in analysis
      Click to move
    LLM coach
      Post-game report
      User move explanation
      Opponent move explanation
      Cited moves become links
      Prompt-only mode
    Coached game
      Comment after the opponent's move
      Strategic concepts, never a move
    Repertoire
      Lichess catalog
      Theory tree
      Drill and game from the position
    Account and profile
      Sign up and log in
      Game history
      Repertoire progress
      Friends and presence
      Saved LLM settings
    Language
      Portuguese and English
      Switcher and profile
      Coach in the chosen language
      Translation of texts on screen
    Settings
      BYOK per provider
      Provider catalog from the backend
    Tools
      Analysis CLI
      pytest tests
      Openings preload
```

---

## F1. Home screen

- The **training plan** first (F20: the user's rating and the next step, or, signed out, the invitation to sign in to get one), and beside it the **tools** for direct use ([LandingPage.tsx](../frontend/src/components/LandingPage.tsx), [ToolsMenu.tsx](../frontend/src/components/ToolsMenu.tsx)): **Free game** (it was "New game"), **Coached game**, **Repertoire** ("Learn repertoire") and **Analyse a game** ("Load PGN"); plus **Sign in** (or the "Training plan" button and the shortcut to the profile, when signed in). The plan recommends, the tools are always at hand.
- Screen navigation is driven by a `screen` state in [App.tsx](../frontend/src/App.tsx) (see [03-flows.md](03-flows.md), 3.1).

## F2. Colour choice

- A modal reused by both flows ([ColorSelector.tsx](../frontend/src/components/ColorSelector.tsx)).
- In a **free game** (and the coached and assessment games): "which colour do you want to play". In an **imported PGN**: "which pieces did you play" — it decides which moves are the user's and get analysed in the report. It is only asked when the headers do not tell (F5); it names the players beside each side and offers **"I did not play this game"**, which opens the game as a study (F5).
- The board is oriented according to the chosen colour.

## F3. Training game against Stockfish

Implemented in [GameBoard.tsx](../frontend/src/components/GameBoard.tsx) (`training` mode), [useEngineGame.ts](../frontend/src/useEngineGame.ts) and [engine_service.py](../backend/app/services/engine_service.py) (`get_engine_move`).

- The user moves pieces by dragging, or by clicking the piece and then the square (since `3cfb08a`, with the possible squares marked); `chess.js` validates the move locally before any call to the server. Promotion is always to a queen.
- If the user plays Black, the engine makes the first move automatically.
- The engine answers through `POST /api/engine/move` with `training: true`, depth 20.
- **Lenient mode (grace)** — in the first `GRACE_FULLMOVES = 12` moves, if the engine's best move would take its win chance above `GRACE_WIN_CAP = 70%`, it picks the strongest candidate between `GRACE_WIN_FLOOR = 50%` and 70%. Goal: not to punish a learner's early mistakes at once, without ever throwing the game. When that happens, the user's move is marked (`lenient_plies`) and the report warns that the mistake was real.
- **Variety** — so as not to repeat the same line every time, the engine draws among the candidates (MultiPV = 3) whose win chance is within 3.0 p.p. of the best (up to move 10) or 1.5 p.p. (afterwards). A forced mate is always played.
- **Continuous analysis, hidden feedback** — every move, the user's *and* the engine's, is classified in the background as soon as it is played (while the user thinks about the next one). During the game no badges or analysis show; the panel says the system is assessing the player's level. Everything is revealed at the end.
- **End of game** — detected automatically (checkmate, stalemate, threefold repetition, insufficient material, draw) or through the **End game** button (resignation), which asks for confirmation in the app's own dialog (`095e1cc`).
- Signed in, the finished game goes to the profile's history (F16).

## F4. Move classification (engine)

[engine_service.py](../backend/app/services/engine_service.py) — `get_move_analysis` and `get_move_classification`. Exposed at `POST /api/engine/analysis`.

1. Stockfish evaluates the position **before** and **after** the move (depth 20 each).
2. The evaluation in centipawns, from the mover's point of view, is turned into a win probability by a sigmoid (the same curve Lichess uses):
   `Win% = 50 + 50 · (2 / (1 + e^(−0.00368208·cp)) − 1)`; a mate counts as ±10000 cp.
3. `delta = max(0, Win%_before − Win%_after)` is the win chance the move lost.

| Classification | Rule | Badge |
|---|---|---|
| Best Move | the move equals the first move of Stockfish's main line | `!` |
| Good Move | delta ≤ 5 | `★` |
| Inaccuracy | 5 < delta ≤ 12 | `?!` |
| Mistake | 12 < delta ≤ 25 | `?` |
| Blunder | delta > 25 | `??` |

When each move is classified:

| Situation | User's moves | Opponent's moves |
|---|---|---|
| Training game | in the background, right after the move | in the background, right after the engine's move (since `2247f0c`) |
| End of a training game | only the ones that failed are analysed again | only the ones that failed are analysed again, alongside the report |
| Imported PGN | in a batch, with a progress bar, before the report | in a batch, in the background, once the report starts |

The classifications of both sides colour the moves in the history (with the classification's glyph, `a0ffa0f`) and let the user ask for an explanation of any move.

## F5. PGN import

[LoadPGNPage.tsx](../frontend/src/components/LoadPGNPage.tsx), [App.tsx](../frontend/src/App.tsx), [GameBoard.tsx](../frontend/src/components/GameBoard.tsx) (`review` mode).

- PGN pasted as text or loaded from a `.pgn`/`.txt` file; validated with `chess.js` before going on.
- The history is rebuilt move by move; the players' names come from the `White`/`Black` headers. The board opens on the **starting position**, to be followed from the first move.
- **The user's side is recognised** from the headers when it can be (`recognisedSide` in [gameHistory.ts](../frontend/src/gameHistory.ts)): the signed-in user's name (any case), or, in a game of this platform (its `Event`, as the history writes it), the side that is not Stockfish. Then no colour is asked; games opened from the history use the same rule.
- **Studying other players' games** (`302bd87`): a thin layer over the same analysis, for a game the user did not play: chosen with "I did not play this game", and always used for the platform's famous games. The board is oriented to the winner's side (White on a draw), and the coach requests carry the players' names (`study` in `/coach/move` and `/coach/report`): the prompts speak of the players by name or colour, never as if the user had played. The board, the per-move coach and a notice name the players too.
- **A neutral report on a studied game** (`af5307a`): both sides' moves are analysed first and the stats are asked for each side (`opponent_stats` in `/coach/report`). The prompt (`generate_study_report_prompt`) describes the game — in brief, the opening, each side's plans, the turning points of both players in move order, lessons for the user — and forbids grading the players. The screen shows both players side by side (accuracy and classifications) and both players' key moments, each with its player.
- The game starts as "finished": all the user's moves are analysed automatically with **concurrency 2** and a progress bar ("Analysing your moves: X of Y"), then the report is generated (`imported: true`), and the opponent's moves are classified alongside.

## F6. Post-game report

Computed in [report_service.py](../backend/app/services/report_service.py) and [openings_service.py](../backend/app/services/openings_service.py); shown in [GameReport.tsx](../frontend/src/components/GameReport.tsx).

**Sections that open and close** (`Collapsible`, a native `<details>`): only the summary stays in view (result, accuracy, opening); the evaluation graph, the players' comparison (in a study) and the coach's analysis start open, and the moves by classification, the performance by phase and the key moments (with their count) start closed, a click away. Inside the coach's analysis, each section the prompt asks for ("**Title**:", `SECTION_TITLES`) opens and closes too, the first one open ([coachSections.ts](../frontend/src/coachSections.ts)); a text without at least two sections, or the prompt-only provider's prompt, shows whole.

**Evaluation graph** at the top of the report ([EvalGraph.tsx](../frontend/src/components/EvalGraph.tsx)), as on lichess: Stockfish's evaluation of the position after each move (x: move number; y: White's winning chances on the classification's Win% curve, labelled in pawns), White's edge as a light area, the inaccuracies, mistakes and blunders as dots, a crosshair with the move and its evaluation, the board's position marked, and a click (or the arrows and Enter) showing the position. It comes from the moves' analyses only (no request of its own), shows as soon as two positions are evaluated, and leaves a gap where a move is not analysed.

It needs at least 3 analysed user moves. Since commit `2ab6da0` it is split into **two sequential requests**, so the statistics show without waiting for the LLM:

1. `POST /api/report/stats` — the deterministic part, fast, no LLM. As soon as it answers, the screen shows the statistics and classifications.
2. `POST /api/coach/report` — receives the statistics already computed and returns only the coach's narrative. The **Generate again** button resends only this request.

**a) Deterministic statistics (`/api/report/stats`)**

| Metric | How it is computed |
|---|---|
| Accuracy per move | Lichess formula: `103.1668·e^(−0.04354·delta) − 3.1669`, clamped to [0, 100] |
| Average accuracy | Mean of the analysed moves' accuracies |
| Count per classification | Best / Good / Inaccuracy / Mistake / Blunder |
| Game phase | `endgame` if the total non-pawn material ≤ 26; `opening` up to move 10; otherwise `middlegame` |
| Statistics per phase | Moves, accuracy and mistakes in the opening, middlegame and endgame |
| Tactical themes of mistakes | `hung_piece`, `missed_capture`, `missed_check`, `missed_mate`, `allowed_mate`, `walked_into_tactic` — computed with `python-chess` from the positions and Stockfish's line |
| Key moments | The 3 mistakes with the largest Win% loss, with FEN, best move, ideal line and refutation |
| Opening | ECO + name, reference line, moves within theory, where and by whom the game left theory and which theory moves there were |

**b) The coach's narrative (`/api/coach/report`, LLM)** in 6 fixed sections: overall assessment (a level band, no Elo), opening and theory (with study recommendations), strengths, areas for improvement (citing moves), training guidance and an explanation of the key moments. The prompt forbids making up moves outside the data.

If the LLM fails or is not configured, `/api/coach/report` answers with an HTTP error (400 without settings, 502 for a provider error), the statistics already shown stay on screen, and the panel offers **Configure LLM** and **Generate again**.

The key moments are clickable and take the board to the position before the mistake.

## F7. Move explanation by the coach

Endpoint `POST /api/coach/move`; prompt in `generate_prompt` ([prompts.py](../backend/app/prompts.py)). The panel ([MoveCoachPanel.tsx](../frontend/src/components/MoveCoachPanel.tsx)) is the same as the repertoire's "why this move?"; only the question changes.

- Available after the game ends. Selecting a classified move (clicking it in the history or navigating to it) shows the coach panel above the report (`5cdcc58`, `9395507`) with **Evaluate selected move**.
- It works for any move, the user's or the opponent's, including one in a variation created during analysis.
- **In short sections** (up to 150 words, `SHORT_SECTIONS`): the move played, the best move and what to take away (the opponent's idea, compared with the best move and what it means for the user, for an opponent's move; the player's idea, compared with the best move and what it meant for the other, in a study). Once written, the text is a part that opens and closes ("Coach's analysis"), and each section opens and closes inside it; the repertoire's "why this move?" (the idea, why theory plays it, the alternatives or how to reply) and the opening's presentation (its five sections) show the same way.
- The prompt includes the FEN before/after, best move, evaluation, depth, main line, classification and delta.
- It changes with who played the move (`mover`):
  - `user`: compares the move played with the best move.
  - `opponent`: explains the opponent's idea and tells the user how to punish the mistake or defend against the threat.
  - In a studied game (F5), the player who moved is named from the position, and the other one is told how to answer it.

## F8. Navigation and variations

Since `enhance-board-navigation` (PR #5), in [GameBoard.tsx](../frontend/src/components/GameBoard.tsx), [MoveList.tsx](../frontend/src/components/MoveList.tsx), [BoardControls.tsx](../frontend/src/components/BoardControls.tsx) and [moveTree.ts](../frontend/src/moveTree.ts):

- The game is a tree of moves with a cursor (`39afe66`). Clicking a move shows its position; the buttons and the keyboard navigate: ← / → previous and next move, ↑ / Home start, ↓ / End end of the line.
- **Variations** (`d4abddb`): after the game, playing a move from an earlier position creates a variation, shown as a block in the list, as on Lichess. The variation's moves are classified too and can be explained.
- The squares of the move shown are highlighted (`4a18800`); the board takes the largest size that fits the central column without scrolling (`f2441f9`, `useFitSquare`).
- During training, navigation only shows earlier positions; moves are played on the current position only.
- Since the shared components phase (`68c49ae`, `d3242e7`), the board (`ChessBoardView`), the move list and the navigation (`useMoveNavigation`) are the same in the three modes, the repertoire included.
- **Material edge** beside each player's name, in every game (training, coached, imported, the repertoire): the opponent's pieces the player has more of in the position shown (traded pieces cancel out; read from the board, so a promotion counts as its new piece) and the points ahead (1/3/3/5/9) ([PlayerRow.tsx](../frontend/src/components/PlayerRow.tsx), `materialBalance`).
- **Evaluation bar** beside the board, as on lichess and chess.com: Stockfish's evaluation of the position shown (not the move's delta), filled by White's winning chances (the classification's Win% curve), with the value or `M<n>` at the better side's end ([EvalBar.tsx](../frontend/src/components/EvalBar.tsx), `evaluationBar`, `evaluationAt`). It shows only where the engine has looked at the position and the feedback may show: after a game, in an imported game, and after the repertoire's game against Stockfish; never during a training game.

## F9. LLM settings (BYOK — *bring your own key*)

[LLMSettings.tsx](../frontend/src/components/LLMSettings.tsx), [llmConfig.ts](../frontend/src/llmConfig.ts), [useCoachSettings.ts](../frontend/src/useCoachSettings.ts), `GET /api/coach/providers`.

- The backend publishes the catalog of providers and their defaults; the frontend builds the form from it.
- Providers: **Gemini** (`gemini-2.5-flash`, needs a key) and **Prompt only**. Any other provider compatible with the OpenAI API (e.g. a local Ollama) comes in through a new entry in `PROVIDER_DEFAULTS`.
- An empty model or URL uses the provider's default.
- **In the tab** ("Configure LLM"): kept in `sessionStorage` (survives a reload, goes away when the tab closes) and sent with every request to the coach.
- **In the profile** (signed in): kept in the database, with the key encrypted, and never sent back to the browser (only `has_api_key`). When the request brings no settings, the backend uses the saved ones.
- The tab's settings win. The app knows where the settings in use come from (`useCoachSettings`, `201052c`): the repertoire mode presents the opening also to users who only have the profile's, and the tab's dialog says when the profile's are in use.
- The server never reads keys from environment variables.

## F10. "Prompt only" mode

Provider `prompt`: no LLM is called and the answer is the full prompt (system + user) in a code block. Useful for debugging and tuning the prompts and for using the app without a key.

Every coach panel shows only the prompt in this mode: the move explanation, the report, the coached game's position comment, the opening's presentation and "why this move?". Switching the language asks for the prompt again in the new language instead of translating it (a translation would show the translation prompt wrapped around the old one), and configuring this provider (or any other) after the coach said none was set asks again for the texts that failed (`useCoachTexts`, with `coach.promptOnly` from `useCoachSettings`).

## F11. Analysis CLI

[cli.py](../backend/cli.py) (`python backend/cli.py`, from any folder; dependencies in `requirements-dev.txt`)

- `--mode interactive`: asks for a FEN and a UCI move in the terminal.
- `--mode files`: processes every `.json` (`{"fen", "move"}`) in `backend/inputs/` and writes to `backend/output/`.
- Starts the FastAPI server if it is offline and calls `/engine/analysis` + `/coach/move` with the "Prompt only" provider (`61cdbe5`): it shows the prompt the coach would send. Before that, without LLM settings, the request fell back to the default provider without a key and ended in `llm_not_configured`.

## F12. Openings preload

Indexing `openings.tsv` takes ~5 s. Since `5ceeb35`, the server does it in a background *thread* at startup (FastAPI's `lifespan`), guarded by a *lock*: a request arriving during the indexing waits for it instead of indexing a second copy. Before that, the cost fell on the first report after each restart.

The repertoire catalog and each opening's theory tree are built once and then kept in memory (`7041105`): the Sicilian's tree takes ~115 ms to build and then well under a millisecond.

## F13. Finding Stockfish

`find_stockfish` looks, in this order: the `STOCKFISH_PATH` variable → binaries in `backend/stockfish/` (`app/paths.py`; it looked in `backend/services/stockfish/` until `e11a80f`) → `/usr/games/stockfish` → `stockfish` on the `PATH`.

## F15. Learn repertoire

A game mode for studying an opening or defence from the Lichess catalog: a drill of the theory lines on the board and, at the end of a line (or if the player confirms leaving theory), a game against Stockfish from the position. Full plan and status per phase in [07-repertoire-mode.md](07-repertoire-mode.md).

Full flow:

1. **Choosing** the opening (family or variation) and the colour.
2. **Presentation by the coach (LLM)**: the idea, plans for the student's side, pawn structure, pitfalls and how to train, anchored on the reference line, the main variations and Stockfish's evaluation. It is optional and stays available during the training.
3. **Drill** of the lines, with a hint and an arrow.
4. **Confirmation before leaving theory**, with Stockfish's evaluation of the move.
5. **Game against Stockfish** after theory, with the accuracy of the moves outside it; signed in, it goes to the history if something was played out of theory. It can start at any time: at the end of a line, when confirming leaving theory, with the "Play against Stockfish from here" button in the drill, or from the session summary.
6. **"Why this move?"**: the LLM's explanation of the theory move shown on the board (the latest one, or the one picked in the list or through navigation), the user's or the opponent's.
7. **Navigation as in the other modes** (`d3242e7`): move list, buttons and keyboard, click to move; looking at another position, the board only shows it, and going back to the current position resumes the training. Moves outside theory are gold in the list.
8. **Progress per variation**: overall percentage and per variation/subvariation, the list of completed and pending lines, and one click to train a specific line. Signed in, the completed lines are saved in the profile (`d353fba`) and come back when the opening is opened again, on any device; without signing in, they last until the page is closed.
9. **Session summary** ("Session summary" button in the top bar): it ends nothing; the user can go back to where they were.

Implementation details in [07-repertoire-mode.md](07-repertoire-mode.md).

As in the other modes, the repertoire coach receives Stockfish's analysis ready-made: the frontend asks for `/api/engine/position` (presentation) or `/api/engine/analysis` (move) and then `/api/coach/opening-intro` or `/api/coach/theory-move` (`4694e18`). The moves the coach cites in PGN become links (F17).

Backend (Phase 1, commit `a719b4c`), in [repertoire_service.py](../backend/app/services/repertoire_service.py):

- **Catalog** (`GET /api/repertoire/catalog`): 150 families and 1,306 variations, grouped by the dataset's names (`Family: Variation, Subvariation`). Each item has the ECO, the reference line, the number of lines and the **suggested colour**: the side that plays the move defining the family (Sicilian → Black, Ruy Lopez → White); variations inherit the family's colour.
- **Theory tree** (`GET /api/repertoire/tree?name=...`): every line of the opening (subvariations included) merged into one tree of moves from the starting position. Each node has SAN, UCI, FEN, ply, popularity (how many dataset lines go through the position) and the name of the line ending there; children sorted from most to least popular; a node without children = the end of a line. E.g. Najdorf = 33 lines, 86 nodes, 16 KB; the whole Sicilian = 400 lines, 900 nodes, 174 KB.

## F14. Automated tests

74 pytest tests in `backend/tests/`, configured by `backend/pyproject.toml`. [conftest.py](../backend/tests/conftest.py) points the database at a temporary file before any test (`7ac7236`), so the tests never touch `backend/data/chess_trainer.db`.

- [test_training_game.py](../backend/tests/test_training_game.py): accuracy bounds, phase, tactical themes, the report's statistics and prompt, lenient mode, move variety, opening identification, the opponent's move prompt, the engine endpoints (with Stockfish), and `/report/stats` and `/coach/report` (prompt only, 400 without a key, 400 with incomplete statistics).
- [test_repertoire.py](../backend/tests/test_repertoire.py): catalog, tree, repertoire endpoints, the opening's overview, the context of a theory move and the presentation and explanation prompts. As the coach receives the analysis in the request, these tests do not need Stockfish.
- [test_coach.py](../backend/tests/test_coach.py): which LLM settings the coach uses (the request's, the profile's, or none), the provider catalog and the translation of a coach text.
- [test_errors.py](../backend/tests/test_errors.py): error codes and validation errors.
- [test_engine.py](../backend/tests/test_engine.py): where Stockfish is looked for.
- [test_profile.py](../backend/tests/test_profile.py): the interface language in the profile and the headers the game history reads.
- [test_repertoire_progress.py](../backend/tests/test_repertoire_progress.py): saved repertoire progress (lines, summary, validation, privacy).
- [test_friends.py](../backend/tests/test_friends.py): friend requests, mutual friendship, removal and presence.

Most use synthetic analyses (no engine); those that need the real Stockfish are marked `@needs_stockfish` and skipped when it is not installed.

## F16. Account and profile

Since PR #7 (`7532b78`, `83861b9`): [AuthModal.tsx](../frontend/src/components/AuthModal.tsx), [ProfilePage.tsx](../frontend/src/components/ProfilePage.tsx), [FriendsBar.tsx](../frontend/src/components/FriendsBar.tsx); backend in [routers/auth.py](../backend/app/routers/auth.py) and [routers/users.py](../backend/app/routers/users.py).

- **Optional**: without an account, the app works as before.
- **Sign up and log in** with email and password (Argon2). The login is a 30-day token kept in `localStorage`; the server keeps only its hash.
- **Profile**: player name (unique), real name, age and photo (the browser shrinks it to 256×256; the server accepts JPEG, PNG or WebP up to 1 MB).
- **History**: finished training games and the repertoire's games against Stockfish (since `eb6ea2a`, with the opening) are saved as PGN; from the profile, one can be opened in analysis mode or deleted.
- **Repertoire** (`b0f4bdd`): the openings trained, per colour, with each one's completed lines and the date of the last training, and a button that opens their training.
- **Friends**: a request by player name; the friendship only exists once the other user accepts. The friends bar, in the bottom left corner, shows who is online (app open in the last 90 s) and the pending requests.
- **Saved LLM settings** (F9).
- **Saved games**: one section with three parts that open and close, each with its count: **Against Stockfish** (the history: training, coached, assessment and repertoire games, tagged when their analysis is saved), **Famous games** and **Imported** (the games analysed, F21).

## F17. Cited moves become links

Since `0c6296a` and `e25f3a3` (repertoire mode in `ab665b6`): the prompts ask the coach to cite moves in numbered PGN ("14. Nxe5", "14... Nf6", "6. Be3 e5 7. Nb3"), and [CoachMarkdown.tsx](../frontend/src/components/CoachMarkdown.tsx) turns each cited move into a link.

- In training and PGN analysis, a click plays the sequence in the game's tree (creating a variation if needed) and shows the position; in the coach panel, the panel stays on the explained move.
- In the repertoire (since `d3242e7`), a click also opens the sequence as a line in the board's tree, looked for first on the board and then in the opening's whole theory; the drill stays on the current position, with a notice and a button to go back to it. Back there, a line opened from it is dropped, so the move list does not show the answer the drill asks for (`ae8f7f4`).
- Moves that cannot be played from the known positions stay as plain text.

## F18. Portuguese and English

Since the i18n phase (`bbe934a` … `f4a4098`):

- **The whole interface** exists in both languages, with the **PT | EN** switcher in the header of every screen ([LanguageSwitcher.tsx](../frontend/src/components/LanguageSwitcher.tsx)). The texts live in [i18n/locales/](../frontend/src/i18n/locales) (`react-i18next`); TypeScript rejects a missing key or a missing translation.
- **Language choice:** the one picked in the browser (kept in `localStorage`) or, without a choice, the browser's own language, with Portuguese as the fallback. Signed in, the choice is kept in the profile (`user_preferences`) and follows the user to other devices.
- **Coach:** the prompts are written once, in English, and end with the instruction on the answer's language (`answer_language`, [prompts.py](../backend/app/prompts.py)); the frontend sends the language with every request (`Accept-Language`), and the coach answers in it. The prompt's data (classifications, phases, themes, game termination) stays in English; the answer comes in the language asked for.
- **Errors:** the backend answers with a stable code (`ApiError`), and the frontend shows the message in the interface's language; validation errors say which fields are wrong.
- **Switching mid-use:** the game's result and the messages that become text are kept as codes and translated when shown, so they change with the language.
- **Coach texts already generated** (`2cc6e01`, `402e676`): when the language changes, the ones on screen are translated by the LLM (`POST /api/coach/translate`), once each, keeping the Markdown and the PGN moves (the links still work). Each text is kept in both languages, so going back to the previous one makes no new request. While translating, the old text shows with "Translating..."; if it fails, it stays, with "Try again".

## F19. Coached game

A game against Stockfish in which the coach comments on the position after each opponent move (`85d5068`, `896b5fe`, `452f731`). It is the training game (`GameBoard`, `mode: 'coached'`, same engine, classifications hidden, report at the end) plus a comment panel.

- **What the coach gets**: the position's strategic facts, computed with `python-chess` by [position_service.py](../backend/app/services/position_service.py) (`strategic_features`: material and bishop pair, pawn structure, open files, king safety, development, centre, mobility, space) and Stockfish's **evaluation only**: never its best move nor its line, so it has no move to give away.
- **It never suggests a move**: the prompt forbids naming or hinting at any move the user could play (the opponent's last move may be named). The answer is still checked: `move_mentions` looks for the user's legal moves in it; if one is named, the coach is asked once more, and if it insists, those sentences are removed. Plain pawn pushes (`e4`) are also square names, so they only count with a move number.
- **When it comments**: the player chooses, in the panel, between "every move" and "when I ask" (a button), kept in the browser. Each comment belongs to its move: navigating back shows the comment of that moment, and it is translated when the language changes (`useCoachTexts`, key `position:<id>`).
- Signed in, the game goes to the history with `Event "Chess Trainer: coached"`.

## F20. Training plan (learning path) and rating

The training plan is the main path through the app (`a210f78` … this sync): the tools (free game, coached game, repertoire, analysis) orbit it. It never blocks them: using a tool directly counts as much as following the plan.

- **Rating on a FIDE-like scale** ([rating_service.py](../backend/app/services/rating_service.py)), deterministic. An **assessment game** (a training game marked as such) gives a performance rating from its accuracy, with a penalty per blunder per move (at least 10 analysed moves). Each assessment moves the rating like an Elo update, with a weight that falls from 0.5 to 0.2 over the first five (as FIDE's K-factor). A rating the user has on **Lichess, Chess.com (rapid or blitz) or FIDE** can seed it, converted by approximate offsets. The rating falls in a **category**: beginner (< 1200), intermediate (< 1600), advanced (< 2000), expert. Every constant is an approximation to calibrate, in one place (see [05](05-technical-notes.md), D6).
- **The coach's language follows the level** (`9a178ea`): every coach prompt ends with a level guidance line (`LEVEL_GUIDANCE` in [prompts.py](../backend/app/prompts.py)): few concepts and no jargon for beginners, structures and long-term plans for experts. The level comes from the request or, signed in, from the profile's category.
- **The cycle** ([learning_path_service.py](../backend/app/services/learning_path_service.py)): assessment → **repertoire** (3/4/5/6 opening lines by category) → **coached games** (2) → **analysis** (one of the user's own games and one famous game) → **reassessment**, which starts the next cycle. It is not stored: it is worked out on each request from what the user did since the last assessment (lines completed, games in the history with the coached `Event`, reviews recorded). The repertoire, coached and analysis stages can be skipped.
- **Recommendations**, deterministic: the opening family the user left early in the assessment (`stats.opening.deviation`), then a curated list per category and colour (checked against the catalog by a test), or the user's own **focus openings**; the latest own game not yet analysed; the famous game closest to the user's category not yet analysed.
- **Famous games** (`777e4a2`): ten public-domain classics in [famous_games.pgn](../backend/app/resources/famous_games.pgn), each with an `Id`, the `Level` it suits and its `Theme`; `GET /api/repertoire/famous-games`. Opened at once as a study (F5), from the winner's side.
- **Three touchpoints** in the interface:
  1. After the login, a user with no assessment is **invited to take it** ([AssessmentInvite.tsx](../frontend/src/components/AssessmentInvite.tsx)), optionally entering a rating from another platform; put off, it waits for the next session.
  2. The **"Training plan" screen** ([TrainingPlan.tsx](../frontend/src/components/TrainingPlan.tsx)), from every screen's header and the home: rating and category, the cycle's stages with the next action and "skip for now", the recommendations as buttons, the assessment history, and the customisation (focus openings, the coached game's default comment mode).
  3. **"Next step" in every tool's report** ([NextStepCard.tsx](../frontend/src/components/NextStepCard.tsx)): free, coached and assessment games, the analysis of a game, the repertoire's line end, summary and play-out. It fetches the plan once the activity is recorded and offers one button to go on. Signed out, it invites the user to sign in.
- A screen opened from the plan shows **"Back to the plan"** in its header and returns there.
- Signed in, assessment games go to the history with `Event "Chess Trainer: assessment"`.

## F21. Saved game analyses

[useGameArchive.ts](../frontend/src/useGameArchive.ts), [SavedAnalyses.tsx](../frontend/src/components/SavedAnalyses.tsx), [GameBoard.tsx](../frontend/src/components/GameBoard.tsx); backend in [routers/analyses.py](../backend/app/routers/analyses.py) and [analysis_service.py](../backend/app/services/analysis_service.py).

- Signed in, **what is worked out on a game is saved** with it: each move's Stockfish analysis, the stats (both sides' in a study) and the coach's texts (the report, "Evaluate move", "Why this move?"), per language. Opening the game again shows them without recomputing; nothing is saved with the "Prompt only" provider.
- **Every game analysed is kept**: the user's own (from the history, deleted with it), the **imported PGNs** (recognised again by their headers and moves, so loading the same PGN reopens its analysis) and the **famous games**. The imported and famous ones are listed under "Load PGN" and in the profile's saved games (their own parts), each saying what is saved, to open again or delete.
- **Nothing missing is hidden**: moves without a saved analysis are analysed on opening; a selected move that is not analysed says so and offers "Analyse move"; stats that failed or are older than the moves analysed offer "Try again" / "Update stats"; a missing report is asked for, and a move without an explanation keeps its "Evaluate move" button.
