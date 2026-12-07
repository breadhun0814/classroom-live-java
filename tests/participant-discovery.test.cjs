// Windows/.NET UDP client against a real Java server plus adversarial local datagrams.
const {spawn,execFileSync}=require('node:child_process'),path=require('node:path'),dgram=require('node:dgram'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),script=path.join(root,'scripts/connect-participant.ps1');
function ps(args){return new Promise((resolve,reject)=>{const child=spawn('powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',script,...args],{windowsHide:true});let output='';child.stdout.on('data',d=>output+=d);child.stderr.on('data',d=>output+=d);const timer=setTimeout(()=>{child.kill();reject(Error('discovery timeout: '+output));},20000);child.on('exit',code=>{clearTimeout(timer);resolve({code,output});});});}
const find=port=>ps(['-DiscoverOnly','-DiscoveryTargets','127.0.0.1','-DiscoveryPort',String(port),'-SearchMilliseconds','600']);
function fixture(){return new Promise((resolve,reject)=>{const child=spawn(process.env.JAVA||'java',['--add-modules','jdk.httpserver','-cp','build/classes;build/test-classes','LanDiscoveryTests','fixture'],{cwd:root,windowsHide:true});let output='';const timer=setTimeout(()=>{child.kill();reject(Error('fixture timeout'));},20000);child.stdout.on('data',d=>{output+=d;if(output.includes('\n')){clearTimeout(timer);try{resolve({...JSON.parse(output.split('\n')[0]),child});}catch(e){child.kill();reject(e);}}});child.stderr.pipe(process.stderr);child.on('exit',code=>{clearTimeout(timer);reject(Error('fixture exit '+code));});});}
function roots(){return execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',"$s=New-Object Security.Cryptography.X509Certificates.X509Store('Root','CurrentUser');try{$s.Open([Security.Cryptography.X509Certificates.OpenFlags]::ReadOnly);($s.Certificates|ForEach-Object Thumbprint|Sort-Object)-join ','}finally{$s.Close()}"],{encoding:'utf8',windowsHide:true}).trim();}
(async()=>{
 const before=roots(),real=await fixture();let mock,other;
 try {
  let result=await find(real.udp_port);assert.equal(result.code,0,result.output);let info=JSON.parse(result.output.trim());
  assert.deepEqual(info.servers,[`https://127.0.0.1:${real.https_port}/`]);assert.equal(info.authenticated,false);assert.equal(info.trust_store_changed,false);
  result=await ps(['-CheckOnly','-AllowFirstUse','-ServerAddress',info.servers[0]]);assert.equal(result.code,0,result.output);assert.equal(JSON.parse(result.output.trim()).independent_pin_verified,false,'Discovery never manufactures independent identity verification');
  result=await ps(['-DiscoverOnly','-DiscoveryPort',String(real.udp_port),'-SearchMilliseconds','900']);assert.equal(result.code,0,result.output);
  const observed=JSON.parse(result.output.trim()),localFound=observed.servers.some(url=>new URL(url).port===String(real.https_port));
  require('node:fs').writeFileSync(path.join(root,'build/discovery-default-observation.json'),JSON.stringify({same_pc_broadcast_found:localFound,servers:observed.servers,physical_other_pc_tested:false},null,2));
  console.log('Default adapter broadcast observation: own same-PC responder '+(localFound?'found':'not found; network restrictions/manual fallback remain relevant')+'. Other physical PCs not tested.');
  mock=dgram.createSocket('udp4');other=dgram.createSocket('udp4');await new Promise(ok=>mock.bind(0,'127.0.0.1',ok));await new Promise(ok=>other.bind(0,'127.0.0.1',ok));let mode='mixed';
  mock.on('message',(message,peer)=>{const nonce=message.toString('ascii').split(' ')[1],send=text=>mock.send(Buffer.from(text),peer.port,peer.address);if(mode==='silent')return;
   send(`CLASSROOMLIVE_SERVER_V1 ${nonce} 8451`);send(`CLASSROOMLIVE_SERVER_V1 ${nonce} 8451`);send(`CLASSROOMLIVE_SERVER_V1 ${nonce} 8452`);
   send(`CLASSROOMLIVE_SERVER_V1 ${'f'.repeat(32)} 8453`);send(`WRONG ${nonce} 8454`);send(`CLASSROOMLIVE_SERVER_V1 ${nonce} 0`);send(`CLASSROOMLIVE_SERVER_V1 ${nonce} 65536`);send(`CLASSROOMLIVE_SERVER_V1 ${nonce} 8455/path`);send(`CLASSROOMLIVE_SERVER_V1 ${nonce} 8456\n`);send(`CLASSROOMLIVE_SERVER_V1 ${nonce} `+'x'.repeat(400));
   other.send(Buffer.from(`CLASSROOMLIVE_SERVER_V1 ${nonce} 8457`),peer.port,peer.address);
  });
  result=await find(mock.address().port);assert.equal(result.code,0,result.output);info=JSON.parse(result.output.trim());assert.deepEqual(info.servers,['https://127.0.0.1:8451/','https://127.0.0.1:8452/'],'Multiple servers remain selectable; malformed, wrong nonce/source-port and duplicate replies ignored');
  mode='silent';result=await find(mock.address().port);assert.equal(result.code,0,result.output);assert.deepEqual(JSON.parse(result.output.trim()).servers,[],'No server is a valid empty search, preserving manual address entry');
  result=await ps(['-DiscoverOnly','-DiscoveryTargets','8.8.8.8']);assert.notEqual(result.code,0,'Public targets forbidden');
  assert.equal(roots(),before,'Search and validation do not modify trusted roots');
  console.log('PASS participant UDP search: real Java responder and HTTPS validation, multiple candidates, deduplication, nonce/port/size validation, empty-search fallback and private targets; root store unchanged. Loopback and same-PC adapter broadcast; not multi-PC broadcast or GUI approval.');
 }finally{real.child.kill();mock?.close();other?.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
