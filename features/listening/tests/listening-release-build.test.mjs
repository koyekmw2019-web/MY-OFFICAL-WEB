import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {buildListeningRelease} from '../integration/apply-listening-ui.mjs';
import {catalog, categorySummary} from '../public/listening-ui/catalog.js';
test('Listening release installs the standalone route and preserves every existing page', () => {
 const dir = mkdtempSync(join(tmpdir(), 'listening-release-'));
 try {
  const pages = ['index.html', 'login.html', 'video-class.html', 'study/jlpt-center.html', 'privacy.html'];
  const drawer = readFileSync(new URL('../../../qa/menu-slidein-pr7/drawer.html', import.meta.url), 'utf8');
  mkdirSync(join(dir, 'study'));
  const pageBody = path => '<main>' + path + '</main>' + drawer + '<footer><a href="/privacy.html">Privacy Policy</a></footer>';
  for (const path of pages) writeFileSync(join(dir, path), pageBody(path));

  assert.throws(() => buildListeningRelease(dir));
  const result = buildListeningRelease(dir, {releaseCandidate: true});
  assert.equal(result.drawerPages, 0);
  for (const path of pages) assert.equal(readFileSync(join(dir, path), 'utf8'), pageBody(path));
  for (const path of ['study/listening-center.html', 'listening-ui/listening.js', 'listening-ui/listening.css',
                      'listening-ui/main-header.css', 'listening-ui/main-drawer.css', 'listening-ui/yk-logo.svg', 'listening-ui/catalog.js']) {
   assert.deepEqual(readFileSync(join(dir, path)), readFileSync(new URL('../public/' + path, import.meta.url)));
  }
  assert.throws(() => buildListeningRelease(dir, {releaseCandidate: true}), /no overwrite/);
 } finally {
  rmSync(dir, {recursive: true, force: true});
 }
});
test('category durations sum exactly to the individually displayed lessons',()=>{
 for(const [key,v,q,t] of [['ALL',35,70,'42:23'],['TRUCK',15,30,'17:46'],['TAXI',10,20,'12:22'],['BUS',10,20,'12:15']]){
  const x=categorySummary(key);assert.equal(x.videos,v);assert.equal(x.questions,q);assert.equal(x.duration,t);
  const seconds = value => value.split(':').reduce((m, s) => m * 60 + Number(s), 0);
  const lessons = key === 'ALL' ? Object.values(catalog).flat() : catalog[key];
  assert.equal(seconds(t), lessons.reduce((sum, [, duration]) => sum + seconds(duration), 0));
 }
});
