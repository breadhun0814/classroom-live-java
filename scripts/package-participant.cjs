// Public registration tool: no CA, private key, Java or server data.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'),build=path.join(root,'build');fs.mkdirSync(build,{recursive:true});
const stage=fs.mkdtempSync(path.join(build,'participant-tool-'));
try{
 const source=fs.readFileSync(path.join(__dirname,'install-client-certificate.ps1'),'utf8').replace(/^\uFEFF/,'').replace(/\r\n/g,'\n').replace(/\n/g,'\r\n');
 fs.writeFileSync(path.join(stage,'Install-Certificate.ps1'),'\uFEFF'+source);
 const launcher='Set sh = CreateObject("WScript.Shell")\r\nSet fs = CreateObject("Scripting.FileSystemObject")\r\nscript = fs.BuildPath(fs.GetParentFolderName(WScript.ScriptFullName), "Install-Certificate.ps1")\r\nsh.Run "powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File """ & script & """__MODE__", 0, False\r\n';
 fs.writeFileSync(path.join(stage,'Install-Certificate.vbs'),launcher.replace('__MODE__',''));
 fs.writeFileSync(path.join(stage,'Remove-Certificate.vbs'),launcher.replace('__MODE__',' -Remove'));
 const connect=fs.readFileSync(path.join(__dirname,'connect-participant.ps1'),'utf8').replace(/^\uFEFF/,'').replace(/\r\n/g,'\n').replace(/\n/g,'\r\n');
 fs.writeFileSync(path.join(stage,'Connect-To-Server.ps1'),'\uFEFF'+connect);
 fs.writeFileSync(path.join(stage,'Connect-To-Server.vbs'),launcher.replace(/Install-Certificate\.ps1/g,'Connect-To-Server.ps1').replace('__MODE__',''));
 fs.writeFileSync(path.join(stage,'READ_ME.txt'),'\uFEFFClassroom Live 참가자 접속 도구\r\n\r\n1. ZIP 전체 압축 해제 후 Connect-To-Server.vbs를 실행합니다.\r\n2. 운영자가 서버 앱의 접속정보 복사로 준 주소와 지문을 붙여넣습니다.\r\n3. 도구가 서버 인증서를 직접 가져와 검증합니다. 등록을 직접 승인하면 사이트가 열립니다.\r\n\r\n서버 PC에서 인증서 파일을 따로 받아 옮길 필요가 없습니다. 서버 PC는 켜져 있고 같은 내부망에서 통신할 수 있어야 합니다.\r\n주소만 받았다면 운영자에게 CA SHA-256 지문도 받아 입력하세요. 처음 접속하는 서버가 맞는지 확인하는 정보입니다.\r\n카메라와 마이크 권한은 브라우저에서 별도로 허용합니다. 경고가 남으면 브라우저 모든 창을 닫고 다시 엽니다.\r\n\r\n파일로 인증서를 받은 경우에는 Install-Certificate.vbs를 사용합니다. 운영자가 준 인증서 포함 ZIP이 있다면 그 ZIP의 도구를 써도 됩니다.\r\nWindows 10/11용입니다. Java나 서버 앱은 필요 없습니다. 조직 정책으로 등록이 제한되면 담당자에게 요청하세요.\r\n안내: https://breadhun0814.github.io/classroom-live-java/certificate.html\r\n');
 const output=path.join(root,'downloads','ClassroomLive-Participant.zip');fs.mkdirSync(path.dirname(output),{recursive:true});
 const jdk=process.env.PACKAGE_JAVA_HOME||process.env.JAVA_HOME;if(!jdk)throw Error('Set PACKAGE_JAVA_HOME for the ZIP build tool. Participants do not need Java.');
 execFileSync(path.join(jdk,'bin','jar.exe'),['--create','--file',output,'--no-manifest','-C',stage,'.'],{stdio:'inherit'});
 const data=fs.readFileSync(output),sha256=crypto.createHash('sha256').update(data).digest('hex');fs.writeFileSync(output+'.sha256',sha256+'  ClassroomLive-Participant.zip\n');console.log(JSON.stringify({output,bytes:data.length,sha256,containsCA:false,containsJava:false}));
}finally{if(path.dirname(stage)!==build||!path.basename(stage).startsWith('participant-tool-'))throw Error('Unexpected staging path');fs.rmSync(stage,{recursive:true,force:true});}
