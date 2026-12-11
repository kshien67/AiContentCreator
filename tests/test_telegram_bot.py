"""Phase 2 tests for Two-Way Telegram Bot & Single Live Status Board (comms/telegram_bot.py)."""
from __future__ import annotations

import asyncio
from types import SimpleNamespace

from agents import state_manager
from comms import telegram_bot
from core import paths, settings


class _FakeMessage:
    def __init__(self, message_id: int = 101):
        self.message_id = message_id
        self.replies: list[str] = []

    async def reply_text(self, text: str) -> None:
        self.replies.append(text)


class _FakeBot:
    def __init__(self):
        self.sent_messages: list[dict] = []
        self.edited_messages: list[dict] = []
        self.sent_photos: list[dict] = []
        self._next_id = 500

    async def send_message(self, chat_id: int, text: str):
        self._next_id += 1
        self.sent_messages.append({"chat_id": chat_id, "text": text, "message_id": self._next_id})
        return SimpleNamespace(message_id=self._next_id)

    async def edit_message_text(self, chat_id: int, message_id: int, text: str):
        self.edited_messages.append({"chat_id": chat_id, "message_id": message_id, "text": text})
        return SimpleNamespace(message_id=message_id)

    async def send_photo(self, chat_id: int, photo, caption: str = ""):
        self.sent_photos.append({"chat_id": chat_id, "caption": caption})
        return SimpleNamespace(message_id=999)


def _make_update(chat_id: int):
    msg = _FakeMessage()
    upd = SimpleNamespace(
        effective_chat=SimpleNamespace(id=chat_id),
        effective_message=msg,
    )
    return upd, msg


def test_unauthorized_chat_is_blocked(monkeypatch, fresh_intake, fresh_state):
    monkeypatch.setenv("SIMMER__TELEGRAM__CHAT_ID", "123456789")
    settings.reload_settings()
    try:
        handlers = telegram_bot.StudioTelegramHandlers(dry_run_scans=True)
        upd, msg = _make_update(chat_id=999999999)
        ctx = SimpleNamespace(args=["RM8", "pasta"], bot=_FakeBot())

        asyncio.run(handlers.cmd_idea(upd, ctx))
        assert any("Unauthorized" in r for r in msg.replies)
        assert len(open(paths.IDEAS_FILE, encoding="utf-8").read()) < 60  # untouched empty list
    finally:
        monkeypatch.delenv("SIMMER__TELEGRAM__CHAT_ID", raising=False)
        settings.reload_settings()


