from fastapi.testclient import TestClient

import api_server


client = TestClient(api_server.app)


def test_health_and_state(fresh_state):
    r = client.get("/api/health")
    assert r.status_code == 200 and r.json()["ok"] is True

    s = client.get("/api/state")
    assert s.status_code == 200
    body = s.json()
    assert set(body["agents"]) == {"elena", "marcus", "devon", "chloe", "maya"}
    assert body["low_power_mode"] is False


def test_agent_status_and_low_power_mode(fresh_state):
    r = client.post(
        "/api/agents/devon/status",
        json={"status": "WORKING", "task_summary": "Rendering final_reel.mp4", "progress_pct": 65},
    )
    assert r.status_code == 200
    body = r.json()
    assert body["low_power_mode"] is True
    assert body["agents"]["devon"]["progress_pct"] == 65.0

    bad = client.post("/api/agents/unknown/status", json={"status": "IDLE", "task_summary": "x"})
    assert bad.status_code == 400


def test_demo_scenarios(fresh_state):
    r = client.post("/api/demo/rendering")
    assert r.status_code == 200 and r.json()["low_power_mode"] is True

    r = client.post("/api/demo/alert")
    assert r.status_code == 200 and r.json()["agents"]["maya"]["status"] == "ERROR"

    r = client.post("/api/demo/idle")
    assert r.status_code == 200 and all(a["status"] == "IDLE" for a in r.json()["agents"].values())


def test_intake_endpoints(fresh_intake):
    r1 = client.post(
        "/api/creators",
        json={"handle_or_url": "https://www.instagram.com/cookfast/", "focus_note": "crispy hooks"},
    )
    assert r1.status_code == 200
    assert r1.json()["created"] is True
    cid = r1.json()["creator"]["id"]
    assert r1.json()["creator"]["added_via"] == "office"

    r2 = client.patch(f"/api/creators/{cid}", json={"status": "paused"})
    assert r2.status_code == 200 and r2.json()["creator"]["status"] == "paused"

    listing = client.get("/api/creators")
    assert listing.status_code == 200 and len(listing.json()["creators"]) == 1

    idea = client.post("/api/ideas", json={"concept": "RM8 creamy mushroom pasta for lazy weeknights"})
    assert idea.status_code == 200
    assert idea.json()["idea"]["category"] == "budget"
    assert idea.json()["idea"]["added_via"] == "office"

    ideas = client.get("/api/ideas")
    assert ideas.status_code == 200 and len(ideas.json()["ideas"]) == 1


def test_websocket_streams_initial_and_live_updates(fresh_state):
    with client.websocket_connect("/ws/state") as ws:
        initial = ws.receive_json()
        assert "agents" in initial and initial["low_power_mode"] is False

        client.post(
            "/api/agents/devon/status",
            json={"status": "WORKING", "task_summary": "Encoding H.264", "progress_pct": 40},
        )
        updated = ws.receive_json()
        assert updated["seq"] > initial["seq"]
        assert updated["low_power_mode"] is True
        assert updated["agents"]["devon"]["progress_pct"] == 40.0
