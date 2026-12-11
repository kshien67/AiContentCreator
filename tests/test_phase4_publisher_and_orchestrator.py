"""Phase 4 tests: Maya (agents/publisher.py), orchestrator.py, and live pipeline API."""
from __future__ import annotations

import asyncio
import json
import subprocess
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

import cv2
import numpy as np
import pytest
from fastapi.testclient import TestClient
from PIL import Image

import api_server
import orchestrator
from agents import publisher, researcher, state_manager
from core import intake, llm_client, media, paths, settings
from core.jsonstore import read_json, write_json
from core.schemas import CaptionBrief, EdlCut, EdlDocument


def _make_sample_clips(proj_dir: Path) -> None:
    ffmpeg = media.get_ffmpeg_exe()
    assert ffmpeg, "FFmpeg is required for Phase 4 tests"
    proj_dir.mkdir(parents=True, exist_ok=True)
    fps, w, h = 30, 540, 960
    for idx, (name, dur, color) in enumerate(
        [
            ("01_prep_overhead.mp4", 4.2, (55, 90, 140)),
            ("02_sear_tripod.mp4", 4.5, (40, 110, 200)),
            ("03_glaze_payoff.mp4", 4.2, (35, 130, 240)),
        ]
    ):
        tmp = proj_dir / f"{name}.tmp.mp4"
        out = proj_dir / name
        writer = cv2.VideoWriter(str(tmp), cv2.VideoWriter_fourcc(*"mp4v"), fps, (w, h))
        for f in range(int(round(dur * fps))):
            frame = np.full((h, w, 3), color, dtype=np.uint8)
            for k in range(18):
                cx = 80 + ((k * 71 + f * 6 + idx * 13) % 380)
                cy = 200 + ((k * 103 + f * 3) % 560)
                cv2.circle(frame, (cx, cy), 22, (240, 244, 250), 3)
            writer.write(frame)
        writer.release()

        subprocess.run(
            [
                ffmpeg,
                "-y",
                "-hide_banner",
                "-loglevel",
                "error",
                "-i",
                str(tmp),
                "-f",
                "lavfi",
                "-t",
                f"{dur:.2f}",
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
                str(out),
            ],
            check=True,
        )
        tmp.unlink(missing_ok=True)

    (proj_dir / "brief.txt").write_text(
        "dish: Honey Garlic Butter Chicken\n"
        "cost: RM9\n"
        "cook_time: 12 min\n"
        "ingredients: chicken thigh, honey, garlic, butter, soy sauce\n"
        "note: Glossy golden glaze pour hook.\n",
        encoding="utf-8",
    )


def _seed_qa_artifacts(project: str, *, idea_id: str | None = None) -> tuple[Path, Path]:
    ws_dir = paths.project_workspace(project)
    out_dir = paths.project_output(project)

    edl = EdlDocument(
        version=1,
        project=project,
        template_used="seed_payoff_first_quick",
        idea_id_used=idea_id,
        source_type="hybrid" if idea_id else "creator_ref",
        hook_type="payoff_preview",
        hook_text="RM9 12-min Honey Garlic Chicken",
        cover_headline="RM9 HONEY CHICKEN",
        target_duration_sec=10.5,
        avg_cut_sec=2.1,
        cuts=[
            EdlCut(
                cut_index=0,
                clip="03_glaze_payoff.mp4",
                start_sec=0.2,
                end_sec=2.2,
                framing="closeup_handheld",
                motion_hint="cut_on_action",
                role="payoff_hook",
                overlay_text="RM9 12-min Honey Garlic Chicken",
            )
        ],
        thumbnail_candidates=[],
        caption_brief=CaptionBrief(
            dish_title="Honey Garlic Butter Chicken",
            estimated_cost="RM9",
            cook_time_min=12,
            key_ingredients=["chicken thigh", "honey", "garlic", "butter"],
            save_trigger_cta="Save this RM9 12-min recipe for busy weeknights.",
            series_day=1,
        ),
    )
    write_json(ws_dir / "edl.json", edl.model_dump())

    ffmpeg = media.get_ffmpeg_exe()
    assert ffmpeg
    final_mp4 = out_dir / "final_reel.mp4"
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
            "color=c=0x885522:s=1080x1920:r=30",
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
            str(final_mp4),
        ],
        check=True,
    )

    cover_jpg = out_dir / "cover.jpg"
    Image.new("RGB", (1080, 1920), (195, 110, 48)).save(str(cover_jpg), format="JPEG")
    return final_mp4, cover_jpg


