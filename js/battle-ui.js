/* =========================================================
 * battle-ui.js — SQLクイズバトル on the student page (#/battle): waiting with the team, the countdown,
 * picking the kind of problem again and again until the time is up, and the results the teacher shows.
 * The rules and the problems: battle.js. The class log rows tell the teacher's page the points.
 * ========================================================= */
import { xpAdd, xpOfBattle } from './xp.js';
import { t, th, esc } from './i18n.js';
import { I, highlightSQL, highlightPy, problemHTML, themeHTML, pyDescHTML } from './ui.js';
import { nowMs, fmtLeft } from './timer.js';
import { today } from './store.js';
import { topicsOf } from './lecture-topics.js';
import { patKey, patternsOf, patFromBattle } from './mastery.js';
import { LESSON_BY_KEY } from './engine.js';
import { QB_TYPES, QB_PTS, QB_WRONG_WAIT, QB_TEAM_COLORS, qbLessons, qbProblem, qbProblem2, qbProblemAgain, qbCards, qbPtsRange, QB_SHORT, qbRow, qbSkipRow, qbPtsOf, qbJoinRow, QB_PAL_PTS, places, qbLiveClean, qbAchieve, qbFeedClean, QB_TEACHER, qbPoints, qbLastMinute, qbBonusRulesHTML, qbTitleKey, qbTypeDKey, qbPyRow, QB_STYLES, QB_TEAMSK, QB_FAST_WAIT, QB_PLAN_MAX, qbSkOn, qbTeamSkOn, qbMySkills, qbHintRow, qbHintsClean } from './battle.js';
import { skyOpened } from './sky.js';
import { knOptHTML, knOptText } from './know.js';
import { knQuestionHTML } from './know-ui.js';
import { RAID_PARTY, RAID_EVERY, RAID_WARN, RAID_SKILLS, RAID_BIG, raidClean, raidSVG, raidSkin, raidSkinKey, raidCpuDmg, raidBigDmg, raidIsBig, raidBigComing, raidLevel , RAID_TARGET , raidGim, raidWeak, raidSeal, raidHero, raidAtkAt, raidNextAtk, RAID_GIM } from './raid.js';
import { fxDanger, fxHit, fxOff } from './battle-fx.js';
import { qbPyLessons, pyOrderCode, pySameText, pyFillCode, pyFillMarks } from './battle-py.js';
import { PD_BY_KEY, pdTables, pdSame } from './pandas.js';
import { pyRun, pyWarm, pyState, onPyState } from './pyrun.js';
import { pyBattleHTML, pyTablesHTML } from './py-ui.js';
import { classHeroMap } from './hero-ui.js';
import { avatarSVG, palOf } from './hero.js';
import { monSVG, monKey, dexAdd } from './monsters.js';

/** from student.js: { S, render, save, backend, toast, workspaceHTML } */
let C = null;
export function installBattle(ctx) { C = ctx; }
const L = () => C.S.settings.lang;
const T = (k, v) => t(k, L(), v);
const H = (k, v) => `<span class="tx">${th(k, L(), v && Object.fromEntries(Object.entries(v).map(([a, b]) => [a, esc(b)])))}</span>`;

/** the battle of this class (classes.tasks.battle), or null */
export const qbOf = k => { const b = k && k.tasks && k.tasks.battle; return b && typeof b === 'object' && typeof b.id === 'string' && /^[a-z0-9]{1,12}$/.test(b.id) ? b : null; };
/** 'ready' (teams shown, not started) · 'count' (starting in a moment) · 'run' · 'done' */
export function qbPhase(b) {
  if (!b) return null;
  if (b.state === 'done') return 'done';
  if (b.state !== 'run') return 'ready';
  const now = nowMs();
  return b.end && now >= b.end ? 'done' : now < b.start ? 'count' : 'run';
}
const myNick = () => (C.S.klass ? C.S.klass.nickname : '');
const teamOf = b => (b && b.mode === 'team' && b.assign && Number.isInteger(b.assign[myNick()]) ? b.assign[myNick()] : null);
const teamName = tm => T('qb.team.' + tm);
const teamTag = tm => `<span class="qb-team" style="--tc:${QB_TEAM_COLORS[tm]}"><i></i>${esc(teamName(tm))}</span>`;
/** this device's record of a battle: points, right answers by kind, how many problems were made */
function rec(b) {
  const all = C.S.progress.qb = C.S.progress.qb || {};
  if (!all[b.id]) { all[b.id] = { score: 0, ok: 0, n: 0, by: {}, joined: false, at: Date.now() }; Object.keys(all).sort((x, y) => (all[y].at || 0) - (all[x].at || 0)).slice(5).forEach(k => delete all[k]); }
  return all[b.id];
}
const log = row => { const k = C.S.klass; if (k && C.backend.enabled) C.backend.logAttempt(Object.assign({ class_id: k.id }, row)); };
/** 振り返り: a problem this student missed (a wrong answer, left without a right one, right only later): kept on this device */
function noteMiss(b, prob, o) {
  const r = rec(b), m = r.miss = r.miss || [];
  let e = m.find(x => x.n === prob.qbN);
  if (!e) { if (o.later || m.length >= 30) return; m.push(e = { n: prob.qbN, type: prob.qbType, lesson: prob.lesson }); }
  Object.assign(e, o); C.save();
}

