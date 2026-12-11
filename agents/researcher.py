"""Agent 1: Elena — Head of Research & Strategy.

Responsibilities:
  1. Normalize hand-edited intake files (`creators_watchlist.json`, `my_ideas.json`).
  2. Scrape active reference creators via `yt-dlp` (up to `max_videos_per_creator`),
     sample 6–8 keyframes with OpenCV (denser in the opening 0.5–3.0s hook window),
     and extract reusable HookTemplates via Gemini 2.5 Flash Vision (with metadata-only
     fallback if login-gated and clean deterministic fallback for `--dry-run` / offline).
  3. Turn queued cooking ideas in `config/my_ideas.json` into ready-to-shoot hook &
     pacing blueprints paired with the highest-weighted matching template in
     `memory/hook_library.json` (injecting Elena's bound marketing skills:
     Content Strategy, Marketing Psychology, Pricing Strategy, and A/B Testing).
  4. Execute the daily Closed-Loop Playbook Learning Retrospective from
     `memory/analytics_log.json`, updating `memory/hook_library.json` weights
     (+0.15 above 1.15x baseline, -0.15 below 0.80x after 3+ uses, retire <0.40)
     and distilling concrete updated rules into `memory/creative_playbook.json`.

CLI:
  python -m agents.researcher --scan [--dry-run]
  python -m agents.researcher --blueprints [--dry-run]
  python -m agents.researcher --retrospective
"""
from __future__ import annotations

import argparse
import hashlib
import json
import logging
import re
import shutil
import statistics
import sys
import time
from pathlib import Path
from typing import Any, Optional

from agents import state_manager
from core import intake, paths, settings, skill_loader
from core.jsonstore import locked_json, now_iso, read_json
from core.schemas import AgentStatus, HookLibraryDoc, HookTemplate, VisualHook

log = logging.getLogger("simmer.elena")

DEFAULT_WEIGHT_RULES = {
    "promote_ratio": 1.15,
    "demote_ratio": 0.80,
    "min_uses_before_demote": 3,
    "step": 0.15,
    "max_weight": 2.0,
    "retire_below": 0.40,
    "exploration_boost": 1.10,
}


# ------------------------------------------------------------------ Gemini helpers
def _gemini_client():
    api_key = settings.get("gemini.api_key", "")
    if not api_key:
        return None
    try:
        from google import genai
    except Exception:
        return None
    return genai.Client(api_key=api_key)


def _elena_skill_context(max_chars_per_skill: int = 900) -> str:
    return skill_loader.build_agent_skill_prompt(
        "elena",
        max_chars_per_skill=max_chars_per_skill,
        include_context=True,
    )


def _strip_json_fences(raw: str) -> str:
    s = (raw or "").strip()
    if s.startswith("```"):
        s = re.sub(r"^```[a-zA-Z]*\s*", "", s)
        s = re.sub(r"\s*```$", "", s)
    return s.strip()


# ------------------------------------------------------------------ OpenCV keyframes
def extract_keyframes(video_path: Path, out_dir: Path, max_frames: int = 8) -> list[Path]:
    """Sample 6–8 keyframes via OpenCV (no ffmpeg required), denser in the 0–3s hook window."""
    try:
        import cv2
    except Exception:
        return []

    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        return []

    out_dir.mkdir(parents=True, exist_ok=True)
    saved: list[Path] = []
    try:
        fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
        total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
        if total_frames <= 0 or fps <= 0:
            return []
        duration = total_frames / fps

        # Prioritize the 0.3s–3.0s hook window, then sample across body & ending payoff
        hook_times = [t for t in (0.3, 1.0, 2.0, 3.0) if t < duration]
        remaining = max(0, max_frames - len(hook_times))
        body_times: list[float] = []
        if remaining > 0 and duration > 3.2:
            span = duration - 3.2
            step = span / (remaining + 1)
            body_times = [round(3.2 + step * (i + 1), 2) for i in range(remaining)]

        sample_times = sorted(set(hook_times + body_times))[:max_frames]
        for idx, t_sec in enumerate(sample_times):
            frame_idx = min(total_frames - 1, max(0, int(t_sec * fps)))
            cap.set(cv2.CAP_PROP_POS_FRAMES, frame_idx)
            ok, frame = cap.read()
            if not ok or frame is None:
                continue
            # Resize to compact width (~480px) so Gemini Vision stays fast & free-tier friendly
            h, w = frame.shape[:2]
            if w > 480:
                scale = 480.0 / w
                frame = cv2.resize(frame, (480, max(1, int(h * scale))))
            fp = out_dir / f"kf_{idx:02d}_{t_sec:.1f}s.jpg"
            cv2.imwrite(str(fp), frame, [int(cv2.IMWRITE_JPEG_QUALITY), 82])
            saved.append(fp)
    finally:
        cap.release()

    return saved


# ------------------------------------------------------------------ yt-dlp discovery
def _creator_target_url(creator: dict[str, Any]) -> str:
    raw = intake.validate_creator_target(str(creator.get("handle_or_url", "")))
    if "://" in raw:
        return raw
    u = intake._as_url(raw)
    if u is not None:
        return intake.validate_creator_target(u.geturl())
    plat = creator.get("platform", "instagram")
    handle = re.sub(r"^(ig|instagram|tt|tiktok|yt|youtube):", "", raw, flags=re.I).lstrip("@")
    if plat == "tiktok":
        return f"https://www.tiktok.com/@{handle}"
    if plat == "youtube":
        return f"https://www.youtube.com/@{handle}/shorts"
    return f"https://www.instagram.com/{handle}/reels/"


