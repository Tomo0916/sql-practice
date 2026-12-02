/* =========================================================
 * lec-tr.js — the lectures in the languages beyond 日本語 · やさしい日本語 · English.
 * The lectures are written with T3(en, ja, easy); each other language has one file, js/lec-tr/<lang>.js,
 * export default { <key>: text }, the key being a hash of the English text (lecKey). A file is loaded
 * when a lecture is first shown in its language; until then, and for any sentence it does not have
 * (a new one, or one changed in English), the English text is shown.
 * tools-next/lec-strings.mjs lists the sentences to translate; check.mjs checks the files.
 * ========================================================= */
export const LEC_TR_LANGS = ['fr', 'id', 'vi', 'zh', 'ne', 'bn', 'si', 'my'];
/** the key of a sentence: FNV-1a of the English text, base 36 */
export function lecKey(en) {
  let h = 2166136261 >>> 0; const s = String(en);
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return h.toString(36);
}
const got = {}, wait = {};
/** the loaded sentences of a language, or null (not loaded, or not one of these languages) */
export const lecTr = lang => got[lang] || null;
/** load a language's sentences (once); resolves to them ({} when the file is missing: English is shown) */
export function lecTrLoad(lang) {
  if (!LEC_TR_LANGS.includes(lang)) return Promise.resolve(null);
  if (got[lang]) return Promise.resolve(got[lang]);
  if (!wait[lang]) wait[lang] = import(`./lec-tr/${lang}.js`).then(m => (got[lang] = (m && m.default) || {}), () => (got[lang] = {}));
  return wait[lang];
}
/** for the pages: load it, then tell them once ('lec-tr' on document) so they draw the lecture again */
export function lecTrEnsure(lang) {
  if (!LEC_TR_LANGS.includes(lang) || got[lang] || wait[lang]) return;
  lecTrLoad(lang).then(tr => { if (tr && Object.keys(tr).length && typeof document !== 'undefined') document.dispatchEvent(new CustomEvent('lec-tr', { detail: lang })); });
}
