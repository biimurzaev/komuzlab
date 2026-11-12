const test=require('node:test'),assert=require('node:assert');const {loadGray}=require('./load');const OMR=require('../omr');
test('screenshot at book scale: the 9 staves fully on screen',()=>{const p=loadGray('fixtures/drac1.png',710);const st=OMR.findStaves(OMR.prep(p.gray,p.w,p.h,{mid:true}));assert.equal(st.length,9)});
test('grand staff: only the upper staff of each pair is read',()=>{const p=loadGray('fixtures/drac1.png',710);const r=OMR.readPages([p]);assert.equal(r.staves[0].length,5)});
test('key of 6 flats on the treble staff',()=>{const p=loadGray('fixtures/drac1.png',710);const pg=OMR.prep(p.gray,p.w,p.h,{mid:true});const st=OMR.findStaves(pg);const k=OMR.readStaff(pg,st[0]).find(e=>e.t==='key');assert.equal(k.sharps,-6)});
test('bass staff: bass clef, 6 flats, bass-range notes',()=>{const p=loadGray('fixtures/dracB.jpg',710);const pg=OMR.prep(p.gray,p.w,p.h,{mid:true});const st=OMR.findStaves(pg);const e=OMR.readStaff(pg,st[1]);
  assert.equal(e.find(x=>x.t==='clef').kind,'bass');assert.equal(e.find(x=>x.t==='key').sharps,-6);
  const r=OMR.readPages([p],null,{part:'lower'});assert.equal(r.staves[0].length,6);const ms=r.notes.filter(n=>n.m!=null).map(n=>n.m).sort((a,b)=>a-b);assert.ok(ms[ms.length>>1]<55,'median '+ms[ms.length>>1])});
test('melody staff of the same page stays treble',()=>{const p=loadGray('fixtures/dracB.jpg',710);const r=OMR.readPages([p]);const ms=r.notes.filter(n=>n.m!=null).map(n=>n.m).sort((a,b)=>a-b);assert.ok(ms[ms.length>>1]>=60,'median '+ms[ms.length>>1])});
