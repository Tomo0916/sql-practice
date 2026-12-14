/* =========================================================
 * paper.js — 紙テストの問題を配信 (ADR 0019). A written test made for paper (its own table and its own questions)
 * sent to the class as it is, in the format the teacher picks: ならべかえ (the SQL in pieces, a wrong piece among them)
 * or 全部入力 (write the SQL). The same questions, the same table, the same points as the paper.
 * The table has the paper's name (products): while the test is on screen, the engine puts it in front of the app's own
 * table of the same name (engine.useTables, a TEMP table) and takes it away after.
 * The texts are in the language files: pp.<set>.title, pp.<set>.<question id>. No DOM (check.mjs tests it).
 *
 * ── To add a paper test ──
 *   1. add an entry to PAPERS (tables, and the questions with the lesson each one belongs to, the SQL and the points: 100 in all)
 *   2. add pp.<set>.title and pp.<set>.<id> to every language file
 *   3. node tools-next/check.mjs — every answer runs on the table, the points make 100, the ordering pieces can be made
 * ========================================================= */
import { LESSON_BY_KEY, topOrderBy } from './engine.js';
import { capPieces } from './rank.js';

export const PP_FMTS = ['order', 'write'];
export const PP_LIMITS = [10, 15, 20, 30, 50];   // minutes the teacher can choose
export const PP_LIMIT0 = 20;
export const PP_PIECES = 10;                      // the most pieces of one ordering problem (a wrong one among them)

export const PAPERS = {
  /* SQL 筆記テスト（レッスン 1〜23、2ページ版）— the paper of 2026-12-13 */
  w23: {
    tables: {
      products: {
        columns: [['id', 'INTEGER'], ['name', 'TEXT'], ['category', 'TEXT'], ['price', 'INTEGER'], ['stock', 'INTEGER'], ['released', 'TEXT']],
        rows: [[1, 'Pen', 'stationery', 120, 50, '2025-04-01'], [2, 'Notebook', 'stationery', 200, null, '2025-06-15'], [3, 'Mug', 'kitchen', 800, 12, '2024-11-20'], [4, 'Plate', 'kitchen', 1500, 5, '2025-01-10'],
          [5, 'Towel', 'bath', 600, 30, '2024-09-05'], [6, 'Soap', 'bath', 300, null, '2025-08-30'], [7, 'Eraser', 'stationery', 80, 100, '2023-12-01'], [8, 'Glass', 'kitchen', 450, 20, '2025-03-03']]
      }
    },
    qs: [
      { id: 'A1', l: 'select', pts: 5, sql: 'SELECT name, price FROM products;' },
      { id: 'A2', l: 'where', pts: 5, sql: 'SELECT name, price FROM products WHERE price >= 600;' },
      { id: 'A3', l: 'orderby', pts: 5, sql: 'SELECT name, price FROM products ORDER BY price DESC;' },
      { id: 'A4', l: 'distinct', pts: 5, sql: 'SELECT DISTINCT category FROM products;' },
      { id: 'B1', l: 'andor', pts: 5, sql: "SELECT name FROM products WHERE category = 'kitchen' AND price < 1000;" },
      { id: 'B2', l: 'like', pts: 5, sql: "SELECT name FROM products WHERE name LIKE 'P%';" },
      { id: 'B3', l: 'null', pts: 5, sql: 'SELECT name FROM products WHERE stock IS NULL;' },
      { id: 'B4', l: 'limit', pts: 5, sql: 'SELECT name, price FROM products ORDER BY price DESC LIMIT 3;' },
      { id: 'C1', l: 'groupby', pts: 8, sql: 'SELECT category, SUM(stock) FROM products GROUP BY category;' },
      { id: 'C2', l: 'wherehaving', pts: 8, sql: 'SELECT category, COUNT(*) FROM products WHERE price >= 300 GROUP BY category HAVING COUNT(*) >= 2;' },
      { id: 'C3', l: 'case', pts: 8, sql: "SELECT name, CASE WHEN price >= 500 THEN 'high' ELSE 'low' END AS level FROM products;" },
      { id: 'D1', l: 'calc', pts: 8, sql: "SELECT name, ROUND(price * 1.1) AS tax_price FROM products WHERE category = 'kitchen';" },
      { id: 'D2', l: 'coalesce', pts: 8, sql: 'SELECT name, COALESCE(stock, 0) FROM products;' },
      { id: 'E1', l: 'update', pts: 5, sql: "UPDATE products SET price = 350 WHERE name = 'Soap';" },
      { id: 'E2', l: 'delete', pts: 5, sql: 'DELETE FROM products WHERE price < 150;' },
      { id: 'F1', l: 'having', pts: 10, sql: 'SELECT category, COUNT(*) FROM products GROUP BY category HAVING COUNT(*) >= 3;', wrong: 'SELECT category, COUNT(*) FROM products WHERE COUNT(*) >= 3 GROUP BY category;' }
    ]
  }
};
export const PP_SETS = Object.keys(PAPERS);
export const ppSetOf = it => (it && PAPERS[it.ref] ? it.ref : PP_SETS[0]);
export const ppFmtOf = it => (it && PP_FMTS.includes(it.fmt) ? it.fmt : 'order');
export const ppLimitOf = it => (it && PP_LIMITS.includes(+it.limit) ? +it.limit : PP_LIMIT0);
export const ppMax = set => PAPERS[set].qs.reduce((a, q) => a + q.pts, 0);

