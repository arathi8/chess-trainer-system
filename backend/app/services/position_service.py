"""What a position is about, computed with python-chess: the facts the coach explains in a coached game.

Everything here is deterministic and describes the position (material, pawns, files, kings, development,
centre, activity); nothing here chooses a move. `move_mentions` finds the moves a text names, so the coach
can be kept from hinting at the player's next move.
"""

import re
from typing import Any, Dict, List, Set

import chess

from app.services.report_service import PIECE_VALUES, game_phase

CENTRE = (chess.D4, chess.E4, chess.D5, chess.E5)
MINOR_HOME = {
    chess.WHITE: {chess.KNIGHT: (chess.B1, chess.G1), chess.BISHOP: (chess.C1, chess.F1)},
    chess.BLACK: {chess.KNIGHT: (chess.B8, chess.G8), chess.BISHOP: (chess.C8, chess.F8)},
}
COLOR_NAMES = {chess.WHITE: "white", chess.BLACK: "black"}


def _material(board: chess.Board, color: chess.Color) -> Dict[str, int]:
    return {chess.piece_name(t): len(board.pieces(t, color)) for t in PIECE_VALUES}


def _pawn_files(board: chess.Board, color: chess.Color) -> Dict[int, List[int]]:
    """File → the ranks of the side's pawns on it."""
    files: Dict[int, List[int]] = {}
    for square in board.pieces(chess.PAWN, color):
        files.setdefault(chess.square_file(square), []).append(chess.square_rank(square))
    return files


def _is_passed(board: chess.Board, square: chess.Square, color: chess.Color) -> bool:
    file, rank = chess.square_file(square), chess.square_rank(square)
    ahead = range(rank + 1, 8) if color == chess.WHITE else range(0, rank)
    for enemy in board.pieces(chess.PAWN, not color):
        if abs(chess.square_file(enemy) - file) <= 1 and chess.square_rank(enemy) in ahead:
            return False
    return True


def _pawn_structure(board: chess.Board, color: chess.Color) -> Dict[str, Any]:
    files = _pawn_files(board, color)
    pawns = sorted(board.pieces(chess.PAWN, color))
    isolated = [chess.square_name(s) for s in pawns
                if not any(f in files for f in (chess.square_file(s) - 1, chess.square_file(s) + 1))]
    doubled = [chess.FILE_NAMES[f] for f, ranks in sorted(files.items()) if len(ranks) > 1]
    passed = [chess.square_name(s) for s in pawns if _is_passed(board, s, color)]
    islands, previous = 0, -2
    for f in sorted(files):
        if f != previous + 1:
            islands += 1
        previous = f
    return {"isolated": isolated, "doubled_files": doubled, "passed": passed, "islands": islands}


def _files(board: chess.Board) -> Dict[str, Any]:
    white, black = _pawn_files(board, chess.WHITE), _pawn_files(board, chess.BLACK)
    open_files = [chess.FILE_NAMES[f] for f in range(8) if f not in white and f not in black]
    half_open = {
        COLOR_NAMES[color]: [chess.FILE_NAMES[f] for f in range(8) if f not in own and f in theirs]
        for color, own, theirs in ((chess.WHITE, white, black), (chess.BLACK, black, white))
    }
    heavy_on_open = {
        COLOR_NAMES[color]: sorted(
            chess.square_name(s)
            for t in (chess.ROOK, chess.QUEEN)
            for s in board.pieces(t, color)
            if chess.FILE_NAMES[chess.square_file(s)] in open_files + half_open[COLOR_NAMES[color]]
        )
        for color in chess.COLORS
    }
    return {"open": open_files, "half_open": half_open, "heavy_pieces_on_them": heavy_on_open}


def _king_safety(board: chess.Board, color: chess.Color) -> Dict[str, Any]:
    king = board.king(color)
    if king is None:
        return {}
    file, rank = chess.square_file(king), chess.square_rank(king)
    forward = 1 if color == chess.WHITE else -1
    shield = sum(
        1 for f in (file - 1, file, file + 1) for r in (rank + forward, rank + 2 * forward)
        if 0 <= f < 8 and 0 <= r < 8 and board.piece_at(chess.square(f, r)) == chess.Piece(chess.PAWN, color)
    )
    zone = chess.SquareSet(chess.BB_KING_ATTACKS[king]) | chess.SquareSet.from_square(king)
    attackers = {s for square in zone for s in board.attackers(not color, square)}
    own_pawn_files = _pawn_files(board, color)
    exposed_files = [chess.FILE_NAMES[f] for f in (file - 1, file, file + 1) if 0 <= f < 8 and f not in own_pawn_files]
    home_rank = 0 if color == chess.WHITE else 7
    castled = rank == home_rank and file in (1, 2, 6) and not board.has_castling_rights(color)
    return {
        "king_square": chess.square_name(king),
        "castled": castled,
        "can_still_castle": board.has_castling_rights(color),
        "pawn_shield": shield,
        "files_without_own_pawns_near_king": exposed_files,
        "enemy_pieces_eyeing_king_zone": len(attackers),
        "in_check": board.is_check() and board.turn == color,
    }


