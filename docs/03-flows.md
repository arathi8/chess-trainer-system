# 03 — Flows

## 3.1 Navigation between screens

```mermaid
stateDiagram-v2
    [*] --> home
    home --> training_plan: Training plan (signed in)
    training_plan --> home: Home
    training_plan --> color_selection: assessment / coached game / free game
    training_plan --> repertoire: train a recommended opening
    training_plan --> game_review: analyse an own or a famous game
    home --> color_selection: Free game / Coached game
    home --> pgn_loader: Analyse a game
    pgn_loader --> home: Back
    pgn_loader --> color_selection: valid PGN
    color_selection --> home: Cancel
    color_selection --> game_training: colour chosen (no PGN)
    color_selection --> game_review: colour chosen (with PGN)
    game_training --> color_selection: New game
    game_review --> color_selection: New game
    game_training --> home: logo
    game_review --> home: logo
    home --> repertoire_picker: Repertoire
    repertoire_picker --> home: close
    repertoire_picker --> repertoire: Start training (opening + colour)
    repertoire --> repertoire_picker: Change opening
    repertoire --> home: logo
    home --> profile: user's name (signed in)
    profile --> home: Back / Sign out
    profile --> color_selection: open a game from the history
    profile --> repertoire: train an opening from the repertoire

    state "game (mode=training)" as game_training
    state "game (mode=review)" as game_review
```

"Sign in" opens the `AuthModal` over the home screen; signed in, the friends bar shows on every screen, and so does the header's "Training plan". Every tool's report ends with the plan's next step, whose button opens the next tool (any arrow out of `training_plan` above, from any screen). A screen opened from the plan (`fromPath`) shows "Back to the plan" and its back action returns there instead of home. The game modes are `training` (free and assessment games), `coached` and `review`.

## 3.2 Life cycle of a training game

```mermaid
stateDiagram-v2
    [*] --> InProgress
    state InProgress {
        [*] --> UsersTurn
        UsersTurn --> EngineThinking: valid onDrop<br/>(+ background analysis of the move)
        EngineThinking --> UsersTurn: /engine/move<br/>(+ background analysis of the engine's move)
    }
    InProgress --> Finished: isGameOver() or End game
    state Finished {
        [*] --> WaitingForAnalyses: Promise.allSettled(pending)
        WaitingForAnalyses --> RetryingFailures: user's moves without analysis
        RetryingFailures --> ComputingStatistics: /report/stats
        RetryingFailures --> RetryingOpponent: in parallel, failures only
        ComputingStatistics --> StatisticsOnScreen
        StatisticsOnScreen --> GeneratingNarrative: /coach/report
        GeneratingNarrative --> ReportComplete
        GeneratingNarrative --> NarrativeError: LLM failed / no key
        NarrativeError --> GeneratingNarrative: Generate again
    }
```

When it ends, signed in, the game is saved to the profile's history (`saveFinishedGame`). Once finished, it accepts navigation, variations and requests to explain a move (section 3.6) at any time.

## 3.3 New game: a user's move

Two independent requests go out on each user move: the engine's reply (it blocks the turn) and the classification (in the background, not shown until the end). When the engine's move arrives, it is classified in the background too. All of this lives in the `useEngineGame` hook, which the repertoire's play-out uses as well (there, only the user's moves are classified): the pending analyses are kept in a set, and the end of the game waits for them (`waitForAnalyses`).

