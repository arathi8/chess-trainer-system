import threading
from contextlib import asynccontextmanager

import uvicorn
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.database import init_db
from app.routers import analyses, auth, coach, engine, report, repertoire, users
from app.routers.errors import register_error_handlers
from app.services.openings_service import load_openings

@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    # Indexing the openings dataset takes seconds: do it in the background so the server starts
    # at once and the first game report does not pay for it.
    threading.Thread(target=load_openings, name="openings-preload", daemon=True).start()
    yield


app = FastAPI(title="Chess Trainer System API", lifespan=lifespan)

# Enable CORS for Vite / React development server
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# /api/engine runs Stockfish, /api/coach calls the LLM with the engine's results, /api/report and
# /api/repertoire serve deterministic data, and /api/auth and /api/users/me the user accounts.
for module in (engine, coach, report, repertoire, auth, users, analyses):
    app.include_router(module.router)

# Errors carry a code the frontend translates (see routers/errors.py).
register_error_handlers(app)


if __name__ == "__main__":
    uvicorn.run("app.main:app", host="0.0.0.0", port=8000, reload=True)