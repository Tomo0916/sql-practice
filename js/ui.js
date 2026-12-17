/* =========================================================
 * ui.js — shared UI helpers for the student and teacher pages
 * ========================================================= */
import { LANGS, t, th, esc, rubyHTML, raw } from './i18n.js';
import { LESSON_BY_KEY } from './engine.js';
import { joinView, MORE_AGG, CHAPTERS } from './lessons.js';
import { PD_BY_KEY } from './pandas.js';
import { FEATURES } from './features.js';
import { knQHTML } from './know.js';

/* ---------- icons ---------- */
const svg = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const I = {
  // the adventure (冒険) and the avatar editor: line icons, no emoji
  palette: svg('<path d="M12 22a10 10 0 1 1 10-10c0 2.5-2 4-4.5 4H15a2 2 0 0 0-1.5 3.3c.5.6.3 1.7-.5 2.2-.3.3-.6.5-1 .5z"/><circle cx="7.5" cy="10.5" r="1.2"/><circle cx="11" cy="6.5" r="1.2"/><circle cx="16" cy="8" r="1.2"/>'),
  hand: svg('<path d="M18 11V6a2 2 0 0 0-4 0v5"/><path d="M14 10V4a2 2 0 0 0-4 0v6"/><path d="M10 10.5V6a2 2 0 0 0-4 0v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.9-6-2.3l-3.6-3.6a2 2 0 0 1 2.8-2.8L7 15"/>'),
  skull: svg('<path d="M8 20v2h8v-2"/><path d="M16 20a2 2 0 0 0 1.6-3.2A8 8 0 1 0 6.4 16.8 2 2 0 0 0 8 20z"/><circle cx="9" cy="12" r="1.3"/><circle cx="15" cy="12" r="1.3"/><path d="M12 15.5v1.5"/>'),
  trophy: svg('<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.7V17c0 .6-.5 1-1 1.2C7.9 18.8 7 20.2 7 22"/><path d="M14 14.7V17c0 .6.5 1 1 1.2 1.1.6 2 2 2 3.8"/><path d="M18 2H6v7a6 6 0 0 0 12 0z"/>'),
  pen: svg('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>'),
  bucket: svg('<path d="m19 11-8-8-8.6 8.6a2 2 0 0 0 0 2.8l5.2 5.2a2 2 0 0 0 2.8 0z"/><path d="m5 2 5 5"/><path d="M2 13h15"/><path d="M22 20a2 2 0 1 1-4 0c0-1.6 1.7-2.4 2-4 .3 1.6 2 2.4 2 4z"/>'),
  eraser: svg('<path d="m7 21-4.3-4.3a2.4 2.4 0 0 1 0-3.4l9.6-9.6a2.4 2.4 0 0 1 3.4 0l5.6 5.6a2.4 2.4 0 0 1 0 3.4L13 21"/><path d="M22 21H7"/><path d="m5 11 9 9"/>'),
  mirror: svg('<path d="m3 7 5 5-5 5z"/><path d="m21 7-5 5 5 5z"/><path d="M12 2v2"/><path d="M12 8v2"/><path d="M12 14v2"/><path d="M12 20v2"/>'),
  undo: svg('<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>'),
  copy: svg('<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>'),
  download: svg('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>'),
  up: svg('<path d="m5 12 7-7 7 7"/><path d="M12 19V5"/>'),
  alert: svg('<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4"/><path d="M12 17h.01"/>'),
  sword: svg('<path d="M14.5 17.5 3 6V3h3l11.5 11.5"/><path d="m13 19 6-6"/><path d="m16 16 4 4"/><path d="m19 21 2-2"/>'),
  dialect: svg('<path d="M4 5h10a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2H9l-4 3v-3H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z"/><path d="M18 9h2a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-1v3l-4-3h-3"/>'),
  fold: svg('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/><path d="m15 10-2 2 2 2"/>'),
  home: svg('<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20h14V9.5"/><path d="M10 20v-6h4v6"/>'),
  layers: svg('<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>'),
  medal: svg('<circle cx="12" cy="14" r="6"/><path d="M8.5 9 6 3h4l2 4 2-4h4l-2.5 6"/><path d="m12 11.5.9 1.8 2 .3-1.45 1.4.35 2-1.8-.95-1.8.95.35-2-1.45-1.4 2-.3z"/>'),
  code: svg('<path d="m8 8-4 4 4 4"/><path d="m16 8 4 4-4 4"/><path d="m14 5-4 14"/>'),
  inbox: svg('<path d="M3 13h5l1.5 3h5L16 13h5"/><path d="M5.5 5h13L21 13v6H3v-6z"/>'),
  present: svg('<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M12 16v4M8 20h8"/>'),
  words: svg('<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5"/>'),
  map: svg('<path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3z"/><path d="M9 3v15M15 6v15"/>'),
  menu: svg('<path d="M4 7h16M4 12h16M4 17h16"/>'),
  more: svg('<circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/>'),
  timer: svg('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M9 2h6"/>'),
  sound: svg('<path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/>'),
  mute: svg('<path d="M11 5 6 9H3v6h3l5 4z"/><path d="m22 9-6 6"/><path d="m16 9 6 6"/>'),
  target: svg('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>'),
  blocks: svg('<rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="8" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/><rect x="13" y="13" width="8" height="8" rx="1.5"/>'),
  puzzle: svg('<path d="M9 3h6v3a2 2 0 1 0 4 0h2v6h-3a2 2 0 1 0 0 4h3v5h-6v-3a2 2 0 1 0-4 0v3H3v-6h3a2 2 0 1 0 0-4H3V3z"/>'),
  sliders: svg('<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>'),
  pin: svg('<path d="M9 3h6l-1 6 3 3H7l3-3z"/><path d="M12 12v9"/>'),
  clip: svg('<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1M9 11h6M9 15h4"/>'),
  stairs: svg('<path d="M3 20h5v-5h5v-5h5V5h3"/>'),
  sparkle: svg('<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18"/>'),
  save: svg('<path d="M5 3h11l3 3v15H5z"/><path d="M8 3v5h7M8 21v-7h8v7"/>'),
  folder: svg('<path d="M3 6h6l2 2h10v11H3z"/>'),
  expand: svg('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'),
  chart: svg('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'),
  globe: svg('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>'),
  play: svg('<path d="M7 4.5v15l12-7.5z" fill="currentColor" stroke="none"/>'),
  reset: svg('<path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/>'),
  table: svg('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 10v10"/>'),
  next: svg('<path d="M5 12h14M13 6l6 6-6 6"/>'),
  prev: svg('<path d="M19 12H5M11 6l-6 6 6 6"/>'),
  screen: svg('<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>'),
  paper: svg('<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h5"/>'),
  steps: svg('<path d="M4 18h5v-5h5V8h6"/>'),
  link: svg('<path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1"/><path d="M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/>'),
  shuffle: svg('<path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5"/>'),
  check: svg('<path d="M5 12l5 5L20 7"/>'),
  x: svg('<path d="M6 6l12 12M18 6 6 18"/>'),
  print: svg('<path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M6 14h12v7H6z"/>'),
  gear: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
  users: svg('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M21.5 20a6.5 6.5 0 0 0-4-6"/>'),
  book: svg('<path d="M4 4.5A2.5 2.5 0 0 1 6.5 2H20v17H6.5A2.5 2.5 0 0 0 4 21.5z"/><path d="M4 21.5V4.5"/>'),
  repeat: svg('<path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/>'),
  fire: svg('<path d="M12 22c4 0 7-3 7-7 0-5-4-7-5-12-2 2-3 4-3 6-1-1-2-2-2-4-2 2-4 5-4 10 0 4 3 7 7 7z"/>'),
  eye: svg('<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
  lock: svg('<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>'),
  door: svg('<path d="M14 3h5v18h-5M10 17l5-5-5-5M15 12H3"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  trash: svg('<path d="M4 7h16M10 11v6M14 11v6M5 7l1 13h12l1-13M9 7V4h6v3"/>'),
  chat: svg('<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/>'),
  brief: svg('<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2"/><path d="M3 13h18"/>'),
  pause: svg('<rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/>'),
  eyeOff: svg('<path d="M3 3l18 18"/><path d="M10.6 5.1A9.8 9.8 0 0 1 12 5c6.5 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.2"/><path d="M6.6 6.6C3.7 8.5 2 12 2 12s3.5 7 10 7a9.6 9.6 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>'),
  qr: svg('<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><path d="M14 14h3v3M21 14v7h-4M14 21v-3"/>'),
  bolt: svg('<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>'),
  shield: svg('<path d="M12 2 4 5v6c0 5 3.4 9.4 8 11 4.6-1.6 8-6 8-11V5z"/>'),
  heart: svg('<path d="M12 21s-7-4.4-9.3-9A5.2 5.2 0 0 1 12 6a5.2 5.2 0 0 1 9.3 6c-2.3 4.6-9.3 9-9.3 9z"/>'),
  boom: svg('<path d="m12 2 2 6 6-3-3 6 5 2-6 2 2 7-6-4-6 4 2-7-6-2 5-2-3-6 6 3z"/>'),
  cap: svg('<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11v5c3 2 9 2 12 0v-5"/>'),
  scissors: svg('<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4 8.1 15.9M14.5 14.5 20 20M8.1 8.1 12 12"/>'),
  drag: svg('<circle cx="9" cy="6" r="1.2"/><circle cx="15" cy="6" r="1.2"/><circle cx="9" cy="12" r="1.2"/><circle cx="15" cy="12" r="1.2"/><circle cx="9" cy="18" r="1.2"/><circle cx="15" cy="18" r="1.2"/>')
};

/* ---------- theme / size / language ---------- */
export function applySettings(s, htmlLangCode) {
  const root = document.documentElement;
  root.dataset.userTheme = s.theme || 'auto';
  const theme = root.dataset.mode === 'adv' ? 'dark' : root.dataset.userTheme;   // the night sky (battle / adventure pages) is always dark
  if (theme === 'auto') root.removeAttribute('data-theme'); else root.setAttribute('data-theme', theme);
  root.dataset.size = s.size || 'm';
  root.lang = htmlLangCode;
  document.body.classList.toggle('presenter', !!s.presenter);
}
export function langOptions(cur) {
  return LANGS.map(l => `<option value="${l.code}" ${l.code === cur ? 'selected' : ''}>${esc(l.name)}</option>`).join('');
}
export function langSelect(cur, label) {
  return `<label class="lang-wrap"><span class="sr">${esc(label)}</span>${I.globe}<select class="lang-select" data-act="lang" aria-label="${esc(label)}">${langOptions(cur)}</select></label>`;
}

/* ---------- SQL highlighting ---------- */
const KW = new Set('SELECT FROM WHERE AND OR NOT IN IS NULL LIKE BETWEEN DISTINCT ORDER BY ASC DESC LIMIT OFFSET GROUP HAVING AS JOIN INNER LEFT RIGHT OUTER ON UNION ALL CASE WHEN THEN ELSE END'.split(' '));
const FN = new Set('COUNT SUM AVG MAX MIN ROUND LENGTH UPPER LOWER ABS COALESCE IFNULL'.split(' '));
export function highlightSQL(src) {
  let out = '';
  const re = /('(?:[^']|'')*'?)|(‹[^›]*›)|(___|__B\d+__)|(\b\d+(?:\.\d+)?\b)|([A-Za-z_][A-Za-z0-9_]*)|(--[^\n]*)|([\s\S])/g;
  let m;
  while ((m = re.exec(src))) {
    const [tok, str, ph, blank, num, word, comment] = m;
    if (str) out += `<span class="tok-str">${esc(str)}</span>`;
    else if (ph) out += `<span class="tok-ph">${esc(ph)}</span>`;
    else if (blank) out += '<span class="tok-blank">___</span>';
    else if (num) out += `<span class="tok-num">${num}</span>`;
    else if (word) {
      const u = word.toUpperCase();
      if (KW.has(u)) out += `<span class="tok-kw">${esc(word)}</span>`;
      else if (FN.has(u) && src[re.lastIndex] === '(') out += `<span class="tok-fn">${esc(word)}</span>`;
      else out += esc(word);
    } else if (comment) out += `<span class="muted">${esc(comment)}</span>`;
    else out += esc(tok);
  }
  return out;
}
const PY_KW = new Set(['True', 'False', 'None', 'and', 'or', 'not', 'in', 'is', 'import', 'from', 'as', 'for', 'if', 'elif', 'else', 'while', 'def', 'return', 'lambda', 'print', 'len']);
/** Highlight Python: strings, numbers, keywords, and the methods called after a dot (.head( …). */
export function highlightPy(src) {
  let out = '';
  const re = /("(?:[^"\\\n]|\\.)*"?|'(?:[^'\\\n]|\\.)*'?)|(#[^\n]*)|(\b\d+(?:\.\d+)?\b)|([A-Za-z_][A-Za-z0-9_]*)|([\s\S])/g;
  let m;
  while ((m = re.exec(src))) {
    const [tok, str, comment, num, word] = m;
    if (str) out += `<span class="tok-str">${esc(str)}</span>`;
    else if (comment) out += `<span class="muted">${esc(comment)}</span>`;
    else if (num) out += `<span class="tok-num">${num}</span>`;
    else if (word) out += PY_KW.has(word) ? `<span class="tok-kw">${word}</span>` : src[m.index - 1] === '.' && src[re.lastIndex] === '(' ? `<span class="tok-fn">${word}</span>` : esc(word);
    else out += esc(tok);
  }
  return out;
}
/** the text of a Python-course problem: values as code, nested texts (cmp.ge …) filled the same way */
export function pyDescHTML(prob, lang) {
  const [k, v] = PD_BY_KEY[prob.lesson].desc(prob.p);
  const fill = vars => Object.fromEntries(Object.entries(vars).map(([a, b]) => [a, b && typeof b === 'object' ? th(b.k, lang, b.v ? fill(b.v) : undefined) : `<code>${esc(b)}</code>`]));
  return th(k, lang, fill(v));
}
/** Highlight `cur`, marking what is new compared with `prev`. */
export function highlightDiff(prev, cur) {
  const tok = s => [...String(s || '').matchAll(/'(?:[^']|'')*'|[(),;*]|[^\s(),;*']+/g)].map(m => ({ w: m[0], i: m.index }));
  const a = tok(prev).map(x => x.w), bt = tok(cur), b = bt.map(x => x.w);
  const n = a.length, m = b.length, dp = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const isNew = new Array(m).fill(!!prev);
  for (let i = 0, j = 0; i < n && j < m;) { if (a[i] === b[j]) { isNew[j] = false; i++; j++; } else if (dp[i + 1][j] >= dp[i][j + 1]) i++; else j++; }
  let html = '', pos = 0, open = false;
  bt.forEach((x, j) => {
    if (open && !isNew[j]) { html += '</mark>'; open = false; }
    html += esc(cur.slice(pos, x.i));
    if (!open && isNew[j]) { html += '<mark>'; open = true; }
    html += highlightSQL(x.w);
    pos = x.i + x.w.length;
  });
  if (open) html += '</mark>';
  return html + esc(cur.slice(pos));
}

