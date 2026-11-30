import initSqlJs from 'sql.js';
import { SqlEngine } from '../js/engine.js';
import * as RK from '../js/rank.js';
const eng = new SqlEngine(await initSqlJs());
const ps = RK.rankProblems(eng, 'basics', 'advanced', 'ABCD', 2, 0, new Set());
const p = ps[0]; console.log(Object.keys(p).join(' ')); for (const k of Object.keys(p)) { const v = p[k]; if (typeof v !== 'function') console.log(k, '=', String(JSON.stringify(v)).slice(0, 300)); }
