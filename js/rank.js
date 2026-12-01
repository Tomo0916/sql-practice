/* =========================================================
 * rank.js — the rank tests (ランクテスト), in the manner of e-typing's level check:
 * how many problems can be solved within a short time limit.
 *
 * A test for each subject (the app's 8 chapters) and tier (初級 / 中級 / 上級): 24 tests.
 *   初級, 中級: ordering problems with few pieces (at most 6 / 8: the more clicks, the more tedium, not skill)
 *   上級:       the SQL typed in full, checked by its result (more work for each: 20 points)
 * Time limit: 初級 2 min, 中級 3 min, 上級 4 min. Problems keep coming until the time is up.
 *   - a wrong answer is a miss; the student can fix it and check again (a typed SQL that does not run is not a miss)
 *   - a problem the student does not know can be passed (no points, not a miss)
 *   score = points × solved − 3 × misses (not below 0); points: 10, 10, 20
 * Pure functions (check.mjs tests them); the screen is in student.js.
 * ========================================================= */
import { LESSONS, bandLevel } from './lessons.js';
import { th, t, esc } from './i18n.js';
import { LESSON_BY_KEY } from './engine.js';

export const RK_N = 10;   // problems made at the start (more are made as they are used)
/** the time limit of each tier, in seconds */
export const RK_SEC = { beginner: 120, intermediate: 180, advanced: 240 };
export const RK_PT = 10, RK_MISS = 3;   // points for a solved problem, minus for a miss
/** points for a solved problem in each tier: typing a whole SQL (上級) is worth two ordering problems */
export const RK_PTS = { beginner: 10, intermediate: 10, advanced: 20 };
/** the tiers where the SQL is typed in full (the others: ordering) */
export const rankTyped = tier => tier === 'advanced';
/** at most this many pieces to put in order (a trap piece comes on top) */
export const RK_PIECES = { beginner: 6, intermediate: 8 };
export const RK_TIERS = ['beginner', 'intermediate', 'advanced'];
/** the subjects (the app's chapters; data analysis has no ordering problems) */
export const RK_CHAPTERS = ['basics', 'filter', 'sort', 'change', 'agg', 'func', 'sub', 'join'];
/** a test = a subject and a tier: 'join-advanced' */
export const rankKey = (ch, tier) => `${ch}-${tier}`;
export const rankParse = key => { const m = /^([a-z]+)-(beginner|intermediate|advanced)$/.exec(key || ''); return m && RK_CHAPTERS.includes(m[1]) ? { ch: m[1], tier: m[2] } : null; };
/** the lessons of a subject, in order (not the question-only ones) */
export const rankLessons = ch => LESSONS.filter(l => l.ch === ch && l.kind !== 'quiz' && l.key !== 'types').map(l => l.key);
/** the ranks and the score each starts at (provisional: to be tuned with real results) */
export const RK_RANKS = ['E', 'D', 'C', 'B', 'A', 'S', 'SS'];
export const RK_FROM = [0, 20, 40, 60, 80, 110, 140];
export const rankOf = score => RK_RANKS[RK_FROM.filter(t => score >= t).length - 1];
export const rankToNext = score => { const i = RK_FROM.filter(t => score >= t).length; return i >= RK_FROM.length ? null : RK_FROM[i] - score; };

/** the lesson of problem i: the subject's lessons in order, round and round */
export const rankSlot = (ch, i) => { const ls = rankLessons(ch); return ls[i % ls.length]; };

/* a clause starts with one of these words (outside brackets): pieces are joined only inside one clause */
const CLAUSE_WORD = /^(SELECT|FROM|WHERE|GROUP|HAVING|ORDER|LIMIT|OFFSET|JOIN|INNER|LEFT|RIGHT|CROSS|FULL|ON|SET|VALUES|INSERT|UPDATE|DELETE|UNION|INTERSECT|EXCEPT|WITH)\b/i;
/**
 * Fewer pieces: neighbours in the right order are joined (the shortest pair first, inside one clause, never the piece
 * a trap piece copies) until there are at most cap. The SQL is the pieces joined by spaces, so nothing else changes.
 */
