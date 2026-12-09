// Source audit only; no generated data, network, writes or production access.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {parseSourceDictionary} from '../scripts/_dictionary-packer-v7841.mjs';
const read=p=>readFileSync(p,'utf8');
const rows=parseSourceDictionary(read('assets/yk-dictionary-v778-complete-draft.js'));
const curriculum=JSON.parse(read('assets/jlpt-learning-v782-content.json'));
const levels=['N5','N4','N3','N2','N1'];
const key=(word,reading)=>word.normalize('NFKC').trim()+'\0'+reading.normalize('NFKC').trim();
const index=new Map();
for(const r of rows){
 assert(typeof r.jp==='string'&&typeof r.reading==='string'&&Array.isArray(r.levels));
 const k=key(r.jp,r.reading);if(!index.has(k))index.set(k,[]);index.get(k).push(r);
}
const report={sourceRows:rows.length,uniqueNormalizedPairs:index.size,
 levelMembership:Object.fromEntries(levels.map(l=>[l,rows.filter(r=>r.levels.includes(l)).length])),
 missingEnglish:rows.filter(r=>!r.en?.trim()).length,missingMyanmar:rows.filter(r=>!r.mm?.trim()).length,
 examplesBoth:rows.filter(r=>r.example_ja&&r.example_my).length,
 machineTranslationDraft:rows.filter(r=>r.quality==='machine_translation_draft').length,
 duplicates:[...index.values()].filter(x=>x.length>1).map(x=>x.map(r=>({jp:r.jp,reading:r.reading,levels:r.levels}))),
 legacyMapping:levels.map(l=>{const old=curriculum.levels[l].vocabulary;
 return {level:l,count:old.length,uniqueExact:old.filter(x=>index.get(key(x.word,x.reading))?.length===1).length,
 sameLevel:old.filter(x=>index.get(key(x.word,x.reading))?.some(r=>r.levels.includes(l))).length,
 unmatched:old.filter(x=>!index.has(key(x.word,x.reading))).map(x=>({id:x.id,word:x.word,reading:x.reading}))};
 })};
console.log(JSON.stringify(report,null,2));
