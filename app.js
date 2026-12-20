import {mountLive,leaveLive} from './live.js';
import {KEY,days,students,levels,stages,matches,must} from './model.js';

const $ = q => document.querySelector(q);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const options = (values, sel) => values.map(v => '<option ' + (v === sel ? 'selected' : '') + ' value="' + esc(v) + '">' + esc(v || '전체') + '</option>').join('');
const select = (name, label, values, value) => '<label>' + label + '<select name="' + name + '">' + options(values, value) + '</select></label>';
const input = (name, label, value = '', type = 'text', attrs = 'required') => '<label>' + label + '<input name="' + name + '" type="' + type + '" value="' + esc(value) + '" ' + attrs + '></label>';
const weekBox = week => '<fieldset><legend>가능 요일</legend>' + days.map(d => '<label><input type="checkbox" name="week" value="' + d + '" ' + (week.includes(d) ? 'checked' : '') + '><span>' + d + '</span></label>').join('') + '</fieldset>';
const btn = (label, go, id = '', cls = '') => '<button class="' + cls + '" data-go="' + go + '" data-id="' + esc(id) + '">' + label + '</button>';
const defaults = () => ({ q: '', grade: '', subject: '', unit: '', level: '', week: [], start: '', end: '' });

const people = { student: students, teacher: ['가상 윤솔 선생님'] };

let f = defaults();
let name = sessionStorage.getItem(KEY + '.student') || students[0];
let focusId = '';
let editId = '';
let selectedRole = 'student';
let aid = sessionStorage.getItem(KEY + '.academy') || 'damsol';
let cid = sessionStorage.getItem(KEY + '.class') || 'A';
let page = '';
let currentRouteKey = '';

function parseRoute(){
  const raw = (location.hash || '').replace(/^#/, '');
  const idx = raw.indexOf('/');
  if(idx === -1) return { page: raw, param: '' };
  return { page: raw.slice(0, idx), param: decodeURIComponent(raw.slice(idx + 1)) };
}

function syncRouteVars(){
  const r = parseRoute();
  page = r.page || '';
  if((page === 'academy' || page === 'courses') && r.param){
    if(r.param !== aid) f = defaults();
    aid = r.param;
    sessionStorage.setItem(KEY + '.academy', aid);
  }
  if((page === 'detail' || page === 'apply') && r.param){
    cid = r.param;
    sessionStorage.setItem(KEY + '.class', cid);
  }
}

let state = null;
function currentAccount(){ return state?.account; }
async function api(path, body){
  const response = await fetch(path, body === undefined ? {} : {
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)
  });
  const data = await response.json();
  if(!response.ok){
    if(response.status===401){state=null; render();}
    throw Error(data.error || '서버 연결을 확인해 주세요.');
  }
  state=data;
}
function academyForm(){
  return '<h1>학원 관리</h1><form id="academyCreate" class="panel"><h2>가상 학원 등록</h2><div class="pair">'+
    [['name','학원명'],['subject','과목'],['gradeRange','대상 학년'],['summary','한 줄 소개'],['description','상세 설명'],['target','수업 대상'],['method','수업 방식']].map(([k,v])=>input(k,v)).join('')+
    '</div><button class="primary">학원 등록</button></form><h2>등록된 학원</h2>'+state.academies.map(a=>'<article>'+esc(a.name)+'</article>').join('');
}
const price = '4주 25만 원 · 8주 총 50만 원';
const fee = price + ' · 교재비 별도 (시범 운영 가정)';
const time = c => [...c.week].join('·') + ' ' + c.start + '–' + c.end;
const tag = t => '<span class="tag">' + esc(t) + '</span>';
const plan = c => c.level === '응용'
  ? ['대표 유형 분석','조건 해석','식 변형','복합 유형','서술형 풀이','심화 문제','오답 분석','종합 문제']
  : ['개념과 기호','기본 연산','대표 예제','유형 연습','문장제','풀이 설명','오답 점검','종합 연습'];

