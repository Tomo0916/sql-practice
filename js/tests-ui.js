/* =========================================================
 * tests-ui.js — the student's 「テスト」 page (#/tests, ADR 0018): every test in one place.
 *   1. 先生からのテスト — the tests the teacher sent (the class's items of a test kind, and a quick test now open)
 *   2. 自分で受けるテスト — one card per kind, each with the same four lines: 範囲・形式・時間・回数
 *   3. これまでの結果 — every result of the record in one list (tests.js testHistory)
 * ========================================================= */
import { t, th, esc, htmlLang } from './i18n.js';
import { lessonTitleHTML, I } from './ui.js';
import { TEST_KINDS, TEST_BY, ASG_KIND, factsHTML, testHistory, testSummary } from './tests.js';
import { asgList } from './assign.js';
import { quickOn, quickPhase } from './quick.js';
import { LESSONS } from './lessons.js';
import { LESSON_BY_KEY } from './engine.js';
import { exLessonOk, exClassOk } from './exempt.js';

let C = null;
/** from student.js: { S, asgItemHTML, asgRec, chName, checkHistory } */
export function installTests(ctx) { C = ctx; }
const L = () => C.S.settings.lang;
const T = (k, v) => t(k, L(), v);
const H = (k, v) => `<span class="tx">${th(k, L(), v && Object.fromEntries(Object.entries(v).map(([a, b]) => [a, esc(b)])))}</span>`;

const HIST_N = 12;
let histAll = false;
export function testsMore() { histAll = !histAll; }

/** the lesson a 理解テスト would be most useful for: the first SQL lesson (in the app's order) not cleared yet */
export function xtNext(progress) {
  const done = k => !!(((progress && progress.lessons) || {})[k] || {}).done;
  const l = LESSONS.find(x => exLessonOk(x.key) && !done(x.key));
  return l ? l.key : null;
}
const hrefOf = t => (t.k === 'xt' ? ((k => (k ? `#/ex/${k}` : '#/learn'))(xtNext(C.S.progress))) : t.href);

export const testFactsHTML = t => factsHTML(t, H);

function teacherHTML() {
  const S = C.S; if (!S.klass) return '';
  const items = asgList(S.klass).filter(it => ASG_KIND[it.type] && (it.open !== false || (C.asgRec(it.id) || {}).s));
  const quick = quickOn(S.klass) && quickPhase(S.klass.quick, Date.now()) !== 'up';
  if (!items.length && !quick) return `<section class="card tt-teacher"><h2>📬 ${H('tt.fromTeacher')}</h2><p class="muted">${H('tt.noTeacher')}</p></section>`;
  return `<section class="card as-card tt-teacher"><h2>📬 ${H('tt.fromTeacher')}</h2>
    ${quick ? `<a class="tt-quick" href="#/quick">⚡ <b>${H('qk.title')}</b><span class="muted small">${H('tt.quickNow')}</span><span class="btn btn-primary btn-sm">${H('as.start')}</span></a>` : ''}
    ${items.length ? `<ul class="as-list">${items.map(C.asgItemHTML).join('')}</ul>` : ''}</section>`;
}

function cardHTML(t) {
  const sum = testSummary(t.k, C.S.progress);
  const go = t.k === 'skill' ? 'tt.try' : t.k === 'xt' && xtNext(C.S.progress) ? 'tt.xtGo' : 'tt.open';
  const xtWhich = t.k === 'xt' && xtNext(C.S.progress) ? `<p class="small tt-next">${H('tt.xtNext')} <b>${lessonTitleHTML(LESSON_BY_KEY[xtNext(C.S.progress)], L())}</b></p>` : '';
  return `<section class="card tt-card" data-tt="${t.k}">
    <h3><span class="tt-ic">${t.ic}</span>${H(t.name)}${sum ? ` <span class="tag">${H(sum.key, sum.p)}</span>` : ''}</h3>
    <p class="muted small">${H(t.about)}</p>
    ${testFactsHTML(t)}${xtWhich}
    <div class="row-btns left"><a class="btn ${t.k === 'skill' ? 'btn-ghost' : 'btn-primary'}" href="${hrefOf(t)}">${H(go)}</a>${t.k === 'xt' ? `<a class="btn btn-ghost" href="#/learn">${H('tt.xtPick')}</a>` : ''}</div></section>`;
}

