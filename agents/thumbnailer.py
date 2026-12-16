"""Agent 4: Chloe — Art Director (agents/thumbnailer.py).

Extracts candidate frames (+/- 0.3s) around Marcus's `thumbnail_candidates`,
filters motion blur with OpenCV Laplacian variance, scores appetite warmth, asks
Gemini / local Vision LLM (with `copywriting`, `ab-testing`, and `frontend-design`
skills injected) to pick the #1 peak appetite-appeal frame + 3–5 word bold headline,
and renders a 1080x1920 `cover.jpg` with the headline & gradient strictly locked inside
the center 1080x1080 profile-grid safe square (y = 420..1500).

CLI:
  python -m agents.thumbnailer <project> [--dry-run]
"""
from __future__ import annotations

import argparse
import json
import logging
import shutil
import sys
import textwrap
import time
from pathlib import Path
from typing import Any, Optional

from PIL import Image, ImageDraw, ImageFont

from agents import state_manager
from core import brand_kit, llm_client, paths
from core.jsonstore import now_iso, write_json
from core.schemas import AgentStatus, EdlDocument

log = logging.getLogger("simmer.chloe")

COVER_W = 1080
COVER_H = 1920
SAFE_TOP = 420     # 1080x1080 center square spans y=420..1500
SAFE_BOTTOM = 1500
MIN_LAPLACIAN_VAR = 60.0


# ------------------------------------------------------------------ Font Loader
def _load_bold_font(
    size: int,
    font_name: Optional[str] = None,
) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    candidates: list[Path] = []
    if font_name:
        resolved = brand_kit.resolve_font_path(font_name)
        if resolved is not None:
            candidates.append(resolved)
    if paths.FONTS_DIR.is_dir():
        candidates.extend(sorted(paths.FONTS_DIR.glob("*.ttf")))
        candidates.extend(sorted(paths.FONTS_DIR.glob("*.otf")))
    candidates.extend(
        [
            Path(r"C:\Windows\Fonts\seguibl.ttf"),
            Path(r"C:\Windows\Fonts\arialbd.ttf"),
            Path(r"C:\Windows\Fonts\calibrib.ttf"),
            Path(r"C:\Windows\Fonts\verdanab.ttf"),
        ]
    )
    for fp in candidates:
        if fp.is_file():
            try:
                return ImageFont.truetype(str(fp), size=size)
            except Exception:
                continue
    return ImageFont.load_default()


# ------------------------------------------------------------------ OpenCV Extraction & Scoring
def _score_frame(bgr_frame) -> tuple[float, float, float]:
    """Return `(laplacian_var, appetite_warmth, combined_score)` for an OpenCV BGR image."""
    import cv2
    import numpy as np

    gray = cv2.cvtColor(bgr_frame, cv2.COLOR_BGR2GRAY)
    lap_var = float(cv2.Laplacian(gray, cv2.CV_64F).var())

    hsv = cv2.cvtColor(bgr_frame, cv2.COLOR_BGR2HSV)
    sat = float(hsv[:, :, 1].mean()) / 255.0
    val = float(hsv[:, :, 2].mean()) / 255.0
    hue = hsv[:, :, 0]
    # Warm culinary hues (red/orange/golden yellow): OpenCV H in [0..35] or [165..180]
    warm_mask = ((hue <= 35) | (hue >= 165)) & (hsv[:, :, 1] > 45)
    warm_ratio = float(np.mean(warm_mask))

    # Avoid very dark or blown-out overexposed frames
    exposure_bonus = 1.0 - min(1.0, abs(val - 0.56) * 1.4)
    appetite_warmth = round((sat * 0.45 + warm_ratio * 0.35 + exposure_bonus * 0.20) * 100.0, 2)
    combined = round(min(lap_var, 600.0) * 0.12 + appetite_warmth, 2)
    return round(lap_var, 2), appetite_warmth, combined


