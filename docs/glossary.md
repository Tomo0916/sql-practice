# 用語集（画面のことばの決まり）

アプリの画面で使う日本語のことばを、1つの言い方にそろえるための決まりです（ADR 0016）。
下の表の「使わない」語が `i18n/ja.js` に出てくると、GitHub のチェック（`tools-next/check.mjs` 26）が ✗ になります。
ことばを足す・変えるときは、この表を書き直してください。

| 使う | 使わない | 例外のキー | 説明 |
|---|---|---|---|
| まちがい | 間違い | | ひらがなで書く |
| まちがえ | 間違え | | ひらがなで書く |
| わかる | 分かる | | ひらがなで書く |
| 穴うめ | 穴埋め | | 問題の形式 |
| ならべかえ | 並べ替え | | 問題の形式（部品を順に並べる）。ORDER BY は「並べかえる」 |
| 部品 | ピース | | ならべかえの1つ1つ |
| パス | 飛ばした, 飛ばす, 飛ばし, スキップ | ph.skip, step.offset, alt.limitComma, cq.r.skip, dl.offset.t, pz.p.pz5a.d | 問題に答えずに次へ進むこと。行を「飛ばす」（OFFSET）と順位を「飛ばす」は例外 |
| レッスン | 講座 | ch.analysis, book.more.desc, ds.applicants, ds.courses, pz.p.pz3c.d | アプリの学習の単位。データの中の「講座」（例のデータ・問題文）は例外 |

## 形式の名前は、どの画面でも同じ
どの言語でも、次のキーは同じ文字にします（check.mjs 26 が確かめます）。

| 正（もと） | 同じにするキー |
|---|---|
| `stage.fill`（穴うめ） | `qb.type.fill`, `test.typeFill` |
| `stage.order`（ならべかえ） | `qb.type.order`, `ex.kind.order`, `test.typeOrder`, `tc.quick.k.order` |
| `ex.kind.write`（全部入力） | `qb.type.write` |

## 部品の決まり（コード）
- 時間の表示（m:ss）は `js/timer.js` の `fmtLeft`（残り時間）・`fmtSpent`（経過時間）・`fmtDur`（かかった時間）・`fmtClock` だけを使う。自分で `padStart` を書かない。
- 絵文字は画面で線のアイコンに置きかわる（`js/ui.js` の `EMOJI_ICON`）。新しい絵文字を使うときは、ここにアイコンを足す。
- テストでは、どの種類でも「実行できないSQLは答えに数えない」（打ちまちがいは直してもう一度実行できる）。