function nextDate(c){
  const now = new Date();
  for(let i = 0; i <= 7; i++){
    const d = new Date(now);
    d.setDate(d.getDate() + i);
    const [h, m] = c.start.split(':');
    d.setHours(h, m, 0, 0);
    if(d > now && c.week.includes('일월화수목금토'[d.getDay()])){
      return d.toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'short' }) + ' ' + c.start;
    }
  }
  return '';
}

const dataForm = form => Object.fromEntries(new FormData(form));

function go(p, param = ''){
  page = p;
  if(p === 'academy' || p === 'courses'){
    const nextAid = param || aid;
    if(nextAid !== aid) f = defaults();
    aid = nextAid;
    sessionStorage.setItem(KEY + '.academy', aid);
  }
  if(p === 'detail' || p === 'apply'){
    cid = param || cid;
    sessionStorage.setItem(KEY + '.class', cid);
  }
  const nextHash = '#' + p + (param ? '/' + encodeURIComponent(param) : '');
  if(location.hash !== nextHash){
    currentRouteKey = nextHash;
    location.hash = nextHash;
  }
  render();
  window.scrollTo(0, 0);
  if(['teacher','classes','schools','academies','academy','mine'].includes(p))void refreshView();
}

function loginScreen(state){
  const c = state.classes[0];
  const preview = c
    ? `<div class="preview"><div class="previewHead"><b>정규반 미리보기</b><span>주 2회</span></div>
      <h3>${esc(c.title)}</h3><p>${esc(c.school)} · ${esc(c.teacher)} 선생님</p>
      <div class="calendar">${days.map(d => '<div class="' + (c.week.includes(d) ? 'lesson' : '') + '">' + d + '<b>' + (c.week.includes(d) ? esc(c.start) : '·') + '</b></div>').join('')}</div></div>`
    : '';
  return `<div class="entry"><section class="intro"><div class="overline">CLASSDOCK · 온라인 분원</div>
    <h1>나에게 맞는 학원 정규반,<br><strong>이제 집에서.</strong></h1>
    <p>등록된 학원의 소개를 살펴보고,<br>내 진도와 요일에 맞는 반을 찾아보세요.</p>
    ${preview}</section>
    <form id="login" class="loginBox"><div class="overline">DEMO LOGIN</div><h2>데모 로그인</h2>
    <fieldset><legend>역할</legend><div class="roles">${[['student','학생'],['teacher','선생님']].map(([k, v]) => '<label><input type="radio" name="role" value="' + k + '" ' + (selectedRole === k ? 'checked' : '') + '><span>' + v + '</span></label>').join('')}</div></fieldset>
    ${select('account', '가상 계정', people[selectedRole], people[selectedRole][0])}
    <button class="primary">선택한 계정으로 시작　→</button>
    <p>링크를 열면 누구나 학생 또는 선생님으로 체험할 수 있습니다. 실명이나 개인정보는 입력하지 마세요.</p></form></div>`;
}

function academiesView(s){
  return '<section class="findIntro"><div class="overline">ACADEMY DIRECTORY</div><h1>학원 찾기</h1><p>등록된 학원의 소개를 읽어본 뒤, 원하는 학원의 정규반을 찾아보세요.</p></section>'
    + '<div class="heading"><h2>등록된 학원 <em>' + s.academies.length + '</em></h2><span class="subNote">가상 시연 데이터</span></div>'
    + '<div class="cards academyCards">'
    + s.academies.map(a => {
        const count = s.classes.filter(c => c.academyId === a.id).length;
        return '<article>'
          + tag(a.isVirtual !== false ? '가상 학원' : '학원')
          + '<small>운영 중인 반 ' + count + '개</small>'
          + '<p>' + esc(a.subject) + ' · ' + esc(a.gradeRange) + '</p>'
          + '<h3>' + esc(a.name) + '</h3>'
          + '<p class="summary">' + esc(a.summary) + '</p>'
          + '<dl><dt>수업 대상</dt><dd>' + esc(a.target) + '</dd><dt>수업 방식</dt><dd>' + esc(a.method) + '</dd></dl>'
          + btn('학원 소개 보기　→', 'academy', a.id, 'wide')
          + '</article>';
      }).join('')
    + '</div>';
}

