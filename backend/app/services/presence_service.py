"""Online status of users, from a heartbeat sent by the web app while someone is logged in."""
from datetime import timedelta
from typing import Iterable

from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.database import UserPresence, utcnow

# The app reports in every 30 seconds. Browsers slow down timers in background tabs, so a user
# counts as online for three times that long.
ONLINE_WINDOW = timedelta(seconds=90)


def touch(db: Session, user_id: int) -> None:
    """Records that the user's app is open right now."""
    now = utcnow()
    presence = db.get(UserPresence, user_id)
    if presence is None:
        db.add(UserPresence(user_id=user_id, last_seen_at=now))
    else:
        presence.last_seen_at = now
    try:
        db.commit()
    except IntegrityError:
        # A concurrent heartbeat stored the first row; that one is as good as this one.
        db.rollback()


def clear(db: Session, user_id: int) -> None:
    """Makes the user offline at once. The caller commits."""
    db.execute(delete(UserPresence).where(UserPresence.user_id == user_id))


def online_ids(db: Session, user_ids: Iterable[int]) -> set[int]:
    """The ids, out of the given ones, of users seen within the online window."""
    ids = list(user_ids)
    if not ids:
        return set()
    cutoff = utcnow() - ONLINE_WINDOW
    return set(
        db.scalars(
            select(UserPresence.user_id).where(
                UserPresence.user_id.in_(ids), UserPresence.last_seen_at > cutoff
            )
        )
    )
