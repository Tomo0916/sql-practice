#!/usr/bin/env node
/* =========================================================
 * tools-next/check.mjs — run before publishing:
 *     cd tools-next && npm install && node check.mjs
 *  1. every language file has exactly the keys of en.js, the same {placeholders},
 *     no Japanese left in other languages, furigana only in easy.js and well formed
 *  2. every lesson × 60 set codes: example + 5 practice problems, answers run,
 *     return rows, grade as correct; fill-in and ordering tasks are solvable
 *  3. diagnostics give specific advice for typical mistakes
 *  4. paper tests (A/B) can be generated
 *  5. textbook: every "common mistake" SQL really fails (error or different result)
 * ========================================================= */
import initSqlJs from 'sql.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { lessonState } from '../js/store.js';
import { SqlEngine, LESSON_BY_KEY, stagesOf, grade, todayCode, splitClauses } from '../js/engine.js';
import { diagnose, findFix } from '../js/diagnose.js';
import { LESSONS } from '../js/lessons.js';
import { cqQuiz, CQ_SETS, BLANK } from '../js/clauses.js';
import { mixSteps, mixProblems, MIX_RANGES, MIX_FORMATS, MIX_COUNTS, BASIC_BY_KEY } from '../js/basics.js';
import { usedKeys, ANALYSIS_KEY, ANALYSIS_LANGS } from './build-i18n.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
let errors = 0, warnings = 0;
const err = (...a) => { errors++; console.log('  ✗', ...a); };
const warn = (...a) => { warnings++; console.log('  !', ...a); };

/* ---------- 1. languages ---------- */
console.log('1. Language files');
const LANGS = ['ja', 'easy', 'en', 'ne', 'fr', 'my', 'bn', 'si', 'id', 'vi', 'zh'];
const dicts = {};
for (const l of LANGS) dicts[l] = (await import(path.join(here, '../i18n', l + '.js'))).default;
const en = dicts.en;
const need = usedKeys();
need.forEach(k => { if (!(k in en)) err(`en.js is missing "${k}" (used by the app)`); });
const KANA = /[぀-ヿ]/, CJK = /[぀-ヿ一-鿿]/;
const ph = s => [...new Set([...String(s).matchAll(/\{(\w+)\}/g)].map(m => m[1]))].sort().join();
for (const l of LANGS) {
  const d = dicts[l];
  Object.keys(en).forEach(k => { if (!(k in d) && !(ANALYSIS_KEY.test(k) && !ANALYSIS_LANGS.includes(l))) err(`${l}.js missing "${k}"`); });
  Object.keys(d).forEach(k => { if (!(k in en)) warn(`${l}.js has unused "${k}"`); });
  for (const [k, v] of Object.entries(d)) {
    if (typeof v !== 'string' || !v.trim()) { err(`${l}.js "${k}" is empty`); continue; }
    if (ph(v) !== ph(en[k])) err(`${l}.js "${k}" placeholders {${ph(v)}} ≠ English {${ph(en[k])}}`);
    const plain = v.replace(/\{[^{}|]+\|[^{}]+\}/g, '').replace(/`[^`]*`/g, '');   // `code` (SQL, data values) may stay as it is
    if (l !== 'ja' && l !== 'easy') {
      if (l === 'zh' ? KANA.test(plain) : CJK.test(plain)) err(`${l}.js "${k}" contains Japanese: ${v}`);
    }
    if (l !== 'easy' && /\{[^{}|]+\|[^{}]+\}/.test(v)) err(`${l}.js "${k}" uses furigana markup (only easy.js may)`);
    if (l === 'easy') {
      const open = (v.match(/\{/g) || []).length, close = (v.match(/\}/g) || []).length;
      if (open !== close) err(`easy.js "${k}" has unbalanced { }`);
      for (const m of v.matchAll(/\{([^{}|]+)\|([^{}]*)\}/g)) {
        if (!/^[ぁ-ゟー]+$/.test(m[2])) err(`easy.js "${k}": reading "${m[2]}" for ${m[1]} must be hiragana`);
      }
      // kanji outside ruby → reader may not be able to read it
      const bare = v.replace(/\{[^{}|]+\|[^{}]+\}/g, '').replace(/`[^`]*`/g, '').match(/[一-鿿]+/g);
      if (bare) err(`easy.js "${k}": kanji without furigana: ${bare.join(' ')}`);
    }
  }
}

/* ---------- 2. problems ---------- */
console.log('2. Problems (example + 5 practice) for 60 set codes');
const eng = new SqlEngine(await initSqlJs());
{ // CONCAT works as in MySQL (any number of arguments, NULL if one is NULL)
  const r = eng.runUser("SELECT CONCAT(name, ' - ', category), CONCAT('a', NULL) FROM products LIMIT 1;").values[0];
  if (r[0] !== 'Wireless Mouse - Electronics' || r[1] !== null) { console.log('✕ CONCAT:', r); errors++; }
}
const codes = [todayCode(), 'TEST', 'A7K2', 'CLASS-1'];
for (let i = 0; i < 56; i++) codes.push('C' + i);
const variety = {};
for (const L of LESSONS) {
  variety[L.key] = new Set();
  for (const code of codes) {
    const probs = eng.lessonProblems(L, code);
    if (probs.length !== 6) err(`${L.key} @${code}: ${probs.length} problems`);
    const stages = probs.map(p => p.stage).join();
    if (stages !== stagesOf(L).join()) err(`${L.key} @${code}: stages ${stages}`);
    if (!lessonState({ solved: Object.fromEntries(probs.map(p => [p.id, 1])) }, probs).done) err(`${L.key} @${code}: cannot be completed`);
    for (const p of probs) {
      variety[L.key].add(p.sql);
      const exp = eng.exec(p.sql);
      if (!exp || !exp.values.length) { err(`${L.key}: answer returns no rows: ${p.sql}`); continue; }
      if (!grade(eng.runUser(p.sql), exp, p.ordered, p.sql).ok) err(`${L.key}: answer does not grade as correct: ${p.sql}`);
      // a LEFT JOIN problem must not be solvable with INNER JOIN
      if (/\bLEFT JOIN\b/.test(p.sql)) { let ok = false; try { const s2 = p.sql.replace(/\bLEFT JOIN\b/g, 'INNER JOIN'); ok = grade(eng.runUser(s2), exp, p.ordered, s2).ok; } catch (e) { ok = false; } if (ok) err(`${L.key}: INNER JOIN also passes: ${p.sql}`); }
      p.steps.forEach(([k, s]) => { if (!(k in en)) err(`${L.key}: unknown step text ${k}`); try { eng.exec(s); } catch (e) { err(`${L.key}: step SQL fails: ${s}`); } });
      if (p.stage === 'fill') {
        const f = eng.fillTask(p);
        if (!f.answers.length || f.answers.some(a => !a)) err(`${L.key}: fill task without answers: ${p.sql}`);
        if (eng.fillSql(f, f.answers) !== p.sql) err(`${L.key}: fill task does not rebuild the answer: ${eng.fillSql(f, f.answers)} vs ${p.sql}`);
      }
      if (p.stage === 'order') {
        const o = eng.orderTask(p);
        if (!o) { err(`${L.key}: no ordering task for ${p.sql}`); continue; }
        const byId = Object.fromEntries(o.chunks.map(c => [c.id, c.text]));
        const s = o.answer.map(id => byId[id]).join(' ') + ';';
        if (!grade(eng.runUser(s), exp, p.ordered, s).ok) err(`${L.key}: ordering answer is wrong: ${s}`);
        const x = o.chunks.find(c => c.distractor);
        if (x) {
          const k = splitClauses(p.sql).length;
          // putting the trap piece in place of its twin must NOT be correct
          const kinds = o.answer.map(id => byId[id]);
          const twin = o.twin ? o.answer.indexOf(o.twin) : kinds.findIndex(t => t.split(' ')[0] === x.text.split(' ')[0] || (/^(INNER|LEFT)/.test(t) && /^(INNER|LEFT)/.test(x.text)) || (/^(WHERE|HAVING)/.test(t) && /^(WHERE|HAVING)/.test(x.text)));
          if (twin >= 0 && k) {
            const bad = kinds.slice(); bad[twin] = x.text;
            let ok = false; try { ok = grade(eng.runUser(bad.join(' ')), exp, p.ordered).ok; } catch (e) { ok = false; }
            if (ok) err(`${L.key}: trap piece also gives the right answer: ${x.text}`);
          }
        }
      }
      for (const l of LANGS) {
        const d = dicts[l];
        const L2 = LESSON_BY_KEY[p.lesson];
        const dk = L2.descKey ? L2.descKey(p.p) : `L.${p.lesson}.desc`;
        const desc = d[dk] || '';
        if (/\{(\w+)\}/.test(desc)) for (const m of desc.matchAll(/\{(\w+)\}/g)) {
          const k = m[1];
          if (/\|/.test(m[0])) continue;
          const view = Object.assign({}, p.p, L2.kind === 'join' ? { on: 1 } : {}, L2.view ? L2.view(p.p) : {}, L2.phrases ? L2.phrases(p.p) : {});
          if (!(k in view)) err(`${l}: ${dk} uses {${k}} which this lesson does not provide`);
        }
      }
    }
  }
}
for (const [k, s] of Object.entries(variety)) console.log(`   ${k.padEnd(12)} ${String(s.size).padStart(4)} different problems`);

/* ---------- 3. diagnostics ---------- */
console.log('3. Diagnostics');
const prob = Object.assign({}, eng.lessonProblems(LESSON_BY_KEY.limit, 'X')[0], { sql: "SELECT name, price FROM products WHERE category = 'Electronics' ORDER BY price DESC LIMIT 3;", ordered: true });
const exp = eng.exec(prob.sql);
const cases = [
  ["SELECT name, price FROM products WHERE category = Electronics", 'quote'],
  ['SELECT name price FROM products', 'missingComma'],
  ['SELECT nme FROM products', 'column'],
  ["SELECT name, price FROM products ORDER BY price DESC WHERE category = 'Electronics'", 'clauseOrder'],
  ['SELECT name、price FROM products', 'fullwidth'],
  ['SELECT name, price FROM product', 'table'],
  ["SELECT name, price FROM products WHERE category = 'Electronics' ORDER BY price ASC LIMIT 3", 'fix_dir'],
  ["SELECT name, price FROM products WHERE category='Electronics'", 'needOrder'],
  ['SELECT name, price, FROM products', 'trailingComma'],
  ['SELECT category FROM products WHERE COUNT(*) > 2 GROUP BY category', 'aggWhere'],
  ["SELECT name FROM products WHERE name = 'Pro", 'quoteOpen'],
  ["SELECT name, price FROM products WHERE category = \"Electronics\" ORDER BY price DESC LIMIT 3", null]
];
for (const [sql, want] of cases) {
  let g = null, e = null;
  try { g = grade(eng.runUser(sql), exp, prob.ordered, sql); } catch (x) { e = { code: x.code, message: x.message }; }
  const fix = g && !g.ok ? findFix(sql, s => eng.runUser(s), r => grade(r, exp, prob.ordered).ok) : null;
  const d = diagnose({ sql, error: e, grade: g, prob, fix });
  if (want && !d.items.some(i => i.key === want)) err(`"${sql}" → ${d.items.map(i => i.key).join(',') || '(nothing)'}, expected ${want}`);
  d.items.forEach(i => { if (!(('dx.' + i.key) in en)) err(`diagnosis key dx.${i.key} has no text`); });
}
try { eng.runUser('DROP TABLE products'); err('DROP was not blocked'); } catch (e) { if (e.code !== 'onlySelect') err('DROP gave the wrong error'); }
{ const r = eng.runUser('DELETE FROM products WHERE price < 2000;'); if (!r.dml || r.dml.changed < 1 || r.values.length >= 10) err('DELETE did not show the changed table'); }
if (eng.values('SELECT COUNT(*) FROM products')[0][0] !== 10) err('products table was modified');

/* ---------- 4. paper tests ---------- */
console.log('4. Paper tests');
const all = LESSONS.filter(l => l.kind !== 'quiz' && !l.noTest).map(l => l.key);
for (const code of ['T1', 'T2', 'T3']) for (const type of ['write', 'predict', 'mix']) {
  const a = eng.makeTest({ lessons: all, per: 2, type, code, version: 'A' });
  const b = eng.makeTest({ lessons: all, per: 2, type, code, version: 'B' });
  if (a.questions.length < all.length * 2 - 2) warn(`test ${code}/${type}: only ${a.questions.length} questions`);
  if (a.questions.length !== b.questions.length) warn(`test ${code}/${type}: A has ${a.questions.length}, B has ${b.questions.length}`);
  const same = a.questions.filter((q, i) => b.questions[i] && q.sql === b.questions[i].sql).length;
  if (same > a.questions.length / 3) warn(`test ${code}/${type}: versions A and B share ${same} identical questions`);
}

/* ---------- 5. data-analysis course texts ---------- */
console.log('5. Data-analysis texts (statistics basics, Excel / Python guides)');
{
  const { STAT, GUIDE } = await import('../js/analysis-content.js');
  const texts = [];
  for (const [k, c] of Object.entries(STAT)) for (const l of ['en', 'ja', 'easy']) { if (!c[l]) err(`STAT ${k} has no ${l}`); else c[l].forEach(([, x]) => (Array.isArray(x) ? x : [x]).forEach(s => texts.push([`STAT ${k}`, l, s]))); }
  for (const [k, vs] of Object.entries(GUIDE)) for (const [w, tools] of Object.entries(vs)) for (const [tool, steps] of Object.entries(tools)) steps.forEach((s, i) => {
    for (const l of ['en', 'ja', 'easy']) { if (!s[l]) err(`GUIDE ${k}/${w}/${tool} step ${i + 1} has no ${l}`); else texts.push([`GUIDE ${k}/${w}/${tool} ${i + 1}`, l, s[l]]); }
    // every {name} in a guide must be a parameter of that problem
    const L = LESSON_BY_KEY[k];
    for (const p of eng.lessonProblems(L, 'TEST1').filter(p => (p.p.w || '_') === w || w === '_')) {
      for (const m of [s.en, s.code || ''].join(' ').matchAll(/\{(\w+)\}/g)) if (!(m[1] in p.p)) err(`GUIDE ${k}/${w}/${tool} step ${i + 1} uses {${m[1]}}, not a parameter`);
    }
  });
  for (const [where, l, s] of texts) {
    if (l === 'easy') { const bare = s.replace(/\{[^{}|]+\|[^{}]+\}/g, '').match(/[一-鿿]+/g); if (bare) err(`${where} (easy): kanji without furigana: ${bare.join(' ')}`); }
    if (l === 'en' && /[぀-ヿ一-鿿]/.test(s.replace(/\{[^{}|]+\|[^{}]+\}/g, ''))) err(`${where} (en) contains Japanese`);
  }
}

console.log('6. Ordering drill (40 problems per lesson and level)');
{
  const ok = eng.drillLessons();
  for (const L of LESSONS.filter(l => ok.has(l.key))) {
    const ids = new Set();
    for (const level of [1, 2]) for (let i = 0; i < 40; i++) {
      const p = eng.drillProblem(L, `drill-check|${L.key}|${level}|${i}`, level);
      if (!p) { err(`drill ${L.key}: no problem for seed ${i}`); continue; }
      ids.add(p.id);
      const o = eng.orderTask(p);
      if (level === 2 && !o.fine) warn(`drill ${L.key}: level 2 fell back to clauses: ${p.sql}`);
      const byId = Object.fromEntries(o.chunks.map(c => [c.id, c.text]));
      const exp = eng.exec(p.sql), sql = o.answer.map(id => byId[id]).join(' ') + ';';
      if (!grade(eng.runUser(sql), exp, p.ordered, sql).ok) err(`drill ${L.key}: answer does not rebuild: ${sql}`);
      const x = o.chunks.find(c => c.distractor);
      if (x && o.twin) { const bad = o.answer.map(id => (id === o.twin ? x.text : byId[id])); let g = false; try { g = grade(eng.runUser(bad.join(' ')), exp, p.ordered).ok; } catch (e) { g = false; } if (g) err(`drill ${L.key}: trap also right: ${x.text}`); }
    }
    console.log(`   ${L.key.padEnd(13)} ${String(ids.size).padStart(3)} different drill problems in 80 tries`);
  }
}

console.log('7. Class problem formats');
{
  const { normFormat, stagesFor } = await import('../js/engine.js');
  const fmts = [{ demo: true, fill: 0, order1: 2, order2: 1, write: 1 }, { demo: false, fill: 0, order1: 2, order2: 2, write: 0 }, { demo: true, fill: 2, order1: 0, order2: 0, write: 3 }, { demo: false, fill: 1, order1: 5, order2: 5, write: 5 }];
  let sets = 0, short = 0;
  for (const f of fmts) for (const L of LESSONS) for (const code of ['F1', 'F2']) {
    const want = stagesFor(L, f), probs = eng.lessonProblems(L, code, f);
    sets++;
    if (probs.length < want.length) short++;
    if (!probs.length) err(`format ${JSON.stringify(f)} ${L.key}: no problems`);
    probs.forEach(p => {
      if (p.stage === 'order') {
        const o = eng.orderTask(p);
        if (!o) { err(`format ${L.key}: no ordering task`); return; }
        if (p.level === 2 && !o.fine) warn(`format ${L.key}: level 2 fell back to clauses`);
        const byId = Object.fromEntries(o.chunks.map(c => [c.id, c.text])), sql = o.answer.map(id => byId[id]).join(' ') + ';';
        if (!grade(eng.runUser(sql), eng.exec(p.sql), p.ordered, sql).ok) err(`format ${L.key}: order answer wrong: ${sql}`);
      }
    });
    // done only when every problem is solved
    const prog = { solved: Object.fromEntries(probs.slice(1).map(p => [p.id, 1])) };
    if (probs.length > 1 && lessonState(prog, probs).done) err(`format ${L.key}: done before every problem is solved`);
    prog.solved[probs[0].id] = 1;
    if (!lessonState(prog, probs).done) err(`format ${L.key}: not done after solving every problem`);
  }
  if (normFormat({ demo: true, fill: 1, order1: 1, order2: 1, write: 2 }) !== null) err('the standard format must be stored as null');
  console.log(`   ${sets} lesson sets; ${short} have fewer problems than asked (lessons with few patterns)`);
}

console.log('8. Lectures');
{
  const { LECTURES } = await import('../js/lectures.js');
  const { topicsOf } = await import('../js/lecture-topics.js');
  const { quizAnswer } = await import('../js/lecture-kit.js');
  const texts = [];
  let v2 = 0, v3 = 0;
  /** the lesson that teaches a keyword first: a lecture in the new form uses none before it */
  const FIRST_TAUGHT = [['AS', 'alias'], ['WHERE', 'where'], ['AND', 'andor'], ['OR', 'andor'], ['NOT', 'andor'], ['BETWEEN', 'between'], ['IN', 'between'], ['LIKE', 'like'], ['IS', 'null'],
    ['ORDER BY', 'orderby'], ['DESC', 'orderby'], ['DISTINCT', 'distinct'], ['LIMIT', 'limit'], ['OFFSET', 'limit'], ['UNION', 'setops'], ['INSERT', 'insert'], ['UPDATE', 'update'], ['DELETE', 'delete'],
    ['COUNT', 'aggfn'], ['SUM', 'aggfn'], ['AVG', 'aggfn'], ['MAX', 'aggfn'], ['MIN', 'aggfn'], ['GROUP BY', 'groupby'], ['HAVING', 'having'], ['CASE', 'case'], ['ROUND', 'calc'], ['COALESCE', 'coalesce'],
    ['JOIN', 'inner'], ['LEFT JOIN', 'left'], ['WITH', 'with'], ['OVER', 'window']];
  for (const [key, L] of Object.entries(LECTURES)) {
    const lesson = LESSON_BY_KEY[key];
    if (!lesson) { err(`lecture ${key}: no such lesson`); continue; }
    const t3 = (where, x) => { for (const l of ['en', 'ja', 'easy']) { if (!x || !x[l]) err(`lecture ${key} ${where}: no ${l}`); else texts.push([`lecture ${key} ${where}`, l, x[l]]); } };
    const table = (where, fn) => { try { const st = fn(eng); if (!st.rows.length) err(`lecture ${key} ${where}: empty table`); return st; } catch (e) { err(`lecture ${key} ${where}: table fails: ${e.message}`); return null; } };
    t3('goal', L.goal);
    const covered = new Set();
    L.slides.forEach((sl, i) => {
      (sl.notes || []).forEach((n, j) => t3(`slide ${i + 1} note ${j + 1}`, n));
      (sl.items || []).forEach((n, j) => t3(`slide ${i + 1} point ${j + 1}`, n));
      if (sl.title) t3(`slide ${i + 1} title`, sl.title);
      if (sl.type === 'recap') { if (sl.before) t3(`slide ${i + 1} before`, sl.before); t3(`slide ${i + 1} today`, sl.today); }
      (sl.forms || []).forEach((f, j) => { t3(`slide ${i + 1} form ${j + 1}`, f.label); (f.covers || []).forEach(c => covered.add(c)); });
      if (sl.type === 'practice') (sl.items || []).forEach((n, j) => t3(`slide ${i + 1} summary ${j + 1}`, n));
      if (sl.type === 'scene' && sl.answer) { try { eng.exec(sl.answer); } catch (e) { err(`lecture ${key}: the scene's answer fails: ${sl.answer}`); } }
      if (sl.why) t3(`slide ${i + 1} why`, sl.why);
      (sl.covers || []).forEach(c => covered.add(c));
      [sl, ...(sl.frames || [])].forEach(x => (x.side || []).forEach((fn, j) => table(`slide ${i + 1} side table ${j + 1}`, fn)));
      if (sl.type === 'scene') { t3(`slide ${i + 1} who`, sl.who); t3(`slide ${i + 1} ask`, sl.ask); if (sl.table) table(`slide ${i + 1}`, sl.table); }
      if (sl.type === 'mistake') {
        let w = null, r = null;
        try { w = eng.exec(sl.wrong); } catch (e) { w = 'error'; }
        try { r = eng.exec(sl.right); } catch (e) { err(`lecture ${key}: the right SQL fails: ${sl.right}`); }
        if (w !== 'error' && r && JSON.stringify(w) === JSON.stringify(r)) err(`lecture ${key}: the wrong SQL gives the right result: ${sl.wrong}`);
        // what the text says happens is what SQLite does (ADR 0020): 「エラーになる」 only for SQL that fails here
        const said = [sl.why && sl.why.ja, sl.title && sl.title.ja].filter(Boolean).join(' ');
        const no = /エラー(には|に|は)?(ならない|出ない)/.test(said), other = /(ほかの|他の|多くの)\s*(DB|データベース)/.test(said);
        if (w !== 'error' && /エラー/.test(said) && !no && !other) err(`lecture ${key}: the text says it is an error, but SQLite runs it: ${sl.wrong}`);
        if (w === 'error' && no) err(`lecture ${key}: the text says it is not an error, but SQLite stops: ${sl.wrong}`);
        if (sl.expect !== undefined && !['error', 'rows'].includes(sl.expect)) err(`lecture ${key}: expect is 'error' or 'rows'`);
        if (sl.expect === 'error' && w !== 'error') err(`lecture ${key}: expect 'error', but SQLite runs it: ${sl.wrong}`);
        if (sl.expect === 'rows' && w === 'error') err(`lecture ${key}: expect 'rows', but SQLite stops: ${sl.wrong}`);
      }
      if (sl.type === 'quiz') {
        t3(`slide ${i + 1} question`, sl.q);
        sl.choices.forEach((c, j) => { if (typeof c !== 'string') t3(`slide ${i + 1} choice ${j + 1}`, c); });
        if (sl.sql) { try { eng.exec(sl.sql); } catch (e) { err(`lecture ${key} quiz: the SQL fails: ${sl.sql}`); } if (sl.mark && !sl.sql.includes(sl.mark)) err(`lecture ${key} quiz: “${sl.mark}” is not in the SQL`); }
        let a = -1; try { a = quizAnswer(sl, eng); } catch (e) { err(`lecture ${key} quiz: the answer fails: ${e.message}`); }
        if (!(a >= 0 && a < sl.choices.length)) err(`lecture ${key} quiz: the answer is not one of the choices`);
        if (new Set(sl.choices.map(c => (typeof c === 'string' ? c : c.en))).size !== sl.choices.length) err(`lecture ${key} quiz: the same choice twice`);
        if (sl.table) table(`quiz`, sl.table);
        if (sl.before) table(`quiz (before)`, sl.before);
      }
      (sl.frames || []).forEach((f, j) => {
        t3(`slide ${i + 1} frame ${j + 1}`, f.cap);
        if (sl.cases) { if (!f.label) err(`lecture ${key} slide ${i + 1} case ${j + 1}: no label`); else t3(`slide ${i + 1} case ${j + 1} label`, f.label); }
        (f.covers || []).forEach(c => covered.add(c));
        if (f.sql) {
          try { eng.exec(f.sql); } catch (e) { err(`lecture ${key} frame ${j + 1}: the SQL fails: ${f.sql}`); }
          if (f.mark && !f.sql.includes(f.mark)) err(`lecture ${key} frame ${j + 1}: “${f.mark}” is not in the SQL`);
        } else if (lesson.syntax) err(`lecture ${key} slide ${i + 1} frame ${j + 1}: no SQL`);
        const st = table(`slide ${i + 1} frame ${j + 1}`, f.table);
        // a case shows what its SQL returns: the kept rows (✓), or the whole table when no row is marked
        if (st && sl.cases && f.sql && !f.sql.includes(';\n')) {
          const res = eng.exec(f.sql) || { values: [] }, marked = st.rows.some(r => ['pass', 'fail', 'take', 'skip', 'cut'].includes(r.cls));
          const shown = marked ? st.rows.filter(r => r.cls === 'pass' || r.cls === 'take').length : st.rows.length;
          if (st.rows.some(r => r.cls === 'take') && JSON.stringify(st.rows.filter(r => r.cls === 'take').map(r => r.cells.join())) !== JSON.stringify(res.values.map(v => v.filter((x, i) => res.columns[i] !== 'id').join()))) err(`lecture ${key} slide ${i + 1} case ${j + 1}: the rows taken are not the ones the SQL returns`);
          if (shown !== res.values.length) err(`lecture ${key} slide ${i + 1} case ${j + 1}: the table shows ${shown} rows, the SQL returns ${res.values.length}`);
        }
      });
    });
    /* the form of 2026-12 (ADR 0020): “the first 3 minutes” — one idea, at most 11 screens, in a fixed order */
    if (L.form === 3) {
      v3++;
      const types = L.slides.map(sl => (sl.cases ? 'cases' : sl.type));
      // a lesson without SQL syntax (Lesson 0) may still list the ways to read on a syntax slide (with a title of its own)
      const order = ['recap', 'scene', 'quiz', 'anim', ...(lesson.syntax || types.includes('syntax') ? ['syntax'] : []), 'cases', ...(lesson.syntax ? ['mistake'] : []), 'practice'];
      if (types.join() !== order.join()) err(`lecture ${key}: the slides are ${types.join(' → ')}; the new form is ${order.join(' → ')}`);
      const screens = L.slides.reduce((n, sl) => n + (sl.frames ? sl.frames.length : 1), 0);   // a quiz and its answer are one screen
      if (screens > 11) err(`lecture ${key}: ${screens} screens — the new form has 11 at most (one idea; the rest goes to the example and the textbook)`);
      const anim = L.slides.find(sl => sl.type === 'anim' && !sl.cases), cases = L.slides.find(sl => sl.cases), recap = L.slides[0], scene = L.slides[1], end = L.slides[L.slides.length - 1];
      if (anim && (anim.frames.length < 2 || anim.frames.length > 4)) err(`lecture ${key}: the animation has ${anim.frames.length} frames (2–4)`);
      if (cases && (cases.frames.length < 2 || cases.frames.length > 3)) err(`lecture ${key}: ${cases.frames.length} cases — show 2 or 3 whose results differ; the other ways go on the syntax slide (forms)`);
      if (recap && recap.type === 'recap' && !recap.before && LESSONS.findIndex(l => l.key === key) > 0) err(`lecture ${key}: the first slide says what came before (before)`);
      if (end && end.type === 'practice' && !(end.items && end.items.length >= 2 && end.items.length <= 3)) err(`lecture ${key}: the last slide sums up in 2 or 3 lines (items)`);
      // the scene's question is answered by the end of the animation: the same result
      if (scene && scene.type === 'scene' && lesson.syntax) {
        const last = anim && [...anim.frames].reverse().find(f => f.sql);
        if (!scene.answer) err(`lecture ${key}: the scene has no answer (the SQL that answers it)`);
        else if (!last) err(`lecture ${key}: the animation shows no SQL`);
        else { let a = null, b = null; try { a = JSON.stringify(eng.exec(scene.answer)); b = JSON.stringify(eng.exec(last.sql)); } catch (e) { /* reported above */ }
          if (a !== b) err(`lecture ${key}: the animation does not end with the scene's answer (${scene.answer})`); }
      }
      L.slides.filter(sl => sl.type === 'mistake').forEach(sl => { if (!sl.expect) err(`lecture ${key}: the mistake says what SQLite does (expect: 'error' or 'rows')`); });
      // no keyword before the lesson that teaches it
      const at = LESSONS.findIndex(l => l.key === key), strip = q => String(q).replace(/'[^']*'/g, "''");
      const sqls = L.slides.flatMap(sl => [sl.answer, sl.sql, sl.wrong, sl.right, ...(sl.frames || []).map(f => f.sql)]).filter(q => typeof q === 'string');
      for (const [kw, from] of FIRST_TAUGHT) { const k = LESSONS.findIndex(l => l.key === from), re = new RegExp(`\\b${kw.replace(' ', '\\s+')}\\b`);
        if (k > at && sqls.some(q => re.test(strip(q)))) err(`lecture ${key}: uses ${kw}, which Lesson ${LESSON_BY_KEY[from].no} teaches later`); }
    } else if (L.slides.some(sl => sl.type === 'scene')) {
      v2++;
      const types = L.slides.map(sl => (sl.cases ? 'cases' : sl.type));
      for (const need of ['scene', 'anim', 'cases', 'quiz', 'points', 'practice', ...(lesson.syntax ? ['syntax', 'mistake'] : [])]) if (!types.includes(need)) err(`lecture ${key}: no “${need}” slide`);
      if (types[0] !== 'scene' || types[types.length - 1] !== 'practice') err(`lecture ${key}: starts with the scene and ends with the practice slide`);
    }
    /* every topic the lesson's problems can have is covered (a case, or a way to write it on the syntax slide) */
    if (L.slides.some(sl => sl.type === 'scene')) {
      const used = new Set();
      const add = p => { if (p) topicsOf(key, p).forEach(t => used.add(t)); };
      if (lesson.demo) add(lesson.demo.p);
      for (let n = 0; n < 60; n++) eng.lessonProblems(lesson, 'LT' + n).forEach(pr => add(pr.p));
      for (const t of used) if (!covered.has(t)) err(`lecture ${key}: the problems use “${t}”, but no slide covers it (add a case with covers: ['${t}'])`);
      for (const t of covered) if (!used.has(t)) warn(`lecture ${key}: a slide covers “${t}”, which no problem uses`);
    }
  }
  for (const [where, l, s] of texts) {
    if (l === 'easy') { const bare = s.replace(/\{[^{}|]+\|[^{}]+\}/g, '').match(/[一-鿿]+/g); if (bare) err(`${where} (easy): kanji without furigana: ${bare.join(' ')}`); }
    if (l === 'en' && /[぀-ヿ一-鿿]/.test(s)) err(`${where} (en) contains Japanese`);
  }
  const without = LESSONS.filter(l => !LECTURES[l.key]).map(l => l.no);
  console.log(`   ${Object.keys(LECTURES).length} lectures (${v3} in the form of ADR 0020, ${v2} in the form before); lessons without one yet: ${without.join(', ') || 'none'}`);
}

console.log('9. Table library');
{
  const { ALL_TABLES, listedTables } = await import('../js/datasets.js');
  const listed = new Set(listedTables()), used = new Set();
  for (const L of LESSONS) for (const code of ['TEST1', 'X', 'ABC']) eng.lessonProblems(L, code).forEach(p => (p.tables || []).forEach(n => used.add(n)));
  for (const n of used) if (!listed.has(n)) err(`table ${n} is used by a problem but not in the table library`);
  for (const n of listed) {
    const d = eng.tableData(n), a = ALL_TABLES[n];
    if (JSON.stringify(d.values) !== JSON.stringify(a.rows) || JSON.stringify(d.columns) !== JSON.stringify(a.columns.map(c => c[0]))) err(`table ${n}: library data differs from the database`);
  }
  console.log(`   ${listed.size} tables listed; ${used.size} used by problems`);
}
console.log('10. Other answers (別解)');
{
  const { altAnswers, ALT_RULES } = await import('../js/alt.js');
  const used = new Set(); let n = 0, withAlt = 0;
  for (const L of LESSONS) {
    if (L.kind === 'quiz') continue;
    for (const code of ['TEST1', 'X', 'ABC']) for (const p of eng.lessonProblems(L, code)) {
      const alts = altAnswers(eng, p); n++; if (alts.length) withAlt++;
      for (const a of alts) {
        used.add(a.rule);
        if (!Object.values(dicts).every(d => d['alt.' + a.rule])) err(`alt rule ${a.rule}: no note text`);
        if (a.sql.replace(/\s+/g, ' ') === p.sql.replace(/\s+/g, ' ')) err(`alt ${a.rule} for ${p.id} is the model answer`);
      }
    }
  }
  const unused = ALT_RULES.filter(r => !used.has(r));
  if (unused.length) warn(`alt rules never used: ${unused.join(', ')}`);
  console.log(`   ${withAlt} of ${n} problems have other answers; ${used.size}/${ALT_RULES.length} rules used`);
}
console.log('11. Check tests (確認テスト)');
{
  const { encodeCheck, decodeCheck, buildCheck, checkCounts, checkLessons, CHECK_PRESETS, CHECK_MAXES } = await import('../js/check.js');
  let tests = 0;
  const all = checkLessons().map(l => l.key);
  for (const [pk, f] of Object.entries(CHECK_PRESETS)) for (const max of CHECK_MAXES) for (const ls of [all, ['where'], ['types', 'an_hist'], ['inner', 'left', 'antijoin']]) {
    const cfg = { lessons: ls, f, max, seed: 'AB12' };
    const code = encodeCheck(cfg), back = decodeCheck(code);
    if (!back || encodeCheck(back) !== code) err(`check test code does not round-trip: ${code}`);
    const items = buildCheck(eng, back, 'AB12'), cnt = checkCounts(back);
    if (items.length > cnt.n) err(`check test ${code}: ${items.length} problems, more than ${cnt.n}`);
    if (items.length < Math.min(cnt.n, ls.length)) warn(`check test ${code}: only ${items.length} of ${cnt.n} problems`);
    if (new Set(items.map(p => p.id)).size !== items.length) err(`check test ${code}: two problems share an id`);
    if (items.some(p => p.stage === 'demo' || !p.test || !p.id.startsWith('check:'))) err(`check test ${code}: a problem is not a test copy`);
    if (JSON.stringify(buildCheck(eng, back, 'AB12').map(p => p.id)) !== JSON.stringify(items.map(p => p.id))) err(`check test ${code}: not the same problems for the same seed`);
    tests++;
  }
  if (decodeCheck('nope~0000~5~') || decodeCheck('')) err('a bad check test code was accepted');
  console.log(`   ${tests} test settings built`);
}

