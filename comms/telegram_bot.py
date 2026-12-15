"""Two-Way Telegram Bot & Single Live-Updating Status Board (Option A).

Outbound:
  - Single persistent Live Floor Status Board stored in `state/telegram_state.json`,
    updated in place via `editMessageText` (debounced to `telegram.status_debounce_sec`,
    default 3s) whenever `state/office_state.json` changes.
  - Separate push messages for:
      * Work Completion Report (`cover.jpg` photo + dish/hook/source/QA/IG URL caption)
      * Daily Social Media & Learning Report (24h/7d metrics + Playbook weight updates)
      * Immediate QA / Error Alerts

Inbound (locked to `telegram.chat_id`):
  /status                 — Repost fresh Live Status Board & save new status_message_id
  /creator <url> [note]   — Add/reactivate reference creator in config/creators_watchlist.json
  /idea <concept text>    — Queue original idea in config/my_ideas.json + generate Elena blueprint
  /creators               — List active reference creators
  /ideas                  — List queued ideas with blueprint status
  /series [day] [goal]    — View or update config/series_state.json
  /scan                   — Manually trigger Elena's research + blueprint + learning sync

CLI:
  python -m comms.telegram_bot --preview-board
  python -m comms.telegram_bot
"""
from __future__ import annotations

import argparse
import asyncio
import logging
import sys
import time
from datetime import datetime
from pathlib import Path
from typing import Any, Optional

from agents import researcher, state_manager
from core import intake, paths, settings
from core.jsonstore import locked_json, now_iso, read_json

log = logging.getLogger("simmer.telegram")

STATUS_ICONS: dict[str, str] = {
    "IDLE": "🟢",
    "WORKING": "🔵",
    "DONE": "✅",
    "ERROR": "🔴",
}

AGENT_LABELS: list[tuple[str, str]] = [
    ("elena", "Elena (Research)"),
    ("marcus", "Marcus (Director)"),
    ("devon", "Devon (Editor)"),
    ("chloe", "Chloe (Art)"),
    ("maya", "Maya (Social Ops)"),
]


# ------------------------------------------------------------------ Formatters
def _short_time(iso_ts: Optional[str]) -> str:
    if not iso_ts:
        return datetime.now().strftime("%H:%M:%S")
    try:
        return datetime.fromisoformat(iso_ts).strftime("%H:%M:%S")
    except ValueError:
        return str(iso_ts)[-8:]


def format_status_board(
    office_state: Optional[dict[str, Any]] = None,
    series_state: Optional[dict[str, Any]] = None,
) -> str:
    """Render the single clean Live Floor Status Board (Section 7)."""
    st = office_state or state_manager.get_state()
    ser = series_state or read_json(paths.SERIES_FILE, {"current_day": 1}) or {"current_day": 1}
    agents = st.get("agents", {})
    studio_name = str(settings.get("studio.name", "Simmer & Cut Studio")).upper()

    lines = [
        f"🏢 {studio_name} — LIVE FLOOR STATUS",
        "──────────────────────────────",
    ]
    for aid, label in AGENT_LABELS:
        ag = agents.get(aid, {})
        status = str(ag.get("status") or "IDLE").upper()
        icon = STATUS_ICONS.get(status, "🟢")
        if status == "WORKING" and ag.get("progress_pct") is not None:
            status_str = f"WORKING ({int(round(float(ag['progress_pct'])))}%)"
        else:
            status_str = status
        summary = str(ag.get("task_summary") or "Ready").strip()
        if len(summary) > 56:
            summary = summary[:53].rstrip() + "..."
        lines.append(f"{icon} {label:<18} │ {status_str} — {summary}")

    day_num = ser.get("current_day") or st.get("studio", {}).get("active_series_day") or 1
    low_power_tag = " | ⚡ Low-Power" if st.get("low_power_mode") else ""
    lines.append("──────────────────────────────")
    lines.append(f"Last sync: {_short_time(st.get('updated_at'))} | Active Series: Day {day_num}{low_power_tag}")
    return "\n".join(lines)


