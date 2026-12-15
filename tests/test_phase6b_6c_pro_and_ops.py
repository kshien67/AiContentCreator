"""Phase 6B & 6C tests: Karaoke captions, TTS voiceover, Chloe A/B covers, Setup Wizard & Studio Launcher."""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

from fastapi.testclient import TestClient
from PIL import Image
import yaml

import api_server
from agents import editor, thumbnailer
from core import media, paths, settings, studio_review
from core.jsonstore import read_json, write_json
from core.schemas import CaptionBrief, EdlCut, EdlDocument, ThumbnailCandidate

client = TestClient(api_server.app)


def _sample_edl(project: str = "phase6b_dish") -> EdlDocument:
    return EdlDocument(
        version=1,
        project=project,
        template_used="seed_budget_breakdown",
        idea_id_used=None,
        source_type="hybrid",
        hook_type="price_reveal",
        hook_text="RM8 Honey Garlic Chicken in 12 Min",
        cover_headline="RM8 HONEY CHICKEN",
        target_duration_sec=10.0,
        avg_cut_sec=2.0,
        cuts=[
            EdlCut(
                cut_index=0,
                clip="01.mp4",
                start_sec=0.0,
                end_sec=2.2,
                framing="closeup_handheld",
                motion_hint="cut_on_action",
                role="payoff_hook",
                overlay_text="RM8 Honey Garlic Chicken",
            ),
            EdlCut(
                cut_index=1,
                clip="01.mp4",
                start_sec=2.2,
                end_sec=4.6,
                framing="side_tripod",
                motion_hint="micro_zoom",
                role="prep",
                overlay_text="Sear chicken until golden",
            ),
        ],
        thumbnail_candidates=[
            ThumbnailCandidate(clip="01.mp4", timestamp_sec=0.5, reel_timestamp_sec=0.5, reason="Glaze pour"),
            ThumbnailCandidate(clip="01.mp4", timestamp_sec=2.8, reel_timestamp_sec=2.8, reason="Golden sear"),
        ],
        caption_brief=CaptionBrief(
            dish_title="Honey Garlic Chicken",
            estimated_cost="RM8",
            cook_time_min=12,
            key_ingredients=["chicken", "garlic", "honey", "soy sauce"],
            save_trigger_cta="Save this RM8 dinner for tonight.",
            series_day=1,
        ),
    )


def _make_synthetic_clip(out_mp4: Path, *, duration: float = 4.0) -> None:
    ffmpeg = media.get_ffmpeg_exe()
    assert ffmpeg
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
            "testsrc2=size=640x1138:rate=30",
            "-f",
            "lavfi",
            "-t",
            f"{duration:.2f}",
            "-i",
            "anoisesrc=color=pink:amplitude=0.12",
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


# ------------------------------------------------------------------ Phase 6B: Karaoke Captions & TTS
def test_karaoke_and_classic_ass_subtitles(tmp_path: Path):
    edl = _sample_edl()

    ass_karaoke = tmp_path / "karaoke.ass"
    info_k = editor.build_ass_subtitles(edl, ass_karaoke, caption_style="karaoke")
    txt_k = ass_karaoke.read_text(encoding="utf-8")
    assert info_k["caption_style"] == "karaoke"
    assert info_k["margin_v"] == 520
    assert r"\kf" in txt_k
    assert "&H0068BAF5" in txt_k
    assert "PlayResY: 1920" in txt_k

    # Also test word-level Whisper dict segments
    ass_whisper_k = tmp_path / "whisper_karaoke.ass"
    info_wk = editor.build_ass_subtitles(
        edl,
        ass_whisper_k,
        whisper_segments=[
            {
                "start": 0.1,
                "end": 1.4,
                "text": "Crispy honey garlic glaze",
                "words": [
                    {"start": 0.1, "end": 0.45, "word": "Crispy"},
                    {"start": 0.45, "end": 0.85, "word": "honey"},
                    {"start": 0.85, "end": 1.15, "word": "garlic"},
                    {"start": 1.15, "end": 1.40, "word": "glaze"},
                ],
            }
        ],
        caption_style="karaoke",
    )
    txt_wk = ass_whisper_k.read_text(encoding="utf-8")
    assert info_wk["mode"] == "whisper"
    assert r"{\kf35}Crispy" in txt_wk
    assert r"{\kf25}glaze" in txt_wk

    # Classic mode preserves plain captions without \kf tags
    ass_classic = tmp_path / "classic.ass"
    info_c = editor.build_ass_subtitles(edl, ass_classic, caption_style="classic")
    txt_c = ass_classic.read_text(encoding="utf-8")
    assert info_c["caption_style"] == "classic"
    assert r"\kf" not in txt_c


