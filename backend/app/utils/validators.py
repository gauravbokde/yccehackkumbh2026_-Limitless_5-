import re
from typing import Any

from app.config import settings
from app.models.events import MutationAction, MutationCommand
from app.models.responses import GeneratedApp, ValidationReport


FORBIDDEN_JS_PATTERNS: list[tuple[str, str]] = [
    (r"\bwindow\s*\.\s*parent\b", "Access to window.parent is forbidden in sandboxed apps."),
    (r"\bwindow\s*\.\s*top\b", "Access to window.top is forbidden in sandboxed apps."),
    (r"\bparent\s*\.\s*document\b", "Access to parent.document is forbidden."),
    (r"\bdocument\s*\.\s*cookie\b", "Access to document.cookie is forbidden."),
    (r"\b(localStorage|sessionStorage|indexedDB)\b", "Browser storage access is forbidden inside generated sandbox."),
    (r"\beval\s*\(", "Dynamic eval() execution is forbidden."),
    (r"\bnew\s+Function\b", "Dynamic Function constructor is forbidden."),
    (r"\bfetch\s*\(", "Direct network fetch() from generated sandbox is forbidden; emit telemetry via postMessage."),
    (r"\bXMLHttpRequest\b", "Direct XMLHttpRequest from generated sandbox is forbidden."),
    (r"\bWebSocket\b", "Direct WebSocket from generated sandbox is forbidden."),
    (r"<\s*script\b", "Nested <script> tags are not allowed inside JavaScript payload."),
]

FORBIDDEN_HTML_PATTERNS: list[tuple[str, str]] = [
    (r"<\s*script\b[^>]*\bsrc\s*=", "External <script src=...> tags are forbidden."),
    (r"<\s*iframe\b", "Nested <iframe> tags inside generated HTML are forbidden."),
    (r"javascript\s*:", "javascript: URIs are forbidden in generated HTML."),
]


def _has_balanced_delimiters(code: str) -> bool:
    """Check basic (), {}, [] balance outside strings and single-line comments."""
    stack: list[str] = []
    pairs = {")": "(", "}": "{", "]": "["}
    in_quote: str | None = None
    escaped = False
    i = 0
    n = len(code)
    while i < n:
        ch = code[i]
        if in_quote:
            if escaped:
                escaped = False
            elif ch == "\\":
                escaped = True
            elif ch == in_quote:
                in_quote = None
            i += 1
            continue
        if ch == "/" and i + 1 < n and code[i + 1] == "/":
            nl = code.find("\n", i)
            i = n if nl == -1 else nl + 1
            continue
        if ch == "/" and i + 1 < n and code[i + 1] == "*":
            end = code.find("*/", i + 2)
            i = n if end == -1 else end + 2
            continue
        if ch in ("'", '"', "`"):
            in_quote = ch
        elif ch in ("(", "{", "["):
            stack.append(ch)
        elif ch in (")", "}", "]"):
            if not stack or stack[-1] != pairs[ch]:
                return False
            stack.pop()
        i += 1
    return not stack and in_quote is None


def validate_generated_app(app: GeneratedApp) -> ValidationReport:
    """Validate model-generated HTML, CSS, and JavaScript without executing any code on the server."""
    errors: list[str] = []
    warnings: list[str] = []

    if not app.html.strip():
        errors.append("Generated HTML cannot be empty.")
    if not app.javascript.strip():
        errors.append("Generated JavaScript cannot be empty.")

    total_chars = len(app.html) + len(app.css) + len(app.javascript)
    if total_chars > settings.max_generated_code_chars:
        errors.append(
            f"Generated code size ({total_chars} chars) exceeds limit ({settings.max_generated_code_chars})."
        )

    for pattern, msg in FORBIDDEN_HTML_PATTERNS:
        if re.search(pattern, app.html, re.IGNORECASE):
            errors.append(msg)

    for pattern, msg in FORBIDDEN_JS_PATTERNS:
        if re.search(pattern, app.javascript, re.IGNORECASE):
            errors.append(msg)

    if app.javascript.strip() and not _has_balanced_delimiters(app.javascript):
        errors.append("Generated JavaScript contains unbalanced brackets, braces, or string quotes.")

    if "postMessage" not in app.javascript and "emitTelemetry" not in app.javascript:
        warnings.append("Generated JS does not explicitly call telemetry helper; parent wrapper will bridge inputs.")

    return ValidationReport(valid=len(errors) == 0, warnings=warnings, errors=errors)


def validate_mutation_command(command: MutationCommand) -> MutationCommand:
    """Ensure mutation instruction uses an allowlisted action and contains no unsafe HTML/script payloads."""
    if command.action not in set(MutationAction):
        raise ValueError(f"Unsupported mutation action: {command.action}")

    serialized = str(command.payload)
    if re.search(r"<\s*script\b|javascript\s*:|\bon\w+\s*=", serialized, re.IGNORECASE):
        raise ValueError("Unsafe script or inline event handler detected in mutation payload.")

    def _clean(obj: Any) -> Any:
        if isinstance(obj, str):
            return obj.replace("<script", "&lt;script").replace("</script", "&lt;/script")
        if isinstance(obj, list):
            return [_clean(item) for item in obj]
        if isinstance(obj, dict):
            return {str(k): _clean(v) for k, v in obj.items()}
        return obj

    command.payload = _clean(command.payload)
    return command
