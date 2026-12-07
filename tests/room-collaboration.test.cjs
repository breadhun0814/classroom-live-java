const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),https=require('node:https'),{spawn,execFileSync}=require('node:child_process'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),java=process.env.JAVA||'java';let origin,ca;
function request(actor,url,body,headers={},method='POST') {return new Promise((resolve,reject)=>{
 const bytes=Buffer.isBuffer(body)?body:body===undefined?undefined:Buffer.from(JSON.stringify(body));
 const req=https.request(new URL(url,origin),{method,ca,headers:{...(actor?.cookie?{Cookie:actor.cookie}:{}),...(method==='POST'?{'Origin':origin,'X-Classroom-Request':'1','Content-Type':'application/json'}:{}),...(bytes?{'Content-Length':bytes.length}:{}),...headers}},res=>{
  const chunks=[];res.on('data',x=>chunks.push(x));res.on('end',()=>{const data=Buffer.concat(chunks);let json;try{json=JSON.parse(data);}catch{}if(res.headers['set-cookie']&&actor)actor.cookie=res.headers['set-cookie'][0].split(';')[0];resolve({status:res.statusCode,body:data,json,headers:res.headers});});
 });req.setTimeout(10000,()=>req.destroy(Error('API timeout')));req.on('error',reject);req.end(bytes);
});}
const rpc=(actor,name,args={})=>request(actor,'/api/rpc',{name,args});
const args=actor=>({p_room:actor.room,p_client:actor.client});
const state=async actor=>{const r=await rpc(actor,'live_room_state',args(actor));assert.equal(r.status,200,JSON.stringify(r.json));return r.json.data;};
async function user(login,password,signup=false){const actor={client:crypto.randomUUID()};const r=await request(actor,signup?'/api/signup':'/api/login',{login,password,nickname:login});assert.equal(r.status,200,JSON.stringify(r.json));return actor;}
async function create(actor,title){const r=await rpc(actor,'live_create_room',{p_title:title,p_password:'RoomPassword123',p_client:actor.client,p_name:title});assert.equal(r.status,200);actor.room=r.json.data.room_id;return r.json.data;}
const upload=(actor,bytes,name='한글 자료.txt',extra={})=>request(actor,'/api/files/upload?'+new URLSearchParams({room:actor.room,client:actor.client}),bytes,{'Content-Type':'application/octet-stream','X-File-Name':encodeURIComponent(name),...extra});
const download=(actor,id,room=actor.room)=>request(actor,'/api/files/download?'+new URLSearchParams({room,client:actor.client,file:id}),undefined,{},'GET');
(async()=>{
 const child=spawn(java,['--add-modules','jdk.httpserver','-cp','build/classes;build/test-classes','ServerTests','fixture'],{cwd:root,windowsHide:true});child.stderr.pipe(process.stderr);
 const info=await new Promise((resolve,reject)=>{let text='';child.stdout.on('data',x=>{text+=x;if(text.includes('\n'))resolve(JSON.parse(text.split('\n')[0]));});child.on('exit',x=>reject(Error('fixture exit '+x)));});
 origin='https://127.0.0.1:'+info.port;ca=fs.readFileSync(info.ca);const dir=path.dirname(path.dirname(info.ca));
 try{
  const owner=await user('teacher','TeacherPassword-123'),member=await user('roommember','StudentPassword123',true),outsider=await user('othermember','StudentPassword123',true);
  const room=await create(owner,'자료 협업');await create(outsider,'별도 방');
  let response=await rpc(member,'live_join_room',{p_code:room.code,p_password:'RoomPassword123',p_client:member.client,p_name:'참가자'});assert.equal(response.status,200);member.room=owner.room;
  const bytes=Buffer.from('Synthetic attachment\n한글 PDF 예시 아님\0\xff','utf8');
  response=await upload(owner,bytes);assert.equal(response.status,200,JSON.stringify(response.json));const file=response.json.file;
  assert.equal(file.name,'한글 자료.txt');assert.equal(file.size,bytes.length);
  assert.equal((await state(owner)).files[0].can_delete,true);assert.equal((await state(member)).files[0].can_delete,false);
  response=await download(member,file.id);assert.equal(response.status,200);assert.deepEqual(response.body,bytes);assert.equal(response.headers['content-type'],'application/octet-stream');assert(response.headers['content-disposition'].includes('attachment;'));assert.equal(response.headers['x-content-type-options'],'nosniff');
  assert.equal((await download(outsider,file.id,owner.room)).status,400);assert.equal((await download({client:owner.client,room:owner.room},file.id)).status,400);
  assert.equal((await download({...member,client:crypto.randomUUID()},file.id)).status,400);
  assert.equal((await rpc(member,'live_delete_file',{...args(member),p_file:file.id})).status,400);
  assert.equal((await upload(owner,Buffer.from('x'),'../escape.html')).status,400);
  assert.equal((await upload(owner,Buffer.from('x'),'name.txt',{'X-Classroom-Request':'missing'})).status,403);
  assert.equal((await upload(owner,Buffer.alloc(0),'oversize.bin',{'Content-Length':20*1024*1024+1})).status,413);
  assert.equal((await download(member,'../../tls/ca.p12')).status,400);
  // Abruptly interrupted HTTP uploads must release both worker slots and their partial files.
  for(let i=0;i<2;i++)await new Promise(resolve=>{const req=https.request(new URL('/api/files/upload?'+new URLSearchParams({room:owner.room,client:owner.client}),origin),{method:'POST',ca,headers:{Cookie:owner.cookie,Origin:origin,'X-Classroom-Request':'1','Content-Type':'application/octet-stream','X-File-Name':'interrupted.bin','Content-Length':'1024'}},()=>{});req.on('error',()=>{});req.write(Buffer.from('partial'));setTimeout(()=>{req.destroy();resolve();},50);});
  await new Promise(ok=>setTimeout(ok,250));assert(!fs.readdirSync(path.join(dir,'files')).some(x=>x.endsWith('.part')),'Interrupted uploads cleaned');
  const resumed=await upload(owner,Buffer.alloc(0),'empty.txt');assert.equal(resumed.status,200,'Upload slots released');assert.equal((await rpc(owner,'live_delete_file',{...args(owner),p_file:resumed.json.file.id})).status,200);
  const recoverable=path.join(dir,'files',crypto.randomUUID()+'.bin');fs.writeFileSync(recoverable,'unindexed recoverable fixture');
  const check=execFileSync(java,['--add-modules','jdk.httpserver','-cp','build/classes;build/test-classes','RoomDataChecks',dir],{cwd:root,encoding:'utf8',windowsHide:true});assert(check.includes('PASS'));
  const send=async(actor,text)=>{const r=await rpc(actor,'live_send_message',{...args(actor),p_body:text,p_is_code:false});assert.equal(r.status,200,JSON.stringify(r.json));};
  await send(owner,'owner retained');await send(member,'member mistake');let roomState=await state(owner);const own=roomState.messages[0],mistake=roomState.messages[1];
  assert.equal((await rpc(member,'live_delete_message',{...args(member),p_message:own.id})).status,400);
  assert.equal((await rpc(outsider,'live_delete_message',{...args(outsider),p_message:mistake.id})).status,400);
  assert.equal((await rpc(member,'live_clear_messages',args(member))).status,400);
  await rpc(owner,'live_pin_message',{...args(owner),p_message:mistake.id});
  assert.equal((await rpc(member,'live_delete_message',{...args(member),p_message:mistake.id})).status,200);
  response=await rpc(owner,'live_room_state',{...args(owner),p_after_message:mistake.id,p_chat_revision:0});assert.equal(response.json.data.reset_messages,true);assert.equal(response.json.data.room.pinned_message,null);assert(!response.json.data.messages.some(x=>x.id===mistake.id));
  response=await rpc(owner,'live_search_messages',{...args(owner),p_query:'member mistake'});assert.equal(response.json.data.messages.length,0);
  response=await rpc(owner,'live_chat_history',{...args(owner),p_before:Number.MAX_SAFE_INTEGER});assert(!response.json.data.some(x=>x.id===mistake.id));
  assert(!fs.readFileSync(path.join(dir,'classroom-data.json'),'utf8').includes('member mistake'),'Deleted message body removed from current persisted database');
  await send(member,'moderated message');roomState=await state(owner);const moderated=roomState.messages.find(x=>x.body==='moderated message');assert.equal((await rpc(owner,'live_delete_message',{...args(owner),p_message:moderated.id})).status,200);
  assert.equal((await rpc(owner,'live_clear_messages',args(owner))).status,200);roomState=await state(member);assert.equal(roomState.messages.length,0);assert.equal(roomState.files.length,1);
  response=await upload(member,Buffer.from('Own file'),'member.txt');const ownFile=response.json.file;assert.equal(response.status,200);
  assert.equal((await rpc(member,'live_delete_file',{...args(member),p_file:ownFile.id})).status,200);assert(!fs.existsSync(path.join(dir,'files',ownFile.id+'.bin')));
  const limited=await user('ratemember','StudentPassword123',true);limited.room=owner.room;assert.equal((await rpc(limited,'live_join_room',{p_code:room.code,p_password:'RoomPassword123',p_client:limited.client,p_name:'Rate fixture'})).status,200);
  for(let i=0;i<30;i++){await send(limited,'rate '+i);const recent=(await state(limited)).messages.at(-1);assert.equal((await rpc(limited,'live_delete_message',{...args(limited),p_message:recent.id})).status,200);}
  assert.equal((await rpc(limited,'live_send_message',{...args(limited),p_body:'over limit'})).status,400,'Deleting own messages does not bypass send limit');
  assert.equal((await rpc(owner,'live_close_room',{p_room:owner.room})).status,200);assert(!fs.existsSync(path.join(dir,'files',file.id+'.bin')),'Deleting room removes its stored binaries');assert.equal((await download(member,file.id)).status,400);assert(fs.existsSync(recoverable),'Unindexed existing data is not deleted during unrelated cleanup');
  console.log('PASS real HTTPS room file upload/download, Unicode/binary fidelity, size/name/CSRF limits, membership and ownership, persistence+binary backup, file/room cleanup; message deletion roles, persisted removal, pin/search/history/revision synchronization and clear-chat preserving files. Synthetic isolated data only.');
 }finally{child.kill();}
})().catch(error=>{console.error(error);process.exitCode=1;});