def test_tts_voiceover_script_and_master_command(tmp_path: Path, fresh_state):
    proj = "phase6b_tts_proj"
    inbox_dir = paths.project_inbox(proj)
    ws_dir = paths.project_workspace(proj)
    edl = _sample_edl(proj)
    write_json(ws_dir / "edl.json", edl.model_dump())
    inbox_dir.mkdir(parents=True, exist_ok=True)
    (inbox_dir / "01.mp4").write_bytes(b"placeholder")

    script = editor.build_voiceover_script(edl)
    assert "RM8 Honey Garlic Chicken" in script
    assert "Sear chicken until golden" in script

    vo_wav = ws_dir / "voiceover.wav"
    planned = editor.synthesize_voiceover(edl, vo_wav, dry_run=True)
    assert planned == vo_wav

    bgm = tmp_path / "bgm.mp3"
    bgm.write_bytes(b"mp3")
    cmd_both = editor._build_master_command(
        "ffmpeg",
        "assembled.mp4",
        "captions.ass",
        bgm,
        tmp_path / "out.mp4",
        voiceover_path=vo_wav,
    )
    af_both = cmd_both[cmd_both.index("-filter_complex") + 1]
    assert "amix=inputs=3" in af_both
    assert "volume=-14dB[asmr]" in af_both
    assert "volume=-22dB[bgm]" in af_both

    cmd_vo_only = editor._build_master_command(
        "ffmpeg",
        "assembled.mp4",
        "captions.ass",
        None,
        tmp_path / "out2.mp4",
        voiceover_path=vo_wav,
    )
    af_vo = cmd_vo_only[cmd_vo_only.index("-filter_complex") + 1]
    assert "amix=inputs=2" in af_vo
    assert "[vo]" in af_vo

    res = editor.render_reel(proj, dry_run=True, use_whisper=False, audio_mode="tts_bgm", caption_style="karaoke")
    assert res["ok"] is True
    assert res["audio_mode"] == "tts_bgm"
    assert res["caption_style"] == "karaoke"
    assert res["voiceover_track"] == str(vo_wav)
    assert settings.get("studio.audio_mode") == "asmr_bgm"


# ------------------------------------------------------------------ Phase 6B: Chloe A/B Covers & Swapping
def test_chloe_ab_cover_generation_and_api_swap(fresh_state):
    proj = "phase6b_ab_cover"
    inbox_dir = paths.project_inbox(proj)
    ws_dir = paths.project_workspace(proj)
    out_dir = paths.project_output(proj)

    _make_synthetic_clip(inbox_dir / "01.mp4", duration=3.6)
    edl = _sample_edl(proj)
    write_json(ws_dir / "edl.json", edl.model_dump())

    res = thumbnailer.create_cover(proj, dry_run=True)
    assert res["ok"] is True
    assert (out_dir / "cover.jpg").is_file()
    assert (out_dir / "cover_a.jpg").is_file()
    assert (out_dir / "cover_b.jpg").is_file()
    assert (out_dir / "cover_ab.json").is_file()

    with Image.open(out_dir / "cover_b.jpg") as im_b:
        assert im_b.size == (1080, 1920)

    ab_json = read_json(out_dir / "cover_ab.json", {})
    assert ab_json["active_variant"] == "A"
    assert ab_json["variants"]["A"]["headline"] != ab_json["variants"]["B"]["headline"]

    # List outputs includes A/B metadata and preview URLs
    r_list = client.get("/api/outputs")
    assert r_list.status_code == 200
    item = next(i for i in r_list.json()["outputs"] if i["project"] == proj)
    assert item["has_cover_b"] is True
    assert item["cover_a_url"] == f"/api/outputs/{proj}/media/cover_a.jpg"
    assert item["cover_b_url"] == f"/api/outputs/{proj}/media/cover_b.jpg"

    # Media endpoint serves both variants safely
    r_b = client.get(item["cover_b_url"])
    assert r_b.status_code == 200
    assert r_b.headers["content-type"].startswith("image/jpeg")

    # Swap active cover to Variant B -> cover.jpg matches cover_b.jpg bytes
    r_swap_b = client.post(f"/api/outputs/{proj}/cover-variant", json={"variant": "B"})
    assert r_swap_b.status_code == 200
    assert r_swap_b.json()["active_variant"] == "B"
    assert (out_dir / "cover.jpg").read_bytes() == (out_dir / "cover_b.jpg").read_bytes()

    # Swap back to Variant A -> cover.jpg matches cover_a.jpg bytes
    r_swap_a = client.post(f"/api/outputs/{proj}/cover-variant", json={"variant": "A"})
    assert r_swap_a.status_code == 200
    assert r_swap_a.json()["active_variant"] == "A"
    assert (out_dir / "cover.jpg").read_bytes() == (out_dir / "cover_a.jpg").read_bytes()

    # Invalid variant and traversal fail safely
    assert client.post(f"/api/outputs/{proj}/cover-variant", json={"variant": "C"}).status_code == 422
    assert client.post("/api/outputs/..%5cbad/cover-variant", json={"variant": "A"}).status_code == 400


