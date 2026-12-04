import re
from datetime import datetime
from typing import Annotated, Any, Literal, Optional

from pydantic import BaseModel, ConfigDict, EmailStr, Field, StringConstraints, model_validator

# Player name: letters, digits and underscore only, so it is safe to show and to look up.
Username = Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9_]{3,20}$")]
RealName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
Age = Annotated[int, Field(ge=5, le=120)]
# The upper bound keeps the password hashing cost bounded.
Password = Annotated[str, StringConstraints(min_length=8, max_length=128)]
# The interface languages; the same as the coach's prompts (app.prompts.LANGUAGES).
Language = Literal["pt", "en"]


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
    language: Optional[Language] = None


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
    # None until the user picks a language; the browser's choice applies meanwhile.
    language: Optional[Language] = None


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
    event: Optional[str] = None
    white: Optional[str] = None
    black: Optional[str] = None
    result: Optional[str] = None
    # Set on the repertoire's play-outs: the opening studied.
    opening: Optional[str] = None
    eco: Optional[str] = None
    # Whether an analysis of the game is saved (/users/me/analyses), so opening it shows what was worked out.
    has_analysis: bool = False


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


# --- Engine (/api/engine): the only endpoints that run Stockfish ---

Color = Literal["white", "black"]
# The player's category, cut from their rating (rating_service.category).
Category = Literal["beginner", "intermediate", "advanced", "expert"]


class PositionAnalysis(BaseModel):
    """Stockfish's view of one position. Evaluations are from White's point of view."""

    model_config = ConfigDict(extra="allow")

    fen: str
    best_move: str
    evaluation: str
    depth: int
    line: str


class EnginePositionRequest(BaseModel):
    fen: str


class EngineMoveRequest(EnginePositionRequest):
    # Training games make the engine lenient towards early mistakes
    training: bool = False


class EngineMoveResponse(BaseModel):
    engine_move: str
    grace_applied: bool = False


class EngineAnalysisRequest(EnginePositionRequest):
    # The move to analyse from `fen`, in UCI or SAN
    move: str


class MoveAnalysis(BaseModel):
    """A move analysed by Stockfish: the position before and after it, and its classification."""

    before_move_analysis: PositionAnalysis
    after_move_analysis: PositionAnalysis
    move_classification: str
    move_delta: float


# --- Report (/api/report): deterministic game statistics ---


class AnalysedMove(MoveAnalysis):
    ply: int
    san: str


class GameStatsRequest(BaseModel):
    user_color: Color
    pgn: str = ""
    moves: list[AnalysedMove]
    total_user_moves: Optional[int] = None


class GameStatsResponse(BaseModel):
    stats: dict[str, Any]


# --- Coach (/api/coach): the only endpoints that call the LLM. They take Stockfish's results ready,
# from the engine endpoints, and answer with the coach's text. ---


class LLMRequest(BaseModel):
    """The BYOK settings every coach request may carry. Omitted, a logged-in user's saved settings apply
    (see llm_settings_service.resolve_llm_settings); an omitted model or base_url falls back to the
    provider's default."""

    provider: Optional[str] = None
    api_key: Optional[str] = None
    model: Optional[str] = None
    base_url: Optional[str] = None
    # The player's category, for how deep the coach goes. Omitted, a logged-in user's own applies
    # (rating_service.category of their rating); without either, the prompts carry no level.
    level: Optional[Category] = None


PlayerName = Annotated[str, StringConstraints(strip_whitespace=True, max_length=100)]


class StudiedGame(BaseModel):
    """The players of a game the user studies without having played it (a famous game, another player's game):
    the coach speaks of them by name or colour, never as if the user were one of them. A name is None when the
    PGN does not give it."""

    white: Optional[PlayerName] = None
    black: Optional[PlayerName] = None


class CoachMoveRequest(LLMRequest):
    move_analysis: MoveAnalysis
    # Who played the evaluated move: the user or their opponent. In a studied game the prompt names the
    # player from the position instead.
    mover: Literal["user", "opponent"] = "user"
    # Set for a game the user studies rather than played.
    study: Optional[StudiedGame] = None


class CoachReportRequest(LLMRequest):
    # As returned by /api/report/stats
    stats: dict[str, Any]
    result: str
    termination: str
    pgn: str = ""
    lenient_plies: list[int] = []
    # True for games imported from a PGN rather than played against the engine
    imported: bool = False
    # Set for a game the user studies rather than played: the report is then a neutral one on the game.
    study: Optional[StudiedGame] = None
    # In a studied game, the other side's stats (/api/report/stats with the other user_color), so the report covers
    # both players; ignored otherwise.
    opponent_stats: Optional[dict[str, Any]] = None


class CoachOpeningIntroRequest(LLMRequest):
    # Opening name as listed by /api/repertoire/catalog
    name: str
    color: Color
    # /api/engine/position of the end of the reference line; None when Stockfish failed (the prompt says so)
    position_analysis: Optional[PositionAnalysis] = None


