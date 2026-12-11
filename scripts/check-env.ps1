# Windows environment check for AI Social OS. Run in PowerShell:
#   powershell -ExecutionPolicy Bypass -File scripts\check-env.ps1
$ErrorActionPreference = 'SilentlyContinue'
function Show($name, $cmd) {
  $v = & $cmd 2>$null | Select-Object -First 1
  if ($v) { Write-Host ("[OK]      {0,-16} {1}" -f $name, $v) -ForegroundColor Green }
  else    { Write-Host ("[MISSING] {0}" -f $name) -ForegroundColor Yellow }
}
Show 'Node.js'      { node --version }
Show 'npm'          { npm --version }
Show 'pnpm'         { pnpm --version }
Show 'Python'       { python --version }
Show 'Git'          { git --version }
Show 'FFmpeg'       { ffmpeg -version }
Show 'Docker'       { docker --version }
Show 'Docker engine'{ docker info --format '{{.ServerVersion}}' }
Show 'WSL'          { wsl --version }
$cs = Get-CimInstance Win32_ComputerSystem
$cpu = Get-CimInstance Win32_Processor | Select-Object -First 1
Write-Host ("RAM:  {0:N1} GB" -f ($cs.TotalPhysicalMemory / 1GB))
Write-Host ("CPU:  {0} ({1} cores / {2} threads)" -f $cpu.Name.Trim(), $cpu.NumberOfCores, $cpu.NumberOfLogicalProcessors)
Get-CimInstance Win32_VideoController | ForEach-Object { Write-Host ("GPU:  {0} ({1:N1} GB)" -f $_.Name, ($_.AdapterRAM / 1GB)) }
Show 'NVIDIA driver'{ nvidia-smi --query-gpu=name,driver_version --format=csv,noheader }
$free = (Get-PSDrive C).Free / 1GB
Write-Host ("Disk C: free {0:N1} GB" -f $free)
