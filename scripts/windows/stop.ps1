# Stops Orbit. The databases keep running; add -Databases to stop them too. No data is deleted.
param([switch]$Databases)
. "$PSScriptRoot\common.ps1"
Stop-Orbit
if ($Databases) { docker stop aisos-pg aisos-valkey }
Write-Host 'Orbit is stopped.'
