"""Autonomous Multi-Agent Studio Discussions & Continuous Skill Learning.

Hybrid engine:
  1. Uses Google Gemini 2.5 Flash when `gemini.api_key` is configured in
     config/settings.yaml (or SIMMER__GEMINI__API_KEY).
  2. Falls back seamlessly to a rich built-in Simmer & Cut Studio brainstorming
     engine when no key is configured or the API is unreachable.

Every completed huddle autonomously:
  - Levels up or unlocks cross-trained agent skills in memory/agent_skills.json
  - Queues newly brainstormed cooking Reel ideas into config/my_ideas.json
    (deduped case-insensitively so repeated huddles never spam duplicates)
  - Appends newly agreed production insights into memory/creative_playbook.json
"""
from __future__ import annotations

import json
import random
import re
from typing import Any, Optional

from agents import state_manager
from core import intake, paths, settings, skill_loader
from core.jsonstore import locked_json, now_iso, read_json

AGENT_IDS = ("elena", "marcus", "devon", "chloe", "maya")
HUDDLE_LOCATIONS = ("coffee_atrium", "boardroom")

DEFAULT_SKILLS_DOC: dict[str, Any] = {
    "version": 1,
    "updated_at": None,
    "agents": {
        "elena": {
            "level": 1,
            "xp": 40,
            "discussions_count": 0,
            "skills": [
                {"name": "Hook Pattern Mining", "level": 1, "xp": 20, "learned_from": "core", "learned_at": None},
                {"name": "Budget Cost Breakdown", "level": 1, "xp": 20, "learned_from": "core", "learned_at": None},
            ],
        },
        "marcus": {
            "level": 1,
            "xp": 40,
            "discussions_count": 0,
            "skills": [
                {"name": "0.5s Sensory Payoff", "level": 1, "xp": 20, "learned_from": "core", "learned_at": None},
                {"name": "Mixed-Angle Continuity", "level": 1, "xp": 20, "learned_from": "core", "learned_at": None},
            ],
        },
        "devon": {
            "level": 1,
            "xp": 40,
            "discussions_count": 0,
            "skills": [
                {"name": "FFmpeg Micro-Zoom", "level": 1, "xp": 20, "learned_from": "core", "learned_at": None},
                {"name": "ASMR BGM Ducking", "level": 1, "xp": 20, "learned_from": "core", "learned_at": None},
            ],
        },
        "chloe": {
            "level": 1,
            "xp": 40,
            "discussions_count": 0,
            "skills": [
                {"name": "Appetite Frame Scoring", "level": 1, "xp": 20, "learned_from": "core", "learned_at": None},
                {"name": "1080x1080 Grid Typography", "level": 1, "xp": 20, "learned_from": "core", "learned_at": None},
            ],
        },
        "maya": {
            "level": 1,
            "xp": 40,
            "discussions_count": 0,
            "skills": [
                {"name": "Pre-Flight QA Gate", "level": 1, "xp": 20, "learned_from": "core", "learned_at": None},
                {"name": "Save-Trigger Captions", "level": 1, "xp": 20, "learned_from": "core", "learned_at": None},
            ],
        },
    },
    "used_local_seeds": [],
    "recent_discussions": [],
}

