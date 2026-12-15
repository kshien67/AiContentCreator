"""Phase 6A tests: Studio Review Hub, Analytics, Daily Sync & System Doctor."""
from __future__ import annotations

import asyncio
import json
import subprocess

from fastapi.testclient import TestClient
from PIL import Image

import api_server
import orchestrator
from core import media, paths, settings, studio_review
from core.jsonstore import write_json
from core.schemas import CaptionBrief, EdlCut, EdlDocument

client = TestClient(api_server.app)


def _seed_output_project(project: str = "phase6_dish") -> None:
    ws_dir = paths.project_workspace(project)
    out_dir = paths.project_output(project)

    edl = EdlDocument(
        version=1,
        project=project,
        template_used="seed_budget_breakdown",
        idea_id_used=None,
        source_type="hybrid",
        hook_type="price_reveal",
        hook_text="RM8 Creamy Mushroom Pasta in 10 Min",
        cover_headline="RM8 CREAMY PASTA",
        target_duration_sec=9.0,
        avg_cut_sec=1.8,
        cuts=[
            EdlCut(
                cut_index=0,
                clip="01.mp4",
                start_sec=0.0,
                end_sec=2.0,
                framing="closeup_handheld",
                motion_hint="cut_on_action",
                role="payoff_hook",
                overlay_text="RM8 Creamy Mushroom Pasta",
            )
        ],
        thumbnail_candidates=[],
        caption_brief=CaptionBrief(
            dish_title="Creamy Mushroom Pasta",
            estimated_cost="RM8",
            cook_time_min=10,
            key_ingredients=["pasta", "mushroom", "garlic", "cream"],
            save_trigger_cta="Save this RM8 pasta for busy weeknights.",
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
            "color=c=0x775533:s=1080x1920:r=30",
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
    Image.new("RGB", (1080, 1920), (195, 118, 52)).save(str(out_dir / "cover.jpg"), format="JPEG")
    (out_dir / "caption.txt").write_text(
        "RM8 Creamy Mushroom Pasta\nSave this!\n#easyrecipes #budgetmeals #homecooking #quickdinner #cookingreels",
        encoding="utf-8",
    )
    write_json(
        out_dir / "publish_receipt.json",
        {"mode": "dry_run", "qa_passed": True, "qa": {"probe": {"width": 1080, "height": 1920, "duration_sec": 9.0, "mean_audio_db": -38.0}}},
    )


def test_outputs_list_media_security_and_approve(fresh_state):
    proj = "phase6_review_dish"
    _seed_output_project(proj)

    r_list = client.get("/api/outputs")
    assert r_list.status_code == 200
    items = r_list.json()["outputs"]
    match = next(i for i in items if i["project"] == proj)
    assert match["status"] == "dry_run_ready"
    assert match["dish_title"] == "Creamy Mushroom Pasta"
    assert match["has_reel"] is True
    assert match["has_cover"] is True
    assert match["reel_url"] == f"/api/outputs/{proj}/media/final_reel.mp4"

    # Media endpoint returns valid MP4 + JPEG
    r_mp4 = client.get(f"/api/outputs/{proj}/media/final_reel.mp4")
    assert r_mp4.status_code == 200
    assert r_mp4.headers["content-type"].startswith("video/mp4")

    r_jpg = client.get(f"/api/outputs/{proj}/media/cover.jpg")
    assert r_jpg.status_code == 200
    assert r_jpg.headers["content-type"].startswith("image/jpeg")

    # Disallowed filename & path traversal rejected cleanly
    assert client.get(f"/api/outputs/{proj}/media/publish_receipt.json").status_code == 400
    assert client.get(f"/api/outputs/{proj}/media/qa_error.log").status_code == 400
    assert client.get("/api/outputs/%2e%2e/media/cover.jpg").status_code == 400
    assert client.get("/api/outputs/foo%5cbar/media/cover.jpg").status_code == 400
    assert client.get("/api/outputs/missing_proj_99/media/cover.jpg").status_code == 404

    # Approve Dry-Run runs full Maya Pre-Flight QA cleanly
    r_app = client.post(f"/api/outputs/{proj}/approve", json={"dry_run": True, "immediate": True})
    assert r_app.status_code == 200
    assert r_app.json()["ok"] is True
    assert r_app.json()["result"]["qa_passed"] is True

    # Approve rejects traversal / missing EDL / concurrent lock
    assert client.post("/api/outputs/%2e%2e/approve", json={"dry_run": True}).status_code == 400
    assert client.post("/api/outputs/no_edl_proj/approve", json={"dry_run": True}).status_code == 404

    async def _check_409():
        await api_server._pipeline_lock.acquire()
        try:
            resp = client.post(f"/api/outputs/{proj}/approve", json={"dry_run": True})
            assert resp.status_code == 409
        finally:
            api_server._pipeline_lock.release()

    asyncio.run(_check_409())


def test_analytics_daily_sync_and_system_doctor_never_leaks_secrets(fresh_state, monkeypatch):
    r_an = client.get("/api/analytics")
    assert r_an.status_code == 200
    an = r_an.json()
    weights = [float(t["weight_score"]) for t in an["hook_templates"]]
    assert weights == sorted(weights, reverse=True)
    assert "rules" in an["playbook"]
    assert "totals" in an["analytics"]
    assert "current_day" in an["series"]

    # Daily sync endpoint + lock check
    monkeypatch.setattr(
        orchestrator,
        "run_daily_sync",
        lambda dry_run=True, non_interactive=True: {
            "ok": True,
            "dry_run": dry_run,
            "scan": {"summary": "Synced cleanly"},
        },
    )
    r_sync = client.post("/api/daily-sync", json={"dry_run": True})
    assert r_sync.status_code == 200
    assert r_sync.json()["sync"]["ok"] is True

    async def _check_sync_409():
        await api_server._scan_lock.acquire()
        try:
            resp = client.post("/api/daily-sync", json={"dry_run": True})
            assert resp.status_code == 409
        finally:
            api_server._scan_lock.release()

    asyncio.run(_check_sync_409())

    # System doctor returns booleans & never leaks configured secrets
    secret_gemini = "AIza_SUPER_SECRET_KEY_VALUE"
    secret_ig = "EAAB_TOP_SECRET_IG_TOKEN"
    monkeypatch.setenv("SIMMER__GEMINI__API_KEY", secret_gemini)
    monkeypatch.setenv("SIMMER__INSTAGRAM__IG_USER_ID", "17841400000")
    monkeypatch.setenv("SIMMER__INSTAGRAM__ACCESS_TOKEN", secret_ig)
    settings.reload_settings()

    try:
        r_doc = client.get("/api/system/doctor")
        assert r_doc.status_code == 200
        doc = r_doc.json()
        raw = json.dumps(doc)
        assert doc["llm"]["gemini_key_set"] is True
        assert doc["instagram"]["configured"] is True
        assert doc["skills"]["equipped_count"] > 0
        assert secret_gemini not in raw
        assert secret_ig not in raw
        assert isinstance(studio_review.run_system_doctor()["ffmpeg"]["ok"], bool)
    finally:
        monkeypatch.delenv("SIMMER__GEMINI__API_KEY", raising=False)
        monkeypatch.delenv("SIMMER__INSTAGRAM__IG_USER_ID", raising=False)
        monkeypatch.delenv("SIMMER__INSTAGRAM__ACCESS_TOKEN", raising=False)
        settings.reload_settings()
