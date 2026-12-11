# Loads KEY=VALUE lines from the project .env into the current PowerShell session.
$envFile = Join-Path (Resolve-Path (Join-Path $PSScriptRoot '..')) '.env'
Get-Content $envFile | ForEach-Object {
  $line = $_.Trim()
  if ($line -and -not $line.StartsWith('#') -and $line.Contains('=')) {
    $i = $line.IndexOf('=')
    [Environment]::SetEnvironmentVariable($line.Substring(0, $i).Trim(), $line.Substring($i + 1).Trim(), 'Process')
  }
}
