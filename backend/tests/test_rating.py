"""The player's estimated rating: the deterministic estimate and its endpoints."""

from typing import get_args

from conftest import register
from app.schemas import Category, Platform
from app.services import rating_service as r


def stats(accuracy, analysed=20, blunders=0):
    return {"accuracy": accuracy, "analysed_moves": analysed, "classification_counts": {"Blunder": blunders}}


def test_performance_follows_accuracy_and_blunders():
    ratings = [r.performance_rating(a, 20, 0) for a in (20, 40, 60, 75, 88, 99)]
    assert ratings == sorted(ratings) and ratings[0] == 400 and ratings[-1] == 2500
    assert r.performance_rating(70, 20, 0) == 1300
    assert r.performance_rating(70, 20, 2) == 1300 - 40  # 0.1 blunders per move


def test_reported_ratings_and_categories():
    assert r.reported_to_fide("fide", 1500) == 1500
    assert r.reported_to_fide("lichess", 1800) == 1500
    assert [r.category(x) for x in (None, 800, 1200, 1599, 1600, 2000, 2700)] == [
        None, "beginner", "intermediate", "intermediate", "advanced", "expert", "expert",
    ]


def test_updates_are_provisional_then_steady():
    assert r.updated_rating(None, 1300, 0) == 1300
    assert r.updated_rating(1000, 1400, 0) == 1200  # weight 0.5
    assert r.updated_rating(1000, 1400, 10) == 1080  # weight 0.2
    assert r.update_weight(0) > r.update_weight(3) > r.update_weight(5) == r.update_weight(9)


def test_the_contracts_offer_what_the_service_knows():
    assert set(get_args(Platform)) == set(r.PLATFORMS)
    assert set(get_args(Category)) == set(r.CATEGORY_NAMES)


def test_assessments_move_the_rating(api):
    headers = register(api, "student")
    assert api.get("/api/users/me/rating", headers=headers).json()["rating"] is None

    reported = api.put("/api/users/me/rating", json={"platform": "lichess", "rating": 1700}, headers=headers).json()
    assert (reported["rating"], reported["category"]) == (1400, "intermediate")

    first = api.post("/api/users/me/assessments", json={"stats": stats(85)}, headers=headers)
    assert first.status_code == 201
    first = first.json()
    assert (first["performance"], first["rating_before"], first["rating_after"]) == (1900, 1400, 1650)

    rating = api.get("/api/users/me/rating", headers=headers).json()
    assert (rating["rating"], rating["category"], rating["assessments"]) == (1650, "advanced", 1)
    # Once assessed, a newly reported rating does not override the estimate.
    api.put("/api/users/me/rating", json={"platform": "fide", "rating": 1000}, headers=headers)
    assert api.get("/api/users/me/rating", headers=headers).json()["rating"] == 1650
    assert [a["rating_after"] for a in api.get("/api/users/me/assessments", headers=headers).json()] == [1650]


def test_short_or_broken_assessments_are_refused(api):
    headers = register(api, "student")
    short = api.post("/api/users/me/assessments", json={"stats": stats(80, analysed=5)}, headers=headers)
    assert (short.status_code, short.json()["code"], short.json()["params"]) == (400, "assessment_too_short", {"minimum": 10})
    broken = api.post("/api/users/me/assessments", json={"stats": {"accuracy": 80}}, headers=headers)
    assert (broken.status_code, broken.json()["code"]) == (400, "invalid_game_stats")
    assert api.get("/api/users/me/rating").status_code == 401


def test_the_coach_follows_the_players_level(api):
    from test_coach import ITALIAN, MOVE

    position = {"fen": ITALIAN, "color": "white", "last_move": "Bc5", "provider": "prompt"}
    # Anonymous and without a level: no guidance.
    text = api.post("/api/coach/position", json=position).json()["text"]
    assert "The user is a" not in text
    # The request's level.
    text = api.post("/api/coach/position", json={**position, "level": "beginner"}).json()["text"]
    assert "The user is a beginner" in text
    # Signed in, the user's own category from their rating; the request's level still wins.
    headers = register(api, "student")
    api.put("/api/users/me/rating", json={"platform": "fide", "rating": 2100}, headers=headers)
    text = api.post("/api/coach/move", json={**MOVE, "provider": "prompt"}, headers=headers).json()["text"]
    assert "The user is an expert" in text
    text = api.post("/api/coach/move", json={**MOVE, "provider": "prompt", "level": "beginner"}, headers=headers).json()["text"]
    assert "The user is a beginner" in text
    # The level line comes right before the language, at the end.
    assert text.index("The user is a beginner") < text.index("Language: write your whole answer")
