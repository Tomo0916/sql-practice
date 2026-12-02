// The lessons' map on the 学ぶ page (map.js draws it): a switch between the map and the list (the map first in the
// adventure look), the way the map runs (自動 / 縦 / 横; kept on this device), a card for the spot tapped, and
// on a phone held sideways the map over the whole screen.
import { t, th, esc, rubyHTML, raw } from './i18n.js';
import { I, getMode, lessonTitleHTML } from './ui.js';
import { Store } from './store.js';
import { LESSONS } from './lessons.js';
import { RK_TIERS } from './rank.js';
import { avatarSVG, AV_TEMPLATES, avOk, SYNTAX_OF, WEAPON_OF } from './hero.js';
import { mapModel, mapSVG, mapLayout, MAP_CHAPTERS } from './map.js';
import { weaponName } from './hero-ui.js';

const LESSON_BY_KEY = Object.fromEntries(LESSONS.map(l => [l.key, l]));
let C = null;   // { S, L, render, stateOf }
export function installMap(ctx) { C = ctx; }
const T = (k, v) => t(k, C.L(), v);
const H = (k, v) => `<span class="tx">${th(k, C.L(), v && Object.fromEntries(Object.entries(v).map(([a, b]) => [a, esc(b)])))}</span>`;
/** text drawn inside the map: no ruby there, so the reading itself for やさしい日本語 */
const plain = k => { const s = raw(k, C.L()); return C.L() === 'easy' ? String(s).replace(/\{([^{}|]+)\|([^{}]+)\}/g, '$2') : t(k, C.L()); };

const VIEW = 'sqlp.learnView', DIR = 'sqlp.mapDir';
/** the 学ぶ page as the map or the list: as chosen on this device, else the map in the adventure look */
export const learnView = () => { const v = Store.get(VIEW, null); return v === 'map' || v === 'list' ? v : getMode() === 'adv' ? 'map' : 'list'; };
const dirPref = () => { const d = Store.get(DIR, 'auto'); return d === 'v' || d === 'h' ? d : 'auto'; };
/** the way the map runs: as chosen, else by the screen (upright → 縦) */
export const mapDir = () => { const d = dirPref(); return d !== 'auto' ? d : (typeof innerWidth === 'number' && innerWidth < innerHeight ? 'v' : 'h'); };
/** a phone held sideways: too low for the menus as well, so the map takes the whole screen */
const mapFull = dir => dir === 'h' && typeof innerHeight === 'number' && innerHeight < 520;

const tierName = tier => T('rk.tier.' + tier);
function model() {
  const S = C.S, assigned = new Set((S.klass && Array.isArray(S.klass.lessons)) ? S.klass.lessons : []), now = Date.now();
  const info = key => { const l = LESSON_BY_KEY[key], rec = (S.progress.lessons || {})[key], st = l ? C.stateOf(l) : null;
    return { done: !!(rec && rec.done) || !!(st && st.done), started: !!(st && st.count > 0), due: !!(rec && rec.done && rec.due && rec.due <= now) }; };
  return mapModel(LESSONS, info, assigned, S.progress.rank, S.progress.last && S.progress.last.key);
}
const statusOf = g => (g.conquered ? T('map.conquered') : `${g.done} / ${g.total}`);
const stateText = s => T(s.done ? 'map.state.done' : s.started ? 'map.state.started' : 'map.state.todo');

/** the switch between the map and the list (on both views) */
export const learnViewSegHTML = v => `<div class="seg learn-view" role="group" aria-label="${esc(T('hm.learn'))}">${['map', 'list'].map(k => `<button class="${k === v ? 'on' : ''}" data-act="learnView" data-v="${k}" aria-pressed="${k === v}">${k === 'map' ? I.map : I.layers}${H('map.view.' + k)}</button>`).join('')}</div>`;
const dirSegHTML = () => `<div class="seg map-dir" role="group" aria-label="${esc(T('map.dir'))}"><span class="muted small">${H('map.dir')}</span>${['auto', 'v', 'h'].map(k => `<button class="${dirPref() === k ? 'on' : ''}" data-act="mapDir" data-v="${k}" aria-pressed="${dirPref() === k}">${H('map.dir.' + k)}</button>`).join('')}</div>`;

