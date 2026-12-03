"""The interface language saved in the profile."""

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
    from schemas import Language
    from services.language import LANGUAGES

    assert set(get_args(Language)) == set(LANGUAGES)
