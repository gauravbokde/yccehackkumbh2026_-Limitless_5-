from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import RedirectResponse
from fastapi.staticfiles import StaticFiles

from app.api import clarify, generation, health, language, mutations, repair, sessions, telemetry, tutor
from app.config import BASE_DIR, FRONTEND_DIR, settings


STITCH_ALIASES = {
    "landing-page/LandingPage.html": "/prototype/synapse_landing_page/code.html",
    "learning-dashboard/LearningDashboard.html": "/prototype/synapse_main_learning_dashboard/code.html",
    "ai-prompt-input/AIPromptInput.html": "/prototype/synapse_ai_prompt_input/code.html",
    "loading-generation/LoadingGeneration.html": "/prototype/synapse_ai_generation_stages/code.html",
    "dynamic-workspace/DynamicLearningWorkspace.html": "/prototype/synapse_dynamic_learning_workspace/code.html",
    "discover-topics/DiscoverTopics.html": "/prototype/synapse_discover_learning_topics/code.html",
    "my-sessions/MyLearningSessions.html": "/prototype/synapse_my_learning_sessions/code.html",
    "settings/Settings.html": "/prototype/synapse_settings/code.html",
    "auth/Auth.html": "/prototype/synapse_login_sign_up/code.html",
    "live-mutation/LiveMutationExperience.html": "/prototype/synapse_live_mutation_experience/code.html",
    "error-recovery/ErrorRecovery.html": "/prototype/synapse_error_recovery_self_healing/code.html",
}

app = FastAPI(
    title=settings.app_name,
    version="1.0.0",
    description="ED-01: Live-Mutating Generative UI Learning OS Backend",
)

app.add_middleware(GZipMiddleware, minimum_size=500)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def add_performance_and_security_headers(request: Request, call_next):
    response = await call_next(request)
    path = request.url.path
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    if path.startswith("/static/vendor/") and path.endswith(".js"):
        response.headers.setdefault("Cache-Control", "public, max-age=604800, immutable")
    elif path.startswith("/static/") and path.endswith((".png", ".jpg", ".jpeg", ".webp", ".svg", ".ico")):
        response.headers.setdefault("Cache-Control", "public, max-age=604800, immutable")
    elif path.startswith("/static/") and path.endswith((".js", ".css")):
        ttl = "86400, immutable" if request.query_params.get("v") else "300"
        response.headers.setdefault("Cache-Control", f"public, max-age={ttl}")
    elif path.startswith("/prototype/") and path.endswith(".html"):
        response.headers.setdefault("Cache-Control", "public, max-age=60")
    elif path.startswith("/api/") and "/stream" not in path:
        response.headers.setdefault("Cache-Control", "no-store")
    return response

app.include_router(health.router)
app.include_router(language.router)
app.include_router(clarify.router)
app.include_router(generation.router)
app.include_router(sessions.router)
app.include_router(telemetry.router)
app.include_router(tutor.router)
app.include_router(mutations.router)
app.include_router(repair.router)


@app.get("/", include_in_schema=False)
def root_redirect() -> RedirectResponse:
    """Redirect root URL to the integrated jantra.AI landing page."""
    return RedirectResponse(url="/prototype/synapse_landing_page/code.html")


for alias_path, target_url in STITCH_ALIASES.items():
    def _make_alias(dest: str):
        def _redirect_alias(request: Request) -> RedirectResponse:
            qs = request.url.query
            return RedirectResponse(url=f"{dest}?{qs}" if qs else dest)
        return _redirect_alias

    app.get(f"/prototype/{alias_path}", include_in_schema=False)(_make_alias(target_url))


static_dir = BASE_DIR / "static"
if static_dir.exists():
    app.mount("/static", StaticFiles(directory=str(static_dir)), name="static")

if FRONTEND_DIR.exists():
    app.mount(
        "/prototype",
        StaticFiles(directory=str(FRONTEND_DIR), html=True),
        name="stitch-prototype",
    )