def _extract_candidates(
    edl: EdlDocument,
    inbox_dir: Path,
    final_mp4: Path,
    out_dir: Path,
) -> list[dict[str, Any]]:
    import cv2

    out_dir.mkdir(parents=True, exist_ok=True)
    use_final = final_mp4.is_file()
    candidates = edl.thumbnail_candidates or []
    if not candidates and edl.cuts:
        from core.schemas import ThumbnailCandidate

        c0 = edl.cuts[0]
        candidates = [
            ThumbnailCandidate(
                clip=c0.clip,
                timestamp_sec=round((c0.start_sec + c0.end_sec) * 0.5, 2),
                reel_timestamp_sec=round((c0.end_sec - c0.start_sec) * 0.5, 2),
                reason="Cut 0 payoff fallback",
            )
        ]

    extracted: list[dict[str, Any]] = []
    offsets = (-0.30, -0.15, 0.0, 0.15, 0.30)

    for c_idx, cand in enumerate(candidates):
        raw_clip: Optional[Path] = None
        try:
            raw_clip = paths.resolve_inbox_clip(cand.clip, inbox_dir)
        except FileNotFoundError:
            raw_clip = None
        # Prefer the clean raw source clip (no burned captions) whenever present
        if raw_clip is not None and raw_clip.is_file():
            video_src = raw_clip
            base_t = float(cand.timestamp_sec)
        elif use_final and cand.reel_timestamp_sec is not None:
            video_src = final_mp4
            base_t = float(cand.reel_timestamp_sec)
        else:
            continue

        cap = cv2.VideoCapture(str(video_src))
        if not cap.isOpened():
            continue
        try:
            fps = float(cap.get(cv2.CAP_PROP_FPS) or 30.0)
            total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
            dur = total_frames / fps if (fps > 0 and total_frames > 0) else 0.0
            if dur <= 0:
                continue

            for d_idx, delta in enumerate(offsets):
                ts = max(0.05, min(dur - 0.05, base_t + delta))
                frame_idx = min(total_frames - 1, max(0, int(round(ts * fps))))
                cap.set(cv2.CAP_PROP_POS_FRAMES, frame_idx)
                ok, frame = cap.read()
                if not ok or frame is None:
                    continue
                lap_var, warmth, combined = _score_frame(frame)
                fp = out_dir / f"cand_{c_idx}_{d_idx}_{ts:.2f}s.jpg"
                cv2.imwrite(str(fp), frame, [int(cv2.IMWRITE_JPEG_QUALITY), 92])
                extracted.append(
                    {
                        "path": fp,
                        "filename": fp.name,
                        "source_video": video_src.name,
                        "timestamp_sec": round(ts, 2),
                        "laplacian_var": lap_var,
                        "appetite_warmth": warmth,
                        "combined_score": combined,
                    }
                )
        finally:
            cap.release()

    return extracted


