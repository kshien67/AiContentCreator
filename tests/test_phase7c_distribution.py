"""Phase 7C tests: Multi-platform Distribution (YouTube Shorts + TikTok), Unified Insights, Doctor, Wizard & API."""
from __future__ import annotations

import asyncio
import json
import subprocess
import sys
from pathlib import Path

import pytest
import yaml
from fastapi.testclient import TestClient
from PIL import Image

import api_server
from agents import publisher
from core import distribution, media, paths, settings, studio_review
from core.jsonstore import read_json, write_json
from core.schemas import CaptionBrief, EdlCut, EdlDocument

client = TestClient(api_server.app)
REPO = Path(__file__).resolve().parents[1]


def _seed_output_project(project: str = "phase7c_dish") -> Path:
    ws_dir = paths.project_workspace(project)
    out_dir = paths.project_output(project)

    edl = EdlDocument(
        version=1,
        project=project,
        template_used="seed_payoff_first_quick",
        idea_id_used=None,
        source_type="hybrid",
        hook_type="payoff_preview",
        hook_text="RM9 Crispy Honey Garlic Chicken in 12 Min",
        cover_headline="RM9 HONEY CHICKEN",
        target_duration_sec=9.0,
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
                overlay_text="RM9 Honey Garlic Chicken",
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
    assert ffmpeg, "FFmpeg is required for Phase 7C tests"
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
    Image.new("RGB", (1080, 1920), (195, 110, 48)).save(str(out_dir / "cover.jpg"), format="JPEG")
    (out_dir / "caption.txt").write_text(
        "RM9 Crispy Honey Garlic Chicken in 12 Min\n\nSave this!\n#easyrecipes #budgetmeals #homecooking #quickdinner #cookingreels\n",
        encoding="utf-8",
    )
    return out_dir


# ------------------------------------------------------------------ 1. Settings sync & redaction
def test_settings_sync_youtube_tiktok_and_secret_redaction(monkeypatch):
    example = yaml.safe_load((REPO / "config" / "settings.yaml.example").read_text(encoding="utf-8"))
    assert set(example) == set(settings.DEFAULTS)
    assert example["studio"]["audio_mode"] == "asmr_bgm"
    assert example["youtube"] == settings.DEFAULTS["youtube"]
    assert example["tiktok"] == settings.DEFAULTS["tiktok"]

    monkeypatch.setenv("SIMMER__YOUTUBE__CLIENT_SECRET", "yt_secret_value_999")
    monkeypatch.setenv("SIMMER__YOUTUBE__REFRESH_TOKEN", "yt_refresh_value_888")
    monkeypatch.setenv("SIMMER__TIKTOK__ACCESS_TOKEN", "tt_access_value_777")
    settings.reload_settings()
    try:
        raw = (
            "Failed call client_secret=yt_secret_value_999 refresh_token=yt_refresh_value_888 "
            "Bearer tt_access_value_777 raw=tt_access_value_777"
        )
        cleaned_settings = settings.redact_secret(raw)
        cleaned_pub = publisher._redact_secret(raw)
        for cleaned in (cleaned_settings, cleaned_pub):
            assert "yt_secret_value_999" not in cleaned
            assert "yt_refresh_value_888" not in cleaned
            assert "tt_access_value_777" not in cleaned
            assert "[REDACTED]" in cleaned
    finally:
        monkeypatch.delenv("SIMMER__YOUTUBE__CLIENT_SECRET", raising=False)
        monkeypatch.delenv("SIMMER__YOUTUBE__REFRESH_TOKEN", raising=False)
        monkeypatch.delenv("SIMMER__TIKTOK__ACCESS_TOKEN", raising=False)
        settings.reload_settings()


# ------------------------------------------------------------------ 2. Metadata adaptation & Spec QA
def test_metadata_adaptation_and_platform_spec_qa():
    long_hook = "RM9 Ultra Crispy Caramelized Honey Garlic Butter Chicken With Extra Garlic Glaze And Steamed Jasmine Rice"
    edl = {
        "hook_text": long_hook,
        "caption_brief": {"dish_title": "Honey Garlic Chicken"},
    }
    long_caption = "A" * 5200 + " #easyrecipes #budgetmeals"
    yt_meta = distribution.adapt_for_youtube_shorts(edl, long_caption)
    assert len(yt_meta["title"]) <= 100
    assert "#Shorts" in yt_meta["title"]
    assert len(yt_meta["description"]) <= 5000
    assert "Shorts" in yt_meta["tags"]
    assert "easyrecipes" in yt_meta["tags"]

    tt_meta = distribution.adapt_for_tiktok(edl, "B" * 2400)
    assert len(tt_meta["title"]) <= 2199
    assert len(tt_meta["caption"]) <= 2199
    assert tt_meta["privacy_level"] == "PUBLIC_TO_EVERYONE"
    assert isinstance(tt_meta["disable_duet"], bool)

    base_probe = {
        "width": 1080,
        "height": 1920,
        "duration_sec": 45.0,
        "file_size_bytes": 12 * 1024 * 1024,
        "has_audio": True,
        "mean_audio_db": -22.0,
    }
    assert distribution.validate_platform_spec("instagram", base_probe, "Valid #easyrecipes")["passed"] is True

    # 75s passes YT Shorts with warning (<=60s recommended, <=180s max), fails Instagram (8-89s OK -> 95s fails)
    probe_75 = {**base_probe, "duration_sec": 75.0}
    qa_yt_75 = distribution.validate_platform_spec("youtube_shorts", probe_75, "Valid #Shorts")
    assert qa_yt_75["passed"] is True
    assert any("60s" in w for w in qa_yt_75["warnings"])

    probe_190 = {**base_probe, "duration_sec": 190.0}
    assert distribution.validate_platform_spec("youtube_shorts", probe_190, "Valid #Shorts")["passed"] is False
    assert distribution.validate_platform_spec("instagram", {**base_probe, "duration_sec": 95.0}, "Valid")["passed"] is False
    assert distribution.validate_platform_spec("instagram", {**base_probe, "duration_sec": 5.0}, "Valid")["passed"] is False

    # Bad resolution, >=100MB, silent audio fail
    assert distribution.validate_platform_spec("tiktok", {**base_probe, "width": 720, "height": 1280}, "Valid")["passed"] is False
    assert distribution.validate_platform_spec("tiktok", {**base_probe, "file_size_bytes": 105 * 1024 * 1024}, "Valid")["passed"] is False
    assert distribution.validate_platform_spec("youtube_shorts", {**base_probe, "mean_audio_db": -75.0}, "Valid")["passed"] is False


# ------------------------------------------------------------------ 3. Mocked YT OAuth + Resumable Upload & TikTok Init + Poll
def test_mocked_youtube_shorts_and_tiktok_publish(fresh_state, monkeypatch):
    proj = "dist_live_mock"
    _seed_output_project(proj)

    calls: list[tuple[str, str]] = []

    class _FakeResp:
        def __init__(self, code: int, payload=None, headers=None, text: str = ""):
            self.status_code = code
            self._payload = payload or {}
            self.headers = headers or {}
            self.text = text or json.dumps(self._payload)

        def json(self):
            return self._payload

    class _FakeHttpClient:
        poll_count = 0

        def __init__(self, *a, **kw):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

        def post(self, url, data=None, json=None, headers=None, params=None):
            calls.append(("POST", url))
            if url == distribution.OAUTH_TOKEN_URL:
                assert data["grant_type"] == "refresh_token"
                return _FakeResp(200, {"access_token": "yt_live_access_tok"})
            if "upload/youtube/v3/videos" in url:
                assert "uploadType=resumable" in url
                assert headers["Authorization"] == "Bearer yt_live_access_tok"
                return _FakeResp(200, {}, headers={"Location": "https://upload.youtube.com/session/abc"})
            if url == distribution.TIKTOK_INIT_URL:
                assert headers["Authorization"] == "Bearer tt_live_token"
                assert json["source_info"]["source"] == "FILE_UPLOAD"
                return _FakeResp(
                    200,
                    {
                        "data": {
                            "publish_id": "tt_pub_123",
                            "upload_url": "https://open-upload.tiktokapis.com/video/tt_pub_123",
                        },
                        "error": {"code": "ok"},
                    },
                )
            if url == distribution.TIKTOK_STATUS_URL:
                _FakeHttpClient.poll_count += 1
                if _FakeHttpClient.poll_count == 1:
                    return _FakeResp(200, {"data": {"status": "PROCESSING_UPLOAD"}})
                return _FakeResp(
                    200,
                    {
                        "data": {
                            "status": "PUBLISH_COMPLETE",
                            "publicaly_available_post_id": ["7444555666"],
                        }
                    },
                )
            raise AssertionError(f"Unexpected POST url: {url}")

        def put(self, url, headers=None, content=None):
            calls.append(("PUT", url))
            assert content and len(content) > 100
            if "upload.youtube.com" in url:
                return _FakeResp(200, {"id": "yt_vid_999"})
            if "tiktokapis.com" in url:
                return _FakeResp(201, {})
            raise AssertionError(f"Unexpected PUT url: {url}")

    monkeypatch.setattr(distribution.httpx, "Client", _FakeHttpClient)
    monkeypatch.setenv("SIMMER__YOUTUBE__CLIENT_ID", "yt_cid")
    monkeypatch.setenv("SIMMER__YOUTUBE__CLIENT_SECRET", "yt_csec")
    monkeypatch.setenv("SIMMER__YOUTUBE__REFRESH_TOKEN", "yt_rtok")
    monkeypatch.setenv("SIMMER__TIKTOK__ACCESS_TOKEN", "tt_live_token")
    settings.reload_settings()

    try:
        yt_res = distribution.publish_youtube_shorts(proj, dry_run=False)
        assert yt_res["ok"] is True
        assert yt_res["video_id"] == "yt_vid_999"
        assert yt_res["url"] == "https://www.youtube.com/shorts/yt_vid_999"

        tt_res = distribution.publish_tiktok_video(proj, dry_run=False, poll_interval_sec=0.0)
        assert tt_res["ok"] is True
        assert tt_res["publish_id"] == "tt_pub_123"
        assert tt_res["post_id"] == "7444555666"
        assert _FakeHttpClient.poll_count == 2
        assert ("POST", distribution.OAUTH_TOKEN_URL) in calls
        assert ("PUT", "https://upload.youtube.com/session/abc") in calls
        assert ("POST", distribution.TIKTOK_STATUS_URL) in calls
    finally:
        for k in (
            "SIMMER__YOUTUBE__CLIENT_ID",
            "SIMMER__YOUTUBE__CLIENT_SECRET",
            "SIMMER__YOUTUBE__REFRESH_TOKEN",
            "SIMMER__TIKTOK__ACCESS_TOKEN",
        ):
            monkeypatch.delenv(k, raising=False)
        settings.reload_settings()


# ------------------------------------------------------------------ 4. Dry-run distribution receipt & CLI --platforms
def test_dry_run_distribute_project_receipt_review_and_cli(fresh_state):
    proj = "dist_dry_proj"
    out_dir = _seed_output_project(proj)

    res = distribution.distribute_project(
        proj,
        platforms=["instagram", "youtube_shorts", "tiktok"],
        dry_run=True,
        immediate=True,
    )
    assert res["ok"] is True
    assert res["dry_run"] is True
    assert set(res["results"]) == {"instagram", "youtube_shorts", "tiktok"}
    receipt_path = Path(res["receipt_path"])
    assert receipt_path == out_dir / "distribution_receipt.json"
    assert receipt_path.is_file()

    receipt_data = read_json(receipt_path)
    assert receipt_data["ok"] is True
    assert receipt_data["results"]["youtube_shorts"]["metadata"]["title"].endswith("#Shorts")

    items = studio_review.list_output_projects()
    item = next(x for x in items if x["project"] == proj)
    assert item["distribution"] is not None
    assert item["distribution"]["ok"] is True

    # CLI --platforms routing
    rc = publisher.main([proj, "--dry-run", "--platforms", "youtube_shorts,tiktok"])
    assert rc == 0


# ------------------------------------------------------------------ 5. Unified analytics sync
def test_sync_multiplatform_insights_merges_analytics_and_publisher_hook(fresh_state, monkeypatch):
    write_json(
        paths.ANALYTICS_FILE,
        {
            "version": 1,
            "updated_at": None,
            "baseline": {"window": 10, "score": None, "post_ids": []},
            "posts": [
                {
                    "post_id": "yt_101",
                    "platform": "youtube_shorts",
                    "title": "Honey Chicken Short",
                    "published_at": "2026-12-15T12:00:00+08:00",
                    "views": 0,
                    "likes": 0,
                    "saved": 0,
                    "shares": 0,
                },
                {
                    "post_id": "tt_202",
                    "platform": "tiktok",
                    "title": "Honey Chicken TikTok",
                    "published_at": "2026-12-15T12:00:00+08:00",
                    "views": 0,
                    "likes": 0,
                    "saved": 0,
                    "shares": 0,
                },
            ],
        },
    )

    class _FakeResp:
        def __init__(self, code: int, payload: dict):
            self.status_code = code
            self._payload = payload
            self.text = json.dumps(payload)

        def json(self):
            return self._payload

    class _FakeSyncClient:
        def __init__(self, *a, **kw):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

        def post(self, url, data=None, json=None, headers=None, params=None):
            if url == distribution.OAUTH_TOKEN_URL:
                return _FakeResp(200, {"access_token": "yt_tok_sync"})
            if url == distribution.TIKTOK_VIDEO_QUERY_URL:
                assert "tt_202" in json["filters"]["video_ids"]
                return _FakeResp(
                    200,
                    {
                        "data": {
                            "videos": [
                                {"id": "tt_202", "view_count": 8800, "like_count": 640, "share_count": 95, "comment_count": 22}
                            ]
                        }
                    },
                )
            raise AssertionError(f"Unexpected POST: {url}")

        def get(self, url, params=None, headers=None):
            assert url == distribution.YT_VIDEOS_API_URL
            assert "yt_101" in params["id"]
            return _FakeResp(
                200,
                {
                    "items": [
                        {
                            "id": "yt_101",
                            "statistics": {"viewCount": "5400", "likeCount": "310", "commentCount": "14"},
                        }
                    ]
                },
            )

    monkeypatch.setattr(distribution.httpx, "Client", _FakeSyncClient)
    monkeypatch.setenv("SIMMER__YOUTUBE__ENABLED", "true")
    monkeypatch.setenv("SIMMER__YOUTUBE__CLIENT_ID", "cid")
    monkeypatch.setenv("SIMMER__YOUTUBE__CLIENT_SECRET", "csec")
    monkeypatch.setenv("SIMMER__YOUTUBE__REFRESH_TOKEN", "rtok")
    monkeypatch.setenv("SIMMER__TIKTOK__ENABLED", "true")
    monkeypatch.setenv("SIMMER__TIKTOK__ACCESS_TOKEN", "tt_tok")
    settings.reload_settings()

    try:
        res = publisher.sync_all_insights(dry_run=False)
        assert res["ok"] is True
        assert res["multiplatform"]["youtube_synced"] == 1
        assert res["multiplatform"]["tiktok_synced"] == 1
        assert res["posts_synced"] >= 2

        saved = read_json(paths.ANALYTICS_FILE)
        by_id = {p["post_id"]: p for p in saved["posts"]}
        assert by_id["yt_101"]["platform"] == "youtube_shorts"
        assert by_id["yt_101"]["views"] == 5400
        assert by_id["yt_101"]["likes"] == 310
        assert by_id["tt_202"]["platform"] == "tiktok"
        assert by_id["tt_202"]["views"] == 8800
        assert by_id["tt_202"]["shares"] == 95
    finally:
        for k in (
            "SIMMER__YOUTUBE__ENABLED",
            "SIMMER__YOUTUBE__CLIENT_ID",
            "SIMMER__YOUTUBE__CLIENT_SECRET",
            "SIMMER__YOUTUBE__REFRESH_TOKEN",
            "SIMMER__TIKTOK__ENABLED",
            "SIMMER__TIKTOK__ACCESS_TOKEN",
        ):
            monkeypatch.delenv(k, raising=False)
        settings.reload_settings()


# ------------------------------------------------------------------ 6. Wizard validation/masking & System Doctor booleans
def test_setup_wizard_multiplatform_validation_masking_and_doctor(tmp_path: Path, monkeypatch):
    cfg_path = tmp_path / "settings.yaml"
    wizard_py = REPO / "scripts" / "setup_wizard.py"

    proc_ok = subprocess.run(
        [
            sys.executable,
            str(wizard_py),
            "--non-interactive",
            "--config",
            str(cfg_path),
            "--set",
            "youtube.enabled=true",
            "--set",
            "youtube.privacy_status=unlisted",
            "--set",
            "youtube.client_secret=YT_SUPER_SECRET_456",
            "--set",
            "youtube.refresh_token=YT_REFRESH_SECRET_789",
            "--set",
            "tiktok.enabled=true",
            "--set",
            "tiktok.privacy_level=self_only",
            "--set",
            "tiktok.disable_duet=true",
            "--set",
            "tiktok.access_token=TT_ACCESS_SECRET_321",
        ],
        capture_output=True,
        text=True,
    )
    assert proc_ok.returncode == 0, proc_ok.stderr
    for secret in ("YT_SUPER_SECRET_456", "YT_REFRESH_SECRET_789", "TT_ACCESS_SECRET_321"):
        assert secret not in proc_ok.stdout

    written = yaml.safe_load(cfg_path.read_text(encoding="utf-8"))
    assert written["youtube"]["enabled"] is True
    assert written["youtube"]["privacy_status"] == "unlisted"
    assert written["tiktok"]["enabled"] is True
    assert written["tiktok"]["privacy_level"] == "SELF_ONLY"
    assert written["tiktok"]["disable_duet"] is True

    # Invalid privacy_status / privacy_level rejected cleanly
    for bad in ("youtube.privacy_status=friends", "tiktok.privacy_level=INVALID_LEVEL", "youtube.enabled=maybe"):
        proc_bad = subprocess.run(
            [sys.executable, str(wizard_py), "--non-interactive", "--config", str(cfg_path), "--set", bad],
            capture_output=True,
            text=True,
        )
        assert proc_bad.returncode != 0

    # System Doctor returns booleans only and never leaks secrets
    monkeypatch.setenv("SIMMER__YOUTUBE__ENABLED", "true")
    monkeypatch.setenv("SIMMER__YOUTUBE__CLIENT_ID", "cid_ok")
    monkeypatch.setenv("SIMMER__YOUTUBE__CLIENT_SECRET", "YT_DOC_SECRET")
    monkeypatch.setenv("SIMMER__YOUTUBE__REFRESH_TOKEN", "YT_DOC_REFRESH")
    monkeypatch.setenv("SIMMER__TIKTOK__ENABLED", "false")
    monkeypatch.setenv("SIMMER__TIKTOK__ACCESS_TOKEN", "TT_DOC_SECRET")
    settings.reload_settings()
    try:
        doc = client.get("/api/system/doctor").json()
        raw = json.dumps(doc)
        assert doc["youtube"] == {"configured": True, "enabled": True}
        assert doc["tiktok"] == {"configured": True, "enabled": False}
        assert "YT_DOC_SECRET" not in raw
        assert "YT_DOC_REFRESH" not in raw
        assert "TT_DOC_SECRET" not in raw
    finally:
        for k in (
            "SIMMER__YOUTUBE__ENABLED",
            "SIMMER__YOUTUBE__CLIENT_ID",
            "SIMMER__YOUTUBE__CLIENT_SECRET",
            "SIMMER__YOUTUBE__REFRESH_TOKEN",
            "SIMMER__TIKTOK__ENABLED",
            "SIMMER__TIKTOK__ACCESS_TOKEN",
        ):
            monkeypatch.delenv(k, raising=False)
        settings.reload_settings()


# ------------------------------------------------------------------ 7. API /distribute & /brand-kit
def test_api_distribute_and_brand_kit_endpoints(fresh_state):
    proj = "api_dist_proj"
    _seed_output_project(proj)

    r_ok = client.post(
        f"/api/outputs/{proj}/distribute",
        json={"platforms": ["instagram", "youtube_shorts", "tiktok"], "dry_run": True, "immediate": True},
    )
    assert r_ok.status_code == 200
    body = r_ok.json()
    assert body["ok"] is True
    assert body["project"] == proj
    assert body["dry_run"] is True
    assert set(body["results"]) == {"instagram", "youtube_shorts", "tiktok"}
    assert Path(body["receipt_path"]).is_file()
    assert "agents" in body["state"]

    # Security / validation / lock checks
    assert client.post("/api/outputs/%2e%2e/distribute", json={"platforms": ["instagram"]}).status_code == 400
    assert client.post("/api/outputs/missing_proj_7c/distribute", json={"platforms": ["instagram"]}).status_code == 404
    assert client.post(f"/api/outputs/{proj}/distribute", json={"platforms": ["myspace"]}).status_code == 422

    async def _check_409():
        await api_server._pipeline_lock.acquire()
        try:
            resp = client.post(f"/api/outputs/{proj}/distribute", json={"platforms": ["instagram"], "dry_run": True})
            assert resp.status_code == 409
        finally:
            api_server._pipeline_lock.release()

    asyncio.run(_check_409())

    # Brand Kit GET + PUT + ValueError -> 400
    r_bk_get = client.get("/api/brand-kit")
    assert r_bk_get.status_code == 200
    assert "font_name" in r_bk_get.json()

    r_bk_put = client.put("/api/brand-kit", json={"caption_highlight_hex": "#112233"})
    assert r_bk_put.status_code == 200
    assert r_bk_put.json()["caption_highlight_hex"] == "#112233"

    r_bk_bad = client.put("/api/brand-kit", json={"caption_highlight_hex": "not-a-hex"})
    assert r_bk_bad.status_code == 400
