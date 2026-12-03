import io
from typing import Optional

import chess.pgn


class InvalidPGNError(ValueError):
    pass


def validate_pgn(pgn: str) -> None:
    """Raises InvalidPGNError unless the text is one PGN game with at least one legal move."""
    try:
        game = chess.pgn.read_game(io.StringIO(pgn))
    except Exception as e:  # python-chess can raise several parsing errors
        raise InvalidPGNError(f"Invalid PGN: {e}") from e
    if game is None:
        raise InvalidPGNError("Invalid PGN: no game found.")
    if game.errors:
        raise InvalidPGNError(f"Invalid PGN: {game.errors[0]}")
    if game.next() is None:
        raise InvalidPGNError("Invalid PGN: the game has no moves.")


# The headers shown in the game history, by the field they fill.
HISTORY_HEADERS = {"event": "Event", "white": "White", "black": "Black", "result": "Result", "opening": "Opening", "eco": "ECO"}


def read_headers(pgn: str) -> dict[str, Optional[str]]:
    """The history's headers (event, players, result, opening), or None for each one that is missing."""
    headers = chess.pgn.read_headers(io.StringIO(pgn))
    result: dict[str, Optional[str]] = {key: None for key in HISTORY_HEADERS}
    if headers is None:
        return result
    for key, header in HISTORY_HEADERS.items():
        value = headers.get(header)
        if value and value != "?":
            result[key] = value
    return result
