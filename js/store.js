/* =========================================================
 * store.js — everything kept in this browser
 * ========================================================= */
import { mergeKnMiss } from './know.js';
export const Store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } },
  del(k) { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } }
};
export const KEYS = { settings: 'sqln.settings', progress: 'sqln.progress', set: 'sqln.set', klass: 'sqln.class', test: 'sqln.test', teacher: 'sqln.teacher' };

const DAY = 86400000;
export const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };

/* ---------- settings ---------- */
export function loadSettings(detected) {
  return Object.assign({ lang: detected, second: null, theme: 'auto', size: 'm', presenter: false }, Store.get(KEYS.settings, {}));
}
export function saveSettings(s) { Store.set(KEYS.settings, s); }

/* ---------- progress ----------
 * solved:  problemId → time (ids do not depend on language)
 * wrong:   problemId → number of wrong runs
 * drafts:  problemId → text in editor / blanks / order
 * lessons: lessonKey → { done, due, ivl }   (done = when the lesson was finished)
 * pat:     "lesson|pattern" → { f, s, due, n, ng, last }   (review by pattern: js/mastery.js)
 */
export function loadProgress() {
  const p = Store.get(KEYS.progress, null) || {};
  return Object.assign({ solved: {}, wrong: {}, drafts: {}, answers: {}, lessons: {}, drill: {}, pat: {}, basics: {}, cq: {}, tasks: {}, klass: {}, last: null, streak: { day: 0, n: 0 } }, p);
}
/**
 * Two tabs (or windows) of the app share one record: before saving, take what the other one saved,
 * so neither overwrites the other. Solved problems and right answers are kept from both (the earliest wins);
 * counts take the larger number; drafts and the current place are this tab's.
 */
/** 毎日のミッション (ADR 0024): each day's counts (progress.days) between two devices, the larger */
export function mergeDays(a, b) {
  const out = {}, n0 = v => (Number.isFinite(+v) && +v > 0 ? Math.floor(+v) : 0);
  [a, b].forEach(x => { if (x && typeof x === 'object') Object.entries(x).forEach(([d, c]) => { if (!/^\d+$/.test(d) || !c || typeof c !== 'object') return; const o = out[d] = out[d] || {}; Object.entries(c).forEach(([f, v]) => { if (/^[scrw]$/.test(f) && n0(v) > n0(o[f])) o[f] = n0(v); }); }); });
  return out;
}

