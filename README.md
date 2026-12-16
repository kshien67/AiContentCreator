# Simmer & Cut Studio

Local-first, autonomous AI cooking Instagram Reels agency built with **Python 3.12**, **FastAPI**, and a **Gather.town-style 2D Pixel-Art Virtual Office** adapted from open-source [**SkyOffice**](https://github.com/kevinshen56714/SkyOffice) (**Phaser 3 + React + MUI + Custom 5-Department Tiled Map & LimeZu Pixel Tilesets**).

> **New here?** Read the step-by-step **[User Guide (`USER_GUIDE.md`)](USER_GUIDE.md)** with end-to-end Mermaid workflow diagrams, a 5-minute offline test drive, and a full real-world Reel walkthrough.

---

## Studio Roster

| Agent | Role | Department Zone | Responsibility |
|---|---|---|---|
| **Elena** | Head of Research & Strategy | Research Library | Scrapes reference creator watchlist (`yt-dlp`), turns cooking ideas into hook blueprints, runs daily Playbook Learning Loop |
| **Marcus** | Creative Director | Screening Room | Reviews raw footage via Gemini Multimodal, enforces 0.5s sensory payoff hook rule, outputs `edl.json` |
| **Devon** | Senior Video Editor | Editing Bay | Renders `edl.json` via FFmpeg + `faster-whisper`, micro-zooms tripod clips, ducks BGM, burns word-by-word karaoke or classic `.ass` captions, supports optional offline TTS voiceover (`tts_bgm`) |
| **Chloe** | Art Director | Design Studio | Filters motion blur via OpenCV Laplacian variance, selects peak appetite frame, exports `1080x1080`-safe **A/B cover variants** (`cover_a.jpg` / `cover_b.jpg` -> `cover.jpg`) |
| **Maya** | Social Media & Ops Manager | Growth & Ops Desk | Writes SEO captions, runs Pre-Flight QA Gate, auto-publishes via Cloudflare R2 + Meta Graph API, syncs IG Insights |

---

## Workspace Structure

```text
├── .antigravity/
│   └── sidecar.json              # Daily 09:00 Asia/Kuala_Lumpur scheduled learning sync
├── agents/
│   ├── director.py               # Agent 2 (Marcus): OpenCV + Vision EDL director (0.5s sensory rule)
│   ├── editor.py                 # Agent 3 (Devon): FFmpeg + faster-whisper deterministic 1080x1920 renderer
│   ├── publisher.py              # Agent 5 (Maya): Pre-Flight QA Gate, R2/Supabase upload, IG Reels publisher & Insights sync
│   ├── researcher.py             # Agent 1 (Elena): yt-dlp + OpenCV + Gemini Vision research, blueprints & retrospective
│   ├── state_manager.py          # Process-safe atomic state bus (state/office_state.json)
│   ├── studio_discussions.py     # Hybrid Gemini 2.5 Flash + local agent huddles & skill XP engine
│   └── thumbnailer.py            # Agent 4 (Chloe): Laplacian blur filter + center 1080x1080-safe cover.jpg
├── comms/
│   └── telegram_bot.py           # Two-way Telegram bot (Single Live Status Board + /creator, /idea, /scan, /series)
├── config/
│   ├── settings.yaml.example     # Template for API keys, Telegram, IG Graph & R2 settings
│   ├── agent_skill_bindings.json # Per-agent marketing & design SKILL.md bindings
│   ├── brand_kit.json            # Phase 7D Brand Kit presets, caption/pill colors, watermark, SFX & beat-sync
│   ├── creators_watchlist.json   # Dynamic creator watchlist (Office UI, Telegram, or manual edit)
│   ├── content_calendar.json     # Phase 7B 14-day content calendar slots
│   ├── my_ideas.json             # Queued cooking ideas (auto-categorized: quick_meal | budget | series_story)
│   └── series_state.json         # Persistent multi-episode challenge tracker
├── core/
│   ├── brand_kit.py              # Phase 7D Brand Kit preset manager, font/color/watermark/SFX/beat-sync settings
│   ├── content_calendar.py       # Phase 7B calendar slot planner & staged_publish sync
│   ├── distribution.py           # Phase 7C Multi-platform distributor (Instagram, YouTube Shorts, TikTok)
│   ├── intake.py                 # Unified deduplicating intake for creators & ideas
│   ├── jsonstore.py              # Cross-process FileLock + atomic temp-file JSON writer
│   ├── llm_client.py             # Unified LLM router (Gemini / Ollama / LM Studio / offline) + full SKILL.md injection
│   ├── media.py                  # FFmpeg resolution (PATH + imageio-ffmpeg) & OpenCV/audio probing
│   ├── n8n_bridge.py             # Phase 8 signed outbound/inbound n8n workflow bridge & health probe
│   ├── paths.py                  # Canonical studio paths (override via SIMMER_ROOT)
│   ├── schemas.py                # Pydantic v2 contracts for shared JSON documents
│   ├── settings.py               # YAML loader + SIMMER__<SECTION>__<KEY> env overrides
│   ├── skill_loader.py           # Loads bound SKILL.md playbooks + .agents/product-marketing.md into prompts
│   └── studio_review.py          # Phase 6A Review Hub media resolver, Hook/Playbook analytics & System Doctor
├── integrations/
│   └── n8n/                      # 4 importable n8n workflow JSONs (event router, daily sync, scheduler, ingest) + README.md
├── memory/
│   ├── hook_library.json         # Weighted hook & pacing templates
│   ├── creative_playbook.json    # Self-updating editorial rules learned from IG metrics & huddles
│   ├── agent_skills.json         # Persistent agent levels, XP, learned skills & huddle transcripts
│   └── analytics_log.json        # Historical 24h & 7d Reel performance records
├── office-ui/                    # Phaser 3 + React + MUI SkyOffice Virtual Studio (with AtmosphereFX)
│   └── src/components/BrandKitPanel.tsx  # Phase 7D Brand Kit & audio polish editor in Review Hub
├── scripts/
│   ├── create_sample_project.py  # Generates synthetic 3-clip project in inbox/sample_honey_garlic_chicken/
│   ├── generate_skyoffice_map.py # Generates the custom 58x34 5-department + East Wing Tiled map.json
│   ├── setup_wizard.py           # Phase 6C guided config/settings.yaml setup wizard & --check System Doctor
│   ├── start_n8n.ps1             # Phase 8 local Node.js/npx n8n launcher (stores data in .n8n-data/, zero Docker)
│   ├── start_office.ps1          # One-command launcher for FastAPI + Virtual Office
│   ├── start_studio.ps1          # Phase 6C turnkey launcher (Virtual Office + Inbox Watcher + Telegram Bot [+ -WithN8n])
│   └── install_sidecar.ps1       # Installs .antigravity/sidecar.json into global Antigravity config
├── api_server.py                 # FastAPI WebSocket (/ws/state), Intake, Pipeline Trigger & Huddle/Skills REST API
├── orchestrator.py               # Master Orchestrator (inbox watcher, full pipeline runner & --daily-sync)
├── USER_GUIDE.md                 # Beginner's Playbook, Workflow Diagrams, Examples & Troubleshooting
└── tests/                        # Pytest suite (Phases 1-7B, intake, security, API, WebSocket & audit regressions)
```

---

## Quick Start

### 1. Python Environment & Setup Wizard

```powershell
uv venv --python 3.12 .venv
uv pip install -r requirements.txt --python .venv\Scripts\python.exe

# Guided setup wizard (writes config/settings.yaml atomically & checks dependencies)
.venv\Scripts\python.exe scripts\setup_wizard.py

# Or check studio readiness anytime without modifying files
.venv\Scripts\python.exe scripts\setup_wizard.py --check
```

 Or copy `config/settings.yaml.example` to `config/settings.yaml` (git-ignored) / export `SIMMER__<SECTION>__<KEY>` environment variables.

### 2. Launch Full Turnkey Studio (Recommended) or Virtual Office Only

All-in-one supervised launcher (**Virtual Office API + Inbox Watcher + Two-Way Telegram Bot** if configured, with rotating logs in `logs/` and auto-restart backoff):

```powershell
.\scripts\start_studio.ps1
# Useful flags: -Rebuild -DryRun -NoWhisper -NoTelegram -NoWatcher -WithN8n -OpenBrowser
```

Optional local **n8n Workflow Bridge** (Node.js/npx only, zero Docker; stores SQLite state in git-ignored `.n8n-data/`):

```powershell
.\scripts\start_n8n.ps1
```

Virtual Office only (`http://127.0.0.1:8765`), or hot-reload dev mode (FastAPI `:8765` + Vite `:5173`):

```powershell
.\scripts\start_office.ps1
```

Or hot-reload development mode (FastAPI on `:8765` + Vite HMR on `http://localhost:5173`):

```powershell
.\scripts\start_office.ps1 -Dev
```

#### Virtual Office Highlights (SkyOffice Phaser 3 Edition)
- **Seam-Free Pixel-Art Tiled Office (`58 x 34` tiles)**: Built from SkyOffice's Phaser 3 engine, real LimeZu `Modern_Office` / `FloorAndGround` / `Generic` / `Basement` PNG tilesets with **1px extruded tilemaps** + charcoal floor foundation (eliminating WebGL subpixel seam lines at every zoom), animated 4-directional RPG agent sprites, and dual-layer Day/Night pixel clouds with twinkling night stars.
- **Observer Click-and-Drag Camera & Floor Radar (`Game.ts` + `StudioMiniMap.tsx`)**: Clean Director/Observer mode (no cluttering player avatar)—freely **click-and-drag** anywhere with smooth momentum inertia, scroll-wheel zoom toward cursor, click top-bar agent chips to follow/inspect (`Free cam` releases lock), or use the collapsible bottom-right **Floor Radar** mini-map to jump straight to any department or the East Wing.
- **Dedicated Recreation & Pantry Wing (`scripts/generate_skyoffice_map.py`)**: Expanded floorplate connecting the Central Coffee Atrium to a **Test Kitchen & Pantry** (checkered ceramic floor, subway-tile backsplash & floating spice shelf, stainless double-door fridge, butcher-block counter with sink, glowing induction wok, ramen station, espresso maker, toaster & taste-test table), an **Indoor Badminton Court**, and a **Snooker & Hoops Lounge**, each labeled by wall-mounted walnut & brass signboards.
- **Real Arcade Physics, A\* Pathfinding, 16 Fun Activities & Victory Party (`NavGrid.ts`, `StudioCat.ts`, `StudioActivities.ts`)**: All 5 agents and **Mochi** the autonomous studio cat move via an 8-directional `NavGrid` A\* pathfinder with frame-rate-independent Phaser Arcade Physics (`fixedStep: false`) and real colliders against every wall, desk, table, and teammate. Includes **Victory Party 🥂** (ballistic confetti cannons, popping champagne corks/flutes & dancing Mochi whenever Maya finishes or all 5 agents hit `DONE`), **Snooker** (felt-accurate rack break & corner-pocket sinks), **Badminton** (color-rimmed rackets with swing arcs), **Wok Pan Flip**, **Spicy Ramen Sprint**, **Burnt Toast Rescue**, **Recipe Taste-Test**, **Wet Floor Slip + Mop Cleanup**, **Paper-Ball Hoops**, **Espresso Break**, **Vending Snack Shake**, **Watering Plants**, **Whiteboard Sketch**, **360° Swivel Chair Spin**, **Late-Night Sofa Nap**, and **Petting Mochi**. Huddles never interrupt `WORKING` agents—busy teammates stay locked at their desks while idle coworkers can still chat in the lounge or boardroom.
- **3-Mood Cinematic Lighting & Live Pipeline VFX (`Background.ts` + `AtmosphereFX.ts`)**: Cycles between **Morning Daylight**, **Golden Hour Simmer**, and **Late-Night Edit Suite** via smooth `650ms` cross-fades, window sunbeams/floor bounces, 44 twinkling night stars, 13 tungsten Edison lamps, desk work floor auras, active monitor scanline shimmers, golden Bézier handoff spark arcs, SVG work progress rings, and glowing huddle floor halos.
- **Tactile Espresso HUD, 60 FPS Motion & FFmpeg Guardrail**: Runs at a smooth **60 FPS** with interruptible popovers/drawers, a GPU-translated segmented whiteboard tab bar, odometer numeric transitions, opt-in Web Audio SFX (`StudioSfx.ts`), and split Vite chunks (`phaser`, `ui-vendor`). Automatically activates **Low-Power Mode** (pausing ambient FX, particle animations, and fun activities) whenever `office_state.json` reports Devon is `WORKING` on FFmpeg (or when `prefers-reduced-motion` is enabled).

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

### 5. Maya Auto-Publisher & Master Orchestrator (Phase 4)

```powershell
# Run Maya's captioning + mandatory Pre-Flight QA Gate locally without cloud upload
.venv\Scripts\python.exe -m agents.publisher sample_honey_garlic_chicken --dry-run

# Run full 4-agent production chain (Marcus -> Devon -> Chloe -> Maya) on one inbox project
.venv\Scripts\python.exe orchestrator.py --project sample_honey_garlic_chicken --dry-run --no-whisper

# Watch inbox/ continuously for new footage drops
.venv\Scripts\python.exe orchestrator.py --watch

# Execute scheduled daily learning sync (IG Insights -> Elena Scan -> Daily Report)
.venv\Scripts\python.exe orchestrator.py --daily-sync --dry-run --non-interactive
```

### 6. CLI State Bus & Tests

```powershell
# Inspect or drive live floor state from the terminal
.venv\Scripts\python.exe -m agents.state_manager init
.venv\Scripts\python.exe -m agents.state_manager set devon WORKING "Rendering final_reel.mp4" 65
.venv\Scripts\python.exe -m agents.state_manager show

# Run test suite
.venv\Scripts\python.exe -m pytest -q
```

---

## Continue Working on Another Laptop

Follow these steps to pick up right where you left off on a new Windows (or macOS/Linux) machine.

### Prerequisites on the New Laptop
- **Git** installed and signed into GitHub (`kshien67/AiContentCreator`)
- **Python 3.12+** (recommended with [`uv`](https://docs.astral.sh/uv/) for fast virtualenvs)
- **Node.js 18+** & `npm` (to rebuild `office-ui/`)
- **Optional:** System **FFmpeg** on `PATH` (bundled `imageio-ffmpeg` works out of the box if absent), and **Ollama** (`gemma3:4b`) if running local AI without a Gemini API key

### 1. Clone the Repository & Open Workspace

```powershell
git clone https://github.com/kshien67/AiContentCreator.git simmer-and-cut-studio
Set-Location simmer-and-cut-studio
```

> Open `simmer-and-cut-studio` as your active workspace folder in Antigravity / your IDE.

### 2. Rebuild Python & Virtual Office Environments

Generated build folders (`.venv/`, `office-ui/node_modules/`, `office-ui/dist/`) are excluded from Git, so recreate them locally once:

```powershell
# Python 3.12 virtual environment + dependencies
uv venv --python 3.12 .venv
uv pip install -r requirements.txt --python .venv\Scripts\python.exe

# Optional: only needed if you want to run headless Playwright UI verification on the new laptop
.venv\Scripts\playwright.exe install chromium

# Frontend build (TypeScript + Vite + Phaser 3 bundle)
Push-Location office-ui
npm.cmd install
npm.cmd run build
Pop-Location
```

### 3. Transfer or Recreate Private Local Files (Excluded from Git for Security)

For security, secrets and large local media are **never** pushed to GitHub (see [`.gitignore`](.gitignore)):

| Local Item | How to Restore on the New Laptop |
|---|---|
| `config/settings.yaml` | Copy securely from your original laptop (USB/password manager), **or** run `Copy-Item config\settings.yaml.example config\settings.yaml` and fill in `gemini.api_key`, `telegram.bot_token`, `telegram.chat_id`, `instagram.*`, and `storage.*`. |
| `assets/bgm/` *(optional)* | Copy any background `.mp3`/`.wav` tracks you placed in `assets/bgm/` (`!assets/bgm/README.md` is already in Git). |
| `inbox/` *(optional)* | Copy raw unedited video folders if you have works-in-progress, or generate a fresh test project with `scripts\create_sample_project.py`. |
| `~/.gemini/config/skills/` *(optional)* | Copy `~/.gemini/config/skills/` from your original machine or reinstall the skills listed in the table below so Antigravity/local agents find every `SKILL.md`. |

### 4. Re-install the Daily 09:00 Scheduled Sidecar (Optional)

If you use Antigravity's unattended `09:00 Asia/Kuala_Lumpur` daily sync, run the portable installer on the new laptop (it automatically rewrites `.venv` and `SIMMER_ROOT` paths to match the new folder):

```powershell
.\scripts\install_sidecar.ps1
```

Then enable `"simmer_daily_studio_learning_sync": { "enabled": true }` under `"sidecars"` in `~/.gemini/config/config.json`.

### 5. Verify & Launch

```powershell
# 1. Confirm full test suite passes on the new laptop
.venv\Scripts\python.exe -m pytest -q

# 2. (Optional) Generate synthetic sample footage + run full 4-agent dry-run pipeline
.venv\Scripts\python.exe scripts\create_sample_project.py
.venv\Scripts\python.exe orchestrator.py --project sample_honey_garlic_chicken --dry-run --no-whisper

# 3. Launch FastAPI + Virtual Office at http://127.0.0.1:8765
.\scripts\start_office.ps1
```

### 6. Keeping Both Laptops in Sync

- **Always pulled from Git (`origin main`):** all Python agents (`agents/*.py`), orchestrator, API server, Telegram bot, `office-ui/src/` + map assets, `.agents/product-marketing.md`, `config/*.json` (`creators_watchlist.json`, `my_ideas.json`, `series_state.json`, `agent_skill_bindings.json`), `memory/*.json` (`hook_library.json`, `creative_playbook.json`, `agent_skills.json`, `analytics_log.json`), and all `tests/`.
- **Always stays machine-local (`.gitignore`):** `config/settings.yaml`, `.venv/`, `office-ui/node_modules/`, `office-ui/dist/`, `inbox/` clips, `workspace/`, `output/`, `logs/`, `state/office_state.json`, and `state/orchestrator_state.json`.

**Daily workflow when switching laptops:**

```powershell
# Before stopping on Laptop A:
git status --short
git add .
git commit -m "Sync studio progress"
git push origin main

# Before starting on Laptop B:
git pull origin main
```

> If you pulled frontend changes (`office-ui/src/`), run `Push-Location office-ui; npm.cmd run build; Pop-Location` (or `.\scripts\start_office.ps1 -Rebuild`).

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
- [x] **Phase 4** — Maya (`agents/publisher.py`: Pre-Flight QA Gate, R2/Supabase Temp Storage, IG Graph API Auto-Publisher & Insights Sync) + `orchestrator.py` & Live Virtual Office Pipeline Trigger
- [x] **Phase 6A** — Studio Control Center & Review Hub (`core/studio_review.py`, `/api/outputs`, `/api/analytics`, `/api/system/doctor`, `/api/daily-sync`, plus in-browser 9:16 Reel player, 1080×1080 cover grid check, Hook Weights chart & System Health Doctor in `office-ui/`)
- [x] **Phase 6B** — Production Floor Pro v2 (`agents/editor.py` word-by-word karaoke `.ass` captions & optional offline `tts_bgm` SAPI5 voiceover; `agents/thumbnailer.py` Chloe A/B Cover Variants `cover_a.jpg` / `cover_b.jpg` + `/api/outputs/{project}/cover-variant` one-click Review Hub switcher)
- [x] **Phase 6C** — Turnkey Operations Suite (`scripts/setup_wizard.py` guided configurator + `--check` System Doctor CLI, and `scripts/start_studio.ps1` unified supervisor launching Virtual Office + Inbox Watcher + Telegram Bot)
- [x] **Phase 7A** — In-Browser EDL & Caption Editor (`PUT /api/outputs/{project}/caption`, `GET/PUT /api/outputs/{project}/edl`, `POST /api/outputs/{project}/rerender`, plus instant caption editing, cut reordering/trims & re-render controls in `ReelReviewPanel.tsx`)
- [x] **Phase 7B** — Visual Content Calendar & Series Planner (`core/content_calendar.py`, `config/content_calendar.json`, `/api/calendar*`, and 14-day interactive scheduling & backlog drag/click board in `ContentCalendarPanel.tsx` synced with `staged_publish.json`)
- [x] **Phase 7C** — Multi-Platform Distribution (`core/distribution.py`, `POST /api/outputs/{project}/distribute`, Review Hub multi-platform publish targets for Instagram, YouTube Shorts & TikTok, plus Doctor readiness chips & `IG`/`YT`/`TT` Analytics badges)
- [x] **Phase 7D** — Brand Kit & Audio Polish (`core/brand_kit.py`, `config/brand_kit.json`, `GET/PUT /api/brand-kit`, presets, custom caption/pill colors, corner watermark, transition SFX, BGM beat-snapping & `BrandKitPanel.tsx` live preview editor)
- [x] **Phase 8** — Hybrid n8n Workflow Bridge (`core/n8n_bridge.py`, signed `X-Simmer-Signature` outbound hooks for `reel_rendered`/`qa_failed`/`reel_published`/`daily_sync_complete`, token-authenticated `/api/n8n/inbound`, 4 importable templates in `integrations/n8n/*.json`, `scripts/start_n8n.ps1`, `-WithN8n` supervisor support, `setup_wizard.py` `[6C]`, & **Analytics** tab **n8n Bridge** chip + **Test n8n Webhook** button)
