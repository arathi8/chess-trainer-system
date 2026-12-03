from typing import Dict, Any, List, Optional

from openai import OpenAI, APIError as OpenAIAPIError

from app.services.language import DEFAULT_LANGUAGE, LANGUAGES, answer_language
from app.services.report_service import (
    PGN_NOTATION_RULE,
    format_san_line,
    generate_report_prompt,
    pgn_move,
    played_move,
)

SYSTEM_PROMPT = "You are a chess expert assistant. Respond using Markdown formatting."
TIMEOUT = 60.0

MISSING_API_KEY_MESSAGE = "Configure an LLM (provider and API key) for the coach."

DEFAULT_PROVIDER = "gemini"

# Default configurations per provider. "api_key" is None when the user must supply one.
PROVIDER_DEFAULTS = {
    "gemini": {
        "label": "Gemini",
        "base_url": "https://generativelanguage.googleapis.com/v1beta/openai/",
        "api_key": None,
        "model": "gemini-2.5-flash",
    }
}

PROMPT_ONLY_PROVIDER = "prompt"
# The interface shows its own translation of this provider (frontend i18n: llm.promptOnlyProvider).
PROMPT_ONLY_LABEL = "Prompt only (no LLM)"


class LLMError(Exception):
    """Generic LLM Error."""


class LLMNotConfiguredError(LLMError):
    """The request has no usable provider, or lacks the API key its provider requires."""


def get_provider_options() -> Dict[str, Any]:
    """Describes the selectable providers and their defaults, without any credential."""
    providers = {
        name: {
            "label": config["label"],
            "model": config["model"],
            "base_url": config["base_url"],
            "requires_api_key": config["api_key"] is None,
            "uses_llm": True,
        }
        for name, config in PROVIDER_DEFAULTS.items()
    }
    providers[PROMPT_ONLY_PROVIDER] = {
        "label": PROMPT_ONLY_LABEL,
        "model": "",
        "base_url": "",
        "requires_api_key": False,
        "uses_llm": False,
    }
    return {"default_provider": DEFAULT_PROVIDER, "providers": providers}


def format_prompt_only(prompt: str) -> str:
    """Shows the full prompt (system + user) verbatim in a Markdown code block."""
    return f"```text\n[SYSTEM]\n{SYSTEM_PROMPT}\n\n[USER]\n{prompt.strip()}\n```"


class LLMService:
    def __init__(
        self,
        provider: str = DEFAULT_PROVIDER,
        api_key: Optional[str] = None,
        model: Optional[str] = None,
        base_url: Optional[str] = None,
    ):
        provider = provider.lower()
        # Saved browser settings can outlive a provider that is no longer offered.
        if provider not in PROVIDER_DEFAULTS:
            raise LLMNotConfiguredError(MISSING_API_KEY_MESSAGE)

        defaults = PROVIDER_DEFAULTS[provider]
        self.provider = provider
        
        # Model resolution: Explicit arg > PROVIDER_DEFAULTS
        self.model = model or defaults["model"]
        
        # BYOK: keys come only from the request, never from the server environment
        resolved_api_key = api_key or defaults["api_key"]

        if not resolved_api_key:
            raise LLMNotConfiguredError(MISSING_API_KEY_MESSAGE)

        # Base URL resolution: Explicit arg > PROVIDER_DEFAULTS
        resolved_base_url = base_url or defaults["base_url"]

        self.client = OpenAI(
            base_url=resolved_base_url,
            api_key=resolved_api_key,
            timeout=TIMEOUT
        )

    def request(self, prompt: str) -> str:
        try:
            response = self.client.chat.completions.create(
                model=self.model,
                messages=[
                    {"role": "system", "content": SYSTEM_PROMPT},
                    {"role": "user", "content": prompt},
                ],
            )
            return response.choices[0].message.content or ""

        except (OpenAIAPIError) as e:
            raise LLMError(f"[{self.provider}/{self.model}] {e}") from e


