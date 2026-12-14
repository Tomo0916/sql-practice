/* =========================================================
 * paper-ui.js — a paper test sent to the class, on the student's screen (#/paper/<item id>, ADR 0019).
 * The questions and the rules are in paper.js. One question per screen (the rank tests' workspace: no hints),
 * the clock on top, "pass" to move on. Only the first answer counts; an SQL that does not run can be fixed.
 * The state is part of the record (progress.pp[<item id>], on the server with it — ADR 0017), so a reload or another
 * device goes on from where it was until the time is up. The end: the points and every question with the model answer.
 * While it is on screen the paper's own table is in front (engine.useTables); student.js takes it away on other pages.
 * ========================================================= */
import { fmtLeft } from './timer.js';
import { PAPERS, ppProblems, ppResult, ppFromR, ppData, ppReason, ppSetOf, ppFmtOf, ppLimitOf, ppMax } from './paper.js';
import { t, th, esc } from './i18n.js';
import { I, highlightSQL, problemHTML } from './ui.js';
import { asgById, asgRow } from './assign.js';
import * as backend from './backend.js';

/** from student.js: { S, render, save, workspaceHTML, asgRec, asgSet } */
let C = null;
export function installPaper(ctx) { C = ctx; }
const L = () => C.S.settings.lang;
const T = (k, v) => t(k, L(), v);
const H = (k, v) => `<span class="tx">${th(k, L(), v && Object.fromEntries(Object.entries(v).map(([a, b]) => [a, esc(b)])))}</span>`;

const load = id => ((C.S.progress.pp || {})[id] || null);
const store = (id, st) => { C.S.progress.pp = C.S.progress.pp || {}; C.S.progress.pp[id] = st; C.save(); };
const itemOf = id => (C.S.klass ? asgById(C.S.klass, id) : null);
const leftOf = st => st.t0 + st.lim - Date.now();
const probCache = new Map();
const itemsOf = (set, fmt) => { const k = set + '|' + fmt; if (!probCache.has(k)) probCache.set(k, ppProblems(C.S.engine, set, fmt)); return probCache.get(k); };
let tick = null;

/** the paper's tables in front while a paper test is on screen (student.js calls this with null on every other page) */
export function ppTables(set) { if (C.S.engine) C.S.engine.useTables(set ? PAPERS[set].tables : null); }

function sessionFor(id, st) {
  const ses = C.S.session;
  if (ses && ses.kind === 'paper' && ses.key === id) { Object.assign(ses, { i: st.end ? ses.items.length : st.i, done: st.done }); return ses; }
  const items = itemsOf(st.set, st.fmt);
  C.S.session = { kind: 'paper', key: id, items, i: st.end ? items.length : st.i, done: st.done, phase: st.end ? 'done' : 'run' };
  return C.S.session;
}
function begin(id, it) {
  const st = { set: ppSetOf(it), fmt: ppFmtOf(it), t0: Date.now(), lim: ppLimitOf(it) * 60000, i: 0, done: {}, ans: {}, end: 0 };
  const dr = C.S.progress.drafts; Object.keys(dr).forEach(k => { if (/^(o:|f:)?pp:/.test(k)) delete dr[k]; });
  if (st.fmt === 'write') itemsOf(st.set, st.fmt).forEach(p => { if (p.ppWrong) dr[p.id] = p.ppWrong; });   // まちがいを直す: the wrong SQL in the editor
  store(id, st);
  return st;
}

