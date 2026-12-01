/* =========================================================
 * raid.js — ボス戦 (the raid): the whole class against one boss, a mode of the quiz battle (battle.js).
 * The parts that are worked out, not drawn (check.mjs tests them); the screens are battle-ui.js and battle-tc.js.
 *
 *   - Every right answer hits the boss for its points (選択 10 · 並べ替え 20 · 穴埋め 30 · 全部入力 50).
 *   - The boss's HP grows with the students who took part (per head × minutes × the level), so a class of 5 and a class
 *     of 40 have the same fight. It counts at least 3/4 of the class at the start (battle.n), so the first ones in
 *     cannot beat a boss made for one before the others come.
 *   - The class shares one HP (100). A wrong answer gets a counter (the level's counter ÷ the students: the class's
 *     average mistakes count, not how many there are).
 *   - CPU boss: attacks every 30 s (shown 5 s before), the attacks of the whole battle together take the level's share of 100.
 *   - 先生 boss: the teacher attacks, heals the boss or guards (half damage for 15 s) with buttons that need time to come back.
 *   - The boss falls (HP 0): the class wins; the class's HP 0 or the time up: the boss wins.
 * Everything comes from the class log (qb:<battle>:<n> rows, with their times) and the teacher's moves
 * (battle.acts = [{ k: 'atk' | 'heal' | 'guard', at }]), so it is the same whenever it is worked out.
 * ========================================================= */
import { qbPtsOf } from './battle.js';

export const RAID_BOSSES = ['cpu', 'teacher'];
export const RAID_LEVELS = ['easy', 'normal', 'hard'];
/** rate: the boss's HP per student per minute · atk: the CPU's attacks' share of the class's HP · ctr: a mistake's counter (× 1/students) */
export const RAID_LV = { easy: { rate: 16, atk: 0.4, ctr: 2 }, normal: { rate: 24, atk: 0.6, ctr: 3 }, hard: { rate: 32, atk: 0.8, ctr: 5 } };
export const RAID_PARTY = 100;
export const RAID_EVERY = 30000;   // the CPU boss attacks every 30 s
export const RAID_WARN = 5000;     // … shown this long before
export const RAID_SKILLS = { atk: { cd: 30000, dmg: 8 }, heal: { cd: 60000, part: 0.06 }, guard: { cd: 60000, ms: 15000 } };
export const RAID_SKILL_KEYS = Object.keys(RAID_SKILLS);
const GRACE = 3000;
export const RAID_MIN_SHARE = 0.75;   // the boss is made for at least this share of the class   // answers a moment after the end still count (they were sent in time)

export const raidLevel = b => (RAID_LV[b && b.level] ? b.level : 'normal');
/** the CPU's attack: its attacks in the whole battle take the level's share of the class's HP */
export const raidCpuDmg = b => Math.max(1, Math.round(RAID_PARTY * RAID_LV[raidLevel(b)].atk / Math.max(1, Math.floor((b.sec || 300) * 1000 / RAID_EVERY))));
/** the boss's HP for n students */
export const raidMax = (b, n) => Math.max(50, Math.round(Math.max(1, n) * raidRate(b) * (b.sec || 300) / 60 / 10) * 10);
/** the boss's HP per student per minute: the battle's own (tuned for the class from its records: battle.rate) or the level's */
export const raidRate = b => (Number.isFinite(b && b.rate) && b.rate >= 2 && b.rate <= 400 ? b.rate : RAID_LV[raidLevel(b)].rate);
/** a class's tuned rate (for ふつう) → the rate of a level */
export const RAID_LV_MUL = { easy: 2 / 3, normal: 1, hard: 4 / 3 };
export const raidTunedRate = (rate, level) => Math.round(rate * (RAID_LV_MUL[level] || 1) * 10) / 10;

/**
 * The fight now: { n, max, dmg, hp, party, out: null | { win, at, why: 'boss' | 'party' | 'time' }, lastHit, guard (ms left),
 *   next (ms to the CPU's next attack, or null), top: [{ nick, d }], log: the last events [{ k, nick, d }] }.
 * rows: the class log (the teacher's page has every row); members: [{ user_id, nickname }].
 */
