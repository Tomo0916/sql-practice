/* =========================================================
 * battle-tc.js — SQLクイズバトル on the teacher page (the class's バトル tab), made to be shown on a projector.
 *   1. 準備: team or everyone for themselves, how many teams, the time, the lessons it asks
 *   2. チーム: the class split at random (again if wanted); the students see their team
 *   3. バトル中: the time and each team's average, live from the class log; the same board goes to the students'
 *      screens every few seconds (a broadcast), and can be kept secret for the last minute
 *   4. 結果: teams by average, each team's MVP (活躍者), everyone's points; shown to the students too
 * ボス戦 (mode 'raid'): the whole class against a CPU boss or the teacher (moves: attack, heal, guard) — raid.js.
 * The battle is saved in classes.tasks.battle; the answers are the class log's qb: rows (S.qbAtt).
 * ========================================================= */
import { t, th, esc, raw, rubyHTML, LANGS, htmlLang, hasLang, loadLang } from './i18n.js';
import { I, lessonPickHTML, lessonGroups, highlightSQL, highlightPy, problemHTML, pyDescHTML } from './ui.js';
import { PD_LESSONS, PD_BY_KEY } from './pandas.js';
import { qbPyOk, qbPyLessons, qbLangOf } from './battle-py.js';
import { grade } from './engine.js';
import { LESSONS } from './lessons.js';
import { nowMs, fmtLeft } from './timer.js';
import * as backend from './backend.js';
import { qbAnswers, qbProblem2, qbProblemAgain, qbTierPts, qbTierOf, qbPtsRange, qbAllLessons, QB_TYPES, QB_PTS, QB_WRONG_WAIT, QB_TEAM_COLORS, QB_MAX_TEAMS, QB_SECS, qbNewId, qbLessons, qbDefaultLessons, qbAssign, qbResults, qbPublish, qbScores, places, qbHidden, qbLivePayload, qbPtsOf, qbFeed, qbFeedPack, qbProblem, qbTp, qbTeacherPts, QB_TEACHER, QB_TEACHER_TYPES, QB_BONUS_KEYS, QB_CH_MUL, QB_SPEED_REF, QB_LAST_MS, qbBonusOf, qbBonusRulesHTML, qbLastMinute, qbTitleKey, qbTypeDKey, qbStumbles, qbTeamOf, qbHints, qbSkOn } from './battle.js';
import { qbStats, qbSuggestPts, qbHistAdd, raidStats, qbCsv, QS_MIN, qbSkills , qbDpm } from './qbstats.js';
import { fxDanger, fxHit, fxOff } from './battle-fx.js';
import { sfx, sfxOn, sfxSet, sfxUnlock } from './battle-sfx.js';
import { monSVG, monKey } from './monsters.js';
import { RAID_EVERY, RAID_BIG, raidBigDmg, raidTunedRate, raidRate, RAID_BOSSES, RAID_LEVELS, RAID_SKILLS, RAID_SKILL_KEYS, RAID_PARTY, RAID_WARN, raidState, raidCooldown, raidPayload, raidPublish, raidSVG, raidCpuDmg, raidLevel, raidEnergy, RAID_COST , RAID_SKINS, RAID_TARGET, raidSkin, raidSkinKey, raidAutoSkin, raidAbil, raidGim, raidSkillKeys, RAID_TYPED_SKILLS, RAID_GIM } from './raid.js';

/** from teacher.js: { S, toast, refreshTab } */
let C = null;
export function installBattleTc(ctx) { C = ctx; }
const L = () => C.S.settings.lang;
const T = (k, v) => t(k, L(), v);
/* 投影で2言語: what is projected (the ready, run and done screens, the effects) also in a second language of this
 * device's choice (localStorage sqlp.qbSecond), in smaller letters under each label. A value may be a function of the language. */
const SEC_KEY = 'sqlp.qbSecond';
let BI = false;
const secPick = () => { try { return localStorage.getItem(SEC_KEY) || ''; } catch (e) { return ''; } };
const sec = () => { const v = secPick(); return v && v !== L() && hasLang(v) ? v : null; };
const one = (k, lang, v) => th(k, lang, v && Object.fromEntries(Object.entries(v).map(([a, b]) => [a, esc(typeof b === 'function' ? b(lang) : b)])));
const H = (k, v) => `<span class="tx">${one(k, L(), v)}</span>${BI && sec() ? `<span class="tx bi2" lang="${htmlLang(sec())}">${one(k, sec(), v)}</span>` : ''}`;
/** a name in both languages on the projected screens */
const H2t = (k, lang) => t(k, lang);
const both = k => (BI && sec() ? `${esc(t(k, L()))} <small class="bi2i" lang="${htmlLang(sec())}">${esc(t(k, sec()))}</small>` : esc(t(k, L())));
const proj = fn => { const w = BI; BI = true; try { return fn(); } finally { BI = w; } };
const notProj = fn => (...a) => { const w = BI; BI = false; try { return fn(...a); } finally { BI = w; } };
/* 効果音 (battle-sfx.js): on this screen only; the button in the corner of each stage */
const sndBtn = () => `<button type="button" class="btn btn-ghost btn-sm qbt-snd ${sfxOn() ? 'on' : ''}" data-qbt-do="sound" aria-pressed="${sfxOn()}">${sfxOn() ? I.sound : I.mute}<span>${esc(T(sfxOn() ? 'qb.tc.soundOn' : 'qb.tc.soundOff'))}</span></button>`;
const SND = { bid: null, sec: null, ph: null, rows: 0, end: false, done: null, big: null, beat: 0, warn: null };
/** the sounds of the moment (from the tick, every half second): 3-2-1 and the start, somebody right, the last 10 seconds, time up */
function soundTick(b, ph, now) {
  if (SND.bid !== b.id) Object.assign(SND, { bid: b.id, sec: null, ph, rows: (C.S.qbAtt || []).length, end: !!(b.end && now >= b.end), big: null, beat: 0 });
  if (ph === 'count') { const s = Math.ceil((b.start - now) / 1000); if (s !== SND.sec && s >= 1 && s <= 3) sfx('tick'); SND.sec = s; }
  else if (ph === 'run') {
    if (SND.ph === 'count') sfx('go');
    const left = Math.ceil((b.end - now) / 1000);
    if (left !== SND.sec && left >= 1 && left <= 10) sfx(left <= 3 ? 'tock2' : 'tock');
    SND.sec = left;
    const rows = C.S.qbAtt || [], pre = `qb:${b.id}:`;
    if (rows.length > SND.rows && rows.slice(SND.rows).some(a => a && a.ok && typeof a.problem_id === 'string' && a.problem_id.startsWith(pre) && /:\d+$/.test(a.problem_id))) sfx('ding');
    SND.rows = rows.length;
  }
  if (!SND.end && b.end && now >= b.end && now < b.end + 6000) { SND.end = true; if (b.mode !== 'raid') sfx('end'); }
  SND.ph = ph;
}
const qbOf = k => { const b = k && k.tasks && k.tasks.battle; return b && typeof b === 'object' && typeof b.id === 'string' ? b : null; };
function qbPhase(b) {
  if (!b) return null;
  if (b.state === 'done') return 'done';
  if (b.state !== 'run') return 'ready';
  const now = nowMs();
  return b.end && now >= b.end ? 'done' : now < b.start ? 'count' : 'run';
}
const teamName = tm => T('qb.team.' + tm);
const teamTag = tm => `<span class="qb-team" style="--tc:${QB_TEAM_COLORS[tm]}"><i></i>${both('qb.team.' + tm)}</span>`;
const clock = fmtLeft;

/* ---------- the settings of the next battle (this browser) ---------- */
const KEY = id => 'sqln.tcBattle.' + id;
function draft(c) {
  let d = null; try { d = JSON.parse(localStorage.getItem(KEY(c.id))); } catch (e) { d = null; }
  d = Object.assign({ mode: 'team', teams: 4, sec: 300, lessons: null, pyLessons: null, lang: 'sql', live: 'show', boss: 'cpu', level: 'normal', tplay: 'off', split: 'skill', skin: 'auto', balance: 'auto', gim: 'on' }, d || {});
  if (d.split !== 'random') d.split = 'skill';
  if (typeof d.nid !== 'string' || !d.nid) { d.nid = qbNewId(); try { localStorage.setItem(KEY(c.id), JSON.stringify(d)); } catch (e) { /* private mode: the preview may differ */ } }   // the next battle's id: おまかせ shows the boss that will come
  if (!QB_LANGS.includes(d.lang)) d.lang = 'sql';
  d.pyLessons = qbPyLessons(Array.isArray(d.pyLessons) ? d.pyLessons : PD_LESSONS.filter(l => l.no <= 12).map(l => l.key));
  if (!['on', 'off'].includes(d.tplay)) d.tplay = 'off';
  const bo = d.bonus && typeof d.bonus === 'object' ? d.bonus : (tuneOf(c).bonus || {});   // ボーナス: on unless turned off
  d.bonus = Object.fromEntries(QB_BONUS_KEYS.map(k => [k, bo[k] !== false]));
  if (!['team', 'solo', 'raid'].includes(d.mode)) d.mode = 'team';
  if (!RAID_BOSSES.includes(d.boss)) d.boss = 'cpu';
  if (!RAID_LEVELS.includes(d.level)) d.level = 'normal';
  if (d.skin !== 'auto' && !RAID_SKINS[d.boss === 'teacher' ? 'teacher' : 'cpu'].includes(d.skin)) d.skin = 'auto';
  if (d.balance !== 'fixed') d.balance = 'auto';
  if (d.gim !== 'off') d.gim = 'on';
  if (!['show', 'last'].includes(d.live)) d.live = 'show';
  if (!QB_SECS.includes(d.sec)) d.sec = 300;
  d.teams = Math.max(2, Math.min(QB_MAX_TEAMS, parseInt(d.teams, 10) || 4));
  if (!Array.isArray(d.lessons)) d.lessons = qbDefaultLessons(c.lessons);
  d.lessons = qbLessons(d.lessons);
  return d;
}
/** 出題する言語: SQL · Python · both (the lessons of each are kept apart, so switching keeps the choice) */
const QB_LANGS = ['sql', 'py', 'both'];
const chosenOf = d => (d.lang === 'py' ? d.pyLessons : d.lang === 'both' ? [...d.lessons, ...d.pyLessons] : d.lessons);
const keepDraft = (c, d) => { try { localStorage.setItem(KEY(c.id), JSON.stringify(d)); } catch (e) { /* full */ } };