/* ---------- the live board: the teams' averages (or everyone's points) sent by the teacher's page every few seconds ---------- */
let LIVE = null;   // { bid, hidden | teams | people, got }
const LIVE_OLD = 40000;   // nothing for 40 s (the teacher's page closed): the board goes
/** a board from the teacher's page (student.js watchClass): kept, and put on the page at once (nothing else is redrawn) */
export function battleLive(p) {
  const b = qbOf(C && C.S.klass), x = b && (b.mode === 'raid' ? (p && p.bid === b.id && raidClean(p.raid) ? { bid: b.id, raid: raidClean(p.raid) } : null) : qbLiveClean(p, b.id));
  if (!x) return;
  x.feed = x.hidden ? [] : qbFeedClean(p.feed);
  x.hints = qbHintsClean(p.hints);   // 作戦会議: the hints of each team
  const seen = new Set(((LIVE && LIVE.bid === b.id && LIVE.feed) || []).map(feedKey));
  x.feed.forEach(f => { f.fresh = !seen.has(feedKey(f)); });
  const prev = LIVE && LIVE.bid === b.id ? LIVE : null;
  LIVE = Object.assign(x, { got: Date.now() });
  const el = document.getElementById('qb-live'); if (el) el.innerHTML = liveHTML(b);
  if (prev && onBattlePage()) rivalFx(b, prev, LIVE);
}
const onBattlePage = () => C.S.route.view === 'session' && C.S.route.kind === 'battle';
/* ---------- ドキドキ: rivals on the board (team / everyone for themselves), from one board to the next ---------- */
const CLOSE_GAP = { team: 10, solo: 30 }, SURGE = { team: 15, solo: 60 };
let closeShown = {};
function rivalFx(b, prev, cur) {
  const now = Date.now();
  if (cur.teams && prev.teams) {
    const tm = teamOf(b); if (tm === null) return;
    const rank = list => { const pl = places(list, x => x.avg), i = list.findIndex(x => x.t === tm); return i < 0 ? null : pl[i]; };
    const was = rank(prev.teams), is = rank(cur.teams), mine = cur.teams.find(x => x.t === tm), avg = t => ((prev.teams.find(x => x.t === t) || {}).avg || 0);
    if (!mine || was === null || is === null) return;
    const passer = cur.teams.find(x => x.t !== tm && x.avg > mine.avg && avg(x.t) <= ((prev.teams.find(y => y.t === tm) || {}).avg || 0));
    if (is > was && passer) return fxHit('passed', H('qb.fx.passed', { t: teamName(passer.t) }));
    if (is < was && is === 1) return fxHit('lead', H('qb.fx.lead'));
    const surge = cur.teams.find(x => x.t !== tm && x.avg - avg(x.t) >= SURGE.team);
    if (surge) return fxHit('surge', H('qb.fx.surge', { t: teamName(surge.t) }));
    const close = cur.teams.find(x => x.t !== tm && x.avg < mine.avg && mine.avg - x.avg <= CLOSE_GAP.team && x.avg > avg(x.t));
    if (close && now - (closeShown[close.t] || 0) > 20000) { closeShown[close.t] = now; fxHit('close', H('qb.fx.close', { t: teamName(close.t) }), 2200); }
    return;
  }
  if (cur.people && prev.people) {
    const me = myNick(), pts = (list, n) => ((list.find(x => x[0] === n) || [])[1] || 0), mine = pts(cur.people, me), was = pts(prev.people, me);
    if (!cur.people.some(x => x[0] === me)) return;
    const passer = cur.people.find(x => x[0] !== me && x[1] > mine && pts(prev.people, x[0]) <= was);
    if (passer) return fxHit('passed', H('qb.fx.passedSolo', { n: passer[0] }));
    const close = cur.people.find(x => x[0] !== me && x[1] < mine && mine - x[1] <= CLOSE_GAP.solo && x[1] > pts(prev.people, x[0]));
    if (close && now - (closeShown[close[0]] || 0) > 20000) { closeShown[close[0]] = now; fxHit('close', H('qb.fx.closeSolo', { n: close[0] }), 2200); }
  }
}
/* ---------- the boss's tricks (raid.js battle.gim): popups once each, from the teacher's page; the type buttons ---------- */
let trickSeen = { id: null, at: 0 };
const typeName = v => T('qb.type.' + v);
function trickFx(b, lr) {
  if (!raidGim(b) || !lr) return;
  const tr = lr.tricks || [];
  if (trickSeen.id !== b.id) { trickSeen = { id: b.id, at: Math.max(0, ...tr.map(e => e[4] || 0)) }; return; }
  tr.filter(e => e[4] > trickSeen.at).forEach(e => {
    trickSeen.at = Math.max(trickSeen.at, e[4]);
    const k = e[0], msg = k === 'rage' ? H('raid.fx.rage', { b: bossName(b) }) : k === 'summon' ? H('raid.fx.summon', { m: T(monKey(e[1])) }) : k === 'mdown' ? H('raid.fx.mdown', { m: T(monKey(e[1])) })
      : k === 'seal' ? H('raid.fx.seal', { t: typeName(e[1]) }) : k === 'weak' ? H('raid.fx.weak', { t: typeName(e[1]) }) : e[1] === myNick() ? H('raid.fx.heroYou', { n: RAID_GIM.heroMul }) : H('raid.fx.hero', { who: esc(whoName(e[1])) });
    popTrick(k === 'mdown' ? 'broke' : k === 'rage' ? 'big' : k === 'heroOn' && e[1] === myNick() ? 'hero' : 'trick', msg, k === 'heroOn' ? 2800 : 2000);
  });
}
/** the tricks' popups one after another (several can happen at once) */
const popQ = []; let popBusy = false;
function popTrick(k, msg, ms) { if (popQ.length < 5) popQ.push([k, msg, ms]); if (!popBusy) nextPop(); }
function nextPop() { const x = popQ.shift(); if (!x) { popBusy = false; return; } popBusy = true; fxHit(...x); setTimeout(nextPop, Math.min(x[2], 1700)); }
/** the weak type and the sealed one now (the teacher's page, or worked out from the battle) */
const weakNow = b => { const lr = LIVE && LIVE.bid === b.id && LIVE.raid; return lr && lr.weak ? lr.weak.t : raidWeak(b, nowMs()); };
const sealNow = b => { const x = raidSeal(b, nowMs()); return x ? { t: x.type, left: x.until - nowMs() } : (LIVE && LIVE.bid === b.id && LIVE.raid && LIVE.raid.seal) || null; };
/** the type buttons: the weak one marked ×2, the sealed one off for its seconds */
/** after a wrong 4択: the time left before the next problem (0 = free) */
const waitLeft = () => Math.max(0, (Q && Q.waitUntil ? Q.waitUntil : 0) - Date.now());
function waitPaint(b) {
  const left = qbPhase(b) === 'run' ? waitLeft() : 0, note = document.getElementById('qb-wait');
  document.querySelectorAll('.qb-type[data-qb-type]').forEach(bt => { bt.classList.toggle('waiting', !!left); if (left) bt.disabled = true; else if (!(b.mode === 'raid' && raidGim(b))) bt.disabled = false; });
  if (note) { note.hidden = !left; if (left) note.innerHTML = H('qb.waitNote', { n: Math.ceil(left / 1000) }); }
}
function trickPaint(b) {
  if (b.mode !== 'raid' || !raidGim(b)) return;
  const on = qbPhase(b) === 'run' && !(LIVE && LIVE.raid && LIVE.raid.out);   // the boss (or the class) is down: no more tricks
  const w = on ? weakNow(b) : null, sl = on ? sealNow(b) : null;
  document.querySelectorAll('.qb-type[data-qb-type]').forEach(bt => {
    const k = bt.dataset.qbType, isW = k === w, isS = !!(sl && sl.t === k);
    bt.classList.toggle('weak', isW); bt.classList.toggle('sealed', isS); bt.disabled = isS;
    let tag = bt.querySelector('.qb-trick'); if (!tag) { tag = document.createElement('span'); tag.className = 'qb-trick'; bt.appendChild(tag); }
    tag.innerHTML = isS ? H('raid.sealedBtn', { n: Math.max(1, Math.ceil(sl.left / 1000)) }) : isW ? H('raid.weakTag') : '';
  });
}
/* ---------- ドキドキ: the boss's attacks (from the battle itself: the same clock as the teacher's page) ---------- */
let fxLast = 0, lastShown = null;
function raidFx(b) {
  const now = nowMs(), last = fxLast || now; fxLast = now;
  if (qbPhase(b) !== 'run' || (LIVE && LIVE.raid && LIVE.raid.out)) { fxDanger(null); return; }
  const lr = LIVE && LIVE.bid === b.id && LIVE.raid, rage = lr ? lr.rage : null;
  const bc = raidBigComing(b, now, rage), g = lr && lr.big;
  if (bc) {
    const sec = Math.max(1, Math.ceil((bc.at - now) / 1000)), full = g && g.got >= g.need;
    fxDanger(`<b class="fx-t">💥 ${H('raid.fx.bigComing', { b: bossName(b) })}</b><span class="fx-sec">${sec}</span>
      ${g ? `<div class="fx-gauge ${full ? 'full' : ''}"><i style="width:${Math.min(100, Math.round(g.got / g.need * 100))}%"></i></div><small>${H(full ? 'raid.fx.ready' : 'raid.fx.gauge', { g: g.got, n: g.need })}</small>` : `<small>${H('raid.fx.hint')}</small>`}`);
  } else fxDanger(null);
  // what landed since the last look
  const hits = [];
  if (b.boss === 'teacher') (Array.isArray(b.acts) ? b.acts : []).forEach(a => {
    if (!a) return;
    if (a.k === 'atk' && a.at > last && a.at <= now) hits.push(['atk', RAID_SKILLS.atk.dmg]);
    if (a.k === 'big' && a.at + RAID_BIG.warn > last && a.at + RAID_BIG.warn <= now) hits.push(['big', raidBigDmg(b)]);
  });
  else for (let i = raidNextAtk(b, last, rage).i; raidAtkAt(b, i, rage) <= now; i++) hits.push(raidIsBig(b, i) ? ['big', raidBigDmg(b)] : ['atk', raidCpuDmg(b)]);
  trickFx(b, lr);
  hits.forEach(([k, d]) => {
    if (k === 'big' && lastGauge && lastGauge.got >= lastGauge.need) fxHit('broke', H('raid.fx.broke', { n: Math.ceil(d / 2) }), 1900);
    else fxHit(k, H(k === 'big' ? 'raid.fx.bigHit' : 'raid.fx.hit', { n: d }), k === 'big' ? 1900 : 1200);
  });
  lastGauge = g || (bc ? lastGauge : null);
}
let lastGauge = null;
/* ---------- みんなの活躍: the right answers just made by the class (from the teacher's page) ---------- */
const feedKey = f => `${f.nick}|${f.type}|${f.at}`;
/** a classmate's avatar (冒険) beside their name; none for 匿名, the teacher or before the class's avatars are loaded */
function avOf(nick, size = 24) {
  if (!nick || nick === QB_TEACHER) return '';
  const x = classHeroMap().get(nick); return x ? `<span class="qb-av">${avatarSVG(x.a, size, esc(nick))}</span>` : '';
}
function feedHTML(b) {
  const f = (LIVE && LIVE.feed) || [];
  const me = myNick(), raid = b.mode === 'raid';
  return `<ul class="qb-feed" aria-live="polite">${f.slice(0, 3).map(x => `<li class="${x.fresh ? 'fresh' : ''} ${x.nick && x.nick === me ? 'me' : ''} ${x.pts >= 50 ? 'big' : ''}">
      ${x.t >= 0 ? `<i class="qb-dot" style="--tc:${QB_TEAM_COLORS[x.t]}"></i>` : ''}${avOf(x.nick)}<b>${x.nick ? esc(whoName(x.nick)) : `🔒 ${H('rk.anon')}`}</b>
      <span>${H(raid ? 'qb.feed.raid' : 'qb.feed.hit', { k: T('qb.type.' + x.type), n: x.pts })}</span>${x.streak ? `<span class="qb-streak">${H('qb.feed.streak', { n: x.streak })}</span>` : ''}</li>`).join('')}</ul>`;
}
/* the board and the feed keep their height, so what is being answered below them never moves (回答中のズレ) */
function liveHTML(b) {
  const solving = !!(Q && Q.bid === b.id && Q.phase === 'solve'), on = LIVE && LIVE.bid === b.id && Date.now() - LIVE.got <= LIVE_OLD && qbPhase(b) === 'run';
  if (qbPhase(b) !== 'run') return '';
  if (solving && b.mode !== 'raid') return `<div class="qb-live-fix solve">${on ? compactHTML(b) : ''}</div>`;   // while answering: one line
  return `<div class="qb-live-fix ${b.mode}">${on ? liveBoardHTML(b) + feedHTML(b) : ''}</div>`;
}
/** while answering: the place and the latest right answer in one line of its own height */
function compactHTML(b) {
  let place = '';
  if (LIVE.teams) { const tm = teamOf(b), pl = places(LIVE.teams, x => x.avg), i = LIVE.teams.findIndex(x => x.t === tm); if (i >= 0) place = H('qb.live.rank', { n: pl[i] }); }
  else if (LIVE.people) { const me = myNick(), pl = places(LIVE.people, x => x[1]), i = LIVE.people.findIndex(x => x[0] === me); if (i >= 0) place = H('qb.live.rankSolo', { n: pl[i], m: LIVE.people.length }); }
  else if (LIVE.hidden) place = H('qb.live.hiddenBig');
  const f = (LIVE.feed || [])[0];
  return `<div class="qb-live compact">${place ? `<b class="qb-live-me">${place}</b>` : `<span class="qb-live-h">${H('qb.live.title')}</span>`}
    ${f ? `<span class="qb-compact-feed ${f.fresh ? 'fresh' : ''}">${avOf(f.nick, 18)}<b>${f.nick ? esc(whoName(f.nick)) : `🔒 ${H('rk.anon')}`}</b> ${H('qb.feed.hit', { k: T('qb.type.' + f.type), n: f.pts })}${f.streak ? ` <span class="qb-streak">${H('qb.feed.streak', { n: f.streak })}</span>` : ''}</span>` : ''}</div>`;
}
/** 先生も解く: the teacher on the board (a rival, not in the places) */
const teacherLiveHTML = () => (LIVE && LIVE.teacher != null ? `<li class="qb-live-teacher"><span class="qb-place">🧑‍🏫</span><span>${H('qb.teacher')}</span><b>${H('qb.pts', { n: LIVE.teacher })}</b></li>` : '');
const whoName = n => (n === QB_TEACHER ? T('qb.teacher') : n);
function liveBoardHTML(b) {
  if (LIVE.raid) return raidLiveHTML(b, LIVE.raid);
  if (LIVE.hidden) return `<div class="qb-live secret">${I.timer}<b>${H('qb.live.hiddenBig')}</b><span class="muted">${H('qb.live.hidden')}</span></div>`;
  if (LIVE.teams) {
    const tm = teamOf(b), pl = places(LIVE.teams, x => x.avg), mine = LIVE.teams.findIndex(x => x.t === tm);
    return `<div class="qb-live"><span class="qb-live-h">${H('qb.live.title')}</span>${mine >= 0 ? `<b class="qb-live-me">${H('qb.live.rank', { n: pl[mine] })}</b>` : ''}
      <ol class="qb-live-teams">${LIVE.teams.map((x, i) => `<li class="${x.t === tm ? 'me' : ''}" style="--tc:${QB_TEAM_COLORS[x.t]}"><span class="qb-place">${pl[i]}</span><span class="qb-team"><i></i>${esc(teamName(x.t))}</span><b>${H('qb.avg', { n: x.avg })}</b></li>`).join('')}${teacherLiveHTML()}</ol></div>`;
  }
  if (LIVE.people) {
    const me = myNick(), pl = places(LIVE.people, x => x[1]), i = LIVE.people.findIndex(x => x[0] === me);
    return `<div class="qb-live"><span class="qb-live-h">${H('qb.live.title')}</span>${i >= 0 ? `<b class="qb-live-me">${H('qb.live.rankSolo', { n: pl[i], m: LIVE.people.length })}</b>` : ''}
      <ol class="qb-live-teams">${LIVE.people.slice(0, 3).map((x, k) => `<li class="${x[0] === me ? 'me' : ''}"><span class="qb-place">${pl[k]}</span><span>${esc(x[0])}</span><b>${H('qb.pts', { n: x[1] })}</b></li>`).join('')}${teacherLiveHTML()}</ol></div>`;
  }
  return '';
}