function academyDetail(s, a){
  const academyClasses = s.classes.filter(c => c.academyId === a.id);
  return btn('← 학원 목록', 'academies')
    + '<section class="panel academyDetail">'
    + '<div class="tagRow">' + tag(a.isVirtual !== false ? '가상 학원' : '학원') + tag(a.subject) + '</div>'
    + '<h1>' + esc(a.name) + '</h1>'
    + '<p class="lead">' + esc(a.description) + '</p>'
    + '<dl>'
    + '<dt>수업 대상</dt><dd>' + esc(a.target) + '</dd>'
    + '<dt>수업 방식</dt><dd>' + esc(a.method) + '</dd>'
    + '<dt>개설 정규반</dt><dd>' + academyClasses.length + '개</dd>'
    + '<dt>배정 절차</dt><dd>상담 신청 → 교사 상담·체험 → 적합한 반 배정 (유료 등록·결제는 별도 절차)</dd>'
    + '<dt>시연 고지</dt><dd>이 학원은 클래스독 기능 시연을 위한 가상 학원입니다.</dd>'
    + '</dl>'
    + '<div class="actions">' + (s.memberships.some(m=>m.academyId===a.id) ? '<span class="tag">가입 완료</span>' : btn('학원등록', 'join', a.id)) + btn('반 찾아보기　→', 'courses', a.id, 'primary') + '</div>'
    + '</section>';
}

function coursesView(s, a){
  const scoped = s.classes.filter(c => c.academyId === a.id);
  const hit = scoped.filter(c => matches(c, { ...f, academyId: a.id }));
  const chips = [f.grade, f.subject, f.unit, f.level, f.week.join('·'), [f.start, f.end].filter(Boolean).join('–'), f.q].filter(Boolean);
  return btn('← 학원 소개', 'academy', a.id)
    + '<section class="findIntro"><div class="overline">' + esc(a.name) + ' · 정규반</div><h1>' + esc(a.name) + ' 반 찾아보기</h1><p>이 학원에 개설된 반 중에서 시작 단원과 가능한 시간을 골라 보세요.</p></section>'
    + '<form id="filter" class="panel"><details ' + (matchMedia('(min-width:621px)').matches ? 'open' : '') + '><summary>검색 조건 <span>' + (chips.length ? chips.map(esc).join(' · ') : '전체 조건') + '</span></summary>'
    + '<div class="fields">'
    + input('q', '수업명', f.q, 'search', 'placeholder="수업 이름으로 검색"')
    + select('grade', '학년', ['','예비 고1','고1','고2'], f.grade)
    + select('subject', '과목', ['','수학','영어'], f.subject)
    + select('unit', '시작 단원', ['', ...new Set(scoped.map(c => c.unit))], f.unit)
    + select('level', '학습 단계', ['', ...levels], f.level)
    + '</div>'
    + '<div class="filters">' + weekBox(f.week) + input('start', '가능 시작', f.start, 'time', '') + input('end', '가능 종료', f.end, 'time', '') + '<button class="primary">조건 검색</button></div>'
    + '</details></form>'
    + '<div class="heading"><h2>정규반 <em>' + hit.length + '</em></h2>' + btn('조건 초기화', 'clear', a.id) + '</div>'
    + '<div class="cards">'
    + (hit.length
      ? hit.map(c => '<article>'
          + tag(c.count === c.cap ? '대기 접수' : '모집 중')
          + '<small>' + esc(c.grade) + ' · ' + esc(c.level) + '</small>'
          + '<p>' + esc(c.school) + ' · ' + esc(c.teacher) + ' 선생님</p>'
          + '<h3>' + esc(c.title) + '</h3>'
          + '<dl><dt>첫 단원</dt><dd>' + esc(c.unit) + '</dd><dt>시간표</dt><dd>' + esc(time(c)) + '</dd><dt>인원</dt><dd>' + c.count + ' / ' + c.cap + '명</dd><dt>시범 수강료</dt><dd>' + price + '</dd></dl>'
          + btn('반 상세 보기　→', 'detail', c.id, 'wide')
          + '</article>').join('')
      : '<p>조건에 맞는 반이 없습니다. 요일이나 시간을 넓혀 보세요.</p>')
    + '</div>';
}