export function capPieces(task, cap) {
  if (!task || !cap || task.answer.length <= cap) return task;
  const by = Object.fromEntries(task.chunks.map(c => [c.id, Object.assign({}, c)])), ans = task.answer.slice(), grp = {};
  let depth = 0, g = 0;
  ans.forEach((id, i) => { const t = by[id].text; if (i && depth === 0 && CLAUSE_WORD.test(t)) g++; grp[id] = g; for (const ch of t) { if (ch === '(') depth++; else if (ch === ')') depth = Math.max(0, depth - 1); } });
  const words = id => by[id].text.split(/\s+/).length;
  while (ans.length > cap) {
    let best = -1, bw = Infinity;
    for (let i = 0; i + 1 < ans.length; i++) {
      const a = ans[i], b = ans[i + 1];
      if (grp[a] !== grp[b] || a === task.twin || b === task.twin) continue;
      const w = words(a) + words(b); if (w < bw) { bw = w; best = i; }
    }
    if (best < 0) break;   // one piece per clause already
    const a = ans[best], b = ans[best + 1];
    by[a].text = `${by[a].text} ${by[b].text}`; delete by[b]; ans.splice(best + 1, 1);
  }
  return Object.assign({}, task, { chunks: task.chunks.filter(c => c.distractor || by[c.id]).map(c => (c.distractor ? c : by[c.id])), answer: ans });
}
/**
 * Problem i of one test; seen: the SQL already used. The tier decides how hard:
 *   beginner     — the lesson's easiest level, the shortest problem of a few made, no trap piece, at most 6 pieces
 *   intermediate — the middle level, a problem of middle length, a trap piece when there is one, at most 8 pieces
 *   advanced     — the hardest level, typed in full: of a few made, the middle one in length (hard, not long to type)
 */
export function rankProblem(engine, ch, tier, seed, i, seen = new Set()) {
  const key = rankSlot(ch, i), lesson = LESSON_BY_KEY[key], sets = engine.themesFor(lesson), lv = bandLevel(key, RK_TIERS.indexOf(tier) + 1), cands = [];
  const typed = rankTyped(tier);
  for (let k = 0; k < 60 && cands.length < 5; k++) {
    const ds = sets[(k + i) % sets.length], sd = `RK${seed}|${ch}|${tier}|${i}|${k}`;
    const p = lv ? engine.genLevel(lesson, ds, sd, lv) || engine.genOne(lesson, ds, sd) : engine.genOne(lesson, ds, sd);
    if (!p) continue;
    const prob = engine.buildProblem(lesson, p, typed ? 'write' : 'order2', 0, ds.table || ds.key);
    if (seen.has(prob.sql) || cands.some(c => c.sql === prob.sql)) continue;
    Object.assign(prob, { id: `rank:${seed}:${ch}:${tier}:${i}:${prob.id}`, kind: 'practice', test: true, rank: true, rn: i }, typed ? { typed: true } : {});
    if (typed) { cands.push(prob); continue; }
    const task = engine.orderTask(prob);
    if (task && task.fine) cands.push(prob);
  }
  if (!cands.length) return null;
  const size = p => (typed ? p.sql.length : engine.orderTask(p).answer.length);
  const by = cands.slice().sort((a, b) => size(a) - size(b));
  const prob = tier === 'beginner' ? by[0] : by[Math.floor((by.length - 1) / 2)];
  if (!typed) {
    const t = engine.orderTask(prob);
    prob._order = capPieces(tier === 'beginner' ? Object.assign({}, t, { chunks: t.chunks.filter(c => !c.distractor), twin: null }) : t, RK_PIECES[tier]);   // no trap piece in 初級
  }
  seen.add(prob.sql);
  return prob;
}
/** problems from..from+n−1 of a test (skipping a lesson that makes none) */
export function rankProblems(engine, ch, tier, seed, n = RK_N, from = 0, seen = new Set()) {
  const out = [];
  for (let i = from; out.length < n && i < from + n * 3; i++) { const p = rankProblem(engine, ch, tier, seed, i, seen); if (p) out.push(p); }
  return out;
}

/** score of a finished test */
export function rankScore(solved, misses, tier) {
  const score = Math.max(0, (RK_PTS[tier] || RK_PT) * solved - RK_MISS * misses), acc = solved + misses ? solved / (solved + misses) : 0;
  return { score, rank: rankOf(score), acc: Math.round(acc * 1000) / 10 };
}