def _build_ytdlp_opts(download_dir: Optional[Path] = None, max_videos: int = 5) -> dict[str, Any]:
    opts: dict[str, Any] = {
        "quiet": True,
        "no_warnings": True,
        "ignoreerrors": True,
        "playlistend": max_videos,
        "extract_flat": download_dir is None,
    }
    cookies_file = settings.get("research.ytdlp_cookies_file", "")
    cookies_browser = settings.get("research.ytdlp_cookies_from_browser", "")
    if cookies_file and Path(cookies_file).is_file():
        opts["cookiefile"] = cookies_file
    elif cookies_browser:
        opts["cookiesfrombrowser"] = (cookies_browser,)

    if download_dir is not None:
        download_dir.mkdir(parents=True, exist_ok=True)
        # Single-file mp4 <= 720p so ffmpeg is NOT needed for stream merging!
        opts["format"] = "best[ext=mp4][height<=720]/best[ext=mp4]/best"
        opts["outtmpl"] = str(download_dir / "%(id)s.%(ext)s")
        opts["noplaylist"] = True
        opts["max_filesize"] = 45 * 1024 * 1024
    return opts


def _fetch_creator_videos(
    creator: dict[str, Any],
    max_videos: int,
    *,
    dry_run: bool = False,
) -> list[dict[str, Any]]:
    """Return metadata dicts for up to `max_videos` unseen videos from a creator."""
    analyzed = set(creator.get("analyzed_video_ids") or [])
    cid = creator["id"]

    if dry_run:
        # Deterministic synthetic sample so offline verification exercises the full pipeline
        slug = re.sub(r"[^a-z0-9]+", "_", intake.canonical_key(creator["handle_or_url"])).strip("_")
        vid_id = f"dry_{hashlib.sha1(slug.encode('utf-8')).hexdigest()[:8]}"
        if vid_id in analyzed:
            return []
        note = creator.get("focus_note") or "fast 0.5s sensory payoff and budget breakdown"
        return [
            {
                "id": vid_id,
                "title": f"10-minute crispy garlic butter noodles under RM8 ({note})",
                "description": f"Quick weekday cooking reel inspired by {creator['handle_or_url']}. Focus: {note}",
                "duration": 31.0,
                "webpage_url": _creator_target_url(creator),
                "video_path": None,
                "keyframes": [],
            }
        ]

    try:
        import yt_dlp
    except Exception as exc:
        log.warning("yt-dlp unavailable: %s", exc)
        return []

    target_url = _creator_target_url(creator)
    flat_opts = _build_ytdlp_opts(download_dir=None, max_videos=max_videos * 2)
    candidates: list[dict[str, Any]] = []
    try:
        with yt_dlp.YoutubeDL(flat_opts) as ydl:
            info = ydl.extract_info(target_url, download=False)
        if not info:
            return []
        raw_entries = info.get("entries") if isinstance(info, dict) and "entries" in info else [info]
        for entry in raw_entries or []:
            if not isinstance(entry, dict):
                continue
            vid_id = str(entry.get("id") or "").strip()
            if not vid_id or vid_id in analyzed:
                continue
            vurl = entry.get("webpage_url") or entry.get("url") or target_url
            if vurl and not str(vurl).startswith("http"):
                vurl = target_url
            candidates.append(
                {
                    "id": vid_id,
                    "title": str(entry.get("title") or ""),
                    "description": str(entry.get("description") or ""),
                    "duration": float(entry.get("duration") or 32.0),
                    "webpage_url": str(vurl),
                }
            )
            if len(candidates) >= max_videos:
                break
    except Exception as exc:
        log.warning("yt-dlp listing failed for %s (%s): %s", cid, target_url, exc)
        return []

    # Try downloading short clip + extracting OpenCV keyframes (fallback to metadata-only cleanly!)
    work_dir = paths.WORKSPACE_DIR / "research" / cid
    results: list[dict[str, Any]] = []
    for item in candidates:
        dl_dir = work_dir / item["id"]
        kf_dir = dl_dir / "frames"
        video_path: Optional[Path] = None
        keyframes: list[Path] = []
        try:
            dl_opts = _build_ytdlp_opts(download_dir=dl_dir, max_videos=1)
            with yt_dlp.YoutubeDL(dl_opts) as ydl:
                full_info = ydl.extract_info(item["webpage_url"], download=True)
            if isinstance(full_info, dict):
                item["title"] = str(full_info.get("title") or item["title"])
                item["description"] = str(full_info.get("description") or item["description"])
                if full_info.get("duration"):
                    item["duration"] = float(full_info["duration"])
                fpath = Path(ydl.prepare_filename(full_info))
                if fpath.is_file():
                    video_path = fpath
                    keyframes = extract_keyframes(fpath, kf_dir, max_frames=8)
        except Exception as exc:
            log.info("Metadata-only fallback for %s/%s: %s", cid, item["id"], exc)

        results.append({**item, "video_path": video_path, "keyframes": keyframes})
    return results


