(function(){
'use strict';
const BASE = location.pathname.replace(/\/+$/, '');
const SUBJ = [['math','Математика',400],['sandyq','Сандық сипаттама',300],['nat','Жаратылыстану',200],['eng','Ағылшын',200],['kaz','Қазақ тілі',200],['rus','Орыс тілі',200]];
const SNAME = {math:'Математика',sandyq:'Сандық сипаттама',nat:'Жаратылыстану',eng:'Английский',kaz:'Қазақ тілі',rus:'Русский язык'};
const MONN = ['Январь','Февраль','Март','Апрель','Май','Июнь','Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь'];
const MON = k => MONN[+k.slice(5,7)-1] + (k.slice(0,4) !== String(new Date().getFullYear()) ? ' ' + k.slice(0,4) : '');
const ROLE = {admin:'Администратор', curator:'Куратор', teacher:'Учитель', parent:'Родитель'};
const CT_PICK = () => Object.entries(CTYPE).filter(([k]) => k !== 'note');
const CTYPE = {note:['Сабақтан · С урока','p-g','t-hw'], praise:['Похвала','p-ok',''], work:['Над чем работать','p-warn','t-work'], hw:['Домашнее задание','p-g','t-hw'], beh:['Поведение / посещаемость','p-bad','t-beh']};
const TPL = {
  praise:['Хорошо поработал(а) на уроке, видно старание.','Результат вырос — спасибо за домашнюю работу.','Активно отвечает, помогает другим.'],
  work:['Нужно закрепить тему: ','Есть пробел в базовой теме, дома 15 минут в день на: ','Ошибки из-за невнимательности — проверять ответ перед сдачей.'],
  hw:['Дома: 5 задач на тему ','Повторить правило и сделать упражнение: ','Прочитать текст и пересказать основную мысль.'],
  beh:['Опоздал(а) на урок.','Не сделал(а) домашнее задание.','Отвлекается на уроке, прошу поговорить дома.'],
};
const today = new Date(Date.now() + 5*3600e3).toISOString().slice(0,10);
const curMonth = today.slice(0,7);

let S = null, busy = false, showPass = false;

// ---------- утилиты
const $ = s => document.querySelector(s);
const el = (t, a, ...ch) => { const e = document.createElement(t); if (a) for (const [k,v] of Object.entries(a)) { if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v != null && v !== false) e.setAttribute(k, v); } for (const c of ch.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : String(c)); return e; };
const toast = m => { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('on'), 2600); };
const fmtD = d => { const [y,m,dd] = d.split('-'); return `${+dd}.${m}.${y}`; };
const normPh = p => (p || '').replace(/\D/g,'').replace(/^8/,'7').slice(-10);
const total = arr => arr && arr.length === 6 && arr.every(v => v != null) ? arr.reduce((a,b) => a+b, 0) : null;
const pctC = p => p >= 75 ? 'var(--ok)' : p >= 50 ? 'var(--warn)' : 'var(--bad)';
const dSpan = d => d == null ? el('span',{class:'muted'},'—') : el('span',{class: d > 0 ? 'up' : d < 0 ? 'dn' : ''}, (d > 0 ? '+' : '') + d);
const inp = (attrs) => el('input', Object.assign({class:'in'}, attrs));

async function api(action, payload) {
  if (DEMO && !['logout','change_password'].includes(action)) { const r = await demoApi(action, payload || {}); setTimeout(demoRefresh, 0); return r; }
  return realApi(action, payload);
}
async function realApi(action, payload) {
  if (busy && action !== 'qmark_set' && action !== 'score_set') { toast('Подождите…'); return null; }
  busy = true;
  try {
    const r = await fetch(BASE + '/api', {method:'POST', credentials:'same-origin', headers:{'content-type':'application/json','x-zk':'1'}, body: JSON.stringify({action, ...payload})});
    const j = await r.json().catch(() => ({error:'Нет связи с сервером'}));
    if (!r.ok) { toast(j.error || 'Ошибка'); if (r.status === 401 && S && S.me) await load(); return null; }
    return j;
  } catch(e) { toast('Нет интернета. Попробуйте ещё раз.'); return null; }
  finally { busy = false; }
}
async function load() {
  if (DEMO) { S = DEMO.S; render(); return; }
  try { const r = await fetch(BASE + '/api', {credentials:'same-origin', cache:'no-store'}); S = await r.json(); }
  catch(e) { S = {me:null, offline:true}; }
  render();
}
const reload = async (msg) => { if (msg) toast(msg); await load(); };

// ---------- данные сотрудника
const sById = id => (S.students || []).find(s => s.id === +id) || (S.kids || []).find(s => s.id === +id);
const staffName = id => ((S.staff || []).find(x => x.id === id) || {}).name || '—';
const groups = () => [...new Set((S.students || []).map(s => s.group))].sort();
const MKEYS = () => { const ks = (S.months || []).map(m => m.month); return [...new Set(ks)].sort(); };
const isPub = m => !!(S.months || []).find(x => x.month === m && x.published);
const pubMonths = () => MKEYS().filter(isPub);
const grpOf = (s, m) => (s.mgrp && s.mgrp[m]) || s.group;
const hasDiag = s => !!s.diagNone || (S.sfiles || []).some(f => f.student_id === s.id);
const isNew = s => !!s.addedAt && Date.now() - Date.parse(s.addedAt) < 45 * 864e5 && !hasDiag(s) && !Object.values(s.months || {}).some(v => v && v.some(x => x != null));
const grpAvg = (g, m) => { const xs = (S.students || []).filter(s => grpOf(s, m) === g && total(s.months[m]) != null).map(s => total(s.months[m])); return xs.length ? Math.round(xs.reduce((a,b)=>a+b,0)/xs.length) : null; };
const can = p => !!(S.me && (S.me.owner || (S.me.perms || []).includes(p)));
const mySubj = () => can('all_subjects') ? SUBJ.map(x => x[0]) : S.me.subj;
const ADMIN_PERMS = ['reports_view','month_publish','parents_manage','students_manage','staff_manage','settings_manage'];
const topicsFor = k => [...new Set([...(S.qtests || []).filter(q => q.subj === k).flatMap(q => q.topics), ...(S.lessons || []).filter(l => l.subj === k).map(l => l.topic), ...(S.students || []).flatMap(s => s.weak.filter(w => SNAME[k] === w.subj || (k === 'eng' && w.subj === 'Английский')).map(w => w.topic))])].sort();
function qtStats(q, sids) {
  const top = [...new Set(q.topics)];
  return top.map(t => { const idx = q.topics.map((x,i) => x === t ? i : -1).filter(i => i >= 0);
    const per = sids.filter(id => q.marks[id] && idx.some(i => '01'.includes(q.marks[id][i]))).map(id => { const ok = idx.filter(i => q.marks[id][i] === '1').length, all = idx.filter(i => '01'.includes(q.marks[id][i])).length; return {id, ok, all, p: all ? Math.round(ok/all*100) : null}; });
    const ok = per.reduce((a,x) => a + x.ok, 0), all = per.reduce((a,x) => a + x.all, 0);
    return {t, n: idx.length, p: all ? Math.round(ok/all*100) : null, per, bad: per.filter(x => x.p != null && x.p < 50)}; }).sort((a,b) => (a.p ?? 101) - (b.p ?? 101));
}

// ================= КАРКАС =================
function render() {
  const A = $('#app'); A.replaceChildren(); const who = $('#who'); who.replaceChildren();
  if (!S) return;
  if (S.offline) { A.append(el('div',{class:'wrap narrow'}, el('div',{class:'card'}, el('h2',null,'Нет связи'), el('p',{class:'muted'},'Проверьте интернет и обновите страницу.')))); return; }
  if (!S.me) { A.append(S.needSetup ? setupView() : loginView()); return; }
  who.append(el('span',{class:'nm'}, `${S.me.name} · ${S.me.roleName}  `), el('button',{onclick: () => { showPass = true; render(); }}, '🔑 Пароль'), ' ', el('button',{onclick: async () => { DEMO = null; await api('logout',{}); showPass = false; await load(); }}, 'Выйти'));
  if (S.me.temp || showPass) { A.append(passView(S.me.temp)); return; }
  if (!DEMO && S.me.needOnboarding) { startDemo(); return; }
  if (!DEMO && S.me.role !== 'parent') who.prepend(el('button',{onclick: () => { if (confirm('Открыть обучение на демо-данных? Ваши настоящие данные не изменятся.')) startDemo(); }}, '🎓', el('span',{class:'bl'},' Обучение')), ' ');
  if (S.me.role === 'parent') A.append(parentHome());
  else if (S.me.owner || ADMIN_PERMS.some(can)) A.append(adminView());
  else A.append(teacherView());
  if (DEMO) { A.append(demoPanel()); setTimeout(demoHighlight, 0); }
  setTimeout(() => document.querySelectorAll('.tabs').forEach(t => { const b = t.querySelector('.on'); if (b && t.scrollWidth > t.clientWidth) t.scrollLeft = b.offsetLeft - t.clientWidth / 2 + b.offsetWidth / 2; }), 0);
}

// ================= ПЕРВЫЙ ЗАПУСК / ВХОД / ПАРОЛЬ =================
function setupView() {
  const w = el('div',{class:'wrap', style:'max-width:440px'}); w.append(el('h1',{style:'margin-top:20px'},'Первый запуск'));
  const c = el('div',{class:'card'}); c.append(el('p',{class:'muted'},'Создайте учётную запись администратора центра. Это делается один раз — после этого форма исчезнет.'));
  const n = inp({type:'text', placeholder:'Имя администратора'}), p = inp({type:'tel', placeholder:'Номер: +7 7__ ___ __ __'}), pw = inp({type:'password', placeholder:'Пароль: от 6 символов, буквы и цифры'});
  c.append(n, p, pw, el('button',{class:'btn wide', onclick: async () => { if (await api('setup', {name:n.value, phone:p.value, pass:pw.value})) { toast('Администратор создан — войдите'); await load(); } }}, 'Создать администратора'));
  w.append(c); return w;
}
function loginView() {
  const w = el('div',{class:'wrap', style:'max-width:440px'});
  w.append(el('h1',{style:'margin-top:20px'},'Вход в кабинет Zerdeli'));
  const c = el('div',{class:'card'});
  c.append(el('p',{class:'muted'},'Номер телефона и пароль выдаёт администратор центра Zerdeli на Гагарина 93.'));
  const ph = inp({type:'tel', autocomplete:'username', placeholder:'Номер: +7 7__ ___ __ __'});
  const pw = inp({type:'password', autocomplete:'current-password', placeholder:'Пароль'});
  const go = async () => { if (normPh(ph.value).length !== 10) return toast('Введите номер полностью: 10 цифр после +7'); if (await api('login', {phone: ph.value, pass: pw.value})) await load(); };
  [ph, pw].forEach(x => x.addEventListener('keydown', e => { if (e.key === 'Enter') go(); }));
  c.append(ph, pw, el('button',{class:'btn wide', onclick: go}, 'Войти'), el('p',{class:'muted small', style:'margin:10px 0 0'},'Забыли пароль? Позвоните администратору — он выдаст новый временный пароль.'));
  w.append(c); setTimeout(() => ph.focus(), 50); return w;
}
function passView(forced) {
  const w = el('div',{class:'wrap', style:'max-width:440px'}); w.append(el('h1',{style:'margin-top:20px'}, forced ? 'Придумайте свой пароль' : 'Смена пароля'));
  const c = el('div',{class:'card'});
  if (forced) c.append(el('p',{class:'muted'},'Вы вошли по временному паролю от администратора. Придумайте свой — администратор его знать не будет.'));
  const o = inp({type:'password', autocomplete:'current-password', placeholder:'Текущий пароль'});
  const n1 = inp({type:'password', autocomplete:'new-password', placeholder:'Новый пароль: от 6 символов, буквы и цифры'});
  const n2 = inp({type:'password', autocomplete:'new-password', placeholder:'Повторите новый пароль'});
  const askName = forced && S.me.role === 'parent' && /^Родитель:/.test(S.me.name);
  const fio = inp({type:'text', autocomplete:'name', placeholder:'Ваше имя и фамилия, например: Айгерим Сапарова'});
  if (askName) c.append(el('p',{class:'small', style:'margin:0 0 4px'}, el('b',null,'Как к вам обращаться?'), ' Учителя увидят это имя.'), fio);
  if (!forced) c.append(o);
  c.append(n1, n2, el('button',{class:'btn wide', onclick: async () => {
    if (askName && fio.value.trim().split(/\s+/).length < 2) return toast('Впишите имя и фамилию');
    if (n1.value !== n2.value) return toast('Пароли не совпадают');
    if (await api('change_password', {old: o.value, pass: n1.value, ...(askName ? { name: fio.value.trim() } : {})})) { showPass = false; await reload('Готово! Добро пожаловать'); }
  }}, 'Сохранить пароль'));
  if (!forced) c.append(el('button',{class:'btn sec wide', style:'margin-top:8px', onclick: () => { showPass = false; render(); }}, 'Отмена'));
  w.append(c); return w;
}

// ================= РОДИТЕЛЬ =================
let pKid = null;
function parentHome() {
  const kids = S.kids || [];
  if (!kids.length) return el('div',{class:'wrap narrow'}, el('div',{class:'card'}, el('p',null,'К вашему номеру пока не привязан ни один ребёнок. Обратитесь к администратору центра.')));
  if (!kids.some(k => k.id === pKid)) pKid = kids[0].id;
  const w = el('div');
  if (kids.length > 1) { const sg = el('div',{class:'seg'}); kids.forEach(k => sg.append(el('button',{class: k.id === pKid ? 'on' : '', onclick: () => { pKid = k.id; pSubj = null; render(); }}, k.name.split(' ')[0]))); w.append(el('div',{class:'wrap narrow', style:'padding-bottom:0'}, sg)); }
  w.append(parentView(kids.find(k => k.id === pKid)));
  return w;
}
let pSubj = null, pOpen = null;
const ST = p => p == null ? ['нет данных','p-g','var(--g)'] : p >= 80 ? ['Освоено','p-ok','var(--ok)'] : p >= 50 ? ['В процессе','p-warn','var(--warn)'] : ['Нужна помощь','p-bad','var(--bad)'];
const SICON = {math:'🔢', sandyq:'🧩', nat:'🌿', eng:'🇬🇧', kaz:'🇰🇿', rus:'📖'};
function topicLib(subj, t, fix) {
  const L = (TLIB[subj] || {})[t];
  if (L) return {why: L[0], fix: L[1], fast: L[2]};
  if (subj === 'eng' && /^Vocabulary/.test(t)) return {why: TLIB._vocab[0], fix: TLIB._vocab[1], fast: TLIB._vocab[2]};
  return fix ? {fix} : null;
}
function kidTopics(s, subj) {
  const out = [];
  s.qtests.filter(q => q.subj === subj).forEach(q => {
    const by = {};
    q.topics.forEach((t, i) => { const ch = q.marks[i]; if (!t || ch == null || ch === '-' ) return; const o = by[t] = by[t] || {t, ok:0, all:0, wrong:[]}; o.all++; if (ch === '1') o.ok++; else o.wrong.push(i+1); });
    const ts = Object.values(by).map(o => ({...o, p: Math.round(o.ok/o.all*100), lib: topicLib(subj, o.t, q.fix && q.fix[o.t])}));
    if (ts.length) out.push({title: q.title, month: q.month, kind:'q', topics: ts, ok: ts.reduce((a,x) => a+x.ok, 0), all: ts.reduce((a,x) => a+x.all, 0)});
  });
  const src = {};
  (s.topicScores || []).filter(t => t.subj === subj).forEach(t => { const k = t.month + '|' + t.source; (src[k] = src[k] || {title: t.source, month: t.month, kind:'d', topics:[]}).topics.push({t: t.topic, p: t.pct, ok: t.ok, all: t.n, wrong: [], lib: topicLib(subj, t.topic)}); });
  out.push(...Object.values(src));
  out.forEach(x => x.topics.sort((a, b) => (a.p ?? 101) - (b.p ?? 101)));
  return out.sort((a, b) => b.month.localeCompare(a.month));
}
function heroCard(s, ga) {
  const ms = Object.keys(s.months).sort();
  const msT = ms.filter(m => total(s.months[m]) != null);
  const m = ms[ms.length-1], pv = ms[ms.length-2];
  const tot = m && total(s.months[m]), d = pv && tot != null && total(s.months[pv]) != null ? tot - total(s.months[pv]) : null;
  const g = m && ga(m);
  if (!msT.length) return el('div',{class:'card'}, el('div',{class:'l muted'}, 'Айлық тест / Месячный тест'), el('p',{class:'muted', style:'margin:6px 0 0'}, 'Нәтиже әлі жарияланған жоқ — жарияланғанда осында шығады / Результатов пока нет — появятся здесь, когда центр их опубликует.'));
  // итог месяца
  const hero = el('div',{class:'card hero'});
  hero.append(el('div',{class:'l'}, m ? `Месячный тест · ${MON(m)}` : 'Месячный тест'),
    el('div',{class:'hv'}, tot ?? '—', el('span',null,' / 1500'), d != null ? el('span',{class:'chip ' + (d >= 0 ? 'up' : 'dn')}, (d > 0 ? '+' : '') + d + ' за месяц') : null),
    tot != null && g != null ? el('div',{class:'muted'}, tot >= g ? `Выше среднего по группе на ${tot-g} (среднее ${g})` : `Ниже среднего по группе на ${g-tot} (среднее ${g})`) : null);
  // главное
  const tips = [];
  if (m && pv) {
    const ch = SUBJ.map(([k, nm], i) => ({k, nm, d: s.months[m][i] != null && s.months[pv][i] != null ? s.months[m][i] - s.months[pv][i] : null})).filter(x => x.d != null);
    const up = ch.filter(x => x.d > 0).sort((a, b) => b.d - a.d)[0], dn = ch.filter(x => x.d < 0).sort((a, b) => a.d - b.d)[0];
    if (up) tips.push(['▲', `Лучший рост — ${up.nm}: +${up.d}`]);
    if (dn) tips.push(['▼', `Больше всего просел — ${dn.nm}: ${dn.d}. Откройте предмет, чтобы увидеть, какие темы подтянуть.`]);
  }
  const red = SUBJ.reduce((a, [k]) => a + kidTopics(s, k).slice(0,1).reduce((b, x) => b + x.topics.filter(t => t.p != null && t.p < 50).length, 0), 0);
  if (red) tips.push(['●', `Тем, где нужна помощь: ${red}. Внутри каждого предмета — что это за тема и как помочь дома за 10 минут в день.`]);
  if (tips.length) hero.append(el('div',{class:'tips'}, tips.map(([i, t]) => el('div',null, el('b',null,i), ' ', t))));
  if (msT.length > 1) hero.append(lineChart(msT.map(x => ({l: MON(x), v: total(s.months[x]), g: ga(x)}))));
  return hero;
}
function subjGrid(s, onPick) {
  const ms = Object.keys(s.months).sort(), m = ms[ms.length-1], pv = ms[ms.length-2];
  const grid = el('div',{class:'subjgrid'});
  SUBJ.forEach(([k, nm, mx], i) => {
    const v = m ? s.months[m][i] : null, o = pv ? s.months[pv][i] : null, p = v != null ? Math.round(v/mx*100) : null;
    const src = kidTopics(s, k)[0]; const bad = src ? src.topics.filter(t => t.p != null && t.p < 50).length : 0;
    grid.append(el('button',{class:'scard', onclick: () => onPick(k)},
      el('div',{class:'sh'}, el('span',{class:'si'}, SICON[k]), el('span',{class:'sn'}, nm)),
      el('div',{class:'sv'}, v ?? '—', el('span',null,` / ${mx}`), o != null && v != null ? el('span',{class:'chip ' + (v-o >= 0 ? 'up' : 'dn')}, (v-o > 0 ? '+' : '') + (v-o)) : null),
      v != null ? el('div',{class:'bar'}, el('i',{style:`width:${Math.max(3, p || 0)}%;background:${pctC(p || 0)}`})) : null,
      el('div',{class:'sf'}, src ? (bad ? el('span',{class:'pill p-bad'}, `${bad} ${bad === 1 ? 'тема' : bad < 5 ? 'темы' : 'тем'} — нужна помощь`) : el('span',{class:'pill p-ok'},'по темам всё хорошо')) : el('span',{class:'muted small'},'разбор по темам — после теста'), el('span',{class:'go'},'→'))));
  });
  return grid;
}
function parentNav(s) {
  return { staff: false, back: () => { pSubj = null; render(); scrollTo({top:0}); }, open: () => pOpen, setOpen: v => { pOpen = v; render(); },
    gs: (mm, k) => ((S.groupSubjAvg || []).find(x => x.group === grpOf(s, mm) && x.month === mm && x.subj === k) || {}).avg ?? null, gt: () => null };
}
function parentView(s) {
  if (pSubj) return subjView(s, pSubj, parentNav(s));
  const w = el('div',{class:'wrap narrow'}); const first = s.name.split(' ')[0];
  w.append(el('h1',null,s.name), el('p',{class:'muted'}, `Тобы / Группа ${s.group} · Zerdeli, Гагарина 93`));
  w.append(pJournal(s));
  w.append(activityCard(s, null));
  w.append(heroCard(s, mm => ((S.groupAvg || []).find(x => x.group === grpOf(s, mm) && x.month === mm) || {}).avg ?? null));
  { const pg = (S.grid && S.grid.blocks || []).length ? parentGrid(s.group) : null; if (pg) w.append(pg); else if (S.schedule) w.append(scheduleCard(S.schedule, s.group)); }
  // предметы
  w.append(el('h2',{style:'margin:22px 0 4px'},'Пәндер / Предметы'), el('p',{class:'muted small', style:'margin:0 0 10px'},'Пәнді басыңыз — тақырыптар мен кеңестер / Нажмите на предмет — темы и советы.'));
  w.append(subjGrid(s, k => { pSubj = k; pOpen = null; render(); scrollTo({top:0}); }));
  // комментарии
  const unread = s.comments.filter(c => !c.read && c.type !== 'note').length;
  const c2 = el('div',{class:'card', style:'margin-top:18px'}); c2.append(el('h2',null,'Мұғалім пікірлері / Комментарии учителей', unread ? el('span',{class:'pill p-bad', style:'margin-left:8px;vertical-align:middle'}, `${unread} новых`) : null));
  if (!s.comments.filter(c => c.type !== 'note').length) c2.append(el('p',{class:'muted'},'Әзірге пікір жоқ / Пока комментариев нет.'));
  s.comments.filter(c => c.type !== 'note').forEach(c => c2.append(commentEl({...c, read: c.read}, true)));
  if (unread) api('comment_read', {sid: s.id}).then(r => { if (r) s.comments.forEach(c => c.read = 1); });
  w.append(c2);
  w.append(el('p',{class:'muted small'},'Вы видите данные только своего ребёнка. Результаты других детей не показываются — только среднее по группе.'));
  return w;
}
function subjView(s, k, nav) {
  const i = SUBJ.findIndex(x => x[0] === k), [, nm, mx] = SUBJ[i];
  const w = el('div',{class:'wrap narrow'});
  w.append(el('button',{class:'btn sec sm', onclick: () => nav.back()}, '← Все предметы'));
  w.append(el('h1',{style:'margin-top:12px'}, SICON[k] + ' ' + nm), el('p',{class:'muted'}, `${s.name} · группа ${s.group}`));
  const ms = Object.keys(s.months).sort().filter(m => s.months[m][i] != null);
  const m = ms[ms.length-1], pv = ms[ms.length-2], v = m ? s.months[m][i] : null, o = pv ? s.months[pv][i] : null;
  const gs = mm => nav.gs(mm, k);
  const g = m && gs(m);
  const k3 = el('div',{class:'grid g3 k3s'});
  k3.append(el('div',{class:'card kpi'}, el('div',{class:'l'}, m ? `Балл · ${MON(m)}` : 'Балл'), el('div',{class:'v'}, v ?? '—', el('span',{class:'muted', style:'font-size:15px'}, ` / ${mx}`)), el('div',{class:'s'}, v != null ? `${Math.round(v/mx*100)}% от максимума` : 'результатов пока нет')));
  k3.append(el('div',{class:'card kpi'}, el('div',{class:'l'},'К прошлому месяцу'), el('div',{class:'v'}, o != null ? dSpan(v - o) : '—'), el('div',{class:'s'}, o != null ? `${MON(pv)}: ${o}` : 'первый тест')));
  k3.append(el('div',{class:'card kpi'}, el('div',{class:'l'},'Среднее по группе'), el('div',{class:'v'}, g ?? '—'), el('div',{class:'s'}, v != null && g != null ? (v >= g ? `выше на ${v-g}` : `ниже на ${g-v}`) : '')));
  w.append(k3);
  if (ms.length > 1) w.append(el('div',{class:'card'}, el('h2',null,'Как меняется балл'), lineChart(ms.map(x => ({l: MON(x), v: s.months[x][i], g: gs(x)})), mx)));
  const srcs = kidTopics(s, k);
  if (!srcs.length) w.append(el('div',{class:'card'}, el('h2',null,'Темы'), el('p',{class:'muted'},'По этому предмету пока нет разбора по темам. Он появится, когда учитель отметит ответы теста по вопросам — тогда здесь будет видно, какие темы освоены, а какие нужно подтянуть.')));
  srcs.forEach((src, si) => {
    const c = el('div',{class:'card'});
    const cnt = [0,0,0]; src.topics.forEach(t => { if (t.p == null) return; cnt[t.p >= 80 ? 0 : t.p >= 50 ? 1 : 2]++; });
    c.append(el('h2',null, si === 0 ? 'Темы' : 'Ранее'), el('div',{class:'muted small'}, `${src.title} · ${MON(src.month)}` + (src.kind === 'q' ? ` · верно ${src.ok} из ${src.all} вопросов` : '')),
      el('div',{class:'legend'}, el('span',{class:'pill p-ok'}, `Освоено: ${cnt[0]}`), el('span',{class:'pill p-warn'}, `В процессе: ${cnt[1]}`), el('span',{class:'pill p-bad'}, `Нужна помощь: ${cnt[2]}`)),
      el('p',{class:'muted small', style:'margin:6px 0 4px'},'Нажмите на тему — увидите, зачем она нужна и как помочь дома.'));
    src.topics.forEach(t => {
      const key = si + '|' + t.t, open = nav.open() === key, [sl, sp, sc] = ST(t.p);
      const gp = nav.staff ? nav.gt(src, t.t) : null, gap = gp != null && t.p != null && gp - t.p >= 30;
      const row = el('div',{class:'trow' + (open ? ' open' : '')});
      row.append(el('button',{class:'th', onclick: () => nav.setOpen(open ? null : key)},
        el('div',{class:'tt'}, el('span',{class:'tn'}, t.t), el('span',{class:'tp', style:`color:${sc}`}, t.all ? `${t.ok}/${t.all}` : t.p != null ? t.p + '%' : '—')),
        el('div',{class:'bar'}, el('i',{style:`width:${Math.max(3, t.p || 0)}%;background:${sc}`})),
        el('div',{class:'tm'}, el('span',null, el('span',{class:'pill ' + sp}, sl), gap ? el('span',{class:'pill p-bad', style:'margin-left:4px'},'личный пробел') : null, gp != null ? el('span',{class:'muted small', style:'margin-left:6px'}, `группа ${gp}%`) : null), t.lib ? el('span',{class:'muted small'}, open ? 'скрыть ▲' : 'как помочь ▼') : null)));
      if (open) {
        const b = el('div',{class:'tb'});
        if (t.wrong.length) b.append(el('p',null, el('b',null,'Ошибки в вопросах: '), t.wrong.map(n => '№' + n).join(', ')));
        if (t.lib && t.lib.why) b.append(el('p',null, el('b',null,'Почему это важно. '), t.lib.why));
        if (t.lib && t.lib.fix) b.append(el('p',null, el('b',null,'Что делаем. '), t.lib.fix));
        if (t.lib && t.lib.fast) b.append(el('p',null, el('b',null,'Дома за 10 минут. '), t.lib.fast));
        if (!b.childNodes.length) b.append(el('p',{class:'muted'},'Описание темы скоро добавим.'));
        if (t.p != null && t.p >= 80) b.append(el('p',{class:'muted small'},'Тема освоена — достаточно иногда повторять.'));
        row.append(b);
      }
      c.append(row);
    });
    w.append(c);
  });
  if (nav.staff && srcs.length) w.append(aiBlock(s, k, srcs[0], ms.map(x => ({month: x, v: s.months[x][i], g: gs(x)})), nav));
  w.append(activityCard(s, k));
  const pl = (s.plan || []).filter(p => p.subj === k), my = (s.stopics || []).filter(x => x.subj === k);
  if (pl.length || my.length) w.append(planCard(pl, my));
  const ls = (s.lessons || []).filter(l => l.subj === k);
  if (ls.length) w.append(lessonsCard(s, ls, nav.staff));
  w.append(el('button',{class:'btn sec', style:'margin-top:8px', onclick: () => nav.back()}, '← Все предметы'));
  return w;
}
function lineChart(pts, max = 1500) {
  const W = 640, H = 200, P = 34, pad = max / 15;
  const vals = pts.flatMap(p => [p.v, p.g]).filter(v => v != null); if (!vals.length) return el('span');
  const lo = Math.max(0, Math.min(...vals) - pad), hi = Math.min(max, Math.max(...vals) + pad);
  const x = i => pts.length === 1 ? W/2 : P + i * (W - 2*P) / (pts.length - 1), y = v => H - 26 - (v - lo) / (hi - lo || 1) * (H - 50);
  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS,'svg'); svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.style.width = '100%';
  const mk = (t, a) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); svg.appendChild(e); return e; };
  [lo, (lo+hi)/2, hi].forEach(v => { mk('line',{x1:P-10,x2:W-P+10,y1:y(v),y2:y(v),stroke:'#E4E4DE'}); mk('text',{x:2,y:y(v)+4,'font-size':11,fill:'#8F8F8F'}).textContent = Math.round(v); });
  const path = (k, st, dash) => { const ps = pts.map((p,i) => p[k] != null ? `${x(i)},${y(p[k])}` : null).filter(Boolean); if (ps.length > 1) mk('polyline',{points:ps.join(' '),fill:'none',stroke:st,'stroke-width':k==='v'?3:2,'stroke-dasharray':dash||''}); };
  path('g','#8F8F8F','5 4'); path('v','#7FA600');
  pts.forEach((p,i) => { mk('text',{x:x(i),y:H-6,'text-anchor':'middle','font-size':12,fill:'#6C6D6D'}).textContent = p.l; if (p.v != null) { mk('circle',{cx:x(i),cy:y(p.v),r:5,fill:'#ACDF08',stroke:'#1F2421','stroke-width':1.5}); mk('text',{x:x(i),y:y(p.v)-10,'text-anchor':'middle','font-size':13,'font-weight':700,fill:'#1F2421'}).textContent = p.v; } });
  return el('div', null, svg, el('div',{class:'muted small'}, '— ребёнок   - - среднее по группе'));
}
function commentEl(c, forParent) {
  const [tl, tp, tc] = CTYPE[c.type] || CTYPE.work;
  const box = el('div',{class:`cm ${tc} ${c.vis === 'internal' ? 'internal' : ''}`});
  const h = el('div',{class:'h'}, forParent && !c.read ? el('span',{class:'new'}) : null, el('span',{class:'pill '+tp}, tl), el('span',null, c.author || '—'), el('span',null, fmtD(c.date)));
  if (!forParent) h.append(c.vis === 'internal' ? el('span',{class:'pill p-g'},'🔒 только для центра') : el('span',{class:'pill ' + (c.read ? 'p-ok' : 'p-warn')}, c.read ? '✓ прочитано родителем' : 'не прочитано'));
  box.append(h, el('div',null,c.text)); return box;
}

// ================= УЧИТЕЛЬ =================
let tState = {tab:'today', group:null, month:null, sid:null};
function teacherView(embedded) {
  const w = el('div',{class: embedded ? '' : 'wrap'});
  const gs = groups(); if (!tState.group || !gs.includes(tState.group)) tState.group = gs[0];
  if (!embedded) w.append(el('h1',null, S.me.name), el('p',{class:'muted'}, can('all_subjects') ? 'Все предметы' : 'Ваши предметы: ' + (S.me.subj.map(k => SNAME[k]).join(', ') || 'не назначены — обратитесь к администратору')));
  if (!gs.length) { w.append(el('div',{class:'card muted'},'Учеников пока нет. Администратор добавляет их во вкладке «Ученики».')); return w; }
  // Экран учителя: 4 простые вкладки, внутри — подразделы (функции те же, просто сгруппированы)
  const ALL = [...(embedded ? [] : [...(DEMO ? [] : [['today','📒 Журнал','lessons_write']]), ['cards','🧑‍🎓 Карточки учеников','students_view'], ['sched','🏫 Расписание центра',null]]), ['qtest','📷 Тест по вопросам','qtests_write'], ['test','🧮 Баллы за месяц','scores_edit'], ['group','📊 Сводка группы',null], ['comments','💬 Комментарии','comments_write'], ['lessons','📚 Пройденные темы','lessons_write']].filter(x => !x[2] || can(x[2]));
  if (!ALL.some(x => x[0] === tState.tab)) tState.tab = ALL[0][0];
  const top = TEACHER_TOP.filter(([k]) => ALL.some(x => TAB_PARENT[x[0]] === k));
  const cur = TAB_PARENT[tState.tab]; tState.last = tState.last || {};
  const tabs = el('div',{class:'tabs t4'});
  top.forEach(([k, l]) => tabs.append(el('button',{class: cur === k ? 'on' : '', onclick: () => { const subs = ALL.filter(x => TAB_PARENT[x[0]] === k); const nx = subs.find(x => x[0] === tState.last[k]) || subs[0]; if (nx[0] === 'cards') cState.view = 'list'; tState.tab = nx[0]; render(); }}, l)));
  w.append(tabs);
  const subs = ALL.filter(x => TAB_PARENT[x[0]] === cur); tState.last[cur] = tState.tab;
  if (subs.length > 1) w.append(el('div',{class:'seg', style:'margin:-4px 0 12px'}, ...subs.map(([k, l]) => el('button',{class: tState.tab === k ? 'on' : '', onclick: () => { if (k === 'cards') cState.view = 'list'; tState.tab = k; render(); }}, l))));
  if (tState.tab === 'today') { w.append(todayTab()); return w; } if (tState.tab === 'cards') { w.append(studentCards()); return w; } if (tState.tab === 'sched') { w.append(scheduleTab()); return w; }
  const gsel = el('select',{class:'in', style:'width:auto', onchange: e => { tState.group = e.target.value; tState.sid = null; render(); }}); gs.forEach(g => gsel.append(el('option',{value:g, selected: g === tState.group ? '' : null}, g)));
  w.append(el('div',{style:'margin-bottom:12px'}, el('span',{class:'muted'},'Группа: '), gsel));
  const kids = (S.students || []).filter(s => s.group === tState.group);
  const view = ({test: testEntry, qtest: qtestTab, lessons: lessonsTab, comments: commentDesk, group: groupStats})[tState.tab](kids);
  w.append(view); return w;
}
const TEACHER_TOP = [['today','📒 Журнал'], ['tests','📝 Тесты'], ['kids','👥 Ученики'], ['more','⋯ Ещё']];
const TAB_PARENT = { today:'today', qtest:'tests', test:'tests', cards:'kids', group:'kids', comments:'kids', lessons:'more', sched:'more' };
const SUB_TOP_LABEL = { '🗂 Ученики и группы':'🧑‍🎓 Ученики', '🧑‍🎓 Карточки учеников':'🧑‍🎓 Ученики', '📝 Журнал и тесты':'📝 Тесты', '📷 Тест по вопросам':'📝 Тесты', '🧮 Баллы за месяц':'📝 Тесты', '📊 Сводка группы':'👥 Ученики', '💬 Комментарии':'👥 Ученики', '📚 Пройденные темы':'⋯ Ещё', '🏫 Расписание центра':'⋯ Ещё' };

function testEntry(kids) {
  const c = el('div',{class:'card'});
  const ms = MKEYS(); if (!ms.includes(curMonth)) ms.push(curMonth);
  if (!tState.month || !ms.includes(tState.month)) tState.month = ms.includes(curMonth) ? curMonth : ms[ms.length-1];
  const mseg = el('div',{class:'seg'}); ms.slice(-4).forEach(m => mseg.append(el('button',{class: m === tState.month ? 'on' : '', onclick: () => { tState.month = m; render(); }}, MON(m))));
  const m = tState.month, locked = isPub(m) && !can('scores_edit_published');
  c.append(el('div',{class:'hdr'}, el('h2',{style:'margin:0'},'Баллы за месяц'), mseg, isPub(m) ? el('span',{class:'pill p-ok'}, locked ? 'опубликован — изменения через администратора' : 'опубликован') : el('span',{class:'pill p-warn'},'черновик — родители пока не видят')));
  const idx = mySubj().map(k => SUBJ.findIndex(x => x[0] === k));
  const part = idx.length < SUBJ.length, myMax = idx.reduce((a, i) => a + SUBJ[i][2], 0);
  const tb = el('table'); tb.append(el('tr',null, el('th',null,'Ученик'), ...idx.map(i => el('th',{class:'n'}, `${SUBJ[i][1]} (${SUBJ[i][2]})`)),
    part ? el('th',{class:'n'}, `Менің пәндерім / Мои предметы (${myMax})`) : null, el('th',{class:'n'}, 'Жалпы балл / Итого (1500)')));
  const totCells = {};
  const paint = sid => { const v = vals[sid], t = totCells[sid]; if (!t) return;
    const mine = idx.map(i => v[i]).filter(x => x != null), all = v.filter(x => x != null);
    if (t.my) t.my.textContent = mine.length ? mine.reduce((a, b) => a + b, 0) : '—';
    t.all.replaceChildren(el('b',null, all.length ? all.reduce((a, b) => a + b, 0) : '—'), all.length && all.length < SUBJ.length ? el('div',{class:'muted small'}, `${all.length}/${SUBJ.length} пән`) : ''); };
  const prog = el('div',{class:'muted', style:'margin:8px 0'});
  const vals = {}; kids.forEach(s => vals[s.id] = [...(s.months[m] || Array(6).fill(null))]);
  const upd = () => { const n = kids.filter(s => idx.every(i => vals[s.id][i] != null)).length; prog.textContent = `Заполнено: ${n} из ${kids.length}. Сохраняется автоматически.`; };
  for (const s of kids) {
    const row = el('tr'); row.append(el('td',null,s.name));
    for (const i of idx) {
      const v = vals[s.id][i];
      const x = el('input',{class:'sc' + (v != null ? ' ok' : ''), type:'number', inputmode:'numeric', min:0, max:SUBJ[i][2], step:5, value: v ?? '', disabled: locked ? '' : null});
      x.addEventListener('change', async () => {
        const val = x.value === '' ? null : +x.value;
        if (val != null && (val < 0 || val > SUBJ[i][2] || !Number.isInteger(val))) { x.classList.add('err'); return toast(`Максимум по предмету — ${SUBJ[i][2]}`); }
        x.classList.remove('err');
        if (await api('score_set', {sid: s.id, month: m, subj: SUBJ[i][0], val})) { vals[s.id][i] = val; s.months[m] = vals[s.id]; x.classList.toggle('ok', val != null); upd(); paint(s.id); if (!MKEYS().includes(m)) S.months.push({month:m, published:0}); }
        else x.classList.add('err');
      });
      row.append(el('td',{class:'n'}, x));
    }
    const tc = { my: part ? el('td',{class:'n'}) : null, all: el('td',{class:'n', style:'background:#F6FBE6'}) };
    if (tc.my) row.append(tc.my); row.append(tc.all); totCells[s.id] = tc; paint(s.id);
    tb.append(row);
  }
  upd();
  c.append(prog, el('div',{class:'tw'}, tb), el('p',{class:'muted small'},'Вы вносите только свои предметы. Родители увидят результаты, когда администратор проверит, что всё заполнено, и нажмёт «Опубликовать».'));
  return c;
}