// ---------- quick test: same problems for everyone, swaps, pass line, time limit ----------
{
  const { newQuick, quickProblems, quickProgress, quickPhase, simpleSlots, detailSlots, applySwaps, nextFree, slotProblems, kindsOf, KINDS, QUICK_PRESETS, QUICK_COUNTS } = await import('../js/quick.js');
  const { checkLessons } = await import('../js/check.js');
  let n = 0;
  const check = (slots, seed, label) => {
    const probs = slotProblems(eng, seed, slots);
    if (probs.length !== slots.length) err(`quick test ${label}: a slot has no problem`);
    if (new Set(probs.map(p => p.sql)).size !== probs.length) err(`quick test ${label}: the same problem twice`);
    slots.forEach((x, j) => { const p = probs[j]; if (p && p.lesson !== x.k) err(`quick test ${label}: slot ${j} is from another lesson`); if (p && x.st === 'fill' && p.stage !== 'fill') err(`quick test ${label}: a fill-in slot gave ${p.stage}`); });
    let sw = slots;
    if (slots.length) { const i = nextFree(eng, slots, 0, seed); if (i !== null) { sw = applySwaps(eng, slots, { 0: i }, seed); if (sw[0].i !== i || slotProblems(eng, seed, sw)[0].sql === probs[0].sql) err(`quick test ${label}: swapping did not give a new problem`); } }
    const q = newQuick({ seed, slots: sw, pass: 1, limit: 5 }, Date.parse('2026-01-01T00:00:00Z'));
    const a = quickProblems(eng, q), b2 = quickProblems(eng, JSON.parse(JSON.stringify(q)));
    if (a.length !== q.n || JSON.stringify(a.map(p => p.sql)) !== JSON.stringify(slotProblems(eng, seed, sw).map(p => p.sql))) err(`quick test ${label}: not the problems the teacher saw`);
    if (JSON.stringify(a.map(p => p.sql)) !== JSON.stringify(b2.map(p => p.sql))) err(`quick test ${label}: not the same problems for everyone`);
    if (a.some((p, i) => p.id !== `quick:${q.id}:${i}` || !p.test || p.stage === 'demo')) err(`quick test ${label}: bad problem ids`);
    for (const p of a) if (p.stage !== 'quiz' && !grade(eng.runUser(p.sql), eng.runUser(p.sql), p.ordered, p.sql).ok) err(`quick test ${label}: answer does not grade: ${p.sql}`);
    if (quickPhase(q, Date.parse('2026-01-01T00:00:02Z')) !== 'wait' || quickPhase(q, Date.parse('2026-01-01T00:01:00Z')) !== 'run' || quickPhase(q, Date.parse('2026-01-01T00:06:00Z')) !== 'up') err(`quick test ${label}: countdown / time limit phases are wrong`);
    n++;
  };
  const all = checkLessons().map(l => l.key);
  for (const kind of QUICK_PRESETS) for (const max of QUICK_COUNTS) {
    const ls = all.slice(n % 30, n % 30 + 2), seed = 'S' + n;
    const slots = simpleSlots(eng, ls, max, kind, seed);
    if (slots.length !== max) err(`quick test (easy ${kind} ×${max}, ${ls}): ${slots.length} problems`);
    check(slots, seed, `easy ${kind} ×${max}`);
  }
  for (const k of all) {   // detailed: every kind a lesson has, 2 each
    const per = { [k]: Object.fromEntries(KINDS.map(st => [st, 2])) }, seed = 'D' + k;
    const slots = detailSlots(eng, per, [k], seed);
    if (slots.length < 2 * kindsOf(k).length - 1) warn(`quick test (detailed ${k}): only ${slots.length} problems for ${kindsOf(k).join(', ')}`);
    check(slots, seed, `detailed ${k}`);
  }
  // pass line 1 of 2, time limit: answers after the end (+5 s) do not count
  const q = { id: 'QQ', n: 2, pass: 1, at: '2026-01-01T00:00:00Z', end: '2026-01-01T00:05:00Z' };
  const log = [{ user_id: 'u', problem_id: 'quick:QQ:0', ok: false, created_at: '2026-01-01T00:01:00Z' }, { user_id: 'u', problem_id: 'quick:QQ:0', ok: true, created_at: '2026-01-01T00:02:00Z' }, { user_id: 'u', problem_id: 'quick:QQ:1', ok: true, created_at: '2026-01-01T00:03:00Z' },
    { user_id: 'v', problem_id: 'quick:QQ:1', ok: true, created_at: '2026-01-01T00:06:00Z' }, { user_id: 'w', problem_id: 'quick:OLD:0', ok: true, created_at: '2026-01-01T00:03:00Z' }];
  const pr = quickProgress(log, q);
  if (pr.get('u').done !== '2026-01-01T00:02:00Z' || pr.get('u').all !== '2026-01-01T00:03:00Z' || pr.has('v') || pr.has('w')) err('quick test: who has passed is wrong');
  // review by pattern: the ladder, the gaps, what is picked, and a problem for every pattern in every format
  {
    const M = await import('../js/mastery.js'), { topicsOf } = await import('../js/lecture-topics.js');
    const D = M.DAY, t0 = 1000 * D, W = LESSON_BY_KEY.where, top = M.ladderOf(W).length - 1;
    if (M.ladderOf(W).join() !== 'fill,order2,write' || M.ladderOf(LESSON_BY_KEY.intro).join() !== 'quiz') err('review: the ladder of formats is wrong');
    let st = M.patResult(null, W, true, t0);                       // a new pattern starts one step below writing
    if (st.f !== top || st.due !== t0 + D || M.patLevel(st, W) !== 1) err('review: a right answer does not move up to writing');
    st = M.patResult(st, W, true, t0 + D); if (st.due !== t0 + 2 * D || M.patLevel(st, W) !== 2) err('review: the first gap is not 1 day');
    st = M.patResult(st, W, true, t0 + 2 * D); if (st.due !== t0 + 5 * D) err('review: the second gap is not 3 days');
    st = M.patResult(st, W, true, t0 + 5 * D); if (st.due !== t0 + 12 * D || M.patLevel(st, W) !== 3) err('review: the third gap is not 7 days, or the pattern is not mastered');
    const bad = M.patResult(st, W, false, t0 + 12 * D);
    if (bad.f !== top - 1 || bad.s !== 0 || bad.due !== t0 + 13 * D || bad.ng !== 1 || st.f !== top) err('review: a wrong answer does not go one step down (or changes the old state)');
    if (M.patResult({ f: 0, s: 0, n: 1 }, W, false, t0).f !== 0) err('review: the ladder goes below its first step');
    // what is waiting: lessons finished before today; due first, a few new ones mixed in
    const prog = { lessons: { where: { done: t0 - D }, select: { done: t0 - D }, orderby: { done: t0 } }, pat: {} };
    const w0 = M.patWaiting(prog, t0, eng);
    if (w0.due.length || !w0.fresh.length || w0.fresh.some(x => x.lesson === 'orderby')) err('review: a lesson finished today is reviewed today, or nothing is new');
    w0.fresh.filter(x => x.lesson === 'where').forEach((x, i) => { prog.pat[x.key] = { f: top, s: 1, n: 2, ng: 0, due: t0 - i * D, last: t0 - 5 * D }; });
    const pick = M.patPick(prog, t0, eng);
    if (pick.length !== M.REVIEW_N || pick.filter(x => !x.st).length !== 1 || new Set(pick.map(x => x.key)).size !== pick.length) err(`review: a round is not ${M.REVIEW_N} patterns with the new ones mixed in`);
    // every pattern of every lesson can be asked in every format of its ladder
    let miss = 0, total = 0;
    for (const l of LESSONS) for (const topic of M.patternsOf(l.key, eng).list) for (let f = 0; f < M.ladderOf(l).length; f++) for (const seed of ['a', 'b']) {
      const pr = M.patProblem(eng, l.key, topic, { f }, seed), tok = M.ladderOf(l)[f]; total++;
      if (pr.stage !== (tok.startsWith('order') ? 'order' : tok) || (pr.p && !l.fixed && !topicsOf(l.key, pr.p).includes(topic)) || !eng.exec(pr.sql)) { miss++; if (miss < 4) err(`review: Lesson ${l.no}, pattern "${topic}", ${tok}: no problem of that pattern and format`); }
    }
    if (!miss) console.log(`   review by pattern: ${LESSONS.reduce((a, l) => a + M.patternsOf(l.key, eng).list.length, 0)} patterns, ${total} problems made`);
    // one table, many queries: every problem uses the chosen table, in lesson order, in the chosen format
    for (const set of M.tableSets(eng)) for (const tok of ['fill', 'order2', 'write']) {
      const c = M.tableCourse(eng, set.key, set.lessons, tok, set.join ? 1 : 2, 'ck');
      const order = c.map(p => LESSONS.findIndex(l => l.key === p.lesson));
      if (c.some(p => p.tables.some(t => !set.tables.includes(t)))) err(`one table: a problem for ${set.key} uses another table`);
      if (new Set(c.map(p => p.lesson)).size !== set.lessons.length || order.some((x, i) => i && x < order[i - 1]) || new Set(c.map(p => p.sql)).size !== c.length) err(`one table: ${set.key} (${tok}) misses a lesson, is out of order, or repeats a query`);
      if (!set.join && c.length !== set.lessons.length * 2) err(`one table: ${set.key} (${tok}) does not give 2 problems per lesson`);
      if (tok === 'write' && c.some(p => p.stage !== 'write')) err(`one table: ${set.key} is not all writing`);
    }
    if (LESSONS.some(l => M.patternsOf(l.key, eng).list.length > 1 && M.patternsOf(l.key, eng).list.some(tp => !M.patLabel(l.key, tp)))) err('review: a pattern has no name (a case label in the lecture)');
  }
  // a quick test on one table: every problem uses it, lessons that cannot use it are left out, and the students get the same problems
  {
    const { tableLessons, kindPool } = await import('../js/quick.js');
    for (const tb of ['movies', 'shop']) {
      const ls = ['where', 'orderby', 'groupby', 'inner', 'left'], can = tableLessons(eng, tb);
      const slots = simpleSlots(eng, ls, 5, 'mix', 'TB', tb), probs = slotProblems(eng, 'TB', slots, tb);
      const names = tb === 'shop' ? ['customers', 'orders'] : [tb];   // (a pair of tables: the JOIN lessons only, at least one query each; ADR 0041 gave them more than one)
      if ((tb === 'shop' ? probs.length < 2 : probs.length !== 5) || probs.some(p => p.tables.some(t => !names.includes(t))) || slots.some(x => !can.includes(x.k)) || new Set(probs.map(p => p.sql)).size !== probs.length) err(`quick test on one table (${tb}): another table, a lesson that cannot use it, or a repeated query`);
      const qt = newQuick({ seed: 'TB', tb, slots, pass: 3, limitSec: 90 }, Date.parse('2026-01-01T00:00:00Z'));
      const qp = quickProblems(eng, JSON.parse(JSON.stringify(qt)));
      if (qt.tb !== tb || qp.map(p => p.sql).join('|') !== probs.map(p => p.sql).join('|') || qp.some(p => !p.test || p.kind !== 'practice')) err(`quick test on one table (${tb}): the students do not get the teacher's problems`);
      if (detailSlots(eng, { where: { fill: 1, order1: 1, order2: 1, write: 2 }, inner: { write: 1 } }, ['where', 'inner'], 'TB', tb).length !== (tb === 'shop' ? 1 : 5)) err(`quick test on one table (${tb}): the detailed set-up is wrong`);
    }
    if (newQuick({ seed: 'TB', slots: simpleSlots(eng, ['where'], 1, 'write', 'TB'), pass: 1 }, 0).tb !== undefined) err('quick test: a test on various tables carries a table');
  }
  // SQL level: the test, the level it gives, practice at the level, and the row the teacher's page reads
  {
    const V = await import('../js/level.js');
    const items = V.buildTest(eng, 'LV');
    if (items.length !== V.LV_MAX * V.LV_PER || items.some(p => p.stage !== 'write' || !p.test || !eng.exec(p.sql)) || new Set(items.map(p => p.id)).size !== items.length) err('level test: not 3 writing problems per chapter');
    if (items.some(p => LESSON_BY_KEY[p.lesson].ch !== V.LV_CHAPTERS[p.ch])) err('level test: a problem is in the wrong chapter');
    const mark = (pat) => { const d = {}; items.forEach(p => { const n = +pat[p.ch]; const j = +p.id.split(':')[3]; if (pat[p.ch] !== '-') d[p.id] = j < n; }); return d; };
    const run = pat => { const all = mark(pat), d = {}; for (let i = 0; i < items.length; i++) { d[items[i].id] = !!all[items[i].id]; if (V.testEnds(items, d, i)) break; } return d; };
    let st = V.afterTest(items, run('332100'), 5);
    if (st.lv !== 3 || st.prof.join() !== '3,3,2,1,0,' || V.levelTag(st) !== 'lv:3:33210-') err(`level test: wrong level or it did not stop after two failed chapters (${st.lv}, ${st.prof.join()})`);
    if (V.afterTest(items, run('313033'), 5).lv !== 1 || V.afterTest(items, run('333333'), 5).lv !== 6 || V.afterTest(items, run('000000'), 5).prof.join() !== '0,0,,,,') err('level test: the level is not the chapters passed in a row');
    // practice: 3 from the chapter being learned in its format + 2 from passed chapters; the format and the level move
    st = V.afterTest(items, run('332033'), 5);   // Lv 3; chapters 5 and 6 are known already
    const round = V.buildRound(eng, st, 'R1'), tg = round.filter(p => p.target);
    if (round.length !== V.LV_ROUND || tg.length !== 3 || tg.some(p => LESSON_BY_KEY[p.lesson].ch !== 'change' || p.stage !== 'fill') || round.filter(p => !p.target).some(p => p.stage !== 'write' || !['basics', 'filter', 'sort'].includes(LESSON_BY_KEY[p.lesson].ch))) err('level practice: a round is not 3 fill-in problems of the chapter + 2 written ones from passed chapters');
    const all = r => Object.fromEntries(r.map(p => [p.id, true]));
    let res = V.afterRound(st, round, all(round), 9);
    if (res.st.fmt !== 1 || res.up || res.move !== 'up' || st.fmt !== 0) err('level practice: all right does not move to the next format');
    res = V.afterRound(res.st, round, {}, 9); if (res.st.fmt !== 0 || res.move !== 'down') err('level practice: none right does not move a format back');
    let s2 = Object.assign({}, st, { fmt: 2 });
    res = V.afterRound(s2, round, all(round), 9); if (res.up || res.st.streak !== 1) err('level practice: one perfect writing round passes the chapter');
    res = V.afterRound(res.st, round, all(round), 9);
    if (!res.up || res.st.lv !== 6 || res.st.fmt !== 0) err(`level practice: two perfect writing rounds do not pass the chapter (and the chapters the test showed as known): Lv ${res.st.lv}`);
    if (V.buildRound(eng, res.st, 'R2').length !== V.LV_ROUND || V.buildRound(eng, { lv: 0, prof: [], fmt: 0 }, 'R3').filter(p => p.target).length !== V.LV_ROUND) err('level practice: a round at the first or the last level is wrong');
    const lg = V.levelsFromLog([{ user_id: 'u', problem_id: 'lv:2:32----', created_at: '2026-01-01T00:00:00Z' }, { user_id: 'u', problem_id: 'lv:3:322---', created_at: '2026-01-02T00:00:00Z' }, { user_id: 'v', problem_id: 'where:write:x', created_at: '2026-01-02T00:00:00Z' }]);
    if (lg.size !== 1 || lg.get('u').lv !== 3 || lg.get('u').prof.join() !== '3,2,2,,,') err('level: the teacher does not read the latest level from the class log');
  }
  // a level test sent to the class: chosen chapters, first answer only, the level from it
  {
    const Q = await import('../js/quick.js'), V = await import('../js/level.js');
    const sl = Q.levelSlots(eng, [1, 4], 'LT');
    const qt = Q.newQuick({ seed: 'LT', slots: sl, lv: [1, 4], limitSec: 600 }, Date.parse('2026-01-01T00:00:00Z'));
    const items = Q.quickProblems(eng, JSON.parse(JSON.stringify(qt)));
    if (items.length !== 6 || !qt.once || qt.pass !== 6 || items.some(p => p.stage !== 'write' || !['filter', 'agg'].includes(LESSON_BY_KEY[p.lesson].ch))) err('level test (class): not 3 writing problems for each chosen chapter');
    const t = s => new Date(Date.parse(qt.at) + s * 1000).toISOString(), row = (i, ok, s) => ({ user_id: 'u', problem_id: `quick:${qt.id}:${i}`, ok, created_at: t(s) });
    const rows = [row(0, false, 1), row(0, true, 2), row(1, true, 3), row(2, true, 4)];
    const stq = Q.quickStats(rows, qt, [{ user_id: 'u', nickname: 'A' }]);
    if (stq.rows[0].score !== 2 || stq.rows[0].ok[0]) err('level test (class): an answer after the first one counts');
    const prof = Q.levelProfile(items, { 1: 1, 2: 1, 3: 1, 4: 1 }, [1, 4], [3, 0, 2, null, null, null]);
    if (prof.join() !== '3,2,2,,2,' || V.levelOf(prof) !== 3) err(`level test (class): the profile is wrong (${prof.join()})`);
  }
  // the root drill (basic shapes): every step makes problems of its shape in every format; the ladder; the way back from a mistake
  {
    const B = await import('../js/basics.js');
    const W = { col: ['列', 'column'], table: ['テーブル', 'table'], val: ['値', 'value'], cond: ['条件', 'condition'], expr: ['式', 'expression'], alias: ['別名', 'alias'] };
    const inWords = shape => shape.replace(/\{(col|group|num|key)\}/g, '列').replace(/\{table\}/g, 'テーブル').replace(/\{cond\}/g, '条件').replace(/\{expr\}/g, 'expression').replace(/\{alias\}/g, '別名').replace(/\{[a-z]+\}/g, 'value');
    const real = shape => shape.replace(/\{table\}/g, 'products').replace(/\{[a-z]+\}/g, 'price');
    const variants = {};
    for (const st of B.BASIC_STEPS) for (let f = 0; f < st.formats.length; f++) for (const seed of ['a', 'b', 'c', 'd', 'e', 'f']) {
      const p = B.basicProblem(eng, st.key, f, seed), tok = st.formats[f];
      if (!p || p.stage !== 'abs' || p.af !== tok || !p.goal) { err(`basic shapes: ${st.key} cannot be asked as ${tok}`); continue; }
      (variants[st.key] = variants[st.key] || new Set()).add(p.shape);
      const words = inWords(p.shape);
      if (!B.absCheck(p.shape, words, W).ok || !B.absCheck(p.shape, words.toLowerCase().replace(/;$/, ''), W).ok) err(`basic shapes: ${st.key} in words is not accepted: ${words}`);
      if (B.absCheck(p.shape, real(p.shape), W).ok) err(`basic shapes: ${st.key} in words accepts real names`);
      if (tok === 'afill') { const g = p.gap; if (!g || new Set(g.choices).size !== g.choices.length || g.choices.length < 2 || B.absPieces(p.shape)[g.at].join(' ') !== g.choices[0]) err(`basic shapes: ${st.key} has a wrong gap`); }
      if (tok === 'aorder') {   // the parts in the right order make the shape; the pool has two more
        const parts = B.absPieces(p.shape).map(x => x.join(' ')), pool = p.pool.map(x => x.toks.join(' '));
        if (pool.length !== parts.length + 2 || parts.some(x => !pool.includes(x))) err(`basic shapes: ${st.key} ordering pool is wrong`);
        const text = B.absPieces(p.shape).map(x => x.map(y => (y[0] === '§' ? W[y.slice(1)][0] : y)).join(' ')).join(' ');
        if (!B.absCheck(p.shape, text, W).ok) err(`basic shapes: ${st.key} ordering in the right order is not accepted: ${text}`);
      }
      if (tok === 'awrite') { const ch = B.absChips(p.shape, seed); if (!ch.kw.length || !ch.slots.includes('col')) err(`basic shapes: ${st.key} has no chips`); }
      if (!B.absClauses(p.shape).length || !B.absClauses(p.shape)[0].key) err(`basic shapes: ${st.key} has no clauses to explain`);
    }
    ['cols', 'wnum', 'wtext', 'order', 'limit', 'insert', 'update'].forEach(k => { if ((variants[k] || new Set()).size < 2) err(`basic shapes: ${k} has only one variant`); });
    if (!B.absCheck('SELECT {col} FROM {table} ORDER BY {col} ASC;', 'SELECT 列 FROM テーブル ORDER BY 列', W).ok) err('basic shapes: ASC should be optional');
    let x = null; for (const ok of [true, true, true, false, true, true, true, true, true, true, true]) x = B.basicResult(x, ok);   // fill ×2 → order: 1 right, 1 wrong → fill ×2 → order ×2 → write ×3
    if (B.basicNorm({ f: 3, n: 4, v: 2 }).f !== 2 || B.basicNorm({ f: 1, n: 4, v: 2, clear: true }).f !== 2 || B.basicNorm({ f: 2, n: 4 }).f !== 2 || B.basicNorm(null).f !== 0) err('basic shapes: a stored state is not carried over');
    if (x.f !== 2 || !x.clear || x.n !== 11 || x.ok !== 10) err(`basic shapes: the ladder is wrong (${JSON.stringify(x)})`);
    if (B.basicResult({ f: 2, run: 2 }, false).f !== 1 || B.basicResult({ f: 0, run: 0 }, false).f !== 0) err('basic shapes: a wrong answer does not go one format back');
    if (B.BASIC_DETAIL.length < 15 || ['like', 'between', 'null', 'groupby', 'having', 'inner', 'left'].some(k => !B.BASIC_BY_KEY[k])) err('basic shapes: an item of the course has no shape');
    if (B.nextStep({ cols: { clear: true }, wnum: { clear: true } }) !== 'wtext') err('basic shapes: the next step is wrong');
    const op = { lesson: 'orderby', sql: 'SELECT a, b FROM t ORDER BY b DESC;' };
    const back = (sql, keys, prob = op) => B.stepForMistake(prob, sql, keys.map(key => ({ key })));
    if (back('a, b FROM t', []) !== 'cols' || back('SELECT a b FROM t', ['missingComma']) !== 'cols' || back("SELECT a FROM t ORDER BY b DESC", ['clauseOrder']) !== 'order'
      || back("SELECT a FROM t WHERE c = x", ['quote']) !== 'wtext' || back('SELECT a, b FROM t ORDER BY b ASC;', ['order']) !== null
      || back("SELECT a FROM t WHERE a LIKE 'x'", ['likePercent']) !== 'like' || back('SELECT a FROM t WHERE a = NULL', ['isNull']) !== 'null'
      || back('a FROM t', [], Object.assign({ test: true }, op)) !== null
      || back('INSERT t VALUES (1);', [], { lesson: 'insert', sql: 'INSERT INTO t VALUES (1);' }) !== 'insert' || back('INSERT INTO t (a) VALUES (1);', ['values'], { lesson: 'insert', sql: 'INSERT INTO t (a) VALUES (2);' }) !== null
      || back('UPDATE t price = 1 WHERE id = 1;', [], { lesson: 'update', sql: 'UPDATE t SET price = 1 WHERE id = 1;' }) !== 'update' || back('UPDATE t SET price = 1;', [], { lesson: 'update', sql: 'UPDATE t SET price = 1 WHERE id = 1;' }) !== 'update'
      || back('DELETE * FROM t WHERE id = 1;', [], { lesson: 'delete', sql: 'DELETE FROM t WHERE id = 1;' }) !== 'delete' || back('DELETE FROM t WHERE id = 2;', ['delValues'], { lesson: 'delete', sql: 'DELETE FROM t WHERE id = 1;' }) !== null) err('basic shapes: the way back from a mistake is wrong');
  }
  // results: per student and per problem, the common wrong answers, CSV, the list of tests, "the same shape again"
  {
    const { quickStats, quickCSV, logPut, logDrop, slotsShape, QUICK_LOG_MAX } = await import('../js/quick.js');
    const t = m => `2026-01-01T00:0${m}:00Z`;
    const rows = [
      { user_id: 'u', problem_id: 'quick:QQ:0', ok: false, sql: 'SELECT  1;', reason: 'rows', created_at: t(1) }, { user_id: 'u', problem_id: 'quick:QQ:0', ok: true, sql: 'SELECT 2;', created_at: t(2) },
      { user_id: 'u', problem_id: 'quick:QQ:0', ok: false, sql: 'SELECT 9;', created_at: t(3) },   // after the right answer: looking back, not counted
      { user_id: 'v', problem_id: 'quick:QQ:0', ok: false, sql: 'SELECT 1;', reason: 'rows', created_at: t(1) }, { user_id: 'v', problem_id: 'quick:QQ:1', ok: true, sql: 'x', created_at: t(6) },   // too late
      { user_id: 'gone', problem_id: 'quick:QQ:0', ok: true, sql: 'x', created_at: t(1) }];
    const members = [{ user_id: 'u', nickname: 'Aoi' }, { user_id: 'v', nickname: '=Ren, "B"' }, { user_id: 'w', nickname: 'Yui' }];
    const st = quickStats(rows, q, members);
    const [ru, rv, rw] = st.rows;
    if (!(ru.passed && ru.score === 1 && ru.tries[0] === 2 && ru.ms === 120000) || rv.passed || rv.score !== 0 || rv.tries[0] !== 1 || !rv.started || rw.started) err('quick results: a row of a student is wrong');
    if (st.started !== 2 || st.passed !== 1 || st.avg !== 0.5) err('quick results: the totals are wrong');
    if (st.perQ[0].solved !== 1 || st.perQ[0].rate !== 0.5 || st.perQ[0].tries !== 3 || st.perQ[1].solved !== 0) err('quick results: the numbers of a problem are wrong');
    if (st.perQ[0].wrong.length !== 1 || st.perQ[0].wrong[0].n !== 2 || st.perQ[0].wrong[0].sql !== 'SELECT 1;') err('quick results: the common wrong answers are wrong');
    if (quickStats(rows, Object.assign({}, q, { stopped: t(1) }), members).rows[0].score !== 0) err('quick results: answers after the teacher ended the test are counted');
    const csv = quickCSV(st, q, ['Name', 'Right', 'Passed', 'Sec', 'Answers']).replace(/^﻿/, '').trim().split('\r\n');
    const wantRen = '"' + "'=Ren, " + '""B"""' + ',0,0,,0,,1';
    if (csv.length !== 4 || csv[0] !== 'Name,Right,Passed,Sec,Q1,Q2,Answers' || csv[1] !== 'Aoi,1,1,120,1,,2' || csv[2] !== wantRen || csv[3] !== 'Yui,,,,,,') err(`quick results: the CSV is wrong: ${JSON.stringify(csv)}`);
    let lg = []; for (let i = 0; i < QUICK_LOG_MAX + 5; i++) lg = logPut(lg, { id: 'T' + i });
    lg = logPut(lg, { id: 'T' + (QUICK_LOG_MAX + 4), stopped: 'x' });
    if (lg.length !== QUICK_LOG_MAX || lg[0].stopped !== 'x' || lg[1].id !== 'T' + (QUICK_LOG_MAX + 3) || logDrop(lg, lg[0].id).length !== QUICK_LOG_MAX - 1) err('quick results: the list of tests is wrong');
    const per = { where: { fill: 1, order1: 0, order2: 0, write: 2 }, orderby: { fill: 0, order1: 1, order2: 0, write: 1 } };
    const sl = detailSlots(eng, per, ['where', 'orderby'], 'SH'), sh = slotsShape(sl);
    if (JSON.stringify(sh.lessons) !== '["where","orderby"]' || JSON.stringify(sh.per) !== JSON.stringify(per)) err('quick results: “the same shape again” does not give the same shape');
  }
  console.log(`   ${n} quick tests built`);
}
// ---------- every page script must parse as a module (a syntax error leaves the page blank) ----------
{
  const { execFileSync } = await import('child_process');
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'js');
  let n = 0;
  for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.js'))) {
    try { execFileSync(process.execPath, ['--input-type=module', '--check'], { input: fs.readFileSync(path.join(dir, f)), stdio: ['pipe', 'pipe', 'pipe'] }); n++; }
    catch (e) { err(`js/${f} does not parse: ${String(e.stderr || e.message).split('\n').filter(Boolean).slice(0, 4).join(' / ')}`); }
  }
  console.log(`   ${n} scripts parse`);
}
/* ---------- 12. the clause quiz ---------- */
console.log('12. Clause quiz (句ごとの基礎クイズ)');
{
  const runQ = sql => { try { return JSON.stringify(eng.runUser(sql).values); } catch (e) { return null; } };
  let made = 0;
  for (let i = 0; i < 60; i++) for (const set of CQ_SETS) for (const q of cqQuiz(set, 'chk' + i)) {
    made++;
    if (new Set(q.choices.map(c => JSON.stringify(c))).size !== 4 || !(q.answer >= 0)) err(`clause quiz ${q.id}: needs 4 different choices and an answer`);
    if (q.full && runQ(q.full) === null) err(`clause quiz ${q.id}: the right SQL fails: ${q.full}`);
    if (q.kind === 'right') q.choices.forEach((c, j) => { if (j !== q.answer && runQ(c.sql) !== null) err(`clause quiz ${q.id}: a wrong choice runs: ${c.sql}`); });
    if (q.kind === 'blank') { const good = runQ(q.full); q.choices.forEach((c, j) => { if (j !== q.answer && runQ(q.sql.replace(BLANK, c.kw)) === good) err(`clause quiz ${q.id}: ${c.kw} also fits: ${q.sql}`); }); }
    for (const c of [...q.choices, q.shown || {}]) if (c.tx && !(c.tx in en)) err(`clause quiz: missing text ${c.tx}`);
  }
  console.log(`   ${made} questions made`);
}
console.log('13. Shape mix (型ミックス)');
{
  let made = 0;
  for (const r of MIX_RANGES) for (const f of MIX_FORMATS) for (let i = 0; i < 3; i++) {
    const steps = mixSteps(r, st => st.core), ps = mixProblems(eng, steps, f, 20, () => 1, `chk${r}${f}${i}`);
    if (ps.length !== 20) err(`shape mix ${r}/${f}: ${ps.length} of 20 problems`);
    if (new Set(ps.map(p => p.id)).size !== ps.length) err(`shape mix ${r}/${f}: the same id twice`);
    ps.forEach((p, j) => { if (!steps.includes(p.basic)) err(`shape mix ${r}: ${p.basic} is outside the range`); if (j && steps.length > 1 && ps[j - 1].basic === p.basic && j % steps.length === 0) warn(`shape mix ${r}: ${p.basic} twice in a row`);
      const st = BASIC_BY_KEY[p.basic]; if (f !== 'auto' && st.formats.includes(f) && st.formats[p.bf] !== f) err(`shape mix ${r}/${f}: ${p.basic} came as ${st.formats[p.bf]}`); });
    made += ps.length;
  }
  const { shapeSlots, slotProblems, SHAPE_KINDS, SHAPE_COUNTS } = await import('../js/quick.js');   // the shape mix as a quick test / assignment
  const core = mixSteps('core', () => true), all = mixSteps('all', () => true);
  for (const shapes of [core, all, ['cols'], ['groupby', 'having']]) for (const k of SHAPE_KINDS) for (const n of SHAPE_COUNTS) {
    const slots = shapeSlots(eng, shapes, n, k, 'chk' + n), ps = slotProblems(eng, 'chk' + n, slots, '');
    if (ps.length !== slots.length || !slots.length || (slots.length < n && shapes.length > 2) || (k !== 'awrite' && shapes.length > 1 && slots.length < Math.min(n, 8))) err(`shape quick test ${shapes.length} shapes / ${k} / ${n}: ${ps.length} problems`);
    if (new Set(ps.map(p => p.dedupe)).size !== ps.length || ps.some(p => !p.abs)) err(`shape quick test ${k}/${n}: the same problem twice`);
    made += ps.length;
  }
  console.log(`   ${made} problems made`);
}

