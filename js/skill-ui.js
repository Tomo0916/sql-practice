/* =========================================================
 * skill-ui.js — SQL実力テスト on the student's screen (#/skill/<item id>, or #/skill/try to try it: nothing is sent).
 * The rules and the problems are in skill.js. One problem per screen (the rank tests' workspace: no hints),
 * the stage and the clock on top, "pass" to move on. Only the first answer counts; an SQL that does not run can be fixed.
 * The state is kept in this browser (localStorage sqlp.sk.<id>), so a reload or coming back goes on from where it was
 * until the time is up. The end: the score, the level, each stage, each area, and every problem with the model answer.
 * student.js gives this module its state and helpers with installSkill().
 * ========================================================= */
import { fmtLeft } from './timer.js';
import { SK_STAGES, SK_MAX, SK_AREAS, SK_LIMITS, skPlan, skCount, skMin, skProblems, skResult, skFromR, skAreas, skArea, skReason, skData, skLimitOf } from './skill.js';
import { t, th, esc } from './i18n.js';
import { I, highlightSQL, problemHTML } from './ui.js';
import { randomCode } from './engine.js';
import { asgById, asgRow } from './assign.js';
import { SYNTAX_OF } from './hero.js';
import * as backend from './backend.js';

/** from student.js: { S, render, save, workspaceHTML, toast, asgRec, asgSet, refresh } */
let C = null;
export function installSkill(ctx) { C = ctx; }
const L = () => C.S.settings.lang;
const T = (k, v) => t(k, L(), v);
const H = (k, v) => `<span class="tx">${th(k, L(), v && Object.fromEntries(Object.entries(v).map(([a, b]) => [a, esc(b)])))}</span>`;
const SKEY = id => `sqlp.sk.${id}`;
/* a sent test's state is part of the record (progress.sk: on the server with it, so another device goes on — ADR 0017);
 * the try-out stays on this device */
const legacy = id => { try { return JSON.parse(localStorage.getItem(SKEY(id)) || 'null'); } catch (e) { return null; } };
const load = id => (id === 'try' ? legacy(id) : ((C.S.progress.sk || {})[id] || legacy(id)));
const store = (id, st) => {
  if (id === 'try') { try { localStorage.setItem(SKEY(id), JSON.stringify(st)); } catch (e) { /* full or private */ } return; }
  C.S.progress.sk = C.S.progress.sk || {}; C.S.progress.sk[id] = st; C.save();
  try { localStorage.removeItem(SKEY(id)); } catch (e) { /* */ }
};
const probCache = new Map();
const itemsOf = (seed, m) => { const k = `${seed}|${skMin(m)}`; if (!probCache.has(k)) { if (probCache.size > 6) probCache.clear(); probCache.set(k, skProblems(C.S.engine, seed, m)); } return probCache.get(k); };
let tryMin = 45;   // the try-out's time (the teacher looking at 30 · 45 · 60)
const fmt = fmtLeft;
export const skAreaName = (a, lang) => (a === 'sub' || a === 'fix' ? th('sk.area.' + a, lang) : esc(SYNTAX_OF[a] || a));
export const skLvName = (lv, lang) => th('sk.lv.' + lv, lang);

/** the item (null = the try-out) and whether it can be found */
const itemOf = id => (id === 'try' ? null : C.S.klass ? asgById(C.S.klass, id) : null);
let tick = null;

/** the session on screen, from the stored state (S.session mirrors it so the workspace and the drafts work) */
function sessionFor(id, st) {
  const ses = C.S.session;
  if (ses && ses.kind === 'skill' && ses.key === id && ses.seed === st.seed) { Object.assign(ses, { i: st.end ? ses.items.length : st.i, done: st.done }); return ses; }
  const items = itemsOf(st.seed, st.m);
  C.S.session = { kind: 'skill', key: id, seed: st.seed, items, i: st.end ? items.length : st.i, done: st.done, picked: {}, phase: st.end ? 'done' : 'run' };
  return C.S.session;
}
/** a new test: new problems, the wrong SQL of "fix it" in the editor */
function begin(id, it) {
  const m = it ? skLimitOf(it) : skMin(tryMin);
  const st = { seed: randomCode(6), m, t0: Date.now(), lim: m * 60000, i: 0, done: {}, ans: {}, end: 0 };
  const dr = C.S.progress.drafts;
  Object.keys(dr).forEach(k => { if (/^(o:|f:)?sk:/.test(k)) delete dr[k]; });
  itemsOf(st.seed, st.m).forEach(p => { if (p.skWrong) dr[p.id] = p.skWrong; });
  C.save(); store(id, st);
  return st;
}
const leftOf = st => st.t0 + st.lim - Date.now();