/* ---------- result tables ---------- */
export function fmtCell(v) {
  if (v === null || v === undefined) return '<span class="null">NULL</span>';
  if (typeof v === 'number' && !Number.isInteger(v)) return String(Math.round(v * 100) / 100);
  return esc(v);
}
export function gridHTML(res, opts) {
  opts = opts || {};
  if (!res || !res.columns || !res.columns.length) return '';
  const numCol = res.columns.map((_, j) => res.values.length > 0 && res.values.every(r => r[j] === null || typeof r[j] === 'number'));
  const cls = opts.rowClass || (() => '');
  const hc = opts.headClass || (() => '');
  let h = `<table class="grid"><thead><tr>${opts.rowNums ? '<th class="rn">#</th>' : ''}${res.columns.map((c, j) => `<th class="${numCol[j] ? 'n ' : ''}${hc(j)}">${esc(c)}</th>`).join('')}</tr></thead><tbody>`;
  res.values.forEach((r, i) => {
    h += `<tr class="${cls(r, i)}">${opts.rowNums ? `<td class="rn">${i + 1}</td>` : ''}${r.map((v, j) => `<td${numCol[j] ? ' class="n"' : ''}>${fmtCell(v)}</td>`).join('')}</tr>`;
  });
  return h + '</tbody></table>';
}

