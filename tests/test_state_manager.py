import json
import multiprocessing as mp

import pytest

from agents import state_manager as sm
from core import paths


def test_init_creates_all_five_agents_idle(fresh_state):
    s = fresh_state
    assert set(s["agents"]) == {"elena", "marcus", "devon", "chloe", "maya"}
    assert all(a["status"] == "IDLE" for a in s["agents"].values())
    assert paths.OFFICE_STATE_FILE.exists()
    json.loads(paths.OFFICE_STATE_FILE.read_text(encoding="utf-8"))  # valid JSON on disk


def test_set_status_bumps_seq_and_logs_activity(fresh_state):
    seq0 = fresh_state["seq"]
    s = sm.set_agent_status("elena", "WORKING", "Scanning watchlist", 10)
    s = sm.set_agent_status("elena", "WORKING", "Extracting hooks", 55.56)
    assert s["seq"] == seq0 + 2
    e = s["agents"]["elena"]
    assert e["status"] == "WORKING" and e["progress_pct"] == 55.6
    assert [a["summary"] for a in e["activity"]] == ["Scanning watchlist", "Extracting hooks"]
    assert s["events"][-1]["agent_id"] == "elena"


def test_progress_rules(fresh_state):
    assert sm.set_agent_status("chloe", "WORKING", "x", 150)["agents"]["chloe"]["progress_pct"] == 100
    assert sm.set_agent_status("chloe", "WORKING", "y")["agents"]["chloe"]["progress_pct"] == 100  # keeps last
    assert sm.set_agent_status("chloe", "DONE", "z", 10)["agents"]["chloe"]["progress_pct"] == 100
    assert sm.set_agent_status("chloe", "IDLE", "w", 50)["agents"]["chloe"]["progress_pct"] is None
    assert sm.set_agent_status("chloe", "WORKING", "new job")["agents"]["chloe"]["progress_pct"] == 0


def test_low_power_mode_follows_devon(fresh_state):
    assert sm.set_agent_status("devon", "WORKING", "Rendering", 5)["low_power_mode"] is True
    assert sm.set_agent_status("marcus", "WORKING", "EDL", 5)["low_power_mode"] is True
    assert sm.set_agent_status("devon", "DONE", "Rendered")["low_power_mode"] is False


def test_invalid_inputs(fresh_state):
    with pytest.raises(ValueError):
        sm.set_agent_status("bob", "IDLE", "x")
    with pytest.raises(ValueError):
        sm.set_agent_status("elena", "SLEEPING", "x")


def test_agent_task_success_and_error(fresh_state):
    with sm.agent_task("maya", "Pre-flight QA", project="p1") as progress:
        assert sm.get_state()["agents"]["maya"]["status"] == "WORKING"
        progress(50, "Checking resolution")
    s = sm.get_state()
    assert s["agents"]["maya"]["status"] == "DONE"
    assert s["studio"]["current_project"] == "p1"

    with pytest.raises(RuntimeError):
        with sm.agent_task("maya", "Upload"):
            raise RuntimeError("R2 timeout")
    m = sm.get_state()["agents"]["maya"]
    assert m["status"] == "ERROR" and "R2 timeout" in m["last_error"]


def test_activity_and_events_are_capped(fresh_state):
    for i in range(sm.MAX_EVENTS + 20):
        sm.set_agent_status("marcus", "WORKING", f"step {i}", i % 100)
    s = sm.get_state()
    assert len(s["agents"]["marcus"]["activity"]) == sm.MAX_ACTIVITY_PER_AGENT
    assert len(s["events"]) == sm.MAX_EVENTS


def test_subscribe_receives_events(fresh_state):
    got = []
    unsub = sm.subscribe(lambda ev, st: got.append((ev["agent_id"], st["seq"])))
    sm.set_agent_status("devon", "WORKING", "a", 1)
    unsub()
    sm.set_agent_status("devon", "WORKING", "b", 2)
    assert len(got) == 1 and got[0][0] == "devon"


def test_repairs_hand_damaged_file(fresh_state):
    paths.OFFICE_STATE_FILE.write_text(json.dumps({"seq": 7, "agents": {}}), encoding="utf-8")
    s = sm.set_agent_status("elena", "IDLE", "ok")
    assert s["seq"] == 8 and set(s["agents"]) == set(sm.AGENT_IDS)


def _hammer(agent_id: str, n: int) -> None:
    from agents import state_manager
    for i in range(n):
        state_manager.set_agent_status(agent_id, "WORKING", f"{agent_id} {i}", i)


def test_concurrent_writers_from_multiple_processes(fresh_state):
    """5 processes x 20 writes must yield exactly 100 seq increments (no lost updates)."""
    seq0 = fresh_state["seq"]
    ctx = mp.get_context("spawn")
    procs = [ctx.Process(target=_hammer, args=(aid, 20)) for aid in sm.AGENT_IDS]
    for p in procs:
        p.start()
    for p in procs:
        p.join(60)
        assert p.exitcode == 0
    s = sm.get_state()
    assert s["seq"] == seq0 + 100
    assert all(a["task_summary"].endswith(" 19") for a in s["agents"].values())
