import json
from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, Query, Request, Response
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.database import get_db
from app.database import (
    Assessment,
    FriendRequest,
    Game,
    GameReview,
    LearningPathSettings,
    PathSkip,
    PlayerRating,
    RepertoireProgress,
    User,
    UserLLMSettings,
    UserPhoto,
    UserPreferences,
)
from app.routers.errors import ApiError
from app.schemas import (
    AssessmentOut,
    AssessmentRequest,
    Color,
    FriendAddRequest,
    FriendOut,
    FriendRequestOut,
    FriendRequestsOut,
    GameCreateRequest,
    GameOut,
    LearningPathOut,
    LLMSettingsOut,
    LLMSettingsRequest,
    PathSettings,
    ProfileUpdateRequest,
    RepertoireLineRequest,
    RepertoireLinesOut,
    RepertoireProgressOut,
    RatingOut,
    ReportedRatingRequest,
    ReviewRequest,
    SkipStageRequest,
    UserProfile,
    UserPublic,
)
from app.services import crypto_service, presence_service
from app.services.analysis_service import analysed_game_ids
from app.services.auth_service import get_current_user
from app.services.game_service import InvalidPGNError, read_headers, validate_pgn
from app.services.llm_service import get_provider_options
from app.services.photo_service import MAX_PHOTO_BYTES, detect_image_type
from app.services import learning_path_service, rating_service
from app.services.famous_games_service import famous_game
from app.services.repertoire_service import UnknownOpeningError, line_keys, opening_entry

router = APIRouter(prefix="/api/users/me", tags=["users"])


def _game_out(game: Game, has_analysis: bool = False) -> GameOut:
    return GameOut(
        id=game.id, pgn=game.pgn, created_at=game.created_at, has_analysis=has_analysis, **read_headers(game.pgn)
    )


def _get_own_game(db: Session, user: User, game_id: int) -> Game:
    game = db.scalar(select(Game).where(Game.id == game_id, Game.user_id == user.id))
    if game is None:
        raise ApiError(404, "game_not_found", "Game not found.")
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
        raise ApiError(400, "null_fields", "Fields sent cannot be null.")

    new_username = changes.get("username")
    if new_username is not None:
        taken = db.scalar(
            select(User.id).where(func.lower(User.username) == new_username.lower(), User.id != user.id)
        )
        if taken is not None:
            raise ApiError(409, "username_taken", "This player name is already in use.")

    language = changes.pop("language", None)
    if language is not None:
        if user.preferences is None:
            user.preferences = UserPreferences()
        user.preferences.language = language
    for field, value in changes.items():
        setattr(user, field, value)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise ApiError(409, "username_taken", "This player name is already in use.")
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
    analysed = analysed_game_ids(db, user)
    return [_game_out(game, game.id in analysed) for game in games]