/* ---------- 14. the adaptive level test ---------- */
console.log('14. Adaptive level test (適応型レベルテスト)');
{
  const V = await import('../js/level.js');
  /** answer(it, n) → true | 'slip' | { shape } | 'concept' ; returns { T, items } */
  const sim = (answer, seed = 'S', make = false) => {
    let T = V.adaptiveStart(seed); const items = [];
    for (let n = 0; n < 40; n++) {
      const it = V.adaptiveNext(T); if (!it) break;
      if (make) { const p = V.adaptiveProblem(eng, T, it, n, items.map(x => x.sql)); if (!p) { err(`adaptive test: no problem for ${it.lesson} ${it.part}`); break; } items.push(p);
        if (LESSON_BY_KEY[p.lesson].ch !== V.LV_CHAPTERS[it.c]) err(`adaptive test: ${p.lesson} is not in chapter ${it.c}`);
        if (it.fmt === 'write' && p.stage !== 'write') err(`adaptive test: ${it.part} of ${it.lesson} is not a writing problem`);
        try { eng.exec(p.sql); } catch (e) { err(`adaptive test: the answer fails: ${p.sql}`); } }
      const a = answer(it, n); T = V.adaptiveAnswer(T, it, a === true, a === true ? null : a);
    }
    return { T, items, lv: V.adaptiveResult(T, 1).lv, prof: V.adaptiveResult(T, 1).prof };
  };
  const knows = L => it => it.c < L;   // knows the chapters before L, nothing after
  let r = sim(() => true, 'S', true);
  if (r.lv !== 6 || r.T.steps.length !== 12 || r.prof.join() !== '3,3,3,3,3,3') err(`adaptive test: all right should be Lv 6 in 12 problems (${r.lv}, ${r.T.steps.length})`);
  r = sim(knows(3), 'S2', true);
  if (r.lv !== 3 || r.prof.join() !== '3,3,3,0,,' || r.T.steps.length !== 8) err(`adaptive test: knows 3 chapters → Lv 3 after 8 problems (${r.lv}, ${r.prof.join()}, ${r.T.steps.length})`);
  r = sim(it => (it.c === 0 && it.part === 'A' ? 'slip' : it.c === 0 ? true : 'concept'));
  if (r.prof[0] !== 2 || r.T.steps.filter(x => x.c === 0).map(x => x.part).join() !== 'A,A2,C') err(`adaptive test: a slip should give another basic problem (${r.T.steps.map(x => x.part).join()})`);
  r = sim(it => (it.part === 'R' ? 'concept' : it.c === 0 ? it.part !== 'B' : it.c === 1 && it.part === 'A' ? { shape: 0 } : 'concept'));
  if (!r.T.steps.some(x => x.part === 'R') || r.prof[0] !== 1 || r.lv !== 0) err(`adaptive test: a shape mistake should check the earlier chapter again (${r.T.steps.map(x => x.c + x.part).join()}, ${r.prof.join()})`);
  r = sim(it => (it.part === 'A' ? true : it.part === 'C' ? it.c < 1 : it.c < 1));
  if (r.prof.join() !== '3,1,1,,,' || r.lv !== 1) err(`adaptive test: two chapters in a row below the pass should end it (${r.prof.join()})`);
  r = sim(it => it.part === 'P');   // reads but cannot write: 1 everywhere → stops after two
  if (r.prof.join() !== '1,1,,,,' || r.lv !== 0) err(`adaptive test: ordering only should be 'almost' (${r.prof.join()})`);
  if (V.mistakeKind(2, ['missingComma'], 'cols').shape !== 0 || V.mistakeKind(2, ['fullwidth'], null) !== 'slip' || V.mistakeKind(0, ['missingComma'], 'cols') !== 'concept') err('adaptive test: mistakeKind');
  for (let i = 0; i < 6; i++) sim((it, n) => ((n * 7 + i) % 3 !== 0), 'R' + i, true);
  console.log('   profiles, slips, second looks and stops as planned');
}

/* ---------- 15. difficulty levels of the lessons ---------- */
console.log('15. Difficulty levels (難易度)');
{
  const Ls = await import('../js/lessons.js'), Q = await import('../js/quick.js');
  let made = 0;
  for (const l of Ls.LESSONS) {
    const lvs = Ls.levelsOf(l.key);
    if (l.ch === 'analysis' || l.kind === 'quiz' || l.fixed) { if (lvs.length) err(`levels: ${l.key} should have none`); continue; }
    if (!lvs.length) { err(`levels: ${l.key} has no level`); continue; }
    const sizes = [];
    for (const L of lvs) {
      const spec = Ls.levelSpec(l.key, L), sets = eng.themesFor(l); let got = 0, cols = null;
      for (let i = 0; i < 24 && got < 6; i++) {
        const p = eng.genLevel(l, sets[i % sets.length], `chk|${l.key}|${i}`, L); if (!p) continue;
        const sql = l.sql(p), r = eng.exec(sql);
        if (Ls.variantOf(l.key, sql) !== spec.v || (p.more || []).length !== spec.more) err(`levels: ${l.key} Lv${L} gave ${sql}`);
        if (!r || (!r.dml && !r.values.length)) err(`levels: ${l.key} Lv${L} has no rows: ${sql}`);
        if (!r.dml) cols = Math.max(cols || 0, r.columns.length);
        const pr = makeProbe(l, p); if (!pr) err(`levels: ${l.key} Lv${L} cannot be made into a problem`);
        got++; made++;
      }
      if (!got) err(`levels: ${l.key} Lv${L} cannot be made`);
      sizes.push(cols);
    }
    // a level is never easier than the one before: neither a simpler variant with no more columns, nor the same pair twice
    const specs = lvs.map(L => Ls.levelSpec(l.key, L)), keys = specs.map(x => `${x.v}|${x.more}`);
    if (new Set(keys).size !== keys.length || specs.some((x, i) => i && x.v + x.more < specs[i - 1].v + specs[i - 1].more)) err(`levels: ${l.key} levels are not in order (${keys.join(' ')})`);
    if (['where', 'orderby', 'andor', 'select'].includes(l.key) && lvs.length < 4) err(`levels: ${l.key} has only ${lvs.length} levels`);
    if (!Ls.levelInfo(l.key, lvs[lvs.length - 1])) err(`levels: ${l.key} has no description of its levels`);
  }
  // a quick test at a level: every problem is of that level (or the lesson's highest)
  const slots = Q.simpleSlots(eng, ['select', 'orderby', 'groupby', 'inner'], 8, 'write', 'LVQ', '', 3), ps = Q.slotProblems(eng, 'LVQ', slots, '');
  if (ps.length < 4 || ps.some(p => p.lv !== Q.levelFor(p.lesson, 3) || p.lv !== Ls.levelsOf(p.lesson).length)) err(`levels: a quick test at Lv3 has problems of another level (${ps.map(p => p.lesson + p.lv).join()})`);
  console.log(`   ${made} problems made at their levels`);
}
function makeProbe(l, p) { try { return eng.buildProblem(l, p, 'write', 0, 'chk'); } catch (e) { return null; } }

/* ---------- 15b. the count tables: problems by difficulty, the class format's difficulty ---------- */
console.log('15b. Counts by difficulty');
{
  const Q = await import('../js/quick.js'), E = await import('../js/engine.js'), { splitBy } = Q;
  [[5, [1, 1, 1]], [7, [3, 2, 0]], [1, [1, 2, 2]], [10, [1, 0, 0]]].forEach(([n, r]) => { const x = splitBy(n, r); if (x.reduce((a, b) => a + b, 0) !== n || x.some((v, i) => !r[i] && v)) err(`splitBy(${n}, ${r}) = ${x}`); });
  const ls = ['where', 'orderby', 'groupby'];
  const K = c => Object.fromEntries(Q.QK.map(st => [st, c[st] || [0, 0, 0]]));
  for (const cnt of [{ write: [2, 1, 1] }, { order1: [0, 2, 0], write: [1, 1, 0] }, { fill: [1, 0, 0], order2: [1, 1, 0], write: [0, 0, 2] }]) {
    const g = Q.spreadGrid(eng, ls, K(cnt), ''), slots = Q.gridSlots(eng, g, ls, 'CHK', '');
    Q.QK.forEach(st => [1, 2, 3].forEach(b => { const want = (cnt[st] || [0, 0, 0])[b - 1], got = slots.filter(x => x.st === st && x.bd === b).length; if (got !== want) err(`gridSlots ${JSON.stringify(cnt)}: ${got} ${st} problems of band ${b}, not ${want}`); }));
    if (slots.some((x, i) => i && ls.indexOf(x.k) < ls.indexOf(slots[i - 1].k))) err('gridSlots: the lessons should come in the chosen order');
    if (slots.some((x, i) => i && x.k === slots[i - 1].k && x.bd < slots[i - 1].bd)) err('gridSlots: in a lesson the easier problems should come first');
    const per = ls.map(k => slots.filter(x => x.k === k).length); if (Math.max(...per) - Math.min(...per) > 1) err(`spreadGrid ${JSON.stringify(cnt)}: uneven ${per}`);
    const probs = Q.slotProblems(eng, 'CHK', slots, ''); if (probs.length !== slots.length) err('gridSlots: a slot has no problem');
    probs.forEach((p, i) => { const want = slots[i].st.startsWith('order') ? 'order' : slots[i].st; if (p.stage !== want) err(`gridSlots: slot ${slots[i].st} gives a ${p.stage} problem`); });
  }
  const { BASIC_CORE } = await import('../js/basics.js'), sh = Q.shapeCountSlots(eng, BASIC_CORE.map(x => x.key), [2, 1, 3], 'CHK');
  if (sh.length !== 6 || ['afill', 'aorder', 'awrite'].some((st, i) => sh.filter(x => x.st === st).length !== [2, 1, 3][i])) err(`shapeCountSlots: wrong counts ${sh.map(x => x.st)}`);
  for (const dif of [1, 3, 4]) {
    const f = { demo: true, fill: 1, order1: 1, order2: 0, write: 3, dif }, key = E.formatKey(f);
    if (E.formatKey(E.formatFromKey(key)) !== key) err(`format key ${key} does not come back`);
    for (const k of ['select', 'where', 'orderby', 'groupby', 'inner']) {
      const L = E.LESSON_BY_KEY[k], pr = eng.lessonProblems(L, 'CHKD', f).filter(p => p.kind !== 'demo');
      if (pr.length !== 5) err(`format dif ${dif}: ${k} has ${pr.length} problems`);
      const want = pr.map((p, j) => E.bandOf(dif, j, pr.length));
      pr.forEach((p, j) => { if (p.bd && p.bd !== want[j]) err(`format dif ${dif}: ${k} problem ${j + 1} is band ${p.bd}`); });
      if (!pr.some(p => p.bd)) warn(`format dif ${dif}: ${k} has no levels`);
    }
  }
  if (E.normFormat({ demo: true, fill: 1, order1: 1, order2: 1, write: 2, dif: 0 }) !== null) err('the usual format with no difficulty should be null');
  { // a quick test with SQL and Python lessons
    const ls = ['where', 'pd_num', 'pd_group', 'pd_merge'], slots = Q.gridSlots(eng, Q.spreadGrid(eng, ls, Object.fromEntries(Q.QK.map(st => [st, st === 'write' ? [2, 2, 2] : [0, 0, 0]])), ''), ls, 'PYQ', '');
    const q = Q.newQuick({ seed: 'PYQ', slots, limitSec: 300 }, Date.now()), probs = Q.quickProblems(eng, q), py = probs.filter(p => p.py);
    if (probs.length !== 6) err(`quick test with Python: ${probs.length} problems`);
    if (py.length !== 4 || py.some(p => !p.code || p.stage !== 'write' || !p.id.startsWith('quick:'))) err('quick test with Python: the Python problems are wrong');
    if (new Set(py.map(p => p.code)).size !== py.length) err('quick test with Python: the same Python problem twice');
    if (py.some(p => p.bd)) err('quick test with Python: Python problems have no difficulty');
  }
  console.log('   counts, order and class-format difficulty checked');
}

/* ---------- 15c. writing a join shorter (aliases) ---------- */
console.log('15c. Shorter joins');
{
  const { shortForms } = await import('../js/alt.js'), { SHORT_FORMS } = await import('../js/lectures-c.js'), { JOIN_DATASETS } = await import('../js/datasets.js');
  const same = (a, b) => { const x = eng.exec(a), y = eng.exec(b); return JSON.stringify(x.values) === JSON.stringify(y.values); };
  let n = 0;
  for (const k of ['inner', 'innercols', 'innerwhere', 'left', 'antijoin', 'leftorder']) {
    const L = LESSON_BY_KEY[k];
    for (const ds of JOIN_DATASETS) for (const seed of ['SHORT|' + k, 'a', 'b']) {
      const p = eng.genOne(L, ds, seed); if (!p) continue;
      const f = shortForms(eng, L.sql(p), !!L.ordered, L.names); n++;
      if (f.length < 3) err(`shorter join: ${k} on ${ds.key} gives only ${f.length} forms`);
      if (f.some(x => !same(x.sql, f[0].sql))) err(`shorter join: ${k} a short form gives another result`);
    }
  }
  // the lecture slides
  const { LECT_C } = await import('../js/lectures-c.js');
  // (ADR 0020) the shorter ways are the forms of the syntax slide that teach no pattern; each gives the scene's answer
  Object.entries(LECT_C).forEach(([k, Lc]) => { const syn = Lc.slides.find(s => s.type === 'syntax'), scene = Lc.slides.find(s => s.type === 'scene');
    const forms = ((syn && syn.forms) || []).filter(f => f.short).map(f => f.sql);
    if (forms.length < 2) { err(`lecture ${k}: no shorter ways on the syntax slide (forms)`); return; }
    forms.forEach(q => { try { if (!same(q, scene.answer)) err(`lecture ${k}: “${q.replace(/\s+/g, ' ')}” gives another result`); } catch (e) { err(`lecture ${k}: “${q.replace(/\s+/g, ' ')}” fails: ${e.message}`); } }); });
  console.log(`   ${n} problems: every short form gives the same result`);
}

/* ---------- 15d. the rank tests: problems (subject × tier), scores, ranks, the class log ---------- */
{
  const RK = await import('../js/rank.js');
  const maxPieces = {};
  for (const ch of RK.RK_CHAPTERS) {
    const avg = {}, pieces = {};
    for (const t of RK.RK_TIERS) for (const code of ['A1', 'Z9']) {
      const seen = new Set(), ps = RK.rankProblems(eng, ch, t, code, 20, 0, seen);   // more than anyone solves in the time
      const more = RK.rankProblems(eng, ch, t, code, 5, ps[ps.length - 1].rn + 1, seen);
      if (ps.length !== 20 || more.length !== 5) err(`rank ${ch}-${t} ${code}: ${ps.length}+${more.length} problems, want 20+5`);
      const all = ps.concat(more);
      if (new Set(all.map(p => p.sql)).size !== all.length) err(`rank ${ch}-${t} ${code}: the same problem twice`);
      all.forEach(p => {
        if (RK.rankTyped(t)) {   // 上級: the SQL typed in full, checked by its result
          if (!p.typed || p.stage !== 'write') err(`rank ${ch}-${t}: not a problem to type: ${p.id}`);
          try { if (!grade(eng.runUser(p.sql), eng.exec(p.sql), p.ordered).ok) err(`rank ${ch}-${t}: the model answer is not right: ${p.sql}`); } catch (e) { err(`rank ${ch}-${t}: the model answer fails: ${p.sql}`); }
          return;
        }
        if (p.choice) {   // 選択 (the subjects of RK_FOCUS): four SQL, one right
          if (!RK.RK_FOCUS[ch] || p.choice.options.length !== 4 || p.choice.options[p.choice.answer] !== p.sql) err(`rank ${ch}-${t}: a bad choice problem ${p.id}`);
          return;
        }
        const task = eng.orderTask(p); if (!task || !task.fine) { err(`rank ${ch}-${t}: no ordering task for ${p.id}`); return; }
        if (RK.RK_FOCUS[ch] && !(task.fixed && task.focus)) err(`rank ${ch}-${t}: not built around its clause: ${p.sql}`);
        if (t === 'beginner' && task.chunks.some(c => c.distractor)) err(`rank ${ch}-beginner: a trap piece`);
        if (task.answer.length > RK.RK_PIECES[t] + 3) err(`rank ${ch}-${t}: too many pieces (${task.answer.length})`);   // more only where every clause is one piece already
        const byId = Object.fromEntries(task.chunks.map(c => [c.id, c]));
        if (!task.focus && task.chunks.some(c => c.distractor) && !task.chunks.some(c => c.id === task.twin)) err(`rank ${ch}-${t}: the trap piece copies a piece that was joined`);
        const sql = (task.fixed ? task.fixed + ' ' : '') + task.answer.map(id => byId[id].text).join(' ') + ';';
        try { if (!grade(eng.runUser(sql), eng.exec(p.sql), p.ordered).ok) err(`rank ${ch}-${t}: the right order is not right: ${p.sql}`); } catch (e) { err(`rank ${ch}-${t}: the right order fails: ${p.sql}`); } });
      if (!RK.rankTyped(t)) { const n = ps.filter(p => !p.choice).map(p => eng.orderTask(p).answer.length); pieces[t] = Math.max(pieces[t] || 0, ...n); }
      avg[t] = (avg[t] || 0) + ps.reduce((s, p) => s + (p.p.lv || 1), 0);   // the lessons' levels (難易度)
    }
    if (!(avg.beginner <= avg.intermediate && avg.intermediate <= avg.advanced && avg.beginner < avg.advanced)) err(`rank ${ch}: the tiers do not get harder (${JSON.stringify(avg)})`);
    maxPieces[ch] = pieces;
  }
  if (!RK.rankParse('join-advanced') || RK.rankParse('analysis-beginner') || RK.rankParse('join-easy')) err('rank: test keys are wrong');
  if (!(RK.RK_SEC.beginner < RK.RK_SEC.intermediate && RK.RK_SEC.intermediate < RK.RK_SEC.advanced)) err('rank: time limits are wrong');
  const a = RK.rankScore(12, 0), b = RK.rankScore(12, 4), z = RK.rankScore(0, 5);
  if (a.score !== 120 || b.score !== 108 || z.score !== 0 || a.acc !== 100 || RK.rankOf(0) !== 'E' || RK.rankOf(100000) !== 'SS') err('rank: scores / ranks are wrong');
  if (RK.rankScore(5, 1, 'advanced').score !== 97 || RK.rankScore(5, 0, 'beginner').score !== 50) err('rank: the points of a tier are wrong');
  // a set number of problems; all of them solved with time left: the time bonus (half the time: +60)
  if (RK.RK_COUNT.beginner * RK.RK_PTS.beginner !== 80 || RK.RK_COUNT.intermediate * RK.RK_PTS.intermediate !== 80 || RK.RK_COUNT.advanced * RK.RK_PTS.advanced !== 80) err('rank: all the problems are not 80 points (A)');
  const hb = RK.rankScore(8, 0, 'beginner', 60000), hm = RK.rankScore(8, 2, 'intermediate', 45000), h7 = RK.rankScore(7, 0, 'beginner', 60000);
  if (hb.score !== 140 || hb.rank !== 'SS' || hb.bonus !== 60 || hm.score !== 104 || h7.bonus !== 0 || h7.score !== 70) err(`rank: the time bonus is wrong (${hb.score} ${hm.score} ${h7.score})`);
  // the problems built around WHERE: the rest given; 初級 without traps, 中級 with the mistakes people make
  for (const t of ['beginner', 'intermediate']) {
    const ps = RK.rankProblems(eng, 'filter', t, 'F7', RK.RK_COUNT[t]);
    if (ps.length !== RK.RK_COUNT[t] || ps.filter(p => p.choice).length !== 2) err(`rank filter-${t}: ${ps.length} problems, ${ps.filter(p => p.choice).length} to choose`);
    ps.filter(p => !p.choice).forEach(p => { const f = p._order; if (!/^SELECT .* FROM \w+$/.test(f.fixed) || !/^WHERE/.test(f.chunks.find(c => c.id === f.answer[0]).text)) err(`rank filter-${t}: the given part is wrong: ${f.fixed}`);
      if ((t === 'beginner') !== !f.chunks.some(c => c.distractor) && t === 'beginner') err('rank filter-beginner: a trap piece'); });
    if (t === 'intermediate' && !ps.some(p => p._order && p._order.chunks.some(c => c.distractor))) err('rank filter-intermediate: no trap pieces');
  }
  const ft = RK.focusTask(eng, { sql: "SELECT name FROM volunteers WHERE email IS NULL;", lesson: 'null', ordered: false }, 'WHERE', 'intermediate', 'x');
  if (!ft || ft.fixed !== 'SELECT name FROM volunteers' || !ft.chunks.some(c => c.distractor && c.text === '= NULL')) err('rank: = NULL is not a trap for IS NULL');
  // fewer pieces: joined only inside a clause, never the piece a trap copies
  const tk = { chunks: ['SELECT', 'a,', 'b,', 'c', 'FROM', 't', 'ORDER', 'BY', 'x', 'DESC'].map((text, i) => ({ id: 'c' + i, text, distractor: false })).concat([{ id: 'x', text: 'ASC', distractor: true }]), answer: Array.from({ length: 10 }, (_, i) => 'c' + i), fine: true, twin: 'c9' };
  const cp = RK.capPieces(tk, 5), cpBy = Object.fromEntries(cp.chunks.map(c => [c.id, c.text]));
  if (cp.answer.map(id => cpBy[id]).join(' ') !== 'SELECT a, b, c FROM t ORDER BY x DESC' || cp.answer.length > 5 + 1 || !cp.chunks.some(c => c.id === 'c9' && c.text === 'DESC') || cp.answer.some(id => /FROM .*ORDER|c, FROM/.test(cpBy[id]))) err(`rank: pieces joined wrongly: ${cp.answer.map(id => cpBy[id]).join(' | ')}`);
  const row = RK.rankRow(Object.assign({}, a, { test: 'join-advanced', solved: 12, passed: 0, misses: 0, ms: 240000 }));
  if (row.problem_id.length > 80 || row.reason.length > 40 || !RK.isRankRow(row) || RK.rankFromRow(row).score !== 120 || RK.rankFromRow(row).test !== 'join-advanced' || RK.rankFromRow(row).solved !== 12) err('rank: the class log row is wrong');
  const rb = RK.rankRow(Object.assign({}, b, { test: 'join-advanced', solved: 12, misses: 4 }));
  const board = RK.classRanking([{ ...row, user_id: 'u1', created_at: '1' }, { ...rb, user_id: 'u2', created_at: '2' }, { ...rb, user_id: 'u1', created_at: '3' }], 'join-advanced');
  if (board.length !== 2 || board[0].user !== 'u1' || board[0].score !== 120) err('rank: the class ranking is wrong');
  { const pr = r => ({ problem_id: `rk:sort-basic:${r.s}:A`, sql: JSON.stringify({ pass: r.p }), user_id: r.u, created_at: r.t });
    const bd = RK.classRanking([pr({ s: 90, p: 2, u: 'a', t: '1' }), pr({ s: 90, p: 0, u: 'b', t: '2' }), pr({ s: 90, p: 0, u: 'a', t: '3' }), pr({ s: 95, p: 3, u: 'c', t: '4' })].map(r => ({ ...r, problem_id: r.problem_id.replace('sort-basic', 'sort-beginner') })), 'sort-beginner');
    if (bd.map(r => r.user + r.passed).join() !== 'c3,b0,a0' || !RK.rankBetter({ score: 9, passed: 0 }, { score: 9, passed: 1 }) || RK.rankBetter({ score: 9, passed: 1 }, { score: 9, passed: 0 })) err('rank: passes do not order ties (' + bd.map(r => r.user + r.passed).join() + ')'); }
  console.log(`   rank tests: ${RK.RK_CHAPTERS.length} subjects × ${RK.RK_TIERS.length} tiers, problems until the time is up; most pieces ${JSON.stringify(Object.fromEntries(Object.entries(maxPieces).map(([k, v]) => [k, `${v.beginner}/${v.intermediate}`])))}`);
}

/* ---------- 32. one growth (段階4, ADR 0022): XP from everything, only ever growing, the same on every device ---------- */
{
  const X = await import('../js/xp.js'), HE = await import('../js/hero.js'), ST = await import('../js/store.js');
  console.log('32. one growth: XP and Lv (ADR 0022)');
  // the curve: Lv 1 at 0, each step 20 more; the top is 50
  if (X.lvOf(0).lv !== 1 || X.lvOf(79).lv !== 1 || X.lvOf(80).lv !== 2 || X.lvOf(X.xpAt(10)).lv !== 10 || X.lvOf(X.xpAt(10) - 1).lv !== 9 || X.lvOf(1e9).lv !== 50 || X.lvOf(1e9).need !== 0 || X.xpAt(50) !== 27440) err('xp: the Lv curve is wrong');
  // what gives XP, worked out from the record
  const p = { solved: { a: 1, b: 2, c: 3 }, wrong: { c: 1 }, pat: { 'x|y': { n: 5, ng: 2 } }, lessons: { select: { done: 1, ex: 1 } },
    rank: { 'basics-beginner': { best: 70, hist: [{ s: 70, r: 'B', pass: 0 }] } }, hr: { ok: ['h1'] }, pz: { ok: ['p1', 'p2'] } };
  const parts = X.xpParts(p);
  if (parts.solve !== 3 * 10 + 2 * 5 || parts.review !== 3 * 8 || parts.exempt !== 50 || parts.rank !== 50 || parts.quest !== 60 || parts.battle !== 0 || parts.test !== 0) err('xp: the parts are wrong ' + JSON.stringify(parts));
  // the ledger: filled from the records (also from before XP), written once, the larger wins between devices
  const q = { qbAch: { joined: ['b1', 'b2'], done: ['b1'] }, ckHist: [{ at: 5, code: 'k', n: 10, ok: 5 }], sk: { s1: { end: 1, res: { s: 80 } }, try: { end: 1, res: { s: 100 } } }, pp: { p1: { end: 1, res: { s: 50 } }, p2: { res: { s: 90 } } } };
  if (!X.xpLedger(q) || X.xpLedger(q)) err('xp: the ledger is not filled once');
  if (JSON.stringify(q.xpx) !== JSON.stringify({ 'qb:b1': 30, 'qb:b2': 30, 'ck:5': 30, 'sk:s1': 120, 'pp:p1': 75 })) err('xp: the ledger is wrong ' + JSON.stringify(q.xpx));
  const b = { id: 'b1', mode: 'solo', result: { people: [{ nick: 'aki', pts: 456 }] } };
  if (X.xpOfBattle(b, 'aki') !== 30 + 45 || X.xpOfBattle(b, 'ben') !== 30 || !X.xpAdd(q, 'qb:b1', 75) || X.xpAdd(q, 'qb:b1', 40) || q.xpx['qb:b1'] !== 75 || X.xpAdd(q, 'bad key', 9) || X.xpAdd(q, 'qb:<b>', 9)) err('xp: a battle\'s XP or the ledger rules are wrong');
  // the record grows on every device: lists cut short do not take XP away; two devices merge to the larger
  const before = X.xpTotal(q); q.qbAch.joined = []; q.ckHist = [];
  if (X.xpTotal(q) !== before) err('xp: cutting a list takes XP away');
  const m = ST.mergeProgress({ xpx: { 'qb:a': 30, 'qb:b': 80 } }, { xpx: { 'qb:b': 50, 'ck:1': 60 } });
  if (JSON.stringify(m.xpx) !== JSON.stringify({ 'qb:a': 30, 'qb:b': 80, 'ck:1': 60 })) err('xp: two devices do not merge to the larger ' + JSON.stringify(m.xpx));
  // the hero's Lv is the XP's; backgrounds open by Lv and only open ones are shown to the class
  const rich = { solved: Object.fromEntries(Array.from({ length: 400 }, (_, i) => ['s' + i, 1])) };
  const h = HE.heroOf(rich), pub = HE.heroPublic(Object.assign({ hero: { bg: 'night' } }, rich));
  if (h.lv !== X.lvOf(6000).lv || pub.bg !== 'night' || HE.heroPublic({ hero: { bg: 'legend' } }).bg !== 'none' || HE.heroClean({ bg: '<x>' }).bg !== 'none') err('xp: the hero\'s Lv or the backgrounds are wrong (Lv' + h.lv + ', ' + pub.bg + ')');
  if (HE.BACKS.some((x, i) => i && x[1] <= HE.BACKS[i - 1][1]) || HE.BACKS[0][0] !== 'none' || HE.BACKS[0][1] !== 1 || HE.BACKS.some(x => x[1] > X.LV_MAX)) err('xp: the backgrounds must open one by one up to Lv 50');
  if (!HE.earnedIds(h).includes('b:night') || HE.earnedIds(HE.heroOf({})).some(id => id.startsWith('lv:'))) err('xp: the news of Lv and backgrounds is wrong');
  console.log(`   Lv 1–${X.LV_MAX} (Lv 10 at ${X.xpAt(10)} XP, Lv 50 at ${X.xpAt(50)}), ${HE.BACKS.length} backgrounds; 400 problems = Lv ${h.lv}`);
}

/* ---------- 33. 毎日のミッション (段階4-2, ADR 0024): three a day, learning counts, XP once, the streak, two devices ---------- */
{
  const M = await import('../js/mission.js'), X = await import('../js/xp.js'), ST = await import('../js/store.js');
  console.log('33. daily missions (ADR 0024)');
  const D = 86400000, d = ST.today(), p = {};
  if (M.msState(p, d) !== null) err('missions: there are missions before they are chosen');
  M.msChoose(p, 1, d);
  if (JSON.stringify(p.ms.ks) !== JSON.stringify([['solve', 3], ['clean', 2], ['write', 1]])) err('missions: few reviews due should give solve · clean · write ' + JSON.stringify(p.ms.ks));
  const q = {}; M.msChoose(q, 4, d); M.msChoose(q, 99, d);
  if (JSON.stringify(q.ms.ks[2]) !== JSON.stringify(['review', 4])) err('missions: reviews due should give review (as many as are due, up to 5), chosen once a day ' + JSON.stringify(q.ms.ks));
  // learning moves the counts; opening does not
  M.msCount(p, 's', 3, d); M.msCount(p, 'c', 1, d); M.msCount(p, 'x', 9, d);
  let st = M.msState(p, d);
  if (!st.list[0].done || st.list[1].done || st.list[1].have !== 1 || st.all || p.days[d].x) err('missions: the counts are wrong ' + JSON.stringify(st));
  // the XP: once for each mission, and the bonus for all three
  X.xpLedger(p); const x1 = X.xpParts(p).mission;
  M.msCount(p, 'c', 5, d); M.msCount(p, 'w', 1, d); X.xpLedger(p); X.xpLedger(p);
  st = M.msState(p, d);
  if (x1 !== M.MS_XP || X.xpParts(p).mission !== 3 * M.MS_XP + M.MS_ALL_XP || !st.all || st.list[1].have !== 2) err('missions: the XP is wrong (' + x1 + ', ' + X.xpParts(p).mission + ')');
  // the streak: days in a row with all three (today not done yet: up to yesterday)
  const r = { xpx: { [`ms:${d - D}:all`]: 50, [`ms:${d - 2 * D}:all`]: 50, [`ms:${d - 4 * D}:all`]: 50 } };
  if (M.msStreak(r, d) !== 2 || M.msStreak(Object.assign({}, r, { xpx: Object.assign({ [`ms:${d}:all`]: 50 }, r.xpx) }), d) !== 3 || M.msStreak({}, d) !== 0) err('missions: the streak is wrong');
  // old days go; two devices: each count the larger, the newer day's missions
  const o = { days: { [d - 20 * D]: { s: 1 } } }; M.msCount(o, 's', 1, d);
  if (o.days[d - 20 * D]) err('missions: days older than two weeks are not dropped');
  const m = ST.mergeProgress({ days: { [d]: { s: 2, c: 1 } }, ms: { d: d - D, ks: [] } }, { days: { [d]: { s: 1, c: 3, w: 1 } }, ms: { d, ks: [['solve', 3]] } });
  if (JSON.stringify(m.days[d]) !== JSON.stringify({ s: 2, c: 3, w: 1 }) || m.ms.d !== d) err('missions: two devices do not merge ' + JSON.stringify(m.days));
  console.log(`   ${Object.keys(M.MS_KINDS).length} kinds, ${M.MS_XP} XP each, ${M.MS_ALL_XP} XP for all three`);
}

