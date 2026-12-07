import java.net.*;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.*;
import java.util.*;
import java.util.concurrent.CountDownLatch;
import javax.net.ssl.*;

public class LanDiscoveryTests {
    static void check(boolean condition,String message){if(!condition)throw new AssertionError(message);}
    static void send(DatagramSocket client,int port,String text)throws Exception{byte[] bytes=text.getBytes(StandardCharsets.US_ASCII);client.send(new DatagramPacket(bytes,bytes.length,InetAddress.getLoopbackAddress(),port));}
    static String receive(DatagramSocket client)throws Exception{DatagramPacket p=new DatagramPacket(new byte[512],512);client.receive(p);return new String(p.getData(),0,p.getLength(),StandardCharsets.US_ASCII);}
    public static void main(String[] args)throws Exception {
        Path dir=Files.createTempDirectory("classroom-discovery-test-");
        ClassroomServer.certificates(dir,"192.168.22.156");ClassroomServer.Store store=new ClassroomServer.Store(dir);
        var cfg=ClassroomServer.obj("server_ip","192.168.22.156","port",8443,"allowed_cidrs",List.of("192.168.22.0/24"),"signup_enabled",true);
        ClassroomServer.Service service=new ClassroomServer.Service(cfg,store,dir,0,0);service.start();
        if(args.length>0&&args[0].equals("fixture")) {
            System.out.println(ClassroomServer.Json.encode(ClassroomServer.obj("udp_port",service.discovery.port(),"https_port",service.port,"ca",dir.resolve("tls/classroom-ca.crt").toString())));System.out.flush();
            Runtime.getRuntime().addShutdownHook(new Thread(()->{service.close();try{ServerTests.cleanup(dir);}catch(Exception ignored){}}));new CountDownLatch(1).await();return;
        }
        int udpPort=service.discovery.port();
        try(DatagramSocket client=new DatagramSocket()) {
            client.setSoTimeout(200);String nonce="0123456789abcdef0123456789abcdef";
            send(client,udpPort,LanDiscovery.QUERY+nonce);
            check(receive(client).equals(LanDiscovery.REPLY+nonce+" "+service.port),"reply matches nonce and actual HTTPS port");
            for(String invalid:List.of("hello",LanDiscovery.QUERY, LanDiscovery.QUERY+nonce+"x",LanDiscovery.QUERY+"z".repeat(32),LanDiscovery.QUERY+nonce+"\n",LanDiscovery.QUERY+nonce+"x".repeat(500))) {
                send(client,udpPort,invalid);try{receive(client);throw new AssertionError("malformed discovery request accepted");}catch(SocketTimeoutException expected){}
            }
            byte[] query=(LanDiscovery.QUERY+nonce).getBytes(StandardCharsets.US_ASCII);
            for(String source:List.of("8.8.8.8","192.168.23.1"))check(service.discovery.reply(new DatagramPacket(query,query.length,InetAddress.getByName(source),12345))==null,"outside allowed subnet rejected");
            check(service.discovery.reply(new DatagramPacket(query,query.length,InetAddress.getByName("::1"),12345))==null,"IPv6 discovery rejected");
            KeyStore trust=KeyStore.getInstance(KeyStore.getDefaultType());trust.load(null);trust.setCertificateEntry("ca",ClassroomServer.readCert(dir.resolve("tls/classroom-ca.crt")));
            TrustManagerFactory tm=TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());tm.init(trust);SSLContext ssl=SSLContext.getInstance("TLS");ssl.init(null,tm.getTrustManagers(),null);
            HttpClient http=HttpClient.newBuilder().sslContext(ssl).build();
            try(DatagramSocket occupied=new DatagramSocket(0);var fallback=new ClassroomServer.Service(cfg,store,dir,0,occupied.getLocalPort())) {
                fallback.start();check(fallback.discovery==null,"occupied UDP port does not replace another listener");
                check(http.send(HttpRequest.newBuilder(URI.create("https://127.0.0.1:"+fallback.port+"/api/health")).GET().build(),HttpResponse.BodyHandlers.ofString()).statusCode()==200,"HTTPS remains usable without discovery");
            }
        }finally{service.close();ServerTests.cleanup(dir);}
        try(DatagramSocket again=new DatagramSocket(udpPort)){check(again.isBound(),"discovery UDP port released after shutdown");}
        System.out.println("PASS real UDP discovery response, nonce/port, malformed/oversized requests, subnet/IPv6 filtering, UDP collision with working HTTPS, shutdown socket release. No trust or firewall changes.");
    }
}
