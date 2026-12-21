/* =========================================================
 * backend.js — Supabase connection (optional)
 * If config.js has no URL/key, everything still works locally;
 * only class features (joining, live dashboard) are unavailable.
 * ========================================================= */
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../config.js';
import { Store } from './store.js';

export const enabled = !!(SUPABASE_URL && SUPABASE_ANON_KEY);
let clientPromise = null;
export function client() {
  if (!enabled) return Promise.reject(new Error('backend_disabled'));
  if (!clientPromise) {
    clientPromise = import('../vendor/supabase.js').then(({ createClient }) =>
      createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'sqln.auth' } }));
  }
  return clientPromise;
}
function check({ data, error }) { if (error) { const e = new Error(error.message || 'error'); e.code = error.code; e.details = error; throw e; } return data; }

/* ---------- students ---------- */
async function ensureSession(sb) {
  const { data } = await sb.auth.getSession();
  if (data.session) return data.session;
  return check(await sb.auth.signInAnonymously()).session;
}
const missingFn = e => e.code === 'PGRST202' || /could not find the function|schema cache/i.test(e.message || '');
const KNOWN = ['class_not_found', 'class_closed', 'nickname_taken', 'bad_pin', 'not_member', 'other_student'];
const known = e => { const k = KNOWN.find(x => (e.message || '').includes(x)); if (k) e.message = k; return e; };
/**
 * Join with a nickname and a 4-digit number (the number lets the student go on from another device).
 * → { klass, pinSet }. Errors: 'class_not_found', 'class_closed', 'nickname_taken', 'bad_pin', 'anon_disabled'
 * A database without the new functions (schema.sql not run again) still joins, without a number.
 */
