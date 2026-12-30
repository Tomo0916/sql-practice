/* The adventure screens (冒険): #/hero (status), #/hero/edit (the pixel avatar), the party of the class,
 * and the "you got …!" message. Everything is worked out by hero.js from the progress. */
import { t, th, esc, htmlLang } from './i18n.js';
import { getMode, modeBtnHTML, copyText, I } from './ui.js';
import { FEATURES } from './features.js';
import { RK_CHAPTERS } from './rank.js';
import { MON_FAMS, MON_IDS, monSVG, monKey, monStars, dexHas, dexCount } from './monsters.js';
import { RAID_SKINS, raidSVG, raidSkinKey } from './raid.js';
import { AV, PALETTE, AV_TEMPLATES, AV_EMPTY, SPECIAL, SPECIAL_NEED, avCss, avCells, avEncode, avToCSV, avFromCSV, specialName, avOk, avatarSVG, heroSVG, avFill, WEAPON_OF, SYNTAX_OF, weaponSVG, weaponNext, weaponsFromCode, atkOf, MAT_RANKS, LV_TOP, heroOf, TROPHIES, TROPHY_GROUPS, trophiesOf, titlesOf, titleKey, earnedIds, heroPublic, heroClean, heroAdopt, BACKS, ALL_BACKS, AURAS, backOk, skyIdsOf, palList, palOf } from './hero.js';
import { SKY_NODES, SKY_EDGES, skyNode, skyOpened, starsOf, skyWhyNot, skyOpen, rewardOf } from './sky.js';
import { QB_PAL_PTS } from './battle.js';
import { xpParts, XP } from './xp.js';

let C = null;   // { S, render, save, backend, toast }
export function installHero(ctx) { C = ctx; }
const L = () => C.S.settings.lang;
const T = (k, v) => t(k, L(), v);
const H = (k, v) => `<span class="tx">${th(k, L(), v && Object.fromEntries(Object.entries(v).map(([a, b]) => [a, esc(b)])))}</span>`;
const rec = () => (C.S.progress.hero = Object.assign({ a: '', t: 'novice', seen: null, at: 0 }, C.S.progress.hero));
const myName = () => (C.S.klass && C.S.klass.nickname) || T('hero.you');
export const myAvatar = () => { const a = rec().a; return avOk(a) ? a : AV_TEMPLATES.knight; };
/** the adventure can be switched off for the whole app (features.js) */
export const heroOn = () => FEATURES.hero !== false;
const ic = k => `<span class="ic" aria-hidden="true">${I[k]}</span>`;
const cupHTML = tier => `<span class="cup t${tier}" aria-hidden="true">${I.trophy}</span>`;

/* ---------- names ---------- */
/** a weapon's name: 「はがねの剣」 (the material, then the form of the subject's kind); the kind alone when not won yet */
export const weaponName = (ch, form, mat) => (form && mat ? T('hero.wname', { g: T(`hero.g${mat}`), w: T(`hero.f.${WEAPON_OF[ch]}.${form}`) }) : T(`hero.w.${WEAPON_OF[ch]}`));
const tierName = tier => T('rk.tier.' + tier).replace(/\{([^|}]+)\|[^}]+\}/g, '$1');
/** the collection of one subject: 3 forms (rows) × 4 materials; a cell is lit when won */
const gridHTML = (ch, w) => `<span class="wp-grid" role="img" aria-label="${esc(w.mats.map((m, f) => `${T(`hero.f.${WEAPON_OF[ch]}.${f + 1}`)} ${m ? MAT_RANKS[m - 1] : '—'}`).join(' / '))}">${[1, 2, 3].map(f => `<span>${[1, 2, 3, 4].map(m => `<i class="${w.mats[f - 1] >= m ? 'm' + m : ''}${w.form === f && w.mat === m ? ' cur' : ''}"></i>`).join('')}</span>`).join('')}</span>`;
export const titleName = id => { const k = titleKey(id); return T(k.key, k.vars); };

/* ---------- 段階4 (ADR 0022): one growth — the XP bar, where the XP came from, the backgrounds the Lv opens ---------- */
export function xpBarHTML(x, cls = '') {
  const pct = x.need ? Math.round(x.into / x.need * 100) : 100;
  return `<div class="xp-bar ${cls}"><span class="xp-track" role="progressbar" aria-valuemin="0" aria-valuemax="${x.need || x.into}" aria-valuenow="${x.into}" aria-label="XP"><i style="width:${pct}%"></i></span>
    <small>${x.need ? H('xp.next', { n: x.need - x.into }) : H('hero.lvTop')} · ${H('xp.total', { n: x.xp.toLocaleString() })}</small></div>`;
}
const XP_SRC = [['solve', 'book'], ['review', 'repeat'], ['mission', 'fire'], ['know', 'book'], ['rank', 'sword'], ['test', 'medal'], ['battle', 'trophy'], ['exempt', 'check'], ['quest', 'target']];
/** 仲間モンスター (ADR 0026): the bosses beaten come along; one at a time, chosen here */
function palHTML() {
  const p = C.S.progress, l = palList(p), cur = palOf(p);
  const body = !l.length ? `<p class="muted">${H('pal.none')}</p>`
    : `<div class="pal-grid">${l.map(s => `<button type="button" class="pal-card ${s === cur ? 'on' : ''}" data-hero-do="pal" data-pal="${esc(s)}" aria-pressed="${s === cur}">${raidSVG(s, 56, esc(T(raidSkinKey(s))))}<b>${H(raidSkinKey(s))}</b><small>${s === cur ? H('pal.with') : H('pal.choose')}</small></button>`).join('')}
      <button type="button" class="pal-card none ${cur ? '' : 'on'}" data-hero-do="pal" data-pal="none" aria-pressed="${!cur}"><span class="pal-none">${I.x}</span><b>${H('pal.off')}</b></button></div>`;
  return win(`${H('pal.title')} <small>${l.length}</small>`, `<p class="muted small">${H('pal.lead', { n: QB_PAL_PTS })}</p>${body}`);
}
function growHTML() {
  const p = xpParts(C.S.progress), max = Math.max(1, ...Object.values(p));
  const rows = XP_SRC.map(([k, icn]) => `<li><span>${ic(icn)} ${H('xp.src.' + k)}</span><span class="xp-src-bar"><i style="width:${Math.round(p[k] / max * 100)}%"></i></span><b>${p[k].toLocaleString()}</b></li>`).join('');
  return win(H('xp.title'), `<ul class="xp-src">${rows}</ul>
    <details class="xp-how"><summary>${H('xp.how')}</summary><ul class="small">
      <li>${H('xp.how.solve', { a: XP.solve, b: XP.clean })}</li><li>${H('xp.how.review', { a: XP.review })}</li>
      <li>${H('xp.how.rank', { a: XP.tier[0], b: XP.tier[1], c: XP.tier[2] })}</li><li>${H('xp.how.test', { a: XP.check, b: XP.skill })}</li>
      <li>${H('xp.how.battle', { a: XP.battle })}</li><li>${H('xp.how.mission', { a: 20, b: 50 })}</li><li>${H('xp.how.know', { a: 5 })}</li><li>${H('xp.how.exempt', { a: XP.exempt, b: XP.quest })}</li></ul></details>`);
}
function backsHTML(lv, cur) {
  const sky = skyIdsOf(C.S.progress), on = backOk(cur, lv, sky) ? cur : 'none';
  const btn = ([id, need, a, b, star]) => { const ok = star ? sky.includes('bg.' + id) : lv >= need;
    return `<button type="button" class="hb ${id === on ? 'on' : ''} ${star ? 'star' : ''}" ${ok ? `data-hero-do="bg" data-bg="${id}"` : 'disabled'} aria-pressed="${id === on}" title="${esc(T('hero.bg.' + id))}${ok ? '' : ' · ' + esc(star ? T('sky.fromBoard') : T('hero.bgLock', { n: need }))}" style="${a ? `background:linear-gradient(${a} 58%, ${b} 58%)` : ''}">${ok ? '' : star ? `<small>${I.star || '★'}</small>` : `<small>Lv${need}</small>`}<span class="vh">${H('hero.bg.' + id)}</span></button>`; };
  const au = auraOf(C.S.progress), auras = AURAS.filter(([id]) => sky.includes('au.' + id));
  return `<div class="hero-backs"><b class="small">${H('hero.back')}</b><div>${ALL_BACKS.map(btn).join('')}</div></div>
    <div class="hero-backs hero-auras"><b class="small">${H('hero.aura')}</b><div>
      <button type="button" class="hb au ${au ? '' : 'on'}" data-hero-do="au" data-au="" aria-pressed="${!au}" title="${esc(T('hero.au.none'))}"><span class="vh">${H('hero.au.none')}</span></button>
      ${auras.map(([id, c]) => `<button type="button" class="hb au ${id === au ? 'on' : ''}" data-hero-do="au" data-au="${id}" aria-pressed="${id === au}" title="${esc(T('hero.au.' + id))}" style="background:radial-gradient(circle, ${c} 0 30%, transparent 70%)"><span class="vh">${H('hero.au.' + id)}</span></button>`).join('')}
      <a class="hb more" href="#/hero/sky" title="${esc(T('sky.title'))}">${I.star || '★'}</a></div></div>`;
}
const auraOf = p => { const me = p.hero || {}; return me.au && skyIdsOf(p).includes('au.' + me.au) ? me.au : ''; };

