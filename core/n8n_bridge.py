"""Signed outbound/inbound bridge between Simmer & Cut Studio and n8n.

Keeps local FFmpeg rendering, Playwright/FastAPI serving, and YAML/JSON state
authoritative while letting n8n subscribe to studio lifecycle events and trigger
scheduled or webhook-driven studio actions via authenticated HTTP endpoints.
"""

from __future__ import annotations

import hashlib
import hmac
import json
import logging
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

from core import paths, settings
from core.jsonstore import now_iso

logger = logging.getLogger(__name__)

VALID_EVENTS = (
    "reel_rendered",
    "qa_failed",
    "reel_published",
    "daily_sync_complete",
    "test_ping",
)


def sign_payload(body_bytes: bytes, secret: str) -> str:
    """Compute hex HMAC-SHA256 signature header (`sha256=<digest>`) for raw JSON bytes."""
    clean_secret = (secret or "").strip()
    if not clean_secret:
        return ""
    digest = hmac.new(clean_secret.encode("utf-8"), body_bytes, hashlib.sha256).hexdigest()
    return f"sha256={digest}"


def verify_inbound_token(provided: str | None) -> bool:
    """Constant-time check for `X-Simmer-Token` against configured `n8n.inbound_token`."""
    expected = str(settings.get("n8n.inbound_token", "") or "").strip()
    candidate = str(provided or "").strip()
    if not expected or not candidate:
        return False
    return hmac.compare_digest(expected.encode("utf-8"), candidate.encode("utf-8"))


def validate_webhook_url(url: str) -> tuple[bool, str]:
    """Validate an http(s) URL before sending webhook requests."""
    clean = (url or "").strip()
    if not clean:
        return False, "webhook URL is empty"
    parsed = urllib.parse.urlparse(clean)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        return False, f"invalid webhook URL '{settings.redact_secret(clean)}'"
    return True, ""


def _workflows_dir() -> Path:
    candidate = paths.ROOT / "integrations" / "n8n"
    if candidate.is_dir():
        return candidate
    return Path(__file__).resolve().parent.parent / "integrations" / "n8n"


def list_workflow_templates() -> list[dict[str, Any]]:
    """Inspect importable n8n workflow JSON templates under `integrations/n8n/`."""
    wf_dir: Path = _workflows_dir()
    if not wf_dir.exists():
        return []
    templates: list[dict[str, Any]] = []
    for wf_path in sorted(wf_dir.glob("*.json")):
        try:
            data = json.loads(wf_path.read_text(encoding="utf-8"))
        except Exception as exc:
            templates.append({
                "filename": wf_path.name,
                "name": wf_path.stem,
                "path": str(wf_path),
                "valid": False,
                "error": str(exc),
                "nodes_count": 0,
            })
            continue
        nodes = data.get("nodes") if isinstance(data, dict) else None
        trigger_types = []
        if isinstance(nodes, list):
            for n in nodes:
                ntype = str((n or {}).get("type", ""))
                if any(k in ntype.lower() for k in ("webhook", "schedule", "trigger")):
                    trigger_types.append(ntype.split(".")[-1])
        templates.append({
            "filename": wf_path.name,
            "name": str(data.get("name") or wf_path.stem) if isinstance(data, dict) else wf_path.stem,
            "path": str(wf_path),
            "valid": isinstance(nodes, list) and isinstance(data.get("connections"), dict),
            "active": bool(data.get("active", False)) if isinstance(data, dict) else False,
            "nodes_count": len(nodes) if isinstance(nodes, list) else 0,
            "triggers": trigger_types,
        })
    return templates


