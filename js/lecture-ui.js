/* =========================================================
 * lecture-ui.js — the lecture viewer: slides, and tables whose rows
 * move between frames (kept, removed, sorted, gathered into groups).
 * One click / → / space = next frame; ← = back; A = play by itself.
 * ========================================================= */
import { th, esc, rubyHTML } from './i18n.js';
import { highlightSQL, highlightPy, fmtCell, syntaxHint } from './ui.js';
import { lectureOf, ltext } from './lectures.js';
import { quizAnswer } from './lecture-kit.js';

import { lecTrEnsure } from './lec-tr.js';
const cl = lang => lang;   // ltext: the language's own text, its translation (lec-tr.js), or English
const tx = (x, lang) => rubyHTML(ltext(x, cl(lang)));

/** the slides of a lesson's lecture as a flat list of steps: [{slide, frame}] */
export function lectureSteps(key) {
  const L = lectureOf(key);
  if (!L) return [];
  return L.slides.flatMap((s, i) => (s.frames ? s.frames.map((_, f) => ({ slide: i, frame: f }))
    : s.type === 'quiz' ? [{ slide: i, frame: 0 }, { slide: i, frame: 1 }] : [{ slide: i, frame: 0 }]));
}
/** the answer a viewer chose in a quiz slide (lesson|slide → choice number) */
const picks = new Map();
export const quizPick = (key, slide, i) => { if (i === undefined) return picks.get(`${key}|${slide}`); picks.set(`${key}|${slide}`, i); return i; };

function sqlHTML(sql, mark, hl = highlightSQL) {
  // mark the part in the SQL text (not in the coloured HTML, where a short mark like = would hit a tag)
  const i = mark ? sql.indexOf(mark) : -1;
  const h = i < 0 ? hl(sql) : `${hl(sql.slice(0, i))}<mark>${hl(mark)}</mark>${hl(sql.slice(i + mark.length))}`;
  return `<pre class="sql lec-sql ${hl === highlightPy ? 'py' : ''}">${h}</pre>`;
}
/** a number with 4 significant digits (statistics: p-values such as 0.0003 stay readable) */
const fmtSig = v => (Math.abs(v) >= 1e4 ? String(Math.round(v * 100) / 100) : String(Number(v.toPrecision(4))));
export function tableHTML(st) {
  const tmpl = st.cols.map(c => (/name/.test(c) ? 'minmax(150px, 2fr)' : 'minmax(70px, 1fr)')).join(' ');
  const hl = new Set(st.hl);
  const ccls = c => (hl.has(c) ? 'hl' : st.dim && hl.size ? 'dim' : '');
  return `<div class="lt ${st.nohead ? 'lt-nohead' : ''}" style="--cols:${tmpl}">
    ${st.title ? `<div class="lt-title">${esc(st.title)}</div>` : ''}<div class="lt-head">${st.cols.map(c => `<span class="${ccls(c)}">${esc(c)}</span>`).join('')}</div>
    <div class="lt-body">${st.rows.map(r => `<div class="lt-row ${r.cls || ''}" data-k="${esc(r.k)}">${r.idx ? `<b class="lt-idx">${r.idx}</b>` : ''}${r.cells.map((v, i) => `<span class="${ccls(st.cols[i])} ${typeof v === 'number' ? 'num' : ''}">${st.sig && typeof v === 'number' && !Number.isInteger(v) ? fmtSig(v) : fmtCell(v)}</span>`).join('')}${r.cls === 'skip' ? '<i class="lt-mark">↷</i>' : r.cls === 'cut' ? '<i class="lt-mark">✂</i>' : r.cls === 'pass' ? '<i class="lt-mark">✓</i>' : r.cls === 'fail' ? '<i class="lt-mark">✕</i>' : ''}</div>`).join('')}</div>
    <div class="lt-foot">${st.rows.filter(r => r.cls !== 'skip' && r.cls !== 'cut').length} rows</div></div>`;
}

/** the tables a query reads (two tables of a JOIN), shown side by side above the result */
const sideHTML = (side, engine) => (side ? `<div class="lec-side">${side.map(fn => tableHTML(fn(engine))).join('')}</div>` : '');

