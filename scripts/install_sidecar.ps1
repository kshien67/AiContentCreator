# Installs .antigravity/sidecar.json as a global Antigravity sidecar.
# Antigravity only discovers sidecars under ~/.gemini/config/sidecars/<id>/sidecar.json,
# and each one must be enabled in ~/.gemini/config/config.json.
# Run this in Phase 4, once orchestrator.py --daily-sync exists and has been tested.

$ErrorActionPreference = "Stop"
$ProjectRoot = Split-Path -Parent $PSScriptRoot
$SidecarId   = "simmer_daily_studio_learning_sync"
$Source      = Join-Path $ProjectRoot ".antigravity\sidecar.json"
$TargetDir   = Join-Path $env:USERPROFILE ".gemini\config\sidecars\$SidecarId"

if (-not (Test-Path (Join-Path $ProjectRoot "orchestrator.py"))) {
    throw "orchestrator.py not found yet - finish Phase 4 before installing the sidecar."
}

New-Item -ItemType Directory -Force -Path $TargetDir | Out-Null

# Rewrite paths dynamically so the sidecar works from any cloned directory on another laptop
$cfg = Get-Content -Raw -Encoding UTF8 $Source | ConvertFrom-Json
$cfg.args[1] = Join-Path $ProjectRoot ".venv\Scripts\python.exe"
$cfg.args[2] = Join-Path $ProjectRoot "orchestrator.py"
$cfg.env.SIMMER_ROOT = $ProjectRoot
$jsonOut = $cfg | ConvertTo-Json -Depth 10
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText((Join-Path $TargetDir "sidecar.json"), $jsonOut + "`n", $utf8NoBom)

Write-Host "Installed sidecar -> $TargetDir\sidecar.json (SIMMER_ROOT=$ProjectRoot)"
Write-Host ""
Write-Host "Enable it by adding this to $env:USERPROFILE\.gemini\config\config.json:"
Write-Host '  { "sidecars": { "simmer_daily_studio_learning_sync": { "enabled": true } } }'
Write-Host "Logs: $env:USERPROFILE\.gemini\antigravity\sidecar_data\$SidecarId\logs\"
