import io

import chess.pgn
import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services.famous_games_service import _read, famous_game, famous_games
from app.services.rating_service import CATEGORY_NAMES


def test_every_famous_game_loads_and_is_legal():
    games = famous_games()
    assert len(games) >= 8
    for game in games:
        parsed = chess.pgn.read_game(io.StringIO(game["pgn"]))
        assert not parsed.errors
        assert len(list(parsed.mainline_moves())) > 10
        assert parsed.headers["Result"] == game["result"]


def test_every_category_has_a_famous_game_in_order():
    levels = [g["level"] for g in famous_games()]
    assert set(levels) == set(CATEGORY_NAMES)
    assert levels == sorted(levels, key=CATEGORY_NAMES.index)
    assert famous_game("opera-game")["white"] == "Paul Morphy"
    assert famous_game("nope") is None


def test_a_game_with_an_illegal_move_is_rejected(tmp_path):
    path = tmp_path / "bad.pgn"
    path.write_text('[Id "bad"]\n[Name "Bad"]\n[Level "beginner"]\n[Theme "tactics"]\n\n1. e4 e5 2. Ke3 *\n')
    with pytest.raises(ValueError):
        _read(path)


def test_famous_games_endpoint():
    response = TestClient(app).get("/api/repertoire/famous-games")
    assert response.status_code == 200
    games = response.json()["games"]
    assert games[0]["level"] == "beginner"
    assert {"id", "name", "pgn", "theme", "year"} <= set(games[0])
