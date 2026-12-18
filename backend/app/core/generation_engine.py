from app.models.responses import GeneratedApp, TopicAnalysis, ValidationReport
from app.services.llm_service import LLMService, llm_service
from app.utils.prompts import build_combined_generation_prompt, build_generation_prompt
from app.utils.validators import validate_generated_app


class GenerationEngine:
    """Module B: Generates genuinely new, self-contained 3D HTML/CSS/JS learning interfaces via LLM."""

    def __init__(self, llm: LLMService | None = None) -> None:
        self.llm = llm or llm_service

    def generate(
        self,
        topic: str,
        analysis: TopicAnalysis,
        difficulty: str = "beginner",
        language: str = "English",
    ) -> tuple[GeneratedApp, ValidationReport]:
        system_instruction, user_prompt = build_generation_prompt(
            topic=topic,
            analysis_json=analysis.model_dump(),
            difficulty=difficulty,
            language=language,
        )
        raw = self.llm.generate_json(system_instruction=system_instruction, user_prompt=user_prompt, temperature=0.35)
        raw.setdefault("topic", analysis.topic_name)
        generated_app = GeneratedApp.model_validate(raw)
        validation = validate_generated_app(generated_app)
        return generated_app, validation

    def generate_combined(
        self,
        topic: str,
        difficulty: str = "beginner",
        language: str = "English",
    ) -> tuple[TopicAnalysis, GeneratedApp, ValidationReport]:
        """Single-pass analysis + 3D simulation generation (~2x faster than two sequential calls)."""
        system_instruction, user_prompt = build_combined_generation_prompt(
            topic=topic,
            difficulty=difficulty,
            language=language,
        )
        raw = self.llm.generate_json(
            system_instruction=system_instruction,
            user_prompt=user_prompt,
            temperature=0.35,
        )
        raw_analysis = dict(raw.get("topic_analysis") or {})
        raw_app = dict(raw.get("generated_app") or raw)
        raw_analysis.setdefault("topic_name", raw_app.get("title") or topic)
        raw_analysis.setdefault("subject_category", "STEM")
        # Normalize occasional LLM dict-shaped `variables` / `important_variables` into lists
        if isinstance(raw_app.get("variables"), dict):
            raw_app["variables"] = [
                {"name": k, "default": v} for k, v in raw_app["variables"].items()
            ]
        elif not isinstance(raw_app.get("variables"), list):
            raw_app["variables"] = []
        if isinstance(raw_analysis.get("important_variables"), dict):
            raw_analysis["important_variables"] = [
                {"name": k, "label": k, "default": v}
                for k, v in raw_analysis["important_variables"].items()
            ]
        if not isinstance(raw_app.get("initial_state"), dict):
            raw_app["initial_state"] = {}
        analysis = TopicAnalysis.model_validate(raw_analysis)
        raw_app.setdefault("topic", analysis.topic_name)
        generated_app = GeneratedApp.model_validate(raw_app)
        validation = validate_generated_app(generated_app)
        return analysis, generated_app, validation


generation_engine = GenerationEngine()
