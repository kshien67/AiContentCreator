# Simmer & Cut Studio

Local-first, autonomous AI cooking Instagram Reels agency built with **Python 3.12**, **FastAPI**, and a **Gather.town-style 2D Top-Down Pixel-Art Virtual Office** (**React + HTML5 Pixel Canvas**).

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
│   └── state_manager.py          # Process-safe atomic state bus (state/office_state.json)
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
│   ├── creative_playbook.json    # Self-updating editorial rules learned from IG metrics
│   └── analytics_log.json        # Historical 24h & 7d Reel performance records
├── office-ui/                    # Vite + React + Three.js 3D Isometric Cutaway Studio
├── scripts/
│   ├── start_office.ps1          # One-command launcher for FastAPI + 3D Virtual Office
│   └── install_sidecar.ps1       # Installs .antigravity/sidecar.json into global Antigravity config
├── api_server.py                 # FastAPI WebSocket (/ws/state) + Studio Intake REST server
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

### 2. Launch the 3D Virtual Office

Production single-port mode (`http://127.0.0.1:8765`):

```powershell
.\scripts\start_office.ps1
```

Or hot-reload development mode (FastAPI on `:8765` + Vite HMR on `http://localhost:5173`):

```powershell
.\scripts\start_office.ps1 -Dev
```

#### Virtual Office Highlights
- **Gather.town 2D Top-Down Pixel-Art Studio**: Warm hardwood plank floor, dark patterned department carpet pods, central checkered-tile Coffee Cafe, pink cherry blossom tree, outdoor grass & sparkling river courtyard nook, hex-tile Briefing Boardroom with glowing center display, and ping-pong/foosball corner.
- **Walkable Producer Avatar + 5 Animated AI Agents**: Walk around with **WASD / Arrow keys** or **Click-to-Walk**, trigger Gather proximity spotlights near any desk, and watch agents type at dual monitors, stroll to the Coffee Cafe when `IDLE`, celebrate `DONE`, or raise pulsing red `[✕]` alert bubbles on `ERROR`.
- **Live Top Desk-Cam Cards & Dark-Navy Gather Sidebar**: Collapsible webcam-style pixel portrait cards with corner sprite stickers, bottom Gather player dock & minimap, and a live **Studio Chat** drawer supporting `/idea`, `/creator`, and `/demo` slash commands synced directly with `config/*.json`.
- **FFmpeg Performance Guardrail**: Lightweight 2D pixel canvas locked to **30 FPS**; automatically enters **Low-Power Mode** (pauses water sparkles, cherry blossom petals, and coffee steam, drops DPR to `1`, slows desk-cam refresh) whenever Devon is `WORKING`.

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
- [x] **Phase 5** — Aesthetic 3D Isometric Cutaway Virtual Office (`api_server.py` + `office-ui/`)
- [ ] **Phase 2** — Two-Way Telegram Bot & Elena (Researcher + Learning Engine)
- [ ] **Phase 3** — Production Floor: Marcus (Director), Devon (FFmpeg Editor) & Chloe (Art Director)
- [ ] **Phase 4** — Maya (Pre-Flight QA Gate, R2 + IG Graph Auto-Publisher) & `orchestrator.py`