export function skillHTML() {
  const id = C.S.route.id || 'try', it = itemOf(id), rec = it ? C.asgRec(it.id) || {} : {};
  document.title = `${T('sk.title')} · SQL Practice`;
  if (id !== 'try' && !it) return `<main class="wrap narrow"><section class="card empty"><h1>📊 ${H('sk.title')}</h1><p class="muted">${H('sk.none')}</p><a class="btn btn-primary" href="#/live">📬 ${H('as.back')}</a></section></main>`;
  let st = load(id);
  if (st && it && rec.d && !st.end) st = null;   // finished on another device
  if (!st && it && rec.d) return summaryHTML(it, rec);   // done elsewhere: the numbers only
  if (!st && (it ? rec.s : C.S.route.go)) st = begin(id, it);   // the 課題 list started it (or the try-out's start button)
  if (!st) return readyHTML(id, it);
  if (!st.end && leftOf(st) <= 0) finish(id, st, true);
  const ses = sessionFor(id, st);
  if (st.end) { stopTick(); return resultHTML(id, it, st, ses); }
  startTick(id);
  const plan = skPlan(st.m), prob = ses.items[ses.i], x = plan[prob.sk], stg = SK_STAGES[x.stage];
  return `<main class="wrap narrow rk-run sk-run">
    <div class="session-head rk-bar sk-bar"><h1>📊 ${H('sk.title')}${it ? '' : ` <small class="muted">${H('sk.tryTag')}</small>`}</h1>
      <span class="sk-stage sk${x.stage}">${H('sk.stage', { n: x.stage + 1, m: SK_STAGES.length })} · ${H('sk.st.' + stg.k)}</span>
      <span class="rk-qn-top">Q${ses.i + 1}<small> / ${ses.items.length}</small></span>
      <span class="rk-time sk-time">⏱ <b id="sk-time">${fmt(leftOf(st))}</b></span>
      <button class="btn btn-ghost btn-sm" data-act="skPass">${H('sk.pass')} ${I.next}</button></div>
    <div class="sk-dots">${ses.items.map((p, j) => `<i class="sk${plan[p.sk].stage}${st.done[p.id] !== undefined || (st.skip || {})[p.id] ? ' did' : ''}${j === ses.i ? ' cur' : ''}"></i>`).join('')}</div>
    <p class="muted small sk-how">${H('sk.how.' + (x.type === 'fix' ? 'fix' : stg.k))}</p>
    <div class="main" id="ws">${C.workspaceHTML(prob)}</div></main>`;
}
function readyHTML(id, it) {
  const lim = it ? skLimitOf(it) : skMin(tryMin), cnt = SK_STAGES.map((s, i) => skPlan(lim).filter(x => x.stage === i).length);
  return `<main class="wrap narrow"><section class="card rk-ready sk-ready"><h1>📊 ${H('sk.title')}</h1><p>${H('sk.about')}</p>
    <ol class="sk-plan">${SK_STAGES.map((s, i) => `<li><b>${H('sk.st.' + s.k)}</b> <span class="muted small">${H('sk.std.' + s.k)} · ${H('sk.nQ', { n: cnt[i] })}</span></li>`).join('')}</ol>
    <ul class="rk-rules"><li>${H('sk.rule1', { n: skCount(lim), m: lim })}</li><li>${H('sk.rule2')}</li><li>${H('sk.rule3')}</li><li>${H('sk.rule4')}</li></ul>
    ${it ? '' : `<p class="muted small">${H('sk.tryNote')}</p><div class="sk-trymin"><span class="muted small">${H('sk.tc.limit')}</span><div class="seg seg-xs">${SK_LIMITS.map(m => `<button type="button" class="seg-b ${m === lim ? 'on' : ''}" data-act="skTryMin" data-v="${m}">${H('sk.minQ', { m, n: skCount(m) })}</button>`).join('')}</div></div>`}
    <div class="row-btns"><button class="btn btn-primary btn-lg" data-act="skGo">📊 ${H('sk.go')}</button></div></section></main>`;
}