export async function joinClass(code, nickname, pin) {
  const sb = await client();
  try { await ensureSession(sb); } catch (e) { const err = new Error('anon_disabled'); err.cause = e; throw err; }
  try { return { klass: check(await sb.rpc('join_class', { p_code: code, p_nickname: nickname, p_pin: pin })), pinSet: true }; }
  catch (e) {
    if (!missingFn(e)) throw known(e);
    try { return { klass: check(await sb.rpc('join_class', { p_code: code, p_nickname: nickname })), pinSet: false }; } catch (e2) { throw known(e2); }
  }
}
/** this device becomes a new student (a shared PC: the student who used it before keeps their membership and record) */
export async function freshIdentity() {
  const sb = await client();
  try { await sb.auth.signOut(); } catch (e) { /* already out */ }
  return check(await sb.auth.signInAnonymously()).session;
}
/** go on as a student who joined on another device. → class row; errors 'pin_wrong' (e.left), 'pin_locked' (e.minutes), 'no_pin', 'not_found', 'class_not_found', 'pin_missing' */
export async function resumeMember(code, nickname, pin) {
  const sb = await client();
  try { await ensureSession(sb); } catch (e) { const err = new Error('anon_disabled'); err.cause = e; throw err; }
  let r;
  try { r = check(await sb.rpc('resume_member', { p_code: code, p_nickname: nickname, p_pin: pin })); }
  catch (e) { if (missingFn(e)) e.message = 'pin_missing'; throw e; }
  if (r && r.ok) return r.class;
  const err = new Error((r && r.error) || 'error'); err.left = r && r.left; err.minutes = r && r.minutes; throw err;
}
export async function setMyPin(classId, pin) { const sb = await client(); try { return check(await sb.rpc('set_my_pin', { p_class: classId, p_pin: pin })); } catch (e) { if (missingFn(e)) e.message = 'pin_missing'; throw known(e); } }
/** true / false; null when the database does not know numbers yet */
export async function myPinSet(classId) { const sb = await client(); try { return check(await sb.rpc('my_pin_set', { p_class: classId })); } catch (e) { if (missingFn(e)) return null; throw e; } }
/** teacher: [{user_id, has_pin, locked}] (empty when the database does not know numbers yet) */
export async function pinStatus(classId) { const sb = await client(); try { return check(await sb.rpc('pin_status', { p_class: classId })); } catch (e) { if (missingFn(e)) return []; throw e; } }
export async function teacherSetPin(classId, userId, pin) { const sb = await client(); try { return check(await sb.rpc('teacher_set_pin', { p_class: classId, p_user: userId, p_pin: pin })); } catch (e) { if (missingFn(e)) e.message = 'pin_missing'; throw known(e); } }
/** the student's own answers in a class (to bring back the record on this device) */
export async function myAttempts(classId) {
  const sb = await client();
  const { data } = await sb.auth.getSession();
  if (!data.session) return [];
  return check(await sb.from('attempts').select('problem_id, lesson, stage, ok, sql, created_at').eq('class_id', classId).eq('user_id', data.session.user.id).order('id'));
}
/** the student's own HackerRank / paiza rows in the class log (hr:, hrm:, pz:): asked apart, so a long class log cannot cut them off */
/** this student's quiz battles in the class log: taking part (qb:<id>:join) and the outcomes seen (qb:<id>:res) */
export async function myBattleRows(classId) {
  const sb = await client();
  const { data } = await sb.auth.getSession();
  if (!data.session) return [];
  const q = pat => sb.from('attempts').select('problem_id, ok, reason, created_at').eq('class_id', classId).eq('user_id', data.session.user.id).like('problem_id', pat).order('id');
  const [a, b] = await Promise.all([q('qb:%:join'), q('qb:%:res')]); return [...check(a), ...check(b)];
}
export async function myQuestRows(classId) {
  const sb = await client();
  const { data } = await sb.auth.getSession();
  if (!data.session) return [];
  const q = pat => sb.from('attempts').select('problem_id, ok, sql, created_at').eq('class_id', classId).eq('user_id', data.session.user.id).like('problem_id', pat).order('id');
  const [a, b] = await Promise.all([q('hr%'), q('pz:%')]);
  return [...check(a), ...check(b)];
}
/** the student's own records of the class's sent items (as:<id>:start|done): a test started on another device counts */
export async function myAsgRows(classId) {
  const sb = await client();
  const { data } = await sb.auth.getSession();
  if (!data.session) return [];
  return check(await sb.from('attempts').select('problem_id, reason, sql, created_at').eq('class_id', classId).eq('user_id', data.session.user.id).like('problem_id', 'as:%').order('id'));
}
/** the student's app has the class open (the teacher sees the access days). Quiet: an old database or no network is fine. */
let touchedAt = 0, touchOff = false;
/* ---------- 記録を1つに (ADR 0017): the student's whole record on the server (js/sync.js) ----------
 * myProgress → { rev, data }, or null when the database does not have member_progress yet (schema.sql not run again).
 * saveMyProgress → { ok: true, rev } or { ok: false, rev, data } (another device wrote first: merge and try again). */
