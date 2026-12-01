/* =========================================================
 * rank-ui.js — the screens of the rank tests (ランクテスト): the list (#/rank),
 * a test (#/rank/<subject>/<tier>) and its result. The rules and scores are in rank.js.
 * student.js gives this module its state and a few helpers with installRank().
 * ========================================================= */
import { RK_COUNT, RK_TIME_BONUS, RK_SEC, RK_TIERS, RK_CHAPTERS, RK_RANKS, RK_FROM, rankKey, rankParse, rankOf, rankToNext, rankProblems, rankScore, rankRow, rankBetter, totalBoardHTML, RK_PTS, rankTyped, anonNameHTML } from './rank.js';
import { htmlLang, t, th, esc } from './i18n.js';
import { I, highlightSQL, lessonTitleHTML, problemHTML } from './ui.js';
import { LESSON_BY_KEY, randomCode } from './engine.js';
import * as backend from './backend.js';

/** from student.js: { S, render, save, chName, workspaceHTML, asgHit, ruCleared } */
let C = null;
export function installRank(ctx) { C = ctx; }
const L = () => C.S.settings.lang;
const T = (k, v) => t(k, L(), v);
const H = (k, v) => `<span class="tx">${th(k, L(), v && Object.fromEntries(Object.entries(v).map(([a, b]) => [a, esc(b)])))}</span>`;
export const rkTicking = () => !!rkTick;

/* ---------- the class ranking for students (Supabase rank_board): on the result page ---------- */
const boards = {};   // test → { rows } | { loading: true }
function loadBoard(test) {
  if (!C.S.klass || !backend.enabled) return;
  boards[test] = { loading: true };
  backend.rankBoard(C.S.klass.id, test).then(rows => { boards[test] = { rows }; }, () => { boards[test] = { rows: null }; })
    .then(() => { if (C.S.session && C.S.session.test === test && C.S.session.phase === 'done') C.render(); });
}
function boardHTML(test) {
  const b = boards[test];
  if (!C.S.klass || !b || b.rows === null) return '';   // not in a class, or the database has no rank_board yet
  if (b.loading) return `<section class="card rk-cboard"><h3>${H('rk.board')}</h3><p class="muted small">${H('rk.loading')}</p></section>`;
  const rows = b.rows, place = []; rows.forEach((r, i) => { place[i] = i && rows[i - 1].score === r.score && !!rows[i - 1].passed === !!r.passed ? place[i - 1] : i + 1; });
  const mi = rows.findIndex(r => r.me), show = rows.map((r, i) => i).filter(i => i < 10 || i === mi);
  return `<section class="card rk-cboard"><h3>${H('rk.board')}</h3><p class="muted small">${H('rk.boardSub')}</p>
    ${mi >= 0 ? `<p class="rk-myplace">${H('rk.myPlace', { n: place[mi], m: rows.length })}</p>` : ''}
    ${rows.length ? `<table class="wtable rk-board"><tbody>${show.map(i => { const r = rows[i];
      return `${i === mi && mi >= 10 ? '<tr><td colspan="4" class="muted">⋯</td></tr>' : ''}<tr class="${r.me ? 'me' : ''}"><td class="n">${place[i]}</td><td><span class="rk-who">${C.avatar && r.nickname ? C.avatar(r.nickname) : ''}${anonNameHTML(r, L())}</span>${r.me ? ` <span class="tag">${H('rk.you')}</span>` : ''}</td><td>${rkBadge(r.rank, r.passed)}</td><td class="n"><b>${r.score}</b></td></tr>`; }).join('')}</tbody></table>`
      : `<p class="muted small">${H('rk.boardNone')}</p>`}</section>`;
}

/* ---------- 総合ランキング (Supabase rank_total): on the rank hub, this class or every class ---------- */
const totals = { scope: 'class', class: undefined, all: undefined, at: {} };
function loadTotal(scope) {
  if (!C.S.klass || !backend.enabled) return;
  if (totals[scope] === 'loading' || (totals[scope] !== undefined && Date.now() - (totals.at[scope] || 0) < 30000)) return;
  totals[scope] = 'loading';
  backend.rankTotal(C.S.klass.id, scope === 'all').then(rows => { totals[scope] = rows; }, () => { totals[scope] = null; })
    .then(() => { totals.at[scope] = Date.now(); if (C.S.route.kind === 'rank' && !C.S.route.test) C.render(); });
}
export function rkScope(v) { totals.scope = v === 'all' ? 'all' : 'class'; loadTotal(totals.scope); C.render(); }
function totalHTML() {
  if (!C.S.klass || !backend.enabled) return '';
  loadTotal(totals.scope);
  const rows = totals[totals.scope];
  return `<section class="card">${totalBoardHTML(rows === 'loading' || rows === undefined ? [] : rows, { lang: L(), all: totals.scope === 'all', top: 20, act: 'rkScope', avatar: C.avatar, state: rows === 'loading' || rows === undefined ? 'loading' : null })}
    <p class="muted small rk-anonhint">🔒 ${H('rk.anonHint')} <button type="button" class="btn btn-ghost btn-sm" data-act="classInfo">${H('rk.anonHintBtn')}</button></p></section>`;
}