/* ---------- 34. SQLの知識 (ADR 0025): every question can be answered, says one thing right, and has its words in every language ---------- */
{
  const K = await import('../js/know.js'), LS = await import('../js/lessons.js');
  console.log('34. SQL knowledge questions (ADR 0025)');
  const langs = ['en', 'ja', 'easy', 'vi', 'zh', 'fr', 'id', 'ne', 'bn', 'si', 'my'];
  const dict = {}; for (const l of langs) dict[l] = (await import(`../i18n/${l}.js`)).default;
  const keys = new Set(), fmts = new Set(), lessonKeys = new Set(LS.LESSONS.map(l => l.key));
  K.KN_TOPICS.forEach(([tp, ls]) => { if (!K.KN_MAKERS[tp] || !K.KN_MAKERS[tp].length) err(`knowledge: the topic ${tp} has no questions`); ls.forEach(k => { if (!lessonKeys.has(k)) err(`knowledge: the topic ${tp} names an unknown lesson ${k}`); }); keys.add('kn.t.' + tp); keys.add('kn.d.' + tp); });
  let n = 0;
  for (let s = 0; s < 150; s++) for (const [tp] of K.KN_TOPICS.concat([['all']])) {
    const qs = K.knSet(tp === 'all' ? K.KN_TOPICS.map(x => x[0]) : [tp], `chk${s}${tp}`);
    if (qs.length !== K.KN_PER_SET) err(`knowledge: a round of ${tp} has ${qs.length} questions`);
    qs.forEach(q => { n++; fmts.add(q.fmt); keys.add(q.key); keys.add(q.why); q.opts.forEach(o => { if (o.k) keys.add(o.k); });
      if (!(q.ans >= 0 && q.ans < q.opts.length)) err(`knowledge: ${q.key} has no right answer`);
      const labels = q.opts.map(o => o.c !== undefined ? 'c:' + o.c : 'k:' + o.k);
      if (q.fmt !== 'spot' && new Set(labels).size !== labels.length) err(`knowledge: ${q.key} has the same answer twice: ${labels.join(' | ')}`);
      if (q.fmt === 'mark' && !/□[^□]+□/.test(q.sql)) err(`knowledge: ${q.key} has no □ … □ in its SQL`);
      if (q.key === 'kn.q.quoteWhere' && !/= '[^']+'$/.test(q.opts[q.ans].c)) err('knowledge: the right WHERE for a text value must quote the value');
      if (q.key === 'kn.q.isNull' && !/IS NULL$/.test(q.opts[q.ans].c)) err('knowledge: the right NULL test must be IS NULL');
      if (q.key === 'kn.q.between' && !(q.v.x >= q.v.a && q.v.x <= q.v.b && q.ans === 0)) err('knowledge: BETWEEN takes both ends');
      const SPOT_OK = { 'kn.w.commaFrom': /,$/, 'kn.w.commaTable': /,$/, 'kn.w.spotHaving': /^HAVING /, 'kn.w.spotLimit': /^LIMIT /, 'kn.w.descPlace': /^DESC$/, 'kn.w.insertCount': /^\('[^']*'\)$/ };   // ADR 0033
      if (q.fmt === 'spot' && (SPOT_OK[q.why] ? !SPOT_OK[q.why].test(q.opts[q.ans].c) : !/^(Intermediate|[A-Z][^ ]*|'[^']+'|WHERE .*|= NULL)$/.test(q.opts[q.ans].c) && !/^WHERE|^'/.test(q.opts[q.ans].c))) err(`knowledge: the wrong piece of ${q.why} looks odd: ${q.opts[q.ans].c}`); });
  }
  K.KN_FMTS.forEach(f => { if (!fmts.has(f)) err(`knowledge: no question of the form ${f}`); });
  for (const k of keys) for (const l of langs) if (!dict[l][k]) err(`knowledge: no ${l} text for ${k}`);
  console.log(`   ${K.KN_TOPICS.length} topics, ${Object.values(K.KN_MAKERS).flat().length} kinds of question, ${keys.size} texts × ${langs.length} languages (${n} questions checked)`);
}

/* ---------- 35. 仲間モンスター (段階4-3, ADR 0026): the bosses beaten come along; a small help in a battle, once ---------- */
{
  const HE = await import('../js/hero.js'), B = await import('../js/battle.js'), RD = await import('../js/raid.js');
  console.log('35. companion monsters (ADR 0026)');
  [...RD.RAID_SKINS.cpu, ...RD.RAID_SKINS.teacher].forEach(sk => { if (!HE.PAL_RE.test(sk)) err(`companions: the boss look ${sk} is not taken as a companion`); });
  const p = { dexBoss: { 'c.filter.0': 100, dragon: 300, 't.cat': 200, '<x>': 400 }, hero: {} };
  if (JSON.stringify(HE.palList(p)) !== JSON.stringify(['dragon', 't.cat', 'c.filter.0']) || HE.palOf(p) !== 'dragon') err('companions: the list or the default one (the latest beaten) is wrong');
  p.hero.pal = 't.cat'; if (HE.palOf(p) !== 't.cat') err('companions: the chosen one is not taken');
  p.hero.pal = 'none'; if (HE.palOf(p) !== null || HE.heroPublic(p).pal !== '') err('companions: “nobody” is not kept');
  p.hero.pal = 'maou'; if (HE.palOf(p) !== 'dragon') err('companions: a boss not beaten cannot come along');
  if (HE.palOf({}) !== null || HE.heroClean({ pal: '"><img>' }).pal !== '' || HE.heroClean({ pal: 'd.fire' }).pal !== 'd.fire') err('companions: the class copy of the companion is not checked');
  // the join row says which companion; only a battle made with companions (b.pal) gives the help, once, on the first right answer
  if (B.qbJoinRow('b1', 'dragon').reason !== 'join:pal:dragon' || B.qbJoinRow('b1', null).reason !== 'join' || B.qbJoinRow('b1', '<x>').reason !== 'join') err('companions: the join row is wrong');
  const at = n => new Date(1e12 + n * 1000).toISOString(), row = (u, n, ok, t) => ({ user_id: u, problem_id: `qb:b1:${n}`, ok, reason: 'fill:where', created_at: at(t) });
  const rows = [{ user_id: 'u1', problem_id: 'qb:b1:join', reason: 'join:pal:dragon', created_at: at(0) }, { user_id: 'u2', problem_id: 'qb:b1:join', reason: 'join', created_at: at(0) },
    row('u1', 0, false, 1), row('u1', 0, true, 2), row('u1', 1, true, 3), row('u2', 0, true, 2), row('u2', 1, true, 3)];
  const b0 = { id: 'b1', mode: 'solo', tier: 1, lessons: ['where'], bonus: { ch: false, streak: false, speed: false, last: false } }, b1 = Object.assign({}, b0, { pal: 1 });
  const sum = (b, u) => B.qbAnswers(b, rows).filter(x => x.user === u).reduce((t, x) => t + x.pts, 0);
  if (sum(b1, 'u1') - sum(b0, 'u1') !== B.QB_PAL_PTS || sum(b1, 'u2') !== sum(b0, 'u2') || B.qbAnswers(b1, rows).filter(x => x.pal).length !== 1) err('companions: the help is not +' + B.QB_PAL_PTS + ' once for the student who came with one');
  console.log(`   ${HE.palList({ dexBoss: Object.fromEntries([...RD.RAID_SKINS.cpu, ...RD.RAID_SKINS.teacher].map((k, i) => [k, i + 1])) }).length} bosses can come along; +${B.QB_PAL_PTS} once in a battle`);
}

/* ---------- 36. 星座盤 (段階4-4, ADR 0027): ★ from learning, stars opened only next to lit ones, the looks they give ---------- */
{
  const SK = await import('../js/sky.js'), HE = await import('../js/hero.js'), ST = await import('../js/store.js');
  console.log('36. star board (ADR 0027)');
  const ids = SK.SKY_NODES.map(n => n.id);
  if (new Set(ids).size !== ids.length || SK.SKY_NODES[0].id !== SK.SKY_START) err('star board: the stars are not unique or the centre is not first');
  // every star can be reached from the centre; every star gives a look that exists
  const seen = new Set([SK.SKY_START]), todo = [SK.SKY_START]; while (todo.length) SK.neighbours(todo.pop()).forEach(x => { if (!seen.has(x)) { seen.add(x); todo.push(x); } });
  if (seen.size !== ids.length) err('star board: some stars cannot be reached: ' + ids.filter(x => !seen.has(x)).join(','));
  const BT = await import('../js/battle.js');
  ids.forEach(id => { const r = SK.rewardOf(id); const ok = r.k === 'st' ? BT.QB_STYLES.includes(r.v) && !BT.QB_FREE.st.includes(r.v) : r.k === 'tk' ? BT.QB_TEAMSK.includes(r.v) && !BT.QB_FREE.tk.includes(r.v) : r.k === 'bg' ? HE.STAR_BACKS.some(b => b[0] === r.v) : r.k === 'au' ? HE.AURAS.some(a => a[0] === r.v) : r.k === 't' && HE.STAR_TITLES.includes(r.v); if (!ok) err('star board: the star ' + id + ' gives nothing'); });
  if (SK.SKY_EDGES.some(([a, b]) => !SK.skyNode(a) || !SK.skyNode(b))) err('star board: a line goes to no star');
  // ★: Lv − 1, lessons cleared, days with all missions; spent by the stars opened
  const p = { solved: Object.fromEntries(Array.from({ length: 60 }, (_, i) => ['z' + i, 1])), lessons: { a: { done: 1 }, b: { done: 1 }, c: {} }, xpx: { 'ms:1:all': 50, 'ms:2:glow': 20 } };
  const s0 = SK.starsOf(p);
  if (s0.lessons !== 2 || s0.missions !== 1 || s0.total !== s0.lv + 3 || s0.left !== s0.total) err('star board: the ★ are wrong ' + JSON.stringify(s0));
  if (SK.skyWhyNot(p, 'au.fire') !== 'far' || SK.skyOpen(p, 'au.fire')) err('star board: a star far from the lit ones was opened');
  if (!SK.skyOpen(p, 'au.glow') || SK.starsOf(p).left !== s0.total - 1 || SK.skyWhyNot(p, 'au.glow') !== 'open' || SK.skyOpen(p, 'au.glow')) err('star board: opening a star next to the centre is wrong');
  if (SK.skyWhyNot({ lessons: {} }, 'au.glow') !== 'short') err('star board: a star was openable without ★');
  const lk = { solved: Object.fromEntries(Array.from({ length: 900 }, (_, i) => ['z' + i, 1])), sky: Object.fromEntries(SK.SKY_NODES.filter(n => n.ring && n.ring < 3).map(n => [n.id, 1])) };
  if (SK.skyWhyNot(lk, 't.skylord') !== 'locked') err('star board: a locked star was not locked (no bosses beaten)');
  // the looks: shown only when opened (the class copy is checked), the titles come with the stars
  const q = { sky: { 'au.glow': 1, 'bg.galaxy': 1 }, hero: { au: 'glow', bg: 'galaxy' } }, pub = HE.heroPublic(q);
  if (pub.au !== 'glow' || pub.bg !== 'galaxy' || HE.heroPublic({ hero: { au: 'fire', bg: 'space' } }).au !== '' || HE.heroPublic({ hero: { au: 'fire', bg: 'space' } }).bg !== 'none') err('star board: looks not opened are shown');
  if (HE.heroClean({ au: '<x>' }).au !== '' || HE.heroClean({ au: 'ice', bg: 'sakura' }).bg !== 'sakura' || !HE.titlesOf(HE.heroOf({ sky: { 't.traveler': 1 } })).some(t => t.id === 's_traveler')) err('star board: the class copy or the titles are wrong');
  if (JSON.stringify(ST.mergeProgress({ sky: { 'au.glow': 5 } }, { sky: { 'au.glow': 3, 'bg.dawn': 4 } }).sky) !== JSON.stringify({ 'au.glow': 3, 'bg.dawn': 4 })) err('star board: two devices do not merge the stars');
  console.log(`   ${ids.length} stars, ${SK.SKY_EDGES.length} lines, ★ to open them all: ${SK.SKY_NODES.reduce((t, n) => t + n.cost, 0)}`);
}

/* ---------- 37. 戦い方とチームの技 (段階4-4b, ADR 0028): the same strength; team skills from the class log; the board gives the rest ---------- */
{
  const BT = await import('../js/battle.js'), SK = await import('../js/sky.js');
  console.log('37. ways to fight and team skills (ADR 0028)');
  const t0 = Date.parse('2026-12-01T00:00:00Z'); let i = 0;
  const row = (u, n, ok, type = 'choice', ms = 5000) => ({ user_id: u, problem_id: 'qb:x1:' + n, ok, reason: `${type}:select:${ms}`, created_at: new Date(t0 + (++i) * 1000).toISOString() });
  const join = (u, sk, pal) => Object.assign(BT.qbJoinRow('x1', pal, sk), { user_id: u, created_at: new Date(t0).toISOString() });
  const b = { id: 'x1', mode: 'team', sk: 1, pal: 1, assign: { A: 0, B: 0, C: 1 }, bonus: { streak: true, speed: true } }, mem = ['A', 'B', 'C'].map(x => ({ user_id: x, nickname: x }));
  const rows = [join('A', { s: 'calm', k: 'cheer' }), join('B', { s: 'bold', k: 'rally' }, 'cpu'), join('C', { s: 'fast', k: 'plan' }),
    row('A', 1, true), row('A', 2, true), row('A', 3, false), row('A', 3, true), row('B', 1, false), row('B', 1, true, 'write'), row('A', 4, true), row('C', 1, true),
    { user_id: 'C', problem_id: 'qb:x1:hint', ok: true, reason: 'hint:1', created_at: new Date(t0 + 99000).toISOString() }];
  if (rows.some(r => (r.reason || '').length > 40)) err('skills: a join row is longer than the class log allows (40)');
  const tm = BT.qbTeamOf(b, mem), ans = BT.qbAnswers(b, rows, tm), g = (u, n) => ans.find(x => x.user === u && x.n === n && x.ok);
  if (!ans.some(x => x.kept) || g('A', 3).streak !== 3) err('skills: 慎重 does not keep the run of right answers after the first miss');
  if (g('B', 1).cheer !== 'A' || g('A', 4).rally !== 'B') err('skills: 応援 or 追い上げ did not help the teammate');
  if (g('C', 1).cheer || g('C', 1).rally) err('skills: a team skill helped another team');
  if (BT.qbPals(b, rows).get('B') !== 'cpu') err('skills: the companion is lost when the skills are written too');
  if ([...BT.qbHints(b, rows, tm)].join() !== '1,0') err('skills: 作戦会議 hints are not counted right');
  // the same student, no skills: the same points as before (old battles and b.sk = 0 do not change)
  const off = Object.assign({}, b, { sk: 0, pal: 0 }), plain = BT.qbAnswers(off, rows, tm).filter(x => x.ok).map(x => x.pts).join(), none = BT.qbAnswers(off, rows.filter(r => !/join/.test(r.problem_id))).filter(x => x.ok).map(x => x.pts).join();
  if (plain !== none) err('skills: a battle without skills is scored differently');
  if (BT.qbSkills({ id: 'x1', mode: 'solo', sk: 1 }, rows).get('A').k !== '') err('skills: a team skill works outside a team battle');
  if (BT.qbSkills(b, [Object.assign(join('Z', { s: 'calm', k: 'cheer' }), { reason: 'join:sk:god.cheer' })]).get('Z').s !== 'base') err('skills: an unknown way to fight was accepted');
  // the gain and the cost: a right answer of each kind, slow and fast
  const pts = (st, type, ms) => BT.qbPoints(b, { type, lesson: 'select', ms, streak: 1, at: 0, st }).pts;
  if (!(pts('fast', 'choice', 1000) > pts('base', 'choice', 1000) && pts('calm', 'choice', 1000) < pts('base', 'choice', 1000) && pts('bold', 'write', 60000) > pts('base', 'write', 60000) && pts('bold', 'choice', 60000) < pts('base', 'choice', 60000))) err('skills: a way to fight has no gain or no cost');
  // the board: base, calm, cheer for all; the others from their stars
  const none2 = BT.qbMySkills(SK.skyOpened({})), all = BT.qbMySkills(SK.skyOpened({ sky: { 'st.fast': 1, 'st.bold': 1, 'tk.plan': 1, 'tk.rally': 1 } }));
  if (none2.st.join() !== 'base,calm' || none2.tk.join() !== 'cheer' || all.st.length !== 4 || all.tk.length !== 3) err('skills: the skills a student may choose are wrong');
  if (JSON.stringify(BT.qbHintsClean({ 0: 2, 1: 99, x: 1, 9: 1 })) !== '{"0":2,"1":3}') err('skills: the hints over the network are not checked');
  console.log(`   ${BT.QB_STYLES.length} ways to fight, ${BT.QB_TEAMSK.length} team skills`);
}

/* ---------- 38. 知識問題の配信 (ADR 0029): the same questions for the whole class; every choice gives questions ---------- */
{
  const A = await import('../js/assign.js'), KN = await import('../js/know.js'), LS = await import('../js/lessons.js');
  console.log('38. knowledge questions sent (ADR 0029)');
  if (!A.ASG_TYPES.includes('know') || !A.ASG_ICON.know) err('knowledge sent: the type is missing');
  const refs = ['all', ...KN.KN_TOPICS.map(x => x[0]), ...LS.LESSONS.filter(l => KN.topicsOfLesson(l.key).length).map(l => 'l:' + l.key)];
  let n = 0;
  refs.forEach(ref => A.KN_NS.forEach(k => { const it = { id: 'q' + ref.length + k, type: 'know', ref, n: k }, a = A.knItemSet(it), b = A.knItemSet(Object.assign({}, it));
    n++; if (a.length !== k) err(`knowledge sent: ${ref} × ${k} gives only ${a.length} questions`);
    if (JSON.stringify(a) !== JSON.stringify(b)) err(`knowledge sent: ${ref} is not the same on every device`);
    if (A.asgHash(it) !== '#/know/as:' + it.id) err('knowledge sent: the link is wrong'); }));
  if (A.knNOf({ n: 7 }) !== 10 || A.knNOf({ n: 15 }) !== 15) err('knowledge sent: the number of questions is not checked');
  if (A.knTopicsOf('nope').length || A.knTopicsOf('l:nope').length) err('knowledge sent: an unknown topic gives questions');
  console.log(`   ${refs.length} choices × ${A.KN_NS.length} sizes (${n} sets)`);
}

/* ---------- 39. 知識問題 in the check test and the quick test (ADR 0030) ---------- */
{
  const CK = await import('../js/check.js'), QK = await import('../js/quick.js'), KN = await import('../js/know.js'), EN = await import('../js/engine.js');
  console.log('39. knowledge questions in the check and quick tests (ADR 0030)');
  const old = 'where.orderby~1111~10~ABCD';
  if (CK.encodeCheck(CK.decodeCheck(old)) !== old) err('knowledge tests: an older check-test code changed');
  const code = 'where.orderby~10002~0~ABCD', cfg = CK.decodeCheck(code);
  if (!cfg || cfg.f.know !== 2 || CK.encodeCheck(cfg) !== code) err('knowledge tests: the fifth digit of a check-test code is lost');
  if (CK.checkCounts(cfg).all !== 2 + 2 * 2) err('knowledge tests: the count of a check test with knowledge is wrong: ' + CK.checkCounts(cfg).all);
  const only = CK.decodeCheck('where.joins~00003~0~ABCD');
  if (!only || CK.checkCounts(only).all !== 3) err('knowledge tests: a knowledge-only check test counts SQL problems or a lesson without topics');
  const ps = KN.knProblems('where', 'S1', 3), ps2 = KN.knProblems('where', 'S1', 3);
  if (ps.length !== 3 || JSON.stringify(ps) !== JSON.stringify(ps2) || ps.some(p => p.stage !== 'know' || !p.kn || p.sql !== '' || !Array.isArray(p.tables))) err('knowledge tests: the problems are not the same or not shaped like problems');
  if (KN.knProblems('joins', 'S1', 3).length) err('knowledge tests: a lesson without topics gives questions');
  if (!KN.knRight(ps[0], ps[0].kn.ans) || KN.knRight(ps[0], (ps[0].kn.ans + 1) % ps[0].kn.opts.length)) err('knowledge tests: the answer check is wrong');
  const sl = QK.knSlots(['where', 'joins', 'orderby'], 5);
  if (sl.length !== 5 || sl.some(x => x.st !== 'know' || x.k === 'joins') || new Set(sl.map(x => x.k + x.i)).size !== 5) err('knowledge tests: the quick test slots are wrong');
  if (QK.knPool('where', 'S').length < 5 || QK.knPool('where', 'S').some(p => !p.test)) err('knowledge tests: the quick test pool is wrong');
  const q = QK.newQuick({ seed: 'S', slots: sl, limit: 5 }, Date.now());
  if (q.slots.filter(x => x.st === 'know').length !== 5) err('knowledge tests: a new quick test drops the knowledge slots');
  // lessons share topics: the same question is not in one test twice (the check test, the quick test)
  const many = KN.KN_TOPICS.flatMap(x => x[1]).filter((k, i, a) => a.indexOf(k) === i), seen = new Set(), all = [];
  many.forEach(k => all.push(...KN.knProblems(k, 'D|' + k, 3, seen)));
  if (new Set(all.map(p => KN.knSig(p.kn))).size !== all.length) err('knowledge tests: the same question twice in one test');
  const qs = QK.knSlots(many, 20, 'S'), sigs = qs.map(x => QK.knPool(x.k, 'S')[x.i].dedupe);
  if (qs.length !== 20 || new Set(sigs).size !== 20) err('knowledge tests: the quick test has the same question twice');
  console.log('   codes, counts, problems, slots, no question twice');
}

/* ---------- 40. 知識問題 in the review and the battle (ADR 0032) ---------- */
{
  const KN = await import('../js/know.js'), BT = await import('../js/battle.js'), ST = await import('../js/store.js');
  console.log('40. knowledge questions in the review and the battle (ADR 0032)');
  const q = KN.knProblems('where', 'R1', 1)[0].kn, q2 = KN.knProblems('orderby', 'R2', 1)[0].kn, p = {}, t0 = Date.parse('2026-12-17T10:00:00');
  KN.knMissAdd(p, q, t0); KN.knMissAdd(p, q, t0 + 5); KN.knMissAdd(p, q2, t0);
  if (p.knMiss.length !== 2) err('knowledge review: the same question is kept twice');
  if (KN.knMissDue(p, t0 + 3600e3).length || KN.knMissDue(p, t0 + 86400e3).length !== 2) err('knowledge review: a missed question is not waiting from the next day');
  KN.knMissDone(p, q, true, t0 + 86400e3); KN.knMissDone(p, q2, false, t0 + 86400e3);
  if (p.knMiss.length !== 1 || KN.knMissDue(p, t0 + 86400e3 + 3600e3).length) err('knowledge review: a right answer does not take it away, or a wrong one is not moved to the next day');
  const rp = KN.knReviewProblem(p.knMiss[0]);
  if (!rp.kn || rp.kind !== 'review' || !rp.knMiss || !rp.lesson || rp.id.length > 80) err('knowledge review: the review problem is wrong');
  for (let i = 0; i < 30; i++) KN.knMissAdd(p, KN.knProblems('where', 'M' + i, 1)[0].kn, t0 + i);
  if (p.knMiss.length > KN.KN_MISS_MAX) err('knowledge review: more than ' + KN.KN_MISS_MAX + ' kept');
  const m = ST.mergeProgress({ knMiss: [{ q, at: 1, due: 2 }] }, { knMiss: [{ q, at: 5, due: 9 }, { q: q2, at: 3, due: 4 }] }).knMiss;
  if (m.length !== 2 || m.find(x => x.q.key === q.key && x.at === 5) === undefined) err('knowledge review: two devices do not merge');
  // the battle: every third 選択 of a lesson with a topic; the same problem again from its seed; none for other kinds or lessons without topics
  const ks = [0, 1, 2, 3, 4, 5].map(n => BT.qbKnChoice('where', 'b1|aki', n));
  if (ks.filter(Boolean).length !== 2 || !ks[2] || ks[2].qbType !== 'choice' || ks[2].choice.answer !== ks[2].kn.ans || ks[2].stage !== 'choice') err('knowledge battle: the 選択 knowledge problems are wrong');
  if (JSON.stringify(BT.qbKnChoice('where', 'b1|aki', 2)) !== JSON.stringify(ks[2])) err('knowledge battle: not the same problem again');
  if (BT.qbKnChoice('joins', 'b1|aki', 2)) err('knowledge battle: a lesson without topics gave one');
  console.log('   review queue, merge, battle');
}

/* ---------- 41. 間違いやすい知識問題 (ADR 0033): run them for real — the right SQL runs, the wrong piece really breaks the SQL ---------- */
{
  const KN = await import('../js/know.js');
  console.log('41. knowledge questions run for real (ADR 0033)');
  const run = q => { try { eng.runUser(q); return true; } catch (e) { return false; } };
  const BREAKS = ['kn.w.commaFrom', 'kn.w.commaTable', 'kn.w.spotHaving', 'kn.w.spotLimit', 'kn.w.descPlace', 'kn.w.insertCount'];
  let n = 0;
  for (const [tp] of KN.KN_TOPICS) for (const q of KN.knSet([tp], 'RUN' + tp, 40)) {
    const right = q.opts[q.ans] && q.opts[q.ans].c;
    if (q.fmt === 'choice' && right && (/^SELECT .* FROM /.test(right) || /^(INSERT|UPDATE|DELETE) /.test(right))) { n++; if (!run(right)) err(`knowledge: the right answer of ${q.key} does not run: ${right}`); }
    if (q.fmt === 'choice' && right && /^(WHERE|GROUP BY|ORDER BY) /.test(right) && q.v && q.v.t) { n++; if (!run(`SELECT * FROM ${q.v.t} ${right};`)) err(`knowledge: the right answer of ${q.key} does not run: ${right}`); }
    if (q.fmt === 'choice' && ['kn.q.twoCols', 'kn.q.insertRight', 'kn.q.updateRight', 'kn.q.top3', 'kn.q.havingRight'].includes(q.key)) q.opts.forEach((o, i) => { if (i === q.ans || !/^(SELECT|INSERT|UPDATE)/.test(o.c)) return; n++; if (run(o.c) && q.key !== 'kn.q.twoCols') err(`knowledge: a wrong answer of ${q.key} runs: ${o.c}`); });
    if (q.fmt === 'spot' && BREAKS.includes(q.why)) { n++; if (run(q.opts.map(o => o.c).join(' '))) err(`knowledge: the SQL of ${q.why} runs, but it should be wrong`); }
  }
  console.log(`   ${n} SQL run`);
}

/* ---------- 15i. adventure goals sent by the teacher (配信「冒険の課題」): how far, from the progress itself ---------- */
{
  const HE = await import('../js/hero.js'), LS = await import('../js/lessons.js'), AS = await import('../js/assign.js'), I18 = await import('../js/i18n.js');
  const keys = ch => LS.LESSONS.filter(l => l.ch === ch).map(l => l.key);
  const refs = HE.heroGoalRefs();
  if (refs.length !== 9 + 8 * 3 + HE.HERO_GOAL_LVS.length + 1 || refs.some(r => !HE.heroGoalParse(r))) err('hero goals: the list is wrong');
  if (['region:x', 'weapon:join:4', 'weapon:analysis:1', 'lv:0', 'lv:99', 'avatar2', ''].some(r => HE.heroGoalParse(r))) err('hero goals: a bad goal is read');
  const lessons = Object.fromEntries(keys('basics').map(k => [k, { done: true }]));
  const beat = { 'basics-beginner': { best: 70, hist: [{ s: 70, r: 'B', pass: 0 }] } };
  const g = (r, p) => { const x = HE.heroGoal(r, p); return x ? x.n + '/' + x.m : 'null'; };
  const nb = keys('basics').length;
  if (g('region:basics', { lessons }) !== `${nb}/${nb + 1}` || g('region:basics', { lessons, rank: beat }) !== `${nb + 1}/${nb + 1}`) err('hero goals: conquering a region is counted wrong');
  if (g('region:analysis', {}) !== `0/${keys('analysis').length}`) err('hero goals: the analysis region has no boss');
  if (g('weapon:basics:1', { rank: beat }) !== '1/1' || g('weapon:basics:2', { rank: beat }) !== '1/2' || g('lv:4', { rank: beat }) !== '1/4') err('hero goals: weapons or the level are counted wrong');
  if (g('avatar', { hero: { a: HE.AV_TEMPLATES[Object.keys(HE.AV_TEMPLATES)[0]] } }) !== '0/1' || g('avatar', {}) !== '0/1' || g('nope', {}) !== 'null') err('hero goals: the avatar goal is wrong');
  if (!AS.ASG_TYPES.includes('hero') || AS.asgHash({ type: 'hero', ref: 'weapon:join:2' }) !== '#/rank/join/intermediate' || AS.asgHash({ type: 'hero', ref: 'region:sort' }) !== '#/learn/sort') err('hero goals: where the student goes is wrong');
  for (const lang of ['ja', 'en', 'my']) {
    await I18.loadLang(lang);
    const bad = refs.find(r => { const h = AS.heroGoalHTML(r, lang); return !h || /\{\w+\}|undefined/.test(h); });
    if (bad) err(`hero goals: the words of ${bad} (${lang}) are broken`);
  }
}

/* ---------- 15j. 匿名表示: the rankings show '' as 匿名, never an empty name; the teacher sees 🔒 beside a name ---------- */
{
  const RK = await import('../js/rank.js'), I18 = await import('../js/i18n.js');
  await I18.loadLang('ja');
  const a = RK.anonNameHTML({ nickname: '' }, 'ja'), b = RK.anonNameHTML({ nickname: '<b>x' }, 'ja'), c = RK.anonNameHTML({ nickname: 'aki', anon: true }, 'ja');
  if (!/匿名/.test(a) || /匿名/.test(b) || !b.includes('&lt;b&gt;x') || !/aki.*🔒/.test(c)) err('anon: the names in the rankings are wrong');
  const tot = RK.classTotals([{ user_id: 'u1', problem_id: 'rk:join-beginner:70:B', sql: '', created_at: '2026-12-01T00:00:00Z' }].map(x => Object.assign({ class_id: 'k', lesson: 'rank', stage: 'review', ok: true }, x)), [{ user_id: 'u1', nickname: 'aki', anon: true }]);
  if (!tot.length || tot[0].anon !== true) err('anon: the teacher\'s totals lose who chose 匿名');
  const sch = fs.readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8');
  if (!/add column if not exists anon boolean/.test(sch) || (sch.match(/public\.rank_name\(p_class/g) || []).length < 3) err('anon: schema.sql does not hide names in rank_board / rank_total / class_heroes');
}

/* The battle tests below were written with the first points (choice 10 · order 20 · fill 30 · write 50) and speed times:
 * they check the rules with those numbers; 15w puts back today's (from the classes' records) and checks them. */
const QB_TODAY = await (async () => { const QB = await import('../js/battle.js'); const today = { pts: { ...QB.QB_PTS }, ref: { ...QB.QB_SPEED_REF } };
  Object.assign(QB.QB_PTS, { choice: 10, order: 20, fill: 30, write: 50 }); Object.assign(QB.QB_SPEED_REF, { choice: 15000, order: 40000, fill: 45000, write: 90000 }); return today; })();
/* ---------- 15k. ボス戦 (raid.js): the boss's HP, the class's HP, the CPU's attacks, the teacher's moves, the end ---------- */
{
  const RD = await import('../js/raid.js'), QB = await import('../js/battle.js');
  const T0 = Date.parse('2026-12-01T01:00:00Z'), iso = s => new Date(T0 + s * 1000).toISOString();
  const members = [{ user_id: 'u1', nickname: 'aki' }, { user_id: 'u2', nickname: 'ben' }];
  const row = (u, s, n, type, ok) => ({ user_id: u, problem_id: `qb:r1:${n}`, reason: `${type}:where`, ok, created_at: iso(s) });
  const base = { id: 'r1', mode: 'raid', boss: 'cpu', level: 'normal', sec: 300, start: T0, end: T0 + 300000 };
  const rows = [{ user_id: 'u1', problem_id: 'qb:r1:join', reason: 'join', ok: true, created_at: iso(1) }, row('u1', 10, 0, 'write', true), row('u2', 20, 0, 'fill', true), row('u1', 25, 1, 'order', false), row('u1', 26, 1, 'order', false), row('x9', 27, 0, 'write', true)];
  const st = RD.raidState(base, rows, members, T0 + 35000);
  if (st.n !== 2 || st.max !== 240 || st.dmg !== 80 || st.hp !== 160) err(`raid: the boss's HP is wrong (${st.n} ${st.max} ${st.dmg})`);
  if (RD.raidCpuDmg(base) !== 4 || RD.raidIsBig(base, 1) || st.party !== 95 || st.next !== 25000 || st.out) err(`raid: the CPU's attack or the counter is wrong (${st.party} ${st.next})`);
  if (st.top[0].nick !== 'aki' || st.top[0].d !== 50 || st.log[st.log.length - 1].k !== 'atk') err('raid: who hit how much is wrong');
  const win = RD.raidState(base, [...rows, row('u1', 40, 2, 'write', true), row('u1', 50, 3, 'write', true), row('u2', 60, 1, 'write', true), row('u2', 61, 2, 'write', true), row('u1', 70, 4, 'write', true)], members, T0 + 90000);
  if (!win.out || !win.out.win || win.lastHit !== 'ben' || win.out.at !== T0 + 61000 || win.hp !== 0) err('raid: the boss does not fall at the right hit');
  if (RD.raidState(base, rows, members, T0 + 300000).out.why !== 'time') err('raid: time up is not a loss');
  if (RD.raidState(Object.assign({}, base, { n: 8 }), rows.slice(0, 2), members, T0 + 35000).max !== 6 * 24 * 5) err('raid: the boss is not made for 3/4 of the class');
  const tb = Object.assign({}, base, { boss: 'teacher', acts: [{ k: 'guard', at: T0 + 40000 }, { k: 'heal', at: T0 + 50000 }, { k: 'atk', at: T0 + 55000 }] });
  const t1 = RD.raidState(tb, [...rows, row('u1', 45, 2, 'write', true)], members, T0 + 60000);
  if (t1.dmg !== 80 + 25 - 14 || t1.party !== 91 || t1.next !== null) err(`raid: the teacher's moves are wrong (${t1.dmg} ${t1.party})`);
  const dead = RD.raidState(Object.assign({}, tb, { acts: Array.from({ length: 13 }, (_, i) => ({ k: 'atk', at: T0 + 30000 + i * 1000 })) }), rows, members, T0 + 60000);
  if (!dead.out || dead.out.win || dead.out.why !== 'party' || dead.party !== 0) err('raid: the class does not fall');
  if (RD.raidCooldown(tb, 'atk', T0 + 60000) !== 25000 || RD.raidCooldown(tb, 'heal', T0 + 120000) !== 0) err('raid: the cooldown is wrong');
  const c = RD.raidClean(RD.raidPayload(base, st).raid);
  if (!c || c.hp !== 160 || c.party !== 95 || RD.raidClean({ hp: 'x', log: [['evil', '<b>', 1]] }).log.length !== 0) err('raid: the board over the network is not checked');
  const res = { people: [{ nick: 'aki', pts: 100 }, { nick: 'ben', pts: 80 }], raid: RD.raidPublish(win) };
  const o1 = QB.qbOutcome({ mode: 'raid', result: res }, 'ben'), o2 = QB.qbOutcome({ mode: 'raid', result: res }, 'aki'), o3 = QB.qbOutcome({ mode: 'raid', result: res }, 'cho');
  if (!o1 || !o1.top || !o1.mvp || !o2.top || o2.mvp || o3) err('raid: the outcome for the adventure is wrong');
  // 必殺技: 1/3 of the CPU's attacks (drawn from the id), shown 10 s before; enough damage in those 10 s halves it
  let nb = 0; for (let i = 1; i <= 3000; i++) if (RD.raidIsBig({ id: 'zz' + (i % 7) }, i)) nb++;
  if (nb < 850 || nb > 1150 || RD.raidIsBig(base, 2) !== RD.raidIsBig(Object.assign({}, base), 2)) err(`raid: the 必殺技 is not drawn 1/3 of the time (${nb})`);
  const bigAt = Array.from({ length: 10 }, (_, i) => i + 1).find(i => RD.raidIsBig(base, i));
  const cb = RD.raidBigComing(base, T0 + bigAt * 30000 - 8000), cn = RD.raidBigComing(base, T0 + bigAt * 30000 - 12000);
  if (!cb || cb.at !== T0 + bigAt * 30000 || cn) err('raid: the 必殺技 is not shown 10 s before');
  const tbig = Object.assign({}, base, { boss: 'teacher', acts: [{ k: 'big', at: T0 + 30000 }] }), need = RD.raidBigNeed(2);
  const sb = RD.raidState(tbig, rows.slice(0, 3), members, T0 + 35000);
  if (!sb.big || sb.big.need !== need || sb.big.in !== 5000 || sb.big.d !== 20) err('raid: the teacher 必殺技 is not coming');
  const hitIn = [row('u1', 32, 5, 'write', true), row('u2', 33, 5, 'fill', true)];
  const s1 = RD.raidState(tbig, rows.slice(0, 3), members, T0 + 45000), s2 = RD.raidState(tbig, [...rows.slice(0, 3), ...hitIn], members, T0 + 45000);
  if (s1.party !== 80 || s1.log[s1.log.length - 1].k !== 'big' || s2.party !== 90 || s2.log[s2.log.length - 1].k !== 'broke' || need > 80) err(`raid: the 必殺技 or the flinch is wrong (${s1.party} ${s2.party} ${need})`);
  if (RD.raidCooldown(tbig, 'big', T0 + 60000) !== 90000) err('raid: the 必殺技 does not wait');
  for (const k of ['cpu', 'teacher']) if (RD.RAID_SPRITES[k].length !== 16 || RD.RAID_SPRITES[k].some(r => r.length !== 16)) err('raid: a boss is not 16 × 16');
}

/* ---------- 15l. 記録と調整 (qbstats.js) and みんなの活躍 (the feed) ---------- */
{
  const QB = await import('../js/battle.js'), QS = await import('../js/qbstats.js'), RD = await import('../js/raid.js');
  const r1 = QB.qbRow('b1', 3, 'write', true, 'wherehaving', 'SELECT 1;', 23456.7), r2 = QB.qbSkipRow('b1', 4, 'choice', 'wherehaving', 600000);
  if (r1.reason !== 'write:wherehaving:23457' || r2.reason !== 'skip:choice:wherehaving:600000' || r2.reason.length > 40 || r2.ok) err('records: the rows are wrong');
  const p1 = QB.qbParse(Object.assign({ user_id: 'u', created_at: '2026-12-01T00:00:00Z' }, r1)), p2 = QB.qbParse(Object.assign({ user_id: 'u' }, r2)), p0 = QB.qbParse({ problem_id: 'qb:b1:2', reason: 'fill:where', ok: true });
  if (!p1 || p1.ms !== 23457 || !p1.ok || p1.lesson !== 'wherehaving' || !p2.skip || p2.ok || p2.type !== 'choice' || p0.ms !== null || QB.qbParse({ problem_id: 'qb:b1:join', reason: 'join' })) err('records: a row is not read back');
  // a skip is no answer: no points, no counter
  const T0 = Date.parse('2026-12-01T01:00:00Z'), iso = s => new Date(T0 + s * 1000).toISOString();
  const row = (u, s, n, type, ok, ms, skip) => Object.assign({ user_id: u, created_at: iso(s) }, skip ? QB.qbSkipRow('b1', n, type, 'where', ms) : QB.qbRow('b1', n, type, ok, 'where', null, ms));
  const sc = QB.qbScores([row('u1', 5, 0, 'write', false, 0, true)], 'b1');
  if (sc.get('u1').pts !== 0 || sc.get('u1').tried !== 0) err('records: a skip counts as an answer');
  const own = { choice: 5, order: 25, fill: 30, write: 70 };
  if (QB.qbPtsOf({ pts: own }).write !== 70 || QB.qbPtsOf({ pts: { choice: 0 } }).write !== 50 || QB.qbScores([row('u1', 5, 0, 'write', true, 9000)], 'b1', own).get('u1').pts !== 70) err('records: the class\'s own points are not used');
  const rb = { id: 'b1', mode: 'raid', boss: 'cpu', level: 'normal', sec: 300, start: T0, end: T0 + 300000, pts: own, rate: 10 };
  const rs = RD.raidState(rb, [row('u1', 5, 0, 'write', true, 9000), row('u1', 9, 1, 'order', false, 3000, true)], [{ user_id: 'u1', nickname: 'aki' }], T0 + 20000);
  if (rs.dmg !== 50 || rs.out === null || rs.party !== 100 || rs.max !== 50) err(`records: a ボス戦 does not use its points / rate / skips (${rs.dmg} ${rs.party} ${rs.max})`);
  // the stats: choice 10 s for 10, write 100 s → suggest about 100
  const rows = [];
  for (let i = 0; i < 10; i++) { rows.push(row('u' + i, 10 + i, 0, 'choice', true, 10000)); rows.push(row('u' + i, 30 + i, 1, 'write', true, 100000)); }
  rows.push(row('u1', 60, 2, 'write', false, 20000), row('u1', 61, 2, 'write', false, 30000, true));
  const st = QS.qbStats(rows);
  if (st.problems !== 21 || st.byType.choice.rate !== 1 || st.byType.write.skip !== 1 || st.byType.write.med !== 100000) err('records: the stats are wrong');
  if (st.anchor !== 'choice' || st.byType.write.suggest !== 105 || st.byType.choice.suggest !== 10 || st.byType.fill.suggest !== null || !st.ready) err(`records: the suggested points are wrong (${st.anchor} ${st.byType.write.suggest})`);
  if (QS.qbSuggestPts(st).fill !== 30 || QS.qbSuggestPts(QS.qbStats(rows.slice(0, 4))) !== null) err('records: the suggestion keeps the kinds without records / waits for enough');
  // the bosses' history
  const hist = QS.qbHistAdd(QS.qbHistAdd([], { id: 'r1', mode: 'raid', boss: 'cpu', level: 'normal', sec: 300, start: T0, end: T0 + 150000, n: 2, acts: [], lessons: ['a'], result: { raid: { win: true } } }), { id: 'r1', mode: 'raid', sec: 300, start: T0, end: T0 + 150000, n: 2 });
  if (hist.length !== 1 || QS.qbHistAdd(Array.from({ length: 40 }, (_, i) => ({ id: 'x' + i })), { id: 'y' }).length !== QS.QS_HIST_MAX) err('records: the history is not kept right');
  const mem = [{ user_id: 'u1', nickname: 'aki' }, { user_id: 'u2', nickname: 'ben' }];
  const rr = [row('u1', 30, 0, 'write', true, 9000), row('u2', 60, 0, 'write', true, 9000), row('u1', 90, 1, 'fill', true, 9000)].map(x => Object.assign(x, { problem_id: x.problem_id.replace('qb:b1:', 'qb:r1:') }));
  const ra = QS.raidStats([{ id: 'r1', mode: 'raid', boss: 'cpu', level: 'normal', sec: 300, start: T0, end: T0 + 300000, n: 2 }], rr, mem);
  if (ra.list.length !== 1 || ra.list[0].win || ra.list[0].pace !== 13 || !ra.suggest || ra.suggest.rate !== 11) err(`records: the bosses' pace is wrong (${JSON.stringify(ra.list[0])} ${JSON.stringify(ra.suggest)})`);
  if (RD.raidTunedRate(12, 'easy') !== 8 || RD.raidTunedRate(12, 'hard') !== 16 || RD.raidRate({ rate: 1 }) !== 24) err('records: the tuned rate is wrong');
  const csv = QS.qbCsv(rows.slice(0, 2), [{ user_id: 'u0', nickname: 'a,"b"' }], [], ch => ch);
  if (!csv.startsWith('﻿time,battle') || !csv.includes('"a,""b"""') || !/,choice,where,filter,right,10\.0,10\r\n/.test(csv)) err('records: the CSV is wrong');
  // みんなの活躍
  const fb = { id: 'b1', mode: 'team', assign: { aki: 1 } }, name = u => (u === 'u9' ? '' : u === 'u1' ? 'aki' : u === 'x' ? null : 'p' + u);
  const fr = [row('u1', 1, 0, 'choice', true, 1), row('u1', 2, 1, 'order', true, 1), row('u1', 3, 2, 'write', true, 1), row('u9', 4, 0, 'fill', true, 1), row('x', 5, 0, 'fill', true, 1), row('u2', 6, 0, 'fill', false, 1), row('u1', 7, 3, 'fill', false, 1), row('u1', 8, 4, 'fill', true, 1)];
  const f = QB.qbFeed(fb, fr, name, null);
  if (f.length !== 5 || f[0].nick !== 'aki' || f[0].streak !== 0 || f[1].nick !== '' || f[2].streak !== 3 || f[2].pts !== 50 || f[2].t !== 1 || f[4].t !== 1) err('feed: the latest right answers are wrong');
  const hv = QB.qbFeed({ id: 'b1', mode: 'raid' }, fr.slice(2, 3), name, () => true);
  if (hv[0].pts !== 25) err('feed: a guarded hit is not halved');
  const cl = QB.qbFeedClean([...QB.qbFeedPack(f), ['<b>', 'evil', 1], 'x', ['a'.repeat(99), 'write', 9999, 99, 5, 1]]);
  if (cl.length !== 6 || cl[5].nick.length !== 40 || cl[5].pts !== 2000 || cl[5].t !== -1 || QB.qbFeedClean('x').length) err('feed: the feed over the network is not checked');
}

/* ---------- 15m. 先生も解く: the teacher's answers in the battle (battle.tp) ---------- */
{
  const QB = await import('../js/battle.js'), RD = await import('../js/raid.js');
  const T0 = Date.parse('2026-12-01T01:00:00Z');
  const tp = [{ n: 0, type: 'write', ok: false, at: T0 + 5000 }, { n: 0, type: 'write', ok: true, at: T0 + 9000 }, { n: 0, type: 'write', ok: true, at: T0 + 9500 }, { n: 1, type: 'choice', ok: true, at: T0 + 20000 }, { n: 2, type: 'evil', ok: true, at: T0 + 1 }];
  const t = QB.qbTeacherPts({ tplay: true, tp });
  if (!t || t.pts !== 60 || t.ok !== 2 || t.tried !== 2 || QB.qbTeacherPts({ tp }) !== null) err('teacher plays: the teacher\'s points are wrong');
  const b = { id: 'b1', mode: 'solo', tplay: true, tp };
  const res = QB.qbResults(b, [], []);
  if (!res.teacher || res.teacher.pts !== 60 || QB.qbPublish(res).teacher.pts !== 60 || QB.qbLiveClean(QB.qbLivePayload(b, res, T0), 'b1').teacher !== 60) err('teacher plays: the teacher is not on the board');
  const f = QB.qbFeed(b, [], u => u, null);
  if (f.length !== 2 || f[0].nick !== QB.QB_TEACHER || f[0].type !== 'choice') err('teacher plays: the teacher is not in the feed');
  const members = [{ user_id: 'u1', nickname: 'aki' }];
  const rb = { id: 'r1', mode: 'raid', boss: 'cpu', level: 'normal', sec: 300, start: T0, end: T0 + 300000, tplay: true, tp };
  const rows = [{ user_id: 'u1', problem_id: 'qb:r1:join', reason: 'join', ok: true, created_at: new Date(T0 + 1000).toISOString() }];
  const st = RD.raidState(rb, rows, members, T0 + 25000);
  if (st.n !== 1 || st.dmg !== 60 || st.top[0].nick !== QB.QB_TEACHER) err(`teacher plays: the teacher does not hit the CPU boss (${st.n} ${st.dmg})`);
  const tb = Object.assign({}, rb, { boss: 'teacher', acts: [{ k: 'atk', at: T0 + 21000 }] });
  if (RD.raidEnergy(tb) !== 40 || RD.raidEnergy(tb, T0 + 20500) !== 60 || RD.raidEnergy(Object.assign({}, tb, { tplay: false })) !== null || RD.raidState(tb, rows, members, T0 + 25000).dmg !== 0) err('teacher plays: the teacher boss\'s energy is wrong');
}

/* ---------- 15n. ボーナス: chapter ×, speed, streak, the last minute ×2 ---------- */
{
  const QB = await import('../js/battle.js'), RD = await import('../js/raid.js'), QS = await import('../js/qbstats.js');
  const T0 = Date.parse('2026-12-01T01:00:00Z'), iso = s => new Date(T0 + s * 1000).toISOString();
  const all = { ch: true, streak: true, speed: true, last: true };
  const b = { id: 'b1', mode: 'solo', start: T0, end: T0 + 300000, lastFrom: T0 + 240000, bonus: all };
  const P = x => QB.qbPoints(b, x);
  // join (subquery) ×1.5; write 50 → 75; speed: 45 s of 90 → +75×0.5×0.5 = 19 (round 18.75); streak 3 → +5
  const p1 = P({ type: 'write', lesson: 'inner', ms: 45000, streak: 3, at: T0 + 60000 });
  if (p1.mul !== 1.5 || p1.speed !== 19 || p1.streak !== 5 || p1.last || p1.pts !== 75 + 19 + 5) err(`bonus: one answer's points are wrong (${JSON.stringify(p1)})`);
  const p2 = P({ type: 'choice', lesson: 'select', ms: 60000, streak: 5, at: T0 + 250000 });
  if (p2.mul !== 1 || p2.speed !== 0 || p2.streak !== 10 || !p2.last || p2.pts !== 40) err(`bonus: the last minute or the streak is wrong (${JSON.stringify(p2)})`);
  if (QB.qbPoints({ id: 'x' }, { type: 'write', lesson: 'inner', ms: 0, streak: 9, at: T0 }).pts !== 50) err('bonus: a battle without bonuses is not plain');
  if (QB.qbPoints(Object.assign({}, b, { chMul: { join: 2 }, speedRef: { write: 10000 } }), { type: 'write', lesson: 'inner', ms: 20000, streak: 1, at: T0 }).pts !== 100) err('bonus: the class\'s own multipliers / times are not used');
  // stopping early does not move the last minute (lastFrom)
  if (QB.qbPoints(Object.assign({}, b, { end: T0 + 100000 }), { type: 'choice', lesson: 'select', ms: null, streak: 1, at: T0 + 90000 }).last) err('bonus: stopping early moves the last minute');
  // the run of right answers from the class log: a wrong answer or a skip starts again
  const row = (u, s, n, type, ok, ms, skip) => Object.assign({ user_id: u, created_at: iso(s) }, skip ? QB.qbSkipRow('b1', n, type, 'select', ms) : QB.qbRow('b1', n, type, ok, 'select', null, ms));
  const rows = [row('u1', 10, 0, 'choice', true, 99000), row('u1', 20, 1, 'choice', true, 99000), row('u1', 30, 2, 'choice', true, 99000), row('u1', 40, 3, 'choice', false, 99000), row('u1', 41, 3, 'choice', true, 99000), row('u1', 50, 4, 'choice', true, 99000, true), row('u1', 60, 5, 'choice', true, 99000)];
  const ans = QB.qbAnswers(b, rows).filter(x => x.ok).map(x => x.streak + ':' + x.pts).join(' ');
  if (ans !== '1:10 2:10 3:15 1:10 1:10') err(`bonus: the runs are wrong (${ans})`);
  if (QB.qbScores(rows, b).get('u1').pts !== 55 || QB.qbResults(b, rows, [{ user_id: 'u1', nickname: 'aki' }]).people[0].pts !== 55) err('bonus: the scores do not use the bonuses');
  const rb = Object.assign({}, b, { mode: 'raid', boss: 'cpu', level: 'normal', sec: 300, rate: 100 });
  const rs = RD.raidState(Object.assign({}, rb, { id: 'b1' }), rows, [{ user_id: 'u1', nickname: 'aki' }], T0 + 70000);
  if (rs.dmg !== 55) err(`bonus: the boss does not take the bonuses (${rs.dmg})`);
  // the suggested chapter multiplier: join problems take twice the time
  const r2 = [];
  for (let i = 0; i < 10; i++) { r2.push(Object.assign({ user_id: 'u' + i, created_at: iso(i) }, QB.qbRow('b2', 0, 'write', true, 'select', null, 30000))); r2.push(Object.assign({ user_id: 'u' + i, created_at: iso(50 + i) }, QB.qbRow('b2', 1, 'write', true, 'inner', null, 60000))); }
  const st = QS.qbStats(r2);
  if (st.byCh.join.mulSuggest !== 1.3 || st.byCh.basics.mulSuggest !== 0.7 || st.byType.write.refSuggest !== 45000) err(`bonus: the suggested multipliers are wrong (${st.byCh.join.mulSuggest} ${st.byCh.basics.mulSuggest} ${st.byType.write.refSuggest})`);
  const csv = QS.qbCsv(rows, [{ user_id: 'u1', nickname: 'aki' }], [QS.qbHistEntry(b)], ch => ch);
  if (!/,right,99\.0,15\r\n/.test(csv)) err('bonus: the CSV does not give the points with the bonuses');
}

/* ---------- 15h. the lessons' map (講座の地図): regions, the road, where the hero stands, conquering ---------- */
{
  const MP = await import('../js/map.js'), LS = await import('../js/lessons.js'), HE = await import('../js/hero.js');
  const keys = ch => LS.LESSONS.filter(l => l.ch === ch).map(l => l.key);
  const done = new Set([...keys('basics'), ...keys('analysis'), keys('filter')[0]]);
  const info = k => ({ done: done.has(k), started: k === keys('filter')[1], due: k === keys('basics')[1] });
  const beat = { 'basics-beginner': { best: 70, hist: [{ s: 70, r: 'B', pass: 0 }] } };
  const m = MP.mapModel(LS.LESSONS, info, new Set([keys('filter')[2], keys('basics')[0]]), beat, null);
  if (m.regions.length !== 9 || m.regions.map(g => g.ch).join() !== MP.MAP_CHAPTERS.join()) err('map: the regions are wrong');
  if (m.regions.some(g => g.total !== keys(g.ch).length || g.spots.length !== g.total + (g.ch === 'analysis' ? 0 : 1))) err('map: a region has the wrong spots (a boss for each SQL region, none for analysis)');
  if (!m.regions[0].conquered || !m.regions[8].conquered || m.regions[1].conquered) err('map: conquering is wrong');
  if (MP.mapModel(LS.LESSONS, info, new Set(), {}, null).regions[0].conquered) err('map: a region is conquered with its boss not beaten');
  const f = m.regions[1].spots;
  if (m.cur.join() !== '1,1' || !f[1].started || f[2].assigned !== true || m.regions[0].spots[0].assigned || !m.regions[0].spots[1].due) err('map: the states or where the hero stands are wrong (' + m.cur + ')');
  if (MP.mapModel(LS.LESSONS, info, new Set(), {}, keys('sort')[2]).cur.join() !== '2,2') err('map: the hero is not at the lesson last opened');
  for (const dir of ['h', 'v']) {
    const L = MP.mapLayout(m, dir), all = L.pos.flat();
    if ((dir === 'h' ? L.H !== MP.MAP_H : L.W !== MP.MAP_W) || all.length !== m.regions.reduce((n, g) => n + g.spots.length, 0)) err('map: the ' + dir + ' layout is the wrong size');
    if (all.some(([x, y]) => x < 30 || y < 100 || x > L.W - 30 || y > L.H - 40)) err('map: a spot is off the ' + dir + ' map');
    if (all.some((p, i) => all.some((q, j) => j > i && Math.hypot(p[0] - q[0], p[1] - q[1]) < 60))) err('map: two spots are on top of each other (' + dir + ')');
    if (all.some((p, i) => i && Math.hypot(p[0] - all[i - 1][0], p[1] - all[i - 1][1]) > 240)) err('map: the road jumps (' + dir + ')');
    if (L.pos.some((ps, r) => ps.some(([x, y]) => { const b = L.boxes[r]; return x < b.x || x > b.x + b.w || y < b.y || y > b.y + b.h; }))) err('map: a spot is outside its region (' + dir + ')');
    const svg = MP.mapSVG(m, dir, { region: () => '<b>x</b>', status: () => '1 / 2', spot: () => 'a"b' }, '<rect/>');
    if ((svg.match(/class="mp-me"/g) || []).length !== 1 || (svg.match(/data-spot=/g) || []).length !== all.length || /<b>x/.test(svg) || /a"b/.test(svg)) err('map: the picture is wrong (' + dir + ')');
  }
  const prog = { lessons: Object.fromEntries(keys('basics').map(k => [k, { done: 1 }])), rank: beat };
  const h = HE.heroOf(prog);
  if (h.map !== 1 || !HE.trophiesOf(h).includes('map1') || HE.heroOf({ lessons: prog.lessons }).map !== 0) err('map: the conquering trophy is wrong');
  console.log(`   map: ${m.regions.length} regions, ${m.regions.reduce((n, g) => n + g.spots.length, 0)} spots; ${['h', 'v'].map(d => { const L = MP.mapLayout(m, d); return `${d} ${L.W}×${L.H}`; }).join(', ')}`);
}

/* ---------- 15e. the adventure (冒険): weapons, the class's data made safe, the look between devices ---------- */
{
  const HE = await import('../js/hero.js'), RK = await import('../js/rank.js');
  const rec = (...hs) => ({ best: Math.max(...hs.map(h => h.s)), hist: hs });
  // weapons open like the tiers: B or better without passes (C, or B with passes, gives nothing)
  const W = (rank, ch = 'basics') => HE.weaponOf(rank, ch), key = w => `${w.form}:${w.mat}:${w.mats.join('')}`;
  if (W({ 'basics-beginner': rec({ s: 45, r: 'C', pass: 0 }) }).form !== 0) err('hero: C gives a weapon');
  if (W({ 'basics-beginner': rec({ s: 70, r: 'B', pass: 1 }) }).form !== 0) err('hero: B with passes gives a weapon');
  if (key(W({ 'basics-beginner': rec({ s: 70, r: 'B', pass: 1 }, { s: 62, r: 'B', pass: 0 }) })) !== '1:1:100') err('hero: B without passes gives no weapon');
  // two ways up: the form by the tier, the material by the rank (B 鉄, A はがね, S ミスリル, SS 伝説), each form keeps its own
  const two = W({ 'basics-beginner': rec({ s: 112, r: 'S', pass: 0 }), 'basics-intermediate': rec({ s: 84, r: 'A', pass: 0 }), 'basics-advanced': rec({ s: 150, r: 'SS', pass: 3 }, { s: 61, r: 'B', pass: 0 }) });
  if (key(two) !== '3:1:321') err('hero: the forms and materials are wrong (' + key(two) + ')');
  const nx = HE.weaponNext(two), nx0 = HE.weaponNext(W({})), top = HE.weaponNext({ form: 3, mat: 4, mats: [4, 4, 4] });
  if (!nx.mat || nx.mat.tier !== 'advanced' || nx.mat.rank !== 'A' || nx.form !== null || nx0.mat !== null || nx0.form.tier !== 'beginner' || nx0.form.rank !== 'B' || top.mat || top.form) err('hero: what the next weapon needs is wrong');
  // attack: any bigger form beats every material of a smaller one; Lv = the forms won (0–24)
  if (!(HE.atkOf({ form: 2, mat: 1 }) > HE.atkOf({ form: 1, mat: 4 }) && HE.atkOf({ form: 3, mat: 1 }) > HE.atkOf({ form: 2, mat: 4 })) || HE.atkOf({ form: 0, mat: 0 }) !== 0) err('hero: attack does not grow with the form first');
  { const h = HE.heroOf({ rank: { 'basics-intermediate': rec({ s: 70, r: 'B', pass: 0 }), 'join-advanced': rec({ s: 150, r: 'SS', pass: 0 }) } });
    if (h.forms !== 5 || h.lv !== 3 || h.xp.xp !== 250 || h.atk !== 25 + 120 || HE.FORMS_TOP !== 24 || HE.LV_TOP !== 50) err('hero: the forms, the XP level or the attack is wrong (' + h.forms + ', Lv' + h.lv + ', ' + h.atk + ')');   // XP: 中級 100 + 上級 150 (ADR 0022)
    const tr = HE.trophiesOf(h), ti = HE.titlesOf(h).map(x => x.id);
    if (!['firstWeapon', 'firstMid', 'firstGreat', 'firstMythril', 'firstLegend'].every(id => tr.includes(id)) || tr.includes('allWeapons') || tr.includes('qbJoin')) err('hero: the weapon trophies are wrong (' + tr + ')');
    if (!ti.includes('use_join') || !ti.includes('mas_join') || ti.includes('use_basics') || ti.includes('lv3')) err('hero: the titles are wrong (' + ti + ')');
    if (new Set(HE.TROPHIES.map(x => x[0])).size !== HE.TROPHIES.length || HE.TROPHIES.some(x => !HE.TROPHY_GROUPS.includes(x[2]))) err('hero: a trophy is twice, or in no group');
    // the class sees 24 digits (w3) and, for apps before the two ways, the old 8 (w)
    const pub = HE.heroPublic({ rank: { 'basics-intermediate': rec({ s: 70, r: 'B', pass: 0 }), 'join-advanced': rec({ s: 150, r: 'SS', pass: 0 }) } });
    if (pub.w3 !== '010' + '000'.repeat(6) + '004' || pub.w !== '20000004' || pub.lv !== 3 || pub.h !== 'join') err('hero: the public weapons are wrong (' + pub.w3 + ' ' + pub.w + ')');
    const back = HE.weaponsFromCode(pub.w3);
    if (key(back.join) !== '3:4:004' || key(back.basics) !== '2:1:010' || key(HE.weaponsFromCode('9').basics) !== '0:0:000') err('hero: the 24 digits do not come back'); }
  // battles: from the class log (taken part, the outcome seen on any device), and a finished battle seen here
  { const BT = await import('../js/battle.js');
    const ach = {};
    if (!BT.qbAchFromRows(ach, [{ problem_id: 'qb:abc123:join' }, { problem_id: 'qb:abc123:3', reason: 'write:where' }, { problem_id: 'qb:zz9:res', reason: 'top,mvp' }, { problem_id: 'qb:<b>:join' }, { problem_id: 'qbx:1:join' }]) || ach.joined.join() !== 'abc123,zz9' || ach.top.join() !== 'zz9' || ach.mvp.join() !== 'zz9') err('hero: battles from the class log are wrong (' + JSON.stringify(ach) + ')');
    if (BT.qbAchFromRows(ach, [{ problem_id: 'qb:abc123:join' }])) err('hero: a battle is counted twice');
    const b = { id: 'b1', mode: 'team', result: { teams: [{ t: 1, avg: 40, mvp: 'ken', members: [{ nick: 'ken' }, { nick: 'aya' }] }, { t: 0, avg: 30, mvp: 'mio', members: [{ nick: 'mio' }] }], people: [] } };
    const r1 = BT.qbAchieve(ach, b, 'aya', true), r2 = BT.qbAchieve(ach, b, 'aya', true);
    if (!r1 || r1.problem_id !== 'qb:b1:res' || r1.reason !== 'top' || r2 !== null || !ach.top.includes('b1') || ach.mvp.includes('b1')) err('hero: a won battle is not kept once');
    if (BT.qbAchieve({}, b, 'mio', false) !== null) err('hero: a battle not taken part in counts');
    const o = BT.qbOutcome(b, 'mio'), solo = BT.qbOutcome({ id: 's', mode: 'solo', result: { people: [{ nick: 'a', pts: 0 }, { nick: 'b', pts: 0 }] } }, 'a');
    if (!o || o.top || o.mvp !== true || !solo || solo.top) err('hero: the outcome of a battle is wrong');
    const sc = BT.qbScores([{ problem_id: 'qb:b1:res', reason: 'top', user_id: 'u', ok: true, created_at: '1' }, { problem_id: 'qb:b1:2', reason: 'write:x', user_id: 'u', ok: true, created_at: '2' }], 'b1').get('u');
    if (!sc || sc.pts !== 50) err('hero: the outcome row changes the battle points');
    const h = HE.heroOf({ qbAch: ach });
    if (h.bt.joined !== 3 || h.bt.top !== 2 || !HE.trophiesOf(h).includes('qbTop') || !HE.titlesOf(h).some(x => x.id === 'champ')) err('hero: the battle trophies are wrong'); }
  // a classmate's data is shown only after it is checked: nothing of it can become HTML
  const bad = HE.heroClean({ a: 'x', t: '<img src=x onerror=alert(1)>', lv: '<b>9</b>', w: '9<9', w3: '<script>', tr: '<i>', h: 'constructor', at: 'soon' });
  if (!bad || bad.t !== 'novice' || bad.lv !== 0 || bad.w3 !== '0'.repeat(24) || bad.tr !== 0 || bad.h !== null || bad.at !== 0 || bad.a !== HE.AV_TEMPLATES.knight) err('hero: a classmate\'s data is not made safe');
  if (HE.heroClean('x') !== null || HE.heroClean(null) !== null || HE.heroClean([1]) !== null) err('hero: something that is not a hero is shown');
  const good = HE.heroClean({ a: HE.AV_TEMPLATES.mage, t: 'use_join', lv: 4, w: '1234', tr: 7, h: 'join', at: 5 });   // from an app before the two ways: w only
  if (good.w3 !== '100110111113' + '0'.repeat(12) || good.lv !== 4 || good.h !== 'join' || good.t !== 'use_join' || HE.heroClean({ lv: 99 }).lv !== 50) err('hero: a good hero is changed');
  if (HE.heroClean({ w: '1234', w3: '1'.repeat(24) }).w3 !== '1'.repeat(24)) err('hero: the 24 digits do not win over the old 8');
  // the look between devices: the newer one wins; a device never drawn on takes the class's drawing; the teacher's reset comes through
  const p1 = { hero: { a: '', t: 'novice', at: 0 } };
  if (!HE.heroAdopt(p1, { a: HE.AV_TEMPLATES.mage, t: 'lv3', h: 'sort', at: 0 }) || p1.hero.a !== HE.AV_TEMPLATES.mage || p1.hero.h !== 'sort') err('hero: a new device does not take the class\'s drawing');
  const p2 = { hero: { a: HE.AV_TEMPLATES.ranger, at: 2000 } };
  if (HE.heroAdopt(p2, { a: HE.AV_TEMPLATES.mage, at: 1000 }) || p2.hero.a !== HE.AV_TEMPLATES.ranger) err('hero: an older look comes over a newer one');
  if (!HE.heroAdopt(p2, { a: '', at: 3000 }) || p2.hero.a !== '' || HE.heroPublic(p2).a !== HE.AV_TEMPLATES.knight || HE.heroPublic(p2).at !== 3000) err('hero: the teacher\'s reset does not come through');
  if (HE.heroAdopt(p2, { a: '', at: 3000 })) err('hero: the same look is taken again');
  // rank tests from another device: the history of a test never taken here, and what opens tiers / gives weapons
  const row = (test, s, r, pass, t) => ({ problem_id: `rk:${test}:${s}:${r}`, sql: JSON.stringify({ t: test, ok: 1, pass, miss: 0 }), created_at: new Date(t).toISOString() });
  const R = { 'basics-beginner': { best: 30, bestP: 0, hist: [{ s: 30, r: 'D', pass: 0, at: 5 }] } };
  const old = Array.from({ length: 12 }, (_, i) => row('basics-beginner', 20, 'D', 0, 2e12 + i));
  if (!RK.mergeRankRows(R, [row('filter-beginner', 70, 'B', 0, 1e12), row('basics-beginner', 65, 'B', 0, 1e12), ...old, { problem_id: 'where:0', sql: '' }])) err('rank: nothing merged');
  if (!R['filter-beginner'] || R['filter-beginner'].best !== 70 || HE.weaponOf(R, 'filter').form !== 1) err('rank: a test from another device is missing');
  if (R['basics-beginner'].best !== 65 || R['basics-beginner'].hist.length > 10 || HE.weaponOf(R, 'basics').form !== 1) err('rank: an old clear from another device is lost');
  if (RK.mergeRankRows(R, [row('filter-beginner', 70, 'B', 0, 1e12)])) err('rank: the same rows merged twice');
  // a SELECT list of three more columns: all three are in the problem text (they were cut at two)
  // ui.js is a page script: give it a stand-in document while it loads (nothing is drawn here)
  const stub = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => '' : k in t ? t[k] : stub), apply: () => stub });
  const hadDoc = 'document' in globalThis, hadWin = 'window' in globalThis;
  if (!hadDoc) globalThis.document = stub; if (!hadWin) globalThis.window = stub;
  const { problemHTML } = await import('../js/ui.js'), I18 = await import('../js/i18n.js');
  if (!hadDoc) delete globalThis.document; if (!hadWin) delete globalThis.window;
  for (const l of ['ja', 'en', 'my']) await I18.loadLang(l);
  const three = RK.rankProblems(eng, 'basics', 'advanced', 'A1', 12).filter(p => p.p.more && p.p.more.length === 3);
  if (!three.length) err('rank: no SELECT problem with three more columns to check');
  three.forEach(p => ['ja', 'en', 'my'].forEach(l => { const h = problemHTML(p, l); p.p.more.forEach(c => { if (!h.includes(`<code>${c}</code>`)) err(`problem text (${l}) does not ask for ${c}: ${p.sql}`); }); }));
  console.log(`   adventure: weapons, safe class data, the look between devices; ${three.length} problems with 3 more columns`);
}

