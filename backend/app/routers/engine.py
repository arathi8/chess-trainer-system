"""Stockfish: the only endpoints that run the engine. Their results feed the report and the coach."""

from fastapi import APIRouter

from app.routers.errors import ApiError

from app.schemas import (
    EngineAnalysisRequest,
    EngineMoveRequest,
    EngineMoveResponse,
    EnginePositionRequest,
    MoveAnalysis,
    PositionAnalysis,
)
from app.services.engine_service import get_engine_move, get_move_analysis, get_position_analysis

router = APIRouter(prefix="/api/engine", tags=["engine"])


@router.post("/move", response_model=EngineMoveResponse)
def engine_move(payload: EngineMoveRequest):
    """Stockfish's reply in the position."""
    try:
        move, grace_applied = get_engine_move(payload.fen, training=payload.training)
    except ValueError as e:
        raise ApiError(400, "invalid_position", str(e))
    except Exception as e:
        raise ApiError(500, "engine_error", f"Stockfish engine error: {e}")
    return EngineMoveResponse(engine_move=move, grace_applied=grace_applied)


@router.post("/analysis", response_model=MoveAnalysis)
def move_analysis(payload: EngineAnalysisRequest):
    """A move analysed: the position before and after it, and its classification."""
    analysis = get_move_analysis(payload.fen, payload.move)
    if analysis is None:
        raise ApiError(400, "analysis_failed", "Analysis failed: check the FEN, the move or the Stockfish binary.")
    return analysis


@router.post("/position", response_model=PositionAnalysis)
def position_analysis(payload: EnginePositionRequest):
    """Stockfish's evaluation of one position."""
    analysis = get_position_analysis(payload.fen)
    if analysis is None:
        raise ApiError(400, "analysis_failed", "Analysis failed: check the FEN or the Stockfish binary.")
    return analysis