/* ---------- rank tests (#/rank, #/rank/<subject>/<tier>): how many ordering problems within a time limit, like e-typing's level check ---------- */
/** records of the first version (one test per tier, a different score) are dropped */
const rkClean = () => { const r = C.S.progress.rank, old = Object.keys(r || {}).filter(k => !rankParse(k)); if (old.length) { old.forEach(k => delete r[k]); C.save(); } };
/** a rank badge; passes add "(with passes)": the rank is not complete */
const rkBadge = (rank, passed, size = 'sm') => `<span class="rk-badge ${size} r-${rank}">${rank}</span>${passed ? `<span class="rk-withpass">${H('rk.withPass')}</span>` : ''}`;
/* ---------- on your own: the tiers open in turn (初級 → 中級 → 上級) at B or better without passes ---------- */
export const SELF_PASS = 'B';
const histOf = key => (((C.S.progress.rank || {})[key] || {}).hist || []);
const clearsSelf = h => !h.pass && RK_RANKS.indexOf(h.r) >= RK_RANKS.indexOf(SELF_PASS);
/** cleared: on your own, or in a step-up sent by the teacher (C.ruCleared) */
export const tierCleared = (ch, tier) => histOf(rankKey(ch, tier)).some(clearsSelf) || !!(C.ruCleared && C.ruCleared(ch, tier));
export const tierOpen = (ch, tier) => { const i = RK_TIERS.indexOf(tier); return i <= 0 || tierCleared(ch, RK_TIERS[i - 1]); };
const tierName = t => T('rk.tier.' + t).replace(/\{([^|}]+)\|[^}]+\}/g, '$1');
const rkRec = t => ((C.S.progress.rank = C.S.progress.rank || {})[t] = C.S.progress.rank[t] || { best: 0, hist: [] });
let rkTick = null;
export function rkStopTick() { clearInterval(rkTick); rkTick = null; }
const rkMs = ses => Math.min((ses.tEnd || Date.now()) - ses.t0, ses.limit);
const rkLeft = ses => Math.max(0, ses.limit - ((ses.tEnd || Date.now()) - ses.t0));
const rkMin = tier => RK_SEC[tier] / 60;
const fmtMs = ms => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
/** the counts so far: solved · misses · passed */
const rkCountsHTML = ses => { const ok = ses.items.filter(p => ses.done[p.id]).length, ms = Object.values(ses.miss).reduce((x, n) => x + n, 0), ps = ses.items.filter(p => ses.pass[p.id]).length;
  return `<div class="rk-counts"><span class="ok">○ ${H('rk.solved')} <b>${ok}</b></span><span class="ms">× ${H('rk.misses')} <b>${ms}</b></span><span>– ${H('rk.passed')} <b>${ps}</b></span></div>`; };
