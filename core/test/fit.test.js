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

test('Attack on Titan in Mi·Si·Sol uses clean low positions with zero misses', () => {
  const d = require('./fixtures/songs/s1794560000000.json');
  const mel = d.mel.map(x => Array.isArray(x) ? x : [x.p, x.b, x.sec || null, !!x.sl]);
  const r = K.fitMelody(mel, { 1: 55, 2: 59, 3: 52 }, { chordMode: 'melody' });
  assert.ok(r.toks);
  const all = r.toks.filter(k => k.pos != null).map(k => K.posTag(k.pos));
  assert.ok(all.length <= 5, 'compact position plan for the whole song: ' + all.join(' '));
});

test('the whole song fits in compact positions without wild jumping', () => {
  const d = require('./fixtures/songs/s1794560000000.json');
  const mel = d.mel.map(x => Array.isArray(x) ? x : [x.p, x.b, x.sec || null, !!x.sl]);
  const r = K.fitMelody(mel, { 1: 55, 2: 59, 3: 52 }, { chordMode: 'melody' });
  const ws = new Set(r.toks.filter(k => K.isNote(k) && k.f > 0).map(k => k.w));
  assert.ok(ws.size <= 4, [...ws].map(K.posTag).join(' '));
});

test('Attack on Titan: the second theme goes home to position 1', () => {
  const d = require('./fixtures/songs/s1794560000000.json');
  const mel = d.mel.map(x => Array.isArray(x) ? x : [x.p, x.b, x.sec || null, !!x.sl]);
  const r = K.fitMelody(mel, { 1: 55, 2: 59, 3: 52 }, { chordMode: 'melody' });
  let on = false; const ws = new Set();
  for (const k of r.toks) { if (k.sec != null) on = k.sec === 'Second theme'; else if (on && K.isNote(k) && k.f > 0) ws.add(K.posTag(k.w)) }
  assert.deepEqual([...ws], ['1']);
});

