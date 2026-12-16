"""Backend aggregation for Phase 6A: Reel Review Hub, Hook/Playbook Analytics & System Doctor."""
from __future__ import annotations

import importlib.util
import os
import shutil
import sys
import tempfile
from pathlib import Path
from typing import Any

import httpx
from pydantic import ValidationError

from core import intake, media, n8n_bridge, paths, settings, skill_loader
from core.jsonstore import atomic_replace, locked_json, now_iso, read_json, write_json
from core.schemas import EdlDocument

ALLOWED_OUTPUT_MEDIA: dict[str, str] = {
    "final_reel.mp4": "video/mp4",
    "cover.jpg": "image/jpeg",
    "cover_a.jpg": "image/jpeg",
    "cover_b.jpg": "image/jpeg",
}


def resolve_output_media(project: str, filename: str) -> tuple[Path, str]:
    """Resolve `output/<project>/<filename>` strictly for allowlisted media types."""
    safe_project = paths.sanitize_project_name(project)
    fname = str(filename or "").strip()
    if fname not in ALLOWED_OUTPUT_MEDIA:
        raise ValueError(f"Disallowed output media file: {filename!r}")

    out_base = paths.OUTPUT_DIR.resolve()
    target = (paths.OUTPUT_DIR / safe_project / fname).resolve()
    if not target.is_relative_to(out_base):
        raise ValueError(f"Output media path escapes studio root: {project!r}")
    if not target.is_file():
        raise FileNotFoundError(f"Output media not found: output/{safe_project}/{fname}")
    return target, ALLOWED_OUTPUT_MEDIA[fname]


def _safe_read_json(path: Path) -> dict[str, Any]:
    if not path.is_file():
        return {}
    try:
        data = read_json(path, {})
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def _derive_output_status(
    *,
    has_reel: bool,
    qa_error: str,
    receipt: dict[str, Any],
    staged: dict[str, Any],
) -> str:
    if qa_error and receipt.get("mode") != "published":
        return "qa_failed"
    mode = str(receipt.get("mode") or "")
    if mode == "published":
        return "published"
    staged_status = str(staged.get("status") or "")
    if staged_status == "awaiting_approval":
        return "staged_approval"
    if staged_status == "scheduled":
        return "staged_scheduled"
    if mode == "dry_run" and receipt.get("qa_passed"):
        return "dry_run_ready"
    if has_reel:
        return "rendered"
    return "empty"


