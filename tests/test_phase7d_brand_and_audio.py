"""Phase 7D tests: Brand Kit presets/validation, ASS colors, SFX synthesis, beat sync, watermark & thumbnailer."""
from __future__ import annotations

import array
import math
import struct
import subprocess
import wave
from pathlib import Path

import numpy as np
import pytest
from PIL import Image

from agents import editor, thumbnailer
from core import brand_kit, media, paths
from core.jsonstore import write_json
from core.schemas import CaptionBrief, EdlCut, EdlDocument, ThumbnailCandidate


@pytest.fixture
def clean_brand_kit():
    """Ensure every test starts and ends with the default warm_copper Brand Kit."""
    brand_kit.save_brand_kit(
        {
            "preset": "warm_copper",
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
    )
    try:
        yield
    finally:
        brand_kit.save_brand_kit(
            {
                "preset": "warm_copper",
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
        )


def _sample_edl(project: str = "phase7d_dish") -> EdlDocument:
    return EdlDocument(
        version=1,
        project=project,
        template_used="seed_budget_breakdown",
        idea_id_used=None,
        source_type="hybrid",
        hook_type="payoff_preview",
        hook_text="RM8 Crispy Garlic Noodles",
        cover_headline="RM8 GARLIC NOODLES",
        target_duration_sec=8.0,
        avg_cut_sec=2.0,
        cuts=[
            EdlCut(
                cut_index=0,
                clip="01.mp4",
                start_sec=0.0,
                end_sec=1.9,
                framing="closeup_handheld",
                motion_hint="cut_on_action",
                role="payoff_hook",
                overlay_text="RM8 Crispy Garlic Noodles",
            ),
            EdlCut(
                cut_index=1,
                clip="01.mp4",
                start_sec=1.9,
                end_sec=3.8,
                framing="side_tripod",
                motion_hint="micro_zoom",
                role="cook_action",
                overlay_text="Toss in sizzling garlic oil",
            ),
            EdlCut(
                cut_index=2,
                clip="01.mp4",
                start_sec=0.2,
                end_sec=2.2,
                framing="closeup_handheld",
                motion_hint="cut_on_action",
                role="plating",
                overlay_text="Plate and finish hot",
            ),
        ],
        thumbnail_candidates=[
            ThumbnailCandidate(clip="01.mp4", timestamp_sec=0.6, reel_timestamp_sec=0.6, reason="Noodle pull"),
            ThumbnailCandidate(clip="01.mp4", timestamp_sec=2.5, reel_timestamp_sec=2.5, reason="Garlic sizzle"),
        ],
        caption_brief=CaptionBrief(
            dish_title="Garlic Noodles",
            estimated_cost="RM8",
            cook_time_min=10,
            key_ingredients=["noodles", "garlic", "soy sauce"],
            save_trigger_cta="Save this 10-min recipe.",
        ),
    )


def _write_beat_wav(out_wav: Path, beat_times: list[float], *, duration_sec: float = 3.2, sr: int = 22050) -> Path:
    n_samples = int(round(duration_sec * sr))
    samples = [0.0] * n_samples
    pulse_len = int(0.06 * sr)
    for bt in beat_times:
        start_idx = int(round(bt * sr))
        for k in range(pulse_len):
            idx = start_idx + k
            if 0 <= idx < n_samples:
                env = math.exp(-k / (0.015 * sr))
                samples[idx] += 0.85 * env * math.sin(2.0 * math.pi * 120.0 * (k / sr))

    out_wav.parent.mkdir(parents=True, exist_ok=True)
    pcm = [int(max(-1.0, min(1.0, s)) * 32767) for s in samples]
    with wave.open(str(out_wav), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(struct.pack(f"<{len(pcm)}h", *pcm))
    return out_wav


def _make_synthetic_clip(out_mp4: Path, *, duration: float = 4.2) -> None:
    ffmpeg = media.get_ffmpeg_exe()
    assert ffmpeg is not None
    out_mp4.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        [
            ffmpeg,
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-f",
            "lavfi",
            "-t",
            f"{duration:.2f}",
            "-i",
            "color=c=#243447:s=540x960:rate=30",
            "-f",
            "lavfi",
            "-t",
            f"{duration:.2f}",
            "-i",
            "anoisesrc=color=pink:amplitude=0.10",
            "-c:v",
            "libx264",
            "-preset",
            "ultrafast",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            "-b:a",
            "128k",
            "-shortest",
            str(out_mp4),
        ],
        check=True,
    )


# ------------------------------------------------------------------ 1. Presets, Schema & Validation
def test_brand_kit_schema_presets_and_validation(clean_brand_kit):
    bk = brand_kit.get_brand_kit()
    expected_keys = {
        "preset",
        "presets",
        "font_name",
        "caption_highlight_hex",
        "caption_base_hex",
        "pill_bg_hex",
        "pill_fg_hex",
        "watermark",
        "transition_sfx",
        "beat_sync",
        "available_fonts",
        "available_sfx",
    }
    assert set(bk.keys()) == expected_keys
    assert set(bk["presets"].keys()) == {"warm_copper", "clean_minimal", "midnight_chef"}
    assert bk["preset"] == "warm_copper"
    assert bk["caption_highlight_hex"] == "#F5BA68"
    assert bk["caption_base_hex"] == "#F7F1E5"
    assert bk["pill_bg_hex"] == "#E59B3E"
    assert bk["pill_fg_hex"] == "#151210"
    assert isinstance(bk["available_fonts"], list) and len(bk["available_fonts"]) >= 1
    assert set(brand_kit.ALL_SFX_OPTIONS).issubset(set(bk["available_sfx"]))

    # Switching preset applies preset colors & font atomically
    bk2 = brand_kit.save_brand_kit(
        {
            "preset": "midnight_chef",
            "watermark": {"enabled": True, "text": "@MidnightKitchen", "position": "top_left", "opacity": 0.6},
            "transition_sfx": {"enabled": True, "style": "crisp_pop", "volume_db": -12.0},
            "beat_sync": {"enabled": True, "max_snap_sec": 0.3, "min_cut_sec": 0.9},
        }
    )
    assert bk2["preset"] == "midnight_chef"
    assert bk2["caption_highlight_hex"] == brand_kit.PRESETS["midnight_chef"]["caption_highlight_hex"]
    assert bk2["watermark"]["enabled"] is True
    assert bk2["watermark"]["position"] == "top_left"
    assert bk2["watermark"]["opacity"] == 0.6
    assert bk2["transition_sfx"]["style"] == "crisp_pop"
    assert bk2["beat_sync"]["max_snap_sec"] == 0.3

    # Validation failures raise ValueError and leave saved Brand Kit untouched
    invalid_patches = [
        {"preset": "neon_cyberpunk"},
        {"caption_highlight_hex": "F5BA68"},
        {"pill_bg_hex": "#ZZZZZZ"},
        {"watermark": {"position": "bottom_center"}},
        {"watermark": {"opacity": 0.01}},
        {"watermark": {"opacity": 0.95}},
        {"transition_sfx": {"style": "airhorn"}},
        {"transition_sfx": {"volume_db": -35}},
        {"transition_sfx": {"volume_db": -1}},
        {"beat_sync": {"max_snap_sec": 0.75}},
        {"beat_sync": {"min_cut_sec": 0.2}},
        {"beat_sync": {"min_cut_sec": 2.5}},
    ]
    for bad in invalid_patches:
        with pytest.raises(ValueError):
            brand_kit.save_brand_kit(bad)

    after_invalid = brand_kit.get_brand_kit()
    assert after_invalid["preset"] == "midnight_chef"
    assert after_invalid["watermark"]["text"] == "@MidnightKitchen"


# ------------------------------------------------------------------ 2. Color Conversions
def test_hex_color_conversions():
    assert brand_kit.hex_to_ass_bgr("#F5BA68") == "&H0068BAF5"
    assert brand_kit.hex_to_ass_bgr("#f7f1e5") == "&H00E5F1F7"
    assert brand_kit.hex_to_rgba("#E59B3E") == (229, 155, 62, 242)
    assert brand_kit.hex_to_rgba("#151210", alpha=255) == (21, 18, 16, 255)

    with pytest.raises(ValueError):
        brand_kit.hex_to_ass_bgr("123456")
    with pytest.raises(ValueError):
        brand_kit.hex_to_rgba("#12345")


# ------------------------------------------------------------------ 3. SFX Synthesis
def test_ensure_transition_sfx_wav_synthesis(tmp_path: Path):
    assert brand_kit.ensure_transition_sfx("none", tmp_path / "none.wav") is None

    for style in ("whoosh_sizzle", "crisp_pop", "subtle_chime"):
        out = tmp_path / f"{style}.wav"
        res = brand_kit.ensure_transition_sfx(style, out)
        assert res == out
        assert out.is_file()
        with wave.open(str(out), "rb") as wf:
            assert wf.getnchannels() == 1
            assert wf.getsampwidth() == 2
            assert wf.getframerate() == 48000
            assert wf.getnframes() == int(48000 * 0.18)
            raw = wf.readframes(wf.getnframes())
        samples = array.array("h")
        samples.frombytes(raw)
        assert max(abs(s) for s in samples) > 1000


# ------------------------------------------------------------------ 4. Beat Detection & Snapping
def test_detect_bgm_beats_wav_mp3_and_snap_cuts(tmp_path: Path):
    assert brand_kit.detect_bgm_beats(None) == []
    assert brand_kit.detect_bgm_beats(tmp_path / "missing.wav") == []

    bad_file = tmp_path / "corrupt.wav"
    bad_file.write_bytes(b"not a wave file")
    assert brand_kit.detect_bgm_beats(bad_file) == []

    wav = _write_beat_wav(tmp_path / "beats.wav", [0.5, 1.0, 1.5, 2.0, 2.5], duration_sec=3.0)
    wav_beats = brand_kit.detect_bgm_beats(wav)
    assert len(wav_beats) >= 4
    for expected in (0.5, 1.0, 1.5, 2.0):
        assert any(abs(b - expected) <= 0.04 for b in wav_beats), f"Missing beat ~{expected} in {wav_beats}"

    # MP3 path via FFmpeg pipe
    ffmpeg = media.get_ffmpeg_exe()
    assert ffmpeg is not None
    mp3 = tmp_path / "beats.mp3"
    subprocess.run(
        [ffmpeg, "-y", "-hide_banner", "-loglevel", "error", "-i", str(wav), "-c:a", "libmp3lame", "-q:a", "4", str(mp3)],
        check=True,
    )
    mp3_beats = brand_kit.detect_bgm_beats(mp3)
    assert len(mp3_beats) >= 4

    # Snap cuts to beats without breaking EdlCut contract or min_cut_sec
    cuts = [
        EdlCut(cut_index=0, clip="a.mp4", start_sec=0.0, end_sec=1.9, role="payoff_hook"),
        EdlCut(cut_index=1, clip="a.mp4", start_sec=1.9, end_sec=3.7, role="cook_action"),
        EdlCut(cut_index=2, clip="a.mp4", start_sec=0.0, end_sec=0.85, role="plating"),
    ]
    snapped, count = brand_kit.snap_cuts_to_beats(cuts, [2.0, 4.0, 5.2], max_snap_sec=0.25, min_cut_sec=0.8)
    assert count >= 2
    assert snapped[0].end_sec == 2.0
    # Cut 1 starts at 1.9; new cumulative end targets 4.0 -> dur becomes 2.0 -> end_sec=3.9
    assert snapped[1].end_sec == 3.9
    # Cut 2 cumulative boundary is 4.0 + 0.85 = 4.85; beat 5.2 is 0.35s away (> 0.25), so untouched
    assert snapped[2].end_sec == 0.85
    for c in snapped:
        assert c.end_sec > c.start_sec
        assert (c.end_sec - c.start_sec) >= 0.8


# ------------------------------------------------------------------ 5. Editor Filtergraph, Captions, Watermark & Real Render
def test_editor_brand_kit_captions_watermark_sfx_and_real_render(clean_brand_kit, fresh_state, tmp_path: Path):
    proj = "phase7d_editor_proj"
    inbox_dir = paths.project_inbox(proj)
    ws_dir = paths.project_workspace(proj)
    out_dir = paths.project_output(proj)
    _make_synthetic_clip(inbox_dir / "01.mp4", duration=4.4)
    edl = _sample_edl(proj)
    write_json(ws_dir / "edl.json", edl.model_dump())

    # Seed a temporary BGM WAV so beat_sync runs inside render_reel
    paths.BGM_DIR.mkdir(parents=True, exist_ok=True)
    temp_bgm = paths.BGM_DIR / "phase7d_test_beat.wav"
    _write_beat_wav(temp_bgm, [1.0, 2.0, 3.0, 4.0, 5.0, 6.0], duration_sec=6.5)

    try:
        brand_kit.save_brand_kit(
            {
                "preset": "midnight_chef",
                "font_name": "Segoe UI",
                "caption_highlight_hex": "#22CC88",
                "caption_base_hex": "#EEEEEE",
                "watermark": {
                    "enabled": True,
                    "text": "@TestChef",
                    "position": "top_left",
                    "opacity": 0.5,
                },
                "transition_sfx": {
                    "enabled": True,
                    "style": "subtle_chime",
                    "volume_db": -14.0,
                },
                "beat_sync": {
                    "enabled": True,
                    "max_snap_sec": 0.25,
                    "min_cut_sec": 0.8,
                },
            }
        )

        # Dry-run verifies ASS colors/font, drawtext watermark, SFX adelay+amix, and beat snapping
        dry = editor.render_reel(proj, dry_run=True, use_whisper=False, caption_style="karaoke")
        assert dry["ok"] is True
        assert dry["brand_kit_preset"] == "midnight_chef"
        assert dry["watermark_enabled"] is True
        assert dry["beat_sync"]["enabled"] is True
        assert dry["beat_sync"]["beats_detected"] >= 4
        assert dry["beat_sync"]["snapped_cuts"] >= 1
        assert dry["transition_sfx"]["enabled"] is True
        assert dry["transition_sfx"]["joins_count"] == 2

        ass_txt = (ws_dir / "captions.ass").read_text(encoding="utf-8")
        assert "Style: Hook,Segoe UI,54,&H0088CC22" in ass_txt
        assert "Style: Beat,Segoe UI,48,&H0088CC22,&H00EEEEEE" in ass_txt
        assert dry["captions"]["margin_v"] == 520
        assert r"\kf" in ass_txt

        master_cmd = dry["master_command"]
        vf_val = master_cmd[master_cmd.index("-vf") + 1]
        assert "ass=captions.ass" in vf_val
        assert "drawtext=" in vf_val
        assert "@TestChef" in vf_val
        assert "x=36:y=54" in vf_val

        af_val = master_cmd[master_cmd.index("-filter_complex") + 1]
        assert "adelay=" in af_val
        assert "amix=" in af_val

        # Real FFmpeg render succeeds end-to-end with captions + drawtext + BGM + SFX
        real = editor.render_reel(proj, dry_run=False, use_whisper=False, caption_style="karaoke")
        assert real["ok"] is True
        final_mp4 = out_dir / "final_reel.mp4"
        assert final_mp4.is_file()
        assert real["probe"]["width"] == 1080
        assert real["probe"]["height"] == 1920
        assert real["probe"]["has_audio"] is True
    finally:
        temp_bgm.unlink(missing_ok=True)


# ------------------------------------------------------------------ 6. Thumbnailer Brand Kit Pill Styling
def test_thumbnailer_applies_brand_kit_pill_colors_for_variant_a(clean_brand_kit, fresh_state):
    proj = "phase7d_cover_proj"
    inbox_dir = paths.project_inbox(proj)
    ws_dir = paths.project_workspace(proj)
    out_dir = paths.project_output(proj)
    _make_synthetic_clip(inbox_dir / "01.mp4", duration=3.6)
    edl = _sample_edl(proj)
    write_json(ws_dir / "edl.json", edl.model_dump())

    brand_kit.save_brand_kit(
        {
            "preset": "clean_minimal",
            "font_name": "Arial",
            "pill_bg_hex": "#FF0088",
            "pill_fg_hex": "#FFFFFF",
        }
    )

    res = thumbnailer.create_cover(proj, dry_run=True)
    assert res["ok"] is True
    assert res["receipt"]["brand_kit_preset"] == "clean_minimal"
    assert res["receipt"]["pill_bg_hex"] == "#FF0088"
    assert res["receipt"]["safe_square"] == {"x": [0, 1080], "y": [420, 1500]}

    # Verify Variant A image actually contains bright magenta-pink pill pixels inside the safe square
    with Image.open(out_dir / "cover_a.jpg") as im_a:
        assert im_a.size == (1080, 1920)
        safe_crop = np.array(im_a.crop((200, 420, 880, 1400)))
        magenta_pixels = int(
            np.sum(
                (safe_crop[:, :, 0] > 210)
                & (safe_crop[:, :, 1] < 50)
                & (safe_crop[:, :, 2] > 100)
            )
        )
        assert magenta_pixels > 500

    # Variant B retains its distinct green A/B pill rather than copying Variant A's magenta pill
    with Image.open(out_dir / "cover_b.jpg") as im_b:
        assert im_b.size == (1080, 1920)
        safe_crop_b = np.array(im_b.crop((200, 420, 880, 1400)))
        magenta_pixels_b = int(
            np.sum(
                (safe_crop_b[:, :, 0] > 210)
                & (safe_crop_b[:, :, 1] < 50)
                & (safe_crop_b[:, :, 2] > 100)
            )
        )
        assert magenta_pixels_b < 50