class CoachTheoryMoveRequest(LLMRequest):
    name: str
    color: Color
    # UCI moves from the starting position up to and including the move to explain
    moves: list[str]
    # /api/engine/analysis of that move; None when Stockfish failed (the prompt says so)
    move_analysis: Optional[MoveAnalysis] = None


class CoachPositionRequest(LLMRequest):
    """A position of a coached game, right after the opponent's move: the user is to move."""

    fen: str
    # The side the user plays.
    color: Color
    # The opponent's move that led here, in SAN; the coach may name it.
    last_move: Optional[Annotated[str, StringConstraints(max_length=10)]] = None
    # /api/engine/position of the position; only its evaluation reaches the prompt. None when Stockfish failed.
    position_analysis: Optional[PositionAnalysis] = None


class CoachTranslateRequest(LLMRequest):
    # A text the coach wrote; it is translated into the language of the request (Accept-Language).
    text: Annotated[str, StringConstraints(min_length=1, max_length=20_000)]


class CoachResponse(BaseModel):
    text: str


class LLMProviderOption(BaseModel):
    label: str
    model: str
    base_url: str
    requires_api_key: bool
    uses_llm: bool


class LLMProvidersResponse(BaseModel):
    default_provider: str
    providers: dict[str, LLMProviderOption]


# --- Repertoire (/api/repertoire): the theory of the openings ---


class RepertoireOpening(BaseModel):
    name: str
    eco: str
    reference_line: str
    lines: int
    # Side that usually studies it: who plays the opening's defining move
    default_color: Color


class RepertoireFamily(RepertoireOpening):
    variations: list[RepertoireOpening]


class RepertoireCatalogResponse(BaseModel):
    families: list[RepertoireFamily]


class RepertoireNodeOpening(BaseModel):
    eco: str
    name: str


class RepertoireNode(BaseModel):
    # None only on the root (starting position)
    san: Optional[str]
    uci: Optional[str]
    fen: str
    ply: int
    popularity: int
    # Set when a named line of this opening ends here
    opening: Optional[RepertoireNodeOpening]
    # Most mainstream first; empty at the end of a line
    children: list["RepertoireNode"]


Platform = Literal["fide", "lichess", "chesscom_rapid", "chesscom_blitz"]


class RatingOut(BaseModel):
    """The user's estimated rating (FIDE-like scale) and its category; both None before any estimate."""

    rating: Optional[int]
    category: Optional[Category]
    assessments: int
    reported_platform: Optional[Platform] = None
    reported_rating: Optional[int] = None


class ReportedRatingRequest(BaseModel):
    """A rating the user has on another platform, which seeds the estimate."""

    platform: Platform
    rating: int = Field(ge=100, le=3500)


class AssessmentRequest(BaseModel):
    """The statistics of an assessment game, as /api/report/stats returned them, and the side the user played."""

    stats: dict
    color: Optional[Color] = None


class AssessmentOut(BaseModel):
    id: int
    accuracy: float
    analysed_moves: int
    blunders: int
    performance: int
    rating_before: Optional[int]
    rating_after: int
    color: Optional[Color] = None
    opening_to_study: Optional[str] = None
    created_at: datetime


class RepertoireLineRequest(BaseModel):
    """A line the user completed (POST /api/users/me/repertoire-progress/lines)."""

    opening: str = Field(min_length=1, max_length=200)
    color: Color
    # The line's UCI moves from the starting position, space-separated.
    line_key: str = Field(min_length=1, max_length=2000)


class RepertoireLinesOut(BaseModel):
    """The lines of one opening and colour the user has completed."""

    lines: list[str]


class RepertoireProgressOut(BaseModel):
    """How far the user got in one opening and colour: completed lines out of the opening's lines."""

    opening: RepertoireOpening
    color: Color
    completed: int
    total: int
    updated_at: datetime


class FamousGame(BaseModel):
    """A famous game from the bundled collection, ready to be reviewed."""

    id: str
    name: str
    white: str
    black: str
    event: str
    year: Optional[int]
    result: str
    # The category of player it suits best, and what it teaches.
    level: Category
    theme: str
    pgn: str


class FamousGamesResponse(BaseModel):
    games: list[FamousGame]


class RepertoireTreeResponse(BaseModel):
    name: str
    eco: str
    reference_line: str
    lines: int
    tree: RepertoireNode


# --- Learning path (/api/users/me/learning-path) ---

PathStage = Literal["assessment", "repertoire", "coached", "analysis", "reassessment"]
SkippableStage = Literal["repertoire", "coached", "analysis"]
CommentMode = Literal["every", "on_demand"]


class ReviewRequest(BaseModel):
    """A game the user analysed: one of their own (ref: its id in the history) or a famous one (ref: its id)."""

    source: Literal["own", "famous"]
    ref: str = Field(min_length=1, max_length=64)


class PathStageOut(BaseModel):
    stage: PathStage
    progress: int
    target: int
    done: bool
    skipped: bool


class OpeningRecommendation(BaseModel):
    opening: RepertoireOpening
    color: Color
    # Why it is recommended: the user's own choice, the last assessment, or the category's curated list.
    reason: Literal["focus", "assessment", "curated"]
    completed: int
    total: int


