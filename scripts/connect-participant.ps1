param([string]$ServerAddress,[string]$ExpectedSha256,[switch]$CheckOnly,[switch]$AllowFirstUse,[switch]$PackageCheck)
$ErrorActionPreference='Stop'
if($PackageCheck) {
 $tokens=$null;$errors=$null
 [Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot 'Install-Certificate.ps1'),[ref]$tokens,[ref]$errors) | Out-Null
 if($errors.Count -ne 0){exit 1};exit 0
}
# Windows PowerShell 5.1 / .NET Framework. No Java or external runtime download.
if (-not ('ClassroomLive.CertificateDownload' -as [type])) {
 Add-Type -TypeDefinition @'
using System;
using System.IO;
using System.Net;
using System.Net.Security;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
namespace ClassroomLive {
 public sealed class CertificateResult { public string Url; public string Sha256; public byte[] Certificate; public bool Pinned; }
 public static class CertificateDownload {
  public static CertificateResult Fetch(string address,string expected) { return Fetch(address,expected,false); }
  public static CertificateResult Fetch(string address,string expected,bool allowFirstUse) {
   if(address!=null && System.Text.RegularExpressions.Regex.IsMatch(address.Trim(),"\\A[0-9]{1,3}(\\.[0-9]{1,3}){3}(:[0-9]{1,5})?/?\\z")) {
    string bare=address.Trim().TrimEnd('/');address="https://"+bare+(bare.IndexOf(':')<0?":8443":"")+"/";
   }
   Uri uri;
   if(address==null || address.Length>2048 || !Uri.TryCreate(address.Trim(),UriKind.Absolute,out uri) || uri.Scheme!="https" || uri.HostNameType!=UriHostNameType.IPv4 || uri.UserInfo!="" || uri.AbsolutePath!="/" || uri.Query!="")throw new ArgumentException("서버 앱의 접속정보 복사로 받은 HTTPS 주소를 입력하세요.");
   byte[] ip=IPAddress.Parse(uri.Host).GetAddressBytes();
   if(!(ip[0]==10 || ip[0]==127 || (ip[0]==172 && ip[1]>=16 && ip[1]<=31) || (ip[0]==192 && ip[1]==168)))throw new ArgumentException("내부망 IPv4 서버 주소만 사용할 수 있습니다.");
   string fragment=uri.Fragment;
   if(fragment!="") {
    if(!fragment.StartsWith("#ca-sha256=",StringComparison.Ordinal) || fragment.Length!=75)throw new ArgumentException("접속정보의 인증서 지문 형식을 확인하세요.");
    string supplied=fragment.Substring(11);
    if(!String.IsNullOrWhiteSpace(expected) && !String.Equals(expected.Trim(),supplied,StringComparison.OrdinalIgnoreCase))throw new ArgumentException("주소의 지문과 별도로 입력한 지문이 다릅니다.");
    expected=supplied;
   }
   expected=(expected??"").Trim().ToUpperInvariant();
   bool pinned=expected.Length>0;
   if((!pinned && !allowFirstUse) || (pinned && (expected.Length!=64 || !System.Text.RegularExpressions.Regex.IsMatch(expected,"\\A[0-9A-F]{64}\\z"))))throw new ArgumentException("서버 지문을 확인하세요. 주소만 사용하는 첫 연결은 사용자 승인 모드에서 진행합니다.");
   UriBuilder origin=new UriBuilder(uri);origin.Fragment="";string serverUrl=origin.Uri.AbsoluteUri;
   UriBuilder endpoint=new UriBuilder(origin.Uri);endpoint.Path="/classroom-ca.crt";
   HttpWebRequest request=(HttpWebRequest)WebRequest.Create(endpoint.Uri);
   request.Method="GET";request.AllowAutoRedirect=false;request.UseDefaultCredentials=false;request.Credentials=null;request.Proxy=null;
   request.Timeout=8000;request.ReadWriteTimeout=8000;request.KeepAlive=false;request.Pipelined=false;request.ConnectionGroupName=Guid.NewGuid().ToString("N");request.MaximumResponseHeadersLength=16;
   X509Certificate2 leaf=null;
   // This request fetches public certificate bytes only. It never authenticates,
   // follows redirects or downloads executable code. A supplied CA pin and the leaf's
   // cryptographic chain are checked below BEFORE any trust-store operation.
   // Address-only mode has no independent CA pin: enrollment must show first-use consent.
   request.ServerCertificateValidationCallback=delegate(object sender,X509Certificate cert,X509Chain chain,SslPolicyErrors errors) {
    if(cert==null || (errors & (SslPolicyErrors.RemoteCertificateNameMismatch|SslPolicyErrors.RemoteCertificateNotAvailable))!=0)return false;
    leaf=new X509Certificate2(cert.GetRawCertData());return true;
   };
   try {
    byte[] bytes;
    using(HttpWebResponse response=(HttpWebResponse)request.GetResponse()) {
     if(response.StatusCode!=HttpStatusCode.OK || response.ContentLength>32768)throw new InvalidOperationException("공개 인증서 응답을 확인할 수 없습니다.");
     using(Stream input=response.GetResponseStream())using(MemoryStream output=new MemoryStream()) {
      byte[] buffer=new byte[4096];int count;
      while((count=input.Read(buffer,0,buffer.Length))>0){if(output.Length+count>32768)throw new InvalidOperationException("인증서 응답 크기가 너무 큽니다.");output.Write(buffer,0,count);}bytes=output.ToArray();
     }
    }
    using(X509Certificate2 ca=new X509Certificate2(bytes)) {
     string hash;using(SHA256 sha=SHA256.Create())hash=BitConverter.ToString(sha.ComputeHash(ca.RawData)).Replace("-","");
     if(pinned && hash!=expected)throw new InvalidOperationException("운영자의 지문과 받은 인증서가 다릅니다. 등록하지 않았습니다.");
     bool authority=false;foreach(X509Extension extension in ca.Extensions)if(extension.Oid.Value=="2.5.29.19")authority=new X509BasicConstraintsExtension(extension,extension.Critical).CertificateAuthority;
     if(ca.HasPrivateKey || !authority || ca.NotBefore.ToUniversalTime()>DateTime.UtcNow || ca.NotAfter.ToUniversalTime()<DateTime.UtcNow)throw new InvalidOperationException("유효한 공개 CA 인증서가 아닙니다.");
     if(leaf==null)throw new InvalidOperationException("서버의 HTTPS 인증서를 확인하지 못했습니다.");
     using(X509Chain verification=new X509Chain()) {
      verification.ChainPolicy.ExtraStore.Add(ca);verification.ChainPolicy.RevocationMode=X509RevocationMode.NoCheck;
      verification.ChainPolicy.VerificationFlags=X509VerificationFlags.AllowUnknownCertificateAuthority;
      verification.ChainPolicy.ApplicationPolicy.Add(new Oid("1.3.6.1.5.5.7.3.1"));verification.ChainPolicy.UrlRetrievalTimeout=TimeSpan.Zero;
      if(!verification.Build(leaf) || verification.ChainElements.Count<2)throw new InvalidOperationException("서버 인증서가 받은 CA로 검증되지 않습니다.");
      foreach(X509ChainStatus status in verification.ChainStatus)if((status.Status & ~X509ChainStatusFlags.UntrustedRoot)!=0)throw new InvalidOperationException("서버 인증서 검증에 실패했습니다.");
      X509Certificate2 last=verification.ChainElements[verification.ChainElements.Count-1].Certificate;
      if(Convert.ToBase64String(last.RawData)!=Convert.ToBase64String(ca.RawData))throw new InvalidOperationException("접속한 서버와 인증서 발급자가 다릅니다.");
     }
     return new CertificateResult{Url=serverUrl,Sha256=hash,Certificate=ca.Export(X509ContentType.Cert),Pinned=pinned};
    }
   }finally{request.Abort();if(leaf!=null)leaf.Dispose();request.ServicePoint.CloseConnectionGroup(request.ConnectionGroupName);}
  }
 }
}
'@
}
if($CheckOnly) {
 try { $result=[ClassroomLive.CertificateDownload]::Fetch($ServerAddress,$ExpectedSha256,[bool]$AllowFirstUse); @{url=$result.Url;sha256=$result.Sha256;certificate_bytes=$result.Certificate.Length;independent_pin_verified=$result.Pinned;trust_store_changed=$false} | ConvertTo-Json -Compress;exit 0 }
 catch { Write-Output $_.Exception.GetBaseException().Message;exit 1 }
}
Add-Type -AssemblyName System.Windows.Forms
[Windows.Forms.Application]::EnableVisualStyles()
$form=New-Object Windows.Forms.Form;$form.Text='Classroom Live · 참가하기';$form.ClientSize=New-Object Drawing.Size(620,300);$form.StartPosition='CenterScreen';$form.FormBorderStyle='FixedDialog';$form.MaximizeBox=$false
$intro=New-Object Windows.Forms.Label;$intro.SetBounds(22,18,576,52);$intro.Text="서버 주소만 입력하세요. 인증서는 도구가 직접 준비합니다.`n예: 192.168.0.10 또는 https://192.168.0.10:8443/";$form.Controls.Add($intro)
$addressBox=New-Object Windows.Forms.TextBox;$addressBox.SetBounds(22,78,576,28);$addressBox.Text=$ServerAddress;$form.Controls.Add($addressBox)
$pinToggle=New-Object Windows.Forms.CheckBox;$pinToggle.SetBounds(22,119,576,25);$pinToggle.Text='지문을 별도로 받은 경우 추가 확인 (선택)';$pinToggle.Checked=([bool]$ExpectedSha256);$form.Controls.Add($pinToggle)
$pinBox=New-Object Windows.Forms.TextBox;$pinBox.SetBounds(22,150,576,25);$pinBox.Text=$ExpectedSha256;$pinBox.Visible=$pinToggle.Checked;$form.Controls.Add($pinBox)
$pinToggle.Add_CheckedChanged({$pinBox.Visible=$pinToggle.Checked})
$status=New-Object Windows.Forms.Label;$status.SetBounds(22,184,576,53);$status.Text="같은 내부망에서 서버가 켜져 있어야 합니다.`n처음 신뢰할 서버인지 확인하고 등록을 직접 승인합니다.";$form.Controls.Add($status)
$connect=New-Object Windows.Forms.Button;$connect.SetBounds(22,248,576,36);$connect.Text='참가하기';$form.Controls.Add($connect)
$connect.Add_Click({
 $connect.Enabled=$false;$status.Text='서버에서 인증서를 가져와 유효기간과 HTTPS 연결을 검사하고 있습니다…';$form.Refresh()
 $temporary=$null
 try {
  $expected=if($pinToggle.Checked){$pinBox.Text}else{''}
  if($pinToggle.Checked -and [string]::IsNullOrWhiteSpace($expected)){throw '추가 확인을 선택했다면 받은 지문을 입력하세요.'}
  $result=[ClassroomLive.CertificateDownload]::Fetch($addressBox.Text,$expected,$true)
  $temporary=Join-Path ([IO.Path]::GetTempPath()) ('classroom-participant-'+[Guid]::NewGuid().ToString('N')+'.crt')
  [IO.File]::WriteAllBytes($temporary,$result.Certificate)
  $arguments='-NoLogo -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "'+(Join-Path $PSScriptRoot 'Install-Certificate.ps1')+'" -CertificatePath "'+$temporary+'" -ExpectedSha256 '+$result.Sha256+' -ServerUrl '+$result.Url+' -OpenAfterInstall'
  if(-not $result.Pinned){$arguments+=' -UnverifiedFirstUse'}
  $process=Start-Process -FilePath (Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe') -ArgumentList $arguments -WindowStyle Hidden -PassThru -Wait
  if($process.ExitCode -eq 0){$form.Close()}
  elseif($process.ExitCode -eq 2){$status.Text='등록을 취소했습니다. 인증서를 추가하지 않았습니다.'}
  else{$status.Text='접속 준비를 완료하지 못했습니다. 표시된 오류와 서버 주소를 확인하세요.'}
 } catch { $status.Text=$_.Exception.GetBaseException().Message }
 finally { if($temporary -and (Test-Path -LiteralPath $temporary)){Remove-Item -LiteralPath $temporary -Force};$connect.Enabled=$true }
})
$form.AcceptButton=$connect
[void]$form.ShowDialog()
