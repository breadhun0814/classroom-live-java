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
 fs.writeFileSync(path.join(stage,'READ_ME.txt'),'\uFEFFClassroom Live · 참가자 PC용 인증서 등록 도구\r\n\r\n이 ZIP에는 인증서가 없습니다. 서버마다 CA가 다르기 때문입니다.\r\n1. ZIP 전체를 압축 해제합니다.\r\n2. 운영자에게 classroom-ca.crt 공개 인증서와 SHA-256, 접속 주소를 받습니다.\r\n3. Install-Certificate.vbs 실행 → 받은 공개 인증서 선택 → 지문 비교 → 직접 등록 승인.\r\n4. Chrome/Edge의 모든 창을 닫고 다시 열어 서버의 HTTPS 주소로 접속합니다.\r\n\r\n현재 Windows 사용자 계정의 루트 저장소에 해당 CA만 등록합니다. 그 CA가 발급한 인증서를 신뢰하므로 운영자에게 확인한 원본만 사용하세요. Java·서버 앱·바탕화면 바로가기는 설치하지 않습니다. Windows 10/11용입니다.\r\n운영자가 CERTIFICATE_SETUP.zip을 제공했다면 도구와 해당 서버의 CA가 함께 있으므로 이것을 따로 받을 필요가 없습니다.\r\nVBS 실행만 제한되면 .crt 인증서 설치 마법사에서 현재 사용자 → 신뢰할 수 있는 루트 인증 기관을 선택하거나 조직 담당자에게 요청하세요.\r\n제거하려면 Remove-Certificate.vbs에서 같은 CA를 선택하고 확인합니다.\r\n안내: https://breadhun0814.github.io/classroom-live-java/certificate.html\r\n');
 const output=path.join(root,'downloads','ClassroomLive-Participant.zip');fs.mkdirSync(path.dirname(output),{recursive:true});
 const jdk=process.env.PACKAGE_JAVA_HOME||process.env.JAVA_HOME;if(!jdk)throw Error('Set PACKAGE_JAVA_HOME for the ZIP build tool. Participants do not need Java.');
 execFileSync(path.join(jdk,'bin','jar.exe'),['--create','--file',output,'--no-manifest','-C',stage,'.'],{stdio:'inherit'});
 const data=fs.readFileSync(output),sha256=crypto.createHash('sha256').update(data).digest('hex');fs.writeFileSync(output+'.sha256',sha256+'  ClassroomLive-Participant.zip\n');console.log(JSON.stringify({output,bytes:data.length,sha256,containsCA:false,containsJava:false}));
}finally{if(path.dirname(stage)!==build||!path.basename(stage).startsWith('participant-tool-'))throw Error('Unexpected staging path');fs.rmSync(stage,{recursive:true,force:true});}
