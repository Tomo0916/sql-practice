/* =========================================================
 * raid.js — ボス戦 (the raid): the whole class against one boss, a mode of the quiz battle (battle.js).
 * The parts that are worked out, not drawn (check.mjs tests them); the screens are battle-ui.js and battle-tc.js.
 *
 *   - Every right answer hits the boss for its points (QB_PTS in battle.js: 選択 35 · 並べ替え 55 · 穴埋め 20 · 全部入力 80).
 *   - The boss's HP grows with the students who took part (per head × minutes × the level), so a class of 5 and a class
 *     of 40 have the same fight. It counts at least 3/4 of the class at the start (battle.n), so the first ones in
 *     cannot beat a boss made for one before the others come.
 *   - The class shares one HP (100). A wrong answer gets a counter (the level's counter ÷ the students: the class's
 *     average mistakes count, not how many there are).
 *   - CPU boss: attacks every 30 s (shown 5 s before), the attacks of the whole battle together take the level's share of 100.
 *     Each attack is a 必殺技 (×2.5) with a chance of 1/3, drawn from the battle's id (the same on every screen).
 *   - 先生 boss: the teacher attacks, heals the boss, guards (half damage for 15 s) or starts a 必殺技, with buttons that
 *     need time to come back.
 *   - A 必殺技 is shown 10 s before. If the class deals enough damage in those 10 s (per student), the boss flinches
 *     (ひるむ): the 必殺技 does half.
 *   - The boss falls (HP 0): the class wins; the class's HP 0 or the time up: the boss wins.
 * Everything comes from the class log (qb:<battle>:<n> rows, with their times) and the teacher's moves
 * (battle.acts = [{ k: 'atk' | 'heal' | 'guard', at }]), so it is the same whenever it is worked out.
 * ========================================================= */
import { qbPtsOf, qbTp, qbTeacherPts, qbAnswers, QB_TEACHER, QB_TYPES } from './battle.js';
import { RAID_ART } from './raid-art.js';
import { MON_COL } from './mon-art.js';
import { LESSON_BY_KEY } from './engine.js';
import { PD_BY_KEY } from './pandas.js';

export const RAID_BOSSES = ['cpu', 'teacher'];
export const RAID_LEVELS = ['easy', 'normal', 'hard'];
/** rate: the boss's HP per student per minute · atk: the CPU's attacks' share of the class's HP · ctr: a mistake's counter (× 1/students) */
export const RAID_LV = { easy: { rate: 16, atk: 0.4, ctr: 2 }, normal: { rate: 24, atk: 0.6, ctr: 3 }, hard: { rate: 32, atk: 0.8, ctr: 5 } };
export const RAID_PARTY = 100;
export const RAID_EVERY = 30000;   // the CPU boss attacks every 30 s
export const RAID_WARN = 5000;     // … shown this long before
export const RAID_SKILLS = { atk: { cd: 30000, dmg: 8 }, big: { cd: 120000, dmg: 20 }, heal: { cd: 60000, part: 0.06 }, guard: { cd: 60000, ms: 15000 },
  // the tricks (battle.gim): change the weak type · seal a type · call a minion · name a hero
  weak: { cd: 30000 }, seal: { cd: 60000 }, summon: { cd: 90000 }, hero: { cd: 60000 } };
export const RAID_TRICK_SKILLS = ['weak', 'seal', 'summon', 'hero'];
export const RAID_TYPED_SKILLS = ['weak', 'seal'];   // the teacher picks a type for these
/** 先生も解く with the teacher as the boss: the moves cost energy (the points of the teacher's right answers) */
export const RAID_COST = { atk: 20, big: 60, heal: 30, guard: 30, weak: 20, seal: 30, summon: 40, hero: 30 };
/** the teacher boss's energy now: points earned − moves used (only when the teacher plays) */
export function raidEnergy(b, now = Infinity) {
  const t = qbTeacherPts(b); if (!t || b.boss !== 'teacher') return null;
  const spent = (Array.isArray(b.acts) ? b.acts : []).filter(a => a && RAID_COST[a.k] && a.at <= now).reduce((s, a) => s + RAID_COST[a.k], 0);
  return Math.max(0, t.pts - spent);
}
export const RAID_BIG = { chance: 1 / 3, mul: 2.5, warn: 10000, need: 15 };   // need: damage per student in the 10 s to make the boss flinch
export const RAID_SKILL_KEYS = Object.keys(RAID_SKILLS);
/** the teacher's buttons in a battle: the tricks only with tricks on */
export const raidSkillKeys = b => RAID_SKILL_KEYS.filter(k => raidGim(b) || !RAID_TRICK_SKILLS.includes(k));