# Rich curated studio brainstorming huddles for offline / no-API-key runs
LOCAL_HUDDLE_SEEDS: list[dict[str, Any]] = [
    {
        "seed_id": "rm7_crispy_garlic_tofu",
        "topic": "RM7 crispy garlic chili tofu rice bowl",
        "location": "coffee_atrium",
        "participants": ["elena", "marcus", "devon"],
        "turns": [
            {"speaker": "elena", "text": "Budget rice bowls under RM8 are saving 2x higher this week. What about crispy garlic chili tofu?"},
            {"speaker": "marcus", "text": "Love it. Open at 00:00 with the knife scraping the crispy tofu crust before cutting to raw cubes."},
            {"speaker": "devon", "text": "If we duck BGM to -21dB on that crunch, the ASMR pop will hold retention past 3 seconds."},
            {"speaker": "elena", "text": "Agreed! Let's log the RM7 tofu bowl and add that crunch-first sound rule to the playbook."},
        ],
        "new_idea": {
            "concept": "RM7 crispy garlic chili tofu rice bowl in 12 minutes",
            "category": "budget",
            "notes": "Open at 00:00 with crispy tofu crust scrape ASMR; duck BGM to -21dB.",
        },
        "playbook_rule": "On crispy budget dishes, lead with a 1.5s tactile crunch sound before cutting to ingredients.",
        "skill_gains": [
            {"agent_id": "marcus", "skill_name": "Tactile ASMR Hook Design", "learned_from": "devon", "xp": 25},
            {"agent_id": "devon", "skill_name": "Crunch-Peak Audio Ducking", "learned_from": "elena", "xp": 25},
        ],
    },
    {
        "seed_id": "rm9_creamy_tomyum_pasta",
        "topic": "RM9 10-minute creamy tom yum pasta",
        "location": "boardroom",
        "participants": ["elena", "chloe", "maya"],
        "turns": [
            {"speaker": "maya", "text": "Our 18:30 weekday posts get the most saves when the cover shows both price and cook time."},
            {"speaker": "chloe", "text": "For RM9 creamy tom yum pasta, I'll lock 'RM9 · 10 MIN' inside the center 1080x1080 safe square."},
            {"speaker": "elena", "text": "Let's contrast the bright orange chili oil swirl against a dark ceramic bowl for maximum appetite pop."},
            {"speaker": "maya", "text": "Perfect. I'll pair it with a 5-ingredient save-trigger CTA so busy commuters bookmark it."},
        ],
        "new_idea": {
            "concept": "RM9 creamy tom yum pasta in 10 minutes for lazy weeknights",
            "category": "budget",
            "notes": "Dark ceramic bowl + orange chili swirl cover; 'RM9 · 10 MIN' bold center headline.",
        },
        "playbook_rule": "Pair price + time ('RM9 · 10 MIN') inside the 1080x1080 center grid safe square on weekday dinners.",
        "skill_gains": [
            {"agent_id": "chloe", "skill_name": "High-Contrast Bowl Styling", "learned_from": "elena", "xp": 25},
            {"agent_id": "maya", "skill_name": "Commuter Save-Trigger CTA", "learned_from": "chloe", "xp": 25},
        ],
    },
    {
        "seed_id": "series_day_honey_butter_chicken",
        "topic": "Serialized Day-N honey soy butter chicken",
        "location": "boardroom",
        "participants": ["marcus", "chloe", "maya"],
        "turns": [
            {"speaker": "marcus", "text": "For our next Day-N series episode, a glossy honey soy butter glaze pour is pure visual candy."},
            {"speaker": "chloe", "text": "Hold the pour for 0.8s without camera shake so OpenCV grabs a razor-sharp cover frame."},
            {"speaker": "maya", "text": "And I'll tie the opening caption directly to the series Day # goal so viewers binge Episode 1 too."},
            {"speaker": "marcus", "text": "Locked in — adding the glaze-hold framing note to our creative playbook right now."},
        ],
        "new_idea": {
            "concept": "Day 2 cooking crispy honey soy butter chicken to win my girl over",
            "category": "series_story",
            "notes": "Hold the honey-butter glaze pour steady for 0.8s for both 00:00 hook and crisp cover.jpg.",
        },
        "playbook_rule": "Hold sauce pours steady for 0.8s on tripod/handheld so Chloe's blur filter extracts a sharp hero frame.",
        "skill_gains": [
            {"agent_id": "marcus", "skill_name": "Cover-Ready Shot Blocking", "learned_from": "chloe", "xp": 25},
            {"agent_id": "chloe", "skill_name": "Serialized Episode Branding", "learned_from": "maya", "xp": 25},
        ],
    },
    {
        "seed_id": "one_pan_scallion_egg_noodles",
        "topic": "10-minute one-pan scallion oil egg noodles",
        "location": "coffee_atrium",
        "participants": ["devon", "marcus"],
        "turns": [
            {"speaker": "devon", "text": "Static overhead tripod shots feel slow after 2 seconds unless we push a gentle 1.04x micro-zoom."},
            {"speaker": "marcus", "text": "Let's alternate overhead pan shots with handheld chopstick-lift close-ups every 1.6 seconds."},
            {"speaker": "devon", "text": "That rhythm on 10-minute scallion oil noodles will feel super kinetic without losing cozy warmth."},
            {"speaker": "marcus", "text": "Awesome — queuing scallion oil egg noodles and updating our mixed-angle transition pacing!"},
        ],
        "new_idea": {
            "concept": "10-minute one-pan scallion oil crispy egg noodles",
            "category": "quick_meal",
            "notes": "Alternate overhead tripod + handheld chopstick lift every 1.6s with 1.04x micro-zoom.",
        },
        "playbook_rule": "Alternate overhead tripod and handheld close-up cuts every 1.5–1.8s on one-pan noodle reels.",
        "skill_gains": [
            {"agent_id": "devon", "skill_name": "Kinetic Pacing Transitions", "learned_from": "marcus", "xp": 25},
            {"agent_id": "marcus", "skill_name": "Micro-Zoom Shot Planning", "learned_from": "devon", "xp": 25},
        ],
    },
    {
        "seed_id": "rm6_kimchi_cheese_fried_rice",
        "topic": "RM6 crispy kimchi cheese fried rice",
        "location": "coffee_atrium",
        "participants": ["elena", "devon", "chloe"],
        "turns": [
            {"speaker": "elena", "text": "Leftover rice transformations under RM6 have crazy share rates among students and young pros."},
            {"speaker": "chloe", "text": "A stretchy mozzarella cheese pull over bright red kimchi rice will crush our thumbnail click rate."},
            {"speaker": "devon", "text": "I'll boost saturation slightly (+1.08) and keep subtitles safely above the bottom 22% UI zone."},
            {"speaker": "elena", "text": "Queued! That combo hits budget, speed, and sensory payoff all in one 28-second Reel."},
        ],
        "new_idea": {
            "concept": "RM6 crispy kimchi mozzarella fried rice from leftover rice",
            "category": "budget",
            "notes": "Open on mozzarella cheese pull; keep total runtime snappy at ~28s.",
        },
        "playbook_rule": "Target 26–32s total runtime for leftover-rice budget hacks with an immediate cheese-pull hook.",
        "skill_gains": [
            {"agent_id": "elena", "skill_name": "Thumbnail-First Concepting", "learned_from": "chloe", "xp": 25},
            {"agent_id": "chloe", "skill_name": "Color-Grade Safe Overlays", "learned_from": "devon", "xp": 25},
        ],
    },
    {
        "seed_id": "lazy_15m_miso_butter_salmon",
        "topic": "15-minute air-fryer miso butter glazed fish",
        "location": "boardroom",
        "participants": ["elena", "marcus", "maya"],
        "turns": [
            {"speaker": "elena", "text": "Air-fryer 'no-wash' weekday meals are trending fast — what about 15-minute miso butter glazed fish?"},
            {"speaker": "marcus", "text": "Show the bubbling caramelized glaze right out of the basket in shot 1, then 3 quick prep cuts."},
            {"speaker": "maya", "text": "I'll list exact spoon measurements right in the caption so people save it as a real recipe card."},
            {"speaker": "elena", "text": "Love that! Saving the concept and adding 'exact spoon ratios in caption' to our playbook."},
        ],
        "new_idea": {
            "concept": "15-minute air-fryer miso butter caramelized fish (no-wash dinner)",
            "category": "quick_meal",
            "notes": "Open on sizzling glaze right out of air fryer; include exact spoon measurements in caption.",
        },
        "playbook_rule": "Include exact spoon measurements in the first 4 caption lines to boost recipe-card save rate.",
        "skill_gains": [
            {"agent_id": "maya", "skill_name": "Recipe-Card Caption Structure", "learned_from": "elena", "xp": 25},
            {"agent_id": "elena", "skill_name": "Zero-Cleanup Hook Framing", "learned_from": "marcus", "xp": 25},
        ],
    },
]


