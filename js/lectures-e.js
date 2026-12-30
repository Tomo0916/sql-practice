/* =========================================================
 * lectures-e.js — lectures in the form of ADR 0020 for the data
 * analysis lessons that had none yet (A1, A2, A4, A6, A9, A11, A13, A14).
 * Examples use Kumo Mart (kumo_*), as the lessons do.
 * Tables are computed from the data, never typed.
 * ========================================================= */
import { T3, state } from './lecture-kit.js';

/** the result of a query */
const R = (sql, opts) => e => state(e, sql, opts);
const one = (e, sql) => e.exec(sql).values[0][0];
const WHO = T3('Kumo Mart manager', 'クモマートの店長', 'クモマートの {店長|てんちょう}');

export const LECT_E = {
  an_overview: {
    form: 3,
    goal: T3('Get the big picture of the data: size, range and dates.', 'データの全体をつかむ：件数・範囲・日付。', 'データの ぜんたいを つかむ：{件数|けんすう}・はんい・{日付|ひづけ}。'),
    slides: [
      { type: 'recap', before: T3('SQL Lessons 15–16: COUNT, MIN and MAX turned many rows into one value.', 'SQL の Lesson 15〜16：COUNT・MIN・MAX で、たくさんの行を 1 つの値にした。', 'SQL の Lesson 15〜16：COUNT・MIN・MAX で、たくさんの {行|ぎょう}を 1つの {値|あたい}に した。'),
        today: T3('Today: before analysing, get the big picture: size, range and dates.', '今日は、分析の前に全体をつかむ：件数・範囲・日付。', '{今日|きょう}は、ぶんせきの まえに ぜんたいを つかむ：{件数|けんすう}・はんい・{日付|ひづけ}。') },
      { type: 'scene', who: WHO,
        ask: T3('“Here is a year of orders from Kumo Mart. First, what is in it?”', '「クモマートの 1 年分の注文データだよ。まず、どんなデータか見て。」', '「クモマートの 1{年|ねん}ぶんの {注文|ちゅうもん} データだよ。まず、どんな データか {見|み}て。」'),
        table: R('SELECT * FROM kumo_orders LIMIT 6;'),
        answer: 'SELECT COUNT(*) AS n_rows,\n  MIN(amount) AS min_amount,\n  MAX(amount) AS max_amount,\n  MIN(order_date) AS first_date,\n  MAX(order_date) AS last_date\nFROM kumo_orders;' },
      { type: 'quiz', q: T3('What is the largest amount in kumo_orders?', 'kumo_orders で、いちばん大きい amount は？', 'kumo_orders で、いちばん {大|おお}きい amount は？'),
        choices: ['7690', '54200', '68400'],
        answer: e => String(one(e, 'SELECT MAX(amount) FROM kumo_orders;')),
        why: T3('MAX shows one very large order: check such values before you analyse.', 'MAX で、とても大きな注文が 1 件あるとわかる。分析の前に、こういう値を確かめる。', 'MAX で、とても {大|おお}きな {注文|ちゅうもん}が 1{件|けん} あると わかる。ぶんせきの まえに、こういう {値|あたい}を たしかめる。'),
        table: R('SELECT MAX(amount) AS max_amount FROM kumo_orders;') },
      { type: 'anim', title: T3('The big picture in one row', '全体を 1 行で', 'ぜんたいを 1{行|ぎょう}で'), frames: [
        { cap: T3('COUNT(*): how many rows the table has.', 'COUNT(*)：表に何行あるか。', 'COUNT(*)：{表|ひょう}に {何行|なんぎょう} あるか。'), sql: 'SELECT COUNT(*) AS n_rows\nFROM kumo_orders;', mark: 'COUNT(*)',
          table: R('SELECT COUNT(*) AS n_rows FROM kumo_orders;') },
        { cap: T3('MIN and MAX of amount: the smallest and the largest order.', 'amount の MIN と MAX：いちばん小さい注文と大きい注文。', 'amount の MIN と MAX：いちばん {小|ちい}さい {注文|ちゅうもん}と {大|おお}きい {注文|ちゅうもん}。'), sql: 'SELECT COUNT(*) AS n_rows,\n  MIN(amount) AS min_amount,\n  MAX(amount) AS max_amount\nFROM kumo_orders;', mark: 'MIN(amount)',
          table: R('SELECT COUNT(*) AS n_rows,   MIN(amount) AS min_amount,   MAX(amount) AS max_amount FROM kumo_orders;') },
        { cap: T3('MIN and MAX of the date: the first and the last day. All in one row.', '日付の MIN と MAX：最初の日と最後の日。全部が 1 行に並ぶ。', '{日付|ひづけ}の MIN と MAX：さいしょの {日|ひ}と さいごの {日|ひ}。ぜんぶが 1{行|ぎょう}に ならぶ。'), sql: 'SELECT COUNT(*) AS n_rows,\n  MIN(amount) AS min_amount,\n  MAX(amount) AS max_amount,\n  MIN(order_date) AS first_date,\n  MAX(order_date) AS last_date\nFROM kumo_orders;', mark: 'MIN(order_date)',
          table: R('SELECT COUNT(*) AS n_rows,   MIN(amount) AS min_amount,   MAX(amount) AS max_amount,   MIN(order_date) AS first_date,   MAX(order_date) AS last_date FROM kumo_orders;') }
      ] },
      { type: 'syntax', notes: [
        T3('COUNT(*) counts the rows; MIN and MAX give the smallest and the largest value.', 'COUNT(*) で行を数え、MIN と MAX で最小と最大を出す。', 'COUNT(*) で {行|ぎょう}を {数|かぞ}え、MIN と MAX で いちばん {小|ちい}さい {値|あたい}と {大|おお}きい {値|あたい}を {出|だ}す。'),
        T3('MIN and MAX also work on dates: the first and the last day.', 'MIN と MAX は日付にも使える：最初の日と最後の日。', 'MIN と MAX は {日付|ひづけ}にも {使|つか}える：さいしょの {日|ひ}と さいごの {日|ひ}。'),
        T3('Name each column with AS so the result is easy to read.', 'AS で列に名前を付けると、結果が読みやすい。', 'AS で {列|れつ}に {名前|なまえ}を つけると、{結果|けっか}が よみやすい。')
      ] },
      { type: 'anim', cases: true, frames: [
        { label: T3('Orders', '注文', '{注文|ちゅうもん}'), covers: ['main'],
          cap: T3('The whole picture of the orders in one row.', '注文データの全体が、1 行でわかる。', '{注文|ちゅうもん} データの ぜんたいが、1{行|ぎょう}で わかる。'), sql: 'SELECT COUNT(*) AS n_rows,\n  MIN(amount) AS min_amount,\n  MAX(amount) AS max_amount,\n  MIN(order_date) AS first_date,\n  MAX(order_date) AS last_date\nFROM kumo_orders;', mark: 'COUNT(*) AS n_rows', table: R('SELECT COUNT(*) AS n_rows,   MIN(amount) AS min_amount,   MAX(amount) AS max_amount,   MIN(order_date) AS first_date,   MAX(order_date) AS last_date FROM kumo_orders;') },
        { label: T3('Customers', 'お客さん', 'おきゃくさん'),
          cap: T3('The same for kumo_customers: points and the day they joined.', 'kumo_customers でも同じ：ポイントと入会日。', 'kumo_customers でも おなじ：ポイントと にゅうかいび。'), sql: 'SELECT COUNT(*) AS n_rows,\n  MIN(points) AS min_points,\n  MAX(points) AS max_points,\n  MIN(joined_date) AS first_date,\n  MAX(joined_date) AS last_date\nFROM kumo_customers;', mark: 'MIN(joined_date)', table: R('SELECT COUNT(*) AS n_rows,   MIN(points) AS min_points,   MAX(points) AS max_points,   MIN(joined_date) AS first_date,   MAX(joined_date) AS last_date FROM kumo_customers;') }
      ] },
      { type: 'mistake', title: T3('The comma is missing', 'カンマを忘れる', 'カンマを わすれる'), expect: 'error',
        wrong: 'SELECT COUNT(*) AS n_rows\n  MIN(amount) AS min_amount\nFROM kumo_orders;', right: 'SELECT COUNT(*) AS n_rows,\n  MIN(amount) AS min_amount\nFROM kumo_orders;',
        why: T3('Without a comma after n_rows, SQL does not know where one column ends: an error.', 'n_rows のあとにカンマがないと、列の区切りがわからずエラーになる。', 'n_rows の あとに カンマが ないと、{列|れつ}の くぎりが わからず エラーに なる。') },
      { type: 'practice', items: [
        T3('Before analysing, check the size and the range: rows, smallest and largest values, first and last dates.', '分析の前に、大きさと範囲を確かめる：行の数、最小と最大、最初と最後の日付。', 'ぶんせきの まえに、{大|おお}きさと はんいを たしかめる：{行|ぎょう}の {数|かず}、いちばん {小|ちい}さい・{大|おお}きい {値|あたい}、さいしょと さいごの {日付|ひづけ}。'),
        T3('Strange values, like one huge order, often show up here.', 'とても大きな注文のような、おかしな値は、ここで見つかることが多い。', 'とても {大|おお}きな {注文|ちゅうもん}のような、おかしな {値|あたい}は、ここで みつかる ことが {多|おお}い。')] }
    ]
  },

  an_missing: {
    form: 3,
    goal: T3('Count missing values (NULL) and duplicates.', '欠けている値（NULL）と重なりを数える。', 'かけている {値|あたい}（NULL）と かさなりを {数|かぞ}える。'),
    slides: [
      { type: 'recap', before: T3('A1: COUNT, MIN and MAX gave the big picture of the data.', 'A1：COUNT・MIN・MAX で、データの全体をつかんだ。', 'A1：COUNT・MIN・MAX で、データの ぜんたいを つかんだ。'),
        today: T3('Today: count missing values (NULL) and duplicates.', '今日は、欠けている値（NULL）と重なりを数える。', '{今日|きょう}は、かけている {値|あたい}（NULL）と かさなりを {数|かぞ}える。') },
      { type: 'scene', who: WHO,
        ask: T3('“Some customers did not give an email. How many, and what share?”', '「メールを登録していないお客さんがいる。何人で、何 % ？」', '「メールを とうろく して いない おきゃくさんが いる。{何人|なんにん}で、なん% ？」'),
        table: R('SELECT customer_id, name, email FROM kumo_customers LIMIT 8;'),
        answer: 'SELECT COUNT(*) AS n_rows,\n  COUNT(email) AS filled,\n  COUNT(*) - COUNT(email) AS missing,\n  ROUND(100.0 * (COUNT(*) - COUNT(email)) / COUNT(*), 1) AS missing_pct\nFROM kumo_customers;' },
      { type: 'quiz', q: T3('How many customers have no email?', 'メールがないお客さんは何人？', 'メールが ない おきゃくさんは {何人|なんにん}？'),
        choices: ['32', '89', '121'],
        answer: e => String(one(e, 'SELECT COUNT(*) - COUNT(email) FROM kumo_customers;')),
        why: T3('COUNT(*) − COUNT(email): all customers minus the ones with an email.', 'COUNT(*) − COUNT(email)：全員から、メールがある人を引く。', 'COUNT(*) − COUNT(email)：ぜんいんから、メールが ある {人|ひと}を ひく。'),
        table: R('SELECT COUNT(*) AS n_rows, COUNT(email) AS filled, COUNT(*) - COUNT(email) AS missing FROM kumo_customers;') },
      { type: 'anim', title: T3('Counting what is missing', '欠けている値を数える', 'かけている {値|あたい}を {数|かぞ}える'), frames: [
        { cap: T3('COUNT(*) counts every row; COUNT(email) only the filled ones.', 'COUNT(*) は全部の行、COUNT(email) は値がある行だけを数える。', 'COUNT(*) は ぜんぶの {行|ぎょう}、COUNT(email) は {値|あたい}が ある {行|ぎょう}だけを {数|かぞ}える。'), sql: 'SELECT COUNT(*) AS n_rows,\n  COUNT(email) AS filled\nFROM kumo_customers;', mark: 'COUNT(email)',
          table: R('SELECT COUNT(*) AS n_rows,   COUNT(email) AS filled FROM kumo_customers;') },
        { cap: T3('The difference is the number of missing values.', 'その差が、欠けている値の数。', 'その さが、かけている {値|あたい}の {数|かず}。'), sql: 'SELECT COUNT(*) AS n_rows,\n  COUNT(email) AS filled,\n  COUNT(*) - COUNT(email) AS missing\nFROM kumo_customers;', mark: 'COUNT(*) - COUNT(email)',
          table: R('SELECT COUNT(*) AS n_rows,   COUNT(email) AS filled,   COUNT(*) - COUNT(email) AS missing FROM kumo_customers;') },
        { cap: T3('Share (%) = 100.0 × missing ÷ all rows.', '割合（%）＝ 100.0 × 欠けている数 ÷ 全部の行。', 'わりあい（%）＝ 100.0 × かけている {数|かず} ÷ ぜんぶの {行|ぎょう}。'), sql: 'SELECT COUNT(*) AS n_rows,\n  COUNT(email) AS filled,\n  COUNT(*) - COUNT(email) AS missing,\n  ROUND(100.0 * (COUNT(*) - COUNT(email)) / COUNT(*), 1) AS missing_pct\nFROM kumo_customers;', mark: '100.0 *',
          table: R('SELECT COUNT(*) AS n_rows,   COUNT(email) AS filled,   COUNT(*) - COUNT(email) AS missing,   ROUND(100.0 * (COUNT(*) - COUNT(email)) / COUNT(*), 1) AS missing_pct FROM kumo_customers;') }
      ] },
      { type: 'syntax', notes: [
        T3('COUNT(*) counts rows; COUNT(column) counts only filled values (not NULL).', 'COUNT(*) は行を数え、COUNT(列) は値がある行（NULL でない）だけを数える。', 'COUNT(*) は {行|ぎょう}を {数|かぞ}え、COUNT({列|れつ}) は {値|あたい}が ある {行|ぎょう}（NULL で ない）だけを {数|かぞ}える。'),
        T3('COUNT(*) − COUNT(column) = the number of missing values.', 'COUNT(*) − COUNT(列) ＝ 欠けている値の数。', 'COUNT(*) − COUNT({列|れつ}) ＝ かけている {値|あたい}の {数|かず}。'),
        T3('COUNT(DISTINCT column) counts each value once: fewer than COUNT(column) means duplicates.', 'COUNT(DISTINCT 列) は同じ値を 1 回だけ数える。COUNT(列) より少なければ、重なりがある。', 'COUNT(DISTINCT {列|れつ}) は おなじ {値|あたい}を 1{回|かい}だけ {数|かぞ}える。COUNT({列|れつ}) より すくなければ、かさなりが ある。')
      ] },
      { type: 'anim', cases: true, frames: [
        { label: T3('Missing values', '欠けている値', 'かけている {値|あたい}'), covers: ['main'],
          cap: T3('The share of customers without an email.', 'メールがないお客さんの割合。', 'メールが ない おきゃくさんの わりあい。'), sql: 'SELECT COUNT(*) AS n_rows,\n  COUNT(email) AS filled,\n  COUNT(*) - COUNT(email) AS missing,\n  ROUND(100.0 * (COUNT(*) - COUNT(email)) / COUNT(*), 1) AS missing_pct\nFROM kumo_customers;', mark: 'COUNT(*) - COUNT(email)', table: R('SELECT COUNT(*) AS n_rows,   COUNT(email) AS filled,   COUNT(*) - COUNT(email) AS missing,   ROUND(100.0 * (COUNT(*) - COUNT(email)) / COUNT(*), 1) AS missing_pct FROM kumo_customers;') },
        { label: T3('Duplicates', '重なり', 'かさなり'),
          cap: T3('COUNT(DISTINCT name) is smaller than COUNT(name): some names appear more than once.', 'COUNT(DISTINCT name) が COUNT(name) より小さい：同じ名前が 2 回以上ある。', 'COUNT(DISTINCT name) が COUNT(name) より {小|ちい}さい：おなじ {名前|なまえ}が 2{回|かい} いじょう ある。'), sql: 'SELECT COUNT(name) AS n_rows,\n  COUNT(DISTINCT name) AS unique_name\nFROM kumo_customers;', mark: 'COUNT(DISTINCT name)', table: R('SELECT COUNT(name) AS n_rows,   COUNT(DISTINCT name) AS unique_name FROM kumo_customers;') }
      ] },
      { type: 'mistake', title: T3('100 instead of 100.0', '100.0 ではなく 100 と書く', '100.0 では なく 100 と {書|か}く'), expect: 'rows',
        wrong: 'SELECT ROUND(100 * (COUNT(*) - COUNT(email)) / COUNT(*), 1) AS missing_pct\nFROM kumo_customers;', right: 'SELECT ROUND(100.0 * (COUNT(*) - COUNT(email)) / COUNT(*), 1) AS missing_pct\nFROM kumo_customers;',
        why: T3('With 100, the division is a division of whole numbers and the decimals are cut off. Write 100.0.', '100 だと整数どうしの割り算になり、小数が切り捨てられる。100.0 と書く。', '100 だと せいすうどうしの わりざんに なり、しょうすうが きりすてられる。100.0 と {書|か}く。') },
      { type: 'practice', items: [
        T3('COUNT(*) − COUNT(column): how many values are missing.', 'COUNT(*) − COUNT(列)：欠けている値の数。', 'COUNT(*) − COUNT({列|れつ})：かけている {値|あたい}の {数|かず}。'),
        T3('COUNT(DISTINCT column): how many different values.', 'COUNT(DISTINCT 列)：ちがう値がいくつあるか。', 'COUNT(DISTINCT {列|れつ})：ちがう {値|あたい}が いくつ あるか。')] }
    ]
  },

  an_spread: {
    form: 3,
    goal: T3('Measure the spread: the range and the standard deviation.', 'ばらつきを測る：範囲と標準偏差。', 'ばらつきを はかる：はんいと {標準偏差|ひょうじゅんへんさ}。'),
    slides: [
      { type: 'recap', before: T3('A3: the mean and the median showed the middle of the data.', 'A3：平均と中央値で、データの真ん中がわかった。', 'A3：{平均|へいきん}と {中央値|ちゅうおうち}で、データの まんなかが わかった。'),
        today: T3('Today: measure the spread: the range and the standard deviation.', '今日は、ばらつきを測る：範囲と標準偏差。', '{今日|きょう}は、ばらつきを はかる：はんいと {標準偏差|ひょうじゅんへんさ}。') },
      { type: 'scene', who: WHO,
        ask: T3('“Which store has the steadiest orders? Show the mean and the spread for each store.”', '「注文の金額がいちばん安定している店は？ 店ごとに平均とばらつきを見せて。」', '「{注文|ちゅうもん}の {金額|きんがく}が いちばん あんてい して いる {店|みせ}は？ {店|みせ}ごとに {平均|へいきん}と ばらつきを みせて。」'),
        table: R('SELECT store, order_id, amount FROM kumo_orders WHERE order_id <= 12 ORDER BY store;'),
        answer: 'SELECT store, COUNT(*) AS n,\n  ROUND(AVG(amount), 1) AS mean_amount,\n  ROUND(SQRT((SUM(amount * amount) - 1.0 * SUM(amount) * SUM(amount) / COUNT(*)) / (COUNT(*) - 1)), 1) AS sd_amount\nFROM kumo_orders\nGROUP BY store\nORDER BY sd_amount;' },
      { type: 'quiz', q: T3('Which store has the smallest standard deviation (the steadiest orders)?', '標準偏差がいちばん小さい（注文がいちばん安定している）店は？', '{標準偏差|ひょうじゅんへんさ}が いちばん {小|ちい}さい（{注文|ちゅうもん}が いちばん あんてい して いる）{店|みせ}は？'),
        choices: ['Sakae', 'Umeda', 'Online'],
        answer: e => one(e, 'SELECT store, COUNT(*) AS n,   ROUND(AVG(amount), 1) AS mean_amount,   ROUND(SQRT((SUM(amount * amount) - 1.0 * SUM(amount) * SUM(amount) / COUNT(*)) / (COUNT(*) - 1)), 1) AS sd_amount FROM kumo_orders GROUP BY store ORDER BY sd_amount LIMIT 1;'),
        why: T3('Sakae\'s orders stay close to its mean: the smallest spread.', 'Sakae の注文は平均の近くに集まっている：ばらつきがいちばん小さい。', 'Sakae の {注文|ちゅうもん}は {平均|へいきん}の ちかくに あつまって いる：ばらつきが いちばん {小|ちい}さい。'),
        table: R('SELECT store, COUNT(*) AS n,   ROUND(AVG(amount), 1) AS mean_amount,   ROUND(SQRT((SUM(amount * amount) - 1.0 * SUM(amount) * SUM(amount) / COUNT(*)) / (COUNT(*) - 1)), 1) AS sd_amount FROM kumo_orders GROUP BY store ORDER BY sd_amount;') },
      { type: 'anim', title: T3('From the mean to the spread', '平均からばらつきへ', '{平均|へいきん}から ばらつきへ'), frames: [
        { cap: T3('GROUP BY store: the number of orders and the mean.', 'GROUP BY store：注文の数と平均。', 'GROUP BY store：{注文|ちゅうもん}の {数|かず}と {平均|へいきん}。'), sql: 'SELECT store, COUNT(*) AS n,\n  ROUND(AVG(amount), 1) AS mean_amount\nFROM kumo_orders\nGROUP BY store;', mark: 'ROUND(AVG(amount), 1)',
          table: R('SELECT store, COUNT(*) AS n,   ROUND(AVG(amount), 1) AS mean_amount FROM kumo_orders GROUP BY store;') },
        { cap: T3('The range: MAX − MIN. One very large order makes it large.', '範囲：MAX − MIN。とても大きな注文が 1 つあるだけで大きくなる。', 'はんい：MAX − MIN。とても {大|おお}きな {注文|ちゅうもん}が 1つ あるだけで {大|おお}きく なる。'), sql: 'SELECT store,\n  MAX(amount) - MIN(amount) AS range_amount\nFROM kumo_orders\nGROUP BY store;', mark: 'MAX(amount) - MIN(amount)',
          table: R('SELECT store,   MAX(amount) - MIN(amount) AS range_amount FROM kumo_orders GROUP BY store;') },
        { cap: T3('The standard deviation: the typical distance from the mean. Smallest first.', '標準偏差：平均からのふつうの離れ方。小さい順。', '{標準偏差|ひょうじゅんへんさ}：{平均|へいきん}からの ふつうの はなれかた。{小|ちい}さい じゅん。'), sql: 'SELECT store, COUNT(*) AS n,\n  ROUND(AVG(amount), 1) AS mean_amount,\n  ROUND(SQRT((SUM(amount * amount) - 1.0 * SUM(amount) * SUM(amount) / COUNT(*)) / (COUNT(*) - 1)), 1) AS sd_amount\nFROM kumo_orders\nGROUP BY store\nORDER BY sd_amount;', mark: 'SQRT(',
          table: R('SELECT store, COUNT(*) AS n,   ROUND(AVG(amount), 1) AS mean_amount,   ROUND(SQRT((SUM(amount * amount) - 1.0 * SUM(amount) * SUM(amount) / COUNT(*)) / (COUNT(*) - 1)), 1) AS sd_amount FROM kumo_orders GROUP BY store ORDER BY sd_amount;') }
      ] },
      { type: 'syntax', notes: [
        T3('Range = MAX − MIN: quick, but one extreme value changes it a lot.', '範囲 ＝ MAX − MIN：かんたんだが、極端な値が 1 つあると大きく変わる。', 'はんい ＝ MAX − MIN：かんたんだが、きょくたんな {値|あたい}が 1つ あると {大|おお}きく かわる。'),
        T3('Standard deviation = SQRT((SUM(x·x) − SUM(x)·SUM(x) ÷ n) ÷ (n − 1)).', '標準偏差 ＝ SQRT((SUM(x·x) − SUM(x)·SUM(x) ÷ n) ÷ (n − 1))。', '{標準偏差|ひょうじゅんへんさ} ＝ SQRT((SUM(x·x) − SUM(x)·SUM(x) ÷ n) ÷ (n − 1))。'),
        T3('Divide by n − 1 for a sample, as Excel STDEV.S and pandas do.', '標本では n − 1 で割る（Excel の STDEV.S や pandas と同じ）。', 'ひょうほんでは n − 1 で わる（Excel の STDEV.S や pandas と おなじ）。')
      ] },
      { type: 'anim', cases: true, frames: [
        { label: T3('Standard deviation', '標準偏差', '{標準偏差|ひょうじゅんへんさ}'), covers: ['main'],
          cap: T3('The typical distance from the mean, for each store.', '店ごとの、平均からのふつうの離れ方。', '{店|みせ}ごとの、{平均|へいきん}からの ふつうの はなれかた。'), sql: 'SELECT store, COUNT(*) AS n,\n  ROUND(AVG(amount), 1) AS mean_amount,\n  ROUND(SQRT((SUM(amount * amount) - 1.0 * SUM(amount) * SUM(amount) / COUNT(*)) / (COUNT(*) - 1)), 1) AS sd_amount\nFROM kumo_orders\nGROUP BY store\nORDER BY sd_amount;', mark: '(COUNT(*) - 1)', table: R('SELECT store, COUNT(*) AS n,   ROUND(AVG(amount), 1) AS mean_amount,   ROUND(SQRT((SUM(amount * amount) - 1.0 * SUM(amount) * SUM(amount) / COUNT(*)) / (COUNT(*) - 1)), 1) AS sd_amount FROM kumo_orders GROUP BY store ORDER BY sd_amount;') },
        { label: T3('Range', '範囲', 'はんい'),
          cap: T3('MAX − MIN for each store, smallest first.', '店ごとの MAX − MIN、小さい順。', '{店|みせ}ごとの MAX − MIN、{小|ちい}さい じゅん。'), sql: 'SELECT store, MIN(amount) AS min_amount,\n  MAX(amount) AS max_amount,\n  MAX(amount) - MIN(amount) AS range_amount\nFROM kumo_orders\nGROUP BY store\nORDER BY range_amount;', mark: 'MAX(amount) - MIN(amount)', table: R('SELECT store, MIN(amount) AS min_amount,   MAX(amount) AS max_amount,   MAX(amount) - MIN(amount) AS range_amount FROM kumo_orders GROUP BY store ORDER BY range_amount;') }
      ] },
      { type: 'mistake', title: T3('Dividing by n', 'n で割る', 'n で わる'), expect: 'rows',
        wrong: 'SELECT store, COUNT(*) AS n,\n  ROUND(AVG(amount), 1) AS mean_amount,\n  ROUND(SQRT((SUM(amount * amount) - 1.0 * SUM(amount) * SUM(amount) / COUNT(*)) / COUNT(*)), 1) AS sd_amount\nFROM kumo_orders\nGROUP BY store\nORDER BY sd_amount;', right: 'SELECT store, COUNT(*) AS n,\n  ROUND(AVG(amount), 1) AS mean_amount,\n  ROUND(SQRT((SUM(amount * amount) - 1.0 * SUM(amount) * SUM(amount) / COUNT(*)) / (COUNT(*) - 1)), 1) AS sd_amount\nFROM kumo_orders\nGROUP BY store\nORDER BY sd_amount;',
        why: T3('Dividing by n gives a slightly smaller value than Excel STDEV.S and pandas. For a sample, divide by n − 1.', 'n で割ると、Excel の STDEV.S や pandas より少し小さい値になる。標本では n − 1 で割る。', 'n で わると、Excel の STDEV.S や pandas より すこし {小|ちい}さい {値|あたい}に なる。ひょうほんでは n − 1 で わる。') },
      { type: 'practice', items: [
        T3('Two groups can have the same mean and a very different spread.', '平均が同じでも、ばらつきが大きくちがうことがある。', '{平均|へいきん}が おなじでも、ばらつきが {大|おお}きく ちがう ことが ある。'),
        T3('Look at the mean and the standard deviation together.', '平均と標準偏差は、いっしょに見る。', '{平均|へいきん}と {標準偏差|ひょうじゅんへんさ}は、いっしょに {見|み}る。')] }
    ]
  },

  an_zscore: {
    form: 3,
    goal: T3('Standard scores (z): how unusual is a value?', '標準得点（z）：その値はどれだけめずらしい？', 'ひょうじゅん とくてん（z）：その {値|あたい}は どれだけ めずらしい？'),
    slides: [
      { type: 'recap', before: T3('A5: a frequency table showed where most values are.', 'A5：度数分布表で、値が多い所がわかった。', 'A5：{度数分布表|どすうぶんぷひょう}で、{値|あたい}が {多|おお}い ところが わかった。'),
        today: T3('Today: standard scores (z) show how unusual a value is.', '今日は、標準得点（z）で、値がどれだけめずらしいかを見る。', '{今日|きょう}は、ひょうじゅん とくてん（z）で、{値|あたい}が どれだけ めずらしいかを {見|み}る。') },
      { type: 'scene', who: WHO,
        ask: T3('“Are some orders unusually large? Find them.”', '「ふつうではない大きな注文はある？ 見つけて。」', '「ふつうでは ない {大|おお}きな {注文|ちゅうもん}は ある？ みつけて。」'),
        table: R('SELECT order_id, amount FROM kumo_orders ORDER BY amount DESC LIMIT 6;'),
        answer: 'SELECT order_id, amount,\n  ROUND((amount - 5351.4) / 5214.0, 2) AS z\nFROM kumo_orders\nORDER BY z DESC\nLIMIT 5;' },
      { type: 'quiz', q: T3('An order has z = 3. What does that mean?', 'z = 3 の注文。どういう意味？', 'z = 3 の {注文|ちゅうもん}。どういう いみ？'),
        choices: [T3('3 times the mean', '平均の 3 倍', '{平均|へいきん}の 3{倍|ばい}'), T3('3 standard deviations above the mean', '平均より標準偏差 3 つ分上', '{平均|へいきん}より {標準偏差|ひょうじゅんへんさ} 3つぶん {上|うえ}'), T3('3 yen above the mean', '平均より 3 円上', '{平均|へいきん}より 3{円|えん} {上|うえ}')],
        answer: 1,
        why: T3('z counts standard deviations from the mean. |z| of 2 or more is rare.', 'z は「平均から標準偏差いくつ分か」。|z| が 2 以上はめずらしい。', 'z は「{平均|へいきん}から {標準偏差|ひょうじゅんへんさ} いくつぶんか」。|z| が 2 いじょうは めずらしい。') },
      { type: 'anim', title: T3('From an amount to a z', '金額から z へ', '{金額|きんがく}から z へ'), frames: [
        { cap: T3('First the mean and the standard deviation of all orders.', 'まず、全部の注文の平均と標準偏差。', 'まず、ぜんぶの {注文|ちゅうもん}の {平均|へいきん}と {標準偏差|ひょうじゅんへんさ}。'), sql: 'SELECT ROUND(AVG(amount), 1) AS mean,\n  ROUND(SQRT((SUM(amount * amount) - 1.0 * SUM(amount) * SUM(amount) / COUNT(*)) / (COUNT(*) - 1)), 1) AS sd\nFROM kumo_orders;', mark: 'AVG(amount)',
          table: R('SELECT ROUND(AVG(amount), 1) AS mean,   ROUND(SQRT((SUM(amount * amount) - 1.0 * SUM(amount) * SUM(amount) / COUNT(*)) / (COUNT(*) - 1)), 1) AS sd FROM kumo_orders;') },
        { cap: T3('z = (value − mean) ÷ standard deviation, for each order. Largest first.', 'z ＝（値 − 平均）÷ 標準偏差 を、注文ごとに。大きい順。', 'z ＝（{値|あたい} − {平均|へいきん}）÷ {標準偏差|ひょうじゅんへんさ} を、{注文|ちゅうもん}ごとに。{大|おお}きい じゅん。'), sql: 'SELECT order_id, amount,\n  ROUND((amount - 5351.4) / 5214.0, 2) AS z\nFROM kumo_orders\nORDER BY z DESC\nLIMIT 5;', mark: '(amount - 5351.4) / 5214.0',
          table: R('SELECT order_id, amount,   ROUND((amount - 5351.4) / 5214.0, 2) AS z FROM kumo_orders ORDER BY z DESC LIMIT 5;') }
      ] },
      { type: 'syntax', notes: [
        T3('z = (value − mean) ÷ standard deviation.', 'z ＝（値 − 平均）÷ 標準偏差。', 'z ＝（{値|あたい} − {平均|へいきん}）÷ {標準偏差|ひょうじゅんへんさ}。'),
        T3('z above 0: above the mean; below 0: below it.', 'z が 0 より大きければ平均より上、小さければ下。', 'z が 0 より {大|おお}きければ {平均|へいきん}より {上|うえ}、{小|ちい}さければ {下|した}。'),
        T3('|z| of 2 or more is rare: check those values as possible outliers (ABS gives |z|).', '|z| が 2 以上はめずらしい：外れ値かもしれないので確かめる（|z| は ABS で）。', '|z| が 2 いじょうは めずらしい：はずれちかも しれないので たしかめる（|z| は ABS で）。')
      ] },
      { type: 'anim', cases: true, frames: [
        { label: T3('The largest z', 'z の大きい順', 'z の {大|おお}きい じゅん'), covers: ['main'],
          cap: T3('The 5 orders farthest above the mean.', '平均からいちばん上に離れた 5 件。', '{平均|へいきん}から いちばん {上|うえ}に はなれた 5{件|けん}。'), sql: 'SELECT order_id, amount,\n  ROUND((amount - 5351.4) / 5214.0, 2) AS z\nFROM kumo_orders\nORDER BY z DESC\nLIMIT 5;', mark: 'ORDER BY z DESC', table: R('SELECT order_id, amount,   ROUND((amount - 5351.4) / 5214.0, 2) AS z FROM kumo_orders ORDER BY z DESC LIMIT 5;') },
        { label: T3('How many outliers', '外れ値の数', 'はずれちの {数|かず}'),
          cap: T3('COUNT the orders with |z| of 2 or more.', '|z| が 2 以上の注文を数える。', '|z| が 2 いじょうの {注文|ちゅうもん}を {数|かぞ}える。'), sql: 'SELECT COUNT(*) AS outliers\nFROM kumo_orders\nWHERE ABS(amount - 5351.4) / 5214.0 >= 2;', mark: 'ABS(amount - 5351.4) / 5214.0 >= 2', table: R('SELECT COUNT(*) AS outliers FROM kumo_orders WHERE ABS(amount - 5351.4) / 5214.0 >= 2;') }
      ] },
      { type: 'mistake', title: T3('Forgetting the parentheses', '（ ）を忘れる', '（ ）を わすれる'), expect: 'rows',
        wrong: 'SELECT order_id, amount,\n  ROUND(amount - 5351.4 / 5214.0, 2) AS z\nFROM kumo_orders\nORDER BY z DESC\nLIMIT 5;', right: 'SELECT order_id, amount,\n  ROUND((amount - 5351.4) / 5214.0, 2) AS z\nFROM kumo_orders\nORDER BY z DESC\nLIMIT 5;',
        why: T3('Division comes before subtraction: without ( ), only the mean is divided.', '割り算は引き算より先：（ ）がないと、平均だけが割られてしまう。', 'わりざんは ひきざんより さき：（ ）が ないと、{平均|へいきん}だけが わられて しまう。') },
      { type: 'practice', items: [
        T3('z tells how many standard deviations a value is from the mean.', 'z は、値が平均から標準偏差いくつ分離れているかを表す。', 'z は、{値|あたい}が {平均|へいきん}から {標準偏差|ひょうじゅんへんさ} いくつぶん はなれて いるかを あらわす。'),
        T3('Check values with |z| of 2 or more before you remove them: they may be real.', '|z| が 2 以上の値は、消す前に確かめる：本当の値かもしれない。', '|z| が 2 いじょうの {値|あたい}は、けす まえに たしかめる：ほんとうの {値|あたい}かも しれない。')] }
    ]
  },

  an_corr: {
    form: 3,
    goal: T3('The relationship between two numbers: the correlation r.', '2 つの数の関係：相関係数 r。', '2つの {数|かず}の かんけい：そうかん けいすう r。'),
    slides: [
      { type: 'recap', before: T3('A8: we followed the sales month by month.', 'A8：月ごとの売上の変化を追った。', 'A8：{月|つき}ごとの うりあげの へんかを おった。'),
        today: T3('Today: the correlation r shows how two numbers move together.', '今日は、相関係数 r で、2 つの数がいっしょに動くかを見る。', '{今日|きょう}は、そうかん けいすう r で、2つの {数|かず}が いっしょに {動|うご}くかを {見|み}る。') },
      { type: 'scene', who: WHO,
        ask: T3('“Do customers who stay longer spend more?”', '「長く店にいるお客さんほど、たくさん買う？」', '「ながく {店|みせ}に いる おきゃくさんほど、たくさん かう？」'),
        table: R('SELECT order_id, stay_min, amount FROM kumo_orders WHERE order_id <= 10;'),
        answer: 'SELECT COUNT(*) AS n,\n  ROUND(SUM((amount - m.mx) * (stay_min - m.my))\n    / SQRT(SUM((amount - m.mx) * (amount - m.mx)) * SUM((stay_min - m.my) * (stay_min - m.my))), 3) AS r\nFROM kumo_orders,\n  (SELECT AVG(amount) AS mx, AVG(stay_min) AS my FROM kumo_orders) AS m;' },
      { type: 'quiz', q: T3('For amount and stay_min, r is close to 1. What does it mean?', 'amount と stay_min の r は 1 に近い。どういう意味？', 'amount と stay_min の r は 1 に ちかい。どういう いみ？'),
        choices: [T3('Longer stays tend to have larger amounts', '長くいるほど、金額が大きい傾向がある', 'ながく いるほど、{金額|きんがく}が {大|おお}きい けいこうが ある'), T3('A long stay causes a large amount', '長くいることが、金額が大きい原因だ', 'ながく いる ことが、{金額|きんがく}が {大|おお}きい げんいんだ'), T3('There is no relationship', '関係はない', 'かんけいは ない')],
        answer: 0,
        why: T3('r near 1: when one is large, the other tends to be large. It does not show a cause.', 'r が 1 に近い：片方が大きいと、もう片方も大きい傾向。原因まではわからない。', 'r が 1 に ちかい：かたほうが {大|おお}きいと、もう かたほうも {大|おお}きい けいこう。げんいんまでは わからない。'),
        table: R('SELECT COUNT(*) AS n,   ROUND(SUM((amount - m.mx) * (stay_min - m.my))     / SQRT(SUM((amount - m.mx) * (amount - m.mx)) * SUM((stay_min - m.my) * (stay_min - m.my))), 3) AS r FROM kumo_orders,   (SELECT AVG(amount) AS mx, AVG(stay_min) AS my FROM kumo_orders) AS m;') },
      { type: 'anim', title: T3('How r is calculated', 'r の求め方', 'r の {求|もと}めかた'), frames: [
        { cap: T3('First the mean of each column.', 'まず、それぞれの列の平均。', 'まず、それぞれの {列|れつ}の {平均|へいきん}。'), sql: 'SELECT AVG(amount) AS mx,\n  AVG(stay_min) AS my\nFROM kumo_orders;', mark: 'AVG(stay_min)',
          table: R('SELECT AVG(amount) AS mx,   AVG(stay_min) AS my FROM kumo_orders;') },
        { cap: T3('r = SUM of (x − mean) × (y − mean), divided by SQRT of the two sums of squares. It is between −1 and 1.', 'r ＝（x − 平均）×（y − 平均）の合計 ÷ 2 つの 2 乗の合計の SQRT。−1 から 1 の間。', 'r ＝（x − {平均|へいきん}）×（y − {平均|へいきん}）の ごうけい ÷ 2つの 2じょうの ごうけいの SQRT。−1 から 1 の あいだ。'), sql: 'SELECT COUNT(*) AS n,\n  ROUND(SUM((amount - m.mx) * (stay_min - m.my))\n    / SQRT(SUM((amount - m.mx) * (amount - m.mx)) * SUM((stay_min - m.my) * (stay_min - m.my))), 3) AS r\nFROM kumo_orders,\n  (SELECT AVG(amount) AS mx, AVG(stay_min) AS my FROM kumo_orders) AS m;', mark: 'SQRT(',
          table: R('SELECT COUNT(*) AS n,   ROUND(SUM((amount - m.mx) * (stay_min - m.my))     / SQRT(SUM((amount - m.mx) * (amount - m.mx)) * SUM((stay_min - m.my) * (stay_min - m.my))), 3) AS r FROM kumo_orders,   (SELECT AVG(amount) AS mx, AVG(stay_min) AS my FROM kumo_orders) AS m;') }
      ] },
      { type: 'syntax', notes: [
        T3('r is between −1 and 1. Near 1: up together; near −1: one up, one down; near 0: no straight-line relationship.', 'r は −1 から 1。1 に近い：いっしょに上がる。−1 に近い：片方が上がると片方は下がる。0 に近い：直線の関係はない。', 'r は −1 から 1。1 に ちかい：いっしょに あがる。−1 に ちかい：かたほうが あがると かたほうは さがる。0 に ちかい：ちょくせんの かんけいは ない。'),
        T3('Put the two means in a subquery (m), then use m.mx and m.my.', '2 つの平均を副問い合わせ（m）に入れて、m.mx と m.my で使う。', '2つの {平均|へいきん}を ふくといあわせ（m）に いれて、m.mx と m.my で {使|つか}う。'),
        T3('A strong correlation is not a cause.', '相関が強くても、原因とは限らない。', 'そうかんが つよくても、げんいんとは かぎらない。')
      ] },
      { type: 'anim', cases: true, frames: [
        { label: T3('Stay and amount', '滞在時間と金額', 'たいざい じかんと {金額|きんがく}'), covers: ['main'],
          cap: T3('r for amount and stay_min: close to 1.', 'amount と stay_min の r：1 に近い。', 'amount と stay_min の r：1 に ちかい。'), sql: 'SELECT COUNT(*) AS n,\n  ROUND(SUM((amount - m.mx) * (stay_min - m.my))\n    / SQRT(SUM((amount - m.mx) * (amount - m.mx)) * SUM((stay_min - m.my) * (stay_min - m.my))), 3) AS r\nFROM kumo_orders,\n  (SELECT AVG(amount) AS mx, AVG(stay_min) AS my FROM kumo_orders) AS m;', mark: 'AS r', table: R('SELECT COUNT(*) AS n,   ROUND(SUM((amount - m.mx) * (stay_min - m.my))     / SQRT(SUM((amount - m.mx) * (amount - m.mx)) * SUM((stay_min - m.my) * (stay_min - m.my))), 3) AS r FROM kumo_orders,   (SELECT AVG(amount) AS mx, AVG(stay_min) AS my FROM kumo_orders) AS m;') },
        { label: T3('Items and amount', '品数と金額', 'しなかずと {金額|きんがく}'),
          cap: T3('The same for items and amount: close to 0, no straight-line relationship.', 'items と amount でも同じように：0 に近く、直線の関係はない。', 'items と amount でも おなじように：0 に ちかく、ちょくせんの かんけいは ない。'), sql: 'SELECT COUNT(*) AS n,\n  ROUND(SUM((amount - m.mx) * (items - m.my))\n    / SQRT(SUM((amount - m.mx) * (amount - m.mx)) * SUM((items - m.my) * (items - m.my))), 3) AS r\nFROM kumo_orders,\n  (SELECT AVG(amount) AS mx, AVG(items) AS my FROM kumo_orders) AS m;', mark: 'AVG(items)', table: R('SELECT COUNT(*) AS n,   ROUND(SUM((amount - m.mx) * (items - m.my))     / SQRT(SUM((amount - m.mx) * (amount - m.mx)) * SUM((items - m.my) * (items - m.my))), 3) AS r FROM kumo_orders,   (SELECT AVG(amount) AS mx, AVG(items) AS my FROM kumo_orders) AS m;') }
      ] },
      { type: 'mistake', title: T3('Forgetting the means', '平均を引き忘れる', '{平均|へいきん}を ひきわすれる'), expect: 'rows',
        wrong: 'SELECT ROUND(SUM(amount * stay_min)\n    / SQRT(SUM(amount * amount) * SUM(stay_min * stay_min)), 3) AS r\nFROM kumo_orders;', right: 'SELECT ROUND(SUM((amount - m.mx) * (stay_min - m.my))\n    / SQRT(SUM((amount - m.mx) * (amount - m.mx)) * SUM((stay_min - m.my) * (stay_min - m.my))), 3) AS r\nFROM kumo_orders,\n  (SELECT AVG(amount) AS mx, AVG(stay_min) AS my FROM kumo_orders) AS m;',
        why: T3('Without − mean, the result is not r: it comes out large even when there is little relationship.', '平均を引かないと r にならない：関係が弱くても大きな値が出てしまう。', '{平均|へいきん}を ひかないと r に ならない：かんけいが よわくても {大|おお}きな {値|あたい}が {出|で}て しまう。') },
      { type: 'practice', items: [
        T3('r near 1 or −1: a strong straight-line relationship; near 0: none.', 'r が 1 か −1 に近い：強い直線の関係。0 に近い：関係はない。', 'r が 1 か −1 に ちかい：つよい ちょくせんの かんけい。0 に ちかい：かんけいは ない。'),
        T3('Correlation is not cause: think of other reasons too.', '相関は原因ではない：ほかの理由も考える。', 'そうかんは げんいんでは ない：ほかの りゆうも かんがえる。')] }
    ]
  },

  an_join: {
    form: 3,
    goal: T3('Analyse two tables together: JOIN, then GROUP BY.', '2 つの表をいっしょに分析する：JOIN してから GROUP BY。', '2つの {表|ひょう}を いっしょに ぶんせき する：JOIN してから GROUP BY。'),
    slides: [
      { type: 'recap', before: T3('A10: ROW_NUMBER found the first of each group.', 'A10：ROW_NUMBER で、各グループの 1 位を出した。', 'A10：ROW_NUMBER で、それぞれの グループの 1いを {出|だ}した。'),
        today: T3('Today: analyse two tables together with JOIN.', '今日は、JOIN で 2 つの表をいっしょに分析する。', '{今日|きょう}は、JOIN で 2つの {表|ひょう}を いっしょに ぶんせき する。') },
      { type: 'scene', who: WHO,
        ask: T3('“Which plan\'s members spend the most? The plan is in kumo_accounts, the orders are in kumo_orders.”', '「どのプランの会員がいちばん買っている？ プランは kumo_accounts に、注文は kumo_orders にある。」', '「どの プランの かいいんが いちばん かって いる？ プランは kumo_accounts に、{注文|ちゅうもん}は kumo_orders に ある。」'),
        table: R('SELECT customer_id, plan FROM kumo_accounts LIMIT 6;'),
        answer: 'SELECT kumo_accounts.plan, COUNT(*) AS n,\n  SUM(kumo_orders.amount) AS total_amount,\n  ROUND(AVG(kumo_orders.amount), 1) AS mean_amount\nFROM kumo_orders\nINNER JOIN kumo_accounts\nON kumo_orders.customer_id = kumo_accounts.customer_id\nGROUP BY kumo_accounts.plan\nORDER BY total_amount DESC;' },
      { type: 'quiz', q: T3('Which plan has the largest total amount?', '合計金額がいちばん大きいプランは？', 'ごうけい {金額|きんがく}が いちばん {大|おお}きい プランは？'),
        choices: ['Regular', 'Gold', 'Premium'],
        answer: e => one(e, 'SELECT kumo_accounts.plan, COUNT(*) AS n,   SUM(kumo_orders.amount) AS total_amount,   ROUND(AVG(kumo_orders.amount), 1) AS mean_amount FROM kumo_orders INNER JOIN kumo_accounts ON kumo_orders.customer_id = kumo_accounts.customer_id GROUP BY kumo_accounts.plan ORDER BY total_amount DESC LIMIT 1;'),
        why: T3('Regular has the most orders, so the largest total. Compare the mean too.', 'Regular は注文が多いので、合計がいちばん大きい。平均も比べる。', 'Regular は {注文|ちゅうもん}が {多|おお}いので、ごうけいが いちばん {大|おお}きい。{平均|へいきん}も くらべる。'),
        table: R('SELECT kumo_accounts.plan, COUNT(*) AS n,   SUM(kumo_orders.amount) AS total_amount,   ROUND(AVG(kumo_orders.amount), 1) AS mean_amount FROM kumo_orders INNER JOIN kumo_accounts ON kumo_orders.customer_id = kumo_accounts.customer_id GROUP BY kumo_accounts.plan ORDER BY total_amount DESC;') },
      { type: 'anim', title: T3('Join, then group', 'つないでからまとめる', 'つないでから まとめる'), frames: [
        { cap: T3('JOIN the orders to the accounts on customer_id: each order gets its plan.', 'customer_id で注文とアカウントをつなぐ：注文ごとにプランがつく。', 'customer_id で {注文|ちゅうもん}と アカウントを つなぐ：{注文|ちゅうもん}ごとに プランが つく。'), sql: 'SELECT kumo_orders.order_id, kumo_orders.amount, kumo_accounts.plan\nFROM kumo_orders\nINNER JOIN kumo_accounts\nON kumo_orders.customer_id = kumo_accounts.customer_id\nLIMIT 8;', mark: 'INNER JOIN kumo_accounts',
          table: R('SELECT kumo_orders.order_id, kumo_orders.amount, kumo_accounts.plan FROM kumo_orders INNER JOIN kumo_accounts ON kumo_orders.customer_id = kumo_accounts.customer_id LIMIT 8;') },
        { cap: T3('GROUP BY plan: the count, the total and the mean of each plan.', 'GROUP BY plan：プランごとの件数・合計・平均。', 'GROUP BY plan：プランごとの {件数|けんすう}・ごうけい・{平均|へいきん}。'), sql: 'SELECT kumo_accounts.plan, COUNT(*) AS n,\n  SUM(kumo_orders.amount) AS total_amount,\n  ROUND(AVG(kumo_orders.amount), 1) AS mean_amount\nFROM kumo_orders\nINNER JOIN kumo_accounts\nON kumo_orders.customer_id = kumo_accounts.customer_id\nGROUP BY kumo_accounts.plan\nORDER BY total_amount DESC;', mark: 'GROUP BY kumo_accounts.plan',
          table: R('SELECT kumo_accounts.plan, COUNT(*) AS n,   SUM(kumo_orders.amount) AS total_amount,   ROUND(AVG(kumo_orders.amount), 1) AS mean_amount FROM kumo_orders INNER JOIN kumo_accounts ON kumo_orders.customer_id = kumo_accounts.customer_id GROUP BY kumo_accounts.plan ORDER BY total_amount DESC;') }
      ] },
      { type: 'syntax', notes: [
        T3('JOIN the two tables on the person\'s code (customer_id).', '人のコード（customer_id）で 2 つの表をつなぐ。', '{人|ひと}の コード（customer_id）で 2つの {表|ひょう}を つなぐ。'),
        T3('Then GROUP BY a column of the people (plan).', 'そのあと、人の表の列（plan）で GROUP BY する。', 'その あと、{人|ひと}の {表|ひょう}の {列|れつ}（plan）で GROUP BY する。'),
        T3('LEFT JOIN … WHERE … IS NULL finds people who never appear.', 'LEFT JOIN … WHERE … IS NULL で、一度も出てこない人を見つける。', 'LEFT JOIN … WHERE … IS NULL で、いちども {出|で}て こない {人|ひと}を みつける。')
      ] },
      { type: 'anim', cases: true, frames: [
        { label: T3('Per plan', 'プランごと', 'プランごと'), covers: ['main'],
          cap: T3('The total and the mean of each plan.', 'プランごとの合計と平均。', 'プランごとの ごうけいと {平均|へいきん}。'), sql: 'SELECT kumo_accounts.plan, COUNT(*) AS n,\n  SUM(kumo_orders.amount) AS total_amount,\n  ROUND(AVG(kumo_orders.amount), 1) AS mean_amount\nFROM kumo_orders\nINNER JOIN kumo_accounts\nON kumo_orders.customer_id = kumo_accounts.customer_id\nGROUP BY kumo_accounts.plan\nORDER BY total_amount DESC;', mark: 'SUM(kumo_orders.amount)', table: R('SELECT kumo_accounts.plan, COUNT(*) AS n,   SUM(kumo_orders.amount) AS total_amount,   ROUND(AVG(kumo_orders.amount), 1) AS mean_amount FROM kumo_orders INNER JOIN kumo_accounts ON kumo_orders.customer_id = kumo_accounts.customer_id GROUP BY kumo_accounts.plan ORDER BY total_amount DESC;') },
        { label: T3('No orders', '注文がない人', '{注文|ちゅうもん}が ない {人|ひと}'),
          cap: T3('Accounts with no order at all: LEFT JOIN and IS NULL.', '一度も注文していないアカウント：LEFT JOIN と IS NULL。', 'いちども {注文|ちゅうもん} して いない アカウント：LEFT JOIN と IS NULL。'), sql: 'SELECT kumo_accounts.customer_id, kumo_accounts.plan\nFROM kumo_accounts\nLEFT JOIN kumo_orders\nON kumo_accounts.customer_id = kumo_orders.customer_id\nWHERE kumo_orders.order_id IS NULL;', mark: 'WHERE kumo_orders.order_id IS NULL', table: R('SELECT kumo_accounts.customer_id, kumo_accounts.plan FROM kumo_accounts LEFT JOIN kumo_orders ON kumo_accounts.customer_id = kumo_orders.customer_id WHERE kumo_orders.order_id IS NULL;') }
      ] },
      { type: 'mistake', title: T3('The column name without the table', '表名を付けない', '{表|ひょう}の {名前|なまえ}を つけない'), expect: 'error',
        wrong: 'SELECT plan, COUNT(*) AS n\nFROM kumo_orders\nINNER JOIN kumo_accounts\nON customer_id = customer_id\nGROUP BY plan;', right: 'SELECT plan, COUNT(*) AS n\nFROM kumo_orders\nINNER JOIN kumo_accounts\nON kumo_orders.customer_id = kumo_accounts.customer_id\nGROUP BY plan;',
        why: T3('Both tables have customer_id, so SQL does not know which one you mean: an error. Write kumo_orders.customer_id = kumo_accounts.customer_id.', 'customer_id はどちらの表にもあるので、どちらの列かわからずエラーになる。kumo_orders.customer_id = kumo_accounts.customer_id と書く。', 'customer_id は どちらの {表|ひょう}にも あるので、どちらの {列|れつ}か わからず エラーに なる。kumo_orders.customer_id = kumo_accounts.customer_id と {書|か}く。') },
      { type: 'practice', items: [
        T3('JOIN on the code, then GROUP BY the column of the people.', 'コードでつないでから、人の表の列で GROUP BY する。', 'コードで つないでから、{人|ひと}の {表|ひょう}の {列|れつ}で GROUP BY する。'),
        T3('Look at the count, the total and the mean together.', '件数・合計・平均をいっしょに見る。', '{件数|けんすう}・ごうけい・{平均|へいきん}を いっしょに {見|み}る。')] }
    ]
  },

  an_read: {
    form: 3,
    goal: T3('Read the results correctly before you decide.', '決める前に、結果を正しく読む。', 'きめる まえに、{結果|けっか}を ただしく よむ。'),
    slides: [
      { type: 'recap', before: T3('A12: we tidied the data before counting it.', 'A12：数える前に、データを整えた。', 'A12：{数|かぞ}える まえに、データを ととのえた。'),
        today: T3('Today: read the results correctly before you decide.', '今日は、決める前に、結果を正しく読む。', '{今日|きょう}は、きめる まえに、{結果|けっか}を ただしく よむ。') },
      { type: 'scene', who: WHO,
        ask: T3('“The mean order is over 5000 yen. So most customers spend over 5000, right?”', '「平均が 5000 円をこえているから、ほとんどのお客さんは 5000 円以上買っている、よね？」', '「{平均|へいきん}が 5000{円|えん}を こえて いるから、ほとんどの おきゃくさんは 5000{円|えん} いじょう かって いる、よね？」'),
        table: R('SELECT ROUND(AVG(amount), 1) AS mean_amount,   (SELECT amount FROM kumo_orders ORDER BY amount LIMIT 1 OFFSET 200) AS median_amount,   MAX(amount) AS max_amount FROM kumo_orders;'),
        answer: 'SELECT COUNT(*) AS n,\n  SUM(CASE WHEN amount >= 5000 THEN 1 ELSE 0 END) AS over_5000\nFROM kumo_orders;' },
      { type: 'quiz', q: T3('Is the manager right?', '店長の考えは正しい？', '{店長|てんちょう}の かんがえは ただしい？'),
        choices: [T3('Yes', 'はい', 'はい'), T3('No: the median is lower, so most orders are smaller', 'いいえ：中央値のほうが低いので、多くの注文はもっと小さい', 'いいえ：{中央値|ちゅうおうち}の ほうが ひくいので、おおくの {注文|ちゅうもん}は もっと {小|ちい}さい'), T3('We cannot tell', 'わからない', 'わからない')],
        answer: 1,
        why: T3('A few very large orders pull the mean up. Half of the orders are below the median.', 'とても大きな注文が少しあると、平均は上がる。注文の半分は中央値より下。', 'とても {大|おお}きな {注文|ちゅうもん}が すこし あると、{平均|へいきん}は あがる。{注文|ちゅうもん}の はんぶんは {中央値|ちゅうおうち}より {下|した}。') },
      { type: 'anim', title: T3('Checking the claim', '考えを確かめる', 'かんがえを たしかめる'), frames: [
        { cap: T3('The mean, the median and the largest order side by side.', '平均・中央値・最大を並べる。', '{平均|へいきん}・{中央値|ちゅうおうち}・いちばん {大|おお}きい {注文|ちゅうもん}を ならべる。'), sql: 'SELECT ROUND(AVG(amount), 1) AS mean_amount,\n  (SELECT amount FROM kumo_orders ORDER BY amount LIMIT 1 OFFSET 200) AS median_amount,\n  MAX(amount) AS max_amount\nFROM kumo_orders;', mark: 'OFFSET 200',
          table: R('SELECT ROUND(AVG(amount), 1) AS mean_amount,   (SELECT amount FROM kumo_orders ORDER BY amount LIMIT 1 OFFSET 200) AS median_amount,   MAX(amount) AS max_amount FROM kumo_orders;') },
        { cap: T3('How many orders are 5000 or more? Fewer than half.', '5000 円以上の注文はいくつ？ 半分より少ない。', '5000{円|えん} いじょうの {注文|ちゅうもん}は いくつ？ はんぶんより すくない。'), sql: 'SELECT COUNT(*) AS n,\n  SUM(CASE WHEN amount >= 5000 THEN 1 ELSE 0 END) AS over_5000\nFROM kumo_orders;', mark: 'amount >= 5000',
          table: R('SELECT COUNT(*) AS n,   SUM(CASE WHEN amount >= 5000 THEN 1 ELSE 0 END) AS over_5000 FROM kumo_orders;') }
      ] },
      { type: 'anim', cases: true, frames: [
        { label: T3('A share, not a count', '件数ではなく割合', '{件数|けんすう}では なく わりあい'), covers: ['main'],
          cap: T3('Compare the %, not the counts: a big store has more of everything.', '件数ではなく % で比べる：大きい店は何でも多い。', '{件数|けんすう}では なく % で くらべる：{大|おお}きい {店|みせ}は なんでも {多|おお}い。'), sql: 'SELECT store, COUNT(*) AS n,\n  ROUND(100.0 * COUNT(coupon) / COUNT(*), 1) AS pct\nFROM kumo_orders\nGROUP BY store\nORDER BY pct DESC;', mark: 'ROUND(100.0 * COUNT(coupon) / COUNT(*), 1)', table: R('SELECT store, COUNT(*) AS n,   ROUND(100.0 * COUNT(coupon) / COUNT(*), 1) AS pct FROM kumo_orders GROUP BY store ORDER BY pct DESC;') },
        { label: T3('Correlation is not cause', '相関は原因ではない', 'そうかんは げんいんでは ない'),
          cap: T3('r is high, but staying longer does not have to be the cause of a larger amount.', 'r は高いが、長くいることが金額を大きくする原因とは限らない。', 'r は {高|たか}いが、ながく いる ことが {金額|きんがく}を {大|おお}きく する げんいんとは かぎらない。'), sql: 'SELECT COUNT(*) AS n,\n  ROUND(SUM((amount - m.mx) * (stay_min - m.my))\n    / SQRT(SUM((amount - m.mx) * (amount - m.mx)) * SUM((stay_min - m.my) * (stay_min - m.my))), 3) AS r\nFROM kumo_orders,\n  (SELECT AVG(amount) AS mx, AVG(stay_min) AS my FROM kumo_orders) AS m;', mark: 'AS r', table: R('SELECT COUNT(*) AS n,   ROUND(SUM((amount - m.mx) * (stay_min - m.my))     / SQRT(SUM((amount - m.mx) * (amount - m.mx)) * SUM((stay_min - m.my) * (stay_min - m.my))), 3) AS r FROM kumo_orders,   (SELECT AVG(amount) AS mx, AVG(stay_min) AS my FROM kumo_orders) AS m;') }
      ] },
      { type: 'practice', items: [
        T3('Mean or median: which one represents the data?', '平均と中央値、どちらがデータを表している？', '{平均|へいきん}と {中央値|ちゅうおうち}、どちらが データを あらわして いる？'),
        T3('Count or share? Correlation or cause? Ask before you decide.', '件数か割合か、相関か原因か。決める前に確かめる。', '{件数|けんすう}か わりあいか、そうかんか げんいんか。きめる まえに たしかめる。')] }
    ]
  },

  an_case: {
    form: 3,
    goal: T3('A project: choose the store for the next coupon campaign.', 'プロジェクト：次のクーポンキャンペーンの店を決める。', 'プロジェクト：つぎの クーポン キャンペーンの {店|みせ}を きめる。'),
    slides: [
      { type: 'recap', before: T3('A13: we read the results before deciding.', 'A13：決める前に、結果を読んだ。', 'A13：きめる まえに、{結果|けっか}を よんだ。'),
        today: T3('Today: a project: choose the store for the next coupon campaign.', '今日は、プロジェクト：次のクーポンキャンペーンの店を決める。', '{今日|きょう}は、プロジェクト：つぎの クーポン キャンペーンの {店|みせ}を きめる。') },
      { type: 'scene', who: WHO,
        ask: T3('“We can give out coupons in one store. Which store, and why?”', '「クーポンを配れるのは 1 店だけ。どの店にする？ 理由も。」', '「クーポンを くばれるのは 1{店|てん}だけ。どの {店|みせ}に する？ りゆうも。」'),
        table: R('SELECT store, COUNT(*) AS n,   SUM(amount) AS total_amount,   ROUND(AVG(amount), 1) AS mean_amount FROM kumo_orders GROUP BY store ORDER BY total_amount DESC;'),
        answer: 'SELECT store,\n  ROUND(AVG(CASE WHEN coupon IS NOT NULL THEN amount END), 1) AS with_coupon,\n  ROUND(AVG(CASE WHEN coupon IS NULL THEN amount END), 1) AS without\nFROM kumo_orders\nGROUP BY store;' },
      { type: 'quiz', q: T3('Which store has the lowest coupon share now?', '今、クーポンの割合がいちばん低い店は？', 'いま、クーポンの わりあいが いちばん ひくい {店|みせ}は？'),
        choices: ['Umeda', 'Sakae', 'Shibuya'],
        answer: e => one(e, 'SELECT store, COUNT(*) AS n,   ROUND(100.0 * COUNT(coupon) / COUNT(*), 1) AS pct_coupon FROM kumo_orders GROUP BY store ORDER BY pct_coupon LIMIT 1;'),
        why: T3('Umeda: the smallest share of its orders uses a coupon, so there is room to grow.', 'Umeda：クーポンを使った注文の割合がいちばん低いので、のびしろがある。', 'Umeda：クーポンを {使|つか}った {注文|ちゅうもん}の わりあいが いちばん ひくいので、のびしろが ある。'),
        table: R('SELECT store, COUNT(*) AS n,   ROUND(100.0 * COUNT(coupon) / COUNT(*), 1) AS pct_coupon FROM kumo_orders GROUP BY store ORDER BY pct_coupon;') },
      { type: 'anim', title: T3('One step at a time', '1 ステップずつ', '1ステップずつ'), frames: [
        { cap: T3('Step 1: the whole picture of each store.', 'ステップ 1：店ごとの全体。', 'ステップ 1：{店|みせ}ごとの ぜんたい。'), sql: 'SELECT store, COUNT(*) AS n,\n  SUM(amount) AS total_amount,\n  ROUND(AVG(amount), 1) AS mean_amount\nFROM kumo_orders\nGROUP BY store\nORDER BY total_amount DESC;', mark: 'GROUP BY store',
          table: R('SELECT store, COUNT(*) AS n,   SUM(amount) AS total_amount,   ROUND(AVG(amount), 1) AS mean_amount FROM kumo_orders GROUP BY store ORDER BY total_amount DESC;') },
        { cap: T3('Step 2: the coupon share of each store.', 'ステップ 2：店ごとのクーポンの割合。', 'ステップ 2：{店|みせ}ごとの クーポンの わりあい。'), sql: 'SELECT store, COUNT(*) AS n,\n  ROUND(100.0 * COUNT(coupon) / COUNT(*), 1) AS pct_coupon\nFROM kumo_orders\nGROUP BY store\nORDER BY pct_coupon;', mark: 'COUNT(coupon)',
          table: R('SELECT store, COUNT(*) AS n,   ROUND(100.0 * COUNT(coupon) / COUNT(*), 1) AS pct_coupon FROM kumo_orders GROUP BY store ORDER BY pct_coupon;') },
        { cap: T3('Step 3: with and without a coupon: the mean amount.', 'ステップ 3：クーポンあり・なしの平均金額。', 'ステップ 3：クーポン あり・なしの {平均|へいきん} {金額|きんがく}。'), sql: 'SELECT store,\n  ROUND(AVG(CASE WHEN coupon IS NOT NULL THEN amount END), 1) AS with_coupon,\n  ROUND(AVG(CASE WHEN coupon IS NULL THEN amount END), 1) AS without\nFROM kumo_orders\nGROUP BY store;', mark: 'CASE WHEN coupon IS NOT NULL THEN amount END',
          table: R('SELECT store,   ROUND(AVG(CASE WHEN coupon IS NOT NULL THEN amount END), 1) AS with_coupon,   ROUND(AVG(CASE WHEN coupon IS NULL THEN amount END), 1) AS without FROM kumo_orders GROUP BY store;') }
      ] },
      { type: 'syntax', notes: [
        T3('Go one step at a time: the whole picture, shares, then a comparison.', '1 ステップずつ進める：全体 → 割合 → 比較。', '1ステップずつ すすめる：ぜんたい → わりあい → ひかく。'),
        T3('SUM(CASE WHEN … THEN amount ELSE 0 END) adds up only the rows that meet a condition.', 'SUM(CASE WHEN … THEN amount ELSE 0 END) で、条件に合う行だけを合計する。', 'SUM(CASE WHEN … THEN amount ELSE 0 END) で、{条件|じょうけん}に あう {行|ぎょう}だけを ごうけい する。'),
        T3('Decide with numbers, and say what the numbers cannot show.', '数字で決め、数字ではわからないことも伝える。', '{数字|すうじ}で きめ、{数字|すうじ}では わからない ことも つたえる。')
      ] },
      { type: 'anim', cases: true, frames: [
        { label: T3('Coupon share', 'クーポンの割合', 'クーポンの わりあい'), covers: ['main'],
          cap: T3('The share of orders with a coupon, lowest first.', 'クーポンを使った注文の割合、低い順。', 'クーポンを {使|つか}った {注文|ちゅうもん}の わりあい、ひくい じゅん。'), sql: 'SELECT store, COUNT(*) AS n,\n  ROUND(100.0 * COUNT(coupon) / COUNT(*), 1) AS pct_coupon\nFROM kumo_orders\nGROUP BY store\nORDER BY pct_coupon;', mark: 'ORDER BY pct_coupon', table: R('SELECT store, COUNT(*) AS n,   ROUND(100.0 * COUNT(coupon) / COUNT(*), 1) AS pct_coupon FROM kumo_orders GROUP BY store ORDER BY pct_coupon;') },
        { label: T3('Sales with a coupon', 'クーポンの売上', 'クーポンの うりあげ'),
          cap: T3('SUM(CASE …): the sales from coupon orders in each store.', 'SUM(CASE …)：店ごとの、クーポンを使った注文の売上。', 'SUM(CASE …)：{店|みせ}ごとの、クーポンを {使|つか}った {注文|ちゅうもん}の うりあげ。'), sql: 'SELECT store,\n  SUM(CASE WHEN coupon IS NOT NULL THEN amount ELSE 0 END) AS coupon_sales\nFROM kumo_orders\nGROUP BY store;', mark: 'SUM(CASE WHEN coupon IS NOT NULL THEN amount ELSE 0 END)', table: R('SELECT store,   SUM(CASE WHEN coupon IS NOT NULL THEN amount ELSE 0 END) AS coupon_sales FROM kumo_orders GROUP BY store;') }
      ] },
      { type: 'mistake', title: T3('Comparing counts, not shares', '割合ではなく件数で比べる', 'わりあいでは なく {件数|けんすう}で くらべる'), expect: 'rows',
        wrong: 'SELECT store, COUNT(coupon) AS used\nFROM kumo_orders\nGROUP BY store\nORDER BY used;', right: 'SELECT store, COUNT(*) AS n,\n  ROUND(100.0 * COUNT(coupon) / COUNT(*), 1) AS pct_coupon\nFROM kumo_orders\nGROUP BY store\nORDER BY pct_coupon;',
        why: T3('Big stores have more coupon orders just because they have more orders. Compare the share.', '大きい店は注文が多いので、クーポンの件数も多くなる。割合で比べる。', '{大|おお}きい {店|みせ}は {注文|ちゅうもん}が {多|おお}いので、クーポンの {件数|けんすう}も {多|おお}く なる。わりあいで くらべる。') },
      { type: 'practice', items: [
        T3('Whole picture → shares → comparison → decision.', '全体 → 割合 → 比較 → 決定。', 'ぜんたい → わりあい → ひかく → けってい。'),
        T3('Say what the data cannot show, for example why customers come.', 'データでわからないこと（お客さんが来る理由など）も伝える。', 'データで わからない こと（おきゃくさんが くる りゆう など）も つたえる。')] }
    ]
  }
};
