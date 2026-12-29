const test=require('node:test'),assert=require('node:assert/strict');
const K=require('../neckview.js');
const {VIEWS,project,unproject,hitNote,camFor,noteX,pressX,stringZ,blendView,ambient,MAXO}=K;
const mk=(v,zoom,fx)=>camFor({view:VIEWS[v],zoom,focusX:fx||0,W:800,H:600,t:0,amp:0});
const near=(a,b,e,m)=>assert.ok(Math.abs(a-b)<=e,(m||'')+' '+a+' vs '+b);
test('project: the target point lands on the centre',()=>{
  const c=mk('side',0,0),p=project(c,c.tx,0,0);near(p.x,400,.5);near(p.y,264,.5)});
test('project: nearer is larger',()=>{
  const c=mk('side',0,0);const a=project(c,c.tx,0,0);
  const d=[Math.sin(c.yaw)*Math.cos(c.pitch),Math.sin(c.pitch),Math.cos(c.yaw)*Math.cos(c.pitch)];
  const n=project(c,c.tx+d[0]*10,d[1]*10,d[2]*10),f=project(c,c.tx-d[0]*10,-d[1]*10,-d[2]*10);
  assert.ok(n.k>a.k&&a.k>f.k)});
test('project: behind the camera does not flip',()=>{
  const c=mk('side',0,0);
  const d=[Math.sin(c.yaw)*Math.cos(c.pitch),Math.sin(c.pitch),Math.cos(c.yaw)*Math.cos(c.pitch)];
  const p=project(c,c.tx+d[0]*(c.dist+10),d[1]*(c.dist+10),d[2]*(c.dist+10));
  assert.ok(Number.isFinite(p.x)&&Number.isFinite(p.y));assert.ok(p.k<=c.f/.5+1e-9)});
test('unproject inverts project on the string plane',()=>{
  for(const v of['side','rise','front'])for(const z of[0,1])for(const x of[0,20,40])for(const zz of[-2,0,2]){
    const c=mk(v,z,x),u=unproject(c,...Object.values(project(c,x,.35,zz)).slice(0,2));
    near(u.x,x,.01,v);near(u.z,zz,.01,v)}});
test('hitNote maps a press to string and semitone',()=>{
  for(const v of['side','rise','front']){const c=mk(v,0,0);
    for(const s of[1,2,3])for(const o of[0,3,7,12]){const x=noteX(o),p=project(c,x,.35,stringZ(s,x));
      assert.deepEqual(hitNote(c,p.x,p.y),{s,off:o},v+s+'/'+o)}
    assert.equal(hitNote(c,5,5),null)}});
test('geometry: octave at 12, grows toward the body',()=>{
  {const K=require('../neckview.js');assert.ok(Math.abs(pressX(12)-K.SCALE/2)<1e-9);
  assert.ok(Math.abs((K.noteX(14)+K.noteX(15))/2-K.JOINT)<1e-9, 'joint midway between 14 and 15')}
  for(let o=0;o<MAXO;o++)assert.ok(pressX(o+2)-pressX(o+1)<pressX(o+1)-pressX(o))});
test('ambient is zero at amp 0 (reduced motion)',()=>{
  assert.deepEqual(ambient(5,0),{yaw:0,pitch:0,roll:0,dist:0})});
test('blendView at 0 and 1 returns the ends',()=>{
  assert.deepEqual(blendView(VIEWS.side,VIEWS.rise,0),VIEWS.side);
  assert.deepEqual(blendView(VIEWS.side,VIEWS.rise,1),VIEWS.rise)});

