/* =========================================================
 * hero.js — the adventure (冒険): a pixel avatar, a level, weapons, trophies and titles.
 * Nothing here is earned by playing more: everything comes from what the student can do.
 *   weapons       the rank tests: one kind of weapon for each of the 8 subjects, growing two ways
 *                   (B or better without passes, the same as 段階アップ):
 *                   the form (種類) = the tier passed: 初級 → 短剣, 中級 → 剣, 上級 → 大剣 (each kind its own 3),
 *                   the material (素材) = the best rank in that tier: B 鉄, A はがね, S ミスリル, SS 伝説
 *   Lv (0–24)     every form won (8 subjects × 3 tiers): the bosses beaten
 *   quests        the HackerRank and paiza practice; the HackerRank mock test is the boss
 *   battles       the quiz battles taken part in, won, and MVP (from the class log)
 *   trophies      milestones of the above, in 4 groups; titles are chosen by the student from the ones earned
 * Looks only: nothing changes how a problem is checked.
 * Pure functions (check.mjs tests them); the screens are in hero-ui.js.
 * ========================================================= */
import { RK_CHAPTERS, RK_TIERS, rankKey, RK_RANKS } from './rank.js';
import { HR_PROBLEMS, HR_AREAS } from './hr.js';
import { PZ_LEVELS, pzCleared, pzReached } from './pz.js';
import { LESSONS } from './lessons.js';
import { lvOfProgress } from './xp.js';   // xp.js imports this file too: only functions cross at load time

/* ---------- the avatar: 16 × 16 dots, a palette of 16 (0 = no colour), saved as 256 hex digits ---------- */
export const AV = 16;
export const PALETTE = ['', '#1b1b25', '#ffffff', '#ffe0bd', '#e8b48a', '#a0663f', '#e23b3b', '#f08a24', '#f6d23c', '#5cc25a', '#2f7a43', '#7fd3f5', '#3463d6', '#8a4fd1', '#7a4a26', '#9aa0a8',
  // special colours (g–n), unlocked by trophies: gold, silver, pink, mint, night, lava, crystal, rainbow
  '#ffc61a', '#dfe5ee', '#ff7eb6', '#6ff0c6', '#232a63', '#ff4d1a', '#b9f3ff', 'url(#av-rb)'];
export const COLOR_NEED = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 3, 5, 7, 9, 11, 13, 15];   // trophies needed
const LETTER = { '.': 0, k: 1, w: 2, s: 3, t: 4, d: 5, r: 6, o: 7, y: 8, g: 9, G: 10, c: 11, b: 12, p: 13, n: 14, a: 15 };
const grid = rows => rows.map(r => [...r].map(ch => (LETTER[ch] || 0).toString(16)).join('')).join('');
/** starting points (all original) */
export const AV_TEMPLATES = {
  knight: grid([
    '................', '.....kkkkkk.....', '....knnnnnnk....', '...knnnnnnnnk...', '...knssssssnk...', '...ksksssskskk..',
    '...kssssssssk...', '....ksssrssk....', '.....kssssk.....', '...kkbbbbbbkk...', '..kabbyybbbbak..', '..ksbbbbbbbbsk..',
    '..ksbbbbbbbbsk..', '...knnnnnnnnk...', '....kbbk.kbbk...', '....kkkk.kkkk...']),
  mage: grid([
    '.......kk.......', '......kppk......', '.....kpppk......', '....kppppppk....', '...kppppppppk...', '..kkkkkkkkkkkk..',
    '....kssssssk....', '....ksksssksk...', '....kssssssk....', '.....kswwsk.....', '....kpwwwwpk....', '...kpppwwpppk...',
    '..kspppppppppsk.', '...kppppppppk...', '...kppppppppk...', '....kkkkkkkk....']),
  fighter: grid([
    '................', '.....kkkkkk.....', '....kkkkkkkk....', '...kkkkkkkkkk...', '...krrrrrrrrk...', '...ksksssskskk..',
    '...kssssssssk...', '....kssttssk....', '.....kssssk.....', '...kkooooookk...', '..ksooookooosk..', '..ksoooooooosk..',
    '...kookkkkook...', '...koooooooook..', '....kssk.kssk...', '....kkkk.kkkk...']),
  ranger: grid([
    '................', '.....kGGGGk.....', '....kGggggGk....', '...kGggggggGk...', '...kGsssssgGk...', '...kGkssskgGk...',
    '...kGssssssGk...', '....kssttssk....', '...kGGssssGGk...', '..kGggggggggGk..', '..ksggnnggggsk..', '..ksgggggggggk..',
    '...knnnnnnnnk...', '...kggggggggk...', '....knnk.knnk...', '....kkkk.kkkk...'])
};
export const AV_EMPTY = '0'.repeat(AV * AV);
/* A drawing is 256 cells (left to right, top to bottom). A cell is '' (no colour), 'rrggbb' (any colour)
 * or a letter g–n (a special colour, unlocked by trophies: it shines). Saved as text:
 *   new:    "2:" + the colours, comma-separated + ":" + 256 characters (0 = none, 1… = the n-th colour)
 *   older:  256 base-36 digits 0–n (the first 24-colour palette) — still read. */
export const SPECIAL = {   // letter: [name in CSV, light, middle, dark]
  g: ['gold', '#fff3b0', '#ffc61a', '#a87200'], h: ['silver', '#ffffff', '#c9d1dc', '#7d8796'], i: ['pink', '#ffd6ea', '#ff7eb6', '#c2336f'],
  j: ['mint', '#d9fff2', '#6ff0c6', '#1fa37a'], k: ['night', '#5b66d1', '#232a63', '#090c2a'], l: ['lava', '#ffe066', '#ff4d1a', '#7a1200'],
  m: ['crystal', '#ffffff', '#b9f3ff', '#4fa6d9'], n: ['rainbow']
};
export const SPECIAL_NEED = { g: 1, h: 3, i: 5, j: 7, k: 9, l: 11, m: 13, n: 15 };   // trophies needed (= COLOR_NEED)
const RB_STOPS = ['#ff4d4d', '#ffd23c', '#4dd67a', '#4d8cff', '#b45cff'];
/** CSS for a cell (editor, swatches) */
export function avCss(c) {
  if (!c) return '';
  if (c === 'n') return `linear-gradient(135deg,${RB_STOPS.join(',')})`;
  if (SPECIAL[c]) { const [, l, m, d] = SPECIAL[c]; return `linear-gradient(135deg,${m} 0%,${l} 35%,${m} 55%,${d} 100%)`; }
  return '#' + c;
}
const specialDefs = used => used.map(c => c === 'n'
  ? `<linearGradient id="av-n" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="16" y2="16">${RB_STOPS.map((x, i) => `<stop offset="${i / (RB_STOPS.length - 1)}" stop-color="${x}"/>`).join('')}</linearGradient>`
  : (([, l, m, d]) => `<linearGradient id="av-${c}" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="8" y2="8" spreadMethod="reflect"><stop offset="0" stop-color="${d}"/><stop offset=".45" stop-color="${m}"/><stop offset=".6" stop-color="${l}"/><stop offset=".75" stop-color="${m}"/><stop offset="1" stop-color="${d}"/></linearGradient>`)(SPECIAL[c])).join('');
