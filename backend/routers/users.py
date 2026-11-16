from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from database import get_db
from models import Game, User, UserLLMSettings, UserPhoto
from schemas import (
    FriendAddRequest,
    GameCreateRequest,
    GameOut,
    LLMSettingsOut,
    LLMSettingsRequest,
    ProfileUpdateRequest,
    UserProfile,
    UserPublic,
)
from services import crypto_service
from services.auth_service import get_current_user
from services.game_service import InvalidPGNError, read_headers, validate_pgn
from services.llm_service import get_provider_options
from services.photo_service import MAX_PHOTO_BYTES, detect_image_type

router = APIRouter(prefix="/api/users/me", tags=["users"])


def _game_out(game: Game) -> GameOut:
    return GameOut(id=game.id, pgn=game.pgn, created_at=game.created_at, **read_headers(game.pgn))


def _get_own_game(db: Session, user: User, game_id: int) -> Game:
    game = db.scalar(select(Game).where(Game.id == game_id, Game.user_id == user.id))
    if game is None:
        raise HTTPException(status_code=404, detail="Partida não encontrada.")
    return game


# --- Profile ---

@router.get("", response_model=UserProfile)
def get_profile(user: User = Depends(get_current_user)):
    return user


@router.patch("", response_model=UserProfile)
def update_profile(
    payload: ProfileUpdateRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    changes = payload.model_dump(exclude_unset=True)
    if any(value is None for value in changes.values()):
        raise HTTPException(status_code=400, detail="Campos enviados não podem ser nulos.")

    new_username = changes.get("username")
    if new_username is not None:
        taken = db.scalar(
            select(User.id).where(func.lower(User.username) == new_username.lower(), User.id != user.id)
        )
        if taken is not None:
            raise HTTPException(status_code=409, detail="Este nome de jogador já está em uso.")

    for field, value in changes.items():
        setattr(user, field, value)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="Este nome de jogador já está em uso.")
    return user


# --- Game history ---

