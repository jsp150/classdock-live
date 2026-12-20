import assert from 'node:assert/strict';
import {SCHEMA_VERSION,seed,migrate,students,applyFor,review,matches,saveClass,publicRequests} from './model.js';

// 1. Default seed: strictly 1 academy (담솔수학원) + 1 class (A반 5/8명)
const state = seed();
assert.equal(state.schemaVersion, SCHEMA_VERSION);
assert.equal(state.academies.length, 1);
assert.equal(state.academies[0].id, 'damsol');
assert.equal(state.academies[0].name, '담솔수학원');
assert.equal(state.classes.length, 1);
const course = state.classes[0];
assert.equal(course.id, 'A');
assert.equal(course.academyId, 'damsol');
assert.equal(course.roster.length, 5);
assert.equal(course.cap, 8);
assert.equal(state.requests.length, 0);

// 2. Filtering (academyId, unit, level, both days, time range)
const filter = { academyId: 'damsol', week: ['화','목'], start: '19:00', end: '20:30', level: '기초', unit: '다항식 전개' };
assert.deepEqual(state.classes.filter(c => matches(c, filter)).map(c => c.id), ['A']);
assert.equal(matches(course, { ...filter, academyId: 'other-academy' }), false);
assert.equal(matches(course, { ...filter, week: ['화'] }), false);
assert.equal(matches(course, { ...filter, end: '20:00' }), false);

// 3. Consultation apply, duplicate block, review stages, assignment, publicRequests memo strip
const form = {
  classId: 'A',
  name: students[0],
  grade: '예비 고1',
  level: '기초',
  recent: '문자식',
  issue: '다항식 전개를 처음 배웁니다.',
  available: '화·목 19:00–20:30'
};
applyFor(state, form);
assert.throws(() => applyFor(state, form), /이미 신청/);

const id = state.requests[0].id;
const record = { memo: '교사 전용 내부 메모', trial: '분배법칙 이해 양호', reason: '', assigned: 'A' };
for(const status of ['상담 중','체험 완료']) review(state, id, { ...record, status });

// 4. Test fixtures for full class & different-class reassignment rules
const fixtureState = structuredClone(state);
fixtureState.academies.push({
  id: 'fixture-ac',
  name: '테스트수학원',
  subject: '수학',
  gradeRange: '예비 고1',
  summary: '테스트용',
  description: '테스트용',
  target: '예비 고1',
  method: '주 2회',
  isVirtual: true
});
fixtureState.classes.push(
  { ...structuredClone(course), id: 'FIX-FULL', academyId: 'damsol', title: '만석 테스트반', cap: 6, roster: students.slice(1, 7) },
  { ...structuredClone(course), id: 'FIX-ALT', academyId: 'fixture-ac', school: '테스트수학원', title: '다른 테스트반', level: '응용', cap: 7, roster: students.slice(1, 5) }
);
assert.deepEqual(fixtureState.classes.filter(c => matches(c, { academyId: 'fixture-ac', week: [] })).map(c => c.id), ['FIX-ALT']);
const done = { ...record, status: '배정 완료' };
assert.throws(() => review(fixtureState, id, { ...done, assigned: 'FIX-FULL' }), /정원이/);
assert.throws(() => review(fixtureState, id, { ...done, assigned: 'FIX-ALT', reason: '' }), /이유/);
review(fixtureState, id, { ...done, assigned: 'FIX-ALT', reason: '응용 단계가 적합해 다른 반으로 안내합니다.' });
assert.equal(fixtureState.classes.find(c => c.id === 'FIX-ALT').roster.length, 5);
assert.equal(publicRequests(fixtureState, form.name)[0].reason, '응용 단계가 적합해 다른 반으로 안내합니다.');

// Complete A assignment on main 1-academy-1-class state
review(state, id, done);
assert.throws(() => review(state, id, done), /처리가 끝난/);
assert.equal(course.roster.length, 6);
const pub = publicRequests(state, form.name);
assert.equal(pub.length, 1);
assert.ok(!('memo' in pub[0]));
assert.equal(pub[0].assigned, 'A');

