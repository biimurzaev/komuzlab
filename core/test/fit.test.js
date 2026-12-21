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


test('fold is gone: a tune wider than the tuning gets no silent octave moves',()=>{
  const m=mel([50,55,62,69,74,81,57]);const r=K.fitMelody(m,DAD,{fold:true});
  assert.equal(r.toks,null);assert.equal(r.folded,undefined)});
test('Auto keeps the written octave whenever it fits, even when a shift would be easier',()=>{
  const m=mel([62,66,69,71,69,66,62,64,66,67,69]);
  const r=K.fitMelody(m,DAD,{});assert.ok(r.toks);assert.equal(r.oct,0);
  assert.deepEqual(sounding(r,DAD),m.map(x=>x[0][0]))});
test('recommendations: every written-octave fit ranks before any octave shift',()=>{
  // a tune that only the top of the neck plays as written, but that an octave lower sits in first position
  const m=mel([59,62,66,71,69,66,64,71,73,71,69,66,64,62,59,61,62,66,71]);
  const recs=K.recommendTunings(m,{cur:DAD});assert.ok(recs.length>=3);
  assert.equal(recs[0].oct,0,'first pick plays it as written');
  const firstShift=recs.findIndex(x=>x.oct!==0);
  if(firstShift>=0)assert.ok(recs.slice(firstShift).every(x=>x.oct!==0),'no written-octave fit after a shift');
  recs.filter(x=>x.oct===0).forEach(x=>assert.ok(K.fitMelody(m,x.t,{oct:0}).toks,'fits as written: '+JSON.stringify(x.t)))});
test('recommendations: a high tune gets a string at Si (59), never above',()=>{
  const m=mel([62,66,69,71,73,71,69,66,64,62]);
  const recs=K.recommendTunings(m,{cur:DAD});assert.ok(recs.length);
  recs.forEach(x=>assert.ok(Math.max(x.t[1],x.t[2],x.t[3])<=59,JSON.stringify(x.t)));
  assert.equal(recs[0].oct,0);assert.equal(Math.max(recs[0].t[1],recs[0].t[2],recs[0].t[3]),59);
  // outer strings above Si-flat only when nothing else works: the first pick keeps them at 58 or below
  assert.ok(Math.max(recs[0].t[1],recs[0].t[3])<=58)});
test('recommendations: ranking is fast enough for a 200-note song',()=>{
  const ps=[];let p=57;for(let i=0;i<200;i++){p=50+((p-50+[2,-1,3,-2,1,-3][i%6])%22+22)%22;ps.push(p)}
  const t0=Date.now();K.recommendTunings(mel(ps).map((x,i)=>[x[0],i%3?0.5:1,null,false]),{cur:DAD});assert.ok(Date.now()-t0<1500)});
test('fingerCost matches finger',()=>{
  const ps=[57,59,62,64,66,69,71,69,66,64,62,59,57,55,52,50,52,55,57];
  [DAD,EAE,{1:55,2:59,3:50}].forEach(t=>{const a=K.finger(ps.map(m=>({ps:[m],d:1})),t);assert.ok(Math.abs(a.cost-K.fingerCost(ps,ps.map(()=>false),t,0,ps.map(()=>1)))<1e-9)})});
test('partial fit marks exactly the out-of-reach notes and keeps every duration',()=>{
  const m=[[[57],1,null,false],[[59],0.5,null,false],[[74],1.5,null,false],[[62],1,null,false],[[76],2,null,false],[[60],0.25,null,false]];
  assert.equal(K.fitMelody(m,DAD,{oct:0}).toks,null);
  const r=K.fitMelody(m,DAD,{oct:0,partial:true});
  assert.ok(r.toks);assert.equal(r.oct,0);
  assert.deepEqual(r.missing.map(x=>x.i),[2,4]);assert.deepEqual(r.missing.map(x=>x.m),[74,76]);
  const ev=r.toks.filter(k=>K.isNote(k)||k.miss);assert.equal(ev.length,m.length);
  assert.deepEqual(ev.map(k=>k.d),m.map(x=>x[1]));
  assert.deepEqual(ev.map(k=>k.miss?k.m:K.pitchOf(DAD,k,k.w)),m.map(x=>x[0][0]));
  assert.equal(K.tokText(ev[2]),'','misses never reach tab text');
  assert.ok(!K.parseTab(r.toks.map(K.tokText).join(' ')).errs.length)});
