"""Regression tests for backend audit P0/P1/copy fixes."""
from __future__ import annotations

import asyncio
import json
import subprocess
from datetime import datetime
from pathlib import Path
from types import SimpleNamespace
from zoneinfo import ZoneInfo

import pytest
from fastapi.testclient import TestClient
from PIL import Image

import api_server
import orchestrator
from agents import editor, publisher, researcher, thumbnailer
from comms import telegram_bot
from core import content_calendar, paths, settings, studio_review
from core.jsonstore import read_json, write_json
from core.schemas import CaptionBrief, EdlCut, EdlDocument


def _seed_minimal_project(project: str, *, valid_media: bool = True) -> Path:
    inbox_dir = paths.project_inbox(project)
    ws_dir = paths.project_workspace(project)
    out_dir = paths.project_output(project)
    inbox_dir.mkdir(parents=True, exist_ok=True)
    (inbox_dir / "01.mp4").write_bytes(b"stub")

    edl = EdlDocument(
        version=1,
        project=project,
        template_used="seed_payoff_first_quick",
        idea_id_used=None,
        source_type="hybrid",
        hook_type="payoff_preview",
        hook_text="RM8 Honey Garlic Chicken",
        cover_headline="RM8 HONEY CHICKEN",
        target_duration_sec=10.0,
        avg_cut_sec=2.0,
        cuts=[
            EdlCut(
                cut_index=0,
                clip="01.mp4",
                start_sec=0.0,
                end_sec=2.0,
                framing="closeup_handheld",
                motion_hint="cut_on_action",
                role="payoff_hook",
                overlay_text="RM8 Honey Garlic Chicken",
            ),
            EdlCut(
                cut_index=1,
                clip="01.mp4",
                start_sec=2.0,
                end_sec=4.0,
                framing="side_tripod",
                motion_hint="micro_zoom",
                role="cook_action",
                overlay_text="High-heat sear",
            ),
        ],
        thumbnail_candidates=[],
        caption_brief=CaptionBrief(
            dish_title="Honey Garlic Chicken",
            estimated_cost="RM8",
            cook_time_min=12,
            key_ingredients=["chicken", "honey", "garlic"],
            save_trigger_cta="Save for weeknights!",
            series_day=1,
        ),
    )
    write_json(ws_dir / "edl.json", edl.model_dump())

    if valid_media:
        ffmpeg = studio_review.media.get_ffmpeg_exe()
        assert ffmpeg
        subprocess.run(
            [
                ffmpeg,
                "-y",
                "-hide_banner",
                "-loglevel",
                "error",
                "-f",
                "lavfi",
                "-t",
                "9.0",
                "-i",
                "color=c=orange:s=1080x1920:r=30",
                "-f",
                "lavfi",
                "-t",
                "9.0",
                "-i",
                "anoisesrc=color=pink:amplitude=0.14",
                "-c:v",
                "libx264",
                "-preset",
                "ultrafast",
                "-pix_fmt",
                "yuv420p",
                "-c:a",
                "aac",
                "-b:a",
                "128k",
                "-shortest",
                str(out_dir / "final_reel.mp4"),
            ],
            check=True,
        )
        Image.new("RGB", (1080, 1920), (200, 120, 40)).save(str(out_dir / "cover.jpg"), format="JPEG")
        (out_dir / "caption.txt").write_text("RM8 Honey Garlic Chicken #budgetmeals\n", encoding="utf-8")
    return out_dir


