"""Loaded by pytest before any test module.

The database is chosen when `database` is first imported, so it is pointed at a throwaway file here,
before any test imports the app: the tests never touch backend/data/chess_trainer.db.
"""

import os
import sys
import tempfile
from pathlib import Path

import pytest

_tmp_dir = tempfile.TemporaryDirectory()
os.environ["DATABASE_URL"] = f"sqlite:///{Path(_tmp_dir.name) / 'test.db'}"
os.environ.setdefault("ENCRYPTION_KEY", "A" * 43 + "=")

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))


@pytest.fixture()
def api():
    """API client on an empty database."""
    import database
    from fastapi.testclient import TestClient
    from chess_trainer_system_server import app

    database.Base.metadata.drop_all(database.engine)
    database.init_db()
    return TestClient(app)


PASSWORD = "senha-segura-123"


def register(client, username: str) -> dict:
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
