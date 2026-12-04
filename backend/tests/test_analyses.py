"""Saved analyses: what was worked out on a game (engine analyses, stats, coach texts) opens again as it was."""

from conftest import register

PGN = '[Event "Chess Trainer"]\n[White "ana"]\n[Black "Stockfish"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 Nc6 1-0'


def position(fen: str = "8/8/8/8/8/8/8/8 w - - 0 1", evaluation: str = "+0.30 pawns") -> dict:
    return {"fen": fen, "best_move": "e2e4 (e4)", "evaluation": evaluation, "depth": 20, "line": "e2e4"}


def move(path: str, classification: str = "Best Move") -> dict:
    return {
        "path": path,
        "analysis": {
            "before_move_analysis": position(),
            "after_move_analysis": position(evaluation="+0.25 pawns"),
            "move_classification": classification,
            "move_delta": 1.5,
        },
    }


def own_game(api, headers) -> int:
    return api.post("/api/users/me/games", json={"pgn": PGN}, headers=headers).json()["id"]


def open_own(api, headers, game_id: int, color: str = "white") -> dict:
    response = api.post(
        "/api/users/me/analyses", json={"source": "own", "ref": str(game_id), "user_color": color}, headers=headers
    )
    assert response.status_code == 200, response.text
    return response.json()


def test_opening_a_game_creates_an_empty_analysis_once(api):
    headers = register(api, "ana")
    game_id = own_game(api, headers)

    first = open_own(api, headers, game_id)
    assert (first["moves"], first["stats"], first["texts"]) == ([], None, [])
    assert first["game_id"] == game_id and first["pgn"] == PGN

    again = open_own(api, headers, game_id)
    assert again["id"] == first["id"]
    # The history tells which games have an analysis.
    assert api.get("/api/users/me/games", headers=headers).json()[0]["has_analysis"] is True


def test_engine_results_are_merged_by_move(api):
    headers = register(api, "ana")
    analysis = open_own(api, headers, own_game(api, headers))
    url = f"/api/users/me/analyses/{analysis['id']}/engine"

    stats = {"accuracy": 91.2, "analysed_moves": 2}
    context = {"result": "1-0", "termination": "resignation", "lenient_plies": [2], "imported": False}
    assert api.put(url, json={"moves": [move("e2e4"), move("e2e4 e7e5")], "stats": stats, "report_context": context}, headers=headers).status_code == 204
    # A variation and a new analysis of e4; the stats are left out, so they are kept.
    assert api.put(url, json={"moves": [move("e2e4", "Good Move"), move("d2d4")]}, headers=headers).status_code == 204

    saved = api.get(f"/api/users/me/analyses/{analysis['id']}", headers=headers).json()
    by_path = {m["path"]: m["analysis"]["move_classification"] for m in saved["moves"]}
    assert by_path == {"e2e4": "Good Move", "d2d4": "Best Move", "e2e4 e7e5": "Best Move"}
    assert [m["path"] for m in saved["moves"]][-1] == "e2e4 e7e5"  # the game's moves before deeper ones
    assert saved["stats"] == stats and saved["report_context"] == context
    assert saved["analysed_moves"] == 3 and saved["has_stats"] is True


def test_coach_texts_are_kept_per_move_and_language(api):
    headers = register(api, "ana")
    analysis = open_own(api, headers, own_game(api, headers))
    url = f"/api/users/me/analyses/{analysis['id']}/texts"

    for body in (
        {"kind": "report", "language": "pt", "text": "Relatório"},
        {"kind": "report", "language": "en", "text": "Report"},
        {"kind": "move", "target": "e2e4", "language": "pt", "text": "Bom lance"},
        {"kind": "move", "target": "e2e4", "language": "pt", "text": "Ótimo lance"},  # asked again: replaces it
        {"kind": "position", "target": "e2e4 e7e5", "language": "pt", "text": "Centro aberto"},
    ):
        assert api.put(url, json=body, headers=headers).status_code == 204, body

    saved = api.get(f"/api/users/me/analyses/{analysis['id']}", headers=headers).json()
    texts = {(t["kind"], t["target"], t["language"]): t["text"] for t in saved["texts"]}
    assert texts == {
        ("report", "", "pt"): "Relatório",
        ("report", "", "en"): "Report",
        ("move", "e2e4", "pt"): "Ótimo lance",
        ("position", "e2e4 e7e5", "pt"): "Centro aberto",
    }
    assert saved["has_report"] is True


def test_a_text_must_point_at_what_it_is_about(api):
    headers = register(api, "ana")
    analysis = open_own(api, headers, own_game(api, headers))
    url = f"/api/users/me/analyses/{analysis['id']}/texts"
    assert api.put(url, json={"kind": "report", "target": "e2e4", "language": "pt", "text": "x"}, headers=headers).status_code == 422
    assert api.put(url, json={"kind": "move", "language": "pt", "text": "x"}, headers=headers).status_code == 422
    assert api.put(url, json={"kind": "move", "target": "Nf3", "language": "pt", "text": "x"}, headers=headers).status_code == 422


