# Starts Orbit AI on this PC. Safe to run again: it restarts only Orbit's own programs.
#   -NoBrowser  does not open the browser
param([switch]$NoBrowser)
. "$PSScriptRoot\common.ps1"

Need-Tools
Start-Databases
if (-not (Test-Path $envFile)) { Fail 'Orbit is not set up yet. Run setup.bat first.' }
Stop-Orbit
foreach ($port in 3000, 4000) {
  $busy = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($busy) { $p = Get-Process -Id $busy.OwningProcess -ErrorAction SilentlyContinue; Fail "Port $port is used by another program ($($p.ProcessName), id $($busy.OwningProcess)). Close it, then run start.bat again." }
}
Update-Database
Build-Dashboard
Import-Env

Step 'Starting Orbit'
New-Item -ItemType Directory -Force -Path $runDir | Out-Null
$node = (Get-Command node).Source
$next = Join-Path $root 'apps\web\node_modules\next\dist\bin\next'
if (-not (Test-Path $next)) { $next = Join-Path $root 'node_modules\next\dist\bin\next' }
$list = @()
$list += Launch 'api' $node @('--import', 'tsx', 'src/server.ts') (Join-Path $root 'apps\api')
$list += Launch 'worker' $node @('--import', 'tsx', 'src/index.ts') (Join-Path $root 'apps\worker')
$list += Launch 'web' $node @("`"$next`"", 'start', '-p', '3000', '-H', '127.0.0.1') (Join-Path $root 'apps\web')
$media = Join-Path $root 'services\media'
$python = Join-Path $media '.venv\Scripts\python.exe'
if (Test-Path $python) {
  $list += Launch 'media-api' $python @('-m', 'uvicorn', 'app.main:app', '--host', '127.0.0.1', '--port', '8000') $media
  $list += Launch 'media-worker' $python @('-m', 'app.worker') $media
} else { Warn 'The video checker is not installed, so uploaded videos stay "waiting to be checked". Everything else works. Run setup.bat to install it.' }
ConvertTo-Json @($list) | Set-Content -Encoding utf8 $pidFile

$ok = $false
for ($i = 0; $i -lt 60; $i++) {
  try { Invoke-WebRequest -UseBasicParsing -TimeoutSec 3 'http://127.0.0.1:4000/health' | Out-Null; Invoke-WebRequest -UseBasicParsing -TimeoutSec 3 'http://127.0.0.1:3000/login' | Out-Null; $ok = $true; break } catch { Start-Sleep 1 }
}
if (-not $ok) { Fail "Orbit did not answer. Look at the files in $runDir (api.err.log, web.err.log)." }
Write-Host "`nOrbit is running: http://localhost:3000" -ForegroundColor Green
Write-Host 'To stop it, run stop.bat.'
if (-not $NoBrowser) { Start-Process 'http://localhost:3000' }