/** the HTML of one step (the frame of a slide) */
export function lectureStepHTML(lesson, step, engine, lang) {
  lecTrEnsure(lang);   // another language: its translations are loaded once, then the page draws again
  const L = lectureOf(lesson.key), s = L.slides[step.slide], hl = L.py ? highlightPy : highlightSQL;
  const code = x => (x.code || x.sql);   // Python lectures show `code`, SQL ones `sql`
  if (s.type === 'syntax') {
    return `<div class="lec-slide lec-syntax"><h2>${s.title ? tx(s.title, lang) : th('lec.syntax', lang)}</h2>
      ${s.code || lesson.syntax ? `<pre class="sql lec-big ${L.py ? 'py' : ''}">${s.code ? hl(s.code) : highlightSQL(syntaxHint(lesson, lang))}</pre>` : ''}
      <ul class="lec-notes">${s.notes.map(n => `<li>${tx(n, lang)}</li>`).join('')}</ul>
      ${s.forms ? `<h3 class="lec-forms-h">${th('lec.forms', lang)}</h3><div class="lec-forms">${s.forms.map(f => `<div class="lec-form"><span>${tx(f.label, lang)}</span>${code(f) ? `<code>${hl(code(f))}</code>` : ''}</div>`).join('')}</div>` : ''}</div>`;
  }
  if (s.type === 'recap') {   // the new form (ADR 0020): what came before, and the one idea of today
    return `<div class="lec-slide lec-recap"><h2>${th('lec.recap', lang)}</h2>
      ${s.before ? `<p class="lec-before"><b>${th('lec.before', lang)}</b>${tx(s.before, lang)}</p>` : ''}
      <p class="lec-today"><b>${th('lec.today', lang)}</b>${tx(s.today, lang)}</p></div>`;
  }
  if (s.type === 'scene') {
    return `<div class="lec-slide lec-scene"><h2>${th('lec.scene', lang)}</h2>
      <div class="lec-ask"><span class="lec-who">${tx(s.who, lang)}</span><p>${tx(s.ask, lang)}</p></div>
      <p class="lec-goal"><b>${th('lec.goal', lang)}</b>${tx(L.goal, lang)}</p>
      ${s.table || s.side ? `<div class="lec-table">${sideHTML(s.side, engine)}${s.table ? tableHTML(s.table(engine)) : ''}</div>` : ''}</div>`;
  }
  if (s.type === 'quiz') {
    const ans = quizAnswer(s, engine), pick = quizPick(lesson.key, step.slide), open = step.frame === 1;
    const label = c => (typeof c === 'string' ? esc(c) : tx(c, lang));
    return `<div class="lec-slide lec-quiz"><h2>${th('lec.quiz', lang)}</h2>
      <div class="lec-grid"><div class="lec-left">${code(s) ? sqlHTML(code(s), s.mark, hl) : ''}<p class="lec-cap">${tx(s.q, lang)}</p>
        <div class="lec-choices">${s.choices.map((c, i) => `<button class="lec-choice ${open && i === ans ? 'ok' : ''} ${open && pick === i && i !== ans ? 'bad' : ''} ${!open && pick === i ? 'picked' : ''}" data-act="lecPick" data-i="${i}" ${open ? 'disabled' : ''}>${label(c)}${open && i === ans ? ' ✓' : ''}</button>`).join('')}</div>
        ${open ? `<p class="lec-why">${tx(s.why, lang)}</p>` : `<p class="muted small">${th('lec.quizHint', lang)}</p>`}</div>
      <div class="lec-table">${sideHTML(s.side, engine)}${open && s.table ? tableHTML(s.table(engine)) : s.before ? tableHTML(s.before(engine)) : ''}</div></div></div>`;
  }
  if (s.type === 'anim') {
    const f = s.frames[step.frame];
    return `<div class="lec-slide lec-anim"><h2>${s.cases ? (L.form === 3 ? th('lec.diff', lang) : th('lec.cases', lang)) : tx(s.title, lang)}<small class="muted">${step.frame + 1} / ${s.frames.length}</small></h2>
      ${s.cases ? `<div class="lec-chips">${s.frames.map((x, i) => `<span class="${i === step.frame ? 'on' : i < step.frame ? 'done' : ''}">${x.label ? tx(x.label, lang) : i + 1}</span>`).join('')}</div>` : ''}
      <div class="lec-grid"><div class="lec-left">${code(f) ? sqlHTML(code(f), f.mark, hl) : ''}<p class="lec-cap">${tx(f.cap, lang)}</p></div>
      ${f.chart ? `<div class="lec-table lec-chart">${f.table ? tableHTML(f.table(engine)) : ''}${f.chart(engine)}</div>`   // a chart (Python Lesson 21): the data and the picture
        : f.side ? `<div class="lec-table">${sideHTML(f.side, engine)}<div data-anim>${tableHTML(f.table(engine))}</div></div>` : `<div class="lec-table" data-anim>${tableHTML(f.table(engine))}</div>`}</div></div>`;
  }
  if (s.type === 'points') return `<div class="lec-slide"><h2>${th('lesson.point', lang)}</h2><ol class="lec-points">${s.items.map(n => `<li>${tx(n, lang)}</li>`).join('')}</ol></div>`;
  if (s.type === 'mistake') {
    return `<div class="lec-slide"><h2>${th('lec.mistake', lang)}${s.title ? `<small class="muted">${tx(s.title, lang)}</small>` : ''}</h2>
      <div class="lec-mx"><span class="x">✕</span><pre class="sql wrong">${hl(s.wrong)}</pre></div>
      <p class="lec-why">${tx(s.why, lang)}</p>
      <div class="lec-mx"><span class="o">○</span><pre class="sql">${hl(s.right)}</pre></div></div>`;
  }
  if (s.type === 'practice') return `<div class="lec-slide lec-end"><div class="empty-icon">✓</div><h2>${th('lec.practiceTitle', lang)}</h2>
    ${s.items ? `<ol class="lec-points lec-sum">${s.items.map(n => `<li>${tx(n, lang)}</li>`).join('')}</ol>` : `<p class="muted">${tx(L.goal, lang)}</p>`}
    <a class="btn btn-primary" href="${L.py ? `#/py/${lesson.key}/0` : `#/l/${lesson.key}/0`}">${th('lec.toPractice', lang)}</a></div>`;
  return '';
}