def get_skills_doc() -> dict[str, Any]:
    doc = read_json(paths.AGENT_SKILLS_FILE, None)
    if not doc or "agents" not in doc:
        doc = json.loads(json.dumps(DEFAULT_SKILLS_DOC))
        doc["updated_at"] = now_iso()
        with locked_json(paths.AGENT_SKILLS_FILE, doc) as saved:
            saved.clear()
            saved.update(doc)
    enriched = dict(doc)
    enriched["equipped_skills"] = skill_loader.get_all_equipped_skills()
    return enriched


def _build_custom_local_huddle(
    topic: str,
    participants: list[str],
    location: str,
) -> dict[str, Any]:
    clean_topic = topic.strip()
    a0, a1 = participants[0], participants[1]
    a2 = participants[2] if len(participants) > 2 else a0
    cat = intake.categorize_idea(clean_topic)
    cur = settings.get("studio.currency", "RM")

    turns = [
        {
            "speaker": a0,
            "text": f"Let's brainstorm '{clean_topic}' — what's the strongest 0.5s opening hook?",
        },
        {
            "speaker": a1,
            "text": f"Start on the finished steam & texture payoff first, then fast 1.6s prep cuts!",
        },
        {
            "speaker": a2,
            "text": f"Keep cooking ASMR crisp with BGM at -20dB and bold 4-word center-safe cover text.",
        },
        {
            "speaker": a0,
            "text": f"Locked in! Queuing '{clean_topic}' into my_ideas.json and logging the hook note.",
        },
    ]

    skill_label = f"{clean_topic.split()[0].title()} Hook Craft" if clean_topic else "Rapid Concepting"
    return {
        "topic": clean_topic,
        "location": location,
        "participants": participants,
        "turns": turns,
        "new_idea": {
            "concept": clean_topic if re.search(r"\d", clean_topic) else f"{clean_topic} ({cur} budget weekday style)",
            "category": cat,
            "notes": f"Brainstormed in studio huddle by {', '.join(p.title() for p in participants)}.",
        },
        "playbook_rule": f"For '{clean_topic}', open on finished steam/texture payoff (1.8s) before fast prep cuts.",
        "skill_gains": [
            {"agent_id": a0, "skill_name": skill_label, "learned_from": a1, "xp": 25},
            {"agent_id": a1, "skill_name": "Cross-Team Storyboarding", "learned_from": a0, "xp": 20},
        ],
        "source": "local",
    }


