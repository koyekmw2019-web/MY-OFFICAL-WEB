/** Dashboard V2: only add one stylesheet to the existing four generated shells. */
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,existsSync,readdirSync} from 'node:fs';
const routes=['dashboard.html','admin-dashboard.html','student-dashboard.html','member-dashboard.html'];
const href='/assets/yk-dashboard-v2.css?v=20261209v2';
assert(existsSync('dist/assets/yk-dashboard-v2.css'));
for(const p of routes){
 const path='dist/'+p,s=readFileSync(path,'utf8');
 assert(s.includes('id="dashboardBody"')&&s.includes('id="dashLogout"')&&s.includes('id="yk-mobile-nav"'),p);
 assert.equal(s.split('</head>').length,2,p);assert(!s.includes(href),p);
 const next=s.replace('</head>','<link rel="stylesheet" href="'+href+'"></head>');
 assert.equal(next.replace('<link rel="stylesheet" href="'+href+'">',''),s);
 writeFileSync(path,next);
}
for(const p of readdirSync('dist',{recursive:true}).filter(p=>p.endsWith('.html'))){
 const h=readFileSync('dist/'+p,'utf8');assert.equal(h.split(href).length-1,routes.includes(p)?1:0,p);
}
console.log('PASS Dashboard V2 scoped four pages, presentation-only stylesheet');
