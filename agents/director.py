"""Agent 2: Marcus — Creative Director (agents/director.py).

Reads raw clips + optional `brief.txt` from `inbox/<project>/`, along with
`config/series_state.json`, `config/my_ideas.json`, `memory/hook_library.json`,
and `memory/creative_playbook.json`.

Enforces editorial standards:
  1. 0.5-Second Sensory Rule: Cut 0 opens immediately (00:00) on a 1.5–2.5s peak
     visual payoff preview (cheese pull, crisp sizzle, glaze pour, plated dish).
  2. Dead-Air Removal: Trims static/low-energy opening & trailing pauses; targets
     1.2–2.5s snappy cuts (25–45s total when raw footage supports it, or proportional
     10–25s when short raw clips are supplied).
  3. Mixed-Angle Continuity: Tags every cut with `framing` (`overhead`, `side_tripod`,
     `closeup_handheld`), `motion_hint` (`micro_zoom` on static `side_tripod` shots),
     and concise beat `overlay_text` for Devon's hybrid ASMR captions.

Outputs validated `workspace/<project>/edl.json`.

CLI:
  python -m agents.director <project> [--dry-run]
"""
from __future__ import annotations

import argparse
import json
import logging
import re
import sys
import time
from pathlib import Path
from typing import Any, Optional

from agents import researcher, state_manager
from core import intake, llm_client, media, paths, settings
from core.jsonstore import now_iso, read_json, write_json
from core.schemas import (
    AgentStatus,
    CaptionBrief,
    EdlCut,
    EdlDocument,
    FramingType,
    ThumbnailCandidate,
)

log = logging.getLogger("simmer.marcus")


# ------------------------------------------------------------------ Brief & Context
def _parse_brief(brief_path: Path, project: str) -> dict[str, Any]:
    raw_text = ""
    kv: dict[str, str] = {}
    if brief_path.is_file():
        raw_text = brief_path.read_text(encoding="utf-8", errors="replace").strip()
        for line in raw_text.splitlines():
            m = re.match(r"^\s*([a-zA-Z0-9 _-]+?)\s*:\s*(.+?)\s*$", line)
            if m:
                k = m.group(1).strip().lower().replace(" ", "_")
                kv[k] = m.group(2).strip()

    pretty_project = re.sub(r"^(?:sample_|\d{4}-\d{2}-\d{2}_)", "", project).replace("_", " ").strip().title()
    dish_title = kv.get("dish") or kv.get("dish_name") or kv.get("title") or pretty_project or project
    currency = settings.get("studio.currency", "RM")
    cost = kv.get("cost") or kv.get("estimated_cost") or kv.get("budget") or f"{currency}9"
    cook_raw = kv.get("cook_time") or kv.get("time") or kv.get("minutes") or "12"
    m_time = re.search(r"\d+", str(cook_raw))
    cook_time = int(m_time.group(0)) if m_time else 12
    ing_raw = kv.get("ingredients") or kv.get("key_ingredients") or ""
    ingredients = [x.strip() for x in re.split(r"[,;|]", ing_raw) if x.strip()]
    note = kv.get("note") or kv.get("notes") or raw_text

    return {
        "dish_title": dish_title,
        "estimated_cost": cost,
        "cook_time_min": cook_time,
        "key_ingredients": ingredients,
        "note": note,
        "raw": raw_text,
    }


def _match_idea(project: str, brief: dict[str, Any], ideas_doc: dict[str, Any]) -> Optional[dict[str, Any]]:
    ideas = [i for i in (ideas_doc.get("ideas") or []) if i.get("status") != "published"]
    if not ideas:
        return None
    tokens = set(re.findall(r"[a-z0-9]{3,}", f"{project} {brief['dish_title']} {brief['note']}".lower()))
    best: Optional[dict[str, Any]] = None
    best_score = 0
    for idea in ideas:
        itokens = set(re.findall(r"[a-z0-9]{3,}", str(idea.get("concept", "")).lower()))
        overlap = len(tokens & itokens)
        if overlap > best_score:
            best_score = overlap
            best = idea
    if best is not None:
        return best
    # Prefer queued idea with an existing blueprint if available
    for idea in reversed(ideas):
        if idea.get("status") == "queued":
            return idea
    return ideas[-1]


