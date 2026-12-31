// Run with node --test test.mjs. Only Node built-ins are used.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Script, runInNewContext } from 'node:vm';

const html = readFileSync(new URL('index.html', import.meta.url), 'utf8');
const script = html.split('<script>')[1].split('</script>')[0];
const core = script.split('/* core:start */')[1].split('/* core:end */')[0];
const { aligned, cropFrom, fit, checkedTrack, estimate, nextFrameTime } =
  runInNewContext(core + '\n;({aligned,cropFrom,fit,checkedTrack,estimate,nextFrameTime})');

const { jointAngle, racketBreadth, readableAngle, kneeChange, posePoints, projectedHeight, playerBox, frameRect, windowTimes, closestIndex } =
  runInNewContext(core + '\n;({jointAngle,racketBreadth,readableAngle,kneeChange,posePoints,projectedHeight,playerBox,frameRect,windowTimes,closestIndex})');

test('standalone script allows four pose and three converter downloads with no media hosts', () => {
  new Script(script);
  const assets=runInNewContext(script.slice(script.indexOf("const source='https://"),script.indexOf('let cachedPose'))+';assets');
  const base='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.4.0/';
  const allowed=[base+'vision_bundle.mjs',base+'wasm/vision_wasm_internal.js',
    base+'wasm/vision_wasm_internal.wasm',
    'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task'];
  assert.deepEqual(Array.from(assets,([path])=>path),allowed);
  assert.ok(assets.every(([,hash])=>Buffer.from(hash,'base64').length===32));
  const converters=runInNewContext(script.slice(script.indexOf('const converters='),script.indexOf('async function verifiedAsset'))+';converters');
  const extra=['https://cdn.jsdelivr.net/npm/mediabunny@1.66.8/dist/bundles/mediabunny.min.cjs', 'https://cdn.jsdelivr.net/npm/@wasmpeg/cpu@1.0.1/dist/cpu.js', 'https://cdn.jsdelivr.net/npm/@wasmpeg/cpu@1.0.1/dist/cpu.wasm'];
  assert.deepEqual(Array.from(converters,([path])=>path),extra);
  assert.ok(converters.every(([,hash])=>Buffer.from(hash,'base64').length===32));
  assert.ok(html.includes('connect-src blob: '+[...allowed,...extra].join(' ')+';'));
  assert.match(html, /media-src 'self' blob:;/);
  assert.match(html, /integrity:'sha256-'\+hash/);
  assert.match(script, /credentials:'omit'/);
  assert.equal(script.match(/\bfetch\(/g).length,1);
  assert.doesNotMatch(script, /XMLHttpRequest|sendBeacon|localStorage|sessionStorage|indexedDB|FormData/);
  const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
  assert.equal(new Set(ids).size,ids.length);
});

const { hasPreview, videoIssue, readIssue } = runInNewContext(
  core+';({hasPreview,videoIssue,readIssue})');

test('long phone videos and MOV files can open without a size or extension requirement',()=>{
  const video={size:191100000, type:'video/quicktime', name:'Automatic highlights'};
  assert.equal(videoIssue(video),'');
  assert.equal(videoIssue({...video,type:'',name:'highlight.MOV'}),'');
  assert.match(videoIssue({...video,size:0}),/empty/);
  assert.match(videoIssue({...video,type:'image/png',name:'frame.png'}),/video file/);
  assert.match(readIssue(2),/access/);
  assert.match(readIssue(3),/reading/);
  const frame={readyState:2,videoWidth:1920,videoHeight:1080,duration:535,seeking:false};
  assert.ok(hasPreview(frame));
  for(const changes of [{readyState:1},{videoWidth:0},{videoHeight:0},{duration:Infinity},
    {duration:0},{duration:NaN},{seeking:true}])assert.equal(hasPreview({...frame,...changes}),false);
});

// Drive the actual import callbacks with a controllable media clock. Some
// mobile browsers skip loadeddata or defer decoding until a second tap.
function pendingPreview(){
  const state={elapsed:0,accepted:0,failed:0};
  const video=Object.assign(new EventTarget(),{
    readyState:1,videoWidth:1920,videoHeight:1080,duration:535,
    setAttribute(){},load(){},pause(){},removeAttribute(){},remove(){},
    play(){this.readyState=2;return Promise.resolve()}
  });
  const resume={hidden:true},cancel={},note={setAttribute(){}};
  const controls={
    querySelector:sel=>({'.resume':resume,'.cancelLoad':cancel,span:note})[sel],
    remove(){state.removed=true},scrollIntoView(){}
  };
  const code=script.slice(script.indexOf('const opening='),script.indexOf('function discardCandidate'));
  const {readPreview,dispose}=runInNewContext(code+';({readPreview,dispose})',{
    $:()=>({content:{firstElementChild:{cloneNode:()=>controls}}}),
    updateNavigation(){},hasPreview,performance:{now:()=>state.elapsed},document:{body:{append(){}}},
    URL:{createObjectURL:()=>'blob:test',revokeObjectURL:url=>{state.revoked=url}},
    setInterval:fn=>{state.tick=fn;return 1},clearInterval:()=>{state.tick=null}
  });
  const host={after(){},querySelector:()=>({focus(){}})};
  readPreview(video,{},host,()=>state.accepted++,reason=>{state.failed++;state.reason=reason},()=>dispose(video));
  return {video,resume,cancel,state};
}

test('canplay can deliver the first frame without loadeddata, exactly once',()=>{
  const {video,state}=pendingPreview();
  video.dispatchEvent(new Event('loadedmetadata'));
  assert.equal(state.accepted,0);
  video.readyState=3;
  for(const name of ['canplay','loadeddata','seeked'])video.dispatchEvent(new Event(name));
  assert.equal(state.accepted,1);
  assert.ok(state.removed && !state.tick);
});

test('a delayed frame still opens after 15 seconds without any media event',()=>{
  const {video,state,resume}=pendingPreview();
  state.elapsed=16500;state.tick();
  assert.ok(!resume.hidden && !state.accepted && !state.failed);
  video.readyState=2;state.tick();
  assert.equal(state.accepted,1);
  assert.equal(state.tick,null);
});

test('late metadata can settle, audio alone or an unknown length cannot hang the picker',()=>{
  const late=pendingPreview();
  Object.assign(late.video,{readyState:2,duration:Infinity});
  late.state.tick();
  late.video.duration=535;late.video.dispatchEvent(new Event('durationchange'));
  assert.equal(late.state.accepted,1);
  for(const [values,message] of [[{videoWidth:0},/video track/],[{duration:Infinity},/length/]]){
    const {video,state}=pendingPreview();
    Object.assign(video,values,{readyState:2});
    state.tick();state.elapsed=3100;state.tick();
    assert.equal(state.failed,1);
    assert.match(state.reason,message);
    assert.ok(state.removed && !state.tick);
  }
});

test('tap to load recovers a paused preload, cancel detaches stale callbacks',async()=>{
  const first=pendingPreview();
  first.cancel.onclick();
  first.video.readyState=3;
  first.video.dispatchEvent(new Event('canplay'));
  assert.equal(first.state.accepted,0);
  assert.equal(first.state.revoked,'blob:test');
  assert.equal(first.state.tick,null);
  const next=pendingPreview();
  next.state.elapsed=3000;next.state.tick();
  next.resume.onclick();await Promise.resolve();
  assert.equal(next.state.accepted,1);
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

test('guided playback respects speed, slow decoding and the end of the clip', () => {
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

test('the optional demo is local and separate from the traced example', () => {
  const link = html.match(/<a id="watchDemo" href="([^"]+)"/)[1];
  assert.equal(link, 'demo.mp4');
  const film = html.match(/<video id="demoFilm"[^>]*>/)[0];
  assert.match(film, /controls playsinline preload="none"/);
  assert.doesNotMatch(film, /autoplay|src=/);
  assert.match(html, /<dialog id="demo" aria-labelledby="demoTitle"/);
  const file=readFileSync(new URL(link,import.meta.url));
  assert.equal(file.toString('ascii',4,8),'ftyp');
  assert.ok(file.indexOf('moov')>0 && file.indexOf('moov')<file.indexOf('mdat'));
  const readme=readFileSync(new URL('README.md',import.meta.url),'utf8');
  assert.ok(readme.includes('https://willmather95.github.io/padel-replay/'+link));
});

test('the opening film is local, silent and small, and starts on its contact frame', () => {
  const film = html.match(/<video id="contactFilm"[^>]*>/)[0];
  assert.match(film, /src="contact\.mp4" poster="contact\.jpg" muted loop playsinline/);
  assert.match(film, /preload="none"/);
  // Playback starts in script, after checking for reduced motion.
  assert.doesNotMatch(film, /autoplay|controls/);
  // Videos stay hidden unless they are named here.
  assert.match(html, /video:not\([^)]*#contactFilm[^)]*\)\{[^}]*opacity:0/);
  const file=readFileSync(new URL('contact.mp4',import.meta.url)),still=readFileSync(new URL('contact.jpg',import.meta.url));
  assert.ok(file.indexOf('moov')>0 && file.indexOf('moov')<file.indexOf('mdat'));
  assert.equal(file.indexOf('soun'),-1);
  assert.equal(still.indexOf('Exif'),-1);
  assert.ok(file.length<900_000);
  // The ring times are read off this exact film. A new film needs new times.
  assert.equal(createHash('sha256').update(file).digest('hex'),'812ac0e8cbf2eb1b2acf484baa724592ef5695bae865c2305bc402dc1f98e02e');
  assert.ok(html.includes('contact=[10.05,1.8],landing=[3.45,6.1]'));
  assert.ok(still.length<160_000);
  const config=readFileSync(new URL('vite.config.mjs',import.meta.url),'utf8');
  for(const name of ['contact.mp4','contact.jpg'])assert.ok(config.includes('"'+name+'"'));
});

const { courtFrame, courtTime, courtMs, lessonPhase, lessonTime, lobTip } =
  runInNewContext(core + '\n;({courtFrame,courtTime,courtMs,lessonPhase,lessonTime,lobTip})');

test('the body map uses the reviewed local walkthrough without autoplay', () => {
  const video = html.match(/<video id="footage"[^>]*>/)[0];
  assert.match(video, /muted playsinline preload="none"/);
  assert.match(script, /footage\.src='demo\.mp4'/);
  assert.doesNotMatch(video,/autoplay/);
  const file = readFileSync(new URL('demo.mp4', import.meta.url));
  // The crop and frame clock depend on this particular 720 by 1280 edit.
  assert.equal(createHash('sha256').update(file).digest('hex'),
    'c078fa41fd187852816f18b21b28b4be535ae427f8cd30a95fa5fabfe3e069a8');
});

test('the opening cut and trace agree through the contact hold and follow-through', () => {
  assert.deepEqual([-500,-350,0,350,500].map(courtFrame), [10,10,32,71,71]);
  assert.equal(courtMs(0),-350);
  assert.equal(courtMs(2.5),350);
  for(let i=10;i<=71;i++){
    const ms=courtMs(i/30);
    assert.equal(courtFrame(ms),i>=32&&i<=45?32:i);
    assert.equal(courtMs(courtTime(ms)),ms);
  }
  for(let t=-350;t<=350;t++)assert.ok(Math.abs(courtMs(courtTime(t))-t)<=8);
});

test('the four body cues match the hand-corrected contact and finish',()=>{
  const trace=script.slice(script.indexOf('const trace='),script.indexOf('const screen='));
  const sample=script.slice(script.indexOf("const names=['head'"),script.indexOf('function prepareCourt()'));
  const at=runInNewContext(core+trace+sample+';sampleTrace');
  assert.deepEqual([...html.matchAll(/<button data-cue="(\w+)"/g)].map(m=>m[1]),['arm','shoulders','legs','feet']);
  assert.equal(readableAngle(at(0),'r','sew'),130);
  assert.equal(projectedHeight(at(0),'r'),'about level with');
  assert.equal(readableAngle(at(-350),'r','hka'),145);
  assert.equal(readableAngle(at(0),'r','hka'),130);
  assert.deepEqual(Array.from(at(350).ra,(n,i)=>n-at(0).ra[i]),[-25,61]);
  assert.doesNotMatch(html,/watch (?:my|the) right foot/i);
});

test('demo clock names contact and preserves the sign and precision of scrubbed times',()=>{
  assert.deepEqual([-350,-1,0,1,350].map(lessonTime),['−0.35 s','−0.001 s','Contact','+0.001 s','+0.35 s']);
});

test('the example has a contact still without an eager movie source',()=>{
  const video=html.match(/<video id="footage"[^>]*>/)[0];
  assert.match(video,/poster="data:image\/webp;base64,/);
  assert.doesNotMatch(video,/\ssrc=/);
});

test('the contact phase has consistent boundaries while scrubbing or playing', () => {
  assert.deepEqual([-350,-151,-150,-100,0,150,151,350].map(lessonPhase),
    [-350,-350,0,0,0,0,350,350]);
});

test('the optional net recovery cue depends on the player’s own observation', () => {
  const options = [...html.matchAll(/data-step-choice="([^"]+)"/g)].map(m=>m[1]);
  assert.deepEqual(options,['back','in','unclear']);
  assert.match(lobTip('back'), /service line.*bounce/);
  assert.match(lobTip('in'), /Split-step/);
  assert.match(lobTip('unclear'), /both shoes.*fixed court line/);
  assert.equal(lobTip(undefined),lobTip('unclear'));
});

test('the drawn trace stays independent of the camera and spans the marked hit', () => {
  assert.doesNotMatch(html, /<img|['\x22]replay\.png|exampleTime|your hit.*their return/i);
  const source=script.slice(script.indexOf('const trace='),script.indexOf('const screen='));
  const trace=runInNewContext(source+';trace');
  assert.equal(trace[0][0],-30);
  assert.equal(trace.at(-1)[0],30);
  assert.ok(trace.every((p,i)=>[27,29,31].includes(p.length)&&p.every(Number.isFinite)&&(!i||p[0]>trace[i-1][0])));
  const hit=trace.find(p=>p[0]===0);
  // Even the short axis of the rim plus the ball radius must bridge the gap.
  assert.ok(Math.hypot(hit[27]-hit[29],hit[28]-hit[30])<=racketBreadth(0)+1+4.3);
  assert.equal(racketBreadth(-1),racketBreadth(0));
  assert.equal(jointAngle(hit.slice(9,11),hit.slice(11,13),hit.slice(13,15)),130);
  assert.ok(trace.find(p=>p[0]===21)[26]-hit[26]>50);
  const png=readFileSync(new URL('replay.png',import.meta.url));
  assert.equal(png.readUInt32BE(16),1280);
});

test('projected angles round to 5 degrees and reject collapsed or missing limbs',()=>{
  assert.equal(jointAngle([0,0],[10,0],[10,10]),90);
  assert.equal(jointAngle([0,0],[10,0],[20,0]),180);
  assert.equal(jointAngle([0,0],[10,0],[20,1]),175);
  assert.equal(jointAngle(null,[10,0],[20,0]),null);
  assert.equal(jointAngle([0,0],[0,0],[20,0]),null);
  assert.equal(projectedHeight({rs:[1,50],rh:[1,150],rw:[2,44]},'r'),'about level with');
  assert.equal(projectedHeight({rs:[1,50],rh:[1,150],rw:[2,100]},'r'),'below');
  assert.equal(projectedHeight({rs:[1,50],rh:[1,150],rw:[2,0]},'r'),'above');
  assert.equal(projectedHeight({rs:[1,50],rh:[1,150]},'r'),null);
});

test('ambiguous players, missing torso, weak joints and out-of-frame wrists stay blank',()=>{
  const p=Array(33).fill({x:.2,y:.3,visibility:.95});
  assert.deepEqual(Object.keys(posePoints([p,p],640)),[]);
  assert.deepEqual(Object.keys(posePoints([],640)),[]);
  assert.deepEqual([...posePoints([p],640).la],[128,192]);
  p[16]={...p[16],visibility:.69};
  p[15]={...p[15],x:1.2};
  const result=posePoints([p],640);
  assert.ok(!result.rw&&!result.lw&&result.rs);
  p[11]=p[12]=null;
  assert.deepEqual(Object.keys(posePoints([p],640)),[]);
});

test('portrait frames use the full height with symmetric padding and no stretching',()=>{
  assert.deepEqual([...playerBox(1920,1080,[.99,.01],.5)],[1380,0,540]);
  const portrait=playerBox(1080,1920,[.1,.95],1);
  assert.deepEqual([...portrait],[-420,0,1920]);
  assert.deepEqual([...frameRect(1080,portrait,640)],[0,0,1080,1920,140,0,360,640]);
  assert.deepEqual([...frameRect(1920,[1380,0,540],640)],[1380,0,540,540,0,0,640,640]);
});

test('one-second review always contains contact and never invents missing frames',()=>{
  const ts=windowTimes(2,5);
  assert.equal(ts.length,21);
  assert.equal(ts[10],2);
  assert.equal(ts[3],1.65);
  assert.equal(ts[17],2.35);
  assert.ok(windowTimes(0,5).every(t=>t>=0));
  assert.ok(windowTimes(.18,.2).every(t=>t<.2&&t>=0));
  assert.equal(closestIndex([{t:-50},{t:0},{t:50}],-34),0);
});

test('short or overlapping projected limbs do not produce misleading angles',()=>{
  const pose={rs:[0,0],rh:[0,100],re:[60,0],rw:[60,40]};
  assert.equal(readableAngle(pose,'r','sew'),90);
  assert.equal(readableAngle({...pose,rw:[60,10]},'r','sew'),null);
  assert.equal(readableAngle({...pose,rw:[0,5]},'r','sew'),null);
  assert.equal(readableAngle(pose,'l','sew'),null);
});

test('cancel stops all four model requests and an immediate retry starts afresh',async()=>{
  const seen=[];
  const loader=script.slice(script.indexOf('async function verifiedAsset'),script.indexOf('function waitLabel'))+
    script.slice(script.indexOf("const source='https://"),script.indexOf('// One second of an overhead'));
  const getPose=runInNewContext(loader+';getPose',{
    AbortController,setTimeout,clearTimeout,URL,
    fetch:(_,opts)=>new Promise((resolve,reject)=>{
      seen.push(opts.signal);
      opts.signal.addEventListener('abort',()=>reject(Error('cancelled')),{once:true});
    })
  });
  for(const expected of [4,8]){
    const stop=new AbortController();
    const job=getPose(stop.signal);
    assert.equal(seen.length,expected);
    assert.equal(seen.at(-1).aborted,false);
    stop.abort();
    await assert.rejects(job,/cancelled/);
    assert.ok(seen.every(signal=>signal.aborted));
  }
});

test('the three tap targets match the traced knee, hand and foot observations',()=>{
  const buttons=[...html.matchAll(/<button data-phase="(-?\d+)"><canvas[^>]*><\/canvas>([^<]+)/g)];
  assert.deepEqual(buttons.map(m=>[+m[1],m[2]]),[[-350,'Setup'],[0,'Contact'],[350,'Follow-through']]);
  const source=script.slice(script.indexOf('const trace='),script.indexOf('const screen='));
  const sample=script.slice(script.indexOf("const names=['head'"),script.indexOf('function prepareCourt()'));
  const at=runInNewContext(core+source+sample+';sampleTrace');
  assert.match(kneeChange(at(-350),at(0),'r'),/right knee bends more.*145° to 130°/);
  assert.equal(projectedHeight(at(0),'r'),'about level with');
  assert.ok(at(0).rw[1]<at(0).rs[1]);
  assert.ok(at(350).ra[1]>at(0).ra[1]);
});

test('knee feedback follows the chosen leg and requires two usable frames',()=>{
  const pose=angle=>({ls:[0,0],lh:[0,100],lk:[0,150],
    la:[50*Math.sin(angle*Math.PI/180),150-50*Math.cos(angle*Math.PI/180)]});
  const start=pose(120),end=pose(150);
  assert.match(kneeChange(start,end,'l'),/left knee straightens.*120° to 150°/);
  assert.match(kneeChange(start,pose(125),'l'),/looks similar/);
  assert.equal(kneeChange(start,end,'r'),null);
  assert.equal(kneeChange(undefined,end,'l'),null);
  assert.equal(kneeChange(start,{...end,la:null},'l'),null);
  assert.equal(kneeChange({...start,la:start.lk},end,'l'),null);
});

test('file signatures identify recordings even with misleading names',()=>{
  const sniff=runInNewContext(core+';videoFormat');
  for(const [header,name] of [
    ['....ftypisom','MP4'],['....ftypqt  ','QuickTime MOV'],['....ftyp3gp5','3GP'],
    ['1a45dfa3','WebM or MKV'],['RIFF....AVI ','AVI'],['3026b2758e66cf11a6d900aa0062ce6c','Windows Media'],
    ['FLV','Flash video'],['000001ba','MPEG'],['','video'],['RIFF....WAVE','video']
  ])assert.equal(sniff(Buffer.from(header,/^[a-f0-9]+$/.test(header)?'hex':'ascii')),name);
  for(const [offset,stride] of [[0,188],[4,192]]){
    const bytes=new Uint8Array(512);
    bytes[offset]=bytes[offset+stride]=71;
    assert.equal(sniff(bytes),'video');
    bytes[offset+stride*2]=71;
    assert.equal(sniff(bytes),'MPEG transport stream');
    const file={type:'text/plain',name:'camera.ts',size:bytes.length};
    assert.equal(videoIssue(file),'');
    assert.equal(videoIssue(file,bytes),'');
    assert.match(videoIssue(file,Buffer.from('plain text')),/video file/);
  }
});

test('touch pickers start video-only and small devices get smaller limits',()=>{
  assert.equal(html.match(/accept="video\/\*"/g).length,2);
  const limits=runInNewContext(core+';readerLimits');
  for(const [coarse,memory,small] of [[true,8,true],[false,4,true],[false,undefined,false],[false,8,false]]){
    const result=limits(coarse,memory);
    assert.equal(result.maxSeconds,small?180:600);
    assert.equal(result.maxBytes,small?400000000:900000000);
  }
});

test('non-video MIME and disguised photos, documents and sound never need a reader',()=>{
  for(const type of ['image/png','text/plain','application/pdf','audio/mpeg'])
    assert.ok(videoIssue({type,size:100}));
  for(const hex of ['89504e470d0a1a0a','ffd8ff','474946383961','524946460000000057454250'])
    assert.match(videoIssue({size:20},Buffer.from(hex,'hex')),/video file/);
  for(const tag of ['....ftypavif','....ftypmif1','....ftypheic','%PDF-1.7','plain text'])
    assert.match(videoIssue({size:20},Buffer.from(tag)),/video file/);
  for(const tag of ['....ftypM4A ','RIFF....WAVE','ID3'])
    assert.match(videoIssue({size:20},Buffer.from(tag)),/video track/);
});

test('try playback first, skip unavailable readers, never loop or hide forced tier failures',()=>{
  const route=runInNewContext(core+';previewRoute');
  for(const format of ['video','WebM or MKV','MPEG transport stream','QuickTime MOV']){
    assert.deepEqual(Array.from(route(format)),[1,2,3]);
    assert.deepEqual(Array.from(route(format,'bad')),[1,2,3]);
  }
  for(const format of ['AVI','Windows Media','Flash video','MPEG']){
    assert.deepEqual(Array.from(route(format)),[1,3]);
    for(const force of ['2','3'])assert.deepEqual(Array.from(route(format,force)),[+force]);
  }
});

test('output stays even, within 1920 and proportional in both orientations',()=>{
  const size=runInNewContext(core+';outputSize');
  for(const [w,h,x,y] of [[640,360,640,360],[3840,2160,1920,1080],[2160,3840,1080,1920],[721,481,720,480]])
    assert.deepEqual({...size(w,h)},{width:x,height:y});
});

test('reject changed converter bytes even when fetch does not enforce integrity',async()=>{
  const bytes=Buffer.from('unexpected download');
  const {verifiedAsset,converters}=runInNewContext(
    script.slice(script.indexOf('const converters='),script.indexOf('function waitLabel'))+
    ';({verifiedAsset,converters})',{
      btoa,crypto:globalThis.crypto,
      fetch:async(path,options)=>{
        assert.equal(options.credentials,'omit');
        assert.equal(options.referrerPolicy,'no-referrer');
        assert.equal(options.redirect,'error');
        assert.equal(options.integrity,'sha256-'+converters.find(([url])=>path===url)[1]);
        return {ok:true,arrayBuffer:async()=>bytes};
      }
    });
  for(const asset of converters)await assert.rejects(verifiedAsset(asset),/Download changed/);
});

test('range selection clamps the end, respects each limit and moves focus to Cancel',()=>{
  const choose=runInNewContext(script.slice(script.indexOf('function waitLabel'),script.indexOf('function openRecording'))+';chooseRange',{clearTimeout});
  for(const [maxSeconds,initial] of [[30,30],[180,60],[600,60]]){
    const start={valueAsNumber:0,focus(){},setAttribute(){}},length={setAttribute(){}},note={};
    let sent,started=false,focused=false;
    const form={elements:{start,namedItem:()=>length},querySelector:()=>null,checkValidity:()=>true};
    const controls={querySelector:name=>name==='form'?form:name==='.cancelLoad'?{focus(){focused=true}}:note,scrollIntoView(){}};
    choose(controls,{postMessage:data=>sent=data},{seconds:701,maxSeconds},()=>started=true);
    assert.equal(length.valueAsNumber,initial);
    assert.equal(length.max,maxSeconds);
    assert.match(note.textContent,/11:41/);
    start.valueAsNumber=699;form.oninput();
    assert.equal(length.valueAsNumber,2);
    start.valueAsNumber=10;form.oninput({target:start});
    assert.equal(length.valueAsNumber,initial);
    assert.equal(start.max,699);
    assert.match(note.textContent,/Starts at 0:10, ends at /);
    length.valueAsNumber=15;form.oninput({target:length});
    start.valueAsNumber=699;form.oninput({target:start});
    start.valueAsNumber=10;form.oninput({target:start});
    assert.equal(length.valueAsNumber,15);
    start.valueAsNumber=699;form.oninput({target:start});
    form.onsubmit({preventDefault(){}});
    assert.deepEqual({...sent},{start:699,length:2});
    assert.ok(form.hidden&&started&&focused);
  }
});

test('verifiedAsset accepts genuine bytes and rejects a changed streaming download',async()=>{
  const bytes=Buffer.from('verified bytes'),hash=createHash('sha256').update(bytes).digest('base64');
  const get=runInNewContext(script.slice(script.indexOf('const converters='),script.indexOf('function waitLabel'))+
    ';verifiedAsset',{btoa,Blob,crypto:globalThis.crypto,fetch:async()=>new Response(bytes)});
  assert.deepEqual(Buffer.from(await get(['asset',hash])),bytes);
  await assert.rejects(get(['asset','bad'],undefined,()=>{}),/Download changed/);
});

test('an estimate needs both 5 percent and two seconds of actual progress',()=>{
  const estimate=runInNewContext(script.slice(script.indexOf('function waitLabel'),script.indexOf('function openRecording'))+';progressEstimate')();
  assert.equal(estimate(1,3000),'');
  assert.equal(estimate(4,5100),'');
  assert.match(estimate(5,5400),/left/);
  const fast=runInNewContext(script.slice(script.indexOf('function waitLabel'),script.indexOf('function openRecording'))+';progressEstimate')();
  assert.equal(fast(1,0),'');
  assert.equal(fast(70,1999),'');
});

const tick=()=>new Promise(resolve=>setImmediate(resolve));
// Exercise the page's real routing, response handling and cleanup. Simulate
// downloads that can complete even after the user has replaced the clip.
function importer({hostname='localhost',search='',clock={},download=async()=>new ArrayBuffer(8)}={}){
  const state={workers:[],requests:[],errors:[],urls:new Set(),warnings:[],ready:0};
  const controls={querySelector:sel=>sel==='.cancelLoad'?state.cancel:state.note,scrollIntoView(){},remove(){state.open=false}};
  state.reset={};state.status={};
  state.cancel={focus(){}};state.note={setAttribute(){}};
  const code=core+script.slice(script.indexOf('async function convertRecording'),script.indexOf('// Some phone browsers'))+
    script.slice(script.indexOf('const opening='),script.indexOf('function readPreview'))+
    script.slice(script.indexOf('function dispose(video)'),script.indexOf('function discardCandidate'));
  const api=runInNewContext(code+String.raw`
    verifiedAsset=async ([path],signal,progress)=>{state.requests.push(path);return download(signal,progress)};
    function readPreview(video,blob,host,ready,failed){
      state.preview={video,ready,failed};
    }
    ;({openRecording,dispose})`,{
    state,download,location:{hostname,protocol:'https:',search},URLSearchParams,
    setTimeout,clearTimeout,...clock,crypto:globalThis.crypto,Blob,AbortController,performance,VideoEncoder:class {},
    navigator:{deviceMemory:8},matchMedia:()=>({matches:false}),
    console:{warn:(...args)=>state.warnings.push(args)},
    $:sel=>sel==='#opening'?{content:{firstElementChild:{cloneNode:()=>controls}}}:
      sel==='#reset'?state.reset:sel==='#readerStatus'?state.status:state.note,
    document:{querySelector:sel=>sel==='.opening'&&state.open?controls:null},
    URL:{createObjectURL:()=>{const url='blob:'+state.workers.length;state.urls.add(url);return url},revokeObjectURL:url=>state.urls.delete(url)},
    Worker:class{
      constructor(){state.workers.push(this)}
      postMessage(data){this.tier=data.tier}
      send(data){this.onmessage({data,ports:[]})}
      terminate(){this.terminated=true}
    }
  });
  const host={after(){state.open=true},querySelector:()=>state.cancel};
  state.choose=async(header='....ftypisom',size=100)=>{
    if(state.current)api.dispose(state.current);
    const video=state.current={dataset:{},pause(){},removeAttribute(){},load(){},remove(){}};
    const file={size,type:'',slice:()=>new Blob([header])};
    api.openRecording(video,file,host,()=>state.ready++,reason=>state.errors.push(reason),()=>api.dispose(video));
    await tick();
  };
  return state;
}

test('public links cannot force conversion and native playback downloads nothing',async()=>{
  const s=importer({hostname:'localhost.example.org',search:'?convert=3'});
  await s.choose();
  assert.equal(s.preview.video.dataset.tier,1);
  s.preview.ready();
  assert.equal(s.ready,1);
  assert.equal(s.requests.length,0);
});

test('native failure tries the right reader and only decode failures can fall back',async()=>{
  const s=importer();
  await s.choose();
  s.preview.failed();await tick();
  assert.equal(s.workers[0].tier,2);
  s.workers[0].send({error:'No readable picture'});await tick();
  assert.ok(s.workers[0].terminated);
  assert.equal(s.workers[1].tier,3);
  assert.equal(s.requests.length,3);
  s.workers[1].send({buffer:new ArrayBuffer(10),type:'video/mp4'});
  assert.equal(s.preview.video.dataset.tier,3);
  s.preview.ready();assert.equal(s.ready,1);
  assert.equal(s.urls.size,0);
});

test('verification failure ends the attempt before any worker or fallback',async()=>{
  const s=importer({download:async()=>{throw Error('Download changed')}});
  await s.choose();s.preview.failed();await tick();
  assert.equal(s.requests.length,1);
  assert.equal(s.workers.length,0);
  assert.match(s.errors[0],/safety check/);
  assert.match(s.warnings.flat().join(' '),/Download changed/);
});

test('cancel terminates the worker and revokes its script, ignoring stale replies',async()=>{
  const s=importer({search:'?convert=2'});
  await s.choose();
  assert.equal(s.reset.disabled,true);
  s.cancel.onclick();
  assert.equal(s.reset.disabled,false);
  assert.ok(s.workers[0].terminated);
  assert.equal(s.urls.size,0);
  s.workers[0].send({error:'No readable picture'});await tick();
  s.workers[0].send({buffer:new ArrayBuffer(10),type:'video/mp4'});
  assert.equal(s.preview,undefined);
  assert.equal(s.errors.length,0);
  assert.equal(s.requests.length,1);
});

test('an oversized output explains how to shorten a clip without a range picker',async()=>{
  const s=importer({search:'?convert=2'});
  await s.choose();
  s.workers[0].send({error:'Output too large'});
  assert.match(s.errors[0],/Save a shorter copy around your shot in Photos or on your computer, then choose it/);
  assert.equal(s.reset.disabled,false);
  assert.equal(s.status.textContent,'');
});

test('download wording distinguishes a direct reader download from a fallback',async()=>{
  const clock={setTimeout(){},clearTimeout(){}};
  const s=importer({clock,search:'?convert=3',download:()=>new Promise(()=>{})});
  await s.choose();
  const direct=s.note.textContent;
  s.cancel.onclick();
  assert.match(direct,/Downloading a video reader \(8\.4 MB\)/);
  const t=importer({clock,download:()=>t.requests.length===1?new ArrayBuffer(8):new Promise(()=>{})});
  await t.choose();t.preview.failed();await tick();
  t.workers[0].send({error:'No readable picture'});
  const fallback=t.note.textContent;
  t.cancel.onclick();
  assert.match(fallback,/Downloading one more video reader \(7\.6 MB\)/);
});

test('a second file wins during download and during conversion',async()=>{
  let release;
  const s=importer({download:()=>new Promise(resolve=>release=resolve)});
  await s.choose();s.preview.failed();await tick();
  await s.choose();s.preview.ready();
  release(new ArrayBuffer(8));await tick();
  assert.equal(s.workers.length,0);
  assert.equal(s.ready,1);
  const t=importer();
  await t.choose();t.preview.failed();await tick();
  await t.choose();t.preview.ready();
  assert.ok(t.workers[0].terminated);
  t.workers[0].send({error:'No readable picture'});await tick();
  assert.equal(t.requests.length,1);
  assert.equal(t.errors.length,0);
});

test('an oversized AVI gets no downloads and an oversized fallback gets no decoder',async()=>{
  for(const header of ['RIFF....AVI ','....ftypisom']){
    const s=importer();
    await s.choose(header,900000001);s.preview.failed();await tick();
    if(header.includes('ftyp'))s.workers[0].send({error:'No readable picture'});
    assert.equal(s.requests.length,header.includes('ftyp')?1:0);
    assert.match(s.errors[0],/too big/);
  }
});

test('missing track and encoder errors keep their reason and stop before the second reader',async()=>{
  for(const [error,copy] of [['No video track',/video track/],['No encoder',/browser/],['No space',/memory/]]){
    const s=importer();
    await s.choose();s.preview.failed();await tick();
    s.workers[0].send({error});await tick();
    assert.match(s.errors[0],copy);
    assert.equal(s.requests.length,1);
    assert.ok(s.warnings.length);
  }
});

test('each new chunk resets the 20 second stall timer even after a minute',async()=>{
  const timers=new Map();
  let now=0,progress,finish;
  const clock={setTimeout(fn,ms){timers.set(fn,now+ms);return fn},clearTimeout(fn){timers.delete(fn)}};
  const advance=ms=>{
    now+=ms;
    for(const [fn,due] of timers)if(now>=due){timers.delete(fn);fn()}
  };
  const download=(signal,reset)=>new Promise((resolve,reject)=>{
    progress=reset;
    finish=()=>resolve(new ArrayBuffer(8));
    signal.onabort=()=>reject(Error('aborted'));
  });
  const slow=importer({clock,download,search:'?convert=2'});
  await slow.choose();
  for(let i=0;i<5;i++){advance(15000);progress()}
  finish();await tick();
  assert.equal(slow.workers.length,1);
  assert.equal(timers.size,0);
  slow.cancel.onclick();
  const stalled=importer({clock,download,search:'?convert=2'});
  await stalled.choose();
  advance(19999);assert.equal(stalled.errors.length,0);
  advance(1);await tick();
  assert.match(stalled.errors[0],/download stopped/);
  assert.equal(stalled.workers.length,0);
});

test('the worker also refuses an oversized file before loading the decoder',async()=>{
  const convert=runInNewContext(script.slice(script.indexOf('async function convertRecording'),script.indexOf('const converters='))+
    ';convertRecording',{Mediabunny:{}});
  await assert.rejects(convert({tier:3,fileSize:400000001,limits:{maxBytes:400000000}}),/Too large/);
});

test('reader licenses link to the pinned releases in the help panel and README',()=>{
  const help=html.match(/<details id="pickHelp">[\s\S]*?<\/details>/)[0];
  assert.match(help,/Mediabunny \(MPL-2\.0\)/);
  assert.match(help,/wasmpeg with FFmpeg \(LGPL-2\.1-or-later\)/);
  const readme=readFileSync(new URL('README.md',import.meta.url),'utf8');
  for(const text of [help,readme])assert.ok(text.includes('https://github.com/wasmpeg/wasmpeg/tree/v1.0.1'));
});

test('superseding a second-reader download prevents a late worker launch',async()=>{
  const pending=[];
  const s=importer({download:()=>new Promise(resolve=>pending.push(resolve))});
  await s.choose('RIFF....AVI ');s.preview.failed();await tick();
  pending.shift()(new ArrayBuffer(8));await tick();
  assert.equal(pending.length,2);
  await s.choose();s.preview.ready();
  for(const resolve of pending)resolve(new ArrayBuffer(8));
  await tick();
  assert.equal(s.workers.length,0);
  assert.equal(s.requests.length,3);
  assert.equal(s.ready,1);
});

test('tier 2 trims in track time, caps long selections and discards sound',async()=>{
  for(const seconds of [90,300]){
    const origin=1.4;
    const track={canDecode:()=>true,getDisplayWidth:()=>1920,getDisplayHeight:()=>1080,
      getFirstTimestamp:()=>origin,computeDuration:()=>origin+seconds};
    let options,choice;
    const self={};
    const Mediabunny={
      CustomSource:class{},Input:class{getPrimaryVideoTrack(){return track}dispose(){}},
      canEncodeVideo:()=>true,Mp4OutputFormat:class{},BufferTarget:class{buffer=new ArrayBuffer(8)},
      Output:class{constructor({target}){this.target=target}},
      Conversion:{init(plan){options=plan;return {isValid:true,utilizedTracks:[track],execute(){}}}}
    };
    const convert=runInNewContext(core+script.slice(script.indexOf('async function convertRecording'),script.indexOf('const converters='))+
      ';convertRecording',{Mediabunny,self,postMessage:data=>{if(data.choose)choice=data}});
    const job=convert({tier:2,limits:{maxSeconds:180}});
    await tick();
    if(seconds>90){
      assert.equal(choice.maxSeconds,180);
      assert.equal(options,undefined);
      self.onmessage({data:{start:20,length:240}});
    }else assert.equal(choice,undefined);
    await job;
    assert.ok(options.audio.discard);
    assert.equal(options.trim.start,origin+(seconds>90?20:0));
    assert.equal(options.trim.end,origin+(seconds>90?200:90));
  }
});

function hitTools(){
  return runInNewContext(core+';({hitDetector,scanAudio,contactTime,wristPeak})');
}

test('streaming onset detector finds known strikes across chunks, merging echoes',()=>{
  for(const rate of [16000,44100,48000]){
    const detector=hitTools().hitDetector();
    const audio=new Float32Array(rate*3);
    for(let i=0;i<audio.length;i++){
      const t=i/rate;
      audio[i]=.03*Math.sin(2*Math.PI*100*t);
      for(const [at,gain] of [[.5,.4],[.56,.15],[.87,.18],[2.41,.36]]){
        const dt=t-at;
        if(dt>=0&&dt<.05)audio[i]+=gain*Math.sin(2*Math.PI*2400*dt)*Math.exp(-dt*120);
      }
    }
    for(let i=0;i<audio.length;i+=997)detector.push(audio.subarray(i,i+997),rate,i/rate);
    const {times}=detector.finish();
    assert.equal(times.length,3);
    times.forEach((t,i)=>assert.ok(Math.abs(t-[.5,.87,2.41][i])<.009));
  }
});

test('silence, steady room noise and a missing track keep manual marking available',async()=>{
  const {hitDetector,scanAudio}=hitTools();
  assert.equal((await scanAudio({}, {getPrimaryAudioTrack:()=>null},0,3,()=>{})).reason,'missing');
  for(const volume of [0,.12]){
    const detector=hitDetector();
    detector.push(Float32Array.from({length:48000},(_,i)=>volume*Math.sin(2*Math.PI*800*i/48000)),48000,0);
    const result=detector.finish();
    assert.equal(result.times.length,0);
    assert.equal(result.reason,volume?'quiet':'silent');
  }
});

test('audio scan downmixes, trims in source time and closes every decoded sample',async()=>{
  const source=new Float32Array(48000);
  source[24000]=1;
  let closed=0;
  const mb={AudioSampleSink:class{
    async *samples(a,b){
      assert.equal(a,23);assert.equal(b,24);
      yield {timestamp:23,numberOfChannels:2,numberOfFrames:source.length,sampleRate:48000,
        copyTo(dest,{planeIndex,format}){
          assert.equal(format,'f32-planar');
          if(planeIndex===1)dest.set(source);else dest.fill(0);
        },close(){closed++}};
    }
  }};
  const track={canDecode:()=>true};
  const result=await hitTools().scanAudio(mb,{getPrimaryAudioTrack:()=>track},23,1,()=>{});
  assert.equal(closed,1);
  assert.equal(result.times.length,1);
  assert.ok(Math.abs(result.times[0]-.5)<.005);
});

test('contact snaps only near a hit, respects nudges and keeps precise manual marks',()=>{
  const {contactTime}=hitTools(),hits=[1,1.6,2];
  assert.equal(contactTime(hits,1.52,false),1.6);
  assert.equal(contactTime(hits,1.52,true),1.52);
  assert.equal(contactTime(hits,1.4,false),1.4);
  assert.equal(contactTime([],0,false),0);
  assert.equal(contactTime([0],.03,false),0);
});

test('wrist refinement accepts a local speed peak and rejects weak or missing evidence',()=>{
  const {wristPeak}=hitTools();
  const points=[0,1,2,15,30,32,33,34,35,36,37,38,39];
  const sequence=points.map((x,i)=>({time:1+(i-6)/60,joints:{rw:[x,50],rs:[10,50],rh:[10,150]}}));
  assert.ok(Math.abs(wristPeak(1,sequence)-.95)<.001);
  assert.equal(wristPeak(1,sequence.map(({time})=>({time,joints:{}}))),1);
  assert.equal(wristPeak(1,sequence.map(({time,joints},i)=>({time,joints:{...joints,rw:[i,50]}}))),1);
  assert.equal(wristPeak(3,sequence),3);
});

test('a trim keeps the same 4 ms measurement grid as the original recording',()=>{
  const {hitDetector}=hitTools(),rate=44100;
  const audio=new Float32Array(rate*3);
  audio[rate*2]=.7;
  const ticks=offset=>{
    const start=offset/rate,detector=hitDetector(start);
    detector.push(audio.subarray(offset),rate,0);
    const {times}=detector.finish();
    assert.equal(times.length,1);
    return times[0]+start;
  };
  assert.ok(Math.abs(ticks(0)-ticks(rate+41))<1/rate);
});

test('long scans re-anchor the decoder, with no duplicate hit across the join',async()=>{
  const windows=[];
  const mb={AudioSampleSink:class{
    async *samples(a,b){
      windows.push([a,b]);
      // The decoder supplies the packet that straddles the requested start.
      yield {timestamp:62.5,numberOfChannels:1,numberOfFrames:16000,sampleRate:16000,
        copyTo(dest){dest.fill(0);dest[8000]=.8},close(){}};
    }
  }};
  const track={canDecode:()=>true};
  const result=await hitTools().scanAudio(mb,{getPrimaryAudioTrack:()=>track},3,65,()=>{});
  assert.equal(windows.length,2);
  assert.equal(windows[0][1],63);
  assert.equal(windows[1][1],68);
  assert.equal(result.times.length,1);
  assert.ok(Math.abs(result.times[0]-60)<.005);
});

test('short impacts outrank a slow tone and a low thump at different recording levels',()=>{
  const rate=44100;
  for(const gain of [1,.08]){
    const detector=hitTools().hitDetector();
    const wave=Float32Array.from({length:rate*4},(_,i)=>{
      const t=i/rate;
      let sample=.003*Math.sin(2800*t);
      if(t>=.5&&t<=.8)sample+=.4*Math.sin(2*Math.PI*130*t)*Math.exp(-20*(t-.5));
      if(t>=1&&t<=1.5)sample+=.35*Math.sin(2*Math.PI*1800*t)*Math.sin(2*Math.PI*(t-1))**2;
      for(const h of [2,3.92]){
        if(t>=h)sample+=.16*Math.exp(-65*(t-h))*[870,1210,2710,6800].reduce((s,f)=>s+Math.sin(2*Math.PI*f*t),0);
      }
      return gain*sample;
    });
    for(let i=0;i<wave.length;i+=1013)detector.push(wave.subarray(i,i+1013),rate,i/rate);
    const {times,weak}=detector.finish();
    assert.equal(times.length,2);
    assert.ok(Math.abs(times[0]-2)<.01&&Math.abs(times[1]-3.92)<.01);
    assert.deepEqual(Array.from(weak),[false,false]);
  }
});

test('short recordings retain measured audio times without an assumed delay',async()=>{
  const sent=[];
  const source=script.slice(script.indexOf('async function findHits('),script.indexOf('const converters='));
  const run=runInNewContext(source+';findHits',{
    localReader:()=>({mediaInput:()=>({dispose(){}})}),
    scanAudio:()=>({times:[.02,2],weak:[false,true]}),postMessage:data=>sent.push(data)
  });
  await run({origin:600,duration:10,fileSize:1});
  assert.deepEqual(Array.from(sent[0].times),[.02,2]);
  assert.deepEqual(Array.from(sent[0].onsets),[.02,2]);
});

test('wrist evidence tolerates one hidden hip but rejects a single joint jump',()=>{
  const {wristPeak}=hitTools();
  const seq=[0,0,0,1,6,14,20,21,22,22,22,22,22].map((x,i)=>({
    time:1+(i-6)/60,joints:{rw:[x,60],rs:[10,60],ls:[42,60],lh:[42,140]}
  }));
  assert.ok(wristPeak(1,seq)<1);
  const jump=seq.map(({time,joints},i)=>({time,joints:{...joints,rw:[i===5?30:1,60]}}));
  assert.equal(wristPeak(1,jump),1);
});


test('estimate sync from early and late picture evidence, ignoring outliers and weak support',()=>{
  const {fitLag}=runInNewContext(core+';({fitLag})');
  const anchors=Array.from({length:60},(_,i)=>({t:i*60,lag:i%7===0?-.12:.04+i*.001}));
  const lag=fitLag(anchors,3600).offset;
  assert.ok(Math.abs(lag(600)-.05)<.01);
  assert.ok(Math.abs(lag(3000)-.09)<.01);
  assert.equal(fitLag(anchors.slice(0,3),3600).offset(100),0);
  assert.equal(fitLag(anchors,20).offset(10),0);
});

test('the first picture can start after the audio without shifting the audio clock',async()=>{
  const sent=[];
  const source=script.slice(script.indexOf('async function findHits('),script.indexOf('const converters='));
  const run=runInNewContext(source+';findHits',{
    localReader:()=>({mediaInput:()=>({getPrimaryVideoTrack:()=>({getFirstTimestamp:()=>2.109}),dispose(){}})}),
    scanAudio:()=>({times:[3],weak:[false]}),postMessage:data=>sent.push(data)
  });
  await run({origin:0,duration:10,fileSize:1});
  assert.equal(sent[0].firstPicture,2.109);
  assert.equal(sent.at(-1).times[0],3);
});

test('two yellow paths must meet and change velocity to count as a clock anchor',()=>{
  const {ballTurn}=runInNewContext(core+';({ballTurn})');
  const path=(turn=true)=>Array.from({length:19},(_,i)=>({
    t:i/60,points:[{x:100+(turn?Math.abs(i-9):i)*6,y:90+i}]
  }));
  assert.ok(Math.abs(ballTurn(path(),.23)-.08)<1e-6);
  assert.equal(ballTurn(path(false),.23),null);
  const disjoint=path();
  for(const frame of disjoint.slice(10))frame.points[0].y+=50;
  assert.equal(ballTurn(disjoint,.23),null);
  const sparse=path().map((f,i)=>i%4===1?{...f,points:[]}:f);
  assert.equal(ballTurn(sparse,.23),null);
});

test('fit uses supported evidence, holds both ends flat and rejects a sudden drift',()=>{
  const {fitLag}=runInNewContext(core+';({fitLag})');
  const group=(t,lag)=>Array.from({length:6},()=>({t,lag}));
  const start=group(100,.05),end=group(500,.08);
  const both=fitLag([...start,...end],600);
  assert.equal(both.offset(0),.05);
  assert.equal(both.offset(600),.08);
  assert.equal(both.offset(300),.065);
  assert.equal(fitLag(start,600).offset(500),.05);
  assert.equal(fitLag(end,600).offset(100),.08);
  assert.equal(fitLag([...start,...group(500,.115)],600).offset(500),.05);
  const noisy=[...start.slice(1),...group(100,-.12).slice(2),...group(100,.15).slice(4)];
  assert.equal(fitLag(noisy,600).synced,false);
  const zero=fitLag([...group(100,0),...group(500,0)],600);
  assert.equal(zero.synced,true);
  assert.equal(zero.offset(300),0);
});

test('send usable sound marks before sync and subtract a positive picture lag',async()=>{
  const source=script.slice(script.indexOf('async function findHits('),script.indexOf('const converters='));
  const times=Array.from({length:12},(_,i)=>i+1),sent=[];
  let started=false;
  const run=runInNewContext(source+';findHits',{
    localReader:()=>({progress(){},mediaInput:()=>({getPrimaryVideoTrack:()=>({getFirstTimestamp:()=>0}),dispose(){}})}),
    scanAudio:()=>({times,weak:times.map(()=>false)}),postMessage:data=>sent.push(data),
    syncHits:()=>{started=true;assert.deepEqual(Array.from(sent[0].times),times);assert.ok(sent[0].syncing);
      return {synced:true,offset:()=>.06,reason:'drift'}}
  });
  await run({origin:0,duration:600,fileSize:1});
  assert.ok(started);
  assert.equal(sent.at(-1).synced,true);
  assert.deepEqual(Array.from(sent.at(-1).times),times.map(t=>t-.06));
});

test('skip incompatible rates before opening a decoder and sample only outer thirds',async()=>{
  const reads=[],track={getDecoderConfig:()=>({})};
  const mb={EncodedPacketSink:class{}};
  const times=Array.from({length:600},(_,i)=>i+1),weak=times.map(()=>false);
  const run=runInNewContext(core+';pictureLag=async (_,t)=>{reads.push(t);return .05};syncHits',{
    reads,VideoDecoder:class{configure(){} flush(){} close(){}},OffscreenCanvas:class{getContext(){return {}}}
  });
  for(const fps of [24,25,30,120,240,60]){
    track.computePacketStats=()=>({averagePacketRate:fps});
    const fit=await run(mb,track,{times,weak},0,600,()=>{});
    if(fps!==60){assert.equal(fit.reason,'rate');assert.equal(reads.length,0)}
    else assert.equal(fit.offset(300),.05);
  }
  assert.equal(reads.length,96);
  assert.ok(reads.every(t=>t<200||t>400));
  await run(mb,track,{times,weak:weak.map(()=>true)},0,600,()=>{});
  assert.equal(reads.length,96);
});

test('a long keyframe gap cannot force an unbounded decode',async()=>{
  const p=decoderProbe('limit');await p.run();
  assert.equal(p.stats().submissions,7*160);
  assert.equal(p.stats().events.filter(e=>e==='close').length,1);
});

function stripFixture(playing=()=>false,duration=120){
  const els={},document={createElement:()=>node(),addEventListener(){},removeEventListener(){}};
  function node(){
    const attrs=new Map();
    return {hidden:false,textContent:'',style:{},querySelectorAll(){return []},setPointerCapture(){},addEventListener(){},append(){},before(){},after(){},
      setAttribute(k,v){attrs.set(k,String(v))},getAttribute(k){return attrs.get(k)??null},
      focus(){document.activeElement=this},click(){if(!this.disabled)this.onclick()},
      getContext:()=>({fillRect(){},clearRect(){}}),querySelector:s=>els[s]??=node()};
  }
  const slider=Object.assign(node(),{max:duration,value:0,clientWidth:300});
  const src=script.slice(script.indexOf('// The same controls serve'),script.indexOf('function discardCandidate('));
  const workers=[],timers=[];
  const build=runInNewContext(core+';'+src+';hitStrip',{
    $:()=>({content:{firstElementChild:{cloneNode:node}}}),document,Blob,URL,AbortController,console,
    performance,setTimeout:(fn,ms)=>{timers.push({fn,ms});return timers.length},clearTimeout(){},
    ResizeObserver:class{observe(){} disconnect(){}},
    converters:[[]],verifiedAsset:async()=>new Uint8Array(),
    Worker:class{
      constructor(){workers.push(this)}
      postMessage(message){this.message=message}
      terminate(){this.dead=true}
    },
    progressEstimate:runInNewContext(script.slice(script.indexOf('function waitLabel('),script.indexOf('let rangeId='))+';progressEstimate'),
    localReader(){},findHits(){},hitWorker(){}
  });
  els['.match']=Object.assign(node(),{hidden:true});
  const strip=build(node(),slider,t=>{slider.value=t},null,playing);
  strip.start({size:1},new Uint8Array(),0,duration);
  const send=data=>workers[0].onmessage({data,ports:[]});
  const seek=t=>{strip.nudge(false);slider.value=t;strip.update()};
  return {els,strip,slider,send,seek,document,timers,workers,build,node};
}
const adjustHit='Use − and + until the ball meets the racket.';
const sounds={times:[1,2,3],onsets:[1,2,3],weak:[true,false,false],syncing:true,synced:false};
test('tap or drag selects the nearest suggestion without changing a sound-only frame',async()=>{
  const {els,seek,strip,send}=stripFixture();
  await send({...sounds,syncing:false,syncReason:'rate'});
  for(const t of [1.006,1.118,1.05]){
    seek(t);assert.equal(els['.removeHit'].disabled,false);assert.equal(els['.addHit'].disabled,true);
    assert.equal(strip.contact().time,t);assert.equal(strip.contact().refine,false);
  }
  assert.equal(els['.hitStatus'].textContent,adjustHit);
  assert.doesNotMatch(html,/Jump to a gold mark/);
  assert.match(html,/bounce or another player/i);
});
test('remove and undo change the list and restore the gray mark, even across sync',async()=>{
  const {els,send,seek,strip}=stripFixture();
  await send(sounds);seek(1);els['.removeHit'].click();
  assert.equal(els['.hitCount'].textContent,'2 hits');
  await send({...sounds,syncing:false,synced:true,times:[.94,1.94,2.94]});
  assert.equal(els['.hitCount'].textContent,'2 hits');
  els['.undoHit'].click();
  assert.equal(els['.hitCount'].textContent,'Hit 1 of 3 (check)');
  seek(.99);assert.equal(strip.contact().time,.94);
  assert.equal(strip.contact().refine,true);
});
test('no premature zero, phase reset, sync timeout preserves marks and Cancel keeps focus',async()=>{
  const {els,send,timers}=stripFixture();
  assert.equal(els['.hitCount'].textContent,'');
  await send(sounds);await send({percent:1});
  assert.match(els['.hitStatus'].textContent,/Checking the timing/);
  const budget=timers.find(t=>t.ms>30000&&t.ms<=90000);
  assert.ok(budget);budget.fn();
  assert.equal(els['.hitStatus'].textContent,adjustHit);
  assert.equal(els['.hitCount'].textContent,'3 hits');
  const other=stripFixture();
  other.els['.cancelHits'].focus();other.els['.cancelHits'].click();
  assert.equal(other.document.activeElement,other.slider);
});
test('first and last mark keep keyboard focus in the controls',async()=>{
  const {els,send,document,seek}=stripFixture();
  await send({...sounds,syncing:false});seek(2);
  els['.nextHit'].focus();els['.nextHit'].click();
  assert.equal(document.activeElement,els['.previousHit']);
  els['.previousHit'].click();els['.previousHit'].click();
  assert.equal(document.activeElement,els['.nextHit']);
});

test('a borderline transient stays below the cutoff while the clearer strike remains',()=>{
  const rate=44100,detector=hitTools().hitDetector();
  const wave=Float32Array.from({length:rate*3},(_,i)=>{
    const t=i/rate;
    let sample=.005*Math.sin(33333*t)+.002*Math.sin(7800*t);
    for(const h of [1,2]){
      if(t>=h)sample+=(h===1?.16:.0545)*Math.exp(-65*(t-h))*
        [870,1210,2710,6800].reduce((s,f)=>s+Math.sin(2*Math.PI*f*t),0);
    }
    return sample;
  });
  detector.push(wave,rate,0);
  const {times}=detector.finish();
  assert.equal(times.length,1);
  assert.ok(Math.abs(times[0]-1)<.01);
});

test('manual hits and multiple dismissals survive late timing data',async()=>{
  const {els,send,seek,strip}=stripFixture();
  await send(sounds);
  seek(1);els['.removeHit'].click();
  seek(2);els['.removeHit'].click();
  seek(4);els['.addHit'].click();
  await send({...sounds,syncing:false,synced:true,times:[.94,1.94,2.94]});
  assert.equal(els['.hitCount'].textContent,'Hit 2 of 2');
  seek(4.04);
  assert.equal(strip.contact().time,4);
  assert.equal(strip.contact().refine,false);
  els['.undoHit'].click();
  assert.equal(els['.hitCount'].textContent,'Hit 1 of 3');
  assert.equal(strip.contact().time,1.94);
  seek(.94);assert.equal(els['.removeHit'].disabled,true);
});

test('the timing estimate restarts from zero with a fresh clock and no gold while checking',async()=>{
  const {els,send,seek}=stripFixture();
  await send({percent:65});
  assert.match(els['.hitStatus'].textContent,/Listening for hits/);
  await send(sounds);
  seek(2);assert.doesNotMatch(els['.hitCount'].className,/strong/);
  await send({percent:0});
  assert.equal(els['.hitStatus'].textContent,'Checking the timing. 0%.');
  await send({...sounds,syncing:false,synced:true,times:[.94,1.94,2.94]});
  assert.match(els['.hitCount'].className,/strong/);
  seek(.94);assert.doesNotMatch(els['.hitCount'].className,/strong/);
});

function decoderProbe(mode){
  const events=[],times=Array.from({length:12},(_,i)=>4+i);
  let reads=0,closures=0,submissions=0,high=0;
  const stop=new AbortController(),chunks=[],late=[];
  let window=0;
  class EncodedVideoChunk{
    constructor(init){Object.assign(this,init)}
  }
  class VideoDecoder{
    constructor(callbacks){
      events.push('create');this.callbacks=callbacks;this.decodeQueueSize=0;
    }
    configure(){events.push('configure');this.state='configured'}
    decode(chunk){
      chunks.push(chunk);
      const t=chunk.timestamp/1e6;
      submissions++;events.push('decode');
      high=Math.max(high,++this.decodeQueueSize);
      if(this.decodeQueueSize===8)setImmediate(()=>{this.decodeQueueSize=0;this.ondequeue?.()});
      if(mode==='stop')stop.abort();
      if(mode==='limit')return;
      const frame={timestamp:t*1e6,displayWidth:480,displayHeight:270,close(){closures++}};
      if(mode==='delayed'){
        // A reordered decoder retains its last frame until the next decode or flush.
        this.deliver();
        this.pending={frame,window};
      }else this.callbacks.output(frame);
    }
    deliver(){
      if(!this.pending)return;
      if(this.pending.window!==window)late.push(this.pending.window);
      this.callbacks.output(this.pending.frame);
      this.pending=null;
    }
    async flush(){await Promise.resolve();this.deliver();events.push('flush');this.decodeQueueSize=0}
    close(){events.push('close');this.state='closed'}
  }
  class EncodedPacketSink{
    getKeyPacket(start){window++;return {timestamp:mode==='gap'?start-2.21:start}}
    async *packets(key){
      for(let i=0;i<400;i++){
        if(i===2&&mode==='error')throw Error('broken packet');
        const timestamp=Math.trunc((key.timestamp+i/200)*1e6);
        yield {microsecondTimestamp:timestamp,microsecondDuration:5000,type:i?'delta':'key',data:new Uint8Array([i%256]),
          toEncodedVideoChunk:()=>new EncodedVideoChunk({timestamp,duration:5000})};
      }
    }
  }
  const run=runInNewContext(core+';syncHits',{
    VideoDecoder,EncodedVideoChunk,OffscreenCanvas:class{getContext(){return {
      drawImage(){reads++},getImageData:()=>({data:new Uint8Array(4)})
    }}}
  });
  const track={computePacketStats:()=>({averagePacketRate:60}),getDecoderConfig:()=>({})};
  return {
    run:()=>run({EncodedPacketSink},track,{times,weak:times.map(()=>false)},0,120,()=>{},stop.signal),
    stats:()=>({events,reads,closures,submissions,high,chunks,late,window})
  };
}
test('one decoder serves all windows, closes every frame and drains before release',async()=>{
  const p=decoderProbe();await p.run();
  const {events,closures,submissions,reads,high}=p.stats();
  assert.equal(events.filter(e=>e==='create').length,1);
  assert.equal(events.filter(e=>e==='configure').length,1);
  assert.equal(events.filter(e=>e==='close').length,1);
  assert.deepEqual(events.slice(-2),['flush','close']);
  assert.equal(closures,submissions);
  assert.equal(reads,7*33); // First image plus 32 differences, until six anchors are impossible.
  assert.equal(high,8);
});
test('flush even on packet failure and stop between packets',async()=>{
  for(const mode of ['error','stop']){
    const p=decoderProbe(mode);
    await assert.rejects(p.run(),mode==='error'?/broken packet/:/abort/i);
    const {events,submissions,closures}=p.stats();
    assert.deepEqual(events.slice(-2),['flush','close']);
    assert.equal(submissions,mode==='error'?2:1);
    assert.equal(closures,submissions);
  }
});
test('reject keyframes more than 2.2 seconds away before submitting packets',async()=>{
  const p=decoderProbe('gap');await p.run();assert.equal(p.stats().submissions,0);
});
test('cancel requests shutdown, ignores stale results and waits for acknowledgment',async()=>{
  const {workers,els,send}=stripFixture();
  const stale=workers[0].onmessage;
  await send(sounds);els['.cancelHits'].click();
  assert.ok(workers[0].message.stop);assert.ok(!workers[0].dead);
  await stale({data:{...sounds,times:[5],syncing:false},ports:[]});
  assert.equal(els['.hitCount'].textContent,'3 hits');
  await send({stopped:true});assert.ok(workers[0].dead);
});
test('Retry in Compare waits for the other pane to release its worker',async()=>{
  const {workers,els,build,node,send}=stripFixture();
  els['.cancelHits'].click();await send({stopped:true});
  const retry=els['.retryHits'].onclick;
  const second=build(node(),Object.assign(node(),{max:120,value:0}),()=>{});
  second.start({size:1},new Uint8Array(),0,120);
  await new Promise(setImmediate);
  retry();await new Promise(setImmediate);
  assert.equal(workers.length,2);
  assert.ok(workers[1].message.stop);
  await workers[1].onmessage({data:{stopped:true},ports:[]});
  await new Promise(setImmediate);
  assert.equal(workers.length,3);
  assert.equal(workers.filter(w=>!w.dead).length,1);
});
test('cancellation and failure before results leave the count blank',async()=>{
  for(const cancel of [true,false]){
    const {els,send}=stripFixture();
    if(cancel)els['.cancelHits'].click();else await send({error:'Stalled'});
    assert.equal(els['.hitCount'].textContent,'');
  }
});
test('nearby hits stay in order, with a visible reason inside 0.2 seconds',async()=>{
  const {els,seek,send,slider}=stripFixture();
  await send({...sounds,syncing:false});
  slider.max=20; // Short clip: outside the selection tolerance but still too close to add.
  for(const t of [1.19,1.11]){
    seek(t);assert.ok(els['.addHit'].disabled);
    assert.match(els['.hitHint'].textContent,/too close/i);
  }
  for(const t of [1.2,1.48]){
    seek(t);assert.ok(!els['.addHit'].disabled);
    assert.equal(els['.hitHint'].textContent,'');els['.addHit'].click();
  }
  assert.equal(els['.hitCount'].textContent,'Hit 3 of 5');
  els['.previousHit'].click();assert.equal(+slider.value,1.2);
});
test('beta guide names missed shots, false marks and optional edits',async()=>{
  const guide=html.match(/<p class="hitGuide">(.+?)<\/p>/)[1];
  for(const phrase of ['beta','suggested','missed','feed','scoop','another player','bounce','tap Add hit','Remove hit']){
    assert.ok(guide.toLowerCase().includes(phrase.toLowerCase()),phrase);
  }
  const {els,send}=stripFixture();
  await send({...sounds,syncing:false,syncReason:'evidence'});
  assert.doesNotMatch(els['.hitStatus'].textContent,/clear turns|remove the rest/i);
  assert.equal(els['.hitStatus'].textContent,adjustHit);
  assert.doesNotMatch(els['.hitStatus'].textContent,/timing|sound alone|clear enough/i);
});
test('privacy section explains local processing in player terms',()=>{
  const privacy=readFileSync(new URL('README.md',import.meta.url),'utf8').split('<summary>Privacy and downloads</summary>')[1].split('</details>')[0];
  assert.match(privacy,/stay on your device/);
  assert.doesNotMatch(privacy,/packets|keyframe|local blobs|SHA-256/);
});
test('silent and missing audio never show a zero or a color key without marks',async()=>{
  for(const reason of ['silent','missing']){
    const {els,send}=stripFixture();
    await send({times:[],onsets:[],reason});
    assert.equal(els['.hitCount'].textContent,'');
    assert.ok(els['.hitGuide'].hidden);
    els['.addHit'].click();
    assert.equal(els['.hitCount'].textContent,'Hit 1 of 1');
    assert.ok(els['.hitGuide'].hidden,'a manual hit is not a suggestion');
    els['.removeHit'].click();
    assert.equal(els['.hitCount'].textContent,'');
  }
});
test('rounded slider values allow a second hit 200 milliseconds later',async()=>{
  const {els,send,seek}=stripFixture();
  const times=[1.0057142857142858];
  await send({times,onsets:times,weak:[false],syncing:false});
  seek(1.204714);assert.ok(els['.addHit'].disabled);
  seek(1.205714);assert.ok(!els['.addHit'].disabled);
  els['.addHit'].click();
  assert.equal(els['.hitCount'].textContent,'Hit 2 of 2');
});

test('sync keeps packet bytes, type and timestamp without optional frame durations',async()=>{
  const p=decoderProbe();await p.run();
  const {chunks}=p.stats();
  assert.ok(chunks.length>1&&chunks.every(c=>c.duration==null));
  assert.equal(chunks[0].type,'key');assert.equal(chunks[1].type,'delta');
  assert.equal(chunks[0].timestamp,3750000);
  assert.equal(chunks[1].timestamp,3755000);
  assert.deepEqual([...chunks[1].data],[1]);
});

test('a selected, added or restored mark never shows a spacing error, even during playback',async()=>{
  let playing=false;
  const {els,send,seek,slider,strip}=stripFixture(()=>playing);
  await send({...sounds,syncing:false});
  const hint=()=>els['.hitHint'].textContent;
  els['.nextHit'].click();assert.equal(hint(),'');
  seek(1.19);assert.equal(els['.removeHit'].disabled,false);assert.equal(hint(),'');
  seek(1.2);els['.addHit'].click();assert.equal(hint(),'');
  els['.removeHit'].click();els['.undoHit'].click();assert.equal(hint(),'');
  slider.max=20;playing=true;
  seek(1.35);assert.equal(hint(),'');
  playing=false;strip.update();assert.match(hint(),/too close/i);
});

test('a repeated removal cannot select a neighbor, and Undo restores the exact mark',async()=>{
  for(const manual of [false,true]){
    const {els,send,seek,strip,slider}=stripFixture();
    await send({...sounds,syncing:false,synced:true});
    seek(1.2);els['.addHit'].click();
    if(!manual)els['.previousHit'].click();
    const original=els['.hitCount'].textContent,time=slider.value;
    els['.removeHit'].click();strip.update();els['.removeHit'].click();
    assert.equal(els['.hitCount'].textContent,'3 hits');
    assert.ok(els['.removeHit'].disabled);
    els['.undoHit'].click();
    assert.equal(slider.value,time);
    assert.equal(els['.hitCount'].textContent,original);
    assert.equal(strip.contact().refine,!manual);
    els['.removeHit'].click();
    els[manual?'.previousHit':'.nextHit'].click();
    assert.equal(slider.value,manual?1:1.2);
    assert.equal(els['.removeHit'].disabled,false);
  }
});

test('the sync reason survives in data-sync and only uncertain results prompt adjustment',async()=>{
  for(const reason of ['rate','short','evidence','video','jump','drift']){
    const {els,send,seek,strip}=stripFixture();
    const synced=reason==='drift'||reason==='jump';
    await send({...sounds,syncing:false,synced,syncReason:reason});
    assert.equal(els['.hitStatus'].getAttribute('data-sync'),reason);
    assert.equal(els['.hitStatus'].textContent,reason==='drift'?'Suggested hits.':adjustHit);
    seek(1);assert.equal(strip.contact().soundOnly,!synced);
  }
});
test('Cancel, timeout and failure keep the marks and the adjustment controls',async()=>{
  for(const cause of ['cancel','timeout','error']){
    const {els,send,timers}=stripFixture();
    await send(sounds);
    if(cause==='cancel')els['.cancelHits'].click();
    if(cause==='timeout')timers.find(t=>t.ms===75000).fn();
    if(cause==='error')await send({error:'Video'});
    assert.equal(els['.hitStatus'].getAttribute('data-sync'),'interrupted');
    assert.equal(els['.hitStatus'].textContent,adjustHit);
    assert.equal(els['.hitCount'].textContent,'3 hits');
  }
});

test('empty clips point to Mark contact without asking for Next hit',async()=>{
  const directions=html.match(/<p id="directions">([^<]+)<\/p>/)[1];
  assert.match(directions,/Mark contact/);
  assert.doesNotMatch(html,/Mark hits by hand|Use Next hit or drag each slider|Use Next hit to visit/);
  for(const reason of ['silent','missing','quiet']){
    const {els,send}=stripFixture();
    await send({times:[],onsets:[],reason});
    assert.ok(els['.nextHit'].disabled&&!els['.addHit'].disabled&&els['.hitGuide'].hidden);
    assert.doesNotMatch(els['.hitStatus'].textContent,/Next hit|in the sound|by hand/i);
  }
});
test('failure and pose copy gives the player an action',async()=>{
  for(const error of ['Unsupported audio','No decoded samples','Stalled','Other']){
    const {els,send}=stripFixture();
    await send({error});
    assert.doesNotMatch(els['.hitStatus'].textContent,/decode|read this|sound check|by hand/i);
  }
  assert.doesNotMatch(html,/2D estimates|swing near the sound|while the frames are checked|Check the contact frame|isolate one player|was hard to see|angle was unclear|loaded. Verify the joints/);
  assert.match(script,/if\(soundOnly\).*Adjust frame or contact/);
  assert.match(script,/Check the lines against your body/);
});
test('the player guide matches the contact controls',()=>{
  const readme=readFileSync(new URL('README.md',import.meta.url),'utf8').replaceAll('**','');
  assert.ok(!readme.includes('used sound alone')&&readme.includes(adjustHit));
});

test('a delayed frame cannot cross into the next picture window',async()=>{
  const p=decoderProbe('delayed');await p.run();
  const {late,window,closures,submissions}=p.stats();
  assert.ok(window>1&&submissions>window);
  assert.deepEqual(late,[]);
  assert.equal(closures,submissions);
});
test('cancel closes late frames without reading them',async()=>{
  const p=decoderProbe('stop');await assert.rejects(p.run(),/abort/i);
  assert.equal(p.stats().reads,0);assert.equal(p.stats().closures,1);
});
test('cancel closes an audio sample without copying it',async()=>{
  const stop=new AbortController();
  let closed=0;
  const mb={AudioSampleSink:class{
    async *samples(){
      stop.abort();
      yield {numberOfChannels:1,numberOfFrames:1,copyTo(){assert.fail('unexpected audio copy')},close(){closed++}};
    }
  }};
  const input={getPrimaryAudioTrack:()=>({canDecode:()=>true})};
  await assert.rejects(hitTools().scanAudio(mb,input,0,1,()=>{},stop.signal),{name:'AbortError'});
  assert.equal(closed,1);
});
test('cancel interrupts an outstanding file read and closes the port',async()=>{
  const stop=new AbortController(),port={close(){this.closed=true}};
  const localReader=runInNewContext(script.slice(script.indexOf('function localReader('),script.indexOf('async function findHits('))+';localReader',{
    Mediabunny:{},MessageChannel:class{constructor(){this.port1=port}},postMessage(){}
  });
  const pending=localReader(100,stop.signal).read(0,10);
  stop.abort();
  assert.equal(port.closed,true);
  await assert.rejects(pending,/abort/i);
});
test('the hit worker aborts on stop and confirms only after cleanup',async()=>{
  const self={},events=[];
  let signal;
  runInNewContext(script.slice(script.indexOf('function hitWorker('),script.indexOf('const converters='))+';hitWorker()',{
    self,AbortController,postMessage:data=>events.push(data.stopped?'stopped':'error'),
    async findHits(data,s){
      signal=s;
      await new Promise(resolve=>s.addEventListener('abort',resolve,{once:true}));
      events.push('cleanup');s.throwIfAborted();
    }
  });
  const pending=self.onmessage({data:{fileSize:1}});
  assert.equal(signal.aborted,false);
  await self.onmessage({data:{stop:true}});
  assert.equal(signal.aborted,true);
  await pending;
  assert.deepEqual(events,['cleanup','stopped']);
});

test('match scan starts only above three minutes and respects the frozen rally rules',()=>{
  const {isMatch,matchRallies}=runInNewContext(core+';({isMatch,matchRallies})');
  assert.equal(isMatch(180),false);
  assert.equal(isMatch(180.001),true);
  const groups=matchRallies([.1,2,9,11,12,19,20,27,35,36],
    [-16,-21,-18,-17,-20,-16.01,-19,0,-16,-17],36.05);
  assert.deepEqual(JSON.parse(JSON.stringify(groups)),[
    {start:0,end:2.15},{start:8.85,end:12.15},{start:34.85,end:36.05}
  ]);
  assert.equal(matchRallies([],[],480).length,0);
});

test('match worker groups scored audio hits before the optional picture pass',async()=>{
  const sent=[];
  const source=script.slice(script.indexOf('async function findHits('),script.indexOf('const converters='));
  const run=runInNewContext(core+';'+source+';findHits',{
    localReader:()=>({mediaInput:()=>({getPrimaryVideoTrack:()=>({getFirstTimestamp:()=>0}),
      getPrimaryAudioTrack:()=>null,dispose(){}})}),postMessage:data=>sent.push(data)
  });
  await run({origin:0,duration:182,fileSize:1,match:true});
  assert.equal(sent[0].reason,'missing');
  assert.equal(sent[0].rallies,undefined);
  const withSound=runInNewContext(core+';'+source+';scanAudio=()=>({times:[3,4],scores:[-16,-20]});findHits',{
    localReader:()=>({mediaInput:()=>({getPrimaryVideoTrack:()=>({getFirstTimestamp:()=>0}),dispose(){}})}),
    postMessage:data=>sent.push(data)
  });
  await withSound({origin:0,duration:182,fileSize:1,match:true});
  assert.equal(sent[1].rallies[0].start,2.85);
});

const matchMarks={...sounds,rallies:[{start:.85,end:3.15},{start:73.678208616,end:81.5},{start:140,end:150}]};
test('timeline snaps taps to rallies or ticks, scrubs across gaps and handles rounded clocks',async()=>{
  const {els,send,slider,seek,workers}=stripFixture(undefined,300);
  assert.ok(workers[0].message.match);
  await send(matchMarks);
  const tap=(name,x)=>{
    els[name].getBoundingClientRect=()=>({left:10,width:300});
    const event={clientX:10+x,button:0,isPrimary:true,pointerId:1};
    els[name].onpointerdown(event);
    els[name].onpointerup(event);
  };
  tap('.rallyLane',76);
  assert.equal(slider.value,matchMarks.rallies[1].start);
  seek(73.678208);
  assert.match(els['.rallyDetail'].textContent,/Rally 2 of 3/);
  els['.nextRally'].click();assert.equal(slider.value,140);
  assert.ok(els['.nextRally'].disabled);
  els['.previousRally'].click();assert.equal(slider.value,matchMarks.rallies[1].start);
  tap('.rallyLane',60);assert.equal(slider.value,matchMarks.rallies[1].start);
  const lane=els['.rallyLane'];
  lane.onpointerdown({button:0,isPrimary:true,pointerId:1,clientX:20});
  lane.onpointermove({pointerId:1,clientX:85});
  assert.equal(slider.value,75);
  lane.onpointerup({pointerId:1,clientX:70});
  assert.equal(slider.value,60);
  assert.ok(els['.dismissRally'].disabled);
  tap('.hitLane',2.1);assert.equal(slider.value,2);
  els['.zoomMatch'].click();tap('.hitLane',75.1);assert.equal(slider.value,3);
  tap('.rallyLane',290);assert.equal(slider.value,.85);
});

test('dismiss stays local through sync, keeps hits and playhead, and undo restores play time',async()=>{
  const {els,send,seek,slider,strip}=stripFixture(undefined,300);
  await send({...matchMarks,rallies:matchMarks.rallies.slice()});
  seek(2);
  const initial=els['.playTime'].textContent;
  els['.dismissRally'].click();
  assert.equal(slider.value,2);
  assert.notEqual(els['.playTime'].textContent,initial);
  await send({...matchMarks,syncing:false,synced:true});
  assert.equal(els['.rallyDetail'].textContent,'2 rallies');
  assert.match(els['.hitCount'].textContent,/Hit 2 of 3/);
  els['.undoRally'].click();
  assert.equal(els['.playTime'].textContent,initial);
  assert.match(els['.rallyDetail'].textContent,/Rally 1 of 3/);
  strip.clear();assert.ok(els['.match'].hidden);
});

test('cancelling a match scan refuses late bands and leaves manual editing available',async()=>{
  const {els,send,workers}=stripFixture(undefined,300);
  const stale=workers[0].onmessage;
  await send({percent:32});assert.match(els['.hitStatus'].textContent,/32%/);
  els['.cancelHits'].click();
  assert.ok(workers[0].message.stop);
  await stale({data:matchMarks,ports:[]});
  await send({stopped:true});
  assert.ok(workers[0].dead&&els['.match'].hidden);
  assert.equal(els['.hitStatus'].textContent,'Stopped.');
  assert.ok(!els['.addHit'].disabled&&!els['.retryHits'].hidden);
});

test('split long runs at the largest gap with anchored hits on both sides',()=>{
  const group=runInNewContext(core+';matchRallies');
  const times=[0,6,10,14,18,23.5,27,31,35,39,43,47];
  const scores=times.map(()=>-12);
  const split=group(times,scores,60);
  assert.equal(split.length,2);
  assert.equal(split[0].end,18.15);assert.equal(split[1].start,23.35);
  assert.equal(group(times.slice(0,-2),scores,60).length,1);
  const weak=group(times,scores.map((s,i)=>i===3?s:-21),60);
  assert.equal(weak.length,1);assert.ok(weak[0].long);
  const long=Array.from({length:50},(_,i)=>i*2);
  const many=group(long,long.map(()=>0),100);
  assert.ok(many.length>2&&many.every(r=>r.end-r.start<=42.31&&!r.long));
});
test('tap chooses nearest interval edge with ties to earlier and empty gaps still seekable',()=>{
  const target=runInNewContext(core+';timelineTarget');
  const rs=[{start:1,end:19},{start:23,end:24}];
  assert.equal(target(0,rs),1);assert.equal(target(18,rs),1);
  assert.equal(target(21,rs),1);assert.equal(target(21.1,rs),23);
  assert.equal(target(44,rs),23);assert.equal(target(18,[]),18);
});
test('overview marks ten minutes, zoom marks seconds and short matches use minutes',()=>{
  const step=runInNewContext(core+';tickSpacing');
  assert.equal(step(5062),600);assert.equal(step(480),60);
  assert.equal(step(83),10);assert.equal(step(30),5);assert.equal(step(12),2);
});
test('zoom fits the entire selected rally with a three second margin at each end',async()=>{
  const {els,send,seek}=stripFixture(undefined,5062);
  await send({...sounds,rallies:[{start:117,end:194},{start:5051,end:5062}]});
  seek(117);els['.zoomMatch'].click();
  assert.equal(els['.fromTime'].textContent,'1:54');assert.equal(els['.toTime'].textContent,'3:17');
  els['.nextRally'].click();assert.equal(els['.toTime'].textContent,'84:22');
  els['.zoomMatch'].click();assert.equal(els['.fromTime'].textContent,'0m');
});
test('match timing waits for audio shutdown and receives only hit features',async()=>{
  const {send,workers,els}=stripFixture(undefined,5062);
  await send(matchMarks);assert.equal(workers.length,1);
  await send({stopped:true});assert.ok(workers[0].dead);
  assert.equal(workers.length,2);
  assert.deepEqual(Object.keys(workers[1].message.timing).sort(),['times','weak']);
  els['.cancelHits'].click();assert.ok(workers[1].message.stop);
  await workers[1].onmessage({data:{stopped:true},ports:[]});
  assert.ok(workers[1].dead&&!els['.match'].hidden);
});
