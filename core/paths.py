"""Canonical filesystem layout. Every module resolves paths through here.

Set the SIMMER_ROOT environment variable to point the studio at a different
root (used by tests to run against a throwaway copy).
"""
from __future__ import annotations

import os
from pathlib import Path

ROOT = Path(os.environ.get("SIMMER_ROOT") or Path(__file__).resolve().parents[1])

CONFIG_DIR = ROOT / "config"
MEMORY_DIR = ROOT / "memory"
STATE_DIR = ROOT / "state"
INBOX_DIR = ROOT / "inbox"
WORKSPACE_DIR = ROOT / "workspace"
OUTPUT_DIR = ROOT / "output"
ASSETS_DIR = ROOT / "assets"
FONTS_DIR = ASSETS_DIR / "fonts"
BGM_DIR = ASSETS_DIR / "bgm"
LOGS_DIR = ROOT / "logs"

SETTINGS_FILE = CONFIG_DIR / "settings.yaml"
CREATORS_FILE = CONFIG_DIR / "creators_watchlist.json"
IDEAS_FILE = CONFIG_DIR / "my_ideas.json"
SERIES_FILE = CONFIG_DIR / "series_state.json"
AGENT_SKILL_BINDINGS_FILE = CONFIG_DIR / "agent_skill_bindings.json"
PRODUCT_MARKETING_FILE = ROOT / ".agents" / "product-marketing.md"
GLOBAL_SKILLS_DIR = Path(
    os.environ.get("SIMMER_SKILLS_DIR") or (Path.home() / ".gemini" / "config" / "skills")
)

HOOK_LIBRARY_FILE = MEMORY_DIR / "hook_library.json"
PLAYBOOK_FILE = MEMORY_DIR / "creative_playbook.json"
ANALYTICS_FILE = MEMORY_DIR / "analytics_log.json"
AGENT_SKILLS_FILE = MEMORY_DIR / "agent_skills.json"

OFFICE_STATE_FILE = STATE_DIR / "office_state.json"
TELEGRAM_STATE_FILE = STATE_DIR / "telegram_state.json"

ALL_DIRS = [
    CONFIG_DIR, MEMORY_DIR, STATE_DIR, INBOX_DIR, WORKSPACE_DIR, OUTPUT_DIR,
    FONTS_DIR, BGM_DIR, LOGS_DIR,
]


def ensure_dirs() -> None:
    for d in ALL_DIRS:
        d.mkdir(parents=True, exist_ok=True)


def project_workspace(project: str) -> Path:
    p = WORKSPACE_DIR / project
    p.mkdir(parents=True, exist_ok=True)
    return p


def project_output(project: str) -> Path:
    p = OUTPUT_DIR / project
    p.mkdir(parents=True, exist_ok=True)
    return p
