"""Brand Kit, audio beat detection/snapping, and transition SFX synthesis (Phase 7D)."""
from __future__ import annotations

import array
import copy
import math
import random
import re
import struct
import subprocess
import sys
import wave
from pathlib import Path
from typing import Any, Optional

from core import media, paths
from core.jsonstore import locked_json, read_json
from core.schemas import EdlCut

HEX_COLOR_RE = re.compile(r"^#[0-9A-Fa-f]{6}$")

WATERMARK_POSITIONS = ("top_right", "top_left")
SFX_STYLES = ("whoosh_sizzle", "crisp_pop", "subtle_chime")
ALL_SFX_OPTIONS = (*SFX_STYLES, "none")

PRESETS: dict[str, dict[str, str]] = {
    "warm_copper": {
        "label": "Warm Copper",
        "font_name": "Arial",
        "caption_highlight_hex": "#F5BA68",
        "caption_base_hex": "#F7F1E5",
        "pill_bg_hex": "#E59B3E",
        "pill_fg_hex": "#151210",
    },
    "clean_minimal": {
        "label": "Clean Minimal",
        "font_name": "Calibri",
        "caption_highlight_hex": "#FFFFFF",
        "caption_base_hex": "#E8ECEF",
        "pill_bg_hex": "#F4F4F5",
        "pill_fg_hex": "#18181B",
    },
    "midnight_chef": {
        "label": "Midnight Chef",
        "font_name": "Segoe UI",
        "caption_highlight_hex": "#F97316",
        "caption_base_hex": "#F8FAFC",
        "pill_bg_hex": "#1E293B",
        "pill_fg_hex": "#F8FAFC",
    },
}

_WINDOWS_FONT_MAP: dict[str, tuple[str, ...]] = {
    "arial": ("arialbd.ttf", "arial.ttf"),
    "calibri": ("calibrib.ttf", "calibri.ttf"),
    "segoe ui": ("seguibl.ttf", "segoeuib.ttf", "segoeui.ttf"),
    "verdana": ("verdanab.ttf", "verdana.ttf"),
    "georgia": ("georgiab.ttf", "georgia.ttf"),
    "impact": ("impact.ttf",),
    "trebuchet ms": ("trebucbd.ttf", "trebuc.ttf"),
    "bahnschrift": ("bahnschrift.ttf",),
    "times new roman": ("timesbd.ttf", "times.ttf"),
}


def _default_stored_brand_kit() -> dict[str, Any]:
    base = PRESETS["warm_copper"]
    return {
        "preset": "warm_copper",
        "font_name": base["font_name"],
        "caption_highlight_hex": base["caption_highlight_hex"],
        "caption_base_hex": base["caption_base_hex"],
        "pill_bg_hex": base["pill_bg_hex"],
        "pill_fg_hex": base["pill_fg_hex"],
        "watermark": {
            "enabled": False,
            "text": "@simmerandcut",
            "position": "top_right",
            "opacity": 0.45,
            "logo_path": "",
        },
        "transition_sfx": {
            "enabled": False,
            "style": "whoosh_sizzle",
            "volume_db": -16.0,
        },
        "beat_sync": {
            "enabled": False,
            "max_snap_sec": 0.25,
            "min_cut_sec": 0.8,
        },
    }


# ------------------------------------------------------------------ Validation & Colors
def validate_hex_color(hex_str: Any, field: str = "color") -> str:
    if not isinstance(hex_str, str):
        raise ValueError(f"{field} must be a #RRGGBB hex string")
    cleaned = hex_str.strip()
    if not HEX_COLOR_RE.match(cleaned):
        raise ValueError(f"Invalid {field} '{hex_str}': expected #RRGGBB")
    return cleaned.upper()


def _validate_float_range(value: Any, *, field: str, lo: float, hi: float) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError(f"{field} must be a number between {lo} and {hi}")
    num = float(value)
    if math.isnan(num) or math.isinf(num) or num < lo or num > hi:
        raise ValueError(f"{field} must be between {lo} and {hi} (got {value!r})")
    return round(num, 3)


def _validate_bool(value: Any, field: str) -> bool:
    if not isinstance(value, bool):
        raise ValueError(f"{field} must be a boolean")
    return value


