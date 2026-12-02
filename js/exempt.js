/* =========================================================
 * exempt.js — レッスンの理解テスト (免除). A student who already understands a lesson
 * takes 4 problems of it — ordering 1 + writing 3, at the standard to hard levels, no hints —
 * and passes with all four right and at most one wrong answer (an SQL that does not run, a typo, is not one).
 * A lesson passed this way counts as cleared (免除) everywhere: the lesson list, the map, the adventure.
 * The class log gets lx:<lesson> (ok = passed) so the teacher sees it and another device gets it back.
 * The teacher can turn it off for a class (classes.tasks.exempt = false). No DOM (check.mjs tests it).
 * ========================================================= */
import { LESSON_BY_KEY, makeRng } from './engine.js';
import { bandLevel } from './lessons.js';
import { capPieces } from './rank.js';

export const EX_PLAN = ['order', 'write', 'write', 'write'];
export const EX_BAND = [2, 2, 3, 3];       // 標準 · 標準 · 発展 · 発展 (lessons.bandLevel)
export const EX_MISS = 1;                  // wrong answers allowed
export const EX_PIECES = 8;                // pieces of the ordering problem (a wrong one among them)
const DAY = 86400000;

/** a lesson the test can be made for: SQL lessons with problems to write (not the quiz of Lesson 0, not one fixed problem) */
export const exLessonOk = key => { const l = LESSON_BY_KEY[key]; return !!l && l.kind !== 'quiz' && !l.fixed; };
/** the class lets its students use it (on unless the teacher turned it off) */
export const exClassOk = klass => !(klass && klass.tasks && klass.tasks.exempt === false);
/** this lesson was passed by the test */
export const exDone = (progress, key) => !!(((progress && progress.lessons) || {})[key] || {}).ex;

/** the 4 problems (fewer if the lesson cannot make them) */
export function exProblems(engine, key, seed) {
  const lesson = LESSON_BY_KEY[key]; if (!exLessonOk(key)) return [];
  const sets = engine.themesFor(lesson), out = [], seen = new Set();
  if (!sets.length) return [];
  EX_PLAN.forEach((type, i) => {
    const lv = bandLevel(key, EX_BAND[i]), R = makeRng(`ex|${seed}|${key}|${i}`), start = R.int(0, sets.length - 1);
    for (let k = 0; k < 48; k++) {
      const ds = sets[(start + k) % sets.length], sd = `EX${seed}|${key}|${i}|${k}`;
      const p = lv ? engine.genLevel(lesson, ds, sd, lv) || engine.genOne(lesson, ds, sd) : engine.genOne(lesson, ds, sd);
      if (!p) continue;
      const prob = engine.buildProblem(lesson, p, type === 'order' ? 'order2' : 'write', 0, ds.table || ds.key);
      if (seen.has(prob.sql)) continue;
      Object.assign(prob, { id: `ex:${seed}:${i}:${prob.id}`.slice(0, 80), kind: 'practice', test: true, rank: true, ex: true, en: i }, type === 'write' ? { typed: true } : {});
      if (type === 'order') { const t = engine.orderTask(prob); if (!t || !t.fine) continue; prob._order = capPieces(t, EX_PIECES); }
      seen.add(prob.sql); out.push(prob); return;
    }
  });
  return out;
}
/** the result: { n, ok, miss, pass } — passed: all right, at most EX_MISS wrong answers */
export function exResult(items, done, miss) {
  const n = items.length, ok = items.filter(p => done[p.id]).length, ms = Object.values(miss || {}).reduce((a, b) => a + b, 0);
  return { n, ok, miss: ms, pass: n === EX_PLAN.length && ok === n && ms <= EX_MISS };
}
/** passed: the lesson counts as cleared from now on (one already cleared keeps its own record). true if it changed */
export function exMark(progress, key, at = Date.now()) {
  const ls = progress.lessons = progress.lessons || {}, L = ls[key];
  if (L && L.done) return false;
  const d = new Date(at); d.setHours(0, 0, 0, 0);
  ls[key] = { done: at, ivl: 1, due: d.getTime() + DAY, ex: 1 };
  return true;
}
/** the class log: lx:<lesson> (ok = passed), the counts in reason */
export const exRow = (key, r) => ({ problem_id: `lx:${key}`, lesson: key, stage: 'review', ok: !!r.pass, reason: `ex:${r.ok}/${r.n}:${r.miss}`.slice(0, 40), sql: null });
export const isExRow = a => /^lx:/.test((a && a.problem_id) || '');
/** the lessons each student passed by the test: user → Set(lesson) */
export function exByUser(rows) {
  const out = new Map();
  (rows || []).forEach(a => { if (!isExRow(a) || !a.ok) return; const k = a.problem_id.slice(3); if (!LESSON_BY_KEY[k]) return; let s = out.get(a.user_id); if (!s) out.set(a.user_id, s = new Set()); s.add(k); });
  return out;
}
