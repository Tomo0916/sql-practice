/* =========================================================
 * monsters.js — the monster of each thing sent to the class (配信) and the monster book (モンスター図鑑).
 *   A family per subject (the map's regions; Python; "mixed" for tests and certification practice),
 *   3 lines (species) in each, 3 tiers (★1–★3) in each line: 11 × 3 × 3 = 99 monsters (mon-art.js).
 *   id: "<family>.<line>.<tier>", e.g. "filter.2.3"; a document to read gets the guide (an owl), not a fight.
 *   Which: the family from the item's subject, the line from the lesson (lessons) or the item's id (the rest),
 *   the tier from the difficulty (rank tier, paiza level, place in the chapter …) unless the teacher set it (item.mon 1–3).
 *   The book (progress.dex = { id: time }): a monster is met when its item is done. No DOM here (check.mjs tests it).
 * ========================================================= */
import { MON_ART, MON_COL, MON_GUIDE } from './mon-art.js';
import { LESSONS } from './lessons.js';
import { LESSON_BY_KEY } from './engine.js';
import { PD_LESSONS, PD_BY_KEY } from './pandas.js';
import { BASIC_BY_KEY } from './basics.js';
import { rankParse, RK_TIERS } from './rank.js';
import { heroGoalParse } from './hero.js';

export const MON_FAMS = ['basics', 'filter', 'sort', 'change', 'agg', 'func', 'sub', 'join', 'analysis', 'py', 'mix'];
export const MON_LINES = 3, MON_TIERS = 3;
export const MON_IDS = MON_FAMS.flatMap(f => [0, 1, 2].flatMap(l => [1, 2, 3].map(t => `${f}.${l}.${t}`)));
export const MON_GUIDE_ID = 'guide';
export const monParse = id => { const m = /^([a-z]+)\.([0-2])\.([1-3])$/.exec(String(id || '')); return m && MON_ART[m[1]] ? { fam: m[1], line: +m[2], tier: +m[3] } : null; };
export const monKey = id => (id === MON_GUIDE_ID ? 'mon.guide' : `mon.${id}`);   // the name's i18n key
const art = id => { if (id === MON_GUIDE_ID) return MON_GUIDE; const p = monParse(id); return p ? MON_ART[p.fam][p.line][p.tier - 1] : null; };
/** the 16 rows of a monster (the halves mirrored) */
export const monRows = id => { const a = art(id); return a ? a.r.map(r => (r.length === 8 ? r + [...r].reverse().join('') : r)) : null; };

/** a monster as SVG; shadow = only its outline (not met yet in the book) */
export function monSVG(id, size = 40, { label = '', shadow = false, cls = '' } = {}) {
  const a = art(id), rows = monRows(id); if (!a) return '';
  const col = Object.assign({}, MON_COL, a.p), rects = [];
  rows.forEach((r, y) => { let x = 0; while (x < 16) { const ch = r[x]; let w = 1; while (x + w < 16 && r[x + w] === ch) w++;
    if (col[ch]) rects.push(`<rect x="${x}" y="${y}" width="${w}" height="1" fill="${shadow ? 'currentColor' : col[ch]}"/>`); x += w; } });
  return `<svg class="mon ${shadow ? 'shadow' : ''} ${cls}" viewBox="0 0 16 16" width="${size}" height="${size}" style="width:${size}px;height:${size}px" shape-rendering="crispEdges" ${label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"'}>${rects.join('')}</svg>`;
}