/* ---------- 星座盤 (ADR 0027): open stars with ★ for new looks ---------- */
const REWARD_ICON = (id, size = 6) => { const r = rewardOf(id);
  if (r.k === 'bg') { const b = ALL_BACKS.find(x => x[0] === r.v) || []; return `<rect x="${-size / 2}" y="${-size / 2}" width="${size}" height="${size}" rx="1.2" fill="${b[2] || '#fff'}"/><rect x="${-size / 2}" y="0" width="${size}" height="${size / 2}" rx=".6" fill="${b[3] || '#ccc'}"/>`; }
  if (r.k === 'au') { const a = AURAS.find(x => x[0] === r.v) || []; return `<circle r="${size / 2}" fill="${a[1] || '#fff'}" opacity=".55"/><circle r="${size / 4}" fill="${a[1] || '#fff'}"/>`; }
  if (r.k === 'st' || r.k === 'tk') return `<g class="sky-sk">${(SK_ICONS[r.v] || I.sword).replace('<svg ', `<svg x="${-size / 2}" y="${-size / 2}" width="${size}" height="${size}" `)}</g>`;   // a battle skill (ADR 0028): its line icon
  const k = size / 2; return `<path d="M0 ${-k} L${k * .3} ${-k * .3} L${k} ${-k * .3} L${k * .45} ${k * .15} L${k * .65} ${k} L0 ${k * .5} L${-k * .65} ${k} L${-k * .45} ${k * .15} L${-k} ${-k * .3} L${-k * .3} ${-k * .3}Z" fill="#ffd23f"/>`; };
const SK_ICONS = { fast: I.bolt, bold: I.fire, plan: I.chat, rally: I.chart };
const isSk = r => r.k === 'st' || r.k === 'tk';
const rewardName = id => { const r = rewardOf(id); return T(r.k === 'bg' ? 'hero.bg.' + r.v : r.k === 'au' ? 'hero.au.' + r.v : isSk(r) ? 'qb.sk.' + r.v : 'hero.t.' + r.v); };
export function skyHTML() {
  const p = C.S.progress, st = starsOf(p), op = skyOpened(p), sel = skyNode(C.S.skySel) ? C.S.skySel : null;
  const lines = SKY_EDGES.map(([a, b]) => { const A = skyNode(a).xy, B = skyNode(b).xy, lit = op.has(a) && op.has(b), half = op.has(a) || op.has(b);
    return `<line x1="${A[0]}" y1="${A[1]}" x2="${B[0]}" y2="${B[1]}" class="sky-ln ${lit ? 'lit' : half ? 'half' : ''}"/>`; }).join('');
  const nodes = SKY_NODES.map(n => { const why = skyWhyNot(p, n.id), cls = why === 'open' ? 'open' : !why ? 'can' : why;
    return `<g class="sky-n ${cls} ${n.id === sel ? 'sel' : ''}" transform="translate(${n.xy[0]} ${n.xy[1]})" data-hero-do="skySel" data-id="${n.id}" role="button" tabindex="0" aria-label="${esc(rewardName(n.id))}">
      <circle class="sky-halo" r="${n.ring === 0 ? 6.5 : 5.2}"/><circle class="sky-dot" r="${n.ring === 0 ? 5 : 4}"/><g class="sky-ic">${REWARD_ICON(n.id, n.ring === 0 ? 5 : 4)}</g>
      ${cls === 'open' ? '' : `<text y="8.6" class="sky-cost">${'★' + n.cost}</text>`}</g>`; }).join('');
  let panel = `<p class="muted">${H('sky.pick')}</p>`;
  if (sel) {
    const n = skyNode(sel), why = skyWhyNot(p, sel), r = rewardOf(sel), me = p.hero || {};
    const prev = Object.assign({}, heroPublic(p), r.k === 'bg' ? { bg: r.v } : r.k === 'au' ? { au: r.v } : {});
    const need = n.need ? (n.need.lv ? T('sky.need.lv', { n: n.need.lv }) : n.need.lessons ? T('sky.need.lessons', { n: n.need.lessons }) : T('sky.need.bosses', { n: n.need.bosses })) : '';
    const using = r.k === 'bg' ? me.bg === r.v : r.k === 'au' ? me.au === r.v : me.t === 's_' + r.v;
    panel = `<div class="sky-sel"><span class="sky-prev">${r.k === 't' ? `<span class="sky-ttl">${H('hero.t.' + r.v)}</span>` : isSk(r) ? `<span class="sky-ttl sky-ski">${SK_ICONS[r.v]}</span>` : heroSVG(prev, 96)}</span>
      <div><small class="muted">${H('sky.k.' + r.k)}</small><h2>${esc(rewardName(sel))}</h2>${isSk(r) ? `<p class="small">${H('qb.skD.' + r.v)}</p>` : ''}
      ${why === 'open' ? `<p class="ok-txt">${I.check} ${H('sky.opened')}</p>${isSk(r) ? `<p class="muted small">${H('sky.inBattle')}</p>` : using ? `<p class="muted small">${H('sky.using')}</p>` : `<button class="btn btn-primary" data-hero-do="skyUse" data-id="${sel}">${H('sky.use')}</button>`}`
        : why === '' ? `<button class="btn btn-primary btn-lg" data-hero-do="skyOpen" data-id="${sel}">${H('sky.open', { n: n.cost })}</button>`
        : `<p class="muted">${why === 'far' ? H('sky.far') : why === 'locked' ? esc(need) : H('sky.short', { n: n.cost - st.left })}</p>`}
      ${need && why !== 'open' && why !== 'locked' ? `<p class="muted small">${I.lock || ''} ${esc(need)}</p>` : ''}</div></div>`;
  }
  return `<div class="hero-page sky-page"><header class="page-head"><p class="small"><a href="#/hero">← ${H('hero.title')}</a></p>
      <h1>${H('sky.title')}</h1><p class="muted">${H('sky.lead')}</p></header>
    <div class="sky-wrap">
      <section class="rpg-win sky-board"><div class="sky-left"><b>★ ${st.left}</b><small>${H('sky.left')}</small></div>
        <svg viewBox="-4 -4 108 112" class="sky-svg" role="group" aria-label="${esc(T('sky.title'))}">${lines}${nodes}</svg></section>
      <aside class="sky-side">
        <section class="rpg-win">${panel}</section>
        <section class="rpg-win sky-how"><h2 class="rpg-h">${H('sky.how')}</h2><ul>
          <li><span>${H('sky.src.lv')}</span><b>★ ${st.lv}</b></li><li><span>${H('sky.src.lesson')}</span><b>★ ${st.lessons}</b></li><li><span>${H('sky.src.mission')}</span><b>★ ${st.missions}</b></li>
          <li class="sum"><span>${H('sky.spent')}</span><b>−★ ${st.spent}</b></li></ul></section>
      </aside></div></div>`;
}