export function raidState(b, rows, members, now) {
  const lv = RAID_LV[raidLevel(b)], PTS = qbPtsOf(b), pre = `qb:${b.id}:`, nick = new Map((members || []).map(m => [m.user_id, m.nickname]));
  const t0 = b.start || 0, tEnd = Math.min(b.end || now, now), ev = [], who = new Set(), seen = new Set();
  (rows || []).forEach(a => {
    if (!a || typeof a.problem_id !== 'string' || !a.problem_id.startsWith(pre) || !nick.has(a.user_id)) return;
    if (/:(join|res)$/.test(a.problem_id)) { who.add(a.user_id); return; }
    const type = String(a.reason || '').split(':')[0], at = Date.parse(a.created_at) || 0;
    if (!PTS[type] || at < t0 || at > tEnd + GRACE) return;
    who.add(a.user_id);
    const k = `${a.user_id}|${a.problem_id}|${a.ok ? 1 : 0}`; if (seen.has(k)) return; seen.add(k);
    ev.push({ at, k: a.ok ? 'hit' : 'miss', u: a.user_id, pts: PTS[type] });
  });
  if (b.boss !== 'teacher') for (let i = 1; t0 && t0 + i * RAID_EVERY <= tEnd; i++) ev.push({ at: t0 + i * RAID_EVERY, k: 'atk', d: raidCpuDmg(b) });
  else (Array.isArray(b.acts) ? b.acts : []).forEach(x => { if (x && RAID_SKILLS[x.k] && Number.isFinite(x.at) && x.at >= t0 && x.at <= tEnd) ev.push({ at: x.at, k: x.k, d: x.k === 'atk' ? RAID_SKILLS.atk.dmg : 0 }); });
  ev.sort((x, y) => x.at - y.at);
  const n = Math.max(1, who.size, Math.ceil((+b.n || 0) * RAID_MIN_SHARE)), max = raidMax(b, n), by = new Map(), log = [];
  let dmg = 0, party = RAID_PARTY, guardTo = 0, out = null, lastHit = null;
  for (const e of ev) {
    if (out) break;
    if (e.k === 'hit') {
      const d = e.at < guardTo ? Math.ceil(e.pts / 2) : e.pts;
      dmg += d; by.set(e.u, (by.get(e.u) || 0) + d); log.push({ k: 'hit', nick: nick.get(e.u), d });
      if (dmg >= max) { out = { win: true, at: e.at, why: 'boss' }; lastHit = nick.get(e.u); }
    } else if (e.k === 'miss') party -= lv.ctr / n;
    else if (e.k === 'atk') { party -= e.d; log.push({ k: 'atk', d: e.d }); }
    else if (e.k === 'heal') { const d = Math.min(dmg, Math.round(max * RAID_SKILLS.heal.part)); dmg -= d; log.push({ k: 'heal', d }); }
    else if (e.k === 'guard') { guardTo = e.at + RAID_SKILLS.guard.ms; log.push({ k: 'guard', d: 0 }); }
    if (!out && party <= 0.001) out = { win: false, at: e.at, why: 'party' };
  }
  if (!out && b.end && now >= b.end) out = { win: false, at: b.end, why: 'time' };
  const next = b.boss !== 'teacher' && !out && t0 && now >= t0 ? t0 + (Math.floor((now - t0) / RAID_EVERY) + 1) * RAID_EVERY - now : null;
  const top = [...by].map(([u, d]) => ({ nick: nick.get(u), d })).sort((x, y) => y.d - x.d || String(x.nick).localeCompare(String(y.nick)));
  return { n, max, dmg: Math.min(dmg, max), hp: Math.max(0, max - dmg), party: Math.max(0, Math.ceil(party)), out, lastHit, guard: Math.max(0, guardTo - now), next, top, log: log.slice(-6) };
}
/** ms until the teacher can use a move again (0 = now) */
export function raidCooldown(b, k, now) {
  const last = (Array.isArray(b && b.acts) ? b.acts : []).filter(x => x && x.k === k).reduce((m, x) => Math.max(m, x.at || 0), 0);
  return RAID_SKILLS[k] ? Math.max(0, last + RAID_SKILLS[k].cd - now) : Infinity;
}

