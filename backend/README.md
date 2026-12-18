# jantra.AI — ED-01: Live-Mutating Generative UI Learning OS Backend

Modular FastAPI backend for **jantra.AI**, integrated directly with the existing Stitch frontend in `../stitch_remix_of_synapse_generative_learning_platform`.

## Architecture (Modules A–G)

- **Module A (`app/core/topic_analyzer.py`):** Structured pedagogical & mathematical concept analysis across STEM and Computer Science.
- **Module B (`app/core/generation_engine.py`):** LLM-driven generative UI (`html`, `css`, `javascript`, controls, equations, challenges) validated statically before delivery.
- **Module C (`app/core/simulation_engine.py`):** Deterministic range validation, state persistence, and reference math (PID step response, Ohm's law, projectile motion, binary search bounds) decoupled from AI narration.
- **Module D (`app/core/telemetry_engine.py`):** Validates and deduplicates (`event_id`) iframe/parent telemetry events and updates session state.
- **Module E (`app/core/tutor_engine.py`):** Context-aware AI tutor grounded in actual simulation state and computed outputs.
- **Module F (`app/core/mutation_engine.py`):** Allowlisted in-place `UI_MUTATION` command protocol (`ADD_GRAPH`, `ADD_SLIDER`, `HIGHLIGHT_COMPONENT`, `INTRODUCE_CHALLENGE`, `DISPLAY_EQUATION`, `ADD_ANNOTATION`, `UPDATE_LABELS`, `ADD_COMPARISON_PANEL`, `INTRODUCE_FAULT`) preserving student state.
- **Module G (`app/core/repair_engine.py`):** Self-healing runtime error repair capped at **1 automatic attempt** per session and gated by static validation.

## API Endpoints

- `GET /api/health` — Backend status and LLM provider configuration status (no secrets exposed).
- `POST /api/generate` — Analyze topic, generate interactive UI, validate, and create session.
- `POST /api/generate/session` — Create a pending session for SSE streaming.
- `GET /api/generate/{session_id}/stream` — Stream generation events (`status`, `analysis_complete`, `ui_generation_started`, `ui_chunk`, `validation_complete`, `generation_complete`, `error`).
- `POST /api/sessions/{session_id}/telemetry` — Submit and deduplicate telemetry events.
- `POST /api/sessions/{session_id}/tutor` — Query the AI tutor grounded in actual simulation state.
- `POST /api/sessions/{session_id}/mutate` — Apply an allowlisted in-place UI mutation.
- `POST /api/sessions/{session_id}/repair` — Report a runtime error and trigger up to 1 automatic repair.
- `GET /api/sessions/{session_id}` — Retrieve full session state, generated app, telemetry summary, and history.

## Setup & Run

```powershell
cd backend
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
# Add GEMINI_API_KEY in .env
python run.py
```

Open:
- App: http://127.0.0.1:8000/
- Swagger Docs: http://127.0.0.1:8000/docs

## Running Tests

```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest tests -v
```
