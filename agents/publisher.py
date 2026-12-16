"""Agent 5: Maya — Social Media & Ops Manager.

Handles:
1. SEO caption generation via `core.llm_client` (injecting Maya's bound SKILL.md playbooks)
   with a deterministic offline fallback (< 2,200 chars, ingredients + cost/time + save CTA + 5-8 tags).
2. Mandatory Automated Pre-Flight QA Gate before any external upload or auto-post:
   - `final_reel.mp4` exists, 1080x1920, duration 8s-89s, size < 100MB, non-silent audio
   - `cover.jpg` exists and is a valid image
   - caption < 2,200 chars
   - On failure: aborts posting, sets Maya to ERROR, writes `output/<project>/qa_error.log`, and sends Telegram alert.
3. Temporary public media upload & guaranteed cleanup for Cloudflare R2 (boto3) and Supabase Storage (httpx).
4. Meta Instagram Graph API Reels publishing (create container -> poll FINISHED -> media_publish -> permalink).
5. Post-publish mutations ONLY on confirmed live publish (`series_state.json`, `my_ideas.json`, `analytics_log.json`)
   + Telegram Work Completion Report with `cover.jpg`.
6. Daily 24h & 7d Instagram Reels Insights sync into `memory/analytics_log.json` and Daily Learning Report push.

CLI usage:
    .venv\\Scripts\\python.exe -m agents.publisher sample_honey_garlic_chicken --dry-run
    .venv\\Scripts\\python.exe -m agents.publisher --sync-insights --dry-run
"""
from __future__ import annotations

import argparse
import asyncio
import json
import logging
import re
import sys
import threading
import uuid
from datetime import datetime, time as dt_time
from pathlib import Path
from typing import Any, Optional
from zoneinfo import ZoneInfo

import httpx
from PIL import Image

from agents import state_manager
from comms import telegram_bot
from core import llm_client, media, paths, settings
from core.jsonstore import locked_json, now_iso, read_json, write_json
from core.schemas import AgentStatus, EdlDocument

log = logging.getLogger("simmer.publisher")

TARGET_WIDTH = 1080
TARGET_HEIGHT = 1920
MIN_DURATION_SEC = 8.0
MAX_DURATION_SEC = 89.0
MAX_FILE_SIZE_BYTES = 100 * 1024 * 1024  # 100 MB
MIN_AUDIO_DB = -60.0
MAX_CAPTION_CHARS = 2200
DEFAULT_GRAPH_VERSION = "v23.0"


# ------------------------------------------------------------------ Helpers
def _run_async(coro: Any) -> Any:
    """Execute an async coroutine safely whether or not an event loop is already running."""
    try:
        asyncio.get_running_loop()
    except RuntimeError:
        return asyncio.run(coro)

    result: list[Any] = []
    exc_box: list[BaseException] = []

    def _runner() -> None:
        try:
            result.append(asyncio.run(coro))
        except BaseException as exc:  # pragma: no cover - defensive thread bridge
            exc_box.append(exc)

    t = threading.Thread(target=_runner, daemon=True)
    t.start()
    t.join(timeout=30.0)
    if exc_box:
        raise exc_box[0]
    return result[0] if result else None


def _redact_secret(text: str) -> str:
    """Strip configured tokens/keys and query access_token params from log/error strings."""
    cleaned = str(text or "")
    cleaned = re.sub(r"(access_token=|refresh_token=|client_secret=)[^&\s\"']+", r"\1[REDACTED]", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"(Bearer\s+)[A-Za-z0-9._\-]+", r"\1[REDACTED]", cleaned, flags=re.IGNORECASE)
    for key_path in (
        "gemini.api_key",
        "instagram.access_token",
        "youtube.client_secret",
        "youtube.refresh_token",
        "tiktok.access_token",
        "storage.r2.secret_access_key",
        "storage.r2.access_key_id",
        "storage.supabase.service_key",
        "telegram.bot_token",
    ):
        secret = str(settings.get(key_path, "") or "").strip()
        if len(secret) >= 6:
            cleaned = cleaned.replace(secret, "[REDACTED]")
    return cleaned


def _notify_telegram_alert(message: str) -> bool:
    try:
        return bool(_run_async(telegram_bot.send_alert(_redact_secret(message))))
    except Exception as exc:
        log.warning("Telegram alert push failed: %s", _redact_secret(str(exc)))
        return False


def _notify_work_completion(
    *,
    cover_path: Path,
    title: str,
    hook_used: str,
    source: str,
    duration_sec: float,
    estimated_cost: str,
    qa_status: str,
    instagram_url: str,
) -> bool:
    try:
        return bool(
            _run_async(
                telegram_bot.send_work_completion_report(
                    cover_path=cover_path,
                    title=title,
                    hook_used=hook_used,
                    source=source,
                    duration_sec=duration_sec,
                    estimated_cost=estimated_cost,
                    qa_status=qa_status,
                    instagram_url=instagram_url,
                )
            )
        )
    except Exception as exc:
        log.warning("Telegram work completion report failed: %s", _redact_secret(str(exc)))
        return False


def _studio_tz() -> ZoneInfo:
    tz_name = str(settings.get("studio.timezone", "Asia/Kuala_Lumpur") or "Asia/Kuala_Lumpur").strip()
    try:
        return ZoneInfo(tz_name)
    except Exception:
        return ZoneInfo("Asia/Kuala_Lumpur")


def _parse_iso_dt(raw: Optional[str]) -> Optional[datetime]:
    if not raw:
        return None
    try:
        dt = datetime.fromisoformat(str(raw).replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=_studio_tz())
        return dt
    except Exception:
        return None


# ------------------------------------------------------------------ Caption Generation
def _normalize_hashtags(raw_tags: Any, dish_title: str) -> list[str]:
    tags: list[str] = []
    seen: set[str] = set()

    def _add(tag: str) -> None:
        clean = re.sub(r"[^a-zA-Z0-9_]", "", str(tag or "").lstrip("#")).lower()
        if not clean or clean in seen:
            return
        seen.add(clean)
        tags.append(f"#{clean}")

    if isinstance(raw_tags, list):
        for t in raw_tags:
            _add(str(t))
    elif isinstance(raw_tags, str):
        for token in re.split(r"[\s,]+", raw_tags):
            _add(token)

    dish_slug = re.sub(r"[^a-zA-Z0-9]", "", dish_title or "").lower()
    if len(dish_slug) >= 4:
        _add(dish_slug[:24])

    defaults = [
        "easyrecipes",
        "budgetmeals",
        "homecooking",
        "quickdinner",
        "cookingreels",
        "malaysianfoodie",
        "weeknightdinner",
        "homemadefood",
    ]
    for d in defaults:
        if len(tags) >= 6:
            break
        _add(d)

    return tags[:8]


