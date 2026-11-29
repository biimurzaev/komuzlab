// "Attack" (piano sheet), right hand. 4/4, quarter = 150. Bars 1-11 in F (one flat), bars 12-19 in C.
const SECTIONS={
 'Theme':[
  'D5 .5|D5 .5|F5 .5|E5 1|C5 .5|C5 .5|D5 .5~',
  'D5 .5|D5 .5|F5 .5|E5 1|C5 1.5',
  'A5 1|F5 .5|G5 1|E5 1|F5 .5~',
  'F5 .5|D5 1|E5 1|C5 1.5',
  'A5 1|F5 .5|G5 1|E5 1|F5 .5~',
  'F5 .5|E5 1|D5 1|C5 1.5'],
 'Climb':[
  'C6 1|Ab5 .5|Bb5 1|G5 1|Ab5 .5~',
  'Ab5 .5|F5 1|G5 1|Eb5 1.5',
  'C6 1|Ab5 .5|Bb5 1|G5 1|Ab5 .5~',
  'Ab5 .5|G5 1|F5 1|E5 1.5',
  'B3 .5|D4 .5|F4 .5|Ab4 .5|G4 .5|B4 .5|D5 .5|E5 .5'],
 'Second theme':[
  'A4 1|C5 .5|D5 1|B4 1|C5 .5~',
  'C5 .5|A4 1|B4 1|G4 1.5',
  'E5 1|C5 .5|D5 1|B4 1|C5 .5~',
  'C5 .5|B4 1|A4 1|G4 1.5',
  'E5 1|C5 .5|D5 1|B4 1|C5 .5~',
  'C5 .5|A4 1|B4 1|G4 1.5',
  'E5 1|C5 .5|D5 1|B4 1|C5 .5~',
  'C5 .5|A4 1|B4 1|G4 1.5'],
 // page 2 (bars 20-27): the second theme again, opening with a C5+E5 double stop
 'Refrain':[
  'C5+E5 1|C5 .5|D5 1|B4 1|C5 .5~',
  'C5 .5|A4 1|B4 1|G4 1.5',
  'E5 1|C5 .5|D5 1|B4 1|C5 .5~',
  'C5 .5|A4 1|B4 1|G4 1.5',
  'C5+E5 1|C5 .5|D5 1|B4 1|C5 .5~',
  'C5 .5|A4 1|B4 1|G4 1.5',
  'E5 1|C5 .5|D5 1|B4 1|C5 .5~',
  'C5 .5|B4 1|A4 1|G4 1.5'],
 // bars 28-35, no key signature
 'Bridge':[
  'A4 1.5|A4 .5|A4 .5|A4 .5|B4 .5|C5 .5',
  'B4 .5|A4 .5|G4 2|E4 .5|E4 .5',
  'A4 1|E4 .5|A4 .5|B4 1|E4 .5|B4 .5',
  'C5 1|E4 .5|C#5 .5|C#5 1.5|D5 .5',
  'D5 .5|D5 .5|D5 .5|A4 1|D5 1|C5 .5~',
  'C5 .5|C5 .5|C5 .5|G4 1|C5 1|D5 .5~',
  'D5 .5|D5 .5|D5 .5|D5 .5|Bb4 1|D5 1',
  'D5 1.5|C#5 1|C#5 1.5'],
 // bars 36-44, back in F (one flat), ending on a D minor chord
 'Return':[
  'D5 .5|D5 .5|F5 .5|E5 1|C5 1|D5 .5~',
  'D5 .5|D5 .5|F5 .5|E5 1|C5 1.5',
  'D5 .5|D5 .5|F5 .5|E5 1|D5 .5|C5 .5|D5 .5~',
  'D5 .5|C5 1|A4 1|C5 1.5',
  'D5 .5|D5 .5|F5 .5|E5 1|C5 1|D5 .5~',
  'D5 .5|D5 .5|F5 .5|E5 1|C5 1.5',
  'D5 .5|D5 .5|F5 .5|E5 1|D5 .5|C5 .5|C5 .5',
  'Eb5 .5|A5 1|G5 1|A5 1.5',
  'D5+F5+A5 4']};
const STEP={C:0,D:2,E:4,F:5,G:7,A:9,B:11};
const midi=p=>{const m=/^([A-G])(#|b)?(\d)$/.exec(p);if(!m)throw new Error('bad pitch '+p);return 12*(+m[3]+1)+STEP[m[1]]+(m[2]==='#'?1:m[2]==='b'?-1:0)};
// a note ending in ~ is tied into the next one: they sound as one longer note
function build(names){const mel=[];let tie=false;
  for(const name of names){let first=true;
    for(const bar of SECTIONS[name])for(const s of bar.split('|')){const [p,b]=s.trim().split(/\s+/),t=b.endsWith('~'),beats=parseFloat(b),ps=p.split('+').map(midi).sort((x,y)=>y-x),m=ps[0]; // a chord: pitches joined with +
      if(tie&&mel.length&&mel[mel.length-1][0][0]===m)mel[mel.length-1][1]+=beats;else{mel.push([ps,beats,first?name:null,false]);first=false}
      tie=t}}
  return {mel};}
module.exports={SECTIONS,build};