const ALPH = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ-_';
export const AV_MAX_COLORS = 63;
const V2 = /^2:([0-9a-n,]*):([0-9a-zA-Z_-]{256})$/;
const cellsCache = new Map();
/** the 256 cells of a saved drawing, or null if it is not one */
export function avCells(s) {
  if (typeof s !== 'string') return null;
  if (cellsCache.has(s)) return cellsCache.get(s);
  let out = null;
  if (/^[0-9a-n]{256}$/.test(s)) out = [...s].map(ch => { const i = parseInt(ch, 36); return i === 0 ? '' : i >= 16 ? ch : PALETTE[i].slice(1); });
  else {
    const m = V2.exec(s);
    if (m) {
      const cols = m[1] ? m[1].split(',') : [];
      if (cols.length <= AV_MAX_COLORS && cols.every(c => /^[0-9a-f]{6}$/.test(c) || (c.length === 1 && SPECIAL[c]))) {
        const cs = [...m[2]].map(ch => { const i = ALPH.indexOf(ch); return i === 0 ? '' : cols[i - 1]; });
        if (!cs.includes(undefined)) out = cs;
      }
    }
  }
  if (cellsCache.size > 400) cellsCache.clear();
  cellsCache.set(s, out);
  return out;
}
export const avOk = s => !!avCells(s);
const rgbOf = h => [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
const dist = (a, b) => { const x = rgbOf(a), y = rgbOf(b); return (x[0] - y[0]) ** 2 * 2 + (x[1] - y[1]) ** 2 * 4 + (x[2] - y[2]) ** 2 * 3; };
/** at most max colours: the two closest colours are joined (the rarer one becomes the commoner one) until it fits */
export function avReduce(cells, max = AV_MAX_COLORS) {
  let cs = cells.slice();
  const from = new Set(cs.filter(Boolean)).size;
  for (;;) {
    const count = new Map(); cs.forEach(c => { if (c) count.set(c, (count.get(c) || 0) + 1); });
    if (count.size <= max) break;
    const hex = [...count.keys()].filter(c => c.length === 6);
    let best = null;
    for (let i = 0; i < hex.length; i++) for (let j = i + 1; j < hex.length; j++) { const d = dist(hex[i], hex[j]); if (!best || d < best[0]) best = [d, hex[i], hex[j]]; }
    if (!best) break;
    const [, a, b] = best, keep = count.get(a) >= count.get(b) ? a : b, drop = keep === a ? b : a;
    cs = cs.map(c => (c === drop ? keep : c));
  }
  return { cells: cs, from, to: new Set(cs.filter(Boolean)).size };
}
/** the cells → the saved text */
export function avEncode(cells) {
  const cs = avReduce(cells).cells, cols = [...new Set(cs.filter(Boolean))];
  return `2:${cols.join(',')}:${cs.map(c => (c ? ALPH[cols.indexOf(c) + 1] : '0')).join('')}`;
}
/** the avatar as an SVG (runs of one colour become one rectangle) */
const svgCache = new Map();
export function avatarSVG(a, size = 32, label = '') {
  const cs = (Array.isArray(a) && a.length === AV * AV ? a : avCells(a)) || avCells(AV_TEMPLATES.knight), key = Array.isArray(a) ? cs.join(',') : String(a);   // cells (the editor) or a saved drawing
  let body = svgCache.get(key);
  if (!body) {
    const out = [], used = new Set();
    for (let y = 0; y < AV; y++) {
      let x = 0;
      while (x < AV) {
        const c = cs[y * AV + x]; let w = 1;
        while (x + w < AV && cs[y * AV + x + w] === c) w++;
        if (c) { if (SPECIAL[c]) used.add(c); out.push(`<rect x="${x}" y="${y}" width="${w}" height="1" fill="${SPECIAL[c] ? `url(#av-${c})` : '#' + c}"/>`); }
        x += w;
      }
    }
    body = (used.size ? `<defs>${specialDefs([...used])}</defs>` : '') + out.join('');
    if (svgCache.size > 400) svgCache.clear();
    svgCache.set(key, body);
  }
  return `<svg class="av" viewBox="0 0 16 16" width="${size}" height="${size}" style="width:${size}px;height:${size}px" shape-rendering="crispEdges" role="img" aria-label="${label}">${body}</svg>`;
}
/** flood fill from (x, y) with colour c (cells in, cells out) */
export function avFill(cells, x, y, c) {
  const a = cells.slice(), from = a[y * AV + x];
  if (from === c) return a;
  const st = [[x, y]];
  while (st.length) {
    const [px, py] = st.pop();
    if (px < 0 || py < 0 || px >= AV || py >= AV || a[py * AV + px] !== from) continue;
    a[py * AV + px] = c; st.push([px + 1, py], [px - 1, py], [px, py + 1], [px, py - 1]);
  }
  return a;
}

/* ---------- CSV: 16 lines × 16 values (#RRGGBB, - = no colour, or a special colour's name) ---------- */
const NAME_TO = Object.fromEntries(Object.entries(SPECIAL).map(([k, v]) => [v[0], k]));
export const specialName = c => SPECIAL[c][0];
export function avToCSV(cells) {
  const cs = avCells(cells) || cells;
  return Array.from({ length: AV }, (_, y) => cs.slice(y * AV, y * AV + AV).map(c => (!c ? '-' : SPECIAL[c] ? SPECIAL[c][0] : '#' + c.toUpperCase())).join(',')).join('\n');
}
const EMPTY_WORDS = new Set(['', '-', '--', '.', '_', 'transparent', 'none', 'null', 'empty', 'clear', 'nan']);
/** one value → '' | 'rrggbb' | a special letter | undefined (not a colour) */
function cellOf(v) {
  const t = v.trim().replace(/^["'`]+|["'`]+$/g, '').trim().toLowerCase();
  if (EMPTY_WORDS.has(t)) return '';
  let m = /^(?:#|0x)?([0-9a-f]{6})([0-9a-f]{2})?$/.exec(t);
  if (m) return m[2] === '00' ? '' : m[1];
  m = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(t);
  if (m) return m[1] + m[1] + m[2] + m[2] + m[3] + m[3];
  if (NAME_TO[t]) return NAME_TO[t];
  return undefined;
}
/** what the AI wrote → { cells, colored, rows, cols, bad, lock, colors } or null (nothing that looks like the grid).
 *  open(letter) = may this special colour be used; a locked one becomes its middle colour. */
export function avFromCSV(text, open = () => true) {
  const src = String(text || '').normalize('NFKC').replace(/```[a-z]*/gi, '\n');
  const rows = [];
  for (let line of src.split(/\r?\n/)) {
    line = line.trim().replace(/^\|+|\|+$/g, '');
    if (!line) continue;
    let parts = line.split(/[,\t;|]/);
    if (parts.length === 1) parts = line.split(/\s+/);
    if (parts.length < 4) continue;
    let vals = parts.map(cellOf);
    if (vals.length > AV && vals[0] === undefined) vals = vals.slice(1);   // a row number in front
    const ok = vals.filter(v => v !== undefined).length, real = vals.filter(v => v).length;
    if (ok / vals.length < 0.6 || (!real && !parts.some(p => /^\s*-\s*$/.test(p)))) continue;
    rows.push(vals);
  }
  if (!rows.length) return null;
  const res = { rows: rows.length, cols: 0, bad: 0, lock: 0 };
  const cells = [];
  for (let y = 0; y < AV; y++) {
    const r = rows[y] || [];
    if (y < rows.length && r.length !== AV) res.cols++;
    for (let x = 0; x < AV; x++) {
      let v = r[x];
      if (v === undefined) { if (x < r.length) res.bad++; v = ''; }
      if (v && SPECIAL[v] && !open(v)) { res.lock++; v = v === 'n' ? 'ff4d4d' : SPECIAL[v][2].slice(1); }
      cells.push(v);
    }
  }
  const red = avReduce(cells);
  return Object.assign(res, { cells: red.cells, colored: red.cells.filter(Boolean).length, colors: red.from > red.to ? red.to : 0 });
}

/* ---------- weapons: one kind for each rank-test subject; the form by the tier, the material by the rank ---------- */
export const WEAPON_OF = { basics: 'sword', filter: 'shield', sort: 'bow', change: 'hammer', agg: 'axe', func: 'staff', sub: 'boomerang', join: 'whip' };
export const SYNTAX_OF = { basics: 'SELECT', filter: 'WHERE', sort: 'ORDER BY', change: 'UPDATE', agg: 'GROUP BY', func: 'CASE', sub: 'WITH', join: 'JOIN' };
export const MAT_COLOR = ['#c9ccd1', '#9fa9b5', '#5ab0e6', '#5fd3b8', '#f2c230'];   // none, 鉄, はがね, ミスリル, 伝説
export const MAT_RANKS = ['B', 'A', 'S', 'SS'];   // the rank that gives material 1–4
export const W_FORMS = 3;
const B_RANK = RK_RANKS.indexOf('B');
/** the best rank (index) of a test without passes: a result with passes is not complete, so it gives nothing */
const topNoPass = (rank, ch, t) => { const r = (rank || {})[rankKey(ch, t)]; return Math.max(-1, ...((r && r.hist) || []).filter(h => h && !h.pass).map(h => RK_RANKS.indexOf(h.r))); };
/** the material (0–4) of one test: 0 = not passed yet, then B / A / S / SS */
export const matOf = (rank, ch, tier) => { const r = topNoPass(rank, ch, tier); return r < B_RANK ? 0 : Math.min(4, r - B_RANK + 1); };
/** a subject's weapons: mats = the material of each form (one per tier), form = the highest one won (0–3), mat = its material */
export function weaponOf(rank, ch) {
  const mats = RK_TIERS.map(t => matOf(rank, ch, t)), form = mats.reduce((f, m, i) => (m ? i + 1 : f), 0);
  return { mats, form, mat: form ? mats[form - 1] : 0 };
}
export const weapons = rank => Object.fromEntries(RK_CHAPTERS.map(ch => [ch, weaponOf(rank, ch)]));
/** attack (shown to the student only): the form counts most, so any bigger form beats every material of a smaller one */
export const ATK = [[10, 12, 15, 20], [25, 30, 38, 50], [60, 72, 90, 120]];
export const atkOf = w => (w && w.form && w.mat ? ATK[w.form - 1][w.mat - 1] : 0);
/** the two ways up from a weapon: { mat: a better material (the same tier, the next rank), form: the next form (the next tier, B) } */
export function weaponNext(w) {
  return { mat: w.form && w.mat < 4 ? { tier: RK_TIERS[w.form - 1], rank: MAT_RANKS[w.mat], form: w.form, m: w.mat + 1 } : null,
    form: w.form < W_FORMS ? { tier: RK_TIERS[w.form], rank: 'B', form: w.form + 1, m: 1 } : null };
}
/** the 24 digits the class sees (3 per subject: the material of each form) and back */
export const weaponsCode = w => RK_CHAPTERS.map(ch => w[ch].mats.join('')).join('');
export function weaponsFromCode(code) {
  const d = typeof code === 'string' && /^[0-4]{24}$/.test(code) ? code : '0'.repeat(24);
  return Object.fromEntries(RK_CHAPTERS.map((ch, i) => { const mats = [0, 1, 2].map(j => +d[i * 3 + j]), form = mats.reduce((f, m, k) => (m ? k + 1 : f), 0); return [ch, { mats, form, mat: form ? mats[form - 1] : 0 }]; }));
}
/** the one-step grade (0–4) that apps before the two ways read (members.hero.w, 8 digits), and its weapons */
const legacyGrade = w => (w.mats[2] >= 3 ? 4 : w.mats[2] ? 3 : w.mats[1] ? 2 : w.mats[0] ? 1 : 0);
const LEGACY_MATS = ['000', '100', '110', '111', '113'];

/* the weapons' pictures: 12 × 12, three forms of each kind; M = the material, H = handle, D = outline, G = gem */
const ICON = {
  sword: [
    ['............', '............', '............', '............', '.......DD...', '......DMD...', '.....DMD....', '..D.DMD.....', '...DMD......', '...GD.......', '..HDGD......', '.HH..D......'],
    ['..........DD', '.........DMD', '........DMD.', '.......DMD..', '......DMD...', '.....DMD....', '..D.DMD.....', '...DMD......', '...GD.......', '..HDGD......', '.HH..D......', 'HH..........'],
    ['.........DDD', '........DMMD', '.......DMMD.', '......DMMD..', '.....DMMD...', '....DMMD....', '.D.DMMD.....', '.DDMMD......', '..DMD.......', '.HDDGD......', 'HH...D......', 'H...........']],
  shield: [
    ['............', '............', '....DDDD....', '...DMMMMD...', '..DMMMMMMD..', '..DMMGGMMD..', '..DMMGGMMD..', '..DMMMMMMD..', '...DMMMMD...', '....DDDD....', '............', '............'],
    ['..DDDDDDDD..', '.DMMMMMMMMD.', '.DMMMGGMMMD.', '.DMMGGGGMMD.', '.DMMMGGMMMD.', '.DMMMMMMMMD.', '.DMMMMMMMMD.', '..DMMMMMMD..', '..DMMMMMMD..', '...DMMMMD...', '....DMMD....', '.....DD.....'],
    ['.DDDDDDDDDD.', '.DMMMMMMMMD.', '.DMHHHHHHMD.', '.DMHMMMMHMD.', '.DMHMGGMHMD.', '.DMHMGGMHMD.', '.DMHMMMMHMD.', '.DMHMMMMHMD.', '.DMHHHHHHMD.', '.DMMMMMMMMD.', '.DMMMMMMMMD.', '.DDDDDDDDDD.']],
  bow: [
    ['............', '............', '.....DD.....', '....DMH.....', '...DM.H.....', '...DM..DDDG.', '...DM..DDDG.', '...DM.H.....', '....DMH.....', '.....DD.....', '............', '............'],
    ['....DD......', '...DMH......', '..DM.H......', '..DM..H.....', '.DM...H.....', '.DM....DDDDG', '.DM....DDDDG', '.DM...H.....', '..DM..H.....', '..DM.H......', '...DMH......', '....DD......'],
    ['...DDD......', '..DMMH......', '.DMM.H......', '.DMM..H.....', 'DMM...H.....', 'DMM....DDDDG', 'DMM....DDDDG', 'DMM...H.....', '.DMM..H.....', '.DMM.H......', '..DMMH......', '...DDD......']],
  hammer: [
    ['............', '............', '...DDDDD....', '...DMMMD....', '...DMMMD....', '...DDHDD....', '.....H......', '.....H......', '.....H......', '....GHG.....', '.....D......', '............'],
    ['.DDDDDDDD...', '.DMMMMMMD...', '.DMMMMMMD...', '.DMMMMMMD...', '.DDDDHDDD...', '.....H......', '.....H......', '.....H......', '.....H......', '.....H......', '....GHG.....', '.....D......'],
    ['DDDDDDDDDDD.', 'DMMMMMMMMMD.', 'DMMGMMMGMMD.', 'DMMMMMMMMMD.', 'DMMMMMMMMMD.', 'DDDDDHDDDDD.', '.....H......', '.....H......', '.....H......', '.....H......', '....GHG.....', '.....D......']],
  axe: [
    ['............', '............', '....DDD.....', '...DMMMD....', '...DMMMDH...', '....DMDH....', '.....DH.....', '......H.....', '.....H......', '....H.......', '...G........', '............'],
    ['....DDD.....', '...DMMMD....', '..DMMMMMD...', '..DMMMMMDH..', '..DMMMMMDH..', '...DMMMDH...', '....DDDH....', '.......H....', '......H.....', '.....H......', '....H.......', '...G........'],
    ['.DDD....DDD.', 'DMMMD..DMMMD', 'DMMMMDDMMMMD', 'DMMMMMHMMMMD', 'DMMMMDHDMMMD', '.DMMD.H.DMD.', '..DD..H..D..', '......H.....', '......H.....', '......H.....', '.....GHG....', '......D.....']],
  staff: [
    ['............', '............', '............', '.....DD.....', '....DMMD....', '....DMMD....', '.....DD.....', '.....HH.....', '.....HH.....', '.....HH.....', '.....DD.....', '............'],
    ['....DGGD....', '...DGMMGD...', '...DGMMGD...', '....DGGD....', '.....HH.....', '.....HH.....', '.....HH.....', '.....HH.....', '.....HH.....', '.....HH.....', '.....HH.....', '.....DD.....'],
    ['...DGGGGD...', '..DGMMMMGD..', '.DGMMMMMMGD.', '.DGMMMMMMGD.', '..DGMMMMGD..', '...DGHHGD...', '.....HH.....', '.....HH.....', '.....HH.....', '.....HH.....', '.....HH.....', '.....DD.....']],
  boomerang: [
    ['............', '............', '..DDD.......', '..DMMD......', '...DMMD.....', '....DMMDDD..', '.....DMMMD..', '......DGMD..', '.......DD...', '............', '............', '............'],
    ['DDDD........', 'DMMMD.......', 'DMMMMD......', '.DMMMMD.....', '..DMMMMD....', '...DMMMMDDDD', '....DMMMMMMD', '.....DMMMMMD', '......DGGMMD', '.......DDDD.', '............', '............'],
    ['DDDDD.......', 'DMMMMD......', 'DMMMMMD.....', 'DMMMMMMD....', '.DMMMMMMD...', '..DMMMMMMDDD', '...DMMMMMMMD', '....DMMMMMMD', '.....DMMMMMD', '......DGGMMD', '.......DGGMD', '........DDDD']],
  whip: [
    ['............', '............', 'HHH.........', 'HGH.........', 'HHH.........', '..DM........', '...MM.......', '....M..MM...', '.....MM..M..', '.........M..', '........M...', '............'],
    ['HHH.........', 'HGH.........', 'HHH.........', '..DM........', '...MM.......', '....M...MM..', '....M..M..M.', '.....MM...M.', '..........M.', '.........M..', '.......MM...', '......M.....'],
    ['HHH.........', 'HGH.........', 'HHH.........', '..DM........', '...MD.......', '....M..MDM..', '....D.M...D.', '.....MD...M.', '..........D.', '.....DM..M..', '....M..DM...', '...DM.......']]
};
/** a weapon as a picture: the kind, its form (1–3; 0 = not won, drawn grey as the first form) and material (1–4) */
export function weaponSVG(kind, form, mat, size = 36) {
  const on = form > 0 && mat > 0, m = (ICON[kind] || ICON.sword)[Math.max(1, Math.min(W_FORMS, form || 1)) - 1], out = [];
  const col = { M: MAT_COLOR[on ? mat : 0], H: on ? '#7a4a26' : '#c9ccd1', D: on ? '#1b1b25' : '#c9ccd1', G: on ? (mat >= 4 ? '#e23b3b' : '#f6d23c') : '#c9ccd1' };
  m.forEach((row, y) => [...row].forEach((ch, x) => { if (col[ch]) out.push(`<rect x="${x}" y="${y}" width="1" height="1" fill="${col[ch]}"/>`); }));
  return `<svg class="wp f${on ? form : 0} m${on ? mat : 0}" viewBox="0 0 12 12" width="${size}" height="${size}" style="width:${size}px;height:${size}px" shape-rendering="crispEdges" aria-hidden="true">${out.join('')}</svg>`;
}

/* ---------- quests (HackerRank, paiza) ---------- */
const HR_PRACTICE = HR_PROBLEMS.filter(p => !p.mock && !p.ex);
export function quests(progress) {
  const hr = progress.hr || {}, ok = new Set(hr.ok || []), pz = (progress.pz || {}).ok || [];
  const areas = Object.fromEntries(HR_AREAS.map(a => { const ps = HR_PRACTICE.filter(p => p.area === a); return [a, { n: ps.filter(p => ok.has(p.id)).length, m: ps.length }]; }));
  const mocks = hr.mock || [];
  return { areas, hrN: HR_PRACTICE.filter(p => ok.has(p.id)).length, hrM: HR_PRACTICE.length, mockBest: mocks.length ? Math.max(...mocks.map(m => m.pts || 0)) : null, mockN: mocks.length,
    pzLv: pzReached(pz), pzCleared: PZ_LEVELS.filter(lv => pzCleared(pz, lv)), pzN: pz.length };
}

/* ---------- the whole hero, worked out from the progress ---------- */
export const FORMS_TOP = RK_CHAPTERS.length * W_FORMS;   // 24: every form of every subject
/* 段階4 (ADR 0022): the Lv is the XP's (xp.js, 1–50) — the weapons stay the rank tests' prizes */
export const LV_TOP = 50;
export const LV_MARKS = [10, 25, LV_TOP];   // bronze, silver, gold (trophies, the frame, titles)
/** the regions of the lessons' map (map.js): a region is conquered when its lessons are all cleared and its boss
 *  (the subject's rank test, B or better in 初級) is beaten; the data-analysis region has no boss */
export const MAP_CHAPTERS = ['basics', 'filter', 'sort', 'change', 'agg', 'func', 'sub', 'join', 'analysis'];
const KEYS_OF = {}; LESSONS.forEach(l => { (KEYS_OF[l.ch] = KEYS_OF[l.ch] || []).push(l.key); });
export const conqueredOf = (progress, w) => MAP_CHAPTERS.filter(ch => (KEYS_OF[ch] || []).length > 0 && KEYS_OF[ch].every(k => ((progress.lessons || {})[k] || {}).done) && (!w[ch] || w[ch].form > 0)).length;
/* ---------- goals a teacher sends (配信「冒険の課題」): how far the student is, from the progress itself ----------
 *   region:<ch>        conquer a region (its lessons cleared, its boss beaten)
 *   weapon:<ch>:<1–3>  that subject's weapon in this form or bigger (its tier passed)
 *   lv:<n>             reach level n
 *   avatar             draw your own avatar (not one of the ready-made ones) */
export const HERO_GOAL_LVS = [5, 10, 15, 20, 30, 40, 50];
export const heroGoalRefs = () => [...MAP_CHAPTERS.map(ch => 'region:' + ch), ...RK_CHAPTERS.flatMap(ch => [1, 2, 3].map(f => `weapon:${ch}:${f}`)), ...HERO_GOAL_LVS.map(n => 'lv:' + n), 'avatar'];
export function heroGoalParse(ref) {
  const s = String(ref || ''); let m;
  if ((m = /^region:([a-z]+)$/.exec(s)) && MAP_CHAPTERS.includes(m[1])) return { kind: 'region', ch: m[1] };
  if ((m = /^weapon:([a-z]+):([123])$/.exec(s)) && RK_CHAPTERS.includes(m[1])) return { kind: 'weapon', ch: m[1], form: +m[2] };
  if ((m = /^lv:(\d{1,2})$/.exec(s)) && +m[1] >= 1 && +m[1] <= LV_TOP) return { kind: 'lv', n: +m[1] };
  if (s === 'avatar') return { kind: 'avatar' };
  return null;
}
/** → { n, m } (done when n ≥ m), or null for a goal this app does not know */
export function heroGoal(ref, progress) {
  const g = heroGoalParse(ref); if (!g) return null;
  const w = weapons(progress.rank), done = k => !!((progress.lessons || {})[k] || {}).done;
  if (g.kind === 'region') { const keys = KEYS_OF[g.ch] || [], boss = w[g.ch]; return { n: keys.filter(done).length + (boss && boss.form > 0 ? 1 : 0), m: keys.length + (boss ? 1 : 0) }; }
  if (g.kind === 'weapon') return { n: Math.min(w[g.ch].form, g.form), m: g.form };
  if (g.kind === 'lv') return { n: Math.min(RK_CHAPTERS.reduce((n, ch) => n + w[ch].form, 0), g.n), m: g.n };
  const a = (progress.hero || {}).a;
  return { n: avOk(a) && !Object.values(AV_TEMPLATES).includes(a) ? 1 : 0, m: 1 };
}
/** the battles taken part in (progress.qbAch, from the class log): how many, won (1st), MVP */
export const battlesOf = progress => { const a = progress.qbAch || {}, n = k => (Array.isArray(a[k]) ? a[k].length : 0); return { joined: n('joined'), top: n('top'), mvp: n('mvp') }; };
/* ---------- 段階4-3 仲間モンスター (ADR 0026): a boss beaten in a ボス戦 comes along, small ---------- */
export const PAL_RE = /^(dragon|maou|d\.[a-z]+|c\.[a-z]+\.\d|t\.[a-z]+)$/;   // a boss look (raid.js RAID_SKINS)
/** the bosses beaten (progress.dexBoss), the latest first */
export const palList = progress => Object.entries((progress && progress.dexBoss) || {}).filter(([s, at]) => PAL_RE.test(s) && Number.isFinite(+at)).sort((a, b) => b[1] - a[1]).map(([s]) => s);
/** the one that comes along: the one chosen (progress.hero.pal), 'none' for nobody, else the latest beaten */
export function palOf(progress) {
  const l = palList(progress), me = (progress && progress.hero) || {};
  if (me.pal === 'none') return null;
  return l.includes(me.pal) ? me.pal : l[0] || null;
}
export function heroOf(progress) {
  const w = weapons(progress.rank), q = quests(progress), bt = battlesOf(progress);
  const x = lvOfProgress(progress);
  return { lv: x.lv, xp: x, sky: skyIdsOf(progress), pals: palList(progress), pal: palOf(progress), forms: RK_CHAPTERS.reduce((n, ch) => n + w[ch].form, 0), w, q, bt, atk: RK_CHAPTERS.reduce((n, ch) => n + atkOf(w[ch]), 0), map: conqueredOf(progress, w) };
}
const ws = h => Object.values(h.w);
/** trophies: [id, tier (1 bronze, 2 silver, 3 gold), group, earned?] — the groups: grow (Lv), weapon, quest, battle */
export const TROPHY_GROUPS = ['grow', 'weapon', 'quest', 'battle'];
export const TROPHIES = [
  ['lv8', 1, 'grow', h => h.lv >= LV_MARKS[0]],   // the ids stay (what was seen); Lv 10 · 25 · 50
  ['lv16', 2, 'grow', h => h.lv >= LV_MARKS[1]],
  ['lvMax', 3, 'grow', h => h.lv >= LV_TOP],
  ['map1', 1, 'grow', h => h.map >= 1],
  ['map4', 2, 'grow', h => h.map >= 4],
  ['mapAll', 3, 'grow', h => h.map >= MAP_CHAPTERS.length],
  ['firstWeapon', 1, 'weapon', h => ws(h).some(w => w.form >= 1)],
  ['firstMid', 1, 'weapon', h => ws(h).some(w => w.form >= 2)],
  ['allWeapons', 2, 'weapon', h => ws(h).every(w => w.form >= 1)],
  ['firstGreat', 2, 'weapon', h => ws(h).some(w => w.form >= 3)],
  ['firstMythril', 2, 'weapon', h => ws(h).some(w => w.mats.some(m => m >= 3))],
  ['allMid', 2, 'weapon', h => ws(h).every(w => w.form >= 2)],
  ['allGreat', 3, 'weapon', h => ws(h).every(w => w.form >= 3)],
  ['firstLegend', 3, 'weapon', h => ws(h).some(w => w.mats.some(m => m >= 4))],
  ['allLegend', 3, 'weapon', h => ws(h).every(w => w.mats[2] >= 4)],
  ['firstQuest', 1, 'quest', h => h.q.hrN + h.q.pzN > 0],
  ['hr_sel', 2, 'quest', h => h.q.areas.sel.n >= h.q.areas.sel.m],
  ['hr_rel', 2, 'quest', h => h.q.areas.rel.n >= h.q.areas.rel.m],
  ['hr_agg', 2, 'quest', h => h.q.areas.agg.n >= h.q.areas.agg.m],
  ['boss', 2, 'quest', h => h.q.mockBest !== null && h.q.mockBest >= 2],
  ['bossPerfect', 3, 'quest', h => h.q.mockBest === 4],
  ...PZ_LEVELS.map(lv => [`pz${lv}`, lv <= 2 ? 1 : lv <= 4 ? 2 : 3, 'quest', h => h.q.pzCleared.includes(lv)]),
  ['qbJoin', 1, 'battle', h => h.bt.joined >= 1],
  ['qbVeteran', 2, 'battle', h => h.bt.joined >= 5],
  ['qbTop', 2, 'battle', h => h.bt.top >= 1],
  ['qbMvp', 2, 'battle', h => h.bt.mvp >= 1]
];
export const trophiesOf = h => TROPHIES.filter(([, , , ok]) => ok(h)).map(([id]) => id);
/** titles the student can choose: { id, key, vars } — 'novice' always */
export function titlesOf(h) {
  const out = [{ id: 'novice', key: 'hero.t.novice' }];
  if (h.lv >= LV_MARKS[0]) out.push({ id: 'lv3', key: 'hero.t.lv3' });
  if (h.lv >= LV_TOP) out.push({ id: 'lv6', key: 'hero.t.lv6' });
  STAR_TITLES.forEach(t => { if ((h.sky || []).includes('t.' + t)) out.push({ id: 's_' + t, key: 'hero.t.' + t }); });   // 星座盤
  RK_CHAPTERS.forEach(ch => { const w = h.w[ch];
    if (w.form >= 3) out.push({ id: 'use_' + ch, key: 'hero.t.user', vars: { x: SYNTAX_OF[ch] } });
    if (w.mats[2] >= 3) out.push({ id: 'mas_' + ch, key: 'hero.t.master', vars: { x: SYNTAX_OF[ch] } }); });
  if (ws(h).every(w => w.form >= 1)) out.push({ id: 'collector', key: 'hero.t.collector' });
  if (ws(h).every(w => w.mats[2] >= 3)) out.push({ id: 'sage', key: 'hero.t.sage' });
  if (h.q.hrN >= h.q.hrM) out.push({ id: 'hrHunter', key: 'hero.t.hrHunter' });
  if (h.q.mockBest === 4) out.push({ id: 'bossSlayer', key: 'hero.t.bossSlayer' });
  if (h.q.pzLv >= 5) out.push({ id: 'pzKing', key: 'hero.t.pzKing' });
  if (h.bt.top >= 1) out.push({ id: 'champ', key: 'hero.t.champ' });
  if (h.bt.mvp >= 1) out.push({ id: 'mvp', key: 'hero.t.mvp' });
  return out;
}
const TITLE_IDS = ['novice', 'lv3', 'lv6', 'collector', 'sage', 'hrHunter', 'bossSlayer', 'pzKing', 'champ', 'mvp'];
/** a title id → { key, vars } (for showing someone else's title) */
export function titleKey(id) {
  const m = /^(use|mas)_([a-z]+)$/.exec(id || '');
  if (m && SYNTAX_OF[m[2]]) return { key: m[1] === 'use' ? 'hero.t.user' : 'hero.t.master', vars: { x: SYNTAX_OF[m[2]] } };
  return { key: 'hero.t.' + (TITLE_IDS.includes(id) ? id : 'novice') };
}
/** what the student has earned, as ids: for the "you got …!" messages (a weapon: w:subject:form:material) */
export function earnedIds(h) {
  const tr = trophiesOf(h);
  return [...COLOR_NEED.map((n, i) => (n && tr.length >= n ? `c:${i}` : null)).filter(Boolean),
    ...RK_CHAPTERS.flatMap(ch => h.w[ch].mats.flatMap((m, f) => Array.from({ length: m }, (_, j) => `w:${ch}:${f + 1}:${j + 1}`))),
    ...Array.from({ length: Math.max(0, h.lv - 1) }, (_, i) => `lv:${i + 2}`), ...BACKS.filter(b => b[1] > 1 && h.lv >= b[1]).map(b => 'b:' + b[0]), ...(h.pals || []).map(s => 'p:' + s), ...tr.map(id => 't:' + id)];
}
/** the part the class sees (members.hero): avatar, title, level, weapons (w3: 24 digits; w: the old 8 digits for older apps),
 *  trophies, the weapon in hand, and at = when the student last changed the look: the newer look wins between devices */
export function heroPublic(progress) {
  const me = progress.hero || {}, h = heroOf(progress), titles = titlesOf(h).map(x => x.id);
  return { a: avOk(me.a) ? me.a : AV_TEMPLATES.knight, t: titles.includes(me.t) ? me.t : 'novice', lv: h.lv, bg: backOk(me.bg, h.lv, h.sky) ? me.bg : 'none', au: me.au && auraOk(me.au, h.sky) ? me.au : '', w: RK_CHAPTERS.map(ch => legacyGrade(h.w[ch])).join(''), w3: weaponsCode(h.w),
    tr: trophiesOf(h).length, h: heldOf(h.w, me.h), pal: h.pal || '', at: num(me.at, 0, 9e15) };
}
const num = (v, lo, hi) => { const n = Math.floor(Number(v)); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : lo; };
/** someone's members.hero, made safe to show: every field checked and turned into what it should be (numbers are numbers,
 *  the title a short id, the weapons 24 digits, the weapon in hand one of the 8 subjects); an avatar that is not one (e.g. reset by the teacher) is the knight.
 *  From an app before the two ways (only w, 8 digits): the weapons as near as they can be told.
 *  null if it is not a hero at all. The class's data is written by the students themselves, so nothing is shown as it came. */
export function heroClean(x) {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return null;
  const old = typeof x.w === 'string' && /^[0-4]{1,8}$/.test(x.w) ? x.w.padEnd(8, '0') : '00000000';
  const w3 = typeof x.w3 === 'string' && /^[0-4]{24}$/.test(x.w3) ? x.w3 : [...old].map(g => LEGACY_MATS[+g]).join('');
  return { a: avOk(x.a) ? x.a : AV_TEMPLATES.knight, t: typeof x.t === 'string' && /^[a-zA-Z0-9_]{1,40}$/.test(x.t) ? x.t : 'novice', lv: num(x.lv, 0, LV_TOP), bg: ALL_BACKS.some(b => b[0] === x.bg) ? x.bg : 'none', au: auraOk(x.au) ? x.au : '', w3, tr: num(x.tr, 0, 999),
    h: RK_CHAPTERS.includes(x.h) ? x.h : null, pal: typeof x.pal === 'string' && PAL_RE.test(x.pal) ? x.pal : '', at: num(x.at, 0, 9e15) };
}
export const heroPublicOk = x => !!heroClean(x);
/** the look saved in the class (srv = members.hero) onto this device, when it is newer than this device's: another device,
 *  or the teacher reset the avatar. A device that has never been drawn on takes the class's drawing. true if anything changed. */
export function heroAdopt(progress, srv) {
  if (!srv || typeof srv !== 'object') return false;
  const me = progress.hero = Object.assign({ a: '', t: 'novice', seen: null, at: 0 }, progress.hero);
  const sAt = num(srv.at, 0, 9e15), mAt = num(me.at, 0, 9e15);
  if (!(sAt > mAt || (!avOk(me.a) && avOk(srv.a) && srv.a !== AV_TEMPLATES.knight))) return false;
  const a = avOk(srv.a) ? srv.a : '', t = typeof srv.t === 'string' && /^[a-zA-Z0-9_]{1,40}$/.test(srv.t) ? srv.t : me.t, h = RK_CHAPTERS.includes(srv.h) ? srv.h : me.h;
  const bg = ALL_BACKS.some(b => b[0] === srv.bg) ? srv.bg : me.bg, au = auraOk(srv.au) ? srv.au : me.au;
  const changed = me.a !== a || me.t !== t || me.h !== h || me.bg !== bg || me.au !== au || mAt !== sAt;
  Object.assign(me, { a, t, h, at: Math.max(sAt, mAt) }, bg ? { bg } : {}, au ? { au } : {});
  return changed;
}

/* ---------- how strong the hero looks: the 16 × 16 drawing stays the student's own; around it (24 × 24)
 *   the weapon in hand (the chosen one, else the strongest), a frame and a stand by Lv,
 *   sparkles for legendary weapons, something on the head for some titles ---------- */
/** the chapter whose weapon is held: the chosen one if earned, else the strongest (the first of the best) */
export function heldOf(w, want) {
  if (want && w[want] && w[want].form > 0) return want;
  let best = null; RK_CHAPTERS.forEach(ch => { if (w[ch].form > 0 && (!best || atkOf(w[ch]) > atkOf(w[best]))) best = ch; });
  return best;
}
/** the frame by Lv: bronze from Lv 8, silver from 16, gold at the top (24) */
const lvFrame = lv => (lv >= LV_MARKS[2] ? '#ffc61a' : lv >= LV_MARKS[1] ? '#c9d1dc' : lv >= LV_MARKS[0] ? '#c07a3e' : null);
const HEAD = {   // 8 × 4, drawn above the drawing
  crown: ['.y.y.y.y', '.yyyyyy.', '.yryyry.', '.yyyyyy.'],
  sagecrown: ['...p....', '.y.p.y..', '.yyyyy..', '.ypyyp..'],
  helm: ['..aaaa..', '.awwwwa.', 'a.aaaa.a', '........'],
  band: ['........', '........', 'rrrrrrrr', '.......r']
};
const HEAD_COL = { y: '#ffc61a', r: '#e23b3b', p: '#8a4fd1', a: '#9aa0a8', w: '#ffffff' };
const headOf = t => (t === 'lv6' || t === 'pzKing' || t === 'champ') ? 'crown' : t === 'sage' ? 'sagecrown' : t === 'bossSlayer' ? 'helm' : (/^(use|mas)_/.test(t || '') || t === 'hrHunter' || t === 'mvp') ? 'band' : null;
/** backgrounds behind the hero, opened by Lv (段階4, ADR 0022): [id, Lv, top colour, bottom colour] */
export const BACKS = [['none', 1, null, null], ['sky', 3, '#bfe3ff', '#e9f6ff'], ['grass', 5, '#cdeec0', '#7cc36a'], ['sunset', 8, '#ffcf8a', '#f2785c'],
  ['sea', 12, '#9fd8f0', '#2f7fbf'], ['forest', 16, '#a9d99b', '#2f6b3c'], ['night', 20, '#1a1f5c', '#05061a'], ['desert', 25, '#ffe8a8', '#d9a441'],
  ['volcano', 30, '#ffb27a', '#7a1c12'], ['aurora', 35, '#6ee0c0', '#2b2a6e'], ['castle', 40, '#d7d0ff', '#6a5fc1'], ['legend', 50, '#fff1a8', '#c48a00']];
/* 星座盤 (ADR 0027): looks opened with ★ — backgrounds, auras, titles (sky.js has the board) */
export const STAR_BACKS = [['dawn', '#ffd6e7', '#ffb38a'], ['sakura', '#ffe4ef', '#f7a8c4'], ['galaxy', '#2a1b5e', '#6a3fb5'], ['rainbow', '#ffd1dc', '#a0e7ff'], ['space', '#0b1030', '#1f2a6b'], ['constel', '#101a40', '#3a4fa0']];
export const AURAS = [['glow', '#ffe27a'], ['bubble', '#8fd3ff'], ['fire', '#ff7a3d'], ['ice', '#bdf3ff'], ['thunder', '#ffd23f'], ['leaf', '#7fdc8a'], ['stardust', '#d9c2ff']];
export const STAR_TITLES = ['stargazer', 'traveler', 'skylord'];
export const ALL_BACKS = [...BACKS, ...STAR_BACKS.map(([id, a, b]) => [id, 999, a, b, 'star'])];
/** the stars opened on the board (the centre always): ids like 'bg.galaxy', 'au.fire', 't.traveler' */
export const skyIdsOf = progress => ['t.stargazer', ...Object.keys((progress && progress.sky) || {}).filter(k => /^(bg|au|t)\.[a-z]+$/.test(k))];
/** may this background be shown? by Lv, or (a star background) opened on the board; sky undefined: a classmate's (already checked by their app) */
export const backOk = (id, lv, sky) => { const b = ALL_BACKS.find(x => x[0] === id); if (!b) return false; if (b[4] === 'star') return sky === undefined || sky.includes('bg.' + id); return lv >= b[1]; };
const auraOk = (id, sky) => AURAS.some(a => a[0] === id) && (sky === undefined || sky.includes('au.' + id));
/** the whole hero as an SVG: pub = heroPublic(…) or a classmate's members.hero */
export function heroSVG(pub, size = 96, label = '', still = false) {
  const x = pub || {}, lv = +x.lv || 0, out = [];
  { const b = backOk(x.bg, lv) && ALL_BACKS.find(y => y[0] === x.bg);   // the background (Lv, or a star of the board)
    if (b && b[2]) { out.push(`<rect x="0" y="0" width="24" height="14" fill="${b[2]}"/><rect x="0" y="14" width="24" height="10" fill="${b[3]}"/>`);
      if (['night', 'aurora', 'legend', 'galaxy', 'space', 'constel'].includes(b[0])) [[3, 3], [19, 2], [12, 5], [7, 9], [21, 8]].forEach(([sx, sy]) => out.push(`<rect x="${sx}" y="${sy}" width="1" height="1" fill="#fff"/>`));
      if (b[0] === 'constel') out.push('<path d="M3 3.5L7 9.5L12 5.5L19 2.5L21 8.5" stroke="#fff" stroke-width=".25" fill="none" opacity=".6"/>'); } }
  { const a = auraOk(x.au) && AURAS.find(y => y[0] === x.au);   // the aura (a star of the board)
    if (a) out.push(`<circle cx="12" cy="14" r="10.5" fill="${a[1]}" opacity=".28"/><circle cx="12" cy="14" r="8" fill="${a[1]}" opacity=".22"/>${[[3, 8], [20, 9], [5, 19], [19, 18], [12, 3]].map(([sx, sy]) => `<rect x="${sx}" y="${sy}" width="1" height="1" fill="${a[1]}"/>`).join('')}`); }
  const w = weaponsFromCode(typeof x.w3 === 'string' ? x.w3 : [...String(x.w || '').padEnd(8, '0').slice(0, 8)].map(g => LEGACY_MATS[+g] || '000').join(''));
  const legend = RK_CHAPTERS.filter(ch => w[ch].mats.some(m => m >= 4)).length;
  // sparkles (legendary weapons): more weapons, more sparkles
  if (legend) {
    const spots = [[1, 3], [21, 2], [2, 13], [22, 11], [5, 1], [19, 19], [1, 20], [12, 0], [22, 17], [3, 8], [20, 6], [8, 22], [16, 22], [0, 16], [23, 5], [10, 1]];
    spots.slice(0, Math.min(spots.length, legend * 2)).forEach(([sx, sy], i) => out.push(`<rect class="${still ? '' : 'av-sp'}" style="animation-delay:${(i * 0.37) % 2}s" x="${sx}" y="${sy}" width="1" height="1" fill="${i % 3 ? '#ffe680' : '#ffffff'}"/>`));
  }
  // the stand (Lv), under the feet
  if (lv >= 1) out.push(`<rect x="6" y="20" width="12" height="1" fill="${lv >= LV_TOP ? '#ffc61a' : 'rgba(0,0,0,.28)'}"/>`, lv >= LV_TOP ? '<rect x="7" y="21" width="10" height="1" fill="#c48a00"/>' : '');
  // the frame (Lv)
  const fc = lvFrame(lv);
  if (fc) { out.push(`<rect x=".5" y=".5" width="23" height="23" fill="none" stroke="${fc}" stroke-width="1"/>`); if (lv >= LV_TOP) [[0, 0], [23, 0], [0, 23], [23, 23]].forEach(([cx, cy]) => out.push(`<rect x="${cx}" y="${cy}" width="1" height="1" fill="#e23b3b"/>`)); }
  // the drawing
  out.push(`<svg x="4" y="4" width="16" height="16" viewBox="0 0 16 16">${avatarSVG(x.a, 16).replace(/^<svg[^>]*>|<\/svg>$/g, '')}</svg>`);
  // the weapon in hand
  const held = x.h && WEAPON_OF[x.h] ? x.h : null;
  if (held && w[held].form > 0) out.push(`<svg x="15" y="9" width="9" height="9" viewBox="0 0 12 12">${weaponSVG(WEAPON_OF[held], w[held].form, w[held].mat, 9).replace(/^<svg[^>]*>|<\/svg>$/g, '')}</svg>`);
  // on the head (title)
  const hd = HEAD[headOf(x.t)];
  if (hd) hd.forEach((row, y) => [...row].forEach((ch, xx) => { if (HEAD_COL[ch]) out.push(`<rect x="${8 + xx}" y="${y + 1}" width="1" height="1" fill="${HEAD_COL[ch]}"/>`); }));
  return `<svg class="hero-svg" viewBox="0 0 24 24" width="${size}" height="${size}" style="width:${size}px;height:${size}px" shape-rendering="crispEdges" role="img" aria-label="${label}">${out.join('')}</svg>`;
}