def _try_gemini_huddle(
    topic: Optional[str],
    participants: list[str],
    location: str,
) -> Optional[dict[str, Any]]:
    api_key = settings.get("gemini.api_key", "")
    if not api_key:
        return None
    try:
        from google import genai
        from google.genai import types
    except Exception:
        return None

    ideas_doc = read_json(paths.IDEAS_FILE, {"ideas": []}) or {"ideas": []}
    playbook_doc = read_json(paths.PLAYBOOK_FILE, {"rules": {}}) or {"rules": {}}
    series_doc = read_json(paths.SERIES_FILE, {"current_day": 1}) or {"current_day": 1}
    recent_concepts = [i.get("concept", "") for i in ideas_doc.get("ideas", [])[-6:]]

    currency = settings.get("studio.currency", "RM")
    model_name = settings.get("gemini.model", "gemini-2.5-flash")

    equipped_lines = []
    for pid in participants:
        eq = skill_loader.get_agent_equipped_skills(pid)
        if eq:
            labels = ", ".join(f"{s['label']} ({s['tier']})" for s in eq)
            equipped_lines.append(f"- {pid}: {labels}")
    equipped_summary = "\n".join(equipped_lines) or "- Standard studio roles"
    marketing_ctx = skill_loader.load_product_marketing_context()[:1200]

    prompt = f"""You are simulating a brief, energetic creative huddle inside "Simmer & Cut Studio" (an AI cooking Instagram Reels agency).
Participants (use exact lowercase ids): {participants}
Roles:
- elena: Head of Research & Strategy (trends, budget hooks, creator templates)
- marcus: Creative Director (0.5s sensory payoff, 1.2-2.5s pacing, camera angles)
- devon: Senior Video Editor (FFmpeg micro-zoom, ASMR cooking sound, -20dB BGM ducking, captions)
- chloe: Art Director (appetite-appeal cover frame, 1080x1080 center-safe bold typography)
- maya: Social Media & Ops Manager (save-trigger captions, Day-N series continuity, Pre-Flight QA)

Equipped Marketing & Design Playbook Skills:
{equipped_summary}

Product Marketing Context:
{marketing_ctx}

Context:
- Currency: {currency}, Language: English, Audio: Pure cooking ASMR + BGM
- Active Series Day: {series_doc.get('current_day', 1)}
- Existing recent ideas (DO NOT duplicate these): {recent_concepts}
- Requested topic: {topic or "Pick a fresh viral weekday/budget/series cooking Reel concept"}

Return STRICT JSON matching this schema:
{{
  "topic": "short 3-7 word huddle topic",
  "turns": [
    {{"speaker": "<one of participants>", "text": "<concise lively line <= 115 chars>"}}
  ],
  "new_idea": {{
    "concept": "<fresh concrete cooking Reel concept with cost in {currency} or time>",
    "category": "quick_meal" | "budget" | "series_story",
    "notes": "<1 sentence shooting/editing note>"
  }},
  "playbook_rule": "<1 concrete actionable production rule learned from this huddle>",
  "skill_gains": [
    {{"agent_id": "<participant id>", "skill_name": "<2-4 word concrete craft skill>", "learned_from": "<other participant id>", "xp": 25}}
  ]
}}
Provide 4 conversational turns and 2 skill_gains."""

    try:
        client = genai.Client(api_key=api_key)
        resp = client.models.generate_content(
            model=model_name,
            contents=prompt,
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                temperature=0.85,
            ),
        )
        data = json.loads(resp.text)
        turns = [
            {"speaker": t["speaker"].lower(), "text": str(t["text"])[:140]}
            for t in data.get("turns", [])
            if t.get("speaker", "").lower() in participants and t.get("text")
        ]
        if len(turns) < 2:
            return None
        new_idea = data.get("new_idea") or {}
        cat = new_idea.get("category")
        if cat not in ("quick_meal", "budget", "series_story"):
            cat = intake.categorize_idea(str(new_idea.get("concept", "")))
        skill_gains = []
        for sg in data.get("skill_gains", [])[:3]:
            aid = str(sg.get("agent_id", "")).lower()
            if aid in participants and sg.get("skill_name"):
                learned_from = str(sg.get("learned_from", participants[0])).lower()
                if learned_from not in participants:
                    learned_from = participants[0]
                skill_gains.append({
                    "agent_id": aid,
                    "skill_name": str(sg["skill_name"])[:48],
                    "learned_from": learned_from,
                    "xp": int(sg.get("xp", 25)),
                })
        return {
            "topic": str(data.get("topic") or topic or "Studio Brainstorm"),
            "location": location,
            "participants": participants,
            "turns": turns[:5],
            "new_idea": {
                "concept": str(new_idea.get("concept", "")).strip(),
                "category": cat,
                "notes": str(new_idea.get("notes", "")).strip(),
            },
            "playbook_rule": str(data.get("playbook_rule", "")).strip(),
            "skill_gains": skill_gains,
            "source": "gemini",
        }
    except Exception:
        return None


