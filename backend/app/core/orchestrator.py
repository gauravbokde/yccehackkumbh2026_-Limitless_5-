import asyncio
from collections import OrderedDict
from collections.abc import AsyncIterator
import json
from threading import Lock
from typing import Any

from app.config import settings
from app.core.generation_engine import GenerationEngine, generation_engine
from app.core.language_detector import resolve_language
from app.core.mutation_engine import MutationEngine, mutation_engine
from app.core.repair_engine import RepairEngine, repair_engine
from app.core.showcase_labs import match_showcase_lab
from app.core.simulation_engine import SimulationEngine, simulation_engine
from app.core.telemetry_engine import TelemetryEngine, telemetry_engine
from app.core.topic_analyzer import TopicAnalyzer, topic_analyzer
from app.core.tutor_engine import TutorEngine, tutor_engine
from app.models.events import MutationCommand, TelemetryEvent
from app.models.requests import GenerateRequest, MutationRequest, RepairRequest, TelemetryRequest, TutorRequest
from app.models.responses import (
    GenerateResponse,
    MutationResponse,
    RepairResponse,
    SessionDetailResponse,
    TelemetryResponse,
    TutorResponse,
)
from app.services.session_service import SessionService, session_service
from app.utils.security import build_sandbox_csp


def _sse_event(event_name: str, data: dict[str, Any]) -> str:
    return f"event: {event_name}\ndata: {json.dumps(data)}\n\n"


