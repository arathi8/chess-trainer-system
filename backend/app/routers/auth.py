from fastapi import APIRouter, Depends, Response
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.database import get_db
from app.database import AuthSession, User
from app.routers.errors import ApiError
from app.schemas import AuthResponse, LoginRequest, RegisterRequest
from app.services import presence_service
from app.services.auth_service import (
    authenticate,
    create_session,
    get_current_session,
    hash_password,
)

router = APIRouter(prefix="/api/auth", tags=["auth"])



@router.post("/register", response_model=AuthResponse, status_code=201)
def register(payload: RegisterRequest, db: Session = Depends(get_db)):
    """Creates the account and logs it in."""
    email = payload.email.lower()
    if db.scalar(select(User.id).where(User.email == email)) is not None:
        raise ApiError(409, "email_taken", "This email is already registered.")
    if db.scalar(select(User.id).where(func.lower(User.username) == payload.username.lower())) is not None:
        raise ApiError(409, "username_taken", "This player name is already in use.")

    user = User(
        username=payload.username,
        real_name=payload.real_name,
        age=payload.age,
        email=email,
        password_hash=hash_password(payload.password),
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        # Someone registered the same email or name between the checks above and the insert.
        db.rollback()
        raise ApiError(409, "account_taken", "Email or player name already registered.")

    return AuthResponse(token=create_session(db, user), user=user)


@router.post("/login", response_model=AuthResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    user = authenticate(db, payload.email, payload.password)
    if user is None:
        # Same message for an unknown email and a wrong password.
        raise ApiError(401, "invalid_credentials", "Invalid email or password.")
    return AuthResponse(token=create_session(db, user), user=user)


@router.post("/logout", status_code=204)
def logout(session: AuthSession = Depends(get_current_session), db: Session = Depends(get_db)):
    """Ends the login that made the request, and shows the user as offline to their friends."""
    presence_service.clear(db, session.user_id)
    db.delete(session)
    db.commit()
    return Response(status_code=204)
