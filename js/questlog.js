/* =========================================================
 * questlog.js — the HackerRank and paiza practice (クエスト) in the class log, so that another device
 * ("番号で続ける") gets it back, and the teacher sees it in the students list.
 *   hr:<problem>       a HackerRank practice problem solved
 *   hrm:<time>         a HackerRank mock test: { at, ids, pts, ms } in sql
 *   pz:<problem>       a paiza problem solved
 * Only what was solved is sent (one row each); the progress itself stays in S.progress.hr / .pz.
 * Pure functions (check.mjs tests them).
 * ========================================================= */
import { HR_PROBLEMS, hrRec, hrMerge } from './hr.js';
import { PZ_PROBLEMS, pzRec, pzReached } from './pz.js';

const HR_IDS = new Set(HR_PROBLEMS.map(p => p.id)), PZ_IDS = new Set(PZ_PROBLEMS.map(p => p.id));
const HR_PRACTICE = HR_PROBLEMS.filter(p => !p.mock && !p.ex).map(p => p.id);
export const isQuestRow = a => /^(hr|hrm|pz):/.test((a && a.problem_id) || '');
export const hrRow = id => ({ problem_id: `hr:${id}`.slice(0, 80), lesson: 'hr', stage: 'review', ok: true, reason: null, sql: null });
export const hrMockRow = m => ({ problem_id: `hrm:${m.at}`, lesson: 'hr', stage: 'review', ok: true, reason: `${m.pts}/4`, sql: JSON.stringify({ at: m.at, ids: m.ids, pts: m.pts, ms: m.ms }).slice(0, 2000) });
export const pzRow = id => ({ problem_id: `pz:${id}`.slice(0, 80), lesson: 'pz', stage: 'review', ok: true, reason: null, sql: null });
const mockOf = a => {
  let m = null; try { m = JSON.parse(a.sql || ''); } catch (e) { m = null; }
  const at = +String(a.problem_id).slice(4);
  return m && Number.isFinite(+m.pts) && at > 0 ? { at, ids: Array.isArray(m.ids) ? m.ids.filter(x => HR_IDS.has(x)) : [], pts: Math.max(0, Math.min(4, +m.pts)), ms: Number.isFinite(+m.ms) ? +m.ms : 0 } : null;
};

/** the class log's rows (another device) into this device's progress; true if anything was added */
export function questsFromRows(progress, rows) {
  const hr = hrRec(progress), pz = pzRec(progress), mocks = [];
  let changed = false;
  (rows || []).forEach(a => {
    const id = a && a.problem_id; if (typeof id !== 'string' || !a.ok) return;
    if (id.startsWith('hr:')) { const k = id.slice(3); if (HR_IDS.has(k) && !hr.ok.includes(k)) { hr.ok.push(k); changed = true; } }
    else if (id.startsWith('pz:')) { const k = id.slice(3); if (PZ_IDS.has(k) && !pz.ok.includes(k)) { pz.ok.push(k); changed = true; } }
    else if (id.startsWith('hrm:')) { const m = mockOf(a); if (m && !hr.mock.some(x => x.at === m.at) && !mocks.some(x => x.at === m.at)) mocks.push(m); }
  });
  if (mocks.length) { hr.mock = hrMerge({ ok: [], mock: hr.mock }, { ok: [], mock: mocks }).mock; changed = true; }
  return changed;
}
/** what this device has and the class log does not (solved here before it was sent, or offline): rows to send */
export function questRowsMissing(progress, rows) {
  const have = new Set((rows || []).map(a => a && a.problem_id)), out = [], hr = progress.hr || {}, pz = progress.pz || {};
  (hr.ok || []).forEach(id => { if (HR_IDS.has(id) && !have.has(`hr:${id}`)) out.push(hrRow(id)); });
  (hr.mock || []).forEach(m => { if (m && Number.isFinite(m.at) && !have.has(`hrm:${m.at}`)) out.push(hrMockRow(m)); });
  (pz.ok || []).forEach(id => { if (PZ_IDS.has(id) && !have.has(`pz:${id}`)) out.push(pzRow(id)); });
  return out;
}
/** for the teacher: each student's practice from the class log: user → { hr: solved / of, mock: best or null, pz: level, pzN } */
export function questsByUser(rows) {
  const by = new Map();
  (rows || []).forEach(a => {
    if (!a || !a.ok || !isQuestRow(a)) return;
    const s = by.get(a.user_id) || { hr: new Set(), pz: new Set(), mock: null };
    by.set(a.user_id, s);
    const id = a.problem_id;
    if (id.startsWith('hr:')) s.hr.add(id.slice(3));
    else if (id.startsWith('pz:')) s.pz.add(id.slice(3));
    else { const m = mockOf(a); if (m) s.mock = Math.max(s.mock === null ? 0 : s.mock, m.pts); }
  });
  const out = new Map();
  by.forEach((s, u) => out.set(u, { hr: HR_PRACTICE.filter(id => s.hr.has(id)).length, of: HR_PRACTICE.length, mock: s.mock, pz: pzReached([...s.pz]), pzN: s.pz.size }));
  return out;
}
