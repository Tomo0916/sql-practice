/* =========================================================
 * exempt-ui.js — a lesson's 理解テスト on screen (#/ex/<lesson>): what it is and the start,
 * one problem per screen (the rank tests' workspace: no hints), and the result.
 * Passed: the lesson counts as cleared (免除). Not passed: the problems with the model answer,
 * and the lesson opened where the student stumbled. The rules are in exempt.js.
 * student.js gives this module its state and a few helpers with installExempt().
 * ========================================================= */
import { EX_PLAN, EX_MISS, exLessonOk, exClassOk, exProblems, exResult, exMark, exRow, exDone } from './exempt.js';
import { t, th, esc, htmlLang } from './i18n.js';
import { I, highlightSQL, lessonTitleHTML, problemHTML } from './ui.js';
import { LESSON_BY_KEY, randomCode } from './engine.js';
import { LESSONS } from './lessons.js';
import * as backend from './backend.js';

/** from student.js: { S, render, save, workspaceHTML, problemsOf, stateOf, toast } */
let C = null;
export function installExempt(ctx) { C = ctx; }
const L = () => C.S.settings.lang;
const T = (k, v) => t(k, L(), v);
const H = (k, v) => `<span class="tx">${th(k, L(), v && Object.fromEntries(Object.entries(v).map(([a, b]) => [a, esc(b)])))}</span>`;
const plain = s => String(s).replace(/\{([^|}]+)\|[^}]+\}/g, '$1');

/** can this student take the test of this lesson now: null, or why not ('class' · 'done' · 'none') */
export function exWhyNot(key) {
  if (!exLessonOk(key)) return 'none';
  if (!exClassOk(C.S.klass)) return 'class';
  const l = LESSON_BY_KEY[key]; if (C.stateOf(l).done) return 'done';
  return null;
}
/** the link to the test on a lesson's page (when it can be taken) */
export function exLinkHTML(lesson) {
  if (exWhyNot(lesson.key)) return '';
  const last = ((C.S.progress.exTry || {})[lesson.key]);
  return `<a class="card drill-link ex-link" href="#/ex/${lesson.key}"><span class="drill-ic">🎯</span><span><b>${H('ex.btn')}</b><small class="muted">${H('ex.btnSub', { n: EX_PLAN.length })}</small>${last && !last.pass ? `<small class="muted ex-last">${H('ex.lastTry', { n: last.ok, m: last.n })}</small>` : ''}</span></a>`;
}

const sesOk = key => C.S.session && C.S.session.kind === 'exempt' && C.S.session.key === key;
export function exemptHTML() {
  const key = C.S.route.key, lesson = LESSON_BY_KEY[key];
  if (!lesson) { location.hash = '#/learn'; return ''; }
  document.title = `${T('ex.title')} · ${plain(T('L.' + key + '.title'))} · SQL Practice`;
  if (!sesOk(key) || (C.S.session.phase === 'ready' && C.S.session.why !== exWhyNot(key))) C.S.session = { kind: 'exempt', key, phase: 'ready', why: exWhyNot(key), items: [], i: 0, done: {}, miss: {} };
  const ses = C.S.session, name = lessonTitleHTML(lesson, L());
  const head = `<div class="session-head rk-bar ex-bar"><h1>🎯 ${H('ex.title')} <small class="muted">${name}</small></h1>${ses.phase === 'run' ? `<span class="rk-qn-top">Q${ses.i + 1}<small> / ${ses.items.length}</small></span>
      <span class="ex-miss ${missN(ses) ? 'on' : ''}">× ${H('ex.missN', { n: missN(ses), m: EX_MISS })}</span>` : ''}</div>`;
  if (ses.phase === 'ready') {
    const why = ses.why;
    if (why) return `<main class="wrap narrow">${head}<section class="card rk-ready"><p>${H('ex.why.' + why)}</p><div class="row-btns"><a class="btn btn-primary" href="#/l/${key}/0">${H('ex.toLesson')}</a></div></section></main>`;
    return `<main class="wrap narrow">${head}<section class="card rk-ready ex-ready"><p>${H('ex.about')}</p>
      <ul class="rk-rules"><li>${H('ex.rule1', { n: EX_PLAN.length })}</li><li>${H('ex.rule2', { m: EX_MISS })}</li><li>${H('ex.rule3')}</li><li>${H('ex.rule4')}</li></ul>
      <div class="row-btns"><button class="btn btn-primary btn-lg" data-act="exGo">🎯 ${H('ex.go')}</button><a class="btn btn-ghost" href="#/l/${key}/0">${H('ex.toLesson')}</a></div></section></main>`;
  }
  if (ses.phase === 'done' && ses.res) return doneHTML(ses, lesson);
  const prob = ses.items[ses.i];
  return `<main class="wrap narrow rk-run ex-run">${head}
    ${ses.miss[prob.id] ? `<p class="rk-misscount">${H('rk.missN', { n: ses.miss[prob.id] })}</p>` : ''}
    <div class="main" id="ws">${C.workspaceHTML(prob)}</div></main>`;
}
const missN = ses => Object.values(ses.miss).reduce((a, b) => a + b, 0);