/**
 * The problems of a paper test in a format: the workspace's problems (one per screen, the rank tests' look: prob.rank).
 * engine must have the paper's tables in front (engine.useTables(PAPERS[set].tables)) when the ordering pieces are made.
 */
export function ppProblems(engine, set, fmt) {
  const P = PAPERS[set]; if (!P) return [];
  return P.qs.map((q, i) => {
    const prob = {
      id: `pp:${set}:${q.id}`, lesson: q.l, kind: 'practice', stage: fmt === 'order' ? 'order' : 'write', level: 2, wn: 1, of: 1, idx: i,
      tables: Object.keys(P.tables), p: {}, sql: q.sql, blank: q.sql, steps: [], ordered: topOrderBy(q.sql), theme: Object.keys(P.tables)[0],
      test: true, rank: true, pp: { set, q: q.id, n: i, pts: q.pts }, qKey: `pp.${set}.${q.id}`, ppWrong: q.wrong || null
    };
    if (fmt === 'order') { const t = engine.orderTask(prob); prob._order = t ? capPieces(t, PP_PIECES) : null; }
    else prob.typed = true;
    return prob;
  });
}
/** done = { prob.id: true/false } → { score, max, ok, n, r } (r: '1' right, '0' wrong, '-' no answer, in the paper's order) */
export function ppResult(set, done) {
  const P = PAPERS[set]; if (!P) return { score: 0, max: 0, ok: 0, n: 0, r: '' };
  const v = q => done[`pp:${set}:${q.id}`];
  const r = P.qs.map(q => (v(q) === true ? '1' : v(q) === false ? '0' : '-')).join('');
  return ppFromR(set, r);
}
export function ppFromR(set, r) {
  const P = PAPERS[set]; if (!P) return { score: 0, max: 0, ok: 0, n: 0, r: '' };
  r = String(r || '').padEnd(P.qs.length, '-').slice(0, P.qs.length);
  return { score: P.qs.reduce((a, q, i) => a + (r[i] === '1' ? q.pts : 0), 0), max: ppMax(set), ok: [...r].filter(c => c === '1').length, n: P.qs.length, r };
}
/** the class log's row data: the score, the marks, the wrong answers ({ question id: SQL }, the whole under 1900 characters) */
export function ppData(set, fmt, res, ans) {
  const w = {}; let len = 0;
  PAPERS[set].qs.forEach((q, i) => { if (res.r[i] === '1') return; const a = String((ans || {})[`pp:${set}:${q.id}`] || '').slice(0, 200); if (!a || len + a.length > 1600) return; w[q.id] = a; len += a.length + 8; });
  return { s: res.score, r: res.r, set, f: fmt, w };
}
export const ppReason = res => `${res.score}/${res.max}`;
/** a lesson every question belongs to (the area shown to the teacher) */
export const ppLessonOk = set => PAPERS[set].qs.every(q => !!LESSON_BY_KEY[q.l]);
