import {randomUUID} from 'node:crypto';
import {must} from './model.js';

// Media endpoints and pending offers live only while browsers are connected.
const rooms=new Map();
function participant(name){return {id:randomUUID(),name,seen:Date.now(),question:'idle',inbox:[],seq:0};}
export function disconnect(session){
  for(const [id,r] of rooms){
    if(r.host===session) rooms.delete(id);
    else r.guests.delete(session);
  }
}
export function clearRooms(){rooms.clear();}
function expire(){
  const cutoff=Date.now()-60000;
  for(const [id,r] of rooms){
    if(r.teacher.seen<cutoff) rooms.delete(id);
    for(const [session,g] of r.guests) if(g.seen<cutoff) r.guests.delete(session);
  }
}
export function liveAction(s,session,b){
  expire();
  const {role,name}=session.user;
  const teacher=role==='teacher';
  const member=id=>s.memberships.some(m=>m.academyId===id && m.name===name);
  if(b.action==='list') return [...rooms.values()].filter(r=>teacher?r.host===session:member(r.academyId)).map(({id,title,academyId})=>({id,title,academyId}));
  if(b.action==='start'){
    must(teacher && s.academies.some(a=>a.id===b.academyId) && typeof b.title==='string' && b.title.trim().length>0 && b.title.length<=100,'학원과 수업 제목을 선택하세요.');
    disconnect(session);
    const id=randomUUID();
    rooms.set(id,{id,title:b.title.trim(),academyId:b.academyId,host:session,teacher:participant(name),guests:new Map()});
    return {id};
  }
  const r=rooms.get(b.room);
  must(r,'종료된 수업입니다.');
  const host=r.host===session;
  if(b.action==='enter'){
    must(!teacher && member(r.academyId),'가입한 학원의 수업만 참여할 수 있습니다.');
    disconnect(session); r.guests.set(session,participant(name)); return {id:r.id};
  }
  const self=host?r.teacher:r.guests.get(session);
  must(self,'수업에 다시 참여해 주세요.'); self.seen=Date.now();
  const guests=[...r.guests.values()];
  const peer=host?guests.find(g=>g.id===b.peer):r.teacher;
  if(b.action==='leave'){disconnect(session);return {};}
  if(b.action==='poll'){
    self.inbox=self.inbox.filter(m=>m.id>(Number(b.after)||0));
    return {self:self.id,host:r.teacher.id,question:self.question,guests:host?guests.map(({id,name,question})=>({id,name,question})):[],messages:self.inbox};
  }
  if(b.action==='signal'){
    must(peer && b.peer===peer.id,'상대방이 수업을 나갔습니다.');
    const msg=b.signal;
    must(msg && ['offer','answer','candidate'].includes(msg.type),'연결 정보를 확인하세요.');
    if(msg.type!=='candidate') must(msg.type===(host?'offer':'answer') && typeof msg.sdp==='string','연결 정보가 맞지 않습니다.');
    must(peer.inbox.length<160,'연결 대기열이 가득 찼습니다.');
    peer.inbox.push({id:++peer.seq,from:self.id,signal:msg}); return {};
  }
  if(!host && b.action==='ask' && self.question==='idle') self.question='waiting';
  else if(!host && b.action==='finish') self.question='idle';
  else if(host && peer && b.action==='accept' && peer.question==='waiting') peer.question='allowed';
  else if(host && peer && ['reject','revoke'].includes(b.action)) peer.question='idle';
  else must(false,'현재 질문 상태에서 사용할 수 없습니다.');
  return {};
}

