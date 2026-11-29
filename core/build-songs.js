// Builds the saved-song documents with the same core the page uses. Usage: node core/build-songs.js <pagesDir> <outDir>
const fs=require('fs'),path=require('path');
const K=require('./melody'),D=require('./songs/dracula'),OMR=require('../omr/omr'),{loadGray}=require('../omr/test/load');
const [pagesDir,outDir]=process.argv.slice(2);fs.mkdirSync(outDir,{recursive:true});
const SOLF=['Do','Re♭','Re','Mi♭','Mi','Fa','Sol♭','Sol','La♭','La','Si♭','Si'],so=m=>SOLF[((m%12)+12)%12],oc=m=>Math.floor(m/12)-1,NM=['C','D♭','D','E♭','E','F','G♭','G','A♭','A','B♭','B'];
const tname=t=>[3,2,1].map(k=>so(t[k])).join(' · '),tfull=t=>[3,2,1].map(k=>NM[t[k]%12]+oc(t[k])).join(' · ');
const pack=m=>m.map(x=>({p:x[0],b:x[1],sec:x[2]||null,sl:!!x[3]}));
const dist=(a,b)=>Math.abs(a[1]-b[1])+Math.abs(a[2]-b[2])+Math.abs(a[3]-b[3]);
function bestTuning(mel,pref,chordMode){
  const r=K.fitMelody(mel,pref,{chordMode});if(r.toks)return {t:pref,r};
  let best=null;for(let m=44;m<=58;m++)for(let a=44;a<=m;a++)for(let c=44;c<=m;c++){const t={1:a,2:m,3:c},d=dist(t,pref);if(d>8)continue;
    const f=K.fitMelody(mel,t,{chordMode});if(!f.toks)continue;const sc=f.cost+d*4;if(!best||sc<best.sc)best={d,sc,t,r:f}}
  return best;
}
function doc(title,mel,pref,{chordMode='melody',by,desc,tempo=null}){
  const b=bestTuning(mel,pref,chordMode);if(!b)throw new Error(title+' fits no tuning');
  const tab=b.r.toks.map(K.tokText).join(' ');const s3=b.r.toks.filter(K.isNote).filter(k=>k.s===3).length+'+'+b.r.toks.filter(K.isNote).flatMap(k=>k.extra||[]).filter(x=>x.s===3).length+'ch';
  console.log(title.padEnd(22),tname(b.t).padEnd(16),tfull(b.t).padEnd(15),'oct',b.r.oct,'notes',mel.length,'chords',mel.filter(x=>x[0].length>1).length,'s3',s3,'maxPos',Math.max(...b.r.toks.filter(K.isNote).map(k=>k.w)));
  return {title,tuning:{...b.t},tabTuning:{...b.t},tab,chords:'',mel:pack(mel),oct:null,chordMode,tempo,by,desc:desc+` Tuned ${tname(b.t)} (${tfull(b.t)}).`,updated:Date.now()};
}
const SLRD={1:50,2:57,3:47};
const out={};
out.Dracula=doc('Dracula',D.build(['Intro','Verse','Refrain','Chorus']).mel,SLRD,{chordMode:'together',tempo:120,by:'From your Dracula sheets',desc:'Intro, Verse, Refrain and Chorus in one, with chord notes. Melody written out from your piano sheets.'});
for(const s of ['Intro','Verse','Refrain','Chorus']){const mel=D.build([s]).mel;mel[0][2]=null;
  out['Dracula '+s]=doc('Dracula '+s,mel,SLRD,{chordMode:'together',tempo:120,by:'From your Dracula sheet',desc:`Dracula (${s.toLowerCase()}), melody written out from your piano sheet, with chord notes.`})}

// book songs: re-read without folding, chord notes kept
const qDur=b=>{const ok=[0.25,0.375,0.5,0.75];if(b<0.875)return ok.reduce((a,x)=>Math.abs(x-b)<Math.abs(a-b)?x:a);return Math.max(1,Math.round(b*4)/4)};
function readBook(imgs){
  const r=OMR.readPages(imgs.map(i=>loadGray(path.join(pagesDir,'p'+i+'.jpg'))));
  const rows=[];for(const n of r.notes){if(n.m==null){if(rows.length)rows[rows.length-1].b+=n.b;continue}rows.push({ps:n.ps||[n.m],b:n.b,meas:n.meas})}
  const starts=new Set(r.sectionBars||[]);const L='ABCDEFGHIJKLMNOP';let k=0,lastMeas=0;
  return rows.map((x,i)=>{let sec=null;if(i===0)sec='Part A';else if(x.meas!==lastMeas&&starts.has(x.meas))sec='Part '+L[++k%16];lastMeas=x.meas;return [x.ps.slice().sort((a,b)=>b-a),qDur(x.b),sec,false]});
}
const BOOK=[['Маш камбаркан',[34,35,36],{1:50,2:57,3:50},'book pages 6–8'],['Ооган камбаркан',[39],{1:50,2:57,3:50},'book page 11'],
  ['Чоң кербез',[53,54,55],{1:52,2:57,3:52},'book pages 25–27'],['Токтогулдун кербези',[73,74,75],{1:52,2:57,3:52},'book pages 45–47']];
for(const [title,imgs,pref,pages] of BOOK){const mel=readBook(imgs);
  out[title]=doc(title,mel,pref,{chordMode:'melody',by:'From a scanned page',desc:`Read in KomuzLab from the komuz songbook scan (${pages}): ${mel.length} notes, every note as written (no octave folding), ${mel.filter(x=>x[0].length>1).length} double stops kept. Check it by ear.`})}
for(const [k,v] of Object.entries(out))fs.writeFileSync(path.join(outDir,k.replace(/\s+/g,'_')+'.json'),JSON.stringify(v));
