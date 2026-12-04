import random

import chess
import chess.engine
import pytest

from app.prompts import generate_report_prompt
from app.services.engine_service import (
    choose_lenient_move,
    choose_varied_move,
    find_stockfish,
    get_engine_move,
)
from app.services.openings_service import identify_opening
from app.services.report_service import (
    compute_game_stats,
    error_tags,
    game_phase,
    move_accuracy,
    pgn_move,
    played_move,
)


def stockfish_available() -> bool:
    try:
        find_stockfish()
        return True
    except FileNotFoundError:
        return False


needs_stockfish = pytest.mark.skipif(not stockfish_available(), reason="Stockfish not installed")


# --- fixtures: hand-built move data in the shape returned by /api/engine-analysis ---

def analysis(fen: str, best_move: str, evaluation: str, line: str = "") -> dict:
    return {"fen": fen, "best_move": best_move, "evaluation": evaluation, "depth": 20, "line": line}


# 2. Ba6?? in the Open Game: the bishop is hanging to b7 and the knight.
HUNG_BISHOP = {
    "ply": 2,
    "san": "Ba6",
    "move_classification": "Blunder",
    "move_delta": 30.0,
    "before_move_analysis": analysis(
        "rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2", "g1f3 (Nf3)", "+0.30 pawns"
    ),
    "after_move_analysis": analysis(
        "rnbqkbnr/pppp1ppp/B7/4p3/4P3/8/PPPP1PPP/RNBQK1NR b KQkq - 1 2", "b7a6 (bxa6)", "-3.20 pawns"
    ),
}

# Scholar's mate available (Qxf7#) but White plays d3.
MISSED_MATE = {
    "ply": 6,
    "san": "d3",
    "move_classification": "Blunder",
    "move_delta": 45.0,
    "before_move_analysis": analysis(
        "r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4", "h5f7 (Qxf7#)", "Mate in 1 moves"
    ),
    "after_move_analysis": analysis(
        "r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/3P4/PPP2PPP/RNB1K1NR b KQkq - 0 4", "f6h5 (Nxh5)", "-6.00 pawns"
    ),
}

GOOD_MOVE = {
    "ply": 0,
    "san": "e4",
    "move_classification": "Best Move",
    "move_delta": 0.0,
    "before_move_analysis": analysis(chess.STARTING_FEN, "e2e4 (e4)", "+0.30 pawns"),
    "after_move_analysis": analysis(
        "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1", "e7e5 (e5)", "+0.30 pawns"
    ),
}


# --- report service ---

def test_move_accuracy_bounds():
    assert move_accuracy(0) == pytest.approx(100.0, abs=0.1)
    assert move_accuracy(30) < 30
    assert move_accuracy(100) == 0.0


def test_game_phase():
    assert game_phase(chess.Board()) == "opening"
    assert game_phase(chess.Board("8/8/4k3/8/8/4K3/R7/r7 w - - 0 40")) == "endgame"
    middlegame = chess.Board()
    middlegame.fullmove_number = 20
    assert game_phase(middlegame) == "middlegame"


def test_error_tags_hung_piece():
    tags = error_tags(HUNG_BISHOP)
    assert "hung_piece" in tags
    assert "walked_into_tactic" in tags


def test_error_tags_missed_mate():
    assert "missed_mate" in error_tags(MISSED_MATE)


def test_compute_game_stats_and_prompt():
    stats = compute_game_stats([GOOD_MOVE, HUNG_BISHOP, MISSED_MATE], "white", total_user_moves=4)

    assert stats["analysed_moves"] == 3
    assert stats["total_user_moves"] == 4
    assert stats["classification_counts"]["Blunder"] == 2
    assert stats["phases"]["opening"]["blunders"] == 2
    assert [km["san"] for km in stats["key_moments"]] == ["d3", "Ba6"]
    assert stats["error_tags"]["missed_mate"] == 1

    prompt = generate_report_prompt(stats, "0-1", "resignation", pgn="1. e4 e5", lenient_plies=[2], language="en")
    for section in ("An overall assessment", "The opening and its theory", "The user's strengths", "What to improve",
                    "Training guidance", "The key moments"):
        assert section in prompt
    assert "missed a forced mate" in prompt
    assert "on move 2 the engine deliberately did not punish" in prompt

    # The prompt is written once, in English: only the language of the answer changes.
    assert "write your whole answer in English" in prompt
    portuguese = generate_report_prompt(stats, "0-1", "resignation", pgn="1. e4 e5", lenient_plies=[2], language="pt")
    assert portuguese == prompt.replace("in English", "in Brazilian Portuguese")


# --- lenient engine ---

def candidate(move: str, cp: int) -> dict:
    return {"pv": [chess.Move.from_uci(move)], "score": chess.engine.PovScore(chess.engine.Cp(cp), chess.WHITE)}


