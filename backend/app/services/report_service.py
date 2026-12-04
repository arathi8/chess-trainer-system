"""Post-game report for training games: the deterministic statistics (the report's prompt is in app/prompts.py)."""

import math
import re
from collections import Counter
from typing import Any, Dict, List, Optional

import chess


ERROR_CLASSIFICATIONS = ("Inaccuracy", "Mistake", "Blunder")
SERIOUS_CLASSIFICATIONS = ("Mistake", "Blunder")
CLASSIFICATION_ORDER = ("Best Move", "Good Move", "Inaccuracy", "Mistake", "Blunder")

OPENING_LAST_FULLMOVE = 10
ENDGAME_MAX_MATERIAL = 26  # total non-pawn material on the board, both sides
PIECE_VALUES = {chess.PAWN: 1, chess.KNIGHT: 3, chess.BISHOP: 3, chess.ROOK: 5, chess.QUEEN: 9}

KEY_MOMENTS = 3


# --- per-move metrics ---

def move_accuracy(win_percent_loss: float) -> float:
    """Lichess accuracy formula applied to the win% lost by a move."""
    raw = 103.1668 * math.exp(-0.04354 * max(0.0, win_percent_loss)) - 3.1669
    return max(0.0, min(100.0, raw))


def non_pawn_material(board: chess.Board) -> int:
    return sum(
        PIECE_VALUES[piece_type] * len(board.pieces(piece_type, color))
        for piece_type in (chess.KNIGHT, chess.BISHOP, chess.ROOK, chess.QUEEN)
        for color in chess.COLORS
    )


def game_phase(board: chess.Board) -> str:
    if non_pawn_material(board) <= ENDGAME_MAX_MATERIAL:
        return "endgame"
    if board.fullmove_number <= OPENING_LAST_FULLMOVE:
        return "opening"
    return "middlegame"


def parse_uci_prefix(text: str) -> Optional[str]:
    """Analysis dicts store the best move as 'e2e4 (e4)'; returns the UCI part."""
    match = re.match(r"\s*([a-h][1-8][a-h][1-8][qrbn]?)", text or "")
    return match.group(1) if match else None


def is_mate_for(evaluation: str, color: chess.Color) -> bool:
    """Evaluation strings are White-POV, e.g. 'Mate in -3 moves' means Black mates."""
    match = re.match(r"Mate in (-?\d+)", evaluation or "")
    if not match:
        return False
    mate = int(match.group(1))
    return mate > 0 if color == chess.WHITE else mate < 0


def material_gain(board: chess.Board, move: chess.Move) -> int:
    """Value of the piece a move captures (0 for non-captures)."""
    if board.is_en_passant(move):
        return PIECE_VALUES[chess.PAWN]
    captured = board.piece_at(move.to_square)
    return PIECE_VALUES.get(captured.piece_type, 0) if captured else 0


def hanging_pieces(board: chess.Board, color: chess.Color) -> List[str]:
    """Non-king pieces of `color` that are attacked and not defended."""
    hanging = []
    for square, piece in board.piece_map().items():
        if piece.color != color or piece.piece_type in (chess.KING, chess.PAWN):
            continue
        if board.is_attacked_by(not color, square) and not board.is_attacked_by(color, square):
            hanging.append(f"{piece.symbol().upper()}{chess.square_name(square)}")
    return hanging


def error_tags(move_data: Dict[str, Any]) -> List[str]:
    """Concrete tactical themes behind a bad move, computed from the position."""
    before = move_data["before_move_analysis"]
    after = move_data["after_move_analysis"]
    board = chess.Board(before["fen"])
    color = board.turn
    tags: List[str] = []

    best_uci = parse_uci_prefix(before.get("best_move", ""))
    best_move = chess.Move.from_uci(best_uci) if best_uci else None
    if best_move and best_move in board.legal_moves:
        if is_mate_for(before.get("evaluation", ""), color):
            tags.append("missed_mate")
        elif board.is_capture(best_move) and material_gain(board, best_move) >= 3:
            tags.append("missed_capture")
        elif board.gives_check(best_move):
            tags.append("missed_check")

    played_board = chess.Board(after["fen"])  # position after the user's move, opponent to move
    if hanging_pieces(played_board, color):
        tags.append("hung_piece")

    if is_mate_for(after.get("evaluation", ""), not color):
        tags.append("allowed_mate")
    else:
        reply_uci = parse_uci_prefix(after.get("best_move", ""))
        reply = chess.Move.from_uci(reply_uci) if reply_uci else None
        if reply and reply in played_board.legal_moves:
            if material_gain(played_board, reply) >= 2 or (
                played_board.gives_check(reply) and move_data.get("move_delta", 0) >= 12
            ):
                tags.append("walked_into_tactic")

    return tags


# --- game stats ---

def move_number_label(fen: str) -> str:
    board = chess.Board(fen)
    return f"{board.fullmove_number}{'.' if board.turn == chess.WHITE else '...'}"


# --- PGN notation in prompts ---

