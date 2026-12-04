"""The learning path: where the user is in their training cycle and what to do next.

A cycle starts with an assessment game, which sets the rating, and goes through four stages before the next
assessment: train opening lines (repertoire), play coached games, analyse games (one of the user's own and a
famous one), and reassess. Nothing here is stored: the path is worked out on each request from what the user
did since their last assessment, wherever they did it (free use counts as much as following the path), and
from the stages they chose to skip. The recommendations are deterministic too.
"""

import json
from datetime import datetime
from typing import Any, Dict, List, Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import Game, GameReview, PathSkip, RepertoireProgress, User
from app.services import rating_service
from app.services.famous_games_service import famous_games
from app.services.game_service import read_headers
from app.services.repertoire_service import UnknownOpeningError, family_of, line_keys, opening_entry

STAGES = ("assessment", "repertoire", "coached", "analysis", "reassessment")
# The stages the user may skip: the assessments give the rating, so they cannot be skipped.
SKIPPABLE_STAGES = ("repertoire", "coached", "analysis")

# Opening lines to complete in a cycle, by category: stronger players study more theory.
REPERTOIRE_TARGETS = {"beginner": 3, "intermediate": 4, "advanced": 5, "expert": 6}
COACHED_TARGET = 2
# One of the user's own games and one famous game.
ANALYSIS_TARGET = 2

# The history's Event header of a coached game (frontend gameHistory.ts, GAME_EVENTS).
COACHED_EVENT = "Chess Trainer: coached"

# Openings recommended by category, as (catalog name, side the user plays). Smaller variations, with few
# lines, for beginners; whole families for experts. A test checks they are all in the catalog.
CURATED_OPENINGS: Dict[str, List[tuple]] = {
    "beginner": [
        ("Italian Game: Giuoco Piano", "white"),
        ("Scandinavian Defense: Main Line", "black"),
        ("Queen's Pawn Game: London System", "white"),
        ("Caro-Kann Defense: Advance Variation", "black"),
    ],
    "intermediate": [
        ("Italian Game: Classical Variation", "white"),
        ("French Defense: Advance Variation", "black"),
        ("Ruy Lopez: Exchange Variation", "white"),
        ("Caro-Kann Defense: Classical Variation", "black"),
    ],
    "advanced": [
        ("Queen's Gambit Declined: Exchange Variation", "white"),
        ("Nimzo-Indian Defense: Classical Variation", "black"),
        ("Scotch Game", "white"),
        ("Petrov's Defense", "black"),
    ],
    "expert": [
        ("Ruy Lopez", "white"),
        ("Sicilian Defense", "black"),
        ("English Opening", "white"),
        ("Slav Defense", "black"),
    ],
}
MAX_OPENING_RECOMMENDATIONS = 3


def opening_to_study(stats: Dict[str, Any], color: Optional[str]) -> Optional[str]:
    """The opening family an assessment points to: the one the user left early, when a book move existed."""
    opening = stats.get("opening") if isinstance(stats, dict) else None
    if not color or not isinstance(opening, dict) or not opening.get("name"):
        return None
    deviation = opening.get("deviation") or {}
    if deviation.get("by") != "user" or deviation.get("kind") != "left_theory":
        return None
    family = family_of(opening["name"])
    try:
        line_keys(family)
    except UnknownOpeningError:
        return None
    return family


def focus_openings(user: User) -> List[Dict[str, str]]:
    if user.path_settings is None:
        return []
    try:
        return json.loads(user.path_settings.focus_openings or "[]")
    except ValueError:
        return []


def _after(since: Optional[datetime]):
    return (lambda column: column > since) if since else (lambda column: column.is_not(None))


def _completed_lines(db: Session, user: User, since: Optional[datetime]) -> Dict[tuple, set]:
    rows = db.execute(
        select(RepertoireProgress.opening, RepertoireProgress.color, RepertoireProgress.line_key, RepertoireProgress.completed_at)
        .where(RepertoireProgress.user_id == user.id)
    ).all()
    done: Dict[tuple, set] = {}
    for opening, color, key, completed_at in rows:
        if since is None or completed_at > since:
            done.setdefault((opening, color), set()).add(key)
    return done


def _opening_progress(db: Session, user: User, name: str, color: str) -> Dict[str, Any]:
    lines = line_keys(name)
    done = db.scalars(
        select(RepertoireProgress.line_key).where(
            RepertoireProgress.user_id == user.id, RepertoireProgress.opening == name, RepertoireProgress.color == color
        )
    )
    return {"completed": len(lines.intersection(done)), "total": len(lines)}


def _recommended_openings(db: Session, user: User, category: str) -> List[Dict[str, Any]]:
    """The openings to train: the user's focus openings if they chose some, otherwise the one the last
    assessment points to, then the curated ones of their category; fully trained ones are left out."""
    candidates: List[tuple] = []
    focus = focus_openings(user)
    if focus:
        candidates = [(o["name"], o["color"], "focus") for o in focus]
    else:
        last = user.assessments[-1] if user.assessments else None
        if last and last.opening_to_study and last.color:
            candidates.append((last.opening_to_study, last.color, "assessment"))
        candidates += [(name, color, "curated") for name, color in CURATED_OPENINGS[category]]

    recommended, seen = [], set()
    for name, color, reason in candidates:
        if (name, color) in seen:
            continue
        seen.add((name, color))
        try:
            progress = _opening_progress(db, user, name, color)
        except UnknownOpeningError:
            continue  # no longer in the dataset
        if progress["completed"] >= progress["total"]:
            continue
        recommended.append({"opening": opening_entry(name), "color": color, "reason": reason, **progress})
        if len(recommended) == MAX_OPENING_RECOMMENDATIONS:
            break
    return recommended