/* ---------- which monster ---------- */
const hash = s => { let h = 2166136261 >>> 0; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; } return h; };
const famOfCh = ch => (MON_FAMS.includes(ch) && ch !== 'py' && ch !== 'mix' ? ch : 'mix');
const thirds = (i, n) => (n <= 1 ? 1 : i >= n - 1 ? 3 : i < n / 3 ? 1 : i < (2 * n) / 3 ? 2 : 3);   // the chapter's last lesson is always ★3
const CLAUSE_CH = { select: 'basics', from: 'basics', where: 'filter', order: 'sort', limit: 'sort', group: 'agg', having: 'agg' };
/** a lesson's monster: the line by its place in the chapter (neighbours differ), the tier by the place too */
export function monOfLesson(key) {
  if (PD_BY_KEY[key]) { const i = PD_LESSONS.findIndex(l => l.key === key); return { fam: 'py', line: i % 3, tier: thirds(i, PD_LESSONS.length) }; }
  const l = LESSON_BY_KEY[key]; if (!l) return null;
  const list = LESSONS.filter(x => x.ch === l.ch), i = list.findIndex(x => x.key === key);
  return { fam: famOfCh(l.ch), line: i % 3, tier: thirds(i, list.length) };
}
/** the monster of an item: { id, fam, line, tier } or { id: 'guide' } (a document) or null.
 *  ruTier: a rank-test ladder's tier the student is on (0–2; it grows up the ladder) */
export function monOf(it, { ruTier = 0 } = {}) {
  if (!it || !it.type) return null;
  if (it.type === 'read') return { id: MON_GUIDE_ID };
  const line = hash(it.id || it.ref || it.type) % 3;
  let m = null;
  switch (it.type) {
    case 'rank': { const t = rankParse(it.ref); if (t) m = { fam: famOfCh(t.ch), line, tier: RK_TIERS.indexOf(t.tier) + 1 }; break; }
    case 'rankup': m = { fam: famOfCh(it.ref), line, tier: Math.min(3, Math.max(1, ruTier + 1)) }; break;
    case 'lecture': case 'drill': case 'practice': case 'py': m = monOfLesson(it.ref); break;
    case 'basics': { const b = BASIC_BY_KEY[it.ref]; m = b && b.lesson ? monOfLesson(b.lesson) : { fam: 'basics', line, tier: 1 }; break; }
    case 'clauses': m = { fam: CLAUSE_CH[it.ref] || 'mix', line, tier: it.ref === 'all' ? 3 : 2 }; break;
    case 'table': m = { fam: 'mix', line, tier: 1 }; break;
    case 'check': { const n = +it.n || 0; m = { fam: 'mix', line, tier: n <= 5 ? 1 : n <= 10 ? 2 : 3 }; break; }
    case 'level': m = { fam: 'mix', line, tier: 2 }; break;
    case 'skill': m = { fam: 'mix', line, tier: 3 }; break;
    case 'paper': m = { fam: 'mix', line, tier: 3 }; break;
    case 'hr': m = { fam: 'mix', line, tier: it.ref === 'mock' ? 3 : 2 }; break;
    case 'pz': { const lv = +it.ref || 1; m = { fam: 'mix', line, tier: lv <= 2 ? 1 : lv === 3 ? 2 : 3 }; break; }
    case 'hero': { const g = heroGoalParse(it.ref); if (!g) break;
      if (g.kind === 'avatar') return { id: MON_GUIDE_ID };
      if (g.kind === 'region') m = { fam: famOfCh(g.ch), line, tier: 3 };
      else if (g.kind === 'weapon') m = { fam: famOfCh(g.ch), line, tier: Math.min(3, Math.max(1, +g.form || 1)) };
      else m = { fam: 'mix', line, tier: (+g.n || 0) <= 8 ? 1 : (+g.n || 0) <= 16 ? 2 : 3 };
      break; }
    default: m = null;
  }
  if (!m) return null;
  if ([1, 2, 3].includes(+it.mon) && it.type !== 'rankup') m.tier = +it.mon;   // the teacher's choice
  return Object.assign(m, { id: `${m.fam}.${m.line}.${m.tier}` });
}
/** the stars of a tier */
export const monStars = tier => '★'.repeat(tier) + '☆'.repeat(MON_TIERS - tier);

/* ---------- the book ---------- */
/** add the monsters of done items to progress.dex; returns the ids met for the first time */
export function dexAdd(progress, ids, at = Date.now()) {
  const d = progress.dex = progress.dex && typeof progress.dex === 'object' ? progress.dex : {}, out = [];
  ids.forEach(id => { if (monParse(id) && !d[id]) { d[id] = at; out.push(id); } });
  return out;
}
export const dexHas = (progress, id) => !!(progress && progress.dex && progress.dex[id]);
export const dexCount = progress => MON_IDS.filter(id => dexHas(progress, id)).length;