def _clamp_caption(text: str) -> str:
    clean = str(text or "").strip()
    if len(clean) < MAX_CAPTION_CHARS:
        return clean
    return clean[: MAX_CAPTION_CHARS - 4].rstrip() + "..."


def _build_offline_caption(edl: EdlDocument) -> str:
    brief = edl.caption_brief
    day_prefix = f"Day {brief.series_day}: " if brief.series_day else ""
    hook = edl.hook_text.strip() or f"{day_prefix}{brief.dish_title} in {brief.cook_time_min} min"
    if brief.series_day and f"day {brief.series_day}" not in hook.lower():
        hook = f"Day {brief.series_day} — {hook}"

    ingredients = ", ".join(brief.key_ingredients[:8]) if brief.key_ingredients else "simple pantry staples"
    cta = brief.save_trigger_cta.strip() or "Save this recipe for busy weeknights."
    tags = _normalize_hashtags([], brief.dish_title)

    parts = [
        hook,
        "",
        f"{brief.dish_title} | Est. cost: {brief.estimated_cost} | Time: {brief.cook_time_min} min",
        f"Ingredients: {ingredients}",
        "",
        cta,
        "",
        " ".join(tags),
    ]
    return _clamp_caption("\n".join(parts))


def generate_caption(edl: EdlDocument, *, dry_run: bool = False) -> tuple[str, str]:
    """Generate an SEO-optimized Instagram Reels caption via Maya's skill-bound LLM or deterministic fallback."""
    brief = edl.caption_brief
    prompt = f"""You are Maya, Social Media & Ops Manager at Simmer & Cut Studio.
Write a crisp, high-save Instagram Reels caption strictly under 2,200 characters (ideal: 500-950 characters).

Episode details:
- Dish: {brief.dish_title}
- Hook text on screen: {edl.hook_text}
- Estimated cost: {brief.estimated_cost}
- Cook time: {brief.cook_time_min} minutes
- Key ingredients: {", ".join(brief.key_ingredients) if brief.key_ingredients else "pantry staples"}
- Series day: {brief.series_day if brief.series_day is not None else "standalone"}
- Save-trigger CTA hint: {brief.save_trigger_cta}
- Reel duration: {edl.target_duration_sec:.1f}s

Rules:
1. Lead with a scroll-stopping concrete hook line (under 110 chars).
2. Include concise ingredients plus cost ({brief.estimated_cost}) and cook time ({brief.cook_time_min} min) formatted for instant saving.
3. End the body with a specific save-trigger CTA before hashtags.
4. Include 5 to 8 niche food/budget hashtags.
5. No empty hype words or AI clichés.

Return STRICT JSON only:
{{
  "hook_line": "...",
  "body_lines": ["...", "..."],
  "ingredients_line": "Ingredients: ...",
  "save_cta": "...",
  "hashtags": ["#easyrecipes", "#budgetmeals", "#homecooking", "#quickdinner", "#cookingreels", "#malaysianfoodie"]
}}"""

    data, provider = llm_client.generate_json(
        prompt,
        agent_id="maya",
        temperature=0.45,
        dry_run=dry_run,
    )
    if isinstance(data, dict) and data.get("hook_line"):
        hook_line = str(data.get("hook_line") or "").strip()
        raw_body = data.get("body_lines")
        if isinstance(raw_body, list):
            body_text = "\n".join(str(x).strip() for x in raw_body if str(x).strip())
        else:
            body_text = str(raw_body or "").strip()
        ingredients_line = str(data.get("ingredients_line") or "").strip()
        if not ingredients_line and brief.key_ingredients:
            ingredients_line = f"Ingredients: {', '.join(brief.key_ingredients[:8])}"
        save_cta = str(data.get("save_cta") or brief.save_trigger_cta).strip()
        tags = _normalize_hashtags(data.get("hashtags"), brief.dish_title)
        if len(tags) < 5:
            tags = _normalize_hashtags(tags, brief.dish_title)

        chunks = [hook_line]
        if body_text:
            chunks.extend(["", body_text])
        if ingredients_line:
            chunks.extend(["", ingredients_line])
        if save_cta:
            chunks.extend(["", save_cta])
        chunks.extend(["", " ".join(tags)])
        caption = _clamp_caption("\n".join(chunks))
        if caption:
            return caption, provider

    return _build_offline_caption(edl), "offline"


# ------------------------------------------------------------------ Mandatory Pre-Flight QA Gate
def run_preflight_qa(project: str, caption: Optional[str] = None) -> dict[str, Any]:
    """Validate final_reel.mp4, cover.jpg, and caption before any temporary upload or IG auto-post."""
    safe_project = paths.sanitize_project_name(project)
    out_dir = paths.OUTPUT_DIR / safe_project
    final_mp4 = out_dir / "final_reel.mp4"
    cover_jpg = out_dir / "cover.jpg"

    if caption is None:
        cap_file = out_dir / "caption.txt"
        if cap_file.is_file():
            try:
                caption = cap_file.read_text(encoding="utf-8").strip()
            except Exception:
                caption = ""
        else:
            caption = ""

    failures: list[str] = []
    probe: dict[str, Any] = {}
    cover_size: Optional[list[int]] = None

    if not final_mp4.is_file():
        failures.append(f"Missing final reel video: {final_mp4}")
    else:
        probe = media.probe_video(final_mp4)
        w = int(probe.get("width") or 0)
        h = int(probe.get("height") or 0)
        dur = float(probe.get("duration_sec") or 0.0)
        size_b = int(probe.get("file_size_bytes") or 0)
        has_audio = bool(probe.get("has_audio"))
        mean_db = probe.get("mean_audio_db")

        if (w, h) != (TARGET_WIDTH, TARGET_HEIGHT):
            failures.append(f"Resolution must be {TARGET_WIDTH}x{TARGET_HEIGHT}, got {w}x{h}")
        if dur < MIN_DURATION_SEC or dur > MAX_DURATION_SEC:
            failures.append(f"Duration must be between {MIN_DURATION_SEC:.0f}s and {MAX_DURATION_SEC:.0f}s, got {dur:.2f}s")
        if size_b <= 0 or size_b >= MAX_FILE_SIZE_BYTES:
            mb = size_b / (1024 * 1024)
            failures.append(f"File size must be >0 and <100MB, got {mb:.2f}MB")
        if not has_audio:
            failures.append("final_reel.mp4 has no audio track (ASMR/BGM required)")
        elif mean_db is None or float(mean_db) <= MIN_AUDIO_DB:
            failures.append(
                f"Silent audio track detected (mean_volume={mean_db} dB, must be > {MIN_AUDIO_DB} dB)"
            )

    if not cover_jpg.is_file() or cover_jpg.stat().st_size <= 0:
        failures.append(f"Missing or empty cover image: {cover_jpg}")
    else:
        try:
            with Image.open(cover_jpg) as img:
                img.verify()
            with Image.open(cover_jpg) as img2:
                cw, ch = img2.size
            cover_size = [cw, ch]
            if cw <= 0 or ch <= 0:
                failures.append(f"Invalid cover image dimensions: {cw}x{ch}")
        except Exception as exc:
            failures.append(f"Corrupt cover image ({cover_jpg}): {exc}")

    cap_str = str(caption or "")
    if not cap_str.strip():
        failures.append("Caption cannot be empty")
    elif len(cap_str) >= MAX_CAPTION_CHARS:
        failures.append(f"Caption length {len(cap_str)} reaches/exceeds Instagram limit (< {MAX_CAPTION_CHARS} chars)")

    return {
        "passed": len(failures) == 0,
        "failures": failures,
        "probe": probe,
        "cover_size": cover_size,
        "caption_len": len(cap_str),
        "final_reel_path": str(final_mp4),
        "cover_path": str(cover_jpg),
    }


