import assert from 'node:assert/strict';
import {readFileSync,readdirSync,existsSync} from 'node:fs';
import {join} from 'node:path';
const read=p=>readFileSync(p,'utf8');
for(const p of ['index.html','login.html','study/listening-center.html','study/jlpt-center.html','video-class.html','assets/identity.bundle.js'])assert(existsSync(join('dist',p)),p);
const home=read('dist/index.html'),login=read('dist/login.html');
assert.equal((home.match(/data-qa-recovery-route/g)||[]).length,1);
assert(home.indexOf('data-qa-recovery-route')<home.indexOf('identity.bundle.js'));
assert.equal((login.match(/data-qa-auth-banner/g)||[]).length,1);
assert(login.includes('id="newPasswordForm"'));
let count=0;
for(const p of readdirSync('dist',{recursive:true}).filter(p=>p.endsWith('.html')&&p!=='study/listening-center.html')){
 const h=read(join('dist',p));
 if(!h.includes('id="siteMenu"'))continue;
 assert.equal((h.match(/data-listening-tile/g)||[]).length,1,p);
 assert(h.includes('href="/#portal"'),p);
 assert(h.includes('href="/video-class.html"'),p);
 assert(h.includes('id="yk-mobile-nav"'),p);
 count++;
}
assert(count>=35);
assert(read('dist/study/listening-center.html').includes('data-integrated="true"'));
assert(read('dist/listening-ui/listening.js').includes("'/study/jlpt-center.html'"));
assert(!existsSync('netlify/functions/listening-qa.mjs')&&!existsSync('netlify/functions/stream-smoke.mjs'),'No synthetic access endpoint');
console.log('Generated Main menu checks passed for '+count+' pages');