class Orchestrator:
    """Coordinates Modules A-G across generation, streaming, telemetry, tutor, mutation, and repair."""

    def __init__(
        self,
        sessions: SessionService | None = None,
        analyzer: TopicAnalyzer | None = None,
        generator: GenerationEngine | None = None,
        simulator: SimulationEngine | None = None,
        telemetry: TelemetryEngine | None = None,
        tutor: TutorEngine | None = None,
        mutator: MutationEngine | None = None,
        repairer: RepairEngine | None = None,
    ) -> None:
        self.sessions = sessions or session_service
        self.analyzer = analyzer or topic_analyzer
        self.generator = generator or generation_engine
        self.simulator = simulator or simulation_engine
        self.telemetry = telemetry or telemetry_engine
        self.tutor = tutor or tutor_engine
        self.mutator = mutator or mutation_engine
        self.repairer = repairer or repair_engine
        self._cache_lock = Lock()
        self._gen_cache: OrderedDict[tuple[str, str, str], tuple[Any, Any, Any]] = OrderedDict()

    def _cache_key(self, topic: str, difficulty: str, language: str) -> tuple[str, str, str]:
        return (topic.strip().lower(), difficulty.strip().lower(), language.strip().lower())

    def _cache_get(self, key: tuple[str, str, str]):
        with self._cache_lock:
            entry = self._gen_cache.get(key)
            if entry is None:
                return None
            self._gen_cache.move_to_end(key)
            analysis, app, validation = entry
            return (
                analysis.model_copy(deep=True),
                app.model_copy(deep=True),
                validation.model_copy(deep=True),
            )

    def _cache_set(self, key: tuple[str, str, str], analysis, app, validation) -> None:
        if not validation.valid:
            return
        with self._cache_lock:
            self._gen_cache[key] = (
                analysis.model_copy(deep=True),
                app.model_copy(deep=True),
                validation.model_copy(deep=True),
            )
            self._gen_cache.move_to_end(key)
            while len(self._gen_cache) > 64:
                self._gen_cache.popitem(last=False)

    def _use_single_pass(self) -> bool:
        return self.analyzer is topic_analyzer and self.generator is generation_engine

    def _run_generation(self, topic: str, difficulty: str, language: str):
        key = self._cache_key(topic, difficulty, language)
        if self._use_single_pass():
            showcase = match_showcase_lab(topic=topic, language=language)
            if showcase is not None:
                return showcase
            cached = self._cache_get(key)
            if cached is not None:
                return cached
            try:
                analysis, generated_app, validation = self.generator.generate_combined(
                    topic=topic,
                    difficulty=difficulty,
                    language=language,
                )
                self._cache_set(key, analysis, generated_app, validation)
                return analysis, generated_app, validation
            except Exception:
                # Safe fallback to classic 2-step flow if combined JSON parsing ever fails
                pass
        analysis = self.analyzer.analyze(topic=topic, difficulty=difficulty, language=language)
        generated_app, validation = self.generator.generate(
            topic=topic,
            analysis=analysis,
            difficulty=difficulty,
            language=language,
        )
        return analysis, generated_app, validation

    def generate_experience(self, request: GenerateRequest) -> GenerateResponse:
        resolved_lang = resolve_language(request.topic, request.language)
        session = self.sessions.create_session(
            topic=request.topic,
            difficulty=request.difficulty,
            language=resolved_lang.language,
        )
        analysis, generated_app, validation = self._run_generation(
            topic=request.topic,
            difficulty=request.difficulty,
            language=resolved_lang.language,
        )
        sim_state = self.simulator.initialize_state(analysis, generated_app.initial_state)

        session.topic_analysis = analysis
        session.generated_app = generated_app
        session.simulation_state = sim_state
        session.status = "ready" if validation.valid else "validation_failed"
        self.sessions.save_session(session)

        return GenerateResponse(
            session_id=session.session_id,
            app_version=session.app_version,
            topic_analysis=analysis,
            generated_app=generated_app,
            validation=validation,
            sandbox_csp=build_sandbox_csp(),
            detected_language=resolved_lang.language,
            text_direction=resolved_lang.direction,
        )

    async def stream_generation(self, session_id: str) -> AsyncIterator[str]:
        """Stream generation progress and artifacts over SSE with clean cancellation handling."""
        session = self.sessions.get_session(session_id)
        try:
            yield _sse_event(
                "status",
                {
                    "session_id": session_id,
                    "stage_index": 0,
                    "message": "Understanding your topic and learning objectives...",
                },
            )
            await asyncio.sleep(0)

            resolved_lang = resolve_language(session.topic, session.language)
            if session.language != resolved_lang.language:
                session.language = resolved_lang.language
                self.sessions.save_session(session)

            if session.topic_analysis is None and session.generated_app is None and self._use_single_pass():
                yield _sse_event(
                    "ui_generation_started",
                    {
                        "session_id": session_id,
                        "stage_index": 2,
                        "message": "Synthesizing 3D interactive simulation in one fast pass...",
                    },
                )
                await asyncio.sleep(0)
                analysis, generated_app, validation = await asyncio.to_thread(
                    self._run_generation,
                    session.topic,
                    session.difficulty,
                    resolved_lang.language,
                )
                sim_state = self.simulator.initialize_state(analysis, generated_app.initial_state)
                session.topic_analysis = analysis
                session.generated_app = generated_app
                session.simulation_state = sim_state
                session.status = "ready" if validation.valid else "validation_failed"
                self.sessions.save_session(session)
                yield _sse_event(
                    "analysis_complete",
                    {
                        "session_id": session_id,
                        "stage_index": 1,
                        "topic_name": analysis.topic_name,
                        "subject": analysis.subject_category,
                        "detected_language": resolved_lang.language,
                        "text_direction": resolved_lang.direction,
                    },
                )
            else:
                if session.topic_analysis is None:
                    analysis = await asyncio.to_thread(
                        self.analyzer.analyze,
                        session.topic,
                        session.difficulty,
                        resolved_lang.language,
                    )
                    session.topic_analysis = analysis
                    self.sessions.save_session(session)
                else:
                    analysis = session.topic_analysis

                yield _sse_event(
                    "analysis_complete",
                    {
                        "session_id": session_id,
                        "stage_index": 1,
                        "topic_name": analysis.topic_name,
                        "subject": analysis.subject_category,
                        "detected_language": resolved_lang.language,
                        "text_direction": resolved_lang.direction,
                    },
                )
                yield _sse_event(
                    "ui_generation_started",
                    {
                        "session_id": session_id,
                        "stage_index": 2,
                        "message": "Synthesizing interactive UI components...",
                    },
                )
                await asyncio.sleep(0)

                if session.generated_app is None:
                    generated_app, validation = await asyncio.to_thread(
                        self.generator.generate,
                        session.topic,
                        analysis,
                        session.difficulty,
                        session.language,
                    )
                    sim_state = self.simulator.initialize_state(analysis, generated_app.initial_state)
                    session.generated_app = generated_app
                    session.simulation_state = sim_state
                    session.status = "ready" if validation.valid else "validation_failed"
                    self.sessions.save_session(session)
                else:
                    generated_app = session.generated_app
                    from app.utils.validators import validate_generated_app
                    validation = validate_generated_app(generated_app)

            # Stream UI artifact preview chunks
            html_preview = generated_app.html
            chunk_size = max(400, len(html_preview) // 3) if html_preview else 1
            for idx in range(0, len(html_preview), chunk_size):
                yield _sse_event(
                    "ui_chunk",
                    {
                        "session_id": session_id,
                        "stage_index": 3,
                        "chunk": html_preview[idx : idx + chunk_size],
                    },
                )
                await asyncio.sleep(0)

            yield _sse_event(
                "validation_complete",
                {
                    "session_id": session_id,
                    "stage_index": 4,
                    "validation": validation.model_dump(),
                },
            )
            yield _sse_event(
                "generation_complete",
                {
                    "session_id": session_id,
                    "stage_index": 5,
                    "app_version": session.app_version,
                    "generated_app": generated_app.model_dump(),
                    "topic_analysis": analysis.model_dump(),
                    "sandbox_csp": build_sandbox_csp(),
                },
            )
        except asyncio.CancelledError:
            return
        except Exception as exc:
            yield _sse_event("error", {"session_id": session_id, "detail": str(exc)})

    def handle_telemetry(self, session_id: str, request: TelemetryRequest) -> TelemetryResponse:
        session = self.sessions.get_session(session_id)
        event = TelemetryEvent(
            type=request.type,
            session_id=session_id,
            event_id=request.event_id,
            payload=request.payload,
        )
        session, deduplicated, warnings = self.telemetry.process_event(session, event)
        if deduplicated:
            return TelemetryResponse(
                accepted=True,
                deduplicated=True,
                session_id=session_id,
                simulation_state=session.simulation_state.parameters,
                computed_outputs=session.simulation_state.computed_outputs,
            )

        tutor_feedback: TutorResponse | None = None
        mutation_cmd: MutationCommand | None = None
        if settings.ai_configured and request.payload.get("request_tutor_reasoning"):
            try:
                param = request.payload.get("parameter", "simulation")
                val = request.payload.get("value", "")
                tutor_feedback = self.tutor.reason(
                    session=session,
                    student_message=f"Student adjusted {param} to {val}. Explain the effect on the system.",
                )
                if tutor_feedback.mutation_required:
                    mutation_cmd = self.mutator.decide_and_build(
                        session=session,
                        current_ui_state={},
                        latest_telemetry=request.payload,
                        tutor_decision=tutor_feedback.model_dump(),
                    )
            except Exception as exc:
                warnings.append(f"AI tutor reasoning skipped for this event: {exc}")

        self.sessions.save_session(session)
        return TelemetryResponse(
            accepted=True,
            deduplicated=False,
            session_id=session_id,
            simulation_state=session.simulation_state.parameters,
            computed_outputs=session.simulation_state.computed_outputs,
            validation_warnings=warnings,
            tutor_feedback=tutor_feedback,
            mutation=mutation_cmd,
        )

    def handle_tutor(self, session_id: str, request: TutorRequest) -> TutorResponse:
        session = self.sessions.get_session(session_id)
        if request.simulation_state:
            updated_sim, _ = self.simulator.apply_update(session.simulation_state, request.simulation_state)
            session.simulation_state = updated_sim
        response = self.tutor.reason(
            session=session,
            student_message=request.message,
            simulation_state_override=request.simulation_state,
            language=request.language,
        )
        self.sessions.save_session(session)
        return response

    def handle_mutation(self, session_id: str, request: MutationRequest) -> MutationResponse:
        session = self.sessions.get_session(session_id)
        command = self.mutator.decide_and_build(
            session=session,
            current_ui_state=request.current_ui_state,
            latest_telemetry=request.latest_telemetry,
            requested_mutation=request.requested_mutation,
            tutor_decision=request.tutor_decision,
        )
        self.sessions.save_session(session)
        return MutationResponse(
            session_id=session_id,
            applied=True,
            preserved_state=session.simulation_state.parameters,
            mutation=command,
        )

    def handle_repair(self, session_id: str, request: RepairRequest) -> RepairResponse:
        session = self.sessions.get_session(session_id)
        repaired, app, validation_passed, failure_reason = self.repairer.attempt_repair(
            session=session,
            error_message=request.error_message,
            stack_trace=request.stack_trace,
            code_context=request.code_context,
        )
        self.sessions.save_session(session)
        return RepairResponse(
            session_id=session_id,
            repaired=repaired,
            repair_attempts=session.repair_attempts,
            max_attempts=settings.max_repair_attempts,
            validation_passed=validation_passed,
            app_version=session.app_version,
            generated_app=app,
            failure_reason=failure_reason,
        )

    def get_session_detail(self, session_id: str) -> SessionDetailResponse:
        session = self.sessions.get_session(session_id)
        return SessionDetailResponse(
            session_id=session.session_id,
            topic=session.topic,
            difficulty=session.difficulty,
            language=session.language,
            status=session.status,
            app_version=session.app_version,
            topic_analysis=session.topic_analysis,
            generated_app=session.generated_app,
            simulation_state=session.simulation_state.parameters,
            computed_outputs=session.simulation_state.computed_outputs,
            telemetry_summary={
                "total_events": len(session.interaction_history),
                "recent_events": session.interaction_history[-10:],
            },
            tutor_conversation=[t.model_dump() for t in session.tutor_conversation],
            mutation_history=[m.model_dump() for m in session.mutation_history],
            repair_history=[r.model_dump() for r in session.repair_history],
            learning_progress=session.learning_progress,
        )


orchestrator = Orchestrator()