def list_output_projects() -> list[dict[str, Any]]:
    """List every project directory inside `output/` with video, cover, caption, and QA metadata."""
    paths.ensure_dirs()
    if not paths.OUTPUT_DIR.is_dir():
        return []

    items: list[dict[str, Any]] = []
    for entry in paths.OUTPUT_DIR.iterdir():
        if not entry.is_dir() or entry.name.startswith(".") or entry.name.startswith("_"):
            continue
        try:
            proj = paths.sanitize_project_name(entry.name)
        except ValueError:
            continue

        ws_dir = paths.WORKSPACE_DIR / proj
        edl = _safe_read_json(ws_dir / "edl.json")
        receipt = _safe_read_json(entry / "publish_receipt.json")
        distribution = _safe_read_json(entry / "distribution_receipt.json")
        staged = _safe_read_json(entry / "staged_publish.json")

        reel_path = entry / "final_reel.mp4"
        cover_path = entry / "cover.jpg"
        cover_a_path = entry / "cover_a.jpg"
        cover_b_path = entry / "cover_b.jpg"
        cover_ab = _safe_read_json(entry / "cover_ab.json")
        caption_path = entry / "caption.txt"
        qa_log_path = entry / "qa_error.log"

        has_reel = reel_path.is_file()
        has_cover = cover_path.is_file()
        has_cover_b = cover_b_path.is_file()
        has_caption = caption_path.is_file()

        caption = ""
        if has_caption:
            try:
                caption = caption_path.read_text(encoding="utf-8").strip()
            except Exception:
                caption = ""

        qa_error = ""
        if qa_log_path.is_file():
            try:
                qa_error = qa_log_path.read_text(encoding="utf-8").strip()
            except Exception:
                qa_error = ""

        reel_size_mb = round(reel_path.stat().st_size / (1024 * 1024), 2) if has_reel else 0.0
        qa_probe = (receipt.get("qa") or {}).get("probe") or (staged.get("qa") or {}).get("probe") or {}
        duration_sec = qa_probe.get("duration_sec") or edl.get("target_duration_sec")
        brief = edl.get("caption_brief") if isinstance(edl.get("caption_brief"), dict) else {}

        mtimes = [entry.stat().st_mtime]
        for p in (
            reel_path,
            cover_path,
            cover_a_path,
            cover_b_path,
            entry / "cover_ab.json",
            caption_path,
            entry / "publish_receipt.json",
            entry / "distribution_receipt.json",
            entry / "staged_publish.json",
            qa_log_path,
        ):
            if p.is_file():
                mtimes.append(p.stat().st_mtime)

        status = _derive_output_status(
            has_reel=has_reel,
            qa_error=qa_error,
            receipt=receipt,
            staged=staged,
        )

        active_var = str(cover_ab.get("active_variant") or "").strip().upper()
        items.append(
            {
                "project": proj,
                "status": status,
                "dish_title": brief.get("dish_title") or proj.replace("_", " ").title(),
                "estimated_cost": brief.get("estimated_cost") or "",
                "cook_time_min": brief.get("cook_time_min"),
                "template_used": edl.get("template_used") or "",
                "source_type": edl.get("source_type") or "",
                "hook_text": edl.get("hook_text") or "",
                "cuts_count": len(edl.get("cuts") or []),
                "duration_sec": round(float(duration_sec), 2) if duration_sec else None,
                "reel_size_mb": reel_size_mb,
                "has_reel": has_reel,
                "has_cover": has_cover,
                "has_cover_b": has_cover_b,
                "has_caption": has_caption,
                "caption": caption,
                "caption_len": len(caption),
                "qa_probe": qa_probe,
                "qa_error": qa_error,
                "receipt": receipt or None,
                "distribution": distribution or None,
                "staged": staged or None,
                "cover_ab": cover_ab or None,
                "reel_url": f"/api/outputs/{proj}/media/final_reel.mp4" if has_reel else None,
                "cover_url": f"/api/outputs/{proj}/media/cover.jpg" if has_cover else None,
                "cover_a_url": (
                    f"/api/outputs/{proj}/media/cover_a.jpg"
                    if cover_a_path.is_file()
                    else (f"/api/outputs/{proj}/media/cover.jpg" if (has_cover and active_var != "B") else None)
                ),
                "cover_b_url": f"/api/outputs/{proj}/media/cover_b.jpg" if has_cover_b else None,
                "updated_at_ts": max(mtimes),
            }
        )

    items.sort(key=lambda x: float(x["updated_at_ts"]), reverse=True)
    return items


def select_cover_variant(project: str, variant: str) -> dict[str, Any]:
    """Promote Variant A or B as `output/<project>/cover.jpg` atomically."""
    safe_proj = paths.sanitize_project_name(project)
    v = str(variant or "").strip().upper()
    if v not in {"A", "B"}:
        raise ValueError(f"Unsupported cover variant {variant!r}; expected 'A' or 'B'")

    out_base = paths.OUTPUT_DIR.resolve()
    ws_base = paths.WORKSPACE_DIR.resolve()
    out_dir = (paths.OUTPUT_DIR / safe_proj).resolve()
    ws_dir = (paths.WORKSPACE_DIR / safe_proj).resolve()
    if not out_dir.is_relative_to(out_base) or not ws_dir.is_relative_to(ws_base):
        raise ValueError(f"Project path escapes studio root: {project!r}")
    if not out_dir.is_dir():
        raise FileNotFoundError(f"Output directory not found: output/{safe_proj}")

    candidates = (
        [out_dir / "cover_a.jpg", ws_dir / "cover_a.jpg"]
        if v == "A"
        else [out_dir / "cover_b.jpg", ws_dir / "cover_b.jpg"]
    )
    src = next((p for p in candidates if p.is_file()), None)
    if src is None:
        raise FileNotFoundError(f"Cover variant {v} not found for output/{safe_proj}")

    cover_dst = out_dir / "cover.jpg"
    with tempfile.NamedTemporaryFile(dir=str(out_dir), prefix=".cover_", suffix=".jpg", delete=False) as tf:
        tmp_path = Path(tf.name)
    try:
        shutil.copy2(src, tmp_path)
        atomic_replace(tmp_path, cover_dst)
    except Exception:
        if tmp_path.exists():
            tmp_path.unlink(missing_ok=True)
        raise

    ab_path = out_dir / "cover_ab.json"
    with locked_json(ab_path, {"project": safe_proj, "variants": {}}) as ab_data:
        if not isinstance(ab_data, dict):
            ab_data.clear()
        ab_data.setdefault("variants", {})
        ab_data["project"] = safe_proj
        ab_data["active_variant"] = v
        ab_data["updated_at"] = now_iso()
        snap_ab = dict(ab_data)
    return {
        "ok": True,
        "project": safe_proj,
        "active_variant": v,
        "cover_ab": snap_ab,
    }