/* ---------- problem text ---------- */
export function lessonTitle(lesson, lang) { return t(`L.${lesson.key}.title`, lang); }
export function lessonTitleHTML(lesson, lang) { return rubyHTML(raw(`L.${lesson.key}.title`, lang)); }
export function themeName(prob, lang) { return prob.theme === 'demo' ? '' : t(`ds.${prob.theme}`, lang); }
export function themeHTML(prob, lang) { return prob.theme === 'demo' ? '' : rubyHTML(raw(`ds.${prob.theme}`, lang)); }
/** a list in words: "a", "a and b", "a, b and c" (the parts are HTML already) */
export function listHTML(parts, lang) {
  if (parts.length <= 1) return parts[0] || '';
  return `${parts.slice(0, -2).map(x => x + th('list.sep', lang)).join('')}${th('list.two', lang, { a: parts[parts.length - 2], b: parts[parts.length - 1] })}`;
}
/** Problem statement as HTML (code chips for names/values, translated order and function words). */
export function problemHTML(prob, lang) {
  if (prob.kn) return knQHTML(prob.kn, lang) + (prob.kn.sql && prob.kn.fmt !== 'mark' ? ` <code class="kn-inline">${esc(prob.kn.sql)}</code>` : prob.kn.fmt === 'mark' ? ` <code class="kn-inline">${esc(prob.kn.sql)}</code>` : prob.kn.fmt === 'spot' ? ` <code class="kn-inline">${esc(prob.kn.opts.map(o => o.c).join(' '))}</code>` : '');   // SQLの知識 as a problem (ADR 0030)
  if (prob.qKey) return th(prob.qKey, lang) + (prob.ppWrong ? `<code class="pp-wrong">${esc(prob.ppWrong)}</code>` : '');   // a question with its own text (a paper test, paper.js)
  const lesson = LESSON_BY_KEY[prob.lesson];
  const p = prob.p;
  const view = Object.assign({}, p, lesson.kind === 'join' ? joinView(p) : {}, lesson.view ? lesson.view(p) : {});
  const vars = {};
  Object.keys(view).forEach(k => { vars[k] = `<code>${esc(view[k])}</code>`; });
  if (p.ord) vars.ord = rubyHTML(raw('ord.' + p.ord, lang));
  ['f', 'f1', 'f2'].forEach(k => { if (p[k]) vars[k] = `<b class="agg">${rubyHTML(raw('agg.' + p[k], lang))}</b>`; });
  // phrases that are themselves translated, e.g. cond = "price is 4800 or more"
  if (lesson.phrases) Object.entries(lesson.phrases(p)).forEach(([k, [key, v]]) => { vars[k] = th(key, lang, Object.fromEntries(Object.entries(v).map(([a, b]) => [a, `<code>${esc(b)}</code>`]))); });
  const text = th(lesson.descKey ? lesson.descKey(p) : `L.${prob.lesson}.desc`, lang, vars);
  if (!(p.more && p.more.length)) return text;   // a harder level: more columns to get
  const cols = p.more.map(c => `<code>${esc(c)}</code>`);
  return `${text} ${th(MORE_AGG.has(prob.lesson) ? 'L.moreAgg' : 'L.more', lang, { cols: listHTML(cols, lang) })}`;
}
/** the text of a choice (a key like 'median' → its words; raw choices are data values) */
export function choiceHTML(prob, key, lang) {
  if (prob.p.raw) return esc(String(key));
  const vars = {};
  Object.keys(prob.p).forEach(k => { if (typeof prob.p[k] !== 'object') vars[k] = `<code>${esc(prob.p[k])}</code>`; });
  return th(`L.${prob.lesson}.c_${key}`, lang, vars);
}
/** the answer of a question, as words */
export function answerTextHTML(prob, lang) { return prob.p && prob.p.choices ? choiceHTML(prob, prob.answer, lang) : esc(String(prob.answer)); }
export function syntaxHint(lesson, lang) {
  return lesson.syntax.replace(/\{(\w+)\}/g, (m, k) => `‹${t('ph.' + k, lang)}›`);
}