export async function myProgress(classId) {
  const sb = await client();
  try { const r = check(await sb.rpc('my_progress', { p_class: classId })); return r && typeof r === 'object' ? { rev: +r.rev || 0, data: r.data && typeof r.data === 'object' ? r.data : {} } : { rev: 0, data: {} }; }
  catch (e) { if (missingFn(e)) return null; throw e; }
}
export async function saveMyProgress(classId, data, rev) {
  const sb = await client();
  try { return check(await sb.rpc('save_my_progress', { p_class: classId, p_data: data, p_rev: rev })); }
  catch (e) { if (missingFn(e)) return null; throw e; }
}
export async function touchMember(classId, force) {
  if (!enabled || touchOff || !classId || (!force && Date.now() - touchedAt < 10 * 60000)) return;
  touchedAt = Date.now();
  try { const sb = await client(), r = await sb.rpc('touch_member', { p_class: classId }); if (r.error && missingFn(r.error)) touchOff = true; } catch (e) { touchedAt = 0; }
}
export async function getClass(classId) {
  const sb = await client();
  return check(await sb.from('classes').select('*').eq('id', classId).maybeSingle());
}
/** the parts of the class row a student's screen follows (a light request, for when the live connection missed a change) */
let pulseTasks = true;   // false once the database turned out to have no tasks column (schema.sql not run again yet)
export async function classPulse(classId) {
  const sb = await client(), cols = 'name, set_code, lessons, answer_policy, timer_end, format, live_until, quick';
  if (pulseTasks) {
    const r = await sb.from('classes').select(cols + ', tasks').eq('id', classId).maybeSingle();
    if (!r.error) return r.data;
    if (!/tasks/.test(r.error.message || '')) return check(r);
    pulseTasks = false;
  }
  return check(await sb.from('classes').select(cols).eq('id', classId).maybeSingle());
}
export async function leaveClass(classId) {
  const sb = await client();
  const { data } = await sb.auth.getSession();
  if (data.session) await sb.from('members').delete().eq('class_id', classId).eq('user_id', data.session.user.id);
}
export async function renameMe(classId, nickname) {   // error 'nickname_taken' when another student has that name
  const sb = await client();
  const { data } = await sb.auth.getSession();
  if (!data.session) return;
  check(await sb.from('members').update({ nickname }).eq('class_id', classId).eq('user_id', data.session.user.id));
}
/** 匿名表示: keep my name out of the rankings other students see. myAnon → true/false, or null if the database has no anon column yet */
export async function myAnon(classId) {
  if (!enabled) return null;
  const sb = await client();
  const { data } = await sb.auth.getSession();
  if (!data.session) return null;
  const { data: row, error } = await sb.from('members').select('anon').eq('class_id', classId).eq('user_id', data.session.user.id).maybeSingle();
  return error || !row ? null : !!row.anon;
}
/** → true, or false if the database has no anon column yet (schema.sql not run again) */
export async function setAnon(classId, anon) {
  const sb = await client();
  const { data } = await sb.auth.getSession();
  if (!data.session) return false;
  const { error } = await sb.from('members').update({ anon: !!anon }).eq('class_id', classId).eq('user_id', data.session.user.id);
  if (error && /anon|column|schema cache|permission/i.test(error.message || '')) return false;
  if (error) throw new Error(error.message);
  return true;
}

/** the adventure (冒険): this student's public hero (avatar, title, level, weapons) for the class to see; false if the database has no hero column yet */
export async function saveHero(classId, hero) {
  if (!enabled) return false;
  const sb = await client();
  const { data } = await sb.auth.getSession();
  if (!data.session) return false;
  const { error } = await sb.from('members').update({ hero }).eq('class_id', classId).eq('user_id', data.session.user.id);
  return !error;
}
/** this student's own members.hero (the look the class sees), or null */
export async function myHero(classId) {
  if (!enabled) return null;
  const sb = await client();
  const { data } = await sb.auth.getSession();
  if (!data.session) return null;
  const { data: row, error } = await sb.from('members').select('hero').eq('class_id', classId).eq('user_id', data.session.user.id).maybeSingle();
  return error || !row ? null : row.hero || null;
}
/** the teacher puts a student's avatar back to the first one (a drawing the class should not see); false if the database is older */
export async function teacherResetHero(classId, userId) {
  const sb = await client();
  const { error } = await sb.rpc('teacher_reset_hero', { p_class: classId, p_user: userId });
  if (error && /teacher_reset_hero|function|schema cache/i.test(error.message || '')) return false;
  if (error) throw new Error(error.message);
  return true;
}
/** the class's heroes: [{ nickname, hero }]; null if the database has no class_heroes yet */
export async function classHeroes(classId) {
  if (!enabled) return null;
  const sb = await client();
  const { data, error } = await sb.rpc('class_heroes', { p_class: classId });
  if (error) return null;
  return data || [];
}

