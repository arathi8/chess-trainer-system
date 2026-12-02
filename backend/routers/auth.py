from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from database import get_db
from models import AuthSession, User
from schemas import AuthResponse, LoginRequest, RegisterRequest
from services import presence_service
from services.auth_service import (
    authenticate,
    create_session,
    get_current_session,
    hash_password,
)

router = APIRouter(prefix="/api/auth", tags=["auth"])

EMAIL_TAKEN = "Este email já está cadastrado."
USERNAME_TAKEN = "Este nome de jogador já está em uso."


@router.post("/register", response_model=AuthResponse, status_code=201)
def register(payload: RegisterRequest, db: Session = Depends(get_db)):
    """Creates the account and logs it in."""
    email = payload.email.lower()
    if db.scalar(select(User.id).where(User.email == email)) is not None:
        raise HTTPException(status_code=409, detail=EMAIL_TAKEN)
    if db.scalar(select(User.id).where(func.lower(User.username) == payload.username.lower())) is not None:
        raise HTTPException(status_code=409, detail=USERNAME_TAKEN)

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
        raise HTTPException(status_code=409, detail="Email ou nome de jogador já cadastrado.")

    return AuthResponse(token=create_session(db, user), user=user)


@router.post("/login", response_model=AuthResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    user = authenticate(db, payload.email, payload.password)
    if user is None:
        # Same message for an unknown email and a wrong password.
        raise HTTPException(status_code=401, detail="Email ou senha inválidos.")
    return AuthResponse(token=create_session(db, user), user=user)


@router.post("/logout", status_code=204)
def logout(session: AuthSession = Depends(get_current_session), db: Session = Depends(get_db)):
    """Ends the login that made the request, and shows the user as offline to their friends."""
    presence_service.clear(db, session.user_id)
    db.delete(session)
    db.commit()
    return Response(status_code=204)