/* ---------- glossary: SQL keywords in text become buttons ---------- */
const GLOSS = ['SELECT', 'FROM', 'AS', 'WHERE', 'AND', 'OR', 'NOT', 'BETWEEN', 'IN', 'LIKE', 'IS NULL', 'NULL', 'DISTINCT', 'ORDER BY', 'ASC', 'DESC', 'LIMIT', 'OFFSET', 'INSERT INTO', 'VALUES', 'UPDATE', 'SET', 'DELETE FROM', 'COUNT', 'SUM', 'AVG', 'MAX', 'MIN', 'GROUP BY', 'HAVING', 'INNER JOIN', 'LEFT JOIN', 'JOIN', 'ON'];
export const GLOSS_KEYS = GLOSS;
const glossRe = new RegExp(`\\b(${GLOSS.map(g => g.replace(' ', '\\s+')).sort((a, b) => b.length - a.length).join('|')})\\b`, 'g');
export function withGloss(html) {
  // only outside of tags
  return html.replace(/(<[^>]+>)|([^<]+)/g, (m, tag, text) => tag || text.replace(glossRe, w => `<button class="kwref" data-act="gloss" data-kw="${w.replace(/\s+/g, ' ')}">${w}</button>`));
}

/* ---------- small things ---------- */
export function toast(msg) {
  document.querySelectorAll('.toast').forEach(e => e.remove());
  const d = document.createElement('div');
  d.className = 'toast'; d.setAttribute('role', 'status'); d.textContent = msg;
  document.body.appendChild(d);
  setTimeout(() => d.remove(), 2400);
}
export function copyText(text, done) {
  const fallback = () => { const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); done && done(); } catch (e) { prompt('', text); } ta.remove(); };
  if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(() => done && done(), fallback); else fallback();
}
export function modal(html, opts) {
  closeModal();
  const d = document.createElement('div');
  d.className = 'modal-back'; d.id = 'modal';
  d.innerHTML = `<div class="modal ${opts && opts.wide ? 'wide' : ''}" role="dialog" aria-modal="true">${html}</div>`;
  d.addEventListener('click', e => { if (e.target === d) closeModal(); });
  document.body.appendChild(d);
  const f = d.querySelector('input, button, select'); if (f) f.focus();
  return d;
}
export function closeModal() { const m = document.getElementById('modal'); if (m) m.remove(); }
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });

