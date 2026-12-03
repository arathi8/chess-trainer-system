"""Stockfish: the only endpoints that run the engine. Their results feed the report and the coach."""

from fastapi import APIRouter, HTTPException

from schemas import (
    EngineAnalysisRequest,
    EngineMoveRequest,
    EngineMoveResponse,
    EnginePositionRequest,
    MoveAnalysis,
    PositionAnalysis,
)
from services.engine_service import get_engine_move, get_move_analysis, get_position_analysis

router = APIRouter(prefix="/api/engine", tags=["engine"])


@router.post("/move", response_model=EngineMoveResponse)
def engine_move(payload: EngineMoveRequest):
    """Stockfish's reply in the position."""
    try:
        move, grace_applied = get_engine_move(payload.fen, training=payload.training)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Stockfish engine error: {e}")
    return EngineMoveResponse(engine_move=move, grace_applied=grace_applied)


@router.post("/analysis", response_model=MoveAnalysis)
def move_analysis(payload: EngineAnalysisRequest):
    """A move analysed: the position before and after it, and its classification."""
    analysis = get_move_analysis(payload.fen, payload.move)
    if analysis is None:
        raise HTTPException(
            status_code=400,
            detail="Falha na avaliação. Verifique a string FEN, a validade do lance ou o binário do Stockfish.",
        )
    return analysis


@router.post("/position", response_model=PositionAnalysis)
def position_analysis(payload: EnginePositionRequest):
    """Stockfish's evaluation of one position."""
    analysis = get_position_analysis(payload.fen)
    if analysis is None:
        raise HTTPException(
            status_code=400,
            detail="Falha na avaliação. Verifique a string FEN ou o binário do Stockfish.",
        )
    return analysis
