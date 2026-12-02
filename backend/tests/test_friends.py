import os
import sys
import tempfile
from datetime import timedelta
from pathlib import Path

# The database is chosen when `database` is first imported: point it at a throwaway file so the
# tests never touch backend/data/chess_trainer.db.
_tmp_dir = tempfile.TemporaryDirectory()
os.environ["DATABASE_URL"] = f"sqlite:///{Path(_tmp_dir.name) / 'test.db'}"
os.environ.setdefault("ENCRYPTION_KEY", "A" * 43 + "=")

import pytest  # noqa: E402

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from fastapi.testclient import TestClient  # noqa: E402

import database  # noqa: E402
from chess_trainer_system_server import app  # noqa: E402
from models import UserPresence, utcnow  # noqa: E402
from services import presence_service  # noqa: E402

PASSWORD = "senha-segura-123"


@pytest.fixture()
def client():
    database.Base.metadata.drop_all(database.engine)
    database.init_db()
    return TestClient(app)


def register(client: TestClient, username: str) -> dict:
    """Creates an account and returns the Authorization header of its login."""
    response = client.post(
        "/api/auth/register",
        json={
            "username": username,
            "real_name": username.title(),
            "age": 30,
            "email": f"{username.lower()}@example.com",
            "password": PASSWORD,
        },
    )
    assert response.status_code == 201, response.text
    return {"Authorization": f"Bearer {response.json()['token']}"}


def user_id(client: TestClient, headers: dict) -> int:
    return client.get("/api/users/me", headers=headers).json()["id"]


def befriend(client: TestClient, sender: dict, receiver: dict, receiver_name: str) -> None:
    sent = client.post("/api/users/me/friends/requests", json={"username": receiver_name}, headers=sender)
    assert sent.status_code == 201, sent.text
    accepted = client.post(f"/api/users/me/friends/requests/{sent.json()['id']}/accept", headers=receiver)
    assert accepted.status_code == 200, accepted.text


def set_last_seen(uid: int, seconds_ago: int) -> None:
    with database.SessionLocal() as db:
        presence = db.get(UserPresence, uid)
        presence.last_seen_at = utcnow() - timedelta(seconds=seconds_ago)
        db.commit()


# --- friend requests ---

def test_request_does_not_create_a_friendship(client):
    ana, bia = register(client, "ana"), register(client, "bia")

    response = client.post("/api/users/me/friends/requests", json={"username": "bia"}, headers=ana)

    assert response.status_code == 201
    assert response.json()["user"]["username"] == "bia"
    assert client.get("/api/users/me/friends", headers=ana).json() == []
    assert client.get("/api/users/me/friends", headers=bia).json() == []


def test_request_is_listed_as_sent_and_received(client):
    ana, bia = register(client, "ana"), register(client, "bia")
    client.post("/api/users/me/friends/requests", json={"username": "bia"}, headers=ana)

    ana_view = client.get("/api/users/me/friends/requests", headers=ana).json()
    bia_view = client.get("/api/users/me/friends/requests", headers=bia).json()

    assert ana_view["received"] == [] and [r["user"]["username"] for r in ana_view["sent"]] == ["bia"]
    assert bia_view["sent"] == [] and [r["user"]["username"] for r in bia_view["received"]] == ["ana"]


def test_accepting_creates_a_mutual_friendship_and_clears_the_request(client):
    ana, bia = register(client, "ana"), register(client, "bia")

    befriend(client, ana, bia, "bia")

    assert [f["username"] for f in client.get("/api/users/me/friends", headers=ana).json()] == ["bia"]
    assert [f["username"] for f in client.get("/api/users/me/friends", headers=bia).json()] == ["ana"]
    for headers in (ana, bia):
        pending = client.get("/api/users/me/friends/requests", headers=headers).json()
        assert pending == {"received": [], "sent": []}


def test_sender_cannot_accept_their_own_request(client):
    ana, _bia = register(client, "ana"), register(client, "bia")
    sent = client.post("/api/users/me/friends/requests", json={"username": "bia"}, headers=ana).json()

    response = client.post(f"/api/users/me/friends/requests/{sent['id']}/accept", headers=ana)

    assert response.status_code == 403
    assert client.get("/api/users/me/friends", headers=ana).json() == []


def test_third_party_cannot_see_accept_or_delete_a_request(client):
    ana, _bia, caio = register(client, "ana"), register(client, "bia"), register(client, "caio")
    sent = client.post("/api/users/me/friends/requests", json={"username": "bia"}, headers=ana).json()
    path = f"/api/users/me/friends/requests/{sent['id']}"

    assert client.post(f"{path}/accept", headers=caio).status_code == 404
    assert client.delete(path, headers=caio).status_code == 404
    assert client.get("/api/users/me/friends/requests", headers=caio).json() == {"received": [], "sent": []}


