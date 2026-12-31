// Reads every piece of the komuz songbook into one file the app ships with.
// Usage: node core/build-songbook.js <pagesDir> <out.json> [first] [count]
//   pagesDir: the PDF's page images as p<i>.jpg, i = PDF page - 1 (see komuz-book-contents.md)
// A piece runs from its page to the page before the next piece; pieces that share a page are skipped (they can't be told apart).
const fs=require('fs'),path=require('path');
const K=require('./melody'),OMR=require('../omr/omr'),{loadGray}=require('../omr/test/load');
const [pagesDir,outFile,first='0',count='9999']=process.argv.slice(2);
const SOLF=['Do','Re♭','Re','Mi♭','Mi','Fa','Sol♭','Sol','La♭','La','Si♭','Si'],so=m=>SOLF[((m%12)+12)%12];
const tname=t=>[3,2,1].map(k=>so(t[k])).join(' · ');
const TUNINGS=[{1:52,2:57,3:50},{1:50,2:57,3:50},{1:52,2:57,3:52},{1:50,2:57,3:47},{1:48,2:55,3:52},{1:50,2:55,3:50},{1:52,2:59,3:52},{1:55,2:59,3:52}];
const qDur=b=>{const ok=[0.25,0.375,0.5,0.75];if(b<0.875)return ok.reduce((a,x)=>Math.abs(x-b)<Math.abs(a-b)?x:a);return Math.max(1,Math.round(b*4)/4)};
const rows=fs.readFileSync(path.join(__dirname,'..','komuz-book-contents.md'),'utf8').split('\n')
  .map(l=>l.match(/^\|\s*(?:✅\s*)?(.+?)\s*\|\s*(\d+)\s*\|\s*(\d+)\s*\|$/)).filter(Boolean).map(m=>({title:m[1],book:+m[2],pdf:+m[3]}));
function read(imgs){
  const r=OMR.readPages(imgs.map(i=>loadGray(path.join(pagesDir,'p'+i+'.jpg'))));
  const out=[];for(const n of r.notes){if(n.m==null){if(out.length)out[out.length-1].b+=n.b;continue}out.push({ps:n.ps||[n.m],b:n.b,meas:n.meas})}
  const starts=new Set(r.sectionBars||[]);const L='ABCDEFGHIJKLMNOP';let k=0,last=0;
  return out.map((x,i)=>{let sec=null;if(i===0)sec='Part A';else if(x.meas!==last&&starts.has(x.meas))sec='Part '+L[++k%16];last=x.meas;return [x.ps.slice().sort((a,b)=>b-a),qDur(x.b),sec,false]});
}
// the common tunings first; else the nearest tuning that fits, no string above Si (B3)
function fit(mel){let best=null;for(const t of TUNINGS){const f=K.fitMelody(mel,t,{chordMode:'melody'});if(f.toks&&(!best||f.cost<best.r.cost))best={t,r:f}}
  if(best)return best;
  for(let m=52;m<=59;m++)for(let a=45;a<=m;a++)for(let c=45;c<=m;c++){const t={1:a,2:m,3:c},d=Math.abs(a-50)+Math.abs(m-57)+Math.abs(c-50);if(d>8)continue;
    const f=K.fitMelody(mel,t,{chordMode:'melody'});if(!f.toks)continue;const sc=f.cost+d*4;if(!best||sc<best.sc)best={t,r:f,sc}}
  if(best)return best;
  const recs=K.recommendTunings(mel,{chordMode:'melody'});
  if(recs.length){const f=K.fitMelody(mel,recs[0].t,{chordMode:'melody',oct:recs[0].oct});if(f.toks)return{t:recs[0].t,r:f}}
  return null}
const done=fs.existsSync(outFile)?JSON.parse(fs.readFileSync(outFile,'utf8')):{source:null,songs:[]};
const have=new Set(done.songs.map(s=>s.id));const skipped=[];
rows.forEach((p,i)=>{if(i<+first||i>=+first+(+count))return;
  const id='sb'+p.book+'-'+i;if(have.has(id))return;
  const next=rows.slice(i+1).find(q=>q.pdf>=p.pdf),prev=rows[i-1];
  if((next&&next.pdf===p.pdf)||(prev&&prev.pdf===p.pdf)){skipped.push(p.title+' (shares a page)');return}
  const end=next?next.pdf-1:p.pdf+2,imgs=[];for(let g=p.pdf;g<=Math.min(end,p.pdf+5);g++)imgs.push(g-1);
  let mel;const t0=Date.now();try{mel=read(imgs)}catch(e){skipped.push(p.title+' (unreadable: '+e.message+')');return}
  if(mel.length<16){skipped.push(p.title+' ('+mel.length+' notes)');return}
  const b=fit(mel);if(!b){skipped.push(p.title+' (fits no common tuning)');return}
  const notes=b.r.toks.filter(K.isNote),maxW=Math.max(...notes.map(k=>k.w));
  const entry={id,title:p.title,bookPage:p.book,pages:imgs.length,tuning:{...b.t},tabTuning:{...b.t},tab:b.r.toks.map(K.tokText).join(' '),
    mel:mel.map(x=>[x[0],x[1],x[2]||null].concat(x[3]?[1]:[])),chordMode:'melody',checked:false};
  if(b.r.oct)entry.oct=b.r.oct;
  done.songs.push(entry);
  console.log(String(i).padStart(3),p.title.padEnd(34),tname(b.t).padEnd(16),'notes',String(mel.length).padStart(4),'pos',maxW,'cost',Math.round(b.r.cost),(Date.now()-t0)+'ms');
});
done.songs.sort((a,b)=>a.bookPage-b.bookPage);
fs.writeFileSync(outFile,JSON.stringify(done));
console.log(done.songs.length,'songs ·',skipped.length,'skipped');skipped.forEach(s=>console.log('  skip',s));