/** what the students' screens get (a broadcast every few seconds) */
export function raidPayload(b, st) {
  return { bid: b.id, raid: { hp: st.hp, max: st.max, party: st.party, n: st.n, next: st.next, guard: st.guard, out: st.out ? (st.out.win ? 'win' : 'lose') : null, log: st.log.map(e => [e.k, e.nick || '', e.d]) } };
}
/** a raid board that came over the network, checked: null if it is not one */
export function raidClean(r) {
  if (!r || typeof r !== 'object') return null;
  const num = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(+v) ? +v : 0));
  return { hp: num(r.hp, 0, 1e7), max: num(r.max, 1, 1e7), party: num(r.party, 0, RAID_PARTY), n: num(r.n, 0, 1000), next: r.next == null ? null : num(r.next, 0, RAID_EVERY),
    guard: num(r.guard, 0, RAID_SKILLS.guard.ms), out: r.out === 'win' || r.out === 'lose' ? r.out : null,
    log: (Array.isArray(r.log) ? r.log : []).filter(e => Array.isArray(e) && ['hit', 'atk', 'heal', 'guard'].includes(e[0])).slice(-6).map(e => [e[0], String(e[1] || '').slice(0, 40), num(e[2], 0, 1000)]) };
}
/** what is kept for the students at the end (battle.result.raid) */
export const raidPublish = st => ({ win: !!(st.out && st.out.win), why: st.out ? st.out.why : 'time', max: st.max, dmg: st.dmg, party: st.party, n: st.n, lastHit: st.lastHit || null });

/* ---------- the bosses: 16 × 16 dots (all original) ---------- */
const COL = { k: '#1b1b25', w: '#ffffff', s: '#ffe0bd', r: '#e23b3b', o: '#f08a24', y: '#f6d23c', g: '#5cc25a', G: '#2f7a43', p: '#8a4fd1', P: '#4b2a86', a: '#9aa0a8', b: '#3463d6', n: '#232a63', c: '#7fd3f5' };
export const RAID_SPRITES = {
  cpu: [
    '..kk........kk..', '.kyyk......kyyk.', '.kyGk......kGyk.', '..kGGkkkkkkGGk..', '..kGggggggggGk..', '.kGgwwggggwwgGk.',
    '.kGgwkggggkwgGk.', '.kGggggggggggGk.', '..kGgrrrrrrgGk..', '..kGgwrwwrwgGk..', 'kkkGGggggggGGkkk', 'kGgkkGggggGkkgGk',
    'kGk.kGgyygGk.kGk', '.k..kGgyygGk..k.', '....kGGkkGGk....', '...kkkk..kkkk...'],
  teacher: [
    '................', '...kkkkkkkkkk...', '.kkkkkkkkkkkkkk.', '...kkkkkkkkkkyy.', '....kssssssk..y.', '...kaaasaaask.y.',
    '...kakkskkask...', '...ksssssssk....', '....ksskkssk....', '.....kssssk.....', '...kkPkwwkPkk...', '..kPpPkwwkPpPk..',
    '.kPpppPwwPpppPk.', '.kskpppkkpppksk.', '..kkPppppppPkk..', '...kkkkkkkkkk...']
};
/** a boss as SVG (size px); hurt = a flash after a hit */
export function raidSVG(boss, size = 160, label = '') {
  const rows = RAID_SPRITES[boss] || RAID_SPRITES.cpu, rects = [];
  rows.forEach((r, y) => { let x = 0; while (x < 16) { const ch = r[x]; let w = 1; while (x + w < 16 && r[x + w] === ch) w++; if (COL[ch]) rects.push(`<rect x="${x}" y="${y}" width="${w}" height="1" fill="${COL[ch]}"/>`); x += w; } });
  return `<svg class="raid-boss" viewBox="0 0 16 16" width="${size}" height="${size}" style="--rs:${size}px" shape-rendering="crispEdges" role="img" aria-label="${label}">${rects.join('')}</svg>`;
}
