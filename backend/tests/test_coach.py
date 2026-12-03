"""The coach endpoints: which LLM settings they use, and that they never need Stockfish."""

from conftest import register

FEN = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1"
POSITION = {"fen": FEN, "best_move": "e7e5 (e5)", "evaluation": "+0.30 pawns", "depth": 20, "line": "1... e5"}
MOVE = {
    "move_analysis": {
        "before_move_analysis": {**POSITION, "fen": "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"},
        "after_move_analysis": POSITION,
        "move_classification": "Best Move",
        "move_delta": 0.0,
    }
}


def test_anonymous_request_uses_its_own_settings(api):
    # The prompt-only provider answers with the prompt, without calling any LLM.
    response = api.post("/api/coach/move", json={**MOVE, "provider": "prompt"})
    assert response.status_code == 200
    assert "1. e4" in response.json()["text"]

    # No settings and no login: the default provider needs a key.
    assert api.post("/api/coach/move", json=MOVE).status_code == 400


def test_saved_settings_apply_when_the_request_has_none(api):
    headers = register(api, "ana")
    saved = api.put("/api/users/me/llm-settings", json={"provider": "prompt"}, headers=headers)
    assert saved.status_code == 200, saved.text

    response = api.post("/api/coach/move", json=MOVE, headers=headers)
    assert response.status_code == 200
    assert "1. e4" in response.json()["text"]


def test_request_settings_win_over_saved_ones(api):
    headers = register(api, "bia")
    api.put("/api/users/me/llm-settings", json={"provider": "prompt"}, headers=headers)

    # Gemini without a key: the request's settings are used, so it fails instead of using the saved ones.
    response = api.post("/api/coach/move", json={**MOVE, "provider": "gemini"}, headers=headers)
    assert response.status_code == 400


def test_providers_are_listed_under_the_coach(api):
    response = api.get("/api/coach/providers")
    assert response.status_code == 200
    assert "prompt" in response.json()["providers"]