def _validate_font_name(value: Any) -> str:
    if not isinstance(value, str):
        raise ValueError("font_name must be a non-empty string")
    cleaned = value.strip()
    if not cleaned or len(cleaned) > 64:
        raise ValueError("font_name must be 1..64 characters")
    if any(ord(ch) < 32 or ch in ("/", "\\", ":", ",", "\x00") for ch in cleaned):
        raise ValueError(f"Invalid characters in font_name: {value!r}")
    return cleaned


def hex_to_ass_bgr(hex_str: str) -> str:
    """Convert `#RRGGBB` to ASS `&H00BBGGRR`."""
    norm = validate_hex_color(hex_str, "hex_str")
    r = int(norm[1:3], 16)
    g = int(norm[3:5], 16)
    b = int(norm[5:7], 16)
    return f"&H00{b:02X}{g:02X}{r:02X}"


def hex_to_rgba(hex_str: str, alpha: int = 242) -> tuple[int, int, int, int]:
    """Convert `#RRGGBB` to `(r, g, b, alpha)` tuple."""
    norm = validate_hex_color(hex_str, "hex_str")
    if isinstance(alpha, bool) or not isinstance(alpha, int) or alpha < 0 or alpha > 255:
        raise ValueError(f"alpha must be an integer 0..255 (got {alpha!r})")
    return (int(norm[1:3], 16), int(norm[3:5], 16), int(norm[5:7], 16), alpha)


# ------------------------------------------------------------------ Asset Discovery
def _norm_font_key(name: str) -> str:
    return re.sub(r"[\s_\-]+", "", str(name or "").strip().lower())


def list_available_fonts() -> list[str]:
    found: list[str] = []
    seen: set[str] = set()

    def _add(label: str) -> None:
        key = label.lower()
        if key not in seen:
            seen.add(key)
            found.append(label)

    if paths.FONTS_DIR.is_dir():
        for fp in sorted(list(paths.FONTS_DIR.glob("*.ttf")) + list(paths.FONTS_DIR.glob("*.otf"))):
            _add(fp.stem)

    win_fonts = Path(r"C:\Windows\Fonts")
    if win_fonts.is_dir():
        for display, candidates in (
            ("Arial", _WINDOWS_FONT_MAP["arial"]),
            ("Calibri", _WINDOWS_FONT_MAP["calibri"]),
            ("Segoe UI", _WINDOWS_FONT_MAP["segoe ui"]),
            ("Verdana", _WINDOWS_FONT_MAP["verdana"]),
            ("Georgia", _WINDOWS_FONT_MAP["georgia"]),
            ("Trebuchet MS", _WINDOWS_FONT_MAP["trebuchet ms"]),
            ("Impact", _WINDOWS_FONT_MAP["impact"]),
            ("Bahnschrift", _WINDOWS_FONT_MAP["bahnschrift"]),
        ):
            if any((win_fonts / fn).is_file() for fn in candidates):
                _add(display)

    for preset_cfg in PRESETS.values():
        _add(preset_cfg["font_name"])

    if not found:
        found.append("Arial")
    return found


def resolve_font_path(font_name: Optional[str]) -> Optional[Path]:
    """Find a matching `.ttf`/`.otf` in `assets/fonts/` or `C:\\Windows\\Fonts`."""
    target = str(font_name or "").strip()
    if not target:
        return None
    norm = _norm_font_key(target)

    if paths.FONTS_DIR.is_dir():
        font_files = sorted(list(paths.FONTS_DIR.glob("*.ttf")) + list(paths.FONTS_DIR.glob("*.otf")))
        for fp in font_files:
            if _norm_font_key(fp.stem) == norm:
                return fp
        for fp in font_files:
            if norm and norm in _norm_font_key(fp.stem):
                return fp

    win_fonts = Path(r"C:\Windows\Fonts")
    if win_fonts.is_dir():
        for fn in _WINDOWS_FONT_MAP.get(target.lower(), ()):
            cand = win_fonts / fn
            if cand.is_file():
                return cand
        for ext in (".ttf", ".otf"):
            cand = win_fonts / f"{norm}{ext}"
            if cand.is_file():
                return cand
    return None


def list_available_sfx() -> list[str]:
    options: list[str] = list(SFX_STYLES)
    seen = set(options)
    if paths.SFX_DIR.is_dir():
        for fp in sorted(paths.SFX_DIR.glob("*.wav")):
            stem = fp.stem.strip()
            if stem and stem != "none" and stem not in seen:
                seen.add(stem)
                options.append(stem)
    options.append("none")
    return options


