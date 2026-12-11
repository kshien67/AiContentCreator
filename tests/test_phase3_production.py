"""Phase 3 tests: Unified LLM client + Marcus (director), Devon (editor), Chloe (thumbnailer)."""
from __future__ import annotations

import json
import subprocess
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

from agents import director, editor, state_manager, thumbnailer
from core import llm_client, media, paths
from core.schemas import EdlDocument


def _make_test_clip(ffmpeg: str, out_mp4: Path, *, duration_sec: float = 4.2, color_bgr=(40, 120, 220), rich_texture: bool = True):
    fps = 30
    w, h = 540, 960
    tmp = out_mp4.with_suffix(".tmp.mp4")
    writer = cv2.VideoWriter(str(tmp), cv2.VideoWriter_fourcc(*"mp4v"), fps, (w, h))
    for i in range(int(round(duration_sec * fps))):
        frame = np.full((h, w, 3), color_bgr, dtype=np.uint8)
        if rich_texture:
            for k in range(18):
                cx = 90 + ((k * 73 + i * 5) % 360)
                cy = 220 + ((k * 109) % 520)
                cv2.circle(frame, (cx, cy), 22, (235, 240, 250), 3)
        writer.write(frame)
    writer.release()

    subprocess.run(
        [
            ffmpeg, "-y", "-hide_banner", "-loglevel", "error",
            "-i", str(tmp),
            "-f", "lavfi", "-t", f"{duration_sec:.2f}", "-i", "anoisesrc=color=pink:amplitude=0.12",
            "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p",
            "-c:a", "aac", "-b:a", "128k", "-shortest", str(out_mp4),
        ],
        check=True,
    )
    tmp.unlink(missing_ok=True)


