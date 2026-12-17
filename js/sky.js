/* =========================================================
 * sky.js — 段階4-4 星座盤 (ADR 0027). No DOM (tools-next/check.mjs tests it). The page is in hero-ui.js (#/hero/sky).
 *
 * ★ come from learning (worked out from the record, like the XP, so they never go down and are the same on every device):
 *   1 for each Lv above 1, 1 for each lesson cleared, 1 for each day with all three daily missions done.
 * A star of the board is opened with ★, only next to a star already open (a net, not one road: the student chooses the way).
 * Some stars are locked until a condition (Lv, lessons cleared, bosses beaten). The opened stars: progress.sky = { id: time }
 * (between devices: every star, the earliest time). The rewards are looks (hero.js): backgrounds, auras, titles.
 * 4 stars outside give battle skills (ADR 0028): the ways to fight 速攻 and 挑戦 (st.*), the team skills 作戦会議 and 追い上げ (tk.*);
 * 基本・慎重・応援 are everyone's from the start (battle.js QB_STYLES / QB_TEAMSK).
 * ========================================================= */
import { lvOfProgress } from './xp.js';
import { STAR_BACKS, AURAS, STAR_TITLES } from './hero.js';

const DAY = 86400000;
/** the board: the centre, a ring of 4, a ring of 8, and 3 locked stars outside; each star gives one look */
const RING1 = ['au.glow', 'bg.dawn', 'au.bubble', 'bg.sakura'];
const RING2 = ['au.fire', 'bg.galaxy', 't.traveler', 'au.ice', 'bg.rainbow', 'au.thunder', 'bg.space', 'au.leaf'];
const RING3 = [['au.stardust', { lv: 20 }], ['bg.constel', { lessons: 15 }], ['t.skylord', { bosses: 3 }]];
/** the battle skills (ADR 0028), between the locked stars: [star, angle in degrees from the right, clockwise] */
const SKILLS = [['st.fast', -90], ['st.bold', 135], ['tk.plan', 0], ['tk.rally', 180]];
const pos = (r, i, n, off = 0) => { const a = -Math.PI / 2 + (2 * Math.PI * i) / n + off; return [Math.round(50 + r * Math.cos(a)), Math.round(50 + r * Math.sin(a))]; };
export const SKY_NODES = [
  { id: 't.stargazer', ring: 0, cost: 0, xy: [50, 50] },
  ...RING1.map((id, i) => ({ id, ring: 1, cost: 1, xy: pos(17, i, 4) })),
  ...RING2.map((id, i) => ({ id, ring: 2, cost: 2, xy: pos(32, i, 8, Math.PI / 8) })),
  ...RING3.map(([id, need], i) => ({ id, ring: 3, cost: 3, need, xy: pos(45, i, 3, Math.PI / 3) })),
  ...SKILLS.map(([id, deg]) => ({ id, ring: 3, cost: 2, skill: true, xy: [Math.round(50 + 45 * Math.cos(deg * Math.PI / 180)), Math.round(50 + 45 * Math.sin(deg * Math.PI / 180))] }))
];
export const SKY_START = 't.stargazer';
/** the lines between stars: the centre to the ring of 4; each of those to two of the ring of 8; the ring of 8 round;
 *  each locked star to two of the ring of 8 below it */
export const SKY_EDGES = [
  ...RING1.map(id => [SKY_START, id]),
  ...RING1.flatMap((id, i) => [[id, RING2[(2 * i) % 8]], [id, RING2[(2 * i + 7) % 8]]]),
  ...RING2.map((id, i) => [id, RING2[(i + 1) % 8]]),
  ...[...RING3.map(([id]) => id), ...SKILLS.map(([id]) => id)].flatMap(id => { const near = SKY_NODES.filter(n => n.ring === 2).map(n => [n.id, Math.hypot(n.xy[0] - SKY_NODES.find(m => m.id === id).xy[0], n.xy[1] - SKY_NODES.find(m => m.id === id).xy[1])]).sort((a, b) => a[1] - b[1]); return [[id, near[0][0]], [id, near[1][0]]]; })
];
const byId = Object.fromEntries(SKY_NODES.map(n => [n.id, n]));
export const skyNode = id => byId[id] || null;
export const neighbours = id => SKY_EDGES.filter(e => e.includes(id)).map(e => (e[0] === id ? e[1] : e[0]));
/** what a star gives: { k: 'bg' | 'au' | 't' | 'st' (a way to fight) | 'tk' (a team skill), v } */
export const rewardOf = id => { const [k, ...v] = String(id).split('.'); return { k, v: v.join('.') }; };

/** the stars opened (the centre is always open) */
export function skyOpened(p) {
  const s = new Set([SKY_START]);
  Object.keys((p && p.sky) || {}).forEach(id => { if (byId[id]) s.add(id); });
  return s;
}
/** ★: { lv, lessons, missions, total, spent, left } */
export function starsOf(p) {
  p = p || {};
  const lv = lvOfProgress(p).lv - 1;
  const lessons = Object.values(p.lessons || {}).filter(x => x && x.done).length;
  const missions = Object.keys(p.xpx || {}).filter(k => /^ms:\d+:all$/.test(k)).length;
  const total = lv + lessons + missions, spent = [...skyOpened(p)].reduce((t, id) => t + byId[id].cost, 0);
  return { lv, lessons, missions, total, spent, left: Math.max(0, total - spent) };
}
const needMet = (p, need) => {
  if (!need) return true;
  if (need.lv && lvOfProgress(p).lv < need.lv) return false;
  if (need.lessons && Object.values(p.lessons || {}).filter(x => x && x.done).length < need.lessons) return false;
  if (need.bosses && Object.keys(p.dexBoss || {}).length < need.bosses) return false;
  return true;
};
/** can this star be opened now? → '' (yes) or why not: 'open' (already), 'far' (no open star next to it), 'locked', 'short' (★) */
export function skyWhyNot(p, id) {
  const n = byId[id]; if (!n) return 'far';
  const op = skyOpened(p); if (op.has(id)) return 'open';
  if (!neighbours(id).some(x => op.has(x))) return 'far';
  if (!needMet(p, n.need)) return 'locked';
  if (starsOf(p).left < n.cost) return 'short';
  return '';
}
/** open a star (true if it was opened) */
export function skyOpen(p, id, now = Date.now()) {
  if (skyWhyNot(p, id)) return false;
  p.sky = p.sky && typeof p.sky === 'object' ? p.sky : {};
  p.sky[id] = now; return true;
}
/** the looks the opened stars give: { backs: [...], auras: [...], titles: [...] } */
export function skyRewards(p) {
  const out = { backs: [], auras: [], titles: [], styles: [], team: [] };
  skyOpened(p).forEach(id => { const r = rewardOf(id);
    if (r.k === 'bg' && STAR_BACKS.some(b => b[0] === r.v)) out.backs.push(r.v);
    if (r.k === 'au' && AURAS.some(a => a[0] === r.v)) out.auras.push(r.v);
    if (r.k === 't' && STAR_TITLES.includes(r.v)) out.titles.push(r.v);
    if (r.k === 'st') out.styles.push(r.v);
    if (r.k === 'tk') out.team.push(r.v); });
  return out;
}
export { DAY as SKY_DAY };