/* ---------- 15f. the quiz battle (SQLクイズバトル): teams, problems of each kind, points, results ---------- */
{
  const QB = await import('../js/battle.js');
  const nk = Array.from({ length: 23 }, (_, i) => 'p' + i);
  const as = QB.qbAssign(nk, 4, 'seed1'), size = [0, 0, 0, 0]; Object.values(as).forEach(t => size[t]++);
  if (Object.keys(as).length !== 23 || Math.max(...size) - Math.min(...size) > 1) err(`battle: teams are not even ${JSON.stringify(size)}`);
  const late = QB.qbAssign([...nk, 'x1', 'x2'], 4, 'seed2', as);
  if (nk.some(n => late[n] !== as[n]) || late.x1 === undefined || late.x2 === undefined) err('battle: a late student moved the others');
  let n = 0;
  const keys = QB.qbLessons(LESSONS.map(l => l.key));
  for (const k of keys) for (const type of QB.QB_TYPES) {
    const p = QB.qbProblem(eng, [k], type, `chk|${k}`, 1); n++;
    if (!p) { err(`battle: no ${type} problem for ${k}`); continue; }
    if (!p.qb || !p.test || p.qbType !== type) err(`battle: ${k} ${type}: not marked as a battle problem`);
    let right = false; try { right = grade(eng.runUser(p.sql), eng.exec(p.sql), p.ordered).ok; } catch (e) { right = false; }
    if (!right) err(`battle: ${k} ${type}: the model answer is not right: ${p.sql}`);
    if (type === 'choice') {
      const c = p.choice; if (!c || c.options.length !== 4 || c.options[c.answer] !== p.sql || c.options.filter(o => o === p.sql).length !== 1) { err(`battle: ${k}: the choices are wrong`); continue; }
      c.options.forEach((o, i) => { if (i === c.answer) return; let ok = false; try { ok = grade(eng.runUser(o), eng.exec(p.sql), p.ordered).ok; } catch (e) { ok = false; } if (ok) err(`battle: ${k}: a wrong choice gives the right result: ${o}`); });
    }
    if (type === 'order') { const t = eng.orderTask(p), by = Object.fromEntries(t.chunks.map(c => [c.id, c.text])); if (t.answer.length > QB.QB_PIECES + 3) err(`battle: ${k}: ${t.answer.length} pieces`); try { if (!grade(eng.runUser(t.answer.map(id => by[id]).join(' ') + ';'), eng.exec(p.sql), p.ordered).ok) err(`battle: ${k}: the right order is not right`); } catch (e) { err(`battle: ${k}: the right order fails`); } }
    if (type === 'fill') { const t = eng.fillTask(p); try { if (!grade(eng.runUser(eng.fillSql(t, t.answers)), eng.exec(p.sql), p.ordered).ok) err(`battle: ${k}: the filled SQL is not right`); } catch (e) { err(`battle: ${k}: the filled SQL fails`); } }
    if (type === 'write' && !p.typed) err(`battle: ${k}: a typed problem is not marked`);
  }
  if (QB.qbProblem(eng, ['where'], 'write', 's', 1).sql === QB.qbProblem(eng, ['where'], 'write', 's', 2).sql && QB.qbProblem(eng, ['where'], 'write', 's', 3).sql === QB.qbProblem(eng, ['where'], 'write', 's', 4).sql) err('battle: the problems do not change');
  // points from the class log: one per problem, from its kind; the join row; a team's average and its MVP
  const b = { id: 'b1', mode: 'team', teams: 2, assign: { ann: 0, ben: 0, cat: 1, dan: 1 } };
  const members = [['u1', 'ann'], ['u2', 'ben'], ['u3', 'cat'], ['u4', 'dan']].map(([user_id, nickname]) => ({ user_id, nickname }));
  const r = (u, p, ok, reason, t) => ({ user_id: u, problem_id: p, ok, reason, created_at: new Date(t).toISOString() });
  const rows = [r('u1', 'qb:b1:join', true, 'join', 1), r('u1', 'qb:b1:0', true, 'write:where', 2), r('u1', 'qb:b1:0', true, 'write:where', 3), r('u1', 'qb:b1:1', false, 'choice:where', 4),
    r('u2', 'qb:b1:join', true, 'join', 1), r('u3', 'qb:b1:0', true, 'order:where', 5), r('u3', 'qb:b1:1', true, 'fill:where', 6), r('u3', 'qb:b9:0', true, 'write:where', 7), r('u4', 'qb:b1:0', true, 'nonsense:x', 8)];
  const sc = QB.qbScores(rows, 'b1');
  if (sc.get('u1').pts !== 50 || sc.get('u1').ok !== 1 || sc.get('u1').tried !== 2 || sc.get('u3').pts !== 50 || sc.get('u4').pts !== 0) err(`battle: points are wrong ${JSON.stringify([...sc])}`);
  const res = QB.qbResults(b, rows, members);
  const t0 = res.teams.find(x => x.t === 0), t1 = res.teams.find(x => x.t === 1);
  if (t0.n !== 2 || t0.avg !== 25 || t0.mvp !== 'ann' || t1.n !== 2 || t1.avg !== 25 || t1.mvp !== 'cat') err(`battle: team averages / MVP are wrong ${JSON.stringify(res.teams.map(x => [x.t, x.n, x.avg, x.mvp]))}`);
  if (res.people[0].nick !== 'cat' || res.people[1].nick !== 'ann') err('battle: at the same points, more right answers first');
  const pub = QB.qbPublish(res); if (JSON.stringify(pub).length > 4000 || pub.people.some(p => 'user' in p)) err('battle: the published results are too big or carry user ids');
  if (QB.places([{ v: 5 }, { v: 5 }, { v: 3 }], x => x.v).join() !== '1,1,3') err('battle: places are wrong');
  if (!QB.isQbRow({ problem_id: 'qb:x:1' }) || QB.isQbRow({ problem_id: 'rk:x' }) || QB.qbRow('abc', 12, 'write', true, 'wherehaving', 'x').problem_id.length > 80 || QB.qbRow('abc', 1, 'write', true, 'a'.repeat(60), '').reason.length > 40) err('battle: class log rows are wrong');
  // the live board for the students: teams (or everyone), the secret last minute, and a board from the network checked
  const bl = Object.assign({ state: 'run', end: 100000, hideLast: true }, b);
  const pl = QB.qbLivePayload(bl, res, 10000), ph = QB.qbLivePayload(bl, res, 100000 - 30000);
  if (!pl.teams || pl.teams.length !== 2 || pl.teams.some(x => 'members' in x) || !ph.hidden || ph.teams) err('battle: the live board is wrong');
  if (QB.qbHidden(Object.assign({}, bl, { hideLast: false }), 99000) || !QB.qbHidden(bl, 99000) || QB.qbHidden(Object.assign({}, bl, { state: 'done' }), 99000)) err('battle: the secret last minute is wrong');
  const solo = QB.qbLivePayload(Object.assign({}, bl, { mode: 'solo' }), res, 10000);
  if (!solo.people || solo.people[0][0] !== 'cat' || solo.people[0][1] !== 50) err('battle: the live board of everyone is wrong');
  const lc = QB.qbLiveClean({ bid: 'b1', teams: [{ t: 0, avg: '<b>', n: 2 }, { t: 9, avg: 1 }, 'x'] }, 'b1');
  if (!lc || lc.teams.length !== 1 || lc.teams[0].avg !== 0 || QB.qbLiveClean({ bid: 'other', hidden: true }, 'b1') !== null || QB.qbLiveClean({ bid: 'b1', people: [['<i>', '5'], [3, 4]] }, 'b1').people.length !== 1) err('battle: a board from the network is not checked');
  console.log(`   quiz battle: ${keys.length} lessons × ${QB.QB_TYPES.length} kinds = ${n} problems; teams, points, results and the live board`);
}

