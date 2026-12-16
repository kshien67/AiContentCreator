# Simmer & Cut Studio — Beginner's User Guide

Welcome to **Simmer & Cut Studio** — your local AI cooking Instagram Reels studio. Drop raw cooking clips into a folder, control the floor from Telegram or the browser Virtual Office, review your cut & A/B covers, and let the team publish and learn from every post automatically.

> Looking for developer setup or multi-laptop sync instructions? See [`README.md`](README.md).

---

## 1. Meet Your 5-Agent Studio Team

Every agent works inside its own zone in the **Virtual Office**, reports live progress through `state/office_state.json`, and mirrors status straight to Telegram:

| Agent | Role | Studio Zone | What They Do For You | Key Outputs |
|---|---|---|---|---|
| **Elena** | Head of Research & Strategy | Research Library | Scans reference creators (`yt-dlp`), turns `/idea` prompts into hook blueprints, runs the daily `09:00` learning retrospective | `memory/hook_library.json`, `memory/creative_playbook.json` |
| **Marcus** | Creative Director | Screening Room | Reviews your raw footage, enforces the **0.5s sensory payoff hook** rule (never opens on a cold pan!), trims dead air | `workspace/<project>/edl.json` |
| **Devon** | Senior Video Editor | Editing Bay | Renders vertical `1080×1920` (30fps H.264 + AAC) via FFmpeg, micro-zooms tripod shots, mixes cooking ASMR + ducked BGM (or optional local TTS voiceover), burns grid-safe `.ass` captions (`karaoke` or `classic`) | `output/<project>/final_reel.mp4` |
| **Chloe** | Art Director | Design Studio | Filters motion blur with OpenCV Laplacian variance, scores appetizing frames, renders **Variant A & B** covers locked inside the `1080×1080` center profile-grid square | `output/<project>/cover_a.jpg`, `cover_b.jpg`, `cover.jpg` |
| **Maya** | Social Media & Ops Manager | Growth & Ops Desk | Writes SEO cooking captions + save CTAs, runs the **Pre-Flight QA Gate**, uploads via R2/Supabase, auto-publishes to Instagram, syncs 24h & 7d Insights | `output/<project>/caption.txt`, Instagram Post, `memory/analytics_log.json` |

---

## 2. End-to-End Studio Workflow

### Pipeline & Closed-Loop Learning Flow

```mermaid
flowchart LR
    U["You (Phone Telegram or Office UI)"] -->|"1. Queue /idea or /creator"| EL["Elena (Research & Strategy)"]
    U -->|"2. Drop raw clips into inbox/project/"| WA["Inbox Watcher (orchestrator.py --watch)"]
    EL -->|"Blueprint + highest-weight hook"| HL["hook_library.json & creative_playbook.json"]
    HL --> MA["Marcus (Creative Director)"]
    WA --> MA
    MA -->|"edl.json (0.5s sensory hook + cuts)"| DE["Devon (FFmpeg Editor)"]
    DE -->|"final_reel.mp4 (1080x1920, karaoke or classic)"| CH["Chloe (Art Director)"]
    CH -->|"cover_a.jpg & cover_b.jpg -> cover.jpg"| RH["Whiteboard Review Hub & 14-Day Calendar"]
    RH -->|"Edit caption/EDL, swap A/B cover, schedule or Approve"| MY["Maya (Pre-Flight QA Gate)"]
    MY -->|"QA PASSED"| IG["R2 or Supabase -> Instagram Reels API"]
    MY -->|"QA FAILED -> abort + qa_error.log"| TG["Telegram Immediate Alert"]
    IG -->|"Work Completion Report"| TG
    IG -->|"Daily 09:00 Metrics (Views, Saves, Shares, Watch)"| LY["Elena + Maya Learning Loop"]
    LY -->|"Composite score (>1.15x = +0.15 weight)"| HL
```

### Two-Way Phone + Virtual Office Control

```mermaid
sequenceDiagram
    actor Creator as You (Phone / Browser)
    participant Bot as Telegram Bot
    participant Office as Virtual Office (Whiteboard)
    participant Pipe as Production Floor

    Creator->>Bot: /idea RM8 creamy mushroom pasta
    Bot->>Office: Writes config/my_ideas.json + Elena blueprint
    Bot-->>Creator: Saved IDEA-007 (budget) + hook preview

    Creator->>Pipe: Drop clips into inbox/rm8_creamy_mushroom_pasta/
    Pipe-->>Bot: Live Status Board edits in place (3s debounce)
    Pipe-->>Office: WebSocket live progress + Low-power FFmpeg mode

    Creator->>Office: Open Whiteboard -> Review hub -> Pick Cover B & Save Caption
    Creator->>Office: Open Calendar tab -> Place Reel at 18:30 (or Approve & Publish)
    Office->>Pipe: Trigger Maya QA Gate -> R2/Supabase -> IG Graph Publish
    Pipe-->>Bot: Send Cover Photo + Work Completion Report + Live IG URL
```

