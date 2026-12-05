/* Verified Cloudflare catalog metadata, 2026-12-05. No Stream IDs or playback URLs. */
export const catalog = Object.freeze({
 TRUCK: [
  ["点呼（てんこ）・運行指示（うんこうしし）","1:32"],
  ["荷役（にやく）・安全確認（あんぜんかくにん）","1:08"],
  ["渋滞（じゅうたい）・天候（てんこう）","1:07"],
  ["異常報告（いじょうほうこく）・緊急連絡（きんきゅうれんらく）","1:06"],
  ["帰庫後点呼（きこごてんこ）","1:15"],
  ["納品（のうひん）・伝票確認（でんぴょうかくにん）・不在対応（ふざいたいおう）","1:14"],
  ["荷物（にもつ）の固定（こてい）・シート掛（が）け","1:06"],
  ["長距離（ちょうきょり）・休憩（きゅうけい）・高速道路（こうそくどうろ）","1:08"],
  ["電話応対（でんわおうたい）・遅延連絡（ちえんれんらく）","1:10"],
  ["積（つ）み込（こ）み確認（かくにん）・出発前確認（しゅっぱつまえかくにん）","1:13"],
  ["遅延連絡（ちえんれんらく）・謝罪（しゃざい）","1:14"],
  ["クレーム対応（たいおう）・破損対応（はそんたいおう）","1:07"],
  ["打（う）ち合（あ）わせ・集荷時間（しゅうかじかん）の変更（へんこう）","1:11"],
  ["雪（ゆき）・凍結（とうけつ）・通行止（つうこうど）め","1:03"],
  ["夜間運行（やかんうんこう）・夜間納品（やかんのうひん）・帰庫報告（きこほうこく）","1:06"]
 ],
 TAXI: [
  ["乗車（じょうしゃ）・行（い）き先（さき）・運賃（うんちん）","1:11"],
  ["道順（みちじゅん）・迂回（うかい）・高速道路（こうそくどうろ）","1:05"],
  ["忘（わす）れ物（もの）・体調不良（たいちょうふりょう）","1:02"],
  ["迎車予約（げいしゃよやく）・空港送迎（くうこうそうげい）","1:07"],
  ["日報（にっぽう）・車両点検（しゃりょうてんけん）","1:07"],
  ["クレーム・電話予約（でんわよやく）","1:07"],
  ["雪（ゆき）・夜間割増（やかんわりまし）","1:07"],
  ["無線配車（むせんはいしゃ） Dialogue","1:39"],
  ["乗客（じょうきゃく）との会話（かいわ） Dialogue","1:38"],
  ["事故報告（じこほうこく）・売上報告（うりあげほうこく）","1:12"]
 ],
 BUS: [
  ["発車前点呼（はっしゃまえてんこ）・出発案内（しゅっぱつあんない）","1:14"],
  ["車内（しゃない）アナウンス・運賃（うんちん）・両替（りょうがえ）","1:03"],
  ["忘（わす）れ物（もの）・体調不良（たいちょうふりょう）","1:06"],
  ["遅延案内（ちえんあんない）・台風（たいふう）・運休（うんきゅう）","1:03"],
  ["定期券（ていきけん）・安全確認（あんぜんかくにん）","1:01"],
  ["クレーム・電話（でんわ）問（と）い合（あ）わせ","1:06"],
  ["雪（ゆき）・チェーン・最終（さいしゅう）バス","1:05"],
  ["無線連絡（むせんれんらく） Dialogue","1:39"],
  ["乗（の）り換（か）え案内（あんない） Dialogue","1:18"],
  ["急（きゅう）ブレーキ報告（ほうこく）・帰庫（きこ）・日報（にっぽう）","1:35"]
 ]
});
export const totals=Object.freeze({TRUCK:"17:47",TAXI:"12:21",BUS:"12:14",ALL:"42:23"});

// UI filter totals only: entitlement is still decided by the server.
export function categorySummary(filter = 'ALL') {
 if (filter !== 'ALL' && !Object.hasOwn(catalog, filter)) throw new RangeError('Unknown listening category');
 const categories = filter === 'ALL' ? Object.keys(catalog) : [filter];
 const videos = categories.reduce((count, category) => count + catalog[category].length, 0);
 return {label: categories.join(' · '), videos, questions: videos * 2, duration: totals[filter]};
}
export const accessStates=Object.freeze({guest:0,free:2,paid:35,expired:2});
export const isAvailable=(mode,category,index)=>mode==="paid" || (["free","expired"].includes(mode) && category==="TRUCK" && index<2);
export const dataKey=(c,i)=>c+"-"+i;
