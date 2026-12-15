"""Settings loader: config/settings.yaml with environment-variable overrides.

Any key can be overridden with SIMMER__<SECTION>__<KEY>, e.g.
    SIMMER__TELEGRAM__BOT_TOKEN=123:abc
    SIMMER__GEMINI__API_KEY=...
Secrets therefore never need to live in the YAML file if you prefer env vars.
"""
from __future__ import annotations

import copy
import os
from functools import lru_cache
from typing import Any

import yaml

from core import paths

DEFAULTS: dict[str, Any] = {
    "studio": {
        "name": "Simmer & Cut Studio",
        "timezone": "Asia/Kuala_Lumpur",
        "language": "en",
        "currency": "RM",
        "audio_mode": "asmr_bgm",
        "daily_sync_time": "09:00",
        "publish_window": {"mode": "scheduled", "time": "18:30"},
    },
    "gemini": {"api_key": "", "model": "gemini-2.5-flash", "vision_model": "gemini-2.5-flash"},
    "llm": {
        "provider": "auto",
        "full_skills": True,
        "ollama_url": "http://127.0.0.1:11434",
        "ollama_model": "gemma3:4b",
        "lmstudio_url": "http://127.0.0.1:1234/v1",
        "lmstudio_model": "local-model",
        "timeout_sec": 90,
    },
    "telegram": {"bot_token": "", "chat_id": "", "status_debounce_sec": 3},
    "instagram": {"ig_user_id": "", "access_token": "", "graph_api_version": "v23.0",
                  "publish_poll_interval_sec": 10, "publish_poll_timeout_sec": 600},
    "storage": {
        "provider": "r2",
        "r2": {"account_id": "", "access_key_id": "", "secret_access_key": "",
               "bucket": "", "public_base_url": ""},
        "supabase": {"url": "", "service_key": "", "bucket": ""},
    },
    "research": {"max_videos_per_creator": 5, "ytdlp_cookies_file": "", "ytdlp_cookies_from_browser": ""},
    "editor": {"whisper_model": "small", "whisper_device": "auto", "bgm_duck_db": -20,
               "crf": 20, "preset": "medium", "caption_style": "karaoke", "tts_voice": ""},
    "office": {"api_host": "127.0.0.1", "api_port": 8765},
}

ENV_PREFIX = "SIMMER__"


def _deep_merge(base: dict, override: dict) -> dict:
    out = copy.deepcopy(base)
    for k, v in (override or {}).items():
        if isinstance(v, dict) and isinstance(out.get(k), dict):
            out[k] = _deep_merge(out[k], v)
        else:
            out[k] = v
    return out


def _apply_env(cfg: dict) -> dict:
    for key, value in os.environ.items():
        if not key.startswith(ENV_PREFIX):
            continue
        parts = [p.lower() for p in key[len(ENV_PREFIX):].split("__") if p]
        node = cfg
        for p in parts[:-1]:
            node = node.setdefault(p, {})
        node[parts[-1]] = value
    return cfg


@lru_cache(maxsize=1)
def get_settings() -> dict[str, Any]:
    file_cfg: dict = {}
    if paths.SETTINGS_FILE.exists():
        with open(paths.SETTINGS_FILE, "r", encoding="utf-8") as f:
            file_cfg = yaml.safe_load(f) or {}
    return _apply_env(_deep_merge(DEFAULTS, file_cfg))


def reload_settings() -> dict[str, Any]:
    get_settings.cache_clear()
    return get_settings()


def get(dotted: str, default: Any = None) -> Any:
    node: Any = get_settings()
    for part in dotted.split("."):
        if not isinstance(node, dict) or part not in node:
            return default
        node = node[part]
    return node


class MissingSetting(RuntimeError):
    pass


def require(dotted: str) -> Any:
    value = get(dotted)
    if value in (None, ""):
        env = ENV_PREFIX + dotted.upper().replace(".", "__")
        raise MissingSetting(f"Missing setting '{dotted}'. Set it in config/settings.yaml or env var {env}.")
    return value
