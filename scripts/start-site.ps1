# Starts the Cartel Play API server and the permanent Cloudflare named tunnel,
# then prints the live links. Run it after every PC restart:
#   powershell -ExecutionPolicy Bypass -File scripts\start-site.ps1
#
# The named tunnel keeps the same links on every run:
#   https://app.cartelplay.dpdns.org   (site)
#   https://game.cartelplay.dpdns.org  (game files)
# It needs the domain on Cloudflare plus cert.pem and the tunnel credentials in
# %USERPROFILE%\.cloudflared (already configured on this PC).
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
$tunnelName = 'cartel-play'
$appUrl = 'https://app.cartelplay.dpdns.org'
$gameUrl = 'https://game.cartelplay.dpdns.org'

function Stop-Previous {
  $pids = @()
  foreach ($port in 5174, 5175) {
    $pids += Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess
  }
  $pids += Get-CimInstance Win32_Process -Filter "Name='cloudflared.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -match 'tunnel( run| --url)' } |
    Select-Object -ExpandProperty ProcessId
  foreach ($pidValue in ($pids | Sort-Object -Unique)) {
    if ($pidValue) { Stop-Process -Id $pidValue -Force -ErrorAction SilentlyContinue }
  }
  Start-Sleep -Milliseconds 1200
}

Stop-Previous

# Start the named tunnel (same hostnames every time).
$tunnelLog = Join-Path $work 'tunnel.log'
Remove-Item $tunnelLog -ErrorAction SilentlyContinue
Start-Process -FilePath $cloudflared -ArgumentList @('tunnel', 'run', $tunnelName) `
  -RedirectStandardError $tunnelLog -RedirectStandardOutput "$tunnelLog.out" -WindowStyle Hidden | Out-Null
$tunnelUp = $false
for ($i = 0; $i -lt 40; $i++) {
  Start-Sleep -Milliseconds 500
  if (Select-String -Path $tunnelLog, "$tunnelLog.out" -Pattern 'Registered tunnel connection' -ErrorAction SilentlyContinue) {
    $tunnelUp = $true
    break
  }
}
if (-not $tunnelUp) { throw "Cloudflare tunnel did not connect. Check $tunnelLog" }

# Start the API server with the permanent origins.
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
  "These links stay the same on every run. The site runs while this PC is on."
)
$lines | ForEach-Object { Write-Host $_ }
$lines | Set-Content (Join-Path $root 'CURRENT_LINKS.txt')
