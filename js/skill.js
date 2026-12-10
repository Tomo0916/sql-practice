/* =========================================================
 * skill.js — SQL実力テスト (a basic SQL skill test, sent to the class as 配信 type 'skill').
 * One test in five stages, from reading to fixing; where a student stops shows the level.
 *   1 読める        choose the SQL that fits the question (4 options)   20 pts
 *   2 組み立てる    order the pieces                                    20 pts
 *   3 部分を書く    fill in the blanks                                  20 pts
 *   4 全部書く      write the SQL                                       24 pts
 *   5 直す・応用    fix a wrong SQL, a subquery                          16 pts   = 100
 * The number of problems follows the time limit (SK_COUNTS: 30 min 13 · 45 min 19 · 60 min 25); a stage's points
 * are shared by its problems. Only the first answer counts (an SQL that does not run is not an answer: it can be fixed).
 * A stage is passed with skPassN right answers (about 70 %); the level = the stages passed in a row from the first (0–5).
 * No JOIN (2026-12-10, the teacher's choice). Each student gets other problems (seed), the same plan.
 * The class log: as:<id>:done with reason "<score>/100 Lv<n>" and d = { s, lv, r, m } — m: the minutes, r: one character per
 * problem in the plan's order ('1' right, '0' wrong, '-' no answer). No DOM (check.mjs tests it).
 * ========================================================= */
import { LESSON_BY_KEY, makeRng, grade } from './engine.js';
import { bandLevel } from './lessons.js';
import { capPieces } from './rank.js';
import { choiceTask, SWAPS } from './battle.js';

/* each stage: its points (the same whatever the time), its kind, and the lessons it asks in order (lesson, band) —
 * a shorter test takes the first ones of each list, a longer one more */
export const SK_STAGES = [
  { k: 'read', type: 'choice', max: 20, pool: [['select', 1], ['where', 1], ['orderby', 1], ['like', 1], ['limit', 1], ['between', 1]] },
  { k: 'build', type: 'order', max: 20, pool: [['andor', 2], ['orderby', 2], ['limit', 2], ['between', 2], ['null', 2]] },
  { k: 'part', type: 'fill', max: 20, pool: [['like', 2], ['aggfn', 2], ['groupby', 2], ['null', 2], ['having', 2], ['between', 2]] },
  { k: 'write', type: 'write', max: 24, pool: [['andor', 2], ['wherehaving', 2], ['orderby', 3], ['having', 3], ['like', 3]] },
  { k: 'fix', type: 'mixed', max: 16, pool: [['fix', 2], ['sub1', 1], ['fix', 2]] },
];
/** problems per stage for each time limit (minutes) */
export const SK_COUNTS = { 30: [3, 3, 3, 2, 2], 45: [5, 4, 5, 3, 2], 60: [6, 5, 6, 5, 3] };
export const SK_LIMITS = [30, 45, 60];           // minutes the teacher can choose
export const SK_LIMIT = 45;
export const SK_FIX_FROM = ['null', 'andor', 'between', 'wherehaving'];   // the lessons a "fix it" problem comes from
export const SK_PIECES = 8;
export const SK_MAX = SK_STAGES.reduce((a, s) => a + s.max, 0);   // 100
export const skMin = m => (SK_COUNTS[+m] ? +m : SK_LIMIT);
export const skLimitOf = it => skMin(it && it.limit);
/** right answers that pass a stage of n problems (5 → 4, 4 → 3, 3 → 2, 2 → 1, 6 → 4) */
export const skPassN = n => Math.max(1, Math.round(n * 0.7));
/** the plan of a test of m minutes, one slot per problem: { n, stage (0–4), type, lesson, band } */
const planCache = {};
export function skPlan(m) {
  m = skMin(m);
  if (!planCache[m]) {
    const out = [];
    SK_STAGES.forEach((s, st) => { for (let j = 0; j < SK_COUNTS[m][st]; j++) { const [key, band] = s.pool[j % s.pool.length];
      out.push({ n: out.length, stage: st, type: s.type === 'mixed' ? (key === 'fix' ? 'fix' : 'write') : s.type, lesson: key, band }); } });
    planCache[m] = out;
  }
  return planCache[m];
}
export const skCount = m => skPlan(m).length;     // 30 → 13 · 45 → 19 · 60 → 25
export const SK_PLAN = skPlan(SK_LIMIT), SK_N = SK_PLAN.length;
/** the area (chapter) of a slot */
export const skArea = x => (x.type === 'fix' ? 'fix' : (LESSON_BY_KEY[x.lesson] || {}).ch || 'filter');
export const SK_AREAS = ['basics', 'filter', 'sort', 'agg', 'sub', 'fix'];

/** a wrong SQL for "fix it": one word changed so that it still runs but gives another result (or, failing that, does not run; needRun: only one that runs) */
export function skWrong(engine, prob, R, needRun = false) {
  const sql = prob.sql, exp = engine.exec(sql), runs = [], errs = [];
  const tries = [];
  if (/\bIS NULL\b/i.test(sql)) tries.push(sql.replace(/\bIS NULL\b/i, '= NULL'));
  if (/\bIS NOT NULL\b/i.test(sql)) tries.push(sql.replace(/\bIS NOT NULL\b/i, '<> NULL'));
  SWAPS.forEach(([re, to]) => { if (re.test(sql) && !/DISTINCT 1|JOIN|UNION|INTERSECT/.test(to)) tries.push(sql.replace(re, to)); });   // the mistakes people make (not the battle's tricks)
  for (const s of tries) {
    if (s === sql) continue;
    let res = null; try { res = engine.runUser(s); } catch (e) { res = null; }
    if (!res || res.error) { errs.push(s); continue; }
    let ok = true; try { ok = grade(res, exp, prob.ordered).ok; } catch (e) { ok = true; }
    if (!ok) runs.push(s);
  }
  const pool = runs.length ? runs : needRun ? [] : errs;
  return pool.length ? R.pick(pool) : null;
}

