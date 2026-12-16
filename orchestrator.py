"""Master Studio Orchestrator — Folder Watcher, Full Pipeline & Daily Learning Sync.

Usage:
    # Run the 4-agent production chain (Marcus -> Devon -> Chloe -> Maya) on one project
    .venv\\Scripts\\python.exe orchestrator.py --project sample_honey_garlic_chicken --dry-run --no-whisper

    # Watch inbox/ continuously for new footage drops
    .venv\\Scripts\\python.exe orchestrator.py --watch

    # Execute daily learning retrospective + IG Insights sync (invoked by .antigravity/sidecar.json)
    .venv\\Scripts\\python.exe orchestrator.py --daily-sync --non-interactive

    # List valid projects currently in inbox/
    .venv\\Scripts\\python.exe orchestrator.py --list-projects
"""
from __future__ import annotations

import argparse
import hashlib
import json
import logging
import sys
import threading
import time
from pathlib import Path
from typing import Any, Optional

from watchdog.events import FileSystemEvent, FileSystemEventHandler
from watchdog.observers import Observer

from agents import director, editor, publisher, researcher, thumbnailer
from core import media, paths
from core.jsonstore import locked_json, now_iso, read_json

log = logging.getLogger("simmer.orchestrator")


def _default_orchestrator_state() -> dict[str, Any]:
    return {
        "version": 1,
        "updated_at": None,
        "last_daily_sync_at": None,
        "last_daily_sync_ok": None,
        "processed": {},
    }


def list_inbox_projects() -> list[dict[str, Any]]:
    """Return sorted project folders in `inbox/` containing at least 1 video clip."""
    paths.ensure_dirs()
    if not paths.INBOX_DIR.is_dir():
        return []

    projects: list[dict[str, Any]] = []
    for entry in sorted(paths.INBOX_DIR.iterdir(), key=lambda p: p.name.lower()):
        if not entry.is_dir() or entry.name.startswith(".") or entry.name.startswith("_"):
            continue
        clips = media.list_video_clips(entry)
        if not clips:
            continue
        name = entry.name
        ws_dir = paths.WORKSPACE_DIR / name
        out_dir = paths.OUTPUT_DIR / name
        projects.append(
            {
                "project": name,
                "clip_count": len(clips),
                "has_brief": (entry / "brief.txt").is_file(),
                "has_edl": (ws_dir / "edl.json").is_file(),
                "has_final_reel": (out_dir / "final_reel.mp4").is_file(),
                "has_cover": (out_dir / "cover.jpg").is_file(),
                "has_receipt": (out_dir / "publish_receipt.json").is_file(),
            }
        )
    return projects


def compute_project_fingerprint(project: str) -> str:
    """Compute a deterministic fingerprint over clips and brief.txt inside `inbox/<project>/`."""
    safe_project = paths.sanitize_project_name(project)
    inbox_dir = paths.project_inbox(safe_project)
    hasher = hashlib.sha256()
    clips = media.list_video_clips(inbox_dir)
    files: list[Path] = list(clips)
    brief_path = inbox_dir / "brief.txt"
    if brief_path.is_file():
        files.append(brief_path)

    for f in sorted(files, key=lambda p: p.name.lower()):
        st = f.stat()
        hasher.update(f"{f.name}:{st.st_size}:{int(st.st_mtime)}|".encode("utf-8"))
    return hasher.hexdigest()