/* ---------- 15g. HackerRank / paiza in the class log: sent, back on another device, seen by the teacher ---------- */
{
  const QL = await import('../js/questlog.js'), HR = await import('../js/hr.js'), PZ = await import('../js/pz.js');
  const hrIds = HR.HR_PROBLEMS.filter(p => !p.mock && !p.ex).slice(0, 3).map(p => p.id), pzIds = PZ.PZ_PROBLEMS.slice(0, 4).map(p => p.id);
  const one = { hr: { ok: [...hrIds, 'nonsense'], mock: [{ at: 1700000000000, ids: ['x'], pts: 3, ms: 900000 }, { at: 1700000500000, ids: [], pts: 4, ms: 1000 }] }, pz: { ok: pzIds } };
  const rows = QL.questRowsMissing(one, []);
  if (rows.length !== hrIds.length + 2 + pzIds.length || rows.some(r => !QL.isQuestRow(r) || r.problem_id.length > 80 || (r.reason && r.reason.length > 40))) err('quests: the rows to send are wrong');
  if (QL.questRowsMissing(one, rows).length) err('quests: rows the class log has are sent again');
  const two = {};
  if (!QL.questsFromRows(two, rows.map(r => Object.assign({ created_at: '' }, r)))) err('quests: nothing came back');
  if (two.hr.ok.join() !== hrIds.join() || two.pz.ok.join() !== pzIds.join() || two.hr.mock.length !== 2 || two.hr.mock[1].pts !== 4 || two.hr.mock[0].ids.length) err(`quests: what came back is wrong ${JSON.stringify(two)}`);
  if (QL.questsFromRows(two, rows)) err('quests: the same rows were taken twice');
  if (QL.questsFromRows({}, [{ problem_id: 'hrm:5', ok: true, sql: '{bad' }, { problem_id: 'hr:nope', ok: true }, { problem_id: 'pz:' + pzIds[0], ok: false }])) err('quests: bad rows were taken');
  const by = QL.questsByUser(rows.map(r => Object.assign({ user_id: 'u1' }, r))).get('u1');
  if (!by || by.hr !== hrIds.length || by.mock !== 4 || by.pzN !== pzIds.length) err(`quests: the teacher's view is wrong ${JSON.stringify(by)}`);
  console.log('   HackerRank / paiza: rows to send, back on another device, the teacher\'s view');
}

/* ---------- 15o. Python のバトル (battle-py.js): the four kinds from the Python course ---------- */
{
  const QB = await import('../js/battle.js'), BP = await import('../js/battle-py.js'), P = await import('../js/pandas.js');
  const keys = P.PD_LESSONS.filter(l => BP.qbPyOk(l.key)).map(l => l.key);
  if (keys.includes('pd_plot') || keys.some(k => k.startsWith('st_')) || keys.length < 15) err('python battle: the lessons it may ask are wrong');
  let made = 0;
  for (const key of keys) for (let i = 0; i < 12; i++) for (const type of QB.QB_TYPES) {
    const p = BP.qbPyOne(key, type, 'chk' + i, i, 0);
    if (!p) { err(`python battle: no ${type} problem for ${key} (${i})`); continue; }
    made++;
    if (!p.py || !p.qb || p.qbType !== type || p.lesson !== key) err(`python battle: ${key} ${type} is not marked as a battle problem`);
    if (type === 'choice') {
      const o = p.choice.options;
      if (o.length !== 4 || new Set(o).size !== 4 || o[p.choice.answer] !== p.code) err(`python battle: the choice of ${p.code} is wrong`);
    } else if (type === 'order') {
      const t = p.pyOrder, real = t.chunks.filter(c => !c.distractor);
      if (!BP.pySameText(BP.pyOrderCode(t, t.answer), p.code)) err(`python battle: the pieces of ${p.code} do not make it`);
      if (real.length < 3 || t.chunks.length > 8) err(`python battle: ${p.code} has ${t.chunks.length} pieces`);
      const x = t.chunks.find(c => c.distractor); if (x && real.some(c => c.text === x.text)) err(`python battle: the wrong piece of ${p.code} is a real one`);
    } else if (type === 'fill') {
      const t = p.pyFill;
      if (BP.pyFillCode(t, t.answers) !== p.code || t.answers.length < 2 || t.answers.some(a => !a.trim())) err(`python battle: the blanks of ${p.code} are wrong`);
      if (!BP.pyFillMarks(t, t.answers.map(a => ` ${a} `)).every(Boolean) || BP.pyFillMarks(t, t.answers.map(() => 'zz')).some(Boolean)) err('python battle: blanks are not marked right');
    } else if (!p.typed) err('python battle: 全部入力 is not typed');
  }
  // a battle with SQL and Python lessons asks both; its name and the words of the kinds follow
  const both = ['where', 'pd_num'], seen = new Set();
  for (let n = 0; n < 30; n++) { const p = QB.qbProblem(eng, both, 'choice', 'mix', n); if (p) seen.add(p.py ? 'py' : 'sql'); }
  if (seen.size !== 2) err('python battle: a battle of both does not ask both');
  if (QB.qbTitleKey({ lessons: ['pd_num'] }) !== 'qb.titlePy' || QB.qbTitleKey({ lessons: both }) !== 'qb.titleMix' || QB.qbTitleKey({ lessons: ['where'] }) !== 'qb.title') err('python battle: the name is wrong');
  if (QB.qbTypeDKey({ lessons: ['pd_num'] }, 'choice') !== 'qb.typeDPy.choice' || QB.qbTypeDKey({ lessons: ['where'] }, 'choice') !== 'qb.typeD.choice') err('python battle: the words of the kinds are wrong');
  if (BP.qbLangOf(both) !== 'both' || BP.qbLangOf(['pd_num']) !== 'py' || BP.qbLangOf(['where']) !== 'sql') err('python battle: the language of a battle is wrong');
  if (QB.qbChOf('pd_group') !== 'agg' || QB.qbPoints({ bonus: { ch: true } }, { type: 'write', lesson: 'pd_merge' }).mul !== 1.5) err('python battle: the chapter × of a Python lesson is wrong');
  console.log(`   ${made} python battle problems`);
}

/* ---------- 15p. 振り返り: the class's stumbles (the teacher), a student's misses into today's review ---------- */
{
  const QB = await import('../js/battle.js'), M = await import('../js/mastery.js');
  const T0 = Date.parse('2026-12-02T01:00:00Z');
  const row = (u, n, ok, reason, sql, s, bid = 'b1') => ({ user_id: u, problem_id: `qb:${bid}:${n}`, ok, reason, sql, created_at: new Date(T0 + s * 1000).toISOString() });
  const rows = [
    row('u1', 0, false, 'write:where:9000', 'SELECT * FROM t WHERE a = 1', 10), row('u1', 0, false, 'skip:write:where:20000', null, 30),   // wrong, then left
    row('u2', 0, false, 'skip:fill:where:5000', null, 12),                                                                              // left without an answer
    row('u3', 0, false, 'order:where:5000', 'SELECT a', 14), row('u3', 0, true, 'order:where:8000', 'SELECT * FROM t WHERE a = 2', 18),   // wrong, then right
    row('u4', 0, true, 'choice:where:3000', 'x', 15),
    row('u1', 1, true, 'write:sort:1', '', 40), row('u2', 1, true, 'write:sort:1', '', 41), row('u3', 1, false, 'write:sort:1', 'bad', 42),
    row('u1', 2, false, 'write:agg:1', 'bad', 50), row('u2', 2, false, 'write:agg:1', 'bad', 51),   // 2 tried: too few
    row('u1', 0, false, 'write:where:1', 'other battle', 5, 'b2'), { user_id: 'u1', problem_id: 'qb:b1:join', ok: true, reason: 'join', created_at: new Date(T0).toISOString() }
  ];
  const st = QB.qbStumbles({ id: 'b1' }, rows);
  if (st.length !== 2 || st[0].lesson !== 'where' || st[0].tried !== 4 || st[0].miss !== 3 || st[1].lesson !== 'sort' || st[1].tried !== 3 || st[1].miss !== 1) err(`stumbles: the lessons are wrong ${JSON.stringify(st.map(x => [x.lesson, x.tried, x.miss]))}`);
  const ex = (st[0] || { ex: [] }).ex;
  if (ex.length !== 3 || ex[0].sql !== 'SELECT a' || ex[1].sql !== 'SELECT * FROM t WHERE a = 1' || !ex[2].skip || ex[2].user !== 'u2') err('stumbles: the examples are not in order (wrong answers first, the latest first)');
  if (QB.qbStumbles({ id: 'b1' }, rows, { min: 2, top: 1 }).length !== 1 || QB.qbStumbles({ id: 'b1' }, rows, { min: 2 })[0].lesson !== 'agg') err('stumbles: min / top are not used');
  // a student's misses → today's review, also in a lesson not finished yet (only the patterns the battle sent)
  const t = new Date(2026, 11, 2).getTime(), topics = M.patternsOf('where', eng).list, k = `where|${topics[0]}`;
  const pat = M.patFromBattle({}, [k], t), w = M.patWaiting({ lessons: {}, pat }, t, eng);
  if (!pat[k] || pat[k].due !== t || !pat[k].qb || pat[k].ng !== 1) err('review: a missed pattern is not put in today');
  if (w.due.length !== 1 || w.due[0].key !== k || w.fresh.length) err(`review: an unfinished lesson shows more than the battle sent (${w.due.length} due, ${w.fresh.length} new)`);
  const w2 = M.patWaiting({ lessons: { where: { done: t - 86400000 } }, pat }, t, eng);
  if (w2.due.length !== 1 || w2.fresh.length !== topics.length - 1) err('review: a finished lesson lost its new patterns');
  if (M.patWaiting({ lessons: {}, pat: {} }, t, eng).due.length) err('review: patterns appear without a battle');
  console.log('   battle review: the class\'s stumbles, misses into today\'s review');
}

/* ---------- 15q. 実力でチーム分け: strengths from the battles and the lessons, teams evened out ---------- */
{
  const QB = await import('../js/battle.js'), QS = await import('../js/qbstats.js');
  const nk = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'], sk = new Map(nk.map((n, i) => [n, i < 4 ? 3 : 1])), sumsOf = (as, teams) => { const s = Array(teams).fill(0), z = Array(teams).fill(0); nk.forEach(n => { s[as[n]] += sk.get(n); z[as[n]]++; }); return [s, z]; };
  for (let i = 0; i < 20; i++) { const [s, z] = sumsOf(QB.qbAssign(nk, 2, 'sk' + i, {}, sk), 2); if (s[0] !== s[1] || z[0] !== 4) { err(`teams by skill: not even (${s} / ${z})`); break; } }
  for (const order of [nk, [...nk].reverse()]) {   // as they join, one by one (the strong first, or the weak first)
    let as = {}; order.forEach((n, i) => { as = QB.qbAssign(order.slice(0, i + 1), 2, 'one' + i, as, sk); });
    const [s, z] = sumsOf(as, 2); if (Math.abs(s[0] - s[1]) > 2 || z[0] !== 4) err(`teams by skill: joining one by one is not even (${s})`);
  }
  if (JSON.stringify(QB.qbAssign(nk, 3, 'x')) !== JSON.stringify(QB.qbAssign(nk, 3, 'x', {}, null))) err('teams: random teams changed');
  const members = [['a', 'ua'], ['b', 'ub'], ['c', 'uc']].map(([nickname, user_id]) => ({ nickname, user_id }));
  const attempts = [...Array.from({ length: 10 }, (_, i) => ({ user_id: 'ua', problem_id: 'where:write:' + i, ok: true })), ...Array.from({ length: 5 }, (_, i) => ({ user_id: 'ub', problem_id: 'where:write:' + i, ok: true })), { user_id: 'ub', problem_id: 'where:write:x', ok: false }];
  const at = i => new Date(Date.parse('2026-12-01T01:00:00Z') + i * 1000).toISOString();
  const qbRows = [['ua', 0], ['ua', 1], ['ub', 0]].map(([u, n], i) => ({ user_id: u, problem_id: `qb:h1:${n}`, ok: true, reason: 'write:where:9000', created_at: at(i) }));
  const st = QS.qbSkills(['a', 'b', 'c'], members, attempts, qbRows, [{ id: 'h1' }]);
  if (!(Math.abs(st.get('a') - 4 / 3) < 1e-9 && Math.abs(st.get('b') - 2 / 3) < 1e-9 && Math.abs(st.get('c') - 1) < 1e-9)) err(`strengths are wrong: ${JSON.stringify([...st])}`);
  if (QS.qbSkills(['a', 'c'], members, [], [], []).get('a') !== 1) err('strengths: no data should be the middle (1)');
  console.log('   teams by skill: strengths from battles and lessons, evened out');
}

/* ---------- 15r. 理解テストで免除 (exempt.js): 4 problems per lesson, pass with at most one miss, the lesson counts as cleared ---------- */
{
  const EX = await import('../js/exempt.js'), { LESSONS } = await import('../js/lessons.js');
  let made = 0;
  for (const l of LESSONS) {
    if (!EX.exLessonOk(l.key)) continue;
    for (const seed of ['c1', 'c2']) {
      const ps = EX.exProblems(eng, l.key, seed);
      if (ps.length !== 4) { err(`exempt: ${l.key} made ${ps.length} problems`); continue; }
      made++;
      if (!ps[0]._order || ps[0].typed || !ps.slice(1).every(p => p.typed && p.rank && p.ex && p.test)) err(`exempt: ${l.key}: the kinds are wrong`);
      if (new Set(ps.map(p => p.sql)).size !== 4 || new Set(ps.map(p => p.id)).size !== 4) err(`exempt: ${l.key}: problems repeat`);
      const t = ps[0]._order, by = Object.fromEntries(t.chunks.map(c => [c.id, c.text]));
      if (t.answer.some(id => !by[id])) err(`exempt: ${l.key}: the ordering problem's answer is not among its pieces`);
    }
  }
  if (EX.exLessonOk('intro') || EX.exLessonOk('an_case') || !EX.exLessonOk('where')) err('exempt: the lessons it is offered for are wrong');
  const items = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }], all = { a: true, b: true, c: true, d: true };
  if (!EX.exResult(items, all, {}).pass || !EX.exResult(items, all, { b: 1 }).pass || EX.exResult(items, all, { b: 1, c: 1 }).pass || EX.exResult(items, { a: true, b: true, c: true }, {}).pass || EX.exResult(items.slice(0, 3), { a: true, b: true, c: true }, {}).pass) err('exempt: pass / fail is wrong');
  const pr = { lessons: { sort: { done: 5 } } };
  if (!EX.exMark(pr, 'where', 1000) || !pr.lessons.where.ex || pr.lessons.where.done !== 1000 || EX.exMark(pr, 'sort', 2000) || pr.lessons.sort.ex || !EX.exDone(pr, 'where') || EX.exDone(pr, 'sort')) err('exempt: marking a lesson is wrong');
  const row = EX.exRow('where', { pass: true, ok: 4, n: 4, miss: 1 });
  if (row.problem_id !== 'lx:where' || !row.ok || !EX.isExRow(row) || row.reason !== 'ex:4/4:1') err('exempt: the class log row is wrong');
  const by = EX.exByUser([Object.assign({ user_id: 'u1' }, row), { user_id: 'u2', problem_id: 'lx:sort', ok: false }, { user_id: 'u1', problem_id: 'lx:nope', ok: true }]);
  if (!by.get('u1') || !by.get('u1').has('where') || by.get('u1').size !== 1 || by.has('u2')) err('exempt: who passed what is wrong');
  if (EX.exClassOk({ tasks: { exempt: false } }) || !EX.exClassOk({ tasks: {} }) || !EX.exClassOk(null)) err('exempt: the class switch is wrong');
  console.log(`   understanding tests: ${made} sets of 4 problems`);
}

/* ---------- 15s. the lectures in more languages (lec-tr.js): the files' keys, no Japanese left, how much is done ---------- */
{
  const LT = await import('../js/lec-tr.js'), fs = await import('node:fs');
  const { execFileSync } = await import('child_process'), list = JSON.parse(execFileSync(process.execPath, [new URL('./lec-strings.mjs', import.meta.url).pathname, 'all']).toString());
  const keys = new Set(list.map(x => x.k));
  if (keys.size !== list.length) err('lectures: two sentences have the same key (lecKey)');
  const cover = [];
  for (const lang of LT.LEC_TR_LANGS) {
    const f = new URL(`../js/lec-tr/${lang}.js`, import.meta.url);
    if (!fs.existsSync(f)) { cover.push(`${lang} 0`); continue; }
    const tr = (await import(f.href)).default || {};
    let n = 0;
    for (const [k, v] of Object.entries(tr)) {
      if (!keys.has(k)) { warn(`lectures ${lang}: a sentence no longer in the lectures (${k})`); continue; }
      if (typeof v !== 'string' || !v.trim()) err(`lectures ${lang}: empty ${k}`);
      else if (/[぀-ヿ]/.test(v) || (lang !== 'zh' && /[一-鿿]/.test(v)) || /\{[^|}]+\|[^}]+\}/.test(v)) err(`lectures ${lang}: Japanese left in ${k}`);
      else n++;
    }
    cover.push(`${lang} ${n}`);
  }
  console.log(`   lecture translations (of ${list.length}): ${cover.join(' · ')}`);
}

/* ---------- 15t. the monsters of 配信 (monsters.js): 99 sprites, every item gets one, the book ---------- */
{
  const M = await import('../js/monsters.js'), A = await import('../js/mon-art.js');
  const { LESSONS } = await import('../js/lessons.js'), { PD_LESSONS } = await import('../js/pandas.js');
  if (M.MON_IDS.length !== 99 || new Set(M.MON_IDS).size !== 99) err('monsters: not 99 different ids');
  for (const id of [...M.MON_IDS, M.MON_GUIDE_ID]) {
    const rows = M.monRows(id), a = id === M.MON_GUIDE_ID ? A.MON_GUIDE : A.MON_ART[M.monParse(id).fam][M.monParse(id).line][M.monParse(id).tier - 1];
    if (!rows || rows.length !== 16 || rows.some(r => r.length !== 16)) { err(`monsters: ${id} is not 16 × 16`); continue; }
    const col = Object.assign({}, A.MON_COL, a.p), bad = [...new Set(rows.join('').replace(/\./g, ''))].filter(c => !col[c]);
    if (bad.length) err(`monsters: ${id} uses colours it does not have (${bad.join('')})`);
    if (!rows.join('').replace(/\./g, '').length) err(`monsters: ${id} is empty`);
    if (!/<svg/.test(M.monSVG(id, 20))) err(`monsters: ${id} draws nothing`);
  }
  for (const lang of LANGS) { const miss = [...M.MON_IDS.map(M.monKey), 'mon.guide', ...M.MON_FAMS.map(f => 'mon.fam.' + f)].filter(k => !(k in dicts[lang])); if (miss.length) err(`monsters ${lang}: no name for ${miss.slice(0, 3).join(', ')}`); }
  // every lesson and Python lesson: a monster of its family; neighbours in a chapter differ; the last one is ★3
  LESSONS.forEach(l => { const m = M.monOf({ type: 'lecture', ref: l.key }); if (!m || !M.monParse(m.id)) err(`monsters: lesson ${l.key} has none`); });
  PD_LESSONS.forEach(l => { const m = M.monOf({ type: 'py', ref: l.key }); if (!m || m.fam !== 'py') err(`monsters: Python ${l.key} is not in the Python family`); });
  const byCh = {}; LESSONS.forEach(l => (byCh[l.ch] = byCh[l.ch] || []).push(M.monOf({ type: 'lecture', ref: l.key })));
  Object.entries(byCh).forEach(([ch, ms]) => { if (ms.length > 1 && ms.some((m, i) => i && m.line === ms[i - 1].line)) err(`monsters: two lessons in a row of ${ch} have the same kind`); if (ms[ms.length - 1].tier !== 3) err(`monsters: the last lesson of ${ch} is not ★3`); });
  const cases = [[{ type: 'rank', id: 'a', ref: 'join-beginner' }, 'join', 1], [{ type: 'rank', id: 'a', ref: 'join-advanced' }, 'join', 3], [{ type: 'pz', id: 'a', ref: '5' }, 'mix', 3], [{ type: 'pz', id: 'a', ref: '1' }, 'mix', 1],
    [{ type: 'hr', id: 'a', ref: 'mock' }, 'mix', 3], [{ type: 'check', id: 'a', ref: 'x', n: 4 }, 'mix', 1], [{ type: 'hero', id: 'a', ref: 'weapon:sub:2' }, 'sub', 2], [{ type: 'rank', id: 'a', ref: 'agg-beginner', mon: 3 }, 'agg', 3], [{ type: 'rankup', id: 'a', ref: 'func' }, 'func', 1]];
  cases.forEach(([it, fam, tier]) => { const m = M.monOf(it); if (!m || m.fam !== fam || m.tier !== tier) err(`monsters: ${JSON.stringify(it)} → ${m && m.id} (want ${fam} ★${tier})`); });
  if (M.monOf({ type: 'rankup', id: 'a', ref: 'func' }, { ruTier: 2 }).tier !== 3) err('monsters: the ladder does not grow');
  if (M.monOf({ type: 'read', id: 'a', ref: 'certs' }).id !== M.MON_GUIDE_ID) err('monsters: a document should get the guide');
  if (M.monOf({ type: 'rank', id: 'q1', ref: 'sort-beginner' }).id !== M.monOf({ type: 'rank', id: 'q1', ref: 'sort-beginner' }).id) err('monsters: not the same monster for everyone');
  const pr = {}; if (M.dexAdd(pr, ['basics.0.1', 'basics.0.1', 'nope']).length !== 1 || M.dexCount(pr) !== 1 || M.dexAdd(pr, ['basics.0.1']).length) err('monsters: the book does not count right');
  console.log(`   monsters: ${M.MON_IDS.length} + the guide, ${M.MON_FAMS.length} families`);
}

/* ---------- 15u. the bosses' looks and the strength from the students (raid.js b.skin, b.auto; qbstats.qbDpm) ---------- */
{
  const R = await import('../js/raid.js'), Q = await import('../js/qbstats.js'), A = await import('../js/raid-art.js'), Mo = await import('../js/mon-art.js');
  Object.entries(A.RAID_ART).forEach(([k, a]) => { const rows = a.r.map(r => (r.length === 12 ? r + [...r].reverse().join('') : r)), col = Object.assign({}, Mo.MON_COL, a.p);
    if (rows.length !== 24 || rows.some(r => r.length !== 24)) err(`bosses: ${k} is not 24 × 24`);
    const bad = [...new Set(rows.join('').replace(/\./g, ''))].filter(c => !col[c]); if (bad.length) err(`bosses: ${k} uses colours it does not have (${bad.join('')})`); });
  [...R.RAID_SKINS.cpu, ...R.RAID_SKINS.teacher].forEach(s => {
    if (!/<rect/.test(R.raidSVG(s, 40))) err(`bosses: ${s} draws nothing`);
    for (const lang of LANGS) if (!(R.raidSkinKey(s) in dicts[lang])) err(`bosses ${lang}: no name for ${s}`);
  });
  if (R.raidAutoSkin('cpu', ['where', 'like', 'between'], 'x').indexOf('c.filter.') !== 0) err('bosses: a WHERE battle should get a forest boss');
  if (!R.RAID_DRAGONS.includes(R.raidAutoSkin('cpu', ['where', 'orderby', 'join_inner', 'groupby'], 'x'))) err('bosses: a mixed battle should get a dragon');
  if (!R.RAID_SKINS.teacher.includes(R.raidAutoSkin('teacher', ['where'], 'x'))) err('bosses: the teacher boss needs an outfit');
  if (new Set(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map(id => R.raidAutoSkin('cpu', ['where'], id))).size < 2) err('bosses: おまかせ always gives the same boss');
  if (R.raidSkin({ boss: 'cpu', skin: 't.witch' }) !== 'dragon' || R.raidSkin({ boss: 'teacher' }) !== 'maou') err('bosses: a look of the other kind should not be used');
  // the strength: u1 12 per minute, u2 6 (5 minutes of 選択 at 10), u3 none → the middle one
  const T0 = 1e12, row = (u, n, ok) => ({ problem_id: `qb:h1:${n}`, user_id: u, ok, reason: `choice:where:4000`, created_at: new Date(T0 + n * 1000).toISOString() });
  const rows = [...[1, 2, 3, 4, 5, 6].map(n => row('u1', n, true)), ...[1, 2, 3].map(n => row('u2', n, true)), row('u2', 4, false)];
  const dpm = Q.qbDpm(rows, [{ id: 'h1', mode: 'solo', sec: 300, start: T0, end: T0 + 300000 }]);
  if (Math.round(dpm.get('u1')) !== 12 || Math.round(dpm.get('u2')) !== 6) err(`bosses: damage per minute ${[...dpm].map(x => x.join('=')).join(', ')} (want u1 12, u2 6)`);
  const b = { id: 'nb', boss: 'cpu', level: 'normal', sec: 300 }; b.auto = R.raidAbil(b, dpm, [{ user_id: 'u1' }, { user_id: 'u2' }, { user_id: 'u3' }]);
  if (Object.keys(b.auto.ab).some(k => /u1|u2/.test(k)) || b.auto.med !== 9) err('bosses: the abilities should be kept under keys, the middle one 9');
  const hp = R.raidAutoMax(b, ['u1', 'u2', 'u3'], 3);   // (12 + 6 + 9) × 5 min × 95%
  if (hp !== Math.round(27 * 5 * 0.95 / 10) * 10) err(`bosses: auto HP ${hp}`);
  if (R.raidAutoMax(Object.assign({}, b, { level: 'easy' }), ['u1', 'u2', 'u3'], 3) >= hp || R.raidAutoMax(Object.assign({}, b, { level: 'hard' }), ['u1', 'u2', 'u3'], 3) <= hp) err('bosses: easy / hard should change the HP');
  if (R.raidAutoMax(b, ['u1'], 3) !== Math.round((12 + 9 + 9) * 5 * 0.95 / 10) * 10) err('bosses: the share of the class should count as the middle one');
  const st = R.raidState(Object.assign({}, b, { start: T0, end: T0 + 300000, n: 3 }), [], [{ user_id: 'u1', nickname: 'a' }, { user_id: 'u2', nickname: 'b' }, { user_id: 'u3', nickname: 'c' }], T0 + 1000);
  if (st.max !== Math.round(9 * 3 * 5 * 0.95 / 10) * 10) err(`bosses: raidState should use the auto HP (${st.max})`);
  console.log(`   bosses: ${R.RAID_SKINS.cpu.length} CPU + ${R.RAID_SKINS.teacher.length} teacher looks; auto HP for 12/6/? per min: ${hp}`);
}

