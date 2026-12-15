"""State bus for the studio floor: state/office_state.json.

Every agent reports through set_agent_status() before starting, at major
milestones, and on completion/error. Writes are atomic and cross-process
locked; each write bumps a monotonically increasing `seq` so consumers
(Telegram live board, FastAPI WebSocket -> 3D office) can cheaply detect change.

Consumers:
  * In-process:    subscribe(callback)            -> callback(event, state)
  * Cross-process: watch_state(callback) / awatch_state()  (poll seq, default 0.5s)

CLI (handy for demos / debugging the office UI):
  python -m agents.state_manager init
  python -m agents.state_manager show
  python -m agents.state_manager set devon WORKING "Rendering final_reel.mp4" 65
"""
from __future__ import annotations

import argparse
import asyncio
import json
import sys
import threading
import time
import traceback
from contextlib import contextmanager
from typing import Any, AsyncIterator, Callable, Iterator, Optional

from core import paths, settings
from core.jsonstore import locked_json, now_iso, read_json
from core.schemas import AgentStatus

ROSTER: dict[str, dict[str, str]] = {
    "elena":  {"name": "Elena",  "title": "Head of Research & Strategy", "department": "Research",
               "zone": "Research Library", "idle_summary": "Waiting for 09:00 daily scan"},
    "marcus": {"name": "Marcus", "title": "Creative Director",           "department": "Director",
               "zone": "Screening Room",   "idle_summary": "Waiting for new footage in inbox/"},
    "devon":  {"name": "Devon",  "title": "Senior Video Editor",         "department": "Editor",
               "zone": "Editing Bay",      "idle_summary": "Waiting for an approved EDL"},
    "chloe":  {"name": "Chloe",  "title": "Art Director",                "department": "Art",
               "zone": "Design Studio",    "idle_summary": "Waiting for a rendered reel"},
    "maya":   {"name": "Maya",   "title": "Social Media & Ops Manager",  "department": "Social Ops",
               "zone": "Growth & Ops Desk", "idle_summary": "Next post window ready"},
}
AGENT_IDS = tuple(ROSTER)

MAX_ACTIVITY_PER_AGENT = 30
MAX_EVENTS = 100

Listener = Callable[[dict, dict], None]
_listeners: list[Listener] = []
_listeners_lock = threading.Lock()


# ------------------------------------------------------------------ document
def _blank_agent(agent_id: str) -> dict:
    r = ROSTER[agent_id]
    summary = r["idle_summary"]
    if agent_id == "elena":
        sync_t = str(settings.get("studio.daily_sync_time", "09:00") or "09:00")
        summary = f"Waiting for {sync_t} daily scan"
    return {
        "id": agent_id,
        "name": r["name"],
        "title": r["title"],
        "department": r["department"],
        "zone": r["zone"],
        "status": AgentStatus.IDLE.value,
        "task_summary": summary,
        "progress_pct": None,
        "current_project": None,
        "output_files": [],
        "last_error": None,
        "updated_at": now_iso(),
        "activity": [],
    }


def _blank_state() -> dict:
    sync_t = str(settings.get("studio.daily_sync_time", "09:00") or "09:00")
    return {
        "version": 1,
        "seq": 0,
        "updated_at": now_iso(),
        "low_power_mode": False,
        "studio": {"active_series_day": 1, "current_project": None, "next_daily_scan": sync_t},
        "agents": {aid: _blank_agent(aid) for aid in AGENT_IDS},
        "events": [],
    }


def _repair(doc: dict) -> dict:
    """Make sure a possibly hand-edited/old document has every required key."""
    base = _blank_state()
    if not isinstance(doc, dict) or not doc:
        return base
    for k, v in base.items():
        doc.setdefault(k, v)
    for aid in AGENT_IDS:
        agent = doc["agents"].setdefault(aid, _blank_agent(aid))
        for k, v in _blank_agent(aid).items():
            agent.setdefault(k, v)
    return doc


def _recompute_derived(doc: dict) -> None:
    # Performance guardrail: the 3D office drops to low-power while Devon encodes.
    doc["low_power_mode"] = doc["agents"]["devon"]["status"] == AgentStatus.WORKING.value


# ------------------------------------------------------------------ public API
def init_state(force: bool = False) -> dict:
    paths.ensure_dirs()
    with locked_json(paths.OFFICE_STATE_FILE, {}) as doc:
        if force or not doc:
            seq = doc.get("seq", 0) if isinstance(doc, dict) else 0
            doc.clear()
            doc.update(_blank_state())
            doc["seq"] = seq + 1
        else:
            _repair(doc)
        _recompute_derived(doc)
        return json.loads(json.dumps(doc))