def _write_qa_error_log(out_dir: Path, project: str, qa: dict[str, Any]) -> Path:
    out_dir.mkdir(parents=True, exist_ok=True)
    log_path = out_dir / "qa_error.log"
    lines = [
        f"[{now_iso()}] Pre-Flight QA FAILED for project '{project}'",
        "Failures:",
    ]
    for item in qa.get("failures", []):
        lines.append(f"  - {item}")
    if qa.get("probe"):
        lines.append("")
        lines.append("Video probe:")
        lines.append(json.dumps(qa["probe"], indent=2))
    lines.append(f"Caption length: {qa.get('caption_len', 0)}")
    log_path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return log_path


# ------------------------------------------------------------------ Temporary Storage Adapters
def upload_media_pair(
    project: str,
    reel_path: Path,
    cover_path: Path,
    *,
    provider: Optional[str] = None,
) -> dict[str, Any]:
    """Upload final_reel.mp4 + cover.jpg to Cloudflare R2 or Supabase Storage for Meta fetch."""
    safe_project = paths.sanitize_project_name(project)
    chosen = str(provider or settings.get("storage.provider", "r2") or "r2").strip().lower()
    run_id = uuid.uuid4().hex[:10]
    prefix = f"simmer-temp/{safe_project}/{run_id}/"
    video_key = f"{prefix}final_reel.mp4"
    cover_key = f"{prefix}cover.jpg"

    if chosen == "r2":
        account_id = str(settings.get("storage.r2.account_id", "") or "").strip()
        access_key = str(settings.get("storage.r2.access_key_id", "") or "").strip()
        secret_key = str(settings.get("storage.r2.secret_access_key", "") or "").strip()
        bucket = str(settings.get("storage.r2.bucket", "") or "").strip()
        public_base = str(settings.get("storage.r2.public_base_url", "") or "").strip().rstrip("/")
        missing = [
            k
            for k, v in (
                ("account_id", account_id),
                ("access_key_id", access_key),
                ("secret_access_key", secret_key),
                ("bucket", bucket),
                ("public_base_url", public_base),
            )
            if not v
        ]
        if missing:
            raise RuntimeError(f"Cloudflare R2 storage configuration incomplete (missing: {', '.join(missing)})")

        import boto3

        endpoint = f"https://{account_id}.r2.cloudflarestorage.com"
        s3 = boto3.client(
            "s3",
            endpoint_url=endpoint,
            aws_access_key_id=access_key,
            aws_secret_access_key=secret_key,
            region_name="auto",
        )
        s3.upload_file(str(reel_path), bucket, video_key, ExtraArgs={"ContentType": "video/mp4"})
        s3.upload_file(str(cover_path), bucket, cover_key, ExtraArgs={"ContentType": "image/jpeg"})
        return {
            "provider": "r2",
            "bucket": bucket,
            "video_key": video_key,
            "cover_key": cover_key,
            "video_url": f"{public_base}/{video_key}",
            "cover_url": f"{public_base}/{cover_key}",
        }

    if chosen == "supabase":
        sb_url = str(settings.get("storage.supabase.url", "") or "").strip().rstrip("/")
        service_key = str(settings.get("storage.supabase.service_key", "") or "").strip()
        bucket = str(settings.get("storage.supabase.bucket", "") or "").strip()
        missing = [
            k
            for k, v in (("url", sb_url), ("service_key", service_key), ("bucket", bucket))
            if not v
        ]
        if missing:
            raise RuntimeError(f"Supabase storage configuration incomplete (missing: {', '.join(missing)})")

        headers_base = {
            "Authorization": f"Bearer {service_key}",
            "apikey": service_key,
            "x-upsert": "true",
        }
        with httpx.Client(timeout=120.0) as client:
            for local_file, key, ctype in (
                (reel_path, video_key, "video/mp4"),
                (cover_path, cover_key, "image/jpeg"),
            ):
                up_url = f"{sb_url}/storage/v1/object/{bucket}/{key}"
                resp = client.post(
                    up_url,
                    headers={**headers_base, "Content-Type": ctype},
                    content=local_file.read_bytes(),
                )
                if resp.status_code not in (200, 201):
                    raise RuntimeError(
                        f"Supabase upload failed ({resp.status_code}) for {key}: {_redact_secret(resp.text)}"
                    )

        return {
            "provider": "supabase",
            "bucket": bucket,
            "supabase_url": sb_url,
            "video_key": video_key,
            "cover_key": cover_key,
            "video_url": f"{sb_url}/storage/v1/object/public/{bucket}/{video_key}",
            "cover_url": f"{sb_url}/storage/v1/object/public/{bucket}/{cover_key}",
        }

    raise ValueError(f"Unsupported storage.provider: {chosen!r} (expected 'r2' or 'supabase')")


