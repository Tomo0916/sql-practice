/* =========================================================
 * mission.js — 段階4-2 毎日のミッション (ADR 0024). No DOM (tools-next/check.mjs tests it).
 *
 * Every day three missions, chosen the first time the day's missions are looked at, and kept for the day
 * (progress.ms = { d, ks: [[kind, need], …] }):
 *   solve  — 新しい問題に 3 問正解 (a problem solved for the first time)
 *   clean  — 一度もまちがえずに 2 問正解
 *   third  — 復習で 5 問正解 (when there are at least 3 reviews due; then as many as are due, up to 5)
 *            or else 書いてみよう（全部入力）の問題に 1 問正解
 * Learning counts; opening the app does not. Today's counts are progress.days[<day>] = { s, c, r, w }
 * (the last 14 days; between devices each count takes the larger).
 * A mission done: 20 XP; all three: 50 XP more and a day of the mission streak (the days in a row with all three).
 * The XP is written once in the XP ledger (xp.js) as "ms:<day>:<kind>" and "ms:<day>:all".
 * ========================================================= */
import { today } from './store.js';

const DAY = 86400000;
export const MS_KINDS = { solve: 's', clean: 'c', review: 'r', write: 'w' };   // a mission's kind → its count in progress.days
export const MS_NEED = { solve: 3, clean: 2, review: 5, write: 1 };
export const MS_XP = 20, MS_ALL_XP = 50, MS_KEEP = 14;

const n0 = v => (Number.isFinite(+v) && +v > 0 ? Math.floor(+v) : 0);
/** add to one of today's counts (s, c, r, w) */
export function msCount(p, field, n = 1, d = today()) {
  if (!p || !/^[scrw]$/.test(field)) return;
  p.days = p.days && typeof p.days === 'object' ? p.days : {};
  const day = p.days[d] = p.days[d] && typeof p.days[d] === 'object' ? p.days[d] : {};
  day[field] = n0(day[field]) + n;
  Object.keys(p.days).forEach(k => { if (+k < d - MS_KEEP * DAY) delete p.days[k]; });   // keep two weeks
}
/** today's missions: chosen once a day (reviews due decide the third one) and kept */
export function msChoose(p, due = 0, d = today()) {
  if (p.ms && p.ms.d === d && Array.isArray(p.ms.ks) && p.ms.ks.length === 3) return p.ms;
  const third = n0(due) >= 3 ? ['review', Math.min(MS_NEED.review, n0(due))] : ['write', MS_NEED.write];
  p.ms = { d, ks: [['solve', MS_NEED.solve], ['clean', MS_NEED.clean], third] };
  return p.ms;
}
/** the state of today's missions (null before they are chosen): { d, list: [{ k, need, have, done }], all, streak } */
export function msState(p, d = today()) {
  if (!p || !p.ms || p.ms.d !== d) return null;
  const day = (p.days || {})[d] || {};
  const list = p.ms.ks.filter(x => Array.isArray(x) && MS_KINDS[x[0]]).map(([k, need]) => { const have = Math.min(n0(need), n0(day[MS_KINDS[k]])); return { k, need: n0(need), have, done: have >= n0(need) }; });
  return { d, list, all: list.length === 3 && list.every(x => x.done), streak: msStreak(p, d) };
}
/** the mission XP to write in the ledger now: [[key, xp], …] */
export function msLedgerEntries(p, d = today()) {
  const st = msState(p, d); if (!st) return [];
  const out = st.list.filter(x => x.done).map(x => [`ms:${d}:${x.k}`, MS_XP]);
  if (st.all) out.push([`ms:${d}:all`, MS_ALL_XP]);
  return out;
}
/** days in a row (up to today, or up to yesterday while today is not done yet) with all three missions done */
export function msStreak(p, d = today()) {
  const led = (p && p.xpx) || {};
  let n = 0, t = led[`ms:${d}:all`] ? d : d - DAY;
  while (led[`ms:${t}:all`]) { n++; t -= DAY; }
  return n;
}
export { mergeDays } from './store.js';   // between two devices: each day's counts, the larger
