/* Apply after full legacy production build. No change to the exam engine or APIs. */
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, copyFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
const root=resolve('dist');
const files=['mock-second-license.html',...readdirSync(join(root,'exams')).filter(f=>f.endsWith('.html')).map(f=>'exams/'+f)];
assert.equal(files.length,13,'All 13 dedicated exam start pages must be built');
const untouched=['index.html','mock-exams.html','assets/yk-v7900-mobile-home.css','assets/yk-v7900-mobile-home.js'];
const snapshot=untouched.map(path=>readFileSync(join(root,path)));
const style='yk-exam-start-ui.css',script='yk-exam-start-ui.js';
for(const name of [style,script])copyFileSync(resolve('assets',name),join(root,'assets',name));
for(const file of files){
 const target=join(root,file);
 let html=readFileSync(target,'utf8');
 assert(!html.includes('yk-exam-start-ui'),'UI already installed');
 assert(html.includes('id="examIntro"')||html.includes('id="examPanel"'));
 html=html.replace(/<body class="([^"]+)"/,'<body class="$1 yk-exam-start-ui"');
 assert(html.includes(' yk-exam-start-ui"'));
 html=html.replace('</head>','<link rel="stylesheet" href="/assets/'+style+'?v=6"></head>');
 html=html.replace('</body>','<script defer src="/assets/'+script+'?v=5"></script></body>');
 if(file!=='mock-second-license.html'){
   const anchor="if(r.res.status===409&&r.data?.reason==='resume_other'){";
   assert.equal(html.split(anchor).length,2,'Expected existing conflict handler');
   // If our inline UI handles this known server conflict, no duplicate modal alert.
   // If enhancement fails or is absent, existing alert remains the fallback.
   html=html.replace(anchor,anchor+"\n if(!document.dispatchEvent(new CustomEvent('yk-exam-resume-other',{cancelable:true,detail:{requested:type,type:r.data.resumeType}})))return;");
 }
 writeFileSync(target,html);
}
untouched.forEach((path,i)=>assert(snapshot[i].equals(readFileSync(join(root,path))),path+' must remain byte-identical'));
console.log('PASS: Exam UI applied to 13 dedicated exam pages (directory and Home untouched); no backend, engine or permission changes');