function commentDesk(kids) {
  const wrap = el('div',{class:'side'});
  if (!tState.sid || !kids.some(s => s.id === tState.sid)) tState.sid = kids[0] && kids[0].id;
  const mStart = curMonth + '-01';
  const L = el('div',{class:'card list'}); L.append(el('div',{class:'muted small', style:'margin-bottom:6px'},'Красная точка — в этом месяце ещё нет комментария'));
  kids.forEach(s => { const has = S.comments.some(c => c.student_id === s.id && c.date >= mStart); L.append(el('a',{class: s.id === tState.sid ? 'on' : '', onclick: () => { tState.sid = s.id; render(); }}, el('span',null,s.name), has ? el('span',{class:'muted'},'✓') : el('span',{class:'dot'}))); });
  const s = sById(tState.sid); const R = el('div');
  if (s) {
    const ms = MKEYS().filter(m => total(s.months[m]) != null); const m = ms[ms.length-1], pv = ms[ms.length-2];
    R.append(el('div',{class:'card'}, el('h2',null,s.name), el('div',{class:'muted'}, `${s.group} · ${m ? `${MON(m)}: ${total(s.months[m])}/1500` : 'нет месячного теста'}`, pv ? [' (', dSpan(total(s.months[m]) - total(s.months[pv])), ')'] : ''),
      s.weak.length ? el('div',{class:'small', style:'margin-top:8px'}, el('b',null,'Слабые темы: '), s.weak.slice(0,6).map(x => `${x.topic} (${x.pct}%)`).join(', ')) : null));
    const f = el('div',{class:'card'}); f.append(el('h3',null,'Новый комментарий'));
    let type = 'praise', vis = 'parent';
    const ts = el('div',{class:'seg', style:'flex-wrap:wrap'}), vs = el('div',{class:'seg'});
    const ta = el('textarea',{class:'in', placeholder:'Что увидит родитель. Коротко и по делу: что получилось, над чем работаем, что сделать дома.'});
    const chips = el('div',{class:'chips'});
    const drawT = () => { ts.replaceChildren(); CT_PICK().forEach(([k,[l]]) => ts.append(el('button',{class: k === type ? 'on' : '', onclick: () => { type = k; drawT(); }}, l))); chips.replaceChildren(el('span',{class:'muted small'},'Шаблоны: '), ...TPL[type].map(x => el('button',{onclick: () => { ta.value = x + (x.endsWith(' ') && s.weak[0] ? s.weak[0].topic + '.' : ''); ta.focus(); }}, x.length > 40 ? x.slice(0,40)+'…' : x))); };
    const drawV = () => { vs.replaceChildren(el('button',{class: vis === 'parent' ? 'on' : '', onclick: () => { vis = 'parent'; drawV(); }}, '👨‍👩‍👧 Видит родитель'), el('button',{class: vis === 'internal' ? 'on' : '', onclick: () => { vis = 'internal'; drawV(); }}, '🔒 Только для центра')); };
    drawT(); drawV();
    f.append(ts, chips, ta, el('div',{class:'hdr', style:'margin-top:8px'}, vs, el('button',{class:'btn', style:'margin-left:auto', onclick: async () => {
      if (await api('comment_add', {sid: s.id, type, text: ta.value, vis})) await reload(vis === 'parent' ? 'Отправлено — родитель увидит в кабинете' : 'Сохранено во внутренних заметках');
    }}, 'Отправить')));
    R.append(f);
    const hist = S.comments.filter(c => c.student_id === s.id);
    const H = el('div',{class:'card'}, el('h3',null,`История (${hist.length})`)); if (!hist.length) H.append(el('p',{class:'muted'},'Комментариев пока нет.'));
    hist.forEach(c => H.append(commentEl(c, false))); R.append(H);
  }
  wrap.append(L, R); return wrap;
}

function groupStats(kids) {
  const ms = MKEYS().filter(m => kids.some(s => total(s.months[m]) != null)); const m = ms[ms.length-1], pv = ms[ms.length-2];
  const c = el('div',{class:'card'}); c.append(el('h2',null, m ? `Группа ${tState.group}: ${pv ? MON(pv) + ' → ' : ''}${MON(m)}` : `Группа ${tState.group}`));
  if (!m) { c.append(el('p',{class:'muted'},'Месячных тестов пока нет.')); return c; }
  const idx = mySubj().map(k => SUBJ.findIndex(x => x[0] === k));
  const tb = el('table'); tb.append(el('tr',null, el('th',null,'Ученик'), ...idx.flatMap(i => [el('th',{class:'n'}, SUBJ[i][1]), el('th',{class:'n'},'Δ')])));
  const rows = kids.map(s => ({s, d: idx.reduce((a,i) => a + ((s.months[m]||[])[i] ?? 0) - ((pv && s.months[pv]||[])[i] ?? 0), 0)})).sort((a,b) => a.d - b.d);
  rows.forEach(({s}) => tb.append(el('tr',null, el('td',null,s.name), ...idx.flatMap(i => { const n = (s.months[m]||[])[i], o = pv ? (s.months[pv]||[])[i] : null; return [el('td',{class:'n'}, n ?? '—'), el('td',{class:'n'}, dSpan(n != null && o != null ? n - o : null))]; }))));
  c.append(el('p',{class:'muted small'},'Сверху — у кого сильнее всего упало по вашим предметам. Им — комментарий родителю в первую очередь.'), el('div',{class:'tw'}, tb));
  return c;
}

// ---------- пройденные темы
let lState = {subj:null};
function lessonsTab(kids) {
  const W = el('div'); const subs = mySubj(); if (!subs.includes(lState.subj)) lState.subj = subs[0];
  if (!subs.length) { W.append(el('div',{class:'card muted'},'Вам не назначены предметы. Обратитесь к администратору.')); return W; }
  const f = el('div',{class:'card'}); f.append(el('h2',null,'Отметить пройденную тему'), el('p',{class:'muted small'},'Галочка — ребёнок был на уроке. Без галочки — пропустил: родитель увидит, какую тему нужно догнать.'));
  const ss = el('select',{class:'in', style:'width:auto', onchange: e => { lState.subj = e.target.value; render(); }}); subs.forEach(k => ss.append(el('option',{value:k, selected: k === lState.subj ? '' : null}, SNAME[k])));
  const dt = inp({type:'date', value: today, style:'width:auto'});
  const plt = (S.plan || []).filter(p => p.subj === lState.subj && p.grp === tState.group);
  const topicOpts = () => [...plt.filter(p => !p.done_at).map(p => ({ v: p.title, hint: 'из программы' })), ...topicsFor(lState.subj).map(v => ({ v, hint: '' }))].filter((x, i, a) => a.findIndex(y => y.v === x.v) === i);
  const tpc = combo({ placeholder:'Тема урока — начните вводить или выберите', options: topicOpts, allowNew: false, style:'flex:1;min-width:240px' }); tpc.input.classList.add('topic-in'); const tp = tpc.input;
  f.append(el('div',{class:'hdr'}, ss, dt, tpc));
  const all = el('input',{type:'checkbox', checked:''}); const boxes = kids.map(s => ({s, cb: el('input',{type:'checkbox', checked:''})}));
  all.addEventListener('change', () => boxes.forEach(b => b.cb.checked = all.checked));
  const lst = el('div',{class:'cbgrid'}); boxes.forEach(({s, cb}) => lst.append(el('label',null, cb, s.name)));
  f.append(el('label',{style:'display:flex;gap:6px;align-items:center;font-weight:600;cursor:pointer;margin-top:10px'}, all, `Вся группа ${tState.group} (${kids.length})`), lst);
  const hw = inp({type:'text', placeholder:'Домашнее задание (необязательно)'}); const vis = el('input',{type:'checkbox', checked:''});
  f.append(hw, el('div',{class:'hdr'}, el('label',{style:'display:flex;gap:6px;align-items:center'}, vis, 'Показать родителям'), el('button',{class:'btn', style:'margin-left:auto', onclick: async () => {
    const sids = boxes.filter(b => b.cb.checked).map(b => b.s.id);
    const r = await api('lesson_add', {date: dt.value, subj: lState.subj, group: tState.group, topic: tp.value, sids, hw: hw.value, vis: vis.checked}); if (r) { lessonOpen = r.id || null; } if (r) await reload(`Тема сохранена: были ${sids.length}, пропустили ${kids.length - sids.length}`);
  }}, 'Сохранить тему')));
  W.append(f);
  const ls = S.lessons.filter(l => l.grp === tState.group && subs.includes(l.subj));
  const lo = lessonOpen && ls.find(l => l.id === lessonOpen); if (lo) { W.append(lessonEditor(lo, kids)); if (canMark(lo.subj)) W.append(lessonMsgCard(lo)); }
  const j = el('div',{class:'card'}); j.append(el('h2',null,`Журнал тем: ${tState.group}`));
  if (!ls.length) j.append(el('p',{class:'muted'},'Пока ни одной темы.'));
  else { const tb = el('table'); tb.append(el('tr',null, el('th',null,'Дата'), el('th',null,'Предмет'), el('th',null,'Тема'), el('th',{class:'n'},'Были'), el('th',null,'Пропустили'), el('th',null,'ДЗ'), el('th',null,'')));
    ls.forEach(l => { const miss = kids.filter(s => !l.sids.includes(s.id)); tb.append(el('tr',null, el('td',null,fmtD(l.date)), el('td',null,SNAME[l.subj]), el('td',null, el('b',null,l.topic || '— тема не указана —'), l.time ? el('span',{class:'muted small'}, ' ' + l.time) : null, l.vis ? null : el('span',{class:'pill p-g', style:'margin-left:6px'},'скрыто')), el('td',{class:'n'}, `${kids.length - miss.length}/${kids.length}`), el('td',null, miss.length ? miss.map(s => s.name.split(' ')[0]).join(', ') : '—'), el('td',{class:'small'}, l.hw || '—'),
      el('td',{style:'white-space:nowrap'}, el('button',{class:'btn sm', onclick: () => { lessonOpen = l.id; render(); scrollTo({top:0}); }}, '✎ Оценки и ДЗ' + ((S.files || []).some(f => f.lesson_id === l.id) ? ' 📎' : '')), ' ', (l.author_id === S.me.id || S.me.owner || can('staff_manage')) ? el('button',{class:'btn sec sm', onclick: async () => { if (confirm('Удалить запись о теме?') && await api('lesson_del', {id: l.id})) await reload('Удалено'); }}, '×') : null))); });
    j.append(el('div',{class:'tw'}, tb)); }
  W.append(j);
  const gap = kids.map(s => ({s, miss: ls.filter(l => !l.sids.includes(s.id))})).filter(x => x.miss.length);
  W.append(planEditor(lState.subj, tState.group));
  W.append(groupActivity(kids, subs));
  if (gap.length) { const g = el('div',{class:'card'}); g.append(el('h2',null,'Кому догнать темы'), el('p',{class:'muted small'},'Дети пропустили эти уроки. Дайте материал или разберите на консультации — иначе тема станет пробелом.'));
    gap.forEach(({s, miss}) => g.append(el('div',{class:'row', style:'display:block'}, el('b',null,s.name), ': ', miss.map(l => `${l.topic} (${SNAME[l.subj]}, ${fmtD(l.date)})`).join('; ')))); W.append(g); }
  return W;
}

// ---------- тест по вопросам
let qState = {id:null, upload:null};
function qtestTab(kids) {
  const W = el('div'); const subs = mySubj(); const ids = new Set(kids.map(s => s.id));
  const kindOf = q => q.kind === 'week' ? 'week' : 'month';
  const all = S.qtests.filter(q => subs.includes(q.subj) && (q.grp ? q.grp === tState.group : Object.keys(q.marks).some(id => ids.has(+id))));
  qState.kind = qState.kind || (all.some(q => kindOf(q) === 'week') ? 'week' : 'month');
  const tests = all.filter(q => kindOf(q) === qState.kind).sort((a, b) => String(b.date || b.month).localeCompare(String(a.date || a.month)) || b.id - a.id);
  if (!tests.some(q => q.id === qState.id)) qState.id = tests[0] && tests[0].id;
  const top = el('div',{class:'card'});
  const seg = el('div',{class:'seg'}, ...[['week',`Недельные (${all.filter(q => kindOf(q) === 'week').length})`],['month',`Месячные (${all.filter(q => kindOf(q) === 'month').length})`]].map(([k, t]) => el('button',{class: qState.kind === k ? 'on' : '', onclick: () => { qState.kind = k; qState.upload = null; render(); }}, t)));
  const newT = kind => { qState.kind = kind; qState.upload = {subj: subs[0], kind, date: today, photos: [], texts: [], step: 0}; render(); };
  top.append(el('div',{class:'hdr'}, el('h2',{style:'margin:0'},'Тесты по вопросам'), seg,
    el('button',{class:'btn', style:'margin-left:auto', onclick: () => newT('week')}, '＋ Недельный тест'), el('button',{class:'btn sec', onclick: () => newT('month')}, '＋ Месячный тест')));
  if (tests.length) top.append(el('div',{class:'hdr', style:'margin-top:8px'}, ...tests.slice(0, 12).map(q => el('button',{class:'btn sm ' + (q.id === qState.id && !qState.upload ? 'dark' : 'sec'), onclick: () => { qState.id = q.id; qState.upload = null; render(); }}, q.title)),
    tests.length > 12 ? el('select',{class:'in', style:'width:auto;margin:0', onchange: e => { qState.id = +e.target.value; qState.upload = null; render(); }}, el('option',{value:''}, `Ещё ${tests.length - 12}…`), ...tests.slice(12).map(q => el('option',{value:q.id}, q.title))) : null));
  top.append(el('p',{class:'muted small', style:'margin:8px 0 0'},'Загрузите тест (фото распечатки, PDF, Word или Excel) → ИИ находит вопросы и тему к каждому → вы отмечаете, кто на какой вопрос ответил неверно → видно, по каким темам группа отстаёт.'));
  W.append(top);
  if (qState.upload) { W.append(uploadFlow(subs)); return W; }
  const q = S.qtests.find(x => x.id === qState.id);
  if (!q) { W.append(el('div',{class:'card muted'}, qState.kind === 'week' ? 'Недельных тестов у этой группы пока нет. Нажмите «＋ Недельный тест».' : 'Месячных тестов у этой группы пока нет. Нажмите «＋ Месячный тест».')); return W; }
  const n = q.topics.length;
  const g = el('div',{class:'card'}); g.append(el('h3',null,'Отметьте ответы'), el('p',{class:'muted small'},'Быстро: впишите номера неверных вопросов через запятую — остальные станут верными. Или кликайте по клеткам: пусто → ✓ → ✗.'));
  const tb = el('table',{class:'qt'});
  const hr = el('tr',null, el('th',null,'Ученик'), el('th',null,'Ошибки (номера)'), el('th',{class:'n'},'Балл')); for (let i = 0; i < n; i++) hr.append(el('th',{class:'n', title: q.topics[i]}, i+1)); tb.append(hr);
  const save = async (sid, str) => { if (await api('qmark_set', {qid: q.id, sid, marks: str})) { q.marks[sid] = str; render(); } };
  for (const s of kids) {
    const m = q.marks[s.id] || '-'.repeat(n);
    const row = el('tr'); row.append(el('td',{style:'white-space:nowrap'}, s.name));
    const wrong = [...m].map((c,i) => c === '0' ? i+1 : null).filter(Boolean).join(', ');
    const x = inp({type:'text', value: /[01]/.test(m) ? wrong : '', placeholder: m.includes('1') ? 'нет ошибок' : 'напр. 3, 7, 12', style:'width:130px;padding:4px 6px;margin:0'});
    x.addEventListener('change', () => { const bad = new Set(x.value.split(/[ ,;]+/).map(Number).filter(v => v >= 1 && v <= n)); save(s.id, Array.from({length:n}, (_,i) => bad.has(i+1) ? '0' : '1').join('')); });
    row.append(el('td',null, x));
    const sc = [...m].filter(c => c === '1').length, done = /[01]/.test(m); row.append(el('td',{class:'n'}, done ? `${sc}/${n}` : '—'));
    [...m].forEach((c, i) => { const td = el('td',{class:'n qc ' + (c === '1' ? 'y' : c === '0' ? 'x' : ''), title: q.topics[i]}, c === '1' ? '✓' : c === '0' ? '✗' : '·');
      td.addEventListener('click', () => { const a = [...(q.marks[s.id] || '-'.repeat(n))]; a[i] = a[i] === '-' ? '1' : a[i] === '1' ? '0' : '-'; save(s.id, a.join('')); }); row.append(td); });
    tb.append(row);
  }
  g.append(el('div',{class:'tw'}, tb));
  const si = SUBJ.findIndex(x => x[0] === q.subj), mx = SUBJ[si][2], per = Math.round(mx / n * 10) / 10;
  const delBtn = (q.author_id === S.me.id || S.me.owner || can('staff_manage')) ? el('button',{class:'btn sec sm', onclick: async () => { if (confirm(`Удалить тест «${q.title}» вместе с отметками?`) && await api('qtest_del', {qid: q.id})) { qState.id = null; await reload('Тест удалён'); } }}, '🗑 Удалить тест') : null;
  if (kindOf(q) === 'week') g.append(el('div',{class:'hdr', style:'margin-top:10px'}, el('span',{class:'muted small'}, `Недельный тест${q.date ? ' от ' + fmtD(q.date) : ''}: в месячный балл не переносится, итоги по темам — ниже.`), el('span',{style:'margin-left:auto'}), delBtn));
  else g.append(el('div',{class:'hdr', style:'margin-top:10px'}, el('span',{class:'muted small'}, `Месячный балл = верные ответы × ${per} (максимум ${mx}). Перенос заполнит «Месячный тест» за ${MON(q.month).toLowerCase()} — вносить второй раз не нужно.`), delBtn,
    el('button',{class:'btn sec', style:'margin-left:auto', onclick: async () => {
      const done = kids.filter(s => /[01]/.test(q.marks[s.id] || '')); if (!done.length) return toast('Сначала отметьте ответы учеников');
      if (!DEMO && !confirm(`Записать месячный балл по предмету «${SNAME[q.subj]}» за ${MON(q.month).toLowerCase()} для ${done.length} учеников? Уже внесённые баллы перезапишутся.`)) return;
      let ok = 0; for (const s of done) { const c = [...q.marks[s.id]].filter(x => x === '1').length; if (await api('score_set', {sid: s.id, month: q.month, subj: q.subj, val: Math.min(mx, Math.round(c * mx / n))})) ok++; }
      await reload(`Баллы перенесены: ${ok} из ${done.length}`);
    }}, '⇢ Перенести баллы в месячный тест')));
  W.append(g);
  const st = qtStats(q, kids.map(s => s.id));
  const r = el('div',{class:'card'}); r.append(el('h2',null,`Где группа ${tState.group} отстаёт`));
  const tt = el('table'); tt.append(el('tr',null, el('th',null,'Тема'), el('th',{class:'n'},'Вопросов'), el('th',{class:'n'},'Средний %'), el('th',null,''), el('th',null,'Не справились (<50%)')));
  st.forEach(x => tt.append(el('tr',null, el('td',null,x.t), el('td',{class:'n'},x.n), el('td',{class:'n', style:`color:${x.p == null ? '' : pctC(x.p)};font-weight:600`}, x.p == null ? '—' : x.p + '%'), el('td',{style:'width:110px'}, x.p == null ? '' : el('div',{class:'bar'}, el('i',{style:`width:${x.p}%;background:${pctC(x.p)}`}))), el('td',{class:'small'}, x.bad.map(b => sById(b.id).name.split(' ')[0]).join(', ') || '—'))));
  r.append(el('div',{class:'tw'}, tt));
  const weakAll = st.filter(x => x.p != null && x.p < 50); if (weakAll.length) r.append(el('p',{class:'small'}, el('b',null,'Общий урок нужен по темам: '), weakAll.map(x => x.t).join('; ') + '.'));
  r.append(el('div',{class:'hdr', style:'margin-top:8px'}, q.published ? el('span',{class:'pill p-ok'},'результаты по темам видны родителям') : el('span',{class:'pill p-warn'},'родители пока не видят'),
    el('button',{class:'btn ' + (q.published ? 'sec' : ''), style:'margin-left:auto', onclick: async () => { if (await api('qtest_pub', {qid: q.id, pub: !q.published})) await reload(q.published ? 'Скрыто от родителей' : 'Родители увидят результаты по темам'); }}, q.published ? 'Скрыть от родителей' : 'Показать родителям')));
  W.append(r); return W;
}
function shrink(file) {
  return new Promise((res, rej) => { const img = new Image(); const url = URL.createObjectURL(file);
    img.onload = () => { const k = Math.min(1, 1600 / Math.max(img.width, img.height)); const c = document.createElement('canvas'); c.width = Math.round(img.width*k); c.height = Math.round(img.height*k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); const d = c.toDataURL('image/jpeg', .85); res({src: d, mime:'image/jpeg', data: d.split(',')[1]}); };
    img.onerror = rej; img.src = url; });
}
function uploadFlow(subs) {
  const U = qState.upload; U.texts = U.texts || []; const wk = U.kind === 'week'; const c = el('div',{class:'card'}); c.append(el('h2',null, wk ? 'Новый недельный тест' : 'Новый месячный тест'));
  const ss = el('select',{class:'in', style:'width:auto', onchange: e => { U.subj = e.target.value; }}); subs.forEach(k => ss.append(el('option',{value:k, selected: k === U.subj ? '' : null}, SNAME[k])));
  const dt = inp({type:'date', value: U.date || today, max: today, style:'width:auto;margin:0'}); dt.addEventListener('change', () => { U.date = dt.value; if (!U.titleEdited) { U.title = ''; render(); } });
  const ttl = inp({type:'text', value: U.title || (wk ? `Апталық тест — ${fmtD(U.date || today)}` : `Айлық тест — ${MON(curMonth).toLowerCase()}`), style:'min-width:260px;width:auto'}); ttl.addEventListener('input', () => { U.title = ttl.value; U.titleEdited = true; });
  c.append(el('div',{class:'hdr'}, ss, wk ? dt : null, ttl, el('span',{class:'muted'}, `группа ${tState.group}`)));
  const fi = el('input',{type:'file', accept:'image/*,.pdf,.docx,.xlsx,.csv,.txt', multiple:''});
  fi.addEventListener('change', async () => { U.photos = []; U.texts = []; U.files = [];
    for (const f of [...fi.files].slice(0, 8)) { try { const r = await readTestFile(f); if (r.img) U.photos.push(r.img); if (r.text) U.texts.push(r.text); U.files.push(f.name); } catch(e) { toast(String(e.message || e)); } } render(); });
  c.append(el('div',{class:'demo'}, '1. Загрузите ЧИСТЫЙ тест — без имени и ответов ученика: фото распечатки (каждую страницу), PDF, Word (.docx) или Excel (.xlsx). До 8 файлов.'), fi);
  if (DEMO) c.append(' ', el('button',{class:'btn sec sm', onclick: () => { U.subj = 'math'; U.photos = [demoPhoto()]; render(); }}, '📎 Взять пример фото'));
  if (U.photos.length || U.texts.length) c.append(el('div',{class:'hdr', style:'margin:10px 0'}, U.photos.filter(p => p.src).map(p => el('img',{src:p.src, style:'height:110px;border:1px solid var(--line);border-radius:8px'})), (U.files || []).filter(n => !/\.(jpe?g|png|webp|heic|heif)$/i.test(n)).map(n => el('span',{class:'pill p-g'}, '📄 ' + n))));
  const manual = el('button',{class:'btn sec', onclick: () => { const n = +prompt('Сколько вопросов в тесте?', '20'); if (n >= 3 && n <= 80) { U.topics = Array(n).fill(''); U.step = 2; render(); } }}, 'Ввести темы вручную');
  c.append(el('div',{class:'hdr', style:'margin-top:10px'}, el('button',{class:'btn dark', disabled: U.photos.length || U.texts.length ? null : '', onclick: async () => {
    U.step = 1; render();
    const r = await runJob('ocr', {images: U.photos.map(p => ({mime:p.mime, data:p.data})), text: U.texts.join('\n\n').slice(0, 30000), known: topicsFor(U.subj), subjName: SNAME[U.subj]});
    if (r) { U.topics = r.topics; U.step = 2; } else U.step = 0; render();
  }}, '2. Распознать вопросы и темы (ИИ)'), manual));
  if (U.step === 1) c.append(el('p',{class:'muted'},'⏳ ИИ читает тест, находит вопросы и подбирает тему к каждому… (до минуты)'));
  if (U.step === 2) {
    c.append(el('div',{class:'demo', style:'margin-top:12px'}, `3. Вопросов: ${U.topics.length}. Проверьте темы — если ИИ ошибся, исправьте. Одинаковые темы пишите одинаково — так считается итог по теме.`));
    const cnt = el('input',{type:'number', min:3, max:80, value:U.topics.length, class:'sc'}); cnt.addEventListener('change', () => { const n = Math.max(3, Math.min(80, +cnt.value || 20)); U.topics = Array.from({length:n}, (_,i) => U.topics[i] ?? U.topics[U.topics.length-1] ?? ''); render(); });
    c.append(el('div',{style:'margin:8px 0'}, 'Вопросов: ', cnt));
    const dl = el('datalist',{id:'qtl'}); [...new Set([...topicsFor(U.subj), ...U.topics.filter(Boolean)])].forEach(o => dl.append(el('option',{value:o})));
    const grid = el('div',{class:'qgrid'}); U.topics.forEach((tp, i) => { const x = inp({type:'text', list:'qtl', value: tp, style:'flex:1;min-width:0;margin:0'}); x.addEventListener('change', () => U.topics[i] = x.value.trim()); grid.append(el('div',{class:'hdr'}, el('b',{style:'width:26px'}, i+1), x)); });
    c.append(dl, grid, el('div',{class:'hdr', style:'margin-top:12px'}, el('button',{class:'btn sec', onclick: () => { qState.upload = null; render(); }}, 'Отмена'), el('button',{class:'btn', style:'margin-left:auto', onclick: async () => {
      if (U.topics.some(t => !t)) return toast('Заполните тему у каждого вопроса');
      const title = `${SNAME[U.subj]} — ${U.title || (wk ? 'апталық тест ' + fmtD(U.date || today) : 'айлық тест')}`;
      const r = await api('qtest_create', {subj: U.subj, title, kind: wk ? 'week' : 'month', date: wk ? (U.date || today) : null, month: curMonth, group: tState.group, topics: U.topics});
      if (r) { qState = {id: r.id, upload:null, kind: wk ? 'week' : 'month'}; await reload('Тест создан — теперь отметьте ответы учеников'); }
    }}, '4. Сохранить тест')));
  }
  return c;
}

// ================= АДМИН =================
let aState = {tab:'today'};
function adminView() {
  const w = el('div',{class:'wrap'}); w.append(el('h1',null, `${S.me.roleName} · Гагарина 93`));
  const St = S.students || [];
  const ms = MKEYS(); const m = ms.includes(curMonth) ? curMonth : ms[ms.length-1];
  const fillN = m ? St.reduce((a,s) => a + (s.months[m] || []).filter(v => v != null).length, 0) : 0;
  const mStart = curMonth + '-01';
  const risk = riskList();
  const noParent = St.filter(s => !(S.parents || []).some(p => p.sids.includes(s.id)));
  const k = el('div',{class:'grid g4'});
  [['Учеников', St.length, `${groups().length} групп`], [`Заполнено · ${m ? MON(m).toLowerCase() : ''}`, St.length && m ? Math.round(fillN/(St.length*6)*100) + '%' : '—', `${fillN} из ${St.length*6} оценок`], ['Родители в системе', (S.parents||[]).length, `заходили: ${(S.parents||[]).filter(p=>p.last_login).length} · детей без родителя: ${noParent.length}`], ['Комментарии за месяц', S.comments.filter(c => c.date >= mStart).length, `без комментария: ${St.filter(s => !S.comments.some(c => c.student_id === s.id && c.date >= mStart)).length} детей`], ['В зоне риска', risk.length, 'упали на 100+ или ниже 600']].forEach(([l,v,s]) => k.append(el('div',{class:'card kpi'}, el('div',{class:'l'},l), el('div',{class:'v'},v), el('div',{class:'s'},s))));
  const tabs = el('div',{class:'tabs'});
  const T = [['today','📒 Журнал', !DEMO && (can('lessons_write') || can('reports_view'))],['camp','❄️ Интенсив', !DEMO && !!S.camp],['stime','⏱ Приход учителей', !DEMO && !!S.stime],['cards','🧑‍🎓 Карточки учеников', can('students_view')],['control','✅ Контроль тестов', can('reports_view') || can('month_publish')],['work','📝 Журнал и тесты', ['scores_edit','qtests_write','lessons_write','comments_write'].some(can)],['topics','📉 Где отстаём', can('reports_view')],['risk','🚨 Зона риска', can('reports_view')],['churn','📤 Отток', can('reports_view')],['sched','🗓 Расписание', true],['parents','👨‍👩‍👧 Родители', can('parents_manage')],['staff','👩‍🏫 Сотрудники', can('staff_manage')],['roles','🔐 Роли и права', !!S.me.owner],['students','🗂 Ученики и группы', can('students_manage')],['settings','⚙️ Настройки', can('settings_manage')]].filter(x => x[2]);
  if (!T.some(x => x[0] === aState.tab)) aState.tab = T[0][0];
  // 13 вкладок → 6 разделов; внутри раздела — подвкладки (старые названия, чтобы обучение и ссылки работали)
  const AG = [['📒 Журнал',['today']],['⏱ Приход учителей',['stime']],['❄️ Интенсив',['camp']],['🧑‍🎓 Ученики',['cards','students','parents']],['📝 Тесты',['control','work']],['📊 Аналитика',['topics','risk','churn']],['🗓 Расписание',['sched']],['⚙️ Управление',['staff','roles','settings']]]
    .map(([l, ks]) => [l, ks.filter(k => T.some(x => x[0] === k))]).filter(g => g[1].length);
  const go = kk => { if (kk === 'cards') cState.view = 'list'; aState.tab = kk; render(); };
  const curG = AG.find(g => g[1].includes(aState.tab)) || AG[0];
  AG.forEach(([l, ks]) => tabs.append(el('button',{class: curG[0] === l ? 'on' : '', onclick: () => go(curG[0] === l ? aState.tab : (aState.last && aState.last[l]) || ks[0])}, ks.length === 1 ? (T.find(x => x[0] === ks[0])[1]) : l)));
  w.append(tabs);
  aState.last = { ...(aState.last || {}), [curG[0]]: aState.tab };
  if (can('reports_view') && (curG[0] === '📊 Аналитика' || DEMO)) w.append(k);
  if (curG[1].length > 1) { const sub = el('div',{class:'tabs subtabs'}); curG[1].forEach(kk => sub.append(el('button',{class: aState.tab === kk ? 'on' : '', onclick: () => go(kk)}, T.find(x => x[0] === kk)[1]))); w.append(sub); }
  const V = {control: controlTab, work: () => teacherView(true), topics: adminTopics, risk: () => riskTab(risk), parents: parentsTab, staff: staffTab, students: studentsTab, settings: settingsTab, roles: rolesTab, cards: studentCards, churn: churnTab, sched: scheduleTab, today: todayTab, camp: campTab, stime: stimeTab}[aState.tab]();
  w.append(V); return w;
}
function riskList() {
  const ms = MKEYS().filter(isPub); const m = ms[ms.length-1], pv = ms[ms.length-2]; if (!m) return [];
  return (S.students || []).filter(s => !s.paused).filter(s => { const n = total(s.months[m]), o = pv ? total(s.months[pv]) : null; return (n != null && o != null && n - o <= -100) || (n != null && n < 600); }).map(s => ({s, n: total(s.months[m]), o: pv ? total(s.months[pv]) : null, m, pv}));
}
function controlTab() {
  const c = el('div',{class:'card'}); const ms = MKEYS(); if (!ms.includes(curMonth)) ms.push(curMonth);
  for (const m of ms.slice(-3).reverse()) {
    const t = el('table'); t.append(el('tr',null, el('th',null,'Группа'), ...SUBJ.map(x => el('th',{class:'n'}, x[1]))));
    let full = true;
    for (const g of groups()) { const kids = S.students.filter(s => s.group === g && !s.paused); const pz = S.students.filter(s => s.group === g && s.paused).length;
      t.append(el('tr',null, el('td',null,`${g} (${kids.length})`, pz ? el('span',{class:'muted small'}, ` +${pz} на паузе`) : null), ...SUBJ.map((x,i) => { const n = kids.filter(s => s.months[m] && s.months[m][i] != null).length; if (n < kids.length) full = false; return el('td',{class:'n'}, el('span',{class:'pill ' + (n === kids.length ? 'p-ok' : n === 0 ? 'p-bad' : 'p-warn')}, `${n}/${kids.length}`)); }))); }
    const pub = isPub(m);
    c.append(el('div',{class:'hdr', style:'margin:14px 0 6px'}, el('h2',{style:'margin:0'}, MON(m)), pub ? el('span',{class:'pill p-ok'},'опубликован родителям') : el('span',{class:'pill p-warn'},'черновик'),
      !can('month_publish') ? null : el('button',{class:'btn ' + (pub ? 'sec' : ''), style:'margin-left:auto', onclick: async () => { if (!pub && !full && !confirm('Заполнено не всё. Детей с пустыми предметами родители увидят без итога. Всё равно опубликовать?')) return; if (await api('month_pub', {month: m, pub: !pub})) await reload(pub ? 'Снято с публикации' : 'Опубликовано — родители увидят результаты'); }}, pub ? 'Снять с публикации' : 'Опубликовать родителям')));
    c.append(el('div',{class:'tw'}, t));
  }
  const nw = (S.students || []).filter(isNew);
  if (nw.length) c.prepend(el('div',{class:'demo', style:'margin-bottom:10px'}, el('b',null, `Новенькие без входной диагностики: ${nw.length}. `), nw.map(s => `${s.name} (${s.group})`).join(', '), '. Проведите диагностику и внесите баллы в «Месячный тест» текущего месяца — иначе первый тест не с чем сравнить.'));
  c.append(el('p',{class:'muted small'},'Красное — учитель ещё не вносил. Опубликованный месяц учителя изменить не могут — только администратор (каждое изменение сохраняется в истории).'));
  return c;
}
function riskTab(risk) {
  const c = el('div',{class:'card'}); c.append(el('h2',null,'Дети, которых надо спасать'), el('p',{class:'muted small'},'Критерий: месячный тест упал на 100+ баллов или итог ниже 600 из 1500. Родитель такого ребёнка — главный кандидат не продлить обучение. Задача: звонок куратора и встреча до конца месяца.'));
  if (!risk.length) { c.append(el('p',{class:'muted'},'Таких детей нет 🎉')); return c; }
  const mStart = curMonth + '-01';
  const t = el('table'); t.append(el('tr',null, el('th',null,'Ученик'), el('th',null,'Группа'), el('th',{class:'n'},'Было'), el('th',{class:'n'},'Стало'), el('th',{class:'n'},'Δ'), el('th',null,'Комментарий в этом месяце'), el('th',null,'Номер родителя')));
  risk.sort((a,b) => (a.n - (a.o ?? a.n)) - (b.n - (b.o ?? b.n))).forEach(({s, n, o}) => { const p = (S.parents || []).find(p => p.sids.includes(s.id));
    t.append(el('tr',null, el('td',null,s.name), el('td',null,s.group), el('td',{class:'n'}, o ?? '—'), el('td',{class:'n'}, n), el('td',{class:'n'}, dSpan(o != null ? n - o : null)), el('td',null, S.comments.some(c => c.student_id === s.id && c.date >= mStart) ? el('span',{class:'pill p-ok'},'есть') : el('span',{class:'pill p-bad'},'нет')), el('td',null, p ? el('a',{href:'tel:+' + normPh(p.phone).replace(/^/,'7'), style:'color:var(--ink)'}, p.phone) : el('span',{class:'muted'},'нет в системе')))); });
  c.append(el('div',{class:'tw'}, t)); return c;
}
function adminTopics() {
  const W = el('div');
  if (!S.qtests.length) { W.append(el('div',{class:'card muted'},'Пока нет тестов по вопросам.')); return W; }
  W.append(el('div',{class:'card'}, el('h2',null,'Где центр отстаёт по темам'), el('p',{class:'muted small'},'Из тестов, где учителя отметили ответы по вопросам. «Пройдено на уроках» — сколько раз тему отметили в журнале. Пройдено, но освоено ниже 50% — вопрос к методике урока.')));
  S.qtests.forEach(q => { const sids = Object.keys(q.marks).map(Number); if (!sids.length) return;
    const c = el('div',{class:'card'}); c.append(el('h3',null, `${q.title} · ${sids.length} детей`));
    const t = el('table'); t.append(el('tr',null, el('th',null,'Тема'), el('th',{class:'n'},'Средний %'), el('th',null,''), el('th',{class:'n'},'Не справились'), el('th',{class:'n'},'Пройдено на уроках'), el('th',null,'Вывод')));
    qtStats(q, sids).forEach(x => { if (x.p == null) return; const nl = S.lessons.filter(l => l.subj === q.subj && l.topic === x.t).length;
      const v = x.p >= 75 ? ['освоено','p-ok'] : x.p >= 50 ? ['закрепить','p-warn'] : nl ? ['пройдено, но не освоено','p-bad'] : ['не пройдено / забыто','p-bad'];
      t.append(el('tr',null, el('td',null,x.t), el('td',{class:'n', style:`color:${pctC(x.p)};font-weight:600`}, x.p + '%'), el('td',{style:'width:110px'}, el('div',{class:'bar'}, el('i',{style:`width:${x.p}%;background:${pctC(x.p)}`}))), el('td',{class:'n'}, `${x.bad.length}/${x.per.length}`), el('td',{class:'n'}, nl || '—'), el('td',null, el('span',{class:'pill '+v[1]}, v[0])))); });
    c.append(el('div',{class:'tw'}, t)); W.append(c); });
  return W;
}

