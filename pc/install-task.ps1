# 注册每天 20:00 的续火花定时任务（不需要管理员，注册到当前用户下）
$ErrorActionPreference = 'Stop'

$pcDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$bat = Join-Path $pcDir 'run.bat'
if (-not (Test-Path $bat)) { throw "找不到 run.bat：$bat" }

$action = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument ('/c "' + $bat + '"') -WorkingDirectory $pcDir
$trigger = New-ScheduledTaskTrigger -Daily -At '20:00'
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
$principal = New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType Interactive -RunLevel Limited

Register-ScheduledTask -TaskName 'DouyinFire' -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Description '抖音续火花每日自动发送' -Force | Out-Null

$t = Get-ScheduledTask -TaskName 'DouyinFire'
Write-Host "已注册任务：$($t.TaskName)  状态：$($t.State)"
Write-Host "触发时间：$($t.Triggers[0].StartBoundary)"
Write-Host "执行命令：$($t.Actions[0].Execute) $($t.Actions[0].Arguments)"
Write-Host ''
Write-Host '立刻测试：  schtasks /run /tn "DouyinFire"'
Write-Host '删除任务：  schtasks /delete /tn "DouyinFire" /f'
