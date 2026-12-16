"""Multi-platform distribution & insights sync (Instagram Reels, YouTube Shorts, TikTok).

Handles:
1. Platform metadata adaptation (`adapt_for_youtube_shorts`, `adapt_for_tiktok`).
2. Platform-aware Pre-Flight QA (`validate_platform_spec`).
3. Official YouTube Data API v3 OAuth2 refresh + resumable upload (`publish_youtube_shorts`).
4. Official TikTok Content Posting API v2 init + upload + status poll (`publish_tiktok_video`).
5. Unified multi-platform insights sync into `memory/analytics_log.json` (`sync_multiplatform_insights`).
6. Orchestrated distribution with atomic `output/<project>/distribution_receipt.json` (`distribute_project`).
"""
from __future__ import annotations

import json
import logging
import re
import time as time_mod
from datetime import datetime
from pathlib import Path
from typing import Any, Iterable, Optional

import httpx

from agents import publisher, state_manager
from core import media, paths, settings
from core.jsonstore import locked_json, now_iso, read_json, write_json
from core.schemas import AgentStatus, EdlDocument

log = logging.getLogger("simmer.distribution")

SUPPORTED_PLATFORMS: tuple[str, ...] = ("instagram", "youtube_shorts", "tiktok")
MAX_FILE_SIZE_BYTES = 100 * 1024 * 1024  # 100 MB
MIN_AUDIO_DB = -60.0
YT_MAX_TITLE_CHARS = 100
YT_MAX_DESC_CHARS = 5000
YT_MAX_DURATION_SEC = 180.0
YT_SHORTS_RECOMMENDED_SEC = 60.0
IG_MIN_DURATION_SEC = 8.0
IG_MAX_DURATION_SEC = 89.0
IG_MAX_CAPTION_CHARS = 2200
TIKTOK_MIN_DURATION_SEC = 3.0
TIKTOK_MAX_DURATION_SEC = 600.0
TIKTOK_MAX_CAPTION_CHARS = 2199

OAUTH_TOKEN_URL = "https://oauth2.googleapis.com/token"
YT_UPLOAD_INIT_URL = "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status"
YT_VIDEOS_API_URL = "https://www.googleapis.com/youtube/v3/videos"
TIKTOK_INIT_URL = "https://open.tiktokapis.com/v2/post/publish/video/init/"
TIKTOK_STATUS_URL = "https://open.tiktokapis.com/v2/post/publish/status/fetch/"
TIKTOK_VIDEO_QUERY_URL = "https://open.tiktokapis.com/v2/video/query/"

VALID_YT_PRIVACY = {"public", "unlisted", "private"}
VALID_TIKTOK_PRIVACY = {
    "PUBLIC_TO_EVERYONE",
    "MUTUAL_FOLLOW_FRIENDS",
    "SELF_ONLY",
    "FOLLOWER_OF_CREATOR",
}


def normalize_platform(platform: str) -> str:
    raw = str(platform or "").strip().lower()
    if raw in {"youtube", "yt", "yt_shorts", "youtube_shorts"}:
        return "youtube_shorts"
    if raw in {"ig", "ig_reels", "instagram"}:
        return "instagram"
    if raw in {"tt", "tiktok"}:
        return "tiktok"
    raise ValueError(
        f"Unsupported platform {platform!r}; expected one of {list(SUPPORTED_PLATFORMS)}"
    )


def normalize_platforms(platforms: Optional[Iterable[str]]) -> list[str]:
    if platforms is None:
        selected = ["instagram"]
        if bool(settings.get("youtube.enabled", False)):
            selected.append("youtube_shorts")
        if bool(settings.get("tiktok.enabled", False)):
            selected.append("tiktok")
        return selected

    out: list[str] = []
    seen: set[str] = set()
    for p in platforms:
        norm = normalize_platform(p)
        if norm not in seen:
            seen.add(norm)
            out.append(norm)
    if not out:
        raise ValueError("At least one target platform must be specified.")
    return out


def _as_edl_dict(edl: EdlDocument | dict[str, Any] | None) -> dict[str, Any]:
    if edl is None:
        return {}
    if isinstance(edl, EdlDocument):
        return edl.model_dump()
    if isinstance(edl, dict):
        return edl
    return {}


def _extract_hashtags(text: str) -> list[str]:
    tags: list[str] = []
    seen: set[str] = set()
    for match in re.findall(r"#([A-Za-z0-9_]+)", str(text or "")):
        low = match.lower()
        if low not in seen:
            seen.add(low)
            tags.append(match)
    return tags


def _clamp_with_ellipsis(text: str, max_chars: int) -> str:
    clean = str(text or "").strip()
    if len(clean) <= max_chars:
        return clean
    if max_chars <= 3:
        return clean[:max_chars]
    return clean[: max_chars - 3].rstrip() + "..."


