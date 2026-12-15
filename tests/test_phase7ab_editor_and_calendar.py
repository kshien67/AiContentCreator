"""Phase 7A & 7B tests: In-Browser EDL & Caption Editor + Visual Content Calendar."""
from __future__ import annotations

import subprocess
from pathlib import Path

from fastapi.testclient import TestClient
from PIL import Image

import api_server
from core import intake, media, paths
from core.jsonstore import read_json, write_json
from core.schemas import CaptionBrief, EdlCut, EdlDocument, ThumbnailCandidate

client = TestClient(api_server.app)


def _seed_project(project: str = "phase7ab_dish") -> None:
    inbox_dir = paths.project_inbox(project)
    ws_dir = paths.project_workspace(project)
    out_dir = paths.project_output(project)
    inbox_dir.mkdir(parents=True, exist_ok=True)

    ffmpeg = media.get_ffmpeg_exe()
    assert ffmpeg
    subprocess.run(
        [
            ffmpeg,
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-f",
            "lavfi",
            "-t",
            "5.0",
            "-i",
            "testsrc2=size=640x1138:rate=30",
            "-f",
            "lavfi",
            "-t",
            "5.0",
            "-i",
            "anoisesrc=color=pink:amplitude=0.14",
            "-c:v",
            "libx264",
            "-preset",
            "ultrafast",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            "-b:a",
            "128k",
            "-shortest",
            str(inbox_dir / "01.mp4"),
        ],
        check=True,
    )

    edl = EdlDocument(
        version=1,
        project=project,
        template_used="seed_budget_breakdown",
        idea_id_used=None,
        source_type="hybrid",
        hook_type="price_reveal",
        hook_text="RM8 Honey Garlic Chicken in 12 Min",
        cover_headline="RM8 HONEY CHICKEN",
        target_duration_sec=4.2,
        avg_cut_sec=2.1,
        cuts=[
            EdlCut(
                cut_index=0,
                clip="01.mp4",
                start_sec=0.0,
                end_sec=2.1,
                framing="closeup_handheld",
                motion_hint="cut_on_action",
                role="payoff_hook",
                overlay_text="RM8 Honey Garlic Chicken",
            ),
            EdlCut(
                cut_index=1,
                clip="01.mp4",
                start_sec=2.1,
                end_sec=4.2,
                framing="side_tripod",
                motion_hint="micro_zoom",
                role="cook_action",
                overlay_text="Simmer until glossy",
            ),
        ],
        thumbnail_candidates=[
            ThumbnailCandidate(clip="01.mp4", timestamp_sec=0.8, reel_timestamp_sec=0.8, reason="Glaze"),
            ThumbnailCandidate(clip="01.mp4", timestamp_sec=2.8, reel_timestamp_sec=2.8, reason="Sear"),
        ],
        caption_brief=CaptionBrief(
            dish_title="Honey Garlic Chicken",
            estimated_cost="RM8",
            cook_time_min=12,
            key_ingredients=["chicken", "honey", "garlic"],
            save_trigger_cta="Save for tonight!",
            series_day=1,
        ),
    )
    write_json(ws_dir / "edl.json", edl.model_dump())
    (out_dir / "caption.txt").write_text("Initial caption\n#budgetmeals", encoding="utf-8")
    Image.new("RGB", (1080, 1920), (190, 110, 50)).save(str(out_dir / "cover.jpg"), format="JPEG")


# ------------------------------------------------------------------ Phase 7A: EDL & Caption Editor
def test_phase7a_caption_edl_edit_and_dry_rerender(fresh_state):
    proj = "phase7a_editor_dish"
    _seed_project(proj)

    # 1. Fetch EDL + inbox clips
    r_get = client.get(f"/api/outputs/{proj}/edl")
    assert r_get.status_code == 200
    body = r_get.json()
    assert body["project"] == proj
    assert body["available_clips"] == ["01.mp4"]
    assert len(body["edl"]["cuts"]) == 2

    # 2. Save Caption + validation caps
    new_cap = "Updated RM8 Honey Garlic Chicken recipe!\n#budgetmeals #homecooking"
    r_cap = client.put(f"/api/outputs/{proj}/caption", json={"caption": new_cap})
    assert r_cap.status_code == 200
    assert r_cap.json()["caption"] == new_cap
    assert (paths.project_output(proj) / "caption.txt").read_text(encoding="utf-8").strip() == new_cap

    assert client.put(f"/api/outputs/{proj}/caption", json={"caption": "   "}).status_code == 400
    assert client.put(f"/api/outputs/{proj}/caption", json={"caption": "x" * 2201}).status_code == 422

    # 3. Reorder cuts & edit hook/overlay text via PUT /edl
    cuts = body["edl"]["cuts"]
    reordered = [
        {**cuts[1], "overlay_text": "Crispy sear first"},
        {**cuts[0], "overlay_text": "Then glaze RM8 style"},
    ]
    r_edl = client.put(
        f"/api/outputs/{proj}/edl",
        json={
            "hook_text": "RM8 Pan-Seared Chicken Hack",
            "cover_headline": "RM8 PAN CHICKEN HACK",
            "cuts": reordered,
        },
    )
    assert r_edl.status_code == 200
    updated_edl = r_edl.json()["edl"]
    assert updated_edl["hook_text"] == "RM8 Pan-Seared Chicken Hack"
    assert updated_edl["cuts"][0]["cut_index"] == 0
    assert updated_edl["cuts"][0]["overlay_text"] == "Crispy sear first"
    assert updated_edl["cuts"][1]["cut_index"] == 1

    # Invalid clip traversal rejected safely (400)
    assert (
        client.put(
            f"/api/outputs/{proj}/edl",
            json={"cuts": [{**cuts[0], "clip": "../secret.mp4"}]},
        ).status_code
        == 400
    )

    # 4. Dry-run re-render refreshes karaoke captions.ass + A/B covers
    r_ren = client.post(
        f"/api/outputs/{proj}/rerender",
        json={"dry_run": True, "use_whisper": False, "audio_mode": "tts_bgm", "caption_style": "karaoke"},
    )
    assert r_ren.status_code == 200
    ren_data = r_ren.json()
    assert ren_data["ok"] is True
    assert ren_data["editor"]["caption_style"] == "karaoke"
    assert ren_data["editor"]["audio_mode"] == "tts_bgm"
    assert ren_data["thumbnailer"]["ok"] is True
    ass_txt = (paths.project_workspace(proj) / "captions.ass").read_text(encoding="utf-8")
    assert "Crispy" in ass_txt
    assert (paths.project_output(proj) / "cover_b.jpg").is_file()


