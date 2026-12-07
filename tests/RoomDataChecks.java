import java.nio.file.*;
import java.util.*;
import java.util.zip.ZipFile;
public class RoomDataChecks {
 public static void main(String[] args)throws Exception{
  Path dir=Path.of(args[0]);ClassroomServer.Store loaded=new ClassroomServer.Store(dir);
  if(loaded.list("files").size()!=1)throw new AssertionError("persisted attachment missing");
  var record=loaded.list("files").get(0);Path source=loaded.files.path(ClassroomServer.str(record.get("id")));
  Path json=loaded.backup(dir),zip=json.resolveSibling(json.getFileName().toString().replace(".json","-files.zip"));
  try(ZipFile backup=new ZipFile(zip.toFile())){
   if(backup.size()!=2||!Arrays.equals(backup.getInputStream(backup.getEntry("files/"+source.getFileName())).readAllBytes(),Files.readAllBytes(source)))throw new AssertionError("attachment backup mismatch");
   if(backup.getEntry("classroom-data.json")==null)throw new AssertionError("backup metadata missing");
  }
  System.out.println("PASS attachment persistence and database+binary ZIP backup");
 }
}