# ------------------------------------------------------------------ Template extraction
def _fallback_extract_template(creator: dict[str, Any], video: dict[str, Any]) -> dict[str, Any]:
    """Deterministic local template extractor when Gemini key is absent or in --dry-run."""
    text = f"{video.get('title', '')} {video.get('description', '')} {creator.get('focus_note', '')}".strip()
    category = intake.categorize_idea(text)
    duration = float(video.get("duration") or 32.0)
    target_dur = round(max(18.0, min(55.0, duration)), 1)
    avg_cut = 1.6 if category == "budget" else (1.8 if category == "quick_meal" else 2.0)

    if category == "budget":
        hook_type = "price_anchor_payoff"
        formula = "{dish} for {cost} — cheaper than delivery in {time} minutes"
        placeholders = ["dish", "cost", "time"]
        shot_type = "overhead"
        vis_desc = "Open at 0.0–2.0s on the plated dish with RM price anchor pop, then fast ingredient cost cuts."
    elif category == "series_story":
        hook_type = "series_arc_payoff"
        formula = "Day {day_num} making {dish} in {time} minutes"
        placeholders = ["day_num", "dish", "time"]
        shot_type = "side_tripod"
        vis_desc = "Open at 0.0–2.2s on finished glaze pour or plate reveal with Day-N title card."
    else:
        hook_type = "sensory_payoff_first"
        formula = "{time}-minute {dish} when you're too tired to cook"
        placeholders = ["time", "dish"]
        shot_type = "closeup_handheld"
        vis_desc = "Open at 0.0–2.0s on high-contrast sizzle, cheese pull, or chopstick lift, then hard cut to prep."

    vid_slug = re.sub(r"[^a-z0-9]+", "_", str(video["id"]).lower()).strip("_")[:14]
    cid_slug = re.sub(r"[^a-z0-9]+", "_", str(creator["id"]).lower()).strip("_")
    tpl_id = f"tpl_{cid_slug}_{vid_slug}"
    focus_short = (creator.get("focus_note") or category.replace("_", " ")).strip()[:40]

    return HookTemplate(
        id=tpl_id,
        name=f"{creator['id']} — {focus_short.title()}",
        source_type="creator_ref",
        source_ref=f"{creator['id']}:{video['id']}",
        category=category,  # type: ignore[arg-type]
        hook_type=hook_type,
        visual_hook=VisualHook(
            start_sec=0.0,
            end_sec=2.0,
            shot_type=shot_type,
            description=vis_desc,
        ),
        text_hook_formula=formula,
        placeholders=placeholders,
        avg_cut_sec=avg_cut,
        target_duration_sec=target_dur,
        audio_ratio={"asmr": 0.70, "bgm": 0.30},
        weight_score=float(DEFAULT_WEIGHT_RULES["exploration_boost"]),
        status="testing",
        uses=0,
        perf_history=[],
        created_at=now_iso(),
    ).model_dump()


def _gemini_extract_template(creator: dict[str, Any], video: dict[str, Any]) -> Optional[dict[str, Any]]:
    client = _gemini_client()
    if client is None:
        return None
    try:
        from google.genai import types
        from PIL import Image
    except Exception:
        return None

    skill_ctx = _elena_skill_context(max_chars_per_skill=650)
    model_name = settings.get("gemini.vision_model", "gemini-2.5-flash")
    prompt = f"""You are Elena, Head of Research & Strategy at Simmer & Cut Studio (an autonomous cooking Instagram Reels agency).
Analyze this reference creator cooking video (keyframes + caption metadata) and reverse-engineer a reusable hook & pacing template.

{skill_ctx}

Reference Creator: {creator['handle_or_url']} ({creator.get('platform')})
Creator Focus Note: {creator.get('focus_note') or 'General viral cooking hook analysis'}
Video Title: {video.get('title', '')}
Video Description: {str(video.get('description', ''))[:700]}
Video Duration: {video.get('duration', 32)}s

Return STRICT JSON matching this exact schema:
{{
  "name": "3-5 word descriptive template name",
  "category": "quick_meal" | "budget" | "series_story",
  "hook_type": "short_snake_case_hook_type",
  "visual_hook": {{
    "start_sec": 0.0,
    "end_sec": 2.0,
    "shot_type": "closeup_handheld" | "overhead" | "side_tripod",
    "description": "Concrete 0.5-3.0s opening visual payoff description"
  }},
  "text_hook_formula": "Fill-in-the-blank formula using placeholders like {{time}}, {{cost}}, {{dish}}, {{day_num}}",
  "placeholders": ["dish", "time"],
  "avg_cut_sec": 1.7,
  "target_duration_sec": 32,
  "audio_ratio": {{"asmr": 0.7, "bgm": 0.3}},
  "psychology_note": "1-sentence explanation of why this stops the scroll & drives saves"
}}"""

    contents: list[Any] = [prompt]
    for kf in (video.get("keyframes") or [])[:8]:
        try:
            with Image.open(kf) as img:
                contents.append(img.copy())
        except Exception:
            continue

    try:
        resp = client.models.generate_content(
            model=model_name,
            contents=contents,
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                temperature=0.4,
            ),
        )
        data = json.loads(_strip_json_fences(resp.text))
        vid_slug = re.sub(r"[^a-z0-9]+", "_", str(video["id"]).lower()).strip("_")[:14]
        cid_slug = re.sub(r"[^a-z0-9]+", "_", str(creator["id"]).lower()).strip("_")
        cat = data.get("category")
        if cat not in ("quick_meal", "budget", "series_story"):
            cat = intake.categorize_idea(f"{video.get('title', '')} {creator.get('focus_note', '')}")

        vh = data.get("visual_hook") or {}
        raw_cut = float(data.get("avg_cut_sec") or 1.8)
        raw_dur = float(data.get("target_duration_sec") or 32.0)
        ar = data.get("audio_ratio") or {"asmr": 0.7, "bgm": 0.3}
        asmr = max(0.0, min(1.0, float(ar.get("asmr", 0.7))))
        bgm = round(1.0 - asmr, 2)

        formula = str(data.get("text_hook_formula") or "{time}-minute {dish}").strip()
        placeholders = re.findall(r"\{([a-zA-Z0-9_]+)\}", formula) or list(data.get("placeholders") or ["dish"])

        tpl = HookTemplate(
            id=f"tpl_{cid_slug}_{vid_slug}",
            name=str(data.get("name") or f"{creator['id']} Hook Template")[:64],
            source_type="creator_ref",
            source_ref=f"{creator['id']}:{video['id']}",
            category=cat,  # type: ignore[arg-type]
            hook_type=str(data.get("hook_type") or "sensory_payoff")[:40],
            visual_hook=VisualHook(
                start_sec=max(0.0, float(vh.get("start_sec", 0.0))),
                end_sec=max(0.5, min(3.5, float(vh.get("end_sec", 2.0)))),
                shot_type=str(vh.get("shot_type") or "closeup_handheld"),
                description=str(vh.get("description") or "Immediate sensory dish payoff"),
            ),
            text_hook_formula=formula,
            placeholders=placeholders,
            avg_cut_sec=round(max(0.5, min(4.0, raw_cut)), 2),
            target_duration_sec=round(max(12.0, min(75.0, raw_dur)), 1),
            audio_ratio={"asmr": round(asmr, 2), "bgm": bgm},
            weight_score=float(DEFAULT_WEIGHT_RULES["exploration_boost"]),
            status="testing",
            uses=0,
            perf_history=[],
            created_at=now_iso(),
            psychology_note=str(data.get("psychology_note") or ""),
        )
        return tpl.model_dump()
    except Exception as exc:
        log.warning("Gemini template extraction failed; falling back locally: %s", exc)
        return None


