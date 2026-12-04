# agents

Python FastAPI + CrewAI service. **LLM judgment and language only.** Called by Laravel, never by React.

- No database access and no DB credentials: Laravel sends the data, checks the JSON that comes back, and saves it.
- Code does the numbers. A sentence with a number or link that isn't in the input is dropped (`core/grounding.py`).
- Every endpoint needs `Authorization: Bearer <AGENTS_API_TOKEN>`. Without a configured token the service stays closed.
- Input and output are strict Pydantic models. Anything that doesn't fit is refused (422 input, 502 output) and Laravel falls back to manual mode.
- `AGENTS_FAKE_LLM=true` gives canned, deterministic answers without a key.

| Path | What |
|---|---|
| `core/` | settings, token check, the one LLM call (`llm.py`), grounding |
| `procurement/` | the three procurement agents |
| `tests/` | `python -m pytest`: always fake, never calls a model |
| `smoke_real.py` | one real call per agent with the key from `.env`, seed data only |

Setup and run: see [SETUP.md](../SETUP.md).
