/* Static portfolio demo. No accounts, network requests or actual screen capture. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const menu = $('main-nav'), menuButton = $('menu-toggle');
  menuButton.addEventListener('click', () => {
    const open = menuButton.getAttribute('aria-expanded') !== 'true';
    menuButton.setAttribute('aria-expanded', String(open)); menu.classList.toggle('is-open', open);
    menuButton.setAttribute('aria-label', open ? '메뉴 닫기' : '메뉴 열기');
  });
  menu.querySelectorAll('a').forEach(a => a.addEventListener('click', () => {menu.classList.remove('is-open');menuButton.setAttribute('aria-expanded','false');menuButton.setAttribute('aria-label','메뉴 열기');}));
  document.addEventListener('keydown', e => {if(e.key==='Escape'&&menu.classList.contains('is-open')){menu.classList.remove('is-open');menuButton.setAttribute('aria-expanded','false');menuButton.setAttribute('aria-label','메뉴 열기');menuButton.focus();}});
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) {menu.querySelectorAll('[aria-current]').forEach(a=>a.removeAttribute('aria-current'));menu.querySelector(`a[href="#${entry.target.id}"]`)?.setAttribute('aria-current','location');}
    }, {rootMargin:'-15% 0px -60% 0px'});
    document.querySelectorAll('main section[id]').forEach(section=>observer.observe(section));
  }
  const dialog=$('image-dialog');
  document.querySelectorAll('[data-open-image]').forEach(button=>button.addEventListener('click',()=>{dialog.showModal();document.body.classList.add('dialog-open');}));
  dialog.addEventListener('close',()=>document.body.classList.remove('dialog-open'));
  $('close-image').addEventListener('click',()=>dialog.close());
  dialog.addEventListener('click',e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();}});
  const steps = [
    {title:'비밀번호 방',description:'이름이나 초대 코드와 비밀번호로 협업 공간에 입장합니다. 실제 서비스는 방마다 공유자를 포함해 최대 8개 접속을 허용합니다.'},
    {title:'코드 채팅',description:'코드의 줄바꿈을 유지해 보내고 대화를 검색·복사·저장할 수 있습니다. 대화창에 예시 메시지를 직접 입력해 보세요.'},
    {title:'화면 공유',description:'팀 발표·코드 리뷰·업무 현황을 선택하고 예시 공유를 시작하세요. 다음 내용과 시청자 시점을 확인하면서 공유 흐름을 살펴볼 수 있습니다. 실제 앱의 공유 대상은 브라우저의 화면 선택 창에서 고릅니다.'},
    {title:'관리자 운영',description:'관리자는 회원의 이용 정지·복구, 방 참여자 퇴장과 방 삭제를 할 수 있습니다. 예시 버튼은 이 페이지의 표시 상태만 바꿉니다.'},
    {title:'화상 통화',description:'기기를 선택하고 듣기만 참여하거나 카메라·마이크를 켜는 과정을 체험하세요. 합성 참여자의 발언 전환, 상대 음소거, 공유와 통화의 독립적인 종료도 확인할 수 있습니다.'}
  ];
  function activateStep(index, focus=false) {
    document.querySelectorAll('[data-step]').forEach((button,i)=>{button.setAttribute('aria-selected',String(i===index));button.tabIndex=i===index?0:-1;if(i===index&&focus)button.focus();});
    document.querySelectorAll('[data-demo-pane]').forEach((pane,i)=>pane.hidden=i!==index);
    $('demo-title').textContent=steps[index].title;$('demo-description').textContent=steps[index].description;
    $('demo-room-label').textContent=index===3?'회원 및 방 관리':'코드 리뷰 · 예시 방';
    document.querySelector('.demo-layout').classList.toggle('media-demo',index===2||index===4);
  }
  const tabs=[...document.querySelectorAll('[data-step]')];
  tabs.forEach((button,i)=>{button.addEventListener('click',()=>activateStep(i));button.addEventListener('keydown',e=>{let next;if(e.key==='ArrowRight')next=(i+1)%tabs.length;else if(e.key==='ArrowLeft')next=(i+tabs.length-1)%tabs.length;else if(e.key==='Home')next=0;else if(e.key==='End')next=tabs.length-1;if(next!==undefined){e.preventDefault();activateStep(next,true);}});});
  function setPreset(button) {
    document.querySelectorAll('[data-preset]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
    const presets={text:'글자 프리셋 예시: 원본 해상도 · 30fps · 해상도 유지 우선',motion:'움직임 프리셋 예시: 1080p · 60fps · H.264 우선',low:'느린 연결용 예시: 720p · 15fps · 전송 부하 줄이기'};
    $('preset-description').textContent=presets[button.dataset.preset];
  }
  document.querySelectorAll('[data-preset]').forEach(button=>button.addEventListener('click',()=>setPreset(button)));
  const shareDemo={source:'slides',page:0,active:false,viewer:false};
  const slides=[
    {title:'같은 화면에서 시작하는 협업',summary:'자료를 함께 보고, 질문을 바로 나누는 팀 회의',points:['자료 공유','실시간 대화','다음 작업 정리']},
    {title:'오늘 확인할 세 가지',summary:'진행 상황을 공유하고, 막힌 부분을 함께 해결합니다.',points:['진행 상황','코드 리뷰','질문과 답변']},
    {title:'회의가 끝난 뒤에도 이어지도록',summary:'결정한 내용을 정리하고 다음 작업을 나눕니다.',points:['결정 사항','담당자 확인','다음 일정']}
  ];
  const codeExamples=[
    ['int sum(int a, int b) {\n    return a + b;\n}','실행 결과 · sum(3, 5) = 8'],
    ['boolean isValid(String name) {\n    return name != null\n        && !name.isBlank();\n}','검토 내용 · 빈 이름과 null을 함께 확인합니다.'],
    ['List<String> names =\n    List.of("기획", "개발", "리뷰");\nnames.forEach(System.out::println);','실행 결과 · 기획 / 개발 / 리뷰']
  ];
  function renderShareDemo(){
    const labels={slides:'팀 발표 · 프로젝트 소개',code:'코드 리뷰 · Review.java',board:'업무 현황 · 팀 작업 보드'};
    document.querySelectorAll('[data-share-source]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.shareSource===shareDemo.source)));
    for(const source of ['slides','code','board'])$('demo-share-'+source).hidden=source!==shareDemo.source;
    $('demo-share-preview').dataset.source=shareDemo.source;
    $('demo-share-preview').classList.toggle('viewer-preview',shareDemo.viewer);
    $('demo-share-window-title').textContent=labels[shareDemo.source];
    const slide=slides[shareDemo.page];
    $('demo-slide-title').textContent=slide.title;$('demo-slide-summary').textContent=slide.summary;
    ['a','b','c'].forEach((k,i)=>$('demo-slide-point-'+k).textContent=slide.points[i]);
    $('demo-slide-page').textContent='0'+(shareDemo.page+1)+' / 03';
    $('demo-share-code-text').textContent=codeExamples[shareDemo.page][0];
    $('demo-share-code-result').textContent=codeExamples[shareDemo.page][1];
    $('demo-board-task').textContent=['로그인 화면 검토','검색 기능 점검','다음 배포 준비'][shareDemo.page];
    $('demo-board-done').textContent=['프로젝트 환경 준비','로그인 화면 검토','검색 기능 점검'][shareDemo.page];
    $('demo-share-page-label').textContent=labels[shareDemo.source].split(' · ')[0]+' · '+(shareDemo.page+1)+' / 3';
    $('demo-share-prev').disabled=shareDemo.page===0;$('demo-share-next').disabled=shareDemo.page===2;
    $('demo-share-state').textContent=shareDemo.active?(shareDemo.viewer?'시청자 A 시점 · 예시 수신 중':'발표자 시점 · 예시 공유 중'):'공유 전 미리보기';
    $('demo-share-start').disabled=shareDemo.active;$('demo-share-start').textContent=shareDemo.active?'예시 화면 공유 중':'예시 화면 공유 시작';
    $('demo-share-stop').hidden=!shareDemo.active;$('demo-share-audience').hidden=!shareDemo.active;
    $('demo-share-to-call').disabled=!shareDemo.active;
    $('demo-share-view').disabled=!shareDemo.active;$('demo-share-view').setAttribute('aria-pressed',String(shareDemo.viewer));
    $('demo-share-view').textContent=shareDemo.viewer?'발표자 시점 보기':'시청자 시점 보기';
    $('demo-share-viewer-description').textContent=labels[shareDemo.source]+' · '+(shareDemo.page+1)+'번째 내용을 함께 보고 있습니다.';
    if(demoCall.linked){demoCall.sharing=shareDemo.active;demoCall.sharedSource=shareDemo.source;demoCall.sharedPage=shareDemo.page;if(!shareDemo.active)demoCall.floating=false;renderDemoCall();}
  }
  document.querySelectorAll('[data-share-source]').forEach(b=>b.addEventListener('click',()=>{shareDemo.source=b.dataset.shareSource;shareDemo.page=0;renderShareDemo();}));
  $('demo-share-start').addEventListener('click',()=>{shareDemo.active=true;renderShareDemo();$('demo-share-stop').focus();});
  $('demo-share-stop').addEventListener('click',()=>{shareDemo.active=false;shareDemo.viewer=false;renderShareDemo();$('demo-share-start').focus();});
  $('demo-share-view').addEventListener('click',()=>{shareDemo.viewer=!shareDemo.viewer;renderShareDemo();});
  for(const [direction,delta] of [['prev',-1],['next',1]])$('demo-share-'+direction).addEventListener('click',()=>{shareDemo.page=Math.max(0,Math.min(2,shareDemo.page+delta));renderShareDemo();});
  $('demo-share-to-call').addEventListener('click',()=>{demoCall.linked=true;demoCall.sharing=shareDemo.active;demoCall.sharedSource=shareDemo.source;demoCall.sharedPage=shareDemo.page;renderDemoCall();activateStep(4,true);});
  const demoCall = { joined: false, camera: false, mic: false, sharing: true, floating: false, hand: false, speaker:0, muted:false, reconnects:0, sharedSource:'code',sharedPage:0, linked:false };
  function renderDemoCall() {
    if(!demoCall.mic&&demoCall.speaker===2)demoCall.speaker=0;
    for (const [kind, label] of [['camera', '카메라'], ['mic', '마이크']]) {
      const button = $('demo-call-' + kind);
      button.setAttribute('aria-pressed', String(demoCall[kind]));
      button.textContent = label + (demoCall[kind] ? ' 끄기' : ' 켜기');
    }
    $('demo-call-shared-code').hidden = !demoCall.sharing;
    $('demo-call-screen-empty').hidden = demoCall.sharing;
    $('demo-call-shared-code').parentElement.classList.toggle('is-stopped',!demoCall.sharing);
    const callSource=demoCall.sharedSource,callPage=demoCall.sharedPage;
    $('demo-call-screen-title').textContent='발표자 공유 화면 · '+({code:'코드 리뷰',slides:'팀 발표',board:'업무 현황'}[callSource]);
    $('demo-call-shared-code').textContent=callSource==='code'?codeExamples[callPage][0]:callSource==='slides'?slides[callPage].title+'\n\n'+slides[callPage].points.join(' · '):'팀 작업 현황\n\n진행 중 · '+['로그인 화면 검토','검색 기능 점검','다음 배포 준비'][callPage]+'\n완료 · '+['프로젝트 환경 준비','로그인 화면 검토','검색 기능 점검'][callPage];
    $('demo-call-float').disabled = !demoCall.sharing;
    $('demo-call-float').setAttribute('aria-pressed', String(demoCall.floating));
    $('demo-call-float').textContent = demoCall.floating ? '작은 창 예시 닫기' : '작은 창 예시';
    $('demo-call-float-status').hidden = !demoCall.floating;
    $('demo-call-shared-code').parentElement.classList.toggle('demo-call-screen-small', demoCall.floating);
    $('demo-call-share').setAttribute('aria-pressed', String(demoCall.sharing));
    $('demo-call-share').textContent = demoCall.sharing ? '예시 화면 공유 중지' : '예시 화면 공유 시작';
    $('demo-call-share-status').textContent = demoCall.sharing ? '발표자 화면 공유 중' : '예시 화면 공유 중지됨';
    $('demo-call-hand').setAttribute('aria-pressed',String(demoCall.hand));
    $('demo-call-hand').textContent=demoCall.hand?'손 내리기':'손들기';
    $('demo-call-hand-status').hidden=!demoCall.hand;
    $('demo-call-teacher').hidden = !demoCall.joined;
    $('demo-call-colleague').hidden = !demoCall.joined;
    $('demo-call-preview').textContent = demoCall.camera
      ? (demoCall.joined ? '예시 카메라 켜짐' : '예시 카메라 미리보기')
      : '카메라 꺼짐';
    $('demo-call-preview').parentElement.classList.toggle('demo-call-camera-on', demoCall.camera);
    $('demo-call-join').hidden = demoCall.joined;
    $('demo-call-join').textContent = demoCall.camera || demoCall.mic ? '통화 참여' : '듣기만 참여';
    $('demo-call-leave').hidden = !demoCall.joined;
    $('demo-call-status').textContent = demoCall.joined
      ? '예시 통화 연결됨 · 카메라 ' + (demoCall.camera ? '켜짐' : '꺼짐') + ' · 마이크 ' + (demoCall.mic ? '켜짐' : '꺼짐')
      : '입장할 때 사용할 기기를 선택하세요.';
    $('demo-call-phase').textContent=demoCall.joined?'チーム会議に参加中':'입장 전 기기 미리보기';
    $('demo-call-phase').textContent=demoCall.joined?'예시 팀 회의 참여 중':'입장 전 기기 미리보기';
    $('demo-call-preview').parentElement.classList.toggle('is-speaking',demoCall.joined&&demoCall.speaker===2&&demoCall.mic);
    $('demo-call-teacher').classList.toggle('is-speaking',demoCall.joined&&demoCall.speaker===0&&!demoCall.muted);
    $('demo-call-colleague').classList.toggle('is-speaking',demoCall.joined&&demoCall.speaker===1);
    for(const id of ['speaker','mute-presenter','reconnect'])$('demo-call-'+id).disabled=!demoCall.joined;
    $('demo-call-mute-presenter').setAttribute('aria-pressed',String(demoCall.muted));
    $('demo-call-mute-presenter').textContent=demoCall.muted?'발표자 소리 켜기':'발표자 소리 끄기';
    $('demo-call-presenter-state').textContent=demoCall.muted?'내게만 음소거 · 예시':demoCall.speaker===0?'발언 중 · 예시':'듣는 중 · 예시';
    $('demo-call-colleague-state').textContent=demoCall.speaker===1?'질문 중 · 예시':'듣는 중 · 예시';
    const names=['발표자','참여자 A','나'];
    $('demo-call-speaker-status').textContent=!demoCall.joined?'입장하면 참여자 예시가 표시됩니다.':demoCall.speaker===0&&demoCall.muted?'발표자 소리를 내 화면에서 껐습니다.':names[demoCall.speaker]+' 발언 예시';
    const transcript=callSource==='code'?['발표자: 이 코드의 동작을 함께 검토해 보겠습니다. 공유 화면을 보면서 질문해 주세요.','참여자 A: 빈 값이 들어오는 경우도 확인해 볼까요? 코드와 질문을 채팅에 남기겠습니다.','나: 확인했습니다. 다음 예시 코드로 넘어가 함께 검토해 볼게요.']:['발표자: 공유한 자료를 함께 보면서 오늘 논의할 내용을 정리하겠습니다.','참여자 A: 다음 작업의 담당자와 일정도 함께 확인하면 좋겠습니다.','나: 확인했습니다. 결정한 내용을 채팅에도 정리하겠습니다.'];
    $('demo-call-transcript').textContent=demoCall.joined?transcript[demoCall.speaker]:'발표자는 공유 화면을 보면서 코드를 설명하고, 참여자는 음성이나 채팅으로 질문합니다.';
  }
  for (const kind of ['camera', 'mic']) {
    $('demo-call-' + kind).addEventListener('click', () => { demoCall[kind] = !demoCall[kind]; renderDemoCall(); });
  }
  $('demo-call-share').addEventListener('click', () => {
    demoCall.sharing = !demoCall.sharing;
    if (!demoCall.sharing) demoCall.floating = false;
    if(demoCall.linked){shareDemo.active=demoCall.sharing;if(!shareDemo.active)shareDemo.viewer=false;renderShareDemo();}
    renderDemoCall();
  });
  $('demo-call-hand').addEventListener('click', () => {
    demoCall.hand = !demoCall.hand;
    renderDemoCall();
  });
  $('demo-call-float').addEventListener('click', () => {
    demoCall.floating = !demoCall.floating;
    renderDemoCall();
  });
  function resetDemoCall() {
    Object.assign(demoCall, { joined: false, camera: false, mic: false, sharing: true, floating: false, hand:false, speaker:0, muted:false, reconnects:0,sharedSource:'code',sharedPage:0,linked:false });
    $('demo-call-camera-device').value='laptop';$('demo-call-mic-device').value='headset';
    $('demo-call-device-status').textContent='선택한 기기는 예시이며 실제 장치에 접근하지 않습니다.';
    renderDemoCall();
  }
  for(const kind of ['camera','mic'])$('demo-call-'+kind+'-device').addEventListener('change',()=>{
    const camera=$('demo-call-camera-device').selectedOptions[0].textContent,mic=$('demo-call-mic-device').selectedOptions[0].textContent;
    $('demo-call-device-status').textContent='예시 기기 선택: '+camera+' · '+mic+' (실제 장치는 사용하지 않습니다.)';
  });
  $('demo-call-speaker').addEventListener('click',()=>{demoCall.speaker=(demoCall.speaker+1)%(demoCall.mic?3:2);renderDemoCall();});
  $('demo-call-mute-presenter').addEventListener('click',()=>{demoCall.muted=!demoCall.muted;renderDemoCall();});
  $('demo-call-reconnect').addEventListener('click',()=>{demoCall.reconnects++;renderDemoCall();$('demo-call-status').textContent+=' · 재연결 예시 '+demoCall.reconnects+'회 완료 (기기·음소거 설정 유지)';});
  $('demo-call-join').addEventListener('click', () => {
    demoCall.joined = true;
    renderDemoCall();
    $('demo-call-leave').focus();
  });
  $('demo-call-leave').addEventListener('click', () => { Object.assign(demoCall, { joined: false, camera: false, mic: false, hand:false, speaker:0 }); renderDemoCall(); $('demo-call-join').focus(); });
  const demoRooms = [...document.querySelectorAll('[data-demo-room]')];
  function renderDemoRooms() {
    const search = $('demo-room-search').value.trim();
    const owned = $('demo-own-rooms').checked;
    for (const room of demoRooms) {
      room.hidden = !room.textContent.includes(search) || (owned && !room.dataset.owned);
    }
    const visible = demoRooms.filter(room => !room.hidden).length;
    $('demo-room-count').textContent = visible ? '예시 방 ' + visible + '개' : '조건에 맞는 예시 방이 없습니다.';
  }
  $('demo-room-search').addEventListener('input', renderDemoRooms);
  $('demo-own-rooms').addEventListener('change', renderDemoRooms);
  demoRooms.forEach(room => room.addEventListener('click', () => {
    $('demo-room-code').value = room.dataset.demoRoom;
    $('demo-room-password').value = '';
    clearRoomResult();
    $('room-result').textContent = '「' + room.textContent + '」 방을 선택했습니다. 예시 비밀번호로 입장을 확인해 보세요.';
    $('demo-room-password').focus();
  }));
  const roomForm=$('demo-room-form');
  function clearRoomResult(){['demo-room-code','demo-room-password'].forEach(id=>$(id).removeAttribute('aria-invalid'));$('room-result').textContent='예시 값으로 입장을 확인해 보세요.';$('room-next').hidden=true;}
  $('fill-room-example').addEventListener('click',()=>{$('demo-room-code').value='20261127ABCD';$('demo-room-password').value='demo123';clearRoomResult();});
  roomForm.addEventListener('input',clearRoomResult);
  roomForm.addEventListener('submit',event=>{event.preventDefault();const code=$('demo-room-code').value.trim().toUpperCase(),codeOk=demoRooms.some(room=>room.dataset.demoRoom===code),passwordOk=$('demo-room-password').value==='demo123';$('demo-room-code').setAttribute('aria-invalid',String(!codeOk));$('demo-room-password').setAttribute('aria-invalid',String(!passwordOk));$('room-result').textContent=codeOk&&passwordOk?'예시 방 입장을 확인했습니다. 코드 채팅도 살펴보세요.':'선택한 예시 방의 코드와 비밀번호를 확인해 주세요. 실제 계정 정보는 입력하지 마세요.';$('room-next').hidden=!(codeOk&&passwordOk);});
  $('room-next').addEventListener('click',()=>activateStep(1,true));
  const messages=$('demo-messages');let composing=false;
  $('demo-message').addEventListener('compositionstart',()=>{composing=true;});
  $('demo-message').addEventListener('compositionend',()=>{composing=false;});
  $('demo-message').addEventListener('keydown',event=>{if(event.key==='Enter'&&(event.isComposing||composing))event.preventDefault();});
  const initialMessages=[...messages.children].map(message=>message.cloneNode(true));
  $('demo-chat-form').addEventListener('submit',event=>{
    event.preventDefault();const input=$('demo-message'),text=input.value.trim();if(composing||!text)return;
    const message=document.createElement('div');message.className='message mine';const sender=document.createElement('span');sender.className='sender';sender.textContent='나 · 체험';message.append(sender,document.createTextNode(text));messages.append(message);
    while(messages.children.length>25)messages.firstElementChild.remove();
    input.value='';messages.scrollTop=messages.scrollHeight;input.focus();
  });
  $('reset-demo').addEventListener('click',()=>{messages.replaceChildren(...initialMessages.map(message=>message.cloneNode(true)));messages.scrollTop=0;$('demo-message').value='';composing=false;Object.assign(shareDemo,{source:"slides",page:0,active:false,viewer:false});renderShareDemo();resetDemoCall();roomForm.reset();$('demo-room-search').value='';$('demo-own-rooms').checked=false;renderDemoRooms();clearRoomResult();setPreset(document.querySelector('[data-preset=text]'));document.querySelectorAll('[data-suspend]').forEach(b=>{b.setAttribute('aria-pressed','false');b.textContent='이용 정지';});$('copy-code').textContent='예시 코드 복사';activateStep(0);$('demo-tabs').querySelector('[data-step]').focus();announce('체험을 처음 상태로 되돌렸습니다.');});
  document.querySelectorAll('[data-suspend]').forEach(button=>button.addEventListener('click',()=>{const paused=button.getAttribute('aria-pressed')!=='true';button.setAttribute('aria-pressed',String(paused));button.textContent=paused?'복구하기':'이용 정지';announce(paused?'예시 회원을 이용 정지 상태로 표시했습니다.':'예시 회원을 복구했습니다.');}));
  const routes={api:'계정·방·채팅과 SDP·ICE 연결 정보는 Java HTTPS 서버를 거칩니다. 브라우저는 응답 처리 후 약 1.8초마다 새 상태를 조회합니다.',video:'공유 화면은 발표자에서 시청자로, 통화 영상과 음성은 참여자 사이로 각각 직접 전달합니다. 외부 STUN/TURN은 사용하지 않으며, 참여자 PC 사이의 직접 통신이 필요합니다.'};
  document.querySelectorAll('[data-route-button]').forEach(button=>button.addEventListener('click',()=>{document.querySelectorAll('[data-route-button]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));$('route-description').textContent=routes[button.dataset.routeButton];$('architecture-visual').dataset.route=button.dataset.routeButton;$('path-label').textContent=button.dataset.routeButton==='api'?'HTTPS API · 계정 / 채팅 / 연결 정보':'WebRTC P2P · 화면 공유 및 참여자 간 통화';}));
  let toastTimer;function announce(text){$('toast').textContent=text;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,3500);}
  $('copy-code').addEventListener('click',async()=>{const code=$('pane-code').querySelector('pre'),text=code.textContent;try{await navigator.clipboard.writeText(text);announce('예시 코드를 복사했습니다.');}catch{const range=document.createRange();range.selectNodeContents(code);const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);announce('복사 권한이 없어 코드를 선택했습니다. Ctrl+C 또는 길게 눌러 복사하세요.');}});
  window.matchMedia('(min-width:601px)').addEventListener('change',event=>{if(event.matches){menu.classList.remove('is-open');menuButton.setAttribute('aria-expanded','false');menuButton.setAttribute('aria-label','메뉴 열기');}});
  activateStep(0);
  renderShareDemo();resetDemoCall();
})();
