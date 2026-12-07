import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.function.Predicate;

/** A small, unauthenticated LAN address hint. Never distributes trust or credentials. */
final class LanDiscovery implements AutoCloseable {
    static final int PORT=38443;
    static final String QUERY="CLASSROOMLIVE_DISCOVER_V1 ",REPLY="CLASSROOMLIVE_SERVER_V1 ";
    final DatagramSocket socket;final int httpsPort;final Predicate<InetAddress> allowed;final Thread listener;
    LanDiscovery(int udpPort,int httpsPort,Predicate<InetAddress> allowed)throws IOException {
        this.httpsPort=httpsPort;this.allowed=allowed;
        socket=new DatagramSocket(null);
        try{socket.setReuseAddress(false);socket.bind(new InetSocketAddress("0.0.0.0",udpPort));}
        catch(IOException e){socket.close();throw e;}
        listener=new Thread(this::listen,"classroom-lan-discovery");listener.setDaemon(true);
    }
    void start(){listener.start();}
    int port(){return socket.getLocalPort();}
    byte[] reply(DatagramPacket request) {
        if(!(request.getAddress() instanceof Inet4Address)||!allowed.test(request.getAddress()))return null;
        String query=new String(request.getData(),request.getOffset(),request.getLength(),StandardCharsets.US_ASCII);
        if(!query.matches(QUERY+"[a-fA-F0-9]{32}"))return null;
        return (REPLY+query.substring(QUERY.length())+" "+httpsPort).getBytes(StandardCharsets.US_ASCII);
    }
    private void listen() {
        long window=System.nanoTime();int sent=0;
        while(!socket.isClosed())try {
            DatagramPacket request=new DatagramPacket(new byte[128],128);socket.receive(request);
            byte[] bytes=reply(request);if(bytes==null)continue;
            long now=System.nanoTime();if(now-window>=1_000_000_000L){window=now;sent=0;}
            if(sent>=60)continue;sent++;
            socket.send(new DatagramPacket(bytes,bytes.length,request.getSocketAddress()));
        }catch(IOException e){if(socket.isClosed())return;}
    }
    public void close(){socket.close();try{listener.join(1500);}catch(InterruptedException e){Thread.currentThread().interrupt();}}
}