/* ---------- the status page ---------- */
function win(title, body, cls = '') { return `<section class="rpg-win ${cls}"><h2 class="rpg-h">${title}</h2>${body}</section>`; }
export function heroHTML() {
  const h = heroOf(C.S.progress), me = rec(), titles = titlesOf(h), tr = trophiesOf(h), cur = titles.some(x => x.id === me.t) ? me.t : 'novice';
  const status = win(H('hero.status'), `<div class="hero-top">
      <div class="hero-av">${heroSVG(heroPublic(C.S.progress), 168, esc(myName()))}<a class="btn btn-ghost btn-sm" href="#/hero/edit">${I.palette}${H('hero.draw')}</a></div>
      <div class="hero-st"><p class="hero-name">${esc(myName())}</p>
        <p class="hero-title">〈${esc(titleName(cur))}〉</p>
        <p class="hero-lv">Lv <b>${h.lv}</b> <small>/ ${LV_TOP}</small><span class="hero-atk">${ic('sword')} ${H('hero.atk')} <b>${h.atk}</b></span></p>
        ${xpBarHTML(h.xp)}
        <p class="small"><a class="btn btn-ghost btn-sm" href="#/hero/sky">★ ${H('sky.title')} · ${H('sky.leftN', { n: starsOf(C.S.progress).left })}</a></p>
        <label class="fld hero-tsel"><span>${H('hero.titleSel')}</span><select data-hero-title>${titles.map(x => `<option value="${x.id}" ${x.id === cur ? 'selected' : ''}>${esc(T(x.key, x.vars))}</option>`).join('')}</select></label>
        <p class="muted small">${H('hero.titleTip', { n: titles.length })}</p></div></div>
      <p class="muted small hero-look">${ic('sparkle')} ${H('hero.lookTip')}</p>${backsHTML(h.lv, me.bg)}`);
  const held = heroPublic(C.S.progress).h;
  const equip = win(H('hero.equip'), `<p class="muted small">${H('hero.equipTip')}</p><ul class="hero-weapons">${RK_CHAPTERS.map(ch => { const w = h.w[ch], nx = weaponNext(w), on = w.form > 0;
      const up = (k, x) => x ? `<small class="hero-up ${k}">${ic(k === 'mat' ? 'sparkle' : 'up')} ${H(k === 'mat' ? 'hero.nextMat' : 'hero.nextForm', { tier: tierName(x.tier), rank: x.rank, w: weaponName(ch, x.form, x.m) })}</small>` : '';
      return `<li class="${on ? 'f' + w.form + ' m' + w.mat : 'none'}">${weaponSVG(WEAPON_OF[ch], w.form, w.mat, 40)}<div><b>${on ? esc(weaponName(ch, w.form, w.mat)) : `<span class="muted">${H('hero.noWeapon', { w: T(`hero.w.${WEAPON_OF[ch]}`) })}</span>`}</b>
        <small class="mono">${esc(SYNTAX_OF[ch])}${on ? ` · ${esc(T('hero.atk'))} ${atkOf(w)}` : ''}</small>${nx.mat || nx.form ? up('mat', nx.mat) + up('form', nx.form) : `<small class="muted">${H('hero.max')}</small>`}${gridHTML(ch, w)}</div>${on ? (held === ch ? `<span class="hero-held">${ic('hand')} ${H('hero.holding')}</span>` : `<button type="button" class="btn btn-ghost btn-xs hero-hold" data-hero-hold="${ch}">${I.hand}${H('hero.hold')}</button>`) : ''}</li>`; }).join('')}</ul>
    <p class="small"><a href="#/rank">${H('hero.toRank')} →</a></p>`);
  const q = h.q, bar = (n, m) => `<span class="hero-bar"><i style="width:${m ? Math.round(n / m * 100) : 0}%"></i></span><b>${n} / ${m}</b>`;
  const quest = win(H('hero.quest'), `<div class="hero-q">
      <div><h3>HackerRank</h3>${['sel', 'rel', 'agg'].map(a => `<p class="hero-qrow"><span>${H('hr.area.' + a)}</span>${bar(q.areas[a].n, q.areas[a].m)}</p>`).join('')}
        <p class="hero-qrow boss"><span>${ic('skull')} ${H('hero.boss')}</span><b>${q.mockBest === null ? H('hero.notYet') : H('hero.bossBest', { n: q.mockBest })}</b></p><a class="btn btn-ghost btn-sm" href="#/hr">${H('hero.go')}</a></div>
      <div><h3>paiza</h3><p class="hero-pz">${[1, 2, 3, 4, 5].map(lv => `<span class="${q.pzCleared.includes(lv) ? 'on' : ''}">Lv${lv}</span>`).join('')}</p>
        <p class="small">${q.pzLv ? H('hero.pzLv', { n: q.pzLv }) : H('hero.notYet')}</p><a class="btn btn-ghost btn-sm" href="#/pz">${H('hero.go')}</a></div></div>`);
  const shelf = win(`${H('hero.trophies')} <small>${tr.length} / ${TROPHIES.length}</small>`, TROPHY_GROUPS.map(g => { const list = TROPHIES.filter(x => x[2] === g);
      return `<h3 class="hero-trg">${H('hero.grp.' + g)} <small>${list.filter(([id]) => tr.includes(id)).length} / ${list.length}</small></h3><ul class="hero-tr">${list.map(([id, tier]) => { const ok = tr.includes(id);
      return `<li class="${ok ? 'on' : ''} t${tier}" title="${esc(T(`hero.tr.${id}.d`))}">${ok ? cupHTML(tier) : `<span class="cup" aria-hidden="true">${I.lock}</span>`}<b>${ok ? H(`hero.tr.${id}.n`) : H('hero.locked')}</b><small>${H(`hero.tr.${id}.d`)}</small></li>`; }).join('')}</ul>`; }).join(''));
  return `<div class="hero-page"><header class="page-head"><h1>${ic('sword')} ${H('hero.title')}</h1><p class="muted">${H('hero.lead')}</p><p class="small"><a class="btn btn-ghost btn-sm" href="#/hero/dex">${monSVG('basics.0.2', 18)} ${H('mon.dex')} ${dexCount(C.S.progress)} / ${MON_IDS.length}</a></p></header>
    <div class="hero-grid">${status}${growHTML()}</div>${palHTML()}${quest}${boxHTML("page")}${equip}${shelf}${partyHTML()}</div>`;   // the weapons get the whole width: two ways up each
}