/* ---------- answers ---------- */
/** an answer checked (student.js record): the first one counts; an SQL that does not run does not */
export function skAnswer(prob, ok, run, sql) {
  const ses = C.S.session; if (!ses || ses.kind !== 'skill' || ses.phase !== 'run') return;
  const st = load(ses.key); if (!st || st.end || st.done[prob.id] !== undefined) return;
  if (prob.typed && run && run.error) return;   // not run: fix it and run again
  st.done[prob.id] = !!ok; st.ans[prob.id] = String(sql || '').slice(0, 600); store(ses.key, st); ses.done = st.done;
  setTimeout(() => { if (C.S.session === ses) next(ses.key); }, ok ? 600 : 1300);
}
/** 4択: one pick */
export function skPick(el) {
  const ses = C.S.session; if (!ses || ses.kind !== 'skill' || ses.phase !== 'run') return;
  const p = ses.items[ses.i]; if (!p || !p.choice || ses.picked[p.id] !== undefined) return;
  const i = +el.dataset.i; ses.picked[p.id] = i;
  C.refresh(['stage']);
  skAnswer(p, i === p.choice.answer, null, p.choice.options[i]);
}
/** パス: no answer, the next problem */
export function skPass() {
  const ses = C.S.session; if (!ses || ses.kind !== 'skill' || ses.phase !== 'run') return;
  const st = load(ses.key); if (!st || st.end) return;
  const p = ses.items[ses.i]; if (p && st.done[p.id] === undefined) { st.skip = st.skip || {}; st.skip[p.id] = 1; store(ses.key, st); }
  next(ses.key);
}
function next(id) {
  const st = load(id); if (!st || st.end) return;
  const ses = C.S.session;
  if (ses && ses.kind === 'skill' && ses.key === id && ses.items[st.i] && st.done[ses.items[st.i].id] === undefined && !(st.skip || {})[ses.items[st.i].id]) return;   // not answered yet (a late timer)
  st.i += 1; store(id, st);
  if (st.i >= skCount(st.m) || (ses && st.i >= ses.items.length)) finish(id, st);
  C.S.tab = 'user'; C.render(); window.scrollTo(0, 0);
}
/** the end: the result, the class log (a sent test), this browser's record */
function finish(id, st, timeUp) {
  if (st.end) return;
  const items = itemsOf(st.seed, st.m), res = skResult(items, st.done, st.m);
  st.end = Date.now(); st.timeUp = !!timeUp; st.res = { s: res.score, lv: res.lv, r: res.r, m: res.m }; store(id, st);
  const dr = C.S.progress.drafts; Object.keys(dr).forEach(k => { if (/^(o:|f:)?sk:/.test(k)) delete dr[k]; });
  const it = itemOf(id);
  if (it && !(C.asgRec(it.id) || {}).d) {
    const d = skData(res, st.seed, items, st.ans);
    C.asgSet(it.id, { s: (C.asgRec(it.id) || {}).s || st.t0, d: Date.now(), r: skReason(res), x: d });
    if (C.S.klass && backend.enabled) backend.logAttempt(Object.assign({ class_id: C.S.klass.id }, asgRow(it, 'done', skReason(res), d)));
    if (C.S.asgRun && C.S.asgRun.id === it.id) C.S.asgRun = null;
  }
  if (C.S.session && C.S.session.kind === 'skill' && C.S.session.key === id) { C.S.session.phase = 'done'; C.S.session.i = C.S.session.items.length; }
  C.save();
}
function startTick(id) {
  stopTick();
  tick = setInterval(() => {
    const st = load(id), el = document.getElementById('sk-time');
    if (!st || st.end || !el) { stopTick(); return; }
    const left = leftOf(st); el.textContent = fmt(left); el.parentNode.classList.toggle('low', left <= 60000);
    if (left <= 0) { stopTick(); finish(id, st, true); C.render(); window.scrollTo(0, 0); }
  }, 500);
}
function stopTick() { clearInterval(tick); tick = null; }