// ---------- аккаунты
let pf = null;
function showCreds(name, phone, pass, kids, onDone) {
  const msg = kids != null
    ? `Сәлеметсіз бе! Zerdeli кабинетіне кіру:\n${location.origin + BASE}\nНөмір: ${phone}\nУақытша құпиясөз: ${pass}\nАлғаш кіргенде өз құпиясөзіңізді қойыңыз. Мұнда ${kids} нәтижелері, мұғалімдердің пікірі және өтілген тақырыптар бар.\n\nЗдравствуйте! Вход в кабинет Zerdeli — по ссылке выше, номер ${phone}, временный пароль ${pass}. При первом входе придумайте свой пароль. Здесь результаты (${kids}), комментарии учителей и пройденные темы.`
    : `Кабинет Zerdeli для сотрудников:\n${location.origin + BASE}\nНомер: ${phone}\nВременный пароль: ${pass}\nПри первом входе придумайте свой пароль.`;
  const ov = el('div',{class:'ov'}); const box = el('div',{class:'card', style:'max-width:480px;width:100%'});
  const ta = el('textarea',{class:'in', style:'min-height:170px'}); ta.value = msg;
  box.append(el('h3',null,`Данные для входа: ${name}`), el('p',{class:'muted small'},'Временный пароль показывается только сейчас. Скопируйте сообщение и отправьте в WhatsApp.'), ta,
    el('div',{class:'hdr', style:'margin-top:8px'}, el('button',{class:'btn', onclick: async () => { try { await navigator.clipboard.writeText(msg); toast('Скопировано'); } catch(e) { ta.select(); toast('Выделено — нажмите Ctrl+C'); } }}, '📋 Скопировать'),
      el('a',{class:'btn sec', target:'_blank', rel:'noopener', href:'https://wa.me/7' + normPh(phone) + '?text=' + encodeURIComponent(msg)}, 'Открыть WhatsApp'), el('button',{class:'btn sec', style:'margin-left:auto', onclick: () => { ov.remove(); if (onDone) onDone(); }}, onDone ? 'Отправил → следующий' : 'Готово'), onDone ? el('button',{class:'btn sec', onclick: () => ov.remove()}, 'Стоп') : null));
  ov.append(box); document.body.append(ov);
}
const invited = new Set();
function parentsTab() {
  const W = el('div');
  W.append(el('div',{class:'card'}, el('div',{class:'hdr'}, el('h2',{style:'margin:0'},'Родители и доступ'), el('button',{class:'btn', style:'margin-left:auto', onclick: () => { pf = {name:'', phone:'', sids:[]}; render(); }}, '＋ Добавить родителя')),
    el('p',{class:'muted small', style:'margin:8px 0 0'},'Заведите родителя: имя, номер и его детей. Система выдаст временный пароль — отправьте его родителю. При первом входе родитель придумает свой. Родитель видит только отмеченных здесь детей.')));
  if (pf) W.append(parentForm());
  const P = S.parents || [];
  const kidsTxt = p => p.sids.map(id => (sById(id)||{name:''}).name.split(' ')[0]).filter(Boolean).join(', ');
  const invite = async (p, next) => { const r = await api('account_reset', {id: p.id}); if (!r) return; await load(); showCreds(p.name, r.phone, r.pass, kidsTxt(p), next); };
  const wait = P.filter(p => !p.last_login && !p.disabled);
  if (wait.length && can('parents_manage')) { const queue = () => { const q = (S.parents || []).filter(p => !p.last_login && !p.disabled && !invited.has(p.id)); if (!q.length) return toast('Всем отправлено'); invited.add(q[0].id); invite(q[0], queue); };
    W.append(el('div',{class:'card demo'}, el('div',{class:'hdr'}, el('div',null, el('b',null, `Не заходили: ${wait.length}`), el('div',{class:'small muted'}, 'Нажмите — откроется готовое сообщение с временным паролем для WhatsApp. Отправили → «следующий». Родитель при первом входе сам впишет ФИО и придумает пароль.')),
      el('button',{class:'btn', style:'margin-left:auto', onclick: queue}, `📲 Пригласить по очереди${invited.size ? ` (отправлено ${invited.size})` : ''}`)))); }
  const t = el('table'); t.append(el('tr',null, el('th',null,'Родитель'), el('th',null,'Номер'), el('th',null,'Дети'), el('th',null,'Пароль'), el('th',null,'Последний вход'), el('th',null,'')));
  P.forEach(p => t.append(el('tr',null, el('td',null,p.name), el('td',{style:'white-space:nowrap'}, p.phone), el('td',null, p.sids.map(id => el('span',{class:'pill p-g', style:'margin:1px 3px 1px 0'}, (sById(id)||{}).name || 'архив'))),
    el('td',null, p.disabled ? el('span',{class:'pill p-bad', title:'Все дети родителя исключены'},'доступ закрыт') : p.temp ? el('span',{class:'pill p-warn'},'временный') : el('span',{class:'pill p-ok'},'свой')), el('td',{class:'small'}, p.last_login ? fmtD(p.last_login) : el('span',{class:'pill p-bad'},'не заходил')),
    el('td',{style:'white-space:nowrap'}, el('button',{class:'btn sec sm', onclick: () => { pf = {id:p.id, name:p.name, phone:p.phone, sids:[...p.sids]}; render(); scrollTo({top:0}); }}, 'Изменить'), ' ',
      !p.last_login && !p.disabled ? el('button',{class:'btn sm', onclick: () => { invited.add(p.id); invite(p); }}, invited.has(p.id) ? '📲 Ещё раз' : '📲 Пригласить') : null, ' ',
      el('button',{class:'btn sec sm', onclick: async () => { if (!confirm(`Выдать ${p.name} новый временный пароль? Старый перестанет работать.`)) return; const r = await api('account_reset', {id: p.id}); if (r) { await load(); showCreds(p.name, r.phone, r.pass, p.sids.map(id => (sById(id)||{name:''}).name.split(' ')[0]).join(', ')); } }}, 'Сбросить пароль'), ' ',
      el('button',{class:'btn sec sm', onclick: async () => { if (confirm(`Удалить доступ ${p.name}?`) && await api('account_del', {id: p.id})) await reload('Доступ удалён'); }}, '×')))));
  W.append(el('div',{class:'card'}, P.length ? el('div',{class:'tw'}, t) : el('p',{class:'muted'},'Родителей пока нет.')));
  const none = (S.students || []).filter(s => !P.some(p => p.sids.includes(s.id)));
  if (none.length) W.append(el('div',{class:'card'}, el('h3',null,`Дети без родителя в системе (${none.length})`), el('p',{class:'muted small'},'Их родители пока не видят результаты.'), ...none.map(s => el('button',{class:'btn sec', style:'margin:3px 6px 3px 0', onclick: () => { pf = {name:'', phone:'', sids:[s.id]}; render(); scrollTo({top:0}); }}, `＋ ${s.name}`))));
  return W;
}
function parentForm() {
  const c = el('div',{class:'card', style:'border-color:var(--lime)'}); c.append(el('h3',null, pf.id ? 'Изменить родителя' : 'Новый родитель'));
  const nm = inp({type:'text', placeholder:'Имя родителя (напр. Айгерим, мама Адама)', value: pf.name, style:'flex:1;min-width:220px;margin:0'}); nm.addEventListener('input', () => pf.name = nm.value);
  const ph = inp({type:'tel', placeholder:'+7 7__ ___ __ __', value: pf.phone, style:'width:190px;margin:0'}); ph.addEventListener('input', () => pf.phone = ph.value);
  c.append(el('div',{class:'hdr', style:'margin-bottom:10px'}, nm, ph));
  const q = inp({type:'text', placeholder:'Найти ребёнка — имя или группа (напр. «6-1»)'}); const list = el('div',{class:'cbgrid', style:'max-height:240px;overflow:auto'});
  const fill = () => { list.replaceChildren(); (S.students || []).filter(s => !q.value.trim() || normQ(s.name + ' ' + s.group).includes(normQ(q.value))).sort((x, y) => (pf.sids.includes(y.id) ? 1 : 0) - (pf.sids.includes(x.id) ? 1 : 0)).forEach(s => { const cb = el('input',{type:'checkbox', checked: pf.sids.includes(s.id) ? '' : null}); cb.addEventListener('change', () => { pf.sids = cb.checked ? [...pf.sids, s.id] : pf.sids.filter(x => x !== s.id); }); list.append(el('label',null, cb, s.name, el('span',{class:'muted small'}, ' ' + s.group))); }); };
  q.addEventListener('input', fill); fill();
  c.append(el('div',{class:'small', style:'font-weight:600'},'Его дети:'), q, list);
  c.append(el('div',{class:'hdr', style:'margin-top:10px'}, el('button',{class:'btn sec', onclick: () => { pf = null; render(); }}, 'Отмена'), el('button',{class:'btn', style:'margin-left:auto', onclick: async () => {
    const r = await api('account_save', {id: pf.id, role:'parent', name: pf.name, phone: pf.phone, sids: pf.sids}); if (!r) return;
    const saved = pf; pf = null; await load(); if (r.pass) showCreds(saved.name, r.phone, r.pass, saved.sids.map(id => sById(id).name.split(' ')[0]).join(', ')); else toast('Сохранено');
  }}, pf.id ? 'Сохранить' : 'Создать и выдать пароль')));
  return c;
}
let sf = null;
function staffTab() {
  const W = el('div'); const roles = S.roles || [];
  const mine = S.me.perms || [];
  const assignable = roles.filter(r => S.me.owner || r.perms.every(p => mine.includes(p)));
  W.append(el('div',{class:'card'}, el('div',{class:'hdr'}, el('h2',{style:'margin:0'},'Сотрудники'), el('button',{class:'btn', style:'margin-left:auto', onclick: () => { sf = {role_id: (assignable.find(r => r.id === 'r_teacher') || assignable[0] || {}).id, name:'', phone:'', subj:[]}; render(); }}, '＋ Добавить сотрудника')),
    el('p',{class:'muted small', style:'margin:8px 0 0'}, 'Что может сотрудник, решает его роль. Роли и права настраивает главный администратор во вкладке «Роли и права».' + (S.me.owner ? '' : ' Вы можете выдавать только роли, права которых не больше ваших.'))));
  if (sf) {
    const c = el('div',{class:'card', style:'border-color:var(--lime)'}); c.append(el('h3',null, sf.id ? 'Изменить сотрудника' : 'Новый сотрудник'));
    const nm = inp({type:'text', placeholder:'Имя и фамилия', value: sf.name, style:'flex:1;min-width:200px;margin:0'}); nm.addEventListener('input', () => sf.name = nm.value);
    const ph = inp({type:'tel', placeholder:'+7 7__ ___ __ __', value: sf.phone, style:'width:190px;margin:0'}); ph.addEventListener('input', () => sf.phone = ph.value);
    const parts = [nm, ph];
    if (!sf.owner) { const rl = el('select',{class:'in', onchange: e => { sf.role_id = e.target.value; render(); }}); assignable.forEach(r => rl.append(el('option',{value:r.id, selected: r.id === sf.role_id ? '' : null}, r.name))); parts.push(rl); }
    c.append(el('div',{class:'hdr'}, ...parts));
    const role = roles.find(r => r.id === sf.role_id);
    if (role) c.append(el('p',{class:'muted small', style:'margin:8px 0 0'}, 'Права роли: ' + (role.perms.map(p => ((S.permList || []).find(x => x[0] === p) || [p,p])[1].split(':')[0]).join(' · ') || 'нет')));
    if (role && !role.perms.includes('all_subjects')) { const sb = el('div',{class:'cbgrid'}); SUBJ.forEach(([k,n]) => { const cb = el('input',{type:'checkbox', checked: sf.subj.includes(k) ? '' : null}); cb.addEventListener('change', () => sf.subj = cb.checked ? [...sf.subj, k] : sf.subj.filter(x => x !== k)); sb.append(el('label',null, cb, n)); }); c.append(el('div',{class:'small', style:'font-weight:600;margin-top:8px'},'Его предметы:'), sb); }
    c.append(el('div',{class:'hdr', style:'margin-top:10px'}, el('button',{class:'btn sec', onclick: () => { sf = null; render(); }}, 'Отмена'), el('button',{class:'btn', style:'margin-left:auto', onclick: async () => {
      const r = await api('account_save', {id: sf.id, role:'staff', role_id: sf.role_id, name: sf.name, phone: sf.phone, subj: sf.subj}); if (!r) return; const sv = sf; sf = null; await load(); if (r.pass) showCreds(sv.name, r.phone, r.pass, null); else toast('Сохранено');
    }}, sf.id ? 'Сохранить' : 'Создать и выдать пароль')));
    W.append(c);
  }
  const t = el('table'); t.append(el('tr',null, el('th',null,'Имя'), el('th',null,'Роль'), el('th',null,'Предметы'), el('th',null,'Номер'), el('th',null,'Обучение'), el('th',null,'Последний вход'), el('th',null,'')));
  (S.staff || []).forEach(p => { const role = roles.find(r => r.id === p.role_id); const allS = p.owner || (role && role.perms.includes('all_subjects'));
    t.append(el('tr',null, el('td',null,p.name), el('td',null, p.owner ? el('span',{class:'pill p-lime'},'Главный администратор') : (p.role_name || el('span',{class:'pill p-bad'},'без роли'))), el('td',{class:'small'}, allS ? 'все' : (p.subj.map(k => SNAME[k]).join(', ') || el('span',{class:'pill p-bad'},'не назначены'))), el('td',{style:'white-space:nowrap'}, p.phone || '—'), el('td',{style:'white-space:nowrap'}, p.owner ? '—' : p.onboarded ? [el('span',{class:'pill p-ok'},'пройдено'), ' ', p.id === S.me.id ? null : el('button',{class:'btn sec sm', title:'Заставить пройти обучение заново', onclick: async () => { if (confirm(`${p.name} пройдёт обучение заново при следующем входе. Продолжить?`) && await api('onboard_reset', {id: p.id})) await reload('Обучение будет показано при входе'); }}, '↻')] : el('span',{class:'pill p-warn', title: p.onb_at ? 'последний шаг ' + fmtD(String(p.onb_at).slice(0,10)) : ''}, p.onb_step ? `обучение: шаг ${p.onb_step + 1} из ${DEMO_STEPS.length}` : p.last_login ? 'начал, не продвинулся' : 'не заходил')), el('td',{class:'small'}, p.last_login ? fmtD(p.last_login) : '—'),
    el('td',{style:'white-space:nowrap'}, p.id === S.me.id ? el('button',{class:'btn sec sm', onclick: () => { sf = {id:p.id, owner:p.owner, role_id:p.role_id, name:p.name, phone:p.phone, subj:[...p.subj]}; render(); scrollTo({top:0}); }}, 'Изменить') : p.owner ? null : [el('button',{class:'btn sec sm', onclick: () => { sf = {id:p.id, role_id:p.role_id, name:p.name, phone:p.phone, subj:[...p.subj]}; render(); scrollTo({top:0}); }}, 'Изменить'), ' ',
      el('button',{class:'btn sec sm', onclick: async () => { if (!confirm(`Выдать ${p.name} новый временный пароль?`)) return; const r = await api('account_reset', {id: p.id}); if (r) { await load(); showCreds(p.name, r.phone, r.pass, null); } }}, 'Сбросить пароль'), ' ',
      el('button',{class:'btn sec sm', onclick: async () => { if (confirm(`Удалить сотрудника ${p.name}?`) && await api('account_del', {id: p.id})) await reload('Удалено'); }}, '×')]))); });
  W.append(el('div',{class:'card'}, el('div',{class:'tw'}, t))); return W;
}
let rf = null;
function rolesTab() {
  const W = el('div'); const roles = S.roles || [], PL = S.permList || [];
  W.append(el('div',{class:'card'}, el('div',{class:'hdr'}, el('h2',{style:'margin:0'},'Роли и права'), el('button',{class:'btn', style:'margin-left:auto', onclick: () => { rf = {name:'', perms:[]}; render(); }}, '＋ Новая роль')),
    el('p',{class:'muted small', style:'margin:8px 0 0'},'Отметьте галочками, что может каждая роль, и нажмите «Сохранить». Изменения сразу действуют для всех сотрудников с этой ролью. Создавать роли может только главный администратор — у вас все права всегда.')));
  const editor = (r) => {
    const c = el('div',{class:'card', style: rf && rf === r ? 'border-color:var(--lime)' : ''});
    const nm = inp({type:'text', value: r.name, placeholder:'Название роли (напр. Методист)', style:'max-width:360px'}); nm.addEventListener('input', () => r.name = nm.value);
    c.append(el('div',{class:'hdr'}, nm, r.used != null ? el('span',{class:'muted small'}, `сотрудников с этой ролью: ${r.used}`) : null));
    const g = el('div',{class:'permgrid'});
    PL.forEach(([id, label]) => { const cb = el('input',{type:'checkbox', checked: r.perms.includes(id) ? '' : null}); cb.addEventListener('change', () => { r.perms = cb.checked ? [...r.perms, id] : r.perms.filter(x => x !== id); }); g.append(el('label',null, cb, label)); });
    c.append(g, el('div',{class:'hdr', style:'margin-top:10px'},
      r.id && !r.used ? el('button',{class:'btn sec', onclick: async () => { if (confirm(`Удалить роль «${r.name}»?`) && await api('role_del', {id: r.id})) await reload('Роль удалена'); }}, 'Удалить роль') : null,
      !r.id ? el('button',{class:'btn sec', onclick: () => { rf = null; render(); }}, 'Отмена') : null,
      el('button',{class:'btn', style:'margin-left:auto', onclick: async () => { if (await api('role_save', {id: r.id, name: r.name, perms: r.perms})) { rf = null; await reload('Роль сохранена'); } }}, r.id ? 'Сохранить' : 'Создать роль')));
    return c;
  };
  if (rf) W.append(editor(rf));
  roles.forEach(r => W.append(editor({...r, perms:[...r.perms]})));
  return W;
}

// ---------- выпадающий список с поиском (вместо datalist: одинаково работает на телефоне и компьютере)
const normQ = x => String(x || '').toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();
function combo({ value = '', placeholder = '', options, onPick, allowNew = true, newLabel = v => `＋ Новая группа «${v}»`, style = '', inputStyle = '' }) {
  const wrap = el('div',{class:'combo', style}); const i = inp({type:'text', value, placeholder, autocomplete:'off', style:'width:100%;margin:0;' + inputStyle});
  const dd = el('div',{class:'combo-dd'}); let act = -1, items = [];
  const place = () => { const r = i.getBoundingClientRect(); dd.style.left = Math.max(4, Math.min(r.left, innerWidth - Math.max(r.width, 220) - 4)) + 'px'; dd.style.top = r.bottom + 2 + 'px'; dd.style.width = Math.max(r.width, 220) + 'px'; dd.style.maxHeight = Math.max(140, innerHeight - r.bottom - 12) + 'px'; };
  const hide = () => { dd.style.display = 'none'; act = -1; };
  const show = () => {
    const q = normQ(i.value), all = options();
    items = all.filter(o => !q || normQ(o.v).includes(q) || normQ(o.v).replace(/[^0-9a-zа-яәіңғүұқөһ]/g, '').includes(q.replace(/[^0-9a-zа-яәіңғүұқөһ]/g, '')))
      .sort((a, b) => (normQ(b.v).startsWith(q) ? 1 : 0) - (normQ(a.v).startsWith(q) ? 1 : 0)).slice(0, 40);
    if (allowNew && q && !all.some(o => normQ(o.v) === q)) items.push({ v: i.value.trim(), isNew: true });
    dd.replaceChildren(...items.map((o, k) => el('div',{class:'ci' + (k === act ? ' on' : '') + (o.isNew ? ' new' : ''), onmousedown: e => { e.preventDefault(); pick(o); }},
      el('span',null, o.isNew ? newLabel(o.v) : o.v), o.hint ? el('span',{class:'muted small'}, o.hint) : null)));
    if (!items.length) dd.append(el('div',{class:'ci muted'}, q ? 'Ничего не найдено' : 'Список пуст'));
    place(); dd.style.display = 'block';
  };
  const pick = o => { i.value = o.v; hide(); if (onPick) onPick(o.v, !!o.isNew); };
  i.addEventListener('focus', () => { act = -1; show(); });
  i.addEventListener('input', () => { act = -1; show(); });
  i.addEventListener('blur', () => setTimeout(hide, 150));
  i.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { act = Math.min(items.length - 1, act + 1); show(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { act = Math.max(0, act - 1); show(); e.preventDefault(); }
    else if (e.key === 'Enter') { if (act >= 0 && items[act]) pick(items[act]); else if (i.value.trim()) pick({ v: i.value.trim(), isNew: !options().some(o => normQ(o.v) === normQ(i.value)) }); e.preventDefault(); }
    else if (e.key === 'Escape') hide();
  });
  addEventListener('scroll', () => { if (dd.style.display === 'block') place(); }, true);
  wrap.append(i, dd); wrap.input = i; return wrap;
}
const groupOptions = () => groups().map(g => ({ v: g, hint: `${(S.students || []).filter(s => s.group === g).length} уч.` }));
let stState = { q: '', grp: '', bulk: false, leave: null, pause: null, diag: null, showArch: false, ren: null };
const PAUSE_REASONS = ['Болеет', 'Каникулы / отъезд', 'Взяли перерыв', 'Ждём оплату', 'Другое'];
const LEAVE_REASONS = ['Перестал ходить', 'Поступил в НИШ / окончил подготовку', 'Перевёлся в другой филиал', 'Перешёл в другой центр', 'Финансовые причины', 'Переезд', 'Другое'];
async function addStudent(name, group, force) {
  const r = await api('student_save', {name, group, force});
  if (r && r.dup) { const d = r.dup; toast(d.archived ? `«${name}» есть в архиве (${d.group}) — верните его из архива, а не заводите заново` : `«${name}» уже есть в группе ${d.group} — переведите его, а не заводите заново`); return false; }
  return r ? (r.id || true) : false;
}
function studentsTab() {
  const W = el('div'); const all = S.students || [], arch = S.archived || [];
  W.append(groupKidsCard());
  { const dd = dupCard(); if (dd) W.append(dd); }
  { const mv = movesCard(); if (mv) W.append(mv); }
  W.append(groupsCard(all));
  // список
  const gs = groups(); const cnt = g => all.filter(s => s.group === g).length;
  const q = inp({type:'search', placeholder:'Поиск по имени', value: stState.q, style:'flex:1;min-width:160px;margin:0'});
  const gsel = el('select',{class:'in', onchange: e => { stState.grp = e.target.value; draw(); }}); gsel.append(el('option',{value:''}, `Все группы (${all.length})`)); gs.forEach(g => gsel.append(el('option',{value:g, selected: g === stState.grp ? '' : null}, `${g} (${cnt(g)})`)));
  const box = el('div');
  W.append(el('div',{class:'card'}, el('div',{class:'hdr'}, el('h2',{style:'margin:0'}, `Учатся сейчас: ${all.length}`)), el('div',{class:'hdr', style:'margin-top:10px'}, q, gsel),
    el('p',{class:'muted small', style:'margin:8px 0 0'},'Имя и группу можно исправить прямо в строке — сохраняется само. «Исключить» убирает ученика из списков и закрывает родителю доступ к нему, но все оценки и комментарии остаются в архиве.'), box));
  function draw() {
    box.innerHTML = ''; const ql = stState.q.trim().toLowerCase();
    const rows = all.filter(s => (!stState.grp || s.group === stState.grp) && (!ql || s.name.toLowerCase().includes(ql)));
    const t = el('table'); t.append(el('tr',null, el('th',null,'Ученик'), el('th',null,'Группа'), el('th',null,'Родители'), el('th',null,'')));
    rows.forEach(s => {
      const nm = inp({type:'text', value: s.name, style:'width:100%;min-width:170px;margin:0;padding:4px 8px'});
      nm.addEventListener('change', async () => { const r = await api('student_save', {id: s.id, name: nm.value, group: s.group}); if (r && r.dup) { toast(`Имя «${nm.value}» уже занято (${r.dup.archived ? 'архив' : r.dup.group})`); nm.value = s.name; } else if (r) await reload('Имя исправлено'); });
      const g = combo({ value: s.group, options: groupOptions, style:'width:160px', inputStyle:'padding:4px 8px', onPick: async v => { if (v === s.group) return; if (await api('student_save', {id: s.id, name: s.name, group: v, force: true})) await reload(`${s.name} → ${v}`); } });
      const ps = (S.parents || []).filter(p => p.sids.includes(s.id));
      const zz = zoneOf(staffKid(s));
      t.append(el('tr',{class: s.paused ? 'paused' : ''}, el('td',null, nm, s.paused ? el('div',{class:'small muted'}, `⏸ пауза: ${s.pauseReason || ''}`) : null, isNew(s) ? el('span',{class:'pill p-warn', style:'margin-top:3px'},'новенький — нужна диагностика') : null), el('td',null, g),
        el('td',{class:'small'}, ps.length ? ps.map(p => p.name).join(', ') : can('parents_manage') ? el('button',{class:'btn sec sm', onclick: () => { pf = {name:'', phone:'', sids:[s.id]}; aState.tab = 'parents'; render(); scrollTo({top:0}); }}, '＋ родитель') : el('span',{class:'pill p-bad'},'нет')),
        el('td',{style:'white-space:nowrap'}, diagBtn(s, () => { stState.diag = stState.diag === s.id ? null : s.id; stState.pause = stState.leave = null; draw(); }), ' ', s.paused ? el('button',{class:'btn sec sm', onclick: async () => { if (await api('student_pause', {id: s.id, on: false})) await reload(`${s.name} снова учится`); }}, '▶ Снять паузу') : el('button',{class:'btn sec sm', onclick: () => { stState.pause = stState.pause === s.id ? null : s.id; stState.leave = null; draw(); }}, '⏸ Пауза'), ' ', el('button',{class:'btn sec sm', onclick: () => { stState.leave = stState.leave === s.id ? null : s.id; stState.pause = null; draw(); }}, 'Исключить'))));
      if (stState.diag === s.id) t.append(el('tr',{class:'pausing'}, el('td',{colspan:4}, diagPanel(s))));
      if (stState.pause === s.id) {
        const pr = el('select',{class:'in'}); PAUSE_REASONS.forEach(x => pr.append(el('option',{value:x}, x)));
        t.append(el('tr',{class:'pausing'}, el('td',{colspan:4}, el('div',{class:'hdr'}, el('b',null, `Пауза для ${s.name}`), pr, el('span',{class:'muted small'},'Ребёнок остаётся в базе, но не считается в контроле тестов и зоне риска.'),
          el('button',{class:'btn sec sm', onclick: () => { stState.pause = null; draw(); }}, 'Отмена'),
          el('button',{class:'btn sm', onclick: async () => { if (await api('student_pause', {id: s.id, on: true, reason: pr.value})) { stState.pause = null; await reload(`${s.name} — на паузе`); } }}, 'Поставить паузу')))));
      }
      if (stState.leave === s.id) {
        const rs = el('select',{class:'in'}); LEAVE_REASONS.forEach(x => rs.append(el('option',{value:x}, x)));
        const note = inp({type:'text', placeholder:'Комментарий (необязательно)', style:'flex:1;min-width:160px;margin:0'});
        const risky = zz.z === 'red' || zz.z === 'yellow';
        const cl = el('select',{class:'in'}); [['','Звонок родителю?'],['yes','Звонили родителю'],['no','Не звонили']].forEach(([v, l]) => cl.append(el('option',{value:v}, l)));
        t.append(el('tr',{class:'leave'}, el('td',{colspan:4}, el('div',{class:'hdr'}, el('b',null, `Исключить ${s.name}?`), rs, note,
          el('button',{class:'btn sec sm', onclick: () => { stState.leave = null; draw(); }}, 'Отмена'),
          risky ? cl : null,
          el('button',{class:'btn sm', onclick: async () => { if (risky && !cl.value) return toast('Отметьте, был ли звонок родителю'); const r = await api('student_archive', {id: s.id, reason: rs.value + (note.value.trim() ? ': ' + note.value.trim() : ''), zone: zz.z, called: cl.value || null}); if (r) { stState.leave = null; await reload(r.closedParents && r.closedParents.length ? `${s.name} — в архиве. Доступ закрыт: ${r.closedParents.join(', ')}` : `${s.name} — в архиве`); } }}, 'Исключить')),
          risky ? el('div',{class:'small', style:'margin-top:6px;color:var(--bad)'}, `${zz.label}: ${zz.reasons.join('; ')}. Перед исключением позвоните родителю — часто ребёнка можно удержать, если показать план по его темам.`) : null,
          ps.length ? el('div',{class:'muted small', style:'margin-top:6px'}, `Родитель (${ps.map(p => p.name).join(', ')}) перестанет видеть этого ребёнка. Если других учащихся детей у родителя нет — его доступ закроется автоматически и откроется снова, если ребёнка вернуть.`) : null)));
      }
    });
    if (!rows.length) box.append(el('p',{class:'muted'},'Никого не нашли.')); else box.append(el('div',{class:'tw'}, t));
  }
  q.addEventListener('input', () => { stState.q = q.value; draw(); });
  draw();
  // архив
  const ac = el('div',{class:'card'});
  ac.append(el('div',{class:'hdr'}, el('h2',{style:'margin:0'}, `Архив (выбывшие): ${arch.length}`), arch.length ? el('button',{class:'btn sec sm', style:'margin-left:auto', onclick: () => { stState.showArch = !stState.showArch; render(); }}, stState.showArch ? 'Скрыть' : 'Показать') : null));
  if (stState.showArch && arch.length) {
    const t = el('table'); t.append(el('tr',null, el('th',null,'Ученик'), el('th',null,'Была группа'), el('th',null,'Когда'), el('th',null,'Причина'), el('th',null,'')));
    arch.forEach(s => t.append(el('tr',null, el('td',null, s.name), el('td',null, s.group), el('td',{class:'small', style:'white-space:nowrap'}, s.left_at ? fmtD(s.left_at.slice(0,10)) : '—'), el('td',{class:'small'}, s.left_reason || '—'),
      el('td',{style:'white-space:nowrap'}, combo({ value: s.group, options: groupOptions, style:'width:150px;display:inline-block;vertical-align:middle', inputStyle:'padding:4px 8px', newLabel: v => `＋ «${v}»`, onPick: v => { s._rg = v; } }), ' ', el('button',{class:'btn sec sm', onclick: async () => { if (await api('student_restore', {id: s.id, group: s._rg || s.group})) await reload(`${s.name} снова учится`); }}, 'Вернуть'),
        S.me.owner ? [' ', el('button',{class:'btn sec sm', title:'Удалить навсегда вместе с оценками', onclick: async () => { const c = prompt(`Удалить ${s.name} НАВСЕГДА вместе со всеми оценками, комментариями и тестами? Это нельзя отменить (в недельной резервной копии данные останутся до её удаления).\n\nДля подтверждения впишите имя ученика:`); if (c === null) return; if (await api('student_delete', {id: s.id, confirm: c})) await reload('Удалено навсегда'); }}, '🗑')] : null))));
    ac.append(el('div',{class:'tw', style:'margin-top:10px'}, t));
  } else if (!arch.length) ac.append(el('p',{class:'muted small'},'Здесь будут ученики, которых исключили. Их оценки сохраняются, ученика можно вернуть.'));
  W.append(ac);
  return W;
}
function settingsTab() {
  const W = el('div'); const st = S.settings || {};
  const c = el('div',{class:'card'}); c.append(el('h2',null,'ИИ для распознавания тестов (Google Gemini)'),
    el('p',{class:'muted small'}, 'Бесплатный ключ: зайдите на aistudio.google.com под аккаунтом центра → «Get API key» → «Create API key» → скопируйте и вставьте сюда. Ключ хранится на сервере и не виден учителям. В ИИ уходят только фото чистого теста — без имён детей.'),
    el('p',null, st.geminiSet ? el('span',{class:'pill p-ok'},'ключ сохранён') : el('span',{class:'pill p-bad'},'ключ не задан — распознавание не работает')));
  const k = inp({type:'password', placeholder: st.geminiSet ? 'Вставьте новый ключ, чтобы заменить' : 'Ключ Gemini API'});
  const md = inp({type:'text', value: st.geminiModel || 'gemini-3.5-flash', placeholder:'Модель'});
  c.append(k, el('div',{class:'small muted'},'Модель (менять только если Google переименует):'), md, el('button',{class:'btn', onclick: async () => { if (await api('settings', {geminiKey: k.value, geminiModel: md.value})) await reload('Сохранено'); }}, 'Сохранить'));
  W.append(c);
  const c2 = el('div',{class:'card'}); c2.append(el('h2',null,'Импорт данных'), el('p',{class:'muted small'},'Загрузка файла с учениками, месячными тестами и тестами по вопросам (формат Zerdeli JSON). Повторный импорт не создаёт дубликатов — ученики ищутся по имени.'));
  const fi = el('input',{type:'file', accept:'.json,application/json'});
  c2.append(fi, el('button',{class:'btn', style:'margin-top:8px', onclick: async () => {
    const f = fi.files[0]; if (!f) return toast('Выберите файл');
    let data; try { data = JSON.parse(await f.text()); } catch(e) { return toast('Файл не читается'); }
    const r = await api('import', {data}); if (r) await reload(`Импортировано: учеников ${r.report.students}, оценок ${r.report.scores}, тестов ${r.report.qtests}`);
  }}, 'Импортировать'));
  W.append(c2);
  const bl = S.settings && S.settings.backupLast;
  const c3 = el('div',{class:'card'}); c3.append(el('h2',null,'Резервная копия'),
    el('p',{class:'muted small'},'Раз в неделю Google сам забирает копию всех учебных данных (ученики, баллы, темы, комментарии) в Google Диск zerdeli.ala@gmail.com → «Zerdeli Gagarina» → «01 Резервные копии кабинета». Пароли и ключи в копию не попадают.'),
    el('p',null, 'Последняя автоматическая копия: ', bl ? el('b',null, fmtD(bl.slice(0,10))) : el('span',{class:'pill p-bad'},'ещё не было')),
    el('div',{class:'hdr'}, el('button',{class:'btn sec', onclick: async () => {
      const r = await api('backup_now', {}); if (!r) return;
      const a = el('a',{href: URL.createObjectURL(new Blob([JSON.stringify(r)], {type:'application/json'})), download: `kabinet-backup-${new Date().toISOString().slice(0,10)}.json`}); document.body.append(a); a.click(); a.remove();
      toast('Копия скачана на это устройство');
    }}, '⬇ Скачать копию сейчас'),
    S.me.owner ? el('button',{class:'btn sec', onclick: async () => {
      if (!confirm('Создать новый ключ для автоматической копии? Старый ключ перестанет работать — его нужно будет заменить в Google Apps Script.')) return;
      const r = await api('backup_key_new', {}); if (!r) return;
      prompt('Новый ключ (показывается один раз). Скопируйте его в Google Apps Script → Свойства скрипта → BACKUP_KEY:', r.key);
    }}, '🔑 Новый ключ для автокопии') : null));
  W.append(c3); return W;
}