# ------------------------------------------------------------------ Phase 6C: Setup Wizard & Launcher Syntax
def test_setup_wizard_non_interactive_validation_and_masking(tmp_path: Path):
    cfg_path = tmp_path / "settings.yaml"
    cfg_path.write_text(
        yaml.safe_dump({"studio": {"name": "Keep Custom Name"}, "telegram": {"bot_token": "999:SUPERSECRETTOKEN123"}}, sort_keys=False),
        encoding="utf-8",
    )

    wizard_py = Path(__file__).resolve().parents[1] / "scripts" / "setup_wizard.py"

    # Valid updates preserve existing custom values and mask secrets on stdout
    proc_ok = subprocess.run(
        [
            sys.executable,
            str(wizard_py),
            "--non-interactive",
            "--config",
            str(cfg_path),
            "--set",
            "studio.audio_mode=tts_bgm",
            "--set",
            "editor.caption_style=karaoke",
            "--set",
            "telegram.chat_id=123456789",
            "--set",
            "storage.provider=supabase",
        ],
        capture_output=True,
        text=True,
    )
    assert proc_ok.returncode == 0, proc_ok.stderr
    assert "SUPERSECRETTOKEN123" not in proc_ok.stdout
    out_json = json.loads(proc_ok.stdout)
    assert out_json["ok"] is True

    written = yaml.safe_load(cfg_path.read_text(encoding="utf-8"))
    assert written["studio"]["name"] == "Keep Custom Name"
    assert written["studio"]["audio_mode"] == "tts_bgm"
    assert written["editor"]["caption_style"] == "karaoke"
    assert written["telegram"]["chat_id"] == "123456789"
    assert written["storage"]["provider"] == "supabase"
    assert written["telegram"]["bot_token"] == "999:SUPERSECRETTOKEN123"

    # Invalid telegram.chat_id rejected with non-zero exit
    proc_bad = subprocess.run(
        [
            sys.executable,
            str(wizard_py),
            "--non-interactive",
            "--config",
            str(cfg_path),
            "--set",
            "telegram.chat_id=not_numeric",
        ],
        capture_output=True,
        text=True,
    )
    assert proc_bad.returncode != 0
    assert "numeric Telegram ID" in proc_bad.stderr

    # System Doctor --check runs cleanly
    proc_chk = subprocess.run(
        [sys.executable, str(wizard_py), "--check"],
        capture_output=True,
        text=True,
    )
    assert proc_chk.returncode == 0, proc_chk.stderr
    assert "SYSTEM DOCTOR" in proc_chk.stdout


def test_start_studio_ps1_syntax_valid():
    launcher = Path(__file__).resolve().parents[1] / "scripts" / "start_studio.ps1"
    assert launcher.is_file()
    ps_cmd = (
        "$errors = $null; "
        f"[void][System.Management.Automation.Language.Parser]::ParseFile('{launcher}', [ref]$null, [ref]$errors); "
        "if ($errors -and $errors.Count -gt 0) { $errors | ForEach-Object { Write-Error $_.Message }; exit 1 }"
    )
    proc = subprocess.run(["powershell", "-NoProfile", "-Command", ps_cmd], capture_output=True, text=True)
    assert proc.returncode == 0, proc.stderr or proc.stdout
