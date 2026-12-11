"""Phase 2 tests for Agent 1: Elena (agents/researcher.py) & /api/scan."""
from __future__ import annotations

import json

from fastapi.testclient import TestClient

import api_server
from agents import researcher, state_manager
from core import intake, paths
from core.jsonstore import read_json


def test_elena_dry_run_creator_scan_and_idempotency(fresh_intake, fresh_state):
    # Reset hook library to clean baseline for deterministic assertions
    base_hooks = read_json(paths.HOOK_LIBRARY_FILE, {})
    seed_count = len(base_hooks.get("templates", []))

    c, created = intake.add_creator(
        "https://www.instagram.com/crispybudgetchef/",
        "RM8 crispy noodles with fast sizzle hook",
        added_via="telegram",
    )
    assert created is True

    res1 = researcher.run_scan(dry_run=True, include_retrospective=False)
    assert res1["ok"] is True
    assert res1["creators"]["creators_checked"] == 1
    assert res1["creators"]["videos_analyzed"] == 1
    assert len(res1["creators"]["templates_added"]) == 1

    new_tpl_id = res1["creators"]["templates_added"][0]
    hooks = read_json(paths.HOOK_LIBRARY_FILE, {})
    assert len(hooks["templates"]) == seed_count + 1
    tpl = next(t for t in hooks["templates"] if t["id"] == new_tpl_id)
    assert tpl["weight_score"] == 1.10
    assert tpl["status"] == "testing"
    assert tpl["source_type"] == "creator_ref"

    # Re-running scan must skip the already-analyzed video ID
    res2 = researcher.run_scan(dry_run=True, include_retrospective=False)
    assert res2["creators"]["videos_analyzed"] == 0
    assert res2["creators"]["templates_added"] == []

    # Verify Elena reported live status into office_state.json
    st = state_manager.get_state()
    assert st["agents"]["elena"]["status"] == "IDLE"
    assert any(a["status"] == "DONE" for a in st["agents"]["elena"]["activity"])


def test_elena_idea_blueprinting_pairs_highest_weight_template(fresh_intake, fresh_state):
    idea = intake.add_idea("RM8 creamy mushroom pasta for lazy weeknights", added_via="telegram")
    assert idea["category"] == "budget"

    bp = researcher.blueprint_single_idea(idea["id"], dry_run=True)
    assert bp is not None
    assert bp["idea_id"] == idea["id"]
    assert "hook_text" in bp and bp["hook_text"]
    assert "opening_payoff_shot" in bp
    assert len(bp["shot_list"]) >= 3

    # Verify blueprint persisted both in my_ideas.json and workspace/blueprints/<id>.json
    saved_ideas = intake.list_ideas(status="queued")
    found = next(i for i in saved_ideas if i["id"] == idea["id"])
    assert found["blueprint"]["template_id"] == bp["template_id"]

    bp_file = paths.WORKSPACE_DIR / "blueprints" / f"{idea['id']}.json"
    assert bp_file.is_file()
    assert json.loads(bp_file.read_text(encoding="utf-8"))["hook_text"] == bp["hook_text"]


