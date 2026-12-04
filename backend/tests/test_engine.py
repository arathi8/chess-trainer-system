"""Finding the Stockfish executable."""

import pytest

from app.services import engine_service


def test_the_bundled_binary_is_found_in_backend_stockfish(tmp_path, monkeypatch):
    binary = tmp_path / "stockfish"
    binary.write_text("")
    monkeypatch.delenv("STOCKFISH_PATH", raising=False)
    monkeypatch.setattr(engine_service, "STOCKFISH_DIR", tmp_path)
    assert engine_service.find_stockfish() == str(binary)


def test_the_bundled_folder_is_backend_stockfish():
    backend_dir = engine_service.STOCKFISH_DIR.parent
    assert (backend_dir / "requirements.txt").is_file()


def test_stockfish_path_must_point_to_a_file(tmp_path, monkeypatch):
    monkeypatch.setenv("STOCKFISH_PATH", str(tmp_path / "missing"))
    with pytest.raises(FileNotFoundError):
        engine_service.find_stockfish()
