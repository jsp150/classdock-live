export const KEY = 'classdock.local.v1';
export const SCHEMA_VERSION = 2;
export const days = [...'월화수목금토일'];
export const students = ['새봄','여름','가을','겨울','보리','하늘','바다','누리','별하','다온','온유','푸름'].map(n => '가상 ' + n);
export const stages = ['접수','상담 중','체험 완료','배정 완료','대기','취소'];
export const levels = ['기초','기본','응용'];

const LEGACY_REMOVED_CLASS_IDS = new Set(['B','C','D','E','F']);

export function defaultAcademies(){
  return [{
    id: 'damsol',
    name: '담솔수학원',
    subject: '수학',
    gradeRange: '예비 고1',
    summary: '소수 정원(6~8명)으로 개념 이해부터 풀이 점검까지 차근차근 지도하는 가상 수학 학원입니다.',
    description: '담솔수학원은 집에서도 학원 정규반처럼 규칙적으로 공부할 수 있도록 운영하는 가상 수학 학원입니다. 학생의 시작 단원과 가능한 요일에 맞는 반을 안내하며, 상담과 체험을 거쳐 적합한 반에 배정합니다.',
    target: '예비 고1 학생 (기초 개념 정리부터 단계별 유형 연습까지)',
    method: '주 2회 · 회당 90분 소수 정규반(6~8명), 개념 설명과 대표 예제 풀이, 개별 질문 지도',
    isVirtual: true
  }];
}

function makeFallbackAcademy(name, id){
  return {
    id,
    name,
    subject: '수학',
    gradeRange: '예비 고1',
    summary: name + '의 정규반을 안내하는 가상 학원입니다.',
    description: name + '은 소수 정규반을 운영하는 가상 학원입니다. 상담과 체험을 통해 학생에게 맞는 반을 배정합니다.',
    target: '예비 고1 ~ 고등 학생',
    method: '주 2회 · 회당 90분 소수 정규반(6~8명), 개념 설명과 개별 질의응답',
    isVirtual: true
  };
}

export function seed(){
  const academies = defaultAcademies();
  const classes = [{
    id: 'A',
    academyId: 'damsol',
    title: '다항식 전개 기초 A반',
    unit: '다항식 전개',
    level: '기초',
    week: '화목',
    school: '담솔수학원',
    teacher: '윤솔',
    cap: 8,
    grade: '예비 고1',
    subject: '수학',
    start: '19:00',
    end: '20:30',
    roster: students.slice(1, 6)
  }];
  return { schemaVersion: SCHEMA_VERSION, academies, classes, requests: [] };
}

export function migrate(raw){
  if(!raw || typeof raw !== 'object') return seed();
  if(raw.schemaVersion >= SCHEMA_VERSION && Array.isArray(raw.academies) && Array.isArray(raw.classes) && Array.isArray(raw.requests)){
    return raw;
  }
  const baseAcademies = Array.isArray(raw.academies) && raw.academies.length
    ? raw.academies.map(a => ({ ...a }))
    : defaultAcademies();
  const byId = new Map(baseAcademies.map(a => [a.id, a]));
  const byName = new Map(baseAcademies.map(a => [a.name, a]));

  const ensureAcademy = (schoolName, preferredId) => {
    if(preferredId && byId.has(preferredId)) return byId.get(preferredId);
    const cleanName = typeof schoolName === 'string' && schoolName.trim() ? schoolName.trim() : '담솔수학원';
    if(byName.has(cleanName)) return byName.get(cleanName);
    let id = preferredId || ('academy-' + (baseAcademies.length + 1));
    while(byId.has(id)) id += '-x';
    const created = makeFallbackAcademy(cleanName, id);
    baseAcademies.push(created);
    byId.set(created.id, created);
    byName.set(created.name, created);
    return created;
  };

  const rawClasses = Array.isArray(raw.classes) ? raw.classes : [];
  let keptClasses = rawClasses
    .filter(c => c && !LEGACY_REMOVED_CLASS_IDS.has(c.id))
    .map(c => {
      const ac = ensureAcademy(c.school, c.academyId);
      return { ...c, academyId: ac.id, school: ac.name };
    });

  if(!keptClasses.length){
    keptClasses = seed().classes;
  }

  const keptIds = new Set(keptClasses.map(c => c.id));
  const rawRequests = Array.isArray(raw.requests) ? raw.requests : [];
  const keptRequests = rawRequests
    .filter(r => {
      if(!r) return false;
      if(r.id === 'sample' && !keptIds.has(r.classId) && !keptIds.has(r.assigned)) return false;
      return keptIds.has(r.classId) || (r.assigned && keptIds.has(r.assigned));
    })
    .map(r => {
      const copy = { ...r };
      if(copy.assigned && !keptIds.has(copy.assigned)){
        copy.assigned = '';
        if(copy.status === '배정 완료') copy.status = '체험 완료';
      }
      if(!keptIds.has(copy.classId) && copy.assigned && keptIds.has(copy.assigned)){
        copy.classId = copy.assigned;
      }
      return copy;
    });

  return {
    schemaVersion: SCHEMA_VERSION,
    academies: baseAcademies,
    classes: keptClasses,
    requests: keptRequests
  };
}

