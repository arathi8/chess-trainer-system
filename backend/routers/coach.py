"""The coach: the only endpoints that call the LLM. They take Stockfish's results ready, from the engine
endpoints ("Stockfish decides, the LLM explains"), and all answer with the coach's text."""

from typing import Callable

from fastapi import APIRouter, HTTPException

from schemas import (
    CoachMoveRequest,
    CoachOpeningIntroRequest,
    CoachReportRequest,
    CoachResponse,
    CoachTheoryMoveRequest,
    LLMProvidersResponse,
    LLMRequest,
)
from services.auth_service import OptionalUser
from services.llm_service import (
    LLMError,
    LLMNotConfiguredError,
    generate_game_report,
    generate_move_evaluation,
    generate_opening_intro,
    generate_theory_move_explanation,
    get_provider_options,
)
from services.llm_settings_service import resolve_llm_settings
from services.repertoire_service import (
    NotInTheoryError,
    UnknownOpeningError,
    opening_overview,
    theory_move_context,
)

router = APIRouter(prefix="/api/coach", tags=["coach"])


def answer(payload: LLMRequest, user: OptionalUser, write: Callable[..., str]) -> CoachResponse:
    """Runs `write` with the request's LLM settings (or the user's saved ones) and maps LLM failures to
    the same HTTP errors for every coach endpoint."""
    try:
        return CoachResponse(text=write(**resolve_llm_settings(payload, user)))
    except LLMNotConfiguredError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except LLMError as e:
        raise HTTPException(status_code=502, detail=f"LLM provider error: {e}")
    except ValueError as e:
        raise HTTPException(status_code=500, detail=f"LLM configuration error: {e}")


@router.get("/providers", response_model=LLMProvidersResponse)
def providers():
    """The LLM providers the user can configure and their default settings."""
    return get_provider_options()


@router.post("/move", response_model=CoachResponse)
def move(payload: CoachMoveRequest, user: OptionalUser):
    """Explains a move of a game from its analysis (/api/engine/analysis)."""
    return answer(payload, user, lambda **llm: generate_move_evaluation(
        payload.move_analysis.model_dump(), mover=payload.mover, **llm,
    ))


@router.post("/report", response_model=CoachResponse)
def report(payload: CoachReportRequest, user: OptionalUser):
    """The post-game report, written from the stats of /api/report/stats."""
    try:
        return answer(payload, user, lambda **llm: generate_game_report(
            payload.stats,
            result=payload.result,
            termination=payload.termination,
            pgn=payload.pgn,
            lenient_plies=payload.lenient_plies,
            imported=payload.imported,
            **llm,
        ))
    except KeyError as e:
        raise HTTPException(status_code=400, detail=f"Invalid game stats: missing {e}")


@router.post("/opening-intro", response_model=CoachResponse)
def opening_intro(payload: CoachOpeningIntroRequest, user: OptionalUser):
    """Presents an opening from its theory and Stockfish's view of the end of its reference line."""
    try:
        overview = opening_overview(payload.name)
    except UnknownOpeningError as e:
        raise HTTPException(status_code=404, detail=str(e))
    analysis = payload.position_analysis.model_dump() if payload.position_analysis else None
    return answer(payload, user, lambda **llm: generate_opening_intro(overview, payload.color, analysis, **llm))


@router.post("/theory-move", response_model=CoachResponse)
def theory_move(payload: CoachTheoryMoveRequest, user: OptionalUser):
    """Why theory plays a move of the line, from the theory tree and the move's analysis."""
    try:
        context = theory_move_context(payload.name, payload.moves)
    except UnknownOpeningError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except NotInTheoryError as e:
        raise HTTPException(status_code=400, detail=str(e))
    analysis = payload.move_analysis.model_dump() if payload.move_analysis else None
    return answer(payload, user, lambda **llm: generate_theory_move_explanation(
        payload.name, payload.color, context, analysis, **llm,
    ))