/** the class log of a result (problem_id ≤ 80, reason ≤ 40): rk:<subject-tier>:<score>:<rank> */
export const rankRow = r => ({ problem_id: `rk:${r.test}:${r.score}:${r.rank}`, lesson: 'rank', stage: 'review', ok: true,
  reason: `${r.solved} ok ${r.misses} miss`.slice(0, 40),
  sql: JSON.stringify({ t: r.test, acc: r.acc, ok: r.solved, pass: r.passed, miss: r.misses, ms: r.ms }).slice(0, 2000) });
export const isRankRow = a => !!(a && a.problem_id && a.problem_id.startsWith('rk:'));
export function rankFromRow(a) {
  const [, test, score, rank] = a.problem_id.split(':');
  let d = {}; try { d = JSON.parse(a.sql || '{}'); } catch (e) { /* an old row */ }
  return { test, score: +score, rank, acc: d.acc, solved: d.ok, passed: d.pass, misses: d.miss, ms: d.ms, at: a.created_at, user: a.user_id };
}
/** is result a better than result b? the higher score; at the same score, one without passes ("A" beats "A (with passes)") */
export const rankBetter = (a, b) => !b || a.score > b.score || (a.score === b.score && !a.passed && !!b.passed);
/**
 * The rank tests taken on another device (the class log's rk: rows) into this device's records (S.progress.rank):
 * a test this device has never taken gets its history; for the others only what decides the tiers and the weapons is added
 * (a result of B or better, and of S or better, without passes), and the best score. true if anything changed.
 */
export function mergeRankRows(rank, rows) {
  const by = {};
  (rows || []).filter(isRankRow).forEach(a => { const r = rankFromRow(a); if (!rankParse(r.test) || !Number.isFinite(r.score)) return;
    (by[r.test] = by[r.test] || []).push({ s: r.score, r: r.rank, acc: r.acc, ok: r.solved, miss: r.misses, pass: r.passed || 0, at: Date.parse(r.at) || 0 }); });
  let changed = false;
  const atLeast = k => h => !h.pass && RK_RANKS.indexOf(h.r) >= RK_RANKS.indexOf(k);
  Object.entries(by).forEach(([test, list]) => {
    list.sort((x, y) => y.at - x.at);
    const rec = rank[test] = rank[test] || { best: 0, hist: [] };
    if (!Array.isArray(rec.hist)) rec.hist = [];
    if (!rec.hist.length) { rec.hist = list.slice(0, 10); rec.best = 0; rec.bestP = 0; changed = true; }
    [atLeast('B'), atLeast('S')].forEach(f => { if (!rec.hist.some(f)) { const x = list.find(f); if (x) { rec.hist = [...rec.hist, x].sort((p, q) => (q.at || 0) - (p.at || 0)).slice(0, 10); if (!rec.hist.includes(x)) rec.hist[rec.hist.length - 1] = x; changed = true; } } });
    list.forEach(x => { if (rankBetter({ score: x.s, passed: x.pass }, { score: rec.best || 0, passed: rec.bestP || 0 })) { rec.best = x.s; rec.bestP = x.pass; changed = true; } });
  });
  return changed;
}
/** the class ranking of one test ('join-advanced'): each student's best, high to low (ties: without passes first, then the earlier one) */
export function classRanking(rows, test) {
  const best = {};
  rows.filter(isRankRow).map(rankFromRow).filter(r => r.test === test).forEach(r => {
    const b = best[r.user];
    if (rankBetter(r, b) || (!rankBetter(b, r) && r.at < b.at)) best[r.user] = r;
  });
  return Object.values(best).sort((a, b) => b.score - a.score || (!!a.passed - !!b.passed) || (a.at < b.at ? -1 : 1));
}

/* ---------- 総合ランキング: each rank test's best, added up (rows from rank_total) ---------- */
export const RK_TESTS = RK_CHAPTERS.length * RK_TIERS.length;   // 24
/** places: the same total and the same number of tests with passes share a place */
export function totalPlaces(rows) { const p = []; rows.forEach((r, i) => { p[i] = i && rows[i - 1].total === r.total && rows[i - 1].passed === r.passed ? p[i - 1] : i + 1; }); return p; }
/**
 * The board. o = { lang, all (every class), top (show the first n, and me), act (data-act of the class / all switch), state ('loading' | null) }
 * rows: null = the database has no rank_total yet.
 */
