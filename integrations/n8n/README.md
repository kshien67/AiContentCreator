# Simmer & Cut Studio — n8n Hybrid Workflow Templates

Keep the local Python/FFmpeg rendering engine and `api_server.py` authoritative, and use these **4 importable n8n workflows** to connect Studio events and schedules to external apps (Notion, Google Sheets, Discord, Slack, Email, or mobile triggers) with **zero Docker required**.

## Included Workflows

| File | Direction | What it does |
| :--- | :--- | :--- |
| `01_studio_event_router.json` | Studio -> n8n | Receives signed `X-Simmer-Event` webhooks (`reel_rendered`, `qa_failed`, `reel_published`, `test_ping`) at `/webhook/simmer-events` and routes them cleanly. |
| `02_daily_learning_sync.json` | n8n -> Studio | Fires daily at **09:00** and calls `POST /api/n8n/inbound` (`action: "daily_sync"`) so Maya & Elena run Insights + Retrospective without leaving n8n's dashboard. |
| `03_scheduled_multiplatform_publisher.json` | n8n -> Studio | Fires daily at **18:30**, reads `/api/calendar?days=1`, and triggers `distribute` across Instagram, YouTube Shorts, and TikTok for due outputs. |
| `04_webhook_footage_ingest.json` | External -> n8n -> Studio | Accepts external POSTs (`/webhook/simmer-ingest`) and dispatches either `run_pipeline` (if `project` is present) or `add_idea` via `/api/n8n/inbound`. |

## Quick Setup (Node.js Local Runtime)

1. Start local n8n (stored under git-ignored `.n8n-data/`):
   ```powershell
   .\scripts\start_n8n.ps1
   ```
   Or launch the full studio together:
   ```powershell
   .\scripts\start_studio.ps1 -WithN8n -OpenBrowser
   ```
2. Open `http://127.0.0.1:5678`, go to **Workflows -> Import from File**, and import any `.json` above.
3. Configure `config/settings.yaml` (via `.\.venv\Scripts\python.exe scripts\setup_wizard.py`):
   - `n8n.enabled: true`
   - `n8n.webhook_url`: copy the Production or Test Webhook URL from `01_studio_event_router.json`
   - `n8n.webhook_secret`: shared secret sent in `X-Simmer-Signature: sha256=...`
   - `n8n.inbound_token`: shared secret matching `X-Simmer-Token` (set env `SIMMER_N8N_INBOUND_TOKEN` before launching n8n)
4. Click **Test n8n Webhook** in the Virtual Office **Analytics** tab to verify round-trip delivery.