def cleanup_media_keys(upload_info: dict[str, Any]) -> dict[str, Any]:
    """Best-effort deletion of temporary bucket objects after Meta Graph API fetch."""
    provider = str(upload_info.get("provider") or "").strip().lower()
    bucket = str(upload_info.get("bucket") or "").strip()
    keys = [str(k) for k in (upload_info.get("video_key"), upload_info.get("cover_key")) if k]
    cleaned: list[str] = []
    errors: list[str] = []

    if not keys or not bucket:
        return {"cleaned": cleaned, "errors": errors}

    if provider == "r2":
        try:
            account_id = str(settings.get("storage.r2.account_id", "") or "").strip()
            access_key = str(settings.get("storage.r2.access_key_id", "") or "").strip()
            secret_key = str(settings.get("storage.r2.secret_access_key", "") or "").strip()
            import boto3

            s3 = boto3.client(
                "s3",
                endpoint_url=f"https://{account_id}.r2.cloudflarestorage.com",
                aws_access_key_id=access_key,
                aws_secret_access_key=secret_key,
                region_name="auto",
            )
            for key in keys:
                try:
                    s3.delete_object(Bucket=bucket, Key=key)
                    cleaned.append(key)
                except Exception as exc:
                    errors.append(f"{key}: {_redact_secret(str(exc))}")
        except Exception as exc:
            errors.append(_redact_secret(str(exc)))
        return {"cleaned": cleaned, "errors": errors}

    if provider == "supabase":
        sb_url = str(upload_info.get("supabase_url") or settings.get("storage.supabase.url", "") or "").strip().rstrip("/")
        service_key = str(settings.get("storage.supabase.service_key", "") or "").strip()
        if not sb_url or not service_key:
            errors.append("Supabase cleanup skipped: missing credentials")
            return {"cleaned": cleaned, "errors": errors}
        headers = {"Authorization": f"Bearer {service_key}", "apikey": service_key}
        try:
            with httpx.Client(timeout=30.0) as client:
                for key in keys:
                    try:
                        resp = client.delete(f"{sb_url}/storage/v1/object/{bucket}/{key}", headers=headers)
                        if resp.status_code in (200, 204, 404):
                            cleaned.append(key)
                        else:
                            errors.append(f"{key}: HTTP {resp.status_code}")
                    except Exception as exc:
                        errors.append(f"{key}: {_redact_secret(str(exc))}")
        except Exception as exc:
            errors.append(_redact_secret(str(exc)))
        return {"cleaned": cleaned, "errors": errors}

    return {"cleaned": cleaned, "errors": [f"Unknown storage provider for cleanup: {provider}"]}


# ------------------------------------------------------------------ Meta Instagram Graph API
def publish_instagram_reel(
    *,
    video_url: str,
    cover_url: str,
    caption: str,
    ig_user_id: Optional[str] = None,
    access_token: Optional[str] = None,
    graph_version: Optional[str] = None,
    poll_interval_sec: Optional[float] = None,
    poll_timeout_sec: Optional[float] = None,
) -> dict[str, Any]:
    """Create a Meta Graph API Reels container, poll until FINISHED, publish, and resolve permalink."""
    uid = str(ig_user_id or settings.get("instagram.ig_user_id", "") or "").strip()
    token = str(access_token or settings.get("instagram.access_token", "") or "").strip()
    ver = str(graph_version or settings.get("instagram.graph_api_version", DEFAULT_GRAPH_VERSION) or DEFAULT_GRAPH_VERSION).strip()
    interval = float(
        poll_interval_sec
        if poll_interval_sec is not None
        else settings.get("instagram.publish_poll_interval_sec", 10)
    )
    timeout = float(
        poll_timeout_sec
        if poll_timeout_sec is not None
        else settings.get("instagram.publish_poll_timeout_sec", 600)
    )

    if not uid or not token:
        raise RuntimeError("Instagram Graph API credentials missing (instagram.ig_user_id / instagram.access_token).")

    base = f"https://graph.facebook.com/{ver}"
    import time as time_mod

    with httpx.Client(timeout=60.0) as client:
        create_resp = client.post(
            f"{base}/{uid}/media",
            data={
                "media_type": "REELS",
                "video_url": video_url,
                "cover_url": cover_url,
                "caption": caption,
                "share_to_feed": "true",
                "access_token": token,
            },
        )
        if create_resp.status_code != 200:
            raise RuntimeError(
                f"IG media container creation failed ({create_resp.status_code}): {_redact_secret(create_resp.text)}"
            )
        create_data = create_resp.json()
        creation_id = str(create_data.get("id") or "").strip()
        if not creation_id:
            raise RuntimeError(f"IG container response missing id: {_redact_secret(create_resp.text)}")

        deadline = time_mod.monotonic() + max(0.1, timeout)
        status_code = ""
        while True:
            st_resp = client.get(
                f"{base}/{creation_id}",
                params={"fields": "status_code,status", "access_token": token},
            )
            if st_resp.status_code != 200:
                raise RuntimeError(
                    f"IG container status poll failed ({st_resp.status_code}): {_redact_secret(st_resp.text)}"
                )
            st_data = st_resp.json()
            status_code = str(st_data.get("status_code") or "").strip().upper()
            if status_code == "FINISHED":
                break
            if status_code in {"ERROR", "EXPIRED"}:
                raise RuntimeError(f"IG container processing failed ({status_code}): {st_data}")
            if time_mod.monotonic() >= deadline:
                raise TimeoutError(
                    f"Timed out waiting for IG container {creation_id} (last status={status_code or 'UNKNOWN'})"
                )
            if interval > 0:
                time_mod.sleep(min(interval, max(0.0, deadline - time_mod.monotonic())))

        pub_resp = client.post(
            f"{base}/{uid}/media_publish",
            data={"creation_id": creation_id, "access_token": token},
        )
        if pub_resp.status_code != 200:
            raise RuntimeError(
                f"IG media_publish failed ({pub_resp.status_code}): {_redact_secret(pub_resp.text)}"
            )
        post_id = str((pub_resp.json() or {}).get("id") or "").strip()
        if not post_id:
            raise RuntimeError(f"IG media_publish response missing id: {_redact_secret(pub_resp.text)}")

        permalink = f"https://www.instagram.com/reel/{post_id}/"
        try:
            meta_resp = client.get(
                f"{base}/{post_id}",
                params={"fields": "permalink", "access_token": token},
            )
            if meta_resp.status_code == 200:
                p_link = str((meta_resp.json() or {}).get("permalink") or "").strip()
                if p_link:
                    permalink = p_link
        except Exception:
            pass

    return {
        "creation_id": creation_id,
        "post_id": post_id,
        "permalink": permalink,
        "status_code": status_code,
    }