// 5. Wait & cancel flow on another student
const otherForm = { ...form, name: students[10] };
applyFor(state, otherForm);
const otherId = state.requests[0].id;
review(state, otherId, { ...record, status: '대기' });
review(state, otherId, { ...record, status: '취소' });
assert.equal(state.requests.find(r => r.id === otherId).status, '취소');

// 6. saveClass edit & create under existing academy
const { roster, id: courseId, ...fields } = course;
saveClass(state, courseId, { ...fields, title: '수정한 A반', cap: 7 });
assert.equal(course.title, '수정한 A반');
saveClass(state, '', { ...fields, title: '직접 만든 신규반', cap: 8 });
assert.equal(state.classes.length, 2);
assert.equal(state.classes[1].academyId, 'damsol');

// 7. One-time migration from legacy v1 (6 classes + A assignment + sample C request)
const legacyV1 = {
  classes: [
    { id: 'A', title: '다항식 전개 기초 A반', unit: '다항식 전개', level: '기초', week: '화목', school: '담솔수학원', teacher: '윤솔', cap: 8, grade: '예비 고1', subject: '수학', start: '19:00', end: '20:30', roster: [...students.slice(1, 6), students[0]] },
    { id: 'B', title: '다항식 전개 응용 B반', unit: '다항식 전개', level: '응용', week: '화목', school: '담솔수학원', teacher: '윤솔', cap: 7, grade: '예비 고1', subject: '수학', start: '19:00', end: '20:30', roster: students.slice(2, 6) },
    { id: 'C', title: '다항식 전개 기초 C반', unit: '다항식 전개', level: '기초', week: '월수', school: '해온수학교습소', teacher: '이해온', cap: 6, grade: '예비 고1', subject: '수학', start: '19:00', end: '20:30', roster: students.slice(3, 6) },
    { id: 'D', title: '인수분해 기본 D반', unit: '인수분해', level: '기본', week: '월금', school: '해온수학교습소', teacher: '이해온', cap: 6, grade: '예비 고1', subject: '수학', start: '17:30', end: '19:00', roster: students.slice(1, 7) },
    { id: 'E', title: '이차방정식 기초 E반', unit: '이차방정식', level: '기초', week: '수토', school: '이음수학원', teacher: '정이음', cap: 8, grade: '예비 고1', subject: '수학', start: '17:30', end: '19:00', roster: students.slice(1, 3) },
    { id: 'F', title: '이차함수 응용 F반', unit: '이차함수', level: '응용', week: '화금', school: '이음수학원', teacher: '정이음', cap: 8, grade: '예비 고1', subject: '수학', start: '17:30', end: '19:00', roster: students.slice(1, 5) }
  ],
  requests: [
    { id: 'req-a-1', name: students[0], classId: 'A', grade: '예비 고1', level: '기초', recent: '문자식', issue: '전개 연습', available: '화목 19:00', status: '배정 완료', memo: '내부 메모', trial: '우수', reason: '', assigned: 'A' },
    { id: 'sample', name: students[11], classId: 'C', grade: '예비 고1', level: '기초', recent: '문자식', issue: '분배법칙', available: '월수 저녁', status: '접수', memo: '', trial: '', reason: '', assigned: '' }
  ]
};
const migrated = migrate(legacyV1);
assert.equal(migrated.schemaVersion, SCHEMA_VERSION);
assert.equal(migrated.academies.length, 1);
assert.equal(migrated.academies[0].name, '담솔수학원');
assert.deepEqual(migrated.classes.map(c => c.id), ['A']);
assert.equal(migrated.classes[0].roster.length, 6);
assert.equal(migrated.classes[0].academyId, 'damsol');
assert.deepEqual(migrated.requests.map(r => r.id), ['req-a-1']);