/* ---------- saving the battle to the class ---------- */
let saving = Promise.resolve();
function put(b, extra) {
  const c = C.S.klass; if (!c) return saving;
  const tasks = Object.assign({}, c.tasks || {}, { battle: b }, extra || {});
  c.tasks = tasks;   // at once on this page; the class row comes back from the database
  C.refreshTab();
  saving = saving.then(() => backend.updateClass(c.id, { tasks }).then(k => { if (C.S.klass && k && k.id === c.id) C.S.klass.tasks = k.tasks; }))
    .catch(e => { console.error(e); C.toast(T('class.netError')); });
  return saving;
}
const nicks = () => (C.S.members || []).map(m => m.nickname).filter(n => typeof n === 'string');
/** a battle with Python: how many of those who joined have Python ready on their device (qb:<id>:py) */
function pyReadyN(b) {
  const pre = `qb:${b.id}:py`, nick = new Map((C.S.members || []).map(m => [m.user_id, m.nickname])), js = new Set(joinedNicks(b)), ok = new Set();
  (C.S.qbAtt || []).forEach(a => { if (a.problem_id === pre) { const n = nick.get(a.user_id); if (n && js.has(n)) ok.add(n); } });
  return ok.size;
}
/* 参加用の QR: the class's join link that opens the battle (…/?class=CODE#/battle); drawn once per code */
const QR = { code: null, svg: '' };
const battleURL = c => `${new URL('../', location.href).toString()}?class=${encodeURIComponent(c.code)}#/battle`;
function qrHTML(c) {
  if (!c || !c.code) return '';
  if (QR.code !== c.code) {
    QR.code = c.code; QR.svg = '';
    import('../vendor/qrcode.js').then(({ default: qrcode }) => {
      const q = qrcode(0, 'M'); q.addData(battleURL(c)); q.make(); QR.svg = q.createSvgTag({ cellSize: 6, margin: 1, scalable: true });
      const el = document.getElementById('qbt-qr'); if (el) el.innerHTML = QR.svg;
    }).catch(() => {});
  }
  return `<div class="qbt-qrbox"><div class="qbt-qr" id="qbt-qr">${QR.svg}</div><div><b>${H('qb.tc.qrTitle')}</b><p class="muted small">${H('qb.tc.qrSub')}</p>
      <p class="qbt-qr-code"><small>${H('class.code')}</small> <span class="mono">${esc(c.code)}</span></p></div></div>`;
}
/** 参加: the students who pressed 参加する (a qb:<id>:join row), in the order they came */
function joinedNicks(b) {
  if (!b) return [];
  const pre = `qb:${b.id}:join`, nick = new Map((C.S.members || []).map(m => [m.user_id, m.nickname])), out = [];
  (C.S.qbAtt || []).filter(a => a.problem_id === pre).sort((x, y) => (x.created_at < y.created_at ? -1 : 1)).forEach(a => { const n = nick.get(a.user_id); if (n && !out.includes(n)) out.push(n); });
  return out;
}
/** the class's tuning from the records (classes.tasks.qbTune = { pts, rate }): used by the next battles */
const tuneOf = c => { const x = c && c.tasks && c.tasks.qbTune; return x && typeof x === 'object' ? x : {}; };
const histOf = c => (c && c.tasks && Array.isArray(c.tasks.qbHist) ? c.tasks.qbHist : []);
/** a name as the students see it in the feed ('' = 匿名: the student chose it, or the whole class) */
function feedName(u) {
  if (u === QB_TEACHER) return QB_TEACHER;
  const c = C.S.klass, m = (C.S.members || []).find(x => x.user_id === u); if (!m) return null;
  return m.anon || (c && c.tasks && c.tasks.anonRank === true) ? '' : m.nickname;
}
const realName = u => { if (u === QB_TEACHER) return T('qb.teacher'); const m = (C.S.members || []).find(x => x.user_id === u); return m ? m.nickname : null; };
/** a name in the boss's lists: the teacher's marker → 先生 */
const who = n => (n === QB_TEACHER ? T('qb.teacher') : n);
/** a student's avatar (冒険) beside their name in the live lists; none for the teacher, an unknown name or a student who chose 匿名 (or the class is 匿名) */
function avOf(nick, size = 28) {
  if (!nick || nick === QB_TEACHER || !C.avatar) return '';
  const c = C.S.klass, m = (C.S.members || []).find(x => x.nickname === nick);
  if (!m || m.anon || (c && c.tasks && c.tasks.anonRank === true)) return '';
  const svg = C.avatar(nick, size); return svg ? `<span class="qb-av">${svg}</span>` : '';
}
/** a ボス戦 with the teacher's guard: the hits are halved for a while */
const halveOf = b => (b.mode === 'raid' && Array.isArray(b.acts) ? at => b.acts.some(x => x && x.k === 'guard' && at >= x.at && at < x.at + RAID_SKILLS.guard.ms) : null);
/** students who joined after the teams were made go to the smallest teams */
let lateSig = '';
function syncAssign(b) {
  if (b.mode !== 'team' || !['ready', 'count', 'run'].includes(qbPhase(b))) return;
  const miss = joinedNicks(b).filter(n => !Object.prototype.hasOwnProperty.call(b.assign || {}, n));
  const sig = b.id + '|' + miss.join(',');
  if (!miss.length || sig === lateSig) return;
  lateSig = sig;
  setTimeout(() => put(Object.assign({}, b, { assign: qbAssign(joinedNicks(b), b.teams, `${b.id}|late|${miss.join(',')}`, b.assign || {}, skillsOf(b)) })), 0);
}
/** 実力で均等 (battle.split 'skill'): each one's strength from the class's battles and lessons (qbstats.qbSkills); null = ランダム */
const skillsOf = b => (b && b.split === 'skill' ? qbSkills(joinedNicks(b), C.S.members, C.S.attempts, C.S.qbAtt, histOf(C.S.klass)) : null);

/* ---------- the timer: on screen, the board for the students, and the results when the time is up.
 * It runs while a battle runs in the open class, whichever tab the teacher is on. ---------- */
let tick = null, finishing = null, sent = { sig: '', at: 0 };
/** from teacher.js too (a class opened, the class log changed): make sure the timer runs */
export function battleEnsure() { const b = qbOf(C && C.S.klass); if (b && b.state === 'run') ensureTick(); }
function ensureTick() {
  if (tick) return;
  tick = setInterval(() => proj(tickOnce), 500);
  function tickOnce() {
    const c = C.S.klass, b = qbOf(c);
    if (!b || b.state !== 'run' || C.S.route.view !== 'class') { clearInterval(tick); tick = null; fxOff(); return; }
    if (C.S.route.tab !== 'battle') fxOff();
    else {
      if (b.mode === 'team' && qbPhase(b) === 'run' && !qbHidden(b, now0())) leadFx(b);
      if (qbPhase(b) === 'run' && qbLastMinute(b, now0()) && lastTc !== b.id) { lastTc = b.id; fxHit('lead', H('qb.fx.last'), 2200); sfx('last'); }   // ラスト1分は得点2倍
    }
    const ph = qbPhase(b), now = nowMs(), onTab = C.S.route.tab === 'battle', el = onTab && document.getElementById('qbt-time');
    if (onTab) soundTick(b, ph, now);
    if (onTab && ph === 'run') watchPaint(b, now);
    if (el) {
      const left = ph === 'count' ? b.start - now : b.end - now, w = el.closest('.qbt-time');
      el.textContent = ph === 'count' ? T('qb.tc.startsIn', { n: Math.max(1, Math.ceil(left / 1000)) }) : clock(left);
      if (w) w.classList.toggle('low', ph === 'run' && left <= 30000);
      if ((ph === 'run') !== (w && w.dataset.ph === 'run') || qbHidden(b, now) !== !!document.querySelector('.qbt-secret')) C.refreshTab();
    }
    if (ph === 'run') sendBoard(c, b, now);
    if (b.mode === 'raid' && (ph === 'run' || ph === 'count')) {
      const st = raidNow(b, now);
      if (onTab) raidPaint(b, st, now);
      if (st.out && finishing !== b.id) { finishing = b.id; setTimeout(() => { const x = qbOf(C.S.klass); if (x && x.id === b.id && x.state === 'run') finish(x, st.out.at); }, 1500); return; }   // a moment for the class to see it
    }
    if (now >= b.end + 3000 && finishing !== b.id) { finishing = b.id; finish(b); }   // a few seconds for the last answers to arrive
  }
}
/** the board for the students' screens: when it changes (at most every 3 s), and every 15 s anyway (for a page opened late) */
function sendBoard(c, b, now) {
  const p = b.mode === 'raid' ? raidPayload(b, raidNow(b, now)) : qbLivePayload(b, qbResults(b, C.S.qbAtt || [], C.S.members), now, qbHints(b, C.S.qbAtt || [], qbTeamOf(b, C.S.members)));
  if (!p.hidden) p.feed = qbFeedPack(qbFeed(b, C.S.qbAtt || [], feedName, halveOf(b), undefined, qbTeamOf(b, C.S.members)));   // みんなの活躍
  const sig = JSON.stringify(Object.assign({}, p, { raid: p.raid && Object.assign({}, p.raid, { next: null, guard: !!p.raid.guard }) }));
  if (!((sig !== sent.sig && now - sent.at >= (b.mode === 'raid' ? 1500 : 3000)) || now - sent.at >= 15000)) return;
  sent = { sig, at: now };
  backend.battleBroadcast(c.id, p);
}
const now0 = () => nowMs();
let leadSeen = { id: null, t: null }, lastTc = null;
/** the projector: a new team in the lead (逆転！) */
function leadFx(b) {
  const res = qbResults(b, C.S.qbAtt || [], C.S.members), top = res.teams[0];
  if (!top || !top.avg || (res.teams[1] && res.teams[1].avg === top.avg)) return;
  if (leadSeen.id !== b.id) { leadSeen = { id: b.id, t: top.t }; return; }
  if (leadSeen.t !== top.t) { leadSeen.t = top.t; fxHit('lead', H('qb.fx.leadTc', { t: lg => t('qb.team.' + top.t, lg) })); sfx('lead'); }
}
function finish(b, at) {
  fxOff();
  const end = Math.min(b.end, at || nowMs()), x = Object.assign({}, b, { end });
  Object.assign(x, { state: 'done', result: publishOf(x) });
  return put(x, { qbHist: qbHistAdd(histOf(C.S.klass), x) });   // kept after the battle is cleared: for 記録と調整
}
/** the results for the students: with the fight's end in a ボス戦 */
function publishOf(b) {
  const r = qbPublish(resultsOf(b));
  if (b.mode === 'raid') r.raid = raidPublish(raidState(b, C.S.qbAtt || [], C.S.members, Math.max(b.end || 0, nowMs())));
  return r;
}
/** the results; in a ボス戦 the points are the damage dealt until the fight ended (not the hits after the boss fell) */
function resultsOf(b) {
  const res = qbResults(b, C.S.qbAtt || [], C.S.members);
  if (b.mode !== 'raid') return res;
  const st = raidState(b, C.S.qbAtt || [], C.S.members, Math.max(b.end || 0, nowMs())), d = new Map(st.top.map(x => [x.nick, x.d]));
  res.people = res.people.map(p => Object.assign({}, p, { pts: d.get(p.nick) || 0 })).sort((x, y) => y.pts - x.pts || y.ok - x.ok || String(x.nick).localeCompare(String(y.nick)));
  return res;
}
/* ---------- ボス戦 on the teacher's screen ---------- */
const raidNow = (b, now) => raidState(b, C.S.qbAtt || [], C.S.members, now);
/** how many of the boss's attacks have landed (to show each one once) */
const raidNowLog = (b, now) => { if (!b.start) return 0; if (b.boss !== 'teacher') return Math.max(0, Math.floor((Math.min(now, b.end || now) - b.start) / RAID_EVERY));
  return (b.acts || []).filter(a => a && ((a.k === 'atk' && a.at <= now) || (a.k === 'big' && a.at + RAID_BIG.warn <= now))).length; };