/* ---------- ボス戦 (raid.js): the boss, its HP and the class's HP, from the teacher's page ---------- */
const bossName = b => T(raidSkinKey(raidSkin(b)));
const pct = (a, m) => Math.max(0, Math.min(100, Math.round(a / Math.max(1, m) * 100)));
/** the CPU's next attack, from the battle's start (the same clock as the teacher's page) */
const cpuNext = b => { if (b.boss === 'teacher' || !b.start) return null; const lr = LIVE && LIVE.bid === b.id && LIVE.raid, now = nowMs(); return raidNextAtk(b, now, lr ? lr.rage : null).at - now; };
const nextHTML = b => { const n = cpuNext(b); if (n == null) return ''; const warn = n <= RAID_WARN;
  return `<span class="raid-next ${warn ? 'warn' : ''}">${H(warn ? 'raid.charging' : 'raid.nextAtk', { n: Math.ceil(n / 1000), d: raidCpuDmg(b) })}</span>`; };
/** a line of the boss's log, as the teacher's page sent it */
function logText(e) {
  if (e[0] === 'summon' || e[0] === 'mdown') return H('raid.log.' + e[0], { m: T(monKey(e[1])) });
  if (e[0] === 'weak' || e[0] === 'seal') return H('raid.log.' + e[0], { t: typeName(e[1]) });
  if (e[0] === 'heroOn') return H('raid.log.heroOn', { who: esc(whoName(e[1])) });
  return H('raid.log.' + e[0], { n: e[2] });
}
function tricksLiveHTML(b, r) {
  if (!raidGim(b) || r.out) return '';
  const c = [], sl = sealNow(b), w = r.weak ? r.weak.t : weakNow(b);
  if (w) c.push(`<span class="raid-trick weak">${H('raid.weakShort', { t: esc(typeName(w)) })}</span>`);
  if (sl) c.push(`<span class="raid-trick seal">${H('raid.sealShort', { t: esc(typeName(sl.t)) })}</span>`);
  if (r.hero) c.push(`<span class="raid-trick hero ${r.hero.nick === myNick() ? 'me' : ''}">${avOf(r.hero.nick, 18)}${H('raid.heroShort', { who: esc(whoName(r.hero.nick)) })}</span>`);
  if (r.rage) c.push(`<span class="raid-trick rage">${H('raid.rageTag')}</span>`);
  if (r.minion) c.push(`<span class="raid-trick minion">${monSVG(r.minion.id, 22, { label: esc(T(monKey(r.minion.id))) })}${H('raid.minionShort', { m: esc(T(monKey(r.minion.id))), h: r.minion.hp })}</span>`);
  return c.length ? `<div class="raid-tricks">${c.join('')}</div>` : '';
}
function raidLiveHTML(b, r) {
  return `<div class="qb-live raid-live ${raidGim(b) ? 'gim' : ''} ${r.guard ? 'guard' : ''} ${r.big ? 'big' : ''} ${r.rage && !r.out ? 'rage' : ''} ${r.out ? (r.out === 'win' ? 'won' : 'lost') : ''}">${raidSVG(b, 64, esc(bossName(b)))}
    <div class="raid-bars">
      <div class="raid-hp boss"><span>${esc(bossName(b))}</span><i style="width:${pct(r.hp, r.max)}%"></i><b>${r.hp} / ${r.max}</b></div>
      <div class="raid-hp party"><span>${H('raid.party')}</span><i style="width:${pct(r.party, RAID_PARTY)}%"></i><b>${r.party} / ${RAID_PARTY}</b></div>
      ${r.out ? `<b class="raid-out">${H(r.out === 'win' ? 'raid.won' : 'raid.end.lose', { b: bossName(b) })}</b>` : `<span id="raid-next">${nextHTML(b)}</span>${r.guard ? `<span class="raid-next">🛡 ${H('raid.guardOn')}</span>` : ''}`}
      ${tricksLiveHTML(b, r)}<span class="raid-last small">${(e => (e ? logText(e) : '&nbsp;'))(r.log.filter(e => e[0] !== 'hit' && e[0] !== 'hero').pop())}</span></div></div>`;
}

/* ---------- ボーナス: what made the points of a right answer ---------- */
function bonusChipsHTML(p) {
  const c = [];
  if (p.mul && p.mul !== 1) c.push(`<span class="qb-chip k-ch">${H('qb.chip.ch', { n: p.mul })}</span>`);
  if (p.speed) c.push(`<span class="qb-chip k-speed">${H('qb.chip.speed', { n: p.speed })}</span>`);
  if (p.streak) c.push(`<span class="qb-chip k-streak">${H('qb.chip.streak', { n: p.streak, k: p.run || 0 })}</span>`);
  if (p.last) c.push(`<span class="qb-chip k-last">${H('qb.chip.last')}</span>`);
  return c.length ? `<p class="qb-chips">${c.join('')}</p>` : '';
}
const bonusRules = b => qbBonusRulesHTML(b, H, ch => T('ch.' + ch).replace(/\{([^|}]+)\|[^}]+\}/g, '$1'));

/* ---------- the session: the problems of this battle on this device ---------- */
let Q = null;   // { kind: 'battle', bid, phase: 'pick' | 'solve', items, i, done, wrong, picked, flash }
function session(b) {
  if (!Q || Q.bid !== b.id) Q = { kind: 'battle', bid: b.id, phase: 'pick', items: [], i: 0, done: {}, wrong: {}, skipped: {}, picked: {}, flash: null, placed: {}, fill: {}, pyRes: {} };
  return Q;
}
/** for student.js current(): the problem on screen (not a 選択 one: that has its own buttons) */
export function battleCurrent() {
  const b = qbOf(C.S.klass);
  if (!b || !Q || Q.bid !== b.id || qbPhase(b) !== 'run' || Q.phase !== 'solve') return null;
  const prob = Q.items[Q.i];
  return prob && prob.qbType !== 'choice' && !prob.py ? { lesson: LESSON_BY_KEY[prob.lesson], probs: Q.items, prob } : null;   // (a Python one has its own buttons too)
}
/** a new problem of one kind */
function pick(type, card) {
  const b = qbOf(C.S.klass); if (!b || qbPhase(b) !== 'run' || !QB_PTS[type] || !joinedHere(b)) return;
  if (b.mode === 'raid' && raidGim(b)) { const sl = sealNow(b); if (sl && sl.t === type) { C.toast(T('raid.sealedToast', { t: typeName(type) })); return; } }
  const r = rec(b), s = session(b), wait = waitLeft();
  if (wait) { C.toast(T('qb.waitToast', { n: Math.ceil(wait / 1000) })); return; }
  const cd = b.tier ? qbCards(b)[+card] : null; if (b.tier && (!cd || cd.type !== type)) return;
  const prob = b.tier ? qbProblem2(C.S.engine, cd.keys, type, `${b.id}|${myNick()}`, r.n) : qbProblem(C.S.engine, b.lessons, type, `${b.id}|${myNick()}`, r.n);
  r.n++;
  if (prob) {   // 問題リスト: every problem of the battle, to try again later (this device)
    r.lessons = (b.lessons || []).slice(0, 80); r.nick = myNick(); r.mode = b.mode; if (b.tier) r.tier = 1;
    const lg = r.log = r.log || []; lg.push({ n: prob.qbN, type, lesson: prob.lesson }); if (lg.length > 80) lg.splice(0, lg.length - 80);
  }
  C.save();
  if (!prob) { C.toast(T('qb.noProblem')); return; }
  prob._t0 = Date.now();   // the time it takes goes into the records (to tune the points)
  s.items.push(prob); s.i = s.items.length - 1; s.phase = 'solve'; s.flash = null;
  C.S.session = s; C.S.tab = 'user';
  C.render(); window.scrollTo(0, 0);
}
/** the points of the battle on now (the class's own, if the teacher tuned them) */
const PT = () => qbPtsOf(qbOf(C.S.klass));
const msOf = prob => (prob && prob._t0 ? Date.now() - prob._t0 : null);
function back() {
  if (Q && Q.phase === 'solve') {   // left without a right answer (飛ばした): kept for the records
    const prob = Q.items[Q.i], b = qbOf(C.S.klass);
    if (prob && b && Q.bid === b.id && qbPhase(b) === 'run' && Q.done[prob.id] === undefined && !Q.skipped[prob.id]) { Q.skipped[prob.id] = true; missRun(b); log(qbSkipRow(b.id, prob.qbN, prob.qbType, prob.lesson, msOf(prob))); noteMiss(b, prob, { skip: true }); }
  }
  if (Q) { Q.phase = 'pick'; } C.render(); window.scrollTo(0, 0);
}
/** a miss or a skip: the run of right answers starts again — 慎重 keeps it the first time (the teacher's page counts the same way) */
function missRun(b) {
  const r = rec(b);
  if (skOf(b).s === 'calm' && !r.kept && (Q.run || 0) > 0) { r.kept = true; C.save(); C.toast(T('qb.sk.kept', { n: Q.run })); return; }
  Q.run = 0;
}
/** a right or wrong answer (from student.js record() for 並べ替え, 穴埋め, 全部入力; from the buttons for 選択) */
export function qbAnswer(prob, ok, run, sql) {
  const b = qbOf(C.S.klass);
  if (!b || !Q || Q.bid !== b.id || qbPhase(b) !== 'run' || Q.done[prob.id] !== undefined && Q.done[prob.id]) return;
  const type = prob.qbType;
  if (ok) {
    Q.done[prob.id] = true;
    Q.run = (Q.run || 0) + 1;   // 連続正解 (the teacher's page counts the same way from the class log)
    const p = qbPoints(b, { type, lesson: prob.lesson, ms: msOf(prob), streak: Q.run, at: nowMs(), st: skOf(b).s }), r = rec(b); r.score += p.pts; r.ok++; r.by[type] = (r.by[type] || 0) + 1;
    const le = (r.log || []).find(x => x.n === prob.qbN); if (le) le.ok = true;
    C.save();
    log(qbRow(b.id, prob.qbN, type, true, prob.lesson, sql, msOf(prob)));
    if (Q.wrong[prob.id]) noteMiss(b, prob, { later: true });
    Q.flash = Object.assign(p, { run: Q.run });
    if (b.mode === 'raid' && raidGim(b)) {   // 弱点 ×2, ヒーロー ×3: the damage (the points stay the points)
      const now = nowMs(), hr = raidHero(b, now); let d = p.pts;
      if (weakNow(b) === type) { d *= RAID_GIM.weakMul; Q.flash.weak = true; }
      if (hr && hr.nick === myNick() && !(Q.heroUsed = Q.heroUsed || {})[hr.at]) { Q.heroUsed[hr.at] = 1; d *= RAID_GIM.heroMul; Q.flash.hero = true; }
      Q.flash.dmg = d;
    }
    setTimeout(() => { if (Q && Q.items[Q.i] === prob && Q.phase === 'solve') back(); }, 1100);
    return;
  }
  if (prob.typed && run && run.error) return;   // 全部入力: an SQL that does not run (a typo) is not a wrong answer
  if (!Q.wrong[prob.id]) { Q.wrong[prob.id] = true; missRun(b); log(qbRow(b.id, prob.qbN, type, false, prob.lesson, sql, msOf(prob))); noteMiss(b, prob, { sql: String(sql || '') }); }   // the first wrong answer only
}
/** the feedback under a problem of the battle (student.js feedbackHTML) */
export function qbFeedbackHTML(prob, run) {
  if (run.grade && run.grade.ok) return `<div class="fb ok rk-fb" role="status"><div class="fb-icon">○</div><div class="fb-body"><h3>${H('qb.right', { n: Q && Q.flash ? Q.flash.pts : PT()[prob.qbType] })}</h3>${Q && Q.flash ? bonusChipsHTML(Q.flash) : ''}</div></div>`;
  if (prob.typed && run.error) return `<div class="fb warn rk-fb" role="alert"><div class="fb-icon">!</div><div class="fb-body"><h3>${H('rk.err')}</h3><p class="mono small">${esc(String(run.error.message || '').slice(0, 200))}</p><p class="muted small">${H(prob.py ? 'qb.errSubPy' : 'rk.errSub')}</p></div></div>`;
  return `<div class="fb bad rk-fb" role="alert"><div class="fb-icon">×</div><div class="fb-body"><h3>${H('qb.wrong')}</h3><p class="muted small">${H('qb.wrongSub')}</p>${hintHTML(prob)}</div></div>`;
}