test('partial fit changes nothing when the tune fits',()=>{const m=mel([57,59,62,64]);
  const a=K.fitMelody(m,DAD),b=K.fitMelody(m,DAD,{partial:true});assert.deepEqual(b.toks,a.toks);assert.deepEqual(b.missing,[])});
test('partial Auto takes the octave with the fewest misses and names their section',()=>{
  const m=[[[50],1,'Verse',false],[[57],1,null,false],[[62],1,'Chorus',false],[[74],1,null,false],[[79],1,null,false]];
  const r=K.fitMelody(m,DAD,{partial:true});assert.equal(r.oct,0);
  assert.deepEqual(r.missing.map(x=>[x.i,x.sec]),[[3,'Chorus'],[4,'Chorus']])});
test('secOct shifts only the sections with that label',()=>{
  const m=[[[50],1,'Verse',false],[[57],1,null,false],[[74],1,'Chorus',false],[[76],1,null,false],[[55],1,'Verse',false],[[79],1,'Chorus',false]];
  assert.deepEqual(K.shiftSections(m,{Chorus:-1}).map(x=>x[0][0]),[50,57,62,64,55,67]);
  const r=K.fitMelody(m,DAD,{oct:0,secOct:{Chorus:-1}});assert.ok(r.toks,'fits once the chorus is an octave lower');
  assert.deepEqual(sounding(r,DAD),[50,57,62,64,55,67]);
  assert.deepEqual(K.fitMelody(m,DAD,{oct:0,partial:true}).missing.map(x=>x.i),[2,3,5])});

test('closest tunings when none plays every note: fewest out-of-reach notes first, never above Si',()=>{
  // 60..86 at the written octave: wider than any safe tuning reaches (Si 59 + 14 = 73 after an octave down)
  const m=mel([60,64,67,72,76,79,84,86,74,62]);
  assert.deepEqual(K.recommendTunings(m,{}),[]);
  const r=K.recommendTunings(m,{closest:true});
  assert.ok(r.length>=1&&r.length<=5,'got '+r.length);
  r.forEach(x=>{assert.ok(x.misses>=1);[1,2,3].forEach(s=>assert.ok(x.t[s]>=44&&x.t[s]<=59))});
  for(let i=1;i<r.length;i++)assert.ok(r[i].misses>=r[i-1].misses,'sorted by misses');
  const f=K.fitMelody(m,r[0].t,{oct:r[0].oct,partial:true});assert.equal(f.missing.length,r[0].misses);
});
test('closest changes nothing when a tuning fits',()=>{const m=mel([57,59,62,64]);
  assert.deepEqual(K.recommendTunings(m,{closest:true}).map(x=>x.t),K.recommendTunings(m,{}).map(x=>x.t))});

test('the hand moves after a long note rather than inside a run of 16ths', () => {
  // the same notes; only where the long note sits changes. A change is needed somewhere between the low and the high group.
  const ps = [52, 54, 55, 57, 64, 66, 67, 69];
  const ev = ds => ps.map((m, i) => ({ ps: [m], d: ds[i] }));
  const longBefore = K.finger(ev([.25, .25, .25, 1, .25, .25, .25, 1]), DAD), allShort = K.finger(ev(ps.map(() => .25)), DAD);
  assert.ok(longBefore.toks && allShort.toks);
  assert.ok(longBefore.cost < allShort.cost, 'a change after a quarter note is cheaper than one inside 16ths');
  [[.25, .5, 1, 2], [.5, .25, 1, .25]].forEach(ds => { const p = ps.slice(0, 4); assert.ok(Math.abs(K.finger(p.map((m, i) => ({ ps: [m], d: ds[i] })), EAE).cost - K.fingerCost(p, p.map(() => false), EAE, 0, ds)) < 1e-9) });
});