# ------------------------------------------------------------------ Publish Window & State Persistence
def _evaluate_publish_window(
    *,
    immediate: bool = False,
    now: Optional[datetime] = None,
) -> dict[str, Any]:
    mode = str(settings.get("studio.publish_window.mode", "scheduled") or "scheduled").strip().lower()
    win_time_str = str(settings.get("studio.publish_window.time", "18:30") or "18:30").strip()
    tz = _studio_tz()
    local_now = now.astimezone(tz) if now else datetime.now(tz)

    if immediate or mode == "immediate":
        return {
            "action": "publish",
            "mode": "immediate" if immediate else mode,
            "window_time": win_time_str,
            "evaluated_at": local_now.isoformat(timespec="seconds"),
        }

    if mode == "approval":
        return {
            "action": "approval",
            "mode": mode,
            "window_time": win_time_str,
            "evaluated_at": local_now.isoformat(timespec="seconds"),
        }

    try:
        hh_s, mm_s = win_time_str.split(":", 1)
        target_t = dt_time(int(hh_s), int(mm_s))
    except Exception:
        target_t = dt_time(18, 30)

    if local_now.time() < target_t:
        return {
            "action": "defer",
            "mode": "scheduled",
            "window_time": win_time_str,
            "scheduled_for": f"{local_now.date().isoformat()} {target_t.strftime('%H:%M')}",
            "evaluated_at": local_now.isoformat(timespec="seconds"),
        }

    return {
        "action": "publish",
        "mode": "scheduled",
        "window_time": win_time_str,
        "evaluated_at": local_now.isoformat(timespec="seconds"),
    }


def _record_confirmed_publish(
    project: str,
    edl: EdlDocument,
    qa: dict[str, Any],
    ig_result: dict[str, Any],
    cover_variant: Optional[str] = None,
) -> dict[str, Any]:
    """Increment series_state, mark linked idea published, and log post in analytics_log.json."""
    published_at = now_iso()
    tz = _studio_tz()
    posted_hour = datetime.now(tz).hour
    post_id = ig_result["post_id"]
    permalink = ig_result["permalink"]
    brief = edl.caption_brief
    dur_sec = float((qa.get("probe") or {}).get("duration_sec") or edl.target_duration_sec)

    with locked_json(
        paths.SERIES_FILE,
        {
            "version": 1,
            "series_id": "get_my_girl",
            "title_template": "Day {day_num} cooking a meal to get my girl {goal}",
            "goal": "",
            "active": True,
            "current_day": 1,
            "currency": settings.get("studio.currency", "RM"),
            "budget_saved_total": 0.0,
            "episodes": [],
            "updated_at": None,
        },
    ) as sdoc:
        published_day = int(sdoc.get("current_day", 1) or 1)
        episodes = sdoc.setdefault("episodes", [])
        episodes.append(
            {
                "day": published_day,
                "project": project,
                "dish_title": brief.dish_title,
                "post_id": post_id,
                "permalink": permalink,
                "estimated_cost": brief.estimated_cost,
                "template_used": edl.template_used,
                "published_at": published_at,
            }
        )
        new_day = published_day + 1
        sdoc["current_day"] = new_day
        sdoc["updated_at"] = published_at

    state_manager.set_studio_meta(active_series_day=new_day)

    if edl.idea_id_used:
        with locked_json(paths.IDEAS_FILE, {"version": 1, "ideas": []}) as idoc:
            for item in idoc.get("ideas", []):
                if item.get("id") == edl.idea_id_used:
                    item["status"] = "published"
                    item["published_post_id"] = post_id
                    item["published_at"] = published_at
                    item["updated_at"] = published_at
                    break
            idoc["updated_at"] = published_at

    with locked_json(
        paths.ANALYTICS_FILE,
        {
            "version": 1,
            "updated_at": None,
            "baseline": {"window": 10, "score": None, "post_ids": []},
            "posts": [],
        },
    ) as adoc:
        posts = adoc.setdefault("posts", [])
        posts.append(
            {
                "post_id": post_id,
                "permalink": permalink,
                "project": project,
                "title": brief.dish_title,
                "template_id": edl.template_used,
                "idea_id": edl.idea_id_used,
                "source_type": edl.source_type,
                "hook_type": edl.hook_type,
                "cover_variant": cover_variant,
                "duration_sec": round(dur_sec, 2),
                "avg_cut_sec": round(float(edl.avg_cut_sec), 2),
                "posted_hour": posted_hour,
                "published_at": published_at,
                "views": 0,
                "reach": 0,
                "saved": 0,
                "shares": 0,
                "avg_watch_time": 0.0,
                "insights_24h": None,
                "insights_7d": None,
                "last_synced_at": None,
                "retrospected": False,
            }
        )
        adoc["updated_at"] = published_at

    return {"published_day": published_day, "next_day": new_day, "published_at": published_at}


