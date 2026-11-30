// The lessons as a world map (講座の地図). The 9 chapters are regions, the lessons spots on one road through them, and
// each SQL region ends at a castle whose boss is that subject's rank test (the same as the adventure's weapons).
// The world starts in grey: a cleared lesson brings the colour back around it, and a region whose lessons are all
// cleared and whose boss is beaten is conquered (制覇), all in colour. The hero (the student's own drawing) stands where
// the student is: the lesson last opened, else the first one not cleared.
// One map, two layouts: 'v' (portrait: the regions one under another, the road going down, for a phone held upright)
// and 'h' (landscape: side by side, going right, for a phone held sideways and for computers).
// Pure: the model and the picture (an SVG string), so both can be checked without a browser; map-ui.js shows it.
import { RK_CHAPTERS } from './rank.js';
import { weaponOf, MAT_COLOR, MAP_CHAPTERS } from './hero.js';

export { MAP_CHAPTERS };
export const BIOME_OF = { basics: 'grass', filter: 'forest', sort: 'hill', change: 'mine', agg: 'desert', func: 'magic', sub: 'cave', join: 'town', analysis: 'sky' };
/* the ground of each region: two shades, and what grows there (a small picture: rows, colours, the size of a pixel) */
const BIOMES = {
  grass: { base: [124, 195, 106], alt: [108, 180, 92], deco: [['.y.', 'yoy', '.y.'], { y: '#f6d23c', o: '#ffffff' }, 5] },
  forest: { base: [86, 160, 78], alt: [72, 142, 66], deco: [['..G..', '.GGG.', 'GGGGG', '.GGG.', 'GGGGG', '..b..'], { G: '#2f7a43', b: '#7a4a26' }, 5] },
  hill: { base: [214, 193, 136], alt: [198, 176, 118], deco: [['..hhh..', '.hhhhh.', 'hhhhhhh'], { h: '#b89c5e' }, 6] },
  mine: { base: [158, 146, 130], alt: [140, 130, 116], deco: [['..rr..', '.rrrr.', 'rrkrrr', 'rrrrrr'], { r: '#7d7366', k: '#5c5448' }, 5] },
  desert: { base: [233, 205, 140], alt: [221, 190, 122], deco: [['.g.', 'ggg', '.g.', '.g.'], { g: '#4f9a4a' }, 5] },
  magic: { base: [150, 122, 190], alt: [136, 108, 178], deco: [['.c.', 'ccc', 'cwc', '.c.'], { c: '#7fe0f5', w: '#ffffff' }, 5] },
  cave: { base: [104, 98, 112], alt: [92, 86, 100], deco: [['.s.', '.s.', 'sss'], { s: '#4a4452' }, 6] },
  town: { base: [196, 184, 168], alt: [182, 170, 154], deco: [['.rr.', 'rrrr', 'wwww', 'wdww'], { r: '#c0503c', w: '#f1e7d6', d: '#7a4a26' }, 5] },
  sky: { base: [168, 210, 242], alt: [152, 198, 236], deco: [['.ww.', 'wwww'], { w: '#ffffff' }, 6] }
};

/**
 * The map as data.
 *   lessons   [{ key, ch, no }] in the app's order
 *   info(key) → { done, started, due } of one lesson
 *   assigned  the lessons the class is doing (a Set of keys): a "!" on those not cleared
 *   rank      progress.rank (the bosses: B or better without passes in 初級 beats one, as for the weapons)
 *   lastKey   the lesson last opened
 * → { regions: [{ ch, spots, done, total, conquered }], cur: [region, spot] }
 */
export function mapModel(lessons, info, assigned, rank, lastKey) {
  const regions = MAP_CHAPTERS.map(ch => {
    const spots = lessons.filter(l => l.ch === ch).map(l => {
      const s = info(l.key) || {}, done = !!s.done;
      return { kind: 'lesson', key: l.key, no: l.no, done, started: !done && !!s.started, due: done && !!s.due, assigned: !done && !!assigned && assigned.has(l.key) };
    });
    const total = spots.length, done = spots.filter(s => s.done).length;
    let boss = null;
    if (RK_CHAPTERS.includes(ch)) { const w = weaponOf(rank, ch); boss = { kind: 'boss', ch, form: w.form, mat: w.mat, done: w.form > 0 }; spots.push(boss); }
    return { ch, spots, done, total, conquered: total > 0 && done === total && (!boss || boss.done) };
  });
  let cur = null;
  if (lastKey) regions.forEach((g, r) => g.spots.forEach((s, i) => { if (!cur && s.kind === 'lesson' && s.key === lastKey && !s.done) cur = [r, i]; }));
  if (!cur) regions.some((g, r) => g.spots.some((s, i) => (s.done ? false : ((cur = [r, i]), true))));
  if (!cur) { const r = regions.length - 1; cur = [r, regions[r].spots.length - 1]; }
  return { regions, cur };
}

