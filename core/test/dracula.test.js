const test=require('node:test'),assert=require('node:assert');const D=require('../songs/dracula');const K=require('../melody');
test('every bar is 4 beats except the intro fermata bar (6)',()=>{const {bars}=D.build(['Intro','Verse','Refrain','Chorus']);
  for(const [s,bs] of Object.entries(bars))bs.forEach((b,i)=>{const sum=b.reduce((a,e)=>a+e.b,0);assert.equal(sum,s==='Intro'&&i===3?6:4,s+' bar '+(i+1))})});
test('combined song: no fit in Re·La·Re (20 half-steps), fits Si·La·Re B2·A3·D3 with chords together',()=>{const {mel}=D.build(['Intro','Verse','Refrain','Chorus']);assert.equal(K.fitMelody(mel,{1:50,2:57,3:50},{}).reason,'range');
  const r=K.fitMelody(mel,{1:50,2:57,3:47},{chordMode:'together'});assert.ok(r.toks,'fits');const ns=r.toks.filter(K.isNote);assert.equal(ns.length,mel.length);
  ns.forEach(n=>{assert.ok(n.w<=9);const all=[n,...(n.extra||[])];assert.equal(new Set(all.map(x=>x.s)).size,all.length)});
  assert.deepEqual(r.toks.filter(t=>t.sec!=null).map(t=>t.sec),['Intro','Verse','Refrain','Chorus'])});
test('each section fits Si·La·Re B2·A3·D3',()=>{for(const s of ['Intro','Verse','Refrain','Chorus'])assert.ok(K.fitMelody(D.build([s]).mel,{1:50,2:57,3:47},{chordMode:'together'}).toks,s)});
