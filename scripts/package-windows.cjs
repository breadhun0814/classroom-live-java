// Windows x64 portable app with a private Temurin runtime; never includes user data.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {execFileSync}=require('node:child_process');
const root=path.join(__dirname,'..'),build=path.resolve(root,'build');
const files=['Start-Classroom.cmd','ClassroomLive.jar','ServerControl.jar','ClassroomLive.ico','ClassroomLive.png','Server-App.cmd','Server-App.vbs','Server-App-Debug.cmd','Create-Desktop-Shortcut.cmd','00-Java-Check.cmd','01-Setup.cmd','02-Start.cmd','03-Firewall.cmd','04-Backup.cmd','05-Reset-Password.cmd','QUICK_START_KO.txt','START_HERE.html','guide.js','guide.css','install.html','portfolio.css','portfolio-icon.svg','java-path.example.txt','scripts/java-runtime.ps1','scripts/start-classroom.ps1','scripts/run.ps1','scripts/control.ps1','scripts/firewall.ps1','scripts/create-shortcut.ps1','scripts/desktop-setup.ps1','scripts/register-browser.ps1','scripts/install-client-certificate.ps1','certificate.html','downloads/ClassroomLive-Participant.zip','downloads/ClassroomLive-Participant.zip.sha256','downloads/ClassroomLive-Participant.vbs','downloads/ClassroomLive-Participant.vbs.sha256'];
if(process.platform!=='win32')throw Error('Build this Windows package on Windows.');
const jdk=process.env.PACKAGE_JAVA_HOME||process.env.JAVA_HOME;
if(!jdk)throw Error('Set PACKAGE_JAVA_HOME to the verified Eclipse Temurin 21 Windows x64 JDK.');
const meta=JSON.parse(fs.readFileSync(path.join(__dirname,'runtime-source.json'),'utf8'));
const release=fs.readFileSync(path.join(jdk,'release'),'utf8');
if(!release.includes('IMPLEMENTOR="Eclipse Adoptium"')||!release.includes('JAVA_VERSION="'+meta.javaVersion+'"')||!release.includes('OS_ARCH="x86_64"'))throw Error('Package JDK must match runtime-source.json (Temurin x64).');
const bin=name=>path.join(jdk,'bin',name+'.exe'),run=(name,args)=>execFileSync(bin(name),args,{cwd:root,stdio:'inherit'});
fs.mkdirSync(build,{recursive:true});
const stage=fs.mkdtempSync(path.join(build,'portable-package-'));
const modules=['java.desktop','java.net.http','jdk.httpserver','jdk.crypto.ec','jdk.crypto.mscapi','jdk.localedata'];
try{
 run('java',['Build.java']);
 require('./package-participant.cjs');
 const runtime=path.join(stage,'runtime'),input=path.join(stage,'input'),dest=path.join(stage,'image');
 fs.mkdirSync(input);fs.copyFileSync(path.join(root,'DesktopLauncher.jar'),path.join(input,'DesktopLauncher.jar'));
 run('jlink',['--module-path',path.join(jdk,'jmods'),'--add-modules',modules.join(','),'--strip-debug','--no-header-files','--no-man-pages','--compress=2','--output',runtime]);
 for(const exe of ['java.exe','javaw.exe','keytool.exe'])if(!fs.existsSync(path.join(runtime,'bin',exe)))throw Error('Missing bundled '+exe);
 run('jpackage',['--type','app-image','--name','ClassroomLive','--app-version','1.5.0','--vendor','Classroom Live','--description','Classroom Live LAN collaboration server','--input',input,'--main-jar','DesktopLauncher.jar','--main-class','DesktopLauncher','--runtime-image',runtime,'--icon',path.join(root,'ClassroomLive.ico'),'--java-options','-Dfile.encoding=UTF-8','--java-options','-Dstdout.encoding=UTF-8','--java-options','-Dstderr.encoding=UTF-8','--java-options','--add-modules=jdk.httpserver','--dest',dest]);
 const app=path.join(dest,'ClassroomLive');
 for(const file of files){const target=path.join(app,file);fs.mkdirSync(path.dirname(target),{recursive:true});fs.copyFileSync(path.join(root,file),target);}
 fs.copyFileSync(path.join(__dirname,'runtime-source.json'),path.join(app,'runtime-source.json'));
 fs.writeFileSync(path.join(app,'RUNTIME-NOTICE.txt'),`Classroom Live includes a private Eclipse Temurin ${meta.javaVersion} runtime for Windows x64.\r\nNo system-wide Java installation, PATH or JAVA_HOME change is required.\r\nRuntime origin: ${meta.downloadUrl}\r\nOriginal JDK ZIP SHA-256: ${meta.sha256}\r\nSource: ${meta.sourceUrl}\r\nRuntime modules: ${modules.join(', ')} and dependencies.\r\nOpenJDK license and third-party notices are retained under runtime/legal.\r\n`,'utf8');
 const output=path.join(root,'downloads','ClassroomLive-Windows.zip');fs.mkdirSync(path.dirname(output),{recursive:true});
 run('jar',['--create','--file',output,'--no-manifest','-C',dest,'ClassroomLive']);
 const data=fs.readFileSync(output),sha256=crypto.createHash('sha256').update(data).digest('hex');
 fs.writeFileSync(output+'.sha256',sha256+'  ClassroomLive-Windows.zip\n');
 console.log(JSON.stringify({output,bytes:data.length,sha256,javaVersion:meta.javaVersion,platform:'windows-x64'}));
}finally{
 const resolved=path.resolve(stage);if(path.dirname(resolved)!==build||!path.basename(resolved).startsWith('portable-package-'))throw Error('Unexpected staging path');
 fs.rmSync(resolved,{recursive:true,force:true});
}
