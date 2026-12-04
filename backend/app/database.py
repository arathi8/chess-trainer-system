"""The SQL database (SQLAlchemy): the connection, the sessions and the tables.

The database is chosen by the DATABASE_URL environment variable, so any SQLAlchemy-supported SQL
engine works (PostgreSQL, MySQL, ...). Without it, a local SQLite file in data/ is used. The tables are
created at startup; there are no migrations.
"""
import os
from datetime import datetime, timezone
from typing import Iterator, Optional

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Column,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    LargeBinary,
    String,
    Table,
    Text,
    UniqueConstraint,
    create_engine,
    event,
    func,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, relationship, sessionmaker
from sqlalchemy.types import TypeDecorator

from app.paths import DATABASE_FILE

# --- connection and sessions ---

DATABASE_URL = os.environ.get("DATABASE_URL") or f"sqlite:///{DATABASE_FILE}"

_is_sqlite = DATABASE_URL.startswith("sqlite")

if _is_sqlite:
    DATABASE_FILE.parent.mkdir(parents=True, exist_ok=True)

engine = create_engine(
    DATABASE_URL,
    pool_pre_ping=True,
    # FastAPI runs sync endpoints in a thread pool, so a SQLite connection is used across threads.
    connect_args={"check_same_thread": False} if _is_sqlite else {},
)

if _is_sqlite:
    @event.listens_for(engine, "connect")
    def _enable_sqlite_foreign_keys(dbapi_connection, _record):
        # SQLite ignores foreign keys (and their ON DELETE rules) unless asked to enforce them.
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

SessionLocal = sessionmaker(bind=engine, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


def init_db() -> None:
    """Creates any missing tables. There are no migrations: existing tables are left untouched."""
    Base.metadata.create_all(engine)


def get_db() -> Iterator[Session]:
    """FastAPI dependency: one database session per request."""
    with SessionLocal() as db:
        yield db


# --- tables ---

def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class UTCDateTime(TypeDecorator):
    """Timezone-aware UTC datetimes on every engine (SQLite would otherwise return naive ones)."""

    impl = DateTime(timezone=True)
    cache_ok = True

    def process_bind_param(self, value, dialect):
        if value is None:
            return None
        if value.tzinfo is None:
            raise ValueError("Naive datetime: use timezone-aware UTC datetimes.")
        return value.astimezone(timezone.utc)

    def process_result_value(self, value, dialect):
        if value is None:
            return None
        if value.tzinfo is None:
            return value.replace(tzinfo=timezone.utc)
        return value.astimezone(timezone.utc)


# Friendship is mutual: accepting a friend request stores one row per direction.
friendships = Table(
    "friendships",
    Base.metadata,
    Column("user_id", ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
    Column("friend_id", ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
    Column("created_at", UTCDateTime, nullable=False, default=utcnow),
    CheckConstraint("user_id <> friend_id", name="ck_friendships_not_self"),
)


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    # Player name shown to other users. Unique ignoring case (see the index below the class).
    username: Mapped[str] = mapped_column(String(32))
    real_name: Mapped[str] = mapped_column(String(120))
    age: Mapped[int] = mapped_column(Integer)
    # Always stored lowercase.
    email: Mapped[str] = mapped_column(String(254), unique=True)
    # Argon2 hash; the password itself is never stored.
    password_hash: Mapped[str] = mapped_column(String(255))
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)

    games: Mapped[list["Game"]] = relationship(
        back_populates="user",
        cascade="all, delete-orphan",
        order_by=lambda: (Game.created_at.desc(), Game.id.desc()),
    )
    sessions: Mapped[list["AuthSession"]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )
    friends: Mapped[list["User"]] = relationship(
        secondary=friendships,
        primaryjoin=lambda: User.id == friendships.c.user_id,
        secondaryjoin=lambda: User.id == friendships.c.friend_id,
        order_by=lambda: func.lower(User.username),
    )
    photo: Mapped[Optional["UserPhoto"]] = relationship(
        back_populates="user", cascade="all, delete-orphan", uselist=False
    )
    llm_settings: Mapped[Optional["UserLLMSettings"]] = relationship(
        back_populates="user", cascade="all, delete-orphan", uselist=False
    )
    preferences: Mapped[Optional["UserPreferences"]] = relationship(
        back_populates="user", cascade="all, delete-orphan", uselist=False
    )
    repertoire_progress: Mapped[list["RepertoireProgress"]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )
    rating: Mapped[Optional["PlayerRating"]] = relationship(
        back_populates="user", cascade="all, delete-orphan", uselist=False
    )
    assessments: Mapped[list["Assessment"]] = relationship(
        back_populates="user", cascade="all, delete-orphan", order_by=lambda: Assessment.id
    )
    reviews: Mapped[list["GameReview"]] = relationship(back_populates="user", cascade="all, delete-orphan")
    path_settings: Mapped[Optional["LearningPathSettings"]] = relationship(
        back_populates="user", cascade="all, delete-orphan", uselist=False
    )
    path_skips: Mapped[list["PathSkip"]] = relationship(back_populates="user", cascade="all, delete-orphan")
    analyses: Mapped[list["GameAnalysis"]] = relationship(back_populates="user", cascade="all, delete-orphan")

    @property
    def has_photo(self) -> bool:
        # The photo bytes are deferred, so this does not load them.
        return self.photo is not None

    @property
    def language(self) -> Optional[str]:
        """The interface language the user chose, or None if they never did."""
        return self.preferences.language if self.preferences else None


Index("uq_users_username_lower", func.lower(User.__table__.c.username), unique=True)


class FriendRequest(Base):
    """A pending friend request. Accepting it creates the friendship; declining or cancelling deletes it."""

    __tablename__ = "friend_requests"
    __table_args__ = (
        UniqueConstraint("sender_id", "receiver_id", name="uq_friend_requests_pair"),
        CheckConstraint("sender_id <> receiver_id", name="ck_friend_requests_not_self"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    sender_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    receiver_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)

    sender: Mapped[User] = relationship(foreign_keys=[sender_id])
    receiver: Mapped[User] = relationship(foreign_keys=[receiver_id])


class UserPresence(Base):
    """When the user's app last reported in. Friends see the user as online while this is recent."""

    __tablename__ = "user_presence"

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    last_seen_at: Mapped[datetime] = mapped_column(UTCDateTime)


class Game(Base):
    __tablename__ = "games"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    pgn: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)

    user: Mapped[User] = relationship(back_populates="games")


class AuthSession(Base):
    """A login. The client holds a random token; only its SHA-256 hash is stored here."""

    __tablename__ = "auth_sessions"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    expires_at: Mapped[datetime] = mapped_column(UTCDateTime)

    user: Mapped[User] = relationship(back_populates="sessions")


class UserPhoto(Base):
    __tablename__ = "user_photos"

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    # Detected from the image bytes, never taken from the client.
    content_type: Mapped[str] = mapped_column(String(32))
    # Deferred: loaded only when the image itself is served.
    data: Mapped[bytes] = mapped_column(LargeBinary, deferred=True)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, onupdate=utcnow)

    user: Mapped[User] = relationship(back_populates="photo")


class UserLLMSettings(Base):
    """The user's own LLM provider settings, used by the coach in place of per-request ones."""

    __tablename__ = "user_llm_settings"

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    provider: Mapped[str] = mapped_column(String(32))
    # Encrypted with services.crypto_service; the plaintext key is never stored.
    api_key_encrypted: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    model: Mapped[str] = mapped_column(String(120), default="")
    base_url: Mapped[str] = mapped_column(String(500), default="")
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, onupdate=utcnow)

    user: Mapped[User] = relationship(back_populates="llm_settings")