def scrape_creators(*, dry_run: bool = False, progress_cb=None) -> dict[str, Any]:
    """Scrape active creators in `creators_watchlist.json` and store extracted templates."""
    max_videos = int(settings.get("research.max_videos_per_creator", 5))
    active_creators = intake.list_creators(status="active")
    summary: dict[str, Any] = {
        "creators_checked": len(active_creators),
        "videos_analyzed": 0,
        "templates_added": [],
    }
    if not active_creators:
        return summary

    new_templates: list[dict[str, Any]] = []
    analyzed_by_creator: dict[str, list[str]] = {}

    for idx, creator in enumerate(active_creators):
        cid = creator["id"]
        if progress_cb:
            pct = 15 + int((idx / max(1, len(active_creators))) * 35)
            progress_cb(pct, f"Analyzing creator {cid} ({creator['platform']})")

        videos = _fetch_creator_videos(creator, max_videos=max_videos, dry_run=dry_run)
        for vid in videos:
            tpl = None if dry_run else _gemini_extract_template(creator, vid)
            if tpl is None:
                tpl = _fallback_extract_template(creator, vid)
            new_templates.append(tpl)
            analyzed_by_creator.setdefault(cid, []).append(str(vid["id"]))
            summary["videos_analyzed"] += 1

            # Clean up large temporary video file after extracting keyframes
            vpath = vid.get("video_path")
            if isinstance(vpath, Path) and vpath.is_file():
                try:
                    vpath.unlink()
                except OSError:
                    pass

    # Persist newly extracted templates into memory/hook_library.json
    if new_templates:
        with locked_json(paths.HOOK_LIBRARY_FILE, {"version": 1, "weight_rules": DEFAULT_WEIGHT_RULES, "templates": []}) as hdoc:
            hdoc.setdefault("weight_rules", dict(DEFAULT_WEIGHT_RULES))
            templates = hdoc.setdefault("templates", [])
            existing_ids = {t.get("id") for t in templates}
            for tpl in new_templates:
                if tpl["id"] not in existing_ids:
                    templates.append(tpl)
                    existing_ids.add(tpl["id"])
                    summary["templates_added"].append(tpl["id"])
            hdoc["updated_at"] = now_iso()

    # Record analyzed_video_ids & last_scraped_at in config/creators_watchlist.json
    ts = now_iso()
    with locked_json(paths.CREATORS_FILE, {"version": 1, "creators": []}) as cdoc:
        for c in cdoc.get("creators", []):
            cid = c.get("id")
            if cid in analyzed_by_creator:
                seen = list(c.get("analyzed_video_ids") or [])
                for vid_id in analyzed_by_creator[cid]:
                    if vid_id not in seen:
                        seen.append(vid_id)
                c["analyzed_video_ids"] = seen
                c["last_scraped_at"] = ts
            elif c.get("status") == "active" and cid in {x["id"] for x in active_creators}:
                c["last_scraped_at"] = ts
        cdoc["updated_at"] = ts

    return summary


# ------------------------------------------------------------------ Shootable Idea Blueprints
def select_best_template(category: str, templates: list[dict[str, Any]]) -> dict[str, Any]:
    """Select the highest-weighted active (non-retired) template for `category`."""
    active = [t for t in templates if t.get("status") != "retired"]
    same_cat = [t for t in active if t.get("category") == category]
    pool = same_cat or active or templates
    if not pool:
        return {
            "id": "seed_payoff_first_quick",
            "name": "Payoff-First Weeknight",
            "category": category,
            "hook_type": "payoff_preview",
            "visual_hook": {
                "start_sec": 0.0,
                "end_sec": 2.0,
                "shot_type": "closeup_handheld",
                "description": "Open on finished dish sizzle or glaze pour, then hard cut to prep.",
            },
            "text_hook_formula": "{time}-minute {dish}",
            "avg_cut_sec": 1.8,
            "target_duration_sec": 32,
            "audio_ratio": {"asmr": 0.7, "bgm": 0.3},
            "weight_score": 1.0,
        }
    return sorted(
        pool,
        key=lambda t: (float(t.get("weight_score", 1.0)), t.get("status") == "proven"),
        reverse=True,
    )[0]


