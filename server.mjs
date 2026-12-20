import {clearRooms,disconnect,liveAction} from './rooms.mjs';
import http from 'node:http';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, renameSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { students, seed, applyFor, review, saveClass, publicRequests, must } from './model.js';

const root = dirname(fileURLToPath(import.meta.url));
const folder = resolve(process.env.CLASSDOCK_DATA_DIR || join(root, '.private'));
mkdirSync(folder, {recursive:true, mode:0o700});
const file = join(folder,'public-demo.json');
const fresh = () => ({...seed(), memberships:[]});
let state = existsSync(file) ? JSON.parse(readFileSync(file,'utf8')) : fresh();
function persist(next) {
  writeFileSync(file+'.tmp', JSON.stringify(next), {mode:0o600});
  renameSync(file+'.tmp',file);
  state = next;
}
if (!existsSync(file)) persist(state);
const sessions = new Map();

const files = new Map([['/',['index.html','text/html']],['/index.html',['index.html','text/html']],...['app.js','model.js','live.js','style.css'].map(f=>['/'+f,[f,f.endsWith('js')?'text/javascript':'text/css']])]);
function fail(status,message){throw Object.assign(Error(message),{status});}
function pick(body,fields){
  return Object.fromEntries(fields.split(' ').map(k=>{
    must(typeof body[k]==='string' && body[k].length<=2000,'입력 내용을 확인해 주세요.');
    return [k,body[k].trim()];
  }));
}
function snapshot(user){
  if (!user) {
    const {title,school,teacher,week,start}=seed().classes[0];
    return {account:null,classes:[{title,school,teacher,week,start}]};
  }
  if (user.role==='teacher') return {...state, account:user};
  return {account:user, academies:state.academies,
    classes:state.classes.map(({roster,...c})=>({...c,count:roster.length})),
    requests:publicRequests(state,user.name),
    memberships:state.memberships.filter(m=>m.name===user.name)};
}
const server = http.createServer(async(req,res)=>{
  const send=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(data));};
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('X-Frame-Options','DENY');
  try {
    const url = req.url.split('?')[0];
    if(req.method==='GET' && url==='/healthz') return send(200,{ok:true});
    const secure=req.headers['x-forwarded-proto']?.split(',')[0]?.trim()==='https';
    if(req.method==='GET' && files.has(url)){
      const [f,type]=files.get(url);
      res.setHeader('Content-Type',type+'; charset=utf-8');
      return res.end(readFileSync(join(root,f)));
    }
    const key=(req.headers.cookie||'').match(/(?:^|; *)cd_session=([a-f0-9]{64})(?:;|$)/)?.[1];
    const active=sessions.get(key);
    const session=active?.until>Date.now()?active:null;
    if(!url.startsWith('/api/')) fail(404,'찾을 수 없습니다.');
    if(req.method==='GET' && url==='/api/state'){
      res.setHeader('X-ClassDock-Demo','public-login-v1');
      return send(200,snapshot(session?.user));
    }
    if(!session && url!=='/api/account') fail(401,'가상 계정으로 로그인해 주세요.');
    if(req.method!=='POST') fail(405,'허용되지 않는 요청입니다.');
    if(req.headers.origin && req.headers.origin!==(secure?'https://':'http://')+req.headers.host) fail(403,'요청 주소를 확인해 주세요.');
    if(req.headers['content-type']?.split(';')[0]!=='application/json') fail(415,'JSON 요청이 필요합니다.');
    let chunks=[], size=0;
    for await (const chunk of req){if((size+=chunk.length)>32768) fail(413,'내용이 너무 깁니다.'); chunks.push(chunk);}
    const b=JSON.parse(Buffer.concat(chunks).toString() || '{}');
    if(url==='/api/account'){
      must((b.role==='student' && students.includes(b.name)) || (b.role==='teacher' && b.name==='가상 윤솔 선생님'),'가상 계정을 선택해 주세요.');
      if(session){disconnect(session);sessions.delete(key);}
      for(const [id,old] of sessions) if(old.until<=Date.now()){disconnect(old);sessions.delete(id);}
      const token=randomBytes(32).toString('hex');
      const user={role:b.role,name:b.name};
      sessions.set(token,{user,until:Date.now()+8*3600000});
      res.setHeader('Set-Cookie','cd_session='+token+'; Path=/; HttpOnly; SameSite=Strict; Max-Age=28800'+(secure?'; Secure':''));
      return send(200,snapshot(user));
    }
    if(url==='/api/logout'){
      disconnect(session); sessions.delete(key);
      res.setHeader('Set-Cookie','cd_session=; HttpOnly; SameSite=Strict; Max-Age=0; Path=/'+(secure?'; Secure':''));
      return send(200,snapshot(null));
    }
    const user=session.user;
    if(!user) fail(403,'역할을 선택해 주세요.');
    if(url==='/api/live' && b.action==='config'){
      const iceServers=[{urls:'stun:stun.l.google.com:19302'}];
      const turnFile=join(folder,'turn.json');
      if(existsSync(turnFile)) iceServers.push(JSON.parse(readFileSync(turnFile,'utf8')));
      return send(200,{iceServers});
    }
    if(url==='/api/live') return send(200,liveAction(state,session,b));
    const teacher=['/api/academy','/api/review','/api/class','/api/reset'];
    if(teacher.includes(url)!==(user.role==='teacher')) fail(403,'선택한 역할에서 사용할 수 없습니다.');
    let next=structuredClone(state);
    if(url==='/api/reset'){next=fresh();clearRooms();}
    else if(url==='/api/academy'){
      const a=pick(b,'name subject gradeRange summary description target method');
      must(Object.values(a).every(Boolean),'학원 정보를 모두 입력해 주세요.');
      must(!next.academies.some(x=>x.name===a.name),'이미 등록된 학원명입니다.');
      next.academies.push({...a,id:randomUUID(),isVirtual:true});
    }else if(url==='/api/join'){
      must(next.academies.some(a=>a.id===b.academyId),'학원을 확인해 주세요.');
      if(!next.memberships.some(m=>m.name===user.name && m.academyId===b.academyId)) next.memberships.push({name:user.name,academyId:b.academyId});
    }else if(url==='/api/apply') applyFor(next,{...pick(b,'classId grade level recent issue available'),name:user.name});
    else if(url==='/api/review') review(next,b.id,pick(b,'status trial memo reason assigned'));
    else if(url==='/api/class') saveClass(next,b.id,{...pick(b,'title academyId teacher unit grade subject level week start end'),cap:b.cap});
    else fail(404,'찾을 수 없습니다.');
    persist(next); send(200,snapshot(user));
  } catch(e){send(e.status || 400,{error:(e.status || (e.constructor===Error && !e.code)) ? e.message : '요청을 처리하지 못했습니다.'});}
});
const port = Number(process.env.PORT || process.env.CLASSDOCK_PORT || 8317);
const host = process.env.PORT ? '0.0.0.0' : process.env.CLASSDOCK_HOST || '127.0.0.1';
server.listen(port,host,()=>console.log('ClassDock listening on '+server.address().port));

