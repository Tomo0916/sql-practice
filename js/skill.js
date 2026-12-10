/* =========================================================
 * skill.js — SQL実力テスト (a basic SQL skill test, sent to the class as 配信 type 'skill').
 * One test in five stages, from reading to fixing; where a student stops shows the level.
 *   1 読める        choose the SQL that fits the question (4 options)   5 × 4 pts
 *   2 組み立てる    order the pieces                                    4 × 5 pts
 *   3 部分を書く    fill in the blanks                                  5 × 4 pts
 *   4 全部書く      write the SQL                                       3 × 8 pts
 *   5 直す・応用    fix a wrong SQL, a subquery                          2 × 8 pts   = 100
 * Only the first answer counts (an SQL that does not run is not an answer: it can be fixed).
 * A stage is passed with SK_PASS right answers; the level = the stages passed in a row from the first (0–5).
 * No JOIN (2026-12-10, the teacher's choice). Each student gets other problems (seed), the same plan.
 * The class log: as:<id>:done with reason "<score>/100 Lv<n>" and d = { s, lv, r } — r: one character per
 * problem in the plan's order ('1' right, '0' wrong, '-' no answer). No DOM (check.mjs tests it).
 * ========================================================= */
import { LESSON_BY_KEY, makeRng, grade } from './engine.js';
import { bandLevel } from './lessons.js';
import { capPieces } from './rank.js';
import { choiceTask, SWAPS } from './battle.js';

export const SK_STAGES = [
  { k: 'read', type: 'choice', pts: 4, band: 1, lessons: ['select', 'where', 'like', 'orderby', 'limit'] },
  { k: 'build', type: 'order', pts: 5, band: 2, lessons: ['andor', 'between', 'orderby', 'limit'] },
  { k: 'part', type: 'fill', pts: 4, band: 2, lessons: ['like', 'null', 'aggfn', 'groupby', 'having'] },
  { k: 'write', type: 'write', pts: 8, band: 2, lessons: ['andor', 'orderby', 'wherehaving'], bands: [2, 3, 2] },
  { k: 'fix', type: 'mixed', pts: 8, band: 2, lessons: ['fix', 'sub1'], bands: [2, 1] },
];
export const SK_PASS = [4, 3, 4, 2, 1];          // right answers that pass each stage
export const SK_FIX_FROM = ['null', 'andor', 'between', 'wherehaving'];   // the lessons a "fix it" problem comes from
export const SK_LIMITS = [30, 45, 60];           // minutes the teacher can choose
export const SK_LIMIT = 45;
export const SK_PIECES = 8;
export const SK_N = SK_STAGES.reduce((a, s) => a + s.lessons.length, 0);   // 19
export const SK_MAX = SK_STAGES.reduce((a, s) => a + s.lessons.length * s.pts, 0);   // 100
/** the plan, one slot per problem: { n, stage (0–4), type, lesson, pts } */
export const SK_PLAN = SK_STAGES.flatMap((s, st) => s.lessons.map((key, j) => ({ stage: st, type: s.type === 'mixed' ? (key === 'fix' ? 'fix' : 'write') : s.type, lesson: key, pts: s.pts, band: (s.bands || [])[j] || s.band })))
  .map((x, n) => Object.assign(x, { n }));
/** the area (chapter) of a slot */
export const skArea = x => (x.type === 'fix' ? 'fix' : (LESSON_BY_KEY[x.lesson] || {}).ch || 'filter');
export const SK_AREAS = ['basics', 'filter', 'sort', 'agg', 'sub', 'fix'];
export const skLimitOf = it => (SK_LIMITS.includes(+(it && it.limit)) ? +it.limit : SK_LIMIT);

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

/** the 19 problems of one student (seed): rank-style (no hints), each with sk: slot number */
export function skProblems(engine, seed) {
  const out = [], seen = new Set();
  for (const x of SK_PLAN) {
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

/** the result of a test: done = { prob.id: true/false } (missing = no answer) → { score, lv, stages: [{ ok, n, pts, max, pass }], r } */
export function skResult(items, done) {
  const by = {}; (items || []).forEach(p => { by[p.sk] = p; });
  const r = SK_PLAN.map(x => { const p = by[x.n]; if (!p || done[p.id] === undefined) return '-'; return done[p.id] ? '1' : '0'; }).join('');
  return skFromR(r);
}
/** the same from the row's string (the teacher's page) */
export function skFromR(r) {
  r = String(r || '').padEnd(SK_N, '-').slice(0, SK_N);
  const stages = SK_STAGES.map((s, st) => {
    const xs = SK_PLAN.filter(x => x.stage === st), ok = xs.filter(x => r[x.n] === '1').length;
    return { ok, n: xs.length, pts: ok * s.pts, max: xs.length * s.pts, pass: ok >= SK_PASS[st] };
  });
  let lv = 0; while (lv < stages.length && stages[lv].pass) lv++;
  return { score: stages.reduce((a, s) => a + s.pts, 0), lv, stages, r };
}
/** right answers per area: { basics: { ok, n }, ... } */
export function skAreas(r) {
  r = String(r || '');
  const out = Object.fromEntries(SK_AREAS.map(a => [a, { ok: 0, n: 0 }]));
  SK_PLAN.forEach(x => { const a = skArea(x); if (!out[a]) return; out[a].n++; if (r[x.n] === '1') out[a].ok++; });
  return out;
}
/** what goes into the class log */
export const skReason = res => `${res.score}/${SK_MAX} Lv${res.lv}`;
export const skData = res => ({ s: res.score, lv: res.lv, r: res.r });