# ------------------------------------------------------------------ Metadata Adaptation
def adapt_for_youtube_shorts(edl: EdlDocument | dict[str, Any] | None, caption: str) -> dict[str, Any]:
    """Adapt EDL + caption into YouTube Shorts snippet metadata (<=100 title with #Shorts, <=5000 desc)."""
    edl_d = _as_edl_dict(edl)
    brief = edl_d.get("caption_brief") if isinstance(edl_d.get("caption_brief"), dict) else {}
    hook_text = str(edl_d.get("hook_text") or "").strip()
    dish_title = str(brief.get("dish_title") or "").strip()
    cap_clean = str(caption or "").strip()
    first_line = cap_clean.splitlines()[0].strip() if cap_clean else ""

    base_title = hook_text or dish_title or first_line or "Quick Home Recipe"
    base_title = re.sub(r"\s+", " ", base_title).strip()
    if "#shorts" in base_title.lower():
        title = _clamp_with_ellipsis(base_title, YT_MAX_TITLE_CHARS)
        if "#shorts" not in title.lower():
            suffix = " #Shorts"
            title = base_title[: YT_MAX_TITLE_CHARS - len(suffix)].rstrip() + suffix
    else:
        suffix = " #Shorts"
        if len(base_title) + len(suffix) <= YT_MAX_TITLE_CHARS:
            title = f"{base_title}{suffix}"
        else:
            max_base = YT_MAX_TITLE_CHARS - len(suffix)
            trimmed = base_title[:max_base].rstrip(" -|,.:;")
            title = f"{trimmed}{suffix}"

    desc = cap_clean or base_title
    if "#shorts" not in desc.lower() and len(desc) + len("\n\n#Shorts") <= YT_MAX_DESC_CHARS:
        desc = f"{desc}\n\n#Shorts"
    desc = _clamp_with_ellipsis(desc, YT_MAX_DESC_CHARS)

    tags: list[str] = []
    seen_tags: set[str] = set()
    for t in ["Shorts", * _extract_hashtags(cap_clean), "cooking", "easyrecipes", "homecooking"]:
        clean_t = re.sub(r"[^A-Za-z0-9_ ]", "", str(t)).strip()
        if not clean_t:
            continue
        low = clean_t.lower()
        if low in seen_tags:
            continue
        seen_tags.add(low)
        tags.append(clean_t)
        if len(tags) >= 15:
            break

    privacy = str(settings.get("youtube.privacy_status", "public") or "public").strip().lower()
    if privacy not in VALID_YT_PRIVACY:
        privacy = "public"
    category_id = str(settings.get("youtube.category_id", "26") or "26").strip() or "26"

    return {
        "title": title,
        "description": desc,
        "tags": tags,
        "privacy_status": privacy,
        "category_id": category_id,
    }


def adapt_for_tiktok(edl: EdlDocument | dict[str, Any] | None, caption: str) -> dict[str, Any]:
    """Adapt EDL + caption into TikTok Content Posting API v2 post_info metadata (<=2199 chars)."""
    edl_d = _as_edl_dict(edl)
    brief = edl_d.get("caption_brief") if isinstance(edl_d.get("caption_brief"), dict) else {}
    dish_title = str(brief.get("dish_title") or "").strip()
    hook_text = str(edl_d.get("hook_text") or "").strip()

    raw_cap = str(caption or "").strip() or hook_text or dish_title or "Home cooking recipe"
    adapted_cap = _clamp_with_ellipsis(raw_cap, TIKTOK_MAX_CAPTION_CHARS)

    privacy_level = str(settings.get("tiktok.privacy_level", "PUBLIC_TO_EVERYONE") or "PUBLIC_TO_EVERYONE").strip().upper()
    if privacy_level not in VALID_TIKTOK_PRIVACY:
        privacy_level = "PUBLIC_TO_EVERYONE"

    return {
        "title": adapted_cap,
        "caption": adapted_cap,
        "privacy_level": privacy_level,
        "disable_duet": bool(settings.get("tiktok.disable_duet", False)),
        "disable_stitch": bool(settings.get("tiktok.disable_stitch", False)),
        "disable_comment": bool(settings.get("tiktok.disable_comment", False)),
    }