class OwnGameRecommendation(BaseModel):
    id: int
    created_at: datetime
    event: Optional[str] = None
    white: Optional[str] = None
    black: Optional[str] = None
    result: Optional[str] = None
    opening: Optional[str] = None
    eco: Optional[str] = None


class AnalysisLeft(BaseModel):
    own: bool
    famous: bool


class PathRecommendations(BaseModel):
    openings: list[OpeningRecommendation]
    own_game: Optional[OwnGameRecommendation]
    famous_game: Optional[FamousGame]
    analysis_left: AnalysisLeft


class NextStep(BaseModel):
    kind: Literal["assessment", "repertoire", "coached", "review_own", "review_famous", "play"]
    opening: Optional[str] = None
    color: Optional[Color] = None
    game_id: Optional[int] = None
    famous_id: Optional[str] = None


class FocusOpening(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    color: Color


class PathSettings(BaseModel):
    focus_openings: list[FocusOpening] = Field(default_factory=list, max_length=6)
    comment_mode: Optional[CommentMode] = None


class SkipStageRequest(BaseModel):
    stage: SkippableStage


class LearningPathOut(BaseModel):
    """The user's current training cycle, worked out from what they did since their last assessment."""

    cycle: int
    rating: Optional[int]
    category: Optional[Category]
    assessments: int
    current_stage: PathStage
    stages: list[PathStageOut]
    recommendations: PathRecommendations
    next: NextStep
    settings: PathSettings


# --- Saved analyses (/api/users/me/analyses): what was worked out on a game, to open it again as it was ---

AnalysisSource = Literal["own", "imported", "famous"]

# A move of an analysed game, or of a variation explored on it: the UCI moves from the starting position,
# space-separated (the format of a repertoire line's key).
MOVE_PATH_PATTERN = r"^[a-h][1-8][a-h][1-8][qrbn]?( [a-h][1-8][a-h][1-8][qrbn]?)*$"
MovePath = Annotated[str, StringConstraints(pattern=MOVE_PATH_PATTERN, max_length=6000)]

# What the coach writes on a game: the report, a move's explanation, a comment on a position of a coached game.
CoachTextKind = Literal["report", "move", "position"]


class AnalysisOpenRequest(BaseModel):
    """The game to open the analysis of; it is created, empty, if there is none yet. `ref` is the game's id in the
    history ("own") or the famous game's id ("famous"); an imported game is told by its `pgn` instead."""

    source: AnalysisSource
    ref: Optional[str] = Field(None, min_length=1, max_length=64)
    pgn: Optional[Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200_000)]] = None
    user_color: Color
    study: bool = False


class SavedMoveAnalysis(BaseModel):
    path: MovePath
    analysis: MoveAnalysis


class ReportContextData(BaseModel):
    """What /api/coach/report needs besides the stats, kept so the report can be written again as it was."""

    result: str = Field(max_length=16)
    termination: str = Field(max_length=64)
    lenient_plies: list[int] = Field(default_factory=list, max_length=600)
    imported: bool


class AnalysisEngineRequest(BaseModel):
    """Stockfish's part of an analysis. The moves are merged by path with those already saved; stats left out
    (None) keep the saved ones."""

    moves: list[SavedMoveAnalysis] = Field(default_factory=list, max_length=2000)
    stats: Optional[dict[str, Any]] = None
    opponent_stats: Optional[dict[str, Any]] = None
    report_context: Optional[ReportContextData] = None


class AnalysisTextRequest(BaseModel):
    """One text of the coach, in one language. `target` is the move's path; the report has none."""

    kind: CoachTextKind
    target: str = Field("", max_length=6000)
    language: Language
    text: str = Field(min_length=1, max_length=50_000)

    @model_validator(mode="after")
    def target_matches_kind(self):
        if self.kind == "report":
            if self.target:
                raise ValueError("the report has no target")
        elif not re.match(MOVE_PATH_PATTERN, self.target):
            raise ValueError("target must be a move path")
        return self


class AnalysisTextOut(BaseModel):
    kind: CoachTextKind
    target: str
    language: Language
    text: str


class AnalysisSummaryOut(BaseModel):
    """An analysed game, as listed: which game, from whose point of view, and how much of it is worked out."""

    id: int
    source: AnalysisSource
    ref: str
    game_id: Optional[int]
    user_color: Color
    study: bool
    pgn: str
    created_at: datetime
    updated_at: datetime
    # Read from the PGN headers; None when it does not have them.
    event: Optional[str] = None
    white: Optional[str] = None
    black: Optional[str] = None
    result: Optional[str] = None
    # A famous game's name.
    name: Optional[str] = None
    analysed_moves: int
    has_stats: bool
    has_report: bool


class AnalysisOut(AnalysisSummaryOut):
    """Everything saved on the game."""

    moves: list[SavedMoveAnalysis]
    stats: Optional[dict[str, Any]] = None
    opponent_stats: Optional[dict[str, Any]] = None
    report_context: Optional[ReportContextData] = None
    texts: list[AnalysisTextOut]