const bossName = b => T(raidSkinKey(raidSkin(b)));
const bossNm = b => lg => t(raidSkinKey(raidSkin(b)), lg);
const pct = (a, m) => Math.max(0, Math.min(100, Math.round(a / Math.max(1, m) * 100)));
const secs = ms => Math.max(0, Math.ceil(ms / 1000));
/** a line of the boss's log: a hit (with its avatar; 弱点 / ヒーロー marked) or what the boss did */
function logLine(e) {
  const tn = v => (QB_TYPES.includes(v) ? T('qb.type.' + v) : '');
  if (e.k === 'hit' || e.k === 'hero') return avOf(e.nick) + H(e.k === 'hero' ? 'raid.log.hero' : 'raid.log.hit', { who: who(e.nick) || '?', n: e.d }) + (e.w ? ` <span class="raid-weak-tag">${H('raid.weakTag')}</span>` : '');
  if (e.k === 'summon' || e.k === 'mdown') return H('raid.log.' + e.k, { m: T(monKey(e.nick)) });
  if (e.k === 'weak' || e.k === 'seal') return H('raid.log.' + e.k, { t: tn(e.nick) });
  if (e.k === 'heroOn') return avOf(e.nick) + H('raid.log.heroOn', { who: who(e.nick) || '?' });
  return H('raid.log.' + e.k, { n: e.d });
}
function raidLogHTML(st) {
  return st.log.slice().reverse().map(e => `<li class="rl-${e.k}">${logLine(e)}</li>`).join('');
}
/** the tricks now: the weak type, a seal, the hero, the boss's anger, its minion */
function tricksHTML(b, st, now) {
  if (!raidGim(b) || st.out) return '';
  const tn = v => esc(T('qb.type.' + v)), c = [];
  if (st.weak && st.weak.t) c.push(`<span class="raid-trick weak">${H('raid.weak', { t: tn(st.weak.t), n: secs(st.weak.left) })}</span>`);
  if (st.seal) c.push(`<span class="raid-trick seal">${H('raid.sealOn', { t: tn(st.seal.t), n: secs(st.seal.left) })}</span>`);
  if (st.hero) c.push(`<span class="raid-trick hero">${avOf(st.hero.nick, 22)}${H('raid.heroOn', { who: esc(who(st.hero.nick)), n: secs(st.hero.left) })}</span>`);
  if (st.rage) c.push(`<span class="raid-trick rage">${H('raid.rageTag')}</span>`);
  const m = st.minion ? `<div class="raid-minion">${monSVG(st.minion.id, 56, { label: esc(T(monKey(st.minion.id))) })}<div><small>${H('raid.minion', { m: esc(T(monKey(st.minion.id))) })}</small>
      <div class="raid-hp minion"><span>HP</span><i style="width:${pct(st.minion.hp, st.minion.max)}%"></i><b>${st.minion.hp} / ${st.minion.max}</b></div><small class="muted">${H('raid.minionNote')}</small></div></div>` : '';
  return `<div class="raid-tricks">${c.join('')}</div>${m}`;
}
/** the fight: the boss and its HP, the class's HP, what just happened (redrawn in place every half second) */
function raidBoardHTML(b, st, now) {
  const warn = st.next != null && st.next <= RAID_WARN;
  return `<div class="raid-arena ${warn ? 'warn' : ''} ${st.big ? 'big' : ''} ${st.guard ? 'guard' : ''} ${st.rage && !st.out ? 'rage' : ''} ${st.out ? (st.out.win ? 'won' : 'lost') : ''}">
      <div class="raid-boss-col">${raidSVG(b, 200, esc(bossName(b)))}${st.guard ? `<span class="raid-shield">🛡</span>` : ''}</div>
      <div class="raid-bars">
        <p class="raid-name"><b>${both(raidSkinKey(raidSkin(b)))}</b> <small class="muted">${H('raid.lv.' + raidLevel(b))}</small></p>
        <div class="raid-hp boss"><span>HP</span><i style="width:${pct(st.hp, st.max)}%"></i><b>${st.hp} / ${st.max}</b></div>
        <p class="raid-name"><b>${H('raid.party')}</b> <small class="muted">${H('raid.partyN', { n: st.n })}</small></p>
        <div class="raid-hp party"><span>HP</span><i style="width:${pct(st.party, RAID_PARTY)}%"></i><b>${st.party} / ${RAID_PARTY}</b></div>
        ${st.out ? `<p class="raid-out">${H(st.out.win ? 'raid.won' : st.out.why === 'party' ? 'raid.lostParty' : 'raid.lostTime')}</p>`
          : st.next != null ? `<p class="raid-next ${warn ? 'warn' : ''}">${H(warn ? 'raid.charging' : 'raid.nextAtk', { n: secs(st.next), d: raidCpuDmg(b) })}</p>`
          : st.guard ? `<p class="raid-next">${H('raid.guarding', { n: secs(st.guard) })}</p>` : ''}
        ${st.big && !st.out ? `<div class="raid-bigbar"><b>💥 ${H('raid.fx.bigComing', { b: bossNm(b) })} ${secs(st.big.in)}${T('qs.s')}</b>
          <div class="fx-gauge ${st.big.got >= st.big.need ? 'full' : ''}"><i style="width:${Math.min(100, Math.round(st.big.got / st.big.need * 100))}%"></i></div>
          <small>${H(st.big.got >= st.big.need ? 'raid.fx.ready' : 'raid.fx.gauge', { g: st.big.got, n: st.big.need })} · ${H('raid.fx.bigDmg', { n: st.big.got >= st.big.need ? Math.ceil(st.big.d / 2) : st.big.d })}</small></div>` : ''}
        ${tricksHTML(b, st, now)}
        <ul class="raid-log">${raidLogHTML(st)}</ul></div></div>`;
}
/** a move can be used: its time has come back, and (先生も解く) there is energy for it */
const skillOk = (b, k, now, rage = null) => !raidCooldown(b, k, now, rage) && (raidEnergy(b, now) === null || raidEnergy(b, now) >= RAID_COST[k]);
const skN = k => (k === 'atk' ? RAID_SKILLS.atk.dmg : k === 'big' ? RAID_SKILLS.big.dmg : k === 'heal' ? Math.round(RAID_SKILLS.heal.part * 100) : k === 'guard' ? RAID_SKILLS.guard.ms / 1000 : k === 'seal' ? RAID_GIM.sealMs / 1000 : k === 'hero' ? RAID_GIM.heroMul : 0);
function raidSkillsHTML(b, now) {
  if (b.boss !== 'teacher') return '';
  const en = raidEnergy(b, now), rage = raidNow(b, now).rage;
  const btn = (k, v, label) => { const cd = raidCooldown(b, k, now, rage);
    return `<button type="button" class="btn ${k === 'atk' || k === 'big' ? 'btn-primary' : 'btn-ghost'} raid-sk ${v ? 'raid-sk-t' : ''}" data-qbt-do="skill" data-k="${k}" ${v ? `data-v="${v}"` : ''} ${skillOk(b, k, now, rage) ? '' : 'disabled'}>${en === null || v ? '' : `<span class="raid-cost">⚡${RAID_COST[k]}</span>`}${label}<small data-cd="${k}">${cd && !v ? secs(cd) + 's' : ''}</small></button>`; };
  const keys = raidSkillKeys(b), cdT = k => (cd => (cd ? ' ' + secs(cd) + 's' : ''))(raidCooldown(b, k, now, rage));
  return `<div class="raid-skills"><div class="raid-sk-head"><b>${H('raid.tc.moves')}</b>${en === null ? '' : `<span class="raid-energy" data-energy>⚡ ${H('raid.energy', { n: en })}</span>`}</div>
    <div class="raid-sk-grid">${keys.filter(k => !RAID_TYPED_SKILLS.includes(k)).map(k => btn(k, '', H('raid.sk.' + k, { n: skN(k) }))).join('')}</div>
    ${keys.filter(k => RAID_TYPED_SKILLS.includes(k)).map(k => `<div class="raid-skills-t"><b>${H('raid.sk.' + k, { n: skN(k) })}${en === null ? '' : ` <span class="raid-cost">⚡${RAID_COST[k]}</span>`}<small data-cdt="${k}">${cdT(k)}</small></b>${QB_TYPES.map(v => btn(k, v, H('qb.type.' + v))).join('')}</div>`).join('')}</div>`;
}
let fxSeen = { id: null, n: 0 }, trickSeen = { id: null, at: 0 };
/** the tricks' popups (and sounds) one after another: several can happen at once */
const popQ = []; let popBusy = false;
function popTrick(k, msg, ms, snd) { if (popQ.length < 5) popQ.push([k, msg, ms, snd]); if (!popBusy) nextPop(); }
function nextPop() { const x = popQ.shift(); if (!x) { popBusy = false; return; } popBusy = true; fxHit(x[0], x[1], x[2]); if (x[3]) sfx(x[3]); setTimeout(nextPop, Math.min(x[2], 1700)); }
function raidPaint(b, st, now) {
  const el = document.getElementById('raid-board'); if (el) el.innerHTML = raidBoardHTML(b, st, now);
  // ドキドキ on the projector too: the boss's moves as they land
  const moves = st.log.filter(e => e.k !== 'hit'), all = raidNowLog(b, now);
  if (fxSeen.id !== b.id) fxSeen = { id: b.id, n: all };
  else if (all > fxSeen.n) { const e = moves[moves.length - 1]; fxSeen.n = all; if (e && ['atk', 'big', 'broke'].includes(e.k)) { fxHit(e.k, H(e.k === 'big' ? 'raid.fx.bigHit' : e.k === 'broke' ? 'raid.fx.broke' : 'raid.fx.hit', { n: e.d }), e.k === 'atk' ? 1200 : 1900); sfx(e.k === 'big' ? 'boom' : e.k === 'broke' ? 'broke' : 'atk'); } }
  if (st.big && !st.out) {   // 必殺技 coming: a siren once, then a heartbeat every second
    const at = Math.round((now + st.big.in) / 1000);
    if (SND.big !== at) { SND.big = at; SND.beat = now; sfx('siren'); } else if (now - SND.beat >= 1000) { SND.beat = now; sfx('beat'); }
  } else if (!st.out && st.next != null && st.next <= RAID_WARN) {   // the boss's next attack in a few seconds: once
    const at = Math.round((now + st.next) / 1000); if (SND.warn !== at) { SND.warn = at; sfx('warn'); }
  }
  fxDanger(st.big && !st.out ? `<b class="fx-t">💥 ${H('raid.fx.bigComing', { b: bossNm(b) })}</b><span class="fx-sec">${secs(st.big.in)}</span>` : null);
  const en = raidEnergy(b, now), ee = document.querySelector('[data-energy]'); if (ee && en !== null) ee.innerHTML = `⚡ ${H('raid.energy', { n: en })}`;
  raidSkillKeys(b).forEach(k => { const cd = raidCooldown(b, k, now, st.rage), ok = skillOk(b, k, now, st.rage) && !st.out;
    document.querySelectorAll(`.raid-sk[data-k="${k}"]`).forEach(bt => { bt.disabled = !ok; const sm = bt.querySelector('small'); if (sm && !bt.dataset.v) sm.textContent = cd ? secs(cd) + 's' : ''; });
    const ct = document.querySelector(`[data-cdt="${k}"]`); if (ct) ct.textContent = cd ? ' ' + secs(cd) + 's' : ''; });
  // the tricks as they happen, on the projector: once each
  if (trickSeen.id !== b.id) trickSeen = { id: b.id, at: now };
  else (st.tricks || []).filter(e => e.at > trickSeen.at).forEach(e => {
    trickSeen.at = Math.max(trickSeen.at, e.at);
    const tn = v => T('qb.type.' + v);
    const msg = e.k === 'rage' ? H('raid.fx.rage', { b: bossNm(b) }) : e.k === 'summon' ? H('raid.fx.summon', { m: T(monKey(e.nick)) }) : e.k === 'mdown' ? H('raid.fx.mdown', { m: T(monKey(e.nick)) })
      : e.k === 'seal' ? H('raid.fx.seal', { t: tn(e.nick) }) : e.k === 'weak' ? H('raid.fx.weak', { t: tn(e.nick) }) : H('raid.fx.hero', { who: esc(who(e.nick)) });
    popTrick(e.k === 'mdown' ? 'broke' : e.k === 'rage' ? 'big' : 'trick', msg, 2000, { rage: 'rage', summon: 'summon', mdown: 'mdown', seal: 'seal', weak: 'weak', heroOn: 'hero' }[e.k]);
  });
}

