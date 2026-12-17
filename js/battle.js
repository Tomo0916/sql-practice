/* =========================================================
 * battle.js — SQLクイズバトル (the quiz battle): the parts that are worked out, not drawn
 * (check.mjs tests them). The screens: battle-ui.js (students), battle-tc.js (the teacher).
 *
 * The teacher splits the class into teams at random (or plays everyone for themselves) and starts a timer.
 * Until the time is up, each student picks the kind of problem again and again; the harder the kind, the more points:
 *   選択 35 (pick the right SQL of four; one try, a wrong one waits 8 s) · 並べ替え 55 · 穴埋め 20 · 全部入力 80 (wrong answers can be fixed); see QB_PTS
 * A team's score is the average of the members who took part, so a smaller team is not behind.
 * The battle lives in classes.tasks.battle (the teacher writes it); the answers are rows of the class log
 * (qb:<battle>:<n>), which the teacher's page adds up.
 * mode: 'team' · 'solo' · 'raid' (ボス戦: the whole class against one boss, CPU or the teacher — raid.js).
 * 先生も解く (battle.tplay): the teacher solves problems too (選択 and 全部入力, on the teacher's page). The teacher is not a member of
 * the class, so the answers live in the battle itself (battle.tp = [{ n, type, ok, at, ms }]). In a team or solo battle the teacher is a
 * rival on the board (not in the places that give trophies); in a ボス戦 a member of the party (CPU boss) or the boss's energy (先生 boss).
 * ========================================================= */
import { LESSONS, bandLevel } from './lessons.js';
import { LESSON_BY_KEY, splitClauses, makeRng, grade } from './engine.js';
import { ALL_TABLES } from './datasets.js';
import { capPieces } from './rank.js';
import { PD_BY_KEY } from './pandas.js';
import { qbPyLessons, qbPyOne } from './battle-py.js';
import { knProblems } from './know.js';

export const QB_TYPES = ['choice', 'order', 'fill', 'write'];
/* The points of each kind: in proportion to the time a right answer takes (2026-12-04, from the classes' battles 12/1–12/4:
 * the same students took, per right answer with the wrong and skipped ones counted in, fill 1 : choice 1.9 : write 2.3 : order 2.8;
 * fill ≈ 10 s). choice a little under its time (it can be guessed); a wrong choice also waits QB_WRONG_WAIT.
 * write is the hardest (it is the students who can write SQL who choose it: that is why it is quick and mostly right),
 * so it pays the most, well over its time (the teacher, 2026-12-04). */
export const QB_PTS = { choice: 35, order: 55, fill: 20, write: 80 };
export const QB_WRONG_WAIT = 8000;   // a wrong 4択: this long before the next problem (guessing does not pay)
export const QB_TEAM_COLORS = ['#e5484d', '#3e63dd', '#d99a00', '#30a46c', '#8e4ec6', '#f76b15'];
export const QB_MAX_TEAMS = QB_TEAM_COLORS.length;
export const QB_SECS = [180, 300, 420, 600];
export const QB_PIECES = 8;   // an ordering problem: at most this many pieces (a trap piece on top)
/** the points of a battle: its own (the teacher tuned them for the class: battle.pts) or the standard ones */
export function qbPtsOf(b) {
  const p = b && b.pts;
  return p && typeof p === 'object' && QB_TYPES.every(k => Number.isInteger(p[k]) && p[k] >= 1 && p[k] <= 200) ? Object.fromEntries(QB_TYPES.map(k => [k, p[k]])) : QB_PTS;
}
export const qbNewId = () => Math.random().toString(36).slice(2, 8).padEnd(6, '0');

/** the lessons a battle can ask (ones that make SQL problems: not the question-only ones, not data analysis) */
export const qbLessons = keys => (keys || []).filter(k => { const l = LESSON_BY_KEY[k]; return !!l && l.kind !== 'quiz' && l.key !== 'types' && l.ch !== 'analysis' && !l.fixed && typeof l.sql === 'function'; });
/** every lesson a battle can ask: SQL and Python (battle-py.js) */
export const qbAllLessons = keys => [...qbLessons(keys), ...qbPyLessons(keys)];
/** the chapter of a lesson (a Python one: the chapter of the SQL lesson it matches), for 分野ごとの倍率 */
export const qbChOf = k => (LESSON_BY_KEY[k] || LESSON_BY_KEY[(PD_BY_KEY[k] || {}).sql] || {}).ch || '';
/** the battle's name: SQLクイズバトル · Pythonクイズバトル · SQL・Pythonクイズバトル (an i18n key) */
export function qbTitleKey(b) {
  const ks = (b && b.lessons) || [], py = qbPyLessons(ks).length, sql = qbLessons(ks).length;
  return py && sql ? 'qb.titleMix' : py ? 'qb.titlePy' : 'qb.title';
}
/** the words for a kind of problem: Python in the battle → 「コード」 for 選択 and 全部入力 */
export const qbTypeDKey = (b, k) => ((k === 'choice' || k === 'write') && qbPyLessons((b && b.lessons) || []).length ? 'qb.typeDPy.' : 'qb.typeD.') + k;
/** when nothing was chosen: the class's lessons, else the first two chapters */
export function qbDefaultLessons(classLessons) {
  const own = qbLessons(classLessons || []);
  return own.length ? own : qbLessons(LESSONS.filter(l => l.ch === 'basics' || l.ch === 'filter').map(l => l.key));
}

/**
 * Teams at random: nickname → team (0 … teams−1). The ones already in a team stay (old); each other one goes to
 * a team with the fewest members (one of them at random), so the teams differ by one at most.
 */
export function qbAssign(nicks, teams, seed, old = {}, skill = null) {
  const R = makeRng(`qbteam|${seed}`), out = {}, size = Array(teams).fill(0), sum = Array(teams).fill(0), sk = n => (skill && skill.get(n)) || 0;
  nicks.forEach(n => { const t = old[n]; if (Number.isInteger(t) && t >= 0 && t < teams) { out[n] = t; size[t]++; sum[t] += sk(n); } });
  let rest = R.shuffle(nicks.filter(n => out[n] === undefined));
  if (skill) rest = rest.map((n, i) => [n, i]).sort((a, b) => sk(b[0]) - sk(a[0]) || a[1] - b[1]).map(x => x[0]);   // 実力で均等: the strongest first
  rest.forEach(n => {
    const min = Math.min(...size), cands = size.map((s, i) => (s === min ? i : -1)).filter(i => i >= 0);
    let tm;
    if (skill) { const low = Math.min(...cands.map(i => sum[i])); tm = R.pick(cands.filter(i => sum[i] <= low + 1e-9)); }   // of the smallest teams, the weakest so far
    else tm = R.pick(cands);
    out[n] = tm; size[tm]++; sum[tm] += sk(n);
  });
  return out;
}

