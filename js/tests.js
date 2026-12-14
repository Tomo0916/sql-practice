/* =========================================================
 * tests.js — テストを1つに (全面見直しの段階2, ADR 0018). The six tests of the app in one shape:
 * each one says the same four things — 範囲 (what it covers), 形式 (the kinds of problems), 時間 (the time limit),
 * 回数 (how often it can be taken) — and who gives it (the student alone, the teacher, or both).
 * The student's page 「テスト」 (#/tests, tests-ui.js) lists them from here, and testHistory() puts every result
 * of the record (progress) in one list. No DOM (check.mjs tests it).
 * ========================================================= */
import { RK_SEC, RK_CHAPTERS, RK_TIERS, rankParse } from './rank.js';
import { SK_LIMITS } from './skill.js';
import { QUICK_LIMITS } from './quick.js';
import { PP_LIMITS, ppFromR } from './paper.js';

/** the formats, with the names of the glossary (qb.type.* = 選択・ならべかえ・穴うめ・全部入力, tt.fmt.fix = 直す) */
export const TEST_FMTS = ['choice', 'order', 'fill', 'write', 'fix'];
export const fmtKey = f => (f === 'fix' ? 'tt.fmt.fix' : 'qb.type.' + f);

/** who: 'self' = the student takes it alone, 'teacher' = the teacher sends it, 'both'.
 *  time: [min, max] minutes (0 = no limit) — the card writes it from these numbers. tries: 'any' | 'once' | 'open' (while the teacher keeps it open) */
export const TEST_KINDS = [
  { k: 'rank', name: 'rk.title', ic: '🏅', who: 'both', scope: 'tt.scope.rank', fmt: ['choice', 'order', 'write'], time: [Math.min(...Object.values(RK_SEC)) / 60, Math.max(...Object.values(RK_SEC)) / 60], timeKey: 'tt.time.rank', tries: 'any', about: 'tt.about.rank', href: '#/rank' },
  { k: 'xt', name: 'xt.title', ic: '🎯', who: 'self', scope: 'tt.scope.xt', fmt: ['order', 'write'], time: [0, 0], tries: 'any', about: 'tt.about.xt', href: null },
  { k: 'check', name: 'ck.title', ic: '📝', who: 'both', scope: 'tt.scope.check', fmt: ['order', 'fill', 'write'], time: [0, 0], timeKey: 'tt.time.check', tries: 'any', about: 'tt.about.check', href: '#/check' },
  { k: 'level', name: 'lv.title', ic: '🪜', who: 'both', scope: 'tt.scope.level', fmt: ['fill', 'order', 'write'], time: [0, 0], tries: 'any', about: 'tt.about.level', href: '#/level' },
  { k: 'skill', name: 'sk.title', ic: '🎓', who: 'teacher', scope: 'tt.scope.skill', fmt: ['choice', 'order', 'fill', 'write', 'fix'], time: [Math.min(...SK_LIMITS), Math.max(...SK_LIMITS)], timeKey: 'tt.time.teacherRange', tries: 'once', about: 'tt.about.skill', href: '#/skill/try' },
  { k: 'paper', name: 'pp.title', ic: '📝', who: 'teacher', scope: 'tt.scope.paper', fmt: ['order', 'write'], time: [Math.min(...PP_LIMITS), Math.max(...PP_LIMITS)], timeKey: 'tt.time.teacherRange', tries: 'once1', about: 'tt.about.paper', href: null },
  { k: 'quick', name: 'qk.title', ic: '⚡', who: 'teacher', scope: 'tt.scope.quick', fmt: ['order', 'fill', 'write'], time: [0, Math.max(...QUICK_LIMITS)], timeKey: 'tt.time.teacher', tries: 'open', about: 'tt.about.quick', href: '#/quick' }
];
export const TEST_BY = Object.fromEntries(TEST_KINDS.map(t => [t.k, t]));
/** the kinds of the class's sent items (assign.js) that are tests, and the kind they belong to */
export const ASG_KIND = { rank: 'rank', rankup: 'rank', check: 'check', level: 'level', skill: 'skill', paper: 'paper' };

/** the time of a kind as { key, p } for the i18n: its own sentence (timeKey, with a b m), or none / up to m / from a to b minutes */
export function timeText(t) {
  const [a, b] = t.time;
  if (t.timeKey) return { key: t.timeKey, p: { a, b, m: b } };   // its own sentence (by stage, set by the teacher …) with the numbers
  if (!b) return { key: 'tt.time.none', p: {} };
  return a === b || !a ? { key: 'tt.time.upTo', p: { m: b } } : { key: 'tt.time.range', p: { a, b } };
}

/**
 * Every result of the record in one list, newest first:
 * { k, at, what: { key, p } | null, res: { key, p }, ok: true | false | null, href }
 *   rank  — progress.rank[<分野>-<段階>].hist  (the rank and the points)
 *   xt    — progress.lessons[<lesson>] with ex (passed: the lesson is cleared)
 *   check — progress.ckHist  (right / problems)
 *   level — progress.level  (the level now)
 *   skill — progress.sk[<sent id>] finished  (points / 100 and the level)
 *   paper — progress.pp[<sent id>] finished  (points / 100)
 * The quick test is the class's (the teacher keeps its results), so it is not here.
 */
