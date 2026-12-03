"""The errors the API answers with.

Every error the user may see carries a stable `code`, which the frontend translates into the interface's
language, and its `params` (e.g. the player name in "x already sent you a request"). `detail` repeats it in
English for logs and other API clients. The backend never chooses the language of an error message.
"""

from typing import Any, Optional

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse


class ApiError(Exception):
    def __init__(
        self,
        status_code: int,
        code: str,
        detail: str,
        headers: Optional[dict[str, str]] = None,
        **params: Any,
    ):
        super().__init__(detail)
        self.status_code = status_code
        self.code = code
        self.detail = detail
        self.headers = headers
        self.params = params


def error_body(code: str, detail: str, params: Optional[dict[str, Any]] = None) -> dict[str, Any]:
    return {"code": code, "params": params or {}, "detail": detail}


async def handle_api_error(_: Request, error: ApiError) -> JSONResponse:
    return JSONResponse(
        error_body(error.code, error.detail, error.params), status_code=error.status_code, headers=error.headers
    )


async def handle_validation_error(_: Request, error: RequestValidationError) -> JSONResponse:
    """A request that does not match its contract (HTTP 422): the fields at fault, by name."""
    fields = sorted({str(item["loc"][-1]) for item in error.errors() if item.get("loc")})
    detail = "Invalid request" + (f": {', '.join(fields)}" if fields else ".")
    return JSONResponse(error_body("validation_error", detail, {"fields": fields}), status_code=422)


def register_error_handlers(app: FastAPI) -> None:
    app.add_exception_handler(ApiError, handle_api_error)
    app.add_exception_handler(RequestValidationError, handle_validation_error)
