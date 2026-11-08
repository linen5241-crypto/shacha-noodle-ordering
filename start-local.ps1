# 一键启动本机环境（MariaDB + API + 商家后台）
#
# 用法：右键「使用 PowerShell 运行」，或在 PowerShell 里执行：
#   powershell -ExecutionPolicy Bypass -File .\start-local.ps1
#
# 说明：商家后台由 API 服务同端口托管，不用单独开前端服务。

$ErrorActionPreference = 'Continue'
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$DbHome   = 'D:\Desktop\DSH_Test\.local-mariadb\mariadb-11.4.13-winx64'
$DbIni    = 'D:\Desktop\DSH_Test\.local-mariadb\my.ini'
$NodeExe  = 'D:\Software\nodejs\node.exe'

Write-Host '=== 沙茶面点单 · 本机启动 ===' -ForegroundColor Cyan

# ---------- 1. MariaDB ----------
$dbRunning = Get-CimInstance Win32_Process -Filter "Name='mysqld.exe'" -ErrorAction SilentlyContinue
if ($dbRunning) {
  Write-Host "[1/3] MariaDB 已在运行 (PID $($dbRunning.ProcessId))" -ForegroundColor Green
} else {
  if (-not (Test-Path (Join-Path $DbHome 'bin\mysqld.exe'))) {
    Write-Host "[1/3] 找不到 MariaDB：$DbHome" -ForegroundColor Red
    Write-Host '      请确认路径，或改为你机器上的安装位置。' -ForegroundColor Yellow
  } else {
    Start-Process -FilePath (Join-Path $DbHome 'bin\mysqld.exe') `
      -ArgumentList "--defaults-file=$DbIni", '--console' `
      -WorkingDirectory $DbHome -WindowStyle Hidden
    Write-Host '[1/3] MariaDB 启动中…' -ForegroundColor Yellow
    Start-Sleep -Seconds 5
  }
}

# ---------- 2. API + 商家后台 ----------
$apiRunning = Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue |
  Where-Object { $_.CommandLine -match 'src\\index\.js' }
if ($apiRunning) {
  Write-Host "[2/3] API 已在运行 (PID $($apiRunning.ProcessId))" -ForegroundColor Green
} else {
  Start-Process -FilePath $NodeExe -ArgumentList 'src/index.js' `
    -WorkingDirectory (Join-Path $Root 'server') -WindowStyle Hidden
  Write-Host '[2/3] API 启动中…' -ForegroundColor Yellow
  Start-Sleep -Seconds 5
}

# ---------- 3. 自检 ----------
Write-Host '[3/3] 自检：' -ForegroundColor Cyan
$lan = (Get-NetIPAddress -AddressFamily IPv4 |
  Where-Object { $_.IPAddress -match '^(192\.168|10\.|172\.(1[6-9]|2[0-9]|3[01])\.)' } |
  Select-Object -First 1).IPAddress

try {
  $h = Invoke-RestMethod 'http://localhost:3000/api/v1/health' -TimeoutSec 8
  if ($h.data.status -eq 'ok') { Write-Host '  ✓ API 正常' -ForegroundColor Green }
} catch {
  Write-Host "  ✗ API 无响应：$($_.Exception.Message)" -ForegroundColor Red
}

Write-Host ''
Write-Host '访问地址：' -ForegroundColor Cyan
Write-Host '  商家后台（本机）    http://localhost:3000/'
if ($lan) {
  Write-Host "  商家后台（同网设备） http://${lan}:3000/" -ForegroundColor Green
  Write-Host "  小程序 API 地址      http://${lan}:3000/api/v1"
}
Write-Host ''
Write-Host '账号：admin / admin123（上线前务必修改）' -ForegroundColor Yellow
Write-Host ''
Write-Host '手机访问不了？用管理员 PowerShell 放行端口：' -ForegroundColor Yellow
Write-Host '  netsh advfirewall firewall add rule name="Shacha3000" dir=in action=allow protocol=TCP localport=3000'
