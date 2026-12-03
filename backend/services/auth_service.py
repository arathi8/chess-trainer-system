import hashlib
import secrets
from datetime import timedelta
from typing import Annotated, Optional

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerifyMismatchError
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from database import get_db
from models import AuthSession, User, utcnow

SESSION_TTL = timedelta(days=30)

_hasher = PasswordHasher()
# Checked when the email is unknown, so that login takes as long either way.
_DUMMY_HASH = _hasher.hash("password-for-constant-time-login")

_bearer = HTTPBearer(auto_error=False)


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password_hash: str, password: str) -> bool:
    try:
        return _hasher.verify(password_hash, password)
    except (VerifyMismatchError, InvalidHashError):
        return False


def authenticate(db: Session, email: str, password: str) -> Optional[User]:
    """Returns the user when the email and password match, otherwise None."""
    user = db.scalar(select(User).where(User.email == email.lower()))
    if user is None:
        verify_password(_DUMMY_HASH, password)
        return None
    if not verify_password(user.password_hash, password):
        return None
    if _hasher.check_needs_rehash(user.password_hash):
        user.password_hash = hash_password(password)
        db.commit()
    return user


def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def create_session(db: Session, user: User) -> str:
    """Opens a login for the user and returns its token, which is not recoverable later."""
    now = utcnow()
    db.execute(delete(AuthSession).where(AuthSession.expires_at < now))
    token = secrets.token_urlsafe(32)
    db.add(AuthSession(user_id=user.id, token_hash=_hash_token(token), expires_at=now + SESSION_TTL))
    db.commit()
    return token


def _find_session(db: Session, credentials: Optional[HTTPAuthorizationCredentials]) -> Optional[AuthSession]:
    if credentials is None:
        return None
    return db.scalar(
        select(AuthSession).where(
            AuthSession.token_hash == _hash_token(credentials.credentials),
            AuthSession.expires_at > utcnow(),
        )
    )


def get_current_session(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(_bearer),
    db: Session = Depends(get_db),
) -> AuthSession:
    """FastAPI dependency: the valid login behind the request's bearer token, or 401."""
    session = _find_session(db, credentials)
    if session is None:
        raise HTTPException(
            status_code=401,
            detail="Não autenticado.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return session


def get_optional_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(_bearer),
    db: Session = Depends(get_db),
) -> Optional[User]:
    """FastAPI dependency: the logged-in user, or None for anonymous (or expired) requests."""
    session = _find_session(db, credentials)
    return session.user if session else None


def get_current_user(session: AuthSession = Depends(get_current_session)) -> User:
    return session.user


# For endpoints open to everyone that use the logged-in user when there is one.
OptionalUser = Annotated[Optional[User], Depends(get_optional_user)]
