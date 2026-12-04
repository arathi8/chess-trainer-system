"""The repertoire progress saved for the signed-in user."""

from conftest import register
from app.services.repertoire_service import line_keys

OPENING = "Alekhine Defense"


def test_lines_are_the_line_ends_of_the_theory_tree():
    keys = line_keys(OPENING)
    assert keys and all(key.startswith("e2e4 g8f6") for key in keys)
    # A line that continues is not a line end.
    assert "e2e4 g8f6" not in keys


def test_a_completed_line_is_saved_once_and_listed(api):
    headers = register(api, "student")
    line = sorted(line_keys(OPENING))[0]
    body = {"opening": OPENING, "color": "black", "line_key": line}
    for _ in range(2):
        assert api.post("/api/users/me/repertoire-progress/lines", json=body, headers=headers).status_code == 204

    lines = api.get(
        "/api/users/me/repertoire-progress/lines", params={"opening": OPENING, "color": "black"}, headers=headers
    )
    assert lines.json() == {"lines": [line]}
    # Per colour: nothing as White.
    white = api.get(
        "/api/users/me/repertoire-progress/lines", params={"opening": OPENING, "color": "white"}, headers=headers
    )
    assert white.json() == {"lines": []}

    [progress] = api.get("/api/users/me/repertoire-progress", headers=headers).json()
    assert progress["opening"]["name"] == OPENING and progress["opening"]["eco"] == "B02"
    assert (progress["color"], progress["completed"], progress["total"]) == ("black", 1, len(line_keys(OPENING)))


def test_only_lines_of_the_opening_are_accepted(api):
    headers = register(api, "student")
    not_a_line = api.post(
        "/api/users/me/repertoire-progress/lines",
        json={"opening": OPENING, "color": "black", "line_key": "e2e4 g8f6"},
        headers=headers,
    )
    assert (not_a_line.status_code, not_a_line.json()["code"]) == (400, "not_a_line")
    unknown = api.post(
        "/api/users/me/repertoire-progress/lines",
        json={"opening": "Nope", "color": "black", "line_key": "e2e4"},
        headers=headers,
    )
    assert (unknown.status_code, unknown.json()["code"]) == (404, "unknown_opening")


def test_progress_is_private_and_needs_a_login(api):
    student = register(api, "student")
    other = register(api, "other")
    line = sorted(line_keys(OPENING))[0]
    api.post(
        "/api/users/me/repertoire-progress/lines",
        json={"opening": OPENING, "color": "black", "line_key": line},
        headers=student,
    )
    assert api.get("/api/users/me/repertoire-progress", headers=other).json() == []
    assert api.get("/api/users/me/repertoire-progress").status_code == 401


def test_the_summary_lists_each_opening_and_colour_latest_first(api):
    headers = register(api, "student")
    alekhine = sorted(line_keys(OPENING))
    ruy = sorted(line_keys("Ruy Lopez"))
    for opening, color, line in (
        (OPENING, "black", alekhine[0]),
        (OPENING, "black", alekhine[1]),
        ("Ruy Lopez", "white", ruy[0]),
        (OPENING, "white", alekhine[0]),
    ):
        body = {"opening": opening, "color": color, "line_key": line}
        assert api.post("/api/users/me/repertoire-progress/lines", json=body, headers=headers).status_code == 204

    summary = api.get("/api/users/me/repertoire-progress", headers=headers).json()
    assert [(item["opening"]["name"], item["color"], item["completed"]) for item in summary] == [
        (OPENING, "white", 1),
        ("Ruy Lopez", "white", 1),
        (OPENING, "black", 2),
    ]
    assert summary[1]["total"] == len(ruy)
