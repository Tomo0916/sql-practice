/* =========================================================
 * qbstats.js — the battles' records, to tune the points and the bosses (記録と調整). Worked out, not drawn
 * (check.mjs tests it); the teacher's screen is in battle-tc.js.
 *
 * Every answer of a battle is a row of the class log with the time it took (battle.js qbRow / qbSkipRow):
 *   right · wrong (the first one) · skip (left without a right answer). A problem = one (student, battle, n).
 * The fair points: each kind should give the same points for the same time. The cost of a kind = all the time spent
 * on its problems (right, wrong and given up) ÷ its right answers; the points follow the cost, anchored on the kind
 * with the most right answers (it keeps its points), rounded to 5.
 * The bosses: how much damage a student deals per minute (pace); the boss's HP per student per minute (rate) is set so
 * that a class at that pace beats it at about 85% of the time.
 * ========================================================= */
import { QB_TYPES, QB_PTS, qbParse, qbPtsOf, qbAnswers, qbChOf, qbScores } from './battle.js';
import { raidState, raidRate, RAID_LV } from './raid.js';

export const QS_MIN = 8;          // right answers a kind needs before its points are suggested
export const QS_FINISH = 0.85;    // the boss should fall at about this share of the time
export const QS_HIST_MAX = 30;    // battles kept in classes.tasks.qbHist

const median = xs => { if (!xs.length) return null; const a = xs.slice().sort((x, y) => x - y), m = a.length >> 1; return a.length % 2 ? a[m] : Math.round((a[m - 1] + a[m]) / 2); };
const round5 = x => Math.max(5, Math.round(x / 5) * 5);

/** the problems of the records: (user, battle, n) → { type, lesson, ch, ok, skip, wrong, ms (time until it ended: right / skip / the wrong answer), bid, user } */
export function qbProblems(rows) {
  const out = new Map();
  (rows || []).forEach(a => {
    const x = qbParse(a); if (!x) return;
    const k = `${x.user}|${x.bid}|${x.n}`, p = out.get(k) || { n: x.n, type: x.type, lesson: x.lesson, ch: qbChOf(x.lesson), ok: false, skip: false, wrong: false, ms: null, okMs: null, bid: x.bid, user: x.user, at: x.at };
    out.set(k, p);
    if (x.ok) { p.ok = true; if (x.ms != null) p.okMs = x.ms; }
    else if (x.skip) p.skip = true; else p.wrong = true;
    if (x.ms != null) p.ms = Math.max(p.ms || 0, x.ms);
    p.at = Math.max(p.at, x.at);
  });
  // not a person's pace: one who answered QS_BOT_N or more problems of a battle in under QS_BOT_MS each (an auto-clicker) is left out
  const fast = new Map(); out.forEach(p => { if (p.ms != null && p.ms < QS_BOT_MS) { const k = `${p.user}|${p.bid}`; fast.set(k, (fast.get(k) || 0) + 1); } });
  return [...out.values()].filter(p => (fast.get(`${p.user}|${p.bid}`) || 0) < QS_BOT_N).map(p => (p.ms != null && p.ms > QS_MAX_MS ? Object.assign(p, { ms: QS_MAX_MS }) : p));
}
const QS_BOT_MS = 1500, QS_BOT_N = 10, QS_MAX_MS = 180000;   // (a problem left open for minutes counts as 3)
function sumUp(ps) {
  const right = ps.filter(p => p.ok), timed = ps.filter(p => p.ms != null);
  const time = timed.reduce((t, p) => t + p.ms, 0), rightT = timed.filter(p => p.ok).length;
  return { n: ps.length, right: right.length, skip: ps.filter(p => !p.ok && p.skip).length, wrong: ps.filter(p => !p.ok && !p.skip).length,
    rate: ps.length ? right.length / ps.length : null, med: median(right.map(p => p.okMs).filter(x => x != null)),
    timed: timed.length, cost: rightT ? time / rightT : null };   // ms per right answer, from the problems with times
}
/**
 * The records of the problems: { byType: { type: { n, right, skip, wrong, rate, med, cost, ppm, pts, suggest } }, byCh: { ch: { type: sum } },
 *   anchor, ready (enough to suggest), battles (how many) }. pts = the points now (the class's own or the standard ones).
 */
