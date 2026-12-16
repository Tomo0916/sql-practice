/* =========================================================
 * xp.js — 段階4「1つの成長」(ADR 0022): XP from everything the student does, and the Lv it gives.
 * No DOM (tools-next/check.mjs tests it).
 *
 * Two kinds of XP, so that it only ever grows and the same on every device:
 *  - worked out from the record itself, which only grows: problems solved (progress.solved; +5 when solved
 *    with no wrong answer before), review answers right (progress.pat n − ng), lessons passed by the
 *    理解テスト (lessons[k].ex), the rank tests passed (the weapon forms: 初級 50 · 中級 100 · 上級 150),
 *    HackerRank and paiza problems solved;
 *  - a ledger for things whose lists are cut short (battles, 確認テスト, 実力テスト, 紙テスト, 毎日のミッション):
 *    progress.xpx = { "<kind>:<id>": xp }. A key is written once; between devices the larger value wins.
 *    xpLedger() fills it from the records that are there (also the old ones: nobody starts from 0).
 * ========================================================= */
import { weapons, LV_TOP } from './hero.js';
import { msLedgerEntries } from './mission.js';
import { RK_CHAPTERS } from './rank.js';

export const XP = { solve: 10, clean: 5, review: 8, exempt: 50, tier: [50, 100, 150], quest: 20, battle: 30, check: 60, skill: 150, paper: 150 };
export { LV_TOP as LV_MAX };   // 50 (hero.js keeps the number: the two files import each other)
const LV_MAX_ = () => LV_TOP;
/** XP from Lv n to n + 1: 80, 100, 120 … (Lv 10 at 1,440 XP, Lv 20 at 4,940, Lv 50 at 27,440) */
export const xpStep = n => 60 + 20 * n;
export const xpAt = lv => { let t = 0; for (let n = 1; n < lv; n++) t += xpStep(n); return t; };   // the XP that Lv lv starts at
/** the Lv of an amount of XP: { lv, xp, into (XP since this Lv began), need (XP of this Lv's step; 0 at the top) } */
export function lvOf(xp) {
  let lv = 1, start = 0; xp = Math.max(0, Math.floor(+xp || 0));
  while (lv < LV_MAX_() && xp >= start + xpStep(lv)) { start += xpStep(lv); lv++; }
  return { lv, xp, into: xp - start, need: lv < LV_MAX_() ? xpStep(lv) : 0 };
}

const n0 = v => (Number.isFinite(+v) && +v > 0 ? Math.floor(+v) : 0);
/** XP by where it came from: { solve, review, exempt, rank, quest, battle, test } */
export function xpParts(p) {
  p = p || {};
  const solved = Object.keys(p.solved || {}), wrong = p.wrong || {};
  const solve = solved.length * XP.solve + solved.filter(id => !wrong[id]).length * XP.clean;
  const review = Object.values(p.pat || {}).reduce((t, x) => t + Math.max(0, n0(x && x.n) - n0(x && x.ng)), 0) * XP.review;
  const exempt = Object.values(p.lessons || {}).filter(x => x && x.ex).length * XP.exempt;
  const w = weapons(p.rank || {}), rank = RK_CHAPTERS.reduce((t, ch) => t + w[ch].mats.reduce((s, m, i) => s + (m > 0 ? XP.tier[i] : 0), 0), 0);
  const quest = (((p.hr || {}).ok || []).length + ((p.pz || {}).ok || []).length) * XP.quest;
  const led = p.xpx && typeof p.xpx === 'object' ? p.xpx : {};
  let battle = 0, test = 0, mission = 0, know = 0;
  Object.entries(led).forEach(([k, v]) => { if (k.startsWith('qb:')) battle += n0(v); else if (k.startsWith('ms:')) mission += n0(v); else if (k.startsWith('kn:')) know += n0(v); else test += n0(v); });
  return { solve, review, exempt, rank, quest, battle, test, mission, know };
}
export const xpTotal = p => Object.values(xpParts(p)).reduce((a, b) => a + b, 0);
export const lvOfProgress = p => lvOf(xpTotal(p));

/** one ledger entry: kept if larger (a battle seen again with its points). true if it changed */
export function xpAdd(p, key, xp) {
  if (!p || !/^(qb|ck|sk|pp|ms|kn):[\w.:-]{1,60}$/.test(key)) return false;
  const v = Math.min(5000, n0(xp)); p.xpx = p.xpx && typeof p.xpx === 'object' ? p.xpx : {};
  if (n0(p.xpx[key]) >= v) return false;
  p.xpx[key] = v; return true;
}
/** a battle's XP: taking part 30, and a tenth of my points (from the stored result) */
export function xpOfBattle(b, nick) {
  const res = b && b.result; let pts = 0;
  if (res && nick) { const me = (res.people || []).find(x => x && x.nick === nick) || (res.teams || []).flatMap(t => t.members || []).find(x => x && x.nick === nick); pts = n0(me && me.pts); }
  return XP.battle + Math.floor(Math.min(pts, 20000) / 10);
}
/** fill the ledger from the records there are now (also those from before XP). true if anything was added */
export function xpLedger(p) {
  if (!p) return false;
  let ch = false; const add = (k, v) => { if (xpAdd(p, k, v)) ch = true; };
  const ach = p.qbAch || {};
  [...(ach.joined || []), ...(ach.done || [])].forEach(id => { if (typeof id === 'string' && !(p.xpx || {})['qb:' + id]) add('qb:' + id, XP.battle); });
  (Array.isArray(p.ckHist) ? p.ckHist : []).forEach(x => { if (x && x.at && x.n > 0) add('ck:' + x.at, Math.round(XP.check * Math.min(x.n, n0(x.ok)) / x.n)); });
  Object.entries(p.sk || {}).forEach(([id, st]) => { if (id !== 'try' && st && st.res && st.end) add('sk:' + id, Math.round(XP.skill * Math.min(100, n0(st.res.s)) / 100)); });
  Object.entries(p.pp || {}).forEach(([id, st]) => { if (st && st.res && st.end) add('pp:' + id, Math.round(XP.paper * Math.min(100, n0(st.res.s)) / 100)); });
  msLedgerEntries(p).forEach(([k, v]) => add(k, v));   // 毎日のミッション (ADR 0024)
  return ch;
}
export { mergeXpx } from './store.js';   // between two devices: every key, the larger value