```mermaid
sequenceDiagram
    autonumber
    actor U as Player
    participant GB as GameBoard
    participant API as FastAPI
    participant ES as engine_service
    participant SF as Stockfish

    U->>GB: drags or clicks (onDrop)
    GB->>GB: chess.js validates and plays the move
    GB->>GB: useEngineGame.playUserMove (move in the tree)

    par Engine's reply
        GB->>API: POST /engine/move {fen after, training:true}
        API->>ES: get_engine_move
        ES->>SF: analyse(MultiPV=3, depth=20)
        SF-->>ES: 3 candidates
        alt move ≤ 12 and best move > 70% Win%
            ES->>ES: choose_lenient_move (grace)
        else
            ES->>ES: choose_varied_move (draw among near-equals)
        end
        ES-->>API: (uci, grace_applied)
        API-->>GB: {engine_move, grace_applied}
        GB->>GB: plays the move; if grace, keeps the ply in lenient_plies
        GB-->>U: board updated
        GB-)API: POST /engine/analysis (engine's move, background)
    and Background classification
        GB->>API: POST /engine/analysis {fen before, move}
        API->>ES: get_move_analysis
        ES->>SF: analyse(position before)
        ES->>SF: analyse(position after)
        ES->>ES: cp → Win% → delta → classification
        API-->>GB: MoveAnalysis
        GB->>GB: setAnalysis on the tree node (classification hidden)
    end
```

## 3.4 End of the game and report

```mermaid
sequenceDiagram
    autonumber
    participant GB as GameBoard
    participant API as FastAPI
    participant RS as report_service
    participant OS as openings_service
    participant LS as llm_service
    participant LLM as LLM provider

    GB->>GB: finishGame(termination)
    GB->>GB: waits for the pending analyses (waitForAnalyses)
    GB->>API: analyseMoves(user) — re-analyses only the failed ones
    GB-)API: analyseMoves(opponent) — same, in the background (2 workers)

    Note over GB,OS: Step 1 — statistics (fast, no LLM)
    GB->>API: POST /report/stats {user's moves, pgn, total_user_moves}
    API->>RS: compute_game_stats(moves)
    RS->>RS: accuracy, phases, error_tags, key moments
    API->>OS: identify_opening(pgn, colour)
    OS->>OS: load_openings() (already preloaded at startup)
    API-->>GB: {stats}
    GB-->>GB: GameReport shows statistics and badges
    GB->>GB: keeps the ReportContext (stats, result, pgn, lenient_plies...)

    Note over GB,LLM: Step 2 — the coach's narrative
    GB->>API: POST /coach/report {stats, result, termination, pgn, lenient_plies, imported, LLM}
    API->>LS: generate_game_report(stats, ...)
    LS->>LS: generate_report_prompt(stats) (prompts.py)
    alt provider = "prompt"
        LS-->>API: formatted prompt
    else LLM provider
        LS->>LLM: chat.completions(system + prompt)
        LLM-->>LS: Markdown
    end
    alt success
        API-->>GB: {text}
    else no key / incomplete stats
        API-->>GB: HTTP 400 {code, detail}
    else provider error
        API-->>GB: HTTP 502 {code, detail}
    end
    GB-->>GB: the coach panel shows the text, or the error with Configure LLM / Generate again
```

"Generate again" resends only step 2 from the kept `ReportContext`; the statistics are not computed again.

## 3.5 Load PGN

```mermaid
sequenceDiagram
    autonumber
    actor U as Player
    participant LP as LoadPGNPage
    participant App
    participant CS as ColorSelector
    participant GB as GameBoard (review)
    participant API as FastAPI

    U->>LP: pastes text or uploads a file
    LP->>LP: chess.js loadPgn (validation)
    LP->>App: onPGNLoaded(pgn)
    App->>App: loads the PGN into a Chess<br/>recognisedSide(headers, username)
    alt the headers tell the user's side
        App->>GB: mode=review, userColor = that side
    else they do not
        App->>CS: "Which pieces did you play?" (with the players' names)
        alt picks a side
            CS->>App: onSelectColor
            App->>GB: mode=review, userColor = that side
        else "I did not play this game"
            CS->>App: onStudy
            App->>GB: mode=review, study, userColor = the winner's side
        end
    end
    Note over GB: opens on the starting position
    loop moves of userColor (in a study: all the moves; queue, 2 workers)
        GB->>API: POST /engine/analysis
        API-->>GB: MoveAnalysis
        GB-->>U: "Analysing your moves: X of Y" (in a study: the player's)
    end
    GB-)API: the other side's moves in the background
    GB->>API: POST /report/stats {moves of userColor, pgn} (in a study: also the other side's)
    API-->>GB: {stats}
    GB->>API: POST /coach/report {stats, imported:true, result from the header, study?, opponent_stats?}
    API-->>GB: {text}
```

