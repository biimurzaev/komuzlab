const test=require('node:test'),assert=require('node:assert');const K=require('../melody');
const DAD={1:50,2:57,3:50},EAE={1:52,2:57,3:52};
const mel=ps=>ps.map(p=>[[].concat(p),1,null,false]);
const sounding=(r,t)=>{let w=2;const out=[];r.toks.forEach(k=>{if(k.pos!=null)w=k.pos;if(K.isNote(k))out.push(K.pitchOf(t,k,k.w))});return out};
test('a tune only reachable an octave down moves as a whole',()=>{const m=mel([74,76,78,79,81,83,86]);const r=K.fitMelody(m,DAD,{});assert.equal(r.oct,-2);
  const s=sounding(r,DAD);assert.deepEqual(s,[74,76,78,79,81,83,86].map(p=>p-24))});
test('user octave that does not fit: no tab, reason octave',()=>{const r=K.fitMelody(mel([74,76,86]),DAD,{oct:1});assert.equal(r.toks,null);assert.equal(r.reason,'octave')});
test('30 half-steps fits nowhere: reason range',()=>{const r=K.fitMelody(mel([50,80]),DAD,{});assert.equal(r.toks,null);assert.equal(r.reason,'range')});
test('a low tune stays in low positions (window <= 5)',()=>{const r=K.fitMelody(mel([50,52,54,55,57,59,61,62]),DAD,{});assert.ok(r.toks.filter(k=>k.pos!=null).every(k=>k.pos<=5))});
test('stays at position 5 or below when the melody fits there',()=>{const r=K.fitMelody(mel([57,60,64,66,69]),DAD,{});assert.ok(r.toks.filter(k=>K.isNote(k)).every(k=>k.w<=9))});
test('chords together: top note kept, no string twice',()=>{const r=K.fitMelody([[[62,66,69],1,null,false]],DAD,{chordMode:'together',oct:-1});const n=r.toks.find(K.isNote);
  const all=[n,...(n.extra||[])];assert.ok(all.length>=2,'got '+all.length);assert.equal(new Set(all.map(x=>x.s)).size,all.length);assert.equal(Math.max(...all.map(x=>K.pitchOf(DAD,x,n.w))),57)});
test('melody only: chords reduced to the top note',()=>{const r=K.fitMelody([[[62,66,69],1,null,false]],DAD,{chordMode:'melody',oct:-1});assert.equal(r.toks.find(K.isNote).extra,undefined)});
test('chord tone that would need another window is dropped',()=>{const r=K.fitMelody([[[57,64],1,null,false]],DAD,{chordMode:'together',oct:0});const n=r.toks.find(K.isNote);
  (n.extra||[]).forEach(x=>{const off=K.pitchOf(DAD,x,n.w)-DAD[x.s];assert.ok(off===0||(off>=n.w&&off<=n.w+3))})});
test('string 3 avoided when strings 1 and 2 can play it',()=>{const r=K.fitMelody(mel([50,52,54,55,57]),DAD,{oct:0});assert.ok(r.toks.filter(K.isNote).every(k=>k.s!==3))});
test('re-tuning keeps every pitch or moves the whole tune by octaves',()=>{const m=mel([64,66,67,69,71,72]);const a=K.fitMelody(m,DAD,{}),b=K.fitMelody(m,EAE,{});assert.ok(a.toks&&b.toks);
  const sa=sounding(a,DAD),sb=sounding(b,EAE);const d=sb.map((p,i)=>p-sa[i]);assert.ok(d.every(x=>x===d[0]&&x%12===0),JSON.stringify(d))});
test('melFromTab keeps sounding pitches',()=>{assert.deepEqual(K.melFromTab('[0.5] 1¹ 0²',DAD),[[[51],1,null,false],[[57],1,null,false]])});

test('reaches 13 and 14 frets above the open string when needed, never more',()=>{const t={1:50,2:57,3:50};
  const r13=K.fitMelody(mel([57,62,66,70]),t,{oct:0});assert.ok(r13.toks);assert.ok(Math.max(...r13.toks.filter(K.isNote).map(k=>k.w))<=11);
  const r14=K.fitMelody(mel([57,62,66,71]),t,{oct:0});assert.ok(r14.toks);
  const r15=K.fitMelody(mel([57,62,66,72]),t,{oct:0});assert.equal(r15.toks,null)});

test('a tune wider than the tuning reaches still gets a tab with fold: only the out-of-reach notes move by octaves',()=>{
  const m=mel([50,55,62,69,74,81,57]);
  assert.equal(K.fitMelody(m,DAD).toks,null);
  const r=K.fitMelody(m,DAD,{fold:true});
  assert.ok(r.toks,'gets a tab');assert.ok(r.folded>=1&&r.folded<=2,'folded '+r.folded);
  const s=sounding(r,DAD),want=m.map(x=>x[0][0]+12*r.oct);
  assert.equal(s.length,want.length);
  s.forEach((p,i)=>{assert.equal(((p-want[i])%12+12)%12,0,'same note name at '+i);});
  assert.equal(s.filter((p,i)=>p!==want[i]).length,r.folded);
});
test('fold changes nothing when the tune fits',()=>{const m=mel([57,59,62,64]);
  const a=K.fitMelody(m,DAD),b=K.fitMelody(m,DAD,{fold:true});assert.deepEqual(b.toks,a.toks);assert.ok(!b.folded)});