/* ---------- the page ---------- */
let tick = null, lastPhase = null;
function ensureTick() {
  if (tick) return;
  tick = setInterval(() => {
    const b = qbOf(C.S.klass);
    if (!(C.S.route.view === 'session' && C.S.route.kind === 'battle') || !b) { clearInterval(tick); tick = null; lastPhase = null; fxOff(); fxLast = 0; return; }
    if (b.mode === 'raid') { raidFx(b); trickPaint(b); } else if (qbPhase(b) !== 'run') fxDanger(null);
    waitPaint(b);
    const ph = qbPhase(b);
    if (ph !== lastPhase) { lastPhase = ph; C.render(); return; }
    const el = document.getElementById('qb-time');
    if (el) { const left = ph === 'count' ? b.start - nowMs() : b.end - nowMs(); el.textContent = ph === 'count' ? String(Math.max(1, Math.ceil(left / 1000))) : clock(left); const w = el.closest('.qb-time'); if (w) w.classList.toggle('low', ph === 'run' && left <= 30000); }
    const lv = document.getElementById('qb-live'); if (lv && lv.innerHTML && LIVE && Date.now() - LIVE.got > LIVE_OLD) lv.innerHTML = '';   // the teacher's page stopped sending
    const nx = b.mode === 'raid' && document.getElementById('raid-next'); if (nx) nx.innerHTML = nextHTML(b);
    const x2 = qbLastMinute(b, nowMs()), xe = document.getElementById('qb-x2'); if (xe) xe.classList.toggle('on', x2);   // ラスト1分は得点2倍
    if (x2 && lastShown !== b.id && joinedHere(b)) { lastShown = b.id; fxHit('lead', H('qb.fx.last'), 2200); }
  }, 250);
}
const clock = fmtLeft;

export function battleHTML() {
  const k = C.S.klass, b = qbOf(k);
  if (!k || !b) return `<main class="wrap narrow"><section class="card empty"><div class="empty-icon">${I.trophy}</div><h1>${H('qb.title')}</h1><p class="muted">${H('qb.none')}</p><a class="btn btn-ghost" href="#/">${H('nav.dash')}</a></section></main>`;
  const ph = qbPhase(b), r = rec(b), tm = teamOf(b);
  lastPhase = lastPhase || ph; ensureTick();
  const joined = joinedHere(b);   // 参加: only the students who said so (the 参加する button)
  const left = ph === 'run' ? b.end - nowMs() : 0;
  const py = qbPyLessons(b.lessons).length > 0;
  if (py && joined && ph !== 'done') { pyWarm(); pyReadyLog(b); }   // Python in the battle: loaded while the student waits (全部入力 runs it; the others check with it)
  const head = `<div class="qb-head"><h1>${I.trophy}${H(qbTitleKey(b))}</h1>
      ${b.mode === 'team' ? (tm !== null ? teamTag(tm) : `<span class="tag">${H('qb.noTeamShort')}</span>`) : b.mode === 'raid' ? `<span class="tag raid-tag">⚔ ${H('raid.tc.mode')}</span>` : `<span class="tag">${H('qb.solo')}</span>`}
      <span class="qb-score">${H('qb.score')} <b>${r.score}</b></span>
      ${ph === 'run' ? `<span class="qb-time${left <= 30000 ? ' low' : ''}">${I.timer}<b id="qb-time">${clock(left)}</b></span><span class="qb-x2 ${qbLastMinute(b, nowMs()) ? 'on' : ''}" id="qb-x2">🔥 ×2</span>` : ''}</div>`;
  if (!joined && ph !== 'done') return `<main class="wrap narrow qb-page">${head}${joinHTML(b, ph)}</main>`;
  if (ph === 'ready') return `<main class="wrap narrow qb-page">${head}${waitHTML(b, tm)}</main>`;
  if (ph === 'count') return `<main class="wrap narrow qb-page">${head}<section class="card qb-count"><p class="muted">${H('qb.soon')}</p><div class="rk-countdown" id="qb-time">${Math.max(1, Math.ceil((b.start - nowMs()) / 1000))}</div>${b.mode === 'team' && tm !== null ? `<p>${H('qb.youAre')} ${teamTag(tm)}</p>` : ''}</section></main>`;
  if (ph === 'done') {
    if (Q && Q.bid === b.id) Q.phase = 'pick';
    if (b.result) battleSeen();
    const dr = C.S.progress.drafts || {}, old = Object.keys(dr).filter(x => /^(o:|f:)?qb:/.test(x)); if (old.length) { old.forEach(x => delete dr[x]); C.save(); }   // what was typed or placed in the battle
    return `<main class="wrap qb-page">${head}${doneHTML(b, r, tm, joined)}</main>`; }
  const s = session(b); C.S.session = s;
  const prob = s.phase === 'solve' ? s.items[s.i] : null, board = `<div id="qb-live">${liveHTML(b)}</div>`;
  if (!prob) return `<main class="wrap qb-page">${head}${board}${pickHTML(b, r)}</main>`;
  return `<main class="wrap qb-page">${head}${board}
    <div class="session-layout">${sideHTML(prob)}
      <div class="main" id="ws">${prob.qbType === 'choice' ? choiceHTML(prob) : prob.py ? pyWsHTML(prob) : C.workspaceHTML(prob)}</div>
    </div></main>`;
}
/** the card beside a problem: its kind and points, the lesson, the last points, 別の問題にする */
function sideHTML(prob) {
  const type = prob.qbType, b = qbOf(C.S.klass), s = Q, py = !!prob.py, lesson = py ? null : LESSON_BY_KEY[prob.lesson];
  return `<aside class="card side-card qb-side" style="--cc:${py ? '#3776ab' : `var(--c-${lesson.ch})`}"><span class="qb-kind k-${type}">${H('qb.type.' + type)} <b>${H('qb.pts', { n: PT()[type] })}</b></span>
        <h2>${esc(py ? `${pyTag(prob)} · ${plainT('pd.t.' + prob.lesson)}` : plainT('L.' + lesson.key + '.title'))}</h2>
        ${s && s.flash ? `<p class="qb-plus">${b && b.mode === 'raid' ? `⚔ ${H('raid.hitYou', { n: s.flash.dmg || s.flash.pts })}` : `+${s.flash.pts}`}</p>${bonusChipsHTML(s.flash)}${s.flash.weak || s.flash.hero ? `<p class="qb-chips">${s.flash.weak ? `<span class="qb-chip k-weak">${H('raid.weakTag')}</span>` : ''}${s.flash.hero ? `<span class="qb-chip k-hero">${H('raid.heroTag', { n: RAID_GIM.heroMul })}</span>` : ''}</p>` : ''}` : ''}
        <p class="muted small">${H('qb.skipHint')}</p><button class="btn btn-ghost" data-qb-skip>${I.prev}${H('qb.skip')}</button></aside>`;
}
/** 参加: this device said 参加する, or another device of the student did (the class log, progress.qbAch) */
const joinedHere = b => { const r = (C.S.progress.qb || {})[b.id]; return !!(r && r.joined) || ((C.S.progress.qbAch || {}).joined || []).includes(b.id); };
function join() {
  const b = qbOf(C.S.klass); if (!b || qbPhase(b) === 'done' || joinedHere(b)) return;
  const r = rec(b); r.joined = true; const sk = qbSkOn(b) ? skPick(b) : null; if (sk) r.sk = sk;
  C.save(); log(qbJoinRow(b.id, b.pal ? palOf(C.S.progress) : null, sk));
  C.toast(T('qb.joined')); C.render(); window.scrollTo(0, 0);
}
/** 仲間モンスター (ADR 0026): who comes along, and its help */
function palNoteHTML() {
  const pal = palOf(C.S.progress);
  return pal ? `<p class="qb-pal">${raidSVG(pal, 40)}<span>${H('pal.joins', { name: T(raidSkinKey(pal)), n: QB_PAL_PTS })} <a href="#/hero">${H('pal.change')}</a></span></p>`
    : `<p class="qb-pal none muted small">${H('pal.noneBattle', { n: QB_PAL_PTS })}</p>`;
}
/* ---------- 戦い方とチームの技 (ADR 0028): chosen before 参加する; the last choice is remembered (progress.qbSk) ---------- */
const mySk = () => qbMySkills(skyOpened(C.S.progress));
/** the choice now: { s, k } (what may be chosen; the team skill only in a チーム戦) */
function skPick(b) {
  const my = mySk(), want = C.S.progress.qbSk || {};
  return { s: my.st.includes(want.s) ? want.s : 'base', k: qbTeamSkOn(b) ? (my.tk.includes(want.k) ? want.k : 'cheer') : '' };
}
/** the skills of this battle for me: what was chosen when joining (this device), else the choice now */
const skOf = b => (qbSkOn(b) ? (rec(b).sk || skPick(b)) : { s: 'base', k: '' });
const SK_ICON = { base: I.sword, calm: I.shield, fast: I.bolt, bold: I.fire, cheer: I.sparkle, plan: I.chat, rally: I.chart };   // the line icons (ADR 0028)
function skChooseHTML(b) {
  if (!qbSkOn(b)) return '';
  const my = mySk(), cur = skPick(b);
  const chip = (g, id, on, ok) => `<button type="button" class="qb-sk ${on ? 'on' : ''}" ${ok ? `data-qb-sk="${g}:${id}"` : 'disabled'} aria-pressed="${on}"><span class="qb-sk-i" aria-hidden="true">${SK_ICON[id]}</span><b>${H('qb.sk.' + id)}</b><small>${H('qb.skD.' + id)}</small>${ok ? '' : `<small class="qb-sk-lock">${I.lock || ''}${H('sky.fromBoard')}</small>`}</button>`;
  return `<div class="qb-skills"><h3>${H('qb.sk.style')}</h3><div class="qb-sk-row">${QB_STYLES.map(id => chip('s', id, cur.s === id, my.st.includes(id))).join('')}</div>
    ${qbTeamSkOn(b) ? `<h3>${H('qb.sk.team')}</h3><div class="qb-sk-row">${QB_TEAMSK.map(id => chip('k', id, cur.k === id, my.tk.includes(id))).join('')}</div>` : ''}
    <p class="muted small">${H('qb.sk.note')} <a href="#/hero/sky">${H('sky.title')}</a></p></div>`;
}
/** after joining: what I came with */
const skMineHTML = b => { if (!qbSkOn(b)) return ''; const k = skOf(b); return `<p class="qb-sk-mine">${SK_ICON[k.s]} ${H('qb.sk.' + k.s)}${k.k ? ` · ${SK_ICON[k.k]} ${H('qb.sk.' + k.k)}` : ''}</p>`; };
/** 作戦会議: the hints my team has now (the teacher's board; less the ones used here since) */
const hintsNow = b => { const tm = b.assign && b.assign[myNick()]; if (!qbTeamSkOn(b) || !Number.isInteger(tm) || !LIVE || LIVE.bid !== b.id || !LIVE.hints) return 0; return Math.max(0, (LIVE.hints[tm] || 0)); };
function hintHTML(prob) {
  const b = qbOf(C.S.klass); if (!b || !Q || prob.py || !LESSON_BY_KEY[prob.lesson]) return '';
  if ((Q.hint || {})[prob.id]) return `<div class="qb-hint"><b>${I.chat} ${H('qb.hint.title')}</b><div class="point">${th('L.' + prob.lesson + '.point', L())}</div></div>`;
  const n = hintsNow(b); if (!n) return '';
  return `<p class="qb-hint-ask"><button type="button" class="btn btn-ghost btn-sm" data-qb-hint>${I.chat}${H('qb.hint.use')}</button> <small class="muted">${H('qb.hint.left', { n })}</small></p>`;
}
function useHint() {
  const b = qbOf(C.S.klass), prob = Q && Q.items[Q.i]; if (!b || !prob || qbPhase(b) !== 'run' || !hintsNow(b)) return;
  const tm = b.assign[myNick()]; LIVE.hints[tm] = Math.max(0, (LIVE.hints[tm] || 0) - 1);
  (Q.hint = Q.hint || {})[prob.id] = true; log(qbHintRow(b.id, prob.qbN)); C.render();
}
/** not in the battle yet: what it is, and the button (nobody is in it without saying so) */
function joinHTML(b, ph) {
  return `<section class="card qb-wait qb-join">${tplayNote(b)}
      <p class="qb-you">${H(ph === 'ready' ? 'qb.joinLead' : 'qb.joinLate')}</p>
      ${b.mode === 'raid' ? raidWaitHTML(b) : ''}
      ${skChooseHTML(b)}
      <div class="row-btns"><button type="button" class="btn btn-primary btn-lg" data-qb-join>${I.users}${H('qb.joinBtn')}</button></div>
      ${b.pal ? palNoteHTML() : ''}
      <p class="muted small">${H('qb.joinNote')}</p>
      ${rulesHTML(b)}${bonusRules(b)}</section>`;
}
function waitHTML(b, tm) {
  const mates = tm === null ? [] : Object.keys(b.assign || {}).filter(n => b.assign[n] === tm && n !== myNick());
  return `<section class="card qb-wait">${tplayNote(b)}
      ${b.mode === 'raid' ? raidWaitHTML(b) : b.mode === 'team' ? (tm !== null ? `<p class="qb-you">${H('qb.youAre')} ${teamTag(tm)}</p>${mates.length ? `<p class="muted small">${H('qb.mates')}: ${mates.map(esc).join('、')}</p>` : ''}` : `<p>${H('qb.noTeam')}</p>`) : `<p class="qb-you">${H('qb.soloLead')}</p>`}
      ${skMineHTML(b)}
      <p class="muted">${H('qb.wait', { m: Math.round((b.sec || 300) / 60) })}</p>
      ${rulesHTML(b)}${bonusRules(b)}${pyStatHTML(b)}</section>`;
}
/** Python in the battle: is it loaded yet (全部入力 needs it) */
let pyStatOn = false;
function pyStatHTML(b) {
  if (!qbPyLessons(b.lessons).length) return '';
  if (!pyStatOn) { pyStatOn = true; onPyState(() => { const el = document.getElementById('qb-pystat'); if (el) el.innerHTML = pyStatInner(); const x = qbOf(C.S.klass); if (x) pyReadyLog(x); }); }
  return `<p class="qb-pystat muted small" id="qb-pystat">${pyStatInner()}</p>`;
}
/** Python ready on this device (once a battle): the teacher's screen counts it */
function pyReadyLog(b) {
  if (pyState() !== 'ready' || !joinedHere(b) || !qbPyLessons(b.lessons).length || qbPhase(b) === 'done') return;
  const r = rec(b); if (r.pyOk) return;
  r.pyOk = true; C.save(); log(qbPyRow(b.id));
}
const pyStatInner = () => (pyState() === 'ready' ? `🐍 ${H('qb.py.ready')}` : pyState() === 'failed' ? `🐍 ${H('pd.failed')}` : `<i class="spin" aria-hidden="true"></i>🐍 ${H('qb.py.loading')}`);
const tplayNote = b => (b.tplay ? `<p class="qb-you">🧑‍🏫 ${H(b.mode === 'raid' && b.boss === 'teacher' ? 'qb.tplayBossS' : b.mode === 'raid' ? 'qb.tplayPartyS' : 'qb.tplayRivalS')}</p>` : '');
function raidWaitHTML(b) {
  return `<div class="raid-rules">${raidSVG(b, 96, esc(bossName(b)))}<div><p class="qb-you">${H('raid.vs', { b: bossName(b) })}</p><p class="muted small">${H('raid.lv.' + raidLevel(b))}</p><ul class="small">
      <li>${H('raid.r.hit')}</li><li>${H(b.auto || b.balance === 'auto' ? 'raid.r.auto' : 'raid.r.hp', { p: Math.round((RAID_TARGET[raidLevel(b)] || 0.95) * 100) })}</li><li>${H('raid.r.miss')}</li>
      <li>${b.boss === 'teacher' ? H('raid.r.teacher', { d: RAID_SKILLS.atk.dmg }) : H('raid.r.cpu', { d: raidCpuDmg(b) })}</li><li>${H('raid.r.big')}</li>${raidGim(b) ? `<li>${H('raid.r.gim')}</li>${b.boss === 'teacher' ? `<li>${H('raid.r.gimT')}</li>` : ''}` : ''}<li>${H('raid.r.end')}</li></ul></div></div>`;
}
const ptsText = (b, k) => { if (!b || !b.tier) return H('qb.pts', { n: PT()[k] }); const [lo, hi] = qbPtsRange(b, k); return lo === hi ? H('qb.pts', { n: lo }) : H('qb.ptsRange', { a: lo, b: hi }); };
const rulesHTML = b => `<div class="qb-rules">${QB_TYPES.map(k => `<div class="qb-rule k-${k}"><b>${H('qb.type.' + k)}</b><span class="qb-p">${ptsText(b, k)}</span><small class="muted">${H(qbTypeDKey(b, k))}</small></div>`).join('')}</div>
    <p class="muted small">${H('qb.waitRule', { n: QB_WRONG_WAIT / 1000 })}</p>
    <p class="muted small">${H('qb.avgNote')}</p>`;
