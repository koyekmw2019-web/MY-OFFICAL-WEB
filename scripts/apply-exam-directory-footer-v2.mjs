/** Directory footer only, after the existing production build passes. */
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,copyFileSync,readdirSync} from 'node:fs';
const path='dist/mock-exams.html',before=readFileSync(path,'utf8');
const href='/assets/yk-exam-directory-footer-v2.css?v=20261209d';
const body=before.match(/<body\b[^>]*>/gi);
assert.equal(body?.length,1,'one body element');
const cls=body[0].match(/\bclass="([^"]*)"/);
assert(cls&&cls[1].split(/\s+/).includes('yk787-exam-page'),'exam directory body class: '+body[0]);
assert(!cls[1].includes('yk-exam-directory-footer-v2'));
const tagged=body[0].replace(cls[0],'class="'+cls[1]+' yk-exam-directory-footer-v2"');
assert.equal(before.split('</head>').length,2);
assert(before.includes('<footer>')&&before.includes('id="ykPrepMountV750"')&&before.includes('id="yk-mobile-nav"'));
const after=before.replace(body[0],tagged).replace('</head>','<link rel="stylesheet" href="'+href+'"></head>');
assert.equal(after.replace(' yk-exam-directory-footer-v2','').replace('<link rel="stylesheet" href="'+href+'">',''),before);
copyFileSync('assets/yk-exam-directory-footer-v2.css','dist/assets/yk-exam-directory-footer-v2.css');
writeFileSync(path,after);
for(const p of readdirSync('dist',{recursive:true}).filter(p=>p.endsWith('.html'))){
 const s=readFileSync('dist/'+p,'utf8');assert.equal(s.split(href).length-1,p==='mock-exams.html'?1:0,p);
}
console.log('PASS Exam Center footer patch scoped to directory only, unchanged original markup and actions');

// Mobile-only guide-link visibility, including Home/Study and Exam Center.
const mobileHref='/assets/yk-mobile-footer-links.css?v=20261209c';
copyFileSync('assets/yk-mobile-footer-links.css','dist/assets/yk-mobile-footer-links.css');
const targets=[];
for(const p of readdirSync('dist',{recursive:true}).filter(p=>p.endsWith('.html'))){
 const file='dist/'+p,s=readFileSync(file,'utf8');
 const match=s.match(/<nav\b[^>]*class="[^"]*\bseo-links-v781\b[^"]*"[^>]*>[\s\S]*?<\/nav>/g);
 if(!match)continue;
 assert.equal(match.length,1,p);assert.equal((match[0].match(/<a\b/g)||[]).length,6,p);
 assert.equal(s.split('</head>').length,2,p);
 const link='<link rel="stylesheet" href="'+mobileHref+'">';
 const out=s.replace('</head>',link+'</head>');
 assert.equal(out.replace(link,''),s,p);
 writeFileSync(file,out);targets.push(p);
}
assert(targets.includes('index.html')&&targets.includes('mock-exams.html'));
console.log('PASS mobile footer guide links hidden by CSS only; desktop and all six original links preserved on '+targets.length+' pages',JSON.stringify(targets));

// Auth page has a different footer from the public guide routes.
const loginPath='dist/login.html',login=readFileSync(loginPath,'utf8');
assert(login.includes('class="yk-auth-footer"')&&login.includes('data-t="exams"')&&login.includes('class="auth-guest"')&&login.includes('id="loginForm"')&&login.includes('id="signupForm"')&&login.includes('id="forgotForm"'));
assert.equal(login.split('</head>').length,2);assert(!login.includes(mobileHref));
const loginLink='<link rel="stylesheet" href="'+mobileHref+'">';
const loginAfter=login.replace('</head>',loginLink+'</head>');
assert.equal(loginAfter.replace(loginLink,''),login);
writeFileSync(loginPath,loginAfter);
console.log('PASS mobile login footer presentation only; original auth forms and links preserved');

const videoPath='dist/video-class.html',video=readFileSync(videoPath,'utf8');
assert(video.includes('class="vc-footer"')&&video.includes('class="wrap vc-footer-inner"')&&video.includes('Official YouTube')&&video.includes('id="vcPlayerDialog"'));
assert.equal(video.split('</head>').length,2);assert(!video.includes(mobileHref));
const videoLink='<link rel="stylesheet" href="'+mobileHref+'">';
const videoAfter=video.replace('</head>',videoLink+'</head>');
assert.equal(videoAfter.replace(videoLink,''),video);
writeFileSync(videoPath,videoAfter);
console.log('PASS Study and Video compact mobile footer styling; original video links and contact forms preserved');
