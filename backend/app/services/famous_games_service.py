"""The bundled collection of famous games (backend/app/resources/famous_games.pgn), read once and cached.

Each game carries, besides the usual PGN headers, an `Id` (stable, referenced by the learning path), a
`Name`, the `Level` (player category) it suits best and its `Theme`. The data is static, so every request
gets the same answer.
"""

import threading
from typing import Any, Dict, List, Optional

import chess.pgn

from app.paths import FAMOUS_GAMES_FILE
from app.services.rating_service import CATEGORY_NAMES

THEMES = ("tactics", "development", "king_attack", "sacrifice", "positional")

_games: Optional[List[Dict[str, Any]]] = None
_lock = threading.Lock()


def _year(date: str) -> Optional[int]:
    head = date.split(".")[0]
    return int(head) if head.isdigit() else None


def _read(path=FAMOUS_GAMES_FILE) -> List[Dict[str, Any]]:
    """Every game of the file; a game with illegal moves or unknown headers stops the load."""
    games: List[Dict[str, Any]] = []
    with open(path, encoding="utf-8") as f:
        while (game := chess.pgn.read_game(f)) is not None:
            headers = game.headers
            if game.errors:
                raise ValueError(f"Famous game {headers.get('Id')!r} has illegal moves: {game.errors}")
            if headers.get("Level") not in CATEGORY_NAMES or headers.get("Theme") not in THEMES:
                raise ValueError(f"Famous game {headers.get('Id')!r} has an unknown level or theme")
            exporter = chess.pgn.StringExporter(headers=True, variations=False, comments=False)
            games.append({
                "id": headers["Id"],
                "name": headers["Name"],
                "white": headers["White"],
                "black": headers["Black"],
                "event": headers["Event"],
                "year": _year(headers.get("Date", "")),
                "result": headers["Result"],
                "level": headers["Level"],
                "theme": headers["Theme"],
                "pgn": game.accept(exporter),
            })
    ids = [g["id"] for g in games]
    if len(ids) != len(set(ids)):
        raise ValueError("Famous games have repeated ids")
    return games


def famous_games() -> List[Dict[str, Any]]:
    """The collection, ordered by category (beginner first) and then as in the file."""
    global _games
    with _lock:
        if _games is None:
            _games = sorted(_read(), key=lambda g: CATEGORY_NAMES.index(g["level"]))
        return _games


def famous_game(game_id: str) -> Optional[Dict[str, Any]]:
    return next((g for g in famous_games() if g["id"] == game_id), None)
