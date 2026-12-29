const test=require('node:test'),assert=require('node:assert');const {loadGray}=require('./load');const OMR=require('../omr');
test('screenshot at book scale: the 9 staves fully on screen',()=>{const p=loadGray('fixtures/drac1.png',710);const st=OMR.findStaves(OMR.prep(p.gray,p.w,p.h,{mid:true}));assert.equal(st.length,9)});
test('grand staff: only the upper staff of each pair is read',()=>{const p=loadGray('fixtures/drac1.png',710);const r=OMR.readPages([p]);assert.equal(r.staves[0].length,5)});
test('key of 6 flats on the treble staff',()=>{const p=loadGray('fixtures/drac1.png',710);const pg=OMR.prep(p.gray,p.w,p.h,{mid:true});const st=OMR.findStaves(pg);const k=OMR.readStaff(pg,st[0]).find(e=>e.t==='key');assert.equal(k.sharps,-6)});
test('bass staff: bass clef, 6 flats, bass-range notes',()=>{const p=loadGray('fixtures/dracB.jpg',710);const pg=OMR.prep(p.gray,p.w,p.h,{mid:true});const st=OMR.findStaves(pg);const e=OMR.readStaff(pg,st[1]);
  assert.equal(e.find(x=>x.t==='clef').kind,'bass');assert.equal(e.find(x=>x.t==='key').sharps,-6);
  const r=OMR.readPages([p],null,{part:'lower'});assert.equal(r.staves[0].length,6);const ms=r.notes.filter(n=>n.m!=null).map(n=>n.m).sort((a,b)=>a-b);assert.ok(ms[ms.length>>1]<55,'median '+ms[ms.length>>1])});
test('melody staff of the same page stays treble',()=>{const p=loadGray('fixtures/dracB.jpg',710);const r=OMR.readPages([p]);const ms=r.notes.filter(n=>n.m!=null).map(n=>n.m).sort((a,b)=>a-b);assert.ok(ms[ms.length>>1]>=60,'median '+ms[ms.length>>1])});

test('grand staff without solid left barline (gap-clustered pairs): separates upper, lower, and custom staffPick', () => {
  // Build a clean synthetic 4-staff page (2 piano systems, NO left connecting barline)
  const w = 600, h = 800, sp = 10;
  const gray = new Uint8Array(w * h).fill(255);
  const drawStaff = (y0) => {
    for (let l = 0; l < 5; l++) {
      const y = y0 + l * sp;
      for (let x = 50; x < 550; x++) {
        gray[y * w + x] = 0;
        gray[(y + 1) * w + x] = 0;
      }
    }
    // Draw one solid notehead on the staff so it registers as music
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -5; dx <= 5; dx++) {
        if (dx * dx / 25 + dy * dy / 16 <= 1) gray[(y0 + 2 * sp + dy) * w + (180 + dx)] = 0;
      }
    }
  };
  // System 1: y=80 (lines 80..120) and y=200 (lines 200..240) -> intra-gap 80px (8*sp)
  // System 2: y=440 (lines 440..480) and y=560 (lines 560..600) -> inter-gap 200px (20*sp)
  [80, 200, 440, 560].forEach(drawStaff);
  const page = { gray, w, h };

  const up = OMR.readPages([page], null, { part: 'upper' });
  const lo = OMR.readPages([page], null, { part: 'lower' });
  assert.equal(up.staves[0].length, 2, 'upper should read only 2 upper staves, got ' + up.staves[0].length);
  assert.equal(lo.staves[0].length, 2, 'lower should read only 2 lower staves, got ' + lo.staves[0].length);
  assert.ok(Array.isArray(up.layout) && up.layout[0].length === 4, 'layout metadata for all 4 detected staves');

  const custom = OMR.readPages([page], null, { staffPick: [[0, 3]] });
  assert.equal(custom.staves[0].length, 2);
  assert.deepEqual(custom.layout[0].map(s => s.selected), [true, false, false, true]);
});
