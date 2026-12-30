/* =========================================================
 * lessons.js — the lesson patterns (logic only)
 * ---------------------------------------------------------
 * 1レッスン = 1つの書き方（パターン）。文章は i18n/<言語>.js の
 *   L.<key>.title / L.<key>.point / L.<key>.desc にあります。
 *   desc の {x} は gen() が返す値に置き換わります。
 *
 *   demo   : 例題（授業でみんなで解く固定の1問）
 *   gen()  : 演習の作り方（別テーマのデータに同じパターンを当てはめる）
 *   sql()  : 答えのSQL
 *   blanks : 穴うめ問題で空欄にするパラメータ
 *   steps(): ステップ解説（SQLが1句ずつ組み上がる）
 * ========================================================= */

import { ANALYSIS_PEOPLE } from './analysis-data.js';
const ALL_PEOPLE = Object.fromEntries(ANALYSIS_PEOPLE.map(t => [t.table, t]));

export const BLANK = '___';
const isSentinel = v => typeof v === 'string' && /^__B\d+__$/.test(v);
const lit = v => (isSentinel(v) ? `'${v}'` : v === BLANK ? `'${BLANK}'` : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
const dir = o => (isSentinel(o) || o === BLANK ? o : (o === 'desc' || o === 'za') ? 'DESC' : 'ASC');
const fn = (f, c) => (f === 'COUNT' ? 'COUNT(*)' : `${f}(${c})`);

/* ---- small helpers used by the generators ---- */
function colIndex(tbl, col) { return tbl.columns.findIndex(c => c[0] === col); }
function colVals(tbl, col) { const i = colIndex(tbl, col); return tbl.rows.map(r => r[i]); }
/** the different values of a numeric column, small to large */
const sortedVals = (tbl, col) => [...new Set(colVals(tbl, col).filter(x => x !== null && x !== undefined))].sort((a, b) => a - b);
function groupsOf(tbl, col) {
  const m = new Map();
  colVals(tbl, col).forEach(v => m.set(v, (m.get(v) || 0) + 1));
  return [...m.entries()].map(([value, size]) => ({ value, size }));
}
/** Round to a "nice" number so that problems read naturally (1650 → 1500, 320000 → 300000). */
function niceStep(x) {
  const a = Math.abs(x);
  if (a < 10) return 1;
  const mag = Math.pow(10, Math.floor(Math.log10(a)));
  return mag >= 100 ? mag / 2 : mag / 2 >= 1 ? mag / 2 : 1;
}
const niceFloor = x => Math.floor(x / niceStep(x)) * niceStep(x);
const niceCeil = x => Math.ceil(x / niceStep(x)) * niceStep(x);
const AGG4 = ['SUM', 'AVG', 'MAX', 'MIN'];

/* ---- join helpers ---- */
export function joinParams(pair) {
  const L = pair.left, R = pair.right;
  return { L: L.table, R: R.table, id: L.roles.id, key: R.roles.key, name: L.roles.name, grp: L.roles.grp, text: R.roles.text, num: R.roles.num };
}
const onOf = p => `${p.L}.${p.id} = ${p.R}.${p.key}`;
export const joinView = p => Object.assign({}, p, { on: onOf(p) });

/** The example pair used by every JOIN demo (the original table_a / table_b). */
export const DEMO_JOIN_PAIR = {
  key: 'demo',
  left: { table: 'table_a', roles: { id: 'id', name: 'column_a1', grp: 'class' } },
  right: { table: 'table_b', roles: { key: 'id', text: 'column_b1', num: 'column_b2' } }
};

/**
 * The order of the textbook “スッキリわかるSQL入門 第4版” (chapters 1–8), for the lesson list's “textbook order” view.
 * Each lesson appears once; 'more' = beyond the book (data analysis).
 */
export const BOOK_CHAPTERS = [
  { key: 'b1', lessons: ['intro', 'select', 'types'] },
  { key: 'b2', lessons: ['insert', 'update', 'delete'] },
  { key: 'b3', lessons: ['where', 'andor', 'between', 'like', 'null'] },
  { key: 'b4', lessons: ['distinct', 'orderby', 'limit', 'setops'] },
  { key: 'b5', lessons: ['alias', 'case', 'calc', 'coalesce', 'strfn', 'dates'] },
  { key: 'b6', lessons: ['aggfn', 'groupby', 'having', 'wherehaving'] },
  { key: 'b7', lessons: ['sub1', 'subin', 'subfrom', 'with', 'window'] },
  { key: 'b8', lessons: ['inner', 'innercols', 'innerwhere', 'left', 'antijoin', 'leftorder', 'join3'] },
  { key: 'more', more: true }   // the rest (data analysis)
];

export const CHAPTERS = [
  { key: 'basics', icon: 'S' },
  { key: 'filter', icon: 'W' },
  { key: 'sort', icon: '↕' },
  { key: 'change', icon: '✎' },
  { key: 'agg', icon: 'Σ' },
  { key: 'func', icon: 'ƒ' },
  { key: 'sub', icon: '( )' },
  { key: 'join', icon: '⋈' },
  { key: 'analysis', icon: 'x̄' }
];

/* stages without the clause-ordering exercise (for SQL with only one clause) */
const NO_ORDER = ['demo', 'fill', 'write', 'write', 'write', 'write'];
const OPS = ['>=', '>', '<=', '<', '=', '<>'];
export const OP_KEY = { '=': 'eq', '<>': 'ne', '>': 'gt', '>=': 'ge', '<': 'lt', '<=': 'le' };
const cmpOk = (v, op, x) => (op === '=' ? v === x : op === '<>' ? v !== x : op === '>' ? v > x : op === '>=' ? v >= x : op === '<' ? v < x : v <= x);
/** a comparison on a numeric column that keeps some rows but not all */
function pickCmp(ds, R, cols, ops) {
  const c = R.pick(cols);
  const vals = colVals(ds, c), n = vals.length;
  const op = R.pick(ops || OPS);
  const x = op === '=' || op === '<>' ? R.pick(vals) : R.pick(vals.slice().sort((a, b) => a - b).slice(1, -1));
  const k = vals.filter(v => cmpOk(v, op, x)).length;
  if (k < 1 || k > n - 2) return null;
  return { c, op, x };
}
/** "price >= 4800" as a phrase in the reader's language */
/** analysis lessons: the example asks for one variant (want.w), practice picks one */
const pickW = (want, R, opts) => (want && want.w) || R.pick(opts);
const cmpPhrase = (c, op, v) => ['cmp.' + OP_KEY[op], { c, v }];
/** a value as a column name: 'late check-in' → late_check_in */
const alias = v => String(v).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').replace(/^(\d)/, 'v$1');

export const LESSONS = [
  /* =================== BASICS (Lesson 0–3) =================== */
  {
    key: 'intro', no: 0, ch: 'basics', kind: 'quiz',
    stages: ['demo', 'quiz', 'quiz', 'quiz', 'quiz', 'quiz'],
    syntax: '',
    keywords: [],
    demo: { ds: 'products', p: { t: 'products', q: 'cols', ans: 6 } },
    /* questions answered by reading the table: a value, a name, a column, the number of rows */
    gen(ds, R) {
      const r = ds.roles, i = R.int(0, ds.rows.length - 1), row = ds.rows[i];
      const at = col => row[colIndex(ds, col)];
      const q = R.pick(['value', 'value', 'which', 'col', 'rows']);
      if (q === 'value') { const c = R.pick([r.n1, r.n2]); return { t: ds.table, q, name: r.name, v: at(r.name), c, ans: at(c) }; }
      if (q === 'which') { const c = R.pick([r.n1, r.n2]); return { t: ds.table, q, name: r.name, c, x: at(c), ans: at(r.name) }; }
      if (q === 'col') { const c = R.pick([r.name, r.cat]); return { t: ds.table, q, v: at(c), ans: c }; }
      return { t: ds.table, q, ans: ds.rows.length };
    },
    descKey: p => `L.intro.q_${p.q}`,
    sql: p => p.q === 'value' ? `SELECT ${p.c} FROM ${p.t} WHERE ${p.name} = ${lit(p.v)};`
      : p.q === 'which' ? `SELECT ${p.name} FROM ${p.t} WHERE ${p.c} = ${p.x};`
      : p.q === 'rows' ? `SELECT COUNT(*) FROM ${p.t};`
      : `SELECT ${lit(p.ans)};`,
    blanks: []
  },
  {
    key: 'select', no: 1, ch: 'basics', kind: 'single',
    syntax: 'SELECT {col}, {col} FROM {table};',
    keywords: ['SELECT', 'FROM', '*', ','],
    demo: { ds: 'products', p: { t: 'products', c1: 'name', c2: 'price' } },
    gen(ds, R) { const r = ds.roles; return { t: ds.table, c1: r.name, c2: R.pick([r.n1, r.n2, r.cat, r.yr]) }; },
    sql: p => `SELECT ${p.c1}, ${p.c2} FROM ${p.t};`,
    blanks: ['c1', 'c2'],
    steps: p => [['step.from', `SELECT * FROM ${p.t};`], ['step.select', `SELECT ${p.c1}, ${p.c2} FROM ${p.t};`]]
  },
  {
    key: 'types', no: 2, ch: 'basics', kind: 'single', stages: NO_ORDER,
    syntax: "SELECT '{text}', {number};",
    keywords: ['SELECT', "''", ','],
    demo: { ds: 'products', p: { t: 'products', v: 'Tokyo', q: "'Tokyo'", n: 2024 } },
    /* a text value from the table and a number: text needs ' ', numbers do not */
    gen(ds, R) {
      const row = R.pick(ds.rows), r = ds.roles;
      const v = row[colIndex(ds, R.pick([r.cat, r.name]))], n = row[colIndex(ds, R.pick([r.n1, r.yr]))];
      return { t: ds.table, v, q: lit(v), n };
    },
    view: p => ({ q: p.v }),
    sql: p => `SELECT ${p.q}, ${p.n};`,
    blanks: ['q']
  },
  {
    key: 'alias', no: 3, ch: 'basics', kind: 'single', names: true,
    syntax: 'SELECT {col}, {expr} AS {alias} FROM {table};',
    keywords: ['SELECT', 'AS', '*', '+', '-', 'FROM', ','],
    demo: { ds: 'products', p: { t: 'products', name: 'name', expr: 'price * stock', a: 'stock_value' } },
    gen(ds, R) {
      const r = ds.roles, c = R.pick([r.n1, r.n2]);
      const [expr, a] = R.pick([[`${c} * 2`, `double_${c}`], [`${c} * 10`, `${c}_x10`], [`${c} + 100`, `${c}_plus_100`], [`${r.n1} * ${r.n2}`, `${r.n1}_x_${r.n2}`]]);
      return { t: ds.table, name: r.name, expr, a };
    },
    sql: p => `SELECT ${p.name}, ${p.expr} AS ${p.a} FROM ${p.t};`,
    blanks: ['a'],
    steps: p => [['step.from', `SELECT * FROM ${p.t};`], ['step.calc', `SELECT ${p.name}, ${p.expr} FROM ${p.t};`], ['step.alias', `SELECT ${p.name}, ${p.expr} AS ${p.a} FROM ${p.t};`]]
  },

  /* =================== FILTER ROWS (Lesson 4–8) =================== */
  {
    key: 'where', no: 4, ch: 'filter', kind: 'single',
    syntax: 'SELECT {col}, {col} FROM {table} WHERE {col} >= {value};',
    keywords: ['SELECT', 'FROM', 'WHERE', '=', '<>', '>', '>=', '<', '<=', "''"],
    demo: { ds: 'products', p: { t: 'products', name: 'name', c: 'price', op: '>=', v: 4800, vs: '4800' } },
    gen(ds, R) {
      const r = ds.roles;
      if (R.next() < 0.3) {   // text: = or <> on the category
        const g = groupsOf(ds, r.cat).filter(x => x.size < ds.rows.length - 1);
        const v = R.pick(g).value, op = R.pick(['=', '<>']);
        return { t: ds.table, name: r.name, c: r.cat, op, v, vs: lit(v) };
      }
      const m = pickCmp(ds, R, [r.n1, r.n2, r.yr]);
      return m && { t: ds.table, name: r.name, c: m.c, op: m.op, v: m.x, vs: String(m.x) };
    },
    phrases: p => ({ cond: cmpPhrase(p.c, p.op, p.v) }),
    sql: p => `SELECT ${p.name}, ${p.c} FROM ${p.t} WHERE ${p.c} ${p.op} ${p.vs};`,
    blanks: ['op', 'vs'],
    steps: p => [['step.from', `SELECT * FROM ${p.t};`], ['step.where', `SELECT * FROM ${p.t} WHERE ${p.c} ${p.op} ${p.vs};`], ['step.select', `SELECT ${p.name}, ${p.c} FROM ${p.t} WHERE ${p.c} ${p.op} ${p.vs};`]]
  },
  {
    key: 'andor', no: 5, ch: 'filter', kind: 'single',
    syntax: "SELECT {col} FROM {table} WHERE {cond} AND {cond};   -- OR / NOT",
    keywords: ['SELECT', 'FROM', 'WHERE', 'AND', 'OR', 'NOT', '=', "''"],
    demo: { ds: 'products', p: { t: 'products', w: 'and', name: 'name', cat: 'category', a: 'Electronics', c: 'price', op: '<', x: 5000, lg: 'AND' } },
    gen(ds, R) {
      const r = ds.roles, n = ds.rows.length;
      const g = groupsOf(ds, r.cat);
      const w = R.pick(['and', 'and', 'or', 'not']);
      if (w === 'and') {
        const grp = R.pick(g.filter(x => x.size >= 2));
        const m = pickCmp(ds, R, [r.n1, r.n2, r.yr], ['>=', '<', '>', '<=']);
        if (!m) return null;
        const k = ds.rows.filter(row => row[colIndex(ds, r.cat)] === grp.value && cmpOk(row[colIndex(ds, m.c)], m.op, m.x)).length;
        if (k < 1 || k >= grp.size) return null;
        return { t: ds.table, w, name: r.name, cat: r.cat, a: grp.value, c: m.c, op: m.op, x: m.x, lg: 'AND' };
      }
      if (w === 'or') {
        if (g.length < 3) return null;
        const [a, b] = R.shuffle(g).slice(0, 2);
        if (a.size + b.size > n - 1) return null;
        return { t: ds.table, w, name: r.name, cat: r.cat, a: a.value, b: b.value, lg: 'OR' };
      }
      return { t: ds.table, w, name: r.name, cat: r.cat, a: R.pick(g).value, lg: 'NOT' };
    },
    descKey: p => `L.andor.desc_${p.w}`,
    phrases: p => (p.w === 'and' ? { cond: cmpPhrase(p.c, p.op, p.x) } : {}),
    sql: p => p.w === 'and' ? `SELECT ${p.name}, ${p.cat}, ${p.c} FROM ${p.t} WHERE ${p.cat} = ${lit(p.a)} ${p.lg} ${p.c} ${p.op} ${p.x};`
      : p.w === 'or' ? `SELECT ${p.name}, ${p.cat} FROM ${p.t} WHERE ${p.cat} = ${lit(p.a)} ${p.lg} ${p.cat} = ${lit(p.b)};`
      : `SELECT ${p.name}, ${p.cat} FROM ${p.t} WHERE ${p.lg} ${p.cat} = ${lit(p.a)};`,
    blanks: ['lg'],
    steps: p => {
      const where = p.w === 'and' ? `${p.cat} = ${lit(p.a)} ${p.lg} ${p.c} ${p.op} ${p.x}` : p.w === 'or' ? `${p.cat} = ${lit(p.a)} ${p.lg} ${p.cat} = ${lit(p.b)}` : `${p.lg} ${p.cat} = ${lit(p.a)}`;
      return [['step.from', `SELECT * FROM ${p.t};`], ['step.where', `SELECT * FROM ${p.t} WHERE ${where};`], ['step.select', LESSON_SQL.andor(p)]];
    }
  },
  {
    key: 'between', no: 6, ch: 'filter', kind: 'single',
    syntax: 'SELECT * FROM {table} WHERE {col} BETWEEN {min} AND {max};   -- IN (…)',
    keywords: ['SELECT', '*', 'FROM', 'WHERE', 'BETWEEN', 'AND', 'IN', '()', "''"],
    demo: { ds: 'products', p: { t: 'products', c: 'price', lo: 2200, hi: 3500 } },   // both ends are prices in the table: BETWEEN includes them
    gen(ds, R) {
      if (IN_THEMES.has(ds.table)) {   // a list of candidates: IN (…)
        const g = groupsOf(ds, ds.roles.cat);
        if (g.length < 3) return null;
        const [a, b] = R.shuffle(g).slice(0, 2);
        return { t: ds.table, c: ds.roles.cat, a: a.value, b: b.value, list: `${lit(a.value)}, ${lit(b.value)}` };
      }
      const c = R.pick([ds.roles.n1, ds.roles.n2]);
      const v = colVals(ds, c).slice().sort((a, b) => a - b), n = v.length;
      const i = R.int(1, Math.max(1, n - 5)), j = Math.min(n - 2, i + R.int(2, 4));
      const lo = niceFloor(v[i]), hi = niceCeil(v[j]);
      if (!(lo < hi)) return null;
      const cnt = v.filter(x => x >= lo && x <= hi).length;
      if (cnt < 2 || cnt > n - 2) return null;
      return { t: ds.table, c, lo, hi };
    },
    descKey: p => (p.list ? 'L.between.desc_in' : 'L.between.desc'),
    sql: p => (p.list ? `SELECT * FROM ${p.t} WHERE ${p.c} IN (${p.list});` : `SELECT * FROM ${p.t} WHERE ${p.c} BETWEEN ${p.lo} AND ${p.hi};`),
    blanks: p => (p.list ? ['list'] : ['lo', 'hi']),
    steps: p => [['step.from', `SELECT * FROM ${p.t};`], ['step.where', LESSON_SQL.between(p)]]
  },
  {
    key: 'like', no: 7, ch: 'filter', kind: 'single',
    syntax: "SELECT {col}, {col} FROM {table} WHERE {col} LIKE '%{text}%';",
    keywords: ['SELECT', 'FROM', 'WHERE', 'LIKE', "'%%'"],
    demo: { ds: 'products', p: { t: 'products', c1: 'name', c2: 'price', like: 'Pro' } },
    gen(ds, R) {
      const names = colVals(ds, ds.roles.name), n = names.length;
      const ok = term => { const c = names.filter(s => s.toLowerCase().includes(term.toLowerCase())).length; return c >= 1 && c <= n - 2; };
      let terms = (ds.likeTerms || []).filter(ok);
      if (!terms.length) {
        const s = R.pick(names); const k = R.int(0, s.length - 3); const cand = s.substr(k, 3).trim();
        if (cand.length < 2 || !ok(cand)) return null; terms = [cand];
      }
      return { t: ds.table, c1: ds.roles.name, c2: ds.roles.cat, like: R.pick(terms) };
    },
    sql: p => `SELECT ${p.c1}, ${p.c2} FROM ${p.t} WHERE ${p.c1} LIKE '%${p.like}%';`,
    blanks: ['like'],
    steps: p => [['step.from', `SELECT * FROM ${p.t};`], ['step.where', `SELECT * FROM ${p.t} WHERE ${p.c1} LIKE '%${p.like}%';`], ['step.select', `SELECT ${p.c1}, ${p.c2} FROM ${p.t} WHERE ${p.c1} LIKE '%${p.like}%';`]]
  },
  {
    key: 'null', no: 8, ch: 'filter', kind: 'single', themes: 'null',
    syntax: 'SELECT {col} FROM {table} WHERE {col} IS NULL;   -- IS NOT NULL',
    keywords: ['SELECT', 'FROM', 'WHERE', 'IS NULL', 'IS NOT NULL'],
    demo: { ds: 'contacts', p: { t: 'contacts', name: 'name', cat: 'email', opt: 'email', isn: 'IS NULL' } },
    /* v: 'cols' (two columns) or 'star' (every column, SELECT *: ADR 0041). COUNT comes later (Lesson 15) */
    gen(ds, R) { const r = ds.roles; return { t: ds.table, name: r.name, cat: r.cat, opt: r.opt, isn: R.pick(['IS NULL', 'IS NOT NULL']), v: R.next() < 0.35 ? 'star' : 'cols' }; },
    descKey: p => `L.null.desc${p.v === 'star' ? '_star' : ''}${p.isn === 'IS NULL' ? '' : '_not'}`,
    sql: p => `SELECT ${p.v === 'star' ? '*' : `${p.name}, ${p.cat}`} FROM ${p.t} WHERE ${p.opt} ${p.isn};`,
    blanks: ['isn'],
    steps: p => [['step.from', `SELECT * FROM ${p.t};`], ['step.where', `SELECT * FROM ${p.t} WHERE ${p.opt} ${p.isn};`], ...(p.v === 'star' ? [] : [['step.select', `SELECT ${p.name}, ${p.cat} FROM ${p.t} WHERE ${p.opt} ${p.isn};`]])]
  },

  /* =================== SORT, DISTINCT, LIMIT (Lesson 9–11) =================== */
  {
    key: 'orderby', no: 9, ch: 'sort', kind: 'single',
    syntax: 'SELECT {col}, {col} FROM {table} ORDER BY {col} DESC;   -- ASC',
    keywords: ['SELECT', 'FROM', 'ORDER BY', 'ASC', 'DESC', ','],
    demo: { ds: 'products', p: { t: 'products', name: 'name', two: 'category', c: 'price', ord: 'desc' } },
    gen(ds, R) {
      const r = ds.roles, c = R.pick([r.n1, r.n2]);
      return { t: ds.table, name: r.name, two: R.next() < 0.3 ? r.cat : null, c, ord: R.pick(['asc', 'desc']) };
    },
    descKey: p => (p.two ? 'L.orderby.desc_two' : 'L.orderby.desc'),
    sql: p => (p.two ? `SELECT ${p.name}, ${p.two}, ${p.c} FROM ${p.t} ORDER BY ${p.two} ASC, ${p.c} ${dir(p.ord)};` : `SELECT ${p.name}, ${p.c} FROM ${p.t} ORDER BY ${p.c} ${dir(p.ord)};`),
    tie: p => `SELECT ${p.c} FROM ${p.t};`,
    blanks: ['ord'],
    steps: p => [['step.from', `SELECT * FROM ${p.t};`], ['step.order', `SELECT * FROM ${p.t} ORDER BY ${p.two ? p.two + ' ASC, ' : ''}${p.c} ${dir(p.ord)};`], ['step.select', LESSON_SQL.orderby(p)]]
  },
  {
    key: 'distinct', no: 10, ch: 'sort', kind: 'single',
    syntax: 'SELECT DISTINCT {col} FROM {table} ORDER BY {col} ASC;',
    keywords: ['SELECT', 'DISTINCT', 'FROM', 'ORDER BY', 'ASC', 'DESC'],
    demo: { ds: 'products', p: { t: 'products', c: 'category', ord: 'az' } },
    gen(ds, R) { return { t: ds.table, c: ds.roles.cat, ord: R.pick(['az', 'za']) }; },
    sql: p => `SELECT DISTINCT ${p.c} FROM ${p.t} ORDER BY ${p.c} ${dir(p.ord)};`,
    blanks: ['ord'],
    steps: p => [['step.from', `SELECT * FROM ${p.t};`], ['step.select', `SELECT ${p.c} FROM ${p.t};`], ['step.distinct', `SELECT DISTINCT ${p.c} FROM ${p.t};`], ['step.order', `SELECT DISTINCT ${p.c} FROM ${p.t} ORDER BY ${p.c} ${dir(p.ord)};`]]
  },
  {
    key: 'limit', no: 11, ch: 'sort', kind: 'single',
    syntax: 'SELECT {col}, {col} FROM {table} ORDER BY {col} DESC LIMIT {n};   -- OFFSET {skip}',
    keywords: ['SELECT', 'FROM', 'ORDER BY', 'ASC', 'DESC', 'LIMIT', 'OFFSET'],
    demo: { ds: 'products', p: { t: 'products', name: 'name', c: 'price', ord: 'desc', k: 3, skip: 2, a: 3 } },   // shows OFFSET too
    gen(ds, R) {
      const r = ds.roles, skip = R.next() < 0.35 ? R.int(2, 4) : 0;
      return { t: ds.table, name: r.name, c: R.pick([r.n1, r.n2]), ord: R.pick(['desc', 'asc']), k: R.int(2, 4), skip, a: skip + 1 };
    },
    descKey: p => (p.skip ? 'L.limit.desc_offset' : 'L.limit.desc'),
    sql: p => `SELECT ${p.name}, ${p.c} FROM ${p.t} ORDER BY ${p.c} ${dir(p.ord)} LIMIT ${p.k}${p.skip ? ` OFFSET ${p.skip}` : ''};`,
    tie: p => `SELECT ${p.c} FROM ${p.t};`,
    blanks: p => (p.skip ? ['k', 'skip'] : ['k']),
    steps: p => [['step.from', `SELECT * FROM ${p.t};`], ['step.order', `SELECT * FROM ${p.t} ORDER BY ${p.c} ${dir(p.ord)};`],
      [p.skip ? 'step.offset' : 'step.limit', `SELECT * FROM ${p.t} ORDER BY ${p.c} ${dir(p.ord)} LIMIT ${p.k}${p.skip ? ` OFFSET ${p.skip}` : ''};`], ['step.select', LESSON_SQL.limit(p)]]
  },  {
    key: 'setops', no: 36, ch: 'sort', kind: 'single', stages: NO_ORDER,
    syntax: 'SELECT {col} FROM {table} WHERE {cond} UNION SELECT {col} FROM {table} WHERE {cond};   -- INTERSECT EXCEPT',
    keywords: ['SELECT', 'FROM', 'WHERE', 'UNION', 'UNION ALL', 'INTERSECT', 'EXCEPT', '>=', '=', ','],
    demo: { ds: 'products', p: { t: 'products', name: 'name', c: 'price', x: 5000, cat: 'category', w: 'Electronics', op: 'UNION' } },
    gen(ds, R) {
      const r = ds.roles, c = R.pick([r.n1, r.n2]), v = sortedVals(ds, c), cats = [...new Set(colVals(ds, r.cat))];
      return { t: ds.table, name: r.name, c, x: v[R.int(1, v.length - 2)], cat: r.cat, w: R.pick(cats), op: R.pick(['UNION', 'INTERSECT', 'EXCEPT']) };
    },
    descKey: p => `L.setops.desc_${p.op.toLowerCase()}`,
    sql: p => `SELECT ${p.name} FROM ${p.t} WHERE ${p.c} >= ${p.x} ${p.op} SELECT ${p.name} FROM ${p.t} WHERE ${p.cat} = '${p.w}';`,
    blanks: ['op']
  },


  /* =================== CHANGE DATA (Lesson 12–14) =================== */
  {
    key: 'insert', no: 12, ch: 'change', kind: 'dml',
    syntax: 'INSERT INTO {table} ({col}, {col}) VALUES ({value}, {value});',
    keywords: ['INSERT INTO', 'VALUES', '()', ',', "''"],
    demo: { ds: 'products', p: { t: 'products', cols: '(id, name, category, price, stock, release_year)', vals: "(11, 'USB Cable', 'Electronics', 800, 100, 2024)", show: "id = 11, name = 'USB Cable', category = 'Electronics', price = 800, stock = 100, release_year = 2024" } },
    gen(ds, R) {
      if (!ds.newRows) return null;
      const row = R.pick(ds.newRows), r = ds.roles;
      const all = ds.columns.map(c => c[0]);
      const use = R.next() < 0.5 ? all : ['id', r.name, r.cat, r.n1];
      const v = use.map(c => row[all.indexOf(c)]);
      return { t: ds.table, cols: `(${use.join(', ')})`, vals: `(${v.map(lit).join(', ')})`, show: use.map((c, i) => `${c} = ${lit(v[i])}`).join(', ') };
    },
    view: p => ({ vals: p.show }),
    sql: p => `INSERT INTO ${p.t} ${p.cols} VALUES ${p.vals};`,
    blanks: ['cols'],
    steps: p => [['step.dmlLook', `SELECT * FROM ${p.t};`], ['step.insert', `INSERT INTO ${p.t} ${p.cols} VALUES ${p.vals};`]]
  },
  {
    key: 'update', no: 13, ch: 'change', kind: 'dml',
    syntax: 'UPDATE {table} SET {col} = {value} WHERE {cond};',
    keywords: ['UPDATE', 'SET', 'WHERE', '=', '+', "''"],
    demo: { ds: 'products', p: { t: 'products', w: 'one', id: 1, who: 'Wireless Mouse', c: 'price', x: 1200, set: 'price = 1200', where: 'id = 1' } },
    gen(ds, R) {
      const r = ds.roles;
      if (R.next() < 0.6) {   // one row, chosen by id
        const row = R.pick(ds.rows), c = R.pick([r.n1, r.n2]);
        const old = row[colIndex(ds, c)], x = old + niceStep(old) * R.pick([1, 2, -1]);
        if (x <= 0) return null;
        return { t: ds.table, w: 'one', id: row[0], who: row[colIndex(ds, r.name)], c, x, set: `${c} = ${x}`, where: `id = ${row[0]}` };
      }
      const grp = R.pick(groupsOf(ds, r.cat).filter(g => g.size >= 2)), c = r.n1;
      const k = niceStep(Math.min(...colVals(ds, c)));
      return { t: ds.table, w: 'many', cat: r.cat, v: grp.value, c, k, set: `${c} = ${c} + ${k}`, where: `${r.cat} = ${lit(grp.value)}` };
    },
    descKey: p => `L.update.desc_${p.w}`,
    sql: p => `UPDATE ${p.t} SET ${p.set} WHERE ${p.where};`,
    blanks: ['set'],
    steps: p => [['step.dmlLook', `SELECT * FROM ${p.t};`], ['step.updTarget', `SELECT * FROM ${p.t} WHERE ${p.where};`], ['step.update', `UPDATE ${p.t} SET ${p.set} WHERE ${p.where};`]]
  },
  {
    key: 'delete', no: 14, ch: 'change', kind: 'dml',
    syntax: 'DELETE FROM {table} WHERE {cond};',
    keywords: ['DELETE FROM', 'WHERE', '=', '<', '>=', "''"],
    demo: { ds: 'products', p: { t: 'products', c: 'stock', op: '<', v: 15, vs: '15' } },
    gen(ds, R) {
      const r = ds.roles, w = R.pick(['id', 'cmp', 'cmp', 'cat']);
      if (w === 'id') { const row = R.pick(ds.rows); return { t: ds.table, c: 'id', op: '=', v: row[0], vs: String(row[0]) }; }
      if (w === 'cat') { const g = R.pick(groupsOf(ds, r.cat).filter(x => x.size <= 4)); return g && { t: ds.table, c: r.cat, op: '=', v: g.value, vs: lit(g.value) }; }
      const m = pickCmp(ds, R, [r.n1, r.n2, r.yr], ['<', '>=', '<=', '>']);
      return m && { t: ds.table, c: m.c, op: m.op, v: m.x, vs: String(m.x) };
    },
    phrases: p => ({ cond: cmpPhrase(p.c, p.op, p.v) }),
    sql: p => `DELETE FROM ${p.t} WHERE ${p.c} ${p.op} ${p.vs};`,
    blanks: ['vs'],
    steps: p => [['step.dmlLook', `SELECT * FROM ${p.t};`], ['step.delTarget', `SELECT * FROM ${p.t} WHERE ${p.c} ${p.op} ${p.vs};`], ['step.delete', `DELETE FROM ${p.t} WHERE ${p.c} ${p.op} ${p.vs};`]]
  },

  /* =================== AGGREGATION (Lesson 15–18) =================== */
  {
    key: 'aggfn', no: 15, ch: 'agg', kind: 'single',
    syntax: 'SELECT COUNT(*), SUM({col}) FROM {table};   -- SUM / AVG / MAX / MIN',
    keywords: ['SELECT', 'COUNT(*)', 'SUM()', 'AVG()', 'MAX()', 'MIN()', 'FROM'],
    demo: { ds: 'products', p: { t: 'products', f: 'AVG', c: 'price' } },
    gen(ds, R) { return { t: ds.table, f: R.pick(AGG4), c: R.pick([ds.roles.n1, ds.roles.n2]) }; },
    sql: p => `SELECT COUNT(*), ${fn(p.f, p.c)} FROM ${p.t};`,
    blanks: ['f'],
    steps: p => [['step.from', `SELECT * FROM ${p.t};`], ['step.agg', `SELECT COUNT(*), ${fn(p.f, p.c)} FROM ${p.t};`]]
  },
  {
    key: 'groupby', no: 16, ch: 'agg', kind: 'single',
    syntax: 'SELECT {group}, COUNT(*), AVG({num}) FROM {table} GROUP BY {group};',
    keywords: ['SELECT', 'COUNT(*)', 'SUM()', 'AVG()', 'MAX()', 'MIN()', 'FROM', 'GROUP BY'],
    demo: { ds: 'products', p: { t: 'products', cat: 'category', f: 'MAX', c: 'price' } },   // MAX: whole numbers on the screen (AVG gives 4166.666…)
    gen(ds, R) { return { t: ds.table, cat: ds.roles.cat, f: R.pick(AGG4), c: R.pick([ds.roles.n1, ds.roles.n2]) }; },
    sql: p => `SELECT ${p.cat}, COUNT(*), ${fn(p.f, p.c)} FROM ${p.t} GROUP BY ${p.cat};`,
    blanks: ['cat'],
    steps: p => [['step.from', `SELECT * FROM ${p.t} ORDER BY ${p.cat};`], ['step.group', `SELECT ${p.cat}, COUNT(*) FROM ${p.t} GROUP BY ${p.cat};`], ['step.agg', `SELECT ${p.cat}, COUNT(*), ${fn(p.f, p.c)} FROM ${p.t} GROUP BY ${p.cat};`]]
  },
  {
    key: 'having', no: 17, ch: 'agg', kind: 'single',
    syntax: 'SELECT {group}, AVG({num}) FROM {table} GROUP BY {group} HAVING AVG({num}) >= {value};',
    keywords: ['SELECT', 'COUNT(*)', 'SUM()', 'AVG()', 'MAX()', 'MIN()', 'FROM', 'GROUP BY', 'HAVING', '>='],
    demo: { ds: 'products', p: { t: 'products', cat: 'category', f: 'COUNT', c: 'price', x: 2 } },
    descKey: p => (p.f === 'COUNT' ? 'L.having.descCount' : 'L.having.desc'),   // COUNT(*) counts rows, not a column
    gen(ds, R, ctx) {
      const f = R.pick(AGG4), c = R.pick([ds.roles.n1, ds.roles.n2]);
      const vals = ctx.values(`SELECT ${fn(f, c)} FROM ${ds.table} GROUP BY ${ds.roles.cat};`).map(r => r[0]).sort((a, b) => a - b);
      if (vals.length < 2) return null;
      const i = R.int(0, vals.length - 2), lo = vals[i], hi = vals[i + 1];
      const x = [niceFloor(hi), Math.floor(hi)].find(v => v > lo && v <= hi);
      if (x === undefined) return null;
      return { t: ds.table, cat: ds.roles.cat, f, c, x };
    },
    sql: p => `SELECT ${p.cat}, ${fn(p.f, p.c)} FROM ${p.t} GROUP BY ${p.cat} HAVING ${fn(p.f, p.c)} >= ${p.x};`,
    blanks: ['x'],
    steps: p => [['step.from', `SELECT * FROM ${p.t} ORDER BY ${p.cat};`], ['step.group', `SELECT ${p.cat}, ${fn(p.f, p.c)} FROM ${p.t} GROUP BY ${p.cat};`], ['step.having', `SELECT ${p.cat}, ${fn(p.f, p.c)} FROM ${p.t} GROUP BY ${p.cat} HAVING ${fn(p.f, p.c)} >= ${p.x};`]]
  },
  {
    key: 'wherehaving', no: 18, ch: 'agg', kind: 'single',
    syntax: 'SELECT {group}, COUNT(*) FROM {table} WHERE {col} >= {value} GROUP BY {group} HAVING COUNT(*) >= {n};',
    keywords: ['SELECT', 'COUNT(*)', 'FROM', 'WHERE', '>=', 'GROUP BY', 'HAVING'],
    demo: { ds: 'products', p: { t: 'products', cat: 'category', yr: 'release_year', y: 2020, k: 2 } },
    gen(ds, R, ctx) {
      const yrs = [...new Set(colVals(ds, ds.roles.yr))].sort((a, b) => a - b).slice(1, -1);
      const y = R.pick(yrs);
      const counts = [...new Set(ctx.values(`SELECT COUNT(*) FROM ${ds.table} WHERE ${ds.roles.yr} >= ${y} GROUP BY ${ds.roles.cat};`).map(r => r[0]))].sort((a, b) => a - b);
      if (counts.length < 2) return null;
      const k = R.pick(counts.slice(1));
      if (k < 2) return null;
      return { t: ds.table, cat: ds.roles.cat, yr: ds.roles.yr, y, k };
    },
    sql: p => `SELECT ${p.cat}, COUNT(*) FROM ${p.t} WHERE ${p.yr} >= ${p.y} GROUP BY ${p.cat} HAVING COUNT(*) >= ${p.k};`,
    blanks: ['y', 'k'],
    steps: p => [
      ['step.from', `SELECT * FROM ${p.t};`],
      ['step.where', `SELECT * FROM ${p.t} WHERE ${p.yr} >= ${p.y} ORDER BY ${p.cat};`],
      ['step.group', `SELECT ${p.cat}, COUNT(*) FROM ${p.t} WHERE ${p.yr} >= ${p.y} GROUP BY ${p.cat};`],
      ['step.having', `SELECT ${p.cat}, COUNT(*) FROM ${p.t} WHERE ${p.yr} >= ${p.y} GROUP BY ${p.cat} HAVING COUNT(*) >= ${p.k};`]
    ]
  },  /* =================== EXPRESSIONS AND FUNCTIONS (Lesson 19–23) =================== */
  {
    key: 'case', no: 19, ch: 'func', kind: 'single', stages: NO_ORDER,
    syntax: 'SELECT {col}, CASE WHEN {cond} THEN {value} ELSE {value} END AS {alias} FROM {table};',
    keywords: ['SELECT', 'FROM', 'CASE', 'WHEN', 'THEN', 'ELSE', 'END', 'AS', '>=', "'high'", "'mid'", "'low'", ','],
    demo: { ds: 'products', p: { t: 'products', name: 'name', c: 'price', x: 5000, x2: null } },
    gen(ds, R) {
      const r = ds.roles, c = R.pick([r.n1, r.n2]), v = sortedVals(ds, c);
      if (v.length < 5) return null;
      if (R.next() < 0.5) return { t: ds.table, name: r.name, c, x: v[R.int(1, v.length - 2)], x2: null };
      const i = R.int(1, v.length - 3), j = R.int(i + 1, v.length - 2);
      return { t: ds.table, name: r.name, c, x: v[i], x2: v[j] };
    },
    descKey: p => (p.x2 ? 'L.case.desc3' : 'L.case.desc'),
    sql: p => (p.x2 ? `SELECT ${p.name}, ${p.c}, CASE WHEN ${p.c} >= ${p.x2} THEN 'high' WHEN ${p.c} >= ${p.x} THEN 'mid' ELSE 'low' END AS level FROM ${p.t};`
      : `SELECT ${p.name}, ${p.c}, CASE WHEN ${p.c} >= ${p.x} THEN 'high' ELSE 'low' END AS level FROM ${p.t};`),
    blanks: p => (p.x2 ? ['x', 'x2'] : ['x'])
  },
  {
    key: 'calc', no: 20, ch: 'func', kind: 'single', stages: NO_ORDER,
    syntax: 'SELECT {col}, ROUND({expr}, {n}) AS {alias} FROM {table};',
    keywords: ['SELECT', 'FROM', 'ROUND()', 'AVG()', '*', '/', '1.0', '1.1', '1.08', 'AS', 'GROUP BY', ','],
    demo: { ds: 'products', p: { t: 'products', name: 'name', v: 'tax', c: 'price', c2: 'stock', cat: 'category', d: 0, r: 1.1 } },
    gen(ds, R) {
      const r = ds.roles, v = R.pick(['tax', 'ratio', 'avg']);
      return { t: ds.table, name: r.name, v, c: r.n1, c2: r.n2, cat: r.cat, d: v === 'tax' ? 0 : v === 'ratio' ? 2 : R.pick([0, 1]), r: R.pick([1.1, 1.08]) };
    },
    descKey: p => `L.calc.desc_${p.v}`,
    view: p => ({ pct: Math.round((p.r - 1) * 100) }),
    sql: p => (p.v === 'tax' ? `SELECT ${p.name}, ${p.c}, ROUND(${p.c} * ${p.r}) AS with_tax FROM ${p.t};`
      : p.v === 'ratio' ? `SELECT ${p.name}, ROUND(${p.c} * 1.0 / ${p.c2}, ${p.d}) AS per_one FROM ${p.t};`
        : `SELECT ${p.cat}, ROUND(AVG(${p.c}), ${p.d}) AS avg_${p.c} FROM ${p.t} GROUP BY ${p.cat};`),
    blanks: p => (p.v === 'tax' ? ['r'] : ['d'])
  },
  {
    key: 'coalesce', no: 21, ch: 'func', kind: 'single', themes: 'null', stages: NO_ORDER,
    syntax: "SELECT {col}, COALESCE({col}, {value}) AS {alias} FROM {table};",
    keywords: ['SELECT', 'FROM', 'COALESCE()', 'COUNT(*)', 'COUNT()', 'AS', 'GROUP BY', "'none'", ','],
    demo: { ds: 'contacts', p: { t: 'contacts', name: 'name', opt: 'email', v: 'fill', fill: 'none' } },
    gen(ds, R) {
      const r = ds.roles;
      const x = R.next();
      return x < 0.5 ? { t: ds.table, name: r.name, opt: r.opt, v: 'fill', fill: R.pick(['none', 'unknown', '-']) }
        : x < 0.8 ? { t: ds.table, cat: r.cat, opt: r.opt, v: 'count' }
          : { t: ds.table, opt: r.opt, v: 'missing' };   // COUNT(*) − COUNT(col): the rows where col is NULL (ADR 0041)
    },
    descKey: p => `L.coalesce.desc_${p.v}`,
    sql: p => (p.v === 'fill' ? `SELECT ${p.name}, COALESCE(${p.opt}, '${p.fill}') AS ${p.opt} FROM ${p.t};`
      : p.v === 'missing' ? `SELECT COUNT(*) AS all_rows, COUNT(*) - COUNT(${p.opt}) AS missing FROM ${p.t};`
        : `SELECT ${p.cat}, COUNT(*) AS all_rows, COUNT(${p.opt}) AS filled FROM ${p.t} GROUP BY ${p.cat};`),
    blanks: p => (p.v === 'fill' ? ['fill'] : ['opt'])
  },
  {
    key: 'strfn', no: 22, ch: 'func', kind: 'single', stages: NO_ORDER,
    syntax: 'SELECT {col}, LENGTH({col}) FROM {table};   -- UPPER() SUBSTR() ||',
    keywords: ['SELECT', 'FROM', 'WHERE', 'LENGTH()', 'UPPER()', 'SUBSTR()', '||', "' / '", 'AS', '>=', ','],
    demo: { ds: 'products', p: { t: 'products', name: 'name', cat: 'category', v: 'upper', fn: 'UPPER' } },
    gen(ds, R) {
      const r = ds.roles, v = R.pick(['upper', 'len', 'substr', 'concat']);
      const lens = [...new Set(colVals(ds, r.name).map(x => String(x).length))].sort((a, b) => a - b);
      return { t: ds.table, name: r.name, cat: r.cat, v, fn: { upper: 'UPPER', len: 'LENGTH', substr: 'SUBSTR', concat: '||' }[v], k: v === 'len' ? lens[R.int(1, lens.length - 2)] : v === 'substr' ? R.int(3, 5) : null };
    },
    descKey: p => `L.strfn.desc_${p.v}`,
    sql: p => (p.v === 'upper' ? `SELECT ${p.fn}(${p.name}) AS upper_name FROM ${p.t};`
      : p.v === 'len' ? `SELECT ${p.name}, LENGTH(${p.name}) AS len FROM ${p.t} WHERE ${p.fn}(${p.name}) >= ${p.k};`
        : p.v === 'substr' ? `SELECT ${p.name}, ${p.fn}(${p.name}, 1, ${p.k}) AS short FROM ${p.t};`
          : `SELECT ${p.name} ${p.fn} ' / ' ${p.fn} ${p.cat} AS label FROM ${p.t};`),
    blanks: p => (p.v === 'len' || p.v === 'substr' ? ['fn', 'k'] : ['fn'])
  },
  {
    key: 'dates', no: 23, ch: 'func', kind: 'single', themes: 'date', stages: NO_ORDER,
    syntax: "SELECT {col} FROM {table} WHERE {col} BETWEEN {value} AND {value};   -- strftime('%m', {col})",
    keywords: ['SELECT', 'FROM', 'WHERE', 'BETWEEN', 'AND', "strftime('%m', )", "date( , '+7 days')", 'COUNT(*)', 'AS', 'GROUP BY', ','],
    demo: { ds: 'sales_log', p: { t: 'sales_log', name: 'item', d: 'sold_on', v: 'range', a: '2025-04-01', b: '2025-04-30' } },
    gen(ds, R) {
      const r = ds.roles, v = R.pick(['range', 'month', 'plus']);
      if (v === 'range') { const m = R.pick(['03', '04', '05', '06']); return { t: ds.table, name: r.name, d: r.d, v, a: `2025-${m}-01`, b: `2025-${m}-${m === '04' || m === '06' ? '30' : '31'}` }; }
      if (v === 'month') return { t: ds.table, d: r.d, v, fmt: '%m' };
      return { t: ds.table, name: r.name, d: r.d, v, k: R.pick([7, 10, 14]) };
    },
    descKey: p => `L.dates.desc_${p.v}`,
    sql: p => (p.v === 'range' ? `SELECT ${p.name}, ${p.d} FROM ${p.t} WHERE ${p.d} BETWEEN '${p.a}' AND '${p.b}';`
      : p.v === 'month' ? `SELECT strftime('${p.fmt}', ${p.d}) AS month, COUNT(*) AS n FROM ${p.t} GROUP BY month;`
        : `SELECT ${p.name}, ${p.d}, date(${p.d}, '+${p.k} days') AS due FROM ${p.t};`),
    blanks: p => (p.v === 'range' ? ['a', 'b'] : p.v === 'plus' ? ['k'] : ['fmt'])
  },

  /* =================== SUBQUERIES, WITH, WINDOW FUNCTIONS (Lesson 24–28) =================== */
  {
    key: 'sub1', no: 24, ch: 'sub', kind: 'single', stages: NO_ORDER,
    syntax: 'SELECT {col} FROM {table} WHERE {col} > (SELECT AVG({col}) FROM {table});',
    keywords: ['SELECT', 'FROM', 'WHERE', '(SELECT )', 'AVG()', 'MAX()', 'MIN()', '>', '<', '=', ','],
    demo: { ds: 'products', p: { t: 'products', name: 'name', c: 'price', v: 'gt', op: '>', f: 'AVG' } },
    gen(ds, R) {
      const r = ds.roles, v = R.pick(['gt', 'lt', 'max', 'min']);
      return { t: ds.table, name: r.name, c: R.pick([r.n1, r.n2]), v, op: { gt: '>', lt: '<' }[v] || '=', f: { max: 'MAX', min: 'MIN' }[v] || 'AVG' };
    },
    descKey: p => `L.sub1.desc_${p.v}`,
    sql: p => `SELECT ${p.name}, ${p.c} FROM ${p.t} WHERE ${p.c} ${p.op} (SELECT ${p.f}(${p.c}) FROM ${p.t});`,
    blanks: p => (p.v === 'gt' || p.v === 'lt' ? ['op'] : ['f'])
  },
  {
    key: 'subin', no: 25, ch: 'sub', kind: 'join', stages: NO_ORDER,
    syntax: 'SELECT {col} FROM {table} WHERE {key} IN (SELECT {key} FROM {table} WHERE {cond});',
    keywords: ['SELECT', 'FROM', 'WHERE', 'IN', 'NOT IN', '(SELECT )', '>=', ','],
    demo: { p: { L: 'customers', R: 'orders', id: 'id', key: 'customer_id', name: 'name', grp: 'city', text: 'item', num: 'amount', not: false, x: 20000, kw: 'IN' } },
    gen(pair, R, ctx) {
      const p = joinParams(pair), not = R.next() < 0.35;
      const v = [...new Set(ctx.values(`SELECT ${p.num} FROM ${p.R};`).map(x => x[0]))].sort((a, b) => a - b);
      if (v.length < 3) return null;
      return Object.assign(p, { not, kw: not ? 'NOT IN' : 'IN', x: not ? null : v[R.int(1, v.length - 2)] });
    },
    descKey: p => (p.not ? 'L.subin.desc_not' : 'L.subin.desc'),
    sql: p => (p.not ? `SELECT ${p.name} FROM ${p.L} WHERE ${p.id} ${p.kw} (SELECT ${p.key} FROM ${p.R});`
      : `SELECT ${p.name} FROM ${p.L} WHERE ${p.id} ${p.kw} (SELECT ${p.key} FROM ${p.R} WHERE ${p.num} >= ${p.x});`),
    blanks: p => (p.not ? ['kw'] : ['x'])
  },
  {
    key: 'subfrom', no: 26, ch: 'sub', kind: 'single', stages: NO_ORDER,
    syntax: 'SELECT AVG({alias}) FROM (SELECT {group}, SUM({num}) AS {alias} FROM {table} GROUP BY {group}) AS g;',
    keywords: ['SELECT', 'FROM', '(SELECT )', 'AS', 'GROUP BY', 'COUNT(*)', 'SUM()', 'AVG()', 'MAX()', 'MIN()', ','],
    demo: { ds: 'products', p: { t: 'products', cat: 'category', c: 'price', v: 'avgsum', out: 'AVG' } },
    gen(ds, R) {
      const r = ds.roles, v = R.pick(['avgsum', 'maxcnt', 'minavg', 'maxsum']);
      return { t: ds.table, cat: r.cat, c: R.pick([r.n1, r.n2]), v, out: { avgsum: 'AVG', maxcnt: 'MAX', minavg: 'MIN', maxsum: 'MAX' }[v] };
    },
    descKey: p => `L.subfrom.desc_${p.v}`,
    sql: p => (p.v === 'avgsum' || p.v === 'maxsum' ? `SELECT ${p.out}(total) FROM (SELECT ${p.cat}, SUM(${p.c}) AS total FROM ${p.t} GROUP BY ${p.cat}) AS g;`
      : p.v === 'maxcnt' ? `SELECT ${p.out}(cnt) FROM (SELECT ${p.cat}, COUNT(*) AS cnt FROM ${p.t} GROUP BY ${p.cat}) AS g;`
        : `SELECT ${p.out}(avg_c) FROM (SELECT ${p.cat}, AVG(${p.c}) AS avg_c FROM ${p.t} GROUP BY ${p.cat}) AS g;`),
    blanks: ['out']
  },
  {
    key: 'with', no: 27, ch: 'sub', kind: 'single', stages: NO_ORDER,
    syntax: 'WITH {alias} AS (SELECT … ) SELECT {col} FROM {alias} WHERE {cond};',
    keywords: ['WITH', 'AS', '(SELECT )', 'SELECT', 'FROM', 'WHERE', 'GROUP BY', 'AVG()', 'COUNT(*)', '>=', ','],
    demo: { ds: 'products', p: { t: 'products', cat: 'category', c: 'price', v: 'avg', x: 5000 } },
    gen(ds, R, ctx) {
      const r = ds.roles, c = R.pick([r.n1, r.n2]), v = R.pick(['avg', 'big']);
      if (v === 'avg') {
        const a = ctx.values(`SELECT AVG(${c}) FROM ${ds.table} GROUP BY ${r.cat};`).map(x => x[0]).sort((p, q) => p - q);
        if (a.length < 2) return null;
        const lo = a[0], hi = a[a.length - 1], x = [niceFloor(hi), Math.floor(hi)].find(y => y > lo && y <= hi);
        return x === undefined ? null : { t: ds.table, cat: r.cat, c, v, x };
      }
      const vals = sortedVals(ds, c); return { t: ds.table, cat: r.cat, c, v, x: vals[R.int(1, vals.length - 3)] };
    },
    descKey: p => `L.with.desc_${p.v}`,
    sql: p => (p.v === 'avg' ? `WITH g AS (SELECT ${p.cat}, AVG(${p.c}) AS avg_c FROM ${p.t} GROUP BY ${p.cat}) SELECT ${p.cat}, avg_c FROM g WHERE avg_c >= ${p.x};`
      : `WITH big AS (SELECT * FROM ${p.t} WHERE ${p.c} >= ${p.x}) SELECT ${p.cat}, COUNT(*) AS n FROM big GROUP BY ${p.cat};`),
    blanks: ['x']
  },
  {
    key: 'window', no: 28, ch: 'sub', kind: 'single', stages: NO_ORDER,
    syntax: 'SELECT {col}, RANK() OVER (ORDER BY {col} DESC) AS {alias} FROM {table};',
    keywords: ['SELECT', 'FROM', 'RANK()', 'ROW_NUMBER()', 'SUM()', 'AVG()', 'OVER', '(ORDER BY )', 'PARTITION BY', 'DESC', 'AS', ','],
    demo: { ds: 'products', p: { t: 'products', name: 'name', cat: 'category', c: 'price', v: 'rank', w: 'OVER' } },
    gen(ds, R) { const r = ds.roles; return { t: ds.table, name: r.name, cat: r.cat, c: R.pick([r.n1, r.n2]), v: R.pick(['rank', 'part', 'run', 'avg']), w: 'OVER' }; },
    descKey: p => `L.window.desc_${p.v}`,
    sql: p => (p.v === 'rank' ? `SELECT ${p.name}, ${p.c}, RANK() ${p.w} (ORDER BY ${p.c} DESC) AS rnk FROM ${p.t};`
      : p.v === 'part' ? `SELECT ${p.name}, ${p.cat}, ${p.c}, RANK() ${p.w} (PARTITION BY ${p.cat} ORDER BY ${p.c} DESC) AS rnk FROM ${p.t};`
        : p.v === 'run' ? `SELECT id, ${p.name}, ${p.c}, SUM(${p.c}) ${p.w} (ORDER BY id) AS running FROM ${p.t};`
          : `SELECT ${p.name}, ${p.cat}, ${p.c}, AVG(${p.c}) ${p.w} (PARTITION BY ${p.cat}) AS cat_avg FROM ${p.t};`),
    blanks: ['w']
  },


  /* =================== JOIN =================== */
  {
    key: 'inner', no: 29, ch: 'join', kind: 'join',
    syntax: 'SELECT * FROM {table} INNER JOIN {table} ON {table}.{key} = {table}.{key};',
    keywords: ['SELECT', '*', 'FROM', 'INNER JOIN', 'ON', '='],
    demo: { p: joinParams(DEMO_JOIN_PAIR) },
    /* v 'swap': the right table after FROM. INNER JOIN keeps the same pairs either way (ADR 0041) */
    gen(pair, R) { const p = joinParams(pair); if (R && R.next() < 0.4) p.v = 'swap'; return p; },
    descKey: p => (p.v === 'swap' ? 'L.inner.desc_swap' : 'L.inner.desc'),
    sql: p => (p.v === 'swap' ? `SELECT * FROM ${p.R} INNER JOIN ${p.L} ON ${onOf(p)};` : `SELECT * FROM ${p.L} INNER JOIN ${p.R} ON ${onOf(p)};`),
    blanks: ['id', 'key'],
    steps: p => (p.v === 'swap' ? [['step.from', `SELECT * FROM ${p.R};`], ['step.join_inner', `SELECT * FROM ${p.R} INNER JOIN ${p.L} ON ${onOf(p)};`]]
      : [['step.from', `SELECT * FROM ${p.L};`], ['step.join_inner', `SELECT * FROM ${p.L} INNER JOIN ${p.R} ON ${onOf(p)};`]])
  },
  {
    key: 'innercols', no: 30, ch: 'join', kind: 'join',
    syntax: 'SELECT {table}.{col}, {table}.{col} FROM {table} INNER JOIN {table} ON {cond};',
    keywords: ['SELECT', 'FROM', 'INNER JOIN', 'ON', '=', '.'],
    demo: { p: Object.assign(joinParams(DEMO_JOIN_PAIR), { rc: 'column_b1' }) },
    gen(pair, R) { const p = joinParams(pair); p.rc = R.pick([p.text, p.num]); return p; },
    view: p => ({ c1: `${p.L}.${p.name}`, c2: `${p.R}.${p.rc}` }),
    sql: p => `SELECT ${p.L}.${p.name}, ${p.R}.${p.rc} FROM ${p.L} INNER JOIN ${p.R} ON ${onOf(p)};`,
    blanks: ['name', 'rc'],
    steps: p => [['step.from', `SELECT * FROM ${p.L};`], ['step.join_inner', `SELECT * FROM ${p.L} INNER JOIN ${p.R} ON ${onOf(p)};`], ['step.select', `SELECT ${p.L}.${p.name}, ${p.R}.${p.rc} FROM ${p.L} INNER JOIN ${p.R} ON ${onOf(p)};`]]
  },
  {
    key: 'innerwhere', no: 31, ch: 'join', kind: 'join',
    syntax: "SELECT {table}.{col}, ... FROM {table} INNER JOIN {table} ON {cond} WHERE {table}.{col} = '{value}';",
    keywords: ['SELECT', 'FROM', 'INNER JOIN', 'ON', 'WHERE', "= ''", '.'],
    demo: { p: Object.assign(joinParams(DEMO_JOIN_PAIR), { v: 'A' }) },
    gen(pair, R, ctx) {
      const p = joinParams(pair);
      const rows = ctx.values(`SELECT ${p.L}.${p.grp} FROM ${p.L} INNER JOIN ${p.R} ON ${onOf(p)};`).map(r => r[0]);
      const opts = [...new Set(rows)].filter(v => rows.filter(x => x === v).length < rows.length);
      if (!opts.length) return null;
      p.v = R.pick(opts); return p;
    },
    view: p => ({ c1: `${p.L}.${p.name}`, lg: `${p.L}.${p.grp}`, c2: `${p.R}.${p.num}` }),
    sql: p => `SELECT ${p.L}.${p.name}, ${p.L}.${p.grp}, ${p.R}.${p.num} FROM ${p.L} INNER JOIN ${p.R} ON ${onOf(p)} WHERE ${p.L}.${p.grp} = ${lit(p.v)};`,
    blanks: ['v'],
    steps: p => [['step.from', `SELECT * FROM ${p.L};`], ['step.join_inner', `SELECT * FROM ${p.L} INNER JOIN ${p.R} ON ${onOf(p)};`], ['step.where', `SELECT * FROM ${p.L} INNER JOIN ${p.R} ON ${onOf(p)} WHERE ${p.L}.${p.grp} = ${lit(p.v)};`], ['step.select', `SELECT ${p.L}.${p.name}, ${p.L}.${p.grp}, ${p.R}.${p.num} FROM ${p.L} INNER JOIN ${p.R} ON ${onOf(p)} WHERE ${p.L}.${p.grp} = ${lit(p.v)};`]]
  },
  {
    key: 'left', no: 32, ch: 'join', kind: 'join',
    syntax: 'SELECT * FROM {table} LEFT JOIN {table} ON {table}.{key} = {table}.{key};',
    keywords: ['SELECT', '*', 'FROM', 'LEFT JOIN', 'ON', '='],
    demo: { p: joinParams(DEMO_JOIN_PAIR) },
    /* v 'cols': two columns, one from each table; the right one is NULL without a partner (ADR 0041) */
    gen(pair, R) { const p = joinParams(pair); if (R && R.next() < 0.4) { p.v = 'cols'; p.rc = R.pick([p.text, p.num]); } return p; },
    descKey: p => (p.v === 'cols' ? 'L.left.desc_cols' : 'L.left.desc'),
    view: p => (p.v === 'cols' ? { c1: `${p.L}.${p.name}`, c2: `${p.R}.${p.rc}` } : {}),
    sql: p => (p.v === 'cols' ? `SELECT ${p.L}.${p.name}, ${p.R}.${p.rc} FROM ${p.L} LEFT JOIN ${p.R} ON ${onOf(p)};` : `SELECT * FROM ${p.L} LEFT JOIN ${p.R} ON ${onOf(p)};`),
    blanks: ['id', 'key'],
    steps: p => [['step.from', `SELECT * FROM ${p.L};`], ['step.join_left', `SELECT * FROM ${p.L} LEFT JOIN ${p.R} ON ${onOf(p)};`],
      ...(p.v === 'cols' ? [['step.select', `SELECT ${p.L}.${p.name}, ${p.R}.${p.rc} FROM ${p.L} LEFT JOIN ${p.R} ON ${onOf(p)};`]] : [])]
  },
  {
    key: 'antijoin', no: 33, ch: 'join', kind: 'join',
    syntax: 'SELECT ... FROM {table} LEFT JOIN {table} ON {cond} WHERE {table}.{key} IS NULL;',
    keywords: ['SELECT', 'FROM', 'LEFT JOIN', 'ON', 'WHERE', 'IS NULL', '.'],
    demo: { p: joinParams(DEMO_JOIN_PAIR) },
    /* v 'count': how many rows have no partner (ADR 0041) */
    gen(pair, R) { const p = joinParams(pair); if (R && R.next() < 0.3) p.v = 'count'; return p; },
    descKey: p => (p.v === 'count' ? 'L.antijoin.desc_count' : 'L.antijoin.desc'),
    noMore: p => p.v === 'count',
    view: p => ({ c1: `${p.L}.${p.id}`, c2: `${p.L}.${p.name}` }),
    sql: p => (p.v === 'count' ? `SELECT COUNT(*) AS n FROM ${p.L} LEFT JOIN ${p.R} ON ${onOf(p)} WHERE ${p.R}.${p.nullcol || p.key} IS NULL;`
      : `SELECT ${p.L}.${p.id}, ${p.L}.${p.name} FROM ${p.L} LEFT JOIN ${p.R} ON ${onOf(p)} WHERE ${p.R}.${p.nullcol || p.key} IS NULL;`),
    blanks: ['nullcol'],
    steps: p => [['step.from', `SELECT * FROM ${p.L};`], ['step.join_left', `SELECT * FROM ${p.L} LEFT JOIN ${p.R} ON ${onOf(p)};`], ['step.where', `SELECT * FROM ${p.L} LEFT JOIN ${p.R} ON ${onOf(p)} WHERE ${p.R}.${p.key} IS NULL;`], ['step.select', p.v === 'count' ? `SELECT COUNT(*) AS n FROM ${p.L} LEFT JOIN ${p.R} ON ${onOf(p)} WHERE ${p.R}.${p.key} IS NULL;` : `SELECT ${p.L}.${p.id}, ${p.L}.${p.name} FROM ${p.L} LEFT JOIN ${p.R} ON ${onOf(p)} WHERE ${p.R}.${p.key} IS NULL;`]]
  },
  {
    key: 'leftorder', no: 34, ch: 'join', kind: 'join',
    syntax: 'SELECT ... FROM {table} LEFT JOIN {table} ON {cond} ORDER BY {table}.{col} DESC LIMIT {n};',
    keywords: ['SELECT', 'FROM', 'LEFT JOIN', 'ON', 'ORDER BY', 'DESC', 'LIMIT', '.'],
    // sorted by the left table's id, and the first k rows always include a row with no partner
    // (shown as NULL), so INNER JOIN gives a different answer
    demo: { p: Object.assign(joinParams(DEMO_JOIN_PAIR), { ord: 'asc', k: 3 }) },
    gen(pair, R, ctx) {
      const p = joinParams(pair);
      p.ord = R.pick(['asc', 'desc']);
      const lone = ord => ctx.values(`SELECT ${p.R}.${p.key} IS NULL FROM ${p.L} LEFT JOIN ${p.R} ON ${onOf(p)} ORDER BY ${p.L}.${p.id} ${dir(ord)};`).map(r => !!r[0]);
      let f = lone(p.ord);
      if (f.indexOf(true) < 0 || f.indexOf(true) > 3) { p.ord = p.ord === 'asc' ? 'desc' : 'asc'; f = lone(p.ord); }
      const first = f.indexOf(true);
      if (first < 0 || first > 3) return null;
      p.k = Math.min(f.length - 1, Math.max(first + 1, R.int(2, 3)));
      return p;
    },
    view: p => ({ c1: `${p.L}.${p.name}`, c2: `${p.R}.${p.num}`, sc: `${p.L}.${p.id}` }),
    sql: p => `SELECT ${p.L}.${p.name}, ${p.R}.${p.num} FROM ${p.L} LEFT JOIN ${p.R} ON ${onOf(p)} ORDER BY ${p.L}.${p.id} ${dir(p.ord)} LIMIT ${p.k};`,
    tie: p => `SELECT ${p.L}.${p.id} FROM ${p.L} LEFT JOIN ${p.R} ON ${onOf(p)};`,
    blanks: ['ord', 'k'],
    steps: p => [['step.from', `SELECT * FROM ${p.L};`], ['step.join_left', `SELECT * FROM ${p.L} LEFT JOIN ${p.R} ON ${onOf(p)};`], ['step.order', `SELECT * FROM ${p.L} LEFT JOIN ${p.R} ON ${onOf(p)} ORDER BY ${p.L}.${p.id} ${dir(p.ord)};`], ['step.limit', `SELECT * FROM ${p.L} LEFT JOIN ${p.R} ON ${onOf(p)} ORDER BY ${p.L}.${p.id} ${dir(p.ord)} LIMIT ${p.k};`], ['step.select', `SELECT ${p.L}.${p.name}, ${p.R}.${p.num} FROM ${p.L} LEFT JOIN ${p.R} ON ${onOf(p)} ORDER BY ${p.L}.${p.id} ${dir(p.ord)} LIMIT ${p.k};`]]
  },  {
    key: 'join3', no: 35, ch: 'join', kind: 'single', themes: 'join3', stages: NO_ORDER,
    syntax: 'SELECT {col} FROM {table} a JOIN {table} b ON {cond} JOIN {table} c ON {cond};',
    keywords: ['SELECT', 'FROM', 'JOIN', 'LEFT JOIN', 'CROSS JOIN', 'ON', 'WHERE', 'AS', '=', ','],
    demo: { ds: 'school3', p: { v: 'three', j: 'JOIN', A: 'learners', B: 'club_list', C: 'room_list', an: 'name', ak: 'club_id', bn: 'club', bk: 'room_id', cn: 'room', w: null, tables: ['learners', 'club_list', 'room_list'] } },
    gen(ds, R) {
      const v = R.pick(['three', 'threeWhere', 'threeNum', 'threeCount', 'self', 'selfLeft', 'cross']), r = ds.roles;
      if (v.startsWith('three')) {
        const nums = sortedVals(ds.c, r.cNum);   // threeNum: a middle value, so some rows stay and some go
        return { v, j: 'JOIN', A: ds.a.table, B: ds.b.table, C: ds.c.table, an: r.aName, ak: r.aKey, bn: r.bName, bk: r.bKey, cn: r.cName, cnum: r.cNum,
          w: v === 'threeWhere' ? R.pick(colVals(ds.c, r.cName)) : null, n: v === 'threeNum' ? R.pick(nums.slice(1)) : null, tables: [ds.a.table, ds.b.table, ds.c.table] };
      }
      if (v === 'cross') {   // either table first, or only the number of combinations
        const sw = R.next() < 0.5, [X, Y] = sw ? [ds.y, ds.x] : [ds.x, ds.y], cnt = R.next() < 0.4;
        return { v: cnt ? 'crossCount' : 'cross', j: 'CROSS JOIN', X: X.table, Y: Y.table, xc: X.columns[0][0], yc: Y.columns[0][0], tables: [X.table, Y.table] };
      }
      const sr = ds.selfRoles, si = colIndex(ds.self, 'id'), bi = colIndex(ds.self, sr.boss), ni = colIndex(ds.self, sr.name);
      const bosses = ds.self.rows.filter(row => ds.self.rows.some(x => x[bi] === row[si])).map(row => row[ni]);   // people someone points to
      const one = v === 'self' && R.next() < 0.5;   // self: everyone, or only the people under one person
      const top = v === 'selfLeft' && R.next() < 0.4;   // selfLeft: or only the people with nobody above (NULL after LEFT JOIN)
      return { v: one ? 'selfWhere' : top ? 'selfTop' : v, j: v === 'selfLeft' ? 'LEFT JOIN' : 'JOIN', S: ds.self.table, sn: sr.name, sb: sr.boss, b: one ? R.pick(bosses) : null, tables: [ds.self.table] };
    },
    descKey: p => `L.join3.desc_${p.v}`,
    sql: p => (p.v === 'threeCount' ? `SELECT c.${p.cn}, COUNT(*) AS n FROM ${p.A} a ${p.j} ${p.B} b ON a.${p.ak} = b.id ${p.j} ${p.C} c ON b.${p.bk} = c.id GROUP BY c.${p.cn};`
      : p.v === 'threeNum' ? `SELECT a.${p.an}, b.${p.bn}, c.${p.cnum} FROM ${p.A} a ${p.j} ${p.B} b ON a.${p.ak} = b.id ${p.j} ${p.C} c ON b.${p.bk} = c.id WHERE c.${p.cnum} >= ${p.n};`
      : p.v === 'three' || p.v === 'threeWhere' ? `SELECT a.${p.an}, b.${p.bn}, c.${p.cn} FROM ${p.A} a ${p.j} ${p.B} b ON a.${p.ak} = b.id ${p.j} ${p.C} c ON b.${p.bk} = c.id${p.w ? ` WHERE c.${p.cn} = '${p.w}'` : ''};`
      : p.v === 'cross' ? `SELECT ${p.xc}, ${p.yc} FROM ${p.X} ${p.j} ${p.Y};`
      : p.v === 'crossCount' ? `SELECT COUNT(*) AS n FROM ${p.X} ${p.j} ${p.Y};`
        : p.v === 'selfTop' ? `SELECT e.${p.sn} FROM ${p.S} e ${p.j} ${p.S} m ON e.${p.sb} = m.id WHERE m.id IS NULL;`
        : p.v === 'selfWhere' ? `SELECT e.${p.sn} FROM ${p.S} e ${p.j} ${p.S} m ON e.${p.sb} = m.id WHERE m.${p.sn} = '${p.b}';`
        : `SELECT e.${p.sn}, m.${p.sn} AS boss FROM ${p.S} e ${p.j} ${p.S} m ON e.${p.sb} = m.id;`),
    blanks: p => (p.v === 'threeWhere' ? ['w'] : p.v === 'threeNum' ? ['n'] : p.v === 'selfWhere' ? ['b'] : ['j'])
  },


  /* =================== DATA ANALYSIS (course A, units 1–6) ===================
   * Examples use Kumo Mart (kumo_*); practice uses other businesses (analysis-data.js).
   * The answer SQL is also what the Excel / Python guides must reproduce. */
  {
    key: 'an_overview', no: 'A1', ch: 'analysis', kind: 'single', themes: 'analysis', stages: NO_ORDER,
    syntax: 'SELECT COUNT(*), MIN({col}), MAX({col}) FROM {table};',
    keywords: ['SELECT', 'COUNT(*)', 'MIN()', 'MAX()', 'FROM', 'AS'],
    demo: { ds: 'kumo_orders' },
    gen(ds, R, ctx, want) { const r = ds.roles; return { t: ds.table, v: r.v, dt: r.dt, f1: 'MIN', f2: 'MAX' }; },
    sql: p => `SELECT COUNT(*) AS n_rows, ${p.f1}(${p.v}) AS min_${p.v}, ${p.f2}(${p.v}) AS max_${p.v}, MIN(${p.dt}) AS first_date, MAX(${p.dt}) AS last_date FROM ${p.t};`,
    blanks: ['f1', 'f2'],
    steps: p => [['step.from', `SELECT * FROM ${p.t};`], ['step.agg', LESSON_SQL.an_overview(p)]]
  },
  {
    key: 'an_missing', no: 'A2', ch: 'analysis', kind: 'single', themes: 'analysis', stages: NO_ORDER,
    syntax: 'SELECT COUNT(*), COUNT({col}), COUNT(DISTINCT {col}) FROM {table};',
    keywords: ['SELECT', 'COUNT(*)', 'COUNT()', 'DISTINCT', 'ROUND()', 'FROM', 'AS'],
    demo: { ds: 'kumo_customers', p: { w: 'null' } },
    gen(ds, R, ctx, want) { const r = ds.roles; return { t: ds.table, w: pickW(want, R, ['null', 'null', 'dup']), opt: r.opt, name: r.name, k: '100.0', dist: 'DISTINCT' }; },
    descKey: p => `L.an_missing.desc_${p.w}`,
    sql: p => p.w === 'null'
      ? `SELECT COUNT(*) AS n_rows, COUNT(${p.opt}) AS filled, COUNT(*) - COUNT(${p.opt}) AS missing, ROUND(${p.k} * (COUNT(*) - COUNT(${p.opt})) / COUNT(*), 1) AS missing_pct FROM ${p.t};`
      : `SELECT COUNT(${p.name}) AS n_rows, COUNT(${p.dist} ${p.name}) AS unique_${p.name} FROM ${p.t};`,
    blanks: p => (p.w === 'null' ? ['k'] : ['dist']),
    steps: p => [['step.from', `SELECT * FROM ${p.t};`], ['step.agg', LESSON_SQL.an_missing(p)]]
  },
  {
    key: 'an_center', no: 'A3', ch: 'analysis', kind: 'single', themes: 'analysis', stages: NO_ORDER,
    syntax: 'SELECT AVG({col}), (SELECT {col} FROM {table} ORDER BY {col} LIMIT 1 OFFSET {n}) FROM {table};',
    keywords: ['SELECT', 'AVG()', 'ROUND()', 'FROM', 'ORDER BY', 'LIMIT', 'OFFSET', 'GROUP BY', 'COUNT(*)', 'DESC', '()', 'AS'],
    demo: { ds: 'kumo_orders', p: { w: 'mid' } },
    gen(ds, R, ctx, want) {
      const r = ds.roles, n = ds.rows.length, w = pickW(want, R, ['mid', 'mid', 'mode']);
      if (w === 'mode') {   // the most common value must be one value only
        const top = ctx.values(`SELECT COUNT(*) AS c FROM ${ds.table} GROUP BY ${r.v2} ORDER BY c DESC LIMIT 2;`);
        if (top.length > 1 && top[0][0] === top[1][0]) return null;
        return { t: ds.table, w, v2: r.v2, ord: 'DESC' };
      }
      return { t: ds.table, w, v: r.v, n, k: (n - 1) / 2, pos: (n + 1) / 2 };
    },
    descKey: p => `L.an_center.desc_${p.w}`,
    sql: p => p.w === 'mode'
      ? `SELECT ${p.v2}, COUNT(*) AS n FROM ${p.t} GROUP BY ${p.v2} ORDER BY n ${p.ord} LIMIT 1;`
      : `SELECT ROUND(AVG(${p.v}), 1) AS mean_${p.v}, (SELECT ${p.v} FROM ${p.t} ORDER BY ${p.v} LIMIT 1 OFFSET ${p.k}) AS median_${p.v} FROM ${p.t};`,
    blanks: p => (p.w === 'mode' ? ['ord'] : ['k']),
    steps: p => p.w === 'mode'
      ? [['step.from', `SELECT * FROM ${p.t};`], ['step.group', `SELECT ${p.v2}, COUNT(*) AS n FROM ${p.t} GROUP BY ${p.v2};`], ['step.order', LESSON_SQL.an_center(p)]]
      : [['step.from', `SELECT * FROM ${p.t};`], ['step.order', `SELECT ${p.v} FROM ${p.t} ORDER BY ${p.v};`], ['step.sub', LESSON_SQL.an_center(p)]],
    stat: 'center'
  },
  {
    key: 'an_spread', no: 'A4', ch: 'analysis', kind: 'single', themes: 'analysis', stages: NO_ORDER,
    syntax: 'SELECT {group}, SQRT((SUM({col} * {col}) - 1.0 * SUM({col}) * SUM({col}) / COUNT(*)) / (COUNT(*) - 1)) FROM {table} GROUP BY {group};',
    keywords: ['SELECT', 'COUNT(*)', 'SUM()', 'AVG()', 'MIN()', 'MAX()', 'SQRT()', 'ROUND()', 'FROM', 'GROUP BY', 'ORDER BY', 'AS', '()'],
    demo: { ds: 'kumo_orders', p: { w: 'sd' } },
    gen(ds, R, ctx, want) {
      const r = ds.roles, w = pickW(want, R, ['sd', 'sd', 'range']);
      const p = { t: ds.table, w, g: r.g, v: r.v, dn: 'COUNT(*) - 1', rg: `MAX(${r.v}) - MIN(${r.v})` };
      const vals = ctx.values(LESSON_SQL.an_spread(p)).map(x => x[x.length - 1]);
      return new Set(vals).size === vals.length ? p : null;   // no ties in the sorted column
    },
    descKey: p => `L.an_spread.desc_${p.w}`,
    sql: p => p.w === 'range'
      ? `SELECT ${p.g}, MIN(${p.v}) AS min_${p.v}, MAX(${p.v}) AS max_${p.v}, ${p.rg} AS range_${p.v} FROM ${p.t} GROUP BY ${p.g} ORDER BY range_${p.v};`
      : `SELECT ${p.g}, COUNT(*) AS n, ROUND(AVG(${p.v}), 1) AS mean_${p.v}, ROUND(SQRT((SUM(${p.v} * ${p.v}) - 1.0 * SUM(${p.v}) * SUM(${p.v}) / COUNT(*)) / (${p.dn})), 1) AS sd_${p.v} FROM ${p.t} GROUP BY ${p.g} ORDER BY sd_${p.v};`,
    blanks: p => (p.w === 'range' ? ['rg'] : ['dn']),
    steps: p => [['step.from', `SELECT * FROM ${p.t} ORDER BY ${p.g};`], ['step.group', `SELECT ${p.g}, COUNT(*) AS n, ROUND(AVG(${p.v}), 1) AS mean_${p.v} FROM ${p.t} GROUP BY ${p.g};`], ['step.agg', LESSON_SQL.an_spread(p)]],
    chart: p => ({ type: 'bar', label: 0, value: p.w === 'range' ? 3 : 3 }),
    stat: 'spread'
  },
  {
    key: 'an_hist', no: 'A5', ch: 'analysis', kind: 'single', themes: 'analysis', stages: NO_ORDER,
    syntax: 'SELECT FLOOR(1.0 * {col} / {width}) * {width} AS bin, COUNT(*) FROM {table} GROUP BY bin ORDER BY bin;',
    keywords: ['SELECT', 'FLOOR()', 'COUNT(*)', 'ROUND()', 'FROM', 'GROUP BY', 'ORDER BY', 'AS', '()'],
    demo: { ds: 'kumo_orders', p: { w: 'bin' } },
    gen(ds, R, ctx, want) {
      const r = ds.roles, w = pickW(want, R, ['bin', 'bin', 'freq']);
      return w === 'bin' ? { t: ds.table, w, v: r.v, step: ds.binStep, fl: 'FLOOR' } : { t: ds.table, w, v2: r.v2, sub: `(SELECT COUNT(*) FROM ${ds.table})` };
    },
    descKey: p => `L.an_hist.desc_${p.w}`,
    sql: p => p.w === 'freq'
      ? `SELECT ${p.v2}, COUNT(*) AS n, ROUND(100.0 * COUNT(*) / ${p.sub}, 1) AS pct FROM ${p.t} GROUP BY ${p.v2} ORDER BY ${p.v2};`
      : `SELECT ${p.fl}(1.0 * ${p.v} / ${p.step}) * ${p.step} AS bin, COUNT(*) AS n FROM ${p.t} GROUP BY bin ORDER BY bin;`,
    blanks: p => (p.w === 'freq' ? ['sub'] : ['fl']),
    steps: p => p.w === 'freq'
      ? [['step.from', `SELECT * FROM ${p.t};`], ['step.group', `SELECT ${p.v2}, COUNT(*) AS n FROM ${p.t} GROUP BY ${p.v2} ORDER BY ${p.v2};`], ['step.sub', LESSON_SQL.an_hist(p)]]
      : [['step.from', `SELECT * FROM ${p.t};`], ['step.calc', `SELECT ${p.v}, ${p.fl}(1.0 * ${p.v} / ${p.step}) * ${p.step} AS bin FROM ${p.t};`], ['step.group', LESSON_SQL.an_hist(p)]],
    chart: p => ({ type: 'hist', label: 0, value: 1, step: p.step || 1 }),
    stat: 'hist'
  },
  {
    key: 'an_zscore', no: 'A6', ch: 'analysis', kind: 'single', themes: 'analysis', stages: NO_ORDER,
    syntax: 'SELECT {col}, ROUND(({col} - {mean}) / {sd}, 2) AS z FROM {table} ORDER BY z DESC LIMIT 5;',
    keywords: ['SELECT', 'ROUND()', 'ABS()', 'COUNT(*)', 'FROM', 'WHERE', 'ORDER BY', 'DESC', 'LIMIT', 'AS', '()', '>='],
    demo: { ds: 'kumo_orders', p: { w: 'top' } },
    gen(ds, R, ctx, want) {
      const r = ds.roles, w = pickW(want, R, ['top', 'top', 'count']);
      const [m, s] = ctx.values(`SELECT ROUND(AVG(${r.v}), 1), ROUND(SQRT((SUM(${r.v} * ${r.v}) - 1.0 * SUM(${r.v}) * SUM(${r.v}) / COUNT(*)) / (COUNT(*) - 1)), 1) FROM ${ds.table};`)[0];
      const p = { t: ds.table, w, id: r.id, v: r.v, m: Number(m).toFixed(1), s: Number(s).toFixed(1), ab: 'ABS' };   // always with a decimal point, so the division is not an integer division
      if (w === 'top') { const z = ctx.values(`SELECT ${r.v} FROM ${ds.table} ORDER BY ${r.v} DESC LIMIT 6;`).map(x => x[0]); if (z[4] === z[5]) return null; }
      return p;
    },
    descKey: p => `L.an_zscore.desc_${p.w}`,
    sql: p => p.w === 'count'
      ? `SELECT COUNT(*) AS outliers FROM ${p.t} WHERE ${p.ab}(${p.v} - ${p.m}) / ${p.s} >= 2;`
      : `SELECT ${p.id}, ${p.v}, ROUND((${p.v} - ${p.m}) / ${p.s}, 2) AS z FROM ${p.t} ORDER BY z DESC LIMIT 5;`,
    blanks: p => (p.w === 'count' ? ['ab'] : ['m', 's']),
    steps: p => p.w === 'count'
      ? [['step.from', `SELECT * FROM ${p.t};`], ['step.calc', `SELECT ${p.id}, ${p.v}, ROUND((${p.v} - ${p.m}) / ${p.s}, 2) AS z FROM ${p.t};`], ['step.where', LESSON_SQL.an_zscore(p)]]
      : [['step.from', `SELECT * FROM ${p.t};`], ['step.calc', `SELECT ${p.id}, ${p.v}, ROUND((${p.v} - ${p.m}) / ${p.s}, 2) AS z FROM ${p.t};`], ['step.order', LESSON_SQL.an_zscore(p)]],
    stat: 'z'
  },
  /* =================== DATA ANALYSIS, part 2 (A7–A12): compare, time, relation, join, clean =================== */
  {
    key: 'an_cross', no: 'A7', ch: 'analysis', kind: 'single', themes: 'analysis', stages: NO_ORDER,
    syntax: 'SELECT {group}, COUNT(*), ROUND(100.0 * COUNT({col}) / COUNT(*), 1) FROM {table} GROUP BY {group};',
    keywords: ['SELECT', 'COUNT(*)', 'COUNT()', 'SUM()', 'CASE WHEN', 'THEN', 'ELSE', 'END', 'ROUND()', 'FROM', 'GROUP BY', 'ORDER BY', 'DESC', 'AS', '()'],
    demo: { ds: 'kumo_orders', p: { w: 'rate' } },
    gen(ds, R, ctx, want) {
      const r = ds.roles, w = pickW(want, R, ['rate', 'pivot', 'share']);
      const p = { t: ds.table, w, g: r.g, opt: r.opt, v: r.v, k: '100.0', gb: r.g, sub: `(SELECT SUM(${r.v}) FROM ${ds.table})` };
      if (w === 'pivot') {
        const top = ctx.values(`SELECT ${r.opt}, COUNT(*) AS c FROM ${ds.table} WHERE ${r.opt} IS NOT NULL GROUP BY ${r.opt} ORDER BY c DESC, ${r.opt};`).map(x => x[0]);
        if (top.length < 2) return null;
        const two = R.pick([[0, 1], [0, 1], [1, 0]]).map(i => top[i]);
        Object.assign(p, { a1: two[0], a2: two[1], n1: alias(two[0]), n2: alias(two[1]) });
        return p;
      }
      const last = ctx.values(LESSON_SQL.an_cross(p)).map(x => x[x.length - 1]);
      return new Set(last).size === last.length ? p : null;   // no ties in the sorted column
    },
    descKey: p => `L.an_cross.desc_${p.w}`,
    sql: p => p.w === 'pivot'
      ? `SELECT ${p.g}, SUM(CASE WHEN ${p.opt} = ${lit(p.a1)} THEN 1 ELSE 0 END) AS ${p.n1}, SUM(CASE WHEN ${p.opt} = ${lit(p.a2)} THEN 1 ELSE 0 END) AS ${p.n2}, COUNT(*) AS total FROM ${p.t} GROUP BY ${p.gb} ORDER BY ${p.g};`
      : p.w === 'share'
        ? `SELECT ${p.g}, SUM(${p.v}) AS total_${p.v}, ROUND(100.0 * SUM(${p.v}) / ${p.sub}, 1) AS share_pct FROM ${p.t} GROUP BY ${p.g} ORDER BY share_pct DESC;`
        : `SELECT ${p.g}, COUNT(*) AS n, COUNT(${p.opt}) AS with_${p.opt}, ROUND(${p.k} * COUNT(${p.opt}) / COUNT(*), 1) AS pct_${p.opt} FROM ${p.t} GROUP BY ${p.g} ORDER BY pct_${p.opt} DESC;`,
    blanks: p => (p.w === 'pivot' ? ['gb'] : p.w === 'share' ? ['sub'] : ['k']),
    steps: p => p.w === 'pivot'
      ? [['step.from', `SELECT * FROM ${p.t} ORDER BY ${p.g};`], ['step.group', `SELECT ${p.g}, ${p.opt}, COUNT(*) AS n FROM ${p.t} GROUP BY ${p.g}, ${p.opt} ORDER BY ${p.g}, ${p.opt};`], ['step.case', LESSON_SQL.an_cross(p)]]
      : [['step.from', `SELECT * FROM ${p.t} ORDER BY ${p.g};`], ['step.group', p.w === 'share' ? `SELECT ${p.g}, SUM(${p.v}) AS total_${p.v} FROM ${p.t} GROUP BY ${p.g};` : `SELECT ${p.g}, COUNT(*) AS n, COUNT(${p.opt}) AS with_${p.opt} FROM ${p.t} GROUP BY ${p.g};`], ['step.calc', LESSON_SQL.an_cross(p)]],
    chart: p => (p.w === 'pivot' ? { type: 'bar', label: 0, value: [1, 2] } : { type: 'bar', label: 0, value: p.w === 'share' ? 2 : 3 }),
    stat: 'cross'
  },
  {
    key: 'an_trend', no: 'A8', ch: 'analysis', kind: 'single', themes: 'analysis', stages: NO_ORDER,
    syntax: "SELECT strftime('%Y-%m', {col}) AS month, SUM({num}) FROM {table} GROUP BY month ORDER BY month;",
    keywords: ['SELECT', 'strftime()', 'COUNT(*)', 'SUM()', 'AVG()', 'LAG()', 'OVER', 'ORDER BY', 'ROWS BETWEEN', 'PRECEDING', 'CURRENT ROW', 'ROUND()', 'FROM', 'GROUP BY', 'AS', '()'],
    demo: { ds: 'kumo_orders', p: { w: 'month' } },
    gen(ds, R, ctx, want) {
      const r = ds.roles, w = pickW(want, R, ['month', 'mom', 'ma']);
      const months = ctx.values(`SELECT COUNT(DISTINCT strftime('%Y-%m', ${r.dt})) FROM ${ds.table};`)[0][0];
      if (months < 12) return null;
      return { t: ds.table, w, dt: r.dt, v: r.v, sf: 'strftime', lag: 'LAG', pre: 2 };
    },
    descKey: p => `L.an_trend.desc_${p.w}`,
    sql: p => {
      const inner = `SELECT strftime('%Y-%m', ${p.dt}) AS month, SUM(${p.v}) AS total_${p.v} FROM ${p.t} GROUP BY month`;
      if (p.w === 'mom') return `SELECT month, total_${p.v}, total_${p.v} - ${p.lag}(total_${p.v}) OVER (ORDER BY month) AS diff FROM (${inner}) ORDER BY month;`;
      if (p.w === 'ma') return `SELECT month, total_${p.v}, ROUND(AVG(total_${p.v}) OVER (ORDER BY month ROWS BETWEEN ${p.pre} PRECEDING AND CURRENT ROW), 1) AS ma3 FROM (${inner}) ORDER BY month;`;
      return `SELECT ${p.sf}('%Y-%m', ${p.dt}) AS month, COUNT(*) AS n, SUM(${p.v}) AS total_${p.v} FROM ${p.t} GROUP BY month ORDER BY month;`;
    },
    blanks: p => (p.w === 'mom' ? ['lag'] : p.w === 'ma' ? ['pre'] : ['sf']),
    steps: p => p.w === 'month'
      ? [['step.from', `SELECT * FROM ${p.t};`], ['step.month', `SELECT ${p.dt}, strftime('%Y-%m', ${p.dt}) AS month, ${p.v} FROM ${p.t};`], ['step.group', LESSON_SQL.an_trend(p)]]
      : [['step.month', `SELECT strftime('%Y-%m', ${p.dt}) AS month, SUM(${p.v}) AS total_${p.v} FROM ${p.t} GROUP BY month ORDER BY month;`], ['step.window', LESSON_SQL.an_trend(p)]],
    chart: p => ({ type: 'line', label: 0, value: p.w === 'month' ? 2 : p.w === 'ma' ? [1, 2] : 1 }),
    stat: 'trend'
  },
  {
    key: 'an_corr', no: 'A9', ch: 'analysis', kind: 'single', themes: 'analysis', stages: NO_ORDER,
    syntax: 'SELECT SUM(({num} - m.mx) * ({col} - m.my)) / SQRT(SUM(({num} - m.mx) * ({num} - m.mx)) * SUM(({col} - m.my) * ({col} - m.my))) FROM {table}, (SELECT AVG({num}) AS mx, AVG({col}) AS my FROM {table}) AS m;',
    keywords: ['SELECT', 'COUNT(*)', 'SUM()', 'AVG()', 'SQRT()', 'ROUND()', 'FROM', 'JOIN', 'ON', 'GROUP BY', 'ORDER BY', 'AS', '()'],
    demo: { ds: 'kumo_orders', p: { w: 'r' } },
    gen(ds, R, ctx, want) {
      const r = ds.roles, w = pickW(want, R, ['r', 'r', 'group']);
      const p = { t: ds.table, w, g: r.g, v: r.v, v3: r.v3, sq: 'SQRT' };
      if (w === 'group') { const rs = ctx.values(LESSON_SQL.an_corr(p)).map(x => x[2]); if (new Set(rs).size !== rs.length) return null; }
      return p;
    },
    descKey: p => `L.an_corr.desc_${p.w}`,
    sql: p => {
      const dev = (a, b) => `SUM((${a} - m.m${a === p.v ? 'x' : 'y'}) * (${b} - m.m${b === p.v ? 'x' : 'y'}))`;
      const r = `ROUND(${dev(p.v, p.v3)} / ${p.sq}(${dev(p.v, p.v)} * ${dev(p.v3, p.v3)}), 3) AS r`;
      return p.w === 'group'
        ? `SELECT ${p.t}.${p.g}, COUNT(*) AS n, ${r} FROM ${p.t} JOIN (SELECT ${p.g}, AVG(${p.v}) AS mx, AVG(${p.v3}) AS my FROM ${p.t} GROUP BY ${p.g}) AS m ON ${p.t}.${p.g} = m.${p.g} GROUP BY ${p.t}.${p.g} ORDER BY r DESC;`
        : `SELECT COUNT(*) AS n, ${r} FROM ${p.t}, (SELECT AVG(${p.v}) AS mx, AVG(${p.v3}) AS my FROM ${p.t}) AS m;`;
    },
    blanks: ['sq'],
    steps: p => [['step.from', `SELECT ${p.v}, ${p.v3} FROM ${p.t};`], ['step.mean', p.w === 'group' ? `SELECT ${p.g}, AVG(${p.v}) AS mx, AVG(${p.v3}) AS my FROM ${p.t} GROUP BY ${p.g};` : `SELECT AVG(${p.v}) AS mx, AVG(${p.v3}) AS my FROM ${p.t};`], ['step.dev', `SELECT ${p.v}, ${p.v3}, (${p.v} - m.mx) * (${p.v3} - m.my) AS product FROM ${p.t}, (SELECT AVG(${p.v}) AS mx, AVG(${p.v3}) AS my FROM ${p.t}) AS m;`], ['step.agg', LESSON_SQL.an_corr(p)]],
    chart: p => (p.w === 'group' ? { type: 'bar', label: 0, value: 2 } : null),
    stat: 'corr'
  },
  {
    key: 'an_compare', no: 'A10', ch: 'analysis', kind: 'single', themes: 'analysis', stages: NO_ORDER,
    syntax: 'SELECT {group}, {col}, {num} FROM (SELECT {group}, {col}, {num}, ROW_NUMBER() OVER (PARTITION BY {group} ORDER BY {num} DESC) AS rn FROM {table}) WHERE rn = 1;',
    keywords: ['SELECT', 'CASE WHEN', 'IS NULL', 'THEN', 'ELSE', 'END', 'COUNT(*)', 'SUM()', 'AVG()', 'ROW_NUMBER()', 'OVER', 'PARTITION BY', 'ROUND()', 'FROM', 'WHERE', 'GROUP BY', 'ORDER BY', 'DESC', 'AS', '()'],
    demo: { ds: 'kumo_orders', p: { w: 'diff' } },
    gen(ds, R, ctx, want) {
      const r = ds.roles, w = pickW(want, R, ['diff', 'above', 'top1']);
      const p = { t: ds.table, w, g: r.g, id: r.id, v: r.v, opt: r.opt, isn: 'IS NULL', sub: `(SELECT AVG(${r.v}) FROM ${ds.table})`, pb: 'PARTITION BY' };
      if (w === 'above') { const x = ctx.values(LESSON_SQL.an_compare(p)).map(y => y[2]); if (new Set(x).size !== x.length) return null; }
      if (w === 'top1') {   // one largest value in every group
        const t = ctx.values(`SELECT ${r.g}, COUNT(*) FROM ${ds.table} AS a WHERE ${r.v} = (SELECT MAX(${r.v}) FROM ${ds.table} AS b WHERE b.${r.g} = a.${r.g}) GROUP BY ${r.g};`);
        if (t.some(x => x[1] > 1)) return null;
      }
      return p;
    },
    descKey: p => `L.an_compare.desc_${p.w}`,
    sql: p => p.w === 'top1'
      ? `SELECT ${p.g}, ${p.id}, ${p.v} FROM (SELECT ${p.g}, ${p.id}, ${p.v}, ROW_NUMBER() OVER (${p.pb} ${p.g} ORDER BY ${p.v} DESC) AS rn FROM ${p.t}) WHERE rn = 1 ORDER BY ${p.g};`
      : p.w === 'above'
        ? `SELECT ${p.g}, COUNT(*) AS n, ROUND(100.0 * SUM(CASE WHEN ${p.v} > ${p.sub} THEN 1 ELSE 0 END) / COUNT(*), 1) AS pct_above FROM ${p.t} GROUP BY ${p.g} ORDER BY pct_above DESC;`
        : `SELECT CASE WHEN ${p.opt} ${p.isn} THEN 'no' ELSE 'yes' END AS has_${p.opt}, COUNT(*) AS n, ROUND(AVG(${p.v}), 1) AS mean_${p.v} FROM ${p.t} GROUP BY has_${p.opt} ORDER BY has_${p.opt};`,
    blanks: p => (p.w === 'top1' ? ['pb'] : p.w === 'above' ? ['sub'] : ['isn']),
    steps: p => p.w === 'top1'
      ? [['step.from', `SELECT ${p.g}, ${p.id}, ${p.v} FROM ${p.t} ORDER BY ${p.g}, ${p.v} DESC;`], ['step.window', `SELECT ${p.g}, ${p.id}, ${p.v}, ROW_NUMBER() OVER (PARTITION BY ${p.g} ORDER BY ${p.v} DESC) AS rn FROM ${p.t} ORDER BY ${p.g}, rn;`], ['step.where', LESSON_SQL.an_compare(p)]]
      : p.w === 'above'
        ? [['step.sub', `SELECT AVG(${p.v}) FROM ${p.t};`], ['step.case', `SELECT ${p.g}, ${p.v}, CASE WHEN ${p.v} > ${p.sub} THEN 1 ELSE 0 END AS above FROM ${p.t};`], ['step.group', LESSON_SQL.an_compare(p)]]
        : [['step.from', `SELECT ${p.id}, ${p.opt}, ${p.v} FROM ${p.t};`], ['step.case', `SELECT ${p.id}, ${p.opt}, CASE WHEN ${p.opt} IS NULL THEN 'no' ELSE 'yes' END AS has_${p.opt}, ${p.v} FROM ${p.t};`], ['step.group', LESSON_SQL.an_compare(p)]],
    chart: p => ({ type: 'bar', label: 0, value: 2 }),
    stat: 'compare'
  },
  {
    key: 'an_join', no: 'A11', ch: 'analysis', kind: 'single', themes: 'analysis', stages: NO_ORDER,
    syntax: 'SELECT {group}, COUNT(*), SUM({num}) FROM {table} INNER JOIN {table} ON {key} = {key} GROUP BY {group};',
    keywords: ['SELECT', 'COUNT(*)', 'SUM()', 'AVG()', 'ROUND()', 'FROM', 'INNER JOIN', 'LEFT JOIN', 'ON', 'WHERE', 'IS NULL', 'GROUP BY', 'ORDER BY', 'DESC', 'LIMIT', 'AS', '()'],
    demo: { ds: 'kumo_orders', p: { w: 'plan' } },
    gen(ds, R, ctx, want) {
      const r = ds.roles, pp = ALL_PEOPLE[ds.people], w = pickW(want, R, ['plan', 'best', 'none']);
      if (!pp) return null;
      const q = pp.roles;
      const p = { t: ds.table, t2: pp.table, w, id: r.id, name: r.name, v: r.v, pg: q.g, key: q.key, jk: q.key };
      const res = ctx.values(LESSON_SQL.an_join(p));
      if (!res.length) return null;
      const sorted = res.map(x => x[x.length - 1]);
      if (w === 'best') { const all = ctx.values(LESSON_SQL.an_join(p).replace(/ LIMIT 5;$/, ';')).map(x => x[3]); if (all.length > 5 && all[4] === all[5]) return null; }
      else if (w === 'plan' && new Set(sorted).size !== sorted.length) return null;
      return p;
    },
    descKey: p => `L.an_join.desc_${p.w}`,
    sql: p => p.w === 'none'
      ? `SELECT ${p.t2}.${p.pg}, COUNT(*) AS n FROM ${p.t2} LEFT JOIN ${p.t} ON ${p.t2}.${p.jk} = ${p.t}.${p.name} WHERE ${p.t}.${p.id} IS NULL GROUP BY ${p.t2}.${p.pg} ORDER BY ${p.t2}.${p.pg};`
      : p.w === 'best'
        ? `SELECT ${p.t}.${p.name}, ${p.t2}.${p.pg}, COUNT(*) AS n, SUM(${p.t}.${p.v}) AS total_${p.v} FROM ${p.t} INNER JOIN ${p.t2} ON ${p.t}.${p.name} = ${p.t2}.${p.jk} GROUP BY ${p.t}.${p.name}, ${p.t2}.${p.pg} ORDER BY total_${p.v} DESC LIMIT 5;`
        : `SELECT ${p.t2}.${p.pg}, COUNT(*) AS n, SUM(${p.t}.${p.v}) AS total_${p.v}, ROUND(AVG(${p.t}.${p.v}), 1) AS mean_${p.v} FROM ${p.t} INNER JOIN ${p.t2} ON ${p.t}.${p.name} = ${p.t2}.${p.jk} GROUP BY ${p.t2}.${p.pg} ORDER BY total_${p.v} DESC;`,
    blanks: ['jk'],
    steps: p => p.w === 'none'
      ? [['step.from', `SELECT * FROM ${p.t2};`], ['step.join_left', `SELECT ${p.t2}.${p.key}, ${p.t2}.${p.pg}, ${p.t}.${p.id} FROM ${p.t2} LEFT JOIN ${p.t} ON ${p.t2}.${p.key} = ${p.t}.${p.name};`], ['step.where', `SELECT ${p.t2}.${p.key}, ${p.t2}.${p.pg} FROM ${p.t2} LEFT JOIN ${p.t} ON ${p.t2}.${p.key} = ${p.t}.${p.name} WHERE ${p.t}.${p.id} IS NULL;`], ['step.group', LESSON_SQL.an_join(p)]]
      : [['step.from', `SELECT * FROM ${p.t2};`], ['step.join_inner', `SELECT ${p.t}.${p.id}, ${p.t}.${p.name}, ${p.t2}.${p.pg}, ${p.t}.${p.v} FROM ${p.t} INNER JOIN ${p.t2} ON ${p.t}.${p.name} = ${p.t2}.${p.key};`], ['step.group', LESSON_SQL.an_join(p)]],
    chart: p => ({ type: 'bar', label: 0, value: p.w === 'none' ? 1 : p.w === 'best' ? 3 : 2 }),
    stat: 'join'
  },
  {
    key: 'an_clean', no: 'A12', ch: 'analysis', kind: 'single', themes: 'analysis', stages: NO_ORDER,
    syntax: "SELECT CASE WHEN {num} < {value} THEN '...' WHEN {num} < {value} THEN '...' ELSE '...' END AS band, COUNT(*) FROM {table} GROUP BY band;",
    keywords: ['SELECT', 'CASE WHEN', 'THEN', 'ELSE', 'END', 'LOWER()', 'TRIM()', 'COALESCE()', 'COUNT(*)', 'FROM', 'GROUP BY', 'ORDER BY', 'DESC', 'AS', '()', '<'],
    demo: { ds: 'kumo_orders', p: { w: 'clean' } },
    gen(ds, R, ctx, want) {
      const r = ds.roles, pp = ALL_PEOPLE[ds.people], w = pickW(want, R, ['band', 'clean', 'fill']);
      if (!pp) return null;
      const q = pp.roles;
      let p;
      if (w === 'fill') p = { t: ds.table, w, opt: r.opt, co: 'COALESCE' };
      else if (w === 'clean') p = { t: pp.table, w, pref: q.pref, tr: 'TRIM' };
      else {   // three bands of about the same size, cut at round numbers
        const a = colVals(pp, q.a).slice().sort((x, y) => x - y), n = a.length;
        const step = a[n - 1] >= 100 ? 50 : a[n - 1] >= 40 ? 10 : 5;
        const c1 = Math.max(step, Math.round(a[Math.floor(n / 3)] / step) * step), c2 = Math.max(c1 + step, Math.round(a[Math.floor(2 * n / 3)] / step) * step);
        p = { t: pp.table, w, a: q.a, c1, c2, l1: `1: < ${c1}`, l2: `2: ${c1}-${c2 - 1}`, l3: `3: ${c2}+` };
      }
      const last = ctx.values(LESSON_SQL.an_clean(p)).map(x => x[x.length - 1]);
      if (w !== 'band' && new Set(last).size !== last.length) return null;   // sorted by the count: no ties
      if (w === 'band' && last.length !== 3) return null;
      return p;
    },
    descKey: p => `L.an_clean.desc_${p.w}`,
    sql: p => p.w === 'fill'
      ? `SELECT ${p.co}(${p.opt}, '(none)') AS ${p.opt}_filled, COUNT(*) AS n FROM ${p.t} GROUP BY ${p.opt}_filled ORDER BY n DESC;`
      : p.w === 'clean'
        ? `SELECT LOWER(${p.tr}(${p.pref})) AS ${p.pref}_clean, COUNT(*) AS n FROM ${p.t} GROUP BY ${p.pref}_clean ORDER BY n DESC;`
        : `SELECT CASE WHEN ${p.a} < ${p.c1} THEN ${lit(p.l1)} WHEN ${p.a} < ${p.c2} THEN ${lit(p.l2)} ELSE ${lit(p.l3)} END AS band, COUNT(*) AS n FROM ${p.t} GROUP BY band ORDER BY band;`,
    blanks: p => (p.w === 'fill' ? ['co'] : p.w === 'clean' ? ['tr'] : ['c2']),
    steps: p => p.w === 'fill'
      ? [['step.group', `SELECT ${p.opt}, COUNT(*) AS n FROM ${p.t} GROUP BY ${p.opt} ORDER BY n DESC;`], ['step.coalesce', LESSON_SQL.an_clean(p)]]
      : p.w === 'clean'
        ? [['step.group', `SELECT ${p.pref}, COUNT(*) AS n FROM ${p.t} GROUP BY ${p.pref} ORDER BY ${p.pref};`], ['step.clean', `SELECT ${p.pref}, LOWER(TRIM(${p.pref})) AS ${p.pref}_clean FROM ${p.t};`], ['step.group', LESSON_SQL.an_clean(p)]]
        : [['step.from', `SELECT * FROM ${p.t} ORDER BY ${p.a};`], ['step.case', `SELECT ${p.a}, CASE WHEN ${p.a} < ${p.c1} THEN ${lit(p.l1)} WHEN ${p.a} < ${p.c2} THEN ${lit(p.l2)} ELSE ${lit(p.l3)} END AS band FROM ${p.t};`], ['step.group', LESSON_SQL.an_clean(p)]],
    chart: p => ({ type: 'bar', label: 0, value: 1 }),
    stat: 'clean'
  },
  /* =================== A13: reading results (choose the right reading) =================== */
  {
    key: 'an_read', no: 'A13', ch: 'analysis', kind: 'quiz', themes: 'analysis',
    stages: ['demo', 'quiz', 'quiz', 'quiz', 'quiz', 'quiz'],
    syntax: '',
    keywords: [],
    demo: { ds: 'kumo_orders', p: { q: 'center' } },
    gen(ds, R, ctx, want) {
      const r = ds.roles, q = (want && want.q) || R.pick(['center', 'corr', 'cause', 'share', 'trend', 'outlier']);
      const base = { t: ds.table, q, g: r.g, v: r.v, v3: r.v3, opt: r.opt, dt: r.dt, id: r.id };
      if (q === 'center') {
        const p = Object.assign(base, { k: (ds.rows.length - 1) / 2 });
        const [mean, med] = ctx.values(LESSON_SQL.an_read(p))[0];
        const gap = Math.abs(mean - med) / Math.abs(med);
        if (gap > 0.03 && gap < 0.06) return null;   // clearly the same, or clearly apart
        return Object.assign(p, { choices: ['mean', 'median', 'same'], ans: gap <= 0.03 ? 'same' : 'median' });
      }
      if (q === 'corr') {
        const rows = ctx.values(LESSON_SQL.an_corr({ t: ds.table, w: 'group', g: r.g, v: r.v, v3: r.v3, sq: 'SQRT' }));
        const cat = x => (Math.abs(x) >= 0.7 ? 'strong' : Math.abs(x) >= 0.4 ? 'moderate' : Math.abs(x) >= 0.2 ? 'weak' : 'none');
        const near = x => [0.2, 0.4, 0.7].some(b => Math.abs(Math.abs(x) - b) < 0.03);
        const ok = rows.filter(x => !near(x[2]));
        if (!ok.length) return null;
        const pick = R.pick(ok);
        return Object.assign(base, { x: pick[0], choices: ['strong', 'moderate', 'weak', 'none'], ans: cat(pick[2]) });
      }
      if (q === 'cause') {
        const rv = ctx.values(LESSON_SQL.an_corr({ t: ds.table, w: 'r', g: r.g, v: r.v, v3: r.v3, sq: 'SQRT' }))[0][1];
        if (Math.abs(rv) < 0.4) return null;
        return Object.assign(base, { choices: R.shuffle(['tend', 'cause', 'noRel']), ans: 'tend' });
      }
      if (q === 'share') {
        const rows = ctx.values(LESSON_SQL.an_cross({ t: ds.table, w: 'rate', g: r.g, opt: r.opt, v: r.v, k: '100.0' }));
        const most = rows.slice().sort((a, b) => b[2] - a[2])[0][0];
        if (most === rows[0][0] || rows[0][3] === rows[1][3]) return null;   // the count and the share must point to different groups
        return Object.assign(base, { choices: rows.map(x => x[0]).sort(), raw: true, ans: rows[0][0] });
      }
      if (q === 'trend') {
        const rows = ctx.values(LESSON_SQL.an_trend({ t: ds.table, w: 'mom', dt: r.dt, v: r.v, lag: 'LAG' })).filter(x => x[2] !== null);
        const best = rows.slice().sort((a, b) => b[2] - a[2]), top = rows.slice().sort((a, b) => b[1] - a[1])[0][0];
        if (best[0][2] === best[1][2] || top === best[0][0]) return null;
        const others = R.shuffle(rows.map(x => x[0]).filter(m => m !== best[0][0] && m !== top)).slice(0, 2);
        return Object.assign(base, { choices: [best[0][0], top, ...others].sort(), raw: true, ans: best[0][0] });
      }
      // outlier: how many of the 5 largest z-scores are 3 or more
      const [m, sd] = ctx.values(`SELECT ROUND(AVG(${r.v}), 1), ROUND(SQRT((SUM(${r.v} * ${r.v}) - 1.0 * SUM(${r.v}) * SUM(${r.v}) / COUNT(*)) / (COUNT(*) - 1)), 1) FROM ${ds.table};`)[0];
      const p = Object.assign(base, { q: 'outlier', w: 'top', m: Number(m).toFixed(1), s: Number(sd).toFixed(1), ab: 'ABS' });
      const z = ctx.values(LESSON_SQL.an_zscore(p)).map(x => x[2]);
      if (z.some(x => Math.abs(x - 3) < 0.05)) return null;
      return Object.assign(p, { choices: ['0', '1', '2', '3', '4', '5'], raw: true, ans: String(z.filter(x => x >= 3).length) });
    },
    descKey: p => `L.an_read.q_${p.q}`,
    sql: p => p.q === 'center' ? `SELECT ROUND(AVG(${p.v}), 1) AS mean_${p.v}, (SELECT ${p.v} FROM ${p.t} ORDER BY ${p.v} LIMIT 1 OFFSET ${p.k}) AS median_${p.v}, MAX(${p.v}) AS max_${p.v} FROM ${p.t};`
      : p.q === 'corr' ? LESSON_SQL.an_corr({ t: p.t, w: 'group', g: p.g, v: p.v, v3: p.v3, sq: 'SQRT' })
      : p.q === 'cause' ? LESSON_SQL.an_corr({ t: p.t, w: 'r', g: p.g, v: p.v, v3: p.v3, sq: 'SQRT' })
      : p.q === 'share' ? LESSON_SQL.an_cross({ t: p.t, w: 'rate', g: p.g, opt: p.opt, v: p.v, k: '100.0' })
      : p.q === 'trend' ? LESSON_SQL.an_trend({ t: p.t, w: 'mom', dt: p.dt, v: p.v, lag: 'LAG' })
      : LESSON_SQL.an_zscore(p),
    chart: p => (p.q === 'share' ? { type: 'bar', label: 0, value: 3 } : p.q === 'trend' ? { type: 'line', label: 0, value: 1 } : p.q === 'corr' ? { type: 'bar', label: 0, value: 2 } : null),
    blanks: [],
    stat: 'read'
  },

  /* =================== A14: a small project (the same data, step by step, to one decision) =================== */
  {
    key: 'an_case', no: 'A14', ch: 'analysis', kind: 'single', themes: 'analysis', noTest: true,
    stages: ['demo', 'write', 'write', 'write', 'write', 'quiz'],
    syntax: 'SELECT {group}, SUM(CASE WHEN {cond} THEN {num} ELSE 0 END) FROM {table} GROUP BY {group};',
    keywords: ['SELECT', 'COUNT(*)', 'COUNT()', 'SUM()', 'AVG()', 'ROUND()', 'CASE WHEN', 'THEN', 'ELSE', 'END', 'IS NULL', 'IS NOT NULL', 'FROM', 'INNER JOIN', 'ON', 'GROUP BY', 'ORDER BY', 'DESC', 'AS', '()', '<', '>='],
    demo: { ds: 'kumo_orders', p: { w: 'overview' } },
    fixed: [
      { w: 'overview', t: 'kumo_orders' },
      { w: 'coupon', t: 'kumo_orders' },
      { w: 'half', t: 'kumo_orders' },
      { w: 'effect', t: 'kumo_orders' },
      { w: 'members', t: 'kumo_orders', t2: 'kumo_accounts' },
      { w: 'decide', t: 'kumo_orders', raw: true, choices: ['Online', 'Sakae', 'Shibuya', 'Umeda'] }
    ],
    gen() { return null; },
    descKey: p => `L.an_case.desc_${p.w}`,
    sql: p => ({
      overview: 'SELECT store, COUNT(*) AS n, SUM(amount) AS total_amount, ROUND(AVG(amount), 1) AS mean_amount FROM kumo_orders GROUP BY store ORDER BY total_amount DESC;',
      coupon: 'SELECT store, COUNT(*) AS n, ROUND(100.0 * COUNT(coupon) / COUNT(*), 1) AS pct_coupon FROM kumo_orders GROUP BY store ORDER BY pct_coupon;',
      half: "SELECT store, SUM(CASE WHEN order_date < '2025-07-01' THEN amount ELSE 0 END) AS first_half, SUM(CASE WHEN order_date >= '2025-07-01' THEN amount ELSE 0 END) AS second_half FROM kumo_orders GROUP BY store ORDER BY store;",
      effect: 'SELECT store, ROUND(AVG(CASE WHEN coupon IS NOT NULL THEN amount END), 1) AS with_coupon, ROUND(AVG(CASE WHEN coupon IS NULL THEN amount END), 1) AS without_coupon FROM kumo_orders GROUP BY store ORDER BY store;',
      members: "SELECT kumo_orders.store, COUNT(*) AS n, ROUND(100.0 * SUM(CASE WHEN kumo_accounts.plan = 'Regular' THEN 1 ELSE 0 END) / COUNT(*), 1) AS pct_regular FROM kumo_orders INNER JOIN kumo_accounts ON kumo_orders.customer_id = kumo_accounts.customer_id GROUP BY kumo_orders.store ORDER BY pct_regular DESC;",
      decide: "SELECT store, ROUND(100.0 * COUNT(coupon) / COUNT(*), 1) AS pct_coupon, SUM(CASE WHEN order_date >= '2025-07-01' THEN amount ELSE 0 END) - SUM(CASE WHEN order_date < '2025-07-01' THEN amount ELSE 0 END) AS growth FROM kumo_orders GROUP BY store ORDER BY store;"
    })[p.w],
    /* the answer of the last step: of the stores whose sales grew in the second half, the one with the lowest coupon use */
    answerOf(rows) { const grew = rows.filter(x => x[2] > 0); return (grew.length ? grew : rows).slice().sort((a, b) => a[1] - b[1])[0][0]; },
    blanks: [],
    steps: p => [['step.from', `SELECT * FROM ${p.t};`], ['step.group', ({ overview: 'SELECT store, COUNT(*) AS n FROM kumo_orders GROUP BY store;', coupon: 'SELECT store, COUNT(*) AS n, COUNT(coupon) AS with_coupon FROM kumo_orders GROUP BY store;', half: "SELECT store, order_date, amount, CASE WHEN order_date < '2025-07-01' THEN 'first' ELSE 'second' END AS half FROM kumo_orders;", effect: "SELECT store, coupon, amount FROM kumo_orders ORDER BY store;", members: 'SELECT kumo_orders.store, kumo_accounts.plan FROM kumo_orders INNER JOIN kumo_accounts ON kumo_orders.customer_id = kumo_accounts.customer_id;', decide: 'SELECT store FROM kumo_orders GROUP BY store;' })[p.w]]],
    chart: p => ({ overview: { type: 'bar', label: 0, value: 2 }, coupon: { type: 'bar', label: 0, value: 2 }, half: { type: 'bar', label: 0, value: [1, 2] }, effect: { type: 'bar', label: 0, value: [1, 2] }, members: { type: 'bar', label: 0, value: 2 }, decide: { type: 'bar', label: 0, value: 1 } })[p.w],
    stat: 'case'
  }
];

/* =========================================================
 * Difficulty (難易度) of the lessons outside data analysis: Lv 1 基本 · 2 標準 · 3 発展.
 * Two things make a problem harder:
 *   the variant of the lesson's own SQL (variantOf: = / > / <>, AND / OR / NOT, one key / two keys to sort …)
 *   more columns to get (MORE_COLS lessons): Lv 2 one more, Lv 3 two more (p.more, added to the SELECT list,
 *   and to the problem text as "also get …")
 * Lv L asks for the variant min(L, its highest) and L − 1 more columns; a lesson with neither has only Lv 1.
 * ========================================================= */
export const BANDS = [1, 2, 3];   // 基本 · 標準 · 発展: a part of each lesson's levels (for a test of many lessons)
export const MORE_COLS = new Set(['select', 'alias', 'where', 'andor', 'like', 'orderby', 'limit',   // (Lesson 8's tables have no column to spare)
  'aggfn', 'groupby', 'having', 'wherehaving',            // more aggregates: AVG(…), MAX(…) …
  'innercols', 'innerwhere', 'antijoin', 'leftorder']);   // more columns of the joined tables: table.column
export const MORE_AGG = new Set(['aggfn', 'groupby', 'having', 'wherehaving']);
const strip = sql => String(sql).replace(/'(?:[^']|'')*'/g, "''");
const CMP = /WHERE \S+ (>=|<=|>|<) /;
/** the variants of a lesson's own SQL, easiest first: a test of the SQL, and a short label (SQL, the same in every language) */
const VARIANTS = {
  where: [['= 100', s => / = \d/.test(s) && !/<>/.test(strip(s))], ["= 'abc'", s => / = '/.test(s)], ['> < >= <=', s => CMP.test(strip(s))], ['<>', s => /<>/.test(strip(s))]],
  andor: [['AND', s => /\bAND\b/.test(strip(s)) && !/\b(OR|NOT)\b/.test(strip(s))], ['OR', s => /\bOR\b/.test(strip(s)) && !/\bNOT\b/.test(strip(s))], ['NOT', s => /\bNOT\b/.test(strip(s))]],
  between: [['BETWEEN', s => /BETWEEN/.test(s)], ['IN (…)', s => /\bIN \(/.test(strip(s))]],
  null: [['IS NULL', s => !/IS NOT NULL/.test(s)], ['IS NOT NULL', s => /IS NOT NULL/.test(s)]],
  orderby: [['ASC', s => !/ORDER BY [^;]*,/.test(s) && !/\bDESC\b/.test(s)], ['DESC', s => !/ORDER BY [^;]*,/.test(s) && /\bDESC\b/.test(s)], ['ORDER BY a, b', s => /ORDER BY [^;]*,/.test(s)]],
  distinct: [['ASC', s => !/\bDESC\b/.test(s)], ['DESC', s => /\bDESC\b/.test(s)]],
  limit: [['LIMIT n', s => !/\bOFFSET\b/.test(s)], ['LIMIT n OFFSET k', s => /\bOFFSET\b/.test(s)]],
  insert: [['(a, b, c, d)', s => (/\(([^)]*)\) VALUES/.exec(s) || ['', ''])[1].split(',').length <= 4], ['(a, b, c, d, e, f)', s => (/\(([^)]*)\) VALUES/.exec(s) || ['', ''])[1].split(',').length > 4]],
  update: [['SET a = 1', s => !/SET \w+ = \w+ [-+*\/]/.test(strip(s))], ['SET a = a + 1', s => /SET \w+ = \w+ [-+*\/]/.test(strip(s))]],
  delete: [['WHERE a = 100', s => / = \d/.test(s)], ["WHERE a = 'abc'", s => / = '/.test(s)], ['WHERE a > 100', s => CMP.test(strip(s))]],
  alias: [['a * 10 AS x', s => !/SELECT \w+, [a-z_]+ [-+*\/] [a-z_]+ AS/.test(strip(s))], ['a * b AS x', s => /SELECT \w+, [a-z_]+ [-+*\/] [a-z_]+ AS/.test(strip(s))]],
  // Lessons 19–28, 35, 36 (2026-11): the kinds of SQL each one already makes, easiest first
  case: [['CASE WHEN … ELSE', s => !/WHEN[\s\S]*WHEN/.test(s)], ['CASE WHEN … WHEN … ELSE', s => /WHEN[\s\S]*WHEN/.test(s)]],
  calc: [['ROUND(a * 1.1)', s => !/\//.test(strip(s)) && !/AVG\(/.test(s)], ['ROUND(a * 1.0 / b, 2)', s => /\//.test(strip(s))], ['ROUND(AVG(a))', s => /AVG\(/.test(s)]],
  coalesce: [["COALESCE(a, 'x')", s => /COALESCE\(/.test(s)], ['COUNT(*) · COUNT(a)', s => !/COALESCE\(/.test(s)]],
  strfn: [['UPPER(a)', s => /UPPER\(/.test(s)], ['SUBSTR(a, 1, 3)', s => /SUBSTR\(/.test(s)], ["a || ' / ' || b", s => /\|\|/.test(s)], ['WHERE LENGTH(a)', s => /LENGTH\(/.test(s)]],
  dates: [["BETWEEN '…' AND '…'", s => /BETWEEN/.test(s)], ["date(a, '+10 days')", s => /\bdate\(/.test(s)], ["strftime('%m', a)", s => /strftime\(/.test(s)]],
  sub1: [['= (SELECT MAX / MIN)', s => / = \(SELECT/.test(s)], ['> < (SELECT AVG)', s => /[<>]=? \(SELECT/.test(s)]],
  subin: [['IN (SELECT …)', s => !/NOT IN/.test(s)], ['NOT IN (SELECT …)', s => /NOT IN/.test(s)]],
  subfrom: [['MAX / MIN (…)', s => /^\s*SELECT (MAX|MIN)\(/.test(s)], ['AVG (…)', s => /^\s*SELECT AVG\(/.test(s)]],
  with: [['WITH … WHERE', s => !/\) SELECT[\s\S]*GROUP BY/.test(s)], ['WITH … GROUP BY', s => /\) SELECT[\s\S]*GROUP BY/.test(s)]],
  window: [['RANK() OVER (ORDER BY)', s => /RANK\(\) OVER \(ORDER/.test(s)], ['SUM() OVER (ORDER BY)', s => /SUM\(\w+\) OVER/.test(s)], ['AVG() OVER (PARTITION BY)', s => /AVG\(\w+\) OVER \(PARTITION/.test(s)], ['RANK() OVER (PARTITION BY … ORDER BY)', s => /RANK\(\) OVER \(PARTITION/.test(s)]],
  join3: [['CROSS JOIN', s => /CROSS JOIN/.test(s)], ['a JOIN a', s => /FROM (\w+) \w+ JOIN \1 /.test(s)], ['a LEFT JOIN a', s => /FROM (\w+) \w+ LEFT JOIN \1 /.test(s)], ['a JOIN b JOIN c', s => /JOIN[\s\S]*JOIN/.test(s) && !/WHERE/.test(s)], ['a JOIN b JOIN c WHERE', s => /JOIN[\s\S]*JOIN[\s\S]*WHERE/.test(s)]],
  setops: [['UNION', s => /\bUNION\b/.test(s)], ['INTERSECT', s => /\bINTERSECT\b/.test(s)], ['EXCEPT', s => /\bEXCEPT\b/.test(s)]]
};
/** the variant of a problem's SQL (1 = the easiest; 1 for a lesson without variants) */
export const variantOf = (key, sql) => { const vs = VARIANTS[key]; if (!vs) return 1; const i = vs.findIndex(([, test]) => test(sql)); return i < 0 ? 0 : i + 1; };
/** at most this many more columns (the tables of these lessons have few, or more to spare) */
const MAX_MORE = { antijoin: 1, innerwhere: 1, select: 3 };
const maxMore = key => (MORE_COLS.has(key) ? (MAX_MORE[key] !== undefined ? MAX_MORE[key] : 2) : 0);
/**
 * The levels of a lesson, easiest first: every pair (variant, more columns), ordered by
 * how far each is from the easiest (variant − 1 + more), then the harder SQL before more columns.
 * e.g. WHERE: = 100 · = 100 +1 · = 'abc' · = 100 +2 · = 'abc' +1 · > < … · …  · <> +2 (12 levels)
 */
const LEVEL_CACHE = new Map();
function levelList(key) {
  if (LEVEL_CACHE.has(key)) return LEVEL_CACHE.get(key);
  const l = LESSONS.find(x => x.key === key), out = [];
  if (l && l.ch !== 'analysis' && l.kind !== 'quiz' && !l.fixed) {
    const V = (VARIANTS[key] || [null]).length, M = maxMore(key);
    for (let v = 1; v <= V; v++) for (let m = 0; m <= M; m++) out.push({ v, more: m });
    out.sort((a, b) => (a.v + a.more) - (b.v + b.more) || a.more - b.more);
  }
  LEVEL_CACHE.set(key, out);
  return out;
}
/** the levels a lesson has: [1, 2, … n] */
export const levelsOf = key => levelList(key).map((x, i) => i + 1);
/** what Lv L asks of a lesson: { v: the variant, more: columns to add }, or null */
export const levelSpec = (key, L) => levelList(key)[L - 1] || null;
/** what a level means, for the eyes: { sql: the variant's label or null, more: columns added, agg: they are aggregates } */
export function levelInfo(key, L) {
  const x = levelSpec(key, L); if (!x) return null;
  return { sql: VARIANTS[key] ? VARIANTS[key][x.v - 1][0] : null, more: x.more, agg: MORE_AGG.has(key) };
}
/** a band (基本 1 · 標準 2 · 発展 3) as one of the lesson's levels: the first, the middle, the last */
export function bandLevel(key, band) {
  const n = levelList(key).length; if (!n || !band) return 0;
  return band === 1 ? 1 : band === 2 ? Math.ceil((n + 1) / 2) : n;
}
/** the SQL with more columns at the end of the SELECT list */
export const addCols = (sql, more) => String(sql).replace(/^(\s*SELECT\s+(?:DISTINCT\s+)?)([\s\S]*?)(\s+FROM\s)/i, (m, a, list, b) => `${a}${list}, ${more.join(', ')}${b}`);
LESSONS.filter(l => MORE_COLS.has(l.key)).forEach(l => { const own = l.sql; l.sql = p => (p.more && p.more.length ? addCols(own(p), p.more) : own(p)); });

/** themes where Lesson 6 asks for IN (…) instead of BETWEEN */
const IN_THEMES = new Set(['menu', 'hotels', 'courses']);
/** the answer SQL of a lesson by key (used inside steps) */
const LESSON_SQL = Object.fromEntries(LESSONS.map(l => [l.key, l.sql]));
