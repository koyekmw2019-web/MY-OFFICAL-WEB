/** Header release contract: every emitted page, including the dedicated JLPT
 * center and all exam routes, uses the same original logo/brand exactly once.
 * Existing navigation, contextual links and theme/language scripts are retained. */
import assert from 'node:assert/strict';
import {readFileSync,readdirSync,existsSync} from 'node:fs';
import {join,resolve} from 'node:path';
const out=resolve('dist');
const files=readdirSync(out,{recursive:true}).filter(x=>x.endsWith('.html'));
assert(files.length>=42);
const css=readFileSync(join(out,'assets/yk-unified-header.css'),'utf8');
assert(existsSync(join(out,'yk-192.png')));
assert(css.includes('prefers-reduced-motion:reduce')&&css.includes('ykUnifiedPulse 2.8s')&&css.includes('ykUnifiedDot'));
assert(css.includes('data-yk-ui-theme="light"')&&css.includes('yk-unified-wordmark'));
for(const file of files){
 const s=readFileSync(join(out,file),'utf8');
 const header=[...s.matchAll(/<(?:header|div)\b[^>]* data-yk-unified-header="([^"]+)"[^>]*>/g)];
 assert.equal(header.length,1,file+' unified header');
 assert.equal(s.split('class="yk-unified-wordmark"').length,2,file+' duplicate brand');
 const b=s.match(/<a\b[^>]*class="yk-unified-brand(?: [^"]*)?"[^>]*>[\s\S]*?<\/a>/);
 assert(b&&b[0].includes('href="/#home"')&&b[0].includes('aria-label="STUDYING WITH YE KUN (YKOC) Home"'),file+' missing accessible Home link');
 assert(b[0].includes('src="/yk-192.png"')&&b[0].includes('translate="no">𝐘𝐊𝐎𝐂</span>'),file+' brand not original');
 assert.equal(s.split('yk-unified-header.css?v=ykoc1').length,2,file+' missing single CSS');
 const end=s.indexOf('id="siteMenu"'),first=s.slice(header[0].index,end);
 assert.equal((first.match(/id="(?:menuToggle|ykDrawerOpen)"/g)||[]).length,1,file+' lost original drawer trigger');
 assert(s.includes('id="siteMenu"')&&s.includes('id="yk-mobile-nav"'),file+' navigation lost');
 assert(s.includes('yk-ui-preferences.js'),file+' missing UI preferences');
 if(header[0][1]==='home-exam')assert(first.includes('class="lang lang-switch"'),file+' language controls missing');
 if(header[0][1]==='dashboard')assert(first.includes('id="ykDashboardLangPicker"'),file+' dashboard language lost');
 if(header[0][1]==='video')assert(first.includes('id="vcLanguage"')&&first.includes('id="vcAccountLink"'),file+' video control hooks missing');
 if(header[0][1]==='reports')assert(first.includes('href="/admin-dashboard.html" class="back"'),file+' reports back action lost');
 if(header[0][1]==='n2')assert(first.includes('N2 Lessons'),file+' N2 back action lost');
}
console.log('PASS unified header contract: '+files.length+' routes; accessible original Home/logo, wordmark and existing UI controllers.');