## 3.5b Opening a game again (saved analysis)

Signed in, every analysed game has a record in `game_analyses` (F21). A finished training game gets it as soon as it is saved to the history; an imported, famous or history game, when it is opened.

```mermaid
sequenceDiagram
    autonumber
    actor U as Player
    participant GB as GameBoard (review)
    participant GA as useGameArchive
    participant API as FastAPI

    U->>GB: opens a game (history, PGN, famous, saved analyses)
    GB->>GA: open({source, ref | pgn, user_color, study})
    GA->>API: POST /users/me/analyses
    API-->>GA: moves, stats, opponent_stats, report_context, texts
    GB->>GB: nodeAtPath for each saved move (setAnalysis)<br/>useCoachTexts.seed(texts)
    loop moves without a saved analysis only
        GB->>API: POST /engine/analysis
    end
    alt no report-relevant move was newly analysed and stats are saved
        GB-->>U: the saved stats and report
    else
        GB->>API: POST /report/stats, then /coach/report
    end
    GB-)GA: saveEngine (debounced) / saveText on each new coach text
    GA-)API: PUT /users/me/analyses/{id}/engine, PUT …/texts
```

## 3.6 Explaining a move

```mermaid
sequenceDiagram
    autonumber
    actor U as Player
    participant GB as GameBoard
    participant API as FastAPI
    participant LS as llm_service
    participant LLM as LLM provider

    U->>GB: clicks a move or navigates to it
    GB->>GB: highlights the squares; coach panel above the report
    U->>GB: "Evaluate selected move"
    GB->>GB: move_analysis = the analysis kept in the node<br/>mover = user | opponent
    GB->>API: POST /coach/move {move_analysis, mover, study?, LLM}
    API->>LS: generate_move_evaluation
    LS->>LS: generate_prompt, prompts.py (instruction depends on the mover, or names the player in a study)
    LS->>LLM: chat.completions
    LLM-->>LS: explanation
    API-->>GB: {text}
    GB-->>U: Markdown in the panel, with the cited moves as links
```

## 3.7 Repertoire drill: a user's move

Everything runs in the browser over the tree loaded once (`GET /api/repertoire/tree`); the backend is only called to evaluate a move outside theory.

```mermaid
sequenceDiagram
    autonumber
    actor U as Player
    participant RT as RepertoireTrainer
    participant D as drill.ts
    participant API as FastAPI

    RT->>D: pickOpponentMove(node, completed lines)
    D-->>RT: theory reply (weighted, new lines first)
    U->>RT: drags or clicks a piece (current position only)
    RT->>D: classifyUserMove(node, uci)
    alt theory move
        D-->>RT: theory + child node
        RT->>RT: moves on; at the end of a line → line-complete (saved in the profile when signed in)
    else outside theory
        D-->>RT: off-book
        RT-->>U: "Leave theory?" dialog + theory moves
        RT-)API: POST /engine/analysis (evaluation of the move)
        API-->>RT: classification and evaluations
        alt No
            U->>RT: stay in theory
            RT->>RT: undoes it, records the mistake, hint (piece) → arrow (move)
        else Yes
            U->>RT: leave theory
            RT->>RT: keeps the move, records the deviation → playout
        end
    end
```

After theory (Yes in the dialog, or "Play from here" at the end of a line), the game goes on against Stockfish, with the same `useEngineGame` as training:

```mermaid
sequenceDiagram
    autonumber
    actor U as Player
    participant RT as RepertoireTrainer
    participant API as FastAPI

    opt engine's turn
        RT->>API: POST /engine/move {fen, training:true}
        API-->>RT: Stockfish's move
    end
    loop until the game ends or "End game"
        U->>RT: move
        RT-)API: POST /engine/analysis (background)
        RT->>API: POST /engine/move
        API-->>RT: reply
    end
    RT->>RT: waits for the pending analyses
    RT->>API: POST /report/stats {the user's moves outside theory, pgn}
    API-->>RT: accuracy + counts
    opt signed in and something played out of theory
        RT->>API: POST /users/me/games (PGN with Opening and ECO)
    end
```

