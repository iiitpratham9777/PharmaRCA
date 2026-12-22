"""Thin Groq wrapper. The API key is read from the backend environment only."""
import json
import re

from . import config


class LLMError(Exception):
    pass


def call_json(system: str, user: str, max_tokens: int = 3000) -> dict:
    if not config.GROQ_API_KEY:
        raise LLMError("GROQ_API_KEY is not set. Add it to backend/.env and restart the server.")
    try:
        from groq import Groq

        client = Groq(api_key=config.GROQ_API_KEY)
        resp = client.chat.completions.create(
            model=config.GROQ_MODEL,
            temperature=0.1,
            max_tokens=max_tokens,
            response_format={"type": "json_object"},
            messages=[{"role": "system", "content": system}, {"role": "user", "content": user}],
        )
        raw = resp.choices[0].message.content or "{}"
    except Exception as e:  # network, auth, rate-limit...
        raise LLMError(f"Groq request failed: {e}") from e
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        m = re.search(r"\{.*\}", raw, re.S)
        if m:
            try:
                return json.loads(m.group(0))
            except json.JSONDecodeError:
                pass
        raise LLMError("The model returned invalid JSON. Try again.")
