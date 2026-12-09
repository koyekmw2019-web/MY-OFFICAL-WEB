/** Directory footer only, after the existing production build passes. */
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,copyFileSync,readdirSync} from 'node:fs';
const path='dist/mock-exams.html',before=readFileSync(path,'utf8');
const href='/assets/yk-exam-directory-footer-v2.css?v=20261209a';
assert.equal(before.split('<body class="yk787-exam-page').length,2);
assert.equal(before.split('</head>').length,2);
assert(before.includes('<footer>')&&before.includes('id="ykPrepMountV750"')&&before.includes('id="yk-mobile-nav"'));
const after=before.replace('<body class="yk787-exam-page','<body class="yk787-exam-page yk-exam-directory-footer-v2').replace('</head>','<link rel="stylesheet" href="'+href+'"></head>');
assert.equal(after.replace(' yk-exam-directory-footer-v2','').replace('<link rel="stylesheet" href="'+href+'">',''),before);
copyFileSync('assets/yk-exam-directory-footer-v2.css','dist/assets/yk-exam-directory-footer-v2.css');
writeFileSync(path,after);
for(const p of readdirSync('dist',{recursive:true}).filter(p=>p.endsWith('.html'))){
 const s=readFileSync('dist/'+p,'utf8');assert.equal(s.split(href).length-1,p==='mock-exams.html'?1:0,p);
}
console.log('PASS Exam Center footer patch scoped to directory only, unchanged original markup and actions');
