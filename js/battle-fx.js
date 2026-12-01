/* =========================================================
 * battle-fx.js — the effects of the battles (ドキドキ): a layer over the whole screen, apart from the page
 * (the page is redrawn; the effects stay). Used by battle-ui.js (students) and battle-tc.js (the projector).
 *   danger(html)  a 必殺技 is coming: the edges pulse red, a banner with the time and the gauge (null: off)
 *   hit(kind, html)  something lands: the screen shakes and flashes (kind: atk · big · broke · passed · surge · close · lead)
 * Moving less (prefers-reduced-motion): no shaking, the colours and the words only (app.css).
 * ========================================================= */
let root = null, bannerT = null;
function ensure() {
  if (root && document.body.contains(root)) return root;
  root = document.createElement('div');
  root.className = 'qb-fx'; root.setAttribute('aria-live', 'assertive');
  root.innerHTML = '<div class="fx-edge"></div><div class="fx-danger" hidden></div><div class="fx-flash"></div><div class="fx-pop" hidden></div>';
  document.body.appendChild(root);
  return root;
}
/** the 必殺技 coming (html of the banner), or off (null) */
export function fxDanger(html) {
  if (!html && !root) return;
  const r = ensure(), d = r.querySelector('.fx-danger');
  r.classList.toggle('danger', !!html);
  if (!html) { d.hidden = true; d.innerHTML = ''; return; }
  if (d.innerHTML !== html) d.innerHTML = html;
  d.hidden = false;
}
/** something lands: a shake, a flash and a word in the middle */
export function fxHit(kind, html, ms = 1600) {
  const r = ensure(), p = r.querySelector('.fx-pop');
  r.classList.remove('hit-atk', 'hit-big', 'hit-broke', 'hit-passed', 'hit-surge', 'hit-close', 'hit-lead');
  void r.offsetWidth;   // the animation again
  r.classList.add('hit-' + kind);
  const shake = ['atk', 'big', 'passed', 'surge'].includes(kind) ? (kind === 'big' ? 'shake-big' : 'shake') : '';
  // not the body (its fixed bars would move), and not a page where a problem is being answered (回答中のズレ): then only the board shakes
  const box = document.querySelector('.session-layout') ? (document.querySelector('#qb-live') || r) : (document.querySelector('main') || document.body);
  if (shake) { box.classList.remove('shake', 'shake-big'); void box.offsetWidth; box.classList.add(shake); }
  p.className = 'fx-pop k-' + kind; p.innerHTML = html; p.hidden = false;
  clearTimeout(bannerT);
  bannerT = setTimeout(() => { p.hidden = true; r.classList.remove('hit-' + kind); box.classList.remove('shake', 'shake-big'); }, ms);
}
/** leaving the battle: everything off */
export function fxOff() {
  if (!root) return;
  clearTimeout(bannerT); root.remove(); root = null; document.querySelectorAll('.shake, .shake-big').forEach(x => x.classList.remove('shake', 'shake-big'));
}
