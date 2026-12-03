"""Where the backend's files are. Every module takes its paths from here instead of working them out from
its own location, so moving a module does not move the files it reads."""

from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]

# This machine's state, created on first use and kept out of git: the SQLite database (unless
# DATABASE_URL picks another one) and the key that encrypts saved API keys (unless ENCRYPTION_KEY is set).
DATA_DIR = BACKEND_DIR / "data"
DATABASE_FILE = DATA_DIR / "chess_trainer.db"
ENCRYPTION_KEY_FILE = DATA_DIR / "encryption.key"

# Files that are part of the project (versioned), apart from this machine's data.
RESOURCES_DIR = BACKEND_DIR / "resources"
# The Lichess openings dataset (CC0).
OPENINGS_FILE = RESOURCES_DIR / "openings.tsv"

# Where a Stockfish binary bundled with the project goes (git-ignored); STOCKFISH_PATH or a system install
# work too.
STOCKFISH_DIR = BACKEND_DIR / "stockfish"