"Why this move?" (the theory move shown on the board) and the opening's presentation follow the same anchored pattern:

```mermaid
sequenceDiagram
    autonumber
    actor U as Player
    participant RT as RepertoireTrainer
    participant API as FastAPI
    participant RS as repertoire_service
    participant LS as llm_service

    U->>RT: a theory move on the board → "Why this move?"
    Note over RT,API: Stockfish decides: the engine first
    RT->>API: POST /engine/analysis {fen before, move}
    API-->>RT: MoveAnalysis (or an error → goes on without it)
    Note over RT,LS: The LLM explains: the coach with the analysis ready
    RT->>API: POST /coach/theory-move {name, color, moves (UCIs), move_analysis, LLM}
    API->>RS: theory_move_context(name, moves)
    RS-->>API: alternatives, theory replies, variation
    API->>LS: generate_theory_move_explanation (prompt in the request's language)
    LS-->>API: explanation (or the prompt, in prompt-only mode)
    API-->>RT: {text}
    RT-->>U: Markdown in the panel (kept per language), cited moves as links
```

The opening's presentation takes the same path: `POST /engine/position` on the final position of the reference line, then `POST /coach/opening-intro`.

## 3.7b Coached game: a comment after the opponent's move

```mermaid
sequenceDiagram
    autonumber
    actor U as Player
    participant GB as GameBoard (coached)
    participant API as FastAPI
    participant PS as position_service
    participant LS as llm_service
    participant LLM as LLM provider

    U->>GB: plays a move
    GB->>API: POST /engine/move
    API-->>GB: the engine's move (onEngineMove)
    alt comment every move
        GB->>API: POST /engine/position {fen}
        API-->>GB: PositionAnalysis
        GB->>API: POST /coach/position {fen, color, last_move, position_analysis}
        API->>PS: strategic_features(fen, color)
        API->>LS: generate_position_comment (facts + evaluation only, no best move)
        LS->>LLM: chat.completions
        LLM-->>LS: comment
        LS->>PS: move_mentions(comment, fen)
        alt names a move of the user
            LS->>LLM: asked again, without moves
            LS->>PS: still? the sentences that name moves are removed
        end
        API-->>GB: {text}
        GB-->>U: comment in the panel (kept for that move)
    else when the player asks
        U->>GB: "Comment on this position"
        GB->>API: same requests
    end
```

## 3.7c Training plan: from the assessment to the next step

```mermaid
sequenceDiagram
    autonumber
    actor U as Player
    participant App as App
    participant GB as GameBoard (training, assessment)
    participant NS as NextStepCard
    participant API as FastAPI
    participant LP as learning_path_service

    U->>App: logs in
    App->>API: GET /users/me/learning-path
    API-->>App: assessments = 0
    App-->>U: AssessmentInvite (optional rating from Lichess, Chess.com, FIDE → PUT /users/me/rating)
    U->>App: "Take the test now" → colour
    App->>GB: purpose = assessment
    Note over GB: an ordinary training game, feedback hidden
    GB->>API: POST /users/me/games (Event "Chess Trainer: assessment")
    GB->>API: POST /report/stats
    API-->>GB: stats
    GB->>API: POST /users/me/assessments {stats, color}
    API-->>GB: performance, rating before and after
    GB->>NS: refreshKey (the game is recorded)
    NS->>API: GET /users/me/learning-path
    API->>LP: stages since the last assessment, recommendations, next
    API-->>NS: e.g. repertoire 0/4, train the Caro-Kann (black)
    U->>NS: clicks the next step
    NS->>App: runPathAction → RepertoireTrainer with the opening and colour (fromPath)
```