/* ---------- the boss's tricks (battle.gim: 弱点 · 怒り · 手下 · 封印 · ヒーロー指名). All from the battle and the class log, the same on every screen ---------- */
export const RAID_GIM = {
  weakEvery: 60000, weakMul: 2,             // the weak type changes every minute (or the teacher changes it for a minute); its right answers ×2
  rageAt: 0.5, rageEvery: 20000, rageCd: 2 / 3,   // under half its HP the boss gets angry: the CPU attacks every 20 s, the teacher's moves come back sooner
  summonAt: [0.75, 0.3], minionPart: 0.12,  // the CPU calls a minion at 3/4 and at 3/10 of its HP (HP 12% of the boss's); while it lives, half of each hit goes to it
  sealFirst: 45000, sealEvery: 90000, sealMs: 20000,   // a type sealed for 20 s (the CPU: at 45 s, then every 90 s; never the weak type)
  heroMs: 30000, heroMul: 3                 // the teacher's ヒーロー指名: that student's next right answer within 30 s ×3
};
export const raidGim = b => !!(b && b.gim);
const actsOf = b => (Array.isArray(b && b.acts) ? b.acts : []).filter(a => a && Number.isFinite(a.at));
/** the weak type at t: the teacher's change (for a minute) or the minute's draw (never the same twice in a row); null without tricks */
export function raidWeak(b, t) {
  if (!raidGim(b) || !b.start || t < b.start) return null;
  const ch = actsOf(b).filter(a => a.k === 'weak' && QB_TYPES.includes(a.v) && a.at <= t && t < a.at + RAID_GIM.weakEvery).pop();
  if (ch) return ch.v;
  const pick = k => { const v = QB_TYPES[fnv(`${b.id}|weak|${k}`) % QB_TYPES.length]; return k > 0 && v === QB_TYPES[fnv(`${b.id}|weak|${k - 1}`) % QB_TYPES.length] ? QB_TYPES[(QB_TYPES.indexOf(v) + 1) % QB_TYPES.length] : v; };
  return pick(Math.floor((t - b.start) / RAID_GIM.weakEvery));
}
/** ms until the weak type may change */
export function raidWeakLeft(b, t) {
  if (!raidGim(b) || !b.start) return 0;
  const ch = actsOf(b).filter(a => a.k === 'weak' && a.at <= t && t < a.at + RAID_GIM.weakEvery).pop();
  return ch ? ch.at + RAID_GIM.weakEvery - t : RAID_GIM.weakEvery - ((t - b.start) % RAID_GIM.weakEvery);
}
/** the sealed type at t: { type, until } or null (the teacher's seal, or the CPU's every 90 s) */
export function raidSeal(b, t) {
  if (!raidGim(b) || !b.start || t < b.start) return null;
  const tc = actsOf(b).filter(a => a.k === 'seal' && QB_TYPES.includes(a.v) && a.at <= t && t < a.at + RAID_GIM.sealMs).pop();
  if (tc) return { type: tc.v, until: tc.at + RAID_GIM.sealMs };
  if (b.boss === 'teacher') return null;
  const s = t - b.start - RAID_GIM.sealFirst; if (s < 0) return null;
  const k = Math.floor(s / RAID_GIM.sealEvery), from = b.start + RAID_GIM.sealFirst + k * RAID_GIM.sealEvery;
  if (t >= from + RAID_GIM.sealMs) return null;
  let v = QB_TYPES[fnv(`${b.id}|seal|${k}`) % QB_TYPES.length]; if (v === raidWeak(b, from)) v = QB_TYPES[(QB_TYPES.indexOf(v) + 1) % QB_TYPES.length];
  return { type: v, until: from + RAID_GIM.sealMs };
}
/** the CPU's seals up to t (for the log): [{ at, type }] */
const cpuSeals = (b, tEnd) => { const out = []; if (!raidGim(b) || b.boss === 'teacher' || !b.start) return out;
  for (let at = b.start + RAID_GIM.sealFirst; at <= tEnd; at += RAID_GIM.sealEvery) { const x = raidSeal(b, at); if (x) out.push({ at, type: x.type }); } return out; };
