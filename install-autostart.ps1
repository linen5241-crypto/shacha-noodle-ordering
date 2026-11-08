# 注册「登录时自动启动」——用当前用户的注册表 Run 键实现，不需要管理员权限
#
# 用法：powershell -ExecutionPolicy Bypass -File .\install-autostart.ps1
# 卸载：powershell -ExecutionPolicy Bypass -File .\install-autostart.ps1 -Uninstall
#
# 为什么不用计划任务：本机无管理员权限，schtasks 会被拒绝（Access is denied）。
# 为什么不用启动文件夹：往 Startup 写 .vbs 被系统策略拦截。
# 注册表 HKCU\...\Run 是当前用户级自启，不需要提权，最稳。
#
# 限制：只在【用户登录后】触发。开机停在登录界面不会启动。

param([switch]$Uninstall)

$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Runner = Join-Path $Root 'run-stack.ps1'
$RunKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
$ValueName = 'ShachaStack'

if ($Uninstall) {
  if (Get-ItemProperty -Path $RunKey -Name $ValueName -ErrorAction SilentlyContinue) {
    Remove-ItemProperty -Path $RunKey -Name $ValueName -Force
    Write-Host "已移除开机自启：$ValueName" -ForegroundColor Yellow
  } else {
    Write-Host '本来就没有注册。' -ForegroundColor DarkGray
  }
  exit 0
}

if (-not (Test-Path $Runner)) {
  Write-Host "找不到 run-stack.ps1：$Runner" -ForegroundColor Red
  exit 1
}

$cmd = "powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$Runner`""

if (-not (Test-Path $RunKey)) { New-Item -Path $RunKey -Force | Out-Null }
New-ItemProperty -Path $RunKey -Name $ValueName -Value $cmd -PropertyType String -Force | Out-Null

$saved = (Get-ItemProperty -Path $RunKey -Name $ValueName).$ValueName
Write-Host '已注册开机自启' -ForegroundColor Green
Write-Host "  注册表：$RunKey"
Write-Host "  值名：  $ValueName"
Write-Host "  命令：  $saved"
Write-Host ''
Write-Host '立即测试（会静默启动并写日志）：' -ForegroundColor Cyan
Write-Host "  powershell -ExecutionPolicy Bypass -File `"$Runner`""
Write-Host '看日志：' -ForegroundColor Cyan
Write-Host "  Get-Content `"$Root\logs\stack.log`" -Tail 30"
Write-Host ''
Write-Host '取消自启：' -ForegroundColor Cyan
Write-Host '  powershell -ExecutionPolicy Bypass -File .\install-autostart.ps1 -Uninstall'
Write-Host ''
Write-Host '注意：这是「登录后」启动，不是「开机」启动。' -ForegroundColor Yellow
Write-Host '      重启后需要有人登录桌面；想无人值守请设置自动登录。' -ForegroundColor Yellow