def clear_stale_working() -> dict:
    """Reset any agents stuck in WORKING (e.g. after a hard crash) back to IDLE."""
    paths.ensure_dirs()
    ts = now_iso()
    with locked_json(paths.OFFICE_STATE_FILE, {}) as doc:
        if not doc:
            doc.update(_blank_state())
        _repair(doc)
        changed = False
        for aid, ag in doc["agents"].items():
            if ag.get("status") == AgentStatus.WORKING.value:
                ag["status"] = AgentStatus.IDLE.value
                ag["task_summary"] = _blank_agent(aid)["task_summary"]
                ag["progress_pct"] = None
                ag["updated_at"] = ts
                changed = True
        if changed:
            doc["seq"] = int(doc.get("seq", 0)) + 1
            doc["updated_at"] = ts
        _recompute_derived(doc)
        return json.loads(json.dumps(doc))


def get_state() -> dict:
    doc = read_json(paths.OFFICE_STATE_FILE, None)
    return _repair(doc) if doc else init_state()


def set_agent_status(
    agent_id: str,
    status: AgentStatus | str,
    task_summary: str,
    progress_pct: Optional[float] = None,
    *,
    project: Optional[str] = None,
    output_files: Optional[list[str]] = None,
    error: Optional[str] = None,
) -> dict:
    """Atomically update one agent and return the new full state."""
    agent_id = agent_id.lower()
    if agent_id not in ROSTER:
        raise ValueError(f"Unknown agent '{agent_id}'. Valid: {', '.join(AGENT_IDS)}")
    status = AgentStatus(status.upper() if isinstance(status, str) else status)

    if status is AgentStatus.DONE:
        progress_pct = 100
    elif status is AgentStatus.IDLE:
        progress_pct = None
    elif progress_pct is not None:
        progress_pct = round(max(0.0, min(100.0, float(progress_pct))), 1)

    ts = now_iso()
    with locked_json(paths.OFFICE_STATE_FILE, {}) as doc:
        _repair(doc)
        agent = doc["agents"][agent_id]
        if status is AgentStatus.WORKING and progress_pct is None:
            # keep the last known progress while still working, otherwise start at 0
            progress_pct = agent.get("progress_pct") if agent.get("status") == "WORKING" else 0
        agent["status"] = status.value
        agent["task_summary"] = task_summary
        agent["progress_pct"] = progress_pct
        if project is not None:
            agent["current_project"] = project
            doc["studio"]["current_project"] = project
        if output_files is not None:
            agent["output_files"] = list(output_files)
        agent["last_error"] = error if status is AgentStatus.ERROR else None
        agent["updated_at"] = ts

        entry = {"ts": ts, "status": status.value, "summary": task_summary, "progress_pct": progress_pct}
        agent["activity"] = (agent["activity"] + [entry])[-MAX_ACTIVITY_PER_AGENT:]

        doc["seq"] = int(doc.get("seq", 0)) + 1
        doc["updated_at"] = ts
        event = {"seq": doc["seq"], "agent_id": agent_id, **entry}
        if error:
            event["error"] = error
        doc["events"] = (doc["events"] + [event])[-MAX_EVENTS:]
        _recompute_derived(doc)
        snapshot = json.loads(json.dumps(doc))

    _emit(event, snapshot)
    return snapshot


def set_studio_meta(**fields: Any) -> dict:
    """Update studio-level fields (active_series_day, current_project, next_daily_scan, ...)."""
    with locked_json(paths.OFFICE_STATE_FILE, {}) as doc:
        _repair(doc)
        doc["studio"].update(fields)
        doc["seq"] = int(doc.get("seq", 0)) + 1
        doc["updated_at"] = now_iso()
        snapshot = json.loads(json.dumps(doc))
    _emit({"seq": snapshot["seq"], "agent_id": None, "studio": fields, "ts": snapshot["updated_at"]}, snapshot)
    return snapshot


