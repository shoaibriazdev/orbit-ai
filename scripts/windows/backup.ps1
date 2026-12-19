# Saves the database and all uploaded files to data\backups and reads both back to check them.
. "$PSScriptRoot\common.ps1"
Need-Tools
Start-Databases
Backup-Orbit
$storage = Join-Path $root 'data\storage'
if (Test-Path $storage) {
  $file = "files-$(Get-Date -Format 'yyyy-MM-dd-HHmmss').tar"
  & "$env:SystemRoot\System32\tar.exe" -cf (Join-Path $backups $file) -C (Join-Path $root 'data') storage
  if ($LASTEXITCODE -ne 0) { Fail 'The file backup failed.' }
  $count = @(& "$env:SystemRoot\System32\tar.exe" -tf (Join-Path $backups $file)).Count
  if ($LASTEXITCODE -ne 0 -or -not $count) { Fail 'The file backup could not be read back.' }
  Write-Host "Files: data\backups\$file ($count entries)"
}
Warn 'Also keep a private copy of the file .env. It holds MASTER_KEY, which opens the saved AI keys.'