/* attempts are queued locally so nothing is lost when the network drops */
const QKEY = 'sqln.queue';
let flushing = false;
/** the class ranking of one rank test (null if the database does not have rank_board yet) */
export async function rankBoard(classId, test) {
  if (!enabled) return null;
  const sb = await client();
  try { await flushAttempts(); } catch (e) { /* the ranking can still be read */ }
  const { data, error } = await sb.rpc('rank_board', { p_class: classId, p_test: test });
  if (error) return null;
  return data || [];
}
/** the overall ranking of the rank tests (each test's best, added up): this class, or every class (others: first letter + ******); null if the database does not have rank_total yet */
export async function rankTotal(classId, all) {
  if (!enabled) return null;
  const sb = await client();
  try { await flushAttempts(); } catch (e) { /* the ranking can still be read */ }
  const { data, error } = await sb.rpc('rank_total', { p_class: classId, p_all: !!all });
  if (error) return null;
  return data || [];
}
export function logAttempt(row) {
  const q = Store.get(QKEY, []);
  q.push(row);
  Store.set(QKEY, q.slice(-500));
  flushAttempts();
}
export async function flushAttempts() {
  if (!enabled || flushing) return;
  const q = Store.get(QKEY, []);
  if (!q.length) return;
  flushing = true;
  let sent = false;
  try {
    const sb = await client();
    await ensureSession(sb);
    const { error } = await sb.from('attempts').insert(q);
    if (!error) { Store.set(QKEY, Store.get(QKEY, []).slice(q.length)); sent = true; }
    else if (/check constraint/i.test(error.message)) {   // one row the database does not accept yet (e.g. schema.sql not run again): send the others one by one
      for (const row of q) { const r = await sb.from('attempts').insert(row); if (r.error && !/check constraint|row-level security|violates/i.test(r.error.message)) throw r.error; }
      Store.set(QKEY, Store.get(QKEY, []).slice(q.length)); sent = true;
    }
    else if (/row-level security|violates/i.test(error.message)) Store.set(QKEY, []); // no longer a member: drop
  } catch (e) { /* offline: keep queue */ }
  finally { flushing = false; }
  if (sent && Store.get(QKEY, []).length) flushAttempts();   // rows that came while these were being sent (an answer right after another) go at once, not with the next one
}
if (typeof window !== 'undefined') window.addEventListener('online', () => flushAttempts());

/** Live updates of the class assignment for students. Returns an unsubscribe function. */
export async function watchClass(classId, onChange, onPing, onBattle) {
  const sb = await client();
  const ch = sb.channel('class-' + classId)
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'classes', filter: `id=eq.${classId}` }, p => onChange(p.new))
    .subscribe();
  // the teacher's page also says "changed" directly (pingClass): read the row again
  const ping = sb.channel('ping-' + classId).on('broadcast', { event: 'changed' }, () => { if (onPing) onPing(); })
    .on('broadcast', { event: 'qb' }, m => { if (onBattle && m && m.payload) onBattle(m.payload); })   // the quiz battle's live board (battleBroadcast)
    .subscribe();
  return () => { sb.removeChannel(ch); sb.removeChannel(ping); };
}

/** the server's clock (null if unknown) */
export async function serverNow() {
  const sb = await client();
  const { data, error } = await sb.rpc('server_now');
  return error || !data ? null : new Date(data);
}

/* ---------- teachers ---------- */
export async function teacherSession() {
  const sb = await client();
  const { data } = await sb.auth.getSession();
  const s = data.session;
  if (!s || s.user.is_anonymous) return null;
  return s;
}
export async function signIn(email, password) { const sb = await client(); return check(await sb.auth.signInWithPassword({ email, password })); }
/** Is the signed-in account on the teacher list (public.teachers)? */
export async function amITeacher() { const sb = await client(); return !!check(await sb.rpc('am_i_teacher')); }
export async function signUp(email, password) {
  const sb = await client();
  return check(await sb.auth.signUp({ email, password, options: { emailRedirectTo: location.href.split('#')[0] } }));
}
export async function signOut() { const sb = await client(); await sb.auth.signOut(); }
export async function resetPassword(email) { const sb = await client(); return check(await sb.auth.resetPasswordForEmail(email, { redirectTo: location.href.split('#')[0] })); }