# ------------------------------------------------------------------ Platform Spec QA
def validate_platform_spec(platform: str, probe: dict[str, Any], caption: str) -> dict[str, Any]:
    """Validate resolution (1080x1920), duration, <100MB size, non-silent audio, and caption bounds."""
    norm = normalize_platform(platform)
    failures: list[str] = []
    warnings: list[str] = []

    p = probe or {}
    w = int(p.get("width") or 0)
    h = int(p.get("height") or 0)
    dur = float(p.get("duration_sec") or 0.0)
    size_b = int(p.get("file_size_bytes") or 0)
    has_audio = bool(p.get("has_audio"))
    mean_db = p.get("mean_audio_db")

    if (w, h) != (1080, 1920):
        failures.append(f"[{norm}] Resolution must be 1080x1920 vertical, got {w}x{h}")

    if size_b <= 0 or size_b >= MAX_FILE_SIZE_BYTES:
        mb = size_b / (1024 * 1024)
        failures.append(f"[{norm}] File size must be >0 and <100MB, got {mb:.2f}MB")

    if not has_audio:
        failures.append(f"[{norm}] Video has no audio track (non-silent audio required)")
    elif mean_db is None or float(mean_db) <= MIN_AUDIO_DB:
        failures.append(
            f"[{norm}] Silent audio track detected (mean_volume={mean_db} dB, must be > {MIN_AUDIO_DB} dB)"
        )

    cap_str = str(caption or "")
    if not cap_str.strip():
        failures.append(f"[{norm}] Caption/description cannot be empty")

    if norm == "instagram":
        if dur < IG_MIN_DURATION_SEC or dur > IG_MAX_DURATION_SEC:
            failures.append(
                f"[instagram] Duration must be between {IG_MIN_DURATION_SEC:.0f}s and {IG_MAX_DURATION_SEC:.0f}s, got {dur:.2f}s"
            )
        if len(cap_str) >= IG_MAX_CAPTION_CHARS:
            failures.append(
                f"[instagram] Caption length {len(cap_str)} reaches/exceeds Instagram limit (< {IG_MAX_CAPTION_CHARS} chars)"
            )
    elif norm == "youtube_shorts":
        if dur <= 0.0 or dur > YT_MAX_DURATION_SEC:
            failures.append(
                f"[youtube_shorts] Duration must be >0s and <= {YT_MAX_DURATION_SEC:.0f}s, got {dur:.2f}s"
            )
        elif dur > YT_SHORTS_RECOMMENDED_SEC:
            warnings.append(
                f"[youtube_shorts] Duration {dur:.2f}s exceeds 60s (within 180s YT Shorts max); <=60s is recommended for maximum Shorts shelf reach."
            )
        if len(cap_str) > YT_MAX_DESC_CHARS:
            failures.append(
                f"[youtube_shorts] Description length {len(cap_str)} exceeds {YT_MAX_DESC_CHARS} chars"
            )
    elif norm == "tiktok":
        if dur < TIKTOK_MIN_DURATION_SEC or dur > TIKTOK_MAX_DURATION_SEC:
            failures.append(
                f"[tiktok] Duration must be between {TIKTOK_MIN_DURATION_SEC:.0f}s and {TIKTOK_MAX_DURATION_SEC:.0f}s, got {dur:.2f}s"
            )
        elif dur > YT_SHORTS_RECOMMENDED_SEC:
            warnings.append(
                f"[tiktok] Duration {dur:.2f}s exceeds 60s; short 15-45s clips usually retain higher completion."
            )
        if len(cap_str) > TIKTOK_MAX_CAPTION_CHARS:
            failures.append(
                f"[tiktok] Caption length {len(cap_str)} exceeds {TIKTOK_MAX_CAPTION_CHARS} chars"
            )

    return {
        "platform": norm,
        "passed": len(failures) == 0,
        "failures": failures,
        "warnings": warnings,
        "caption_len": len(cap_str),
        "probe": p,
    }


# ------------------------------------------------------------------ Helpers for Project Artifacts
def _load_project_context(
    project: str,
    *,
    video_path: Optional[Path] = None,
    edl: Optional[EdlDocument | dict[str, Any]] = None,
    caption: Optional[str] = None,
    dry_run: bool = False,
) -> tuple[str, Path, dict[str, Any], str]:
    safe_project = paths.sanitize_project_name(project)
    ws_dir = paths.project_workspace(safe_project)
    out_dir = paths.project_output(safe_project)

    edl_dict = _as_edl_dict(edl)
    if not edl_dict:
        edl_path = ws_dir / "edl.json"
        if not edl_path.is_file():
            raise FileNotFoundError(
                f"Missing EDL for project '{safe_project}' (workspace/{safe_project}/edl.json)."
            )
        edl_dict = read_json(edl_path, {}) or {}

    vid = Path(video_path) if video_path is not None else (out_dir / "final_reel.mp4")

    cap_str = str(caption or "").strip()
    if not cap_str:
        cap_file = out_dir / "caption.txt"
        if cap_file.is_file():
            cap_str = cap_file.read_text(encoding="utf-8").strip()
        elif edl_dict:
            edl_obj = EdlDocument.model_validate(edl_dict)
            cap_str, _ = publisher.generate_caption(edl_obj, dry_run=dry_run)
            out_dir.mkdir(parents=True, exist_ok=True)
            cap_file.write_text(cap_str + "\n", encoding="utf-8")

    return safe_project, vid, edl_dict, cap_str


def _exchange_youtube_access_token(
    client: httpx.Client,
    *,
    client_id: str,
    client_secret: str,
    refresh_token: str,
) -> str:
    resp = client.post(
        OAUTH_TOKEN_URL,
        data={
            "client_id": client_id,
            "client_secret": client_secret,
            "refresh_token": refresh_token,
            "grant_type": "refresh_token",
        },
    )
    if resp.status_code != 200:
        raise RuntimeError(
            f"YouTube OAuth2 token refresh failed ({resp.status_code}): {settings.redact_secret(resp.text)}"
        )
    data = resp.json() if hasattr(resp, "json") else {}
    access_token = str((data or {}).get("access_token") or "").strip()
    if not access_token:
        raise RuntimeError("YouTube OAuth2 response missing access_token")
    return access_token


