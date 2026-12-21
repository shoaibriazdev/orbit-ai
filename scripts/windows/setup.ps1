# First setup on this PC. Safe to run again: it keeps an existing .env, database and files.
. "$PSScriptRoot\common.ps1"
Need-Tools
Start-Databases
Step 'Preparing settings'
New-Env
New-Item -ItemType Directory -Force -Path (Join-Path $root 'data\storage') | Out-Null
Step 'Installing packages (a few minutes the first time)'
Stop-Orbit
npm install --no-audit --no-fund
if ($LASTEXITCODE -ne 0) { Fail 'npm install failed. See the messages above.' }
$media = Join-Path $root 'services\media'
$python = Join-Path $media '.venv\Scripts\python.exe'
if (-not (Test-Path $python)) {
  if (Has py) { py -3.12 -m venv (Join-Path $media '.venv') } elseif (Has python) { python -m venv (Join-Path $media '.venv') }
}
if (Test-Path $python) {
  & $python -m pip install --quiet --disable-pip-version-check -r (Join-Path $media 'requirements-core.txt')
  if ($LASTEXITCODE -ne 0) { Warn 'The video checker could not be installed. Everything else works.' }
  else {
    Write-Host 'Installing speech to text for video captions (a few minutes the first time)'
    & $python -m pip install --quiet --disable-pip-version-check -r (Join-Path $media 'requirements.txt')
    if ($LASTEXITCODE -ne 0) { Warn 'Speech to text could not be installed, so videos get no captions. Everything else works.' }
  }
} else { Warn 'Python 3.12 is missing, so uploaded videos cannot be checked. Install it with: winget install Python.Python.3.12' }
& "$PSScriptRoot\start.ps1"
if ($LASTEXITCODE) { exit $LASTEXITCODE }
Write-Host "`nNext: create your account in the browser. Then run add-companies.bat to add Healthrix, Accredited Billing and Pulse Pakistan."
