"""The strategic facts of a position and the moves a text names (the coached game)."""

from app.services.position_service import move_mentions, strategic_features, without_move_mentions

# 1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 — White to move.
ITALIAN = "r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4"
# White pawns on a2, b2, d4 (isolated), f2, g2, h2; the e-file has no pawns at all.
ISOLATED = "r3k2r/pp3ppp/2n1b3/8/3P4/2N2N2/PP3PPP/R3K2R b KQkq - 0 12"


def test_development_centre_and_kings_in_the_opening():
    features = strategic_features(ITALIAN, "white")
    assert features["phase"] == "opening" and features["to_move"] == "white"
    assert features["material_balance_for_player"] == 0
    assert features["development"]["white"]["minor_pieces_at_home"] == ["b1", "c1"]
    assert features["development"]["black"]["minor_pieces_at_home"] == ["c8", "g8"]
    assert features["kings"]["white"]["can_still_castle"] and not features["kings"]["white"]["castled"]
    assert features["centre"]["white"]["pawns_in_centre"] == ["e4"]


def test_pawn_structure_and_files():
    features = strategic_features(ISOLATED, "black")
    assert features["player"] == "black"
    assert "d4" in features["pawns"]["white"]["isolated"]
    assert "e" in features["files"]["open"]
    assert "d" in features["files"]["half_open"]["black"]
    assert features["pawns"]["white"]["islands"] == 3  # a-b, d, f-h


def test_move_mentions_finds_the_side_to_moves_moves_only():
    # White to move: Nc3, O-O and d3 are legal; ...Nf6 is Black's.
    assert move_mentions("You could play Nc3 or castle with O-O.", ITALIAN) == {"Nc3", "O-O"}
    assert move_mentions("Black's last move 3... Bc5 eyes f2.", ITALIAN) == set()
    # A square name is not a move unless numbered as one.
    assert move_mentions("The e4 pawn controls d5.", ITALIAN) == set()
    assert move_mentions("Consider 4. d3 next.", ITALIAN) == {"d3"}
    # The opponent's last move is allowed even when the player has a move written the same way.
    assert move_mentions("After Nc3 the knight...", ITALIAN, allowed={"Nc3"}) == set()


def test_sentences_with_hints_are_removed_keeping_the_markdown():
    text = "**Plan**: develop the queenside.\nA good idea is Nc3. Keep the king safe.\n- The centre is balanced."
    assert without_move_mentions(text, ITALIAN) == (
        "**Plan**: develop the queenside.\nKeep the king safe.\n- The centre is balanced."
    )