# ------------------------------------------------------------------ Brand Kit CRUD
def _normalize_stored(raw: Optional[dict[str, Any]]) -> dict[str, Any]:
    defaults = _default_stored_brand_kit()
    src = raw if isinstance(raw, dict) else {}

    preset = src.get("preset", defaults["preset"])
    if preset not in PRESETS:
        preset = defaults["preset"]

    preset_vals = PRESETS[preset]
    out: dict[str, Any] = {
        "preset": preset,
        "font_name": str(src.get("font_name") or preset_vals["font_name"]).strip() or preset_vals["font_name"],
        "caption_highlight_hex": (
            src.get("caption_highlight_hex") or preset_vals["caption_highlight_hex"]
        ),
        "caption_base_hex": src.get("caption_base_hex") or preset_vals["caption_base_hex"],
        "pill_bg_hex": src.get("pill_bg_hex") or preset_vals["pill_bg_hex"],
        "pill_fg_hex": src.get("pill_fg_hex") or preset_vals["pill_fg_hex"],
        "watermark": copy.deepcopy(defaults["watermark"]),
        "transition_sfx": copy.deepcopy(defaults["transition_sfx"]),
        "beat_sync": copy.deepcopy(defaults["beat_sync"]),
    }

    for hex_key in ("caption_highlight_hex", "caption_base_hex", "pill_bg_hex", "pill_fg_hex"):
        try:
            out[hex_key] = validate_hex_color(out[hex_key], hex_key)
        except ValueError:
            out[hex_key] = preset_vals[hex_key]

    if isinstance(src.get("watermark"), dict):
        wm = src["watermark"]
        if isinstance(wm.get("enabled"), bool):
            out["watermark"]["enabled"] = wm["enabled"]
        if isinstance(wm.get("text"), str):
            out["watermark"]["text"] = wm["text"].strip()[:64]
        if wm.get("position") in WATERMARK_POSITIONS:
            out["watermark"]["position"] = wm["position"]
        if isinstance(wm.get("opacity"), (int, float)) and not isinstance(wm.get("opacity"), bool):
            op = float(wm["opacity"])
            if 0.05 <= op <= 0.85:
                out["watermark"]["opacity"] = round(op, 3)
        if isinstance(wm.get("logo_path"), str):
            out["watermark"]["logo_path"] = wm["logo_path"].strip()

    if isinstance(src.get("transition_sfx"), dict):
        sfx = src["transition_sfx"]
        if isinstance(sfx.get("enabled"), bool):
            out["transition_sfx"]["enabled"] = sfx["enabled"]
        if sfx.get("style") in ALL_SFX_OPTIONS:
            out["transition_sfx"]["style"] = sfx["style"]
        if isinstance(sfx.get("volume_db"), (int, float)) and not isinstance(sfx.get("volume_db"), bool):
            vol = float(sfx["volume_db"])
            if -30.0 <= vol <= -4.0:
                out["transition_sfx"]["volume_db"] = round(vol, 3)

    if isinstance(src.get("beat_sync"), dict):
        bs = src["beat_sync"]
        if isinstance(bs.get("enabled"), bool):
            out["beat_sync"]["enabled"] = bs["enabled"]
        if isinstance(bs.get("max_snap_sec"), (int, float)) and not isinstance(bs.get("max_snap_sec"), bool):
            ms = float(bs["max_snap_sec"])
            if 0.0 <= ms <= 0.5:
                out["beat_sync"]["max_snap_sec"] = round(ms, 3)
        if isinstance(bs.get("min_cut_sec"), (int, float)) and not isinstance(bs.get("min_cut_sec"), bool):
            mc = float(bs["min_cut_sec"])
            if 0.4 <= mc <= 2.0:
                out["beat_sync"]["min_cut_sec"] = round(mc, 3)

    return out


def get_brand_kit() -> dict[str, Any]:
    """Return the active Brand Kit configuration with presets and discovered assets."""
    raw = read_json(paths.BRAND_KIT_FILE, default={})
    stored = _normalize_stored(raw)
    return {
        "preset": stored["preset"],
        "presets": copy.deepcopy(PRESETS),
        "font_name": stored["font_name"],
        "caption_highlight_hex": stored["caption_highlight_hex"],
        "caption_base_hex": stored["caption_base_hex"],
        "pill_bg_hex": stored["pill_bg_hex"],
        "pill_fg_hex": stored["pill_fg_hex"],
        "watermark": stored["watermark"],
        "transition_sfx": stored["transition_sfx"],
        "beat_sync": stored["beat_sync"],
        "available_fonts": list_available_fonts(),
        "available_sfx": list_available_sfx(),
    }


