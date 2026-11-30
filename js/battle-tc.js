/* =========================================================
 * battle-tc.js — SQLクイズバトル on the teacher page (the class's バトル tab), made to be shown on a projector.
 *   1. 準備: team or everyone for themselves, how many teams, the time, the lessons it asks
 *   2. チーム: the class split at random (again if wanted); the students see their team
 *   3. バトル中: the time and each team's average, live from the class log; the same board goes to the students'
 *      screens every few seconds (a broadcast), and can be kept secret for the last minute
 *   4. 結果: teams by average, each team's MVP (活躍者), everyone's points; shown to the students too
 * The battle is saved in classes.tasks.battle; the answers are the class log's qb: rows (S.qbAtt).
 * ========================================================= */
import { t, th, esc } from './i18n.js';
import { I, lessonPickHTML, lessonGroups } from './ui.js';
import { LESSONS } from './lessons.js';
import { nowMs } from './timer.js';
import * as backend from './backend.js';
import { QB_TYPES, QB_PTS, QB_TEAM_COLORS, QB_MAX_TEAMS, QB_SECS, qbNewId, qbLessons, qbDefaultLessons, qbAssign, qbResults, qbPublish, qbScores, places, qbHidden, qbLivePayload } from './battle.js';

/** from teacher.js: { S, toast, refreshTab } */
let C = null;
export function installBattleTc(ctx) { C = ctx; }
const L = () => C.S.settings.lang;
const T = (k, v) => t(k, L(), v);
const H = (k, v) => `<span class="tx">${th(k, L(), v && Object.fromEntries(Object.entries(v).map(([a, b]) => [a, esc(b)])))}</span>`;
const qbOf = k => { const b = k && k.tasks && k.tasks.battle; return b && typeof b === 'object' && typeof b.id === 'string' ? b : null; };
function qbPhase(b) {
  if (!b) return null;
  if (b.state === 'done') return 'done';
  if (b.state !== 'run') return 'ready';
  const now = nowMs();
  return b.end && now >= b.end ? 'done' : now < b.start ? 'count' : 'run';
}
const teamName = tm => T('qb.team.' + tm);
const teamTag = tm => `<span class="qb-team" style="--tc:${QB_TEAM_COLORS[tm]}"><i></i>${esc(teamName(tm))}</span>`;
const clock = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

/* ---------- the settings of the next battle (this browser) ---------- */
const KEY = id => 'sqln.tcBattle.' + id;
function draft(c) {
  let d = null; try { d = JSON.parse(localStorage.getItem(KEY(c.id))); } catch (e) { d = null; }
  d = Object.assign({ mode: 'team', teams: 4, sec: 300, lessons: null, live: 'show' }, d || {});
  if (!['show', 'last'].includes(d.live)) d.live = 'show';
  if (!QB_SECS.includes(d.sec)) d.sec = 300;
  d.teams = Math.max(2, Math.min(QB_MAX_TEAMS, parseInt(d.teams, 10) || 4));
  if (!Array.isArray(d.lessons)) d.lessons = qbDefaultLessons(c.lessons);
  d.lessons = qbLessons(d.lessons);
  return d;
}
const keepDraft = (c, d) => { try { localStorage.setItem(KEY(c.id), JSON.stringify(d)); } catch (e) { /* full */ } };

/* ---------- saving the battle to the class ---------- */
let saving = Promise.resolve();
function put(b) {
  const c = C.S.klass; if (!c) return saving;
  const tasks = Object.assign({}, c.tasks || {}, { battle: b });
  c.tasks = tasks;   // at once on this page; the class row comes back from the database
  C.refreshTab();
  saving = saving.then(() => backend.updateClass(c.id, { tasks }).then(k => { if (C.S.klass && k && k.id === c.id) C.S.klass.tasks = k.tasks; }))
    .catch(e => { console.error(e); C.toast(T('class.netError')); });
  return saving;
}
const nicks = () => (C.S.members || []).map(m => m.nickname).filter(n => typeof n === 'string');
/** students who joined after the teams were made go to the smallest teams */
let lateSig = '';
function syncAssign(b) {
  if (b.mode !== 'team' || !['ready', 'count', 'run'].includes(qbPhase(b))) return;
  const miss = nicks().filter(n => !Object.prototype.hasOwnProperty.call(b.assign || {}, n));
  const sig = b.id + '|' + miss.join(',');
  if (!miss.length || sig === lateSig) return;
  lateSig = sig;
  setTimeout(() => put(Object.assign({}, b, { assign: qbAssign(nicks(), b.teams, `${b.id}|late|${miss.join(',')}`, b.assign || {}) })), 0);
}