def _persist_huddle_outcomes(huddle: dict[str, Any]) -> dict[str, Any]:
    ts = now_iso()

    # 1. Autonomously queue newly brainstormed idea into config/my_ideas.json (deduped)
    idea_created = None
    new_idea = huddle.get("new_idea") or {}
    concept = str(new_idea.get("concept", "")).strip()
    if concept:
        existing_ideas = intake.list_ideas(status=None)
        dup = next((i for i in existing_ideas if i.get("concept", "").strip().lower() == concept.lower()), None)
        if dup:
            idea_created = dup
        else:
            idea_created = intake.add_idea(
                concept=concept,
                notes=str(new_idea.get("notes", "")).strip(),
                category=new_idea.get("category") or None,
                added_via="agent_huddle",
            )

    # 2. Autonomously append concrete rule into memory/creative_playbook.json
    rule_text = str(huddle.get("playbook_rule", "")).strip()
    rule_added = None
    if rule_text:
        with locked_json(paths.PLAYBOOK_FILE, {"version": 1, "rules": {}, "notes": [], "learning_history": []}) as pb:
            pb.setdefault("notes", [])
            pb.setdefault("learning_history", [])
            if rule_text not in pb["notes"]:
                pb["notes"].append(rule_text)
                pb["notes"] = pb["notes"][-30:]
                rule_added = rule_text
            pb["learning_history"].append({
                "ts": ts,
                "source": f"agent_huddle:{huddle.get('source', 'local')}",
                "participants": huddle["participants"],
                "topic": huddle["topic"],
                "rule": rule_text,
            })
            pb["learning_history"] = pb["learning_history"][-50:]
            pb["updated_at"] = ts

    # 3. Level up agent XP & skills in memory/agent_skills.json
    skills_awarded: list[dict[str, Any]] = []
    with locked_json(paths.AGENT_SKILLS_FILE, json.loads(json.dumps(DEFAULT_SKILLS_DOC))) as sdoc:
        sdoc.setdefault("agents", json.loads(json.dumps(DEFAULT_SKILLS_DOC["agents"])))
        sdoc.setdefault("recent_discussions", [])
        sdoc.setdefault("used_local_seeds", [])

        huddle_id = f"HUD-{len(sdoc['recent_discussions']) + 1:03d}"

        for pid in huddle["participants"]:
            ag = sdoc["agents"].setdefault(pid, {"level": 1, "xp": 0, "discussions_count": 0, "skills": []})
            ag["discussions_count"] = int(ag.get("discussions_count", 0)) + 1
            ag["xp"] = int(ag.get("xp", 0)) + 10

        for sg in huddle.get("skill_gains", []):
            aid = sg["agent_id"]
            if aid not in sdoc["agents"]:
                continue
            ag = sdoc["agents"][aid]
            gain_xp = max(5, int(sg.get("xp", 25)))
            ag["xp"] = int(ag.get("xp", 0)) + gain_xp
            ag["level"] = 1 + ag["xp"] // 100

            skill_name = sg["skill_name"]
            existing = next((s for s in ag["skills"] if s["name"].lower() == skill_name.lower()), None)
            if existing:
                existing["xp"] = int(existing.get("xp", 0)) + gain_xp
                existing["level"] = 1 + existing["xp"] // 50
                existing["learned_at"] = ts
                leveled_skill = dict(existing)
                is_new = False
            else:
                leveled_skill = {
                    "name": skill_name,
                    "level": 1,
                    "xp": gain_xp,
                    "learned_from": sg.get("learned_from", "team"),
                    "learned_at": ts,
                }
                ag["skills"].append(leveled_skill)
                is_new = True

            skills_awarded.append({
                "agent_id": aid,
                "skill_name": skill_name,
                "skill_level": leveled_skill["level"],
                "agent_level": ag["level"],
                "learned_from": sg.get("learned_from", "team"),
                "is_new": is_new,
                "xp": gain_xp,
            })

        if huddle.get("seed_id") and huddle["seed_id"] not in sdoc["used_local_seeds"]:
            sdoc["used_local_seeds"].append(huddle["seed_id"])

        record = {
            "id": huddle_id,
            "topic": huddle["topic"],
            "location": huddle["location"],
            "participants": huddle["participants"],
            "turns": huddle["turns"],
            "idea_created": idea_created,
            "playbook_rule_added": rule_added or rule_text,
            "skills_gained": skills_awarded,
            "source": huddle.get("source", "local"),
            "created_at": ts,
        }
        sdoc["recent_discussions"] = (sdoc["recent_discussions"] + [record])[-25:]
        sdoc["updated_at"] = ts

    # Notify studio state bus so connected UI clients see the latest huddle metadata
    state_manager.set_studio_meta(
        last_huddle_id=record["id"],
        last_huddle_topic=record["topic"],
    )
    return record