def run_project_pipeline(
    project: str,
    *,
    dry_run: bool = False,
    use_whisper: bool = True,
    immediate: bool = False,
    skip_render: bool = False,
) -> dict[str, Any]:
    """Execute Marcus -> Devon -> Chloe -> Maya end-to-end on `inbox/<project>/`."""
    paths.ensure_dirs()
    started = time.monotonic()
    safe_project = paths.sanitize_project_name(project)
    inbox_dir = paths.project_inbox(safe_project)
    if not inbox_dir.is_dir():
        raise FileNotFoundError(f"Inbox project folder does not exist: {inbox_dir}")
    clips = media.list_video_clips(inbox_dir)
    if not clips:
        raise FileNotFoundError(f"No video clips found in inbox/{safe_project}/")

    with paths.project_lock(safe_project):
        edl_res = director.create_edl(safe_project, dry_run=dry_run, return_to_idle=True)
        edit_res = editor.render_reel(
            safe_project,
            dry_run=skip_render,
            use_whisper=use_whisper,
            return_to_idle=True,
        )

        final_reel_path = paths.project_output(safe_project) / "final_reel.mp4"
        if skip_render and not final_reel_path.is_file():
            return {
                "ok": True,
                "project": safe_project,
                "dry_run": dry_run,
                "skip_render": True,
                "director": edl_res,
                "editor": edit_res,
                "thumbnailer": None,
                "publisher": None,
                "elapsed_sec": round(time.monotonic() - started, 2),
            }

        cover_res = thumbnailer.create_cover(safe_project, dry_run=dry_run, return_to_idle=True)
        pub_res = publisher.publish_project(
            safe_project,
            dry_run=dry_run,
            immediate=immediate,
            return_to_idle=True,
        )

        fingerprint = compute_project_fingerprint(safe_project)
        with locked_json(paths.ORCHESTRATOR_STATE_FILE, _default_orchestrator_state()) as ostate:
            processed = ostate.setdefault("processed", {})
            processed[safe_project] = {
                "fingerprint": fingerprint,
                "ok": bool(pub_res.get("ok")),
                "mode": pub_res.get("mode"),
                "dry_run": dry_run,
                "last_run_at": now_iso(),
            }
            ostate["updated_at"] = now_iso()

    return {
        "ok": bool(pub_res.get("ok")),
        "project": safe_project,
        "dry_run": dry_run,
        "fingerprint": fingerprint,
        "director": edl_res,
        "editor": edit_res,
        "thumbnailer": cover_res,
        "publisher": pub_res,
        "elapsed_sec": round(time.monotonic() - started, 2),
    }


def run_daily_sync(*, dry_run: bool = False, non_interactive: bool = True) -> dict[str, Any]:
    """Run the scheduled daily sync: Maya Insights -> Elena Scan & Retrospective -> Telegram Report."""
    paths.ensure_dirs()
    started = time.monotonic()

    insights = publisher.sync_insights(dry_run=dry_run, return_to_idle=True)
    scan = researcher.run_scan(dry_run=dry_run, include_retrospective=True)
    report = publisher.push_daily_learning_report(insights, scan, dry_run=dry_run)

    with locked_json(paths.ORCHESTRATOR_STATE_FILE, _default_orchestrator_state()) as ostate:
        ostate["last_daily_sync_at"] = now_iso()
        ostate["last_daily_sync_ok"] = True
        ostate["updated_at"] = now_iso()

    if not dry_run:
        from core import n8n_bridge

        n8n_bridge.emit_event(
            "daily_sync_complete",
            {
                "elapsed_sec": round(time.monotonic() - started, 2),
                "insights_updated": bool((insights or {}).get("ok", True)),
                "scan_summary": {
                    "ideas_structured": len((scan or {}).get("structured_ideas") or []),
                    "templates_added": len((scan or {}).get("templates_added") or []),
                },
            },
        )

    return {
        "ok": True,
        "dry_run": dry_run,
        "non_interactive": non_interactive,
        "insights": insights,
        "scan": scan,
        "report": report,
        "elapsed_sec": round(time.monotonic() - started, 2),
    }


class _InboxChangeHandler(FileSystemEventHandler):
    def __init__(self, dirty_event: threading.Event):
        super().__init__()
        self._dirty = dirty_event

    def on_any_event(self, event: FileSystemEvent) -> None:
        self._dirty.set()