/** 難しさ別: the cards (kind + points + its lessons), low points first; one line each */
const lessonFull = k => (PD_BY_KEY[k] ? plainT('pd.t.' + k) : plainT('L.' + k + '.title'));
/** a lesson's short name: the SQL (or Python) words in its title's brackets — 「列を選んで取り出す (SELECT, FROM)」 → SELECT, FROM */
const lessonShort = k => { if (QB_SHORT[k]) return QB_SHORT[k]; const t = lessonFull(k), m = t.match(/[（(]([^（()）]+)[)）]\s*$/); return m ? m[1] : t; };   // Python: the words in its title's brackets
const cardLessons = keys => { const names = keys.map(lessonShort); return names.length > 3 ? `${names.slice(0, 3).join(' · ')} +${names.length - 3}` : names.join(' · '); };
function cardsHTML(b, r) {
  const cards = qbCards(b);
  return `<section class="card qb-pick qb-cards-wrap"><h2>${H('qb.pickCard')}</h2><p class="muted small">${H('qb.cardsNote')}</p>
      <div class="qb-cards">${cards.map((cd, i) => `<button type="button" class="qb-type qb-card k-${cd.type} t${cd.tier}" data-qb-type="${cd.type}" data-qb-card="${i}" title="${esc(cd.keys.map(lessonFull).join(' / '))}">
        <span class="qb-p">${H('qb.pts', { n: cd.pts })}</span><b>${H('qb.type.' + cd.type)}</b><span class="qb-stars" aria-label="${esc(T('qb.tierAria', { n: cd.tier }))}">${'★'.repeat(cd.tier)}</span><small>${esc(cardLessons(cd.keys))}</small></button>`).join('')}</div>
      <p class="qb-wait" id="qb-wait" ${waitLeft() ? '' : 'hidden'}>${waitLeft() ? H('qb.waitNote', { n: Math.ceil(waitLeft() / 1000) }) : ''}</p>
      <p class="muted small">${H('qb.pickNote', { n: r.ok })}</p>${pyStatHTML(b)}</section>`;
}
function pickHTML(b, r) {
  if (b.tier) return cardsHTML(b, r);
  return `<section class="card qb-pick"><h2>${H('qb.pick')}</h2>
      <div class="qb-types">${QB_TYPES.map(k => `<button type="button" class="qb-type k-${k}" data-qb-type="${k}"><span class="qb-p">${H('qb.pts', { n: PT()[k] })}</span><b>${H('qb.type.' + k)}</b><small>${H(qbTypeDKey(b, k))}</small>${r.by[k] ? `<i class="qb-n">○ ${r.by[k]}</i>` : ''}</button>`).join('')}</div>
      <p class="qb-wait" id="qb-wait" ${waitLeft() ? '' : 'hidden'}>${waitLeft() ? H('qb.waitNote', { n: Math.ceil(waitLeft() / 1000) }) : ''}</p>
      <p class="muted small">${H('qb.pickNote', { n: r.ok })}</p>${pyStatHTML(b)}</section>`;
}
const LETTERS = ['A', 'B', 'C', 'D'];
/** SQLの知識 as a 選択 problem (ADR 0032): the question on the left, its answers as the battle's buttons */
function knChoiceHTML(prob) {
  const picked = Q.picked[prob.id], q = prob.kn;
  return `<section class="card prob kn-prob">${knQuestionHTML(q, { pick: picked ?? null, checked: picked !== undefined, right: picked === q.ans, hide: true })}</section>
    <section class="card qb-choices">${q.opts.map((o, i) => {
      const cls = picked === undefined ? '' : i === q.ans ? 'right' : i === picked ? 'bad' : 'dim';
      return `<button type="button" class="qb-opt ${cls}" data-qb-pick="${i}" ${picked !== undefined ? 'disabled' : ''}><span class="qb-letter">${q.fmt === 'tf' ? ['○', '×'][i] : LETTERS[i]}</span>${o.c !== undefined ? `<code>${highlightSQL(o.c)}</code>` : `<span>${knOptHTML(o, L())}</span>`}</button>`; }).join('')}
      ${picked === undefined ? `<p class="muted small">${H('qb.choiceOnce')}</p>` : picked === q.ans ? `<p class="qb-res ok">${H('qb.right', { n: Q.flash ? Q.flash.pts : PT().choice })}</p>` : `<p class="qb-res bad">${H('qb.wrong')}</p>`}</section>`;
}
function choiceHTML(prob) {
  if (prob.kn) return knChoiceHTML(prob);
  const picked = Q.picked[prob.id], c = prob.choice, py = !!prob.py, pr = Q.pyRes[prob.id] || {}, alt = pr.st === 'ok';   // alt: another option that gives the same result (Python, checked by running)
  const right = alt ? picked : c.answer;
  return `<section class="card prob"><div class="prob-top"><span class="tag st-write">${H('qb.type.choice')}</span><span class="tag">${py ? pyTag(prob) : themeHTML(prob, L())}</span></div>
      <p class="inst">${H(py ? 'qb.choiceQPy' : 'qb.choiceQ')}</p><p class="prob-text">${py ? pyDescHTML(prob, L()) : problemHTML(prob, L())}</p>${py ? pyTablesHTML(prob) : ''}</section>
    <section class="card qb-choices ${py ? 'qb-py' : ''}">${c.options.map((sql, i) => {
      const cls = picked === undefined || pr.st === 'wait' ? (i === picked ? 'wait' : '') : i === right || i === c.answer ? 'right' : i === picked ? 'bad' : 'dim';
      return `<button type="button" class="qb-opt ${cls}" data-qb-pick="${i}" ${picked !== undefined ? 'disabled' : ''}><span class="qb-letter">${LETTERS[i]}</span><code>${(py ? highlightPy : highlightSQL)(sql)}</code></button>`; }).join('')}
      ${picked === undefined ? `<p class="muted small">${H('qb.choiceOnce')}</p>` : pr.st === 'wait' ? `<p class="muted small"><i class="spin" aria-hidden="true"></i>${H('qb.py.checking')}</p>` : picked === right ? `<p class="qb-res ok">${H('qb.right', { n: Q.flash ? Q.flash.pts : PT().choice })}</p>` : `<p class="qb-res bad">${H('qb.choiceWrong', { x: LETTERS[c.answer] })}</p>`}</section>`;
}
/* ---------- Python (battle-py.js): the question, and 並べ替え · 穴埋め · 全部入力 ---------- */
const pyTag = prob => `🐍 Python ${PD_BY_KEY[prob.lesson].no}`;
const plainT = k => T(k).replace(/\{([^|}]+)\|[^}]+\}/g, '$1');
function pyWsHTML(prob) {
  const type = prob.qbType;
  const head = `<section class="card prob"><div class="prob-top"><span class="tag st-write">${H('qb.type.' + type)}</span><span class="tag">${pyTag(prob)}</span></div>
      <p class="inst">${H('qb.' + type + 'QPy')}</p><p class="prob-text">${pyDescHTML(prob, L())}</p>${pyTablesHTML(prob)}</section>`;
  if (type === 'write') return head + pyBattleHTML(prob, pyWriteHook);
  return head + (type === 'order' ? pyOrderHTML(prob) : pyFillHTML(prob)) + `<div id="qb-py-fb">${pyFbHTML(prob)}</div>`;
}
const pyChip = (c, placed) => `<button type="button" class="ord-chip ${placed ? 'placed' : ''}" data-qb-${placed ? 'unplace' : 'place'}="${c.id}">${placed ? `<span class="ord-n">${placed}</span>` : ''}<code>${highlightPy(c.text)}</code>${placed ? I.x : ''}</button>`;
function pyOrderHTML(prob) {
  const t = prob.pyOrder, placed = Q.placed[prob.id] || [], by = Object.fromEntries(t.chunks.map(c => [c.id, c])), pr = Q.pyRes[prob.id] || {};
  return `<section class="card editor-card order fine qb-py-order">
      <div class="ord-label">${H('qb.py.answer')}</div>
      <ol class="ord-ans ${pr.st === 'ok' ? 'ok' : ''}" aria-live="polite">${placed.length ? placed.map((id, i) => `<li>${pyChip(by[id], i + 1)}</li>`).join('') : `<li class="ord-empty">${H('order.empty')}</li>`}</ol>
      ${placed.length ? `<pre class="qb-py-code">${highlightPy(pyOrderCode(t, placed))}</pre>` : ''}
      <div class="ord-label">${H('order.pool')}</div>
      <div class="ord-pool">${t.chunks.filter(c => !placed.includes(c.id)).map(c => pyChip(c, 0)).join('') || `<span class="muted small">${H('order.allUsed')}</span>`}</div>
      <p class="muted small">${H('qb.py.orderTip')}${t.lines && t.lines.length > 1 ? ' ' + H('qb.py.lines') : ''}</p>
      <div class="actions"><button type="button" class="btn btn-primary btn-run" data-qb-pycheck ${placed.length && pr.st !== 'wait' && pr.st !== 'ok' ? '' : 'disabled'}>${I.check}${H('fill.check')}</button>
        <button type="button" class="btn btn-ghost" data-qb-pyreset>${I.reset}${H('ed.reset')}</button></div></section>`;
}
function pyFillHTML(prob) {
  const t = prob.pyFill, vals = Q.fill[prob.id] || [], pr = Q.pyRes[prob.id] || {}, marks = pr.marks;
  const code = t.parts.map(x => {
    if (typeof x === 'string') return esc(x);
    const v = vals[x.blank] || '', cls = marks && pr.st !== 'wait' ? (marks[x.blank] || pr.st === 'ok' ? 'ok' : 'bad') : '';
    return `<input class="qb-blank ${cls}" data-qb-fb="${x.blank}" value="${esc(v)}" style="width:${Math.max(5, v.length + 2)}ch" aria-label="${esc(T('fill.blank', { n: x.blank + 1 }))}" autocomplete="off" autocapitalize="off" spellcheck="false">`;
  }).join('');
  return `<section class="card editor-card qb-py-fill"><pre class="sql fill-code">${code}</pre>
      <div class="actions"><button type="button" class="btn btn-primary btn-run" data-qb-pycheck ${pr.st === 'wait' || pr.st === 'ok' ? 'disabled' : ''}>${I.check}${H('fill.check')}</button>
        <span class="hint-key">${H('qb.py.fillTip')}</span></div></section>`;
}
function pyFbHTML(prob) {
  const pr = Q.pyRes[prob.id]; if (!pr) return '';
  if (pr.st === 'wait') return `<p class="muted small qb-py-wait"><i class="spin" aria-hidden="true"></i>${H('qb.py.checking')}</p>`;
  return pyVerdict(prob, pr.st === 'ok');
}
/** the verdict of a Python answer (also py-ui.js for 全部入力): right with the points, or wrong (no hints) */
function pyVerdict(prob, ok) {
  return ok ? `<div class="fb ok rk-fb" role="status"><div class="fb-icon">○</div><div class="fb-body"><h3>${H('qb.right', { n: Q && Q.flash ? Q.flash.pts : PT()[prob.qbType] })}</h3>${Q && Q.flash ? bonusChipsHTML(Q.flash) : ''}</div></div>`
    : `<div class="fb bad rk-fb" role="alert"><div class="fb-icon">×</div><div class="fb-body"><h3>${H('qb.wrong')}</h3><p class="muted small">${H('qb.wrongSub')}</p>${hintHTML(prob)}</div></div>`;
}
/** 全部入力 (py-ui.js runs it): a right or wrong result counts as the SQL ones do */
function pyWriteHook(prob, ok, code) {
  qbAnswer(prob, ok, null, code);
  if (ok) setTimeout(() => sidePaint(prob), 0);   // the points in the side card
  return pyVerdict(prob, ok);
}
/** the same result as the model answer? (Python runs; null when it could not) */
async function pySameResult(prob, code) {
  try {
    const need = Object.keys(pdTables(prob)), [got, exp] = await Promise.all([pyRun(code, need), pyRun(prob.code, need)]);
    return !!(got.ok && exp.ok && pdSame(got.result, exp.result, prob.ordered));
  } catch (e) { return null; }
}
/** 並べ替え · 穴埋め: the same text as the model answer is right at once; anything else is run (another order of two conditions is right too) */
async function pyCheck() {
  const b = qbOf(C.S.klass), prob = Q && Q.phase === 'solve' ? Q.items[Q.i] : null;
  if (!b || !prob || !prob.py || qbPhase(b) !== 'run' || Q.done[prob.id]) return;
  let code, marks = null;
  if (prob.qbType === 'order') { const placed = Q.placed[prob.id] || []; if (!placed.length) return; code = pyOrderCode(prob.pyOrder, placed); }
  else if (prob.qbType === 'fill') { const vals = readPyFill(prob); code = pyFillCode(prob.pyFill, vals); marks = pyFillMarks(prob.pyFill, vals); }
  else return;
  let ok = pySameText(code, prob.code);
  if (!ok) {
    Q.pyRes[prob.id] = { st: 'wait', marks }; pyPaint(prob);
    ok = !!(await pySameResult(prob, code));
    if (!Q || Q.items[Q.i] !== prob || Q.phase !== 'solve') return;   // moved on meanwhile
  }
  Q.pyRes[prob.id] = { st: ok ? 'ok' : 'bad', marks };
  qbAnswer(prob, ok, null, code);
  pyPaint(prob);
}
function readPyFill(prob) {
  const vals = (Q.fill[prob.id] || []).slice();
  document.querySelectorAll('input[data-qb-fb]').forEach(inp => { vals[+inp.dataset.qbFb] = inp.value; });
  return (Q.fill[prob.id] = vals);
}
/** draw the answer part again (not the page: the battle board and the editor stay) */
function pyPaint(prob) {
  const ws = document.getElementById('ws'); if (!ws || !Q || Q.items[Q.i] !== prob) return;
  const y = window.scrollY, tmp = document.createElement('div'); tmp.innerHTML = pyWsHTML(prob);
  const swap = sel => { const a = ws.querySelector(sel), n = tmp.querySelector(sel); if (a && n) a.replaceWith(n); };
  swap('.qb-py-order'); swap('.qb-py-fill'); swap('#qb-py-fb');
  sidePaint(prob);
  window.scrollTo(0, y);
}
function sidePaint(prob) {
  const side = document.querySelector('.qb-side'); if (!side || !Q || Q.items[Q.i] !== prob) return;
  const t2 = document.createElement('div'); t2.innerHTML = sideHTML(prob); side.replaceWith(t2.firstElementChild);
}
function doneHTML(b, r, tm, joined) {
  const by = QB_TYPES.filter(k => r.by[k]).map(k => `${esc(T('qb.type.' + k))} ${r.by[k]}`).join(' · ');
  const mine = `<section class="card qb-mine"><h2>${H(b.mode === 'raid' ? 'raid.over' : 'qb.timeUp')}</h2><p class="qb-big">${H(b.mode === 'raid' ? 'raid.myDmg' : 'qb.myScore', { n: r.score })}</p><p class="muted">${H('qb.myOk', { n: r.ok })}${by ? ` (${by})` : ''}</p></section>`;
  const res = b.result;
  const rv = joined ? reviewHTML(b, r) + battleListHTML(b.id) : '';
  if (!res || !Array.isArray(res.people)) return `${joined ? mine : ''}<section class="card"><p class="muted">${H('qb.waitResult')}</p></section>${rv}`;
  return `${joined ? mine : ''}${resultHTML(b, res, tm)}${rv}`;
}
/* ---------- 問題リスト: every problem of the battles on this device (the last 5), to try again (not for points) ---------- */
/** the battles' problems: [{ bid, at, mode, items: [{ n, type, lesson, st: ok | later | wrong | skip | open, prob }] }], newest first */
export function battleLists() {
  const all = (C.S.progress && C.S.progress.qb) || {}, cur = qbOf(C.S.klass);
  return Object.entries(all).map(([bid, r]) => {
    const lessons = r.lessons || (cur && cur.id === bid ? cur.lessons : null); if (!lessons || !lessons.length) return null;
    const nick = r.nick || myNick(), miss = new Map((r.miss || []).map(e => [e.n, e]));
    const log = r.log && r.log.length ? r.log : (r.miss || []).map(e => ({ n: e.n, type: e.type, lesson: e.lesson }));
    const items = log.map(x => { const e = miss.get(x.n), st = x.redo || (e && e.redo) ? 'redo' : e ? (e.later ? 'later' : e.sql ? 'wrong' : e.skip ? 'skip' : 'wrong') : x.ok ? 'ok' : 'open';
      let prob = null; try { prob = qbProblemAgain(C.S.engine, { tier: r.tier || (cur && cur.id === bid && cur.tier), lessons }, x.lesson, x.type, `${bid}|${nick}`, x.n); } catch (er) { prob = null; }
      return prob ? { n: x.n, type: x.type, lesson: prob.lesson, st, prob, yours: e && e.sql } : null; }).filter(Boolean);
    return items.length ? { bid, at: r.at || 0, mode: r.mode || (cur && cur.id === bid ? cur.mode : 'team'), items } : null;
  }).filter(Boolean).sort((x, y) => y.at - x.at);
}
/** a battle's problem as a practice problem (やり直し): no points, nothing sent to the battle; a 4択 is written in full */
export function retryOf(bid, x) {
  const p = x.prob; if (!p || p.py) return null;
  const q = Object.assign({}, p, { id: `retry:${bid}:${x.n}`, kind: 'review', test: false, qb: false, typed: false, retry: { bid, n: x.n, type: x.type } });
  if (x.type === 'choice') { q.stage = 'write'; delete q.choice; }
  delete q.qbType; delete q.qbN; delete q._t0;
  return q;
}
export const RETRY_BAD = new Set(['wrong', 'skip', 'later', 'open']);
/** a battle's problem solved in やり直し: marked (問題リスト shows it as done) */
export function retryDone(r) {
  const x = C.S.progress.qb && C.S.progress.qb[r.bid]; if (!x) return;
  [...(x.log || []), ...(x.miss || [])].forEach(e => { if (e.n === r.n) e.redo = Date.now(); });
}
/** start a practice round of these problems (battle-ui or student.js): the session 'retry', back to `back` at the end */
export function retryStart(items, back) {
  if (!items.length) return;
  C.S.session = { kind: 'retry', items, i: 0, done: {}, back: back || '#/problems' };
  location.hash = '#/retry';
}
function battleListHTML(bid) {
  const L0 = battleLists().find(x => x.bid === bid); if (!L0) return '';
  const bad = L0.items.filter(x => RETRY_BAD.has(x.st) && !x.prob.py);
  return `<section class="card qb-plist"><h2>${I.steps}${H('pl.battleTitle', { n: L0.items.length })}</h2>
    <ol class="pl-rows">${L0.items.map(x => plRowHTML(bid, x)).join('')}</ol>
    ${bad.length ? `<div class="row-btns"><button type="button" class="btn btn-primary" data-qb-retry="bad">${I.repeat}${H('pl.retryBad', { n: bad.length })}</button></div>` : ''}
    <p class="muted small">${H('pl.battleNote')}</p></section>`;
}
export function plRowHTML(bid, x) {
  const py = !!x.prob.py, name = py ? plainT('pd.t.' + x.lesson) : plainT('L.' + x.lesson + '.title');
  return `<li class="pl-row st-${x.st}"><span class="pl-st">${H('pl.st.' + x.st)}</span><span class="qb-kind k-${x.type}">${H('qb.type.' + x.type)}</span><span class="pl-name">${esc(name)}</span>
    ${py ? `<a class="btn btn-ghost btn-xs" href="#/py/${encodeURIComponent(x.lesson)}/0">${H('qb.rv.pyPractice')}</a>` : `<button type="button" class="btn btn-ghost btn-xs" data-qb-retry="${x.n}" data-bid="${esc(bid)}">${I.repeat}${H('pl.retry')}</button>`}</li>`;
}
/* ---------- 振り返り: the problems this student missed, with the model answer; their patterns into today's review ---------- */
const rvProb = (b, e) => qbProblemAgain(C.S.engine, b, e.lesson, e.type, `${b.id}|${myNick()}`, e.n);
function reviewHTML(b, r) {
  const items = (r.miss || []).map(e => ({ e, p: rvProb(b, e) })).filter(x => x.p);
  if (!items.length) return r.ok ? `<section class="card qb-rv"><h2>${I.check}${H('qb.rv.title')}</h2><p class="muted">${H('qb.rv.none')}</p></section>` : '';
  const sql = items.some(x => !x.p.py);
  return `<section class="card qb-rv"><h2>${I.repeat}${H('qb.rv.title')}</h2><p class="muted small">${H('qb.rv.lead')}</p>
      <div class="qb-rv-list">${items.map(({ e, p }, i) => rvItemHTML(e, p, i === 0)).join('')}</div>
      ${!sql ? '' : r.rvAdded ? `<p class="qb-rv-added">${I.check}${H('qb.rv.added', { n: r.rvAdded })} <a class="btn btn-ghost btn-sm" href="#/mastery">${H('qb.rv.goReview')}${I.next}</a></p>`
        : `<div class="row-btns"><button type="button" class="btn btn-primary" data-qb-rv>${I.repeat}${H('qb.rv.toReview')}</button></div><p class="muted small">${H('qb.rv.toReviewSub')}</p>`}</section>`;
}
function rvItemHTML(e, p, open) {
  const py = !!p.py, hl = py ? highlightPy : highlightSQL, st = e.later ? 'later' : e.sql ? 'wrong' : 'skip';
  const name = py ? `${pyTag(p)} · ${plainT('pd.t.' + p.lesson)}` : plainT('L.' + p.lesson + '.title');
  return `<details class="qb-rv-item rv-${st}" ${open ? 'open' : ''}><summary><span class="qb-kind k-${e.type}">${H('qb.type.' + e.type)}</span><b>${esc(name)}</b><span class="tag rv-tag">${H('qb.rv.' + st)}</span></summary>
      <div class="qb-rv-body"><p class="prob-text">${py ? pyDescHTML(p, L()) : problemHTML(p, L())}</p>
      ${e.sql ? `<div class="qb-rv-lbl">${H('qb.rv.yours')}</div><pre class="sql qb-rv-code bad">${hl(e.sql)}</pre>` : ''}
      <div class="qb-rv-lbl">${H('qb.rv.model')}</div><pre class="sql qb-rv-code ok">${hl(py ? p.code : p.sql)}</pre>
      ${py ? `<a class="btn btn-ghost btn-sm" href="#/py/${encodeURIComponent(p.lesson)}/0">${H('qb.rv.pyPractice')}${I.next}</a>` : ''}</div></details>`;
}
/** the patterns of the SQL problems missed → today's review (mastery.js), once */
function toReview() {
  const b = qbOf(C.S.klass); if (!b || qbPhase(b) !== 'done') return;
  const r = rec(b), keys = new Set();
  (r.miss || []).forEach(e => {
    const p = PD_BY_KEY[e.lesson] ? null : rvProb(b, e); if (!p || !p.p) return;
    const can = patternsOf(p.lesson, C.S.engine).list, ts = topicsOf(p.lesson, p.p).filter(x => can.includes(x));
    (ts.length ? ts : can.slice(0, 1)).forEach(x => keys.add(patKey(p.lesson, x)));
  });
  if (!keys.size) return;
  C.S.progress.pat = patFromBattle(C.S.progress.pat, [...keys], today());
  r.rvAdded = keys.size; C.save(); C.render();
}
/** the results the teacher showed (the same on the projector): teams by average with each one's MVP, or everyone */
export function resultHTML(b, res, mine) {
  const me = myNick(), pts = n => H('qb.pts', { n }), tres = res.teacher ? `<p class="qbt-tres">🧑‍🏫 ${H('qb.teacherRes', { n: res.teacher.pts, k: res.teacher.ok })}</p>` : '';
  if (b.mode === 'raid' && res.raid) {
    const r = res.raid, pl = places(res.people, x => x.pts);
    return `<section class="card qb-result"><div class="raid-end ${r.win ? 'won' : 'lost'}">${raidSVG(b, 120, esc(bossName(b)))}<div>
        <p class="raid-end-h">${H(r.win ? 'raid.end.win' : 'raid.end.lose', { b: bossName(b) })}</p>
        <p class="muted">${H(r.win ? 'raid.won' : r.why === 'party' ? 'raid.lostParty' : 'raid.lostTime')}</p>
        <p class="small">${H('raid.end.stats', { d: r.dmg, m: r.max, p: r.party, n: r.n })}</p>
        ${Array.isArray(r.mins) && r.mins.length ? `<p class="raid-mins small">${H('raid.minsBeaten')} ${r.mins.filter(id => /^[a-z]+\.[0-2]\.[1-3]$/.test(id)).map(id => monSVG(id, 32, { label: esc(T(monKey(id))) })).join('')}</p>` : ''}
        ${r.win && r.lastHit ? `<p class="qb-mvp">${I.trophy}${H('raid.lastHit')}: <b>${esc(whoName(r.lastHit))}</b></p>` : ''}</div></div>
      ${res.teacher ? `<p class="qbt-tres">🧑‍🏫 ${H('qb.teacherRes', { n: res.teacher.pts, k: res.teacher.ok })}</p>` : ''}
      <h3>${H('raid.dmgBoard')}</h3><ol class="qb-people">${res.people.filter(x => x.pts > 0).map((x, i) => `<li class="${x.nick === me ? 'me' : ''} ${pl[i] <= 3 ? 'top' : ''}"><span class="qb-place">${pl[i]}</span><b>${esc(x.nick)}</b><span>${pts(x.pts)}</span><small class="muted">○ ${x.ok}</small></li>`).join('')}</ol></section>`;
  }
  if (b.mode === 'team' && Array.isArray(res.teams)) {
    const pl = places(res.teams, x => x.avg);
    return `<section class="card qb-result"><h2>${H('qb.result')}</h2>${tres}<ol class="qb-teams">${res.teams.map((x, i) => `<li class="${x.t === mine ? 'me' : ''} ${pl[i] === 1 ? 'win' : ''}" style="--tc:${QB_TEAM_COLORS[x.t] || '#888'}">
        <span class="qb-place">${pl[i]}</span><div><b class="qb-tn">${esc(teamName(x.t))}</b><span class="qb-avg">${H('qb.avg', { n: x.avg })}</span><small class="muted">${H('qb.members', { n: x.n })}</small>
        ${x.mvp ? `<p class="qb-mvp">${I.trophy}${H('qb.mvp')}: <b>${esc(x.mvp)}</b></p>` : ''}
        <p class="qb-ms small">${(x.members || []).map(m => `<span class="${m.nick === me ? 'me' : ''}">${esc(m.nick)} ${pts(m.pts)}</span>`).join('')}</p></div></li>`).join('')}</ol></section>`;
  }
  const pl = places(res.people, x => x.pts);
  return `<section class="card qb-result"><h2>${H('qb.result')}</h2>${tres}<ol class="qb-people">${res.people.map((x, i) => `<li class="${x.nick === me ? 'me' : ''} ${pl[i] <= 3 ? 'top' : ''}"><span class="qb-place">${pl[i]}</span><b>${esc(x.nick)}</b><span>${pts(x.pts)}</span><small class="muted">○ ${x.ok}</small></li>`).join('')}</ol></section>`;
}