def format_work_completion_caption(
    *,
    title: str,
    hook_used: str,
    source: str,
    duration_sec: float,
    estimated_cost: str,
    qa_status: str = "PASSED",
    instagram_url: str = "",
) -> str:
    """Format the caption attached to `cover.jpg` on Work Completion Report push."""
    parts = [
        "🎬 REEL PUBLISHED — SIMMER & CUT STUDIO",
        "──────────────────────────────",
        f"🍽 Dish / Series: {title}",
        f"🪝 Hook Used: {hook_used}",
        f"🧭 Source: {source}",
        f"⏱ Duration: {duration_sec:.1f}s | 💰 Est. Cost: {estimated_cost}",
        f"✅ Pre-Flight QA: {qa_status}",
    ]
    if instagram_url:
        parts.append(f"🔗 Live Reel: {instagram_url}")
    return "\n".join(parts)


def _clamp_telegram_text(text: str, max_len: int = 4000) -> str:
    """Ensure outbound Telegram messages remain safely under the 4,096-char API limit."""
    s = str(text or "")
    if len(s) <= max_len:
        return s
    suffix = "\n... (truncated)"
    return s[: max(0, max_len - len(suffix))].rstrip() + suffix


def format_daily_learning_report(
    *,
    metrics_24h: Optional[dict[str, Any]] = None,
    metrics_7d: Optional[dict[str, Any]] = None,
    top_reel: Optional[dict[str, Any]] = None,
    scan_result: Optional[dict[str, Any]] = None,
) -> str:
    """Format the Daily Social Media & Learning Report pushed after daily sync."""
    m24 = metrics_24h or {}
    m7 = metrics_7d or {}
    scan = scan_result or {}
    retro = scan.get("retrospective") or {}
    creators = scan.get("creators") or {}
    blueprints = scan.get("blueprints") or {}

    lines = [
        "📊 DAILY SOCIAL MEDIA & LEARNING REPORT",
        "──────────────────────────────",
        f"24h IG: Views {int(m24.get('views') or 0):,} | Reach {int(m24.get('reach') or 0):,} | "
        f"Saves {int(m24.get('saved') or 0):,} | Shares {int(m24.get('shares') or 0):,} | "
        f"Avg Watch {float(m24.get('avg_watch_time') or 0):.1f}s",
        f"7d  IG: Views {int(m7.get('views') or 0):,} | Reach {int(m7.get('reach') or 0):,} | "
        f"Saves {int(m7.get('saved') or 0):,} | Shares {int(m7.get('shares') or 0):,}",
    ]

    if top_reel:
        lines.append(
            f"🏆 Top Reel: {top_reel.get('title') or top_reel.get('post_id')} "
            f"(Score: {float(top_reel.get('composite_score') or 0):.3f})"
        )

    updates: list[str] = []
    for p in retro.get("promoted", []):
        updates.append(f"Promoted {p['template_id']} ({p['old']:.2f} → {p['new']:.2f})")
    for d in retro.get("demoted", []):
        updates.append(f"Demoted {d['template_id']} ({d['old']:.2f} → {d['new']:.2f})")
    for r in retro.get("retired", []):
        updates.append(f"Retired {r['template_id']} (<0.40)")
    for note in retro.get("playbook_updates", []):
        updates.append(str(note))

    ingested_str = (
        f"Scanned {creators.get('creators_checked', 0)} creator(s) "
        f"({len(creators.get('templates_added', []))} new templates) & "
        f"blueprinted {blueprints.get('blueprints_created', 0)} idea(s)"
    )
    updates.append(ingested_str)

    lines.append("──────────────────────────────")
    lines.append("🧠 Playbook & Research Updates:")
    for u in updates:
        lines.append(f"• {u}")
    return "\n".join(lines)


# ------------------------------------------------------------------ Persistent Telegram State
def get_telegram_state() -> dict[str, Any]:
    return read_json(
        paths.TELEGRAM_STATE_FILE,
        {"chat_id": None, "status_message_id": None, "last_rendered_seq": 0, "last_edit_at": None},
    ) or {"chat_id": None, "status_message_id": None, "last_rendered_seq": 0, "last_edit_at": None}


def save_telegram_state(**updates: Any) -> dict[str, Any]:
    with locked_json(
        paths.TELEGRAM_STATE_FILE,
        {"chat_id": None, "status_message_id": None, "last_rendered_seq": 0, "last_edit_at": None},
    ) as doc:
        doc.update(updates)
        return dict(doc)


def configured_chat_id() -> Optional[int]:
    raw = str(settings.get("telegram.chat_id", "") or "").strip()
    if not raw:
        return None
    try:
        return int(raw)
    except ValueError:
        return None


