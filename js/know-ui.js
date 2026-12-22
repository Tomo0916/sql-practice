/* =========================================================
 * know-ui.js — the 「SQLの知識」 pages (ADR 0025): #/know (the topics) and #/know/<topic | l:<lesson> | all> (a round of
 * 5 questions on the 問題画面 v2 look: the question on the left, the answers on the right, the check at the bottom).
 * The questions come from know.js. A round: 5 XP for each right first answer, written once in the XP ledger (kn:<seed>).
 * ========================================================= */
import { t, th, esc } from './i18n.js';
import { I, highlightSQL, gridHTML } from './ui.js';
import { LESSONS } from './lessons.js';
const LESSON_BY_KEY = Object.fromEntries(LESSONS.map(l => [l.key, l]));
import { KN_TOPICS, KN_PER_SET, KN_XP, knSet, knRecord, topicsOfLesson, knMissAdd } from './know.js';
import { asgById, knItemSet, knTopicsOf } from './assign.js';
import { xpAdd } from './xp.js';

let C = null;   // { S, render, save, toast, heroBarHTML }
export function installKnow(ctx) {
  C = ctx;
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-kn]'); if (!b || !C) return;
    const K = C.S.know; const d = b.dataset.kn;
    if (d === 'pick' && K && !K.checked) { K.pick = +b.dataset.i; return C.render(); }
    if (d === 'check' && K && !K.checked && K.pick !== null) { check(); return C.render(); }
    if (d === 'next' && K) { if (K.i + 1 >= K.items.length) finish(); else Object.assign(K, { i: K.i + 1, pick: null, checked: false }); return C.render(); }
    if (d === 'again' && K) { C.S.know = null; return C.render(); }
    if (d === 'retry' && K && K.done) {   // only the questions missed in this round, again (no XP, no record: a second look)
      const items = K.items.filter((q, i) => !K.res[i]); if (!items.length) return;
      C.S.know = { key: K.key, seed: K.seed, topics: K.topics, items, i: 0, pick: null, checked: false, res: [], done: false, retry: true };
      return C.render();
    }
  });
  document.addEventListener('keydown', e => {   // Enter: check, then next
    const K = C && C.S.know; if (!K || K.done || e.key !== 'Enter' || !document.querySelector('.kn-page')) return;
    if (e.target.closest('input, textarea, [contenteditable]')) return;
    e.preventDefault(); const b = document.querySelector(K.checked ? '[data-kn="next"]' : '[data-kn="check"]'); if (b) b.click();
  });
}
const L = () => C.S.settings.lang;
const T = (k, v) => t(k, L(), v);
const code = s => s.replace(/`([^`]+)`/g, '<code>$1</code>');   // `SQL` in a text → code
const H = (k, v) => `<span class="tx">${code(th(k, L(), v && Object.fromEntries(Object.entries(v).map(([a, b]) => [a, esc(b)]))))}</span>`;

/* ---------- a round ---------- */
function topicsOf(key) {
  if (key === 'all') return KN_TOPICS.map(x => x[0]);
  if (key.startsWith('l:')) return topicsOfLesson(key.slice(2));
  return KN_TOPICS.some(x => x[0] === key) ? [key] : [];
}
function start(key) {
  if (key.startsWith('as:')) {   // sent by the teacher (配信, ADR 0029): the item's questions, the same for the whole class
    const it = C.S.klass ? asgById(C.S.klass, key.slice(3)) : null; if (!it || it.type !== 'know') return null;
    const items = knItemSet(it); if (!items.length) return null;
    return (C.S.know = { key, seed: 'as:' + it.id, topics: knTopicsOf(it.ref), items, i: 0, pick: null, checked: false, res: [], done: false, asg: it.id });
  }
  const topics = topicsOf(key); if (!topics.length) return null;
  const seed = `${key}|${Date.now().toString(36)}`;
  return (C.S.know = { key, seed, topics, items: knSet(topics, seed), i: 0, pick: null, checked: false, res: [], done: false });
}
const backOf = key => (key.startsWith('l:') ? `#/l/${key.slice(2)}/0` : key.startsWith('as:') ? '#/' : '#/know');
function check() {
  const K = C.S.know, q = K.items[K.i];
  K.checked = true; K.res[K.i] = K.pick === q.ans;
  if (!K.res[K.i]) knMissAdd(C.S.progress, q);   // back in the review tomorrow (ADR 0032)
}
function finish() {
  const K = C.S.know; K.done = true;
  const right = K.res.filter(Boolean).length, p = C.S.progress;
  if (K.retry) { K.xp = 0; return C.save(); }
  K.xp = right * KN_XP;
  [...new Set(K.items.map(q => q.topic))].forEach(tp => { const idx = K.items.map((q, i) => (q.topic === tp ? i : -1)).filter(i => i >= 0); knRecord(p, tp, idx.filter(i => K.res[i]).length, idx.length); });   // each topic: its own questions
  if (K.xp) xpAdd(p, 'kn:' + K.seed.replace(/[^\w.:-]/g, '_').slice(0, 56), K.xp);
  if (K.asg && C.asgDone) C.asgDone(K.asg, `${right}/${K.items.length}`, { s: right, n: K.items.length, r: K.res.map(x => (x ? 1 : 0)).join('') });   // 配信: the first finish counts
  C.save();
}