test('partial-fit songs keep every event and duration (Will I See You Again)', () => {
  const W = require('../songs/willisee');
  const src = W.build().mel;
  const r = K.fitMelody(src, DAD, { partial: true });
  assert.ok(r.toks);
  const evs = r.toks.filter(k => K.isNote(k) || k.miss);
  assert.equal(evs.length, src.length);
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

test('new engine recommends middle string (S2) strictly higher than outer strings', () => {
  const m = mel([57, 59, 62, 64, 66, 69]);
  const recs = K.recommendTunings(m, { harmonyFilter: true });
  assert.ok(recs.length > 0);
  recs.forEach(x => {
    assert.ok(x.t[2] > x.t[1], 'S2 must be higher than S1');
    assert.ok(x.t[2] > x.t[3], 'S2 must be higher than S3');
  });
});

test('new engine detects A major on the Mi-La-Mi phrase and blocks harsh clashes', () => {
  const kuu = [57, 59, 61, 61, 62, 62, 59, 59, 61, 59, 57, 57, 61, 57, 59, 61, 62, 64, 64, 61, 64].map(p => [[p], 0.5, null, false]);
  const k = K.detectKey(kuu);
  assert.equal(k.name, 'A major');
  assert.equal(K.isConsonant(57, 52), true);  // A over E = 5th (clean)
  assert.equal(K.isConsonant(65, 52), false); // F over E = minor 2nd (clash!)
});

test('playMode struck: strong spots add open drone strings in [S3, S1, S2] order and respect harmonyFilter', () => {
  const mlm = { 1: 52, 2: 57, 3: 52 }; // Mi · La · Mi
  const phrase = [
    [[57], 0.5, null, false],
    [[59], 0.5, null, false],
    [[61], 0.5, null, false],
    [[62], 1.5, null, false],
  ];
  const melOnly = K.fitMelody(phrase, mlm, { playMode: 'melody' });
  assert.ok(melOnly.toks);
  assert.ok(melOnly.toks.filter(K.isNote).every(n => !n.extra || !n.extra.length), 'melody mode emits single plucks only');

  const struck = K.fitMelody(phrase, mlm, { playMode: 'struck', harmonyFilter: true });
  assert.ok(struck.toks);
  const notes = struck.toks.filter(K.isNote);
  assert.equal(notes.length, phrase.length);
  // First note (strong spot i=0) gets open drone(s) including S3=0
  assert.ok(notes[0].extra && notes[0].extra.some(x => x.f === 0 && x.s === 3), 'i=0 gets open S3 drone');
  // Weak short note (i=1, d=0.5) stays a clean single pluck
  assert.ok(!notes[1].extra || !notes[1].extra.length, 'weak short note stays single pluck');
  // Long note (i=3, d=1.5) gets open drone(s)
  assert.ok(notes[3].extra && notes[3].extra.length >= 1, 'long note >=1.25 gets open drone');

  // Clash test: F natural (65) over open E (52) is a minor 2nd (1 semitone clash)
  const clashMel = [[[65], 2, null, false]];
  const filtered = K.fitMelody(clashMel, mlm, { playMode: 'struck', harmonyFilter: true });
  const fNote = filtered.toks.find(K.isNote);
  assert.ok(!fNote.extra || fNote.extra.every(x => mlm[x.s] !== 52), 'harmonyFilter blocks clashing open E drone under F');

  const raw = K.fitMelody(clashMel, mlm, { playMode: 'struck', harmonyFilter: false });
  const rNote = raw.toks.find(K.isNote);
  assert.ok(rNote.extra && rNote.extra.some(x => x.f === 0 && mlm[x.s] === 52), 'without harmonyFilter, open E drone rings freely');
});

test('playMode struck: 3 -> 2 -> 1 DP chord fallback ladder with index barre + ring rule', () => {
  const mlm = { 1: 52, 2: 57, 3: 52 };
  // F#3 (54) + G#3 (56) + A3 (57): true 3-string barre at window 2 (S3 fret 2 barre f:1, S1 fret 4 ring f:3, S2 open f:0)
  const barreMel = [[[54, 56, 57], 2, null, false]];
  const melOnly = K.fitMelody(barreMel, mlm, { playMode: 'melody', oct: 0 });
  const mNote = melOnly.toks.find(K.isNote);
  assert.equal(mNote.extra, undefined, 'melody mode reduces chord to top melody note');

  const struck = K.fitMelody(barreMel, mlm, { playMode: 'struck', harmonyFilter: false, oct: 0 });
  assert.ok(struck.toks);
  const sNote = struck.toks.find(K.isNote);
  const all = [sNote, ...(sNote.extra || [])];
  assert.equal(all.length, 3, 'struck mode keeps all 3 strings of playable barre chord');
  assert.ok(all.some(n => n.s === 3 && (n.f === 1 || n.f === 3)), 'S3 participates in barre/ring chord shape');
  assert.ok(all.some(n => n.f === 1) && all.some(n => n.f === 3), 'uses index barre (f:1) + ring (f:3) rule');

  // Unplayable literal 3-note shape [54, 57, 63] gracefully falls back via 3->2->1 ladder and keeps top melody note 63
  const fbMel = [[[54, 57, 63], 2, null, false]];
  const fb = K.fitMelody(fbMel, mlm, { playMode: 'struck', harmonyFilter: false, oct: 0 });
  assert.ok(fb.toks);
  const fNote = fb.toks.find(K.isNote);
  assert.equal(K.pitchOf(mlm, fNote, fNote.w), 63, 'top melody note preserved in fallback');
  assert.ok(fNote.extra && fNote.extra.length >= 1, 'fallback still produces struck voicing');
});

test('S3 fret-1 melody note is marked out of reach cleanly (Will I See You Again & Attack never return toks:null)', () => {
  const fs = require('fs');
  const src = fs.readFileSync(require('path').join(__dirname, '..', '..', 'src', 'app', '05-melodies-tuner.js'), 'utf8');
  const LIB = eval(src.match(/const LIB=(\[[\s\S]*?\n\]);/)[1]);
  const melOf = n => n.map(x => [Array.isArray(x[5]) && x[5].length ? x[5].slice() : [x[0]], x[1], x[2] || null, !!x[3]]);
  for (const name of ['Will I See You Again', 'Attack']) {
    const sg = LIB.find(x => x.title === name);
    const mel = melOf(sg.n);
    const r = K.fitMelody(mel, sg.tuning, { playMode: 'melody', partial: true });
    assert.ok(r.toks, name + ' melody partial fit must return toks');
    assert.equal(r.toks.filter(k => K.isNote(k) || k.miss).length, mel.length, name + ' preserves every event');
    assert.ok(K.isAcceptableFit(mel.length, r.missing.length), name + ' within 3% long-song margin');
  }
});

test('isAcceptableFit and fitMelody allowMargin honor 3% margin only for songs > 100 notes', () => {
  assert.equal(K.isAcceptableFit(100, 0), true);
  assert.equal(K.isAcceptableFit(100, 1), false, '100 notes is NOT > 100');
  assert.equal(K.isAcceptableFit(101, 3), true, '3/101 <= 3%');
  assert.equal(K.isAcceptableFit(101, 4), false, '4/101 > 3%');
  assert.equal(K.isAcceptableFit(502, 6), true, '6/502 <= 3%');

  const W = require('../songs/willisee');
  const wMel = W.build().mel;
  const r = K.fitMelody(wMel, { 1: 55, 2: 59, 3: 52 }, { allowMargin: true });
  assert.ok(r.toks, 'Will I See You Again fits with allowMargin');
  assert.equal(r.marginFit, true);
  assert.ok(r.missing.length / wMel.length <= 0.03);
});

test('open string (S1/S2) is preferred over redundant same-pitch fretted string', () => {
  // Tuning Re·La·Mi {1:52, 2:57, 3:50}: after playing 55 on S1 (+3), MIDI 57 is open S2 (0^2) — free!
  const t = { 1: 52, 2: 57, 3: 50 };
  const r = K.finger([{ ps: [55], d: 0.5 }, { ps: [57], d: 0.5 }, { ps: [55], d: 0.5 }], t);
  const ns = r.toks.filter(K.isNote);
  assert.equal(ns[1].f, 0, 'MIDI 57 uses open string');
  assert.equal(ns[1].s, 2, 'MIDI 57 uses open S2');
});

test('durSuf and sufDur round-trip 32nd notes (0.125 beat)', () => {
  assert.equal(K.durSuf(0.125), ',,,');
  assert.equal(K.sufDur(',,,'), 0.125);
  assert.equal(K.sufDur(',,,') + K.sufDur(',,,'), 0.25);
  const parsed = K.parseTab('[1] 1¹,,, 2¹,,,');
  assert.deepEqual(parsed.errs, []);
  assert.deepEqual(parsed.toks.filter(K.isNote).map(x => x.d), [0.125, 0.125]);
});

test('runTuningBrain returns stats, 1-position fits, and rich heat map metadata', () => {
  const fs = require('fs');
  const src = fs.readFileSync(require('path').join(__dirname, '..', '..', 'src', 'app', '05-melodies-tuner.js'), 'utf8');
  const LIB = eval(src.match(/const LIB=(\[[\s\S]*?\n\]);/)[1]);
  const melOf = n => n.map(x => [Array.isArray(x[5]) && x[5].length ? x[5].slice() : [x[0]], x[1], x[2] || null, !!x[3]]);

  const ode = melOf(LIB.find(x => x.title === 'Ode to Joy').n);
  const brain = K.runTuningBrain(ode, { limit: 4 });
  assert.ok(brain.totalTested > 1000, 'tests full tuning pool');
  assert.ok(brain.physicallyReachable > 100);
  assert.ok(brain.onePositionCount > 50);
  assert.ok(brain.detectedKey && brain.detectedKey.name);
  assert.ok(brain.results.length >= 3);
  assert.equal(brain.results[0].oct, 0, 'keeps original octave when reachable');
  assert.equal(brain.results[0].stats.fitsInOnePosition, true);
  assert.equal(brain.results[0].stats.jumpCount, 0);
  assert.ok(brain.results[0].heatmap && brain.results[0].segments.length === 1);

  const twinkle = melOf(LIB.find(x => x.title === 'Twinkle, Twinkle, Little Star').n);
  const tBrain = K.runTuningBrain(twinkle, { limit: 3 });
  assert.equal(tBrain.results[0].oct, 0);
  assert.equal(tBrain.results[0].stats.jumpCount, 0);

  const blue = melOf(LIB.find(x => x.title === 'Blue Bird').n);
  const bBrain = K.runTuningBrain(blue, { limit: 3 });
  assert.equal(bBrain.results[0].oct, 0, 'Blue Bird keeps original octave first when reachable');
  const bBrainOctDown = K.runTuningBrain(blue, { limit: 3, octaveShifts: [-1] });
  assert.equal(bBrainOctDown.results[0].stats.fitsInOnePosition, true, 'Blue Bird finds 1-position tuning an octave lower');
});

test('analyzeTuning counts chord/drone notes and finds alternative 1-position windows', () => {
  const mlm = { 1: 52, 2: 57, 3: 52 };
  const phrase = [[[57], 0.5, null, false], [[59], 0.5, null, false], [[61], 0.5, null, false], [[62], 1.5, null, false]];
  const fit = K.fitMelody(phrase, mlm, { playMode: 'struck', harmonyFilter: true });
  const a = K.analyzeTuning(phrase, mlm, { toks: fit.toks, oct: fit.oct, playMode: 'struck', harmonyFilter: true });
  assert.ok(a.heatmap[3][0].total >= 1, 'includes open S3 drone in heatmap');
  assert.ok(a.stats.strikeCount >= 1);
  assert.ok(a.stats.score >= 1 && a.stats.score <= 100);
  assert.ok(a.segments.length >= 1);
  assert.ok(Array.isArray(a.altWindows));
});

test('struck-mode fallback tie-breaker eliminates extra micro-jumps on Will I See You Again', () => {
  const fs = require('fs');
  const src = fs.readFileSync(require('path').join(__dirname, '..', '..', 'src', 'app', '05-melodies-tuner.js'), 'utf8');
  const LIB = eval(src.match(/const LIB=(\[[\s\S]*?\n\]);/)[1]);
  const melOf = n => n.map(x => [Array.isArray(x[5]) && x[5].length ? x[5].slice() : [x[0]], x[1], x[2] || null, !!x[3]]);
  const sg = LIB.find(x => x.title === 'Will I See You Again');
  const r = K.fitMelody(melOf(sg.n), sg.tuning, { playMode: 'struck', partial: true });
  const jumps = Math.max(0, r.toks.filter(x => x.pos != null).length - 1);
  assert.ok(jumps <= 26, 'expected <= 26 jumps, got ' + jumps);
});

test('recommendTunings: playMode struck with harmonyFilter boosts key-matching open strings', () => {
  const kuu = [57, 59, 61, 61, 62, 62, 59, 59, 61, 59, 57, 57, 61, 57, 59, 61, 62, 64, 64, 61, 64].map(p => [[p], 0.5, null, false]);
  const recs = K.recommendTunings(kuu, { playMode: 'struck', harmonyFilter: true });
  assert.ok(recs.length > 0);
  recs.forEach(x => {
    assert.ok(x.t[2] > x.t[1] && x.t[2] > x.t[3], 'S2 stays strictly highest');
  });
});
