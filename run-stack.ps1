# 后台常驻：MariaDB + API + Cloudflare 隧道
#
# 由 install-autostart.ps1 注册为「登录时启动」，也可以手动跑。
# 日志：logs\stack.log
#
# 三者都做「已在运行就跳过」判断，重复执行安全。

$ErrorActionPreference = 'Continue'
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$LogDir = Join-Path $Root 'logs'
if (-not (Test-Path $LogDir)) { New-Item -ItemType Directory -Path $LogDir -Force | Out-Null }
$Log = Join-Path $LogDir 'stack.log'

# ---- 可改配置 ----
$DbHome    = 'D:\Desktop\DSH_Test\.local-mariadb\mariadb-11.4.13-winx64'
$DbIni     = 'D:\Desktop\DSH_Test\.local-mariadb\my.ini'
$NodeExe   = 'D:\Software\nodejs\node.exe'
$Cloudflared = 'C:\Program Files (x86)\cloudflared\cloudflared.exe'
$TunnelName  = 'shacha'    # cloudflared tunnel create 时用的名字
# --------------------

function Write-Log($msg) {
  $line = ('[{0}] {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $msg)
  Add-Content -Path $Log -Value $line -Encoding UTF8
  Write-Host $line
}

function Test-Running($name, $pattern) {
  return [bool](Get-CimInstance Win32_Process -Filter "Name='$name'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -match $pattern })
}

Write-Log '=== run-stack 启动 ==='

# ---------- 1. MariaDB ----------
if (Test-Running 'mysqld.exe' 'mysqld') {
  Write-Log 'MariaDB 已在运行，跳过'
} elseif (Test-Path (Join-Path $DbHome 'bin\mysqld.exe')) {
  Start-Process -FilePath (Join-Path $DbHome 'bin\mysqld.exe') `
    -ArgumentList "--defaults-file=$DbIni", '--console' `
    -WorkingDirectory $DbHome -WindowStyle Hidden
  Write-Log 'MariaDB 已启动'
  Start-Sleep -Seconds 6
} else {
  Write-Log "错误：找不到 mysqld（$DbHome）"
}

# ---------- 2. API ----------
if (Test-Running 'node.exe' 'src[\\/]index\.js') {
  Write-Log 'API 已在运行，跳过'
} elseif (Test-Path $NodeExe) {
  Start-Process -FilePath $NodeExe -ArgumentList 'src/index.js' `
    -WorkingDirectory (Join-Path $Root 'server') -WindowStyle Hidden
  Write-Log 'API 已启动'
  Start-Sleep -Seconds 5
} else {
  Write-Log "错误：找不到 node（$NodeExe）"
}

# ---------- 3. Cloudflare 隧道 ----------
$cfConfig = Join-Path $env:USERPROFILE '.cloudflared\config.yml'
if (Test-Running 'cloudflared.exe' 'tunnel.*run') {
  Write-Log '隧道已在运行，跳过'
} elseif ((Test-Path $Cloudflared) -and (Test-Path $cfConfig)) {
  Start-Process -FilePath $Cloudflared `
    -ArgumentList '--no-autoupdate', 'tunnel', '--config', $cfConfig, 'run', $TunnelName `
    -WindowStyle Hidden
  Write-Log 'Cloudflare 隧道已启动'
  Start-Sleep -Seconds 4
} else {
  Write-Log '隧道未启动：缺少 cloudflared 或 config.yml'
}

# ---------- 4. 自检 ----------
try {
  $h = Invoke-RestMethod 'http://localhost:3000/api/v1/health' -TimeoutSec 10
  Write-Log ('API 自检：' + $h.data.status)
} catch {
  Write-Log ('API 自检失败：' + $_.Exception.Message)
}

Write-Log '=== run-stack 结束 ==='