// 8. Migration preserves user-created custom classes (UUID) & links their academy cleanly
const legacyWithCustom = structuredClone(legacyV1);
legacyWithCustom.classes.push({
  id: 'custom-uuid-1234',
  title: '직접 만든 심화반',
  unit: '인수분해',
  level: '응용',
  week: '수금',
  school: '담솔수학원',
  teacher: '윤솔',
  cap: 7,
  grade: '고1',
  subject: '수학',
  start: '18:00',
  end: '19:30',
  roster: []
});
legacyWithCustom.requests.push({
  id: 'req-custom-1',
  name: students[9],
  classId: 'custom-uuid-1234',
  grade: '고1',
  level: '응용',
  recent: '다항식',
  issue: '심화 연습',
  available: '수금 18:00',
  status: '접수',
  memo: '',
  trial: '',
  reason: '',
  assigned: ''
});
const migratedCustom = migrate(legacyWithCustom);
assert.deepEqual(migratedCustom.classes.map(c => c.id), ['A', 'custom-uuid-1234']);
assert.deepEqual(migratedCustom.requests.map(r => r.id), ['req-a-1', 'req-custom-1']);
// Idempotent when already v2
const migratedAgain = migrate(migratedCustom);
assert.equal(migratedAgain, migratedCustom);