def test_receiver_can_decline_and_sender_can_cancel(client):
    ana, bia = register(client, "ana"), register(client, "bia")

    first = client.post("/api/users/me/friends/requests", json={"username": "bia"}, headers=ana).json()
    assert client.delete(f"/api/users/me/friends/requests/{first['id']}", headers=bia).status_code == 204
    assert client.get("/api/users/me/friends", headers=bia).json() == []

    second = client.post("/api/users/me/friends/requests", json={"username": "bia"}, headers=ana).json()
    assert client.delete(f"/api/users/me/friends/requests/{second['id']}", headers=ana).status_code == 204
    assert client.get("/api/users/me/friends/requests", headers=bia).json()["received"] == []


def test_duplicate_and_crossed_requests_are_rejected(client):
    ana, bia = register(client, "ana"), register(client, "bia")
    client.post("/api/users/me/friends/requests", json={"username": "bia"}, headers=ana)

    again = client.post("/api/users/me/friends/requests", json={"username": "BIA"}, headers=ana)
    crossed = client.post("/api/users/me/friends/requests", json={"username": "ana"}, headers=bia)

    assert again.status_code == 409
    assert crossed.status_code == 409
    # The crossed request does not befriend anyone by itself.
    assert client.get("/api/users/me/friends", headers=ana).json() == []


def test_invalid_targets_are_rejected(client):
    ana, bia = register(client, "ana"), register(client, "bia")
    befriend(client, ana, bia, "bia")

    assert client.post("/api/users/me/friends/requests", json={"username": "ana"}, headers=ana).status_code == 400
    assert client.post("/api/users/me/friends/requests", json={"username": "ninguem"}, headers=ana).status_code == 404
    assert client.post("/api/users/me/friends/requests", json={"username": "bia"}, headers=ana).status_code == 409
    assert client.post("/api/users/me/friends/requests", json={"username": "bia"}).status_code == 401


def test_old_instant_add_route_is_gone(client):
    ana, _bia = register(client, "ana"), register(client, "bia")

    response = client.post("/api/users/me/friends", json={"username": "bia"}, headers=ana)

    assert response.status_code == 405
    assert client.get("/api/users/me/friends", headers=ana).json() == []


def test_removing_a_friend_works_for_both_sides(client):
    ana, bia = register(client, "ana"), register(client, "bia")
    befriend(client, ana, bia, "bia")

    assert client.delete(f"/api/users/me/friends/{user_id(client, bia)}", headers=ana).status_code == 204

    assert client.get("/api/users/me/friends", headers=ana).json() == []
    assert client.get("/api/users/me/friends", headers=bia).json() == []


# --- presence ---

def test_friend_is_offline_until_their_app_reports_in(client):
    ana, bia = register(client, "ana"), register(client, "bia")
    befriend(client, ana, bia, "bia")
    assert client.get("/api/users/me/friends", headers=ana).json()[0]["online"] is False

    assert client.post("/api/users/me/presence", headers=bia).status_code == 204

    assert client.get("/api/users/me/friends", headers=ana).json()[0]["online"] is True
    # Presence is per user: bia's own view of ana is unaffected.
    assert client.get("/api/users/me/friends", headers=bia).json()[0]["online"] is False


def test_friend_goes_offline_after_the_online_window(client):
    ana, bia = register(client, "ana"), register(client, "bia")
    befriend(client, ana, bia, "bia")
    client.post("/api/users/me/presence", headers=bia)
    bia_id = user_id(client, bia)
    window = int(presence_service.ONLINE_WINDOW.total_seconds())

    set_last_seen(bia_id, window - 10)
    assert client.get("/api/users/me/friends", headers=ana).json()[0]["online"] is True

    set_last_seen(bia_id, window + 10)
    assert client.get("/api/users/me/friends", headers=ana).json()[0]["online"] is False


def test_logout_makes_the_user_offline_at_once(client):
    ana, bia = register(client, "ana"), register(client, "bia")
    befriend(client, ana, bia, "bia")
    client.post("/api/users/me/presence", headers=bia)

    assert client.post("/api/auth/logout", headers=bia).status_code == 204

    assert client.get("/api/users/me/friends", headers=ana).json()[0]["online"] is False


def test_repeated_heartbeats_keep_a_single_row(client):
    ana = register(client, "ana")

    for _ in range(3):
        assert client.post("/api/users/me/presence", headers=ana).status_code == 204

    with database.SessionLocal() as db:
        assert db.query(UserPresence).count() == 1
    assert client.post("/api/users/me/presence").status_code == 401


def test_non_friends_get_no_presence_information(client):
    ana, bia = register(client, "ana"), register(client, "bia")
    client.post("/api/users/me/presence", headers=bia)
    client.post("/api/users/me/friends/requests", json={"username": "bia"}, headers=ana)

    # A pending request exposes only the player name, never the online status.
    requests = client.get("/api/users/me/friends/requests", headers=ana).json()
    assert set(requests["sent"][0]["user"]) == {"id", "username"}