function whatHTML(h) {
  const w = h.what; if (!w) return '';
  if (w.ch) return `${C.chName(w.ch)} · ${H('rk.tier.' + w.tier)}`;
  if (w.lesson) return LESSON_BY_KEY[w.lesson] ? lessonTitleHTML(LESSON_BY_KEY[w.lesson], L()) : esc(w.lesson);
  if (w.lessons) return H('tt.lessonsN', { n: w.lessons });
  if (w.paper) return `${H('pp.' + w.paper + '.title')} · ${H('qb.type.' + w.fmt)}`;
  return '';
}
function historyHTML() {
  const all = testHistory(C.S.progress);
  if (!all.length) return `<section class="card tt-hist"><h2>${H('tt.history')}</h2><p class="muted">${H('tt.noHistory')}</p></section>`;
  const rows = histAll ? all : all.slice(0, HIST_N), loc = htmlLang(L());
  return `<section class="card tt-hist"><h2>${H('tt.history')}</h2>
    <div class="tbl-scroll"><table class="wtable"><thead><tr><th>${H('tt.when')}</th><th>${H('tt.kind')}</th><th>${H('tt.what')}</th><th>${H('tt.result')}</th></tr></thead><tbody>
    ${rows.map(h => `<tr><td class="muted small">${esc(new Date(h.at).toLocaleDateString(loc, { month: 'numeric', day: 'numeric' }))} ${esc(new Date(h.at).toLocaleTimeString(loc, { hour: '2-digit', minute: '2-digit' }))}</td>
      <td>${TEST_BY[h.k].ic} ${H(TEST_BY[h.k].name)}</td><td>${whatHTML(h) ? `<a href="${h.href}">${whatHTML(h)}</a>` : `<a class="muted" href="${h.href}">—</a>`}</td>
      <td>${h.k === 'rank' ? `<span class="rk-badge sm r-${esc(h.rank)}">${esc(h.rank)}</span> ` : ''}<b class="${h.ok === true ? 'ok' : h.ok === false ? 'bad' : ''}">${H(h.res.key, h.res.p)}</b></td></tr>`).join('')}
    </tbody></table></div>
    ${all.length > HIST_N ? `<button class="btn btn-ghost btn-sm" data-act="testsMore">${H(histAll ? 'tt.less' : 'tt.more', { n: all.length })}</button>` : ''}</section>`;
}

/** 試験対策 (HackerRank・paiza・資格ガイド): under テスト since 段階3 (ADR 0021) */
function examHTML() {
  const card = (ic, name, sub, href, ext) => `<section class="card tt-card tt-exam"><h3><span class="tt-ic">${ic}</span>${name}</h3><p class="muted small">${sub}</p>
    <div class="row-btns left"><a class="btn btn-ghost" href="${href}"${ext ? ' target="_blank" rel="noopener"' : ''}>${H('tt.open')}${ext ? ' ↗' : ''}</a></div></section>`;
  return `<h2 class="home-h">${H('nav.exam')}</h2><div class="tt-grid">
    ${card(I.target, H('cr.nav'), H('cr.homeSub'), '#/career')}${card('HR', H('hr.title'), H('hr.homeSub'), '#/hr')}${card('pz', H('pz.title'), H('pz.homeSub'), '#/pz')}
    ${card('🎓', H('nav.certs'), H('tt.certsSub'), `https://tomo0916.github.io/ds/certs/?lang=${encodeURIComponent(L())}`, true)}</div>`;
}
export function testsHTML() {
  document.title = `${T('nav.tests')} · SQL Practice`;
  C.checkHistory();   // the 確認テスト results of this browser move into the record (once)
  const kinds = TEST_KINDS.filter(t => !['quick', 'paper'].includes(t.k) && (t.k !== 'xt' || exClassOk(C.S.klass)));   // the ones a student can open alone
  return `<main class="wrap tt-page">
    <header class="page-head"><div><h1>${H('nav.tests')}</h1><p class="muted">${H('tt.sub')}</p></div></header>
    ${teacherHTML()}
    <h2 class="home-h">${H('tt.self')}</h2>
    <div class="tt-grid">${kinds.map(cardHTML).join('')}</div>
    ${examHTML()}
    ${historyHTML()}
  </main>`;
}