/* ---------- Task 2: timeline, clock, strip, sheet ---------- */
const fs=require('fs'),path=require('path'),KCore=require('../melody.js');
const {timeline,at,band,clock,beatAt,play,pause,setTempo,seek,due,stripX,beatFromDrag,snapSec,writtenDia,staffStep}=K;
const swT=b=>{b=Math.round(b*1e6)/1e6;const w=Math.floor(b),f=b-w;return w+(f<0.5?f*4/3:2/3+(f-0.5)*2/3)};
const N=(d,o)=>({s:2,f:1,w:2,d,off:3,m:60,sl:false,sec:null,ex:[],...o});
test('timeline: beats, sections, swing',()=>{
  const ns=[N(1),N(.5),N(.5,{sec:'B'})];
  assert.deepEqual(timeline(ns,{swing:null}).ev.map(e=>e.b),[0,1,1.5]);
  const t=timeline(ns,{swing:swT});assert.equal(t.ev[2].b,swT(1.5));
  assert.deepEqual(t.secs,[{name:'B',b:swT(1.5)}]);assert.equal(t.len,swT(2))});
test('timeline: miss notes keep their time, no event',()=>{
  const t=timeline([N(1),{miss:true,s:0,f:null,w:2,d:2,off:null,sec:null,ex:[]},N(1)],{swing:null});
  assert.equal(t.ev.length,2);assert.deepEqual(t.ev.map(e=>e.b),[0,3]);assert.equal(t.len,4)});
test('timeline of [] is empty',()=>{
  const t=timeline([],{swing:null});assert.deepEqual(t,{ev:[],len:0,secs:[]});
  const a=at(t,0);assert.equal(a.cur,null);assert.deepEqual(a.next,[]);assert.equal(a.win,1)});
test('at: current, next two, window; open string keeps the window',()=>{
  const t=timeline([N(1,{w:3}),N(1,{w:5}),N(1,{s:1,f:0,w:0,off:0}),N(1,{w:7}),N(1,{w:7})],{swing:null});
  let a=at(t,-1);assert.equal(a.cur,t.ev[0]);assert.equal(a.win,3);
  a=at(t,1.5);assert.equal(a.i,1);assert.equal(a.cur.w,5);assert.deepEqual(a.next,[t.ev[2],t.ev[3]]);assert.equal(a.win,5);
  a=at(t,2);assert.equal(a.cur,t.ev[2]);assert.equal(a.win,5,'open string: previous window');
  a=at(t,99);assert.equal(a.cur,t.ev[4]);assert.deepEqual(a.next,[]);
  assert.equal(at(timeline([N(1,{w:0})],{swing:null}),0).win,1)});
test('band: a window of four frets with a margin',()=>{
  const b=band(5);near(b.a,noteX(5)-1.1,1e-9);near(b.b,noteX(8)+1.1,1e-9)});
test('clock: pause at b then play resumes at b',()=>{
  let c=play(clock(60),0);c=pause(c,2);near(beatAt(c,50),2,1e-9);c=play(c,10);near(beatAt(c,10),2,1e-9);near(beatAt(c,11),3,1e-9)});
test('clock: halving the tempo doubles the gap',()=>{
  const tl=timeline([N(2),N(2),N(2)],{swing:null});let c=play(clock(120),0);
  c=setTempo(c,1,60);near(beatAt(c,1),2,1e-9);
  const r=due(c,tl,1,5);const e=r.notes.find(x=>x.i===2);near(e.when,1+(4-2)*1,1e-9)});
test('clock: nothing beyond the lookahead',()=>{
  const tl=timeline([N(.1),N(.1),N(.1),N(.1),N(.1)],{swing:null});const c=play(clock(60),0);
  const r=due(c,tl,0,.25);assert.deepEqual(r.notes.map(x=>x.i),[0,1,2]);
  assert.deepEqual(due(r.c,tl,0,.25).notes,[],'not twice');
  assert.deepEqual(due(clock(60),tl,0).notes,[],'paused: nothing')});
test('seek clamps',()=>{
  const tl=timeline([N(1),N(1)],{swing:null});const c=clock(60);
  assert.equal(seek(c,tl,-5,0).beat,0);assert.equal(seek(c,tl,tl.len+9,0).beat,tl.len)});
test('seek drops queued',()=>{
  const tl=timeline([N(1),N(1),N(1),N(1),N(1)],{swing:null});let c=play(clock(60),0);
  c=due(c,tl,0,3.5).c;assert.ok(c.next>3);c=seek(c,tl,0,3);assert.equal(c.next,0);
  assert.equal(seek(c,tl,2.5,3).next,3)});