def test_an_imported_game_is_found_again_by_its_moves_and_headers(api):
    headers = register(api, "ana")
    imported = '[White "Carlsen"]\n[Black "Nakamura"]\n\n1. e4 e5 2. Nf3 *'
    respaced = '[White "Carlsen"]\n[Black "Nakamura"]\n\n1.e4 {a comment} e5\n2.Nf3 *'
    other_players = '[White "Kasparov"]\n[Black "Nakamura"]\n\n1. e4 e5 2. Nf3 *'

    def open_imported(pgn: str, color: str = "white", study: bool = True) -> dict:
        body = {"source": "imported", "pgn": pgn, "user_color": color, "study": study}
        response = api.post("/api/users/me/analyses", json=body, headers=headers)
        assert response.status_code == 200, response.text
        return response.json()

    first = open_imported(imported)
    assert open_imported(respaced)["id"] == first["id"]
    assert open_imported(other_players)["id"] != first["id"]
    # Another point of view on the same game has stats and texts of its own.
    assert open_imported(imported, color="black", study=False)["id"] != first["id"]

    bad = api.post("/api/users/me/analyses", json={"source": "imported", "pgn": "1. e4 e4", "user_color": "white"}, headers=headers)
    assert bad.status_code == 400 and bad.json()["code"] == "invalid_pgn"
    missing = api.post("/api/users/me/analyses", json={"source": "imported", "user_color": "white"}, headers=headers)
    assert missing.status_code == 400


def test_a_famous_game_uses_the_platforms_copy(api):
    from app.services.famous_games_service import famous_games

    headers = register(api, "ana")
    famous = famous_games()[0]
    body = {"source": "famous", "ref": famous["id"], "user_color": "white", "study": True}
    analysis = api.post("/api/users/me/analyses", json=body, headers=headers).json()
    assert analysis["pgn"] == famous["pgn"] and analysis["name"] == famous["name"]

    unknown = api.post("/api/users/me/analyses", json={**body, "ref": "no-such-game"}, headers=headers)
    assert unknown.status_code == 404 and unknown.json()["code"] == "game_not_found"


def test_the_list_filters_by_source(api):
    from app.services.famous_games_service import famous_games

    headers = register(api, "ana")
    open_own(api, headers, own_game(api, headers))
    api.post("/api/users/me/analyses", json={"source": "imported", "pgn": "1. d4 d5 *", "user_color": "white"}, headers=headers)
    api.post(
        "/api/users/me/analyses",
        json={"source": "famous", "ref": famous_games()[0]["id"], "user_color": "white", "study": True},
        headers=headers,
    )

    everything = api.get("/api/users/me/analyses", headers=headers).json()
    assert sorted(a["source"] for a in everything) == ["famous", "imported", "own"]
    studies = api.get("/api/users/me/analyses?source=imported&source=famous", headers=headers).json()
    assert sorted(a["source"] for a in studies) == ["famous", "imported"]


def test_analyses_are_private(api):
    owner = register(api, "ana")
    other = register(api, "bia")
    game_id = own_game(api, owner)
    analysis = open_own(api, owner, game_id)

    # Another user cannot open the owner's game, nor read, write or delete its analysis.
    response = api.post("/api/users/me/analyses", json={"source": "own", "ref": str(game_id), "user_color": "white"}, headers=other)
    assert response.status_code == 404
    url = f"/api/users/me/analyses/{analysis['id']}"
    assert api.get(url, headers=other).status_code == 404
    assert api.put(f"{url}/engine", json={"moves": [move("e2e4")]}, headers=other).status_code == 404
    assert api.put(f"{url}/texts", json={"kind": "report", "language": "pt", "text": "x"}, headers=other).status_code == 404
    assert api.delete(url, headers=other).status_code == 404
    assert api.get("/api/users/me/analyses", headers=other).json() == []
    # Signed out, there is nothing to save to.
    assert api.get("/api/users/me/analyses").status_code == 401


def test_deleting_the_game_deletes_its_analysis(api):
    headers = register(api, "ana")
    game_id = own_game(api, headers)
    analysis = open_own(api, headers, game_id)
    api.put(f"/api/users/me/analyses/{analysis['id']}/texts", json={"kind": "report", "language": "pt", "text": "x"}, headers=headers)

    assert api.delete(f"/api/users/me/games/{game_id}", headers=headers).status_code == 204
    assert api.get(f"/api/users/me/analyses/{analysis['id']}", headers=headers).status_code == 404


def test_deleting_an_analysis_keeps_the_game(api):
    headers = register(api, "ana")
    game_id = own_game(api, headers)
    analysis = open_own(api, headers, game_id)

    assert api.delete(f"/api/users/me/analyses/{analysis['id']}", headers=headers).status_code == 204
    game = api.get(f"/api/users/me/games/{game_id}", headers=headers).json()
    assert game["has_analysis"] is False