export async function myClasses() {
  const sb = await client();
  const s = await teacherSession();
  if (!s) return [];
  return check(await sb.from('classes').select('*').eq('teacher_id', s.user.id).order('created_at', { ascending: false }));
}
export async function createClass(name) { const sb = await client(); return check(await sb.rpc('create_class', { p_name: name })); }
/**
 * Tell the students of a class that its row has changed (a short message to everyone who is connected).
 * The students then read the row again; this does not depend on the database's own change events.
 */
/** 説明モード: who follows the teacher's slides (Realtime presence). onSync gets [{ f }] of the students; track({ f }) sends mine. */
export async function explainPresence(classId, me, onSync) {
  const sb = await client(), ch = sb.channel('explain-' + classId, { config: { presence: { key: me } } });
  let ready = false, want = null;
  ch.on('presence', { event: 'sync' }, () => { if (onSync) onSync(Object.entries(ch.presenceState()).filter(([k]) => k !== 'teacher').map(([, v]) => v[0] || {})); });
  ch.subscribe(st => { if (st === 'SUBSCRIBED') { ready = true; if (want) ch.track(want); } });
  return { track: x => { want = x; if (ready) ch.track(x); }, leave: () => sb.removeChannel(ch) };
}
/** the quiz battle's live board, from the teacher's page to the students' pages: a broadcast, nothing is written to the database */
export async function battleBroadcast(id, payload) {
  try { const sb = await client(), ch = sb.channel('ping-' + id); await ch.send({ type: 'broadcast', event: 'qb', payload }); sb.removeChannel(ch); } catch (e) { /* the next one comes in a few seconds */ }
}
export async function pingClass(id) {
  try { const sb = await client(), ch = sb.channel('ping-' + id); await ch.send({ type: 'broadcast', event: 'changed', payload: {} }); sb.removeChannel(ch); } catch (e) { /* the students also ask by themselves */ }
}
const pinged = (id, row) => { pingClass(id); return row; };
export async function updateClass(id, patch) { const sb = await client(); return pinged(id, check(await sb.from('classes').update(patch).eq('id', id).select().single())); }
/** class timer: the server sets the end time. Error 'timer_missing' when schema.sql has not been run again yet. */
export async function startTimer(id, sec) { const sb = await client(); try { return pinged(id, check(await sb.rpc('start_timer', { p_class: id, p_sec: sec }))); } catch (e) { if (e.code === 'PGRST202' || /could not find the function|schema cache/i.test(e.message)) { e.raw = e.message; e.message = 'timer_missing'; } throw e; } }
/** class live: the students work on the assignment until the end time. Error 'live_missing' when schema.sql has not been run again yet. */
export async function startLive(id, min) { const sb = await client(); try { return pinged(id, check(await sb.rpc('start_live', { p_class: id, p_min: min }))); } catch (e) { if (e.code === 'PGRST202' || /could not find the function|schema cache/i.test(e.message)) { e.raw = e.message; e.message = 'live_missing'; } throw e; } }
export async function stopLive(id) { const sb = await client(); return pinged(id, check(await sb.rpc('stop_live', { p_class: id }))); }
export async function stopTimer(id) { const sb = await client(); return pinged(id, check(await sb.rpc('stop_timer', { p_class: id }))); }
export async function deleteClass(id) { const sb = await client(); check(await sb.from('classes').delete().eq('id', id)); }
export async function members(classId) {   // with anon (匿名表示) and hidden_at (リストから外す) when the database has them
  const sb = await client();
  for (const cols of ['user_id, nickname, joined_at, anon, hidden_at', 'user_id, nickname, joined_at, anon']) {
    const r = await sb.from('members').select(cols).eq('class_id', classId).order('joined_at');
    if (!r.error) return r.data;
  }
  return check(await sb.from('members').select('user_id, nickname, joined_at').eq('class_id', classId).order('joined_at'));
}
/** the class's access days (アクセス履歴): [{ user_id, day, first_at, last_at, pings }], or null when schema.sql has not been run again yet */
export async function memberDays(classId, sinceDay) {
  const sb = await client(), r = await sb.from('member_days').select('user_id, day, first_at, last_at, pings').eq('class_id', classId).gte('day', sinceDay).order('day').range(0, 19999);
  if (r.error) { if (/member_days|relation|schema cache|does not exist/i.test(r.error.message || '') || r.error.code === '42P01' || r.error.code === 'PGRST205') return null; check(r); }
  return r.data;
}
/** take students off the class lists (hide = true) or put them back. Error 'hide_missing' when schema.sql has not been run again yet. */
export async function hideMembers(classId, userIds, hide) {
  const sb = await client();
  try { return check(await sb.rpc('teacher_hide_members', { p_class: classId, p_users: userIds, p_hide: !!hide })); }
  catch (e) { if (missingFn(e)) throw Object.assign(new Error('hide_missing'), { code: e.code }); throw e; }
}
export async function removeMember(classId, userId) { const sb = await client(); check(await sb.from('members').delete().eq('class_id', classId).eq('user_id', userId)); }
/* a class's answers, in id order. The first page also brings the count; the other pages are
 * then read 6 at a time instead of one after another (ADR 0035: 23 pages ≈ 23 round trips before) */
