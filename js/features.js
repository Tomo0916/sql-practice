/* =========================================================
 * features.js — switch parts of the student app on and off.
 *
 * practice: the practice corner (練習する): 基礎の型 / 句クイズ / 練習モード（レベルテスト）/
 *   ドリル / ミックス / 見直し / 表の練習, and the links to them from the chapters, the lessons
 *   and the hints. false = hidden from the app (their pages and the records stay, so
 *   a class task or a link from a teacher still opens them).
 *   To bring the practice corner back: change false to true and publish.
 *
 * hero: the adventure (冒険): the 冒険 page and its menu item, the avatars, the "you got …!" notes and the
 *   adventure look (冒険モード). false = all of it hidden and the normal look only (the records stay).
 * ========================================================= */
export const FEATURES = {
  practice: false,
  hero: true,
};
