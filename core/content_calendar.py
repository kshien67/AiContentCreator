"""Phase 7B backend: Visual Content Calendar & Series Planner (core/content_calendar.py).

Coordinates scheduled Reels and cooking ideas across `config/content_calendar.json`,
`output/<project>/staged_publish.json`, `config/my_ideas.json`, and `config/series_state.json`.
"""
from __future__ import annotations

import re
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any, Optional
from zoneinfo import ZoneInfo

from core import intake, paths, settings, studio_review
from core.jsonstore import locked_json, now_iso, read_json

_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
_TIME_RE = re.compile(r"^([01]\d|2[0-3]):([0-5]\d)$")


def _today_in_studio_tz() -> datetime:
    tz_name = str(settings.get("studio.timezone", "Asia/Kuala_Lumpur") or "Asia/Kuala_Lumpur")
    try:
        tz = ZoneInfo(tz_name)
    except Exception:
        tz = ZoneInfo("Asia/Kuala_Lumpur")
    return datetime.now(tz)


def _validate_date(date_str: str) -> str:
    txt = str(date_str or "").strip()
    if not _DATE_RE.match(txt):
        raise ValueError(f"Date must use YYYY-MM-DD format: {date_str!r}")
    try:
        datetime.strptime(txt, "%Y-%m-%d")
    except ValueError as exc:
        raise ValueError(f"Invalid calendar date {date_str!r}; expected valid YYYY-MM-DD") from exc
    return txt


def _validate_time(time_str: Optional[str]) -> str:
    default_t = str(settings.get("studio.publish_window.time", "18:30") or "18:30").strip()
    raw = str(time_str if time_str is not None else default_t).strip()
    if not _TIME_RE.match(raw):
        raise ValueError(f"Time must use 24-hour HH:MM format: {time_str!r}")
    return raw


def _load_calendar_doc() -> dict[str, Any]:
    doc = read_json(paths.CALENDAR_FILE, {"version": 1, "updated_at": None, "slots": []})
    if not isinstance(doc, dict):
        return {"version": 1, "updated_at": None, "slots": []}
    slots = doc.get("slots")
    return {
        "version": int(doc.get("version") or 1),
        "updated_at": doc.get("updated_at"),
        "slots": list(slots) if isinstance(slots, list) else [],
    }