document.addEventListener('keydown', e => { if (e.key === 'Escape') { const o = document.querySelector('.ov'); if (o) o.remove(); } });
// ================= КАРТОЧКИ УЧЕНИКОВ (сотрудники) =================
const ZONES = { redTotal: 600, yellowTotal: 900, drop: -100, lowPct: 40, redLowSubj: 2 };
const STAGES = [[1100, 'Уверенный уровень'], [900, 'Близко к цели'], [600, 'Подтягиваем'], [0, 'Базовые пробелы']];
let cState = { view: 'list', sid: null, subj: null, open: null, q: '', grp: '' };
const ai = {};
function staffKid(st) {
  const months = Object.fromEntries(Object.entries(st.months || {}).filter(([, v]) => v && v.some(x => x != null)));
  return { ...st, months,
    qtests: (S.qtests || []).filter(q => q.marks && q.marks[st.id]).map(q => ({ id: q.id, subj: q.subj, title: q.title, month: q.month, topics: q.topics, fix: q.fix, marks: q.marks[st.id] })),
    topicScores: (S.topicScores || []).filter(t => t.student_id === st.id),
    lessons: (S.lessons || []).filter(l => l.grp === st.group).map(l => { const mk = (S.marks || []).find(x => x.lesson_id === l.id && x.student_id === st.id);
      return { ...l, was: (l.sids || []).includes(st.id), hwMark: mk ? mk.hw : null, actMark: mk ? mk.act : null, files: (S.files || []).filter(f => f.lesson_id === l.id && f.kind === 'lesson') }; }),
    plan: (S.plan || []).filter(p => p.grp === st.group),
    stopics: (S.stopics || []).filter(x => x.student_id === st.id),
    comments: (S.comments || []).filter(c => c.student_id === st.id) };
}
function lastMonths(s) { const ms = Object.keys(s.months).sort().filter(m => total(s.months[m]) != null); return [ms[ms.length-1], ms[ms.length-2]]; }
function zoneOf(s) {
  if (s.paused) return { z: 'pause', label: 'Пауза', cls: 'p-g', reasons: [s.pauseReason || 'пауза'], stage: '—', tot: null, d: null };
  const [m, pv] = lastMonths(s); if (!m) return { z: 'none', label: 'нет данных', cls: 'p-g', reasons: [], stage: '—', tot: null, d: null };
  const tot = total(s.months[m]), d = pv ? tot - total(s.months[pv]) : null;
  const low = SUBJ.map(([k, nm, mx], i) => ({ nm, p: Math.round(s.months[m][i] / mx * 100) })).filter(x => x.p < ZONES.lowPct);
  const reasons = [];
  if (tot < ZONES.redTotal) reasons.push(`итог ${tot}`);
  if (d != null && d <= ZONES.drop) reasons.push(`падение ${d}`);
  low.forEach(x => reasons.push(`${x.nm} ${x.p}%`));
  let z = 'green';
  if (tot < ZONES.redTotal || (d != null && d <= ZONES.drop) || low.length >= ZONES.redLowSubj) z = 'red';
  else if (tot < ZONES.yellowTotal || low.length === 1) z = 'yellow';
  if (z === 'yellow' && tot < ZONES.yellowTotal && !reasons.length) reasons.push(`итог ${tot}`);
  const stage = STAGES.find(([t]) => tot >= t)[1];
  return { z, tot, d, m, pv, stage, reasons, label: {red: 'Красная зона', yellow: 'Жёлтая зона', green: 'Зелёная зона'}[z], cls: {red: 'p-bad', yellow: 'p-warn', green: 'p-ok'}[z] };
}
function needHelp(s) { return SUBJ.reduce((a, [k]) => { const src = kidTopics(s, k)[0]; return a + (src ? src.topics.filter(t => t.p != null && t.p < 50).length : 0); }, 0); }
function groupTopicPct(s, k, src, topic) {
  const key = s.group + '|' + k + '|' + src.title + '|' + src.month; const cache = groupTopicPct.c = groupTopicPct.c || {};
  if (!cache[key] || cache[key].S !== S) {
    const acc = {};
    (S.students || []).filter(x => x.group === s.group).forEach(x => { const sr = kidTopics(staffKid(x), k).find(y => y.title === src.title && y.month === src.month); if (sr) sr.topics.forEach(t => { if (t.p == null) return; (acc[t.t] = acc[t.t] || []).push(t.p); }); });
    cache[key] = { S, v: Object.fromEntries(Object.entries(acc).map(([t, a]) => [t, Math.round(a.reduce((p, q) => p + q, 0) / a.length)])) };
  }
  return cache[key].v[topic] ?? null;
}
function grpSubjAvg(g, m, i) { const xs = (S.students || []).filter(s => grpOf(s, m) === g && s.months[m] && s.months[m][i] != null).map(s => s.months[m][i]); return xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null; }
function goCards(patch) { Object.assign(cState, patch); render(); scrollTo({top:0}); }
function studentCards() {
  const st = cState.sid && (S.students || []).find(x => x.id === cState.sid);
  if (!st || cState.view === 'list') return cardList();
  const s = staffKid(st);
  if (cState.view === 'subj' && cState.subj) return subjView(s, cState.subj, { staff: true, back: () => goCards({view: 'subjects', open: null}),
    open: () => cState.open, setOpen: v => { cState.open = v; render(); }, gs: (mm, k) => grpSubjAvg(s.group, mm, SUBJ.findIndex(x => x[0] === k)), gt: (src, t) => groupTopicPct(s, cState.subj, src, t) });
  if (cState.view === 'subjects') {
    const w = el('div',{class:'wrap narrow'});
    w.append(el('button',{class:'btn sec sm', onclick: () => goCards({view: 'dash'})}, '← ' + s.name), el('h1',{style:'margin-top:12px'}, 'Предметы'), el('p',{class:'muted'}, `${s.name} · группа ${s.group}`));
    w.append(subjGrid(s, k => goCards({view: 'subj', subj: k, open: null})));
    return w;
  }
  return cardDash(s);
}
function cardList() {
  const w = el('div');
  const all = (S.students || []).map(st => { const s = staffKid(st); return { s, z: zoneOf(s), h: needHelp(s) }; });
  const gs = [...new Set(all.map(x => x.s.group))].sort();
  const q = inp({type:'search', placeholder:'Поиск по имени', value: cState.q, style:'flex:1;min-width:180px;margin:0'});
  const gsel = el('select',{class:'in', onchange: e => { cState.grp = e.target.value; draw(); }}); gsel.append(el('option',{value:''},'Все группы')); gs.forEach(g => gsel.append(el('option',{value:g, selected: g === cState.grp ? '' : null}, g)));
  const cnt = {red:0, yellow:0, green:0, pause:0}; all.forEach(x => cnt[x.z.z] = (cnt[x.z.z] || 0) + 1);
  w.append(el('div',{class:'card'}, el('div',{class:'hdr'}, el('h2',{style:'margin:0'},'Ученики'), el('span',{class:'pill p-bad'}, `красная: ${cnt.red}`), el('span',{class:'pill p-warn'}, `жёлтая: ${cnt.yellow}`), el('span',{class:'pill p-ok'}, `зелёная: ${cnt.green}`), cnt.pause ? el('span',{class:'pill p-g'}, `пауза: ${cnt.pause}`) : null),
    el('div',{class:'hdr', style:'margin-top:10px'}, q, gsel), el('p',{class:'muted small', style:'margin:8px 0 0'},'Нажмите на ученика — откроется его дашборд. Сверху — красная зона.')));
  const list = el('div',{class:'slist'}); w.append(list);
  const ord = {red: 0, yellow: 1, green: 2, none: 3, pause: 4};
  function draw() {
    list.innerHTML = '';
    const ql = cState.q.trim().toLowerCase();
    const rows = all.filter(x => (!cState.grp || x.s.group === cState.grp) && (!ql || x.s.name.toLowerCase().includes(ql))).sort((a, b) => ord[a.z.z] - ord[b.z.z] || (a.z.tot ?? 9999) - (b.z.tot ?? 9999));
    if (!rows.length) list.append(el('div',{class:'card muted'},'Никого не нашли.'));
    rows.forEach(({s, z, h}) => list.append(el('button',{class:'srow z-' + z.z, onclick: () => goCards({view: 'dash', sid: s.id})},
      el('div',{class:'sr1'}, el('b',null, s.name), el('span',{class:'muted small'}, s.group)),
      el('div',{class:'sr2'}, el('span',{class:'tot'}, z.tot ?? '—', el('span',{class:'muted small'},' / 1500')), z.d != null ? el('span',{class:'chip ' + (z.d >= 0 ? 'up' : 'dn')}, (z.d > 0 ? '+' : '') + z.d) : null,
        el('span',{class:'pill ' + z.cls}, z.label), isNew(s) ? el('span',{class:'pill p-warn'},'новенький') : null, h ? el('span',{class:'muted small'}, `тем «нужна помощь»: ${h}`) : null))));
  }
  q.addEventListener('input', () => { cState.q = q.value; draw(); });
  draw(); return w;
}
function cardDash(s) {
  const w = el('div',{class:'wrap narrow'}); const z = zoneOf(s);
  w.append(el('button',{class:'btn sec sm', onclick: () => goCards({view: 'list', sid: null})}, '← Все ученики'));
  w.append(el('h1',{style:'margin-top:12px'}, s.name), el('p',{class:'muted'}, `Группа ${s.group}`));
  w.append(el('div',{class:'card zone z-' + z.z}, el('div',{class:'hdr'}, el('span',{class:'pill ' + z.cls, style:'font-size:14px'}, z.label), el('b',null, 'Этап: ' + z.stage)),
    z.z === 'pause' ? el('div',{style:'margin-top:8px'}, `На паузе: ${s.pauseReason || ''}${s.pausedAt ? ' · с ' + fmtD(s.pausedAt.slice(0,10)) : ''}`) : z.reasons.length && z.z !== 'green' ? el('div',{style:'margin-top:8px'}, `Почему ${z.z === 'red' ? 'красная' : 'жёлтая'}: ${z.reasons.join('; ')}`) : el('div',{class:'muted', style:'margin-top:8px'}, z.z === 'green' ? 'Провалов по предметам нет.' : ''),
    el('button',{class:'btn', style:'margin-top:12px', onclick: () => goCards({view: 'subjects'})}, '📚 Предметы и темы →')));
  w.append(heroCard(s, mm => grpAvg(s.group, mm)));
  w.append(activityCard(s, null));
  w.append(el('div',{class:'card'}, el('h2',null,'Входная диагностика'), diagPanel(s)));
  // комментарии
  const c = el('div',{class:'card'}); c.append(el('h2',null,'Комментарии'));
  if (can('comments_write')) {
    const ty = el('select',{class:'in'}); CT_PICK().forEach(([k, [l]]) => ty.append(el('option',{value:k}, l)));
    const vs = el('select',{class:'in'}); vs.append(el('option',{value:'parent'},'видит родитель'), el('option',{value:'internal'},'🔒 только для центра'));
    const ta = el('textarea',{class:'in', rows:3, placeholder:'Комментарий об ученике'});
    c.append(ta, el('div',{class:'hdr'}, ty, vs, el('button',{class:'btn', style:'margin-left:auto', onclick: async () => { if (await api('comment_add', {sid: s.id, type: ty.value, vis: vs.value, text: ta.value})) await reload('Комментарий сохранён'); }}, 'Сохранить')));
  }
  if (!s.comments.length) c.append(el('p',{class:'muted'},'Комментариев пока нет.'));
  s.comments.slice(0, 10).forEach(x => c.append(commentEl(x, false)));
  w.append(c);
  return w;
}
function aiBlock(s, k, src, months, nav) {
  const c = el('div',{class:'card aibox'}); const key = s.id + '|' + k; const st = ai[key] = ai[key] || {};
  const mine = mySubj().includes(k);
  c.append(el('h2',null,'🤖 Разбор ИИ'));
  if (!can('ai_hints')) { c.append(el('p',{class:'muted small'},'Разбор ИИ доступен куратору и администратору. Право выдаёт главный администратор во вкладке «Роли и права».')); return c; }
  if (!mine) { c.append(el('p',{class:'muted small'},'Разбор ИИ доступен только по вашим предметам.')); return c; }
  c.append(el('p',{class:'muted small'},'В ИИ уходят только цифры и названия тем — без имени ребёнка. Родителю ничего не отправляется автоматически: вы проверяете текст и сами нажимаете «Отправить».'));
  const run = async refresh => {
    st.loading = true; render();
    const payload = { sid: s.id, subj: k, refresh, test: src.title, months,
      topics: src.topics.map(t => ({ t: t.t, p: t.p, ok: t.ok, all: t.all, wrong: t.wrong, g: nav.gt(src, t.t) })),
      lib: Object.fromEntries(src.topics.filter(t => t.lib).map(t => [t.t, [t.lib.why || '', t.lib.fix || '', t.lib.fast || '']])) };
    const r = await runJob('ai_review', payload); st.loading = false;
    if (r) { st.r = r; st.msg = { ru: r.review.parent_message_ru, kz: r.review.parent_message_kz }; st.lang = st.lang || 'ru'; }
    render();
  };
  if (st.loading) { c.append(el('p',null,'ИИ думает… обычно 5–15 секунд.')); return c; }
  if (!st.r) { c.append(el('button',{class:'btn', onclick: () => run(false)}, '🤖 Сделать разбор')); return c; }
  const rv = st.r.review;
  c.append(el('p',null, rv.summary));
  if (rv.teacher_note) c.append(el('div',{class:'demo'}, el('b',null,'Учителю: '), rv.teacher_note));
  rv.priorities.forEach((p, n) => c.append(el('div',{class:'prio'}, el('div',null, el('b',null, `${n+1}. ${p.topic}`)), el('p',{class:'small'}, p.why), el('p',{class:'small'}, el('b',null,'План на 2 недели: '), p.plan_2weeks), el('p',{class:'small'}, el('b',null,'Дома 10 минут: '), p.home_10min))));
  const seg = el('div',{class:'seg'}); [['ru','Русский'],['kz','Қазақша']].forEach(([l, n]) => seg.append(el('button',{class: st.lang === l ? 'on' : '', onclick: () => { st.lang = l; render(); }}, n)));
  const ta = el('textarea',{class:'in', rows:6}); ta.value = st.msg[st.lang]; ta.addEventListener('input', () => st.msg[st.lang] = ta.value);
  c.append(el('h3',null,'Сообщение родителю'), seg, ta,
    el('div',{class:'hdr'}, el('button',{class:'btn sec sm', onclick: () => run(true)}, '↻ Обновить разбор'), el('span',{class:'muted small'}, st.r.cached ? 'сохранённый разбор' : 'новый разбор'),
      can('comments_write') ? el('button',{class:'btn', style:'margin-left:auto', onclick: async () => { if (!confirmSend()) return; if (await api('comment_add', {sid: s.id, type: 'work', vis: 'parent', text: ta.value})) { await reload('Отправлено родителю — появится в его кабинете'); } }}, 'Отправить родителю') : null));
  return c;
}
function confirmSend() { return window.confirm('Отправить этот текст в кабинет родителя?'); }


// ================= ОБЯЗАТЕЛЬНОЕ ОБУЧЕНИЕ (демо-песочница) =================
// Всё происходит на вымышленных данных в браузере: сервер не трогается, кроме отметки «обучение пройдено».
let DEMO = null;
const DEMO_PERMS = ['reports_view','month_publish','scores_edit','scores_edit_published','all_subjects','comments_write','lessons_write','qtests_write','parents_manage','students_manage','staff_manage','settings_manage','students_view','ai_hints'];
const DEMO_Q = ['Пайыз, концентрация','Жай бөлшек','Теңдеу','Пайыз, концентрация','Бұрыш','Ондық бөлшек','Теңдеу','Бірлескен жұмыс','Жай бөлшек','Тізбек'];
const DEMO_QTEXT = ['Куртка 20 000 ₸, жеңілдік 15%. Қанша төлейміз?','3/4 + 1/6 = ?','2x + 7 = 19. x = ?','Ерітіндіде 200 г, оның 30%-ы тұз. Тұз неше грамм?','Сыбайлас бұрыштың бірі 65°. Екіншісі?','2,5 · 0,4 = ?','5(x − 2) = 3x + 4','Бір құбыр бассейнді 6 сағ, екіншісі 12 сағ толтырады. Бірге?','5/8 бөлігі 40. Барлығы?','2, 5, 8, 11, … келесі сан?'];
function demoPhoto() {
  const rows = DEMO_QTEXT.map((t, i) => `<text x="40" y="${130 + i * 46}" font-size="17" font-family="Arial">${i + 1}. ${t}</text><text x="40" y="${150 + i * 46}" font-size="13" fill="#666" font-family="Arial">A) ____   B) ____   C) ____   D) ____</text>`).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="620" height="620"><rect width="620" height="620" fill="#fff"/><text x="40" y="50" font-size="22" font-weight="bold" font-family="Arial">Айлық тест · Математика · Желтоқсан</text><text x="40" y="80" font-size="14" fill="#666" font-family="Arial">Аты-жөні: ______________   (пример чистого теста)</text>${rows}</svg>`;
  return { src: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg), mime: 'image/svg+xml', data: '' };
}
function demoState(realMe) {
  const m0 = [null, null, null, null, null, null];
  const kids = [
    { id: 9001, name: 'Әли Демо', group: 'Демо-группа', weak: [], months: { '2026-11': [260, 180, 140, 150, 160, 150], '2026-12': [...m0] } },
    { id: 9002, name: 'Дана Демо', group: 'Демо-группа', weak: [], months: { '2026-11': [170, 120, 110, 90, 140, 120], '2026-12': [...m0] } },
  ];
  return {
    me: { id: 'demo-me', role: 'teacher', name: realMe.name, phone: realMe.phone, temp: false, owner: false, subj: SUBJ.map(x => x[0]), perms: DEMO_PERMS, roleName: 'Обучение · демо-режим' },
    months: [{ month: '2026-11', published: 1 }, { month: '2026-12', published: 0 }],
    students: kids, comments: [], lessons: [], qtests: [], topicScores: [],
    staff: [{ id: 'demo-me', name: realMe.name, role_id: 'r_teacher', role_name: 'Учитель', owner: 0, onboarded: 0, subj: SUBJ.map(x => x[0]), last_login: null, temp: 0, phone: realMe.phone }],
    parents: [], roles: [], permList: [], settings: { geminiSet: true, geminiModel: 'gemini-3.5-flash' },
  };
}
function startDemo() {
  DEMO = { S: demoState(S.me), step: 0, min: false, real: S.me, nextId: 9100 };
  aState = { tab: 'students' }; cState = { view: 'list', sid: null, subj: null, open: null, q: '', grp: '' }; qState = { id: null, upload: null };
  S = DEMO.S; render(); scrollTo({ top: 0 });
}
const demoNew = () => DEMO && DEMO.S.students.find(s => s._new);
function demoApi(action, a) {
  const D = DEMO.S, sid = x => D.students.find(s => s.id === +x);
  switch (action) {
    case 'student_save': {
      const name = String(a.name || '').trim(); if (name.length < 2) { toast('Впишите имя ученика'); return null; }
      if (a.id) { const s = sid(a.id); if (s) s.name = name; return { ok: true }; }
      if (demoNew()) { toast('В обучении достаточно одного своего ученика'); return null; }
      D.students.push({ id: DEMO.nextId++, name, group: 'Демо-группа', weak: [], months: { '2026-11': [null, null, null, null, null, null], '2026-12': [null, null, null, null, null, null] }, _new: true });
      if (a.group && a.group.trim() !== 'Демо-группа') toast('В обучении все ученики в «Демо-группе»');
      return { ok: true };
    }
    case 'student_archive': toast('В обучении удалять не нужно'); return null;
    case 'score_set': { const s = sid(a.sid); const i = SUBJ.findIndex(x => x[0] === a.subj); (s.months[a.month] = s.months[a.month] || [null, null, null, null, null, null])[i] = a.val; return { ok: true }; }
    case 'month_pub': { const m = D.months.find(x => x.month === a.month); if (m) m.published = a.pub ? 1 : 0; else D.months.push({ month: a.month, published: a.pub ? 1 : 0 }); return { ok: true }; }
    case 'ocr': return new Promise(r => setTimeout(() => r({ ok: true, topics: [...DEMO_Q] }), 1200));
    case 'qtest_create': { const id = DEMO.nextId++; const n = a.topics.length, mk = bad => Array.from({ length: n }, (_, i) => bad.includes(i + 1) ? '0' : '1').join('');
      D.qtests.push({ id, subj: a.subj, title: a.title, month: a.month, grp: a.group, topics: a.topics, fix: {}, published: false, marks: { 9001: mk([4, 8]), 9002: mk([1, 2, 4, 8, 9]) } }); return { ok: true, id }; }
    case 'qmark_set': { const q = D.qtests.find(x => x.id === a.qid); q.marks[a.sid] = a.marks; return { ok: true }; }
    case 'qtest_pub': { const q = D.qtests.find(x => x.id === a.qid); q.published = !!a.pub; return { ok: true }; }
    case 'lesson_add': { D.lessons.unshift({ id: DEMO.nextId++, date: a.date, subj: a.subj, grp: a.group, topic: a.topic, hw: a.hw || '', vis: true, author_id: 'demo-me', sids: (a.sids || []).map(Number) }); return { ok: true }; }
    case 'lesson_del': D.lessons = D.lessons.filter(l => l.id !== a.id); return { ok: true };
    case 'comment_add': { if (String(a.text || '').trim().length < 3) { toast('Напишите комментарий'); return null; } D.comments.unshift({ id: DEMO.nextId++, student_id: +a.sid, author_id: 'demo-me', author: D.me.name, type: a.type, text: a.text, vis: a.vis, date: new Date().toISOString().slice(0, 10), read: 0 }); return { ok: true }; }
    case 'ai_review': {
      const ts = (a.topics || []).filter(t => t.p != null).sort((x, y) => x.p - y.p); const weak = ts.filter(t => t.p < 50).slice(0, 3), strong = ts.filter(t => t.p >= 80)[0];
      return new Promise(r => setTimeout(() => r({ ok: true, cached: false, review: {
        summary: `Демо-разбор. Слабее всего: ${weak.map(t => t.t).join(', ') || 'нет'}. ${strong ? 'Хорошо получилось: ' + strong.t + '.' : ''}`,
        priorities: weak.map(t => ({ topic: t.t, why: 'В тесте ошибки по этой теме — она нужна для задач НИШ.', plan_2weeks: 'Разобрать правило, дать 10 заданий по теме, через неделю мини-проверка из 3 задач.', home_10min: 'Решить 2 задачи по теме и объяснить взрослому, как решал.' })),
        teacher_note: 'Это пример: в реальной работе текст пишет ИИ по настоящим результатам ученика.',
        parent_message_ru: `Ваш ребёнок ${strong ? 'хорошо справился с темой «' + strong.t + '»' : 'старается на уроках'}. Сейчас работаем над темой «${(weak[0] || ts[0] || {t: '—'}).t}». Дома помогут 10 минут в день: 2 задачи по теме.`,
        parent_message_kz: `Балаңыз ${strong ? '«' + strong.t + '» тақырыбын жақсы меңгерді' : 'сабақта тырысып жүр'}. Қазір «${(weak[0] || ts[0] || {t: '—'}).t}» тақырыбын пысықтап жатырмыз. Үйде күніне 10 минут, 2 есеп жеткілікті.` } }), 900));
    }
    case 'comment_read': return { ok: true };
    default: toast('В обучении это действие не нужно'); return null;
  }
}
const DEMO_STEPS = [
  { t: 'Добро пожаловать!', d: 'Это короткое обучение на ДЕМО-данных — ничего реального вы не испортите. Пройдите все шаги по порядку: кнопка «Дальше» откроется, когда шаг будет выполнен. В конце вы сможете работать с настоящими учениками. Займёт 7–10 минут.', ok: () => true },
  { t: 'Добавьте ученика', d: 'Откройте «🗂 Ученики и группы». Группа «Демо-группа» уже выбрана. В поле «Кого добавить?» впишите любое имя (например, своё). Если ребёнок уже есть в кабинете — он появится в списке, жмёте «＋ Сюда». Нового нет — жмёте «＋ Создать нового», потом «Нет диагностики». В реальной работе учеников добавляет администратор.', hl: ['🗂 Ученики и группы', '＋ Создать нового', 'Нет диагностики'], ok: () => !!demoNew() },
  { t: 'Внесите месячный балл', d: () => `Вкладка «📝 Журнал и тесты» → «📝 Тесты» → «🧮 Баллы за месяц» → месяц «Декабрь». В строке «${demoNew().name}» впишите балл по АНГЛИЙСКОМУ (например, 150 из 200). Сохраняется само.`, hl: ['📝 Журнал и тесты', '🧮 Баллы за месяц', 'Декабрь'], ok: () => demoNew().months['2026-12'][3] != null },
  { t: 'Создайте тест по фото', d: '«📝 Тесты» → «📷 Тест по вопросам» → «＋ Месячный тест» (недельный делается так же — кнопка «＋ Недельный тест»). Предмет — Математика. Нажмите «📎 Взять пример фото» (в работе вы фотографируете распечатку телефоном или загружаете PDF / Word / Excel), затем «2. Распознать вопросы и темы (ИИ)». ИИ сам подберёт тему к каждому вопросу — проверьте и нажмите «4. Сохранить тест».', hl: ['📷 Тест по вопросам', '＋ Месячный тест', '📎 Взять пример фото', '2. Распознать вопросы и темы (ИИ)', '4. Сохранить тест'], ok: () => DEMO.S.qtests.length > 0 },
  { t: 'Отметьте ошибки ученика', d: () => `Допустим, ${demoNew().name} ошибся в вопросах 1 и 4. Вопрос 1 — про скидку 15%, поэтому ИИ записал тему «${DEMO.S.qtests[0].topics[0]}». В строке ученика в поле «Ошибки» впишите «1, 4» и нажмите Enter или кликните мимо. Остальные вопросы станут верными. Так по каждой теме считается %.`, hl: [], ok: () => { const q = DEMO.S.qtests[0], m = q && q.marks[demoNew().id]; return !!m && m.includes('0'); } },
  { t: 'Перенесите баллы в месячный тест', d: 'Ниже таблицы нажмите «⇢ Перенести баллы в месячный тест». Балл по математике посчитается сам из верных ответов — вносить его второй раз не нужно.', hl: ['⇢ Перенести баллы в месячный тест'], ok: () => demoNew().months['2026-12'][0] != null },
  { t: 'Покажите результаты родителям', d: 'В блоке «Где группа отстаёт» видно темы, по которым нужен общий урок. Нажмите «Показать родителям» — родитель увидит разбор по темам в своём кабинете.', hl: ['Показать родителям'], ok: () => DEMO.S.qtests.some(q => q.published) },
  { t: 'Отметьте пройденную тему', d: '«⋯ Ещё» → «📚 Пройденные темы». Предмет — Математика, тема — например «Пайыз, концентрация». Галочка — ребёнок был на уроке; снимите галочку у отсутствующего. Сохраните.', hl: ['📚 Пройденные темы'], ok: () => DEMO.S.lessons.length > 0 },
  { t: 'Откройте карточку ученика', d: () => `Вкладка «🧑‍🎓 Карточки учеников» → «${demoNew().name}» → «📚 Предметы и темы» → «Математика» → нажмите на тему, чтобы раскрыть подсказку. Здесь видно зону ученика, темы и средний % группы.`, hl: ['🧑‍🎓 Карточки учеников', '📚 Предметы и темы →'], ok: () => cState.view === 'subj' && cState.subj === 'math' && !!cState.open },
  { t: 'Разбор ИИ и сообщение родителю', d: 'Ниже на этой же странице: «🤖 Сделать разбор». Прочитайте, поправьте текст для родителя и нажмите «Отправить родителю». Родителю ничего не уходит без вашего нажатия.', hl: ['🤖 Сделать разбор', 'Отправить родителю'], ok: () => DEMO.S.comments.some(c => c.student_id === demoNew().id && c.vis === 'parent') },
  { t: 'Готово! 🎉', d: 'Вы прошли весь путь: ученик → месячный балл → тест по фото → ошибки по вопросам → темы → карточка → разбор ИИ → сообщение родителю. Нажмите «Начать работу» — откроются ваши настоящие группы.', ok: () => true, last: true },
];
function demoPanel() {
  const st = DEMO_STEPS[DEMO.step], done = st.ok(), n = DEMO_STEPS.length;
  const p = el('div', { class: 'demopanel' + (DEMO.min ? ' min' : '') });
  const head = el('div', { class: 'dp-h' }, el('b', null, `Обучение · шаг ${DEMO.step + 1} из ${n}`), el('button', { class: 'dp-t', onclick: () => { DEMO.min = !DEMO.min; render(); } }, DEMO.min ? 'показать ▲' : 'свернуть ▼'));
  p.append(head, el('div', { class: 'bar', style: 'margin:6px 0 8px' }, el('i', { style: `width:${Math.round(DEMO.step / (n - 1) * 100)}%;background:var(--lime)` })));
  if (DEMO.min) return p;
  p.append(el('div', { class: 'dp-title' }, st.t), el('div', { class: 'dp-d' }, typeof st.d === 'function' ? st.d() : st.d));
  // пропустить обучение: двойное нажатие (без confirm — во встроенных браузерах WhatsApp он не работает)
  const sk = el('button', { class: 'dp-t', style: 'margin-top:8px', onclick: async () => {
    if (!sk.dataset.sure) { sk.dataset.sure = '1'; sk.textContent = 'Точно пропустить? Нажмите ещё раз / Тағы басыңыз'; setTimeout(() => { if (sk.isConnected) { delete sk.dataset.sure; sk.textContent = 'Пропустить обучение / Оқуды өткізу'; } }, 4000); return; }
    const r = await realApi('onboard_done', {}); if (!r) return;
    DEMO = null; aState = { tab: 'today' }; tState.tab = 'today'; cState = { view: 'list', sid: null, subj: null, open: null, q: '', grp: '' }; qState = { id: null, upload: null };
    toast('Обучение пропущено. Вернуться к нему можно кнопкой 🎓 вверху'); await load(); scrollTo({ top: 0 });
  } }, 'Пропустить обучение / Оқуды өткізу');
  if (!st.last) p.append(sk);
  p.append(el('div', { class: 'hdr', style: 'margin-top:10px' },
    DEMO.step > 0 && !st.last ? el('span', { class: 'pill ' + (done ? 'p-ok' : 'p-warn') }, done ? '✓ шаг выполнен' : 'выполните шаг') : null,
    el('button', { class: 'btn', style: 'margin-left:auto', disabled: done ? null : '', onclick: async () => {
      if (!st.ok()) return;
      if (st.last) {
        const r = await realApi('onboard_done', {}); if (!r) return;
        DEMO = null; aState = { tab: 'today' }; tState.tab = 'today'; cState = { view: 'list', sid: null, subj: null, open: null, q: '', grp: '' }; qState = { id: null, upload: null };
        toast('Обучение пройдено. Удачной работы!'); await load(); scrollTo({ top: 0 }); return;
      }
      DEMO.step++; DEMO.min = false; render();
      fetch(BASE + '/api', {method:'POST', credentials:'same-origin', headers:{'content-type':'application/json','x-zk':'1'}, body: JSON.stringify({action:'onboard_step', step: DEMO.step})}).catch(() => {});
    } }, st.last ? 'Начать работу' : DEMO.step === 0 ? 'Начать' : 'Дальше →')));
  return p;
}
function demoRefresh() { const o = document.querySelector('.demopanel'); if (DEMO && o) { o.replaceWith(demoPanel()); demoHighlight(); } }
function demoHighlight() {
  document.querySelectorAll('.hlx').forEach(e => e.classList.remove('hlx'));
  if (!DEMO) return; const st = DEMO_STEPS[DEMO.step]; if (!st.hl || st.ok()) return;
  const bs = [...document.querySelectorAll('button')];
  for (const label of st.hl) { let b = bs.find(x => x.textContent.trim().startsWith(label) && !x.closest('.demopanel')); if (!b && SUB_TOP_LABEL[label]) { const cand = bs.filter(x => x.textContent.trim() === SUB_TOP_LABEL[label] && !x.closest('.demopanel')); b = cand.find(x => !x.classList.contains('on')) || cand[0]; } if (b && !b.classList.contains('on')) { b.classList.add('hlx'); break; } }
}


// ================= ОТТОК =================
function churnTab() {
  const W = el('div'); const L = S.churn || [];
  const byM = {}; L.forEach(x => { const m = (x.left_at || '').slice(0, 7); (byM[m] = byM[m] || []).push(x); });
  const ms = Object.keys(byM).sort().reverse();
  const active = (S.students || []).length;
  W.append(el('div',{class:'card'}, el('h2',null,'Отток учеников'),
    el('p',{class:'muted small'},'Кто и почему ушёл, из какой зоны и был ли звонок родителю перед уходом. Цель — чтобы дети из красной и жёлтой зоны не уходили без разговора с родителем: часто их можно удержать планом по слабым темам.'),
    L.length ? null : el('p',{class:'muted'},'Пока никто не исключён. Данные появятся, когда ученика исключат с причиной во вкладке «Ученики и группы».')));
  if (!L.length) return W;
  const t = el('table'); t.append(el('tr',null, el('th',null,'Месяц'), el('th',{class:'n'},'Ушло'), el('th',{class:'n'},'% от учащихся'), el('th',{class:'n'},'Из красной / жёлтой'), el('th',{class:'n'},'Звонили / нет'), el('th',null,'Главные причины')));
  ms.forEach(m => { const xs = byM[m]; const risky = xs.filter(x => x.left_zone === 'red' || x.left_zone === 'yellow'); const called = risky.filter(x => x.left_called === 'yes').length;
    const rs = {}; xs.forEach(x => { const k = (x.left_reason || '—').split(':')[0]; rs[k] = (rs[k] || 0) + 1; });
    t.append(el('tr',null, el('td',null, MON(m)), el('td',{class:'n'}, el('b',null, xs.length)), el('td',{class:'n'}, Math.round(xs.length / Math.max(1, active + xs.length) * 100) + '%'),
      el('td',{class:'n'}, `${xs.filter(x => x.left_zone === 'red').length} / ${xs.filter(x => x.left_zone === 'yellow').length}`),
      el('td',{class:'n'}, risky.length ? el('span',{class:'pill ' + (called === risky.length ? 'p-ok' : 'p-bad')}, `${called} / ${risky.length - called}`) : '—'),
      el('td',{class:'small'}, Object.entries(rs).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} — ${n}`).join('; ')))); });
  W.append(el('div',{class:'card'}, el('div',{class:'tw'}, t)));
  const t2 = el('table'); t2.append(el('tr',null, el('th',null,'Ученик'), el('th',null,'Группа'), el('th',null,'Когда'), el('th',null,'Зона'), el('th',null,'Звонок'), el('th',null,'Причина')));
  const ZL = {red: ['красная','p-bad'], yellow: ['жёлтая','p-warn'], green: ['зелёная','p-ok'], none: ['нет данных','p-g']};
  L.forEach(x => { const z = ZL[x.left_zone] || ['—','p-g'];
    t2.append(el('tr',null, el('td',null, x.name), el('td',null, x.group), el('td',{class:'small'}, fmtD(x.left_at.slice(0,10))), el('td',null, el('span',{class:'pill ' + z[1]}, z[0])),
      el('td',null, x.left_called === 'yes' ? '✓ был' : x.left_called === 'no' ? el('span',{class:'pill p-bad'},'не было') : '—'), el('td',{class:'small'}, x.left_reason || '—'))); });
  W.append(el('div',{class:'card'}, el('h2',null,'Все выбывшие'), el('div',{class:'tw'}, t2)));
  return W;
}

