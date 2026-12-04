"""The theory of the openings the user can study (Lichess dataset)."""

from fastapi import APIRouter

from app.routers.errors import ApiError

from app.schemas import RepertoireCatalogResponse, RepertoireTreeResponse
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