/* ---------- choosing how many problems (the same everywhere: practice, quick test, assignment) ----------
 * the usual numbers as big buttons, − / + for any other number in [min, max], and how long it takes
 * opts: { act, k (data-k), value, presets, min, max, secEach (seconds a problem, for the estimate), lang } */
/**
 * A table of counts (問題の組み立て): rows × columns with − / + in each cell, the totals, a bar of the mix and presets.
 * o = { act, rows: [{ id, label }], cols: [{ id, label, sub, tone }], get(rowId, colId) → number | null (no such cell),
 *       max (a cell), totalMax, secEach (for the time estimate), lang, presets: [{ v, label }], presetAct, presetOn, note }
 * Clicks: data-act=act data-r=row data-c=col data-d=±1; a preset: data-act=presetAct data-v.
 */
export function composeHTML(o) {
  const val = (r, c) => o.get(r.id, c.id), colSum = c => o.rows.reduce((a, r) => a + (val(r, c) || 0), 0);
  const sums = o.cols.map(colSum), total = sums.reduce((a, b) => a + b, 0), many = o.rows.length > 1, cols = o.cols.length > 1;
  const full = o.totalMax && total >= o.totalMax;
  const cell = (r, c) => { const v = val(r, c); if (v === null || v === undefined) return '<td class="cmp-na" aria-hidden="true">—</td>';
    return `<td class="${v ? 'on ' + (c.tone || '') : ''}"><span class="cmp-st"><button type="button" data-act="${o.act}" data-r="${r.id}" data-c="${c.id}" data-d="-1" aria-label="${esc(String(r.text || ''))} ${esc(String(c.text || ''))} −" ${v <= 0 ? 'disabled' : ''}>−</button><b>${v}</b><button type="button" data-act="${o.act}" data-r="${r.id}" data-c="${c.id}" data-d="1" aria-label="${esc(String(r.text || ''))} ${esc(String(c.text || ''))} +" ${v >= o.max || full ? 'disabled' : ''}>+</button></span></td>`; };
  const rowSum = r => o.cols.reduce((a, c) => a + (val(r, c) || 0), 0), min = Math.max(1, Math.round(o.rows.reduce((a, r) => a + rowSum(r) * (o.secFor ? o.secFor(r) : o.secEach || 60), 0) / 60));
  return `<div class="cmp">
    ${(o.groups || (o.presets && o.presets.length ? [{ act: o.presetAct, on: o.presetOn, items: o.presets }] : [])).map(g => `<div class="cmp-presets">${g.label ? `<span class="cmp-pl">${g.label}</span>` : ''}${g.items.map(p => `<button type="button" class="cmp-p ${g.on === p.v ? 'on' : ''}" data-act="${g.act}" data-v="${p.v}" aria-pressed="${g.on === p.v}">${p.label}</button>`).join('')}</div>`).join('')}
    <div class="cmp-wrap"><table class="cmp-t ${many ? 'many' : ''}">
      <thead><tr><th class="cmp-rh">${o.corner || ''}</th>${o.cols.map(c => `<th class="cmp-ch ${c.tone || ''}"><b>${c.label}</b>${c.sub ? `<small>${c.sub}</small>` : ''}</th>`).join('')}${cols ? `<th class="cmp-sum">${th('cmp.sum', o.lang)}</th>` : ''}</tr></thead>
      <tbody>${o.rows.map((r, i) => `${r.group && (i === 0 || o.rows[i - 1].group !== r.group) ? `<tr class="cmp-g"><th colspan="${o.cols.length + (cols ? 2 : 1)}">${r.group}</th></tr>` : ''}<tr class="${r.cls || ''}"><th class="cmp-rh">${r.label}</th>${o.cols.map(c => cell(r, c)).join('')}${cols ? `<td class="cmp-sum"><b>${rowSum(r)}</b></td>` : ''}</tr>`).join('')}</tbody>
      ${many && cols ? `<tfoot><tr><th class="cmp-rh">${th('cmp.sum', o.lang)}</th>${sums.map((n, i) => `<td class="${o.cols[i].tone || ''}"><b>${n}</b></td>`).join('')}<td class="cmp-sum"><b>${total}</b></td></tr></tfoot>` : ''}
    </table></div>
    ${cols && total ? `<div class="cmp-bar" aria-hidden="true">${o.cols.map((c, i) => (sums[i] ? `<i class="${c.tone || ''}" style="flex:${sums[i]}"></i>` : '')).join('')}</div>` : ''}
    ${o.hideTotal ? '' : `<div class="cmp-total"><b>${th('cnt.sum', o.lang, { n: total, m: min })}</b>${cols && total ? `<span class="muted">${o.cols.map((c, i) => (sums[i] ? `<span class="cmp-lg ${c.tone || ''}"><i></i>${c.label} ${sums[i]}</span>` : '')).join('')}</span>` : ''}</div>`}
    ${!total && !o.hideTotal ? `<p class="err small">${th('cmp.empty', o.lang)}</p>` : ''}${o.note ? `<p class="muted small">${o.note}</p>` : ''}
  </div>`;
}
export function countPickHTML(o) {
  const v = o.value, btn = n => `<button type="button" class="cp-n ${n === v ? 'on' : ''}" data-act="${o.act}" data-k="${o.k}" data-v="${n}" aria-pressed="${n === v}"><b>${n}</b></button>`;
  const off = !o.presets.includes(v), min = Math.round((o.secEach || 60) * v / 60);
  return `<div class="cpick" role="group">
    <div class="cp-row">${o.presets.map(btn).join('')}
      <span class="cp-step ${off ? 'on' : ''}"><button type="button" data-act="${o.act}" data-k="${o.k}" data-v="${Math.max(o.min, v - 1)}" aria-label="−" ${v <= o.min ? 'disabled' : ''}>−</button><b>${v}</b><button type="button" data-act="${o.act}" data-k="${o.k}" data-v="${Math.min(o.max, v + 1)}" aria-label="+" ${v >= o.max ? 'disabled' : ''}>+</button></span></div>
    <small class="cp-est">${th('cnt.sum', o.lang, { n: v, m: Math.max(1, min) })}</small></div>`;
}

