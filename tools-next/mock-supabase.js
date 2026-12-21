// Test double for vendor/supabase.js (only for headless tests; never deployed).
// Implements the subset of supabase-js used by backend.js. Data lives in localStorage
// (shared by all tabs of the same origin); "realtime" uses BroadcastChannel.
const K = 'mock.db';
const load = () => JSON.parse(localStorage.getItem(K) || '{"users":[],"classes":[],"members":[],"attempts":[],"seq":1}');
const save = db => localStorage.setItem(K, JSON.stringify(db));
const bc = new BroadcastChannel('mock-rt');
const uid = () => 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));
const ok = data => ({ data, error: null });
const fail = message => ({ data: null, error: { message } });

function session() { const s = sessionStorage.getItem('mock.sess') || localStorage.getItem('mock.sess.' + location.pathname); return s ? JSON.parse(s) : null; }
function setSession(s) { if (s) localStorage.setItem('mock.sess.' + location.pathname, JSON.stringify(s)); else localStorage.removeItem('mock.sess.' + location.pathname); if (sessionStorage.getItem('mock.sess') !== null) { if (s) sessionStorage.setItem('mock.sess', JSON.stringify(s)); else sessionStorage.removeItem('mock.sess'); } }

class Query {
  constructor(table) { this.table = table; this.filters = []; this.op = 'select'; this.payload = null; this.single = false; this.maybe = false; this.ord = null; this.rng = null; this.ret = false; }
  select(c, o) { if (this.op !== 'select') this.ret = true; if (o && o.count) this.cnt = true; return this; }
  insert(rows) { this.op = 'insert'; this.payload = Array.isArray(rows) ? rows : [rows]; return this; }
  update(p) { this.op = 'update'; this.payload = p; return this; }
  delete() { this.op = 'delete'; return this; }
  eq(c, v) { this.filters.push(r => r[c] === v); return this; }
  gte(c, v) { this.filters.push(r => r[c] >= v); return this; }
  like(c, pat) { const re = new RegExp('^' + String(pat).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*').replace(/_/g, '.') + '$', 's'); this.filters.push(r => re.test(String(r[c]))); return this; }
  order(c, o) { this.ord = [c, o && o.ascending === false ? -1 : 1]; return this; }
  range(a, b) { this.rng = [a, b]; return this; }
  maybeSingle() { this.maybe = true; return this; }
  then(res, rej) { const d = (typeof window !== 'undefined' && window.__mockDelay) || 0; return new Promise(r => setTimeout(() => r(this.run()), d)).then(res, rej); }   // __mockDelay: a test's network round trip
  visible(db, row) {
    const s = session(); const me = s && s.user.id;
    const isTeacher = cid => db.classes.some(c => c.id === cid && c.teacher_id === me);
    const isMember = cid => db.members.some(m => m.class_id === cid && m.user_id === me);
    if (this.table === 'classes') return row.teacher_id === me || isMember(row.id);
    if (this.table === 'members' || this.table === 'attempts') return row.user_id === me || isTeacher(row.class_id);
    if (this.table === 'member_days') return isTeacher(row.class_id);   // like member_days_select
    return false;
  }
  run() {
    const db = load(); const s = session();
    if (!s) return fail('not signed in');
    let rows = db[this.table];
    if (!rows && this.table === 'member_days') rows = db.member_days = [];
    if (!rows) return fail(`relation "public.${this.table}" does not exist`);
    if (this.op === 'insert') {
      if (this.table !== 'attempts') return fail('permission denied');
      for (const r of this.payload) {
        if (!db.members.some(m => m.class_id === r.class_id && m.user_id === s.user.id)) return fail('new row violates row-level security policy');
        const c = db.classes.find(x => x.id === r.class_id);
        const late = !!(c && c.timer_end && Date.now() > new Date(c.timer_end).getTime());   // like the mark_late trigger
        const row = Object.assign({ id: db.seq++, user_id: s.user.id, created_at: new Date().toISOString() }, r, { late });
        db.attempts.push(row); bc.postMessage({ table: 'attempts', type: 'INSERT', row });
      }
      save(db); return ok(null);
    }
    let sel = rows.filter(r => this.visible(db, r) && this.filters.every(f => f(r)));
    if (this.op === 'update') {
      sel.forEach(r => { if (this.table === 'classes' && r.teacher_id !== s.user.id) return; Object.assign(r, this.payload, { updated_at: new Date().toISOString() }); bc.postMessage({ table: this.table, type: 'UPDATE', row: r }); });
      save(db);
      return this.single ? ok(sel[0] || null) : ok(sel);
    }
    if (this.op === 'delete') {
      const ids = new Set(sel);
      db[this.table] = rows.filter(r => !ids.has(r));
      if (this.table === 'classes') { const cids = new Set(sel.map(c => c.id)); db.members = db.members.filter(m => !cids.has(m.class_id)); db.attempts = db.attempts.filter(a => !cids.has(a.class_id)); }
      save(db); sel.forEach(r => bc.postMessage({ table: this.table, type: 'DELETE', row: r }));
      return ok(null);
    }
    if (this.ord) sel = sel.slice().sort((a, b) => (a[this.ord[0]] > b[this.ord[0]] ? 1 : -1) * this.ord[1]);
    const count = sel.length;
    if (this.rng) sel = sel.slice(this.rng[0], this.rng[1] + 1);
    if (this.single) return sel[0] ? ok(sel[0]) : fail('no rows');
    if (this.maybe) return ok(sel[0] || null);
    return this.cnt ? Object.assign(ok(sel), { count }) : ok(sel);
  }
}

export function createClient() {
  const listeners = [];
  const auth = {
    async getSession() { return { data: { session: session() } }; },
    async signInAnonymously() { const user = { id: uid(), is_anonymous: true }; const s = { user }; setSession(s); return ok({ session: s, user }); },
    async signInWithPassword({ email, password }) {
      const db = load(); const u = db.users.find(x => x.email === email && x.password === password);
      if (!u) return fail('Invalid login credentials');
      const s = { user: { id: u.id, email, is_anonymous: false } }; setSession(s); listeners.forEach(f => f('SIGNED_IN', s)); return ok({ session: s });
    },
    async signUp({ email, password }) {
      const db = load(); if (db.users.some(x => x.email === email)) return fail('User already registered');
      const u = { id: uid(), email, password }; db.users.push(u); save(db);
      const s = { user: { id: u.id, email, is_anonymous: false } }; setSession(s); return ok({ session: s, user: s.user });
    },
    async signOut() { setSession(null); listeners.forEach(f => f('SIGNED_OUT', null)); return ok(null); },
    async resetPasswordForEmail() { return ok({}); },
    async updateUser() { return ok({}); },
    onAuthStateChange(f) { listeners.push(f); return { data: { subscription: { unsubscribe() {} } } }; }
  };
  return {
    auth,
    from(t) { const q = new Query(t); q.single = false; const proxy = new Proxy(q, { get(o, p) { if (p === 'single') return () => { o.single = true; return proxy; }; const v = o[p]; return typeof v === 'function' ? (...a) => { const r = v.apply(o, a); return r === o ? proxy : r; } : v; } }); return proxy; },
    async rpc(name, args) {
      const db = load(); const s = session();
      if (!s) return fail('not signed in');
      const norm = n => String(n || '').trim().toLowerCase();
      db.pins = db.pins || {};   // 'class|user' → { pin, fails, locked }
      if (name === 'join_class') {
        const c = db.classes.find(x => x.code === String(args.p_code).trim().toUpperCase());
        if (!c) return fail('class_not_found');
        const me = db.members.find(x => x.class_id === c.id && x.user_id === s.user.id);
        if (!c.open && !me) return fail('class_closed');
        if (me && norm(me.nickname) !== norm(args.p_nickname)) return fail('other_student');   // a shared PC (schema.sql join_class)
        if ('p_pin' in args && !/^[0-9]{4}$/.test(args.p_pin || '')) return fail('bad_pin');
        if (db.members.some(x => x.class_id === c.id && x.user_id !== s.user.id && norm(x.nickname) === norm(args.p_nickname))) return fail('nickname_taken');
        if (me) me.nickname = args.p_nickname; else db.members.push({ class_id: c.id, user_id: s.user.id, nickname: args.p_nickname, joined_at: new Date().toISOString() });
        if (args.p_pin) db.pins[c.id + '|' + s.user.id] = { pin: args.p_pin, fails: 0, locked: 0 };
        save(db); bc.postMessage({ table: 'members', type: 'INSERT', row: { class_id: c.id } });
        return ok(c);
      }
      if (name === 'resume_member') {
        const c = db.classes.find(x => x.code === String(args.p_code).trim().toUpperCase());
        if (!c) return ok({ ok: false, error: 'class_not_found' });
        if (db.members.some(x => x.class_id === c.id && x.user_id === s.user.id && norm(x.nickname) !== norm(args.p_nickname))) return ok({ ok: false, error: 'other_student' });
        const ms = db.members.filter(x => x.class_id === c.id && x.user_id !== s.user.id && norm(x.nickname) === norm(args.p_nickname));
        if (!ms.length) return ok({ ok: false, error: 'not_found' });
        for (const m of ms) {
          const pk = c.id + '|' + m.user_id, p = db.pins[pk];
          if (!p) continue;
          if (p.locked > Date.now()) return ok({ ok: false, error: 'pin_locked', minutes: Math.ceil((p.locked - Date.now()) / 60000) });
          if (p.pin === args.p_pin) {
            db.members = db.members.filter(x => !(x.class_id === c.id && x.user_id === s.user.id));
            db.progress = (db.progress || []).filter(x => !(x.class_id === c.id && x.user_id === s.user.id));   // like the foreign key: the record goes with the member
            (db.progress || []).forEach(x => { if (x.class_id === c.id && x.user_id === m.user_id) x.user_id = s.user.id; });
            db.attempts.forEach(a => { if (a.class_id === c.id && a.user_id === m.user_id) a.user_id = s.user.id; });
            m.user_id = s.user.id; delete db.pins[pk]; db.pins[c.id + '|' + s.user.id] = { pin: p.pin, fails: 0, locked: 0 };
            save(db); bc.postMessage({ table: 'members', type: 'UPDATE', row: { class_id: c.id } });
            return ok({ ok: true, class: c });
          }
          p.fails++; if (p.fails >= 5) p.locked = Date.now() + 600000; save(db);
          return ok(p.fails >= 5 ? { ok: false, error: 'pin_locked', minutes: 10 } : { ok: false, error: 'pin_wrong', left: 5 - p.fails });
        }
        return ok({ ok: false, error: 'no_pin' });
      }
      if (name === 'set_my_pin') {
        if (!db.members.some(x => x.class_id === args.p_class && x.user_id === s.user.id)) return fail('not_member');
        if (!/^[0-9]{4}$/.test(args.p_pin || '')) return fail('bad_pin');
        db.pins[args.p_class + '|' + s.user.id] = { pin: args.p_pin, fails: 0, locked: 0 }; save(db); return ok(true);
      }
      if (name === 'my_pin_set') return ok(!!db.pins[args.p_class + '|' + s.user.id]);
      const listed = () => !s.user.is_anonymous && (db.teachers || []).includes(String(s.user.email || '').toLowerCase());
      if (name === 'am_i_teacher') return ok(listed());
      if (name === 'create_class') {
        if (!listed()) return fail('not_teacher');
        const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let code = ''; for (let i = 0; i < 6; i++) code += A[Math.floor(Math.random() * A.length)];
        const d = new Date(); const set = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
        const c = { id: uid(), code, name: args.p_name, teacher_id: s.user.id, set_code: set, lessons: [], answer_policy: 'after2', open: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
        db.classes.push(c); save(db); return ok(c);
      }
      if (name === 'server_now') return ok(new Date().toISOString());
      if (name === 'my_progress' || name === 'save_my_progress') {   // 記録を1つに (schema.sql member_progress)
        if (!db.members.some(m => m.class_id === args.p_class && m.user_id === s.user.id)) return fail('not_member');
        db.progress = db.progress || [];
        const r = db.progress.find(x => x.class_id === args.p_class && x.user_id === s.user.id);
        if (name === 'my_progress') return ok(r ? { rev: r.rev, data: r.data } : { rev: 0, data: {} });
        if (!r) { if ((args.p_rev || 0) !== 0) return ok({ ok: false, rev: 0, data: {} }); db.progress.push({ class_id: args.p_class, user_id: s.user.id, data: args.p_data, rev: 1 }); save(db); return ok({ ok: true, rev: 1 }); }
        if (r.rev !== args.p_rev) return ok({ ok: false, rev: r.rev, data: r.data });
        r.data = args.p_data; r.rev++; save(db); return ok({ ok: true, rev: r.rev });
      }
      if (name === 'touch_member') {   // the same as supabase/schema.sql (the day in Japan time)
        if (!db.members.some(m => m.class_id === args.p_class && m.user_id === s.user.id)) return ok(false);
        const now = new Date().toISOString(), day = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
        db.member_days = db.member_days || [];
        const r = db.member_days.find(x => x.class_id === args.p_class && x.user_id === s.user.id && x.day === day);
        if (!r) db.member_days.push({ class_id: args.p_class, user_id: s.user.id, day, first_at: now, last_at: now, pings: 1 });
        else if (Date.parse(r.last_at) < Date.now() - 60000) Object.assign(r, { last_at: now, pings: r.pings + 1 });
        save(db); return ok(true);
      }
      if (name === 'teacher_hide_members') {
        const c = db.classes.find(x => x.id === args.p_class && x.teacher_id === s.user.id);
        if (!c || !listed()) return fail('not_teacher');
        let n = 0; db.members.forEach(m => { if (m.class_id === c.id && args.p_users.includes(m.user_id)) { m.hidden_at = args.p_hide ? new Date().toISOString() : null; n++; } });
        save(db); bc.postMessage({ table: 'members', type: 'UPDATE', row: { class_id: c.id } }); return ok(n);
      }
      if (name === 'pin_status' || name === 'teacher_set_pin') {
        const c = db.classes.find(x => x.id === args.p_class && x.teacher_id === s.user.id);
        if (!c || !listed()) return fail('not_teacher');
        if (name === 'pin_status') return ok(db.members.filter(m => m.class_id === c.id).map(m => { const p = db.pins[c.id + '|' + m.user_id]; return { user_id: m.user_id, has_pin: !!p, locked: !!(p && p.locked > Date.now()) }; }));
        if (!/^[0-9]{4}$/.test(args.p_pin || '')) return fail('bad_pin');
        db.pins[c.id + '|' + args.p_user] = { pin: args.p_pin, fails: 0, locked: 0 }; save(db); return ok(true);
      }
      if (name === 'start_live' || name === 'stop_live') {
        const c = db.classes.find(x => x.id === args.p_class && x.teacher_id === s.user.id);
        if (!c || !listed()) return fail('not_teacher');
        const min = Math.max(5, Math.min(args.p_min || 0, 240));
        Object.assign(c, { live_until: name === 'start_live' ? new Date(Date.now() + min * 60000).toISOString() : null, updated_at: new Date().toISOString() });
        save(db); bc.postMessage({ table: 'classes', type: 'UPDATE', row: c });
        return ok(c);
      }
      if (name === 'start_timer' || name === 'stop_timer') {
        const c = db.classes.find(x => x.id === args.p_class && x.teacher_id === s.user.id);
        if (!c || !listed()) return fail('not_teacher');
        const sec = Math.max(10, Math.min(args.p_sec || 0, 7200));
        Object.assign(c, name === 'start_timer' ? { timer_end: new Date(Date.now() + sec * 1000).toISOString(), timer_sec: sec } : { timer_end: null, timer_sec: null }, { updated_at: new Date().toISOString() });
        save(db); bc.postMessage({ table: 'classes', type: 'UPDATE', row: c });
        return ok(c);
      }
      // 匿名 (rank_name in supabase/schema.sql): '' for a student who chose it, or everyone of a class whose teacher chose it; not for themself or the teacher
      const anonOf = (c, u) => { const m = db.members.find(x => x.class_id === c && x.user_id === u) || {}, k = db.classes.find(x => x.id === c) || {};
        return u !== s.user.id && k.teacher_id !== s.user.id && (!!m.anon || !!(k.tasks && k.tasks.anonRank === true)); };
      if (name === 'class_heroes') {   // the same as supabase/schema.sql
        const mine = db.members.some(m => m.class_id === args.p_class && m.user_id === s.user.id) || db.classes.some(c => c.id === args.p_class && c.teacher_id === s.user.id);
        return ok(mine ? db.members.filter(m => m.class_id === args.p_class && m.hero && !anonOf(m.class_id, m.user_id)).map(m => ({ nickname: m.nickname, hero: m.hero })) : []);
      }
      if (name === 'rank_board' || name === 'rank_total') {   // the same as supabase/schema.sql
        const mine = db.members.some(m => m.class_id === args.p_class && m.user_id === s.user.id) || db.classes.some(c => c.id === args.p_class && c.teacher_id === s.user.id);
        if (!mine) return ok([]);
        const all = name === 'rank_total' && args.p_all, best = {};
        db.attempts.filter(a => /^rk:[a-z]+-(beginner|intermediate|advanced):[0-9]+:/.test(a.problem_id) && (all || a.class_id === args.p_class)).forEach(a => {
          const [, test, sc] = a.problem_id.split(':'); if (name === 'rank_board' && test !== args.p_test) return;
          let pass = 0; try { pass = +JSON.parse(a.sql).pass || 0; } catch (e) { /* old */ }
          const k = a.class_id + '|' + a.user_id + '|' + test, b = best[k], r = { cls: a.class_id, user: a.user_id, test, score: +sc, rank: a.problem_id.split(':')[3], passed: pass, at: a.created_at };
          if (!b || r.score > b.score || (r.score === b.score && !r.passed && b.passed)) best[k] = r;
        });
        const onList = (c, u) => { const m = db.members.find(x => x.class_id === c && x.user_id === u) || {}; if (!m.hidden_at || u === s.user.id) return true;   // member_listed
          return (db.member_days || []).some(d => d.class_id === c && d.user_id === u && d.last_at > m.hidden_at) || db.attempts.some(a => a.class_id === c && a.user_id === u && a.created_at > m.hidden_at); };
        const nick = (c, u) => onList(c, u) ? (db.members.find(m => m.class_id === c && m.user_id === u) || {}).nickname : undefined;
        if (name === 'rank_board') return ok(Object.values(best).filter(r => nick(r.cls, r.user)).sort((a, b) => b.score - a.score || (a.passed > 0) - (b.passed > 0) || (a.at < b.at ? -1 : 1))
          .map(r => ({ nickname: anonOf(r.cls, r.user) ? '' : nick(r.cls, r.user), score: r.score, rank: r.rank, passed: r.passed, at: r.at, me: r.user === s.user.id })));
        const tot = {};
        Object.values(best).forEach(r => { const k = r.cls + '|' + r.user, t = (tot[k] = tot[k] || { cls: r.cls, user: r.user, total: 0, tests: 0, passed: 0, last_at: r.at }); t.total += r.score; t.tests++; if (r.passed) t.passed++; if (r.at > t.last_at) t.last_at = r.at; });
        return ok(Object.values(tot).filter(t => nick(t.cls, t.user)).sort((a, b) => b.total - a.total || a.passed - b.passed || (a.last_at < b.last_at ? -1 : 1))
          .map(t => { const same = t.cls === args.p_class, n = nick(t.cls, t.user); const k = db.classes.find(x => x.id === t.cls) || {}, m = db.members.find(x => x.class_id === t.cls && x.user_id === t.user) || {};
            return { nickname: same ? (anonOf(t.cls, t.user) ? '' : n) : m.anon || (k.tasks && k.tasks.anonRank === true) ? '' : [...n][0] + '******', total: t.total, tests: t.tests, passed: t.passed, last_at: t.last_at, me: same && t.user === s.user.id, same }; }));
      }
      return fail('unknown rpc');
    },
    channel(topic) {
      const subs = [];
      const ch = {
        on(kind, opt, cb) { subs.push({ kind, opt, cb }); return ch; },
        // broadcast (pingClass, the quiz battle's live board): to the other tabs listening on the same topic
        async send(m) { bc.postMessage({ broadcast: true, topic, event: m.event, payload: m.payload }); return 'ok'; },
        subscribe(status) { if (status) setTimeout(() => status(window.__mockRtFail ? 'CHANNEL_ERROR' : 'SUBSCRIBED'), 50); ch.h = e => { for (const s of subs) { if (s.kind === 'broadcast' || e.data.broadcast) { if (s.kind === 'broadcast' && e.data.broadcast && e.data.topic === topic && s.opt.event === e.data.event) s.cb({ payload: e.data.payload }); continue; } if (s.opt.table !== e.data.table) continue; if (s.opt.event !== '*' && s.opt.event !== e.data.type) continue; const [col, val] = (s.opt.filter || '=eq.').split('=eq.'); if (s.opt.filter && String(e.data.row[col]) !== val) continue; s.cb({ new: e.data.row }); } }; bc.addEventListener('message', ch.h); return ch; },
        unsubscribe() { bc.removeEventListener('message', ch.h); }
      };
      return ch;
    },
    removeChannel(ch) { ch.unsubscribe(); }
  };
}