def _fill_hook_formula(idea: dict[str, Any], template: dict[str, Any], series_doc: dict[str, Any]) -> str:
    concept = str(idea.get("concept", "")).strip()
    currency = settings.get("studio.currency", "RM")
    cost_match = re.search(rf"(?:{re.escape(currency)}|\$|£|€)\s?\d+(?:[.,]\d{{1,2}})?", concept, re.I)
    time_match = re.search(r"(\d+)\s*(?:-\s*)?(?:min|mins|minute|minutes)\b", concept, re.I)

    cost_val = (idea.get("cost_hint") or (cost_match.group(0).replace(" ", "") if cost_match else f"{currency}9"))
    time_val = time_match.group(1) if time_match else "12"
    day_val = str(series_doc.get("current_day", 1))
    goal_val = str(series_doc.get("goal") or "her favorite dinner").strip()

    # Strip leading RM8 / Day N / 10-minute noise to get a clean dish name
    dish = re.sub(rf"^(?:day\s*\d+\s*[-:]?\s*)?(?:{re.escape(currency)}\s?\d+\s*)?", "", concept, flags=re.I)
    dish = re.sub(r"\b\d+\s*-?\s*(?:min|mins|minute|minutes)\b", "", dish, flags=re.I)
    dish = re.sub(r"\s{2,}", " ", dish).strip(" -:,.") or concept

    formula = str(template.get("text_hook_formula") or "{dish}")
    replacements = {
        "dish": dish,
        "cost": cost_val,
        "time": time_val,
        "day_num": day_val,
        "goal": goal_val,
    }
    rendered = formula
    for k, v in replacements.items():
        rendered = rendered.replace("{" + k + "}", v)
    return rendered[0].upper() + rendered[1:] if rendered else concept


def _build_local_blueprint(
    idea: dict[str, Any],
    template: dict[str, Any],
    playbook_doc: dict[str, Any],
    series_doc: dict[str, Any],
) -> dict[str, Any]:
    hook_text = _fill_hook_formula(idea, template, series_doc)
    vh = template.get("visual_hook") or {}
    target_dur = float(template.get("target_duration_sec") or 32)
    avg_cut = float(template.get("avg_cut_sec") or 1.8)
    currency = settings.get("studio.currency", "RM")
    cost_hint = idea.get("cost_hint") or f"{currency}8–{currency}10"

    return {
        "idea_id": idea["id"],
        "template_id": template["id"],
        "template_name": template.get("name", template["id"]),
        "template_weight": float(template.get("weight_score", 1.0)),
        "category": idea.get("category", "quick_meal"),
        "hook_text": hook_text,
        "alt_hook_ab_test": f"Stop paying {currency}25 for delivery — try this {idea['concept']}",
        "opening_payoff_shot": {
            "window_sec": f"{vh.get('start_sec', 0.0):.1f}–{vh.get('end_sec', 2.0):.1f}s",
            "shot_type": vh.get("shot_type", "closeup_handheld"),
            "direction": vh.get("description")
            or "Open immediately on the finished dish payoff (cheese pull, crisp sizzle, or glossy pour).",
        },
        "target_duration_sec": target_dur,
        "avg_cut_sec": avg_cut,
        "shot_list": [
            {"beat": "00:00–00:02", "angle": vh.get("shot_type", "closeup_handheld"), "action": "Hero payoff preview (sizzle / pour / pull) — hold steady 0.8s for cover.jpg."},
            {"beat": "00:02–00:08", "angle": "overhead", "action": f"Fast ingredient lineup ({cost_hint} total) + punchy prep chops (ASMR loud)."},
            {"beat": "00:08–00:22", "angle": "side_tripod", "action": "High-heat pan sear & sauce glaze; alternate overhead and tight close-ups every 1.6–1.8s."},
            {"beat": f"00:22–00:{int(target_dur):02d}", "angle": "closeup_handheld", "action": "Plating swirl, crunch/fork bite payoff, and crisp save-trigger outro frame."},
        ],
        "value_anchor": f"{cost_hint} home-cooked vs {currency}24+ delivery",
        "save_trigger_cta": "Save this recipe card — exact spoon measurements + RM cost breakdown in caption.",
        "audio_plan": {
            "keep_asmr": True,
            "bgm_duck_db": playbook_doc.get("rules", {}).get("audio", {}).get("bgm_duck_db", -20),
            "ratio": template.get("audio_ratio") or {"asmr": 0.7, "bgm": 0.3},
        },
        "generated_by": "elena:local",
        "generated_at": now_iso(),
    }