# ------------------------------------------------------------------ YouTube Data API v3
def publish_youtube_shorts(
    project: str,
    *,
    video_path: Optional[Path] = None,
    edl: Optional[EdlDocument | dict[str, Any]] = None,
    caption: Optional[str] = None,
    dry_run: bool = False,
    client_id: Optional[str] = None,
    client_secret: Optional[str] = None,
    refresh_token: Optional[str] = None,
    privacy_status: Optional[str] = None,
    category_id: Optional[str] = None,
) -> dict[str, Any]:
    """Publish `final_reel.mp4` to YouTube Shorts via OAuth2 refresh_token + resumable upload."""
    safe_project, vid, edl_dict, cap_str = _load_project_context(
        project, video_path=video_path, edl=edl, caption=caption, dry_run=dry_run
    )
    adapted = adapt_for_youtube_shorts(edl_dict, cap_str)
    if privacy_status:
        priv = str(privacy_status).strip().lower()
        if priv not in VALID_YT_PRIVACY:
            raise ValueError(f"Unsupported YouTube privacy_status: {privacy_status!r}")
        adapted["privacy_status"] = priv
    if category_id:
        adapted["category_id"] = str(category_id).strip()

    probe = media.probe_video(vid) if vid.is_file() else {}
    qa = validate_platform_spec("youtube_shorts", probe, adapted["description"])
    if not vid.is_file():
        qa["passed"] = False
        if not any("Missing" in f for f in qa["failures"]):
            qa["failures"].insert(0, f"[youtube_shorts] Missing final reel video: {vid}")

    if not qa["passed"]:
        return {
            "ok": False,
            "platform": "youtube_shorts",
            "mode": "qa_failed",
            "dry_run": dry_run,
            "project": safe_project,
            "qa": qa,
            "failures": qa["failures"],
            "metadata": adapted,
        }

    if dry_run:
        return {
            "ok": True,
            "platform": "youtube_shorts",
            "mode": "dry_run",
            "dry_run": True,
            "project": safe_project,
            "metadata": adapted,
            "qa": qa,
            "video_path": str(vid),
            "video_id": None,
            "url": "",
        }

    cid = str(client_id if client_id is not None else settings.get("youtube.client_id", "") or "").strip()
    csec = str(client_secret if client_secret is not None else settings.get("youtube.client_secret", "") or "").strip()
    rtok = str(refresh_token if refresh_token is not None else settings.get("youtube.refresh_token", "") or "").strip()
    if not cid or not csec or not rtok:
        raise RuntimeError(
            "YouTube Data API v3 credentials missing (youtube.client_id / youtube.client_secret / youtube.refresh_token)."
        )

    video_bytes = vid.read_bytes()
    file_size = len(video_bytes)

    with httpx.Client(timeout=120.0) as client:
        access_token = _exchange_youtube_access_token(
            client, client_id=cid, client_secret=csec, refresh_token=rtok
        )

        init_resp = client.post(
            YT_UPLOAD_INIT_URL,
            headers={
                "Authorization": f"Bearer {access_token}",
                "Content-Type": "application/json; charset=UTF-8",
                "X-Upload-Content-Length": str(file_size),
                "X-Upload-Content-Type": "video/mp4",
            },
            json={
                "snippet": {
                    "title": adapted["title"],
                    "description": adapted["description"],
                    "tags": adapted["tags"],
                    "categoryId": adapted["category_id"],
                },
                "status": {
                    "privacyStatus": adapted["privacy_status"],
                    "selfDeclaredMadeForKids": False,
                },
            },
        )
        if init_resp.status_code not in (200, 201):
            raise RuntimeError(
                f"YouTube resumable upload init failed ({init_resp.status_code}): {settings.redact_secret(init_resp.text)}"
            )

        upload_url = ""
        for hdr_key in ("Location", "location"):
            if hdr_key in init_resp.headers:
                upload_url = str(init_resp.headers[hdr_key]).strip()
                break
        if not upload_url:
            raise RuntimeError("YouTube resumable upload response missing Location header")

        up_resp = client.put(
            upload_url,
            headers={
                "Authorization": f"Bearer {access_token}",
                "Content-Type": "video/mp4",
                "Content-Length": str(file_size),
            },
            content=video_bytes,
        )
        if up_resp.status_code not in (200, 201):
            raise RuntimeError(
                f"YouTube video upload failed ({up_resp.status_code}): {settings.redact_secret(up_resp.text)}"
            )
        up_data = up_resp.json() if hasattr(up_resp, "json") else {}
        video_id = str((up_data or {}).get("id") or "").strip()
        if not video_id:
            raise RuntimeError(
                f"YouTube video upload response missing id: {settings.redact_secret(up_resp.text)}"
            )

    return {
        "ok": True,
        "platform": "youtube_shorts",
        "mode": "published",
        "dry_run": False,
        "project": safe_project,
        "video_id": video_id,
        "post_id": video_id,
        "url": f"https://www.youtube.com/shorts/{video_id}",
        "metadata": adapted,
        "qa": qa,
        "published_at": now_iso(),
    }


