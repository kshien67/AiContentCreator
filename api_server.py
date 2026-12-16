"""FastAPI WebSocket & REST server bridging office_state.json + Studio Intake <-> office-ui/.

Run locally:
    .venv\\Scripts\\python.exe api_server.py
or:
    .venv\\Scripts\\uvicorn.exe api_server:app --host 127.0.0.1 --port 8765 --reload
"""
from __future__ import annotations

import asyncio
import logging
from pathlib import Path
from typing import Any, Literal, Optional

from fastapi import FastAPI, Header, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

import orchestrator
from agents import editor, publisher, researcher, state_manager, studio_discussions, thumbnailer
from core import content_calendar, distribution, intake, n8n_bridge, paths, settings, studio_review
from core.jsonstore import read_json

app = FastAPI(title="Simmer & Cut Studio — Virtual Office API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:4173",
        "http://127.0.0.1:4173",
        "http://localhost:8765",
        "http://127.0.0.1:8765",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ------------------------------------------------------------------ request models
class CreatorIn(BaseModel):
    handle_or_url: str = Field(..., min_length=1, max_length=512)
    focus_note: str = Field("", max_length=500)
    added_via: Literal["local", "telegram", "office"] = "office"


class CreatorStatusIn(BaseModel):
    status: Literal["active", "paused"]


class IdeaIn(BaseModel):
    concept: str = Field(..., min_length=1, max_length=500)
    notes: str = Field("", max_length=2000)
    category: Optional[Literal["quick_meal", "budget", "series_story"]] = None
    added_via: Literal["local", "telegram", "office", "agent_huddle"] = "office"


class HuddleIn(BaseModel):
    topic: Optional[str] = Field(None, max_length=300)
    participants: Optional[list[str]] = None
    location: Optional[Literal["coffee_atrium", "boardroom"]] = None


class ScanIn(BaseModel):
    dry_run: bool = False
    include_retrospective: bool = True


class PipelineRunIn(BaseModel):
    project: str = Field(..., min_length=1, max_length=120)
    dry_run: bool = True
    use_whisper: bool = False
    immediate: bool = False
    background: bool = False


class ApprovePublishIn(BaseModel):
    dry_run: bool = False
    immediate: bool = True


class DistributeIn(BaseModel):
    platforms: list[Literal["instagram", "youtube_shorts", "tiktok"]] = Field(..., min_length=1)
    dry_run: bool = True
    immediate: bool = False


class CoverVariantIn(BaseModel):
    variant: Literal["A", "B"]


class CaptionUpdateIn(BaseModel):
    caption: str = Field(..., min_length=1, max_length=2199)


class EdlCutPatchIn(BaseModel):
    clip: str = Field(..., min_length=1, max_length=200)
    start_sec: float = Field(..., ge=0.0)
    end_sec: float = Field(..., gt=0.0)
    framing: Literal["overhead", "side_tripod", "closeup_handheld"] = "closeup_handheld"
    motion_hint: Literal["micro_zoom", "static", "cut_on_action"] = "cut_on_action"
    role: Literal["payoff_hook", "prep", "cook_action", "plating", "outro"] = "cook_action"
    overlay_text: str = Field("", max_length=200)
    notes: str = Field("", max_length=300)


class EdlUpdateIn(BaseModel):
    hook_text: Optional[str] = Field(None, min_length=1, max_length=300)
    cover_headline: Optional[str] = Field(None, max_length=120)
    cuts: Optional[list[EdlCutPatchIn]] = None


class RerenderIn(BaseModel):
    dry_run: bool = False
    use_whisper: bool = False
    audio_mode: Optional[Literal["asmr_bgm", "voiceover_bgm", "tts_bgm"]] = None
    caption_style: Optional[Literal["karaoke", "classic"]] = None


class CalendarScheduleIn(BaseModel):
    item_type: Literal["output", "idea"]
    item_id: str = Field(..., min_length=1, max_length=120)
    date: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")
    time: Optional[str] = Field(None, pattern=r"^\d{2}:\d{2}$")
    series_day: Optional[int] = Field(None, ge=1, le=999)
    notes: str = Field("", max_length=300)


class DailySyncIn(BaseModel):
    dry_run: bool = True


class N8nTestWebhookIn(BaseModel):
    webhook_url: Optional[str] = Field(None, max_length=512)
    dry_run: bool = False


class N8nInboundIn(BaseModel):
    action: Literal["ping", "add_idea", "add_creator", "daily_sync", "run_pipeline", "distribute"]
    concept: Optional[str] = Field(None, max_length=500)
    notes: str = Field("", max_length=2000)
    category: Optional[Literal["quick_meal", "budget", "series_story"]] = None
    handle_or_url: Optional[str] = Field(None, max_length=512)
    focus_note: str = Field("", max_length=500)
    project: Optional[str] = Field(None, max_length=120)
    platforms: list[Literal["instagram", "youtube_shorts", "tiktok"]] = Field(default_factory=lambda: ["instagram"])
    dry_run: bool = False
    use_whisper: bool = False
    immediate: bool = False


class AgentStatusIn(BaseModel):
    status: Literal["IDLE", "WORKING", "DONE", "ERROR"]
    task_summary: str = Field(..., min_length=1, max_length=500)
    progress_pct: Optional[float] = Field(None, ge=0.0, le=100.0)
    project: Optional[str] = Field(None, max_length=120)
    output_files: Optional[list[str]] = None
    error: Optional[str] = Field(None, max_length=1000)


_scan_lock = asyncio.Lock()
_pipeline_lock = asyncio.Lock()
_bg_tasks: set[asyncio.Task] = set()
_log = logging.getLogger("simmer.api")


# ------------------------------------------------------------------ health & state
@app.get("/api/health")
def health() -> dict:
    return {"ok": True, "studio": settings.get("studio.name", "Simmer & Cut Studio")}


@app.get("/api/state")
def get_office_state() -> dict:
    return state_manager.get_state()


@app.post("/api/agents/{agent_id}/status")
def update_agent_status(agent_id: str, body: AgentStatusIn) -> dict:
    try:
        return state_manager.set_agent_status(
            agent_id,
            body.status,
            body.task_summary,
            body.progress_pct,
            project=body.project,
            output_files=body.output_files,
            error=body.error,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/demo/{scenario}")
def trigger_demo_scenario(scenario: Literal["idle", "production", "rendering", "celebrate", "alert"]) -> dict:
    """Quick studio floor presets so you can preview agent animations & Low-Power Mode."""
    if scenario == "idle":
        return state_manager.init_state(force=True)

    if scenario == "production":
        state_manager.set_agent_status(
            "elena", "DONE", "Extracted 4 hook templates from watchlist", 100,
            output_files=["memory/hook_library.json", "memory/creative_playbook.json"],
        )
        state_manager.set_agent_status(
            "marcus", "WORKING", "Cutting 0.5s sensory payoff hook", 72,
            project="2026-12-10_garlic_chicken",
            output_files=["workspace/2026-12-10_garlic_chicken/edl.json"],
        )
        state_manager.set_agent_status("devon", "IDLE", "Standing by for Marcus's EDL")
        state_manager.set_agent_status("chloe", "WORKING", "Ranking appetite-appeal cover frames", 44,
                                       project="2026-12-10_garlic_chicken")
        return state_manager.set_agent_status("maya", "IDLE", "18:30 publish slot locked in")

    if scenario == "rendering":
        state_manager.set_agent_status("elena", "IDLE", "Waiting for 09:00 daily scan")
        state_manager.set_agent_status(
            "marcus", "DONE", "Approved EDL: honey_garlic_chicken (31s)", 100,
            project="2026-12-10_garlic_chicken",
            output_files=["workspace/2026-12-10_garlic_chicken/edl.json"],
        )
        state_manager.set_agent_status(
            "devon", "WORKING", "Encoding 1080x1920 H.264 + .ass captions", 65,
            project="2026-12-10_garlic_chicken",
            output_files=["output/2026-12-10_garlic_chicken/final_reel.mp4"],
        )
        state_manager.set_agent_status("chloe", "IDLE", "Queued for cover frame selection")
        return state_manager.set_agent_status("maya", "IDLE", "Next post window ready (18:30)")

    if scenario == "celebrate":
        for aid, msg, files in [
            ("elena", "Daily learning sync complete (+0.15 weight)", ["memory/creative_playbook.json"]),
            ("marcus", "EDL approved: RM8 creamy mushroom pasta", ["workspace/mushroom_pasta/edl.json"]),
            ("devon", "Rendered final_reel.mp4 (33.4s, 18.2MB)", ["output/mushroom_pasta/final_reel.mp4"]),
            ("chloe", "Exported center-safe cover.jpg", ["output/mushroom_pasta/cover.jpg"]),
            ("maya", "Published Reel to Instagram — QA PASSED", ["output/mushroom_pasta/publish_receipt.json"]),
        ]:
            state_manager.set_agent_status(aid, "DONE", msg, 100, project="mushroom_pasta", output_files=files)
        return state_manager.get_state()

    # alert
    state_manager.set_agent_status("devon", "IDLE", "Standing by")
    return state_manager.set_agent_status(
        "maya",
        "ERROR",
        "QA Gate failed: silent audio track detected",
        project="2026-12-10_garlic_chicken",
        output_files=["output/2026-12-10_garlic_chicken/qa_error.log"],
        error="Pre-Flight QA aborted: final_reel.mp4 audio RMS below -60 dB threshold",
    )


# ------------------------------------------------------------------ Studio Intake API
@app.get("/api/creators")
def get_creators(status: Optional[str] = None) -> dict:
    return {"creators": intake.list_creators(status=status)}


@app.post("/api/creators")
def create_creator(body: CreatorIn) -> dict:
    try:
        entry, created = intake.add_creator(body.handle_or_url, body.focus_note, body.added_via)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"creator": entry, "created": created}


@app.patch("/api/creators/{creator_id}")
def patch_creator(creator_id: str, body: CreatorStatusIn) -> dict:
    updated = intake.set_creator_status(creator_id, body.status)
    if updated is None:
        raise HTTPException(status_code=404, detail=f"Creator '{creator_id}' not found")
    return {"creator": updated}


@app.get("/api/ideas")
def get_ideas(status: Optional[str] = None) -> dict:
    return {"ideas": intake.list_ideas(status=status)}


@app.post("/api/ideas")
def create_idea(body: IdeaIn) -> dict:
    try:
        entry = intake.add_idea(body.concept, body.notes, body.category, body.added_via)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"idea": entry}