# ------------------------------------------------------------------ Main Publish Runner
def publish_project(
    project: str,
    *,
    dry_run: bool = False,
    immediate: bool = False,
    return_to_idle: bool = True,
    now: Optional[datetime] = None,
) -> dict[str, Any]:
    """Run Maya's captioning, Pre-Flight QA Gate, temp media upload, and IG Reels publish flow."""
    paths.ensure_dirs()
    safe_project = paths.sanitize_project_name(project)
    ws_dir = paths.project_workspace(safe_project)
    out_dir = paths.project_output(safe_project)
    edl_path = ws_dir / "edl.json"
    final_mp4 = out_dir / "final_reel.mp4"
    cover_jpg = out_dir / "cover.jpg"
    caption_txt = out_dir / "caption.txt"
    receipt_json = out_dir / "publish_receipt.json"

    try:
        state_manager.set_agent_status(
            "maya",
            AgentStatus.WORKING,
            f"Writing SEO caption for {safe_project}",
            15,
            project=safe_project,
        )
        if not edl_path.is_file():
            raise FileNotFoundError(
                f"Missing EDL for project '{safe_project}' (workspace/{safe_project}/edl.json). "
                f"Run: python -m agents.director {safe_project}"
            )

        edl = EdlDocument.model_validate(json.loads(edl_path.read_text(encoding="utf-8")))
        caption, caption_provider = generate_caption(edl, dry_run=dry_run)
        caption_txt.write_text(caption + "\n", encoding="utf-8")

        state_manager.set_agent_status(
            "maya",
            AgentStatus.WORKING,
            f"Running mandatory Pre-Flight QA Gate for {safe_project}",
            35,
            project=safe_project,
            output_files=[f"output/{safe_project}/caption.txt"],
        )
        qa = run_preflight_qa(safe_project, caption)
        if not qa["passed"]:
            qa_log = _write_qa_error_log(out_dir, safe_project, qa)
            err_msg = "; ".join(qa["failures"])
            state_manager.set_agent_status(
                "maya",
                AgentStatus.ERROR,
                f"QA Gate FAILED for {safe_project}",
                project=safe_project,
                output_files=[f"output/{safe_project}/qa_error.log"],
                error=err_msg,
            )
            _notify_telegram_alert(
                f"Maya QA Gate FAILED for `{safe_project}` — auto-publish aborted.\n"
                + "\n".join(f"• {f}" for f in qa["failures"])
            )
            if not dry_run:
                from core import n8n_bridge

                n8n_bridge.emit_event(
                    "qa_failed",
                    {
                        "project": safe_project,
                        "failures": qa["failures"],
                        "qa_error_log": f"output/{safe_project}/qa_error.log",
                    },
                )
            return {
                "ok": False,
                "qa_passed": False,
                "dry_run": dry_run,
                "project": safe_project,
                "failures": qa["failures"],
                "qa_error_log": str(qa_log),
                "caption_path": str(caption_txt),
            }

        # Clear any stale qa_error.log from an earlier failed run once QA passes.
        (out_dir / "qa_error.log").unlink(missing_ok=True)
        cover_ab_doc = read_json(out_dir / "cover_ab.json", {}) or {}
        active_cover_variant = (
            str(cover_ab_doc.get("active_variant") or "").strip().upper() or None
            if isinstance(cover_ab_doc, dict)
            else None
        )

        window_eval = _evaluate_publish_window(immediate=immediate, now=now)

        if dry_run:
            receipt = {
                "mode": "dry_run",
                "project": safe_project,
                "qa_passed": True,
                "qa": qa,
                "caption_provider": caption_provider,
                "caption_path": str(caption_txt),
                "caption_preview": caption[:240],
                "window": window_eval,
                "instagram_url": "",
                "created_at": now_iso(),
            }
            write_json(receipt_json, receipt)
            rel_files = [
                f"output/{safe_project}/caption.txt",
                f"output/{safe_project}/publish_receipt.json",
            ]
            state_manager.set_agent_status(
                "maya",
                AgentStatus.DONE,
                f"Dry-run QA PASSED & caption saved for {safe_project}",
                100,
                project=safe_project,
                output_files=rel_files,
            )
            if return_to_idle:
                state_manager.set_agent_status(
                    "maya",
                    AgentStatus.IDLE,
                    f"QA ready: {safe_project} (dry-run)",
                    project=safe_project,
                    output_files=rel_files,
                )
            return {
                "ok": True,
                "dry_run": True,
                "qa_passed": True,
                "mode": "dry_run",
                "project": safe_project,
                "caption_provider": caption_provider,
                "caption_path": str(caption_txt),
                "receipt_path": str(receipt_json),
                "qa": qa,
                "window": window_eval,
            }

        if window_eval["action"] in {"approval", "defer"}:
            staged_path = out_dir / "staged_publish.json"
            staged_doc: dict[str, Any] = {
                "status": "awaiting_approval" if window_eval["action"] == "approval" else "scheduled",
                "project": safe_project,
                "window": window_eval,
                "qa": qa,
                "caption_provider": caption_provider,
                "caption_path": str(caption_txt),
                "final_reel_path": str(final_mp4),
                "cover_path": str(cover_jpg),
                "created_at": now_iso(),
            }
            if window_eval["action"] == "defer":
                sched_for = str(window_eval.get("scheduled_for") or "").strip().split()
                if sched_for:
                    staged_doc["scheduled_date"] = sched_for[0]
                    staged_doc["scheduled_time"] = sched_for[1] if len(sched_for) > 1 else window_eval.get("window_time", "18:30")
            write_json(staged_path, staged_doc)
            if window_eval["action"] == "approval":
                _notify_telegram_alert(
                    f"Maya staged `{safe_project}` for manual approval (QA PASSED).\n"
                    f"Dish: {edl.caption_brief.dish_title} | Duration: {qa['probe'].get('duration_sec', 0):.1f}s"
                )
            rel_files = [
                f"output/{safe_project}/caption.txt",
                f"output/{safe_project}/staged_publish.json",
            ]
            summary = (
                f"Staged for approval: {safe_project}"
                if window_eval["action"] == "approval"
                else f"Staged for {window_eval['window_time']} window: {safe_project}"
            )
            state_manager.set_agent_status(
                "maya",
                AgentStatus.DONE,
                summary,
                100,
                project=safe_project,
                output_files=rel_files,
            )
            if return_to_idle:
                state_manager.set_agent_status(
                    "maya",
                    AgentStatus.IDLE,
                    summary,
                    project=safe_project,
                    output_files=rel_files,
                )
            return {
                "ok": True,
                "dry_run": False,
                "qa_passed": True,
                "mode": f"staged_{window_eval['action']}",
                "project": safe_project,
                "staged_path": str(staged_path),
                "caption_path": str(caption_txt),
                "window": window_eval,
                "qa": qa,
            }

        state_manager.set_agent_status(
            "maya",
            AgentStatus.WORKING,
            f"Uploading Reel & cover to temporary storage for {safe_project}",
            55,
            project=safe_project,
        )
        upload_info = upload_media_pair(safe_project, final_mp4, cover_jpg)
        cleanup_info: dict[str, Any] = {"cleaned": [], "errors": []}
        try:
            state_manager.set_agent_status(
                "maya",
                AgentStatus.WORKING,
                f"Publishing Reel via Meta Graph API for {safe_project}",
                78,
                project=safe_project,
            )
            ig_res = publish_instagram_reel(
                video_url=upload_info["video_url"],
                cover_url=upload_info["cover_url"],
                caption=caption,
            )
        finally:
            cleanup_info = cleanup_media_keys(upload_info)

        state_updates = _record_confirmed_publish(
            safe_project, edl, qa, ig_res, cover_variant=active_cover_variant
        )
        staged_path = out_dir / "staged_publish.json"
        if staged_path.is_file():
            with locked_json(staged_path, {}) as staged_doc:
                if isinstance(staged_doc, dict):
                    staged_doc["status"] = "published"
                    staged_doc["post_id"] = ig_res["post_id"]
                    staged_doc["instagram_url"] = ig_res["permalink"]
                    staged_doc["updated_at"] = state_updates["published_at"]
        receipt = {
            "mode": "published",
            "project": safe_project,
            "qa_passed": True,
            "post_id": ig_res["post_id"],
            "creation_id": ig_res["creation_id"],
            "instagram_url": ig_res["permalink"],
            "series_day": state_updates["published_day"],
            "cover_variant": active_cover_variant,
            "caption_provider": caption_provider,
            "caption_path": str(caption_txt),
            "storage_provider": upload_info["provider"],
            "cleanup": cleanup_info,
            "published_at": state_updates["published_at"],
        }
        write_json(receipt_json, receipt)

        dur_sec = float((qa.get("probe") or {}).get("duration_sec") or edl.target_duration_sec)
        _notify_work_completion(
            cover_path=cover_jpg,
            title=edl.caption_brief.dish_title,
            hook_used=edl.hook_text,
            source=edl.source_type,
            duration_sec=dur_sec,
            estimated_cost=edl.caption_brief.estimated_cost,
            qa_status="PASSED",
            instagram_url=ig_res["permalink"],
        )
        from core import n8n_bridge

        n8n_bridge.emit_event(
            "reel_published",
            {
                "project": safe_project,
                "platform": "instagram",
                "title": edl.caption_brief.dish_title,
                "post_id": ig_res["post_id"],
                "url": ig_res["permalink"],
                "series_day": state_updates["published_day"],
                "duration_sec": round(dur_sec, 2),
            },
        )

        rel_files = [
            f"output/{safe_project}/caption.txt",
            f"output/{safe_project}/publish_receipt.json",
        ]
        done_msg = f"Published Reel ({ig_res['post_id']}) — QA PASSED"
        state_manager.set_agent_status(
            "maya",
            AgentStatus.DONE,
            done_msg,
            100,
            project=safe_project,
            output_files=rel_files,
        )
        if return_to_idle:
            state_manager.set_agent_status(
                "maya",
                AgentStatus.IDLE,
                f"Last publish: {safe_project} (Day {state_updates['published_day']})",
                project=safe_project,
                output_files=rel_files,
            )

        return {
            "ok": True,
            "dry_run": False,
            "qa_passed": True,
            "mode": "published",
            "project": safe_project,
            "post_id": ig_res["post_id"],
            "instagram_url": ig_res["permalink"],
            "series_day": state_updates["published_day"],
            "next_series_day": state_updates["next_day"],
            "cleanup": cleanup_info,
            "receipt_path": str(receipt_json),
        }
    except Exception as exc:
        safe_err = _redact_secret(str(exc))
        state_manager.set_agent_status(
            "maya",
            AgentStatus.ERROR,
            f"Publish failed: {safe_err[:120]}",
            project=safe_project,
            error=safe_err,
        )
        _notify_telegram_alert(f"Maya publish failed for `{safe_project}`:\n{safe_err}")
        raise


