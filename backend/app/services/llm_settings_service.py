from typing import Any, Optional

from sqlalchemy.orm import Session

from app.database import User
from app.services import crypto_service
from app.services.llm_service import DEFAULT_PROVIDER

SETTINGS_FIELDS = {"provider", "api_key", "model", "base_url"}


def get_stored_llm_settings(user: User) -> Optional[dict[str, Any]]:
    """The user's saved settings in the form the LLM service takes, or None when unusable."""
    row = user.llm_settings
    if row is None:
        return None
    api_key = None
    if row.api_key_encrypted:
        api_key = crypto_service.decrypt(row.api_key_encrypted)
        if api_key is None:
            # Saved under another encryption key: the user has to enter the key again.
            return None
    return {
        "provider": row.provider,
        "api_key": api_key,
        "model": row.model or None,
        "base_url": row.base_url or None,
    }


def resolve_llm_settings(payload: Any, user: Optional[User]) -> dict[str, Any]:
    """The LLM settings for a request.

    A request that carries its own settings (the browser's session settings) keeps them. One that
    carries none, from a logged-in user with saved settings, gets the saved ones.
    """
    if user is not None and not (SETTINGS_FIELDS & payload.model_fields_set):
        stored = get_stored_llm_settings(user)
        if stored is not None:
            return stored
    return {
        "provider": payload.provider or DEFAULT_PROVIDER,
        "api_key": payload.api_key,
        "model": payload.model,
        "base_url": payload.base_url,
    }