/* ---------- the monster book (モンスター図鑑, #/hero/dex): the monsters of the things sent to the class, met when done ---------- */
/** the day a monster was met, in the student's language ("easy" is not a locale: it would throw) */
const dexDate = at => { try { return new Date(at).toLocaleDateString(htmlLang(L())); } catch (e) { return ''; } };
export function dexHTML() {
  const p = C.S.progress, n = dexCount(p), when = id => dexDate(p.dex[id]);
  const fams = MON_FAMS.map(f => { const ids = MON_IDS.filter(id => id.startsWith(f + '.')), got = ids.filter(id => dexHas(p, id)).length;
    return `<section class="rpg-win dex-fam"><h2 class="rpg-h">${H('mon.fam.' + f)} <small>${got} / ${ids.length}</small></h2>
      <div class="dex-grid">${[0, 1, 2].map(line => `<div class="dex-line">${[1, 2, 3].map(tier => { const id = `${f}.${line}.${tier}`, ok = dexHas(p, id);
        return `<figure class="dex-cell ${ok ? 'on' : ''}">${monSVG(id, 64, { shadow: !ok, label: ok ? esc(T(monKey(id))) : '' })}<figcaption><b>${ok ? H(monKey(id)) : '？？？'}</b><small>${monStars(tier)}${ok ? ` · ${esc(when(id))}` : ''}</small></figcaption></figure>`; }).join('')}</div>`).join('')}</div></section>`; }).join('');
  const db = p.dexBoss || {}, bosses = [...RAID_SKINS.cpu, ...RAID_SKINS.teacher], nb = bosses.filter(s => db[s]).length;
  const bossWin = `<section class="rpg-win dex-fam dex-boss"><h2 class="rpg-h">${H('mon.bosses')} <small>${nb} / ${bosses.length}</small></h2><p class="muted small">${H('mon.bossLead')}</p>
      <div class="dex-bgrid">${bosses.map(s => { const ok = !!db[s];
        return `<figure class="dex-cell ${ok ? 'on' : ''}"><span class="${ok ? '' : 'boss-shadow'}">${raidSVG(s, 72, ok ? esc(T(raidSkinKey(s))) : '')}</span><figcaption><b>${ok ? H(raidSkinKey(s)) : '？？？'}</b>${ok ? `<small>${esc(dexDate(db[s]))}</small>` : ''}</figcaption></figure>`; }).join('')}</div></section>`;
  return `<div class="hero-page dex-page"><header class="page-head"><p class="small"><a href="#/hero">← ${H('hero.title')}</a></p><h1>${monSVG('basics.0.2', 28)} ${H('mon.dex')} <small>${n} / ${MON_IDS.length}</small></h1>
      <p class="muted">${H('mon.dexLead')}</p><p class="small"><a href="#/live">${H('mon.toTasks')} →</a></p></header>${fams}${bossWin}</div>`;
}

/* ---------- the party: the class's avatars (Supabase class_heroes) ---------- */
const party = { cid: null, rows: undefined, at: 0 };
export function loadParty(force) {
  const k = C.S.klass; if (!k || !C.backend.enabled) return;
  if (party.cid !== k.id) Object.assign(party, { cid: k.id, rows: undefined, at: 0 });
  if (party.rows === 'loading' || (!force && party.rows !== undefined && Date.now() - party.at < 60000)) return;
  party.rows = 'loading';
  C.backend.classHeroes(k.id).then(r => {
    party.rows = r;
    // this student's own look, as the class has it: newer when changed on another device or reset by the teacher
    const own = Array.isArray(r) && ready ? r.find(x => x.nickname === k.nickname) : null;
    if (own && heroAdopt(C.S.progress, own.hero)) C.save();
  }, () => { party.rows = null; }).then(() => { party.at = Date.now(); if (C.S.route.view === 'hero' || C.S.route.kind === 'rank') C.render(); });
}
/** nickname → public hero, for the class (empty until loaded) */
export function classHeroMap() {
  loadParty();
  const m = new Map();
  if (!heroOn()) return m;
  if (Array.isArray(party.rows)) party.rows.forEach(r => { const x = heroClean(r.hero); if (x && typeof r.nickname === 'string') m.set(r.nickname, x); });
  if (C.S.klass) m.set(C.S.klass.nickname, heroPublic(C.S.progress));
  return m;
}
function partyHTML() {
  if (!C.S.klass || !C.backend.enabled) return win(H('hero.party'), `<p class="muted small">${H('hero.partyNeed')}</p>`);
  const m = classHeroMap(), rows = [...m.entries()].sort((a, b) => (b[1].lv - a[1].lv) || (b[1].tr - a[1].tr));
  const body = party.rows === 'loading' || party.rows === undefined ? `<p class="muted small">${H('rk.loading')}</p>`
    : party.rows === null ? `<p class="muted small">${H('hero.partyDb')}</p>`
      : `<ul class="hero-party">${rows.map(([n, x]) => `<li class="${n === C.S.klass.nickname ? 'me' : ''}">${heroSVG(x, 84, esc(n))}<b>${esc(n)}</b><small>〈${esc(titleName(x.t))}〉</small><small>Lv ${+x.lv || 0} · ${ic('trophy')} ${+x.tr || 0}</small>
          <span class="hero-mini">${(w => RK_CHAPTERS.map(ch => weaponSVG(WEAPON_OF[ch], w[ch].form, w[ch].mat, 16)).join(''))(weaponsFromCode(x.w3))}</span></li>`).join('')}</ul>`;
  return win(`${H('hero.party')} <small>${C.S.klass ? esc(C.S.klass.name) : ''}</small>`, `<p class="muted small">${H('hero.partyLead')}</p>${body}`);
}

