"""The player's rating, on a FIDE-like scale, and the category it falls in.

Everything here is deterministic. The rating is an estimate, not an official one: an assessment game gives a
performance rating from how accurately the user played, a rating from another platform can seed it, and each
new assessment moves it like an Elo update. The constants below are approximations meant to be calibrated
with real games; they are kept in one place for that.
"""

from typing import List, Optional, Tuple

# Accuracy of an assessment game (Lichess formula, report_service.move_accuracy) → performance rating.
# Linear between the points, flat beyond the ends. Approximate: to be calibrated with real games.
ACCURACY_TO_RATING: List[Tuple[float, int]] = [
    (30.0, 400), (50.0, 800), (60.0, 1000), (70.0, 1300), (78.0, 1600), (85.0, 1900), (90.0, 2200), (95.0, 2500),
]
# Rating points taken off per blunder per analysed move (0.1 blunders per move → −40).
BLUNDER_PENALTY = 400
# An assessment counts only with at least this many analysed moves of the user.
MIN_ASSESSMENT_MOVES = 10

RATING_MIN, RATING_MAX = 100, 3000

# A rating from another platform → the FIDE-like scale: an offset added to it. Rough approximations from
# public comparisons of the platforms' ratings; they vary with the level, so they only seed the estimate.
PLATFORM_OFFSETS = {
    "fide": 0,
    "lichess": -300,
    "chesscom_rapid": -50,
    "chesscom_blitz": -100,
}
PLATFORMS = tuple(PLATFORM_OFFSETS)

# How much an assessment moves the rating, by how many came before it: provisional at first, steadier
# later, like FIDE's K-factor (40 for new players, then 20).
FIRST_WEIGHT, LATER_WEIGHT, STEADY_AFTER = 0.5, 0.2, 5

# Categories by rating: the upper bound (exclusive) of each, the last one open.
CATEGORIES: List[Tuple[Optional[int], str]] = [(1200, "beginner"), (1600, "intermediate"), (2000, "advanced"), (None, "expert")]
CATEGORY_NAMES = tuple(name for _, name in CATEGORIES)


def _clamp(rating: float) -> int:
    return int(round(min(RATING_MAX, max(RATING_MIN, rating))))


def performance_rating(accuracy: float, analysed_moves: int, blunders: int) -> int:
    """The rating an assessment game was played at, from its accuracy and its blunders per move."""
    points = ACCURACY_TO_RATING
    if accuracy <= points[0][0]:
        base = float(points[0][1])
    elif accuracy >= points[-1][0]:
        base = float(points[-1][1])
    else:
        base = 0.0
        for (a0, r0), (a1, r1) in zip(points, points[1:]):
            if a0 <= accuracy <= a1:
                base = r0 + (r1 - r0) * (accuracy - a0) / (a1 - a0)
                break
    penalty = BLUNDER_PENALTY * blunders / analysed_moves if analysed_moves else 0
    return _clamp(base - penalty)


def reported_to_fide(platform: str, rating: int) -> int:
    """A rating from another platform on the FIDE-like scale."""
    return _clamp(rating + PLATFORM_OFFSETS[platform])


def update_weight(previous_assessments: int) -> float:
    """How much the next assessment moves the rating, after `previous_assessments` assessments."""
    if previous_assessments >= STEADY_AFTER:
        return LATER_WEIGHT
    step = (FIRST_WEIGHT - LATER_WEIGHT) / STEADY_AFTER
    return FIRST_WEIGHT - step * previous_assessments


def updated_rating(current: Optional[int], performance: int, previous_assessments: int) -> int:
    """The rating after an assessment: its performance moves the current rating towards it (an Elo-like update).
    Without a rating yet (no assessment, nothing reported), the performance becomes the rating."""
    if current is None:
        return performance
    return _clamp(current + update_weight(previous_assessments) * (performance - current))


def category(rating: Optional[int]) -> Optional[str]:
    """The category a rating falls in (beginner, intermediate, advanced, expert); None without a rating."""
    if rating is None:
        return None
    for upper, name in CATEGORIES:
        if upper is None or rating < upper:
            return name
    return CATEGORIES[-1][1]