def filter_sharp_candidates(frames: list[dict[str, Any]], threshold: float = MIN_LAPLACIAN_VAR) -> list[dict[str, Any]]:
    """Reject motion-blurred frames via OpenCV Laplacian variance, keeping top sharpest items."""
    if not frames:
        return []
    sharp = [f for f in frames if float(f.get("laplacian_var", 0.0)) >= threshold]
    if not sharp:
        # Soft-footage fallback: keep top sharpest half so a cover can still render
        by_sharp = sorted(frames, key=lambda f: float(f.get("laplacian_var", 0.0)), reverse=True)
        sharp = by_sharp[: max(1, (len(by_sharp) + 1) // 2)]
    return sorted(sharp, key=lambda f: float(f.get("combined_score", 0.0)), reverse=True)[:5]


def normalize_headline(text: str, edl: EdlDocument) -> str:
    """Strictly enforce a punchy 3–5 word headline for Chloe's 1080x1080 safe-square cover."""
    words = [w for w in str(text or "").strip().split() if w]
    if 3 <= len(words) <= 5:
        return " ".join(words)
    if len(words) > 5:
        return " ".join(words[:5])
    # Too short (<3 words): pad from cost / dish_title cleanly
    fallback_words = (
        f"{edl.caption_brief.estimated_cost} {edl.caption_brief.dish_title}"
    ).split()
    if len(fallback_words) < 3:
        fallback_words.extend(["Quick", "Recipe"])
    return " ".join(fallback_words[:5])


def _build_variant_b_headline(edl: EdlDocument, primary_headline: str) -> str:
    """Create a curiosity/value A/B cover headline distinct from Variant A (3–5 words)."""
    cost = str(edl.caption_brief.estimated_cost or "").strip()
    mins = int(edl.caption_brief.cook_time_min or 15)
    candidates = [
        f"{cost} BETTER THAN TAKEOUT" if cost else f"READY IN {mins} MIN",
        f"READY IN {mins} MIN" if mins > 0 else "TRY THIS DINNER TONIGHT",
        f"SKIP TAKEOUT MAKE {edl.caption_brief.dish_title}",
        "CRAVING THIS EVERY WEEK",
    ]
    primary_norm = " ".join(primary_headline.lower().split())
    for raw in candidates:
        cand = normalize_headline(raw, edl)
        if " ".join(cand.lower().split()) != primary_norm:
            return cand
    return normalize_headline("MAKE THIS DISH TONIGHT", edl)


def _pick_variant_b_frame(sharp_top: list[dict[str, Any]], chosen_a: dict[str, Any]) -> dict[str, Any]:
    """Select the #2 strongest appetite frame distinct from Variant A."""
    a_name = str(chosen_a.get("filename", ""))
    a_src = str(chosen_a.get("source_video", ""))
    a_ts = float(chosen_a.get("timestamp_sec", 0.0))
    for cand in sharp_top:
        if cand.get("filename") == a_name:
            continue
        if str(cand.get("source_video", "")) != a_src or abs(float(cand.get("timestamp_sec", 0.0)) - a_ts) >= 0.25:
            return cand
    for cand in sharp_top:
        if cand.get("filename") != a_name:
            return cand
    return chosen_a


# ------------------------------------------------------------------ 1080x1920 Safe-Square Render
def render_cover_image(
    frame_path: Path,
    headline: str,
    *,
    cost_time_pill: str = "",
    out_path: Path,
    pill_bg: tuple[int, int, int, int] = (229, 155, 62, 242),
    pill_fg: tuple[int, int, int, int] = (21, 18, 16, 255),
    font_name: Optional[str] = None,
) -> Path:
    """Render a 1080x1920 cover with subtle dark gradient & 3–5 word bold headline inside center 1080x1080 square."""
    with Image.open(frame_path) as src:
        img = src.convert("RGBA")

    # Center-crop & resize cleanly to 1080x1920
    sw, sh = img.size
    target_ratio = COVER_W / COVER_H
    src_ratio = sw / max(1, sh)
    if src_ratio > target_ratio:
        new_w = int(sh * target_ratio)
        left = (sw - new_w) // 2
        img = img.crop((left, 0, left + new_w, sh))
    elif src_ratio < target_ratio:
        new_h = int(sw / target_ratio)
        top = (sh - new_h) // 2
        img = img.crop((0, top, sw, top + new_h))
    img = img.resize((COVER_W, COVER_H), Image.Resampling.LANCZOS)

    # Subtle dark gradient band strictly inside center 1080x1080 safe square (y = 420..1500)
    overlay = Image.new("RGBA", (COVER_W, COVER_H), (0, 0, 0, 0))
    draw_ov = ImageDraw.Draw(overlay)
    band_top, band_bottom = 780, 1410
    band_mid = (band_top + band_bottom) // 2
    for y in range(band_top, band_bottom):
        if y <= band_mid:
            t = (y - band_top) / max(1, band_mid - band_top)
        else:
            t = 1.0 - (y - band_mid) / max(1, band_bottom - band_mid)
        alpha = int(175 * (t ** 1.15))
        draw_ov.line([(0, y), (COVER_W, y)], fill=(18, 14, 11, alpha))

    img = Image.alpha_composite(img, overlay)
    draw = ImageDraw.Draw(img)

    # Wrap bold 3-5 word headline inside x=80..1000, centered around y=1120 (safe square center!)
    headline_font = _load_bold_font(88, font_name=font_name)
    pill_font = _load_bold_font(36, font_name=font_name)

    wrapped_lines = textwrap.wrap(headline.upper(), width=14) or [headline.upper()]
    wrapped_lines = wrapped_lines[:3]

    line_heights: list[int] = []
    line_widths: list[int] = []
    for ln in wrapped_lines:
        bbox = draw.textbbox((0, 0), ln, font=headline_font)
        line_widths.append(bbox[2] - bbox[0])
        line_heights.append((bbox[3] - bbox[1]) + 18)

    total_text_h = sum(line_heights)
    start_y = max(SAFE_TOP + 120, min(SAFE_BOTTOM - total_text_h - 80, 1110 - total_text_h // 2))

    # Optional crisp copper badge right above the headline (inside y=420..1500)
    if cost_time_pill:
        pb = draw.textbbox((0, 0), cost_time_pill, font=pill_font)
        pw = (pb[2] - pb[0]) + 44
        ph = (pb[3] - pb[1]) + 22
        px0 = (COVER_W - pw) // 2
        py0 = max(SAFE_TOP + 30, start_y - ph - 26)
        draw.rounded_rectangle(
            [px0, py0, px0 + pw, py0 + ph],
            radius=ph // 2,
            fill=pill_bg,
        )
        draw.text(
            (COVER_W // 2, py0 + ph // 2),
            cost_time_pill,
            font=pill_font,
            fill=pill_fg,
            anchor="mm",
        )

    cur_y = start_y
    for idx, ln in enumerate(wrapped_lines):
        # Soft espresso drop shadow + parchment cream headline
        draw.text(
            (COVER_W // 2 + 3, cur_y + 4),
            ln,
            font=headline_font,
            fill=(15, 12, 10, 220),
            anchor="ma",
        )
        draw.text(
            (COVER_W // 2, cur_y),
            ln,
            font=headline_font,
            fill=(249, 243, 232, 255),
            anchor="ma",
        )
        cur_y += line_heights[idx]

    out_path.parent.mkdir(parents=True, exist_ok=True)
    img.convert("RGB").save(str(out_path), format="JPEG", quality=94, optimize=True)
    return out_path


# ------------------------------------------------------------------ Public Runner
def create_cover(
    project: str,
    *,
    dry_run: bool = False,
    return_to_idle: bool = True,
) -> dict[str, Any]:
    """Select the #1 crisp appetite-appeal frame and render `output/<project>/cover.jpg`."""
    paths.ensure_dirs()
    started = time.monotonic()
    inbox_dir = paths.project_inbox(project)
    ws_dir = paths.project_workspace(project)
    out_dir = paths.project_output(project)
    edl_path = ws_dir / "edl.json"
    final_mp4 = out_dir / "final_reel.mp4"
    cover_jpg = out_dir / "cover.jpg"

    try:
        state_manager.set_agent_status(
            "chloe",
            AgentStatus.WORKING,
            f"Extracting +/-0.3s cover candidates for {project}",
            15,
            project=project,
        )
        if not edl_path.is_file():
            raise FileNotFoundError(
                f"Missing EDL for project '{project}' (workspace/{project}/edl.json). "
                f"Run: python -m agents.director {project}"
            )
        edl = EdlDocument.model_validate(json.loads(edl_path.read_text(encoding="utf-8")))

        cand_dir = ws_dir / "cover_candidates"
        raw_frames = _extract_candidates(edl, inbox_dir, final_mp4, cand_dir)
        if not raw_frames:
            raise RuntimeError(f"Could not extract any candidate frames for {project}.")

        state_manager.set_agent_status(
            "chloe",
            AgentStatus.WORKING,
            f"Filtering motion blur across {len(raw_frames)} frames (Laplacian)",
            45,
            project=project,
        )
        sharp_top = filter_sharp_candidates(raw_frames)
        chosen = sharp_top[0]
        raw_headline = edl.cover_headline or f"{edl.caption_brief.estimated_cost} {edl.caption_brief.dish_title}"

        state_manager.set_agent_status(
            "chloe",
            AgentStatus.WORKING,
            "Selecting peak appetite frame & rendering 1080x1080-safe cover",
            75,
            project=project,
        )
        cand_summary = [
            {
                "index": i,
                "filename": c["filename"],
                "laplacian_var": c["laplacian_var"],
                "appetite_warmth": c["appetite_warmth"],
            }
            for i, c in enumerate(sharp_top)
        ]
        prompt = f"""You are Chloe, Art Director at Simmer & Cut Studio.
Inspect these sharp food candidate frames (index 0..{len(sharp_top) - 1}) and pick the #1 peak appetite-appeal cover frame plus a bold 3–5 word cover headline locked inside Instagram's center 1080x1080 grid square.

Dish: {edl.caption_brief.dish_title}
Estimated Cost: {edl.caption_brief.estimated_cost}
Cook Time: {edl.caption_brief.cook_time_min} min
Hook: {edl.hook_text}
Candidates: {json.dumps(cand_summary)}

Return STRICT JSON:
{{
  "selected_index": 0,
  "cover_headline": "3 to 5 punchy words",
  "variant_b_index": 1,
  "variant_b_headline": "3 to 5 distinct curiosity words for A/B test",
  "reason": "1 sentence explaining visual appetite appeal"
}}"""
        llm_res, provider = llm_client.generate_json(
            prompt,
            images=[c["path"] for c in sharp_top],
            agent_id="chloe",
            temperature=0.35,
            dry_run=dry_run,
        )
        reason = "Highest combined OpenCV Laplacian sharpness and warm culinary appetite score."
        chosen_b = _pick_variant_b_frame(sharp_top, chosen)
        raw_headline_b: Optional[str] = None
        if llm_res:
            idx = llm_res.get("selected_index")
            if isinstance(idx, int) and not isinstance(idx, bool) and 0 <= idx < len(sharp_top):
                chosen = sharp_top[idx]
                chosen_b = _pick_variant_b_frame(sharp_top, chosen)
            idx_b = llm_res.get("variant_b_index")
            if isinstance(idx_b, int) and not isinstance(idx_b, bool) and 0 <= idx_b < len(sharp_top) and idx_b != idx:
                chosen_b = sharp_top[idx_b]
            if llm_res.get("cover_headline"):
                raw_headline = str(llm_res["cover_headline"])
            if llm_res.get("variant_b_headline"):
                raw_headline_b = str(llm_res["variant_b_headline"])
            if llm_res.get("reason"):
                reason = str(llm_res["reason"])

        headline = normalize_headline(raw_headline, edl)
        headline_b = (
            normalize_headline(raw_headline_b, edl)
            if raw_headline_b
            else _build_variant_b_headline(edl, headline)
        )
        if " ".join(headline_b.lower().split()) == " ".join(headline.lower().split()):
            headline_b = _build_variant_b_headline(edl, headline)

        pill = f"{edl.caption_brief.estimated_cost} · {edl.caption_brief.cook_time_min} MIN"
        pill_b = f"{edl.caption_brief.cook_time_min} MIN · HOME RECIPE"

        cover_a_ws = ws_dir / "cover_a.jpg"
        cover_b_ws = ws_dir / "cover_b.jpg"
        cover_a_out = out_dir / "cover_a.jpg"
        cover_b_out = out_dir / "cover_b.jpg"

        bk = brand_kit.get_brand_kit()
        pill_bg_a = brand_kit.hex_to_rgba(bk["pill_bg_hex"], alpha=242)
        pill_fg_a = brand_kit.hex_to_rgba(bk["pill_fg_hex"], alpha=255)
        brand_font = str(bk.get("font_name") or "").strip() or None

        render_cover_image(
            chosen["path"],
            headline,
            cost_time_pill=pill,
            out_path=cover_a_ws,
            pill_bg=pill_bg_a,
            pill_fg=pill_fg_a,
            font_name=brand_font,
        )
        shutil.copy2(cover_a_ws, cover_a_out)
        shutil.copy2(cover_a_ws, cover_jpg)

        render_cover_image(
            chosen_b["path"],
            headline_b,
            cost_time_pill=pill_b,
            out_path=cover_b_ws,
            pill_bg=(111, 184, 138, 242),
            pill_fg=(18, 20, 17, 255),
            font_name=brand_font,
        )
        shutil.copy2(cover_b_ws, cover_b_out)

        cover_ab_path = out_dir / "cover_ab.json"
        cover_ab_data = {
            "project": project,
            "active_variant": "A",
            "updated_at": now_iso(),
            "variants": {
                "A": {
                    "filename": "cover_a.jpg",
                    "headline": headline,
                    "pill": pill,
                    "source_frame": chosen["filename"],
                    "laplacian_var": chosen["laplacian_var"],
                    "appetite_warmth": chosen["appetite_warmth"],
                },
                "B": {
                    "filename": "cover_b.jpg",
                    "headline": headline_b,
                    "pill": pill_b,
                    "source_frame": chosen_b["filename"],
                    "laplacian_var": chosen_b["laplacian_var"],
                    "appetite_warmth": chosen_b["appetite_warmth"],
                },
            },
        }
        write_json(cover_ab_path, cover_ab_data)

        receipt = {
            "project": project,
            "selected_frame": chosen["filename"],
            "laplacian_var": chosen["laplacian_var"],
            "appetite_warmth": chosen["appetite_warmth"],
            "headline": headline,
            "pill": pill,
            "variant_b_frame": chosen_b["filename"],
            "variant_b_headline": headline_b,
            "safe_square": {"x": [0, 1080], "y": [SAFE_TOP, SAFE_BOTTOM]},
            "brand_kit_preset": bk["preset"],
            "pill_bg_hex": bk["pill_bg_hex"],
            "pill_fg_hex": bk["pill_fg_hex"],
            "llm_provider": provider,
            "reason": reason,
            "candidates_evaluated": len(raw_frames),
            "candidates_sharp": len(sharp_top),
            "created_at": now_iso(),
        }
        write_json(ws_dir / "cover_selection.json", receipt)

        rel_cover = f"output/{project}/cover.jpg"
        rel_cover_a = f"output/{project}/cover_a.jpg"
        rel_cover_b = f"output/{project}/cover_b.jpg"
        rel_cover_ab = f"output/{project}/cover_ab.json"
        summary = f"Exported A/B covers ('{headline}' vs '{headline_b}', Laplacian {chosen['laplacian_var']:.0f})"
        state_manager.set_agent_status(
            "chloe",
            AgentStatus.DONE,
            summary,
            100,
            project=project,
            output_files=[rel_cover, rel_cover_a, rel_cover_b, rel_cover_ab],
        )
        if return_to_idle:
            state_manager.set_agent_status(
                "chloe",
                AgentStatus.IDLE,
                f"Last A/B cover: {project}",
                project=project,
                output_files=[rel_cover, rel_cover_a, rel_cover_b, rel_cover_ab],
            )

        return {
            "ok": True,
            "project": project,
            "cover_path": str(cover_jpg),
            "cover_a_path": str(cover_a_out),
            "cover_b_path": str(cover_b_out),
            "cover_ab_path": str(cover_ab_path),
            "cover_ab": cover_ab_data,
            "receipt": receipt,
            "elapsed_sec": round(time.monotonic() - started, 2),
        }
    except Exception as exc:
        state_manager.set_agent_status(
            "chloe",
            AgentStatus.ERROR,
            f"Cover generation failed: {exc}",
            project=project,
            error=str(exc),
        )
        raise


def _cli(argv: list[str]) -> int:
    ap = argparse.ArgumentParser(prog="python -m agents.thumbnailer")
    ap.add_argument("project", help="Project name (reads workspace/<project>/edl.json)")
    ap.add_argument("--dry-run", action="store_true", help="Use OpenCV Laplacian + warmth selection locally without LLM calls")
    args = ap.parse_args(argv)

    res = create_cover(args.project, dry_run=args.dry_run)
    print(json.dumps(res, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(_cli(sys.argv[1:]))