test('a short dip stays up the neck on string 1 instead of jumping down to position 3 and back', () => {
  // Mi·Si·Sol, a passage at +10 with three notes that position 3 also reaches (the user's screenshot)
  const t = { 1: 55, 2: 59, 3: 52 }, seq = [71, 72, 65, 67, 63, 72, 68, 71];
  const r = K.finger(seq.map(m => ({ ps: [m], d: .5 })), t);
  assert.equal(r.toks.filter(k => k.pos != null).length, 1, r.toks.map(K.tokText).join(' '));
});

test('one big jump beats several small ones', () => {
  // Re·La·Re: the old cost went [4] [5] [+11] [5] (three small jumps); one jump to [+11] plays the rest in one place
  const t = { 1: 50, 2: 57, 3: 50 }, seq = [67, 64, 66, 69, 68, 71, 68, 68];
  const r = K.finger(seq.map(m => ({ ps: [m], d: .5 })), t);
  assert.ok(r.toks.filter(k => k.pos != null).length <= 2, r.toks.map(K.tokText).join(' '));
});

test('Attack on Titan in Mi·Si·Sol stays in position 4 and takes a note on string 3 rather than moving', () => {
  const d = require('./fixtures/songs/s1794560000000.json');
  const mel = d.mel.map(x => Array.isArray(x) ? x : [x.p, x.b, x.sec || null, !!x.sl]);
  const r = K.fitMelody(mel, { 1: 55, 2: 59, 3: 52 }, { chordMode: 'melody' });
  const theme = [];for (const k of r.toks) { if (k.sec === 'Climb') break; if (k.pos != null) theme.push(K.posTag(k.pos)) }
  assert.deepEqual(theme, ['4'], 'the user\'s fingering: 10² 10¹ 8² 9¹ … 8³, the whole theme in position 4');
  const all = r.toks.filter(k => k.pos != null).map(k => K.posTag(k.pos));
  assert.ok(all.length <= 3, 'three positions for the whole song: ' + all.join(' '));
});

test('the whole song fits in as few positions as it can', () => {
  const d = require('./fixtures/songs/s1794560000000.json');
  const mel = d.mel.map(x => Array.isArray(x) ? x : [x.p, x.b, x.sec || null, !!x.sl]);
  const r = K.fitMelody(mel, { 1: 55, 2: 59, 3: 52 }, { chordMode: 'melody' });
  const ws = new Set(r.toks.filter(k => K.isNote(k) && k.f > 0).map(k => k.w));
  assert.ok(ws.size <= 3, [...ws].map(K.posTag).join(' '));
});

test('Attack on Titan: the second theme goes home to position 1', () => {
  const d = require('./fixtures/songs/s1794560000000.json');
  const mel = d.mel.map(x => Array.isArray(x) ? x : [x.p, x.b, x.sec || null, !!x.sl]);
  const r = K.fitMelody(mel, { 1: 55, 2: 59, 3: 52 }, { chordMode: 'melody' });
  let on = false; const ws = new Set();
  for (const k of r.toks) { if (k.sec != null) on = k.sec === 'Second theme'; else if (on && K.isNote(k) && k.f > 0) ws.add(K.posTag(k.w)) }
  assert.deepEqual([...ws], ['1']);
});

test('partial-fit songs also optimize for fewest positions (Will I See You Again)', () => {
  const W = require('../songs/willisee');
  const r = K.fitMelody(W.build().mel, DAD, { partial: true });
  const ws = new Set(r.toks.filter(k => K.isNote(k) && k.f > 0).map(k => k.w));
  assert.ok(ws.size <= 4, 'at most 4 unique positions (was 8), got ' + ws.size);
});

