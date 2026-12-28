import { getCloudflareContext } from "@opennextjs/cloudflare";

export const SUBJ = ["math", "sandyq", "nat", "eng", "kaz", "rus"] as const;
export const MAX: Record<string, number> = { math: 400, sandyq: 300, nat: 200, eng: 200, kaz: 200, rus: 200 };
export const PERMS: [string, string][] = [
  ["reports_view", "Видеть отчёты: контроль тестов, где отстаём, зона риска"],
  ["month_publish", "Публиковать месяц родителям"],
  ["scores_edit", "Вносить баллы месячного теста"],
  ["scores_edit_published", "Исправлять баллы в опубликованном месяце"],
  ["all_subjects", "Работать по всем предметам (иначе — только по назначенным)"],
  ["comments_write", "Писать комментарии родителям"],
  ["lessons_write", "Отмечать пройденные темы"],
  ["qtests_write", "Тесты по вопросам: создавать, отмечать, показывать родителям"],
  ["parents_manage", "Родители: добавлять, менять, сбрасывать пароль"],
  ["students_manage", "Ученики: добавлять, менять группу, архив"],
  ["staff_manage", "Сотрудники: добавлять и выдавать роли (не выше своих прав)"],
  ["settings_manage", "Настройки: ключ ИИ, импорт данных"],
  ["students_view", "Видеть карточки учеников (дашборд, предметы, темы)"],
  ["ai_hints", "Разбор ИИ по ученику (подсказки учителю и текст родителю)"],
];
const PERM_IDS = PERMS.map(p => p[0]);

type Acc = { id: string; role: string; name: string; phone: string; temp: number; subj: string; pass_hash: string; salt: string; owner: number; onboarded: number; role_id: string | null; perms: string | null; role_name: string | null };
export class HttpError extends Error { constructor(public status: number, msg: string) { super(msg); } }
const fail = (status: number, msg: string): never => { throw new HttpError(status, msg); };

export async function db(): Promise<D1Database> {
  const { env } = await getCloudflareContext({ async: true });
  return (env as unknown as { DB: D1Database }).DB;
}

// ---------- утилиты
export const normPh = (p: unknown) => String(p ?? "").replace(/\D/g, "").replace(/^8/, "7").slice(-10);
export const fmtPh = (n: string) => "+7 " + n.replace(/(\d{3})(\d{3})(\d{2})(\d{2})/, "$1 $2 $3 $4");
const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");
const rnd = (n: number) => { const a = new Uint8Array(n); crypto.getRandomValues(a); return a; };
export const tmpPass = () => { const al = "abcdefghjkmnpqrstuvwxyz23456789"; return "Z" + [...rnd(6)].map(x => al[x % al.length]).join(""); };
const nowIso = () => new Date().toISOString();
// журнал переводов: читаем старые группы, пишем строку на каждого, у кого группа реально меняется
async function logMoves(D: D1Database, M: Acc, sids: number[], to: string, via: string) {
  if (!sids.length) return;
  try {
    const rows = (await D.prepare(`SELECT id, grp FROM students WHERE id IN (${sids.map(() => "?").join(",")})`).bind(...sids).all()).results as any[];
    const ch = rows.filter(r => r.grp !== to); if (!ch.length) return;
    await D.batch(ch.map(r => D.prepare("INSERT INTO student_moves (student_id, from_grp, to_grp, by_id, by_name, via, at) VALUES (?, ?, ?, ?, ?, ?, ?)").bind(r.id, r.grp, to, M.id, M.name, via, nowIso())));
  } catch (e) { console.log("logMoves failed", String(e)); }
}
const today = () => new Date(Date.now() + 5 * 3600e3).toISOString().slice(0, 10); // Алматы UTC+5

async function hashPass(pass: string, saltHex: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pass), "PBKDF2", false, ["deriveBits"]);
  const salt = new Uint8Array(saltHex.match(/../g)!.map(h => parseInt(h, 16)));
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: 60000 }, key, 256);
  return hex(bits);
}
async function makeHash(pass: string) { const salt = hex(rnd(16)); return { salt, pass_hash: await hashPass(pass, salt) }; }
function safeEq(a: string, b: string) { if (a.length !== b.length) return false; let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; }
const goodPass = (p: string) => typeof p === "string" && p.length >= 6 && p.length <= 64 && /[a-zа-яё]/i.test(p) && /\d/.test(p);

// ---------- сессии
export const COOKIE = "zk_session";
// в базе хранится только SHA-256 токена: утечка базы не даёт войти чужими сессиями
export async function tokHash(t: string) { return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t))); }
export async function sessionAcc(D: D1Database, token: string | undefined): Promise<Acc | null> {
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return null;
  const th = await tokHash(token);
  const r = await D.prepare("SELECT a.*, r.perms AS perms, r.name AS role_name FROM sessions s JOIN accounts a ON a.id = s.account_id LEFT JOIN roles r ON r.id = a.role_id WHERE s.token = ? AND s.expires > ?").bind(th, nowIso()).first<Acc>();
  if (r && r.role !== "parent") { try { await addScheduleSubj(D, r); } catch (e) { console.log("addScheduleSubj failed", String(e)); } }
  return r ?? null;
}
// Учитель может вести в расписании и другой предмет (Ұлжан: русский, но в орыс тобы — қазақ тілі).
// Право на предмет = предметы из карточки сотрудника + предметы уроков, где в расписании стоит его имя.
const KZS = (x: string) => String(x || "").toLowerCase().replace(/ё/g, "е").replace(/\s+/g, " ").trim().replace(/ә/g, "а").replace(/ғ/g, "г").replace(/қ/g, "к").replace(/ң/g, "н").replace(/ө/g, "о").replace(/[ұү]/g, "у").replace(/һ/g, "х").replace(/і/g, "и");
const SUBJW_S: [string, string[]][] = [["math", ["матем"]], ["eng", ["агылш", "англ"]], ["kaz", ["казак", "казах"]], ["rus", ["орыс", "рус"]], ["nat", ["жаратылыс", "естеств"]], ["sandyq", ["сандык", "логик", "количеств"]]];
const subjOfS = (t: string) => { const n = KZS(t); const f = SUBJW_S.find(([, ps]) => ps.some(p => n.startsWith(p))); return f ? f[0] : null; };
async function addScheduleSubj(D: D1Database, me: Acc) {
  const g = await D.prepare("SELECT data FROM schedule WHERE key = 'grid'").first<{ data: string }>();
  if (!g) { const m0 = new Set<string>(JSON.parse(me.subj || "[]")); if (m0.has("math")) { m0.add("sandyq"); me.subj = JSON.stringify([...m0]); } return; }
  const staff = ((await D.prepare("SELECT id, name FROM accounts WHERE role != 'parent'").all()).results as { id: string; name: string }[]).map(x => ({ id: x.id, w: KZS(x.name).split(" ") }));
  const who = (tok: string) => { const k = KZS(tok).split(" ")[0]; if (!k) return null; return staff.find(x => x.w.some(w => w === k)) || staff.find(x => x.w.some(w => w.length > 3 && (w.startsWith(k) || k.startsWith(w)))) || null; };
  const mine = new Set<string>(JSON.parse(me.subj || "[]"));
  for (const b of (JSON.parse(g.data).blocks || [])) for (const v of Object.values(b.cells || {}) as string[]) {
    const text = String(v || "").trim(); if (!text) continue;
    const lines = text.split("\n").map(x => x.trim()).filter(Boolean);
    const par = (text.match(/\(([^)]+)\)/) || [])[1];
    const sj = subjOfS(lines[0].replace(/\(.*$/, "").trim() || lines[0]);
    const tch = (par || (lines[1] && !subjOfS(lines[1]) ? lines[1] : "") || "").trim();
    if (sj && tch && who(tch)?.id === me.id) mine.add(sj);
  }
  // Сандық сипаттама (количественные характеристики) в месячном тесте проверяют учителя математики
  if (mine.has("math")) mine.add("sandyq");
  me.subj = JSON.stringify([...mine]);
}