def _reset_phase4_files() -> None:
    write_json(
        paths.SERIES_FILE,
        {
            "version": 1,
            "series_id": "get_my_girl",
            "title_template": "Day {day_num} cooking a meal to get my girl {goal}",
            "goal": "",
            "active": True,
            "current_day": 1,
            "currency": "RM",
            "budget_saved_total": 0.0,
            "episodes": [],
            "updated_at": None,
        },
    )
    write_json(
        paths.ANALYTICS_FILE,
        {"version": 1, "updated_at": None, "baseline": {"window": 10, "score": None, "post_ids": []}, "posts": []},
    )
    write_json(
        paths.ORCHESTRATOR_STATE_FILE,
        {"version": 1, "updated_at": None, "last_daily_sync_at": None, "last_daily_sync_ok": None, "processed": {}},
    )


def test_caption_generation_offline_and_skill_bound_llm(fresh_state, monkeypatch):
    _reset_phase4_files()
    _seed_qa_artifacts("cap_test")
    edl = EdlDocument.model_validate(read_json(paths.project_workspace("cap_test") / "edl.json"))

    cap_offline, prov_off = publisher.generate_caption(edl, dry_run=True)
    assert prov_off == "offline"
    assert len(cap_offline) < 2200
    assert "Honey Garlic Butter Chicken" in cap_offline
    assert "RM9" in cap_offline
    assert "#easyrecipes" in cap_offline

    captured: dict[str, str] = {}

    def _fake_gen_json(prompt, *, images=None, agent_id=None, temperature=0.4, max_chars_per_skill=None, dry_run=False):
        captured["agent_id"] = str(agent_id)
        return (
            {
                "hook_line": "RM9 honey garlic chicken in 12 min — better than delivery",
                "body_lines": ["Crispy pan-seared thighs glazed in browned garlic butter."],
                "ingredients_line": "Ingredients: chicken thigh, honey, soy sauce, butter, garlic",
                "save_cta": "Save this for your next 12-minute dinner!",
                "hashtags": ["#easyrecipes", "#budgetmeals", "#malaysianfoodie", "#quickdinner", "#cookingreels"],
            },
            "gemini",
        )

    monkeypatch.setattr(llm_client, "generate_json", _fake_gen_json)
    cap_ai, prov_ai = publisher.generate_caption(edl, dry_run=False)
    assert captured["agent_id"] == "maya"
    assert prov_ai == "gemini"
    assert len(cap_ai) < 2200
    assert "Save this for your next 12-minute dinner!" in cap_ai


