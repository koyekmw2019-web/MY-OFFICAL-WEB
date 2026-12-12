/* Cloudflare Stream metadata, 2026-12-10. Durations are integer hundredths of a second. */
const source = {
  TRUCK: [
    ["点呼（てんこ）・運行指示（うんこうしし）", 9210],
    ["荷役（にやく）・安全確認（あんぜんかくにん）", 6803],
    ["渋滞（じゅうたい）・天候（てんこう）", 6730],
    ["異常報告（いじょうほうこく）・緊急連絡（きんきゅうれんらく）", 6633],
    ["帰庫後点呼（きこごてんこ）", 7587],
    ["納品（のうひん）・伝票確認（でんぴょうかくにん）・不在対応（ふざいたいおう）", 7427],
    ["荷物（にもつ）の固定（こてい）・シート掛（が）け", 6697],
    ["長距離（ちょうきょり）・休憩（きゅうけい）・高速道路（こうそくどうろ）", 6863],
    ["電話応対（でんわおうたい）・遅延連絡（ちえんれんらく）", 7033],
    ["積（つ）み込（こ）み確認（かくにん）・出発前確認（しゅっぱつまえかくにん）", 7393],
    ["遅延連絡（ちえんれんらく）・謝罪（しゃざい）", 7477],
    ["クレーム対応（たいおう）・破損対応（はそんたいおう）", 6743],
    ["打（う）ち合（あ）わせ・集荷時間（しゅうかじかん）の変更（へんこう）", 7190],
    ["雪（ゆき）・凍結（とうけつ）・通行止（つうこうど）め", 6307],
    ["夜間運行（やかんうんこう）・夜間納品（やかんのうひん）・帰庫報告（きこほうこく）", 6647],
  ],
  TAXI: [
    ["乗車（じょうしゃ）・行（い）き先（さき）・運賃（うんちん）", 7177],
    ["道順（みちじゅん）・迂回（うかい）・高速道路（こうそくどうろ）", 6553],
    ["忘（わす）れ物（もの）・体調不良（たいちょうふりょう）", 6240],
    ["迎車予約（げいしゃよやく）・空港送迎（くうこうそうげい）", 6767],
    ["日報（にっぽう）・車両点検（しゃりょうてんけん）", 6717],
    ["クレーム・電話予約（でんわよやく）", 6783],
    ["雪（ゆき）・夜間割増（やかんわりまし）", 6787],
    ["無線配車（むせんはいしゃ） Dialogue", 9997],
    ["乗客（じょうきゃく）との会話（かいわ） Dialogue", 9800],
    ["事故報告（じこほうこく）・売上報告（うりあげほうこく）", 7297],
  ],
  BUS: [
    ["発車前点呼（はっしゃまえてんこ）・出発案内（しゅっぱつあんない）", 7427],
    ["車内（しゃない）アナウンス・運賃（うんちん）・両替（りょうがえ）", 6350],
    ["忘（わす）れ物（もの）・体調不良（たいちょうふりょう）", 6600],
    ["遅延案内（ちえんあんない）・台風（たいふう）・運休（うんきゅう）", 6350],
    ["定期券（ていきけん）・安全確認（あんぜんかくにん）", 6183],
    ["クレーム・電話（でんわ）問（と）い合（あ）わせ", 6607],
    ["雪（ゆき）・チェーン・最終（さいしゅう）バス", 6527],
    ["無線連絡（むせんれんらく） Dialogue", 9997],
    ["乗（の）り換（か）え案内（あんない） Dialogue", 7803],
    ["急（きゅう）ブレーキ報告（ほうこく）・帰庫（きこ）・日報（にっぽう）", 9553],
  ],
};

// Round each displayed lesson once. Category and overall times sum those same seconds.
const clock = seconds => Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
const lessons = {};
const categoryTotals = {};
let allSeconds = 0;
for (const [category, entries] of Object.entries(source)) {
  let categorySeconds = 0;
  lessons[category] = Object.freeze(entries.map(([title, centiseconds]) => {
    const seconds = Math.round(centiseconds / 100);
    categorySeconds += seconds;
    return Object.freeze([title, clock(seconds)]);
  }));
  categoryTotals[category] = clock(categorySeconds);
  allSeconds += categorySeconds;
}
export const catalog = Object.freeze(lessons);
export const totals = Object.freeze({ ...categoryTotals, ALL: clock(allSeconds) });
// UI filter totals only: entitlement is still decided by the server.
export function categorySummary(filter = 'ALL') {
 if (filter !== 'ALL' && !Object.hasOwn(catalog, filter)) throw new RangeError('Unknown listening category');
 const categories = filter === 'ALL' ? Object.keys(catalog) : [filter];
 const videos = categories.reduce((count, category) => count + catalog[category].length, 0);
 return {label: categories.join(' · '), videos, questions: videos * 2, duration: totals[filter]};
}
export const accessStates=Object.freeze({guest:0,free:2,paid:35,admin:35,expired:2});
export const isAvailable=(mode,category,index)=>["paid","admin"].includes(mode) || (["free","expired"].includes(mode) && category==="TRUCK" && index<2);
export const dataKey=(c,i)=>c+"-"+i;
