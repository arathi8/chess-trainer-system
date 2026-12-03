"""SQL database setup (SQLAlchemy).

The database is chosen by the DATABASE_URL environment variable, so any SQLAlchemy-supported SQL
engine works (PostgreSQL, MySQL, ...). Without it, a local SQLite file in data/ is used.
"""
import os
from typing import Iterator

from sqlalchemy import create_engine, event
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.paths import DATABASE_FILE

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
    from app import models  # noqa: F401  (registers the tables on Base.metadata)

    Base.metadata.create_all(engine)


def get_db() -> Iterator[Session]:
    """FastAPI dependency: one database session per request."""
    with SessionLocal() as db:
        yield db
