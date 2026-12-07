param([switch]$CheckOnly)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$config = Get-Content (Join-Path $root 'data\server.json') -Encoding UTF8 -Raw | ConvertFrom-Json
if([int]$config.port -lt 1024 -or [int]$config.port -gt 65535 -or @($config.allowed_cidrs).Count -eq 0){throw 'Invalid server network configuration.'}
$rules=@(
 @{name='ClassroomLiveJavaLAN-HTTPS';protocol='TCP';port=[int]$config.port;remote=@($config.allowed_cidrs)},
 @{name='ClassroomLiveJavaLAN-Discovery';protocol='UDP';port=38443;remote=@($config.allowed_cidrs)}
)
if($CheckOnly){@{rules=$rules;firewall_changed=$false}|ConvertTo-Json -Depth 5 -Compress;exit 0}
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = New-Object Security.Principal.WindowsPrincipal($identity)
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
 Write-Host 'Right-click 03-Firewall.cmd and choose Run as administrator on the SERVER PC.'
 exit 1
}
foreach($rule in $rules){
 Get-NetFirewallRule -Name $rule.name -ErrorAction SilentlyContinue | Remove-NetFirewallRule
 New-NetFirewallRule -Name $rule.name -DisplayName $rule.name -Direction Inbound -Action Allow -Protocol $rule.protocol -LocalPort $rule.port -RemoteAddress $rule.remote -Profile Any | Out-Null
}
Write-Host "Allowed TCP $($config.port) and UDP 38443 only from $($config.allowed_cidrs -join ', ')."
Write-Host 'Browser video permissions are separate. Do not disable Windows Firewall.'
