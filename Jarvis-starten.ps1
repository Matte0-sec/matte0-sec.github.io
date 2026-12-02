$ErrorActionPreference = "Stop"
$serverPath = Join-Path $PSScriptRoot "desktop-server.ps1"
$statusUrl = "http://127.0.0.1:51827/desktop/status"
$websiteUrl = "https://matte0-sec.github.io/"

if (-not (Test-Path -LiteralPath $serverPath -PathType Leaf)) {
  Write-Error "desktop-server.ps1 wurde nicht gefunden. Bitte den gesamten Jarvis-Ordner herunterladen."
  exit 1
}

$serverReady = $false
try {
  $serverReady = (Invoke-RestMethod -Uri $statusUrl -TimeoutSec 2).ready -eq $true
} catch {
  Write-Host "Jarvis-Dienst ist noch nicht erreichbar; er wird gestartet."
}

if (-not $serverReady) {
  $server = Start-Process -FilePath "powershell.exe" -ArgumentList @(
    "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "`"$serverPath`""
  ) -PassThru

  for ($attempt = 0; $attempt -lt 20; $attempt++) {
    Start-Sleep -Milliseconds 500
    try {
      $serverReady = (Invoke-RestMethod -Uri $statusUrl -TimeoutSec 2).ready -eq $true
    } catch {
      $serverReady = $false
    }
    if ($serverReady) { break }
    $server.Refresh()
    if ($server.HasExited) { break }
  }
}

if (-not $serverReady) {
  Write-Error "Der Jarvis-Dienst ist nicht erreichbar. Bitte das Fenster des Dienstes auf Fehlermeldungen pruefen."
  exit 1
}

Write-Host "Jarvis-Dienst ist bereit. Die Webseite wird geoeffnet."
Start-Process $websiteUrl
