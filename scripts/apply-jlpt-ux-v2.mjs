/** JLPT V2 phase 02/03: generated route split, existing lesson logic unchanged. */
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {join,resolve} from 'node:path';
const root=resolve('dist'),route='/study/jlpt-center.html',explore='/study/jlpt-explore.html',legacy='/study/jlpt-learning.html';
const read=p=>readFileSync(join(root,p),'utf8'),write=(p,s)=>writeFileSync(join(root,p),s,'utf8');
const once=(s,a,b)=>{assert.equal(s.split(a).length,2,'Unexpected JLPT anchor '+a.slice(0,100));return s.replace(a,()=>b)};
const oldCenter=read(route),oldLesson=read(legacy);
assert(!existsSync(join(root,explore)),'Explore already exists');
const main=oldLesson.match(/<main class="yk82-main">([\s\S]*?)<\/main>/);
assert(main,'Learning main missing');
const levels=main[1].indexOf('id="yk82Levels"'),cut=main[1].lastIndexOf('<section',levels);
assert(cut>0&&levels>cut,'Level boundary missing');
let intro=main[1].slice(0,cut).trim();
assert(intro.includes('yk821-hero-actions')&&intro.includes('yk822LearningCountdown')&&intro.includes('yk821-outside-note')&&!intro.includes('yk82Content'));
const daily=/<button\b[^>]*id="yk821StartDaily"[^>]*>([\s\S]*?)<\/button>/;
assert(daily.test(intro),'Daily button missing');
intro=intro.replace(daily,(_,label)=>'<a id="yk821StartDaily" class="yk821-button-primary" href="'+legacy+'?section=daily">'+label+'</a>');
intro=once(intro,'href="#yk82Title"','href="'+explore+'"').replace('Explore Lessons ↘','Explore Lessons');
intro=once(intro,'href="'+route+'"','href="/#study-hub"');
let landing=once(oldLesson,main[0],'<main class="yk82-main" id="jlpt-center">'+intro+'</main>');
landing=once(landing,'<body class="yk82-page">','<body class="yk82-page yk-jv2-landing">');
landing=landing.replaceAll('https://yekun-mryethemenstyle.netlify.app'+legacy,'https://yekun-mryethemenstyle.netlify.app'+route);
for(const asset of ['yk-jlpt-learning-v782-page.js','yk-jlpt-learning-v782-state.js','yk-jlpt-characters-v7821.js','yk88-jlpt-explore-rescue-v7880.js','yk88-jlpt-mobile-repair.js','yk88-jlpt-tabs-fix04.js']){
 const re=new RegExp('<script\\b[^>]*src="[^"]*/'+asset.replaceAll('.','\\.')+'(?:\\?[^"]*)?"[^>]*>\\s*</script>','g');
 landing=landing.replace(re,'');
}
assert(!landing.includes('id="yk82Content"')&&!landing.includes('yk-jlpt-learning-v782-page.js'));
let chooser=once(oldCenter,'<body class="yk-jlpt-center-page">','<body class="yk-jlpt-center-page yk-jv2-explore">');
// Scope back-link replacement to the actual main element, not drawer links.
const chooserMain=chooser.match(/<main\b[^>]*id="jlpt-center"[^>]*>[\s\S]*?<\/main>/);
assert(chooserMain,'Chooser main missing');
let choose=once(chooserMain[0],'href="/#study-hub"','href="'+route+'"');
choose=choose.replace(/<section class="yk-jc-hero">[\s\S]*?<\/section>\s*<section class="yk822-countdown yk-jc-countdown"[\s\S]*?<\/section>/,'<h1 class="yk-jv2-explore-title">Explore Lessons</h1>');
assert(!choose.includes('id="ykJcCountdown"')&&choose.includes('id="ykJcLevelTitle"'));
chooser=once(chooser,chooserMain[0],choose);
chooser=chooser.replaceAll('https://yekun-mryethemenstyle.netlify.app'+route,'https://yekun-mryethemenstyle.netlify.app'+explore);
chooser=chooser.replace(/<title>[\s\S]*?<\/title>/,'<title>Explore JLPT Lessons N5–N1 | STUDYING WITH YE KUN</title>');
let lesson=once(oldLesson,main[0],'<main class="yk82-main"><a class="yk-jc-lesson-back" href="'+explore+'">← Explore Lessons</a>'+main[1].slice(cut)+'</main>');
lesson=once(lesson,'<body class="yk82-page">','<body class="yk82-page yk-jv2-lessons">');
const css='<link rel="stylesheet" href="/assets/yk-jlpt-ux-v2.css?v=20261209p23">';
const js='<script defer src="/assets/yk-jlpt-ux-v2-entry.js?v=20261209p23"></script>';
for(const file of ['assets/yk-jlpt-ux-v2.css','assets/yk-jlpt-ux-v2-entry.js'])assert(existsSync(join(root,file)),file);
const decorate=s=>once(once(s,'</head>',css+'</head>'),'</body>',js+'</body>');
for(const s of [landing,chooser,lesson])assert(s.includes('id="siteMenu"')&&s.includes('id="yk-mobile-nav"')&&s.includes('yk-mobile-nav-space'),'Lost navigation shell');
write(route,decorate(landing));write(explore,decorate(chooser));write(legacy,decorate(lesson));
let sitemap=read('sitemap.xml');assert(!sitemap.includes('https://yekun-mryethemenstyle.netlify.app'+explore));
write('sitemap.xml',once(sitemap,'</urlset>','<url><loc>https://yekun-mryethemenstyle.netlify.app'+explore+'</loc></url></urlset>'));
console.log('PASS JLPT V2 phase 02/03: short landing, separate Explore, retained existing lessons and direct links');