function detail(c){
  const first = c.unit === '다항식 전개'
    ? '(x + 2)(x + 3)을 분배법칙으로 전개하고 같은 항을 모읍니다.'
    : c.unit + '의 대표 예제를 함께 풀고 풀이 과정을 말로 설명합니다.';
  return btn('← ' + esc(c.school) + ' 반 목록', 'courses', c.academyId)
    + '<section class="panel">' + tag(c.school) + '<h1>' + esc(c.title) + '</h1>'
    + '<p>' + esc(c.school) + '은 소수 정규반을 운영하는 가상 학원입니다. ' + esc(c.teacher) + ' 선생님이 예제 풀이와 개별 질문을 지도합니다.</p>'
    + '<dl><dt>수업 대상</dt><dd>' + esc(c.grade + ' ' + c.subject + ' · ' + c.level) + '</dd>'
    + '<dt>첫 단원</dt><dd>' + esc(c.unit) + '</dd>'
    + '<dt>선행 지식</dt><dd>' + (c.level === '응용' ? esc(c.unit) + ' 기본 문제 풀이' : '문자식의 계산과 분배법칙') + '</dd>'
    + '<dt>첫 수업 예시</dt><dd>' + esc(first) + '</dd>'
    + '<dt>주 2회 · 90분</dt><dd>' + esc(time(c)) + '</dd>'
    + '<dt>배정 인원</dt><dd>' + c.count + ' / ' + c.cap + '명</dd>'
    + '<dt>시범 수강료</dt><dd>' + fee + '</dd></dl>'
    + btn('상담 신청', 'apply', c.id, 'primary')
    + '<h2>8주 진도표</h2><ol class="weeks">' + plan(c).map((v, i) => '<li><b>' + (i + 1) + '주</b> ' + esc(c.unit) + ' · ' + v + '</li>').join('') + '</ol></section>';
}

function apply(c){
  return btn('← 반 상세', 'detail', c.id)
    + '<form class="panel narrow" id="apply"><h1>상담 신청</h1><h3>' + esc(c.title) + '</h3>'
    + '<p>선택한 계정으로 신청합니다. 시연 정보만 입력하세요.</p>'
    + '<div class="pair">'
    + input('name', '가상 학생 이름', name, 'text', 'readonly')
    + select('grade', '학년', ['예비 고1','고1','고2'], c.grade)
    + select('level', '현재 학습 수준', levels, c.level)
    + input('recent', '최근 배운 단원')
    + input('available', '가능한 요일·시간', time(c))
    + input('issue', '어려운 부분 · 상담 요청')
    + '</div><button class="primary">상담 접수하기</button></form>';
}

function mine(s){
  const rows = s.requests;
  return '<h1>내 신청</h1>' + tag(name)
    + rows.map(r => {
        const appliedClass = s.classes.find(x => x.id === r.classId);
        const c = s.classes.find(x => x.id === (r.assigned || r.classId)) || appliedClass;
        const title = c ? c.title : '이전 시연 반';
        const appliedTitle = appliedClass ? appliedClass.title : title;
        return '<article>' + tag(r.status) + '<h2>' + esc(title) + '</h2>'
          + '<p>신청한 반 · ' + esc(appliedTitle) + (c ? ' (' + esc(c.school) + ')' : '') + '</p>'
          + '<div class="steps">' + stages.slice(0, 4).map(v => '<span class="' + (v === r.status ? 'active' : '') + '">' + v + '</span>').join(' → ') + '</div>'
          + (r.assigned && c
            ? '<dl><dt>담당 교사</dt><dd>' + esc(c.teacher) + '</dd><dt>다음 수업</dt><dd>' + nextDate(c) + '</dd><dt>첫 단원</dt><dd>' + esc(c.unit) + '</dd><dt>준비물</dt><dd>필기구와 연습장</dd>' + (r.reason ? '<dt>배정 이유</dt><dd>' + esc(r.reason) + '</dd>' : '') + '</dl>'
              + '<p>등록 절차 · 학원과 일정 및 교재를 확인한 뒤 별도로 등록하세요. 현재는 반 배정 단계입니다.</p>'
            : '')
          + '</article>';
      }).join('')
    + (rows.length ? '' : '<p>아직 신청한 반이 없습니다. 학원 찾기에서 반을 선택해 상담을 신청해 보세요.</p>');
}

