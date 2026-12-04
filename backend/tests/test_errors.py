"""Errors the user may see carry a stable code (translated by the frontend), its params and an English detail."""

from conftest import PASSWORD, register


def error(response):
    body = response.json()
    assert set(body) == {"code", "params", "detail"}, body
    return body


def test_account_errors_have_codes(api):
    register(api, "ana")
    taken = api.post("/api/auth/register", json={
        "username": "outra", "real_name": "Ana", "age": 30, "email": "ana@example.com", "password": PASSWORD,
    })
    assert taken.status_code == 409 and error(taken)["code"] == "email_taken"

    wrong = api.post("/api/auth/login", json={"email": "ana@example.com", "password": "errada-123"})
    assert wrong.status_code == 401 and error(wrong)["code"] == "invalid_credentials"

    anonymous = api.get("/api/users/me")
    assert anonymous.status_code == 401 and error(anonymous)["code"] == "not_authenticated"
    assert anonymous.headers["WWW-Authenticate"] == "Bearer"


def test_error_params_travel_with_the_code(api):
    ana, bia = register(api, "ana"), register(api, "bia")
    api.post("/api/users/me/friends/requests", json={"username": "bia"}, headers=ana)
    crossed = api.post("/api/users/me/friends/requests", json={"username": "ana"}, headers=bia)
    body = error(crossed)
    assert crossed.status_code == 409
    assert body["code"] == "request_already_received" and body["params"] == {"username": "ana"}


def test_validation_errors_name_the_fields(api):
    response = api.post("/api/auth/register", json={
        "username": "x", "real_name": "Ana", "age": 30, "email": "not-an-email", "password": "short",
    })
    body = error(response)
    assert response.status_code == 422 and body["code"] == "validation_error"
    assert body["params"]["fields"] == ["email", "password", "username"]


def test_coach_errors_have_codes(api):
    move = {"move_analysis": {
        "before_move_analysis": {"fen": "8/8/8/8/8/8/8/8 w - - 0 1", "best_move": "", "evaluation": "", "depth": 0, "line": ""},
        "after_move_analysis": {"fen": "8/8/8/8/8/8/8/8 b - - 0 1", "best_move": "", "evaluation": "", "depth": 0, "line": ""},
        "move_classification": "Best Move", "move_delta": 0.0,
    }}
    assert error(api.post("/api/coach/move", json=move))["code"] == "llm_not_configured"
    unknown = api.post("/api/coach/opening-intro", json={"name": "Nope", "color": "white", "provider": "prompt"})
    assert unknown.status_code == 404
    assert error(unknown) == {"code": "unknown_opening", "params": {"name": "Nope"}, "detail": "Unknown opening: Nope"}
