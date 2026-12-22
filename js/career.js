/* =========================================================
 * career.js — 就活とSQL (ADR 0040): how paiza and HackerRank turn what is learned here into a result
 * a company can see. For students who want a job in Japan (international students and Japanese
 * vocational students). Facts as checked on 2026-12-22 (paiza.jp, hackerrank.com): the page says to
 * check the official sites, since services change.
 * ========================================================= */
import { th, t, esc } from './i18n.js';
import { I } from './ui.js';

let L = () => 'en';
export function installCareer(ctx) { L = ctx.L; }
const T = (k, v) => t(k, L(), v);
const H = (k, v) => `<span class="tx">${th(k, L(), v && Object.fromEntries(Object.entries(v).map(([a, b]) => [a, esc(b)])))}</span>`;

const PZ_URL = 'https://paiza.jp/student', HR_URL = 'https://www.hackerrank.com/skills-verification';

export function careerHTML() {
  document.title = `${T('cr.nav')} · SQL Practice`;
  const li = (keys, v) => keys.map(k => `<li>${H(k, v)}</li>`).join('');
  const row = ([a, b, c]) => `<tr><th>${H(a)}</th><td>${H(b)}</td><td>${H(c)}</td></tr>`;
  return `<main class="wrap narrow cr-page">
    <section class="card cr-hero"><span class="cr-ic" aria-hidden="true">${I.target}</span><div>
      <h1>${H('cr.title')}</h1><p class="muted">${H('cr.lead')}</p></div></section>
    <div class="cr-two">
      <section class="card cr-svc"><h2><span class="hr-logo pz-logo" aria-hidden="true">pz</span>${H('cr.pzH')}</h2>
        <ul class="hr-ul">${li(['cr.pz1', 'cr.pz2', 'cr.pz3', 'cr.pz4', 'cr.pz5'], { words: T('pz.wordsH') })}</ul>
        <div class="row-btns left"><a class="btn btn-primary" href="#/pz">${H('cr.toPz')}${I.next}</a><a class="btn btn-ghost" href="${PZ_URL}" target="_blank" rel="noopener">${H('cr.offPz')} ↗</a></div></section>
      <section class="card cr-svc"><h2><span class="hr-logo" aria-hidden="true">HR</span>${H('cr.hrH')}</h2>
        <ul class="hr-ul">${li(['cr.hr1', 'cr.hr2', 'cr.hr3', 'cr.hr4'])}</ul>
        <div class="row-btns left"><a class="btn btn-primary" href="#/hr">${H('cr.toHr')}${I.next}</a><a class="btn btn-ghost" href="${HR_URL}" target="_blank" rel="noopener">${H('cr.offHr')} ↗</a></div></section>
    </div>
    <section class="card"><h2>${H('cr.tblH')}</h2><div class="cr-tw"><table class="wtable cr-table">
      <thead><tr><th></th><th>paiza</th><th>HackerRank</th></tr></thead>
      <tbody>${[['cr.tLang', 'cr.pzLang', 'cr.hrLang'], ['cr.tGet', 'cr.pzGet', 'cr.hrGet'], ['cr.tUse', 'cr.pzUse', 'cr.hrUse'], ['cr.tFor', 'cr.pzFor', 'cr.hrFor']].map(row).join('')}</tbody></table></div></section>
    <section class="card"><h2>${H('cr.stepH')}</h2><ol class="cr-steps">${li(['cr.s1', 'cr.s2', 'cr.s3', 'cr.s4'], { exam: T('nav.exam') })}</ol></section>
    <section class="card"><h2>${H('cr.esH')}</h2><ul class="cr-es">${li(['cr.es1', 'cr.es2'])}</ul></section>
    <section class="card cr-note"><h2>${I.alert} ${H('cr.noteH')}</h2><ul class="hr-ul">${li(['cr.note1', 'cr.note2'])}</ul></section>
  </main>`;
}
