/* =========================================================
 * battle-py.js — Python (pandas) problems in the quiz battle: the same four kinds as SQL
 * (選択 · 並べ替え · 穴埋め · 全部入力), made from the Python course's problems (pandas.js). No DOM (check.mjs tests it).
 *
 *   選択     the right code among three wrong ones (an operator or a function changed, another column, a slip that errors)
 *   並べ替え the code in pieces (at most QB_PY_PIECES, one wrong piece on top)
 *   穴埋め   two or three blanks: a column name, a value, an operator, a function
 *   全部入力 the whole code, run with Pyodide (py-ui.js)
 * 並べ替え and 穴埋め: the same text as the model answer is right at once; anything else is run and compared by result
 * (another order of two conditions is right too), as the SQL ones are.
 * The lessons: the Python course except the chart (Lesson 21) and the statistics ones (24–28: long code, big packages).
 * ========================================================= */
import { makeRng } from './engine.js';
import { PD_BY_KEY, pdProblem, pdTables } from './pandas.js';

export const QB_PY_PIECES = 7;   // pieces of the answer (a wrong one on top: 8, as QB_PIECES)
/** a Python lesson a battle can ask */
export const qbPyOk = k => { const l = PD_BY_KEY[k]; return !!l && !l.plot && !(l.pkgs && l.pkgs.length); };
export const qbPyLessons = keys => (keys || []).filter(qbPyOk);
/** the battle's language: 'sql' · 'py' · 'both' (from its lessons) */
export function qbLangOf(keys) {
  const py = (keys || []).some(qbPyOk), sql = (keys || []).some(k => !PD_BY_KEY[k]);
  return py && sql ? 'both' : py ? 'py' : 'sql';
}

/* ---------- reading the code: tokens with where they are ---------- */
const TOK = /("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')|(\d+(?:\.\d+)?)|([A-Za-z_]\w*)|(==|!=|>=|<=|\*\*|[-+*/<>&|~=])|([[\](){},.:])|(\n)|[ \t]+/g;
/** → [{ t: text, k: 's' string · 'n' number · 'w' name · 'o' operator · 'p' bracket, comma, dot, colon · 'nl', at, end }] */
export function pyTokens(code) {
  const out = []; let m; TOK.lastIndex = 0;
  while ((m = TOK.exec(code))) {
    const k = m[1] ? 's' : m[2] ? 'n' : m[3] ? 'w' : m[4] ? 'o' : m[5] ? 'p' : m[6] ? 'nl' : null;
    if (k) out.push({ t: m[0], k, at: m.index, end: m.index + m[0].length });
  }
  return out;
}
const KW = /(^|\s)(lambda|if|else|in|and|or|not)$/;
const squash = s => String(s).replace(/\s+/g, '');

/* ---------- 並べ替え: the pieces ---------- */
/**
 * The code in pieces that read well: `books[`, `"price"]`, `>=`, `1500]` · `courses.sort_values(`, `"hours")`, `.head(`, `2)`.
 * A bracket that opens goes with the name before it; one that closes, a comma or a colon with the piece before;
 * `name=` inside brackets (a keyword) is one piece. Too many pieces: the two shortest neighbours (on one line) are joined.
 */
export function pyPieces(code, max = QB_PY_PIECES) {
  const toks = pyTokens(code), lines = [[]];
  let depth = 0;
  for (let i = 0; i < toks.length; i++) {
    const x = toks[i], cur = lines[lines.length - 1], prev = cur[cur.length - 1];
    if (x.k === 'nl') { lines.push([]); continue; }
    if (x.t === '.' && toks[i + 1] && toks[i + 1].k === 'w') {   // .name: with the name before it when that is a bare name (pd.merge, books.head)
      const at = '.' + toks[++i].t;
      if (prev && /^[A-Za-z_]\w*$/.test(prev)) cur[cur.length - 1] = prev + at; else cur.push(at);
      continue;
    }
    if (x.k === 'w' && depth > 0 && toks[i + 1] && toks[i + 1].t === '=') { cur.push(x.t + '='); i++; continue; }   // a keyword: ascending=
    if (x.t === '[' || x.t === '(' || x.t === '{') {   // after a name, a closing bracket or a string: with it (books[ · .head( · "team")[ ); else alone, then with what follows
      depth++;
      if (prev && /[\w\])"']$/.test(prev) && !KW.test(prev)) cur[cur.length - 1] = prev + x.t; else cur.push(x.t);
      continue;
    }
    if (/^[\]),:}]$/.test(x.t)) { if (/^[\])}]$/.test(x.t)) depth = Math.max(0, depth - 1); if (prev !== undefined) cur[cur.length - 1] = prev + x.t; else cur.push(x.t); continue; }
    if (prev !== undefined && /^[[({]+$/.test(prev)) { cur[cur.length - 1] = prev + x.t; continue; }   // a bracket alone: [["a", … · (courses[
    cur.push(x.t);
  }
  const ls = lines.filter(l => l.length);
  let n = ls.reduce((s, l) => s + l.length, 0);
  if (n < 3) ls.forEach(l => { for (let i = 0; i < l.length && n < 3; i++) { const m = /^([A-Za-z_]\w*)(\..+)$/.exec(l[i]); if (m) { l.splice(i, 1, m[1], m[2]); n++; } } });   // too few: books | .head( | 2)
  while (n > max) {   // join the two shortest neighbours on one line
    let best = null;
    ls.forEach((l, li) => { for (let i = 0; i + 1 < l.length; i++) { const len = l[i].length + l[i + 1].length; if (!best || len < best.len) best = { li, i, len }; } });
    if (!best) break;
    const l = ls[best.li]; l.splice(best.i, 2, l[best.i] + (/[[(.]$/.test(l[best.i]) || /^[\])\].,:]/.test(l[best.i + 1]) ? '' : ' ') + l[best.i + 1]); n--;
  }
  return ls;
}

