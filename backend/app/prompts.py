"""Everything sent to the LLM: the prompts of the coach, written once, in English.

Each prompt is a function that takes data already computed (Stockfish's analysis, the game's statistics,
the theory context) and returns the text; it picks and formats what goes in. Every prompt tells the model
which language to answer in, in the system prompt and at its end (`system_prompt`, `answer_language`): the
request's, from its Accept-Language header. The
services compute the data (report_service, repertoire_service) and call the LLM (llm_service).
"""

from typing import Any, Dict, List, Optional

from app.services.report_service import format_san_line, pgn_move, played_move

# --- shared by every prompt ---

# Language code → its name in the instructions.
LANGUAGES = {"pt": "Brazilian Portuguese", "en": "English"}
DEFAULT_LANGUAGE = "pt"


def language_name(language: str = DEFAULT_LANGUAGE) -> str:
    """The name of `language` in the instructions (the default language when it is not offered)."""
    return LANGUAGES.get(language, LANGUAGES[DEFAULT_LANGUAGE])


def system_prompt(language: str = DEFAULT_LANGUAGE) -> str:
    """The system prompt of every call. It states the answer's language, as models follow the system prompt most
    closely: the prompts are in English, and without it they tend to copy their English titles."""
    return (
        "You are a chess expert assistant. Respond using Markdown formatting. "
        f"Write every answer entirely in {language_name(language)}, headings, section titles and bold labels included."
    )


def answer_language(language: str = DEFAULT_LANGUAGE) -> str:
    """The instruction on the language of the answer, the last line of every prompt (models weigh the end of a
    prompt most)."""
    return (
        f"Language: write your whole answer in {language_name(language)}, including section titles and highlighted "
        "texts. Keep PGN notation with English piece letters, whatever the language of the answer."
    )


# How deep the coach goes, by the player's category (rating_service.category). Without a category (no rating,
# no login), the prompts carry no guidance.
LEVEL_GUIDANCE = {
    "beginner": (
        "The user is a beginner. Use simple words and explain any chess term you use; focus on one or two concrete "
        "ideas (keeping pieces safe, developing them, castling, simple tactics) and keep sentences short."
    ),
    "intermediate": (
        "The user is an intermediate club player. Common chess terms (open file, outpost, weak square, pawn "
        "structure) need no definition; focus on the main plan and the strategic idea behind it."
    ),
    "advanced": (
        "The user is an advanced player. Be precise and go deeper: pawn structures, piece placement, prophylaxis "
        "and long-term plans; skip basic explanations."
    ),
    "expert": (
        "The user is an expert. Be concise and technical: discuss subtle positional factors and the trade-offs "
        "between plans, and never explain basics."
    ),
}
LEVELS = tuple(LEVEL_GUIDANCE)


def level_guidance(level: Optional[str]) -> Optional[str]:
    """How complex the answer should be for the player's category; None without one."""
    return LEVEL_GUIDANCE.get(level) if level else None


def closing_lines(language: str = DEFAULT_LANGUAGE, level: Optional[str] = None) -> str:
    """What closes every coach prompt: the player's level, when known, then the answer's language."""
    guidance = level_guidance(level)
    return (guidance + "\n" if guidance else "") + answer_language(language)


# A game the user studies rather than played (a famous game, another player's game): the prompts of the move and
# the report keep their data and swap their framing, speaking of the players instead of to the user as one of them.
STUDY_SIDES = {"white": "White", "black": "Black"}


def player_name(study: Dict[str, Any], color: str) -> str:
    """A player of a studied game as the prompt names them: 'Kasparov (White)', or 'the White player'."""
    name = " ".join((study.get(color) or "").split())
    return f"{name} ({STUDY_SIDES[color]})" if name else f"the {STUDY_SIDES[color]} player"


def studied_game_line(study: Dict[str, Any]) -> str:
    """What opens the prompts of a studied game: whose game it is, and how to speak of it."""
    return (
        f"The user is studying a game between {player_name(study, 'white')} and {player_name(study, 'black')}; "
        "the user did not play it. Talk to the user as a student learning from this game: refer to the players by "
        'name or colour, never as if the user had played either side (no "you played", "your move").'
    )