def get_project_edl(project: str) -> dict[str, Any]:
    """Return validated `workspace/<project>/edl.json` and available inbox video clips."""
    safe_proj = paths.sanitize_project_name(project)
    ws_base = paths.WORKSPACE_DIR.resolve()
    edl_path = (paths.WORKSPACE_DIR / safe_proj / "edl.json").resolve()
    if not edl_path.is_relative_to(ws_base):
        raise ValueError(f"EDL path escapes studio root: {project!r}")
    if not edl_path.is_file():
        raise FileNotFoundError(f"Missing workspace/{safe_proj}/edl.json")

    raw = read_json(edl_path, None)
    if not isinstance(raw, dict):
        raise ValueError(f"Invalid EDL JSON in workspace/{safe_proj}/edl.json")

    inbox_dir = paths.project_inbox(safe_proj)
    available_clips = [p.name for p in media.list_video_clips(inbox_dir)] if inbox_dir.is_dir() else []
    return {
        "project": safe_proj,
        "edl": raw,
        "available_clips": available_clips,
    }


def save_project_caption(project: str, caption: str) -> dict[str, Any]:
    """Validate (< 2,200 chars) and atomically save `output/<project>/caption.txt`."""
    safe_proj = paths.sanitize_project_name(project)
    clean = str(caption or "").strip()
    if not clean:
        raise ValueError("Caption cannot be empty.")
    if len(clean) >= 2200:
        raise ValueError(f"Caption must be under Instagram's 2,200 char limit ({len(clean)} chars).")

    out_base = paths.OUTPUT_DIR.resolve()
    out_dir = (paths.OUTPUT_DIR / safe_proj).resolve()
    ws_dir = paths.WORKSPACE_DIR / safe_proj
    if not out_dir.is_relative_to(out_base):
        raise ValueError(f"Output path escapes studio root: {project!r}")
    if not out_dir.is_dir() and not (ws_dir / "edl.json").is_file():
        raise FileNotFoundError(f"Project '{safe_proj}' not found in output/ or workspace/")

    out_dir.mkdir(parents=True, exist_ok=True)
    caption_path = out_dir / "caption.txt"
    with tempfile.NamedTemporaryFile(
        mode="w",
        encoding="utf-8",
        dir=str(out_dir),
        prefix=".caption_",
        suffix=".txt",
        delete=False,
    ) as tf:
        tf.write(clean + "\n")
        tmp_path = Path(tf.name)
    try:
        atomic_replace(tmp_path, caption_path)
    except Exception:
        if tmp_path.exists():
            tmp_path.unlink(missing_ok=True)
        raise

    return {
        "ok": True,
        "project": safe_proj,
        "caption": clean,
        "caption_len": len(clean),
    }


