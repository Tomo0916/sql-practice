/* =========================================================
 * engine.js — problem generation, safe SQL execution, grading,
 *             fill-in-the-blank and clause-ordering builders, paper tests.
 * Pure logic: no DOM, no language. Runs in the browser and in Node (tools-next/check.mjs).
 * ========================================================= */
import { ALL_TABLES, SINGLE_DATASETS, NULL_DATASETS, JOIN_DATASETS, ANALYSIS_THEMES, DATE_DATASETS, JOIN3_DATASETS, datasetSQL } from './datasets.js';
import { LESSONS, BLANK, levelSpec, variantOf, MORE_AGG, bandLevel } from './lessons.js';

export const LESSON_BY_KEY = {};
LESSONS.forEach((l, i) => { l.index = i; LESSON_BY_KEY[l.key] = l; });

/** Stage of each problem in a lesson (index 0 is the fixed example). A lesson may set its own `stages`. */
export const STAGES = ['demo', 'fill', 'order', 'order', 'write', 'write'];   // order 1 = clauses, order 2 = one or two words
export const PRACTICE_COUNT = STAGES.length - 1;
export const stagesOf = lesson => lesson.stages || STAGES;

/* ---------- a class's own problem format ----------
 * { demo: true|false, fill, order1, order2, write } = how many problems of each kind per lesson
 * (order1 = clause pieces, order2 = one or two words). null = the lesson's usual set.
 * dif: the difficulty of the practice problems: 0 = any (as before), 1 基本 · 2 標準 · 3 発展, 4 = step by step (基本 → 発展 within the lesson). */
export const FORMAT_KEYS = ['fill', 'order1', 'order2', 'write'];
export const FORMAT_MAX = 5;
export const STANDARD_FORMAT = { demo: true, fill: 1, order1: 1, order2: 1, write: 2 };
export function normFormat(f) {
  if (!f || typeof f !== 'object') return null;
  const o = { demo: f.demo !== false };
  FORMAT_KEYS.forEach(k => { o[k] = Math.max(0, Math.min(FORMAT_MAX, parseInt(f[k], 10) || 0)); });
  if (!o.demo && FORMAT_KEYS.every(k => !o[k])) o.write = 1;   // never an empty lesson
  const dif = parseInt(f.dif, 10); if (dif >= 1 && dif <= 4) o.dif = dif;
  return FORMAT_KEYS.every(k => o[k] === STANDARD_FORMAT[k]) && o.demo && !o.dif ? null : o;   // the usual set is stored as null
}
/** short text form of a format ("101021"), used in cache keys and links */
export function formatKey(f) { f = normFormat(f); return f ? (f.demo ? '1' : '0') + FORMAT_KEYS.map(k => f[k]).join('') + (f.dif ? f.dif : '') : ''; }
export function formatFromKey(k) { return /^[01][0-5]{4}[1-4]?$/.test(k || '') ? normFormat({ demo: k[0] === '1', fill: +k[1], order1: +k[2], order2: +k[3], write: +k[4], dif: +k[5] || 0 }) : null; }
/** the difficulty band of the j-th of n practice problems for a format's dif (0 = any) */
export const bandOf = (dif, j, n) => (!dif ? 0 : dif <= 3 ? dif : Math.min(3, 1 + Math.floor((j * 3) / Math.max(1, n))));
/**
 * The kinds of problem of a lesson, in order: demo · fill · order1 · order2 · write · quiz.
 * Lesson 0 has questions only; lessons without ordering (Lesson 2, data analysis) get writing problems instead.
 */
export function stagesFor(lesson, fmt) {
  const own = stagesOf(lesson);
  const f = normFormat(fmt);
  if (!f) { let n = 0; return own.map(s => (s === 'order' ? 'order' + Math.min(2, ++n) : s)); }
  const out = f.demo ? ['demo'] : [];
  const rep = (s, n) => { for (let i = 0; i < n; i++) out.push(s); };
  const total = f.fill + f.order1 + f.order2 + f.write;
  if (lesson.kind === 'quiz') { rep('quiz', Math.max(1, total)); return out; }
  const hasFill = own.includes('fill'), hasOrder = own.includes('order');
  rep('fill', hasFill ? f.fill : 0);
  if (hasOrder) { rep('order1', f.order1); rep('order2', f.order2); }
  rep('write', f.write + (hasOrder ? 0 : f.order1 + f.order2) + (hasFill ? 0 : f.fill));
  return out;
}
const stageOfToken = t => (t.startsWith('order') ? 'order' : t);
export const blanksOf = (lesson, p) => (typeof lesson.blanks === 'function' ? lesson.blanks(p) : lesson.blanks || []);

/** Lesson 0 answers: compare loosely (full-width digits, quotes, case, spaces, thousands separators). */
export function normAnswer(v) {
  return String(v === null || v === undefined ? '' : v).normalize('NFKC').trim().replace(/^['"‘’“”「『](.*)['"‘’“”」』]$/, '$1').replace(/(\d),(?=\d{3}\b)/g, '$1').replace(/\s+/g, ' ').toLowerCase();
}
export const checkAnswer = (prob, text) => normAnswer(text) !== '' && normAnswer(text) === normAnswer(prob.answer);

/* ---------- seeded randomness ---------- */
export function hashStr(s) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return h >>> 0;
}
export function makeRng(seedText) {
  let a = hashStr(String(seedText)) || 1;
  const next = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return {
    next,
    int: (lo, hi) => (hi < lo ? lo : lo + Math.floor(next() * (hi - lo + 1))),
    pick: arr => arr[Math.floor(next() * arr.length)],
    shuffle: arr => { const b = arr.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; }
  };
}
export function todayCode(d) {
  d = d || new Date();
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
}
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function randomCode(n) {
  let s = '';
  for (let i = 0; i < (n || 4); i++) s += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  return s;
}
export function normCode(s) { return String(s || '').trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 16); }