/** the student named hero at t: { nick, until } or null */
export function raidHero(b, t) {
  if (!raidGim(b)) return null;
  const a = actsOf(b).filter(x => x.k === 'hero' && typeof x.v === 'string' && x.v && x.at <= t && t < x.at + RAID_GIM.heroMs).pop();
  return a ? { nick: a.v, until: a.at + RAID_GIM.heroMs, at: a.at } : null;
}
/** a minion of the boss (the k-th): a monster of the monster book (monsters.js id), ★2, of the boss's subject when it has one */
const MIN_FAMS = ['basics', 'filter', 'sort', 'change', 'agg', 'func', 'sub', 'join', 'analysis', 'py'];
export function raidMinionId(b, k) {
  const m = /^c\.([a-z]+)\./.exec(raidSkin(b)), h = fnv(`${b && b.id}|minion|${k}`);
  return `${m && MIN_FAMS.includes(m[1]) ? m[1] : MIN_FAMS[h % MIN_FAMS.length]}.${h % 3}.2`;
}
/** the time of the CPU's i-th attack (1, 2, …): every 30 s, every 20 s once the boss is angry (rageAt) */
export function raidAtkAt(b, i, rageAt) {
  const t0 = b.start || 0; if (!rageAt) return t0 + i * RAID_EVERY;
  const k0 = Math.floor((rageAt - t0) / RAID_EVERY); if (i <= k0) return t0 + i * RAID_EVERY;
  const first = Math.min(t0 + (k0 + 1) * RAID_EVERY, rageAt + RAID_GIM.rageEvery);
  return first + (i - k0 - 1) * RAID_GIM.rageEvery;
}
/** the CPU's next attack after now: { i, at } */
export function raidNextAtk(b, now, rageAt) {
  let i = rageAt ? 1 : Math.max(1, Math.floor((now - (b.start || 0)) / RAID_EVERY) + 1);
  while (raidAtkAt(b, i, rageAt) <= now && i < 1e4) i++;
  return { i, at: raidAtkAt(b, i, rageAt) };
}
const GRACE = 3000;
export const RAID_MIN_SHARE = 0.75;   // the boss is made for at least this share of the class   // answers a moment after the end still count (they were sent in time)

