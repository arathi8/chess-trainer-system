from typing import Dict, Any, List, Optional

from openai import OpenAI, APIError as OpenAIAPIError

from app.prompts import (
    DEFAULT_LANGUAGE,
    POSITION_COMMENT_RETRY,
    generate_opening_intro_prompt,
    generate_position_comment_prompt,
    generate_prompt,
    generate_report_prompt,
    generate_theory_move_prompt,
    generate_translation_prompt,
    system_prompt,
)
from app.services.position_service import move_mentions, without_move_mentions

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


def format_prompt_only(prompt: str, system: str) -> str:
    """Shows the full prompt (system + user) verbatim in a Markdown code block."""
    return f"```text\n[SYSTEM]\n{system}\n\n[USER]\n{prompt.strip()}\n```"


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

    def request(self, prompt: str, system: str) -> str:
        try:
            response = self.client.chat.completions.create(
                model=self.model,
                messages=[
                    {"role": "system", "content": system},
                    {"role": "user", "content": prompt},
                ],
            )
            return response.choices[0].message.content or ""

        except (OpenAIAPIError) as e:
            raise LLMError(f"[{self.provider}/{self.model}] {e}") from e


def complete_prompt(
    prompt: str,
    language: str = DEFAULT_LANGUAGE,
    provider: str = DEFAULT_PROVIDER,
    api_key: Optional[str] = None,
    model: Optional[str] = None,
    base_url: Optional[str] = None,
) -> str:
    """Sends the prompt to the configured LLM, with the system prompt for `language`, or returns both as they are
    with the prompt-only provider."""
    system = system_prompt(language)
    if provider.lower() == PROMPT_ONLY_PROVIDER:
        return format_prompt_only(prompt, system)

    llm_service = LLMService(
        provider=provider,
        api_key=api_key,
        model=model,
        base_url=base_url,
    )
    return llm_service.request(prompt, system)


def generate_move_evaluation(
    move_analysis: Dict[str, Any],
    mover: str = "user",
    language: str = DEFAULT_LANGUAGE,
    level: Optional[str] = None,
    study: Optional[Dict[str, Any]] = None,
    # BYOK parameters forwarded from API/Frontend request
    provider: str = DEFAULT_PROVIDER,
    api_key: Optional[str] = None,
    model: Optional[str] = None,
    base_url: Optional[str] = None,
) -> str:
    """Evaluates a move from its engine analysis, as returned by get_move_analysis (`study`: the players of a game
    the user studies rather than played).

    Instantiates the LLM service on demand using user-provided credentials or defaults.
    With the prompt-only provider, returns the generated prompt without calling any LLM.
    """
    return complete_prompt(generate_prompt(move_analysis, mover, language, level, study), language, provider, api_key, model, base_url)


def generate_game_report(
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
        level=level,
        study=study,
        opponent_stats=opponent_stats,
    )
    return complete_prompt(prompt, language, provider, api_key, model, base_url)

# --- repertoire training ---

def generate_opening_intro(
    overview: Dict[str, Any],
    color: str,
    position_analysis: Optional[Dict[str, Any]] = None,
    language: str = DEFAULT_LANGUAGE,
    level: Optional[str] = None,
    provider: str = DEFAULT_PROVIDER,
    api_key: Optional[str] = None,
    model: Optional[str] = None,
    base_url: Optional[str] = None,
) -> str:
    """The coach's presentation of an opening. With the prompt-only provider, returns the prompt."""
    prompt = generate_opening_intro_prompt(overview, color, position_analysis, language, level)
    return complete_prompt(prompt, language, provider, api_key, model, base_url)


def generate_theory_move_explanation(
    opening_name: str,
    color: str,
    context: Dict[str, Any],
    move_analysis: Optional[Dict[str, Any]] = None,
    language: str = DEFAULT_LANGUAGE,
    level: Optional[str] = None,
    provider: str = DEFAULT_PROVIDER,
    api_key: Optional[str] = None,
    model: Optional[str] = None,
    base_url: Optional[str] = None,
) -> str:
    """Why theory plays a move. With the prompt-only provider, returns the prompt."""
    prompt = generate_theory_move_prompt(opening_name, color, context, move_analysis, language, level)
    return complete_prompt(prompt, language, provider, api_key, model, base_url)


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
    prompt = generate_translation_prompt(text, language)
    return complete_prompt(prompt, language, provider, api_key, model, base_url)


# --- the coached game ---

def generate_position_comment(
    fen: str,
    features: Dict[str, Any],
    last_move: Optional[str] = None,
    evaluation: Optional[str] = None,
    language: str = DEFAULT_LANGUAGE,
    level: Optional[str] = None,
    provider: str = DEFAULT_PROVIDER,
    api_key: Optional[str] = None,
    model: Optional[str] = None,
    base_url: Optional[str] = None,
) -> str:
    """The coach's comment on a position of a coached game, which never names a move the user could play.

    The prompt forbids it; the answer is still checked against the user's legal moves (move_mentions). If it
    names one, the coach is asked once more, and if the second answer does too, the sentences that name
    those moves are removed. With the prompt-only provider, returns the prompt."""
    prompt = generate_position_comment_prompt(features, last_move, evaluation, language, level)
    text = complete_prompt(prompt, language, provider, api_key, model, base_url)
    if provider.lower() == PROMPT_ONLY_PROVIDER:
        return text
    allowed = {last_move} if last_move else set()
    if move_mentions(text, fen, allowed):
        text = complete_prompt(prompt + "\n\n" + POSITION_COMMENT_RETRY, language, provider, api_key, model, base_url)
        if move_mentions(text, fen, allowed):
            text = without_move_mentions(text, fen, allowed)
    return text