test('play with the timeline restarts the queue at the paused beat',()=>{
  const tl=timeline([N(1),N(1),N(1),N(1)],{swing:null});let c=play(clock(60),0);
  c=due(c,tl,0,3.5).c;c=pause(c,1);c=play(c,5,tl);assert.equal(c.next,1)});
test('strip: drag and snap',()=>{
  assert.equal(beatFromDrag(8,-60,30),10);assert.equal(stripX(3,1,{ph:100,px:30}),160);
  const tl=timeline([N(2,{sec:'A'}),N(2,{sec:'B'}),N(2),N(2,{sec:'C'})],{swing:null});
  assert.equal(snapSec(tl,3.5,-1),2,'1.5 beats into B: its start');
  assert.equal(snapSec(tl,2.5,-1),0,'0.5 into B: the section before');
  assert.equal(snapSec(tl,3.5,1),6);assert.equal(snapSec(tl,7,1),tl.len);assert.equal(snapSec(tl,.5,-1),0)});
// The page's own writtenDia, kept here as a copy of its original source (the page now aliases KNeck.writtenDia).
const pageDia=new Function(`const FL=['C','D','D','E','E','F','G','G','A','A','B','B'],FA=[0,-1,0,-1,0,0,-1,0,-1,0,-1,0];
const LETTERS='CDEFGAB';
function writtenDia(m){const w=m+12,pc=((w%12)+12)%12;return {dia:(Math.floor(w/12)-1)*7+LETTERS.indexOf(FL[pc]),flat:FA[pc]<0}}
return writtenDia;`)();
test('writtenDia matches the page',()=>{
  for(let m=40;m<=80;m++)assert.deepEqual(writtenDia(m),pageDia(m),'m='+m);
  assert.equal(staffStep(60,writtenDia(60).dia),0);assert.equal(staffStep(62,writtenDia(60).dia),1)});
test('the view agrees with the tab',()=>{
  const FIX=path.join(__dirname,'fixtures');
  const attack=JSON.parse(fs.readFileSync(path.join(FIX,'songs','s1794560000000.json'),'utf8'));
  const elise=JSON.parse(fs.readFileSync(path.join(FIX,'lib.json'),'utf8')).find(s=>s.title==='Für Elise');
  const cases=[[attack.mel.map(e=>[e.p,e.b,e.sec||null,!!e.sl]),attack.tuning,{}]];
  const rec=KCore.recommendTunings(elise.mel,{cur:{1:50,2:57,3:50}})[0];cases.push([elise.mel,rec.t,{oct:rec.oct}]);
  for(const [mel,tun,opt] of cases){
    const r=KCore.fitMelody(mel,tun,opt);assert.ok(r.toks,'fits');
    const notes=r.toks.filter(KCore.isNote).map(t=>{const off=t.f===0?0:t.w+t.f-1;return {s:t.s,f:t.f,w:t.w,d:t.d||1,off,m:tun[t.s]+off,sl:!!t.sl,sec:null,ex:[]}});
    const tl=timeline(notes,{swing:null});assert.equal(tl.ev.length,notes.length);assert.ok(notes.length>20);
    tl.ev.forEach((e,i)=>{const t=notes[i];assert.deepEqual([e.s,e.f,e.w,e.off],[t.s,t.f,t.w,t.off])})}});

