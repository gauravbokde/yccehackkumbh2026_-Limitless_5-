from collections import defaultdict, deque
import html
from threading import Lock
import time

from fastapi import HTTPException, Request, status

from app.config import settings


def sanitize_text(value: str) -> str:
    """Escape HTML special characters in untrusted text."""
    return html.escape(value or "", quote=True)


def build_sandbox_csp(script_origin: str | None = None) -> str:
    """Return a strict yet media/vendor-capable Content Security Policy for the generated learning iframe."""
    extra_script = f" {script_origin}" if script_origin else ""
    return (
        "default-src 'none'; "
        f"script-src 'unsafe-inline'{extra_script}; "
        "style-src 'unsafe-inline'; "
        "img-src 'self' data: blob: https:; "
        "font-src 'self' data: https:; "
        "connect-src 'none'; "
        "frame-ancestors 'self';"
    )


class RateLimiter:
    """Simple sliding-window in-memory rate limiter for expensive AI endpoints."""

    def __init__(self, max_requests: int | None = None, window_seconds: int = 60) -> None:
        self.max_requests = max_requests or settings.rate_limit_per_minute
        self.window_seconds = window_seconds
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = Lock()

    def check(self, key: str) -> None:
        now = time.monotonic()
        with self._lock:
            bucket = self._hits[key]
            cutoff = now - self.window_seconds
            while bucket and bucket[0] < cutoff:
                bucket.popleft()
            if len(bucket) >= self.max_requests:
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail="Rate limit exceeded. Please wait briefly before making another AI request.",
                )
            bucket.append(now)


ai_rate_limiter = RateLimiter()


def enforce_ai_rate_limit(request: Request) -> None:
    """FastAPI dependency to rate-limit AI endpoints per client IP."""
    client_ip = request.client.host if request.client else "unknown"
    ai_rate_limiter.check(client_ip)
