/** YKOC header-only output transform. Reuse the original Home icon and pulse,
 * preserve existing header IDs, controls, handlers and all non-header HTML.
 * Runs last, after every existing page builder, including JLPT Center. */
import assert from 'node:assert/strict';
import {copyFileSync,readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
const out=resolve('dist'),asset='yk-unified-header.css';
const link='<link rel="stylesheet" href="/assets/'+asset+'?v=ykoc1">';
const mark='<span class="yk-unified-mark" aria-hidden="true"><img src="/yk-192.png" alt="" width="40" height="40" loading="eager" decoding="async"></span><span class="yk-unified-wordmark" aria-hidden="true" translate="no">𝐘𝐊𝐎𝐂</span>';
const classAdd=(tag,cls)=>tag.includes('class="')?tag.replace('class="','class="'+cls+' '):tag.replace(/>$/,' class="'+cls+'">');
const bodyRe=/<body\b[^>]*>/;
const headerRe=/^\s*(?:<a class="skip-link"[^>]*>[^<]*<\/a>\s*)?(<(?:div|header)\b[^>]*(?:class="(?:top|topbar|vc-header|yk-auth-header|yk82-top|ykn2-header)(?:\s[^"]*)?"|data-yk-header-fix05="reports")[^>]*>)/;
const family=(tag)=>tag.match(/data-yk-header-fix05="([^"]+)"/)?.[1]||(tag.includes('class="topbar"')?'dashboard':'home-exam');
const innerClasses={dashboard:'top-inner', 'home-exam':'top-in',video:'vc-header-inner',study:'inner',jlpt:'yk82-top-inner',n2:'ykn2-header-inner',reports:'bar'};
const brandRe=/<a\b[^>]*>[\s\S]*?<\/a>/g;
const pages=readdirSync(out,{recursive:true}).filter(p=>p.endsWith('.html')).sort();
assert(pages.length>=42,'Missing expected public pages');
const output=new Map();
for(const file of pages){
  const raw=readFileSync(join(out,file),'utf8'),body=raw.match(bodyRe);
  assert(body, file+' missing body');
  const start=body.index+body[0].length,tail=raw.slice(start),m=tail.match(headerRe);
  assert(m,file+' missing recognizable first header');
  const tag=m[1],kind=family(tag),headerStart=start+m[0].indexOf(tag);
  // Brand anchor is the first image-linked anchor within the header shell.
  // Reports has a preceding contextual Back link, which remains unchanged.
  const boundary=tail.indexOf('id="siteMenu"');
  assert(boundary>=0,file+' missing drawer');
  const headerPrefix=tail.slice(0,Math.min(boundary,12000));
  const candidates=[...headerPrefix.matchAll(brandRe)].filter(x=>/<img\b[^>]*src="\/(?:yk-192\.png|assets\/yk-horizontal-white-v778\.webp)"/.test(x[0]));
  assert(candidates.length>=1,file+' missing original logo');
  const old=candidates[0][0],brandOpen=old.match(/^<a\b[^>]*>/)[0];
  let changedBrand=classAdd(brandOpen,'yk-unified-brand')
    .replace(/href="[^"]*"/,'href="/#home"')
    .replace(/aria-label="[^"]*"/,'aria-label="STUDYING WITH YE KUN (YKOC) Home"');
  if(!changedBrand.includes('aria-label='))changedBrand=changedBrand.replace(/>$/,' aria-label="STUDYING WITH YE KUN (YKOC) Home">');
  assert(changedBrand.includes('aria-label=')&&changedBrand.includes('href="/#home"'),file+' invalid brand anchor');
  changedBrand+=mark+'</a>';
  let s=raw.slice(0,start)+tail.replace(old,()=>changedBrand);
  let header=tag.replace(/>$/,' data-yk-unified-header="'+kind+'">');
  if(kind==='auth')header=classAdd(header,'yk-unified-header-inner');
  s=s.slice(0,headerStart)+s.slice(headerStart).replace(tag,()=>header);
  if(kind!=='auth'){
    const cls=innerClasses[kind];
    assert(cls,file+' unknown header family '+kind);
    const shellRe=new RegExp('<div\\b[^>]*class="(?:[^"]*\\s)?'+cls+'(?:\\s[^"]*)?"[^>]*>');
    const suffix=s.slice(headerStart+header.length);
    const shell=suffix.match(shellRe);
    assert(shell&&shell.index<150,file+' missing immediate header shell');
    s=s.slice(0,headerStart+header.length)+suffix.replace(shell[0],()=>classAdd(shell[0],'yk-unified-header-inner'));
  }
  assert.equal(s.split('</head>').length,2,file+' head boundary');
  s=s.replace('</head>',link+'</head>');
  assert.equal(s.split('class="yk-unified-wordmark"').length,2,file+' duplicate wordmark');
  output.set(file,s);
}
copyFileSync(resolve('assets',asset),join(out,'assets',asset));
for(const [file,html] of output)writeFileSync(join(out,file),html,'utf8');
console.log('PASS unified YKOC header: '+output.size+' published HTML routes; existing controls, navigation and page contents preserved.');