def _infer_framing(filename: str) -> FramingType:
    low = filename.lower()
    if any(k in low for k in ("overhead", "top", "flatlay", "prep", "board")):
        return "overhead"
    if any(k in low for k in ("tripod", "side", "pan", "sear", "stove", "wok")):
        return "side_tripod"
    return "closeup_handheld"


# ------------------------------------------------------------------ OpenCV Clip Analysis
def _analyze_clip(clip_path: Path, frames_dir: Path, max_previews: int = 2) -> dict[str, Any]:
    probe = media.probe_video(clip_path)
    dur = float(probe.get("duration_sec") or 0.0)
    framing = _infer_framing(clip_path.name)

    samples: list[dict[str, Any]] = []
    previews: list[Path] = []
    try:
        import cv2
        import numpy as np

        cap = cv2.VideoCapture(str(clip_path))
        if cap.isOpened():
            fps = float(cap.get(cv2.CAP_PROP_FPS) or 30.0)
            total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
            if total_frames > 0 and fps > 0:
                dur = max(dur, total_frames / fps)
                step_sec = 0.5
                t = 0.0
                prev_gray = None
                while t < dur:
                    fidx = min(total_frames - 1, max(0, int(t * fps)))
                    cap.set(cv2.CAP_PROP_POS_FRAMES, fidx)
                    ok, frame = cap.read()
                    if ok and frame is not None:
                        small = cv2.resize(frame, (270, 480))
                        gray = cv2.cvtColor(small, cv2.COLOR_BGR2GRAY)
                        hsv = cv2.cvtColor(small, cv2.COLOR_BGR2HSV)
                        sat = float(hsv[:, :, 1].mean())
                        edges = float(cv2.Laplacian(gray, cv2.CV_64F).var())
                        motion = float(np.abs(gray.astype("float32") - prev_gray.astype("float32")).mean()) if prev_gray is not None else 4.0
                        prev_gray = gray
                        # Combined culinary payoff & visual richness score
                        energy = round((sat * 0.45) + min(edges, 800.0) * 0.08 + motion * 1.6, 2)
                        samples.append({"t": round(t, 2), "energy": energy, "sat": round(sat, 1), "motion": round(motion, 1), "frame": small})
                    t += step_sec
            cap.release()
    except Exception as exc:
        log.warning("OpenCV analysis partial for %s: %s", clip_path.name, exc)

    dur = max(1.0, round(dur, 2))
    # Trim static dead-air edges if clip is long enough
    if len(samples) >= 4:
        energies = [s["energy"] for s in samples]
        med = sorted(energies)[len(energies) // 2]
        active = [s for s in samples if s["energy"] >= med * 0.55]
        active_start = active[0]["t"] if active else 0.0
        active_end = min(dur, (active[-1]["t"] + 0.5) if active else dur)
        if active_end - active_start < 1.5:
            active_start, active_end = 0.0, dur
    else:
        active_start, active_end = 0.0, dur

    peak_sample = max(samples, key=lambda s: s["energy"]) if samples else {"t": round(dur * 0.4, 2), "energy": 50.0}

    # Save representative preview JPEGs for vision LLM
    frames_dir.mkdir(parents=True, exist_ok=True)
    if samples:
        chosen_samples = sorted({0, len(samples) // 2})
        if max_previews >= 2 and peak_sample in samples:
            p_idx = samples.index(peak_sample)
            chosen_samples = sorted({p_idx, 0})[:max_previews]
        for idx in chosen_samples[:max_previews]:
            s = samples[idx]
            if "frame" in s:
                out_img = frames_dir / f"{clip_path.stem}_{s['t']:.1f}s.jpg"
                try:
                    import cv2

                    cv2.imwrite(str(out_img), s["frame"], [int(cv2.IMWRITE_JPEG_QUALITY), 82])
                    previews.append(out_img)
                except Exception:
                    pass

    return {
        "clip": clip_path.name,
        "path": str(clip_path),
        "duration_sec": dur,
        "framing": framing,
        "active_start": round(active_start, 2),
        "active_end": round(active_end, 2),
        "peak_t": float(peak_sample["t"]),
        "peak_energy": float(peak_sample["energy"]),
        "has_audio": probe.get("has_audio", False),
        "previews": previews,
    }


# ------------------------------------------------------------------ Deterministic EDL Builder
def _beat_caption_for_role(role: str, dish: str, cost: str, cook_min: int, idx: int) -> str:
    if role == "prep":
        return f"Prep in {max(2, cook_min // 4)} mins"
    if role == "cook_action":
        return "High-heat sizzle + sear" if idx % 2 == 1 else "Toss in the sauce glaze"
    if role == "plating":
        return f"{dish} ({cost})"
    if role == "outro":
        return "Save recipe below"
    return f"{dish} — {cost}"


def _compute_reel_timestamps(cuts: list[EdlCut], candidates: list[ThumbnailCandidate]) -> list[ThumbnailCandidate]:
    """Map source-clip thumbnail timestamps onto exact positions inside assembled final_reel.mp4."""
    cursor = 0.0
    cut_windows: list[tuple[EdlCut, float]] = []
    for c in cuts:
        cut_windows.append((c, cursor))
        cursor += max(0.1, c.end_sec - c.start_sec)

    mapped: list[ThumbnailCandidate] = []
    for cand in candidates:
        reel_ts = cand.reel_timestamp_sec
        for cut, offset in cut_windows:
            if cut.clip == cand.clip and cut.start_sec <= cand.timestamp_sec <= cut.end_sec:
                reel_ts = round(offset + (cand.timestamp_sec - cut.start_sec), 2)
                break
        if reel_ts is None and cut_windows:
            # Fallback to first cut matching same clip, or midpoint of Cut 0
            for cut, offset in cut_windows:
                if cut.clip == cand.clip:
                    reel_ts = round(offset + (cut.end_sec - cut.start_sec) * 0.5, 2)
                    break
        if reel_ts is None:
            reel_ts = round(max(0.4, (cuts[0].end_sec - cuts[0].start_sec) * 0.5), 2)
        cand.reel_timestamp_sec = reel_ts
        mapped.append(cand)
    return mapped


def _build_deterministic_edl(
    *,
    project: str,
    clip_analyses: list[dict[str, Any]],
    brief: dict[str, Any],
    idea: Optional[dict[str, Any]],
    template: dict[str, Any],
    series_doc: dict[str, Any],
    playbook_doc: dict[str, Any],
) -> EdlDocument:
    rules = playbook_doc.get("rules") or {}
    opening_cfg = rules.get("opening") or {}
    payoff_cfg = opening_cfg.get("payoff_preview_sec") or {"min": 1.5, "max": 2.5}
    shot_cfg = rules.get("avg_shot_length_sec") or {"min": 1.2, "max": 2.5, "target": 1.8}

    payoff_len = float(max(1.5, min(2.5, float(payoff_cfg.get("min", 1.5)) + 0.5)))
    target_cut_len = float(max(1.2, min(2.5, float(template.get("avg_cut_sec") or shot_cfg.get("target", 1.8)))))

    # 1. Pick peak payoff clip for Cut 0 (0.5-Second Sensory Rule — never open on cold pan!)
    def _payoff_rank(ca: dict[str, Any]) -> tuple[int, float]:
        name_bonus = 1 if any(k in ca["clip"].lower() for k in ("payoff", "glaze", "pull", "finish", "closeup")) else 0
        return (name_bonus, float(ca["peak_energy"]))

    payoff_clip = max(clip_analyses, key=_payoff_rank)
    p_dur = payoff_clip["duration_sec"]
    p_len = min(payoff_len, max(1.0, p_dur - 0.1))
    if p_dur >= 1.6:
        p_len = max(1.5, min(2.5, p_len))
    p_start = max(0.0, min(p_dur - p_len, payoff_clip["peak_t"] - p_len * 0.4))
    p_end = min(p_dur, round(p_start + p_len, 2))
    p_start = round(max(0.0, p_end - p_len), 2)

    dish = brief["dish_title"]
    cost = brief["estimated_cost"]
    cook_min = int(brief["cook_time_min"])
    bp = (idea or {}).get("blueprint") or {}
    hook_text = str(bp.get("hook_text") or "").strip()
    if not hook_text:
        hook_text = f"{cook_min}-minute {dish} for {cost}"

    cover_headline = " ".join(f"{cost} {dish}".split()[:5])
    if len(cover_headline.split()) < 3:
        cover_headline = f"{cost} {dish} Now".strip()
        cover_headline = " ".join(cover_headline.split()[:5])

    cuts: list[EdlCut] = [
        EdlCut(
            cut_index=0,
            clip=payoff_clip["clip"],
            start_sec=p_start,
            end_sec=p_end,
            framing="closeup_handheld",
            motion_hint="cut_on_action",
            role="payoff_hook",
            overlay_text=hook_text,
            notes="0.5s sensory payoff preview opening",
        )
    ]

    # 2. Arrange remaining clips chronologically (overhead prep -> side_tripod sear -> closeup finish)
    ordered = sorted(
        clip_analyses,
        key=lambda c: (
            0 if c["framing"] == "overhead" else (1 if c["framing"] == "side_tripod" else 2),
            c["clip"],
        ),
    )

    cut_idx = 1
    for ca in ordered:
        cdur = ca["duration_sec"]
        a_start = max(0.0, ca["active_start"])
        a_end = min(cdur, ca["active_end"])
        if a_end - a_start < 1.2:
            a_start, a_end = 0.0, cdur

        # If this is the payoff clip, focus body cuts on non-overlapping portion when possible
        if ca["clip"] == payoff_clip["clip"] and a_end - a_start > 2.8:
            a_start = round(min(a_end - 1.5, p_end * 0.5), 2)

        cursor = round(a_start, 2)
        role = "prep" if ca["framing"] == "overhead" else ("cook_action" if ca["framing"] == "side_tripod" else "plating")
        while cursor + 1.15 <= a_end and len(cuts) < 18:
            seg_end = round(min(a_end, cursor + target_cut_len), 2)
            # Avoid leaving a tiny leftover sliver < 1.0s
            if a_end - seg_end < 1.0:
                seg_end = round(a_end, 2)
            if seg_end - cursor < 0.8:
                break
            motion = "micro_zoom" if ca["framing"] == "side_tripod" else "cut_on_action"
            cuts.append(
                EdlCut(
                    cut_index=cut_idx,
                    clip=ca["clip"],
                    start_sec=cursor,
                    end_sec=seg_end,
                    framing=ca["framing"],
                    motion_hint=motion,
                    role=role,
                    overlay_text=_beat_caption_for_role(role, dish, cost, cook_min, cut_idx),
                    notes=f"{ca['framing']} continuity beat",
                )
            )
            cut_idx += 1
            cursor = seg_end

    # Ensure target_duration is within EdlDocument bounds cleanly
    total_dur = round(sum(c.end_sec - c.start_sec for c in cuts), 2)
    avg_cut = round(total_dur / max(1, len(cuts)), 2)

    candidates = [
        ThumbnailCandidate(
            clip=payoff_clip["clip"],
            timestamp_sec=round((p_start + p_end) / 2.0, 2),
            reason="Peak visual payoff frame from opening hook",
        )
    ]
    for ca in clip_analyses:
        if ca["clip"] != payoff_clip["clip"]:
            candidates.append(
                ThumbnailCandidate(
                    clip=ca["clip"],
                    timestamp_sec=round(min(ca["duration_sec"] - 0.35, max(0.35, ca["peak_t"])), 2),
                    reason=f"Peak energy frame from {ca['framing']} clip",
                )
            )
            if len(candidates) >= 3:
                break

    candidates = _compute_reel_timestamps(cuts, candidates)

    source_type = "hybrid" if idea else "creator_ref"
    return EdlDocument(
        version=1,
        project=project,
        template_used=str(template.get("id") or "seed_payoff_first_quick"),
        idea_id_used=(idea or {}).get("id"),
        source_type=source_type,  # type: ignore[arg-type]
        hook_type=str(template.get("hook_type") or "payoff_preview"),
        hook_text=hook_text,
        cover_headline=cover_headline,
        target_duration_sec=max(4.0, min(89.0, total_dur)),
        avg_cut_sec=max(0.4, min(6.0, avg_cut)),
        cuts=cuts,
        thumbnail_candidates=candidates,
        caption_brief=CaptionBrief(
            dish_title=dish,
            estimated_cost=cost,
            cook_time_min=cook_min,
            key_ingredients=brief.get("key_ingredients") or [dish],
            save_trigger_cta=str(
                bp.get("save_trigger_cta")
                or f"Save this {cost} recipe for busy weeknights — exact steps in caption."
            ),
            series_day=series_doc.get("current_day") if series_doc.get("active") else None,
        ),
        created_at=now_iso(),
    )


def _refine_with_llm(
    *,
    base_edl: EdlDocument,
    clip_analyses: list[dict[str, Any]],
    brief: dict[str, Any],
    playbook_doc: dict[str, Any],
    dry_run: bool,
) -> tuple[EdlDocument, str]:
    previews: list[Path] = []
    for ca in clip_analyses:
        previews.extend(ca.get("previews") or [])
    clip_meta = [
        {
            "clip": ca["clip"],
            "duration_sec": ca["duration_sec"],
            "suggested_framing": ca["framing"],
            "peak_t": ca["peak_t"],
        }
        for ca in clip_analyses
    ]
    prompt = f"""You are Marcus, Creative Director at Simmer & Cut Studio.
Review these raw cooking clip keyframes + baseline EDL and refine the editorial hook, cut sequence, framing continuity, and cover headline.

Rules:
- Cut 0 MUST stay a 1.5–2.5s visual payoff preview (no cold pan openings).
- Keep cuts snappy (1.2–2.5s), removing dead air.
- Use `micro_zoom` motion_hint on static `side_tripod` shots.
- Keep `cover_headline` strictly 3–5 punchy words.

Brief: {json.dumps(brief)}
Clips available (NEVER exceed clip duration_sec): {json.dumps(clip_meta)}
Playbook rules: {json.dumps(playbook_doc.get('rules', {}))}
Baseline EDL: {base_edl.model_dump_json()}

Return STRICT JSON matching:
{{
  "hook_text": "...",
  "cover_headline": "3 to 5 punchy words",
  "cuts": [
    {{
      "cut_index": 0,
      "clip": "<exact clip filename>",
      "start_sec": 0.0,
      "end_sec": 2.0,
      "framing": "closeup_handheld" | "overhead" | "side_tripod",
      "motion_hint": "cut_on_action" | "micro_zoom" | "static",
      "role": "payoff_hook" | "prep" | "cook_action" | "plating" | "outro",
      "overlay_text": "concise beat label <= 45 chars"
    }}
  ],
  "save_trigger_cta": "..."
}}"""

    data, provider = llm_client.generate_json(
        prompt,
        images=previews[:6],
        agent_id="marcus",
        temperature=0.45,
        dry_run=dry_run,
    )
    if not data:
        return base_edl, provider

    dur_by_clip = {ca["clip"]: float(ca["duration_sec"]) for ca in clip_analyses}
    valid_cuts: list[EdlCut] = []
    for raw_c in data.get("cuts") or []:
        if not isinstance(raw_c, dict):
            continue
        cname = str(raw_c.get("clip") or "").strip()
        if cname not in dur_by_clip:
            continue
        max_d = dur_by_clip[cname]
        s = round(max(0.0, min(max_d - 0.6, float(raw_c.get("start_sec") or 0.0))), 2)
        e = round(max(s + 0.6, min(max_d, float(raw_c.get("end_sec") or max_d))), 2)
        if e - s < 0.6:
            continue
        framing = raw_c.get("framing")
        if framing not in ("overhead", "side_tripod", "closeup_handheld"):
            framing = _infer_framing(cname)
        motion = raw_c.get("motion_hint")
        if motion not in ("micro_zoom", "static", "cut_on_action"):
            motion = "micro_zoom" if framing == "side_tripod" else "cut_on_action"
        role = raw_c.get("role")
        if role not in ("payoff_hook", "prep", "cook_action", "plating", "outro"):
            role = "payoff_hook" if len(valid_cuts) == 0 else "cook_action"
        valid_cuts.append(
            EdlCut(
                cut_index=len(valid_cuts),
                clip=cname,
                start_sec=s,
                end_sec=e,
                framing=framing,
                motion_hint=motion,
                role=role,
                overlay_text=str(raw_c.get("overlay_text") or "")[:64],
            )
        )

    if len(valid_cuts) < 2:
        return base_edl, "offline"

    # Enforce 1.5–2.5s Cut 0 payoff duration whenever clip length allows
    c0 = valid_cuts[0]
    c0.role = "payoff_hook"
    max0 = dur_by_clip[c0.clip]
    if max0 >= 1.6:
        dur0 = c0.end_sec - c0.start_sec
        if dur0 < 1.5:
            c0.end_sec = round(min(max0, c0.start_sec + 1.8), 2)
            c0.start_sec = round(max(0.0, c0.end_sec - 1.8), 2)
        elif dur0 > 2.5:
            c0.end_sec = round(c0.start_sec + 2.3, 2)

    updated = base_edl.model_copy(deep=True)
    updated.cuts = valid_cuts
    if data.get("hook_text"):
        updated.hook_text = str(data["hook_text"])[:110]
        updated.cuts[0].overlay_text = updated.hook_text
    if data.get("cover_headline"):
        words = str(data["cover_headline"]).split()[:5]
        if len(words) >= 2:
            updated.cover_headline = " ".join(words)
    if data.get("save_trigger_cta"):
        updated.caption_brief.save_trigger_cta = str(data["save_trigger_cta"])[:140]

    total = round(sum(c.end_sec - c.start_sec for c in valid_cuts), 2)
    updated.target_duration_sec = max(4.0, min(89.0, total))
    updated.avg_cut_sec = round(total / len(valid_cuts), 2)
    updated.thumbnail_candidates = _compute_reel_timestamps(valid_cuts, updated.thumbnail_candidates)

    try:
        return EdlDocument.model_validate(updated.model_dump()), provider
    except Exception:
        return base_edl, "offline"


# ------------------------------------------------------------------ Public Runner
def create_edl(
    project: str,
    *,
    dry_run: bool = False,
    return_to_idle: bool = True,
) -> dict[str, Any]:
    """Run Marcus's Creative Direction pipeline on `inbox/<project>/` and write `edl.json`."""
    paths.ensure_dirs()
    started = time.monotonic()
    inbox_dir = paths.project_inbox(project)
    ws_dir = paths.project_workspace(project)
    edl_path = ws_dir / "edl.json"

    try:
        state_manager.set_agent_status(
            "marcus",
            AgentStatus.WORKING,
            f"Reviewing raw footage in inbox/{project}/",
            10,
            project=project,
        )
        clips = media.list_video_clips(inbox_dir)
        if not clips:
            raise FileNotFoundError(f"No video clips found in inbox/{project}/")

        brief = _parse_brief(inbox_dir / "brief.txt", project)
        series_doc = read_json(paths.SERIES_FILE, {"current_day": 1, "active": True}) or {"current_day": 1, "active": True}
        ideas_doc = read_json(paths.IDEAS_FILE, {"ideas": []}) or {"ideas": []}
        hook_doc = read_json(paths.HOOK_LIBRARY_FILE, {"templates": []}) or {"templates": []}
        playbook_doc = read_json(paths.PLAYBOOK_FILE, {"rules": {}}) or {"rules": {}}

        matched_idea = _match_idea(project, brief, ideas_doc)
        cat = (matched_idea or {}).get("category") or intake.categorize_idea(f"{project} {brief['note']}")
        best_template = researcher.select_best_template(cat, hook_doc.get("templates") or [])

        state_manager.set_agent_status(
            "marcus",
            AgentStatus.WORKING,
            f"Scoring {len(clips)} clips for 0.5s sensory payoff & framing",
            45,
            project=project,
        )
        frames_dir = ws_dir / "director_frames"
        clip_analyses = [_analyze_clip(c, frames_dir) for c in clips]

        base_edl = _build_deterministic_edl(
            project=project,
            clip_analyses=clip_analyses,
            brief=brief,
            idea=matched_idea,
            template=best_template,
            series_doc=series_doc,
            playbook_doc=playbook_doc,
        )

        state_manager.set_agent_status(
            "marcus",
            AgentStatus.WORKING,
            f"Validating EDL ({len(base_edl.cuts)} cuts, {base_edl.target_duration_sec:.1f}s)",
            80,
            project=project,
        )
        final_edl, provider = _refine_with_llm(
            base_edl=base_edl,
            clip_analyses=clip_analyses,
            brief=brief,
            playbook_doc=playbook_doc,
            dry_run=dry_run,
        )
        final_edl = EdlDocument.model_validate(final_edl.model_dump())

        payload = final_edl.model_dump()
        payload["llm_provider"] = provider
        write_json(edl_path, payload)

        rel_edl = f"workspace/{project}/edl.json"
        summary = f"EDL approved: {len(final_edl.cuts)} cuts ({final_edl.target_duration_sec:.1f}s) for {project}"
        state_manager.set_agent_status(
            "marcus",
            AgentStatus.DONE,
            summary,
            100,
            project=project,
            output_files=[rel_edl],
        )
        if return_to_idle:
            state_manager.set_agent_status(
                "marcus",
                AgentStatus.IDLE,
                f"Last EDL: {project}",
                project=project,
                output_files=[rel_edl],
            )

        return {
            "ok": True,
            "project": project,
            "edl_path": str(edl_path),
            "llm_provider": provider,
            "cuts_count": len(final_edl.cuts),
            "duration_sec": final_edl.target_duration_sec,
            "elapsed_sec": round(time.monotonic() - started, 2),
            "edl": payload,
        }
    except Exception as exc:
        state_manager.set_agent_status(
            "marcus",
            AgentStatus.ERROR,
            f"Creative direction failed: {exc}",
            project=project,
            error=str(exc),
        )
        raise


def _cli(argv: list[str]) -> int:
    ap = argparse.ArgumentParser(prog="python -m agents.director")
    ap.add_argument("project", help="Project folder inside inbox/<project>/")
    ap.add_argument("--dry-run", action="store_true", help="Skip external LLM calls and generate deterministic EDL")
    args = ap.parse_args(argv)

    res = create_edl(args.project, dry_run=args.dry_run)
    print(json.dumps({k: v for k, v in res.items() if k != "edl"}, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(_cli(sys.argv[1:]))
