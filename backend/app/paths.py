"""Where the backend's files are. Every module takes its paths from here instead of working them out from
its own location, so moving a module does not move the files it reads."""

from pathlib import Path

APP_DIR = Path(__file__).resolve().parent
BACKEND_DIR = APP_DIR.parent

# This machine's state, created on first use and kept out of git: the SQLite database (unless
# DATABASE_URL picks another one) and the key that encrypts saved API keys (unless ENCRYPTION_KEY is set).
DATA_DIR = BACKEND_DIR / "data"
DATABASE_FILE = DATA_DIR / "chess_trainer.db"
ENCRYPTION_KEY_FILE = DATA_DIR / "encryption.key"

# Files the application ships with (versioned), inside its package, apart from this machine's data.
RESOURCES_DIR = APP_DIR / "resources"
# The Lichess openings dataset (CC0).
OPENINGS_FILE = RESOURCES_DIR / "openings.tsv"
# Famous games (public domain) the learning path suggests studying, with their category and theme.
FAMOUS_GAMES_FILE = RESOURCES_DIR / "famous_games.pgn"

# Where a Stockfish binary bundled with the project goes (git-ignored); STOCKFISH_PATH or a system install
# work too.
STOCKFISH_DIR = BACKEND_DIR / "stockfish"
