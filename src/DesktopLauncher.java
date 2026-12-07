import javax.swing.*;
import javax.swing.border.EmptyBorder;
import java.awt.*;
import java.awt.event.*;
import java.io.*;
import java.net.*;
import java.nio.channels.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;
import java.util.List;
import java.util.concurrent.*;

/** Portable Windows entry point. Uses only the runtime beside ClassroomLive.exe. */
public final class DesktopLauncher {
    record Settings(String ip,String cidr,int port,String admin,String password) {}
    record NetworkHint(String ip,String cidr) {}
    static Path resolveHome() throws Exception {
        Path jar=Path.of(DesktopLauncher.class.getProtectionDomain().getCodeSource().getLocation().toURI());
        Path dir=Files.isDirectory(jar)?Path.of("").toAbsolutePath():jar.getParent();
        if(dir.getFileName()!=null&&dir.getFileName().toString().equals("app")&&Files.isRegularFile(dir.getParent().resolve("ClassroomLive.jar")))dir=dir.getParent();
        if(!Files.isRegularFile(dir.resolve("ClassroomLive.jar"))||!Files.isRegularFile(dir.resolve("ServerControl.jar")))
            throw new IOException("ZIP 전체를 압축 해제한 폴더에서 ClassroomLive.exe를 실행하세요.");
        return dir.toAbsolutePath().normalize();
    }
    static String cidr(String address,int prefix) {
        long n=ClassroomServer.ipv4(address),mask=(0xffffffffL<<(32-prefix))&0xffffffffL,v=n&mask;
        return ((v>>>24)&255)+"."+((v>>>16)&255)+"."+((v>>>8)&255)+"."+(v&255)+"/"+prefix;
    }
    static NetworkHint networkHint() {
        // Prefer the physical adapter that has a default route, without any Internet request.
        if(System.getProperty("os.name").startsWith("Windows"))try{
            String command="$ErrorActionPreference='Stop'; $routes=@(Get-NetRoute -AddressFamily IPv4 -DestinationPrefix '0.0.0.0/0' | Sort-Object RouteMetric,InterfaceMetric); foreach($route in $routes){ $nic=Get-NetAdapter -InterfaceIndex $route.InterfaceIndex -ErrorAction SilentlyContinue; if(-not $nic.HardwareInterface){continue}; foreach($a in @(Get-NetIPAddress -InterfaceIndex $route.InterfaceIndex -AddressFamily IPv4 | Where-Object {$_.AddressState -eq 'Preferred'})){ if($a.IPAddress -match '^(10\\.|192\\.168\\.|172\\.(1[6-9]|2[0-9]|3[01])\\.)'){[Console]::Write($a.IPAddress+'|'+$a.PrefixLength);exit 0}} };exit 1";
            Process process=new ProcessBuilder("powershell.exe","-NoProfile","-WindowStyle","Hidden","-Command",command).redirectErrorStream(true).start();
            try{if(process.waitFor(6,TimeUnit.SECONDS)&&process.exitValue()==0){String[] parts=new String(process.getInputStream().readAllBytes(),StandardCharsets.UTF_8).strip().split("\\|");if(parts.length==2){int prefix=Integer.parseInt(parts[1]);if(prefix>0&&prefix<=32&&ClassroomServer.privateIP(ClassroomServer.ipv4(parts[0])))return new NetworkHint(parts[0],cidr(parts[0],prefix));}}}
            finally{if(process.isAlive())process.destroyForcibly();}
        }catch(Exception ignored){}
        try {
            for(NetworkInterface nic:Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if(!nic.isUp()||nic.isLoopback()||nic.isVirtual()||nic.getDisplayName().toLowerCase(Locale.ROOT).matches(".*(virtual|vmware|hyper-v|tunnel|loopback).*"))continue;
                for(InterfaceAddress a:nic.getInterfaceAddresses())if(a.getAddress() instanceof Inet4Address&&a.getNetworkPrefixLength()>0&&a.getNetworkPrefixLength()<=32) {
                    String ip=a.getAddress().getHostAddress();
                    if(ClassroomServer.privateIP(ClassroomServer.ipv4(ip)))return new NetworkHint(ip,cidr(ip,a.getNetworkPrefixLength()));
                }
            }
        } catch(Exception ignored) {}
        return new NetworkHint("","");
    }
    static void validate(Settings s) {
        for(String value:List.of(s.ip(),s.cidr(),s.admin(),s.password()))if(value.indexOf('\r')>=0||value.indexOf('\n')>=0||value.indexOf('\0')>=0)throw new IllegalArgumentException("입력에는 줄바꿈을 넣을 수 없습니다.");
        if(!ClassroomServer.privateIP(ClassroomServer.ipv4(s.ip())))throw new IllegalArgumentException("같은 내부망에서 사용할 서버의 사설 IPv4 주소를 입력하세요.");
        if(!new ClassroomServer.Network(s.cidr()).has(s.ip()))throw new IllegalArgumentException("접속 허용 대역에 서버 주소가 포함되어야 합니다.");
        if(s.port()<1024||s.port()>65535)throw new IllegalArgumentException("포트는 1024~65535여야 합니다.");
        ClassroomServer.login(s.admin());
        if(s.password().length()<12||s.password().length()>128)throw new IllegalArgumentException("관리자 비밀번호는 12~128자로 입력하세요.");
        if(!s.password().equals(s.password().strip()))throw new IllegalArgumentException("비밀번호의 앞뒤 공백을 제거하고 입력하세요.");
    }
    static Path javaw() {return Path.of(System.getProperty("java.home"),"bin","javaw.exe");}
    static void setup(Path home,Settings settings) throws Exception {
        validate(settings);
        if(Files.exists(home.resolve("data/server.json")))throw new IOException("기존 설정이 있습니다. 앱을 다시 실행하면 기존 서버를 시작합니다.");
        // Pass secrets only through the private stdin pipe, never command arguments or files.
        Process child=new ProcessBuilder(javaw().toString(),"-Dfile.encoding=UTF-8","-Dstdout.encoding=UTF-8","-Dstderr.encoding=UTF-8","--add-modules","jdk.httpserver","-jar",home.resolve("ClassroomLive.jar").toString(),"setup")
            .directory(home.toFile()).redirectErrorStream(true).start();
        CompletableFuture<String> output=CompletableFuture.supplyAsync(()->{try{return new String(child.getInputStream().readAllBytes(),StandardCharsets.UTF_8);}catch(IOException e){return "설정 실행 기록을 읽지 못했습니다.";}});
        try {
            try(Writer input=new OutputStreamWriter(child.getOutputStream(),StandardCharsets.UTF_8)) {
                input.write(settings.ip()+"\n"+settings.cidr()+"\n"+settings.port()+"\n"+settings.admin()+"\n"+settings.password()+"\n"+settings.password()+"\n");
            }
            if(!child.waitFor(180,TimeUnit.SECONDS))throw new IOException("최초 설정 시간이 초과되었습니다. 프로그램 폴더의 쓰기 권한을 확인하고 다시 실행하세요.");
            if(child.exitValue()!=0)throw new IOException("서버 설정을 완료하지 못했습니다. data 폴더는 보관하고 입력값과 쓰기 권한을 확인하세요.\n"+output.get(5,TimeUnit.SECONDS));
            checkConfigured(home);
        } finally {if(child.isAlive())child.destroyForcibly();}
    }
    static void checkConfigured(Path home) throws IOException {
        for(String file:List.of("data/server.json","data/classroom-data.json","data/tls/classroom-ca.crt","data/tls/server.p12","data/tls/store-password.txt","data/STUDENT_SETUP.zip"))
            if(!Files.isRegularFile(home.resolve(file)))throw new IOException("설정 파일이 일부 없습니다: "+file+"\n기존 data를 삭제하지 말고 백업을 확인하세요.");
    }
    static void startupTasks(Path home,boolean firewall) throws Exception {
        startupTasks(home,firewall,false);
    }
    static void startupTasks(Path home,boolean firewall,boolean firewallOnly) throws Exception {
        List<String> args=new ArrayList<>(List.of("powershell.exe","-NoProfile","-WindowStyle","Hidden","-ExecutionPolicy","Bypass","-File",home.resolve("scripts/desktop-setup.ps1").toString()));
        if(firewall)args.add("-ConfigureFirewall");
        if(firewallOnly)args.add("-FirewallOnly");
        Process p=new ProcessBuilder(args).directory(home.toFile()).redirectErrorStream(true).start();
        CompletableFuture<String> output=CompletableFuture.supplyAsync(()->{try{return new String(p.getInputStream().readAllBytes(),StandardCharsets.UTF_8);}catch(IOException e){return "";}});
        try {
            if(!p.waitFor(120,TimeUnit.SECONDS))throw new IOException("바로가기 또는 방화벽 설정 시간이 초과되었습니다.");
            if(p.exitValue()!=0)throw new IOException("바탕화면 바로가기 또는 방화벽을 확인하세요.\n"+output.get(5,TimeUnit.SECONDS));
        } finally {if(p.isAlive())p.destroyForcibly();}
    }
    static void openServer(Path home) throws Exception {checkConfigured(home);ServerControl.open(home,true,true);}
    static void wizard(Path home) throws Exception {
        // Only one first-run wizard may initialize a folder at a time.
        FileChannel lockFile=FileChannel.open(home.resolve(".desktop-setup.lock"),StandardOpenOption.CREATE,StandardOpenOption.WRITE);
        FileLock lock;
        try{lock=lockFile.tryLock();}catch(Exception e){lockFile.close();throw e;}
        if(lock==null){lockFile.close();throw new IOException("최초 설정 창이 이미 열려 있습니다. 먼저 열린 창에서 진행하세요.");}
        JFrame frame=new JFrame("Classroom Live · 서버 준비");frame.setDefaultCloseOperation(WindowConstants.DO_NOTHING_ON_CLOSE);
        if(Files.isRegularFile(home.resolve("ClassroomLive.png")))frame.setIconImage(new ImageIcon(home.resolve("ClassroomLive.png").toString()).getImage());
        JPanel panel=new JPanel(new BorderLayout(0,18));panel.setBorder(new EmptyBorder(26,30,24,30));frame.setContentPane(panel);
        JLabel intro=new JLabel("<html><h2>서버를 처음 준비합니다</h2>Java는 앱에 포함되어 있습니다. 별도 설치나 다운로드 없이 시작합니다.<br>회사·교육기관의 같은 네트워크에서 사용할 주소를 확인하세요.</html>");panel.add(intro,BorderLayout.NORTH);
        NetworkHint hint=networkHint();JTextField ip=new JTextField(hint.ip(),24),net=new JTextField(hint.cidr(),24),id=new JTextField(24);
        JSpinner port=new JSpinner(new SpinnerNumberModel(8443,1024,65535,1));port.setEditor(new JSpinner.NumberEditor(port,"0"));JPasswordField pw=new JPasswordField(24),confirm=new JPasswordField(24);
        ip.getAccessibleContext().setAccessibleName("서버 IPv4 주소");net.getAccessibleContext().setAccessibleName("접속 허용 대역");id.getAccessibleContext().setAccessibleName("관리자 아이디");pw.getAccessibleContext().setAccessibleName("관리자 비밀번호");confirm.getAccessibleContext().setAccessibleName("비밀번호 확인");
        JPanel fields=new JPanel(new GridBagLayout());GridBagConstraints c=new GridBagConstraints();c.insets=new Insets(7,0,7,14);c.anchor=GridBagConstraints.WEST;
        String[] labels={"서버 IPv4 주소","접속 허용 대역 (CIDR)","접속 포트","관리자 아이디","비밀번호 (12자 이상)","비밀번호 확인"};JComponent[] inputs={ip,net,port,id,pw,confirm};
        for(int i=0;i<labels.length;i++){c.gridx=0;c.gridy=i;c.weightx=0;c.fill=GridBagConstraints.NONE;JLabel label=new JLabel(labels[i]);label.setLabelFor(inputs[i]);fields.add(label,c);c.gridx=1;c.weightx=1;c.fill=GridBagConstraints.HORIZONTAL;fields.add(inputs[i],c);}
        JButton refreshNetwork=new JButton("현재 PC의 IP 다시 가져오기");c.gridx=0;c.gridy=6;c.gridwidth=2;fields.add(refreshNetwork,c);
        refreshNetwork.addActionListener(e->{refreshNetwork.setEnabled(false);new SwingWorker<NetworkHint,Void>(){protected NetworkHint doInBackground(){return networkHint();}protected void done(){try{NetworkHint h=get();ip.setText(h.ip());net.setText(h.cidr());}catch(Exception ignored){}finally{refreshNetwork.setEnabled(true);}}}.execute();});
        panel.add(fields,BorderLayout.CENTER);
        JPanel bottom=new JPanel();bottom.setLayout(new BoxLayout(bottom,BoxLayout.Y_AXIS));
        JCheckBox firewall=new JCheckBox("같은 내부망 참여자의 접속 허용 (Windows 관리자 승인)",true);bottom.add(firewall);
        bottom.add(new JLabel("감지한 주소와 대역이 실제 사용할 네트워크인지 확인하세요."));bottom.add(Box.createVerticalStrut(12));
        JLabel status=new JLabel("설정 후 바탕화면에 서버 앱 바로가기를 만듭니다.");bottom.add(status);bottom.add(Box.createVerticalStrut(14));
        JButton start=new JButton("설정하고 서버 시작"),cancel=new JButton("닫기");JPanel actions=new JPanel(new FlowLayout(FlowLayout.RIGHT,8,0));actions.add(cancel);actions.add(start);bottom.add(actions);
        for(Component component:bottom.getComponents())if(component instanceof JComponent jc)jc.setAlignmentX(Component.LEFT_ALIGNMENT);
        panel.add(bottom,BorderLayout.SOUTH);
        boolean[] busy={false};Runnable close=()->{if(busy[0])return;try{lock.release();lockFile.close();}catch(IOException ignored){}frame.dispose();};
        cancel.addActionListener(e->close.run());frame.addWindowListener(new WindowAdapter(){public void windowClosing(WindowEvent e){close.run();}});
        start.addActionListener(event->{
            char[] a=pw.getPassword(),b=confirm.getPassword();Settings settings;
            try{if(!Arrays.equals(a,b))throw new IllegalArgumentException("비밀번호 확인이 일치하지 않습니다.");settings=new Settings(ip.getText().strip(),net.getText().strip(),((Number)port.getValue()).intValue(),id.getText().strip(),new String(a));validate(settings);}
            catch(Exception e){JOptionPane.showMessageDialog(frame,e.getMessage(),"입력 확인",JOptionPane.WARNING_MESSAGE);return;}
            finally{Arrays.fill(a,'\0');Arrays.fill(b,'\0');}
            busy[0]=true;start.setEnabled(false);cancel.setEnabled(false);for(JComponent input:inputs)input.setEnabled(false);boolean allow=firewall.isSelected();firewall.setEnabled(false);status.setText("인증서와 접속 설치팩을 만들고 있습니다. 잠시 기다려 주세요.");
            new SwingWorker<String,Void>(){
                protected String doInBackground() throws Exception {setup(home,settings);try{startupTasks(home,allow);return null;}catch(Exception e){return e.getMessage();}}
                protected void done(){busy[0]=false;pw.setText("");confirm.setText("");
                    try{String warning=get();if(warning!=null)JOptionPane.showMessageDialog(frame,warning+"\n03-Firewall.cmd와 Create-Desktop-Shortcut.cmd로 다시 준비할 수 있습니다.","서버 설정 완료 · 추가 확인",JOptionPane.WARNING_MESSAGE);close.run();openServer(home);}
                    catch(Exception e){start.setEnabled(true);cancel.setEnabled(true);for(JComponent input:inputs)input.setEnabled(true);firewall.setEnabled(true);status.setText("설정을 완료하지 못했습니다. 입력값을 확인해 다시 시도하세요.");Throwable cause=e.getCause()==null?e:e.getCause();JOptionPane.showMessageDialog(frame,cause.getMessage(),"서버 준비 실패",JOptionPane.ERROR_MESSAGE);}
                }
            }.execute();
        });
        frame.getRootPane().setDefaultButton(start);frame.pack();frame.setMinimumSize(new Dimension(710,610));frame.setLocationRelativeTo(null);frame.setVisible(true);
    }
    public static void main(String[] args) throws Exception {
        Path home=resolveHome();
        if(args.length==1&&args[0].equals("--check")){
            ClassroomServer.writeJson(home.resolve("desktop-check.json"),ClassroomServer.obj("home",home.toString(),"java_home",System.getProperty("java.home"),"java_version",System.getProperty("java.version"),"keytool",ClassroomServer.keytool().toString(),"setup_required",!Files.exists(home.resolve("data/server.json"))));return;
        }
        SwingUtilities.invokeLater(()->{try{UIManager.setLookAndFeel(UIManager.getSystemLookAndFeelClassName());
            if(args.length==1&&args[0].equals("--browser-setup")){Map<String,Object> cfg=ClassroomServer.config(home.resolve("data"));BrowserTrust.confirmAndOpen(null,home,ServerControl.browserUri((int)ClassroomServer.num(cfg.get("port"))));}
            else if(Files.exists(home.resolve("data/server.json")))openServer(home);else wizard(home);
        }catch(Exception e){JOptionPane.showMessageDialog(null,e.getMessage(),"Classroom Live 시작 확인",JOptionPane.ERROR_MESSAGE);}});
    }
}