def watch_inbox(
    *,
    poll_sec: float = 2.0,
    settle_sec: float = 3.0,
    dry_run: bool = False,
    use_whisper: bool = True,
    immediate: bool = False,
    max_cycles: Optional[int] = None,
) -> list[dict[str, Any]]:
    """Watch `inbox/` using watchdog and auto-trigger pipelines once uploads settle."""
    paths.ensure_dirs()
    dirty_event = threading.Event()
    observer = Observer()
    observer.schedule(_InboxChangeHandler(dirty_event), str(paths.INBOX_DIR), recursive=True)
    observer.start()

    seen_fingerprints: dict[str, tuple[str, float]] = {}
    results: list[dict[str, Any]] = []

    def _seed_initial() -> None:
        ostate = read_json(paths.ORCHESTRATOR_STATE_FILE, _default_orchestrator_state()) or _default_orchestrator_state()
        processed = ostate.get("processed") or {}
        now_m = time.monotonic()
        for item in list_inbox_projects():
            proj = item["project"]
            fp = compute_project_fingerprint(proj)
            if (processed.get(proj) or {}).get("fingerprint") != fp:
                seen_fingerprints[proj] = (fp, now_m)

    _seed_initial()
    cycles = 0
    try:
        while max_cycles is None or cycles < max_cycles:
            dirty_event.wait(timeout=max(0.05, float(poll_sec)))
            dirty_event.clear()
            cycles += 1

            ostate = read_json(paths.ORCHESTRATOR_STATE_FILE, _default_orchestrator_state()) or _default_orchestrator_state()
            processed = ostate.get("processed") or {}
            now_m = time.monotonic()

            current_projects = {item["project"] for item in list_inbox_projects()}
            for stale in list(seen_fingerprints.keys()):
                if stale not in current_projects:
                    seen_fingerprints.pop(stale, None)

            for proj in sorted(current_projects):
                fp = compute_project_fingerprint(proj)
                if (processed.get(proj) or {}).get("fingerprint") == fp:
                    seen_fingerprints.pop(proj, None)
                    continue

                prev = seen_fingerprints.get(proj)
                if prev is None or prev[0] != fp:
                    seen_fingerprints[proj] = (fp, now_m)
                    if settle_sec > 0:
                        continue
                else:
                    if (now_m - prev[1]) < settle_sec:
                        continue

                seen_fingerprints.pop(proj, None)
                try:
                    res = run_project_pipeline(
                        proj,
                        dry_run=dry_run,
                        use_whisper=use_whisper,
                        immediate=immediate,
                    )
                    results.append(res)
                except Exception as exc:
                    log.error("Pipeline failed for %s: %s", proj, exc)
                    with locked_json(paths.ORCHESTRATOR_STATE_FILE, _default_orchestrator_state()) as ostate:
                        processed_map = ostate.setdefault("processed", {})
                        processed_map[proj] = {
                            "fingerprint": fp,
                            "ok": False,
                            "error": str(exc)[:300],
                            "dry_run": dry_run,
                            "last_run_at": now_iso(),
                        }
                        ostate["updated_at"] = now_iso()
                    results.append({"ok": False, "project": proj, "error": str(exc)})
    except KeyboardInterrupt:
        pass
    finally:
        observer.stop()
        observer.join(timeout=5.0)

    return results


def main(argv: Optional[list[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="Simmer & Cut Studio — Master Orchestrator")
    parser.add_argument("--project", help="Run full production pipeline on inbox/<project>/")
    parser.add_argument("--daily-sync", action="store_true", help="Run daily IG insights + Elena learning sync")
    parser.add_argument(
        "--non-interactive",
        action="store_true",
        help="Headless sidecar execution flag (no interactive prompts)",
    )
    parser.add_argument("--watch", action="store_true", help="Continuously watch inbox/ for new raw footage")
    parser.add_argument("--list-projects", action="store_true", help="List detected projects in inbox/")
    parser.add_argument("--dry-run", action="store_true", help="Disable external LLM/storage/IG/Telegram APIs")
    parser.add_argument("--no-whisper", action="store_true", help="Skip faster-whisper transcription in Devon")
    parser.add_argument("--immediate", action="store_true", help="Publish immediately even before publish_window")
    parser.add_argument("--skip-render", action="store_true", help="Validate FFmpeg render plan without encoding")
    parser.add_argument("--poll-sec", type=float, default=2.0, help="Watcher poll interval seconds")
    parser.add_argument("--settle-sec", type=float, default=3.0, help="Seconds clips must stay unchanged before run")
    args = parser.parse_args(argv)

    use_whisper = not args.no_whisper

    if args.list_projects:
        print(json.dumps({"projects": list_inbox_projects()}, indent=2))
        return 0

    if args.daily_sync:
        res = run_daily_sync(dry_run=args.dry_run, non_interactive=True if args.non_interactive else True)
        print(json.dumps(res, indent=2, default=str))
        return 0 if res.get("ok") else 1

    if args.project:
        res = run_project_pipeline(
            args.project,
            dry_run=args.dry_run,
            use_whisper=use_whisper,
            immediate=args.immediate,
            skip_render=args.skip_render,
        )
        print(json.dumps(res, indent=2, default=str))
        return 0 if res.get("ok") else 1

    if args.watch:
        print(f"Watching {paths.INBOX_DIR} for incoming cooking projects (Ctrl+C to stop)...")
        watch_inbox(
            poll_sec=args.poll_sec,
            settle_sec=args.settle_sec,
            dry_run=args.dry_run,
            use_whisper=use_whisper,
            immediate=args.immediate,
        )
        return 0

    parser.print_help()
    return 0


if __name__ == "__main__":
    sys.exit(main())