def test_preflight_qa_pass_and_failure_gates_with_alert(fresh_state, monkeypatch):
    _reset_phase4_files()
    proj = "qa_gate_proj"
    final_mp4, cover_jpg = _seed_qa_artifacts(proj)

    qa_ok = publisher.run_preflight_qa(proj, "Valid short caption #easyrecipes #homecooking #quickdinner #budgetmeals #cookingreels")
    assert qa_ok["passed"] is True
    assert qa_ok["failures"] == []

    # Check caption >= 2200 failure
    qa_long_cap = publisher.run_preflight_qa(proj, "A" * 2200)
    assert qa_long_cap["passed"] is False
    assert any("2200" in f for f in qa_long_cap["failures"])

    # Check resolution, duration, and silent audio failures via probe_video mock
    monkeypatch.setattr(
        media,
        "probe_video",
        lambda p: {
            "width": 720,
            "height": 1280,
            "duration_sec": 5.0,
            "file_size_bytes": 105 * 1024 * 1024,
            "has_audio": True,
            "mean_audio_db": -85.0,
        },
    )
    alerts: list[str] = []
    monkeypatch.setattr(publisher, "_notify_telegram_alert", lambda msg: alerts.append(msg) or True)

    res = publisher.publish_project(proj, dry_run=False, immediate=True, return_to_idle=False)
    assert res["ok"] is False
    assert res["qa_passed"] is False
    assert len(res["failures"]) == 4  # res, dur, size, silent audio
    qa_log = paths.project_output(proj) / "qa_error.log"
    assert qa_log.is_file()
    log_text = qa_log.read_text(encoding="utf-8")
    assert "1080x1920" in log_text
    assert "Silent audio" in log_text

    maya_state = state_manager.get_state()["agents"]["maya"]
    assert maya_state["status"] == "ERROR"
    assert alerts and "QA Gate FAILED" in alerts[0]

    # Also test missing cover image gate
    monkeypatch.undo()
    cover_jpg.unlink()
    qa_no_cover = publisher.run_preflight_qa(proj, "Valid caption")
    assert qa_no_cover["passed"] is False
    assert any("cover image" in f.lower() for f in qa_no_cover["failures"])

    # Also test missing reel gate
    final_mp4.unlink()
    qa_no_reel = publisher.run_preflight_qa(proj, "Valid caption")
    assert qa_no_reel["passed"] is False
    assert any("final reel" in f.lower() for f in qa_no_reel["failures"])


def test_r2_and_supabase_storage_upload_and_cleanup(monkeypatch, tmp_path):
    reel = tmp_path / "final_reel.mp4"
    cover = tmp_path / "cover.jpg"
    reel.write_bytes(b"mp4bytes")
    cover.write_bytes(b"jpgbytes")

    # 1. Cloudflare R2 mocked boto3 client
    uploaded: list[tuple[str, str, str]] = []
    deleted: list[tuple[str, str]] = []

    class _FakeS3:
        def upload_file(self, filename, bucket, key, ExtraArgs=None):
            uploaded.append((filename, bucket, key))

        def delete_object(self, Bucket, Key):
            deleted.append((Bucket, Key))

    import boto3

    monkeypatch.setattr(boto3, "client", lambda *a, **kw: _FakeS3())
    monkeypatch.setenv("SIMMER__STORAGE__PROVIDER", "r2")
    monkeypatch.setenv("SIMMER__STORAGE__R2__ACCOUNT_ID", "acc123")
    monkeypatch.setenv("SIMMER__STORAGE__R2__ACCESS_KEY_ID", "key123456")
    monkeypatch.setenv("SIMMER__STORAGE__R2__SECRET_ACCESS_KEY", "secret123456")
    monkeypatch.setenv("SIMMER__STORAGE__R2__BUCKET", "simmer-bucket")
    monkeypatch.setenv("SIMMER__STORAGE__R2__PUBLIC_BASE_URL", "https://pub-demo.r2.dev")
    settings.reload_settings()

    try:
        up_r2 = publisher.upload_media_pair("r2_proj", reel, cover)
        assert up_r2["provider"] == "r2"
        assert up_r2["video_url"].startswith("https://pub-demo.r2.dev/simmer-temp/r2_proj/")
        assert up_r2["cover_url"].endswith("/cover.jpg")
        assert len(uploaded) == 2

        cl_r2 = publisher.cleanup_media_keys(up_r2)
        assert len(cl_r2["cleaned"]) == 2
        assert len(deleted) == 2

        # 2. Supabase Storage mocked httpx client
        sb_calls: list[tuple[str, str]] = []

        class _FakeResp:
            def __init__(self, code=200, text="ok"):
                self.status_code = code
                self.text = text

        class _FakeHttpx:
            def __init__(self, *a, **kw):
                pass

            def __enter__(self):
                return self

            def __exit__(self, *a):
                return False

            def post(self, url, headers=None, content=None):
                sb_calls.append(("POST", url))
                return _FakeResp(200)

            def delete(self, url, headers=None):
                sb_calls.append(("DELETE", url))
                return _FakeResp(200)

        monkeypatch.setattr(publisher.httpx, "Client", _FakeHttpx)
        monkeypatch.setenv("SIMMER__STORAGE__PROVIDER", "supabase")
        monkeypatch.setenv("SIMMER__STORAGE__SUPABASE__URL", "https://xyz.supabase.co")
        monkeypatch.setenv("SIMMER__STORAGE__SUPABASE__SERVICE_KEY", "sb_secret_token_999")
        monkeypatch.setenv("SIMMER__STORAGE__SUPABASE__BUCKET", "reels-temp")
        settings.reload_settings()

        up_sb = publisher.upload_media_pair("sb_proj", reel, cover)
        assert up_sb["provider"] == "supabase"
        assert up_sb["video_url"].startswith("https://xyz.supabase.co/storage/v1/object/public/reels-temp/")
        cl_sb = publisher.cleanup_media_keys(up_sb)
        assert len(cl_sb["cleaned"]) == 2
        assert [c[0] for c in sb_calls] == ["POST", "POST", "DELETE", "DELETE"]
    finally:
        for k in (
            "SIMMER__STORAGE__PROVIDER",
            "SIMMER__STORAGE__R2__ACCOUNT_ID",
            "SIMMER__STORAGE__R2__ACCESS_KEY_ID",
            "SIMMER__STORAGE__R2__SECRET_ACCESS_KEY",
            "SIMMER__STORAGE__R2__BUCKET",
            "SIMMER__STORAGE__R2__PUBLIC_BASE_URL",
            "SIMMER__STORAGE__SUPABASE__URL",
            "SIMMER__STORAGE__SUPABASE__SERVICE_KEY",
            "SIMMER__STORAGE__SUPABASE__BUCKET",
        ):
            monkeypatch.delenv(k, raising=False)
        settings.reload_settings()