def is_authorized_chat(chat_id: Optional[int]) -> bool:
    allowed = configured_chat_id()
    if allowed is None:
        return False
    return chat_id is not None and int(chat_id) == allowed


# ------------------------------------------------------------------ Live Status Board Manager
class StatusBoardSync:
    """Maintains a single live-updating Telegram message debounced to `debounce_sec`."""

    def __init__(self, bot: Any, chat_id: Optional[int] = None, debounce_sec: Optional[float] = None):
        self.bot = bot
        self.chat_id = chat_id if chat_id is not None else configured_chat_id()
        self.debounce_sec = float(
            debounce_sec if debounce_sec is not None else settings.get("telegram.status_debounce_sec", 3)
        )
        self._last_edit_mono: float = 0.0
        self._last_text: str = ""
        self._lock = asyncio.Lock()

    async def repost_fresh(self, office_state: Optional[dict[str, Any]] = None) -> Optional[int]:
        """Send a fresh Live Status Board at the bottom of chat and persist its message_id."""
        if not self.chat_id:
            return None
        async with self._lock:
            st = office_state or state_manager.get_state()
            text = format_status_board(st)
            msg = await self.bot.send_message(chat_id=self.chat_id, text=text)
            msg_id = getattr(msg, "message_id", None)
            self._last_text = text
            self._last_edit_mono = time.monotonic()
            save_telegram_state(
                chat_id=self.chat_id,
                status_message_id=msg_id,
                last_rendered_seq=int(st.get("seq", 0)),
                last_edit_at=now_iso(),
            )
            return msg_id

    async def sync_state(self, office_state: dict[str, Any], *, force: bool = False) -> bool:
        """Edit the persistent status board in place, respecting the 3-second debounce."""
        if not self.chat_id:
            return False
        async with self._lock:
            tg_state = get_telegram_state()
            msg_id = tg_state.get("status_message_id")
            text = format_status_board(office_state)
            if not force and text == self._last_text and msg_id is not None:
                return False

            elapsed = time.monotonic() - self._last_edit_mono
            if not force and self._last_edit_mono > 0 and elapsed < self.debounce_sec:
                await asyncio.sleep(self.debounce_sec - elapsed)

            if msg_id is None:
                msg = await self.bot.send_message(chat_id=self.chat_id, text=text)
                msg_id = getattr(msg, "message_id", None)
            else:
                try:
                    await self.bot.edit_message_text(
                        chat_id=self.chat_id,
                        message_id=msg_id,
                        text=text,
                    )
                except Exception as exc:
                    err = str(exc).lower()
                    if "message is not modified" in err:
                        self._last_text = text
                        return False
                    # If the previous board message was deleted, post a fresh one
                    msg = await self.bot.send_message(chat_id=self.chat_id, text=text)
                    msg_id = getattr(msg, "message_id", None)

            self._last_text = text
            self._last_edit_mono = time.monotonic()
            save_telegram_state(
                chat_id=self.chat_id,
                status_message_id=msg_id,
                last_rendered_seq=int(office_state.get("seq", 0)),
                last_edit_at=now_iso(),
            )
            return True


# ------------------------------------------------------------------ Outbound Push Helpers
def _create_standalone_bot():
    token = str(settings.get("telegram.bot_token", "") or "").strip()
    if not token:
        return None
    from telegram import Bot
    return Bot(token=token)


async def send_work_completion_report(
    *,
    cover_path: Path | str,
    title: str,
    hook_used: str,
    source: str,
    duration_sec: float,
    estimated_cost: str,
    qa_status: str = "PASSED",
    instagram_url: str = "",
    bot: Any = None,
    chat_id: Optional[int] = None,
) -> bool:
    cid = chat_id if chat_id is not None else configured_chat_id()
    client = bot or _create_standalone_bot()
    if not client or not cid:
        log.info("Telegram not configured; skipping Work Completion Report push.")
        return False

    caption = format_work_completion_caption(
        title=title,
        hook_used=hook_used,
        source=source,
        duration_sec=duration_sec,
        estimated_cost=estimated_cost,
        qa_status=qa_status,
        instagram_url=instagram_url,
    )
    cp = Path(cover_path)
    if cp.is_file():
        with cp.open("rb") as fh:
            await client.send_photo(chat_id=cid, photo=fh, caption=_clamp_telegram_text(caption, max_len=1024))
    else:
        await client.send_message(chat_id=cid, text=_clamp_telegram_text(caption))
    return True