/**
 * Show a step inside `box`. When the step is the next frame of the same animated slide,
 * the rows move: kept rows slide to their new place, removed rows fade out (or fly into
 * their group row), new rows fade in.
 */
export function paintStep(box, html, sameSlide, merge) {
  const old = box.querySelector('[data-anim]');
  if (!sameSlide || !old) { box.innerHTML = html; return; }
  const before = new Map();
  old.querySelectorAll('.lt-row').forEach(r => before.set(r.dataset.k, { rect: r.getBoundingClientRect(), node: r.cloneNode(true) }));
  const hostRect = old.getBoundingClientRect();
  box.innerHTML = html;
  const neu = box.querySelector('[data-anim]');
  if (!neu) return;
  const hostNow = neu.getBoundingClientRect();
  const seen = new Set();
  neu.querySelectorAll('.lt-row').forEach(r => {
    const b = before.get(r.dataset.k);
    seen.add(r.dataset.k);
    if (!b) { r.classList.add('lt-in'); return; }
    const n = r.getBoundingClientRect();
    const dx = b.rect.left - n.left, dy = b.rect.top - n.top;
    if (!dx && !dy) return;
    r.style.transition = 'none'; r.style.transform = `translate(${dx}px, ${dy}px)`;
    requestAnimationFrame(() => requestAnimationFrame(() => { r.style.transition = 'transform .7s cubic-bezier(.2,.7,.2,1)'; r.style.transform = ''; }));
  });
  // rows that are gone: a copy stays where it was and fades out, or flies into its group's row
  neu.style.position = 'relative';
  for (const [k, b] of before) {
    if (seen.has(k)) continue;
    const g = b.node; g.classList.add('lt-ghost');
    Object.assign(g.style, { position: 'absolute', left: (b.rect.left - hostNow.left) + 'px', top: (b.rect.top - hostNow.top) + 'px', width: b.rect.width + 'px' });
    neu.appendChild(g);
    const target = merge && merge[k] != null ? neu.querySelector(`.lt-row[data-k="${CSS.escape(String(merge[k]))}"]`) : null;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      g.style.transition = 'transform .7s ease, opacity .7s ease';
      if (target) { const t = target.getBoundingClientRect(); g.style.transform = `translate(${t.left - b.rect.left}px, ${t.top - b.rect.top}px) scale(.96)`; }
      else g.style.transform = 'translateX(40px)';
      g.style.opacity = '0';
    }));
    setTimeout(() => g.remove(), 800);
  }
  void hostRect;
}
