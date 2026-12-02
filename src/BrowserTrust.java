import javax.swing.*;
import java.awt.*;
import java.io.*;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.*;
import java.security.cert.X509Certificate;
import java.util.*;
import java.util.concurrent.*;

/** Explicit, user-approved enrollment of this server's public CA for the current Windows user. */
public final class BrowserTrust {
 static String fingerprint(X509Certificate cert)throws Exception{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(cert.getEncoded())).toUpperCase(Locale.ROOT);}
 static boolean isTrusted(X509Certificate cert){
  for(String type:java.util.List.of("Windows-ROOT","Windows-ROOT-LOCALMACHINE"))try{
   KeyStore store=KeyStore.getInstance(type);store.load(null,null);
   for(String alias:Collections.list(store.aliases()))if(cert.equals(store.getCertificate(alias)))return true;
  }catch(Exception ignored){}
  return false;
 }
 static void confirmAndOpen(Component parent,Path home,URI address)throws Exception{
  X509Certificate cert=ClassroomServer.readCert(home.resolve("data/tls/classroom-ca.crt"));cert.checkValidity();
  if(isTrusted(cert)){Desktop.getDesktop().browse(address);return;}
  String sha=fingerprint(cert);
  JTextArea explanation=new JTextArea("이 PC의 브라우저가 서버 인증서를 아직 신뢰하지 않습니다.\n\n등록하면 현재 Windows 사용자 계정의 신뢰할 수 있는 루트 인증서 목록에\n이 서버의 공개 CA 인증서를 추가합니다. 비밀번호나 개인 키는 전송하지 않습니다.\n본인이 준비한 서버인지 아래 지문을 확인하세요.\n\n접속 주소: "+address+"\n인증서 SHA-256:\n"+sha.substring(0,32)+"\n"+sha.substring(32)+"\n\n등록 후에도 오류가 남으면 Chrome/Edge의 모든 창을 닫고 다시 접속하세요.");
  explanation.setEditable(false);explanation.setBackground(UIManager.getColor("Panel.background"));explanation.setFont(UIManager.getFont("Label.font"));
  int choice=JOptionPane.showOptionDialog(parent,explanation,"이 PC 브라우저 접속 준비",JOptionPane.DEFAULT_OPTION,JOptionPane.QUESTION_MESSAGE,null,new String[]{"인증서 등록 후 열기","취소"},"취소");
  if(choice!=0)return;
  JDialog progress=new JDialog((Frame)null,"브라우저 접속 준비",false);progress.setDefaultCloseOperation(WindowConstants.DO_NOTHING_ON_CLOSE);progress.add(new JLabel("  인증서를 등록하고 있습니다. Windows의 확인 창이 뜨면 직접 승인하세요.  "));progress.pack();progress.setLocationRelativeTo(parent);progress.setVisible(true);
  new SwingWorker<Void,Void>(){
   protected Void doInBackground()throws Exception{
    Process p=new ProcessBuilder("powershell.exe","-NoProfile","-WindowStyle","Hidden","-ExecutionPolicy","Bypass","-File",home.resolve("scripts/register-browser.ps1").toString(),"-ExpectedSha256",sha,"-Approved").directory(home.toFile()).redirectErrorStream(true).start();
    CompletableFuture<String> output=CompletableFuture.supplyAsync(()->{try{return new String(p.getInputStream().readAllBytes(),StandardCharsets.UTF_8);}catch(IOException e){return "";}});
    try{if(!p.waitFor(180,TimeUnit.SECONDS))throw new IOException("인증서 등록 시간이 초과되었습니다.");if(p.exitValue()!=0)throw new IOException(output.get(5,TimeUnit.SECONDS));}
    finally{if(p.isAlive())p.destroyForcibly();}
    return null;
   }
   protected void done(){progress.dispose();try{get();Desktop.getDesktop().browse(address);}catch(Exception e){Throwable cause=e.getCause()==null?e:e.getCause();JOptionPane.showMessageDialog(parent,"인증서를 등록하지 못했습니다. 조직 정책으로 제한하면 담당자에게 요청하세요.\n"+cause.getMessage(),"접속 준비 확인",JOptionPane.WARNING_MESSAGE);}}
  }.execute();
 }
}