def get_calendar_view(start_date: Optional[str] = None, days: int = 14) -> dict[str, Any]:
    """Return a multi-day calendar view merging manual slots, staged posts, published Reels & ideas."""
    paths.ensure_dirs()
    clamped_days = max(7, min(28, int(days)))
    today_dt = _today_in_studio_tz()
    today_iso = today_dt.strftime("%Y-%m-%d")

    if start_date:
        start_iso = _validate_date(start_date)
        start_dt = datetime.strptime(start_iso, "%Y-%m-%d")
    else:
        start_dt = datetime.strptime(today_iso, "%Y-%m-%d")
        start_iso = today_iso

    default_time = _validate_time(None)
    cal_doc = _load_calendar_doc()
    series_doc = read_json(
        paths.SERIES_FILE,
        {"version": 1, "series_id": "default", "current_day": 1, "goal": "", "episodes": []},
    ) or {}
    outputs = studio_review.list_output_projects()
    ideas = intake.list_ideas(status=None)

    output_map = {o["project"]: o for o in outputs}
    idea_map = {i["id"]: i for i in ideas}

    # Index explicit slots from content_calendar.json
    slot_map: dict[tuple[str, str], dict[str, Any]] = {}
    for raw in cal_doc["slots"]:
        if not isinstance(raw, dict):
            continue
        it = str(raw.get("item_type") or "")
        iid = str(raw.get("item_id") or "")
        if it not in {"output", "idea"} or not iid:
            continue
        meta_title = (
            output_map[iid]["dish_title"]
            if it == "output" and iid in output_map
            else (idea_map[iid]["concept"] if it == "idea" and iid in idea_map else str(raw.get("title") or iid))
        )
        status = (
            output_map[iid]["status"]
            if it == "output" and iid in output_map
            else (idea_map[iid]["status"] if it == "idea" and iid in idea_map else "scheduled")
        )
        slot_map[(it, iid)] = {
            "item_type": it,
            "item_id": iid,
            "title": meta_title,
            "date": str(raw.get("date") or ""),
            "time": str(raw.get("time") or default_time),
            "series_day": raw.get("series_day"),
            "status": status,
            "notes": str(raw.get("notes") or ""),
            "estimated_cost": output_map[iid].get("estimated_cost", "") if it == "output" and iid in output_map else "",
            "cover_url": output_map[iid].get("cover_url") if it == "output" and iid in output_map else None,
            "category": idea_map[iid].get("category", "") if it == "idea" and iid in idea_map else "",
            "source": "calendar",
        }

    # Merge outputs carrying staged scheduled_date or published date if not overridden in calendar.json
    for o in outputs:
        key = ("output", o["project"])
        if key in slot_map:
            continue
        staged = o.get("staged") or {}
        receipt = o.get("receipt") or {}
        win = staged.get("window") or {}
        sched_date = str(staged.get("scheduled_date") or "").strip()
        sched_time = str(staged.get("scheduled_time") or win.get("window_time") or default_time).strip()
        if not sched_date and isinstance(win, dict):
            sched_for = str(win.get("scheduled_for") or "").strip()
            if sched_for:
                parts = sched_for.split()
                if parts and _DATE_RE.match(parts[0]):
                    sched_date = parts[0]
                    if len(parts) > 1 and _TIME_RE.match(parts[1]) and not staged.get("scheduled_time"):
                        sched_time = parts[1]
        if o["status"] == "published" and receipt.get("created_at"):
            pub_date = str(receipt["created_at"])[:10]
            slot_map[key] = {
                "item_type": "output",
                "item_id": o["project"],
                "title": o["dish_title"],
                "date": pub_date,
                "time": str(receipt["created_at"])[11:16] if len(str(receipt["created_at"])) >= 16 else default_time,
                "series_day": None,
                "status": "published",
                "notes": "Published on Instagram",
                "estimated_cost": o.get("estimated_cost") or "",
                "cover_url": o.get("cover_url"),
                "category": "",
                "source": "published",
            }
        elif sched_date and _DATE_RE.match(sched_date):
            slot_map[key] = {
                "item_type": "output",
                "item_id": o["project"],
                "title": o["dish_title"],
                "date": sched_date,
                "time": sched_time or default_time,
                "series_day": staged.get("series_day"),
                "status": o["status"],
                "notes": "",
                "estimated_cost": o.get("estimated_cost") or "",
                "cover_url": o.get("cover_url"),
                "category": "",
                "source": "staged",
            }

    # Group slots by date across requested window
    days_list: list[dict[str, Any]] = []
    by_date: dict[str, list[dict[str, Any]]] = {}
    for s in slot_map.values():
        if s.get("date"):
            by_date.setdefault(s["date"], []).append(s)
    for items in by_date.values():
        items.sort(key=lambda x: (str(x.get("time") or ""), str(x.get("item_id") or "")))

    for offset in range(clamped_days):
        cur = start_dt + timedelta(days=offset)
        iso = cur.strftime("%Y-%m-%d")
        days_list.append(
            {
                "date": iso,
                "weekday": cur.strftime("%a"),
                "day_num": cur.day,
                "month_short": cur.strftime("%b"),
                "is_today": iso == today_iso,
                "items": by_date.get(iso, []),
            }
        )

    scheduled_outputs = {iid for it, iid in slot_map if it == "output"}
    scheduled_ideas = {iid for it, iid in slot_map if it == "idea"}

    unscheduled_outputs = [
        {
            "item_type": "output",
            "item_id": o["project"],
            "title": o["dish_title"],
            "status": o["status"],
            "estimated_cost": o.get("estimated_cost") or "",
            "duration_sec": o.get("duration_sec"),
            "cover_url": o.get("cover_url"),
        }
        for o in outputs
        if o["project"] not in scheduled_outputs and o["status"] != "published"
    ]
    unscheduled_ideas = [
        {
            "item_type": "idea",
            "item_id": i["id"],
            "title": i["concept"],
            "category": i.get("category") or "quick_meal",
            "status": i.get("status") or "queued",
        }
        for i in ideas
        if i["id"] not in scheduled_ideas and i.get("status") != "published"
    ]

    return {
        "start_date": start_iso,
        "today": today_iso,
        "days_count": clamped_days,
        "default_publish_time": default_time,
        "series": series_doc,
        "days": days_list,
        "unscheduled_outputs": unscheduled_outputs,
        "unscheduled_ideas": unscheduled_ideas,
        "slots": sorted(slot_map.values(), key=lambda x: (str(x.get("date") or ""), str(x.get("time") or ""))),
    }