@router.get("/games", response_model=list[GameOut])
def list_games(
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """The user's games, newest first."""
    games = db.scalars(
        select(Game)
        .where(Game.user_id == user.id)
        .order_by(Game.created_at.desc(), Game.id.desc())
        .limit(limit)
        .offset(offset)
    )
    return [_game_out(game) for game in games]


@router.post("/games", response_model=GameOut, status_code=201)
def add_game(
    payload: GameCreateRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        validate_pgn(payload.pgn)
    except InvalidPGNError as e:
        raise HTTPException(status_code=400, detail=str(e))

    game = Game(user_id=user.id, pgn=payload.pgn)
    db.add(game)
    db.commit()
    return _game_out(game)


@router.get("/games/{game_id}", response_model=GameOut)
def get_game(game_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return _game_out(_get_own_game(db, user, game_id))


@router.delete("/games/{game_id}", status_code=204)
def delete_game(game_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    db.delete(_get_own_game(db, user, game_id))
    db.commit()
    return Response(status_code=204)


# --- Friends ---

@router.get("/friends", response_model=list[UserPublic])
def list_friends(user: User = Depends(get_current_user)):
    return user.friends


@router.post("/friends", response_model=UserPublic, status_code=201)
def add_friend(
    payload: FriendAddRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Befriends another user by player name. The friendship is mutual and takes effect at once."""
    friend = db.scalar(select(User).where(func.lower(User.username) == payload.username.lower()))
    if friend is None:
        raise HTTPException(status_code=404, detail="Usuário não encontrado.")
    if friend.id == user.id:
        raise HTTPException(status_code=400, detail="Você não pode adicionar a si mesmo como amigo.")
    if friend in user.friends:
        raise HTTPException(status_code=409, detail="Vocês já são amigos.")

    user.friends.append(friend)
    friend.friends.append(user)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="Vocês já são amigos.")
    return friend


@router.delete("/friends/{friend_id}", status_code=204)
def remove_friend(friend_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    friend = next((f for f in user.friends if f.id == friend_id), None)
    if friend is None:
        raise HTTPException(status_code=404, detail="Amigo não encontrado.")
    user.friends.remove(friend)
    friend.friends.remove(user)
    db.commit()
    return Response(status_code=204)


# --- Photo ---

@router.put("/photo", response_model=UserProfile)
async def set_photo(
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Sets the profile photo. The body is the raw image (JPEG, PNG or WebP), up to 1 MB."""
    too_large = HTTPException(status_code=413, detail="A foto deve ter no máximo 1 MB.")
    declared = request.headers.get("content-length")
    if declared and declared.isdigit() and int(declared) > MAX_PHOTO_BYTES:
        raise too_large

    chunks: list[bytes] = []
    size = 0
    async for chunk in request.stream():
        size += len(chunk)
        if size > MAX_PHOTO_BYTES:
            raise too_large
        chunks.append(chunk)
    data = b"".join(chunks)

    content_type = detect_image_type(data)
    if content_type is None:
        raise HTTPException(status_code=415, detail="Envie uma imagem JPEG, PNG ou WebP.")

    if user.photo is None:
        user.photo = UserPhoto(content_type=content_type, data=data)
    else:
        user.photo.content_type = content_type
        user.photo.data = data
    db.commit()
    return user


@router.get("/photo")
def get_photo(user: User = Depends(get_current_user)):
    if user.photo is None:
        raise HTTPException(status_code=404, detail="Você não tem foto de perfil.")
    return Response(
        content=user.photo.data,
        media_type=user.photo.content_type,
        headers={"X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-cache"},
    )


@router.delete("/photo", status_code=204)
def delete_photo(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    user.photo = None
    db.commit()
    return Response(status_code=204)


# --- LLM settings ---

def _llm_settings_out(row: UserLLMSettings) -> LLMSettingsOut:
    return LLMSettingsOut(
        provider=row.provider,
        model=row.model,
        base_url=row.base_url,
        has_api_key=bool(row.api_key_encrypted),
    )


@router.get("/llm-settings", response_model=Optional[LLMSettingsOut])
def get_llm_settings(user: User = Depends(get_current_user)):
    """The saved LLM settings, or null. The API key itself is never returned."""
    return _llm_settings_out(user.llm_settings) if user.llm_settings else None


@router.put("/llm-settings", response_model=LLMSettingsOut)
def set_llm_settings(
    payload: LLMSettingsRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Saves the settings the coach uses for this user when a request does not carry its own."""
    provider = payload.provider.lower()
    option = get_provider_options()["providers"].get(provider)
    if option is None:
        raise HTTPException(status_code=400, detail="Provedor desconhecido.")
    if payload.base_url and not payload.base_url.lower().startswith(("http://", "https://")):
        raise HTTPException(status_code=400, detail="A URL base deve começar com http:// ou https://.")

    current = user.llm_settings
    new_key = (payload.api_key or "").strip()
    api_key_encrypted: Optional[str] = None
    model, base_url = payload.model, payload.base_url
    if not option["uses_llm"]:
        model, base_url = "", ""
    elif new_key:
        api_key_encrypted = crypto_service.encrypt(new_key)
    elif (
        current is not None
        and current.provider == provider
        and current.api_key_encrypted
        and crypto_service.decrypt(current.api_key_encrypted) is not None
    ):
        api_key_encrypted = current.api_key_encrypted

    if option["requires_api_key"] and api_key_encrypted is None:
        raise HTTPException(status_code=400, detail="Informe a chave de API deste provedor.")

    if current is None:
        current = UserLLMSettings(provider=provider)
        user.llm_settings = current
    current.provider = provider
    current.api_key_encrypted = api_key_encrypted
    current.model = model
    current.base_url = base_url
    db.commit()
    return _llm_settings_out(current)


@router.delete("/llm-settings", status_code=204)
def delete_llm_settings(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    user.llm_settings = None
    db.commit()
    return Response(status_code=204)
