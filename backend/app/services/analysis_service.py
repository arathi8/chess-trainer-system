"""Saved analyses: what was worked out on a game the user analysed (Stockfish's analysis of each move, the report's
stats, the coach's texts), so opening the game again shows it as it was instead of asking the engine and the LLM
again.

Nothing here computes an analysis: the engine and coach endpoints do, and the client saves what they answered. An
analysis may be partial (a move whose analysis failed, a report never written): what is missing is simply absent,
and the client works it out again when the game is opened.
"""

import hashlib
import io
import json
from typing import Any, Dict, List, Optional

import chess.pgn
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.database import Game, GameAnalysis, GameAnalysisText, User, utcnow
from app.services.famous_games_service import famous_game
from app.services.game_service import InvalidPGNError, read_headers, validate_pgn

# The PGN headers that, with the moves, tell an imported game apart from another one.
IDENTITY_HEADERS = ("FEN", "Event", "Site", "Date", "Round", "White", "Black", "Result")


class AnalysisGameNotFound(LookupError):
    """The game to analyse is not one of the user's, or not a famous game."""


def imported_ref(pgn: str) -> str:
    """The key of an imported game: a hash of its moves and identifying headers, the same however the PGN is
    spaced or commented, so loading it again finds its analysis. Raises InvalidPGNError for an invalid PGN."""
    validate_pgn(pgn)
    game = chess.pgn.read_game(io.StringIO(pgn))
    headers = game.headers
    identity = [headers.get(name, "") for name in IDENTITY_HEADERS]
    identity.append(" ".join(move.uci() for move in game.mainline_moves()))
    return hashlib.sha256("\n".join(identity).encode()).hexdigest()


def _game_of(db: Session, user: User, source: str, ref: Optional[str], pgn: Optional[str]) -> Dict[str, Any]:
    """The game an analysis is about: its key, its PGN (always the server's copy for a game the server has) and,
    for the user's own game, its id."""
    if source == "own":
        game = db.scalar(select(Game).where(Game.id == int(ref), Game.user_id == user.id)) if ref and ref.isdigit() else None
        if game is None:
            raise AnalysisGameNotFound("Game not found.")
        return {"ref": str(game.id), "pgn": game.pgn, "game_id": game.id}
    if source == "famous":
        famous = famous_game(ref) if ref else None
        if famous is None:
            raise AnalysisGameNotFound("Unknown famous game.")
        return {"ref": famous["id"], "pgn": famous["pgn"], "game_id": None}
    if not pgn:
        raise InvalidPGNError("Invalid PGN: no game found.")
    return {"ref": imported_ref(pgn), "pgn": pgn, "game_id": None}


def open_analysis(
    db: Session, user: User, source: str, ref: Optional[str], pgn: Optional[str], user_color: str, study: bool
) -> GameAnalysis:
    """The user's analysis of a game from one point of view, created empty when there is none yet."""
    game = _game_of(db, user, source, ref, pgn)
    key = (
        GameAnalysis.user_id == user.id,
        GameAnalysis.source == source,
        GameAnalysis.ref == game["ref"],
        GameAnalysis.user_color == user_color,
        GameAnalysis.study == study,
    )
    existing = db.scalar(select(GameAnalysis).where(*key))
    if existing is not None:
        return existing

    analysis = GameAnalysis(
        user_id=user.id,
        source=source,
        ref=game["ref"],
        game_id=game["game_id"],
        user_color=user_color,
        study=study,
        pgn=game["pgn"],
    )
    db.add(analysis)
    try:
        db.commit()
    except IntegrityError:
        # The same game opened twice at once (e.g. two tabs): the other request created it.
        db.rollback()
        return db.scalar(select(GameAnalysis).where(*key))
    return analysis


def get_analysis(db: Session, user: User, analysis_id: int) -> Optional[GameAnalysis]:
    return db.scalar(select(GameAnalysis).where(GameAnalysis.id == analysis_id, GameAnalysis.user_id == user.id))


