"""Canonical filesystem layout. Every module resolves paths through here.

Set the SIMMER_ROOT environment variable to point the studio at a different
root (used by tests to run against a throwaway copy).
"""
from __future__ import annotations

import os
from filelock import FileLock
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
SFX_DIR = ASSETS_DIR / "sfx"
LOGS_DIR = ROOT / "logs"

SETTINGS_FILE = CONFIG_DIR / "settings.yaml"
BRAND_KIT_FILE = CONFIG_DIR / "brand_kit.json"
CREATORS_FILE = CONFIG_DIR / "creators_watchlist.json"
IDEAS_FILE = CONFIG_DIR / "my_ideas.json"
SERIES_FILE = CONFIG_DIR / "series_state.json"
CALENDAR_FILE = CONFIG_DIR / "content_calendar.json"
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
ORCHESTRATOR_STATE_FILE = STATE_DIR / "orchestrator_state.json"

ALL_DIRS = [
    CONFIG_DIR, MEMORY_DIR, STATE_DIR, INBOX_DIR, WORKSPACE_DIR, OUTPUT_DIR,
    FONTS_DIR, BGM_DIR, SFX_DIR, LOGS_DIR,
]


def ensure_dirs() -> None:
    for d in ALL_DIRS:
        d.mkdir(parents=True, exist_ok=True)


def sanitize_project_name(project: str) -> str:
    """Validate that a project slug is a safe single directory component."""
    name = str(project or "").strip()
    if (
        not name
        or name in {".", ".."}
        or any(ord(ch) < 32 or ch in ("/", "\\", ":", "\x00") for ch in name)
        or ".." in Path(name).parts
    ):
        raise ValueError(f"Invalid project name: {project!r}")
    return name


def project_inbox(project: str) -> Path:
    """Return `inbox/<project>/` after validating `project` cannot traverse out."""
    safe = sanitize_project_name(project)
    base = INBOX_DIR.resolve()
    p = INBOX_DIR / safe
    if not p.resolve().is_relative_to(base):
        raise ValueError(f"Project inbox path escapes studio root: {project!r}")
    return p


def resolve_inbox_clip(clip_name: str, inbox_dir: Path) -> Path:
    """Resolve an EDL clip reference strictly within `inbox_dir`."""
    raw = str(clip_name or "").strip()
    if not raw or "\x00" in raw:
        raise ValueError(f"Invalid clip reference in EDL: {clip_name!r}")
    base = inbox_dir.resolve()
    p = Path(raw)
    cand = (p if p.is_absolute() else (inbox_dir / p)).resolve()
    if not cand.is_relative_to(base) or cand == base:
        raise ValueError(f"EDL clip path escapes project inbox: {clip_name!r}")
    if not cand.is_file():
        raise FileNotFoundError(f"EDL references missing clip '{clip_name}' (looked in {inbox_dir})")
    return cand


def project_workspace(project: str) -> Path:
    safe = sanitize_project_name(project)
    p = WORKSPACE_DIR / safe
    if not p.resolve().is_relative_to(WORKSPACE_DIR.resolve()):
        raise ValueError(f"Project workspace path escapes studio root: {project!r}")
    p.mkdir(parents=True, exist_ok=True)
    return p


def project_output(project: str) -> Path:
    safe = sanitize_project_name(project)
    p = OUTPUT_DIR / safe
    if not p.resolve().is_relative_to(OUTPUT_DIR.resolve()):
        raise ValueError(f"Project output path escapes studio root: {project!r}")
    p.mkdir(parents=True, exist_ok=True)
    return p


def project_lock(project: str, timeout_sec: float = 30.0) -> FileLock:
    """Return a cross-process FileLock guarding pipeline/render work for `project`."""
    safe = sanitize_project_name(project)
    locks_dir = STATE_DIR / "locks"
    locks_dir.mkdir(parents=True, exist_ok=True)
    return FileLock(str(locks_dir / f"{safe}.lock"), timeout=timeout_sec)