def _build_gemini_blueprint(
    idea: dict[str, Any],
    template: dict[str, Any],
    playbook_doc: dict[str, Any],
    series_doc: dict[str, Any],
) -> Optional[dict[str, Any]]:
    client = _gemini_client()
    if client is None:
        return None
    try:
        from google.genai import types
    except Exception:
        return None

    skill_ctx = _elena_skill_context(max_chars_per_skill=650)
    model_name = settings.get("gemini.model", "gemini-2.5-flash")
    prompt = f"""You are Elena, Head of Research & Strategy at Simmer & Cut Studio.
Transform this raw cooking idea into a ready-to-shoot Instagram Reels blueprint using the highest-weighted pacing template and your equipped marketing skills (Content Strategy, Marketing Psychology, Pricing Strategy, A/B Testing).

{skill_ctx}

Idea: {json.dumps(idea)}
Selected Hook Template: {json.dumps(template)}
Playbook Rules: {json.dumps(playbook_doc.get('rules', {}))}
Series State: {json.dumps({'current_day': series_doc.get('current_day', 1), 'goal': series_doc.get('goal', '')})}

Return STRICT JSON matching:
{{
  "hook_text": "Concrete scroll-stopping opening text hook (<= 85 chars)",
  "alt_hook_ab_test": "Alternative framing hook to A/B test against hook_text",
  "opening_payoff_shot": {{
    "window_sec": "0.0-2.0s",
    "shot_type": "closeup_handheld" | "overhead" | "side_tripod",
    "direction": "Specific 0.5-second sensory payoff shot to film first"
  }},
  "shot_list": [
    {{"beat": "00:00-00:02", "angle": "closeup_handheld", "action": "..."}}
  ],
  "value_anchor": "Concrete RM cost or time anchor",
  "save_trigger_cta": "Specific save-worthy CTA without AI fluff"
}}"""

    try:
        resp = client.models.generate_content(
            model=model_name,
            contents=prompt,
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                temperature=0.65,
            ),
        )
        data = json.loads(_strip_json_fences(resp.text))
        base = _build_local_blueprint(idea, template, playbook_doc, series_doc)
        for k in ("hook_text", "alt_hook_ab_test", "opening_payoff_shot", "shot_list", "value_anchor", "save_trigger_cta"):
            if data.get(k):
                base[k] = data[k]
        base["generated_by"] = "elena:gemini"
        return base
    except Exception as exc:
        log.warning("Gemini blueprint generation failed for %s; using local fallback: %s", idea["id"], exc)
        return None


def _export_blueprint_file(idea_id: str, blueprint: dict[str, Any]) -> Path:
    bp_dir = paths.WORKSPACE_DIR / "blueprints"
    bp_dir.mkdir(parents=True, exist_ok=True)
    out = bp_dir / f"{idea_id}.json"
    out.write_text(json.dumps(blueprint, indent=2, ensure_ascii=False), encoding="utf-8")
    return out


def blueprint_single_idea(idea_id: str, *, dry_run: bool = False) -> Optional[dict[str, Any]]:
    """Generate and persist Elena's shootable blueprint for a single idea ID."""
    hook_doc = read_json(paths.HOOK_LIBRARY_FILE, {"templates": []}) or {"templates": []}
    playbook_doc = read_json(paths.PLAYBOOK_FILE, {"rules": {}}) or {"rules": {}}
    series_doc = read_json(paths.SERIES_FILE, {"current_day": 1}) or {"current_day": 1}

    result_bp: Optional[dict[str, Any]] = None
    with locked_json(paths.IDEAS_FILE, {"version": 1, "ideas": []}) as idoc:
        for idea in idoc.get("ideas", []):
            if str(idea.get("id", "")).upper() != idea_id.upper():
                continue
            tpl = select_best_template(idea.get("category", "quick_meal"), hook_doc.get("templates", []))
            bp = None if dry_run else _build_gemini_blueprint(idea, tpl, playbook_doc, series_doc)
            if bp is None:
                bp = _build_local_blueprint(idea, tpl, playbook_doc, series_doc)
            idea["blueprint"] = bp
            idoc["updated_at"] = now_iso()
            _export_blueprint_file(idea["id"], bp)
            result_bp = bp
            break
    return result_bp


def generate_idea_blueprints(
    *,
    dry_run: bool = False,
    refresh_all: bool = False,
    progress_cb=None,
) -> dict[str, Any]:
    """Pair every queued idea lacking a blueprint with the top-weighted hook template."""
    hook_doc = read_json(paths.HOOK_LIBRARY_FILE, {"templates": []}) or {"templates": []}
    playbook_doc = read_json(paths.PLAYBOOK_FILE, {"rules": {}}) or {"rules": {}}
    series_doc = read_json(paths.SERIES_FILE, {"current_day": 1}) or {"current_day": 1}

    ideas = intake.list_ideas(status="queued")
    pending = [i for i in ideas if refresh_all or not i.get("blueprint")]
    generated: list[dict[str, Any]] = []
    files: list[str] = []

    for idx, idea in enumerate(pending):
        if progress_cb:
            pct = 55 + int((idx / max(1, len(pending))) * 25)
            progress_cb(pct, f"Blueprinting {idea['id']}: {idea['concept'][:36]}")
        tpl = select_best_template(idea.get("category", "quick_meal"), hook_doc.get("templates", []))
        bp = None if dry_run else _build_gemini_blueprint(idea, tpl, playbook_doc, series_doc)
        if bp is None:
            bp = _build_local_blueprint(idea, tpl, playbook_doc, series_doc)
        bp_path = _export_blueprint_file(idea["id"], bp)
        files.append(str(bp_path.relative_to(paths.ROOT)).replace("\\", "/"))
        generated.append({"idea_id": idea["id"], "template_id": bp["template_id"], "hook_text": bp["hook_text"]})

        with locked_json(paths.IDEAS_FILE, {"version": 1, "ideas": []}) as idoc:
            for item in idoc.get("ideas", []):
                if item.get("id") == idea["id"]:
                    item["blueprint"] = bp
                    break
            idoc["updated_at"] = now_iso()

    return {
        "queued_checked": len(ideas),
        "blueprints_created": len(generated),
        "items": generated,
        "output_files": files,
    }


