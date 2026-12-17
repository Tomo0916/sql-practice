/* =========================================================
 * know.js — SQLの知識 (ADR 0025): short questions on the rules of SQL, made new each time from the practice tables.
 * No DOM (tools-next/check.mjs tests it). The page is know-ui.js.
 *
 * A question: { id, topic, fmt, key, v, sql, opts, ans, why, wv }
 *   fmt   — choice (4択: opts are SQL or text keys), tf (○×: a statement), mark (記号えらび: what goes in the □ around a value),
 *           spot (どこがまちがい？: tap the wrong piece of an SQL; opts are its pieces)
 *   key/v — the question (i18n key and its values); why/wv — the one-line reason shown after the answer
 *   opts  — [{ c: 'SQL code' } | { k: 'i18n key', v }]; ans — the index of the right one
 * Every topic belongs to the lessons where it is taught (案C: the lesson's quiz, and the 「SQLの知識」 page by topic).
 * ========================================================= */
import { SINGLE_DATASETS } from './datasets.js';
import { th, esc } from './i18n.js';

export const KN_TOPICS = [   // [topic, its lessons]
  ['quote', ['where', 'like', 'types']],
  ['order', ['select', 'where', 'orderby', 'limit', 'groupby', 'having']],
  ['ops', ['andor', 'between', 'like', 'where']],
  ['null', ['null', 'aggfn', 'coalesce']],
  ['agg', ['aggfn', 'groupby', 'having', 'wherehaving']],
  ['exec', ['alias', 'orderby', 'wherehaving']],
  ['words', ['intro', 'select', 'types']],
  // 2026-12-17 (ADR 0033): the class's most common mistakes — a comma before FROM, no comma, ORDER BY / DESC, DML
  ['syntax', ['select', 'alias', 'orderby', 'groupby', 'insert']],
  ['sort', ['orderby', 'distinct', 'limit']],
  ['dml', ['insert', 'update', 'delete']]
];
export const KN_PER_SET = 5;   // questions in one round
export const KN_XP = 5;        // XP for each right answer (the first answer)
export const KN_FMTS = ['choice', 'tf', 'mark', 'spot'];
export const topicsOfLesson = key => KN_TOPICS.filter(([, ls]) => ls.includes(key)).map(([t]) => t);

/* ---------- a small seeded random ---------- */
function rng(seed) {
  let a = 0; for (const ch of String(seed)) a = (Math.imul(a ^ ch.charCodeAt(0), 2654435761) + 0x9e3779b9) | 0;
  const next = () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return { next, int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)), pick: xs => xs[Math.floor(next() * xs.length)], shuffle: xs => { const o = xs.slice(); for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; } return o; } };
}
/** put the right option among the wrong ones at a random place: { opts, ans } */
function mix(R, right, wrong) { const opts = R.shuffle([right, ...wrong]); return { opts, ans: opts.indexOf(right) }; }

/** a practice table, and a text value, a number value from one of its rows */
function tableOf(R) {
  const ds = R.pick(SINGLE_DATASETS.filter(d => d.roles && d.roles.name && d.roles.cat && d.roles.n1));
  const cols = ds.columns || ds.cols, ci = c => cols.findIndex(x => x[0] === c), row = R.pick(ds.rows);
  const r = ds.roles, catVals = [...new Set(ds.rows.map(x => x[ci(r.cat)]))];
  const nums = ds.rows.map(x => x[ci(r.n1)]).filter(v => typeof v === 'number').sort((a, b) => a - b);
  const cv = R.pick(catVals), cv2 = catVals.find(x => x !== cv) ?? cv;
  return { t: ds.table, nm: String(row[ci(r.name)]), name: r.name, cat: r.cat, n1: r.n1, cv, cv2, nv: row[ci(r.n1)], nums, rows: ds.rows.length, cols: cols.map(x => x[0]) };
}

/* ---------- the questions of each topic: each maker gives one question ---------- */
/** a statement: true (ans 0) or false (ans 1) */
const tf = (R, list) => { const s = R.pick(list); return { fmt: 'tf', key: s[0], why: s[0].replace('kn.s.', 'kn.w.s.'), opts: [{ k: 'kn.o.true' }, { k: 'kn.o.false' }], ans: s[1] }; };

