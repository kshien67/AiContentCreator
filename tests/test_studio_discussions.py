from fastapi.testclient import TestClient

import api_server
from core import intake, paths
from core.jsonstore import read_json

client = TestClient(api_server.app)


def test_get_skills_returns_all_five_agents(fresh_state):
    r = client.get("/api/skills")
    assert r.status_code == 200
    body = r.json()
    assert set(body["agents"]) == {"elena", "marcus", "devon", "chloe", "maya"}
    assert all(len(a["skills"]) >= 2 for a in body["agents"].values())


def test_huddle_persists_idea_playbook_and_skills(fresh_state, fresh_intake):
    before_skills = client.get("/api/skills").json()
    elena_xp_before = before_skills["agents"]["elena"]["xp"]

    r = client.post(
        "/api/huddle",
        json={
            "topic": "RM8 spicy miso butter udon",
            "participants": ["elena", "marcus", "devon"],
            "location": "boardroom",
        },
    )
    assert r.status_code == 200
    data = r.json()
    huddle = data["huddle"]
    assert huddle["location"] == "boardroom"
    assert len(huddle["turns"]) >= 3
    assert huddle["idea_created"] is not None
    assert huddle["idea_created"]["added_via"] == "agent_huddle"
    assert huddle["idea_created"]["category"] == "budget"
    assert len(huddle["skills_gained"]) >= 1

    # Verify persistence in config/my_ideas.json
    ideas = intake.list_ideas(status=None)
    assert any("spicy miso butter udon" in i["concept"].lower() for i in ideas)

    # Verify persistence in memory/creative_playbook.json
    pb = read_json(paths.PLAYBOOK_FILE)
    assert any("spicy miso butter udon" in note.lower() for note in pb["notes"])

    # Verify XP and skills increased in memory/agent_skills.json
    after_skills = data["skills"]
    assert after_skills["agents"]["elena"]["xp"] > elena_xp_before
    assert len(after_skills["recent_discussions"]) >= 1


def test_huddle_never_pulls_working_agents(fresh_state, fresh_intake):
    from agents import state_manager
    from core.schemas import AgentStatus

    state_manager.set_agent_status("marcus", AgentStatus.WORKING, "Cutting 0.5s hook", 45)
    state_manager.set_agent_status("devon", AgentStatus.WORKING, "Encoding reel", 65)

    r = client.post("/api/huddle", json={})
    assert r.status_code == 200
    huddle = r.json()["huddle"]
    assert "marcus" not in huddle["participants"]
    assert "devon" not in huddle["participants"]
    assert all(t["speaker"] in huddle["participants"] for t in huddle["turns"])

    # Calling with ONLY busy agents explicitly requested cannot start a huddle if <2 idle
    state_manager.set_agent_status("elena", AgentStatus.WORKING, "Scanning watchlist", 20)
    state_manager.set_agent_status("chloe", AgentStatus.WORKING, "Picking cover", 50)
    r_busy = client.post("/api/huddle", json={})
    assert r_busy.status_code == 400