/* ---------- SQL safety ---------- */
const FORBIDDEN = /\b(DROP|ALTER|CREATE|REPLACE|ATTACH|DETACH|PRAGMA|VACUUM|BEGIN|COMMIT|ROLLBACK|SAVEPOINT|RELEASE|REINDEX|ANALYZE)\b/i;
/** INSERT / UPDATE / DELETE: the table it changes (or null) */
export function dmlTable(sql) {
  const m = /\b(?:INSERT\s+INTO|UPDATE|DELETE\s+FROM)\s+([A-Za-z_]\w*)/i.exec(stripLiterals(sql || ''));
  return m ? m[1] : null;
}
export function stripLiterals(sql) {
  return sql.replace(/'(?:[^']|'')*'/g, "''").replace(/"(?:[^"]|"")*"/g, '""').replace(/--[^\n]*/g, ' ').replace(/\/\*[\s\S]*?\*\//g, ' ');
}

/* ---------- clause splitting (used by ordering exercises and visualisations) ---------- */
const CLAUSE_RE = /\b(SELECT|INSERT\s+INTO|VALUES|UPDATE|SET|DELETE\s+FROM|FROM|(?:INNER|LEFT)\s+JOIN|WHERE|GROUP\s+BY|HAVING|ORDER\s+BY|LIMIT)\b/gi;
/** "SELECT a FROM t WHERE x" → ["SELECT a", "FROM t", "WHERE x"] (ignores keywords inside quotes). */
export function splitClauses(sql) {
  const s = sql.trim().replace(/;\s*$/, '');
  const masked = s.replace(/'(?:[^']|'')*'/g, m => ' '.repeat(m.length));
  const cuts = [];
  let m;
  CLAUSE_RE.lastIndex = 0;
  while ((m = CLAUSE_RE.exec(masked))) cuts.push(m.index);
  if (!cuts.length || cuts[0] !== 0) cuts.unshift(0);
  return cuts.map((c, i) => s.slice(c, cuts[i + 1]).trim()).filter(Boolean);
}
export function clauseKind(chunk) {
  const u = chunk.toUpperCase();
  if (u.startsWith('SELECT')) return /^SELECT\s+DISTINCT/.test(u) ? 'select_distinct' : 'select';
  if (u.startsWith('INSERT')) return 'insert';
  if (u.startsWith('VALUES')) return 'values';
  if (u.startsWith('UPDATE')) return 'update';
  if (u.startsWith('SET')) return 'set';
  if (u.startsWith('DELETE')) return 'delete';
  if (u.startsWith('FROM')) return 'from';
  if (/^(INNER|LEFT)/.test(u)) return u.startsWith('LEFT') ? 'join_left' : 'join_inner';
  if (u.startsWith('WHERE')) return 'where';
  if (u.startsWith('GROUP')) return 'group';
  if (u.startsWith('HAVING')) return 'having';
  if (u.startsWith('ORDER')) return 'order';
  if (u.startsWith('LIMIT')) return /OFFSET/.test(u) ? 'offset' : 'limit';
  return 'other';
}
/**
 * Small pieces for "put in order" level 2: one or two words each.
 * Strings and function calls like COUNT(*) stay whole; lists in brackets are split;
 * a comma sticks to the word before it; GROUP BY, ORDER BY, IS NULL … are one piece of their own.
 * A piece never runs over the start of a clause (FROM, WHERE, AND …), so each one still means something.
 */