// ---------- состояние для клиента (строго по роли)
const permsOf = (me: Acc | null): string[] => !me || me.role === "parent" ? [] : me.owner ? PERM_IDS : JSON.parse(me.perms || "[]");
export const can = (me: Acc | null, p: string) => permsOf(me).includes(p);
export async function state(D: D1Database, me: Acc | null) {
  const hasAdmin = !!(await D.prepare("SELECT 1 FROM accounts WHERE role='admin' LIMIT 1").first());
  if (!me) return { me: null, needSetup: !hasAdmin };
  const meOut = { id: me.id, role: me.role, name: me.name, phone: me.phone, temp: !!me.temp, subj: JSON.parse(me.subj || "[]"), owner: !!me.owner, roleName: me.role === "parent" ? "Родитель" : me.owner ? "Главный администратор" : (me.role_name || "Сотрудник"), perms: permsOf(me) };
  if (me.temp) return { me: meOut };
  const months = (await D.prepare("SELECT month, published FROM months ORDER BY month").all()).results as { month: string; published: number }[];
  const pub = new Set(months.filter(m => m.published).map(m => m.month));

  // обучение обязательно только учителям; администраторы (ученики/родители/сотрудники) сразу видят настоящий кабинет, обучение — по кнопке 🎓
  if (me.role !== "parent" && !me.owner && !me.onboarded && !(can(me, "students_manage") || can(me, "parents_manage") || can(me, "staff_manage"))) return { me: { ...meOut, needOnboarding: true } };
  const sch = await D.prepare("SELECT name, data, updated FROM schedule WHERE key = 'main'").first<{ name: string; data: string; updated: string }>();
  const schedule = sch ? { name: sch.name, updated: sch.updated, sheets: JSON.parse(sch.data) } : null;
  const gr = await D.prepare("SELECT data, updated FROM schedule WHERE key = 'grid'").first<{ data: string; updated: string }>();
  const grid = gr ? { updated: gr.updated, ...JSON.parse(gr.data) } : null;
  if (me.role === "parent") {
    const kids = (await D.prepare("SELECT s.id, s.name, s.grp, s.weak FROM students s JOIN parent_kids pk ON pk.student_id = s.id WHERE pk.parent_id = ? AND s.archived = 0").bind(me.id).all()).results as any[];
    const ids = kids.map(k => k.id);
    const hist = ids.length ? (await D.prepare(`SELECT DISTINCT student_id, month, grp FROM scores WHERE grp IS NOT NULL AND student_id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all()).results as { student_id: number; month: string; grp: string }[] : [];
    const grps = [...new Set([...kids.map(k => k.grp), ...hist.map(h => h.grp)])];
    const ph = (a: unknown[]) => a.map(() => "?").join(",") || "NULL";
    const scores = ids.length ? (await D.prepare(`SELECT student_id, month, subj, val FROM scores WHERE student_id IN (${ph(ids)})`).bind(...ids).all()).results as any[] : [];
    // среднее по группе — только агрегат, без чужих имён
    const avg = grps.length ? (await D.prepare(`SELECT t.grp, t.month, AVG(t.total) AS a FROM (SELECT student_id, month, MAX(grp) AS grp, SUM(val) AS total, COUNT(val) AS n FROM scores GROUP BY student_id, month) t WHERE t.grp IN (${ph(grps)}) AND t.n = 6 GROUP BY t.grp, t.month`).bind(...grps).all()).results as any[] : [];
    const comments = ids.length ? (await D.prepare(`SELECT c.id, c.student_id, c.type, c.text, c.date, c.read, c.lesson_id, a.name AS author FROM comments c LEFT JOIN accounts a ON a.id = c.author_id WHERE c.vis = 'parent' AND c.student_id IN (${ph(ids)}) ORDER BY c.date DESC, c.id DESC`).bind(...ids).all()).results : [];
    // уроки: урок группы с темой — или любой урок, где ребёнка отметили / поставили балл (учителя часто не пишут тему)
    const lessons = ids.length ? (await D.prepare(`SELECT id, date, time, subj, grp, topic, hw, plan_id FROM lessons WHERE vis = 1 AND ((topic != '' AND grp IN (${ph(grps)})) OR id IN (SELECT lesson_id FROM lesson_att WHERE student_id IN (${ph(ids)})) OR id IN (SELECT lesson_id FROM lesson_abs WHERE student_id IN (${ph(ids)})) OR id IN (SELECT lesson_id FROM lesson_marks WHERE student_id IN (${ph(ids)}))) ORDER BY date DESC, time DESC LIMIT 300`).bind(...grps, ...ids, ...ids, ...ids).all()).results as any[] : [];
    const att = lessons.length && ids.length ? (await D.prepare(`SELECT lesson_id, student_id FROM lesson_att WHERE lesson_id IN (${ph(lessons)}) AND student_id IN (${ph(ids)})`).bind(...lessons.map(l => l.id), ...ids).all()).results as any[] : [];
    const abs = lessons.length && ids.length ? (await D.prepare(`SELECT lesson_id, student_id FROM lesson_abs WHERE lesson_id IN (${ph(lessons)}) AND student_id IN (${ph(ids)})`).bind(...lessons.map(l => l.id), ...ids).all()).results as any[] : [];
    const plan = grps.length ? (await D.prepare(`SELECT id, subj, grp, ord, title, done_at FROM plan_topics WHERE grp IN (${ph(grps)}) ORDER BY subj, ord, id`).bind(...grps).all()).results as any[] : [];
    const lmarks = lessons.length && ids.length ? (await D.prepare(`SELECT lesson_id, student_id, hw, act FROM lesson_marks WHERE lesson_id IN (${ph(lessons)}) AND student_id IN (${ph(ids)})`).bind(...lessons.map(l => l.id), ...ids).all()).results as any[] : [];
    const lfiles = lessons.length ? (await D.prepare(`SELECT id, kind, lesson_id, student_id, name, mime, size, created FROM files WHERE lesson_id IN (${ph(lessons)}) AND kind = 'lesson'`).bind(...lessons.map(l => l.id)).all()).results as any[] : [];
    const stp = ids.length ? (await D.prepare(`SELECT st.student_id, st.plan_id, st.lesson_id, st.pct, st.date, p.title, p.subj, p.grp FROM student_topics st JOIN plan_topics p ON p.id = st.plan_id WHERE st.student_id IN (${ph(ids)})`).bind(...ids).all()).results as any[] : [];
    const ts = ids.length ? (await D.prepare(`SELECT t.student_id, t.subj, t.month, t.source, t.topic, t.pct, t.n, t.ok FROM topic_scores t JOIN months mo ON mo.month = t.month AND mo.published = 1 WHERE t.student_id IN (${ph(ids)})`).bind(...ids).all()).results as any[] : [];
    const savg = grps.length ? (await D.prepare(`SELECT sc.grp, sc.month, sc.subj, AVG(sc.val) AS a FROM scores sc WHERE sc.grp IN (${ph(grps)}) GROUP BY sc.grp, sc.month, sc.subj`).bind(...grps).all()).results as any[] : [];
    const qt = ids.length ? (await D.prepare(`SELECT q.id, q.subj, q.title, q.month, q.kind, q.date, q.topics, q.fix, m.student_id, m.marks FROM qtests q JOIN qmarks m ON m.qtest_id = q.id WHERE q.published = 1 AND m.student_id IN (${ph(ids)})`).bind(...ids).all()).results as any[] : [];
    return {
      schedule, grid: grid ? { ...grid, blocks: (grid.blocks || []).filter((b: any) => b.grp && grps.includes(b.grp)) } : null,
      me: meOut, months,
      kids: kids.map(k => ({ id: k.id, name: k.name, group: k.grp, weak: JSON.parse(k.weak), mgrp: Object.fromEntries(hist.filter(h => h.student_id === k.id).map(h => [h.month, h.grp])),
        months: Object.fromEntries([...pub].map(m => [m, SUBJ.map(sj => { const r = scores.find(x => x.student_id === k.id && x.month === m && x.subj === sj); return r ? r.val : null; })]).filter(([, v]) => (v as any[]).some(x => x != null))),
        lessons: lessons.filter(l => (l.grp === k.grp && l.topic) || att.some(a => a.lesson_id === l.id && a.student_id === k.id) || abs.some(a => a.lesson_id === l.id && a.student_id === k.id) || lmarks.some(a => a.lesson_id === l.id && a.student_id === k.id)).map(l => { const mk = lmarks.find(x => x.lesson_id === l.id && x.student_id === k.id);
          const was = att.some(a => a.lesson_id === l.id && a.student_id === k.id), ab = abs.some(a => a.lesson_id === l.id && a.student_id === k.id);
          return { ...l, was, st: was ? "p" : ab ? "a" : null, hwMark: mk?.hw ?? null, actMark: mk?.act ?? null,
            files: lfiles.filter(f => f.lesson_id === l.id && f.kind === 'lesson') }; }),
        plan: plan.filter(p => p.grp === k.grp),
        stopics: stp.filter(x => x.student_id === k.id).map(({ student_id, ...x }) => x),
        qtests: qt.filter(q => q.student_id === k.id).map(q => ({ id: q.id, subj: q.subj, title: q.title, month: q.month, topics: JSON.parse(q.topics), fix: JSON.parse(q.fix), marks: q.marks })),
        topicScores: ts.filter(t => t.student_id === k.id).map(({ student_id, ...t }) => t),
        comments: (comments as any[]).filter(c => c.student_id === k.id) })),
      groupSubjAvg: savg.filter(a => pub.has(a.month)).map(a => ({ group: a.grp, month: a.month, subj: a.subj, avg: Math.round(a.a) })),
      groupAvg: avg.filter(a => pub.has(a.month)).map(a => ({ group: a.grp, month: a.month, avg: Math.round(a.a) })),
    };
  }

  // сотрудники
  const students = (await D.prepare("SELECT id, name, grp, weak, paused, pause_reason, paused_at, added_at, diag_none FROM students WHERE archived = 0 ORDER BY grp, name").all()).results as any[];
  const scores = (await D.prepare("SELECT student_id, month, subj, val, grp FROM scores").all()).results as any[];
  const comments = (await D.prepare("SELECT c.*, a.name AS author FROM comments c LEFT JOIN accounts a ON a.id = c.author_id ORDER BY c.date DESC, c.id DESC").all()).results;
  const lessons = (await D.prepare("SELECT l.*, (SELECT json_group_array(student_id) FROM lesson_att WHERE lesson_id = l.id) AS sids FROM lessons l ORDER BY date DESC").all()).results as any[];
  const qtests = (await D.prepare("SELECT * FROM qtests ORDER BY id").all()).results as any[];
  const qm = (await D.prepare("SELECT * FROM qmarks").all()).results as any[];
  const staff = (await D.prepare("SELECT a.id, a.role_id, a.owner, a.onboarded, a.onb_step, a.onb_at, r.name AS role_name, a.name, a.subj, a.last_login, a.temp" + (can(me, "staff_manage") ? ", a.phone" : "") + " FROM accounts a LEFT JOIN roles r ON r.id = a.role_id WHERE a.role != 'parent' ORDER BY a.owner DESC, r.sort, a.name").all()).results as any[];
  const out: any = {
    me: meOut, months,
    students: students.map(s => ({ id: s.id, name: s.name, group: s.grp, weak: JSON.parse(s.weak), paused: !!s.paused, pauseReason: s.pause_reason, pausedAt: s.paused_at, addedAt: s.added_at, diagNone: s.diag_none || null,
      mgrp: Object.fromEntries(scores.filter(x => x.student_id === s.id && x.grp).map(x => [x.month, x.grp])),
      months: Object.fromEntries(months.map(m => [m.month, SUBJ.map(sj => { const r = scores.find(x => x.student_id === s.id && x.month === m.month && x.subj === sj); return r ? r.val : null; })])) })),
    comments, staff: staff.map(s => ({ ...s, subj: JSON.parse(s.subj) })),
    lessons: lessons.map(l => ({ ...l, sids: JSON.parse(l.sids || "[]"), vis: !!l.vis })),
    qtests: qtests.map(q => ({ ...q, topics: JSON.parse(q.topics), fix: JSON.parse(q.fix), published: !!q.published, marks: Object.fromEntries(qm.filter(m => m.qtest_id === q.id).map(m => [m.student_id, m.marks])) })),
  };
  out.schedule = schedule; out.grid = grid;
  out.abs = (await D.prepare("SELECT lesson_id, student_id FROM lesson_abs").all()).results;
  out.sfiles = (await D.prepare("SELECT id, student_id, kind, name, mime, size, note, created FROM student_files ORDER BY created").all()).results;
  out.stopics = (await D.prepare("SELECT st.student_id, st.plan_id, st.lesson_id, st.pct, st.date, p.title, p.subj, p.grp FROM student_topics st JOIN plan_topics p ON p.id = st.plan_id").all()).results;
  out.plan = (await D.prepare("SELECT id, subj, grp, ord, title, done_at FROM plan_topics ORDER BY subj, grp, ord, id").all()).results;
  out.marks = (await D.prepare("SELECT lesson_id, student_id, hw, act FROM lesson_marks").all()).results;
  out.files = (await D.prepare("SELECT id, kind, lesson_id, student_id, name, mime, size, created FROM files ORDER BY created").all()).results;
  if (can(me, "students_view")) {
    out.topicScores = (await D.prepare("SELECT student_id, subj, month, source, topic, pct, n, ok FROM topic_scores").all()).results;
  }
  if (can(me, "staff_manage") || me.owner) {
    out.roles = ((await D.prepare("SELECT id, name, perms, sort, (SELECT COUNT(*) FROM accounts WHERE role_id = roles.id) AS used FROM roles ORDER BY sort, name").all()).results as any[]).map(r => ({ ...r, perms: JSON.parse(r.perms) }));
    out.permList = PERMS;
  }
  if (can(me, "reports_view") || can(me, "students_manage")) {
    out.churn = (await D.prepare("SELECT id, name, grp AS 'group', left_at, left_reason, left_zone, left_called FROM students WHERE archived = 1 AND left_at IS NOT NULL ORDER BY left_at DESC").all()).results;
  }
  if (can(me, "students_manage")) {
    try { out.moves = (await D.prepare("SELECT m.student_id, s.name, m.from_grp, m.to_grp, m.by_name, m.via, m.at FROM student_moves m LEFT JOIN students s ON s.id = m.student_id ORDER BY m.id DESC LIMIT 40").all()).results; } catch { out.moves = []; }
    out.archived = (await D.prepare("SELECT s.id, s.name, s.grp AS 'group', s.left_at, s.left_reason, (SELECT COUNT(*) FROM parent_kids pk WHERE pk.student_id = s.id) AS parents FROM students s WHERE s.archived = 1 ORDER BY s.left_at DESC").all()).results;
  }
  if (can(me, "parents_manage")) {
    const parents = (await D.prepare("SELECT a.id, a.name, a.phone, a.temp, a.disabled, a.last_login, (SELECT json_group_array(student_id) FROM parent_kids WHERE parent_id = a.id) AS sids FROM accounts a WHERE a.role = 'parent' ORDER BY a.name").all()).results as any[];
    out.parents = parents.map(p => ({ ...p, sids: JSON.parse(p.sids || "[]") }));
  }
  if (can(me, "staff_manage")) {
    // текущий и два прошлых месяца
    try { out.stime = (await D.prepare("SELECT * FROM staff_time WHERE date >= date(?, 'start of month', '-2 months') ORDER BY date").bind(today()).all()).results; } catch (e) { console.log("staff_time state failed", String(e)); }
  }
  if (campCan(me)) {
    try {
      out.camp = { groups: (await D.prepare("SELECT * FROM camp_groups ORDER BY grade, lang, id").all()).results, leads: (await D.prepare("SELECT id, name, phone, grade, lang, group_id, status, note, invited_at, src, created FROM camp_leads ORDER BY created DESC, id DESC").all()).results };
    } catch (e) { console.log("camp state failed", String(e)); }
  }
  if (can(me, "settings_manage")) {
    const k = await D.prepare("SELECT value FROM settings WHERE key = 'gemini_key'").first<{ value: string }>();
    const md = await D.prepare("SELECT value FROM settings WHERE key = 'gemini_model'").first<{ value: string }>();
    const bk = await D.prepare("SELECT value FROM settings WHERE key = 'backup_last'").first<{ value: string }>();
    out.settings = { backupLast: bk?.value || null, geminiSet: !!k, geminiModel: md?.value || "gemini-3.5-flash" };
  }
  return out;
}

// ---------- действия
const isStaff = (me: Acc | null) => !!me && me.role !== "parent" && !me.temp;
const need = (c: unknown, msg = "Нет доступа") => { if (!c) fail(403, msg); };
const canSubj = (me: Acc, sj: string) => can(me, "all_subjects") || (JSON.parse(me.subj || "[]") as string[]).includes(sj);

export async function act(D: D1Database, me: Acc | null, a: any, setCookie: (v: string, maxAge: number) => void): Promise<any> {
  const t = a?.action;
  switch (t) {
    case "setup": {
      if (await D.prepare("SELECT 1 FROM accounts WHERE role='admin' LIMIT 1").first()) fail(403, "Администратор уже создан");
      const n = normPh(a.phone); if (n.length !== 10) fail(400, "Номер: 10 цифр после +7");
      if (!goodPass(a.pass)) fail(400, "Пароль: от 6 символов, буквы и цифры");
      const h = await makeHash(a.pass);
      await D.prepare("INSERT INTO accounts (id, role, name, phone, pass_hash, salt, temp, owner, role_id) VALUES (?, 'admin', ?, ?, ?, ?, 0, 1, 'r_branch')").bind("a" + hex(rnd(6)), String(a.name || "Администратор").slice(0, 80), fmtPh(n), h.pass_hash, h.salt).run();
      return { ok: true };
    }
    case "login": {
      const n = normPh(a.phone); if (n.length !== 10) fail(400, "Введите номер полностью");
      // защита от перебора паролей по многим номерам с одного адреса: 20 ошибок за 15 минут
      const ipKey = "ip:" + String(a._ip || "?").slice(0, 64);
      const fi = await D.prepare("SELECT count, until FROM login_fails WHERE phone = ?").bind(ipKey).first<{ count: number; until: string | null }>();
      if (fi?.until && fi.until > nowIso()) fail(429, "Слишком много неудачных попыток с этого устройства. Подождите 15 минут.");
      const f = await D.prepare("SELECT count, until FROM login_fails WHERE phone = ?").bind(n).first<{ count: number; until: string | null }>();
      if (f?.until && f.until > nowIso()) fail(429, "Слишком много попыток. Попробуйте через 15 минут или обратитесь к администратору.");
      const acc = await D.prepare("SELECT * FROM accounts WHERE phone = ?").bind(fmtPh(n)).first<Acc>();
      const ok = acc ? safeEq(await hashPass(String(a.pass || ""), acc.salt), acc.pass_hash) : (await hashPass("x", "00"), false);
      if (!ok) {
        const ci = (fi?.count || 0) + 1;
        await D.prepare("INSERT INTO login_fails (phone, count, until) VALUES (?, ?, ?) ON CONFLICT(phone) DO UPDATE SET count = excluded.count, until = excluded.until").bind(ipKey, ci >= 20 ? 0 : ci, ci >= 20 ? new Date(Date.now() + 15 * 60e3).toISOString() : null).run();
        const c = (f?.count || 0) + 1;
        await D.prepare("INSERT INTO login_fails (phone, count, until) VALUES (?, ?, ?) ON CONFLICT(phone) DO UPDATE SET count = excluded.count, until = excluded.until").bind(n, c >= 5 ? 0 : c, c >= 5 ? new Date(Date.now() + 15 * 60e3).toISOString() : null).run();
        fail(401, c >= 3 && c < 5 ? `Неверный номер или пароль. Осталось попыток: ${5 - c}` : c >= 5 ? "Слишком много попыток. Вход заблокирован на 15 минут." : "Неверный номер или пароль");
      }
      await D.prepare("DELETE FROM login_fails WHERE phone = ?").bind(n).run();
      if ((acc as any).disabled) fail(403, "Доступ закрыт: ребёнок больше не числится в центре. Если это ошибка — обратитесь к администратору Zerdeli.");
      const token = hex(rnd(32));
      await D.batch([
        D.prepare("INSERT INTO sessions (token, account_id, expires) VALUES (?, ?, ?)").bind(await tokHash(token), acc!.id, new Date(Date.now() + 30 * 864e5).toISOString()),
        D.prepare("UPDATE accounts SET last_login = ? WHERE id = ?").bind(today(), acc!.id),
        D.prepare("DELETE FROM sessions WHERE expires < ?").bind(nowIso()),
      ]);
      setCookie(token, 30 * 86400);
      return { ok: true };
    }
    case "logout": { setCookie("", 0); return { ok: true }; }
    case "change_password": {
      need(me, "Войдите заново");
      if (!me!.temp && !safeEq(await hashPass(String(a.old || ""), me!.salt), me!.pass_hash)) fail(400, "Текущий пароль неверный");
      if (!goodPass(a.pass)) fail(400, "Нужно минимум 6 символов: и буквы, и цифры");
      // родитель, заведённый только по номеру, при первом входе пишет своё ФИО
      const nm = String(a.name ?? "").trim().replace(/\s+/g, " ").slice(0, 80);
      if (me!.role === "parent" && /^Родитель:/.test(me!.name)) need(nm.split(" ").length >= 2 && nm.length >= 5 && !/^Родитель:/.test(nm), "Впишите ваше имя и фамилию");
      if (me!.role === "parent" && nm) await D.prepare("UPDATE accounts SET name = ? WHERE id = ?").bind(nm, me!.id).run();
      if (safeEq(await hashPass(a.pass, me!.salt), me!.pass_hash)) fail(400, "Новый пароль совпадает со старым");
      const h = await makeHash(a.pass); const token = hex(rnd(32));
      await D.batch([
        D.prepare("UPDATE accounts SET pass_hash = ?, salt = ?, temp = 0 WHERE id = ?").bind(h.pass_hash, h.salt, me!.id),
        D.prepare("DELETE FROM sessions WHERE account_id = ?").bind(me!.id),
        D.prepare("INSERT INTO sessions (token, account_id, expires) VALUES (?, ?, ?)").bind(await tokHash(token), me!.id, new Date(Date.now() + 30 * 864e5).toISOString()),
      ]);
      setCookie(token, 30 * 86400);
      return { ok: true };
    }
  }
  if (!me || me.temp) fail(401, "Войдите заново");
  const M = me!;

  if (t === "onboard_step") { need(M && M.role !== "parent", "Нет доступа"); const st = Math.max(0, Math.min(50, Number(a.step) || 0)); await D.prepare("UPDATE accounts SET onb_step = ?, onb_at = datetime('now') WHERE id = ?").bind(st, M!.id).run(); return { ok: true }; }
  if (t === "onboard_done") { need(M && M.role !== "parent", "Нет доступа"); await D.prepare("UPDATE accounts SET onboarded = 1 WHERE id = ?").bind(M!.id).run(); return { ok: true }; }
  if (M && M.role !== "parent" && !M.owner && !M.onboarded) fail(403, "Сначала пройдите обучение — оно откроется при входе.");
  switch (t) {
    case "comment_read": {
      need(M.role === "parent");
      need(await D.prepare("SELECT 1 FROM parent_kids WHERE parent_id = ? AND student_id = ?").bind(M.id, a.sid).first());
      await D.prepare("UPDATE comments SET read = 1 WHERE student_id = ? AND vis = 'parent'").bind(a.sid).run();
      return { ok: true };
    }
  }
  need(isStaff(M));
  switch (t) {
    case "score_set": {
      need(SUBJ.includes(a.subj) && /^\d{4}-\d{2}$/.test(a.month), "Неверные данные");
      need(can(M, "scores_edit"), "Нет права вносить баллы");
      need(canSubj(M, a.subj), "Это не ваш предмет");
      need(await D.prepare("SELECT 1 FROM students WHERE id = ? AND archived = 0").bind(a.sid).first(), "Ученик не найден");
      const p = await D.prepare("SELECT published FROM months WHERE month = ?").bind(a.month).first<{ published: number }>();
      if (p?.published && !can(M, "scores_edit_published")) fail(403, "Месяц опубликован — исправления через администратора");
      const v = a.val === null || a.val === "" ? null : Number(a.val);
      if (v !== null && (!Number.isInteger(v) || v < 0 || v > MAX[a.subj])) fail(400, `Максимум по предмету — ${MAX[a.subj]}`);
      const old = await D.prepare("SELECT val FROM scores WHERE student_id = ? AND month = ? AND subj = ?").bind(a.sid, a.month, a.subj).first<{ val: number | null }>();
      await D.batch([
        D.prepare("INSERT OR IGNORE INTO months (month, published) VALUES (?, 0)").bind(a.month),
        D.prepare("INSERT INTO scores (student_id, month, subj, val, by_id, grp) VALUES (?, ?, ?, ?, ?, (SELECT grp FROM students WHERE id = ?)) ON CONFLICT(student_id, month, subj) DO UPDATE SET val = excluded.val, by_id = excluded.by_id, grp = excluded.grp, at = datetime('now')").bind(a.sid, a.month, a.subj, v, M.id, a.sid),
        D.prepare("INSERT INTO score_log (student_id, month, subj, old_val, new_val, by_id) VALUES (?, ?, ?, ?, ?, ?)").bind(a.sid, a.month, a.subj, old?.val ?? null, v, M.id),
      ]);
      return { ok: true };
    }
    case "month_add": { need(can(M, "scores_edit"), "Нет права"); need(/^\d{4}-\d{2}$/.test(a.month)); await D.prepare("INSERT OR IGNORE INTO months (month, published) VALUES (?, 0)").bind(a.month).run(); return { ok: true }; }
    case "comment_add": {
      need(can(M, "comments_write"), "Нет права писать комментарии");
      need(String(a.text || "").trim().length >= 3, "Напишите комментарий");
      need(["praise", "work", "hw", "beh"].includes(a.type) && ["parent", "internal"].includes(a.vis), "Неверные данные");
      need(await D.prepare("SELECT 1 FROM students WHERE id = ? AND archived = 0").bind(a.sid).first(), "Ученик не найден");
      const cd = /^\d{4}-\d{2}-\d{2}$/.test(a.date) && a.date <= today() ? a.date : today();
      const lid = a.lesson_id && await D.prepare("SELECT 1 FROM lessons WHERE id = ?").bind(a.lesson_id).first() ? Number(a.lesson_id) : null;
      await D.prepare("INSERT INTO comments (student_id, author_id, type, text, vis, date, lesson_id) VALUES (?, ?, ?, ?, ?, ?, ?)").bind(a.sid, M.id, a.type, String(a.text).trim().slice(0, 2000), a.vis, cd, lid).run();
      return { ok: true };
    }
    case "ai_review": return aiJob(D, M, () => aiReview(D, M, a));
    case "lesson_add": {
      need(can(M, "lessons_write"), "Нет права отмечать темы");
      need(SUBJ.includes(a.subj) && canSubj(M, a.subj), "Это не ваш предмет");
      need(String(a.topic || "").trim().length >= 2, "Впишите тему");
      const r = await D.prepare("INSERT INTO lessons (date, subj, grp, topic, hw, vis, author_id) VALUES (?, ?, ?, ?, ?, ?, ?)").bind(/^\d{4}-\d{2}-\d{2}$/.test(a.date) ? a.date : today(), a.subj, String(a.group), String(a.topic).trim().slice(0, 200), String(a.hw || "").slice(0, 500), a.vis ? 1 : 0, M.id).run();
      const id = r.meta.last_row_id; const sids = (a.sids || []).map(Number).filter(Number.isInteger);
      if (sids.length) await D.batch(sids.map((s: number) => D.prepare("INSERT OR IGNORE INTO lesson_att (lesson_id, student_id) VALUES (?, ?)").bind(id, s)));
      // если тема есть в программе группы — отмечаем её пройденной и связываем с уроком
      const pt = await D.prepare("SELECT id FROM plan_topics WHERE subj = ? AND grp = ? AND lower(title) = lower(?) ORDER BY done_at IS NOT NULL, ord LIMIT 1").bind(a.subj, String(a.group), String(a.topic).trim()).first<{ id: number }>();
      const pid = a.plan_id ? Number(a.plan_id) : pt?.id;
      if (pid) await D.batch([D.prepare("UPDATE lessons SET plan_id = ? WHERE id = ?").bind(pid, id), D.prepare("UPDATE plan_topics SET done_at = COALESCE(done_at, ?) WHERE id = ? AND subj = ? AND grp = ?").bind(/^\d{4}-\d{2}-\d{2}$/.test(a.date) ? a.date : today(), pid, a.subj, String(a.group))]);
      return { ok: true, id };
    }
    case "plan_parse": need(can(M, "lessons_write"), "Нет права"); return aiJob(D, M, () => planParse(D, M, a));
    case "lesson_msg": {
      const l = await D.prepare("SELECT subj FROM lessons WHERE id = ?").bind(a.id).first<{ subj: string }>(); need(l, "Урок не найден");
      need(can(M, "lessons_write") && canSubj(M, l!.subj), "Это не ваш предмет");
      need(String(a.text || "").trim().length >= 5, "Напишите, что было на уроке и что задано");
      return aiJob(D, M, () => lessonMsg(D, M, a));
    }
    case "plan_add": {
      need(can(M, "lessons_write") && SUBJ.includes(a.subj) && canSubj(M, a.subj), "Нет права на программу этого предмета");
      const grp = String(a.group || "").trim(); need(grp, "Выберите группу");
      const titles = (Array.isArray(a.topics) ? a.topics : []).map((x: unknown) => String(x).trim().slice(0, 200)).filter((x: string) => x.length >= 2).slice(0, 150);
      need(titles.length, "Нет тем для добавления");
      const mx = await D.prepare("SELECT COALESCE(MAX(ord), 0) AS m FROM plan_topics WHERE subj = ? AND grp = ?").bind(a.subj, grp).first<{ m: number }>();
      const res = await D.batch(titles.map((t: string, i: number) => D.prepare("INSERT INTO plan_topics (subj, grp, ord, title) VALUES (?, ?, ?, ?)").bind(a.subj, grp, (mx?.m || 0) + i + 1, t)));
      return { ok: true, added: titles.length, ids: res.map(r => r.meta.last_row_id) };
    }
    case "plan_set": {
      const p = await D.prepare("SELECT subj FROM plan_topics WHERE id = ?").bind(a.id).first<{ subj: string }>(); need(p, "Тема не найдена");
      need(can(M, "lessons_write") && canSubj(M, p!.subj), "Нет права на программу этого предмета");
      if (a.del) await D.batch([D.prepare("DELETE FROM student_topics WHERE plan_id = ?").bind(a.id), D.prepare("DELETE FROM plan_topics WHERE id = ?").bind(a.id)]);
      else if (typeof a.title === "string") { const t = a.title.trim().slice(0, 200); need(t.length >= 2, "Пустая тема"); await D.prepare("UPDATE plan_topics SET title = ? WHERE id = ?").bind(t, a.id).run(); }
      else await D.prepare("UPDATE plan_topics SET done_at = ? WHERE id = ?").bind(a.done ? (/^\d{4}-\d{2}-\d{2}$/.test(a.date) ? a.date : today()) : null, a.id).run();
      return { ok: true };
    }
    case "stopic_set": {
      // какие темы учитель прошёл с конкретным учеником на этом уроке и на сколько процентов
      const l = await D.prepare("SELECT id, subj, date FROM lessons WHERE id = ?").bind(a.lesson_id).first<{ id: number; subj: string; date: string }>(); need(l, "Урок не найден");
      need(can(M, "lessons_write") && canSubj(M, l!.subj), "Это не ваш предмет");
      const pt = await D.prepare("SELECT subj FROM plan_topics WHERE id = ?").bind(a.plan_id).first<{ subj: string }>(); need(pt && pt.subj === l!.subj, "Тема не из этого предмета");
      const sids = (Array.isArray(a.sids) ? a.sids : [a.sid]).map(Number).filter(Number.isInteger).slice(0, 60); need(sids.length, "Выберите ученика");
      const pct = a.pct === null || a.pct === "" ? null : Number(a.pct); if (pct !== null) need(Number.isInteger(pct) && pct >= 1 && pct <= 100, "Процент от 1 до 100");
      await D.batch(sids.map((sid: number) => pct === null
        ? D.prepare("DELETE FROM student_topics WHERE student_id = ? AND plan_id = ? AND lesson_id = ?").bind(sid, a.plan_id, l!.id)
        : D.prepare("INSERT INTO student_topics (student_id, plan_id, lesson_id, pct, date, by_id) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(student_id, plan_id, lesson_id) DO UPDATE SET pct = excluded.pct, by_id = excluded.by_id").bind(sid, a.plan_id, l!.id, pct, l!.date, M.id)));
      return { ok: true };
    }
    case "lesson_mark": {
      const l = await D.prepare("SELECT subj FROM lessons WHERE id = ?").bind(a.lesson_id).first<{ subj: string }>(); need(l, "Урок не найден");
      need(can(M, "lessons_write") && canSubj(M, l!.subj), "Это не ваш предмет");
      need(await D.prepare("SELECT 1 FROM students WHERE id = ?").bind(a.sid).first(), "Ученик не найден");
      if ("present" in a) await D.batch([D.prepare(a.present ? "INSERT OR IGNORE INTO lesson_att (lesson_id, student_id) VALUES (?, ?)" : "DELETE FROM lesson_att WHERE lesson_id = ? AND student_id = ?").bind(a.lesson_id, a.sid),
        D.prepare(a.present ? "DELETE FROM lesson_abs WHERE lesson_id = ? AND student_id = ?" : "INSERT OR IGNORE INTO lesson_abs (lesson_id, student_id) VALUES (?, ?)").bind(a.lesson_id, a.sid)]);
      const v = (x: unknown) => x === null || x === "" ? null : Number.isInteger(Number(x)) && Number(x) >= 1 && Number(x) <= 10 ? Number(x) : (fail(400, "Оценка — от 1 до 10"), null);
      if ("hw" in a || "act" in a) {
        const cur = await D.prepare("SELECT hw, act FROM lesson_marks WHERE lesson_id = ? AND student_id = ?").bind(a.lesson_id, a.sid).first<{ hw: number | null; act: number | null }>();
        const hw = "hw" in a ? v(a.hw) : cur?.hw ?? null, act = "act" in a ? v(a.act) : cur?.act ?? null;
        await D.prepare("INSERT INTO lesson_marks (lesson_id, student_id, hw, act) VALUES (?, ?, ?, ?) ON CONFLICT(lesson_id, student_id) DO UPDATE SET hw = excluded.hw, act = excluded.act").bind(a.lesson_id, a.sid, hw, act).run();
      }
      return { ok: true };
    }
    case "group_add": {
      // Учитель добавляет детей в группу из расписания: свободных своего класса, из соседней группы того же класса или нового ребёнка
      need(can(M, "lessons_write") || can(M, "students_manage"), "Нет права");
      const grp = String(a.group || "").trim();
      const gr0 = await D.prepare("SELECT data FROM schedule WHERE key = 'grid'").first<{ data: string }>();
      const blocks = gr0 ? (JSON.parse(gr0.data).blocks || []) : [];
      need(grp && blocks.some((b: any) => b.grp === grp), "Группа не найдена в расписании");
      const gr = (x: string) => (String(x).match(/\d+/) || [""])[0], free = (x: string) => /распредел/i.test(x) || x === "Без группы";
      if (a.name) {
        const name = String(a.name).trim().replace(/\s+/g, " ").slice(0, 80);
        need(name.split(" ").length >= 2, "Впишите имя и фамилию / Аты мен тегін жазыңыз");
        const dup = await findByName(D, name, 0);
        if (dup) return { ok: false, dup: { id: dup.id, group: dup.grp, archived: !!dup.archived } };
        const r = await D.prepare("INSERT INTO students (name, grp, added_at) VALUES (?, ?, ?)").bind(name, grp, nowIso()).run();
        const id = Number(r.meta.last_row_id);
        try { await D.prepare("INSERT INTO student_moves (student_id, from_grp, to_grp, by_id, by_name, via, at) VALUES (?, NULL, ?, ?, ?, 'новый · учитель', ?)").bind(id, grp, M.id, M.name, nowIso()).run(); } catch {}
        return { ok: true, ids: [id], created: true };
      }
      const sids = (Array.isArray(a.sids) ? a.sids : []).map(Number).filter(Number.isInteger).slice(0, 60); need(sids.length, "Выберите детей");
      const rows = (await D.prepare(`SELECT id, name, grp FROM students WHERE archived = 0 AND id IN (${sids.map(() => "?").join(",")})`).bind(...sids).all()).results as any[];
      const bad = rows.filter(r => gr(r.grp) && gr(grp) && gr(r.grp) !== gr(grp) && !free(r.grp));
      if (bad.length) fail(400, `Басқа сынып / Другой класс: ${bad.map(r => `${r.name} (${r.grp})`).join(", ")}`);
      const ok = rows.filter(r => r.grp !== grp).map(r => Number(r.id)); if (!ok.length) return { ok: true, ids: [] };
      await logMoves(D, M, ok, grp, "учитель");
      await D.batch(ok.map(id => D.prepare("UPDATE students SET grp = ? WHERE id = ?").bind(grp, id)));
      return { ok: true, ids: ok };
    }
    case "lesson_note": {
      // Ескерту в журнале: одна заметка учителя на ребёнка за урок, видна родителю
      const l = await D.prepare("SELECT subj, date FROM lessons WHERE id = ?").bind(a.lesson_id).first<{ subj: string; date: string }>(); need(l, "Урок не найден");
      need(can(M, "lessons_write") && canSubj(M, l!.subj), "Это не ваш предмет");
      need(await D.prepare("SELECT 1 FROM students WHERE id = ?").bind(a.sid).first(), "Ученик не найден");
      const text = String(a.text || "").trim().slice(0, 1000);
      const cur = await D.prepare("SELECT id FROM comments WHERE lesson_id = ? AND student_id = ? AND author_id = ? AND type = 'note'").bind(a.lesson_id, a.sid, M.id).first<{ id: number }>();
      if (!text) { if (cur) await D.prepare("DELETE FROM comments WHERE id = ?").bind(cur.id).run(); return { ok: true, id: null }; }
      if (cur) { await D.prepare("UPDATE comments SET text = ?, read = 0 WHERE id = ?").bind(text, cur.id).run(); return { ok: true, id: cur.id }; }
      const r = await D.prepare("INSERT INTO comments (student_id, author_id, type, text, vis, date, lesson_id) VALUES (?, ?, 'note', ?, 'parent', ?, ?)").bind(a.sid, M.id, text, l!.date, a.lesson_id).run();
      return { ok: true, id: r.meta.last_row_id };
    }
    case "file_upload": return fileUpload(D, M, a);
    case "file_del": return fileDel(D, M, a);
    case "lesson_del": { const all = !!M.owner || can(M, "staff_manage"); await D.prepare("DELETE FROM lessons WHERE id = ?" + (all ? "" : " AND author_id = ?")).bind(...(all ? [a.id] : [a.id, M.id])).run(); return { ok: true }; }
    case "qtest_create": {
      need(can(M, "qtests_write"), "Нет права на тесты по вопросам");
      need(SUBJ.includes(a.subj) && canSubj(M, a.subj), "Это не ваш предмет");
      const tp = (a.topics || []).map((x: unknown) => String(x).slice(0, 200)); need(tp.length >= 3 && tp.length <= 80, "От 3 до 80 вопросов");
      const kind = a.kind === "week" ? "week" : "month";
      const date = kind === "week" && /^\d{4}-\d{2}-\d{2}$/.test(a.date) ? a.date : null; if (kind === "week") need(date, "Укажите дату недельного теста");
      const month = date ? date.slice(0, 7) : /^\d{4}-\d{2}$/.test(a.month) ? a.month : today().slice(0, 7);
      const r = await D.prepare("INSERT INTO qtests (subj, title, month, grp, topics, published, author_id, kind, date) VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?)").bind(a.subj, String(a.title || "Тест").slice(0, 150), month, a.group || null, JSON.stringify(tp), M.id, kind, date).run();
      return { ok: true, id: r.meta.last_row_id };
    }
    case "qmark_set": {
      need(can(M, "qtests_write"), "Нет права на тесты по вопросам");
      const q = await D.prepare("SELECT subj, topics FROM qtests WHERE id = ?").bind(a.qid).first<{ subj: string; topics: string }>(); need(q, "Тест не найден");
      need(canSubj(M, q!.subj), "Это не ваш предмет");
      const n = JSON.parse(q!.topics).length; need(typeof a.marks === "string" && a.marks.length === n && /^[01-]+$/.test(a.marks), "Неверные отметки");
      await D.prepare("INSERT INTO qmarks (qtest_id, student_id, marks) VALUES (?, ?, ?) ON CONFLICT(qtest_id, student_id) DO UPDATE SET marks = excluded.marks").bind(a.qid, a.sid, a.marks).run();
      return { ok: true };
    }
    case "qtest_pub": { need(can(M, "qtests_write"), "Нет права на тесты по вопросам"); const qq = await D.prepare("SELECT subj FROM qtests WHERE id = ?").bind(a.qid).first<{ subj: string }>(); need(!!qq && canSubj(M, qq!.subj), "Это не ваш предмет"); await D.prepare("UPDATE qtests SET published = ? WHERE id = ?").bind(a.pub ? 1 : 0, a.qid).run(); return { ok: true }; }
    case "ocr": need(can(M, "qtests_write"), "Нет права на тесты по вопросам"); return aiJob(D, M, () => ocr(D, a));
    case "qtest_del": {
      const q = await D.prepare("SELECT subj, author_id FROM qtests WHERE id = ?").bind(a.qid).first<{ subj: string; author_id: string }>(); need(q, "Тест не найден");
      need(can(M, "qtests_write") && canSubj(M, q!.subj) && (q!.author_id === M.id || M.owner || can(M, "staff_manage")), "Удалить может автор теста или администратор");
      await D.batch([D.prepare("DELETE FROM qmarks WHERE qtest_id = ?").bind(a.qid), D.prepare("DELETE FROM qtests WHERE id = ?").bind(a.qid)]);
      return { ok: true };
    }
    case "student_diag_none": {
      need(can(M, "students_manage"), "Нет права");
      await D.prepare("UPDATE students SET diag_none = ? WHERE id = ?").bind(a.reason ? String(a.reason).slice(0, 120) : null, a.id).run(); return { ok: true };
    }
    case "student_merge": {
      // Дубль → в основную карточку: переносим всё, что привязано к копии, копию удаляем
      need(can(M, "students_manage"), "Нет права объединять учеников");
      const from = Number(a.from), into = Number(a.into); need(from && into && from !== into, "Выберите двух разных учеников");
      const fs = await D.prepare("SELECT id, grp FROM students WHERE id = ?").bind(from).first<{ id: number; grp: string }>(); const is = await D.prepare("SELECT id FROM students WHERE id = ?").bind(into).first(); need(fs && is, "Ученик не найден");
      const T = ["parent_kids", "scores", "score_log", "lesson_att", "lesson_abs", "lesson_marks", "qmarks", "comments", "topic_scores", "ai_notes", "student_files", "student_topics"];
      const grp = String(a.group || "").trim().slice(0, 80);
      await D.batch([
        ...T.flatMap(t => [D.prepare(`UPDATE OR IGNORE ${t} SET student_id = ? WHERE student_id = ?`).bind(into, from), D.prepare(`DELETE FROM ${t} WHERE student_id = ?`).bind(from)]),
        ...(grp ? [D.prepare("UPDATE students SET grp = ? WHERE id = ?").bind(grp, into)] : []),
        D.prepare("DELETE FROM students WHERE id = ?").bind(from),
      ]);
      return { ok: true };
    }
    case "students_move": {
      need(can(M, "students_manage"), "Нет права менять группы");
      const grp = String(a.group || "").trim().replace(/\s+/g, " ").slice(0, 80); need(grp.length >= 2, "Укажите группу");
      const sids = (Array.isArray(a.sids) ? a.sids : []).map(Number).filter(Number.isInteger).slice(0, 200); need(sids.length, "Выберите учеников");
      const gr = (x: string) => (String(x).match(/\d+/) || [""])[0], free = (x: string) => /распредел/i.test(x) || x === "Без группы";
      if (!a.force && gr(grp)) {
        const rows = (await D.prepare(`SELECT name, grp FROM students WHERE id IN (${sids.map(() => "?").join(",")})`).bind(...sids).all()).results as any[];
        const bad = rows.filter(r => gr(r.grp) && gr(r.grp) !== gr(grp) && !free(r.grp));
        if (bad.length) fail(400, `Это другой класс: ${bad.map(r => `${r.name} (${r.grp})`).join(", ")} — в «${grp}» не переводим`);
      }
      await logMoves(D, M, sids, grp, String(a.via || "перевод").slice(0, 40));
      await D.batch(sids.map((id: number) => D.prepare("UPDATE students SET grp = ? WHERE id = ? AND archived = 0").bind(grp, id)));
      return { ok: true, moved: sids.length };
    }
    case "job_get": {
      const j = await D.prepare("SELECT status, result, error FROM ai_jobs WHERE id = ? AND by_id = ?").bind(String(a.id || ""), M.id).first<{ status: string; result: string | null; error: string | null }>();
      need(j, "Задача не найдена");
      if (j!.status === "run") return { ok: true, status: "run" };
      if (j!.status === "err") fail(400, j!.error || "ИИ не ответил");
      return { ok: true, status: "done", result: JSON.parse(j!.result || "{}") };
    }
  }
  switch (t) {
    case "month_pub": { need(can(M, "month_publish"), "Нет права публиковать"); await D.prepare("INSERT INTO months (month, published) VALUES (?, ?) ON CONFLICT(month) DO UPDATE SET published = excluded.published").bind(a.month, a.pub ? 1 : 0).run(); return { ok: true }; }
    case "account_save": {
      const isParent = a.role === "parent";
      need(can(M, isParent ? "parents_manage" : "staff_manage"), "Нет права управлять " + (isParent ? "родителями" : "сотрудниками"));
      const n = normPh(a.phone); if (n.length !== 10) fail(400, "Номер: 10 цифр после +7");
      const name = String(a.name || "").trim(); if (name.length < 2) fail(400, "Впишите имя");
      const dup = await D.prepare("SELECT id, name FROM accounts WHERE phone = ? AND id != ?").bind(fmtPh(n), a.id || "").first<{ name: string }>();
      if (dup) fail(400, `Этот номер уже есть в системе: ${dup.name}`);
      const subj = JSON.stringify((a.subj || []).filter((x: string) => (SUBJ as readonly string[]).includes(x)));
      let roleId: string | null = null;
      if (!isParent) {
        const r = await D.prepare("SELECT id, perms FROM roles WHERE id = ?").bind(a.role_id).first<{ id: string; perms: string }>(); need(r, "Выберите роль");
        if (!M.owner) { const mine = permsOf(M); need((JSON.parse(r!.perms) as string[]).every(p => mine.includes(p)), "Нельзя выдать роль с правами больше ваших"); }
        roleId = r!.id;
      }
      let pass: string | null = null; let id = a.id;
      if (id) {
        const cur = await D.prepare("SELECT role, owner FROM accounts WHERE id = ?").bind(id).first<{ role: string; owner: number }>(); need(cur, "Не найдено");
        need((cur!.role === "parent") === isParent, "Неверный тип аккаунта");
        if (cur!.owner && !M.owner) fail(403, "Главного администратора может менять только он сам");
        await D.prepare("UPDATE accounts SET name = ?, phone = ?, subj = ?, role_id = COALESCE(?, role_id) WHERE id = ?").bind(name, fmtPh(n), subj, cur!.owner ? null : roleId, id).run();
      } else {
        pass = tmpPass(); const h = await makeHash(pass); id = (isParent ? "p" : "s") + hex(rnd(6));
        await D.prepare("INSERT INTO accounts (id, role, name, phone, pass_hash, salt, temp, subj, role_id) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)").bind(id, isParent ? "parent" : "teacher", name, fmtPh(n), h.pass_hash, h.salt, subj, roleId).run();
      }
      if (isParent) {
        const sids = (a.sids || []).map(Number).filter(Number.isInteger); need(sids.length, "Отметьте хотя бы одного ребёнка");
        await D.prepare("UPDATE accounts SET disabled = 0 WHERE id = ?").bind(id).run();
        await D.batch([D.prepare("DELETE FROM parent_kids WHERE parent_id = ?").bind(id), ...sids.map((s: number) => D.prepare("INSERT OR IGNORE INTO parent_kids (parent_id, student_id) VALUES (?, ?)").bind(id, s))]);
      }
      return { ok: true, id, pass, phone: fmtPh(n) };
    }
    case "account_reset":
    case "account_del": {
      const acc = await D.prepare("SELECT id, phone, role, owner FROM accounts WHERE id = ?").bind(a.id).first<{ id: string; phone: string; role: string; owner: number }>(); need(acc, "Не найдено");
      need(can(M, acc!.role === "parent" ? "parents_manage" : "staff_manage"), "Нет доступа");
      if (a.id === M.id) fail(400, t === "account_reset" ? "Свой пароль меняйте через «🔑 Пароль»" : "Нельзя удалить себя");
      if (acc!.owner) fail(403, "Главного администратора нельзя сбросить или удалить");
      if (t === "account_del") {
        await D.batch([D.prepare("DELETE FROM sessions WHERE account_id = ?").bind(a.id), D.prepare("DELETE FROM parent_kids WHERE parent_id = ?").bind(a.id), D.prepare("DELETE FROM accounts WHERE id = ?").bind(a.id)]);
        return { ok: true };
      }
      const pass = tmpPass(); const h = await makeHash(pass);
      await D.batch([D.prepare("UPDATE accounts SET pass_hash = ?, salt = ?, temp = 1 WHERE id = ?").bind(h.pass_hash, h.salt, a.id), D.prepare("DELETE FROM sessions WHERE account_id = ?").bind(a.id)]);
      return { ok: true, pass, phone: acc!.phone };
    }
    case "onboard_reset": {
      need(can(M, "staff_manage"), "Нет доступа");
      const acc = await D.prepare("SELECT owner, role FROM accounts WHERE id = ?").bind(a.id).first<{ owner: number; role: string }>(); need(acc && acc.role !== "parent" && !acc.owner, "Не найдено");
      await D.prepare("UPDATE accounts SET onboarded = 0 WHERE id = ?").bind(a.id).run(); return { ok: true };
    }
    case "backup_key_new": {
      need(M.owner, "Ключ резервного копирования создаёт только главный администратор");
      const key = hex(rnd(32));
      await D.prepare("INSERT INTO settings (key, value) VALUES ('backup_key_hash', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(await tokHash(key)).run();
      return { ok: true, key };
    }
    case "backup_now": { need(can(M, "settings_manage"), "Нет права на резервную копию"); return backupData(D); }
    case "role_save": {
      need(M.owner, "Роли создаёт только главный администратор");
      const name = String(a.name || "").trim().slice(0, 60); need(name.length >= 2, "Впишите название роли");
      const perms = JSON.stringify((a.perms || []).filter((p: string) => PERM_IDS.includes(p)));
      const dup = await D.prepare("SELECT 1 FROM roles WHERE name = ? AND id != ?").bind(name, a.id || "").first(); if (dup) fail(400, "Роль с таким названием уже есть");
      if (a.id) await D.prepare("UPDATE roles SET name = ?, perms = ? WHERE id = ?").bind(name, perms, a.id).run();
      else await D.prepare("INSERT INTO roles (id, name, perms, sort) VALUES (?, ?, ?, 50)").bind("r" + hex(rnd(5)), name, perms).run();
      return { ok: true };
    }
    case "role_del": {
      need(M.owner, "Роли удаляет только главный администратор");
      const used = await D.prepare("SELECT COUNT(*) AS n FROM accounts WHERE role_id = ?").bind(a.id).first<{ n: number }>();
      if (used && used.n > 0) fail(400, `Роль назначена ${used.n} сотрудникам — сначала смените им роль`);
      await D.prepare("DELETE FROM roles WHERE id = ?").bind(a.id).run(); return { ok: true };
    }
    case "student_save": {
      need(can(M, "students_manage"), "Нет права управлять учениками");
      const name = String(a.name || "").trim().replace(/\s+/g, " ").slice(0, 80), grp = String(a.group || "").trim().replace(/\s+/g, " ").slice(0, 40);
      need(name.length >= 2 && grp.length >= 1, "Имя и группа обязательны");
      if (!a.force) {
        const dup = await findByName(D, name, a.id || 0);
        if (dup) return { ok: false, dup: { id: dup.id, group: dup.grp, archived: !!dup.archived } };
      }
      if (a.id) { await logMoves(D, M, [Number(a.id)], grp, "карточка"); await D.prepare("UPDATE students SET name = ?, grp = ? WHERE id = ?").bind(name, grp, a.id).run(); }
      else { const r = await D.prepare("INSERT INTO students (name, grp, added_at) VALUES (?, ?, ?)").bind(name, grp, nowIso()).run(); return { ok: true, id: r.meta.last_row_id }; }
      return { ok: true, id: a.id };
    }
    case "group_rename": {
      need(can(M, "students_manage"), "Нет права управлять группами");
      const from = String(a.from || "").trim(), to = String(a.to || "").trim().replace(/\s+/g, " ").slice(0, 40);
      need(from && to.length >= 1, "Впишите новое название"); need(from !== to, "Название не изменилось");
      const exists = await D.prepare("SELECT COUNT(*) AS n FROM students WHERE grp = ? AND archived = 0").bind(to).first<{ n: number }>();
      if (exists && exists.n > 0 && !a.merge) return { ok: false, exists: exists.n };
      // переименовываем везде, где хранится группа: ученики, история оценок, уроки, программа, тесты
      await D.batch(["UPDATE students SET grp = ? WHERE grp = ?", "UPDATE scores SET grp = ? WHERE grp = ?", "UPDATE lessons SET grp = ? WHERE grp = ?", "UPDATE plan_topics SET grp = ? WHERE grp = ?", "UPDATE qtests SET grp = ? WHERE grp = ?"].map(q => D.prepare(q).bind(to, from)));
      return { ok: true };
    }
    case "grid_save": {
      need(can(M, "students_manage") || can(M, "settings_manage"), "Нет права менять расписание");
      const tm = (x: unknown) => String(x ?? "").trim().slice(0, 20);
      const blocks = (Array.isArray(a.blocks) ? a.blocks : []).slice(0, 60).map((b: any, i: number) => {
        const times = (Array.isArray(b.times) ? b.times : []).slice(0, 20).map(tm);
        const days = (Array.isArray(b.days) ? b.days : [1, 2, 3, 4, 5, 6]).map(Number).filter((d: number) => d >= 1 && d <= 7).slice(0, 7);
        const cells: Record<string, string> = {};
        for (const [k, v] of Object.entries(b.cells || {})) { const m = /^(\d)\|(\d{1,2})$/.exec(k); const val = String(v ?? "").trim().slice(0, 120); if (m && +m[2] < times.length && val) cells[k] = val; }
        return { id: String(b.id || "b" + i).replace(/[^\w-]/g, "").slice(0, 20) || "b" + i, label: String(b.label || "").trim().slice(0, 120), grp: String(b.grp || "").trim().slice(0, 80), shift: String(b.shift || "").trim().slice(0, 60), days, times, cells };
      }).filter((b: any) => b.times.length);
      const data = JSON.stringify({ blocks }); need(data.length < 400000, "Расписание слишком большое");
      await D.prepare("INSERT INTO schedule (key, name, data, by_id, updated) VALUES ('grid', ?, ?, ?, datetime('now')) ON CONFLICT(key) DO UPDATE SET name = excluded.name, data = excluded.data, by_id = excluded.by_id, updated = excluded.updated").bind(String(a.name || "").slice(0, 120), data, M.id).run();
      return { ok: true };
    }
    case "slot_lesson": return { ok: true, id: await slotLesson(D, M, a) };
    case "slot_claim": {
      // Учитель сам собирает группу на уроке: из нераспределённых детей своего класса — и сразу отметка «был»
      const gr = await D.prepare("SELECT data FROM schedule WHERE key = 'grid'").first<{ data: string }>(); need(gr, "Расписание не загружено");
      const grid = JSON.parse(gr!.data); const b = (grid.blocks || []).find((x: any) => x.id === a.block); need(b, "Строка расписания не найдена");
      const sh = String(b.shift || "").toLowerCase();
      const grp = b.grp || [b.label, /таң|утр/.test(sh) ? "утро" : /түс|обед|кейін/.test(sh) ? "после обеда" : ""].filter(Boolean).join(" · ").slice(0, 80);
      const sids = (Array.isArray(a.sids) ? a.sids : []).map(Number).filter(Number.isInteger).slice(0, 60); need(sids.length, "Отметьте, кто пришёл");
      const id = await slotLesson(D, M, { ...a, group: grp });
      const ok: number[] = [];
      for (const sid of sids) {
        const st = await D.prepare("SELECT grp FROM students WHERE id = ? AND archived = 0").bind(sid).first<{ grp: string }>();
        if (!st || !(st.grp === grp || /распредел/i.test(st.grp) || st.grp === "Без группы")) continue;
        ok.push(sid);
      }
      need(ok.length, "Эти дети уже в других группах — перевести может администратор");
      await logMoves(D, M, ok, grp, "урок");
      await D.batch(ok.flatMap(sid => [D.prepare("UPDATE students SET grp = ? WHERE id = ?").bind(grp, sid), D.prepare("DELETE FROM lesson_abs WHERE lesson_id = ? AND student_id = ?").bind(id, sid), D.prepare("INSERT OR IGNORE INTO lesson_att (lesson_id, student_id) VALUES (?, ?)").bind(id, sid)]));
      if (!b.grp) { b.grp = grp; await D.prepare("UPDATE schedule SET data = ?, updated = datetime('now') WHERE key = 'grid'").bind(JSON.stringify(grid)).run(); }
      return { ok: true, group: grp, moved: ok.length, skipped: sids.length - ok.length, id };
    }
    case "att_mark": {
      const id = await slotLesson(D, M, a);
      const sids = (Array.isArray(a.sids) ? a.sids : [a.sid]).map(Number).filter(Number.isInteger).slice(0, 100); need(sids.length, "Нет учеников");
      const st = a.status === "p" || a.status === "a" ? a.status : null;
      await D.batch(sids.flatMap((sid: number) => [
        D.prepare("DELETE FROM lesson_att WHERE lesson_id = ? AND student_id = ?").bind(id, sid),
        D.prepare("DELETE FROM lesson_abs WHERE lesson_id = ? AND student_id = ?").bind(id, sid),
        ...(st ? [D.prepare(`INSERT OR IGNORE INTO ${st === "p" ? "lesson_att" : "lesson_abs"} (lesson_id, student_id) SELECT ?, id FROM students WHERE id = ?`).bind(id, sid)] : []),
      ]));
      return { ok: true, id };
    }
    case "lesson_upd": {
      const l = await D.prepare("SELECT subj, grp, date FROM lessons WHERE id = ?").bind(a.id).first<{ subj: string; grp: string; date: string }>(); need(l, "Урок не найден");
      need(can(M, "lessons_write") && canSubj(M, l!.subj), "Это не ваш предмет");
      const topic = String(a.topic ?? "").trim().slice(0, 200);
      await D.prepare("UPDATE lessons SET topic = ?, hw = ?, vis = ? WHERE id = ?").bind(topic, String(a.hw ?? "").slice(0, 500), a.vis === false ? 0 : 1, a.id).run();
      if (topic) {
        const pt = await D.prepare("SELECT id FROM plan_topics WHERE subj = ? AND grp = ? AND lower(title) = lower(?) ORDER BY done_at IS NOT NULL, ord LIMIT 1").bind(l!.subj, l!.grp, topic).first<{ id: number }>();
        const pid = a.plan_id ? Number(a.plan_id) : pt?.id;
        if (pid) await D.batch([D.prepare("UPDATE lessons SET plan_id = ? WHERE id = ?").bind(pid, a.id), D.prepare("UPDATE plan_topics SET done_at = COALESCE(done_at, ?) WHERE id = ? AND subj = ? AND grp = ?").bind(l!.date, pid, l!.subj, l!.grp)]);
      }
      return { ok: true };
    }
    case "schedule_save": {
      need(can(M, "students_manage") || can(M, "settings_manage"), "Нет права менять расписание");
      const sheets = (Array.isArray(a.sheets) ? a.sheets : []).slice(0, 10).map((sh: any) => ({
        name: String(sh.name || "Лист").slice(0, 60),
        rows: (Array.isArray(sh.rows) ? sh.rows : []).slice(0, 300).map((r: any) => (Array.isArray(r) ? r : []).slice(0, 40).map((c: unknown) => c == null ? "" : String(c).slice(0, 300))),
        merges: (Array.isArray(sh.merges) ? sh.merges : []).slice(0, 500).filter((m: any) => Array.isArray(m) && m.length === 4 && m.every((x: unknown) => Number.isInteger(x) && (x as number) >= 0)),
      })).filter((sh: any) => sh.rows.length);
      need(sheets.length, "В файле нет данных");
      const data = JSON.stringify(sheets); need(data.length < 1500000, "Расписание слишком большое");
      await D.prepare("INSERT INTO schedule (key, name, data, by_id, updated) VALUES ('main', ?, ?, ?, datetime('now')) ON CONFLICT(key) DO UPDATE SET name = excluded.name, data = excluded.data, by_id = excluded.by_id, updated = excluded.updated").bind(String(a.name || "").slice(0, 120), data, M.id).run();
      return { ok: true };
    }
    case "schedule_del": { need(can(M, "students_manage") || can(M, "settings_manage"), "Нет права"); await D.prepare("DELETE FROM schedule WHERE key = 'main'").run(); return { ok: true }; }
    case "sfile_upload": {
      need(can(M, "students_manage") || can(M, "comments_write"), "Нет права загружать файлы ученика");
      need(await D.prepare("SELECT 1 FROM students WHERE id = ?").bind(a.sid).first(), "Ученик не найден");
      const mime = String(a.mime || ""); need(FILE_TYPES.test(mime), "Можно загрузить фото, PDF, Word, Excel или текст");
      const data = String(a.data || ""); need(/^[A-Za-z0-9+/=]+$/.test(data), "Файл повреждён");
      const size = Math.floor(data.length * 3 / 4); need(size > 0 && size <= FILE_MAX, "Файл больше 5 МБ");
      const n = await D.prepare("SELECT COUNT(*) AS n FROM student_files WHERE student_id = ?").bind(a.sid).first<{ n: number }>(); need((n?.n || 0) < 20, "Не больше 20 файлов на ученика");
      const name = String(a.name || "file").replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").slice(0, 120);
      const id = hex(rnd(12)), parts: string[] = []; for (let i = 0; i < data.length; i += CHUNK) parts.push(data.slice(i, i + CHUNK));
      await D.batch([D.prepare("INSERT INTO student_files (id, student_id, kind, name, mime, size, chunks, note, by_id) VALUES (?, ?, 'diagnostic', ?, ?, ?, ?, ?, ?)").bind(id, a.sid, name, mime, size, parts.length, String(a.note || "").slice(0, 200) || null, M.id),
        ...parts.map((p, i) => D.prepare("INSERT INTO file_chunks (file_id, idx, data) VALUES (?, ?, ?)").bind(id, i, p))]);
      return { ok: true, id };
    }
    case "sfile_del": {
      need(can(M, "students_manage"), "Нет права");
      await D.batch([D.prepare("DELETE FROM file_chunks WHERE file_id = ?").bind(a.id), D.prepare("DELETE FROM student_files WHERE id = ?").bind(a.id)]); return { ok: true };
    }
    case "student_bulk": {
      need(can(M, "students_manage"), "Нет права управлять учениками");
      const grp = String(a.group || "").trim().replace(/\s+/g, " ").slice(0, 40); need(grp.length >= 1, "Укажите группу");
      const names = [...new Set((Array.isArray(a.names) ? a.names : []).map((x: unknown) => String(x).trim().replace(/\s+/g, " ").slice(0, 80)).filter((x: string) => x.length >= 2))].slice(0, 100) as string[];
      need(names.length, "Впишите хотя бы одно имя");
      const added: string[] = [], skipped: { name: string; group: string; archived: boolean }[] = [];
      for (const name of names) {
        const dup = await findByName(D, name, 0);
        if (dup) { skipped.push({ name, group: dup.grp, archived: !!dup.archived }); continue; }
        await D.prepare("INSERT INTO students (name, grp, added_at) VALUES (?, ?, ?)").bind(name, grp, nowIso()).run(); added.push(name);
      }
      return { ok: true, added, skipped };
    }
    case "student_archive": {
      need(can(M, "students_manage"), "Нет права управлять учениками");
      const reason = String(a.reason || "").trim().slice(0, 200); need(reason.length >= 2, "Укажите причину");
      const zone = ["red", "yellow", "green", "none"].includes(a.zone) ? a.zone : null;
      const called = ["yes", "no"].includes(a.called) ? a.called : null;
      if ((zone === "red" || zone === "yellow") && !called) fail(400, "Отметьте, был ли звонок родителю");
      await D.prepare("UPDATE students SET archived = 1, paused = 0, left_at = ?, left_reason = ?, left_zone = ?, left_called = ? WHERE id = ?").bind(nowIso(), reason, zone, called, a.id).run();
      // родители, у которых не осталось ни одного учащегося ребёнка, теряют доступ
      const orphans = (await D.prepare("SELECT a.id, a.name FROM accounts a WHERE a.role = 'parent' AND a.disabled = 0 AND EXISTS (SELECT 1 FROM parent_kids pk WHERE pk.parent_id = a.id AND pk.student_id = ?) AND NOT EXISTS (SELECT 1 FROM parent_kids pk JOIN students s ON s.id = pk.student_id WHERE pk.parent_id = a.id AND s.archived = 0)").bind(a.id).all()).results as { id: string; name: string }[];
      if (orphans.length) await D.batch(orphans.flatMap(o => [D.prepare("UPDATE accounts SET disabled = 1 WHERE id = ?").bind(o.id), D.prepare("DELETE FROM sessions WHERE account_id = ?").bind(o.id)]));
      return { ok: true, closedParents: orphans.map(o => o.name) };
    }
    case "student_restore": {
      need(can(M, "students_manage"), "Нет права управлять учениками");
      const grp = String(a.group || "").trim().slice(0, 40);
      await D.prepare("UPDATE students SET archived = 0, left_at = NULL, left_reason = NULL, left_zone = NULL, left_called = NULL" + (grp ? ", grp = ?" : "") + " WHERE id = ?").bind(...(grp ? [grp, a.id] : [a.id])).run();
      await D.prepare("UPDATE accounts SET disabled = 0 WHERE role = 'parent' AND id IN (SELECT parent_id FROM parent_kids WHERE student_id = ?)").bind(a.id).run();
      return { ok: true };
    }
    case "student_pause": {
      need(can(M, "students_manage"), "Нет права управлять учениками");
      const on = !!a.on, reason = String(a.reason || "").trim().slice(0, 200); if (on) need(reason.length >= 2, "Укажите причину паузы");
      await D.prepare("UPDATE students SET paused = ?, pause_reason = ?, paused_at = ? WHERE id = ? AND archived = 0").bind(on ? 1 : 0, on ? reason : null, on ? nowIso() : null, a.id).run();
      return { ok: true };
    }
    case "student_delete": {
      need(M.owner, "Удалить навсегда может только главный администратор");
      const st = await D.prepare("SELECT name, archived FROM students WHERE id = ?").bind(a.id).first<{ name: string; archived: number }>(); need(st, "Не найдено");
      need(st!.archived, "Сначала исключите ученика — удалить можно только из архива");
      need(nameKey(String(a.confirm || "")) === nameKey(st!.name), "Для подтверждения впишите имя ученика точно");
      const id = a.id;
      await D.batch(["DELETE FROM scores WHERE student_id = ?", "DELETE FROM score_log WHERE student_id = ?", "DELETE FROM comments WHERE student_id = ?", "DELETE FROM qmarks WHERE student_id = ?",
        "DELETE FROM topic_scores WHERE student_id = ?", "DELETE FROM lesson_att WHERE student_id = ?", "DELETE FROM ai_notes WHERE student_id = ?", "DELETE FROM parent_kids WHERE student_id = ?", "DELETE FROM student_topics WHERE student_id = ?", "DELETE FROM file_chunks WHERE file_id IN (SELECT id FROM student_files WHERE student_id = ?)", "DELETE FROM student_files WHERE student_id = ?", "DELETE FROM students WHERE id = ?"].map(q => D.prepare(q).bind(id)));
      return { ok: true };
    }
    case "settings": {
      need(can(M, "settings_manage"), "Нет права менять настройки");
      if (typeof a.geminiKey === "string" && a.geminiKey.trim()) await D.prepare("INSERT INTO settings (key, value) VALUES ('gemini_key', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(a.geminiKey.trim()).run();
      if (typeof a.geminiModel === "string" && /^[a-z0-9.\-]+$/.test(a.geminiModel)) await D.prepare("INSERT INTO settings (key, value) VALUES ('gemini_model', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(a.geminiModel).run();
      return { ok: true };
    }
    case "staff_time_set": {
      need(can(M, "staff_manage"), "Нет права отмечать учителей");
      const date = String(a.date || ""), tm = (v: unknown) => { const x = String(v ?? "").trim(); if (!x) return null; need(/^([01]\d|2[0-3]):[0-5]\d$/.test(x), "Время в формате 09:00"); return x; };
      need(/^\d{4}-\d{2}-\d{2}$/.test(date) && !isNaN(Date.parse(date)), "Неверная дата"); need(date <= today(), "Нельзя отметить будущий день");
      const st = await D.prepare("SELECT name FROM accounts WHERE id = ? AND role != 'parent'").bind(a.id).first<{ name: string }>(); need(st, "Сотрудник не найден");
      const o = (await D.prepare("SELECT came, gone, absent, note FROM staff_time WHERE staff_id = ? AND date = ?").bind(a.id, date).first<{ came: string | null; gone: string | null; absent: number; note: string }>()) || { came: null, gone: null, absent: 0, note: "" };
      if ("came" in a) { o.came = tm(a.came); if (o.came) o.absent = 0; else o.gone = null; }
      if ("gone" in a) { o.gone = tm(a.gone); need(!o.gone || o.came, "Сначала отметьте, во сколько пришёл"); }
      if ("absent" in a) { o.absent = a.absent ? 1 : 0; if (o.absent) { o.came = null; o.gone = null; } }
      if (typeof a.note === "string") o.note = a.note.trim().slice(0, 300);
      need(!o.came || !o.gone || o.gone > o.came, "Время ухода должно быть позже прихода");
      if (!o.came && !o.absent && !o.note) await D.prepare("DELETE FROM staff_time WHERE staff_id = ? AND date = ?").bind(a.id, date).run();
      else await D.prepare("INSERT INTO staff_time (staff_id, name, date, came, gone, absent, note, by_name, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(staff_id, date) DO UPDATE SET name = excluded.name, came = excluded.came, gone = excluded.gone, absent = excluded.absent, note = excluded.note, by_name = excluded.by_name, at = excluded.at").bind(a.id, st!.name, date, o.came, o.gone, o.absent, o.note, M.name, nowIso()).run();
      return { ok: true };
    }
    case "camp_lead_save": case "camp_lead_del": case "camp_group_save": case "camp_group_del": need(campCan(M), "Нет права на раздел «Интенсив»"); return campAct(D, a);
    case "import": need(can(M, "settings_manage"), "Нет права на импорт"); return importData(D, a.data);
  }
  fail(400, "Неизвестное действие");
}

// ---------- импорт (учеников, месячных тестов, тестов по вопросам) — идемпотентно по имени ученика
async function importData(D: D1Database, data: any) {
  need(data && Array.isArray(data.students), "Неверный файл");
  const rep = { students: 0, scores: 0, qtests: 0, topics: 0 };
  for (const s of data.students) {
    let row = await D.prepare("SELECT id FROM students WHERE name = ?").bind(s.name).first<{ id: number }>();
    if (!row) { const r = await D.prepare("INSERT INTO students (name, grp, weak) VALUES (?, ?, ?)").bind(s.name, s.group, JSON.stringify(s.weak || [])).run(); row = { id: r.meta.last_row_id as number }; rep.students++; }
    else await D.prepare("UPDATE students SET grp = ?, weak = ? WHERE id = ?").bind(s.group, JSON.stringify(s.weak || []), row.id).run();
    s._id = row.id;
    const st: D1PreparedStatement[] = [];
    for (const t of s.topics || []) {
      if (!(SUBJ as readonly string[]).includes(t.subj) || !t.topic || !t.month) continue;
      st.push(D.prepare("INSERT OR REPLACE INTO topic_scores (student_id, subj, month, source, topic, pct, n, ok) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").bind(row.id, t.subj, t.month, String(t.source || "Диагностика"), String(t.topic), t.pct ?? null, t.n ?? null, t.ok ?? null));
      st.push(D.prepare("INSERT OR IGNORE INTO months (month, published) VALUES (?, ?)").bind(t.month, data.published?.includes(t.month) ? 1 : 0));
    }
    for (const [m, arr] of Object.entries(s.months || {})) {
      st.push(D.prepare("INSERT OR IGNORE INTO months (month, published) VALUES (?, ?)").bind(m, data.published?.includes(m) ? 1 : 0));
      (arr as (number | null)[]).forEach((v, i) => { if (v != null) { st.push(D.prepare("INSERT INTO scores (student_id, month, subj, val, by_id, grp) VALUES (?, ?, ?, ?, 'import', (SELECT grp FROM students WHERE id = " + Number(row.id) + ")) ON CONFLICT(student_id, month, subj) DO UPDATE SET val = excluded.val").bind(row!.id, m, SUBJ[i], v)); rep.scores++; } });
    }
    rep.topics += (s.topics || []).length;
    if (st.length) await D.batch(st);
  }
  for (const q of data.qtests || []) {
    if (await D.prepare("SELECT 1 FROM qtests WHERE title = ?").bind(q.title).first()) continue;
    const r = await D.prepare("INSERT INTO qtests (subj, title, month, grp, topics, fix, published) VALUES (?, ?, ?, NULL, ?, ?, 1)").bind(q.subj, q.title, q.month, JSON.stringify(q.topics), JSON.stringify(q.fix || {})).run();
    const qid = r.meta.last_row_id;
    const st = Object.entries(q.marks || {}).map(([name, marks]) => { const s = data.students.find((x: any) => x.name === name); return s ? D.prepare("INSERT OR REPLACE INTO qmarks (qtest_id, student_id, marks) VALUES (?, ?, ?)").bind(qid, s._id, marks) : null; }).filter(Boolean) as D1PreparedStatement[];
    if (st.length) await D.batch(st);
    rep.qtests++;
  }
  return { ok: true, report: rep };
}

// ---------- распознавание теста по фото (Gemini)
async function ocr(D: D1Database, a: any) {
  const key = (await D.prepare("SELECT value FROM settings WHERE key = 'gemini_key'").first<{ value: string }>())?.value;
  if (!key) fail(400, "ИИ не подключён: администратор должен вставить ключ Gemini в «Настройках».");
  const model = await fastModel(D);
  const imgs = ((a.images || []).slice(0, 8) as { mime: string; data: string }[]).filter(i => /^(image\/(jpeg|png|webp|heic|heif)|application\/pdf)$/.test(i.mime));
  const text = String(a.text || "").slice(0, 30000);
  need(imgs.length || text.trim(), "Загрузите фото, PDF, Word или Excel с тестом");
  const known = (a.known || []).slice(0, 120).map((x: unknown) => String(x).slice(0, 150));
  const prompt = `Это ${imgs.length ? "фото/PDF страниц" : "текст"} школьного теста (предмет: ${a.subjName || ""}). Найди все вопросы по порядку номеров.
Для каждого вопроса определи тему из школьной программы. Если подходит тема из списка — верни её ТОЧНО как в списке. Если не подходит ни одна — придумай короткое название темы (2–6 слов) на языке теста.
Список известных тем:
${known.map((k: string) => "- " + k).join("\n")}
Ответ строго JSON без пояснений: {"questions":[{"n":1,"topic":"..."}]}` + (text ? "\n\nТекст теста:\n" + text : "");
  const body = { contents: [{ parts: [...imgs.map(i => ({ inline_data: { mime_type: i.mime, data: i.data } })), { text: prompt }] }], generationConfig: { responseMimeType: "application/json", temperature: 0 } };
  const r = await geminiFast(D, key!, model, body);
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok) fail(424, r.status >= 500 ? "Gemini сейчас перегружен у Google — попробуйте через минуту" : "ИИ не ответил: " + (j?.error?.message || r.status));
  const txt = j?.candidates?.[0]?.content?.parts?.map((p: any) => p.text || "").join("") || "";
  let parsed: any; try { parsed = JSON.parse(txt.replace(/^```json|```$/g, "")); } catch { fail(424, "ИИ вернул непонятный ответ, попробуйте фото чётче"); }
  const qs = (parsed.questions || []).sort((x: any, y: any) => x.n - y.n).map((q: any) => String(q.topic || "").slice(0, 150));
  need(qs.length, "ИИ не нашёл вопросов на фото");
  return { ok: true, topics: qs };
}

// ---------- разбор ИИ по ученику и предмету
// В Gemini уходят только обезличенные цифры и названия тем: без имени, группы, телефона и комментариев.
const AI_SCHEMA = {
  type: "OBJECT",
  properties: {
    summary: { type: "STRING" },
    priorities: { type: "ARRAY", items: { type: "OBJECT", properties: { topic: { type: "STRING" }, why: { type: "STRING" }, plan_2weeks: { type: "STRING" }, home_10min: { type: "STRING" } }, required: ["topic", "why", "plan_2weeks", "home_10min"] } },
    teacher_note: { type: "STRING" },
    parent_message_ru: { type: "STRING" },
    parent_message_kz: { type: "STRING" },
  },
  required: ["summary", "priorities", "teacher_note", "parent_message_ru", "parent_message_kz"],
};
// Урок из расписания: один на (дата, группа, предмет, время). Создаётся при первой отметке.
async function slotLesson(D: D1Database, M: Acc, a: any): Promise<number> {
  need(can(M, "lessons_write"), "Нет права отмечать уроки");
  need(SUBJ.includes(a.subj) && canSubj(M, a.subj), "Это не ваш предмет");
  const date = String(a.date || ""); need(/^\d{4}-\d{2}-\d{2}$/.test(date) && date <= today(), "Неверная дата (будущие уроки отмечать нельзя)");
  const grp = String(a.group || "").trim(); need(grp, "Группа не привязана к расписанию");
  const time = String(a.time || "").trim().slice(0, 20); need(time, "Нет времени урока");
  const ex = await D.prepare("SELECT id FROM lessons WHERE date = ? AND grp = ? AND subj = ? AND time = ?").bind(date, grp, a.subj, time).first<{ id: number }>();
  if (ex) return ex.id;
  const r = await D.prepare("INSERT INTO lessons (date, subj, grp, topic, hw, vis, author_id, time) VALUES (?, ?, ?, '', '', 1, ?, ?)").bind(date, a.subj, grp, M.id, time).run();
  return Number(r.meta.last_row_id);
}

const SUBJ_RU: Record<string, string> = { math: "Математика", sandyq: "Сандық сипаттама (логика)", nat: "Жаратылыстану (естествознание)", eng: "Английский язык", kaz: "Казахский язык", rus: "Русский язык" };
const num = (v: unknown, lo = 0, hi = 1500) => { const n = Number(v); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, Math.round(n))) : null; };
const str = (v: unknown, n: number) => String(v ?? "").replace(/[\u0000-\u001f]/g, " ").slice(0, n);
async function sha(t: string) { const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)); return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, "0")).join(""); }
async function aiReview(D: D1Database, M: Acc, a: any) {
  need(can(M, "ai_hints"), "Нет права на разбор ИИ");
  need((SUBJ as readonly string[]).includes(a.subj), "Неверный предмет");
  need(canSubj(M, a.subj), "Разбор ИИ доступен только по вашим предметам");
  const st = await D.prepare("SELECT id FROM students WHERE id = ? AND archived = 0").bind(a.sid).first(); need(st, "Ученик не найден");
  const max = MAX[a.subj];
  // собираем вход только из разрешённых полей
  const inp = {
    subject: SUBJ_RU[a.subj], level: "6 класс, подготовка к поступлению в НИШ (Назарбаев Интеллектуальные школы)", max_score: max,
    months: (Array.isArray(a.months) ? a.months : []).slice(-6).map((m: any) => ({ month: str(m.month, 7), score: num(m.v, 0, max), group_avg: num(m.g, 0, max) })),
    test: str(a.test, 120),
    topics: (Array.isArray(a.topics) ? a.topics : []).slice(0, 40).map((t: any) => ({ topic: str(t.t, 150), pct: num(t.p, 0, 100), correct: num(t.ok, 0, 100), questions: num(t.all, 0, 100), wrong_questions: (Array.isArray(t.wrong) ? t.wrong : []).slice(0, 40).map((x: unknown) => num(x, 0, 200)), group_pct: num(t.g, 0, 100) })),
    methods: Object.fromEntries(Object.entries(a.lib || {}).slice(0, 40).map(([k, v]: any) => [str(k, 150), (Array.isArray(v) ? v : []).slice(0, 3).map((x: unknown) => str(x, 400))])),
  };
  need(inp.topics.length, "По этому предмету ещё нет тем — разбор ИИ появится после теста по вопросам");
  const hash = await sha(JSON.stringify(inp));
  if (!a.refresh) {
    const c = await D.prepare("SELECT json, created FROM ai_notes WHERE student_id = ? AND subj = ? AND input_hash = ? ORDER BY id DESC LIMIT 1").bind(a.sid, a.subj, hash).first<{ json: string; created: string }>();
    if (c) return { ok: true, cached: true, created: c.created, review: JSON.parse(c.json) };
  }
  const key = (await D.prepare("SELECT value FROM settings WHERE key = 'gemini_key'").first<{ value: string }>())?.value;
  if (!key) fail(400, "ИИ не подключён: администратор вставляет ключ Gemini в «Настройках».");
  const used = await D.prepare("SELECT COUNT(*) AS n FROM ai_notes WHERE by_id = ? AND created > datetime('now', '-1 day')").bind(M.id).first<{ n: number }>();
  if (!M.owner && used && used.n >= 40) fail(429, "Лимит: 40 разборов ИИ в сутки на сотрудника. Сохранённые разборы открываются без лимита.");
  const model = (await D.prepare("SELECT value FROM settings WHERE key = 'gemini_model'").first<{ value: string }>())?.value || "gemini-3.5-flash";
  const prompt = `Ты — опытный методист образовательного центра в Алматы, готовишь детей 6 класса к поступлению в НИШ.
Ниже — обезличенные результаты одного ученика по предмету «${inp.subject}»: баллы по месяцам (и среднее группы), проценты по темам последнего теста (и средний процент группы по теме), номера вопросов с ошибками, а также методики центра по темам (methods: почему важно, что делаем, дома за 10 минут).

Задача: дать учителю короткий практичный разбор и подготовить сообщение родителю.
Правила:
1. Опирайся только на эти данные. В priorities.topic пиши название темы ТОЧНО как в списке topics — не придумывай новых тем.
2. priorities — до 3 тем, от самой важной. Важнее та тема, где процент низкий, особенно если группа справилась лучше (личный пробел), и та, на которую опираются другие темы предмета.
3. plan_2weeks — конкретные действия учителя на ближайшие 2 недели (что разобрать, сколько заданий, как проверить). home_10min — одно конкретное упражнение для дома на 10 минут. Используй methods как основу, можно уточнять.
4. teacher_note — 1–2 предложения: на что учителю обратить внимание (например, проблема у всей группы или только у ребёнка).
5. parent_message_ru — 3–5 предложений для родителя: спокойно и конкретно, без запугивания и без процентов группы. Начни с одной сильной стороны ребёнка по этому предмету (тема с высоким процентом или рост балла), затем 1–2 темы, над которыми работаем, и что можно сделать дома. Не называй ребёнка по имени — пиши «ваш ребёнок».
6. parent_message_kz — то же самое для родителя на казахском: живой разговорный язык, короткие фразы, не дословный перевод с русского, без книжных оборотов. «Балаңыз» вместо имени.
7. summary — 2–3 предложения для учителя: общая картина по предмету.

Данные (JSON):
${JSON.stringify(inp)}`;
  let parsed: any = null, err = "";
  for (let i = 0; i < 2 && !parsed; i++) {
    let txt = "";
    if (key === "MOCK") {
      // тестовый режим без запроса к Google: отдаём предсказуемый ответ (включая выдуманную тему, которую сервер должен отбросить)
      txt = JSON.stringify({ summary: "Тестовый разбор.", priorities: [{ topic: inp.topics[0].topic, why: "w", plan_2weeks: "p", home_10min: "h" }, { topic: "Выдуманная тема", why: "w", plan_2weeks: "p", home_10min: "h" }], teacher_note: "t", parent_message_ru: "Ваш ребёнок молодец.", parent_message_kz: "Балаңыз жақсы." });
      (globalThis as any).__lastAiPrompt = prompt;
    } else {
      const r = await geminiFast(D, key!, model, { contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseMimeType: "application/json", responseSchema: AI_SCHEMA, temperature: 0.3 } });
      if (r.status === 429) fail(429, "Лимит ИИ на сегодня исчерпан, попробуйте позже.");
      const j: any = await r.json().catch(() => ({}));
      if (!r.ok) { const msg = String(j?.error?.message || "").slice(0, 200); console.log("ai_review gemini error", r.status, msg); fail(424, r.status >= 500 ? "Gemini сейчас перегружен у Google — попробуйте через минуту" : "ИИ не ответил (" + r.status + "): " + msg); }
      txt = j?.candidates?.[0]?.content?.parts?.map((p: any) => p.text || "").join("") || "";
    }
    try { parsed = JSON.parse(txt.replace(/^\s*```json|```\s*$/g, "")); } catch { err = "bad json"; parsed = null; }
  }
  if (!parsed) fail(424, "ИИ вернул непонятный ответ. Нажмите «Обновить разбор» ещё раз.");
  const allowed = new Set(inp.topics.map((t: any) => t.topic));
  const review = {
    summary: str(parsed.summary, 800),
    priorities: (Array.isArray(parsed.priorities) ? parsed.priorities : []).filter((p: any) => allowed.has(String(p.topic))).slice(0, 3).map((p: any) => ({ topic: str(p.topic, 150), why: str(p.why, 600), plan_2weeks: str(p.plan_2weeks, 800), home_10min: str(p.home_10min, 500) })),
    teacher_note: str(parsed.teacher_note, 600), parent_message_ru: str(parsed.parent_message_ru, 1500), parent_message_kz: str(parsed.parent_message_kz, 1500),
  };
  await D.prepare("INSERT INTO ai_notes (student_id, subj, month, input_hash, json, by_id) VALUES (?, ?, ?, ?, ?, ?)").bind(a.sid, a.subj, inp.months.length ? inp.months[inp.months.length - 1].month : null, hash, JSON.stringify(review), M.id).run();
  return { ok: true, cached: false, review, debugPrompt: key === "MOCK" ? prompt : undefined };
}

// ---------- резервная копия: все учебные данные, без паролей, сессий и ключей
const BACKUP_TABLES: [string, string][] = [
  ["students", "SELECT * FROM students"], ["scores", "SELECT * FROM scores"], ["score_log", "SELECT * FROM score_log"], ["months", "SELECT * FROM months"],
  ["comments", "SELECT * FROM comments"], ["lessons", "SELECT * FROM lessons"], ["lesson_att", "SELECT * FROM lesson_att"],
  ["qtests", "SELECT * FROM qtests"], ["qmarks", "SELECT * FROM qmarks"], ["topic_scores", "SELECT * FROM topic_scores"], ["ai_notes", "SELECT * FROM ai_notes"],
  ["staff_time", "SELECT * FROM staff_time"], ["camp_groups", "SELECT * FROM camp_groups"], ["camp_leads", "SELECT * FROM camp_leads"],
  ["roles", "SELECT * FROM roles"], ["parent_kids", "SELECT * FROM parent_kids"],
  ["accounts", "SELECT id, role, name, phone, subj, role_id, owner, onboarded, last_login, created FROM accounts"],
];
export async function backupData(D: D1Database) {
  const tables: Record<string, unknown[]> = {}; const counts: Record<string, number> = {};
  for (const [name, sql] of BACKUP_TABLES) { const r = (await D.prepare(sql).all()).results; tables[name] = r; counts[name] = r.length; }
  return { ok: true, format: "zerdeli-kabinet-backup", version: 1, created: nowIso(), counts, tables };
}
// вызов без входа, по секретному ключу (для еженедельной выгрузки Google Apps Script)
export async function backupByKey(D: D1Database, key: string | null) {
  const h = (await D.prepare("SELECT value FROM settings WHERE key = 'backup_key_hash'").first<{ value: string }>())?.value;
  if (!key || !/^[0-9a-f]{64}$/.test(key) || !h || !safeEq(await tokHash(key), h)) { await new Promise(r => setTimeout(r, 500)); fail(403, "Неверный ключ резервного копирования"); }
  const data = await backupData(D);
  await D.prepare("INSERT INTO settings (key, value) VALUES ('backup_last', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(data.created).run();
  return data;
}

// Сравнение имён без учёта регистра, лишних пробелов и ё/е (SQLite lower() не понимает кириллицу)
const nameKey = (x: string) => String(x).toLowerCase().replace(/ё/g, "е").replace(/\s+/g, " ").trim();
async function findByName(D: D1Database, name: string, exceptId: number) {
  const k = nameKey(name);
  const rows = (await D.prepare("SELECT id, name, grp, archived FROM students WHERE id != ?").bind(exceptId).all()).results as { id: number; name: string; grp: string; archived: number }[];
  return rows.find(r => nameKey(r.name) === k) || null;
}

// ---------- программа тем: ИИ разбирает фото или текст в список тем
async function planParse(D: D1Database, M: Acc, a: any) {
  need(can(M, "lessons_write"), "Нет права");
  const text = String(a.text || "").slice(0, 20000), imgs = (a.images || []).slice(0, 6) as { mime: string; data: string }[];
  need(text.trim() || imgs.length, "Вставьте текст или фото программы");
  const key = (await D.prepare("SELECT value FROM settings WHERE key = 'gemini_key'").first<{ value: string }>())?.value;
  if (!key || key === "MOCK") {
    // без ИИ (или тестовый ключ): каждая строка текста — тема
    need(text.trim(), "ИИ не подключён — вставьте темы текстом, по одной в строке");
    return { ok: true, topics: text.split(/\n/).map(x => x.replace(/^\s*\d+[.)\-]?\s*/, "").trim()).filter(x => x.length >= 2).slice(0, 150), ai: false };
  }
  const model = await fastModel(D);
  const prompt = `Это ${imgs.length ? "фото" : "текст"} учебной программы / календарно-тематического плана / оглавления учебника. Предмет: ${String(a.subjName || "").slice(0, 60)}.
Выпиши список тем уроков по порядку. Правила: одна тема — один пункт; сохраняй язык оригинала (казахский или русский) и формулировку; убери номера, даты, часы, страницы; не придумывай тем, которых нет; разделы-заголовки не включай, если под ними есть темы.
Ответ строго JSON: {"topics":["...","..."]}` + (text ? "\n\nТекст:\n" + text : "");
  const body = { contents: [{ parts: [...imgs.map(i => ({ inline_data: { mime_type: i.mime, data: i.data } })), { text: prompt }] }], generationConfig: { responseMimeType: "application/json", temperature: 0.1 } };
  const r = await geminiFast(D, key, model, body);
  if (r.status === 429) fail(429, "Лимит ИИ на сегодня исчерпан, попробуйте позже.");
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok) fail(424, r.status >= 500 ? "Gemini сейчас перегружен у Google — попробуйте через минуту" : "ИИ не ответил: " + String(j?.error?.message || r.status).slice(0, 200));
  const txt = j?.candidates?.[0]?.content?.parts?.map((p: any) => p.text || "").join("") || "";
  let parsed: any; try { parsed = JSON.parse(txt.replace(/^\s*```json|```\s*$/g, "")); } catch { fail(424, "ИИ вернул непонятный ответ — попробуйте фото чётче или вставьте текст"); }
  const topics = (Array.isArray(parsed.topics) ? parsed.topics : []).map((x: unknown) => String(x).trim().slice(0, 200)).filter((x: string) => x.length >= 2).slice(0, 150);
  need(topics.length, "ИИ не нашёл тем");
  return { ok: true, topics, ai: true };
}

// ---------- сообщение родителям группы об уроке: учитель пишет как есть, Gemini оформляет.
// Имена детей в Gemini не уходят: заменяем метками и возвращаем после. Отправляет учитель сам, проверив текст.
async function lessonMsg(D: D1Database, M: Acc, a: any) {
  const l = await D.prepare("SELECT id, date, subj, grp, topic, hw, time FROM lessons WHERE id = ?").bind(a.id).first<any>(); need(l, "Урок не найден");
  let text = String(a.text || "").slice(0, 3000);
  const kids = (await D.prepare("SELECT name FROM students WHERE grp = ?").bind(l.grp).all<{ name: string }>()).results;
  const names = [...new Set(kids.flatMap(k => [k.name, ...k.name.split(/\s+/).filter(w => w.length >= 3)]))].sort((x, y) => y.length - x.length);
  const map: string[] = [];
  for (const n of names) { const re = new RegExp(`(^|[^\\p{L}])(${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})(?=[^\\p{L}]|$)`, "giu"); text = text.replace(re, (_m, pre) => { map.push(n); return `${pre}[У${map.length}]`; }); }
  const back = (t: string) => t.replace(/\[У(\d+)\]/g, (m, i) => map[+i - 1] || m);
  const lang = a.lang === "ru" ? "на русском" : a.lang === "both" ? "на казахском, затем тот же текст на русском" : "на казахском: живым разговорным языком, как пишет учитель в чат родителей; короткие фразы; простое приветствие вроде «Сәлеметсіз бе, ата-аналар!» — без книжных зачинов «Ардақты/Құрметті ата-аналар»; без калек с русского и без лишних слов вроде «арнайы»";
  const subjName = SUBJ_RU[l.subj] || l.subj;
  const key = (await D.prepare("SELECT value FROM settings WHERE key = 'gemini_key'").first<{ value: string }>())?.value;
  if (!key || key === "MOCK") {
    const t = `*${subjName} · ${l.grp}* — ${l.date.split("-").reverse().join(".")}\n${l.topic ? "📘 Тема: " + l.topic + "\n" : ""}\n${back(text)}${l.hw ? "\n\n📝 ДЗ: " + l.hw : ""}`;
    return { ok: true, text: t, ai: false };
  }
  const prompt = `Ты помогаешь учителю учебного центра написать сообщение в WhatsApp-группу родителей. Оформи его ${lang}.
Данные урока: предмет — ${subjName}; группа — ${l.grp}; дата — ${l.date.split("-").reverse().join(".")}${l.topic ? "; тема — " + l.topic : ""}${l.hw ? "; домашнее задание в журнале — " + l.hw : ""}.
Заметки учителя (как написал, это главное): """${text}"""
Правила: 1) только факты из заметок и данных урока, ничего не придумывай; 2) структура: короткое приветствие родителям, строка «предмет · дата», что прошли на уроке, классная работа, домашнее задание (если есть), одна тёплая фраза в конце; 3) форматирование WhatsApp: *жирный* для заголовков строк, 2–4 уместных эмодзи, без markdown-заголовков и без #; 4) метки вида [У1] — это имена детей, оставь их без изменений; 5) не добавляй ссылок и подписи; 6) до 900 символов.
Ответ строго JSON: {"text":"..."}`;
  const r = await geminiFast(D, key, await fastModel(D), { contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseMimeType: "application/json", temperature: 0.4 } });
  if (r.status === 429) fail(429, "Лимит ИИ на сегодня исчерпан, попробуйте позже.");
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok) fail(424, r.status >= 500 ? "Gemini сейчас перегружен у Google — попробуйте через минуту" : "ИИ не ответил: " + String(j?.error?.message || r.status).slice(0, 200));
  const raw = j?.candidates?.[0]?.content?.parts?.map((p: any) => p.text || "").join("") || "";
  let out = ""; try { out = String(JSON.parse(raw.replace(/^\s*```json|```\s*$/g, "")).text || ""); } catch { out = raw; }
  need(out.trim(), "ИИ вернул пустой ответ — попробуйте ещё раз");
  return { ok: true, text: back(out.trim()).slice(0, 3000), ai: true };
}

// ---------- файлы ДЗ и материалов урока: загружает учитель, родитель только скачивает. Хранятся в D1 кусками.
const FILE_MAX = 5 * 1024 * 1024, CHUNK = 90000;
const FILE_TYPES = /^(image\/(jpeg|png|webp|heic|heif)|application\/pdf|application\/msword|application\/vnd\.openxmlformats-officedocument\.(wordprocessingml\.document|spreadsheetml\.sheet|presentationml\.presentation)|text\/plain)$/;
async function fileUpload(D: D1Database, M: Acc, a: any) {
  // ДЗ на сайте только скачивают: файлы загружает учитель к уроку
  const l = await D.prepare("SELECT id, subj, grp FROM lessons WHERE id = ?").bind(a.lesson_id).first<{ id: number; subj: string; grp: string }>(); need(l, "Урок не найден");
  need(M.role !== "parent" && can(M, "lessons_write") && canSubj(M, l!.subj), "Нет права загружать материалы");
  const mime = String(a.mime || ""); need(FILE_TYPES.test(mime), "Можно загрузить фото, PDF, Word, Excel, PowerPoint или текст");
  const data = String(a.data || ""); need(/^[A-Za-z0-9+/=]+$/.test(data), "Файл повреждён");
  const size = Math.floor(data.length * 3 / 4); need(size > 0 && size <= FILE_MAX, "Файл больше 5 МБ — сожмите или разделите");
  const n = await D.prepare("SELECT COUNT(*) AS n FROM files WHERE lesson_id = ?").bind(l!.id).first<{ n: number }>(); need((n?.n || 0) < 15, "Не больше 15 файлов на урок");
  const name = String(a.name || "file").replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").slice(0, 120);
  const id = hex(rnd(12)), parts: string[] = []; for (let i = 0; i < data.length; i += CHUNK) parts.push(data.slice(i, i + CHUNK));
  await D.batch([D.prepare("INSERT INTO files (id, kind, lesson_id, student_id, name, mime, size, chunks, by_id) VALUES (?, 'lesson', ?, NULL, ?, ?, ?, ?, ?)").bind(id, l!.id, name, mime, size, parts.length, M.id),
    ...parts.map((p, i) => D.prepare("INSERT INTO file_chunks (file_id, idx, data) VALUES (?, ?, ?)").bind(id, i, p))]);
  return { ok: true, id };
}
async function fileDel(D: D1Database, M: Acc, a: any) {
  const f = await D.prepare("SELECT f.*, l.subj FROM files f JOIN lessons l ON l.id = f.lesson_id WHERE f.id = ?").bind(a.id).first<any>(); need(f, "Файл не найден");
  need(M.role !== "parent" && can(M, "lessons_write") && canSubj(M, f.subj), "Нет права");
  await D.batch([D.prepare("DELETE FROM file_chunks WHERE file_id = ?").bind(a.id), D.prepare("DELETE FROM files WHERE id = ?").bind(a.id)]);
  return { ok: true };
}
// скачивание: сотрудник — любой файл; родитель — материалы уроков группы своего ребёнка
export async function fileGet(D: D1Database, me: Acc | null, id: string) {
  need(me && !me.temp, "Войдите в кабинет");
  let f = await D.prepare("SELECT f.*, l.grp FROM files f JOIN lessons l ON l.id = f.lesson_id WHERE f.id = ?").bind(id).first<any>();
  if (!f) { const sf = await D.prepare("SELECT * FROM student_files WHERE id = ?").bind(id).first<any>(); need(sf, "Файл не найден"); need(me!.role !== "parent", "Нет доступа к файлу"); f = { ...sf, kind: "student" }; }
  if (me!.role === "parent") {
    const ok = f.kind === "lesson" && await D.prepare("SELECT 1 FROM parent_kids pk JOIN students s ON s.id = pk.student_id WHERE pk.parent_id = ? AND s.grp = ? AND s.archived = 0").bind(me!.id, f.grp).first();
    need(ok, "Нет доступа к файлу");
  } else need(me!.role !== "parent" && (me!.owner || me!.onboarded), "Нет доступа");
  const rows = (await D.prepare("SELECT data FROM file_chunks WHERE file_id = ? ORDER BY idx").bind(id).all()).results as { data: string }[];
  const bin = Uint8Array.from(atob(rows.map(r => r.data).join("")), c => c.charCodeAt(0));
  return { name: f.name as string, mime: f.mime as string, bin };
}

// ---------- ИИ в фоне: ответ Gemini может идти дольше 20 секунд, а хостинг обрывает такие запросы.
// Запрос сразу возвращает номер задачи, а работа продолжается в фоне; браузер забирает результат через job_get.
async function aiJob(D: D1Database, M: Acc, run: () => Promise<any>) {
  const id = hex(rnd(12));
  await D.batch([D.prepare("DELETE FROM ai_jobs WHERE created < datetime('now', '-1 day')"), D.prepare("INSERT INTO ai_jobs (id, by_id) VALUES (?, ?)").bind(id, M.id)]);
  const work = (async () => {
    try { const r = await run(); await D.prepare("UPDATE ai_jobs SET status = 'done', result = ? WHERE id = ?").bind(JSON.stringify(r), id).run(); }
    catch (e: any) { await D.prepare("UPDATE ai_jobs SET status = 'err', error = ? WHERE id = ?").bind(String(e?.message || e).slice(0, 400), id).run(); }
  })();
  const { ctx } = await getCloudflareContext({ async: true });
  ctx.waitUntil(work);
  return { ok: true, job: id };
}
// Быстрая модель для распознавания фото и списков (не нужна глубокая «думающая» модель)
async function fastModel(D: D1Database) {
  const m = (await D.prepare("SELECT value FROM settings WHERE key = 'gemini_fast_model'").first<{ value: string }>())?.value;
  return m || "gemini-3.5-flash-lite";
}
// Если быстрая модель недоступна или перегружена у Google (503 «high demand», 500) — ждём и повторяем,
// затем переключаемся на основную модель. Так учитель не видит временных сбоев Google.
async function geminiFast(D: D1Database, key: string, model: string, body: unknown) {
  const call = (m: string) => fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, { method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": key }, body: JSON.stringify(body) });
  const busy = (st: number) => st === 503 || st === 500 || st === 502 || st === 504;
  const main = (await D.prepare("SELECT value FROM settings WHERE key = 'gemini_model'").first<{ value: string }>())?.value || "gemini-3.5-flash";
  const plan = [model, model, ...(main !== model ? [main, main] : [model])];
  let r: Response | null = null;
  for (let i = 0; i < plan.length; i++) {
    if (i) await new Promise(res => setTimeout(res, 1500 * i));
    r = await call(plan[i]);
    if (r.ok) return r;
    if (r.status === 404 || r.status === 400) { if (plan[i] === main) return r; const j = plan.indexOf(main, i + 1); if (j < 0) return r; i = j - 1; continue; }
    if (!busy(r.status)) return r;
    console.log("gemini busy", plan[i], r.status);
  }
  return r!;
}

// ---------- зимний интенсив: заявки с лендинга, группы, приглашения в WhatsApp
const CAMP_KEY_HASH = "8269d831f3766cc51167198f8bec9cd6e2645d65821869ea7dc31e224e3e5e31";
const CAMP_ST = ["new", "invited", "joined", "declined"];
const campCan = (me: Acc | null) => can(me, "students_manage") || can(me, "parents_manage");
const campGrade = (v: unknown) => { const n = +(String(v ?? "").match(/\d+/) || [0])[0]; return n >= 2 && n <= 5 ? n : null; };
const campLang = (v: unknown) => { const x = String(v ?? "").toLowerCase(); return /^(kz|kk|қаз|каз)/.test(x) ? "kz" : /^(ru|рус|орыс)/.test(x) ? "ru" : null; };
const campDk = (n: string, name: string) => n + "|" + nameKey(name);
// подходящая группа, где ещё есть место (отказавшиеся места не занимают)
async function campFree(D: D1Database, grade: number | null, lang: string | null) {
  if (!grade || !lang) return null;
  const g = await D.prepare("SELECT g.id FROM camp_groups g WHERE g.grade = ? AND g.lang = ? AND (SELECT COUNT(*) FROM camp_leads l WHERE l.group_id = g.id AND l.status != 'declined') < g.cap ORDER BY g.id LIMIT 1").bind(grade, lang).first<{ id: number }>();
  return g?.id ?? null;
}
async function campAdd(D: D1Database, x: { name: string; phone: string; grade: number | null; lang: string | null; src: string; created: string }) {
  const gid = await campFree(D, x.grade, x.lang), n = normPh(x.phone);
  // номер неполный — заявку всё равно сохраняем как прислали, чтобы не потерять человека
  const r = await D.prepare("INSERT INTO camp_leads (dk, name, phone, grade, lang, group_id, src, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(dk) DO NOTHING")
    .bind(campDk(n, x.name), x.name, n.length === 10 ? fmtPh(n) : x.phone.slice(0, 40), x.grade, x.lang, gid, x.src, x.created).run();
  return !!r.meta.changes;
}
export async function campIntake(D: D1Database, key: string | null, body: any) {
  if (!key || !safeEq(await tokHash(key), CAMP_KEY_HASH)) fail(403, "forbidden");
  const p = body?.payload && typeof body.payload === "object" ? body.payload : body;
  const d = p?.data || p?.formResponse;
  if (!d || typeof d !== "object") fail(400, "no form data");
  const f = (re: RegExp) => { const k = Object.keys(d).find(k => re.test(k)); return k ? String(d[k] ?? "").trim() : ""; };
  const name = f(/child|name|бала|реб/i).slice(0, 120) || "Без имени", phone = f(/phone|тел/i);
  if (!phone) return { ok: true, skipped: true }; // форма другой страницы или пустая
  const at = new Date(p.submittedAt || p.dateSubmitted || Date.now());
  const added = await campAdd(D, { name, phone, grade: campGrade(f(/класс|сынып|grade/i)), lang: campLang(f(/язык|тіл|lang|group/i)), src: "site", created: isNaN(+at) ? nowIso() : at.toISOString() });
  return { ok: true, added };
}
async function campAct(D: D1Database, a: any) {
  if (a.action === "camp_group_save") {
    const wa = String(a.wa || "").trim(), cap = Math.round(+a.cap), grade = campGrade(a.grade), lang = campLang(a.lang), name = String(a.name || "").trim().slice(0, 80);
    need(!wa || /^https:\/\/chat\.whatsapp\.com\/[\w\-]+(\?[\w\-=&%.]*)?$/.test(wa), "Ссылка должна начинаться с https://chat.whatsapp.com/");
    need(cap >= 1 && cap <= 100, "Мест в группе: от 1 до 100"); need(name && grade && lang, "Укажите название, класс и язык группы");
    const v = [name, grade, lang, String(a.time || "").trim().slice(0, 120), String(a.teacher || "").trim().slice(0, 80), cap, wa];
    if (a.id) await D.prepare("UPDATE camp_groups SET name = ?, grade = ?, lang = ?, time = ?, teacher = ?, cap = ?, wa = ? WHERE id = ?").bind(...v, a.id).run();
    else await D.prepare("INSERT INTO camp_groups (name, grade, lang, time, teacher, cap, wa) VALUES (?, ?, ?, ?, ?, ?, ?)").bind(...v).run();
    return { ok: true };
  }
  if (a.action === "camp_group_del") {
    need(!(await D.prepare("SELECT 1 FROM camp_leads WHERE group_id = ? LIMIT 1").bind(a.id).first()), "Сначала переведите детей из этой группы");
    await D.prepare("DELETE FROM camp_groups WHERE id = ?").bind(a.id).run(); return { ok: true };
  }
  if (a.action === "camp_lead_del") { await D.prepare("DELETE FROM camp_leads WHERE id = ?").bind(a.id).run(); return { ok: true }; }
  // заявка: новая вручную или изменение отдельных полей
  if (!a.id) {
    const name = String(a.name || "").trim().slice(0, 120); need(name.length > 1, "Впишите имя ребёнка"); need(normPh(a.phone).length === 10, "Номер: 10 цифр после +7");
    const grade = campGrade(a.grade), lang = campLang(a.lang); need(grade && lang, "Выберите класс и язык");
    need(await campAdd(D, { name, phone: String(a.phone), grade, lang, src: "admin", created: nowIso() }), "Этот ребёнок уже в списке"); return { ok: true };
  }
  const l = await D.prepare("SELECT * FROM camp_leads WHERE id = ?").bind(a.id).first<any>(); need(l, "Заявка не найдена");
  if ("group_id" in a) {
    const gid = +a.group_id || null;
    if (gid) {
      const g = await D.prepare("SELECT cap, (SELECT COUNT(*) FROM camp_leads WHERE group_id = g.id AND status != 'declined' AND id != ?) AS n FROM camp_groups g WHERE g.id = ?").bind(l.id, gid).first<{ cap: number; n: number }>();
      need(g, "Группа не найдена"); need(g!.n < g!.cap, "В этой группе мест нет");
    }
    // другая группа — другой чат, приглашение нужно отправить заново
    if (gid !== l.group_id) await D.prepare("UPDATE camp_leads SET group_id = ?, invited_at = NULL, status = CASE WHEN status = 'declined' THEN status ELSE 'new' END WHERE id = ?").bind(gid, l.id).run();
  }
  if (a.status !== undefined) {
    need(CAMP_ST.includes(a.status), "Неизвестный статус");
    if (l.status === "declined" && a.status !== "declined" && l.group_id) {
      const g = await D.prepare("SELECT cap, (SELECT COUNT(*) FROM camp_leads WHERE group_id = g.id AND status != 'declined') AS n FROM camp_groups g WHERE g.id = ?").bind(l.group_id).first<{ cap: number; n: number }>();
      need(!g || g.n < g.cap, "Место уже занято — выберите другую группу");
    }
    await D.prepare("UPDATE camp_leads SET status = ?, invited_at = CASE WHEN ? = 'invited' THEN ? ELSE invited_at END WHERE id = ?").bind(a.status, a.status, nowIso(), l.id).run();
  }
  if (typeof a.note === "string") await D.prepare("UPDATE camp_leads SET note = ? WHERE id = ?").bind(a.note.trim().slice(0, 500), l.id).run();
  return { ok: true };
}
