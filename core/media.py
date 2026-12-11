"""Shared FFmpeg & OpenCV media helpers for Phase 3 (Marcus, Devon, Chloe) and Phase 4 QA."""
from __future__ import annotations

import re
import shutil
import subprocess
from pathlib import Path
from typing import Any, Optional

VIDEO_EXTENSIONS = {".mp4", ".mov", ".mkv", ".webm", ".m4v", ".avi"}
AUDIO_EXTENSIONS = {".mp3", ".wav", ".m4a", ".aac", ".ogg", ".flac"}


def get_ffmpeg_exe() -> Optional[str]:
    """Return system `ffmpeg` if on PATH, otherwise the bundled `imageio-ffmpeg` binary."""
    sys_exe = shutil.which("ffmpeg")
    if sys_exe:
        return sys_exe
    try:
        import imageio_ffmpeg

        exe = imageio_ffmpeg.get_ffmpeg_exe()
        if exe and Path(exe).is_file():
            return exe
    except Exception:
        pass
    return None


def list_video_clips(folder: Path) -> list[Path]:
    if not folder.is_dir():
        return []
    return sorted(
        p for p in folder.iterdir() if p.is_file() and p.suffix.lower() in VIDEO_EXTENSIONS
    )


def probe_video(video_path: Path) -> dict[str, Any]:
    """Probe width, height, fps, frame_count, duration_sec, file_size_bytes, and audio presence."""
    info: dict[str, Any] = {
        "path": str(video_path),
        "name": video_path.name,
        "width": 0,
        "height": 0,
        "fps": 30.0,
        "frame_count": 0,
        "duration_sec": 0.0,
        "file_size_bytes": video_path.stat().st_size if video_path.is_file() else 0,
        "has_audio": False,
        "mean_audio_db": None,
    }

    try:
        import cv2

        cap = cv2.VideoCapture(str(video_path))
        if cap.isOpened():
            info["width"] = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 0)
            info["height"] = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 0)
            fps = float(cap.get(cv2.CAP_PROP_FPS) or 30.0)
            frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
            info["fps"] = round(fps, 3) if fps > 0 else 30.0
            info["frame_count"] = frames
            if frames > 0 and info["fps"] > 0:
                info["duration_sec"] = round(frames / info["fps"], 3)
            cap.release()
    except Exception:
        pass

    ffmpeg = get_ffmpeg_exe()
    if ffmpeg and video_path.is_file():
        try:
            proc = subprocess.run(
                [ffmpeg, "-hide_banner", "-i", str(video_path), "-af", "volumedetect", "-f", "null", "-"],
                capture_output=True,
                text=True,
                timeout=20,
            )
            stderr = proc.stderr or ""
            info["has_audio"] = bool(re.search(r"Stream #\d+:\d+.*Audio:", stderr))
            m_mean = re.search(r"mean_volume:\s*(-?\d+(?:\.\d+)?)\s*dB", stderr)
            if m_mean:
                info["mean_audio_db"] = float(m_mean.group(1))
            if info["duration_sec"] <= 0:
                m_dur = re.search(r"Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)", stderr)
                if m_dur:
                    h, m, s = int(m_dur.group(1)), int(m_dur.group(2)), float(m_dur.group(3))
                    info["duration_sec"] = round(h * 3600 + m * 60 + s, 3)
        except Exception:
            pass

    return info