def _development(board: chess.Board, color: chess.Color) -> Dict[str, Any]:
    undeveloped = sorted(
        chess.square_name(s)
        for piece_type, homes in MINOR_HOME[color].items()
        for s in homes
        if board.piece_at(s) == chess.Piece(piece_type, color)
    )
    return {"minor_pieces_at_home": undeveloped}


def _centre(board: chess.Board) -> Dict[str, Any]:
    return {
        COLOR_NAMES[color]: {
            "squares_attacked": sum(len(board.attackers(color, s)) for s in CENTRE),
            "pawns_in_centre": sorted(chess.square_name(s) for s in CENTRE
                                      if board.piece_at(s) == chess.Piece(chess.PAWN, color)),
        }
        for color in chess.COLORS
    }


def _mobility(board: chess.Board, color: chess.Color) -> int:
    side = board.copy(stack=False)
    side.turn = color
    side.ep_square = None
    return side.pseudo_legal_moves.count()


def _space(board: chess.Board, color: chess.Color) -> int:
    """Squares in the opponent's half that the side's pawns control or occupy."""
    half = range(4, 8) if color == chess.WHITE else range(0, 4)
    controlled: Set[chess.Square] = set()
    for pawn in board.pieces(chess.PAWN, color):
        if chess.square_rank(pawn) in half:
            controlled.add(pawn)
        controlled |= {s for s in board.attacks(pawn) if chess.square_rank(s) in half}
    return len(controlled)


def strategic_features(fen: str, color: str) -> Dict[str, Any]:
    """The position's strategic facts, for both sides, with `color` ("white"/"black") as the player's side."""
    board = chess.Board(fen)
    player = chess.WHITE if color == "white" else chess.BLACK
    material = {COLOR_NAMES[c]: _material(board, c) for c in chess.COLORS}
    balance = sum(PIECE_VALUES[t] * (len(board.pieces(t, player)) - len(board.pieces(t, not player))) for t in PIECE_VALUES)
    return {
        "player": COLOR_NAMES[player],
        "to_move": COLOR_NAMES[board.turn],
        "phase": game_phase(board),
        "material": material,
        "material_balance_for_player": balance,
        "bishop_pair": {COLOR_NAMES[c]: len(board.pieces(chess.BISHOP, c)) >= 2 for c in chess.COLORS},
        "pawns": {COLOR_NAMES[c]: _pawn_structure(board, c) for c in chess.COLORS},
        "files": _files(board),
        "kings": {COLOR_NAMES[c]: _king_safety(board, c) for c in chess.COLORS},
        "development": {COLOR_NAMES[c]: _development(board, c) for c in chess.COLORS},
        "centre": _centre(board),
        "mobility": {COLOR_NAMES[c]: _mobility(board, c) for c in chess.COLORS},
        "space": {COLOR_NAMES[c]: _space(board, c) for c in chess.COLORS},
    }


# --- moves named in a text ---

_SAN = re.compile(r"(?<![\w-])(O-O-O|O-O|0-0-0|0-0|[KQRBN][a-h]?[1-8]?x?[a-h][1-8]|[a-h]x[a-h][1-8](?:=?[QRBN])?)[+#]?(?![\w-])")
# A pawn push ("e4") is also a square's name, so it counts as a move only with a move number before it ("12. e4").
_NUMBERED_PAWN_PUSH = re.compile(r"\d+\s*\.(?:\s*\.\.)?\s*([a-h][1-8](?:=?[QRBN])?)[+#]?(?![\w-])")


def move_mentions(text: str, fen: str, allowed: Set[str] = frozenset()) -> Set[str]:
    """The legal moves of the side to move in `fen` that `text` names in SAN, except those in `allowed`
    (e.g. the opponent's last move when it reads the same)."""
    board = chess.Board(fen)
    legal = {board.san(m).rstrip("+#") for m in board.legal_moves}
    normalise = lambda san: san.replace("0", "O").rstrip("+#")  # noqa: E731
    named = {normalise(m) for m in _SAN.findall(text)} | {normalise(m) for m in _NUMBERED_PAWN_PUSH.findall(text)}
    return {san for san in named & legal if san not in {normalise(a) for a in allowed}}


def without_move_mentions(text: str, fen: str, allowed: Set[str] = frozenset()) -> str:
    """The text without the sentences that name a legal move of the side to move; lines (Markdown headings,
    list items) keep their place, and a line left empty is dropped."""
    kept = []
    for line in text.splitlines():
        sentences = re.split(r"(?<=[.!?])\s+", line)
        clean = " ".join(s for s in sentences if not move_mentions(s, fen, allowed))
        if clean.strip() or not line.strip():
            kept.append(clean)
    return "\n".join(kept).strip()
