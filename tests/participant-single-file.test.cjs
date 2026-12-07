const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{execFileSync,spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'),file=path.join(root,'downloads/ClassroomLive-Participant.vbs');
const bytes=fs.readFileSync(file);assert.equal(bytes.readUInt16LE(0),0xfeff);
const script=bytes.toString('utf16le').slice(1),files=new Map();
const pattern=/    payload = ""\r\n((?:    payload = payload & "[A-Za-z0-9+/=]+"\r\n)+)    WriteBytes fs.BuildPath\(scratch, "([A-Za-z0-9.-]+)"\), payload/g;
for(const match of script.matchAll(pattern))files.set(match[2],Buffer.from([...match[1].matchAll(/"([A-Za-z0-9+/=]+)"/g)].map(x=>x[1]).join(''),'base64'));
assert.deepEqual([...files.keys()],['Connect-To-Server.ps1','Install-Certificate.ps1']);
for(const [name,source]of [['Connect-To-Server.ps1','connect-participant.ps1'],['Install-Certificate.ps1','install-client-certificate.ps1']])assert.equal(files.get(name).toString('utf8').replace(/\r\n/g,'\n'),fs.readFileSync(path.join(root,'scripts',source),'utf8').replace(/\r\n/g,'\n'));
const fixture=fs.mkdtempSync(path.join(root,'build/참가자 단일 파일 ')),temporary=path.join(fixture,'임시 폴더');fs.mkdirSync(temporary);
const state=()=>execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',"$s=New-Object Security.Cryptography.X509Certificates.X509Store('Root','CurrentUser');try{$s.Open([Security.Cryptography.X509Certificates.OpenFlags]::ReadOnly);($s.Certificates|ForEach-Object Thumbprint|Sort-Object)-join ','}finally{$s.Close()}"],{encoding:'utf8',windowsHide:true}).trim();
const before=state(),local=path.join(fixture,'참가하기.vbs');fs.copyFileSync(file,local);
const run=target=>spawnSync(path.join(process.env.SystemRoot,'System32/cscript.exe'),['//nologo',target,'/check'],{encoding:'utf8',windowsHide:true,timeout:30000,env:{...process.env,TEMP:temporary,TMP:temporary,JAVA_HOME:'Z:\\no-java'}});
let result=run(local);assert.equal(result.status,0,JSON.stringify(result));assert.deepEqual(fs.readdirSync(temporary),[],'Single-file tool cleans only its own temporary files after success');
// A malformed embedded local script must fail without opening enrollment UI, and still clean up.
const malformed=script.replace(pattern,(all,encoded,name)=>name==='Install-Certificate.ps1'?'    payload = ""\r\n    payload = payload & "'+Buffer.from('\ufeffparam( broken !!!','utf8').toString('base64')+'"\r\n    WriteBytes fs.BuildPath(scratch, "Install-Certificate.ps1"), payload':all);
const bad=path.join(fixture,'손상된 파일.vbs');fs.writeFileSync(bad,'\ufeff'+malformed,'utf16le');result=run(bad);assert.notEqual(result.status,0);assert.deepEqual(fs.readdirSync(temporary),[],'Failed package check cleans temporary files');
assert.equal(state(),before,'Package checks do not change trusted roots');
console.log('PASS single-file participant package: exact embedded local scripts, WSH/PowerShell execution without Java, Unicode paths, failure handling and temporary cleanup; Windows root store unchanged. Package-check mode only; no GUI approval exercised.');
