# Shared steps for setup, start, stop, update and backup. No step deletes data.
$ErrorActionPreference = 'Continue' # native tools write to stderr; $LASTEXITCODE is checked instead
$root = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$envFile = Join-Path $root '.env'
$runDir = Join-Path $root 'data\run'
$pidFile = Join-Path $runDir 'running.json'
$backups = Join-Path $root 'data\backups'
Set-Location $root
$env:NEXT_TELEMETRY_DISABLED = '1'
$env:ORBIT_LOCAL_CLAUDE = 'on' # the Claude panel uses Claude Code on this PC
# The database named in .env, so a restored copy under another name is backed up too.
$dbName = 'aisos'
if (Test-Path $envFile) {
  $m = [regex]::Match((Get-Content $envFile -Raw), '(?m)^DATABASE_URL=\S+/([A-Za-z0-9_]+)\s*$')
  if ($m.Success) { $dbName = $m.Groups[1].Value }
}

function Step($m) { Write-Host "`n$m" -ForegroundColor Cyan }
function Warn($m) { Write-Host $m -ForegroundColor Yellow }
function Fail($m) { Write-Host "`nStopped: $m" -ForegroundColor Red; exit 1 }
function Has($cmd) { [bool](Get-Command $cmd -ErrorAction SilentlyContinue) }

function Need-Tools {
  if (-not (Has node)) { Fail 'Node.js is missing. Install it with: winget install OpenJS.NodeJS.LTS  Then open a new window.' }
  if ([int]((node --version).TrimStart('v').Split('.')[0]) -lt 20) { Fail "Node.js 20 or newer is needed. This PC has $(node --version)." }
  if (-not (Has docker)) { Fail 'Docker Desktop is missing. Install it with: winget install Docker.DockerDesktop' }
  if (-not (Has ffmpeg)) { Warn 'FFmpeg is missing. Carousel videos will not work. Install it with: winget install Gyan.FFmpeg' }
}

function Start-Databases {
  docker info *> $null
  if ($LASTEXITCODE -ne 0) {
    Step 'Starting Docker Desktop (up to 3 minutes)'
    foreach ($exe in (Join-Path $env:LOCALAPPDATA 'Programs\DockerDesktop\Docker Desktop.exe'), 'C:\Program Files\Docker\Docker\Docker Desktop.exe') { if (Test-Path $exe) { Start-Process $exe; break } }
    for ($i = 0; $i -lt 90; $i++) { Start-Sleep 2; docker info *> $null; if ($LASTEXITCODE -eq 0) { break } }
    if ($LASTEXITCODE -ne 0) { Fail 'Docker did not start. Open Docker Desktop, finish its first setup, then try again.' }
  }
  # New containers listen on this PC only. Existing ones are started as they are.
  Ensure-Container 'aisos-pg' @('-e', 'POSTGRES_PASSWORD=postgres', '-p', '127.0.0.1:5432:5432', '-v', 'aisos-pg:/var/lib/postgresql/data', 'postgres:17-alpine')
  Ensure-Container 'aisos-valkey' @('-p', '127.0.0.1:6379:6379', '-v', 'aisos-valkey:/data', 'valkey/valkey:8-alpine', 'valkey-server', '--appendonly', 'yes')
  for ($i = 0; $i -lt 40; $i++) { docker exec aisos-pg pg_isready -U postgres *> $null; if ($LASTEXITCODE -eq 0) { return }; Start-Sleep 1 }
  Fail 'The database did not start. Look in Docker Desktop at the container aisos-pg.'
}
function Ensure-Container($name, [string[]]$runArgs) {
  if ((docker ps -a --filter "name=^$name$" --format '{{.Names}}') -eq $name) { docker start $name | Out-Null } else { docker run -d --name $name @runArgs | Out-Null }
  if ($LASTEXITCODE -ne 0) { Fail "The container $name could not start. Its port may be in use." }
}