# How each section of a structured answer starts: a title the model writes itself, so it is in the answer's
# language (a title given ready-made, in English, gets copied as it is).
SECTION_TITLES = (
    "Start each section with a short bold title written in the language of the answer, followed by a colon "
    '(e.g. "**Title**:"), then its text.'
)

# A move's explanation (generate_prompt, generate_theory_move_prompt) is short, in a few titled sections the
# interface shows as parts that open and close.
SHORT_SECTIONS = "Keep it short: up to 150 words in total, one to three sentences per section."


PGN_NOTATION_RULE = (
    "Move notation: whenever you mention a move or a sequence of moves, write it in PGN notation (SAN with move "
    'numbers), copied from the data, e.g. "14. Nxe5", "14... Nf6" or "14. Nxe5 dxe5 15. Qh5". Always put the move '
    'number before the first move of a sequence, with "..." when it starts with a Black move. Keep a sequence '
    "together, without comments in the middle, and do not put moves in backticks or code blocks."
)


# The error themes of report_service.error_tags, as the prompts describe them.
TAG_DESCRIPTIONS = {
    "hung_piece": "left a piece attacked and undefended",
    "missed_capture": "the best move was a capture that was missed",
    "missed_check": "the best move was a check that was missed",
    "missed_mate": "missed a forced mate",
    "allowed_mate": "allowed the opponent a forced mate",
    "walked_into_tactic": "allowed an opponent capture/check that wins material",
}


# --- a move of a game (/api/coach/move) ---

def format_analysis_block(analysis: Dict[str, Any]) -> str:
    """Formats the analysis summary dictionary into a standardized text block for the LLM."""
    label = analysis.get("label", "POSITION EVALUATION")
    best_move = pgn_move(analysis["fen"], analysis["best_move"]) or analysis["best_move"]
    return (
        f"\n📊 --- {label} ---\n"
        f"[] FEN: {analysis['fen']}\n"
        f"👉 Suggested best move: {best_move}\n"
        f"📈 Position evaluation for White: {analysis['evaluation']}\n"
        f"🔬 Depth reached: {analysis['depth']} plies\n"
        f"♟️ Line: {analysis['line']}\n"
        f"---------------------------\n"
    )


def generate_prompt(
    move_analysis: Dict[str, Any],
    mover: str = "user",
    language: str = DEFAULT_LANGUAGE,
    level: Optional[str] = None,
    study: Optional[Dict[str, Any]] = None,
) -> str:
    """Builds the complete semantic prompt anchoring the LLM to the engine's mathematical evaluation.

    `mover` is "user" when the user played the move, "opponent" when their opponent did. In a studied game
    (`study`: the players' names) the player who moved is named from the position instead.
    """
    by_opponent = mover == "opponent"
    who = "OPPONENT" if by_opponent else "USER"
    mover_label = "opponent" if by_opponent else "user"
    classification_label = "System Classification of the opponent's move" if by_opponent else "System Classification"
    if study:
        color = "white" if move_analysis["before_move_analysis"]["fen"].split()[1] == "w" else "black"
        player = player_name(study, color)
        other = player_name(study, "black" if color == "white" else "white")
        who = STUDY_SIDES[color].upper()
        mover_label = player
        classification_label = f"System Classification of {player}'s move"
    before = {**move_analysis["before_move_analysis"], "label": f"BEFORE {who} MOVE"}
    after = {**move_analysis["after_move_analysis"], "label": f"AFTER {who} MOVE"}
    classification = move_analysis.get("move_classification")
    move_delta = move_analysis.get("move_delta", 0.0)

    if study:
        prompt = (
            studied_game_line(study) + f" Explain the move {player} played, like a chess coach, using Markdown, with "
            "the three sections below, in this order. " + SECTION_TITLES + "\n"
            f"- {player}'s idea: the idea behind the move.\n"
            "- Compared with the best move: how good it was compared with the engine's suggested best move.\n"
            f"- What it meant for {other}: if it was a mistake, how {other} could exploit or punish it; if it was "
            f"strong, which threat or plan it created and how {other} could respond.\n" + SHORT_SECTIONS
        )
    elif by_opponent:
        prompt = (
            "The user wants to understand a move played by their OPPONENT, not by the user. "
            "Explain it like a chess coach talking to the user, using Markdown, with the three sections below, in "
            "this order. " + SECTION_TITLES + "\n"
            "- The opponent's idea: what the opponent was aiming for with the move.\n"
            "- Compared with the best move: how good the move was compared with the engine's suggested best move.\n"
            "- What it means for you: if it was a mistake, how the user could exploit or punish it; if it was "
            "strong, which threat or plan it creates and how the user should respond.\n"
            "Always refer to it as the opponent's move. " + SHORT_SECTIONS
        )
    else:
        prompt = (
            "The user wants to understand the engine evaluation of this position. "
            "Explain it like a chess coach, comparing the suggested best move with the played move, using Markdown, "
            "with the three sections below, in this order. " + SECTION_TITLES + "\n"
            "- The move played: its idea and how good it was.\n"
            "- The best move: what the engine's suggested best move does better, or why the played move was the "
            "best.\n"
            "- What to take away: one practical lesson for similar positions.\n" + SHORT_SECTIONS
        )

    prompt += " " + PGN_NOTATION_RULE

    played = played_move(before["fen"], after["fen"])
    if played:
        prompt += f"\n\n♟️ Move played by {'' if study else 'the '}{mover_label}: {played}\n"

    prompt += "\n" + format_analysis_block(before)
    prompt += "\n" + format_analysis_block(after)

    if classification:
        prompt += (
            f"\n🎯 {classification_label}: {classification}\n"
            f"📉 Delta move: {move_delta}\n"
        )

    return prompt + "\n" + closing_lines(language, level)