/* ---------- wrong code: one thing changed ---------- */
/* [pattern, replacement, kind]: 'word' another operator or function (it runs, to another result), 'err' a slip that does not run */
const PY_SWAPS = [
  [/ >= /, ' <= ', 'word'], [/ <= /, ' >= ', 'word'], [/ > /, ' < ', 'word'], [/ < /, ' > ', 'word'], [/ == /, ' != ', 'word'], [/ != /, ' == ', 'word'],
  [/\) & \(/, ') | (', 'word'], [/\) \| \(/, ') & (', 'word'],
  [/, ascending=False\)/, ')', 'word'], [/\.sort_values\(("[^"]+")\)/, '.sort_values($1, ascending=False)', 'word'],
  [/\.head\(/, '.tail(', 'word'], [/\.mean\(\)/, '.sum()', 'word'], [/\.sum\(\)/, '.mean()', 'word'], [/\.max\(\)/, '.min()', 'word'], [/\.min\(\)/, '.max()', 'word'],
  [/\.median\(\)/, '.mean()', 'word'], [/\.std\(\)/, '.mean()', 'word'], [/\.nunique\(\)/, '.count()', 'word'], [/\.value_counts\(\)/, '.unique()', 'word'],
  [/\.str\.upper\(\)/, '.str.lower()', 'word'], [/\.str\.lower\(\)/, '.str.upper()', 'word'], [/\.str\.len\(\)/, '.count()', 'word'],
  [/how="left"/, 'how="inner"', 'word'], [/how="right"/, 'how="left"', 'word'], [/how="outer"/, 'how="inner"', 'word'], [/how="inner"/, 'how="outer"', 'word'],
  [/\.drop_duplicates\(\)/, '', 'word'], [/aggfunc="mean"/, 'aggfunc="sum"', 'word'], [/aggfunc="sum"/, 'aggfunc="mean"', 'word'], [/aggfunc="max"/, 'aggfunc="min"', 'word'],
  [/\.isna\(\)/, '.notna()', 'word'], [/\.notna\(\)/, '.isna()', 'word'], [/\.dt\.month\b/, '.dt.day', 'word'], [/\.dt\.year\b/, '.dt.month', 'word'], [/\.dt\.day\b/, '.dt.month', 'word'],
  [/\.corr\(/, '.cov(', 'word'], [/\.var\(\)/, '.std()', 'word'], [/\.describe\(\)/, '.mean()', 'word'], [/\.quantile\((0\.\d+)\)/, (m, x) => `.quantile(${Math.round((1 - x) * 100) / 100 === +x ? 0.1 : Math.round((1 - x) * 100) / 100})`, 'word'],
  [/\.value_counts\(normalize=True\)/, '.value_counts()', 'word'], [/\.str\.startswith\(/, '.str.endswith(', 'word'], [/\.str\.contains\(/, '.str.startswith(', 'word'], [/\.str\.(\w+)\(/, '.$1(', 'err'],
  [/\.fillna\(\{("[^"]+"): ("[^"]*")\}\)/, '.dropna(subset=[$1])', 'word'], [/\.fillna\(/, '.fill_na(', 'err'], [/ \* (\d)/, ' + $1', 'word'], [/"\] \/ /, '"] * ', 'word'], [/"\] - /, '"] + ', 'word'],
  [/resample\("MS"/, 'resample("YS"', 'word'], [/pd\.pivot_table\(/, 'pd.pivot(', 'err'], [/keep="last"/, 'keep="first"', 'word'], [/keep="first"/, 'keep="last"', 'word'], [/\.drop_duplicates\(/, '.duplicated(', 'word'],
  [/\.(head|tail)\((\d+)\)/, (m, f, d) => `.${f}(${+d + 1})`, 'word'], [/\.(head|tail)\((\d+)\)/, (m, f, d) => `.${f}(${Math.max(1, +d - 1) === +d ? +d + 2 : +d - 1})`, 'word'],
  [/pd\.merge\((\w+), (\w+),/, 'pd.merge($2, $1,', 'err'], [/left_on=/, 'on=', 'err'], [/pd\.concat\(/, 'pd.merge(', 'err'],
  [/\[\[("[^"]+"(?:, "[^"]+")+)\]\]/, '[$1]', 'err'], [/ == /, ' = ', 'err'], [/\.groupby\(/, '.group_by(', 'err'], [/\.sort_values\(/, '.sort(', 'err'], [/\.value_counts\(\)/, '.value_count()', 'err'],
  [/\["([a-z_]+)"\]/, '[$1]', 'err'], [/\[\[("[^"]+"), "[^"]+"\]\]$/, '[[$1]]', 'word'], [/^(\w+)\[\[/, '$1.loc[[', 'err']
];
/** the column names of the problem's tables */
const colsOf = prob => [...new Set(Object.values(pdTables(prob)).flatMap(t => t.columns))];
/**
 * Wrong versions of the code: Map code → kind ('word' · 'col' · 'err'). 'col': another column of the table in place of one used
 * (a text column for a text one, a number column for a number one, when the table says which).
 */
export function pyMutants(prob, R) {
  const code = prob.code, out = new Map(), add = (s, k) => { if (s && s !== code && squash(s) !== squash(code) && !out.has(s)) out.set(s, k); };
  PY_SWAPS.forEach(([re, to, k]) => { if (re.test(code)) add(code.replace(re, to), k); });
  const ts = pdTables(prob), cols = colsOf(prob), kindOf = c => { for (const t of Object.values(ts)) { const i = t.columns.indexOf(c); if (i >= 0) { const v = t.rows.map(r => r[i]).find(x => x !== null && x !== undefined); return typeof v; } } return ''; };
  const used = cols.filter(c => code.includes(`"${c}"`));
  R.shuffle(used).slice(0, 2).forEach(c => {
    const free = cols.filter(x => x !== c && !used.includes(x)), same = free.filter(x => kindOf(x) === kindOf(c)).length ? free.filter(x => kindOf(x) === kindOf(c)) : free;
    if (same.length) add(code.replace(`"${c}"`, `"${R.pick(same)}"`), 'col');
  });
  return out;
}

/* ---------- 選択 ---------- */
/** { options: 4 codes, answer } or null: wrong ones of different kinds first (a slip that errors only when needed) */
export function pyChoiceTask(prob, R) {
  const m = pyMutants(prob, R), byKind = {};
  [...m].forEach(([s, k]) => (byKind[k] = byKind[k] || []).push(s));
  const picked = [];
  R.shuffle(Object.keys(byKind).filter(k => k !== 'err')).forEach(k => { if (picked.length < 3) picked.push(R.pick(byKind[k])); });
  R.shuffle([...m.keys()].filter(s => m.get(s) !== 'err')).forEach(s => { if (picked.length < 3 && !picked.includes(s)) picked.push(s); });
  R.shuffle([...m.keys()]).forEach(s => { if (picked.length < 2 && !picked.includes(s)) picked.push(s); });   // at most one that errors
  if (picked.length < 3) { const e = R.shuffle([...m.keys()].filter(s => !picked.includes(s))); while (picked.length < 3 && e.length) picked.push(e.pop()); }
  if (picked.length < 3) return null;
  const options = R.shuffle([prob.code, ...picked]);
  return { options, answer: options.indexOf(prob.code) };
}

/* ---------- 並べ替え ---------- */
/** a wrong piece: one piece changed (>= for <=, .tail( for .head(, another column …) so that the code means something else */
function trapPiece(pieces, prob, R) {
  const flat = pieces.flat(), cols = colsOf(prob), cands = [];
  flat.forEach(p => {
    PY_SWAPS.forEach(([re, to, k]) => { if (k === 'word') { const sp = ' ' + p + ' ', s = sp.replace(re, to).trim(); if (s !== p && s) cands.push(s); } });
    const c = cols.find(x => p.includes(`"${x}"`)); if (c) { const o = cols.filter(x => x !== c && !p.includes(`"${x}"`)); if (o.length) cands.push(p.replace(`"${c}"`, `"${R.pick(o)}"`)); }
  });
  return R.shuffle(cands.filter(s => !flat.includes(s)))[0] || null;
}
/** { chunks: [{ id, text, distractor, line }], answer: ids in order, lines: pieces per line, py: true } or null (fewer than 3 pieces) */
export function pyOrderTask(prob, R) {
  const lines = pyPieces(prob.code), flat = lines.flat();
  if (flat.length < 3) return null;
  const items = flat.map((text, i) => ({ id: 'c' + i, text, distractor: false }));
  const trap = trapPiece(lines, prob, R);
  if (trap) items.push({ id: 'x', text: trap, distractor: true });
  return { chunks: R.shuffle(items), answer: flat.map((_, i) => 'c' + i), lines: lines.map(l => l.length), py: true };
}
/** the code from the placed pieces (a new line where the model answer has one) */
export function pyOrderCode(task, placed) {
  const by = Object.fromEntries(task.chunks.map(c => [c.id, c.text])), texts = placed.map(id => by[id]).filter(x => x !== undefined), out = [];
  let i = 0;
  const lines = task.lines || [texts.length];
  lines.forEach((n, li) => { const part = texts.slice(i, li === lines.length - 1 ? undefined : i + n); i += n; if (part.length) out.push(joinPieces(part)); });
  return out.join('\n');
}
/** pieces side by side as code reads: no space after an opening bracket, none before . ) ] } , : */
const joinPieces = ps => ps.reduce((s, p, i) => s + (i && !/([[({]|\w=)$/.test(ps[i - 1]) && !/^[.)\]},:]/.test(p) ? ' ' : '') + p, '');
/** the same text as the model answer (spaces do not count) */
export const pySameText = (a, b) => squash(a) === squash(b);

/* ---------- 穴埋め ---------- */
/**
 * Two or three blanks of different kinds: a column name or a value (inside its quotes), a number, an operator, a function.
 * { parts: [text | { blank: i }], answers } or null.
 */
export function pyFillTask(prob, R) {
  const code = prob.code, toks = pyTokens(code), cands = [];
  toks.forEach((x, i) => {
    const prev = toks[i - 1];
    if (x.k === 's' && x.t.length > 2) cands.push({ at: x.at + 1, end: x.end - 1, kind: 'str' });
    else if (x.k === 'n') cands.push({ at: x.at, end: x.end, kind: 'num' });
    else if (x.k === 'o' && /^(==|!=|>=|<=|>|<|&|\|)$/.test(x.t)) cands.push({ at: x.at, end: x.end, kind: 'op' });
    else if (x.k === 'w' && prev && prev.t === '.' && toks[i + 1] && toks[i + 1].t === '(') cands.push({ at: x.at, end: x.end, kind: 'fn' });
  });
  if (cands.length < 2) return null;
  const want = cands.length >= 5 ? 3 : 2, picked = [], kinds = new Set();
  R.shuffle(cands).forEach(c => { if (picked.length < want && !kinds.has(c.kind)) { picked.push(c); kinds.add(c.kind); } });
  R.shuffle(cands).forEach(c => { if (picked.length < want && !picked.includes(c)) picked.push(c); });
  picked.sort((a, b) => a.at - b.at);
  const parts = [], answers = []; let last = 0;
  picked.forEach((c, i) => { parts.push(code.slice(last, c.at)); parts.push({ blank: i }); answers.push(code.slice(c.at, c.end)); last = c.end; });
  parts.push(code.slice(last));
  return { parts, answers };
}
export const pyFillCode = (task, vals) => task.parts.map(x => (typeof x === 'string' ? x : String(vals[x.blank] || '').trim())).join('');
/** each blank right? (spaces around do not count) */
export const pyFillMarks = (task, vals) => task.answers.map((a, i) => squash(vals[i] || '') === squash(a));

/* ---------- a problem ---------- */
/** a Python problem of one kind from one lesson (null if this one could not be made) */
export function qbPyOne(key, type, seed, n, a) {
  if (!qbPyOk(key)) return null;
  const R = makeRng(`qbpy|${seed}|${n}|${type}|${a}`), base = pdProblem(key, `QB${seed}|${n}|${type}|${a}`);
  const prob = Object.assign({}, base, { id: `qb:${seed}:${n}:${base.id}`, py: true, qb: true, qbType: type, qbN: n, kind: 'practice', test: true, stage: type === 'write' ? 'write' : type });
  if (type === 'choice') { const c = pyChoiceTask(prob, R); if (!c) return null; prob.choice = c; }
  else if (type === 'order') { const t = pyOrderTask(prob, R); if (!t) return null; prob.pyOrder = t; }
  else if (type === 'fill') { const t = pyFillTask(prob, R); if (!t) return null; prob.pyFill = t; }
  else prob.typed = true;   // 全部入力: code that errors is not a wrong answer
  return prob;
}