def save_project_edl(project: str, patch: dict[str, Any]) -> dict[str, Any]:
    """Merge edited `hook_text`, `cover_headline`, and `cuts` into `workspace/<project>/edl.json`."""
    safe_proj = paths.sanitize_project_name(project)
    ws_base = paths.WORKSPACE_DIR.resolve()
    edl_path = (paths.WORKSPACE_DIR / safe_proj / "edl.json").resolve()
    if not edl_path.is_relative_to(ws_base):
        raise ValueError(f"EDL path escapes studio root: {project!r}")
    if not edl_path.is_file():
        raise FileNotFoundError(f"Missing workspace/{safe_proj}/edl.json")

    current = read_json(edl_path, None)
    if not isinstance(current, dict):
        raise ValueError(f"Invalid EDL JSON in workspace/{safe_proj}/edl.json")

    merged = dict(current)
    if "hook_text" in patch and patch["hook_text"] is not None:
        hook_clean = str(patch["hook_text"]).strip()
        if not hook_clean:
            raise ValueError("hook_text cannot be blank.")
        merged["hook_text"] = hook_clean

    if "cover_headline" in patch and patch["cover_headline"] is not None:
        merged["cover_headline"] = str(patch["cover_headline"]).strip()

    if "cuts" in patch and patch["cuts"] is not None:
        raw_cuts = patch["cuts"]
        if not isinstance(raw_cuts, list) or len(raw_cuts) == 0:
            raise ValueError("EDL must contain at least 1 cut.")
        inbox_dir = paths.project_inbox(safe_proj)
        has_inbox = inbox_dir.is_dir() and bool(media.list_video_clips(inbox_dir))
        norm_cuts: list[dict[str, Any]] = []
        total_dur = 0.0
        for idx, c in enumerate(raw_cuts):
            if not isinstance(c, dict):
                raise ValueError(f"Cut {idx} must be an object.")
            clip_name = str(c.get("clip") or "").strip()
            if has_inbox:
                try:
                    paths.resolve_inbox_clip(clip_name, inbox_dir)
                except FileNotFoundError as exc:
                    raise ValueError(str(exc)) from exc
            elif not clip_name or any(ch in clip_name for ch in ("/", "\\", ":", "\x00")) or ".." in clip_name:
                raise ValueError(f"Invalid clip reference in EDL: {clip_name!r}")

            start_sec = round(float(c.get("start_sec", 0.0)), 3)
            end_sec = round(float(c.get("end_sec", 0.0)), 3)
            if end_sec < start_sec + 0.2:
                raise ValueError(f"Cut {idx}: end_sec ({end_sec}) must exceed start_sec ({start_sec}) by >= 0.2s")

            norm_cut = {
                "cut_index": idx,
                "clip": clip_name,
                "start_sec": start_sec,
                "end_sec": end_sec,
                "framing": str(c.get("framing") or "closeup_handheld"),
                "motion_hint": str(c.get("motion_hint") or "cut_on_action"),
                "role": str(c.get("role") or ("payoff_hook" if idx == 0 else "cook_action")),
                "overlay_text": str(c.get("overlay_text") or "").strip(),
                "notes": str(c.get("notes") or "").strip(),
            }
            norm_cuts.append(norm_cut)
            total_dur += end_sec - start_sec

        if total_dur > 89.0:
            raise ValueError(f"Total EDL duration ({total_dur:.1f}s) exceeds Instagram Reels' 89s limit.")

        merged["cuts"] = norm_cuts
        merged["target_duration_sec"] = round(max(4.0, min(89.0, total_dur)), 2)
        merged["avg_cut_sec"] = round(max(0.4, min(6.0, total_dur / len(norm_cuts))), 2)

    try:
        validated = EdlDocument.model_validate(merged)
    except ValidationError as exc:
        errs = exc.errors()
        if errs:
            first = errs[0]
            loc = ".".join(str(p) for p in first.get("loc", [])) or "edl"
            raise ValueError(f"Invalid EDL update ({loc}): {first.get('msg', 'validation failed')}") from exc
        raise ValueError("Invalid EDL update.") from exc

    out_doc = validated.model_dump()
    write_json(edl_path, out_doc)
    return {"ok": True, "project": safe_proj, "edl": out_doc}