/* ---------- where everything goes: the regions in a row ('h') or a column ('v'), the road a snake through them ---------- */
export const MAP_H = 470, MAP_W = 360;   // the fixed side: the height of 'h', the width of 'v'
const HEAD = 64, PER_COL = 4, COL_W = 116, PER_ROW = 3, ROW_H = 104;
/** → { W, H, boxes: [{ x, y, w, h }], pos: [[[x, y], …] per region] }. Each new column (row) starts at the end nearest
 *  to the spot before it, so the road never jumps across a region, not even after a column that is not full. */
export function mapLayout(model, dir) {
  const boxes = [], pos = [];
  let at = 0, last = null;
  model.regions.forEach((g, r) => {
    const n = g.spots.length;
    pos[r] = [];
    if (dir === 'h') {
      const cols = Math.max(1, Math.ceil(n / PER_COL)), w = cols * COL_W + 24, top = HEAD + 60, step = (MAP_H - top - 54) / (PER_COL - 1);
      for (let c = 0; c < cols; c++) {
        const down = !last || last[1] <= top + step * (PER_COL - 1) / 2;
        for (let k = 0; k < Math.min(PER_COL, n - c * PER_COL); k++) { const kk = down ? k : PER_COL - 1 - k;
          pos[r].push(last = [Math.round(at + 12 + c * COL_W + COL_W / 2 + (kk % 2 ? 20 : -20)), Math.round(top + kk * step)]); }
      }
      boxes.push({ x: at, y: 0, w, h: MAP_H }); at += w;
    } else {
      const rows = Math.max(1, Math.ceil(n / PER_ROW)), h = HEAD + 60 + (rows - 1) * ROW_H + 54, step = (MAP_W - 96) / (PER_ROW - 1);
      for (let row = 0; row < rows; row++) {
        const right = !last || last[0] <= MAP_W / 2;
        for (let k = 0; k < Math.min(PER_ROW, n - row * PER_ROW); k++) { const kk = right ? k : PER_ROW - 1 - k;
          pos[r].push(last = [Math.round(48 + kk * step), Math.round(at + HEAD + 60 + row * ROW_H + (kk % 2 ? 14 : -6))]); }
      }
      boxes.push({ x: 0, y: at, w: MAP_W, h }); at += h;
    }
  });
  return { W: dir === 'h' ? at : MAP_W, H: dir === 'h' ? MAP_H : at, boxes, pos };
}

/* ---------- the picture ---------- */
const CASTLE = ['k.k.k..k.k.k', 'kwkwk..kwkwk', 'kwwwkkkkwwwk', 'kwwwwwwwwwwk', 'kwwkwwwwkwwk', 'kwwwwwwwwwwk', 'kwwwwkkwwwwk', 'kwwwkddkwwwk', 'kkkkkkkkkkkk'];
const SLIME = ['..sss..', '.sssss.', 'sswswss', 'sssssss', '.sssss.'];
const hex = c => '#' + c.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const grey = c => { const l = 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2]; return [l * 0.72 + 44, l * 0.72 + 44, l * 0.72 + 44]; };
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const segDist = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0; return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); };

/**
 * The map as an SVG string.
 *   names     { region: ch → name, status: region → text, spot: (region, spot) → label for screen readers }
 *   hero      the student's avatar as SVG contents (16 × 16), drawn where the student stands
 * Each spot is a <g class="mp-spot" data-spot="r.i"> to click.
 */
