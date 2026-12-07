param([switch]$ConfigureFirewall,[string]$ShortcutDirectory,[switch]$FirewallOnly)
$ErrorActionPreference = 'Stop'
try {
 $root = Split-Path $PSScriptRoot -Parent
 if(-not $FirewallOnly){
  if ($ShortcutDirectory) { & (Join-Path $PSScriptRoot 'create-shortcut.ps1') -Quiet -ShortcutDirectory $ShortcutDirectory }
  else { & (Join-Path $PSScriptRoot 'create-shortcut.ps1') -Quiet }
  if ($LASTEXITCODE -and $LASTEXITCODE -ne 0) { throw '바탕화면 바로가기를 만들지 못했습니다.' }
 }
 if ($ConfigureFirewall) {
  $firewallScript = Join-Path $PSScriptRoot 'firewall.ps1'
  $process = Start-Process -FilePath 'powershell.exe' -Verb RunAs -WindowStyle Hidden -Wait -PassThru -ArgumentList @('-NoProfile','-WindowStyle','Hidden','-ExecutionPolicy','Bypass','-File',('"' + $firewallScript + '"'))
  if ($process.ExitCode -ne 0) { throw '방화벽 설정이 완료되지 않았습니다. 참여자 접속 전에 03-Firewall.cmd를 관리자 권한으로 실행하세요.' }
 }
 exit 0
} catch { Write-Output $_.Exception.Message; exit 1 }