def _own_game_to_review(db: Session, user: User) -> Optional[Dict[str, Any]]:
    """The user's latest game they have not analysed yet."""
    reviewed = {int(r.ref) for r in user.reviews if r.source == "own" and r.ref.isdigit()}
    query = select(Game).where(Game.user_id == user.id).order_by(Game.created_at.desc(), Game.id.desc())
    for game in db.scalars(query):
        if game.id not in reviewed:
            return {"id": game.id, "created_at": game.created_at, **read_headers(game.pgn)}
    return None


def _famous_game_to_review(user: User, category: str) -> Optional[Dict[str, Any]]:
    """The first famous game of the user's category they have not analysed, else the closest category's."""
    reviewed = {r.ref for r in user.reviews if r.source == "famous"}
    level = rating_service.CATEGORY_NAMES.index(category)
    left = [g for g in famous_games() if g["id"] not in reviewed]
    if not left:
        return None
    return min(left, key=lambda g: abs(rating_service.CATEGORY_NAMES.index(g["level"]) - level))


def _coached_games(db: Session, user: User, since: Optional[datetime]) -> int:
    pgns = db.scalars(select(Game.pgn).where(Game.user_id == user.id, _after(since)(Game.created_at)))
    return sum(1 for pgn in pgns if read_headers(pgn)["event"] == COACHED_EVENT)


def _next_step(stage: str, recommendations: Dict[str, Any]) -> Dict[str, Any]:
    """The one action the path proposes now: kind "assessment", "repertoire" (an opening and colour, or the
    catalog when every recommended one is trained), "coached", "review_own", "review_famous", or "play" (a
    free game, when there is no game of the user's to analyse)."""
    if stage == "repertoire":
        if not recommendations["openings"]:
            return {"kind": "repertoire"}
        first = recommendations["openings"][0]
        return {"kind": "repertoire", "opening": first["opening"]["name"], "color": first["color"]}
    if stage == "coached":
        return {"kind": "coached"}
    if stage == "analysis":
        left, own, famous = recommendations["analysis_left"], recommendations["own_game"], recommendations["famous_game"]
        if left["own"] and own:
            return {"kind": "review_own", "game_id": own["id"]}
        if left["famous"] and famous:
            return {"kind": "review_famous", "famous_id": famous["id"]}
        return {"kind": "play"}
    return {"kind": "assessment"}


def learning_path(user: User, db: Session) -> Dict[str, Any]:
    """The user's current cycle: each stage's progress, the current stage, the recommendations and the next
    step. Before the first assessment the current stage is the assessment and nothing else counts."""
    rating = user.rating.rating if user.rating else None
    assessments = len(user.assessments)
    category = rating_service.category(rating) or "beginner"
    since = user.assessments[-1].created_at if user.assessments else None

    if assessments:
        skipped = {s.stage for s in user.path_skips if s.created_at > since}
        lines = sum(len(keys) for keys in _completed_lines(db, user, since).values())
        coached = _coached_games(db, user, since)
        reviews = [r for r in user.reviews if r.created_at > since]
        own = any(r.source == "own" for r in reviews)
        famous = any(r.source == "famous" for r in reviews)
        progress = {
            "repertoire": (lines, REPERTOIRE_TARGETS[category]),
            "coached": (coached, COACHED_TARGET),
            "analysis": (int(own) + int(famous), ANALYSIS_TARGET),
        }
    else:
        skipped, own, famous = set(), False, False
        progress = {
            "repertoire": (0, REPERTOIRE_TARGETS[category]),
            "coached": (0, COACHED_TARGET),
            "analysis": (0, ANALYSIS_TARGET),
        }

    stages = [{"stage": "assessment", "progress": min(assessments, 1), "target": 1, "done": assessments > 0, "skipped": False}]
    for stage, (done_count, target) in progress.items():
        stages.append({
            "stage": stage,
            "progress": min(done_count, target),
            "target": target,
            "done": done_count >= target or stage in skipped,
            "skipped": stage in skipped and done_count < target,
        })
    stages.append({"stage": "reassessment", "progress": 0, "target": 1, "done": False, "skipped": False})

    current = next(s["stage"] for s in stages if not s["done"])
    recommendations = {
        "openings": _recommended_openings(db, user, category),
        "own_game": _own_game_to_review(db, user),
        "famous_game": _famous_game_to_review(user, category),
        "analysis_left": {"own": not own, "famous": not famous},
    }
    settings = user.path_settings
    return {
        "cycle": max(assessments, 1),
        "rating": rating,
        "category": rating_service.category(rating),
        "assessments": assessments,
        "current_stage": current,
        "stages": stages,
        "recommendations": recommendations,
        "next": _next_step(current, recommendations),
        "settings": {
            "focus_openings": focus_openings(user),
            "comment_mode": settings.comment_mode if settings else None,
        },
    }