# ------------------------------------------------------------------ Agent Discussions & Skills
@app.get("/api/skills")
def get_agent_skills() -> dict:
    return studio_discussions.get_skills_doc()


@app.post("/api/huddle")
def trigger_agent_huddle(body: Optional[HuddleIn] = None) -> dict:
    req = body or HuddleIn()
    normalized_participants: Optional[list[str]] = None
    if req.participants is not None:
        normalized_participants = [str(p).strip().lower() for p in req.participants]
        unknown = [p for p in normalized_participants if p not in state_manager.AGENT_IDS]
        if unknown:
            raise HTTPException(status_code=400, detail=f"Unknown huddle participants: {unknown}")
    try:
        record = studio_discussions.run_huddle(
            topic=req.topic,
            participants=normalized_participants,
            location=req.location,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {
        "huddle": record,
        "skills": studio_discussions.get_skills_doc(),
    }


@app.get("/api/hooks")
def get_hook_library() -> dict:
    return read_json(paths.HOOK_LIBRARY_FILE, {"version": 1, "templates": []}) or {
        "version": 1,
        "templates": [],
    }


@app.post("/api/scan")
async def trigger_elena_scan(body: Optional[ScanIn] = None) -> dict:
    req = body or ScanIn()
    if _scan_lock.locked():
        raise HTTPException(status_code=409, detail="Elena scan is already in progress.")
    async with _scan_lock:
        try:
            result = await asyncio.to_thread(
                researcher.run_scan,
                dry_run=req.dry_run,
                include_retrospective=req.include_retrospective,
            )
        except Exception as exc:
            raise HTTPException(status_code=500, detail=settings.redact_secret(str(exc))) from exc
    return {
        "scan": result,
        "state": state_manager.get_state(),
    }


@app.get("/api/pipeline/projects")
def get_pipeline_projects() -> dict:
    return {
        "projects": orchestrator.list_inbox_projects(),
        "running": _pipeline_lock.locked(),
    }


@app.post("/api/pipeline/run")
async def run_production_pipeline(body: PipelineRunIn) -> dict:
    try:
        safe_project = paths.sanitize_project_name(body.project)
        inbox_dir = paths.project_inbox(safe_project)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    if not inbox_dir.is_dir():
        raise HTTPException(status_code=404, detail=f"Project '{safe_project}' not found in inbox/")
    from core import media as media_mod

    if not media_mod.list_video_clips(inbox_dir):
        raise HTTPException(status_code=404, detail=f"No video clips found in inbox/{safe_project}/")

    if _pipeline_lock.locked():
        raise HTTPException(status_code=409, detail="A production pipeline run is already in progress.")

    if body.background:
        await _pipeline_lock.acquire()

        async def _bg_runner() -> None:
            try:
                await asyncio.to_thread(
                    orchestrator.run_project_pipeline,
                    safe_project,
                    dry_run=body.dry_run,
                    use_whisper=body.use_whisper,
                    immediate=body.immediate,
                )
            except Exception:
                _log.exception("Background pipeline failed for %s", safe_project)
            finally:
                if _pipeline_lock.locked():
                    _pipeline_lock.release()

        try:
            task = asyncio.create_task(_bg_runner())
        except Exception:
            if _pipeline_lock.locked():
                _pipeline_lock.release()
            raise
        _bg_tasks.add(task)
        task.add_done_callback(_bg_tasks.discard)
        return {
            "ok": True,
            "accepted": True,
            "project": safe_project,
            "dry_run": body.dry_run,
            "status": "started",
        }

    async with _pipeline_lock:
        try:
            result = await asyncio.to_thread(
                orchestrator.run_project_pipeline,
                safe_project,
                dry_run=body.dry_run,
                use_whisper=body.use_whisper,
                immediate=body.immediate,
            )
        except FileNotFoundError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        except Exception as exc:
            raise HTTPException(status_code=500, detail=settings.redact_secret(str(exc))) from exc
    return {
        "ok": bool(result.get("ok")),
        "pipeline": result,
        "state": state_manager.get_state(),
    }


# ------------------------------------------------------------------ Phase 6A: Review Hub, Analytics & Doctor
@app.get("/api/outputs")
def get_output_projects() -> dict:
    return {"outputs": studio_review.list_output_projects()}


@app.get("/api/outputs/{project}/media/{filename}")
def get_output_media(project: str, filename: str) -> FileResponse:
    try:
        fpath, mime = studio_review.resolve_output_media(project, filename)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    return FileResponse(path=str(fpath), media_type=mime)


@app.post("/api/outputs/{project}/approve")
async def approve_output_publish(project: str, body: Optional[ApprovePublishIn] = None) -> dict:
    req = body or ApprovePublishIn()
    try:
        safe_project = paths.sanitize_project_name(project)
        ws_dir = paths.WORKSPACE_DIR / safe_project
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    if not (ws_dir / "edl.json").is_file():
        raise HTTPException(status_code=404, detail=f"Missing workspace/{safe_project}/edl.json")

    if _pipeline_lock.locked():
        raise HTTPException(status_code=409, detail="A pipeline or publish task is already running.")

    def _run_approve() -> dict:
        with paths.project_lock(safe_project):
            return publisher.publish_project(
                safe_project,
                dry_run=req.dry_run,
                immediate=req.immediate,
            )

    async with _pipeline_lock:
        try:
            result = await asyncio.to_thread(_run_approve)
        except Exception as exc:
            raise HTTPException(status_code=400, detail=settings.redact_secret(str(exc))) from exc

    return {
        "ok": bool(result.get("ok")),
        "result": result,
        "state": state_manager.get_state(),
    }


@app.post("/api/outputs/{project}/distribute")
async def distribute_output_project(project: str, body: Optional[DistributeIn] = None) -> dict:
    req = body or DistributeIn(platforms=["instagram"])
    try:
        safe_project = paths.sanitize_project_name(project)
        ws_dir = paths.WORKSPACE_DIR / safe_project
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    if not (ws_dir / "edl.json").is_file():
        raise HTTPException(status_code=404, detail=f"Missing workspace/{safe_project}/edl.json")

    if _pipeline_lock.locked():
        raise HTTPException(status_code=409, detail="A pipeline or publish task is already running.")

    def _run_distribute() -> dict:
        with paths.project_lock(safe_project):
            return distribution.distribute_project(
                safe_project,
                platforms=list(req.platforms),
                dry_run=req.dry_run,
                immediate=req.immediate,
            )

    async with _pipeline_lock:
        try:
            result = await asyncio.to_thread(_run_distribute)
        except FileNotFoundError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        except Exception as exc:
            raise HTTPException(status_code=400, detail=settings.redact_secret(str(exc))) from exc

    return {
        "ok": bool(result.get("ok")),
        "project": safe_project,
        "dry_run": bool(result.get("dry_run", req.dry_run)),
        "results": result.get("results", {}),
        "receipt_path": result.get("receipt_path"),
        "state": state_manager.get_state(),
    }


@app.post("/api/outputs/{project}/cover-variant")
def choose_output_cover_variant(project: str, body: CoverVariantIn) -> dict:
    try:
        return studio_review.select_cover_variant(project, body.variant)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.get("/api/outputs/{project}/edl")
def get_output_edl(project: str) -> dict:
    try:
        return studio_review.get_project_edl(project)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.put("/api/outputs/{project}/caption")
def update_output_caption(project: str, body: CaptionUpdateIn) -> dict:
    try:
        return studio_review.save_project_caption(project, body.caption)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.put("/api/outputs/{project}/edl")
def update_output_edl(project: str, body: EdlUpdateIn) -> dict:
    try:
        return studio_review.save_project_edl(project, body.model_dump(exclude_none=True))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.post("/api/outputs/{project}/rerender")
async def rerender_output_project(project: str, body: Optional[RerenderIn] = None) -> dict:
    req = body or RerenderIn()
    try:
        safe_project = paths.sanitize_project_name(project)
        ws_dir = paths.WORKSPACE_DIR / safe_project
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    if not (ws_dir / "edl.json").is_file():
        raise HTTPException(status_code=404, detail=f"Missing workspace/{safe_project}/edl.json")
    if _pipeline_lock.locked():
        raise HTTPException(status_code=409, detail="A pipeline render is already in progress.")

    def _run_rerender() -> tuple[dict, dict, Optional[dict]]:
        with paths.project_lock(safe_project):
            ed_res = editor.render_reel(
                safe_project,
                dry_run=req.dry_run,
                use_whisper=req.use_whisper,
                audio_mode=req.audio_mode,
                caption_style=req.caption_style,
            )
            chloe_res = thumbnailer.create_cover(safe_project, dry_run=req.dry_run)
            qa_res = None
            out_dir = paths.OUTPUT_DIR / safe_project
            if not req.dry_run and (out_dir / "final_reel.mp4").is_file():
                cap_path = out_dir / "caption.txt"
                cap_text = cap_path.read_text(encoding="utf-8").strip() if cap_path.is_file() else ""
                if not cap_text:
                    edl_obj = publisher.EdlDocument.model_validate(
                        read_json(ws_dir / "edl.json", {}) or {}
                    )
                    cap_text, _ = publisher.generate_caption(edl_obj, dry_run=False)
                    cap_path.write_text(cap_text + "\n", encoding="utf-8")
                qa_res = publisher.run_preflight_qa(safe_project, cap_text)
                if qa_res.get("passed"):
                    (out_dir / "qa_error.log").unlink(missing_ok=True)
            return ed_res, chloe_res, qa_res

    async with _pipeline_lock:
        try:
            ed_res, chloe_res, qa_res = await asyncio.to_thread(_run_rerender)
        except FileNotFoundError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except Exception as exc:
            raise HTTPException(status_code=400, detail=settings.redact_secret(str(exc))) from exc

    return {
        "ok": True,
        "project": safe_project,
        "editor": ed_res,
        "thumbnailer": chloe_res,
        "qa": qa_res,
        "state": state_manager.get_state(),
    }


# ------------------------------------------------------------------ Phase 7B: Visual Content Calendar
@app.get("/api/calendar")
def get_content_calendar(start_date: Optional[str] = None, days: int = 14) -> dict:
    try:
        return content_calendar.get_calendar_view(start_date=start_date, days=days)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/calendar/schedule")
def schedule_calendar_item(body: CalendarScheduleIn) -> dict:
    try:
        return content_calendar.schedule_item(
            item_type=body.item_type,
            item_id=body.item_id,
            date=body.date,
            time_str=body.time,
            series_day=body.series_day,
            notes=body.notes,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.delete("/api/calendar/schedule/{item_type}/{item_id}")
def delete_calendar_item(item_type: str, item_id: str) -> dict:
    try:
        return content_calendar.unschedule_item(item_type, item_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/analytics")
def get_analytics() -> dict:
    return studio_review.get_analytics_summary()


@app.post("/api/daily-sync")
async def trigger_daily_sync(body: Optional[DailySyncIn] = None) -> dict:
    req = body or DailySyncIn()
    if _scan_lock.locked():
        raise HTTPException(status_code=409, detail="Elena scan or daily sync is already in progress.")
    async with _scan_lock:
        try:
            result = await asyncio.to_thread(
                orchestrator.run_daily_sync,
                dry_run=req.dry_run,
                non_interactive=True,
            )
        except Exception as exc:
            raise HTTPException(status_code=500, detail=settings.redact_secret(str(exc))) from exc
    return {
        "sync": result,
        "state": state_manager.get_state(),
    }


@app.get("/api/system/doctor")
def get_system_doctor() -> dict:
    return studio_review.run_system_doctor()


# ------------------------------------------------------------------ Phase 8: Hybrid n8n Workflow Bridge
@app.get("/api/n8n/status")
def get_n8n_status(ping: bool = False) -> dict:
    return n8n_bridge.check_n8n_health(ping_live=ping)


@app.post("/api/n8n/test-webhook")
def test_n8n_webhook(body: Optional[N8nTestWebhookIn] = None) -> dict:
    req = body or N8nTestWebhookIn()
    payload = {
        "source": "virtual_office",
        "templates_count": len(n8n_bridge.list_workflow_templates()),
    }
    return n8n_bridge.emit_event(
        "test_ping",
        payload,
        dry_run=req.dry_run,
        webhook_url=req.webhook_url,
        force=True,
    )


@app.post("/api/n8n/inbound")
async def handle_n8n_inbound(
    body: N8nInboundIn,
    x_simmer_token: Optional[str] = Header(None, alias="X-Simmer-Token"),
) -> dict:
    if not n8n_bridge.verify_inbound_token(x_simmer_token):
        raise HTTPException(status_code=401, detail="Invalid or unconfigured X-Simmer-Token.")

    action = body.action
    if action == "ping":
        return {"ok": True, "action": "ping", "studio": settings.get("studio.name", "Simmer & Cut Studio")}

    if action == "add_idea":
        if not (body.concept or "").strip():
            raise HTTPException(status_code=400, detail="Field 'concept' is required for action 'add_idea'.")
        try:
            entry = intake.add_idea(
                body.concept or "",
                notes=body.notes,
                category=body.category,
                added_via="n8n",
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        return {"ok": True, "action": "add_idea", "idea": entry}

    if action == "add_creator":
        if not (body.handle_or_url or "").strip():
            raise HTTPException(status_code=400, detail="Field 'handle_or_url' is required for action 'add_creator'.")
        try:
            entry, created = intake.add_creator(
                body.handle_or_url or "",
                focus_note=body.focus_note,
                added_via="n8n",
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        return {"ok": True, "action": "add_creator", "created": created, "creator": entry}

    if action == "daily_sync":
        if _scan_lock.locked():
            raise HTTPException(status_code=409, detail="Elena scan or daily sync is already in progress.")
        async with _scan_lock:
            try:
                res = await asyncio.to_thread(
                    orchestrator.run_daily_sync,
                    dry_run=body.dry_run,
                    non_interactive=True,
                )
            except Exception as exc:
                raise HTTPException(status_code=500, detail=settings.redact_secret(str(exc))) from exc
        return {"ok": True, "action": "daily_sync", "sync": res}

    if action == "run_pipeline":
        if not (body.project or "").strip():
            raise HTTPException(status_code=400, detail="Field 'project' is required for action 'run_pipeline'.")
        if _pipeline_lock.locked():
            raise HTTPException(status_code=409, detail="Another production pipeline run is already in progress.")
        async with _pipeline_lock:
            try:
                safe_proj = paths.sanitize_project_name(body.project or "")
                res = await asyncio.to_thread(
                    orchestrator.run_project_pipeline,
                    safe_proj,
                    dry_run=body.dry_run,
                    use_whisper=body.use_whisper,
                    immediate=body.immediate,
                )
            except ValueError as exc:
                raise HTTPException(status_code=400, detail=str(exc)) from exc
            except FileNotFoundError as exc:
                raise HTTPException(status_code=404, detail=str(exc)) from exc
            except Exception as exc:
                raise HTTPException(status_code=500, detail=settings.redact_secret(str(exc))) from exc
        return {"ok": True, "action": "run_pipeline", "pipeline": res}

    if action == "distribute":
        if not (body.project or "").strip():
            raise HTTPException(status_code=400, detail="Field 'project' is required for action 'distribute'.")
        if _pipeline_lock.locked():
            raise HTTPException(status_code=409, detail="Another pipeline or distribution run is already in progress.")
        async with _pipeline_lock:
            try:
                safe_proj = paths.sanitize_project_name(body.project or "")
                res = await asyncio.to_thread(
                    distribution.distribute_project,
                    safe_proj,
                    body.platforms,
                    dry_run=body.dry_run,
                    immediate=body.immediate,
                )
            except ValueError as exc:
                raise HTTPException(status_code=400, detail=str(exc)) from exc
            except FileNotFoundError as exc:
                raise HTTPException(status_code=404, detail=str(exc)) from exc
            except Exception as exc:
                raise HTTPException(status_code=500, detail=settings.redact_secret(str(exc))) from exc
        return {"ok": True, "action": "distribute", "distribution": res}

    raise HTTPException(status_code=400, detail=f"Unsupported action: {action}")


# ------------------------------------------------------------------ Phase 7C/7D: Brand Kit API
@app.get("/api/brand-kit")
def get_brand_kit() -> dict:
    from core import brand_kit

    return brand_kit.get_brand_kit()


@app.put("/api/brand-kit")
def update_brand_kit(body: dict[str, Any]) -> dict:
    from core import brand_kit

    try:
        return brand_kit.save_brand_kit(body)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


# ------------------------------------------------------------------ WebSocket live state
@app.websocket("/ws/state")
async def ws_state(websocket: WebSocket) -> None:
    await websocket.accept()
    # Ensure office_state.json exists so awatch_state yields immediately.
    await asyncio.to_thread(state_manager.get_state)
    try:
        async for state in state_manager.awatch_state(poll_interval=0.4):
            await websocket.send_json(state)
    except WebSocketDisconnect:
        return
    except asyncio.CancelledError:
        return


# ------------------------------------------------------------------ optional static UI mount
_DIST_DIR: Path = paths.ROOT / "office-ui" / "dist"
if _DIST_DIR.is_dir():
    app.mount("/", StaticFiles(directory=str(_DIST_DIR), html=True), name="office-ui")


def main() -> None:
    import uvicorn

    host = settings.get("office.api_host", "127.0.0.1")
    port = int(settings.get("office.api_port", 8765))
    state_manager.init_state(force=False)
    state_manager.clear_stale_working()
    uvicorn.run("api_server:app", host=host, port=port, reload=False)


if __name__ == "__main__":
    main()