def test_preflight_qa_optional_caption_2200_limit_and_stale_qa_error_unlink(fresh_state, monkeypatch):
    proj = "qa_unlink_proj"
    out_dir = _seed_minimal_project(proj, valid_media=True)
    (out_dir / "qa_error.log").write_text("stale failure from earlier run\n", encoding="utf-8")

    # Calling run_preflight_qa(project) without caption reads output/<project>/caption.txt
    qa_auto = publisher.run_preflight_qa(proj)
    assert qa_auto["passed"] is True

    # Caption limit < 2,200 chars aligned across Review Hub, API, and Pre-Flight QA
    qa_2199 = publisher.run_preflight_qa(proj, "a" * 2199)
    assert qa_2199["passed"] is True
    qa_2200 = publisher.run_preflight_qa(proj, "a" * 2200)
    assert qa_2200["passed"] is False
    with pytest.raises(ValueError, match="2,200"):
        studio_review.save_project_caption(proj, "a" * 2200)

    # Passing publish_project unlinks stale qa_error.log so studio_review no longer stays qa_failed
    res = publisher.publish_project(proj, dry_run=True)
    assert res["ok"] is True
    assert not (out_dir / "qa_error.log").exists()
    item = next(x for x in studio_review.list_output_projects() if x["project"] == proj)
    assert item["status"] == "dry_run_ready"

    # Non-dry-run /api/outputs/{proj}/rerender invokes run_preflight_qa without TypeError
    monkeypatch.setattr(editor, "render_reel", lambda *a, **kw: {"ok": True, "project": proj})
    monkeypatch.setattr(thumbnailer, "create_cover", lambda *a, **kw: {"ok": True, "project": proj})
    (out_dir / "qa_error.log").write_text("stale\n", encoding="utf-8")
    client = TestClient(api_server.app)
    r = client.post(f"/api/outputs/{proj}/rerender", json={"dry_run": False, "use_whisper": False})
    assert r.status_code == 200
    assert r.json()["qa"]["passed"] is True
    assert not (out_dir / "qa_error.log").exists()


def test_orchestrator_watcher_records_failure_and_avoids_spin_loop(fresh_state, monkeypatch):
    proj = "failing_watch_proj"
    inbox_dir = paths.project_inbox(proj)
    inbox_dir.mkdir(parents=True, exist_ok=True)
    (inbox_dir / "01.mp4").write_bytes(b"broken")

    calls = {"proj": 0}

    def _always_fail(project: str, **kw):
        if project == proj:
            calls["proj"] += 1
        raise RuntimeError("corrupt clip header")

    monkeypatch.setattr(orchestrator, "run_project_pipeline", _always_fail)
    write_json(paths.ORCHESTRATOR_STATE_FILE, orchestrator._default_orchestrator_state())

    runs1 = orchestrator.watch_inbox(poll_sec=0.06, settle_sec=0.0, dry_run=True, max_cycles=1)
    proj_runs1 = [r for r in runs1 if r["project"] == proj]
    assert len(proj_runs1) == 1
    assert proj_runs1[0]["ok"] is False
    assert calls["proj"] == 1

    # Second watch run with unchanged inbox must NOT spin-loop on the same failed fingerprint
    runs2 = orchestrator.watch_inbox(poll_sec=0.06, settle_sec=0.0, dry_run=True, max_cycles=2)
    assert [r for r in runs2 if r["project"] == proj] == []
    assert calls["proj"] == 1