/* ---------- the timer: on screen, the board for the students, and the results when the time is up.
 * It runs while a battle runs in the open class, whichever tab the teacher is on. ---------- */
let tick = null, finishing = null, sent = { sig: '', at: 0 };
/** from teacher.js too (a class opened, the class log changed): make sure the timer runs */
export function battleEnsure() { const b = qbOf(C && C.S.klass); if (b && b.state === 'run') ensureTick(); }
function ensureTick() {
  if (tick) return;
  tick = setInterval(() => {
    const c = C.S.klass, b = qbOf(c);
    if (!b || b.state !== 'run' || C.S.route.view !== 'class') { clearInterval(tick); tick = null; return; }
    const ph = qbPhase(b), now = nowMs(), onTab = C.S.route.tab === 'battle', el = onTab && document.getElementById('qbt-time');
    if (el) {
      const left = ph === 'count' ? b.start - now : b.end - now, w = el.closest('.qbt-time');
      el.textContent = ph === 'count' ? T('qb.tc.startsIn', { n: Math.max(1, Math.ceil(left / 1000)) }) : clock(left);
      if (w) w.classList.toggle('low', ph === 'run' && left <= 30000);
      if ((ph === 'run') !== (w && w.dataset.ph === 'run') || qbHidden(b, now) !== !!document.querySelector('.qbt-secret')) C.refreshTab();
    }
    if (ph === 'run') sendBoard(c, b, now);
    if (now >= b.end + 3000 && finishing !== b.id) { finishing = b.id; finish(b); }   // a few seconds for the last answers to arrive
  }, 500);
}
/** the board for the students' screens: when it changes (at most every 3 s), and every 15 s anyway (for a page opened late) */
function sendBoard(c, b, now) {
  const p = qbLivePayload(b, qbResults(b, C.S.qbAtt || [], C.S.members), now), sig = JSON.stringify(p);
  if (!((sig !== sent.sig && now - sent.at >= 3000) || now - sent.at >= 15000)) return;
  sent = { sig, at: now };
  backend.battleBroadcast(c.id, p);
}
function finish(b) {
  const res = qbResults(b, C.S.qbAtt || [], C.S.members);
  return put(Object.assign({}, b, { state: 'done', end: Math.min(b.end, nowMs()), result: qbPublish(res) }));
}

