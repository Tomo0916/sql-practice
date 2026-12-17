/* =========================================================
 * quick.js — the quick test (クイックテスト): a few problems for the whole
 * class at once. Students who reach the pass line may take a break; the
 * teacher sees who has passed. Kept on the class row as
 *   quick = { id, seed, slots, at, n, pass, end }   (null = no quick test running)
 *   id    — this round (a new id each time the teacher starts one)
 *   seed  — makes the problems; slots — the test, one per problem: { k: lesson, st: kind, i: which one }
 *           (kinds: fill, order1, order2, write; i = position in that lesson's shuffled problems of that kind,
 *           so the teacher can swap a problem for another of the same lesson and kind)
 *           a shape mix (型ミックス) test: slots { b: shape, k: its lesson, st: kind, i }, the problems of that basic shape
 *   (older tests: code + pick — the check-test code of a shuffled pool and positions in it)
 *   lv on a slot — (optional) the difficulty (lessons.js levelsOf): the lesson's problems of that level
 *   tb   — (optional) one table for every problem: a table name, or the key of a pair of tables for JOIN
 *   lv, once — (optional) a level test: the chapters (numbers in level.js) it measures; only the first answer to each problem counts
 *   n    — number of problems;  pass — right answers needed to pass (≤ n)
 *   at   — start time (server time, ISO): a few seconds after the teacher presses start,
 *          so everyone begins together after a countdown
 *   end  — time limit (ISO) or null
 * Answers go to the class log as stage 'quick' with problem_id quick:<id>:<n>.
 * Retrying is allowed: a problem counts when it is answered right before the end.
 * (No DOM here: tools-next/check.mjs tests it in Node.)
 * ========================================================= */
import { fmtClock } from './timer.js';
import { normCheck, decodeCheck, buildCheck } from './check.js';
import { randomCode, stagesOf, LESSON_BY_KEY, FORMAT_KEYS, FORMAT_MAX, makeRng } from './engine.js';
import { tableSets, makeProblem } from './mastery.js';
import { BASIC_BY_KEY, basicProblem } from './basics.js';
import { bandLevel } from './lessons.js';
import { PD_BY_KEY, pdPool } from './pandas.js';
import { knProblems, topicsOfLesson, knSig } from './know.js';

export const QUICK_COUNTS = [1, 2, 3, 4, 5];
export const QUICK_LIMITS = [0, 3, 5, 10, 15];   // minutes; 0 = no limit
export const QUICK_COUNTDOWN = 10;                // seconds before everyone starts (longer than the students' 5-second check, so nobody starts late)
export const QUICK_GRACE = 5000;                  // ms after the end an answer still counts (it was on its way)
export const QUICK_PRESETS = ['write', 'mix', 'order'];   // easy set-up: the kinds of problems
export const quickOn = c => !!(c && c.quick && c.quick.id && ((Array.isArray(c.quick.slots) && c.quick.slots.length) || decodeCheck(c.quick.code)));
export const quickPid = (id, i) => `quick:${id}:${i}`;
export const passOf = q => Math.max(1, Math.min(q.n, +q.pass || q.n));