export function mapSVG(model, dir, names, hero) {
  const L = mapLayout(model, dir), { W, H, boxes, pos } = L, out = [], T = 20;
  const lit = []; model.regions.forEach((g, r) => g.spots.forEach((s, i) => { if (s.done) lit.push([r, pos[r][i]]); }));
  const regionAt = (x, y) => boxes.findIndex(b => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h);
  const coloured = (x, y) => { const r = regionAt(x, y); return r >= 0 && (model.regions[r].conquered || lit.some(([rr, p]) => rr === r && Math.hypot(p[0] - x, p[1] - y) < 84)); };
  const paint = (c, x, y, keep) => hex(keep || coloured(x, y) ? c : grey(c));
  const sprite = (rows, pal, x, y, k, keep) => rows.map((row, j) => [...row].map((ch, i) => (pal[ch] ? `<rect x="${x + i * k}" y="${y + j * k}" width="${k}" height="${k}" fill="${paint(rgb(pal[ch]), x + i * k, y + j * k, keep)}"/>` : '')).join('')).join('');
  // the ground: tiles in the region's two shades (the same every time: a seeded random)
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let y = 0; y < H; y += T) {
    let run = null;
    const flush = () => { if (run) out.push(`<rect x="${run.x}" y="${y}" width="${run.w}" height="${T}" fill="${run.c}"/>`); run = null; };
    for (let x = 0; x < W; x += T) {
      const r = regionAt(x + T / 2, y + T / 2); if (r < 0) { flush(); continue; }
      const b = BIOMES[BIOME_OF[model.regions[r].ch]], c = paint(rnd() < 0.28 ? b.alt : b.base, x + T / 2, y + T / 2);
      if (run && run.c === c) run.w += T; else { flush(); run = { x, w: T, c }; }
    }
    flush();
  }
  // the road: all the spots in order
  const road = model.regions.flatMap((g, r) => pos[r]), cr = model.cur, curAt = pos[cr[0]][cr[1]], ci = road.findIndex(p => p === curAt);
  // what grows there, away from the spots, the road and the region's name
  boxes.forEach((b, r) => { const d = BIOMES[BIOME_OF[model.regions[r].ch]].deco, n = Math.round(b.w * b.h / 7000);
    for (let k = 0; k < n; k++) { const x = b.x + 8 + Math.floor(rnd() * (b.w - 40)), y = b.y + 8 + Math.floor(rnd() * (b.h - 40));
      if (y - b.y < HEAD + 4 || road.some(p => Math.hypot(p[0] - x, p[1] - y) < 50) || road.some((p, i) => i && segDist([x + 8, y + 8], road[i - 1], p) < 22)) continue;
      out.push(sprite(d[0], d[1], x, y, d[2])); } });
  const line = (pts, col, w, more = '') => (pts.length > 1 ? `<polyline points="${pts.map(p => p.join(',')).join(' ')}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round" shape-rendering="auto"${more}/>` : '');
  out.push(line(road.slice(ci), '#ebe7df', 12), line(road.slice(ci), '#a8a69e', 3, ' stroke-dasharray="6 9"'), line(road.slice(0, ci + 1), '#f3e3b3', 12));
  // the spots
  const txt = (x, y, s, col, size) => `<text x="${x}" y="${y}" text-anchor="middle" font-size="${size}" fill="${col}">${s}</text>`;
  const rd = 'shape-rendering="auto"';
  model.regions.forEach((g, r) => g.spots.forEach((s, i) => {
    const [x, y] = pos[r][i], me = cr[0] === r && cr[1] === i, inner = [];
    if (s.kind === 'boss') {
      inner.push(sprite(CASTLE, { k: '#1b1b25', w: s.done ? '#dfe5ee' : '#6b5a8e', d: s.done ? '#7a4a26' : '#e23b3b' }, x - 24, y - 20, 4, true));
      if (s.done) inner.push(`<rect x="${x - 2}" y="${y - 46}" width="3" height="28" fill="#1b1b25"/><rect x="${x + 1}" y="${y - 46}" width="18" height="11" fill="${MAT_COLOR[s.mat] || '#ffc61a'}"/>`);
      inner.push(`<rect x="${x - 34}" y="${y + 18}" width="68" height="26" rx="5" fill="#1b1b25" ${rd}/>`, txt(x, y + 37, 'BOSS', s.done ? '#ffc61a' : '#ffffff', 18));
    } else {
      if (s.done) inner.push(`<rect x="${x + 10}" y="${y - 40}" width="3" height="26" fill="#1b1b25"/><rect x="${x + 13}" y="${y - 40}" width="15" height="10" fill="#e23b3b"/>`);
      const fill = s.done ? '#ffc61a' : me ? '#ffffff' : s.started ? '#f6ecc8' : '#e9e6df', stroke = me ? '#3463d6' : s.done ? '#1b1b25' : s.started ? '#b88a1a' : '#5f5e5a';
      inner.push(`<circle cx="${x}" cy="${y}" r="${me ? 19 : 18}" fill="${fill}" stroke="${stroke}" stroke-width="${me ? 4 : 3}" ${rd}/>`, txt(x, y + 7, s.no, me ? '#3463d6' : s.done ? '#1b1b25' : '#444441', 19));
      if (s.assigned) inner.push(`<rect x="${x - 13}" y="${y - 62}" width="26" height="30" rx="5" fill="#ffc61a" stroke="#1b1b25" stroke-width="3" ${rd}/>`, txt(x, y - 39, '!', '#1b1b25', 22));
      if (s.due) inner.push(sprite(SLIME, { s: '#3f8fe0', w: '#ffffff' }, x + 16, y - 4, 4, true));
    }
    if (me) inner.push(`<g class="mp-me" transform="translate(${x - 24} ${y - (s.kind === 'boss' ? 92 : 72)}) scale(3)">${hero}</g>`);
    out.push(`<g class="mp-spot${s.done ? ' done' : ''}${me ? ' me' : ''}" data-act="mapSpot" data-spot="${r}.${i}" tabindex="0" role="button" aria-label="${esc(names.spot(r, i))}">${inner.join('')}</g>`);
  }));
  // the names of the regions
  boxes.forEach((b, r) => { const g = model.regions[r], name = names.region(g.ch), st = names.status(g), w = Math.max(name.length * 17, st.length * 12) + 30;
    out.push(`<g class="mp-name" data-region="${g.ch}"><rect x="${b.x + 10}" y="${b.y + 10}" width="${Math.min(w, b.w - 20)}" height="48" rx="7" fill="#1b1b25" fill-opacity=".86" ${rd}/>`,
      `<text x="${b.x + 22}" y="${b.y + 31}" font-size="17" fill="#ffffff">${esc(name)}</text><text x="${b.x + 22}" y="${b.y + 51}" font-size="14" fill="${g.conquered ? '#ffc61a' : '#c9ccd1'}">${esc(st)}</text></g>`); });
  return `<svg class="map-svg ${dir}" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" shape-rendering="crispEdges" role="group">${out.join('')}</svg>`;
}
