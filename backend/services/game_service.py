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
        raise InvalidPGNError(f"PGN inválido: {e}") from e
    if game is None:
        raise InvalidPGNError("PGN inválido: nenhuma partida encontrada.")
    if game.errors:
        raise InvalidPGNError(f"PGN inválido: {game.errors[0]}")
    if game.next() is None:
        raise InvalidPGNError("PGN inválido: a partida não tem lances.")


def read_headers(pgn: str) -> dict[str, Optional[str]]:
    """White, Black and Result from the PGN headers, or None for each one that is missing."""
    headers = chess.pgn.read_headers(io.StringIO(pgn))
    result: dict[str, Optional[str]] = {"white": None, "black": None, "result": None}
    if headers is None:
        return result
    for key, header in (("white", "White"), ("black", "Black"), ("result", "Result")):
        value = headers.get(header)
        if value and value != "?":
            result[key] = value
    return result
