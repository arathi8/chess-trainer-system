"""The learning path: stages worked out from what the user did, recommendations, skips and settings."""

from conftest import register
from app.services.learning_path_service import CURATED_OPENINGS, opening_to_study
from app.services.repertoire_service import line_keys, opening_entry

PATH = "/api/users/me/learning-path"


def stats(accuracy=70, opening=None):
    return {"accuracy": accuracy, "analysed_moves": 20, "classification_counts": {"Blunder": 0}, "opening": opening}


def coached_pgn(event="Chess Trainer: coached"):
    return f'[Event "{event}"]\n[White "student"]\n[Black "Stockfish"]\n[Result "1-0"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0\n'


def test_curated_openings_are_in_the_catalog():
    for openings in CURATED_OPENINGS.values():
        for name, color in openings:
            assert opening_entry(name)["lines"] > 0 and color in ("white", "black")


def test_the_opening_left_early_is_the_one_to_study():
    left = {"name": "Sicilian Defense: Najdorf Variation", "deviation": {"by": "user", "kind": "left_theory"}}
    assert opening_to_study({"opening": left}, "black") == "Sicilian Defense"
    assert opening_to_study({"opening": {**left, "deviation": {"by": "opponent", "kind": "left_theory"}}}, "black") is None
    assert opening_to_study({"opening": {**left, "deviation": None}}, "black") is None
    assert opening_to_study({"opening": None}, "black") is None
    assert opening_to_study({"opening": left}, None) is None


def test_before_the_assessment_the_path_asks_for_it(api):
    headers = register(api, "student")
    path = api.get(PATH, headers=headers).json()
    assert (path["current_stage"], path["next"]["kind"], path["assessments"]) == ("assessment", "assessment", 0)
    assert [s["stage"] for s in path["stages"]] == ["assessment", "repertoire", "coached", "analysis", "reassessment"]
    assert api.post(f"{PATH}/skip", json={"stage": "coached"}, headers=headers).json()["code"] == "assessment_needed"
    assert api.get(PATH).status_code == 401


def test_a_whole_cycle(api):
    headers = register(api, "student")
    left = {"name": "Caro-Kann Defense: Advance Variation", "deviation": {"by": "user", "kind": "left_theory"}}
    api.post("/api/users/me/assessments", json={"stats": stats(70, left), "color": "black"}, headers=headers)

    path = api.get(PATH, headers=headers).json()
    assert (path["category"], path["current_stage"]) == ("intermediate", "repertoire")
    first = path["recommendations"]["openings"][0]
    assert (first["opening"]["name"], first["color"], first["reason"]) == ("Caro-Kann Defense", "black", "assessment")
    assert path["next"] == {"kind": "repertoire", "opening": "Caro-Kann Defense", "color": "black",
                            "game_id": None, "famous_id": None}

    # Any opening counts: four lines (the intermediate target) of the Giuoco Piano.
    for key in sorted(line_keys("Italian Game: Giuoco Piano"))[:4]:
        api.post("/api/users/me/repertoire-progress/lines",
                 json={"opening": "Italian Game: Giuoco Piano", "color": "white", "line_key": key}, headers=headers)
    path = api.get(PATH, headers=headers).json()
    assert path["current_stage"] == "coached" and path["stages"][1]["progress"] == 4

    # Only coached games count for the coached stage.
    api.post("/api/users/me/games", json={"pgn": coached_pgn("Chess Trainer")}, headers=headers)
    api.post("/api/users/me/games", json={"pgn": coached_pgn()}, headers=headers)
    assert api.get(PATH, headers=headers).json()["stages"][2]["progress"] == 1
    api.post("/api/users/me/games", json={"pgn": coached_pgn()}, headers=headers)
    path = api.get(PATH, headers=headers).json()
    assert path["current_stage"] == "analysis" and path["next"]["kind"] == "review_own"

    latest = path["recommendations"]["own_game"]["id"]
    assert api.post("/api/users/me/reviews", json={"source": "own", "ref": str(latest)}, headers=headers).status_code == 204
    path = api.get(PATH, headers=headers).json()
    assert path["recommendations"]["own_game"]["id"] != latest
    famous = path["recommendations"]["famous_game"]
    assert famous["level"] == "intermediate"
    assert path["next"] == {"kind": "review_famous", "famous_id": famous["id"], "opening": None, "color": None, "game_id": None}

    api.post("/api/users/me/reviews", json={"source": "famous", "ref": famous["id"]}, headers=headers)
    path = api.get(PATH, headers=headers).json()
    assert (path["current_stage"], path["next"]["kind"]) == ("reassessment", "assessment")
    assert path["recommendations"]["famous_game"]["id"] != famous["id"]

    # The reassessment starts a new cycle, where nothing done before counts.
    api.post("/api/users/me/assessments", json={"stats": stats(72), "color": "white"}, headers=headers)
    path = api.get(PATH, headers=headers).json()
    assert (path["cycle"], path["current_stage"]) == (2, "repertoire")
    assert [s["progress"] for s in path["stages"][1:4]] == [0, 0, 0]


def test_reviews_are_checked(api):
    headers = register(api, "student")
    other = register(api, "other")
    game = api.post("/api/users/me/games", json={"pgn": coached_pgn()}, headers=other).json()
    for ref in (str(game["id"]), "abc"):
        response = api.post("/api/users/me/reviews", json={"source": "own", "ref": ref}, headers=headers)
        assert response.json()["code"] == "game_not_found"
    response = api.post("/api/users/me/reviews", json={"source": "famous", "ref": "nope"}, headers=headers)
    assert response.json()["code"] == "unknown_famous_game"


def test_skips_and_settings(api):
    headers = register(api, "student")
    api.post("/api/users/me/assessments", json={"stats": stats(50)}, headers=headers)
    path = api.post(f"{PATH}/skip", json={"stage": "repertoire"}, headers=headers).json()
    assert path["current_stage"] == "coached" and path["stages"][1]["skipped"]
    assert api.post(f"{PATH}/skip", json={"stage": "assessment"}, headers=headers).status_code == 422

    focus = [{"name": "Petrov's Defense", "color": "black"}]
    path = api.put(f"{PATH}/settings", json={"focus_openings": focus, "comment_mode": "on_demand"}, headers=headers).json()
    assert path["settings"] == {"focus_openings": focus, "comment_mode": "on_demand"}
    assert [(o["opening"]["name"], o["reason"]) for o in path["recommendations"]["openings"]] == [("Petrov's Defense", "focus")]
    bad = api.put(f"{PATH}/settings", json={"focus_openings": [{"name": "Nope", "color": "white"}]}, headers=headers)
    assert bad.json()["code"] == "unknown_opening"

    # Without games of their own, the analysis stage proposes a famous game, then a free game.
    api.post(f"{PATH}/skip", json={"stage": "coached"}, headers=headers)
    path = api.get(PATH, headers=headers).json()
    assert path["next"]["kind"] == "review_famous"
    api.post("/api/users/me/reviews", json={"source": "famous", "ref": path["next"]["famous_id"]}, headers=headers)
    assert api.get(PATH, headers=headers).json()["next"]["kind"] == "play"
