param([Parameter(Mandatory=$true)][string]$ExpectedSha256,[switch]$Approved,[switch]$CheckOnly)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
try {
 if ($ExpectedSha256 -notmatch '^[A-Fa-f0-9]{64}$') { throw '인증서 지문을 확인할 수 없습니다.' }
 $root = Split-Path $PSScriptRoot -Parent
 $path = Join-Path $root 'data\tls\classroom-ca.crt'
 $cert = New-Object Security.Cryptography.X509Certificates.X509Certificate2($path)
 if ($cert.HasPrivateKey) { throw '공개 인증서만 등록할 수 있습니다.' }
 $sha = [Security.Cryptography.SHA256]::Create()
 try { $actual = ([BitConverter]::ToString($sha.ComputeHash($cert.RawData))).Replace('-','') } finally { $sha.Dispose() }
 if ($actual -ine $ExpectedSha256) { throw '표시한 인증서 지문과 파일이 다릅니다. 등록하지 않았습니다.' }
 if ($cert.NotAfter -lt (Get-Date) -or $cert.NotBefore -gt (Get-Date)) { throw '인증서 유효기간을 확인하세요.' }
 $basic = $cert.Extensions | Where-Object { $_.Oid.Value -eq '2.5.29.19' }
 if (-not $basic -or -not $basic.CertificateAuthority) { throw '서버의 CA 인증서가 아닙니다.' }
 if ($CheckOnly) { Write-Output ('Certificate check OK: ' + $actual); exit 0 }
 if (-not $Approved) { throw '앱에서 인증서 등록 내용을 확인하고 직접 승인한 경우에만 진행할 수 있습니다.' }
 $store = New-Object Security.Cryptography.X509Certificates.X509Store('Root','CurrentUser')
 try { $store.Open([Security.Cryptography.X509Certificates.OpenFlags]::ReadWrite); $store.Add($cert) } finally { $store.Close() }
 Write-Output '현재 Windows 사용자 계정에 서버 CA 인증서를 등록했습니다.'
 exit 0
} catch { Write-Output $_.Exception.Message; exit 1 }