/** XP of battles and tests (progress.xpx, ADR 0022) between two devices: every key, the larger value */
export function mergeXpx(a, b) {
  const out = {}, n0 = v => (Number.isFinite(+v) && +v > 0 ? Math.floor(+v) : 0);
  [a, b].forEach(x => { if (x && typeof x === 'object') Object.entries(x).forEach(([k, v]) => { if (n0(v) > n0(out[k])) out[k] = n0(v); }); });
  return out;
}
/** 確認テストの結果 (progress.ckHist): both lists, one entry per test taken, the last 30 */
export const mergeCkHist = (a, b) => [...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])].filter(v => v && v.at).filter((v, i, all) => all.findIndex(z => z.at === v.at && z.code === v.code) === i).sort((p, q) => p.at - q.at).slice(-30);
export function mergeProgress(stored, mine) {
  stored = stored || {}; mine = mine || {};
  // 「最初からやり直す」: a newer fresh start wins whole (the older side's work is not brought back)
  if ((stored.epoch || 0) !== (mine.epoch || 0)) return Object.assign({}, (stored.epoch || 0) > (mine.epoch || 0) ? stored : mine, { drafts: mine.drafts || {} });
  const out = Object.assign({}, stored, mine);
  const earliest = (a, b) => { const o = Object.assign({}, b, a); Object.keys(b || {}).forEach(k => { if (a && a[k] && b[k] && (a[k].at || a[k]) > (b[k].at || b[k])) o[k] = b[k]; }); return o; };
  out.solved = earliest(stored.solved || {}, mine.solved || {});
  out.answers = earliest(stored.answers || {}, mine.answers || {});
  const max = (a, b) => { const o = Object.assign({}, a); Object.entries(b || {}).forEach(([k, v]) => { o[k] = Math.max(o[k] || 0, v); }); return o; };
  out.wrong = max(stored.wrong, mine.wrong);
  out.drill = max(stored.drill, mine.drill);
  out.lessons = Object.assign({}, stored.lessons, mine.lessons);
  out.basics = Object.assign({}, stored.basics, mine.basics);   // the root drill: this page's state wins
  out.cq = Object.assign({}, stored.cq);   // the clause quiz: the higher best, the more rounds
  Object.entries(mine.cq || {}).forEach(([k, v]) => { const x = out.cq[k]; out.cq[k] = !x ? v : { n: Math.max(x.n || 0, v.n || 0), best: Math.max(x.best || 0, v.best || 0), last: (v.n || 0) >= (x.n || 0) ? v.last : x.last }; });
  {   // the adventure: the newer avatar / title; what was announced on either side stays announced
    const a = stored.hero, b = mine.hero;
    if (a || b) { const w = Object.assign({}, (a && b ? ((a.at || 0) > (b.at || 0) ? a : b) : a || b)); if (a && b && (Array.isArray(a.seen) || Array.isArray(b.seen))) w.seen = [...new Set([...(a.seen || []), ...(b.seen || [])])]; out.hero = w; }
  }
  out.tasks = {};   // the shape-mix assignments: the problems solved on either side
  new Set([...Object.keys(stored.tasks || {}), ...Object.keys(mine.tasks || {})]).forEach(k => { out.tasks[k] = [...new Set([...((stored.tasks || {})[k] || []), ...((mine.tasks || {})[k] || [])])]; });
  out.pat = Object.assign({}, stored.pat);   // review by pattern: the state with the later answer wins (more answers on the same day)
  Object.entries(mine.pat || {}).forEach(([k, v]) => { const x = out.pat[k]; if (!x || (v.last || 0) > (x.last || 0) || ((v.last || 0) === (x.last || 0) && (v.n || 0) >= (x.n || 0))) out.pat[k] = v; });
  out.level = (stored.level || {}).upd > ((mine.level || {}).upd || 0) ? stored.level : mine.level || stored.level || null;   // the SQL level: the later change wins
  out.streak = (stored.streak || {}).day > (mine.streak || {}).day || ((stored.streak || {}).day === (mine.streak || {}).day && (stored.streak || {}).n > (mine.streak || {}).n) ? stored.streak : mine.streak;
  out.klass = {};   // the class assignment's rounds: solved in that class (the earliest time wins)
  new Set([...Object.keys(stored.klass || {}), ...Object.keys(mine.klass || {})]).forEach(k => { out.klass[k] = earliest((stored.klass || {})[k] || {}, (mine.klass || {})[k] || {}); });
  out.py = {};   // the Python course: this tab's set (seed) wins; solved problems of that set from either side, the larger count, cleared on either side
  new Set([...Object.keys(stored.py || {}), ...Object.keys(mine.py || {})]).forEach(k => { const a = (stored.py || {})[k], b = (mine.py || {})[k];
    if (!a || !b) { out.py[k] = a || b; return; }
    out.py[k] = { seed: b.seed, ok: b.seed === a.seed ? [...new Set([...(a.ok || []), ...(b.ok || [])])] : b.ok || [], n: Math.max(a.n || 0, b.n || 0), clear: !!(a.clear || b.clear) }; });
  { const a = stored.pyErr, b = mine.pyErr;   // reading errors: the same rule as the Python lessons
    out.pyErr = !a || !b ? a || b : { seed: b.seed, ok: b.seed === a.seed ? [...new Set([...(a.ok || []), ...(b.ok || [])])] : b.ok || [], done: b.seed === a.seed ? [...new Set([...(a.done || []), ...(b.done || [])])] : b.done || [] }; }
  { const a = stored.hr, b = mine.hr;   // HackerRank practice: solved on either side, the mock tests of both
    out.hr = !a || !b ? a || b : { ok: [...new Set([...(a.ok || []), ...(b.ok || [])])], mock: [...(a.mock || []), ...(b.mock || [])].filter((m, i, all) => all.findIndex(x => x.at === m.at) === i).sort((x, y) => x.at - y.at).slice(-30) }; }
  { const a = stored.pz, b = mine.pz; out.pz = !a || !b ? a || b : { ok: [...new Set([...(a.ok || []), ...(b.ok || [])])] }; }   // paiza practice: solved on either side
  // ---- the rest of the record, so that two DEVICES (js/sync.js) lose nothing either (2026-12-14, ADR 0017) ----
  const union = (a, b, pick) => { const o = Object.assign({}, a || {}); Object.entries(b || {}).forEach(([k, v]) => { o[k] = k in o && o[k] != null && v != null ? pick(o[k], v) : (v != null ? v : o[k]); }); return o; };
  const uniq = (a, b, cap) => { const u = [...new Set([...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])])]; return cap ? u.slice(-cap) : u; };
  out.lessons = union(stored.lessons, mine.lessons, (x, y) => {   // a finished lesson stays finished; then the later review plan
    const a = x || {}, b = y || {}; if (!!a.done !== !!b.done) return a.done ? Object.assign({}, b, a) : Object.assign({}, a, b);
    const w = (b.due || 0) >= (a.due || 0) ? Object.assign({}, a, b) : Object.assign({}, b, a); if (a.ex || b.ex) w.ex = a.ex || b.ex; return w; });
  out.rank = union(stored.rank, mine.rank, (x, y) => {   // rank tests: the better best, every try (newest first, 10)
    const better = (y.best || 0) > (x.best || 0) ? y : x, hist = [...(x.hist || []), ...(y.hist || [])].filter((h, i, all) => all.findIndex(z => z.at === h.at) === i).sort((p, q) => (q.at || 0) - (p.at || 0)).slice(0, 10);
    return Object.assign({}, x, y, { best: better.best || 0, bestP: better.bestP || 0, hist }); });
  out.asg = union(stored.asg, mine.asg, (x, y) => { const d = x.d && y.d ? (x.d <= y.d ? x : y) : x.d ? x : y.d ? y : null;   // 課題: started the earliest, done on either side
    return Object.assign({}, x, y, d ? { d: d.d, r: d.r, x: d.x } : {}, { s: Math.min(x.s || Infinity, y.s || Infinity) === Infinity ? undefined : Math.min(x.s || Infinity, y.s || Infinity) }); });
  out.qb = union(stored.qb, mine.qb, (x, y) => { const lx = (x.log || []).length, ly = (y.log || []).length, w = ly >= lx ? Object.assign({}, x, y) : Object.assign({}, y, x);   // battles: the side that did more
    if (x.joined || y.joined) w.joined = true; return w; });
  { const a = stored.qbAch || {}, b = mine.qbAch || {}; if (stored.qbAch || mine.qbAch) { out.qbAch = Object.assign({}, a, b); ['joined', 'top', 'mvp', 'done'].forEach(k => { out.qbAch[k] = uniq(a[k], b[k], 200); }); } }
  out.dex = union(stored.dex, mine.dex, (x, y) => Math.min(x, y));   // the monster book: met the earliest
  if (stored.xpx || mine.xpx) out.xpx = mergeXpx(stored.xpx, mine.xpx);
  if (stored.days || mine.days) out.days = mergeDays(stored.days, mine.days);   // today's mission counts
  { const a = stored.ms, b = mine.ms; if (a || b) out.ms = !a ? b : !b ? a : (+b.d > +a.d ? b : a); }   // today's missions: the newer day; the same day: as stored   // XP of battles and tests: every key, the larger (ADR 0022)
  out.dexBoss = union(stored.dexBoss, mine.dexBoss, (x, y) => Math.min(x, y));
  out.sky = union(stored.sky, mine.sky, (x, y) => Math.min(x, y));   // 星座盤: the stars opened (ADR 0027)
  out.knMiss = mergeKnMiss(stored.knMiss, mine.knMiss);   // まちがえた知識問題 (ADR 0032)
  out.wrongAt = union(stored.wrongAt, mine.wrongAt, (x, y) => Math.max(x, y));
  out.exTry = union(stored.exTry, mine.exTry, (x, y) => ((y.at || 0) >= (x.at || 0) ? y : x));
  out.qbSeen = uniq(stored.qbSeen, mine.qbSeen, 5);
  const testState = (x, y) => {   // a sent test going on (SQL実力テスト, 紙テストの問題): the finished one; else the one further on
    if (!!x.end !== !!y.end) return x.end ? x : y; if (x.seed !== y.seed) return (x.t0 || 0) <= (y.t0 || 0) ? x : y;
    const n = v => Object.keys(v.done || {}).length + Object.keys(v.skip || {}).length; return n(y) >= n(x) ? Object.assign({}, x, y, { done: Object.assign({}, x.done, y.done), ans: Object.assign({}, x.ans, y.ans) }) : x; };
  out.sk = union(stored.sk, mine.sk, testState);
  out.pp = union(stored.pp, mine.pp, testState);
  { const ck = mergeCkHist(stored.ckHist, mine.ckHist); if (ck.length) out.ckHist = ck; else delete out.ckHist; }   // 確認テストの結果 (ADR 0018)
  if (out.hero && stored.hero && mine.hero) {   // the avatar collection: kept from both sides (newest 5)
    const box = [...(stored.hero.box || []), ...(mine.hero.box || [])].filter(v => v && v.a).filter((v, i, all) => all.findIndex(z => z.at === v.at) === i).sort((p, q) => (q.at || 0) - (p.at || 0)).slice(0, 5);
    if (box.length) out.hero = Object.assign({}, out.hero, { box });
  }
  ['lessons', 'rank', 'asg', 'qb', 'dex', 'dexBoss', 'wrongAt', 'exTry', 'sk', 'pp', 'xpx', 'days', 'ms', 'sky', 'knMiss'].forEach(k => { if (!stored[k] && !mine[k]) delete out[k]; });
  if (!stored.qbSeen && !mine.qbSeen) delete out.qbSeen;
  out.drafts = mine.drafts || {};   // drafts belong to the tab (a removed draft must not come back)
  return out;
}
/** what goes to the server (js/sync.js): the record without the editor drafts (they belong to this device) */
export function progressForServer(p) { const o = Object.assign({}, p); delete o.drafts; return o; }
export function saveProgress(p) {
  const stored = Store.get(KEYS.progress, null);
  const merged = stored ? mergeProgress(Object.assign({ solved: {}, wrong: {}, drafts: {}, answers: {}, lessons: {}, drill: {} }, stored), p) : p;
  Object.assign(p, merged);   // this tab sees the other tab's work too
  Store.set(KEYS.progress, p);
}

