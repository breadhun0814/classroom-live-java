/* Classroom Live LAN: same-origin local SQLite server + WebRTC. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const cfg = window.CLASSROOM_CONFIG || {};
  const tr = text => window.CL_I18N?.t(text) || String(text ?? '');
  const setUiElement = (element,text) => { if(window.CL_I18N)window.CL_I18N.set(element,text);else element.textContent=String(text); };
  const ui = (id,text) => setUiElement($(id),text);
  const ask = text => window.confirm(tr(text));
  const state = { db: null, user: null, room: null, client: sessionStorage.getItem('live-client') || crypto.randomUUID(), generation: 0, epoch: null, publisher: null, stream: null, peers: new Map(), pending: new Map(), message: 0, signal: 0, timer: null, polling: false, signup: false, watchAt: 0, ice: [], iceUntil: 0, pollFailures: 0, shareBusy: false, handRaised: false, signupAllowed: true };
  sessionStorage.setItem('live-client', state.client);
  const notice = (text, error = false) => { if (/Could not find|schema cache/.test(text) && /live_/.test(text)) text='로컬 서버를 최신 버전으로 실행해 주세요.'; ui('notice',text); $('notice').classList.toggle('error', error); $('notice').hidden = !text; };
  function screen(name) { document.body.classList.toggle('in-room',name==='room'); ['setup','auth','lobby','room','admin','profile'].forEach(id => { $(id).hidden = id !== name; }); }
  async function rpc(name, args = {}) {
    const { data, error } = await state.db.rpc(name, args);
    if (error) throw new Error(error.message || '서버 요청을 완료하지 못했습니다.');
    if (data?.error) throw new Error(data.error);
    return data;
  }
  function args() { return { p_room: state.room.id, p_client: state.client }; }
  const displayName = () => String(state.nickname || state.user?.user_metadata?.display_name || state.user?.email?.split('@')[0] || '참여자').slice(0,24);
  function bind(id, event, fn) {
    $(id).addEventListener(event, async e => {
      e.preventDefault(); const button = e.submitter || (e.currentTarget.tagName === 'BUTTON' ? e.currentTarget : null);
      if (button) button.disabled = true;
      try { await fn(e); } catch (error) { notice(error.message || '요청에 실패했습니다.', true); }
      finally { if (button) button.disabled = button.id==='file-send' ? !$('file-input').files.length||Boolean(fileController) : false; }
    });
  }
  function inviteCode() {
    const value = new URL(location.href).searchParams.get('room') || '';
    return /^[0-9a-f]{12}$/i.test(value) ? value.toUpperCase() : '';
  }
  function clearJoinError() {
    $('join-error').hidden = true;
    $('join-password').removeAttribute('aria-invalid');
  }
  function prepareInvite() {
    const code = inviteCode();
    $('auth-invite').hidden = !code;
    $('join-invite').hidden = !code;
    if (!code) return;
    $('join-method').value = 'code';
    updateJoinMethod();
    $('room-code').value = code;
    $('join-invite').hidden = false;
    $('join-password').focus();
  }
  function consumeInvite() {
    const url = new URL(location.href);
    if (!url.searchParams.has('room')) return;
    url.searchParams.delete('room');
    history.replaceState(history.state, '', url.href);
    $('join-invite').hidden = true;
    $('auth-invite').hidden = true;
  }
  let directoryOffset = 0;
  let directoryRequest = 0;
  let directoryTimer;
  function updateJoinMethod(clear = true) {
    const byName = $('join-method').value === 'name'; const input = $('room-code');
    ui('join-target-label',byName ? '방 이름' : '초대 코드');
    input.maxLength = byName ? 60 : 12; input.placeholder = tr(byName ? '만들어진 방 이름을 입력하세요' : '12자리 초대 코드');
    if (byName) input.removeAttribute('pattern'); else input.pattern = '[A-Fa-f0-9]{12}';
    if (clear) { input.value = ''; $('join-password').value = ''; clearJoinError(); $('join-invite').hidden = true; }
  }
  function recentRoomKey() {
    return state.user ? 'classroom-recent:' + state.user.id : null;
  }
  function readRecentRooms() {
    try {
      const key = recentRoomKey();
      const value = key ? JSON.parse(localStorage.getItem(key) || '[]') : [];
      return Array.isArray(value) ? value.filter(room => room && /^[A-F0-9]{12}$/.test(room.code)
        && typeof room.title === 'string').slice(0, 4) : [];
    } catch { return []; }
  }
  function rememberRoom(room) {
    const key = recentRoomKey();
    if (!key || !/^[A-F0-9]{12}$/.test(room.code) || typeof room.title !== 'string') return;
    const recent = readRecentRooms();
    if (recent[0]?.code === room.code && recent[0].title === room.title) return;
    try {
      localStorage.setItem(key, JSON.stringify([{ code:room.code, title:room.title },
        ...recent.filter(item => item.code !== room.code)].slice(0, 4)));
    } catch {}
  }
  function selectRoomCode(room) {
    $('join-method').value = 'code';
    updateJoinMethod();
    $('room-code').value = room.code;
    $('join-password').focus();
    notice(`「${room.title}」 방을 선택했습니다. 방 비밀번호를 입력해 주세요.`);
  }
  function renderRecentRooms() {
    const list = $('recent-room-list');
    list.replaceChildren();
    const recent = readRecentRooms();
    $('recent-rooms').hidden = !recent.length;
    for (const room of recent) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = room.title;
      button.addEventListener('click', () => selectRoomCode(room));
      list.append(button);
    }
  }
  async function loadRooms(offset = 0) {
    if (!state.db || !state.user || state.room) return;
    renderRecentRooms();
    const request = ++directoryRequest; const userId = state.user.id;
    try {
      const search = $('room-search').value.trim();
      const owned = $('rooms-own').checked;
      const data = await rpc('live_list_rooms', { p_offset: offset, p_query: search, p_owned: owned });
      if (request !== directoryRequest || state.user?.id !== userId || state.room) return;
      directoryOffset = data.offset; const list = $('room-list'); list.replaceChildren();
      if (!data.rooms.length) { const empty = document.createElement('p'); empty.className = 'muted'; setUiElement(empty,search || owned ? '조건에 맞는 방이 없습니다. 검색어나 필터를 바꿔 보세요.' : '아직 만들어진 방이 없습니다. 첫 방을 만들어 보세요.'); list.append(empty); }
      for (const room of data.rooms) {
        const row = document.createElement('div'); row.className = 'room-row';
        const info = document.createElement('div'); const title = document.createElement('strong'); title.textContent = room.title;
        const detail = document.createElement('span'); detail.className = 'muted'; setUiElement(detail,`비밀번호 필요 · ${room.member_count}/12명${room.is_owner ? ' · 내가 만든 방' : ''}`);
        info.append(title,detail);
        if (room.join_locked) { const lock=document.createElement('span');setUiElement(lock,'새 입장 잠김');info.append(lock); }
        const button = document.createElement('button'); setUiElement(button,'이 방 선택');
        button.addEventListener('click', () => {
          // A specific code also disambiguates legacy rooms with duplicate names.
          selectRoomCode(room);
        });
        row.append(info,button); list.append(row);
      }
      ui('rooms-page',`전체 ${data.total}개 · ${Math.floor(data.offset/50)+1}페이지`);
      $('rooms-prev').disabled = data.offset === 0; $('rooms-next').disabled = !data.has_more;
    } catch (error) {
      if (request !== directoryRequest || state.user?.id !== userId || state.room) return;
      $('room-list').textContent = /live_list_rooms|schema cache|Could not find/i.test(error.message)
        ? '방 목록을 불러오지 못했습니다. 로컬 서버 상태를 확인하세요.' : '방 목록을 불러오지 못했습니다. 목록 새로고침을 눌러 주세요.';
    }
  }
  async function updateAccount(user, preserveView=false) {
    const previousUserId=state.user?.id;
    const sameUser=!!user&&state.user?.id===user.id;
    if (user) {
      const access = await rpc('live_account_status');
      if (state.adminLogin && !access.is_admin) { await state.db.auth.signOut(); throw new Error('관리자 계정이 아닙니다. 일반 로그인으로 이용하세요.'); }
      state.isAdmin = !!access.is_admin; state.nickname = access.nickname;
    } else { state.isAdmin = false; state.nickname = ''; }
    state.user = user; $('account').textContent = user ? displayName() : ''; $('logout').hidden = !user;
    $('admin-button').hidden = !state.isAdmin; $('profile-button').hidden = !user;
    if (!user) {
      state.iceUntil=0;state.ice=[];
      clearTimeout(directoryTimer);
      $('room-search').value = ''; $('rooms-own').checked = false;
      directoryRequest++;adminRequest++;adminRoomsRequest++;adminMembersRequest++;
      auditRequest++; $('admin-audit').open=false; $('audit-page').textContent='';
      for(const id of ['room-list','admin-users','admin-rooms','admin-room-members','audit-entries'])$(id).replaceChildren();
      try{for(const key of Object.keys(sessionStorage))if(previousUserId&&key.startsWith(`classroom-draft:${previousUserId}:`))sessionStorage.removeItem(key);}catch{}
      cleanup(); screen('auth'); $('auth-invite').hidden = !inviteCode(); return;
    }
    if(preserveView&&sameUser)return;
    if (state.adminLogin && state.isAdmin) { screen('admin'); await loadAdmin(); return; }
    if (!state.room && $('admin').hidden && $('profile').hidden) {
      screen('lobby'); prepareInvite();
      loadRooms();
    }
  }
  function closePeer(id) { const p = state.peers.get(id); if (p) { p.pc.onconnectionstatechange = null; p.pc.close(); } state.peers.delete(id); state.pending.delete(id); }
  const cachedMessages = new Map();
  let chatReply;
  let chatUnread = 0; let tabUnread = 0;
  const draftKey = () => state.user && state.room ? `classroom-draft:${state.user.id}:${state.room.id}` : null;
  function saveDraft() {
    const key=draftKey(); if (!key) return;
    try { if ($('chat-text').value) sessionStorage.setItem(key,JSON.stringify({text:$('chat-text').value,code:$('as-code').checked})); else sessionStorage.removeItem(key); ui('draft-status',$('chat-text').value?'초안 저장됨':''); } catch { ui('draft-status','초안을 저장하지 못했습니다.'); }
    ui('chat-count',`${$('chat-text').value.length} / 8000`);
  }
  function restoreDraft() {
    try { const draft=JSON.parse(sessionStorage.getItem(draftKey())||'null'); if (draft) { $('chat-text').value=String(draft.text||'').slice(0,8000); $('as-code').checked=!!draft.code; ui('draft-status','초안을 복원했습니다.'); } } catch {}
    ui('chat-count',`${$('chat-text').value.length} / 8000`);
  }
  function updateTabTitle() { document.title=`${tabUnread?'('+tabUnread+') ':''}${state.room?.title?state.room.title+' · ':''}Classroom Live`; }
  function updateUnread() { $('new-messages').hidden=!chatUnread; ui('new-messages',`새 메시지 ${chatUnread}개 · 아래로`); updateTabTitle(); }
  function stopTracks() { if (state.stream) for (const track of state.stream.getTracks()) { track.onended = null; track.stop(); } state.stream = null;state.appliedShareSettings=null; }
  function closeScreenPip() {
    if (document.pictureInPictureElement === $('screen')) {
      return document.exitPictureInPicture().catch(() => {});
    }
  }
  function refreshScreenPip() {
    const video = $('screen');
    const open = document.pictureInPictureElement === video;
    const button = $('screen-pip');
    button.hidden = !open && !(document.pictureInPictureEnabled && video.requestPictureInPicture &&
      state.publisher && state.publisher !== state.client && video.srcObject && video.videoWidth > 0);
    button.disabled = button.hidden;
    button.setAttribute('aria-pressed', String(open));
    const label = open ? '작은 창 닫기' : '화면을 작은 창으로 보기';
    if (button.dataset.uiText !== label) ui('screen-pip', label);
  }
  function clearVideo() { void closeScreenPip(); $('screen').srcObject = null; refreshScreenPip(); $('screen').style.width=''; $('screen').style.height=''; $('video-card').scrollTop=0; $('video-card').scrollLeft=0; $('screen').onloadeddata=null; $('screen').onplaying=null; showCaptureStats(); $('empty-screen').hidden = false; ui('video-status','공유 대기 중'); ui('quality-stats','실제 전송 품질은 화면 연결 후 표시됩니다.'); ui('fullscreen-stats',''); }
  const call = { id: null, stream: null, local: null, peers: new Map(), changing: new Map(), mutedPeers: new Set(), quality: 'balanced' };
  const callQualityProfiles = Object.freeze({
    low: {width:640,height:360,fps:15,bitrate:600000},
    balanced: {width:1280,height:720,fps:30,bitrate:1500000},
    high: {width:1920,height:1080,fps:30,bitrate:3500000}
  });
  const callQualitySelect=$('call-quality');
  try { const saved=localStorage.getItem('classroom-call-quality');if(Object.hasOwn(callQualityProfiles,saved))call.quality=saved; } catch {}
  callQualitySelect.value=call.quality;
  const callProfile=()=>callQualityProfiles[call.quality]||callQualityProfiles.balanced;
  const cameraConstraints=profile=>({width:{ideal:profile.width},height:{ideal:profile.height},frameRate:{ideal:profile.fps,max:profile.fps}});
  function updateCallQualityStatus(){
    if(!call.stream){$('call-quality-status').textContent='';return;}
    const p=callProfile(),s=callTrack('video')?.getSettings?.();
    let text=tr('카메라 목표')+` ${p.height}p · ${p.fps}fps`;
    if(s?.width&&s?.height)text+=' · '+tr('실제 캡처')+` ${s.width}×${s.height}${s.frameRate?' · '+Math.round(s.frameRate)+'fps':''}`;
    if(call.peers.size)text+=' · '+tr('카메라 송신 상한 합계')+` ${(call.peers.size*p.bitrate/1000000).toFixed(1)} Mbps`;
    if([...call.peers.values()].some(peer=>peer.cameraQualityApplied===false))text+=' · '+tr('일부 통화 화질 설정을 적용하지 못했습니다.');
    if(call.peers.size>=5)text+=' · '+tr('참여자가 많습니다. PC 부하와 유선 연결을 확인하세요.');
    ui('call-quality-status',text);
  }
  function configureCallPeer(peer){
    peer.qualityQueue=(peer.qualityQueue||Promise.resolve()).catch(()=>{}).then(async()=>{
      if(call.peers.get(peer.id)!==peer||peer.pc.signalingState!=='stable'||!peer.pc.remoteDescription)return;
      for(const kind of ['audio','video']){
        const sender=peer.senders?.[kind];if(!sender?.track||!sender.getParameters||!sender.setParameters)continue;
        const makeParameters=withPreference=>{
          const p=sender.getParameters();if(!p.encodings?.length)throw new Error('No negotiated encodings');
          for(const encoding of p.encodings){encoding.maxBitrate=kind==='video'?callProfile().bitrate:64000;if(kind==='video'){encoding.maxFramerate=callProfile().fps;encoding.scaleResolutionDownBy=1;}}
          if(kind==='video'){if(withPreference)p.degradationPreference='maintain-resolution';else delete p.degradationPreference;}return p;
        };
        try{await sender.setParameters(makeParameters(true));if(kind==='video')peer.cameraQualityApplied=true;}
        catch{try{await sender.setParameters(makeParameters(false));if(kind==='video')peer.cameraQualityApplied=true;}catch{if(kind==='video')peer.cameraQualityApplied=false;}}
      }
      if(call.peers.get(peer.id)===peer)updateCallQualityStatus();
    });
    return peer.qualityQueue;
  }
  async function changeCallQuality(){
    const requested=callQualitySelect.value,stream=call.stream;
    if(!Object.hasOwn(callQualityProfiles,requested)||call.changing.has('video')){callQualitySelect.value=call.quality;return;}
    const operation=Symbol('quality');call.changing.set('video',operation);callQualitySelect.disabled=true;$('call-confirm').disabled=true;updateCallControls();
    try{
      const track=callTrack('video');if(track?.applyConstraints)await track.applyConstraints(cameraConstraints(callQualityProfiles[requested]));
      if(call.stream!==stream)return;
      call.quality=requested;try{localStorage.setItem('classroom-call-quality',requested);}catch{}
      await Promise.all([...call.peers.values()].map(configureCallPeer));updateCallQualityStatus();
    }catch{callQualitySelect.value=call.quality;reportCallDevice('통화 화질을 바꾸지 못했습니다. 기존 카메라와 화면 공유는 유지됩니다.');}
    finally{if(call.changing.get('video')===operation)call.changing.delete('video');callQualitySelect.disabled=call.changing.has('video');$('call-confirm').disabled=call.changing.size>0;updateCallControls();}
  }
  const callTiles=new Map();
  function callTile(name, muted, id) {
    const tile = document.createElement('figure');
    const video = document.createElement('video');
    const label = document.createElement('figcaption');
    video.autoplay = true;
    video.playsInline = true;
    video.muted = muted;
    label.textContent = name;
    const zoom=document.createElement('button');zoom.type='button';setUiElement(zoom,'크게 보기');zoom.disabled=true;zoom.setAttribute('aria-controls','call-focus');zoom.setAttribute('aria-pressed','false');
    zoom.addEventListener('click',()=>{focusedCallId=id;refreshFocusedCall();$('media-stage').scrollIntoView({block:'nearest'});});
    tile.dataset.callId=id;tile.append(video,label,zoom);callTiles.set(id,{tile,video,label,zoom});
    $('call-videos').append(tile);
    return { tile, video, label, zoom };
  }
  function closeCallPeer(id) {
    const peer = call.peers.get(id);
    call.peers.delete(id);
    peer.pc.ontrack = null;
    peer.pc.onicecandidate = null;
    peer.pc.onconnectionstatechange = null;
    peer.pc.close();
    peer.video.srcObject = null;
    peer.tile.remove();callTiles.delete(id);if(focusedCallId===id)clearFocusedCall();
  }
  function updateCallStatus() {
    const peers = [...call.peers.values()];
    const connected = peers.filter(peer => peer.pc.connectionState === 'connected').length;
    const failed = peers.some(peer => peer.failed || ['failed', 'disconnected'].includes(peer.pc.connectionState)
      || (peer.pc.connectionState !== 'connected' && Date.now() - peer.started > 25000));
    $('call-reconnect').hidden = !failed;
    const status = failed ? '통화 연결이 불안정합니다. 다시 연결해 보세요.'
      : !peers.length ? '다른 참여자를 기다리는 중' : tr('통화 연결') + ' ' + connected + ' / ' + peers.length;
    if ($('call-status').dataset.uiText !== status) {
      ui('call-status', status);
      if ($('connection-help').open) renderConnectionHelp();
    }
  }
  function endCall() {
    clearFocusedCall();callTiles.clear();
    stopMicCheck();
    stopSpeakerTest();
    call.id = null;
    call.stream?.getTracks().forEach(track => track.stop());
    call.stream = null;
    call.changing.clear();
    call.mutedPeers.clear();
    call.local = null;
    $('call-setup').close();
    $('call-preview').srcObject = null;
    $('call-confirm').disabled = false;
    for (const id of call.peers.keys()) closeCallPeer(id);
    $('call-videos').replaceChildren();
    for (const id of ['call-mic','call-camera','call-leave','call-play','call-settings','call-reconnect']) $(id).hidden = true;
    $('call-join').hidden = false;
    ui('call-status', '');
    $('call-quality-status').textContent='';callQualitySelect.disabled=false;
    if ($('connection-help').open) renderConnectionHelp();
  }
  function pollCallNow() {
    if (state.polling) return;
    clearTimeout(state.timer);
    void poll(state.generation);
  }
  const deviceKinds = { video: 'videoinput', audio: 'audioinput' };
  const rememberDevices = $('remember-call-devices');
  const deviceMemoryKey = 'classroom-remember-call-device';
  try { rememberDevices.checked=localStorage.getItem(deviceMemoryKey)==='yes'; } catch {}
  function rememberedDevice(kind) {
    if (!rememberDevices.checked) return '';
    try { return (localStorage.getItem(deviceMemoryKey+':'+kind)||'').slice(0,512); } catch { return ''; }
  }
  function saveDevice(kind,value) {
    if (!rememberDevices.checked) return;
    try {
      if (value) localStorage.setItem(deviceMemoryKey+':'+kind,value);
      else localStorage.removeItem(deviceMemoryKey+':'+kind);
    } catch {}
  }
  rememberDevices.addEventListener('change', () => {
    try {
      if(rememberDevices.checked)localStorage.setItem(deviceMemoryKey,'yes');
      else {
        localStorage.removeItem(deviceMemoryKey);
        for (const kind of Object.keys(deviceKinds)) localStorage.removeItem(deviceMemoryKey+':'+kind);
      }
    } catch {}
    if (rememberDevices.checked) {
      for (const kind of Object.keys(deviceKinds)) saveDevice(kind,$('call-'+kind+'-device').value);
    }
  });
  function callTrack(kind) {
    return call.stream?.getTracks().find(track => track.kind === kind && track.readyState === 'live');
  }
  async function refreshCallDevices(stream) {
    let devices;
    try { devices = await navigator.mediaDevices?.enumerateDevices(); } catch { return; }
    if (!devices || call.stream !== stream || !$('call-setup').open) return;
    for (const [kind, deviceKind] of Object.entries(deviceKinds)) {
      const select = $('call-' + kind + '-device');
      const current = callTrack(kind)?.getSettings().deviceId || select.value || rememberedDevice(kind);
      const options = devices.filter(device => device.kind === deviceKind && device.deviceId);
      select.replaceChildren(new Option(tr('기본 기기'), ''), ...options.map((device, index) =>
        new Option(device.label || tr(kind === 'video' ? '카메라' : '마이크') + ' ' + (index + 1), device.deviceId)));
      if (options.some(device => device.deviceId === current)) select.value = current;
    }
  }
  let micCheck;
  function stopMicCheck() {
    if (micCheck) {
      cancelAnimationFrame(micCheck.frame);
      micCheck.context.close().catch(() => {});
    }
    micCheck = null;
    $('call-mic-level').value = 0;
    $('call-mic-check').hidden = true;
  }
  function updateMicCheck() {
    const track = $('call-setup').open ? callTrack('audio') : null;
    if (track && micCheck?.track === track) return;
    stopMicCheck();
    if (!track || !window.AudioContext) return;
    let context;
    try {
      context = new AudioContext();
      const source = context.createMediaStreamSource(new MediaStream([track]));
      const analyser = context.createAnalyser();
      analyser.fftSize = 1024;
      source.connect(analyser);
      const samples = new Float32Array(analyser.fftSize);
      const check = { context, track, frame: 0 };
      micCheck = check;
      const meter = $('call-mic-level');
      const tick = () => {
        if (micCheck !== check) return;
        analyser.getFloatTimeDomainData(samples);
        let energy = 0;
        for (const value of samples) energy += value * value;
        const level = Math.min(100, Math.round(Math.sqrt(energy / samples.length) * 280));
        meter.value = Math.max(level, meter.value * .85);
        check.frame = requestAnimationFrame(tick);
      };
      context.resume().then(() => {
        if (micCheck !== check) return;
        $('call-mic-check').hidden = false;
        tick();
      }).catch(() => { if (micCheck === check) stopMicCheck(); });
    } catch {
      context?.close().catch(() => {});
    }
  }
  let speakerTest;
  function stopSpeakerTest() {
    const context = speakerTest;
    speakerTest = null;
    context?.close().catch(() => {});
  }
  async function playSpeakerTest() {
    if (!window.AudioContext || !$('call-setup').open) return;
    stopSpeakerTest();
    let context;
    try {
      context = new AudioContext();
      speakerTest = context;
      await context.resume();
      if (speakerTest !== context) return;
      const tone = context.createOscillator();
      const volume = context.createGain();
      const start = context.currentTime;
      tone.type = 'sine';
      tone.frequency.setValueAtTime(523, start);
      tone.frequency.setValueAtTime(659, start + .24);
      volume.gain.setValueAtTime(0, start);
      volume.gain.linearRampToValueAtTime(.085, start + .04);
      volume.gain.setValueAtTime(.085, start + .39);
      volume.gain.linearRampToValueAtTime(0, start + .48);
      tone.connect(volume).connect(context.destination);
      tone.addEventListener('ended', () => {
        if (speakerTest === context) stopSpeakerTest();
      }, { once:true });
      tone.start(start);
      tone.stop(start + .5);
      ui('call-setup-status', '짧은 소리가 들리면 스피커가 작동하고 있습니다. 들리지 않으면 출력 장치와 볼륨을 확인하세요.');
    } catch {
      if (context && speakerTest !== context) return;
      stopSpeakerTest();
      ui('call-setup-status', '테스트 소리를 재생하지 못했습니다. 브라우저와 출력 장치의 설정을 확인하세요.');
    }
  }
  function openCallSetup() {
    if (!window.RTCPeerConnection || !window.MediaStream) throw new Error('로컬 서버의 HTTPS 주소를 Chrome 또는 Edge에서 열어 주세요.');
    call.stream ??= new MediaStream();
    $('call-preview').srcObject = call.stream;
    $('call-speaker-test').hidden = !window.AudioContext;
    $('call-setup').showModal();
    ui('call-setup-title', call.id ? '기기 설정' : '통화 입장 설정');
    ui('call-cancel', call.id ? '닫기' : '취소');
    ui('call-setup-status', call.id ? '' : '카메라와 마이크는 꺼져 있습니다. 원하는 기기만 켜고 입장하세요.');
    updateCallControls();
    void refreshCallDevices(call.stream);
    updateCallQualityStatus();
  }
  function closeCallSetup() {
    stopMicCheck();
    stopSpeakerTest();
    if (!call.id) endCall();
    else {
      $('call-setup').close();
      $('call-preview').srcObject = null;
    }
  }
  function confirmCall() {
    if (call.id) {
      closeCallSetup();
      return;
    }
    call.id = crypto.randomUUID();
    call.local = callTile(displayName() + tr(' (나)'), true, 'self').video;
    call.local.srcObject = call.stream;
    closeCallSetup();
    $('call-join').hidden = true;
    for (const id of ['call-mic','call-camera','call-leave','call-settings']) $(id).hidden = false;
    $('call-mic').focus();
    updateCallControls();
    updateCallStatus();
    pollCallNow();
  }
  function reconnectCall() {
    if (!call.id) return;
    for (const id of call.peers.keys()) closeCallPeer(id);
    call.id = crypto.randomUUID();
    $('call-play').hidden = true;
    updateCallStatus();
    pollCallNow();
  }
  function updateCallControls() {
    for (const [kind, id, on, off] of [
      ['audio','call-mic','마이크 끄기','마이크 켜기'],
      ['video','call-camera','카메라 끄기','카메라 켜기']
    ]) {
      const active = Boolean(callTrack(kind));
      for (const button of [$(id), $('call-preview-' + kind)]) {
        button.setAttribute('aria-pressed', String(active));
        button.disabled=call.changing.has(kind);
        ui(button.id, active ? on : off);
      }
    }
    const camera = Boolean(callTrack('video'));
    $('call-preview').hidden = !camera;
    if (call.local) call.local.hidden = !camera;
    ui('call-confirm', call.id ? '완료' : camera || callTrack('audio') ? '통화 참여' : '듣기만 참여');
    updateMicCheck();
    updateCallQualityStatus();refreshFocusedCall();
  }
  async function changeCallTrack(kind, enable, useRemembered=true) {
    const stream = call.stream;
    if (!stream || call.changing.has(kind)) return;
    if (enable && !navigator.mediaDevices?.getUserMedia) {
      reportCallDevice('로컬 서버의 HTTPS 주소를 Chrome 또는 Edge에서 열어 주세요.');
      return;
    }
    const select = $('call-' + kind + '-device');
    const previous = callTrack(kind);
    const operation = Symbol(kind);
    call.changing.set(kind, operation);
    callQualitySelect.disabled=call.changing.has('video');
    $('call-confirm').disabled = true;
    if ($('call-setup').open) ui('call-setup-status', '');
    let next;
    try {
      if (enable) {
        const constraints = kind === 'video'
          ? cameraConstraints(callProfile())
          : { echoCancellation: true, noiseSuppression: true };
        if (select.value) constraints.deviceId = { exact: select.value };
        else if (useRemembered && rememberedDevice(kind)) constraints.deviceId = { ideal: rememberedDevice(kind) };
        const media = await navigator.mediaDevices.getUserMedia({ [kind]: constraints });
        [next] = media.getTracks();
        if(kind==='video'&&next)next.contentHint='motion';
        if (call.stream !== stream) { media.getTracks().forEach(track => track.stop()); return; }
      }
      if (previous) stream.removeTrack(previous);
      if (next) {
        stream.addTrack(next);
        next.addEventListener('ended', () => {
          if (call.stream !== stream || !stream.getTracks().includes(next)) return;
          stream.removeTrack(next);
          for (const peer of call.peers.values()) {
            peer.senders[kind]?.replaceTrack(null).catch(() => { peer.failed = true; updateCallStatus(); });
          }
          updateCallControls();
          if (call.id) pollCallNow();
          reportCallDevice(kind === 'video' ? '카메라 연결이 끊겼습니다.' : '마이크 연결이 끊겼습니다.');
        }, { once: true });
      }
      if (!next) previous?.stop();
      await Promise.all([...call.peers.values()].map(async peer => {
        try { await peer.senders[kind]?.replaceTrack(next || null); }
        catch { if (call.peers.get(peer.id) === peer) peer.failed = true; }
      }));
      previous?.stop();
      if (call.stream !== stream) return;
      await Promise.all([...call.peers.values()].map(configureCallPeer));
      updateCallControls();
      if (call.id) { updateCallStatus(); pollCallNow(); }
      if (next) await refreshCallDevices(stream);
      return call.stream === stream;
    } catch (error) {
      if (call.stream !== stream) return;
      if (previous) select.value = previous.getSettings().deviceId || '';
      const hints = {
        NotAllowedError: '기기 권한이 꺼져 있습니다. 주소창의 사이트 설정에서 카메라 또는 마이크를 허용하세요.',
        NotFoundError: '사용할 기기가 없습니다. 기기를 연결하거나 듣기만 참여하세요.',
        NotReadableError: '기기를 열 수 없습니다. 기기를 사용 중인 다른 앱을 닫고 다시 시도하세요.',
        OverconstrainedError: '선택한 기기를 사용할 수 없습니다. 목록에서 다른 기기를 선택하세요.'
      };
      reportCallDevice(hints[error?.name] || (kind === 'video'
        ? '카메라를 열 수 없습니다. 브라우저 권한이나 연결을 확인해 주세요.'
        : '마이크를 열 수 없습니다. 브라우저 권한이나 연결을 확인해 주세요.'));
      void refreshCallDevices(stream);
    } finally {
      if (call.changing.get(kind) === operation) {
        call.changing.delete(kind);
        $('call-confirm').disabled = call.changing.size > 0;
        callQualitySelect.disabled=call.changing.has('video');
        updateCallControls();
      }
    }
  }
  function reportCallDevice(message) {
    if ($('call-setup').open) ui('call-setup-status', message);
    else notice(message, true);
  }
  function sendCall(peer, kind, data) {
    if (call.peers.get(peer.id) !== peer || !state.room) return;
    return rpc('live_send_signal', { ...args(), p_target: peer.id, p_epoch: peer.epoch,
      p_kind: 'call-' + kind, p_payload: data });
  }
  async function describeCall(peer, kind) {
    const pc = peer.pc;
    const description = kind === 'offer' ? await pc.createOffer() : await pc.createAnswer();
    if (call.peers.get(peer.id) !== peer) return;
    await pc.setLocalDescription(description);
    await sendCall(peer, kind, { type: pc.localDescription.type, sdp: pc.localDescription.sdp });
  }
  function createCallPeer(member, epoch) {
    const id = member.client_id;
    const pc = new RTCPeerConnection({ iceServers: [] });
    const peer = { id, pc, epoch, pendingIce: [], started: Date.now(), ...callTile(member.name, call.mutedPeers.has(id), id) };
    call.peers.set(id, peer);
    peer.senders = {};
    peer.video.hidden = !member.call_camera;
    const remote = new MediaStream();
    peer.video.srcObject = remote;
    const mute = document.createElement('button');
    mute.type = 'button';
    peer.label.id = 'call-peer-' + id;
    mute.setAttribute('aria-describedby', peer.label.id);
    mute.setAttribute('aria-pressed', String(peer.video.muted));
    setUiElement(mute, peer.video.muted ? '소리 켜기' : '소리 끄기');
    mute.addEventListener('click', () => {
      peer.video.muted = !peer.video.muted;
      if (peer.video.muted) call.mutedPeers.add(id);
      else call.mutedPeers.delete(id);
      mute.setAttribute('aria-pressed', String(peer.video.muted));
      setUiElement(mute, peer.video.muted ? '소리 켜기' : '소리 끄기');
    });
    peer.tile.append(mute);
    if (state.client < id) {
      for (const kind of Object.keys(deviceKinds)) {
        const track = callTrack(kind);
        peer.senders[kind] = pc.addTransceiver(track || kind, { direction: 'sendrecv' }).sender;
      }
    }
    pc.onicecandidate = ({ candidate }) => {
      if (candidate) sendCall(peer, 'ice', candidate.toJSON())?.catch(() => {});
    };
    pc.ontrack = ({ track }) => {
      if (call.peers.get(id) !== peer) return;
      remote.addTrack(track);
      refreshFocusedCall();
      peer.video.play().catch(() => {
        if (call.peers.get(id) === peer) $('call-play').hidden = false;
      });
    };
    pc.onconnectionstatechange = () => {updateCallStatus();if(pc.connectionState==='connected')void configureCallPeer(peer);};
    return peer;
  }
  async function applyCall(data, pollCallId) {
    if (!call.id || call.id !== pollCallId) return;
    const members = new Map(data.members.filter(m => m.call_id).map(m => [m.client_id, m]));
    if (members.get(state.client)?.call_id !== call.id) return;
    members.delete(state.client);
    const epochFor = member => state.client < member.client_id
      ? call.id + ':' + member.call_id : member.call_id + ':' + call.id;
    for (const [id, peer] of call.peers) {
      const member = members.get(id);
      if (!member || epochFor(member) !== peer.epoch) closeCallPeer(id);
    }
    for (const member of members.values()) {
      if (call.id !== pollCallId) return;
      let peer = call.peers.get(member.client_id);
      if (peer) {
        peer.label.textContent = member.name;
        peer.video.hidden = !member.call_camera;
      } else {
        peer = createCallPeer(member, epochFor(member));
        if (state.client < peer.id) {
          try { await describeCall(peer, 'offer'); }
          catch { peer.failed = true; }
        }
      }
    }
    for (const signal of data.signals) {
      if (call.id !== pollCallId) return;
      const peer = call.peers.get(signal.sender);
      if (!signal.kind.startsWith('call-') || peer?.epoch !== signal.epoch) continue;
      const pc = peer.pc;
      try {
        if (signal.kind === 'call-ice') {
          if (pc.remoteDescription) await pc.addIceCandidate(signal.payload);
          else if (peer.pendingIce.length < 128) peer.pendingIce.push(signal.payload);
          continue;
        }
        if (pc.remoteDescription) continue;
        const type = signal.kind === 'call-offer' ? 'offer' : 'answer';
        await pc.setRemoteDescription({ type, sdp: signal.payload.sdp });
        for (const candidate of peer.pendingIce.splice(0)) {
          await pc.addIceCandidate(candidate).catch(() => {});
        }
        if (type === 'offer') {
          for (const transceiver of pc.getTransceivers()) {
            const kind = transceiver.receiver.track.kind;
            transceiver.direction = 'sendrecv';
            peer.senders[kind] = transceiver.sender;
            await transceiver.sender.replaceTrack(callTrack(kind) || null);
          }
          await describeCall(peer, 'answer');
        }
        await configureCallPeer(peer);
      } catch {
        peer.failed = true;
      }
    }
    if (call.id === pollCallId) {updateCallStatus();updateCallQualityStatus();refreshFocusedCall();}
  }
  function cleanup() {
    resetRoomFiles();state.chatRevision=0;state.appliedShareSettings=null;$('share-settings-close').disabled=false;
    if($('share-settings').open)$('share-settings').close();
    $('connection-help').open = false;
    $('manual-diagnostics').hidden = true;
    $('diagnostics-text').value = '';
    endCall();
    if ($('invite-dialog').open) $('invite-dialog').close();
    if ($('shortcuts-dialog').open) $('shortcuts-dialog').close();
    if ($('chat-export-dialog').open) $('chat-export-dialog').close();
    if ($('chat-search-dialog').open) $('chat-search-dialog').close();
    if ($('message-copy-dialog').open) $('message-copy-dialog').close();
    $('message-copy-text').value = '';
    clearJoinError();
    setChatReply(null);
    renderPinnedMessage(null);
    state.handRaised = false;
    renderHandButton();
    ui('hands-status', '');
    $('call-presence-status').textContent='';
    saveDraft(); cachedMessages.clear(); chatUnread=0; tabUnread=0; updateUnread();
    clearTimeout(state.timer); state.timer = null; state.generation++; state.polling = false; state.shareBusy = false;
    stopTracks(); for (const id of [...state.peers.keys()]) closePeer(id); state.pending.clear();
    state.room = null; renderRoomLock(null); state.epoch = null; state.publisher = null; state.message = 0; state.signal = 0; state.pollFailures = 0; state.watchAttempts = 0; state.watchPaused = false;
    sessionStorage.removeItem('live-room'); $('messages').replaceChildren(); $('members').replaceChildren(); clearVideo();
    $('chat-text').value=''; $('chat-search').value=''; $('as-code').checked=false; ui('draft-status',''); ui('chat-count','0 / 8000'); ui('chat-search-count',''); $('older-chat').disabled=false; updateTabTitle();
    $('share').hidden = false; restoreSharePreferences();
    $('stop').hidden = true; $('share-reduce').hidden = true; $('watch').hidden = true; $('resolution').disabled = false; $('fps').disabled = false; $('share-mode').disabled = false; for(const id of ['quality-level','video-codec','preset-text','preset-motion','preset-low'])$(id).disabled=false; showCaptureStats();
  }
  async function enter(room) {
    consumeInvite();
    cleanup(); state.room = { id: room.room_id, code: room.code }; sessionStorage.setItem('live-room', JSON.stringify(state.room));
    restoreDraft(); updateTabTitle();
    $('create-password').value = ''; $('join-password').value = ''; notice(''); screen('room');
    await poll(state.generation);
  }
  function filterChat() {
    const term=$('chat-search').value.trim().toLocaleLowerCase(); let count=0;
    for (const row of $('messages').children) { const m=cachedMessages.get(Number(row.dataset.id)); const match=!term||`${m?.display_name||''}\n${m?.body||''}`.toLocaleLowerCase().includes(term); row.hidden=!match; if(match)count++; }
    ui('chat-search-count',term?`검색 결과 ${count}개`:'');
  }
  function replyExcerpt(message) {
    return message.display_name + ' · ' + message.body.trim().replace(/\s+/g,' ').slice(0,140);
  }
  function setChatReply(message) {
    chatReply = message ? Number(message.id) : null;
    $('chat-reply-preview').hidden = !message;
    $('chat-reply-text').textContent = message ? replyExcerpt(message) : '';
  }
  function refreshReplyLink(link) {
    const original = cachedMessages.get(Number(link.dataset.replyId));
    if (original) { delete link.dataset.uiText; link.textContent = replyExcerpt(original); }
    else setUiElement(link,'이전 메시지에 대한 답장');
  }
  function renderPinnedMessage(message) {
    const pane = $('chat-pin');
    const id = message ? String(message.id) : '';
    if ((pane.dataset.messageId || '') !== id) {
      pane.open = false;
      pane.dataset.messageId = id;
      $('chat-pin-author').textContent = message?.display_name || '';
      $('chat-pin-body').textContent = message?.body || '';
    }
    pane.hidden = !message;
    $('chat-unpin').hidden = !message || state.room?.owner_id !== state.user?.id;
  }
  async function changePinnedMessage(messageId) {
    if (!state.room) return;
    const generation = state.generation;
    await rpc('live_pin_message', { ...args(), p_message:messageId });
    if (generation !== state.generation) return;
    pollCallNow();
  }
  async function copyMessageText(text, statusId) {
    const generation = state.generation;
    const fromSearch = statusId==='chat-search-status';
    const canUpdate = () => generation===state.generation && (!fromSearch || $('chat-search-dialog').open);
    try {
      await navigator.clipboard.writeText(text);
      if (!canUpdate()) return;
      if (statusId) ui(statusId,'복사했습니다.');
      else notice('복사했습니다.');
    } catch {
      if (!canUpdate()) return;
      const dialog = $('message-copy-dialog');
      const field = $('message-copy-text');
      field.value = text;
      if (!dialog.open) dialog.showModal();
      field.focus(); field.select();
    }
  }
  function renderMessages(messages, prepend=false) {
    const panel = $('messages');
    const oldHeight=panel.scrollHeight; const oldTop=panel.scrollTop; const initial=!panel.children.length; let added=0;
    const follow = panel.children.length === 0 || panel.scrollHeight - panel.scrollTop - panel.clientHeight < 60;
    for (const m of messages) {
      if (cachedMessages.has(Number(m.id))) continue;
      cachedMessages.set(Number(m.id),m); added++;
      const wrap = document.createElement('div'); wrap.className = 'message'; wrap.dataset.id=m.id;
      const by = document.createElement('div'); by.className = 'by'; by.textContent = `${m.display_name} · ${new Date(m.created_at).toLocaleTimeString(window.CL_I18N?.language()||'ko', {hour:'2-digit',minute:'2-digit'})}`;
      const body = document.createElement(m.is_code ? 'pre' : 'div'); body.className = 'content'; body.textContent = m.body;
      const head=document.createElement('div'); head.className='message-head';
      const copy=actionButton(m.is_code?'코드 복사':'메시지 복사',()=>copyMessageText(m.body));copy.className='message-copy';
      const reply=actionButton('답장',()=>{setChatReply(m);$('chat-text').focus();});reply.className='message-copy';
      const actions=document.createElement('div');actions.className='message-actions';actions.append(reply,copy);
      if(m.user_id===state.user?.id||canModerateChat()){const remove=actionButton('메시지 삭제',()=>deleteChat(m));remove.className='message-copy message-delete';actions.append(remove);}
      if (state.room?.owner_id === state.user?.id) {
        const pin=actionButton('고정',()=>changePinnedMessage(Number(m.id)));pin.className='message-copy';actions.append(pin);
      }
      head.append(by,actions);
      wrap.append(head);
      if (m.reply_to) {
        const original=actionButton('이전 메시지에 대한 답장',()=>{
          const target=panel.querySelector('[data-id="'+Number(m.reply_to)+'"]');
          if (!target || target.hidden) {
            notice('원본을 보려면 이전 대화를 불러오거나 검색을 지워 주세요.');
            return;
          }
          target.tabIndex=-1;target.focus({preventScroll:true});target.scrollIntoView({block:'nearest'});
        });
        original.className='reply-original';original.dataset.replyId=m.reply_to;
        refreshReplyLink(original);wrap.append(original);
      }
      wrap.append(body);
      if(prepend) { const after=[...panel.children].find(row=>Number(row.dataset.id)>Number(m.id)); panel.insertBefore(wrap,after||null); } else panel.append(wrap);
      state.message = Math.max(state.message,Number(m.id));
    }
    while (panel.children.length > 1000) { const old=panel.firstChild; cachedMessages.delete(Number(old.dataset.id));old.remove(); }
    if (added) panel.querySelectorAll('[data-reply-id]').forEach(refreshReplyLink);
    filterChat();
    // Do not pull someone away from an older message they are reading.
    if (added && prepend) panel.scrollTop=oldTop+panel.scrollHeight-oldHeight;
    else if (added && follow) panel.scrollTop = panel.scrollHeight;
    else if(added&&!initial)chatUnread+=added;
    if(added&&!initial&&!prepend&&document.hidden)tabUnread+=added;
    updateUnread();
  }
  function refreshControls() {
    const ours = state.publisher === state.client && !!state.stream;
    $('share').hidden = ours; $('share').disabled = !!state.publisher && !ours;
    $('stop').hidden = !ours; $('share-reduce').hidden = !ours || $('quality-level').value === 'low'; $('watch').hidden = !state.publisher || ours;
    refreshScreenPip();
    const editing=$('share-settings').open;for(const id of ['resolution','fps','share-mode','quality-level','video-codec','preset-text','preset-motion','preset-low'])$(id).disabled=ours&&!editing;
  }
  async function applyState(data, generation, pollCallId) {
    if (generation !== state.generation || !state.room || state.shareBusy) return;
    ui('connection-status','접속 중'); $('connection-status').classList.remove('offline');
    if(Number(data.room.chat_revision||0)<Number(state.chatRevision||0))return;
    if(data.reset_messages)resetVisibleChat();state.chatRevision=Number(data.room.chat_revision||0);
    const changed = data.room.share_epoch !== state.epoch;
    state.room = data.room;
    if (changed) {
      for (const id of [...state.peers.keys()]) closePeer(id); state.pending.clear(); state.watchAt = 0;
      state.epoch = data.room.share_epoch; state.publisher = data.room.share_client; state.watchAttempts = 0; state.watchPaused = false;
      if (state.publisher !== state.client) { stopTracks(); clearVideo(); }
    } else state.publisher = data.room.share_client;
    // A reloaded sharing tab has no media consent: release the old claim.
    if (state.publisher === state.client && !state.stream && !state.shareBusy) {
      await rpc('live_share', { ...args(), p_start: false }); state.publisher = null;
    }
    renderPinnedMessage(data.room.pinned_message);
    rememberRoom(data.room);
    $('room-name').textContent = data.room.title; $('room-code-label').textContent = `ROOM / ${data.room.code}`;
    $('close-room').hidden = data.room.owner_id !== state.user.id;
    renderRoomLock(data.room);
    ui('member-count',`(${data.members.length}/12)`); $('members').replaceChildren();
    const present = new Set(data.members.map(m => m.client_id));
    for (const id of [...state.peers.keys()]) if (!present.has(id)) closePeer(id);
    const callCount=data.members.filter(member=>member.call_id).length;
    const callPresence=callCount ? tr('통화 참여 중') + ' · ' + callCount : '';
    if ($('call-presence-status').textContent!==callPresence) $('call-presence-status').textContent=callPresence;
    const raised = data.members.filter(m => m.hand_raised);
    const handStatus = raised.length ? tr('손을 든 참여자') + ' · ' + raised.map(m => m.name).join(', ') : '';
    if ($('hands-status').textContent !== handStatus) $('hands-status').textContent = handStatus;
    for (const m of data.members) {
      const el = document.createElement('span'); el.className = 'member' + (m.client_id === state.publisher ? ' sharing' : '') + (m.hand_raised ? ' hand' : '') + (m.call_id ? ' in-call' : '');
      el.textContent = m.name + (m.client_id === state.client ? tr(' (나)') : '') + (m.client_id === state.publisher ? tr(' · 공유 중') : '') + (m.hand_raised ? tr(' · 손듦') : '') + (m.call_id ? ' · ' + tr('통화 참여 중') : '') + (m.user_id===data.room.owner_id ? ' · ' + tr('방장') : ''); $('members').append(el);
    }
    renderMessages(data.messages);renderRoomFiles(data.files||[]);$('clear-chat').hidden=!canModerateChat();refreshControls();
    await applyCall(data, pollCallId);
    for (const signal of data.signals) {
      if (generation !== state.generation) return;
      if (!signal.kind.startsWith('call-') && signal.epoch === state.epoch) {
        try { await receiveSignal(signal); } catch (error) { console.warn('화면 연결 재시도 필요:', error.message); state.watchAt = 0; }
      }
      state.signal = Math.max(state.signal, Number(signal.id));
    }
    await updateMediaStats();
    if (state.publisher && state.publisher !== state.client) {
      const peer = state.peers.get(state.publisher);
      const stuck = peer && Date.now() - peer.createdAt > 25000 && !peer.hasVideo;
      if (!state.watchPaused && (!peer || stuck || ['failed','closed','disconnected'].includes(peer.pc.connectionState)) && Date.now() - state.watchAt > 12000) {
        if ((state.watchAttempts || 0) >= 3) {
          state.watchPaused = true; ui('video-status','영상 연결 실패 · 화면 다시 연결을 눌러 주세요.');
          notice(cfg.useTurnFunction ? '화면 연결에 실패했습니다. 중계 서버 설정과 학교 네트워크 차단 여부를 확인하세요.' : '참여자 PC 간 화면 연결에 실패했습니다. 두 PC의 Chrome을 새로고침하고 네트워크 담당자에게 PC 간 통신 차단 여부를 확인하세요.', true);
        } else await watch();
      }
    }
  }
  function returnToLobby(message, retryRoom=false) {
    const room = state.room;
    cleanup(); screen('lobby');
    if (retryRoom && room?.code) selectRoomCode({code:room.code,title:room.title || tr('최근 들어간 방')});
    notice(message,true);
    void loadRooms();
  }
  async function poll(generation) {
    if (generation !== state.generation || !state.room || state.polling) return;
    state.polling = true;
    const epochAtRequest = state.epoch;
    const pollCallId = call.id;
    try {
      const data = await rpc('live_room_state', { ...args(), p_after_message: state.message, p_chat_revision:state.chatRevision||0, p_after_signal: state.signal, p_call_id: pollCallId, p_call_camera: Boolean(callTrack("video")), p_hand:state.handRaised });
      if (generation !== state.generation) return;
      if (state.pollFailures) notice('연결이 복구되었습니다.'); state.pollFailures = 0;
      // A share start/stop may have completed while this older request was in flight.
      if (epochAtRequest === state.epoch) await applyState(data, generation, pollCallId);
    } catch (error) {
      if (generation !== state.generation) return;
      ui('connection-status','재연결 중'); $('connection-status').classList.add('offline');
      state.pollFailures++;
      if (/이용 정지|로그인이 필요/.test(error.message)) {
        cleanup();
        await state.db.auth.signOut().catch(()=>{});
        await updateAccount(null);
        notice(error.message,true);
        return;
      }
      if (/만료|삭제/.test(error.message)) {
        returnToLobby(error.message,/만료/.test(error.message));
        return;
      }
      notice('연결을 확인하고 자동으로 다시 연결하고 있어요. ' + error.message, true);
      if (state.pollFailures >= 20) { returnToLobby('연결이 오래 끊어져 방에서 나왔습니다. 다시 입장해 주세요.',true); return; }
    } finally {
      if (generation === state.generation) { state.polling = false; if (state.room) state.timer = setTimeout(() => poll(generation), state.pollFailures ? 4000 : 1800); }
    }
  }
  async function loadIce() { /* LAN: host candidates only, no cloud/STUN/TURN requests. */ }
  async function sendSignal(target, kind, payload, epoch = state.epoch, connectionId = state.peers.get(target)?.connectionId) {
    if (!state.room || !epoch) return;
    if (!connectionId) throw new Error('화면 연결 식별자가 없습니다. 다시 연결하세요.');
    await rpc('live_send_signal', { ...args(), p_target: target, p_epoch: epoch, p_kind: kind, p_payload: { connectionId, data: payload } });
  }
  const sharePreferenceIds = ['resolution','fps','share-mode','quality-level','video-codec'];
  const defaultSharePreferences = Object.fromEntries(sharePreferenceIds.map(id=>[id,$(id).value]));
  function saveSharePreferences(force=false) {
    if($('share-settings').open&&!force)return;
    const preferences = Object.fromEntries(sharePreferenceIds.map(id=>[id,$(id).value]));
    try { localStorage.setItem('classroom-share-preferences',JSON.stringify(preferences)); } catch {}
  }
  function restoreSharePreferences() {
    let saved;
    try { saved=JSON.parse(localStorage.getItem('classroom-share-preferences')||'{}'); } catch {}
    for (const id of sharePreferenceIds) {
      const select=$(id), value=saved?.[id];
      select.value=[...select.options].some(option=>option.value===value) ? value : defaultSharePreferences[id];
    }
  }
  restoreSharePreferences();
  sharePreferenceIds.forEach(id=>$(id).addEventListener('change',()=>saveSharePreferences()));
  function mediaProfile() {
    const value=id=>state.stream&&state.appliedShareSettings?state.appliedShareSettings[id]:$(id).value;
    const source=state.stream?.getVideoTracks()[0]?.getSettings() || {};
    const native=value('resolution')==='native';
    const height=native?Number(source.height||1080):Number(value('resolution'));
    const width=native?Number(source.width||1920):Math.round(height*(source.width&&source.height?source.width/source.height:16/9));
    const fps=Number(value('fps')),level=value('quality-level');
    const tier=width*height>2560*1600?3:width*height>1920*1200?2:width*height>1280*800?1:0;
    const rates={low:[2,2,2,2],standard:[6,12,20,32],high:[10,20,32,50],max:[16,32,48,80]};
    const mbps=(rates[level]||rates.high)[tier]*(fps>30&&level!=='low'?1.5:1);
    return {native,width,height,fps,level,bitrate:mbps*1000000,text:value('share-mode')!=='motion',codec:value('video-codec')};
  }
  function showCaptureStats() {
    if(!state.stream){ui('capture-stats','공유자 설정입니다. 글자 공유에는 원본 해상도 · 30fps · 글자 선명도를 권장합니다.');return;}
    const source=state.stream.getVideoTracks()[0]?.getSettings()||{},p=mediaProfile();
    const viewers=[...state.peers.values()].filter(peer=>peer.pc.connectionState==='connected').length;
    let text=`원본 캡처 ${source.width||'?'}×${source.height||'?'} · 최대 ${p.fps} fps · 전송 상한 ${p.bitrate/1000000} Mbps/명`;
    if(viewers)text+=` · ${viewers}명 상한 합계 ${(p.bitrate/1000000*viewers).toFixed(0)} Mbps`;
    text+=' · 실제 전송량은 아래 통계에서 확인하세요.';
    if(state.captureWarning)text+=' · 브라우저가 캡처 설정 일부를 적용하지 못했습니다.';
    if(source.height<p.height||source.width<p.width)text+=' · 원본이 목표 해상도보다 작습니다. 더 크게 선택해도 원본 글씨가 늘어나지는 않습니다.';
    if(Number(source.width)*Number(source.height)>2560*1600)text+=' · 큰 원본은 PC 부하가 높습니다. 끊기면 1440p 또는 1080p로 낮춰 보세요.';
    ui('capture-stats',text);
  }
  async function prepareCapture(stream, isCurrent=()=>true, strict=false) {
    const track=stream.getVideoTracks()[0];if(!track)throw new Error('공유할 영상 트랙이 없습니다.');
    state.captureWarning=false;const p=mediaProfile();track.contentHint=p.text?'text':'motion';if(p.text&&track.contentHint!=='text')track.contentHint='detail';
    if(typeof track.applyConstraints==='function'){
      const constraints={frameRate:{ideal:p.fps,max:p.fps}};
      const capabilities=track.getCapabilities?.()||{};
      if(p.native){
        // Capture the selected surface's own dimensions; never assume a 16:9 source.
        if(capabilities.width?.max>0)constraints.width={ideal:capabilities.width.max};
        if(capabilities.height?.max>0)constraints.height={ideal:capabilities.height.max};
        if(navigator.mediaDevices.getSupportedConstraints?.().resizeMode)constraints.resizeMode={ideal:'none'};
      }else constraints.height={ideal:p.height,max:p.height};
      try{await track.applyConstraints(constraints);}
      catch{if(strict)throw Error('브라우저가 캡처 설정을 적용하지 못했습니다.');if(isCurrent()){state.captureWarning=true;notice('브라우저가 원본 캡처 설정 일부를 적용하지 못했습니다. 실제 캡처 해상도를 확인하세요.',true);}}
    }
  }
  function preferCodec(peer) {
    const mode=mediaProfile().codec;if(mode==='auto')return;
    const receive=window.RTCRtpReceiver?.getCapabilities?.('video')?.codecs;
    const send=window.RTCRtpSender?.getCapabilities?.('video')?.codecs;
    if(!receive||!send)return;
    const preferred=mode==='h264'?'video/h264':'video/vp9';
    const codecs=receive.filter(c=>send.some(s=>s.mimeType.toLowerCase()===c.mimeType.toLowerCase()&&s.clockRate===c.clockRate));
    if(!codecs.some(c=>c.mimeType.toLowerCase()===preferred)){notice('선택한 코덱을 지원하지 않아 자동 코덱으로 연결합니다.');return;}
    const rank=c=>c.mimeType.toLowerCase()===preferred?0:/\/(rtx|red|ulpfec)$/i.test(c.mimeType)?2:1;
    const ordered=[...codecs].sort((a,b)=>rank(a)-rank(b));
    for(const transceiver of peer.pc.getTransceivers?.()||[]){
      if(transceiver.sender?.track?.kind!=='video'||!transceiver.setCodecPreferences)continue;
      try{transceiver.setCodecPreferences(ordered);}catch{notice('코덱 우선순위를 적용하지 못해 자동으로 연결합니다.');}
    }
  }
  let nativeView=false;
  function sizeVideo() {
    const video=$('screen'),card=$('video-card');card.classList.toggle('native-size',nativeView);
    if(nativeView){const source=state.stream?.getVideoTracks()[0]?.getSettings()||{};
      const w=video.videoWidth||source.width,h=video.videoHeight||source.height;
      const ratio=window.devicePixelRatio||1;
      video.style.width=w?`${w/ratio}px`:'100%';video.style.height=h?`${h/ratio}px`:'100%';
    }else{video.style.width='';video.style.height='';}
    $('native-size').setAttribute('aria-pressed',String(nativeView));ui('native-size',nativeView?'화면에 맞춰 보기':'원본 크기로 보기');
  }
  function configureSender(peer) {
    peer.qualityQueue = (peer.qualityQueue || Promise.resolve()).then(() => configureSenderNow(peer));
    return peer.qualityQueue;
  }
  async function configureSenderNow(peer) {
    if (peer.pc.signalingState==='closed' || !state.stream) return true;
    // Apply after the remote answer: negotiated encodings and transactionId are now valid.
    const sender = peer.pc.getSenders().find(s => s.track?.kind === 'video');
    if (!sender) return true;
    const profile = mediaProfile();
    const height = Number(sender.track?.getSettings?.().height || 0);
    const scale = profile.level==='low' ? Math.max(1,height/profile.height) : 1;
    const makeParameters = () => {
      const p = sender.getParameters();
      if (!p.encodings?.length) throw new Error('브라우저에서 영상 인코딩 설정을 제공하지 않습니다.');
      for (const encoding of p.encodings) {
        encoding.maxBitrate = profile.bitrate; encoding.maxFramerate = profile.fps; encoding.scaleResolutionDownBy = scale;
      }
      return p;
    };
    try {
      const p = makeParameters(); p.degradationPreference = profile.text ? 'maintain-resolution' : 'maintain-framerate';
      await sender.setParameters(p); peer.qualityConfigured = true; return true;
    } catch (error) {
      // Some browsers reject degradationPreference; keep the standard encoding limits.
      try { await sender.setParameters(makeParameters()); peer.qualityConfigured = true; return true; }
      catch (fallbackError) { peer.qualityConfigured = false; console.warn('전송 품질 설정 실패:', fallbackError.message); if(peer.pc.signalingState!=='closed')notice('브라우저가 고화질 전송 설정을 적용하지 못했습니다. Chrome/Edge를 업데이트하고 다시 공유해 주세요.', true); return false; }
    }
  }
  async function updateMediaStats() {
    if (!state.publisher) return;
    showCaptureStats();sizeVideo();
    const ours = state.publisher === state.client; const generation = state.generation; const epoch = state.epoch;
    const peers = [...state.peers.values()];
    if (!peers.length) { if (ours) ui('quality-stats','원본 미리보기입니다. 시청자가 연결되면 실제 송신 품질을 표시합니다.'); return; }
    const samples = (await Promise.all(peers.map(async peer => {
      if (typeof peer.pc.getStats !== 'function') return [];
      try {
        const reports = await peer.pc.getStats(); const result = []; peer.previousStats ||= new Map();
        const transport=[...reports.values()].find(r=>r.type==='transport'&&r.selectedCandidatePairId);
        const pair=transport?reports.get(transport.selectedCandidatePairId):[...reports.values()].find(r=>r.type==='candidate-pair'&&r.nominated&&r.state==='succeeded');
        const local=pair&&reports.get(pair.localCandidateId);const remote=pair&&reports.get(pair.remoteCandidateId);
        const route=local?.candidateType==='relay'||remote?.candidateType==='relay'?'relay':local?.candidateType&&remote?.candidateType?'direct':'unknown';
        peer.route=route;
        for (const report of reports.values()) {
          if (report.type !== (ours ? 'outbound-rtp' : 'inbound-rtp') || (report.kind || report.mediaType) !== 'video' || report.isRemote) continue;
          const codec = reports.get(report.codecId); if (/\/(rtx|red|ulpfec)$/i.test(codec?.mimeType || '')) continue;
          const width = Number(report.frameWidth || 0), height = Number(report.frameHeight || 0);
          if (!width || !height) continue;
          const previous = peer.previousStats.get(report.id); const bytes = Number((ours ? report.bytesSent : report.bytesReceived) || 0);
          const frames = Number((ours ? report.framesEncoded : report.framesDecoded) || 0); const elapsed = previous ? (report.timestamp - previous.timestamp) / 1000 : 0;
          if (!ours && frames > 0) { peer.hasVideo = true; state.watchAttempts = 0; }
          const bitrate = elapsed > 0 && bytes >= previous.bytes ? (bytes - previous.bytes) * 8 / elapsed / 1000000 : null;
          const fps = report.framesPerSecond ?? (elapsed > 0 && frames >= previous.frames ? (frames - previous.frames) / elapsed : null);
          const emitted = report.jitterBufferEmittedCount; const delay = report.jitterBufferDelay;
          const emittedDelta = previous && emitted != null && previous.emitted != null ? emitted - previous.emitted : 0;
          const bufferMs = emittedDelta > 0 && delay >= previous.delay ? (delay - previous.delay) / emittedDelta * 1000 : null;
          peer.previousStats.set(report.id, { bytes, frames, timestamp: report.timestamp, emitted, delay });
          result.push({ width, height, fps, bitrate, reason: report.qualityLimitationReason, codec: codec?.mimeType?.split('/')[1], bufferMs, drops: report.framesDropped, freezes: report.freezeCount, route });
        }
        return result;
      } catch { return []; }
    }))).flat();
    if (generation !== state.generation || epoch !== state.epoch || !state.room) return;
    if (!samples.length) { ui('quality-stats','실제 영상 전송 통계를 기다리고 있어요…'); return; }
    const sample = samples.sort((a,b) => a.width*a.height-b.width*b.height)[0];
    const fps = sample.fps == null ? 'fps 측정 중' : `${Math.round(sample.fps)} fps`;
    const bitrate = sample.bitrate == null ? '전송량 측정 중' : `${sample.bitrate.toFixed(1)} Mbps`;
    let text = `${ours ? '실제 송신' : '실제 수신'} ${sample.width}×${sample.height} · ${fps} · ${bitrate}${sample.codec ? ' · '+sample.codec : ''}`;
    if (ours) text += ` · 시청 ${samples.length}명${samples.length>1 ? ' (가장 낮은 해상도 기준)' : ''}`;
    if(ours)text+=` · 직접 ${samples.filter(s=>s.route==='direct').length}명 / 중계 ${samples.filter(s=>s.route==='relay').length}명 / 확인 중 ${samples.filter(s=>s.route==='unknown').length}명`;
    else text+=` · 연결: ${sample.route==='relay'?'중계':sample.route==='direct'?'직접':'확인 중'}`;
    if (!ours && sample.bufferMs != null) text += ` · 수신 버퍼 ${Math.round(sample.bufferMs)}ms`;
    if (!ours && sample.drops != null) text += ` · 누적 프레임 누락 ${sample.drops}`;
    if (!ours && sample.freezes != null) text += ` · 누적 멈춤 ${sample.freezes}회`;
    if (!ours && sample.bufferMs > 500) text += ' · 영상이 지연되고 있어요. 화면 다시 연결을 누르거나 공유 프레임을 낮춰 보세요.';
    if (sample.reason === 'bandwidth') text += ' · 네트워크 속도로 품질이 제한되고 있어요.';
    if (sample.reason === 'cpu') text += ' · 공유 PC의 처리 성능으로 품질이 제한되고 있어요.';
    if (ours && state.stream?.getVideoTracks()[0]?.getSettings().height < mediaProfile().height) text += ' · 원본 캡처가 선택한 해상도보다 작아요.';
    if (samples.some(s => s.height < mediaProfile().height) && ours) text += ' · 실제 전송 해상도가 목표보다 낮습니다.';
    ui('quality-stats',text);
    ui('fullscreen-stats',text);
  }
  function newPeer(id, connectionId = crypto.randomUUID()) {
    closePeer(id);
    const epoch = state.epoch; const generation = state.generation;
    const pc = new RTCPeerConnection({ iceServers: state.ice }); const peer = { pc, epoch, connectionId, createdAt: Date.now(), pendingIce: [], hasVideo: false, candidatesSent:0,candidatesReceived:0, queue: Promise.resolve() }; state.peers.set(id, peer);
    pc.onicecandidate = e => {
      if (e.candidate && generation === state.generation && epoch === state.epoch && state.peers.get(id) === peer) {
        peer.queue = peer.queue.then(async () => {if(state.peers.get(id) === peer){await sendSignal(id, 'ice', e.candidate.toJSON(), epoch, connectionId);peer.candidatesSent++;}}).catch(error => {peer.lastError=`candidate-send:${error.name||'Error'}`;console.warn(error.message);});
      }
    };
    pc.ontrack = e => {
      if (generation !== state.generation || epoch !== state.epoch || state.peers.get(id) !== peer) return;
      const incoming=e.streams[0] || new MediaStream([e.track]); $('screen').srcObject = incoming;
      const ready=()=>{if(generation===state.generation&&epoch===state.epoch&&state.peers.get(id)===peer&&$('screen').srcObject===incoming){peer.hasVideo=true;state.watchAttempts=0;$('empty-screen').hidden=true;ui('video-status','실시간 화면 연결됨');}};
      $('screen').onloadeddata=ready;$('screen').onplaying=ready;
      $('screen').play().catch(() => notice('동영상의 재생 버튼을 눌러 주세요.'));
    };
    pc.onconnectionstatechange = () => {
      if (generation !== state.generation || state.peers.get(id) !== peer) return;
      if (state.publisher !== state.client) {
        ui('video-status',pc.connectionState === 'connected' ? peer.hasVideo?'실시간 화면 연결됨':'연결됨 · 영상 수신 대기' : '화면 연결 중 · ' + pc.connectionState);
        if (pc.connectionState === 'failed') notice('화면 연결을 다시 시도합니다. 계속 실패하면 운영자의 TURN 중계 설정이 필요할 수 있습니다.', true);
      }
    };
    return peer;
  }
  async function drainIce(id, pc) {
    const peer = state.peers.get(id);
    if (!peer || peer.pc !== pc) return;
    while (peer.pendingIce.length) {await pc.addIceCandidate(peer.pendingIce.shift());peer.candidatesReceived++;}
  }
  async function receiveSignal(s) {
    const envelope = s.payload;
    if (!envelope || typeof envelope.connectionId !== 'string' || !envelope.data) {
      if (!state.oldClientNotice) { state.oldClientNotice = true; notice('공유하는 사람과 보는 사람 모두 Ctrl+Shift+R로 새로고침해 주세요.'); }
      return;
    }
    const connectionId = envelope.connectionId; const payload = envelope.data;
    if (s.kind === 'watch' && state.publisher === state.client && state.stream) {
      const old = state.peers.get(s.sender);
      if (old?.connectionId === connectionId) return;
      const peer = newPeer(s.sender, connectionId); const pc = peer.pc;
      for (const track of state.stream.getTracks()) pc.addTrack(track, state.stream);
      preferCodec(peer);
      await pc.setLocalDescription(await pc.createOffer());
      await sendSignal(s.sender, 'offer', { type: pc.localDescription.type, sdp: pc.localDescription.sdp });
    } else if (s.kind === 'offer' && s.sender === state.publisher && state.publisher !== state.client) {
      const peer = state.peers.get(s.sender);
      if (!peer || peer.connectionId !== connectionId || peer.pc.remoteDescription) return;
      const { pc } = peer; await pc.setRemoteDescription(payload); await drainIce(s.sender, pc);
      await pc.setLocalDescription(await pc.createAnswer());
      await sendSignal(s.sender, 'answer', { type: pc.localDescription.type, sdp: pc.localDescription.sdp });
    } else if (s.kind === 'answer' && state.publisher === state.client) {
      const peer = state.peers.get(s.sender); if (peer?.connectionId === connectionId && peer.pc.signalingState === 'have-local-offer') { await peer.pc.setRemoteDescription(payload); await drainIce(s.sender, peer.pc); await configureSender(peer); }
    } else if (s.kind === 'ice') {
      const peer = state.peers.get(s.sender);
      if (!peer || peer.connectionId !== connectionId) return;
      if (peer.pc.remoteDescription) {await peer.pc.addIceCandidate(payload);peer.candidatesReceived++;}
      else if (peer.pendingIce.length < 100) peer.pendingIce.push(payload);
    }
  }
  async function watch() {
    if (!state.publisher || state.publisher === state.client) return;
    const generation = state.generation; const publisher = state.publisher; state.watchAt = Date.now();
    await loadIce(); if (generation !== state.generation || publisher !== state.publisher) return;
    clearVideo(); const peer = newPeer(publisher); state.watchAttempts = (state.watchAttempts || 0) + 1;
    ui('video-status','공유 화면에 연결하고 있어요…'); await sendSignal(publisher, 'watch', {}, state.epoch, peer.connectionId);
  }
  async function share() {
    if (!state.room || state.publisher || state.shareBusy) return;
    if (!navigator.mediaDevices?.getDisplayMedia) throw new Error('이 브라우저는 화면 공유를 지원하지 않습니다. PC의 Chrome 또는 Edge에서 열어 주세요.');
    const generation = state.generation; const roomArgs = args(); state.shareBusy = true; let stream; let claimed = false;
    try {
      // The picker must open in the click handler before awaiting a network call.
      const p=mediaProfile();const video={frameRate:{ideal:p.fps,max:p.fps}};
      if(!p.native)video.height={ideal:p.height,max:p.height};
      stream = await navigator.mediaDevices.getDisplayMedia({video,audio:false});
      if (generation !== state.generation) { stream.getTracks().forEach(t => t.stop()); return; }
      await prepareCapture(stream,()=>generation===state.generation);
      if (generation !== state.generation) { stream.getTracks().forEach(t=>t.stop()); return; }
      await loadIce(); const result = await rpc('live_share', { ...roomArgs, p_start: true }); claimed = true;
      if (generation !== state.generation) { await rpc('live_share', { ...roomArgs, p_start: false }); stream.getTracks().forEach(t=>t.stop()); return; }
      for (const id of [...state.peers.keys()]) closePeer(id);
      state.appliedShareSettings=readShareSettings();state.stream = stream; state.epoch = result.epoch; state.publisher = state.client;
      const track = stream.getVideoTracks()[0];
      track.contentHint = mediaProfile().text ? 'text' : 'motion';
      if (mediaProfile().text && track.contentHint !== 'text') track.contentHint = 'detail';
      track.onended = () => stopSharing().catch(error => notice(error.message, true));
      $('screen').srcObject = stream; $('empty-screen').hidden = true; $('screen').play().catch(() => {});
      const settings = track.getSettings(); ui('video-status',`내 공유 화면 · ${settings.width || '?'}×${settings.height || '?'} · ${Math.round(settings.frameRate || 0)} fps (캡처)`);
      showCaptureStats();sizeVideo();notice('화면 공유를 시작했습니다. 방에 있는 다른 사람들이 볼 수 있습니다.'); refreshControls();
    } catch (error) {
      if (stream) stream.getTracks().forEach(t => t.stop());
      if (claimed) await rpc('live_share', { ...roomArgs, p_start: false }).catch(() => {});
      if (error.name !== 'NotAllowedError') throw error;
      notice('화면 선택을 취소했거나 공유 권한을 허용하지 않았습니다.');
    } finally { state.shareBusy = false; }
  }
  async function stopSharing() {
    stopTracks(); for (const id of [...state.peers.keys()]) closePeer(id); clearVideo();
    try { if (state.room) await rpc('live_share', { ...args(), p_start: false }); }
    finally { state.publisher = null; state.epoch = null; restoreSharePreferences(); refreshControls(); }
  }
  async function leave() {
    if (!state.room) return;
    const old = args(); cleanup(); screen('lobby');
    await rpc('live_leave_room', old).catch(() => {});
    await loadRooms();
  }
  let adminOffset = 0; let adminRoomOffset = 0; let adminRequest = 0; let adminRoomsRequest = 0; let adminMembersRequest=0;
  let auditRequest=0; let auditOffset=0;
  function dateLabel(value) { return value ? new Date(value).toLocaleString(window.CL_I18N?.language() || 'ko') : '—'; }
  function actionButton(text, handler, danger = false) {
    const button = document.createElement('button');button.type='button';setUiElement(button,text); if (danger) button.className = 'danger';
    button.addEventListener('click', async () => { button.disabled = true; try { await handler(); } catch (error) { notice(error.message,true); } finally { button.disabled = false; } });
    return button;
  }
  async function loadAdminUsers(offset = 0) {
    if (!state.isAdmin) return;
    const request = ++adminRequest;
    const data = await rpc('live_admin_list_users',{p_offset:offset,p_search:$('admin-search').value.trim()});
    if (request !== adminRequest || !state.isAdmin) return;
    adminOffset = data.offset; delete $('admin-users').dataset.uiText; $('admin-users').replaceChildren();
    for (const user of data.users) {
      const row = document.createElement('div'); row.className = 'admin-user-row';
      const info = document.createElement('div'); const name = document.createElement('strong'); name.textContent = user.nickname;
      const email = document.createElement('div'); email.textContent = user.email || '—';
      const meta = document.createElement('div'); meta.className = 'muted'; setUiElement(meta,`가입: ${dateLabel(user.created_at)} · 최근 로그인: ${dateLabel(user.last_sign_in_at)}`);
      const badge = document.createElement('span'); badge.className = 'status-badge'; setUiElement(badge,user.is_admin ? '관리자' : user.suspended ? '이용 정지' : '정상');
      info.append(name,email,meta,badge); row.append(info);
      if (!user.is_admin) row.append(actionButton(user.suspended ? '이용 정지 해제' : '이용 정지',async () => {
        if (!ask(`${user.email} 계정의 이용 상태를 변경할까요?`)) return;
        await rpc('live_admin_set_suspension',{p_user:user.id,p_suspended:!user.suspended});
        await loadAdminUsers(adminOffset); await loadAdminRooms(adminRoomOffset); $('admin-members-panel').hidden = true;
        notice(user.suspended ? '이용 정지를 해제했습니다.' : '이용 정지했습니다. 해당 회원은 현재 방에서도 퇴장됩니다.');
      },!user.suspended));
      $('admin-users').append(row);
    }
    if (!data.users.length) ui('admin-users','검색 결과가 없습니다.');
    ui('admin-page',`전체 ${data.total}명 · ${Math.floor(data.offset/50)+1}페이지`);
    $('admin-prev').disabled = data.offset===0; $('admin-next').disabled = !data.has_more;
  }
  async function loadAdminMembers(room) {
    const request=++adminMembersRequest;
    const users = await rpc('live_admin_room_members',{p_room:room.id});
    if (!state.isAdmin||request!==adminMembersRequest) return;
    ui('admin-members-title',`방 참여 회원: ${room.title}`);
    delete $('admin-room-members').dataset.uiText; $('admin-room-members').replaceChildren(); $('admin-members-panel').hidden = false;
    for (const user of users) {
      const row = document.createElement('div'); row.className = 'admin-user-row';
      const name = document.createElement('div'); setUiElement(name,`${user.nickname} · ${user.email} · ${user.connections}개 접속`); row.append(name);
      if (!user.is_admin) row.append(actionButton('강제 퇴장',async () => {
        if (!ask(`${user.email} 회원을 이 방에서 퇴장시킬까요?`)) return;
        await rpc('live_admin_kick',{p_room:room.id,p_user:user.user_id}); await loadAdminMembers(room); await loadAdminRooms(adminRoomOffset); notice('회원의 모든 해당 방 접속을 종료했습니다.');
      },true));
      $('admin-room-members').append(row);
    }
    if (!users.length) ui('admin-room-members','현재 접속한 회원이 없습니다.');
  }
  async function loadAdminRooms(offset = 0) {
    if (!state.isAdmin) return;
    const request = ++adminRoomsRequest; const data = await rpc('live_list_rooms',{p_offset:offset});
    if (request!==adminRoomsRequest || !state.isAdmin) return;
    adminRoomOffset = data.offset; delete $('admin-rooms').dataset.uiText; $('admin-rooms').replaceChildren();
    for (const room of data.rooms) {
      const row = document.createElement('div'); row.className = 'room-row'; const info = document.createElement('div');
      const title = document.createElement('strong'); title.textContent = room.title; const meta = document.createElement('span'); meta.className = 'muted'; setUiElement(meta,`${room.code} · ${room.member_count}/12명`);
      info.append(title,meta); const buttons = document.createElement('div'); buttons.className = 'actions';
      buttons.append(actionButton('참여 회원 보기',()=>loadAdminMembers(room)),actionButton('방 삭제',async () => {
        if (!ask(`「${room.title}」 방과 대화 기록을 삭제할까요?`)) return;
        await rpc('live_admin_delete_room',{p_room:room.id}); $('admin-members-panel').hidden=true; await loadAdminRooms(adminRoomOffset); notice('방을 삭제했습니다.');
      },true)); row.append(info,buttons); $('admin-rooms').append(row);
    }
    if (!data.rooms.length) ui('admin-rooms','만들어진 방이 없습니다.');
    ui('admin-rooms-page',`전체 ${data.total}개 · ${Math.floor(data.offset/50)+1}페이지`);
    $('admin-rooms-prev').disabled=data.offset===0; $('admin-rooms-next').disabled=!data.has_more;
  }
  let signupPolicy;
  function showSignupPolicy(policy) {
    signupPolicy=policy;
    state.signupAllowed=policy.configured&&!policy.paused;
    ui('signup-policy-status', !policy.configured ? '서버 설정에서 신규 회원가입이 닫혀 있습니다.'
      : policy.paused ? '신규 회원가입이 닫혀 있습니다. 기존 계정은 로그인할 수 있습니다.'
      : '신규 회원가입을 받고 있습니다.');
    $('signup-policy-toggle').hidden=!policy.configured;
    ui('signup-policy-toggle',policy.paused?'회원가입 다시 열기':'회원가입 닫기');
  }
  async function loadAdminSignupPolicy() {
    const user = state.user;
    const policy = await rpc('live_admin_signup_policy');
    if (state.user===user && state.isAdmin) showSignupPolicy(policy);
  }
  bind('signup-policy-toggle','click',async()=>{
    if (!signupPolicy?.configured || !state.isAdmin) return;
    const user = state.user;
    const policy=await rpc('live_admin_signup_policy',{p_paused:!signupPolicy.paused});
    if (state.user===user && state.isAdmin) { showSignupPolicy(policy); await loadAudit(); }
  });
  async function loadAdmin() { await Promise.all([loadAdminUsers(),loadAdminRooms(),loadAdminSignupPolicy(),loadAudit()]); }
  function renderAuthMode() {
    if (!state.signupAllowed) state.signup=false;
    $('signup-closed').hidden = state.signupAllowed || !!state.adminLogin;
    ui('auth-invite',state.signupAllowed
      ? '초대 링크로 접속했습니다. 로그인하거나 회원가입한 뒤 방 비밀번호를 입력하세요.'
      : '초대 링크로 접속했습니다. 기존 계정으로 로그인한 뒤 방 비밀번호를 입력하세요.');
    ui('auth-title',state.adminLogin ? '관리자 로그인' : state.signup ? '회원가입' : '로그인');
    ui('auth-description',state.adminLogin ? '운영자로 지정한 본인 계정으로 로그인하세요.' : '나만의 계정으로 시작하세요.');
    ui('auth-submit',state.signup ? '계정 만들기' : '로그인'); $('name-label').hidden = !state.signup;
    $('display-name').required = !!state.signup; $('password').autocomplete = state.signup ? 'new-password' : 'current-password';
    $('auth-toggle').hidden = !!state.adminLogin || !state.signupAllowed; ui('auth-toggle',state.signup ? '이미 계정이 있나요? 로그인' : '계정이 없나요? 회원가입');
    ui('admin-login-toggle',state.adminLogin ? '일반 로그인으로 돌아가기' : '관리자 로그인');
  }
  bind('admin-login-toggle','click',async () => { state.adminLogin=!state.adminLogin; state.signup=false; renderAuthMode(); notice(''); });
  bind('admin-button','click',async () => { if (state.room) await leave(); state.adminLogin=true; screen('admin'); await loadAdmin(); });
  bind('admin-back','click',async () => { state.adminLogin=false; screen('lobby'); await loadRooms(); });
  async function loadAudit(offset=0) {
    if (!state.isAdmin || !$('admin-audit').open) return;
    const request=++auditRequest; const user=state.user;
    const data=await rpc('live_admin_list_audit',{p_offset:offset});
    if(request!==auditRequest || state.user!==user || !state.isAdmin || !$('admin-audit').open) return;
    auditOffset=data.offset;
    const list=$('audit-entries');list.replaceChildren();
    const labels={'signup-pause':'신규 가입 닫기','signup-resume':'신규 가입 다시 열기',suspend:'이용 정지',
      unsuspend:'이용 정지 해제',kick:'방에서 퇴장','delete-room':'관리자가 방 삭제'};
    for(const entry of data.entries) {
      const row=document.createElement('div');row.className='audit-entry';
      const action=document.createElement('strong');setUiElement(action,labels[entry.action]||'관리자 작업');
      const time=document.createElement('time');time.dateTime=entry.created_at;time.textContent=dateLabel(entry.created_at);
      const names=document.createElement('span');
      names.textContent=[entry.actor,entry.target,entry.room].filter(Boolean).join(' · ');
      row.append(action,time,names);list.append(row);
    }
    if (!data.entries.length) { const empty=document.createElement('p');setUiElement(empty,'표시할 관리자 기록이 없습니다.');list.append(empty); }
    ui('audit-page','전체 기록 '+data.total+' · '+(Math.floor(auditOffset/25)+1));
    $('audit-prev').disabled=auditOffset===0;
    $('audit-next').disabled=!data.has_more;
  }
  $('admin-audit').addEventListener('toggle',()=>{ if ($('admin-audit').open) loadAudit().catch(e=>notice(e.message,true)); });
  bind('audit-refresh','click',()=>loadAudit());
  $('audit-prev').addEventListener('click',()=>loadAudit(Math.max(0,auditOffset-25)).catch(e=>notice(e.message,true)));
  $('audit-next').addEventListener('click',()=>loadAudit(auditOffset+25).catch(e=>notice(e.message,true)));
  bind('admin-search-form','submit',async () => loadAdminUsers());
  bind('admin-refresh-rooms','click',async () => loadAdminRooms());
  $('admin-prev').addEventListener('click',()=>loadAdminUsers(Math.max(0,adminOffset-50)).catch(e=>notice(e.message,true)));
  $('admin-next').addEventListener('click',()=>loadAdminUsers(adminOffset+50).catch(e=>notice(e.message,true)));
  $('admin-rooms-prev').addEventListener('click',()=>loadAdminRooms(Math.max(0,adminRoomOffset-50)).catch(e=>notice(e.message,true)));
  $('admin-rooms-next').addEventListener('click',()=>loadAdminRooms(adminRoomOffset+50).catch(e=>notice(e.message,true)));
  bind('profile-button','click',async () => { $('profile-nickname').value=displayName(); screen('profile'); });
  const backFromProfile = () => { screen(state.room?'room':state.adminLogin?'admin':'lobby'); if (!state.room&&!state.adminLogin) loadRooms(); };
  bind('profile-back','click',async () => backFromProfile());
  bind('profile-form','submit',async () => {
    const result=await rpc('live_set_nickname',{p_nickname:$('profile-nickname').value}); state.nickname=result.nickname; $('account').textContent=displayName(); backFromProfile(); notice('닉네임을 저장했습니다.');
  });
  bind('auth-toggle', 'click', async () => {
    if (!state.signupAllowed) return;
    state.signup = !state.signup; renderAuthMode(); notice('');
  });
  bind('auth-form','submit', async () => {
    const email = $('email').value.trim(); const password = $('password').value;
    if (state.signup) {
      const { data, error } = await state.db.auth.signUp({ email, password, options: { data: { display_name: $('display-name').value.trim().slice(0,24) }, emailRedirectTo: location.origin + location.pathname } });
      if (error) {
        if (/회원가입이 닫혀/.test(error.message)) { state.signupAllowed=false; renderAuthMode(); }
        throw error;
      }
      $('password').value = '';
      if (data.session) { state.signup=false; renderAuthMode(); await updateAccount(data.user); notice('가입되었습니다. 새 방을 만들거나 초대받은 방으로 들어가세요.'); }
      else notice('가입 확인 메일을 확인해 주세요. 메일의 링크를 누른 후 로그인하면 됩니다.');
    } else {
      const { data, error } = await state.db.auth.signInWithPassword({ email, password }); if (error) throw error;
      $('password').value = ''; notice(''); await updateAccount(data.user);
    }
  });
  bind('logout','click', async () => { await leave(); const { error } = await state.db.auth.signOut(); if (error) throw error; state.adminLogin=false; await updateAccount(null); renderAuthMode(); notice('로그아웃했습니다.'); });
  bind('create-form','submit', async () => enter(await rpc('live_create_room', { p_title: $('room-title').value.trim(), p_password: $('create-password').value, p_name: displayName(), p_client: state.client })));
  $('join-method').addEventListener('change', () => updateJoinMethod());
  function renderHandButton() {
    $('raise-hand').setAttribute('aria-pressed', String(state.handRaised));
    ui('raise-hand', state.handRaised ? '손 내리기' : '손들기');
  }
  bind('raise-hand','click', () => {
    if (!state.room) return;
    state.handRaised = !state.handRaised;
    renderHandButton();
    pollCallNow();
  });
  bind('clear-recent-rooms','click', () => {
    const key = recentRoomKey();
    if (key) localStorage.removeItem(key);
    renderRecentRooms();
    $('room-search').focus();
  });
  document.querySelectorAll('[data-room-jump]').forEach(button => {
    button.addEventListener('click', () => {
      const target = $(button.dataset.roomJump);
      target.focus({ preventScroll:true });
      target.scrollIntoView({ block:'start' });
    });
  });
  $('room-search').addEventListener('input', () => {
    directoryRequest++;
    clearTimeout(directoryTimer);
    directoryTimer = setTimeout(() => loadRooms(), 220);
  });
  $('rooms-own').addEventListener('change', () => {
    clearTimeout(directoryTimer);
    void loadRooms();
  });
  bind('refresh-rooms','click', async () => { clearTimeout(directoryTimer); await loadRooms(); });
  $('rooms-prev').addEventListener('click', () => loadRooms(Math.max(0,directoryOffset-50)));
  $('rooms-next').addEventListener('click', () => loadRooms(directoryOffset+50));
  $('join-form').addEventListener('input', clearJoinError);
  $('room-code').addEventListener('input', () => { $('join-invite').hidden = true; });
  bind('join-form','submit', async () => {
    const byName = $('join-method').value === 'name';
    clearJoinError();
    try {
      const room = await rpc(byName ? 'live_join_room_by_name' : 'live_join_room', {
        [byName ? 'p_room_name' : 'p_code']: $('room-code').value.trim(), p_password: $('join-password').value, p_name: displayName(), p_client: state.client,
      });
      await enter(room);
    } catch (error) {
      ui('join-error', error.message || '방에 들어가지 못했습니다. 다시 시도해 주세요.');
      $('join-error').hidden = false;
      if (/비밀번호/.test(error.message)) {
        $('join-password').setAttribute('aria-invalid', 'true');
        $('join-password').focus();
        $('join-password').select();
      }
    }
  });
  bind('leave','click', async()=>{if((state.stream||call.id||$('chat-text').value.trim())&&!ask('화면 공유, 통화 또는 작성 중인 메시지가 있습니다. 방에서 나갈까요?'))return;await leave();}); bind('share','click', share); bind('stop','click', stopSharing); bind('watch','click',async () => { state.watchPaused=false; state.watchAttempts=0; await watch(); });
  function renderRoomLock(room) {
    const locked=!!room?.join_locked;
    const button=$('room-lock');
    button.hidden=!room || room.owner_id!==state.user?.id;
    button.setAttribute('aria-pressed',String(locked));
    $('room-lock-badge').hidden=!locked;
    const text=locked?'새 입장 잠금 풀기':'새 입장 잠그기';
    if (button.dataset.uiText!==text) ui('room-lock',text);
  }
  bind('room-lock','click',async () => {
    if (!state.room || state.room.owner_id!==state.user?.id) return;
    const generation=state.generation;
    const result=await rpc('live_lock_room',{...args(),p_locked:!state.room.join_locked});
    if (generation!==state.generation) return;
    state.room.join_locked=result.join_locked;
    renderRoomLock(state.room);
    pollCallNow();
  });
  bind('close-room','click', async () => { if (!ask('이 방과 대화 기록을 삭제할까요? 모든 참여자가 나가게 됩니다.')) return; await rpc('live_close_room', { p_room: state.room.id }); cleanup(); screen('lobby'); await loadRooms(); notice('방을 삭제했습니다.'); });
  bind('copy-link','click', () => {
    const url = new URL(location.href);
    url.search = ''; url.hash = '';
    url.searchParams.set('room', state.room.code);
    $('invite-local-warning').hidden = !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    $('invite-link').value = url.href;
    $('invite-code').textContent = state.room.code;
    ui('invite-status', '');
    $('invite-dialog').showModal();
    $('invite-copy').focus();
  });
  bind('invite-copy','click', async () => {
    const input = $('invite-link');
    try {
      await navigator.clipboard.writeText(input.value);
      ui('invite-status', '초대 링크를 복사했습니다.');
    } catch {
      input.focus();
      input.select();
      ui('invite-status', '링크를 선택했습니다. Ctrl+C 또는 복사 메뉴로 복사하세요.');
    }
  });
  bind('invite-close','click', () => $('invite-dialog').close());
  bind('native-size','click',async()=>{nativeView=!nativeView;sizeVideo();});
  $('screen').addEventListener('loadedmetadata',sizeVideo);
  for (const event of ['loadeddata','resize','emptied','enterpictureinpicture','leavepictureinpicture']) {
    $('screen').addEventListener(event, refreshScreenPip);
  }
  bind('screen-pip','click',async () => {
    const video = $('screen');
    if (document.pictureInPictureElement === video) { await closeScreenPip(); return; }
    const stream = video.srcObject;
    if (!stream || !video.videoWidth || state.publisher === state.client) return;
    try {
      await video.requestPictureInPicture();
      if (video.srcObject !== stream) await closeScreenPip();
    } catch {
      notice('작은 창을 열 수 없습니다. 브라우저에서 허용되는지 확인하거나 전체 화면을 사용하세요.', true);
    } finally {
      refreshScreenPip();
    }
  });
  window.addEventListener('resize',sizeVideo);
  bind('preset-text','click',async()=>{$('resolution').value='native';$('fps').value='30';$('share-mode').value='text';$('quality-level').value='high';$('video-codec').value='auto';saveSharePreferences();notice('원본 해상도 · 글자 선명도 · 고화질 · 30fps로 설정했습니다.');});
  bind('preset-motion','click',async()=>{$('resolution').value='1080';$('fps').value='60';$('share-mode').value='motion';$('quality-level').value='high';$('video-codec').value='h264';saveSharePreferences();notice('1080p · 움직임 우선 · 고화질 · 60fps로 설정했습니다. 실제 성능에 따라 달라집니다.');});
  function setLowShareProfile() {
    $('resolution').value='720'; $('fps').value='15'; $('share-mode').value='text';
    $('quality-level').value='low';
  }
  bind('preset-low','click', () => {
    setLowShareProfile(); $('video-codec').value='auto'; saveSharePreferences();
    notice('느린 연결용으로 설정했습니다. 목표 720p · 15fps · 시청자당 최대 2 Mbps입니다.');
  });
  bind('share-reduce','click',async()=>{
    const stream=state.stream;
    const generation=state.generation;
    if (!stream || state.publisher!==state.client) return;
    const isCurrent=()=>state.generation===generation && state.stream===stream;
    setLowShareProfile();state.appliedShareSettings=readShareSettings();
    await prepareCapture(stream,isCurrent);
    if (!isCurrent()) return;
    const results=await Promise.all([...state.peers.values()]
      .filter(peer=>peer.pc.remoteDescription && peer.pc.signalingState!=='closed')
      .map(configureSender));
    if (!isCurrent()) return;
    refreshControls(); showCaptureStats();
    notice(results.includes(false)
      ? '일부 연결에 부하 줄이기 설정을 적용하지 못했습니다. 계속 끊기면 공유를 다시 시작하세요.'
      : '화면 공유를 유지하면서 느린 연결용 설정으로 변경했습니다.',results.includes(false));
  });
  bind('fullscreen','click', async () => { if ($('media-stage').requestFullscreen) await $('media-stage').requestFullscreen(); });
  bind('exit-fullscreen','click',async()=>{if(document.fullscreenElement)await document.exitFullscreen();});
  function connectionReport(){
    const peerStates = [...call.peers.values()].map(peer=>peer.pc.connectionState);
    return {call:{joined:!!call.id,microphone:!!callTrack('audio'),camera:!!callTrack('video'),
      connected:peerStates.filter(status=>status==='connected').length,
      pending:peerStates.filter(status=>status==='new'||status==='connecting').length,
      interrupted:peerStates.filter(status=>status==='failed'||status==='disconnected').length},
      version:'java-lan3',role:state.stream?'presenter':state.publisher?'viewer':'waiting',online:navigator.onLine,relayConfigured:!!cfg.useTurnFunction,connectionIssue:state.connectionIssue||null,oldClientDetected:!!state.oldClientNotice,
      capture:state.stream?.getVideoTracks()[0]?.getSettings()?(()=>{const s=state.stream.getVideoTracks()[0].getSettings();return {width:s.width,height:s.height,frameRate:s.frameRate,displaySurface:s.displaySurface};})():null,
      requested:state.stream?mediaProfile():null,
      browser:(navigator.userAgent.match(/(?:Edg|Chrome|Firefox|Version)\/[\d.]+/g)||[]).join(' '),
      video:{readyState:$('screen').readyState,width:$('screen').videoWidth,height:$('screen').videoHeight,paused:$('screen').paused},
      connections:[...state.peers.values()].map((peer,index)=>({number:index+1,connectionTag:peer.connectionId.slice(0,8),state:peer.pc.connectionState,ice:peer.pc.iceConnectionState,signaling:peer.pc.signalingState,gathering:peer.pc.iceGatheringState,localSdp:peer.pc.localDescription?.type||null,remoteSdp:peer.pc.remoteDescription?.type||null,candidatesSent:peer.candidatesSent,candidatesReceived:peer.candidatesReceived,queuedCandidates:peer.pendingIce.length,receivedVideo:peer.hasVideo,route:peer.route||'unknown',error:peer.lastError||null,qualityConfigured:!!peer.qualityConfigured})),
      statistics:$('quality-stats').textContent};
  }
  function renderConnectionHelp(){
    const report=connectionReport();const hints=[];
    const callHint = document.createElement('p');
    if (!call.id) {
      setUiElement(callHint, '통화에 참여하면 연결 상태를 확인할 수 있습니다. 기기 권한 없이도 듣기만 참여할 수 있습니다.');
    } else if (!report.online) {
      setUiElement(callHint, '네트워크에 다시 연결한 뒤 통화 다시 연결을 누르세요.');
    } else if ([...call.peers.values()].some(peer => peer.pc.connectionState === 'connected')) {
      setUiElement(callHint, '통화 연결이 확인되었습니다. 소리가 안 들리면 상대의 마이크와 내 스피커 설정을 확인하세요.');
    } else {
      setUiElement(callHint, '아직 연결된 통화 상대가 없습니다. 상대가 같은 방에서 통화에 참여했는지 확인하세요.');
    }
    $('call-help-status').replaceChildren(callHint);
    $('help-call-reconnect').hidden = !call.id;
    if(!report.online)hints.push('로컬 네트워크 연결이 끊겨 있습니다. 네트워크를 연결한 뒤 화면 다시 연결을 누르세요.');
    if(report.oldClientDetected)hints.push('참여자 간 코드 버전이 다릅니다. 공유자와 시청자 모두 Ctrl+Shift+R을 누르세요.');
    if(report.connectionIssue==='relay-config')hints.push('중계 설정을 불러오지 못했습니다. 운영자가 Supabase의 ice-config 배포와 Secrets 설정을 확인해야 합니다.');
    if(report.role==='waiting')hints.push('현재 방에서 화면 공유가 시작되지 않았습니다. 공유자가 화면 공유 시작을 눌러 화면을 선택해야 합니다.');
    if(report.role==='presenter'&&!report.connections.length)hints.push('아직 시청 연결 요청이 없습니다. 시청자가 같은 방에 들어와 화면 다시 연결을 눌러 주세요.');
    if(report.connections.some(p=>!p.localSdp||!p.remoteSdp))hints.push('화면 연결 정보 교환이 아직 완료되지 않았습니다. 두 PC를 새로고침한 뒤 공유를 다시 시작해 보세요.');
    if(report.connections.some(p=>p.localSdp&&p.remoteSdp&&!p.receivedVideo&&['new','checking','failed','disconnected'].includes(p.ice||p.state)))hints.push('연결 정보는 있지만 영상 통신 경로가 아직 연결되지 않았습니다. 네트워크 담당자에게 브라우저 통신 허용과 PC 간 연결 차단 여부를 확인하세요.');
    if(report.role==='viewer'&&report.connections.some(p=>p.state==='connected'&&!p.receivedVideo))hints.push('연결은 됐지만 영상 프레임을 받지 못했습니다. 재생 다시 시도를 누르고, 공유자는 공유할 화면이 정상인지 확인한 뒤 다시 공유하세요.');
    if(report.role==='viewer'&&report.video.paused)hints.push('재생이 일시 정지되어 있습니다. 재생 다시 시도 버튼을 누르세요.');
    if(report.role==='viewer'&&report.connections.some(p=>p.receivedVideo))hints.push('영상 프레임을 받은 기록은 있습니다. 화면이 흐리거나 멈추면 실제 송수신 해상도와 네트워크·PC 성능 제한 표시를 확인하세요.');
    if(!hints.length)hints.push('현재 정보만으로 원인을 확정할 수 없습니다. 아래 순서로 확인하고 양쪽 PC의 연결 진단을 복사해 주세요.');
    $('connection-hints').replaceChildren();for(const text of hints){const p=document.createElement('p');setUiElement(p,text);$('connection-hints').append(p);}
    $('help-reconnect').hidden=report.role!=='viewer';$('help-play').hidden=report.role!=='viewer';
  }
  bind('copy-diagnostics','click',async()=>{
    const generation = state.generation;
    const report=JSON.stringify(connectionReport(),null,2);
    try {
      await navigator.clipboard.writeText(report);
      if (generation !== state.generation) return;
      notice('화면과 통화 연결 진단을 복사했습니다.');
    } catch {
      if (generation !== state.generation) return;
      showConnectionHelp();
      $('manual-diagnostics').hidden = false;
      const field = $('diagnostics-text');
      field.value = report;
      field.focus(); field.select();
      notice('진단을 선택했습니다. Ctrl+C 또는 복사 메뉴로 복사하세요.');
    }
  });
  function showConnectionHelp() {
    $('connection-help').open = true;
    renderConnectionHelp();
    $('connection-help-title').focus();
    $('connection-help-title').scrollIntoView({ block:'nearest' });
  }
  bind('show-connection-help', 'click', showConnectionHelp);
  bind('call-help', 'click', showConnectionHelp);
  bind('help-call-reconnect', 'click', () => { reconnectCall(); renderConnectionHelp(); });
  $('connection-help').addEventListener('toggle',()=>{if($('connection-help').open)renderConnectionHelp();});
  bind('help-recheck','click',async()=>renderConnectionHelp());
  bind('help-play','click',async()=>{await $('screen').play();notice('재생을 다시 요청했습니다. 계속 보이지 않으면 화면 다시 연결을 눌러 주세요.');});
  bind('help-reconnect','click',async()=>{state.watchPaused=false;state.watchAttempts=0;await watch();renderConnectionHelp();});
  $('chat-text').addEventListener('input',saveDraft); $('as-code').addEventListener('change',saveDraft);
  $('chat-search').addEventListener('input',filterChat);
  $('messages').addEventListener('scroll',()=>{const panel=$('messages');if(panel.scrollHeight-panel.scrollTop-panel.clientHeight<60){chatUnread=0;updateUnread();}});
  bind('new-messages','click',async()=>{$('messages').scrollTop=$('messages').scrollHeight;chatUnread=0;updateUnread();});
  $('chat-font').addEventListener('change',()=>{const size=['13','15','18'].includes($('chat-font').value)?$('chat-font').value:'15';$('messages').style.setProperty('--chat-font-size',size+'px');try{localStorage.setItem('classroom-font',size);}catch{}});
  try{const size=localStorage.getItem('classroom-font');if(['13','15','18'].includes(size)){$('chat-font').value=size;$('messages').style.setProperty('--chat-font-size',size+'px');}}catch{}
  bind('older-chat','click',async()=>{
    const generation=state.generation,revision=state.chatRevision;const before=cachedMessages.size?Math.min(...cachedMessages.keys()):Number.MAX_SAFE_INTEGER;
    const data=await rpc('live_chat_history',{...args(),p_before:before});if(generation!==state.generation||revision!==state.chatRevision)return;
    renderMessages(data,true);if(!data.length)notice('더 이전 대화가 없습니다.');
  });
  let fullSearchVersion = 0;
  let fullSearchCursor;
  let fullSearchTerm;
  let fullSearchKind;
  function resetFullSearch() {
    fullSearchVersion++;
    fullSearchCursor = null;
    fullSearchTerm = '';
    fullSearchKind = 'all';
    $('chat-search-more').hidden = true;
    $('chat-search-results').replaceChildren();
    ui('chat-search-status','');
  }
  async function searchSavedMessages(append=false) {
    const query = append ? fullSearchTerm : $('chat-query').value.trim();
    if (!state.room || !query || (append && fullSearchCursor==null)) return;
    if (!append) resetFullSearch();
    fullSearchTerm = query;
    if (!append) fullSearchKind=$('chat-search-kind').value;
    const ticket = ++fullSearchVersion;
    const generation = state.generation;
    const isCurrent = () => ticket === fullSearchVersion &&
      generation === state.generation && $('chat-search-dialog').open;
    ui('chat-search-status','보관된 대화를 검색하는 중입니다.');
    try {
      const data = await rpc('live_search_messages',{...args(),p_query:query,p_kind:fullSearchKind,p_before:append?fullSearchCursor:null});
      if (!isCurrent()) return;
      for (const message of data.messages) {
        const result = document.createElement('article');result.className='chat-search-result';
        const label = document.createElement('strong');
        label.textContent = message.display_name + ' · ' + dateLabel(message.created_at);
        const body = document.createElement('pre');body.textContent=message.body;
        const copy=actionButton(message.is_code?'코드 복사':'메시지 복사',()=>copyMessageText(message.body,'chat-search-status'));
        result.append(label,body,copy);if(message.user_id===state.user?.id||canModerateChat())result.append(actionButton('메시지 삭제',()=>deleteChat(message),true));
        $('chat-search-results').append(result);
      }
      fullSearchCursor = data.has_more ? Number(data.messages.at(-1).id) : null;
      $('chat-search-more').hidden = fullSearchCursor==null;
      ui('chat-search-status',data.messages.length
        ? '검색 결과를 최신순으로 표시합니다.'
        : append ? '추가 검색 결과가 없습니다.' : '검색어와 일치하는 대화가 없습니다.');
    } catch(error) {
      if (isCurrent()) ui('chat-search-status',error.message || '대화를 검색하지 못했습니다.');
    }
  }
  bind('search-all-chat','click',()=>{
    resetFullSearch();
    $('chat-query').value=$('chat-search').value;
    $('chat-search-kind').value='all';
    $('chat-search-dialog').showModal();
    $('chat-query').focus();
    if ($('chat-query').value.trim()) void searchSavedMessages();
  });
  bind('chat-search-form','submit',()=>searchSavedMessages());
  bind('chat-search-more','click',()=>searchSavedMessages(true));
  bind('chat-search-close','click',()=>$('chat-search-dialog').close());
  bind('message-copy-close','click',()=>$('message-copy-dialog').close());
  $('message-copy-dialog').addEventListener('close',()=>{
    if (!$('message-copy-dialog').open) $('message-copy-text').value='';
  });
  $('chat-search-dialog').addEventListener('close',()=>{
    if (!$('chat-search-dialog').open) resetFullSearch();
  });
  let chatExportTicket = 0;
  let chatExportUrl;
  let chatExportText = '';
  function resetChatExport() {
    chatExportTicket++;
    $('chat-export-file').hidden = true;
    $('chat-export-copy').hidden = true;
    $('chat-export-manual').hidden = true;
    $('chat-export-text').value = '';
    chatExportText = '';
    $('chat-export-file').removeAttribute('href');
    if (chatExportUrl) {
      const url = chatExportUrl;
      chatExportUrl = null;
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  }
  $('chat-export-dialog').addEventListener('close', () => {
    if (!$('chat-export-dialog').open) resetChatExport();
  });
  bind('close-chat-export', 'click', () => $('chat-export-dialog').close());
  bind('chat-export-copy', 'click', async () => {
    if (!chatExportText) return;
    const ticket = chatExportTicket;
    try {
      await navigator.clipboard.writeText(chatExportText);
      if (ticket === chatExportTicket && $('chat-export-dialog').open) {
        ui('chat-export-status', '대화를 복사했습니다.');
      }
    } catch {
      if (ticket !== chatExportTicket || !$('chat-export-dialog').open) return;
      $('chat-export-manual').hidden = false;
      const area = $('chat-export-text');
      area.value = chatExportText;
      area.focus(); area.select();
      ui('chat-export-status', '대화를 선택했습니다. Ctrl+C 또는 복사 메뉴로 복사하세요.');
    }
  });
  bind('export-chat','click',async()=>{
    const generation = state.generation;
    const room = state.room;
    if (!room) return;
    resetChatExport();
    const ticket = chatExportTicket;
    const roomArgs = args();
    const pages = [];
    let before = Number.MAX_SAFE_INTEGER;
    const isCurrent = () => ticket === chatExportTicket &&
      generation === state.generation && $('chat-export-dialog').open;
    $('chat-export-dialog').showModal();
    ui('chat-export-status', '서버에 보관된 대화를 불러오는 중입니다.');
    try {
      // The server keeps at most 1,000 messages and returns 50 per page.
      for (let page = 0; page < 20; page++) {
        const messages = await rpc('live_chat_history', { ...roomArgs, p_before: before });
        if (!isCurrent()) return;
        if (!messages.length) break;
        pages.unshift(messages);
        if (messages.length < 50) break;
        before = Number(messages[0].id);
      }
      if (!pages.length) { ui('chat-export-status', '저장할 대화가 없습니다.'); return; }
      const lines = [room.title, 'Classroom Live', ...pages.flat().map(message =>
        '[' + dateLabel(message.created_at) + '] ' + message.display_name + '\n' + message.body + '\n')];
      chatExportText = lines.join('\n');
      chatExportUrl = URL.createObjectURL(new Blob(['\uFEFF', chatExportText], { type:'text/plain;charset=utf-8' }));
      const link = $('chat-export-file');
      link.href = chatExportUrl;
      link.download = 'classroom-' + room.code + '.txt';
      link.hidden = false;
      $('chat-export-copy').hidden = false;
      ui('chat-export-status', '대화가 준비됐습니다. TXT 파일로 내려받거나 복사할 수 있습니다.');
    } catch {
      if (isCurrent()) ui('chat-export-status', '대화를 불러오지 못했습니다. 닫은 뒤 다시 시도해 주세요.');
    }
  });
  bind('shortcuts','click',async()=>{$('shortcuts-dialog').showModal();});bind('close-shortcuts','click',async()=>{$('shortcuts-dialog').close();});
  document.addEventListener('keydown',event=>{if(!state.room||$('room').hidden||document.querySelector('dialog[open]'))return;if(event.ctrlKey&&event.key.toLowerCase()==='k'){event.preventDefault();$('chat-search').focus();}else if(event.altKey&&event.key.toLowerCase()==='m'){event.preventDefault();$('chat-text').focus();}else if(event.key==='Escape'&&document.activeElement===$('chat-search')){$('chat-search').value='';filterChat();}});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){tabUnread=0;updateTabTitle();}});
  $('room-code').addEventListener('paste',event=>{if($('join-method').value!=='code')return;const text=event.clipboardData?.getData('text')||'';try{const code=new URL(text.trim()).searchParams.get('room');if(/^[A-Fa-f0-9]{12}$/.test(code||'')){event.preventDefault();$('room-code').value=code.toUpperCase();clearJoinError();$('join-invite').hidden=false;$('join-password').focus();}}catch{}});
  const chatSendMode = $('chat-send-mode');
  function updateChatSendMode() {
    ui('chat-send-hint', chatSendMode.value==='modifier'
      ? 'Ctrl+Enter 또는 ⌘+Enter: 전송 · Enter: 줄바꿈'
      : 'Enter: 전송 · Shift+Enter: 줄바꿈');
  }
  try {
    if (localStorage.getItem('classroom-chat-send')==='modifier') chatSendMode.value='modifier';
  } catch {}
  chatSendMode.addEventListener('change',()=>{
    try { localStorage.setItem('classroom-chat-send',chatSendMode.value); } catch {}
    updateChatSendMode();
  });
  updateChatSendMode();
  let composingChat = false;
  let sendingChat = false;
  $('chat-text').addEventListener('compositionstart', () => { composingChat = true; });
  $('chat-text').addEventListener('compositionend', () => { composingChat = false; });
  $('chat-text').addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing || composingChat || event.keyCode === 229) return;
    if (chatSendMode.value==='modifier' && !event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    if (!event.repeat && !sendingChat) $('chat-form').requestSubmit();
  });
  bind('chat-unpin','click',()=>changePinnedMessage(0));
  bind('chat-reply-cancel','click',()=>{setChatReply(null);$('chat-text').focus();});
  bind('chat-form','submit', async () => {
    const draft = $('chat-text').value;
    if (sendingChat || !draft.trim()) return;
    const code = $('as-code').checked;
    const generation=state.generation;
    sendingChat = true;
    const reply = chatReply;
    const button = $('chat-submit'); button.disabled = true;
    try {
      await rpc('live_send_message', { ...args(), p_body: code ? draft : draft.trim(), p_is_code: code, p_reply_to:reply });
      if(generation!==state.generation)return;
      // Keep anything the user started typing while this request was in flight.
      if ($('chat-text').value === draft) $('chat-text').value = '';
      if (chatReply === reply) setChatReply(null);
      saveDraft();
      notice('');
    } finally { sendingChat = false; button.disabled = false; }
  });
  window.addEventListener('offline', () => { ui('connection-status','오프라인');$('connection-status').classList.add('offline');notice('로컬 네트워크 연결이 끊겼습니다. 연결되면 자동으로 다시 시도합니다.', true); });
  bind('call-join', 'click', openCallSetup);
  bind('call-settings', 'click', openCallSetup);
  callQualitySelect.addEventListener('change',()=>{void changeCallQuality();});
  bind('call-speaker-test', 'click', playSpeakerTest);
  bind('call-cancel', 'click', closeCallSetup);
  $('call-setup').addEventListener('cancel', event => { event.preventDefault(); closeCallSetup(); });
  bind('call-confirm', 'click', confirmCall);
  bind('call-reconnect', 'click', reconnectCall);
  bind('call-leave', 'click', () => { endCall(); pollCallNow(); $('call-join').focus(); });
  for (const [kind, id] of [['audio','call-mic'],['video','call-camera']]) {
    for (const button of [id, 'call-preview-' + kind]) {
      bind(button, 'click', () => changeCallTrack(kind, !callTrack(kind)));
    }
    bind('call-' + kind + '-device', 'change', async () => {
      const selection = $('call-'+kind+'-device').value;
      if (!callTrack(kind) || await changeCallTrack(kind,true,false)) saveDevice(kind,selection);
    });
  }
  bind('call-play', 'click', async () => {
    const results = await Promise.allSettled([...call.peers.values()]
      .filter(peer => peer.video.srcObject).map(peer => peer.video.play()));
    $('call-play').hidden = results.every(result => result.status === 'fulfilled');
  });
  window.addEventListener('online',()=>{notice('로컬 네트워크 연결이 돌아왔습니다. 다시 연결하고 있어요.');if(state.room&&!state.polling){clearTimeout(state.timer);poll(state.generation);}});
  window.addEventListener('beforeunload',event=>{saveDraft();if(state.stream||$('chat-text').value.trim()){event.preventDefault();event.returnValue='';}});
  window.addEventListener('pagehide', () => { void closeScreenPip(); endCall(); stopTracks(); for (const id of [...state.peers.keys()]) closePeer(id); });
  async function init() {
    if (!window.isSecureContext) { screen('setup'); notice('화면 공유를 위해 HTTPS와 서버 인증서 등록이 필요합니다. 접속 도움말을 확인하세요.',true); return; }
    state.db = window.CLASSROOM_LOCAL;
    const { data, error } = await state.db.auth.getSession(); if (error) throw error;
    state.signupAllowed = data.signup_allowed !== false;
    renderAuthMode();
    const saved = sessionStorage.getItem('live-room'); await updateAccount(data.session?.user || null);
    const authUpdate = async user => { try { await updateAccount(user,true); } catch(error) { cleanup(); await state.db.auth.signOut(); await updateAccount(null); notice(error.message,true); } };
    state.db.auth.onAuthStateChange((event, session) => { if (event === 'SIGNED_OUT') setTimeout(() => authUpdate(null), 0); else if (session?.user) setTimeout(() => authUpdate(session.user), 0); });
    if (saved && state.user) {
      try {
        const room = JSON.parse(saved);
        const code = inviteCode();
        if (room.id && (!code || room.code === code)) await enter({ room_id: room.id, code: room.code });
        else if (room.id) {
          sessionStorage.removeItem('live-room');
          await rpc('live_leave_room', { p_room: room.id, p_client: state.client }).catch(() => {});
          await loadRooms();
        }
      } catch { cleanup(); screen('lobby'); prepareInvite(); }
    }
    if (!cfg.useTurnFunction) ui('quality-note','원본 해상도는 선택한 화면의 실제 크기를 사용합니다. 전송 품질은 공유 PC에서 설정하세요. 상한을 높여도 실제 속도·화질은 PC와 네트워크에 따라 달라집니다.');
  }
  window.addEventListener('classroom-language',()=>{renderAuthMode();updateJoinMethod(false);updateUnread();filterChat();if(state.room)updateMediaStats();else if(!$('admin').hidden&&state.isAdmin)loadAdmin().catch(e=>notice(e.message,true));else if(!$('lobby').hidden&&state.user)loadRooms();});
  // Focusing a person reuses the existing receive stream, muted here to avoid duplicate audio.
  let focusedCallId=null;
  function clearFocusedCall(returnFocus=false) {
    const source=callTiles.get(focusedCallId);focusedCallId=null;
    $('call-focus').hidden=true;$('call-focus-video').srcObject=null;
    $('media-stage').classList.remove('has-focus','focus-priority');
    $('call-focus-size').setAttribute('aria-pressed','false');
    ui('call-focus-size','선택 영상 더 크게');
    for(const tile of callTiles.values()){tile.tile.classList.remove('is-focused');tile.zoom.setAttribute('aria-pressed','false');}
    if(returnFocus&&source?.zoom.isConnected)source.zoom.focus();
  }
  function refreshFocusedCall() {
    for(const [id,tile] of callTiles){
      const available=!tile.video.hidden&&(tile.video.srcObject?.getVideoTracks?.()||[]).some(t=>t.readyState!=='ended');
      tile.zoom.disabled=!available;tile.tile.classList.toggle('is-focused',id===focusedCallId);tile.zoom.setAttribute('aria-pressed',String(id===focusedCallId));tile.label.title=tile.label.textContent;
    }
    const source=callTiles.get(focusedCallId);if(!source){if(focusedCallId)clearFocusedCall();return;}
    $('call-focus').hidden=false;$('media-stage').classList.add('has-focus');
    $('call-focus-name').textContent=source.label.textContent;
    const video=$('call-focus-video');video.muted=true;
    if(video.srcObject!==source.video.srcObject){video.srcObject=source.video.srcObject;if(video.srcObject)video.play().catch(()=>{});}
    video.hidden=source.zoom.disabled;$('call-focus-empty').hidden=!video.hidden;
  }
  bind('call-focus-close','click',()=>clearFocusedCall(true));
  bind('call-focus-size','click',()=>{const large=$('media-stage').classList.toggle('focus-priority');$('call-focus-size').setAttribute('aria-pressed',String(large));ui('call-focus-size',large?'공유 화면 더 크게':'선택 영상 더 크게');});

  const readShareSettings=()=>Object.fromEntries(sharePreferenceIds.map(id=>[id,$(id).value]));
  let shareDialogBefore=null,shareDialogApplied=false;
  bind('share-settings-open','click',()=>{
    if(state.shareBusy)return;
    shareDialogBefore=readShareSettings();shareDialogApplied=false;
    ui('share-settings-status','공유 중에도 화질·프레임·전송 품질을 적용할 수 있습니다. 코덱은 다음 공유 연결부터 적용합니다.');
    $('share-settings').showModal();refreshControls();$('share-mode').focus();
  });
  bind('share-settings-close','click',()=>$('share-settings').close());
  $('share-settings').addEventListener('cancel',event=>{if(state.shareBusy)event.preventDefault();});
  $('share-settings').addEventListener('close',()=>{
    if(!shareDialogApplied&&shareDialogBefore)for(const [id,value]of Object.entries(shareDialogBefore))$(id).value=value;
    shareDialogBefore=null;refreshControls();if(state.room)$('share-settings-open').focus();
  });
  bind('share-settings-apply','click',async()=>{
    if(state.shareBusy)return;
    const stream=state.stream,generation=state.generation,previous=state.appliedShareSettings&&{...state.appliedShareSettings};
    const current=()=>generation===state.generation&&state.stream===stream;
    const chosen=readShareSettings();state.shareBusy=true;$('share-settings-close').disabled=true;
    try{
      if(stream&&state.publisher===state.client){
        state.appliedShareSettings={...chosen,'video-codec':previous?.['video-codec']||chosen['video-codec']};
        await prepareCapture(stream,current,true);if(!current())return;
        const results=await Promise.all([...state.peers.values()].filter(p=>p.pc.remoteDescription&&p.pc.signalingState!=='closed').map(configureSender));
        if(!current())return;if(results.includes(false))throw Error('일부 연결에 설정을 적용하지 못했습니다.');
      }
      saveSharePreferences(true);shareDialogApplied=true;$('share-settings').close();showCaptureStats();
      notice(stream?'화면 공유와 통화를 유지하면서 설정을 적용했습니다. 코덱 변경은 다음 공유부터 적용합니다.':'화면공유 설정을 저장했습니다.');
    }catch(error){
      if(current()){
        state.appliedShareSettings=previous;
        if(shareDialogBefore)for(const [id,value]of Object.entries(shareDialogBefore))$(id).value=value;
        if(stream){await prepareCapture(stream,current);await Promise.all([...state.peers.values()].filter(p=>p.pc.remoteDescription&&p.pc.signalingState!=='closed').map(configureSender));}
        ui('share-settings-status','설정을 적용하지 못했습니다. 기존 설정으로 돌아갑니다. '+error.message);
      }
    }finally{if(generation===state.generation){state.shareBusy=false;$('share-settings-close').disabled=false;refreshControls();}}
  });

  function canModerateChat(){return Boolean(state.isAdmin||state.room?.owner_id===state.user?.id);}
  function resetVisibleChat(){
    cachedMessages.clear();$('messages').replaceChildren();state.message=0;chatUnread=0;tabUnread=0;updateUnread();
    setChatReply(null);renderPinnedMessage(null);resetFullSearch();resetChatExport();
    for(const id of ['chat-search-dialog','chat-export-dialog','message-copy-dialog'])if($(id).open)$(id).close();
    $('message-copy-text').value='';
  }
  async function deleteChat(message,all=false){
    if(!state.room||!ask(all?'이 방의 대화 기록을 모두 삭제할까요? 되돌릴 수 없습니다.':'이 메시지를 삭제할까요? 되돌릴 수 없습니다.'))return;
    const generation=state.generation;
    const result=await rpc(all?'live_clear_messages':'live_delete_message',{...args(),...(all?{}:{p_message:Number(message.id)})});
    if(generation!==state.generation)return;
    state.chatRevision=Math.max(Number(state.chatRevision||0),Number(result.chat_revision));resetVisibleChat();pollCallNow();notice(all?'이 방의 대화를 비웠습니다.':'메시지를 삭제했습니다.');
  }
  bind('clear-chat','click',()=>deleteChat(null,true));

  let fileController=null,fileSignature='';
  const fileSize=bytes=>bytes>=1048576?(bytes/1048576).toFixed(1)+' MB':bytes>=1024?(bytes/1024).toFixed(1)+' KB':bytes+' B';
  function resetRoomFiles(){fileController?.abort();fileController=null;fileSignature='';$('file-input').value='';$('file-input').disabled=false;$('file-send').disabled=true;$('file-cancel').hidden=true;$('file-status').textContent='';$('file-list').replaceChildren();$('file-count').textContent='0개';}
  function renderRoomFiles(files){
    const signature=JSON.stringify(files);if(signature===fileSignature)return;fileSignature=signature;
    const list=$('file-list');list.replaceChildren();$('file-count').textContent=files.length+'개';
    for(const file of [...files].reverse()){
      const row=document.createElement('article');row.className='file-row';row.dataset.fileId=file.id;
      const info=document.createElement('div');info.className='file-info';const name=document.createElement('strong');name.textContent=file.name;
      const details=document.createElement('p');details.textContent=[fileSize(Number(file.size)),file.uploader,dateLabel(file.created_at)].join(' · ');info.append(name,details);
      const actions=document.createElement('div');actions.className='file-actions';const link=document.createElement('a');link.className='file-download';setUiElement(link,'다운로드');link.download=file.name;
      link.href='/api/files/download?'+new URLSearchParams({room:state.room.id,client:state.client,file:file.id});actions.append(link);
      if(file.can_delete)actions.append(actionButton('파일 삭제',async()=>{if(!ask('이 파일을 삭제할까요?'))return;const generation=state.generation;await rpc('live_delete_file',{...args(),p_file:file.id});if(generation===state.generation)pollCallNow();},true));
      row.append(info,actions);list.append(row);
    }
    if(!files.length){const empty=document.createElement('p');empty.className='muted';setUiElement(empty,'아직 전송한 파일이 없습니다.');list.append(empty);}
  }
  $('file-input').addEventListener('change',()=>{
    const file=$('file-input').files[0];$('file-send').disabled=!file||Boolean(fileController)||file.size>20*1024*1024;
    ui('file-status',file?(file.size>20*1024*1024?'파일은 하나당 20MB까지 보낼 수 있습니다.':file.name+' · '+fileSize(file.size)):'');
  });
  bind('file-cancel','click',()=>fileController?.abort());
  bind('file-form','submit',async()=>{
    const file=$('file-input').files[0];if(!file||!state.room||fileController)return;
    if(file.size>20*1024*1024)throw Error('파일은 하나당 20MB까지 보낼 수 있습니다.');
    const generation=state.generation,controller=new AbortController();fileController=controller;
    const timeout=setTimeout(()=>controller.abort(),120000);
    $('file-send').disabled=true;$('file-input').disabled=true;$('file-cancel').hidden=false;ui('file-status','파일을 전송하고 있습니다… '+file.name);
    try{
      const response=await fetch('/api/files/upload?'+new URLSearchParams({room:state.room.id,client:state.client}),{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/octet-stream','X-Classroom-Request':'1','X-File-Name':encodeURIComponent(file.name)},body:file,signal:controller.signal});
      const result=await response.json();if(!response.ok||result.error)throw Error(result.error||'파일 전송에 실패했습니다.');
      if(generation!==state.generation)return;
      $('file-input').value='';ui('file-status','전송했습니다. 방 참여자가 아래 목록에서 받을 수 있습니다.');pollCallNow();
    }catch(error){if(generation===state.generation){ui('file-status',controller.signal.aborted?'전송을 중단했습니다. 완료 여부는 아래 목록을 확인하세요.':error.message||'파일을 보내지 못했습니다.');pollCallNow();}}
    finally{clearTimeout(timeout);if(fileController===controller){fileController=null;$('file-input').disabled=false;$('file-send').disabled=!$('file-input').files.length;$('file-cancel').hidden=true;}}
  });

  init().catch(error => { screen('auth'); notice(error.message, true); });
})();
