import initSqlJs from 'sql.js';
import { SqlEngine } from '../js/engine.js';
import * as RK from '../js/rank.js';
import { th } from '../js/i18n.js';
const eng = new SqlEngine(await initSqlJs());
const ch = process.argv[2] || 'basics', tier = process.argv[3] || 'advanced', n = +(process.argv[4] || 12);
const ps = RK.rankProblems(eng, ch, tier, 'ABCD', n, 0, new Set());
for (const p of ps) {
  const t = eng.orderTask(p); const ord = p._order || t;
  const text = typeof p.text === 'object' ? (p.text.ja || JSON.stringify(p.text).slice(0, 200)) : p.text;
  console.log(`--- [${p.lesson}] ${String(text).replace(/\s+/g, ' ').slice(0, 260)}`);
  console.log('   SQL:', p.sql.replace(/\s+/g, ' '));
  console.log('   pieces:', ord.chunks.map(c => (c.distractor ? '✗' : '') + c.text).join(' | '));
}