class UserPreferences(Base):
    """Interface choices that follow the user across devices. A table of its own, like the photo and the LLM
    settings, so adding it does not change the users table (there are no migrations)."""

    __tablename__ = "user_preferences"

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    # One of the interface languages (schemas.Language).
    language: Mapped[Optional[str]] = mapped_column(String(5), nullable=True)

    user: Mapped[User] = relationship(back_populates="preferences")


class RepertoireProgress(Base):
    """A theory line the user completed in the repertoire drill: one row per opening, colour and line."""

    __tablename__ = "repertoire_progress"
    __table_args__ = (UniqueConstraint("user_id", "opening", "color", "line_key", name="uq_repertoire_progress_line"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    # The opening as named in the catalog (family or variation) and the side the user plays.
    opening: Mapped[str] = mapped_column(String(200))
    color: Mapped[str] = mapped_column(String(5))
    # The line's UCI moves from the starting position, space-separated (repertoire_service.line_keys).
    line_key: Mapped[str] = mapped_column(Text)
    completed_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)

    user: Mapped[User] = relationship(back_populates="repertoire_progress")


class PlayerRating(Base):
    """The user's estimated rating on a FIDE-like scale (rating_service), and the rating they reported from
    another platform, which seeds it."""

    __tablename__ = "player_ratings"

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    # None until an assessment or a reported rating gives one.
    rating: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    assessments: Mapped[int] = mapped_column(Integer, default=0)
    reported_platform: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)
    reported_rating: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, onupdate=utcnow)

    user: Mapped[User] = relationship(back_populates="rating")