def test_meta_graph_publish_updates_series_idea_analytics_and_cleans_up(fresh_intake, fresh_state, monkeypatch):
    _reset_phase4_files()
    idea = intake.add_idea("RM9 Honey Garlic Butter Chicken", notes="12 min glaze", category="budget")
    proj = "live_publish_proj"
    _seed_qa_artifacts(proj, idea_id=idea["id"])

    poll_states = ["IN_PROGRESS", "FINISHED"]
    cleanup_called: list[dict] = []
    tg_reports: list[dict] = []

    class _FakeResp:
        def __init__(self, code, payload):
            self.status_code = code
            self._payload = payload
            self.text = json.dumps(payload)

        def json(self):
            return self._payload

    class _FakeGraphClient:
        def __init__(self, *a, **kw):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

        def post(self, url, data=None, **kw):
            if url.endswith("/media"):
                assert data["media_type"] == "REELS"
                assert data["video_url"] == "https://cdn.example.com/reel.mp4"
                return _FakeResp(200, {"id": "creation_999"})
            if url.endswith("/media_publish"):
                assert data["creation_id"] == "creation_999"
                return _FakeResp(200, {"id": "ig_post_777"})
            raise AssertionError(f"Unexpected POST {url}")

        def get(self, url, params=None, **kw):
            if url.endswith("/creation_999"):
                st = poll_states.pop(0) if poll_states else "FINISHED"
                return _FakeResp(200, {"status_code": st, "id": "creation_999"})
            if url.endswith("/ig_post_777"):
                return _FakeResp(200, {"permalink": "https://www.instagram.com/reel/Cxyz123/"})
            raise AssertionError(f"Unexpected GET {url}")

    monkeypatch.setattr(publisher.httpx, "Client", _FakeGraphClient)
    monkeypatch.setattr(
        publisher,
        "upload_media_pair",
        lambda p, r, c, provider=None: {
            "provider": "r2",
            "bucket": "bkt",
            "video_key": "k1.mp4",
            "cover_key": "k2.jpg",
            "video_url": "https://cdn.example.com/reel.mp4",
            "cover_url": "https://cdn.example.com/cover.jpg",
        },
    )
    monkeypatch.setattr(
        publisher,
        "cleanup_media_keys",
        lambda info: cleanup_called.append(info) or {"cleaned": ["k1.mp4", "k2.jpg"], "errors": []},
    )
    monkeypatch.setattr(publisher, "_notify_work_completion", lambda **kw: tg_reports.append(kw) or True)

    monkeypatch.setenv("SIMMER__INSTAGRAM__IG_USER_ID", "17841400000")
    monkeypatch.setenv("SIMMER__INSTAGRAM__ACCESS_TOKEN", "EAAB_super_secret_token_value")
    monkeypatch.setenv("SIMMER__INSTAGRAM__PUBLISH_POLL_INTERVAL_SEC", "0")
    settings.reload_settings()

    try:
        res = publisher.publish_project(proj, dry_run=False, immediate=True)
        assert res["ok"] is True
        assert res["mode"] == "published"
        assert res["post_id"] == "ig_post_777"
        assert res["instagram_url"] == "https://www.instagram.com/reel/Cxyz123/"
        assert res["series_day"] == 1
        assert res["next_series_day"] == 2
        assert len(cleanup_called) == 1
        assert len(tg_reports) == 1
        assert tg_reports[0]["qa_status"] == "PASSED"

        # Verify persistent mutations ONLY occurred on confirmed publish
        sdoc = read_json(paths.SERIES_FILE)
        assert sdoc["current_day"] == 2
        assert len(sdoc["episodes"]) == 1
        assert sdoc["episodes"][0]["post_id"] == "ig_post_777"

        ideas = read_json(paths.IDEAS_FILE)["ideas"]
        matched = next(i for i in ideas if i["id"] == idea["id"])
        assert matched["status"] == "published"
        assert matched["published_post_id"] == "ig_post_777"

        analytics = read_json(paths.ANALYTICS_FILE)
        assert len(analytics["posts"]) == 1
        post_entry = analytics["posts"][0]
        assert post_entry["post_id"] == "ig_post_777"
        assert post_entry["template_id"] == "seed_payoff_first_quick"
        assert post_entry["duration_sec"] >= 8.0

        # Also test IG container ERROR aborts without mutating series_state and redacts secret token
        poll_states[:] = ["ERROR"]
        alerts: list[str] = []
        monkeypatch.setattr(publisher, "_notify_telegram_alert", lambda msg: alerts.append(msg) or True)
        with pytest.raises(RuntimeError):
            publisher.publish_project(proj, dry_run=False, immediate=True)
        assert read_json(paths.SERIES_FILE)["current_day"] == 2  # unchanged
        assert len(cleanup_called) == 2  # cleanup still ran in finally!
        assert "EAAB_super_secret_token_value" not in (alerts[0] if alerts else "")
    finally:
        for k in (
            "SIMMER__INSTAGRAM__IG_USER_ID",
            "SIMMER__INSTAGRAM__ACCESS_TOKEN",
            "SIMMER__INSTAGRAM__PUBLISH_POLL_INTERVAL_SEC",
        ):
            monkeypatch.delenv(k, raising=False)
        settings.reload_settings()


