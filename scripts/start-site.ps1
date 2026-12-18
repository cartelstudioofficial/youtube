# Starts the Cartel Play API server and its two Cloudflare quick tunnels,
# then prints the live links. Run it after every PC restart:
#   powershell -ExecutionPolicy Bypass -File scripts\start-site.ps1
#
# Quick-tunnel links change on every run. For a permanent link, add a domain
# to Cloudflare and use a named tunnel instead.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$work = Join-Path $env:LOCALAPPDATA 'cartel-play'
New-Item -ItemType Directory -Force -Path $work | Out-Null
$cloudflared = Join-Path $work 'cloudflared.exe'
if (-not (Test-Path $cloudflared)) {
  $bundled = 'C:\Users\HARSH\AppData\Local\Temp\opencode\cloudflared.exe'
  if (Test-Path $bundled) { Copy-Item $bundled $cloudflared }
  else { throw "cloudflared.exe not found. Download it to $cloudflared first." }
}

function Stop-Previous {
  $pids = @()
  foreach ($port in 5174, 5175) {
    $pids += Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess
  }
  $pids += Get-CimInstance Win32_Process -Filter "Name='cloudflared.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -match 'tunnel\s+--url\s+http://localhost:517' } |
    Select-Object -ExpandProperty ProcessId
  foreach ($pidValue in ($pids | Sort-Object -Unique)) {
    if ($pidValue) { Stop-Process -Id $pidValue -Force -ErrorAction SilentlyContinue }
  }
  Start-Sleep -Milliseconds 1200
}

function Start-Tunnel([string]$name, [int]$port) {
  $log = Join-Path $work "cf-$name.log"
  Remove-Item $log -ErrorAction SilentlyContinue
  Start-Process -FilePath $cloudflared -ArgumentList @('tunnel', '--url', "http://localhost:$port", '--no-autoupdate') `
    -RedirectStandardError $log -RedirectStandardOutput "$log.out" -WindowStyle Hidden | Out-Null
  for ($i = 0; $i -lt 40; $i++) {
    Start-Sleep -Milliseconds 500
    $match = Select-String -Path $log, "$log.out" -Pattern 'https://[a-z0-9-]+\.trycloudflare\.com' -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($match) { return $match.Matches[0].Value }
  }
  throw "Tunnel for port $port did not start. Check $log"
}

Stop-Previous
$appUrl = Start-Tunnel 'app' 5174
$gameUrl = Start-Tunnel 'games' 5175

$env:NODE_ENV = 'production'
$env:PUBLIC_ORIGIN = $appUrl
$env:GAME_ORIGIN = $gameUrl
$env:ALLOWED_ORIGINS = "$appUrl,http://localhost:5173,http://localhost:5174"
$serverLog = Join-Path $work 'server.log'
Start-Process -FilePath 'node' -ArgumentList @('dist/index.js') -WorkingDirectory (Join-Path $root 'server') `
  -RedirectStandardOutput $serverLog -RedirectStandardError "$serverLog.err" -WindowStyle Hidden | Out-Null

$healthy = $false
for ($i = 0; $i -lt 30; $i++) {
  Start-Sleep -Seconds 1
  try {
    $res = Invoke-WebRequest -UseBasicParsing 'http://localhost:5174/api/health' -TimeoutSec 3
    if ($res.StatusCode -eq 200) { $healthy = $true; break }
  } catch { }
}
if (-not $healthy) { throw "Server did not come up. Check $serverLog" }

$lines = @(
  "CARTEL PLAY LIVE LINKS  ($(Get-Date -Format 'yyyy-MM-dd HH:mm'))",
  "App:        $appUrl",
  "Play:       $appUrl/play/cartel-war",
  "Cartel War: $appUrl/game/cartel-war",
  "Game files: $gameUrl",
  "",
  "These links change every time. For a permanent link use a named Cloudflare tunnel with your own domain."
)
$lines | ForEach-Object { Write-Host $_ }
$lines | Set-Content (Join-Path $root 'CURRENT_LINKS.txt')