export const raidLevel = b => (RAID_LV[b && b.level] ? b.level : 'normal');
/** the CPU's attack: its attacks in the whole battle take the level's share of the class's HP */
const AVG_MUL = 1 + (RAID_BIG.mul - 1) * RAID_BIG.chance;   // what an attack does on average, with the 必殺技
export const raidCpuDmg = b => Math.max(1, Math.round(RAID_PARTY * RAID_LV[raidLevel(b)].atk / AVG_MUL / Math.max(1, Math.floor((b.sec || 300) * 1000 / RAID_EVERY))));
export const raidBigDmg = b => (b && b.boss === 'teacher' ? RAID_SKILLS.big.dmg : Math.round(raidCpuDmg(b) * RAID_BIG.mul));
/** is the CPU's i-th attack (1, 2, …) a 必殺技? a draw from the battle's id: the same on every screen */
export function raidIsBig(b, i) {
  let h = 2166136261; const s = `${b && b.id}|big|${i}`;
  for (let k = 0; k < s.length; k++) { h ^= s.charCodeAt(k); h = Math.imul(h, 16777619); }
  return ((h >>> 0) % 1000) / 1000 < RAID_BIG.chance;
}
/** the damage the class must deal in the 10 s before a 必殺技 to make the boss flinch */
export const raidBigNeed = n => Math.ceil(Math.max(1, n) * RAID_BIG.need / 5) * 5;
/** the 必殺技 coming (within its 10 s warning), as every screen can work it out from the battle: { at (when it lands) } or null */
export function raidBigComing(b, now, rageAt = null) {
  if (!b || !b.start || now < b.start || (b.end && now >= b.end)) return null;
  if (b.boss === 'teacher') {
    const x = (Array.isArray(b.acts) ? b.acts : []).filter(a => a && a.k === 'big' && Number.isFinite(a.at)).map(a => a.at + RAID_BIG.warn).find(at => at > now && (!b.end || at <= b.end));
    return x ? { at: x } : null;
  }
  const { i, at } = raidNextAtk(b, now, rageAt);
  return at - now <= RAID_BIG.warn && raidIsBig(b, i) && (!b.end || at <= b.end) ? { at } : null;
}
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
  const lv = RAID_LV[raidLevel(b)], pre = `qb:${b.id}:`, nick = new Map((members || []).map(m => [m.user_id, m.nickname]));
  const t0 = b.start || 0, tEnd = Math.min(b.end || now, now), ev = [], who = new Set();
  (rows || []).forEach(a => { if (a && typeof a.problem_id === 'string' && a.problem_id.startsWith(pre) && nick.has(a.user_id) && /:(join|res)$/.test(a.problem_id)) who.add(a.user_id); });
  const withT = b.boss !== 'teacher' && b.tplay;   // 先生も解く with a CPU boss: the teacher is one of the party (not counted for the boss's HP)
  if (withT) nick.set(QB_TEACHER, QB_TEACHER);
  qbAnswers(withT ? b : Object.assign({}, b, { tplay: false }), rows).forEach(x => {   // the points with the battle's bonuses
    if (!nick.has(x.user) || x.skip || x.at < t0 || x.at > tEnd + GRACE || (!x.ok && x.user === QB_TEACHER)) return;
    if (x.user !== QB_TEACHER) who.add(x.user);
    ev.push({ at: x.at, k: x.ok ? 'hit' : 'miss', u: x.user, pts: x.pts, type: x.type });
  });
  const gim = raidGim(b), cpu = b.boss !== 'teacher';
  if (!cpu) actsOf(b).forEach(x => {
    if (!RAID_SKILLS[x.k] || x.at < t0) return;
    if (x.k === 'big') { if (x.at + RAID_BIG.warn <= tEnd) ev.push({ at: x.at + RAID_BIG.warn, k: 'big', d: raidBigDmg(b) }); return; }   // lands 10 s after it starts
    if (RAID_TRICK_SKILLS.includes(x.k) && !gim) return;
    if (x.at <= tEnd) ev.push({ at: x.at, k: x.k, d: x.k === 'atk' ? RAID_SKILLS.atk.dmg : 0, v: x.v });
  });
  cpuSeals(b, tEnd).forEach(x => ev.push({ at: x.at, k: 'seal', v: x.type }));
  ev.sort((x, y) => x.at - y.at);
  const n = Math.max(1, who.size, Math.ceil((+b.n || 0) * RAID_MIN_SHARE)), max = raidAuto(b) ? raidAutoMax(b, [...who], n) : raidMax(b, n), by = new Map(), log = [];
  let dmg = 0, party = RAID_PARTY, guardTo = 0, out = null, lastHit = null, rageAt = null, minion = null, summons = 0, ai = 1;
  const hits = [], dealtIn = (from, to) => hits.reduce((s, h) => s + (h.at >= from && h.at < to ? h.d : 0), 0), need = raidBigNeed(n), mins = [], heroDone = new Set();
  const summon = at => { minion = { id: raidMinionId(b, summons), hp: Math.max(10, Math.round(max * RAID_GIM.minionPart)), at }; minion.max = minion.hp; summons++; log.push({ at, k: 'summon', nick: minion.id, d: minion.hp }); };
  const cpuAtk = () => { const at = raidAtkAt(b, ai, rageAt); return cpu && t0 && at <= tEnd ? { at, k: raidIsBig(b, ai) ? 'big' : 'atk', d: raidIsBig(b, ai) ? raidBigDmg(b) : raidCpuDmg(b), cpu: true } : null; };
  for (let j = 0; !out;) {
    const a = cpuAtk(), x = ev[j];
    const e = a && (!x || a.at <= x.at) ? a : x; if (!e) break;
    if (e === a) ai++; else j++;
    if (e.k === 'hit') {
      let d = e.pts; const nm = nick.get(e.u), tags = [];
      if (gim && raidWeak(b, e.at) === e.type) { d *= RAID_GIM.weakMul; tags.push('weak'); }
      const hr = gim ? raidHero(b, e.at) : null;
      if (hr && hr.nick === nm && !heroDone.has(hr.at)) { heroDone.add(hr.at); d *= RAID_GIM.heroMul; tags.push('hero'); }
      if (e.at < guardTo) d = Math.ceil(d / 2);
      let toBoss = d;
      if (minion) { const toMin = d - Math.floor(d / 2); toBoss = Math.floor(d / 2); minion.hp -= toMin; if (minion.hp <= 0) { log.push({ at: e.at, k: 'mdown', nick: minion.id, d: 0 }); mins.push(minion.id); minion = null; } }
      dmg += toBoss; hits.push({ at: e.at, d }); by.set(e.u, (by.get(e.u) || 0) + d); log.push({ at: e.at, k: tags.includes('hero') ? 'hero' : 'hit', nick: nm, d, w: tags.includes('weak') });
      if (dmg >= max) { out = { win: true, at: e.at, why: 'boss' }; lastHit = nm; break; }
      if (gim && !rageAt && max - dmg <= max * RAID_GIM.rageAt) { rageAt = e.at; log.push({ at: e.at, k: 'rage', d: 0 }); }
      if (gim && cpu && !minion && summons < RAID_GIM.summonAt.length && max - dmg <= max * RAID_GIM.summonAt[summons]) summon(e.at);
    } else if (e.k === 'miss') party -= lv.ctr / n;
    else if (e.k === 'atk') { party -= e.d; log.push({ at: e.at, k: 'atk', d: e.d }); }
    else if (e.k === 'big') {   // 必殺技: half if the class dealt enough in the 10 s before (ひるんだ)
      const broke = dealtIn(e.at - RAID_BIG.warn, e.at) >= need, d = broke ? Math.ceil(e.d / 2) : e.d;
      party -= d; log.push({ at: e.at, k: broke ? 'broke' : 'big', d });
    }
    else if (e.k === 'heal') { const d = Math.min(dmg, Math.round(max * RAID_SKILLS.heal.part)); dmg -= d; log.push({ at: e.at, k: 'heal', d }); }
    else if (e.k === 'guard') { guardTo = e.at + RAID_SKILLS.guard.ms; log.push({ at: e.at, k: 'guard', d: 0 }); }
    else if (e.k === 'weak' && QB_TYPES.includes(e.v)) log.push({ at: e.at, k: 'weak', nick: e.v, d: 0 });
    else if (e.k === 'seal' && QB_TYPES.includes(e.v)) log.push({ at: e.at, k: 'seal', nick: e.v, d: 0 });
    else if (e.k === 'summon') { if (!minion) summon(e.at); }
    else if (e.k === 'hero' && typeof e.v === 'string') log.push({ at: e.at, k: 'heroOn', nick: e.v, d: 0 });
    if (!out && party <= 0.001) out = { win: false, at: e.at, why: 'party' };
  }
  if (!out && b.end && now >= b.end) out = { win: false, at: b.end, why: 'time' };
  const next = cpu && !out && t0 && now >= t0 ? raidNextAtk(b, now, rageAt).at - now : null;
  const bc = out ? null : raidBigComing(b, now, rageAt), big = bc ? { in: bc.at - now, need, got: dealtIn(bc.at - RAID_BIG.warn, now), d: raidBigDmg(b) } : null;
  const top = [...by].map(([u, d]) => ({ nick: nick.get(u), d })).sort((x, y) => y.d - x.d || String(x.nick).localeCompare(String(y.nick)));
  const live = !out && gim && t0 && now >= t0;
  const weak = live ? { t: raidWeak(b, now), left: raidWeakLeft(b, now) } : null, sl = live ? raidSeal(b, now) : null, hr = live ? raidHero(b, now) : null;
  return { n, max, dmg: Math.min(dmg, max), hp: Math.max(0, max - dmg), party: Math.max(0, Math.ceil(party)), out, lastHit, guard: Math.max(0, guardTo - now), next, big, top, log: log.slice(-6),
    tricks: log.filter(e => RAID_TRICK_KINDS.includes(e.k)).slice(-8),
    rage: rageAt, minion: minion && !out ? { id: minion.id, hp: Math.max(0, minion.hp), max: minion.max } : null, mins,
    weak, seal: sl ? { t: sl.type, left: sl.until - now } : null, hero: hr && !heroDone.has(hr.at) ? { nick: hr.nick, left: hr.until - now } : null };
}
/** ms until the teacher can use a move again (0 = now) */
export function raidCooldown(b, k, now, rageAt = null) {
  const last = (Array.isArray(b && b.acts) ? b.acts : []).filter(x => x && x.k === k).reduce((m, x) => Math.max(m, x.at || 0), 0);
  const cd = RAID_SKILLS[k] ? RAID_SKILLS[k].cd * (rageAt && raidGim(b) && last >= rageAt ? RAID_GIM.rageCd : 1) : 0;
  return RAID_SKILLS[k] ? Math.max(0, last + cd - now) : Infinity;
}