def test_telegram_photo_clamp_none_guard_and_not_modified(tmp_path):
    cover = tmp_path / "cover.jpg"
    cover.write_bytes(b"\xff\xd8\xff\xd9")

    sent_photos: list[dict] = []

    class _FakeBot:
        async def send_photo(self, chat_id: int, photo, caption: str = ""):
            sent_photos.append({"chat_id": chat_id, "caption": caption})
            return SimpleNamespace(message_id=1)

        async def edit_message_text(self, chat_id: int, message_id: int, text: str):
            raise RuntimeError("BadRequest: Message is not modified")

        async def send_message(self, chat_id: int, text: str):
            return SimpleNamespace(message_id=2)

    bot = _FakeBot()
    ok = asyncio.run(
        telegram_bot.send_work_completion_report(
            cover_path=cover,
            title="Dish",
            hook_used="H" * 1400,
            source="idea",
            duration_sec=20.0,
            estimated_cost="RM8",
            bot=bot,
            chat_id=12345,
        )
    )
    assert ok is True
    assert len(sent_photos[0]["caption"]) <= 1024

    # None metrics/score in daily report must not raise TypeError
    report = telegram_bot.format_daily_learning_report(
        metrics_24h={"views": None, "reach": None, "saved": None, "shares": None, "avg_watch_time": None},
        metrics_7d={"views": None, "reach": None, "saved": None, "shares": None},
        top_reel={"title": "Test Reel", "composite_score": None},
        scan_result={},
    )
    assert "Avg Watch 0.0s" in report
    assert "Score: 0.000" in report

    # "message is not modified" caches _last_text to prevent repeated API calls
    write_json(
        paths.TELEGRAM_STATE_FILE,
        {"chat_id": 12345, "status_message_id": 55, "last_rendered_seq": 1, "last_edit_at": None},
    )
    syncer = telegram_bot.StatusBoardSync(bot=bot, chat_id=12345, debounce_sec=0.0)
    st = {
        "seq": 2,
        "updated_at": "2026-12-15T10:00:00+08:00",
        "low_power_mode": False,
        "studio": {"active_series_day": 1},
        "agents": {
            aid: {"status": "IDLE", "task_summary": "Ready", "progress_pct": None}
            for aid in ("elena", "marcus", "devon", "chloe", "maya")
        },
    }
    assert asyncio.run(syncer.sync_state(st)) is False
    assert syncer._last_text == telegram_bot.format_status_board(st)


def test_staged_publish_calendar_sync_and_live_publish_cleanup(fresh_state, fresh_intake, monkeypatch):
    proj = "staged_sync_proj"
    out_dir = _seed_minimal_project(proj, valid_media=True)
    write_json(paths.CALENDAR_FILE, {"version": 1, "updated_at": None, "slots": []})
    write_json(
        out_dir / "cover_ab.json",
        {"project": proj, "active_variant": "B", "variants": {}},
    )

    monkeypatch.setenv("SIMMER__STUDIO__PUBLISH_WINDOW__MODE", "scheduled")
    monkeypatch.setenv("SIMMER__STUDIO__PUBLISH_WINDOW__TIME", "18:30")
    settings.reload_settings()
    try:
        morning = datetime(2026, 12, 15, 10, 0, tzinfo=ZoneInfo("Asia/Kuala_Lumpur"))
        res = publisher.publish_project(proj, dry_run=False, immediate=False, now=morning)
        assert res["mode"] == "staged_defer"

        staged = read_json(out_dir / "staged_publish.json", {})
        assert staged["scheduled_date"] == "2026-12-15"
        assert staged["scheduled_time"] == "18:30"

        cal = content_calendar.get_calendar_view(start_date="2026-12-15", days=7)
        day0_items = cal["days"][0]["items"]
        assert any(it["item_id"] == proj and it["time"] == "18:30" for it in day0_items)

        # Also verify backward-compat fallback when staged_publish only has window.scheduled_for
        staged_legacy = dict(staged)
        staged_legacy.pop("scheduled_date", None)
        staged_legacy.pop("scheduled_time", None)
        write_json(out_dir / "staged_publish.json", staged_legacy)
        cal2 = content_calendar.get_calendar_view(start_date="2026-12-15", days=7)
        assert any(it["item_id"] == proj and it["time"] == "18:30" for it in cal2["days"][0]["items"])

        # Live publish updates staged_publish.json status to published and records cover_variant
        monkeypatch.setattr(
            publisher,
            "upload_media_pair",
            lambda p, r, c: {"provider": "r2", "bucket": "b", "video_key": "vk", "cover_key": "ck",
                             "video_url": "https://cdn.example/v.mp4", "cover_url": "https://cdn.example/c.jpg"},
        )
        monkeypatch.setattr(
            publisher,
            "publish_instagram_reel",
            lambda **kw: {"creation_id": "cr1", "post_id": "ig_999", "permalink": "https://ig/999", "status_code": "FINISHED"},
        )
        monkeypatch.setattr(publisher, "cleanup_media_keys", lambda info: {"cleaned": ["vk", "ck"], "errors": []})
        monkeypatch.setattr(publisher, "_notify_work_completion", lambda **kw: True)

        pub = publisher.publish_project(proj, dry_run=False, immediate=True, now=morning)
        assert pub["mode"] == "published"
        assert read_json(out_dir / "staged_publish.json")["status"] == "published"
        assert read_json(out_dir / "publish_receipt.json")["cover_variant"] == "B"
        assert read_json(paths.ANALYTICS_FILE)["posts"][-1]["cover_variant"] == "B"
    finally:
        monkeypatch.delenv("SIMMER__STUDIO__PUBLISH_WINDOW__MODE", raising=False)
        monkeypatch.delenv("SIMMER__STUDIO__PUBLISH_WINDOW__TIME", raising=False)
        settings.reload_settings()


