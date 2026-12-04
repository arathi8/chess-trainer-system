# ♟️ Chess Trainer System

An intelligent chess training and semantic analysis system developed for the **MC857A – IC UNICAMP (2026.2)** project.

This application provides a modern Single Page Application (SPA) built with **React (TypeScript)** and a **FastAPI (Python)** backend that natively runs **Stockfish** engine analysis. 

The system goes beyond raw engine evaluation (centipawns). It classifies the player's move technically (e.g., *Blunder*, *Inaccuracy*, *Best Move*) and then uses an LLM prompt generator to act as a chess coach, explaining the strategic reasoning behind the engine's assessment in a human-readable format.

---

## ✨ Features

* **Real-time Technical Classification:** Assigns accuracy badges (!, ?, ??) to user moves based on the mathematical drop in win probability.
* **Semantic Coach Feedback:** Generates contextual LLM prompts that compare the user's move with the optimal engine line.
* **Synchronous Play:** Play as White, Black, or Random against the Stockfish engine, with automated engine responses handling turn management.
* **History & Review Mode:** Navigate through the algebraic move history (PGN format) to review previous board states.
* **Portuguese and English:** the whole app (interface, coach and error messages) in both languages, switched with the PT | EN control in the bottom-right corner. The choice is kept in the browser and, when logged in, in the profile; the coach answers in the chosen language.
* **User Profiles & Login:** Sign up and log in with email and password. Each user has a player name, real name, age, email, friends, a history of finished games stored as PGN (training games and repertoire play-outs) and the repertoire lines they completed, in a SQL database.
---

## 📋 Prerequisites

* **Node.js** (v18+) and **Yarn** package manager
* **Python 3.10+**
* **Stockfish Engine** installed natively on your OS:
  * **Ubuntu/Debian:**
    ```bash
    sudo apt-get update && sudo apt-get install -y stockfish xclip
    ```
  * **macOS (Homebrew):**
    ```bash
    brew install stockfish
    ```
  * **Windows:** Download the compiled binary and add it to your system's `PATH`.

---

## 🚀 How to Run

### 1. Start the Backend (Python / FastAPI)
Open a dedicated terminal window for the server:

```bash
# Navigate to the backend directory
cd backend

# Create and activate a virtual environment
python3 -m venv .venv
source .venv/bin/activate       # On Windows use: .venv\Scripts\activate

# Upgrade pip and install required packages
# (requirements-dev.txt instead also installs what the tests and the CLI need)
pip install --upgrade pip
pip install -r requirements.txt

# Start the FastAPI server (the application lives in backend/app/)
python3 -m app.main

```
> **The API will be available at:** `http://localhost:8000`
> Interactive API documentation (Swagger UI) is available at `http://localhost:8000/docs`.

#### User database

User data lives in a SQL database managed through SQLAlchemy. By default the backend uses a local SQLite file, `backend/data/chess_trainer.db`, created on first start (it is git-ignored). To use another SQL database (PostgreSQL, MySQL, ...), install its driver and set `DATABASE_URL` before starting the server:

```bash
export DATABASE_URL="postgresql+psycopg://user:password@localhost/chess_trainer"
```

Users' LLM API keys are encrypted (Fernet) before they are saved. Set `ENCRYPTION_KEY` to a key you generate with `python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"`. Without it, the backend creates `backend/data/encryption.key` on first use (git-ignored). Keep this key with the database backups: if it is lost, saved API keys cannot be read and users must enter them again.

Tables are created automatically when missing. There are no migrations, so changing a model later requires altering existing tables by hand.

### 2. Start the Frontend (React / Vite)
Open a second terminal window for the web interface:

```bash
# Navigate to the frontend directory
cd frontend

# Install dependencies via Yarn
yarn install

# Start the development server
yarn dev
```
> **The web application will be accessible at:** `http://localhost:5173`

---

## 🎮 How to Use the Application