const MAKERS = {
  quote: [
    R => { const d = tableOf(R);   // the right WHERE for a text value
      return { fmt: 'choice', key: 'kn.q.quoteWhere', v: { t: d.t, c: d.cat, x: d.cv }, why: 'kn.w.quoteText',
        ...mix(R, { c: `WHERE ${d.cat} = '${d.cv}'` }, [{ c: `WHERE ${d.cat} = ${d.cv}` }, { c: `WHERE '${d.cat}' = '${d.cv}'` }, { c: `WHERE '${d.cat} = ${d.cv}'` }]) }; },
    R => { const d = tableOf(R);   // what goes around a text value
      return { fmt: 'mark', key: 'kn.q.mark', sql: `SELECT ${d.name} FROM ${d.t} WHERE ${d.cat} = □${d.cv}□;`, why: 'kn.w.quoteText', opts: [{ c: "'" }, { c: '"' }, { k: 'kn.o.none' }], ans: 0 }; },
    R => { const d = tableOf(R);   // and around a number
      return { fmt: 'mark', key: 'kn.q.mark', sql: `SELECT ${d.name} FROM ${d.t} WHERE ${d.n1} = □${d.nv}□;`, why: 'kn.w.quoteNum', opts: [{ c: "'" }, { c: '"' }, { k: 'kn.o.none' }], ans: 2 }; },
    R => { const s = R.pick([['kn.s.colQuote', 1], ['kn.s.textQuote', 0], ['kn.s.numQuote', 1], ['kn.s.unquoted', 0]]);
      return { fmt: 'tf', key: s[0], why: s[0].replace('kn.s.', 'kn.w.s.'), opts: [{ k: 'kn.o.true' }, { k: 'kn.o.false' }], ans: s[1] }; },
    R => { const d = tableOf(R), bad = R.pick(['value', 'col']);   // どこがまちがい？
      const parts = ['SELECT', d.name, 'FROM', d.t, 'WHERE', bad === 'col' ? `'${d.cat}'` : d.cat, '=', bad === 'value' ? d.cv : `'${d.cv}'`, ';'];
      return { fmt: 'spot', key: 'kn.q.spot', sql: '', why: bad === 'value' ? 'kn.w.spotValue' : 'kn.w.spotCol', opts: parts.map(c => ({ c })), ans: bad === 'value' ? 7 : 5 }; },
    R => { const d = tableOf(R);   // INSERT: a text value in ' ', a number bare (2026-12-17: the class's most common mistake is the quotes)
      return { fmt: 'choice', key: 'kn.q.insertQuote', v: { t: d.t }, why: 'kn.w.insertQuote', ...mix(R, { c: `VALUES ('${d.nm}', ${d.nv})` }, [{ c: `VALUES (${d.nm}, ${d.nv})` }, { c: `VALUES ('${d.nm}, ${d.nv}')` }, { c: `VALUES ('${d.nm}', '${d.nv})` }]), sql: `INSERT INTO ${d.t} (${d.name}, ${d.n1}) …;` }; }
  ],
  order: [
    R => { const d = tableOf(R);   // the right order of the clauses
      const s = `SELECT ${d.name}`, f = `FROM ${d.t}`, w = `WHERE ${d.n1} > ${d.nums[1]}`, o = `ORDER BY ${d.n1}`;
      return { fmt: 'choice', key: 'kn.q.orderRight', why: 'kn.w.order', ...mix(R, { c: `${s} ${f} ${w} ${o};` }, [{ c: `${s} ${w} ${f} ${o};` }, { c: `${s} ${f} ${o} ${w};` }, { c: `${f} ${s} ${w} ${o};` }]) }; },
    R => { const s = R.pick([['kn.s.orderBeforeWhere', 1], ['kn.s.limitLast', 0], ['kn.s.havingAfterGroup', 0], ['kn.s.fromFirst', 1]]);
      return { fmt: 'tf', key: s[0], why: s[0].replace('kn.s.', 'kn.w.s.'), opts: [{ k: 'kn.o.true' }, { k: 'kn.o.false' }], ans: s[1] }; },
    R => { const d = tableOf(R);   // どこがまちがい？ WHERE after ORDER BY
      const parts = ['SELECT', d.name, 'FROM', d.t, 'ORDER BY', d.n1, `WHERE ${d.n1} > ${d.nums[1]}`, ';'];
      return { fmt: 'spot', key: 'kn.q.spot', why: 'kn.w.spotOrder', opts: parts.map(c => ({ c })), ans: 6 }; },
    R => { const d = tableOf(R);   // which clause comes last
      return { fmt: 'choice', key: 'kn.q.lastClause', why: 'kn.w.lastClause', ...mix(R, { c: 'LIMIT' }, [{ c: 'ORDER BY' }, { c: 'WHERE' }, { c: 'GROUP BY' }]), v: { t: d.t } }; },
    R => { const d = tableOf(R);   // どこがまちがい？ HAVING before GROUP BY
      const parts = ['SELECT', `${d.cat}, COUNT(*)`, 'FROM', d.t, 'HAVING COUNT(*) > 1', `GROUP BY ${d.cat}`, ';'];
      return { fmt: 'spot', key: 'kn.q.spot', why: 'kn.w.spotHaving', opts: parts.map(c => ({ c })), ans: 4 }; },
    R => { const d = tableOf(R);   // どこがまちがい？ LIMIT before ORDER BY
      const parts = ['SELECT', d.name, 'FROM', d.t, 'LIMIT 3', `ORDER BY ${d.n1} DESC`, ';'];
      return { fmt: 'spot', key: 'kn.q.spot', why: 'kn.w.spotLimit', opts: parts.map(c => ({ c })), ans: 4 }; },
    R => { const d = tableOf(R);   // the order with GROUP BY and HAVING
      const g = `GROUP BY ${d.cat}`, h = 'HAVING COUNT(*) > 1', o = 'ORDER BY COUNT(*) DESC', w = `WHERE ${d.n1} > ${d.nums[1]}`;
      return { fmt: 'choice', key: 'kn.q.orderGroup', why: 'kn.w.orderGroup', sql: `SELECT ${d.cat}, COUNT(*) FROM ${d.t} …;`, ...mix(R, { c: `${w} ${g} ${h} ${o}` }, [{ c: `${g} ${w} ${h} ${o}` }, { c: `${w} ${h} ${g} ${o}` }, { c: `${w} ${g} ${o} ${h}` }]) }; }
  ],
  ops: [
    R => { const d = tableOf(R), lo = d.nums[1], hi = d.nums[d.nums.length - 2];   // BETWEEN takes both ends
      return { fmt: 'tf', key: 'kn.q.between', v: { c: d.n1, a: lo, b: hi, x: hi }, sql: `WHERE ${d.n1} BETWEEN ${lo} AND ${hi}`, why: 'kn.w.between', opts: [{ k: 'kn.o.in' }, { k: 'kn.o.out' }], ans: 0 }; },
    R => { const d = tableOf(R), ch = d.nm.slice(0, 1).toUpperCase();   // LIKE: starts with
      const kind = R.pick(['start', 'end', 'has']), right = { start: `'${ch}%'`, end: `'%${ch}'`, has: `'%${ch}%'` }[kind];
      return { fmt: 'choice', key: 'kn.q.like.' + kind, v: { c: d.name, x: ch }, why: 'kn.w.like', ...mix(R, { c: `${d.name} LIKE ${right}` }, [`'${ch}%'`, `'%${ch}'`, `'%${ch}%'`, `'${ch}_'`].filter(x => x !== right).slice(0, 3).map(x => ({ c: `${d.name} LIKE ${x}` }))) }; },
    R => ({ fmt: 'choice', key: 'kn.q.underscore', why: 'kn.w.underscore', ...mix(R, { k: 'kn.o.one' }, [{ k: 'kn.o.zeroOrMore' }, { k: 'kn.o.oneOrMore' }, { k: 'kn.o.space' }]) }),
    R => { const s = R.pick([['kn.s.neq', 0], ['kn.s.andFirst', 0], ['kn.s.orFirst', 1]]);
      return { fmt: 'tf', key: s[0], why: s[0].replace('kn.s.', 'kn.w.s.'), opts: [{ k: 'kn.o.true' }, { k: 'kn.o.false' }], ans: s[1] }; },
    R => { const d = tableOf(R);   // AND before OR (the class: AND and OR without ( ))
      return { fmt: 'choice', key: 'kn.q.andOr', v: { a: d.cv, b: d.cv2, c: d.cat, n: d.n1, x: d.nums[1] }, why: 'kn.w.andOr', sql: `WHERE ${d.cat} = '${d.cv}' OR ${d.cat} = '${d.cv2}' AND ${d.n1} > ${d.nums[1]}`,
        ...mix(R, { k: 'kn.o.andFirst' }, [{ k: 'kn.o.orFirst' }, { k: 'kn.o.leftFirst' }, { k: 'kn.o.error' }]) }; },
    R => { const d = tableOf(R);   // ( ) around the OR
      return { fmt: 'choice', key: 'kn.q.paren', v: { a: d.cv, b: d.cv2, c: d.cat, n: d.n1, x: d.nums[1] }, why: 'kn.w.paren',
        ...mix(R, { c: `WHERE (${d.cat} = '${d.cv}' OR ${d.cat} = '${d.cv2}') AND ${d.n1} > ${d.nums[1]}` }, [{ c: `WHERE ${d.cat} = '${d.cv}' OR ${d.cat} = '${d.cv2}' AND ${d.n1} > ${d.nums[1]}` }, { c: `WHERE ${d.cat} = '${d.cv}' OR '${d.cv2}' AND ${d.n1} > ${d.nums[1]}` }, { c: `WHERE ${d.cat} = ('${d.cv}', '${d.cv2}') AND ${d.n1} > ${d.nums[1]}` }]) }; },
    R => { const d = tableOf(R);   // IN = OR
      return { fmt: 'choice', key: 'kn.q.in', sql: `WHERE ${d.cat} IN ('${d.cv}', '${d.cv2}')`, why: 'kn.w.in',
        ...mix(R, { c: `WHERE ${d.cat} = '${d.cv}' OR ${d.cat} = '${d.cv2}'` }, [{ c: `WHERE ${d.cat} = '${d.cv}' AND ${d.cat} = '${d.cv2}'` }, { c: `WHERE ${d.cat} BETWEEN '${d.cv}' AND '${d.cv2}'` }, { c: `WHERE ${d.cat} = '${d.cv}, ${d.cv2}'` }]) }; },
    R => tf(R, [['kn.s.geInclude', 0], ['kn.s.gtInclude', 1], ['kn.s.likeNoWild', 1], ['kn.s.betweenOrder', 1]])
  ],
  null: [
    R => { const d = tableOf(R);   // IS NULL
      return { fmt: 'choice', key: 'kn.q.isNull', v: { c: d.cat }, why: 'kn.w.isNull', ...mix(R, { c: `WHERE ${d.cat} IS NULL` }, [{ c: `WHERE ${d.cat} = NULL` }, { c: `WHERE ${d.cat} = 'NULL'` }, { c: `WHERE ${d.cat} = ''` }]) }; },
    R => { const s = R.pick([['kn.s.countStar', 0], ['kn.s.countCol', 0], ['kn.s.nullEq', 1], ['kn.s.nullPlus', 0]]);
      return { fmt: 'tf', key: s[0], why: s[0].replace('kn.s.', 'kn.w.s.'), opts: [{ k: 'kn.o.true' }, { k: 'kn.o.false' }], ans: s[1] }; },
    R => { const d = tableOf(R);   // どこがまちがい？ = NULL
      const parts = ['SELECT', d.name, 'FROM', d.t, 'WHERE', d.cat, '= NULL', ';'];
      return { fmt: 'spot', key: 'kn.q.spot', why: 'kn.w.isNull', opts: parts.map(c => ({ c })), ans: 6 }; },
    R => { const d = tableOf(R);   // IS NOT NULL
      return { fmt: 'choice', key: 'kn.q.notNull', v: { c: d.cat }, why: 'kn.w.notNull', ...mix(R, { c: `WHERE ${d.cat} IS NOT NULL` }, [{ c: `WHERE ${d.cat} != NULL` }, { c: `WHERE ${d.cat} <> 'NULL'` }, { c: `WHERE NOT ${d.cat} = NULL` }]) }; },
    R => tf(R, [['kn.s.avgNull', 1], ['kn.s.sumNull', 0], ['kn.s.nullZero', 1]]),
    R => { const n = R.pick([5, 10, 100]);   // NULL in a calculation
      return { fmt: 'choice', key: 'kn.q.nullCalc', v: { n }, sql: `SELECT NULL + ${n};`, why: 'kn.w.nullCalc', ...mix(R, { c: 'NULL' }, [{ c: String(n) }, { c: '0' }, { k: 'kn.o.error' }]) }; }
  ],
  agg: [
    R => ({ fmt: 'choice', key: 'kn.q.filterGroups', why: 'kn.w.having', ...mix(R, { c: 'HAVING' }, [{ c: 'WHERE' }, { c: 'ORDER BY' }, { c: 'LIMIT' }]) }),
    R => { const s = R.pick([['kn.s.whereCount', 1], ['kn.s.havingCount', 0], ['kn.s.groupSelect', 1]]);
      return { fmt: 'tf', key: s[0], why: s[0].replace('kn.s.', 'kn.w.s.'), opts: [{ k: 'kn.o.true' }, { k: 'kn.o.false' }], ans: s[1] }; },
    R => { const d = tableOf(R);   // what SELECT may hold with GROUP BY
      return { fmt: 'choice', key: 'kn.q.groupSelect', v: { g: d.cat, t: d.t }, why: 'kn.w.groupSelect',
        ...mix(R, { c: `SELECT ${d.cat}, COUNT(*)` }, [{ c: `SELECT ${d.name}, COUNT(*)` }, { c: `SELECT ${d.cat}, ${d.name}` }, { c: `SELECT ${d.name}, ${d.n1}` }]), sql: `… FROM ${d.t} GROUP BY ${d.cat};` }; },
    R => { const d = tableOf(R);   // どこがまちがい？ COUNT in WHERE
      const parts = ['SELECT', `${d.cat}, COUNT(*)`, 'FROM', d.t, 'WHERE COUNT(*) > 2', `GROUP BY ${d.cat}`, ';'];
      return { fmt: 'spot', key: 'kn.q.spot', why: 'kn.w.having', opts: parts.map(c => ({ c })), ans: 4 }; },
    R => { const d = tableOf(R);   // groups with 2 or more rows (the class: COUNT in WHERE)
      return { fmt: 'choice', key: 'kn.q.havingRight', v: { g: d.cat, t: d.t }, why: 'kn.w.having',
        ...mix(R, { c: `GROUP BY ${d.cat} HAVING COUNT(*) >= 2` }, [{ c: `WHERE COUNT(*) >= 2 GROUP BY ${d.cat}` }, { c: `GROUP BY ${d.cat} WHERE COUNT(*) >= 2` }, { c: `HAVING COUNT(*) >= 2 GROUP BY ${d.cat}` }]) }; },
    R => { const d = tableOf(R), x = d.nums[Math.floor(d.nums.length / 2)];   // the rows first: WHERE
      return { fmt: 'choice', key: 'kn.q.whereBefore', v: { g: d.cat, n: d.n1, x }, why: 'kn.w.whereBefore',
        ...mix(R, { c: `WHERE ${d.n1} >= ${x} GROUP BY ${d.cat}` }, [{ c: `GROUP BY ${d.cat} WHERE ${d.n1} >= ${x}` }, { c: `WHERE SUM(${d.n1}) >= ${x} GROUP BY ${d.cat}` }, { c: `GROUP BY ${d.cat}, ${d.n1} >= ${x}` }]) }; },
    R => tf(R, [['kn.s.countDistinct', 0], ['kn.s.whereAfterGroup', 1], ['kn.s.orderAgg', 0]])
  ],
  exec: [
    R => ({ fmt: 'choice', key: 'kn.q.runFirst', why: 'kn.w.runOrder', ...mix(R, { c: 'FROM' }, [{ c: 'SELECT' }, { c: 'WHERE' }, { c: 'ORDER BY' }]) }),
    R => ({ fmt: 'choice', key: 'kn.q.afterSelect', why: 'kn.w.runOrder', ...mix(R, { c: 'ORDER BY' }, [{ c: 'WHERE' }, { c: 'GROUP BY' }, { c: 'FROM' }]) }),
    R => { const s = R.pick([['kn.s.orderAlias', 0], ['kn.s.whereBeforeGroup', 0], ['kn.s.selectFirst', 1]]);
      return { fmt: 'tf', key: s[0], why: s[0].replace('kn.s.', 'kn.w.s.'), opts: [{ k: 'kn.o.true' }, { k: 'kn.o.false' }], ans: s[1] }; }
  ],
  words: [
    R => { const w = R.pick([['row', 'kn.o.row'], ['col', 'kn.o.col'], ['pk', 'kn.o.pk'], ['table', 'kn.o.table']]);
      const all = [{ k: 'kn.o.row' }, { k: 'kn.o.col' }, { k: 'kn.o.pk' }, { k: 'kn.o.table' }];
      return { fmt: 'choice', key: 'kn.q.word.' + w[0], why: 'kn.w.word.' + w[0], ...mix(R, all.find(o => o.k === w[1]), all.filter(o => o.k !== w[1])) }; },
    R => { const d = tableOf(R);   // how many columns / rows
      const what = R.pick(['cols', 'rows']), n = what === 'cols' ? d.cols.length : d.rows;
      const near = [...new Set([n - 2, n - 1, n + 1, n + 2].filter(x => x > 0 && x !== n))].slice(0, 3);
      return { fmt: 'choice', key: 'kn.q.count.' + what, v: { t: d.t }, why: 'kn.w.count.' + what, ...mix(R, { c: String(n) }, near.map(x => ({ c: String(x) }))), table: d.t }; },
    R => { const s = R.pick([['kn.s.kwCase', 0], ['kn.s.semicolon', 0], ['kn.s.comment', 0], ['kn.s.commaLast', 1]]);
      return { fmt: 'tf', key: s[0], why: s[0].replace('kn.s.', 'kn.w.s.'), opts: [{ k: 'kn.o.true' }, { k: 'kn.o.false' }], ans: s[1] }; }
  ],
  syntax: [
    R => { const d = tableOf(R);   // どこがまちがい？ a comma before FROM (the class's second most common mistake)
      const parts = ['SELECT', `${d.name},`, `${d.n1},`, 'FROM', d.t, ';'];
      return { fmt: 'spot', key: 'kn.q.spot', why: 'kn.w.commaFrom', opts: parts.map(c => ({ c })), ans: 2 }; },
    R => { const d = tableOf(R);   // the right list of columns
      return { fmt: 'choice', key: 'kn.q.twoCols', v: { a: d.name, b: d.n1, t: d.t }, why: 'kn.w.commaFrom',
        ...mix(R, { c: `SELECT ${d.name}, ${d.n1} FROM ${d.t};` }, [{ c: `SELECT ${d.name}, ${d.n1}, FROM ${d.t};` }, { c: `SELECT ${d.name} ${d.n1} FROM ${d.t};` }, { c: `SELECT ${d.name} AND ${d.n1} FROM ${d.t};` }]) }; },
    R => { const d = tableOf(R);   // no comma: the second word becomes a name for the first column
      return { fmt: 'choice', key: 'kn.q.noComma', sql: `SELECT ${d.name} ${d.n1} FROM ${d.t};`, v: { a: d.name, b: d.n1 }, why: 'kn.w.noComma',
        ...mix(R, { k: 'kn.o.oneColAs', v: { a: d.name, b: d.n1 } }, [{ k: 'kn.o.twoCols', v: { a: d.name, b: d.n1 } }, { k: 'kn.o.error' }, { k: 'kn.o.oneColB', v: { b: d.n1 } }]) }; },
    R => { const d = tableOf(R);   // どこがまちがい？ a comma before WHERE / ORDER BY
      const kw = R.pick([[`WHERE ${d.n1} > ${d.nums[1]}`, 'w'], [`ORDER BY ${d.n1}`, 'o']]);
      const parts = ['SELECT', d.name, 'FROM', `${d.t},`, kw[0], ';'];
      return { fmt: 'spot', key: 'kn.q.spot', why: 'kn.w.commaTable', opts: parts.map(c => ({ c })), ans: 3 }; },
    R => tf(R, [['kn.s.commaCols', 0], ['kn.s.asOptional', 0], ['kn.s.commaClauses', 1]])
  ],
  sort: [
    R => { const d = tableOf(R);   // DESC is for the column just before it (the class: DESC in the wrong place)
      return { fmt: 'choice', key: 'kn.q.descWhich', sql: `ORDER BY ${d.cat}, ${d.n1} DESC`, v: { a: d.cat }, why: 'kn.w.descWhich',
        ...mix(R, { k: 'kn.o.asc' }, [{ k: 'kn.o.desc' }, { k: 'kn.o.noOrder' }, { k: 'kn.o.error' }]) }; },
    R => { const d = tableOf(R);   // the higher first, then by name
      return { fmt: 'choice', key: 'kn.q.sortTwo', v: { n: d.n1, a: d.name }, why: 'kn.w.descWhich',
        ...mix(R, { c: `ORDER BY ${d.n1} DESC, ${d.name}` }, [{ c: `ORDER BY ${d.n1}, ${d.name} DESC` }, { c: `ORDER BY DESC ${d.n1}, ${d.name}` }, { c: `ORDER BY ${d.n1} DESC ${d.name}` }]) }; },
    R => { const d = tableOf(R);   // the top 3
      return { fmt: 'choice', key: 'kn.q.top3', v: { n: d.n1 }, why: 'kn.w.top3',
        ...mix(R, { c: `ORDER BY ${d.n1} DESC LIMIT 3` }, [{ c: `LIMIT 3 ORDER BY ${d.n1} DESC` }, { c: `ORDER BY ${d.n1} LIMIT 3` }, { c: `ORDER BY ${d.n1} DESC TOP 3` }]) }; },
    R => tf(R, [['kn.s.ascDefault', 0], ['kn.s.noOrderSame', 1], ['kn.s.distinctAll', 0], ['kn.s.distinctFirst', 1]]),
    R => { const d = tableOf(R);   // どこがまちがい？ DESC before the column
      const parts = ['SELECT', d.name, 'FROM', d.t, 'ORDER BY', 'DESC', d.n1, ';'];
      return { fmt: 'spot', key: 'kn.q.spot', why: 'kn.w.descPlace', opts: parts.map(c => ({ c })), ans: 5 }; }
  ],
  dml: [
    R => { const d = tableOf(R);   // the right INSERT
      return { fmt: 'choice', key: 'kn.q.insertRight', v: { t: d.t }, why: 'kn.w.insertRight',
        ...mix(R, { c: `INSERT INTO ${d.t} (${d.name}, ${d.n1}) VALUES ('${d.nm}', ${d.nv});` }, [{ c: `INSERT ${d.t} (${d.name}, ${d.n1}) VALUES ('${d.nm}', ${d.nv});` }, { c: `INSERT INTO ${d.t} (${d.name}, ${d.n1}) ('${d.nm}', ${d.nv});` }, { c: `INSERT INTO ${d.t} VALUES (${d.name} = '${d.nm}', ${d.n1} = ${d.nv});` }]) }; },
    R => { const d = tableOf(R);   // the right UPDATE
      return { fmt: 'choice', key: 'kn.q.updateRight', v: { t: d.t, n: d.n1, a: d.name, x: d.nm }, why: 'kn.w.updateRight',
        ...mix(R, { c: `UPDATE ${d.t} SET ${d.n1} = ${d.nv} WHERE ${d.name} = '${d.nm}';` }, [{ c: `UPDATE ${d.t} ${d.n1} = ${d.nv} WHERE ${d.name} = '${d.nm}';` }, { c: `UPDATE SET ${d.t} ${d.n1} = ${d.nv} WHERE ${d.name} = '${d.nm}';` }, { c: `UPDATE ${d.t} SET ${d.n1} = ${d.nv}, WHERE ${d.name} = '${d.nm}';` }]) }; },
    R => tf(R, [['kn.s.updateNoWhere', 0], ['kn.s.deleteTable', 1], ['kn.s.insertCount', 0], ['kn.s.deleteCols', 1]]),
    R => { const d = tableOf(R);   // どこがまちがい？ fewer values than columns
      const parts = ['INSERT INTO', d.t, `(${d.name}, ${d.n1})`, 'VALUES', `('${d.nm}')`, ';'];
      return { fmt: 'spot', key: 'kn.q.spot', why: 'kn.w.insertCount', opts: parts.map(c => ({ c })), ans: 4 }; },
    R => { const d = tableOf(R);   // what DELETE without WHERE does
      return { fmt: 'choice', key: 'kn.q.deleteAll', sql: `DELETE FROM ${d.t};`, why: 'kn.w.deleteAll', ...mix(R, { k: 'kn.o.allRows' }, [{ k: 'kn.o.theTable' }, { k: 'kn.o.firstRow' }, { k: 'kn.o.error' }]) }; }
  ]
};
export const KN_MAKERS = MAKERS;

