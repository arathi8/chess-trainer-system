"""The user's saved analyses: what was worked out on a game (Stockfish's analysis of each move, the report's stats,
the coach's texts), so it opens again as it was. Their own games, imported ones and famous ones alike."""

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session

from app.database import GameAnalysis, User, get_db
from app.routers.errors import ApiError
from app.schemas import (
    AnalysisEngineRequest,
    AnalysisOpenRequest,
    AnalysisOut,
    AnalysisSource,
    AnalysisSummaryOut,
    AnalysisTextRequest,
)
from app.services import analysis_service
from app.services.analysis_service import AnalysisGameNotFound
from app.services.auth_service import get_current_user
from app.services.game_service import InvalidPGNError

router = APIRouter(prefix="/api/users/me/analyses", tags=["analyses"])


def _own_analysis(db: Session, user: User, analysis_id: int) -> GameAnalysis:
    analysis = analysis_service.get_analysis(db, user, analysis_id)
    if analysis is None:
        raise ApiError(404, "analysis_not_found", "Analysis not found.")
    return analysis


@router.post("", response_model=AnalysisOut)
def open_analysis(payload: AnalysisOpenRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """The analysis of a game from the user's point of view, with everything saved on it; created empty the first
    time the game is opened."""
    try:
        analysis = analysis_service.open_analysis(
            db, user, payload.source, payload.ref, payload.pgn, payload.user_color, payload.study
        )
    except AnalysisGameNotFound:
        raise ApiError(404, "game_not_found", "Game not found.")
    except InvalidPGNError as e:
        raise ApiError(400, "invalid_pgn", str(e))
    return analysis_service.full(analysis)


@router.get("", response_model=list[AnalysisSummaryOut])
def list_analyses(
    source: list[AnalysisSource] = Query(default_factory=list),
    limit: int = Query(100, ge=1, le=200),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """The user's analysed games (of the given sources, or all), the most recently worked on first."""
    return [analysis_service.summary(a) for a in analysis_service.list_analyses(db, user, source, limit)]


@router.get("/{analysis_id}", response_model=AnalysisOut)
def get_analysis(analysis_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return analysis_service.full(_own_analysis(db, user, analysis_id))


@router.put("/{analysis_id}/engine", status_code=204)
def save_engine(
    analysis_id: int,
    payload: AnalysisEngineRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Saves Stockfish's results on the game: move analyses (merged with the saved ones), stats, report context."""
    analysis_service.save_engine(
        db,
        _own_analysis(db, user, analysis_id),
        [move.model_dump() for move in payload.moves],
        payload.stats,
        payload.opponent_stats,
        payload.report_context.model_dump() if payload.report_context else None,
    )
    return Response(status_code=204)


@router.put("/{analysis_id}/texts", status_code=204)
def save_text(
    analysis_id: int,
    payload: AnalysisTextRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Saves one of the coach's texts on the game (the report or a move's), in one language."""
    analysis_service.save_text(
        db, _own_analysis(db, user, analysis_id), payload.kind, payload.target, payload.language, payload.text
    )
    return Response(status_code=204)


@router.delete("/{analysis_id}", status_code=204)
def delete_analysis(analysis_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Forgets what was worked out on the game (the game itself stays in the history)."""
    db.delete(_own_analysis(db, user, analysis_id))
    db.commit()
    return Response(status_code=204)