/** the problems of one student (seed) in a test of m minutes: rank-style (no hints), each with sk: slot number */
export function skProblems(engine, seed, m) {
  const out = [], seen = new Set();
  for (const x of skPlan(m)) {
    const R = makeRng(`sk|${seed}|${x.n}`);
    const keys = x.type === 'fix' ? R.shuffle(SK_FIX_FROM.slice()) : [x.lesson];
    let made = null;
    for (let a = 0; a < 60 && !made; a++) {
      const key = keys[a % keys.length], lesson = LESSON_BY_KEY[key]; if (!lesson) continue;
      const sets = engine.themesFor(lesson); if (!sets.length) continue;
      const lv = bandLevel(key, x.band), ds = sets[(R.int(0, sets.length - 1) + a) % sets.length], sd = `SK${seed}|${x.n}|${a}`;
      const p = lv ? engine.genLevel(lesson, ds, sd, lv) || engine.genOne(lesson, ds, sd) : engine.genOne(lesson, ds, sd);
      if (!p) continue;
      const prob = engine.buildProblem(lesson, p, x.type === 'order' ? 'order2' : x.type === 'fill' ? 'fill' : 'write', 0, ds.table || ds.key);
      if (!prob || seen.has(prob.sql)) continue;
      Object.assign(prob, { id: `sk:${seed}:${x.n}:${prob.id}`.slice(0, 80), kind: 'practice', test: true, rank: true, sk: x.n, src: prob.id });
      if (x.type === 'order') { const t = engine.orderTask(prob); if (!t || !t.fine) continue; prob._order = capPieces(t, SK_PIECES); }
      else if (x.type === 'fill') { let t = null; try { t = engine.fillTask(prob); } catch (e) { t = null; } if (!t || !t.answers || !t.answers.length || t.answers.some(v => !v)) continue; }
      else if (x.type === 'choice') { const c = choiceTask(engine, prob, R); if (!c) continue; Object.assign(prob, { stage: 'choice', choice: c }); }
      else {
        prob.typed = true;
        if (x.type === 'fix') { const w = skWrong(engine, prob, R, a < 40); if (!w) continue; prob.skWrong = w; prob.skNote = 'sk.fixNote'; }
      }
      seen.add(prob.sql); made = prob;
    }
    if (made) out.push(made);
  }
  return out;
}

/** the result of a test: done = { prob.id: true/false } (missing = no answer) → { score, lv, stages: [{ ok, n, pts, max, pass, need }], r, m } */
export function skResult(items, done, m) {
  const by = {}; (items || []).forEach(p => { by[p.sk] = p; });
  const r = skPlan(m).map(x => { const p = by[x.n]; if (!p || done[p.id] === undefined) return '-'; return done[p.id] ? '1' : '0'; }).join('');
  return skFromR(r, m);
}
/** the same from the row's string (the teacher's page); m = the minutes of the test (older rows: 45) */
export function skFromR(r, m) {
  const plan = skPlan(m), N = plan.length;
  r = String(r || '').padEnd(N, '-').slice(0, N);
  const stages = SK_STAGES.map((s, st) => {
    const xs = plan.filter(x => x.stage === st), ok = xs.filter(x => r[x.n] === '1').length, need = skPassN(xs.length);
    return { ok, n: xs.length, pts: xs.length ? Math.round(ok * s.max / xs.length) : 0, max: s.max, pass: ok >= need, need };
  });
  let lv = 0; while (lv < stages.length && stages[lv].pass) lv++;
  return { score: stages.reduce((a, s) => a + s.pts, 0), lv, stages, r, m: skMin(m) };
}
/** right answers per area: { basics: { ok, n }, ... } */
export function skAreas(r, m) {
  r = String(r || '');
  const out = Object.fromEntries(SK_AREAS.map(a => [a, { ok: 0, n: 0 }]));
  skPlan(m).forEach(x => { const a = skArea(x); if (!out[a]) return; out[a].n++; if (r[x.n] === '1') out[a].ok++; });
  return out;
}
/** what goes into the class log */
export const skReason = res => `${res.score}/${SK_MAX} Lv${res.lv}`;
/** the row's details: the score, the level, r, the minutes, the seed (the teacher's page makes the same problems again)
 * and the answers that were wrong (w = { slot: SQL }), shortened so that the whole fits the row (2000 characters) */
export function skData(res, seed, items, ans) {
  const d = { s: res.score, lv: res.lv, r: res.r, m: res.m }, w = {};
  if (seed) d.k = String(seed).slice(0, 12);
  (items || []).forEach(p => { if (res.r[p.sk] !== '0') return; const a = String((ans || {})[p.id] || '').replace(/\s+/g, ' ').trim().slice(0, 160); if (!a) return;
    w[p.sk] = a; if (JSON.stringify(Object.assign({}, d, { w })).length > 1900) delete w[p.sk]; });
  if (Object.keys(w).length) d.w = w;
  return d;
}
