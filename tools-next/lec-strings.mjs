// The lectures' sentences to translate (lec-tr.js): every T3(en, ja, easy) of the SQL and Python lectures, once each, in lecture order.
//   node tools-next/lec-strings.mjs [sql|py|all] > list.json   →  [{ k, en, ja, lec }]
// With a language: node tools-next/lec-strings.mjs all <lang>  →  only those js/lec-tr/<lang>.js does not have yet.
import { lecKey } from '../js/lec-tr.js';
const which = process.argv[2] || 'all', lang = process.argv[3] || '';
const M = await import('../js/lectures.js');
const PY = [await import('../js/lectures-py.js'), await import('../js/lectures-py2.js'), await import('../js/lectures-py3.js')];
const out = [], seen = new Set();
const walk = (x, lec) => {
  if (!x || typeof x !== 'object') return;
  if (Array.isArray(x)) { x.forEach(y => walk(y, lec)); return; }
  if (typeof x.en === 'string' && (typeof x.ja === 'string' || typeof x.easy === 'string')) { const k = lecKey(x.en); if (!seen.has(k)) { seen.add(k); out.push({ k, en: x.en, ja: x.ja || '', lec }); } return; }
  Object.values(x).forEach(y => { if (typeof y !== 'function') walk(y, lec); });
};
if (which !== 'py') Object.entries(M.LECTURES).forEach(([k, v]) => walk(v, k));
if (which !== 'sql') PY.forEach(m => Object.values(m).forEach(o => { if (o && typeof o === 'object' && !Array.isArray(o)) Object.entries(o).forEach(([k, v]) => walk(v, k)); }));
// in the course's order: the SQL lessons, then the Python ones (a lecture is never split)
const { LESSONS } = await import('../js/lessons.js'), { PD_LESSONS } = await import('../js/pandas.js');
const rank = new Map([...LESSONS.map(l => l.key), ...PD_LESSONS.map(l => l.key)].map((k, i) => [k, i]));
out.sort((a, b) => (rank.has(a.lec) ? rank.get(a.lec) : 999) - (rank.has(b.lec) ? rank.get(b.lec) : 999));   // (stable: the lecture's own order inside)
let have = {};
if (lang) { try { have = (await import(`../js/lec-tr/${lang}.js`)).default || {}; } catch (e) { have = {}; } }
process.stdout.write(JSON.stringify(out.filter(x => !have[x.k]), null, 0));