def _remap_seed_to_idle(seed: dict[str, Any], idle_pool: list[str]) -> dict[str, Any]:
    """Ensure a local seed never pulls a WORKING agent by remapping busy speakers onto idle staff."""
    kept = [p for p in seed.get("participants", []) if p in idle_pool]
    spare = [p for p in idle_pool if p not in kept]
    mapping: dict[str, str] = {}
    participants: list[str] = []

    for orig in seed.get("participants", []):
        if orig in idle_pool:
            target = orig
        elif spare:
            target = spare.pop(0)
        elif kept:
            target = kept[0]
        else:
            target = idle_pool[len(participants) % len(idle_pool)]
        mapping[orig] = target
        if target not in participants:
            participants.append(target)

    while len(participants) < 2 and spare:
        participants.append(spare.pop(0))

    cloned = json.loads(json.dumps(seed))
    cloned["participants"] = participants
    cloned["turns"] = [
        {"speaker": mapping.get(t["speaker"], participants[0]), "text": t["text"]}
        for t in cloned.get("turns", [])
    ]
    for sg in cloned.get("skill_gains", []):
        sg["agent_id"] = mapping.get(sg.get("agent_id", ""), participants[0])
        sg["learned_from"] = mapping.get(sg.get("learned_from", ""), participants[-1])
    return cloned