def test_lenient_plays_best_when_not_crushing():
    move, grace = choose_lenient_move(chess.Board(), [candidate("e2e4", 30), candidate("d2d4", 25)])
    assert move.uci() == "e2e4" and not grace


def test_lenient_skips_crushing_move():
    move, grace = choose_lenient_move(
        chess.Board(), [candidate("e2e4", 900), candidate("d2d4", 150), candidate("g1f3", 100)]
    )
    assert move.uci() == "d2d4" and grace


def test_lenient_never_picks_a_losing_move():
    # Only one sound move (e.g. a forced recapture): the engine must play it.
    move, grace = choose_lenient_move(chess.Board(), [candidate("e2e4", 900), candidate("d2d4", -300)])
    assert move.uci() == "e2e4" and not grace


@needs_stockfish
def test_engine_spares_early_queen_blunder():
    # 1. e4 d6 2. Qg4?? — Bxg4 wins the queen.
    fen = "rnbqkbnr/ppp1pppp/3p4/8/4P1Q1/8/PPPP1PPP/RNB1KBNR b KQkq - 1 2"

    full_strength_move, grace = get_engine_move(fen, min_depth=14)
    assert full_strength_move == "c8g4" and not grace

    lenient_move, grace = get_engine_move(fen, min_depth=14, training=True)
    assert lenient_move != "c8g4" and grace


def test_engine_move_rejects_invalid_fen():
    with pytest.raises(ValueError):
        get_engine_move("not a fen")


# --- API ---

@needs_stockfish
def test_engine_endpoints():
    from fastapi.testclient import TestClient
    from app.main import app

    client = TestClient(app)
    position = client.post("/api/engine/position", json={"fen": chess.STARTING_FEN})
    assert position.status_code == 200
    assert {"fen", "best_move", "evaluation", "depth", "line"} <= position.json().keys()

    analysis = client.post("/api/engine/analysis", json={"fen": chess.STARTING_FEN, "move": "e2e4"})
    assert analysis.status_code == 200
    assert analysis.json()["move_classification"]

    move = client.post("/api/engine/move", json={"fen": chess.STARTING_FEN, "training": True})
    assert move.status_code == 200
    assert chess.Move.from_uci(move.json()["engine_move"]) in chess.Board().legal_moves

    assert client.post("/api/engine/position", json={"fen": "not a fen"}).status_code == 400
    assert client.post("/api/engine/analysis", json={"fen": chess.STARTING_FEN, "move": "e2e5"}).status_code == 400


def test_game_stats_endpoint():
    from fastapi.testclient import TestClient
    from app.main import app

    client = TestClient(app)
    response = client.post(
        "/api/report/stats",
        json={"user_color": "white", "pgn": "1. e4 e5 2. Ba6 bxa6", "moves": [GOOD_MOVE, HUNG_BISHOP]},
    )
    assert response.status_code == 200
    stats = response.json()["stats"]
    assert stats["classification_counts"]["Blunder"] == 1
    assert stats["opening"]["eco"] == "C20"

    response = client.post("/api/report/stats", json={"user_color": "white", "moves": []})
    assert response.status_code == 400


def test_game_report_endpoint():
    from fastapi.testclient import TestClient
    from app.main import app

    client = TestClient(app)
    stats = client.post(
        "/api/report/stats", json={"user_color": "white", "moves": [GOOD_MOVE, HUNG_BISHOP]}
    ).json()["stats"]
    game = {"stats": stats, "result": "0-1", "termination": "resignation"}

    response = client.post("/api/coach/report", json={**game, "provider": "prompt"}, headers={"Accept-Language": "en"})
    assert response.status_code == 200
    assert "Training guidance" in response.json()["text"]

    # The language comes with each request; without one (or an unknown one), Portuguese.
    for headers in ({"Accept-Language": "pt-BR,pt;q=0.9"}, {}, {"Accept-Language": "fr"}):
        text = client.post("/api/coach/report", json={**game, "provider": "prompt"}, headers=headers).json()["text"]
        assert "Training guidance" in text and "write your whole answer in Brazilian Portuguese" in text
        # The system prompt states the language too, headings included.
        assert "Write every answer entirely in Brazilian Portuguese, headings" in text

    # Same errors as the other coach endpoints: the stats were already delivered by /api/report/stats.
    response = client.post("/api/coach/report", json={**game, "provider": "gemini"})
    assert response.status_code == 400

    response = client.post("/api/coach/report", json={**game, "stats": {}, "provider": "prompt"})
    assert response.status_code == 400


# --- engine variety ---