// ================= ЖУРНАЛ: 10-балльная шкала, активность, программа, ДЗ =================
// Шкала для всех учителей: 1–4 низкий, 5–7 средний, 8–10 высокий
const LVL = v => v == null ? null : v <= 4 ? ['низкий', 'p-bad', 'var(--bad)'] : v <= 7 ? ['средний', 'p-warn', 'var(--warn)'] : ['высокий', 'p-ok', 'var(--ok)'];
const avg1 = xs => xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length * 10) / 10 : null;
function activityOf(s, subj) {
  const ls = (s.lessons || []).filter(l => (!subj || l.subj === subj) && (l.st === undefined || l.st != null));
  const present = ls.filter(l => l.was).length, hwLs = ls.filter(l => l.hw || (l.files && l.files.length));
  const hw = ls.map(l => l.hwMark).filter(x => x != null), act = ls.map(l => l.actMark).filter(x => x != null);
  return { n: ls.length, present, missed: ls.length - present, att: ls.length ? Math.round(present / ls.length * 100) : null,
    hwAvg: avg1(hw), actAvg: avg1(act), hwGiven: hwLs.length, hwSent: hwLs.filter(l => l.hwMark != null).length };
}
function lvlBox(label, v, sub) {
  const L = LVL(v);
  return el('div',{class:'card kpi'}, el('div',{class:'l'}, label), el('div',{class:'v', style: L ? `color:${L[2]}` : ''}, v ?? '—', v != null ? el('span',{class:'muted', style:'font-size:14px'},' / 10') : null),
    el('div',{class:'s'}, L ? el('span',{class:'pill ' + L[1]}, L[0] + ' уровень') : null, sub ? el('span',{class:'muted small', style:'margin-left:6px'}, sub) : null));
}
// журнал для родителя: последние уроки по всем предметам — был / не был, баллы ДЗ и активности, заметка учителя, домашка
let pJAll = false;
function pJournal(s) {
  const ls = (s.lessons || []).slice().sort((a, b) => b.date.localeCompare(a.date) || String(b.time || '').localeCompare(String(a.time || '')));
  const c = el('div',{class:'card pj'});
  c.append(el('h2',{style:'margin:0'}, '📒 Сабақтар / Уроки'), el('p',{class:'muted small', style:'margin:4px 0 8px'}, 'Үй тапсырмасы мен сабақтағы белсенділік — 10 балдық жүйе / Домашка и работа на уроке — по 10-балльной шкале'));
  if (!ls.length) { c.append(el('p',{class:'muted'}, 'Мұғалім сабақты белгілегенде осында шығады / Появится, когда учитель отметит урок.')); return c; }
  const sc = (v, label) => v == null ? null : el('span',{class:'pjs ' + (LVL(v) || ['', 'p-g'])[1]}, el('small',null, label), el('b',null, v), el('small',null, '/10'));
  (pJAll ? ls : ls.slice(0, 8)).forEach(l => {
    const note = (s.comments || []).find(x => x.type === 'note' && x.lesson_id === l.id);
    const row = el('div',{class:'pjr'});
    row.append(el('div',{class:'pjh'}, el('span',{class:'pjd'}, fmtD(l.date) + (l.time ? ' · ' + String(l.time).split('–')[0] : '')), el('b',null, SNAME[l.subj] || l.subj),
      l.st === 'p' ? el('span',{class:'pill p-ok'}, 'келді / был') : l.st === 'a' ? el('span',{class:'pill p-bad'}, 'келмеді / не был') : null));
    if (l.topic) row.append(el('div',{class:'small'}, el('span',{class:'muted'}, 'Тақырып / Тема: '), l.topic));
    const sx = [sc(l.hwMark, 'ҮТ / ДЗ'), sc(l.actMark, 'Белсенділік / Работа на уроке')].filter(Boolean);
    if (sx.length) row.append(el('div',{class:'pjsc'}, ...sx));
    if (note) row.append(el('div',{class:'pjn'}, '💬 ', note.text, el('span',{class:'muted small'}, ' — ' + (note.author || ''))));
    if (l.hw || (l.files || []).length) { const h = el('div',{class:'hwbox'}); if (l.hw) h.append(el('div',null, el('b',null, 'Үйге / Дома: '), l.hw)); if ((l.files || []).length) h.append(el('div',{class:'flist'}, ...l.files.map(fileLink))); row.append(h); }
    c.append(row);
  });
  if (ls.length > 8) c.append(el('button',{class:'btn sec sm', style:'margin-top:8px', onclick: () => { pJAll = !pJAll; render(); }}, pJAll ? 'Жасыру / Свернуть' : `Барлығы / Все уроки (${ls.length})`));
  return c;
}
function activityCard(s, subj) {
  const a = activityOf(s, subj); const w = el('div');
  w.append(el('h2',{style:'margin:20px 0 4px'}, subj ? 'Пән бойынша / Активность по предмету' : 'Сабақтағы белсенділік / Активность на уроках'),
    el('p',{class:'muted small', style:'margin:0 0 8px'}, a.n ? 'Оценки учителей по 10-балльной шкале: 1–4 низкий, 5–7 средний, 8–10 высокий уровень.' : 'Появится, когда учителя начнут отмечать уроки.'));
  if (!a.n) return w;
  const g = el('div',{class:'grid g4 k3s'});
  g.append(el('div',{class:'card kpi'}, el('div',{class:'l'},'Қатысу / Посещаемость'), el('div',{class:'v', style:`color:${a.att >= 90 ? 'var(--ok)' : a.att >= 75 ? 'var(--warn)' : 'var(--bad)'}`}, a.att + '%'), el('div',{class:'s'}, `был(а) ${a.present} из ${a.n}` + (a.missed ? ` · пропусков ${a.missed}` : ''))),
    lvlBox('Үй тапсырмасы / Домашка', a.hwAvg, a.hwGiven ? `проверено ${a.hwSent} из ${a.hwGiven}` : ''), lvlBox('Белсенділік / Работа на уроке', a.actAvg, ''));
  w.append(g); return w;
}
function topicBest(my) { const m = {}; my.forEach(x => { if (!m[x.plan_id] || x.pct > m[x.plan_id].pct) m[x.plan_id] = x; }); return m; }
function planCard(pl, my) {
  my = my || []; const best = topicBest(my), c = el('div',{class:'card'});
  const extra = Object.values(best).filter(x => !pl.some(p => p.id === x.plan_id)).map(x => ({ id: x.plan_id, title: x.title, done_at: null, other: true }));
  const all = [...pl, ...extra], learned = Object.values(best), full = learned.filter(x => x.pct >= 100).length;
  const done = pl.filter(p => p.done_at).length;
  c.append(el('h2',null,'Программа и изученные темы'));
  if (pl.length) c.append(el('div',{class:'hdr'}, el('span',{class:'small'}, 'Группа прошла:'), el('b',null, `${done} из ${pl.length}`), el('div',{class:'bar', style:'flex:1'}, el('i',{style:`width:${Math.round(done / pl.length * 100)}%;background:var(--lime)`}))));
  if (learned.length) c.append(el('div',{class:'small', style:'margin-top:4px'}, 'С ребёнком изучено тем: ', el('b',null, learned.length), full < learned.length ? ` (полностью — ${full}, частично — ${learned.length - full})` : ' — все полностью'));
  const lst = el('div',{class:'plist'});
  all.forEach(p => { const b = best[p.id]; const pc = b ? b.pct : null;
    lst.append(el('div',{class:'pi' + (pc >= 100 || (!b && p.done_at) ? ' done' : '')}, el('span',{class:'ck'}, pc >= 100 || (!b && p.done_at) ? '✓' : ''), el('span',{class:'pt'}, p.title, p.other ? el('span',{class:'muted small'},' · доп. тема') : null),
      pc != null ? el('span',{class:'tpct'}, el('span',{class:'bar', style:'width:70px'}, el('i',{style:`width:${pc}%;background:${pc >= 100 ? 'var(--ok)' : pc >= 50 ? 'var(--warn)' : 'var(--bad)'}`})), el('b',{class:'small'}, pc + '%')) : p.done_at ? el('span',{class:'muted small'}, fmtD(p.done_at.slice(0,10))) : null)); });
  c.append(lst);
  if (learned.length) c.append(el('p',{class:'muted small'},'Процент — насколько тема пройдена с ребёнком индивидуально (например, 50% — разобрали половину типов заданий).'));
  return c;
}
async function fileData(f) {
  if (/^image\//.test(f.type) && !/heic|heif/.test(f.type)) { const r = await shrink(f); return { name: f.name.replace(/\.\w+$/, '') + '.jpg', mime: r.mime, data: r.data }; }
  if (f.size > 5 * 1024 * 1024) throw new Error('Файл больше 5 МБ');
  const data = await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.onerror = rej; fr.readAsDataURL(f); });
  return { name: f.name, mime: f.type || 'application/octet-stream', data };
}
const fileUrl = (id, dl) => `${BASE}/api?file=${id}${dl ? '&dl=1' : ''}`;
const fileLink = f => el('a',{class:'flink', href: fileUrl(f.id), target:'_blank', rel:'noopener'}, (/^image\//.test(f.mime) ? '🖼 ' : '📄 ') + f.name);
function lessonsCard(s, ls, staff) {
  const c = el('div',{class:'card'}); c.append(el('h2',null,'Уроки и домашние задания'));
  const miss = ls.filter(l => l.st === undefined ? !l.was : l.st === 'a');
  if (miss.length) c.append(el('div',{class:'demo'}, `Пропущено уроков: ${miss.length}. Пропущенная тема чаще всего и становится пробелом — задания и материалы урока можно скачать ниже.`));
  ls.slice(0, 40).forEach(l => {
    const row = el('div',{class:'lrow'});
    row.append(el('div',{class:'hdr'}, el('span',{class:'muted small', style:'width:78px'}, fmtD(l.date)), el('b',{style:'flex:1'}, l.topic || el('span',{class:'muted'}, 'тема не указана')),
      l.was ? el('span',{class:'pill p-ok'},'был(а)') : l.st === null ? null : el('span',{class:'pill p-bad'},'пропустил(а)'),
      l.actMark != null ? el('span',{class:'pill ' + LVL(l.actMark)[1], title:'Работа на уроке'}, `урок ${l.actMark}`) : null,
      l.hwMark != null ? el('span',{class:'pill ' + LVL(l.hwMark)[1], title:'Домашнее задание'}, `ДЗ ${l.hwMark}`) : null));
    if (l.hw || (l.files || []).length) {
      const h = el('div',{class:'hwbox'});
      if (l.hw) h.append(el('div',null, el('b',null,'Дома: '), l.hw));
      if ((l.files || []).length) h.append(el('div',{class:'flist'}, ...l.files.map(fileLink)));
      row.append(h);
    }
    c.append(row);
  });
  return c;
}
// ---------- учитель: программа тем группы
let planState = { add: false, items: null, busy: false };
function planEditor(subj, group) {
  const pl = (S.plan || []).filter(p => p.subj === subj && p.grp === group);
  const c = el('div',{class:'card'}); const done = pl.filter(p => p.done_at).length;
  c.append(el('div',{class:'hdr'}, el('h2',{style:'margin:0'}, `Программа: ${SNAME[subj]} · ${group}`), pl.length ? el('span',{class:'pill p-g'}, `пройдено ${done} из ${pl.length}`) : null,
    el('button',{class:'btn sec sm', style:'margin-left:auto', onclick: () => { planState = { add: !planState.add, items: null, busy: false }; render(); }}, planState.add ? 'Закрыть' : '＋ Добавить темы')));
  c.append(el('p',{class:'muted small', style:'margin:6px 0'},'Галочка — тема пройдена. Родитель видит программу и прогресс. Когда сохраняете урок с темой из программы, галочка ставится сама.'));
  if (planState.add) {
    const box = el('div',{class:'pbox'});
    if (!planState.items) {
      const ta = el('textarea',{class:'in', rows:5, placeholder:'Вставьте список тем (из КТП, оглавления учебника, WhatsApp) — каждая с новой строки.\nИли загрузите фото страницы программы ниже.'});
      const fi = el('input',{type:'file', accept:'image/*', multiple:''}); const photos = [];
      fi.addEventListener('change', async () => { for (const f of [...fi.files].slice(0, 6)) photos.push(await shrink(f)); toast(`Фото: ${photos.length}`); });
      box.append(ta, el('div',{class:'hdr'}, el('label',{class:'small'}, '📷 Фото программы: ', fi),
        el('button',{class:'btn', style:'margin-left:auto', disabled: planState.busy ? '' : null, onclick: async () => {
          planState.busy = true; render();
          const r = await runJob('plan_parse', {subj, subjName: SNAME[subj], text: ta.value, images: photos.map(p => ({mime: p.mime, data: p.data}))});
          planState.busy = false; if (r) planState.items = r.topics.map(t => ({t, on: true})); render();
        }}, planState.busy ? 'ИИ читает…' : '🤖 Распознать темы')));
    } else {
      box.append(el('p',{class:'small'}, el('b',null, `Найдено тем: ${planState.items.length}.`), ' Проверьте, исправьте текст, снимите лишние галочки — и добавьте в программу.'));
      planState.items.forEach((it, n) => { const cb = el('input',{type:'checkbox', checked: it.on ? '' : null}); cb.addEventListener('change', () => it.on = cb.checked);
        const t = inp({type:'text', value: it.t, style:'flex:1;margin:0;padding:4px 8px'}); t.addEventListener('input', () => it.t = t.value);
        box.append(el('div',{class:'hdr', style:'margin:4px 0'}, el('span',{class:'muted small', style:'width:24px'}, n + 1), cb, t)); });
      box.append(el('div',{class:'hdr', style:'margin-top:8px'}, el('button',{class:'btn sec', onclick: () => { planState.items = null; render(); }}, '← Назад'),
        el('button',{class:'btn', style:'margin-left:auto', onclick: async () => { const tp = planState.items.filter(x => x.on && x.t.trim()).map(x => x.t.trim()); if (await api('plan_add', {subj, group, topics: tp})) { planState = { add: false, items: null, busy: false }; await reload(`Добавлено тем: ${tp.length}`); } }}, '＋ Добавить в программу')));
    }
    c.append(box);
  }
  if (pl.length) {
    const lst = el('div',{class:'plist'});
    pl.forEach(p => { const cb = el('input',{type:'checkbox', checked: p.done_at ? '' : null});
      cb.addEventListener('change', async () => { if (await api('plan_set', {id: p.id, done: cb.checked})) await reload(cb.checked ? 'Тема пройдена' : 'Отметка снята'); });
      lst.append(el('label',{class:'pi' + (p.done_at ? ' done' : '')}, cb, el('span',{class:'pt'}, p.title), p.done_at ? el('span',{class:'muted small'}, fmtD(p.done_at.slice(0,10))) : null,
        el('button',{class:'x', title:'Удалить тему из программы', onclick: async e => { e.preventDefault(); if (confirm(`Удалить тему «${p.title}» из программы?`) && await api('plan_set', {id: p.id, del: true})) await reload('Удалено'); }}, '×'))); });
    c.append(lst);
  } else if (!planState.add) c.append(el('p',{class:'muted'},'Программа пока пустая. Нажмите «＋ Добавить темы» — можно вставить текст или сфотографировать КТП, ИИ разобьёт на темы.'));
  return c;
}
// ---------- учитель: урок — посещение, оценки 1–10, файлы, сданные работы
let lessonOpen = null;
function lessonEditor(l, kids, onClose) {
  const c = el('div',{class:'card', style:'border-color:var(--lime)'});
  c.append(el('div',{class:'hdr'}, el('h2',{style:'margin:0'}, onClose ? '4. Оценки 1–10, файлы ДЗ, темы по ученикам' : `${fmtD(l.date)} · ${SNAME[l.subj]} · ${l.topic || 'тема не указана'}`), onClose ? null : el('button',{class:'btn sec sm', style:'margin-left:auto', onclick: () => { lessonOpen = null; render(); }}, 'Закрыть')));
  if (l.hw) c.append(el('p',null, el('b',null,'ДЗ: '), l.hw));
  // материалы
  const fs = (S.files || []).filter(f => f.lesson_id === l.id && f.kind === 'lesson');
  const fi = el('input',{type:'file', multiple:'', style:'display:none'});
  fi.addEventListener('change', async () => { let ok = 0; toast('Загружаем…'); for (const f of [...fi.files].slice(0, 10)) { try { const d = await fileData(f); if (await api('file_upload', {kind:'lesson', lesson_id: l.id, ...d})) ok++; } catch (e) { toast(String(e.message || e)); } } await reload(`Загружено файлов: ${ok}`); });
  c.append(el('div',{class:'hdr', style:'margin:8px 0'}, el('b',null,'Материалы и ДЗ для скачивания:'), ...fs.map(f => [fileLink(f), el('button',{class:'x', onclick: async () => { if (confirm(`Удалить «${f.name}»?`) && await api('file_del', {id: f.id})) await reload('Удалено'); }}, '×')]),
    fi, el('button',{class:'btn sec sm', onclick: () => fi.click()}, '📎 Загрузить файл')), el('p',{class:'muted small', style:'margin:0 0 8px'},'Фото, PDF, Word, Excel до 5 МБ. Родители только скачивают — если ребёнок потерял задание. Оценку за ДЗ ставите здесь в колонке «ДЗ».'));
  // таблица учеников
  const t = el('table'); t.append(el('tr',null, el('th',null,'Ученик'), onClose ? null : el('th',null,'Был'), el('th',null,'Работа на уроке (1–10)'), el('th',null,'ДЗ (1–10)'), el('th',null,'Темы с учеником')));
  const sc = (sid, field, val) => { const x = inp({type:'number', min:1, max:10, step:1, value: val ?? '', class:'in sc', style:'width:64px;margin:0'}); const paint = () => { const L = LVL(x.value ? +x.value : null); x.style.borderColor = L ? L[2] : ''; }; paint();
    x.addEventListener('change', async () => { const v = x.value === '' ? null : Math.round(+x.value); if (v != null && (v < 1 || v > 10)) { toast('Оценка от 1 до 10'); return; } if (await api('lesson_mark', {lesson_id: l.id, sid, [field]: v})) { const m = (S.marks || []).find(y => y.lesson_id === l.id && y.student_id === sid); if (m) m[field] = v; else (S.marks = S.marks || []).push({lesson_id: l.id, student_id: sid, hw: field === 'hw' ? v : null, act: field === 'act' ? v : null}); paint(); } }); return x; };
  kids.forEach(s => { const m = (S.marks || []).find(y => y.lesson_id === l.id && y.student_id === s.id) || {};
    const pr = el('input',{type:'checkbox', checked: l.sids.includes(s.id) ? '' : null}); pr.addEventListener('change', async () => { if (await api('lesson_mark', {lesson_id: l.id, sid: s.id, present: pr.checked})) { if (pr.checked) l.sids.push(s.id); else l.sids = l.sids.filter(x => x !== s.id); } });
    t.append(el('tr',null, el('td',null, s.name), onClose ? null : el('td',null, pr), el('td',null, sc(s.id, 'act', m.act)), el('td',null, sc(s.id, 'hw', m.hw)), el('td',null, stopicBtn(l, s))));
    if (lessonTopicOpen === s.id) t.append(el('tr',{class:'pausing'}, el('td',{colspan:6}, stopicPanel(l, s)))); });
  if (l.plan_id) c.append(el('div',{class:'hdr', style:'margin:6px 0'}, el('span',{class:'small'}, 'Тема урока из программы — отметить всем присутствующим:'), ...[50, 100].map(v => el('button',{class:'btn sec sm', onclick: async () => { const sids = kids.filter(x => l.sids.includes(x.id)).map(x => x.id); if (!sids.length) return toast('Никто не отмечен присутствующим'); if (await api('stopic_set', {lesson_id: l.id, plan_id: l.plan_id, sids, pct: v})) await reload(`Тема урока: ${v}% для ${sids.length} уч.`); }}, v + '%'))));
  c.append(el('div',{class:'tw'}, t), el('p',{class:'muted small'},'Шкала для всех учителей: 1–4 низкий, 5–7 средний, 8–10 высокий уровень. Сохраняется само.'));
  return c;
}
function groupActivity(kids, subs) {
  const c = el('div',{class:'card'}); c.append(el('h2',null,'Статистика группы'), el('p',{class:'muted small'},'По вашим предметам: посещаемость, домашние задания и работа на уроке (средний балл из 10).'));
  const t = el('table'); t.append(el('tr',null, el('th',null,'Ученик'), el('th',{class:'n'},'Посещ.'), el('th',{class:'n'},'Пропуски'), el('th',{class:'n'},'ДЗ проверено'), el('th',{class:'n'},'ДЗ ср.'), el('th',{class:'n'},'Урок ср.'), el('th',null,'Уровень')));
  const rows = kids.map(s => { const k = staffKid(s); k.lessons = k.lessons.filter(l => subs.includes(l.subj)); return { s, a: activityOf(k, null) }; });
  const all = []; rows.forEach(({s, a}) => { const ov = avg1([a.hwAvg, a.actAvg].filter(x => x != null)); all.push(ov); const L = LVL(ov);
    t.append(el('tr',null, el('td',null, s.name), el('td',{class:'n'}, a.att != null ? a.att + '%' : '—'), el('td',{class:'n'}, a.missed || '—'), el('td',{class:'n'}, a.hwGiven ? `${a.hwSent}/${a.hwGiven}` : '—'),
      el('td',{class:'n'}, a.hwAvg ?? '—'), el('td',{class:'n'}, a.actAvg ?? '—'), el('td',null, L ? el('span',{class:'pill ' + L[1]}, L[0]) : '—'))); });
  const ga = avg1(all.filter(x => x != null)); c.append(el('div',{class:'tw'}, t), ga != null ? el('p',null, 'Средний уровень группы: ', el('b',null, ga), ' / 10 ', el('span',{class:'pill ' + LVL(ga)[1]}, LVL(ga)[0])) : null);
  return c;
}

// ================= ГРУППЫ, ДИАГНОСТИКА, РАСПИСАНИЕ =================
function groupsCard(all) {
  const c = el('div',{class:'card'}); const gs = groups();
  c.append(el('h2',null,`Группы: ${gs.length}`), el('p',{class:'muted small', style:'margin:0 0 8px'},'Название можно изменить — оно поменяется у всех учеников, в оценках, уроках, программе и тестах. Если назвать как существующую группу, они объединятся.'));
  const t = el('div',{class:'glist'});
  gs.forEach(g => { const n = all.filter(s => s.group === g).length, pz = all.filter(s => s.group === g && s.paused).length;
    if (stState.ren === g) {
      const x = inp({type:'text', value: g, style:'flex:1;margin:0;padding:4px 8px'});
      const save = async () => { const to = x.value.trim(); if (!to || to === g) { stState.ren = null; render(); return; }
        let r = await api('group_rename', {from: g, to}); if (r && r.exists) { if (!confirm(`Группа «${to}» уже есть (${r.exists} уч.). Объединить «${g}» с ней?`)) return; r = await api('group_rename', {from: g, to, merge: true}); }
        if (r && r.ok) { stState.ren = null; if (stState.grp === g) stState.grp = to; if (tState.group === g) tState.group = to; await reload(`«${g}» → «${to}»`); } };
      x.addEventListener('keydown', e => { if (e.key === 'Enter') save(); if (e.key === 'Escape') { stState.ren = null; render(); } });
      t.append(el('div',{class:'gi'}, x, el('button',{class:'btn sm', onclick: save}, 'Сохранить'), el('button',{class:'btn sec sm', onclick: () => { stState.ren = null; render(); }}, 'Отмена')));
      setTimeout(() => x.focus(), 0);
    } else t.append(el('div',{class:'gi'}, el('b',{style:'flex:1'}, g), el('span',{class:'muted small'}, `${n} уч.` + (pz ? ` · ${pz} на паузе` : '')), el('button',{class:'btn sec sm', onclick: () => { stState.ren = g; render(); }}, '✎ Переименовать')));
  });
  c.append(t); return c;
}
function diagBtn(s, onclick) { const n = (S.sfiles || []).filter(f => f.student_id === s.id).length; return el('button',{class:'btn sm ' + (n ? 'sec' : ''), title:'Входная диагностика с консультации', onclick}, n ? `📎 Диагностика (${n})` : '📎 Диагностика'); }
function diagPanel(s) {
  const fs = (S.sfiles || []).filter(f => f.student_id === s.id); const box = el('div');
  const fi = el('input',{type:'file', multiple:'', accept:'image/*,.pdf,.doc,.docx,.xls,.xlsx', style:'display:none'});
  fi.addEventListener('change', async () => { let ok = 0; toast('Загружаем…'); for (const f of [...fi.files].slice(0, 10)) { try { const d = await fileData(f); if (await api('sfile_upload', {sid: s.id, ...d, note:'консультация'})) ok++; } catch (e) { toast(String(e.message || e)); } } await reload(`Загружено: ${ok}`); });
  box.append(el('div',{class:'hdr'}, fs.length ? el('span',null, ...fs.map(f => [fileLink(f), el('span',{class:'muted small'}, ' ' + fmtD(f.created.slice(0,10)) + ' '), can('students_manage') ? el('button',{class:'x', title:'Удалить', onclick: async () => { if (confirm(`Удалить «${f.name}»?`) && await api('sfile_del', {id: f.id})) await reload('Удалено'); }}, '×') : null, ' '])) : el('span',{class:'pill p-warn'},'диагностика не загружена'),
    fi, (can('students_manage') || can('comments_write')) ? el('button',{class:'btn sm', style:'margin-left:auto', onclick: () => fi.click()}, '＋ Загрузить диагностику') : null));
  box.append(el('div',{class:'muted small', style:'margin-top:4px'},'Фото или PDF первого теста с консультации. Видят только сотрудники центра.'));
  return box;
}
// --- чтение Excel (.xlsx) и CSV прямо в браузере, без внешних библиотек
async function readSheetFile(file) {
  if (/\.csv$/i.test(file.name) || file.type === 'text/csv') {
    const txt = await file.text(); const first = txt.split('\n')[0]; const sep = (first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ';' : ',';
    const rows = []; let row = [], cur = '', q = false;
    for (let i = 0; i < txt.length; i++) { const ch = txt[i];
      if (q) { if (ch === '"' && txt[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
      else if (ch === '"') q = true; else if (ch === sep) { row.push(cur); cur = ''; } else if (ch === '\n') { row.push(cur.replace(/\r$/, '')); rows.push(row); row = []; cur = ''; } else cur += ch; }
    if (cur || row.length) { row.push(cur); rows.push(row); }
    const w = Math.max(0, ...rows.map(r => r.length)); const rr = rows.slice(0, 300).map(r => Array.from({ length: Math.min(w, 40) }, (_, k) => r[k] || ''));
    return [{ name: file.name.replace(/\.\w+$/, ''), rows: rr, merges: [] }];
  }
  if (!/\.xlsx$/i.test(file.name)) throw new Error('Нужен файл .xlsx или .csv. Старый формат .xls пересохраните в Excel как .xlsx');
  if (typeof DecompressionStream === 'undefined') throw new Error('Браузер устарел — откройте в Chrome или обновите Safari');
  const buf = new Uint8Array(await file.arrayBuffer()), dv = new DataView(buf.buffer); let eo = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 70000); i--) if (dv.getUint32(i, true) === 0x06054b50) { eo = i; break; }
  if (eo < 0) throw new Error('Файл не похож на Excel (.xlsx)');
  const files = {}; let p = dv.getUint32(eo + 16, true); const cnt = dv.getUint16(eo + 10, true), td = new TextDecoder();
  for (let k = 0; k < cnt; k++) { const nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true);
    files[td.decode(buf.subarray(p + 46, p + 46 + nl))] = { m: dv.getUint16(p + 10, true), cs: dv.getUint32(p + 20, true), o: dv.getUint32(p + 42, true) }; p += 46 + nl + xl + cl; }
  const get = async n => { const f = files[n]; if (!f) return null; const s0 = f.o + 30 + dv.getUint16(f.o + 26, true) + dv.getUint16(f.o + 28, true), d = buf.subarray(s0, s0 + f.cs);
    return f.m === 0 ? td.decode(d) : await new Response(new Blob([d]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text(); };
  const X = t => new DOMParser().parseFromString(t, 'application/xml');
  const ss = []; const sx = await get('xl/sharedStrings.xml'); if (sx) [...X(sx).getElementsByTagName('si')].forEach(si => ss.push([...si.getElementsByTagName('t')].map(t => t.textContent).join('')));
  const wbx = await get('xl/workbook.xml'); if (!wbx) throw new Error('Файл не похож на Excel (.xlsx)');
  const wb = X(wbx), rels = X(await get('xl/_rels/workbook.xml.rels') || '<r/>');
  const target = {}; [...rels.getElementsByTagName('Relationship')].forEach(r => target[r.getAttribute('Id')] = r.getAttribute('Target'));
  const col = r => { let n = 0; for (const ch of r.replace(/\d+/g, '')) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
  const ref = r => [parseInt(r.replace(/[A-Z]+/g, '')) - 1, col(r)];
  const fmt = v => { const n = Number(v); if (v === '' || isNaN(n)) return v; if (n > 0 && n < 1 && String(v).includes('.')) { const m = Math.round(n * 1440); return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); } return String(Math.round(n * 100) / 100); };
  const out = [];
  for (const sh of [...wb.getElementsByTagName('sheet')].slice(0, 10)) {
    const rid = sh.getAttribute('r:id') || sh.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
    const tg = (target[rid] || '').replace(/^\/?xl\//, ''); const xml = await get('xl/' + tg); if (!xml) continue;
    const d = X(xml), rows = [];
    [...d.getElementsByTagName('c')].forEach(c => { const [r, k] = ref(c.getAttribute('r') || 'A1'); if (r > 299 || k > 39) return; const t = c.getAttribute('t'); const v = c.getElementsByTagName('v')[0];
      const val = t === 's' ? ss[+(v && v.textContent)] || '' : t === 'inlineStr' ? [...c.getElementsByTagName('t')].map(x => x.textContent).join('') : t === 'b' ? (v && v.textContent === '1' ? 'да' : 'нет') : v ? (t === 'str' || t === 'e' ? v.textContent : fmt(v.textContent)) : '';
      (rows[r] = rows[r] || [])[k] = val; });
    const w = Math.max(0, ...rows.filter(Boolean).map(r => r.length));
    const rr = []; for (let i = 0; i < rows.length; i++) rr.push(Array.from({ length: w }, (_, k) => (rows[i] || [])[k] || ''));
    while (rr.length && rr[rr.length - 1].every(x => !x)) rr.pop();
    const merges = [...d.getElementsByTagName('mergeCell')].map(m => { const [a, b] = (m.getAttribute('ref') || '').split(':'); if (!b) return null; const [r1, c1] = ref(a), [r2, c2] = ref(b); return [r1, c1, Math.min(r2, 299), Math.min(c2, 39)]; }).filter(Boolean);
    if (rr.length) out.push({ name: sh.getAttribute('name') || 'Лист', rows: rr, merges });
  }
  if (!out.length) throw new Error('В файле нет заполненных листов');
  return out;
}
let schState = { sheet: 0, mine: true, preview: null, name: '' };
function schedTable(sh, group, mine) {
  const t = el('table',{class:'sched'}); const covered = new Set(), span = {};
  if (!mine) (sh.merges || []).forEach(([r1, c1, r2, c2]) => { span[r1 + ':' + c1] = [r2 - r1 + 1, c2 - c1 + 1]; for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) if (r !== r1 || c !== c1) covered.add(r + ':' + c); });
  const gq = normQ(group || '');
  sh.rows.forEach((row, r) => {
    const hit = !!gq && row.some(c => normQ(c).includes(gq));
    if (mine && r > 0 && !hit) return;
    const tr = el('tr',{class: hit ? 'mine' : ''});
    row.forEach((v, c) => { if (covered.has(r + ':' + c)) return; const sp = span[r + ':' + c]; tr.append(el(r === 0 ? 'th' : 'td', sp ? {rowspan: sp[0], colspan: sp[1]} : null, v)); });
    t.append(tr);
  });
  return t;
}
function scheduleCard(sch, group) {
  const c = el('div',{class:'card'});
  const sheets = sch.sheets || []; if (schState.sheet >= sheets.length) schState.sheet = 0; const sh = sheets[schState.sheet];
  c.append(el('div',{class:'hdr'}, el('h2',{style:'margin:0'},'🗓 Расписание'), el('span',{class:'muted small'}, `обновлено ${fmtD(String(sch.updated || '').slice(0,10))}`)));
  if (!sh) return c;
  if (sheets.length > 1) { const sg = el('div',{class:'seg', style:'margin-top:8px;flex-wrap:wrap'}); sheets.forEach((x, i) => sg.append(el('button',{class: i === schState.sheet ? 'on' : '', onclick: () => { schState.sheet = i; render(); }}, x.name))); c.append(sg); }
  const hasMine = !!group && sh.rows.slice(1).some(r => r.some(x => normQ(x).includes(normQ(group))));
  if (group && hasMine) { const cb = el('input',{type:'checkbox', checked: schState.mine ? '' : null}); cb.addEventListener('change', () => { schState.mine = cb.checked; render(); });
    c.append(el('label',{class:'small', style:'display:flex;gap:6px;align-items:center;margin:8px 0;cursor:pointer'}, cb, `Только строки группы «${group}»`)); }
  c.append(el('div',{class:'tw', style:'margin-top:8px'}, schedTable(sh, group, hasMine && schState.mine)));
  return c;
}
function rawScheduleTab() {
  const W = el('div'); const ed = can('students_manage') || can('settings_manage');
  if (ed) {
    const c = el('div',{class:'card'}); const fi = el('input',{type:'file', accept:'.xlsx,.csv', style:'display:none'});
    fi.addEventListener('change', async () => { const f = fi.files[0]; if (!f) return; try { schState.preview = await readSheetFile(f); schState.name = f.name; schState.sheet = 0; render(); } catch (e) { toast(String(e.message || e)); } fi.value = ''; });
    c.append(el('h2',null,'Загрузить расписание из Excel'), el('p',{class:'muted small'},'Выберите файл .xlsx (или .csv). Сайт покажет его здесь, у учителей и у родителей — родитель сразу видит строки своей группы. Новый файл заменяет старый.'),
      fi, el('div',{class:'hdr'}, el('button',{class:'btn', onclick: () => fi.click()}, '📊 Выбрать Excel-файл'),
        S.schedule && !schState.preview ? el('button',{class:'btn sec sm', style:'margin-left:auto', onclick: async () => { if (confirm('Удалить расписание с сайта?') && await api('schedule_del', {})) await reload('Расписание удалено'); }}, 'Удалить расписание') : null));
    if (schState.preview) {
      c.append(el('div',{class:'demo', style:'margin-top:10px'}, el('b',null, `Предпросмотр: ${schState.name}`), ` — листов: ${schState.preview.length}. Проверьте и сохраните.`),
        el('div',{class:'hdr', style:'margin:8px 0'}, el('button',{class:'btn sec', onclick: () => { schState.preview = null; render(); }}, 'Отмена'),
          el('button',{class:'btn', style:'margin-left:auto', onclick: async () => { if (await api('schedule_save', {name: schState.name, sheets: schState.preview})) { schState.preview = null; await reload('Расписание сохранено'); } }}, 'Сохранить на сайт')));
      c.append(scheduleCard({ sheets: schState.preview, updated: new Date().toISOString() }, null));
    }
    W.append(c);
  }
  if (!schState.preview) W.append(S.schedule ? scheduleCard(S.schedule, null) : el('div',{class:'card'}, el('p',{class:'muted'}, ed ? 'Расписание ещё не загружено.' : 'Администратор ещё не загрузил расписание.')));
  return W;
}

// ================= ИИ в фоне и темы каждого ученика =================
async function runJob(action, payload) {
  const r = await api(action, payload); if (!r || !r.job) return r;
  const t0 = Date.now();
  while (Date.now() - t0 < 120000) {
    await new Promise(res => setTimeout(res, 2000));
    const j = await api('job_get', { id: r.job }); if (!j) return null;
    if (j.status === 'done') return j.result;
  }
  toast('ИИ отвечает слишком долго — попробуйте ещё раз'); return null;
}
let lessonTopicOpen = null;
const PCTS = [25, 50, 75, 100];
function stopicBtn(l, s) {
  const n = (S.stopics || []).filter(x => x.lesson_id === l.id && x.student_id === s.id).length;
  return el('button',{class:'btn sm ' + (n ? '' : 'sec'), onclick: () => { lessonTopicOpen = lessonTopicOpen === s.id ? null : s.id; render(); }}, n ? `Темы: ${n}` : '＋ Темы');
}
function stopicPanel(l, s) {
  const box = el('div',{class:'stp'});
  const mine = (S.stopics || []).filter(x => x.student_id === s.id && x.subj === l.subj);
  const here = Object.fromEntries(mine.filter(x => x.lesson_id === l.id).map(x => [x.plan_id, x.pct]));
  const before = {}; mine.filter(x => x.lesson_id !== l.id).forEach(x => { before[x.plan_id] = Math.max(before[x.plan_id] || 0, x.pct); });
  const grpPlan = (S.plan || []).filter(p => p.subj === l.subj && p.grp === l.grp);
  const extra = (S.plan || []).filter(p => p.subj === l.subj && p.grp !== l.grp && (here[p.id] || before[p.id]));
  const set = async (pid, v) => { if (await api('stopic_set', {lesson_id: l.id, sid: s.id, plan_id: pid, pct: v})) await reload(v ? `${s.name}: ${v}%` : 'Снято'); };
  box.append(el('div',{class:'hdr'}, el('b',null, `${s.name} — какие темы прошли на этом уроке`), el('button',{class:'btn sec sm', style:'margin-left:auto', onclick: () => { lessonTopicOpen = null; render(); }}, 'Готово')),
    el('p',{class:'muted small', style:'margin:4px 0 8px'},'Нажмите процент у темы: 100% — тема пройдена полностью, 50% — разобрали половину (напр. 3–4 варианта из 8). Можно отметить несколько тем, в том числе пропущенные ранее или из другой программы.'));
  const row = p => { const cur = here[p.id] || null, prev = before[p.id];
    return el('div',{class:'stpr' + (cur ? ' on' : '')}, el('span',{class:'pt'}, p.title, p.grp !== l.grp ? el('span',{class:'muted small'}, ` · ${p.grp}`) : null, prev ? el('span',{class:'muted small'}, ` · ранее ${prev}%`) : null),
      el('span',{class:'chips'}, ...PCTS.map(v => el('button',{class:'chip ' + (cur === v ? 'sel' : ''), onclick: () => set(p.id, cur === v ? null : v)}, v + '%')))); };
  if (!grpPlan.length && !extra.length) box.append(el('p',{class:'muted small'},'В программе группы пока нет тем — добавьте тему ниже или заполните «Программу» внизу страницы.'));
  [...grpPlan.filter(p => !p.done_at || here[p.id]), ...grpPlan.filter(p => p.done_at && !here[p.id]), ...extra].forEach(p => box.append(row(p)));
  // другая тема: из программы других групп этого предмета или новая
  const opts = () => (S.plan || []).filter(p => p.subj === l.subj && !grpPlan.some(g => g.id === p.id)).map(p => ({ v: p.title, hint: p.grp }));
  const cb = combo({ placeholder:'Другая тема — из программы других групп или новая', options: opts, newLabel: v => `＋ Новая тема «${v}» в программу ${l.grp}`, style:'flex:1;min-width:240px',
    onPick: async (v, isNew) => {
      const same = (S.plan || []).filter(p => p.subj === l.subj && normQ(p.title) === normQ(v));
      let pid = (same.find(p => p.grp === l.grp) || same[0] || {}).id;
      if (!pid) { const r = await api('plan_add', {subj: l.subj, group: l.grp, topics: [v]}); if (!r) return; pid = (r.ids || [])[0]; }
      if (pid && await api('stopic_set', {lesson_id: l.id, sid: s.id, plan_id: pid, pct: 100})) await reload(`Добавлено: ${v} — 100%`);
    } });
  box.append(el('div',{class:'hdr', style:'margin-top:8px'}, cb));
  return box;
}

// ================= РАСПИСАНИЕ ПО ЯЧЕЙКАМ · УРОКИ СЕГОДНЯ · ОТМЕТКА =================
const DAYN = ['', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
const DAYL = ['', 'Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота', 'Воскресенье'];
const KZN = s => normQ(s).replace(/ә/g,'а').replace(/ғ/g,'г').replace(/қ/g,'к').replace(/ң/g,'н').replace(/ө/g,'о').replace(/[ұү]/g,'у').replace(/һ/g,'х').replace(/і/g,'и');
const DAYW = [[1,['дуйсен','понед']],[2,['сейсен','вторн']],[3,['сарсен','сред']],[4,['бейсен','четв']],[5,['жума','пятн']],[6,['сенби','субб']],[7,['жексен','воскр']]];
const DAYS2 = {пн:1, вт:2, ср:3, чт:4, пт:5, сб:6, вс:7};
const dayOf = v => { const n = KZN(v).replace(/[^a-zа-я]/g, ''); if (!n) return 0; if (DAYS2[n]) return DAYS2[n]; const f = DAYW.find(([, ps]) => ps.some(p => n.startsWith(p))); return f ? f[0] : 0; };
const SUBJW = [['math',['матем']],['eng',['агылш','англ']],['kaz',['казак','казах']],['rus',['орыс','рус']],['nat',['жаратылыс','естеств']],['sandyq',['сандык','логик','количеств']]];
const subjOf = t => { const n = KZN(t); const f = SUBJW.find(([, ps]) => ps.some(p => n.startsWith(p))); return f ? f[0] : null; };
const isTime = v => /^\s*\d{1,2}[:.]\d{2}/.test(String(v || ''));
const tStart = t => { const m = String(t || '').match(/(\d{1,2})[:.](\d{2})/); return m ? (+m[1]) * 60 + (+m[2]) : 9999; };
function cellInfo(v) {
  const text = String(v || '').trim(); if (!text || /^[—–\-\s.]*$/.test(text)) return null;
  const lines = text.split('\n').map(x => x.trim()).filter(Boolean);
  const par = (text.match(/\(([^)]+)\)/) || [])[1];
  const subjText = lines[0].replace(/\(.*$/, '').trim() || lines[0];
  const teacher = (par || (lines[1] && !subjOf(lines[1]) ? lines[1] : '') || '').trim();
  return { text, subjText, subj: subjOf(subjText), teacher };
}
function teacherOf(tok, subj) {
  const st = (S.staff || []);
  if (tok) { const k = KZN(tok).split(' ')[0]; if (!k) return null; return st.find(x => KZN(x.name).split(' ').some(w => w === k)) || st.find(x => KZN(x.name).split(' ').some(w => w.startsWith(k) || k.startsWith(w) && w.length > 3)) || null; }
  if (!subj) return null; const c = st.filter(x => (x.subj || []).includes(subj)); return c.length === 1 ? c[0] : null;
}
// Excel → блоки «группа × неделя». Лист учителей пропускаем: он строится из блоков сам.
function parseGrid(sheets) {
  const blocks = [];
  sheets.forEach(sh => {
    if (/мұғал|мугал|учител|teacher/i.test(sh.name)) return;
    let label = '', cur = null;
    sh.rows.forEach(row => {
      const cells = row.map(x => String(x || '').trim()); const filled = cells.filter(Boolean);
      const dcols = {}; cells.forEach((c, k) => { const d = dayOf(c); if (d && !(k === 0 && isTime(c))) dcols[k] = d; });
      if (Object.keys(dcols).length >= 3) { cur = { id: 'b' + blocks.length, label: label || sh.name, grp: '', shift: sh.name, dcols, days: [...new Set(Object.values(dcols))].sort(), times: [], cells: {} }; blocks.push(cur); return; }
      const tc = cells.findIndex(isTime);
      if (cur && tc >= 0 && tc < Math.min(...Object.keys(cur.dcols).map(Number))) {
        const ti = cur.times.push(cells[tc].replace(/\s+/g, '').replace(/[-‐-]/g, '–')) - 1;
        Object.entries(cur.dcols).forEach(([k, d]) => { if (cells[k] && !/^[—–\-\s.]*$/.test(cells[k])) cur.cells[d + '|' + ti] = cells[k]; });
        return;
      }
      if (filled.length === 1 && !/^(аптасына|в неделю|түсі|цвет)/i.test(filled[0]) && !isTime(filled[0])) { label = filled[0].split('|')[0].trim(); cur = null; }
      else if (filled.length) cur = cur && cur.times.length ? null : cur;
    });
  });
  const ok = blocks.filter(b => { const vs = Object.values(b.cells); return b.times.length && vs.length && vs.filter(v => (cellInfo(v) || {}).subj).length >= vs.length * 0.4; });
  ok.forEach((b, i) => { delete b.dcols; b.id = 'b' + i; });
  return ok;
}
const gGrade = s => (String(s).match(/\d+/) || [''])[0];
const gShift = s => { const n = KZN(s); if (/тан|утр/.test(n)) return 'am'; if (/тус|обед|кейин|вечер/.test(n)) return 'pm'; const m = String(s).match(/^\s*\d+\s*[\\/-]\s*([12])/); return m ? (m[1] === '1' ? 'am' : 'pm') : ''; };
const gRu = s => /(^|[^а-я])(ро|орыс|рус)/.test(KZN(s));
function suggestGroups(blocks) {
  const gs = groups().filter(g => normQ(g) !== 'без группы'); const used = new Set(blocks.map(b => b.grp).filter(Boolean));
  blocks.forEach(b => { if (b.grp) return; const ex = gs.find(g => !used.has(g) && normQ(g) === normQ(b.label)); if (ex) { b.grp = ex; used.add(ex); } });
  blocks.forEach(b => { if (b.grp) return;
    const sh = gShift(b.shift) || gShift(b.label), ru = gRu(b.label), gr = gGrade(b.label);
    const c = gs.filter(g => !used.has(g) && gGrade(g) === gr && gRu(g) === ru && (!gShift(g) || !sh || gShift(g) === sh)).sort((x, y) => (gShift(y) === sh) - (gShift(x) === sh) || x.localeCompare(y));
    if (c[0]) { b.grp = c[0]; b.auto = true; used.add(c[0]); } });
  return blocks;
}
const gridBlocks = () => (S.grid && S.grid.blocks) || [];
const dowOf = d => new Date(d + 'T00:00:00Z').getUTCDay() || 7;
const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
function slotsOn(date) {
  const dw = dowOf(date), out = [];
  gridBlocks().forEach(b => b.times.forEach((t, ti) => { const ci = cellInfo(b.cells[dw + '|' + ti]); if (ci) out.push({ b, t, ti, ...ci, acc: teacherOf(ci.teacher, ci.subj) }); }));
  return out.sort((x, y) => tStart(x.t) - tStart(y.t) || (x.b.grp || x.b.label).localeCompare(y.b.grp || y.b.label));
}
const nameHas = (name, tok) => { const k = KZN(tok).split(' ')[0]; return !!k && KZN(name).split(' ').some(w => w === k || (w.length > 3 && (w.startsWith(k) || k.startsWith(w)))); };
const slotMine = sl => sl.teacher ? nameHas(S.me.name, sl.teacher) : !!sl.subj && (S.me.subj || []).includes(sl.subj) && !sl.acc;
const canMark = subj => !!subj && can('lessons_write') && (can('all_subjects') || (S.me.subj || []).includes(subj));
const slotLessonOf = (sl, date) => (S.lessons || []).find(l => l.date === date && l.grp === sl.b.grp && l.subj === sl.subj && l.time === sl.t);
const attOf = (l, sid) => !l ? null : l.sids.includes(sid) ? 'p' : (S.abs || []).some(a => a.lesson_id === l.id && a.student_id === sid) ? 'a' : null;
const kidsOfGrp = g => (S.students || []).filter(s => s.group === g && !s.paused).sort((a, b) => a.name.localeCompare(b.name));

let dState = { date: today, all: null, open: null, cmt: null, view: 'journal', slot: null };
async function markAtt(sl, date, sids, status) {
  const r = await api('att_mark', { date, subj: sl.subj, group: sl.b.grp, time: sl.t, sids, status });
  if (!r) return;
  let l = (S.lessons || []).find(x => x.id === r.id);
  if (!l) { l = { id: r.id, date, subj: sl.subj, grp: sl.b.grp, time: sl.t, topic: '', hw: '', vis: true, sids: [], author_id: S.me.id }; (S.lessons = S.lessons || []).unshift(l); }
  S.abs = (S.abs || []).filter(a => !(a.lesson_id === l.id && sids.includes(a.student_id)));
  l.sids = l.sids.filter(x => !sids.includes(x));
  if (status === 'p') l.sids.push(...sids); else if (status === 'a') sids.forEach(sid => S.abs.push({ lesson_id: l.id, student_id: sid }));
  render();
}
async function openSlotLesson(sl, date) {
  let l = slotLessonOf(sl, date);
  if (!l) { const r = await api('slot_lesson', { date, subj: sl.subj, group: sl.b.grp, time: sl.t }); if (!r) return; await load(); l = (S.lessons || []).find(x => x.id === r.id); }
  if (l) { dState.open = l.id; render(); scrollTo({ top: 0 }); }
}
function openSlot(sl, date) {
  const l = slotLessonOf(sl, date);
  if (l) { dState.open = l.id; dState.slot = null; render(); scrollTo({ top: 0 }); return; }
  if (date <= today && sl.subj && sl.b.grp && kidsOfGrp(sl.b.grp).length && canMark(sl.subj)) return openSlotLesson(sl, date);
  dState.slot = { bid: sl.b.id, t: sl.t, date }; render(); scrollTo({ top: 0 });
}
function slotStatus(sl, date) {
  if (!sl.subj) return el('span',{class:'pill p-g'}, '—');
  const kids = sl.b.grp ? kidsOfGrp(sl.b.grp) : []; if (!kids.length) return el('span',{class:'pill p-warn'}, 'нет учеников');
  const l = slotLessonOf(sl, date), np = kids.filter(s => attOf(l, s.id) === 'p').length, nm = kids.filter(s => attOf(l, s.id)).length;
  if (date > today) return el('span',{class:'pill p-g'}, `${kids.length} уч.`);
  return nm ? el('span',{class:'pill ' + (nm === kids.length ? 'p-ok' : 'p-warn')}, `✓ ${np} из ${kids.length}`) : el('span',{class:'pill p-bad'}, 'не отмечен');
}
function todayTab() {
  const W = el('div');
  if (dState.open) { const l = (S.lessons || []).find(x => x.id === dState.open); if (l) return lessonPage(l); dState.open = null; }
  if (dState.slot) { const sl = slotsOn(dState.slot.date).find(x => x.b.id === dState.slot.bid && x.t === dState.slot.t); if (sl) return slotPage(sl, dState.slot.date); dState.slot = null; }
  if (!gridBlocks().length) { W.append(el('div',{class:'card'}, el('h2',null,'Расписание'), el('p',{class:'muted'}, 'Расписание ещё не загружено. ' + (can('students_manage') || can('settings_manage') ? 'Загрузите Excel во вкладке «🗓 Расписание».' : 'Его загружает администратор.')))); return W; }
  if (dState.view === 'journal') return journalTab();
  const mineOnly = dState.all == null ? !(S.me.owner || ADMIN_PERMS.some(can)) : !dState.all;
  const date = dState.date, week = dState.view === 'week';
  W.append(el('button',{class:'btn sec sm', style:'margin-bottom:10px', onclick: () => { dState.view = 'journal'; render(); }}, '← 📒 Журнал'));
  const pick = list => mineOnly ? list.filter(slotMine) : list;
  const mon = addDays(date, 1 - dowOf(date));
  const nav = el('div',{class:'hdr daynav'},
    el('button',{class:'btn sec sm', onclick: () => { dState.date = addDays(date, week ? -7 : -1); render(); }}, '‹'),
    el('b',{style:'font-size:17px'}, week ? `Неделя ${fmtD(mon)} – ${fmtD(addDays(mon, 5))}` : `${DAYL[dowOf(date)]}, ${fmtD(date)}`),
    el('button',{class:'btn sec sm', onclick: () => { dState.date = addDays(date, week ? 7 : 1); render(); }}, '›'),
    date !== today ? el('button',{class:'btn sec sm', onclick: () => { dState.date = today; render(); }}, 'Сегодня') : null);
  const segs = el('div',{class:'hdr', style:'margin-top:8px'},
    el('div',{class:'seg'}, el('button',{class: week ? '' : 'on', onclick: () => { dState.view = 'day'; render(); }}, 'День'), el('button',{class: week ? 'on' : '', onclick: () => { dState.view = 'week'; render(); }}, 'Неделя')),
    el('div',{class:'seg'}, el('button',{class: mineOnly ? 'on' : '', onclick: () => { dState.all = false; render(); }}, 'Мои уроки'), el('button',{class: mineOnly ? '' : 'on', onclick: () => { dState.all = true; render(); }}, 'Все уроки')));
  W.append(el('div',{class:'card'}, nav, segs, el('p',{class:'muted small', style:'margin:8px 0 0'}, 'Нажмите на урок — откроется список детей: отметка, новенький, комментарии, тема, оценки и сообщение родителям.')));
  if (week) { W.append(weekGrid(mon, pick)); return W; }
  const all = slotsOn(date), list = pick(all);
  if (!mineOnly && (S.me.owner || ADMIN_PERMS.some(can)) && all.length) W.append(markControl(all, date));
  if (!list.length) { W.append(el('div',{class:'card muted'}, mineOnly && all.length ? `У вас в этот день уроков нет. Всего уроков в центре: ${all.length} — нажмите «Все уроки».` : 'В этот день уроков по расписанию нет.')); return W; }
  const c = el('div',{class:'card lrows'});
  list.forEach(sl => c.append(el('button',{class:'lrow', onclick: () => openSlot(sl, date)},
    el('span',{class:'lr-t'}, sl.t), el('span',{class:'lr-g'}, el('b',null, sl.b.grp || sl.b.label), el('span',{class:'muted small'}, ` · ${sl.subj ? SNAME[sl.subj] : sl.subjText}${mineOnly ? '' : ' · ' + (sl.acc ? sl.acc.name.split(' ').slice(0, 2).join(' ') : sl.teacher || '—')}`)),
    slotStatus(sl, date), el('span',{class:'lr-go'}, '›'))));
  W.append(c); return W;
}
function weekGrid(mon, pick) {
  const days = [1, 2, 3, 4, 5, 6].map(i => addDays(mon, i - 1)); const byDay = days.map(d => pick(slotsOn(d)));
  const times = [...new Set(byDay.flat().map(sl => sl.t))].sort((a, b) => tStart(a) - tStart(b));
  if (!times.length) return el('div',{class:'card muted'}, 'На этой неделе уроков нет.');
  const t = el('table',{class:'sched wk wkme'}); t.append(el('tr',null, el('th',null,'Время'), ...days.map(d => el('th',{class: d === today ? 'hl' : ''}, `${DAYN[dowOf(d)]} ${d.slice(8)}.${d.slice(5, 7)}`))));
  times.forEach(tm => t.append(el('tr',null, el('th',{class:'tm'}, tm), ...days.map((d, i) => el('td',{class: (d === today ? 'hl' : '') + (byDay[i].some(x => x.t === tm) ? '' : ' empty')},
    ...byDay[i].filter(x => x.t === tm).map(sl => el('button',{class:'wkb', style: sl.subj ? `background:${SUBJC[sl.subj]}` : '', onclick: () => openSlot(sl, d)}, el('b',null, sl.b.grp || sl.b.label), el('span',null, sl.subj ? SNAME[sl.subj] : sl.subjText), slotStatus(sl, d))))))));
  return el('div',{class:'card'}, el('div',{class:'tw'}, t));
}
function slotPage(sl, date) {
  const W = el('div'); const back = () => { dState.slot = null; render(); };
  W.append(el('div',{class:'hdr', style:'margin-bottom:10px'}, el('button',{class:'btn sec sm', onclick: back}, '← 📒 Журнал')));
  W.append(slotCard(sl, date, { page: true }));
  if (date > today) W.append(el('p',{class:'muted small'}, 'Тема, оценки и комментарии откроются в день урока.'));
  return W;
}
function slotCard(sl, date, opts = {}) {
  const c = el('div',{class:'card slot'}); const l = slotLessonOf(sl, date);
  const kids = sl.b.grp ? kidsOfGrp(sl.b.grp) : [];
  const st = kids.map(s => attOf(l, s.id)); const np = st.filter(x => x === 'p').length, na = st.filter(x => x === 'a').length, nq = st.filter(x => !x).length;
  if (opts.page) c.append(el('div',{class:'hdr'}, opts.title ? el('h2',{style:'margin:0'}, opts.title) : el('b',null, `${sl.t} · ${sl.b.grp || sl.b.label} · ${sl.subj ? SNAME[sl.subj] : sl.subjText}`), kids.length ? el('div',{class:'slot-cnt'}, el('span',{class:'pill p-ok'}, `✓ ${np}`), el('span',{class:'pill p-bad'}, `✗ ${na}`), nq ? el('span',{class:'pill p-g'}, `не отмечено ${nq}`) : null) : null));
  else c.append(el('div',{class:'hdr', style:'align-items:flex-start'},
    el('div',null, el('div',{class:'slot-t'}, sl.t), el('div',null, el('b',{style:'font-size:16px'}, sl.b.grp || sl.b.label), ' · ', sl.subj ? SNAME[sl.subj] : sl.subjText),
      el('div',{class:'muted small'}, (sl.acc ? sl.acc.name : sl.teacher || 'учитель не указан') + (sl.b.grp && normQ(sl.b.label) !== normQ(sl.b.grp) ? ` · по расписанию: ${sl.b.label}` : ''))),
    kids.length ? el('div',{class:'slot-cnt'}, el('span',{class:'pill p-ok'}, `✓ ${np}`), el('span',{class:'pill p-bad'}, `✗ ${na}`), nq ? el('span',{class:'pill p-g'}, `не отмечено ${nq}`) : null) : null));
  if (l && l.topic && !opts.page) c.append(el('p',{class:'small', style:'margin:6px 0 0'}, el('b',null,'Тема: '), l.topic));
  if (!sl.subj) { c.append(el('p',{class:'muted small'}, `«${sl.subjText}» — не из списка предметов кабинета, отметка не ведётся.`)); return c; }
  if (!sl.b.grp || !kids.length) { c.append(claimPanel(sl, date)); return c; }
  if (opts.page && dState.slot && date <= today && canMark(sl.subj)) c.append(el('div',{class:'hdr', style:'margin-top:8px'}, el('button',{class:'btn', style:'margin-left:auto', onclick: () => { dState.slot = null; openSlotLesson(sl, date); }}, 'Открыть урок →')));
  const ok = canMark(sl.subj), future = date > today;
  if (future) c.append(el('p',{class:'muted small'}, 'Урок ещё не прошёл — отметка откроется в день урока.'));
  const lst = el('div',{class:'att'});
  kids.forEach((s, i) => { const v = st[i];
    lst.append(el('div',{class:'att-r ' + (v || 'q')}, el('span',{class:'att-n'}, s.name),
      el('button',{class:'ab p' + (v === 'p' ? ' on' : ''), disabled: !ok || future ? '' : null, title:'Был', onclick: () => markAtt(sl, date, [s.id], v === 'p' ? null : 'p')}, '✓'),
      el('button',{class:'ab a' + (v === 'a' ? ' on' : ''), disabled: !ok || future ? '' : null, title:'Не был', onclick: () => markAtt(sl, date, [s.id], v === 'a' ? null : 'a')}, '✗'))); });
  c.append(lst);
  const ck = sl.b.id + '|' + date + '|' + sl.t;
  if (ok && !future && claimState[ck] && claimState[ck].open) c.append(claimPanel(sl, date));
  if (ok && !future) c.append(el('div',{class:'hdr', style:'margin-top:10px'},
    nq ? el('button',{class:'btn sec sm', onclick: () => markAtt(sl, date, kids.filter((s, i) => !st[i]).map(s => s.id), 'p')}, `✓ Остальные пришли (${nq})`) : null,
    el('button',{class:'btn sec sm', title:'Ребёнок пришёл, но его нет в списке группы', onclick: () => { claimState[ck] = claimState[ck] || { sel: new Set(), q: '', all: false }; claimState[ck].open = !claimState[ck].open; render(); }}, '＋ Новый ребёнок'),
    opts.page ? null : el('button',{class:'btn sm', style:'margin-left:auto', onclick: () => openSlotLesson(sl, date)}, 'Открыть урок → тема, оценки, комментарий')));
  else if (l && !opts.page) c.append(el('div',{class:'hdr', style:'margin-top:10px'}, el('button',{class:'btn sec sm', style:'margin-left:auto', onclick: () => { dState.open = l.id; render(); scrollTo({top:0}); }}, 'Открыть урок')));
  return c;
}
function lessonPage(l) {
  const W = el('div'); const kids = kidsOfGrp(l.grp); const back = () => { dState.open = null; dState.cmt = null; render(); };
  W.append(el('div',{class:'hdr', style:'margin-bottom:10px'}, el('button',{class:'btn sec sm', onclick: back}, '← 📒 Журнал'), el('span',{class:'muted'}, `${DAYL[dowOf(l.date)]}, ${fmtD(l.date)}${l.time ? ' · ' + l.time : ''} · ${l.grp} · ${SNAME[l.subj]}`)));
  const sl = l.time ? slotsOn(l.date).find(x => x.b.grp === l.grp && x.subj === l.subj && x.t === l.time) : null;
  if (sl) W.append(slotCard(sl, l.date, { page: true, title: '1. Кто на уроке' }));
  const ok = canMark(l.subj);
  const f = el('div',{class:'card'}); f.append(el('h2',null, '3. Тема и домашнее задание'));
  const plt = (S.plan || []).filter(p => p.subj === l.subj && p.grp === l.grp);
  const opts = () => [...plt.filter(p => !p.done_at || p.title === l.topic).map(p => ({ v: p.title, hint: 'из программы' })), ...topicsFor(l.subj).map(v => ({ v, hint: '' }))].filter((x, i, a) => a.findIndex(y => y.v === x.v) === i);
  const tc = combo({ value: l.topic || '', placeholder: 'Тема урока — начните вводить или выберите из программы', options: opts, allowNew: false, style:'flex:1;min-width:240px' });
  const hw = inp({type:'text', value: l.hw || '', placeholder:'Домашнее задание (необязательно)'}); const vis = el('input',{type:'checkbox', checked: l.vis !== false ? '' : null});
  if (!l.topic) f.append(el('p',{class:'muted small', style:'margin-top:0'}, 'Тему впишите — родитель увидит, что прошли. Отметка и баллы родителю уже видны.'));
  f.append(el('div',{class:'hdr'}, tc), hw, el('div',{class:'hdr'}, el('label',{style:'display:flex;gap:6px;align-items:center'}, vis, 'Показать родителям'),
    ok ? el('button',{class:'btn', style:'margin-left:auto', onclick: async () => { const t = tc.input.value.trim(); if (t.length < 2) return toast('Впишите тему'); const pl = plt.find(p => normQ(p.title) === normQ(t));
      if (await api('lesson_upd', { id: l.id, topic: t, hw: hw.value, vis: vis.checked, plan_id: pl ? pl.id : null })) await reload('Тема сохранена'); }}, 'Сохранить тему') : null));
  // комментарии за этот день
  const cc = el('div',{class:'card'}); cc.append(el('h2',null, `2. Комментарии за ${fmtD(l.date)}`), el('p',{class:'muted small', style:'margin-top:0'}, '«Родителю» — увидит родитель этого ребёнка. «Внутренний» — только сотрудники.'));
  kids.forEach(s => {
    const mine = (S.comments || []).filter(c => c.student_id === s.id && (c.lesson_id === l.id || (!c.lesson_id && c.date === l.date)));
    const row = el('div',{class:'row', style:'display:block'});
    row.append(el('div',{class:'hdr'}, el('b',null, s.name), can('comments_write') ? el('button',{class:'btn sec sm', style:'margin-left:auto', onclick: () => { dState.cmt = dState.cmt === s.id ? null : s.id; render(); }}, dState.cmt === s.id ? 'Скрыть' : '💬 Написать') : null));
    mine.forEach(c => row.append(commentEl(c, false)));
    if (dState.cmt === s.id) {
      const ty = el('select',{class:'in', style:'width:auto'}); CT_PICK().forEach(([k, v]) => ty.append(el('option',{value:k}, v[0])));
      const vs = el('select',{class:'in', style:'width:auto'}, el('option',{value:'parent'},'Родителю'), el('option',{value:'internal'},'Внутренний'));
      const tx = el('textarea',{class:'in', rows:3, placeholder:'Что было на уроке, что получилось, над чем поработать дома…'});
      row.append(el('div',{class:'hdr'}, ty, vs), tx, el('div',{class:'hdr'}, el('button',{class:'btn', style:'margin-left:auto', onclick: async () => {
        if (await api('comment_add', { sid: s.id, type: ty.value, vis: vs.value, text: tx.value, date: l.date, lesson_id: l.id })) { dState.cmt = null; await reload('Комментарий сохранён'); } }}, 'Сохранить')));
      setTimeout(() => tx.focus(), 0);
    }
    cc.append(row);
  });
  W.append(cc, f, lessonEditor(l, kids, back));
  if (canMark(l.subj)) W.append(lessonMsgCard(l));
  W.append(el('div',{class:'card'}, el('h2',null, `Для группы ${l.grp}`), el('div',{class:'hdr'},
    can('qtests_write') ? el('button',{class:'btn sec', onclick: () => goTeacher('qtest', l.grp)}, '📷 Тест по вопросам') : null,
    can('scores_edit') ? el('button',{class:'btn sec', onclick: () => goTeacher('test', l.grp)}, '🧮 Баллы за месяц') : null,
    el('button',{class:'btn sec', onclick: () => goTeacher('group', l.grp)}, '📊 Сводка группы'),
    can('lessons_write') ? el('button',{class:'btn sec', onclick: () => goTeacher('lessons', l.grp)}, '📚 Все уроки группы') : null)));
  return W;
}
function goTeacher(tab, grp) { tState.group = grp; tState.tab = tab; dState.open = null; dState.slot = null; if (typeof aState !== 'undefined') aState.tab = 'work'; render(); scrollTo({ top: 0 }); }

// ---------- просмотр расписания
let gState = { view: 'groups', grp: '', draft: null, name: '' };
const SUBJC = { math:'#E8F4FF', eng:'#FFF1E0', kaz:'#EAF7E6', rus:'#F3EAFE', nat:'#E6F7F4', sandyq:'#FFF7D6' };
function gridTable(b, opts = {}) {
  const t = el('table',{class:'sched wk'}); const days = b.days && b.days.length ? b.days : [1,2,3,4,5,6];
  t.append(el('tr',null, el('th',null,'Время'), ...days.map(d => el('th',{class: opts.hlDay === d ? 'hl' : ''}, DAYN[d]))));
  b.times.forEach((tm, ti) => t.append(el('tr',null, el('th',{class:'tm'}, tm), ...days.map(d => { const ci = cellInfo(b.cells[d + '|' + ti]);
    return el('td',{class: (opts.hlDay === d ? 'hl' : '') + (ci ? '' : ' empty'), style: ci && ci.subj ? `background:${SUBJC[ci.subj]}` : ''}, ci ? [el('div',{class:'cs'}, ci.subjText || SNAME[ci.subj]), ci.teacher ? el('div',{class:'ct'}, ci.teacher) : null] : ''); }))));
  return t;
}
function blockHead(b) {
  return el('div',{class:'hdr', style:'margin-bottom:6px'}, el('h3',{style:'margin:0'}, b.grp || b.label),
    b.grp && normQ(b.grp) !== normQ(b.label) ? el('span',{class:'muted small'}, `по расписанию: ${b.label}`) : null,
    b.shift ? el('span',{class:'pill p-g'}, b.shift) : null,
    !b.grp ? el('span',{class:'pill p-warn'}, 'не привязана к ученикам') : null);
}
function teacherGrid(blocks) {
  const T = {};
  blocks.forEach(b => b.times.forEach((tm, ti) => Object.keys(b.cells).forEach(k => { const [d, i] = k.split('|').map(Number); if (i !== ti) return; const ci = cellInfo(b.cells[k]); if (!ci) return;
    const acc = teacherOf(ci.teacher, ci.subj); const name = acc ? acc.name : ci.teacher || '— без учителя —';
    const x = T[name] = T[name] || { name, acc, times: new Set(), days: new Set(), cells: {} }; x.times.add(tm); x.days.add(d);
    const key = d + '|' + tm; x.cells[key] = (x.cells[key] ? x.cells[key] + '\n' : '') + `${b.grp || b.label}${ci.subj ? '' : ' · ' + ci.subjText}`; })));
  return Object.values(T).sort((a, b) => (b.acc ? 1 : 0) - (a.acc ? 1 : 0) || a.name.localeCompare(b.name)).map(x => {
    const times = [...x.times].sort((a, b) => tStart(a) - tStart(b)), days = [1,2,3,4,5,6,7].filter(d => x.days.has(d) || d < 7);
    const t = el('table',{class:'sched wk'}); t.append(el('tr',null, el('th',null,'Время'), ...days.map(d => el('th',null, DAYN[d]))));
    times.forEach(tm => t.append(el('tr',null, el('th',{class:'tm'}, tm), ...days.map(d => el('td',null, x.cells[d + '|' + tm] || '')))));
    const n = Object.values(x.cells).reduce((a, v) => a + v.split('\n').length, 0);
    return el('div',{class:'card'}, el('div',{class:'hdr'}, el('h3',{style:'margin:0'}, x.name), el('span',{class:'muted small'}, `${n} уроков в неделю`), x.acc ? null : el('span',{class:'pill p-warn'}, 'нет такого сотрудника в кабинете')), el('div',{class:'tw'}, t));
  });
}
function gridViewer() {
  const W = el('div'); const blocks = gridBlocks();
  const sg = el('div',{class:'seg'}); [['groups','По группам'],['teachers','По учителям'], ...(S.schedule ? [['file','Как в файле']] : [])].forEach(([k, l]) => sg.append(el('button',{class: gState.view === k ? 'on' : '', onclick: () => { gState.view = k; render(); }}, l)));
  const gsel = el('select',{class:'in', style:'width:auto;margin:0', onchange: e => { gState.grp = e.target.value; render(); }}, el('option',{value:''}, 'Все группы'), ...blocks.map(b => el('option',{value: b.id, selected: gState.grp === b.id ? '' : null}, (b.grp || b.label) + (b.shift ? ' · ' + b.shift : ''))));
  W.append(el('div',{class:'card'}, el('div',{class:'hdr'}, el('h2',{style:'margin:0'}, '🗓 Расписание'), el('span',{class:'muted small'}, `обновлено ${fmtD(String(S.grid.updated || '').slice(0, 10))}`)), el('div',{class:'hdr', style:'margin-top:8px'}, sg, gState.view === 'groups' ? gsel : null)));
  W.lastChild.append(el('div',{class:'sleg'}, ...Object.entries(SUBJC).map(([k, c]) => el('span',{style:`background:${c}`}, SNAME[k]))));
  if (gState.view === 'file' && S.schedule) { W.append(scheduleCard(S.schedule, null)); return W; }
  if (gState.view === 'teachers') { W.append(...teacherGrid(blocks)); return W; }
  blocks.filter(b => !gState.grp || b.id === gState.grp).forEach(b => { const n = b.grp ? kidsOfGrp(b.grp).length : 0, open = gState.kids === b.id;
    const head = blockHead(b); head.append(el('button',{class:'btn sm ' + (open ? 'dark' : 'sec'), style:'margin-left:auto', onclick: () => { gState.kids = open ? null : b.id; gState.sel = new Set(); gState.q = ''; gState.src = null; render(); }}, `👥 Ученики (${n})`));
    W.append(el('div',{class:'card'}, head, open ? blockKids(b) : null, el('div',{class:'tw'}, gridTable(b, { hlDay: dowOf(today) })))); });
  return W;
}
function parentGrid(group) {
  const bs = gridBlocks().filter(b => b.grp === group); if (!bs.length) return null;
  const c = el('div',{class:'card'}); c.append(el('h2',null,'🗓 Расписание группы'));
  bs.forEach(b => { if (bs.length > 1 && b.shift) c.append(el('p',{class:'muted small', style:'margin:8px 0 4px'}, b.shift)); c.append(el('div',{class:'tw'}, gridTable(b, { hlDay: dowOf(today) }))); });
  return c;
}

// ---------- редактор: правка ячеек, копировать/вставить как в Excel
function parseTSV(txt) {
  const rows = []; let row = [], cur = '', q = false; txt = txt.replace(/\r\n?/g, '\n');
  for (let i = 0; i < txt.length; i++) { const ch = txt[i];
    if (q) { if (ch === '"' && txt[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
    else if (ch === '"' && cur === '') q = true; else if (ch === '\t') { row.push(cur); cur = ''; } else if (ch === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; } else cur += ch; }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
  return rows;
}
const toTSV = rows => rows.map(r => r.map(v => /[\t\n"]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v).join('\t')).join('\n');
const blockMatrix = b => { const days = b.days.length ? b.days : [1,2,3,4,5,6]; return [['Время', ...days.map(d => DAYL[d])], ...b.times.map((tm, ti) => [tm, ...days.map(d => b.cells[d + '|' + ti] || '')])]; };
function pasteInto(b, r0, c0, txt) {
  let m = parseTSV(txt); if (!m.length) return false;
  if (m[0].some(dayOf) && r0 === 0) m = m.slice(1);                                  // вставили вместе с шапкой дней
  const days = b.days.length ? b.days : (b.days = [1,2,3,4,5,6]);
  m.forEach((row, i) => { const ti = r0 + i; while (b.times.length <= ti) b.times.push('');
    row.forEach((v, j) => { const c = c0 + j; v = String(v).trim(); if (c === 0) { if (v) b.times[ti] = v; return; } const d = days[c - 1]; if (!d) return;
      if (v && !/^[—–\-\s.]*$/.test(v)) b.cells[d + '|' + ti] = v; else delete b.cells[d + '|' + ti]; }); });
  return true;
}
function cellCheck(ta, v) { const ci = cellInfo(v); ta.classList.toggle('bad', !!ci && !ci.subj); ta.classList.toggle('noteach', !!ci && !!ci.subj && !!ci.teacher && !teacherOf(ci.teacher, ci.subj)); ta.title = !ci ? '' : !ci.subj ? 'Предмет не распознан — отметки по этому уроку не будет' : ci.teacher && !teacherOf(ci.teacher, ci.subj) ? `Учитель «${ci.teacher}» не найден среди сотрудников` : ''; }
function removeRow(b, ti) { const nc = {}; Object.entries(b.cells).forEach(([k, v]) => { const [d, i] = k.split('|').map(Number); if (i < ti) nc[k] = v; else if (i > ti) nc[d + '|' + (i - 1)] = v; }); b.cells = nc; b.times.splice(ti, 1); }
function gridEditor() {
  const D = gState.draft; const W = el('div');
  const save = async () => { const bad = D.blocks.filter(b => !b.grp).length;
    if (bad && !confirm(`${bad} групп(ы) не привязаны к ученикам — по ним не будет отметки посещаемости. Всё равно сохранить?`)) return;
    if (await api('grid_save', { name: D.name, blocks: D.blocks.map(({ auto, ...b }) => b) })) { gState.draft = null; await reload('Расписание сохранено'); } };
  W.append(el('div',{class:'card sticky-bar'}, el('div',{class:'hdr'}, el('h2',{style:'margin:0'}, '✎ Редактирование расписания'),
    el('button',{class:'btn sec', style:'margin-left:auto', onclick: () => { if (confirm('Выйти без сохранения?')) { gState.draft = null; render(); } }}, 'Отмена'), el('button',{class:'btn', onclick: save}, '💾 Сохранить на сайт')),
    el('p',{class:'muted small', style:'margin:8px 0 0'}, 'В ячейке пишите «Предмет (Учитель)», например «Математика (Қыдырәлі)». Можно копировать ячейки прямо из Excel или Google Таблиц и вставлять сюда (Ctrl+V / ⌘V) — таблица заполнится начиная с выбранной ячейки, строки добавятся сами. Красная рамка — предмет не распознан, оранжевая — учителя нет среди сотрудников.')));
  if (D.blocks.some(b => b.auto)) W.append(el('div',{class:'demo'}, '🔎 Группы учеников подобраны автоматически (отмечены «автоподбор») — проверьте, что каждая строка расписания привязана к правильной группе.'));
  D.blocks.forEach((b, bi) => {
    const c = el('div',{class:'card'});
    const lab = inp({type:'text', value: b.label, placeholder:'Название в расписании', style:'flex:1;min-width:200px;margin:0'}); lab.addEventListener('input', () => b.label = lab.value);
    const shf = inp({type:'text', value: b.shift, placeholder:'Смена (утро / после обеда)', style:'width:190px;margin:0'}); shf.addEventListener('input', () => b.shift = shf.value);
    const gc = combo({ value: b.grp, placeholder:'Группа учеников', options: groupOptions, allowNew: false, style:'width:220px', onPick: v => { b.grp = v; b.auto = false; render(); } });
    gc.input.addEventListener('change', () => { if (!gc.input.value.trim()) { b.grp = ''; b.auto = false; render(); } });
    c.append(el('div',{class:'hdr'}, lab, shf),
      el('div',{class:'hdr', style:'margin-top:6px'}, el('span',{class:'small'}, 'Ученики из группы:'), gc, b.auto ? el('span',{class:'pill p-warn'}, 'автоподбор') : null, !b.grp ? el('span',{class:'pill p-bad'}, 'не привязана') : null,
        el('span',{style:'margin-left:auto'}),
        el('button',{class:'btn sec sm', title:'Скопировать таблицу — вставьте в другую группу или в Excel', onclick: async () => { try { await navigator.clipboard.writeText(toTSV(blockMatrix(b))); toast('Таблица скопирована — вставьте Ctrl+V в нужную ячейку'); } catch (e) { toast('Браузер не дал доступ к буферу обмена'); } }}, '📋 Копировать'),
        el('button',{class:'btn sec sm', onclick: () => { const nb = JSON.parse(JSON.stringify(b)); nb.id = 'b' + Date.now().toString(36); nb.grp = ''; nb.auto = false; nb.label = b.label + ' (копия)'; D.blocks.splice(bi + 1, 0, nb); render(); }}, '⧉ Дублировать'),
        bi > 0 ? el('button',{class:'btn sec sm', title:'Выше', onclick: () => { D.blocks.splice(bi - 1, 0, D.blocks.splice(bi, 1)[0]); render(); }}, '↑') : null,
        el('button',{class:'btn sec sm', onclick: () => { if (confirm(`Удалить «${b.grp || b.label}» из расписания?`)) { D.blocks.splice(bi, 1); render(); } }}, '✕')));
    const days = b.days.length ? b.days : (b.days = [1,2,3,4,5,6]);
    const dsel = el('div',{class:'hdr small', style:'margin:6px 0'}, 'Дни:', ...[1,2,3,4,5,6,7].map(d => { const cb = el('input',{type:'checkbox', checked: days.includes(d) ? '' : null}); cb.addEventListener('change', () => { b.days = cb.checked ? [...new Set([...b.days, d])].sort() : b.days.filter(x => x !== d); render(); }); return el('label',{style:'display:flex;gap:3px;align-items:center'}, cb, DAYN[d]); }));
    c.append(dsel);
    const t = el('table',{class:'sched gedit'}); t.append(el('tr',null, el('th',null,'Время'), ...days.map(d => el('th',null, DAYN[d])), el('th',null,'')));
    const onPaste = (r0, c0) => e => { const txt = (e.clipboardData || window.clipboardData).getData('text'); if (!/[\t\n]/.test(txt.replace(/\n$/, '')) && !/^".*"$/s.test(txt)) return; e.preventDefault(); if (pasteInto(b, r0, c0, txt)) { render(); toast('Вставлено'); } };
    b.times.forEach((tm, ti) => {
      const ti0 = inp({type:'text', value: tm, placeholder:'08:00–09:00', style:'width:110px;margin:0'}); ti0.addEventListener('input', () => b.times[ti] = ti0.value.trim()); ti0.addEventListener('paste', onPaste(ti, 0));
      t.append(el('tr',null, el('td',null, ti0), ...days.map((d, di) => { const k = d + '|' + ti; const ta = el('textarea',{class:'gcell', rows:2}); ta.value = b.cells[k] || ''; cellCheck(ta, ta.value);
        ta.addEventListener('input', () => { const v = ta.value.trim(); if (v) b.cells[k] = ta.value; else delete b.cells[k]; cellCheck(ta, v); }); ta.addEventListener('paste', onPaste(ti, di + 1)); return el('td',null, ta); }),
        el('td',null, el('button',{class:'x', title:'Удалить строку', onclick: () => { removeRow(b, ti); render(); }}, '×'))));
    });
    c.append(el('div',{class:'tw'}, t), el('button',{class:'btn sec sm', style:'margin-top:6px', onclick: () => { b.times.push(''); render(); }}, '＋ Строка времени'));
    W.append(c);
  });
  W.append(el('div',{class:'hdr'}, el('button',{class:'btn sec', onclick: () => { D.blocks.push({ id: 'b' + Date.now().toString(36), label: 'Новая группа', grp: '', shift: '', days: [1,2,3,4,5,6], times: ['08:00–09:00', '09:00–10:00', '10:00–11:00'], cells: {} }); render(); }}, '＋ Добавить группу'),
    el('button',{class:'btn', style:'margin-left:auto', onclick: save}, '💾 Сохранить на сайт')));
  return W;
}
function scheduleTab() {
  const W = el('div'); const ed = can('students_manage') || can('settings_manage');
  if (gState.draft && ed) return gridEditor();
  if (schState.preview) return rawScheduleTab();
  if (ed) {
    const fi = el('input',{type:'file', accept:'.xlsx,.csv', style:'display:none'});
    fi.addEventListener('change', async () => { const f = fi.files[0]; fi.value = ''; if (!f) return;
      try { const sheets = await readSheetFile(f); const blocks = parseGrid(sheets);
        if (blocks.length) { gState.draft = { name: f.name, blocks: suggestGroups(blocks) }; gState.rawSheets = sheets; toast(`Распознано групп: ${blocks.length}. Проверьте и сохраните.`); }
        else { schState.preview = sheets; schState.name = f.name; schState.sheet = 0; toast('Таблицу не удалось разобрать по группам — сохраним как картинку файла'); }
        render(); } catch (e) { toast(String(e.message || e)); } });
    W.append(el('div',{class:'card'}, el('h2',null,'Расписание'), el('p',{class:'muted small'}, 'Загрузите Excel — сайт сам разберёт группы, дни, время, предметы и учителей. Потом можно править прямо здесь, как в таблице. У учителя на главной появятся его уроки на сегодня с отметкой учеников, у родителя — расписание группы ребёнка.'),
      fi, el('div',{class:'hdr'}, el('button',{class:'btn', onclick: () => fi.click()}, '📊 Загрузить Excel'),
        gridBlocks().length ? el('button',{class:'btn sec', onclick: () => { gState.draft = { name: S.grid.name || '', blocks: JSON.parse(JSON.stringify(gridBlocks())) }; render(); }}, '✎ Редактировать') : el('button',{class:'btn sec', onclick: () => { gState.draft = { name: '', blocks: [] }; render(); }}, '✎ Заполнить вручную'))));
  }
  if (gridBlocks().length) W.append(gridViewer());
  else if (S.schedule) W.append(scheduleCard(S.schedule, null));
  else if (!ed) W.append(el('div',{class:'card muted'}, 'Администратор ещё не загрузил расписание.'));
  return W;
}

// ---------- сообщение родителям группы: учитель пишет, Gemini оформляет, учитель проверяет и сам отправляет в WhatsApp
let msgState = {};
function lessonMsgCard(l) {
  const st = msgState[l.id] = msgState[l.id] || { text: '', out: '', lang: 'kk' };
  const c = el('div',{class:'card'}); c.append(el('h2',null,'5. 📣 Сообщение родителям группы'),
    el('p',{class:'muted small', style:'margin-top:0'}, 'Напишите как есть: что прошли, что делали на уроке, что задано домой. Gemini оформит красиво, вы проверите и отправите в нужный чат WhatsApp. Имена детей в Gemini не передаются.'));
  const ta = el('textarea',{class:'in', rows:4, placeholder:'Например: прошли проценты, решали задачи на скидки, у доски хорошо работали. ДЗ: №45–48, повторить таблицу.'}); ta.value = st.text; ta.addEventListener('input', () => st.text = ta.value);
  const lg = el('select',{class:'in', style:'width:auto;margin:0'}, ...[['kk','Қазақша'],['ru','Русский'],['both','Екі тілде / на двух']].map(([v, t]) => el('option',{value:v, selected: st.lang === v ? '' : null}, t))); lg.addEventListener('change', () => st.lang = lg.value);
  const go = el('button',{class:'btn', onclick: async () => { if (st.text.trim().length < 5) return toast('Напишите пару слов об уроке'); go.disabled = true; go.textContent = '⏳ Оформляю…';
    const r = await runJob('lesson_msg', { id: l.id, text: st.text, lang: st.lang }); go.disabled = false; if (r && r.text) { st.out = r.text; render(); } else go.textContent = '✨ Оформить через Gemini'; }}, st.out ? '↻ Оформить заново' : '✨ Оформить через Gemini');
  c.append(ta, el('div',{class:'hdr'}, lg, go));
  if (st.out) {
    const link = location.origin + BASE;
    const hasFiles = (S.files || []).some(f => f.lesson_id === l.id && f.kind === 'lesson');
    const tail = `\n\n${hasFiles ? '📎 Файлы ДЗ и ' : '👉 '}оценки — в кабинете Zerdeli:\n${link}`;
    const out = el('textarea',{class:'in', rows:10}); out.value = st.out; out.addEventListener('input', () => st.out = out.value);
    const full = () => out.value.trim() + tail;
    c.append(el('p',{class:'small', style:'margin:10px 0 4px'}, el('b',null,'Проверьте и при необходимости поправьте:')), out,
      el('p',{class:'muted small', style:'margin:0 0 8px'}, `В конце добавится ссылка: ${link}`),
      el('div',{class:'hdr'},
        el('button',{class:'btn', onclick: () => window.open('https://wa.me/?text=' + encodeURIComponent(full()), '_blank')}, '📲 Отправить в WhatsApp — выбрать чат'),
        el('button',{class:'btn sec', onclick: async () => { try { await navigator.clipboard.writeText(full()); toast('Скопировано'); } catch (e) { toast('Не удалось скопировать'); } }}, '📋 Копировать')));
  }
  return c;
}

// --- файл теста: фото → сжатое изображение, PDF → как есть (ИИ читает), Word/Excel/текст → текст
async function readTestFile(f) {
  const n = f.name.toLowerCase();
  if (/^image\//.test(f.type) || /\.(jpe?g|png|webp|heic|heif)$/.test(n)) return { img: await shrink(f) };
  if (f.type === 'application/pdf' || n.endsWith('.pdf')) { if (f.size > 4 * 1024 * 1024) throw new Error(`${f.name}: PDF больше 4 МБ — сохраните меньше или сфотографируйте страницы`);
    const b = new Uint8Array(await f.arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode.apply(null, b.subarray(i, i + 32768)); return { img: { mime: 'application/pdf', data: btoa(s) } }; }
  if (n.endsWith('.docx')) return { text: await readDocxText(f) };
  if (n.endsWith('.xlsx') || n.endsWith('.csv')) { const sh = await readSheetFile(f); return { text: sh.map(x => x.rows.map(r => r.filter(Boolean).join(' | ')).filter(Boolean).join('\n')).join('\n\n') }; }
  if (n.endsWith('.txt')) return { text: await f.text() };
  if (/\.(doc|xls)$/.test(n)) throw new Error(`${f.name}: старый формат — пересохраните как .docx / .xlsx или PDF`);
  throw new Error(`${f.name}: нужен фото, PDF, Word (.docx) или Excel (.xlsx)`);
}
async function readDocxText(file) {
  if (typeof DecompressionStream === 'undefined') throw new Error('Браузер устарел — откройте в Chrome или обновите Safari');
  const buf = new Uint8Array(await file.arrayBuffer()), dv = new DataView(buf.buffer); let eo = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 70000); i--) if (dv.getUint32(i, true) === 0x06054b50) { eo = i; break; }
  if (eo < 0) throw new Error('Файл не похож на Word (.docx)');
  let p = dv.getUint32(eo + 16, true); const cnt = dv.getUint16(eo + 10, true), td = new TextDecoder(); let ent = null;
  for (let k = 0; k < cnt; k++) { const nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true);
    if (td.decode(buf.subarray(p + 46, p + 46 + nl)) === 'word/document.xml') ent = { m: dv.getUint16(p + 10, true), cs: dv.getUint32(p + 20, true), o: dv.getUint32(p + 42, true) }; p += 46 + nl + xl + cl; }
  if (!ent) throw new Error('В файле Word не найден текст');
  const s0 = ent.o + 30 + dv.getUint16(ent.o + 26, true) + dv.getUint16(ent.o + 28, true), d = buf.subarray(s0, s0 + ent.cs);
  const xml = ent.m === 0 ? td.decode(d) : await new Response(new Blob([d]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
  return xml.replace(/<w:tab\/>/g, '\t').replace(/<\/w:p>/g, '\n').replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&').replace(/\n{3,}/g, '\n\n').trim();
}

// ---------- ученики группы прямо в расписании: список + добавить по одному или всех сразу
function blockKids(b) {
  const box = el('div',{class:'bk'}); const ed = can('students_manage');
  const shiftWord = gShift(b.shift) === 'am' ? 'утро' : gShift(b.shift) === 'pm' ? 'после обеда' : '';
  const target = b.grp || gState.newName || [b.label, shiftWord].filter(Boolean).join(' · ');
  const inG = b.grp ? kidsOfGrp(b.grp) : [];
  if (b.grp) box.append(el('div',{class:'hdr'}, el('b',null, `В группе «${b.grp}»: ${inG.length}`)), inG.length ? el('div',{class:'chips'}, ...inG.map(s => el('span',{class:'chip'}, s.name))) : el('p',{class:'muted small'}, 'Пока никого.'));
  else box.append(el('p',{class:'small'}, el('b',null, 'Эта строка расписания ещё не привязана к группе учеников.'), ' Выберите детей ниже — сайт создаст группу и привяжет расписание.'));
  if (!ed) return box;
  const gr = gGrade(b.label);
  const srcs = groups().filter(g => g !== b.grp);
  const src = gState.src != null ? gState.src : (srcs.find(g => gGrade(g) === gr && /распредел/.test(g)) || srcs.find(g => /распредел/.test(g)) || '');
  const ss = el('select',{class:'in', style:'width:auto;margin:0', onchange: e => { gState.src = e.target.value; gState.sel = new Set(); render(); }}, el('option',{value:''}, 'Все ученики'), ...srcs.map(g => el('option',{value:g, selected: g === src ? '' : null}, `${g} (${kidsOfGrp(g).length})`)));
  const q = inp({type:'search', value: gState.q || '', placeholder:'Поиск по имени', style:'width:180px;margin:0'}); q.addEventListener('input', () => { gState.q = q.value; clearTimeout(gState.qt); gState.qt = setTimeout(() => { render(); const x = document.querySelector('.bk input[type=search]'); if (x) { x.focus(); x.setSelectionRange(x.value.length, x.value.length); } }, 250); });
  const pool = (S.students || []).filter(s => !s.paused && s.group !== b.grp && (!src || s.group === src) && (!gState.q || normQ(s.name).includes(normQ(gState.q)))).sort((x, y) => x.name.localeCompare(y.name));
  const sel = gState.sel || (gState.sel = new Set());
  const allOn = pool.length && pool.every(s => sel.has(s.id));
  const nm = b.grp ? null : inp({type:'text', value: target, style:'width:240px;margin:0'});
  if (nm) nm.addEventListener('input', () => gState.newName = nm.value);
  box.append(el('div',{class:'hdr', style:'margin-top:10px'}, el('b',null, '＋ Добавить учеников из:'), ss, q,
    el('label',{style:'display:flex;gap:6px;align-items:center'}, el('input',{type:'checkbox', checked: allOn ? '' : null, onchange: e => { pool.forEach(s => e.target.checked ? sel.add(s.id) : sel.delete(s.id)); render(); }}), `всех (${pool.length})`)));
  const list = el('div',{class:'bk-list'});
  pool.forEach(s => list.append(el('label',{class:'bk-i' + (sel.has(s.id) ? ' on' : '')}, el('input',{type:'checkbox', checked: sel.has(s.id) ? '' : null, onchange: e => { e.target.checked ? sel.add(s.id) : sel.delete(s.id); render(); }}), el('span',null, s.name), el('span',{class:'muted small'}, s.group))));
  if (!pool.length) list.append(el('p',{class:'muted small'}, 'Никого не найдено.'));
  box.append(list);
  box.append(el('div',{class:'hdr', style:'margin-top:8px'}, nm ? el('span',{class:'small'}, 'Название группы:') : null, nm,
    el('button',{class:'btn', style:'margin-left:auto', disabled: sel.size ? null : '', onclick: async () => {
      const to = (b.grp || (nm && nm.value) || '').trim(); if (to.length < 2) return toast('Впишите название группы');
      const exists = !b.grp && groups().includes(to) && !confirm(`Группа «${to}» уже есть. Добавить детей в неё и привязать расписание?`); if (exists) return;
      const r = await api('students_move', { sids: [...sel], group: to }); if (!r) return;
      if (!b.grp) { const blocks = JSON.parse(JSON.stringify(gridBlocks())); const x = blocks.find(y => y.id === b.id); if (x) x.grp = to; await api('grid_save', { name: (S.grid && S.grid.name) || '', blocks }); }
      gState.sel = new Set(); gState.newName = ''; await reload(`Переведено в «${to}»: ${r.moved}`);
    }}, sel.size ? `Перевести в «${b.grp || (nm ? nm.value : target)}» (${sel.size})` : 'Отметьте учеников')));
  return box;
}

// ---------- учитель собирает группу сам: отмечает пришедших из нераспределённых детей своего класса
let claimState = {};
function claimPanel(sl, date) {
  const box = el('div',{class:'bk'}); const key = sl.b.id + '|' + date + '|' + sl.t; const st = claimState[key] = claimState[key] || { sel: new Set(), q: '', all: false };
  if (!canMark(sl.subj)) { box.append(el('p',{class:'muted small', style:'margin:0'}, `В группе пока нет учеников. Отметить может учитель предмета «${SNAME[sl.subj]}» или администратор.`)); return box; }
  if (date > today) { box.append(el('p',{class:'muted small', style:'margin:0'}, 'В группе пока нет учеников. Собрать группу можно в день урока.')); return box; }
  const gr = gGrade(sl.b.label), free = g => /распредел/i.test(g) || g === 'Без группы';
  const pool = (S.students || []).filter(s => !s.paused && free(s.group) && (st.all || !gr || gGrade(s.group) === gr) && (!st.q || normQ(s.name).includes(normQ(st.q)))).sort((a, b) => a.name.localeCompare(b.name));
  const has = sl.b.grp && kidsOfGrp(sl.b.grp).length;
  box.append(el('p',{class:'small', style:'margin:0 0 6px'}, has ? [el('b',null,'Новый ребёнок на уроке. '), 'Отметьте его — он добавится в группу и получит отметку «был».'] : [el('b',null,'В группе пока нет учеников. '), 'Отметьте, кто пришёл на урок — сайт сам создаст группу и запомнит детей. В следующий раз они будут здесь списком.']));
  const q = inp({type:'search', value: st.q, placeholder:'Поиск по имени', style:'width:180px;margin:0'}); q.addEventListener('input', () => { st.q = q.value; clearTimeout(st.t); st.t = setTimeout(() => { render(); const x = document.querySelector(`.bk input[data-k="${key}"]`); if (x) { x.focus(); x.setSelectionRange(x.value.length, x.value.length); } }, 250); }); q.dataset.k = key;
  box.append(el('div',{class:'hdr'}, q, gr ? el('label',{class:'small', style:'display:flex;gap:6px;align-items:center'}, el('input',{type:'checkbox', checked: st.all ? '' : null, onchange: e => { st.all = e.target.checked; render(); }}), 'показать все классы') : null));
  const list = el('div',{class:'bk-list'});
  pool.forEach(s => list.append(el('label',{class:'bk-i' + (st.sel.has(s.id) ? ' on' : '')}, el('input',{type:'checkbox', checked: st.sel.has(s.id) ? '' : null, onchange: e => { e.target.checked ? st.sel.add(s.id) : st.sel.delete(s.id); render(); }}), el('span',null, s.name), el('span',{class:'muted small'}, s.group.replace(' · распределить','')))));
  if (!pool.length) list.append(el('p',{class:'muted small'}, 'Свободных детей этого класса нет. Если ребёнка нет в списке — его добавляет администратор.'));
  box.append(list, el('div',{class:'hdr', style:'margin-top:8px'}, el('button',{class:'btn', style:'margin-left:auto', disabled: st.sel.size ? null : '', onclick: async () => {
    const r = await api('slot_claim', { block: sl.b.id, date, subj: sl.subj, time: sl.t, sids: [...st.sel] }); if (!r) return;
    delete claimState[key]; await reload(`Группа «${r.group}»: отмечено ${r.moved}` + (r.skipped ? `, ${r.skipped} уже в других группах` : ''));
  }}, st.sel.size ? (has ? `✓ Добавить в группу и отметить (${st.sel.size})` : `✓ Пришли (${st.sel.size}) — создать группу`) : 'Отметьте, кто пришёл')));
  return box;
}

// ---------- контроль для администратора: отмечают ли учителя уроки за день
function markControl(all, date) {
  const now = new Date(Date.now() + 5 * 3600e3), nowMin = date < today ? 9999 : date > today ? -1 : now.getUTCHours() * 60 + now.getUTCMinutes();
  const endOf = t => { const m = String(t).match(/[–-]\s*(\d{1,2})[:.](\d{2})/); return m ? +m[1] * 60 + +m[2] : tStart(t) + 60; };
  const T = {};
  all.filter(sl => sl.subj).forEach(sl => { const name = sl.acc ? sl.acc.name : (sl.teacher || 'без учителя'); const x = T[name] = T[name] || { name, acc: sl.acc, total: 0, done: 0, due: 0, late: [] };
    x.total++; const l = slotLessonOf(sl, date); const marked = l && (l.sids.length || (S.abs || []).some(a => a.lesson_id === l.id));
    if (marked) x.done++; else if (endOf(sl.t) <= nowMin) { x.due++; x.late.push(`${sl.t} ${sl.b.grp || sl.b.label}`); } });
  const rows = Object.values(T).sort((a, b) => b.due - a.due || a.name.localeCompare(b.name));
  const tot = rows.reduce((a, x) => a + x.total, 0), dn = rows.reduce((a, x) => a + x.done, 0), du = rows.reduce((a, x) => a + x.due, 0);
  const c = el('div',{class:'card'}); c.append(el('div',{class:'hdr'}, el('h3',{style:'margin:0'}, 'Отметка уроков'), el('span',{class:'pill ' + (du ? 'p-bad' : 'p-ok')}, `отмечено ${dn} из ${tot}`), du ? el('span',{class:'muted small'}, `прошли и не отмечены: ${du}`) : null));
  const t = el('table'); t.append(el('tr',null, el('th',null,'Учитель'), el('th',{class:'n'},'Уроков'), el('th',{class:'n'},'Отмечено'), el('th',null,'Прошли без отметки'), el('th',null,'')));
  rows.forEach(x => { const ph = x.acc && x.acc.phone ? String(x.acc.phone).replace(/\D/g, '') : '';
    const msg = `Сәлеметсіз бе, ${x.name.split(' ')[0]}! Бүгінгі сабақтарды кабинетте белгілеп қойыңызшы: кім келді, кім келмеді. ${x.late.join(', ')}\n${location.origin + BASE}`;
    t.append(el('tr',null, el('td',null, x.name, x.acc ? null : el('span',{class:'pill p-warn', style:'margin-left:6px'}, 'нет в кабинете')), el('td',{class:'n'}, x.total), el('td',{class:'n'}, el('span',{class:'pill ' + (x.done === x.total ? 'p-ok' : x.done ? 'p-warn' : 'p-g')}, `${x.done}/${x.total}`)),
      el('td',{class:'small'}, x.late.join(', ') || '—'),
      el('td',null, x.due && ph ? el('button',{class:'btn sec sm', onclick: () => window.open(`https://wa.me/${ph}?text=${encodeURIComponent(msg)}`, '_blank')}, '📲 Напомнить') : null))); });
  c.append(el('div',{class:'tw'}, t)); return c;
}

// ---------- ученики по группам: выбрал группу → её дети → добавить из заведённых или нового (без дублей)
const nameTok = n => KZN(n).replace(/[^a-zа-я ]/g, '').split(' ').filter(Boolean);
const tokSim = (x, y) => { if (x === y) return 1; const L = Math.max(x.length, y.length); let d = Array.from({length: x.length + 1}, (_, i) => [i]); for (let j = 1; j <= y.length; j++) d[0][j] = j; for (let i = 1; i <= x.length; i++) for (let j = 1; j <= y.length; j++) d[i][j] = Math.min(d[i-1][j] + 1, d[i][j-1] + 1, d[i-1][j-1] + (x[i-1] === y[j-1] ? 0 : 1)); return 1 - d[x.length][y.length] / L; };
function nameSim(a, b) { const A = nameTok(a), B = nameTok(b); if (!A.length || !B.length) return 0;
  if (A.length === 1 || B.length === 1) { const [o, m] = A.length === 1 ? [A[0], B] : [B[0], A]; return Math.max(...m.map(t => tokSim(o, t))) >= 0.84 ? 0.9 : 0; }
  return Math.max((tokSim(A[0], B[0]) + tokSim(A[1], B[1])) / 2, (tokSim(A[0], B[1]) + tokSim(A[1], B[0])) / 2); }
const similarKids = (name, exceptId) => name.trim().length < 3 ? [] : (S.students || []).filter(x => x.id !== exceptId).map(x => ({ x, v: nameSim(name, x.name) })).filter(m => m.v >= 0.84).sort((a, b) => b.v - a.v).map(m => m.x).slice(0, 5);
const freeGrp = g => /распредел/i.test(g) || g === 'Без группы';
const parentsOf = id => (S.parents || []).filter(p => p.sids.includes(id) && !p.disabled);
let skState = { g: '', src: null, q: '', sel: new Set(), bulk: false, preview: null, newName: '' };
async function moveKids(sids, g) { if (!g) return toast('Выберите группу'); const r = await api('students_move', { sids, group: g }); if (r) { skState.sel = new Set(); skState.q = ''; skState.pick = null; await reload(sids.length === 1 ? `Добавлен в «${g}»` : `Переведено в «${g}»: ${r.moved}`); } }
function groupKidsCard() {
  const c = el('div',{class:'card'}); const gs = groups();
  if (skState.g && !gs.includes(skState.g) && !skState.newGrp) skState.g = '';
  if (DEMO && !skState.g && gs.includes('Демо-группа')) skState.g = 'Демо-группа';
  const gsel = el('select',{class:'in', style:'width:auto;margin:0;font-weight:600;font-size:16px', onchange: e => { if (e.target.value === '__new') { skState.newGrp = true; skState.g = ''; } else { skState.newGrp = false; skState.g = e.target.value; } skState.q = ''; skState.pick = null; skState.preview = null; render(); }},
    el('option',{value:'', selected: !skState.g && !skState.newGrp ? '' : null, disabled:''}, '— выберите группу —'),
    ...gs.map(g => el('option',{value:g, selected: g === skState.g && !skState.newGrp ? '' : null}, `${g} (${kidsOfGrp(g).length})`)), el('option',{value:'__new', selected: skState.newGrp ? '' : null}, '＋ Новая группа…'));
  c.append(el('div',{class:'hdr'}, el('h2',{style:'margin:0'}, 'Ученики группы'), gsel));
  if (!skState.g && !skState.newGrp) { c.append(el('p',{class:'muted', style:'margin:10px 0 0'}, 'Сначала выберите группу — в неё и будут добавляться дети.')); return c; }
  if (skState.newGrp) { const ng = inp({type:'text', value: skState.g, placeholder:'Название новой группы, например 3-1 утро', style:'flex:1;min-width:220px;margin:0'}); ng.addEventListener('change', () => { skState.g = ng.value.trim(); render(); }); c.append(el('div',{class:'hdr', style:'margin-top:8px'}, ng, el('button',{class:'btn sec'}, 'Готово'))); }
  const g = skState.g; if (!g) return c;
  const gr = gGrade(g), backTo = s => { const f = gs.find(x => freeGrp(x) && x !== 'Без группы' && gGrade(x) === gGrade(s.group === g ? g : s.group)); return f || 'Без группы'; };
  const inG = kidsOfGrp(g);
  c.append(el('div',{class:'chips', style:'margin:10px 0'}, ...(inG.length ? inG.map(s => el('span',{class:'chip'}, s.name, parentsOf(s.id).length ? '' : el('span',{class:'muted'}, ' · без родителя'),
    freeGrp(g) ? null : el('button',{class:'chipx', title:'Убрать из группы', onclick: async () => { const to = backTo(s); if (await api('students_move', { sids: [s.id], group: to })) await reload(`${s.name} → ${to}`); }}, '✕'))) : [el('span',{class:'muted small'}, 'В группе пока никого.')])));
  if (skState.bulk) return bulkBox(c, g);
  // одно поле: ищем ребёнка; нашли — «＋ Сюда»; нет — «Создать нового»
  const q = inp({type:'search', value: skState.q, placeholder:'Кого добавить? Начните писать имя', style:'width:100%;margin:0;font-size:16px;padding:12px'}); q.dataset.k = 'skq';
  q.addEventListener('input', () => { skState.q = q.value; skState.pick = null; clearTimeout(skState.t); skState.t = setTimeout(() => { render(); const x = document.querySelector('input[data-k="skq"]'); if (x) { x.focus(); x.setSelectionRange(x.value.length, x.value.length); } }, 300); });
  c.append(el('div',{style:'margin-top:4px'}, q));
  const typed = skState.q.trim().replace(/\s+/g, ' ');
  const sameGr = s => gr && gGrade(s.group) === gr;
  const rowOf = s => { const other = gr && gGrade(s.group) && gGrade(s.group) !== gr && !freeGrp(s.group);
    const info = el('div',null, el('b',null, s.name), el('div',{class:'small muted'}, (freeGrp(s.group) ? 'ждёт группу · ' : 'сейчас в ') + s.group + (parentsOf(s.id).length ? ' · есть родитель' : '')));
    if (other) return el('div',{class:'addrow', style:'opacity:.6'}, info, el('span',{class:'small muted', style:'white-space:nowrap'}, 'другой класс'));
    if (freeGrp(s.group)) return el('div',{class:'addrow'}, info, el('button',{class:'btn', onclick: () => moveKids([s.id], g)}, '＋ Сюда'));
    const bt = el('button',{class:'btn sec'}, '⇢ Перевести сюда');
    bt.onclick = () => { if (bt.dataset.sure) return moveKids([s.id], g); bt.dataset.sure = '1'; bt.className = 'btn'; bt.style.background = '#E8A33D'; bt.textContent = `Убрать из «${s.group}»? Ещё раз`; setTimeout(() => { if (bt.isConnected && bt.dataset.sure) { delete bt.dataset.sure; bt.className = 'btn sec'; bt.style.background = ''; bt.textContent = '⇢ Перевести сюда'; } }, 4000); };
    return el('div',{class:'addrow'}, info, bt); };
  const list = el('div',{class:'addlist'});
  if (!typed) {
    const pool = (S.students || []).filter(s => s.group !== g && freeGrp(s.group) && !s.paused && (!gr || sameGr(s) || s.group === 'Без группы')).sort((a, b) => a.name.localeCompare(b.name));
    if (pool.length) { list.append(el('div',{class:'hdr', style:'margin:10px 0 4px'}, el('b',null, gr ? `Ждут группу (${gr} класс): ${pool.length}` : `Ждут группу: ${pool.length}`), pool.length > 1 ? el('button',{class:'btn sec sm', style:'margin-left:auto', onclick: () => moveKids(pool.map(s => s.id), g)}, `＋ Всех сюда (${pool.length})`) : null)); pool.forEach(s => list.append(rowOf(s))); }
    else list.append(el('p',{class:'muted small', style:'margin:10px 0 0'}, 'Свободных детей нет. Впишите имя ребёнка выше.'));
  } else {
    const nq = normQ(typed);
    const found = (S.students || []).filter(s => s.group !== g && (nameSim(typed, s.name) >= 0.84 || normQ(s.name).includes(nq))).sort((a, b) => (sameGr(b) - sameGr(a)) || (freeGrp(b.group) - freeGrp(a.group)) || a.name.localeCompare(b.name)).slice(0, 8);
    const here = inG.filter(s => nameSim(typed, s.name) >= 0.84 || normQ(s.name).includes(nq));
    if (here.length) list.append(el('p',{class:'small', style:'margin:10px 0 0'}, '✓ Уже в этой группе: ' + here.map(s => s.name).join(', ')));
    if (found.length) { list.append(el('div',{style:'margin:10px 0 4px'}, el('b',null, 'Нашли в кабинете — нажмите, чтобы добавить:'))); found.forEach(s => list.append(rowOf(s))); }
    const two = typed.split(' ').length >= 2 || (DEMO && typed.length >= 2);
    const nb = el('div',{class:'bk', style:'background:#fff;margin-top:10px'});
    if (!two) nb.append(el('p',{class:'small muted', style:'margin:0'}, found.length || here.length ? 'Нет нужного? Впишите имя и фамилию полностью — появится кнопка «Создать нового».' : 'Никого не нашли. Допишите фамилию — появится кнопка «Создать нового».'));
    else if (skState.pick !== typed) { const sim = !DEMO && (found.length || here.length); nb.append(el('button',{class: sim ? 'btn sec' : 'btn', style:'width:100%', onclick: () => { skState.pick = typed; render(); }}, sim ? `Это другой ребёнок — создать «${typed}»` : `＋ Создать нового: «${typed}»`)); }
    else {
      const dfi = el('input',{type:'file', multiple:'', accept:'image/*,.pdf,.doc,.docx,.xls,.xlsx', style:'display:none'});
      const make = async files => { const id = await addStudent(typed, g, true); if (!id) return; let ok = 0;
        if (typeof id === 'number') { if (files.length) { for (const f of files.slice(0, 10)) { try { const d = await fileData(f); if (await api('sfile_upload', {sid: id, ...d, note:'консультация'})) ok++; } catch (e) { toast(String(e.message || e)); } } } else await api('student_diag_none', { id, reason: 'не проходил' }); }
        skState.q = ''; skState.pick = null; await reload(ok ? `«${typed}» добавлен, диагностика загружена` : `«${typed}» добавлен в «${g}»`); };
      dfi.addEventListener('change', () => { if (dfi.files.length) make([...dfi.files]); });
      nb.append(el('b',null, `«${typed}» → «${g}». Есть входная диагностика?`),
        el('div',{class:'hdr', style:'margin-top:8px'}, el('button',{class:'btn', style:'flex:1', onclick: () => dfi.click()}, '📎 Да — прикрепить фото/файл'), el('button',{class:'btn sec', style:'flex:1', onclick: () => make([])}, 'Нет диагностики'), dfi),
        el('p',{class:'small muted', style:'margin:6px 0 0'}, 'Диагностику видят только сотрудники, родитель её не видит.'));
    }
    list.append(nb);
  }
  c.append(list, el('div',{style:'margin-top:10px;text-align:right'}, el('button',{class:'btn sec sm', onclick: () => { skState.bulk = true; render(); }}, '📋 Добавить списком (вставить много имён)')));
  return c;
}
function bulkBox(c, g) {
  const nb = el('div',{class:'bk', style:'background:#fff'});
  nb.append(el('div',{class:'hdr'}, el('b',null, `Список в «${g}»`), el('button',{class:'btn sec sm', style:'margin-left:auto', onclick: () => { skState.bulk = false; skState.preview = null; render(); }}, '← Назад')));
  {
    const ta = el('textarea',{class:'in', rows:5, placeholder:'Каждый ученик с новой строки — имя и фамилия:\nАйдана Сериккызы\nАрсен Болатов'});
    if (skState.bulkText) ta.value = skState.bulkText; ta.addEventListener('input', () => { skState.bulkText = ta.value; skState.preview = null; });
    nb.append(ta, el('div',{class:'hdr'}, el('button',{class:'btn sec', onclick: () => {
      const names = ta.value.split(/\n|;/).map(x => x.replace(/^\s*\d+[.)]\s*/, '').trim().replace(/\s+/g, ' ')).filter(Boolean);
      skState.preview = names.map(n => { const m = similarKids(n); const inG = m[0] && m[0].group === g; return { n, m: m[0] || null, inG, act: inG ? 'skip' : m[0] ? 'move' : n.split(' ').length < 2 ? 'skip' : 'new' }; }); render(); }}, 'Проверить список')));
    if (skState.preview) {
      const t = el('table'); t.append(el('tr',null, el('th',null,'Из списка'), el('th',null,'В кабинете'), el('th',null,'Что сделать')));
      skState.preview.forEach(r => { const sel = el('select',{class:'in', style:'width:auto;margin:0', onchange: e => r.act = e.target.value},
          ...[...(r.m && !r.inG ? [['move', 'перевести существующего']] : []), ['new','завести нового'], ['skip', r.inG ? 'уже в этой группе' : 'пропустить']].map(([v, l]) => el('option',{value:v, selected: r.act === v ? '' : null}, l)));
        t.append(el('tr',null, el('td',null, r.n, r.n.split(' ').length < 2 ? el('div',{class:'small muted'}, 'только имя') : null), el('td',{class:'small'}, r.m ? `${r.m.name} · ${r.m.group}` : '—'), el('td',null, sel))); });
      nb.append(el('div',{class:'tw', style:'margin-top:8px'}, t), el('div',{class:'hdr', style:'margin-top:8px'}, el('button',{class:'btn', style:'margin-left:auto', onclick: async () => {
        const mv = skState.preview.filter(r => r.act === 'move' && r.m).map(r => r.m.id), nw = skState.preview.filter(r => r.act === 'new').map(r => r.n);
        if (mv.length && !(await api('students_move', { sids: mv, group: g }))) return;
        let added = 0; if (nw.length) { const r = await api('student_bulk', { group: g, names: nw }); if (!r) return; added = r.added.length; }
        skState.preview = null; skState.bulkText = ''; await reload(`Переведено: ${mv.length}, новых: ${added}`); }}, `Применить к группе «${g}»`)));
    }
  }
  c.append(nb);
  return c;
}
function movesCard() {
  const m = S.moves || []; if (!m.length) return null;
  const d = el('details',{class:'card'}); d.append(el('summary',{style:'cursor:pointer;font-weight:700'}, `🕘 История переводов (последние ${m.length})`));
  const t = el('table'); t.append(el('tr',null, el('th',null,'Когда'), el('th',null,'Ученик'), el('th',null,'Откуда → куда'), el('th',null,'Кто')));
  m.forEach(x => t.append(el('tr',null, el('td',{class:'small', style:'white-space:nowrap'}, fmtD(String(x.at).slice(0,10)) + ' ' + String(x.at).slice(11,16)), el('td',null, x.name || '—'), el('td',{class:'small'}, `${x.from_grp || '—'} → ${x.to_grp}`), el('td',{class:'small'}, `${x.by_name || '—'}${x.via ? ' · ' + x.via : ''}`))));
  d.append(el('div',{class:'tw', style:'margin-top:8px'}, t)); return d;
}
function dupCard() {
  if (!can('students_manage')) return null;
  const st = S.students || [], pairs = [];
  const grOk = (a, b) => { const x = gGrade(a.group), y = gGrade(b.group); return !x || !y || x === y; };
  for (let i = 0; i < st.length; i++) for (let j = i + 1; j < st.length; j++) { const a = st[i], b = st[j]; if (normQ(a.name) === normQ(b.name) || (grOk(a, b) && nameSim(a.name, b.name) >= 0.84)) {
    const score = x => parentsOf(x.id).length * 10 + nameTok(x.name).length + (hasDiag(x) ? 1 : 0);
    const [keep, drop] = score(a) >= score(b) ? [a, b] : [b, a];
    const grp = freeGrp(keep.group) && !freeGrp(drop.group) ? drop.group : keep.group;
    pairs.push({ keep, drop, grp }); } }
  { const seen = new Set(); const sc = p => (normQ(p.keep.name) === normQ(p.drop.name) ? 2 : 0) + (gGrade(p.keep.group) === gGrade(p.drop.group) ? 1 : 0);
    pairs.sort((x, y) => sc(y) - sc(x)); const out = []; for (const p of pairs) { if (seen.has(p.drop.id)) continue; seen.add(p.drop.id); out.push(p); } pairs.length = 0; pairs.push(...out); }
  if (!pairs.length) return null;
  const c = el('div',{class:'card', style:'border-color:#E8A33D'}); c.append(el('h2',null, `🔁 Похоже на дубли: ${pairs.length}`), el('p',{class:'muted small', style:'margin-top:0'}, 'Одного ребёнка завели дважды. «Объединить» оставит одну карточку — с родителем, оценками, отметками и диагностикой обеих — в указанной группе.'));
  const t = el('table'); t.append(el('tr',null, el('th',null,'Оставить'), el('th',null,'Копия (удалится)'), el('th',null,'Группа'), el('th',null,'')));
  pairs.forEach(p => t.append(el('tr',null, el('td',null, p.keep.name, el('div',{class:'small muted'}, `${p.keep.group}${parentsOf(p.keep.id).length ? ' · есть родитель' : ''}`)), el('td',null, p.drop.name, el('div',{class:'small muted'}, `${p.drop.group}${parentsOf(p.drop.id).length ? ' · есть родитель' : ''}`)),
    el('td',{class:'small'}, p.grp), el('td',null, el('button',{class:'btn sm', onclick: async () => { if (await api('student_merge', { from: p.drop.id, into: p.keep.id, group: p.grp })) await reload(`Объединено: ${p.keep.name} → ${p.grp}`); }}, 'Объединить')))));
  c.append(el('div',{class:'tw'}, t)); return c;
}

// ================= ЖУРНАЛ — главный экран учителя (по образцу журнала Қыдырәлі) =================
const DAYK = ['', 'Дүйсенбі', 'Сейсенбі', 'Сәрсенбі', 'Бейсенбі', 'Жұма', 'Сенбі', 'Жексенбі'];
let jState = { key: null, add: false, msg: false, saved: '' };
const jKey = sl => sl.b.id + '|' + sl.t;
const markOf = (l, sid) => l ? (S.marks || []).find(m => m.lesson_id === l.id && m.student_id === sid) || {} : {};
const noteOf = (l, sid) => l ? (S.comments || []).find(c => c.lesson_id === l.id && c.student_id === sid && c.type === 'note' && c.author_id === S.me.id) : null;
function jSaved(t) { jState.saved = t; const x = document.querySelector('.jsaved'); if (x) x.textContent = t; }
// урок в базе создаётся при первом действии; все неотмеченные дети считаются пришедшими (снять — галочка «Келмеді»)
async function jLesson(sl, date) {
  let l = slotLessonOf(sl, date);
  if (!l) {
    const r = await api('slot_lesson', { date, subj: sl.subj, group: sl.b.grp, time: sl.t }); if (!r) return null;
    l = { id: r.id, date, subj: sl.subj, grp: sl.b.grp, time: sl.t, topic: '', hw: '', vis: true, sids: [], author_id: S.me.id }; (S.lessons = S.lessons || []).unshift(l);
  }
  const un = kidsOfGrp(sl.b.grp).filter(s => !attOf(l, s.id)).map(s => s.id);
  if (un.length && await api('att_mark', { date, subj: sl.subj, group: sl.b.grp, time: sl.t, sids: un, status: 'p' })) l.sids.push(...un);
  return l;
}
function journalTab() {
  const W = el('div',{class:'journal'}), date = dState.date, ro = date > today;
  const admin = S.me.owner || ADMIN_PERMS.some(can);
  const all = slotsOn(date).filter(sl => sl.subj && sl.b.grp), mineAll = all.filter(slotMine);
  const showAll = dState.all == null ? (admin && !mineAll.length) : dState.all;
  const list = showAll ? all : mineAll;
  if (!list.some(sl => jKey(sl) === jState.key)) { const now = new Date().toTimeString().slice(0, 5); const cur = date === today ? list.find(sl => sl.t.split('–')[1] > now) : null; jState.key = (cur || list[0]) ? jKey(cur || list[0]) : null; }
  const sl = list.find(x => jKey(x) === jState.key);
  // 1. уроки дня
  const day = el('div',{class:'card'});
  day.append(el('div',{class:'hdr'}, el('h2',{style:'margin:0'}, `${date === today ? 'Бүгінгі сабақтарым / Мои уроки сегодня' : 'Сабақтар / Уроки'} · ${DAYK[dowOf(date)]}, ${fmtD(date)}`),
    admin || all.length > mineAll.length ? el('div',{class:'seg', style:'margin-left:auto'}, el('button',{class: showAll ? '' : 'on', onclick: () => { dState.all = false; render(); }}, 'Менікі / Мои'), el('button',{class: showAll ? 'on' : '', onclick: () => { dState.all = true; render(); }}, 'Барлығы / Все')) : null));
  const chips = el('div',{class:'jchips'});
  list.forEach(x => { const l = slotLessonOf(x, date), kids = kidsOfGrp(x.b.grp), done = l && kids.length && kids.every(s => attOf(l, s.id));
    chips.append(el('button',{class:'jchip' + (jKey(x) === jState.key ? ' on' : ''), style:`--c:${({ math:'#2F7FD0', eng:'#E08A1E', kaz:'#3E9B4F', rus:'#7C4DDB', nat:'#1F9C8A', sandyq:'#B08F00' })[x.subj] || '#8F8F8F'}`, onclick: () => { jState.key = jKey(x); jState.add = false; jState.msg = false; render(); }},
      el('b',null, `${x.t} · ${x.b.grp}`), el('span',{class:'small muted'}, `${SNAME[x.subj]}${showAll ? ' · ' + (x.acc ? x.acc.name : x.teacher || '') : ''} · ${ro ? kids.length + ' оқушы' : done ? '✓ белгіленді / отмечен' : 'белгіленбеді / не отмечен'}`))); });
  if (!list.length) chips.append(el('p',{class:'muted', style:'margin:0'}, all.length && !showAll ? 'Бұл күні сіздің сабағыңыз жоқ / В этот день ваших уроков нет — нажмите «Барлығы / Все».' : 'Бұл күні сабақ жоқ / В этот день уроков нет.'));
  day.append(chips, el('div',{class:'hdr', style:'margin-top:10px'},
    el('button',{class:'btn sec sm', onclick: () => { dState.date = addDays(date, -1); jState.key = null; render(); }}, '‹ Кеше / Вчера'),
    date !== today ? el('button',{class:'btn sec sm', onclick: () => { dState.date = today; jState.key = null; render(); }}, 'Бүгін / Сегодня') : null,
    el('button',{class:'btn sec sm', onclick: () => { dState.date = addDays(date, 1); jState.key = null; render(); }}, 'Ертең / Завтра ›'),
    el('button',{class:'btn sec sm', style:'margin-left:auto', onclick: () => { dState.view = 'week'; render(); }}, '🗓 Апта кестесі / Расписание недели')));
  W.append(day);
  if (!sl) return W;
  const grp = sl.b.grp, kids = kidsOfGrp(grp), l = slotLessonOf(sl, date), ok = canMark(sl.subj) && !ro;
  // 2. домашка с прошлого урока
  const prev = (S.lessons || []).filter(x => x.grp === grp && x.subj === sl.subj && x.date < date && (x.hw || '').trim()).sort((a, b) => b.date.localeCompare(a.date))[0];
  W.append(el('div',{class:'card jprev'}, el('b',null, 'Тексерілетін үй тапсырмасы / Проверить домашку'),
    prev ? el('span',{class:'muted small'}, ` (${fmtD(prev.date)} күнгі сабақтан / с урока ${fmtD(prev.date)})`) : null,
    el('div',{style:'margin-top:4px;white-space:pre-wrap'}, prev ? prev.hw : 'Өткен сабақта үй тапсырмасы берілмеген / В прошлый раз домашку не задавали')));
  // 3. журнал урока
  const c = el('div',{class:'card jcard'});
  const dIn = el('input',{type:'date', class:'in', value: date, onchange: e => { if (e.target.value) { dState.date = e.target.value; jState.key = null; render(); } }});
  const gSel = el('select',{class:'in', onchange: e => { jState.key = e.target.value; render(); }}, ...list.map(x => el('option',{value: jKey(x), selected: jKey(x) === jState.key ? '' : null}, `${x.b.grp} · ${x.t}${list.filter(y => y.b.grp === x.b.grp).length > 1 ? ' · ' + SNAME[x.subj] : ''}`)));
  const plt = (S.plan || []).filter(p => p.subj === sl.subj && p.grp === grp);
  const topt = () => [...plt.filter(p => !p.done_at || (l && p.title === l.topic)).map(p => ({ v: p.title, hint: 'бағдарламадан / из программы' })), ...topicsFor(sl.subj).map(v => ({ v, hint: '' }))].filter((x, i, a) => x.v && a.findIndex(y => normQ(y.v) === normQ(x.v)) === i);
  const saveTopic = async v => { v = String(v || '').trim(); if (!ok) return; const L = await jLesson(sl, date); if (!L || v === (L.topic || '')) return; const pl = plt.find(p => normQ(p.title) === normQ(v));
    if (await api('lesson_upd', { id: L.id, topic: v, hw: L.hw || '', vis: true, plan_id: pl ? pl.id : null })) { L.topic = v; jSaved('✓ Тақырып сақталды / Тема сохранена'); } };
  const tc = combo({ value: l ? l.topic || '' : '', placeholder: 'Тақырып / Тема урока', options: topt, allowNew: true, newLabel: v => `＋ «${v}»`, onPick: saveTopic, style:'width:100%' });
  tc.input.addEventListener('change', () => saveTopic(tc.input.value)); if (!ok) tc.input.disabled = true;
  const fl = (label, node) => el('label',{class:'jfl'}, el('span',null, label), node);
  c.append(el('div',{class:'jform'},
    fl('Күні / Дата', dIn), fl('Топ / Группа', gSel),
    fl('Пән / Предмет', el('input',{class:'in', value: SNAME[sl.subj], readonly:''})),
    fl('Мұғалім / Учитель', el('input',{class:'in', value: sl.acc ? sl.acc.name : sl.teacher || '—', readonly:''})),
    el('label',{class:'jfl jtopic'}, el('span',null, 'Өтілген тақырып / Тема урока'), tc),
    el('button',{class:'btn jprint', onclick: () => window.print()}, '🖨 Басып шығару / Печать')));
  if (ro) c.append(el('p',{class:'muted small'}, 'Бұл сабақ әлі өткен жоқ — белгілеу сабақ күні ашылады / Урок ещё не прошёл — отмечать можно в день урока.'));
  if (!canMark(sl.subj) && !ro) c.append(el('p',{class:'muted small'}, 'Бұл сіздің пәніңіз емес — тек қарауға / Это не ваш предмет — только просмотр.'));
  // таблица
  const tb = el('div',{class:'jt'});
  tb.append(el('div',{class:'jr jh'}, el('span',null,'№'), el('span',null,'Оқушының аты-жөні / Ученик'), el('span',null,'Үй тапсырмасы / Домашка'), el('span',null,'Белсенділігі / Активность'), el('span',null,'Келмеді / Не был'), el('span',null,'Ескерту / Заметка')));
  const num = (s, k, v, dis) => { const i = el('input',{class:'jsc', inputmode:'numeric', maxlength:'2', value: v ?? '', disabled: dis ? '' : null, placeholder:'–'});
    i.addEventListener('input', () => { i.value = i.value.replace(/\D/g, '').slice(0, 2); });
    i.addEventListener('change', async () => { const n = i.value === '' ? null : Math.max(1, Math.min(10, +i.value)); i.value = n ?? ''; const L = await jLesson(sl, date); if (!L) return;
      if (await api('lesson_mark', { lesson_id: L.id, sid: s.id, [k]: n })) { const m = (S.marks = S.marks || []).find(x => x.lesson_id === L.id && x.student_id === s.id); if (m) m[k] = n; else S.marks.push({ lesson_id: L.id, student_id: s.id, hw: null, act: null, [k]: n }); jSaved('✓ Сақталды / Сохранено'); } });
    return el('span',{class:'jnum'}, i, el('span',{class:'muted'}, '/10')); };
  if (!kids.length) tb.append(el('p',{class:'muted', style:'padding:12px'}, 'Бұл топта оқушы жоқ / В группе нет учеников.'));
  kids.forEach((s, i) => {
    const st = attOf(l, s.id), ab = st === 'a', m = markOf(l, s.id), nt = noteOf(l, s.id);
    const cb = el('input',{type:'checkbox', checked: ab ? '' : null, disabled: ok ? null : ''});
    cb.addEventListener('change', async () => { const L = await jLesson(sl, date); if (!L) return; await markAtt(sl, date, [s.id], cb.checked ? 'a' : 'p'); jSaved(cb.checked ? `${s.name} — келмеді / не был` : `${s.name} — келді / был`); });
    const note = el('input',{class:'in jnote', value: nt ? nt.text : '', placeholder:'Ата-анаға көрінеді / Видит родитель', disabled: ok ? null : ''});
    note.addEventListener('change', async () => { const L = await jLesson(sl, date); if (!L) return; const r = await api('lesson_note', { lesson_id: L.id, sid: s.id, text: note.value });
      if (r) { S.comments = (S.comments || []).filter(c => !(c.lesson_id === L.id && c.student_id === s.id && c.type === 'note' && c.author_id === S.me.id)); if (r.id) S.comments.unshift({ id: r.id, student_id: s.id, type: 'note', text: note.value.trim(), vis: 'parent', date, lesson_id: L.id, author_id: S.me.id, author: S.me.name, read: 0 }); jSaved('✓ Ескерту сақталды / Заметка сохранена'); } });
    tb.append(el('div',{class:'jr' + (ab ? ' jab' : '')}, el('span',{class:'jn muted'}, i + 1), el('span',{class:'jname'}, s.name),
      el('span',{class:'jhw'}, el('i',{class:'jl'}, 'ҮТ / ДЗ'), num(s, 'hw', m.hw, !ok || ab)), el('span',{class:'jac'}, el('i',{class:'jl'}, 'Белсенді / Актив'), num(s, 'act', m.act, !ok || ab)),
      el('label',{class:'jabs'}, cb, el('i',{class:'jl'}, 'Келмеді / Не был')), el('span',{class:'jnt'}, note)));
  });
  c.append(tb);
  if (canMark(sl.subj) || can('students_manage')) {
    c.append(el('button',{class:'btn sec', style:'margin-top:10px', onclick: () => { jState.add = !jState.add; taState = { q: '', pick: null, sure: null }; render(); }}, jState.add ? '✕ Жабу / Закрыть' : '＋ Топқа оқушы қосу / Добавить ученика в группу'));
    if (jState.add) c.append(teacherAddPanel(sl, date));
  }
  const hw = el('input',{class:'in', value: l ? l.hw || '' : '', placeholder:'Мысалы: 45-бет, 3–7 есептер / Например: стр. 45, №3–7', disabled: ok ? null : ''});
  hw.addEventListener('change', async () => { const L = await jLesson(sl, date); if (!L) return; if (await api('lesson_upd', { id: L.id, topic: L.topic || '', hw: hw.value, vis: true })) { L.hw = hw.value; jSaved('✓ Үй тапсырмасы сақталды / Домашка сохранена'); } });
  c.append(el('label',{class:'jfl', style:'margin-top:14px'}, el('span',null, 'Берілетін үй тапсырмасы — келесі сабақта шығады / Домашка — появится на следующем уроке'), hw));
  // файлы к домашке: фото страницы, PDF, Word — родитель скачает у себя в кабинете
  { const fs = l ? (S.files || []).filter(f => f.lesson_id === l.id && f.kind === 'lesson') : [];
    const fi = el('input',{type:'file', multiple:'', accept:'image/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt', style:'display:none'});
    fi.addEventListener('change', async () => { if (!fi.files.length) return; const L = await jLesson(sl, date); if (!L) return; let n = 0; toast('Жүктелуде… / Загружаем…');
      for (const f of [...fi.files].slice(0, 10)) { try { const d = await fileData(f); if (await api('file_upload', { kind:'lesson', lesson_id: L.id, ...d })) n++; } catch (e) { toast(String(e.message || e)); } }
      await load(); render(); if (n) toast(`📎 ${n} файл тіркелді / прикреплено`); });
    const del = f => el('button',{class:'x', title:'Өшіру / Удалить', onclick: async (e) => { const b = e.currentTarget; if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'өшіру? / удалить?'; return; } if (await api('file_del', { id: f.id })) { await load(); render(); } }}, '×');
    c.append(el('div',{class:'hdr jfiles', style:'margin-top:8px'}, ...fs.map(f => el('span',{class:'chip'}, fileLink(f), ok ? del(f) : null)),
      ok ? el('button',{class:'btn sec sm', onclick: () => fi.click()}, '📎 Файл тіркеу / Прикрепить файл') : null, fi),
      ok ? el('p',{class:'muted small', style:'margin:4px 0 0'}, 'Фото, PDF, Word, Excel — 5 МБ-қа дейін. Ата-ана өз кабинетінен жүктеп алады / До 5 МБ. Родитель скачает в своём кабинете.') : null); }
  const present = l ? kids.filter(s => attOf(l, s.id) !== 'a').length : kids.length;
  c.append(el('div',{class:'hdr jfoot'},
    el('span',{class:'jsaved small', style:'color:#3E7B2C'}, jState.saved || '✓ Өзі сақталады / Сохраняется само'),
    el('span',{class:'small muted'}, `келді / пришли ${present} / ${kids.length}`),
    l ? el('button',{class:'btn sec sm', style:'margin-left:auto', onclick: () => { dState.open = l.id; render(); scrollTo({ top: 0 }); }}, '📎 Файлдар, пікірлер / Файлы, комментарии') : null,
    ok && l ? el('button',{class:'btn', onclick: () => { jState.msg = !jState.msg; render(); }}, '📲 Ата-аналарға WhatsApp / Родителям') : null));
  W.append(c);
  if (jState.msg && l && ok) W.append(lessonMsgCard(l));
  if (can('qtests_write') || can('scores_edit')) W.append(el('div',{class:'hdr', style:'margin-top:4px'},
    can('qtests_write') ? el('button',{class:'btn sec sm', onclick: () => goTeacher('qtest', grp)}, '📷 Тест / Тест по вопросам') : null,
    can('scores_edit') ? el('button',{class:'btn sec sm', onclick: () => goTeacher('test', grp)}, '🧮 Айлық балл / Баллы за месяц') : null));
  return W;
}

// учитель добавляет ребёнка в группу прямо из журнала (2 нажатия)
let taState = { q: '', pick: null, sure: null };
function teacherAddPanel(sl, date) {
  const g = sl.b.grp, gr = gGrade(g), box = el('div',{class:'bk', style:'margin-top:10px'});
  const free = x => /распредел/i.test(x) || x === 'Без группы';
  const done = async (ids, msg) => { taState = { q: '', pick: null, sure: null }; jState.add = false; await load(); if (date <= today && ids.length) await jLesson(sl, date); render(); toast(msg); };
  const add = async (s) => { const r = await api('group_add', { group: g, sids: [s.id] }); if (r) await done(r.ids || [], `${s.name} → ${g}`); };
  box.append(el('b',null, `«${g}» тобына оқушы қосу / Добавить ученика в группу`),
    el('p',{class:'muted small', style:'margin:4px 0 8px'}, 'Атын жазыңыз — бар болса, тізімнен таңдаңыз. Жоқ болса — жаңасын қосасыз. / Начните писать имя: если ребёнок уже есть — выберите, если нет — добавьте нового.'));
  const q = inp({type:'search', value: taState.q, placeholder:'Оқушының аты / Имя ребёнка', style:'width:100%;margin:0;font-size:16px;padding:12px'}); q.dataset.k = 'taq';
  q.addEventListener('input', () => { taState.q = q.value; taState.pick = null; clearTimeout(taState.t); taState.t = setTimeout(() => { render(); const x = document.querySelector('input[data-k="taq"]'); if (x) { x.focus(); x.setSelectionRange(x.value.length, x.value.length); } }, 300); });
  box.append(q);
  const typed = taState.q.trim().replace(/\s+/g, ' '), list = el('div',{class:'addlist'});
  const row = s => { const other = gr && gGrade(s.group) && gGrade(s.group) !== gr && !free(s.group);
    const info = el('div',null, el('b',null, s.name), el('div',{class:'small muted'}, free(s.group) ? 'топсыз / ждёт группу' : `қазір / сейчас: ${s.group}`));
    if (other) return el('div',{class:'addrow', style:'opacity:.6'}, info, el('span',{class:'small muted'}, 'басқа сынып / другой класс'));
    if (free(s.group)) return el('div',{class:'addrow'}, info, el('button',{class:'btn', onclick: () => add(s)}, '＋ Қосу / Добавить'));
    const sure = taState.sure === s.id;
    return el('div',{class:'addrow'}, info, el('button',{class: sure ? 'btn' : 'btn sec', style: sure ? 'background:#E8A33D' : '', onclick: () => { if (sure) return add(s); taState.sure = s.id; render(); }}, sure ? `«${s.group}»-дан алу? Тағы басыңыз / Ещё раз` : '⇢ Ауыстыру / Перевести')); };
  if (!typed) {
    const pool = (S.students || []).filter(s => !s.paused && s.group !== g && free(s.group) && (!gr || gGrade(s.group) === gr || s.group === 'Без группы')).sort((a, b) => a.name.localeCompare(b.name));
    if (pool.length) { list.append(el('div',{class:'small', style:'margin:10px 0 2px'}, el('b',null, `Топ күтіп тұр / Ждут группу${gr ? ` (${gr} сынып)` : ''}: ${pool.length}`))); pool.forEach(s => list.append(row(s))); }
  } else {
    const nq = normQ(typed);
    const found = (S.students || []).filter(s => s.group !== g && (nameSim(typed, s.name) >= 0.84 || normQ(s.name).includes(nq))).sort((a, b) => (free(b.group) - free(a.group)) || a.name.localeCompare(b.name)).slice(0, 8);
    const here = kidsOfGrp(g).filter(s => nameSim(typed, s.name) >= 0.84 || normQ(s.name).includes(nq));
    if (here.length) list.append(el('p',{class:'small', style:'margin:10px 0 0'}, '✓ Бұл топта бар / Уже в группе: ' + here.map(s => s.name).join(', ')));
    found.forEach(s => list.append(row(s)));
    if (typed.split(' ').length < 2) list.append(el('p',{class:'small muted', style:'margin:10px 0 0'}, 'Жаңа оқушы үшін аты мен тегін толық жазыңыз / Для нового ученика впишите имя и фамилию.'));
    else list.append(el('button',{class: found.length || here.length ? 'btn sec' : 'btn', style:'width:100%;margin-top:10px', onclick: async () => {
      const r = await api('group_add', { group: g, name: typed }); if (!r) return;
      if (r.dup) return toast(r.dup.archived ? `«${typed}» архивте бар — әкімшіге айтыңыз / В архиве — скажите администратору` : `«${typed}» бар: ${r.dup.group} / Уже есть в ${r.dup.group}`);
      await done(r.ids || [], `«${typed}» қосылды / добавлен в «${g}»`); }}, found.length || here.length ? `Бұл басқа бала — жаңа «${typed}» қосу / Это другой ребёнок — добавить` : `＋ Жаңа оқушы / Новый ученик: «${typed}»`));
  }
  box.append(list); return box;
}


// ================= ЗИМНИЙ ИНТЕНСИВ: заявки с лендинга, группы, WhatsApp =================
let cmp = { view: 'list', q: '', g: '', st: '', add: null, edit: null };
const CAMP_ST = { new: ['Новая','p-warn'], invited: ['Приглашён','p-g'], joined: ['В WhatsApp-группе','p-ok'], declined: ['Отказ','p-bad'] };
const campLangN = l => l === 'kz' ? 'Қазақша' : l === 'ru' ? 'Русский' : '—';
const campWhen = iso => { const d = new Date(Date.parse(iso) + 5 * 3600e3).toISOString(); return `${d.slice(8,10)}.${d.slice(5,7)} ${d.slice(11,16)}`; };
const campIn = g => S.camp.leads.filter(l => l.group_id === g.id && l.status !== 'declined');
const campG = id => S.camp.groups.find(g => g.id === id);
async function campSet(id, patch, msg) { const r = await api('camp_lead_save', { id, ...patch }); if (r) await reload(msg); else render(); }
function campText(l, g) {
  return `Сәлеметсіз бе! ${l.name} Zerdeli қысқы математика интенсивіне жазылды ✅\n📍 Гагарин көшесі, 93\n📅 28, 29, 30 желтоқсан және 4–8 қаңтар${g.time ? `\n⏰ ${g.time}` : ''}\nТоптың чаты: ${g.wa}\nСілтемені басып, чатқа қосылыңыз. Келе алмасаңыз, жазып жіберіңіз: орынды басқа балаға береміз.\n\n` +
    `Здравствуйте! ${l.name}: запись на зимний интенсив по математике в Zerdeli ✅\n📍 ул. Гагарина, 93\n📅 28, 29, 30 декабря и 4–8 января${g.time ? `\n⏰ ${g.time}` : ''}\nЧат группы: ${g.wa}\nНажмите на ссылку и вступите в чат. Если не сможете прийти, напишите нам: отдадим место другому ребёнку.`;
}
function campInvite(l) {
  const g = campG(l.group_id); if (!g) return toast('Сначала выберите группу');
  if (!g.wa) { cmp.view = 'groups'; cmp.edit = g.id; render(); return toast('Вставьте ссылку на WhatsApp-группу'); }
  const o = el('div',{class:'ov'}); const close = () => o.remove();
  o.append(el('div',{class:'card', style:'max-width:480px;width:100%;max-height:90vh;overflow:auto'}, el('h3',null, `Приглашение: ${l.name}`), el('p',{class:'small', style:'white-space:pre-wrap;background:#F6F6F2;border-radius:10px;padding:10px'}, campText(l, g)),
    el('div',{class:'hdr'}, el('button',{class:'btn sec', onclick: close}, 'Закрыть'), el('a',{class:'btn', style:'margin-left:auto', target:'_blank', rel:'noopener', href:`https://wa.me/7${normPh(l.phone)}?text=${encodeURIComponent(campText(l, g))}`, onclick: () => { close(); if (l.status !== 'joined') campSet(l.id, { status: 'invited' }); }}, '📲 Открыть WhatsApp'))));
  o.addEventListener('click', e => { if (e.target === o) close(); }); document.body.append(o);
}
function campFile(name, type, text) { const a = el('a',{href: URL.createObjectURL(new Blob([text], { type })), download: name}); document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); }
function campCsv(ls) {
  const q = v => { let x = String(v ?? ''); if (/^[=+\-@]/.test(x) && !/^\+7[\d ]+$/.test(x)) x = "'" + x; return '"' + x.replace(/"/g, '""') + '"'; };
  campFile('intensiv.csv', 'text/csv;charset=utf-8', '\uFEFF' + [['Заявка','Ребёнок','Телефон','Класс','Язык','Группа','Статус','Заметка'], ...ls.map(l => [campWhen(l.created), l.name, l.phone, l.grade, campLangN(l.lang), (campG(l.group_id) || {}).name || '', CAMP_ST[l.status][0], l.note])].map(r => r.map(q).join(';')).join('\r\n'));
}
function campVcf(g) { const e = x => String(x).replace(/([\\,;])/g, '\\$1').replace(/\n/g, ' ');
  campFile(`intensiv-${g.grade}-${g.lang}.vcf`, 'text/vcard;charset=utf-8', campIn(g).filter(l => normPh(l.phone).length === 10).map(l => `BEGIN:VCARD\r\nVERSION:3.0\r\nFN:Интенсив ${g.grade} ${g.lang.toUpperCase()} ${e(l.name)}\r\nN:${e(l.name)};Интенсив ${g.grade} ${g.lang.toUpperCase()};;;\r\nTEL;TYPE=CELL:+7${normPh(l.phone)}\r\nEND:VCARD`).join('\r\n')); }
function campTab() {
  const W = el('div'), L = S.camp.leads, act = L.filter(l => l.status !== 'declined');
  const k = el('div',{class:'grid g4'});
  [['Записались', act.length, `отказались: ${L.length - act.length}`], ['Без группы', act.filter(l => !l.group_id).length, 'нужно распределить'], ['В WhatsApp-группе', L.filter(l => l.status === 'joined').length, `ещё не приглашены: ${L.filter(l => l.status === 'new').length}`]]
    .forEach(([l,v,s]) => k.append(el('div',{class:'card kpi'}, el('div',{class:'l'},l), el('div',{class:'v'},v), el('div',{class:'s'},s))));
  W.append(k);
  const sub = el('div',{class:'tabs subtabs'}); [['list','📋 Кто записался'],['groups','👥 Группы и WhatsApp']].forEach(([v,t]) => sub.append(el('button',{class: cmp.view === v ? 'on' : '', onclick: () => { cmp.view = v; render(); }}, t)));
  W.append(sub, cmp.view === 'list' ? campList() : campGroups()); return W;
}
function campList() {
  const c = el('div',{class:'card'}), body = el('div');
  const vis = () => S.camp.leads.filter(l => (!cmp.q || normQ(l.name + ' ' + l.phone + ' ' + normPh(l.phone)).includes(normQ(cmp.q))) && (!cmp.g || (cmp.g === '0' ? !l.group_id : l.group_id === +cmp.g)) && (!cmp.st || l.status === cmp.st));
  const opt = (v, t, cur) => el('option',{value: v, selected: String(v) === String(cur ?? '') ? '' : null}, t);
  const draw = () => {
    const ls = vis(); body.replaceChildren(); if (!ls.length) { body.append(el('p',{class:'muted'}, S.camp.leads.length ? 'Никого не нашли. Измените фильтр.' : 'Заявок пока нет. Они появятся здесь сами, как только родитель заполнит форму на сайте.')); return; }
    const t = el('table'); t.append(el('tr',null, ...['Ребёнок','Телефон','Класс','Группа','Статус',''].map(x => el('th',null,x))));
    ls.forEach(l => {
      const gs = el('select',{class:'in', 'aria-label':'Группа', style: l.group_id ? '' : 'border-color:var(--warn)'}, opt('', '— выбрать —', l.group_id), ...[...S.camp.groups].sort((a, b) => (b.grade === l.grade && b.lang === l.lang) - (a.grade === l.grade && a.lang === l.lang)).map(g => { const n = campIn(g).length; const o = opt(g.id, `${g.name}${g.time ? ' · ' + g.time : ''} (${n}/${g.cap})`, l.group_id); if (n >= g.cap && g.id !== l.group_id) o.disabled = true; return o; }));
      gs.addEventListener('change', () => campSet(l.id, { group_id: gs.value || null }, 'Группа сохранена'));
      const ss = el('select',{class:'in', 'aria-label':'Статус'}, ...Object.entries(CAMP_ST).map(([v,[n]]) => opt(v, n, l.status))); ss.addEventListener('change', () => campSet(l.id, { status: ss.value }, 'Статус сохранён'));
      t.append(el('tr',null, el('td',null, el('b',null,l.name), el('div',{class:'small muted'}, campWhen(l.created) + (l.src === 'admin' ? ' · добавлен вручную' : '')), l.note ? el('div',{class:'small'}, '📝 ' + l.note) : null),
        el('td',{style:'white-space:nowrap'}, el('a',{href:'tel:+7' + normPh(l.phone)}, l.phone)), el('td',{style:'white-space:nowrap'}, `${l.grade || '—'} · ${campLangN(l.lang)}`), el('td',null,gs), el('td',null,ss),
        el('td',{style:'white-space:nowrap'}, l.status !== 'declined' ? el('button',{class:'btn sm', onclick: () => campInvite(l)}, l.invited_at ? '📲 Ещё раз' : '📲 Пригласить') : null, ' ', el('button',{class:'btn sec sm', title:'Заметка', onclick: () => { const n = prompt('Заметка: ' + l.name, l.note); if (n !== null) campSet(l.id, { note: n }, 'Заметка сохранена'); }}, '📝'), ' ',
          el('button',{class:'btn sec sm', title:'Удалить заявку', onclick: async () => { if (confirm(`Удалить заявку «${l.name}» совсем? Если родитель отказался, лучше поставить статус «Отказ».`) && await api('camp_lead_del', { id: l.id })) await reload('Заявка удалена'); }}, '×'))));
    });
    body.append(el('div',{class:'tw'}, t));
  };
  const q = inp({type:'search', placeholder:'Имя или телефон', value: cmp.q, style:'flex:1;min-width:170px;margin:0'}); q.addEventListener('input', () => { cmp.q = q.value; draw(); });
  const fg = el('select',{class:'in','aria-label':'Фильтр по группе'}, opt('', 'Все группы', cmp.g), opt('0', 'Без группы', cmp.g), ...S.camp.groups.map(g => opt(g.id, g.name, cmp.g))); fg.addEventListener('change', () => { cmp.g = fg.value; draw(); });
  const fs = el('select',{class:'in','aria-label':'Фильтр по статусу'}, opt('', 'Любой статус', cmp.st), ...Object.entries(CAMP_ST).map(([v,[n]]) => opt(v, n, cmp.st))); fs.addEventListener('change', () => { cmp.st = fs.value; draw(); });
  c.append(el('div',{class:'hdr', style:'margin-bottom:10px'}, q, fg, fs, el('button',{class:'btn sec', onclick: load}, '↻ Обновить'), el('button',{class:'btn sec', onclick: () => campCsv(vis())}, '⬇ Excel'), el('button',{class:'btn', onclick: () => { cmp.add = cmp.add ? null : { name:'', phone:'', grade:'', lang:'' }; render(); }}, '＋ Добавить')));
  if (cmp.add) { const A = cmp.add, f = (key, x) => { x.addEventListener('input', () => A[key] = x.value); return x; };
    c.append(el('div',{class:'pbox hdr'}, f('name', inp({type:'text', placeholder:'Имя ребёнка', value:A.name, style:'flex:1;min-width:170px;margin:0'})), f('phone', inp({type:'tel', placeholder:'+7 7__ ___ __ __', value:A.phone, style:'width:180px;margin:0'})),
      f('grade', el('select',{class:'in','aria-label':'Класс'}, opt('', 'Класс', A.grade), ...[2,3,4,5].map(n => opt(n, n + ' класс', A.grade)))), f('lang', el('select',{class:'in','aria-label':'Язык'}, opt('', 'Язык', A.lang), opt('kz','Қазақша',A.lang), opt('ru','Русский',A.lang))),
      el('button',{class:'btn', onclick: async () => { if (await api('camp_lead_save', A)) { cmp.add = null; await reload('Добавлен в список'); } }}, 'Сохранить'))); }
  draw(); c.append(body); return c;
}
function campGroups() {
  const W = el('div');
  W.append(el('div',{class:'card'}, el('div',{class:'hdr'}, el('div',{style:'flex:1;min-width:240px'}, el('b',null,'Как собрать WhatsApp-группу'), el('div',{class:'small muted'},'1. Создайте группу в WhatsApp → «Пригласить по ссылке» → скопируйте ссылку и вставьте сюда. 2. Нажимайте «Пригласить по очереди»: родителю откроется готовое сообщение. Или скачайте контакты в телефон и добавьте родителей в группу сами.')),
    el('button',{class:'btn sec', onclick: () => { cmp.edit = 'new'; render(); }}, '＋ Группа'))));
  if (cmp.edit === 'new') W.append(campGroupForm({ name:'', grade:2, lang:'kz', time:'', teacher:'', cap:15, wa:'' }));
  const gr = el('div',{class:'campgrid'});
  S.camp.groups.forEach(g => {
    if (cmp.edit === g.id) { gr.append(campGroupForm(g)); return; }
    const ks = campIn(g), wait = ks.filter(l => l.status === 'new');
    gr.append(el('div',{class:'card', style:'margin:0'}, el('div',{class:'hdr'}, el('h3',{style:'margin:0'}, g.name), el('span',{class:'pill ' + (ks.length >= g.cap ? 'p-bad' : 'p-g'), style:'margin-left:auto'}, `${ks.length} из ${g.cap}`)),
      el('div',{class:'small', style:'margin:6px 0'}, g.time ? '⏰ ' + g.time : el('span',{class:'muted'},'⏰ время не указано'), g.teacher ? ' · 👩‍🏫 ' + g.teacher : ''),
      ks.length ? el('div',{class:'small'}, ...ks.map((l, i) => el('div',null, `${i + 1}. ${l.name} `, el('span',{class:'pill ' + CAMP_ST[l.status][1]}, CAMP_ST[l.status][0])))) : el('div',{class:'small muted'},'Пока никого'),
      el('div',{class:'hdr', style:'margin-top:10px;gap:6px'}, el('button',{class:'btn sec sm', onclick: () => { cmp.edit = g.id; render(); }}, g.wa ? '✏️ Время, места, ссылка' : '✏️ Время и ссылка WhatsApp'),
        g.wa ? el('a',{class:'btn sec sm', href:g.wa, target:'_blank', rel:'noopener'}, '💬 Открыть группу') : null, wait.length ? el('button',{class:'btn sm', onclick: () => campInvite(wait[0])}, `📲 Пригласить по очереди (${wait.length})`) : null,
        ks.length ? el('button',{class:'btn sec sm', onclick: () => campVcf(g)}, '⬇ Контакты в телефон') : null)));
  });
  W.append(gr); return W;
}
function campGroupForm(g) {
  const v = { ...g }, f = (l, key, x) => { x.addEventListener('input', () => v[key] = x.value); return el('label',{class:'small', style:'display:block'}, l, x); };
  const sel = (key, os) => el('select',{class:'in', style:'display:block;margin:0 0 8px;width:100%'}, ...os.map(([o,t]) => el('option',{value:o, selected: String(o) === String(v[key]) ? '' : null}, t)));
  return el('div',{class:'card', style:'margin:0 0 12px;border-color:var(--lime)'}, f('Название','name',inp({type:'text',value:v.name,placeholder:'3 класс · русская, 2 смена'})), g.id ? null : f('Класс','grade',sel('grade',[2,3,4,5].map(n => [n, n + ' класс']))), g.id ? null : f('Язык','lang',sel('lang',[['kz','Қазақша'],['ru','Русский']])),
    f('Время занятий','time',inp({type:'text',value:v.time,placeholder:'10:00–11:00'})), f('Учитель','teacher',inp({type:'text',value:v.teacher})), f('Мест в группе','cap',inp({type:'number',min:1,max:100,value:v.cap})), f('Ссылка на WhatsApp-группу','wa',inp({type:'url',value:v.wa,placeholder:'https://chat.whatsapp.com/…'})),
    el('div',{class:'hdr'}, el('button',{class:'btn sec', onclick: () => { cmp.edit = null; render(); }}, 'Отмена'), g.id && !S.camp.leads.some(l => l.group_id === g.id) ? el('button',{class:'btn sec', onclick: async () => { if (confirm(`Удалить группу «${g.name}»?`) && await api('camp_group_del', { id: g.id })) { cmp.edit = null; await reload('Группа удалена'); } }}, 'Удалить') : null,
      el('button',{class:'btn', style:'margin-left:auto', onclick: async () => { if (await api('camp_group_save', v)) { cmp.edit = null; await reload('Группа сохранена'); } }}, 'Сохранить')));
}
// ================= ПРИХОД И УХОД УЧИТЕЛЕЙ =================
let stm = { date: null, month: null };
const almNow = () => new Date(Date.now() + 5 * 3600e3).toISOString(); // Алматы
const hm = t => t ? +t.slice(0, 2) * 60 + +t.slice(3, 5) : null;
const durT = m => `${Math.floor(m / 60)} ч${m % 60 ? ' ' + (m % 60) + ' мин' : ''}`;
const stPeople = () => (S.staff || []).filter(p => !p.owner && !(((S.roles || []).find(r => r.id === p.role_id) || {}).perms || []).includes('staff_manage')).sort((a, b) => a.name.localeCompare(b.name));
const stRec = (id, d) => S.stime.find(x => x.staff_id === id && x.date === d) || {};
function stPlan(id, date) { const ts = slotsOn(date).filter(x => x.acc && x.acc.id === id).map(x => x.t); if (!ts.length) return null; const e = String(ts[ts.length - 1]).match(/\d{1,2}[:.]\d{2}/g) || []; return { from: tStart(ts[0]), txt: `${String(Math.floor(tStart(ts[0]) / 60)).padStart(2, '0')}:${String(tStart(ts[0]) % 60).padStart(2, '0')}${e[1] ? '–' + e[1].replace('.', ':') : ''}` }; }
async function stSet(id, date, patch, msg) { const r = await api('staff_time_set', { id, date, ...patch }); if (r) await reload(msg); else render(); }
function stimeTab() {
  const W = el('div'), now = almNow(), td = now.slice(0, 10), d = stm.date || td, isT = d === td, P = stPeople();
  const go = x => { stm.date = x >= td ? null : x; render(); };
  const dp = inp({type:'date', value:d, max:td, 'aria-label':'Дата', style:'width:auto;margin:0'}); dp.addEventListener('change', () => { if (dp.value) go(dp.value); });
  const recs = P.map(p => stRec(p.id, d)), inC = recs.filter(r => r.came && !r.gone).length;
  const c = el('div',{class:'card'}, el('div',{class:'hdr'}, el('h2',{style:'margin:0'}, `${DAYL[dowOf(d)]}, ${fmtD(d)}`), el('div',{class:'hdr', style:'margin-left:auto;gap:6px'}, el('button',{class:'btn sec sm','aria-label':'Предыдущий день', onclick: () => go(addDays(d, -1))}, '◀'), dp, el('button',{class:'btn sec sm','aria-label':'Следующий день', disabled: isT ? '' : null, onclick: () => go(addDays(d, 1))}, '▶'), isT ? null : el('button',{class:'btn sec sm', onclick: () => go(td)}, 'Сегодня'))),
    el('div',{class:'small muted', style:'margin:6px 0 10px'}, `Пришли: ${recs.filter(r => r.came).length} из ${P.length}${isT ? ` · сейчас в центре: ${inC}` : ''} · не пришли: ${recs.filter(r => r.absent).length}`));
  if (!P.length) c.append(el('p',{class:'muted'},'Учителей пока нет. Добавьте их в «Управление» → «Сотрудники».'));
  const g = el('div',{class:'stgrid'});
  P.forEach(p => {
    const r = stRec(p.id, d), pl = stPlan(p.id, d), late = r.came && pl ? hm(r.came) - pl.from : 0;
    const time = (key, label, dis) => { const i = inp({type:'time', value: r[key] || '', 'aria-label': `${label}: ${p.name}`, disabled: dis ? '' : null, style:'width:auto;margin:0'}); i.addEventListener('change', () => { if ((r[key] || '') !== i.value) stSet(p.id, d, { [key]: i.value }, 'Сохранено'); }); return i; };
    const cell = (key, label, btn, dis) => el('div',{class:'stc'}, el('div',{class:'small muted'}, label), el('div',{class:'hdr', style:'gap:6px;flex-wrap:nowrap'}, time(key, label, dis), isT && !r[key] && !dis ? el('button',{class:'btn sm', onclick: () => stSet(p.id, d, { [key]: almNow().slice(11, 16) }, `${p.name}: ${btn.toLowerCase()}`)}, btn) : null));
    g.append(el('div',{class:'strow' + (r.absent ? ' st-no' : r.gone ? ' st-out' : r.came ? ' st-in' : '')},
      el('div',{class:'stn'}, el('b',null,p.name), el('div',{class:'small muted'}, pl ? `уроки ${pl.txt}` : 'уроков в расписании нет'), late > 0 ? el('span',{class:'pill p-warn'}, `позже урока на ${late < 60 ? late + ' мин' : durT(late)}`) : null, r.absent ? el('span',{class:'pill p-bad'}, 'не пришёл') : null, r.note ? el('div',{class:'small'}, '📝 ' + r.note) : null),
      cell('came', 'Пришёл', 'Пришёл', false), cell('gone', 'Ушёл', 'Ушёл', !r.came),
      el('div',{class:'stt'}, r.came && r.gone ? durT(hm(r.gone) - hm(r.came)) : ''),
      el('div',{class:'hdr', style:'gap:6px;flex-wrap:nowrap'}, el('button',{class:'btn sec sm', onclick: () => { if (!r.absent && r.came && !confirm(`Убрать время и отметить, что ${p.name} не пришёл?`)) return; stSet(p.id, d, { absent: !r.absent }, 'Сохранено'); }}, r.absent ? 'Отменить' : 'Не пришёл'), el('button',{class:'btn sec sm', title:'Заметка', 'aria-label':'Заметка', onclick: () => { const n = prompt('Заметка: ' + p.name, r.note || ''); if (n !== null) stSet(p.id, d, { note: n }, 'Заметка сохранена'); }}, '📝'))));
  });
  c.append(g); W.append(c, stMonth(td)); return W;
}
function stMonth(td) {
  const ms = [...new Set([td.slice(0, 7), ...S.stime.map(x => x.date.slice(0, 7))])].sort().reverse(); if (!ms.includes(stm.month)) stm.month = ms[0];
  const R = S.stime.filter(x => x.date.startsWith(stm.month)), by = {}; stPeople().forEach(p => by[p.id] = { name: p.name, xs: [] }); R.forEach(x => (by[x.staff_id] = by[x.staff_id] || { name: x.name, xs: [] }).xs.push(x));
  const sel = el('select',{class:'in','aria-label':'Месяц'}, ...ms.map(m => el('option',{value:m, selected: m === stm.month ? '' : null}, MON(m)))); sel.addEventListener('change', () => { stm.month = sel.value; render(); });
  const t = el('table'); t.append(el('tr',null, ...['Учитель','Дней был','Часов','Не пришёл','Без времени ухода'].map(x => el('th',null,x))));
  Object.values(by).sort((a, b) => a.name.localeCompare(b.name)).forEach(({ name, xs }) => { const f = xs.filter(x => x.came && x.gone), open = xs.filter(x => x.came && !x.gone && x.date < td); t.append(el('tr',null, el('td',null,name), el('td',null, xs.filter(x => x.came).length), el('td',null, durT(f.reduce((a, x) => a + hm(x.gone) - hm(x.came), 0))), el('td',null, xs.filter(x => x.absent).length), el('td',null, open.length ? open.map(x => el('button',{class:'btn sec sm', style:'margin:2px', onclick: () => { stm.date = x.date; render(); scrollTo({top:0}); }}, x.date.slice(8) + '.' + x.date.slice(5, 7))) : '—'))); });
  const q = v => { let x = String(v ?? ''); if (/^[=+\-@]/.test(x)) x = "'" + x; return '"' + x.replace(/"/g, '""') + '"'; };
  return el('div',{class:'card'}, el('div',{class:'hdr'}, el('h2',{style:'margin:0'},'Итого за месяц'), sel, el('button',{class:'btn sec', style:'margin-left:auto', onclick: () => campFile(`prihod-${stm.month}.csv`, 'text/csv;charset=utf-8', '\uFEFF' + [['Дата','Учитель','Пришёл','Ушёл','Часов','Не пришёл','Заметка'], ...R.map(x => [fmtD(x.date), x.name, x.came, x.gone, x.came && x.gone ? ((hm(x.gone) - hm(x.came)) / 60).toFixed(2).replace('.', ',') : '', x.absent ? 'да' : '', x.note])].map(r => r.map(q).join(';')).join('\r\n'))}, '⬇ Excel')), el('div',{class:'tw', style:'margin-top:8px'}, t));
}

load();
})();