function teacher(s){
  const r = s.requests.find(x => x.id === focusId) || s.requests[0];
  focusId = r?.id || '';
  const closed = r && ['취소','배정 완료'].includes(r.status);
  const targets = { '접수': ['상담 중'], '상담 중': ['체험 완료'], '체험 완료': ['배정 완료'], '대기': ['상담 중'] };
  const classTitle = id => s.classes.find(c => c.id === id)?.title || '이전 시연 반';
  return '<div class="heading"><h1>상담 관리</h1>' + btn('반·학생 관리', 'classes') + '</div>'
    + '<div class="split"><article><h2>신청 목록</h2>'
    + (s.requests.length
      ? s.requests.map(x => btn(esc(x.name) + ' · ' + esc(x.status) + '<small>' + esc(classTitle(x.classId)) + '</small>', 'request', x.id, 'row ' + (x.id === r?.id ? 'chosen' : ''))).join('')
      : '<p>아직 접수된 상담 신청이 없습니다.</p>')
    + '</article>'
    + (r
      ? '<form class="panel" id="review"><h2>' + esc(r.name) + ' 상담 상세</h2><dl>'
        + [['신청한 반', classTitle(r.classId)], ['학년 · 수준', r.grade + ' · ' + r.level], ['최근 진도', r.recent], ['가능 시간', r.available], ['어려운 부분', r.issue]]
          .map(([k, v]) => '<dt>' + k + '</dt><dd>' + esc(v) + '</dd>').join('')
        + '</dl><fieldset ' + (closed ? 'disabled' : '') + '>'
        + select('status', '진행 상태', closed ? [r.status] : [...new Set([r.status, ...(targets[r.status] || []), '대기', '취소'])], r.status)
        + input('memo', '교사 내부 메모', r.memo, 'text', '')
        + input('trial', '체험 결과', r.trial, 'text', '')
        + '<label>배정할 반<select name="assigned">'
        + s.classes.map(c => '<option value="' + esc(c.id) + '" ' + (c.id === (r.assigned || r.classId) ? 'selected' : '') + '>' + esc(c.title) + ' (' + c.roster.length + '/' + c.cap + ')</option>').join('')
        + '</select></label>'
        + input('reason', '다른 반 배정 이유 (학생 공개)', r.reason, 'text', '')
        + (closed ? '' : '<button class="primary">상담 기록 저장</button>')
        + '</fieldset></form>'
      : '<section class="panel"><h2>상담 상세</h2><p>학생 계정으로 학원 소개를 보고 상담을 신청하면 이곳에서 바로 확인하고 배정할 수 있습니다.</p></section>')
    + '</div>';
}