export function totalBoardHTML(rows, o) {
  const L = o.lang, H = (k, v) => th(k, L, v);
  const seg = `<div class="seg rk-tscope">${[[false, 'rk.total.class'], [true, 'rk.total.all']].map(([v, k]) => `<button type="button" class="seg-b ${!!o.all === v ? 'on' : ''}" data-act="${o.act}" data-v="${v ? 'all' : 'class'}" aria-pressed="${!!o.all === v}">${H(k)}</button>`).join('')}</div>`;
  let body;
  if (o.state === 'loading') body = `<p class="muted small">${H('rk.loading')}</p>`;
  else if (rows === null) body = `<p class="muted small">${H(o.teacher ? 'rk.total.needT' : 'rk.total.need')}</p>`;
  else if (!rows.length) body = `<p class="muted small">${H('rk.total.none')}</p>`;
  else {
    const place = totalPlaces(rows), mi = rows.findIndex(r => r.me), top = o.top || rows.length;
    const show = rows.map((r, i) => i).filter(i => i < top || i === mi), max = Math.max(1, rows[0].total);
    body = `${mi >= 0 ? `<p class="rk-myplace">${H(o.all ? 'rk.total.myPlaceAll' : 'rk.myPlace', { n: place[mi], m: rows.length })}</p>` : ''}
      <ol class="rk-total">${show.map(i => { const r = rows[i];
        return `${i === mi && i >= top ? '<li class="gap" aria-hidden="true">⋯</li>' : ''}<li class="${r.me ? 'me' : ''} ${r.same ? '' : 'other'} ${place[i] <= 3 ? 'top top' + place[i] : ''}">
          <span class="rt-place">${place[i] <= 3 ? `<span class="place p${place[i]}">${place[i]}</span>` : place[i]}</span>
          <span class="rt-name">${o.avatar && r.same && r.nickname ? o.avatar(r.nickname) : ''}${anonNameHTML(r, L)}${r.me ? ` <span class="tag">${H('rk.you')}</span>` : ''}</span>
          <span class="rt-bar"><i style="width:${Math.round(r.total / max * 100)}%"></i></span>
          <span class="rt-pts"><b>${r.total}</b><small>${H('rk.total.pt')}</small></span>
          <span class="rt-tests muted small">${H('rk.total.tests', { n: r.tests, m: RK_TESTS })}${r.passed ? ` · ${H('rk.total.withPass', { n: r.passed })}` : ''}</span></li>`; }).join('')}</ol>`;
  }
  return `<div class="rk-tboard"><div class="rk-thead"><div><h3>${H('rk.total.title')}</h3><p class="muted small">${H('rk.total.sub', { m: RK_TESTS })}</p></div>${seg}</div>
    ${o.all ? `<p class="muted small rk-tnote">🔒 ${H('rk.total.allNote')}</p>` : ''}${body}</div>`;
}
/** a name in a ranking: '' = 匿名 (the database hides it); anon = the teacher sees the name and that the student chose 匿名 */
export const anonNameHTML = (r, L) => (r.nickname ? `${esc(r.nickname)}${r.anon ? ` <span class="rk-anon" title="${esc(t('rk.anonMark', L))}">🔒</span>` : ''}` : `<span class="rk-anon">🔒 ${th('rk.anon', L)}</span>`);
/** the class's 総合ランキング from its own rows (the teacher has them): the same as rank_total(class) */
export function classTotals(rows, members) {
  const best = {};
  rows.filter(isRankRow).map(rankFromRow).filter(r => rankParse(r.test)).forEach(r => { const k = r.user + '|' + r.test, b = best[k]; if (rankBetter(r, b) || (!rankBetter(b, r) && r.at < b.at)) best[k] = r; });
  const tot = {};
  Object.values(best).forEach(r => { const t = (tot[r.user] = tot[r.user] || { user: r.user, total: 0, tests: 0, passed: 0, last_at: r.at }); t.total += r.score; t.tests++; if (r.passed) t.passed++; if (r.at > t.last_at) t.last_at = r.at; });
  const mem = u => members.find(m => m.user_id === u) || {}, nick = u => mem(u).nickname;
  return Object.values(tot).filter(t => nick(t.user)).sort((a, b) => b.total - a.total || a.passed - b.passed || (a.last_at < b.last_at ? -1 : 1))
    .map(t => ({ nickname: nick(t.user), anon: !!mem(t.user).anon, total: t.total, tests: t.tests, passed: t.passed, last_at: t.last_at, me: false, same: true }));
}