/** one round of questions on some topics (a lesson's topics, or one topic): different makers first, then any */
export function knSet(topics, seed, n = KN_PER_SET) {
  const R = rng(seed), pool = R.shuffle(topics.flatMap(t => (MAKERS[t] || []).map((m, i) => [t, i])));
  const out = [], seen = new Set();
  for (let k = 0; out.length < n && k < n * 6; k++) {
    const [t, i] = pool[k % pool.length]; if (!t) break;
    const q = MAKERS[t][i](R), sig = `${q.key}|${JSON.stringify(q.v || {})}|${q.sql || ''}|${q.opts.map(o => o.c || o.k).join(',')}`;
    if (seen.has(sig)) continue; seen.add(sig);
    out.push(Object.assign({ id: `kn:${seed}:${out.length}`, topic: t, v: {}, sql: '' }, q));
  }
  return out;
}
/** the record of a topic (progress.kn[topic] = { n: rounds, best: right answers of the best round, ok: right answers in all }) */
export function knRecord(p, topic, right, total) {
  p.kn = p.kn && typeof p.kn === 'object' ? p.kn : {};
  const r = p.kn[topic] = p.kn[topic] || { n: 0, best: 0, ok: 0 };
  r.n++; r.ok += right; r.best = Math.max(r.best, Math.round(right / Math.max(1, total) * 100));
  return r;
}

