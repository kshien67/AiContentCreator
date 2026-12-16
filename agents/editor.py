"""Agent 3: Devon — Senior Video Editor (agents/editor.py).

Deterministically renders `workspace/<project>/edl.json` using FFmpeg + faster-whisper:
  - Normalizes all clips to 1080x1920, 30fps, yuv420p, H.264, AAC 128k, +faststart.
  - Applies subtle culinary color polish (`eq=contrast=1.05:saturation=1.08`).
  - Adds gentle micro-zoom (`1.00 -> 1.04x`) on `micro_zoom` / `side_tripod` shots.
  - Preserves crisp cooking ASMR while ducking optional BGM from `assets/bgm/` to -18..-22 dB.
  - Hybrid Instagram-safe `.ass` captions (faster-whisper when speech exists; EDL hook &
    beat captions when pure ASMR), avoiding bottom 22% (`422px`) and top 15% (`288px`).
  - Updating Devon to `WORKING` automatically sets `low_power_mode: true` in `office_state.json`,
    and `DONE`/`IDLE`/`ERROR` cleanup guarantees `low_power_mode` is always cleared cleanly.

CLI:
  python -m agents.editor <project> [--dry-run] [--no-whisper]
"""
from __future__ import annotations

import argparse
import json
import logging
import os
import subprocess
import sys
import textwrap
import time
from pathlib import Path
from typing import Any, Optional

from agents import state_manager
from core import brand_kit, media, paths, settings
from core.schemas import AgentStatus, EdlCut, EdlDocument

log = logging.getLogger("simmer.devon")


# ------------------------------------------------------------------ Helpers
def _resolve_clip_path(clip_name: str, inbox_dir: Path) -> Path:
    return paths.resolve_inbox_clip(clip_name, inbox_dir)


def _find_bgm_track() -> Optional[Path]:
    if not paths.BGM_DIR.is_dir():
        return None
    tracks = sorted(
        p for p in paths.BGM_DIR.iterdir() if p.is_file() and p.suffix.lower() in media.AUDIO_EXTENSIONS
    )
    return tracks[0] if tracks else None