const MULTI_KW = ['LEFT OUTER JOIN', 'IS NOT NULL', 'GROUP BY', 'ORDER BY', 'INNER JOIN', 'LEFT JOIN', 'IS NULL', 'INSERT INTO', 'DELETE FROM', 'NOT IN', 'NOT LIKE', 'NOT BETWEEN', 'PRIMARY KEY', 'CREATE TABLE', 'SELECT DISTINCT'];
const CLAUSE_START = /^(SELECT|FROM|WHERE|HAVING|LIMIT|OFFSET|SET|VALUES|UPDATE|AND|OR|ON|GROUP BY|ORDER BY|INNER JOIN|LEFT JOIN|LEFT OUTER JOIN|INSERT INTO|DELETE FROM|SELECT DISTINCT|CREATE TABLE)$/i;
export function splitWords(sql) {
  const s = sql.trim().replace(/;\s*$/, '');
  const toks = [];
  let cur = '';
  const push = () => { if (cur) toks.push(cur); cur = ''; };
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === "'") { let j = i + 1; while (j < s.length && !(s[j] === "'" && s[j + 1] !== "'")) j += s[j] === "'" ? 2 : 1; cur += s.slice(i, j + 1); i = j; continue; }
    if (/\s/.test(ch)) { push(); continue; }
    if (ch === ',') { cur += ','; push(); continue; }
    if (ch === '(') {
      let d = 0, j = i;
      for (; j < s.length; j++) { if (s[j] === "'") { j++; while (j < s.length && s[j] !== "'") j++; continue; } if (s[j] === '(') d++; if (s[j] === ')' && --d === 0) break; }
      const inner = s.slice(i, j + 1);
      if (!cur || /\bSELECT\b/i.test(inner)) {   // a list or a subquery (not a function call): split inside, the brackets stick to the first and last word
        push();
        const w = splitWords(inner.slice(1, -1));
        w[0] = '(' + w[0]; w[w.length - 1] += ')';
        toks.push(...w); i = j; continue;
      }
      cur += inner; i = j; continue;
    }
    if (ch === ')') { cur += ch; continue; }
    cur += ch;
  }
  push();
  // a ')' or ',' left alone belongs to the word before it
  const out = [];
  toks.forEach(t => { if (/^[),]+$/.test(t) && out.length) out[out.length - 1] += t; else out.push(t); });
  return out;
}
/** words → units (multi-word keywords joined) → pieces of 1 or 2 units */
export function finePieces(sql, R) {
  const w = splitWords(sql), units = [];
  for (let i = 0; i < w.length;) {
    const kw = MULTI_KW.find(k => { const n = k.split(' ').length; return w.slice(i, i + n).join(' ').toUpperCase() === k; });
    if (kw) { const n = kw.split(' ').length; units.push({ text: w.slice(i, i + n).join(' '), multi: true }); i += n; }
    else { units.push({ text: w[i], multi: false }); i++; }
  }
  const pieces = [];
  // short SQL: every word alone, so there is still something to put in order
  if (units.length < 8) return units.map(u => u.text);
  for (let i = 0; i < units.length; i++) {
    const a = units[i], b = units[i + 1];
    const canPair = b && !a.text.endsWith(',') && !a.multi && !b.multi && !CLAUSE_START.test(b.text.replace(/^\(/, ''));
    if (canPair && R.next() < 0.5) { pieces.push(a.text + ' ' + b.text); i++; }
    else pieces.push(a.text);
  }
  return pieces;
}
const FINE_SWAPS = [[/\bDESC\b/i, 'ASC'], [/\bASC\b/i, 'DESC'], [/^>=$/, '<='], [/^<=$/, '>='], [/^>$/, '<'], [/^<$/, '>'], [/^WHERE$/i, 'HAVING'], [/^HAVING$/i, 'WHERE'], [/^INNER JOIN$/i, 'LEFT JOIN'], [/^LEFT JOIN$/i, 'INNER JOIN'], [/^IS NULL$/i, '= NULL'], [/^OR$/i, 'AND'], [/^AND$/i, 'OR'], [/^<>$/, '='], [/^=$/, '<>']];

/** The order in which the database actually processes clauses. */
export const EXEC_ORDER = ['from', 'join_inner', 'join_left', 'where', 'group', 'having', 'select', 'select_distinct', 'order', 'limit', 'offset'];

/* ---------- grading ---------- */
function normVal(v) {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') return Math.round(v * 1e6) / 1e6;
  return String(v);
}
const rowKey = r => JSON.stringify(r.map(normVal));
function multiset(rows) { const m = new Map(); rows.forEach(r => { const k = rowKey(r); m.set(k, (m.get(k) || 0) + 1); }); return m; }
function sameMultiset(a, b) {
  const x = a.map(rowKey).sort(), y = b.map(rowKey).sort();
  return x.length === y.length && x.every((v, i) => v === y[i]);
}
/** is every row of `small` contained in `big` (as a multiset)? */
function subMultiset(small, big) {
  const B = multiset(big);
  for (const r of small) { const k = rowKey(r); const c = B.get(k) || 0; if (!c) return false; B.set(k, c - 1); }
  return true;
}
function alignColumns(user, exp) {
  const n = exp.columns.length;
  if (user.columns.length !== n) return null;
  const sig = rows => j => JSON.stringify(rows.map(r => JSON.stringify(normVal(r[j]))).sort());
  // match by column name first, then by contents
  const used = new Set(), map = [];
  for (let j = 0; j < n; j++) {
    let found = user.columns.findIndex((c, k) => !used.has(k) && c.toLowerCase() === exp.columns[j].toLowerCase());
    if (found < 0) {
      const s = sig(exp.values)(j);
      found = user.columns.findIndex((_, k) => !used.has(k) && sig(user.values)(k) === s);
    }
    if (found < 0) return null;
    used.add(found); map.push(found);
  }
  return user.values.map(r => map.map(k => r[k]));
}
/**
 * → { ok, reason, a, b, detail }
 * reason: 'noResult' | 'cols' | 'rows' | 'order' | 'values'
 * detail: 'tooMany' | 'tooFew' | 'reversed' | 'noOrder' | null
 */
/** does the query itself sort its rows? (an ORDER BY outside every bracket) */
export function topOrderBy(sql) {
  let x = stripLiterals(String(sql)), prev;
  do { prev = x; x = x.replace(/\([^()]*\)/g, ' '); } while (x !== prev);
  return /\bORDER\s+BY\b/i.test(x);
}
export function grade(user, exp, ordered, userSql, names) {
  if (!user || !user.columns || !user.columns.length) return { ok: false, reason: 'noResult', b: exp && exp.values ? exp.values.length : 0 };
  if (names && user.columns.length === exp.columns.length) {   // the lesson is about naming columns (AS)
    const j = exp.columns.findIndex((c, i) => c.toLowerCase() !== String(user.columns[i]).toLowerCase());
    if (j >= 0 && !user.columns.some(c => c.toLowerCase() === exp.columns[j].toLowerCase())) {
      const g = grade(user, exp, ordered, userSql);
      if (g.ok) return { ok: false, reason: 'names', a: user.columns[j], b: exp.columns[j] };
    }
  }
  if (user.columns.length !== exp.columns.length) return { ok: false, reason: 'cols', a: user.columns.length, b: exp.columns.length };
  const cands = [user.values];
  const aligned = alignColumns(user, exp);
  if (aligned) cands.push(aligned);
  if (user.values.length !== exp.values.length) {
    let detail = null;
    if (cands.some(v => v.length > exp.values.length && subMultiset(exp.values, v))) detail = 'tooMany';
    else if (cands.some(v => v.length < exp.values.length && subMultiset(v, exp.values))) detail = 'tooFew';
    return { ok: false, reason: 'rows', a: user.values.length, b: exp.values.length, detail };
  }
  for (const vals of cands) {
    if (ordered) { if (vals.every((r, i) => rowKey(r) === rowKey(exp.values[i]))) return { ok: true }; }
    else if (sameMultiset(vals, exp.values)) return { ok: true };
  }
  if (ordered && cands.some(v => sameMultiset(v, exp.values))) {
    const rev = cands.some(v => v.every((r, i) => rowKey(r) === rowKey(exp.values[exp.values.length - 1 - i])));
    const noOrder = userSql && !/\bORDER\s+BY\b/i.test(stripLiterals(userSql));
    return { ok: false, reason: 'order', detail: noOrder ? 'noOrder' : rev ? 'reversed' : null };
  }
  return { ok: false, reason: 'values' };
}

/* ---------- the engine ---------- */
export class SqlEngine {
  constructor(SQL) { this.SQL = SQL; this._cache = new Map(); this.reset(); }
  reset() {
    if (this.db) try { this.db.close(); } catch (e) { /* ignore */ }
    this.db = new this.SQL.Database();
    // CONCAT(a, b, …) as in MySQL (NULL if any argument is NULL), so students can try the MySQL way too
    const concat = (...a) => (a.some(v => v === null) ? null : a.map(String).join(''));
    Object.defineProperty(concat, 'length', { value: -1 });   // -1 = any number of arguments
    this.db.create_function('CONCAT', concat);
    this.db.run(datasetSQL(Object.entries(ALL_TABLES).map(([n, t]) => (this._over && n in this._over.saved ? this._over.saved[n] : t)).filter(Boolean)));   // the app's own tables (not a paper test's)
    if (this._over) this._tempTables();   // a reset while a paper test's own tables are in front: put them back
  }
  /**
   * A test with its own tables (a paper test, paper.js): spec = { name: { columns, rows } } goes in front of the app's tables
   * of the same name (TEMP tables come first in SQLite) and into ALL_TABLES (the columns, the row count on screen);
   * null takes them away and puts the app's own back. The problems made meanwhile are not kept (they use those rows).
   */
  useTables(spec) {
    const key = spec ? JSON.stringify(spec) : '';
    if ((this._over ? this._over.key : '') === key) return;
    if (this._over) {
      Object.entries(this._over.saved).forEach(([n, t]) => { if (t) ALL_TABLES[n] = t; else delete ALL_TABLES[n]; });
      Object.keys(this._over.spec).forEach(n => { try { this.db.exec(`DROP TABLE IF EXISTS temp.${n};`); } catch (e) { /* gone with a reset */ } });
      this._over = null;
    }
    this._cache.clear();
    if (!spec) return;
    const saved = {};
    Object.entries(spec).forEach(([n, t]) => { saved[n] = ALL_TABLES[n] || null; ALL_TABLES[n] = Object.assign({ table: n, roles: {} }, t, { table: n }); });
    this._over = { key, spec, saved };
    this._tempTables();
  }
  _tempTables() {
    const q = v => (v === null ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
    Object.entries(this._over.spec).forEach(([n, t]) => {
      this.db.exec(`DROP TABLE IF EXISTS temp.${n}; CREATE TEMP TABLE ${n} (${t.columns.map(([c, ty]) => `${c} ${ty}`).join(', ')});`);
      if (t.rows.length) this.db.exec(`INSERT INTO temp.${n} VALUES ${t.rows.map(r => `(${r.map(q).join(', ')})`).join(', ')};`);
    });
  }
  /** Run SQL. INSERT / UPDATE / DELETE never change the data: the result is the changed table, then it is put back. */
  exec(sql) {
    const t = dmlTable(sql);
    if (t) return this._dml(sql, t);
    const res = this.db.exec(sql); return res.length ? res[res.length - 1] : null;
  }
  _dml(sql, t) {
    this.db.exec('SAVEPOINT dml');
    try {
      this.db.exec(sql);
      const changed = this.db.getRowsModified();
      const after = this.db.exec(`SELECT * FROM ${t} ORDER BY 1;`);
      return Object.assign(after.length ? after[0] : { columns: ALL_TABLES[t] ? ALL_TABLES[t].columns.map(c => c[0]) : [], values: [] }, { dml: { table: t, changed } });
    } finally {
      try { this.db.exec('ROLLBACK TO dml; RELEASE dml;'); } catch (e) { this.reset(); }
    }
  }
  values(sql) { const r = this.exec(sql); return r ? r.values : []; }
  /** Run student SQL safely (SELECT, or INSERT / UPDATE / DELETE that is undone at once).
   *  Throws Error with .code 'empty' | 'onlySelect', or SQLite's message. */
  runUser(sql) {
    const clean = stripLiterals(sql || '').trim();
    if (!clean.replace(/;/g, '').trim()) { const e = new Error('empty'); e.code = 'empty'; throw e; }
    if (FORBIDDEN.test(clean)) { const e = new Error('onlySelect'); e.code = 'onlySelect'; throw e; }
    const t = dmlTable(sql);
    this.db.exec('SAVEPOINT student');
    try {
      if (t) return this._dml(sql, t);
      const res = this.db.exec(sql);
      return res.length ? res[res.length - 1] : { columns: [], values: [] };
    } finally {
      try { this.db.exec('ROLLBACK TO student; RELEASE student;'); } catch (e) { this.reset(); }
    }
  }
  tableData(name) { return this.exec(`SELECT * FROM ${name};`); }

  /* ----- problems ----- */
  buildProblem(lesson, p, kind, idx, theme, tokens) {
    const sql = lesson.sql(p);
    const blankP = Object.assign({}, p);
    blanksOf(lesson, p).forEach(k => (blankP[k] = BLANK));
    const tables = lesson.kind === 'join' ? [p.L, p.R] : p.tables ? p.tables : p.t2 ? [p.t, p.t2] : [p.t];
    const toks = tokens || stagesFor(lesson);
    const token = kind === 'demo' ? 'demo' : kind === 'practice' ? toks[idx] : kind;
    const stage = stageOfToken(token);
    const stages = toks.map(stageOfToken);
    return {
      wn: stages.slice(0, idx + 1).filter(x => x === stage).length,   // "Write 1, 2, 3"
      of: stages.filter(x => x === stage).length,                    // how many problems of this stage the lesson has
      level: token === 'order2' ? 2 : token === 'order1' ? 1 : undefined,   // ordering: 1 = clause pieces, 2 = one or two words
      answer: lesson.kind === 'quiz' || p.ans !== undefined ? p.ans : undefined,   // a question with an answer to type or choose
      id: kind === 'demo' ? `${lesson.key}:demo` : `${lesson.key}:${stage}:${hashStr(sql).toString(36)}`,
      lesson: lesson.key, kind, stage, idx, tables, p, sql,
      blank: lesson.sql(blankP),
      steps: lesson.steps ? lesson.steps(p) : [],
      ordered: topOrderBy(sql),   // ORDER BY of the whole query (not one inside OVER ( … ) or a subquery)
      theme: theme || (ALL_TABLES[tables[0]] && (ALL_TABLES[tables[0]].pair || ALL_TABLES[tables[0]].table))
    };
  }
  demoProblem(lesson) {
    if (lesson.themes === 'analysis') {   // the example is made from Kumo Mart's table, with the variant the lesson asks for
      const key = 'demo|' + lesson.key;
      if (!this._cache.has(key)) {
        const ds = ALL_TABLES[lesson.demo.ds];
        const p = lesson.gen(ds, makeRng(key), { values: s => this.values(s) }, lesson.demo.p || {});
        this._cache.set(key, this.buildProblem(lesson, p, 'demo', 0, 'demo'));
      }
      return this._cache.get(key);
    }
    return this.buildProblem(lesson, Object.assign({}, lesson.demo.p), 'demo', 0, 'demo');
  }
  validate(lesson, p) {
    try {
      const r = this.exec(lesson.sql(p));
      if (lesson.kind === 'quiz') return p.ans !== undefined && p.ans !== null && p.ans !== '';
      if (!r || !r.values.length) return false;
      if (r.dml && !r.dml.changed) return false;
      if (lesson.tie) {
        const v = this.values(lesson.tie(p)).map(x => x[0]);
        if (new Set(v).size !== v.length) return false;
      }
      return true;
    } catch (e) { return false; }
  }
  genOne(lesson, ds, seed) {
    const R = makeRng(seed);
    const ctx = { values: s => this.values(s) };
    for (let attempt = 0; attempt < 40; attempt++) {
      const p = lesson.gen(ds, R, ctx);
      if (p && this.validate(lesson, p)) return p;
    }
    return null;
  }
  /** a problem of a lesson at a difficulty level (lessons.js levelSpec): the variant it asks for, and more columns; null when it cannot be made */
  genLevel(lesson, ds, seed, L) {
    const spec = levelSpec(lesson.key, L); if (!spec) return null;
    for (let k = 0; k < 40; k++) {
      const p = this.genOne(lesson, ds, `${seed}|lv${L}|${k}`);
      if (!p || variantOf(lesson.key, lesson.sql(p)) !== spec.v) continue;
      if (spec.more && lesson.noMore && lesson.noMore(p)) continue;   // e.g. a COUNT(*) problem: no columns to add
      if (spec.more) {
        const used = lesson.sql(p);
        let cand;
        if (lesson.kind === 'join') {   // table.column of either table (not the keys)
          const sides = (lesson.key === 'antijoin' ? [ds.left] : [ds.left, ds.right]).filter(Boolean);   // no partner row: only the left table has values
          cand = sides.flatMap(t => t.columns.map(c => [t, c[0]])).filter(([t, c]) => c !== 'id' && c !== (t.roles || {}).key).map(([t, c]) => `${t.table}.${c}`).filter(x => !used.includes(x));
        } else if (MORE_AGG.has(lesson.key)) {   // another aggregate of a number column
          const nums = (ds.columns || []).filter(c => c[0] !== 'id' && !/year|_id$/.test(c[0]) && /INT|REAL|NUM/i.test(c[1])).map(c => c[0]);
          cand = ['AVG', 'MAX', 'MIN', 'SUM'].flatMap(f => nums.map(c => `${f}(${c})`)).filter(x => !used.includes(x));
        } else cand = (ds.columns || []).map(c => c[0]).filter(c => c !== 'id' && !new RegExp(`\\b${c}\\b`).test(used));
        if (cand.length < spec.more) continue;
        p.more = makeRng(`${seed}|more|${k}`).shuffle(cand).slice(0, spec.more);
        if (!this.validate(lesson, p)) continue;
      }
      return Object.assign(p, { lv: L });
    }
    return null;
  }
  themesFor(lesson) { return lesson.kind === 'join' ? JOIN_DATASETS : lesson.themes === 'null' ? NULL_DATASETS : lesson.themes === 'analysis' ? ANALYSIS_THEMES : lesson.themes === 'date' ? DATE_DATASETS : lesson.themes === 'join3' ? JOIN3_DATASETS : SINGLE_DATASETS; }
  /**
   * The problems of a lesson for a set code: usually the example + 5 practice problems
   * (fill, order 1, order 2, write ×2); a class can choose its own format (see stagesFor).
   */
  lessonProblems(lesson, code, fmt) {
    if (lesson.fixed) return this.fixedProblems(lesson);   // a project: the same steps for everyone, in order
    const key = `${code}|${lesson.key}`;   // the seeds do not depend on the format, so the usual set never changes
    const fk = formatKey(fmt), cacheKey = fk ? `${key}|${fk}` : key;
    if (this._cache.has(cacheKey)) return this._cache.get(cacheKey);
    const tokens = stagesFor(lesson, fmt);
    const out = tokens[0] === 'demo' ? [this.demoProblem(lesson)] : [];
    const seen = new Set(out.map(p => p.sql)), nf = normFormat(fmt), first = out.length, nPr = tokens.length - first;
    // more problems than data sets: go round the data sets again with new seeds
    const passes = Math.max(4, Math.ceil(3 * tokens.length / this.themesFor(lesson).length));   // few data sets (Lesson 35 has two): more rounds
    for (let pass = 0; pass < passes && out.length < tokens.length; pass++) {
      const pool = makeRng(pass ? `${key}|${pass}` : key).shuffle(this.themesFor(lesson));
      for (const ds of pool) {
        if (out.length >= tokens.length) break;
        const sd = pass ? `${key}|${pass}|${ds.table || ds.key}` : `${key}|${ds.table || ds.key}`;
        // a difficulty in the class format: the problem at that level of the lesson (lessons without levels: as usual)
        const band = nf && lesson.kind !== 'quiz' ? bandOf(nf.dif, out.length - first, nPr) : 0, lv = band ? bandLevel(lesson.key, band) : 0;
        const p = (lv && this.genLevel(lesson, ds, `${sd}|b${band}`, lv)) || this.genOne(lesson, ds, sd);
        if (!p) continue;
        const prob = this.buildProblem(lesson, p, 'practice', out.length, ds.table || ds.key, tokens);
        if (lv) prob.bd = band;
        if (seen.has(prob.sql)) continue;
        if (prob.stage === 'order' && !this.orderTask(prob)) continue;
        seen.add(prob.sql); out.push(prob);
      }
    }
    if (fk) out.forEach(p => { p.fmt = fk; });   // a class format: the lesson is complete when every problem is solved
    this._cache.set(cacheKey, out);
    return out;
  }
  /** the steps of a project lesson (lesson.fixed), the last one a choice whose answer comes from the data */
  fixedProblems(lesson) {
    const key = 'fixed|' + lesson.key;
    if (this._cache.has(key)) return this._cache.get(key);
    const tokens = lesson.fixed.map((_, i) => lesson.stages[i]);
    const out = lesson.fixed.map((f, i) => {
      const p = Object.assign({}, f);
      if (p.choices && lesson.answerOf) p.ans = lesson.answerOf(this.values(lesson.sql(p)));
      return this.buildProblem(lesson, p, i === 0 ? 'demo' : 'practice', i, 'demo', tokens);
    });
    out.forEach(p => { p.fmt = 'all'; });   // a project is done when every step is done
    this._cache.set(key, out);
    return out;
  }
  /**
   * One "put in order" problem for the ordering drill: level 1 = clause pieces, level 2 = one or two words.
   * Any data set of the lesson, so a drill can go on with new problems for as long as the student likes.
   */
  drillProblem(lesson, seed, level) {
    if (lesson.kind === 'quiz' || lesson.fixed) return null;
    const R = makeRng(seed);
    for (const ds of R.shuffle(this.themesFor(lesson))) {
      const p = this.genOne(lesson, ds, `${seed}|${ds.table || ds.key}`);
      if (!p) continue;
      const pr = this.buildProblem(lesson, p, 'drill', 0, ds.table || ds.key);
      Object.assign(pr, { kind: 'drill', stage: 'order', wn: level, of: 2, level, id: `${lesson.key}:drill${level}:${hashStr(pr.sql).toString(36)}` });
      if (this.orderTask(pr)) return pr;
    }
    return null;
  }
  /** lessons that can be drilled (the SQL splits into pieces) */
  drillLessons() {
    if (!this._drillable) this._drillable = new Set(LESSONS.filter(l => this.drillProblem(l, 'check|' + l.key, 1) && this.drillProblem(l, 'check2|' + l.key, 2)).map(l => l.key));
    return this._drillable;
  }
  /** One extra "write" problem for spaced review / mixed practice. */
  reviewProblem(lesson, seed) {
    const R = makeRng(seed);
    if (lesson.fixed) { const ps = this.fixedProblems(lesson).filter(p => p.stage === 'write'); const p = Object.assign({}, R.pick(ps), { kind: 'review' }); p.id = `${lesson.key}:review:${hashStr(p.sql).toString(36)}`; return p; }
    for (const ds of R.shuffle(this.themesFor(lesson))) {
      const p = this.genOne(lesson, ds, `${seed}|${ds.table || ds.key}`);
      if (p) { const pr = this.buildProblem(lesson, p, 'review', 0, ds.table || ds.key); pr.stage = lesson.kind === 'quiz' ? 'quiz' : 'write'; pr.id = `${lesson.key}:review:${hashStr(pr.sql).toString(36)}`; return pr; }
    }
    return this.demoProblem(lesson);
  }

  /* ----- fill in the blank ----- */
  /**
   * → { parts: [text, {blank:0}, text, ...], answers: ['Electronics', 'DESC', '3'] }
   * The same parameter appearing twice shares one blank id.
   */
  fillTask(prob) {
    const lesson = LESSON_BY_KEY[prob.lesson];
    const keys = blanksOf(lesson, prob.p);
    const sp = Object.assign({}, prob.p);
    keys.forEach((k, i) => (sp[k] = `__B${i}__`));
    const tpl = lesson.sql(sp);
    const parts = [];
    const re = /__B(\d+)__/g;
    let last = 0, m;
    const order = [];   // blank ids in order of first appearance
    while ((m = re.exec(tpl))) {
      const orig = +m[1];
      if (!order.includes(orig)) order.push(orig);
      parts.push(tpl.slice(last, m.index)); parts.push({ blank: order.indexOf(orig) }); last = re.lastIndex;
    }
    parts.push(tpl.slice(last));
    // recover the expected text of each blank from the real answer
    const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const firstSeen = new Set();
    const pattern = parts.map(x => {
      if (typeof x === 'string') return escRe(x);
      if (firstSeen.has(x.blank)) return `\\${x.blank + 1}`;
      firstSeen.add(x.blank); return '(.+?)';
    }).join('');
    const mm = new RegExp('^' + pattern + '$', 's').exec(prob.sql);
    const answers = order.map((_, i) => (mm ? mm[i + 1] : ''));
    return { parts, answers };
  }
  fillSql(task, values) {
    return task.parts.map(x => (typeof x === 'string' ? x : (values[x.blank] || ''))).join('');
  }

  /* ----- clause ordering (Parsons) ----- */
  /** → { chunks: [{id, text, distractor}], answer: [ids in order] } or null */
  orderTask(prob) {
    if (prob._order !== undefined) return prob._order;
    if (prob.stage === 'order' && (prob.level ? prob.level === 2 : prob.wn >= 2)) { const f = this.fineOrderTask(prob); if (f) return (prob._order = f); }
    const chunks = splitClauses(prob.sql);
    if (chunks.length < 2) return (prob._order = null);
    const R = makeRng('order|' + prob.id);
    const exp = this.exec(prob.sql);
    // one plausible wrong piece
    const cands = [];
    chunks.forEach((c, i) => {
      const k = clauseKind(c);
      if (k === 'order') cands.push([i, /\bDESC\b/i.test(c) ? c.replace(/\bDESC\b/i, 'ASC') : c.replace(/\bASC\b/i, 'DESC')]);
      if (k === 'where' && LESSON_BY_KEY[prob.lesson].ch === 'agg' && /\(/.test(c)) cands.push([i, c.replace(/^WHERE/i, 'HAVING')]);
      if (k === 'having') cands.push([i, c.replace(/^HAVING/i, 'WHERE')]);
      if (k === 'join_inner') cands.push([i, c.replace(/^INNER JOIN/i, 'LEFT JOIN')]);
      if (k === 'join_left') cands.push([i, c.replace(/^LEFT JOIN/i, 'INNER JOIN')]);
      if (k === 'limit' || k === 'offset') cands.push([i, c.replace(/\d+/, n => String(+n + 1))]);
      if (k === 'where' && /BETWEEN/i.test(c)) cands.push([i, c.replace(/(\d+)\s*$/, n => String(+n + (+n >= 100 ? 100 : 10)))]);
      if (k === 'where' && /LIKE/i.test(c)) cands.push([i, c.replace(/'%(.*)%'/, "'$1'")]);
      if (k === 'where' && /=\s*'/.test(c)) cands.push([i, c.replace(/=\s*'([^']*)'/, '= $1')]);
      if (k === 'where' && />=/.test(c)) cands.push([i, c.replace('>=', '<=')]);
      if (k === 'where' && /IS NULL/i.test(c)) cands.push([i, c.replace(/IS NULL/i, '= NULL')]);
      if (k === 'group' && i > 0) cands.push([i, c]);
      if (k === 'set' && /=\s*\d+$/.test(c)) cands.push([i, c.replace(/(\d+)$/, n => String(+n + 1))]);
    });
    let distractor = null;
    for (const [i, text] of R.shuffle(cands)) {
      if (text === chunks[i] && clauseKind(text) !== 'group') continue;
      const wrong = chunks.slice(); wrong[i] = text;
      let ok = false;
      try { const r = this.runUser(wrong.join(' ')); ok = grade(r, exp, prob.ordered).ok; } catch (e) { ok = false; }
      if (!ok || clauseKind(text) === 'group') { if (text !== chunks[i]) { distractor = text; break; } }
    }
    const items = chunks.map((text, i) => ({ id: 'c' + i, text, distractor: false }));
    if (distractor) items.push({ id: 'x', text: distractor, distractor: true });
    return (prob._order = { chunks: R.shuffle(items), answer: chunks.map((_, i) => 'c' + i) });
  }

  /** level 2: pieces of one or two words; one wrong piece (ASC for DESC, >= for <= …) when it changes the answer */
  fineOrderTask(prob) {
    const R = makeRng('order2|' + prob.id);
    const pieces = finePieces(prob.sql, R);
    if (pieces.length < 3) return null;
    const exp = this.exec(prob.sql);
    try { if (!grade(this.runUser(pieces.join(' ')), exp, prob.ordered).ok) return null; } catch (e) { return null; }
    let distractor = null, twin = null;
    const agg = LESSON_BY_KEY[prob.lesson].ch === 'agg';
    for (const i of R.shuffle(pieces.map((_, i) => i))) {
      const words = pieces[i].split(' ');
      for (const [re, to] of FINE_SWAPS) {
        if (!agg && /HAVING/.test(re.source + to)) continue;
        const k = words.findIndex(x => re.test(x)) ;
        let text = null;
        if (re.test(pieces[i])) text = pieces[i].replace(re, to);
        else if (k >= 0) { const w2 = words.slice(); w2[k] = w2[k].replace(re, to); text = w2.join(' '); }
        if (!text || text === pieces[i]) continue;
        const wrong = pieces.slice(); wrong[i] = text;
        let ok = false;
        try { ok = grade(this.runUser(wrong.join(' ')), exp, prob.ordered).ok; } catch (e) { ok = false; }
        if (!ok) { distractor = text; twin = 'c' + i; break; }
      }
      if (distractor) break;
    }
    const items = pieces.map((text, i) => ({ id: 'c' + i, text, distractor: false }));
    if (distractor) items.push({ id: 'x', text: distractor, distractor: true });
    return { chunks: R.shuffle(items), answer: pieces.map((_, i) => 'c' + i), fine: true, twin };
  }

  /* ----- paper test ----- */
  /**
   * opts: { lessons:[keys], per, type:'write'|'predict'|'mix', code, version:'A'|'B' }
   * Version B keeps the same data sheet, lessons and question types as A, with different values.
   */
  makeTest(opts) {
    const R = makeRng(`test|${opts.code}`);
    const singles = R.shuffle(SINGLE_DATASETS).slice(0, 2);
    const joins = R.shuffle(JOIN_DATASETS).slice(0, 2);
    const ver = opts.version || 'A';
    const questions = [], seen = new Set();
    let short = 0, asWrite = 0;   // questions that could not be made / that are 'write SQL' instead of the chosen type
    const RT = makeRng(`test-types|${opts.code}`);
    LESSONS.filter(l => opts.lessons.includes(l.key) && l.kind !== 'quiz' && !l.noTest).forEach(lesson => {
      const themes = lesson.kind === 'join' ? joins : lesson.themes === 'null' ? NULL_DATASETS.slice(0, 2) : lesson.themes === 'analysis' ? R.shuffle(ANALYSIS_THEMES).slice(0, 2) : lesson.themes === 'date' ? DATE_DATASETS.slice(0, 2) : lesson.themes === 'join3' ? JOIN3_DATASETS : singles;
      // when the first themes run out of new questions, any theme of the same kind (ADR 0036: questions were dropped without a word)
      const wider = lesson.kind === 'join' ? JOIN_DATASETS : lesson.themes === 'null' ? NULL_DATASETS : lesson.themes === 'analysis' ? ANALYSIS_THEMES : lesson.themes === 'date' ? DATE_DATASETS : lesson.themes === 'join3' ? JOIN3_DATASETS : SINGLE_DATASETS;
      const pool = [...themes, ...R.shuffle(wider.filter(d => !themes.includes(d)))];
      for (let q = 0; q < opts.per; q++) {
        const types = opts.types && opts.types.length ? opts.types : opts.type === 'mix' ? ['write', 'predict'] : [opts.type || 'write'];
        const wantType = types[Math.floor(RT.next() * types.length)];
        const lv = opts.band ? bandLevel(lesson.key, opts.band) : 0;
        let made = null, plain = null;
        // look further for a question that can take the chosen type; keep the first new one as the fallback (written as SQL)
        for (let i = 0; i < 40 && !made; i++) {
          const shift = lesson.themes === 'analysis' && ver === 'B' ? 1 : 0;   // analysis answers depend mostly on the table: B uses the other one
          const ds = i < 24 ? themes[(q + i + shift) % themes.length] : pool[(q + i) % pool.length];
          const sd = `test|${opts.code}|${ver}|${lesson.key}|${q}|${i}`, p = (lv && this.genLevel(lesson, ds, sd, lv)) || this.genOne(lesson, ds, sd);
          if (!p) continue;
          const prob = this.buildProblem(lesson, p, 'test', questions.length + 1, ds.table || ds.key);
          if (seen.has(prob.sql)) continue;
          prob.result = this.exec(prob.sql);
          prob.qtype = 'write';
          if (wantType === 'predict' && this.predictable(prob)) prob.qtype = 'predict';
          if (wantType === 'order') { const t = this.paperOrder(prob); if (t) { prob.qtype = 'order'; prob.order = t; } }
          if (wantType === 'fill' && blanksOf(lesson, prob.p).length) { const t = this.fillTask(prob); if (t.answers.length && t.answers.every(a => a !== '')) { prob.qtype = 'fill'; prob.fill = t; } }
          if (prob.qtype === wantType) made = prob;
          else if (!plain) plain = prob;
        }
        made = made || plain;
        if (!made) { short++; continue; }
        if (made.qtype !== wantType) asWrite++;
        seen.add(made.sql);
        questions.push(made);
      }
    });
    const tables = [];
    questions.forEach(q => q.tables.forEach(t => { if (!tables.includes(t)) tables.push(t); }));
    // keep the data sheet identical between versions: list every table of the chosen themes that A or B could use
    return { questions, tables, version: ver, short, asWrite };
  }
  /** paper ordering: clause pieces (3–9), or else word pieces (3–11 with the wrong one) so short queries can be ordered too */
  paperOrder(prob) {
    const t = this.orderTask(prob);
    if (t && t.chunks.length >= 3 && t.chunks.length <= 9) return t;
    const f = this.fineOrderTask(prob);
    return f && f.chunks.length >= 3 && f.chunks.length <= 11 ? f : null;
  }
  predictable(prob) {
    const r = prob.result;
    if (!r || r.values.length > 12 || r.columns.length > 6 || r.values.length * r.columns.length > 36) return false;   // fits the answer space on paper (a 12-row table of 3 columns)
    return r.values.every(row => row.every(v => typeof v !== 'number' || Math.abs(v * 100 - Math.round(v * 100)) < 1e-9));   // whole numbers or 2 decimals (an average like 72.5)
  }
}