/* ---------- the avatar editor ---------- */
const ed = { cells: null, c: '1b1b25', tool: 'pen', mirror: false, undo: [], down: false, what: '', base: false, csv: '', msg: '', fromDraft: false };
const BASE = PALETTE.slice(1, 16).map(x => x.slice(1));
const trophyN = () => trophiesOf(heroOf(C.S.progress)).length;
const isOpen = c => !SPECIAL[c] || SPECIAL_NEED[c] <= trophyN();
/* a drawing not saved yet stays in this browser (leaving the page or reloading does not lose it) */
const DRAFT = 'sqlp.avDraft';
const cellOk = c => c === '' || /^[0-9a-f]{6}$/.test(c) || (typeof c === 'string' && c.length === 1 && !!SPECIAL[c]);
function draftGet() {
  try { const d = JSON.parse(localStorage.getItem(DRAFT) || 'null'); return d && Array.isArray(d.cells) && d.cells.length === AV * AV && d.cells.every(cellOk) ? d.cells : null; } catch (e) { return null; }
}
const draftDel = () => { try { localStorage.removeItem(DRAFT); } catch (e) { /* private window */ } };
const savedCells = () => (avCells(rec().a) || avCells(AV_TEMPLATES.knight)).slice();
const dirty = () => !!ed.cells && ed.cells.join() !== savedCells().join();
/** after every change: keep the drawing if it is not the saved one */
function keepDraft() {
  if (!ed.cells) return;
  if (!dirty()) { draftDel(); return; }
  try { localStorage.setItem(DRAFT, JSON.stringify({ cells: ed.cells, at: Date.now() })); } catch (e) { /* private window */ }
}
/* ---------- マイコレクション: the drawings the student made, at most BOX_MAX (progress.hero.box = [{ a, at }], this browser) ---------- */
const BOX_MAX = 5;
const boxOf = () => { const me = rec(); me.box = (Array.isArray(me.box) ? me.box : []).filter(x => x && avOk(x.a)).slice(0, BOX_MAX); return me.box; };
const inBox = a => boxOf().some(x => x.a === a);
/** put a drawing (encoded) in the collection: false if it is full (nothing is pushed out) */
function boxAdd(a) {
  if (inBox(a)) return true;
  const box = boxOf();   // (after inBox: rec() makes progress.hero anew each time)
  if (box.length >= BOX_MAX) return false;
  box.unshift({ a, at: Date.now() }); C.save(); return true;
}
function boxHTML(where) {
  const box = boxOf(), cur = rec().a, full = box.length >= BOX_MAX;
  const slots = Array.from({ length: BOX_MAX }, (_, i) => { const x = box[i];
    if (!x) return `<li class="av-slot empty"><span>${i + 1}</span></li>`;
    const on = x.a === cur;
    return `<li class="av-slot ${on ? 'on' : ''}">${avatarSVG(x.a, 56)}${on ? `<small class="av-slot-now">${H('hero.boxNow')}</small>` : ''}
      <span class="av-slot-btns">${where === 'edit' ? `<button type="button" class="btn btn-ghost btn-xs" data-hero-do="boxLoad" data-i="${i}" title="${esc(T('hero.boxLoadTip'))}">${I.palette}${H('hero.boxLoad')}</button>` : ''}
        ${on ? '' : `<button type="button" class="btn btn-ghost btn-xs" data-hero-do="boxUse" data-i="${i}">${I.check}${H('hero.boxUse')}</button>`}
        ${where === 'edit' ? `<button type="button" class="btn btn-ghost btn-xs av-slot-del" data-hero-do="boxDel" data-i="${i}" title="${esc(T('hero.boxDel'))}" aria-label="${esc(T('hero.boxDel'))}">${I.trash}</button>` : ''}</span></li>`; }).join('');
  if (where !== 'edit' && !box.length) return '';
  return `<div class="rpg-win av-box"><h2 class="rpg-h">${H('hero.box', { n: box.length, m: BOX_MAX })}</h2><ul class="av-slots">${slots}</ul>
    ${where === 'edit' ? `<div class="row-btns left"><button type="button" class="btn btn-ghost btn-sm" data-hero-do="boxPut" ${full ? 'disabled' : ''}>${I.save}${H('hero.boxPut')}</button></div><p class="av-sub">${H(full ? 'hero.boxFull' : 'hero.boxNote', { m: BOX_MAX })}</p>` : ''}</div>`;
}
function swatch(c, label, extra = '') {
  const lock = !isOpen(c), on = ed.tool !== 'erase' && ed.c === c;
  const tip = lock ? T('hero.colorLock', { n: SPECIAL_NEED[c] }) : label;
  return `<button type="button" class="${on ? 'on' : ''} ${lock ? 'lock' : ''} ${SPECIAL[c] ? 'sp' : ''} ${extra}" ${lock ? 'disabled' : ''} data-hero-c="${c}" style="background:${avCss(c)}" title="${esc(tip)}" aria-label="${esc(tip)}" aria-pressed="${on}">${lock ? I.lock : ''}</button>`;
}
export function editHTML() {
  if (ed.cells === null) { const d = draftGet(), saved = savedCells(); ed.cells = d ? d.slice() : saved; ed.fromDraft = !!d && d.join() !== saved.join(); }
  const cells = ed.cells.map((v, i) => `<i data-av="${i}" style="${v ? `background:${avCss(v)}` : ''}"></i>`).join('');
  const tool = (k, icon) => `<button type="button" class="btn btn-ghost btn-sm ${ed.tool === k ? 'on' : ''}" data-hero-tool="${k}" aria-pressed="${ed.tool === k}">${I[icon]}${H('hero.' + k)}</button>`;
  const used = [...new Set(ed.cells.filter(c => c && !SPECIAL[c] && !BASE.includes(c)))].slice(0, 16);
  const cur = ed.c && !SPECIAL[ed.c] ? '#' + ed.c : '#1b1b25';
  const tools = `<div class="row-btns left av-tools">${tool('pen', 'pen')}${tool('fill', 'bucket')}${tool('erase', 'eraser')}
      <button type="button" class="btn btn-ghost btn-sm ${ed.mirror ? 'on' : ''}" data-hero-do="mirror" aria-pressed="${ed.mirror}">${I.mirror}${H('hero.mirror')}</button><button type="button" class="btn btn-ghost btn-sm" data-hero-do="undo" ${ed.undo.length ? '' : 'disabled'}>${I.undo}${H('hero.undo')}</button><button type="button" class="btn btn-ghost btn-sm" data-hero-do="clear">${I.trash}${H('hero.clear')}</button></div>`;
  const palette = `<div class="rpg-win ed-pal"><h2 class="rpg-h">${H('hero.palette')}</h2>
      <p class="av-sub">${H('hero.base')}</p><div class="av-pal">${BASE.map(c => swatch(c, '#' + c.toUpperCase())).join('')}<button type="button" class="clear ${ed.tool === 'erase' ? 'on' : ''}" data-hero-tool="erase" title="${esc(T('hero.erase'))}" aria-label="${esc(T('hero.erase'))}"></button></div>
      <p class="av-sub">${H('hero.free')}</p><div class="av-free"><input type="color" value="${cur}" data-hero-pick aria-label="${esc(T('hero.free'))}"><code data-hero-hex>${esc(cur.toUpperCase())}</code></div>
      ${used.length ? `<p class="av-sub">${H('hero.used')}</p><div class="av-pal">${used.map(c => swatch(c, '#' + c.toUpperCase())).join('')}</div>` : ''}
      <p class="av-sub">${H('hero.special')}</p><div class="av-pal">${Object.keys(SPECIAL).map(c => swatch(c, specialName(c))).join('')}</div></div>`;
  const ai = `<details class="rpg-win hero-ai" ${ed.csv || ed.msg ? 'open' : ''}><summary class="rpg-h">${ic('sparkle')} ${H('hero.ai')}</summary>
      <p class="small muted">${H('hero.aiLead')}</p>
      <ol class="hero-ai-steps">
        <li><label class="fld"><span>${H('hero.aiWhat')}</span><input type="text" data-hero-ai="what" value="${esc(ed.what)}" placeholder="${esc(T('hero.aiWhatPh'))}" maxlength="200"></label>
          <label class="chk"><input type="checkbox" data-hero-ai="base" ${ed.base ? 'checked' : ''}><span>${H('hero.aiBase')}</span></label>
          <button type="button" class="btn btn-ghost btn-sm" data-hero-do="aiCopy">${I.copy}${H('hero.aiCopy')}</button>${aiSpecialHTML()}</li>
        <li><label class="fld"><span>${H('hero.aiPaste')}</span><textarea data-hero-ai="csv" rows="4" spellcheck="false" placeholder="-,-,#1B1B25,#1B1B25,…">${esc(ed.csv)}</textarea></label>
          <div class="row-btns left"><button type="button" class="btn btn-primary btn-sm" data-hero-do="aiLoad">${I.palette}${H('hero.aiLoad')}</button><label class="btn btn-ghost btn-sm">${I.paper}${H('hero.aiFile')}<input type="file" accept=".csv,.txt,text/csv,text/plain" data-hero-ai-file hidden></label></div>
          <div class="hero-ai-msg small" data-hero-ai-msg role="status">${ed.msg}</div></li>
      </ol>
      <details class="small"><summary>${H('hero.aiFormat')}</summary><p class="muted">${H('hero.aiTip', { names: Object.keys(SPECIAL).filter(isOpen).map(specialName).join(', ') || '—' })}</p></details>
      <div class="row-btns left"><button type="button" class="btn btn-ghost btn-sm" data-hero-do="csvOut">${I.download}${H('hero.csvOut')}</button><button type="button" class="btn btn-ghost btn-sm" data-hero-do="csvCopy">${I.copy}${H('hero.csvCopy')}</button></div></details>`;
  const draft = ed.fromDraft ? `<p class="hero-draft small" role="status">${ic('alert')} ${H('hero.draft')} <button type="button" class="btn btn-ghost btn-xs" data-hero-do="dropDraft">${I.undo}${H('hero.draftDrop')}</button></p>` : '';
  // desktop: the canvas and the AI on the left; colours, saving, preview and starting points on the right.
  // phone (one column, see app.css): canvas → colours → save → preview → starting points → AI
  return `<div class="hero-page hero-edit"><header class="page-head"><h1>${ic('palette')} ${H('hero.draw')}</h1><p class="muted">${H('hero.editTip')}</p>${draft}</header>
    <div class="hero-ed">
      <div class="hero-ed-main"><div class="rpg-win ed-canvas"><div class="av-grid ${ed.mirror ? 'mirror' : ''}" data-av-grid style="--n:${AV}">${cells}</div>${tools}</div>${ai}</div>
      <div class="hero-ed-side">${palette}
        <div class="row-btns left ed-save"><button type="button" class="btn btn-primary" data-hero-do="save">${I.save}${H('hero.save')}</button><a class="btn btn-ghost" href="#/hero" data-hero-do="cancel">${H('hero.cancel')}</a></div>
        ${boxHTML('edit')}
        <div class="rpg-win hero-prev ed-prev"><h2 class="rpg-h">${H('hero.preview')}</h2><div data-av-prev>${avatarSVG(ed.cells, 96)}${avatarSVG(ed.cells, 32)}</div></div>
        <div class="rpg-win ed-tpl"><h2 class="rpg-h">${H('hero.tpl')}</h2><div class="av-tpls">${Object.keys(AV_TEMPLATES).map(k => `<button type="button" data-hero-tpl="${k}">${avatarSVG(AV_TEMPLATES[k], 48)}<small>${H(`hero.tpl.${k}`)}</small></button>`).join('')}</div></div>
      </div></div></div>`;
}
function paintAt(i) {
  const x = i % AV, y = Math.floor(i / AV), c = ed.tool === 'erase' ? '' : ed.c;
  let a = ed.cells;
  if (ed.tool === 'fill') { a = avFill(a, x, y, c); if (ed.mirror) a = avFill(a, AV - 1 - x, y, c); }
  else { a = a.slice(); a[i] = c; if (ed.mirror) a[y * AV + (AV - 1 - x)] = c; }
  if (a.join() === ed.cells.join()) return;
  ed.cells = a; drawGrid();
}
function drawGrid() {
  const g = document.querySelector('[data-av-grid]'); if (!g) return;
  g.querySelectorAll('[data-av]').forEach((el, i) => { el.style.background = avCss(ed.cells[i]); });
}
const drawPrev = () => { const p = document.querySelector('[data-av-prev]'); if (p) p.innerHTML = avatarSVG(ed.cells, 96) + avatarSVG(ed.cells, 32); };
const pushUndo = () => { ed.undo.push(ed.cells.slice()); if (ed.undo.length > 40) ed.undo.shift(); };
/** leaving the editor: the drawing not saved yet stays (in this browser) for next time */
const resetEd = () => Object.assign(ed, { cells: null, undo: [], msg: '', csv: '', down: false, fromDraft: false });
export function editLeave() { if (ed.cells) keepDraft(); resetEd(); }

