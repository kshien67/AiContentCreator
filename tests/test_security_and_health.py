"""Regression tests for security hardening, validation, and reliability fixes."""
from __future__ import annotations

import asyncio
import subprocess
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from fastapi.testclient import TestClient

from agents import editor, researcher
from comms import telegram_bot
from core import intake, jsonstore, paths


# ------------------------------------------------------------------ 1. Path traversal & EDL sandbox
@pytest.mark.parametrize("bad_project", ["", "   ", ".", "..", "../escape", "a/b", r"a\b", "C:drive", "foo\x00bar"])
def test_project_path_traversal_rejected(bad_project: str) -> None:
    with pytest.raises(ValueError):
        paths.sanitize_project_name(bad_project)
    with pytest.raises(ValueError):
        paths.project_inbox(bad_project)
    with pytest.raises(ValueError):
        paths.project_workspace(bad_project)
    with pytest.raises(ValueError):
        paths.project_output(bad_project)


def test_edl_clip_sandbox_blocks_traversal_and_external_paths(tmp_path) -> None:
    inbox_dir = tmp_path / "inbox" / "demo_proj"
    inbox_dir.mkdir(parents=True)
    inside = inbox_dir / "clip1.mp4"
    inside.write_bytes(b"ok")

    outside = tmp_path / "secret.mp4"
    outside.write_bytes(b"secret")

    assert paths.resolve_inbox_clip("clip1.mp4", inbox_dir) == inside.resolve()
    assert editor._resolve_clip_path("clip1.mp4", inbox_dir) == inside.resolve()

    with pytest.raises(ValueError, match="escapes project inbox"):
        paths.resolve_inbox_clip("../../secret.mp4", inbox_dir)
    with pytest.raises(ValueError, match="escapes project inbox"):
        editor._resolve_clip_path(str(outside), inbox_dir)
    with pytest.raises(FileNotFoundError):
        editor._resolve_clip_path("missing_inside.mp4", inbox_dir)


# ------------------------------------------------------------------ 2. JSONStore mutable default safety
def test_jsonstore_returns_deepcopy_of_default(tmp_path) -> None:
    shared_default = {"version": 1, "items": ["seed"]}
    missing = tmp_path / "does_not_exist.json"

    first = jsonstore.read_json(missing, shared_default)
    first["items"].append("mutated_read")
    assert shared_default["items"] == ["seed"]

    target = tmp_path / "created.json"
    with jsonstore.locked_json(target, shared_default) as doc:
        doc["items"].append("locked_entry")
    assert shared_default["items"] == ["seed"]


# ------------------------------------------------------------------ 3. SSRF, scheme, CLI flag & length validation
@pytest.mark.parametrize(
    "bad_target",
    [
        "file:///etc/passwd",
        "javascript:alert(1)",
        "ftp://example.com/video",
        "http://127.0.0.1:8765/api/state",
        "http://localhost/admin",
        "https://169.254.169.254/latest/meta-data/",
        "https://192.168.1.5/reels",
        "--exec=calc.exe",
        "-o/tmp/pwn",
        "line1\nline2",
    ],
)
def test_intake_and_researcher_reject_unsafe_creator_targets(fresh_intake, bad_target: str) -> None:
    with pytest.raises(ValueError):
        intake.add_creator(bad_target)
    with pytest.raises(ValueError):
        researcher._creator_target_url({"handle_or_url": bad_target, "platform": "instagram"})


def test_intake_valid_targets_and_length_caps(fresh_intake) -> None:
    entry, created = intake.add_creator("https://www.instagram.com/budgetbites/reels/")
    assert created is True
    assert entry["platform"] == "instagram"

    url = researcher._creator_target_url({"handle_or_url": "instagram.com/budgetbites", "platform": "instagram"})
    assert url == "https://instagram.com/budgetbites"

    with pytest.raises(ValueError, match="500"):
        intake.add_creator("@okcook", focus_note="x" * 501)
    with pytest.raises(ValueError, match="500"):
        intake.add_idea("x" * 501)
    with pytest.raises(ValueError, match="2000"):
        intake.add_idea("RM8 garlic noodles", notes="y" * 2001)


# ------------------------------------------------------------------ 4. FFmpeg timeout
def test_run_ffmpeg_raises_runtime_error_on_timeout(monkeypatch, tmp_path) -> None:
    def fake_run(*args, **kwargs):
        raise subprocess.TimeoutExpired(cmd=args[0], timeout=kwargs.get("timeout", 1))

    monkeypatch.setattr(subprocess, "run", fake_run)
    with pytest.raises(RuntimeError, match="timed out"):
        editor._run_ffmpeg(["ffmpeg", "-version"], cwd=tmp_path, timeout_sec=1)


# ------------------------------------------------------------------ 5. FastAPI validation & scan lock
def test_api_validation_and_scan_conflict(fresh_intake, fresh_state) -> None:
    import api_server

    client = TestClient(api_server.app)

    bad_status = client.post(
        "/api/agents/elena/status",
        json={"status": "WORKING", "task_summary": "Scanning", "progress_pct": 140},
    )
    assert bad_status.status_code == 422

    bad_huddle = client.post(
        "/api/huddle",
        json={"participants": ["elena", "unknown_intruder"], "location": "coffee_atrium"},
    )
    assert bad_huddle.status_code == 400

    bad_creator = client.post(
        "/api/creators",
        json={"handle_or_url": "http://127.0.0.1:8765/internal"},
    )
    assert bad_creator.status_code == 400

    async def check_locked_scan() -> None:
        await api_server._scan_lock.acquire()
        try:
            with pytest.raises(api_server.HTTPException) as exc_info:
                await api_server.trigger_elena_scan(api_server.ScanIn(dry_run=True))
            assert exc_info.value.status_code == 409
        finally:
            api_server._scan_lock.release()

    asyncio.run(check_locked_scan())


# ------------------------------------------------------------------ 6. Telegram clamping & resilience
def test_telegram_clamping_and_cmd_idea_blueprint_failure(fresh_intake, monkeypatch) -> None:
    long_msg = "A" * 5200
    clamped = telegram_bot._clamp_telegram_text(long_msg)
    assert len(clamped) <= 4000
    assert clamped.endswith("... (truncated)")

    mock_bot = SimpleNamespace(send_message=AsyncMock())
    sent = asyncio.run(telegram_bot.send_alert("B" * 5200, bot=mock_bot, chat_id=12345))
    assert sent is True
    sent_text = mock_bot.send_message.call_args.kwargs["text"]
    assert len(sent_text) <= 4000

    handlers = telegram_bot.StudioTelegramHandlers(dry_run_scans=True)
    replies: list[str] = []

    async def fake_reply(text: str):
        replies.append(text)

    monkeypatch.setattr(handlers, "_guard", AsyncMock(return_value=True))
    monkeypatch.setattr(
        researcher,
        "blueprint_single_idea",
        lambda *args, **kwargs: (_ for _ in ()).throw(RuntimeError("Gemini rate limit")),
    )
    update = SimpleNamespace(effective_message=SimpleNamespace(reply_text=fake_reply))
    context = SimpleNamespace(args=["RM9", "spicy", "garlic", "pasta"])

    asyncio.run(handlers.cmd_idea(update, context))
    assert len(replies) == 1
    assert "IDEA-001" in replies[0]
    assert "Blueprint deferred" in replies[0]
