import assert from 'node:assert/strict';
import {readFileSync,readdirSync,existsSync} from 'node:fs';
import {join} from 'node:path';
const [base,candidate]=process.argv.slice(2);
assert(base&&candidate);
const read=(dir,p)=>readFileSync(join(dir,p),'utf8');
const pages=readdirSync(base,{recursive:true}).filter(p=>p.endsWith('.html'));
const urls=[...read('qa/menu-slidein-pr7','drawer.html').matchAll(/href="(https:\/\/(?:www\.facebook\.com|www\.instagram\.com|www\.tiktok\.com|youtube\.com)[^"]+)"/g)].map(m=>m[1]);
assert.equal(urls.length,7);
let count=0;
for(const p of pages){
 const before=read(base,p),after=read(candidate,p);
 if(!before.includes('id="siteMenu"')){assert.equal(after,before,p);continue;}
 assert(after.includes('data-listening-tile'),p);
 assert(after.includes('href="/#portal"'),p);
 const prev=before.match(/<section aria-label="Social media"[\s\S]*?<\/section>/)?.[0];
 assert(prev&&after.includes(prev),p+' original social links changed');
 assert(after.includes('href="/privacy.html"'),p);
 count++;
}
assert(count>=35);
const route='study/listening-center.html';
assert(!existsSync(join(base,route))&&existsSync(join(candidate,route)));
const js=read(candidate,'listening-ui/listening.js');
for(const url of urls)assert(js.includes('href="'+url+'"'),url);
assert(js.includes('/assets/mrye-menu-logo.webp')&&js.includes('href="/privacy.html"'));
assert(existsSync(join(candidate,'assets/mrye-menu-logo.webp')));
assert(!/qa-audit|qa-access|data-qa-recovery-route/.test(js));
console.log('PASS actual generated Listening candidate; '+count+' existing drawers preserved; OFF build unchanged');