def list_analyses(db: Session, user: User, sources: List[str], limit: int) -> List[GameAnalysis]:
    """The user's analyses of the given sources, the most recently worked on first."""
    query = select(GameAnalysis).where(GameAnalysis.user_id == user.id)
    if sources:
        query = query.where(GameAnalysis.source.in_(sources))
    return list(db.scalars(query.order_by(GameAnalysis.updated_at.desc(), GameAnalysis.id.desc()).limit(limit)))


def analysed_game_ids(db: Session, user: User) -> set[int]:
    """The ids of the user's own games that have a saved analysis."""
    return set(
        db.scalars(select(GameAnalysis.game_id).where(GameAnalysis.user_id == user.id, GameAnalysis.game_id.is_not(None)))
    )


def _moves(analysis: GameAnalysis) -> List[Dict[str, Any]]:
    return json.loads(analysis.moves or "[]")


def _json_or_none(value: Optional[str]) -> Optional[Any]:
    return json.loads(value) if value else None


def save_engine(
    db: Session,
    analysis: GameAnalysis,
    moves: List[Dict[str, Any]],
    stats: Optional[Dict[str, Any]],
    opponent_stats: Optional[Dict[str, Any]],
    report_context: Optional[Dict[str, Any]],
) -> None:
    """Merges Stockfish's results into the analysis: a move's analysis replaces the saved one of the same path,
    and saved moves the request leaves out are kept (a client never loses what another one saved). Stats and the
    report context replace the saved ones when given."""
    merged = {move["path"]: move for move in _moves(analysis)}
    merged.update({move["path"]: move for move in moves})
    # Shorter paths first: the game's moves before the variations explored from them.
    analysis.moves = json.dumps(sorted(merged.values(), key=lambda move: (move["path"].count(" "), move["path"])))
    if stats is not None:
        analysis.stats = json.dumps(stats)
    if opponent_stats is not None:
        analysis.opponent_stats = json.dumps(opponent_stats)
    if report_context is not None:
        analysis.report_context = json.dumps(report_context)
    analysis.updated_at = utcnow()
    db.commit()


def save_text(db: Session, analysis: GameAnalysis, kind: str, target: str, language: str, text: str) -> None:
    """Keeps one coach text, replacing the one saved for the same move (or report) and language."""
    key = (
        GameAnalysisText.analysis_id == analysis.id,
        GameAnalysisText.kind == kind,
        GameAnalysisText.target == target,
        GameAnalysisText.language == language,
    )
    row = db.scalar(select(GameAnalysisText).where(*key))
    if row is None:
        db.add(GameAnalysisText(analysis_id=analysis.id, kind=kind, target=target, language=language, text=text))
    else:
        row.text = text
    analysis.updated_at = utcnow()
    try:
        db.commit()
    except IntegrityError:
        # Saved at the same time by another request: keep this one's text.
        db.rollback()
        row = db.scalar(select(GameAnalysisText).where(*key))
        row.text = text
        db.commit()


def summary(analysis: GameAnalysis) -> Dict[str, Any]:
    """The analysis as listed: the game (headers, a famous game's name) and how much of it is worked out."""
    headers = read_headers(analysis.pgn)
    famous = famous_game(analysis.ref) if analysis.source == "famous" else None
    return {
        "id": analysis.id,
        "source": analysis.source,
        "ref": analysis.ref,
        "game_id": analysis.game_id,
        "user_color": analysis.user_color,
        "study": analysis.study,
        "pgn": analysis.pgn,
        "created_at": analysis.created_at,
        "updated_at": analysis.updated_at,
        "event": headers["event"],
        "white": headers["white"],
        "black": headers["black"],
        "result": headers["result"],
        "name": famous["name"] if famous else None,
        "analysed_moves": len(_moves(analysis)),
        "has_stats": analysis.stats is not None,
        "has_report": any(text.kind == "report" for text in analysis.texts),
    }


def full(analysis: GameAnalysis) -> Dict[str, Any]:
    """Everything saved on the game."""
    return {
        **summary(analysis),
        "moves": _moves(analysis),
        "stats": _json_or_none(analysis.stats),
        "opponent_stats": _json_or_none(analysis.opponent_stats),
        "report_context": _json_or_none(analysis.report_context),
        "texts": [
            {"kind": text.kind, "target": text.target, "language": text.language, "text": text.text}
            for text in analysis.texts
        ],
    }