---

## 3. Example 1 — 5-Minute Offline Test Drive (No API Keys Needed)

Run this **first** on any fresh machine to see the entire pipeline and Virtual Office work offline using synthetic cooking clips.

### Step 1: Check Studio Readiness
Open PowerShell inside your `simmer-and-cut-studio` folder:

```powershell
.venv\Scripts\python.exe scripts\setup_wizard.py --check
```

You should see `[OK] FFmpeg`, `[OK] Skill Library`, and `Offline Render Ready: YES`.

### Step 2: Generate a Synthetic 3-Clip Cooking Project

```powershell
.venv\Scripts\python.exe scripts\create_sample_project.py
```

This creates `inbox/sample_honey_garlic_chicken/` with 3 synthetic vertical test clips (`01_prep_overhead.mp4`, `02_sear_side_tripod.mp4`, `03_glaze_payoff_closeup.mp4`) and `brief.txt`.

### Step 3: Run Marcus → Devon → Chloe → Maya (Dry-Run Mode)

```powershell
.venv\Scripts\python.exe orchestrator.py --project sample_honey_garlic_chicken --dry-run --no-whisper
```

What happens automatically:
1. **Marcus** creates `workspace/sample_honey_garlic_chicken/edl.json` opening on the glaze payoff shot (`03_glaze_payoff_closeup.mp4`).
2. **Devon** validates the FFmpeg plan and writes Instagram-safe karaoke captions (`MarginV=520`). *(To test a real local video encode on Windows without publishing, omit `--dry-run` on `agents.editor` directly: `.venv\Scripts\python.exe -m agents.editor sample_honey_garlic_chicken --no-whisper`.)*
3. **Chloe** generates **Variant A** (`cover_a.jpg`) and **Variant B** (`cover_b.jpg`), both strictly inside the center `1080×1080` safe square.
4. **Maya** writes `caption.txt` and runs the dry-run QA gate without touching Instagram.

### Step 4: Explore Inside the Virtual Office UI

```powershell
.\scripts\start_office.ps1
```

Open **`http://127.0.0.1:8765/`** in your browser:
1. **Move around the floor**: Click-and-drag anywhere to pan, scroll to zoom, click **Badminton** on the bottom-right **Floor Map** mini-map, or click an agent chip along the top bar to follow them and open their workstation console.
2. **Open the Studio Whiteboard** (bottom dock icon):
   - Go to **Review hub**: preview the `9:16` Reel, toggle **`1080×1080 grid`** on the cover to verify safe framing, click **Variant B** -> **Set Variant B as Active Cover** to test instant A/B cover swapping, tweak the **IG Caption** and click **Save Caption**, or click **Edit EDL & Re-render** to adjust cut trims and karaoke cues.
   - Go to **Calendar**: click any unscheduled Reel or queued idea on the left and click a day cell in the 14-day grid to assign an `18:30` post slot.
   - Go to **Analytics**: view your top-weighted templates in `hook_library.json` and live readiness in **System Health Doctor**.

---

## 4. Example 2 — Full Real-World Reel Walkthrough ("RM8 Creamy Mushroom Pasta")

Follow this workflow once you are ready to publish real Reels to Instagram.

### Step 1: One-Time Credential Setup
Run the interactive setup wizard (writes `config/settings.yaml` safely and masks existing keys):

```powershell
.venv\Scripts\python.exe scripts\setup_wizard.py
```

