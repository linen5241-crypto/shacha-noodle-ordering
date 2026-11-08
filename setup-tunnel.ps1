# 建命名隧道并绑定 api.lin11.top
#
# 前置：已经执行过 cloudflared tunnel login 并在浏览器里授权了 lin11.top
#       （会生成 %USERPROFILE%\.cloudflared\cert.pem）
#
# 用法：powershell -ExecutionPolicy Bypass -File .\setup-tunnel.ps1
# 卸载：powershell -ExecutionPolicy Bypass -File .\setup-tunnel.ps1 -Cleanup

param(
  [string]$TunnelName = 'shacha',
  [string]$Hostname   = 'api.lin11.top',
  [string]$Service    = 'http://localhost:3000',
  [switch]$Cleanup
)

$ErrorActionPreference = 'Continue'
$Cloudflared = 'C:\Program Files (x86)\cloudflared\cloudflared.exe'
$CfDir  = Join-Path $env:USERPROFILE '.cloudflared'
$Cert   = Join-Path $CfDir 'cert.pem'
$Config = Join-Path $CfDir 'config.yml'

function Fail($msg) { Write-Host "[x] $msg" -ForegroundColor Red; exit 1 }

if (-not (Test-Path $Cloudflared)) { Fail "找不到 cloudflared：$Cloudflared" }

if ($Cleanup) {
  & $Cloudflared tunnel cleanup $TunnelName 2>&1 | Out-Null
  & $Cloudflared tunnel delete -f $TunnelName 2>&1 | Out-Null
  Get-Process cloudflared -ErrorAction SilentlyContinue |
    Where-Object { $_.Id -ne $PID } | Stop-Process -Force -ErrorAction SilentlyContinue
  Write-Host "已删除隧道 $TunnelName（DNS 记录需去 Cloudflare 面板手动删）" -ForegroundColor Yellow
  exit 0
}

if (-not (Test-Path $Cert)) {
  Write-Host '[x] 还没有 cert.pem —— 浏览器授权没完成。' -ForegroundColor Red
  Write-Host '    先跑：cloudflared tunnel login，然后在浏览器点 lin11.top 完成授权。' -ForegroundColor Yellow
  exit 1
}
Write-Host "[1/5] 证书就绪：$Cert" -ForegroundColor Green

# ---------- 2. 创建隧道（已存在则复用） ----------
Write-Host "[2/5] 检查隧道 $TunnelName"
$existing = & $Cloudflared tunnel list 2>&1 | Out-String
$tunnelId = $null
if ($existing -match "(?m)^\s*([0-9a-f-]{36})\s+$TunnelName\s") {
  $tunnelId = $Matches[1]
  Write-Host "      已存在，复用 ID：$tunnelId" -ForegroundColor Green
} else {
  $out = & $Cloudflared tunnel create $TunnelName 2>&1 | Out-String
  Write-Host $out
  if ($out -match '([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})') {
    $tunnelId = $Matches[1]
    Write-Host "      新建成功 ID：$tunnelId" -ForegroundColor Green
  } else {
    Fail '创建隧道失败，检查上面的输出'
  }
}

$CredFile = Join-Path $CfDir "$tunnelId.json"
if (-not (Test-Path $CredFile)) { Fail "找不到凭据文件：$CredFile" }

# ---------- 3. 绑定 DNS ----------
Write-Host "[3/5] 添加 DNS 记录 $Hostname -> $tunnelId.cfargotunnel.com"
& $Cloudflared tunnel route dns $TunnelName $Hostname 2>&1 | ForEach-Object { Write-Host "      $_" }

# ---------- 4. 写 config.yml ----------
Write-Host "[4/5] 写配置 $Config"
$configText = @"
tunnel: $tunnelId
credentials-file: $CredFile

ingress:
  - hostname: $Hostname
    service: $Service
  - service: http_status:404
"@
# 备份已有配置
if (Test-Path $Config) {
  Copy-Item $Config "$Config.bak" -Force
  Write-Host '      已备份旧配置为 config.yml.bak' -ForegroundColor DarkGray
}
Set-Content -Path $Config -Value $configText -Encoding ASCII
Get-Content $Config

# ---------- 5. 启动 ----------
Write-Host "[5/5] 停掉旧的隧道进程并启动新隧道"
Get-Process cloudflared -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Seconds 2
Start-Process -FilePath $Cloudflared `
  -ArgumentList '--no-autoupdate', 'tunnel', '--config', $Config, 'run', $TunnelName `
  -WindowStyle Hidden
Start-Sleep -Seconds 8

Write-Host ''
Write-Host '=== 自检 ===' -ForegroundColor Cyan
try {
  $h = Invoke-RestMethod "https://$Hostname/api/v1/health" -TimeoutSec 25
  Write-Host "  ✓ https://$Hostname/api/v1/health -> $($h.data.status)" -ForegroundColor Green
} catch {
  Write-Host "  ! HTTPS 还没通（DNS 传播需 1-5 分钟）：$($_.Exception.Message)" -ForegroundColor Yellow
}
Write-Host ''
Write-Host '查看隧道日志：' -ForegroundColor Cyan
Write-Host "  Get-ChildItem `"$CfDir`" ; cloudflared tunnel info $TunnelName"