def test_elena_closed_loop_learning_retrospective_weights_and_playbook(fresh_state):
    # Prepare isolated hook library with a winner template and a weak template near retirement
    hooks_doc = {
        "version": 1,
        "updated_at": None,
        "weight_rules": dict(researcher.DEFAULT_WEIGHT_RULES),
        "templates": [
            {
                "id": "tpl_winner",
                "name": "Winner Sizzle Hook",
                "source_type": "creator_ref",
                "source_ref": "CR-001:v1",
                "category": "budget",
                "hook_type": "price_reveal",
                "visual_hook": {"start_sec": 0.0, "end_sec": 2.0, "shot_type": "closeup_handheld", "description": "sizzle"},
                "text_hook_formula": "{dish} for {cost}",
                "placeholders": ["dish", "cost"],
                "avg_cut_sec": 1.5,
                "target_duration_sec": 29,
                "audio_ratio": {"asmr": 0.7, "bgm": 0.3},
                "weight_score": 1.10,
                "status": "testing",
                "uses": 1,
                "perf_history": [],
            },
            {
                "id": "tpl_weak",
                "name": "Slow Cold Pan",
                "source_type": "creator_ref",
                "source_ref": "CR-002:v1",
                "category": "quick_meal",
                "hook_type": "slow_intro",
                "visual_hook": {"start_sec": 0.0, "end_sec": 2.0, "shot_type": "side_tripod", "description": "slow"},
                "text_hook_formula": "{dish}",
                "placeholders": ["dish"],
                "avg_cut_sec": 3.0,
                "target_duration_sec": 50,
                "audio_ratio": {"asmr": 0.5, "bgm": 0.5},
                "weight_score": 0.50,
                "status": "testing",
                "uses": 2,  # this next post will be use #3 -> eligible for demotion & retirement!
                "perf_history": [],
            },
        ],
    }
    paths.HOOK_LIBRARY_FILE.write_text(json.dumps(hooks_doc, indent=2), encoding="utf-8")

    # Seed analytics_log.json with baseline posts + 1 strong winner + 1 weak loser
    analytics_doc = {
        "version": 1,
        "updated_at": None,
        "baseline": {"window": 10, "score": None, "post_ids": []},
        "posts": [
            {
                "post_id": "ig_base_1",
                "template_id": None,
                "hook_type": "payoff_preview",
                "duration_sec": 32,
                "avg_cut_sec": 1.8,
                "posted_hour": 18,
                "views": 1000,
                "saved": 50,
                "shares": 20,
                "avg_watch_time": 18.0,
                "retrospected": True,
            },
            {
                "post_id": "ig_winner",
                "template_id": "tpl_winner",
                "hook_type": "price_reveal",
                "duration_sec": 28,
                "avg_cut_sec": 1.5,
                "posted_hour": 19,
                "views": 1000,
                "saved": 140,   # 14% save rate
                "shares": 60,   # 6% share rate
                "avg_watch_time": 26.0,  # ~93% completion
                "retrospected": False,
            },
            {
                "post_id": "ig_weak",
                "template_id": "tpl_weak",
                "hook_type": "slow_intro",
                "duration_sec": 48,
                "avg_cut_sec": 3.1,
                "posted_hour": 13,
                "views": 1000,
                "saved": 5,
                "shares": 2,
                "avg_watch_time": 8.0,
                "retrospected": False,
            },
        ],
    }
    paths.ANALYTICS_FILE.write_text(json.dumps(analytics_doc, indent=2), encoding="utf-8")

    retro = researcher.run_learning_retrospective()
    assert retro["posts_evaluated"] == 2
    assert len(retro["promoted"]) == 1
    assert retro["promoted"][0]["template_id"] == "tpl_winner"
    assert retro["promoted"][0]["new"] == 1.25

    assert len(retro["retired"]) == 1
    assert retro["retired"][0]["template_id"] == "tpl_weak"
    assert retro["retired"][0]["new"] == 0.35

    updated_hooks = read_json(paths.HOOK_LIBRARY_FILE, {})
    by_id = {t["id"]: t for t in updated_hooks["templates"]}
    assert by_id["tpl_winner"]["status"] == "proven"
    assert by_id["tpl_winner"]["weight_score"] == 1.25
    assert by_id["tpl_weak"]["status"] == "retired"
    assert by_id["tpl_weak"]["weight_score"] == 0.35

    # Playbook rules distilled cleanly
    playbook = read_json(paths.PLAYBOOK_FILE, {})
    assert playbook["rules"]["reel_length_sec"]["target"] == 28.0
    assert 19 in playbook["rules"]["best_posted_hours"]

    # Idempotency check: re-running does NOT double-promote or double-demote
    retro2 = researcher.run_learning_retrospective()
    assert retro2["posts_evaluated"] == 0
    assert retro2["promoted"] == []


def test_api_scan_and_hooks_endpoints(fresh_intake, fresh_state):
    intake.add_idea("10-minute crispy garlic butter tofu", added_via="office")
    client = TestClient(api_server.app)

    resp = client.post("/api/scan", json={"dry_run": True, "include_retrospective": False})
    assert resp.status_code == 200
    body = resp.json()
    assert body["scan"]["ok"] is True
    assert body["scan"]["blueprints"]["blueprints_created"] >= 1

    hooks_resp = client.get("/api/hooks")
    assert hooks_resp.status_code == 200
    assert "templates" in hooks_resp.json()