function classes(s){
  const defaultAcademy = s.academies[0] || { id: 'damsol', name: '담솔수학원' };
  const c = s.classes.find(x => x.id === editId) || { academyId: defaultAcademy.id, school: defaultAcademy.name, grade: '예비 고1', subject: '수학', week: '화목', cap: 8, start: '19:00', end: '20:30', roster: [] };
  const academySelect = '<label>학원<select name="academyId">'
    + s.academies.map(a => '<option value="' + esc(a.id) + '" ' + (a.id === c.academyId ? 'selected' : '') + '>' + esc(a.name) + '</option>').join('')
    + '</select></label>';
  return btn('← 상담 관리', 'teacher')
    + '<h1>반·학생 관리</h1><div class="split"><article>'
    + btn('＋ 새 반 등록', 'new')
    + s.classes.map(x => btn(esc(x.title) + '<small>' + esc(x.school) + ' · ' + x.roster.length + ' / ' + x.cap + '명</small>', 'edit', x.id, 'row ' + (x.id === editId ? 'chosen' : ''))).join('')
    + '</article><form class="panel" id="manage"><h2>' + (editId ? '반 수정' : '새 반 등록') + '</h2>'
    + '<div class="pair">'
    + input('title', '반 이름', c.title)
    + academySelect
    + input('teacher', '담당 교사', c.teacher)
    + input('unit', '첫 단원', c.unit)
    + select('grade', '학년', ['예비 고1','고1','고2'], c.grade)
    + select('subject', '과목', ['수학','영어'], c.subject)
    + select('level', '단계', levels, c.level)
    + input('cap', '정원', c.cap, 'number', 'required min="6" max="8"')
    + input('start', '수업 시작', c.start, 'time')
    + input('end', '수업 종료', c.end, 'time')
    + '</div>'
    + weekBox(c.week).replace('가능 요일', '수업 요일')
    + '<button class="primary">반 저장</button><h3>배정 학생 목록</h3><p>' + esc(c.roster.join(' · ') || '배정된 학생이 없습니다.') + '</p></form></div>';
}

let refreshing=false;
let dirty=false;
document.addEventListener('input',e=>{if(e.target.closest('form'))dirty=true;});
function render(){
  dirty=false;
  leaveLive();
  const account = currentAccount();
  $('#reset').hidden = account?.role !== 'teacher';
  if(!account){
    $('#nav').innerHTML = '<span class="demoLabel">가상 계정 체험</span>';
    $('#app').innerHTML = loginScreen(state || {classes:[]});
    return;
  }
  const t = account.role === 'teacher';
  name = account.name;
  const pages = t ? ['teacher','classes','schools','live'] : ['academies','academy','courses','detail','apply','mine','live'];
  if(!pages.includes(page)){
    page = pages[0];
    history.replaceState(null, '', '#' + page);
  }
  const s = state;
  const a = s.academies.find(x => x.id === aid) || s.academies[0];
  if(a) aid = a.id;
  const c = s.classes.find(x => x.id === cid) || s.classes[0];
  if(c) cid = c.id;

  const navItems = t
    ? [['teacher','상담 관리'], ['classes','반·학생 관리'], ['schools','학원 관리'], ['live','실시간 수업']]
    : [['academies','학원 찾기'], ['mine','내 신청'], ['live','참여할 수 있는 수업']];
  const isActive = p => t ? page === p : (p === 'academies' ? !['mine','live'].includes(page) : p===page);
  $('#nav').innerHTML = '<span class="who">' + esc(account.name) + '</span>'
    + navItems.map(([p, title]) => btn(title, p, '', isActive(p) ? 'active' : '')).join('')
    + btn('로그아웃', 'logout', '', 'switch');

  const views = {
    academies: () => academiesView(s),
    academy: () => academyDetail(s, a),
    courses: () => coursesView(s, a),
    detail: () => detail(c),
    apply: () => apply(c),
    mine: () => mine(s),
    live: () => '<h1>'+(t?'실시간 수업':'참여할 수 있는 수업')+'</h1><section id="liveRoot"></section>',
    schools: academyForm,
    teacher: () => teacher(s),
    classes: () => classes(s)
  };
  $('#app').innerHTML = (views[page] || (() => academiesView(s)))();
  if(page==='live')mountLive(s);
}

let timer;
function notice(v){
  $('#notice').textContent = v;
  clearTimeout(timer);
  timer = setTimeout(() => $('#notice').textContent = '', 4500);
}

