import com.sun.net.httpserver.HttpExchange;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.Semaphore;
import java.util.zip.*;
import static java.nio.file.StandardOpenOption.*;

/** Authenticated room attachments. Disk names are generated IDs, never user filenames. */
final class RoomFiles {
    static final long MAX_FILE=20L*1024*1024,MAX_ROOM=200L*1024*1024,MAX_TOTAL=1024L*1024*1024;
    final ClassroomServer.Store store;final Path root;
    final Semaphore uploads=new Semaphore(2),downloads=new Semaphore(4);
    final Set<String> pendingDelete=new HashSet<>();
    final Map<String,Long> reserved=new HashMap<>();final Map<String,Integer> pending=new HashMap<>();
    RoomFiles(ClassroomServer.Store store,Path dir)throws IOException{this.store=store;root=dir.resolve("files");if(Files.isSymbolicLink(root))throw new IOException("파일 저장 폴더를 확인하세요.");prune(true);}
    static boolean id(String value){try{return UUID.fromString(value).toString().equals(value);}catch(Exception e){return false;}}
    Path path(String id){if(!id(id))throw new ClassroomServer.UserError("파일 식별자가 올바르지 않습니다.");return root.resolve(id+".bin");}
    static Map<String,String> query(HttpExchange e){
        String raw=e.getRequestURI().getRawQuery();if(raw==null||raw.length()>600)throw new ClassroomServer.UserError("파일 요청을 확인하세요.");
        Map<String,String> result=new HashMap<>();for(String part:raw.split("&")){String[] pair=part.split("=",2);if(pair.length!=2||!Set.of("room","client","file").contains(pair[0])||result.put(pair[0],URLDecoder.decode(pair[1],StandardCharsets.UTF_8))!=null)throw new ClassroomServer.UserError("파일 요청을 확인하세요.");}return result;
    }
    Map<String,Object> member(String token,String room,String client){Map<String,Object> user=store.user(token);store.requireMember(user,room,ClassroomServer.client(client));return user;}
    boolean mayDelete(Map<String,Object> user,Map<String,Object> file){Map<String,Object> room=store.find("rooms","id",file.get("room_id"));return Objects.equals(user.get("id"),file.get("user_id"))||ClassroomServer.yes(user.get("admin"))||room!=null&&Objects.equals(user.get("id"),room.get("owner_id"));}
    Map<String,Object> visible(Map<String,Object> user,Map<String,Object> file){return ClassroomServer.obj("id",file.get("id"),"name",file.get("name"),"size",file.get("size"),"uploader",file.get("uploader"),"created_at",ClassroomServer.iso(ClassroomServer.num(file.get("created"))),"can_delete",mayDelete(user,file));}
    List<Object> list(Map<String,Object> user,String room){List<Object> result=new ArrayList<>();for(Map<String,Object> file:store.list("files"))if(Objects.equals(room,file.get("room_id")))result.add(visible(user,file));return result;}
    Map<String,Object> upload(HttpExchange exchange,String token,String room,String client,long length)throws Exception {
        if(length<0||length>MAX_FILE)throw new ClassroomServer.UserError("파일은 하나당 20MB까지 보낼 수 있습니다.");
        String encoded=exchange.getRequestHeaders().getFirst("X-File-Name");if(encoded==null||encoded.length()>1800)throw new ClassroomServer.UserError("파일 이름을 확인하세요.");
        String name=URLDecoder.decode(encoded,StandardCharsets.UTF_8);if(name.isBlank()||name.length()>180||name.equals(".")||name.equals("..")||name.matches("(?s).*[\\p{Cntrl}/\\\\].*"))throw new ClassroomServer.UserError("파일 이름은 경로 없이 180자 이내로 사용하세요.");
        if(!uploads.tryAcquire())throw new ClassroomServer.UserError("다른 파일 전송이 진행 중입니다. 잠시 후 다시 보내세요.");
        boolean held=false,committed=false;String fid=UUID.randomUUID().toString();Path temporary=root.resolve(fid+".part"),target=path(fid);
        try {
            synchronized(store){
                member(token,room,client);
                long[] disk=usage();long total=disk[0]+reserved.values().stream().mapToLong(Long::longValue).sum();
                long used=store.list("files").stream().filter(f->Objects.equals(room,f.get("room_id"))).mapToLong(f->ClassroomServer.num(f.get("size"))).sum()+reserved.getOrDefault(room,0L);
                long count=store.list("files").stream().filter(f->Objects.equals(room,f.get("room_id"))).count()+pending.getOrDefault(room,0);
                if(used+length>MAX_ROOM||count>=50)throw new ClassroomServer.UserError("이 방은 파일 50개·합계 200MB까지 보관합니다. 기존 파일을 정리하세요.");
                if(total+length>MAX_TOTAL||disk[1]+pending.values().stream().mapToInt(Integer::intValue).sum()>=1000)throw new ClassroomServer.UserError("서버 파일 보관 한도에 도달했습니다. 관리자에게 문의하세요.");
                reserved.merge(room,length,Long::sum);pending.merge(room,1,Integer::sum);held=true;
            }
            Files.createDirectories(root);
            try(InputStream input=exchange.getRequestBody();OutputStream output=Files.newOutputStream(temporary,CREATE_NEW,WRITE)){
                byte[] buffer=new byte[16384];long received=0;int n;
                while((n=input.read(buffer))!=-1){received+=n;if(received>length)throw new ClassroomServer.UserError("파일 크기가 요청과 다릅니다.");output.write(buffer,0,n);}
                if(received!=length)throw new ClassroomServer.UserError("파일 전송이 중단되었습니다.");
            }
            synchronized(store){
                Map<String,Object> user=member(token,room,client),membership=store.requireMember(user,room,client);
                try{Files.move(temporary,target,StandardCopyOption.ATOMIC_MOVE);}catch(AtomicMoveNotSupportedException e){Files.move(temporary,target);}
                Map<String,Object> record=ClassroomServer.obj("id",fid,"room_id",room,"user_id",user.get("id"),"uploader",membership.get("name"),"name",name,"size",length,"created",ClassroomServer.now());
                store.list("files").add(record);try{store.save();}catch(IOException e){store.list("files").remove(record);throw e;}
                committed=true;return visible(user,record);
            }
        }finally{
            synchronized(store){if(held){reserved.compute(room,(k,v)->v==null||v==length?null:v-length);pending.compute(room,(k,v)->v==null||v==1?null:v-1);}}
            uploads.release();Files.deleteIfExists(temporary);if(!committed)Files.deleteIfExists(target);
        }
    }
    void remove(Map<String,Object> user,String room,String fid)throws IOException {
        Map<String,Object> file=store.find("files","id",fid);if(file==null||!Objects.equals(room,file.get("room_id")))throw new ClassroomServer.UserError("파일을 찾을 수 없습니다.");
        if(!mayDelete(user,file))throw new ClassroomServer.UserError("파일을 보낸 사람이나 방장·관리자만 삭제할 수 있습니다.");
        int index=store.list("files").indexOf(file);store.list("files").remove(file);pendingDelete.add(fid);store.filesDirty=true;
        try{store.save();}catch(IOException e){store.list("files").add(index,file);pendingDelete.remove(fid);store.filesDirty=false;throw e;}
    }
    void download(HttpExchange exchange,String token,Map<String,String> args)throws Exception {
        if(!downloads.tryAcquire())throw new ClassroomServer.UserError("다른 다운로드가 진행 중입니다. 잠시 후 다시 시도하세요.");
        try {
            InputStream input;Map<String,Object> file;long length;
            synchronized(store){
                member(token,args.get("room"),args.get("client"));file=store.find("files","id",args.get("file"));
                if(file==null||!Objects.equals(args.get("room"),file.get("room_id")))throw new ClassroomServer.UserError("파일을 찾을 수 없습니다.");
                Path path=path(ClassroomServer.str(file.get("id")));if(Files.isSymbolicLink(path)||!Files.isRegularFile(path))throw new ClassroomServer.UserError("서버에서 파일을 찾을 수 없습니다.");
                length=Files.size(path);if(length!=ClassroomServer.num(file.get("size")))throw new ClassroomServer.UserError("파일 크기를 확인할 수 없습니다.");input=Files.newInputStream(path);
            }
            try(input){
                var headers=exchange.getResponseHeaders();headers.set("Content-Type","application/octet-stream");headers.set("X-Content-Type-Options","nosniff");headers.set("Cache-Control","no-store");headers.set("Content-Security-Policy","sandbox");headers.set("Cross-Origin-Resource-Policy","same-origin");
                headers.set("Content-Disposition","attachment; filename=download; filename*=UTF-8''"+URLEncoder.encode(ClassroomServer.str(file.get("name")),StandardCharsets.UTF_8).replace("+","%20"));
                exchange.sendResponseHeaders(200,length==0?-1:length);try(OutputStream output=exchange.getResponseBody()){input.transferTo(output);}
            }
        }finally{downloads.release();}
    }
    long[] usage()throws IOException{
        long bytes=0,count=0;if(Files.isDirectory(root))try(var paths=Files.newDirectoryStream(root,"*.bin")){for(Path p:paths){if(Files.isSymbolicLink(p))throw new IOException("파일 저장 경로를 확인하세요.");bytes+=Files.size(p);count++;if(bytes>MAX_TOTAL||count>=1000)break;}}return new long[]{bytes,count};
    }
    void prune(boolean startup){
        if(!Files.isDirectory(root)||Files.isSymbolicLink(root))return;
        // Only explicit deletion targets are removed. Unreferenced .bin files may be recoverable data.
        if(!startup){for(String fid:new ArrayList<>(pendingDelete))try{Files.deleteIfExists(path(fid));pendingDelete.remove(fid);}catch(IOException e){}return;}
        try(var paths=Files.newDirectoryStream(root,"*.part")){for(Path p:paths){String name=p.getFileName().toString();if(name.length()==41&&id(name.substring(0,36))&&!Files.isSymbolicLink(p))try{Files.deleteIfExists(p);}catch(IOException e){}}}catch(IOException e){System.err.println("파일 임시 폴더 확인: "+e.getClass().getSimpleName());}
    }
    void backup(Path json)throws IOException {
        if(store.list("files").isEmpty())return;
        Path target=json.resolveSibling(json.getFileName().toString().replaceFirst("\\.json$","-files.zip"));
        try(ZipOutputStream zip=new ZipOutputStream(Files.newOutputStream(target,CREATE_NEW,WRITE))){
            zip.putNextEntry(new ZipEntry("classroom-data.json"));Files.copy(json,zip);zip.closeEntry();
            for(var file:store.list("files")){Path source=path(ClassroomServer.str(file.get("id")));zip.putNextEntry(new ZipEntry("files/"+source.getFileName()));Files.copy(source,zip);zip.closeEntry();}
        }catch(IOException e){Files.deleteIfExists(target);throw e;}
    }
}