The same card closes every tool: a line completed in the repertoire (saved, then the card refreshes), a coached game saved to the history, a review recorded with `POST /users/me/reviews` once its stats are in. Nothing about the path is stored but what happened (lines, games, assessments, reviews, skips): each `GET /learning-path` works the stages out again, so using a tool directly counts as much as following the plan.

## 3.8 Choosing the engine's move

```mermaid
flowchart TD
    A["POST /engine/move"] --> B{"training?"}
    B -- no --> P["engine.play depth 20<br/>(strongest move)"]
    B -- yes --> C["analyse MultiPV=3, depth 20"]
    C --> D{"move ≤ 12?"}
    D -- no --> V
    D -- yes --> E{"best move's Win% > 70?"}
    E -- no --> V
    E -- yes --> F["candidates with Win% ≥ 50"]
    F --> G{"any ≤ 70?"}
    G -- yes --> H["plays the strongest ≤ 70<br/>grace_applied = true"]
    G -- no --> I["plays the weakest sound one<br/>grace_applied = true"]
    V{"is the best a mate for the engine?"} -- yes --> M["plays the mate"]
    V -- no --> W["draws among the candidates within<br/>3.0 p.p. (move ≤ 10) or 1.5 p.p. of the best"]
```

> Detail: if the lenient move chosen is the best one anyway, `grace_applied` stays `false` and the flow goes on to the variety.

## 3.9 Which LLM settings the coach uses

```mermaid
sequenceDiagram
    autonumber
    participant App
    participant H as useCoachSettings
    participant Tela as GameBoard / RepertoireTrainer
    participant API as FastAPI
    participant LS as llm_settings_service

    App->>API: login (token in localStorage)
    H->>API: GET /users/me/llm-settings
    API-->>H: {provider, model, base_url, has_api_key} (never the key)
    H-->>Tela: coach.source = session (tab) | profile | null
    Tela->>API: POST /coach/... {data, + the tab's LLM if any} + Bearer
    API->>LS: resolve_llm_settings(request, user)
    alt the request brings LLM settings
        LS-->>API: the request's (the tab wins)
    else nothing in the request and a signed-in user with saved settings
        LS-->>API: the saved ones (key decrypted on the server only)
    else nothing
        LS-->>API: default provider without a key → 400
    end
```

## 3.10 Language

```mermaid
sequenceDiagram
    autonumber
    actor U as Player
    participant L as useLanguage / i18n
    participant C as api/client
    participant API as FastAPI

    U->>L: PT | EN
    L->>L: i18n.changeLanguage (the interface changes at once; localStorage)
    opt signed in
        L->>API: PATCH /users/me {language}
    end
    Note over C,API: on every following request
    C->>API: Accept-Language: en
    API->>API: request_language → answer_language("en")
    API-->>C: the coach's text in English
    API-->>C: error {code, params, detail}
    C-->>U: message translated from the code (errors.<code>)
```

On sign-in (or when the login is restored), the language saved in the profile, if any, is applied. The backend never reads the language from the database to answer: it always comes from the request.

**Coach texts already on screen** (`402e676`): each text (report, move explanation, opening presentation, "why this move?") is kept per language in `useCoachTexts`. When the language changes, only the visible panels ask for a translation, once; the others, when they are opened. Going back to a language already requested does not call the LLM. While translating, the old text stays with "Translating..."; if it fails, it stays and "Try again" shows. It is a translation, not a new answer: the content is the same the user already read.

```mermaid
sequenceDiagram
    autonumber
    actor U as Player
    participant T as useCoachTexts
    participant V as CoachTextView (panel on screen)
    participant API as FastAPI
    participant LLM as LLM provider

    Note over T: each text kept per language: {pt, en}
    U->>V: switches PT → EN
    V->>T: view(key): no text in EN
    alt the EN text was requested before
        T-->>V: shows the kept one, no request
    else it does not exist yet
        V->>T: translate(key)
        T->>API: POST /coach/translate {text in PT} (Accept-Language: en)
        API->>LLM: translation prompt (Markdown and PGN moves intact)
        LLM-->>API: text in EN
        API-->>T: {text}
        T-->>V: keeps it in EN and shows it
    end
```
