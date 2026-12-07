import javax.swing.*;
import javax.swing.border.EmptyBorder;
import javax.net.ssl.*;
import java.awt.*;
import java.awt.datatransfer.StringSelection;
import java.awt.event.*;
import java.net.*;
import java.io.*;
import java.nio.file.*;
import java.security.KeyStore;
import java.security.cert.CertificateFactory;
import java.util.Map;
import java.util.concurrent.*;

/** Local desktop control panel. Does not change server config, database or certificates. */
public final class ServerControl {
    final Path home;final ManagedServer server=new ManagedServer();
    final JFrame frame=new JFrame("Classroom Live · 서버 관리");
    final JLabel status=new JLabel("● 중지됨"),address=new JLabel("설정 읽는 중");
    final JTextArea logs=new JTextArea();final JButton start=new JButton("▶ 서버 시작"),stop=new JButton("■ 서버 종료");
    final ScheduledExecutorService worker=Executors.newSingleThreadScheduledExecutor(r->{Thread t=new Thread(r,"server-control-health");t.setDaemon(true);return t;});
    URI url;int port;SSLContext ssl;volatile boolean stopping=false;boolean closing=false;volatile long generation=0;
    ServerControl(Path home)throws Exception{
        this.home=home;
        Map<String,Object> cfg=ClassroomServer.config(home.resolve("data"));
        port=(int)ClassroomServer.num(cfg.get("port"));url=URI.create("https://"+ClassroomServer.str(cfg.get("server_ip"))+":"+port+"/");
        KeyStore trust=KeyStore.getInstance(KeyStore.getDefaultType());trust.load(null,null);
        try(InputStream in=Files.newInputStream(home.resolve("data/tls/classroom-ca.crt"))){trust.setCertificateEntry("classroom",CertificateFactory.getInstance("X.509").generateCertificate(in));}
        TrustManagerFactory tm=TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());tm.init(trust);ssl=SSLContext.getInstance("TLS");ssl.init(null,tm.getTrustManagers(),null);
        frame.setDefaultCloseOperation(WindowConstants.DO_NOTHING_ON_CLOSE);frame.setMinimumSize(new Dimension(780,510));frame.setSize(900,610);frame.setLocationRelativeTo(null);
        if(Files.isRegularFile(home.resolve("ClassroomLive.png")))frame.setIconImage(new ImageIcon(home.resolve("ClassroomLive.png").toString()).getImage());
        JPanel content=new JPanel(new BorderLayout(12,12));content.setBorder(new EmptyBorder(20,20,20,20));frame.setContentPane(content);
        JPanel top=new JPanel();top.setLayout(new BoxLayout(top,BoxLayout.Y_AXIS));
        JLabel title=new JLabel("Classroom Live 서버");title.setFont(title.getFont().deriveFont(Font.BOLD,25f));top.add(title);top.add(Box.createVerticalStrut(12));status.setFont(status.getFont().deriveFont(Font.BOLD,17f));top.add(status);
        address.setText(url.toString());address.setFont(address.getFont().deriveFont(16f));top.add(Box.createVerticalStrut(8));top.add(address);top.add(Box.createVerticalStrut(8));top.add(new JLabel("참여자는 브라우저로 접속합니다. 사용하는 동안 이 앱과 서버 PC를 켜 두세요."));content.add(top,BorderLayout.NORTH);
        logs.setEditable(false);logs.setFont(new Font(Font.MONOSPACED,Font.PLAIN,13));logs.setLineWrap(true);logs.setWrapStyleWord(true);content.add(new JScrollPane(logs),BorderLayout.CENTER);
        JPanel bottom=new JPanel(new BorderLayout(6,6)),buttons=new JPanel(new GridLayout(0,4,8,8));
        buttons.add(start);buttons.add(stop);stop.setEnabled(false);
        JButton open=new JButton("사이트 열기"),copy=new JButton("주소 복사"),connection=new JButton("접속정보 복사"),folder=new JButton("서버 폴더"),pack=new JButton("참가자 ZIP 저장"),allow=new JButton("참가자 접속 허용");
        for(JButton b:new JButton[]{open,allow,copy,connection,folder,pack})buttons.add(b);
        bottom.add(buttons,BorderLayout.CENTER);bottom.add(new JLabel("창의 X를 누르면 종료 여부를 확인합니다. 최소화하면 서버는 계속 실행됩니다."),BorderLayout.SOUTH);content.add(bottom,BorderLayout.SOUTH);
        start.addActionListener(e->start());stop.addActionListener(e->confirmStop(false));
        open.setToolTipText("이 PC의 로컬 주소로 접속합니다. 최초 접속에는 참여자 설치팩의 CA 등록이 필요합니다.");
        open.addActionListener(e->desktop(()->BrowserTrust.confirmAndOpen(frame,home,browserUri(port))));
        copy.addActionListener(e->{Toolkit.getDefaultToolkit().getSystemClipboard().setContents(new StringSelection(url.toString()),null);append("접속 주소를 복사했습니다.");});
        connection.setToolTipText("참가자 도구가 인증서를 직접 받도록 서버 주소와 CA 지문을 함께 복사합니다.");
        connection.addActionListener(e->desktop(()->{Toolkit.getDefaultToolkit().getSystemClipboard().setContents(new StringSelection(participantConnectionInfo(home)),null);append("주소와 CA 지문이 담긴 접속정보를 복사했습니다. 참가자에게 이 문자열만 전달하세요.");}));
        folder.addActionListener(e->desktop(()->Desktop.getDesktop().open(home.toFile())));
        pack.setToolTipText("이 서버의 공개 인증서와 등록 도구가 함께 든 참가자 ZIP을 원하는 곳에 저장합니다.");
        pack.addActionListener(e->desktop(this::saveParticipantPack));
        allow.setToolTipText("Windows 관리자 승인 후 허용 대역에 HTTPS와 자동 검색 UDP 38443을 허용합니다.");
        allow.addActionListener(e->{allow.setEnabled(false);append("참가자 접속과 자동 검색을 허용합니다. Windows 관리자 확인 창이 뜨면 직접 승인하세요.");new SwingWorker<Void,Void>(){
            protected Void doInBackground()throws Exception{DesktopLauncher.startupTasks(home,true,true);return null;}
            protected void done(){allow.setEnabled(true);try{get();append("참가자 접속과 자동 검색 허용을 완료했습니다.");}catch(Exception error){Throwable cause=error.getCause()==null?error:error.getCause();append("접속 허용을 완료하지 못했습니다: "+cause.getMessage());JOptionPane.showMessageDialog(frame,cause.getMessage(),"참가자 접속 허용 확인",JOptionPane.WARNING_MESSAGE);}}
        }.execute();});
        frame.addWindowListener(new WindowAdapter(){public void windowClosing(WindowEvent e){if(server.isRunning())confirmStop(true);else dispose();}});
        append("계정과 대화, 서버 인증서는 프로그램 폴더의 data에 보관합니다.");
        append("서버 상태와 실행 기록을 이 창에서 확인할 수 있습니다.");
        append("참가자는 최신 공통 참가자 파일에서 서버를 자동으로 찾을 수 있습니다. 검색이 안 되면 참가자 접속 허용을 누르거나 주소를 직접 입력하세요. 최초 인증서 등록은 참가자가 직접 승인합니다.");
        Runtime.getRuntime().addShutdownHook(new Thread(()->{try{server.closePipe();server.awaitStop(5,TimeUnit.SECONDS);}catch(Exception ignored){}},"control-cleanup"));
        worker.scheduleWithFixedDelay(this::probe,1,2,TimeUnit.SECONDS);
    }
    interface IOAction{void run()throws Exception;}
    static String participantConnectionInfo(Path home)throws Exception{
        Map<String,Object> cfg=ClassroomServer.config(home.resolve("data"));
        return "https://"+cfg.get("server_ip")+":"+ClassroomServer.num(cfg.get("port"))+"/#ca-sha256="+BrowserTrust.fingerprint(ClassroomServer.readCert(home.resolve("data/tls/classroom-ca.crt")));
    }
    static Path exportParticipantPack(Path home,Path destination)throws Exception{
        Path target=destination.toAbsolutePath().normalize();
        if(!target.getFileName().toString().toLowerCase(java.util.Locale.ROOT).endsWith(".zip"))throw new IOException("참가자 설치팩은 ZIP 파일로 저장하세요.");
        Path source=ClassroomServer.certificatePack(home.resolve("data"),ClassroomServer.config(home.resolve("data"))).toAbsolutePath().normalize();
        if(source.equals(target))return target;
        Path temp=Files.createTempFile(target.getParent(),"classroom-participant-",".tmp");
        try{Files.copy(source,temp,StandardCopyOption.REPLACE_EXISTING);try{Files.move(temp,target,StandardCopyOption.ATOMIC_MOVE,StandardCopyOption.REPLACE_EXISTING);}catch(AtomicMoveNotSupportedException e){Files.move(temp,target,StandardCopyOption.REPLACE_EXISTING);}}
        finally{Files.deleteIfExists(temp);}
        return target;
    }
    void saveParticipantPack()throws Exception{
        JFileChooser chooser=new JFileChooser();chooser.setDialogTitle("이 서버의 인증서가 포함된 참가자 ZIP 저장");
        chooser.setFileFilter(new javax.swing.filechooser.FileNameExtensionFilter("참가자 ZIP 파일","zip"));chooser.setAcceptAllFileFilterUsed(false);
        chooser.setSelectedFile(home.resolve("ClassroomLive-Participant-Setup.zip").toFile());
        if(chooser.showSaveDialog(frame)!=JFileChooser.APPROVE_OPTION)return;
        Path selected=chooser.getSelectedFile().toPath();if(!selected.getFileName().toString().toLowerCase(java.util.Locale.ROOT).endsWith(".zip"))selected=selected.resolveSibling(selected.getFileName()+".zip");
        if(Files.exists(selected)&&JOptionPane.showConfirmDialog(frame,"같은 이름의 ZIP이 있습니다. 바꿔 저장할까요?","참가자 ZIP 저장",JOptionPane.YES_NO_OPTION)!=JOptionPane.YES_OPTION)return;
        Path saved=exportParticipantPack(home,selected);String fp=BrowserTrust.fingerprint(ClassroomServer.readCert(home.resolve("data/tls/classroom-ca.crt")));
        JTextArea message=new JTextArea("저장 완료: "+saved+"\n\n이 ZIP 하나만 참가자에게 전달하세요.\n이 서버의 공개 인증서와 등록 도구가 함께 들어 있습니다.\n압축 해제 후 Install-Certificate.vbs에서 지문을 확인하고 직접 승인합니다.\n같은 CA를 이미 등록했다면 다시 설치할 필요가 없습니다.\n\n접속 주소: "+url+"\nCA SHA-256:\n"+fp.substring(0,32)+"\n"+fp.substring(32)+"\n\n새 서버를 만들거나 CA를 바꿨다면 그 서버에서 ZIP을 다시 저장하세요.",14,58);
        message.setEditable(false);message.setLineWrap(true);message.setWrapStyleWord(true);message.setBackground(UIManager.getColor("Panel.background"));message.setFont(UIManager.getFont("Label.font"));
        JScrollPane details=new JScrollPane(message);details.setPreferredSize(new Dimension(640,330));
        JOptionPane.showMessageDialog(frame,details,"인증서 포함 참가자 ZIP",JOptionPane.INFORMATION_MESSAGE);append("인증서가 포함된 참가자 ZIP을 저장했습니다: "+saved);
    }
    static URI browserUri(int port){return URI.create("https://127.0.0.1:"+port+"/");}
    void desktop(IOAction action){try{action.run();}catch(Exception e){JOptionPane.showMessageDialog(frame,e.getMessage(),"작업 실패",JOptionPane.ERROR_MESSAGE);}}
    void append(String line){SwingUtilities.invokeLater(()->{logs.append(line+"\n");if(logs.getDocument().getLength()>100000)logs.replaceRange("",0,20000);logs.setCaretPosition(logs.getDocument().getLength());});}
    void start(){
        if(server.isRunning())return;stopping=false;closing=false;generation++;long run=generation;
        try{start.setEnabled(false);stop.setEnabled(true);status.setText("● 시작 중…");append("서버를 시작합니다.");
            server.start(home,this::append,code->SwingUtilities.invokeLater(()->{if(generation!=run)return;boolean expected=stopping;stopping=false;start.setEnabled(true);stop.setEnabled(false);status.setText(expected&&code==0?"● 중지됨":"● 종료됨 (코드 "+code+")");append("서버 프로세스 종료: "+code);if(closing)dispose();}));
        }catch(Exception e){start.setEnabled(true);stop.setEnabled(false);status.setText("● 시작 실패");append(e.getMessage());}
    }
    void confirmStop(boolean close){
        if(stopping){if(close)closing=true;return;}
        int answer=JOptionPane.showConfirmDialog(frame,"서버를 종료하면 모든 사용자의 연결이 끊깁니다.\n회원·방·채팅 기록은 보존됩니다. 종료할까요?","서버 종료",JOptionPane.YES_NO_OPTION,JOptionPane.WARNING_MESSAGE);
        if(answer!=JOptionPane.YES_OPTION)return;closing=close;stopping=true;status.setText("● 안전하게 종료 중…");stop.setEnabled(false);
        try{server.requestStop();}catch(IOException e){stopping=false;closing=false;stop.setEnabled(true);append("종료 요청 오류: "+e.getMessage());}
    }
    void probe(){
        if(!server.isRunning())return;long run=generation;boolean ready=false;
        try{HttpsURLConnection c=(HttpsURLConnection)URI.create("https://127.0.0.1:"+port+"/api/health").toURL().openConnection();
            c.setSSLSocketFactory(ssl.getSocketFactory());c.setConnectTimeout(1500);c.setReadTimeout(1500);c.setInstanceFollowRedirects(false);
            try{ready=c.getResponseCode()==200;}finally{c.disconnect();}
        }catch(Exception ignored){}
        final boolean ok=ready;SwingUtilities.invokeLater(()->{if(generation==run&&server.isRunning()&&!stopping)status.setText(ok?"● 실행 중 · HTTPS 응답 정상":"● 시작 중 / 응답 확인 중 · 실행 기록을 확인하세요");});
    }
    void dispose(){worker.shutdownNow();frame.dispose();System.exit(0);}
    static Path resolveHome(String[] args)throws Exception{
        if(args.length==1&&!args[0].equals("--check"))return Path.of(args[0]).toAbsolutePath();
        Path location=Path.of(ServerControl.class.getProtectionDomain().getCodeSource().getLocation().toURI());
        return Files.isRegularFile(location)&&location.getFileName().toString().endsWith(".jar")?location.getParent():Path.of("").toAbsolutePath();
    }
    static ServerControl open(Path home,boolean autoStart,boolean visible)throws Exception{
        ServerControl control=new ServerControl(home);control.frame.setVisible(visible);if(autoStart)control.start();return control;
    }
    public static void main(String[] args)throws Exception{
        boolean autoStart=java.util.Arrays.asList(args).contains("--start");
        String[] locationArgs=java.util.Arrays.stream(args).filter(a->!a.equals("--start")).toArray(String[]::new);
        Path home=resolveHome(locationArgs);
        if(locationArgs.length==1&&locationArgs[0].equals("--check")){
            Map<String,Object> cfg=ClassroomServer.config(home.resolve("data"));
            if(!Files.isRegularFile(home.resolve("data/tls/classroom-ca.crt")))throw new IOException("교실 CA 인증서가 없습니다.");
            System.out.println("Server app home: "+home+" / https://"+cfg.get("server_ip")+":"+cfg.get("port")+"/");return;
        }
        SwingUtilities.invokeLater(()->{try{UIManager.setLookAndFeel(UIManager.getSystemLookAndFeelClassName());open(home,autoStart,true);}
            catch(Exception e){JOptionPane.showMessageDialog(null,"기존 서버 폴더에 파일을 넣었는지 확인하세요.\nClassroomLive.jar와 data 폴더 옆에서 실행해야 합니다.\n\n"+e.getMessage(),"서버 관리 앱 시작 실패",JOptionPane.ERROR_MESSAGE);System.exit(1);}});
    }
}
