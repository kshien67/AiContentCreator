"""Generate a realistic 3-clip synthetic cooking project in `inbox/sample_honey_garlic_chicken/`
so Phase 3 (Marcus -> Devon -> Chloe) can be verified end-to-end before dropping real footage.

Usage:
  .venv\\Scripts\\python.exe scripts\\create_sample_project.py
"""
from __future__ import annotations

import subprocess
import sys
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from core import media, paths


def _render_synthetic_clip(
    ffmpeg: str,
    out_mp4: Path,
    *,
    duration_sec: float,
    scene_kind: str,
) -> None:
    fps = 30
    w, h = 1080, 1920
    n_frames = int(round(duration_sec * fps))
    tmp_avi = out_mp4.with_suffix(".tmp.mp4")

    writer = cv2.VideoWriter(
        str(tmp_avi),
        cv2.VideoWriter_fourcc(*"mp4v"),
        fps,
        (w, h),
    )
    rng = np.random.default_rng(42 if scene_kind == "payoff" else (7 if scene_kind == "overhead" else 19))

    for f in range(n_frames):
        t = f / fps
        img = np.zeros((h, w, 3), dtype=np.uint8)

        if scene_kind == "overhead":
            # Warm wooden butcher-block board + fresh garlic & herb prep + knife chops
            img[:, :] = (48, 72, 108)  # BGR warm wood tone
            cv2.rectangle(img, (120, 420), (960, 1500), (66, 98, 142), -1)
            cv2.rectangle(img, (120, 420), (960, 1500), (95, 135, 185), 8)
            # Ceramic ingredient bowls + chopped scallions + seared strips
            cv2.circle(img, (340, 740), 130, (240, 236, 228), -1)
            cv2.circle(img, (340, 740), 110, (55, 130, 195), -1)
            for k in range(18):
                cx = 480 + ((k * 37) % 340)
                cy = 720 + ((k * 73) % 420)
                cv2.circle(img, (cx, cy), 18, (72, 178, 92), -1)
            # Subtle chopping motion across board
            slide = int(np.sin(t * 6.0) * 28)
            cv2.rectangle(img, (440 + slide, 1080), (760 + slide, 1130), (218, 224, 232), -1)
            cv2.putText(img, "PREP OVERHEAD", (290, 560), cv2.FONT_HERSHEY_DUPLEX, 1.4, (247, 241, 229), 3)

        elif scene_kind == "tripod":
            # Cast-iron skillet side-tripod shot with golden chicken sear & rising oil bubbles
            img[:, :] = (28, 30, 36)
            cv2.ellipse(img, (540, 1080), (420, 240), 0, 0, 360, (52, 54, 62), -1)
            cv2.ellipse(img, (540, 1040), (380, 200), 0, 0, 360, (38, 96, 178), -1)
            # Golden browned chicken pieces + sizzling oil bubbles
            for idx, (cx, cy) in enumerate([(410, 1010), (550, 975), (675, 1055), (490, 1100)]):
                cv2.ellipse(img, (cx, cy), (88, 56), idx * 25, 0, 360, (52, 128, 226), -1)
                cv2.ellipse(img, (cx - 12, cy - 10), (60, 34), idx * 25, 0, 360, (82, 168, 248), -1)
            for _ in range(28):
                bx = int(rng.integers(240, 840))
                by = int(rng.integers(890, 1180) - ((f * 9) % 45))
                cv2.circle(img, (bx, by), int(rng.integers(5, 14)), (135, 220, 255), 2)
            cv2.putText(img, "CAST-IRON SEAR", (295, 760), cv2.FONT_HERSHEY_DUPLEX, 1.4, (245, 215, 165), 3)

        else:
            # High-saturation glossy honey garlic butter glaze close-up payoff!
            img[:, :] = (24, 34, 62)
            # Matte stoneware bowl
            cv2.circle(img, (540, 980), 430, (46, 52, 64), -1)
            cv2.circle(img, (540, 980), 390, (34, 86, 188), -1)
            # Glossy caramelized bites + crisp sesame/scallion texture (high Laplacian variance!)
            for idx in range(24):
                rx = int(280 + (idx % 6) * 100 + np.sin(idx + t * 2) * 14)
                ry = int(730 + (idx // 6) * 115 + np.cos(idx + t * 2) * 10)
                cv2.ellipse(img, (rx, ry), (62, 42), (idx * 31) % 180, 0, 360, (32, 134, 242), -1)
                cv2.ellipse(img, (rx - 14, ry - 12), (24, 12), (idx * 31) % 180, 0, 360, (170, 232, 255), -1)
                cv2.circle(img, (rx + 18, ry + 8), 5, (235, 248, 255), -1)
                cv2.circle(img, (rx - 8, ry + 14), 6, (68, 194, 84), -1)
            cv2.putText(img, "GLOSSY HONEY GLAZE", (245, 515), cv2.FONT_HERSHEY_DUPLEX, 1.35, (250, 240, 220), 3)

        writer.write(img)
    writer.release()

    # Mux real cooking-like textured audio (filtered pink/brown noise sizzle @ ~ -22 dB)
    # so Devon's audio pipeline + Maya's non-silent QA gate exercise real non-silent audio!
    cmd = [
        ffmpeg,
        "-y",
        "-hide_banner",
        "-loglevel",
        "error",
        "-i",
        str(tmp_avi),
        "-f",
        "lavfi",
        "-t",
        f"{duration_sec:.2f}",
        "-i",
        "anoisesrc=color=pink:amplitude=0.14",
        "-af",
        "highpass=f=450,lowpass=f=6500,volume=0.55",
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
    ]
    subprocess.run(cmd, check=True)
    tmp_avi.unlink(missing_ok=True)


def create_sample_project(project_name: str = "sample_honey_garlic_chicken") -> Path:
    ffmpeg = media.get_ffmpeg_exe()
    if not ffmpeg:
        raise RuntimeError("FFmpeg not available; install imageio-ffmpeg or add ffmpeg to PATH.")

    proj_dir = paths.INBOX_DIR / project_name
    proj_dir.mkdir(parents=True, exist_ok=True)

    _render_synthetic_clip(ffmpeg, proj_dir / "01_prep_overhead.mp4", duration_sec=4.0, scene_kind="overhead")
    _render_synthetic_clip(ffmpeg, proj_dir / "02_sear_side_tripod.mp4", duration_sec=4.5, scene_kind="tripod")
    _render_synthetic_clip(ffmpeg, proj_dir / "03_glaze_payoff_closeup.mp4", duration_sec=4.0, scene_kind="payoff")

    brief = (
        "dish: Honey Garlic Butter Chicken\n"
        "cost: RM9\n"
        "cook_time: 12 min\n"
        "ingredients: chicken thigh, honey, soy sauce, butter, garlic, scallions\n"
        "note: Open on glossy honey-garlic glaze sizzle with snappy overhead + tripod cuts.\n"
    )
    (proj_dir / "brief.txt").write_text(brief, encoding="utf-8")
    return proj_dir


if __name__ == "__main__":
    out = create_sample_project()
    print(f"Created sample cooking project -> {out}")