document.addEventListener('click', async e => {
  const b = e.target.closest('[data-go]');
  if(!b) return;
  e.preventDefault();
  let p = b.dataset.go;
  const id = b.dataset.id;
  if(p === 'brand'){
    const account = currentAccount();
    if(!account) return;
    go(account.role === 'teacher' ? 'teacher' : 'academies');
    return;
  }
  if(p === 'join'){
    try { await api('/api/join',{academyId:id}); render(); notice('학원에 가입했습니다.'); }
    catch(error){ notice(error.message); }
    return;
  }
  if(p === 'logout'){
    try { await api('/api/logout',{}); }
    catch(error){ notice(error.message); return; }
    focusId = editId = '';
    selectedRole = 'student';
    f = defaults();
    go('login');
    return;
  }
  if(p === 'clear'){
    f = defaults();
    go('courses', id || aid);
    return;
  }
  if(p === 'request'){
    focusId = id;
    go('teacher');
    return;
  }
  if(p === 'new' || p === 'edit'){
    editId = id;
    go('classes');
    return;
  }
  if(p === 'teacher' && page !== 'teacher') focusId = '';
  if(p === 'academy' || p === 'courses'){
    go(p, id || aid);
    return;
  }
  if(p === 'detail' || p === 'apply'){
    go(p, id || cid);
    return;
  }
  go(p);
});

document.addEventListener('change', e => {
  if(e.target.name === 'role'){
    selectedRole = e.target.value;
    document.querySelector('[name=account]').innerHTML = options(people[selectedRole], people[selectedRole][0]);
  }
});

document.addEventListener('submit', async e => {
  e.preventDefault();
  const form = e.target;
  const v = dataForm(form);
  const week = new FormData(form).getAll('week');
  try {
    if(form.id === 'academyCreate'){await api('/api/academy',v); render(); notice('학원을 등록했습니다.'); return;}
    if(form.id === 'login'){
      must(people[v.role]?.includes(v.account), '데모 계정을 선택해 주세요.');
      await api('/api/account',{role:v.role,name:v.account});
      focusId = '';
      f = defaults();
      go(v.role === 'teacher' ? 'teacher' : 'academies');
      return;
    }
    if(form.id === 'filter'){
      must(!v.start || !v.end || v.start < v.end, '종료 시간은 시작 시간 이후여야 합니다.');
      f = { ...v, q: v.q.trim(), week };
      render();
      $('.heading')?.scrollIntoView();
      return;
    }
    if(form.id === 'apply'){
      await api('/api/apply',{...v,classId:cid});
      go('mine');
      notice('상담 신청이 접수됐습니다.');
      return;
    }
    if(form.id === 'review'){
      await api('/api/review',{...v,id:focusId});
      render();
      notice('상담 기록을 저장했습니다.');
      return;
    }
    if(form.id === 'manage'){
      await api('/api/class',{...v,id:editId,week:week.join(''),cap:Number(v.cap)});
      render();
      notice('반 정보를 저장했습니다.');
      return;
    }
  } catch(error){
    notice(error.message);
  }
});

$('#reset').onclick = async () => {
  if(!confirm('모든 참여자의 학원·가입·반·상담 기록을 초기화할까요?')) return;
  try {await api('/api/reset',{});} catch(error){notice(error.message);return;}
  for(const k of ['student','class','academy']) sessionStorage.removeItem(KEY + '.' + k);
  f = defaults();
  name = students[0];
  aid = 'damsol';
  cid = 'A';
  editId = focusId = '';
  const account = currentAccount();
  go(account?.role === 'teacher' ? 'teacher' : 'academies');
  notice('시연 데이터를 초기화했습니다.');
};

window.addEventListener('hashchange', () => {
  if(location.hash === currentRouteKey){
    currentRouteKey = '';
    return;
  }
  currentRouteKey = '';
  syncRouteVars();
  render();
});

syncRouteVars();
try {await api('/api/state');} catch(error){notice(error.message);}
render();

async function refreshView(){
  if(refreshing || dirty || !state?.account || !['teacher','classes','schools','academies','academy','mine'].includes(page)) return;
  refreshing=true;
  const before=state, beforePage=page;
  try {
    const response=await fetch('/api/state');
    if(before!==state) return;
    if(response.status===401){state=null; render(); return;}
    if(!response.ok) return;
    const next=await response.json();
    if(beforePage===page && !dirty && before===state && JSON.stringify(next)!==JSON.stringify(state)){state=next; render();}
  } catch{} finally{refreshing=false;}
}
setInterval(()=>{if(!document.hidden)void refreshView();},1500);
