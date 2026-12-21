# Captures docs/screenshots/*.png from the static demo with Microsoft Edge in headless mode.
#   npm run demo:data ; pwsh scripts/screenshots.ps1
# Windows. Uses only Edge, which is installed with Windows. Nothing is sent anywhere.

param(
  [string]$Edge = "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
  [string]$Size = '1440,900'
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$demo = Join-Path $root 'demo\index.html'
$out = Join-Path $root 'docs\screenshots'
if (-not (Test-Path $Edge)) { throw "Microsoft Edge not found at $Edge. Pass -Edge <path>." }
New-Item -ItemType Directory -Force $out | Out-Null

$url = 'file:///' + (($demo -replace '\\', '/') -replace ' ', '%20')
$edgeProfile = Join-Path $root '.edge-screenshot-profile'

foreach ($view in 'capture', 'register', 'event', 'teams', 'copilot', 'portal') {
  $png = Join-Path $out "$view.png"
  $ErrorActionPreference = 'Continue'
  & $Edge --headless=new --disable-gpu --hide-scrollbars --no-first-run "--user-data-dir=$edgeProfile" `
    "--window-size=$Size" "--screenshot=$png" "$url#$view" 2>$null | Out-Null
  $ErrorActionPreference = 'Stop'
  Start-Sleep -Milliseconds 300
  if (Test-Path $png) { Write-Host "Wrote docs/screenshots/$view.png" } else { Write-Warning "No screenshot for $view" }
}

Remove-Item -Recurse -Force $edgeProfile -ErrorAction SilentlyContinue