export const ATT_PAGE = 1000, ATT_PARALLEL = 6;
export async function attempts(classId, sinceIso) {
  const sb = await client();
  const page = (from, count) => {
    let q = sb.from('attempts').select('*', count ? { count: 'exact' } : undefined).eq('class_id', classId).order('id').range(from, from + ATT_PAGE - 1);
    if (sinceIso) q = q.gte('created_at', sinceIso);
    return q;
  };
  const first = await page(0, true), out = [...check(first)];
  if (out.length < ATT_PAGE) return out;
  const total = Number.isFinite(first.count) ? first.count : 0, starts = [];
  for (let f = ATT_PAGE; f < total; f += ATT_PAGE) starts.push(f);
  const got = new Array(starts.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(ATT_PARALLEL, starts.length) }, async () => {
    while (next < starts.length) { const i = next++; got[i] = check(await page(starts[i])); }
  }));
  got.forEach(rows => out.push(...rows));
  // answers sent while reading, or no count: go on one page at a time until a page is not full
  let full = (got.length ? got[got.length - 1] : first.data).length === ATT_PAGE;
  for (let from = ATT_PAGE * (starts.length + 1); full; from += ATT_PAGE) { const rows = check(await page(from)); out.push(...rows); full = rows.length === ATT_PAGE; }
  const seen = new Set();   // a page boundary that moved while reading: keep each answer once, in id order
  return out.filter(r => !seen.has(r.id) && seen.add(r.id)).sort((a, b) => a.id - b.id);
}
export async function clearAttempts(classId) { const sb = await client(); check(await sb.from('attempts').delete().eq('class_id', classId)); }
/** Live attempts + new members for the teacher dashboard. */
export async function watchDashboard(classId, onAttempt, onMember, onStatus) {
  const sb = await client();
  const ch = sb.channel('dash-' + classId)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'attempts', filter: `class_id=eq.${classId}` }, p => onAttempt(p.new))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'members', filter: `class_id=eq.${classId}` }, () => onMember())
    .subscribe(status => { if (onStatus) onStatus(status); });   // SUBSCRIBED · CHANNEL_ERROR · TIMED_OUT · CLOSED
  return () => sb.removeChannel(ch);
}