def get_analytics_summary() -> dict[str, Any]:
    """Return sorted hook templates, playbook rules, IG analytics totals, and series state."""
    paths.ensure_dirs()
    hook_doc = read_json(paths.HOOK_LIBRARY_FILE, {"version": 1, "weight_rules": {}, "templates": []}) or {}
    playbook_doc = read_json(paths.PLAYBOOK_FILE, {"version": 1, "rules": {}, "notes": [], "learning_history": []}) or {}
    analytics_doc = read_json(
        paths.ANALYTICS_FILE,
        {"version": 1, "updated_at": None, "baseline": {"window": 10, "score": None, "post_ids": []}, "posts": []},
    ) or {}
    series_doc = read_json(paths.SERIES_FILE, {"version": 1, "current_day": 1, "currency": "RM", "episodes": []}) or {}

    templates = list(hook_doc.get("templates") or [])
    templates.sort(key=lambda t: float(t.get("weight_score") or 0.0), reverse=True)

    posts = list(analytics_doc.get("posts") or [])
    views = sum(int(p.get("views") or 0) for p in posts)
    reach = sum(int(p.get("reach") or 0) for p in posts)
    saved = sum(int(p.get("saved") or 0) for p in posts)
    shares = sum(int(p.get("shares") or 0) for p in posts)
    watch_vals = [float(p.get("avg_watch_time") or 0.0) for p in posts if float(p.get("avg_watch_time") or 0.0) > 0]
    avg_watch = round(sum(watch_vals) / len(watch_vals), 2) if watch_vals else 0.0

    return {
        "hook_templates": templates,
        "weight_rules": hook_doc.get("weight_rules") or {},
        "playbook": {
            "updated_at": playbook_doc.get("updated_at"),
            "rules": playbook_doc.get("rules") or {},
            "notes": list(playbook_doc.get("notes") or []),
            "learning_history": list(playbook_doc.get("learning_history") or [])[-12:],
        },
        "analytics": {
            "updated_at": analytics_doc.get("updated_at"),
            "baseline": analytics_doc.get("baseline") or {"window": 10, "score": None, "post_ids": []},
            "totals": {
                "posts": len(posts),
                "views": views,
                "reach": reach,
                "saved": saved,
                "shares": shares,
                "avg_watch_time": avg_watch,
            },
            "posts": posts[-15:],
        },
        "series": series_doc,
    }


def _probe_http_endpoint(url: str, timeout_sec: float = 0.25) -> bool:
    if not url:
        return False
    try:
        with httpx.Client(timeout=timeout_sec) as client:
            r = client.get(url)
            return r.status_code < 500
    except Exception:
        return False


