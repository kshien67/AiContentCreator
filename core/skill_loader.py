"""Skill discovery & prompt-injection loader for Simmer & Cut Studio AI agents.

Reads per-agent skill bindings from `config/agent_skill_bindings.json`, resolves
the corresponding `SKILL.md` files from global Antigravity skills
(`~/.gemini/config/skills/<id>/SKILL.md`) or workspace `.agents/skills/`, and
builds compact, structured prompt blocks paired with `.agents/product-marketing.md`.
"""
from __future__ import annotations

import re
from pathlib import Path
from typing import Any

from core import jsonstore, paths

_FRONTMATTER_RE = re.compile(r"^---\s*\r?\n(.*?)\r?\n---\s*\r?\n?", re.DOTALL)


def _parse_frontmatter(raw: str) -> tuple[dict[str, str], str]:
    match = _FRONTMATTER_RE.match(raw)
    if not match:
        return {}, raw.strip()
    meta_block = match.group(1)
    body = raw[match.end() :].strip()
    meta: dict[str, str] = {}
    for line in meta_block.splitlines():
        m = re.match(r"^\s*([a-zA-Z0-9_-]+)\s*:\s*(.+?)\s*$", line)
        if m:
            k, v = m.group(1).strip(), m.group(2).strip().strip('"').strip("'")
            meta[k] = v
    return meta, body


def _resolve_skill_file(skill_id: str) -> Path | None:
    candidates = [
        paths.ROOT / ".agents" / "skills" / skill_id / "SKILL.md",
        paths.GLOBAL_SKILLS_DIR / skill_id / "SKILL.md",
    ]
    for cand in candidates:
        if cand.is_file():
            return cand
    return None


def load_bindings() -> dict[str, Any]:
    return jsonstore.read_json(
        paths.AGENT_SKILL_BINDINGS_FILE,
        default={"version": 1, "agents": {}},
    )


def load_product_marketing_context() -> str:
    if paths.PRODUCT_MARKETING_FILE.is_file():
        return paths.PRODUCT_MARKETING_FILE.read_text(encoding="utf-8").strip()
    return ""


def get_agent_equipped_skills(agent_id: str) -> list[dict[str, Any]]:
    """Return metadata + install status for every skill bound to `agent_id`."""
    bindings = load_bindings()
    agent_cfg = bindings.get("agents", {}).get(agent_id, {})
    results: list[dict[str, Any]] = []
    for entry in agent_cfg.get("skills", []):
        sid = entry["id"]
        skill_file = _resolve_skill_file(sid)
        meta: dict[str, str] = {}
        if skill_file is not None:
            meta, _ = _parse_frontmatter(skill_file.read_text(encoding="utf-8", errors="replace"))
        results.append(
            {
                "id": sid,
                "label": entry.get("label") or meta.get("name") or sid,
                "tier": entry.get("tier", "primary"),
                "role_usage": entry.get("role_usage", ""),
                "version": meta.get("version"),
                "description": meta.get("description", ""),
                "installed": skill_file is not None,
                "path": str(skill_file) if skill_file is not None else None,
            }
        )
    return results


def get_all_equipped_skills() -> dict[str, list[dict[str, Any]]]:
    bindings = load_bindings()
    return {
        agent_id: get_agent_equipped_skills(agent_id)
        for agent_id in bindings.get("agents", {}).keys()
    }


def build_agent_skill_prompt(
    agent_id: str,
    *,
    max_chars_per_skill: int = 1400,
    include_context: bool = True,
) -> str:
    """Build a compact system-prompt appendix injecting the agent's bound SKILL.md rules."""
    sections: list[str] = []

    if include_context:
        ctx = load_product_marketing_context()
        if ctx:
            sections.append(f"## Studio Product Marketing Context\n{ctx}")

    equipped = get_agent_equipped_skills(agent_id)
    for sk in equipped:
        if not sk["installed"] or not sk["path"]:
            continue
        raw = Path(sk["path"]).read_text(encoding="utf-8", errors="replace")
        _, body = _parse_frontmatter(raw)
        excerpt = body[:max_chars_per_skill].strip()
        if len(body) > max_chars_per_skill:
            excerpt += "\n...[truncated]"
        sections.append(
            f"## Equipped Skill: {sk['label']} ({sk['id']}, {sk['tier']})\n"
            f"Studio focus: {sk['role_usage']}\n\n{excerpt}"
        )

    return "\n\n---\n\n".join(sections)
