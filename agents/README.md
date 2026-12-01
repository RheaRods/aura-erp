# agents

Python FastAPI + CrewAI service. **LLM reasoning only.** Called by Laravel, never by React.

```
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
uvicorn main:app --port 8001 --reload
```

- `GET /health`: the liveness check Laravel calls before using an agent. If it fails, the UI falls back to manual mode.
- `procurement/`: the procurement agents.
