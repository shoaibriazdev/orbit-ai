# AI Social OS - one-command local start on Windows.
# Run from the project folder:
#   powershell -ExecutionPolicy Bypass -File scripts\start-windows.ps1
#
# What it does (safe to run again every time):
#   1. checks Node, npm, Python, Docker
#   2. starts Docker Desktop if needed, then PostgreSQL + Valkey containers
#   3. creates .env with fresh secrets on the first run (never overwrites an existing .env)
#   4. npm install, database migrations, Python virtual environment for the media service
#   5. opens 5 windows: API, worker, dashboard, media API, media worker
#   6. opens http://localhost:3000 in your browser

$ErrorActionPreference = 'Continue'  # native tools write to stderr; we check $LASTEXITCODE instead
$root = Resolve-Path (Join-Path $PSScriptRoot '..')
Set-Location $root

function Step($m) { Write-Host "`n==> $m" -ForegroundColor Cyan }
function Fail($m) { Write-Host "`n[STOP] $m" -ForegroundColor Red; Read-Host 'Press Enter to close'; exit 1 }
function Has($cmd) { return [bool](Get-Command $cmd -ErrorAction SilentlyContinue) }

Step 'Checking tools'
if (-not (Has node)) { Fail 'Node.js not found. Install: winget install OpenJS.NodeJS.LTS  (then open a new terminal)' }
if (-not (Has npm)) { Fail 'npm not found (comes with Node.js).' }
$py = if (Has py) { 'py' } elseif (Has python) { 'python' } else { $null }
if (-not $py) { Fail 'Python not found. Install: winget install Python.Python.3.12' }
if (-not (Has docker)) { Fail 'Docker not found. Install Docker Desktop: winget install Docker.DockerDesktop' }
$nodeMajor = [int]((node --version).TrimStart('v').Split('.')[0])
if ($nodeMajor -lt 20) { Fail "Node.js 20+ needed (found $(node --version))." }
Write-Host "Node $(node --version) | npm $(npm --version) | Python: $py | Docker CLI ok"
$hasFfmpeg = (Has ffmpeg) -and (Has ffprobe)
if (-not $hasFfmpeg) { Write-Host '[WARN] FFmpeg not found - video analysis will fail. Install: winget install Gyan.FFmpeg  (then open a new terminal)' -ForegroundColor Yellow }

Step 'Starting Docker engine'
docker info *> $null
if ($LASTEXITCODE -ne 0) {
  $dd = Join-Path $env:LOCALAPPDATA 'Programs\DockerDesktop\Docker Desktop.exe'
  if (-not (Test-Path $dd)) { $dd = 'C:\Program Files\Docker\Docker\Docker Desktop.exe' }
  if (Test-Path $dd) { Start-Process $dd }
  Write-Host 'Waiting for Docker Desktop (up to 3 minutes)...'
  $ok = $false
  for ($i = 0; $i -lt 90; $i++) { Start-Sleep 2; docker info *> $null; if ($LASTEXITCODE -eq 0) { $ok = $true; break } }
  if (-not $ok) { Fail 'Docker engine did not start. Open Docker Desktop, finish its first-time setup (it may ask to enable WSL2), then run this script again.' }
}

Step 'Starting PostgreSQL and Valkey containers'
function Ensure-Container($name, [string[]]$runArgs) {
  $exists = docker ps -a --filter "name=^$name$" --format '{{.Names}}'
  if ($exists -eq $name) { docker start $name | Out-Null }
  else { docker run -d --name $name @runArgs | Out-Null }
  if ($LASTEXITCODE -ne 0) { Fail "Could not start container $name (is port already used by another program?)" }
}
Ensure-Container 'aisos-pg' @('-e', 'POSTGRES_PASSWORD=postgres', '-p', '5432:5432', '-v', 'aisos-pg:/var/lib/postgresql/data', 'postgres:17-alpine')
Ensure-Container 'aisos-valkey' @('-p', '6379:6379', '-v', 'aisos-valkey:/data', 'valkey/valkey:8-alpine', 'valkey-server', '--appendonly', 'yes')
for ($i = 0; $i -lt 30; $i++) { docker exec aisos-pg pg_isready -U postgres *> $null; if ($LASTEXITCODE -eq 0) { break }; Start-Sleep 1 }
Write-Host 'Databases running.'