async def send_daily_learning_report(
    *,
    metrics_24h: Optional[dict[str, Any]] = None,
    metrics_7d: Optional[dict[str, Any]] = None,
    top_reel: Optional[dict[str, Any]] = None,
    scan_result: Optional[dict[str, Any]] = None,
    bot: Any = None,
    chat_id: Optional[int] = None,
) -> bool:
    cid = chat_id if chat_id is not None else configured_chat_id()
    client = bot or _create_standalone_bot()
    if not client or not cid:
        log.info("Telegram not configured; skipping Daily Learning Report push.")
        return False

    text = format_daily_learning_report(
        metrics_24h=metrics_24h,
        metrics_7d=metrics_7d,
        top_reel=top_reel,
        scan_result=scan_result,
    )
    await client.send_message(chat_id=cid, text=_clamp_telegram_text(text))
    return True


async def send_alert(
    message: str,
    *,
    bot: Any = None,
    chat_id: Optional[int] = None,
) -> bool:
    cid = chat_id if chat_id is not None else configured_chat_id()
    client = bot or _create_standalone_bot()
    if not client or not cid:
        log.warning("Telegram alert (offline): %s", message)
        return False
    await client.send_message(chat_id=cid, text=_clamp_telegram_text(f"🚨 STUDIO ALERT\n{message}"))
    return True


# ------------------------------------------------------------------ Series Helper
def get_or_update_series(day_number: Optional[int] = None, goal: Optional[str] = None) -> dict[str, Any]:
    with locked_json(
        paths.SERIES_FILE,
        {
            "version": 1,
            "series_id": "get_my_girl",
            "title_template": "Day {day_num} cooking a meal to get my girl {goal}",
            "goal": "",
            "active": True,
            "current_day": 1,
            "currency": settings.get("studio.currency", "RM"),
            "budget_saved_total": 0.0,
            "episodes": [],
            "updated_at": None,
        },
    ) as doc:
        changed = False
        if day_number is not None:
            doc["current_day"] = max(1, int(day_number))
            changed = True
        if goal is not None:
            doc["goal"] = goal.strip()
            changed = True
        if changed:
            doc["updated_at"] = now_iso()
        snap = dict(doc)
    if day_number is not None:
        state_manager.set_studio_meta(active_series_day=snap["current_day"])
    return snap


