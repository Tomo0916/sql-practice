/* =========================================================
 * timer.js — the class timer, counted on the server's clock
 * so that the teacher's and every student's screen agree.
 * ========================================================= */
let offset = 0;   // server time − this device's time (ms)
export async function syncClock(serverNow) {
  try {
    const t0 = Date.now(); const s = await serverNow(); const t1 = Date.now();
    if (s) offset = s.getTime() - (t0 + t1) / 2;
  } catch (e) { /* keep the device clock */ }
}
/** seconds left (negative after the end), or null when no timer runs */
export function secondsLeft(klass) {
  if (!klass || !klass.timer_end) return null;
  return Math.ceil((new Date(klass.timer_end).getTime() - (Date.now() + offset)) / 1000);
}
/** the class is live (the teacher started it and the end time has not come) */
export function liveOn(klass) { return !!(klass && klass.live_until && new Date(klass.live_until).getTime() > Date.now() + offset); }
/** minutes until the live ends (rounded up) */
export function liveMinutesLeft(klass) { return liveOn(klass) ? Math.ceil((new Date(klass.live_until).getTime() - (Date.now() + offset)) / 60000) : 0; }
/* ---------- the one way to write a time on screen (m:ss): every page uses these (check.mjs 26) ---------- */
export const fmtClock = s => { s = Math.max(0, Math.floor(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
/** time left of a countdown (rounded up: 0:01 until it is really over, never below 0:00) */
export const fmtLeft = ms => fmtClock(Math.ceil(Math.max(0, ms) / 1000));
/** time spent (rounded down, like a stopwatch) */
export const fmtSpent = ms => fmtClock(Math.floor(Math.max(0, ms) / 1000));
/** a length (rounded to the nearest second: results, records) */
export const fmtDur = ms => fmtClock(Math.round(Math.max(0, ms) / 1000));
/** 'run' | 'warn' (last 30 s) | 'up' (time is up) | '' (no timer) */
export const timerState = s => (s === null ? '' : s <= 0 ? 'up' : s <= 30 ? 'warn' : 'run');
export const nowMs = () => Date.now() + offset;