/* ---------- emoji → line icons: every emoji that reaches the page (texts, toasts, partial redraws) is drawn as a simple icon ---------- */
const EMOJI_ICON = { '🎉': 'sparkle', '🧱': 'blocks', '🧩': 'puzzle', '📽': 'present', '📝': 'clip', '🎯': 'target', '🎚': 'sliders', '🗂': 'table', '📬': 'inbox', '📌': 'pin', '⏱': 'timer', '🌐': 'globe', '🔒': 'lock', '🏅': 'medal', '🐍': 'code', '🪜': 'stairs', '💾': 'save', '📂': 'folder', '⛶': 'expand', '📖': 'words', '📊': 'chart', '🔥': 'fire', '👀': 'eye', '⚡': 'bolt', '📈': 'chart', '✏️': 'clip', '✏': 'clip', '📋': 'clip', '🏠': 'home', '📚': 'layers', '🔁': 'repeat', '🔀': 'shuffle', '🖨': 'print', '👥': 'users', '⚙': 'gear', '⚙️': 'gear',
  '🟩': 'target', '💬': 'chat', '▶': 'play', '✍': 'pen', '💼': 'brief', '⏭': 'next', '🔢': 'lock', '⏸': 'pause', '🙈': 'eyeOff', '⚠': 'alert', '⬇': 'download', '⬆': 'up', '🗑': 'trash', '🏆': 'trophy', '⚔': 'sword',
  '💥': 'boom', '🛡': 'shield', '💚': 'heart', '🎓': 'cap', '🧑‍🏫': 'users', '📘': 'book', '✂': 'scissors' };   // every emoji the app writes is here (check.mjs 26)
const EMOJI_RE = /(?:\p{Extended_Pictographic}\uFE0F?(?:\u200D\p{Extended_Pictographic}\uFE0F?)*|⛶)/gu;   // a joined emoji (🧑‍🏫) is one
const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'CODE', 'PRE', 'INPUT']);
function iconizeText(node) {
  const p = node.parentNode; if (!p || SKIP.has(p.nodeName) || (p.closest && p.closest('.cm-editor, .no-icons'))) return;
  const txt = node.nodeValue; EMOJI_RE.lastIndex = 0; let hit = false, m0; while ((m0 = EMOJI_RE.exec(txt))) if (EMOJI_ICON[m0[0]] || EMOJI_ICON[m0[0].replace('\uFE0F', '')]) { hit = true; break; } if (!hit) return;
  if (p.nodeName === 'OPTION' || p.nodeName === 'TITLE') { node.nodeValue = txt.replace(EMOJI_RE, x => (EMOJI_ICON[x] || EMOJI_ICON[x.replace('\uFE0F', '')] ? '' : x)).replace(/^\s+/, ''); return; }
  const frag = document.createDocumentFragment(); let at = 0; EMOJI_RE.lastIndex = 0; let m;
  while ((m = EMOJI_RE.exec(txt))) {
    if (m.index > at) frag.appendChild(document.createTextNode(txt.slice(at, m.index)));
    const k = EMOJI_ICON[m[0]] || EMOJI_ICON[m[0].replace('\uFE0F', '')];
    if (k && I[k]) { const sp = document.createElement('span'); sp.className = 'ic'; sp.innerHTML = I[k]; frag.appendChild(sp); }
    else frag.appendChild(document.createTextNode(m[0]));   // arrows and other symbols stay as they are
    at = m.index + m[0].length;
  }
  if (at < txt.length) frag.appendChild(document.createTextNode(txt.slice(at)));
  p.replaceChild(frag, node);
}
function iconizeTree(root) {
  if (root.nodeType === 3) { iconizeText(root); return; }
  if (root.nodeType !== 1 || SKIP.has(root.nodeName)) return;
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), list = [];
  while (w.nextNode()) list.push(w.currentNode);
  list.forEach(iconizeText);
}
/** start once per page: draw emoji as icons from now on */
export function startIconizer(root = document.body) {
  iconizeTree(root);
  new MutationObserver(ms => ms.forEach(m => { if (m.type === 'characterData') iconizeText(m.target); else m.addedNodes.forEach(iconizeTree); }))
    .observe(root, { childList: true, subtree: true, characterData: true });
}

/* ---------- choosing lessons (the same everywhere: quick test, check test, paper test, practice, the class's lessons) ----------
 * Chapters fold up: a chapter's checkbox takes the whole chapter, ▸ opens it to pick single lessons.
 * The lessons are real checkboxes (name = o.name inside a form). Any change fires a bubbling
 * 'lpchange' event on the picker: detail = { id, keys (in course order) }.
 * o = { id, groups: [{ key, label (html), cc (css color), items: [{ key, no, label (html), extra (html) }] }],
 *       chosen: [keys], name, tools: [{ label (html), keys }], badge(key) → html, lang, empty (html: nothing chosen) } */