export function qbStats(rows, pts = QB_PTS) {
  const ps = qbProblems(rows), byType = {}, byCh = {};
  QB_TYPES.forEach(t => { const s = sumUp(ps.filter(p => p.type === t)); s.pts = pts[t]; s.ppm = s.cost ? Math.round(pts[t] / (s.cost / 60000) * 10) / 10 : null; byType[t] = s; });
  [...new Set(ps.map(p => p.ch).filter(Boolean))].forEach(ch => { byCh[ch] = {}; QB_TYPES.forEach(t => { byCh[ch][t] = sumUp(ps.filter(p => p.ch === ch && p.type === t)); }); byCh[ch].all = sumUp(ps.filter(p => p.ch === ch)); });
  const ok = QB_TYPES.filter(t => byType[t].cost && byType[t].right >= QS_MIN);
  const anchor = ok.slice().sort((x, y) => byType[y].right - byType[x].right)[0] || null;
  QB_TYPES.forEach(t => { const s = byType[t]; s.suggest = anchor && ok.includes(t) ? Math.min(200, round5(pts[anchor] * s.cost / byType[anchor].cost)) : null; s.refSuggest = s.right >= QS_MIN && s.med ? s.med : null; });
  // 分野ごとの倍率: the time a chapter's problems took ÷ the time the same kinds take on average (per right answer)
  Object.keys(byCh).forEach(ch => {
    const mine = ps.filter(p => p.ch === ch && p.ms != null), rights = mine.filter(p => p.ok && byType[p.type].cost);
    const expect = rights.reduce((t, p) => t + byType[p.type].cost, 0), spent = mine.reduce((t, p) => t + p.ms, 0);
    byCh[ch].mulSuggest = rights.length >= QS_MIN && expect ? Math.min(3, Math.max(0.5, Math.round(spent / expect * 10) / 10)) : null;
  });
  return { byType, byCh, anchor, ready: ok.length >= 2, battles: new Set(ps.map(p => p.bid)).size, problems: ps.length };
}
/** the suggested points (the ones without enough records keep theirs), or null if there is not enough to say */
export function qbSuggestPts(st) {
  if (!st.ready) return null;
  return Object.fromEntries(QB_TYPES.map(t => [t, st.byType[t].suggest || st.byType[t].pts]));
}

/* ---------- the bosses ---------- */
/** a finished battle as it is kept (classes.tasks.qbHist): what is needed to work it out again */
export function qbHistEntry(b) {
  const keep = ['id', 'mode', 'teams', 'boss', 'skin', 'level', 'sec', 'start', 'end', 'n', 'rate', 'pts', 'bonus', 'chMul', 'speedRef', 'lastFrom', 'lastWas', 'tier'];
  const h = Object.fromEntries(keep.filter(k => b[k] !== undefined).map(k => [k, b[k]]));
  if (Array.isArray(b.acts) && b.acts.length) h.acts = b.acts.slice(-60);
  if (b.result && b.result.raid) h.raid = b.result.raid;
  h.lessons = (b.lessons || []).length;
  return h;
}
/** history with b added (newest last, at most QS_HIST_MAX, one per battle) */
export const qbHistAdd = (hist, b) => [...(Array.isArray(hist) ? hist : []).filter(h => h && h.id !== b.id), qbHistEntry(b)].slice(-QS_HIST_MAX);
/**
 * Each ボス戦 of the history: { id, at, boss, level, n, win, why, used (share of the time), hpLeft (share), party, pace (damage per student
 * per minute), rate (its boss's rate) } — and the suggested rate for ふつう: { rate, from (battles) } or null.
 */
export function raidStats(hist, rows, members) {
  const list = (Array.isArray(hist) ? hist : []).filter(h => h && h.mode === 'raid' && h.start && h.end).map(h => {
    const st = raidState(h, rows, members, h.end), end = st.out ? st.out.at : h.end, min = Math.max(0.25, (end - h.start) / 60000);
    const dealt = st.out && st.out.win ? st.max : st.dmg;
    return { id: h.id, at: h.start, boss: h.boss, level: h.level || 'normal', n: st.n, win: !!(st.out && st.out.win), why: st.out ? st.out.why : 'time',
      used: Math.min(1, (end - h.start) / ((h.sec || 300) * 1000)), hpLeft: st.max ? st.hp / st.max : 0, party: st.party, pace: Math.round(dealt / st.n / min * 10) / 10, rate: raidRate(h), sec: h.sec || 300 };
  });
  const w = list.filter(r => r.pace > 0);
  if (!w.length) return { list, suggest: null };
  const weight = r => r.n * r.used, sw = w.reduce((s, r) => s + weight(r), 0);
  const pace = w.reduce((s, r) => s + r.pace * weight(r), 0) / (sw || 1);
  return { list, suggest: { rate: Math.max(2, Math.round(pace * QS_FINISH * 10) / 10), pace: Math.round(pace * 10) / 10, from: w.length, std: RAID_LV.normal.rate } };
}