def _apply_validated_patch(current: dict[str, Any], patch: dict[str, Any]) -> dict[str, Any]:
    if not isinstance(patch, dict):
        raise ValueError("Brand Kit patch must be a JSON object")

    nxt = _normalize_stored(current)

    if "preset" in patch:
        preset_name = patch["preset"]
        if not isinstance(preset_name, str) or preset_name not in PRESETS:
            raise ValueError(
                f"Invalid preset {preset_name!r}; expected one of {', '.join(PRESETS)}"
            )
        nxt["preset"] = preset_name
        p_vals = PRESETS[preset_name]
        nxt["font_name"] = p_vals["font_name"]
        nxt["caption_highlight_hex"] = p_vals["caption_highlight_hex"]
        nxt["caption_base_hex"] = p_vals["caption_base_hex"]
        nxt["pill_bg_hex"] = p_vals["pill_bg_hex"]
        nxt["pill_fg_hex"] = p_vals["pill_fg_hex"]

    if "font_name" in patch:
        nxt["font_name"] = _validate_font_name(patch["font_name"])

    for hex_key in ("caption_highlight_hex", "caption_base_hex", "pill_bg_hex", "pill_fg_hex"):
        if hex_key in patch:
            nxt[hex_key] = validate_hex_color(patch[hex_key], hex_key)

    if "watermark" in patch:
        wm_patch = patch["watermark"]
        if not isinstance(wm_patch, dict):
            raise ValueError("watermark must be an object")
        wm = nxt["watermark"]
        if "enabled" in wm_patch:
            wm["enabled"] = _validate_bool(wm_patch["enabled"], "watermark.enabled")
        if "text" in wm_patch:
            if not isinstance(wm_patch["text"], str):
                raise ValueError("watermark.text must be a string")
            wm["text"] = wm_patch["text"].strip()[:64]
        if "position" in wm_patch:
            pos = wm_patch["position"]
            if pos not in WATERMARK_POSITIONS:
                raise ValueError(
                    f"Invalid watermark.position {pos!r}; expected one of {', '.join(WATERMARK_POSITIONS)}"
                )
            wm["position"] = pos
        if "opacity" in wm_patch:
            wm["opacity"] = _validate_float_range(
                wm_patch["opacity"], field="watermark.opacity", lo=0.05, hi=0.85
            )
        if "logo_path" in wm_patch:
            lp = wm_patch["logo_path"]
            if not isinstance(lp, str) or "\x00" in lp:
                raise ValueError("watermark.logo_path must be a valid path string")
            wm["logo_path"] = lp.strip()

    if "transition_sfx" in patch:
        sfx_patch = patch["transition_sfx"]
        if not isinstance(sfx_patch, dict):
            raise ValueError("transition_sfx must be an object")
        sfx = nxt["transition_sfx"]
        if "enabled" in sfx_patch:
            sfx["enabled"] = _validate_bool(sfx_patch["enabled"], "transition_sfx.enabled")
        if "style" in sfx_patch:
            style = sfx_patch["style"]
            if style not in ALL_SFX_OPTIONS:
                raise ValueError(
                    f"Invalid transition_sfx.style {style!r}; expected one of {', '.join(ALL_SFX_OPTIONS)}"
                )
            sfx["style"] = style
        if "volume_db" in sfx_patch:
            sfx["volume_db"] = _validate_float_range(
                sfx_patch["volume_db"], field="transition_sfx.volume_db", lo=-30.0, hi=-4.0
            )

    if "beat_sync" in patch:
        bs_patch = patch["beat_sync"]
        if not isinstance(bs_patch, dict):
            raise ValueError("beat_sync must be an object")
        bs = nxt["beat_sync"]
        if "enabled" in bs_patch:
            bs["enabled"] = _validate_bool(bs_patch["enabled"], "beat_sync.enabled")
        if "max_snap_sec" in bs_patch:
            bs["max_snap_sec"] = _validate_float_range(
                bs_patch["max_snap_sec"], field="beat_sync.max_snap_sec", lo=0.0, hi=0.5
            )
        if "min_cut_sec" in bs_patch:
            bs["min_cut_sec"] = _validate_float_range(
                bs_patch["min_cut_sec"], field="beat_sync.min_cut_sec", lo=0.4, hi=2.0
            )

    return nxt


