// writes MusicXML (melody only) for the Dracula sections, transcribed by hand from the user's sheet
const fs=require('fs');
const S={
 'Dracula Verse':[
  'E4 .5|E4 .5|E4 .5|G4 .5|A4 .5|A4 .5|F#4 .5|F#4 .5',
  'E4 .5|E4 .5|E4 .5|F#4 .5|E4 1|r .5|B3 .5',
  'E4 .5|E4 .5|E4 .5|G4 .5|A4 .5|A4 .5|F#4 .5|F#4 .5',
  'E4 .5|E4 .5|E4 .5|F#4 .5|E4 1|r .5|B3 .5',
  'E4 .5|E4 .5|E4 .5|G4 .5|A4 .5|A4 .5|F#4 .5|F#4 .5',
  'E4 .5|E4 .5|E4 .5|F#4 .5|E4 2',
  'D5 .5|C5 .5|B4 .5|B4 .5|B4 .5|G4 .5|G4 .5|G4 .5',
  'F#4 1|E4 1|F#4 1|B4 1'],
 'Dracula Refrain':[
  'D5 1|F#5 .5|G5 .5|F#5 .5|D5 .5|D5 .5|B4 .5',
  'C5 .5|D5 .5|E5 3',
  'D5 1|F#5 .5|G5 .5|F#5 .5|D5 .5|D5 .5|B4 .5',
  'C5 .5|D5 .5|E5 2|D5 1',
  'D5 1|F#5 .5|G5 .5|F#5 .5|D5 .5|D5 .5|B4 .5',
  'C5 .5|D5 .5|E5 2.5|B4 .5',
  'D#5 .5|E5 .5|F#5 2.5|B4 .5',
  'E5 .5|F#5 .5|G5 2.5|B4 .5'],
 'Dracula Chorus':[
  'B4 1|A4 .75|G4 .25|F#4 1|G4 1',
  'F#4 .5|D4 .5|E4 1|E4 .5|F#4 .5|G4 .5|A4 .5',
  'B4 1|A4 .75|G4 .25|F#4 1|G4 1',
  'F#4 .5|D4 .5|E4 1|E4 .5|F#4 .5|G4 .5|A4 .5',
  'B4 1|A4 .75|G4 .25|D5 1|A4 1',
  'A4 .5|G4 .5|A4 1|A4 .5|B4 .5|E4 .5|F#4 .5',
  'B4 1|A4 .75|G4 .25|F#4 1|G4 1',
  'F#4 .5|D4 .5|E4 1|E4 .5|F#4 .5|G4 .5|A4 .5',
  'F#4 .5|D4 .5|E4 3']};
const D=4,TYPE={0.25:'16th',0.5:'eighth',0.75:'eighth',1:'quarter',2:'half',2.5:'half',3:'half',4:'whole'};
for(const [title,bars] of Object.entries(S)){
  let x=`<?xml version="1.0" encoding="UTF-8"?>\n<score-partwise version="3.1"><work><work-title>${title}</work-title></work><part-list><score-part id="P1"><part-name>Melody</part-name></score-part></part-list><part id="P1">`;
  bars.forEach((b,i)=>{let sum=0;x+=`<measure number="${i+1}">`;if(!i)x+=`<attributes><divisions>${D}</divisions><key><fifths>1</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes><direction><sound tempo="116"/></direction>`;
    for(const t of b.split('|')){const [p,d]=t.trim().split(' ');const dur=Math.round(+d*D);sum+=+d;
      if(p==='r'){x+=`<note><rest/><duration>${dur}</duration></note>`;continue}
      const m=/^([A-G])(#|b)?(\d)$/.exec(p);x+=`<note><pitch><step>${m[1]}</step>${m[2]?`<alter>${m[2]==='#'?1:-1}</alter>`:''}<octave>${m[3]}</octave></pitch><duration>${dur}</duration><type>${TYPE[+d]||'quarter'}</type></note>`}
    if(Math.abs(sum-4)>1e-9)throw new Error(title+' bar '+(i+1)+' = '+sum);x+='</measure>'});
  x+='</part></score-partwise>';fs.writeFileSync(process.argv[2]+'/'+title.replace(/ /g,'-')+'.musicxml',x);console.log(title,bars.length,'bars ok')}
