"""Tests for per-agent marketing & design skill bindings and prompt injection."""
from __future__ import annotations

from fastapi.testclient import TestClient

import api_server
from core import skill_loader


def test_equipped_skills_bound_to_specific_agents():
    all_eq = skill_loader.get_all_equipped_skills()

    elena_ids = {s["id"] for s in all_eq["elena"]}
    maya_ids = {s["id"] for s in all_eq["maya"]}
    marcus_ids = {s["id"] for s in all_eq["marcus"]}
    chloe_ids = {s["id"] for s in all_eq["chloe"]}

    assert {"content-strategy", "marketing-psychology", "pricing", "ab-testing"} <= elena_ids
    assert {"copywriting", "seo-audit", "ai-seo", "programmatic-seo"} <= maya_ids
    assert "marketing-psychology" in marcus_ids
    assert {"copywriting", "ab-testing"} <= chloe_ids

    # All 8 installed marketing skills must resolve cleanly on disk
    for aid in ("elena", "maya"):
        for sk in all_eq[aid]:
            assert sk["installed"] is True, f"Skill {sk['id']} missing for {aid}"
            assert sk["path"] is not None


def test_build_agent_skill_prompt_includes_context_and_playbooks():
    prompt = skill_loader.build_agent_skill_prompt("elena", max_chars_per_skill=400)
    assert "Simmer & Cut Studio" in prompt
    assert "RM" in prompt
    assert "Content Strategy" in prompt
    assert "Marketing Psychology" in prompt
    assert "Pricing Strategy" in prompt
    assert "A/B Testing" in prompt


def test_api_skills_exposes_equipped_skills():
    client = TestClient(api_server.app)
    resp = client.get("/api/skills")
    assert resp.status_code == 200
    body = resp.json()
    assert "equipped_skills" in body
    assert len(body["equipped_skills"]["elena"]) == 4
    assert len(body["equipped_skills"]["maya"]) == 4


def test_system_doctor_detects_installed_vs_missing_skills(tmp_path, monkeypatch):
    from core import paths, studio_review

    # All 14 bound skills across all 5 agents resolve on disk
    doc_ok = studio_review.run_system_doctor()
    assert doc_ok["skills"]["equipped_count"] == 14
    assert doc_ok["skills"]["installed_count"] == 14
    assert doc_ok["skills"]["missing_ids"] == []
    assert doc_ok["skills"]["all_installed"] is True

    # Pointing global skills dir to an empty temp directory must report missing skills cleanly
    empty_skills = tmp_path / "empty_skills"
    empty_skills.mkdir()
    monkeypatch.setattr(paths, "GLOBAL_SKILLS_DIR", empty_skills)
    doc_missing = studio_review.run_system_doctor()
    assert doc_missing["skills"]["equipped_count"] == 14
    assert doc_missing["skills"]["installed_count"] == 0
    assert doc_missing["skills"]["all_installed"] is False
    assert "content-strategy" in doc_missing["skills"]["missing_ids"]
    assert "frontend-design" in doc_missing["skills"]["missing_ids"]
    assert "ui-animation" in doc_missing["skills"]["missing_ids"]