# ------------------------------------------------------------------ TikTok Content Posting API v2
def publish_tiktok_video(
    project: str,
    *,
    video_path: Optional[Path] = None,
    edl: Optional[EdlDocument | dict[str, Any]] = None,
    caption: Optional[str] = None,
    dry_run: bool = False,
    access_token: Optional[str] = None,
    open_id: Optional[str] = None,
    poll_interval_sec: float = 2.0,
    poll_timeout_sec: float = 120.0,
) -> dict[str, Any]:
    """Publish `final_reel.mp4` via TikTok Content Posting API v2 init -> PUT -> status fetch."""
    safe_project, vid, edl_dict, cap_str = _load_project_context(
        project, video_path=video_path, edl=edl, caption=caption, dry_run=dry_run
    )
    adapted = adapt_for_tiktok(edl_dict, cap_str)

    probe = media.probe_video(vid) if vid.is_file() else {}
    qa = validate_platform_spec("tiktok", probe, adapted["title"])
    if not vid.is_file():
        qa["passed"] = False
        if not any("Missing" in f for f in qa["failures"]):
            qa["failures"].insert(0, f"[tiktok] Missing final reel video: {vid}")

    if not qa["passed"]:
        return {
            "ok": False,
            "platform": "tiktok",
            "mode": "qa_failed",
            "dry_run": dry_run,
            "project": safe_project,
            "qa": qa,
            "failures": qa["failures"],
            "metadata": adapted,
        }

    if dry_run:
        return {
            "ok": True,
            "platform": "tiktok",
            "mode": "dry_run",
            "dry_run": True,
            "project": safe_project,
            "metadata": adapted,
            "qa": qa,
            "video_path": str(vid),
            "publish_id": None,
            "post_id": None,
            "url": "",
        }

    token = str(access_token if access_token is not None else settings.get("tiktok.access_token", "") or "").strip()
    if not token:
        raise RuntimeError("TikTok Content Posting API v2 credentials missing (tiktok.access_token).")
    _ = str(open_id if open_id is not None else settings.get("tiktok.open_id", "") or "").strip()

    video_bytes = vid.read_bytes()
    file_size = len(video_bytes)
    auth_headers = {
        "Authorization": f"Bearer {token}",
        "Content-Type": "application/json; charset=UTF-8",
    }

    with httpx.Client(timeout=120.0) as client:
        init_resp = client.post(
            TIKTOK_INIT_URL,
            headers=auth_headers,
            json={
                "post_info": {
                    "title": adapted["title"],
                    "privacy_level": adapted["privacy_level"],
                    "disable_duet": adapted["disable_duet"],
                    "disable_stitch": adapted["disable_stitch"],
                    "disable_comment": adapted["disable_comment"],
                },
                "source_info": {
                    "source": "FILE_UPLOAD",
                    "video_size": file_size,
                    "chunk_size": file_size,
                    "total_chunk_count": 1,
                },
            },
        )
        if init_resp.status_code not in (200, 201):
            raise RuntimeError(
                f"TikTok video init failed ({init_resp.status_code}): {settings.redact_secret(init_resp.text)}"
            )
        init_payload = init_resp.json() if hasattr(init_resp, "json") else {}
        err_obj = (init_payload or {}).get("error") or {}
        err_code = str(err_obj.get("code") or "ok").strip().lower()
        if err_code not in {"", "ok"}:
            raise RuntimeError(
                f"TikTok video init error ({err_code}): {settings.redact_secret(str(err_obj.get('message') or init_resp.text))}"
            )

        data_obj = (init_payload or {}).get("data") or {}
        publish_id = str(data_obj.get("publish_id") or "").strip()
        upload_url = str(data_obj.get("upload_url") or "").strip()
        if not publish_id or not upload_url:
            raise RuntimeError(
                f"TikTok init response missing publish_id or upload_url: {settings.redact_secret(init_resp.text)}"
            )

        put_resp = client.put(
            upload_url,
            headers={
                "Content-Type": "video/mp4",
                "Content-Range": f"bytes 0-{max(0, file_size - 1)}/{file_size}",
                "Content-Length": str(file_size),
            },
            content=video_bytes,
        )
        if put_resp.status_code not in (200, 201, 204, 206):
            raise RuntimeError(
                f"TikTok video chunk upload failed ({put_resp.status_code}): {settings.redact_secret(put_resp.text)}"
            )

        deadline = time_mod.monotonic() + max(0.1, float(poll_timeout_sec))
        final_status = ""
        public_post_ids: list[str] = []
        while True:
            st_resp = client.post(
                TIKTOK_STATUS_URL,
                headers=auth_headers,
                json={"publish_id": publish_id},
            )
            if st_resp.status_code != 200:
                raise RuntimeError(
                    f"TikTok status fetch failed ({st_resp.status_code}): {settings.redact_secret(st_resp.text)}"
                )
            st_payload = st_resp.json() if hasattr(st_resp, "json") else {}
            st_data = (st_payload or {}).get("data") or {}
            final_status = str(st_data.get("status") or "").strip().upper()
            raw_ids = (
                st_data.get("publicaly_available_post_id")
                or st_data.get("publicly_available_post_id")
                or []
            )
            if isinstance(raw_ids, list):
                public_post_ids = [str(x).strip() for x in raw_ids if str(x).strip()]
            elif raw_ids:
                public_post_ids = [str(raw_ids).strip()]

            if final_status in {"PUBLISH_COMPLETE", "SEND_TO_USER_INBOX"}:
                break
            if final_status == "FAILED":
                reason = st_data.get("fail_reason") or st_payload
                raise RuntimeError(f"TikTok video publish failed: {settings.redact_secret(str(reason))}")
            if time_mod.monotonic() >= deadline:
                raise TimeoutError(
                    f"Timed out waiting for TikTok publish {publish_id} (last status={final_status or 'UNKNOWN'})"
                )
            if poll_interval_sec > 0:
                time_mod.sleep(min(float(poll_interval_sec), max(0.0, deadline - time_mod.monotonic())))

    post_id = public_post_ids[0] if public_post_ids else publish_id
    return {
        "ok": True,
        "platform": "tiktok",
        "mode": "published",
        "dry_run": False,
        "project": safe_project,
        "publish_id": publish_id,
        "post_id": post_id,
        "status": final_status,
        "url": f"https://www.tiktok.com/@/video/{post_id}" if public_post_ids else "",
        "metadata": adapted,
        "qa": qa,
        "published_at": now_iso(),
    }