test('outline: body starts about twice the neck, widest at the bridge, round bottom', () => {
  const K=require('../neckview.js');
  const r=K.bodyHalf(K.JOINT+3)/K.halfW(K.JOINT-1);assert.ok(r > 1.9 && r < 2.4, String(r));
  for(const o of [12,13,14])assert.ok(K.noteX(o)+.6<K.JOINT, 'fret '+o+' on the neck');
  for(let x=K.JOINT;x<=K.END;x+=.5)assert.ok(K.bodyHalf(x)<=K.bodyHalf(K.BRIDGE)+1e-9, 'widest at the bridge '+x);
  assert.ok(Math.abs(K.bodyHalf(K.BRIDGE)-17.8)<.01);
  assert.equal(K.bodyHalf(K.END),0);
  assert.ok(K.bodyHalf(K.JOINT+(100-K.JOINT)*.3)<7, 'narrow waist before the swell');
});
test('front camera: body on the left of the screen, neck to the right, string 3 above string 1', () => {
  const K=require('../neckview.js');const c=K.camFor({view:K.VIEWS.front,zoom:0,focusX:0,W:800,H:600,t:0,amp:0});
  const body=K.project(c,K.BRIDGE,0,0),nut=K.project(c,0,0,0);assert.ok(body.x<nut.x);
  assert.ok(Math.abs(body.y-nut.y)<2, 'horizontal');
  assert.ok(K.project(c,20,.35,K.stringZ(3,20)).y<K.project(c,20,.35,K.stringZ(1,20)).y);
});

test('handPose: active finger presses exact string/fret, chords press multiple fingers, open string lifts all', () => {
  const K = require('../neckview.js');
  // Single fretted note: finger 2 on string 2 at fret 5 (position 4)
  const p1 = K.handPose({ s: 2, f: 2, off: 5, w: 4, ex: [] }, 4);
  assert.equal(p1.fingers.length, 4);
  const f2 = p1.fingers[1];
  assert.equal(f2.f, 2);
  assert.equal(f2.down, true);
  assert.ok(Math.abs(f2.tip.x - K.noteX(5)) < 0.01);
  assert.ok(Math.abs(f2.tip.z - K.stringZ(2, K.noteX(5))) < 0.01);
  assert.ok(f2.tip.y <= 0.6, 'pressing fingertip touches the string');
  for (const idx of [0, 2, 3]) {
    assert.equal(p1.fingers[idx].down, false);
    assert.ok(p1.fingers[idx].tip.y > 1.4, 'resting finger hovers above strings');
  }

  // Chord: finger 2 on string 2 (fret 5) + finger 1 on string 1 (fret 4)
  const pChord = K.handPose({ s: 2, f: 2, off: 5, w: 4, ex: [{ s: 1, f: 1, off: 4 }] }, 4);
  assert.equal(pChord.fingers[0].down, true);
  assert.equal(pChord.fingers[1].down, true);
  assert.ok(Math.abs(pChord.fingers[0].tip.x - K.noteX(4)) < 0.01);
  assert.ok(Math.abs(pChord.fingers[0].tip.z - K.stringZ(1, K.noteX(4))) < 0.01);

  // Open string: all fingers lifted above the neck
  const pOpen = K.handPose({ s: 2, f: 0, off: 0, w: 4, ex: [] }, 4);
  assert.ok(pOpen.fingers.every(fg => !fg.down && fg.tip.y > 1.4));
  // Anatomy: palm cradles under the neck (y < 0), thumb hugs near (+z) edge, fingers wrap from far (-z) edge
  assert.ok(p1.palm.y < 0, 'palm sits underneath the neck');
  assert.ok(p1.thumb && p1.thumb.tip.z > 0 && p1.thumb.mid.z > K.halfW(p1.thumb.mid.x), 'thumb hugs near (+z) edge');
  assert.ok(p1.fingers.every(fg => fg.mcp.z < -K.halfW(fg.mcp.x)), 'knuckles wrap up from far (-z) edge');

  // Thumb actively presses String 3 (frets 2–3 of window) while another finger simultaneously presses String 1
  const pThumbChord = K.handPose({ s: 1, f: 1, off: 4, w: 4, d: 1, ex: [{ s: 3, f: 2, off: 5 }] }, 4);
  assert.equal(pThumbChord.thumb.down, true, 'thumb presses string 3 note');
  assert.ok(Math.abs(pThumbChord.thumb.tip.x - K.noteX(5)) < 0.01);
  assert.ok(Math.abs(pThumbChord.thumb.tip.z - K.stringZ(3, K.noteX(5))) < 0.01);
  assert.equal(pThumbChord.fingers[0].down, true, 'index simultaneously presses string 1');
});