def test_varied_move_picks_among_near_equal_moves():
    board = chess.Board()
    candidates = [candidate("e2e4", 30), candidate("d2d4", 25), candidate("c2c4", 20), candidate("a2a4", -60)]
    picks = {choose_varied_move(board, candidates, random.Random(seed)).uci() for seed in range(50)}
    assert picks == {"e2e4", "d2d4", "c2c4"}


def test_varied_move_narrow_margin_after_opening():
    board = chess.Board()
    board.fullmove_number = 30
    candidates = [candidate("e2e4", 30), candidate("d2d4", -10)]  # ~3.7% apart: beyond the late-game margin
    picks = {choose_varied_move(board, candidates, random.Random(seed)).uci() for seed in range(20)}
    assert picks == {"e2e4"}


def test_varied_move_always_plays_forced_mate():
    board = chess.Board()
    mate = {"pv": [chess.Move.from_uci("e2e4")], "score": chess.engine.PovScore(chess.engine.Mate(2), chess.WHITE)}
    picks = {choose_varied_move(board, [mate, candidate("d2d4", 2000)], random.Random(seed)).uci() for seed in range(20)}
    assert picks == {"e2e4"}


# --- openings ---

def test_identify_opening_user_left_theory():
    opening = identify_opening("1. e4 e5 2. Ba6 bxa6", "white")
    assert opening["eco"] == "C20"
    assert opening["deviation"]["by"] == "user"
    assert opening["deviation"]["kind"] == "left_theory"
    assert opening["deviation"]["theory_moves"][0] == "Nf3"


def test_identify_opening_follows_named_line():
    opening = identify_opening("1. d4 Nf6 2. c4 e6 3. Nc3 Bb4", "black")
    assert opening["name"] == "Nimzo-Indian Defense"
    assert opening["deviation"] is None


def test_identify_opening_non_standard_start():
    pgn = '[SetUp "1"]\n[FEN "8/8/4k3/8/8/4K3/R7/r7 w - - 0 40"]\n\n40. Ra3'
    assert identify_opening(pgn, "white") is None


def test_report_prompt_includes_opening_section():
    stats = compute_game_stats([GOOD_MOVE, HUNG_BISHOP, MISSED_MATE], "white")
    stats["opening"] = identify_opening("1. e4 e5 2. Ba6 bxa6", "white")
    prompt = generate_report_prompt(stats, "0-1", "resignation", imported=True, language="en")
    assert "The opening and its theory" in prompt
    assert "C20 King's Pawn Game" in prompt
    assert "Left theory at move 2. Ba6, played by the user" in prompt
    assert "imported from a PGN" in prompt


# --- per-move coach ---

def test_semantic_prompt_for_opponent_move():
    from app.prompts import generate_prompt

    move_analysis = HUNG_BISHOP  # a Blunder losing 30% win chance

    user_prompt = generate_prompt(move_analysis, language="en")
    assert "OPPONENT" not in user_prompt and "BEFORE USER MOVE" in user_prompt

    opponent_prompt = generate_prompt(move_analysis, mover="opponent", language="en")
    assert "played by their OPPONENT" in opponent_prompt
    assert "BEFORE OPPONENT MOVE" in opponent_prompt
    assert "System Classification of the opponent's move: Blunder" in opponent_prompt

    # In Portuguese, the same prompt asking for an answer in Portuguese.
    portuguese = generate_prompt(move_analysis, mover="opponent", language="pt")
    assert portuguese == opponent_prompt.replace("in English", "in Brazilian Portuguese")


# --- PGN notation in prompts (the interface links these moves) ---

def test_pgn_move_numbers_the_best_move():
    assert pgn_move(chess.STARTING_FEN, "e2e4 (e4)") == "1. e4"
    assert pgn_move(HUNG_BISHOP["after_move_analysis"]["fen"], "b7a6 (bxa6)") == "2... bxa6"
    assert pgn_move(chess.STARTING_FEN, "e2e5 (e5)") is None  # not legal there
    assert pgn_move(chess.STARTING_FEN, "None") is None


def test_played_move_from_the_two_positions():
    before, after = HUNG_BISHOP["before_move_analysis"]["fen"], HUNG_BISHOP["after_move_analysis"]["fen"]
    assert played_move(before, after) == "2. Ba6"
    assert played_move(GOOD_MOVE["before_move_analysis"]["fen"], GOOD_MOVE["after_move_analysis"]["fen"]) == "1. e4"
    assert played_move(before, before) is None
    assert played_move("not a fen", after) is None