export function paperHTML() {
  const id = C.S.route.id, it = itemOf(id), rec = it ? C.asgRec(it.id) || {} : {};
  document.title = `${T('pp.title')} · SQL Practice`;
  if (!it) return `<main class="wrap narrow"><section class="card empty"><h1>📝 ${H('pp.title')}</h1><p class="muted">${H('pp.none')}</p><a class="btn btn-primary" href="#/tests">${H('nav.tests')}</a></section></main>`;
  const set = ppSetOf(it);
  ppTables(set);
  let st = load(id);
  if (st && rec.d && !st.end) st = null;   // finished on another device
  if (!st && rec.d) return summaryHTML(it, rec);
  if (!st && rec.s) st = begin(id, it);   // the 課題 list started it
  if (!st) return `<main class="wrap narrow"><section class="card empty"><h1>📝 ${H('pp.title')}</h1><p class="muted">${H('pp.fromList')}</p><a class="btn btn-primary" href="#/tests">${H('nav.tests')}</a></section></main>`;
  if (!st.end && leftOf(st) <= 0) finish(id, st, true);
  const ses = sessionFor(id, st);
  if (st.end) { stopTick(); return resultHTML(id, it, st, ses); }
  startTick(id);
  const prob = ses.items[ses.i], q = PAPERS[set].qs[prob.pp.n];
  return `<main class="wrap narrow rk-run sk-run pp-run">
    <div class="session-head rk-bar sk-bar"><h1>📝 ${H('pp.' + set + '.title')}</h1>
      <span class="sk-stage">${esc(q.id)} · ${H('pp.pts', { n: q.pts })}</span>
      <span class="rk-qn-top">Q${ses.i + 1}<small> / ${ses.items.length}</small></span>
      <span class="rk-time sk-time">⏱ <b id="pp-time">${fmtLeft(leftOf(st))}</b></span>
      <button class="btn btn-ghost btn-sm" data-act="ppPass">${H('sk.pass')} ${I.next}</button></div>
    <div class="sk-dots">${ses.items.map((p, j) => `<i class="${st.done[p.id] !== undefined || (st.skip || {})[p.id] ? 'did' : ''}${j === ses.i ? ' cur' : ''}"></i>`).join('')}</div>
    <p class="muted small sk-how">${H(st.fmt === 'order' ? 'pp.how.order' : prob.ppWrong ? 'pp.how.fix' : 'pp.how.write')}</p>
    <div class="main" id="ws">${C.workspaceHTML(prob)}</div></main>`;
}

/** an answer checked (student.js record): the first one counts; an SQL that does not run does not */
export function ppAnswer(prob, ok, run, sql) {
  const ses = C.S.session; if (!ses || ses.kind !== 'paper' || ses.phase !== 'run') return;
  const st = load(ses.key); if (!st || st.end || st.done[prob.id] !== undefined) return;
  if (prob.typed && run && run.error) return;   // not run: fix it and run again
  st.done[prob.id] = !!ok; st.ans[prob.id] = String(sql || '').slice(0, 600); store(ses.key, st); ses.done = st.done;
  setTimeout(() => { if (C.S.session === ses) next(ses.key); }, ok ? 600 : 1300);
}
export function ppPass() {
  const ses = C.S.session; if (!ses || ses.kind !== 'paper' || ses.phase !== 'run') return;
  const st = load(ses.key); if (!st || st.end) return;
  const p = ses.items[ses.i]; if (p && st.done[p.id] === undefined) { st.skip = st.skip || {}; st.skip[p.id] = 1; store(ses.key, st); }
  next(ses.key);
}
function next(id) {
  const st = load(id); if (!st || st.end) return;
  const ses = C.S.session, n = PAPERS[st.set].qs.length;
  if (ses && ses.kind === 'paper' && ses.key === id && ses.items[st.i] && st.done[ses.items[st.i].id] === undefined && !(st.skip || {})[ses.items[st.i].id]) return;   // not answered yet (a late timer)
  st.i += 1; store(id, st);
  if (st.i >= n) finish(id, st);
  C.S.tab = 'user'; C.render(); window.scrollTo(0, 0);
}
function finish(id, st, timeUp) {
  if (st.end) return;
  const res = ppResult(st.set, st.done);
  st.end = Date.now(); st.timeUp = !!timeUp; st.res = { s: res.score, r: res.r }; store(id, st);
  const dr = C.S.progress.drafts; Object.keys(dr).forEach(k => { if (/^(o:|f:)?pp:/.test(k)) delete dr[k]; });
  const it = itemOf(id);
  if (it && !(C.asgRec(it.id) || {}).d) {
    const d = ppData(st.set, st.fmt, res, st.ans);
    C.asgSet(it.id, { s: (C.asgRec(it.id) || {}).s || st.t0, d: Date.now(), r: ppReason(res), x: d });
    if (C.S.klass && backend.enabled) backend.logAttempt(Object.assign({ class_id: C.S.klass.id }, asgRow(it, 'done', ppReason(res), d)));
    if (C.S.asgRun && C.S.asgRun.id === it.id) C.S.asgRun = null;
  }
  if (C.S.session && C.S.session.kind === 'paper' && C.S.session.key === id) { C.S.session.phase = 'done'; C.S.session.i = C.S.session.items.length; }
  C.save();
}
function startTick(id) {
  stopTick();
  tick = setInterval(() => {
    const st = load(id), el = document.getElementById('pp-time');
    if (!st || st.end || !el) { stopTick(); return; }
    const left = leftOf(st); el.textContent = fmtLeft(left); el.parentNode.classList.toggle('low', left <= 60000);
    if (left <= 0) { stopTick(); finish(id, st, true); C.render(); window.scrollTo(0, 0); }
  }, 500);
}
function stopTick() { clearInterval(tick); tick = null; }

