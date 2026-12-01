/** Exercises the real built renderer and online history client; no external calls. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createContext,runInContext} from 'node:vm';
import {test} from 'node:test';
const html=readFileSync('dist/mock-second-license.html','utf8');
const bankJSON=html.match(/<script type="application\/json" id="questionData">([\s\S]*?)<\/script>/)[1];
const bank=JSON.parse(bankJSON);
const renderer=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].find(m=>m[1].includes('// BEGIN: Ordinary Second Type'))[1];
const online=readFileSync('dist/assets/yk-ordinary-second-online.js','utf8');
class Element{
 constructor(tag='div'){this.tagName=tag.toUpperCase();this.attrs={};this.children=[];this.style={};this.classList={add(){},remove(){},toggle(){}};this.hidden=false;this.textContent='';this.innerHTML=''}
 setAttribute(k,v){this.attrs[k]=String(v)}
 getAttribute(k){return this.attrs[k]}
 append(...children){this.children.push(...children)}
 replaceChildren(...children){this.children=children}
 after(node){}
 querySelectorAll(){return []}
 scrollIntoView(){}
}
function setup(storage=new Map()){
 const selectors=['#furiganaToggleV7','#examHistoryBtnV7','#examBookmarkListBtnV7','#examHistoryPanelV7','#startSecond','#studySecond','#examIntro','#examIntro .intro-frame','#examView','#rubyToggle','#myToggle','#closeExam','#prevQ','#nextQ','#submitExam','#examBookmarkV7','#secondBookmarkMessage'];
 const nodes=new Map(selectors.map(s=>[s,new Element()])),listeners={},requests=[];
 nodes.get('#examHistoryPanelV7').hidden=true;
 const response={status:200,body:{attempts:[]},denyStorage:false};
 const context=createContext({
  document:{getElementById:()=>({textContent:bankJSON}),querySelector:s=>nodes.get(s)||null,createElement:tag=>new Element(tag),
   documentElement:{lang:'en'},visibilityState:'visible',addEventListener:(k,fn)=>listeners[k]=fn},
  window:{addEventListener:(k,fn)=>listeners[k]=fn},
  localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>{if(response.denyStorage)throw Error('storage denied');storage.set(k,v)}},
  setInterval:()=>1,clearInterval(){},confirm:()=>true,alert(){},
  fetch:async(url,opts)=>{requests.push({url,method:opts.method});if(response.pending)return response.pending;
   return {ok:response.status===200,status:response.status,json:async()=>response.body};}
 });
 runInContext(renderer,context);runInContext(online,context);
 const run=source=>runInContext(source,context);
 const click=id=>nodes.get(id).onclick();
 const panel=nodes.get('#examHistoryPanelV7');
 return {nodes,listeners,response,run,click,panel,storage,requests};
}
function text(node){return [node.textContent,node.innerHTML,...node.children.map(text)].join(' ')}
function row(type,score,passed=true,extra={}){return {id:1,exam_type:type,status:'submitted',score,passed,score_verified:true,submitted_at:'2026-11-30T23:59:00Z',...extra}}
test('actual ordinary-second toolbar contains the complete matching three-button row',()=>{
 const tools=html.match(/<div class="exam-feature-row-v7 yk-second-start-tools"[^>]*>([\s\S]*?)<\/div>/)[1];
 for(const id of ['furiganaToggleV7','examHistoryBtnV7','examBookmarkListBtnV7']){
  assert.equal(tools.split('id="'+id+'"').length,2);
 }
 assert(html.includes('id="examHistoryPanelV7"'));assert(html.includes('yk-ordinary-second-online.js?v=7890tools2'));
});
test('score history only presents this account’s verified submitted ordinary-second results',async()=>{
 const t=setup();t.response.body={attempts:[row('ordinary_second',94),row('truck',50),row('ordinary_second',0,false),row('ordinary_second',100,true,{score_verified:false}),row('ordinary_second',99,true,{status:'started'}),row('ordinary_second',null)]};
 await t.click('#examHistoryBtnV7');
 assert.equal(t.panel.hidden,false);assert.equal(t.nodes.get('#examHistoryBtnV7').getAttribute('aria-expanded'),'true');
 assert.match(text(t.panel),/94\/100 · PASS/);assert.match(text(t.panel),/0\/100 · FAIL/);
 assert.doesNotMatch(text(t.panel),/50\/100|100\/100|99\/100/);
 assert.deepEqual(t.requests,[{url:'/.netlify/functions/exam-my-activity',method:'GET'}]);
 assert(!t.storage.has('yk_exam_history_v7'));await t.click('#examHistoryBtnV7');assert(t.panel.hidden);assert.equal(t.panel.children.length,0);
});
test('score history handles signed-out, empty and server error distinctly',async()=>{
 const t=setup();t.response.status=401;t.response.body={error:'unauthorized'};
 await t.click('#examHistoryBtnV7');assert.match(text(t.panel),/Log in to view your score history/);
 assert(t.panel.children.some(el=>el.tagName==='A'&&el.href==='/login.html'));
 await t.click('#examHistoryBtnV7');t.response.status=200;t.response.body={attempts:[]};
 await t.click('#examHistoryBtnV7');assert.match(text(t.panel),/No verified score history yet/);
 await t.click('#examHistoryBtnV7');t.response.status=503;t.response.body={error:'unavailable'};
 await t.click('#examHistoryBtnV7');assert.match(text(t.panel),/Could not load score history/);
});
test('late history responses never overwrite bookmarks or persist after leaving the page',async()=>{
 const t=setup();let resolve;
 t.response.pending=new Promise(r=>resolve=r);
 const loading=t.click('#examHistoryBtnV7');t.click('#examBookmarkListBtnV7');
 resolve({ok:true,status:200,json:async()=>({attempts:[row('ordinary_second',99)]})});await loading;
 assert.match(text(t.panel),/No bookmarked questions yet/);assert.doesNotMatch(text(t.panel),/99\/100/);
 t.response.pending=null;t.response.body={attempts:[row('ordinary_second',99)]};await t.click('#examHistoryBtnV7');
 assert.match(text(t.panel),/99\/100/);t.listeners.pagehide();assert(t.panel.hidden);assert.equal(t.panel.children.length,0);
});
test('real in-exam star saves a text and a scene, restores and removes bookmarks without changing answers or calling API',()=>{
 const t=setup();const q=bank.originalItems[0],scene=bank.illustrations[0];
 t.run(`state={mode:'exam',questions:[${JSON.stringify(q.id)},${JSON.stringify(scene.id)}],answers:[true,[false,null,true]],sceneOrder:{[${JSON.stringify(scene.id)}]:[2,0,1]},i:0,deadline:Date.now()+600000,completed:false};render(false)`);
 const before=t.run('JSON.stringify(state.answers)');
 assert.match(t.nodes.get('#examView').innerHTML,/id="examBookmarkV7" aria-pressed="false"/);
 t.click('#examBookmarkV7');assert.equal(t.nodes.get('#examBookmarkV7').getAttribute('aria-pressed'),'true');
 t.run('state.i=1;render(false)');t.click('#examBookmarkV7');assert.equal(t.nodes.get('#examBookmarkV7').getAttribute('aria-pressed'),'true');
 assert.equal(t.run('JSON.stringify(state.answers)'),before);
 assert.deepEqual(JSON.parse(t.storage.get('yk_ordinary_second_bookmarks_v1')),[scene.id,q.id]);
 assert.equal(t.requests.length,0);
 const reloaded=setup(t.storage);reloaded.click('#examBookmarkListBtnV7');
 assert.equal(reloaded.panel.hidden,false);
 const entries=reloaded.panel.children.filter(x=>x.tagName==='ARTICLE');assert.equal(entries.length,2);
 assert.match(text(entries[0]),/<svg/);assert(entries[0].children[0].innerHTML.includes(scene.mm));assert(entries[1].children[0].innerHTML.includes(q.mm));
 assert.doesNotMatch(text(reloaded.panel),/正解|explanationJP|data-choice/);
 entries[0].children[1].onclick();assert.deepEqual(JSON.parse(t.storage.get('yk_ordinary_second_bookmarks_v1')),[q.id]);
 const remaining=reloaded.panel.children.find(x=>x.tagName==='ARTICLE');remaining.children[1].onclick();
 assert.match(text(reloaded.panel),/No bookmarked questions yet/);assert.equal(reloaded.requests.length,0);
});
test('bad persisted ids or denied localStorage cannot create a fake bookmarked state',()=>{
 const t=setup();t.storage.set('yk_ordinary_second_bookmarks_v1','invalid JSON');
 assert.equal(t.run('readSecondBookmarks().length'),0);
 t.storage.set('yk_ordinary_second_bookmarks_v1',JSON.stringify(['forged',null,bank.originalItems[0].id,bank.originalItems[0].id]));
 assert.equal(t.run('readSecondBookmarks().length'),1);
 assert.equal(t.run('toggleSecondBookmark("forged")'),false);
 t.response.denyStorage=true;assert.equal(t.run('toggleSecondBookmark('+JSON.stringify(bank.originalItems[1].id)+')'),false);assert.equal(t.run('readSecondBookmarks().length'),1);
});