/* ---------- AI: the prompt to copy, and the CSV it gives back ---------- */
// how each special colour looks, for the AI (it only sees the word): the colours of SPECIAL in hero.js
const SP_LOOK = Object.fromEntries(Object.entries(SPECIAL).map(([c, v]) => [c, c === 'n' ? 'a shimmering rainbow (red, yellow, green, blue, purple)'
  : `${{ g: 'shiny metallic gold', h: 'shiny metallic silver', i: 'glossy bright pink', j: 'glossy mint green', k: 'deep starry night blue', l: 'glowing lava orange-red', m: 'sparkling ice-blue crystal' }[c] || 'a shining colour'} (light ${v[1].toUpperCase()}, middle ${v[2].toUpperCase()}, dark ${v[3].toUpperCase()})`]));
/** the special colours this student can use, shown under the copy button (the same ones go into the prompt) */
function aiSpecialHTML() {
  const open = Object.keys(SPECIAL).filter(isOpen), next = Object.keys(SPECIAL).filter(c => !isOpen(c)).sort((a, b) => SPECIAL_NEED[a] - SPECIAL_NEED[b])[0];
  const more = next ? ` <span class="muted">${H('hero.aiSpNext', { n: SPECIAL_NEED[next], name: specialName(next) })}</span>` : '';
  return `<p class="hero-ai-sp small">${open.length ? `${H('hero.aiSp')} ${open.map(c => `<span class="hero-ai-chip"><span class="hero-sw" style="background:${avCss(c)}"></span>${esc(specialName(c))}</span>`).join(' ')}` : H('hero.aiSpNone')}${more}</p>`;
}
function aiPrompt() {
  const what = ed.what.trim() || 'an original hero for a retro RPG, standing and facing forward';
  const open = Object.keys(SPECIAL).filter(isOpen), shut = Object.keys(SPECIAL).filter(c => !isOpen(c));
  const special = open.length ? ['',
    'Special shining colours you may use (this player has unlocked them; they sparkle in the game):',
    ...open.map(c => `- ${specialName(c)}: ${SP_LOOK[c] || ''}`),
    `- To use one, write its word exactly as shown (for example ${specialName(open[0])}) in the cell. The hex values above only describe how it looks; writing them is not the same.`,
    '- Use them as eye-catching highlights (for example a crown, trim, gem, aura or weapon), about 5 to 40 pixels in all. Draw everything else with #RRGGBB.',
    ...(shut.length ? [`- Do not use these names (not unlocked yet): ${shut.map(specialName).join(', ')}. Do not use any other colour names.`] : ['- Do not use any other colour names.'])]
    : ['- Use #RRGGBB colours only (no colour names).'];
  return [`Draw 16x16 pixel art of: ${what}`, '',
    ...(ed.base ? ['Start from my current picture below (same format) and change it as asked.', '```csv', avToCSV(ed.cells), '```', ''] : []),
    'Rules for your answer:',
    '- Output CSV only, in one code block, with no explanation.',
    '- Exactly 16 lines. Each line has exactly 16 values separated by commas.',
    `- Each value is one pixel: a colour as #RRGGBB${open.length ? ', a special colour word from the list below' : ''}, or - for a transparent pixel.`,
    '- Keep the background transparent (-). Draw the subject large and centred, with a dark outline, like a retro game sprite.',
    ...special].join('\n');
}
function aiLoad(text) {
  const r = avFromCSV(text, isOpen), box = document.querySelector('[data-hero-ai-msg]');
  if (!r || !r.colored) { ed.msg = `<p class="bad">${H('hero.aiNone')}</p>`; if (box) box.innerHTML = ed.msg; return; }
  pushUndo(); ed.cells = r.cells; keepDraft();
  const notes = [H('hero.aiDone', { n: r.colored })];
  if (r.rows !== AV) notes.push(H('hero.aiFixRows', { n: r.rows }));
  if (r.cols) notes.push(H('hero.aiFixCols', { n: r.cols }));
  if (r.bad) notes.push(H('hero.aiFixBad', { n: r.bad }));
  if (r.lock) notes.push(H('hero.aiFixLock', { n: r.lock }));
  if (r.colors) notes.push(H('hero.aiFixMany', { n: r.colors }));
  ed.msg = notes.map((x, i) => `<p class="${i ? 'warn' : 'ok'}">${ic(i ? 'alert' : 'check')} ${x}</p>`).join('');
  C.render();
}
function download(name, text) {
  const u = URL.createObjectURL(new Blob([text + '\n'], { type: 'text/csv' })), a = document.createElement('a');
  a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 1000);
}