/** the 学ぶ page as the map */
export function mapPageHTML() {
  const m = model(), dir = mapDir(), full = mapFull(dir), me = C.S.progress.hero || {};
  const hero = avatarSVG(avOk(me.a) ? me.a : AV_TEMPLATES.knight, 16).replace(/^<svg[^>]*>|<\/svg>$/g, '');
  const names = { region: ch => plain('map.r.' + ch), status: statusOf,
    spot: (r, i) => { const s = m.regions[r].spots[i]; return s.kind === 'boss' ? T('map.boss', { x: SYNTAX_OF[s.ch] }) : `${s.no}. ${t(`L.${s.key}.title`, C.L())} — ${stateText(s)}`; } };
  const conq = m.regions.filter(g => g.conquered).length, done = m.regions.reduce((n, g) => n + g.done, 0), total = m.regions.reduce((n, g) => n + g.total, 0);
  const L = mapLayout(m, dir), [cr, ci] = m.cur, at = L.pos[cr][ci];
  return `<main class="wrap map-page">
    <header class="page-head map-head"><div><h1>${H('hm.learn')}</h1><p class="muted">${H('map.lead')}</p></div>${learnViewSegHTML('map')}</header>
    <div class="map-bar"><b class="map-sum">${H('map.sum', { n: conq, m: m.regions.length, a: done, b: total })}</b>${dirSegHTML()}</div>
    <div class="map-wrap ${dir}${full ? ' full' : ''}" data-map-wrap data-dir="${dir}" data-w="${L.W}" data-h="${L.H}" data-me="${at[0]},${at[1]}">
      ${mapSVG(m, dir, names, hero)}
      ${full ? `<div class="map-float"><a class="btn btn-sm" href="#/">${I.home || ''}${H('nav.dash')}</a>${dirSegHTML()}<button class="btn btn-sm" data-act="learnView" data-v="list">${H('map.view.list')}</button></div>` : ''}
      <div class="map-card" data-map-card hidden></div>
    </div></main>`;
}

/* ---------- after the page is drawn: the size, scrolling to the hero (once), dragging, the keyboard ---------- */
let shownFor = null;
export function mapMount() {
  const wrap = document.querySelector('[data-map-wrap]');
  document.body.classList.toggle('map-full', !!(wrap && wrap.classList.contains('full')));
  if (!wrap) { shownFor = null; return; }
  const svg = wrap.querySelector('svg'), dir = wrap.dataset.dir, W = +wrap.dataset.w, Hh = +wrap.dataset.h, [mx, my] = wrap.dataset.me.split(',').map(Number);
  const inner = wrap.clientHeight - (parseFloat(getComputedStyle(wrap).paddingTop) || 0);   // the whole screen: below its bar
  if (dir === 'h') { svg.style.height = inner + 'px'; svg.style.width = Math.round(W / Hh * inner) + 'px'; }
  const scale = dir === 'h' ? inner / Hh : svg.getBoundingClientRect().width / W;
  // the first time on the map (or the way it runs changed): the hero in view; #/learn/<chapter>: that region
  const key = `${dir}:${C.S.route.ch || ''}`;
  if (shownFor !== key) {
    shownFor = key;
    const ch = C.S.route.ch, g = ch && svg.querySelector(`[data-region="${ch}"]`);
    let tx = mx, ty = my;
    if (g) { const rc = g.querySelector('rect'); tx = +rc.getAttribute('x') + 160; ty = +rc.getAttribute('y') + 160; }
    if (dir === 'h') wrap.scrollLeft = Math.max(0, tx * scale - wrap.clientWidth / 2);
    else { const top = svg.getBoundingClientRect().top + scrollY; window.scrollTo({ top: Math.max(0, top + ty * scale - innerHeight / 2) }); }
  }
  // a mouse: the wheel and dragging move the map sideways (a click on a spot still opens its card)
  if (dir === 'h' && !wrap.dataset.bound) {
    wrap.dataset.bound = '1';
    wrap.addEventListener('wheel', e => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { wrap.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });
    let drag = null;
    wrap.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && !e.target.closest('.map-card, .map-float')) drag = { x: e.clientX, left: wrap.scrollLeft, moved: false }; });
    wrap.addEventListener('pointermove', e => { if (!drag) return; const dx = e.clientX - drag.x; if (Math.abs(dx) > 4) { drag.moved = true; wrap.scrollLeft = drag.left - dx; } });
    const end = () => { if (drag && drag.moved) { wrap.dataset.dragged = '1'; setTimeout(() => { delete wrap.dataset.dragged; }, 0); } drag = null; };
    wrap.addEventListener('pointerup', end); wrap.addEventListener('pointerleave', end);
  }
  svg.addEventListener('keydown', e => { const s = e.target.closest && e.target.closest('.mp-spot'); if (s && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openCard(s.dataset.spot); } });
}
/** the screen turned (自動): the map runs the other way */
let lastDir = null;
if (typeof window !== 'undefined') window.addEventListener('resize', () => {
  if (!C || !document.querySelector('[data-map-wrap]')) { lastDir = null; return; }
  const d = `${mapDir()}:${mapFull(mapDir())}`; if (lastDir === null) lastDir = d;
  if (d !== lastDir) { lastDir = d; C.render(); }
});