# ------------------------------------------------------------------ Closed-Loop Learning Retrospective
def compute_reel_score(post: dict[str, Any]) -> float:
    """Section 5B composite score: (save_rate * 0.40) + (share_rate * 0.30) + (avg_watch_completion * 0.30)."""
    views = max(1.0, float(post.get("views") or post.get("reach") or 0.0))
    if post.get("save_rate") is not None:
        save_rate = float(post["save_rate"])
    else:
        save_rate = float(post.get("saved") or 0.0) / views

    if post.get("share_rate") is not None:
        share_rate = float(post["share_rate"])
    else:
        share_rate = float(post.get("shares") or 0.0) / views

    if post.get("avg_watch_completion") is not None:
        watch_comp = float(post["avg_watch_completion"])
    else:
        dur = max(1.0, float(post.get("duration_sec") or 30.0))
        watch_comp = float(post.get("avg_watch_time") or 0.0) / dur

    watch_comp = max(0.0, min(1.5, watch_comp))
    score = (save_rate * 0.40) + (share_rate * 0.30) + (watch_comp * 0.30)
    return round(score, 4)


def run_learning_retrospective() -> dict[str, Any]:
    """Score recent posts vs rolling 10-post baseline, update hook_library.json weights,
    and distill updated concrete rules into memory/creative_playbook.json."""
    summary: dict[str, Any] = {
        "posts_evaluated": 0,
        "baseline_score": None,
        "promoted": [],
        "demoted": [],
        "retired": [],
        "playbook_updates": [],
    }

    with locked_json(
        paths.ANALYTICS_FILE,
        {"version": 1, "updated_at": None, "baseline": {"window": 10, "score": None, "post_ids": []}, "posts": []},
    ) as adoc:
        posts = adoc.setdefault("posts", [])
        if not posts:
            return summary

        # Compute & persist composite score on every post
        for p in posts:
            p["composite_score"] = compute_reel_score(p)

        window = int((adoc.get("baseline") or {}).get("window", 10))
        scored_window = posts[-window:]
        baseline_score = round(
            statistics.mean(float(p["composite_score"]) for p in scored_window),
            4,
        )
        adoc["baseline"] = {
            "window": window,
            "score": baseline_score,
            "post_ids": [p.get("post_id") for p in scored_window],
        }
        summary["baseline_score"] = baseline_score

        unprocessed = [p for p in posts if not p.get("retrospected")]
        if not unprocessed or baseline_score <= 0:
            adoc["updated_at"] = now_iso()
            return summary

        # Update template weights in memory/hook_library.json
        with locked_json(
            paths.HOOK_LIBRARY_FILE,
            {"version": 1, "weight_rules": DEFAULT_WEIGHT_RULES, "templates": []},
        ) as hdoc:
            rules = {**DEFAULT_WEIGHT_RULES, **(hdoc.get("weight_rules") or {})}
            tpl_by_id = {t["id"]: t for t in hdoc.get("templates", []) if isinstance(t, dict) and t.get("id")}

            for post in unprocessed:
                score = float(post["composite_score"])
                ratio = score / baseline_score if baseline_score > 0 else 1.0
                post["baseline_ratio"] = round(ratio, 3)
                post["retrospected"] = True
                summary["posts_evaluated"] += 1

                tid = post.get("template_id")
                tpl = tpl_by_id.get(tid) if tid else None
                if not tpl:
                    continue

                tpl["uses"] = int(tpl.get("uses", 0)) + 1
                hist = tpl.setdefault("perf_history", [])
                hist.append(
                    {
                        "post_id": post.get("post_id"),
                        "score": score,
                        "ratio": round(ratio, 3),
                        "ts": now_iso(),
                    }
                )
                tpl["perf_history"] = hist[-20:]

                old_w = float(tpl.get("weight_score", 1.0))
                if ratio > float(rules["promote_ratio"]):
                    new_w = round(min(float(rules["max_weight"]), old_w + float(rules["step"])), 2)
                    tpl["weight_score"] = new_w
                    tpl["status"] = "proven"
                    summary["promoted"].append(
                        {"template_id": tid, "old": old_w, "new": new_w, "ratio": round(ratio, 2)}
                    )
                elif ratio < float(rules["demote_ratio"]) and tpl["uses"] >= int(rules["min_uses_before_demote"]):
                    new_w = round(max(0.0, old_w - float(rules["step"])), 2)
                    tpl["weight_score"] = new_w
                    if new_w < float(rules["retire_below"]):
                        tpl["status"] = "retired"
                        summary["retired"].append(
                            {"template_id": tid, "old": old_w, "new": new_w, "ratio": round(ratio, 2)}
                        )
                    else:
                        summary["demoted"].append(
                            {"template_id": tid, "old": old_w, "new": new_w, "ratio": round(ratio, 2)}
                        )

            hdoc["updated_at"] = now_iso()

        adoc["updated_at"] = now_iso()

        # Distill concrete playbook updates from top-performing posts
        winners = [p for p in posts if float(p.get("composite_score", 0)) >= baseline_score]
        if winners:
            with locked_json(paths.PLAYBOOK_FILE, {"version": 1, "rules": {}, "notes": []}) as pdoc:
                p_rules = pdoc.setdefault("rules", {})
                durs = [float(p["duration_sec"]) for p in winners if p.get("duration_sec")]
                cuts = [float(p["avg_cut_sec"]) for p in winners if p.get("avg_cut_sec")]
                hours = [int(p["posted_hour"]) for p in winners if p.get("posted_hour") is not None]
                hooks = [str(p["hook_type"]) for p in winners if p.get("hook_type")]

                if durs:
                    opt_dur = round(statistics.mean(durs), 1)
                    p_rules.setdefault("reel_length_sec", {"min": 25, "max": 45, "target": 32})["target"] = opt_dur
                    summary["playbook_updates"].append(f"Optimal Reel length tuned to {opt_dur}s")
                if cuts:
                    opt_cut = round(statistics.mean(cuts), 2)
                    p_rules.setdefault("avg_shot_length_sec", {"min": 1.2, "max": 2.5, "target": 1.8})["target"] = opt_cut
                    summary["playbook_updates"].append(f"Optimal average shot length tuned to {opt_cut}s")
                if hours:
                    # Top 2 posting hours by frequency among winning Reels
                    ranked_hours = sorted(set(hours), key=lambda h: hours.count(h), reverse=True)[:2]
                    p_rules["best_posted_hours"] = ranked_hours
                    summary["playbook_updates"].append(f"Best posting hours: {ranked_hours}")
                if hooks:
                    top_hooks = sorted(set(hooks), key=lambda h: hooks.count(h), reverse=True)[:4]
                    p_rules["top_hook_structures"] = top_hooks

                notes = pdoc.setdefault("notes", [])
                for upd in summary["playbook_updates"]:
                    line = f"[Retrospective] {upd}"
                    if line not in notes:
                        notes.append(line)
                pdoc["notes"] = notes[-25:]
                pdoc["updated_at"] = now_iso()

    return summary