function headHTML(it, res, st) {
  const set = ppSetOf(it);
  return `<section class="card rk-result sk-result pp-result">
      <small class="muted">📝 ${H('pp.' + set + '.title')} · ${H('qb.type.' + ppFmtOf(it))}</small>
      ${st && st.timeUp ? `<p class="sk-timeup">⏱ ${H('sk.timeUp')}</p>` : ''}
      <div class="sk-figs"><span><small>${H('sk.score')}</small><b class="sk-big">${res.score}</b><small>/ ${res.max}</small></span>
        <span><small>${H('pp.right')}</small><b class="sk-big">${res.ok}</b><small>/ ${res.n}</small></span></div>
      <div class="row-btns"><a class="btn btn-primary" href="#/tests">${H('nav.tests')}</a></div>
      ${C.S.klass ? `<p class="muted small">${H('sk.sent')}</p>` : ''}
    </section>`;
}
function resultHTML(id, it, st, ses) {
  const res = ppFromR(st.set, st.res ? st.res.r : ppResult(st.set, st.done).r);
  const mark = v => (v === true ? '<b class="ck-m ok">○</b>' : v === false ? '<b class="ck-m bad">×</b>' : '<b class="ck-m skip">−</b>');
  const review = ses.items.map(p => { const v = st.done[p.id], mine = st.ans[p.id], q = PAPERS[st.set].qs[p.pp.n];
    return `<details class="card ck-item" ${v === true ? '' : 'open'}><summary>${mark(v)}<b>${esc(q.id)}</b><span class="muted small">${H('pp.pts', { n: q.pts })}</span></summary>
      <p class="prob-text">${problemHTML(p, L())}</p>
      <div class="ck-ans"><span class="muted small">${H('ck.yours')}</span>${mine ? `<pre class="sql">${highlightSQL(mine)}</pre>` : `<p class="muted">${H('ck.noAnswer')}</p>`}</div>
      <div class="ck-ans"><span class="muted small">${H('hint.answer')}</span><pre class="sql">${highlightSQL(p.sql)}</pre></div></details>`; }).join('');
  return `<main class="wrap narrow sk-page">${headHTML(it, res, st)}<h2 class="bs-h2">${H('rk.review')}</h2>${review}</main>`;
}
function summaryHTML(it, rec) {
  const x = rec.x || {}, res = ppFromR(ppSetOf(it), x.r || '');
  return `<main class="wrap narrow sk-page">${headHTML(it, res, null)}<p class="muted small">${H('sk.noReview')}</p></main>`;
}

export const paperActions = { ppPass() { ppPass(); } };
/** the 課題 list: a started paper test that is not finished can be gone on with (within its time) */
export const ppCanResume = it => { const st = load(it.id); return !!st && !st.end && leftOf(st) > 0; };
export { ppMax };