# ------------------------------------------------------------------ Inbound Command Handlers
class StudioTelegramHandlers:
    """Clean, unit-testable handlers for all inbound Telegram phone commands."""

    def __init__(self, board_sync: Optional[StatusBoardSync] = None, dry_run_scans: bool = False):
        self.board_sync = board_sync
        self.dry_run_scans = dry_run_scans
        self._scan_lock = asyncio.Lock()

    async def _guard(self, update: Any) -> bool:
        chat = getattr(update, "effective_chat", None)
        cid = getattr(chat, "id", None)
        if not is_authorized_chat(cid):
            msg = getattr(update, "effective_message", None)
            if msg:
                await msg.reply_text(
                    "Unauthorized chat. Set your numeric telegram.chat_id in config/settings.yaml "
                    "(or env SIMMER__TELEGRAM__CHAT_ID)."
                )
            return False
        return True

    async def cmd_help(self, update: Any, context: Any) -> None:
        if not await self._guard(update):
            return
        await update.effective_message.reply_text(
            "🏢 Simmer & Cut Studio Commands:\n"
            "/status — Repost live floor status board\n"
            "/creator <url> [note] — Add reference creator\n"
            "/idea <concept> — Queue cooking idea + blueprint\n"
            "/creators — List active reference creators\n"
            "/ideas — List queued cooking ideas\n"
            "/series [day] [goal] — View or update active series\n"
            "/scan — Trigger Elena research & learning sync"
        )

    async def cmd_status(self, update: Any, context: Any) -> None:
        if not await self._guard(update):
            return
        board = self.board_sync or StatusBoardSync(context.bot, chat_id=update.effective_chat.id)
        await board.repost_fresh()

    async def cmd_creator(self, update: Any, context: Any) -> None:
        if not await self._guard(update):
            return
        args = list(getattr(context, "args", None) or [])
        if not args:
            await update.effective_message.reply_text("Usage: /creator <url_or_handle> [optional focus note]")
            return
        url_or_handle = args[0]
        note = " ".join(args[1:]).strip()
        try:
            entry, created = intake.add_creator(url_or_handle, note, added_via="telegram")
        except ValueError as exc:
            await update.effective_message.reply_text(f"Invalid creator: {exc}")
            return
        verb = "Added" if created else "Updated & reactivated"
        note_line = f"\nNote: {entry['focus_note']}" if entry.get("focus_note") else ""
        sync_time = str(settings.get("studio.daily_sync_time", "09:00") or "09:00")
        await update.effective_message.reply_text(
            f"✅ {verb} reference creator {entry['id']} ({entry['platform']})\n"
            f"Target: {entry['handle_or_url']}{note_line}\n"
            f"Run /scan now or wait for the {sync_time} daily sync."
        )

    async def cmd_idea(self, update: Any, context: Any) -> None:
        if not await self._guard(update):
            return
        args = list(getattr(context, "args", None) or [])
        concept = " ".join(args).strip()
        if not concept:
            await update.effective_message.reply_text(
                "Usage: /idea RM8 creamy mushroom pasta for lazy weeknights"
            )
            return
        try:
            entry = intake.add_idea(concept, added_via="telegram")
        except ValueError as exc:
            await update.effective_message.reply_text(f"Invalid idea: {exc}")
            return
        bp = None
        bp_err = ""
        try:
            bp = await asyncio.to_thread(
                researcher.blueprint_single_idea,
                entry["id"],
                dry_run=self.dry_run_scans,
            )
        except Exception as exc:
            safe_err = settings.redact_secret(str(exc))
            log.warning("Elena blueprint failed for %s: %s", entry["id"], safe_err)
            bp_err = f"\n⚠️ Blueprint deferred: {safe_err}"
        hook_preview = f"\n🪝 Hook Blueprint: {bp['hook_text']}" if bp else ""
        payoff = (
            f"\n🎥 0–2s Shot: {bp['opening_payoff_shot']['direction']}"
            if bp and bp.get("opening_payoff_shot")
            else ""
        )
        await update.effective_message.reply_text(
            _clamp_telegram_text(
                f"💡 Logged {entry['id']} ({entry['category']})\n"
                f"Concept: {entry['concept']}{hook_preview}{payoff}{bp_err}"
            )
        )

    async def cmd_creators(self, update: Any, context: Any) -> None:
        if not await self._guard(update):
            return
        active = intake.list_creators(status="active")
        paused = intake.list_creators(status="paused")
        if not active:
            await update.effective_message.reply_text(
                f"No active creators yet ({len(paused)} paused). Add one with /creator <url> [note]."
            )
            return
        lines = [f"📚 Active Reference Creators ({len(active)}):"]
        for c in active:
            analyzed_n = len(c.get("analyzed_video_ids") or [])
            note = f" — {c['focus_note']}" if c.get("focus_note") else ""
            lines.append(f"• {c['id']} [{c['platform']}] {c['handle_or_url']} ({analyzed_n} analyzed){note}")
        if paused:
            lines.append(f"({len(paused)} paused)")
        await update.effective_message.reply_text(_clamp_telegram_text("\n".join(lines)))

    async def cmd_ideas(self, update: Any, context: Any) -> None:
        if not await self._guard(update):
            return
        queued = intake.list_ideas(status="queued")
        if not queued:
            await update.effective_message.reply_text("No queued ideas yet. Add one with /idea <concept>.")
            return
        lines = [f"💡 Queued Cooking Ideas ({len(queued)}):"]
        for idea in queued[-15:]:
            bp_tag = " [blueprint ready]" if idea.get("blueprint") else " [needs /scan]"
            lines.append(f"• {idea['id']} ({idea['category']}): {idea['concept']}{bp_tag}")
        await update.effective_message.reply_text(_clamp_telegram_text("\n".join(lines)))

    async def cmd_series(self, update: Any, context: Any) -> None:
        if not await self._guard(update):
            return
        args = list(getattr(context, "args", None) or [])
        day_num: Optional[int] = None
        goal: Optional[str] = None
        if args:
            if args[0].isdigit():
                day_num = int(args[0])
                if len(args) > 1:
                    goal = " ".join(args[1:])
            else:
                goal = " ".join(args)

        ser = get_or_update_series(day_number=day_num, goal=goal)
        action = "Updated" if (day_num is not None or goal is not None) else "Active"
        tpl_raw = str(ser.get("title_template") or "Day {day_num} cooking a meal to get my girl {goal}")
        goal_text = str(ser.get("goal") or "").strip()
        preview = tpl_raw.replace("{day_num}", str(ser["current_day"])).replace(
            "{goal}", goal_text or "(your goal)"
        )
        await update.effective_message.reply_text(
            f"📺 {action} Series: Day {ser['current_day']}\n"
            f"Goal: {goal_text or '(not set yet)'}\n"
            f"Title preview: {preview}"
        )

    async def cmd_scan(self, update: Any, context: Any) -> None:
        if not await self._guard(update):
            return
        if self._scan_lock.locked():
            await update.effective_message.reply_text("Elena is already running a scan right now.")
            return
        async with self._scan_lock:
            await update.effective_message.reply_text("🔍 Elena started research, blueprint & learning scan...")
            try:
                res = await asyncio.to_thread(researcher.run_scan, dry_run=self.dry_run_scans)
            except Exception as exc:
                safe_err = settings.redact_secret(str(exc))
                await update.effective_message.reply_text(_clamp_telegram_text(f"🔴 Elena scan failed: {safe_err}"))
                return
            if self.board_sync:
                await self.board_sync.sync_state(state_manager.get_state(), force=True)
            await update.effective_message.reply_text(
                f"✅ {res['summary']} ({res['elapsed_sec']}s)"
            )


