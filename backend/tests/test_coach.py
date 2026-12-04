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


def test_translation_keeps_the_text_and_targets_the_request_language(api):
    text = "Depois de **6. Be3 e5 7. Nb3**, as brancas preparam f3."
    english = api.post("/api/coach/translate", json={"text": text, "provider": "prompt"}, headers={"Accept-Language": "en"})
    assert english.status_code == 200
    prompt = english.json()["text"]
    assert "into English" in prompt and "PGN notation" in prompt
    assert text in prompt  # the text to translate, as it was written

    portuguese = api.post("/api/coach/translate", json={"text": "After 6. Be3.", "provider": "prompt"}).json()["text"]
    assert "into Brazilian Portuguese" in portuguese

    assert api.post("/api/coach/translate", json={"text": "", "provider": "prompt"}).status_code == 422


# --- the coached game: commenting a position without hinting at moves ---

ITALIAN = "r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4"
ITALIAN_ANALYSIS = {
    "fen": ITALIAN, "best_move": "c2c3 (c3)", "evaluation": "+0.35 pawns", "depth": 20,
    "line": "4. c3 Nf6 5. d4 exd4",
}


def test_position_prompt_has_the_facts_but_no_engine_move(api):
    body = {"fen": ITALIAN, "color": "white", "last_move": "Bc5", "position_analysis": ITALIAN_ANALYSIS, "provider": "prompt"}
    response = api.post("/api/coach/position", json=body, headers={"Accept-Language": "en"})
    assert response.status_code == 200
    prompt = response.json()["text"]
    assert "has just played Bc5" in prompt and "Never tell the user which move to play" in prompt
    assert "minor pieces still on their starting squares: b1, c1" in prompt
    assert "Stockfish's evaluation for White: +0.35 pawns" in prompt
    # Stockfish's best move and line never reach the coach.
    assert "c3" not in prompt and "Nf6" not in prompt
    assert prompt.rstrip("`\n").endswith("whatever the language of the answer.")
    assert "write your whole answer in English" in prompt


def test_position_with_an_invalid_fen(api):
    response = api.post("/api/coach/position", json={"fen": "nope", "color": "white", "provider": "prompt"})
    assert (response.status_code, response.json()["code"]) == (400, "invalid_position")


def test_a_comment_that_names_the_users_moves_is_asked_again_then_cleaned(monkeypatch):
    from app.services import llm_service
    from app.services.position_service import strategic_features

    answers = iter([
        "The bishop on c5 eyes f2. You should play Nc3.",       # names a move: asked again
        "Develop with Nc3. The centre is balanced.",            # still names it: the sentence goes
    ])
    calls = []

    def fake_complete(prompt, language, provider, *args):
        calls.append(prompt)
        return next(answers)

    monkeypatch.setattr(llm_service, "complete_prompt", fake_complete)
    features = strategic_features(ITALIAN, "white")
    text = llm_service.generate_position_comment(ITALIAN, features, "Bc5", provider="gemini", api_key="k")
    assert text == "The centre is balanced."
    assert len(calls) == 2 and "Your previous answer named a move" in calls[1]


def test_a_clean_comment_is_kept_and_the_opponents_move_may_be_named(monkeypatch):
    from app.services import llm_service
    from app.services.position_service import strategic_features

    monkeypatch.setattr(llm_service, "complete_prompt", lambda *args: "After Bc5 Black's bishop pressures f2.")
    features = strategic_features(ITALIAN, "white")
    text = llm_service.generate_position_comment(ITALIAN, features, "Bc5", provider="gemini", api_key="k")
    assert text == "After Bc5 Black's bishop pressures f2."