/** a lesson is complete when the example, fill, order and 2 write problems are solved */
export function lessonState(progress, problems) {
  const solved = problems.map(p => !!progress.solved[p.id]);
  const by = st => problems.filter((p, i) => p.stage === st && solved[i]).length;
  // each kind of problem the lesson has must be solved: example, fill-in, ordering, 2 writing (or 3 questions in Lesson 0)
  const has = st => problems.some(p => p.stage === st);
  const need = { demo: 1, fill: 1, order: 1, write: 2, quiz: 3 };
  // a class's own format: every problem it gives must be solved
  const done = problems.some(p => p.fmt) ? solved.every(Boolean) : Object.entries(need).every(([st, n]) => !has(st) || by(st) >= n);
  return { solved, count: solved.filter(Boolean).length, done };
}
export function markLessonDone(progress, key) {
  const L = progress.lessons[key] || {};
  if (!L.done) progress.lessons[key] = { done: Date.now(), ivl: 1, due: today() + DAY };
}
/** after a review problem: success doubles the interval, failure brings it back to tomorrow */
export function reviewResult(progress, key, ok) {
  const L = progress.lessons[key];
  if (!L) return;
  if (ok) { L.ivl = Math.min(60, Math.round((L.ivl || 1) * 2.5)); L.due = today() + L.ivl * DAY; }
  else { L.ivl = 1; L.due = today() + DAY; }
}
export function dueLessons(progress) {
  const t = today();
  return Object.entries(progress.lessons).filter(([, L]) => L.done && L.due <= t).map(([k]) => k);
}
export function bumpStreak(progress) {
  const t = today();
  const s = progress.streak || { day: 0, n: 0 };
  if (s.day === t) return;
  s.n = s.day === t - DAY ? s.n + 1 : 1;
  s.day = t;
  progress.streak = s;
}
