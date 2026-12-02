"""Settings from agents/.env. There are no database settings here on purpose."""
from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path

from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parent.parent / ".env")

# provider (CrewAI's name for it) -> env var holding its key
PROVIDERS = {
    "gemini": "GEMINI_API_KEY",
    "openai": "OPENAI_API_KEY",
    "anthropic": "ANTHROPIC_API_KEY",
    "ollama": None,  # local, no key
}


def _flag(name: str) -> bool:
    return os.getenv(name, "").strip().lower() in {"1", "true", "yes", "on"}


@dataclass(frozen=True)
class Settings:
    provider: str
    model: str
    fake: bool
    timeout: int
    api_key: str = field(repr=False)
    token: str = field(repr=False)
    ollama_url: str = "http://localhost:11434"

    @property
    def problem(self) -> str | None:
        """Why a real LLM can't be used, or None. Never contains a secret."""
        if self.fake:
            return None
        if self.provider not in PROVIDERS:
            return f"LLM_PROVIDER must be one of: {', '.join(PROVIDERS)}."
        if not self.model:
            return "LLM_MODEL is not set."
        key_name = PROVIDERS[self.provider]
        if key_name and not self.api_key:
            return f"{key_name} is not set."
        return None

    @property
    def model_label(self) -> str:
        return "fake (canned demo output)" if self.fake else f"{self.provider}/{self.model}"


def get_settings() -> Settings:
    """Read on every call, so tests can change the environment."""
    provider = os.getenv("LLM_PROVIDER", "gemini").strip().lower()
    key_name = PROVIDERS.get(provider)
    return Settings(
        provider=provider,
        model=os.getenv("LLM_MODEL", "").strip(),
        fake=_flag("AGENTS_FAKE_LLM"),
        # Below Laravel's 30 s, so this service gives up first with a clear error.
        timeout=int(os.getenv("LLM_TIMEOUT_SECONDS", "25")),
        api_key=os.getenv(key_name, "").strip() if key_name else "",
        token=os.getenv("AGENTS_API_TOKEN", "").strip(),
        ollama_url=os.getenv("OLLAMA_BASE_URL", "http://localhost:11434").strip(),
    )