1. Open the application in your browser (`http://localhost:5173`).
2. Pick **EN** or **PT** in the header (the interface and the coach follow it). Click **Free game** to start a game. Then click **Set up the LLM** in the top bar and enter your provider and API key, which the coach feedback requires. A blank model or base URL uses the provider's default, and the settings last until the browser tab is closed.
3. Drag pieces, or click a piece and then a square, on the central board.
4. Each move is validated at once and recorded in the move list on the left. Use the buttons under the board or the arrow keys (← →, ↑/Home, ↓/End) to look at earlier positions.
5. Every move, yours and the engine's, is classified in the background, but the feedback stays hidden until the game ends: then the moves take the colour of their classification (e.g. `??` for Blunder), the statistics appear, and the coach writes the report.
6. After the game, pick any classified move and click **"Explain the selected move"** for the coach's explanation. Moves the coach cites (e.g. `14. Nxe5`) are links that show their position; playing a different move on an earlier position creates a variation.
7. **Coached game** is a free game in which the coach explains each position after the engine's move, without ever giving a move. **Analyse a game** analyses an imported game the same way, and **Repertoire** drills the lines of an opening from the Lichess catalogue, with the coach presenting the opening and explaining why theory plays each move.
8. Click **Log in** on the home page to create an account or log in. While logged in, every game you finish against the engine (including the repertoire's play-outs) is saved to your history, and the repertoire lines you complete are kept. Click your name to open your profile, where you can edit your data, send friend requests by player name (a friendship only starts when the other user accepts), answer the requests you received, and remove friends, see your repertoire progress and train an opening again, and review or delete saved games.
9. Logged in, you are invited to an **assessment game**: it estimates your rating on a FIDE-like scale (a Lichess, Chess.com or FIDE rating can seed it) and builds your **training plan**: opening lines, coached games, the analysis of one of your games and of a famous game, then a reassessment. The coach adapts its language to your level. Open the plan from the header or the home page; every report ends with a **next step** button, and the tools stay available directly.

### Account API

Authentication uses a random bearer token returned by `POST /api/auth/register` and `POST /api/auth/login`, sent as `Authorization: Bearer <token>`. Tokens last 30 days and `POST /api/auth/logout` ends one at once. Passwords are stored as Argon2 hashes.

| Route | Purpose |
|---|---|
| `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout` | Account and session |
| `GET`, `PATCH /api/users/me` | Read or edit the profile (player name, real name, age) |
| `GET`, `POST /api/users/me/games`, `GET`, `DELETE /api/users/me/games/{id}` | PGN game history |
| `GET /api/users/me/repertoire-progress`; `GET`, `POST /api/users/me/repertoire-progress/lines` | Repertoire progress: completed lines per opening and colour |
| `GET`, `PUT`, `DELETE /api/users/me/photo` | Profile photo (raw JPEG, PNG or WebP body, up to 1 MB; the web app shrinks it to 256x256) |
| `GET`, `PUT`, `DELETE /api/users/me/llm-settings` | Saved LLM provider, model, URL and API key. The key is never returned |
| `GET /api/users/me/friends`, `DELETE /api/users/me/friends/{id}` | Friends, each with `online`; remove a friend |
| `GET`, `POST /api/users/me/friends/requests` | List pending requests (`received` and `sent`) or send one by player name |
| `POST /api/users/me/friends/requests/{id}/accept` | Accept a received request: only now the (mutual) friendship is created |
| `DELETE /api/users/me/friends/requests/{id}` | Decline a received request or cancel a sent one |
| `POST /api/users/me/presence` | Heartbeat. The web app calls it every 30 s while logged in |

A friend shows as online when their app reported in within the last 90 seconds, and logging out makes the user offline at once. Only friends see this status. The web app shows friends, their status and pending requests in a bar at the bottom-left corner of every screen.

When a logged-in user calls a `/api/coach` endpoint without LLM settings in the request, the backend uses the settings saved in the profile. Settings sent in the request (the "Configurar LLM" dialog) take priority.

### Chess API

The rule "Stockfish decides, the LLM explains" is built into the routes: only `/api/engine` runs Stockfish, and only `/api/coach` calls the LLM, with the engine's results passed in the request.

| Route | Purpose |
|---|---|
| `POST /api/engine/move`, `/api/engine/analysis`, `/api/engine/position` | Stockfish's reply, a move analysed (before/after and classification), a position evaluated |
| `POST /api/report/stats` | Deterministic game statistics (accuracy, phases, key moments, opening) |
| `GET /api/coach/providers` | LLM providers and their defaults |
| `POST /api/coach/move`, `/api/coach/report`, `/api/coach/opening-intro`, `/api/coach/theory-move` | The coach's text (`{text}`): a move explained, the post-game report, an opening presented, why theory plays a move |
| `POST /api/coach/translate` | A coach text already on screen, translated into the request's language (`{text}`) |
| `GET /api/repertoire/catalog`, `/api/repertoire/tree?name=` | Openings to study and their theory tree |

Full contracts in [docs/02-architecture.md](docs/02-architecture.md) and in the Swagger UI at `/docs`.