def test_llm_client_offline_and_mock_ollama_with_full_skills(monkeypatch):
    res, provider = llm_client.generate_json("Return JSON", agent_id="elena", dry_run=True)
    assert res is None
    assert provider == "offline"

    assert llm_client.strip_json_fences('```json\n{"ok": true}\n```') == '{"ok": true}'

    captured_prompts: list[str] = []

    class _FakeResp:
        status_code = 200

        def json(self):
            return {"message": {"content": '{"hook_text": "RM8 mushroom pasta", "ok": true}'}}

    class _FakeClient:
        def __init__(self, *args, **kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def post(self, url, json=None):
            captured_prompts.append(json["messages"][0]["content"])
            return _FakeResp()

    monkeypatch.setenv("SIMMER__LLM__PROVIDER", "ollama")
    monkeypatch.setenv("SIMMER__LLM__FULL_SKILLS", "true")
    from core import settings
    settings.reload_settings()
    monkeypatch.setattr(llm_client.httpx, "Client", _FakeClient)

    try:
        parsed, used = llm_client.generate_json("Design hook", agent_id="elena", dry_run=False)
        assert used == "ollama"
        assert parsed["ok"] is True
        assert len(captured_prompts) == 1
        # Verify full bound skills + studio context were fed without short 1400-char truncation
        assert "Simmer & Cut Studio" in captured_prompts[0]
        assert "Content Strategy" in captured_prompts[0]
        assert len(captured_prompts[0]) > 3000
    finally:
        monkeypatch.delenv("SIMMER__LLM__PROVIDER", raising=False)
        monkeypatch.delenv("SIMMER__LLM__FULL_SKILLS", raising=False)
        settings.reload_settings()


def test_production_floor_marcus_devon_chloe_end_to_end(fresh_state):
    ffmpeg = media.get_ffmpeg_exe()
    assert ffmpeg is not None, "FFmpeg (or imageio-ffmpeg) must be installed for Phase 3 verification"

    project = "test_garlic_tofu"
    inbox_dir = paths.INBOX_DIR / project
    inbox_dir.mkdir(parents=True, exist_ok=True)
    (inbox_dir / "brief.txt").write_text(
        "dish: Crispy Garlic Tofu\ncost: RM7\ncook_time: 10 min\n",
        encoding="utf-8",
    )
    _make_test_clip(ffmpeg, inbox_dir / "01_prep_overhead.mp4", duration_sec=4.0, color_bgr=(60, 100, 140))
    _make_test_clip(ffmpeg, inbox_dir / "02_sear_side_tripod.mp4", duration_sec=4.2, color_bgr=(50, 115, 190))
    _make_test_clip(ffmpeg, inbox_dir / "03_glaze_payoff_closeup.mp4", duration_sec=4.0, color_bgr=(40, 130, 240))

    # 1. Marcus creates validated EDL honoring 0.5s sensory rule & mixed framing
    m_res = director.create_edl(project, dry_run=True)
    assert m_res["ok"] is True
    edl = EdlDocument.model_validate(m_res["edl"])
    assert edl.cuts[0].role == "payoff_hook"
    assert 1.4 <= (edl.cuts[0].end_sec - edl.cuts[0].start_sec) <= 2.6
    framings = {c.framing for c in edl.cuts}
    assert "side_tripod" in framings and "closeup_handheld" in framings
    assert any(c.motion_hint == "micro_zoom" for c in edl.cuts if c.framing == "side_tripod")

    # 2. Devon validates dry-run FFmpeg plan AND resets low_power_mode cleanly
    d_dry = editor.render_reel(project, dry_run=True, use_whisper=False)
    assert d_dry["ok"] is True and d_dry["dry_run"] is True
    assert d_dry["captions"]["safe_zone_verified"] is True
    assert d_dry["captions"]["margin_v"] >= 430  # strictly clear of bottom 22% (422px)
    assert state_manager.get_state()["low_power_mode"] is False

    # 3. Devon renders real playable 1080x1920 H.264/AAC/+faststart final_reel.mp4
    d_real = editor.render_reel(project, dry_run=False, use_whisper=False)
    assert d_real["ok"] is True
    final_mp4 = Path(d_real["final_reel_path"])
    assert final_mp4.is_file()
    probe = d_real["probe"]
    assert probe["width"] == 1080
    assert probe["height"] == 1920
    assert probe["duration_sec"] >= 8.0
    assert probe["has_audio"] is True
    assert probe["mean_audio_db"] is not None and probe["mean_audio_db"] > -55.0
    assert state_manager.get_state()["low_power_mode"] is False

    # 4. Chloe extracts +/-0.3s frames, filters blur, renders 1080x1920 safe cover.jpg
    c_res = thumbnailer.create_cover(project, dry_run=True)
    assert c_res["ok"] is True
    cover_path = Path(c_res["cover_path"])
    assert cover_path.is_file()
    with Image.open(cover_path) as im:
        assert im.size == (1080, 1920)
    words = c_res["receipt"]["headline"].split()
    assert 3 <= len(words) <= 5


def test_chloe_blur_filter_rejects_blurry_frame(tmp_path):
    # Sharp textured image vs Gaussian blurred image
    sharp = np.zeros((480, 270, 3), dtype=np.uint8)
    for k in range(25):
        cv2.circle(sharp, (30 + (k * 37) % 210, 40 + (k * 61) % 400), 16, (255, 255, 255), 2)
    blurry = cv2.GaussianBlur(sharp, (31, 31), 12)

    sharp_p = tmp_path / "sharp.jpg"
    blur_p = tmp_path / "blur.jpg"
    cv2.imwrite(str(sharp_p), sharp)
    cv2.imwrite(str(blur_p), blurry)

    lap_s, warm_s, comb_s = thumbnailer._score_frame(sharp)
    lap_b, warm_b, comb_b = thumbnailer._score_frame(blurry)
    assert lap_s > lap_b * 3

    kept = thumbnailer.filter_sharp_candidates(
        [
            {"filename": "blur.jpg", "path": blur_p, "laplacian_var": lap_b, "combined_score": comb_b},
            {"filename": "sharp.jpg", "path": sharp_p, "laplacian_var": lap_s, "combined_score": comb_s},
        ],
        threshold=60.0,
    )
    assert len(kept) >= 1
    assert kept[0]["filename"] == "sharp.jpg"