function New-Env {
  if (Test-Path $envFile) { Write-Host '.env is already there and stays as it is.'; return }
  $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
  $b = New-Object byte[] 32; $rng.GetBytes($b); $master = [Convert]::ToBase64String($b)
  $p = New-Object byte[] 18; $rng.GetBytes($p); $pw = [Convert]::ToBase64String($p) -replace '[+/=]', 'x'
  $text = (Get-Content (Join-Path $root '.env.example') -Raw)
  $set = @{ MASTER_KEY = $master; COOKIE_SECURE = 'false'; DATABASE_ADMIN_URL = 'postgres://postgres:postgres@127.0.0.1:5432/postgres'; DATABASE_URL = "postgres://aisos_app:$pw@127.0.0.1:5432/aisos"; DATABASE_APP_PASSWORD = $pw; REDIS_URL = 'redis://127.0.0.1:6379'; API_HOST = '127.0.0.1'; API_PORT = '4000'; PUBLIC_BASE_URL = 'http://localhost:3000'; STORAGE_DIR = ((Join-Path $root 'data\storage') -replace '\\', '/'); AI_ALLOW_PRIVATE_ENDPOINTS = 'true'; MEDIA_SERVICE_URL = 'http://127.0.0.1:8000'; MEDIA_DEVICE = 'auto' }
  foreach ($k in $set.Keys) { $v = $set[$k]; $text = [regex]::Replace($text, "(?m)^$k=.*$", { param($m) "$k=$v" }.GetNewClosure()) }
  [IO.File]::WriteAllText($envFile, $text, (New-Object Text.UTF8Encoding($false)))
  Warn 'Created .env with new secrets. Keep a copy in a safe place: without MASTER_KEY the saved AI keys cannot be read.'
}

function Import-Env { . (Join-Path $root 'scripts\load-env.ps1') }

function Backup-Orbit {
  Step 'Making a backup'
  New-Item -ItemType Directory -Force -Path $backups | Out-Null
  $stamp = Get-Date -Format 'yyyy-MM-dd-HHmmss'
  $exists = docker exec aisos-pg psql -U postgres -tAc "select 1 from pg_database where datname='$dbName'"
  if ("$exists".Trim() -ne '1') { Write-Host 'No database yet, so there is nothing to back up.'; return }
  $file = "$dbName-$stamp.dump"
  docker exec aisos-pg pg_dump -U postgres -Fc -d $dbName -f "/tmp/$file"
  if ($LASTEXITCODE -ne 0) { Fail 'The database backup failed. Nothing was changed.' }
  $check = docker exec aisos-pg pg_restore -l "/tmp/$file"
  if ($LASTEXITCODE -ne 0 -or -not ($check -match 'TABLE DATA')) { Fail 'The backup could not be read back. Nothing was changed.' }
  docker cp "aisos-pg:/tmp/$file" (Join-Path $backups $file) | Out-Null
  if ($LASTEXITCODE -ne 0) { Fail 'The backup could not be copied. Nothing was changed.' }
  docker exec aisos-pg rm "/tmp/$file"
  Write-Host "Database: data\backups\$file"
  return
}

function Update-Database {
  # A backup is made only when there is something new to apply.
  $applied = @(docker exec aisos-pg psql -U postgres -d $dbName -tAc 'select name from schema_migrations' 2>$null | ForEach-Object { "$_".Trim() } | Where-Object { $_ })
  $new = @(Get-ChildItem (Join-Path $root 'packages\db\migrations\*.sql') | Where-Object { $applied -notcontains $_.Name -and $applied -notcontains $_.BaseName })
  if ($new.Count -and $applied.Count) { Backup-Orbit }
  Step 'Checking the database'
  npm run --silent migrate
  if ($LASTEXITCODE -ne 0) { Fail 'The database update failed. Your backup is in data\backups.' }
}

function Build-Dashboard {
  $mark = Join-Path $root 'apps\web\.next\BUILD_ID'
  $newest = Get-ChildItem (Join-Path $root 'apps\web\src'), (Join-Path $root 'packages\core\src'), (Join-Path $root 'packages\design\src'), (Join-Path $root 'apps\web\next.config.ts') -Recurse -File | Sort-Object LastWriteTime | Select-Object -Last 1
  if ((Test-Path $mark) -and (Get-Item $mark).LastWriteTime -gt $newest.LastWriteTime) { return }
  Step 'Building the dashboard (about 2 minutes, only after a change)'
  npm run build:web
  if ($LASTEXITCODE -ne 0) { Fail 'The dashboard could not be built. See the messages above.' }
}

function Launch($name, $exe, [string[]]$params, $dir) {
  $p = Start-Process $exe -ArgumentList $params -WorkingDirectory $dir -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $runDir "$name.log") -RedirectStandardError (Join-Path $runDir "$name.err.log")
  [pscustomobject]@{ name = $name; id = $p.Id; started = $p.StartTime.ToString('o') }
}

function Stop-Orbit {
  if (-not (Test-Path $pidFile)) { return }
  # The start time must match too, so a number that Windows gave to another program is never stopped.
  foreach ($x in (Get-Content $pidFile -Raw | ConvertFrom-Json)) {
    $p = Get-Process -Id $x.id -ErrorAction SilentlyContinue
    if ($p -and [math]::Abs(($p.StartTime - [datetime]$x.started).TotalSeconds) -lt 2) { taskkill /PID $x.id /T /F *> $null; Write-Host "Stopped $($x.name)" }
  }
  Set-Content -Encoding utf8 $pidFile '[]'
}
