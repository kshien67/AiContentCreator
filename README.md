# Simmer & Cut Studio

Local-first, autonomous AI cooking Instagram Reels agency built with **Python 3.12**, **FastAPI**, and a **Gather.town-style 2D Pixel-Art Virtual Office** adapted from open-source [**SkyOffice**](https://github.com/kevinshen56714/SkyOffice) (**Phaser 3 + React + MUI + Custom 5-Department Tiled Map & LimeZu Pixel Tilesets**).

---

## Studio Roster

| Agent | Role | Department Zone | Responsibility |
|---|---|---|---|
| **Elena** | Head of Research & Strategy | Research Library | Scrapes reference creator watchlist (`yt-dlp`), turns cooking ideas into hook blueprints, runs daily Playbook Learning Loop |
| **Marcus** | Creative Director | Screening Room | Reviews raw footage via Gemini Multimodal, enforces 0.5s sensory payoff hook rule, outputs `edl.json` |
| **Devon** | Senior Video Editor | Editing Bay | Renders `edl.json` via FFmpeg + `faster-whisper`, micro-zooms tripod clips, ducks BGM, burns grid-safe `.ass` captions |
| **Chloe** | Art Director | Design Studio | Filters motion blur via OpenCV Laplacian variance, selects peak appetite frame, exports `1080x1080`-safe `cover.jpg` |
| **Maya** | Social Media & Ops Manager | Growth & Ops Desk | Writes SEO captions, runs Pre-Flight QA Gate, auto-publishes via Cloudflare R2 + Meta Graph API, syncs IG Insights |

---

## Workspace Structure

```text
├── .antigravity/
│   └── sidecar.json              # Daily 09:00 Asia/Kuala_Lumpur scheduled learning sync
├── agents/
│   ├── director.py               # Agent 2 (Marcus): OpenCV + Vision EDL director (0.5s sensory rule)
│   ├── editor.py                 # Agent 3 (Devon): FFmpeg + faster-whisper deterministic 1080x1920 renderer
│   ├── researcher.py             # Agent 1 (Elena): yt-dlp + OpenCV + Gemini Vision research, blueprints & retrospective
│   ├── state_manager.py          # Process-safe atomic state bus (state/office_state.json)
│   ├── studio_discussions.py     # Hybrid Gemini 2.5 Flash + local agent huddles & skill XP engine
│   └── thumbnailer.py            # Agent 4 (Chloe): Laplacian blur filter + center 1080x1080-safe cover.jpg
├── comms/
│   └── telegram_bot.py           # Two-way Telegram bot (Single Live Status Board + /creator, /idea, /scan, /series)
├── config/
│   ├── settings.yaml.example     # Template for API keys, Telegram, IG Graph & R2 settings
│   ├── agent_skill_bindings.json # Per-agent marketing & design SKILL.md bindings
│   ├── creators_watchlist.json   # Dynamic creator watchlist (Office UI, Telegram, or manual edit)
│   ├── my_ideas.json             # Queued cooking ideas (auto-categorized: quick_meal | budget | series_story)
│   └── series_state.json         # Persistent multi-episode challenge tracker
├── core/
│   ├── intake.py                 # Unified deduplicating intake for creators & ideas
│   ├── jsonstore.py              # Cross-process FileLock + atomic temp-file JSON writer
│   ├── llm_client.py             # Unified LLM router (Gemini / Ollama / LM Studio / offline) + full SKILL.md injection
│   ├── media.py                  # FFmpeg resolution (PATH + imageio-ffmpeg) & OpenCV/audio probing
│   ├── paths.py                  # Canonical studio paths (override via SIMMER_ROOT)
│   ├── schemas.py                # Pydantic v2 contracts for shared JSON documents
│   ├── settings.py               # YAML loader + SIMMER__<SECTION>__<KEY> env overrides
│   └── skill_loader.py           # Loads bound SKILL.md playbooks + .agents/product-marketing.md into prompts
├── memory/
│   ├── hook_library.json         # Weighted hook & pacing templates
│   ├── creative_playbook.json    # Self-updating editorial rules learned from IG metrics & huddles
│   ├── agent_skills.json         # Persistent agent levels, XP, learned skills & huddle transcripts
│   └── analytics_log.json        # Historical 24h & 7d Reel performance records
├── office-ui/                    # Phaser 3 + React + MUI SkyOffice Virtual Studio (with AtmosphereFX)
├── scripts/
│   ├── create_sample_project.py  # Generates synthetic 3-clip project in inbox/sample_honey_garlic_chicken/
│   ├── generate_skyoffice_map.py # Generates the custom 46x34 5-department Tiled map.json
│   ├── start_office.ps1          # One-command launcher for FastAPI + Virtual Office
│   └── install_sidecar.ps1       # Installs .antigravity/sidecar.json into global Antigravity config
├── api_server.py                 # FastAPI WebSocket (/ws/state), Intake & Huddle/Skills REST API
└── tests/                        # Pytest suite (state concurrency, intake, configs, API & WebSocket)
```

---

## Quick Start

### 1. Python Environment

```powershell
uv venv --python 3.12 .venv
uv pip install -r requirements.txt --python .venv\Scripts\python.exe
Copy-Item config\settings.yaml.example config\settings.yaml
```

 Fill in your keys in `config/settings.yaml` (git-ignored) or export `SIMMER__<SECTION>__<KEY>` environment variables.

### 2. Launch the Virtual Office

Production single-port mode (`http://127.0.0.1:8765`):

```powershell
.\scripts\start_office.ps1
```

Or hot-reload development mode (FastAPI on `:8765` + Vite HMR on `http://localhost:5173`):

```powershell
.\scripts\start_office.ps1 -Dev
```

#### Virtual Office Highlights (SkyOffice Phaser 3 Edition)
- **Authentic Pixel-Art Tiled Office (`46 x 34` tiles)**: Built from SkyOffice's Phaser 3 engine, real LimeZu `Modern_Office` / `FloorAndGround` / `Generic` / `Basement` PNG tilesets, animated 4-directional RPG character spritesheets (`adam`, `ash`, `lucy`, `nancy`), and animated parallax Day/Night pixel sky clouds.
- **Warm Golden-Hour Lighting, Shadows & Motion (`AtmosphereFX.ts`)**: Diagonal golden-hour window sunbeams, sunlit floating dust motes, soft oval contact shadows grounded under every character, wall ambient-occlusion bands, active monitor cyan glows, coffee-machine steam wisps, subtle footstep dust puffs, and a Cozy Warm-Lamp Night Mode with twilight multiply tint + 11 flickering Edison warm lamp pools.
- **Autonomous Agent Movement, Discussions & Skill Learning**: Idle agents naturally roam the Central Coffee Atrium and automatically gather in the Coffee Atrium or Briefing Boardroom to hold multi-turn brainstorms (or trigger on demand via **Start Huddle**, the **Huddles & Learning** whiteboard tab, or `/discuss [topic]` in chat). Uses **Gemini 2.5 Flash** when configured with a rich built-in Simmer & Cut Studio fallback, automatically saving new ideas to `config/my_ideas.json`, appending production rules to `memory/creative_playbook.json`, and leveling up agent XP & skills in `memory/agent_skills.json`.
- **Razor-Sharp In-World Typography (`WorldOverlay.tsx` + `OverlayBridge.ts`)**: All room plaques, clickable agent nameplates, warm huddle speech bubbles, keyboard keycap prompts (`Press E` / `Press R`), monitor status badges, and floating `+XP` toasts render in a native ClearType HTML/DOM screen-space overlay locked to integer pixel transforms—staying razor-sharp at every zoom level (0.65× to 2.25×).
- **Custom 5-Department Floor Plan & Enriched Atrium**: Dedicated rooms sized for **Elena** (Research Library), **Marcus** (Screening Room), **Devon** (Editing Bay with primary + render-node rigs), **Chloe** (Design Studio), **Maya** (Growth & Social Ops), plus a **Briefing Boardroom** and a full-width **Central Coffee & Pool Atrium** with three inlaid lounge rugs, sofa/coffee table huddle seating, espresso corner, flanking plants, and personal-space separation so agents never overlap (`scripts/generate_skyoffice_map.py`).
- **Warm Espresso Culinary Studio HUD, Motion & Opt-In SFX**: Styled in a cohesive Warm Espresso & Cast-Iron Studio palette (`Bricolage Grotesque` display + `Plus Jakarta Sans` UI) with interruptible sliding drawer transitions, GPU-animated tab pills, origin-scaled popovers, tactile press physics, and a muted-by-default Web Audio sound toggle (`StudioSfx.ts`). Walk with **WASD / Arrow keys**, press **`E`** to sit on any chair, press **`R`** at any agent computer to inspect their **Workstation Console & Skills** (`ComputerDialog`) or at any whiteboard to open **Studio Intake, Huddles & Playbook** (`WhiteboardDialog`), toggle the collapsible left **Chat & Huddles Drawer** (`Enter` / `ESC`) to run `/discuss`, `/idea`, `/creator`, and `/demo`, or use the centered bottom **Producer Dock** for instant Huddles, Day/Night lighting, Studio SFX, Fit Studio, and Floor Simulation.
- **FFmpeg Performance Guardrail**: Phaser locked to **30 FPS**; automatically pauses dust motes, steam wisps, footstep puffs, and parallax cloud animations (**Low-Power Mode**) whenever `office_state.json` reports Devon is `WORKING` (and respects `prefers-reduced-motion`).

### 3. Elena Research Scan & Two-Way Telegram Bot (Phase 2)

```powershell
# Run Elena's creator scan + idea blueprinting + Playbook retrospective (add --dry-run for offline test)
.venv\Scripts\python.exe -m agents.researcher --scan --dry-run

# Preview the Live Floor Status Board locally without a Telegram token
.venv\Scripts\python.exe -m comms.telegram_bot --preview-board

# Launch the two-way Telegram bot (requires telegram.bot_token + telegram.chat_id in config/settings.yaml)
.venv\Scripts\python.exe -m comms.telegram_bot
```

### 4. Production Floor — Marcus, Devon & Chloe (Phase 3)

```powershell
# Optional: generate a synthetic 3-clip cooking project in inbox/sample_honey_garlic_chicken/
.venv\Scripts\python.exe scripts\create_sample_project.py

# Step 1: Marcus creates validated workspace/<project>/edl.json
.venv\Scripts\python.exe -m agents.director sample_honey_garlic_chicken --dry-run

# Step 2: Devon validates FFmpeg plan (--dry-run) or renders output/<project>/final_reel.mp4
.venv\Scripts\python.exe -m agents.editor sample_honey_garlic_chicken --dry-run
.venv\Scripts\python.exe -m agents.editor sample_honey_garlic_chicken --no-whisper

# Step 3: Chloe selects sharpest appetite frame & exports 1080x1080-safe output/<project>/cover.jpg
.venv\Scripts\python.exe -m agents.thumbnailer sample_honey_garlic_chicken --dry-run
```

### 5. CLI State Bus & Tests

```powershell
# Inspect or drive live floor state from the terminal
.venv\Scripts\python.exe -m agents.state_manager init
.venv\Scripts\python.exe -m agents.state_manager set devon WORKING "Rendering final_reel.mp4" 65
.venv\Scripts\python.exe -m agents.state_manager show

# Run test suite
.venv\Scripts\python.exe -m pytest -q
```

---

## Installed Agent Skills & Plugins

This studio workflow uses the following global Antigravity skills and plugins for visual design, UI motion, and engineering rigor:

| Skill / Plugin | Source | Location / Install Method | Purpose |
|---|---|---|---|
| **UI/UX Pro Max** (`ui-ux-pro-max`) | [nextlevelbuilder/ui-ux-pro-max-skill](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) | `~/.gemini/config/skills/ui-ux-pro-max/SKILL.md` | Design system intelligence, color palettes, typography pairings, contrast & accessibility guidelines |
| **FrontendDesign** (`frontend-design`) | [anthropics/skills](https://github.com/anthropics/skills/tree/main/skills/frontend-design) | `~/.gemini/config/skills/frontend-design/SKILL.md` | Distinctive, non-templated visual direction, layout hierarchy, and intentional typography |
| **UIAnimation** (`ui-animation`) | [mblode/agent-skills](https://github.com/mblode/agent-skills/tree/main/skills/ui-animation) | `~/.gemini/config/skills/ui-animation/SKILL.md` | Spring physics, easing curves, micro-interactions, motion performance, and reduced-motion discipline |
| **Superpowers** (`using-superpowers`, `systematic-debugging`, `verification-before-completion`, `requesting-code-review`, etc.) | [obra/superpowers](https://github.com/obra/superpowers) | `~/.gemini/config/skills/` (15 skills) | Brainstorming, structured implementation planning, TDD, systematic debugging, code review & completion verification |
| **GetShitDone** (`gsd-health`, `gsd-code-review`, `gsd-debug`, `gsd-add-tests`, `gsd-audit-uat`, `gsd-forensics`, `gsd-verify-work`, `gsd-help`) | [open-gsd/gsd-core](https://github.com/gsd-build/get-shit-done) | `~/.gemini/config/skills/` (8 GSD skills) | Codebase health auditing, security/bug review, UAT audit & post-mortem debugging |
| **Playwright Skill** (`playwright-skill`) | [lackeyjb/playwright-skill](https://github.com/lackeyjb/playwright-skill) | `~/.gemini/config/skills/playwright-skill/SKILL.md` | Live browser E2E checks, layout/overflow inspection, console & failed-request verification |
| **WebappTesting** (`webapp-testing`) | [anthropics/skills](https://github.com/anthropics/skills/tree/main/skills/webapp-testing) | `~/.gemini/config/skills/webapp-testing/SKILL.md` | Automated live web app QA verification against the running FastAPI + Phaser 3 Virtual Office |
| **Content Strategy** (`content-strategy`) | [coreyhaines31/marketingskills](https://github.com/coreyhaines31/marketingskills) | `~/.gemini/config/skills/content-strategy/SKILL.md` | **Elena (Primary)**, Marcus (Shared) — Topic clusters, series arcs, editorial calendars |
| **Marketing Psychology** (`marketing-psychology`) | [coreyhaines31/marketingskills](https://github.com/coreyhaines31/marketingskills) | `~/.gemini/config/skills/marketing-psychology/SKILL.md` | **Elena (Primary)**, Marcus (Shared) — Behavioral hooks, curiosity gaps, anchoring, save/share triggers |
| **Pricing Strategy** (`pricing`) | [coreyhaines31/marketingskills](https://github.com/coreyhaines31/marketingskills) | `~/.gemini/config/skills/pricing/SKILL.md` | **Elena (Primary)** — RM cost-per-serving framing and meal-vs-delivery value anchoring |
| **A/B Testing** (`ab-testing`) | [coreyhaines31/marketingskills](https://github.com/coreyhaines31/marketingskills) | `~/.gemini/config/skills/ab-testing/SKILL.md` | **Elena (Primary)**, Chloe (Shared) — Hook/pacing/cover experiments against rolling 10-post baselines |
| **Copywriting** (`copywriting`) | [coreyhaines31/marketingskills](https://github.com/coreyhaines31/marketingskills) | `~/.gemini/config/skills/copywriting/SKILL.md` | **Maya (Primary)**, Chloe (Shared) — Concrete IG captions, save-trigger CTAs, and 3–5 word cover headlines |
| **SEO Audit** (`seo-audit`) | [coreyhaines31/marketingskills](https://github.com/coreyhaines31/marketingskills) | `~/.gemini/config/skills/seo-audit/SKILL.md` | **Maya (Primary)** — Social search keyword alignment, hashtag hygiene, and reach diagnostics |
| **AI SEO** (`ai-seo`) | [coreyhaines31/marketingskills](https://github.com/coreyhaines31/marketingskills) | `~/.gemini/config/skills/ai-seo/SKILL.md` | **Maya (Primary)** — Structured entity clarity for AI answers and discovery search |
| **Programmatic SEO** (`programmatic-seo`) | [coreyhaines31/marketingskills](https://github.com/coreyhaines31/marketingskills) | `~/.gemini/config/skills/programmatic-seo/SKILL.md` | **Maya (Primary)** — Scalable templated recipe series (`RM[X] [Dish] in [Y] Min`) without thin repetition |

> Shared studio positioning lives in [`.agents/product-marketing.md`](.agents/product-marketing.md); per-agent runtime bindings live in [`config/agent_skill_bindings.json`](config/agent_skill_bindings.json) and are loaded via [`core/skill_loader.py`](core/skill_loader.py) + displayed on each agent's Virtual Office workstation console.

---

## Build Roadmap

- [x] **Phase 1** — Studio Scaffold, Configs, Atomic State Bus & Antigravity Sidecar
- [x] **Phase 2** — Two-Way Telegram Bot (`comms/telegram_bot.py`) & Elena Research/Learning Engine (`agents/researcher.py`)
- [x] **Phase 3** — Production Floor: Marcus (`agents/director.py`), Devon (`agents/editor.py`) & Chloe (`agents/thumbnailer.py`)
- [x] **Phase 5** — SkyOffice Phaser 3 Virtual Office with Warm Lighting, Shadows & Autonomous Agent Discussions (`api_server.py` + `office-ui/`)
- [ ] **Phase 4** — Maya (Pre-Flight QA Gate, R2 + IG Graph Auto-Publisher) & `orchestrator.py`