/** what the students' screens get (a broadcast every few seconds) */
export function raidPayload(b, st) {
  return { bid: b.id, raid: { hp: st.hp, max: st.max, party: st.party, n: st.n, next: st.next, guard: st.guard, out: st.out ? (st.out.win ? 'win' : 'lose') : null, big: st.big, log: st.log.map(e => [e.k, e.nick || '', e.d, e.w ? 1 : 0, e.at || 0]),
    rage: st.rage || null, minion: st.minion, weak: st.weak, seal: st.seal, hero: st.hero, tricks: (st.tricks || []).map(e => [e.k, e.nick || '', e.d, 0, e.at || 0]) } };
}
/** a raid board that came over the network, checked: null if it is not one */
export function raidClean(r) {
  if (!r || typeof r !== 'object') return null;
  const num = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(+v) ? +v : 0));
  return { hp: num(r.hp, 0, 1e7), max: num(r.max, 1, 1e7), party: num(r.party, 0, RAID_PARTY), n: num(r.n, 0, 1000), next: r.next == null ? null : num(r.next, 0, RAID_EVERY),
    guard: num(r.guard, 0, RAID_SKILLS.guard.ms), out: r.out === 'win' || r.out === 'lose' ? r.out : null,
    big: r.big && typeof r.big === 'object' ? { in: num(r.big.in, 0, RAID_BIG.warn), need: num(r.big.need, 1, 1e6), got: num(r.big.got, 0, 1e6), d: num(r.big.d, 0, RAID_PARTY) } : null,
    log: (Array.isArray(r.log) ? r.log : []).filter(e => Array.isArray(e) && RAID_LOG_KINDS.includes(e[0])).slice(-6).map(e => [e[0], String(e[1] || '').slice(0, 40), num(e[2], 0, 1e5), e[3] ? 1 : 0, num(e[4], 0, 9e15)]),
    tricks: (Array.isArray(r.tricks) ? r.tricks : []).filter(e => Array.isArray(e) && RAID_TRICK_KINDS.includes(e[0])).slice(-8).map(e => [e[0], String(e[1] || '').slice(0, 40), num(e[2], 0, 1e5), 0, num(e[4], 0, 9e15)]),
    rage: Number.isFinite(+r.rage) && +r.rage > 0 ? +r.rage : null,
    minion: r.minion && typeof r.minion === 'object' && /^[a-z]+\.[0-2]\.[1-3]$/.test(String(r.minion.id)) ? { id: String(r.minion.id), hp: num(r.minion.hp, 0, 1e7), max: num(r.minion.max, 1, 1e7) } : null,
    weak: r.weak && QB_TYPES.includes(r.weak.t) ? { t: r.weak.t, left: num(r.weak.left, 0, RAID_GIM.weakEvery) } : null,
    seal: r.seal && QB_TYPES.includes(r.seal.t) ? { t: r.seal.t, left: num(r.seal.left, 0, RAID_GIM.sealMs) } : null,
    hero: r.hero && typeof r.hero.nick === 'string' ? { nick: r.hero.nick.slice(0, 40), left: num(r.hero.left, 0, RAID_GIM.heroMs) } : null };
}
/** what is kept for the students at the end (battle.result.raid) */
export const raidPublish = st => ({ win: !!(st.out && st.out.win), why: st.out ? st.out.why : 'time', max: st.max, dmg: st.dmg, party: st.party, n: st.n, lastHit: st.lastHit || null, mins: (st.mins || []).slice(0, 10) });
/** the boss's tricks that pop up on the screens (kept apart from the log, so a burst of hits does not push them out) */
export const RAID_TRICK_KINDS = ['rage', 'summon', 'mdown', 'seal', 'weak', 'heroOn'];
export const RAID_LOG_KINDS = ['hit', 'atk', 'heal', 'guard', 'big', 'broke', 'hero', 'rage', 'summon', 'mdown', 'weak', 'seal', 'heroOn'];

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
/* ---------- the looks of the bosses (b.skin): the first two (16 × 16) and raid-art.js (24 × 24) ---------- */
export const RAID_SKINS = {
  cpu: ['dragon', 'd.fire', 'd.ice', 'd.dark', 'd.mech', ...['basics', 'filter', 'sort', 'change', 'agg', 'func', 'sub', 'join', 'analysis', 'py'].flatMap(ch => [`c.${ch}.0`, `c.${ch}.1`])],
  teacher: ['maou', 't.witch', 't.robot', 't.ninja', 't.knight', 't.pirate', 't.samurai', 't.king', 't.chef', 't.astro', 't.vampire', 't.santa', 't.sage', 't.cat', 't.hacker', 't.doctor', 't.mummy', 't.ghost', 't.alien', 't.dino']
};
export const RAID_DRAGONS = ['dragon', 'd.fire', 'd.ice', 'd.dark', 'd.mech'];   // the mixed battles' pool
/** the look of a battle's boss (a valid one for its kind, or the first look) */
export const raidSkin = b => { const kind = b && b.boss === 'teacher' ? 'teacher' : 'cpu', s = b && b.skin; return RAID_SKINS[kind].includes(s) ? s : RAID_SKINS[kind][0]; };
/** the i18n key of a look's name */
export const raidSkinKey = s => (s === 'dragon' ? 'raid.boss.cpu' : s === 'maou' ? 'raid.boss.teacher' : 'raid.skin.' + s);
const fnv = s => { let h = 2166136261 >>> 0; for (let k = 0; k < s.length; k++) { h ^= s.charCodeAt(k); h = Math.imul(h, 16777619) >>> 0; } return h; };
/** おまかせ: the look from the battle's subjects (mostly one subject → one of its two bosses; mixed → a dragon); a teacher's outfit by chance */
export function raidAutoSkin(boss, lessons, id) {
  if (boss === 'teacher') return RAID_SKINS.teacher[fnv(`${id}|t`) % RAID_SKINS.teacher.length];
  const cnt = {}; (lessons || []).forEach(k => { const ch = PD_BY_KEY[k] ? 'py' : LESSON_BY_KEY[k] && LESSON_BY_KEY[k].ch; if (ch) cnt[ch] = (cnt[ch] || 0) + 1; });
  const all = Object.values(cnt).reduce((a, x) => a + x, 0), top = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0];
  const pool = top && all && top[1] / all >= 0.6 && RAID_SKINS.cpu.includes(`c.${top[0]}.0`) ? [`c.${top[0]}.0`, `c.${top[0]}.1`] : RAID_DRAGONS;
  return pool[fnv(`${id}|s`) % pool.length];
}
const skinArt = s => { if (s === 'dragon' || s === 'maou') return { p: COL, r: RAID_SPRITES[s === 'dragon' ? 'cpu' : 'teacher'], w: 16 };
  const a = RAID_ART[s]; return a ? { p: Object.assign({}, MON_COL, a.p), r: a.r.map(r => (r.length === 12 ? r + [...r].reverse().join('') : r)), w: 24 } : null; };
