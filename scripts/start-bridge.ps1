# 努力の仕組み化: bridge をまとめて起動する(start-bridge.cmd から呼ばれる)
# 1. Ollama が止まっていれば起動する
# 2. 必要な時だけビルドする(初回、またはコードが新しくなった時)
# 3. bridge を起動し、ブラウザでアプリを開く
# 4. config.local.json に Tailscale のホスト名があれば、Tailscale Serve を確かめる
# このウィンドウを閉じると bridge は止まる(Ollama と Tailscale Serve は残る)
param(
  [switch]$NoBrowser
)

$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$Host.UI.RawUI.WindowTitle = "努力の仕組み化 bridge"

$Root = Split-Path -Parent $PSScriptRoot
$Bridge = Join-Path $Root "bridge"
$Port = 8787
$OllamaUrl = "http://127.0.0.1:11434"
$ConfigPath = Join-Path $Bridge "config.local.json"

function Write-Step($text) { Write-Host "`n== $text" -ForegroundColor Cyan }
function Stop-WithMessage($text) {
  Write-Host "`n$text" -ForegroundColor Red
  Read-Host "Enter キーで閉じます"
  exit 1
}

# 設定ファイルの port と ollamaBaseUrl を読む(ない時は既定値)
$Config = $null
if (Test-Path $ConfigPath) {
  try { $Config = Get-Content $ConfigPath -Raw -Encoding UTF8 | ConvertFrom-Json } catch { Stop-WithMessage "bridge/config.local.json を読めませんでした: $($_.Exception.Message)" }
  if ($Config.port) { $Port = [int]$Config.port }
  if ($Config.ollamaBaseUrl) { $OllamaUrl = $Config.ollamaBaseUrl.TrimEnd("/") }
}
$AppUrl = "http://127.0.0.1:$Port/SystematizingEffort/"

function Test-Url($url) {
  try { Invoke-RestMethod -Uri $url -TimeoutSec 3 | Out-Null; return $true } catch { return $false }
}
function Test-Bridge {
  try { return (Invoke-RestMethod -Uri "http://127.0.0.1:$Port/api/health" -TimeoutSec 3).service -eq "effort-system-bridge" } catch { return $false }
}

# 中身のファイルのうち一番新しい更新時刻
function Get-Newest([string[]]$paths) {
  $newest = [datetime]::MinValue
  foreach ($p in $paths) {
    if (-not (Test-Path $p)) { continue }
    $items = Get-ChildItem $p -Recurse -File -ErrorAction SilentlyContinue | Where-Object { $_.FullName -notmatch "\\node_modules\\" }
    foreach ($i in $items) { if ($i.LastWriteTime -gt $newest) { $newest = $i.LastWriteTime } }
  }
  return $newest
}
function Invoke-Npm([string]$dir, [string[]]$npmArgs) {
  Push-Location $dir
  try {
    & npm.cmd @npmArgs
    if ($LASTEXITCODE -ne 0) { throw "npm $($npmArgs -join ' ') が失敗しました($dir)" }
  } finally { Pop-Location }
}

Write-Host "努力の仕組み化 bridge を起動します" -ForegroundColor Green

if (-not (Get-Command node -ErrorAction SilentlyContinue)) { Stop-WithMessage "Node.js が見つかりません。Node.js を入れてから、もう一度実行してください" }

# すでに動いていれば、ブラウザを開くだけにする
if (Test-Bridge) {
  Write-Host "bridge はすでに動いています。ブラウザで開きます"
  if (-not $NoBrowser) { Start-Process $AppUrl }
  Start-Sleep -Seconds 2
  exit 0
}

# --- 1. Ollama ---
Write-Step "Ollama を確かめています"
if (Test-Url "$OllamaUrl/api/version") {
  Write-Host "Ollama は動いています"
} else {
  $ollama = Get-Command ollama -ErrorAction SilentlyContinue
  $ollamaExe = if ($ollama) { $ollama.Source } else { Join-Path $env:LOCALAPPDATA "Programs\Ollama\ollama.exe" }
  if (-not (Test-Path $ollamaExe)) { Stop-WithMessage "Ollama が見つかりません。https://ollama.com/ から入れてください" }
  Write-Host "Ollama を起動します"
  Start-Process -FilePath $ollamaExe -ArgumentList "serve" -WindowStyle Hidden
  $ok = $false
  for ($i = 0; $i -lt 30; $i++) { Start-Sleep -Seconds 1; if (Test-Url "$OllamaUrl/api/version") { $ok = $true; break } }
  if (-not $ok) { Stop-WithMessage "Ollama が起動しませんでした" }
  Write-Host "Ollama を起動しました"
}