# --- the post-game report (/api/coach/report) ---

def opening_lines(opening: Optional[Dict[str, Any]], by_names: Optional[Dict[str, str]] = None) -> List[str]:
    """The opening block of a report. `by_names`: who "user" and "opponent" are, in a studied game."""
    if not opening:
        return [
            "Not identified by the database (non-standard start or unusual first moves). Name the opening from the "
            "PGN only if you are confident; otherwise describe it as an irregular opening. Do not claim that "
            "or where the game left theory, since that could not be determined."
        ]

    lines = [
        f"Opening: {opening['eco']} {opening['name']}",
        f"Reference line for this name: {opening['reference_line']}",
        f"Moves played within theory: {format_san_line(opening['book_moves']) or '(none)'}",
    ]
    deviation = opening.get("deviation")
    if deviation is None:
        lines.append("The game never left the database's theory.")
        return lines
    who = by_names[deviation["by"]] if by_names else f"the {deviation['by']}"
    if deviation["kind"] == "end_of_theory":
        lines.append(
            f"The known theory ran out at move {deviation['move_number']} {deviation['san']} "
            f"(played by {who}); from there on the game was out of book."
        )
    else:
        lines.append(
            f"Left theory at move {deviation['move_number']} {deviation['san']}, played by {who}. "
            f"Theoretical moves at that point: {', '.join(deviation['theory_moves'])}."
        )
    return lines


def stats_lines(stats: Dict[str, Any], none_line: str) -> Dict[str, List[str]]:
    """The blocks of one side's stats (compute_game_stats): overall, by phase, error themes and key moments.
    `none_line`: what the key moments say when there are none."""
    overall = [
        f"Average accuracy: {stats['accuracy']}%",
        "Move classifications: " + ", ".join(f"{name}: {count}" for name, count in stats["classification_counts"].items()),
    ]
    phases = [
        f"{phase}: {data['moves']} moves, accuracy {data['accuracy']}%, "
        f"inaccuracies {data['inaccuracies']}, mistakes {data['mistakes']}, blunders {data['blunders']}"
        for phase, data in stats["phases"].items()
    ]
    errors = (
        [f"{TAG_DESCRIPTIONS.get(tag, tag)}: {count}x" for tag, count in stats["error_tags"].items()]
        if stats["error_tags"]
        else ["No mistakes or blunders."]
    )
    moments = [] if stats["key_moments"] else [none_line]
    for i, km in enumerate(stats["key_moments"], 1):
        themes = ", ".join(TAG_DESCRIPTIONS.get(t, t) for t in km["tags"]) or "positional"
        moments += [
            f"[{i}] Move {km['move_number']} {km['san']} ({km['classification']}, -{km['win_percent_loss']}% win chance, {km['phase']})",
            f"    FEN before: {km['fen']}",
            f"    Best move: {pgn_move(km['fen'], km['best_move']) or km['best_move']} | eval before: {km['eval_before']} | best line: {km['best_line']}",
            f"    Eval after played move: {km['eval_after']} | opponent's best continuation: {km['refutation_line']}",
            f"    Themes: {themes}",
        ]
    return {"overall": overall, "phases": phases, "errors": errors, "moments": moments}