/* ---------- "you got …!" (after a test, on the next screen) ---------- */
export function heroNews() {
  if (!heroOn()) return '';
  const me = rec(), ids = earnedIds(heroOf(C.S.progress));
  if (!Array.isArray(me.seen) || me.seenV !== 3) { me.seen = ids; me.seenV = 3; C.save(); return ''; }   // the first time (or the first time with the two-way weapons, or with XP — ADR 0022): what was there already is not news
  const fresh = ids.filter(id => !me.seen.includes(id));
  if (!fresh.length) return '';
  if (C.S.route.view === 'know' && C.S.know && !C.S.know.done) return '';   // a knowledge round: on a phone it covered the answers (ADR 0038) — it waits for the result
  const line = id => {
    const [k, a, b] = id.split(':');
    if (k === 'w') { const m = +id.split(':')[3]; return `${weaponSVG(WEAPON_OF[a], +b, m, 32)} ${H('hero.got', { who: myName(), what: weaponName(a, +b, m) })}`; }
    if (k === 'lv') return `${ic('up')} ${H('hero.gotLv', { who: myName(), n: a })}`;
    if (k === 'p') return `<span class="hero-pal-ic">${raidSVG(a, 28)}</span> ${H('pal.got', { name: T(raidSkinKey(a)) })}`;
    if (k === 'b') return `<span class="hero-sw" style="background:linear-gradient(${(BACKS.find(x => x[0] === a) || [])[2]} 58%, ${(BACKS.find(x => x[0] === a) || [])[3]} 58%)"></span> ${H('hero.gotBack', { what: T('hero.bg.' + a) })}`;
    if (k === 'c') return `<span class="hero-sw" style="background:${avCss((+a).toString(36))}"></span> ${H('hero.gotColor')}`;
    return `${cupHTML((TROPHIES.find(x => x[0] === a) || [])[1] || 1)} ${H('hero.gotTrophy', { what: T(`hero.tr.${a}.n`) })}`;
  };
  // the best of each weapon only (an S also gives B and A), the last level and the last colour
  const lastC = fresh.filter(id => id.startsWith('c:')).pop(), lastB = fresh.filter(id => id.startsWith('b:')).pop(), lastP = fresh.filter(id => id.startsWith('p:'))[0], best = {};
  fresh.forEach(id => { const m = /^w:([a-z]+):(\d):(\d)$/.exec(id); if (m) { const v = +m[2] * 10 + +m[3]; if (!best[m[1]] || v > best[m[1]]) best[m[1]] = v; } });
  const shown = fresh.filter(id => { const m = /^w:([a-z]+):(\d):(\d)$/.exec(id), l = /^lv:(\d+)$/.exec(id); return m ? best[m[1]] === +m[2] * 10 + +m[3] : l ? !fresh.includes(`lv:${+l[1] + 1}`) : id.startsWith('c:') ? id === lastC : id.startsWith('b:') ? id === lastB : id.startsWith('p:') ? id === lastP : true; });
  const adv = getMode() === 'adv', here = C.S.route.view === 'hero' && !C.S.route.sub;
  return `<div class="rpg-msg ${adv ? '' : 'soft'}" ${adv ? 'role="dialog" aria-modal="true"' : 'role="status"'} aria-label="${esc(T('nav.hero'))}" data-hero-news><div class="rpg-win">${heroSVG(heroPublic(C.S.progress), adv ? 84 : 56)}<div>${shown.map(id => `<p>${line(id)}</p>`).join('')}</div>
    <div class="row-btns">${here ? '' : `<a class="btn btn-ghost btn-sm" href="#/hero" data-hero-do="newsOk">${H('hero.see')}</a>`}<button type="button" class="btn btn-primary btn-sm" data-hero-do="newsOk" autofocus>${adv ? '▼ ' : ''}${H('hero.ok')}</button></div></div></div>`;
}
/** after the news was put on the page: the message window takes the keyboard (Tab stays in it, Esc closes it) */
export function heroNewsFocus() {
  const n = document.querySelector('[data-hero-news]:not(.soft)'); if (!n) return;
  const b = n.querySelector('button[data-hero-do="newsOk"]'); if (b && !n.contains(document.activeElement)) b.focus({ preventScroll: true });
}
function closeNews() {
  const me = rec(); me.seen = earnedIds(heroOf(C.S.progress)); C.save();
  const n = document.querySelector('[data-hero-news]'); if (n) n.remove();
}

/* ---------- the class sees the public part: saved to members.hero when it changes ---------- */
let sent = '', sendT = 0, ready = false, failS = '', failAt = 0;
export function heroSync() {
  const k = C.S.klass; if (!k || !C.backend.enabled || !heroOn() || !ready) return;
  const pub = heroPublic(C.S.progress), s = k.id + JSON.stringify(pub);
  if (s === sent || (s === failS && Date.now() - failAt < 5 * 60000)) return;   // a failed save is tried again after 5 minutes (or when it changes)
  clearTimeout(sendT);
  const failed = () => { failS = s; failAt = Date.now(); };
  sendT = setTimeout(() => { C.backend.saveHero(k.id, pub).then(ok => { if (!ok) return failed(); sent = s; failS = ''; const m = party.rows; if (Array.isArray(m)) { const r = m.find(x => x.nickname === k.nickname); if (r) r.hero = pub; } }, failed); }, 1500);
}
/**
 * Once the class log has been read (student.js restoreFromServer): the look saved in the class (srv = this student's
 * members.hero) comes onto this device if it is newer, what came from another device is not news, and saving starts.
 * Before this, a new device would have sent its empty look over the one the class had. true if the look changed.
 */
export function heroReady(srv, restored) {
  const changed = srv ? heroAdopt(C.S.progress, srv) : false;
  if (changed || restored) { const me = rec(); if (Array.isArray(me.seen)) me.seen = [...new Set([...me.seen, ...earnedIds(heroOf(C.S.progress))])]; C.save(); }
  ready = true;
  heroSync();
  return changed;
}

