// chords in the tab: every chord note is tried as written, then an octave off; what has no string is left out
const assert=require('assert');const K=require('../melody.js');
const t={1:52,2:57,3:50}; // Mi · La · Re
const fit=mel=>K.fitMelody(mel,t,{chordMode:'together'});
const notes=r=>r.toks.filter(x=>K.isNote?K.isNote(x):x.s!=null).map(x=>[x,...(x.extra||[])].length);
// a plain triad that fits: all three notes
{const r=fit([[[69,64,62],1]]);assert.ok(r.toks,'fits');assert.strictEqual(notes(r)[0],3)}
// a chord note far out of reach is played an octave closer instead of dropped
{const r=fit([[[69,64+24],1]]);const k=r.toks.find(x=>x.s!=null);assert.ok(k.extra&&k.extra.length===1,'octave-shifted extra')}
// two notes of the same name never take two strings
{const r=fit([[[69,57],1]]);const k=r.toks.find(x=>x.s!=null);assert.ok(!k.extra||!k.extra.length,'same note name once')}
console.log('chord-extras ok');
