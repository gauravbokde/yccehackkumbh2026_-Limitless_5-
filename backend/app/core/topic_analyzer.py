from app.models.responses import TopicAnalysis
from app.services.llm_service import LLMService, llm_service
from app.utils.prompts import build_topic_analysis_prompt


class TopicAnalyzer:
    """Module A: Structured concept & pedagogical analysis across STEM and CS topics."""

    def __init__(self, llm: LLMService | None = None) -> None:
        self.llm = llm or llm_service

    def analyze(self, topic: str, difficulty: str = "beginner", language: str = "English") -> TopicAnalysis:
        system_instruction, user_prompt = build_topic_analysis_prompt(
            topic=topic, difficulty=difficulty, language=language
        )
        raw = self.llm.generate_json(system_instruction=system_instruction, user_prompt=user_prompt, temperature=0.2)
        return TopicAnalysis.model_validate(raw)


topic_analyzer = TopicAnalyzer()
