// Run with node --test test.mjs. Only Node built-ins are used.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Script, runInNewContext } from 'node:vm';

const html = readFileSync(new URL('index.html', import.meta.url), 'utf8');
const script = html.split('<script>')[1].split('</script>')[0];
const core = script.split('/* core:start */')[1].split('/* core:end */')[0];
const { aligned, cropFrom, fit, checkedTrack, estimate, nextFrameTime } =
  runInNewContext(core + '\n;({aligned,cropFrom,fit,checkedTrack,estimate,nextFrameTime})');

test('standalone script parses and denies remote connections', () => {
  new Script(script);
  assert.match(html, /connect-src 'none'/);
  assert.match(html, /media-src blob:/);
  assert.doesNotMatch(html, /https?:\/\/|\bfetch\(|XMLHttpRequest|localStorage|sessionStorage/);
});

test('sync waits for each hit and uses only shared clip time', () => {
  const a = { hit: 1, duration: 2 };
  const b = { hit: .25, duration: .75 };
  assert.equal(aligned([]), null);
  assert.equal(aligned([a, {hit:null}]), null);
  assert.deepEqual([...aligned([a])], [-1, 1]);
  assert.deepEqual([...aligned([a,b])], [-.25,.5]);
  assert.deepEqual([...aligned([{hit:7,duration:20}])], [-1.5,3]);
});

test('reversed corners, tall and wide crops preserve proportions', () => {
  assert.deepEqual([...cropFrom([.75,.75],[.25,0])], [.25,0,.5,.75]);
  assert.deepEqual([...fit(800,600,2,[0,0,1,1])], [0,100,800,400]);
  assert.deepEqual([...fit(800,600,2,[0,0,.25,1])], [250,0,300,600]);
});

const clip = { hit:1, aspect:1.5, duration:2, box:[0,0,1,1] };
const samples = [{t:.98, joints:{}}, {t:1.01,joints:{ra:[.2,.7,.8],la:[.3,.5,.4]}}];
const track = {version:1, contact:1, ...clip, samples};
test('keep confident joints only near their own timestamp', () => {
  assert.equal(checkedTrack(track,clip), samples);
  assert.deepEqual(Object.keys(estimate(samples,1)), ['ra']);
  assert.deepEqual(Object.keys(estimate(samples,1.5)), []);
  assert.deepEqual(Object.keys(estimate([],1)), []);
});
test('reject mismatched clip, crop, schema, time or joint coordinates', () => {
  for(const bad of [
    {duration:8},{aspect:.5},{version:7},{contact:1.2},{box:[0,0,.5,1]},
    {samples:[...samples].reverse()},{samples:[{t:1,joints:{ra:[2,0,.4]}}]},
    {samples:[{t:1,joints:{ra:[.1,NaN,.4]}}]},{samples:[]}
  ]) assert.throws(()=>checkedTrack({...track,...bad},clip));
  assert.throws(()=>checkedTrack(track,{...clip,hit:null}));
});

test('guided playback respects speed, slow decoding and the marked return', () => {
  assert.equal(nextFrameTime(2,100,.5,3),2.05);
  assert.equal(nextFrameTime(2,100,.25,3),2.025);
  assert.equal(nextFrameTime(2,1200,.5,3),2.125);
  assert.equal(nextFrameTime(2.99,100,.5,3),3);
});

test('the starting view offers one local video before the illustrated comparison', () => {
  assert.match(html, /Choose my video<input id="pickVideo" type="file" accept="video\/\*"/);
  assert.match(html, /<section id="advanced" hidden>/);
  assert.doesNotMatch(html, /src="data:video/);
});

test('the welcome example uses only the bundled still, with no external image hosts', () => {
  assert.match(html, /img-src 'self' blob: data:;/);
  assert.deepEqual([...html.matchAll(/\bsrc=["']([^"']+)["']/g)].map(match => match[1]), ['replay.png']);
  const png = readFileSync(new URL('replay.png', import.meta.url));
  // The court crop and the foot marker share this coordinate system.
  assert.equal(png.readUInt32BE(16), 990);
  assert.equal(png.readUInt32BE(20), 667);
});