/* ---------- the records as a table (CSV, for Excel) ---------- */
export function qbCsv(rows, members, hist, chName) {
  const nick = new Map((members || []).map(m => [m.user_id, m.nickname])), H = new Map((Array.isArray(hist) ? hist : []).map(h => [h.id, h]));
  const q = v => { const s = String(v == null ? '' : v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const head = ['time', 'battle', 'mode', 'student', 'kind', 'lesson', 'chapter', 'result', 'seconds', 'points'];
  const given = new Map();   // the points given, with the battle's bonuses (the battles kept in the history)
  H.forEach(h => qbAnswers(Object.assign({}, h, { tplay: false }), rows).forEach(x => { if (x.ok) given.set(`${x.user}|${h.id}|${x.n}`, x.pts); }));
  const lines = qbProblems(rows).sort((a, b) => a.at - b.at).map(p => {
    const h = H.get(p.bid) || {}, pts = qbPtsOf(h), g = given.get(`${p.user}|${p.bid}|${p.n}`);
    return [new Date(p.at).toISOString(), p.bid, h.mode || '', nick.get(p.user) || '', p.type, p.lesson, chName ? chName(p.ch) : p.ch, p.ok ? 'right' : p.skip ? 'skip' : 'wrong',
      p.ms == null ? '' : (p.ms / 1000).toFixed(1), p.ok ? (g != null ? g : pts[p.type]) : 0].map(q).join(',');
  });
  return '﻿' + [head.join(','), ...lines].join('\r\n') + '\r\n';
}

/* ---------- 実力でチーム分け: each student's strength from what the teacher's page has ---------- */
const avg = xs => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
/**
 * nicks → Map nick → strength (1 = the class's middle): the last 5 battles kept in 記録 (points against that battle's average),
 * 65 %, and the lessons (problems answered right against the class's average), 35 %. A student with neither: the middle of the others.
 * attempts: the class's lesson log; qbRows: its battle log; hist: classes.tasks.qbHist.
 */
/** each student's damage per minute (the points with the battle's bonuses ÷ the minutes it lasted), the last 5 battles: user id → average */
export function qbDpm(qbRows, hist) {
  const per = new Map();
  (Array.isArray(hist) ? hist : []).forEach(h => {
    if (!h || !h.id || !h.start) return;
    const end = h.end > h.start ? h.end : h.start + (h.sec || 300) * 1000, min = Math.max(0.5, (end - h.start) / 60000);
    qbScores(qbRows || [], h, h.pts).forEach((x, u) => { if (x.tried > 0) { const a = per.get(u) || []; a.push(x.pts / min); per.set(u, a); } });
  });
  return new Map([...per].map(([u, a]) => [u, avg(a.slice(-5))]));
}
export function qbSkills(nicks, members, attempts, qbRows, hist) {
  const idOf = new Map((members || []).map(m => [m.nickname, m.user_id])), right = new Map(), rel = new Map();
  (attempts || []).forEach(a => { if (a && a.ok && a.user_id && a.problem_id) { let s = right.get(a.user_id); if (!s) right.set(a.user_id, s = new Set()); s.add(a.problem_id); } });
  const ids = (nicks || []).map(n => idOf.get(n)).filter(Boolean), avgRight = avg(ids.map(u => (right.get(u) || new Set()).size).filter(x => x > 0));
  (Array.isArray(hist) ? hist : []).forEach(h => {
    if (!h || !h.id) return;
    const list = [...qbScores(qbRows || [], h, h.pts).entries()].filter(([, x]) => x.tried > 0), m = avg(list.map(([, x]) => x.pts));
    if (m > 0) list.forEach(([u, x]) => { const r = rel.get(u) || []; r.push(x.pts / m); rel.set(u, r); });
  });
  const raw = new Map((nicks || []).map(n => {
    const u = idOf.get(n), b = rel.get(u), p = right.has(u) && avgRight ? right.get(u).size / avgRight : null, bb = b && b.length ? avg(b.slice(-5)) : null;
    return [n, bb !== null && p !== null ? 0.65 * bb + 0.35 * p : bb !== null ? bb : p];
  }));
  const known = [...raw.values()].filter(v => v !== null).sort((a, b) => a - b), mid = known.length ? (known[(known.length - 1) >> 1] + known[known.length >> 1]) / 2 : 1;
  return new Map([...raw].map(([n, v]) => [n, Math.min(3, v === null ? mid : v)]));
}