@contextmanager
def agent_task(agent_id: str, summary: str, *, project: Optional[str] = None,
               done_summary: Optional[str] = None) -> Iterator[Callable[..., dict]]:
    """WORKING on enter, DONE on success, ERROR (and re-raise) on exception.

        with agent_task("devon", "Rendering final_reel.mp4", project=p) as progress:
            progress(40, "Burning captions")
    """
    set_agent_status(agent_id, AgentStatus.WORKING, summary, 0, project=project)

    def progress(pct: float, milestone: Optional[str] = None, **kw: Any) -> dict:
        return set_agent_status(agent_id, AgentStatus.WORKING, milestone or summary, pct, **kw)

    try:
        yield progress
    except Exception as e:
        set_agent_status(agent_id, AgentStatus.ERROR, f"{summary} failed: {e}",
                         error="".join(traceback.format_exception_only(type(e), e)).strip())
        raise
    else:
        set_agent_status(agent_id, AgentStatus.DONE, done_summary or f"{summary} — done")


# ------------------------------------------------------------------ change feed
def subscribe(listener: Listener) -> Callable[[], None]:
    with _listeners_lock:
        _listeners.append(listener)

    def unsubscribe() -> None:
        with _listeners_lock:
            if listener in _listeners:
                _listeners.remove(listener)
    return unsubscribe


def _emit(event: dict, state: dict) -> None:
    with _listeners_lock:
        targets = list(_listeners)
    for fn in targets:
        try:
            fn(event, state)
        except Exception:  # a broken listener must never break an agent
            traceback.print_exc()


def watch_state(callback: Callable[[dict], None], poll_interval: float = 0.5,
                stop: Optional[threading.Event] = None) -> None:
    """Blocking cross-process watcher: calls callback(state) whenever seq changes."""
    last_seq = -1
    stop = stop or threading.Event()
    while not stop.is_set():
        try:
            doc = read_json(paths.OFFICE_STATE_FILE, None)
            if doc and doc.get("seq", 0) != last_seq:
                last_seq = doc.get("seq", 0)
                callback(_repair(doc))
        except (ValueError, PermissionError):
            pass
        stop.wait(poll_interval)


async def awatch_state(poll_interval: float = 0.5) -> AsyncIterator[dict]:
    """Async cross-process watcher for FastAPI / python-telegram-bot."""
    last_seq = -1
    while True:
        try:
            doc = await asyncio.to_thread(read_json, paths.OFFICE_STATE_FILE, None)
            if doc and doc.get("seq", 0) != last_seq:
                last_seq = doc.get("seq", 0)
                yield _repair(doc)
        except (ValueError, PermissionError):
            pass
        await asyncio.sleep(poll_interval)


# ------------------------------------------------------------------ CLI
def _cli(argv: list[str]) -> int:
    ap = argparse.ArgumentParser(prog="python -m agents.state_manager")
    sub = ap.add_subparsers(dest="cmd", required=True)
    p_init = sub.add_parser("init", help="create/repair office_state.json")
    p_init.add_argument("--force", action="store_true", help="reset every agent to IDLE")
    sub.add_parser("show", help="print a compact floor summary")
    p_set = sub.add_parser("set", help="set one agent's status")
    p_set.add_argument("agent", choices=AGENT_IDS)
    p_set.add_argument("status", choices=[s.value for s in AgentStatus])
    p_set.add_argument("summary")
    p_set.add_argument("progress", nargs="?", type=float)
    p_watch = sub.add_parser("watch", help="print every state change (Ctrl+C to stop)")
    p_watch.add_argument("--interval", type=float, default=0.5)
    a = ap.parse_args(argv)

    if a.cmd == "init":
        s = init_state(force=a.force)
        print(f"office_state.json ready (seq={s['seq']}) -> {paths.OFFICE_STATE_FILE}")
    elif a.cmd == "show":
        s = get_state()
        for ag in s["agents"].values():
            pct = f" ({ag['progress_pct']:.0f}%)" if ag["progress_pct"] is not None else ""
            print(f"{ag['name']:<7} {ag['status']:<8}{pct:<7} {ag['task_summary']}")
        print(f"seq={s['seq']} low_power_mode={s['low_power_mode']} updated={s['updated_at']}")
    elif a.cmd == "set":
        s = set_agent_status(a.agent, a.status, a.summary, a.progress)
        print(f"{a.agent} -> {a.status} (seq={s['seq']})")
    elif a.cmd == "watch":
        try:
            watch_state(lambda s: print(f"[seq {s['seq']}] " + " | ".join(
                f"{x['name']}:{x['status']}" for x in s["agents"].values())), a.interval)
        except KeyboardInterrupt:
            pass
    return 0


if __name__ == "__main__":
    sys.exit(_cli(sys.argv[1:]))