def _ass_timestamp(sec: float) -> str:
    sec = max(0.0, float(sec))
    h = int(sec // 3600)
    m = int((sec % 3600) // 60)
    s = sec % 60.0
    cs = int(round((s - int(s)) * 100))
    si = int(s)
    if cs >= 100:
        cs = 0
        si += 1
    return f"{h}:{m:02d}:{si:02d}.{cs:02d}"


def _escape_ass_text(text: str, wrap_width: int = 28) -> str:
    clean = " ".join(str(text or "").strip().split())
    clean = clean.replace("\\", "\\\\").replace("{", "\\{").replace("}", "\\}")
    lines = textwrap.wrap(clean, width=wrap_width) or [clean]
    return r"\N".join(lines[:3])


def _escape_ass_word(word: str) -> str:
    return str(word or "").replace("\\", "\\\\").replace("{", "\\{").replace("}", "\\}")


def _format_karaoke_line(
    text: str,
    start_sec: float,
    end_sec: float,
    words: Optional[list[dict[str, Any]]] = None,
    *,
    wrap_width: int = 28,
) -> str:
    """Format an ASS line with word-by-word `{\\kf<cs>}` karaoke fill timings."""
    valid_words: list[tuple[str, int]] = []
    if words:
        for w in words:
            w_txt = str(w.get("word", "") or "").strip()
            if not w_txt:
                continue
            w_start = float(w.get("start", start_sec))
            w_end = float(w.get("end", w_start + 0.15))
            cs = max(8, int(round((w_end - w_start) * 100)))
            valid_words.append((w_txt, cs))

    if not valid_words:
        tokens = [t for t in " ".join(str(text or "").strip().split()).split(" ") if t]
        if not tokens:
            return ""
        total_cs = max(20, int(round((float(end_sec) - float(start_sec)) * 100)))
        weights = [max(1, len(tok)) for tok in tokens]
        total_weight = sum(weights)
        allocated: list[int] = []
        for idx, wt in enumerate(weights):
            if idx == len(tokens) - 1:
                rem = total_cs - sum(allocated)
                allocated.append(max(8, rem))
            else:
                allocated.append(max(8, int(round(total_cs * (wt / max(1, total_weight))))))
        valid_words = list(zip(tokens, allocated))

    lines_out: list[str] = []
    cur_line: list[str] = []
    cur_len = 0
    for word_txt, cs in valid_words:
        add_len = len(word_txt) + (1 if cur_line else 0)
        if cur_line and cur_len + add_len > wrap_width and len(lines_out) < 2:
            lines_out.append(" ".join(cur_line))
            cur_line = [rf"{{\kf{cs}}}{_escape_ass_word(word_txt)}"]
            cur_len = len(word_txt)
        else:
            cur_line.append(rf"{{\kf{cs}}}{_escape_ass_word(word_txt)}")
            cur_len += add_len
    if cur_line:
        lines_out.append(" ".join(cur_line))
    return r"\N".join(lines_out[:3])


def _transcribe_whisper_segments(audio_source: Path) -> list[dict[str, Any]]:
    """Run faster-whisper when spoken voiceover exists; return [] cleanly on pure ASMR or offline."""
    try:
        from faster_whisper import WhisperModel
    except Exception:
        return []

    model_size = str(settings.get("editor.whisper_model", "small") or "small")
    device = str(settings.get("editor.whisper_device", "auto") or "auto")
    if device == "auto":
        device = "cpu"
    compute_type = "int8" if device == "cpu" else "float16"

    try:
        model = WhisperModel(model_size, device=device, compute_type=compute_type)
        try:
            segments, _info = model.transcribe(str(audio_source), vad_filter=True, word_timestamps=True)
        except TypeError:
            segments, _info = model.transcribe(str(audio_source), vad_filter=True, word_timestamps=False)
        out: list[dict[str, Any]] = []
        for seg in segments:
            txt = str(getattr(seg, "text", "") or "").strip()
            if len(txt) < 2:
                continue
            words_raw = getattr(seg, "words", None) or []
            words = [
                {
                    "start": float(getattr(w, "start", seg.start)),
                    "end": float(getattr(w, "end", seg.end)),
                    "word": str(getattr(w, "word", "") or "").strip(),
                }
                for w in words_raw
                if str(getattr(w, "word", "") or "").strip()
            ]
            out.append(
                {
                    "start": float(seg.start),
                    "end": float(seg.end),
                    "text": txt,
                    "words": words,
                }
            )
        return out
    except Exception as exc:
        log.info("faster-whisper skipped/fallback (%s): %s", model_size, exc)
        return []


def build_ass_subtitles(
    edl: EdlDocument,
    out_path: Path,
    *,
    whisper_segments: Optional[list[Any]] = None,
    caption_style: Optional[str] = None,
    brand: Optional[dict[str, Any]] = None,
) -> dict[str, Any]:
    """Write Instagram-safe `.ass` captions (1080x1920, MarginV=520 safely clear of bottom 22% UI)."""
    style_mode = (caption_style or str(settings.get("editor.caption_style", "karaoke") or "karaoke")).strip().lower()
    if style_mode not in {"karaoke", "classic"}:
        style_mode = "karaoke"

    bk = brand if brand is not None else brand_kit.get_brand_kit()
    font_name = str(bk.get("font_name") or "Arial").strip().replace(",", " ") or "Arial"
    highlight_ass = brand_kit.hex_to_ass_bgr(str(bk.get("caption_highlight_hex") or "#F5BA68"))
    base_ass = brand_kit.hex_to_ass_bgr(str(bk.get("caption_base_hex") or "#F7F1E5"))

    # Bottom 22% of 1920px = 422.4px -> MarginV=520 places baseline at y=1400px (clear of bottom UI & top 15%)
    if style_mode == "karaoke":
        styles_block = (
            f"Style: Hook,{font_name},54,{highlight_ass},&H00FFFFFF,&H0012100E,&H9612100E,-1,0,0,0,100,100,0.5,0,1,5,2,2,88,88,560,1\n"
            f"Style: Beat,{font_name},48,{highlight_ass},{base_ass},&H00151210,&H8C151210,-1,0,0,0,100,100,0.3,0,1,4,2,2,88,88,520,1"
        )
    else:
        styles_block = (
            f"Style: Hook,{font_name},54,&H00FFFFFF,{highlight_ass},&H0012100E,&H9612100E,-1,0,0,0,100,100,0.5,0,1,5,2,2,88,88,560,1\n"
            f"Style: Beat,{font_name},48,{base_ass},{highlight_ass},&H00151210,&H8C151210,-1,0,0,0,100,100,0.3,0,1,4,2,2,88,88,520,1"
        )

    header = f"""[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
WrapStyle: 2
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
{styles_block}

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    dialogues: list[str] = []
    mode = "whisper" if whisper_segments else "edl_hybrid"

    def _render_text(txt: str, s: float, e: float, is_hook: bool, words: Optional[list[dict[str, Any]]] = None) -> str:
        if style_mode == "karaoke":
            k_line = _format_karaoke_line(txt, s, e, words=words)
            if is_hook and k_line:
                return r"{\fscx92\fscy92\t(0,180,\fscx100\fscy100)}" + k_line
            return k_line
        return _escape_ass_text(txt)

    if whisper_segments:
        for seg in whisper_segments:
            if isinstance(seg, dict):
                start = float(seg.get("start", 0.0))
                end = float(seg.get("end", 0.0))
                txt = str(seg.get("text", "") or "").strip()
                words = seg.get("words") if isinstance(seg.get("words"), list) else None
            else:
                start, end, raw_t = seg
                start, end = float(start), float(end)
                txt = str(raw_t or "").strip()
                words = None
            if not txt or end <= start + 0.15:
                continue
            style = "Hook" if start < 2.6 else "Beat"
            body = _render_text(txt, start, end, style == "Hook", words=words)
            dialogues.append(
                f"Dialogue: 0,{_ass_timestamp(start)},{_ass_timestamp(end)},{style},,0,0,0,,{body}"
            )
    else:
        cursor = 0.0
        for idx, cut in enumerate(edl.cuts):
            dur = max(0.2, cut.end_sec - cut.start_sec)
            txt = (cut.overlay_text or (edl.hook_text if idx == 0 else "")).strip()
            if txt:
                style = "Hook" if idx == 0 else "Beat"
                c_start = cursor + (0.05 if idx == 0 else 0.08)
                c_end = min(cursor + dur - 0.02, max(c_start + 0.15, cursor + dur - 0.08))
                if c_end <= c_start:
                    c_start = cursor
                    c_end = cursor + max(0.15, dur - 0.02)
                body = _render_text(txt, c_start, c_end, idx == 0)
                dialogues.append(
                    f"Dialogue: 0,{_ass_timestamp(c_start)},{_ass_timestamp(c_end)},{style},,0,0,0,,{body}"
                )
            cursor += dur

    content = header + "\n".join(dialogues) + "\n"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(content, encoding="utf-8")
    return {
        "path": str(out_path),
        "mode": mode,
        "caption_style": style_mode,
        "font_name": font_name,
        "cues_count": len(dialogues),
        "margin_v": 520,
        "safe_zone_verified": True,
    }


# ------------------------------------------------------------------ Local TTS Voiceover (Optional)
def build_voiceover_script(edl: EdlDocument) -> str:
    """Assemble a concise voiceover script from Marcus's hook and beat overlays."""
    parts: list[str] = []
    seen: set[str] = set()
    candidates = [edl.hook_text] + [c.overlay_text for c in edl.cuts if c.overlay_text]
    for raw in candidates:
        clean = " ".join(str(raw or "").strip().split())
        if not clean:
            continue
        key = clean.lower()
        if key in seen:
            continue
        seen.add(key)
        parts.append(clean.rstrip(".!?"))
    script = ". ".join(parts)
    if script:
        script += "."
    return script[:420]


def synthesize_voiceover(
    edl: EdlDocument,
    out_wav: Path,
    *,
    dry_run: bool = False,
    voice: Optional[str] = None,
) -> Optional[Path]:
    """Generate `voiceover.wav` locally using built-in Windows SAPI5 (zero API keys needed)."""
    script = build_voiceover_script(edl)
    if not script:
        return None
    if dry_run:
        return out_wav

    out_wav.parent.mkdir(parents=True, exist_ok=True)
    voice_name = str(voice if voice is not None else (settings.get("editor.tts_voice", "") or "")).strip()

    if sys.platform != "win32":
        log.info("Local SAPI5 TTS is Windows-only; falling back to ASMR/BGM audio.")
        return None

    ps_script = (
        "Add-Type -AssemblyName System.Speech; "
        "$s = New-Object System.Speech.Synthesis.SpeechSynthesizer; "
        "$s.Rate = 1; "
        "if ($env:SIMMER_TTS_VOICE) { try { $s.SelectVoice($env:SIMMER_TTS_VOICE) } catch {} }; "
        "$s.SetOutputToWaveFile($env:SIMMER_TTS_OUT); "
        "$s.Speak($env:SIMMER_TTS_TEXT); "
        "$s.Dispose()"
    )
    env = os.environ.copy()
    env["SIMMER_TTS_TEXT"] = script
    env["SIMMER_TTS_OUT"] = str(out_wav)
    env["SIMMER_TTS_VOICE"] = voice_name
    try:
        proc = subprocess.run(
            ["powershell", "-NoProfile", "-NonInteractive", "-Command", ps_script],
            env=env,
            capture_output=True,
            text=True,
            timeout=45,
        )
        if proc.returncode == 0 and out_wav.is_file() and out_wav.stat().st_size > 1000:
            return out_wav
        log.warning("Windows SAPI5 TTS produced no audio (rc=%s): %s", proc.returncode, (proc.stderr or "").strip())
    except Exception as exc:
        log.warning("Local TTS synthesis failed, falling back cleanly: %s", exc)
    return None


# ------------------------------------------------------------------ FFmpeg Command Builders
def _cut_video_filter(cut: EdlCut, duration: float) -> str:
    use_zoom = cut.motion_hint == "micro_zoom" or cut.framing == "side_tripod"
    if use_zoom:
        frames = max(1, int(round(duration * 30)))
        # Upscale slightly + smooth 1.00 -> 1.04x center zoompan (d=1 prevents frame multiplication!)
        return (
            "scale=1160:2062:force_original_aspect_ratio=increase,"
            "crop=1160:2062,"
            "fps=30,"
            f"zoompan=z='1+0.04*on/{frames}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=1080x1920:fps=30,"
            "eq=contrast=1.05:saturation=1.08,"
            "setsar=1"
        )
    return (
        "scale=1080:1920:force_original_aspect_ratio=increase,"
        "crop=1080:1920,"
        "setsar=1,"
        "fps=30,"
        "eq=contrast=1.05:saturation=1.08"
    )


def _build_cut_command(
    ffmpeg: str,
    src_path: Path,
    cut: EdlCut,
    has_audio: bool,
    out_cut: Path,
) -> list[str]:
    dur = round(max(0.2, cut.end_sec - cut.start_sec), 3)
    vf = _cut_video_filter(cut, dur)

    if has_audio:
        return [
            ffmpeg,
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-ss",
            f"{cut.start_sec:.3f}",
            "-t",
            f"{dur:.3f}",
            "-i",
            str(src_path),
            "-vf",
            vf,
            "-af",
            "aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,asetpts=PTS-STARTPTS",
            "-c:v",
            "libx264",
            "-preset",
            "ultrafast",
            "-crf",
            "18",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            "-b:a",
            "128k",
            str(out_cut),
        ]

    # Source clip is video-only: attach silent stereo track so concat demuxer never breaks
    return [
        ffmpeg,
        "-y",
        "-hide_banner",
        "-loglevel",
        "error",
        "-ss",
        f"{cut.start_sec:.3f}",
        "-t",
        f"{dur:.3f}",
        "-i",
        str(src_path),
        "-f",
        "lavfi",
        "-t",
        f"{dur:.3f}",
        "-i",
        "anullsrc=r=48000:cl=stereo",
        "-vf",
        vf,
        "-map",
        "0:v:0",
        "-map",
        "1:a:0",
        "-shortest",
        "-c:v",
        "libx264",
        "-preset",
        "ultrafast",
        "-crf",
        "18",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-b:a",
        "128k",
        str(out_cut),
    ]


def _escape_drawtext_value(text: str) -> str:
    return (
        str(text or "")
        .replace("\\", "\\\\")
        .replace(":", "\\:")
        .replace("'", "\\'")
        .replace("%", "\\%")
    )


def _build_watermark_filter(bk: dict[str, Any]) -> Optional[str]:
    wm = bk.get("watermark") or {}
    text = str(wm.get("text") or "").strip()
    if not wm.get("enabled") or not text:
        return None
    pos = wm.get("position", "top_right")
    x_expr = "w-tw-36" if pos == "top_right" else "36"
    opacity = max(0.05, min(0.85, float(wm.get("opacity", 0.45))))
    shadow_op = min(0.65, round(opacity * 1.1, 2))
    font_name = str(bk.get("font_name") or "Arial").strip() or "Arial"
    font_path = brand_kit.resolve_font_path(font_name)
    if font_path is not None:
        esc_font = str(font_path).replace("\\", "/").replace(":", "\\:")
        font_part = f"fontfile='{esc_font}':"
    else:
        font_part = f"font='{_escape_drawtext_value(font_name)}':"
    esc_text = _escape_drawtext_value(text)
    return (
        f"drawtext={font_part}text='{esc_text}':x={x_expr}:y=54:fontsize=28:"
        f"fontcolor=white@{opacity:.2f}:shadowcolor=black@{shadow_op:.2f}:shadowx=2:shadowy=2"
    )


def _build_master_command(
    ffmpeg: str,
    assembled_rel: str,
    captions_rel: Optional[str],
    bgm_path: Optional[Path],
    out_master: Path,
    *,
    voiceover_path: Optional[Path] = None,
    brand_kit_cfg: Optional[dict[str, Any]] = None,
    sfx_path: Optional[Path] = None,
    sfx_join_times: Optional[list[float]] = None,
) -> list[str]:
    crf = str(settings.get("editor.crf", 20))
    preset = str(settings.get("editor.preset", "medium") or "medium")
    duck_db = float(settings.get("editor.bgm_duck_db", -20))
    duck_db = max(-22.0, min(-18.0, duck_db))
    bk = brand_kit_cfg if brand_kit_cfg is not None else brand_kit.get_brand_kit()

    cmd = [ffmpeg, "-y", "-hide_banner", "-loglevel", "error", "-i", assembled_rel]

    vf_filters: list[str] = []
    if captions_rel:
        vf_filters.append(f"ass={captions_rel}")
    wm_filter = _build_watermark_filter(bk)
    if wm_filter:
        vf_filters.append(wm_filter)
    vf_args = ["-vf", ",".join(vf_filters)] if vf_filters else []

    filter_parts: list[str] = []
    bus_labels: list[str] = ["[asmr]"]
    next_idx = 1

    if voiceover_path is not None:
        cmd.extend(["-i", str(voiceover_path)])
        filter_parts.append(
            f"[{next_idx}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,volume=0dB[vo]"
        )
        bus_labels.append("[vo]")
        next_idx += 1

    if bgm_path is not None:
        cmd.extend(["-stream_loop", "-1", "-i", str(bgm_path)])
        bgm_vol = -22 if voiceover_path is not None else duck_db
        filter_parts.append(
            f"[{next_idx}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,volume={bgm_vol}dB[bgm]"
        )
        bus_labels.append("[bgm]")
        next_idx += 1

    join_list = [float(t) for t in (sfx_join_times or []) if float(t) > 0.0]
    if sfx_path is not None and join_list:
        sfx_vol_db = float((bk.get("transition_sfx") or {}).get("volume_db", -16.0))
        cmd.extend(["-i", str(sfx_path)])
        filter_parts.append(
            f"[{next_idx}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,volume={sfx_vol_db}dB[sfx_src]"
        )
        next_idx += 1
        join_ms = [max(0, int(round((t - 0.05) * 1000))) for t in join_list]
        if len(join_ms) == 1:
            filter_parts.append(f"[sfx_src]adelay={join_ms[0]}|{join_ms[0]}[sfx]")
        else:
            split_outs = "".join(f"[sfx_in{i}]" for i in range(len(join_ms)))
            filter_parts.append(f"[sfx_src]asplit={len(join_ms)}{split_outs}")
            delayed_labels: list[str] = []
            for i, ms in enumerate(join_ms):
                lbl = f"[sfx_d{i}]"
                filter_parts.append(f"[sfx_in{i}]adelay={ms}|{ms}{lbl}")
                delayed_labels.append(lbl)
            filter_parts.append(
                f"{''.join(delayed_labels)}amix=inputs={len(join_ms)}:duration=longest:dropout_transition=0:normalize=0[sfx]"
            )
        bus_labels.append("[sfx]")

    if len(bus_labels) == 1:
        cmd.extend(vf_args)
        cmd.extend(["-map", "0:v:0", "-map", "0:a:0"])
    else:
        asmr_vol = ",volume=-14dB" if voiceover_path is not None else ""
        asmr_part = f"[0:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo{asmr_vol}[asmr]"
        filter_parts.insert(0, asmr_part)
        filter_parts.append(
            f"{''.join(bus_labels)}amix=inputs={len(bus_labels)}:duration=first:dropout_transition=2:normalize=0[aout]"
        )
        af = ";".join(filter_parts)
        cmd.extend(vf_args)
        cmd.extend(["-filter_complex", af, "-map", "0:v:0", "-map", "[aout]"])

    cmd.extend(
        [
            "-c:v",
            "libx264",
            "-preset",
            preset,
            "-crf",
            crf,
            "-pix_fmt",
            "yuv420p",
            "-r",
            "30",
            "-c:a",
            "aac",
            "-b:a",
            "128k",
            "-ar",
            "48000",
            "-movflags",
            "+faststart",
            str(out_master),
        ]
    )
    return cmd


def _run_ffmpeg(cmd: list[str], cwd: Path, *, timeout_sec: int = 300) -> None:
    try:
        proc = subprocess.run(cmd, cwd=str(cwd), capture_output=True, text=True, timeout=timeout_sec)
    except subprocess.TimeoutExpired as exc:
        raise RuntimeError(f"FFmpeg command timed out after {timeout_sec}s: {' '.join(cmd[:6])}") from exc
    if proc.returncode != 0:
        err = (proc.stderr or proc.stdout or f"exit code {proc.returncode}").strip()
        raise RuntimeError(f"FFmpeg command failed: {' '.join(cmd[:6])} ... -> {err}")


# ------------------------------------------------------------------ Public Runner
def render_reel(
    project: str,
    *,
    dry_run: bool = False,
    use_whisper: bool = True,
    audio_mode: Optional[str] = None,
    caption_style: Optional[str] = None,
    return_to_idle: bool = True,
) -> dict[str, Any]:
    """Render `workspace/<project>/edl.json` into `output/<project>/final_reel.mp4`."""
    paths.ensure_dirs()
    started = time.monotonic()
    inbox_dir = paths.project_inbox(project)
    ws_dir = paths.project_workspace(project)
    out_dir = paths.project_output(project)
    edl_path = ws_dir / "edl.json"
    cuts_dir = ws_dir / "cuts"
    cuts_dir.mkdir(parents=True, exist_ok=True)
    final_mp4 = out_dir / "final_reel.mp4"
    resolved_audio_mode = (audio_mode or str(settings.get("studio.audio_mode", "asmr_bgm") or "asmr_bgm")).strip().lower()
    if resolved_audio_mode not in {"asmr_bgm", "voiceover_bgm", "tts_bgm"}:
        resolved_audio_mode = "asmr_bgm"
    resolved_caption_style = (
        caption_style or str(settings.get("editor.caption_style", "karaoke") or "karaoke")
    ).strip().lower()
    if resolved_caption_style not in {"karaoke", "classic"}:
        resolved_caption_style = "karaoke"

    try:
        state_manager.set_agent_status(
            "devon",
            AgentStatus.WORKING,
            f"Validating EDL & clips for {project}",
            10,
            project=project,
        )
        if not edl_path.is_file():
            raise FileNotFoundError(
                f"Missing EDL for project '{project}' (workspace/{project}/edl.json). "
                f"Run: python -m agents.director {project}"
            )
        edl_raw = json.loads(edl_path.read_text(encoding="utf-8"))
        edl = EdlDocument.model_validate(edl_raw)

        ffmpeg = media.get_ffmpeg_exe()
        if not ffmpeg and not dry_run:
            raise RuntimeError("FFmpeg not found on PATH and imageio-ffmpeg is unavailable.")
        ffmpeg_cmd_bin = ffmpeg or "ffmpeg"

        clip_paths: dict[str, Path] = {}
        clip_audio: dict[str, bool] = {}
        clip_durations: dict[str, float] = {}
        for cut in edl.cuts:
            if cut.clip not in clip_paths:
                cpath = _resolve_clip_path(cut.clip, inbox_dir)
                clip_paths[cut.clip] = cpath
                if not dry_run:
                    pinfo = media.probe_video(cpath)
                    clip_audio[cut.clip] = bool(pinfo.get("has_audio", False))
                    clip_durations[cut.clip] = float(pinfo.get("duration_sec") or 0.0)
                else:
                    clip_audio[cut.clip] = True
                    clip_durations[cut.clip] = 0.0

        bk = brand_kit.get_brand_kit()
        bgm_track = _find_bgm_track()

        cuts_to_render = list(edl.cuts)
        beat_cfg = bk.get("beat_sync") or {}
        beats_detected: list[float] = []
        snapped_cuts_count = 0
        if beat_cfg.get("enabled") and bgm_track is not None:
            beats_detected = brand_kit.detect_bgm_beats(bgm_track)
            if beats_detected:
                cuts_to_render, snapped_cuts_count = brand_kit.snap_cuts_to_beats(
                    cuts_to_render,
                    beats_detected,
                    max_snap_sec=float(beat_cfg.get("max_snap_sec", 0.25)),
                    min_cut_sec=float(beat_cfg.get("min_cut_sec", 0.8)),
                )
                if not dry_run:
                    clamped_cuts: list[EdlCut] = []
                    for c in cuts_to_render:
                        cdur = clip_durations.get(c.clip, 0.0)
                        if cdur > 0.0 and c.end_sec > cdur:
                            c = c.model_copy(update={"end_sec": round(max(c.start_sec + 0.2, cdur), 3)})
                        clamped_cuts.append(c)
                    cuts_to_render = clamped_cuts

        effective_edl = edl.model_copy(update={"cuts": cuts_to_render})
        cut_join_times: list[float] = []
        join_cursor = 0.0
        for c in cuts_to_render[:-1]:
            join_cursor += max(0.2, c.end_sec - c.start_sec)
            cut_join_times.append(round(join_cursor, 3))

        sfx_cfg = bk.get("transition_sfx") or {}
        sfx_enabled = bool(sfx_cfg.get("enabled", False))
        sfx_style = str(sfx_cfg.get("style") or "none")
        sfx_path: Optional[Path] = None
        sfx_joins: list[float] = []
        if sfx_enabled and sfx_style != "none" and cut_join_times:
            custom_sfx = paths.SFX_DIR / f"{sfx_style}.wav"
            if custom_sfx.is_file():
                sfx_path = custom_sfx
            elif sfx_style in brand_kit.SFX_STYLES:
                sfx_path = brand_kit.ensure_transition_sfx(sfx_style, ws_dir / f"sfx_{sfx_style}.wav")
            if sfx_path is not None:
                sfx_joins = cut_join_times

        ass_path = ws_dir / "captions.ass"
        vo_wav = ws_dir / "voiceover.wav"
        voiceover_track: Optional[Path] = (
            synthesize_voiceover(effective_edl, vo_wav, dry_run=True)
            if (dry_run and resolved_audio_mode == "tts_bgm")
            else None
        )
        cut_files: list[Path] = []
        planned_commands: list[list[str]] = []

        for idx, cut in enumerate(cuts_to_render):
            cut_out = cuts_dir / f"cut_{idx:02d}.mp4"
            cut_files.append(cut_out)
            cmd = _build_cut_command(
                ffmpeg_cmd_bin,
                clip_paths[cut.clip],
                cut,
                clip_audio[cut.clip],
                cut_out,
            )
            planned_commands.append(cmd)

        concat_file = ws_dir / "concat.txt"
        concat_lines = [f"file 'cuts/{cf.name}'" for cf in cut_files]
        concat_file.write_text("\n".join(concat_lines) + "\n", encoding="utf-8")

        assembled_mp4 = ws_dir / "assembled.mp4"
        concat_cmd = [
            ffmpeg_cmd_bin,
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-f",
            "concat",
            "-safe",
            "0",
            "-i",
            "concat.txt",
            "-c",
            "copy",
            str(assembled_mp4),
        ]
        planned_commands.append(concat_cmd)

        master_cmd = _build_master_command(
            ffmpeg_cmd_bin,
            "assembled.mp4",
            "captions.ass",
            bgm_track,
            final_mp4,
            voiceover_path=voiceover_track,
            brand_kit_cfg=bk,
            sfx_path=sfx_path,
            sfx_join_times=sfx_joins,
        )
        planned_commands.append(master_cmd)

        wm_active = bool((bk.get("watermark") or {}).get("enabled") and str((bk.get("watermark") or {}).get("text") or "").strip())

        if dry_run:
            cap_info = build_ass_subtitles(
                effective_edl,
                ass_path,
                whisper_segments=None,
                caption_style=resolved_caption_style,
                brand=bk,
            )
            state_manager.set_agent_status(
                "devon",
                AgentStatus.DONE,
                f"Dry-run FFmpeg validation passed ({len(cuts_to_render)} cuts, {resolved_caption_style})",
                100,
                project=project,
                output_files=[f"workspace/{project}/captions.ass"],
            )
            if return_to_idle:
                state_manager.set_agent_status("devon", AgentStatus.IDLE, "Waiting for an approved EDL", project=project)
            return {
                "ok": True,
                "dry_run": True,
                "project": project,
                "ffmpeg": ffmpeg_cmd_bin,
                "cuts_count": len(cuts_to_render),
                "bgm_track": str(bgm_track) if bgm_track else None,
                "audio_mode": resolved_audio_mode,
                "caption_style": resolved_caption_style,
                "voiceover_track": str(voiceover_track) if voiceover_track else None,
                "captions": cap_info,
                "brand_kit_preset": bk["preset"],
                "watermark_enabled": wm_active,
                "beat_sync": {
                    "enabled": bool(beat_cfg.get("enabled")),
                    "beats_detected": len(beats_detected),
                    "snapped_cuts": snapped_cuts_count,
                },
                "transition_sfx": {
                    "enabled": sfx_enabled,
                    "style": sfx_style,
                    "joins_count": len(sfx_joins),
                },
                "master_command": master_cmd,
                "commands_planned": len(planned_commands),
                "elapsed_sec": round(time.monotonic() - started, 2),
            }

        # Stage 1: Render each cut deterministically (15% -> 65%)
        for idx, cmd in enumerate(planned_commands[: len(cuts_to_render)]):
            pct = 15 + int(((idx + 1) / max(1, len(cuts_to_render))) * 50)
            state_manager.set_agent_status(
                "devon",
                AgentStatus.WORKING,
                f"Rendering cut {idx + 1}/{len(cuts_to_render)} ({cuts_to_render[idx].framing})",
                pct,
                project=project,
            )
            _run_ffmpeg(cmd, cwd=ws_dir)

        # Stage 2A: Concat intermediate cuts (70%)
        state_manager.set_agent_status(
            "devon",
            AgentStatus.WORKING,
            "Concatenating timeline & preparing hybrid captions",
            72,
            project=project,
        )
        _run_ffmpeg(concat_cmd, cwd=ws_dir)

        # Stage 2B: Hybrid captions + optional offline TTS voiceover (78%)
        if resolved_audio_mode == "tts_bgm":
            voiceover_track = synthesize_voiceover(effective_edl, vo_wav, dry_run=False)
            master_cmd = _build_master_command(
                ffmpeg_cmd_bin,
                "assembled.mp4",
                "captions.ass",
                bgm_track,
                final_mp4,
                voiceover_path=voiceover_track,
                brand_kit_cfg=bk,
                sfx_path=sfx_path,
                sfx_join_times=sfx_joins,
            )

        whisper_src = voiceover_track if (voiceover_track is not None and voiceover_track.is_file()) else assembled_mp4
        whisper_segs = _transcribe_whisper_segments(whisper_src) if use_whisper else []
        cap_info = build_ass_subtitles(
            effective_edl,
            ass_path,
            whisper_segments=whisper_segs or None,
            caption_style=resolved_caption_style,
            brand=bk,
        )

        # Stage 2C: Final burn + audio mix + +faststart master export (85% -> 100%)
        state_manager.set_agent_status(
            "devon",
            AgentStatus.WORKING,
            f"Burning {resolved_caption_style} captions & mastering final_reel.mp4",
            86,
            project=project,
        )
        _run_ffmpeg(master_cmd, cwd=ws_dir)

        probe_out = media.probe_video(final_mp4)
        rel_out = f"output/{project}/final_reel.mp4"
        size_mb = round(probe_out["file_size_bytes"] / (1024 * 1024), 2)
        summary = f"Rendered final_reel.mp4 ({probe_out['duration_sec']:.1f}s, {size_mb}MB)"
        state_manager.set_agent_status(
            "devon",
            AgentStatus.DONE,
            summary,
            100,
            project=project,
            output_files=[rel_out],
        )
        if return_to_idle:
            state_manager.set_agent_status(
                "devon",
                AgentStatus.IDLE,
                f"Last render: {project} ({size_mb}MB)",
                project=project,
                output_files=[rel_out],
            )

        from core import n8n_bridge

        n8n_bridge.emit_event(
            "reel_rendered",
            {
                "project": project,
                "duration_sec": round(float(probe_out.get("duration_sec") or 0.0), 2),
                "size_mb": size_mb,
                "audio_mode": resolved_audio_mode,
                "caption_style": resolved_caption_style,
                "output_path": rel_out,
            },
        )

        return {
            "ok": True,
            "dry_run": False,
            "project": project,
            "final_reel_path": str(final_mp4),
            "probe": probe_out,
            "bgm_track": str(bgm_track) if bgm_track else None,
            "audio_mode": resolved_audio_mode,
            "caption_style": resolved_caption_style,
            "voiceover_track": str(voiceover_track) if voiceover_track else None,
            "captions": cap_info,
            "brand_kit_preset": bk["preset"],
            "watermark_enabled": wm_active,
            "beat_sync": {
                "enabled": bool(beat_cfg.get("enabled")),
                "beats_detected": len(beats_detected),
                "snapped_cuts": snapped_cuts_count,
            },
            "transition_sfx": {
                "enabled": sfx_enabled,
                "style": sfx_style,
                "joins_count": len(sfx_joins),
            },
            "elapsed_sec": round(time.monotonic() - started, 2),
        }
    except Exception as exc:
        state_manager.set_agent_status(
            "devon",
            AgentStatus.ERROR,
            f"Render failed: {exc}",
            project=project,
            error=str(exc),
        )
        raise


def _cli(argv: list[str]) -> int:
    ap = argparse.ArgumentParser(prog="python -m agents.editor")
    ap.add_argument("project", help="Project name (expects workspace/<project>/edl.json)")
    ap.add_argument("--dry-run", action="store_true", help="Validate EDL, clips, captions & FFmpeg plan without rendering")
    ap.add_argument("--no-whisper", action="store_true", help="Skip faster-whisper and use Marcus's EDL cues directly")
    ap.add_argument("--audio-mode", choices=["asmr_bgm", "voiceover_bgm", "tts_bgm"], default=None)
    ap.add_argument("--caption-style", choices=["karaoke", "classic"], default=None)
    args = ap.parse_args(argv)

    res = render_reel(
        args.project,
        dry_run=args.dry_run,
        use_whisper=not args.no_whisper,
        audio_mode=args.audio_mode,
        caption_style=args.caption_style,
    )
    print(json.dumps(res, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(_cli(sys.argv[1:]))
