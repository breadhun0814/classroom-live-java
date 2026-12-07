param([string]$ServerAddress,[string]$ExpectedSha256,[switch]$CheckOnly)
$ErrorActionPreference='Stop'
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
 public sealed class CertificateResult { public string Url; public string Sha256; public byte[] Certificate; }
 public static class CertificateDownload {
  public static CertificateResult Fetch(string address,string expected) {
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
   if(expected.Length!=64 || !System.Text.RegularExpressions.Regex.IsMatch(expected,"\\A[0-9A-F]{64}\\z"))throw new ArgumentException("운영자의 접속정보(주소와 지문)를 붙여넣으세요. 인증서 파일은 필요 없습니다.");
   UriBuilder origin=new UriBuilder(uri);origin.Fragment="";string serverUrl=origin.Uri.AbsoluteUri;
   UriBuilder endpoint=new UriBuilder(origin.Uri);endpoint.Path="/classroom-ca.crt";
   HttpWebRequest request=(HttpWebRequest)WebRequest.Create(endpoint.Uri);
   request.Method="GET";request.AllowAutoRedirect=false;request.UseDefaultCredentials=false;request.Credentials=null;request.Proxy=null;
   request.Timeout=8000;request.ReadWriteTimeout=8000;request.KeepAlive=false;request.Pipelined=false;request.ConnectionGroupName=Guid.NewGuid().ToString("N");request.MaximumResponseHeadersLength=16;
   X509Certificate2 leaf=null;
   // This request fetches public certificate bytes only. It never authenticates,
   // follows redirects or downloads executable code. The CA pin and the leaf's
   // cryptographic chain are checked below BEFORE any trust-store operation.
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
     if(hash!=expected)throw new InvalidOperationException("운영자의 지문과 받은 인증서가 다릅니다. 등록하지 않았습니다.");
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
     return new CertificateResult{Url=serverUrl,Sha256=hash,Certificate=ca.Export(X509ContentType.Cert)};
    }
   }finally{request.Abort();if(leaf!=null)leaf.Dispose();request.ServicePoint.CloseConnectionGroup(request.ConnectionGroupName);}
  }
 }
}
'@
}
if($CheckOnly) {
 try { $result=[ClassroomLive.CertificateDownload]::Fetch($ServerAddress,$ExpectedSha256); @{url=$result.Url;sha256=$result.Sha256;certificate_bytes=$result.Certificate.Length;trust_store_changed=$false} | ConvertTo-Json -Compress;exit 0 }
 catch { Write-Output $_.Exception.GetBaseException().Message;exit 1 }
}
Add-Type -AssemblyName System.Windows.Forms
[Windows.Forms.Application]::EnableVisualStyles()
$form=New-Object Windows.Forms.Form;$form.Text='Classroom Live · 서버 인증서 받아서 접속';$form.ClientSize=New-Object Drawing.Size(690,340);$form.StartPosition='CenterScreen';$form.FormBorderStyle='FixedDialog';$form.MaximizeBox=$false
$intro=New-Object Windows.Forms.Label;$intro.SetBounds(22,18,646,53);$intro.Text="서버 관리 앱의 ‘접속정보 복사’로 받은 내용을 붙여넣으세요.`n인증서 파일 없이 해당 서버에서 직접 가져옵니다.";$form.Controls.Add($intro)
$addressBox=New-Object Windows.Forms.TextBox;$addressBox.SetBounds(22,80,646,60);$addressBox.Multiline=$true;$addressBox.Text=$ServerAddress;$form.Controls.Add($addressBox)
$pinLabel=New-Object Windows.Forms.Label;$pinLabel.SetBounds(22,151,646,23);$pinLabel.Text='지문이 주소에 없다면 SHA-256을 별도로 입력하세요.';$form.Controls.Add($pinLabel)
$pinBox=New-Object Windows.Forms.TextBox;$pinBox.SetBounds(22,178,646,25);$pinBox.Text=$ExpectedSha256;$form.Controls.Add($pinBox)
$status=New-Object Windows.Forms.Label;$status.SetBounds(22,216,646,49);$status.Text='같은 내부망의 서버 PC가 켜져 있어야 합니다. 처음 등록할 때 직접 승인합니다.';$form.Controls.Add($status)
$connect=New-Object Windows.Forms.Button;$connect.SetBounds(22,277,646,40);$connect.Text='인증서 가져오기 · 확인 후 등록하고 접속';$form.Controls.Add($connect)
$connect.Add_Click({
 $connect.Enabled=$false;$status.Text='서버의 공개 인증서를 가져와 지문과 HTTPS 연결을 검사하고 있습니다…';$form.Refresh()
 $temporary=$null
 try {
  $result=[ClassroomLive.CertificateDownload]::Fetch($addressBox.Text,$pinBox.Text)
  $temporary=Join-Path ([IO.Path]::GetTempPath()) ('classroom-participant-'+[Guid]::NewGuid().ToString('N')+'.crt')
  [IO.File]::WriteAllBytes($temporary,$result.Certificate)
  & (Join-Path $PSScriptRoot 'Install-Certificate.ps1') -CertificatePath $temporary -ExpectedSha256 $result.Sha256 -ServerUrl $result.Url -OpenAfterInstall
  $status.Text='등록 절차를 마쳤습니다. 경고가 남으면 Chrome/Edge의 모든 창을 닫고 다시 접속하세요.'
 } catch { $status.Text=$_.Exception.GetBaseException().Message }
 finally { if($temporary -and (Test-Path -LiteralPath $temporary)){Remove-Item -LiteralPath $temporary -Force};$connect.Enabled=$true }
})
$form.AcceptButton=$connect
[void]$form.ShowDialog()