const LP_OPEN = new Map();
export function lessonPickHTML(o) {
  const on = new Set(o.chosen || []), L = o.lang, all = o.groups.flatMap(g => g.items.map(x => x.key));
  const tools = [{ label: th('test.all', L), keys: all }, ...(o.tools || [])];
  const group = g => {
    const got = g.items.filter(x => on.has(x.key)), st = got.length === g.items.length ? 'on' : got.length ? 'some' : '';
    const ok = `${o.id}:${g.key}`, open = LP_OPEN.has(ok) ? LP_OPEN.get(ok) : st === 'some';
    return `<details class="lp2-g ${st}" style="--cc:${g.cc}" data-lp-open="${esc(ok)}" ${open ? 'open' : ''}>
      <summary><button type="button" class="lp2-gb" data-lp-g aria-pressed="${st === 'on'}" title="${esc(t('ck.chapterTip', L))}"><i class="lp2-box"></i></button>
        <span class="lp2-name">${g.label}</span><span class="lp2-n">${got.length}/${g.items.length}</span>
        <span class="lp2-chips">${got.length && got.length < g.items.length ? got.map(x => `<i>${esc(String(x.no))}</i>`).join('') : ''}</span><span class="lp2-arrow" aria-hidden="true"></span></summary>
      <div class="lp2-ls">${g.items.map(x => `<label class="lp2-l"><input type="checkbox" data-lp-k="${x.key}" ${o.name ? `name="${o.name}" value="${x.key}"` : ''} ${on.has(x.key) ? 'checked' : ''}><i class="lp2-box"></i>${o.badge ? `<span class="lp2-badge">${o.badge(x.key) || ''}</span>` : ''}<b>${esc(String(x.no))}</b><span>${x.label}</span>${x.extra || ''}</label>`).join('')}</div>
    </details>`;
  };
  return `<div class="lp2" data-lp="${esc(o.id)}" data-lp-lang="${esc(L)}">
    <div class="lp2-tools">${tools.map(x => `<button type="button" class="btn btn-ghost btn-xs" data-lp-set="${x.keys.join(',')}">${x.label}</button>`).join('')}<button type="button" class="btn btn-ghost btn-xs" data-lp-set="">${th('test.none', L)}</button>
      <span class="lp2-total" data-lp-total>${lpTotal(on.size, o.lang)}</span><button type="button" class="btn btn-ghost btn-xs lp2-fold" data-lp-fold>${th('lp.fold', L)}</button></div>
    <div class="lp2-gs">${o.groups.filter(g => g.items.length).map(group).join('')}</div>
  </div>`;
}
const lpTotal = (n, L) => (n ? th('tc.qs.picked', L, { n }) : `<span class="muted">${th('lp.hint', L)}</span>`);
function lpSync(root) {
  root.querySelectorAll('.lp2-g').forEach(g => {
    const bs = [...g.querySelectorAll('input[data-lp-k]')], got = bs.filter(b => b.checked);
    g.classList.toggle('on', got.length === bs.length); g.classList.toggle('some', got.length > 0 && got.length < bs.length);
    g.querySelector('.lp2-gb').setAttribute('aria-pressed', String(got.length === bs.length));
    g.querySelector('.lp2-n').textContent = `${got.length}/${bs.length}`;
    g.querySelector('.lp2-chips').innerHTML = got.length && got.length < bs.length ? got.map(b => `<i>${esc(b.closest('.lp2-l').querySelector('b').textContent)}</i>`).join('') : '';
  });
  const n = root.querySelectorAll('input[data-lp-k]:checked').length, el = root.querySelector('[data-lp-total]');
  if (el) el.innerHTML = lpTotal(n, root.dataset.lpLang);
}
function lpChanged(root) {
  lpSync(root);
  const f = document.activeElement, fk = f && f.dataset && f.dataset.lpK, id = root.dataset.lp;
  if (fk) setTimeout(() => { if (document.activeElement && document.activeElement !== document.body) return; const x = document.querySelector(`.lp2[data-lp="${id}"] input[data-lp-k="${fk}"]`); if (x) x.focus({ preventScroll: true }); }, 200);
  root.dispatchEvent(new CustomEvent('lpchange', { bubbles: true, detail: { id: root.dataset.lp, keys: [...root.querySelectorAll('input[data-lp-k]:checked')].map(b => b.dataset.lpK) } }));
}
if (typeof document !== 'undefined') {
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('.lp2 [data-lp-g], .lp2 [data-lp-set], .lp2 [data-lp-fold]');
    if (!b) return;
    e.preventDefault();
    const root = b.closest('.lp2');
    if (b.hasAttribute('data-lp-fold')) { root.querySelectorAll('details.lp2-g').forEach(d => { d.open = false; }); return; }
    if (b.hasAttribute('data-lp-g')) { const bs = [...b.closest('.lp2-g').querySelectorAll('input[data-lp-k]')], all = bs.every(x => x.checked); bs.forEach(x => { x.checked = !all; }); }
    else { const ks = new Set(b.dataset.lpSet ? b.dataset.lpSet.split(',') : []); root.querySelectorAll('input[data-lp-k]').forEach(x => { x.checked = ks.has(x.dataset.lpK); }); }
    lpChanged(root);
  });
  document.addEventListener('change', e => { const x = e.target.closest && e.target.closest('.lp2 input[data-lp-k]'); if (x) { e.stopPropagation(); lpChanged(x.closest('.lp2')); } }, true);
  document.addEventListener('toggle', e => { const d = e.target; if (d.matches && d.matches('details.lp2-g')) LP_OPEN.set(d.dataset.lpOpen, d.open); }, true);
}

/** the lessons of a list, by chapter, for lessonPickHTML (extra(l) → html after the title) */
export function lessonGroups(list, lang, extra) {
  return CHAPTERS.map(ch => ({ key: ch.key, cc: `var(--c-${ch.key})`, label: rubyHTML(raw('ch.' + ch.key, lang)),
    items: list.filter(l => l.ch === ch.key).map(l => ({ key: l.key, no: l.no, label: rubyHTML(raw(`L.${l.key}.title`, lang).replace(new RegExp('^' + l.no + '[\\s.．:：]*'), '')), extra: extra ? extra(l) : '' })) }));
}