# ------------------------------------------------------------------ Full Elena Run
def run_scan(
    *,
    dry_run: bool = False,
    include_retrospective: bool = True,
    return_to_idle: bool = True,
) -> dict[str, Any]:
    """Run Elena's full research + blueprint + learning sync with live floor status updates."""
    paths.ensure_dirs()
    started = time.monotonic()

    def _progress(pct: float, msg: str) -> None:
        state_manager.set_agent_status("elena", AgentStatus.WORKING, msg, pct)

    try:
        _progress(5, "Validating creators_watchlist.json & my_ideas.json")
        norm = intake.normalize_all()

        _progress(15, "Scanning active reference creators")
        creators_res = scrape_creators(dry_run=dry_run, progress_cb=_progress)

        _progress(55, "Building shootable hook blueprints for queued ideas")
        bp_res = generate_idea_blueprints(dry_run=dry_run, progress_cb=_progress)

        retro_res: dict[str, Any] = {
            "posts_evaluated": 0,
            "baseline_score": None,
            "promoted": [],
            "demoted": [],
            "retired": [],
            "playbook_updates": [],
        }
        if include_retrospective:
            _progress(85, "Running closed-loop Playbook Learning Retrospective")
            retro_res = run_learning_retrospective()

        # Verify HookLibraryDoc contract stays valid
        HookLibraryDoc.model_validate(read_json(paths.HOOK_LIBRARY_FILE, {}) or {})

        summary_line = (
            f"Scan complete: {creators_res['videos_analyzed']} videos, "
            f"{len(creators_res['templates_added'])} new templates, "
            f"{bp_res['blueprints_created']} blueprints, "
            f"{len(retro_res['promoted'])} promoted"
        )
        state_manager.set_agent_status(
            "elena",
            AgentStatus.DONE,
            summary_line,
            100,
            output_files=bp_res.get("output_files") or ["memory/hook_library.json", "memory/creative_playbook.json"],
        )
        if return_to_idle:
            state_manager.set_agent_status(
                "elena",
                AgentStatus.IDLE,
                f"Ready — {summary_line}",
            )

        return {
            "ok": True,
            "dry_run": dry_run,
            "elapsed_sec": round(time.monotonic() - started, 2),
            "normalized": norm,
            "creators": creators_res,
            "blueprints": bp_res,
            "retrospective": retro_res,
            "summary": summary_line,
        }
    except Exception as exc:
        state_manager.set_agent_status(
            "elena",
            AgentStatus.ERROR,
            f"Research scan failed: {exc}",
            error=str(exc),
        )
        raise


# ------------------------------------------------------------------ CLI
def _cli(argv: list[str]) -> int:
    ap = argparse.ArgumentParser(prog="python -m agents.researcher")
    ap.add_argument("--scan", action="store_true", help="Run full creator scan + blueprints + retrospective")
    ap.add_argument("--blueprints", action="store_true", help="Generate blueprints for queued ideas only")
    ap.add_argument("--retrospective", action="store_true", help="Run Playbook Learning Retrospective only")
    ap.add_argument("--dry-run", action="store_true", help="Offline deterministic test mode (no yt-dlp/Gemini network calls)")
    args = ap.parse_args(argv)

    if args.blueprints:
        res = generate_idea_blueprints(dry_run=args.dry_run)
    elif args.retrospective:
        res = run_learning_retrospective()
    else:
        res = run_scan(dry_run=args.dry_run)

    print(json.dumps(res, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(_cli(sys.argv[1:]))
