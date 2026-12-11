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
│   ├── state_manager.py          # Process-safe atomic state bus (state/office_state.json)
│   └── studio_discussions.py     # Hybrid Gemini 2.5 Flash + local agent huddles & skill XP engine
├── config/
│   ├── settings.yaml.example     # Template for API keys, Telegram, IG Graph & R2 settings
│   ├── creators_watchlist.json   # Dynamic creator watchlist (Office UI, Telegram, or manual edit)
│   ├── my_ideas.json             # Queued cooking ideas (auto-categorized: quick_meal | budget | series_story)
│   └── series_state.json         # Persistent multi-episode challenge tracker
├── core/
│   ├── intake.py                 # Unified deduplicating intake for creators & ideas
│   ├── jsonstore.py              # Cross-process FileLock + atomic temp-file JSON writer
│   ├── paths.py                  # Canonical studio paths (override via SIMMER_ROOT)
│   ├── schemas.py                # Pydantic v2 contracts for shared JSON documents
│   └── settings.py               # YAML loader + SIMMER__<SECTION>__<KEY> env overrides
├── memory/
│   ├── hook_library.json         # Weighted hook & pacing templates
│   ├── creative_playbook.json    # Self-updating editorial rules learned from IG metrics & huddles
│   ├── agent_skills.json         # Persistent agent levels, XP, learned skills & huddle transcripts
│   └── analytics_log.json        # Historical 24h & 7d Reel performance records
├── office-ui/                    # Phaser 3 + React + MUI SkyOffice Virtual Studio (with AtmosphereFX)
├── scripts/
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
- **Custom 5-Department Floor Plan**: Dedicated rooms sized for **Elena** (Research Library), **Marcus** (Screening Room), **Devon** (Editing Bay with primary + render-node rigs), **Chloe** (Design Studio), **Maya** (Growth & Social Ops), plus a **Briefing Boardroom** and a full-width **Central Coffee & Pool Atrium** (`scripts/generate_skyoffice_map.py`).
- **Interactive SkyOffice Controls & UI**: Walk with **WASD / Arrow keys**, press **`E`** to sit on any chair, press **`R`** at any agent computer to inspect their **Workstation Console & Skills** (`ComputerDialog`) or at any whiteboard to open **Studio Intake, Huddles & Playbook** (`WhiteboardDialog`), click any AI agent directly, switch avatars via `LoginDialog`, or press **`Enter`** to run `/discuss`, `/idea`, `/creator`, and `/demo` commands inside Studio Chat.
- **FFmpeg Performance Guardrail**: Phaser locked to **30 FPS**; automatically pauses dust motes, steam wisps, footstep puffs, and parallax cloud animations (**Low-Power Mode**) whenever `office_state.json` reports Devon is `WORKING` (and respects `prefers-reduced-motion`).

### 3. CLI State Bus & Tests

```powershell
# Inspect or drive live floor state from the terminal
.venv\Scripts\python.exe -m agents.state_manager init
.venv\Scripts\python.exe -m agents.state_manager set devon WORKING "Rendering final_reel.mp4" 65
.venv\Scripts\python.exe -m agents.state_manager show

# Run test suite
.venv\Scripts\python.exe -m pytest -q
```

---

## Build Roadmap

- [x] **Phase 1** — Studio Scaffold, Configs, Atomic State Bus & Antigravity Sidecar
- [x] **Phase 5** — SkyOffice Phaser 3 Virtual Office with Warm Lighting, Shadows & Autonomous Agent Discussions (`api_server.py` + `office-ui/`)
- [ ] **Phase 2** — Two-Way Telegram Bot & Elena (Researcher + Learning Engine)
- [ ] **Phase 3** — Production Floor: Marcus (Director), Devon (FFmpeg Editor) & Chloe (Art Director)
- [ ] **Phase 4** — Maya (Pre-Flight QA Gate, R2 + IG Graph Auto-Publisher) & `orchestrator.py`
