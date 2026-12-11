"""Unified LLM + Vision JSON client for all Simmer & Cut Studio agents.

Supports:
  - Google Gemini 2.5 Flash (`gemini.api_key`)
  - Local Ollama (`http://127.0.0.1:11434`, e.g., `gemma3:4b` text + vision)
  - Local LM Studio / OpenAI-compatible server (`http://127.0.0.1:1234/v1`)
  - `auto` mode: Gemini (if key set) -> Local Ollama (if running) -> None (offline fallback)

Automatically injects each agent's bound `SKILL.md` playbooks + `.agents/product-marketing.md`
via `core.skill_loader.build_agent_skill_prompt`. When `llm.full_skills` is true, full
skill documents are fed without truncation.
"""
from __future__ import annotations

import base64
import json
import logging
import re
from pathlib import Path
from typing import Any, Optional

import httpx

from core import settings, skill_loader

log = logging.getLogger("simmer.llm")


def strip_json_fences(raw: str) -> str:
    s = (raw or "").strip()
    if s.startswith("```"):
        s = re.sub(r"^```[a-zA-Z]*\s*", "", s)
        s = re.sub(r"\s*```$", "", s)
    return s.strip()


def _extract_json_object(raw: str) -> Optional[dict[str, Any]]:
    cleaned = strip_json_fences(raw)
    try:
        parsed = json.loads(cleaned)
        if isinstance(parsed, dict):
            return parsed
    except json.JSONDecodeError:
        pass
    # Try locating outermost JSON object if model wrapped it in prose
    m = re.search(r"\{.*\}", cleaned, re.DOTALL)
    if m:
        try:
            parsed = json.loads(m.group(0))
            if isinstance(parsed, dict):
                return parsed
        except json.JSONDecodeError:
            pass
    return None


def _build_full_prompt(
    prompt: str,
    agent_id: Optional[str],
    max_chars_per_skill: Optional[int],
) -> str:
    if not agent_id:
        return prompt
    full_skills = bool(settings.get("llm.full_skills", True))
    limit = max_chars_per_skill if max_chars_per_skill is not None else (100_000 if full_skills else 1400)
    skill_block = skill_loader.build_agent_skill_prompt(
        agent_id,
        max_chars_per_skill=limit,
        include_context=True,
    )
    if not skill_block:
        return prompt
    return f"{skill_block}\n\n---\n\n{prompt}"


def _encode_image_b64(path: Path) -> Optional[str]:
    try:
        return base64.b64encode(path.read_bytes()).decode("ascii")
    except Exception:
        return None


def _call_gemini(
    prompt: str,
    images: list[Path],
    *,
    temperature: float,
) -> Optional[dict[str, Any]]:
    api_key = str(settings.get("gemini.api_key", "") or "").strip()
    if not api_key:
        return None
    try:
        from google import genai
        from google.genai import types
        from PIL import Image
    except Exception:
        return None

    model_name = settings.get("gemini.vision_model" if images else "gemini.model", "gemini-2.5-flash")
    contents: list[Any] = [prompt]
    for img_path in images[:10]:
        try:
            with Image.open(img_path) as im:
                contents.append(im.copy())
        except Exception:
            continue

    try:
        client = genai.Client(api_key=api_key)
        resp = client.models.generate_content(
            model=model_name,
            contents=contents,
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                temperature=temperature,
            ),
        )
        return _extract_json_object(resp.text or "")
    except Exception as exc:
        log.warning("Gemini request failed: %s", exc)
        return None


def _call_ollama(
    prompt: str,
    images: list[Path],
    *,
    temperature: float,
) -> Optional[dict[str, Any]]:
    base_url = str(settings.get("llm.ollama_url", "http://127.0.0.1:11434")).rstrip("/")
    model = str(settings.get("llm.ollama_model", "gemma3:4b"))
    timeout = float(settings.get("llm.timeout_sec", 90))

    msg: dict[str, Any] = {"role": "user", "content": prompt}
    encoded = [b for p in images[:6] if (b := _encode_image_b64(p))]
    if encoded:
        msg["images"] = encoded

    payload = {
        "model": model,
        "messages": [msg],
        "format": "json",
        "stream": False,
        "options": {"temperature": temperature, "num_ctx": 16384},
    }
    try:
        with httpx.Client(timeout=timeout) as client:
            r = client.post(f"{base_url}/api/chat", json=payload)
            if r.status_code != 200:
                return None
            data = r.json()
            text = (data.get("message") or {}).get("content", "")
            return _extract_json_object(text)
    except Exception:
        return None


def _call_lmstudio(
    prompt: str,
    images: list[Path],
    *,
    temperature: float,
) -> Optional[dict[str, Any]]:
    base_url = str(settings.get("llm.lmstudio_url", "http://127.0.0.1:1234/v1")).rstrip("/")
    model = str(settings.get("llm.lmstudio_model", "local-model"))
    timeout = float(settings.get("llm.timeout_sec", 90))

    content: Any = prompt
    if images:
        parts: list[dict[str, Any]] = [{"type": "text", "text": prompt}]
        for p in images[:6]:
            b64 = _encode_image_b64(p)
            if b64:
                parts.append({"type": "image_url", "image_url": {"url": f"data:image/jpeg;base64,{b64}"}})
        content = parts

    payload = {
        "model": model,
        "messages": [{"role": "user", "content": content}],
        "temperature": temperature,
    }
    try:
        with httpx.Client(timeout=timeout) as client:
            r = client.post(f"{base_url}/chat/completions", json=payload)
            if r.status_code != 200:
                return None
            data = r.json()
            text = (((data.get("choices") or [{}])[0]).get("message") or {}).get("content", "")
            return _extract_json_object(text)
    except Exception:
        return None


def generate_json(
    prompt: str,
    *,
    images: Optional[list[Path]] = None,
    agent_id: Optional[str] = None,
    temperature: float = 0.4,
    max_chars_per_skill: Optional[int] = None,
    dry_run: bool = False,
) -> tuple[Optional[dict[str, Any]], str]:
    """Generate structured JSON using the configured LLM provider.

    Returns `(parsed_dict_or_none, provider_used)` where `provider_used` is one of
    `'gemini'`, `'ollama'`, `'lmstudio'`, or `'offline'`.
    """
    if dry_run:
        return None, "offline"

    provider = str(settings.get("llm.provider", "auto") or "auto").strip().lower()
    if provider == "offline":
        return None, "offline"

    imgs = list(images or [])
    full_prompt = _build_full_prompt(prompt, agent_id, max_chars_per_skill)

    order: list[str]
    if provider == "gemini":
        order = ["gemini"]
    elif provider == "ollama":
        order = ["ollama"]
    elif provider == "lmstudio":
        order = ["lmstudio"]
    else:  # auto
        order = ["gemini", "ollama"]

    for p in order:
        if p == "gemini":
            res = _call_gemini(full_prompt, imgs, temperature=temperature)
            if res is not None:
                return res, "gemini"
        elif p == "ollama":
            res = _call_ollama(full_prompt, imgs, temperature=temperature)
            if res is not None:
                return res, "ollama"
        elif p == "lmstudio":
            res = _call_lmstudio(full_prompt, imgs, temperature=temperature)
            if res is not None:
                return res, "lmstudio"

    return None, "offline"