def test_publish_window_modes_and_dry_run_do_not_mutate_series(fresh_state, monkeypatch):
    _reset_phase4_files()
    proj = "window_proj"
    _seed_qa_artifacts(proj)

    # Dry-run never mutates series_state.json
    dry = publisher.publish_project(proj, dry_run=True)
    assert dry["ok"] is True
    assert dry["mode"] == "dry_run"
    assert read_json(paths.SERIES_FILE)["current_day"] == 1
    assert (paths.project_output(proj) / "publish_receipt.json").is_file()

    # Scheduled mode before 18:30 MYT stages cleanly without uploading
    monkeypatch.setenv("SIMMER__STUDIO__PUBLISH_WINDOW__MODE", "scheduled")
    monkeypatch.setenv("SIMMER__STUDIO__PUBLISH_WINDOW__TIME", "18:30")
    settings.reload_settings()
    try:
        morning = datetime(2026, 12, 11, 10, 15, tzinfo=ZoneInfo("Asia/Kuala_Lumpur"))
        staged = publisher.publish_project(proj, dry_run=False, immediate=False, now=morning)
        assert staged["ok"] is True
        assert staged["mode"] == "staged_defer"
        assert (paths.project_output(proj) / "staged_publish.json").is_file()
        assert read_json(paths.SERIES_FILE)["current_day"] == 1

        # Approval mode stages + notifies
        monkeypatch.setenv("SIMMER__STUDIO__PUBLISH_WINDOW__MODE", "approval")
        settings.reload_settings()
        notices: list[str] = []
        monkeypatch.setattr(publisher, "_notify_telegram_alert", lambda msg: notices.append(msg) or True)
        app_res = publisher.publish_project(proj, dry_run=False, immediate=False, now=morning)
        assert app_res["ok"] is True
        assert app_res["mode"] == "staged_approval"
        assert notices and "manual approval" in notices[0]
    finally:
        monkeypatch.delenv("SIMMER__STUDIO__PUBLISH_WINDOW__MODE", raising=False)
        monkeypatch.delenv("SIMMER__STUDIO__PUBLISH_WINDOW__TIME", raising=False)
        settings.reload_settings()