/* ---------- 普通の問題と同じに (ADR 0030): a knowledge question shaped like a problem of the app ----------
 * { id, kn: the question, lesson, stage: 'know', tables: [], p: {}, theme: 'demo', sql: '', dedupe } — the check test, the quick test,
 * reviews and the battle take it like their other problems; the screens draw it from prob.kn. */
const escV = v => Object.fromEntries(Object.entries(v || {}).map(([a, b]) => [a, esc(b)]));
const ticks = s => String(s).replace(/`([^`]+)`/g, '<code>$1</code>');
/** the question's words (HTML) */
export const knQHTML = (q, lang) => ticks(th(q.key, lang, escV(q.v)));
/** the reason (HTML) */
export const knWhyHTML = (q, lang) => ticks(th(q.why, lang, escV(q.wv)));
/** an option's words (HTML, SQL as code) */
export const knOptHTML = (o, lang) => (o.c !== undefined ? `<code>${esc(o.c)}</code>` : ticks(th(o.k, lang, escV(o.v))));
/** an option as plain text (for the class log and the teacher's lists) */
export const knOptText = (o, lang) => (o.c !== undefined ? o.c : th(o.k, lang, o.v || {}).replace(/<rt>[^<]*<\/rt>/g, '').replace(/<[^>]+>/g, '').replace(/`/g, '').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'));
const sigOf = q => `${q.key}|${JSON.stringify(q.v || {})}|${q.sql || ''}|${q.opts.map(o => o.c || o.k).join(',')}`;
/** a lesson's knowledge questions as problems (none if the lesson has no topic) */
export function knProblems(lessonKey, seed, n, seen) {   // seen: the questions already in the test (lessons share topics): not again
  const topics = topicsOfLesson(lessonKey); if (!topics.length) return [];
  const out = [];
  for (const q of knSet(topics, seed, n + (seen ? 12 : 0))) {
    if (out.length >= n) break;
    const sig = knSig(q); if (seen && seen.has(sig)) continue; if (seen) seen.add(sig);
    out.push({ id: `kn:${seed}:${lessonKey}:${out.length}`, kn: q, lesson: lessonKey, stage: 'know', tables: [], p: {}, theme: 'demo', sql: '', dedupe: sig, kind: 'practice' });
  }
  return out;
}
/** the same question (the words of the question, without the table's names and values: "SELECT runs first" twice is the same) */
export const knSig = q => (q.fmt === 'tf' || q.fmt === 'choice' && !q.sql ? `${q.key}|${q.opts.map(o => o.c || o.k).join(',')}` : sigOf(q));
/** is a picked option right? (the answer as the class log keeps it: the option's index) */
export const knRight = (prob, pick) => !!(prob && prob.kn) && +pick === prob.kn.ans;