def run_system_doctor() -> dict[str, Any]:
    """Inspect studio dependencies, API key readiness (booleans only!), and asset counts."""
    paths.ensure_dirs()
    ffmpeg_exe = media.get_ffmpeg_exe()
    sys_ffmpeg = shutil.which("ffmpeg")
    ffmpeg_source = "system" if sys_ffmpeg else ("bundled" if ffmpeg_exe else "missing")

    whisper_ok = importlib.util.find_spec("faster_whisper") is not None

    provider = str(settings.get("llm.provider", "auto") or "auto").strip().lower()
    gemini_set = bool(str(settings.get("gemini.api_key", "") or "").strip())
    ollama_url = str(settings.get("llm.ollama_url", "http://127.0.0.1:11434") or "").strip().rstrip("/")
    ollama_model = str(settings.get("llm.ollama_model", "gemma3:4b") or "gemma3:4b")
    lmstudio_url = str(settings.get("llm.lmstudio_url", "http://127.0.0.1:1234/v1") or "").strip().rstrip("/")

    if provider == "gemini":
        llm_ready = gemini_set
    elif provider == "offline":
        llm_ready = True
    elif provider == "ollama":
        llm_ready = _probe_http_endpoint(f"{ollama_url}/api/tags")
    elif provider == "lmstudio":
        llm_ready = _probe_http_endpoint(f"{lmstudio_url}/models")
    else:  # auto
        llm_ready = gemini_set or _probe_http_endpoint(f"{ollama_url}/api/tags")

    tg_ok = bool(str(settings.get("telegram.bot_token", "") or "").strip()) and bool(
        str(settings.get("telegram.chat_id", "") or "").strip()
    )

    storage_provider = str(settings.get("storage.provider", "r2") or "r2").strip().lower()
    r2_ok = all(
        bool(str(settings.get(f"storage.r2.{k}", "") or "").strip())
        for k in ("account_id", "access_key_id", "secret_access_key", "bucket", "public_base_url")
    )
    sb_ok = all(
        bool(str(settings.get(f"storage.supabase.{k}", "") or "").strip())
        for k in ("url", "service_key", "bucket")
    )
    storage_ok = r2_ok if storage_provider == "r2" else (sb_ok if storage_provider == "supabase" else False)

    ig_ok = bool(str(settings.get("instagram.ig_user_id", "") or "").strip()) and bool(
        str(settings.get("instagram.access_token", "") or "").strip()
    )
    graph_ver = str(settings.get("instagram.graph_api_version", "v23.0") or "v23.0")

    yt_enabled = bool(settings.get("youtube.enabled", False))
    yt_ok = all(
        bool(str(settings.get(f"youtube.{k}", "") or "").strip())
        for k in ("client_id", "client_secret", "refresh_token")
    )
    tt_enabled = bool(settings.get("tiktok.enabled", False))
    tt_ok = bool(str(settings.get("tiktok.access_token", "") or "").strip())

    sidecar_installed = (
        Path.home() / ".gemini" / "config" / "sidecars" / "simmer_daily_studio_learning_sync" / "sidecar.json"
    ).is_file()

    all_skills = skill_loader.get_all_equipped_skills()
    equipped_count = sum(len(v) for v in all_skills.values())
    installed_count = sum(1 for v in all_skills.values() for sk in v if sk.get("installed"))
    missing_skill_ids = sorted(
        {sk["id"] for v in all_skills.values() for sk in v if not sk.get("installed")}
    )

    bgm_tracks = (
        len([p for p in paths.BGM_DIR.iterdir() if p.is_file() and p.suffix.lower() in media.AUDIO_EXTENSIONS])
        if paths.BGM_DIR.is_dir()
        else 0
    )
    inbox_count = (
        len(
            [
                d
                for d in paths.INBOX_DIR.iterdir()
                if d.is_dir() and not d.name.startswith(".") and media.list_video_clips(d)
            ]
        )
        if paths.INBOX_DIR.is_dir()
        else 0
    )
    outputs_count = len(list_output_projects())

    return {
        "python_version": sys.version.split()[0],
        "ffmpeg": {"ok": bool(ffmpeg_exe), "source": ffmpeg_source},
        "faster_whisper": {"ok": whisper_ok},
        "llm": {
            "provider": provider,
            "gemini_key_set": gemini_set,
            "ollama_model": ollama_model,
            "ready": llm_ready,
        },
        "telegram": {"configured": tg_ok},
        "storage": {
            "provider": storage_provider,
            "r2_configured": r2_ok,
            "supabase_configured": sb_ok,
            "configured": storage_ok,
        },
        "instagram": {"configured": ig_ok, "graph_api_version": graph_ver},
        "youtube": {"configured": yt_ok, "enabled": yt_enabled},
        "tiktok": {"configured": tt_ok, "enabled": tt_enabled},
        "n8n": n8n_bridge.check_n8n_health(ping_live=False),
        "sidecar": {"installed": sidecar_installed},
        "skills": {
            "equipped_count": equipped_count,
            "installed_count": installed_count,
            "missing_ids": missing_skill_ids,
            "all_installed": equipped_count > 0 and installed_count == equipped_count,
        },
        "assets": {
            "creators_count": len(intake.list_creators(status=None)),
            "ideas_count": len(intake.list_ideas(status=None)),
            "bgm_tracks": bgm_tracks,
            "inbox_projects": inbox_count,
            "output_projects": outputs_count,
        },
        "ready_offline": bool(ffmpeg_exe),
        "ready_live_publish": bool(ffmpeg_exe and storage_ok and ig_ok),
    }