def schedule_item(
    *,
    item_type: str,
    item_id: str,
    date: str,
    time_str: Optional[str] = None,
    series_day: Optional[int] = None,
    notes: str = "",
) -> dict[str, Any]:
    """Assign an output Reel or cooking idea to a calendar date/time, syncing staged_publish/ideas."""
    paths.ensure_dirs()
    it = str(item_type or "").strip().lower()
    if it not in {"output", "idea"}:
        raise ValueError(f"Invalid calendar item_type {item_type!r}; expected 'output' or 'idea'")

    norm_date = _validate_date(date)
    norm_time = _validate_time(time_str)
    clean_notes = str(notes or "").strip()[:300]
    day_num = int(series_day) if series_day is not None else None
    if day_num is not None and day_num < 1:
        raise ValueError("series_day must be >= 1")

    title = ""
    if it == "output":
        iid = paths.sanitize_project_name(item_id)
        out_dir = (paths.OUTPUT_DIR / iid).resolve()
        ws_dir = (paths.WORKSPACE_DIR / iid).resolve()
        if not out_dir.is_relative_to(paths.OUTPUT_DIR.resolve()) or not ws_dir.is_relative_to(paths.WORKSPACE_DIR.resolve()):
            raise ValueError(f"Invalid output project {item_id!r}")
        if not out_dir.is_dir() and not ws_dir.is_dir():
            raise FileNotFoundError(f"Output project '{iid}' not found")
        outputs = {o["project"]: o for o in studio_review.list_output_projects()}
        title = outputs[iid]["dish_title"] if iid in outputs else iid.replace("_", " ").title()
    else:
        iid = str(item_id or "").strip()
        if not iid:
            raise ValueError("Idea ID cannot be empty")
        ideas_doc = read_json(paths.IDEAS_FILE, {"version": 1, "ideas": []}) or {"version": 1, "ideas": []}
        match = next((i for i in ideas_doc.get("ideas", []) if i.get("id") == iid), None)
        if match is None:
            raise FileNotFoundError(f"Cooking idea '{iid}' not found")
        title = str(match.get("concept") or iid)

    slot = {
        "item_type": it,
        "item_id": iid,
        "title": title,
        "date": norm_date,
        "time": norm_time,
        "series_day": day_num,
        "notes": clean_notes,
        "updated_at": now_iso(),
    }

    with locked_json(paths.CALENDAR_FILE, {"version": 1, "updated_at": None, "slots": []}) as cal_doc:
        raw_slots = cal_doc.get("slots") if isinstance(cal_doc.get("slots"), list) else []
        remaining = [
            s
            for s in raw_slots
            if not (isinstance(s, dict) and s.get("item_type") == it and s.get("item_id") == iid)
        ]
        remaining.append(slot)
        cal_doc["version"] = int(cal_doc.get("version") or 1)
        cal_doc["slots"] = remaining
        cal_doc["updated_at"] = now_iso()

    # Sync output/<proj>/staged_publish.json or config/my_ideas.json under lock
    if it == "output":
        out_dir = paths.OUTPUT_DIR / iid
        if out_dir.is_dir():
            staged_path = out_dir / "staged_publish.json"
            with locked_json(staged_path, {}) as staged:
                if not isinstance(staged, dict):
                    staged.clear()
                win = dict(staged.get("window") or {})
                win.update({"action": "defer", "window_time": norm_time, "scheduled_date": norm_date})
                staged["status"] = "scheduled"
                staged["project"] = iid
                staged["scheduled_date"] = norm_date
                staged["scheduled_time"] = norm_time
                if day_num is not None:
                    staged["series_day"] = day_num
                staged["window"] = win
                staged["updated_at"] = now_iso()
    else:
        with locked_json(paths.IDEAS_FILE, {"version": 1, "ideas": []}) as ideas_doc:
            changed = False
            for idea in ideas_doc.get("ideas", []):
                if idea.get("id") == iid:
                    idea["scheduled_date"] = norm_date
                    idea["scheduled_time"] = norm_time
                    if day_num is not None:
                        idea["series_day"] = day_num
                    changed = True
                    break
            if changed:
                ideas_doc["updated_at"] = now_iso()

    return {"ok": True, "slot": slot, "calendar": get_calendar_view(start_date=None)}


def unschedule_item(item_type: str, item_id: str) -> dict[str, Any]:
    """Remove an output or idea slot from the calendar and clear scheduled status on staged_publish."""
    paths.ensure_dirs()
    it = str(item_type or "").strip().lower()
    if it not in {"output", "idea"}:
        raise ValueError(f"Invalid calendar item_type {item_type!r}")
    iid = paths.sanitize_project_name(item_id) if it == "output" else str(item_id or "").strip()
    if not iid:
        raise ValueError("item_id cannot be empty")

    removed = False
    with locked_json(paths.CALENDAR_FILE, {"version": 1, "updated_at": None, "slots": []}) as cal_doc:
        raw_slots = cal_doc.get("slots") if isinstance(cal_doc.get("slots"), list) else []
        kept = [
            s
            for s in raw_slots
            if not (isinstance(s, dict) and s.get("item_type") == it and s.get("item_id") == iid)
        ]
        removed = len(kept) < len(raw_slots)
        if removed:
            cal_doc["version"] = int(cal_doc.get("version") or 1)
            cal_doc["slots"] = kept
            cal_doc["updated_at"] = now_iso()

    if it == "output":
        staged_path = paths.OUTPUT_DIR / iid / "staged_publish.json"
        if staged_path.is_file():
            with locked_json(staged_path, {}) as staged:
                if isinstance(staged, dict):
                    staged.pop("scheduled_date", None)
                    staged.pop("scheduled_time", None)
                    if isinstance(staged.get("window"), dict):
                        staged["window"].pop("scheduled_date", None)
                    if staged.get("status") == "scheduled":
                        staged["status"] = "awaiting_approval"
                    staged["updated_at"] = now_iso()
    else:
        with locked_json(paths.IDEAS_FILE, {"version": 1, "ideas": []}) as ideas_doc:
            changed = False
            for idea in ideas_doc.get("ideas", []):
                if idea.get("id") == iid:
                    idea.pop("scheduled_date", None)
                    idea.pop("scheduled_time", None)
                    changed = True
                    break
            if changed:
                ideas_doc["updated_at"] = now_iso()

    return {"ok": True, "removed": removed, "calendar": get_calendar_view(start_date=None)}
