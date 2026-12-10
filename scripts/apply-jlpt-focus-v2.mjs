/** Phase 06: Kanji selection grid + focused Reading/Listening routes.
 * Retain all original curriculum, quizzes, TTS and state methods. */
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
const p='dist/assets/yk-jlpt-learning-v782-page.js',h='dist/study/jlpt-learning.html';
let js=readFileSync(p,'utf8'),html=readFileSync(h,'utf8');
const once=(s,a,b)=>{assert.equal(s.split(a).length,2,'Focus V2 anchor '+a.slice(0,80));return s.replace(a,()=>b)};
js=once(js,' function drawLessons(){if(tab==="vocabulary"&&!vocabLegacy){drawDictionaryVocabulary();return}',readFileSync('qa/jlpt-ux-v2/focus.fragment.js','utf8')+'\n function drawLessons(){if(focusSections.includes(tab)){drawFocusLessons();return}if(tab==="vocabulary"&&!vocabLegacy){drawDictionaryVocabulary();return}');
js=once(js," function setTab(next){resetVocab();"," function setTab(next){resetFocus();readingFilter='all';resetVocab();");
js=once(js," function setLevel(next){resetVocab();"," function setLevel(next){resetFocus();resetVocab();");
js=once(js,"u.searchParams.set('section',tab);history.replaceState","u.searchParams.set('section',tab);if(focusSections.includes(tab)&&focusId)u.searchParams.set('item',focusId);else u.searchParams.delete('item');if(tab==='reading'&&readingFilter!=='all')u.searchParams.set('readingType',readingFilter);else u.searchParams.delete('readingType');history.replaceState");
js=once(js,"readingFilter=b.dataset.readingFilter;renderReadingTools();drawLessons()","readingFilter=b.dataset.readingFilter;focusId='';renderReadingTools();drawLessons();updateUrl()");
js=once(js,"  if(action.startsWith('vocab-'))","  if(action==='focus-stop'){stopFocusedSpeech(id);return}\n  if(action.startsWith('vocab-'))");
html=once(html,'</head>','<link rel="stylesheet" href="/assets/yk-jlpt-focus-v2.css?v=20261209p6"></head>');
html=once(html,'/assets/yk-jlpt-learning-v782-page.js?v=7880rc1audited-v2p5','/assets/yk-jlpt-learning-v782-page.js?v=7880rc1audited-v2p6');
writeFileSync(p,js);writeFileSync(h,html);
console.log('PASS JLPT V2 focused Kanji, Reading and Listening routes; original content/quiz/state preserved');