/* ---------- 先生も解く: the teacher's problems (選択 and 全部入力) on this page; the answers go into the battle (battle.tp) ---------- */
let TQ = null;   // { bid, n (the next problem's number), prob, picked, sql, res: null | 'ok' | 'bad' | 'err', err, t0, wrong }
function tq(b) {
  if (!TQ || TQ.bid !== b.id) TQ = { bid: b.id, n: qbTp(b).reduce((m, x) => Math.max(m, x.n + 1), 0), prob: null, picked: undefined, sql: '', res: null, err: '', t0: 0, wrong: false };
  return TQ;
}
const tqHTML = notProj(tqHTML0);
/** the kinds the teacher can solve here: 全部入力 only with SQL lessons (this page does not run Python) */
const tqTypes = b => QB_TEACHER_TYPES.filter(k => k !== 'write' || qbLessons(b.lessons).length);
function tqHTML0(b) {
  const q = tq(b), pts = qbPtsOf(b), me = qbTeacherPts(b) || { pts: 0, ok: 0 }, en = b.mode === 'raid' && b.boss === 'teacher' ? raidEnergy(b, nowMs()) : null;
  const head = `<div class="tq-head"><b>🧑‍🏫 ${H('qb.tc.tplayTitle')}</b><span>${H('qb.score')} <b>${me.pts}</b></span>${en !== null ? `<span>⚡ ${H('raid.energy', { n: en })}</span>` : ''}<small class="muted">${H('qb.tc.tplayPhone')}</small></div>`;
  if (!q.prob) return `<section class="tq-card">${head}<div class="tq-types">${tqTypes(b).map(k => `<button type="button" class="btn btn-ghost" data-qbt-do="tqNew" data-k="${k}">${H('qb.type.' + k)} <b>${H('qb.pts', { n: pts[k] })}</b></button>`).join('')}</div></section>`;
  const p = q.prob, done = q.res === 'ok' || (p.qbType === 'choice' && q.picked !== undefined);
  const fb = q.res === 'ok' ? `<p class="qb-res ok">${H('qb.right', { n: pts[p.qbType] })}</p>` : q.res === 'bad' ? `<p class="qb-res bad">${H(p.qbType === 'choice' ? 'qb.choiceWrong' : 'qb.wrong', { x: 'ABCD'[p.choice ? p.choice.answer : 0] })}</p>` : q.res === 'err' ? `<p class="qb-res bad mono small">${esc(q.err.slice(0, 160))}</p>` : '';
  const body = p.qbType === 'choice'
    ? `<div class="qb-choices">${p.choice.options.map((sql, i) => { const cls = q.picked === undefined ? '' : i === p.choice.answer ? 'right' : i === q.picked ? 'bad' : 'dim';
        return `<button type="button" class="qb-opt ${cls}" data-qbt-do="tqPick" data-i="${i}" ${q.picked !== undefined ? 'disabled' : ''}><span class="qb-letter">${'ABCD'[i]}</span><code>${(p.py ? highlightPy : highlightSQL)(sql)}</code></button>`; }).join('')}</div>`
    : `<textarea class="tq-sql mono" data-tq-sql rows="4" spellcheck="false" ${done ? 'disabled' : ''}>${esc(q.sql)}</textarea>${done ? '' : `<div class="row-btns"><button type="button" class="btn btn-primary" data-qbt-do="tqRun">${I.play}${H('qb.tc.tqRun')}</button></div>`}`;
  return `<section class="tq-card">${head}<p class="tq-q"><span class="tag">${H('qb.type.' + p.qbType)} · ${H('qb.pts', { n: pts[p.qbType] })}</span>${p.py ? ' 🐍' : ''} ${p.py ? pyDescHTML(p, L()) : problemHTML(p, L())}</p>${body}${fb}
    <div class="row-btns"><button type="button" class="btn ${done ? 'btn-primary' : 'btn-ghost'}" data-qbt-do="tqBack">${H(done ? 'qb.tc.tqNext' : 'qb.skip')}</button></div></section>`;
}
const tqPaint = b => { const el = document.getElementById('tq-box'); if (el) el.innerHTML = tqHTML(b); };
/** one answer of the teacher into the battle: read the class again first (another device of the teacher may have written) */
function tqLog(b, ok) {
  const q = tq(b), x = { n: q.prob.qbN, type: q.prob.qbType, lesson: q.prob.lesson, ok: !!ok, at: nowMs(), ms: Date.now() - q.t0 };
  const c = C.S.klass, here = qbOf(c); if (here && here.id === b.id) here.tp = [...(here.tp || []), x].slice(-300);   // at once on this page
  saving = saving.then(async () => {
    const fresh = await backend.getClass(c.id), fb = qbOf(fresh);
    if (!fb || fb.id !== b.id || fb.state !== 'run') return;
    const tasks = Object.assign({}, fresh.tasks, { battle: Object.assign({}, fb, { tp: [...(fb.tp || []).filter(y => !(y.n === x.n && y.ok === x.ok)), x].slice(-300) }) });
    const k = await backend.updateClass(c.id, { tasks }); if (C.S.klass && k && k.id === c.id) C.S.klass.tasks = k.tasks;
  }).catch(e => { console.error(e); C.toast(T('class.netError')); });
}
function tqAct(what, el) {
  const b = qbOf(C.S.klass); if (!b || !b.tplay || qbPhase(b) !== 'run') return;
  const q = tq(b);
  if (what === 'tqNew') {
    const type = el && el.dataset.k; if (!tqTypes(b).includes(type)) return;
    const keys = type === 'write' ? qbLessons(b.lessons) : b.lessons, prob = b.tier ? qbProblem2(C.S.engine, keys, type, `${b.id}|${QB_TEACHER}`, q.n) : qbProblem(C.S.engine, keys, type, `${b.id}|${QB_TEACHER}`, q.n);
    q.n++; if (!prob) { C.toast(T('qb.noProblem')); return; }
    Object.assign(q, { prob, picked: undefined, sql: '', res: null, err: '', t0: Date.now(), wrong: false });
  } else if (what === 'tqPick' && q.prob && q.prob.choice && q.picked === undefined) {
    q.picked = +el.dataset.i; const ok = q.picked === q.prob.choice.answer; q.res = ok ? 'ok' : 'bad'; tqLog(b, ok);
  } else if (what === 'tqRun' && q.prob && q.res !== 'ok') {
    const ta = document.querySelector('[data-tq-sql]'); q.sql = ta ? ta.value : q.sql;
    let ok = false;
    try { ok = grade(C.S.engine.runUser(q.sql), C.S.engine.exec(q.prob.sql), q.prob.ordered).ok; } catch (e) { q.res = 'err'; q.err = String(e && e.message || e); tqPaint(b); return; }   // an SQL that does not run is not a wrong answer
    q.res = ok ? 'ok' : 'bad';
    if (ok || !q.wrong) { if (!ok) q.wrong = true; tqLog(b, ok); }
  } else if (what === 'tqBack') Object.assign(q, { prob: null, res: null, picked: undefined, sql: '' });
  if (what === 'tqPick' || what === 'tqRun') C.refreshTab();   // the board and the energy follow the answer
  else tqPaint(b);
}

