"""Pydantic contracts for every shared JSON document.

Hand-edited files (creators_watchlist.json, my_ideas.json) are validated on
load so a typo surfaces as a clear error instead of a crash mid-pipeline.
"""
from __future__ import annotations

from enum import Enum
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator


class AgentStatus(str, Enum):
    IDLE = "IDLE"
    WORKING = "WORKING"
    DONE = "DONE"
    ERROR = "ERROR"


AddedVia = Literal["local", "telegram", "office", "agent_huddle", "n8n"]
Platform = Literal["instagram", "tiktok", "youtube", "other"]
IdeaCategory = Literal["quick_meal", "budget", "series_story"]


class _Loose(BaseModel):
    # Unknown keys are kept so agents can stash extra metadata without breaking validation.
    model_config = ConfigDict(extra="allow")


# ---------------------------------------------------------------- creators
class Creator(_Loose):
    id: str
    handle_or_url: str
    platform: Platform = "other"
    added_via: AddedVia = "local"
    focus_note: str = ""
    status: Literal["active", "paused"] = "active"
    last_scraped_at: Optional[str] = None
    analyzed_video_ids: list[str] = Field(default_factory=list)
    added_at: Optional[str] = None

    @field_validator("handle_or_url")
    @classmethod
    def _not_blank(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("handle_or_url cannot be empty")
        return v


class CreatorsDoc(_Loose):
    version: int = 1
    updated_at: Optional[str] = None
    creators: list[Creator] = Field(default_factory=list)


# ---------------------------------------------------------------- ideas
class Idea(_Loose):
    id: str
    concept: str
    category: IdeaCategory = "quick_meal"
    notes: str = ""
    status: Literal["queued", "in_production", "published"] = "queued"
    added_via: AddedVia = "local"
    created_at: Optional[str] = None
    blueprint: Optional[dict] = None  # filled by Elena


class IdeasDoc(_Loose):
    version: int = 1
    updated_at: Optional[str] = None
    ideas: list[Idea] = Field(default_factory=list)


# ---------------------------------------------------------------- hook library
class VisualHook(_Loose):
    start_sec: float = 0.0
    end_sec: float = 2.0
    shot_type: str = "closeup_handheld"
    description: str = ""


class HookTemplate(_Loose):
    id: str
    name: str
    source_type: Literal["seed", "creator_ref", "user_idea", "hybrid"]
    source_ref: Optional[str] = None
    category: IdeaCategory
    hook_type: str
    visual_hook: VisualHook
    text_hook_formula: str
    placeholders: list[str] = Field(default_factory=list)
    avg_cut_sec: float = Field(ge=0.3, le=6.0)
    target_duration_sec: float = Field(ge=8, le=89)
    audio_ratio: dict[str, float] = Field(default_factory=lambda: {"asmr": 0.7, "bgm": 0.3})
    weight_score: float = Field(default=1.10, ge=0.0, le=2.0)
    status: Literal["baseline", "testing", "proven", "retired"] = "testing"
    uses: int = 0
    perf_history: list[dict] = Field(default_factory=list)
    created_at: Optional[str] = None


class HookLibraryDoc(_Loose):
    version: int = 1
    updated_at: Optional[str] = None
    weight_rules: dict = Field(default_factory=dict)
    templates: list[HookTemplate] = Field(default_factory=list)


# ---------------------------------------------------------------- series
class SeriesState(_Loose):
    version: int = 1
    series_id: str
    title_template: str
    goal: str = ""
    active: bool = True
    current_day: int = Field(default=1, ge=1)
    currency: str = "RM"
    budget_saved_total: float = 0.0
    episodes: list[dict] = Field(default_factory=list)
    updated_at: Optional[str] = None


# ---------------------------------------------------------------- production EDL (Phase 3)
FramingType = Literal["overhead", "side_tripod", "closeup_handheld"]
MotionHint = Literal["micro_zoom", "static", "cut_on_action"]


class EdlCut(_Loose):
    cut_index: int = Field(ge=0)
    clip: str
    start_sec: float = Field(ge=0.0)
    end_sec: float = Field(gt=0.0)
    framing: FramingType = "closeup_handheld"
    motion_hint: MotionHint = "cut_on_action"
    role: Literal["payoff_hook", "prep", "cook_action", "plating", "outro"] = "cook_action"
    overlay_text: str = ""
    notes: str = ""


class ThumbnailCandidate(_Loose):
    clip: str
    timestamp_sec: float = Field(ge=0.0)
    reel_timestamp_sec: Optional[float] = None
    reason: str = ""


class CaptionBrief(_Loose):
    dish_title: str
    estimated_cost: str = "RM9"
    cook_time_min: int = 12
    key_ingredients: list[str] = Field(default_factory=list)
    save_trigger_cta: str = "Save this recipe for busy weeknights."
    series_day: Optional[int] = None


class EdlDocument(_Loose):
    version: int = 1
    project: str
    template_used: str
    idea_id_used: Optional[str] = None
    source_type: Literal["creator_ref", "user_idea", "hybrid"] = "hybrid"
    hook_type: str = "payoff_preview"
    hook_text: str
    cover_headline: str = ""
    target_duration_sec: float = Field(ge=4.0, le=89.0)
    avg_cut_sec: float = Field(ge=0.4, le=6.0)
    cuts: list[EdlCut] = Field(min_length=1)
    thumbnail_candidates: list[ThumbnailCandidate] = Field(default_factory=list)
    caption_brief: CaptionBrief
    created_at: Optional[str] = None