/* ---------- the tab ---------- */
export function battleTcHTML() {
  const c = C.S.klass, b = qbOf(c);
  if (!b) return setupHTML(c, draft(c));
  syncAssign(b);
  const ph = qbPhase(b);
  if (b.state === 'run') ensureTick();   // (teacher.js also starts it when the class opens)
  if (ph === 'ready') return readyHTML(b);
  if (ph === 'count' || ph === 'run') return runHTML(b, ph);
  return doneHTML(b);
}
const seg = (k, vals, cur, name) => `<div class="seg">${vals.map(v => `<button type="button" class="seg-b ${String(v) === String(cur) ? 'on' : ''}" data-qbt-set="${k}" data-v="${v}" aria-pressed="${String(v) === String(cur)}">${name(v)}</button>`).join('')}</div>`;
const rulesHTML = () => `<div class="qb-rules">${QB_TYPES.map(k => `<div class="qb-rule k-${k}"><b>${H('qb.type.' + k)}</b><span class="qb-p">${H('qb.pts', { n: QB_PTS[k] })}</span><small class="muted">${H('qb.typeD.' + k)}</small></div>`).join('')}</div>`;
function setupHTML(c, d) {
  const groups = lessonGroups(LESSONS.filter(l => qbLessons([l.key]).length), L());
  return `<section class="card qb-setup"><h2>${I.trophy}${H('qb.title')}</h2><p class="muted">${H('qb.tc.lead')}</p>
      <div class="qb-form">
        <div class="fld"><span>${H('qb.tc.mode')}</span>${seg('mode', ['team', 'solo'], d.mode, v => H(v === 'team' ? 'qb.tc.team' : 'qb.tc.solo'))}</div>
        ${d.mode === 'team' ? `<div class="fld"><span>${H('qb.tc.teams')}</span>${seg('teams', [2, 3, 4, 5, 6], d.teams, v => esc(String(v)))}</div>` : ''}
        <div class="fld"><span>${H('qb.tc.time')}</span>${seg('sec', QB_SECS, d.sec, v => H('qb.tc.min', { n: v / 60 }))}</div>
        <div class="fld"><span>${H('qb.tc.live')}</span>${seg('live', ['show', 'last'], d.live, v => H(v === 'show' ? 'qb.tc.liveShow' : 'qb.tc.liveLast'))}</div>
      </div>
      <div class="fld"><span>${H('qb.tc.scope')}</span>${lessonPickHTML({ id: 'qb', lang: L(), chosen: d.lessons, groups })}</div>
      <h3 class="qb-h3">${H('qb.tc.points')}</h3>${rulesHTML()}
      <p class="muted small">${H('qb.avgNote')}</p>
      <div class="row-btns"><button class="btn btn-primary btn-lg" data-qbt-do="make" ${d.lessons.length && nicks().length ? '' : 'disabled'}>${I.users}${H(d.mode === 'team' ? 'qb.tc.make' : 'qb.tc.ready')}</button>
        ${!nicks().length ? `<span class="muted small">${H('qb.tc.noMembers')}</span>` : !d.lessons.length ? `<span class="muted small">${H('qb.tc.needLessons')}</span>` : ''}</div></section>`;
}
function teamsHTML(b, score) {
  const by = Array.from({ length: b.teams }, () => []);
  Object.entries(b.assign || {}).forEach(([n, tm]) => { if (by[tm]) by[tm].push(n); });
  return `<div class="qbt-teams">${by.map((ms, tm) => `<div class="qbt-team" style="--tc:${QB_TEAM_COLORS[tm]}"><h3>${teamTag(tm)} <small class="muted">${H('qb.members', { n: ms.length })}</small></h3>
      <ul>${ms.sort((x, y) => x.localeCompare(y)).map(n => `<li>${esc(n)}${score ? ` <b>${esc(String(score(n)))}</b>` : ''}</li>`).join('')}</ul></div>`).join('')}</div>`;
}
function readyHTML(b) {
  return `<section class="card qb-stage"><div class="qbt-top"><h2>${I.trophy}${H('qb.title')}</h2><span class="tag">${H(b.mode === 'team' ? 'qb.tc.teamN' : 'qb.tc.solo', { n: b.teams })}</span><span class="tag">${H('qb.tc.min', { n: Math.round(b.sec / 60) })}</span><span class="tag">${H('qb.tc.lessonsN', { n: (b.lessons || []).length })}</span>${b.hideLast ? `<span class="tag">${H('qb.tc.liveLast')}</span>` : ''}</div>
      <p class="muted">${H(b.mode === 'team' ? 'qb.tc.waiting' : 'qb.tc.waitingSolo')}</p>
      ${b.mode === 'team' ? teamsHTML(b) : `<p>${H('qb.tc.membersN', { n: nicks().length })}</p>`}
      <div class="row-btns"><button class="btn btn-primary btn-lg" data-qbt-do="start">${I.play}${H('qb.tc.start')}</button>
        ${b.mode === 'team' ? `<button class="btn btn-ghost" data-qbt-do="shuffle">${I.shuffle}${H('qb.tc.shuffle')}</button>` : ''}
        <button class="btn btn-ghost" data-qbt-do="cancel">${I.x}${H('qb.tc.cancel')}</button></div></section>`;
}
/** live: the time, each team's average (or the best students), what was just solved */
function runHTML(b, ph) {
  const res = qbResults(b, C.S.qbAtt || [], C.S.members), left = ph === 'count' ? b.start - nowMs() : b.end - nowMs(), secret = qbHidden(b, nowMs());
  const joined = res.people.length, top = Math.max(1, ...res.teams.map(x => x.avg), ...res.people.slice(0, 1).map(x => x.pts));
  const board = b.mode === 'team'
    ? `<ol class="qbt-bars">${res.teams.map((x, i) => `<li style="--tc:${QB_TEAM_COLORS[x.t]}"><span class="qb-place">${places(res.teams, y => y.avg)[i]}</span>${teamTag(x.t)}<span class="qbt-bar"><i style="width:${Math.round(x.avg / top * 100)}%"></i></span><b>${H('qb.avg', { n: x.avg })}</b><small class="muted">${H('qb.members', { n: x.n })}</small></li>`).join('')}</ol>`
    : `<ol class="qbt-bars">${res.people.slice(0, 10).map((x, i) => `<li><span class="qb-place">${places(res.people, y => y.pts)[i]}</span><b class="qbt-nick">${esc(x.nick)}</b><span class="qbt-bar"><i style="width:${Math.round(x.pts / top * 100)}%"></i></span><b>${H('qb.pts', { n: x.pts })}</b></li>`).join('')}</ol>`;
  const nick = new Map((C.S.members || []).map(m => [m.user_id, m.nickname]));
  const recent = (C.S.qbAtt || []).filter(a => a.ok && a.problem_id.startsWith(`qb:${b.id}:`) && a.reason !== 'join').slice(-6).reverse()
    .map(a => { const k = String(a.reason || '').split(':')[0]; return QB_PTS[k] ? `<li><b>${esc(nick.get(a.user_id) || '?')}</b> ${esc(T('qb.type.' + k))} <span class="qb-p">+${QB_PTS[k]}</span></li>` : ''; }).join('');
  return `<section class="card qb-stage run"><div class="qbt-top"><h2>${I.trophy}${H('qb.title')}</h2>
        <span class="qbt-time${ph === 'run' && left <= 30000 ? ' low' : ''}" data-ph="${ph}">${I.timer}<b id="qbt-time">${ph === 'count' ? esc(T('qb.tc.startsIn', { n: Math.max(1, Math.ceil(left / 1000)) })) : clock(left)}</b></span>
        <span class="muted">${H('qb.tc.joined', { n: joined })}</span></div>
      ${secret ? `<div class="qbt-secret"><b>${H('qb.live.hiddenBig')}</b><p class="muted">${H('qb.tc.hidden')}</p></div>` : `${board}${recent ? `<ul class="qbt-recent">${recent}</ul>` : ''}`}
      <div class="row-btns"><button class="btn btn-ghost" data-qbt-do="full">${I.expand}${H('qb.tc.full')}</button><button class="btn btn-ghost" data-qbt-do="more">${I.plus}${H('qb.tc.more')}</button><button class="btn btn-ghost" data-qbt-do="stop">${I.x}${H('qb.tc.stop')}</button></div></section>`;
}
function doneHTML(b) {
  const res = qbResults(b, C.S.qbAtt || [], C.S.members), byType = Object.fromEntries(QB_TYPES.map(k => [k, 0]));
  qbScores(C.S.qbAtt || [], b.id).forEach(s => QB_TYPES.forEach(k => { byType[k] += s.by[k] || 0; }));
  const pts = n => H('qb.pts', { n });
  const teams = b.mode === 'team' ? (() => { const pl = places(res.teams, x => x.avg);
    return `<ol class="qb-teams big">${res.teams.map((x, i) => `<li class="${pl[i] === 1 ? 'win' : ''}" style="--tc:${QB_TEAM_COLORS[x.t]}"><span class="qb-place">${pl[i]}</span><div>
        <b class="qb-tn">${esc(teamName(x.t))}</b>${pl[i] === 1 && x.n ? `<span class="tag ok">${H('qb.tc.winner')}</span>` : ''}<span class="qb-avg">${H('qb.avg', { n: x.avg })}</span><small class="muted">${H('qb.members', { n: x.n })} · ${H('qb.tc.sum', { n: x.sum })}</small>
        ${x.mvp ? `<p class="qb-mvp">${I.trophy}${H('qb.mvp')}: <b>${esc(x.mvp)}</b> ${pts(x.members[0].pts)} · ○ ${x.members[0].ok}</p>` : `<p class="muted small">${H('qb.tc.noMvp')}</p>`}
        <p class="qb-ms small">${x.members.map(m => `<span>${esc(m.nick)} ${pts(m.pts)}</span>`).join('')}</p></div></li>`).join('')}</ol>`; })() : '';
  const pl = places(res.people, x => x.pts);
  const people = `<h3 class="qb-h3">${H('qb.tc.people')}</h3><table class="wtable qbt-people"><thead><tr><th>#</th><th>${H('class.nickname')}</th>${b.mode === 'team' ? `<th>${H('qb.tc.teamCol')}</th>` : ''}<th class="n">${H('qb.score')}</th>${QB_TYPES.map(k => `<th class="n">${H('qb.type.' + k)}</th>`).join('')}<th class="n">${H('qb.tc.tried')}</th></tr></thead>
      <tbody>${res.people.map((x, i) => `<tr><td>${pl[i]}</td><td><b>${esc(x.nick)}</b></td>${b.mode === 'team' ? `<td>${x.t >= 0 ? teamTag(x.t) : '—'}</td>` : ''}<td class="n"><b>${x.pts}</b></td>${QB_TYPES.map(k => `<td class="n">${x.by[k] || 0}</td>`).join('')}<td class="n">${x.tried}</td></tr>`).join('') || `<tr><td colspan="9" class="res-empty">${H('qb.tc.nobody')}</td></tr>`}</tbody></table>
      <p class="muted small">${H('qb.tc.byType')}: ${QB_TYPES.map(k => `${esc(T('qb.type.' + k))} ${byType[k]}`).join(' · ')}</p>`;
  const shown = b.result && JSON.stringify(b.result.people) === JSON.stringify(qbPublish(res).people);
  return `<section class="card qb-stage done"><div class="qbt-top"><h2>${I.trophy}${H('qb.result')}</h2><span class="tag">${H(b.mode === 'team' ? 'qb.tc.teamN' : 'qb.tc.solo', { n: b.teams })}</span></div>
      ${teams}${people}
      <div class="row-btns">${shown ? `<span class="tag ok">${I.check}${H('qb.tc.shown')}</span>` : `<button class="btn btn-primary" data-qbt-do="publish">${I.present}${H('qb.tc.publish')}</button>`}
        <button class="btn btn-ghost" data-qbt-do="full">${I.expand}${H('qb.tc.full')}</button><button class="btn btn-ghost" data-qbt-do="again">${I.repeat}${H('qb.tc.again')}</button><button class="btn btn-ghost" data-qbt-do="clear">${I.trash}${H('qb.tc.clear')}</button></div></section>`;
}