/* ---------- the tab ---------- */
export function battleTcHTML() {
  const c = C.S.klass, b = qbOf(c);
  setTimeout(() => { const h = document.querySelector('.class-head'); if (h && C.S.route.tab === 'battle') h.classList.toggle('compact', !!(b && b.state === 'run')); }, 0);   // while it runs, the class's header gets small
  if (!b) return setupHTML(c, draft(c));
  syncAssign(b);
  const ph = qbPhase(b);
  if (b.state === 'run') ensureTick();   // (teacher.js also starts it when the class opens)
  if (secPick() && !hasLang(secPick())) loadLang(secPick()).then(() => C.refreshTab()).catch(() => {});
  if (ph === 'ready') return proj(() => readyHTML(b));
  if (ph === 'count' || ph === 'run') return proj(() => runHTML(b, ph));
  if (SND.done !== b.id && b.end && nowMs() - b.end < 60000 && b.result) {
    SND.done = b.id; const won = b.mode !== 'raid' || !!(b.result.raid && b.result.raid.win);
    setTimeout(() => sfx(won ? 'win' : 'lose'), 400);
  }
  return proj(() => doneHTML(b));
}
const seg = (k, vals, cur, name) => `<div class="seg">${vals.map(v => `<button type="button" class="seg-b ${String(v) === String(cur) ? 'on' : ''}" data-qbt-set="${k}" data-v="${v}" aria-pressed="${String(v) === String(cur)}">${name(v)}</button>`).join('')}</div>`;
const rangeOf = (b, pts, k) => { if (!b || !b.tier) return H('qb.pts', { n: pts[k] }); const [lo, hi] = qbPtsRange(b, k); return lo === hi ? H('qb.pts', { n: lo }) : H('qb.ptsRange', { a: lo, b: hi }); };
const rulesHTML = (pts = QB_PTS, b = null) => `<div class="qb-rules">${QB_TYPES.map(k => `<div class="qb-rule k-${k}"><b>${H('qb.type.' + k)}</b><span class="qb-p">${rangeOf(b, pts, k)}</span><small class="muted">${H(qbTypeDKey(b, k))}</small></div>`).join('')}</div><p class="muted small qb-wait-rule">${H('qb.waitRule', { n: QB_WRONG_WAIT / 1000 })}</p>`;
/** 難しさ別の点数: every lesson of the battle × every kind, with its points and stars (the teacher checks them before the battle) */
function tierTableHTML(b) {
  const keys = qbAllLessons(b.lessons || []); if (!keys.length) return '';
  const name = k => esc(PD_BY_KEY[k] ? T('pd.t.' + k) : T('L.' + k + '.title')).replace(/\{([^|}]+)\|[^}]+\}/g, '$1');
  const rows = keys.map(k => ({ k, t: QB_TYPES.map(type => ({ type, pts: qbTierPts(b, type, k), tier: qbTierOf(type, k) })) })).sort((x, y) => x.t[3].pts - y.t[3].pts || x.t[0].pts - y.t[0].pts);
  return `<details class="qb-tiers"><summary>${H('qb.tc.tierTable', { n: keys.length })}</summary>
    <div class="table-wrap"><table class="wtable qb-tier-tbl"><thead><tr><th></th>${QB_TYPES.map(t => `<th class="n">${H('qb.type.' + t)}</th>`).join('')}</tr></thead>
      <tbody>${rows.map(r => `<tr><th>${name(r.k)}</th>${r.t.map(x => `<td class="n t${x.tier}"><b>${x.pts}</b> <small>${'★'.repeat(x.tier)}</small></td>`).join('')}</tr>`).join('')}</tbody></table></div>
    <p class="muted small">${H('qb.tc.tierNote')}</p></details>`;
}
const bonusRulesHTML = b => qbBonusRulesHTML(b, H, ch => T('ch.' + ch).replace(/\{([^|}]+)\|[^}]+\}/g, '$1'));
function setupHTML(c, d) {
  const pyGroup = { key: 'py', cc: '#3776ab', label: `🐍 ${H('pd.title')}`, items: PD_LESSONS.filter(l => qbPyOk(l.key)).map(l => ({ key: l.key, no: 'Py' + l.no, label: rubyHTML(raw('pd.t.' + l.key, L())) })) };
  const groups = [...(d.lang === 'py' ? [] : lessonGroups(LESSONS.filter(l => qbLessons([l.key]).length), L())), ...(d.lang === 'sql' ? [] : [pyGroup])], chosen = chosenOf(d);
  return `<section class="card qb-setup"><h2>${I.trophy}${H(qbTitleKey({ lessons: chosen }))}</h2><p class="muted">${H('qb.tc.lead')}</p>
      <div class="qb-form">
        <div class="fld"><span>${H('qb.tc.mode')}</span>${seg('mode', ['team', 'solo', 'raid'], d.mode, v => H(v === 'team' ? 'qb.tc.team' : v === 'solo' ? 'qb.tc.solo' : 'raid.tc.mode'))}</div>
        ${d.mode === 'team' ? `<div class="fld"><span>${H('qb.tc.teams')}</span>${seg('teams', [2, 3, 4, 5, 6], d.teams, v => esc(String(v)))}</div>
        <div class="fld"><span>${H('qb.tc.split')}</span>${seg('split', ['skill', 'random'], d.split, v => H('qb.tc.split.' + v))}</div>` : ''}
        ${d.mode === 'raid' ? `<div class="fld"><span>${H('raid.tc.boss')}</span>${seg('boss', RAID_BOSSES, d.boss, v => H('raid.tc.kind.' + v))}</div>
          <div class="fld"><span>${H('raid.tc.skin')}</span><select data-qbt-skin aria-label="${esc(T('raid.tc.skin'))}"><option value="auto" ${d.skin === 'auto' ? 'selected' : ''}>${esc(T(d.boss === 'teacher' ? 'raid.tc.skinAutoT' : 'raid.tc.skinAuto'))}</option>${RAID_SKINS[d.boss === 'teacher' ? 'teacher' : 'cpu'].map(s => `<option value="${s}" ${d.skin === s ? 'selected' : ''}>${esc(T(raidSkinKey(s)))}</option>`).join('')}</select></div>
          <div class="fld"><span>${H('raid.tc.gim')}</span>${seg('gim', ['on', 'off'], d.gim, v => H('raid.tc.gim.' + v))}</div>
          <div class="fld"><span>${H('raid.tc.balance')}</span>${seg('balance', ['auto', 'fixed'], d.balance, v => H('raid.tc.bal.' + v))}</div>
          <div class="fld"><span>${H('raid.tc.level')}</span>${seg('level', RAID_LEVELS, d.level, v => H('raid.lv.' + v) + (d.balance === 'auto' ? ` <small>${Math.round(RAID_TARGET[v] * 100)}%</small>` : ''))}</div>` : ''}
        <div class="fld"><span>${H('qb.tc.sk')}</span>${seg('sk', ['on', 'off'], d.sk === 'off' ? 'off' : 'on', v => H('qb.tc.sk.' + v))}</div>
        <div class="fld"><span>${H('qb.tc.lang')}</span>${seg('lang', QB_LANGS, d.lang, v => H('qb.tc.lang.' + v))}</div>
        <div class="fld"><span>${H('qb.tc.time')}</span>${seg('sec', QB_SECS, d.sec, v => H('qb.tc.min', { n: v / 60 }))}</div>
        <div class="fld"><span>${H('qb.bonus.title')}</span><div class="seg qb-bonus-seg">${QB_BONUS_KEYS.filter(k => k !== 'ch').map(k => `<button type="button" class="seg-b ${d.bonus[k] ? 'on' : ''}" data-qbt-set="bonus" data-v="${k}" aria-pressed="${d.bonus[k]}">${H('qb.bonus.' + k)}</button>`).join('')}</div></div>
        <div class="fld"><span>${H('qb.tc.second')}</span><select data-qbt-sec aria-label="${esc(T('qb.tc.second'))}"><option value="">${esc(T('set.secondNone'))}</option>${LANGS.filter(x => x.code !== L()).map(x => `<option value="${x.code}" ${secPick() === x.code ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></div>
        <div class="fld"><span>${H('qb.tc.tplay')}</span>${seg('tplay', ['off', 'on'], d.tplay, v => H(v === 'on' ? 'qb.tc.tplayOn' : 'qb.tc.tplayOff'))}</div>
        ${d.mode === 'raid' ? '' : `<div class="fld"><span>${H('qb.tc.live')}</span>${seg('live', ['show', 'last'], d.live, v => H(v === 'show' ? 'qb.tc.liveShow' : 'qb.tc.liveLast'))}</div>`}
      </div>
      ${d.mode === 'raid' ? raidRulesHTML(d) : ''}
      ${d.tplay === 'on' ? `<p class="muted small">🧑‍🏫 ${H(d.mode === 'raid' && d.boss === 'teacher' ? 'qb.tc.tplayBoss' : d.mode === 'raid' ? 'qb.tc.tplayParty' : 'qb.tc.tplayRival')} ${H('qb.tc.tplayHow')}${d.lang !== 'sql' ? ' ' + H(d.lang === 'py' ? 'qb.tc.tplayPy' : 'qb.tc.tplayBoth') : ''}</p>` : ''}
      ${d.lang !== 'sql' ? `<p class="muted small">🐍 ${H('qb.tc.pyNote')}</p>` : ''}
      <div class="fld"><span>${H('qb.tc.scope')}</span>${lessonPickHTML({ id: 'qb', lang: L(), chosen, groups })}</div>
      <h3 class="qb-h3">${H('qb.tc.points')}${tuneOf(c).pts ? ` <span class="tag ok">${H('qs.tuned')}</span>` : ''}</h3>${rulesHTML(qbPtsOf(tuneOf(c)), Object.assign({ lessons: chosen, tier: 1 }, tuned(c)))}${tierTableHTML(Object.assign({ lessons: chosen, tier: 1 }, tuned(c)))}${bonusRulesHTML(Object.assign({ bonus: d.bonus, tier: 1 }, tuned(c)))}
      <p class="muted small">${H(d.mode === 'raid' ? 'raid.ptsNote' : 'qb.avgNote')}</p>
      <div class="row-btns"><button class="btn btn-primary btn-lg" data-qbt-do="make" ${chosen.length && nicks().length ? '' : 'disabled'}>${I.users}${H(d.mode === 'team' ? 'qb.tc.make' : 'qb.tc.ready')}</button>
        ${!nicks().length ? `<span class="muted small">${H('qb.tc.noMembers')}</span>` : !chosen.length ? `<span class="muted small">${H('qb.tc.needLessons')}</span>` : ''}</div></section>${statsHTML(c)}`;
}
/** the rules of a ボス戦 (setup and waiting) */
export function raidRulesHTML(b) {
  if (b.skin === 'auto') b = Object.assign({}, b, { skin: raidAutoSkin(b.boss, chosenOf(b), b.nid || 'preview') });   // the draft: what おまかせ gives now
  return `<div class="raid-rules">${raidSVG(b, 96, esc(bossName(b)))}<div><p><b>${H('raid.vs', { b: bossNm(b) })}</b></p><ul class="small">
      <li>${H('raid.r.hit')}</li><li>${H(b.auto || b.balance === 'auto' ? 'raid.r.auto' : 'raid.r.hp', { p: Math.round((RAID_TARGET[raidLevel(b)] || 0.95) * 100) })}</li><li>${H('raid.r.miss')}</li>
      <li>${b.boss === 'teacher' ? H('raid.r.teacher', { d: RAID_SKILLS.atk.dmg }) : H('raid.r.cpu', { d: raidCpuDmg(b) })}</li><li>${H('raid.r.big')}</li>${b.gim === true || b.gim === 'on' ? `<li>${H('raid.r.gim')}</li>${b.boss === 'teacher' ? `<li>${H('raid.r.gimT')}</li>` : ''}` : ''}<li>${H('raid.r.end')}</li></ul></div></div>`;
}
function teamsHTML(b, score) {
  const by = Array.from({ length: b.teams }, () => []);
  Object.entries(b.assign || {}).forEach(([n, tm]) => { if (by[tm]) by[tm].push(n); });
  return `<div class="qbt-teams">${by.map((ms, tm) => `<div class="qbt-team" style="--tc:${QB_TEAM_COLORS[tm]}"><h3>${teamTag(tm)} <small class="muted">${H('qb.members', { n: ms.length })}</small></h3>
      <ul>${ms.sort((x, y) => x.localeCompare(y)).map(n => `<li>${esc(n)}${score ? ` <b>${esc(String(score(n)))}</b>` : ''}</li>`).join('')}</ul></div>`).join('')}</div>`;
}
function readyHTML(b) {
  return `<section class="card qb-stage"><div class="qbt-top"><h2>${I.trophy}${H(qbTitleKey(b))}</h2><span class="tag">${H(b.mode === 'team' ? 'qb.tc.teamN' : b.mode === 'raid' ? 'raid.tc.mode' : 'qb.tc.solo', { n: b.teams })}</span><span class="tag">${H('qb.tc.min', { n: Math.round(b.sec / 60) })}</span><span class="tag">${H('qb.tc.lessonsN', { n: (b.lessons || []).length })}</span>${sndBtn()}${b.hideLast ? `<span class="tag">${H('qb.tc.liveLast')}</span>` : ''}</div>
      <p class="muted">${H(b.mode === 'team' ? 'qb.tc.recruit' : 'qb.tc.recruitSolo')}</p>
      ${b.mode === 'raid' ? raidRulesHTML(b) : ''}${bonusRulesHTML(b)}
      ${(js => `<p class="qbt-joined"><b>${H('qb.tc.joinedN', { n: js.length, m: nicks().length })}</b>${b.mode === 'team' ? '' : ` <span class="muted">${js.map(esc).join('、')}</span>`}</p>`)(joinedNicks(b))}
      ${qbPyLessons(b.lessons).length ? (js => `<p class="qbt-pyready ${js && pyReadyN(b) >= js ? 'all' : ''}">🐍 ${H('qb.tc.pyReady', { n: pyReadyN(b), m: js })} <small class="muted">${H('qb.tc.pyReadySub')}</small></p>`)(joinedNicks(b).length) : ''}
      ${qrHTML(C.S.klass)}
      ${b.mode === 'team' ? teamsHTML(b) : ''}${b.mode === 'team' && b.split === 'skill' ? `<p class="muted small">${H('qb.tc.splitNote')}</p>` : ''}
      <div class="row-btns"><button class="btn btn-primary btn-lg" data-qbt-do="start" ${joinedNicks(b).length || b.tplay ? '' : 'disabled'}>${I.play}${H('qb.tc.start')}</button>
        ${b.mode === 'team' ? `<button class="btn btn-ghost" data-qbt-do="shuffle">${I.shuffle}${H(b.split === 'skill' ? 'qb.tc.shuffleSkill' : 'qb.tc.shuffle')}</button>` : ''}
        <button class="btn btn-ghost" data-qbt-do="cancel">${I.x}${H('qb.tc.cancel')}</button></div></section>`;
}
/** live: the time, each team's average (or the best students), what was just solved */
function runHTML(b, ph) {
  const res = qbResults(b, C.S.qbAtt || [], C.S.members), left = ph === 'count' ? b.start - nowMs() : b.end - nowMs(), secret = qbHidden(b, nowMs());
  const joined = res.people.length, top = Math.max(1, ...res.teams.map(x => x.avg), ...res.people.slice(0, 1).map(x => x.pts), res.teacher ? res.teacher.pts : 0);
  const tRow = res.teacher && b.mode !== 'raid' ? `<li class="qbt-teacher"><span class="qb-place">🧑‍🏫</span><b class="qbt-nick">${H('qb.teacher')}</b><span class="qbt-bar"><i style="width:${Math.round(res.teacher.pts / top * 100)}%"></i></span><b>${H('qb.pts', { n: res.teacher.pts })}</b></li>` : '';
  const board = b.mode === 'team'
    ? `<ol class="qbt-bars">${res.teams.map((x, i) => `<li style="--tc:${QB_TEAM_COLORS[x.t]}"><span class="qb-place">${places(res.teams, y => y.avg)[i]}</span>${teamTag(x.t)}<span class="qbt-bar"><i style="width:${Math.round(x.avg / top * 100)}%"></i></span><b>${H('qb.avg', { n: x.avg })}</b><small class="muted">${H('qb.members', { n: x.n })}</small></li>`).join('')}${tRow}</ol>`
    : `<ol class="qbt-bars">${res.people.slice(0, 10).map((x, i) => `<li><span class="qb-place">${places(res.people, y => y.pts)[i]}</span><b class="qbt-nick">${esc(x.nick)}</b><span class="qbt-bar"><i style="width:${Math.round(x.pts / top * 100)}%"></i></span><b>${H('qb.pts', { n: x.pts })}</b></li>`).join('')}${tRow}</ol>`;
  const recent = qbFeed(b, C.S.qbAtt || [], realName, null, undefined, qbTeamOf(b, C.S.members)).map(x => `<li>${x.t >= 0 ? `<i class="qb-dot" style="--tc:${QB_TEAM_COLORS[x.t]}"></i>` : ''}${avOf(x.nick)}<b>${esc(x.nick)}</b> ${esc(T('qb.type.' + x.type))} <span class="qb-p">+${x.pts}</span>${x.streak ? ` <span class="qb-streak">${H('qb.feed.streak', { n: x.streak })}</span>` : ''}</li>`).join('');
  return `<section class="card qb-stage run"><div class="qbt-top"><h2>${I.trophy}${H(qbTitleKey(b))}</h2>
        <span class="qbt-time${ph === 'run' && left <= 30000 ? ' low' : ''}" data-ph="${ph}">${I.timer}<b id="qbt-time">${ph === 'count' ? esc(T('qb.tc.startsIn', { n: Math.max(1, Math.ceil(left / 1000)) })) : clock(left)}</b></span>
        <span class="muted">${H('qb.tc.joined', { n: joined })}</span>
        <span class="qbt-ctl">${sndBtn()}<button class="btn btn-ghost btn-sm" data-qbt-do="more" title="${esc(T('qb.tc.more'))}">${I.plus}${H('qb.tc.more')}</button><button class="btn btn-ghost btn-sm" data-qbt-do="full" title="${esc(T('qb.tc.full'))}">${I.expand}${H('qb.tc.full')}</button><button class="btn btn-ghost btn-sm qbt-stop" data-qbt-do="stop">${I.x}${H('qb.tc.stop')}</button></span></div>
      ${b.mode === 'raid' ? `<div id="raid-board">${raidBoardHTML(b, raidNow(b, nowMs()), nowMs())}</div>${raidSkillsHTML(b, nowMs())}`
        : secret ? `<div class="qbt-secret"><b>${H('qb.live.hiddenBig')}</b><p class="muted">${H('qb.tc.hidden')}</p></div>` : `${board}${recent ? `<ul class="qbt-recent">${recent}</ul>` : ''}`}
      ${b.tplay && ph === 'run' ? `<div id="tq-box">${tqHTML(b)}</div>` : ''}
      ${ph === 'run' ? watchHTML(b, res, secret) : ''}</section>`;
}
/* ---------- 参加者の様子 (the teacher's own screen, not the projector): who answers, who is stuck, which kinds go wrong ---------- */
const IDLE_MS = 90000;   // no answer for this long: 手が止まっている
const watchOpen = () => { try { return localStorage.getItem('sqlp.qbWatch') !== '0'; } catch (e) { return true; } };
/** each student's latest move in this battle (an answer, a skip, joining) */
function lastMoves(b) {
  const pre = `qb:${b.id}:`, out = new Map();
  (C.S.qbAtt || []).forEach(a => { if (a && typeof a.problem_id === 'string' && a.problem_id.startsWith(pre)) { const t = Date.parse(a.created_at) || 0; if (t > (out.get(a.user_id) || 0)) out.set(a.user_id, t); } });
  return out;
}
const idleOf = (b, t, now) => now - Math.max(t || 0, b.start || 0) >= IDLE_MS;
const agoText = (b, t, now) => (t && t > (b.start || 0) ? T('qb.tc.ago', { n: Math.max(0, Math.round((now - t) / 1000)) }) : T('qb.tc.notYet'));
const watchHTML = notProj(watchHTML0);
function watchHTML0(b, res, secret) {
  const now = nowMs(), last = lastMoves(b), ans = qbAnswers(Object.assign({}, b, { tplay: false }), C.S.qbAtt || []);
  const byType = Object.fromEntries(QB_TYPES.map(k => [k, { n: 0, ok: 0 }]));
  const seenP = new Set(); ans.forEach(x => { if (x.skip) return; const k = `${x.user}|${x.n}`; if (!seenP.has(k)) { seenP.add(k); byType[x.type].n++; } if (x.ok) byType[x.type].ok++; });
  const runN = new Map(); ans.forEach(x => { if (!x.skip) runN.set(x.user, x.ok ? x.streak : 0); });
  const rows = res.people.map(p => ({ p, t: last.get(p.user) || 0 })).map(x => Object.assign(x, { idle: idleOf(b, x.t, now) }))
    .sort((x, y) => (y.idle - x.idle) || (y.p.pts - x.p.pts) || String(x.p.nick).localeCompare(String(y.p.nick)));
  const idleN = rows.filter(x => x.idle).length;
  const types = QB_TYPES.map(k => { const s = byType[k], r = s.n ? Math.round(s.ok / s.n * 100) : null;
    return `<span class="qbw-type k-${k} ${r !== null && r < 50 && s.n >= 4 ? 'low' : ''}"><b>${H('qb.type.' + k)}</b> ${H('qb.tc.typeN', { n: s.n })}${r === null ? '' : ` · ${H('qb.tc.typeOk', { r })}`}</span>`; }).join('');
  return `<details class="qbt-watch" ${watchOpen() ? 'open' : ''} data-qbt-watch>
    <summary><b>${H('qb.tc.watch')}</b> <span class="muted">${H('qb.tc.joined', { n: rows.length })}</span>${idleN ? ` <span class="qbw-idle-n">${H('qb.tc.idleN', { n: idleN })}</span>` : ''}</summary>
    <div class="qbw-types">${types}</div>
    ${rows.length ? `<ul class="qbw-list">${rows.map(({ p, t, idle }) => `<li class="${idle ? 'idle' : ''}" data-u="${esc(p.user)}" data-t="${t}">
      ${p.t >= 0 ? `<i class="qb-dot" style="--tc:${QB_TEAM_COLORS[p.t]}"></i>` : ''}${avOf(p.nick, 24)}<b class="qbw-nick">${esc(p.nick)}</b>
      <span class="qbw-pts">${secret ? '' : H('qb.pts', { n: p.pts })}</span>
      <span class="qbw-meta"><span class="qbw-ok">${H('qb.tc.okOf', { ok: p.ok, n: p.tried })}</span>${runN.get(p.user) >= 3 ? `<span class="qb-streak">${H('qb.feed.streak', { n: runN.get(p.user) })}</span>` : ''}
      <span class="qbw-ago" data-ago>${esc(agoText(b, t, now))}</span>${idle ? `<span class="qbw-flag">${H('qb.tc.idle')}</span>` : ''}</span></li>`).join('')}</ul>` : `<p class="muted small">${H('qb.tc.watchNone')}</p>`}
    <p class="muted small">${H('qb.tc.watchNote', { n: IDLE_MS / 1000 })}</p></details>`;
}
/** every half second: the "… 秒前" and the stuck flags (no new render) */
function watchPaint(b, now) {
  const sum = document.querySelector('.qbt-watch > summary');
  if (sum) { const n = document.querySelectorAll('.qbw-list li.idle').length; let c = sum.querySelector('.qbw-idle-n'); if (n && !c) { c = document.createElement('span'); c.className = 'qbw-idle-n'; sum.appendChild(c); } if (c) { if (n) c.innerHTML = H('qb.tc.idleN', { n }); else c.remove(); } }
  document.querySelectorAll('.qbw-list li[data-t]').forEach(li => {
    const t = +li.dataset.t || 0, idle = idleOf(b, t, now), ago = li.querySelector('[data-ago]');
    if (ago) ago.textContent = agoText(b, t, now);
    if (idle !== li.classList.contains('idle')) { li.classList.toggle('idle', idle); let f = li.querySelector('.qbw-flag'); if (idle && !f) { f = document.createElement('span'); f.className = 'qbw-flag'; f.innerHTML = H('qb.tc.idle'); (li.querySelector('.qbw-meta') || li).appendChild(f); } else if (!idle && f) f.remove(); }
  });
}
function doneHTML(b) {
  const res = resultsOf(b), byType = Object.fromEntries(QB_TYPES.map(k => [k, 0]));
  qbScores(C.S.qbAtt || [], b.id, qbPtsOf(b)).forEach(s => QB_TYPES.forEach(k => { byType[k] += s.by[k] || 0; }));
  const pts = n => H('qb.pts', { n });
  const teams = b.mode === 'team' ? (() => { const pl = places(res.teams, x => x.avg);
    return `<ol class="qb-teams big">${res.teams.map((x, i) => `<li class="${pl[i] === 1 ? 'win' : ''}" style="--tc:${QB_TEAM_COLORS[x.t]}"><span class="qb-place">${pl[i]}</span><div>
        <b class="qb-tn">${both('qb.team.' + x.t)}</b>${pl[i] === 1 && x.n ? `<span class="tag ok">${H('qb.tc.winner')}</span>` : ''}<span class="qb-avg">${H('qb.avg', { n: x.avg })}</span><small class="muted">${H('qb.members', { n: x.n })} · ${H('qb.tc.sum', { n: x.sum })}</small>
        ${x.mvp ? `<p class="qb-mvp">${I.trophy}${H('qb.mvp')}: <b>${esc(x.mvp)}</b> ${pts(x.members[0].pts)} · ○ ${x.members[0].ok}</p>` : `<p class="muted small">${H('qb.tc.noMvp')}</p>`}
        <p class="qb-ms small">${x.members.map(m => `<span>${esc(m.nick)} ${pts(m.pts)}</span>`).join('')}</p></div></li>`).join('')}</ol>`; })() : '';
  const pl = places(res.people, x => x.pts);
  const people = `<h3 class="qb-h3">${H('qb.tc.people')}</h3><table class="wtable qbt-people"><thead><tr><th>#</th><th>${H('class.nickname')}</th>${b.mode === 'team' ? `<th>${H('qb.tc.teamCol')}</th>` : ''}<th class="n">${H('qb.score')}</th>${QB_TYPES.map(k => `<th class="n">${H('qb.type.' + k)}</th>`).join('')}<th class="n">${H('qb.tc.tried')}</th></tr></thead>
      <tbody>${res.people.map((x, i) => `<tr><td>${pl[i]}</td><td><b>${esc(x.nick)}</b></td>${b.mode === 'team' ? `<td>${x.t >= 0 ? teamTag(x.t) : '—'}</td>` : ''}<td class="n"><b>${x.pts}</b></td>${QB_TYPES.map(k => `<td class="n">${x.by[k] || 0}</td>`).join('')}<td class="n">${x.tried}</td></tr>`).join('') || `<tr><td colspan="9" class="res-empty">${H('qb.tc.nobody')}</td></tr>`}</tbody></table>
      <p class="muted small">${H('qb.tc.byType')}: ${QB_TYPES.map(k => `${esc(T('qb.type.' + k))} ${byType[k]}`).join(' · ')}</p>`;
  const shown = b.result && JSON.stringify(b.result.people) === JSON.stringify(qbPublish(res).people);
  const raid = b.mode === 'raid' ? raidEndHTML(b, (b.result && b.result.raid) || raidPublish(raidNow(b, b.end || nowMs()))) : '';
  return `<section class="card qb-stage done"><div class="qbt-top"><h2>${I.trophy}${H('qb.result')}</h2><span class="tag">${H(b.mode === 'team' ? 'qb.tc.teamN' : b.mode === 'raid' ? 'raid.tc.mode' : 'qb.tc.solo', { n: b.teams })}</span>${sndBtn()}</div>
      ${raid}${res.teacher ? `<p class="qbt-tres">🧑‍🏫 ${H('qb.teacherRes', { n: res.teacher.pts, k: res.teacher.ok })}</p>` : ''}${teams}${people}
      <div class="row-btns">${shown ? `<span class="tag ok">${I.check}${H('qb.tc.shown')}</span>` : `<button class="btn btn-primary" data-qbt-do="publish">${I.present}${H('qb.tc.publish')}</button>`}
        <button class="btn btn-ghost" data-qbt-do="full">${I.expand}${H('qb.tc.full')}</button><button class="btn btn-ghost" data-qbt-do="again">${I.repeat}${H('qb.tc.again')}</button><button class="btn btn-ghost" data-qbt-do="clear">${I.trash}${H('qb.tc.clear')}</button></div></section>${stumbleHTML(b)}${statsHTML(C.S.klass)}`;
}
/* ---------- 振り返り: what the class stumbled on (the worst three lessons), an example to explain on the projector ---------- */
let ST = { bid: null, sel: 0, ex: 0, wrong: false, model: false };
const unRuby = s => String(s).replace(/\{([^|}]+)\|[^}]+\}/g, '$1');
const lessonName = (k, lg) => (PD_BY_KEY[k] ? `🐍 Python ${PD_BY_KEY[k].no} · ${unRuby(t('pd.t.' + k, lg))}` : unRuby(t('L.' + k + '.title', lg)));
const bothText = f => (BI && sec() ? `${esc(f(L()))} <small class="bi2i" lang="${htmlLang(sec())}">${esc(f(sec()))}</small>` : esc(f(L())));
const nickOf = uid => { const m = (C.S.members || []).find(x => x.user_id === uid); return m ? m.nickname : ''; };
function stumbleHTML(b) {
  if (ST.bid !== b.id) ST = { bid: b.id, sel: 0, ex: 0, wrong: false, model: false };
  const list = qbStumbles(b, C.S.qbAtt || []);
  const head = `<h2>${I.target}${H('qb.st.title')}</h2>`;
  if (!list.length) return `<section class="card qb-stumble">${head}<p class="muted">${H('qb.st.none')}</p></section>`;
  const sel = Math.min(ST.sel, list.length - 1), g = list[sel], i = ST.ex % g.ex.length, ex = g.ex[i], nick = nickOf(ex.user);
  const p = nick ? qbProblemAgain(C.S.engine, b, g.lesson, ex.type, `${b.id}|${nick}`, ex.n) : null;
  const py = !!(p && p.py), hl = py ? highlightPy : highlightSQL, text = lg => (py ? pyDescHTML(p, lg) : problemHTML(p, lg));
  const tabs = `<div class="seg qb-st-tabs">${list.map((x, k) => `<button type="button" class="seg-b ${k === sel ? 'on' : ''}" data-qbt-do="stSel" data-i="${k}" aria-pressed="${k === sel}"><b>${k + 1}</b> ${bothText(lg => lessonName(x.lesson, lg))} <small>${H('qb.st.rate', { m: x.miss, n: x.tried })}</small></button>`).join('')}</div>`;
  const panel = !p ? '' : `<div class="qb-st-panel"><div class="qb-st-top"><span class="qb-kind k-${ex.type}">${H('qb.type.' + ex.type)}</span><span class="muted small">${H('qb.st.ex', { i: i + 1, n: g.ex.length })}</span></div>
      <p class="prob-text qb-st-q">${text(L())}</p>${BI && sec() ? `<p class="prob-text qb-st-q bi2" lang="${htmlLang(sec())}">${text(sec())}</p>` : ''}
      ${ST.wrong && ex.sql ? `<div class="qb-rv-lbl">${H('qb.st.wrong')}</div><pre class="sql qb-rv-code bad">${hl(ex.sql)}</pre>` : ''}${ST.wrong && !ex.sql ? `<p class="muted small">${H('qb.st.skipped')}</p>` : ''}
      ${ST.model ? `<div class="qb-rv-lbl">${H('qb.rv.model')}</div><pre class="sql qb-rv-code ok">${hl(py ? p.code : p.sql)}</pre>` : ''}
      <div class="row-btns"><button type="button" class="btn btn-ghost" data-qbt-do="stWrong" aria-pressed="${ST.wrong}">${H(ST.wrong ? 'qb.st.hideWrong' : 'qb.st.showWrong')}</button>
        <button type="button" class="btn btn-primary" data-qbt-do="stModel" aria-pressed="${ST.model}">${H(ST.model ? 'qb.st.hideModel' : 'qb.st.showModel')}</button>
        ${g.ex.length > 1 ? `<button type="button" class="btn btn-ghost" data-qbt-do="stNext">${H('qb.st.next')}${I.next}</button>` : ''}</div></div>`;
  return `<section class="card qb-stumble">${head}<p class="muted small">${H('qb.st.lead')}</p>${tabs}${panel}</section>`;
}

/** what a new battle takes from the class's tuning: its points, and (ボス戦) the boss's rate for the level */
function tuned(c, level) {
  const x = tuneOf(c), o = {};
  if (x.pts) o.pts = qbPtsOf({ pts: x.pts });
  if (x.chMul && typeof x.chMul === 'object') o.chMul = qbBonusOf({ chMul: x.chMul }).chMul;
  if (x.speedRef && typeof x.speedRef === 'object') o.speedRef = qbBonusOf({ speedRef: x.speedRef }).ref;
  if (level && Number.isFinite(x.rate)) o.rate = raidTunedRate(x.rate, level);
  return o;
}
/* ---------- 記録と調整: the records of the battles, the fair points and the bosses' HP ---------- */
let statsOpen = false;
const sec1 = ms => (ms == null ? '—' : (ms / 1000).toFixed(1) + T('qs.s'));
const pc = x => (x == null ? '—' : Math.round(x * 100) + '%');
const statsHTML = notProj(statsHTML0);
function statsHTML0(c) {
  const rows = C.S.qbAtt || [], tune = tuneOf(c), cur = qbPtsOf(tune), st = qbStats(rows, cur), sug = qbSuggestPts(st), rs = raidStats(histOf(c), rows, C.S.members);
  const bo = qbBonusOf(tuned(c)), muls = bo.chMul, refs = bo.ref;
  const chs = Object.keys(st.byCh).sort((a, b) => LESSONS.findIndex(l => l.ch === a) - LESSONS.findIndex(l => l.ch === b));
  const body = !st.problems ? `<p class="muted">${H('qs.none')}</p>` : `
    <p class="muted small">${H('qs.lead', { b: st.battles, n: st.problems })}</p>
    <h3 class="qb-h3">${H('qs.byType')}</h3>
    <div class="table-wrap"><table class="wtable qs-tbl"><thead><tr><th>${H('qs.kind')}</th><th class="n">${H('qs.pts')}</th><th class="n">${H('qs.n')}</th><th class="n">${H('qs.rate')}</th><th class="n">${H('qs.med')}</th><th class="n">${H('qs.skip')}</th><th class="n" title="${esc(T('qs.costTip'))}">${H('qs.cost')}</th><th class="n" title="${esc(T('qs.ppmTip'))}">${H('qs.ppm')}</th><th class="n">${H('qs.suggest')}</th></tr></thead>
      <tbody>${QB_TYPES.map(t => { const x = st.byType[t];
        return `<tr><th>${H('qb.type.' + t)}</th><td class="n"><input type="number" min="1" max="200" step="5" value="${cur[t]}" data-qbt-pt="${t}" aria-label="${esc(T('qb.type.' + t))}"></td><td class="n">${x.n}</td><td class="n">${pc(x.rate)}</td><td class="n">${sec1(x.med)}</td><td class="n">${pc(x.n ? x.skip / x.n : null)}</td><td class="n">${sec1(x.cost)}</td><td class="n"><b>${x.ppm == null ? '—' : x.ppm}</b></td>
          <td class="n">${x.suggest ? `<b class="${x.suggest > cur[t] ? 'qs-up' : x.suggest < cur[t] ? 'qs-down' : ''}">${x.suggest}</b>` : `<small class="muted">${H('qs.few', { n: QS_MIN })}</small>`}</td></tr>`; }).join('')}</tbody></table></div>
    <p class="muted small">${H('qs.how')}</p>
    <div class="row-btns">${sug ? `<button class="btn btn-primary" data-qbt-do="tunePts">${H('qs.useSuggest')}</button>` : `<span class="muted small">${H('qs.notYet', { n: QS_MIN })}</span>`}
      <button class="btn btn-ghost" data-qbt-do="tunePtsSave">${H('qs.saveOwn')}</button>${tune.pts ? `<button class="btn btn-ghost" data-qbt-do="tunePtsReset">${H('qs.reset')}</button>` : ''}</div>
    ${chs.length ? `<h3 class="qb-h3">${H('qs.byCh')}</h3><div class="table-wrap"><table class="wtable qs-tbl"><thead><tr><th></th>${QB_TYPES.map(t => `<th class="n">${H('qb.type.' + t)}</th>`).join('')}<th class="n">${H('qs.all')}</th><th class="n">${H('qs.mul')}</th><th class="n">${H('qs.suggest')}</th></tr></thead>
      <tbody>${chs.map(ch => `<tr><th>${esc(T('ch.' + ch).replace(/\{([^|}]+)\|[^}]+\}/g, '$1'))}</th>${[...QB_TYPES, 'all'].map(t => { const x = st.byCh[ch][t]; return `<td class="n">${x.n ? `${sec1(x.med)} <small class="muted">${pc(x.rate)}</small>` : '—'}</td>`; }).join('')}
        <td class="n">×<input type="number" min="0.5" max="3" step="0.1" value="${muls[ch]}" data-qbt-mul="${ch}"></td><td class="n">${st.byCh[ch].mulSuggest ? `<b>×${st.byCh[ch].mulSuggest}</b>` : `<small class="muted">${H('qs.few', { n: QS_MIN })}</small>`}</td></tr>`).join('')}</tbody></table></div>
      <p class="muted small">${H('qs.chNote')} ${H('qs.mulHow')}</p><p class="small qs-tiernote">⚠ ${H('qs.tierNote')}</p>
      <div class="row-btns">${chs.some(ch => st.byCh[ch].mulSuggest) ? `<button class="btn btn-primary" data-qbt-do="tuneMul">${H('qs.useMul')}</button>` : ''}<button class="btn btn-ghost" data-qbt-do="tuneMulSave">${H('qs.saveMul')}</button>${tune.chMul ? `<button class="btn btn-ghost" data-qbt-do="tuneMulReset">${H('qs.reset')}</button>` : ''}</div>` : ''}
    <h3 class="qb-h3">${H('qs.speedRef')}</h3>
    <p class="small">${QB_TYPES.map(t => `${H('qb.type.' + t)} <b>${sec1(refs[t])}</b>${st.byType[t].refSuggest ? ` <small class="muted">(${H('qs.recorded')} ${sec1(st.byType[t].refSuggest)})</small>` : ''}`).join(' · ')}</p>
    <p class="muted small">${H('qs.speedHow')}</p>
    <div class="row-btns">${QB_TYPES.some(t => st.byType[t].refSuggest) ? `<button class="btn btn-primary" data-qbt-do="tuneRef">${H('qs.useRef')}</button>` : ''}${tune.speedRef ? `<button class="btn btn-ghost" data-qbt-do="tuneRefReset">${H('qs.reset')}</button>` : ''}</div>`;
  const raid = !rs.list.length ? '' : `<h3 class="qb-h3">${H('qs.raids')}</h3><div class="table-wrap"><table class="wtable qs-tbl"><thead><tr><th>${H('qs.when')}</th><th>${H('raid.tc.boss')}</th><th class="n">${H('qs.people')}</th><th>${H('qs.result')}</th><th class="n">${H('qs.used')}</th><th class="n">${H('qs.hpLeft')}</th><th class="n">${H('raid.party')}</th><th class="n" title="${esc(T('qs.paceTip'))}">${H('qs.pace')}</th><th class="n">${H('qs.rateCol')}</th></tr></thead>
      <tbody>${rs.list.slice().reverse().map(r => `<tr><td>${esc(new Date(r.at).toLocaleString(L() === 'my' ? 'en' : L() === 'easy' ? 'ja' : L(), { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }))}</td><td>${H('raid.boss.' + (r.boss === 'teacher' ? 'teacher' : 'cpu'))} <small class="muted">${H('raid.lv.' + r.level)}</small></td><td class="n">${r.n}</td>
        <td>${r.win ? `<span class="tag ok">${H('qs.win')}</span>` : `<span class="tag">${H(r.why === 'party' ? 'qs.losePt' : 'qs.loseTime')}</span>`}</td><td class="n">${pc(r.used)}</td><td class="n">${pc(r.hpLeft)}</td><td class="n">${r.party}</td><td class="n"><b>${r.pace}</b></td><td class="n">${r.rate}</td></tr>`).join('')}</tbody></table></div>
    ${rs.suggest ? `<p>${H('qs.rateNow', { r: Number.isFinite(tune.rate) ? tune.rate : rs.suggest.std })} → ${H('qs.rateSuggest', { r: rs.suggest.rate, p: rs.suggest.pace, n: rs.suggest.from })}</p>
      <div class="row-btns"><button class="btn btn-primary" data-qbt-do="tuneRate">${H('qs.useRate')}</button>${Number.isFinite(tune.rate) ? `<button class="btn btn-ghost" data-qbt-do="tuneRateReset">${H('qs.reset')}</button>` : ''}</div>
      <p class="muted small">${H('qs.rateHow')}</p>` : ''}`;
  return `<details class="card qs-card" ${statsOpen ? 'open' : ''} data-qs><summary><h2>${I.chart || ''}${H('qs.title')}</h2><span class="muted small">${H('qs.sub')}</span></summary>
    ${body}${raid}
    <div class="row-btns qs-foot"><button class="btn btn-ghost" data-qbt-do="csv" ${st.problems ? '' : 'disabled'}>${I.download || ''}${H('qs.csv')}</button></div></details>`;
}
function saveTune(patch, msg) {
  const c = C.S.klass; if (!c) return;
  const x = Object.assign({}, tuneOf(c), patch, { at: Date.now() });
  Object.keys(x).forEach(k => { if (x[k] === null) delete x[k]; });
  const tasks = Object.assign({}, c.tasks || {}, { qbTune: x });
  c.tasks = tasks; C.refreshTab();
  backend.updateClass(c.id, { tasks }).then(k => { if (C.S.klass && k && k.id === c.id) C.S.klass.tasks = k.tasks; if (msg) C.toast(T(msg)); }, () => C.toast(T('class.netError')));
}
function downloadCsv() {
  const c = C.S.klass, csv = qbCsv(C.S.qbAtt || [], C.S.members, histOf(c), ch => T('ch.' + ch).replace(/\{([^|}]+)\|[^}]+\}/g, '$1'));
  const a = document.createElement('a'), url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.href = url; a.download = `battle-records-${String(c.name || c.code || 'class').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 40)}.csv`;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** the end of a ボス戦 (also on the students' result page) */
export function raidEndHTML(b, r) {
  return `<div class="raid-end ${r.win ? 'won' : 'lost'}">${raidSVG(b, 120, esc(bossName(b)))}<div>
      <p class="raid-end-h">${H(r.win ? 'raid.end.win' : 'raid.end.lose', { b: bossNm(b) })}</p>
      <p class="muted">${H(r.win ? 'raid.won' : r.why === 'party' ? 'raid.lostParty' : 'raid.lostTime')}</p>
      <p class="small">${H('raid.end.stats', { d: r.dmg, m: r.max, p: r.party, n: r.n })}</p>
      ${Array.isArray(r.mins) && r.mins.length ? `<p class="raid-mins small">${H('raid.minsBeaten')} ${r.mins.map(id => monSVG(id, 36, { label: esc(T(monKey(id))) })).join('')}</p>` : ''}
      ${r.win && r.lastHit ? `<p class="qb-mvp">${I.trophy}${H('raid.lastHit')}: <b>${esc(who(r.lastHit))}</b></p>` : ''}</div></div>`;
}

/* ---------- the teacher's buttons ---------- */
function act(what, el) {
  const c = C.S.klass; if (!c) return;
  sfxUnlock();
  if (what === 'sound') { sfxSet(!sfxOn()); if (sfxOn()) { sfxUnlock(); sfx('ding'); } C.refreshTab(); return; }
  if (/^tq/.test(what)) { tqAct(what, el); return; }
  if (/^st[A-Z]/.test(what)) {   // 振り返り: another lesson, the next example, show the wrong answer or the model answer
    if (what === 'stSel') Object.assign(ST, { sel: +el.dataset.i || 0, ex: 0, wrong: false, model: false });
    else if (what === 'stNext') Object.assign(ST, { ex: ST.ex + 1, wrong: false, model: false });
    else if (what === 'stWrong') ST.wrong = !ST.wrong;
    else if (what === 'stModel') ST.model = !ST.model;
    C.refreshTab(); return;
  }
  if (what === 'csv') { downloadCsv(); return; }
  if (what === 'tunePts') { const sug = qbSuggestPts(qbStats(C.S.qbAtt || [], qbPtsOf(tuneOf(c)))); if (sug) saveTune({ pts: sug }, 'qs.saved'); return; }
  if (what === 'tunePtsSave') {
    const pts = Object.fromEntries(QB_TYPES.map(k => { const el = document.querySelector(`[data-qbt-pt="${k}"]`); return [k, Math.max(1, Math.min(200, Math.round(+(el && el.value) || QB_PTS[k])))]; }));
    saveTune({ pts }, 'qs.saved'); return;
  }
  if (what === 'tunePtsReset') { saveTune({ pts: null }, 'qs.resetDone'); return; }
  if (what === 'tuneMul' || what === 'tuneMulSave') {
    const st = qbStats(C.S.qbAtt || [], qbPtsOf(tuneOf(c))), cur = qbBonusOf(tuned(c)).chMul;
    const chMul = Object.fromEntries(Object.keys(QB_CH_MUL).map(ch => { const el = document.querySelector(`[data-qbt-mul="${ch}"]`);
      const v = what === 'tuneMul' ? ((st.byCh[ch] || {}).mulSuggest || cur[ch]) : +(el && el.value); return [ch, Number.isFinite(v) && v ? Math.min(3, Math.max(0.5, Math.round(v * 10) / 10)) : cur[ch]]; }));
    saveTune({ chMul }, 'qs.saved'); return;
  }
  if (what === 'tuneMulReset') { saveTune({ chMul: null }, 'qs.resetDone'); return; }
  if (what === 'tuneRef') { const st = qbStats(C.S.qbAtt || [], qbPtsOf(tuneOf(c))), cur = qbBonusOf(tuned(c)).ref; saveTune({ speedRef: Object.fromEntries(QB_TYPES.map(t => [t, st.byType[t].refSuggest || cur[t]])) }, 'qs.saved'); return; }
  if (what === 'tuneRefReset') { saveTune({ speedRef: null }, 'qs.resetDone'); return; }
  if (what === 'tuneRate') { const r = raidStats(histOf(c), C.S.qbAtt || [], C.S.members).suggest; if (r) saveTune({ rate: r.rate }, 'qs.saved'); return; }
  if (what === 'tuneRateReset') { saveTune({ rate: null }, 'qs.resetDone'); return; }
  if (what === 'full') { const el = document.getElementById('tab-body'); if (document.fullscreenElement) document.exitFullscreen(); else if (el && el.requestFullscreen) el.requestFullscreen().catch(() => {}); return; }
  const b = qbOf(c), d = draft(c);
  if (what === 'make') {
    const lessons = chosenOf(d);
    if (!lessons.length || !nicks().length) return;
    const id = d.nid || qbNewId(); d.nid = qbNewId(); keepDraft(c, d);   // the id the おまかせ preview used: the same boss comes
    put(Object.assign({ id, mode: d.mode, teams: d.mode === 'team' ? d.teams : 0, split: d.mode === 'team' ? d.split : undefined, sec: d.sec, lessons, hideLast: d.mode !== 'raid' && d.live === 'last', state: 'ready', start: 0, end: 0, assign: {}, result: null, tier: 1, pal: 1, sk: d.sk === 'off' ? 0 : 1 },
      d.tplay === 'on' ? { tplay: true, tp: [] } : {}, { bonus: d.bonus },
      d.mode === 'raid' ? { boss: d.boss, level: d.level, acts: [], skin: d.skin === 'auto' ? raidAutoSkin(d.boss, lessons, id) : d.skin, balance: d.balance, gim: d.gim !== 'off' } : {}, tuned(c, d.mode === 'raid' ? d.level : null)));
    return;
  }
  if (!b) return;
  if (what === 'skill') {   // the teacher boss's move
    const k = el && el.dataset.k, now = nowMs(), st = raidNow(b, now);
    if (b.mode !== 'raid' || b.boss !== 'teacher' || qbPhase(b) !== 'run' || !RAID_SKILLS[k] || !raidSkillKeys(b).includes(k) || !skillOk(b, k, now, st.rage) || st.out) return;
    const act = { k, at: now };
    if (RAID_TYPED_SKILLS.includes(k)) { if (!QB_TYPES.includes(el.dataset.v)) return; act.v = el.dataset.v; }
    if (k === 'hero') {   // ヒーロー指名: one of the students in the fight, at random (not one who chose 匿名)
      const c = C.S.klass, anonAll = c && c.tasks && c.tasks.anonRank === true;
      const pool = joinedNicks(b).filter(nm => { const m = (C.S.members || []).find(x => x.nickname === nm); return m && !m.anon && !anonAll; });
      if (!pool.length) { C.toast(T('raid.tc.noHero')); return; }
      act.v = pool[Math.floor(Math.random() * pool.length)];
    }
    if (k === 'summon' && st.minion) { C.toast(T('raid.tc.minionThere')); return; }
    put(Object.assign({}, b, { acts: [...(b.acts || []), act].slice(-200) }));
    sfx({ atk: 'skAtk', heal: 'heal', guard: 'guard', big: 'charge', weak: 'weak', seal: 'seal', summon: 'summon', hero: 'hero' }[k]);
    return;
  }
  if (what === 'shuffle') put(Object.assign({}, b, { assign: qbAssign(joinedNicks(b), b.teams, qbNewId(), {}, skillsOf(b)) }));
  else if (what === 'start') { const start = nowMs() + 4000; sent = { sig: '', at: 0 }; put(Object.assign({}, b, { state: 'run', start, end: start + b.sec * 1000, lastFrom: start + b.sec * 1000 - QB_LAST_MS }, b.mode === 'raid' ? Object.assign({ n: joinedNicks(b).length, acts: [] }, b.balance === 'fixed' ? {} : { auto: raidAbil(b, qbDpm(C.S.qbAtt || [], histOf(c)), C.S.members || []) }) : {})).then(() => ensureTick()); }
  else if (what === 'more') {   // one more minute: the new last minute is ×2, and the one that was keeps its ×2 (lastWas: no points are taken back)
    const end = Math.max(b.end, nowMs()) + 60000, was = (Array.isArray(b.lastWas) ? b.lastWas : []).concat(Number.isFinite(b.lastFrom) && nowMs() > b.lastFrom ? [b.lastFrom] : []).slice(-10);
    put(Object.assign({}, b, { end, lastFrom: end - QB_LAST_MS, lastWas: was }));
  }
  else if (what === 'stop') { if (confirm(T('qb.tc.stopConfirm'))) { const now = nowMs(); put(Object.assign({}, b, { end: now })); setTimeout(() => { const x = qbOf(C.S.klass); if (x && x.id === b.id && x.state === 'run' && finishing !== b.id) { finishing = b.id; finish(x); } }, 3000); } }
  else if (what === 'publish') { const x = Object.assign({}, b, { state: 'done', result: publishOf(b) }); put(x, { qbHist: qbHistAdd(histOf(c), x) }); }
  else if (what === 'again') { keepDraft(c, Object.assign(d, { mode: b.mode, teams: b.teams || d.teams, split: b.split === 'random' ? 'random' : d.split, sec: b.sec, lang: qbLangOf(b.lessons), lessons: qbLessons(b.lessons).length ? qbLessons(b.lessons) : d.lessons, pyLessons: qbPyLessons(b.lessons).length ? qbPyLessons(b.lessons) : d.pyLessons, live: b.hideLast ? 'last' : 'show' }, b.mode === 'raid' ? { boss: b.boss, level: raidLevel(b) } : {})); const id = qbNewId(); put(Object.assign({ id, mode: b.mode, teams: b.teams, sec: b.sec, lessons: b.lessons, hideLast: !!b.hideLast, state: 'ready', start: 0, end: 0, assign: {}, result: null, tier: 1, pal: 1, sk: b.sk ? 1 : 0 },
      b.tplay ? { tplay: true, tp: [] } : {}, b.bonus ? { bonus: b.bonus } : {}, b.mode === 'raid' ? { boss: b.boss, level: raidLevel(b), acts: [], skin: d.skin === 'auto' ? raidAutoSkin(b.boss, b.lessons, id) : d.skin, balance: d.balance, gim: d.gim !== 'off' } : {}, tuned(c, b.mode === 'raid' ? raidLevel(b) : null))); }
  else if (what === 'cancel' || what === 'clear') { if (confirm(T(what === 'cancel' ? 'qb.tc.cancelConfirm' : 'qb.tc.clearConfirm'))) put(null); }
}
if (typeof document !== 'undefined') {
  document.addEventListener('click', e => {
    const el = e.target.closest && e.target.closest('[data-qbt-do], [data-qbt-set]'); if (!el || !C || !C.S.klass) return;
    if (el.dataset.qbtDo) { act(el.dataset.qbtDo, el); return; }
    const c = C.S.klass, d = draft(c), k = el.dataset.qbtSet, v = el.dataset.v;
    if (k === 'mode') d.mode = ['solo', 'raid'].includes(v) ? v : 'team';
    else if (k === 'tplay') d.tplay = v === 'on' ? 'on' : 'off';
    else if (k === 'boss') { d.boss = RAID_BOSSES.includes(v) ? v : 'cpu'; d.skin = 'auto'; }
    else if (k === 'balance') d.balance = v === 'fixed' ? 'fixed' : 'auto';
    else if (k === 'gim') d.gim = v === 'off' ? 'off' : 'on';
    else if (k === 'sk') d.sk = v === 'off' ? 'off' : 'on';   // 戦い方とチームの技 (ADR 0028)
    else if (k === 'level') d.level = RAID_LEVELS.includes(v) ? v : 'normal';
    else if (k === 'teams') d.teams = parseInt(v, 10);
    else if (k === 'sec') d.sec = parseInt(v, 10);
    else if (k === 'live') d.live = v === 'last' ? 'last' : 'show';
    else if (k === 'split') d.split = v === 'random' ? 'random' : 'skill';
    else if (k === 'lang') d.lang = QB_LANGS.includes(v) ? v : 'sql';
    else if (k === 'bonus' && QB_BONUS_KEYS.includes(v)) { d.bonus[v] = !d.bonus[v]; saveTune({ bonus: d.bonus }, null); }
    keepDraft(c, d); C.refreshTab();
  });
  document.addEventListener('change', e => {   // the boss's look (ボス戦)
    if (!(e.target && e.target.matches && e.target.matches('[data-qbt-skin]')) || !C || !C.S.klass) return;
    const c = C.S.klass, d = draft(c); d.skin = e.target.value; keepDraft(c, d); C.refreshTab();
  });
  document.addEventListener('change', e => {   // 投影で2言語: this device's choice
    if (!(e.target && e.target.matches && e.target.matches('[data-qbt-sec]'))) return;
    const v = e.target.value; try { if (v) localStorage.setItem(SEC_KEY, v); else localStorage.removeItem(SEC_KEY); } catch (er) { /* private mode */ }
    (v ? loadLang(v) : Promise.resolve()).then(() => C.refreshTab()).catch(() => {});
  });
  document.addEventListener('input', e => { if (e.target && e.target.matches && e.target.matches('[data-tq-sql]') && TQ) TQ.sql = e.target.value; });
  document.addEventListener('toggle', e => { if (e.target && e.target.matches && e.target.matches('[data-qs]')) statsOpen = e.target.open; }, true);
  document.addEventListener('toggle', e => { if (e.target && e.target.matches && e.target.matches('[data-qbt-watch]')) { try { localStorage.setItem('sqlp.qbWatch', e.target.open ? '1' : '0'); } catch (x) { /* private mode */ } } }, true);
  document.addEventListener('lpchange', e => {
    if (!C || !C.S.klass || e.detail.id !== 'qb') return;
    const c = C.S.klass, d = draft(c);
    if (d.lang !== 'py') d.lessons = qbLessons(e.detail.keys);
    if (d.lang !== 'sql') d.pyLessons = qbPyLessons(e.detail.keys);
    keepDraft(c, d);
    const b = document.querySelector('[data-qbt-do="make"]'); if (b) b.disabled = !chosenOf(d).length || !nicks().length;
  });
}