def complete_prompt(
    prompt: str,
    provider: str = DEFAULT_PROVIDER,
    api_key: Optional[str] = None,
    model: Optional[str] = None,
    base_url: Optional[str] = None,
) -> str:
    """Sends the prompt to the configured LLM, or returns it as-is with the prompt-only provider."""
    if provider.lower() == PROMPT_ONLY_PROVIDER:
        return format_prompt_only(prompt)

    llm_service = LLMService(
        provider=provider,
        api_key=api_key,
        model=model,
        base_url=base_url,
    )
    return llm_service.request(prompt)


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

def generate_prompt(move_analysis: Dict[str, Any], mover: str = "user", language: str = DEFAULT_LANGUAGE) -> str:
    """Builds the complete semantic prompt anchoring the LLM to the engine's mathematical evaluation.

    `mover` is "user" when the user played the move, "opponent" when their opponent did.
    """
    by_opponent = mover == "opponent"
    who = "OPPONENT" if by_opponent else "USER"
    before = {**move_analysis["before_move_analysis"], "label": f"BEFORE {who} MOVE"}
    after = {**move_analysis["after_move_analysis"], "label": f"AFTER {who} MOVE"}
    classification = move_analysis.get("move_classification")
    move_delta = move_analysis.get("move_delta", 0.0)

    if by_opponent:
        prompt = (
            "The user wants to understand a move played by their OPPONENT, not by the user. "
            "Explain it like a chess coach talking to the user: what the opponent's idea was and how good the move was "
            "compared with the engine's suggested best move. Then tell the user what it means for them: if it was a "
            "mistake, how the user could exploit or punish it; if it was strong, which threat or plan it creates and "
            "how the user should respond. Always refer to it as the opponent's move. Focus on a short answer."
        )
    else:
        prompt = (
            "The user wants to understand the engine evaluation of this position. "
            "Explain it like a chess coach, comparing the suggested best move with the played move. "
            "Focus on a short answer."
        )

    prompt += " " + PGN_NOTATION_RULE + " " + answer_language(language)

    played = played_move(before["fen"], after["fen"])
    if played:
        prompt += f"\n\n♟️ Move played by the {'opponent' if by_opponent else 'user'}: {played}\n"

    prompt += "\n" + format_analysis_block(before)
    prompt += "\n" + format_analysis_block(after)

    if classification:
        classification_label = (
            "System Classification of the opponent's move" if by_opponent else "System Classification"
        )
        prompt += (
            f"\n🎯 {classification_label}: {classification}\n"
            f"📉 Delta move: {move_delta}\n"
        )

    return prompt

def generate_move_evaluation(
    move_analysis: Dict[str, Any],
    mover: str = "user",
    language: str = DEFAULT_LANGUAGE,
    # BYOK parameters forwarded from API/Frontend request
    provider: str = DEFAULT_PROVIDER,
    api_key: Optional[str] = None,
    model: Optional[str] = None,
    base_url: Optional[str] = None,
) -> str:
    """Evaluates the user's move from its engine analysis, as returned by get_move_analysis.

    Instantiates the LLM service on demand using user-provided credentials or defaults.
    With the prompt-only provider, returns the generated prompt without calling any LLM.
    """
    return complete_prompt(generate_prompt(move_analysis, mover, language), provider, api_key, model, base_url)


def generate_game_report(
    stats: Dict[str, Any],
    result: str,
    termination: str,
    pgn: str = "",
    lenient_plies: Optional[List[int]] = None,
    imported: bool = False,
    language: str = DEFAULT_LANGUAGE,
    # BYOK parameters forwarded from API/Frontend request
    provider: str = DEFAULT_PROVIDER,
    api_key: Optional[str] = None,
    model: Optional[str] = None,
    base_url: Optional[str] = None,
) -> str:
    """Writes the coach's post-game report from the game stats, as returned by compute_game_stats.

    Instantiates the LLM service on demand using user-provided credentials or defaults.
    With the prompt-only provider, returns the generated prompt without calling any LLM.
    """
    prompt = generate_report_prompt(
        stats,
        result=result,
        termination=termination,
        pgn=pgn,
        lenient_plies=lenient_plies,
        imported=imported,
        language=language,
    )
    return complete_prompt(prompt, provider, api_key, model, base_url)