/* ---------- the side menu on computers: folded to a thin row of icons (remembered in this browser) ---------- */
const NAV_MINI = 'sqlp.navMini';
export function navFoldHTML(lang) {
  const mini = typeof document !== 'undefined' && document.documentElement.classList.contains('nav-mini'), lab = th(mini ? 'nav.unfold' : 'nav.fold', lang);
  return `<button type="button" class="nav-i side-fold" data-nav-fold="${esc(lang)}" aria-expanded="${!mini}" title="${esc(t(mini ? 'nav.unfold' : 'nav.fold', lang))}">${I.fold}<span>${lab}</span></button>`;
}
if (typeof document !== 'undefined') {
  try { if (localStorage.getItem(NAV_MINI) === '1') document.documentElement.classList.add('nav-mini'); } catch (e) { /* private window */ }
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-nav-fold]'); if (!b) return;
    e.preventDefault();
    const mini = document.documentElement.classList.toggle('nav-mini');
    try { localStorage.setItem(NAV_MINI, mini ? '1' : '0'); } catch (er) { /* private window */ }
    document.querySelectorAll('[data-nav-fold]').forEach(x => { x.outerHTML = navFoldHTML(x.dataset.navFold); });
  });
}

/* ---------- the look of the whole app. Until 段階3 there was a switch 通常／冒険 (a retro RPG look for every page);
 * since ADR 0021 everyone has the one look (bright everyday pages, the night sky on バトル／冒険), so there is no switch:
 * getMode() is always 'normal' and the buttons are empty. The [data-mode="adv"] styles stay for the battle and adventure pages. ---------- */
const MODE = 'sqlp.mode';
/* switched off with the adventure (features.js hero: false): the normal look only, and no switch */
const PIX_FONT = 'https://fonts.googleapis.com/css2?family=DotGothic16&display=swap';
export function getMode() { return 'normal'; }   // the switch is gone (ADR 0021); a stored 'adv' is no longer read
/** 段階3-4 (ADR 0021): the night sky only on the battle and adventure pages; every other page is the bright everyday look. */
export function nightPage(on) { const m = on ? 'adv' : 'normal'; if (document.documentElement.dataset.mode !== m) applyMode(m); }
function applyMode(m) {
  const root = document.documentElement;
  root.dataset.mode = m;
  const theme = m === 'adv' ? 'dark' : (root.dataset.userTheme || null);
  if (theme === 'dark' || theme === 'light') root.setAttribute('data-theme', theme); else if (theme === 'auto') root.removeAttribute('data-theme');
  if (m === 'adv' && !document.getElementById('pix-font')) document.head.insertAdjacentHTML('beforeend', `<link id="pix-font" rel="stylesheet" href="${PIX_FONT}">`);
  const meta = document.querySelector('meta[name="theme-color"]'); if (meta) { if (!meta.dataset.normal) meta.dataset.normal = meta.content; meta.content = m === 'adv' ? '#05061a' : meta.dataset.normal; }
}
/** the switch in the side menu (kind 'nav'), an icon button (kind 'icon') or a plain button (kind 'btn') */
export function modeBtnHTML(lang, kind = 'nav') {
  if (getMode() === 'normal') return '';   // no switch any more (ADR 0021)
  const adv = typeof document !== 'undefined' && document.documentElement.dataset.mode === 'adv';
  const tip = esc(`${t('mode.title', lang)}: ${t(adv ? 'mode.adv' : 'mode.normal', lang)}`);
  const a = `data-mode-btn="${esc(lang)}" data-mode-kind="${kind}" aria-pressed="${adv}" title="${tip}"`;
  if (kind === 'icon') return `<button type="button" class="icon-btn mode-ic" ${a} aria-label="${esc(t('mode.adv', lang))}">${I.sword}</button>`;
  if (kind === 'btn') return `<button type="button" class="btn btn-ghost btn-sm" ${a}>${I.sword} ${th(adv ? 'mode.toNormal' : 'mode.toAdv', lang)}</button>`;
  return `<button type="button" class="nav-i side-mode" ${a}>${I.sword}<span>${th('mode.adv', lang)}</span><i class="mode-sw" aria-hidden="true"></i></button>`;
}
/** the choice in a settings window */
export function modeSegHTML(lang) {
  if (getMode() === 'normal') return '';   // no switch any more (ADR 0021)
  const m = getMode(), r = (v, k) => `<label class="seg-i"><input type="radio" name="mode" data-mode-set value="${v}" ${m === v ? 'checked' : ''}><span>${th(k, lang)}</span></label>`;
  return `<div class="fld"><span>${th('mode.title', lang)}</span><div class="seg">${r('normal', 'mode.normal')}${r('adv', 'mode.adv')}</div><small class="muted">${th('mode.tip', lang)}</small></div>`;
}
export function setMode(m) {
  m = m === 'adv' ? 'adv' : 'normal';
  try { localStorage.setItem(MODE, m); } catch (e) { /* private window */ }
  applyMode(m);
  document.querySelectorAll('[data-mode-btn]').forEach(x => { x.outerHTML = modeBtnHTML(x.dataset.modeBtn, x.dataset.modeKind); });
  document.querySelectorAll('input[data-mode-set]').forEach(x => { x.checked = x.value === m; });
  document.dispatchEvent(new CustomEvent('modechange', { detail: m }));
}
if (typeof document !== 'undefined') {
  applyMode(getMode());
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-mode-btn]'); if (!b) return;
    e.preventDefault(); setMode(getMode() === 'adv' ? 'normal' : 'adv');
  });
  document.addEventListener('change', e => { if (e.target.matches && e.target.matches('input[data-mode-set]')) setMode(e.target.value); });
  window.addEventListener('storage', e => { if (e.key === MODE) setMode(getMode()); });   // another tab switched
}
