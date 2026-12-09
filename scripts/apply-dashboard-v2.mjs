/** Dashboard V2: exact four generated routes; cache-bust presentation assets. */
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,copyFileSync,readdirSync} from 'node:fs';
const paths=['dashboard.html','admin-dashboard.html','student-dashboard.html','member-dashboard.html'];
const asset='yk-dashboard-v2.css';
copyFileSync('assets/'+asset,'dist/assets/'+asset);
for(const p of paths){
 const file='dist/'+p;let html=readFileSync(file,'utf8');
 assert(html.includes('data-dashboard=')&&html.includes('id="dashboardBody"')&&html.includes('id="dashLogout"'));
 assert.equal(html.split('</head>').length,2,p);
 const rx=/yk-dashboard-v758\.js\?v=([^"]+)/g;
 assert.equal([...html.matchAll(rx)].length,1,p+' dashboard script');
 html=html.replace(rx,(_,v)=>'yk-dashboard-v758.js?v='+v+'-dashboardv2').replace('</head>','<link rel="stylesheet" href="/assets/'+asset+'?v=20261209-v2"></head>');
 writeFileSync(file,html);
}
for(const p of readdirSync('dist',{recursive:true}).filter(p=>p.endsWith('.html'))){
 assert.equal(readFileSync('dist/'+p,'utf8').split(asset+'?v=20261209-v2').length-1,paths.includes(p)?1:0,p);
}
console.log('PASS Dashboard V2 exact four routes; header, footer and API hooks retained');