# --- repertoire training ---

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
) -> str:
    """Prompt to present an opening before the drill, from repertoire_service.opening_overview."""
    side = COLORS.get(color, color)
    lines = [
        REPERTOIRE_COACH,
        answer_language(language),
        "",
        f"The student will train the opening below playing {side}. Present it before the training, in up to "
        "300 words, with exactly these sections:",
        "1. **Main idea**: what the opening aims for and why it is played.",
        f"2. **Typical plans for {side}**: what the student should aim for after the reference line.",
        "3. **Pawn structure and key squares**.",
        "4. **Pitfalls and common mistakes** for the student's side.",
        "5. **How to train**: what to pay attention to when repeating the lines.",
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
    return "\n".join(lines)


def generate_theory_move_prompt(
    opening_name: str,
    color: str,
    context: Dict[str, Any],
    move_analysis: Optional[Dict[str, Any]] = None,
    language: str = DEFAULT_LANGUAGE,
) -> str:
    """Prompt to explain why theory plays a move, from repertoire_service.theory_move_context."""
    side = COLORS.get(color, color)
    by_user = context["mover"] == color
    move_label = f"{format_san_line([context['move_san']], context['ply'])}"
    lines = [
        REPERTOIRE_COACH,
        answer_language(language),
        "",
        f"The student is training {opening_name} with {side} and wants to understand the move {move_label}, "
        + ("played by the student (a theory move of their repertoire)." if by_user
           else "played by the opponent (a theoretical reply)."),
        "Explain in up to 150 words: the idea of the move, what it prepares or prevents, and why theory prefers "
        "it in this position. "
        + ("If there are theoretical alternatives, compare them briefly."
           if by_user else "Then say how the student should reply, using the theoretical moves given."),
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
    return "\n".join(lines)


def generate_opening_intro(
    overview: Dict[str, Any],
    color: str,
    position_analysis: Optional[Dict[str, Any]] = None,
    language: str = DEFAULT_LANGUAGE,
    provider: str = DEFAULT_PROVIDER,
    api_key: Optional[str] = None,
    model: Optional[str] = None,
    base_url: Optional[str] = None,
) -> str:
    """The coach's presentation of an opening. With the prompt-only provider, returns the prompt."""
    prompt = generate_opening_intro_prompt(overview, color, position_analysis, language)
    return complete_prompt(prompt, provider, api_key, model, base_url)


def generate_theory_move_explanation(
    opening_name: str,
    color: str,
    context: Dict[str, Any],
    move_analysis: Optional[Dict[str, Any]] = None,
    language: str = DEFAULT_LANGUAGE,
    provider: str = DEFAULT_PROVIDER,
    api_key: Optional[str] = None,
    model: Optional[str] = None,
    base_url: Optional[str] = None,
) -> str:
    """Why theory plays a move. With the prompt-only provider, returns the prompt."""
    prompt = generate_theory_move_prompt(opening_name, color, context, move_analysis, language)
    return complete_prompt(prompt, provider, api_key, model, base_url)


def generate_translation(
    text: str,
    language: str = DEFAULT_LANGUAGE,
    provider: str = DEFAULT_PROVIDER,
    api_key: Optional[str] = None,
    model: Optional[str] = None,
    base_url: Optional[str] = None,
) -> str:
    """A text the coach already wrote, translated into `language`: the same content, so the user does not get
    a different answer when switching languages. With the prompt-only provider, returns the prompt."""
    target = LANGUAGES.get(language, LANGUAGES[DEFAULT_LANGUAGE])
    prompt = (
        f"Translate the chess coach's text below into {target}. Keep its meaning, tone and Markdown formatting. "
        'Keep every move and sequence of moves exactly as written, in PGN notation (e.g. "14. Nxe5", "14... Nf6"), '
        "and keep the names of openings and variations as they are. Do not add, remove or correct anything: "
        "answer only with the translation."
        "\n\n---\n\n" + text.strip()
    )
    return complete_prompt(prompt, provider, api_key, model, base_url)