# ------------------------------------------------------------------ Phase 7B: Visual Content Calendar
def test_phase7b_content_calendar_schedule_reschedule_and_unschedule(fresh_state, fresh_intake):
    proj = "phase7b_calendar_dish"
    _seed_project(proj)
    idea = intake.add_idea("RM7 Garlic Butter Prawns in 8 Min", notes="Quick wok sizzle", added_via="local")

    r_view0 = client.get("/api/calendar?days=14")
    assert r_view0.status_code == 200
    cal0 = r_view0.json()
    assert len(cal0["days"]) == 14
    target_date_1 = cal0["days"][2]["date"]
    target_date_2 = cal0["days"][5]["date"]
    assert any(o["item_id"] == proj for o in cal0["unscheduled_outputs"])
    assert any(i["item_id"] == idea["id"] for i in cal0["unscheduled_ideas"])

    # Schedule output Reel onto day slot -> syncs content_calendar.json AND staged_publish.json
    r_sched = client.post(
        "/api/calendar/schedule",
        json={
            "item_type": "output",
            "item_id": proj,
            "date": target_date_1,
            "time": "19:15",
            "series_day": 4,
            "notes": "Evening dinner rush",
        },
    )
    assert r_sched.status_code == 200
    assert r_sched.json()["slot"]["date"] == target_date_1
    staged = read_json(paths.project_output(proj) / "staged_publish.json", {})
    assert staged["status"] == "scheduled"
    assert staged["scheduled_date"] == target_date_1
    assert staged["scheduled_time"] == "19:15"
    assert staged["series_day"] == 4

    # Reschedule same Reel to another date -> moves cleanly without duplicating
    r_resched = client.post(
        "/api/calendar/schedule",
        json={
            "item_type": "output",
            "item_id": proj,
            "date": target_date_2,
            "time": "20:00",
        },
    )
    assert r_resched.status_code == 200
    cal_after = r_resched.json()["calendar"]
    d1_items = next(d["items"] for d in cal_after["days"] if d["date"] == target_date_1)
    d2_items = next(d["items"] for d in cal_after["days"] if d["date"] == target_date_2)
    assert not any(x["item_id"] == proj for x in d1_items)
    assert any(x["item_id"] == proj and x["time"] == "20:00" for x in d2_items)

    # Schedule cooking idea -> syncs my_ideas.json
    r_idea = client.post(
        "/api/calendar/schedule",
        json={"item_type": "idea", "item_id": idea["id"], "date": target_date_1, "time": "18:30"},
    )
    assert r_idea.status_code == 200
    ideas_doc = read_json(paths.IDEAS_FILE, {})
    matched = next(i for i in ideas_doc["ideas"] if i["id"] == idea["id"])
    assert matched["scheduled_date"] == target_date_1

    # Unschedule output -> removes slot & returns staged_publish to awaiting_approval
    r_del = client.delete(f"/api/calendar/schedule/output/{proj}")
    assert r_del.status_code == 200
    assert r_del.json()["removed"] is True
    staged_after = read_json(paths.project_output(proj) / "staged_publish.json", {})
    assert staged_after["status"] == "awaiting_approval"
    assert "scheduled_date" not in staged_after

    # Clean up idea slot & reject invalid inputs
    assert client.delete(f"/api/calendar/schedule/idea/{idea['id']}").status_code == 200
    assert (
        client.post(
            "/api/calendar/schedule",
            json={"item_type": "output", "item_id": proj, "date": "2026-99-99", "time": "18:30"},
        ).status_code
        == 400
    )
    assert (
        client.post(
            "/api/calendar/schedule",
            json={"item_type": "output", "item_id": "..\\bad", "date": target_date_1, "time": "18:30"},
        ).status_code
        == 400
    )