/* ---------- the teacher's buttons ---------- */
function act(what) {
  const c = C.S.klass; if (!c) return;
  if (what === 'full') { const el = document.getElementById('tab-body'); if (document.fullscreenElement) document.exitFullscreen(); else if (el && el.requestFullscreen) el.requestFullscreen().catch(() => {}); return; }
  const b = qbOf(c), d = draft(c);
  if (what === 'make') {
    if (!d.lessons.length || !nicks().length) return;
    const id = qbNewId();
    put({ id, mode: d.mode, teams: d.mode === 'team' ? d.teams : 0, sec: d.sec, lessons: d.lessons, hideLast: d.live === 'last', state: 'ready', start: 0, end: 0, assign: d.mode === 'team' ? qbAssign(nicks(), d.teams, id) : {}, result: null });
    return;
  }
  if (!b) return;
  if (what === 'shuffle') put(Object.assign({}, b, { assign: qbAssign(nicks(), b.teams, qbNewId()) }));
  else if (what === 'start') { const start = nowMs() + 4000; sent = { sig: '', at: 0 }; put(Object.assign({}, b, { state: 'run', start, end: start + b.sec * 1000 })).then(() => ensureTick()); }
  else if (what === 'more') put(Object.assign({}, b, { end: Math.max(b.end, nowMs()) + 60000 }));
  else if (what === 'stop') { if (confirm(T('qb.tc.stopConfirm'))) { const now = nowMs(); put(Object.assign({}, b, { end: now })); setTimeout(() => { const x = qbOf(C.S.klass); if (x && x.id === b.id && x.state === 'run' && finishing !== b.id) { finishing = b.id; finish(x); } }, 3000); } }
  else if (what === 'publish') put(Object.assign({}, b, { state: 'done', result: qbPublish(qbResults(b, C.S.qbAtt || [], C.S.members)) }));
  else if (what === 'again') { keepDraft(c, Object.assign(d, { mode: b.mode, teams: b.teams || d.teams, sec: b.sec, lessons: b.lessons, live: b.hideLast ? 'last' : 'show' })); const id = qbNewId(); put({ id, mode: b.mode, teams: b.teams, sec: b.sec, lessons: b.lessons, hideLast: !!b.hideLast, state: 'ready', start: 0, end: 0, assign: b.mode === 'team' ? qbAssign(nicks(), b.teams, id) : {}, result: null }); }
  else if (what === 'cancel' || what === 'clear') { if (confirm(T(what === 'cancel' ? 'qb.tc.cancelConfirm' : 'qb.tc.clearConfirm'))) put(null); }
}
if (typeof document !== 'undefined') {
  document.addEventListener('click', e => {
    const el = e.target.closest && e.target.closest('[data-qbt-do], [data-qbt-set]'); if (!el || !C || !C.S.klass) return;
    if (el.dataset.qbtDo) { act(el.dataset.qbtDo); return; }
    const c = C.S.klass, d = draft(c), k = el.dataset.qbtSet, v = el.dataset.v;
    if (k === 'mode') d.mode = v === 'solo' ? 'solo' : 'team';
    else if (k === 'teams') d.teams = parseInt(v, 10);
    else if (k === 'sec') d.sec = parseInt(v, 10);
    else if (k === 'live') d.live = v === 'last' ? 'last' : 'show';
    keepDraft(c, d); C.refreshTab();
  });
  document.addEventListener('lpchange', e => {
    if (!C || !C.S.klass || e.detail.id !== 'qb') return;
    const c = C.S.klass, d = draft(c); d.lessons = qbLessons(e.detail.keys); keepDraft(c, d);
    const b = document.querySelector('[data-qbt-do="make"]'); if (b) b.disabled = !d.lessons.length || !nicks().length;
  });
}
