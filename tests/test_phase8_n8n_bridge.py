"""Phase 8 verification tests: Hybrid n8n Workflow Bridge."""
from __future__ import annotations

import hashlib
import hmac
import io
import json
import subprocess
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from core import n8n_bridge, paths, settings, studio_review
from scripts import setup_wizard


@pytest.fixture()
def isolated_studio(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    """Redirect config/state paths and settings YAML to an isolated tmp directory."""
    cfg_dir = tmp_path / "config"
    state_dir = tmp_path / "state"
    mem_dir = tmp_path / "memory"
    ws_dir = tmp_path / "workspace"
    out_dir = tmp_path / "output"
    in_dir = tmp_path / "inbox"
    for d in (cfg_dir, state_dir, mem_dir, ws_dir, out_dir, in_dir):
        d.mkdir(parents=True, exist_ok=True)

    settings_file = cfg_dir / "settings.yaml"
    creators_file = cfg_dir / "creators_watchlist.json"
    ideas_file = cfg_dir / "my_ideas.json"
    series_file = cfg_dir / "series_state.json"
    brand_kit_file = cfg_dir / "brand_kit.json"
    office_state_file = state_dir / "office_state.json"
    orchestrator_state_file = state_dir / "orchestrator_state.json"
    hook_lib_file = mem_dir / "hook_library.json"
    playbook_file = mem_dir / "creative_playbook.json"
    analytics_file = mem_dir / "analytics_log.json"

    monkeypatch.setattr(paths, "CONFIG_DIR", cfg_dir)
    monkeypatch.setattr(paths, "STATE_DIR", state_dir)
    monkeypatch.setattr(paths, "MEMORY_DIR", mem_dir)
    monkeypatch.setattr(paths, "WORKSPACE_DIR", ws_dir)
    monkeypatch.setattr(paths, "OUTPUT_DIR", out_dir)
    monkeypatch.setattr(paths, "INBOX_DIR", in_dir)
    monkeypatch.setattr(paths, "SETTINGS_FILE", settings_file)
    monkeypatch.setattr(paths, "CREATORS_FILE", creators_file)
    monkeypatch.setattr(paths, "IDEAS_FILE", ideas_file)
    monkeypatch.setattr(paths, "SERIES_FILE", series_file)
    monkeypatch.setattr(paths, "BRAND_KIT_FILE", brand_kit_file)
    monkeypatch.setattr(paths, "OFFICE_STATE_FILE", office_state_file)
    monkeypatch.setattr(paths, "ORCHESTRATOR_STATE_FILE", orchestrator_state_file)
    monkeypatch.setattr(paths, "HOOK_LIBRARY_FILE", hook_lib_file)
    monkeypatch.setattr(paths, "PLAYBOOK_FILE", playbook_file)
    monkeypatch.setattr(paths, "ANALYTICS_FILE", analytics_file)

    monkeypatch.setenv("SIMMER__N8N__ENABLED", "true")
    monkeypatch.setenv("SIMMER__N8N__BASE_URL", "http://127.0.0.1:5678")
    monkeypatch.setenv("SIMMER__N8N__WEBHOOK_URL", "http://127.0.0.1:5678/webhook/simmer-events")
    monkeypatch.setenv("SIMMER__N8N__WEBHOOK_SECRET", "super-hmac-secret-98765")
    monkeypatch.setenv("SIMMER__N8N__INBOUND_TOKEN", "inbound-token-123456")
    settings.reload_settings()
    yield tmp_path
    settings.reload_settings()


def test_n8n_settings_and_redaction(isolated_studio: Path):
    assert settings.get("n8n.enabled") is True
    assert settings.get("n8n.timeout_sec") == 5
    raw = "Failed call with secret super-hmac-secret-98765 and token inbound-token-123456"
    redacted = settings.redact_secret(raw)
    assert "super-hmac-secret-98765" not in redacted
    assert "inbound-token-123456" not in redacted
    assert redacted.count("[REDACTED]") == 2


def test_hmac_signing_and_inbound_token_verification(isolated_studio: Path):
    payload = b'{"event":"test_ping"}'
    sig = n8n_bridge.sign_payload(payload, "my-secret")
    expected = "sha256=" + hmac.new(b"my-secret", payload, hashlib.sha256).hexdigest()
    assert sig == expected
    assert n8n_bridge.sign_payload(payload, "") == ""

    assert n8n_bridge.verify_inbound_token("inbound-token-123456") is True
    assert n8n_bridge.verify_inbound_token("wrong-token") is False
    assert n8n_bridge.verify_inbound_token("") is False
    assert n8n_bridge.verify_inbound_token(None) is False


def test_validate_webhook_url():
    ok, _ = n8n_bridge.validate_webhook_url("http://127.0.0.1:5678/webhook/simmer-events")
    assert ok is True
    bad, err = n8n_bridge.validate_webhook_url("ftp://example.com/hook")
    assert bad is False and "invalid webhook URL" in err
    bad2, _ = n8n_bridge.validate_webhook_url("")
    assert bad2 is False


def test_emit_event_dry_run_skip_and_signed_post(isolated_studio: Path, monkeypatch: pytest.MonkeyPatch):
    # 1) dry_run returns envelope without network call
    res_dry = n8n_bridge.emit_event("test_ping", {"hello": "world"}, dry_run=True)
    assert res_dry["sent"] is False
    assert res_dry["dry_run"] is True
    assert res_dry["signed"] is True
    assert res_dry["payload"]["event"] == "test_ping"
    assert res_dry["payload"]["payload"] == {"hello": "world"}

    # 2) Disabled state skips unless force=True
    monkeypatch.setenv("SIMMER__N8N__ENABLED", "false")
    settings.reload_settings()
    res_skip = n8n_bridge.emit_event("reel_rendered", {"project": "demo"})
    assert res_skip["skipped"] is True and res_skip["sent"] is False

    # 3) Enabled + mocked urlopen verifies signed HMAC header and body
    monkeypatch.setenv("SIMMER__N8N__ENABLED", "true")
    settings.reload_settings()
    captured: dict = {}

    class _FakeResp:
        status = 200

        def read(self, _n: int = -1) -> bytes:
            return b'{"accepted":true}'

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

    def _fake_urlopen(req, timeout=5):
        captured["url"] = req.full_url
        captured["headers"] = {k.lower(): v for k, v in req.header_items()}
        captured["body"] = req.data
        captured["timeout"] = timeout
        return _FakeResp()

    monkeypatch.setattr(n8n_bridge.urllib.request, "urlopen", _fake_urlopen)
    res_live = n8n_bridge.emit_event("reel_published", {"project": "garlic_pasta", "url": "https://ig.example/p/1"})
    assert res_live["sent"] is True
    assert res_live["status_code"] == 200
    assert captured["url"] == "http://127.0.0.1:5678/webhook/simmer-events"
    assert captured["headers"]["x-simmer-event"] == "reel_published"
    expected_sig = n8n_bridge.sign_payload(captured["body"], "super-hmac-secret-98765")
    assert captured["headers"]["x-simmer-signature"] == expected_sig

    # 4) Network failure never raises and redacts secrets
    def _boom_urlopen(req, timeout=5):
        raise OSError("connection refused with token inbound-token-123456")

    monkeypatch.setattr(n8n_bridge.urllib.request, "urlopen", _boom_urlopen)
    res_err = n8n_bridge.emit_event("qa_failed", {"project": "bad_clip"})
    assert res_err["sent"] is False
    assert "inbound-token-123456" not in str(res_err.get("error"))
    assert "[REDACTED]" in str(res_err.get("error"))


def test_api_n8n_endpoints_and_doctor(isolated_studio: Path, monkeypatch: pytest.MonkeyPatch):
    import api_server
    import orchestrator
    from core import distribution

    client = TestClient(api_server.app)

    # Doctor & n8n status expose templates + booleans only (never secret values)
    doc_resp = client.get("/api/system/doctor")
    assert doc_resp.status_code == 200
    doc_json = doc_resp.json()
    assert doc_json["n8n"]["ready"] is True
    assert doc_json["n8n"]["templates_count"] == 4
    assert "super-hmac-secret-98765" not in json.dumps(doc_json)
    assert "inbound-token-123456" not in json.dumps(doc_json)

    status_resp = client.get("/api/n8n/status")
    assert status_resp.status_code == 200
    assert status_resp.json()["templates_count"] == 4

    # Test webhook dry_run works
    tw_resp = client.post("/api/n8n/test-webhook", json={"dry_run": True})
    assert tw_resp.status_code == 200
    assert tw_resp.json()["dry_run"] is True
    assert tw_resp.json()["payload"]["event"] == "test_ping"

    # Inbound auth: 401 when missing or wrong token
    assert client.post("/api/n8n/inbound", json={"action": "ping"}).status_code == 401
    assert client.post(
        "/api/n8n/inbound",
        headers={"X-Simmer-Token": "wrong"},
        json={"action": "ping"},
    ).status_code == 401

    auth_hdr = {"X-Simmer-Token": "inbound-token-123456"}

    # Ping
    r_ping = client.post("/api/n8n/inbound", headers=auth_hdr, json={"action": "ping"})
    assert r_ping.status_code == 200 and r_ping.json()["ok"] is True

    # add_idea + add_creator with added_via="n8n"
    r_idea = client.post(
        "/api/n8n/inbound",
        headers=auth_hdr,
        json={"action": "add_idea", "concept": "RM6 crispy tofu bowl", "notes": "from n8n"},
    )
    assert r_idea.status_code == 200
    assert r_idea.json()["idea"]["added_via"] == "n8n"

    r_creator = client.post(
        "/api/n8n/inbound",
        headers=auth_hdr,
        json={"action": "add_creator", "handle_or_url": "@n8n_chef_ref", "focus_note": "snappy transitions"},
    )
    assert r_creator.status_code == 200
    assert r_creator.json()["creator"]["added_via"] == "n8n"

    # Stubbed orchestrator / distribution dispatches
    monkeypatch.setattr(orchestrator, "run_daily_sync", lambda **kw: {"ok": True, "stub": "daily_sync", **kw})
    r_sync = client.post("/api/n8n/inbound", headers=auth_hdr, json={"action": "daily_sync", "dry_run": True})
    assert r_sync.status_code == 200 and r_sync.json()["sync"]["stub"] == "daily_sync"

    monkeypatch.setattr(orchestrator, "run_project_pipeline", lambda proj, **kw: {"ok": True, "project": proj, **kw})
    r_pipe = client.post(
        "/api/n8n/inbound",
        headers=auth_hdr,
        json={"action": "run_pipeline", "project": "test_dish", "dry_run": True},
    )
    assert r_pipe.status_code == 200 and r_pipe.json()["pipeline"]["project"] == "test_dish"

    monkeypatch.setattr(distribution, "distribute_project", lambda proj, plats, **kw: {"ok": True, "project": proj, "platforms": plats})
    r_dist = client.post(
        "/api/n8n/inbound",
        headers=auth_hdr,
        json={"action": "distribute", "project": "test_dish", "platforms": ["instagram", "tiktok"], "dry_run": True},
    )
    assert r_dist.status_code == 200 and r_dist.json()["distribution"]["platforms"] == ["instagram", "tiktok"]


def test_daily_sync_dry_run_skips_n8n_and_live_emits(isolated_studio: Path, monkeypatch: pytest.MonkeyPatch):
    import orchestrator
    from agents import publisher, researcher

    emitted: list[tuple[str, dict]] = []
    monkeypatch.setattr(n8n_bridge, "emit_event", lambda ev, payload=None, **kw: emitted.append((ev, payload or {})) or {"sent": True})
    monkeypatch.setattr(publisher, "sync_insights", lambda **kw: {"ok": True})
    monkeypatch.setattr(researcher, "run_scan", lambda **kw: {"structured_ideas": [], "templates_added": []})
    monkeypatch.setattr(publisher, "push_daily_learning_report", lambda *a, **kw: {"ok": True})

    orchestrator.run_daily_sync(dry_run=True)
    assert emitted == []

    orchestrator.run_daily_sync(dry_run=False)
    assert len(emitted) == 1
    assert emitted[0][0] == "daily_sync_complete"


def test_n8n_workflow_templates_valid():
    templates = n8n_bridge.list_workflow_templates()
    expected = {
        "01_studio_event_router.json",
        "02_daily_learning_sync.json",
        "03_scheduled_multiplatform_publisher.json",
        "04_webhook_footage_ingest.json",
    }
    assert {t["filename"] for t in templates} == expected
    for t in templates:
        assert t["valid"] is True
        assert t["active"] is False
        assert t["nodes_count"] >= 2


def test_setup_wizard_n8n_validation_and_masking():
    assert setup_wizard.validate_setting("n8n.enabled", "true") is True
    assert setup_wizard.validate_setting("n8n.timeout_sec", "10") == 10
    with pytest.raises(ValueError):
        setup_wizard.validate_setting("n8n.timeout_sec", "99")
    assert setup_wizard.validate_setting("n8n.webhook_url", "http://127.0.0.1:5678/webhook/test").startswith("http://")
    with pytest.raises(ValueError):
        setup_wizard.validate_setting("n8n.webhook_url", "not-a-url")

    assert setup_wizard.is_secret_key("n8n.webhook_secret") is True
    assert setup_wizard.is_secret_key("n8n.inbound_token") is True
    assert setup_wizard.is_secret_key("n8n.webhook_url") is False


def test_powershell_scripts_parse_cleanly():
    repo_root = Path(__file__).resolve().parent.parent
    for rel in ("scripts/start_n8n.ps1", "scripts/start_studio.ps1"):
        full = str((repo_root / rel).resolve())
        cmd = (
            "$errs = $null; $toks = $null; "
            f"[System.Management.Automation.Language.Parser]::ParseFile('{full}', [ref]$toks, [ref]$errs) | Out-Null; "
            "if ($errs.Count -gt 0) { $errs | ForEach-Object { Write-Error $_.Message }; exit 1 }"
        )
        res = subprocess.run(["powershell.exe", "-NoProfile", "-Command", cmd], capture_output=True, text=True)
        assert res.returncode == 0, f"PS parse failed for {rel}: {res.stderr}"