# ------------------------------------------------------------------ Unified Insights Sync
def _collect_receipt_posts() -> list[dict[str, Any]]:
    """Collect published YouTube Shorts & TikTok post records from output/*/distribution_receipt.json."""
    found: list[dict[str, Any]] = []
    if not paths.OUTPUT_DIR.is_dir():
        return found
    for entry in paths.OUTPUT_DIR.iterdir():
        if not entry.is_dir() or entry.name.startswith(".") or entry.name.startswith("_"):
            continue
        receipt = read_json(entry / "distribution_receipt.json", {})
        if not isinstance(receipt, dict):
            continue
        results = receipt.get("results")
        if not isinstance(results, dict):
            continue
        for plat in ("youtube_shorts", "tiktok"):
            sub = results.get(plat)
            if not isinstance(sub, dict) or sub.get("mode") != "published":
                continue
            pid = str(sub.get("video_id") or sub.get("post_id") or "").strip()
            if not pid:
                continue
            found.append(
                {
                    "platform": plat,
                    "post_id": pid,
                    "project": receipt.get("project") or entry.name,
                    "title": (sub.get("metadata") or {}).get("title") or entry.name,
                    "url": sub.get("url") or "",
                    "published_at": sub.get("published_at") or receipt.get("updated_at") or now_iso(),
                }
            )
    return found


def sync_multiplatform_insights(dry_run: bool = False) -> dict[str, Any]:
    """Query YouTube Data API v3 & TikTok video/query and merge into memory/analytics_log.json."""
    paths.ensure_dirs()
    yt_cid = str(settings.get("youtube.client_id", "") or "").strip()
    yt_csec = str(settings.get("youtube.client_secret", "") or "").strip()
    yt_rtok = str(settings.get("youtube.refresh_token", "") or "").strip()
    yt_configured = bool(yt_cid and yt_csec and yt_rtok)

    tt_token = str(settings.get("tiktok.access_token", "") or "").strip()
    tt_configured = bool(tt_token)

    analytics_default = {
        "version": 1,
        "updated_at": None,
        "baseline": {"window": 10, "score": None, "post_ids": []},
        "posts": [],
    }
    receipt_stubs = _collect_receipt_posts()

    if dry_run:
        doc = read_json(paths.ANALYTICS_FILE, analytics_default) or analytics_default
        posts = doc.get("posts") or []
        yt_count = sum(1 for p in posts if p.get("platform") == "youtube_shorts")
        tt_count = sum(1 for p in posts if p.get("platform") == "tiktok")
        return {
            "ok": True,
            "dry_run": True,
            "youtube_configured": yt_configured,
            "tiktok_configured": tt_configured,
            "youtube_tracked": yt_count,
            "tiktok_tracked": tt_count,
            "youtube_synced": 0,
            "tiktok_synced": 0,
            "synced_count": 0,
            "errors": [],
        }

    # Gather known IDs from analytics_log.json + distribution receipts without holding lock over HTTP.
    snap = read_json(paths.ANALYTICS_FILE, analytics_default) or analytics_default
    snap_posts = list(snap.get("posts") or [])

    yt_ids: list[str] = []
    tt_ids: list[str] = []
    seen_yt: set[str] = set()
    seen_tt: set[str] = set()
    for p in [*snap_posts, *receipt_stubs]:
        plat = str(p.get("platform") or "").strip().lower()
        pid = str(p.get("post_id") or p.get("video_id") or "").strip()
        if not pid:
            continue
        if plat == "youtube_shorts" and pid not in seen_yt:
            seen_yt.add(pid)
            yt_ids.append(pid)
        elif plat == "tiktok" and pid not in seen_tt:
            seen_tt.add(pid)
            tt_ids.append(pid)

    updates: dict[tuple[str, str], dict[str, Any]] = {}
    errors: list[str] = []
    yt_synced = 0
    tt_synced = 0

    with httpx.Client(timeout=30.0) as client:
        if yt_configured and yt_ids:
            try:
                access_token = _exchange_youtube_access_token(
                    client, client_id=yt_cid, client_secret=yt_csec, refresh_token=yt_rtok
                )
                resp = client.get(
                    YT_VIDEOS_API_URL,
                    params={"part": "statistics", "id": ",".join(yt_ids[:50])},
                    headers={"Authorization": f"Bearer {access_token}"},
                )
                if resp.status_code != 200:
                    errors.append(
                        f"youtube_shorts: HTTP {resp.status_code}: {settings.redact_secret(resp.text)}"
                    )
                else:
                    payload = resp.json() if hasattr(resp, "json") else {}
                    for item in (payload or {}).get("items") or []:
                        vid = str(item.get("id") or "").strip()
                        stats = item.get("statistics") or {}
                        if not vid:
                            continue
                        views = int(stats.get("viewCount") or 0)
                        likes = int(stats.get("likeCount") or 0)
                        shares = int(stats.get("shareCount") or 0)
                        comments = int(stats.get("commentCount") or 0)
                        updates[("youtube_shorts", vid)] = {
                            "platform": "youtube_shorts",
                            "post_id": vid,
                            "views": views,
                            "likes": likes,
                            "saved": likes,
                            "shares": shares,
                            "comments": comments,
                        }
                        yt_synced += 1
            except Exception as exc:
                errors.append(f"youtube_shorts: {settings.redact_secret(str(exc))}")

        if tt_configured and tt_ids:
            try:
                resp = client.post(
                    TIKTOK_VIDEO_QUERY_URL,
                    params={"fields": "id,like_count,comment_count,share_count,view_count"},
                    headers={
                        "Authorization": f"Bearer {tt_token}",
                        "Content-Type": "application/json; charset=UTF-8",
                    },
                    json={"filters": {"video_ids": tt_ids[:20]}},
                )
                if resp.status_code != 200:
                    errors.append(
                        f"tiktok: HTTP {resp.status_code}: {settings.redact_secret(resp.text)}"
                    )
                else:
                    payload = resp.json() if hasattr(resp, "json") else {}
                    videos = ((payload or {}).get("data") or {}).get("videos") or []
                    for item in videos:
                        vid = str(item.get("id") or "").strip()
                        if not vid:
                            continue
                        views = int(item.get("view_count") or 0)
                        likes = int(item.get("like_count") or 0)
                        shares = int(item.get("share_count") or 0)
                        comments = int(item.get("comment_count") or 0)
                        updates[("tiktok", vid)] = {
                            "platform": "tiktok",
                            "post_id": vid,
                            "views": views,
                            "likes": likes,
                            "saved": likes,
                            "shares": shares,
                            "comments": comments,
                        }
                        tt_synced += 1
            except Exception as exc:
                errors.append(f"tiktok: {settings.redact_secret(str(exc))}")

    if updates:
        stamp = now_iso()
        stub_map = {(s["platform"], s["post_id"]): s for s in receipt_stubs}
        with locked_json(paths.ANALYTICS_FILE, analytics_default) as adoc:
            posts = adoc.setdefault("posts", [])
            by_key: dict[tuple[str, str], dict[str, Any]] = {}
            for p in posts:
                plat = str(p.get("platform") or "instagram").strip().lower()
                pid = str(p.get("post_id") or "").strip()
                if pid:
                    by_key[(plat, pid)] = p

            for key, metric in updates.items():
                target = by_key.get(key)
                if target is None:
                    stub = stub_map.get(key, {})
                    target = {
                        "post_id": metric["post_id"],
                        "platform": metric["platform"],
                        "permalink": stub.get("url") or "",
                        "project": stub.get("project") or "",
                        "title": stub.get("title") or metric["post_id"],
                        "published_at": stub.get("published_at") or stamp,
                        "views": 0,
                        "reach": 0,
                        "likes": 0,
                        "saved": 0,
                        "shares": 0,
                        "avg_watch_time": 0.0,
                        "retrospected": False,
                    }
                    posts.append(target)
                    by_key[key] = target

                target["platform"] = metric["platform"]
                target["views"] = metric["views"]
                target["likes"] = metric["likes"]
                target["saved"] = metric["saved"]
                target["shares"] = metric["shares"]
                target["comments"] = metric["comments"]
                target["last_synced_at"] = stamp
            adoc["updated_at"] = stamp

    return {
        "ok": True,
        "dry_run": False,
        "youtube_configured": yt_configured,
        "tiktok_configured": tt_configured,
        "youtube_synced": yt_synced,
        "tiktok_synced": tt_synced,
        "synced_count": yt_synced + tt_synced,
        "errors": errors,
    }


