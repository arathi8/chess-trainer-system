# 07 — "Learn repertoire" mode

The approved plan, status and implementation decisions of the feature, developed on the `feat/learn-repertoire` branch and merged into `develop` in PR #6 (`e2eb309`). Later changes are under "After the merge". The browser flows were checked with automated end-to-end runs during the integration; a full manual pass by the team is still worth doing (script in "Final verification").

> The commit hashes of the phases below are those of the original branch, before the rebase onto `develop`; on `develop`, the same commits have other hashes (e.g. `3d79911` became `372a97c`).

## Status

| Phase | Scope | Status | Commit |
|---|---|---|---|
| 1 | Backend: catalog and theory tree | ✅ done | `a719b4c` |
| 2 | Frontend: home screen button, repertoire choice, typed API client | ✅ done | `49cd306` |
| 3 | Drill in the frontend (includes confirmation before leaving theory) | ✅ done | `c86cf8e` |
| 4 | LLM: the opening's presentation and "why this move?" | ✅ done | `0eedac7` |
| 5 | Game against Stockfish from the position (playout) | ✅ done (brought forward) | `7bcd979` |
| 6 | Final documentation | ✅ done | the docs commit after `0eedac7` |

## Goal and product decisions

- **Repertoire source:** the Lichess catalog (`backend/app/resources/openings.tsv`). An own repertoire through PGN is left for later.
- **Mechanics:** a drill of lines (the system plays the theory replies, the player finds the repertoire's moves) and, at the end of the line, a game against Stockfish from the position.
- **Leaving theory:** when the player makes a move outside theory, the system **asks first** whether they want to leave theory. Yes → the move is kept and the game against Stockfish starts from there. No → the move is undone and the system guides them back to theory (a hint highlighting the piece; then an arrow with the main move).
- **Progress:** no persistence in the MVP; the state lasts for the session only. *Later:* saved in the profile when signed in (`d353fba`).
- **LLM:** presents the opening before the training and explains any move of the line ("why this move?"). New prompts in **Portuguese** (in English since the i18n phase, asking for the answer in the request's language).
- **Invariants kept:** theory defines the right move, Stockfish gives the numbers, the LLM only explains; self-contained requests.

## Architecture

The backend delivers the whole theory tree in one request; the drill runs 100% in the frontend (validating a move, picking the opponent's reply, detecting the end of a line). The backend is only called again for the LLM, Stockfish's evaluation and the game phase.

```mermaid
stateDiagram-v2
    [*] --> picker: Learn repertoire
    picker --> intro: opening + colour
    intro --> drill: start (LLM presentation optional)
    drill --> drill: theory move / opponent replies
    drill --> confirmation: move outside theory
    confirmation --> drill: No (undo + hint/arrow)
    confirmation --> playout: Yes (keep the move)
    drill --> line_complete: end of the line
    line_complete --> drill: next line / repeat
    line_complete --> playout: play from here
    playout --> summary: end / stop
    summary --> [*]
```

## Phases

### Phase 1 — Backend: catalog and tree ✅

See [01-features.md F15](01-features.md) and the API table in [02-architecture.md](02-architecture.md). Files: `backend/app/services/repertoire_service.py`, `backend/app/services/openings_service.py` (index with `lines`), routes then in `chess_trainer_system_server.py` (today `app/routers/repertoire.py`), `backend/tests/test_repertoire.py`.

Differences from the original plan: the logic went into a module of its own (`repertoire_service`) instead of inside `openings_service`; the tree is `GET /api/repertoire/tree?name=` without `color` (the colour does not change the tree, and the frontend decides the side).

### Phase 2 — Frontend: entry and choice ✅

- `LandingPage.tsx`: a third button, **Learn repertoire**.
- `App.tsx`: `repertoire-picker` and `repertoire` screens in the `screen` state machine; a `repertoire: RepertoireSelection` state (`opening` + `color`). `RepertoireTrainer` gets `key` = name + colour, so changing the selection restarts the session.
- `RepertoirePicker.tsx`: search by name or ECO, accent-insensitive (`Grunfeld` finds `Grünfeld`). Families expand into variations; while searching, the matching variations show already open. It shows a preview board at the end of the reference line, oriented by the colour, and the colour choice with the suggestion marked. `.repertoire-*` styles in `index.css`, with a one-column layout below 780 px.
- `frontend/src/repertoire/api.ts`: typed client (`fetchRepertoireCatalog`, `fetchRepertoireTree`) with types mirroring the backend's DTOs; passes on the `detail` of HTTP errors.
- `RepertoireTrainer.tsx`: **for now it only loads the tree** and shows the starting board and a summary (lines and moves). Phase 3 builds the drill on this screen.

Difference from the original plan: the API client went into `frontend/src/repertoire/api.ts` (the feature's folder, next to the future `drill.ts`), not `frontend/src/api/repertoire.ts`, so as not to create an `api/` folder next to the `api.ts` file. (It moved to `frontend/src/api/repertoire.ts` later, with the single API client.)

### Phase 3 — Drill ✅

**How it was implemented** (commit `c86cf8e`):

- [drill.ts](../frontend/src/repertoire/drill.ts), with pure functions only:
  - `classifyUserMove`, `expectedMoves`, `isUserTurn`, `sideToMove`, `isLineEnd`;
  - `pickOpponentMove(node, key, completed, forcedUci, rng)`: a draw weighted by popularity, only among children with lines not yet completed in the session (coverage), or the forced move when repeating a line;
  - `hintMove`: the most popular move among those leading to lines not seen;
  - `leafKeys`, `isExhausted`, `deepestOpening`, `pathKey` (a node is identified by the UCIs from the root).
- [RepertoireTrainer.tsx](../frontend/src/components/RepertoireTrainer.tsx), phases `drill → line-complete → playout → summary`, a 3-column layout reusing `GameBoard`'s classes. The `intro` phase was left for Phase 4, with the LLM's presentation.
  - **Drill**: the opponent replies after 450 ms. The panel says how many theory moves there are in the position. "Show hint" and "Show the move" give the same help as a mistake, and count as not right the first time.
  - **Outside theory**: the move stays on the board and a dialog shows the theory moves and Stockfish's evaluation (`/api/engine-analysis`, loaded in parallel; late answers are dropped by id). **No** undoes the move, records the mistake and shows the hint (1st time: the piece highlighted; then: an arrow). **Yes** keeps the move, records the deviation and goes to `playout`.
  - **End of a line**: next line, repeat (the opponent plays the same moves again) or play from there.
  - **Summary**: rate right the first time, lines completed and distinct, up to 5 positions with the most mistakes/hints (with the theory moves) and the point where theory was left.
  - `playout` came out of this commit as a placeholder (only a message, with the board locked). In manual tests it felt like a dead end, so Phase 5 was brought forward (see below).
- `cloneGame`, `plyFromFen`, `moveToUci` (later replaced by `moveUci`) and `moveNumberLabel` moved to [chess/utils.ts](../frontend/src/chess/utils.ts); `GameBoard` started importing them.
- `repertoire/api.ts` got `fetchMoveAnalysis` and the `PositionAnalysis` and `MoveAnalysis` types.

**Counting "lines":** the catalog counts the dataset's lines (Najdorf = 33), but the drill counts the tree's **line ends** (Najdorf = 23), because lines that are a prefix of others are not an end. The drill's panel uses the line ends.

**Verification:** without a test framework in the frontend, the logic of `drill.ts` was exercised with a Node script (`--experimental-strip-types`) over the real trees. Always following the hint, each session covers a new line: Najdorf 23/23 in 23 sessions, Ruy Lopez 154/154 in 154. It also confirmed the forced move when repeating and the detection of a move outside theory. Adding Vitest to the frontend is a natural next step.

**The phase's original plan:**

- **Do not** add a third mode to `GameBoard.tsx` (debt C1).
- `frontend/src/repertoire/drill.ts` (new, pure functions): `expectedMoves(node)` (any theory child is right; the most popular is the main line), `classifyUserMove(node, uci) → 'theory' | 'off-book'`, `pickOpponentMove(node, visited, rng)` (a draw weighted by popularity, preferring branches not seen), `isLineEnd(node)`, `nextUnvisitedLine(tree, visited)`.
- `RepertoireTrainer.tsx`: states `intro → drill → line-complete → playout → summary`; a confirmation dialog before leaving theory (reusing `Modal`); a hint with `squareStyles` and then an arrow with `react-chessboard`'s `arrows`; optionally, the dialog shows Stockfish's evaluation of the move played vs. the theory one (`/api/engine-analysis`); a panel with the current variation's name and the list of moves; a deterministic summary (lines completed, right the first time, moves with the most mistakes, where theory was left).
- Move `cloneGame` and `plyFromFen` from `GameBoard.tsx` to `frontend/src/chess/utils.ts`.

### Phase 4 — LLM ✅

**How it was implemented** (commit `0eedac7`):

- **Backend:**
  - `repertoire_service.opening_overview(name)`: reference line, final FEN and the 5 sub-openings with the most lines, one level down (family → variations; variation → subvariations), each with its shortest line.
  - `repertoire_service.theory_move_context(name, ucis)`: the position before the move, the move, the theory alternatives, the theory replies after it, the variation at that point and who played it. Raises `NotInTheoryError` if the sequence leaves the tree.
  - `engine_service.get_position_analysis(fen)`: evaluation of a single position, in the same format as the halves of `get_move_analysis`.
  - `llm_service.generate_opening_intro` / `generate_theory_move_explanation`, with the prompts `generate_opening_intro_prompt` / `generate_theory_move_prompt`. They were **in Portuguese**, with a coach persona in the prompt itself (`REPERTOIRE_COACH`, in English since the i18n phase), a ban on making up moves outside the data and a length limit (300 / 150 words). The shared system prompt was not changed.
  - Routes `POST /api/repertoire/intro` and `POST /api/repertoire/explain-move`. If Stockfish fails, the prompt goes on without the evaluation and tells the LLM not to quote numbers.
- **Frontend** ([RepertoireTrainer.tsx](../frontend/src/components/RepertoireTrainer.tsx)):
  - A new first phase, `intro`: the board shows the reference line's position. The presentation is requested automatically if an LLM is configured; otherwise "Configure LLM" shows. It can be skipped. During the drill, the presentation sits in a collapsible block.
  - Any theory move in the move list (those of the current path, also during the game outside theory) can be selected. The **Why this move?** panel asks for the explanation, cached per sequence of moves in the session.
  - A "Configure LLM" button in the top bar, using the same `LLMSettings` as the rest of the app.
  - The automatic request happens when the tree loads and when the settings are saved, not in an effect, to follow the `react-hooks/set-state-in-effect` rule. An `active` flag stops `StrictMode` from requesting twice.
- **Tests:** `test_repertoire.py` replaces Stockfish with fixed analyses (`monkeypatch` on `chess_trainer_system_server`, today `app.main`) and checks the prompts (Portuguese, ECO, line, evaluation, "student" × "opponent") and the errors (400 without a key, 404 unknown opening, 400 move outside theory). Backend total: 33 tests.

**The phase's original plan:**

- `POST /api/repertoire/intro` → `generate_opening_intro` in `llm_service.py`. Data: ECO, name, the student's colour, reference line, the tree's 3–5 most popular variations, Stockfish's evaluation of the line's final position. It asks for ideas, plans, pawn structure, traps.
- `POST /api/repertoire/explain-move` → `generate_theory_move_explanation`. Data: the line up to the move, the move, the theory alternatives at that point, the variation's name and `get_move_analysis(fen, move)` formatted with `format_analysis_block`.
- The `generate_move_evaluation` → `complete_prompt` pattern (BYOK + prompt only); errors 400/502/500. Tests with `provider: "prompt"`.

### Phase 5 — Playout ✅ (brought forward, before Phase 4)

**Why:** in the manual test of Phase 3, at the end of theory (by choice or because the line ended) the user could not keep playing, and what to do was unclear. A real game solves that, while the LLM blocks nothing.

**How it was implemented** (commit `7bcd979`, in [RepertoireTrainer.tsx](../frontend/src/components/RepertoireTrainer.tsx)):

- `enterPlayout(game, theoryPlies)` is called from two places: the **Yes** of the leaving-theory dialog and the **Play from here against Stockfish** button. If it is the engine's turn, it plays first.
- Replies through `fetchEngineMove` (`/api/engine-move`, `training: true`: variety, and leniency up to move 12).
- The user's moves after theory are classified in the background (`fetchMoveAnalysis`). The move that left theory reuses the evaluation already shown in the dialog, if it arrived.
- End: checkmate, draw, or the **End game** button. The pending analyses are awaited and `fetchGameStats` (`/api/game-stats`) returns the accuracy and the counts per classification **of the moves outside theory only**.
- In the move list, those after theory are gold. The session summary includes the result and the accuracy.
- At the end of a line, the options (play, next line, repeat) show **below the board**, not only in the side panel, to make clear how to go on. Only the buttons, as wide as the centre rather than the board (`fe57a53`): with the board's width they stacked on a narrow board and the taller card made `useFitSquare` shrink the board further.
- Concurrency: `playoutRunRef` (the game's id) drops replies and analyses of an abandoned game; `finishedRunRef` stops an engine reply arriving after "End game" from touching the board. (Both now live in `useEngineGame`, `b7cc78f`.)

**Verified:** lint, `tsc` and build; end-to-end calls against the real backend (Stockfish's reply from a Najdorf position, analysis of the move outside theory, `/game-stats` with accuracy, opening and deviation). The manual browser test was still missing then.

**The phase's original plan:**

- Entry from the end of a line or from confirming leaving theory.
- Alternates the user with `POST /api/engine-move` (`training: true`); classifies the user's moves in the background with `/api/engine-analysis` (*fire-and-track*, as in `GameBoard`). On ending: result and average accuracy. Integration with `/api/game-stats` left for later.

### Improvement — Progress per variation ✅ (commit `beca22e`)

**Why:** training the Najdorf, the drill explored the subvariations but only showed "X of N lines"; there was no way to know which ones had been completed.

**How it turned out:**

- **"Progress" panel** on the right (every phase after the presentation), collapsed by default since `3d79911`: an overall bar and percentage, and the lines **grouped one level below the opening trained**. For a family, the groups are the variations (Sicilian → Najdorf, Dragon…); for a variation, the subvariations (Najdorf → English Attack, Opocensky…).
- Each group shows completed/total and a percentage. Each line shows ✓/○, the most specific name (e.g. "Anti-English" within "English Attack") and the moves from where it departs from the reference line (e.g. `6. Be3 e5 7. Nb3 Be6 8. f3`).
- **Clicking a line trains that line:** the opponent plays it and the hint points along it. The drill's panel shows "Training the line …".
- Groups start open when there are few (up to 20, as in a variation) and collapsed when there are many (a whole family: the Sicilian has 78 groups and 259 lines).
- The panel's header shows the percentage too.
- Pure logic in `drill.ts`: `listLines`, `groupLines`, `subOpeningName` (the same criterion as `sub_opening_name` in the backend). `formatMoves` went to `chess/utils.ts`.

**A note on the data:** in the Najdorf, the Lichess dataset has 23 line ends in 17 groups, almost all with 1 line; only "English Attack" (5) and "Opocensky" (3) have several. It is the dataset's granularity, not a grouping problem.

### Fixes from the first manual test ✅ (commit `3d79911`)

Feedback from a quick browser test (2026-11-12):

| Problem reported | Cause | Fix |
|---|---|---|
| "The line progress was confusing" | The panel opened with the full list of groups and lines | It starts **collapsed**: only the bar and the percentage, with "show details ▾" to expand |
| "I could not leave the training and go play against Stockfish; it just stops" | (1) In the middle of the drill, the only way to Stockfish was a move outside theory or reaching the end of the line. (2) "End training" led to a summary whose actions only restarted the drill or changed the opening | (1) A **"Play against Stockfish from here"** button in the drill's panel. (2) The button became **"Session summary"**, and the summary offers to **go back to where you were** (the drill's position or the game in progress) and to **play the current position against Stockfish**, besides starting a new line or changing the opening |

A technical cause was also ruled out: `chess.js` 1.4.0 plays Stockfish's move normally with `promotion: 'q'` on a move that is not a promotion, which is how the playout applies the replies.

### Phase 6 — Documentation ✅

Documents synced with `0eedac7`; the feature left "in development" and `CLAUDE.md` started citing the three modes.

## After the merge

| Commit | Change |
|---|---|
| `ab665b6` | Moves the coach cites in PGN become links: a click shows the position on the board without touching the drill (a notice below the board with "Back to training"). The repertoire prompts started asking for numbered PGN notation, and the theory alternatives and replies go into the prompt numbered |
| `4694e18` | Routes standardised: `/api/repertoire/intro` and `/explain-move` became `/api/coach/opening-intro` and `/api/coach/theory-move`, which **no longer call Stockfish**: the frontend first asks for `/api/engine/position` (presentation) or `/api/engine/analysis` (move) and sends the result. Every coach answer is `{text}`. The rest of the mode uses `/api/engine/move`, `/api/engine/analysis` and `/api/report/stats` |
| `b60ea63` | `repertoire/api.ts` was split into the single client `frontend/src/api/` (`repertoire.ts`, `engine.ts`, `coach.ts`, `report.ts`) |
| `201052c` | The opening's presentation is also requested automatically for users who only have the LLM settings saved in the profile (`useCoachSettings`) |
| `402e676` | The presentation and "why this move?" kept per language (`useCoachTexts`) and translated when the language changes; the "why this move?" panel is `MoveCoachPanel`, the same as the move explanation's |
| `adc9f50` | The play-out's and the session summary's accuracy and counts with the report's blocks (`StatsSummary`) |
| `b7cc78f` | The play-out uses `useEngineGame`, the same game against Stockfish as training (only the user's moves are classified). It records `grace_applied` too, with no visible effect, since the repertoire has no LLM report |
| `d3242e7` | Shared board, move list and navigation (see below) |
| `ae8f7f4` | In the drill, a cited line opened from the current position leaves the list when the user goes back to it, so it does not show the answer |
| `eb6ea2a` | Signed in, the play-out goes to the history (the whole game, with `Event`, `Opening`, `ECO`, and `*` if it was ended before it was over), as long as something was played out of theory |
| `e30e080`, `d353fba` | Progress saved in the profile: when the opening opens, the lines already completed (`/users/me/repertoire-progress/lines`) go into `completed`, which feeds the progress panel and the coverage of the opponent's replies; each completed line is sent at once. Lines = the tree's line ends (`line_keys`), the same ones the drill counts |
| `b0f4bdd` | A "Repertoire" section in the profile (openings trained, X of Y lines, last training) with a button that opens the training |
| `a9905f0`, `7041105` | The reference line is loaded once (`gameFromPgn`); the catalog and the trees are built once on the server and cached |

**Board and navigation (`d3242e7`):**

- The board is `ChessBoardView` (click to move, the last move highlighted, a size that fits), and the list is `MoveList` with `BoardControls` and the keyboard.
- The board's trees: during the presentation, the reference line; in the drill, the line played (`BoardLine {tree, tip}` in the component); in the play-out, `useEngineGame`'s. In each, the tip (`tip`) is the line's current move, and navigation follows it (`useMoveNavigation(tree, tip)`).
- Looking at another position, the board only shows it; a notice below it leads back to the current position. Hint and arrow only show on the current position.
- "Why this move?" explains the board's move if it is in theory (`theoryNodes`). When a link in the answer is clicked, the panel stays on that move while the board shows the cited line.
- Moves outside theory are gold in the list (`MoveList` with `marked`), in the drill and the play-out.
- Links: the cited sequence is looked for in the board's tree (from the explained move) and, if it is not there, in the whole theory (`theoryMoveTree`), bringing along the moves that lead to it. The separate preview (`Preview`) and the search in lists of SAN (`resolvePgnOnLines`) are gone. Before the play-out, the opened line is dropped when the user goes back to the current position (`keepLine`): if it stayed in the list, it would show the next theory moves, the very answer the drill asks for.
- The move outside theory awaiting confirmation shows on the board, but only goes into the tree if the user leaves theory.

## Outside the MVP

- ~~Persistence~~ (done for signed-in users: `repertoire_progress`, `d353fba`) and spaced repetition.
- An own repertoire through PGN with variations (same tree format).
- The LLM explaining a mistake, and a session report by the LLM.
- A per-FEN cache of Stockfish's analyses (debt P2).

## Final verification

1. `cd backend && python -m pytest tests -q`.
2. Swagger: `repertoire/catalog`, `repertoire/tree` (Najdorf), `coach/opening-intro` and `coach/theory-move` with `provider=prompt`.
3. `cd frontend && yarn lint && yarn build`.
4. Manual: the Najdorf as Black (drill, opponent variety, "why this move?", leaving theory with No and with Yes), the Ruy Lopez as White (orientation, who moves first), signed in (progress after a reload, play-out in the history) and a regression of New game and Load PGN.
