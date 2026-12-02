"""Encryption at rest for secrets kept in the database (users' LLM API keys).

The Fernet key comes from the ENCRYPTION_KEY environment variable. Without it, one is generated on
first use and kept in data/encryption.key (git-ignored, owner-only permissions). Whoever has both
the database and that key can read the secrets, so keep them apart in production.
Generate a key with: python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
"""
import logging
import os
import threading
from pathlib import Path
from typing import Optional

from cryptography.fernet import Fernet, InvalidToken

logger = logging.getLogger(__name__)

KEY_FILE = Path(__file__).parent.parent / "data" / "encryption.key"

_lock = threading.Lock()
_fernet: Optional[Fernet] = None


def _load_key() -> bytes:
    from_env = os.environ.get("ENCRYPTION_KEY")
    if from_env:
        return from_env.strip().encode()

    KEY_FILE.parent.mkdir(parents=True, exist_ok=True)
    try:
        # O_EXCL: if two workers start together, only one creates the key and the other reads it.
        fd = os.open(KEY_FILE, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    except FileExistsError:
        return KEY_FILE.read_bytes().strip()
    key = Fernet.generate_key()
    with os.fdopen(fd, "wb") as f:
        f.write(key)
    return key


def _get_fernet() -> Fernet:
    global _fernet
    with _lock:
        if _fernet is None:
            _fernet = Fernet(_load_key())
        return _fernet


def encrypt(plaintext: str) -> str:
    return _get_fernet().encrypt(plaintext.encode()).decode()


def decrypt(token: str) -> Optional[str]:
    """The original text, or None when the token was made with a different key."""
    try:
        return _get_fernet().decrypt(token.encode()).decode()
    except InvalidToken:
        logger.warning("Could not decrypt a stored secret: the encryption key has changed.")
        return None
