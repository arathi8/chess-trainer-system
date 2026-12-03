"""The profile: the interface language and the game history."""

from typing import get_args

from conftest import PASSWORD, register


def test_language_is_saved_in_the_profile(api):
    headers = register(api, "ana")
    assert api.get("/api/users/me", headers=headers).json()["language"] is None  # the browser's choice applies

    response = api.patch("/api/users/me", json={"language": "en"}, headers=headers)
    assert response.status_code == 200 and response.json()["language"] == "en"

    # It follows the user to another device: the login returns it.
    login = api.post("/api/auth/login", json={"email": "ana@example.com", "password": PASSWORD})
    assert login.json()["user"]["language"] == "en"

    # Changing it keeps the rest of the profile.
    updated = api.patch("/api/users/me", json={"language": "pt", "age": 31}, headers=headers).json()
    assert updated["language"] == "pt" and updated["age"] == 31


def test_only_offered_languages_are_accepted(api):
    headers = register(api, "bia")
    response = api.patch("/api/users/me", json={"language": "fr"}, headers=headers)
    assert response.status_code == 422 and response.json()["params"]["fields"] == ["language"]


def test_the_interface_and_the_coach_offer_the_same_languages():
    from app.schemas import Language
    from app.services.language import LANGUAGES

    assert set(get_args(Language)) == set(LANGUAGES)


def test_the_history_reads_the_opening_of_a_repertoire_game(api):
    headers = register(api, "student")
    pgn = (
        '[Event "Chess Trainer: repertoire"]\n[White "Stockfish"]\n[Black "student"]\n[Result "*"]\n'
        '[Opening "Alekhine Defense"]\n[ECO "B02"]\n\n1. e4 Nf6 2. e5 Nd5 *'
    )
    saved = api.post("/api/users/me/games", json={"pgn": pgn}, headers=headers)
    assert saved.status_code == 201
    game = api.get("/api/users/me/games", headers=headers).json()[0]
    assert game["event"] == "Chess Trainer: repertoire"
    assert (game["opening"], game["eco"], game["black"]) == ("Alekhine Defense", "B02", "student")


def test_a_game_without_those_headers_has_none(api):
    headers = register(api, "player")
    api.post("/api/users/me/games", json={"pgn": "1. e4 e5 *"}, headers=headers)
    game = api.get("/api/users/me/games", headers=headers).json()[0]
    assert game["opening"] is None and game["eco"] is None and game["white"] is None