def test_calendar_invalid_date_copy_and_researcher_hook_copy(fresh_intake):
    with pytest.raises(ValueError, match="Invalid calendar date"):
        content_calendar._validate_date("2026-99-99")

    tpl = {"text_hook_formula": "{dish} for {cost} per serving"}
    s1 = researcher._fill_hook_formula(
        {"concept": "RM9 creamy tom yum pasta in 10 minutes for lazy weeknights", "cost_hint": "RM9"},
        tpl,
        {"current_day": 1},
    )
    assert " in for " not in s1.lower()
    assert s1 == "Creamy tom yum pasta for lazy weeknights for RM9 per serving"

    s2 = researcher._fill_hook_formula(
        {"concept": "RM7 crispy garlic chili tofu rice bowl in 12 minutes", "cost_hint": "RM7"},
        tpl,
        {"current_day": 1},
    )
    assert " in for " not in s2.lower()
    assert s2 == "Crispy garlic chili tofu rice bowl for RM7 per serving"


def test_settings_env_bool_and_int_coercion_and_ass_short_cuts(monkeypatch, tmp_path):
    monkeypatch.setenv("SIMMER__LLM__FULL_SKILLS", "false")
    monkeypatch.setenv("SIMMER__OFFICE__API_PORT", "9123")
    monkeypatch.setenv("SIMMER__", "ignored")
    settings.reload_settings()
    try:
        assert settings.get("llm.full_skills") is False
        assert settings.get("office.api_port") == 9123
    finally:
        monkeypatch.delenv("SIMMER__LLM__FULL_SKILLS", raising=False)
        monkeypatch.delenv("SIMMER__OFFICE__API_PORT", raising=False)
        monkeypatch.delenv("SIMMER__", raising=False)
        settings.reload_settings()

    # Short EDL cuts (<0.48s) must not emit overlapping ASS timestamps
    edl = EdlDocument(
        version=1,
        project="short_cuts",
        template_used="seed_payoff_first_quick",
        hook_text="Fast Cut",
        target_duration_sec=4.0,
        avg_cut_sec=0.4,
        cuts=[
            EdlCut(cut_index=0, clip="a.mp4", start_sec=0.0, end_sec=0.25, overlay_text="Cut 0"),
            EdlCut(cut_index=1, clip="a.mp4", start_sec=0.25, end_sec=0.50, overlay_text="Cut 1"),
        ],
        caption_brief=CaptionBrief(dish_title="Dish"),
    )
    ass_path = tmp_path / "captions.ass"
    editor.build_ass_subtitles(edl, ass_path, caption_style="classic")
    txt = ass_path.read_text(encoding="utf-8")
    assert "&H00E5F1F7" in txt
    dialogue_lines = [ln for ln in txt.splitlines() if ln.startswith("Dialogue:")]
    assert len(dialogue_lines) == 2
    end0 = dialogue_lines[0].split(",")[2]
    start1 = dialogue_lines[1].split(",")[1]
    assert end0 <= start1

    with pytest.raises(ValueError):
        paths.sanitize_project_name("bad\nname")
