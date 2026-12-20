const $=selector=>document.querySelector(selector);
function el(tag,text){const n=document.createElement(tag); if(text!=null)n.textContent=text;return n;}
function control(label,fn){
  const b=el('button',label);
  b.onclick=async()=>{b.disabled=true;try{await fn(b);}catch(e){report(e.message);}finally{b.disabled=false;}};
  return b;
}
function report(message){const output=$('#liveStatus');if(output)output.textContent=message;}
async function request(action,params={}){
  const response=await fetch('/api/live',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...params})});
  const data=await response.json();if(!response.ok)throw Object.assign(Error(data.error),{status:response.status});return data;
}
let dispose;
export function leaveLive(){dispose?.();dispose=null;}
export function mountLive(state){
  leaveLive();
  const teacher=state.account.role==='teacher';
  const root=$('#liveRoot');
  const view=el('div'),status=el('p');status.id='liveStatus';status.setAttribute('role','status');
  root.append(view,status);
  let room='',last=0,closed=false,busy=false,starting=false,paint,stream,mic,video,controls,people,askState='',lastList='',micGeneration=0;
  const peers=new Map();
  let rtcConfig;
  let lastConfirmed=Date.now();
  const stop=s=>s?.getTracks().forEach(t=>t.stop());
  function stopMic(){micGeneration++;stop(mic);mic=null;}
  function closePeer(id){const p=peers.get(id);if(p){p.pc.close();p.audio?.remove();peers.delete(id);}}
  function cleanup(){
    stopMic();stop(stream);stream=null;clearInterval(paint);
    for(const id of [...peers.keys()])closePeer(id);
    if(room)request('leave',{room}).catch(()=>{});
    room='';last=0;lastList='';askState='';
  }
  function lobby(){
    view.replaceChildren();
    if(teacher){
      const form=el('div');form.className='panel';
      const select=el('select'), label=el('label','송출할 학원'),title=el('input');
      for(const a of state.academies){const o=el('option',a.name);o.value=a.id;select.append(o);}
      label.append(select);const titleLabel=el('label','수업 제목');title.value='개념 수업';title.maxLength=100;titleLabel.append(title);
      const start=async(fake)=>{
        if(starting)return;starting=true;
        try{
          if(!title.value.trim())throw Error('수업 제목을 입력하세요.');
          rtcConfig=await request('config');
          if(fake){
            const canvas=el('canvas');canvas.width=640;canvas.height=360;const ctx=canvas.getContext('2d');
            const draw=()=>{ctx.fillStyle='#133467';ctx.fillRect(0,0,640,360);ctx.fillStyle='white';ctx.font='30px sans-serif';ctx.fillText('ClassDock · 가상 수업 화면',30,155);ctx.fillText(new Date().toLocaleTimeString(),30,215);};
            draw();stream=canvas.captureStream(8);paint=setInterval(draw,180);
          }else{
            try{stream=await navigator.mediaDevices.getUserMedia({video:true,audio:true});}
            catch{throw Error('카메라·마이크를 열 수 없습니다. 장치 권한을 확인하거나 가상 화면을 선택하세요.');}
          }
          if(closed){cleanup();return;}
          room=(await request('start',{academyId:select.value,title:title.value})).id;
          if(closed){cleanup();return;}
          stage();report(fake?'가상 화면을 송출 중입니다.':'카메라와 마이크를 송출 중입니다.');
        }catch(e){cleanup();throw e;}finally{starting=false;}
      };
      form.append(label,titleLabel,el('p','공개 링크를 가진 누구나 이 학원에 가입할 수 있습니다. 수업 시작을 누르면 참여자에게 내 카메라와 마이크가 송출됩니다.'),control('수업 시작',()=>start(false)),control('시연용 가상 화면 송출',()=>start(true)));view.append(form);
    }else{people=el('div');view.append(people);people.textContent='가입한 학원의 진행 중인 수업을 확인하고 있습니다.';}
  }
  function stage(){
    lastConfirmed=Date.now();
    view.replaceChildren();
    video=el('video');video.autoplay=true;video.playsInline=true;video.muted=true;video.style.cssText='width:100%;max-width:720px;background:#172538;aspect-ratio:16/9;display:block';
    controls=el('div');people=el('div');view.append(video,controls,people);
    if(teacher){
      video.srcObject=stream;
      for(const [kind,label] of [['video','카메라'],['audio','마이크']]){
        const track=stream.getTracks().find(t=>t.kind===kind);
        if(track)controls.append(control(label+' 끄기',b=>{track.enabled=!track.enabled;b.textContent=label+(track.enabled?' 끄기':' 켜기');}));
      }
    }else controls.append(control('소리 켜기',async b=>{video.muted=!video.muted;await video.play();b.textContent=video.muted?'소리 켜기':'소리 끄기';}));
    controls.append(control(teacher?'수업 종료':'수업 나가기',async()=>{await request('leave',{room});room='';cleanup();lobby();report('수업 연결을 종료했습니다.');}));
  }
  function createPeer(id){
    const pc=new RTCPeerConnection(rtcConfig);
    const p={pc,pending:[],audio:null,allowed:false};peers.set(id,p);
    const session=room;
    pc.onicecandidate=e=>{if(e.candidate && room===session)request('signal',{room,peer:id,signal:{type:'candidate',candidate:e.candidate.toJSON()}}).catch(e=>report(e.message));};
    pc.ontrack=e=>{
      if(teacher){
        if(e.track.kind==='audio'){
          p.audio=el('audio');p.audio.autoplay=true;p.audio.muted=!p.allowed;p.audio.srcObject=new MediaStream([e.track]);view.append(p.audio);
        }
      }else{
        const receiver=video.srcObject || new MediaStream();receiver.addTrack(e.track);video.srcObject=receiver;
      }
    };
    pc.onconnectionstatechange=()=>{if(pc.connectionState==='connected')report('영상 연결됨');if(pc.connectionState==='failed')report('영상 연결 실패. 다른 네트워크에서 수업에 다시 참여해 주세요.');};
    return p;
  }
  async function sendDescription(id,pc,description){
    await pc.setLocalDescription(description);
    await request('signal',{room,peer:id,signal:{type:description.type,sdp:description.sdp}});
  }
  async function update(data){
    if(teacher){
      for(const id of [...peers.keys()])if(!data.guests.some(g=>g.id===id))closePeer(id);
      for(const g of data.guests){
        if(!peers.has(g.id)){
          const {pc}=createPeer(g.id);
          pc.addTransceiver(stream.getVideoTracks()[0],{direction:'sendonly'});
          pc.addTransceiver(stream.getAudioTracks()[0]||'audio',{direction:'sendrecv'});
          await sendDescription(g.id,pc,await pc.createOffer());
        }
        const p=peers.get(g.id);p.allowed=g.question==='allowed';if(p.audio)p.audio.muted=!p.allowed;
      }
      const list=JSON.stringify(data.guests);
      if(list!==lastList){
        lastList=list;people.replaceChildren(el('h2','참여 학생 '+data.guests.length+'명'));
        for(const g of data.guests){
          const row=el('p',g.name+(g.question==='waiting'?'님이 질문을 요청했습니다':g.question==='allowed'?' · 발언 가능':' · 참여 중'));
          for(const [action,label] of (g.question==='waiting'?[['accept','수락'],['reject','거절']]:g.question==='allowed'?[['revoke','발언 종료']]:[]))
            row.append(control(label,()=>request(action,{room,peer:g.id})));
          people.append(row);
        }
      }
    }else if(askState!==data.question){
      askState=data.question;people.replaceChildren();
      if(askState!=='allowed')stopMic();
      if(askState==='idle')people.append(control('질문 요청',()=>request('ask',{room})));
      if(askState==='waiting')people.append(el('p','질문 수락 대기 중'),control('요청 취소',()=>request('finish',{room})));
      if(askState==='allowed'){
        people.append(el('p','선생님이 수락했습니다. 발언할 수 있습니다.'),control('마이크 켜고 발언',async button=>{
          const generation=micGeneration;
          const sender=peers.get(data.host)?.pc.getTransceivers().find(t=>t.receiver.track.kind==='audio')?.sender;
          if(!sender)throw Error('음성 연결을 기다려 주세요.');
          const acquired=await navigator.mediaDevices.getUserMedia({audio:true});
          if(generation!==micGeneration || closed){stop(acquired);return;}
          mic=acquired;await sender.replaceTrack(mic.getAudioTracks()[0]);button.hidden=true;report('마이크 발언 중');
        }),control('질문 마치기',async()=>{stopMic();await request('finish',{room});}));
      }
    }
    for(const message of data.messages){
      const {from,signal}=message;
      if(teacher && !data.guests.some(g=>g.id===from)){last=message.id;continue;}
      const p=peers.get(from)||createPeer(from);
      if(signal.type==='candidate'){
        if(p.pc.remoteDescription)await p.pc.addIceCandidate(signal.candidate);else p.pending.push(signal.candidate);
      }else{
        await p.pc.setRemoteDescription(signal);
        for(const candidate of p.pending.splice(0))await p.pc.addIceCandidate(candidate);
        if(signal.type==='offer'){
          const audio=p.pc.getTransceivers().find(t=>t.receiver.track.kind==='audio');audio.direction='sendrecv';
          await sendDescription(from,p.pc,await p.pc.createAnswer());
        }
      }
      last=message.id;
    }
  }
  async function poll(){
    if(closed || busy)return;busy=true;
    const current=room;
    try{
      if(room){const data=await request('poll',{room,after:last});if(!closed && current===room){lastConfirmed=Date.now();await update(data);}}
      else if(!teacher){
        const list=await request('list');
        if(closed || room || JSON.stringify(list)===lastList)return;
        lastList=JSON.stringify(list);people.replaceChildren();
        if(!list.length)people.append(el('p','가입한 학원에서 진행 중인 수업이 없습니다.'));
        for(const r of list){const card=el('article');card.append(el('h2',r.title),el('p',state.academies.find(a=>a.id===r.academyId)?.name),
          control('수업 참여',async()=>{rtcConfig=await request('config');await request('enter',{room:r.id});room=r.id;if(closed){cleanup();return;}stage();}));people.append(card);}
      }
    }catch(e){if(!closed){if(e.status===401){leaveLive();location.reload();return;}if(room && /종료된|다시 참여해/.test(e.message)){cleanup();lobby();}report(e.message);}}
    finally{busy=false;}
  }
  lobby();poll();const timer=setInterval(()=>{
    if(room && Date.now()-lastConfirmed>15000){cleanup();lobby();report('서버 연결이 끊겨 송출을 중단했습니다. 다시 참여해 주세요.');}
    poll();
  },900);
  dispose=()=>{closed=true;clearInterval(timer);cleanup();};
}
window.addEventListener('pagehide',leaveLive);

