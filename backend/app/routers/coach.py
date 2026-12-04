"""The coach: the only endpoints that call the LLM. They take Stockfish's results ready, from the engine
endpoints ("Stockfish decides, the LLM explains"), and all answer with the coach's text."""

from typing import Annotated, Callable, Optional

from fastapi import APIRouter, Depends, Header

from app.routers.errors import ApiError
from app.schemas import (
    CoachMoveRequest,
    CoachOpeningIntroRequest,
    CoachPositionRequest,
    CoachReportRequest,
    CoachResponse,
    CoachTheoryMoveRequest,
    CoachTranslateRequest,
    LLMProvidersResponse,
    LLMRequest,
)
from app.services.auth_service import OptionalUser
from app.services.llm_service import (
    LLMError,
    LLMNotConfiguredError,
    generate_game_report,
    generate_move_evaluation,
    generate_opening_intro,
    generate_position_comment,
    generate_theory_move_explanation,
    generate_translation,
    get_provider_options,
)
from app.services.llm_settings_service import resolve_llm_settings
from app.prompts import DEFAULT_LANGUAGE, LANGUAGES
from app.services import rating_service
from app.services.position_service import strategic_features
from app.services.repertoire_service import (
    NotInTheoryError,
    UnknownOpeningError,
    opening_overview,
    theory_move_context,
)

router = APIRouter(prefix="/api/coach", tags=["coach"])


def request_language(accept_language: Optional[str] = Header(None)) -> str:
    """The language the coach answers in, from the request's Accept-Language ("en", "pt-BR", "en-US,en;q=0.9"):
    its first language when the app offers it, otherwise the default. Each request says it, so nothing is
    remembered between requests."""
    first = (accept_language or "").split(",")[0].split(";")[0].strip().lower()
    language = first.split("-")[0]
    return language if language in LANGUAGES else DEFAULT_LANGUAGE


RequestLanguage = Annotated[str, Depends(request_language)]


def player_level(payload: LLMRequest, user: OptionalUser) -> Optional[str]:
    """How deep the coach goes: the request's level or, without one, the logged-in user's category (from their
    estimated rating). None for an anonymous request without a level."""
    if payload.level:
        return payload.level
    return rating_service.category(user.rating.rating) if user is not None and user.rating is not None else None


def studied(payload: CoachMoveRequest | CoachReportRequest) -> Optional[dict]:
    """The players of a game the user studies rather than played; None for the user's own game."""
    return payload.study.model_dump() if payload.study else None


def answer(payload: LLMRequest, user: OptionalUser, write: Callable[..., str]) -> CoachResponse:
    """Runs `write` with the request's LLM settings (or the user's saved ones) and maps LLM failures to
    the same HTTP errors for every coach endpoint."""
    try:
        return CoachResponse(text=write(**resolve_llm_settings(payload, user)))
    except LLMNotConfiguredError as e:
        raise ApiError(400, "llm_not_configured", str(e))
    except LLMError as e:
        # The provider's own message (e.g. an invalid key), shown to the user as it came.
        raise ApiError(502, "llm_provider_error", f"LLM provider error: {e}", message=str(e))
    except ValueError as e:
        raise ApiError(500, "llm_configuration_error", f"LLM configuration error: {e}", message=str(e))


@router.get("/providers", response_model=LLMProvidersResponse)
def providers():
    """The LLM providers the user can configure and their default settings."""
    return get_provider_options()


@router.post("/move", response_model=CoachResponse)
def move(payload: CoachMoveRequest, user: OptionalUser, language: RequestLanguage):
    """Explains a move of a game from its analysis (/api/engine/analysis): the user's own game or, with `study`,
    one the user studies."""
    return answer(payload, user, lambda **llm: generate_move_evaluation(
        payload.move_analysis.model_dump(), mover=payload.mover, language=language,
        level=player_level(payload, user), study=studied(payload), **llm,
    ))


@router.post("/report", response_model=CoachResponse)
def report(payload: CoachReportRequest, user: OptionalUser, language: RequestLanguage):
    """The post-game report, written from the stats of /api/report/stats: on the user's own game or, with `study`,
    a neutral one on a game the user studies (both sides' stats)."""
    try:
        return answer(payload, user, lambda **llm: generate_game_report(
            payload.stats,
            result=payload.result,
            termination=payload.termination,
            pgn=payload.pgn,
            lenient_plies=payload.lenient_plies,
            imported=payload.imported,
            study=studied(payload),
            opponent_stats=payload.opponent_stats if payload.study else None,
            language=language,
            level=player_level(payload, user),
            **llm,
        ))
    except KeyError as e:
        raise ApiError(400, "invalid_game_stats", f"Invalid game stats: missing {e}")


@router.post("/opening-intro", response_model=CoachResponse)
def opening_intro(payload: CoachOpeningIntroRequest, user: OptionalUser, language: RequestLanguage):
    """Presents an opening from its theory and Stockfish's view of the end of its reference line."""
    try:
        overview = opening_overview(payload.name)
    except UnknownOpeningError as e:
        raise ApiError(404, "unknown_opening", str(e), name=payload.name)
    analysis = payload.position_analysis.model_dump() if payload.position_analysis else None
    return answer(payload, user, lambda **llm: generate_opening_intro(
        overview, payload.color, analysis, language=language, level=player_level(payload, user), **llm,
    ))


@router.post("/theory-move", response_model=CoachResponse)
def theory_move(payload: CoachTheoryMoveRequest, user: OptionalUser, language: RequestLanguage):
    """Why theory plays a move of the line, from the theory tree and the move's analysis."""
    try:
        context = theory_move_context(payload.name, payload.moves)
    except UnknownOpeningError as e:
        raise ApiError(404, "unknown_opening", str(e), name=payload.name)
    except NotInTheoryError as e:
        raise ApiError(400, "not_in_theory", str(e))
    analysis = payload.move_analysis.model_dump() if payload.move_analysis else None
    return answer(payload, user, lambda **llm: generate_theory_move_explanation(
        payload.name, payload.color, context, analysis, language=language,
        level=player_level(payload, user), **llm,
    ))


@router.post("/position", response_model=CoachResponse)
def position(payload: CoachPositionRequest, user: OptionalUser, language: RequestLanguage):
    """Comments a position of a coached game with its strategic concepts, never with a move to play."""
    try:
        features = strategic_features(payload.fen, payload.color)
    except ValueError as e:
        raise ApiError(400, "invalid_position", f"Invalid position: {e}")
    evaluation = payload.position_analysis.evaluation if payload.position_analysis else None
    return answer(payload, user, lambda **llm: generate_position_comment(
        payload.fen, features, payload.last_move, evaluation, language=language,
        level=player_level(payload, user), **llm,
    ))


@router.post("/translate", response_model=CoachResponse)
def translate(payload: CoachTranslateRequest, user: OptionalUser, language: RequestLanguage):
    """A text the coach already wrote, in the request's language: switching languages keeps what the user read."""
    return answer(payload, user, lambda **llm: generate_translation(payload.text, language=language, **llm))
