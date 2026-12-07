param([switch]$CheckOnly, [switch]$Remove, [string]$CertificatePath, [string]$ExpectedSha256, [string]$ServerUrl, [switch]$OpenAfterInstall, [switch]$UnverifiedFirstUse)
$ErrorActionPreference = 'Stop'
try {
 $manifestPath = Join-Path $PSScriptRoot 'certificate.json'
 $manifest = $null
 if (Test-Path -LiteralPath $manifestPath) {
  $manifest = Get-Content -LiteralPath $manifestPath -Raw -Encoding UTF8 | ConvertFrom-Json
  if ($manifest.sha256 -notmatch '^[A-Fa-f0-9]{64}$') { throw '인증서 지문 정보가 올바르지 않습니다.' }
 }
 if (-not $CertificatePath) { $CertificatePath = Join-Path $PSScriptRoot 'classroom-ca.crt' }
 if (-not (Test-Path -LiteralPath $CertificatePath -PathType Leaf)) {
  if ($CheckOnly) { throw '운영자가 제공한 공개 CA 인증서가 필요합니다.' }
  Add-Type -AssemblyName System.Windows.Forms
  $picker = New-Object Windows.Forms.OpenFileDialog
  $picker.Title = '운영자가 제공한 classroom-ca.crt 공개 인증서를 선택하세요'
  $picker.Filter = '공개 CA 인증서 (*.crt;*.cer)|*.crt;*.cer'
  try { if ($picker.ShowDialog() -ne [Windows.Forms.DialogResult]::OK) { exit 0 }; $CertificatePath = $picker.FileName } finally { $picker.Dispose() }
 }
 $cert = New-Object Security.Cryptography.X509Certificates.X509Certificate2($CertificatePath)
 $sha = [Security.Cryptography.SHA256]::Create()
 try { $actual = ([BitConverter]::ToString($sha.ComputeHash($cert.RawData))).Replace('-','') } finally { $sha.Dispose() }
 if ($manifest -and $actual -ine $manifest.sha256) { throw '인증서 지문이 다릅니다. 운영자에게 원본 ZIP을 다시 받으세요.' }
 if ($ExpectedSha256 -and ($ExpectedSha256 -notmatch '^[A-Fa-f0-9]{64}$' -or $actual -ine $ExpectedSha256)) { throw '운영자가 제공한 지문과 인증서가 다릅니다. 등록하지 않았습니다.' }
 if ($OpenAfterInstall -and ($ServerUrl -notmatch '^https://[0-9.]+(:[0-9]+)?/$' -or $Remove)) { throw '접속 주소를 확인하세요.' }
 if ($cert.HasPrivateKey) { throw '공개 인증서만 등록할 수 있습니다.' }
 $basic = $cert.Extensions | Where-Object { $_.Oid.Value -eq '2.5.29.19' }
 if (-not $basic -or -not $basic.CertificateAuthority) { throw 'CA 인증서가 아닙니다.' }
 if (-not $Remove -and ($cert.NotAfter -lt (Get-Date) -or $cert.NotBefore -gt (Get-Date))) { throw '인증서 유효기간을 확인하세요.' }
 if ($CheckOnly) { Write-Output ('Certificate-only package OK: ' + $actual); exit 0 }
 if ($OpenAfterInstall) {
  $alreadyTrusted=$false
  foreach($location in @('CurrentUser','LocalMachine')) {
   $existing=New-Object Security.Cryptography.X509Certificates.X509Store('Root',$location)
   try { $existing.Open([Security.Cryptography.X509Certificates.OpenFlags]::ReadOnly); foreach($item in $existing.Certificates) { if([Convert]::ToBase64String($item.RawData) -ceq [Convert]::ToBase64String($cert.RawData)) { $alreadyTrusted=$true;break } } } catch {} finally { $existing.Close() }
  }
  if($alreadyTrusted) { try { Start-Process -FilePath $ServerUrl | Out-Null } catch { Add-Type -AssemblyName System.Windows.Forms; [Windows.Forms.MessageBox]::Show("인증서는 이미 등록되어 있습니다. 브라우저에서 직접 접속하세요.`n$ServerUrl",'Classroom Live') | Out-Null };exit 0 }
 }
 Add-Type -AssemblyName System.Windows.Forms
 $action = if ($Remove) { '제거' } else { '등록' }
 $address = if ($ServerUrl) { $ServerUrl } elseif ($manifest) { $manifest.url } else { '운영자에게 별도로 받은 내부망 주소를 사용하세요.' }
 $message = "운영자가 제공한 원본과 아래 SHA-256 지문이 같은지 확인하세요.`n`n접속 주소: $address`n인증서 파일: $CertificatePath`n인증서 SHA-256:`n$actual`n`n현재 Windows 사용자 계정의 신뢰할 수 있는 루트 인증서에서 이 CA를 ${action}합니다. 등록하면 이 CA가 발급한 인증서를 신뢰하게 됩니다. 조직 정책으로 제한되면 담당자에게 요청하세요.`n`n서버 앱·Java 설치나 바탕화면 변경은 하지 않습니다.`n${action}할까요?"
 if($UnverifiedFirstUse) {
  $message="처음 연결하는 서버의 인증서를 자동으로 가져왔습니다.`n`n접속 주소: $address`nCA SHA-256:`n$actual`n`n운영자에게 별도로 받은 지문과 비교하지 않은 첫 연결입니다. HTTPS 인증서의 연결 관계는 확인했지만, 이 서버가 의도한 운영자의 서버인지는 자동으로 증명하지 못합니다.`n본인이 접속하려는 서버 주소가 맞는지 확인하세요.`n`n승인하면 현재 Windows 사용자 계정에서 이 CA가 발급한 인증서를 신뢰하게 됩니다. Java나 서버 앱은 설치하지 않습니다.`n`n이 서버를 신뢰하고 사이트를 열까요?"
 }
 $choice = [Windows.Forms.MessageBox]::Show($message, "Classroom Live 인증서만 $action", [Windows.Forms.MessageBoxButtons]::YesNo, [Windows.Forms.MessageBoxIcon]::Warning, [Windows.Forms.MessageBoxDefaultButton]::Button2)
 if ($choice -ne [Windows.Forms.DialogResult]::Yes) { if($OpenAfterInstall){exit 2};exit 0 }
 $store = New-Object Security.Cryptography.X509Certificates.X509Store('Root','CurrentUser')
 try {
  $store.Open([Security.Cryptography.X509Certificates.OpenFlags]::ReadWrite)
  if ($Remove) { foreach ($item in $store.Certificates) { if ($item.RawData.Length -eq $cert.RawData.Length -and [Convert]::ToBase64String($item.RawData) -ceq [Convert]::ToBase64String($cert.RawData)) { $store.Remove($item) } } }
  else { $store.Add($cert) }
 } finally { $store.Close() }
 if(-not $OpenAfterInstall){[Windows.Forms.MessageBox]::Show("인증서 ${action}을 완료했습니다.`nChrome/Edge에 경고가 남으면 모든 창을 닫고 다시 열어 접속하세요.", 'Classroom Live') | Out-Null}
 if ($OpenAfterInstall) { try { Start-Process -FilePath $ServerUrl | Out-Null } catch { [Windows.Forms.MessageBox]::Show("등록은 완료했습니다. 브라우저에서 직접 접속하세요.`n$ServerUrl", 'Classroom Live') | Out-Null } }
} catch {
 if ($CheckOnly) { Write-Error $_.Exception.Message; exit 1 }
 Add-Type -AssemblyName System.Windows.Forms
 [Windows.Forms.MessageBox]::Show($_.Exception.Message, '인증서 처리 실패') | Out-Null
 exit 1
}