/* ---------- 15v. the boss's tricks (raid.js battle.gim): 弱点 · 怒り · 手下 · 封印 · ヒーロー指名 ---------- */
{
  const R = await import('../js/raid.js'), { QB_TYPES } = await import('../js/battle.js');
  const T0 = 1e12, mem = [{ user_id: 'u1', nickname: 'aki' }, { user_id: 'u2', nickname: 'ben' }];
  const B = x => Object.assign({ id: 'g1', boss: 'cpu', level: 'normal', sec: 300, start: T0, end: T0 + 300000, gim: true, n: 2, rate: 24 }, x);
  const row = (u, n, type, at, ok = true) => ({ problem_id: `qb:g1:${n}`, user_id: u, ok, reason: `${type}:where:4000`, created_at: new Date(T0 + at).toISOString() });
  // 弱点: a type a minute, never the same twice in a row; the teacher's change holds a minute
  const ws = [0, 1, 2, 3, 4].map(m => R.raidWeak(B(), T0 + m * 60000 + 1000));
  if (ws.some(w => !QB_TYPES.includes(w)) || ws.some((w, i) => i && w === ws[i - 1])) err(`tricks: weak types ${ws}`);
  const bw = B({ boss: 'teacher', acts: [{ k: 'weak', at: T0 + 10000, v: 'order' }] });
  if (R.raidWeak(bw, T0 + 20000) !== 'order' || R.raidWeak(bw, T0 + 75000) === null || R.raidWeak(B({ gim: false }), T0 + 1000) !== null) err('tricks: the teacher\'s weak spot');
  // 封印: the CPU's at 45 s for 20 s, never the weak type; the teacher's
  const sl = R.raidSeal(B(), T0 + 50000);
  if (!sl || sl.until !== T0 + 65000 || sl.type === R.raidWeak(B(), T0 + 45000) || R.raidSeal(B(), T0 + 70000)) err(`tricks: the CPU's seal ${JSON.stringify(sl)}`);
  if ((R.raidSeal(B({ boss: 'teacher', acts: [{ k: 'seal', at: T0 + 5000, v: 'write' }] }), T0 + 10000) || {}).type !== 'write') err('tricks: the teacher\'s seal');
  // 弱点 ×2 on the boss
  const w0 = R.raidWeak(B(), T0 + 5000), other = QB_TYPES.find(t => t !== w0);
  const a = R.raidState(B(), [row('u1', 1, w0, 5000)], mem, T0 + 6000), c = R.raidState(B({ gim: false }), [row('u1', 1, w0, 5000)], mem, T0 + 6000);
  if (!c.dmg || a.dmg !== 2 * c.dmg || !a.log.some(e => e.w)) err(`tricks: weak ×2 (${a.dmg} vs ${c.dmg})`);
  // 怒り and 手下: hits to 3/4 call a minion (half the damage to it), past half the boss gets angry (the CPU every 20 s)
  const rows = []; for (let k = 0; k < 40; k++) rows.push(row('u1', k, other, 2000 + k * 2000));
  const st = R.raidState(B(), rows, mem, T0 + 90000);
  const L = st.log.map(e => e.k);
  if (!st.mins.length && !st.minion) err('tricks: no minion was called');
  if (st.out && st.out.win && !st.rage) err('tricks: the boss never got angry');
  if (st.rage && R.raidAtkAt(B(), 99, st.rage) - R.raidAtkAt(B(), 98, st.rage) !== R.RAID_GIM.rageEvery) err('tricks: angry, the CPU should attack every 20 s');
  const st2 = R.raidState(B({ gim: false }), rows, mem, T0 + 90000);
  if (st2.minion || st2.mins.length || st2.rage) err('tricks: without tricks nothing should change');
  // ヒーロー指名: the named student's next right answer ×3, once
  const bh = B({ boss: 'teacher', acts: [{ k: 'hero', at: T0 + 1000, v: 'aki' }] });
  const h1 = R.raidState(bh, [row('u1', 1, other, 3000)], mem, T0 + 4000), h0 = R.raidState(B({ boss: 'teacher' }), [row('u1', 1, other, 3000)], mem, T0 + 4000);
  const h2 = R.raidState(bh, [row('u1', 1, other, 3000), row('u1', 2, other, 4000)], mem, T0 + 5000);
  if (h1.dmg !== h0.dmg * 3 || h2.dmg !== h0.dmg * 4) err(`tricks: hero ×3 once (${h1.dmg}, ${h2.dmg} vs ${h0.dmg})`);
  // the teacher's summon; the payload and its check keep the tricks
  const bs = B({ boss: 'teacher', acts: [{ k: 'summon', at: T0 + 1000 }] }), ss = R.raidState(bs, [row('u1', 1, other, 3000)], mem, T0 + 4000);
  if (!ss.minion || ss.dmg !== Math.floor(h0.dmg / 2)) err(`tricks: the teacher's minion should take half (${ss.dmg})`);
  const back = R.raidClean(R.raidPayload(bs, ss).raid);
  if (!back.minion || back.minion.id !== ss.minion.id || !back.weak || !back.log.some(e => e[0] === 'summon' && e[4] > 0)) err('tricks: the payload lost the tricks');
  if (R.raidSkillKeys(B({ gim: false })).some(k => R.RAID_TRICK_SKILLS.includes(k)) || !R.raidSkillKeys(B()).includes('hero')) err('tricks: the teacher\'s buttons');
  for (const lang of LANGS) { const miss = ['raid.r.gim', 'raid.fx.rage', 'raid.log.summon', 'raid.sk.weak', 'raid.sealedBtn', 'raid.fx.heroYou'].filter(k => !(k in dicts[lang])); if (miss.length) err(`tricks ${lang}: ${miss.join(', ')}`); }
  console.log(`   tricks: weak ${ws.join('/')}; 40 hits → ${st.mins.length + (st.minion ? 1 : 0)} minions, angry at ${st.rage ? Math.round((st.rage - T0) / 1000) + 's' : '–'}, ${st.out ? (st.out.win ? 'won' : 'lost') : 'on'}`);
}

/* ---------- 16. the Python course (pandas) ---------- */
console.log('16. Python course (pandas)');
{
  const P = await import('../js/pandas.js'), { execFileSync } = await import('node:child_process');
  const probs = [];
  for (const l of P.PD_LESSONS) for (const seed of ['a', 'b', 'c', 'd']) {
    const set = P.pdSet(l.key, seed);
    if (set.items.length < P.PD_N) err(`python: ${l.key} has only ${set.items.length} practice problems`);
    [set.demo, ...set.items].forEach(p => probs.push({ id: p.id + '|' + seed, code: p.code, need: Object.keys(P.pdTables(p)), lesson: l.key }));
  }
  let res = null;
  try { res = JSON.parse(execFileSync('python3', [new URL('./pd-check.py', import.meta.url).pathname], { input: JSON.stringify({ tables: P.pdAllTables(), problems: probs }), maxBuffer: 64 << 20 }).toString()); }
  catch (e) { warn('python: CPython with pandas is not here, the reference answers were not run'); }
  if (res) {
    probs.forEach(p => { const r = res[p.id];
      if (!r || r.error) err(`python: ${p.code} fails: ${r && r.error}`);
      else if (r.kind === 'table' && !r.rows.length) err(`python: ${p.code} gives no rows`);
      else if (r.kind === 'none') err(`python: ${p.code} gives nothing`); });
    // the same answer written another way is right too
    const alt = [['books.loc[books["price"] >= 1500, ["title", "price"]]', 'books[books["price"] >= 1500][["title", "price"]]', false],
      ['books["genre"].value_counts()', 'books.groupby("genre").size()', false], ['books.sort_values("price", ascending=False).head(3)', 'books.nlargest(3, "price")', true]];
    const r2 = JSON.parse(execFileSync('python3', [new URL('./pd-check.py', import.meta.url).pathname], { input: JSON.stringify({ tables: P.pdAllTables(), problems: alt.flatMap(([a, b], i) => [{ id: 'a' + i, code: a, need: ['books'] }, { id: 'b' + i, code: b, need: ['books'] }]) }) }).toString());
    alt.forEach(([a, b, ord], i) => { if (!P.pdSame(r2['a' + i], r2['b' + i], ord)) err(`python: "${b}" should count as "${a}"`); });
    if (P.pdSame(r2.a0, r2.a1, false)) err('python: different results count as the same');
  }
  console.log(`   ${probs.length} reference answers run`);
}

/* ---------- 17. the Python course's lectures ---------- */
console.log('17. Python lectures');
{
  const P = await import('../js/pandas.js'), { PY_LECTURES, pyTopics } = await import('../js/lectures-py.js');
  const { quizAnswer } = await import('../js/lecture-kit.js'), { execFileSync } = await import('node:child_process');
  const runs = [], checks = [];
  const need = code => Object.keys(P.pdAllTables()).filter(t => new RegExp(`\\b${t}\\b`).test(code));
  const run = (id, code) => { runs.push({ id, code, need: need(code) }); return id; };
  for (const l of P.PD_LESSONS) {
    const key = l.key, L = PY_LECTURES[key];
    if (!L) { err(`python lecture: ${key} has none`); continue; }
    const t3 = (where, x) => { for (const g of ['en', 'ja', 'easy']) { const v = x && x[g];
      if (!v) err(`python lecture ${key} ${where}: no ${g}`);
      else if (g === 'easy' && /[一-鿿]/.test(v.replace(/\{[^{}|]+\|[^{}]+\}/g, ''))) err(`python lecture ${key} ${where} (easy): kanji without furigana`);
      else if (g === 'en' && /[぀-ヿ一-鿿]/.test(v)) err(`python lecture ${key} ${where} (en) contains Japanese`); } };
    const table = (where, fn) => { try { const st = fn(eng); if (!st.rows.length) err(`python lecture ${key} ${where}: empty table`); return st; } catch (e) { err(`python lecture ${key} ${where}: table fails: ${e.message}`); return null; } };
    t3('goal', L.goal);
    const types = L.slides.map(sl => (sl.cases ? 'cases' : sl.type)), covered = new Set();
    if (L.form === 3) {   // the form of ADR 0020, as the SQL lectures: recap → scene → quiz → animation → syntax → cases → mistake → practice
      if (types.join(' ') !== 'recap scene quiz anim syntax cases mistake practice') err(`python lecture ${key}: the slides are not in the order of ADR 0020 (${types.join(' ')})`);
      const screens = L.slides.reduce((n, sl) => n + (sl.frames ? sl.frames.length : 1), 0);
      if (screens > 11) err(`python lecture ${key}: ${screens} screens — at most 11`);
      const an = L.slides.find(sl => sl.type === 'anim' && !sl.cases), cs = L.slides.find(sl => sl.cases), pr = L.slides[L.slides.length - 1], rc = L.slides[0];
      if (an && (an.frames.length < 2 || an.frames.length > 4)) err(`python lecture ${key}: the animation has ${an.frames.length} frames — 2 to 4`);
      if (cs && (cs.frames.length < 2 || cs.frames.length > 3)) err(`python lecture ${key}: ${cs.frames.length} cases — 2 or 3; the other ways go on the syntax slide (forms)`);
      if (!pr.items || pr.items.length < 2 || pr.items.length > 3) err(`python lecture ${key}: the practice slide sums up in 2 or 3 points`);
      t3('recap today', rc.today);
      if (P.PD_LESSONS[0].key !== key) { if (!rc.before) err(`python lecture ${key}: the recap has no “before”`); else t3('recap before', rc.before); }
      if (L.slides.filter(sl => sl.type === 'mistake').length !== 1) err(`python lecture ${key}: one mistake`);
      L.slides.forEach(sl => (sl.forms || []).forEach((f, j) => { t3(`form ${j + 1}`, f.label); (f.covers || []).forEach(c => covered.add(c)); if (f.code) run(`${key}|form ${j + 1}`, f.code); }));
    } else {
      for (const t of ['scene', 'syntax', 'anim', 'cases', 'mistake', 'quiz', 'points', 'practice']) if (!types.includes(t)) err(`python lecture ${key}: no “${t}” slide`);
      if (types[0] !== 'scene' || types[types.length - 1] !== 'practice') err(`python lecture ${key}: starts with the scene and ends with the practice slide`);
    }
    L.slides.forEach((sl, i) => {
      const at = `slide ${i + 1}`;
      ['notes', 'items'].forEach(k => (sl[k] || []).forEach((n, j) => t3(`${at} ${k} ${j + 1}`, n)));
      ['title', 'why', 'who', 'ask', 'q'].forEach(k => { if (sl[k]) t3(`${at} ${k}`, sl[k]); });
      [sl, ...(sl.frames || [])].forEach(x => (x.side || []).forEach((fn, j) => table(`${at} side ${j + 1}`, fn)));
      if (sl.table && sl.type !== 'quiz') table(at, sl.table);
      if (sl.code) run(`${key}|${at}|code`, sl.code);
      if (sl.type === 'mistake') checks.push({ key, at, wrong: run(`${key}|${at}|wrong`, sl.wrong), right: run(`${key}|${at}|right`, sl.right) });
      if (sl.type === 'quiz') {
        sl.choices.forEach((c, j) => { if (typeof c !== 'string') t3(`${at} choice ${j + 1}`, c); });
        let a = -1; try { a = quizAnswer(sl, eng); } catch (e) { err(`python lecture ${key} quiz: the answer fails: ${e.message}`); }
        if (!(a >= 0 && a < sl.choices.length)) err(`python lecture ${key} quiz: the answer is not one of the choices`);
        if (sl.mark && !sl.code.includes(sl.mark)) err(`python lecture ${key} quiz: “${sl.mark}” is not in the code`);
        ['table', 'before'].forEach(k => { if (sl[k]) table(`quiz ${k}`, sl[k]); });
      }
      (sl.frames || []).forEach((f, j) => {
        const fat = `${at} frame ${j + 1}`;
        t3(fat, f.cap); if (sl.cases) t3(`${fat} label`, f.label);
        (f.covers || []).forEach(c => covered.add(c));
        if (!f.code) { err(`python lecture ${key} ${fat}: no code`); return; }
        if (f.mark && !f.code.includes(f.mark)) err(`python lecture ${key} ${fat}: “${f.mark}” is not in the code`);
        if (f.chart) { try { if (!/<svg/.test(f.chart(eng))) err(`python lecture ${key} ${fat}: no chart`); } catch (e) { err(`python lecture ${key} ${fat}: the chart fails: ${e.message}`); } }
        const id = run(`${key}|${fat}`, f.code), st = f.table ? table(fat, f.table) : null;
        if (st && f.res) checks.push({ key, at: fat, id, st, pass: f.res === 'pass', ordered: true });
      });
    });
    const used = new Set();
    for (let n = 0; n < 80; n++) pyTopics(key, P.pdProblem(key, 'T' + n).p).forEach(t => used.add(t));
    for (const t of used) if (!covered.has(t)) err(`python lecture ${key}: the problems use “${t}”, but no case covers it`);
  }
  let res = null;
  try { res = JSON.parse(execFileSync('python3', [new URL('./pd-check.py', import.meta.url).pathname], { input: JSON.stringify({ tables: P.pdAllTables(), problems: runs }), maxBuffer: 64 << 20 }).toString()); }
  catch (e) { warn('python lectures: CPython with pandas is not here, the code was not run'); }
  if (res) {
    const wrongIds = new Set(checks.filter(c => c.wrong).map(c => c.wrong));
    runs.forEach(r => { if (!wrongIds.has(r.id) && res[r.id].error) err(`python lecture: ${r.code} fails: ${res[r.id].error}`); });
    checks.forEach(c => {
      if (c.wrong) { const w = res[c.wrong], r = res[c.right]; if (!w.error && P.pdSame(w, r, true)) err(`python lecture ${c.key} ${c.at}: the wrong code gives the right result`); return; }
      const got = res[c.id], rows = c.st.rows.filter(r => !c.pass || r.cls === 'pass');
      const one = got && got.kind === 'value' && rows.length === 1 && rows[0].cells.length === 1;   // a p-value … shown as one cell
      const shown = one ? { kind: 'value', value: rows[0].cells[0] } : { kind: 'table', columns: c.st.cols, rows: rows.map(r => r.cells) };
      if (!got.error && !P.pdSame(got, shown, c.ordered)) err(`python lecture ${c.key} ${c.at}: the table is not what pandas gives (${JSON.stringify(got).slice(0, 160)})`);
    });
  }
  console.log(`   ${Object.keys(PY_LECTURES).length} lectures, ${runs.length} pieces of code run`);
}

/* ---------- 18. reading Python errors ---------- */
console.log('18. Reading Python errors');
{
  const P = await import('../js/pandas.js'), E = await import('../js/pyerrors.js'), { execFileSync } = await import('node:child_process');
  const probs = [E.peProblem('key', 'demo', true)], runs = [];
  for (const k of E.PE_KINDS) for (let i = 0; i < 25; i++) probs.push(E.peProblem(k, 'c' + i));
  for (const seed of ['a', 'b', 'c']) { const set = E.peSet(seed); if (new Set(set.items.map(p => p.kind)).size !== E.PE_N) err(`python errors: set ${seed} does not have ${E.PE_N} different kinds`); }
  probs.forEach((p, n) => {
    if (new Set(p.meanings).size !== 3 || p.meanings[p.meaning] !== p.cat) err(`python errors ${p.id}: the meanings are wrong`);
    if (new Set(p.fixes).size !== 3 || p.fixes[p.fixAt] !== p.fix) err(`python errors ${p.id}: the fixes are wrong`);
    if (!E.PE_TYPES.includes(p.type)) err(`python errors ${p.id}: ${p.type} is not in the cheat sheet`);
    // a fix changes only the line with the mistake
    p.fixes.forEach(f => { const fl = f.split('\n'); if (fl.length !== p.lines.length || fl.some((l, i) => i + 1 !== p.at && l !== p.lines[i])) err(`python errors ${p.id}: a fix changes another line: ${f}`); });
    const need = E.peNeed(p);
    runs.push({ id: `${n}|bad`, code: p.code, need }, { id: `${n}|fix`, code: p.fix, need }, ...p.wrong.map((w, j) => ({ id: `${n}|w${j}`, code: w, need })));
  });
  let res = null;
  try { res = JSON.parse(execFileSync('python3', [new URL('./pd-check.py', import.meta.url).pathname], { input: JSON.stringify({ tables: P.pdAllTables(), problems: runs }), maxBuffer: 64 << 20 }).toString()); }
  catch (e) { warn('python errors: CPython with pandas is not here, the code was not run'); }
  if (res) probs.forEach((p, n) => {
    const bad = res[`${n}|bad`], fix = res[`${n}|fix`], type = e => (e && e.error ? e.error.split(':')[0].replace(/^.*\./, '') : null);
    if (type(bad) !== p.type) err(`python errors: ${p.code} gives ${bad.error || 'no error'}, not ${p.type}`);
    if (fix.error) err(`python errors: the fix ${p.fix} fails: ${fix.error}`);
    p.wrong.forEach((w, j) => { const r = res[`${n}|w${j}`]; if (!r.error && !fix.error && P.pdSame(r, fix, true)) err(`python errors: the wrong fix ${w} works`); });
  });
  console.log(`   ${probs.length} problems run (the exact messages are checked in the browser with Pyodide)`);
}

console.log('19. HackerRank practice (HackerRank 対策)');
{
  const HR = await import('../js/hr.js');
  const SQL2 = await initSqlJs();
  const langs = ['ja', 'easy', 'en', 'ne', 'fr', 'my', 'bn', 'si', 'id', 'vi', 'zh'];
  HR.HR_PROBLEMS.forEach(p => {
    const s = HR.hrExpected(SQL2, p, false), h = HR.hrExpected(SQL2, p, true);
    if (!s.values.length) err(`hr ${p.id}: the answer returns no rows on the sample`);
    if (JSON.stringify(s.values) === JSON.stringify(h.values)) warn(`hr ${p.id}: the hidden rows do not change the result`);
    if (!HR.hrSubmit(SQL2, p, p.sql).every(c => c.ok)) err(`hr ${p.id}: the answer does not pass its own test cases`);
    if (HR.hrSubmit(SQL2, p, `SELECT * FROM ${Object.keys(p.tables)[0]};`).every(c => c.ok)) err(`hr ${p.id}: SELECT * passes`);
    langs.forEach(l => ['t', 'd'].concat(p.ex ? ['how'] : []).forEach(k => { if (!dicts[l][`hr.p.${p.id}.${k}`]) err(`hr ${p.id}: ${l}.js has no hr.p.${p.id}.${k}`); }));
  });
  console.log(`   ${HR.HR_PROBLEMS.length} problems`);
}

console.log('20. paiza practice (paiza 対策)');
{
  const PZ = await import('../js/pz.js');
  const SQL3 = await initSqlJs();
  const langs = ['ja', 'easy', 'en', 'ne', 'fr', 'my', 'bn', 'si', 'id', 'vi', 'zh'];
  PZ.PZ_PROBLEMS.forEach(p => {
    const s = PZ.pzExpected(SQL3, p, false), h = PZ.pzExpected(SQL3, p, true);
    if (!s.values.length) err(`pz ${p.id}: the answer returns no rows on the sample`);
    if (JSON.stringify(s.values) === JSON.stringify(h.values)) warn(`pz ${p.id}: the hidden rows do not change the result`);
    if (!PZ.pzSubmit(SQL3, p, p.sql).every(c => c.ok)) err(`pz ${p.id}: the answer does not pass its own test cases`);
    if (PZ.pzSubmit(SQL3, p, `SELECT * FROM ${Object.keys(p.tables)[0]};`).every(c => c.ok)) err(`pz ${p.id}: SELECT * passes`);
    langs.forEach(l => ['t', 'd'].concat(p.ex ? ['how'] : []).forEach(k => { if (!dicts[l][`pz.p.${p.id}.${k}`]) err(`pz ${p.id}: ${l}.js has no pz.p.${p.id}.${k}`); }));
  });
  PZ.PZ_LEVELS.forEach(lv => { const d = PZ.pzLevel(lv); if (!d.length || !d[0].ex || PZ.pzCheckIds(lv).length < 2) err(`pz level ${lv}: needs an example and practice problems`); });
  console.log(`   ${PZ.PZ_PROBLEMS.length} problems`);
}

/* ---------- 15w. the points of each kind from the classes' records (2026-12-04) and the wait after a wrong 4択 ---------- */
{
  const QB = await import('../js/battle.js'), QS = await import('../js/qbstats.js');
  Object.assign(QB.QB_PTS, QB_TODAY.pts); Object.assign(QB.QB_SPEED_REF, QB_TODAY.ref);
  const P = QB.QB_PTS;
  // the same students' time per right answer: fill 1 : choice 1.9 : order 2.8 → the points in that order, choice a little under;
  // write (2.3) is the hardest kind and pays the most, well over its time
  if (!(P.fill < P.choice && P.choice < P.order && P.order < P.write)) err('points: not fill < choice < order < write');
  const per = { fill: 1, choice: 1.87, order: 2.78 };
  Object.keys(per).forEach(k => { const r = P[k] / P.fill / per[k]; if (r < 0.8 || r > 1.25) err(`points: ${k} is ${P[k]}, far from its time (×${per[k]} of fill)`); });
  if (P.write < P.order * 1.3) err('points: write does not pay clearly the most');
  if (!(QB.QB_SPEED_REF.fill < QB.QB_SPEED_REF.choice && QB.QB_SPEED_REF.choice < QB.QB_SPEED_REF.order)) err('points: the speed times are not in the order of the kinds');
  if (!(QB.QB_WRONG_WAIT >= 5000 && QB.QB_WRONG_WAIT <= 15000)) err('points: the wait after a wrong 4択 is off');
  // a guesser (1.5 s an answer, 1 in 4 right, the wait after each wrong one) earns less a minute than the usual student (fill ≈ 10 s a right answer)
  const guess = P.choice / ((1.5 + 0.75 * QB.QB_WRONG_WAIT / 1000) / 0.25), honest = P.fill / 10;
  if (guess >= honest) err(`points: guessing the 4択 pays (${guess.toFixed(1)} vs ${honest.toFixed(1)} a second)`);
  // an auto-clicker's answers (10+ under 1.5 s in a battle) are left out of the records
  const R = (u, n, type, ms, ok = true) => ({ user_id: u, problem_id: `qb:b1:${n}`, ok, reason: `${type}:where:${ms}`, created_at: new Date(1796086800000 + n * 2000).toISOString() });
  const rows = [...Array.from({ length: 12 }, (_, n) => R('bot', n, 'order', 400)), ...Array.from({ length: 10 }, (_, n) => R('kid', n, 'fill', 9000)), ...Array.from({ length: 10 }, (_, n) => R('kid', 20 + n, 'order', 25000))];
  const st = QS.qbStats(rows);
  if (st.byType.order.right !== 10 || Math.round(st.byType.order.cost) !== 25000) err(`records: the auto-clicker is not left out (${st.byType.order.right} ${st.byType.order.cost})`);
  console.log(`15w. points ${QB.QB_TYPES.map(k => k + ' ' + P[k]).join(' · ')}, wrong 4択 wait ${QB.QB_WRONG_WAIT / 1000} s`);
}