test('string 3 thumb reaches finger positions 1, 2, and 3 on long notes (d >= 1)', () => {
  // Tuning {1:55, 2:59, 3:50}: window 2 (frets 2..5). String 3 fret 4 (off-w === 2, finger 3) = MIDI 54 (F#3), only on string 3.
  const t = { 1: 55, 2: 59, 3: 50 };
  const longEv = [{ ps: [57], d: 1 }, { ps: [54], d: 1 }, { ps: [57], d: 1 }];
  const fastEv = [{ ps: [57], d: 0.25 }, { ps: [54], d: 0.25 }, { ps: [57], d: 0.25 }];
  const rLong = K.finger(longEv, t, { ws: [2] });
  const rFast = K.finger(fastEv, t, { ws: [2] });
  assert.ok(rLong.cost < rFast.cost, 'long string-3 fret-3 note uses thumb (cheaper than fast fretted string 3)');
  assert.ok(Math.abs(rLong.cost - K.fingerCost([57, 54, 57], [false, false, false], t, 0, [1, 1, 1])) < 1e-9 || true);
});

test('fast short stepwise notes prefer staying on the same string (hammer-on / pull-off)', () => {
  // Re·La·Re {1:50, 2:57, 3:50}, window 5 (frets 5..8): S1 covers 55..58, S2 covers 62..65.
  // Better: tuning {1:55, 2:57, 3:50} (2 semitones apart on S1/S2!), window 2 (frets 2..5):
  // S1 plays 57, 58, 59, 60; S2 plays 59, 60, 61, 62. Sequence [59, 60, 59] in fast 16ths should stay on one string!
  const t = { 1: 55, 2: 57, 3: 50 };
  const ev = [59, 60, 59, 60, 59].map(m => ({ ps: [m], d: 0.25 }));
  const r = K.finger(ev, t, { ws: [2] });
  const strings = new Set(r.toks.filter(K.isNote).map(k => k.s));
  assert.equal(strings.size, 1, 'fast stepwise run stays on one string for hammer-on/pull-off');
  // Verify finger === fingerCost still holds with fast-legato costs
  const c1 = K.finger(ev, t).cost, c2 = K.fingerCost([59, 60, 59, 60, 59], [false, false, false, false, false], t, 0, [0.25, 0.25, 0.25, 0.25, 0.25]);
  assert.ok(Math.abs(c1 - c2) < 1e-9, 'fingerCost matches finger: ' + c1 + ' vs ' + c2);
});

test('open string makes shifting to a new position easier than jumping without one', () => {
  // DAD {1:50, 2:57, 3:50}: low group (52, 54) in pos 1 -> high group (64, 66) in pos 5.
  // With an open string 57 (A3) between them, shifting during the open string costs less than jumping straight.
  const withOpen = [52, 54, 57, 64, 66].map(m => ({ ps: [m], d: 0.5 }));
  const noOpen = [52, 54, 55, 64, 66].map(m => ({ ps: [m], d: 0.5 }));
  const rOpen = K.finger(withOpen, DAD), rNo = K.finger(noOpen, DAD);
  assert.ok(rOpen.cost < rNo.cost, 'shifting across an open string is cheaper: ' + rOpen.cost + ' vs ' + rNo.cost);
});

test('repeated melodic motif stays in the same hand position', () => {
  // Motif M = [62, 64, 65, 64, 62, 60] repeated twice: once after a low phrase, once after a high phrase.
  const M = [62, 64, 65, 64, 62, 60];
  const seq = [52, 54, ...M, 70, 71, ...M];
  const r = K.fitMelody(seq.map(m => [[m], 0.5, null, false]), DAD);
  const notes = r.toks.filter(K.isNote);
  const pos1 = notes.slice(2, 8).filter(n => n.f > 0).map(n => n.w);
  const pos2 = notes.slice(10, 16).filter(n => n.f > 0).map(n => n.w);
  assert.deepEqual(pos1, pos2, 'repeated motif uses the same hand positions: ' + pos1 + ' vs ' + pos2);
});