def run_huddle(
    topic: Optional[str] = None,
    participants: Optional[list[str]] = None,
    location: Optional[str] = None,
) -> dict[str, Any]:
    """Generate and persist a multi-agent discussion huddle (never interrupting WORKING agents)."""
    office_state = state_manager.get_state()
    busy_ids = {
        aid
        for aid, ag in (office_state.get("agents") or {}).items()
        if str(ag.get("status", "IDLE")).upper() == "WORKING"
    }
    idle_pool = [aid for aid in AGENT_IDS if aid not in busy_ids]
    if len(idle_pool) < 2:
        raise ValueError("Not enough idle agents available for a huddle right now.")

    requested = [p.lower() for p in (participants or []) if p.lower() in AGENT_IDS]
    valid_participants = [p for p in requested if p in idle_pool]
    loc = location if location in HUDDLE_LOCATIONS else None

    skills_doc = get_skills_doc()
    used_seeds = set(skills_doc.get("used_local_seeds", []))

    # Pick participants if caller didn't supply 2+ available teammates
    if len(valid_participants) < 2:
        if topic:
            sample_count = min(3, len(idle_pool))
            valid_participants = random.sample(idle_pool, sample_count)
        else:
            # Prefer unused curated seeds where everyone is currently idle/free
            idle_set = set(idle_pool)
            eligible = [s for s in LOCAL_HUDDLE_SEEDS if set(s["participants"]).issubset(idle_set)]
            unused_eligible = [s for s in eligible if s["seed_id"] not in used_seeds]
            if unused_eligible or eligible:
                chosen_seed = random.choice(unused_eligible or eligible)
            else:
                unused_all = [s for s in LOCAL_HUDDLE_SEEDS if s["seed_id"] not in used_seeds]
                chosen_seed = _remap_seed_to_idle(random.choice(unused_all or LOCAL_HUDDLE_SEEDS), idle_pool)
            valid_participants = list(chosen_seed["participants"])
            loc = loc or chosen_seed["location"]
            gem = _try_gemini_huddle(topic, valid_participants, loc)
            if gem:
                return _persist_huddle_outcomes(gem)
            seeded = dict(chosen_seed, location=loc, source="local")
            return _persist_huddle_outcomes(seeded)

    loc = loc or random.choice(HUDDLE_LOCATIONS)

    # Try Gemini 2.5 Flash first if key is configured
    gem = _try_gemini_huddle(topic, valid_participants, loc)
    if gem:
        return _persist_huddle_outcomes(gem)

    if topic:
        local_huddle = _build_custom_local_huddle(topic, valid_participants, loc)
    else:
        idle_set = set(idle_pool)
        eligible = [s for s in LOCAL_HUDDLE_SEEDS if set(s["participants"]).issubset(idle_set)]
        unused_eligible = [s for s in eligible if s["seed_id"] not in used_seeds]
        if unused_eligible or eligible:
            chosen_seed = random.choice(unused_eligible or eligible)
        else:
            unused_all = [s for s in LOCAL_HUDDLE_SEEDS if s["seed_id"] not in used_seeds]
            chosen_seed = _remap_seed_to_idle(random.choice(unused_all or LOCAL_HUDDLE_SEEDS), idle_pool)
        local_huddle = dict(chosen_seed, location=loc, source="local")

    return _persist_huddle_outcomes(local_huddle)
