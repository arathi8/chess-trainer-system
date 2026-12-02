from datetime import datetime
from typing import Annotated, Optional

from pydantic import BaseModel, ConfigDict, EmailStr, Field, StringConstraints

# Player name: letters, digits and underscore only, so it is safe to show and to look up.
Username = Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9_]{3,20}$")]
RealName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
Age = Annotated[int, Field(ge=5, le=120)]
# The upper bound keeps the password hashing cost bounded.
Password = Annotated[str, StringConstraints(min_length=8, max_length=128)]


class RegisterRequest(BaseModel):
    username: Username
    real_name: RealName
    age: Age
    email: EmailStr
    password: Password


class LoginRequest(BaseModel):
    email: EmailStr
    password: Annotated[str, StringConstraints(min_length=1, max_length=128)]


class ProfileUpdateRequest(BaseModel):
    """Only the fields that are sent are changed."""

    username: Optional[Username] = None
    real_name: Optional[RealName] = None
    age: Optional[Age] = None


class UserPublic(BaseModel):
    """What other users may see."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    username: str


class UserProfile(UserPublic):
    """What the user sees about themself."""

    real_name: str
    age: int
    email: str
    created_at: datetime
    has_photo: bool


class AuthResponse(BaseModel):
    token: str
    user: UserProfile


class GameCreateRequest(BaseModel):
    pgn: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200_000)]


class GameOut(BaseModel):
    id: int
    pgn: str
    created_at: datetime
    # Read from the PGN headers; None when the PGN does not have them.
    white: Optional[str] = None
    black: Optional[str] = None
    result: Optional[str] = None


class FriendAddRequest(BaseModel):
    """The player name of the user a friend request is sent to."""

    username: str = Field(min_length=1, max_length=32)


class FriendOut(UserPublic):
    """A friend, with whether their app is open right now."""

    online: bool


class FriendRequestOut(BaseModel):
    """A pending request. `user` is the other side: the sender when received, the receiver when sent."""

    id: int
    user: UserPublic
    created_at: datetime


class FriendRequestsOut(BaseModel):
    received: list[FriendRequestOut]
    sent: list[FriendRequestOut]


class LLMSettingsRequest(BaseModel):
    provider: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=32)]
    # Omitted or blank keeps the saved key, as long as the provider is the same.
    api_key: Optional[Annotated[str, StringConstraints(max_length=512)]] = None
    model: Annotated[str, StringConstraints(strip_whitespace=True, max_length=120)] = ""
    base_url: Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)] = ""


class LLMSettingsOut(BaseModel):
    """The saved settings. The API key is never sent back, only whether one is saved."""

    provider: str
    model: str
    base_url: str
    has_api_key: bool