def test_insights_sync_and_orchestrator_daily_sync(fresh_state, monkeypatch):
    _reset_phase4_files()
    now_str = datetime.now(ZoneInfo("Asia/Kuala_Lumpur")).isoformat(timespec="seconds")
    write_json(
        paths.ANALYTICS_FILE,
        {
            "version": 1,
            "updated_at": None,
            "baseline": {"window": 10, "score": None, "post_ids": []},
            "posts": [
                {
                    "post_id": "ig_sync_1",
                    "title": "Honey Garlic Butter Chicken",
                    "template_id": "seed_payoff_first_quick",
                    "source_type": "hybrid",
                    "hook_type": "payoff_preview",
                    "duration_sec": 30.0,
                    "avg_cut_sec": 2.0,
                    "posted_hour": 18,
                    "published_at": now_str,
                    "views": 0,
                    "reach": 0,
                    "saved": 0,
                    "shares": 0,
                    "avg_watch_time": 0.0,
                    "retrospected": False,
                }
            ],
        },
    )

    class _FakeResp:
        def __init__(self, code, payload):
            self.status_code = code
            self._payload = payload
            self.text = json.dumps(payload)

        def json(self):
            return self._payload

    class _FakeInsightsClient:
        def __init__(self, *a, **kw):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

        def get(self, url, params=None, **kw):
            assert url.endswith("/ig_sync_1/insights")
            return _FakeResp(
                200,
                {
                    "data": [
                        {"name": "views", "values": [{"value": 12400}]},
                        {"name": "reach", "values": [{"value": 9800}]},
                        {"name": "saved", "values": [{"value": 920}]},
                        {"name": "shares", "values": [{"value": 310}]},
                        {"name": "ig_reels_avg_watch_time", "values": [{"value": 24500}]},
                    ]
                },
            )

    monkeypatch.setattr(publisher.httpx, "Client", _FakeInsightsClient)
    monkeypatch.setenv("SIMMER__INSTAGRAM__IG_USER_ID", "17841400000")
    monkeypatch.setenv("SIMMER__INSTAGRAM__ACCESS_TOKEN", "EAAB_token")
    settings.reload_settings()

    try:
        res = publisher.sync_insights(dry_run=False)
        assert res["ok"] is True
        assert res["posts_synced"] == 1
        assert res["metrics_24h"]["views"] == 12400
        assert res["metrics_24h"]["saved"] == 920
        # 24500ms -> 24.5s
        assert res["metrics_24h"]["avg_watch_time"] == 24.5

        saved_doc = read_json(paths.ANALYTICS_FILE)
        assert saved_doc["posts"][0]["avg_watch_time"] == 24.5
        assert saved_doc["posts"][0]["insights_24h"]["views"] == 12400
    finally:
        monkeypatch.delenv("SIMMER__INSTAGRAM__IG_USER_ID", raising=False)
        monkeypatch.delenv("SIMMER__INSTAGRAM__ACCESS_TOKEN", raising=False)
        settings.reload_settings()

    # Orchestrator daily sync integrates Maya Insights -> Elena Scan -> Daily Report cleanly
    monkeypatch.setattr(researcher, "run_scan", lambda **kw: {
        "retrospective": {"promoted": [], "demoted": [], "retired": [], "playbook_updates": ["Keep 1.8s cuts"]},
        "creators": {"creators_checked": 1, "templates_added": []},
        "blueprints": {"blueprints_created": 0},
    })
    daily = orchestrator.run_daily_sync(dry_run=True, non_interactive=True)
    assert daily["ok"] is True
    assert (paths.LOGS_DIR / "daily_sync_latest.txt").is_file()
    report_txt = (paths.LOGS_DIR / "daily_sync_latest.txt").read_text(encoding="utf-8")
    assert "DAILY SOCIAL MEDIA & LEARNING REPORT" in report_txt
    assert "12,400" in report_txt