/* ---------- the result ---------- */
function stagesHTML(res) {
  return `<div class="sk-stages">${res.stages.map((s, i) => `<div class="sk-srow ${s.pass ? 'pass' : ''} ${i < res.lv ? 'reach' : ''}">
      <span class="sk-sname"><b>${i + 1}</b> ${H('sk.st.' + SK_STAGES[i].k)}</span>
      <span class="sk-sbar"><i style="width:${Math.round(s.ok / s.n * 100)}%"></i></span>
      <span class="sk-snum"><b>${s.ok}</b> / ${s.n}</span><span class="sk-spts">${s.pts} / ${s.max}</span>
      <span class="sk-smark">${s.pass ? `✓ ${H('sk.passMark')}` : `<small class="muted">${H('sk.passNeed', { n: s.need })}</small>`}</span></div>`).join('')}</div>`;
}
function areasHTML(r, m) {
  const a = skAreas(r, m);
  return `<div class="sk-areas">${SK_AREAS.map(k => `<span class="sk-area ${a[k].n && a[k].ok === a[k].n ? 'full' : a[k].ok === 0 ? 'none' : ''}"><small>${skAreaName(k, L())}</small><b>${a[k].ok} / ${a[k].n}</b></span>`).join('')}</div>`;
}
function headHTML(res, st, it) {
  return `<section class="card rk-result sk-result">
      <small class="muted">📊 ${H('sk.title')}${it ? '' : ` · ${H('sk.tryTag')}`}</small>
      ${st && st.timeUp ? `<p class="sk-timeup">⏱ ${H('sk.timeUp')}</p>` : ''}
      <div class="sk-figs"><span><small>${H('sk.score')}</small><b class="sk-big">${res.score}</b><small>/ ${SK_MAX}</small></span>
        <span><small>${H('sk.level')}</small><b class="sk-big">Lv.${res.lv}</b><small>${H('sk.lv.' + res.lv)}</small></span></div>
      ${res.lv < SK_STAGES.length ? `<p class="muted small">${H('sk.nextGoal', { s: T('sk.st.' + SK_STAGES[res.lv].k) })}</p>` : `<p class="muted small">🎉 ${H('sk.allPass')}</p>`}
      <div class="row-btns">${it ? `<a class="btn btn-primary" href="#/live">📬 ${H('as.back')}</a>` : `<button class="btn btn-primary" data-act="skAgain">${I.repeat}${H('sk.again')}</button>`}</div>
      ${it && C.S.klass ? `<p class="muted small">${H('sk.sent')}</p>` : ''}
    </section>
    <h2 class="bs-h2">${H('sk.stagesH')}</h2>${stagesHTML(res)}
    <h2 class="bs-h2">${H('sk.areasH')}</h2>${areasHTML(res.r, res.m)}`;
}
function resultHTML(id, it, st, ses) {
  const res = skFromR(st.res ? st.res.r : skResult(ses.items, st.done, st.m).r, st.m), plan = skPlan(st.m);
  const mark = v => (v === true ? '<b class="ck-m ok">○</b>' : v === false ? '<b class="ck-m bad">×</b>' : '<b class="ck-m skip">−</b>');
  const review = ses.items.map((p, i) => { const x = plan[p.sk], v = st.done[p.id], mine = st.ans[p.id];
    return `<details class="card ck-item" ${v === true ? '' : 'open'}><summary>${mark(v)}<b>Q${i + 1}</b><span class="tag sk-tag sk${x.stage}">${H('sk.st.' + SK_STAGES[x.stage].k)}</span><span class="muted small">${skAreaName(skArea(x), L())}</span></summary>
      <p class="prob-text">${problemHTML(p, L())}</p>
      ${p.skWrong ? `<div class="ck-ans"><span class="muted small">${H('sk.wasWrong')}</span><pre class="sql">${highlightSQL(p.skWrong)}</pre></div>` : ''}
      <div class="ck-ans"><span class="muted small">${H('ck.yours')}</span>${mine ? `<pre class="sql">${highlightSQL(mine)}</pre>` : `<p class="muted">${H('ck.noAnswer')}</p>`}</div>
      <div class="ck-ans"><span class="muted small">${H('hint.answer')}</span><pre class="sql">${highlightSQL(p.sql)}</pre></div></details>`; }).join('');
  return `<main class="wrap narrow sk-page">${headHTML(res, st, it)}<h2 class="bs-h2">${H('rk.review')}</h2>${review}</main>`;
}
function summaryHTML(it, rec) {
  const x = rec.x || {}, res = skFromR(x.r || '', x.m);
  return `<main class="wrap narrow sk-page">${headHTML(res, null, it)}<p class="muted small">${H('sk.noReview')}</p></main>`;
}

/* ---------- buttons ---------- */
export const skillActions = {
  skGo() { const id = C.S.route.id || 'try'; if (id !== 'try') return; C.S.route.go = true; C.S.session = null; C.render(); window.scrollTo(0, 0); },
  skPass() { skPass(); },
  skTryMin(el) { tryMin = skMin(+el.dataset.v); C.render(); },
  skAgain() { const id = C.S.route.id || 'try'; if (id !== 'try') return; try { localStorage.removeItem(SKEY(id)); } catch (e) { /* */ } C.S.session = null; C.S.route.go = false; C.render(); window.scrollTo(0, 0); },
};
/** the 課題 list: a started skill test that is not finished can be gone on with (within its time) */
export const skCanResume = it => { const st = load(it.id); return !!st && !st.end && leftOf(st) > 0; };