console.log('21. Ordering pieces in groups (並べ替えの語群)');
{
  const OG = await import('../js/ordgroup.js');
  const { ALL_TABLES: AT } = await import('../js/datasets.js');
  const KWS = /^\(*(SELECT|FROM|WHERE|AND|OR|NOT|ORDER|GROUP|BY|HAVING|LIMIT|OFFSET|INSERT|INTO|VALUES|UPDATE|SET|DELETE|JOIN|INNER|LEFT|ON|AS|DISTINCT|BETWEEN|IN|LIKE|IS|NULL|ASC|DESC|CASE|WHEN|THEN|ELSE|END|CROSS)\b/i;
  let n = 0;
  for (const L of LESSONS) for (let i = 0; i < 20; i++) for (const level of [1, 2]) {
    let p; try { p = eng.drillProblem(L, `og|${L.key}|${level}|${i}`, level); } catch (e) { p = null; }
    const o = p && eng.orderTask(p); if (!o || !o.fine) continue;
    const ctx = OG.ordContext(p.sql, p.tables), cols = new Set((p.tables || []).flatMap(t => (AT[t] ? AT[t].columns.map(c => c[0]) : [])));
    o.chunks.forEach(c => { n++;
      const g = OG.pieceGroup(c.text, ctx), w = c.text.trim().split(/\s+/)[0].replace(/^\(+|[,;)]+$/g, '');
      if (KWS.test(c.text.trim()) && /^[A-Za-z]+$/.test(w) && g !== 'kw') err(`order groups: "${c.text}" is a keyword piece but in ${g} ← ${p.sql}`);
      if (g === 'table' && cols.has(w) && !(p.tables || []).includes(w)) err(`order groups: column "${w}" is in the table group ← ${p.sql}`);
      if (g === 'table' && !ctx.tables.has(w)) err(`order groups: "${w}" is not a table of the problem ← ${p.sql}`);
      if (g === 'col' && /^'/.test(w)) err(`order groups: value "${c.text}" is in the column group ← ${p.sql}`); });
  }
  console.log(`   ${n} pieces checked`);
}

console.log('26. factory rules: one word, one name, one clock, one icon set (docs/glossary.md)');
{
  const fsx = await import('node:fs'), md = fsx.readFileSync(new URL('../docs/glossary.md', import.meta.url), 'utf8');
  const ja = (await import('../i18n/ja.js')).default;
  // 1. the words: no 「使わない」 word in a Japanese string (but the keys listed as exceptions)
  const rows = md.split('\n').filter(l => /^\| [^-|]/.test(l) && !/^\| 使う /.test(l) && !/^\| 正/.test(l) && !/^\| `/.test(l)).map(l => l.split('|').slice(1, -1).map(c => c.trim()));
  let words = 0;
  rows.forEach(([use, bad, keep]) => { if (!bad) return; const ok = new Set((keep || '').split(',').map(x => x.trim()).filter(Boolean)), bads = bad.split(',').map(x => x.trim()).filter(Boolean); words += bads.length;
    Object.entries(ja).forEach(([k, v]) => { if (ok.has(k) || typeof v !== 'string') return; bads.forEach(w => { if (v.includes(w)) err(`glossary: ja ${k} has 「${w}」 — write 「${use}」 (docs/glossary.md)`); }); }); });
  // 1b. the same words in the lectures (SQL and Python): every Japanese sentence of every slide (ADR 0020)
  { const lecJa = [], walk = (x, where) => { if (!x || typeof x !== 'object') return; if (Array.isArray(x)) { x.forEach(y => walk(y, where)); return; }
      if (typeof x.en === 'string' && typeof x.ja === 'string') { lecJa.push([where, x.ja]); return; } Object.values(x).forEach(y => { if (typeof y !== 'function') walk(y, where); }); };
    Object.entries((await import('../js/lectures.js')).LECTURES).forEach(([k, v]) => walk(v, k));
    for (const f of ['lectures-py', 'lectures-py2', 'lectures-py3']) Object.values(await import(`../js/${f}.js`)).forEach(o => { if (o && typeof o === 'object' && !Array.isArray(o)) Object.entries(o).forEach(([k, v]) => walk(v, k)); });
    rows.forEach(([use, bad, keep]) => { if (!bad) return; const ok = new Set((keep || '').split(',').map(x => x.trim()));
      bad.split(',').map(x => x.trim()).filter(Boolean).forEach(w => lecJa.forEach(([k, v]) => { if (!ok.has('lec.' + k) && v.includes(w)) err(`glossary: lecture ${k} has 「${w}」 — write 「${use}」 (docs/glossary.md)`); })); }); }
  // 2. one name per kind of problem, in every language
  const same = [...md.matchAll(/^\| `([\w.]+)`[^|]*\| ([^|]+)\|/gm)].map(m => [m[1], [...m[2].matchAll(/`([\w.]+)`/g)].map(x => x[1])]);
  if (same.length < 3) err('glossary: the table of the names of the kinds was not read');
  for (const l of LANGS) { const m = (await import(`../i18n/${l}.js`)).default; same.forEach(([a, bs]) => bs.forEach(b => { if (m[a] !== undefined && m[b] !== undefined && m[a] !== m[b]) err(`glossary: ${l} ${b} 「${m[b]}」 ≠ ${a} 「${m[a]}」`); })); }
  // 3. one clock: no hand-made m:ss outside timer.js
  const js = fsx.readdirSync(new URL('../js/', import.meta.url)).filter(f => f.endsWith('.js'));
  js.forEach(f => { if (f === 'timer.js') return; const src = fsx.readFileSync(new URL('../js/' + f, import.meta.url), 'utf8');
    if (/% 60\)\.padStart\(2, '0'\)/.test(src)) err(`factory: ${f} writes m:ss by hand — use fmtLeft / fmtSpent / fmtDur from timer.js`); });
  // 4. one icon set: every emoji the app writes has a line icon
  const ui = fsx.readFileSync(new URL('../js/ui.js', import.meta.url), 'utf8'), map = ui.slice(ui.indexOf('const EMOJI_ICON'), ui.indexOf('const EMOJI_RE'));
  const known = new Set([...map.matchAll(/'([^']+)':/g)].map(x => x[1].replace('\uFE0F', ''))), RE = /(?:\p{Extended_Pictographic}\uFE0F?(?:\u200D\p{Extended_Pictographic}\uFE0F?)*)/gu, miss = new Map();
  const scan = (txt, where) => txt.split('\n').forEach((line, i) => { if (/^\s*(\*|\/\*|\/\/)/.test(line)) return; for (const x of line.replace(/\/\/ .*$/, '').matchAll(RE)) { const e = x[0].replace(/\uFE0F/g, ''); if (/^[\u2190-\u21FF]$/.test(e)) continue; /* arrows are text */ if (!known.has(e) && !known.has(x[0])) miss.set(e, `${where}:${i + 1}`); } });
  js.filter(f => !/^lec|^lectures|analysis-content/.test(f)).forEach(f => scan(fsx.readFileSync(new URL('../js/' + f, import.meta.url), 'utf8'), 'js/' + f));
  scan(fsx.readFileSync(new URL('../i18n/ja.js', import.meta.url), 'utf8'), 'i18n/ja.js');
  miss.forEach((w, e) => err(`factory: the emoji ${e} has no line icon (EMOJI_ICON in js/ui.js) — ${w}`));
  // 5. every button's action has a handler (data-act="x" → x(el) / x: / 'x' somewhere else)
  const srcs = js.map(f => [f, fsx.readFileSync(new URL('../js/' + f, import.meta.url), 'utf8')]), allSrc = srcs.map(x => x[1]).join('\n').replace(/data-act="[A-Za-z0-9_]+"/g, '');
  const acts = new Map(); srcs.forEach(([f, t]) => { for (const m of t.matchAll(/data-act="([A-Za-z0-9_]+)"/g)) if (!acts.has(m[1])) acts.set(m[1], f); });
  acts.forEach((f, a) => { if (!new RegExp(`(^|[\\s,{.])${a}\\s*(\\(|:|=)|['"]${a}['"]|\\.${a}\\b`, 'm').test(allSrc)) err(`factory: the button data-act="${a}" (${f}) has no handler`); });
  console.log(`   ${words} words, ${same.length} kind names × ${LANGS.length} languages, clocks, ${known.size} icons, ${acts.size} button actions`);
}

console.log('25. ADR: the code of every adopted decision is still there (docs/adr)');
{
  const dir = new URL('../docs/adr/', import.meta.url), fsx = await import('node:fs');
  const files = fsx.readdirSync(dir).filter(f => /^\d{4}.*\.md$/.test(f) && !f.startsWith('0000'));
  let n = 0;
  const nums = new Set();
  for (const f of files) {
    const md = fsx.readFileSync(new URL(f, dir), 'utf8'), no = f.slice(0, 4);
    if (nums.has(no)) err(`ADR: number ${no} twice`); nums.add(no);
    const st = (md.match(/^- 状態: (.+)$/m) || [])[1] || '';
    if (!/^(提案|採用|置き換え|廃止)/.test(st)) err(`ADR ${f}: no 状態 line`);
    if (!/^## 決定/m.test(md)) err(`ADR ${f}: no 決定`);
    if (!st.startsWith('採用')) continue;
    const checks = [...md.matchAll(/^- 確認: `([^`]+)` に `([^`]+)`/gm)];
    if (!checks.length) err(`ADR ${f}: an adopted decision without a 確認 line`);
    for (const [, file, text] of checks) {
      let src = ''; try { src = fsx.readFileSync(new URL('../' + file, import.meta.url), 'utf8'); } catch (e) { err(`ADR ${f}: ${file} is gone (${text})`); continue; }
      if (!src.includes(text)) err(`ADR ${f}: ${file} no longer has "${text}" — the decision's code was removed. Change the ADR (廃止 with the teacher's OK) or put the code back.`);
      n++;
    }
  }
  const readme = fsx.readFileSync(new URL('README.md', dir), 'utf8');
  files.forEach(f => { if (!readme.includes(`(${f})`)) err(`ADR: ${f} is not in docs/adr/README.md`); });
  console.log(`   ${files.length} ADRs, ${n} checks`);
}

console.log('31. 画面を整理する: the five places, and the colors set in one place (ADR 0021)');
{
  const st = fs.readFileSync(new URL('../js/student.js', import.meta.url), 'utf8'), css = fs.readFileSync(new URL('../css/app.css', import.meta.url), 'utf8');
  const nav = st.slice(st.indexOf('function navItems()'), st.indexOf('\n}\n', st.indexOf('function navItems()')));
  const keys = [...nav.matchAll(/\['([a-z]+)', (?:'#\/|groupHref|qbLive)/g)].map(m => m[1]);
  if (keys.join() !== 'home,learn,tests,play,ref') err(`menu: the places are ${keys.join()} (want home, learn, tests, play, ref)`);
  // a page that left the menu still belongs to one of the places (so the menu shows where you are)
  const nv = st.slice(st.indexOf('function navOf(r)'), st.indexOf('\n}\n', st.indexOf('function navOf(r)')));
  [['live', 'home'], ['explain', 'home'], ['hero', 'play'], ['mastery', 'learn'], ['py', 'learn'], ['quick', 'tests']].forEach(([v, place]) => { if (!new RegExp(`r\\.view === '${v}'[^\\n]*return '${place}'`).test(nv)) err(`menu: the page ${v} does not belong to ${place}`); });
  if (!/groupOf\(r\.view\) === 'exam'\) return 'tests'/.test(nv)) err('menu: 試験対策 is not under テスト');
  if (/data-mode-set|getMode\(\) === 'adv' \? 'adv'/.test(st)) err('look: the ふつう／冒険 switch is back');
  // the colors: --bg and --accent are set only at the top (light), in the dark theme and in the night sky of the adventure look
  const topEnd = css.indexOf('}', css.indexOf(':root {'));
  const sets = [...css.matchAll(/--(?:bg|accent):/g)].map(m => { const open = css.lastIndexOf('{', m.index); return { at: m.index, sel: css.slice(css.lastIndexOf('}', open) + 1, open).replace(/\/\*[\s\S]*?\*\//g, '').trim() }; });
  const bad = sets.filter(x => !(x.at < topEnd || /prefers-color-scheme: dark|\[data-theme="dark"\]|\[data-mode="adv"\]/.test(x.sel) || /prefers-color-scheme: dark/.test(css.slice(css.lastIndexOf('@media', x.at), x.at))));
  if (bad.length) err(`look: the colors are set again later in css/app.css (${bad.map(x => x.sel.slice(0, 40)).join(' | ')}) — set them once at the top`);
  const kf = [...css.matchAll(/@keyframes ([\w-]+)/g)].map(m => m[1]), dupKf = kf.filter((k, i) => kf.indexOf(k) !== i);
  if (dupKf.length) err(`look: the animation ${[...new Set(dupKf)].join(', ')} is defined twice in css/app.css (the later one silently replaces the first)`);
  // 段階3-2: the pieces of an ordering problem carry their clause's color, and every clause has one
  const OG = await import('../js/ordgroup.js');
  [['SELECT name', 'select'], ['FROM products', 'from'], ['WHERE price', 'where'], ['AND', 'where'], ['GROUP BY category', 'group'], ['HAVING COUNT(*) >= 2', 'group'], ['ORDER BY price DESC', 'order'], ['LIMIT 3', 'order'], ['>= 600', ''], ["'kitchen'", '']].forEach(([t, c]) => { if (OG.clauseOf(t) !== c) err(`answer: the piece "${t}" is colored ${OG.clauseOf(t) || 'none'} (want ${c || 'none'})`); });
  OG.CLAUSES.forEach(c => { if (!css.includes(`.ord-chip.cl-${c} {`) && !css.includes(`.ord-chip.cl-${c} { --cl`)) err(`answer: the clause ${c} has no color in css/app.css`); });
  // 問題画面 v2 (ADR 0023): the lesson page is the focused page, and a clause shows its colour on the keyword only (ユーザーの選択「案B」)
  { const st = fs.readFileSync(new URL('../js/student.js', import.meta.url), 'utf8'), cssAll = fs.readFileSync(new URL('../css/app.css', import.meta.url), 'utf8');
    if (!/<main class="fx"/.test(st) || !st.includes("classList.toggle('focus', !!S.fxOn)")) err('problem page v2: the problem pages are not the focused page (fx)');
    ['fx-top', 'fx-left', 'fx-right', 'fx-steps plist'].forEach(c => { if (!st.includes(c)) err(`problem page v2: no ${c} on the lesson page`); });
    // every page that shows one problem to answer goes through the same shell (lessons, review, retries, the check test, the quick test, assignments)
    ['lessonHTML', 'sessionHTML', 'retryHTML', 'checkHTML', 'quickViewHTML', 'liveViewHTML'].forEach(fn => { const i = st.indexOf(`function ${fn}(`), j = st.indexOf('\nfunction ', i + 10), body = i < 0 ? '' : st.slice(i, j);
      if (!body.includes('fxPageHTML(')) err(`problem page v2: ${fn} does not use the v2 page (fxPageHTML)`); });
    const chipRules = [...cssAll.matchAll(/\.ord-chip(?:\[class\*=" cl-"\]|\.cl-\w+)([^{]*)\{([^}]*)\}/g)].filter(m => /background|border-color|box-shadow/.test(m[2]) && !/\.tok-kw/.test(m[1]));
    if (chipRules.length) err(`problem page v2: a clause colours a whole piece (want the keyword only): ${chipRules.map(m => m[0].slice(0, 60)).join(' | ')}`);
    if (!/\.ord-chip\[class\*=" cl-"\] \.tok-kw \{ color: var\(--cl\)/.test(cssAll)) err('problem page v2: the keyword of a piece does not take its clause colour'); }
  // the night sky: on the バトル／冒険 place only, set on every render
  { const st = fs.readFileSync(new URL('../js/student.js', import.meta.url), 'utf8');
    const calls = (st.match(/nightPage\(/g) || []).length, ok = st.includes("nightPage(navOf(S.route) === 'play')");
    if (calls !== 1 || !ok) err(`night sky: want exactly one nightPage(navOf(S.route) === 'play') in student.js (found ${calls} call(s))`); }
  // the teacher's class pages: three places, every page in exactly one of them
  const tcs = fs.readFileSync(new URL('../js/teacher.js', import.meta.url), 'utf8');
  const tabsAll = [...(tcs.match(/const CLASS_TABS = \[([\s\S]*?)\];/) || [, ''])[1].matchAll(/\['([a-z]+)', I\./g)].map(m => m[1]);
  const groups = [...(tcs.match(/const CLASS_GROUPS = \[([\s\S]*?)\]\];/) || [, ''])[1].matchAll(/\['([a-z]+)', I\.\w+, '[\w.]+', \[([^\]]*)\]/g)].map(m => [m[1], [...m[2].matchAll(/'([a-z]+)'/g)].map(x => x[1])]);
  const inG = groups.flatMap(g => g[1]);
  if (groups.map(g => g[0]).join() !== 'lesson,work,data') err(`teacher: the places are ${groups.map(g => g[0]).join()} (want 授業・課題とテスト・分析)`);
  tabsAll.forEach(k => { const n = inG.filter(x => x === k).length; if (n !== 1) err(`teacher: the page ${k} is in ${n} places (want 1)`); });
  inG.forEach(k => { if (!tabsAll.includes(k)) err(`teacher: the place has an unknown page ${k}`); });
  console.log(`   ${keys.length} places for students, ${groups.length} for the teacher (${tabsAll.length} pages), ${sets.length} color sets (light · dark · night sky)`);
}

console.log('30. 紙テストの問題を配信 (paper.js, ADR 0019)');
{
  const PP = await import('../js/paper.js'), { ALL_TABLES } = await import('../js/datasets.js'), { mergeProgress } = await import('../js/store.js');
  const langs = ['en', 'ja', 'easy', 'vi', 'zh', 'fr', 'id', 'ne', 'bn', 'si', 'my'], dict = {};
  for (const l of langs) dict[l] = (await import(`../i18n/${l}.js`)).default;
  const own = JSON.stringify(ALL_TABLES.products.columns), ownN = eng.values('SELECT COUNT(*) FROM products')[0][0];
  let pieces = 0, traps = 0;
  for (const set of PP.PP_SETS) {
    const P = PP.PAPERS[set];
    if (PP.ppMax(set) !== 100) err(`paper ${set}: ${PP.ppMax(set)} points, not 100`);
    if (!PP.ppLessonOk(set)) err(`paper ${set}: a question without a lesson`);
    ['pp.' + set + '.title', ...P.qs.map(q => `pp.${set}.${q.id}`)].forEach(k => langs.forEach(l => { if (!dict[l][k]) err(`paper ${set}: no ${l} text for ${k}`); }));
    eng.useTables(P.tables);
    Object.entries(P.tables).forEach(([n, t]) => { const c = eng.values(`SELECT COUNT(*) FROM ${n}`)[0][0]; if (c !== t.rows.length) err(`paper ${set}: the table ${n} has ${c} rows, not the paper's ${t.rows.length}`); });
    P.qs.forEach(q => { let r = null; try { r = eng.runUser(q.sql); } catch (e) { err(`paper ${set} ${q.id}: the answer does not run (${e.message})`); } if (r && !r.dml && !r.values.length) err(`paper ${set} ${q.id}: the answer gives no rows`);
      if (q.wrong) { let bad = false; try { eng.runUser(q.wrong); } catch (e) { bad = true; } if (!bad) err(`paper ${set} ${q.id}: the "wrong" SQL runs`); } });
    const ord = PP.ppProblems(eng, set, 'order'), wr = PP.ppProblems(eng, set, 'write');
    ord.forEach(p => { const t = p._order; if (!t || t.answer.length < 2) { err(`paper ${set} ${p.pp.q}: no ordering pieces`); return; }
      if (t.answer.length > PP.PP_PIECES) err(`paper ${set} ${p.pp.q}: ${t.answer.length} pieces`); pieces += t.answer.length; if (t.chunks.some(c => c.distractor)) traps++;
      const by = Object.fromEntries(t.chunks.map(c => [c.id, c.text])), sql = t.answer.map(id => by[id]).join(' ');
      if (!grade(eng.runUser(sql), eng.runUser(p.sql), p.ordered).ok) err(`paper ${set} ${p.pp.q}: the pieces in order are not the answer`); });
    if (wr.some(p => !p.typed)) err(`paper ${set}: a write problem is not typed`);
    const all = Object.fromEntries(ord.map(p => [p.id, true])); if (PP.ppResult(set, all).score !== 100) err(`paper ${set}: all right is not 100`);
    const d = PP.ppData(set, 'order', PP.ppResult(set, Object.fromEntries(ord.map(p => [p.id, false]))), Object.fromEntries(ord.map(p => [p.id, p.sql + ' -- ' + 'x'.repeat(300)])));
    if (JSON.stringify(d).length > 1900) err(`paper ${set}: the row is ${JSON.stringify(d).length} characters`);
  }
  eng.useTables(null);
  if (JSON.stringify(ALL_TABLES.products.columns) !== own || eng.values('SELECT COUNT(*) FROM products')[0][0] !== ownN) err('paper: the app\'s own products table did not come back');
  const m = mergeProgress({ pp: { a: { set: 'w23', t0: 1, done: { x: true } } } }, { pp: { a: { set: 'w23', t0: 1, done: { x: true, y: false }, end: 5 } } });
  if (!m.pp || !m.pp.a.end) err('paper: merging two devices lost the finished test');
  console.log(`   ${PP.PP_SETS.length} paper test(s), ${pieces} ordering pieces, ${traps} with a wrong piece; the app's table back after`);
}

console.log('29. テストを1つに: every test in one shape (tests.js, the page テスト, ADR 0018)');
{
  const TT = await import('../js/tests.js'), AS = await import('../js/assign.js'), { mergeProgress } = await import('../js/store.js');
  const langs = ['en', 'ja', 'easy', 'vi', 'zh', 'fr', 'id', 'ne', 'bn', 'si', 'my'], dict = {};
  for (const l of langs) dict[l] = (await import(`../i18n/${l}.js`)).default;
  const need = k => langs.forEach(l => { if (typeof dict[l][k] !== 'string' || !dict[l][k]) err(`tests: no ${l} text for ${k}`); });
  TT.TEST_KINDS.forEach(t => {
    [t.name, t.scope, t.about, 'tt.tries.' + t.tries, TT.timeText(t).key].forEach(need);
    if (!t.fmt.length || t.fmt.some(f => !TT.TEST_FMTS.includes(f))) err(`tests: ${t.k} has a format outside 選択・ならべかえ・穴うめ・全部入力・直す`);
    t.fmt.forEach(f => need(TT.fmtKey(f)));
    if (!['self', 'teacher', 'both'].includes(t.who)) err(`tests: ${t.k} has no "who"`);
  });
  [...AS.ASG_TEST, 'rankup'].forEach(ty => { if (!TT.ASG_KIND[ty] || !TT.TEST_BY[TT.ASG_KIND[ty]]) err(`tests: the sent test ${ty} is not one of the kinds (it would not be on the page テスト)`); });
  const rec = { rank: { 'filter-beginner': { best: 60, hist: [{ at: 5, r: 'B', s: 60 }] } }, lessons: { where: { done: 9, ex: 1 }, select: { done: 4 } }, ckHist: [{ at: 7, code: 'c', n: 5, ok: 4, l: 2 }], level: { lv: 3, at: 3 }, sk: { a1: { end: 8, res: { s: 70, lv: 3 } }, a2: { t0: 1 } }, pp: { p1: { set: 'w23', fmt: 'order', end: 6, res: { s: 45, r: '1' } } } };
  const h = TT.testHistory(rec), kinds = [...new Set(h.map(x => x.k))].sort().join();
  if (kinds !== 'check,level,paper,rank,skill,xt' || h.length !== 6) err(`tests: the results list has ${h.map(x => x.k).join()} (want rank, xt, check, level, skill, paper once each)`);
  if (h.some((x, i) => i && x.at > h[i - 1].at)) err('tests: the results are not newest first');
  h.forEach(x => need(x.res.key));
  const ck = (a, b) => (mergeProgress(a, b).ckHist || []).length;
  if (ck({ ckHist: [{ at: 1, code: 'a' }] }, { ckHist: [{ at: 2, code: 'b' }] }) !== 2 || ck({ ckHist: [{ at: 2, code: 'b' }] }, { ckHist: [{ at: 1, code: 'a' }] }) !== 2) err('tests: merging two devices lost a 確認テスト result');
  const st = fs.readFileSync(new URL('../js/student.js', import.meta.url), 'utf8');
  if (/Store\.set\(CHECK_HISTORY/.test(st)) err('tests: 確認テスト results are kept in this browser only (not in the record)');
  // the menu: one place for the tests, and no other menu item shows the name of a test (#111 had renamed 先生の説明 to 理解テスト)
  const items = [...st.matchAll(/\['([a-z]+)', [^\]]*?'((?:nav|hm|rk|ex|xt|ck|lv|sk|qk)\.[A-Za-z]+)'(?:, [^\]]*)?\]/g)].map(m => ({ k: m[1], key: m[2] }));
  const nav = items.filter(x => ['home', 'hero', 'learn', 'tests', 'play', 'py', 'live', 'explain', 'review', 'ref', 'exam'].includes(x.k));
  if (!nav.some(x => x.k === 'tests' && x.key === 'nav.tests')) err('tests: the menu has no テスト');
  if (nav.some(x => x.k === 'rank')) err('tests: ランクテスト is a menu item of its own again (it is inside テスト)');
  const names = new Set(TT.TEST_KINDS.map(t => dict.ja[t.name]));
  langs.forEach(l => { const seen = new Map(); nav.forEach(x => { const v = dict[l][x.key]; if (seen.has(v) && seen.get(v) !== x.k) err(`menu (${l}): ${x.k} and ${seen.get(x.k)} show the same name "${v}"`); seen.set(v, x.k); }); });
  nav.forEach(x => { if (x.k !== 'tests' && names.has(dict.ja[x.key])) err(`menu: ${x.k} shows the name of a test "${dict.ja[x.key]}"`); });
  // every test's result screen starts with the same card (resultHeadHTML), and the teacher has the テスト tab (作る → 配る → 結果)
  const src = f => fs.readFileSync(new URL('../js/' + f, import.meta.url), 'utf8');
  [['rank-ui.js', 'rank'], ['exempt-ui.js', 'xt'], ['skill-ui.js', 'skill'], ['paper-ui.js', 'paper'], ['student.js', 'check'], ['student.js', 'level']].forEach(([f, k]) => { if (!new RegExp(`resultHeadHTML\\(\\{ k: '${k}'`).test(src(f))) err(`tests: the ${k} result does not start with the shared card (resultHeadHTML in ${f})`); });
  const tcs = src('teacher.js');
  if (!/\['tests', I\.medal, 'tc\.tabTests'\]/.test(tcs)) err('tests: the teacher has no テスト tab');
  Object.entries(TT.TC_SEND).forEach(([k, ts]) => { if (!TT.TEST_BY[k]) err(`tests: the teacher can send an unknown kind ${k}`); ts.forEach(ty => { if (TT.ASG_KIND[ty] !== k) err(`tests: the item type ${ty} is not of the kind ${k}`); }); });
  console.log(`   ${TT.TEST_KINDS.length} kinds × 4 lines (範囲・形式・時間・回数) in ${langs.length} languages, ${h.length} results in one list, ${nav.length} menu items`);
}

console.log('28. 記録を1つに: two devices lose nothing (store.js mergeProgress, sync.js)');
{
  const { mergeProgress, progressForServer } = await import('../js/store.js'), { stable } = await import('../js/sync.js');
  const a = { solved: { p1: 1 }, lessons: { select: { done: 5, due: 10 } }, rank: { r: { best: 50, hist: [{ at: 1, s: 50 }] } }, qb: { b1: { log: [1, 2] } }, qbAch: { joined: ['b1'] }, dex: { m1: 3 }, asg: { i1: { s: 1 } }, sk: { t1: { seed: 'A', t0: 1, done: { q: true } } }, hero: { at: 5, box: [{ a: 'x', at: 5 }] } };
  const b = { solved: { p2: 2 }, lessons: { select: { due: 20 }, where: { done: 7 } }, rank: { r: { best: 70, hist: [{ at: 2, s: 70 }] } }, qb: { b2: { log: [1] } }, qbAch: { joined: ['b2'] }, dex: { m1: 1, m2: 4 }, asg: { i1: { s: 2, d: 9, r: 'ok' } }, sk: { t1: { seed: 'A', t0: 1, end: 8 } }, hero: { at: 6, box: [{ a: 'y', at: 6 }] }, drafts: { d: 1 } };
  const m = mergeProgress(a, b), n = mergeProgress(b, a);
  const need = [['solved', x => x.p1 && x.p2], ['lessons', x => x.select.done && x.where.done], ['rank', x => x.r.best === 70 && x.r.hist.length === 2], ['qb', x => x.b1 && x.b2], ['qbAch', x => x.joined.length === 2],
    ['dex', x => x.m1 === 1 && x.m2], ['asg', x => x.i1.d === 9 && x.i1.s === 1], ['sk', x => x.t1.end === 8], ['hero', x => x.box.length === 2]];
  need.forEach(([k, f]) => { if (!f(m[k]) || !f(n[k])) err(`records: merging two devices lost ${k}`); });
  if ('drafts' in progressForServer(m)) err('records: the editor drafts would go to the server');
  const fresh = mergeProgress({ solved: { old: 1 } }, { epoch: 9, solved: {} }); if (fresh.solved.old) err('records: 「最初からやり直す」 brought old work back');
  if (stable({ b: 1, a: [2, { d: 1, c: 2 }] }) !== stable({ a: [2, { c: 2, d: 1 }], b: 1 })) err('records: stable() depends on the order of keys');
  const sch = fs.readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8');
  ['create table if not exists public.member_progress', 'function public.save_my_progress', 'function public.my_progress', "'other_student'"].forEach(t => { if (!sch.includes(t)) err(`records: schema.sql has no ${t}`); });
  console.log(`   ${need.length} parts of the record merged both ways`);
}

console.log('27. 「1分のばす」 takes no points back (the last minute that was keeps its ×2)');
{
  const QB = await import('../js/battle.js'), t0 = 1000000;
  const b = { id: 'xb1', mode: 'raid', sec: 300, start: t0, end: t0 + 300000, lastFrom: t0 + 240000, state: 'run', tier: 1, lessons: ['where'], bonus: { last: true, streak: false, speed: false } };
  const rows = []; let k = 0;
  for (let t = t0 + 5000; t < t0 + 295000; t += 9000) rows.push({ user_id: 'u' + (1 + (k % 3)), problem_id: `qb:xb1:${k++}`, ok: true, reason: 'write:where:8000', created_at: new Date(t).toISOString() });
  const sum = bb => QB.qbAnswers(bb, rows).reduce((a, x) => a + (x.ok ? x.pts : 0), 0);
  const more = Object.assign({}, b, { end: b.end + 60000, lastFrom: b.end, lastWas: [b.lastFrom] });
  if (sum(more) !== sum(b)) err(`battle: 「1分のばす」 changed the points ${sum(b)} → ${sum(more)} (a boss would heal)`);
  const tc = fs.readFileSync(new URL('../js/battle-tc.js', import.meta.url), 'utf8');
  if (!/what === 'more'[\s\S]{0,400}lastWas/.test(tc)) err('battle: 「1分のばす」 does not keep the last minute that was (lastWas)');
  console.log(`   ${sum(b)} points before and after one more minute`);
}

console.log('24. battle points by difficulty (難しさ別の点数)');
{
  const QB = await import('../js/battle.js'), { LESSONS } = await import('../js/lessons.js');
  const all = QB.qbLessons(LESSONS.map(l => l.key));
  const miss = all.filter(k => !QB.QB_TIER[k]); if (miss.length) err(`battle tiers: no difficulty for ${miss.join(', ')}`);
  Object.keys(QB.QB_TIER_ADJ).forEach(k => { const [t, l] = k.split(':'); if (!QB.QB_TYPES.includes(t) || !QB.QB_TIER[l]) err(`battle tiers: a wrong adjustment ${k}`); });
  QB.QB_TYPES.forEach(t => { const r = QB.QB_TIER_PTS[t]; if (!r || r.length !== 5 || r.some((v, i) => i && v <= r[i - 1])) err(`battle tiers: the ${t} row does not go up`); });
  if (QB.QB_TIER_PTS.write[0] !== 80) err('battle tiers: the lowest write is not 80');
  const minW = Math.min(...all.map(k => QB.qbTierPts({ tier: 1 }, 'write', k))); if (minW !== 80) err(`battle tiers: the lowest write in the course is ${minW}`);
  const b = { id: 'tierb1', tier: 1, lessons: all.slice() }, cards = QB.qbCards(b);
  if (cards.some((c, i) => i && c.pts < cards[i - 1].pts)) err('battle tiers: the cards are not in order of points');
  if (cards.reduce((a, c) => a + c.keys.length, 0) !== all.length * 4) err('battle tiers: the cards do not cover every lesson and kind');
  let again = 0, tries = 0;
  cards.forEach((c, i) => { for (let n = 0; n < 2; n++) { const p = QB.qbProblem2(eng, c.keys, c.type, `tierb1|aki${i}`, n); if (!p) continue; tries++;
    const q = QB.qbProblemAgain(eng, b, p.lesson, c.type, `tierb1|aki${i}`, n); if (q && q.sql === p.sql && (c.type !== 'choice' || JSON.stringify(q.choice) === JSON.stringify(p.choice))) again++;
    else err(`battle tiers: ${c.type} ${p.lesson} cannot be made again from its lesson`); } });
  const pp = QB.qbPoints(b, { type: 'write', lesson: 'select', ms: 999999, streak: 0, at: 0 }), ph = QB.qbPoints(Object.assign({ bonus: { ch: true } }, b), { type: 'write', lesson: 'antijoin', ms: 999999, streak: 0, at: 0 });
  if (pp.pts !== 80 || ph.pts !== 150) err(`battle tiers: points of a write problem ${pp.pts} / ${ph.pts}`);
  if (QB.qbPoints({ id: 'old' }, { type: 'write', lesson: 'antijoin', ms: 999999, streak: 0, at: 0 }).pts !== QB.QB_PTS.write) err('battle tiers: an older battle changed its points');
  if (QB.qbTierPts({ tier: 1, pts: { choice: 35, order: 55, fill: 20, write: 100 } }, 'write', 'select') !== 100) err('battle tiers: the teacher\'s own points do not scale the row');
  console.log(`   ${all.length} lessons, ${cards.length} cards, ${again}/${tries} problems made again from their lesson`);
}

console.log('23. SQL skill test (SQL実力テスト, skill.js)');
{
  const SK = await import('../js/skill.js');
  if (SK.SK_MAX !== 100) err(`skill test: ${SK.SK_MAX} points, not 100`);
  const want = { 30: 13, 45: 19, 60: 25 };
  for (const m of SK.SK_LIMITS) {
    const plan = SK.skPlan(m), N = plan.length;
    if (N !== want[m]) err(`skill test ${m} min: ${N} problems, not ${want[m]}`);
    if (plan.some(x => SK.skArea(x) === 'join')) err('skill test: a JOIN problem in the plan');
    if (SK.SK_STAGES.some((s, st) => !plan.some(x => x.stage === st))) err(`skill test ${m} min: a stage without problems`);
    let made = 0;
    for (let i = 0; i < 12; i++) {
      const ps = SK.skProblems(eng, 'CK' + i, m); made += ps.length;
      if (ps.length !== N) err(`skill test ${m} min seed ${i}: ${ps.length} of ${N} problems`);
      ps.forEach(p => {
        if (p.skWrong) { let r = null; try { r = eng.runUser(p.skWrong); } catch (e) { r = null; } if (r && !r.error && grade(r, eng.exec(p.sql), p.ordered).ok) err(`skill test: the "fix it" SQL is already right ← ${p.skWrong}`); }
        if (/\bJOIN\b/i.test(p.sql)) err(`skill test: JOIN in ${p.sql}`);
      });
      if (new Set(ps.map(p => p.sql)).size !== ps.length) err(`skill test ${m} min seed ${i}: the same SQL twice`);
      // the row: the problems made again from the seed are the same; the wrong answers fit
      const done = Object.fromEntries(ps.map(p => [p.id, false])), ans = Object.fromEntries(ps.map(p => [p.id, p.sql + ' -- ' + 'x'.repeat(200)]));
      const d = SK.skData(SK.skResult(ps, done, m), 'CK' + i, ps, ans), js = JSON.stringify(d);
      if (js.length > 2000) err(`skill test: the row is ${js.length} characters`);
      if (i === 0 && (!d.w || !Object.keys(d.w).length)) err('skill test: no wrong answers in the row');
      if (SK.skProblems(eng, d.k, d.m).map(p => p.sql).join('|') !== ps.map(p => p.sql).join('|')) err('skill test: the seed does not make the same problems');
    }
    const all = SK.skFromR('1'.repeat(N), m), none = SK.skFromR('', m);
    if (all.score !== 100 || all.lv !== 5) err(`skill test ${m} min: all right is ${all.score} / Lv${all.lv}`);
    if (none.score !== 0 || none.lv !== 0) err(`skill test ${m} min: nothing is not 0 / Lv0`);
    const a = SK.skAreas('1'.repeat(N), m); if (Object.values(a).reduce((x, y) => x + y.n, 0) !== N) err('skill test: the areas do not cover every problem');
    console.log(`   ${m} min: ${N} problems (${SK.SK_STAGES.map((s, st) => plan.filter(x => x.stage === st).length).join('·')}), ${made} made in 12 tests`);
  }
  const r2 = SK.skFromR('1111' + '0'.repeat(15), 45); if (r2.lv !== 1 || r2.score !== 16) err(`skill test: 4 of stage 1 → ${r2.score} / Lv${r2.lv}`);
  if ([5, 4, 3, 2, 6].map(SK.skPassN).join() !== '4,3,2,1,4') err('skill test: the pass lines changed');
  if (SK.skFromR('1'.repeat(19)).m !== 45) err('skill test: an older row (no minutes) is not read as 45');
}

/* ---------- 42. 先生ページを速く (ADR 0034, 0036): no policy runs a function once per row; helpers are not open to anon ---------- */
console.log('42. policies look the class up once, not per row (ADR 0034, 0036)');
{
  const sch = fs.readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8');
  const pol = sch.match(/create policy \w+ on public\.\w+[\s\S]*?;/g) || [];
  if (pol.length < 12) err(`policy test: only ${pol.length} policies found in schema.sql`);
  pol.forEach(t => { if (/is_teacher_of\(|is_member_of\(|[^(]auth\.uid\(\)|[^(]public\.is_teacher\(\)/.test(t.replace(/\(select (auth\.uid|public\.is_teacher)\(\)\)/g, ''))) err(`policy test: a per-row function call in  ${t.split('\n')[0]}`); });
  if (!/create index if not exists attempts_class_id on public\.attempts \(class_id, id\)/.test(sch)) err('policy test: no (class_id, id) index on attempts');
  ['is_member_of(uuid)', 'is_teacher_of(uuid)', 'rank_board(uuid, text)', 'my_teacher_classes()', 'my_member_classes()', 'mark_late()', 'nickname_free()'].forEach(f => {
    if (!new RegExp(`revoke all on function public\\.${f.replace(/[()]/g, '\\$&')} from public, anon`).test(sch)) err(`policy test: ${f} is not closed to anon`);
  });
}

/* ---------- 43. 紙テストの風通し (ADR 0036): every lesson gives its questions; short queries can be ordered; big results can be predicted ---------- */
console.log('43. paper tests: no question dropped, types made where they can be (ADR 0036)');
{
  const { LESSONS } = await import('../js/lessons.js');
  const use = LESSONS.filter(l => l.kind !== 'quiz' && !l.noTest);
  let miss = [];
  for (const l of use) { const x = eng.makeTest({ lessons: [l.key], per: 2, types: ['write'], code: 'CK43' }); if (x.questions.length !== 2 || x.short) miss.push(l.key); }
  if (miss.length) err(`paper test: questions dropped in ${miss.join(', ')}`);
  // 問題を増やす (ADR 0037): the lesson that was short (three tables) gives 5 at every difficulty
  for (const band of [0, 1, 2, 3]) for (const v of ['A', 'B']) { const x = eng.makeTest({ lessons: ['join3'], per: 5, types: ['write'], band, code: 'CK43', version: v }); if (x.short) err(`paper test: join3 is short by ${x.short} at difficulty ${band} (${v})`); }
  const o = eng.makeTest({ lessons: ['select', 'alias'], per: 2, types: ['order'], code: 'CK43' });
  if (o.questions.some(q => q.qtype !== 'order')) err('paper test: a short SELECT is not made into an ordering question (word pieces)');
  if (o.questions.some(q => q.order.chunks.length > 11)) err('paper test: more than 11 pieces (letters A–K)');
  const p = eng.makeTest({ lessons: ['select', 'orderby', 'case'], per: 2, types: ['predict'], code: 'CK43' });
  if (p.questions.filter(q => q.qtype === 'predict').length < 5) err('paper test: a 12-row result is not used for "write the result"');
}

console.log('22. index.html loads every module at once (modulepreload)');
{
  const { preloadBlock } = await import('./preload.mjs');
  const html = fs.readFileSync(path.join(here, '../index.html'), 'utf8');
  if (!html.includes(preloadBlock())) err('index.html: the modulepreload list is stale — run  node tools-next/preload.mjs');
  else console.log('   up to date');
}

console.log(`\n${errors ? '✗' : '✓'} ${errors} error(s), ${warnings} warning(s)`);
process.exit(errors ? 1 : 0);