export function rkStart(test) {
  rkStopTick();
  const { ch, tier } = rankParse(test);
  const seed = randomCode(5), seen = new Set();
  C.S.session = { kind: 'rank', test, ch, tier, seed, seen, limit: RK_SEC[tier] * 1000, phase: 'count', n: 3, items: rankProblems(C.S.engine, ch, tier, seed, RK_COUNT[tier], 0, seen), made: 0, picked: {}, i: 0, done: {}, miss: {}, pass: {}, dur: {}, t0: 0, tShow: 0, tEnd: 0 };
  C.S.session.made = C.S.session.items.length ? C.S.session.items[C.S.session.items.length - 1].rn + 1 : 0;
  C.render(); window.scrollTo(0, 0);
  const ses = C.S.session;
  const tc = Date.now();
  rkTick = setInterval(() => {
    if (C.S.session !== ses) return rkStopTick();
    if (ses.phase === 'count') {
      const n = 3 - Math.floor((Date.now() - tc) / 800);
      if (n > 0) { if (n !== ses.n) { ses.n = n; const c = document.getElementById('rk-count'); if (c) c.textContent = n; } return; }
      ses.phase = 'run'; ses.t0 = ses.tShow = Date.now(); C.render(); return;
    }
    if (ses.phase !== 'run') return;
    if (rkLeft(ses) <= 0) return rkFinish();   // time is up
    const el = document.getElementById('rk-time'); if (el) { el.textContent = fmtMs(rkLeft(ses)); el.parentNode.classList.toggle('low', rkLeft(ses) <= 15000); }
  }, 250);
}
/** to the next problem (after a right answer or a pass); more problems are made as they run out */
export function rkNext() {
  const ses = C.S.session; if (!ses || ses.kind !== 'rank' || ses.phase !== 'run') return;
  if (rkLeft(ses) <= 0) return rkFinish();
  const p = ses.items[ses.i]; ses.dur[p.id] = Date.now() - ses.tShow;
  if (ses.i + 1 >= ses.items.length) return rkFinish();   // the set number of problems: all answered or passed
  ses.i += 1; ses.tShow = Date.now(); C.S.tab = 'user'; C.render(); window.scrollTo(0, 0);
}
/** the end: the time is up (the problem on screen counts only if it was solved) */
function rkFinish() {
  const ses = C.S.session; if (!ses || ses.kind !== 'rank' || ses.phase !== 'run') return;
  ses.left = rkLeft(ses); ses.tEnd = Date.now(); ses.phase = 'done'; rkStopTick();
  const dr = C.S.progress.drafts || {}; Object.keys(dr).forEach(k => { if (/^(o:|f:)?rank:/.test(k)) delete dr[k]; });   // the answers typed or placed during the test
  const cur = ses.items[ses.i]; if (cur && ses.dur[cur.id] === undefined) ses.dur[cur.id] = ses.tEnd - ses.tShow;
  ses.items = ses.items.slice(0, ses.i + 1);   // the problems that were shown
  const solved = ses.items.filter(p => ses.done[p.id]).length;
  const misses = Object.values(ses.miss).reduce((s, n) => s + n, 0), passed = ses.items.filter(p => ses.pass[p.id]).length;
  const r = Object.assign(rankScore(solved, misses, ses.tier, ses.left), { test: ses.test, solved, passed, misses, ms: ses.limit - ses.left, at: Date.now(), n: ses.items.length });
  const nextT = RK_TIERS[RK_TIERS.indexOf(ses.tier) + 1], wasOpen = nextT ? tierOpen(ses.ch, nextT) : true, wasClear = tierCleared(ses.ch, ses.tier);
  const rec = rkRec(ses.test), prev = rec.hist.length ? { score: rec.best, passed: rec.bestP || 0 } : null;
  r.newBest = !!prev && rankBetter(r, prev);
  if (!prev || r.newBest) { rec.best = r.score; rec.bestP = r.passed; }
  rec.hist = [{ s: r.score, r: r.rank, acc: r.acc, ok: r.solved, miss: r.misses, pass: r.passed, at: r.at }, ...rec.hist].slice(0, 10);
  C.save();
  if (C.S.klass && backend.enabled) backend.logAttempt(Object.assign({ class_id: C.S.klass.id }, rankRow(r)));
  loadBoard(ses.test);
  if (!ses.asg) ses.self = { clear: !r.passed && RK_RANKS.indexOf(r.rank) >= RK_RANKS.indexOf(SELF_PASS), next: nextT || null, opened: !!nextT && !wasOpen && tierOpen(ses.ch, nextT), was: wasClear };
  if (ses.asg && C.asgHit) ses.ru = C.asgHit(ses.asgType || 'rank', `${r.rank}${r.passed ? '*' : ''} ${r.score}`, { score: r.score, rank: r.rank, passed: r.passed, solved: r.solved, misses: r.misses });
  ses.res = r; C.render(); window.scrollTo(0, 0);
}
const rkName = ses => `${C.chName(ses.ch)} · ${H('rk.tier.' + ses.tier)}`;
function rankHubHTML() {
  rkClean();
  return `<main class="wrap rk-page">
    <section class="card rk-head"><h1>🏅 ${H('rk.title')}</h1><p class="muted">${H('rk.sub2')}</p>
      <details class="rk-rules-box"><summary>${H('rk.rulesOpen')}</summary><ul class="rk-rules"><li>${H('rk.ruleN', { n: RK_COUNT.beginner, m: rkMin('beginner'), p: RK_PTS.beginner })}</li><li>${H('rk.ruleBonus')}</li><li>${H('rk.rule2short')}</li><li>${H('rk.rule3')}</li><li><b>${H('rk.self.rule', { r: SELF_PASS })}</b></li></ul></details></section>
    ${totalHTML()}
    <section class="rk-cards">${RK_CHAPTERS.map((ch, ci) => `<div class="card rk-chcard" style="--cc:var(--c-${ch})"><h3><span class="rk-chdot"></span>${H('home.chapter', { n: ci + 1 })} ${C.chName(ch)}</h3>
      <div class="rk-tiers">${RK_TIERS.map((t, i) => { const rec = rkRec(rankKey(ch, t)), name = `<small class="rk-tn">${H('rk.tier.' + t)}</small>`;
        if (!tierOpen(ch, t)) return `<span class="rk-cell locked" title="${esc(T('rk.self.locked', { t: tierName(RK_TIERS[i - 1]), r: SELF_PASS }))}">${name}🔒</span>`;
        return `<a class="rk-cell ${tierCleared(ch, t) ? 'cleared' : ''}" href="#/rank/${ch}/${t}">${name}${tierCleared(ch, t) ? '<i class="rk-ok">✓</i>' : ''}${rec.hist.length ? `<span>${rkBadge(rankOf(rec.best), rec.bestP)}</span><b>${rec.best}</b>` : `<span class="rk-try">${H('rk.try')}</span>`}</a>`; }).join('')}</div></div>`).join('')}
      <p class="muted small rk-tierinfo">${RK_TIERS.map(t => `<b>${H('rk.tier.' + t)}</b> ${H('rk.tierLine', { n: RK_COUNT[t], m: rkMin(t) })} · ${H('rk.tierDesc.' + t)}`).join('<br>')}</p></section>
    <section class="card"><h3>${H('rk.ranks')}</h3><div class="rk-scale">${RK_RANKS.map((r, i) => `<span><span class="rk-badge r-${r}">${r}</span><small>${RK_FROM[i]}${i + 1 < RK_RANKS.length ? '–' + (RK_FROM[i + 1] - 1) : '+'}</small></span>`).join('')}</div><p class="muted small">${H('rk.formula2', { p: 10 })}</p></section>
  </main>`;
}
export function rankHTML() {
  const test = C.S.route.test;
  document.title = `${T('rk.title')} · SQL Practice`;
  if (!test) { if (C.S.session && C.S.session.kind === 'rank') { rkStopTick(); C.S.session = null; } return rankHubHTML(); }
  const fresh = !C.S.session || C.S.session.kind !== 'rank' || C.S.session.test !== test, want = rankParse(test);
  if (fresh && want && !tierOpen(want.ch, want.tier)) { const prev = RK_TIERS[RK_TIERS.indexOf(want.tier) - 1];
    return `<main class="wrap narrow"><section class="card empty"><div class="empty-icon">🔒</div><h1>${C.chName(want.ch)} · ${H('rk.tier.' + want.tier)}</h1><p class="muted">${H('rk.self.locked', { t: tierName(prev), r: SELF_PASS })}</p>
      <div class="row-btns"><a class="btn btn-primary" href="#/rank/${want.ch}/${prev}">${H('rk.tier.' + prev)}</a><a class="btn btn-ghost" href="#/rank">${H('rk.back')}</a></div></section></main>`; }
  if (fresh) { rkStopTick(); C.S.session = Object.assign({ kind: 'rank', test, phase: 'ready', items: [], i: 0, done: {}, miss: {}, pass: {}, dur: {} }, rankParse(test)); }
  const ses = C.S.session, tier = ses.tier;
  const head = `<div class="session-head rk-bar"><h1>🏅 ${rkName(ses)}</h1>${ses.phase === 'run' ? `<span class="rk-qn-top">Q${ses.i + 1}<small> / ${ses.items.length}</small></span>${rkCountsHTML(ses)}<span class="rk-time${rkLeft(ses) <= 15000 ? ' low' : ''}">⏱ <b id="rk-time">${fmtMs(rkLeft(ses))}</b></span>
      <button class="btn btn-ghost btn-sm rk-passbtn" data-act="rkPass">${H('rk.pass')} ⏭</button>` : ''}</div>`;
  if (ses.phase === 'ready') return `<main class="wrap narrow">${head}<section class="card rk-ready"><p>${H('rk.readyAbout', { c: T('ch.' + ses.ch).replace(/\{([^|}]+)\|[^}]+\}/g, '$1'), m: rkMin(tier) })}</p><p class="muted">${H('rk.tierDesc.' + tier)}</p>
      <ul class="rk-rules"><li>${H('rk.ruleN', { n: RK_COUNT[tier], m: rkMin(tier), p: RK_PTS[tier] })}</li><li>${H('rk.ruleBonus')}</li><li>${H(rankTyped(tier) ? 'rk.rule2typed' : 'rk.rule2short', { p: RK_PTS[tier] })}</li><li>${H('rk.rule3')}</li></ul>
      <div class="row-btns"><button class="btn btn-primary btn-lg" data-act="rkGo">${H('rk.go')}</button><a class="btn btn-ghost" href="#/rank">${H('rk.back')}</a></div></section></main>`;
  if (ses.phase === 'count') return `<main class="wrap narrow">${head}<section class="card rk-ready"><div class="rk-countdown" id="rk-count">${ses.n}</div><p class="muted center">${H('rk.readySub')}</p></section></main>`;
  if (ses.phase === 'done' && ses.res) return rankDoneHTML(ses);
  const prob = ses.items[ses.i];   // one problem on one screen: the question, the pieces (the time counts)
  return `<main class="wrap narrow rk-run">${head}
    ${ses.miss[prob.id] ? `<p class="rk-misscount">${H('rk.missN', { n: ses.miss[prob.id] })}</p>` : ''}
    <div class="main" id="ws">${C.workspaceHTML(prob)}</div></main>`;
}
function rankDoneHTML(ses) {
  const r = ses.res, next = rankToNext(r.score), rec = rkRec(ses.test);
  const byCh = {};   // by lesson (the test is one subject)
  ses.items.forEach(p => { const ch = p.lesson, b = (byCh[ch] = byCh[ch] || { n: 0, ok: 0, pass: 0, miss: 0, ms: 0 }); b.n++; if (ses.done[p.id]) b.ok++; if (ses.pass[p.id]) b.pass++; b.miss += ses.miss[p.id] || 0; b.ms += ses.dur[p.id] || 0; });
  const chs = Object.keys(byCh), good = c => byCh[c].ok === byCh[c].n && !byCh[c].miss, weak = c => byCh[c].pass || byCh[c].miss >= byCh[c].n;
  const weakLessons = [...new Set(ses.items.filter(p => ses.pass[p.id] || (ses.miss[p.id] || 0) >= 2).map(p => p.lesson))];
  return `<main class="wrap rk-page">
    <section class="card rk-result">
      <small class="muted">${rkName(ses)}</small>
      <div class="rk-main"><span class="rk-badge big r-${r.rank}">${r.rank}</span>${r.passed ? `<span class="rk-withpass big">${H('rk.withPass')}</span>` : ''}<div><small>${H('rk.score')}</small><b class="rk-score">${r.score}</b>${r.newBest ? `<span class="tag ok">${H('rk.newBest')}</span>` : ''}</div></div>
      ${r.passed ? `<p class="rk-passnote">${H('rk.passNote', { r: r.rank })}</p>` : ''}
      ${ses.self && (ses.self.opened || (!ses.self.was && ses.self.next && !tierOpen(ses.ch, ses.self.next)) || (ses.self.clear && !ses.self.was && !ses.self.next)) ? `<p class="ru-msg ${ses.self.clear ? 'ok' : ''}">${ses.self.opened ? `${H('rk.self.unlock', { t: tierName(ses.self.next) })} <a href="#/rank/${ses.ch}/${ses.self.next}">${H('rk.tier.' + ses.self.next)} →</a>` : ses.self.clear ? H('as.ru.allClear') : H('rk.self.need', { t: tierName(ses.self.next), r: SELF_PASS })}</p>` : ''}
      ${ses.ru ? `<p class="ru-msg ${ses.ru.clear ? 'ok' : ''}">${ses.ru.clear ? (ses.ru.next ? H('as.ru.clearNext', { t: T('rk.tier.' + ses.ru.next).replace(/\{([^|}]+)\|[^}]+\}/g, '$1') }) : H('as.ru.allClear')) : H('as.ru.notClear', { r: ses.ru.pass })}</p>` : ''}
      <p class="muted">${next === null ? H('rk.top') : H('rk.toNext', { n: next, r: RK_RANKS[RK_RANKS.indexOf(r.rank) + 1] })}</p>
      <div class="rk-figs"><span><small>${H('rk.solved')}</small><b>${r.solved}</b></span><span><small>${H('rk.acc')}</small><b>${r.acc}%</b></span><span><small>${H('rk.used')}</small><b>${fmtMs(r.ms)}</b></span><span><small>${H('rk.passed')}</small><b>${r.passed}</b></span><span><small>${H('rk.misses')}</small><b>${r.misses}</b></span></div>
      ${r.bonus ? `<p class="rk-bonus">⚡ ${H('rk.bonusGot', { n: r.bonus, t: fmtMs(ses.left) })}</p>` : r.solved >= r.n ? '' : `<p class="muted small">${H('rk.bonusHint')}</p>`}
      <p class="muted small">${H('rk.formula2', { p: RK_PTS[ses.tier] || 10 })}</p>
      ${ses.asg ? `<div class="row-btns"><a class="btn btn-primary" href="#/live">📬 ${H('as.back')}</a></div>` : `<div class="row-btns"><button class="btn btn-primary" data-act="rkAgain">${I.repeat}${H('rk.again')}</button><a class="btn btn-ghost" href="#/rank">${H('rk.back')}</a></div>`}
      ${C.S.klass ? `<p class="muted small">${H('rk.sent')}</p>` : ''}
    </section>
    <div class="rk-side">
      ${boardHTML(ses.test)}
      <section class="card"><h3>${H('rk.byLesson')}</h3><table class="wtable"><thead><tr><th>${H('rk.lesson')}</th><th class="n">${H('rk.solved')}</th><th class="n">${H('rk.passed')}</th><th class="n">${H('rk.misses')}</th><th class="n">${H('rk.perQ')}</th><th></th></tr></thead><tbody>
        ${chs.map(c => { const b = byCh[c]; return `<tr><td><a href="#/lecture/${c}">${lessonTitleHTML(LESSON_BY_KEY[c], L())}</a></td><td class="n">${b.ok}/${b.n}</td><td class="n">${b.pass}</td><td class="n">${b.miss}</td><td class="n">${Math.round(b.ms / b.n / 1000)}s</td><td>${good(c) ? `<span class="tag ok">${H('rk.strong')}</span>` : weak(c) ? `<span class="tag bad">${H('rk.weak')}</span>` : ''}</td></tr>`; }).join('')}
      </tbody></table>
      ${weakLessons.length ? `<p class="small"><b>${H('rk.study')}</b> ${weakLessons.map(k => `<a href="#/lecture/${k}">${lessonTitleHTML(LESSON_BY_KEY[k], L())}</a>`).join('、')}</p>` : `<p class="muted small">${H('rk.noWeak')}</p>`}</section>
      <section class="card"><h3>${H('rk.history')}</h3>${rec.hist.length ? `<table class="wtable"><thead><tr><th>${H('rk.when')}</th><th>${H('rk.rank')}</th><th class="n">${H('rk.score')}</th><th class="n">${H('rk.solved')}</th><th class="n">${H('rk.misses')}</th></tr></thead><tbody>${rec.hist.map(h => `<tr><td class="muted small">${esc(new Date(h.at).toLocaleString(htmlLang(L())))}</td><td>${rkBadge(h.r, h.pass)}</td><td class="n"><b>${h.s}</b></td><td class="n">${h.ok ?? ''}</td><td class="n">${h.miss ?? ''}</td></tr>`).join('')}</tbody></table>` : ''}</section>
    </div>
    <h2 class="bs-h2">${H('rk.review')}</h2>
    ${ses.items.map((p, i) => { const ok = !!ses.done[p.id], l = LESSON_BY_KEY[p.lesson];
      return `<details class="card lv-rv ${ok ? 'ok' : 'ng'}"><summary><b>${ok ? '○' : '–'} Q${i + 1}</b><span style="--cc:var(--c-${l.ch})">${lessonTitleHTML(l, L())}</span><span class="muted small">${ses.pass[p.id] ? H('rk.passed') : !ok ? H('rk.timeUp') : ''} ${ses.miss[p.id] ? H('rk.missN', { n: ses.miss[p.id] }) : ''} · ${Math.round((ses.dur[p.id] || 0) / 1000)}s</span></summary>
        <p class="prob-text">${problemHTML(p, L())}</p><div class="muted small">${H('cq.good')}</div><pre class="sql">${highlightSQL(p.sql)}</pre></details>`; }).join('')}
  </main>`;
}

/* for the checks only */
export const _rkTest = { boardHTML, setBoard: (test, rows) => { boards[test] = { rows }; } };