def save_brand_kit(patch: dict[str, Any]) -> dict[str, Any]:
    """Validate and atomically persist a Brand Kit patch, returning `get_brand_kit()`."""
    with locked_json(paths.BRAND_KIT_FILE, default=_default_stored_brand_kit()) as doc:
        updated = _apply_validated_patch(doc, patch)
        doc.clear()
        doc.update(updated)
    return get_brand_kit()


# ------------------------------------------------------------------ Beat Detection & Cut Snapping
def _read_wav_mono_pcm(wav_path: Path) -> tuple[list[float], int]:
    with wave.open(str(wav_path), "rb") as wf:
        nchannels = wf.getnchannels()
        sampwidth = wf.getsampwidth()
        sr = wf.getframerate()
        nframes = wf.getnframes()
        if sr <= 0 or nframes <= 0 or nchannels <= 0:
            return [], 0
        raw = wf.readframes(nframes)

    if sampwidth == 2:
        arr = array.array("h")
        arr.frombytes(raw)
        if sys.byteorder != "little":
            arr.byteswap()
        scale = 32768.0
    elif sampwidth == 1:
        arr = [b - 128 for b in raw]
        scale = 128.0
    else:
        return [], 0

    if nchannels == 1:
        mono = [s / scale for s in arr]
    else:
        total = len(arr) // nchannels
        mono = [
            sum(arr[i * nchannels + c] for c in range(nchannels)) / (nchannels * scale)
            for i in range(total)
        ]
    return mono, sr


def _read_ffmpeg_mono_pcm(audio_path: Path, target_sr: int = 22050) -> tuple[list[float], int]:
    ffmpeg = media.get_ffmpeg_exe()
    if not ffmpeg:
        return [], 0
    proc = subprocess.run(
        [
            ffmpeg,
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-i",
            str(audio_path),
            "-vn",
            "-ac",
            "1",
            "-ar",
            str(target_sr),
            "-f",
            "s16le",
            "-",
        ],
        capture_output=True,
        timeout=20,
    )
    if proc.returncode != 0 or not proc.stdout:
        return [], 0
    usable = len(proc.stdout) - (len(proc.stdout) % 2)
    if usable <= 0:
        return [], 0
    arr = array.array("h")
    arr.frombytes(proc.stdout[:usable])
    if sys.byteorder != "little":
        arr.byteswap()
    return [s / 32768.0 for s in arr], target_sr


def detect_bgm_beats(bgm_path: Optional[Path]) -> list[float]:
    """Detect rhythmic beat onset timestamps (in seconds) from a BGM file, failing safely to `[]`."""
    if bgm_path is None:
        return []
    path = Path(bgm_path)
    if not path.is_file():
        return []

    try:
        if path.suffix.lower() == ".wav":
            samples, sr = _read_wav_mono_pcm(path)
        else:
            samples, sr = _read_ffmpeg_mono_pcm(path)
        if not samples or sr <= 0:
            return []

        hop = max(1, int(round(sr * 0.02)))  # 20ms analysis frames
        rms: list[float] = []
        for i in range(0, len(samples) - hop + 1, hop):
            chunk = samples[i : i + hop]
            mean_sq = sum(x * x for x in chunk) / len(chunk)
            rms.append(math.sqrt(mean_sq))

        if len(rms) < 3:
            return []

        flux = [0.0] + [max(0.0, rms[i] - rms[i - 1]) for i in range(1, len(rms))]
        if not any(f > 0.0 for f in flux):
            return []
        global_mean = sum(flux) / len(flux)

        half_win = 20  # +/- 0.4s adaptive window
        min_gap_frames = max(1, int(round(0.28 / (hop / sr))))
        beats: list[float] = []
        last_beat_idx = -min_gap_frames

        for i in range(1, len(flux) - 1):
            val = flux[i]
            if val < flux[i - 1] or val <= flux[i + 1]:
                continue
            lo = max(0, i - half_win)
            hi = min(len(flux), i + half_win + 1)
            local_slice = flux[lo:hi]
            local_mean = sum(local_slice) / len(local_slice)
            threshold = max(local_mean * 1.85, global_mean * 1.25, 0.015)
            if val >= threshold and (i - last_beat_idx) >= min_gap_frames:
                t_sec = round((i * hop) / sr, 3)
                if t_sec > 0.0:
                    beats.append(t_sec)
                    last_beat_idx = i

        return beats
    except Exception:
        return []