/* ---------- the card of a spot ---------- */
function openCard(id) {
  const card = document.querySelector('[data-map-card]'); if (!card) return;
  const [r, i] = String(id).split('.').map(Number), m = model(), g = m.regions[r], s = g && g.spots[i]; if (!s) return;
  let body;
  if (s.kind === 'boss') {
    const next = s.form < RK_TIERS.length ? RK_TIERS[s.form] : null, tier = next || RK_TIERS[RK_TIERS.length - 1];
    body = `<p class="map-card-k">${H('map.r.' + g.ch)}</p><h3>${H('map.boss', { x: SYNTAX_OF[s.ch] })}</h3>
      ${s.done ? `<p>${esc(weaponName(s.ch, s.form, s.mat))}</p>` : ''}<p class="muted small">${next ? H('map.bossNext', { tier: tierName(next) }) : H('hero.max')}</p>
      <div class="row-btns"><a class="btn btn-primary" href="#/rank/${s.ch}/${tier}">${I.medal || ''}${H('map.bossGo')}</a><button class="btn btn-ghost" data-act="mapClose">${H('map.close')}</button></div>`;
  } else {
    const l = LESSON_BY_KEY[s.key];
    body = `<p class="map-card-k">${H('map.r.' + g.ch)} · ${esc(String(s.no))}</p><h3>${lessonTitleHTML(l, C.L())}</h3>
      <p class="map-card-st ${s.done ? 'done' : s.started ? 'started' : ''}">${esc(stateText(s))}${s.assigned ? ` · ${H('map.assigned')}` : ''}</p>${s.due ? `<p class="small">${H('map.due')}</p>` : ''}
      <div class="row-btns"><a class="btn btn-primary" href="#/l/${s.key}/0">${I.play || ''}${H('map.go')}</a>${!s.done && C.exOk && C.exOk(s.key) ? `<a class="btn" href="#/ex/${s.key}">🎯 ${H('ex.btnShort')}</a>` : ''}${s.due ? `<a class="btn" href="#/review">${I.repeat || ''}${H('map.reviewGo')}</a>` : ''}<button class="btn btn-ghost" data-act="mapClose">${H('map.close')}</button></div>`;
  }
  card.innerHTML = body; card.hidden = false;
  document.querySelectorAll('.mp-spot.sel').forEach(x => x.classList.remove('sel'));
  const el = document.querySelector(`.mp-spot[data-spot="${r}.${i}"]`); if (el) el.classList.add('sel');
  const go = card.querySelector('a.btn-primary'); if (go) go.focus({ preventScroll: true });
}
export const mapActions = {
  mapSpot(el) { const w = el.closest('[data-map-wrap]'); if (w && w.dataset.dragged) return; openCard(el.dataset.spot); },
  mapClose() { const card = document.querySelector('[data-map-card]'); if (card) card.hidden = true; document.querySelectorAll('.mp-spot.sel').forEach(x => x.classList.remove('sel')); },
  learnView(el) { Store.set(VIEW, el.dataset.v === 'map' ? 'map' : 'list'); shownFor = null; C.render(); window.scrollTo(0, 0); },
  mapDir(el) { Store.set(DIR, ['v', 'h'].includes(el.dataset.v) ? el.dataset.v : 'auto'); shownFor = null; C.render(); }
};
export { MAP_CHAPTERS, WEAPON_OF };