Fill in the sections you plan to use:
1. **Studio & Production Mode**: keep `asmr_bgm` (or try `tts_bgm` for offline Windows narration), `karaoke` captions, and `scheduled` / `approval` / `immediate` publish window.
2. **AI Brain**: paste a free Gemini API key (`gemini.api_key`), or pick `ollama` (`gemma3:4b`) / `lmstudio` to run AI offline.
3. **Telegram Bot** *(optional)*: paste your `@BotFather` token and numeric `chat_id` (from `@userinfobot`).
4. **Media Bucket**: enter Cloudflare R2 or Supabase Storage credentials (Instagram's API fetches your `.mp4` and `.jpg` from a temporary HTTPS URL, then Maya deletes the temp upload immediately after publish).
5. **Instagram Graph API**: enter your Business/Creator `ig_user_id` and long-lived `access_token`.

Optional: enable automatic **09:00 Asia/Kuala_Lumpur** daily learning sync:

```powershell
.\scripts\install_sidecar.ps1
```

### Step 2: Queue Your Idea (Telegram or Whiteboard)
Send on Telegram:

```text
/idea RM8 creamy mushroom pasta for lazy weeknights
```

- Elena assigns an ID (e.g. `IDEA-007`), categorizes it as `budget`, extracts `RM8`, pairs it with your highest-weighted proven hook template, and replies with the hook blueprint.
- *(Tip: Add reference cooking creators anytime via `/creator https://www.instagram.com/somecook/ Fast overhead transitions` or the **Creators** tab in the Whiteboard.)*

### Step 3: Film & Drop Raw Clips into `inbox/`
Create a folder named for your dish (use lowercase letters, numbers, and underscores):

```text
inbox/rm8_creamy_mushroom_pasta/
  01_prep_chop.mp4
  02_sizzle_sear.mp4
  03_glossy_pasta_twirl.mp4
  brief.txt                    # optional: dish cost, ingredients, prep notes
```

Optional: drop a royalty-free `.mp3` / `.wav` track into `assets/bgm/` so Devon mixes it softly underneath your cooking ASMR at `-20 dB`.

### Step 4: Launch the Full Turnkey Studio

```powershell
.\scripts\start_studio.ps1 -OpenBrowser
```

This single command starts and supervises:
1. **Virtual Office API** (`http://127.0.0.1:8765/`)
2. **Inbox Watcher** (`orchestrator.py --watch` — detects your new `rm8_creamy_mushroom_pasta/` folder)
3. **Two-Way Telegram Bot** *(automatically started if configured, or skipped with a setup hint if blank)*

While Devon runs FFmpeg, the Virtual Office automatically enters **Low-power render** mode so your GPU/CPU stays focused on video encoding.

### Step 5: Review, Fine-Tune & Ship
1. Open the Whiteboard **Review hub** tab in your browser.
2. Watch `final_reel.mp4` and toggle **`1080×1080 grid`** to confirm Chloe's bold headline sits cleanly inside the center square.
3. Compare **Variant A** vs **Variant B** covers and activate the stronger one.
4. Edit the **IG Caption** if needed (must stay under `2,200` chars — max `2,199`) and click **Save Caption**, or open **Edit EDL & Re-render** to tweak hook text, cut order, `Karaoke`/`Classic` subtitles, or `ASMR + BGM`/`Local TTS + BGM` audio.
5. Either schedule it in the **Calendar** tab for `18:30`, click **Approve & Publish** for Instagram, or use the **Multi-Platform Publish Targets** strip (`Instagram`, `YouTube Shorts`, `TikTok`) to run **Distribute (Dry-Run)** or **Distribute Selected**:
   - **Maya** runs the mandatory **Pre-Flight QA Gate** (`1080×1920`, `8s–89s`, `< 100 MB`, non-silent audio track, valid `cover.jpg`, caption `< 2,200` chars).
   - Once publish completes, Maya cleans up temporary storage, increments `config/series_state.json`, sends the **Work Completion Report** with cover photo + live URL to Telegram, and the Virtual Office team celebrates with a **Victory Party**!

### Brand Kit & Audio Polish Customization (Review Hub)
Click **Brand Kit** beside **Edit EDL & Re-render** inside the **Review hub** tab to open the live Brand Kit editor (`config/brand_kit.json`):
- **Presets & Typography**: Pick a studio preset (**Warm Copper**, **Clean Minimal**, or **Midnight Chef**) and choose your caption/cover font.
- **Colors & Live Preview**: Customize **Caption Highlight**, **Caption Base**, **Cover Pill BG**, and **Cover Pill Text** with live color pickers while inspecting the mini caption + cover pill preview swatch.
- **Watermark, SFX & Beat-Snapping**: Toggle a corner watermark (`Top Right` / `Top Left`, custom text & opacity), pick cut **Transition SFX** (`Whoosh Sizzle`, `Crisp Pop`, `Subtle Chime`, or `None`) + volume dB, and enable **BGM Beat-Snapping**, then click **Save Brand Kit** before your next render or re-render.

### Multi-Platform Distribution (Instagram, YouTube Shorts & TikTok)
Under the video/cover preview in **Review hub**, use **Multi-Platform Publish Targets** to ship one Reel across channels:
- **Select Targets**: Toggle **Instagram** (selected by default), **YouTube Shorts**, and/or **TikTok** chips.
- **Dry-Run & Live Distribute**: Click **Distribute (Dry-Run)** to verify per-platform QA and credential readiness without uploading, or **Distribute Selected** to publish and view per-platform result chips (`IG`, `YT Shorts`, `TikTok`).
- **Health & Insights**: Check **YouTube Shorts** and **TikTok** readiness chips in **Analytics → System Health Doctor**, and view `IG` / `YT` / `TT` platform badges on **Recent Posts**.

### Step 6: Next Morning at `09:00` (Automatic Learning Loop)
1. Maya pulls **24-hour and 7-day Instagram Insights** (`views`, `reach`, `saved`, `shares`, `avg_watch_time`) into `memory/analytics_log.json`.
2. Elena computes the composite Reel score:
   - `score = (save_rate * 0.40) + (share_rate * 0.30) + (avg_watch_completion * 0.30)`
3. Compared against your rolling 10-post baseline:
   - **`> 1.15x` baseline**: boosts template weight by `+0.15` (up to `2.0`) and tags it `"proven"`.
   - **`< 0.80x` baseline after 3+ uses**: reduces weight by `-0.15`; retires templates below `0.40`.
4. Elena distills fresh rules into `creative_playbook.json` for Marcus's next cut and sends your **Daily Learning Report** to Telegram.

---

## 5. Your 5-Minute Daily Creator Routine

- **Morning (1 min)**: Skim your `09:00` Telegram **Daily Learning Report** to see yesterday's saves/shares and which hook format won. Check the **Calendar** tab to confirm today's `18:30` slot.
- **Filming (3 min)**: Shoot 3–5 short cooking beats (include at least one glossy/crispy payoff close-up!) and drop them into `inbox/<dish_name>/`. Queue tomorrow's recipe via `/idea ...`.
- **Before `18:30` (1 min)**: Glance at **Review hub** (`Variant A/B` cover check, caption check) and click **Approve & Publish** (or let `scheduled` mode ship at `18:30`).

---

## 6. Command & Interface Cheat-Sheets

### PowerShell Launchers & CLI Commands

| Command | What It Does | Useful Flags |
|---|---|---|
| `.\scripts\start_studio.ps1` | Starts Virtual Office + Inbox Watcher + Telegram Bot with auto-restart & `logs/` | `-Rebuild`, `-DryRun`, `-NoWhisper`, `-NoWatcher`, `-NoTelegram`, `-WithN8n`, `-OpenBrowser` |
| `.\scripts\start_n8n.ps1` | Starts local n8n Workflow Engine via `npx`/Node.js at `http://127.0.0.1:5678` (`.n8n-data/`) | `-Port 5678`, `-DataDir <path>` |
| `.\scripts\start_office.ps1` | Launches Virtual Office web app only (`http://127.0.0.1:8765/`) | `-Dev` (Vite HMR `:5173`), `-Rebuild` |
| `.venv\Scripts\python.exe scripts\setup_wizard.py` | Guided `config/settings.yaml` setup & readiness checker | `--check`, `--non-interactive --set section.key=val` |
| `.venv\Scripts\python.exe orchestrator.py --project <name>` | Runs Marcus → Devon → Chloe → Maya end-to-end on one project | `--dry-run`, `--no-whisper`, `--immediate` |
| `.venv\Scripts\python.exe orchestrator.py --watch` | Continuously watches `inbox/` for new footage folders | `--dry-run`, `--no-whisper`, `--immediate` |
| `.venv\Scripts\python.exe orchestrator.py --daily-sync` | Runs Maya Insights → Elena Scan → Playbook Learning → Telegram Report | `--dry-run`, `--non-interactive` |
| `.venv\Scripts\python.exe -m agents.editor <name>` | Runs Devon standalone with caption/audio overrides | `--dry-run`, `--no-whisper`, `--caption-style karaoke\|classic`, `--audio-mode asmr_bgm\|tts_bgm` |
| `.venv\Scripts\python.exe -m agents.thumbnailer <name>` | Runs Chloe standalone to build Variant A & B `1080×1080`-safe covers | `--dry-run` |

### Virtual Office Controls & 7 Whiteboard Tabs

- **Camera**: Click-and-drag to pan, scroll wheel to zoom toward cursor, **Center** / zone buttons on **Floor Map** mini-map, or top-bar agent chips to follow (`Free cam` releases lock).
- **Bottom Dock**: **Chat & Huddles drawer** (left pill), **Fun studio moments** (Badminton, Snooker, Pantry actions, Victory Party), **Floor simulator** (`Active cut`, `Low-power render`, `All agents done celebration`, `Morning idle`), **Lighting mood** (Morning / Golden Hour / Late Night), **Audio SFX**, and **Studio Whiteboard**.

| Whiteboard Tab | What You Manage There |
|---|---|
| **Cooking ideas** | Queue new dish concepts (auto-tagged `quick_meal`, `budget`, or `series_story`) and inspect Elena's hook blueprints |
| **Creators** | Add, pause, or resume reference creators to study via `yt-dlp` |
| **Huddles** | View autonomous agent discussions & newly distilled studio notes, or start an instant team huddle |
| **Series and floor** | Track `Active Series: Day N`, manually run the 4-agent production chain on any `inbox/` project, and monitor floor statuses |
| **Review hub** | Play `9:16` Reels, toggle `1080×1080 grid`, swap Cover **Variant A / B**, edit IG captions (`Save Caption`), customize **Brand Kit** presets/colors/SFX, edit cuts & re-render (`Edit EDL & Re-render`), re-run QA, **Approve & Publish**, or **Distribute Selected** (`Instagram`, `YouTube Shorts`, `TikTok`) |
| **Calendar** | Plan posts across a 14-day grid (click or drag Reels & ideas onto date slots with custom post times & `Day #`) |
| **Analytics** | Inspect `hook_library.json` weights, historical totals & recent post platform badges (`IG`/`YT`/`TT`), learned playbook notes, **Run Daily Sync**, **System Health Doctor** (incl. IG, YouTube Shorts, TikTok & **n8n Bridge**), and **Test n8n Webhook** |

### Two-Way Telegram Commands

| Command | Action |
|---|---|
| `/status` | Reposts a fresh Live Floor Status Board at the bottom of your chat |
| `/idea <concept>` | Logs a cooking idea, builds Elena's hook blueprint, and replies with its Idea ID |
| `/creator <url_or_handle> [note]` | Adds a reference creator to your watchlist (`status: active`) |
| `/ideas` / `/creators` | Lists your queued cooking ideas or active creators |
| `/series [day_number] [goal]` | Views or updates your active series tracker (`Day N` & goal) |
| `/scan` | Manually triggers Elena's creator scan + learning sync right away |

---

## 7. Troubleshooting ("If X Happens → Do Y")

| Problem | Likely Cause | Fix |
|---|---|---|
| `[MISSING] FFmpeg` in `--check` | FFmpeg not found on system `PATH` and bundled binary missing | Run `.venv\Scripts\python.exe -c "import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())"`, reinstall `requirements.txt`, or install system FFmpeg on `PATH` |
| Reel shows **`QA Failed`** (`qa_error.log`) | Resolution != `1080×1920`, silent audio (`< -60 dB`), duration outside `8s–89s`, or caption `>= 2,200` chars | Trim caption under `2,199` chars and click **Save Caption**, add BGM to `assets/bgm/` if raw clips were silent, or expand **Edit EDL & Re-render** to adjust cut duration (passing re-render/QA automatically clears `qa_error.log`) |
| Telegram says `Unauthorized` or ignores `/idea` | Your numeric user ID doesn't match `telegram.chat_id` | Grab your numeric ID via `@userinfobot`, run `.venv\Scripts\python.exe scripts\setup_wizard.py --non-interactive --set telegram.chat_id=<your_id>`, and restart the bot |
| Port `8765` already in use when starting studio | An older `api_server.py` background process is still listening | Stop the existing Python terminal/process (or set `office.api_port` to another port via `setup_wizard.py`) |
| Publish fails at media upload | Missing Cloudflare R2 public URL / bucket access or Supabase service key | Check **System Health Doctor** in **Analytics** tab (or `--check`), verify `storage.r2.public_base_url` is publicly readable, and test upload credentials |
| No Gemini API key yet (`gemini_key=unset`) | Gemini key empty in `config/settings.yaml` | Studio still runs offline with deterministic templates! To enable AI locally for free, install **Ollama** (`ollama pull gemma3:4b`) and keep `llm.provider: "auto"` |
| Instagram scraping blocked by `yt-dlp` login wall | Instagram requires browser session cookies for some creator pages | Set `research.ytdlp_cookies_from_browser: "chrome"` (or export `cookies.txt` and set `research.ytdlp_cookies_file`) in `config/settings.yaml` |
| n8n inbound call gets `401` or outbound webhook is skipped | `n8n.enabled` is `false` or `X-Simmer-Token` doesn't match `n8n.inbound_token` | Run `.venv\Scripts\python.exe scripts\setup_wizard.py` section `[6C]`, start local n8n (`.\scripts\start_n8n.ps1`), import `integrations/n8n/*.json`, and click **Test n8n Webhook** in **Analytics** |