def snap_cuts_to_beats(
    cuts: list[EdlCut],
    beats: list[float],
    max_snap_sec: float = 0.25,
    min_cut_sec: float = 0.8,
) -> tuple[list[EdlCut], int]:
    """Gently nudge cumulative cut boundaries toward nearest BGM beats without breaking `EdlCut`."""
    if not cuts:
        return [], 0
    clean_beats = sorted(float(b) for b in (beats or []) if float(b) > 0.0)
    if not clean_beats or max_snap_sec <= 0.0:
        return [c.model_copy() for c in cuts], 0

    snapped_cuts: list[EdlCut] = []
    snapped_count = 0
    cursor = 0.0

    for cut in cuts:
        orig_dur = max(0.05, float(cut.end_sec) - float(cut.start_sec))
        cum_end = cursor + orig_dur

        nearest = min(clean_beats, key=lambda b: abs(b - cum_end))
        delta = nearest - cum_end
        new_end = float(cut.end_sec)

        if abs(delta) <= max_snap_sec:
            cand_end = float(cut.end_sec) + delta
            if cand_end >= float(cut.start_sec) + min_cut_sec and cand_end > float(cut.start_sec):
                new_end = round(cand_end, 3)
                if abs(new_end - float(cut.end_sec)) >= 0.005:
                    snapped_count += 1
                else:
                    new_end = float(cut.end_sec)

        updated = cut.model_copy(update={"end_sec": new_end})
        snapped_cuts.append(updated)
        cursor += max(0.05, new_end - float(cut.start_sec))

    return snapped_cuts, snapped_count


# ------------------------------------------------------------------ Transition SFX Synthesis
def ensure_transition_sfx(style: str, out_wav: Path) -> Optional[Path]:
    """Synthesize a clean 180ms mono 48kHz WAV transition cue via stdlib `wave`."""
    clean_style = str(style or "").strip()
    if clean_style == "none" or not clean_style:
        return None
    if clean_style not in SFX_STYLES:
        raise ValueError(
            f"Unsupported transition SFX style {style!r}; expected one of {', '.join(ALL_SFX_OPTIONS)}"
        )

    out_wav = Path(out_wav)
    out_wav.parent.mkdir(parents=True, exist_ok=True)

    sr = 48000
    dur_sec = 0.18
    n_samples = int(round(sr * dur_sec))
    rng = random.Random(42)

    pcm_samples: list[int] = []
    lp_prev = 0.0

    for i in range(n_samples):
        t = i / sr
        u = i / max(1, n_samples - 1)

        if clean_style == "whoosh_sizzle":
            # Smooth breathy air sweep + light high-frequency culinary sizzle
            env = math.sin(math.pi * u) ** 1.4
            white = rng.uniform(-1.0, 1.0)
            # One-pole lowpass sweep for warm whoosh body + subtle crisp sizzle
            alpha = 0.12 + 0.35 * math.sin(math.pi * u)
            lp_prev = lp_prev + alpha * (white - lp_prev)
            sizzle = (white - lp_prev) * 0.35
            tone = math.sin(2.0 * math.pi * (190.0 + 260.0 * u) * t) * 0.12
            val = env * (lp_prev * 0.75 + sizzle + tone) * 0.55
        elif clean_style == "crisp_pop":
            # Fast-attack pitch-drop pop (880Hz -> 190Hz)
            attack = min(1.0, t / 0.003)
            decay = math.exp(-t / 0.032)
            freq = 190.0 + 690.0 * math.exp(-t / 0.024)
            click = math.sin(2.0 * math.pi * freq * t)
            sub = 0.35 * math.sin(2.0 * math.pi * 130.0 * t)
            val = attack * decay * (click * 0.8 + sub) * 0.65
        else:
            # subtle_chime: warm C6 + G6 bell harmonic with gentle fade
            attack = min(1.0, t / 0.008)
            decay = math.exp(-t / 0.055) * (1.0 - u ** 3)
            c6 = math.sin(2.0 * math.pi * 1046.50 * t)
            g6 = 0.38 * math.sin(2.0 * math.pi * 1567.98 * t)
            val = attack * decay * (c6 * 0.72 + g6) * 0.50

        clamped = max(-0.98, min(0.98, val))
        pcm_samples.append(int(round(clamped * 32767)))

    with wave.open(str(out_wav), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(struct.pack(f"<{len(pcm_samples)}h", *pcm_samples))

    return out_wav
