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
 // A single public file removes manual ZIP extraction. Both local scripts are embedded;
 // certificates are fetched separately from the selected server only after the user enters its address.
 let payload='';
 for(const name of ['Connect-To-Server.ps1','Install-Certificate.ps1']) {
  const encoded=fs.readFileSync(path.join(stage,name)).toString('base64');payload+='    payload = ""\r\n';
  for(let offset=0;offset<encoded.length;offset+=120)payload+='    payload = payload & "'+encoded.slice(offset,offset+120)+'"\r\n';
  payload+='    WriteBytes fs.BuildPath(scratch, "'+name+'"), payload\r\n';
 }
 const single=path.join(root,'downloads','ClassroomLive-Participant.vbs');fs.mkdirSync(path.dirname(single),{recursive:true});
 fs.writeFileSync(single,'\uFEFF'+fs.readFileSync(path.join(__dirname,'participant-single-file.vbs'),'utf8').replace('__PAYLOAD__',payload).replace(/\r?\n/g,'\r\n'),'utf16le');
 const singleHash=crypto.createHash('sha256').update(fs.readFileSync(single)).digest('hex');fs.writeFileSync(single+'.sha256',singleHash+'  ClassroomLive-Participant.vbs\n');
 fs.writeFileSync(path.join(stage,'READ_ME.txt'),'\uFEFFClassroom Live 참가자 접속 도구\r\n\r\n1. ZIP 전체 압축 해제 후 Connect-To-Server.vbs를 실행합니다. 단일 ClassroomLive-Participant.vbs도 사용할 수 있습니다.\r\n2. 도구가 같은 내부망의 서버를 자동으로 찾습니다. 한 대면 주소를 채우고, 여러 대면 목록에서 선택합니다. 찾지 못하면 주소를 직접 입력합니다. 포트 없는 IP는 8443 포트를 사용합니다.\r\n3. 도구가 서버 인증서를 자동으로 가져옵니다. 처음 신뢰할 서버인지 확인하고 등록을 직접 승인하면 사이트가 열립니다.\r\n\r\n서버 PC에서 인증서 파일을 따로 받아 옮길 필요가 없습니다. 자동 검색에는 최신 서버 앱과 서버의 UDP 38443 허용이 필요합니다. 기존 서버는 data를 유지해 업데이트한 뒤 참가자 접속 허용에서 Windows 관리자 승인을 진행하세요. 서버 PC는 켜져 있고 같은 내부망에서 통신할 수 있어야 합니다.\r\n주소만 사용하는 첫 연결은 운영자의 신원을 별도 지문으로 검증하지 않습니다. 주소를 확인한 뒤 이 CA의 신뢰 등록을 직접 승인합니다. 더 확실히 확인하려면 선택 항목에 운영자의 지문을 입력하거나 접속정보 복사 내용을 넣을 수 있습니다.\r\n카메라와 마이크 권한은 브라우저에서 별도로 허용합니다. 경고가 남으면 브라우저 모든 창을 닫고 다시 엽니다.\r\n\r\n파일로 인증서를 받은 경우에는 Install-Certificate.vbs를 사용합니다. 운영자가 준 인증서 포함 ZIP이 있다면 그 ZIP의 도구를 써도 됩니다.\r\nWindows 10/11용입니다. Java나 서버 앱은 필요 없습니다. 조직 정책으로 등록이 제한되면 담당자에게 요청하세요.\r\n안내: https://breadhun0814.github.io/classroom-live-java/certificate.html\r\n');
 const output=path.join(root,'downloads','ClassroomLive-Participant.zip');fs.mkdirSync(path.dirname(output),{recursive:true});
 const jdk=process.env.PACKAGE_JAVA_HOME||process.env.JAVA_HOME;if(!jdk)throw Error('Set PACKAGE_JAVA_HOME for the ZIP build tool. Participants do not need Java.');
 execFileSync(path.join(jdk,'bin','jar.exe'),['--create','--file',output,'--no-manifest','-C',stage,'.'],{stdio:'inherit'});
 const data=fs.readFileSync(output),sha256=crypto.createHash('sha256').update(data).digest('hex');fs.writeFileSync(output+'.sha256',sha256+'  ClassroomLive-Participant.zip\n');console.log(JSON.stringify({output,bytes:data.length,sha256,containsCA:false,containsJava:false}));
}finally{if(path.dirname(stage)!==build||!path.basename(stage).startsWith('participant-tool-'))throw Error('Unexpected staging path');fs.rmSync(stage,{recursive:true,force:true});}
