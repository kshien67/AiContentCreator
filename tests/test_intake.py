import json

import pytest

from core import intake


@pytest.mark.parametrize("value,platform", [
    ("https://www.instagram.com/somecook/", "instagram"),
    ("https://www.tiktok.com/@chef.budget", "tiktok"),
    ("https://youtube.com/@cookwithme", "youtube"),
    ("@somecook", "instagram"),
    ("chef.budget", "instagram"),
    ("instagram.com/somecook", "instagram"),
    ("tt:@chef.budget", "tiktok"),
    ("https://example.com/foo", "other"),
])
def test_detect_platform(value, platform):
    assert intake.detect_platform(value) == platform


def test_add_creator_dedupes_url_variants(fresh_intake):
    c1, created1 = intake.add_creator("https://www.instagram.com/SomeCook/", "budget hooks", "telegram")
    c2, created2 = intake.add_creator("instagram.com/somecook", "updated note")
    assert created1 and not created2
    assert c1["id"] == "CR-001" and c1["platform"] == "instagram" and c1["added_via"] == "telegram"
    assert c1["status"] == "active" and c1["analyzed_video_ids"] == [] and c1["last_scraped_at"] is None
    assert len(intake.list_creators()) == 1
    assert intake.list_creators()[0]["focus_note"] == "updated note"
    c3, _ = intake.add_creator("https://www.tiktok.com/@other")
    assert c3["id"] == "CR-002"


def test_pause_creator(fresh_intake):
    c, _ = intake.add_creator("@a")
    intake.set_creator_status(c["id"], "paused")
    assert intake.list_creators() == [] and len(intake.list_creators(None)) == 1


@pytest.mark.parametrize("concept,category", [
    ("RM8 creamy mushroom pasta for lazy weeknights", "budget"),
    ("Day 3 cooking a meal to get my girl to say yes", "series_story"),
    ("15 minute garlic butter noodles after work", "quick_meal"),
    ("cheap student fried rice", "budget"),
])
def test_categorize(concept, category):
    assert intake.categorize_idea(concept) == category


def test_add_idea_assigns_id_and_cost(fresh_intake):
    i1 = intake.add_idea("RM8 creamy mushroom pasta for lazy weeknights", added_via="telegram")
    i2 = intake.add_idea("honey garlic chicken")
    assert (i1["id"], i2["id"]) == ("IDEA-001", "IDEA-002")
    assert i1["status"] == "queued" and i1["cost_hint"] == "RM8" and i1["created_at"]
    assert [i["id"] for i in intake.list_ideas()] == ["IDEA-001", "IDEA-002"]
    with pytest.raises(ValueError):
        intake.add_idea("   ")


def test_normalize_fills_manual_edits(fresh_intake):
    p = fresh_intake
    p.CREATORS_FILE.write_text(json.dumps({"creators": [
        {"id": "CR-004", "handle_or_url": "@existing"},
        {"handle_or_url": "https://www.tiktok.com/@newcook", "focus_note": "plating"},
        "https://instagram.com/barestring",
        {"handle_or_url": "@EXISTING"},  # duplicate -> dropped
    ]}), encoding="utf-8")
    p.IDEAS_FILE.write_text(json.dumps({"ideas": [
        {"concept": "RM5 egg fried rice"}, "Day 1 cooking for my girl",
    ]}), encoding="utf-8")

    report = intake.normalize_all()
    creators = intake.list_creators(None)
    ideas = intake.list_ideas(None)
    assert report == {"creators_fixed": 3, "ideas_fixed": 2}
    assert [c["id"] for c in creators] == ["CR-004", "CR-005", "CR-006"]
    assert creators[1]["platform"] == "tiktok" and creators[1]["focus_note"] == "plating"
    assert [(i["id"], i["category"]) for i in ideas] == [("IDEA-001", "budget"), ("IDEA-002", "series_story")]
    assert intake.normalize_all() == {"creators_fixed": 0, "ideas_fixed": 0}  # idempotent


def test_normalize_rejects_garbage(fresh_intake):
    fresh_intake.IDEAS_FILE.write_text(json.dumps({"ideas": [{"notes": "no concept"}]}), encoding="utf-8")
    with pytest.raises(ValueError):
        intake.normalize_all()