# ------------------------------------------------------------------ Daily Insights Sync & Report
def _parse_insights_payload(raw_json: dict[str, Any]) -> dict[str, float]:
    out: dict[str, float] = {}
    for metric_obj in raw_json.get("data") or []:
        name = str(metric_obj.get("name") or "").strip()
        vals = metric_obj.get("values") or []
        if vals and isinstance(vals[0], dict):
            val = vals[0].get("value")
        else:
            val = (metric_obj.get("total_value") or {}).get("value")
        if not name or val is None:
            continue
        num = float(val)
        if name == "ig_reels_avg_watch_time":
            # Meta returns milliseconds; convert to seconds for researcher retrospective.
            out["avg_watch_time"] = round(num / 1000.0 if num > 1000.0 else num, 2)
        elif name in {"views", "plays"}:
            out["views"] = int(round(num))
        elif name in {"reach", "saved", "shares"}:
            out[name] = int(round(num))
    return out


def _aggregate_window_metrics(posts: list[dict[str, Any]], *, max_age_hours: float, now_dt: datetime) -> dict[str, Any]:
    bucket: list[dict[str, Any]] = []
    for p in posts:
        pub_dt = _parse_iso_dt(p.get("published_at") or p.get("last_synced_at"))
        if pub_dt is None:
            continue
        age_h = (now_dt - pub_dt).total_seconds() / 3600.0
        if age_h <= max_age_hours:
            bucket.append(p)

    views = sum(int(p.get("views") or 0) for p in bucket)
    reach = sum(int(p.get("reach") or 0) for p in bucket)
    saved = sum(int(p.get("saved") or 0) for p in bucket)
    shares = sum(int(p.get("shares") or 0) for p in bucket)
    watch_vals = [float(p.get("avg_watch_time") or 0.0) for p in bucket if float(p.get("avg_watch_time") or 0.0) > 0]
    avg_watch = round(sum(watch_vals) / len(watch_vals), 2) if watch_vals else 0.0
    return {
        "posts": len(bucket),
        "views": views,
        "reach": reach,
        "saved": saved,
        "shares": shares,
        "avg_watch_time": avg_watch,
    }


