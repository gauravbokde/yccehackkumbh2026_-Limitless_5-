# EVAL_REPORT — jantra.AI (ED-01)

> **Status:** Template ready for live LLM evaluation. Automated mocked unit/integration tests pass (`tests/test_generation.py`, `tests/test_telemetry.py`, `tests/test_mutations.py`, `tests/test_sessions.py`, `tests/test_repair.py`). Live 10-prompt measurements below must be recorded after setting `GEMINI_API_KEY` in `backend/.env`.

## Evaluation Criteria

1. Generates a new interactive interface tailored to the unseen prompt (no static template fallback).
2. Controls work and transmit exact values via `postMessage` (`LAB_STATE`).
3. Mathematical calculations match deterministic checks.
4. AI tutor responds accurately to real simulation state.
5. In-place `UI_MUTATION` preserves existing simulation state.
6. Runtime error triggers at most 1 automatic repair and passes validation.

## 10 Unseen Educational Prompts Benchmark Matrix

| # | Prompt | Domain | Generated? | Controls Work? | Math Accurate? | Telemetry Exact? | Tutor Context-Aware? | In-Place Mutation? | Repair Attempted? | Notes / Failure Analysis |
|---|--------|--------|------------|----------------|----------------|------------------|----------------------|--------------------|-------------------|--------------------------|
| 1 | Explain binary search on a sorted list | CS / Algorithms | Pending live run | Pending | Pending | Pending | Pending | Pending | Pending | — |
| 2 | Visualize merge sort divide and conquer | CS / Algorithms | Pending live run | Pending | Pending | Pending | Pending | Pending | Pending | — |
| 3 | Simulate Newton's second law (F = m * a) | Physics | Pending live run | Pending | Pending | Pending | Pending | Pending | Pending | — |
| 4 | Demonstrate Ohm's law in a DC circuit | Electronics | Pending live run | Pending | Pending | Pending | Pending | Pending | Pending | — |
| 5 | Interactive derivative & tangent slope in calculus | Mathematics | Pending live run | Pending | Pending | Pending | Pending | Pending | Pending | — |
| 6 | Demonstrate projectile motion with angle & speed | Physics | Pending live run | Pending | Pending | Pending | Pending | Pending | Pending | — |
| 7 | How does a PID controller stabilize a drone? | Control Eng | Pending live run | Pending | Pending | Pending | Pending | Pending | Pending | — |
| 8 | Visualize gradient descent on a 2D loss surface | Machine Learning | Pending live run | Pending | Pending | Pending | Pending | Pending | Pending | — |
| 9 | Explore binomial probability & coin flip trials | Probability | Pending live run | Pending | Pending | Pending | Pending | Pending | Pending | — |
| 10 | Simulate Bayes' theorem diagnostic test updating | STEM / Stats | Pending live run | Pending | Pending | Pending | Pending | Pending | Pending | — |

## Known Limitations & Observations

- **Live LLM Key Required for Generative UI & Tutor Reasoning:** By design, `LLMService` returns HTTP `503` when `GEMINI_API_KEY` (or `OPENAI_API_KEY`) is unset rather than fabricating static templates or fake AI reasoning.
- **In-Memory Session Storage:** Sessions reset on server restart; `StorageService` is abstracted so Supabase/PostgreSQL can replace `InMemoryStorageService` without changing core engines.
- **Single-Attempt Repair Cap:** `RepairEngine` strictly enforces `MAX_REPAIR_ATTEMPTS = 1` to avoid infinite LLM repair loops.