def test_telegram_commands_end_to_end(monkeypatch, fresh_intake, fresh_state):
    monkeypatch.setenv("SIMMER__TELEGRAM__CHAT_ID", "777001")
    settings.reload_settings()
    try:
        bot = _FakeBot()
        board = telegram_bot.StatusBoardSync(bot=bot, chat_id=777001, debounce_sec=0.0)
        handlers = telegram_bot.StudioTelegramHandlers(board_sync=board, dry_run_scans=True)

        # 1. /status posts a fresh Live Status Board and saves status_message_id
        upd, _ = _make_update(777001)
        asyncio.run(handlers.cmd_status(upd, SimpleNamespace(args=[], bot=bot)))
        assert len(bot.sent_messages) == 1
        assert "LIVE FLOOR STATUS" in bot.sent_messages[0]["text"]
        tg_state = telegram_bot.get_telegram_state()
        assert tg_state["status_message_id"] == bot.sent_messages[0]["message_id"]

        # 2. Agent state change triggers in-place editMessageText (not a new message!)
        st = state_manager.set_agent_status("devon", "WORKING", "Rendering final_reel.mp4", 65)
        edited = asyncio.run(board.sync_state(st))
        assert edited is True
        assert len(bot.edited_messages) == 1
        assert "WORKING (65%)" in bot.edited_messages[0]["text"]
        assert "Low-Power" in bot.edited_messages[0]["text"]

        # 3. /creator adds reference creator & /creators lists it
        upd, msg = _make_update(777001)
        asyncio.run(
            handlers.cmd_creator(
                upd,
                SimpleNamespace(args=["https://www.instagram.com/wokmagic/", "fast", "sizzle"], bot=bot),
            )
        )
        assert "CR-001" in msg.replies[-1]

        upd, msg = _make_update(777001)
        asyncio.run(handlers.cmd_creators(upd, SimpleNamespace(args=[], bot=bot)))
        assert "CR-001" in msg.replies[-1] and "wokmagic" in msg.replies[-1]

        # 4. /idea logs idea + immediately generates Elena blueprint; /ideas shows [blueprint ready]
        upd, msg = _make_update(777001)
        asyncio.run(
            handlers.cmd_idea(
                upd,
                SimpleNamespace(args=["RM8", "creamy", "mushroom", "pasta", "for", "weeknights"], bot=bot),
            )
        )
        assert "IDEA-001" in msg.replies[-1]
        assert "Hook Blueprint" in msg.replies[-1]

        upd, msg = _make_update(777001)
        asyncio.run(handlers.cmd_ideas(upd, SimpleNamespace(args=[], bot=bot)))
        assert "[blueprint ready]" in msg.replies[-1]

        # 5. /series updates day & goal and syncs office_state.json
        upd, msg = _make_update(777001)
        asyncio.run(handlers.cmd_series(upd, SimpleNamespace(args=["5", "healthy", "lunches"], bot=bot)))
        assert "Day 5" in msg.replies[-1]
        assert state_manager.get_state()["studio"]["active_series_day"] == 5

        # 6. /scan triggers Elena dry-run scan
        upd, msg = _make_update(777001)
        asyncio.run(handlers.cmd_scan(upd, SimpleNamespace(args=[], bot=bot)))
        assert any("Scan complete" in r for r in msg.replies)
    finally:
        monkeypatch.delenv("SIMMER__TELEGRAM__CHAT_ID", raising=False)
        settings.reload_settings()


def test_outbound_push_reports_and_alerts(monkeypatch, tmp_path):
    monkeypatch.setenv("SIMMER__TELEGRAM__CHAT_ID", "777001")
    settings.reload_settings()
    try:
        bot = _FakeBot()
        cover = tmp_path / "cover.jpg"
        cover.write_bytes(b"\xff\xd8\xff\xd9")

        ok = asyncio.run(
            telegram_bot.send_work_completion_report(
                cover_path=cover,
                title="Day 1 Honey Garlic Chicken",
                hook_used="10-minute honey garlic chicken for RM9",
                source="Your Idea (IDEA-001)",
                duration_sec=32.5,
                estimated_cost="RM9",
                qa_status="PASSED",
                instagram_url="https://www.instagram.com/reel/ABC123/",
                bot=bot,
            )
        )
        assert ok is True
        assert len(bot.sent_photos) == 1
        assert "PASSED" in bot.sent_photos[0]["caption"]
        assert "RM9" in bot.sent_photos[0]["caption"]

        ok_daily = asyncio.run(
            telegram_bot.send_daily_learning_report(
                metrics_24h={"views": 4200, "reach": 3900, "saved": 310, "shares": 95, "avg_watch_time": 24.1},
                metrics_7d={"views": 18400, "reach": 16100, "saved": 1240, "shares": 410},
                top_reel={"title": "RM8 Mushroom Pasta", "composite_score": 0.412},
                scan_result={
                    "creators": {"creators_checked": 2, "templates_added": ["tpl_cr_001"]},
                    "blueprints": {"blueprints_created": 2},
                    "retrospective": {
                        "promoted": [{"template_id": "budget_sizzle_v2", "old": 1.10, "new": 1.25}],
                        "demoted": [],
                        "retired": [],
                        "playbook_updates": ["Optimal Reel length tuned to 31.0s"],
                    },
                },
                bot=bot,
            )
        )
        assert ok_daily is True
        assert "Promoted budget_sizzle_v2" in bot.sent_messages[-1]["text"]

        ok_alert = asyncio.run(telegram_bot.send_alert("Pre-Flight QA failed: silent audio", bot=bot))
        assert ok_alert is True
        assert "STUDIO ALERT" in bot.sent_messages[-1]["text"]
    finally:
        monkeypatch.delenv("SIMMER__TELEGRAM__CHAT_ID", raising=False)
        settings.reload_settings()