/* ---------- the banner on other pages, and a change from the teacher ---------- */
/** a finished battle this student took part in: what it gave (the adventure's trophies and titles), once, and into the class log */
function achieve(b) {
  const r = (C.S.progress.qb || {})[b.id], row = qbAchieve(C.S.progress.qbAch = C.S.progress.qbAch || {}, b, myNick(), !!(r && r.joined));
  if (row) { xpAdd(C.S.progress, 'qb:' + b.id, xpOfBattle(b, myNick())); C.save(); log(row); }   // XP: taking part and a tenth of the points (ADR 0022)
  if (b.mode === 'raid' && b.result && b.result.raid && Array.isArray(b.result.raid.mins) && joinedHere(b) && dexAdd(C.S.progress, b.result.raid.mins).length) C.save();   // the minions beaten
  if (b.mode === 'raid' && b.result && b.result.raid && b.result.raid.win && joinedHere(b)) {   // the boss beaten: into the monster book
    const d = C.S.progress.dexBoss = C.S.progress.dexBoss && typeof C.S.progress.dexBoss === 'object' ? C.S.progress.dexBoss : {}, s = raidSkin(b);
    if (!d[s]) { d[s] = Date.now(); C.save(); }
  }
}
/** the battle's banner: floating over the page in a slot of its own, so it never pushes what is being answered (回答中のズレ) */
export function battleBannerHTML() { return `<div id="qb-banner-slot" class="qb-banner-slot">${bannerInner()}</div>`; }
function bannerInner() {
  const b = qbOf(C.S.klass);
  if (b && b.result && qbPhase(b) === 'done') achieve(b);
  if (!b || (C.S.route.view === 'session' && C.S.route.kind === 'battle')) return '';
  const ph = qbPhase(b), tm = teamOf(b);
  if (ph === 'done') return b.result && !(C.S.progress.qbSeen || []).includes(b.id) ? `<div class="live-banner qb-banner"><span>${I.trophy}${H('qb.bannerDone')}</span><a class="btn btn-ok btn-sm" href="#/battle">${H('qb.see')}${I.next}</a></div>` : '';
  const j = joinedHere(b);
  return `<div class="live-banner qb-banner"><span><i class="live-dot"></i>${H(j ? 'qb.banner' : ph === 'ready' ? 'qb.bannerRecruit' : 'qb.banner')}${tm !== null ? ` ${teamTag(tm)}` : ''}</span><a class="btn btn-ok btn-sm" href="#/battle">${H(j ? 'qb.back' : 'qb.join')}${I.next}</a></div>`;
}
let shownId = null, shownState = null;
/** the class row changed (student.js applyClassRow): a new battle is announced; on the battle page it is drawn again */
export function battleApply(live) {
  const b = qbOf(C.S.klass), id = b ? b.id : null, st = b ? `${b.state}|${b.start}|${b.end}|${b.result ? 1 : 0}|${JSON.stringify(b.assign || {}).length}` : null;
  const before = shownId, beforeSt = shownState; shownId = id; shownState = st;
  if (id === before && st === beforeSt) return;
  if (id && id !== before && live && qbPhase(b) !== 'done') C.toast(T('qb.new'));
  if (C.S.route.view === 'session' && C.S.route.kind === 'battle') { if (!(Q && Q.phase === 'solve' && qbPhase(b) === 'run')) C.render(); }
  else { const el = document.getElementById('qb-banner-slot'); if (el) el.innerHTML = bannerInner(); else if (live) C.render(); }   // other pages: only the banner
}
/** the results were seen: the banner goes */
export function battleSeen() { const b = qbOf(C.S.klass); if (b && b.result) { const s = C.S.progress.qbSeen = (C.S.progress.qbSeen || []).filter(x => x !== b.id).slice(-4); s.push(b.id); C.save(); } }