/* ---------- まちがえた知識問題は復習へ (ADR 0032): progress.knMiss = [{ q, at, due }] (the newest 20; due = the next day) ---------- */
export const KN_MISS_MAX = 20;
const DAY_MS = 86400000;
const dayStart = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
/** a knowledge question answered wrong: back in the review from tomorrow (once, the newest kept) */
export function knMissAdd(p, q, now = Date.now()) {
  if (!p || !q || !q.key || !Array.isArray(q.opts)) return;
  const sig = knSig(q), list = (Array.isArray(p.knMiss) ? p.knMiss : []).filter(x => x && x.q && knSig(x.q) !== sig);
  list.push({ q, at: now, due: dayStart(now) + DAY_MS });
  p.knMiss = list.slice(-KN_MISS_MAX);
}
/** answered in the review: right = gone; wrong = again tomorrow */
export function knMissDone(p, q, ok, now = Date.now()) {
  const sig = knSig(q), list = (Array.isArray(p.knMiss) ? p.knMiss : []).filter(x => x && x.q && knSig(x.q) !== sig);
  if (!ok) list.push({ q, at: now, due: dayStart(now) + DAY_MS });
  p.knMiss = list.slice(-KN_MISS_MAX);
}
/** the ones waiting now (the oldest first) */
export const knMissDue = (p, now = Date.now()) => (Array.isArray(p && p.knMiss) ? p.knMiss : []).filter(x => x && x.q && x.due <= now).sort((a, b) => a.at - b.at);
/** two devices: each question once, the newer record */
export function mergeKnMiss(a, b) {
  const m = new Map();
  [...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])].forEach(x => { if (!x || !x.q || !x.q.key) return; const k = knSig(x.q), y = m.get(k); if (!y || (x.at || 0) > (y.at || 0)) m.set(k, x); });
  return [...m.values()].sort((x, y) => (x.at || 0) - (y.at || 0)).slice(-KN_MISS_MAX);
}
/** a waiting question as a review problem (its first lesson: where the topic is taught) */
export function knReviewProblem(x) {
  const t = KN_TOPICS.find(k => k[0] === x.q.topic), lesson = t ? t[1][0] : 'select';
  return { id: `kr:${knSig(x.q).replace(/[^\w.|-]/g, '').slice(0, 60)}:${x.at}`, kn: x.q, lesson, stage: 'know', tables: [], p: {}, theme: 'demo', sql: '', kind: 'review', knMiss: true };
}