export function read(){
  const raw = localStorage.getItem(KEY);
  if(!raw) return seed();
  try {
    const parsed = JSON.parse(raw);
    const migrated = migrate(parsed);
    if(parsed?.schemaVersion !== migrated.schemaVersion){
      localStorage.setItem(KEY, JSON.stringify(migrated));
    }
    return migrated;
  } catch {
    return seed();
  }
}

export function must(condition, msg){ if(!condition) throw Error(msg); }
const filled = v => typeof v === 'string' && !!v.trim();

export function applyFor(s, input){
  const { classId, name, grade, level, recent, issue, available } = input;
  must(s.classes.some(c => c.id === classId) && students.includes(name) && [grade, level, recent, issue, available].every(filled), '학습 정보와 가능 시간을 모두 입력해 주세요.');
  must(!s.requests.some(r => r.name === name && r.classId === classId && r.status !== '취소'), '이 반에 이미 신청했어요. 내 신청에서 확인해 주세요.');
  must(!s.classes.find(c => c.id === classId).roster.includes(name), '이미 이 반에 배정된 학생입니다.');
  s.requests.unshift({ id: crypto.randomUUID(), classId, name, grade, level, recent, issue, available, status: '접수', memo: '', trial: '', reason: '', assigned: '' });
}

export function review(s, id, { status, memo, trial, reason, assigned }){
  const r = s.requests.find(x => x.id === id);
  must(r && !['배정 완료','취소'].includes(r.status), '이미 처리가 끝난 신청입니다.');
  const allowed = { '접수': ['상담 중','대기','취소'], '상담 중': ['체험 완료','대기','취소'], '체험 완료': ['배정 완료','대기','취소'], '대기': ['상담 중','취소'] };
  must(status === r.status || allowed[r.status].includes(status), '상담 진행 단계를 순서대로 선택해 주세요.');
  if(['체험 완료','배정 완료'].includes(status)) must(filled(trial), '체험 결과를 입력해 주세요.');
  if(status === '배정 완료'){
    const c = s.classes.find(x => x.id === assigned);
    must(c && c.roster.length < c.cap, '정원이 찬 반에는 배정할 수 없어요.');
    must(!c.roster.includes(r.name), '이미 배정된 학생입니다.');
    must(c.id === r.classId || filled(reason), '다른 반으로 배정하는 이유를 입력해 주세요.');
    c.roster.push(r.name);
  }
  Object.assign(r, { status, memo, trial, reason: status === '배정 완료' ? reason : '', assigned: status === '배정 완료' ? assigned : '' });
}

export function publicRequests(s, name){
  return s.requests.filter(r => r.name === name).map(({ id, classId, status, assigned, reason }) => ({ id, classId, status, assigned, reason }));
}

export function matches(c, f){
  return (!f.academyId || c.academyId === f.academyId)
    && (!f.q || (c.school + ' ' + c.title).includes(f.q))
    && ['grade','subject','level','unit'].every(k => !f[k] || c[k] === f[k])
    && (!f.week?.length || [...c.week].every(d => f.week.includes(d)))
    && (!f.start || c.start >= f.start)
    && (!f.end || c.end <= f.end);
}

export function saveClass(s, id, v){
  const old = s.classes.find(c => c.id === id);
  const academy = s.academies?.find(a => a.id === v.academyId || a.name === v.school);
  must([v.title, v.teacher, v.unit, v.grade, v.subject].every(filled) && !!academy && levels.includes(v.level), '반 정보를 모두 입력해 주세요.');
  must([...v.week].length === 2 && new Set(v.week).size === 2 && [...v.week].every(d => days.includes(d)), '수업 요일 두 개를 선택해 주세요.');
  const min = t => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
  must([v.start, v.end].every(t => /^([01]\d|2[0-3]):[0-5]\d$/.test(t)) && min(v.end) - min(v.start) === 90, '90분 수업 시간을 입력해 주세요.');
  must(Number.isInteger(v.cap) && v.cap >= 6 && v.cap <= 8 && v.cap >= (old?.roster.length || 0), '정원은 현재 인원 이상이며 6~8명이어야 합니다.');
  const payload = { ...v, academyId: academy.id, school: academy.name };
  if(old) Object.assign(old, payload);
  else s.classes.push({ ...payload, id: crypto.randomUUID(), roster: [] });
}

export async function change(fn){
  const commit = () => {
    const s = read();
    fn(s);
    localStorage.setItem(KEY, JSON.stringify(s));
  };
  await navigator.locks.request(KEY, commit);
}