const FMT_TAG = { choice: 'kn.fmt.choice', tf: 'kn.fmt.tf', mark: 'kn.fmt.mark', spot: 'kn.fmt.spot' };
/* the question's SQL and its answers — for a round here, and for a knowledge question inside the other pages (ADR 0030).
 * st = { pick, checked, right, hide (a test: the right answer is not shown) }; act = the attribute of an option ('data-kn="pick"') */
const stOf = K => ({ pick: K.pick, checked: K.checked, right: K.res[K.i] });
export function knSqlHTML(q, st) {
  if (!q.sql) return '';
  if (q.fmt === 'mark') {   // the □ around the value, filled in after the check
    const fill = st.checked && st.pick !== null && st.pick !== undefined ? (q.opts[st.pick].c || '') : '';
    return `<pre class="kn-sql"><code>${highlightSQL(q.sql).replace(/□/g, `<span class="kn-slot ${st.checked ? (st.right ? 'ok' : 'bad') : ''}">${esc(fill) || '&nbsp;'}</span>`)}</code></pre>`;
  }
  return `<pre class="kn-sql"><code>${highlightSQL(q.sql)}</code></pre>`;
}
function optLabel(o) { return o.c !== undefined ? `<code>${highlightSQL(o.c)}</code>` : H(o.k, o.v); }
export function knAnswersHTML(q, st, act = 'data-kn="pick"') {
  const cls = i => (!st.checked ? (st.pick === i ? 'on' : '') : st.hide ? (i === st.pick ? (st.right ? 'right' : 'wrong') : 'off') : i === q.ans ? 'right' : i === st.pick ? 'wrong' : 'off');
  const mk = i => (cls(i) === 'right' ? `<span class="kn-mk">${I.check}</span>` : cls(i) === 'wrong' ? `<span class="kn-mk">${I.x}</span>` : '');   // the mark, not the colour alone
  if (q.fmt === 'spot') return `<div class="kn-spot" role="group" aria-label="${esc(T('kn.q.spot'))}">${q.opts.map((o, i) => `<button class="kn-tok ${cls(i)}" ${act} data-i="${i}" ${st.checked ? 'disabled' : ''}>${highlightSQL(o.c)}${mk(i)}</button>`).join('')}</div>`;
  return `<div class="kn-opts ${q.fmt === 'tf' ? 'tf' : ''} ${q.fmt === 'mark' ? 'mark' : ''}">${q.opts.map((o, i) => `<button class="kn-opt ${cls(i)}" ${act} data-i="${i}" aria-pressed="${st.pick === i}" ${st.checked ? 'disabled' : ''}>
      ${q.fmt === 'choice' ? `<span class="kn-letter">${'ABCD'[i]}</span>` : ''}<span class="kn-ol">${optLabel(o)}</span>${mk(i)}</button>`).join('')}</div>`;
}
/** the tags over a question: its form and topic */
export const knTagsHTML = q => `<div class="kn-tags"><span class="tag">${H(FMT_TAG[q.fmt])}</span><span class="tag ghost">${H('kn.t.' + q.topic)}</span></div>`;
/** the question itself (the left side of a page) */
export const knQuestionHTML = (q, st) => `${knTagsHTML(q)}<h1 class="kn-q">${H(q.key, q.v)}</h1>${q.fmt !== 'spot' ? knSqlHTML(q, st) : ''}${knTableHTML(q)}`;
/** a question about a table (how many rows …): the table itself, to look at (2026-12-17: it was not shown) */
function knTableHTML(q) {
  if (!q.table || !C || !C.S.engine) return '';
  let d = null; try { d = C.S.engine.tableData(q.table); } catch (e) { d = null; }
  return d ? `<div class="kn-table"><h4 class="mono">${esc(q.table)}</h4><div class="data-box">${gridHTML(d, { rowNums: true })}</div></div>` : '';
}