# The interface turns moves written like this into links that play them on the board, so the coach
# must cite moves with their numbers, exactly as the data gives them.
def numbered_san(board: chess.Board, move: chess.Move) -> str:
    """The move on the board in PGN notation with its number: '14. Nxe5' or '14... Nf6'."""
    return f"{board.fullmove_number}{'.' if board.turn == chess.WHITE else '...'} {board.san(move)}"


def pgn_move(fen: str, best_move: str) -> Optional[str]:
    """An analysis' best move ('e2e4 (e4)') in PGN notation from its position; None if it is not legal there."""
    uci = parse_uci_prefix(best_move)
    if not uci:
        return None
    try:
        board = chess.Board(fen)
        move = chess.Move.from_uci(uci)
    except ValueError:
        return None
    return numbered_san(board, move) if move in board.legal_moves else None


def played_move(fen_before: str, fen_after: str) -> Optional[str]:
    """The move that leads from one position to the next, in PGN notation; None if no legal move does."""
    try:
        board = chess.Board(fen_before)
        target = chess.Board(fen_after)
    except ValueError:
        return None
    for move in board.legal_moves:
        board.push(move)
        # En passant squares are left out: FENs only record them when a capture is possible.
        reached = (board.board_fen(), board.turn, board.castling_rights) == (
            target.board_fen(), target.turn, target.castling_rights
        )
        board.pop()
        if reached:
            return numbered_san(board, move)
    return None


def compute_game_stats(moves: List[Dict[str, Any]], user_color: str, total_user_moves: Optional[int] = None) -> Dict[str, Any]:
    counts = Counter({name: 0 for name in CLASSIFICATION_ORDER})
    phases: Dict[str, Dict[str, Any]] = {}
    accuracies: List[float] = []
    tag_counter: Counter = Counter()
    enriched: List[Dict[str, Any]] = []

    for move in moves:
        delta = float(move.get("move_delta") or 0.0)
        accuracy = move_accuracy(delta)
        classification = move.get("move_classification", "")
        phase = game_phase(chess.Board(move["before_move_analysis"]["fen"]))

        counts[classification] += 1
        accuracies.append(accuracy)

        bucket = phases.setdefault(phase, {"moves": 0, "accuracy_sum": 0.0, "errors": Counter()})
        bucket["moves"] += 1
        bucket["accuracy_sum"] += accuracy
        if classification in ERROR_CLASSIFICATIONS:
            bucket["errors"][classification] += 1

        tags = error_tags(move) if classification in ERROR_CLASSIFICATIONS else []
        if classification in SERIOUS_CLASSIFICATIONS:
            tag_counter.update(tags)

        enriched.append({**move, "accuracy": accuracy, "phase": phase, "tags": tags})

    phase_stats = {
        name: {
            "moves": bucket["moves"],
            "accuracy": round(bucket["accuracy_sum"] / bucket["moves"], 1),
            "inaccuracies": bucket["errors"]["Inaccuracy"],
            "mistakes": bucket["errors"]["Mistake"],
            "blunders": bucket["errors"]["Blunder"],
        }
        for name in ("opening", "middlegame", "endgame")
        if (bucket := phases.get(name))
    }

    errors = [m for m in enriched if m.get("move_classification") in ERROR_CLASSIFICATIONS]
    errors.sort(key=lambda m: m.get("move_delta") or 0.0, reverse=True)
    key_moments = [
        {
            "ply": m.get("ply"),
            "move_number": move_number_label(m["before_move_analysis"]["fen"]),
            "san": m.get("san"),
            "fen": m["before_move_analysis"]["fen"],
            "fen_after": m["after_move_analysis"]["fen"],
            "classification": m.get("move_classification"),
            "win_percent_loss": m.get("move_delta"),
            "phase": m["phase"],
            "best_move": m["before_move_analysis"].get("best_move"),
            "eval_before": m["before_move_analysis"].get("evaluation"),
            "eval_after": m["after_move_analysis"].get("evaluation"),
            "best_line": m["before_move_analysis"].get("line"),
            "refutation_line": m["after_move_analysis"].get("line"),
            "tags": m["tags"],
        }
        for m in errors[:KEY_MOMENTS]
    ]

    return {
        "user_color": user_color,
        "analysed_moves": len(moves),
        "total_user_moves": total_user_moves if total_user_moves is not None else len(moves),
        "accuracy": round(sum(accuracies) / len(accuracies), 1) if accuracies else None,
        "classification_counts": dict(counts),
        "phases": phase_stats,
        "key_moments": key_moments,
        "error_tags": dict(tag_counter.most_common()),
    }


# --- LLM prompt ---

def format_san_line(sans: List[str], first_ply: int = 0) -> str:
    """['e4', 'e5', 'Nf3'] -> '1. e4 e5 2. Nf3'."""
    parts = []
    for i, san in enumerate(sans):
        ply = first_ply + i
        if ply % 2 == 0:
            parts.append(f"{ply // 2 + 1}. {san}")
        elif i == 0:
            parts.append(f"{ply // 2 + 1}... {san}")
        else:
            parts.append(san)
    return " ".join(parts)
