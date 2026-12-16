# Start Local n8n Workflow Engine (Node.js / npx, zero Docker)
# Stores n8n SQLite DB & credentials inside git-ignored .n8n-data/

[CmdletBinding()]
param(
    [int]$Port = 5678,
    [string]$DataDir = ""
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
if (-not $DataDir) {
    $DataDir = Join-Path $Root ".n8n-data"
}

$n8nCmd = Get-Command "n8n" -ErrorAction SilentlyContinue
$npxCmd = Get-Command "npx.cmd" -ErrorAction SilentlyContinue
if (-not $n8nCmd -and -not $npxCmd) {
    throw "Neither 'n8n' nor 'npx.cmd' was found on PATH. Install Node.js 18+ LTS first."
}

New-Item -ItemType Directory -Force -Path $DataDir | Out-Null

# Read optional inbound token from studio settings so workflows can reference $env:SIMMER_N8N_INBOUND_TOKEN
$Python = Join-Path $Root ".venv\Scripts\python.exe"
if ((Test-Path $Python) -and (-not $env:SIMMER_N8N_INBOUND_TOKEN)) {
    try {
        $tok = & $Python -c "from core import settings; print(str(settings.get('n8n.inbound_token', '') or ''))"
        if ($LASTEXITCODE -eq 0 -and $tok) {
            $env:SIMMER_N8N_INBOUND_TOKEN = $tok.Trim()
        }
    } catch {
        # non-fatal if studio settings cannot be probed
    }
}

$env:N8N_USER_FOLDER = $DataDir
$env:N8N_HOST = "127.0.0.1"
$env:N8N_PORT = [string]$Port
$env:N8N_PROTOCOL = "http"
$env:WEBHOOK_URL = "http://127.0.0.1:$Port/"
$env:N8N_DIAGNOSTICS_ENABLED = "false"

Write-Host "[n8n] Starting local n8n at http://127.0.0.1:$Port/ (data: $DataDir)" -ForegroundColor Cyan
if ($n8nCmd) {
    & $n8nCmd.Source start
} else {
    & $npxCmd.Source --yes n8n start
}
exit $LASTEXITCODE
