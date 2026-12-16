# Launch Full Simmer & Cut Studio (Virtual Office + Inbox Watcher + Telegram Bot)
# Phase 6C Unified Turnkey Operations Launcher (Windows PowerShell 5.1)

[CmdletBinding()]
param(
    [switch]$Rebuild,
    [switch]$DryRun,
    [switch]$NoWhisper,
    [switch]$NoWatcher,
    [switch]$NoTelegram,
    [switch]$WithN8n,
    [switch]$OpenBrowser,
    [int]$MaxRestarts = 5
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
$Python = Join-Path $Root ".venv\Scripts\python.exe"
$UiDir = Join-Path $Root "office-ui"
$DistIndex = Join-Path $UiDir "dist\index.html"
$LogsDir = Join-Path $Root "logs"

if (-not (Test-Path $Python)) {
    throw "Python venv not found at $Python. Create .venv and install requirements first."
}

New-Item -ItemType Directory -Force -Path $LogsDir | Out-Null

# Optional production bundle build
if ($Rebuild -or -not (Test-Path $DistIndex)) {
    Write-Host "[Studio] Building office-ui production bundle..." -ForegroundColor Cyan
    Push-Location $UiDir
    try {
        & npm.cmd run build
        if ($LASTEXITCODE -ne 0) {
            throw "office-ui production build failed with exit code $LASTEXITCODE"
        }
    } finally {
        Pop-Location
    }
}

# Read port, Telegram & n8n readiness cleanly via studio settings loader
$probeJson = & $Python -c "import json, urllib.parse; from core import settings; n8n_u = urllib.parse.urlparse(str(settings.get('n8n.base_url','http://127.0.0.1:5678') or 'http://127.0.0.1:5678')); print(json.dumps({'port': int(settings.get('office.api_port', 8765) or 8765), 'tg': bool(str(settings.get('telegram.bot_token','') or '').strip() and str(settings.get('telegram.chat_id','') or '').strip()), 'n8n_enabled': bool(settings.get('n8n.enabled', False)), 'n8n_port': int(n8n_u.port or 5678)}))"
if ($LASTEXITCODE -ne 0) {
    throw "Failed to read Simmer & Cut Studio configuration."
}
$studioCfg = $probeJson | ConvertFrom-Json
$ApiPort = [int]$studioCfg.port
$TelegramConfigured = [bool]$studioCfg.tg
$N8nPort = [int]$studioCfg.n8n_port
$Stamp = Get-Date -Format "yyyyMMdd_HHmmss"

function Prune-OldLogs {
    param([string]$Prefix)
    $old = Get-ChildItem -Path $LogsDir -Filter "${Prefix}_*.log" -ErrorAction SilentlyContinue |
        Sort-Object LastWriteTime -Descending |
        Select-Object -Skip 15
    foreach ($f in $old) {
        Remove-Item -LiteralPath $f.FullName -Force -ErrorAction SilentlyContinue
    }
}

function Start-ServiceProcess {
    param(
        [string]$Name,
        [string]$ArgString,
        [string]$LogPrefix,
        [string]$Executable = $Python
    )
    Prune-OldLogs -Prefix $LogPrefix
    $outLog = Join-Path $LogsDir "${LogPrefix}_${Stamp}.log"
    $errLog = Join-Path $LogsDir "${LogPrefix}_${Stamp}.err.log"
    $proc = Start-Process `
        -FilePath $Executable `
        -ArgumentList $ArgString `
        -WorkingDirectory $Root `
        -NoNewWindow `
        -PassThru `
        -RedirectStandardOutput $outLog `
        -RedirectStandardError $errLog
    Write-Host "[Studio] Started $Name (PID $($proc.Id)) -> $outLog" -ForegroundColor Green
    return @{
        Name       = $Name
        Executable = $Executable
        Args       = $ArgString
        LogPrefix  = $LogPrefix
        Process    = $proc
        Restarts   = 0
        NextRetry  = [datetime]::MinValue
        GivenUp    = $false
    }
}

$services = @()
try {
    $services += Start-ServiceProcess -Name "Virtual Office API" -ArgString "api_server.py" -LogPrefix "studio_api"

    if (-not $NoWatcher) {
        $watchArgs = "orchestrator.py --watch"
        if ($DryRun) { $watchArgs += " --dry-run" }
        if ($NoWhisper) { $watchArgs += " --no-whisper" }
        $services += Start-ServiceProcess -Name "Inbox Watcher" -ArgString $watchArgs -LogPrefix "studio_watcher"
    }

    if (-not $NoTelegram) {
        if ($TelegramConfigured) {
            $services += Start-ServiceProcess -Name "Telegram Bot" -ArgString "-m comms.telegram_bot" -LogPrefix "studio_telegram"
        } else {
            Write-Host "[Studio] Telegram credentials not set; skipping bot. Run: .\.venv\Scripts\python.exe scripts\setup_wizard.py" -ForegroundColor Yellow
        }
    }

    if ($WithN8n) {
        $n8nScript = Join-Path $Root "scripts\start_n8n.ps1"
        $services += Start-ServiceProcess -Name "Local n8n Bridge" -Executable "powershell.exe" -ArgString "-NoProfile -ExecutionPolicy Bypass -File `"$n8nScript`" -Port $N8nPort" -LogPrefix "studio_n8n"
    }

    # Wait up to 20s for FastAPI health endpoint
    $healthUrl = "http://127.0.0.1:${ApiPort}/api/health"
    $apiReady = $false
    for ($i = 0; $i -lt 40; $i++) {
        Start-Sleep -Milliseconds 500
        try {
            $resp = Invoke-RestMethod -Uri $healthUrl -TimeoutSec 2 -ErrorAction Stop
            if ($resp.ok) {
                $apiReady = $true
                break
            }
        } catch {
            # still booting
        }
    }

    if ($apiReady) {
        Write-Host ""
        Write-Host "==============================================================" -ForegroundColor Cyan
        Write-Host "  SIMMER & CUT STUDIO IS LIVE -> http://127.0.0.1:${ApiPort}/" -ForegroundColor Cyan
        Write-Host "  Logs directory : $LogsDir" -ForegroundColor DarkGray
        Write-Host "  Stop cleanly   : Press Ctrl+C" -ForegroundColor DarkGray
        Write-Host "==============================================================" -ForegroundColor Cyan
        if ($OpenBrowser) {
            Start-Process "http://127.0.0.1:${ApiPort}/"
        }
    } else {
        Write-Warning "Virtual Office API did not respond on $healthUrl within 20s. Check logs in $LogsDir."
    }

    # Monitor loop with capped auto-restart backoff
    while ($true) {
        Start-Sleep -Seconds 2
        $now = Get-Date
        for ($idx = 0; $idx -lt $services.Count; $idx++) {
            $svc = $services[$idx]
            if ($svc.GivenUp) { continue }
            $p = $svc.Process
            if ($p -and $p.HasExited) {
                if ($svc.Restarts -ge $MaxRestarts) {
                    Write-Warning "[Studio] $($svc.Name) exited (code $($p.ExitCode)) and hit max restarts ($MaxRestarts)."
                    $svc.GivenUp = $true
                    continue
                }
                if ($svc.NextRetry -eq [datetime]::MinValue) {
                    $nextAttempt = $svc.Restarts + 1
                    $delaySec = [Math]::Min(30, [Math]::Pow(2, $nextAttempt))
                    $svc.NextRetry = $now.AddSeconds($delaySec)
                    Write-Warning "[Studio] $($svc.Name) exited (code $($p.ExitCode)). Restart #$nextAttempt in ${delaySec}s..."
                    continue
                }
                if ($now -ge $svc.NextRetry) {
                    $restarts = $svc.Restarts + 1
                    $Stamp = Get-Date -Format "yyyyMMdd_HHmmss"
                    $restarted = Start-ServiceProcess -Name $svc.Name -ArgString $svc.Args -LogPrefix $svc.LogPrefix -Executable $svc.Executable
                    $restarted.Restarts = $restarts
                    $services[$idx] = $restarted
                }
            }
        }
    }
} finally {
    Write-Host "`n[Studio] Shutting down studio services..." -ForegroundColor Yellow
    foreach ($svc in $services) {
        $p = $svc.Process
        if ($p -and -not $p.HasExited) {
            try {
                Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
                Write-Host "[Studio] Stopped $($svc.Name) (PID $($p.Id))." -ForegroundColor DarkGray
            } catch {
                # ignore already exited
            }
        }
    }
}
