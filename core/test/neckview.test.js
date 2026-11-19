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
  for(const v of['side','rise'])for(const z of[0,1])for(const x of[0,20,40])for(const zz of[-2,0,2]){
    const c=mk(v,z,x),u=unproject(c,...Object.values(project(c,x,.35,zz)).slice(0,2));
    near(u.x,x,.01,v);near(u.z,zz,.01,v)}});
test('hitNote maps a press to string and semitone',()=>{
  for(const v of['side','rise']){const c=mk(v,0,0);
    for(const s of[1,2,3])for(const o of[0,3,7,12]){const x=noteX(o),p=project(c,x,.35,stringZ(s,x));
      assert.deepEqual(hitNote(c,p.x,p.y),{s,off:o},v+s+'/'+o)}
    assert.equal(hitNote(c,5,5),null)}});
test('geometry: octave at 12, grows toward the body',()=>{
  assert.equal(pressX(12),50);
  for(let o=0;o<MAXO;o++)assert.ok(pressX(o+2)-pressX(o+1)<pressX(o+1)-pressX(o))});
test('ambient is zero at amp 0 (reduced motion)',()=>{
  assert.deepEqual(ambient(5,0),{yaw:0,pitch:0,roll:0,dist:0})});
test('blendView at 0 and 1 returns the ends',()=>{
  assert.deepEqual(blendView(VIEWS.side,VIEWS.rise,0),VIEWS.side);
  assert.deepEqual(blendView(VIEWS.side,VIEWS.rise,1),VIEWS.rise)});