/* ---------- 選択: the right SQL among three wrong ones ---------- */
export const SWAPS = [[/\bDESC\b/, 'ASC'], [/\bASC\b/, 'DESC'], [/ >= /, ' <= '], [/ <= /, ' >= '], [/ > /, ' < '], [/ < /, ' > '], [/ <> /, ' = '], [/ = (?=\d|')/, ' <> '],
  [/\bAND\b/, 'OR'], [/\bOR\b/, 'AND'], [/\bINNER JOIN\b/, 'LEFT JOIN'], [/\bLEFT JOIN\b/, 'INNER JOIN'], [/\bIS NOT NULL\b/, 'IS NULL'], [/\bIS NULL\b/, 'IS NOT NULL'],
  [/\bMAX\(/, 'MIN('], [/\bMIN\(/, 'MAX('], [/\bSUM\(/, 'AVG('], [/\bAVG\(/, 'SUM('], [/\bCOUNT\(\*\)/, 'COUNT(DISTINCT 1)'], [/\bUPPER\(/, 'LOWER('], [/\bLOWER\(/, 'UPPER('],
  [/\bHAVING\b/, 'WHERE'], [/\bNOT IN\b/, 'IN'], [/\bDISTINCT /, ''], [/(?<=[a-z0-9_)]) \* (?=[a-z0-9_(])/, ' + '], [/(?<=[a-z0-9_)]) \+ (?=[a-z0-9_(])/, ' - '], [/(?<=[a-z0-9_)]) - (?=[a-z0-9_(])/, ' + '], [/(?<=[a-z0-9_)]) \/ (?=[a-z0-9_(])/, ' * '], [/\bUNION\b/, 'INTERSECT'], [/\bEXCEPT\b/, 'UNION']];
/* a word left out: the SQL does not run (a common slip) */
const KW_DROP = [/\bFROM /, /\bBY /, /\bINTO /, /\bVALUES /, /\bSET /, / ON /, /\bJOIN /];
/**
 * Three wrong SQL for a problem: a word changed (ASC ↔ DESC, >= ↔ <=, AND ↔ OR …), two clauses in the wrong order,
 * a clause left out, another column of the table, a comma or a keyword missing, SELECT * for the columns.
 * Each one runs to another result (or does not run). { options: 4 SQL, answer: the index of the right one } or null.
 */
export function choiceTask(engine, prob, R) {
  const sql = prob.sql, exp = engine.exec(sql), wrong = new Map();
  const add = (s, kind) => {
    if (!s || s === sql || wrong.has(s)) return;
    let ok = false;
    try { ok = grade(engine.runUser(s), exp, prob.ordered).ok; } catch (e) { ok = false; }
    if (!ok) wrong.set(s, kind);
  };
  SWAPS.forEach(([re, to]) => { if (re.test(sql)) add(sql.replace(re, to), 'word'); });
  if (!/\(\s*SELECT/i.test(sql)) {   // whole clauses (not inside a subquery)
    const cl = splitClauses(sql.replace(/;\s*$/, ''));
    for (let i = 0; i + 1 < cl.length; i++) { const c = cl.slice(); [c[i], c[i + 1]] = [c[i + 1], c[i]]; add(c.join(' ') + ';', 'order'); }
    cl.forEach((c, i) => { if (i > 1 && /^(WHERE|ORDER BY|LIMIT|GROUP BY|HAVING)\b/i.test(c)) add(cl.filter((_, j) => j !== i).join(' ') + ';', 'drop'); });
  }
  // another column of the table in place of one that is used
  const tb = (/\b(?:FROM|UPDATE|INTO)\s+(\w+)/i.exec(sql) || [])[1];
  if (tb && ALL_TABLES[tb]) {
    const cols = ALL_TABLES[tb].columns.map(c => c[0]), used = cols.filter(c => new RegExp(`\\b${c}\\b`).test(sql)), free = cols.filter(c => !used.includes(c));
    if (used.length && free.length) R.shuffle(used).slice(0, 2).forEach(a => add(sql.replace(new RegExp(`\\b${a}\\b`), R.pick(free)), 'col'));
  }
  const sel = /^(\s*SELECT\s+(?:DISTINCT\s+)?)(.+?)(\s+FROM\s)/i.exec(sql);
  if (sel && sel[2].includes(', ')) { add(sql.replace(sel[0], sel[1] + sel[2].replace(', ', ' ') + sel[3]), 'comma'); add(sql.replace(sel[0], sel[1] + '*' + sel[3]), 'star'); }
  KW_DROP.forEach(re => { if (re.test(sql)) add(sql.replace(re, m => m.replace(/\S+ ?/, '')), 'kw'); });
  const byKind = {};
  [...wrong].forEach(([s, k]) => (byKind[k] = byKind[k] || []).push(s));
  const picked = [];
  R.shuffle(Object.keys(byKind).filter(k => k !== 'kw')).forEach(k => { if (picked.length < 3) picked.push(R.pick(byKind[k])); });   // one of each kind first (a missing keyword only when needed)
  R.shuffle([...wrong.keys()].filter(s => wrong.get(s) !== 'kw')).forEach(s => { if (picked.length < 3 && !picked.includes(s)) picked.push(s); });
  R.shuffle([...wrong.keys()]).forEach(s => { if (picked.length < 3 && !picked.includes(s)) picked.push(s); });
  if (picked.length < 3) return null;
  const options = R.shuffle([sql, ...picked]);
  return { options, answer: options.indexOf(sql) };
}

/**
 * Problem n of a student in a battle, of one kind. seed = battle id | nickname: each student gets other problems.
 * 選択 at the lesson's 基本 level, the others at 標準. null if none could be made.
 */
/** SQLの知識 in a battle (ADR 0032): one 選択 problem in three is a knowledge question of the lesson (when it has a topic) */
export const QB_KN_EVERY = 3;
export function qbKnChoice(key, seed, n) {
  if (n % QB_KN_EVERY !== QB_KN_EVERY - 1) return null;
  const p = knProblems(key, `QBK|${seed}|${n}`, 1)[0]; if (!p) return null;
  return Object.assign(p, { id: `qb:${seed}:${n}:${p.id}`, kind: 'practice', test: true, qb: true, qbType: 'choice', qbN: n, stage: 'choice', choice: { options: p.kn.opts, answer: p.kn.ans } });
}
export function qbProblem(engine, keys, type, seed, n) {
  const R = makeRng(`qbp|${seed}|${n}|${type}`), ks = R.shuffle(qbAllLessons(keys));
  if (!ks.length || !QB_PTS[type]) return null;
  for (let a = 0; a < Math.min(ks.length * 3, 24); a++) {
    const key = ks[a % ks.length];
    if (PD_BY_KEY[key]) { const p = qbPyOne(key, type, seed, n, a); if (p) return p; continue; }   // a Python lesson (battle-py.js)
    if (type === 'choice' && a === 0) { const k = qbKnChoice(key, seed, n); if (k) return k; }
    const lesson = LESSON_BY_KEY[key], sets = engine.themesFor(lesson);
    if (!sets.length) continue;
    const lv = bandLevel(key, type === 'choice' ? 1 : 2), ds = sets[R.int(0, sets.length - 1)], sd = `QB${seed}|${n}|${type}|${a}`;
    const p = lv ? engine.genLevel(lesson, ds, sd, lv) || engine.genOne(lesson, ds, sd) : engine.genOne(lesson, ds, sd);
    if (!p) continue;
    const prob = engine.buildProblem(lesson, p, type === 'order' ? 'order2' : type === 'fill' ? 'fill' : 'write', 0, ds.table || ds.key);
    Object.assign(prob, { id: `qb:${seed}:${n}:${prob.id}`, kind: 'practice', test: true, qb: true, qbType: type, qbN: n });
    if (type === 'order') { const t = engine.orderTask(prob); if (!t || !t.fine) continue; prob._order = capPieces(t, QB_PIECES); }
    else if (type === 'fill') { let t = null; try { t = engine.fillTask(prob); } catch (e) { t = null; } if (!t || !t.answers || !t.answers.length || t.answers.some(x => !x)) continue; }
    else if (type === 'choice') { const c = choiceTask(engine, prob, R); if (!c) continue; Object.assign(prob, { stage: 'choice', choice: c }); }
    else prob.typed = true;   // 全部入力: an SQL that does not run is not a wrong answer
    return prob;
  }
  return null;
}

/* ---------- 難しさ別の点数 (battle.tier = 1, from 2026-12-10): each problem pays by its kind and its lesson ----------
 * Every lesson a battle can ask has a difficulty 1–5 (QB_TIER: the course's order, checked against the records),
 * and some kinds of some lessons one more or one less (QB_TIER_ADJ: the records of 12/1–12/10, ~3,800 answers —
 * time per right answer, the wrong and skipped ones counted in, at least 1.45 × / at most 0.6 × the kind's middle, ≥ 30 answers).
 * 全部入力 starts at 80 (the teacher, 2026-12-10: the lowest write is 80, then up by difficulty); the other kinds keep
 * their order (穴埋め < 選択 < 並べ替え < 全部入力) and go up the same way. Students pick a card (kind + points + lessons).
 * A Python lesson takes the difficulty of the SQL lesson it matches. The teacher's own points per kind (記録と調整)
 * scale a kind's whole row. With difficulties, the 分野ごとの倍率 bonus is not used (it would count twice). */
export const QB_TIER = {
  select: 1, where: 1, orderby: 1, distinct: 1, like: 1, null: 1, aggfn: 1,
  alias: 2, andor: 2, between: 2, limit: 2, groupby: 2, insert: 2, delete: 2, strfn: 2,
  having: 3, wherehaving: 3, calc: 3, case: 3, coalesce: 3, dates: 3, update: 3, setops: 3, sub1: 3, inner: 3, innercols: 3,
  subin: 4, subfrom: 4, with: 4, innerwhere: 4, left: 4, leftorder: 4,
  antijoin: 5, join3: 5, window: 5,
};
/** a lesson's short name on the cards (SQL words: the same in every language) */
export const QB_SHORT = {
  select: 'SELECT', alias: 'AS', where: 'WHERE', andor: 'AND / OR', between: 'BETWEEN / IN', like: 'LIKE', null: 'IS NULL', orderby: 'ORDER BY',
  distinct: 'DISTINCT', limit: 'LIMIT', setops: 'UNION', insert: 'INSERT', update: 'UPDATE', delete: 'DELETE', aggfn: 'COUNT / SUM',
  groupby: 'GROUP BY', having: 'HAVING', wherehaving: 'WHERE + HAVING', case: 'CASE', calc: 'ROUND', coalesce: 'COALESCE', strfn: 'UPPER / SUBSTR',
  dates: 'date()', sub1: '(SELECT …)', subin: 'IN (SELECT …)', subfrom: 'FROM (SELECT …)', with: 'WITH', window: 'OVER ()',
  inner: 'INNER JOIN', innercols: 'JOIN + SELECT', innerwhere: 'JOIN + WHERE', left: 'LEFT JOIN', antijoin: 'LEFT JOIN + IS NULL', leftorder: 'JOIN + ORDER BY', join3: 'JOIN × 3',
};
export const QB_TIER_ADJ = {
  'fill:calc': -1, 'fill:where': 1, 'fill:between': 1, 'fill:alias': 1,
  'order:having': 1, 'order:limit': 1, 'order:case': 1, 'order:alias': 1, 'order:wherehaving': 1,
  'choice:having': 1, 'write:calc': 1,
};
export const QB_TIER_PTS = {
  fill: [20, 25, 30, 35, 45],
  choice: [35, 40, 50, 60, 70],
  order: [55, 65, 75, 90, 105],
  write: [80, 95, 110, 130, 150],
};
/** the difficulty (1–5) of a kind of problem from a lesson */
export function qbTierOf(type, key) {
  const k = LESSON_BY_KEY[key] ? key : (PD_BY_KEY[key] || {}).sql || '';
  const t = (QB_TIER[k] || 2) + (QB_TIER_ADJ[`${type}:${k}`] || 0);
  return Math.max(1, Math.min(5, t));
}
/** the points of a kind of problem from a lesson in a battle (the teacher's own points per kind scale the row) */
export function qbTierPts(b, type, key) {
  const row = QB_TIER_PTS[type]; if (!row) return 0;
  const own = b && b.pts ? qbPtsOf(b)[type] : null, k = own && own !== QB_PTS[type] ? own / QB_PTS[type] : 1;
  return Math.max(5, Math.round(row[qbTierOf(type, key) - 1] * k / 5) * 5);
}
/** the cards to pick from: one per kind and points, with its lessons, by points (low first) → [{ type, pts, tier, keys }] */
export function qbCards(b) {
  const keys = qbAllLessons((b && b.lessons) || []), out = new Map();
  QB_TYPES.forEach(type => keys.forEach(k => { const pts = qbTierPts(b, type, k), id = `${type}:${pts}`;
    if (!out.has(id)) out.set(id, { type, pts, tier: qbTierOf(type, k), keys: [] }); out.get(id).keys.push(k); }));
  return [...out.values()].sort((x, y) => x.pts - y.pts || QB_TYPES.indexOf(x.type) - QB_TYPES.indexOf(y.type));
}
/** the lowest and highest points of a kind in a battle (the rules) */
export function qbPtsRange(b, type) {
  const ps = qbAllLessons((b && b.lessons) || []).map(k => qbTierPts(b, type, k));
  return ps.length ? [Math.min(...ps), Math.max(...ps)] : [qbTierPts(b, type, 'select'), qbTierPts(b, type, 'select')];
}
/**
 * Problem n of a card (battle.tier): the same as qbProblem, but each lesson is tried with its own random numbers,
 * so the problem can be made again from its lesson alone (keys = [lesson]: the review, the 問題リスト, the teacher's examples).
 */
export function qbProblem2(engine, keys, type, seed, n) {
  const R = makeRng(`qbp2|${seed}|${n}|${type}`), ks = R.shuffle(qbAllLessons(keys));
  if (!ks.length || !QB_PTS[type]) return null;
  for (const key of ks) {
    for (let a = 0; a < 3; a++) {
      if (PD_BY_KEY[key]) { const p = qbPyOne(key, type, seed, n, a); if (p) return p; continue; }
      if (type === 'choice' && a === 0) { const k = qbKnChoice(key, seed, n); if (k) return k; }
      const lesson = LESSON_BY_KEY[key], sets = engine.themesFor(lesson); if (!sets.length) break;
      const Rk = makeRng(`qbp2|${seed}|${n}|${type}|${key}|${a}`);
      const lv = bandLevel(key, type === 'choice' ? 1 : 2), ds = sets[Rk.int(0, sets.length - 1)], sd = `QB2${seed}|${n}|${type}|${key}|${a}`;
      const p = lv ? engine.genLevel(lesson, ds, sd, lv) || engine.genOne(lesson, ds, sd) : engine.genOne(lesson, ds, sd);
      if (!p) continue;
      const prob = engine.buildProblem(lesson, p, type === 'order' ? 'order2' : type === 'fill' ? 'fill' : 'write', 0, ds.table || ds.key);
      Object.assign(prob, { id: `qb:${seed}:${n}:${prob.id}`, kind: 'practice', test: true, qb: true, qbType: type, qbN: n });
      if (type === 'order') { const t = engine.orderTask(prob); if (!t || !t.fine) continue; prob._order = capPieces(t, QB_PIECES); }
      else if (type === 'fill') { let t = null; try { t = engine.fillTask(prob); } catch (e) { t = null; } if (!t || !t.answers || !t.answers.length || t.answers.some(x => !x)) continue; }
      else if (type === 'choice') { const c = choiceTask(engine, prob, Rk); if (!c) continue; Object.assign(prob, { stage: 'choice', choice: c }); }
      else prob.typed = true;
      return prob;
    }
  }
  return null;
}
/** a problem made again: a battle with difficulties from its lesson, an older one as before */
export const qbProblemAgain = (engine, b, lesson, type, seed, n) => (b && b.tier && lesson ? qbProblem2(engine, [lesson], type, seed, n) : qbProblem(engine, (b && b.lessons) || [], type, seed, n));

/* ---------- ボーナス (battle.bonus = { ch, streak, speed, last }, battle.chMul, battle.speedRef): the points of one right answer ----------
 *   ch      分野ごとの倍率: the points × the chapter's multiplier (battle.chMul, else QB_CH_MUL)
 *   speed   スピード: + up to half the points, less the longer it took (nothing at the usual time of its kind: battle.speedRef)
 *   streak  連続正解: + 5 from 3 right answers in a row, + 10 from 5 (a wrong answer or a skip starts again)
 *   last    ラスト1分: everything × 2 in the last minute
 * Without bonuses a right answer is just the points of its kind. The teacher's page works the points out from the class log
 * (the results); the student's device the same way for its own screen. */
export const QB_BONUS_KEYS = ['ch', 'streak', 'speed', 'last'];
export const QB_CH_MUL = { basics: 1, filter: 1, sort: 1, change: 1.2, agg: 1.2, func: 1.2, sub: 1.5, join: 1.5, analysis: 1.2 };
export const QB_SPEED_REF = { choice: 20000, order: 35000, fill: 15000, write: 30000 };   // about 2 × the usual time of a right answer: the usual one gets a quarter more
export const QB_SPEED_MAX = 0.5;
export const QB_STREAK_BONUS = [[5, 10], [3, 5]];
export const QB_LAST_MS = 60000;
const clampMul = v => (Number.isFinite(+v) ? Math.min(3, Math.max(0.5, Math.round(+v * 10) / 10)) : null);
/** the bonuses of a battle, checked */
export function qbBonusOf(b) {
  const o = (b && b.bonus && typeof b.bonus === 'object') ? b.bonus : {}, on = Object.fromEntries(QB_BONUS_KEYS.map(k => [k, o[k] === true]));
  const chMul = Object.assign({}, QB_CH_MUL); if (b && b.chMul && typeof b.chMul === 'object') Object.keys(QB_CH_MUL).forEach(k => { const v = clampMul(b.chMul[k]); if (v) chMul[k] = v; });
  const ref = Object.assign({}, QB_SPEED_REF); if (b && b.speedRef && typeof b.speedRef === 'object') QB_TYPES.forEach(k => { const v = +b.speedRef[k]; if (Number.isFinite(v) && v >= 2000 && v <= 600000) ref[k] = Math.round(v); });
  return Object.assign(on, { chMul, ref });
}
/** the points of one right answer x = { type, lesson, ms, streak (right answers in a row, this one included), at, st (the way to fight) } → { pts, base, mul, speed, streak, last } */
export function qbPoints(b, x) {
  const bo = qbBonusOf(b), base = b && b.tier ? qbTierPts(b, x.type, x.lesson) : qbPtsOf(b)[x.type] || 0, ch = qbChOf(x.lesson), st = QB_STYLE[x.st] || QB_STYLE.base;
  const mul = (bo.ch && ch && !(b && b.tier) ? bo.chMul[ch] || 1 : 1) * ((st.type || {})[x.type] || 1), p = base * mul;
  const speed = bo.speed && Number.isFinite(x.ms) ? Math.round(p * QB_SPEED_MAX * (st.speed ?? 1) * Math.max(0, 1 - x.ms / bo.ref[x.type])) : 0;
  const streak = bo.streak ? ((QB_STREAK_BONUS.find(([n]) => (x.streak || 0) >= n) || [0, 0])[1]) : 0;
  const last = !!(bo.last && b.end && ((x.at >= lastFrom(b) && x.at <= b.end + 3000) || lastWas(b).some(t => x.at >= t && x.at < t + QB_LAST_MS)));   // a last minute before 「1分のばす」 keeps its ×2
  return { pts: (Math.round(p) + speed + streak) * (last ? 2 : 1), base, mul, speed, streak, last };
}
/** the bonuses in words (H: the screen's words, chName: a chapter's name) */
export function qbBonusRulesHTML(b, H, chName) {
  const bo = qbBonusOf(b), on = QB_BONUS_KEYS.filter(k => bo[k] && !(k === 'ch' && b && b.tier)); if (!on.length && !(b && b.pal) && !qbSkOn(b)) return '';   // with difficulties the points already go by the lesson
  const e = x => String(x).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const muls = Object.entries(bo.chMul).filter(([, v]) => v !== 1).map(([ch, v]) => `${e(chName(ch))} ×${v}`).join(' · ');
  return `<ul class="qb-bonus-rules">${on.map(k => `<li><b>${H('qb.bonus.' + k)}</b> ${H('qb.bonusD.' + k)}${k === 'ch' && muls ? ` <small class="muted">${muls}</small>` : ''}</li>`).join('')}${b && b.pal ? `<li><b>${H('qb.bonus.pal')}</b> ${H('qb.bonusD.pal', { n: QB_PAL_PTS })}</li>` : ''}${qbSkOn(b) ? `<li><b>${H('qb.bonus.sk')}</b> ${H(qbTeamSkOn(b) ? 'qb.bonusD.skTeam' : 'qb.bonusD.sk')}</li>` : ''}</ul>`;
}
/** is it the last minute (the points × 2)? */
export const qbLastMinute = (b, now) => !!(qbBonusOf(b).last && b.end && now >= lastFrom(b) && now < b.end);
/** when the last minute starts: from the planned end (battle.lastFrom; stopping early does not move it) */
const lastFrom = b => (Number.isFinite(b.lastFrom) ? b.lastFrom : b.end - QB_LAST_MS);
/** the last minutes there were before 「1分のばす」 (battle.lastWas): the answers in them were worth ×2 and stay so — the points
 * (and a boss's damage) never go down when the teacher gives more time (2026-12-14: the boss seemed to heal) */
const lastWas = b => (Array.isArray(b.lastWas) ? b.lastWas.filter(t => Number.isFinite(t)).slice(-10) : []);
/**
 * Every answer of a battle in time order, once (the first right and the first wrong answer of a problem; skips), with the
 * run of right answers and the points: [{ user, n, type, lesson, ok, skip, ms, at, streak, pts }]. The teacher's answers too (先生も解く).
 */
export function qbAnswers(b, rows, teamOf) {
  const pre = `qb:${b.id}:`, seen = new Set(), run = new Map(), out = [], pals = qbPals(b, rows), palDone = new Set();
  const sk = qbSkills(b, rows), stOf = u => (sk.get(u) || {}).s || 'base', tkOf = u => (sk.get(u) || {}).k || '';
  const team = qbTeamSkOn(b) && teamOf ? u => (teamOf.has(u) ? teamOf.get(u) : null) : () => null;
  const kept = new Set(), cheer = new Map(), pts = new Map(), rallyN = new Map();   // 慎重 used; 応援 waiting per team: [from user]; points so far; 追い上げ given per holder
  [...(rows || []).filter(a => a && typeof a.problem_id === 'string' && a.problem_id.startsWith(pre)).map(qbParse).filter(Boolean),
    ...qbTp(b).map(x => ({ user: QB_TEACHER, n: x.n, type: x.type, lesson: x.lesson || '', ok: !!x.ok, skip: false, ms: Number.isFinite(x.ms) ? x.ms : null, at: x.at }))]
    .sort((x, y) => x.at - y.at).forEach(x => {
      const k = `${x.user}|${x.n}|${x.ok ? 1 : x.skip ? 2 : 0}`; if (seen.has(k)) return; seen.add(k);
      if (!pts.has(x.user)) pts.set(x.user, 0);
      if (!x.ok) {
        const keep = stOf(x.user) === 'calm' && !kept.has(x.user) && (run.get(x.user) || 0) > 0;   // 慎重: the first miss keeps the run of right answers
        if (keep) kept.add(x.user); else run.set(x.user, 0);
        out.push(Object.assign({}, x, { streak: 0, pts: 0 }, keep ? { kept: true } : {})); return;
      }
      if (seen.has(`${x.user}|${x.n}|ok-done`)) return; seen.add(`${x.user}|${x.n}|ok-done`);
      const streak = (run.get(x.user) || 0) + 1; run.set(x.user, streak);
      const pal = pals.has(x.user) && !palDone.has(x.user); if (pal) palDone.add(x.user);   // the companion helps once: the first right answer
      const tm = team(x.user), extra = {};
      let p = qbPoints(b, Object.assign({}, x, { streak, st: stOf(x.user) })).pts + (pal ? QB_PAL_PTS : 0);
      if (tm !== null) {
        const w = cheer.get(tm) || [], i = w.findIndex(u => u !== x.user);   // 応援: a teammate's run of 3 helps the next right answer of another
        if (i >= 0) { extra.cheer = w[i]; w.splice(i, 1); p += QB_CHEER_PTS; }
        const mates = [...pts].filter(([u]) => team(u) === tm), low = Math.min(...mates.map(([, v]) => v));
        const holder = mates.map(([u]) => u).find(u => u !== x.user && tkOf(u) === 'rally' && (rallyN.get(u) || 0) < QB_RALLY_MAX);
        if (holder && mates.length > 1 && pts.get(x.user) === low) { extra.rally = holder; rallyN.set(holder, (rallyN.get(holder) || 0) + 1); p += QB_RALLY_PTS; }   // 追い上げ: the team's lowest so far
        if (tkOf(x.user) === 'cheer' && streak % QB_STREAK === 0) { w.push(x.user); cheer.set(tm, w.slice(-3)); } else cheer.set(tm, w);
      }
      pts.set(x.user, pts.get(x.user) + p);
      out.push(Object.assign({}, x, { streak, pts: p }, pal ? { pal: true } : {}, extra));
    });
  return out;
}

/* ---------- 戦い方とチームの技 (ADR 0028): chosen when joining; the same strength, a gain with a cost ----------
 *   戦い方 (every battle with b.sk):  base 基本 · calm 慎重 (the first miss keeps the run; speed ×0.8) · fast 速攻 (speed ×1.2; a wrong
 *     4択 waits 12 s) · bold 挑戦 (全部入力 ×1.2; 穴うめ ×0.8, 4択 ×0.6)
 *   チームの技 (チーム戦 only): cheer 応援 (each run of 3: +10 to a teammate's next right answer) · plan 作戦会議 (each right answer:
 *     1 hint for the team, up to 3; a teammate who missed a problem sees its point) · rally 追い上げ (the right answers of the team's
 *     lowest so far +10, up to 5 times)
 *   基本・慎重・応援 are everyone's; the others come from the star board (sky.js). The teacher turns them off (b.sk = 0). */
// the numbers: tried on the class's 22 battles (2026-12-17, bonuses on) so that each way's class average stays within about ±3 %:
// calm −2.8 % (it keeps runs, which helps students who miss often), fast +3.2 % (with the longer wait), bold +0.8 % (good at 全部入力 → more)
export const QB_STYLE = { base: {}, calm: { speed: 0.8 }, fast: { speed: 1.2 }, bold: { type: { write: 1.2, fill: 0.8, choice: 0.6 } } };
export const QB_STYLES = Object.keys(QB_STYLE);
export const QB_TEAMSK = ['cheer', 'plan', 'rally'];
export const QB_FREE = { st: ['base', 'calm'], tk: ['cheer'] };
export const QB_FAST_WAIT = 12000;
export const QB_CHEER_PTS = 10, QB_RALLY_PTS = 10, QB_RALLY_MAX = 5, QB_PLAN_MAX = 3;
export const qbSkOn = b => !!(b && b.sk);
export const qbTeamSkOn = b => qbSkOn(b) && b.mode === 'team';
/** the skills a student may choose (progress: the stars opened) */
export const qbMySkills = opened => ({ st: QB_STYLES.filter(s => QB_FREE.st.includes(s) || opened.has('st.' + s)), tk: QB_TEAMSK.filter(k => QB_FREE.tk.includes(k) || opened.has('tk.' + k)) });
const SK_RE = /^join:sk:([a-z]{2,5})\.([a-z]{0,5})(?::([a-z0-9.]{1,24}))?$/;
/** the students' skills: user → { s, k } (a battle with b.sk; what was written when joining, checked) */
export function qbSkills(b, rows) {
  const out = new Map(); if (!qbSkOn(b)) return out;
  (rows || []).forEach(a => { const m = a && a.problem_id === `qb:${b.id}:join` && SK_RE.exec(String(a.reason || '')); if (m && !out.has(a.user_id)) out.set(a.user_id, { s: QB_STYLE[m[1]] && m[1] !== 'base' ? m[1] : 'base', k: qbTeamSkOn(b) && QB_TEAMSK.includes(m[2]) ? m[2] : '' }); });
  return out;
}
/** 作戦会議: the hints each team has now (team → n): + 1 for each right answer of a holder (up to 3 kept), − 1 for each one used */
export function qbHints(b, rows, teamOf) {
  const out = new Map(); if (!qbTeamSkOn(b) || !teamOf) return out;
  const sk = qbSkills(b, rows), use = [];
  (rows || []).forEach(a => { if (a && a.problem_id === `qb:${b.id}:hint` && teamOf.has(a.user_id)) use.push({ t: teamOf.get(a.user_id), at: Date.parse(a.created_at) || 0, use: true }); });
  const got = qbAnswers(b, rows).filter(x => x.ok && (sk.get(x.user) || {}).k === 'plan' && teamOf.has(x.user)).map(x => ({ t: teamOf.get(x.user), at: x.at }));
  [...got, ...use].sort((x, y) => x.at - y.at || (x.use ? 1 : -1)).forEach(e => { const n = out.get(e.t) || 0; out.set(e.t, e.use ? Math.max(0, n - 1) : Math.min(QB_PLAN_MAX, n + 1)); });
  return out;
}
/** the hints that came over the network, checked: { team: n } */
export function qbHintsClean(h) {
  const out = {}; if (!h || typeof h !== 'object') return out;
  Object.entries(h).forEach(([t, n]) => { if (/^\d$/.test(t) && +t < QB_TEAM_COLORS.length && Number.isFinite(+n)) out[t] = Math.max(0, Math.min(QB_PLAN_MAX, Math.floor(+n))); });
  return out;
}
/** used a hint of the team (作戦会議) */
export const qbHintRow = (bid, n) => ({ problem_id: `qb:${bid}:hint`, lesson: 'battle', stage: 'review', ok: true, reason: `hint:${Number.isInteger(n) ? n : 0}`, sql: null });
/** the team of each student (チーム戦): user → team, from the class (nickname → team in b.assign) */
export function qbTeamOf(b, members) {
  const out = new Map(); if (!b || b.mode !== 'team' || !b.assign) return out;
  (members || []).forEach(m => { const t = b.assign[m.nickname]; if (Number.isInteger(t)) out.set(m.user_id, t); });
  return out;
}

/* ---------- 振り返り: what the class stumbled on (the teacher explains it on the projector) ---------- */
/**
 * The lessons the class stumbled on in a battle (the students' answers only): by the share of problems missed
 * — answered wrong at least once, or left without a right answer — among those tried; at least `min` tried, the worst `top`.
 * → [{ lesson, tried, miss, rate, ex: [{ user, n, type, sql, skip, at }] }]: the examples with a wrong answer first, the latest first.
 */
export function qbStumbles(b, rows, { min = 3, top = 3 } = {}) {
  const per = new Map(), by = new Map();
  (rows || []).forEach(a => {
    const x = qbParse(a); if (!x || !b || x.bid !== b.id || !x.lesson) return;
    const k = `${x.user}|${x.n}`; let p = per.get(k);
    if (!p) per.set(k, p = { user: x.user, n: x.n, type: x.type, lesson: x.lesson, ok: false, wrong: null, skip: false, at: x.at });
    if (x.ok) p.ok = true; else if (x.skip) p.skip = true; else if (!p.wrong || x.at < p.wrong.at) p.wrong = { sql: typeof a.sql === 'string' ? a.sql : '', at: x.at };
    p.at = Math.max(p.at, x.at);
  });
  per.forEach(p => {
    let g = by.get(p.lesson); if (!g) by.set(p.lesson, g = { lesson: p.lesson, tried: 0, miss: 0, ex: [] });
    g.tried++;
    if (p.wrong || (p.skip && !p.ok)) { g.miss++; g.ex.push({ user: p.user, n: p.n, type: p.type, sql: p.wrong ? p.wrong.sql : '', skip: !p.wrong, at: p.wrong ? p.wrong.at : p.at }); }
  });
  return [...by.values()].filter(g => g.tried >= min && g.miss > 0)
    .map(g => Object.assign(g, { rate: g.miss / g.tried, ex: g.ex.sort((x, y) => (x.skip - y.skip) || y.at - x.at) }))
    .sort((x, y) => y.rate - x.rate || y.miss - x.miss || (x.lesson < y.lesson ? -1 : 1)).slice(0, top);
}

/* ---------- 先生も解く ---------- */
export const QB_TEACHER = '@teacher';   // the teacher in the feed and the damage lists (each screen writes 先生 in its language)
export const QB_TEACHER_TYPES = ['choice', 'write'];
/** the teacher's answers of a battle, checked: [{ n, type, ok, at, ms }] */
export const qbTp = b => (b && b.tplay && Array.isArray(b.tp) ? b.tp.filter(x => x && QB_PTS[x.type] && Number.isFinite(x.at) && Number.isInteger(x.n)) : []);
/** the teacher's points: { pts, ok, tried } (each problem once), or null if the teacher does not play */
export function qbTeacherPts(b) {
  if (!b || !b.tplay) return null;
  const o = { pts: 0, ok: 0, tried: 0 }, tried = new Set();
  qbAnswers(b, []).forEach(x => { if (x.skip) return; tried.add(x.n); if (x.ok) { o.pts += x.pts; o.ok++; } });
  o.tried = tried.size;
  return o;
}

/* ---------- the class log ---------- */
export const isQbRow = a => /^qb:/.test((a && a.problem_id) || '');
/** a student opened the battle (taking part, with or without points) */
/** 参加する (the companion that comes along, 仲間モンスター ADR 0026, in the reason) */
export const qbJoinRow = (bid, pal, sk) => { const p = typeof pal === 'string' && /^[a-z0-9.]{1,24}$/.test(pal) ? pal : '';
  const reason = sk && QB_STYLE[sk.s] ? `join:sk:${sk.s}.${QB_TEAMSK.includes(sk.k) ? sk.k : ''}${p ? ':' + p : ''}` : p ? `join:pal:${p}` : 'join';
  return { problem_id: `qb:${bid}:join`, lesson: 'battle', stage: 'review', ok: true, reason, sql: null }; };
export const QB_PAL_PTS = 10;   // a companion's help: the first right answer of a student who came with one (a battle with b.pal)
/** the students who came with a companion: user → its look */
export function qbPals(b, rows) {
  const out = new Map(); if (!b || !b.pal) return out;
  (rows || []).forEach(a => { const m = a && a.problem_id === `qb:${b.id}:join` && /^join:(?:pal|sk:[a-z]{2,5}\.[a-z]{0,5}):([a-z0-9.]{1,24})$/.exec(String(a.reason || '')); if (m && !out.has(a.user_id)) out.set(a.user_id, m[1]); });
  return out;
}
/** Python is ready on this student's device (a battle with Python): the teacher counts them before the start */
export const qbPyRow = bid => ({ problem_id: `qb:${bid}:py`, lesson: 'battle', stage: 'review', ok: true, reason: 'py', sql: null });
/** an answer: ok, the kind, the lesson and the time it took (ms, from the problem shown) in reason ("write:where:23450"), the SQL */
const msOf = ms => (Number.isFinite(ms) && ms >= 0 ? `:${Math.min(Math.round(ms), 3600000)}` : '');
export const qbRow = (bid, n, type, ok, lesson, sql, ms) => ({ problem_id: `qb:${bid}:${n}`, lesson: 'battle', stage: 'review', ok: !!ok, reason: `${type}:${lesson || ''}${msOf(ms)}`.slice(0, 40), sql: sql ? String(sql).slice(0, 2000) : null });
/** a problem left without a right answer (飛ばした): no points, no counter; for the records ("skip:write:where:41000") */
export const qbSkipRow = (bid, n, type, lesson, ms) => ({ problem_id: `qb:${bid}:${n}`, lesson: 'battle', stage: 'review', ok: false, reason: `skip:${type}:${lesson || ''}${msOf(ms)}`.slice(0, 40), sql: null });
/** a row of the battles' records → { bid, n, type, lesson, ms (or null: rows from before the times were kept), ok, skip, user, at } — null if not an answer */
export function qbParse(a) {
  const m = /^qb:([a-z0-9]{1,12}):(\d{1,6})$/.exec((a && a.problem_id) || ''); if (!m) return null;
  let f = String(a.reason || '').split(':'); const skip = f[0] === 'skip'; if (skip) f = f.slice(1);
  if (!QB_PTS[f[0]]) return null;
  const ms = f.length > 2 && /^\d+$/.test(f[2]) ? +f[2] : null;
  return { bid: m[1], n: +m[2], type: f[0], lesson: f[1] || '', ms, ok: !skip && !!a.ok, skip, user: a.user_id, at: Date.parse(a.created_at) || 0 };
}

/**
 * Each student's points in one battle, from the class log: user → { pts, ok, tried, by: { kind: right answers }, last }.
 * Points come from the kind of each right answer (one per problem), not from anything written by the student.
 */
export function qbScores(rows, battle, pts, teamOf) {
  const b = typeof battle === 'string' ? { id: battle, pts } : battle, pre = `qb:${b.id}:`, out = new Map(), tried = new Set();
  const get = u => { let s = out.get(u); if (!s) out.set(u, s = { pts: 0, ok: 0, tried: 0, by: {}, last: 0 }); return s; };
  (rows || []).forEach(a => { if (a && typeof a.problem_id === 'string' && a.problem_id.startsWith(pre)) get(a.user_id); });   // taking part (join too)
  qbAnswers(Object.assign({}, b, { tplay: false }), rows, teamOf).forEach(x => {
    if (x.skip) return;
    const s = get(x.user), k = x.user + '|' + x.n;
    if (!tried.has(k)) { tried.add(k); s.tried++; }
    if (x.ok) { s.pts += x.pts; s.ok++; s.by[x.type] = (s.by[x.type] || 0) + 1; s.last = Math.max(s.last, x.at); }
  });
  return out;
}
/**
 * The results: { people: [{ nick, user, t, pts, ok, tried, by }] best first, teams: [{ t, n, sum, avg, mvp, members }] best first }.
 * Taking part = a row of the battle (opened it or answered). A team's score: the average of the ones who took part.
 * Ties: more right answers first, then the one who got there first.
 */
export function qbResults(battle, rows, members) {
  const nick = new Map((members || []).map(m => [m.user_id, m.nickname])), sc = qbScores(rows, battle, undefined, qbTeamOf(battle, members));
  const people = [...sc].filter(([u]) => nick.has(u)).map(([u, s]) => {
    const n = nick.get(u), tm = battle.mode === 'team' && battle.assign && Number.isInteger(battle.assign[n]) ? battle.assign[n] : -1;
    return Object.assign({ nick: n, user: u, t: tm }, s);
  }).sort((a, b) => b.pts - a.pts || b.ok - a.ok || (a.last || Infinity) - (b.last || Infinity) || String(a.nick).localeCompare(String(b.nick)));
  const teams = battle.mode === 'team' && battle.teams > 0 ? Array.from({ length: battle.teams }, (_, t) => {
    const ms = people.filter(p => p.t === t), sum = ms.reduce((x, p) => x + p.pts, 0);
    return { t, n: ms.length, sum, avg: ms.length ? Math.round(sum / ms.length * 10) / 10 : 0, mvp: ms.length && ms[0].pts > 0 ? ms[0].nick : null, members: ms };
  }).sort((a, b) => b.avg - a.avg || b.sum - a.sum || a.t - b.t) : [];
  return { people, teams, teacher: qbTeacherPts(battle) };
}
/** what the students are shown at the end (classes.tasks.battle.result): small, names and points only */
export function qbPublish(res) {
  const p = x => ({ nick: x.nick, pts: x.pts, ok: x.ok });
  return { ...(res.teacher ? { teacher: { pts: res.teacher.pts, ok: res.teacher.ok } } : {}), at: Date.now(), teams: res.teams.map(tm => ({ t: tm.t, n: tm.n, avg: tm.avg, mvp: tm.mvp, members: tm.members.slice(0, 40).map(p) })), people: res.people.slice(0, 40).map(x => Object.assign(p(x), { t: x.t })) };
}
/* ---------- the adventure: what the battles gave each student (trophies and titles) ---------- */
/** a student's outcome of a finished battle, from its published result: { top: 1st (with points), mvp } — null if not in it */
export function qbOutcome(b, nick) {
  const res = b && b.result; if (!res || !nick) return null;
  if (b.mode === 'raid') {   // ボス戦: everyone who took part wins together; the last hit is the MVP
    if (!res.raid || !Array.isArray(res.people) || !res.people.some(x => x.nick === nick)) return null;
    return { top: !!res.raid.win, mvp: !!res.raid.win && res.raid.lastHit === nick };
  }
  if (b.mode === 'team' && Array.isArray(res.teams)) {
    const pl = places(res.teams, x => x.avg), i = res.teams.findIndex(tm => (tm.members || []).some(m => m.nick === nick));
    return i < 0 ? null : { top: pl[i] === 1 && res.teams[i].avg > 0, mvp: res.teams[i].mvp === nick };
  }
  if (!Array.isArray(res.people)) return null;
  const pl = places(res.people, x => x.pts), i = res.people.findIndex(x => x.nick === nick);
  return i < 0 ? null : { top: pl[i] === 1 && res.people[i].pts > 0, mvp: false };
}
/** the outcome in the class log (for the student's other devices): no points, ignored by qbScores */
export const qbResRow = (bid, o) => ({ problem_id: `qb:${bid}:res`, lesson: 'battle', stage: 'review', ok: true, reason: [o.top ? 'top' : '', o.mvp ? 'mvp' : ''].filter(Boolean).join(',') || 'took', sql: null });
const QB_ACH_MAX = 200;
/** the student's battles from their class log rows (qb:<id>:join / qb:<id>:res) into ach = { joined, top, mvp, done }: true if anything was added */
export function qbAchFromRows(ach, rows) {
  let changed = false;
  ['joined', 'top', 'mvp', 'done'].forEach(k => { if (!Array.isArray(ach[k])) ach[k] = []; });
  const add = (k, id) => { if (!ach[k].includes(id)) { ach[k].push(id); if (ach[k].length > QB_ACH_MAX) ach[k].shift(); changed = true; } };
  (rows || []).forEach(a => { const m = /^qb:([a-z0-9]{1,12}):(join|res)$/.exec((a && a.problem_id) || ''); if (!m) return;
    add('joined', m[1]);
    if (m[2] === 'res') { add('done', m[1]); const f = String(a.reason || '').split(','); if (f.includes('top')) add('top', m[1]); if (f.includes('mvp')) add('mvp', m[1]); } });
  return changed;
}
/** a finished battle the student took part in, seen once: into ach; the row to log (null if nothing new) */
export function qbAchieve(ach, b, nick, tookPart) {
  ['joined', 'top', 'mvp', 'done'].forEach(k => { if (!Array.isArray(ach[k])) ach[k] = []; });
  if (!b || !b.result || !(tookPart || ach.joined.includes(b.id)) || ach.done.includes(b.id)) return null;
  const o = qbOutcome(b, nick); if (!o) return null;
  [['joined', true], ['done', true], ['top', o.top], ['mvp', o.mvp]].forEach(([k, yes]) => { if (yes && !ach[k].includes(b.id)) { ach[k].push(b.id); if (ach[k].length > QB_ACH_MAX) ach[k].shift(); } });
  return qbResRow(b.id, o);
}

/* ---------- the live board on the students' screens (sent by the teacher's page every few seconds) ---------- */
export const QB_HIDE_MS = 60000;   // "the last minute is a secret": the board is hidden for the last 60 s, until the results
export const qbHidden = (b, now) => !!(b && b.hideLast && b.state === 'run' && now >= b.end - QB_HIDE_MS);
/** what is sent: the teams' averages (or everyone's points), or only "hidden" */
export function qbLivePayload(b, res, now, hints) {
  const h = hints && hints.size ? { hints: Object.fromEntries(hints) } : {};   // 作戦会議 (ADR 0028): sent in the secret last minute too
  if (qbHidden(b, now)) return Object.assign({ bid: b.id, hidden: true }, h);
  const tc = res.teacher ? { teacher: res.teacher.pts } : {};
  return Object.assign(b.mode === 'team' ? { bid: b.id, teams: res.teams.map(x => ({ t: x.t, avg: x.avg, n: x.n })) } : { bid: b.id, people: res.people.slice(0, 60).map(x => [x.nick, x.pts]) }, tc, h);
}
/** a board that came over the network, checked: null if it is not one */
export function qbLiveClean(p, bid) {
  if (!p || typeof p !== 'object' || p.bid !== bid) return null;
  if (p.hidden) return { bid, hidden: true };
  const num = v => (Number.isFinite(+v) ? +v : 0);
  const tc = p.teacher != null && Number.isFinite(+p.teacher) ? { teacher: Math.max(0, Math.min(1e6, +p.teacher)) } : {};
  if (Array.isArray(p.teams)) return Object.assign(qbLiveTeams(p, bid, num), tc);
  if (Array.isArray(p.people)) return Object.assign({ bid, people: p.people.filter(x => Array.isArray(x) && typeof x[0] === 'string').slice(0, 60).map(x => [x[0].slice(0, 40), num(x[1])]) }, tc);
  return null;
}
function qbLiveTeams(p, bid, num) {
  if (Array.isArray(p.teams)) return { bid, teams: p.teams.filter(x => x && Number.isInteger(x.t) && x.t >= 0 && x.t < QB_TEAM_COLORS.length).slice(0, QB_TEAM_COLORS.length).map(x => ({ t: x.t, avg: num(x.avg), n: Math.max(0, Math.floor(num(x.n))) })) };
  if (Array.isArray(p.people)) return { bid, people: p.people.filter(x => Array.isArray(x) && typeof x[0] === 'string').slice(0, 60).map(x => [x[0].slice(0, 40), num(x[1])]) };
  return null;
}
/* ---------- みんなの活躍: the right answers just made, for everyone's screen during the battle ---------- */
export const QB_FEED_N = 6;
export const QB_STREAK = 3;   // this many right answers in a row is shown (3連続正解！)
/**
 * The latest right answers, newest first: [{ nick, type, pts, t (team or -1), streak (right answers in a row, if ≥ QB_STREAK, else 0), at }].
 * name(user) → the name shown ('' = 匿名); halve(at) → true while the damage is halved (a ボス戦's guard).
 */
export function qbFeed(b, rows, name, halve, max = QB_FEED_N, teamOf) {
  const out = [];
  qbAnswers(b, rows, teamOf).forEach(x => {
    if (!x.ok) return;
    const nk = name(x.user); if (nk === null || nk === undefined) return;
    const tm = b.mode === 'team' && b.assign && Number.isInteger(b.assign[nk]) ? b.assign[nk] : -1;
    out.push({ nick: nk, type: x.type, pts: halve && halve(x.at) ? Math.ceil(x.pts / 2) : x.pts, t: tm, streak: x.streak >= QB_STREAK ? x.streak : 0, at: x.at });
  });
  return out.slice(-max).reverse();
}
/** the feed over the network: [[nick, type, pts, team, streak, at]] */
export const qbFeedPack = f => f.map(x => [x.nick, x.type, x.pts, x.t, x.streak, x.at]);
export function qbFeedClean(f) {
  if (!Array.isArray(f)) return [];
  const num = v => (Number.isFinite(+v) ? +v : 0);
  return f.filter(x => Array.isArray(x) && typeof x[0] === 'string' && QB_PTS[x[1]]).slice(0, QB_FEED_N)
    .map(x => ({ nick: x[0].slice(0, 40), type: x[1], pts: Math.max(0, Math.min(2000, num(x[2]))), t: Number.isInteger(x[3]) && x[3] >= 0 && x[3] < QB_TEAM_COLORS.length ? x[3] : -1, streak: Math.max(0, Math.min(999, Math.floor(num(x[4])))), at: num(x[5]) }));
}
/** places 1, 2, 2, 4 … for a sorted list (same key, same place) */
export function places(list, key) { const out = []; list.forEach((x, i) => { out[i] = i && key(list[i - 1]) === key(x) ? out[i - 1] : i + 1; }); return out; }
