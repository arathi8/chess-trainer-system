"""The deterministic part of the post-game report, computed from the engine's analyses of the moves."""

from fastapi import APIRouter

from app.routers.errors import ApiError

from app.schemas import GameStatsRequest, GameStatsResponse
from app.services.openings_service import identify_opening
from app.services.report_service import compute_game_stats

router = APIRouter(prefix="/api/report", tags=["report"])


@router.post("/stats", response_model=GameStatsResponse)
def game_stats(payload: GameStatsRequest):
    """Accuracy, classifications, phases, key moments and opening."""
    moves = [move.model_dump() for move in payload.moves]
    if not moves:
        raise ApiError(400, "no_analysed_moves", "No analysed moves to report on.")

    try:
        stats = compute_game_stats(moves, payload.user_color, payload.total_user_moves)
    except (KeyError, ValueError) as e:
        raise ApiError(400, "invalid_move_data", f"Invalid move data: {e}")

    try:
        stats["opening"] = identify_opening(payload.pgn, payload.user_color)
    except ValueError:
        stats["opening"] = None

    return GameStatsResponse(stats=stats)