Step 'Preparing .env'
$envFile = Join-Path $root '.env'
if (-not (Test-Path $envFile)) {
  $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
  $b = New-Object byte[] 32; $rng.GetBytes($b); $master = [Convert]::ToBase64String($b)
  $p = New-Object byte[] 18; $rng.GetBytes($p); $appPw = ([Convert]::ToBase64String($p) -replace '[+/=]', 'x')
  $storage = (Join-Path $root 'data\storage') -replace '\\', '/'
  $content = @"
MASTER_KEY=$master
COOKIE_SECURE=false
SESSION_DAYS=7
REQUIRE_ADMIN_2FA=true
DATABASE_ADMIN_URL=postgres://postgres:postgres@localhost:5432/postgres
DATABASE_URL=postgres://aisos_app:$appPw@localhost:5432/aisos
DATABASE_APP_PASSWORD=$appPw
REDIS_URL=redis://127.0.0.1:6379
API_HOST=127.0.0.1
API_PORT=4000
LOG_LEVEL=info
PUBLIC_BASE_URL=http://localhost:3000
STORAGE_DIR=$storage
MAX_UPLOAD_MB=2048
AI_ALLOW_PRIVATE_ENDPOINTS=true
MEDIA_SERVICE_URL=http://127.0.0.1:8000
MEDIA_DEVICE=auto
"@
  [IO.File]::WriteAllText($envFile, $content, (New-Object Text.UTF8Encoding($false)))
  Write-Host 'Created .env with new secrets. BACK UP this file - MASTER_KEY protects all stored API keys.' -ForegroundColor Yellow
} else { Write-Host '.env already exists - kept as is.' }
New-Item -ItemType Directory -Force -Path (Join-Path $root 'data\storage') | Out-Null

Step 'Installing Node packages (first time takes a few minutes)'
npm install --no-audit --no-fund
if ($LASTEXITCODE -ne 0) { Fail 'npm install failed - see messages above.' }

Step 'Applying database migrations'
npm run migrate
if ($LASTEXITCODE -ne 0) { Fail 'Migration failed - see messages above.' }

Step 'Preparing Python media service'
$media = Join-Path $root 'services\media'
$venvPy = Join-Path $media '.venv\Scripts\python.exe'
if (-not (Test-Path $venvPy)) {
  if ($py -eq 'py') { py -3.12 -m venv (Join-Path $media '.venv') } else { python -m venv (Join-Path $media '.venv') }
}
& $venvPy -m pip install --quiet --disable-pip-version-check -r (Join-Path $media 'requirements-core.txt')
if ($LASTEXITCODE -ne 0) { Fail 'Python package install failed - see messages above.' }

Step 'Starting services in separate windows'
$loader = ". '$root\scripts\load-env.ps1';"
function Launch($title, $cmd) {
  Start-Process powershell -ArgumentList '-NoExit', '-ExecutionPolicy', 'Bypass', '-Command', "`$Host.UI.RawUI.WindowTitle='AISOS $title'; Set-Location '$root'; $cmd"
}
Launch 'API' 'npm run dev:api'
Launch 'Worker' 'npm run dev:worker'
Launch 'Dashboard' 'npm run dev:web'
Launch 'Media API' "$loader Set-Location '$media'; & '$venvPy' -m uvicorn app.main:app --host 127.0.0.1 --port 8000"
Launch 'Media Worker' "$loader Set-Location '$media'; & '$venvPy' -m app.worker"

Step 'Waiting for the dashboard'
$up = $false
for ($i = 0; $i -lt 90; $i++) {
  try { Invoke-WebRequest -UseBasicParsing -TimeoutSec 3 'http://localhost:3000/login' | Out-Null; $up = $true; break } catch { Start-Sleep 2 }
}
if ($up) {
  Start-Process 'http://localhost:3000'
  Write-Host "`nAI Social OS is running: http://localhost:3000" -ForegroundColor Green
  Write-Host 'To stop: close the 5 AISOS windows. Databases keep running in Docker (docker stop aisos-pg aisos-valkey).'
} else {
  Write-Host 'Dashboard did not answer yet - check the AISOS Dashboard and AISOS API windows for errors.' -ForegroundColor Yellow
}
Read-Host 'Press Enter to close this setup window'
