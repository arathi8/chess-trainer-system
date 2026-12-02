from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from database import get_db
from models import FriendRequest, Game, User, UserLLMSettings, UserPhoto
from schemas import (
    FriendAddRequest,
    FriendOut,
    FriendRequestOut,
    FriendRequestsOut,
    GameCreateRequest,
    GameOut,
    LLMSettingsOut,
    LLMSettingsRequest,
    ProfileUpdateRequest,
    UserProfile,
    UserPublic,
)
from services import crypto_service, presence_service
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

ALREADY_FRIENDS = "Vocês já são amigos."


def _friend_out(friend: User, online: bool) -> FriendOut:
    return FriendOut(id=friend.id, username=friend.username, online=online)


def _request_out(friend_request: FriendRequest, other: User) -> FriendRequestOut:
    return FriendRequestOut(id=friend_request.id, user=other, created_at=friend_request.created_at)


@router.post("/presence", status_code=204)
def report_presence(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Heartbeat: the web app calls this every 30 seconds while the user is logged in."""
    presence_service.touch(db, user.id)
    return Response(status_code=204)


@router.get("/friends", response_model=list[FriendOut])
def list_friends(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """The user's friends with their online status, which only friends can see."""
    friends = user.friends
    online = presence_service.online_ids(db, (friend.id for friend in friends))
    return [_friend_out(friend, friend.id in online) for friend in friends]


@router.delete("/friends/{friend_id}", status_code=204)
def remove_friend(friend_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    friend = next((f for f in user.friends if f.id == friend_id), None)
    if friend is None:
        raise HTTPException(status_code=404, detail="Amigo não encontrado.")
    user.friends.remove(friend)
    friend.friends.remove(user)
    db.commit()
    return Response(status_code=204)


@router.get("/friends/requests", response_model=FriendRequestsOut)
def list_friend_requests(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Pending requests: those waiting for the user's answer and those the user sent."""
    rows = db.scalars(
        select(FriendRequest)
        .where(or_(FriendRequest.receiver_id == user.id, FriendRequest.sender_id == user.id))
        .order_by(FriendRequest.created_at.desc(), FriendRequest.id.desc())
    ).all()
    return FriendRequestsOut(
        received=[_request_out(r, r.sender) for r in rows if r.receiver_id == user.id],
        sent=[_request_out(r, r.receiver) for r in rows if r.sender_id == user.id],
    )


@router.post("/friends/requests", response_model=FriendRequestOut, status_code=201)
def send_friend_request(
    payload: FriendAddRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Asks another user, by player name, to be friends. No friendship exists until they accept."""
    target = db.scalar(select(User).where(func.lower(User.username) == payload.username.lower()))
    if target is None:
        raise HTTPException(status_code=404, detail="Usuário não encontrado.")
    if target.id == user.id:
        raise HTTPException(status_code=400, detail="Você não pode adicionar a si mesmo como amigo.")
    if target in user.friends:
        raise HTTPException(status_code=409, detail=ALREADY_FRIENDS)

    existing = db.scalar(
        select(FriendRequest).where(
            or_(
                (FriendRequest.sender_id == user.id) & (FriendRequest.receiver_id == target.id),
                (FriendRequest.sender_id == target.id) & (FriendRequest.receiver_id == user.id),
            )
        )
    )
    if existing is not None:
        if existing.sender_id == user.id:
            raise HTTPException(status_code=409, detail="Você já enviou uma solicitação para este usuário.")
        raise HTTPException(
            status_code=409,
            detail=f"{target.username} já enviou uma solicitação para você. Aceite-a nas solicitações recebidas.",
        )

    friend_request = FriendRequest(sender_id=user.id, receiver_id=target.id)
    db.add(friend_request)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="Você já enviou uma solicitação para este usuário.")
    return _request_out(friend_request, target)


def _get_request_of(db: Session, user: User, request_id: int) -> FriendRequest:
    """A pending request the user is part of, as sender or receiver; anyone else gets a 404."""
    friend_request = db.scalar(
        select(FriendRequest).where(
            FriendRequest.id == request_id,
            or_(FriendRequest.sender_id == user.id, FriendRequest.receiver_id == user.id),
        )
    )
    if friend_request is None:
        raise HTTPException(status_code=404, detail="Solicitação não encontrada.")
    return friend_request


@router.post("/friends/requests/{request_id}/accept", response_model=FriendOut)
def accept_friend_request(
    request_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    """Accepts a request sent to the user. Only now does the (mutual) friendship start."""
    friend_request = _get_request_of(db, user, request_id)
    if friend_request.receiver_id != user.id:
        raise HTTPException(status_code=403, detail="Só quem recebeu a solicitação pode aceitá-la.")

    sender = friend_request.sender
    db.delete(friend_request)
    if sender not in user.friends:
        user.friends.append(sender)
        sender.friends.append(user)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail=ALREADY_FRIENDS)
    return _friend_out(sender, sender.id in presence_service.online_ids(db, [sender.id]))


@router.delete("/friends/requests/{request_id}", status_code=204)
def delete_friend_request(
    request_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    """Declines a request the user received, or cancels one the user sent."""
    db.delete(_get_request_of(db, user, request_id))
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
