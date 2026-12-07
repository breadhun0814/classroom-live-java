import java.nio.file.*;
import java.nio.charset.StandardCharsets;
import java.net.*;
import java.net.http.*;
import java.security.*;
import javax.net.ssl.*;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.*;

/** Integration checks against a newly extracted portable ZIP, never the user's server. */
public class DesktopLauncherTests {
 static void check(boolean ok,String text){if(!ok)throw new AssertionError(text);}
 static void rejected(DesktopLauncher.Settings s){try{DesktopLauncher.validate(s);throw new AssertionError("invalid setup accepted");}catch(IllegalArgumentException|ClassroomServer.UserError expected){}}
 static void nativeCheck(Path home) throws Exception {
  Files.deleteIfExists(home.resolve("desktop-check.json"));
  ProcessBuilder builder=new ProcessBuilder(home.resolve("ClassroomLive.exe").toString(),"--check").directory(home.getParent().toFile());
  builder.environment().put("JAVA_HOME","Z:\\no-installed-java");builder.environment().put("PATH",System.getenv("SystemRoot")+"\\System32");
  Process p=builder.start();check(p.waitFor(30,TimeUnit.SECONDS)&&p.exitValue()==0,"native launcher exits successfully");
  Map<String,Object> info=ClassroomServer.map(ClassroomServer.Json.parse(Files.readString(home.resolve("desktop-check.json"))));
  check(Path.of(info.get("java_home").toString()).equals(home.resolve("runtime")),"EXE uses ZIP runtime, ignoring Java/PATH");
  check(Path.of(info.get("home").toString()).equals(home),"EXE locates Unicode/spaced folder independently of cwd");
  check(Files.isRegularFile(Path.of(info.get("keytool").toString())),"bundled certificate tool exists");
  Files.delete(home.resolve("desktop-check.json"));
 }
 public static void main(String[] args) throws Exception {
  Path home=Path.of(args[0]).toAbsolutePath().normalize();
  check(!Files.exists(home.resolve("data")),"fresh ZIP contains no accounts or certificates");
  check(System.getProperty("java.home").equals(home.resolve("runtime").toString()),"test is running on included runtime");
  nativeCheck(home);
  check(DesktopLauncher.cidr("192.168.10.23",24).equals("192.168.10.0/24"),"network hint subnet calculation");
  check(ServerControl.browserUri(8443).toString().equals("https://127.0.0.1:8443/"),"server PC browser uses loopback independently of the LAN IP");
  rejected(new DesktopLauncher.Settings("8.8.8.8","8.8.8.0/24",8443,"operator","SyntheticPassword-123"));
  rejected(new DesktopLauncher.Settings("192.168.22.50","192.168.23.0/24",8443,"operator","SyntheticPassword-123"));
  rejected(new DesktopLauncher.Settings("192.168.22.50","192.168.22.0/24",8443,"operator","short"));
  rejected(new DesktopLauncher.Settings("192.168.22.50","192.168.22.0/24",8443,"operator","SyntheticPassword-123 "));
  rejected(new DesktopLauncher.Settings("192.168.22.50","192.168.22.0/24",8443,"operator","x".repeat(129)));
  rejected(new DesktopLauncher.Settings("192.168.22.50","192.168.22.0/24",8443,"operator","Synthetic\nPassword-123"));
  check(!Files.exists(home.resolve("data")),"invalid values leave no partial setup");
  int port;try(var socket=new java.net.ServerSocket(0)){port=socket.getLocalPort();}
  DesktopLauncher.setup(home,new DesktopLauncher.Settings("192.168.22.50","192.168.22.0/24",port,"operator","SyntheticPassword-123"));
  DesktopLauncher.checkConfigured(home);
  Process plan=new ProcessBuilder("powershell.exe","-NoProfile","-NonInteractive","-ExecutionPolicy","Bypass","-File",home.resolve("scripts/firewall.ps1").toString(),"-CheckOnly").redirectErrorStream(true).start();
  String planOutput=new String(plan.getInputStream().readAllBytes(),StandardCharsets.UTF_8);check(plan.waitFor()==0,"read-only firewall plan: "+planOutput);
  var rules=(List<?>)ClassroomServer.map(ClassroomServer.Json.parse(planOutput.strip())).get("rules");
  check(rules.size()==2,"HTTPS and discovery rules only");
  var httpsRule=ClassroomServer.map(rules.get(0));var udpRule=ClassroomServer.map(rules.get(1));
  check(httpsRule.get("protocol").equals("TCP")&&ClassroomServer.num(httpsRule.get("port"))==port,"configured HTTPS firewall port");
  check(udpRule.get("protocol").equals("UDP")&&ClassroomServer.num(udpRule.get("port"))==38443&&udpRule.get("remote").equals(List.of("192.168.22.0/24")),"discovery rule restricted to configured LAN");
  var certificate=ClassroomServer.readCert(home.resolve("data/tls/classroom-ca.crt"));String fingerprint=BrowserTrust.fingerprint(certificate);
  check(fingerprint.matches("[A-F0-9]{64}"),"browser certificate fingerprint");
  check(ServerControl.participantConnectionInfo(home).equals("https://192.168.22.50:"+port+"/#ca-sha256="+fingerprint),"participant connection info binds server address and CA pin");
  Path exported=home.getParent().resolve("참가자 인증서 포함.zip");ServerControl.exportParticipantPack(home,exported);
  try(var zip=new java.util.zip.ZipFile(exported.toFile())){
   check(zip.size()==6&&zip.getEntry("classroom-ca.crt")!=null&&zip.getEntry("Install-Certificate.vbs")!=null,"export contains public CA and installer only");
   check(Arrays.equals(zip.getInputStream(zip.getEntry("classroom-ca.crt")).readAllBytes(),Files.readAllBytes(home.resolve("data/tls/classroom-ca.crt"))),"export uses this server CA");
   check(new String(zip.getInputStream(zip.getEntry("certificate.json")).readAllBytes(),StandardCharsets.UTF_8).contains(fingerprint),"export fingerprint matches this server");
  }
  Path otherHome=home.getParent().resolve("다른 서버"),otherData=otherHome.resolve("data");Files.createDirectories(otherData);String otherFingerprint=ClassroomServer.certificates(otherData,"192.168.22.51");
  ClassroomServer.writeJson(otherData.resolve("server.json"),ClassroomServer.obj("server_ip","192.168.22.51","port",8443,"allowed_cidrs",List.of("192.168.22.0/24"),"signup_enabled",true));
  check(!otherFingerprint.equals(fingerprint),"fresh server has an independent CA");Path otherExport=home.getParent().resolve("다른 서버 참가자.zip");ServerControl.exportParticipantPack(otherHome,otherExport);
  try(var zip=new java.util.zip.ZipFile(otherExport.toFile())){check(Arrays.equals(zip.getInputStream(zip.getEntry("classroom-ca.crt")).readAllBytes(),Files.readAllBytes(otherData.resolve("tls/classroom-ca.crt"))),"second export contains second server CA");}
  System.out.println("PASS per-server participant ZIP export: public certificate included, first and fresh second servers keep independent CAs");
  BrowserTrust.isTrusted(certificate); // Read-only Windows trust lookup; never import during tests.
  Process trustCheck=new ProcessBuilder("powershell.exe","-NoProfile","-WindowStyle","Hidden","-ExecutionPolicy","Bypass","-File",home.resolve("scripts/register-browser.ps1").toString(),"-ExpectedSha256",fingerprint,"-CheckOnly").redirectErrorStream(true).start();
  String trustOutput=new String(trustCheck.getInputStream().readAllBytes(),StandardCharsets.UTF_8);
  check(trustCheck.waitFor()==0&&trustOutput.contains(fingerprint),"PowerShell validates the public CA without trust changes: "+trustOutput);
  Process rejectTrust=new ProcessBuilder("powershell.exe","-NoProfile","-WindowStyle","Hidden","-ExecutionPolicy","Bypass","-File",home.resolve("scripts/register-browser.ps1").toString(),"-ExpectedSha256","0".repeat(64),"-CheckOnly").redirectErrorStream(true).start();
  rejectTrust.getInputStream().readAllBytes();check(rejectTrust.waitFor()!=0,"replaced certificate must be rejected");
  var hint=DesktopLauncher.networkHint();check(!hint.ip().isBlank()&&ClassroomServer.privateIP(ClassroomServer.ipv4(hint.ip()))&&new ClassroomServer.Network(hint.cidr()).has(hint.ip()),"detect this PC's actual network without fixed IP");
  System.out.println("Detected current PC network: "+hint.ip()+" / "+hint.cidr());
  Path desktop=home.getParent().resolve("test-desktop");Files.createDirectories(desktop);
  Process shortcut=new ProcessBuilder("powershell.exe","-NoProfile","-WindowStyle","Hidden","-ExecutionPolicy","Bypass","-File",home.resolve("scripts/desktop-setup.ps1").toString(),"-ShortcutDirectory",desktop.toString()).redirectErrorStream(true).start();
  String shortcutOutput=new String(shortcut.getInputStream().readAllBytes(),StandardCharsets.UTF_8);check(shortcut.waitFor()==0,"native EXE shortcut creation: "+shortcutOutput);
  check(Files.isRegularFile(desktop.resolve("Classroom Live 서버.lnk")),"desktop shortcut exists");
  Map<Path,byte[]> before=new HashMap<>();try(var walk=Files.walk(home.resolve("data"))){for(Path p:walk.filter(Files::isRegularFile).toList())before.put(p,Files.readAllBytes(p));}
  try{DesktopLauncher.setup(home,new DesktopLauncher.Settings("192.168.22.50","192.168.22.0/24",port,"operator","OtherPassword-123"));throw new AssertionError("existing setup replaced");}catch(java.io.IOException expected){}
  KeyStore trust=KeyStore.getInstance(KeyStore.getDefaultType());trust.load(null);trust.setCertificateEntry("ca",ClassroomServer.readCert(home.resolve("data/tls/classroom-ca.crt")));
  TrustManagerFactory tm=TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());tm.init(trust);SSLContext ssl=SSLContext.getInstance("TLS");ssl.init(null,tm.getTrustManagers(),null);
  HttpClient client=HttpClient.newBuilder().sslContext(ssl).connectTimeout(Duration.ofSeconds(3)).build();String origin="https://127.0.0.1:"+port;
  ManagedServer managed=new ManagedServer();List<String> logs=new CopyOnWriteArrayList<>();
  try{
   managed.start(home,logs::add,x->{});ManagedServerTests.ready(managed,client,origin);
   var login=client.send(HttpRequest.newBuilder(URI.create(origin+"/api/login")).header("Origin",origin).header("X-Classroom-Request","1").header("Content-Type","application/json").POST(HttpRequest.BodyPublishers.ofString("{\"login\":\"operator\",\"password\":\"SyntheticPassword-123\"}")).build(),HttpResponse.BodyHandlers.ofString());
   check(login.statusCode()==200,"configured admin can log in over trusted HTTPS: "+login.body());
   managed.requestStop();check(managed.awaitStop(15,TimeUnit.SECONDS),"graceful stop");
   nativeCheck(home);
   managed.start(home,logs::add,x->{});ManagedServerTests.ready(managed,client,origin);
   managed.requestStop();check(managed.awaitStop(15,TimeUnit.SECONDS),"restart and stop");
  }finally{managed.closePipe();managed.awaitStop(15,TimeUnit.SECONDS);}
  for(var entry:before.entrySet())if(!entry.getKey().getFileName().toString().equals("classroom-data.json"))check(Arrays.equals(entry.getValue(),Files.readAllBytes(entry.getKey())),"existing setup/certificates retained: "+entry.getKey());
  check(logs.stream().noneMatch(s->s.contains("SyntheticPassword")),"no password in server output");
  System.out.println("PASS portable EXE with no Java/PATH; Unicode paths; private runtime/keytool; invalid input; first setup; shortcut; trusted HTTPS/admin login; stop/restart; retained config/certificates");
 }
}
