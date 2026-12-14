/* =========================================================
 * sync.js — 記録を1つに (ADR 0017): the student's record lives on the server, every device keeps a copy.
 *
 * - When the app opens with a class (and when it comes back to the front), it reads the record of the class
 *   member (my_progress), merges it with this device's (store.js mergeProgress: nothing solved on either side
 *   is lost) and writes the result back if this device had more.
 * - After a change (save), it writes again a few seconds later, and at once when the page goes to the back.
 *   A write that does not come from the newest version is refused with the newest data: merge, try again.
 * - No network: the record stays on this device and goes up at the next chance ("online", the next change,
 *   the next start). The device's old record goes up the first time by itself (the move is just the first merge).
 * - The record says whose it is (progress.owner = class id | nickname). A device that becomes another student
 *   (the same PC for two students, 引き継ぎ on a shared device) keeps the other student's record aside
 *   (sqln.progressBak) and starts from the new student's record: two students' records are never mixed.
 * - The editor drafts stay on this device (progressForServer). 「最初からやり直す」 sets progress.epoch: the newer
 *   fresh start wins over older copies on other devices.
 * student.js gives it the state with installSync().
 * ========================================================= */
import * as backend from './backend.js';
import { mergeProgress, progressForServer, Store } from './store.js';

const WAIT = 3000;            // ms after a change before it goes up
const PULL_EVERY = 60000;     // ms: at most this often a read when the page comes back to the front
let C = null;                 // { S, saveLocal, replaceLocal, render, owner }
const st = { cls: null, rev: 0, timer: null, busy: null, again: false, off: false, last: '', pulled: 0, state: 'idle' };
const REV_KEY = cls => 'sqln.syncRev.' + cls, DIRTY_KEY = 'sqln.syncDirty';

/** the same JSON for the same record whatever the order of the keys (to know whether anything changed) */
export function stable(v) {
  if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + stable(v[k])).join(',') + '}';
  return JSON.stringify(v === undefined ? null : v);
}
export const syncState = () => st.state;   // 'idle' | 'saving' | 'saved' | 'offline' | 'off'

export function installSync(ctx) {
  C = ctx;
  window.addEventListener('online', () => { if (st.cls) syncNow(false); });
  document.addEventListener('visibilitychange', () => {
    if (!st.cls) return;
    if (document.visibilityState === 'hidden') { if (st.timer) { clearTimeout(st.timer); st.timer = null; syncNow(false); } }
    else if (Date.now() - st.pulled > PULL_EVERY) syncNow(true);   // back to the front: what another device did meanwhile
  });
  window.addEventListener('pagehide', () => { if (st.timer) { clearTimeout(st.timer); st.timer = null; syncNow(false); } });
}

/** this device's record is now the record of this member: another student's record is put aside (never mixed) */
export function syncOwner() {
  if (!C) return;
  const me = C.owner(), p = C.S.progress; if (!me) return;
  if (p.owner && p.owner !== me) {
    Store.set('sqln.progressBak', { owner: p.owner, at: Date.now(), data: p });
    Object.keys(p).forEach(k => { if (k !== 'drafts') delete p[k]; });
    Object.assign(p, { solved: {}, wrong: {}, answers: {}, lessons: {}, drill: {}, pat: {}, basics: {}, cq: {}, tasks: {}, klass: {}, last: null, streak: { day: 0, n: 0 } });
    Store.del(REV_KEY(me.split('|')[0])); st.rev = 0; st.last = '';
    p.owner = me; C.replaceLocal(); return;   // replaced, not merged with the other student's copy in this browser
  }
  if (p.owner !== me) { p.owner = me; C.saveLocal(); }
}
/** the class whose member record is synced (null: none). A new class reads first. */
export function syncClass(cls) {
  if (!backend.enabled || !cls) { st.cls = null; return; }
  syncOwner();
  if (st.cls === cls) return;
  st.cls = cls; st.rev = Store.get(REV_KEY(cls), 0) || 0; st.last = ''; st.off = false;
  syncNow(true);
}
/** a change was saved on this device: up in a few seconds */
export function syncSoon() {
  if (!st.cls || st.off) return;
  Store.set(DIRTY_KEY, st.cls);
  clearTimeout(st.timer); st.timer = setTimeout(() => { st.timer = null; syncNow(false); }, WAIT);
}
/** 「最初からやり直す」: this device's empty record replaces the server's (and wins over older copies elsewhere) */
export function syncFresh() { if (C) C.S.progress.epoch = Date.now(); }

/** pull: read the server's record first (a start, back to the front) — otherwise write with the rev this device knows */
export function syncNow(pull) {
  if (!st.cls || st.off || !C) return Promise.resolve();
  if (st.busy) { st.again = st.again || (pull ? 'pull' : true); return st.busy; }
  st.busy = run(pull).catch(() => { st.state = 'offline'; Store.set(DIRTY_KEY, st.cls); }).finally(() => {
    st.busy = null;
    if (st.again) { const p = st.again === 'pull'; st.again = false; syncNow(p); }
  });
  return st.busy;
}
async function run(pull) {
  const cls = st.cls;
  let remote = null;
  if (pull || !st.rev) {
    remote = await backend.myProgress(cls);
    if (remote === null) { st.off = true; st.state = 'off'; return; }   // the database does not have the table yet: this device only, as before
    st.pulled = Date.now();
    if (cls !== st.cls) return;
    takeRemote(remote);
  }
  for (let i = 0; i < 4; i++) {
    const body = progressForServer(C.S.progress), sig = stable(body);
    if (remote && sig === stable(remote.data)) { done(cls, remote.rev, sig); return; }   // the server has it all already
    if (!remote && sig === st.last) { done(cls, st.rev, sig); return; }   // nothing new since the last write
    st.state = 'saving';
    const r = await backend.saveMyProgress(cls, body, st.rev);
    if (r === null) { st.off = true; st.state = 'off'; return; }
    if (cls !== st.cls) return;
    if (r.ok) { done(cls, +r.rev || 0, sig); return; }
    remote = { rev: +r.rev || 0, data: r.data && typeof r.data === 'object' ? r.data : {} };   // another device wrote first
    takeRemote(remote);
  }
}
/** merge the server's record into this device's (and show it if anything came) */
function takeRemote(remote) {
  st.rev = remote.rev; Store.set(REV_KEY(st.cls), st.rev);
  const before = stable(progressForServer(C.S.progress));
  const merged = mergeProgress(remote.data || {}, C.S.progress);
  Object.keys(C.S.progress).forEach(k => { if (!(k in merged)) delete C.S.progress[k]; });
  Object.assign(C.S.progress, merged);
  if (stable(progressForServer(C.S.progress)) !== before) { C.saveLocal(); C.render(); }
}
function done(cls, rev, sig) {
  st.rev = rev; st.last = sig; st.state = 'saved';
  Store.set(REV_KEY(cls), rev);
  if (Store.get(DIRTY_KEY, null) === cls && !st.timer) Store.del(DIRTY_KEY);
}