console.log('PASS · 1학원1반 기본 데이터, 일회성 데이터 이전, 다중 학원·필터, 신청, 상태 변경, 정원, 중복 배정, 학생 공개 데이터, 반 등록·수정');
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const directory = mkdtempSync(join(tmpdir(), 'classdock-verify-'));
const child = spawn(process.execPath,[fileURLToPath(new URL('./server.mjs',import.meta.url))],{
  env:{...process.env, PORT:'', CLASSDOCK_HOST:'127.0.0.1', CLASSDOCK_PORT:'0', CLASSDOCK_DATA_DIR:directory}, stdio:['ignore','pipe','inherit']
});
const stopped = once(child,'exit');
try {
  const ready = await Promise.race([once(child.stdout,'data'),stopped.then(()=>{throw Error('서버 시작 실패');})]);
  const base = 'http://127.0.0.1:'+String(ready[0]).trim().split(' ').pop();
  async function call(path, body, cookie='', expected=200, headers={}){
    const res=await fetch(base+path,body===undefined ? {headers:{cookie,...headers}} : {
      method:'POST',headers:{cookie,'Content-Type':'application/json',...headers},body:JSON.stringify(body)
    });
    assert.equal(res.status,expected,path);
    return {data:await res.json(), cookie:res.headers.get('set-cookie')?.split(';')[0],setCookie:res.headers.get('set-cookie')};
  }
  assert.deepEqual((await call('/healthz')).data,{ok:true});
  const proxyHeaders={origin:base.replace('http:','https:'),'x-forwarded-proto':' https, http'};
  const account={role:'student',name:students[0]};
  const proxyLogin=await call('/api/account',account,'',200,proxyHeaders);
  for(const flag of ['HttpOnly','SameSite=Strict','Secure']) assert.ok(proxyLogin.setCookie.includes(flag));
  assert.deepEqual((await call('/api/state',undefined,proxyLogin.cookie)).data.account,account);
  await call('/api/account',account,'',403,{...proxyHeaders,origin:'https://other.example'});
  await call('/api/account',account,'',403,{...proxyHeaders,origin:base});
  const proxyLogout=await call('/api/logout',{},proxyLogin.cookie,200,proxyHeaders);
  assert.ok(proxyLogout.setCookie.includes('Secure') && proxyLogout.setCookie.includes('Max-Age=0'));
  const localLogin=await call('/api/account',account,'',200,{origin:base});
  assert.ok(!localLogin.setCookie.includes('Secure'));
  await call('/api/logout',{},localLogin.cookie);
  const preview=(await call('/api/state')).data;
  assert.deepEqual(Object.keys(preview).sort(),['account','classes']);
  assert.equal(preview.account,null);
  assert.deepEqual(Object.keys(preview.classes[0]).sort(),['school','start','teacher','title','week']);
  for(const api of ['academy','join','apply','review','class','live','reset']) await call('/api/'+api,{},'',401);
  const hiddenPaths=['/entry','/.private/data.json','/.private/public-demo.json','/.private/.access-code','/.public-demo/data.json','/data.json','/server.mjs','/rooms.mjs','/package.json','/render.yaml','/.gitignore','/start-classdock.cmd','/start-classdock.mjs'];
  for(const path of hiddenPaths) await call(path,undefined,'',404);
  const t=(await call('/api/account',{role:'teacher',name:'가상 윤솔 선생님'})).cookie;
  for(const path of hiddenPaths) await call(path,undefined,t,404);
  let u=(await call('/api/account',{role:'student',name:students[0]})).cookie;
  const academy={...seed().academies[0],name:'검수 학원'};
  const schools=(await call('/api/academy',academy,t)).data.academies;
  const academyId=schools.at(-1).id;
  assert.equal((await call('/api/state',undefined,u)).data.academies.length,2);
  for(let i=0;i<2;i++) assert.equal((await call('/api/join',{academyId},u)).data.memberships.length,1);
  await call('/api/reset',{},u,403);
  const live=async(cookie,action,params={},status=200)=>(await call('/api/live',{action,...params},cookie,status)).data;
  const {id:room}=await live(t,'start',{academyId,title:'시연 수업'});
  assert.equal((await live(u,'list'))[0].id,room);
  await live(u,'enter',{room});
  const {self:peer}=await live(u,'poll',{room});
  await live(u,'ask',{room});
  assert.equal((await live(t,'poll',{room})).guests[0].question,'waiting');
  await live(u,'accept',{room,peer},400);
  await live(t,'accept',{room,peer});
  assert.equal((await live(u,'poll',{room})).question,'allowed');
  await live(u,'finish',{room});
  assert.equal((await live(u,'poll',{room})).question,'idle');
  await live(t,'leave',{room});assert.deepEqual(await live(u,'list'),[]);
  await call('/api/apply',form,u);
  await call('/api/apply',form,u,400);
  const request=(await call('/api/state',undefined,t)).data.requests[0].id;
  for(const status of ['상담 중','체험 완료','배정 완료']) await call('/api/review',{id:request,...record,status},t);
  const result=(await call('/api/state',undefined,u)).data;
  assert.equal(result.requests[0].assigned,'A');
  assert.equal(result.classes[0].count,6);
  assert.ok(!('trial' in result.requests[0]) && !('memo' in result.requests[0]));
  assert.equal(JSON.parse(readFileSync(join(directory,'public-demo.json'),'utf8')).requests[0].assigned,'A');
  await call('/api/class',{...seed().classes[0],id:'A',cap:6},t);
  u=(await call('/api/account',{role:'student',name:students[8]},u)).cookie;
  assert.equal((await call('/api/state',undefined,u)).data.requests.length,0);
  await call('/api/apply',form,u);
  const otherRequest=(await call('/api/state',undefined,t)).data.requests[0].id;
  for(const status of ['상담 중','체험 완료']) await call('/api/review',{id:otherRequest,...record,status},t);
  await call('/api/review',{id:otherRequest,...record,status:'배정 완료'},t,400);
  const newClass=(await call('/api/class',{...seed().classes[0],id:'',title:'다른 반'},t)).data.classes.at(-1).id;
  await call('/api/review',{id:otherRequest,...record,status:'배정 완료',assigned:newClass,reason:''},t,400);
  await call('/api/review',{id:request,...record,status:'배정 완료'},t,400);
  const clean=(await call('/api/reset',{},t)).data;
  assert.equal(clean.academies.length,1);
  assert.equal(clean.classes[0].roster.length,5);
  assert.equal(clean.memberships.length+clean.requests.length,0);
  await call('/api/logout',{},t);
  assert.deepEqual((await call('/api/state',undefined,t)).data,preview);
  await call('/api/reset',{},t,401);
  console.log('PASS · 공개 미리보기·직접 로그인·경로 차단, 역할별 세션, 학원 등록·즉시 가입·중복 방지, 서버 상담·배정·개인 기록, 초기화와 로그아웃');
} finally {
  child.kill(); await stopped;
  rmSync(directory,{recursive:true});
}