def _record_social_post_stub(
    *,
    platform: str,
    project: str,
    edl_dict: dict[str, Any],
    result: dict[str, Any],
) -> None:
    post_id = str(result.get("video_id") or result.get("post_id") or "").strip()
    if not post_id:
        return
    brief = edl_dict.get("caption_brief") if isinstance(edl_dict.get("caption_brief"), dict) else {}
    stamp = str(result.get("published_at") or now_iso())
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
        exists = any(
            str(p.get("platform") or "").lower() == platform and str(p.get("post_id") or "") == post_id
            for p in posts
        )
        if not exists:
            posts.append(
                {
                    "post_id": post_id,
                    "platform": platform,
                    "permalink": str(result.get("url") or ""),
                    "project": project,
                    "title": str(brief.get("dish_title") or (result.get("metadata") or {}).get("title") or project),
                    "template_id": edl_dict.get("template_used") or "",
                    "idea_id": edl_dict.get("idea_id_used"),
                    "source_type": edl_dict.get("source_type") or "hybrid",
                    "hook_type": edl_dict.get("hook_type") or "",
                    "duration_sec": float((result.get("qa") or {}).get("probe", {}).get("duration_sec") or edl_dict.get("target_duration_sec") or 0.0),
                    "published_at": stamp,
                    "views": 0,
                    "reach": 0,
                    "likes": 0,
                    "saved": 0,
                    "shares": 0,
                    "avg_watch_time": 0.0,
                    "last_synced_at": None,
                    "retrospected": False,
                }
            )
            adoc["updated_at"] = stamp