def sync_insights(*, dry_run: bool = False, return_to_idle: bool = True) -> dict[str, Any]:
    """Pull 24h & 7d Meta Graph API insights for recent published Reels into memory/analytics_log.json."""
    paths.ensure_dirs()
    uid = str(settings.get("instagram.ig_user_id", "") or "").strip()
    token = str(settings.get("instagram.access_token", "") or "").strip()
    ver = str(settings.get("instagram.graph_api_version", DEFAULT_GRAPH_VERSION) or DEFAULT_GRAPH_VERSION).strip()
    now_dt = datetime.now(_studio_tz())
    synced_count = 0
    errors: list[str] = []
    multi_res: Optional[dict[str, Any]] = None

    try:
        state_manager.set_agent_status(
            "maya",
            AgentStatus.WORKING,
            "Syncing 24h & 7d Instagram Reels insights",
            25,
        )
        if bool(settings.get("youtube.enabled", False)) or bool(settings.get("tiktok.enabled", False)):
            from core import distribution

            multi_res = distribution.sync_multiplatform_insights(dry_run=dry_run)
            synced_count += int(multi_res.get("synced_count") or 0)
            errors.extend(multi_res.get("errors") or [])

        with locked_json(
            paths.ANALYTICS_FILE,
            {
                "version": 1,
                "updated_at": None,
                "baseline": {"window": 10, "score": None, "post_ids": []},
                "posts": [],
            },
        ) as adoc:
            posts = adoc.setdefault("posts", [])
            if not dry_run and uid and token and posts:
                with httpx.Client(timeout=30.0) as client:
                    for post in posts:
                        post_id = str(post.get("post_id") or "").strip()
                        if not post_id:
                            continue
                        pub_dt = _parse_iso_dt(post.get("published_at"))
                        age_hours = ((now_dt - pub_dt).total_seconds() / 3600.0) if pub_dt else 0.0
                        if age_hours > 24.0 * 14.0 and post.get("insights_7d") is not None:
                            continue

                        url = f"https://graph.facebook.com/{ver}/{post_id}/insights"
                        resp = client.get(
                            url,
                            params={
                                "metric": "views,reach,saved,shares,ig_reels_avg_watch_time",
                                "access_token": token,
                            },
                        )
                        if resp.status_code == 400 and "views" in resp.text.lower():
                            resp = client.get(
                                url,
                                params={
                                    "metric": "plays,reach,saved,shares,ig_reels_avg_watch_time",
                                    "access_token": token,
                                },
                            )
                        if resp.status_code != 200:
                            errors.append(f"{post_id}: HTTP {resp.status_code}")
                            continue

                        parsed = _parse_insights_payload(resp.json())
                        if not parsed:
                            continue
                        post["views"] = parsed.get("views", int(post.get("views") or 0))
                        post["reach"] = parsed.get("reach", int(post.get("reach") or 0))
                        post["saved"] = parsed.get("saved", int(post.get("saved") or 0))
                        post["shares"] = parsed.get("shares", int(post.get("shares") or 0))
                        post["avg_watch_time"] = parsed.get(
                            "avg_watch_time", float(post.get("avg_watch_time") or 0.0)
                        )
                        stamp = now_iso()
                        post["last_synced_at"] = stamp
                        if age_hours <= 36.0 or post.get("insights_24h") is None:
                            post["insights_24h"] = {**parsed, "synced_at": stamp}
                        if age_hours >= 144.0:
                            post["insights_7d"] = {**parsed, "synced_at": stamp}
                        synced_count += 1

                if synced_count > 0:
                    adoc["updated_at"] = now_iso()

            snapshot_posts = list(posts)

        metrics_24h = _aggregate_window_metrics(snapshot_posts, max_age_hours=36.0, now_dt=now_dt)
        metrics_7d = _aggregate_window_metrics(snapshot_posts, max_age_hours=24.0 * 7.0, now_dt=now_dt)

        top_reel: Optional[dict[str, Any]] = None
        if snapshot_posts:
            top_reel = max(
                snapshot_posts,
                key=lambda p: (
                    float(p.get("composite_score") or 0.0),
                    int(p.get("saved") or 0) * 2 + int(p.get("shares") or 0),
                    int(p.get("views") or 0),
                ),
            )

        summary = (
            f"Synced {synced_count} post(s) into analytics_log.json"
            if not dry_run
            else f"Dry-run insights check complete ({len(snapshot_posts)} tracked post(s))"
        )
        state_manager.set_agent_status(
            "maya",
            AgentStatus.DONE,
            summary,
            100,
            output_files=["memory/analytics_log.json"],
        )
        if return_to_idle:
            state_manager.set_agent_status(
                "maya",
                AgentStatus.IDLE,
                "Next post window ready",
                output_files=["memory/analytics_log.json"],
            )

        out_payload = {
            "ok": True,
            "dry_run": dry_run,
            "posts_synced": synced_count,
            "total_posts": len(snapshot_posts),
            "metrics_24h": metrics_24h,
            "metrics_7d": metrics_7d,
            "top_reel": top_reel,
            "errors": errors,
            "summary": summary,
        }
        if multi_res is not None:
            out_payload["multiplatform"] = multi_res
        return out_payload
    except Exception as exc:
        safe_err = _redact_secret(str(exc))
        state_manager.set_agent_status("maya", AgentStatus.ERROR, f"Insights sync failed: {safe_err[:120]}", error=safe_err)
        raise


sync_all_insights = sync_insights


def push_daily_learning_report(
    insights_result: dict[str, Any],
    scan_result: dict[str, Any],
    *,
    dry_run: bool = False,
) -> dict[str, Any]:
    """Format the Daily Social Media & Learning Report, archive locally, and send via Telegram."""
    paths.ensure_dirs()
    analytics_doc = read_json(paths.ANALYTICS_FILE, {"posts": []}) or {"posts": []}
    posts = analytics_doc.get("posts") or []
    top_reel = insights_result.get("top_reel")
    if posts:
        top_reel = max(
            posts,
            key=lambda p: (
                float(p.get("composite_score") or 0.0),
                int(p.get("saved") or 0) * 2 + int(p.get("shares") or 0),
                int(p.get("views") or 0),
            ),
        )

    report_text = telegram_bot.format_daily_learning_report(
        metrics_24h=insights_result.get("metrics_24h"),
        metrics_7d=insights_result.get("metrics_7d"),
        top_reel=top_reel,
        scan_result=scan_result,
    )
    report_path = paths.LOGS_DIR / "daily_sync_latest.txt"
    report_path.write_text(report_text + "\n", encoding="utf-8")

    sent = False
    if not dry_run:
        try:
            sent = bool(
                _run_async(
                    telegram_bot.send_daily_learning_report(
                        metrics_24h=insights_result.get("metrics_24h"),
                        metrics_7d=insights_result.get("metrics_7d"),
                        top_reel=top_reel,
                        scan_result=scan_result,
                    )
                )
            )
        except Exception as exc:
            log.warning("Daily Learning Report Telegram push failed: %s", _redact_secret(str(exc)))

    return {
        "report_text": report_text,
        "report_path": str(report_path),
        "telegram_sent": sent,
    }


def main(argv: Optional[list[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="Agent 5: Maya — QA Gate, IG Reels Publisher & Insights Sync")
    parser.add_argument("project", nargs="?", help="Project slug inside inbox/ workspace/ output/")
    parser.add_argument("--dry-run", action="store_true", help="Run QA + local outputs without uploading or posting")
    parser.add_argument("--immediate", action="store_true", help="Bypass scheduled publish window wait")
    parser.add_argument(
        "--platforms",
        default=None,
        help="Comma-separated target platforms (instagram,youtube_shorts,tiktok)",
    )
    parser.add_argument("--sync-insights", action="store_true", help="Sync 24h & 7d Reels/Shorts/TikTok metrics instead of publishing")
    args = parser.parse_args(argv)

    if args.sync_insights:
        res = sync_insights(dry_run=args.dry_run)
        print(json.dumps(res, indent=2, default=str))
        return 0 if res.get("ok") else 1

    if not args.project:
        parser.error("Provide <project> or --sync-insights")

    if args.platforms:
        from core import distribution

        plats = [p.strip() for p in str(args.platforms).split(",") if p.strip()]
        res = distribution.distribute_project(
            args.project,
            platforms=plats,
            dry_run=args.dry_run,
            immediate=args.immediate,
        )
    else:
        res = publish_project(args.project, dry_run=args.dry_run, immediate=args.immediate)
    print(json.dumps(res, indent=2, default=str))
    return 0 if res.get("ok") else 1


if __name__ == "__main__":
    sys.exit(main())
