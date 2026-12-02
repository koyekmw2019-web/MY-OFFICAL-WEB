/** Dedicated mobile-first JLPT entry page. Generated HTML/UI only. Existing
 * lesson URLs, state, question banks, login, exams, and backend stay unchanged.
 * Runs after the approved legacy output patches. */
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,copyFileSync,readdirSync,existsSync} from 'node:fs';
import {join,resolve} from 'node:path';
const out=resolve('dist'),home=join(out,'index.html'),lesson=join(out,'study/jlpt-learning.html');
const route='/study/jlpt-center.html',css='/assets/yk-jlpt-center-mobile.css?v=jc2',js='/assets/yk-jlpt-center-mobile.js?v=jc1';
const read=p=>readFileSync(p,'utf8'),write=(p,s)=>writeFileSync(p,s,'utf8');
const one=(s,a,b)=>{assert.equal(s.split(a).length,2,'Unexpected JLPT anchor: '+a);return s.replace(a,b);};
for(const asset of ['yk-jlpt-center-mobile.css','yk-jlpt-center-mobile.js'])copyFileSync(join('assets',asset),join(out,'assets',asset));
const teaser=read('qa/jlpt-center-mobile/teaser.html').trim();
let h=read(home);
const start=h.indexOf('<div class="yk82-panel" id="yk82Hub"');
const finish=h.indexOf('</div>\n</section>',start);
assert(start>=0&&finish>start&&h.slice(start,finish).includes('id="yk82HubLevels"')&&h.slice(start,finish).includes('id="yk822HubCountdown"'),'Original JLPT Hub changed');
h=h.slice(0,start)+teaser+h.slice(finish+6);
// Move the expanded JLPT catalog off Home as well. The dedicated page
// preserves access to the same level guides, dictionary filters and exams.
const oldLevelCards=/<article class="[^"]*study-jlpt-card[^"]*"[^>]*>[\s\S]*?<\/article>/g;
assert.equal((h.match(oldLevelCards)||[]).length,5,'Unexpected JLPT catalog');
h=h.replace(oldLevelCards,'').replaceAll('Study Hub &amp; JLPT','Study Hub').replaceAll('Study Hub & JLPT','Study Hub');

h=one(h,'</head>','<link rel="stylesheet" href="'+css+'"></head>');
// Legacy hash still lands on the new compact entry card. Actual menu links now
// navigate directly to the dedicated center. Do not change other Study routes.
write(home,h);
const l=read(lesson);
assert(l.includes('id="yk82Levels"')&&l.includes('id="yk82Tabs"')&&l.includes('id="yk82Content"'));
write(lesson,one(one(l,'<main class="yk82-main">','<main class="yk82-main"><a class="yk-jc-lesson-back" href="'+route+'">← JLPT Learning Center</a>'),'</head>','<link rel="stylesheet" href="'+css+'"></head>'));
const base=read(join(out,'study/index.html'));
const center=read('qa/jlpt-center-mobile/center.html').trim();
let s=base;
assert.equal((s.match(/<main\b[\s\S]*?<\/main>/g)||[]).length,1);
s=s.replace(/<main\b[\s\S]*?<\/main>/,center);
s=s.replace(/<footer\b[\s\S]*?<\/footer>/,'');
s=s.replace(/<html lang="[^"]+">/,'<html lang="my">').replace('<body>','<body class="yk-jlpt-center-page">');
const title='JLPT Learning Center N5–N1 | STUDYING WITH YE KUN';
const description='Original JLPT N5–N1 Japanese practice: vocabulary, grammar, kanji, reading, listening, mock exams and daily learning.';
const canonical='https://yekun-mryethemenstyle.netlify.app'+route;
s=s.replace(/<title>[\s\S]*?<\/title>/,'<title>'+title+'</title>');
s=s.replace(/(<meta name="description" content=")[^"]*(")/,'$1'+description+'$2');
s=s.replace(/(<link rel="canonical" href=")[^"]*(")/,'$1'+canonical+'$2');
for(const [attr,value] of [['property="og:title"',title],['property="og:description"',description],['property="og:url"',canonical],['name="twitter:title"',title],['name="twitter:description"',description]]){
 const re=new RegExp('(<meta '+attr+' content=")[^"]*(")');
 s=s.replace(re,'$1'+value+'$2');
}
s=s.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/,'<script type="application/ld+json">'+JSON.stringify({'@context':'https://schema.org','@type':'LearningResource',name:title,url:canonical,description,inLanguage:['my','en','ja'],educationalLevel:'JLPT N5–N1'})+'</script>');
const header='<header data-yk-header-fix05="study" class="top yk-jc-header"><div class="inner"><a class="brand" href="/"><img src="/yk-192.png" alt="YK logo" width="40" height="40"><span>STUDYING WITH YE KUN</span></a><div class="header-actions"><div class="lang-switch" aria-label="Languages"><button type="button" data-lang="my" aria-pressed="true">မြန်မာ</button><button type="button" data-lang="en" aria-pressed="false">English</button><button type="button" data-lang="ja" aria-pressed="false">日本語</button></div><button type="button" id="ykDrawerOpen" aria-controls="siteMenu" aria-expanded="false" aria-label="Menu" title="Menu"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 6h16M4 12h16M4 18h16"/></svg><span>Menu</span></button></div></div></header>';
assert.equal((s.match(/<header data-yk-header-fix05="study" class="top">[\s\S]*?<\/header>/g)||[]).length,1);
s=s.replace(/<header data-yk-header-fix05="study" class="top">[\s\S]*?<\/header>/,header);
s=one(s,'</head>','<link rel="stylesheet" href="'+css+'"></head>');
s=one(s,'</body>','<script defer src="/assets/yk-jlpt-reading-v7822.js?v=7864dynamic"></script><script defer src="'+js+'"></script></body>');
assert(s.includes('id="siteMenu"')&&s.includes('id="yk-mobile-nav"'));
write(join(out,route),s);
function* walk(dir){for(const entry of readdirSync(dir,{withFileTypes:true})){const p=join(dir,entry.name);if(entry.isDirectory())yield* walk(p);else if(p.endsWith('.html'))yield p;}}
let changed=0;
for(const p of walk(out)){
 const before=read(p);
 const after=before.replace(/(<a\b[^>]*\bhref=")\/?#yk82Hub("[^>]*>)/g,'$1'+route+'$2');
 if(before!==after){write(p,after);changed++;}
}
assert(changed>=35,'Missing menu routes');
const sitemap=join(out,'sitemap.xml');
let xml=read(sitemap);assert(!xml.includes(canonical));
write(sitemap,one(xml,'</urlset>','<url><loc>'+canonical+'</loc></url></urlset>'));
for(const level of [1,2,3,4,5])assert(existsSync(join(out,'exams','jlpt_n'+level+'.html')),'Missing JLPT exam route');
console.log(JSON.stringify({jlptCenter:route,menuPagesUpdated:changed,homeHubRelocated:true,originalLessonsPreserved:true,backendChanged:false}));

// Temporary viewport smoke check in the exact isolated QA site only.
// Removed after QA. Never publish in production.
if(process.env.SITE_ID==='d96085af-9caa-470e-a39c-fd02cd2b0183'){
 write(join(out,'jlpt-viewport-qa.htm'),`<!doctype html><html><head><meta charset="utf-8"><meta name="robots" content="noindex,nofollow"><title>JLPT viewport smoke check</title><style>body{margin:0;color:white;background:#141418;font:14px system-ui;padding:8px}main{display:flex;align-items:flex-start;gap:10px}section{flex:none}iframe{display:block;border:1px solid #888}p{margin:3px 0}</style></head><body><main><section><p>320 × 740</p><iframe title="320px viewport" width="320" height="740" src="/study/jlpt-center.html"></iframe></section><section><p>390 × 844</p><iframe title="390px viewport" width="390" height="844" src="/study/jlpt-center.html"></iframe></section><section><p>430 × 890</p><iframe title="430px viewport" width="430" height="890" src="/study/jlpt-center.html"></iframe></section></main></body></html>`);
}
