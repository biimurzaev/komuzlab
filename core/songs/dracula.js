// Dracula (easy piano arrangement), right hand, hand-transcribed from the user's sheets. Key G (1 sharp), 4/4, tempo 120.
// Each event: "pitch[+pitch...] beats". Chord tones listed; the highest is the melody.
const SECTIONS={
 Intro:[
  'F#4 .5|D#4 .5|F#4 .5|G4 .5|A4 2',
  'B4 .5|A4 .5|G4 .5|F#4 .5|D4 .5|E4 1.5',
  'F#4 .5|D#4 .5|F#4 .5|G4 .5|A4 2',
  'B4 .5|A4 .5|G4 .5|F#4 .5|D4 .5|E4 3.5',            // fermata: "very long pause", held 2 extra beats
  'D4+F#4+B4 4',
  'E4+G4+C5 4',
  'D4+F#4+B4 3|D4+F#4+A4 1',
  'E4+G4+C5 4',
  'D#4+F#4+B4 4',
  'E4+G4+C5 4',
  'F#4+A4+D#5 3|F#4+A4+D#5 1',
  'G4+B4+E5 3|r .5|B3 .5'],
 Verse:[
  'E4 .5|E4 .5|E4 .5|G4 .5|A4 .5|A4 .5|F#4 .5|F#4 .5',
  'E4 .5|E4 .5|E4 .5|F#4 .5|E4 1|r .5|B3 .5',
  'E4 .5|E4 .5|E4 .5|G4 .5|A4 .5|A4 .5|F#4 .5|F#4 .5',
  'E4 .5|E4 .5|E4 .5|F#4 .5|E4 1|r .5|B3 .5',
  'E4 .5|E4 .5|E4 .5|G4 .5|A4 .5|A4 .5|F#4 .5|F#4 .5',
  'E4 .5|E4 .5|E4 .5|F#4 .5|E4 2',
  'G4+D5 .5|C5 .5|B4 .5|B4 .5|B4 .5|G4 .5|G4 .5|G4 .5',
  'F#4 1|E4 1|F#4 1|B4 1'],
 Refrain:[
  'F#4+B4+D5 1|F#5 .5|G5 .5|F#5 .5|D5 .5|D5 .5|B4 .5',
  'G4+C5 .5|D5 .5|E5 3',
  'F#4+B4+D5 1|F#5 .5|G5 .5|F#5 .5|D5 .5|D5 .5|B4 .5',
  'G4+C5 .5|D5 .5|E5 2|D5 1',
  'F#4+B4+D5 1|F#5 .5|G5 .5|F#5 .5|D5 .5|D5 .5|B4 .5',
  'G4+C5 .5|D5 .5|E5 2.5|B4 .5',
  'A4+B4+D#5 .5|E5 .5|F#5 2.5|B4 .5',
  'B4+E5 .5|F#5 .5|G5 2.5|B4 .5'],
 Chorus:[
  'E4+G4+B4 1|A4 .75|G4 .25|D4+F#4 1|D4+G4 1',
  'F#4 .5|D4 .5|C4+E4 1|E4 .5|F#4 .5|G4 .5|A4 .5',
  'E4+G4+B4 1|A4 .75|G4 .25|D4+F#4 1|D4+G4 1',
  'F#4 .5|D4 .5|C4+E4 1|E4 .5|F#4 .5|G4 .5|A4 .5',
  'E4+G4+B4 1|A4 .75|G4 .25|F#4+D5 1|D4+A4 1',
  'A4 .5|G4 .5|D4+F#4+A4 1|A4 .5|B4 .5|E4 .5|F#4 .5',
  'E4+G4+B4 1|A4 .75|G4 .25|D4+F#4 1|G4 1',
  'F#4 .5|D4 .5|C4+E4 1|E4 .5|F#4 .5|G4 .5|A4 .5',
  'F#4 .5|D4 .5|C4+E4 3']};
const STEP={C:0,D:2,E:4,F:5,G:7,A:9,B:11};
const midi=p=>{const m=/^([A-G])(#|b)?(\d)$/.exec(p);if(!m)throw new Error('bad pitch '+p);return 12*(+m[3]+1)+STEP[m[1]]+(m[2]==='#'?1:m[2]==='b'?-1:0)};
/* -> {bars:{section:[[events]]}, mel:[[ps[],beats,sec,false]]} ; rests become null events (merged into the previous note by the app) */
function build(names){
  const mel=[],bars={};
  for(const name of names){bars[name]=[];let first=true;
    for(const bar of SECTIONS[name]){const evs=bar.split('|').map(s=>{const [p,b]=s.trim().split(/\s+/);return {ps:p==='r'?null:p.split('+').map(midi).sort((a,b)=>b-a),b:+b}});
      bars[name].push(evs);
      for(const e of evs){if(!e.ps){if(mel.length)mel[mel.length-1][1]+=e.b;continue}mel.push([e.ps,e.b,first?name:null,false]);first=false}}}
  return {bars,mel};
}
module.exports={SECTIONS,build};