def generate_report_prompt(
    stats: Dict[str, Any],
    result: str,
    termination: str,
    pgn: str = "",
    lenient_plies: Optional[List[int]] = None,
    imported: bool = False,
    language: str = DEFAULT_LANGUAGE,
    level: Optional[str] = None,
    study: Optional[Dict[str, Any]] = None,
    opponent_stats: Optional[Dict[str, Any]] = None,
) -> str:
    """The post-game report on the user's own game. A studied game (`study`: the players' names) gets a neutral
    report on the game instead (generate_study_report_prompt), from both sides' stats when `opponent_stats` is given."""
    if study:
        return generate_study_report_prompt(stats, opponent_stats, result, termination, study, pgn, language, level)

    intro = (
        "You are reviewing a game the user played and imported from a PGN, to gauge the user's skill. "
        if imported
        else "You are reviewing a training game the user just played against Stockfish. "
        "The game was a test to gauge the user's skill. "
    )
    blocks = stats_lines(stats, "None: the user made no inaccuracies, mistakes or blunders.")
    lines = [
        intro + "Write a post-game report, using Markdown, with the six sections below, in this order. " + SECTION_TITLES,
        "- An overall assessment of the user's level: a rough skill band (beginner / intermediate / advanced) justified "
        "by the numbers below. Do not claim an Elo rating.",
        "- The opening and its theory: comment on the opening and the theoretical line played: whether the user followed theory, "
        "where the game left it, who left it and whether that was a good decision (use the opening-phase stats and key moments), "
        "and the main ideas and typical plans of this opening for the user's side. End with 2 to 3 concrete study "
        "recommendations for this opening (e.g. the theoretical move to learn at the point where the user left theory, "
        "the main line or variation to study next, typical pawn structures and plans).",
        "- The user's strengths: what the user did well, based on the data.",
        "- What to improve: ranked by importance; each point must cite move numbers from the data.",
        "- Training guidance: 2 to 4 concrete, actionable training suggestions tied to the error themes below.",
        "- The key moments: one short explanation per key moment, comparing the played move with the best move.",
        "Base every claim on the data below. Only mention moves that appear in it. For opening theory, do not invent "
        "move sequences beyond the reference line and theoretical moves given, and name variations only when confident. "
        "Be encouraging but honest and concise.",
        PGN_NOTATION_RULE,
        "",
        "--- GAME ---",
        f"User played: {stats['user_color']}",
        f"Result: {result} ({termination})",
        f"Moves analysed: {stats['analysed_moves']} of {stats['total_user_moves']} user moves",
        "",
        "--- OVERALL STATS ---",
        *blocks["overall"],
        "",
        "--- BY GAME PHASE ---",
        *blocks["phases"],
        "",
        "--- OPENING (from the Lichess opening database) ---",
        *opening_lines(stats.get("opening")),
        "",
        "--- RECURRING ERROR THEMES (mistakes and blunders) ---",
        *blocks["errors"],
        "",
        "--- KEY MOMENTS (largest win% losses) ---",
        *blocks["moments"],
    ]

    if lenient_plies:
        labels = ", ".join(str(p // 2 + 1) for p in sorted(lenient_plies))
        lines += [
            "",
            f"Note: on move{'s' if len(lenient_plies) > 1 else ''} {labels} the engine deliberately did not punish the user's error (training leniency). "
            "Treat those errors as real; the user should not conclude they were safe.",
        ]

    if pgn:
        lines += ["", "--- PGN ---", pgn]

    lines += ["", closing_lines(language, level)]
    return "\n".join(lines)


def generate_study_report_prompt(
    stats: Dict[str, Any],
    opponent_stats: Optional[Dict[str, Any]],
    result: str,
    termination: str,
    study: Dict[str, Any],
    pgn: str = "",
    language: str = DEFAULT_LANGUAGE,
    level: Optional[str] = None,
) -> str:
    """A neutral report on a game the user studies: what happened in it and what it teaches, never a grade of the
    players. `stats` and `opponent_stats` are each side's stats (compute_game_stats, `user_color` being the side);
    the second may be missing (a side without analysed moves)."""
    sides = sorted([s for s in (stats, opponent_stats) if s], key=lambda s: s["user_color"] != "white")
    names = {color: player_name(study, color) for color in STUDY_SIDES}

    lines = [
        studied_game_line(study) + " Write a report on this game, from its PGN, for the user to learn from it. It is "
        "not an assessment of either player: do not grade the players, estimate their level or judge their "
        "performance; describe and explain the game. Use Markdown, with the five sections below, in this order. "
        + SECTION_TITLES,
        "- The game in brief: the opening, how the game went through its phases, and how it was decided (the result "
        "and how it ended).",
        "- The opening and its theory: the theoretical line played, where the game left theory, who left it and "
        "whether that was a good decision (use the opening-phase stats and key moments), and the main ideas and "
        "typical plans of this opening for both sides. End with 2 to 3 concrete study recommendations for the user "
        "who wants to learn this opening (e.g. the main line or variation to study, typical pawn structures and plans).",
        "- The plans of each side: the ideas each player pursued, as the moves, the data and the PGN show them.",
        "- The turning points: the key moments of both players, in move order; one short explanation per moment, "
        "comparing the played move with the best move and saying what it changed in the game.",
        "- Lessons for the user: 2 to 4 concrete lessons the user can take from this game to their own games, tied "
        "to the plans and the themes below.",
        "Base every claim on the data below. Only mention moves that appear in it. For opening theory, do not invent "
        "move sequences beyond the reference line and theoretical moves given, and name variations only when confident. "
        "Be didactic, neutral and concise.",
        PGN_NOTATION_RULE,
        "",
        "--- GAME ---",
        f"White: {names['white']}",
        f"Black: {names['black']}",
        f"Result: {result} ({termination})",
        "",
        "--- OPENING (from the Lichess opening database) ---",
        *opening_lines(stats.get("opening"), by_names={
            "user": names[stats["user_color"]],
            "opponent": names["black" if stats["user_color"] == "white" else "white"],
        }),
    ]
    for side in sides:
        name = names[side["user_color"]]
        blocks = stats_lines(side, f"None: {name} made no inaccuracies, mistakes or blunders.")
        lines += [
            "",
            f"=== THE MOVES OF {name.upper()} (in this block, \"opponent\" means the other player) ===",
            f"Moves analysed: {side['analysed_moves']} of {side['total_user_moves']}",
            *blocks["overall"],
            "By game phase:",
            *blocks["phases"],
            "Recurring error themes (mistakes and blunders):",
            *blocks["errors"],
            "Key moments (largest win% losses):",
            *blocks["moments"],
        ]
    if len(sides) == 1:
        other = names["black" if sides[0]["user_color"] == "white" else "white"]
        lines += ["", f"The moves of {other} were not analysed: do not make claims about their accuracy."]

    if pgn:
        lines += ["", "--- PGN ---", pgn]

    lines += ["", closing_lines(language, level)]
    return "\n".join(lines)


# --- the repertoire (/api/coach/opening-intro, /api/coach/theory-move) ---

COLORS = {"white": "White", "black": "Black"}

# The coach's persona and rules, which open the repertoire prompts.
REPERTOIRE_COACH = (
    "You are a chess coach teaching a student an opening repertoire. Answer in Markdown, in a clear and "
    "didactic way. Rely only on the data below: do not invent moves or sequences outside the given lines, and "
    "name variations only if they appear in the data. Stockfish's evaluation is from White's point of view "
    "(positive values favour White). "
    + PGN_NOTATION_RULE
)

ENGINE_UNAVAILABLE = "Stockfish evaluation unavailable: do not quote numeric evaluations."


def generate_opening_intro_prompt(
    overview: Dict[str, Any],
    color: str,
    position_analysis: Optional[Dict[str, Any]] = None,
    language: str = DEFAULT_LANGUAGE,
    level: Optional[str] = None,
) -> str:
    """Prompt to present an opening before the drill, from repertoire_service.opening_overview."""
    side = COLORS.get(color, color)
    lines = [
        REPERTOIRE_COACH,
        "",
        f"The student will train the opening below playing {side}. Present it before the training, in up to "
        "300 words, with the five sections below, in this order. " + SECTION_TITLES,
        "- The main idea: what the opening aims for and why it is played.",
        f"- Typical plans for {side}: what the student should aim for after the reference line.",
        "- The pawn structure and the key squares.",
        "- Pitfalls and common mistakes for the student's side.",
        "- How to train: what to pay attention to when repeating the lines.",
        "",
        "--- OPENING (Lichess opening database) ---",
        f"Name: {overview['eco']} {overview['name']}",
        f"Reference line: {overview['reference_line']}",
        f"Theoretical lines in the training: {overview['lines']}",
    ]
    if overview["variations"]:
        lines.append("Main variations (most theoretical lines first):")
        lines += [
            f"- {v['name']} ({v['lines']} {'line' if v['lines'] == 1 else 'lines'}): {v['line']}"
            for v in overview["variations"]
        ]

    if position_analysis:
        lines.append(format_analysis_block({**position_analysis, "label": "POSITION AT THE END OF THE REFERENCE LINE"}))
    else:
        lines += ["", ENGINE_UNAVAILABLE]
    lines += ["", closing_lines(language, level)]
    return "\n".join(lines)


def generate_theory_move_prompt(
    opening_name: str,
    color: str,
    context: Dict[str, Any],
    move_analysis: Optional[Dict[str, Any]] = None,
    language: str = DEFAULT_LANGUAGE,
    level: Optional[str] = None,
) -> str:
    """Prompt to explain why theory plays a move, from repertoire_service.theory_move_context."""
    side = COLORS.get(color, color)
    by_user = context["mover"] == color
    move_label = f"{format_san_line([context['move_san']], context['ply'])}"
    lines = [
        REPERTOIRE_COACH,
        "",
        f"The student is training {opening_name} with {side} and wants to understand the move {move_label}, "
        + ("played by the student (a theory move of their repertoire)." if by_user
           else "played by the opponent (a theoretical reply)."),
        "Explain it using Markdown, with the three sections below, in this order. " + SECTION_TITLES,
        "- The idea: what the move aims for, and what it prepares or prevents.",
        "- Why theory plays it: why theory prefers it in this position.",
        ("- The alternatives: compare the theoretical alternatives briefly (or say there are none)."
         if by_user else "- How to reply: how the student should reply, using the theoretical moves given."),
        SHORT_SECTIONS,
        "",
        "--- THEORY CONTEXT ---",
        f"Line up to the move: {format_san_line(context['line_sans'])}",
        f"Variation at this point: {context['opening']['name'] if context['opening'] else opening_name}",
        # Numbered, so the model cites them the way the interface links them.
        "Other theoretical moves in this position: "
        + (", ".join(format_san_line([san], context["ply"]) for san in context["alternatives"]) or "none"),
        "Theoretical replies after the move: "
        + (", ".join(format_san_line([san], context["ply"] + 1) for san in context["next_theory"])
           or "the database's theory ends here"),
    ]
    if move_analysis:
        lines.append(format_analysis_block({**move_analysis["before_move_analysis"], "label": "BEFORE THE MOVE"}))
        lines.append(format_analysis_block({**move_analysis["after_move_analysis"], "label": "AFTER THE MOVE"}))
        lines.append(
            f"System classification of the move: {move_analysis['move_classification']} "
            f"(loss of {move_analysis['move_delta']}% winning chance)"
        )
    else:
        lines += ["", ENGINE_UNAVAILABLE]
    lines += ["", closing_lines(language, level)]
    return "\n".join(lines)


# --- a position of a coached game (/api/coach/position) ---

POSITION_COMMENT_RULE = (
    "Never tell the user which move to play and never name or hint at a move they could play now (not even "
    'as "consider ..." or "a knight jump to ..."): the user must find their moves. You may name the move the '
    "opponent has just played. Talk about ideas, not moves."
)

# Added when the first answer still named one of the user's moves.
POSITION_COMMENT_RETRY = (
    "Your previous answer named a move the user could play. Write it again without naming any move of the "
    "user, only the strategic concepts."
)


def _listed(items: List[str]) -> str:
    return ", ".join(items) if items else "none"


def describe_position(features: Dict[str, Any]) -> List[str]:
    """The strategic facts of position_service.strategic_features, as prompt lines."""
    lines = [
        f"Game phase: {features['phase']}",
        f"Material balance for the user (in pawns): {features['material_balance_for_player']:+d}",
        "Bishop pair: " + ", ".join(f"{side} {'yes' if has else 'no'}" for side, has in features["bishop_pair"].items()),
    ]
    for side, pawns in features["pawns"].items():
        lines.append(
            f"{side.capitalize()} pawns: isolated {_listed(pawns['isolated'])}; doubled on files "
            f"{_listed(pawns['doubled_files'])}; passed {_listed(pawns['passed'])}; {pawns['islands']} pawn islands"
        )
    files = features["files"]
    lines.append(f"Open files: {_listed(files['open'])}")
    for side, half_open in files["half_open"].items():
        lines.append(
            f"Half-open files for {side}: {_listed(half_open)}; {side}'s rooks and queens on open or half-open "
            f"files: {_listed(files['heavy_pieces_on_them'][side])}"
        )
    for side, king in features["kings"].items():
        lines.append(
            f"{side.capitalize()} king on {king['king_square']}: "
            + ("castled" if king["castled"] else "can still castle" if king["can_still_castle"] else "has not castled")
            + f", {king['pawn_shield']} shield pawns, files without own pawns near it: "
            f"{_listed(king['files_without_own_pawns_near_king'])}, enemy pieces eyeing its zone: "
            f"{king['enemy_pieces_eyeing_king_zone']}" + (", in check" if king["in_check"] else "")
        )
    for side, development in features["development"].items():
        lines.append(f"{side.capitalize()} minor pieces still on their starting squares: {_listed(development['minor_pieces_at_home'])}")
    for side, centre in features["centre"].items():
        lines.append(
            f"{side.capitalize()} centre: attacks on d4/e4/d5/e5 {centre['squares_attacked']}, "
            f"pawns in the centre {_listed(centre['pawns_in_centre'])}"
        )
    lines.append("Mobility (moves available): " + ", ".join(f"{side} {n}" for side, n in features["mobility"].items()))
    lines.append("Space (squares in the opponent's half held by pawns): " + ", ".join(f"{side} {n}" for side, n in features["space"].items()))
    return lines


def generate_position_comment_prompt(
    features: Dict[str, Any],
    last_move: Optional[str] = None,
    evaluation: Optional[str] = None,
    language: str = DEFAULT_LANGUAGE,
    level: Optional[str] = None,
) -> str:
    """Prompt to comment a position of a coached game after the opponent's move, from its strategic facts.

    It gets Stockfish's evaluation only, never its best move or line, so it has no move to give away."""
    side = COLORS.get(features["player"], features["player"])
    opponent = COLORS.get("black" if features["player"] == "white" else "white")
    lines = [
        f"You are a chess coach watching the user play a game as {side}. "
        + (f"The opponent ({opponent}) has just played {last_move}. " if last_move else "")
        + "Comment on the position for the user, in Markdown and in up to 120 words: what the opponent's move "
        "changed and the strategic concepts that matter now (pawn structure, piece activity, king safety, the "
        "centre, open files, and in general terms the plans each side may pursue). Base every claim on the facts "
        "below and do not invent tactics.",
        POSITION_COMMENT_RULE,
        "",
        "--- POSITION FACTS (computed from the position) ---",
        *describe_position(features),
        (f"Stockfish's evaluation for White: {evaluation}" if evaluation else ENGINE_UNAVAILABLE),
        "",
        closing_lines(language, level),
    ]
    return "\n".join(lines)


# --- translating a coach text (/api/coach/translate) ---

def generate_translation_prompt(text: str, language: str = DEFAULT_LANGUAGE) -> str:
    """Asks for a text the coach already wrote in `language`: the same content, so the user does not get a
    different answer when switching languages."""
    target = LANGUAGES.get(language, LANGUAGES[DEFAULT_LANGUAGE])
    return (
        f"Translate the chess coach's text below into {target}. Keep its meaning, tone and Markdown formatting. "
        'Keep every move and sequence of moves exactly as written, in PGN notation (e.g. "14. Nxe5", "14... Nf6"), '
        "and keep the names of openings and variations as they are. Do not add, remove or correct anything: "
        "answer only with the translation."
        "\n\n---\n\n" + text.strip()
    )