# --- 2. ビルド(必要な時だけ) ---
Write-Step "ビルドが必要か確かめています"
try {
  if (-not (Test-Path (Join-Path $Root "node_modules"))) { Write-Host "アプリの部品を入れます(初回だけ)"; Invoke-Npm $Root @("install") }
  if (-not (Test-Path (Join-Path $Bridge "node_modules"))) { Write-Host "bridge の部品を入れます(初回だけ)"; Invoke-Npm $Bridge @("install") }

  $appOut = Join-Path $Root "dist\index.html"
  $appSrc = Get-Newest @((Join-Path $Root "src"), (Join-Path $Root "public"), (Join-Path $Root "index.html"), (Join-Path $Root "vite.config.ts"), (Join-Path $Root "package.json"))
  if (-not (Test-Path $appOut) -or (Get-Item $appOut).LastWriteTime -lt $appSrc) {
    Write-Host "アプリをビルドします"; Invoke-Npm $Root @("run", "build")
  } else { Write-Host "アプリは最新です" }

  $bridgeOut = Join-Path $Bridge "dist\index.js"
  $bridgeSrc = Get-Newest @((Join-Path $Bridge "src"), (Join-Path $Bridge "package.json"))
  if (-not (Test-Path $bridgeOut) -or (Get-Item $bridgeOut).LastWriteTime -lt $bridgeSrc) {
    Write-Host "bridge をビルドします"; Invoke-Npm $Bridge @("run", "build")
  } else { Write-Host "bridge は最新です" }
} catch { Stop-WithMessage $_.Exception.Message }

# --- 3. Tailscale Serve(設定にホスト名がある時だけ) ---
$PhoneUrl = $null
if ($Config -and $Config.tailscaleHosts -and $Config.tailscaleHosts.Count -gt 0) {
  Write-Step "Tailscale Serve を確かめています"
  $ts = Join-Path $env:ProgramFiles "Tailscale\tailscale.exe"
  if (-not (Test-Path $ts)) {
    Write-Host "Tailscale が見つからないので、スマホからは開けません(PCでは使えます)" -ForegroundColor Yellow
  } else {
    $status = (& $ts serve status 2>&1) -join "`n"
    if ($status -match "127\.0\.0\.1:$Port") {
      Write-Host "Tailscale Serve は設定済みです"
    } else {
      Write-Host "Tailscale Serve を設定します"
      & $ts serve --bg $Port
      if ($LASTEXITCODE -ne 0) { Write-Host "Tailscale Serve を設定できませんでした。スマホからは開けません(PCでは使えます)" -ForegroundColor Yellow }
    }
    $PhoneUrl = "https://$($Config.tailscaleHosts[0])/SystematizingEffort/"
  }
}

# --- 4. bridge ---
Write-Step "bridge を起動します"
$proc = Start-Process -FilePath "node" -ArgumentList "dist/index.js" -WorkingDirectory $Bridge -NoNewWindow -PassThru
$ok = $false
for ($i = 0; $i -lt 30; $i++) {
  Start-Sleep -Seconds 1
  if ($proc.HasExited) { break }
  if (Test-Bridge) { $ok = $true; break }
}
if (-not $ok) { Stop-WithMessage "bridge が起動しませんでした。上のメッセージを見てください" }

Write-Host ""
Write-Host "準備ができました" -ForegroundColor Green
Write-Host "  PC:     $AppUrl"
if ($PhoneUrl) { Write-Host "  スマホ: $PhoneUrl" }
Write-Host "  このウィンドウを閉じると bridge は止まります" -ForegroundColor Yellow
if (-not $NoBrowser) { Start-Process $AppUrl }

Wait-Process -Id $proc.Id
Write-Host "`nbridge が止まりました" -ForegroundColor Yellow
Read-Host "Enter キーで閉じます"