export function testHistory(progress) {
  const p = progress || {}, out = [];
  Object.entries(p.rank || {}).forEach(([key, r]) => {
    const t = rankParse(key); if (!t || !r || !Array.isArray(r.hist)) return;
    r.hist.forEach(h => { if (h && h.at) out.push({ k: 'rank', at: h.at, what: { ch: t.ch, tier: t.tier }, res: { key: 'tt.res.rank', p: { r: h.r, s: h.s } }, ok: null, rank: h.r, pass: !!h.pass, href: `#/rank/${t.ch}/${t.tier}` }); });
  });
  Object.entries(p.lessons || {}).forEach(([key, l]) => { if (l && l.ex && l.done) out.push({ k: 'xt', at: l.done, what: { lesson: key }, res: { key: 'tt.res.xt', p: {} }, ok: true, href: `#/l/${key}/0` }); });
  (Array.isArray(p.ckHist) ? p.ckHist : []).forEach(h => { if (h && h.at) out.push({ k: 'check', at: h.at, what: { lessons: h.l }, res: { key: 'tt.res.check', p: { ok: h.ok, n: h.n } }, ok: h.n ? h.ok / h.n >= 0.8 : null, href: h.code ? `#/check/${h.code}` : '#/check' }); });
  if (p.level && Number.isInteger(p.level.lv) && p.level.at) out.push({ k: 'level', at: p.level.at, what: null, res: { key: 'tt.res.level', p: { n: p.level.lv } }, ok: null, href: '#/level' });
  Object.entries(p.sk || {}).forEach(([id, st]) => { if (st && st.end && st.res) out.push({ k: 'skill', at: st.end, what: null, res: { key: 'tt.res.skill', p: { s: st.res.s, n: st.res.lv } }, ok: null, href: `#/skill/${id}` }); });
  Object.entries(p.pp || {}).forEach(([id, st]) => { if (st && st.end && st.res) { const r = ppFromR(st.set, st.res.r); out.push({ k: 'paper', at: st.end, what: { paper: st.set, fmt: st.fmt }, res: { key: 'tt.res.paper', p: { s: r.score, m: r.max } }, ok: null, href: `#/paper/${id}` }); } });
  return out.sort((a, b) => b.at - a.at);
}

/** a short summary of each kind for its card: { key, p } or null */
export function testSummary(k, progress) {
  const p = progress || {};
  if (k === 'rank') { const n = Object.entries(p.rank || {}).filter(([key, r]) => rankParse(key) && r && r.hist && r.hist.length).length; return n ? { key: 'tt.sum.rank', p: { n, m: RK_CHAPTERS.length * RK_TIERS.length } } : null; }
  if (k === 'xt') { const n = Object.values(p.lessons || {}).filter(l => l && l.ex).length; return n ? { key: 'tt.sum.xt', p: { n } } : null; }
  if (k === 'check') { const h = (Array.isArray(p.ckHist) ? p.ckHist : []).slice(-1)[0]; return h ? { key: 'tt.sum.check', p: { ok: h.ok, n: h.n } } : null; }
  if (k === 'level') return p.level && Number.isInteger(p.level.lv) ? { key: 'tt.res.level', p: { n: p.level.lv } } : null;
  return null;
}

/** one kind's four lines (範囲・形式・時間・回数), the same on the student's and the teacher's page; H = the page's (key, vars) → HTML */
export function factsHTML(t, H) {
  const tm = timeText(t);
  return `<dl class="tt-facts">
    <div><dt>${H('tt.f.scope')}</dt><dd>${H(t.scope)}</dd></div>
    <div><dt>${H('tt.f.fmt')}</dt><dd>${t.fmt.map(f => `<span class="tt-fmt">${H(fmtKey(f))}</span>`).join('')}</dd></div>
    <div><dt>${H('tt.f.time')}</dt><dd>${H(tm.key, tm.p)}</dd></div>
    <div><dt>${H('tt.f.tries')}</dt><dd>${H('tt.tries.' + t.tries)}</dd></div></dl>`;
}
/** the teacher can send these kinds; the class's item types of each (the first one is the usual) — the quick test has its own page */
export const TC_SEND = { skill: ['skill'], paper: ['paper'], rank: ['rank', 'rankup'], check: ['check'], level: ['level'], quick: [] };

/**
 * The top of every test's result screen, in one shape (ADR 0018): the kind and what was taken, the big figures,
 * whether it passed (when the test has a pass line), the lines that say what comes next, the buttons.
 *   o = { k, sub (HTML), figs: [{ label, v (HTML), of, main }], verdict: { ok, html } | null, body (HTML), lines: [HTML], actions (HTML), cls }
 */
export function resultHeadHTML(o, H) {
  const t = TEST_BY[o.k];
  return `<section class="card tt-res ${o.cls || ''}">
    <small class="muted tt-res-kind">${t.ic} ${H(t.name)}${o.sub ? ` · ${o.sub}` : ''}</small>
    ${o.verdict ? `<p class="tt-verdict ${o.verdict.ok ? 'ok' : 'ng'}">${o.verdict.ok ? '✓' : '△'} ${o.verdict.html}</p>` : ''}
    <div class="tt-res-figs">${o.figs.map(f => `<span class="fig${f.main ? ' main' : ''}"><small>${H(f.label)}</small><span class="v"><b>${f.v}</b>${f.of !== undefined ? `<i>/ ${f.of}</i>` : ''}</span></span>`).join('')}</div>
    ${o.body || ''}
    ${(o.lines || []).filter(Boolean).map(l => `<p class="tt-res-line">${l}</p>`).join('')}
    ${o.actions ? `<div class="row-btns">${o.actions}</div>` : ''}
  </section>`;
}
