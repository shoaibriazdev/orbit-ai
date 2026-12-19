# Takes a backup, gets newer code when there is a remote, and starts Orbit again.
. "$PSScriptRoot\common.ps1"
Need-Tools
Start-Databases
Backup-Orbit
Stop-Orbit
if (git remote) {
  if (git status --porcelain --untracked-files=no) { Warn 'Some files were changed on this PC, so new code was not downloaded.' }
  else { Step 'Getting new code'; git pull --ff-only; if ($LASTEXITCODE -ne 0) { Fail 'New code could not be downloaded.' } }
} else { Write-Host 'No online copy of the code is set up. The code on this PC is used.' }
Step 'Installing packages'
npm install --no-audit --no-fund
if ($LASTEXITCODE -ne 0) { Fail 'npm install failed. See the messages above.' }
& "$PSScriptRoot\start.ps1"