def emit_event(
    event: str,
    payload: dict[str, Any] | None = None,
    *,
    dry_run: bool = False,
    webhook_url: str | None = None,
    force: bool = False,
) -> dict[str, Any]:
    """Send a signed outbound JSON webhook event to n8n.

    Never raises on network failures or unconfigured state so video production
    and publishing pipelines stay resilient when n8n is stopped or disabled.
    """
    enabled = bool(settings.get("n8n.enabled", False))
    target_url = (webhook_url if webhook_url is not None else str(settings.get("n8n.webhook_url", "") or "")).strip()
    secret = str(settings.get("n8n.webhook_secret", "") or "").strip()
    timeout_sec = max(1, min(30, int(settings.get("n8n.timeout_sec", 5) or 5)))

    envelope = {
        "event": event,
        "timestamp": now_iso(),
        "studio": "simmer-and-cut-studio",
        "payload": payload or {},
    }
    body_bytes = json.dumps(envelope, ensure_ascii=False, separators=(",", ":")).encode("utf-8")

    if dry_run:
        return {
            "sent": False,
            "dry_run": True,
            "event": event,
            "url": settings.redact_secret(target_url),
            "signed": bool(secret),
            "payload": envelope,
        }

    if not enabled and not force:
        return {
            "sent": False,
            "skipped": True,
            "reason": "n8n.enabled is false",
            "event": event,
        }

    if not target_url:
        return {
            "sent": False,
            "skipped": True,
            "reason": "n8n.webhook_url is empty",
            "event": event,
        }

    ok_url, url_err = validate_webhook_url(target_url)
    if not ok_url:
        return {
            "sent": False,
            "error": url_err,
            "event": event,
        }

    headers = {
        "Content-Type": "application/json; charset=utf-8",
        "X-Simmer-Event": event,
        "User-Agent": "SimmerAndCutStudio/1.0",
    }
    sig = sign_payload(body_bytes, secret)
    if sig:
        headers["X-Simmer-Signature"] = sig

    req = urllib.request.Request(target_url, data=body_bytes, headers=headers, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=timeout_sec) as resp:
            status_code = int(getattr(resp, "status", 200))
            raw_resp = resp.read(2048).decode("utf-8", errors="replace")
            return {
                "sent": 200 <= status_code < 300,
                "status_code": status_code,
                "event": event,
                "signed": bool(sig),
                "url": settings.redact_secret(target_url),
                "response_preview": settings.redact_secret(raw_resp[:240]),
            }
    except urllib.error.HTTPError as exc:
        err_msg = settings.redact_secret(f"HTTP {exc.code}: {exc.reason}")
        logger.warning("n8n webhook '%s' returned %s", event, err_msg)
        return {
            "sent": False,
            "status_code": int(exc.code),
            "event": event,
            "error": err_msg,
        }
    except Exception as exc:
        err_msg = settings.redact_secret(str(exc))
        logger.warning("n8n webhook '%s' failed: %s", event, err_msg)
        return {
            "sent": False,
            "status_code": None,
            "event": event,
            "error": err_msg,
        }


def check_n8n_health(ping_live: bool = False) -> dict[str, Any]:
    """Evaluate local/outbound n8n configuration, workflow templates, and optional live /healthz."""
    enabled = bool(settings.get("n8n.enabled", False))
    base_url = str(settings.get("n8n.base_url", "http://127.0.0.1:5678") or "").strip()
    webhook_url = str(settings.get("n8n.webhook_url", "") or "").strip()
    has_secret = bool(str(settings.get("n8n.webhook_secret", "") or "").strip())
    has_inbound_token = bool(str(settings.get("n8n.inbound_token", "") or "").strip())
    templates = list_workflow_templates()
    valid_templates = [t for t in templates if t.get("valid")]

    reachable: bool | None = None
    live_detail = ""
    if ping_live and base_url:
        ok_base, base_err = validate_webhook_url(base_url)
        if ok_base:
            health_url = f"{base_url.rstrip('/')}/healthz"
            try:
                req = urllib.request.Request(health_url, method="GET")
                with urllib.request.urlopen(req, timeout=1.5) as resp:
                    reachable = 200 <= int(getattr(resp, "status", 200)) < 400
                    live_detail = "n8n /healthz OK"
            except Exception as exc:
                reachable = False
                live_detail = settings.redact_secret(str(exc))
        else:
            reachable = False
            live_detail = base_err

    if not enabled:
        status = "optional"
        ready = False
        detail = f"Optional bridge disabled ({len(valid_templates)} importable workflows ready)"
    else:
        ok_wh, wh_err = validate_webhook_url(webhook_url)
        ready = ok_wh and has_inbound_token
        if ready:
            status = "ready"
            detail = (
                f"Enabled ({base_url or 'custom URL'}, {len(valid_templates)} templates"
                + (", HMAC signed" if has_secret else ", unsigned outbound")
                + (f", {live_detail}" if live_detail else "")
                + ")"
            )
        else:
            status = "warning"
            missing = []
            if not ok_wh:
                missing.append(wh_err)
            if not has_inbound_token:
                missing.append("n8n.inbound_token not set")
            detail = "Enabled but incomplete: " + "; ".join(missing)

    return {
        "enabled": enabled,
        "ready": ready,
        "status": status,
        "base_url": settings.redact_secret(base_url),
        "webhook_configured": bool(webhook_url),
        "webhook_url": settings.redact_secret(webhook_url),
        "webhook_signed": has_secret,
        "inbound_token_configured": has_inbound_token,
        "reachable": reachable,
        "templates_count": len(valid_templates),
        "templates": templates,
        "detail": detail,
    }