def test_orchestrator_end_to_end_pipeline_and_watcher(fresh_state):
    _reset_phase4_files()
    proj = "orch_e2e_dish"
    _make_sample_clips(paths.INBOX_DIR / proj)

    listed = [p["project"] for p in orchestrator.list_inbox_projects()]
    assert proj in listed

    # Run full watcher for 1 cycle on dry_run + no-whisper; should process proj once
    watcher_runs = orchestrator.watch_inbox(
        poll_sec=0.12,
        settle_sec=0.05,
        dry_run=True,
        use_whisper=False,
        max_cycles=1,
    )
    run_map = {r["project"]: r for r in watcher_runs}
    assert proj in run_map
    assert run_map[proj]["ok"] is True

    assert (paths.project_workspace(proj) / "edl.json").is_file()
    out_dir = paths.project_output(proj)
    assert (out_dir / "final_reel.mp4").is_file()
    assert (out_dir / "cover.jpg").is_file()
    assert (out_dir / "caption.txt").is_file()
    assert (out_dir / "publish_receipt.json").is_file()
    receipt = read_json(out_dir / "publish_receipt.json")
    assert receipt["qa_passed"] is True
    assert receipt["mode"] == "dry_run"

    # Running watcher a second time skips unchanged project
    second_runs = orchestrator.watch_inbox(
        poll_sec=0.08,
        settle_sec=0.02,
        dry_run=True,
        use_whisper=False,
        max_cycles=1,
    )
    assert second_runs == []


def test_api_pipeline_projects_validation_and_lock(fresh_state, monkeypatch):
    _reset_phase4_files()
    proj = "api_pipe_proj"
    _make_sample_clips(paths.INBOX_DIR / proj)

    client = TestClient(api_server.app)

    r_list = client.get("/api/pipeline/projects")
    assert r_list.status_code == 200
    assert any(p["project"] == proj for p in r_list.json()["projects"])

    # Traversal attempt rejected cleanly
    r_bad = client.post("/api/pipeline/run", json={"project": "../secret"})
    assert r_bad.status_code == 400

    # Nonexistent project returns 404
    r_missing = client.post("/api/pipeline/run", json={"project": "does_not_exist_99"})
    assert r_missing.status_code == 404

    # Lock contention returns 409
    async def _check_409():
        await api_server._pipeline_lock.acquire()
        try:
            resp = client.post("/api/pipeline/run", json={"project": proj, "dry_run": True})
            assert resp.status_code == 409
        finally:
            api_server._pipeline_lock.release()

    asyncio.run(_check_409())

    # Valid run with mocked orchestrator returns 200
    monkeypatch.setattr(
        orchestrator,
        "run_project_pipeline",
        lambda project, **kw: {"ok": True, "project": project, "dry_run": kw.get("dry_run")},
    )
    r_ok = client.post("/api/pipeline/run", json={"project": proj, "dry_run": True, "background": False})
    assert r_ok.status_code == 200
    assert r_ok.json()["ok"] is True
    assert r_ok.json()["pipeline"]["project"] == proj
