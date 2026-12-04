# The AI service as it runs online (Vercel builds this; see vercel.json and DEPLOY.md).
# Private: only the backend can reach it. Keys come from the host's environment variables, never from this image.
FROM python:3.12-slim
WORKDIR /app

# Only /tmp is sure to be writable. Nothing there is kept.
# The first answer after a quiet time also waits for CrewAI to load, so the limit is higher than the local 25 s.
ENV PYTHONUNBUFFERED=1 HOME=/tmp PORT=80 AGENTS_FAKE_LLM=false \
    LLM_PROVIDER=gemini LLM_MODEL=gemini-3.5-flash-lite LLM_TIMEOUT_SECONDS=55

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
# Stops the build, not the live site, if the AI library can't load. Makes no call.
RUN GEMINI_API_KEY=build-check python -c "from core.llm import _llm; from core.settings import get_settings; _llm(get_settings()); import main"

CMD ["sh", "-c", "exec uvicorn main:app --host 0.0.0.0 --port ${PORT}"]
