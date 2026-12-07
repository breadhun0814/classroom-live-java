param([string]$ServerAddress,[string]$ExpectedSha256,[switch]$CheckOnly,[switch]$AllowFirstUse,[switch]$PackageCheck,[switch]$DiscoverOnly,[string[]]$DiscoveryTargets,[int]$DiscoveryPort=38443,[int]$SearchMilliseconds=3000)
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
using System.Net.Sockets;
using System.Net.NetworkInformation;
using System.Collections.Generic;
using System.Diagnostics;
using System.Threading;
using System.Threading.Tasks;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
namespace ClassroomLive {
 public sealed class CertificateResult { public string Url; public string Sha256; public byte[] Certificate; public bool Pinned; }

 public static class ServerDiscovery {
  public const int Port=38443;
  const string Query="CLASSROOMLIVE_DISCOVER_V1 ",Reply="CLASSROOMLIVE_SERVER_V1 ";
  sealed class Binding : IDisposable {
   public UdpClient Client; public IPAddress Target; public uint Network,Mask;
   public void Dispose(){Client.Close();}
  }
  static uint Number(IPAddress ip){byte[] b=ip.GetAddressBytes();return ((uint)b[0]<<24)|((uint)b[1]<<16)|((uint)b[2]<<8)|b[3];}
  static bool Private(IPAddress ip){if(ip.AddressFamily!=AddressFamily.InterNetwork)return false;byte[] b=ip.GetAddressBytes();return b[0]==10 || (b[0]==172 && b[1]>=16 && b[1]<=31) || (b[0]==192 && b[1]==168);}
  static Binding Open(IPAddress local,IPAddress target,uint mask) {
   UdpClient client=new UdpClient(new IPEndPoint(local,0));
   try{client.EnableBroadcast=true;client.Client.Blocking=false;client.Client.ReceiveBufferSize=8192;return new Binding{Client=client,Target=target,Mask=mask,Network=Number(local)&mask};}
   catch{client.Close();throw;}
  }
  public static Task<string[]> SearchAsync(){return Task.Factory.StartNew(()=>Find(null,Port,3000),CancellationToken.None,TaskCreationOptions.None,TaskScheduler.Default);}
  public static string[] Find(string[] targets,int port,int milliseconds) {
   if(port<1024 || port>65535 || milliseconds<300 || milliseconds>5000)throw new ArgumentException("검색 범위를 확인하세요.");
   List<Binding> sockets=new List<Binding>();
   try {
    if(targets!=null && targets.Length>0) {
     if(targets.Length>16)throw new ArgumentException("검색 대상이 너무 많습니다.");
     foreach(string text in targets){IPAddress target;if(!IPAddress.TryParse(text,out target) || target.AddressFamily!=AddressFamily.InterNetwork || (!Private(target) && !IPAddress.IsLoopback(target)))throw new ArgumentException("내부 IPv4만 검색할 수 있습니다.");
      Binding binding=Open(IPAddress.Any,target,0xffffffff);binding.Network=Number(target);sockets.Add(binding);
     }
    } else {
     HashSet<string> seen=new HashSet<string>();
     foreach(NetworkInterface nic in NetworkInterface.GetAllNetworkInterfaces()) {
      if(nic.OperationalStatus!=OperationalStatus.Up || nic.NetworkInterfaceType==NetworkInterfaceType.Loopback || nic.NetworkInterfaceType==NetworkInterfaceType.Tunnel)continue;
      try { foreach(UnicastIPAddressInformation entry in nic.GetIPProperties().UnicastAddresses) {
       if(sockets.Count>=16 || !Private(entry.Address) || entry.IPv4Mask==null || !seen.Add(entry.Address.ToString()))continue;
       uint mask=Number(entry.IPv4Mask),broadcast=Number(entry.Address)|~mask;
       IPAddress target=new IPAddress(new byte[]{(byte)(broadcast>>24),(byte)(broadcast>>16),(byte)(broadcast>>8),(byte)broadcast});
       if(!Private(target))continue;
       try{sockets.Add(Open(entry.Address,target,mask));}catch(SocketException){}
      }}catch(NetworkInformationException){}
     }
    }
    SortedSet<string> found=new SortedSet<string>(StringComparer.Ordinal);
    if(sockets.Count==0)return new string[0];
    string nonce=Guid.NewGuid().ToString("N");byte[] query=System.Text.Encoding.ASCII.GetBytes(Query+nonce);
    Stopwatch elapsed=Stopwatch.StartNew();long nextSend=0;
    while(elapsed.ElapsedMilliseconds<milliseconds && found.Count<32) {
     if(elapsed.ElapsedMilliseconds>=nextSend){foreach(Binding binding in sockets)try{binding.Client.Send(query,query.Length,new IPEndPoint(binding.Target,port));}catch(SocketException){}nextSend=elapsed.ElapsedMilliseconds+900;}
     foreach(Binding binding in sockets) {
      for(int count=0;count<128 && elapsed.ElapsedMilliseconds<milliseconds;count++) {
       try {
        if(binding.Client.Available==0)break;
        IPEndPoint peer=new IPEndPoint(IPAddress.Any,0);byte[] bytes=binding.Client.Receive(ref peer);
        if(bytes.Length>128 || peer.Port!=port || peer.Address.AddressFamily!=AddressFamily.InterNetwork || (Number(peer.Address)&binding.Mask)!=binding.Network)continue;
        string text=System.Text.Encoding.ASCII.GetString(bytes),prefix=Reply+nonce+" ";
        if(!text.StartsWith(prefix,StringComparison.Ordinal))continue;
        string digits=text.Substring(prefix.Length);int https;
        if(!System.Text.RegularExpressions.Regex.IsMatch(digits,@"\A[0-9]{4,5}\z") || !Int32.TryParse(digits,out https) || https<1024 || https>65535)continue;
        if(found.Count<32)found.Add("https://"+peer.Address+":"+https+"/");
       }catch(SocketException){break;}
      }
     }
     Thread.Sleep(15);
    }
    string[] result=new string[found.Count];found.CopyTo(result);return result;
   }finally{foreach(Binding binding in sockets)binding.Dispose();}
  }
 }