/** the page: the topics, or a round */
export function knowHTML(key) {
  const S = C.S;
  if (!key) return listHTML();
  let K = S.know;
  if (!K || K.key !== key) K = start(key);
  if (!K) return listHTML();
  if (K.done) return resultHTML(K);
  S.fxOn = true;
  const q = K.items[K.i], back = backOf(key);
  const lesson = key.startsWith('l:') ? LESSON_BY_KEY[key.slice(2)] : null;
  const steps = K.items.map((x, j) => `<span class="fx-step ${j === K.i ? 'on' : ''} ${K.res[j] === true ? 'solved' : K.res[j] === false ? 'missed' : ''}"><span class="fx-ck">${K.res[j] === true ? I.check : ''}</span><span class="fx-sl">${j + 1}</span></span>`).join('');
  const fb = !K.checked ? '' : `<div class="fb ${K.res[K.i] ? 'ok' : 'bad'}" role="status"><div class="fb-icon">${K.res[K.i] ? I.check : '!'}</div>
      <div class="fb-body"><h3>${H(K.res[K.i] ? 'kn.ok' : 'kn.bad')}${K.res[K.i] && !K.retry ? ` <span class="xp-gain">+${KN_XP} XP</span>` : ''}</h3><p>${H(q.why, q.wv)}</p></div>
      <button class="btn ${K.res[K.i] ? 'btn-ok' : 'btn-primary'} fb-next" data-kn="next">${H(K.i + 1 >= K.items.length ? 'kn.finish' : 'kn.next')}${I.next}</button></div>`;
  // ADR 0038: one column (the question is short; two halves left the left one empty on a computer), the check and its feedback in one bar at the bottom
  return `<main class="fx kn-page kn-solo" style="--cc:var(--accent)">
    <header class="fx-top"><a class="fx-x" href="${back}" aria-label="${esc(T('fx.close'))}" title="${esc(T('fx.close'))}">${I.x}</a>
      <div class="fx-title"><small>${lesson ? `${H('lesson.of', { a: lesson.no })}` : H('kn.title')}</small><b>${K.retry ? H('kn.retryTitle') : lesson ? H('kn.lessonQuiz') : key.startsWith('as:') ? H('kn.sent') : key === 'all' ? H('kn.mix') : H('kn.t.' + key)}</b></div>
      <nav class="fx-steps plist">${steps}</nav><span class="kn-count" aria-live="polite">${K.i + 1} / ${K.items.length}</span>
      ${C.xpTopHTML ? C.xpTopHTML() : ''}
    </header>
    <div class="kn-body"><div class="kn-col">
      <section class="kn-qbox">${knQuestionHTML(q, stOf(K))}</section>
      <section class="kn-abox" id="ws">${knAnswersHTML(q, stOf(K))}</section>
    </div></div>
    <div class="kn-bar ${K.checked ? 'is-fb ' + (K.res[K.i] ? 'ok' : 'bad') : ''}"><div class="kn-col" id="ws-fb">${K.checked ? fb : `<span class="hint-key">${H('kn.enter')}</span><button class="btn btn-primary btn-run" data-kn="check" ${K.pick === null ? 'disabled' : ''}>${I.check}${H('kn.check')}</button>`}</div></div>
  </main>`;
}
/** the right answer of a question, as it was shown */
function rightHTML(q) { const o = q.opts[q.ans]; return q.fmt === 'spot' ? `<code>${highlightSQL(o.c)}</code>` : optLabel(o); }
function resultHTML(K) {
  const right = K.res.filter(Boolean).length, n = K.items.length, miss = n - right, back = backOf(K.key);
  const all = right === n, good = right / n >= 0.6;
  const item = (q, i) => { const ok = K.res[i];
    return `<li class="${ok ? 'ok' : 'bad'}"><details ${ok ? '' : 'open'}><summary><span class="kn-ri">${ok ? I.check : I.x}</span><b>${H(q.key, q.v)}</b></summary>
      <div class="kn-rb">${q.sql ? `<pre class="kn-sql sm"><code>${highlightSQL(q.sql)}</code></pre>` : ''}
        <p class="kn-ra"><span class="tag ok">${H('kn.rightAns')}</span> ${rightHTML(q)}</p><p class="muted small">${H(q.why, q.wv)}</p></div></details></li>`; };
  return `<main class="wrap kn-result"><section class="card kn-res">
      <span class="kn-res-ic ${all ? 'all' : good ? 'good' : 'low'}">${all ? I.trophy : good ? I.check : I.repeat}</span>
      <h1>${H('kn.result', { a: right, b: n })}</h1>
      <div class="kn-dots" aria-hidden="true">${K.res.map(x => `<i class="${x ? 'ok' : 'bad'}"></i>`).join('')}</div>
      ${K.xp ? `<p class="kn-res-xp"><span class="xp-gain">+${K.xp} XP</span></p>` : ''}
      <p class="muted">${H(all ? 'kn.resAll' : 'kn.resMiss')}</p>
      <ol class="kn-res-list">${K.items.map(item).join('')}</ol>
      <div class="kn-res-btns">${miss ? `<button class="btn btn-primary" data-kn="retry">${I.repeat}${H('kn.retryMiss', { n: miss })}</button>` : ''}
        <button class="btn ${miss ? 'btn-ghost' : 'btn-primary'}" data-kn="again">${miss ? '' : I.repeat}${H('kn.again')}</button><a class="btn btn-ghost" href="${back}">${H(K.key.startsWith('l:') ? 'kn.backLesson' : K.key.startsWith('as:') ? 'kn.backSent' : 'kn.back')}</a></div>
    </section></main>`;
}
function listHTML() {
  const rec = C.S.progress.kn || {}, tried = KN_TOPICS.filter(([tp]) => rec[tp]).length;
  const card = ([tp, ls]) => { const r = rec[tp], best = r ? r.best : 0;
    return `<a class="card kn-topic ${r && best >= 100 ? 'done' : ''}" href="#/know/${tp}">
      <span class="kn-th"><b>${H('kn.t.' + tp)}</b><span class="kn-go">${I.next}</span></span>
      <p class="muted small">${H('kn.d.' + tp)}</p>
      <span class="kn-meter" aria-hidden="true"><i style="width:${best}%"></i></span>
      <span class="kn-meta">${r ? `<span class="${best >= 100 ? 'ok' : ''}">${H('kn.best', { n: best })}</span><span class="muted">${H('kn.rounds', { n: r.n })}</span>` : `<span class="muted">${H('kn.new')}</span>`}
        <span class="kn-ls muted">${ls.filter(k => LESSON_BY_KEY[k]).map(k => `L${LESSON_BY_KEY[k].no}`).join(' · ')}</span></span></a>`; };
  return `<main class="wrap kn-list">
    <header class="page-head"><h1>${I.book} ${H('kn.title')}</h1><p class="muted">${H('kn.lead')}</p></header>
    <a class="card kn-mixcard" href="#/know/all"><span class="kn-mix-ic">${I.repeat}</span><div><b>${H('kn.mix')}</b><p class="muted small">${H('kn.mixSub')}</p></div><span class="btn btn-primary">${H('kn.start', { n: KN_PER_SET })}${I.next}</span></a>
    <div class="kn-prog"><span>${H('kn.topicsDone', { a: tried, b: KN_TOPICS.length })}</span><span class="kn-meter"><i style="width:${Math.round(100 * tried / KN_TOPICS.length)}%"></i></span></div>
    <div class="kn-grid">${KN_TOPICS.map(card).join('')}</div>
  </main>`;
}