/** a boss as SVG (size px): b = the battle (its look and strength) or a look / 'cpu' / 'teacher' */
export function raidSVG(b, size = 160, label = '') {
  const s = typeof b === 'string' ? (b === 'cpu' ? 'dragon' : b === 'teacher' ? 'maou' : b) : raidSkin(b), lv = typeof b === 'object' && b ? raidLevel(b) : '';
  const a = skinArt(s) || skinArt('dragon'), rects = [];
  a.r.forEach((r, y) => { let x = 0; while (x < a.w) { const ch = r[x]; let w = 1; while (x + w < a.w && r[x + w] === ch) w++; if (a.p[ch]) rects.push(`<rect x="${x}" y="${y}" width="${w}" height="1" fill="${a.p[ch]}"/>`); x += w; } });
  return `<svg class="raid-boss ${lv ? 'lv-' + lv : ''}" viewBox="0 0 ${a.w} ${a.w}" width="${size}" height="${size}" style="--rs:${size}px" shape-rendering="crispEdges" role="img" aria-label="${label}">${rects.join('')}</svg>`;
}

/* ---------- the strength from the students (b.auto): their damage per minute in the recent battles, HP for a close win ---------- */
export const RAID_TARGET = { easy: 0.8, normal: 0.95, hard: 1.1 };   // of what the students who take part should deal in the time
export const RAID_DPM_GUESS = 25;   // a student with no records and a class with none: this much per minute
export const raidAuto = b => !!(b && b.auto && typeof b.auto === 'object');
/** the key of a student's ability on a battle (not the user id: the battle is read by the class) */
export const raidAbKey = (b, uid) => fnv(`${b && b.id}|${uid}`).toString(36).slice(0, 7);
/** the abilities kept on a battle when it starts: { ab: { key: damage per minute }, med } from dpm (user id → damage per minute) */
export function raidAbil(b, dpm, members) {
  const ab = {};
  (members || []).forEach(m => { const v = dpm && dpm.get(m.user_id); if (Number.isFinite(v) && v > 0) ab[raidAbKey(b, m.user_id)] = Math.round(v * 10) / 10; });
  const vals = Object.values(ab).sort((x, y) => x - y), med = vals.length ? (vals[(vals.length - 1) >> 1] + vals[vals.length >> 1]) / 2 : 0;
  return { ab, med: Math.round(med * 10) / 10 };
}
/** the auto HP: what the students in the fight (uids; at least n, the others counted as the middle one) should deal in the time × the level's target */
export function raidAutoMax(b, uids, n) {
  const a = b.auto, guess = a.med > 0 ? a.med : RAID_DPM_GUESS;
  const per = (uids || []).map(u => { const v = a.ab && a.ab[raidAbKey(b, u)]; return Number.isFinite(v) && v > 0 ? v : guess; });
  while (per.length < n) per.push(guess);
  return Math.max(50, Math.round(per.reduce((s, v) => s + v, 0) * ((b.sec || 300) / 60) * (RAID_TARGET[raidLevel(b)] || RAID_TARGET.normal) / 10) * 10);
}