/* ---------- events ---------- */
if (typeof document !== 'undefined') {
  document.addEventListener('input', e => {
    const t = e.target; if (!C || !t.dataset) return;
    if (t.dataset.heroAi === 'what') ed.what = t.value;
    else if (t.dataset.heroAi === 'csv') ed.csv = t.value;
    else if (t.dataset.heroAi === 'base') ed.base = t.checked;
    else if (t.dataset.heroPick !== undefined) { ed.c = t.value.slice(1).toLowerCase(); if (ed.tool === 'erase') ed.tool = 'pen'; const h = document.querySelector('[data-hero-hex]'); if (h) h.textContent = t.value.toUpperCase(); document.querySelectorAll('.av-pal button.on').forEach(x => { x.classList.remove('on'); x.setAttribute('aria-pressed', 'false'); }); }
  });
  document.addEventListener('change', e => {
    const t = e.target; if (!C || !t.matches) return;
    if (t.matches('[data-hero-ai="base"]')) { ed.base = t.checked; return; }
    if (t.matches('[data-hero-pick]')) { C.render(); return; }
    if (t.matches('[data-hero-ai-file]') && t.files && t.files[0]) { t.files[0].text().then(x => { ed.csv = x.slice(0, 20000); aiLoad(ed.csv); }); return; }
  });
  document.addEventListener('change', e => {
    const s = e.target.closest && e.target.closest('[data-hero-title]'); if (!s || !C) return;
    const me = rec(); me.t = s.value; me.at = Date.now(); C.save(); heroSync(); C.render();
  });
  const cellOf = e => { const el = document.elementFromPoint(e.clientX, e.clientY); return el && el.closest && el.closest('[data-av]'); };
  document.addEventListener('pointerdown', e => {
    const c = e.target.closest && e.target.closest('[data-av]'); if (!c || !C) return;
    e.preventDefault(); pushUndo(); ed.down = true; paintAt(+c.dataset.av);
  });
  document.addEventListener('pointermove', e => { if (!ed.down || ed.tool === 'fill') return; const c = cellOf(e); if (c) paintAt(+c.dataset.av); });
  const strokeEnd = () => { if (!ed.down) return; ed.down = false; drawPrev(); keepDraft(); const u = document.querySelector('[data-hero-do="undo"]'); if (u) u.disabled = !ed.undo.length; };
  document.addEventListener('pointerup', strokeEnd);
  document.addEventListener('pointercancel', strokeEnd);
  window.addEventListener('blur', strokeEnd);   // the button let go outside the window
  document.addEventListener('keydown', e => {
    const n = document.querySelector('[data-hero-news]'); if (!n || !C) return;
    if (e.key === 'Escape') { e.preventDefault(); closeNews(); return; }
    if (e.key !== 'Tab' || n.classList.contains('soft')) return;
    const f = [...n.querySelectorAll('a[href], button:not([disabled])')]; if (!f.length) return;
    const i = f.indexOf(document.activeElement);
    if (i < 0 || (!e.shiftKey && i === f.length - 1) || (e.shiftKey && i === 0)) { e.preventDefault(); f[i < 0 || !e.shiftKey ? 0 : f.length - 1].focus(); }
  });
  document.addEventListener('keydown', e => { const g = e.target.closest && e.target.closest('g[data-hero-do][role="button"]'); if (g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); g.dispatchEvent(new MouseEvent('click', { bubbles: true })); } });   // a star of the board by keyboard
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-hero-c], [data-hero-tool], [data-hero-do], [data-hero-tpl], [data-hero-hold]'); if (!b || !C) return;
    if (b.dataset.heroHold) { const me = rec(); me.h = b.dataset.heroHold; me.at = Date.now(); C.save(); heroSync(); return C.render(); }
    if (b.dataset.heroC !== undefined) { ed.c = b.dataset.heroC; if (ed.tool === 'erase') ed.tool = 'pen'; return C.render(); }
    if (b.dataset.heroTool) { ed.tool = b.dataset.heroTool; return C.render(); }
    if (b.dataset.heroTpl) { const t = avCells(AV_TEMPLATES[b.dataset.heroTpl]); if (ed.cells.join() !== t.join() && !confirm(T('hero.tplConfirm'))) return; pushUndo(); ed.cells = t.slice(); keepDraft(); return C.render(); }
    const d = b.dataset.heroDo;
    if (d === 'mirror') { ed.mirror = !ed.mirror; return C.render(); }
    if (d === 'undo') { if (ed.undo.length) ed.cells = ed.undo.pop(); keepDraft(); return C.render(); }
    if (d === 'clear') { if (!confirm(T('hero.clearConfirm'))) return; pushUndo(); ed.cells = avCells(AV_EMPTY).slice(); keepDraft(); return C.render(); }
    if (d === 'dropDraft') { pushUndo(); ed.cells = savedCells(); ed.fromDraft = false; draftDel(); return C.render(); }
    if (d === 'aiCopy') { copyText(aiPrompt(), () => C.toast && C.toast(T('hero.aiCopied'))); return; }
    if (d === 'aiLoad') { const ta = document.querySelector('[data-hero-ai="csv"]'); ed.csv = ta ? ta.value : ed.csv; aiLoad(ed.csv); return; }
    if (d === 'csvOut') { download('avatar.csv', avToCSV(ed.cells)); return; }
    if (d === 'csvCopy') { copyText(avToCSV(ed.cells), () => C.toast && C.toast(T('hero.csvCopied'))); return; }
    if (d === 'save') { const me = rec(); me.a = avEncode(ed.cells); me.at = Date.now(); const kept = boxAdd(me.a); C.save(); heroSync(); resetEd(); draftDel(); if (C.toast) C.toast(T(kept ? 'hero.savedBox' : 'hero.savedFull', { m: BOX_MAX })); location.hash = '#/hero'; return; }
    if (d === 'boxPut') { const a = avEncode(ed.cells); if (inBox(a)) { C.toast && C.toast(T('hero.boxHas')); return; } if (!boxAdd(a)) { C.toast && C.toast(T('hero.boxFull', { m: BOX_MAX })); return; } C.toast && C.toast(T('hero.boxPutDone')); return C.render(); }
    if (d === 'boxLoad') { const x = boxOf()[+b.dataset.i]; if (!x) return; pushUndo(); ed.cells = avCells(x.a).slice(); keepDraft(); C.render(); window.scrollTo(0, 0); return; }
    if (d === 'boxUse') { const x = boxOf()[+b.dataset.i]; if (!x) return; const me = rec(); me.a = x.a; me.at = Date.now(); C.save(); heroSync(); if (ed.cells) { ed.cells = avCells(x.a).slice(); draftDel(); ed.fromDraft = false; } C.toast && C.toast(T('hero.saved')); return C.render(); }
    if (d === 'boxDel') { const box = boxOf(), x = box[+b.dataset.i]; if (!x || !confirm(T('hero.boxDelConfirm'))) return; box.splice(+b.dataset.i, 1); C.save(); return C.render(); }
    if (d === 'cancel') { if (dirty() && !confirm(T('hero.cancelConfirm'))) { e.preventDefault(); return; } resetEd(); draftDel(); return; }
    if (d === 'skySel') { C.S.skySel = b.dataset.id; return C.render(); }
    if (d === 'skyOpen') { const id = b.dataset.id; if (skyOpen(C.S.progress, id)) { const r = rewardOf(id), me = rec(); if (isSk(r)) { C.S.progress.qbSk = Object.assign({}, C.S.progress.qbSk, { [r.k === 'st' ? 's' : 'k']: r.v }); } else if (r.k === 'bg') me.bg = r.v; else if (r.k === 'au') me.au = r.v; else me.t = 's_' + r.v; me.at = Date.now(); C.save(); heroSync(); C.toast(T('sky.got', { what: rewardName(id) })); } return C.render(); }
    if (d === 'skyUse') { const r = rewardOf(b.dataset.id), me = rec(); if (r.k === 'bg') me.bg = r.v; else if (r.k === 'au') me.au = r.v; else me.t = 's_' + r.v; me.at = Date.now(); C.save(); heroSync(); return C.render(); }
    if (d === 'au') { const me = rec(); me.au = b.dataset.au || ''; me.at = Date.now(); C.save(); heroSync(); return C.render(); }
    if (d === 'pal') { const me = rec(); me.pal = b.dataset.pal === 'none' ? 'none' : b.dataset.pal; me.at = Date.now(); C.save(); heroSync(); return C.render(); }
    if (d === 'bg') { const me = rec(); me.bg = b.dataset.bg; me.at = Date.now(); C.save(); heroSync(); return C.render(); }
    if (d === 'newsOk') { closeNews(); if (b.tagName !== 'A') e.preventDefault(); }
  });
}
