# Launch Simmer & Cut Studio — 3D Virtual Office
# Default: builds office-ui (if dist/ is missing) and serves both API + UI at http://127.0.0.1:8765
# Pass -Dev to run FastAPI (:8765) + Vite HMR (:5173) side by side.

param(
    [switch]$Dev,
    [switch]$Rebuild
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
$Python = Join-Path $Root ".venv\Scripts\python.exe"
$UiDir = Join-Path $Root "office-ui"
$DistIndex = Join-Path $UiDir "dist\index.html"

if (-not (Test-Path $Python)) {
    throw "Python venv not found at $Python. Run: uv venv --python 3.12 .venv"
}

$ApiPort = [int](& $Python -c "from core import settings; print(int(settings.get('office.api_port', 8765) or 8765))")
if ($LASTEXITCODE -ne 0 -or $ApiPort -le 0) {
    $ApiPort = 8765
}

if ($Dev) {
    Write-Host "Starting FastAPI WebSocket server on http://127.0.0.1:$ApiPort ..."
    $apiProc = Start-Process -FilePath $Python -ArgumentList "api_server.py" -WorkingDirectory $Root -PassThru
    try {
        Write-Host "Starting Vite dev server on http://localhost:5173 ..."
        Set-Location $UiDir
        & npm.cmd run dev
    } finally {
        if ($apiProc -and -not $apiProc.HasExited) {
            Stop-Process -Id $apiProc.Id -Force
        }
    }
} else {
    if ($Rebuild -or -not (Test-Path $DistIndex)) {
        Write-Host "Building office-ui production bundle..."
        Push-Location $UiDir
        try {
            & npm.cmd run build
        } finally {
            Pop-Location
        }
    }
    Write-Host "Simmer & Cut Virtual Office live at http://127.0.0.1:$ApiPort"
    Set-Location $Root
    & $Python api_server.py
}
