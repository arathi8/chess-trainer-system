"""The study material: the theory of the openings (Lichess dataset) and the famous games collection."""

from fastapi import APIRouter

from app.routers.errors import ApiError

from app.schemas import FamousGamesResponse, RepertoireCatalogResponse, RepertoireTreeResponse
from app.services.famous_games_service import famous_games
from app.services.repertoire_service import UnknownOpeningError, build_repertoire_tree, list_repertoire_catalog

router = APIRouter(prefix="/api/repertoire", tags=["repertoire"])


@router.get("/catalog", response_model=RepertoireCatalogResponse)
def repertoire_catalog():
    """Openings and defences, grouped by family."""
    return RepertoireCatalogResponse(families=list_repertoire_catalog())


@router.get("/tree", response_model=RepertoireTreeResponse)
def repertoire_tree(name: str):
    """Theory tree of one opening (family or variation name, as listed by /catalog)."""
    try:
        return build_repertoire_tree(name)
    except UnknownOpeningError as e:
        raise ApiError(404, "unknown_opening", str(e), name=name)


@router.get("/famous-games", response_model=FamousGamesResponse)
def famous_games_list():
    """The bundled famous games, by category, with their PGN."""
    return FamousGamesResponse(games=famous_games())