/* ---------- events ---------- */
if (typeof document !== 'undefined') {
  document.addEventListener('click', e => {
    const el = e.target.closest && e.target.closest('[data-qb-sk], [data-qb-hint], [data-qb-type], [data-qb-pick], [data-qb-skip], [data-qb-join], [data-qb-rv], [data-qb-place], [data-qb-unplace], [data-qb-pycheck], [data-qb-pyreset], [data-qb-retry]'); if (!el || !C) return;
    if (el.dataset.qbJoin !== undefined) { join(); return; }
    if (el.dataset.qbSk) { const [g, id] = el.dataset.qbSk.split(':'), w = Object.assign({}, C.S.progress.qbSk || {}); w[g] = id; C.S.progress.qbSk = w; C.save(); C.render(); return; }
    if (el.dataset.qbHint !== undefined) { useHint(); return; }
    if (el.dataset.qbRv !== undefined) { toReview(); return; }
    if (el.dataset.qbRetry !== undefined) {
      const bid = el.dataset.bid || (qbOf(C.S.klass) || {}).id, L0 = battleLists().find(x => x.bid === bid); if (!L0) return;
      const pick = el.dataset.qbRetry === 'bad' ? L0.items.filter(x => RETRY_BAD.has(x.st)) : L0.items.filter(x => String(x.n) === el.dataset.qbRetry);
      retryStart(pick.map(x => retryOf(bid, x)).filter(Boolean), '#/battle'); return;
    }
    if (el.dataset.qbType) { pick(el.dataset.qbType, el.dataset.qbCard); return; }
    if (el.dataset.qbSkip !== undefined) { back(); return; }
    const cur = Q && Q.phase === 'solve' ? Q.items[Q.i] : null;
    if (cur && cur.py && (el.dataset.qbPlace || el.dataset.qbUnplace || el.dataset.qbPyreset !== undefined)) {   // Python 並べ替え: place, take back, start again
      if (Q.done[cur.id]) return;
      const pl = Q.placed[cur.id] = (Q.placed[cur.id] || []).slice();
      if (el.dataset.qbPlace && !pl.includes(el.dataset.qbPlace)) pl.push(el.dataset.qbPlace);
      else if (el.dataset.qbUnplace) pl.splice(pl.indexOf(el.dataset.qbUnplace), 1);
      else if (el.dataset.qbPyreset !== undefined) pl.length = 0;
      if (Q.pyRes[cur.id] && Q.pyRes[cur.id].st === 'bad') delete Q.pyRes[cur.id];
      pyPaint(cur); return;
    }
    if (el.dataset.qbPycheck !== undefined) { pyCheck(); return; }
    if (el.dataset.qbPick !== undefined && Q && Q.phase === 'solve') {
      const prob = Q.items[Q.i]; if (!prob || prob.qbType !== 'choice' || Q.picked[prob.id] !== undefined) return;
      const i = +el.dataset.qbPick, ok = i === prob.choice.answer, opt = prob.kn ? knOptText(prob.kn.opts[i], L()) : prob.choice.options[i];
      Q.picked[prob.id] = i;
      const wrong = () => { const b = qbOf(C.S.klass); if (b && qbPhase(b) === 'run') { Q.done[prob.id] = false; missRun(b); Q.waitUntil = Date.now() + (skOf(b).s === 'fast' ? QB_FAST_WAIT : QB_WRONG_WAIT); log(qbRow(b.id, prob.qbN, 'choice', false, prob.lesson, opt, msOf(prob))); noteMiss(b, prob, { sql: opt }); } setTimeout(() => { if (Q && Q.items[Q.i] === prob && Q.phase === 'solve') back(); }, 1800); };
      if (ok) qbAnswer(prob, true, null, opt);
      else if (prob.py && pyState() === 'ready') {   // Python: another option may give the same result (then it is right too)
        Q.pyRes[prob.id] = { st: 'wait' };
        pySameResult(prob, opt).then(same => {
          if (!Q || Q.items[Q.i] !== prob || Q.phase !== 'solve') return;
          Q.pyRes[prob.id] = { st: same ? 'ok' : 'bad' };
          if (same) qbAnswer(prob, true, null, opt); else wrong();
          C.render();
        });
      } else wrong();
      C.render();
    }
  });
  document.addEventListener('input', e => {   // Python 穴埋め: keep what is typed, the box grows
    const inp = e.target.closest && e.target.closest('input[data-qb-fb]'); if (!inp || !Q) return;
    const prob = Q.items[Q.i]; if (!prob || !prob.py) return;
    (Q.fill[prob.id] = Q.fill[prob.id] || [])[+inp.dataset.qbFb] = inp.value;
    inp.style.width = Math.max(5, inp.value.length + 2) + 'ch';
    if (Q.pyRes[prob.id] && Q.pyRes[prob.id].st === 'bad') { delete Q.pyRes[prob.id]; inp.closest('.fill-code').querySelectorAll('input.qb-blank').forEach(x => x.classList.remove('ok', 'bad')); const fb = document.getElementById('qb-py-fb'); if (fb) fb.innerHTML = ''; }
  });
  document.addEventListener('keydown', e => {
    const inp = e.key === 'Enter' && e.target.closest && e.target.closest('input[data-qb-fb]'); if (!inp) return;
    e.preventDefault(); pyCheck();
  });
}
