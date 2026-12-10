import json
import re
from pathlib import Path

import yaml

from core import paths, settings
from core.jsonstore import read_json
from core.schemas import CreatorsDoc, HookLibraryDoc, IdeasDoc, SeriesState

REPO = Path(__file__).resolve().parents[1]


def test_seed_documents_validate():
    # validate the real repo files (the temp copy is mutated by other tests)
    CreatorsDoc.model_validate(read_json(REPO / "config" / "creators_watchlist.json"))
    IdeasDoc.model_validate(read_json(REPO / "config" / "my_ideas.json"))
    SeriesState.model_validate(read_json(REPO / "config" / "series_state.json"))
    lib = HookLibraryDoc.model_validate(read_json(REPO / "memory" / "hook_library.json"))
    assert {t.category for t in lib.templates} == {"quick_meal", "budget", "series_story"}
    assert lib.weight_rules["exploration_boost"] == 1.10
    for f in ("memory/creative_playbook.json", "memory/analytics_log.json", "state/telegram_state.json"):
        assert isinstance(read_json(REPO / f), dict)


def test_settings_example_matches_defaults_and_user_choices():
    example = yaml.safe_load((REPO / "config" / "settings.yaml.example").read_text(encoding="utf-8"))
    assert set(example) == set(settings.DEFAULTS)
    s = example["studio"]
    assert (s["currency"], s["language"], s["timezone"], s["audio_mode"]) == ("RM", "en", "Asia/Kuala_Lumpur", "asmr_bgm")
    assert s["publish_window"] == {"mode": "scheduled", "time": "18:30"}
    assert example["storage"]["provider"] == "r2"


def test_env_override(monkeypatch):
    monkeypatch.setenv("SIMMER__TELEGRAM__CHAT_ID", "424242")
    try:
        assert settings.reload_settings()["telegram"]["chat_id"] == "424242"
        assert settings.require("telegram.chat_id") == "424242"
    finally:
        monkeypatch.delenv("SIMMER__TELEGRAM__CHAT_ID")
        settings.reload_settings()


def test_sidecar_is_headless_schedule_at_0900_kl():
    sc = json.loads((REPO / ".antigravity" / "sidecar.json").read_text(encoding="utf-8"))
    assert sc["builtin"] == "schedule" and "command" not in sc
    cron, exe, script, *flags = sc["args"]
    assert re.fullmatch(r"CRON_TZ=Asia/Kuala_Lumpur 0 9 \* \* \*", cron)
    assert exe.endswith(r".venv\Scripts\python.exe") and script.endswith("orchestrator.py")
    assert "--daily-sync" in flags
    assert sc.get("restart_policy", "always") == "always"