class Assessment(Base):
    """An assessment game: how the user played and how it moved their rating."""

    __tablename__ = "assessments"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    accuracy: Mapped[float] = mapped_column()
    analysed_moves: Mapped[int] = mapped_column(Integer)
    blunders: Mapped[int] = mapped_column(Integer)
    performance: Mapped[int] = mapped_column(Integer)
    rating_before: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    rating_after: Mapped[int] = mapped_column(Integer)
    # The side the user played, and the opening family to study when they left its theory early (the
    # learning path recommends it); None when they stayed in book or the game left no named opening.
    color: Mapped[Optional[str]] = mapped_column(String(5), nullable=True)
    opening_to_study: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)

    user: Mapped[User] = relationship(back_populates="assessments")


class GameReview(Base):
    """A game the user analysed in the review mode: one of their own games or a famous one."""

    __tablename__ = "game_reviews"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    # "own" (ref: the id of the game in the history) or "famous" (ref: the famous game's id).
    source: Mapped[str] = mapped_column(String(10))
    ref: Mapped[str] = mapped_column(String(64))
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)

    user: Mapped[User] = relationship(back_populates="reviews")


class LearningPathSettings(Base):
    """How the user customised their learning path: the openings they want to focus on (instead of the
    recommended ones) and the coached game's default comment mode."""

    __tablename__ = "learning_path_settings"

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    # JSON list of {"name": opening, "color": "white" | "black"}.
    focus_openings: Mapped[str] = mapped_column(Text, default="[]")
    comment_mode: Mapped[Optional[str]] = mapped_column(String(10), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, onupdate=utcnow)

    user: Mapped[User] = relationship(back_populates="path_settings")


class PathSkip(Base):
    """A stage of the learning path the user chose to skip; it counts until their next assessment."""

    __tablename__ = "path_skips"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    stage: Mapped[str] = mapped_column(String(20))
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)

    user: Mapped[User] = relationship(back_populates="path_skips")



class GameAnalysis(Base):
    """What was worked out on a game the user analysed, so that opening it again shows it without asking Stockfish
    or the LLM again: each move's engine analysis (the game's and the variations the user explored), the report's
    stats and what the report was written from. Its coach texts are in GameAnalysisText.

    `source` says which game it is: "own" (ref: the id of the game in the history, also kept in game_id so deleting
    the game deletes its analysis), "famous" (ref: the famous game's id) or "imported" (ref: a hash of the PGN's
    moves and headers, so loading the same PGN again finds it). The point of view is part of the key: the same game
    seen from the other side, or studied instead of played, has stats and texts of its own.
    """

    __tablename__ = "game_analyses"
    __table_args__ = (
        UniqueConstraint("user_id", "source", "ref", "user_color", "study", name="uq_game_analyses_game"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    source: Mapped[str] = mapped_column(String(10))
    ref: Mapped[str] = mapped_column(String(64))
    game_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("games.id", ondelete="CASCADE"), index=True, nullable=True
    )
    user_color: Mapped[str] = mapped_column(String(5))
    study: Mapped[bool] = mapped_column(Boolean, default=False)
    # The game analysed: the moves' paths are read against it.
    pgn: Mapped[str] = mapped_column(Text)
    # JSON list of {"path": UCI moves from the start, space-separated, "analysis": MoveAnalysis}.
    moves: Mapped[str] = mapped_column(Text, default="[]")
    # JSON of /api/report/stats for user_color's side (and, in a studied game, the other side), and of what the
    # report needs besides them (result, termination, lenient plies, imported). None until worked out.
    stats: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    opponent_stats: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    report_context: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, onupdate=utcnow)

    user: Mapped[User] = relationship(back_populates="analyses")
    texts: Mapped[list["GameAnalysisText"]] = relationship(
        back_populates="analysis", cascade="all, delete-orphan", order_by=lambda: GameAnalysisText.id
    )


class GameAnalysisText(Base):
    """A text the coach wrote on an analysed game, in one language: the report, a move's explanation or the
    comment on a position of a coached game. `target` is the move's path (UCI moves from the start), "" for the
    report."""

    __tablename__ = "game_analysis_texts"
    __table_args__ = (
        UniqueConstraint("analysis_id", "kind", "target", "language", name="uq_game_analysis_texts_text"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    analysis_id: Mapped[int] = mapped_column(ForeignKey("game_analyses.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str] = mapped_column(String(10))
    target: Mapped[str] = mapped_column(Text, default="")
    language: Mapped[str] = mapped_column(String(5))
    text: Mapped[str] = mapped_column(Text)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, onupdate=utcnow)

    analysis: Mapped[GameAnalysis] = relationship(back_populates="texts")