@router.post("/games", response_model=GameOut, status_code=201)
def add_game(
    payload: GameCreateRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        validate_pgn(payload.pgn)
    except InvalidPGNError as e:
        raise ApiError(400, "invalid_pgn", str(e))

    game = Game(user_id=user.id, pgn=payload.pgn)
    db.add(game)
    db.commit()
    return _game_out(game)


@router.get("/games/{game_id}", response_model=GameOut)
def get_game(game_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return _game_out(_get_own_game(db, user, game_id), game_id in analysed_game_ids(db, user))


@router.delete("/games/{game_id}", status_code=204)
def delete_game(game_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    db.delete(_get_own_game(db, user, game_id))
    db.commit()
    return Response(status_code=204)


# --- Repertoire progress ---


def _progress_of(user: User, opening: str, color: str):
    """The query filter for one opening and colour of the user's repertoire progress."""
    return (
        RepertoireProgress.user_id == user.id,
        RepertoireProgress.opening == opening,
        RepertoireProgress.color == color,
    )


def _opening_lines(opening: str) -> frozenset[str]:
    try:
        return line_keys(opening)
    except UnknownOpeningError as e:
        raise ApiError(404, "unknown_opening", str(e), name=opening)


@router.get("/repertoire-progress", response_model=list[RepertoireProgressOut])
def list_repertoire_progress(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Each opening and colour the user has trained, with completed lines out of the total, latest first."""
    # All the user's rows in one query, grouped here: completed lines and latest date per opening and colour.
    rows = db.execute(
        select(
            RepertoireProgress.opening,
            RepertoireProgress.color,
            RepertoireProgress.line_key,
            RepertoireProgress.completed_at,
        ).where(RepertoireProgress.user_id == user.id)
    ).all()
    groups: dict[tuple[str, str], tuple[set[str], datetime]] = {}
    for opening, color, line_key, completed_at in rows:
        done, latest = groups.get((opening, color), (set(), completed_at))
        done.add(line_key)
        groups[(opening, color)] = (done, max(latest, completed_at))

    progress = []
    for (opening, color), (done, updated_at) in sorted(groups.items(), key=lambda item: item[1][1], reverse=True):
        try:
            lines = line_keys(opening)
        except UnknownOpeningError:
            continue  # no longer in the dataset
        progress.append(
            RepertoireProgressOut(
                opening=opening_entry(opening),
                color=color,
                completed=len(lines.intersection(done)),
                total=len(lines),
                updated_at=updated_at,
            )
        )
    return progress


@router.get("/repertoire-progress/lines", response_model=RepertoireLinesOut)
def list_completed_lines(
    opening: str,
    color: Color,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """The lines of one opening and colour the user has completed (the drill's keys)."""
    lines = _opening_lines(opening)
    done = db.scalars(select(RepertoireProgress.line_key).where(*_progress_of(user, opening, color)))
    return RepertoireLinesOut(lines=sorted(lines.intersection(done)))


@router.post("/repertoire-progress/lines", status_code=204)
def complete_line(payload: RepertoireLineRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Records a completed line. Completing it again changes nothing."""
    if payload.line_key not in _opening_lines(payload.opening):
        raise ApiError(400, "not_a_line", "Not a line of this opening's theory.")
    exists = db.scalar(
        select(RepertoireProgress.id).where(
            *_progress_of(user, payload.opening, payload.color), RepertoireProgress.line_key == payload.line_key
        )
    )
    if exists is None:
        db.add(RepertoireProgress(user_id=user.id, opening=payload.opening, color=payload.color, line_key=payload.line_key))
        try:
            db.commit()
        except IntegrityError:
            db.rollback()  # the same line, recorded by another request in the meantime
    return Response(status_code=204)


# --- Rating and assessments ---


def _rating_row(db: Session, user: User) -> PlayerRating:
    if user.rating is None:
        user.rating = PlayerRating(assessments=0)
        db.flush()
    return user.rating


def _rating_out(row: Optional[PlayerRating]) -> RatingOut:
    if row is None:
        return RatingOut(rating=None, category=None, assessments=0)
    return RatingOut(
        rating=row.rating,
        category=rating_service.category(row.rating),
        assessments=row.assessments,
        reported_platform=row.reported_platform,
        reported_rating=row.reported_rating,
    )


@router.get("/rating", response_model=RatingOut)
def get_rating(user: User = Depends(get_current_user)):
    """The user's estimated rating (FIDE-like scale) and its category."""
    return _rating_out(user.rating)


@router.put("/rating", response_model=RatingOut)
def report_rating(payload: ReportedRatingRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Records a rating the user has on another platform. Before any assessment it becomes the estimate (on the
    FIDE-like scale); afterwards the assessments lead, and it is only kept for reference."""
    row = _rating_row(db, user)
    row.reported_platform, row.reported_rating = payload.platform, payload.rating
    if row.assessments == 0:
        row.rating = rating_service.reported_to_fide(payload.platform, payload.rating)
    db.commit()
    return _rating_out(row)


@router.post("/assessments", response_model=AssessmentOut, status_code=201)
def add_assessment(payload: AssessmentRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Records an assessment game from its statistics (/api/report/stats) and updates the rating."""
    stats = payload.stats
    try:
        accuracy = float(stats["accuracy"])
        analysed = int(stats["analysed_moves"])
        blunders = int(stats["classification_counts"].get("Blunder", 0))
    except (KeyError, TypeError, ValueError, AttributeError):
        raise ApiError(400, "invalid_game_stats", "Invalid game stats: accuracy, analysed_moves and classification_counts are needed.")
    if analysed < rating_service.MIN_ASSESSMENT_MOVES:
        raise ApiError(
            400, "assessment_too_short", "Too few analysed moves for an assessment.",
            minimum=rating_service.MIN_ASSESSMENT_MOVES,
        )
    row = _rating_row(db, user)
    performance = rating_service.performance_rating(accuracy, analysed, blunders)
    before = row.rating
    row.rating = rating_service.updated_rating(before, performance, row.assessments)
    row.assessments += 1
    assessment = Assessment(
        user_id=user.id, accuracy=accuracy, analysed_moves=analysed, blunders=blunders,
        performance=performance, rating_before=before, rating_after=row.rating, color=payload.color,
        opening_to_study=learning_path_service.opening_to_study(stats, payload.color),
    )
    db.add(assessment)
    db.commit()
    return AssessmentOut.model_validate(assessment, from_attributes=True)


@router.get("/assessments", response_model=list[AssessmentOut])
def list_assessments(user: User = Depends(get_current_user)):
    """The user's assessments, oldest first: the rating's history."""
    return [AssessmentOut.model_validate(a, from_attributes=True) for a in user.assessments]


# --- Learning path ---


@router.get("/learning-path", response_model=LearningPathOut)
def get_learning_path(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """The user's training cycle: stages, progress, recommendations and the next step."""
    return learning_path_service.learning_path(user, db)


@router.post("/reviews", status_code=204)
def add_review(payload: ReviewRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Records a game the user analysed, for the path's analysis stage."""
    if payload.source == "own":
        if not payload.ref.isdigit():
            raise ApiError(404, "game_not_found", "Game not found.")
        _get_own_game(db, user, int(payload.ref))
    elif famous_game(payload.ref) is None:
        raise ApiError(404, "unknown_famous_game", "Unknown famous game.")
    db.add(GameReview(user_id=user.id, source=payload.source, ref=payload.ref))
    db.commit()
    return Response(status_code=204)


@router.put("/learning-path/settings", response_model=LearningPathOut)
def set_learning_path_settings(payload: PathSettings, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Customises the path: the openings to focus on (an empty list goes back to the recommended ones) and
    the coached game's default comment mode."""
    for opening in payload.focus_openings:
        _opening_lines(opening.name)
    if user.path_settings is None:
        user.path_settings = LearningPathSettings()
    user.path_settings.focus_openings = json.dumps([o.model_dump() for o in payload.focus_openings])
    user.path_settings.comment_mode = payload.comment_mode
    db.commit()
    return learning_path_service.learning_path(user, db)


@router.post("/learning-path/skip", response_model=LearningPathOut)
def skip_path_stage(payload: SkipStageRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Skips a stage of the current cycle (until the next assessment)."""
    if not user.assessments:
        raise ApiError(409, "assessment_needed", "Take the assessment before skipping a stage.")
    db.add(PathSkip(user_id=user.id, stage=payload.stage))
    db.commit()
    db.refresh(user)
    return learning_path_service.learning_path(user, db)


# --- Friends ---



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
        raise ApiError(404, "friend_not_found", "Friend not found.")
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
        raise ApiError(404, "user_not_found", "User not found.")
    if target.id == user.id:
        raise ApiError(400, "cannot_befriend_self", "You cannot add yourself as a friend.")
    if target in user.friends:
        raise ApiError(409, "already_friends", "You are already friends.")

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
            raise ApiError(409, "request_already_sent", "You already sent a request to this user.")
        raise ApiError(
            409,
            "request_already_received",
            f"{target.username} already sent you a request: accept it among the received ones.",
            username=target.username,
        )

    friend_request = FriendRequest(sender_id=user.id, receiver_id=target.id)
    db.add(friend_request)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise ApiError(409, "request_already_sent", "You already sent a request to this user.")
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
        raise ApiError(404, "request_not_found", "Request not found.")
    return friend_request


@router.post("/friends/requests/{request_id}/accept", response_model=FriendOut)
def accept_friend_request(
    request_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    """Accepts a request sent to the user. Only now does the (mutual) friendship start."""
    friend_request = _get_request_of(db, user, request_id)
    if friend_request.receiver_id != user.id:
        raise ApiError(403, "request_not_received", "Only the user who received the request can accept it.")

    sender = friend_request.sender
    db.delete(friend_request)
    if sender not in user.friends:
        user.friends.append(sender)
        sender.friends.append(user)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise ApiError(409, "already_friends", "You are already friends.")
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
    def too_large() -> ApiError:
        return ApiError(413, "photo_too_large", "The photo must be at most 1 MB.", max_mb=MAX_PHOTO_BYTES // 1_000_000)

    declared = request.headers.get("content-length")
    if declared and declared.isdigit() and int(declared) > MAX_PHOTO_BYTES:
        raise too_large()

    chunks: list[bytes] = []
    size = 0
    async for chunk in request.stream():
        size += len(chunk)
        if size > MAX_PHOTO_BYTES:
            raise too_large()
        chunks.append(chunk)
    data = b"".join(chunks)

    content_type = detect_image_type(data)
    if content_type is None:
        raise ApiError(415, "photo_type", "Send a JPEG, PNG or WebP image.")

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
        raise ApiError(404, "no_photo", "You have no profile photo.")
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
        raise ApiError(400, "unknown_provider", "Unknown provider.")
    if payload.base_url and not payload.base_url.lower().startswith(("http://", "https://")):
        raise ApiError(400, "invalid_base_url", "The base URL must start with http:// or https://.")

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
        raise ApiError(400, "api_key_required", "Enter this provider's API key.")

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