def test_semantic_prompts_ask_for_pgn_notation():
    from app.prompts import generate_prompt

    move_prompt = generate_prompt(HUNG_BISHOP, language="en")
    assert "PGN notation" in move_prompt
    assert "Move played by the user: 2. Ba6" in move_prompt
    assert "Suggested best move: 2. Nf3" in move_prompt
    assert "Suggested best move: 2... bxa6" in move_prompt
    assert "Move played by the opponent: 2. Ba6" in generate_prompt(HUNG_BISHOP, mover="opponent", language="en")

    stats = compute_game_stats([HUNG_BISHOP, MISSED_MATE, GOOD_MOVE], "white")
    report_prompt = generate_report_prompt(stats, result="0-1", termination="resignation", language="en")
    assert "PGN notation" in report_prompt
    assert "Best move: 4. Qxf7#" in report_prompt

    # Whatever the answer's language, the moves stay in PGN with English letters, so they become links.
    assert "PGN notation with English piece letters" in generate_prompt(HUNG_BISHOP, language="pt")


# --- a game the user studies rather than played ---

BEFORE_E5 = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1"
AFTER_E5 = "rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2"

def test_studied_game_report_is_neutral_and_covers_both_players():
    white = compute_game_stats([GOOD_MOVE, HUNG_BISHOP, MISSED_MATE], "white", total_user_moves=4)
    black = {**compute_game_stats([GOOD_MOVE], "black", total_user_moves=4), "key_moments": []}
    study = {"white": "Anderssen", "black": "Kieseritzky"}
    # The side given first does not matter: White's data come first.
    prompt = generate_report_prompt(black, "1-0", "imported game", imported=True, language="en", study=study, opponent_stats=white)

    assert "a game between Anderssen (White) and Kieseritzky (Black); the user did not play it" in prompt
    assert "do not grade the players, estimate their level or judge their performance" in prompt
    for section in ("The game in brief", "The plans of each side", "The turning points", "Lessons for the user"):
        assert section in prompt
    # Each player's data, in their own block.
    white_block = prompt.index("=== THE MOVES OF ANDERSSEN (WHITE)")
    black_block = prompt.index("=== THE MOVES OF KIESERITZKY (BLACK)")
    assert white_block < prompt.index("missed a forced mate") < black_block
    assert "None: Kieseritzky (Black) made no inaccuracies, mistakes or blunders." in prompt[black_block:]
    # Not a report on one player's performance, nor on the user's game.
    for assessment in ("the user's level", "User played", "Training guidance", "strengths", "What to improve"):
        assert assessment not in prompt

    # One side without stats: the report says so instead of making claims about it.
    alone = generate_report_prompt(white, "1-0", "imported game", imported=True, language="en", study={"white": None})
    assert "a game between the White player and the Black player" in alone
    assert "The moves of the Black player were not analysed" in alone


def test_studied_game_endpoints():
    from fastapi.testclient import TestClient
    from app.main import app

    client = TestClient(app)
    stats = client.post("/api/report/stats", json={"user_color": "white", "moves": [GOOD_MOVE, HUNG_BISHOP]}).json()["stats"]
    study = {"white": "  Morphy ", "black": "Duke Karl / Count Isouard"}
    black_stats = client.post("/api/report/stats", json={"user_color": "black", "moves": [GOOD_MOVE]}).json()["stats"]
    report = client.post(
        "/api/coach/report",
        json={"stats": stats, "opponent_stats": black_stats, "result": "1-0", "termination": "checkmate", "imported": True,
              "study": study, "provider": "prompt"},
    ).json()["text"]
    assert "=== THE MOVES OF MORPHY (WHITE)" in report and "=== THE MOVES OF DUKE KARL / COUNT ISOUARD (BLACK)" in report
    assert "Lessons for the user" in report

    # Without a study, the other side's stats are ignored: the report is on the user's own game.
    own = client.post(
        "/api/coach/report",
        json={"stats": stats, "opponent_stats": black_stats, "result": "1-0", "termination": "checkmate", "provider": "prompt"},
    ).json()["text"]
    assert "Training guidance" in own and "THE MOVES OF" not in own

    # A move is named from the position: here Black's, whatever `mover` says.
    move = {
        "before_move_analysis": {"fen": BEFORE_E5, "best_move": "e7e5 (e5)", "evaluation": "+0.3", "depth": 20, "line": "1... e5"},
        "after_move_analysis": {"fen": AFTER_E5, "best_move": "g1f3 (Nf3)", "evaluation": "+0.3", "depth": 20, "line": "2. Nf3"},
        "move_classification": "Best Move",
        "move_delta": 0.0,
    }
    text = client.post("/api/coach/move", json={"move_analysis": move, "study": study, "provider": "prompt"}).json()["text"]
    assert "Explain the move Duke Karl / Count Isouard (Black) played" in text
    assert "Move played by Duke Karl / Count Isouard (Black): 1... e5" in text
    assert "the user did not play it" in text and "OPPONENT" not in text

    # Names are short.
    too_long = client.post("/api/coach/move", json={"move_analysis": move, "study": {"white": "x" * 101}, "provider": "prompt"})
    assert too_long.status_code == 422