/* ---------- the problems: one pool per lesson and kind, slots that point into the pools ---------- */
export const KINDS = FORMAT_KEYS;   // fill, order1, order2, write
const setOf = (engine, tb) => (tb ? tableSets(engine).find(x => x.key === tb) || null : null);
/** the lessons a quick test on one table can use (null = any table: every lesson) */
export const tableLessons = (engine, tb) => { const set = setOf(engine, tb); return set ? set.lessons : null; };
/** the kinds a lesson has (Lesson 2 and data analysis have no fill-in / ordering); with a table: none when the lesson cannot use it */
export function kindsOf(key, engine, tb) {
  if (PD_BY_KEY[key]) return ['write'];   // the Python course: write the code (any table)
  const l = LESSON_BY_KEY[key]; if (!l || l.kind === 'quiz') return [];
  if (tb && engine) { const set = setOf(engine, tb); if (!set || !set.lessons.includes(key)) return []; }
  const own = stagesOf(l);
  return KINDS.filter(k => k === 'write' || (k === 'fill' ? own.includes('fill') : own.includes('order')));
}
const poolCache = new Map();
/** all the problems of one lesson and kind, shuffled by the seed (up to FORMAT_MAX); tb = only on that table */
/** the level of a lesson for a band of the whole test */
export const levelFor = (key, band) => bandLevel(key, band);   // 基本 · 標準 · 発展 → the lesson's own level
export function kindPool(engine, key, st, seed, tb, lv) {   // lv: the lesson's own level (0 = any)
  const id = `${key}|${st}|${seed}|${tb || ''}|${lv || ''}`;
  if (poolCache.has(id)) return poolCache.get(id);
  const f = { fill: 0, order1: 0, order2: 0, write: 0 }; f[st] = FORMAT_MAX;
  let out = [];
  if (kindsOf(key, engine, tb).includes(st)) {
    const seen = new Set();
    if (tb || lv) {   // one table, or one level: new problems of the lesson made for it
      const lesson = LESSON_BY_KEY[key], sets = tb ? [setOf(engine, tb).ds] : engine.themesFor(lesson);
      for (let i = 0; i < FORMAT_MAX * 6 && out.length < FORMAT_MAX; i++) {
        const ds = sets[i % sets.length], theme = ds.table || ds.key, sd = `QT${seed}|${key}|${st}|${lv || ''}|${i}`;
        const p = lv ? engine.genLevel(lesson, ds, sd, lv) : engine.genOne(lesson, ds, sd); if (!p) continue;
        const pr = makeProblem(engine, lesson, p, theme, st);
        if (pr && !seen.has(pr.sql)) { seen.add(pr.sql); out.push(Object.assign(pr, { id: `check:${seed}:${tb || 'lv' + lv}:${pr.id}`, kind: 'practice', test: true, src: pr.id, lv })); }
      }
    } else out = buildCheck(engine, normCheck({ lessons: [key], f, max: 0, seed }), `${seed}${st}`).filter(p => !seen.has(p.sql) && seen.add(p.sql));
  }
  if (poolCache.size > 400) poolCache.clear();
  poolCache.set(id, out);
  return out;
}
const SHAPE_POOL = 12;   // problems per shape and kind (a test of a few shapes can still have 15 problems)
/** the problems of one basic shape (基礎の型) in one kind, for a shape-mix quick test (up to SHAPE_POOL) */
export function shapePool(engine, b, st, seed) {
  const id = `shape|${b}|${st}|${seed}`;
  if (poolCache.has(id)) return poolCache.get(id);
  const step = BASIC_BY_KEY[b], out = [], seen = new Set();
  if (step) {
    const f = step.formats.includes(st) ? step.formats.indexOf(st) : step.formats.length - 1;
    for (let i = 0; i < SHAPE_POOL * 3 && out.length < SHAPE_POOL; i++) {
      const p = basicProblem(engine, b, f, `QS${seed}|${i}`);
      const key = p && (p.af === 'awrite' ? p.shape : `${p.shape}|${p.af}|${p.gap ? p.gap.at : i}`);   // writing: each variant once; a gap or an order: each one once
      if (p && !seen.has(key)) { seen.add(key); out.push(Object.assign(p, { id: `shape:${seed}:${b}:${i}`, test: true, src: p.id, dedupe: key })); }
    }
  }
  if (poolCache.size > 400) poolCache.clear();
  poolCache.set(id, out);
  return out;
}
/** the kind a shape gives for a wanted kind (a shape without ordering → write) */
export const shapeKind = (b, st) => { const step = BASIC_BY_KEY[b]; return step && step.formats.includes(st) ? st : 'awrite'; };   // the shapes are all in words
/** the pool a slot points into */
/** a lesson of the Python course: its problems, shaped like the others (stage write, dedupe on the code) */
const pyPoolCache = new Map();
function pyPool(key, seed) {
  const id = `${key}|${seed}`;
  if (!pyPoolCache.has(id)) { if (pyPoolCache.size > 200) pyPoolCache.clear(); pyPoolCache.set(id, pdPool(key, seed).map(p => Object.assign({}, p, { py: true, stage: 'write', dedupe: p.code, kind: 'practice', test: true }))); }
  return pyPoolCache.get(id);
}
/** SQLの知識 (ADR 0030): a lesson's knowledge questions as problems of a quick test (first answer only) */
const KN_POOL = 12;
export function knPool(key, seed) {
  const id = `kn|${key}|${seed}`;
  if (!poolCache.has(id)) { if (poolCache.size > 400) poolCache.clear(); poolCache.set(id, knProblems(key, `QK${seed}|${key}`, KN_POOL).map(p => Object.assign(p, { test: true, dedupe: knSig(p.kn) }))); }
  return poolCache.get(id);
}
export const KN_QUICK = [0, 1, 2, 3, 5, 10];   // knowledge questions a quick test can add
/** n knowledge slots spread over the lessons that have topics (a quick test's last problems) */
export function knSlots(lessons, n, seed) {   // seed: the test's; the same question twice (lessons share topics) is skipped
  const ls = (lessons || []).filter(k => topicsOfLesson(k).length), out = [], used = {}, seen = new Set();
  for (let j = 0, tries = 0; ls.length && out.length < n && tries < n * KN_POOL; j++, tries++) {
    const k = ls[j % ls.length]; used[k] = used[k] || 0;
    while (used[k] < KN_POOL) { const i = used[k]++, p = seed !== undefined ? knPool(k, seed)[i] : null; if (p && seen.has(p.dedupe)) continue; if (p) seen.add(p.dedupe); out.push({ k, st: 'know', i }); break; }
  }
  return out;
}
const poolOf = (engine, x, seed, tb) => (x.st === 'know' ? knPool(x.k, seed) : x.b ? shapePool(engine, x.b, x.st, seed) : PD_BY_KEY[x.k] ? pyPool(x.k, seed) : kindPool(engine, x.k, x.st, seed, tb, x.lv));
const SIMPLE_KINDS = { write: ['write'], mix: ['fill', 'order1', 'write'], order: ['order1', 'order2'] };
/** the first position of a lesson's pool of this kind that is free: not used, and not the same query as another slot (a fill-in and a write of one query would give it away) */
function freeIndex(engine, x, seed, slots, from = 0, skip = -1, tb) {
  const pool = poolOf(engine, x, seed, tb);
  const keyOf = p => (p && (p.dedupe || p.sql));
  const sqls = new Set(slots.filter((y, m) => m !== skip).map(y => keyOf(poolOf(engine, y, seed, tb)[y.i])));
  for (let step = 0; step < pool.length; step++) {
    const i = (from + step) % pool.length;
    if (!sqls.has(keyOf(pool[i])) && !slots.some((y, m) => m !== skip && (y.b || '') === (x.b || '') && (y.lv || 0) === (x.lv || 0) && y.k === x.k && y.st === x.st && y.i === i)) return i;
  }
  return null;
}
/** easy set-up: n problems spread over the lessons, of the kinds of a preset */
export function simpleSlots(engine, lessons, n, kind, seed, tb, lv) {
  const kinds = SIMPLE_KINDS[kind] || SIMPLE_KINDS.write, out = [];
  lessons = lessons.filter(k => kindsOf(k, engine, tb).length);
  if (!lessons.length) return out;
  for (let r = 0; r < FORMAT_MAX * kinds.length && out.length < n; r++) for (let j = 0; j < lessons.length && out.length < n; j++) {
    const k = lessons[j], st0 = kinds[(j + r) % kinds.length], st = kindsOf(k, engine, tb).includes(st0) ? st0 : 'write';
    const x = lv ? { k, st, lv: levelFor(k, lv), bd: lv } : { k, st }, i = freeIndex(engine, x, seed, out, 0, -1, tb);
    if (i !== null) out.push(Object.assign(x, { i }));
  }
  return out;
}
/** n split by ratios, whole numbers that add up to n (the largest remainders get the rest) */
export function splitBy(n, ratios) {
  const sum = ratios.reduce((a, b) => a + b, 0) || 1, raw = ratios.map(r => (n * r) / sum), out = raw.map(Math.floor);
  let left = n - out.reduce((a, b) => a + b, 0);
  raw.map((x, i) => [x - Math.floor(x), i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).forEach(([, i]) => { if (left > 0) { out[i]++; left--; } });
  return out;
}
/* ---------- counts by difficulty (問題の組み立て): [基本, 標準, 発展] ---------- */
export const DIF_RATIOS = { basic: [1, 0, 0], easy: [3, 2, 0], even: [1, 1, 1], hard: [1, 2, 2] };
/* counts by kind and difficulty: { fill | order1 | order2 | write: [基本, 標準, 発展] } (all lessons), or per lesson { lesson: that } */
export const QK = ['fill', 'order1', 'order2', 'write'];
export const KIND_RATIOS = { write: [0, 0, 0, 1], order: [0, 1, 1, 0], ow: [0, 1, 1, 2], all: [1, 1, 1, 1] };
/** the counts shared out over the lessons that have each kind, the lesson with fewest problems first (in order) */
export function spreadGrid(engine, lessons, cnt, tb) {
  const g = {}, used = {}; lessons.forEach(k => { g[k] = {}; QK.forEach(st => { g[k][st] = [0, 0, 0]; }); used[k] = 0; });
  QK.forEach(st => { const ok = lessons.filter(k => kindsOf(k, engine, tb).includes(st));
    if (!ok.length) return;
    [0, 1, 2].forEach(b => { for (let n = 0; n < ((cnt[st] || [])[b] || 0); n++) { const k = ok.reduce((a, x) => (used[x] < used[a] ? x : a), ok[0]); g[k][st][b]++; used[k]++; } }); });
  return g;
}
/** a test from counts per lesson, kind and band: the lessons in the teacher's order; in a lesson easier first, fill-ins, then orderings, then writing */
export function gridSlots(engine, grid, order, seed, tb) {
  const out = [];
  for (const k of order) for (let b = 1; b <= 3; b++) for (const st of QK) {
    const n = (((grid[k] || {})[st]) || [])[b - 1] || 0;
    if (!n || !kindsOf(k, engine, tb).includes(st)) continue;
    for (let w = 0; w < n; w++) {
      const x = PD_BY_KEY[k] ? { k, st: 'write' } : { k, st, lv: levelFor(k, b), bd: b }, i = freeIndex(engine, x, seed, out, 0, -1, tb);   // Python: no levels
      if (i !== null) out.push(Object.assign(x, { i }));
    }
  }
  return out;
}
/** a shape test from counts per kind [fill, order, write]: the shapes in turn, fill-ins first */
export function shapeCountSlots(engine, shapes, cnt, seed) {
  shapes = makeRng(`shapes|${seed}`).shuffle(shapes.filter(b => BASIC_BY_KEY[b])); const out = [];
  if (!shapes.length) return out;
  let j = 0;
  ['afill', 'aorder', 'awrite'].forEach((want, f) => {
    for (let w = 0, tries = 0; w < (cnt[f] || 0) && tries < shapes.length * 4; tries++, j++) {
      const b = shapes[j % shapes.length], x = { b, k: BASIC_BY_KEY[b].lesson, st: shapeKind(b, want) }, i = freeIndex(engine, x, seed, out, 0, -1, '');
      if (i !== null) { out.push(Object.assign(x, { i })); w++; }
    }
  });
  return out;
}
/** the counts of an older set-up (n problems of one kind, 'mix' = the three in turn) */
export const shapeCountsOf = (n, kind) => (kind === 'afill' ? [n, 0, 0] : kind === 'aorder' ? [0, n, 0] : kind === 'awrite' ? [0, 0, n] : [Math.ceil(n / 3), Math.ceil((n - Math.ceil(n / 3)) / 2), n - Math.ceil(n / 3) - Math.ceil((n - Math.ceil(n / 3)) / 2)]);
/** a shape-mix test: n problems over the shapes, each shape in turn; kind 'mix' = fill-in → ordering → write in turn */
export const SHAPE_KINDS = ['mix', 'afill', 'aorder', 'awrite'];
export const SHAPE_COUNTS = [3, 5, 8, 10, 15];
export function shapeSlots(engine, shapes, n, kind, seed) {
  shapes = makeRng(`shapes|${seed}`).shuffle(shapes.filter(b => BASIC_BY_KEY[b])); const out = [];   // a different order of shapes each time: with few problems, every shape can come up
  if (!shapes.length) return out;
  const cyc = kind === 'mix' ? ['afill', 'aorder', 'awrite'] : [kind];
  for (let r = 0; r < SHAPE_POOL * 3 && out.length < n; r++) for (let j = 0; j < shapes.length && out.length < n; j++) {
    const b = shapes[j], st = shapeKind(b, cyc[(r + j) % cyc.length]), x = { b, k: BASIC_BY_KEY[b].lesson, st };
    const i = freeIndex(engine, x, seed, out, 0, -1, '');
    if (i !== null) out.push(Object.assign(x, { i }));
  }
  return out;
}
/** detailed set-up: per lesson, how many of each kind  { lessonKey: { fill, order1, order2, write } } */
export function detailSlots(engine, per, order, seed, tb, lv) {
  const out = [];
  for (const k of order) {
    const c = per[k] || {};
    for (const st of KINDS) {
      const want = kindsOf(k, engine, tb).includes(st) ? Math.max(0, Math.min(FORMAT_MAX, +c[st] || 0)) : 0;
      for (let w = 0; w < want; w++) { const x = lv ? { k, st, lv: levelFor(k, lv), bd: lv } : { k, st }, i = freeIndex(engine, x, seed, out, 0, -1, tb); if (i === null) break; out.push(Object.assign(x, { i })); }
    }
  }
  return out;
}
/** the slots with the teacher's swaps { slotNumber: i } (only free positions) */
export function applySwaps(engine, slots, swaps, seed, tb) {
  const out = slots.map(x => Object.assign({}, x));
  Object.entries(swaps || {}).forEach(([j, i]) => {
    const x = out[+j]; if (!x || !Number.isInteger(i)) return;
    if (freeIndex(engine, x, seed, out, i, +j, tb) === i) x.i = i;
  });
  return out;
}
/** another problem of the same lesson and kind for slot j (null when there is none) */
export function nextFree(engine, slots, j, seed, tb) {
  const x = slots[j], i = freeIndex(engine, x, seed, slots, x.i + 1, j, tb);
  return i === null || i === x.i ? null : i;
}
export function slotProblems(engine, seed, slots, tb) {
  return relabel(slots.map(x => poolOf(engine, x, seed, tb)[x.i]).filter(Boolean));
}
/** "Write 1, 2 …" counted inside the test (not the lesson's own numbers) */
function relabel(list) {
  const seen = {};
  return list.map(p => { const k = p.stage === 'order' ? 'order' + (p.level || 1) : p.stage; seen[k] = (seen[k] || 0) + 1; return Object.assign({}, p, { wn: seen[k], of: 1 }); });
}
export const QUICK_MAX_SEC = 3 * 3600;            // the longest time limit
/** a length of time for people: whole minutes through `minutes(n)` (the language's own "5 min"), otherwise 1:30 */
export const spanText = (sec, minutes) => (sec % 60 === 0 ? minutes(sec / 60) : fmtClock(sec));
/** the time limit of a test in seconds (0 = none) */
export const limitSecOf = q => (q && q.end ? Math.max(1, Math.round((new Date(q.end).getTime() - new Date(q.at).getTime()) / 1000)) : 0);
/** a new quick test: { seed, slots, pass, limitSec (or limit in minutes) }; nowMs = the server's time; it starts after the countdown */
export function newQuick(d, nowMs) {
  const at = (nowMs || Date.now()) + QUICK_COUNTDOWN * 1000, n = d.slots.length;
  const sec = Math.min(QUICK_MAX_SEC, Math.max(0, Math.round(d.limitSec !== undefined ? +d.limitSec || 0 : (+d.limit || 0) * 60)));
  return { id: randomCode(5), seed: d.seed, ...(Array.isArray(d.lv) && d.lv.length ? { lv: d.lv.slice(), once: true } : {}), ...(d.tb ? { tb: d.tb } : {}), slots: d.slots.map(x => (x.b ? { b: x.b, k: x.k, st: x.st, i: x.i } : x.lv ? { k: x.k, st: x.st, i: x.i, lv: x.lv, bd: x.bd } : { k: x.k, st: x.st, i: x.i })), at: new Date(at).toISOString(), n,
    pass: Math.max(1, Math.min(n, +d.pass || n)), end: sec ? new Date(at + sec * 1000).toISOString() : null };
}
/** the problems of a quick test, with their quick ids (answers hidden until it is over) */
export function quickProblems(engine, q) {
  if (!q) return [];
  let list;
  if (Array.isArray(q.slots)) list = slotProblems(engine, q.seed, q.slots, q.tb || '');
  else {   // an older test: a shuffled pool and positions in it
    const cfg = decodeCheck(q.code); if (!cfg) return [];
    const pool = buildCheck(engine, cfg, cfg.seed);
    list = relabel((q.pick || pool.slice(0, q.n).map((p, i) => i)).map(j => pool[j]).filter(Boolean));
  }
  return list.map((p, i) => Object.assign({}, p, { id: quickPid(q.id, i), quick: q.id, qn: i }));
}
/** 'wait' (countdown) | 'run' | 'up' (time is over) at this moment (ms, server time) */
export function quickPhase(q, nowMs) {
  if (!q) return 'none';
  if (nowMs < new Date(q.at).getTime()) return 'wait';
  if (q.end && nowMs > new Date(q.end).getTime()) return 'up';
  return 'run';
}
/**
 * Who has passed: from the class log (rows with stage 'quick'). Answers after the end
 * (plus a few seconds on the way) do not count.
 * → Map user_id → { ok: Set of problem numbers solved, tries, first, last, done (time the pass line was reached), all (time all were solved) }
 */
export function quickProgress(attempts, q) {
  const out = new Map();
  if (!q) return out;
  const pre = `quick:${q.id}:`, pass = passOf(q);
  const stop = stopOf(q);
  attempts.filter(a => a.problem_id && a.problem_id.startsWith(pre) && new Date(a.created_at).getTime() <= stop)
    .sort((a, b) => (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : (a.id || 0) - (b.id || 0)))
    .forEach(a => {
      const i = +a.problem_id.slice(pre.length);
      const s = out.get(a.user_id) || { ok: new Set(), seen: new Set(), tries: 0, first: a.created_at, done: null, all: null, last: a.created_at };
      if (q.once && s.seen.has(i)) return;   // a level test: only the first answer counts
      s.seen.add(i); s.tries++; s.last = a.created_at;
      if (a.ok) s.ok.add(i);
      if (!s.done && (q.once ? s.seen.size >= q.n : s.ok.size >= pass)) s.done = a.created_at;   // a level test: done = every problem answered
      if (!s.all && s.ok.size >= q.n) s.all = a.created_at;
      out.set(a.user_id, s);
    });
  return out;
}

/* ---------- results: after (or during) a quick test ----------
 * The class keeps a list of its quick tests (quick_log, newest first; each entry is the test
 * itself plus `stopped` when the teacher ended it). The answers stay in the class log, so the
 * result of an old test can be worked out again at any time (until the log is cleared). */
export const QUICK_LOG_MAX = 30;
/** the list with this test put in (new) or replaced (same id) */
export function logPut(log, q) {
  const rest = (Array.isArray(log) ? log : []).filter(x => x && x.id && x.id !== q.id);
  return [q, ...rest].slice(0, QUICK_LOG_MAX);
}
export const logDrop = (log, id) => (Array.isArray(log) ? log : []).filter(x => x && x.id !== id);
/** the moment answers stop counting: the time limit, or when the teacher ended the test */
const stopOf = q => Math.min(q.end ? new Date(q.end).getTime() + QUICK_GRACE : Infinity, q.stopped ? new Date(q.stopped).getTime() + QUICK_GRACE : Infinity);
/**
 * The result of a quick test.
 * attempts = the class log (rows of stage 'quick'), members = [{ user_id, nickname }]
 * → { rows: one per member [{ user_id, nickname, started, ok: [true/false per problem], tries: [answers per problem], score, passed, ms (to the pass line) }],
 *     perQ: one per problem [{ solved, tried, rate (of those who started), tries (answers by everyone), wrong: [{ sql, reason, n }] the most common wrong answers }],
 *     started, passed, avg (right answers per student who started) }
 */
export function quickStats(attempts, q, members) {
  const n = q.n, pass = passOf(q), pre = `quick:${q.id}:`, stop = stopOf(q), t0 = new Date(q.at).getTime();
  const mine = attempts.filter(a => a.problem_id && a.problem_id.startsWith(pre) && new Date(a.created_at).getTime() <= stop)
    .sort((a, b) => (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : (a.id || 0) - (b.id || 0)));
  const by = new Map();
  const wrong = Array.from({ length: n }, () => new Map());
  for (const a of mine) {
    const i = +a.problem_id.slice(pre.length);
    if (!(i >= 0 && i < n)) continue;
    const s = by.get(a.user_id) || { ok: Array(n).fill(false), tries: Array(n).fill(0), at: null };
    if (s.ok[i] || (q.once && s.tries[i])) continue;   // answers after the first right one are looking back; a level test counts the first answer only
    s.tries[i]++;
    if (a.ok) { s.ok[i] = true; if (!s.at && s.ok.filter(Boolean).length >= pass) s.at = new Date(a.created_at).getTime(); }
    else if (a.sql) {
      const key = String(a.sql).replace(/\s+/g, ' ').trim();
      const w = wrong[i].get(key) || { sql: key, reason: a.reason || null, n: 0, who: new Set() };
      w.n++; w.who.add(a.user_id); wrong[i].set(key, w);
    }
    by.set(a.user_id, s);
  }
  const rows = members.map(m => {
    const s = by.get(m.user_id);
    const score = s ? s.ok.filter(Boolean).length : 0;
    return { user_id: m.user_id, nickname: m.nickname, started: !!s, ok: s ? s.ok : Array(n).fill(false), tries: s ? s.tries : Array(n).fill(0), score, passed: !!s && score >= pass, ms: s && s.at ? Math.max(0, s.at - t0) : null };
  });
  const started = rows.filter(r => r.started);
  const perQ = Array.from({ length: n }, (_, i) => {
    const tried = started.filter(r => r.tries[i] > 0).length, solved = started.filter(r => r.ok[i]).length;
    return { solved, tried, rate: started.length ? solved / started.length : 0, tries: started.reduce((a, r) => a + r.tries[i], 0),
      wrong: [...wrong[i].values()].map(w => ({ sql: w.sql, reason: w.reason, n: w.who.size })).sort((a, b) => b.n - a.n || (a.sql < b.sql ? -1 : 1)).slice(0, 3) };
  });
  return { rows, perQ, started: started.length, passed: rows.filter(r => r.passed).length, avg: started.length ? started.reduce((a, r) => a + r.score, 0) / started.length : 0 };
}
/** the result as CSV (for a spreadsheet): one row per student. head = column names [name, score, passed, time, tries] */
export function quickCSV(stats, q, head) {
  // a name that starts like a formula gets a ' in front, so a spreadsheet shows it as text
  const cell = v => { let s = String(v == null ? '' : v); if (/^[=+\-@]/.test(s)) s = `'${s}`; return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const qs = Array.from({ length: q.n }, (_, i) => `Q${i + 1}`);
  const lines = [[head[0], head[1], head[2], head[3], ...qs, head[4]]];
  for (const r of stats.rows) lines.push([r.nickname, r.started ? r.score : '', r.started ? (r.passed ? 1 : 0) : '', r.ms === null ? '' : Math.round(r.ms / 1000), ...r.ok.map((o, i) => (r.started ? (o ? 1 : r.tries[i] ? 0 : '') : '')), r.started ? r.tries.reduce((a, b) => a + b, 0) : '']);
  return '﻿' + lines.map(l => l.map(cell).join(',')).join('\r\n') + '\r\n';
}
/** the shape of a test, to make another like it: { lessons: [keys in order], per: { key: { fill, order1, order2, write } } } */
export function slotsShape(slots) {
  const lessons = [], per = {};
  for (const x of slots || []) {
    if (!per[x.k]) { per[x.k] = { fill: 0, order1: 0, order2: 0, write: 0 }; lessons.push(x.k); }
    per[x.k][x.st] = (per[x.k][x.st] || 0) + 1;
  }
  return { lessons, per };
}

/* ---------- a level test sent to the class: 3 writing problems for each chosen chapter ---------- */
import { LV_CHAPTERS, testLessons } from './level.js';
export function levelSlots(engine, chapters, seed, tb) {
  const per = {}, order = [];
  chapters.slice().sort((a, b) => a - b).forEach(c => testLessons(LV_CHAPTERS[c]).forEach(k => { if (!per[k]) { per[k] = { write: 0 }; order.push(k); } per[k].write++; }));
  return detailSlots(engine, per, order, seed, tb);
}
/** a student's results of a level test → the level's profile: right answers per chapter (chapters not in the test keep `prev`) */
export function levelProfile(items, done, chapters, prev) {
  const prof = LV_CHAPTERS.map((c, i) => (prev && prev[i] !== undefined ? prev[i] : null));
  chapters.forEach(c => { prof[c] = items.filter(p => LV_CHAPTERS.indexOf(LESSON_BY_KEY[p.lesson].ch) === c && done[p.qn]).length; });
  return prof;
}
