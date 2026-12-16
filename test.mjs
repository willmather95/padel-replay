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

test('standalone script allows four fixed pose downloads and no media hosts', () => {
  new Script(script);
  const assets=runInNewContext(script.slice(script.indexOf('const source='),script.indexOf('let cachedPose'))+';assets');
  const base='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.4.0/';
  const allowed=[base+'vision_bundle.mjs',base+'wasm/vision_wasm_internal.js',
    base+'wasm/vision_wasm_internal.wasm',
    'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task'];
  assert.deepEqual(Array.from(assets,([path])=>path),allowed);
  assert.ok(assets.every(([,hash])=>Buffer.from(hash,'base64').length===32));
  assert.ok(html.includes('connect-src blob: '+allowed.join(' ')+';'));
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
  assert.match(videoIssue({...video,type:'image/png',name:'frame.png'}),/Choose a video/);
  assert.match(readIssue(2),/access/);
  assert.match(readIssue(3),/decoding/);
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
  const resume={hidden:true},cancel={},note={};
  const controls={
    querySelector:sel=>({'.resume':resume,'.cancelLoad':cancel,span:note})[sel],
    remove(){state.removed=true},scrollIntoView(){}
  };
  const code=script.slice(script.indexOf('const opening='),script.indexOf('function discardCandidate'));
  const {readPreview,dispose}=runInNewContext(code+';({readPreview,dispose})',{
    $:()=>({content:{firstElementChild:{cloneNode:()=>controls}}}),
    hasPreview,performance:{now:()=>state.elapsed},document:{body:{append(){}}},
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

const { courtFrame, courtTime, courtMs, lessonPhase, lobTip } =
  runInNewContext(core + '\n;({courtFrame,courtTime,courtMs,lessonPhase,lobTip})');

test('the camera crop uses only the reviewed silent local file', () => {
  const video = html.match(/<video id="footage"[^>]*>/)[0];
  assert.match(video, /muted playsinline preload="auto" src="footwork\.mp4"/);
  const file = readFileSync(new URL('footwork.mp4', import.meta.url));
  assert.equal(file.toString('ascii',4,8),'ftyp');
  assert.ok(file.indexOf('moov')>0 && file.indexOf('moov')<file.indexOf('mdat'));
  assert.ok(file.includes('vide') && !file.includes('soun'));
  // This is the reviewed crop geometry, timebase and contact frame for the overlay.
  assert.equal(createHash('sha256').update(file).digest('hex'),
    '0320133c5454f4d6417c6e8705c77bd1f611a595c7d6c62044a1f35e98e31d07');
});

test('the camera and trace share contact and every seekable frame', () => {
  assert.deepEqual([-500,-350,0,350,500].map(courtFrame), [0,0,21,42,42]);
  assert.equal(courtMs(0),-350);
  assert.equal(courtMs(43/15),350);
  for(let i=0;i<43;i++){
    const ms = Math.round((i-21)*1000/60);
    assert.equal(courtTime(ms),(i+.5)/15);
    assert.equal(courtMs(i/15),ms);
    assert.equal(courtMs(courtTime(ms)),ms);
  }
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
  const loader=script.slice(script.indexOf('const source='),script.indexOf('// One second of an overhead'));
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