 public static class CertificateDownload {
  public static CertificateResult Fetch(string address,string expected) { return Fetch(address,expected,false); }
  public static CertificateResult Fetch(string address,string expected,bool allowFirstUse) {
   if(address!=null && System.Text.RegularExpressions.Regex.IsMatch(address.Trim(),"\\A[0-9]{1,3}(\\.[0-9]{1,3}){3}(:[0-9]{1,5})?/?\\z")) {
    string bare=address.Trim().TrimEnd('/');address="https://"+bare+(bare.IndexOf(':')<0?":8443":"")+"/";
   }
   Uri uri;
   if(address==null || address.Length>2048 || !Uri.TryCreate(address.Trim(),UriKind.Absolute,out uri) || uri.Scheme!="https" || uri.HostNameType!=UriHostNameType.IPv4 || uri.UserInfo!="" || uri.AbsolutePath!="/" || uri.Query!="")throw new ArgumentException("서버 IP나 HTTPS 접속 주소를 확인하세요.");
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
if($DiscoverOnly) {
 try { $found=@([ClassroomLive.ServerDiscovery]::Find($DiscoveryTargets,$DiscoveryPort,$SearchMilliseconds)); @{servers=$found;trust_store_changed=$false;authenticated=$false} | ConvertTo-Json -Compress;exit 0 }
 catch { Write-Output $_.Exception.GetBaseException().Message;exit 1 }
}
if($CheckOnly) {
 try { $result=[ClassroomLive.CertificateDownload]::Fetch($ServerAddress,$ExpectedSha256,[bool]$AllowFirstUse); @{url=$result.Url;sha256=$result.Sha256;certificate_bytes=$result.Certificate.Length;independent_pin_verified=$result.Pinned;trust_store_changed=$false} | ConvertTo-Json -Compress;exit 0 }
 catch { Write-Output $_.Exception.GetBaseException().Message;exit 1 }
}
Add-Type -AssemblyName System.Windows.Forms
[Windows.Forms.Application]::EnableVisualStyles()
$form=New-Object Windows.Forms.Form;$form.Text='Classroom Live · 참가하기';$form.ClientSize=New-Object Drawing.Size(620,390);$form.StartPosition='CenterScreen';$form.FormBorderStyle='FixedDialog';$form.MaximizeBox=$false
$intro=New-Object Windows.Forms.Label;$intro.SetBounds(22,16,576,42);$intro.Text="같은 내부망의 서버를 자동으로 찾습니다.`n찾지 못하면 아래 접속 주소를 직접 입력해도 됩니다.";$form.Controls.Add($intro)
$serverList=New-Object Windows.Forms.ComboBox;$serverList.SetBounds(22,65,450,28);$serverList.DropDownStyle='DropDownList';$form.Controls.Add($serverList)
$findButton=New-Object Windows.Forms.Button;$findButton.SetBounds(482,64,116,30);$findButton.Text='다시 찾기';$form.Controls.Add($findButton)
$addressLabel=New-Object Windows.Forms.Label;$addressLabel.SetBounds(22,105,576,22);$addressLabel.Text='접속 주소 (IP만 입력하면 기본 8443 포트)';$form.Controls.Add($addressLabel)
$addressBox=New-Object Windows.Forms.TextBox;$addressBox.SetBounds(22,132,576,28);$addressBox.Text=$ServerAddress;$form.Controls.Add($addressBox)
$pinToggle=New-Object Windows.Forms.CheckBox;$pinToggle.SetBounds(22,174,576,25);$pinToggle.Text='지문을 별도로 받은 경우 추가 확인 (선택)';$pinToggle.Checked=([bool]$ExpectedSha256);$form.Controls.Add($pinToggle)
$pinBox=New-Object Windows.Forms.TextBox;$pinBox.SetBounds(22,205,576,25);$pinBox.Text=$ExpectedSha256;$pinBox.Visible=$pinToggle.Checked;$form.Controls.Add($pinBox)
$pinToggle.Add_CheckedChanged({$pinBox.Visible=$pinToggle.Checked})
$status=New-Object Windows.Forms.Label;$status.SetBounds(22,246,576,68);$status.Text="같은 내부망에서 서버가 켜져 있어야 합니다.`n처음 신뢰할 서버인지 확인하고 등록을 직접 승인합니다.";$form.Controls.Add($status)
$connect=New-Object Windows.Forms.Button;$connect.SetBounds(22,337,576,36);$connect.Text='참가하기';$form.Controls.Add($connect)
$script:searchTask=$null;$script:updatingSearchList=$false
$searchTimer=New-Object Windows.Forms.Timer;$searchTimer.Interval=100
function Start-LanSearch {
 if($script:searchTask -and -not $script:searchTask.IsCompleted){return}
 $script:searchOriginalAddress=$addressBox.Text;$script:searchTask=[ClassroomLive.ServerDiscovery]::SearchAsync()
 $findButton.Enabled=$false;$connect.Enabled=$false;$status.Text='같은 내부망의 실행 중인 서버를 찾고 있습니다… (약 3초)';$searchTimer.Start()
}
$searchTimer.Add_Tick({
 if(-not $script:searchTask -or -not $script:searchTask.IsCompleted){return}
 $searchTimer.Stop();$findButton.Enabled=$true;$connect.Enabled=$true
 try {
  $found=@($script:searchTask.GetAwaiter().GetResult())
  $script:updatingSearchList=$true;$serverList.Items.Clear()
  foreach($item in $found){[void]$serverList.Items.Add($item)}
  $script:updatingSearchList=$false
  if($found.Count -eq 1) {
   if($addressBox.Text -ceq $script:searchOriginalAddress){$serverList.SelectedIndex=0;$addressBox.Text=$found[0]}
   $status.Text='서버 1개를 찾았습니다. 접속 주소를 확인하고 참가하기를 누르세요.'
  } elseif($found.Count -gt 1) {
   $serverList.DroppedDown=$true;$status.Text="서버 $($found.Count)개를 찾았습니다. 위 목록에서 접속할 서버를 선택하세요."
  } else {$status.Text="서버를 찾지 못했습니다. 서버가 켜져 있는지 확인하고 다시 찾거나 주소를 직접 입력하세요.`n서버 앱의 ‘참가자 접속 허용’에서 자동 검색을 허용할 수 있습니다."}
 } catch {$status.Text='자동 검색을 완료하지 못했습니다. 주소를 직접 입력해 접속할 수 있습니다.'}
 finally {$script:updatingSearchList=$false}
})
$serverList.Add_SelectedIndexChanged({if(-not $script:updatingSearchList -and $serverList.SelectedIndex -ge 0){$addressBox.Text=[string]$serverList.SelectedItem}})
$findButton.Add_Click({Start-LanSearch})
$form.Add_Shown({if([string]::IsNullOrWhiteSpace($addressBox.Text)){Start-LanSearch}})
$form.Add_FormClosed({$searchTimer.Stop();$searchTimer.Dispose()})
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