# ------------------------------------------------------------------ Live Bot Runner
async def _watch_office_state_loop(board_sync: StatusBoardSync, stop_event: asyncio.Event) -> None:
    async for state in state_manager.awatch_state(poll_interval=0.75):
        if stop_event.is_set():
            break
        try:
            await board_sync.sync_state(state)
        except Exception as exc:
            log.warning("Status board edit failed: %s", exc)


def build_application(*, dry_run_scans: bool = False):
    token = str(settings.get("telegram.bot_token", "") or "").strip()
    if not token:
        raise RuntimeError(
            "telegram.bot_token is blank. Fill it in config/settings.yaml or set SIMMER__TELEGRAM__BOT_TOKEN."
        )
    from telegram.ext import Application, CommandHandler

    app = Application.builder().token(token).build()
    board_sync = StatusBoardSync(app.bot)
    handlers = StudioTelegramHandlers(board_sync=board_sync, dry_run_scans=dry_run_scans)

    app.add_handler(CommandHandler(["start", "help"], handlers.cmd_help))
    app.add_handler(CommandHandler("status", handlers.cmd_status))
    app.add_handler(CommandHandler("creator", handlers.cmd_creator))
    app.add_handler(CommandHandler("idea", handlers.cmd_idea))
    app.add_handler(CommandHandler("creators", handlers.cmd_creators))
    app.add_handler(CommandHandler("ideas", handlers.cmd_ideas))
    app.add_handler(CommandHandler("series", handlers.cmd_series))
    app.add_handler(CommandHandler("scan", handlers.cmd_scan))

    stop_event = asyncio.Event()

    async def _post_init(application: Any) -> None:
        state_manager.init_state()
        application.bot_data["board_sync"] = board_sync
        application.bot_data["watcher_task"] = asyncio.create_task(
            _watch_office_state_loop(board_sync, stop_event)
        )

    async def _post_shutdown(application: Any) -> None:
        stop_event.set()
        task = application.bot_data.get("watcher_task")
        if task:
            task.cancel()

    app.post_init = _post_init
    app.post_shutdown = _post_shutdown
    return app


def _cli(argv: list[str]) -> int:
    ap = argparse.ArgumentParser(prog="python -m comms.telegram_bot")
    ap.add_argument("--preview-board", action="store_true", help="Print the Live Status Board locally without connecting")
    ap.add_argument("--dry-run-scans", action="store_true", help="Run /scan and /idea blueprints in offline dry-run mode")
    args = ap.parse_args(argv)

    if args.preview_board:
        print(format_status_board())
        return 0

    logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(name)s] %(levelname)s: %(message)s")
    app = build_application(dry_run_scans=args.dry_run_scans)
    log.info("Starting Simmer & Cut Studio Telegram bot (authorized chat_id=%s)...", configured_chat_id())
    app.run_polling(drop_pending_updates=True)
    return 0


if __name__ == "__main__":
    sys.exit(_cli(sys.argv[1:]))