test('handPose: single note triggers ONLY that finger, 3-string barre lays 1 flat finger, bone lengths stay rigid', () => {
  const K = require('../neckview.js');
  const dist3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

  // 1. Single note on fret 3 in Position 1: ONLY finger 3 is down, thumb stays resting
  const pSingle = K.handPose({ s: 2, f: 3, off: 3, w: 1, d: 1, ex: [] }, 1);
  assert.deepStrictEqual(pSingle.fingers.map(fg => fg.down), [false, false, true, false]);
  assert.equal(pSingle.thumb.down, false);
  assert.equal(pSingle.fingers[2].barre, false);

  // 1b. Single note on String 3 (closest string to player): THUMB (T) presses it, all 4 fingers stay lifted
  const pS3 = K.handPose({ s: 3, f: 2, off: 2, w: 1, d: 1, ex: [] }, 1);
  assert.equal(pS3.thumb.down, true, 'string 3 belongs to the thumb');
  assert.deepStrictEqual(pS3.fingers.map(fg => fg.down), [false, false, false, false], 'fingers leave S3 for the thumb');

  // 2. Full 3-string barre on fret 1 in Position 1: ONLY finger 1 lays flat across all 3 strings
  const pBarre = K.handPose({
    s: 1, f: 1, off: 1, w: 1, d: 1,
    ex: [{ s: 2, f: 1, off: 1 }, { s: 3, f: 1, off: 1 }],
  }, 1);
  assert.deepStrictEqual(pBarre.fingers.map(fg => fg.down), [true, false, false, false], 'only index barres all 3 strings');
  assert.equal(pBarre.thumb.down, false, 'thumb must NOT hijack a barre chord');
  assert.equal(pBarre.fingers[0].barre, true);
  assert.ok(pBarre.fingers[0].barreZ0 < pBarre.fingers[0].barreZ1, 'barre spans from string 1 to string 3');

  // 2b. Barre chord at fret 2 + higher note at fret 4: Index (1) ALWAYS takes the barre, Ring (3) takes the higher note
  const pBarreReach = K.handPose({
    s: 1, f: 2, off: 2, w: 1, d: 1,
    ex: [{ s: 2, f: 2, off: 2 }, { s: 3, f: 2, off: 2 }, { s: 1, f: 4, off: 4 }],
  }, 1);
  assert.equal(pBarreReach.win, 2, 'hand shifts so index anchors the barre');
  assert.deepStrictEqual(pBarreReach.fingers.map(fg => fg.down), [true, false, true, false], 'index (1) + ring (3) only');
  assert.equal(pBarreReach.fingers[0].barre, true);
  assert.equal(pBarreReach.fingers[2].barre, false);

  // 3. Rigid-bone skeleton invariant: bone lengths remain fixed across resting vs pressing poses (no rubber stretching)
  assert.ok(Array.isArray(pSingle.metacarpals) && pSingle.metacarpals.length === 4, 'palm has 4 metacarpal bones');
  const pRest = K.handPose(null, 1);
  for (let i = 0; i < 4; i++) {
    const r = pRest.fingers[i], s = pSingle.fingers[i];
    const r1 = dist3(r.mcp, r.pip), s1 = dist3(s.mcp, s.pip);
    const r2 = dist3(r.pip, r.dip), s2 = dist3(s.pip, s.dip);
    const r3 = dist3(r.dip, r.tip), s3 = dist3(s.dip, s.tip);
    assert.ok(Math.abs(r1 - s1) < 0.08, `finger ${i + 1} proximal bone must stay rigid (${r1.toFixed(2)} vs ${s1.toFixed(2)})`);
    assert.ok(Math.abs(r2 - s2) < 0.08, `finger ${i + 1} middle bone must stay rigid (${r2.toFixed(2)} vs ${s2.toFixed(2)})`);
    assert.ok(Math.abs(r3 - s3) < 0.08, `finger ${i + 1} distal bone must stay rigid (${r3.toFixed(2)} vs ${s3.toFixed(2)})`);
  }
});