# ------------------------------------------------------------------ Unified Orchestrator Entry
def distribute_project(
    project: str,
    platforms: Optional[Iterable[str]] = None,
    *,
    dry_run: bool = False,
    immediate: bool = False,
    now: Optional[datetime] = None,
) -> dict[str, Any]:
    """Run Pre-Flight QA + selected platform publishers and write `distribution_receipt.json` atomically."""
    paths.ensure_dirs()
    safe_proj = paths.sanitize_project_name(project)
    selected = normalize_platforms(platforms)

    ws_dir = paths.project_workspace(safe_proj)
    out_dir = paths.project_output(safe_proj)
    edl_path = ws_dir / "edl.json"
    if not edl_path.is_file():
        raise FileNotFoundError(
            f"Missing EDL for project '{safe_proj}' (workspace/{safe_proj}/edl.json)."
        )
    edl_dict = read_json(edl_path, {}) or {}
    receipt_path = out_dir / "distribution_receipt.json"

    results: dict[str, Any] = {}
    all_ok = True

    if "instagram" in selected:
        ig_res = publisher.publish_project(
            safe_proj,
            dry_run=dry_run,
            immediate=immediate,
            now=now,
        )
        results["instagram"] = ig_res
        if not ig_res.get("ok"):
            all_ok = False

    # Load caption generated by publisher or ensure one exists before YT/TikTok steps.
    cap_file = out_dir / "caption.txt"
    caption_str = cap_file.read_text(encoding="utf-8").strip() if cap_file.is_file() else ""
    if not caption_str and all_ok:
        edl_obj = EdlDocument.model_validate(edl_dict)
        caption_str, _ = publisher.generate_caption(edl_obj, dry_run=dry_run)
        cap_file.write_text(caption_str + "\n", encoding="utf-8")

    if "youtube_shorts" in selected:
        if not all_ok and "instagram" in results and results["instagram"].get("qa_passed") is False:
            results["youtube_shorts"] = {
                "ok": False,
                "platform": "youtube_shorts",
                "mode": "aborted_qa",
                "dry_run": dry_run,
                "failures": results["instagram"].get("failures") or ["Pre-Flight QA failed"],
            }
        else:
            state_manager.set_agent_status(
                "maya",
                AgentStatus.WORKING,
                f"Distributing {safe_proj} to YouTube Shorts",
                70,
                project=safe_proj,
            )
            yt_res = publish_youtube_shorts(
                safe_proj,
                edl=edl_dict,
                caption=caption_str,
                dry_run=dry_run,
            )
            results["youtube_shorts"] = yt_res
            if not yt_res.get("ok"):
                all_ok = False
            elif not dry_run and yt_res.get("mode") == "published":
                _record_social_post_stub(
                    platform="youtube_shorts", project=safe_proj, edl_dict=edl_dict, result=yt_res
                )

    if "tiktok" in selected:
        if not all_ok and "instagram" in results and results["instagram"].get("qa_passed") is False:
            results["tiktok"] = {
                "ok": False,
                "platform": "tiktok",
                "mode": "aborted_qa",
                "dry_run": dry_run,
                "failures": results["instagram"].get("failures") or ["Pre-Flight QA failed"],
            }
        else:
            state_manager.set_agent_status(
                "maya",
                AgentStatus.WORKING,
                f"Distributing {safe_proj} to TikTok",
                85,
                project=safe_proj,
            )
            tt_res = publish_tiktok_video(
                safe_proj,
                edl=edl_dict,
                caption=caption_str,
                dry_run=dry_run,
            )
            results["tiktok"] = tt_res
            if not tt_res.get("ok"):
                all_ok = False
            elif not dry_run and tt_res.get("mode") == "published":
                _record_social_post_stub(
                    platform="tiktok", project=safe_proj, edl_dict=edl_dict, result=tt_res
                )

    receipt_doc = {
        "project": safe_proj,
        "dry_run": dry_run,
        "immediate": immediate,
        "platforms": selected,
        "ok": all_ok,
        "results": results,
        "updated_at": now_iso(),
    }
    write_json(receipt_path, receipt_doc)

    rel_receipt = f"output/{safe_proj}/distribution_receipt.json"
    if all_ok:
        state_manager.set_agent_status(
            "maya",
            AgentStatus.DONE,
            f"Distributed {safe_proj} ({', '.join(selected)})" + (" [dry-run]" if dry_run else ""),
            100,
            project=safe_proj,
            output_files=[rel_receipt],
        )
        state_manager.set_agent_status(
            "maya",
            AgentStatus.IDLE,
            f"Distribution ready: {safe_proj}",
            project=safe_proj,
            output_files=[rel_receipt],
        )
        if not dry_run:
            published_extra = [
                p for p in ("youtube_shorts", "tiktok") if (results.get(p) or {}).get("mode") == "published"
            ]
            if published_extra:
                from core import n8n_bridge

                n8n_bridge.emit_event(
                    "reel_published",
                    {
                        "project": safe_proj,
                        "platform": ",".join(published_extra),
                        "platforms": selected,
                        "urls": {
                            p: (results[p].get("url") or results[p].get("permalink") or "")
                            for p in published_extra
                        },
                        "receipt_path": rel_receipt,
                    },
                )
    else:
        failed_plats = [k for k, v in results.items() if not (v or {}).get("ok")]
        state_manager.set_agent_status(
            "maya",
            AgentStatus.ERROR,
            f"Distribution failed for {safe_proj} ({', '.join(failed_plats)})",
            project=safe_proj,
            output_files=[rel_receipt],
            error=f"Failed platforms: {', '.join(failed_plats)}",
        )

    return {
        "ok": all_ok,
        "project": safe_proj,
        "dry_run": dry_run,
        "results": results,
        "receipt_path": str(receipt_path),
    }