/** 始める: new problems each time */
export function exStart() {
  const key = C.S.route.key; if (!sesOk(key) || exWhyNot(key)) return;
  const items = exProblems(C.S.engine, key, randomCode(5));
  if (items.length < EX_PLAN.length) { C.toast(T('ex.why.none')); return; }
  Object.assign(C.S.session, { phase: 'run', items, i: 0, done: {}, miss: {}, t0: Date.now() });
  C.S.tab = 'user'; C.render(); window.scrollTo(0, 0);
}
/** an answer checked (student.js record): right → the next problem; wrong (not a typo) → a miss; one miss too many → the end */
export function exAnswer(prob, ok, run) {
  const ses = C.S.session; if (!ses || ses.kind !== 'exempt' || ses.phase !== 'run' || ses.done[prob.id]) return;
  if (ok) { ses.done[prob.id] = true; setTimeout(() => { if (C.S.session === ses) exNext(); }, 450); return; }
  if (prob.typed && run && run.error) return;   // an SQL that does not run: not a miss
  ses.miss[prob.id] = (ses.miss[prob.id] || 0) + 1;
  if (missN(ses) > EX_MISS) setTimeout(() => { if (C.S.session === ses) finish(ses); }, 1200);   // the feedback first
  else setTimeout(() => { if (C.S.session === ses) C.render(); }, 0);
}
function exNext() {
  const ses = C.S.session; if (!ses || ses.kind !== 'exempt' || ses.phase !== 'run') return;
  if (ses.i + 1 >= ses.items.length) return finish(ses);
  ses.i += 1; C.S.tab = 'user'; C.render(); window.scrollTo(0, 0);
}
function finish(ses) {
  if (ses.phase !== 'run') return;
  const r = exResult(ses.items, ses.done, ses.miss);
  ses.phase = 'done'; ses.res = r; ses.shown = ses.i;
  const dr = C.S.progress.drafts || {}; Object.keys(dr).forEach(k => { if (/^(o:|f:)?ex:/.test(k)) delete dr[k]; });   // what was typed or placed in the test
  const tries = C.S.progress.exTry = C.S.progress.exTry || {};
  tries[ses.key] = { at: Date.now(), pass: r.pass, ok: r.ok, n: r.n, miss: r.miss };
  if (r.pass) exMark(C.S.progress, ses.key);
  C.save();
  if (C.S.klass && backend.enabled) backend.logAttempt(Object.assign({ class_id: C.S.klass.id }, exRow(ses.key, r)));
  C.render(); window.scrollTo(0, 0);
}
/** the lesson's first problem of the kind the student stumbled on (ordering or writing) */
function stumbleIdx(ses, lesson) {
  const miss = ses.items.find((p, i) => !ses.done[p.id] && i <= ses.shown), probs = C.problemsOf(lesson);
  const want = miss && miss.typed ? 'write' : 'order', p = probs.find(x => x.stage === want) || probs.find(x => x.stage !== 'demo') || probs[0];
  return p ? p.idx : 0;
}
function doneHTML(ses, lesson) {
  const r = ses.res, key = lesson.key, next = LESSONS[lesson.index + 1];
  const review = ses.items.slice(0, ses.shown + 1).map((p, i) => { const ok = !!ses.done[p.id];
    return `<details class="card lv-rv ${ok ? 'ok' : 'ng'}" ${!ok ? 'open' : ''}><summary><b>${ok ? '○' : '×'} Q${i + 1}</b><span class="muted small">${H(p.typed ? 'ex.kind.write' : 'ex.kind.order')}${ses.miss[p.id] ? ` · ${H('rk.missN', { n: ses.miss[p.id] })}` : ''}</span></summary>
      <p class="prob-text">${problemHTML(p, L())}</p>${C.S.settings.second && C.S.settings.second !== L() ? `<p class="prob-text bi" lang="${htmlLang(C.S.settings.second)}">${problemHTML(p, C.S.settings.second)}</p>` : ''}
      <div class="muted small">${H('cq.good')}</div><pre class="sql">${highlightSQL(p.sql)}</pre></details>`; }).join('');
  return `<main class="wrap narrow ex-page">
    <section class="card rk-result ex-result ${r.pass ? 'pass' : 'fail'}">
      <small class="muted">🎯 ${H('ex.title')} · ${lessonTitleHTML(lesson, L())}</small>
      <div class="ex-big">${r.pass ? '🎉' : '📘'}</div>
      <h2>${H(r.pass ? 'ex.pass' : 'ex.fail')}</h2>
      <p class="muted">${H(r.pass ? 'ex.passSub' : 'ex.failSub')}</p>
      <div class="rk-figs"><span><small>${H('rk.solved')}</small><b>${r.ok} / ${r.n}</b></span><span><small>${H('rk.misses')}</small><b>${r.miss}</b></span></div>
      <div class="row-btns">${r.pass ? `${next ? `<a class="btn btn-primary" href="#/l/${next.key}/0">${H('btn.nextLesson')}${I.next}</a>` : ''}<a class="btn btn-ghost" href="#/learn">${H('ex.toLearn')}</a>`
        : `<a class="btn btn-primary" href="#/l/${key}/${stumbleIdx(ses, lesson)}">${H('ex.fromStumble')}</a><button class="btn btn-ghost" data-act="exAgain">${I.repeat}${H('ex.again')}</button>`}</div>
      ${C.S.klass ? `<p class="muted small">${H('ex.sent')}</p>` : ''}
    </section>
    <h2 class="bs-h2">${H('rk.review')}</h2>${review}
  </main>`;
}
/** もう一度: back to the start (new problems) */
export function exAgain() { const key = C.S.route.key; C.S.session = null; location.hash = `#/ex/${key}`; C.render(); }
export { exDone };
