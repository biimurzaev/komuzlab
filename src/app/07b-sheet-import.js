/* ---------- sheet music import ---------- */
const STEPS={C:0,D:2,E:4,F:5,G:7,A:9,B:11};
function loadScript(src){return new Promise((res,rej)=>{const sc=document.createElement('script');sc.src=src;sc.onload=res;sc.onerror=()=>rej(new Error('load '+src));document.head.appendChild(sc)})}
let zipLib=null;async function getZip(){if(!window.JSZip)await loadScript('https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js');return window.JSZip}
function namePitch(str){const mt=/^\s*([A-Ga-g])\s*(##|#|♯|bb|b|♭|x)?\s*(-?\d)\s*$/.exec(str||'');if(!mt)return null;let a=0;const ac_=mt[2]||'';
  if(/^(##|x)$/.test(ac_))a=2;else if(/[#♯]/.test(ac_))a=1;else if(ac_==='bb')a=-2;else if(/[b♭]/.test(ac_))a=-1;
  return 12*(Number(mt[3])+1)+STEPS[mt[1].toUpperCase()]+a}
/* turns a raw note list [{m|null(rest), b, meas, sec, sl}] into song rows [m,beats,sec,sl] */
function finishNotes(raw){
  const out=[];let pendSec=null;
  raw.forEach(r=>{
    if(r.sec)pendSec=r.sec;
    if(r.m==null){if(out.length)out[out.length-1][1]+=r.b;return}
    out.push([r.m,r.b,pendSec,!!r.sl,r.meas,r.ps&&r.ps.length>1?[...new Set(r.ps)].sort((a,b)=>b-a):undefined]);pendSec=null;
  });
  // rounding carries over to the next note, so triplets (1/3 beat has no tab sign) still fill their beat and bars stay in place
  let carry=0;out.forEach(x=>{const want=x[1]+carry,q=qDur(want);carry=Math.abs(want-q)<.2?want-q:0;x[1]=q});
  return out;
}
/* when a sheet has no named parts: split at double bars, else every 8 bars */
function autoSections(rows,bars){
  if(!rows.length)return rows;
  if(rows.some(r=>r[2]))return rows;
  let starts=[...(bars||[])].filter(m=>m>1).sort((a,b)=>a-b);
  const maxM=rows[rows.length-1][4]||1;
  if(!starts.length&&maxM>8)for(let m=9;m<=maxM;m+=8)starts.push(m);
  if(!starts.length)return rows;
  const L='ABCDEFGHIJKLMNOP';let k=0;rows[0][2]='Part A';
  starts.forEach(m=>{const i=rows.findIndex(r=>(r[4]||0)>=m);if(i>0&&!rows[i][2])rows[i][2]='Part '+L[++k%L.length]});
  return rows;
}
function parseMusicXML(txt,pick){
  const doc=new DOMParser().parseFromString(txt,'application/xml');
  if(doc.getElementsByTagName('parsererror').length)throw new Error('This file is not valid MusicXML.');
  const q=(el,sel)=>el.querySelector(sel);
  const title=(q(doc,'work-title')||q(doc,'movement-title')||{}).textContent||'';
  const parts=[...doc.querySelectorAll('part')];if(!parts.length)throw new Error('No music found in this file.');
  const partNames={};
  doc.querySelectorAll('part-list score-part').forEach(sp=>{const id=sp.getAttribute('id');const pn=(q(sp,'part-name')||{}).textContent||'';if(id)partNames[id]=pn.trim()});
  // Enumerate all pitched (partIdx, staffNum) combinations so the user can choose exactly which staff/part to import
  const choices=[];
  parts.forEach((p,pi)=>{
    const byStaff=new Map();
    p.querySelectorAll('note').forEach(n=>{
      if(q(n,'grace')||q(n,'cue')||q(n,'rest'))return;
      const pt=q(n,'pitch');if(!pt)return;
      const sn=Number((q(n,'staff')||{}).textContent||'1')||1;
      const m=12*(Number(q(pt,'octave').textContent)+1)+STEPS[q(pt,'step').textContent.trim()]+Math.round(Number((q(pt,'alter')||{}).textContent||0));
      if(!byStaff.has(sn))byStaff.set(sn,{count:0,lo:m,hi:m});
      const st=byStaff.get(sn);st.count++;if(m<st.lo)st.lo=m;if(m>st.hi)st.hi=m;
    });
    const pname=partNames[p.getAttribute('id')]||`Part ${pi+1}`;
    const staffNums=[...byStaff.keys()].sort((a,b)=>a-b);
    staffNums.forEach(sn=>{
      const st=byStaff.get(sn);
      const staffLabel=staffNums.length>1?(sn===1?'Upper staff':sn===2?'Lower staff':`Staff ${sn}`):'';
      choices.push({key:`${pi}:${sn}`,partIdx:pi,staffNum:sn,label:[pname,staffLabel].filter(Boolean).join(' · '),count:st.count,lo:st.lo,hi:st.hi});
    });
  });
  const chosen=(pick&&choices.find(c=>c.key===pick))||choices[0]||{key:'0:1',partIdx:0,staffNum:1,label:'Part 1',count:0};
  const part=parts[chosen.partIdx]||parts[0];
  const wantStaff=String(chosen.staffNum||1);
  // Pick the first voice present on this staff (usually voice 1 for upper staff, voice 5 for lower staff in MuseScore)
  let wantVoice=null;
  part.querySelectorAll('note').forEach(n=>{
    if(wantVoice||q(n,'grace')||q(n,'cue')||q(n,'rest'))return;
    const stf=q(n,'staff');if(stf&&stf.textContent.trim()!==wantStaff)return;
    const v=q(n,'voice');if(v&&v.textContent.trim())wantVoice=v.textContent.trim();
  });
  let div=1,tempo=null,raw=[],meas=0,chords=0,bars=new Set(),pendSec=null,lastNote=null;
  part.querySelectorAll(':scope > measure').forEach(M=>{
    meas++;
    [...M.children].forEach(ch=>{
      const tag=ch.tagName;
      if(tag==='attributes'){const d=q(ch,'divisions');if(d)div=Number(d.textContent)||div}
      else if(tag==='direction'){
        const reh=q(ch,'rehearsal');const wd=q(ch,'words');const snd=q(ch,'sound[tempo]');
        if(snd&&!tempo)tempo=Number(snd.getAttribute('tempo'));
        const met=q(ch,'metronome per-minute');if(met&&!tempo)tempo=Number(met.textContent);
        if(reh&&reh.textContent.trim())pendSec=reh.textContent.trim();
        else if(wd&&/^\s*(intro|verse|chorus|refrain|bridge|outro|coda|interlude|pre-?chorus|solo|part\b|section\b)/i.test(wd.textContent))pendSec=wd.textContent.trim().slice(0,24);
      }
      else if(tag==='sound'&&ch.getAttribute('tempo')&&!tempo)tempo=Number(ch.getAttribute('tempo'));
      else if(tag==='barline'){const st=q(ch,'bar-style');const rp=q(ch,'repeat');
        if((st&&/light-light|light-heavy|heavy-light/.test(st.textContent))||rp){bars.add(ch.getAttribute('location')==='left'?meas:meas+1)}}
      else if(tag==='forward'){const d=Number((q(ch,'duration')||{}).textContent||0)/div;const v=q(ch,'voice');if(!v||!wantVoice||v.textContent.trim()===wantVoice)raw.push({m:null,b:d,meas})}
      else if(tag==='note'){
        if(q(ch,'grace')||q(ch,'cue'))return;
        const v=q(ch,'voice'),stf=q(ch,'staff');
        if(stf&&stf.textContent.trim()!==wantStaff)return;
        if(v&&wantVoice&&v.textContent.trim()!==wantVoice)return;
        const d=Number((q(ch,'duration')||{}).textContent||0)/div;
        const isChord=!!q(ch,'chord');
        const sl=!!(q(ch,'notations slide[type="start"]')||q(ch,'notations glissando[type="start"]'));
        if(q(ch,'rest')){raw.push({m:null,b:d,meas,sec:pendSec});pendSec=null;lastNote=null;return}
        const p=q(ch,'pitch');if(!p)return;
        const m=12*(Number(q(p,'octave').textContent)+1)+STEPS[q(p,'step').textContent.trim()]+Math.round(Number((q(p,'alter')||{}).textContent||0));
        if(isChord){chords++;if(lastNote){lastNote.ps=(lastNote.ps||[lastNote.m]).concat(m);if(m>lastNote.m)lastNote.m=m}if(sl&&lastNote)lastNote.sl=true;return}
        const tieStop=[...ch.querySelectorAll('tie')].some(t=>t.getAttribute('type')==='stop');
        if(tieStop&&lastNote&&lastNote.m===m){lastNote.b+=d;return}
        lastNote={m,b:d,meas,sec:pendSec,sl};pendSec=null;raw.push(lastNote);
      }
    });
  });
  return {title:title.trim(),tempo,notes:autoSections(finishNotes(raw),bars),chords,measures:meas,choices,chosenKey:chosen.key,rawXml:txt};
}
function parseMIDI(buf,pickKey){
  const d=new DataView(buf);let p=0;const str=n=>{let s_='';for(let i=0;i<n;i++)s_+=String.fromCharCode(d.getUint8(p+i));p+=n;return s_};
  const u32=()=>{const v=d.getUint32(p);p+=4;return v},u16=()=>{const v=d.getUint16(p);p+=2;return v};
  if(str(4)!=='MThd')throw new Error('This is not a MIDI file.');const hl=u32();u16();const nt=u16();const ppq=u16();p+=hl-6;
  if(ppq&0x8000)throw new Error('This MIDI timing format is not supported.');
  let tempo=null,title='',markers=[],tracks=[];
  for(let k=0;k<nt&&p<d.byteLength;k++){
    if(str(4)!=='MTrk')break;const len=u32(),end=p+len;let t=0,rs=0;const on={},notes=[];let name='';
    const vlq=()=>{let v=0,b;do{b=d.getUint8(p++);v=(v<<7)|(b&0x7f)}while(b&0x80);return v};
    while(p<end){t+=vlq();let st=d.getUint8(p);
      if(st===0xff){p++;const ty=d.getUint8(p++);const l=vlq();
        if(ty===0x51&&tempo==null)tempo=Math.round(60000000/((d.getUint8(p)<<16)|(d.getUint8(p+1)<<8)|d.getUint8(p+2)));
        if(ty===0x03||ty===0x06||ty===0x01){let s_='';for(let i=0;i<l;i++)s_+=String.fromCharCode(d.getUint8(p+i));if(ty===0x03)name=s_;else if(ty===0x06)markers.push({t,name:s_.trim()})}
        p+=l;continue}
      if(st===0xf0||st===0xf7){p++;p+=vlq();continue}
      if(st&0x80){rs=st;p++}else st=rs;
      const ty=st&0xf0,chn=st&0x0f;
      if(ty===0x90||ty===0x80){const n=d.getUint8(p++),v=d.getUint8(p++);
        if(chn===9)continue;
        if(ty===0x90&&v>0){(on[n]=on[n]||[]).push(t)}else{const a=(on[n]||[]).shift();if(a!=null)notes.push({t0:a,t1:t,m:n})}}
      else if(ty===0xc0||ty===0xd0)p+=1;else p+=2;
    }
    p=end;if(k===0&&name)title=name;tracks.push({notes,name,idx:k});
  }
  const cand=tracks.filter(tr=>tr.notes.length);if(!cand.length)throw new Error('No notes found in this MIDI file.');
  const mx=Math.max(...cand.map(tr=>tr.notes.length));
  const mean=tr=>tr.notes.reduce((a,n)=>a+n.m,0)/tr.notes.length;
  const defTr=cand.filter(c=>c.notes.length>=mx*0.25).reduce((a,b)=>mean(b)>mean(a)?b:a);
  const choices=cand.map((tr,i)=>{const ms=tr.notes.map(n=>n.m);return {key:String(tr.idx),label:(tr.name||'').trim()||`Track ${i+1}`,count:tr.notes.length,lo:Math.min(...ms),hi:Math.max(...ms)}});
  const tr=(pickKey!=null&&cand.find(c=>String(c.idx)===String(pickKey)))||defTr;
  const g=ppq/4;const by=new Map();let chords=0;
  tr.notes.forEach(n=>{const k=Math.round(n.t0/g);const ex=by.get(k);if(ex){chords++;if(n.m>ex.m)by.set(k,{...n})}else by.set(k,{...n})});
  const keys=[...by.keys()].sort((a,b)=>a-b);
  const raw=[];const bar=ppq*4;
  if(keys[0]>0)raw.push({m:null,b:keys[0]*g/ppq,meas:1});
  keys.forEach((k,i)=>{const n=by.get(k);const next=i+1<keys.length?keys[i+1]*g:n.t1;const meas=Math.floor(k*g/bar)+1;
    const mk=markers.find(x=>Math.abs(x.t-k*g)<g*2&&!x.used);if(mk)mk.used=true;
    raw.push({m:n.m,b:Math.max(g,next-k*g)/ppq,meas,sec:mk?mk.name.slice(0,24):null})});
  return {title:(title||tr.name||'').trim(),tempo,notes:autoSections(finishNotes(raw),[]),chords,measures:raw.length?raw[raw.length-1].meas:0,choices,chosenKey:String(tr.idx),rawMidi:buf};
}
/* photo / PDF: Claude reads the page */
let samp=null,shAbort=null;
try{window.claude?.use?.('sample')?.then(x=>{samp=x}).catch(()=>{})}catch(e){}
async function pdfToImages(file){
  if(!window.pdfjsLib)await loadScript('https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js');
  pdfjsLib.GlobalWorkerOptions.workerSrc='https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';
  const pdf=await pdfjsLib.getDocument({data:await file.arrayBuffer()}).promise;const out=[];
  for(let i=1;i<=Math.min(pdf.numPages,6);i++){const pg=await pdf.getPage(i);const vp0=pg.getViewport({scale:1});const sc=Math.min(2.5,1800/Math.max(vp0.width,vp0.height));const vp=pg.getViewport({scale:sc});
    const cv=document.createElement('canvas');cv.width=vp.width;cv.height=vp.height;const g=cv.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,cv.width,cv.height);
    await pg.render({canvasContext:g,viewport:vp}).promise;out.push(await new Promise(r=>cv.toBlob(r,'image/jpeg',0.88)))}
  return {images:out,pages:pdf.numPages};
}
const OMR_PROMPT=`You are transcribing printed sheet music from the attached page image(s), in page order, for a melody instrument.
Return ONLY JSON, no prose:
{"title": string, "tempo": number or null, "notes": [ {"p": "E4" | "rest", "b": beats, "sec": optional section name on the FIRST note of a section, "sl": optional true if this note slides/glissandos into the next} ]}
Rules:
- Melody only: the top line of the first staff (the vocal or lead line). For chords take the highest note. Skip lyrics, chord symbols, grace notes and accompaniment staves.
- "p" is the sounding note name with octave, scientific pitch (middle C = C4). Apply the key signature and accidentals (they last until the bar line). Use # or b.
- "b" is the length in quarter-note beats (quarter=1, eighth=0.5, dotted quarter=1.5, half=2, sixteenth=0.25). Merge tied notes into one. Rests are {"p":"rest","b":...}.
- Write the music in the order it is printed; do not unfold repeats.
- Sections: if the music labels its parts (Intro, Verse, Chorus, rehearsal letters A/B/C), put that label in "sec" on the first note of that part. If there are no labels, start a new section "Part A", "Part B"... at double bar lines, or every 8 bars.
- If something is unreadable, make your best guess rather than leaving it out.`;
let busyEl='shBusyText';
/* photos go to Claude as JPEG: decodes iPhone HEIC where the browser can, and keeps big photos under the size limit */
async function toJpeg(f){
  try{const url=URL.createObjectURL(f);const im=new Image();await new Promise((res,rej)=>{im.onload=res;im.onerror=rej;im.src=url});
    const w=im.naturalWidth,h=im.naturalHeight;if(!w||!h)throw 0;const sc=Math.min(1,2200/Math.max(w,h));
    const c=document.createElement('canvas');c.width=Math.round(w*sc);c.height=Math.round(h*sc);const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.drawImage(im,0,0,c.width,c.height);URL.revokeObjectURL(url);
    const b=await new Promise(r=>c.toBlob(r,'image/jpeg',0.9));return b||f}catch(e){return f}
}
async function readSheetImages(files){
  if(!samp){try{samp=await window.claude?.use?.('sample')}catch(e){}}
  if(!samp)throw {code:'no_claude'};
  let lim=null;try{lim=await samp.limits()}catch(e){}
  if(!lim)throw {code:'no_claude'};
  if(!lim.images)throw {code:'no_images'};
  let imgs=[];let pages=0;
  for(const f of files){if(/pdf$/i.test(f.type)||/\.pdf$/i.test(f.name)){$(busyEl).textContent='Opening the PDF…';const r=await pdfToImages(f);imgs.push(...r.images);pages+=r.pages}else{$(busyEl).textContent='Preparing the photo…';imgs.push(await toJpeg(f));pages++}}
  imgs=imgs.slice(0,lim.images.maxCount||6);
  shAbort=new AbortController();
  const t0=Date.now();const tick=setInterval(()=>{$(busyEl).textContent=`Claude is reading ${plural(imgs.length,'page')}… ${Math.round((Date.now()-t0)/1000)} s`},1000);
  try{
    const tier=(lim.modelTiers||[]).includes('complex')?'complex':undefined;
    const res=await samp.json(OMR_PROMPT,{images:imgs,signal:shAbort.signal,...(tier?{modelTier:tier}:{})});
    if(!res||!Array.isArray(res.notes))throw {code:'invalid_json'};
    const raw=res.notes.map(n=>({m:/^rest$/i.test(String(n.p))?null:namePitch(String(n.p)),b:Math.max(0.25,Number(n.b)||1),sec:n.sec?String(n.sec).slice(0,24):null,sl:!!n.sl}));
    const rows=autoSections(finishNotes(raw),[]);
    return {title:res.title||'',tempo:Number(res.tempo)||null,notes:rows,chords:0,measures:null,readBy:'claude',pages:Math.min(pages,imgs.length),skipped:pages>imgs.length?pages-imgs.length:0};
  }finally{clearInterval(tick);shAbort=null}
}
$('shStop').onclick=()=>{importRun++;if(shAbort)shAbort.abort();if(scanStop)scanStop();if(pickResolve){pickResolve=null}$('shPick').hidden=true;$('shBusy').hidden=true;const m=$('shMsg');m.className='msg';m.textContent='Stopped'};
/* ---- in-app sheet reader (no AI): PDF pages and photos are read by OMR in a background worker ---- */
const SCAN_H=1070; // pages are drawn about this tall, the size the reader is tuned for
let omrPart="upper",importRun=0,scanStop=null,pickDoc=null,pickFile=null,pickResolve=null,lastScan=null;
async function ensurePdf(){if(!window.pdfjsLib)await loadScript('https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js');
  pdfjsLib.GlobalWorkerOptions.workerSrc='https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js'}
function canvasGray(cv){const g=cv.getContext('2d').getImageData(0,0,cv.width,cv.height).data,o=new Uint8Array(cv.width*cv.height);
  for(let i=0;i<o.length;i++)o[i]=(g[i*4]*299+g[i*4+1]*587+g[i*4+2]*114)/1000|0;return {gray:o,w:cv.width,h:cv.height}}
async function pdfPageCanvas(doc,i,targetH){const pg=await doc.getPage(i),vp0=pg.getViewport({scale:1}),vp=pg.getViewport({scale:targetH/Math.max(vp0.height,vp0.width)});
  const cv=document.createElement('canvas');cv.width=Math.round(vp.width);cv.height=Math.round(vp.height);const g=cv.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,cv.width,cv.height);
  await pg.render({canvasContext:g,viewport:vp}).promise;return cv}
async function imageCanvas(f){const url=URL.createObjectURL(f);try{const im=new Image();await new Promise((res,rej)=>{im.onload=res;im.onerror=()=>rej(new Error('This photo could not be opened. Try a JPG or PNG.'));im.src=url});
  // portrait pages and phone screenshots: about 710 px wide, the scale the reader is tuned for
  const sc=im.naturalHeight>=im.naturalWidth?Math.min(2,710/im.naturalWidth):SCAN_H/im.naturalWidth,cv=document.createElement('canvas');cv.width=Math.round(im.naturalWidth*sc);cv.height=Math.round(im.naturalHeight*sc);
  const g=cv.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,cv.width,cv.height);g.drawImage(im,0,0,cv.width,cv.height);return cv}finally{URL.revokeObjectURL(url)}}
/* run the reader off the main thread; falls back to the page if workers are blocked */
function runOMR(pages,onProg,opts){
  const runOpts=opts||{part:omrPart};
  const inPage=(resolve,reject)=>setTimeout(()=>{try{const m={exports:{}};new Function('module','self',src)(m,{});resolve(m.exports.readPages(pages,onProg,runOpts))}catch(err){reject(err)}},30);
  const src=$('omr-src').textContent;
  return new Promise((resolve,reject)=>{
    let wk=null;
    try{const glue=`;self.onmessage=e=>{try{const r=OMR.readPages(e.data.pages,(i,n)=>self.postMessage({progress:[i,n]}),e.data.opts);self.postMessage({result:{notes:r.notes,badBars:r.badBars,pagesWithMusic:r.pagesWithMusic,sectionBars:r.sectionBars,layout:r.layout}})}catch(err){self.postMessage({error:String(err&&err.message||err)})}}`;
      const url=URL.createObjectURL(new Blob([src+glue],{type:'text/javascript'}));wk=new Worker(url);URL.revokeObjectURL(url)}catch(e){wk=null}
    if(wk){
      const copy=pages.map(p=>({gray:p.gray.slice(),w:p.w,h:p.h}));let started=false;
      const stop=()=>{wk.terminate();if(scanStop===stop)scanStop=null;reject({code:'cancelled'})};scanStop=stop;
      wk.onmessage=e=>{const d=e.data;started=true;if(d.progress)onProg(d.progress[0],d.progress[1]);else{wk.terminate();if(scanStop===stop)scanStop=null;d.error?reject(new Error('The reader stopped: '+d.error)):resolve(d.result)}};
      wk.onerror=e=>{wk.terminate();if(scanStop===stop)scanStop=null;if(!started){pages=copy;inPage(resolve,reject)}else reject(new Error('The reader stopped unexpectedly. Try fewer pages.'))};
      const transfer=pages.map(p=>({gray:p.gray.slice(),w:p.w,h:p.h}));
      wk.postMessage({pages:transfer,opts:runOpts},transfer.map(p=>p.gray.buffer));
    }else{
      inPage(resolve,reject);
    }
  });
}
async function scanToSheet(canvases,ui,meta,opts){
  if(!ui.live())throw {code:'cancelled'};ui.busy(`Reading ${plural(canvases.length,'page')}…`);const pages=canvases.map(canvasGray);
  const r=await runOMR(pages,(i,n)=>ui.live()&&ui.busy(`Reading page ${i+1} of ${n}…`),opts||{part:omrPart});
  if(!r.pagesWithMusic&&!(opts&&opts.staffPick))throw new Error(`No music found on ${meta.label}. Check the page numbers, or try a sharper scan.`);
  const rows=autoSections(finishNotes(r.notes),r.sectionBars||[]);
  const meas=r.notes.length?r.notes[r.notes.length-1].meas:null;
  return {title:'',tempo:null,notes:rows,chords:0,measures:meas,readBy:'scan',pages:canvases.length,badBars:r.badBars||0,layout:r.layout||[],grayPages:pages};
}
/* PDF page picker: resolves with the canvases of the chosen pages */
async function drawThumb(){if(!pickDoc)return;const i=Math.min(pickDoc.numPages,Math.max(1,Number($('shFrom').value)||1));
  try{const cv=await pdfPageCanvas(pickDoc,i,520),t=$('shThumb');t.width=cv.width;t.height=cv.height;t.getContext('2d').drawImage(cv,0,0)}catch(e){}}
function pickPages(file,doc){
  pickDoc=doc;pickFile=file;$('shPick').hidden=false;
  $('shPickInfo').textContent=`“${file.name}” has ${plural(doc.numPages,'page')}. Which pages hold the song?`;
  $('shFrom').max=$('shTo').max=doc.numPages;$('shFrom').value=1;$('shTo').value=Math.min(doc.numPages,1);drawThumb();
  return new Promise((res,rej)=>{pickResolve={res,rej}});
}
for(const [id,part] of [['shPartUp','upper'],['shPartLow','lower']])$(id).onclick=()=>{omrPart=part;$('shPartUp').setAttribute('aria-pressed',part==='upper');$('shPartLow').setAttribute('aria-pressed',part==='lower')};
$('shFrom').addEventListener('change',()=>{const a=Math.max(1,Number($('shFrom').value)||1);if((Number($('shTo').value)||0)<a)$('shTo').value=a;drawThumb()});
$('shRead').onclick=()=>{if(!pickDoc||!pickResolve)return;const n=pickDoc.numPages;let a=Math.round(Number($('shFrom').value)||1),b=Math.round(Number($('shTo').value)||a);
  a=Math.max(1,Math.min(n,a));b=Math.max(a,Math.min(n,b));if(b-a>=10){b=a+9;$('shTo').value=b}
  $('shPick').hidden=true;const p=pickResolve;pickResolve=null;p.res({a,b})};
$('shPickCancel').onclick=()=>{$('shPick').hidden=true;if(pickResolve){const p=pickResolve;pickResolve=null;p.rej({code:'cancelled'})}};
async function readScan(files,ui){
  const f=files[0];let canvases=[],label='';
  if(/pdf$/i.test(f.type)||/\.pdf$/i.test(f.name)){
    ui.busy('Opening the PDF…');await ensurePdf();
    let doc;try{doc=await pdfjsLib.getDocument({data:await f.arrayBuffer(),disableAutoFetch:true}).promise}catch(e){throw new Error(/password/i.test(e&&e.name||'')?'This PDF is password-protected. Remove the password and try again.':'This PDF could not be opened. It may be damaged; try downloading it again.')}
    ui.busy(null);
    if(!ui.live())throw {code:'cancelled'};const {a,b}=doc.numPages===1?{a:1,b:1}:await pickPages(f,doc);
    label=a===b?'page '+a:`pages ${a}–${b}`;lastScan={file:f,doc,a,b};
    // Digital sheet music PDFs (MuseScore, SheetMusicGo, Dorico, Finale): read exact vector SMuFL symbols directly
    if(window.KPdfScore){
      const vPages=[];
      for(let i=a;i<=b;i++){if(!ui.live())throw {code:'cancelled'};ui.busy(`Reading page ${i}…`);const pg=await doc.getPage(i);vPages.push(await KPdfScore.extractPdfPage(pg,pdfjsLib))}
      if(KPdfScore.hasMusicGlyphs(vPages)){
        const r=KPdfScore.readVectorPages(vPages,{part:omrPart});
        if(r.notes.length){
          const prevCanvases=[];
          for(let i=a;i<=b;i++){try{prevCanvases.push(await pdfPageCanvas(doc,i,640))}catch(e){prevCanvases.push(null)}}
          lastScan={kind:'pdf',file:f,doc,a,b,vPages,canvases:prevCanvases,layout:r.layout||[],part:omrPart,pageIdx:0,label};
          const rows=autoSections(finishNotes(r.notes),r.sectionBars||[]);
          return {title:'',tempo:r.tempo||null,ts:r.ts||null,notes:rows,chords:0,measures:r.notes[r.notes.length-1].meas,readBy:'pdf',pages:b-a+1,badBars:0,range:label+(omrPart==='lower'?', lower staff':''),layout:r.layout||[]};
        }
      }
    }
    for(let i=a;i<=b;i++){if(!ui.live())throw {code:'cancelled'};ui.busy(`Opening page ${i}…`);canvases.push(await pdfPageCanvas(doc,i,SCAN_H))}
  }else{
    for(const im of files.slice(0,10)){if(!ui.live())throw {code:'cancelled'};ui.busy('Opening the photo…');canvases.push(await imageCanvas(im))}
    label=files.length>1?'these photos':'this photo';lastScan={file:f,images:files.slice(0,10)};
  }
  const sh=await scanToSheet(canvases,ui,{label});
  lastScan={...(lastScan||{}),kind:'scan',file:f,canvases,grayPages:sh.grayPages,layout:sh.layout||[],part:omrPart,pageIdx:0,label};
  sh.range=label+(omrPart==='lower'?', lower staff':'');return sh;
}
/* optional: the same pages read by Claude, only when this view can reach it */
async function scanPagesAsJpegs(){if(!lastScan)return [];if(lastScan.images)return lastScan.images;const out=[];
  for(let i=lastScan.a;i<=lastScan.b&&out.length<6;i++){const cv=await pdfPageCanvas(lastScan.doc,i,1800);const bl=await new Promise(r=>cv.toBlob(r,'image/jpeg',0.88));if(bl)out.push(bl)}return out}
function claudeAvailable(){return !!(samp||(window.claude&&window.claude.use))}
let sheet=null;
const sheetErr=err=>{const c=err&&err.code;
  if(c==='cancelled')return 'Stopped.';
  if(c==='no_claude'||c==='unavailable'||c==='sampling_disabled'||c==='capability_disabled'||c==='capability_removed')return 'Reading photos needs Claude, and it isn\'t reachable from this view. Open KomuzLab inside the Claude app or on claude.ai while signed in (a shared public link can\'t use it), or choose a MusicXML or MIDI file instead.';
  if(c==='no_images'||c==='images_unavailable')return 'This view can\'t send photos to Claude. Try KomuzLab on claude.ai in a browser, or choose a MusicXML or MIDI file.';
  if(c==='not_granted')return 'KomuzLab needs your OK to use Claude for reading photos. Reload the page, try again and choose Allow when it asks.';
  if(c==='image_rejected')return 'Claude couldn\'t open that image. Try a JPG or PNG photo or screenshot of the page.';
  if(c==='rate_limited'||c==='queue_overflow')return 'Claude is busy right now. Try again in a minute.';
  if(c==='invalid_json'||c==='empty_completion')return 'Claude couldn\'t turn this page into notes. Try a sharper, straight-on photo, one page at a time.';
  if(c==='session_expired')return 'Your Claude session expired. Reload the page and try again.';
  if(c)return 'Could not read this sheet ('+c+'). Try again, or use a clearer photo.';
  return err&&err.message?err.message:'Could not read this sheet. Try a clearer photo, or a MusicXML file.'};
/* read any sheet file(s) into {title, tempo, notes, ...}; ui = {say(text), busy(text|null), busyId} */
async function readSheetFiles(files,ui){
  const f=files[0],nm_=f.name.replace(/\.[^.]+$/,'');let res;
  if(/\.(musicxml|xml)$/i.test(f.name)){res=parseMusicXML(await f.text());lastScan={kind:'xml',file:f,txt:res.rawXml,choices:res.choices,chosenKey:res.chosenKey}}
  else if(/\.mxl$/i.test(f.name)){ui.say('Unpacking…');const Z=await getZip();const z=await Z.loadAsync(await f.arrayBuffer());
    let path=null;const ct=z.file('META-INF/container.xml');if(ct){const mt=/full-path="([^"]+)"/.exec(await ct.async('string'));if(mt)path=mt[1]}
    if(!path)path=Object.keys(z.files).find(k=>/\.(musicxml|xml)$/i.test(k)&&!/^META-INF/.test(k));
    if(!path)throw new Error('No score inside this .mxl file.');const xtxt=await z.file(path).async('string');res=parseMusicXML(xtxt);lastScan={kind:'xml',file:f,txt:xtxt,choices:res.choices,chosenKey:res.chosenKey}}
  else if(/\.(mid|midi)$/i.test(f.name)){const ab=await f.arrayBuffer();res=parseMIDI(ab);lastScan={kind:'midi',file:f,buf:ab,choices:res.choices,chosenKey:res.chosenKey}}
  else if(/^image\//.test(f.type)||/\.pdf$/i.test(f.name)||/pdf$/.test(f.type)||/\.(heic|heif|jpe?g|png|webp)$/i.test(f.name)){
    busyEl=ui.busyId;
    try{res=await readScan(files,ui)}catch(err){ui.busy(null);throw new Error(err&&err.code?sheetErr(err):(err&&err.message)||'Could not read this sheet.')}
    ui.busy(null)}
  else throw new Error('Use a photo or PDF of sheet music, or a MusicXML (.musicxml, .mxl) or MIDI (.mid) file.');
  if(!res.notes.length)throw new Error('No melody notes found on this sheet.');
  return {...res,title:res.title||nm_,fileName:f.name};
}
const scanNote=sh=>sh.readBy==='pdf'?` · ${sh.range||plural(sh.pages,'page')} read directly from the PDF symbols.`
  :sh.readBy==='scan'?` · ${sh.range||plural(sh.pages,'page')} read from the scan in KomuzLab — check by ear.${sh.badBars?' '+plural(sh.badBars,'bar')+' don\'t add up.':''}`
  :sh.readBy==='claude'?` · read by Claude from ${plural(sh.pages,'page')}${sh.skipped?` (first ${sh.pages} only)`:''}`:'';
/* a KomuzLab songs file: added to the songs kept in this browser. Both lists are written or neither is (lsSet hides a full browser) */
async function importSongsFile(f){
  if(store||acct)throw new Error('A songs file can only be added on KomuzLab\'s own site, signed out, where songs are kept in the browser.');
  const r=KLib.importFile(await f.text(),{songs,shelves:shelves||[]});
  let old=null;
  try{old=localStorage.getItem('komuz-songs');localStorage.setItem('komuz-songs',JSON.stringify(r.songs));localStorage.setItem('komuz-shelves',JSON.stringify(r.shelves))}
  catch(e){try{if(old==null)localStorage.removeItem('komuz-songs');else localStorage.setItem('komuz-songs',old)}catch(e2){}
    throw new Error('This browser has no room for these songs, or does not allow saving. Nothing was changed.')}
  songs=r.songs;shelves=r.shelves;shelfSig='';renderSongs();return r.text}
async function importSheetFiles(files){
  const run=++importRun,live=()=>run===importRun;if(scanStop)scanStop();pickResolve=null;
  const m=$('shMsg');m.className='msg';$('shResult').hidden=true;$('shClaude').hidden=true;$('shSaveMsg').textContent='';$('shPick').hidden=true;
  try{
    if(files.length===1&&/\.json$/i.test(files[0].name)){$('shBusy').hidden=true;m.textContent=await importSongsFile(files[0]);return}
    const got=await readSheetFiles(files,{live,say:t=>{if(live())m.textContent=t},busy:t=>{if(!live())return;$('shBusy').hidden=t==null;if(t!=null){$('shBusyText').textContent=t;m.textContent=''}},busyId:'shBusyText'});
    if(!live())return;sheet=got;
    m.textContent=sheet.fileName+scanNote(sheet);
    showSheet();
    $('shClaude').hidden=!(sheet.readBy==='scan'&&claudeAvailable());
  }catch(err){if(!live())return;$('shBusy').hidden=true;m.className=err&&err.message==='Stopped.'?'msg':'msg err';m.textContent=err.message||'Could not read this file.'}
}
$('sheetFile').addEventListener('change',e=>{const files=[...(e.target.files||[])];e.target.value='';if(files.length)importSheetFiles(files)});
$('shClaude').onclick=async()=>{if(!lastScan)return;const m=$('shMsg');m.className='msg';$('shResult').hidden=true;$('shClaude').hidden=true;$('shBusy').hidden=false;busyEl='shBusyText';
  try{const imgs=await scanPagesAsJpegs();const r=await readSheetImages(imgs);sheet={...r,title:r.title||sheet&&sheet.title||'',fileName:lastScan.file.name};m.textContent=sheet.fileName+scanNote(sheet);showSheet()}
  catch(err){m.className='msg err';m.textContent=sheetErr(err)+(sheet?' The in-app reading is still below.':'');if(sheet){$('shResult').hidden=false;$('shClaude').hidden=false}}$('shBusy').hidden=true};
/* turn a melody into a saved lab song without leaving the page; tries as written, then whole-song octave lower/shift, else saves with a partial-fit warning */
function songTextFor(sg,opts={}){
  const mel=melUnpack(sg.mel)||melOf(sg.n),cm=fingerMode==='struck'?'together':(opts.chordMode||'melody');
  let useT=tuning,f=fitSong({mel},tuning,{chordMode:cm,playMode:fingerMode,harmonyFilter:harmonyOpt,allowMargin:true});
  if(!f){
    const recs=recommendFor({...sg,mel},{chordMode:cm,playMode:fingerMode,harmonyFilter:harmonyOpt}).filter(x=>!x.misses||KCore.isAcceptableFit(mel.length,x.misses));
    if(recs[0]){useT=recs[0].t;f=fitSong({mel},useT,{chordMode:cm,playMode:fingerMode,harmonyFilter:harmonyOpt,allowMargin:true})}
  }
  if(f){
    const missN=f.missing?f.missing.length:0;
    const cleanToks=f.r.toks.filter(t=>!t.miss);
    return {tab:cleanToks.map(tokText).filter(Boolean).join(' '),tabTuning:{...useT},folded:0,mel,oct:f.oct||null,chordMode:cm,missing:missN,marginFit:!!f.marginFit};
  }
  // Still doesn't fit whole even an octave lower: keep every note intact and save with a warning
  const p=KCore.fitMelody(mel,tuning,{chordMode:cm,playMode:fingerMode,harmonyFilter:harmonyOpt,partial:true,fast:true});
  const toks=(p&&p.toks?p.toks:[]).filter(t=>!t.miss);
  return {tab:toks.map(tokText).filter(Boolean).join(' '),tabTuning:{...tuning},folded:0,mel,oct:p&&p.oct?p.oct:null,chordMode:cm,missing:p&&p.missing?p.missing.length:mel.length,marginFit:false};
}
function uniqueTitle(t){let base=(t||'Imported song').trim().slice(0,60)||'Imported song',x=base,k=2;while(songs.some(s_=>s_.title.toLowerCase()===x.toLowerCase()))x=`${base} (${k++})`;return x}
async function addSheetAsSong(sh,opts){
  const title=uniqueTitle(sh.title);const sg={title,n:sh.notes};
  const r=songTextFor(sg,opts);
  const secs=[...new Set(sh.notes.map(x=>x[2]).filter(Boolean))];
  const shifted=r.oct?` (moved ${octWords(r.oct)} to fit)`:'';
  const data={title,tuning:{...r.tabTuning},chords:'',tab:r.tab,tabTuning:{...r.tabTuning},mel:melPack(r.mel),ts:sh.ts||null,oct:r.oct,chordMode:r.chordMode,updated:Date.now(),tempo:sh.tempo?Math.max(40,Math.min(160,Math.round(sh.tempo/5)*5)):null,
    by:sh.readBy==='claude'?'From a sheet photo':sh.readBy==='pdf'?'From a PDF sheet':sh.readBy==='scan'?'From a scanned page':'From '+(sh.fileName||'sheet music'),
    desc:`Transcribed in KomuzLab from ${sh.fileName||'sheet music'}${sh.range?' ('+sh.range+')':''}: ${plural(sh.notes.length,'note')}${secs.length?', '+plural(secs.length,'section'):''}${shifted}.${sh.readBy==='scan'?' Read from the scan in KomuzLab, so check it by ear.':sh.readBy?' Read from a photo, so check it by ear.':''}`};
  const key=await saveSongData(data);return {title,key,oct:r.oct,tuning:r.tabTuning,missing:r.missing||0,marginFit:!!r.marginFit,total:sh.notes.length};
}
$('shSave').onclick=async()=>{if(!sheet)return;const b=$('shSave'),m=$('shSaveMsg');b.disabled=true;m.className='msg';m.textContent='Saving…';
  try{const o={};const r=await addSheetAsSong({...sheet,title:$('shTitle').value||sheet.title},o);
    if(r.missing&&!r.marginFit){
      m.className='msg err';
      m.textContent=partialSaveWarning(r.title,r.missing);
    }else{
      const note=r.oct?` Moved ${octWords(r.oct)} to fit ${tuningName(r.tuning)}.`:'';
      const mg=r.marginFit&&r.missing?` (${r.total-r.missing} of ${r.total} notes in reach — within 3% margin).`:'';
      m.textContent=`Added “${r.title}” to your songs.${note}${mg} It's on the shelf now.`;
    }}
  catch(err){m.className='msg err';m.textContent=err.message||'Could not save.'}b.disabled=false};
/* shelf: one-step add from a sheet photo or file */
$('shelfFile').addEventListener('change',async e=>{
  const files=[...(e.target.files||[])];e.target.value='';if(!files.length)return;
  // PDFs and photos are read in the lab's Import screen, so the pages can be chosen and the melody heard before saving
  if(files.some(f=>/^image\//.test(f.type)||/pdf$/i.test(f.type)||/\.(pdf|heic|heif|jpe?g|png|webp)$/i.test(f.name))){
    setView('analyze');$('im-sheet').click();importSheetFiles(files);return}
  const m=$('shAddMsg'),btn=$('shAddBtn');m.className='msg';m.textContent='';m.hidden=true;btn.hidden=true;$('shAddBusy').hidden=false;$('shAddBusyText').textContent='Opening…';
  try{
    const sh=await readSheetFiles(files,{say:t=>{$('shAddBusyText').textContent=t},busy:t=>{if(t!=null)$('shAddBusyText').textContent=t},busyId:'shAddBusyText'});
    $('shAddBusyText').textContent='Writing it as a komuz tab…';
    const r=await addSheetAsSong(sh,{});
    if(r.missing&&!r.marginFit){m.className='msg err';m.textContent=partialSaveWarning(r.title,r.missing)}
    else m.textContent=`Added “${r.title}” · ${plural(sh.notes.length,'note')}${r.oct?' · moved '+octWords(r.oct):''}${r.marginFit&&r.missing?' · within 3% margin':''}${sh.readBy?' · read from a photo, check it by ear':''}. It's on your first shelf.`;
  }catch(err){m.className='msg err';m.textContent=err.message||'Could not read this file.'}
  $('shAddBusy').hidden=true;btn.hidden=true;m.hidden=!m.textContent;
});
$('shAddStop').onclick=()=>{if(shAbort)shAbort.abort()};

function showSheet(){
  if(!sheet)return;$('shResult').hidden=false;$('shTitle').value=sheet.title;
  const ms=sheet.notes.map(x=>x[0]),lo=Math.min(...ms),hi=Math.max(...ms),span=hi-lo,beats=sheet.notes.reduce((a,x)=>a+x[1],0);
  $('shStats').textContent=[plural(sheet.notes.length,'note'),sheet.measures?plural(sheet.measures,'bar'):Math.round(beats/4)+' bars (approx.)',sheet.tempo?Math.round(sheet.tempo)+' BPM':null,`range ${nm(lo)}${oct(lo)}–${nm(hi)}${oct(hi)} (${plural(span,'half step')})`,sheet.chords?'chords reduced to the top note':null].filter(Boolean).join(' · ');
  const secs=[...new Set(sheet.notes.map(x=>x[2]).filter(Boolean))];
  $('shSecs').innerHTML=secs.length?'<span class="lbl">Sections</span>'+secs.map(x=>`<span class="chip" style="cursor:default">${escH(x)}</span>`).join(''):'';
  const R=reachOf(tuning),reach=R.hi-R.lo;
  const box=$('shRange');
  const chordN=sheet.notes.filter(x=>Array.isArray(x[5])&&x[5].length>1).length;
  const mel=melOf(sheet.notes),fitHere=fitSong({mel},tuning,{allowMargin:true,fast:true});
  const fitRec=!fitHere?recommendFor({mel},{limit:3}).find(x=>!x.misses||KCore.isAcceptableFit(mel.length,x.misses)):null;
  if(fitHere){
    const how=fitHere.oct?` (moved ${octWords(fitHere.oct)})`:' as written';
    const mg=fitHere.marginFit&&fitHere.missing&&fitHere.missing.length?` · ${mel.length-fitHere.missing.length} of ${mel.length} notes in reach (within 3% margin)`:'';
    box.innerHTML=`<div><b>Fits in ${tuningName(tuning)}${how}${mg}</b><div class="meta">The melody spans ${plural(span,'half step')}; ${tuningName(tuning)} reaches ${reach}. Every note is kept — no individual notes are changed.</div></div>`;
  }else if(fitRec){
    const how=fitRec.oct?` (${octWords(fitRec.oct)})`:'';
    box.innerHTML=`<div><b>Fits in ${tuningName(fitRec.t)}${how}</b><div class="meta">Too wide for ${tuningName(tuning)} (${span} half steps), even an octave lower, but fits in ${tuningName(fitRec.t)}.</div></div>`;
  }else{
    box.innerHTML=`<div><b>Doesn't fully fit on the komuz</b><div class="meta">This melody spans ${plural(span,'half step')}, which is wider than the komuz can play even an octave lower. You can still save it, but you won't be able to play the whole song.</div></div>`;
  }
  if(chordN)box.innerHTML+=`<div class="meta">${plural(chordN,'chord')} kept. In Tabs choose Melody only or Play together.</div>`;
  renderStaffPicker();
}
/* Visual staff & part picker: lets you see every detected staff/track and toggle exactly what gets imported */
function staffRoleLabel(s){
  const r=s.role==='upper'?'Upper':s.role==='lower'?'Lower':'Staff';
  const c=s.clef==='bass'?' · Bass':s.clef==='treble'||s.clef==='treble8vb'?' · Treble':s.clef==='alto'?' · Alto':'';
  return `${s.idx+1} · ${r}${c}`;
}
function renderStaffPicker(){
  const box=$('shStaffBox'),presets=$('shStaffPresets'),sum=$('shStaffSummary'),tracks=$('shTrackList'),pgs=$('shStaffPages'),stage=$('shStaffStage'),cv=$('shStaffCanvas'),ov=$('shStaffOverlay');
  if(!box||!lastScan){if(box)box.hidden=true;return}
  // MusicXML / MIDI multi-part or multi-staff picker
  if((lastScan.kind==='xml'||lastScan.kind==='midi')&&lastScan.choices&&lastScan.choices.length>1){
    box.hidden=false;presets.hidden=true;pgs.hidden=true;stage.hidden=true;tracks.hidden=false;
    sum.textContent=`${lastScan.choices.length} parts/staves found in this file. Pick the line you want to import:`;
    tracks.innerHTML=lastScan.choices.map(c=>{
      const on=c.key===lastScan.chosenKey;
      const rng=c.lo!=null?` · ${nm(c.lo)}${oct(c.lo)}–${nm(c.hi)}${oct(c.hi)}`:'';
      return `<button type="button" class="chip" data-tk="${escH(c.key)}" aria-pressed="${on}">${escH(c.label)} (${c.count} notes${rng})</button>`;
    }).join('');
    tracks.querySelectorAll('button').forEach(b=>b.onclick=()=>pickTrackChoice(b.dataset.tk));
    return;
  }
  // PDF / Image visual staff overlay picker
  if((lastScan.kind==='pdf'||lastScan.kind==='scan')&&Array.isArray(lastScan.layout)&&lastScan.layout.some(p=>p&&p.length)){
    box.hidden=false;presets.hidden=false;tracks.hidden=true;
    const pi=Math.max(0,Math.min(lastScan.layout.length-1,lastScan.pageIdx||0));
    lastScan.pageIdx=pi;
    const stList=lastScan.layout[pi]||[];
    const selList=stList.filter(s=>s.selected);
    const totalSt=lastScan.layout.reduce((a,p)=>a+(p?p.length:0),0);
    const totalSel=lastScan.layout.reduce((a,p)=>a+(p?p.filter(s=>s.selected).length:0),0);
    presets.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.sp===lastScan.part)));
    sum.textContent=`${plural(totalSt,'staff')} found · importing ${totalSel} (${selList.map(s=>s.idx+1).join(', ')||'none on this page'}). Click any staff box on the preview to include or exclude it.`;
    if(lastScan.layout.length>1){
      pgs.hidden=false;
      pgs.innerHTML=lastScan.layout.map((_,i)=>`<button type="button" class="chip" data-pi="${i}" aria-pressed="${i===pi}">Page ${i+1}</button>`).join('');
      pgs.querySelectorAll('button').forEach(b=>b.onclick=()=>{lastScan.pageIdx=Number(b.dataset.pi);renderStaffPicker()});
    }else pgs.hidden=true;
    const srcCv=lastScan.canvases&&lastScan.canvases[pi];
    if(srcCv){
      stage.hidden=false;
      cv.width=srcCv.width;cv.height=srcCv.height;
      cv.getContext('2d').drawImage(srcCv,0,0);
      ov.innerHTML=stList.map(s=>{
        let topPct,hPct;
        if(lastScan.kind==='pdf'){
          const ph=s.pageH||792;
          const yTopPx=ph-s.yTop,yBotPx=ph-s.yBot;
          topPct=Math.max(0,Math.min(96,(yTopPx/ph)*100));
          hPct=Math.max(3.5,Math.min(100-topPct,((yBotPx-yTopPx)/ph)*100));
        }else{
          const ph=s.pageH||srcCv.height||1000;
          const pad=(s.sp||10)*1.2;
          const yTopPx=Math.max(0,s.y0-pad),yBotPx=Math.min(ph,s.y4+pad);
          topPct=(yTopPx/ph)*100;
          hPct=Math.max(3.5,((yBotPx-yTopPx)/ph)*100);
        }
        const cls=s.selected?'on':'off';
        const icon=s.selected?'✓ ':'× ';
        return `<button type="button" class="sh-staff-band ${cls}" data-si="${s.idx}" style="top:${topPct.toFixed(2)}%;height:${hPct.toFixed(2)}%" title="Click to ${s.selected?'exclude':'include'} staff ${s.idx+1}"><span class="sh-staff-tag">${icon}${escH(staffRoleLabel(s))}</span></button>`;
      }).join('');
      ov.querySelectorAll('.sh-staff-band').forEach(b=>b.onclick=()=>toggleStaffPick(pi,Number(b.dataset.si)));
    }else stage.hidden=true;
    return;
  }
  box.hidden=true;
}
function pickTrackChoice(key){
  if(!lastScan||!sheet)return;
  try{
    const res=lastScan.kind==='xml'?parseMusicXML(lastScan.txt,key):parseMIDI(lastScan.buf,key);
    lastScan.chosenKey=res.chosenKey;
    sheet={...sheet,...res,title:sheet.title||res.title};
    $('shMsg').textContent=sheet.fileName+` · ${lastScan.choices.find(c=>c.key===key)?.label||''}`;
    showSheet();
  }catch(e){$('shMsg').className='msg err';$('shMsg').textContent=e.message||'Could not switch part.'}
}
async function rereadStaffSelection(opts){
  if(!lastScan||!sheet)return;
  const m=$('shMsg');m.className='msg';
  try{
    if(lastScan.kind==='pdf'){
      const r=KPdfScore.readVectorPages(lastScan.vPages,opts);
      lastScan.layout=r.layout||lastScan.layout;
      if(!r.notes.length){m.className='msg err';m.textContent='No notes in the selected staves — tap a staff box to include it.';renderStaffPicker();return}
      const rows=autoSections(finishNotes(r.notes),r.sectionBars||[]);
      sheet={...sheet,notes:rows,tempo:r.tempo||sheet.tempo,ts:r.ts||sheet.ts,measures:r.notes[r.notes.length-1].meas,layout:r.layout};
      m.textContent=sheet.fileName+` · ${lastScan.label||'PDF'} updated with your staff selection.`;
      showSheet();
    }else if(lastScan.kind==='scan'){
      $('shBusy').hidden=false;$('shBusyText').textContent='Re-reading selected staves…';
      const r=await runOMR(lastScan.grayPages,(i,n)=>{$('shBusyText').textContent=`Reading page ${i+1} of ${n}…`},opts);
      $('shBusy').hidden=true;
      lastScan.layout=r.layout||lastScan.layout;
      if(!r.notes.length){m.className='msg err';m.textContent='No notes in the selected staves — tap a staff box to include it.';renderStaffPicker();return}
      const rows=autoSections(finishNotes(r.notes),r.sectionBars||[]);
      sheet={...sheet,notes:rows,measures:r.notes[r.notes.length-1].meas,badBars:r.badBars||0,layout:r.layout};
      m.textContent=sheet.fileName+` · ${lastScan.label||'scan'} updated with your staff selection.`;
      showSheet();
    }
  }catch(e){$('shBusy').hidden=true;m.className='msg err';m.textContent=e.message||'Could not re-read those staves.'}
}
function toggleStaffPick(pi,si){
  if(!lastScan||!lastScan.layout)return;
  const pick=lastScan.layout.map((p,i)=>{
    const cur=(p||[]).filter(s=>s.selected).map(s=>s.idx);
    if(i!==pi)return cur;
    return cur.includes(si)?cur.filter(x=>x!==si):cur.concat(si).sort((a,b)=>a-b);
  });
  lastScan.part='custom';
  rereadStaffSelection({part:'upper',staffPick:pick});
}
if($('shStaffPresets'))$('shStaffPresets').querySelectorAll('button').forEach(b=>b.onclick=()=>{
  if(!lastScan)return;
  lastScan.part=b.dataset.sp;
  if(b.dataset.sp==='upper'||b.dataset.sp==='lower'){
    omrPart=b.dataset.sp;
    $('shPartUp').setAttribute('aria-pressed',omrPart==='upper');
    $('shPartLow').setAttribute('aria-pressed',omrPart==='lower');
  }
  rereadStaffSelection({part:b.dataset.sp});
});
$('shTitle').addEventListener('input',()=>{if(sheet)sheet.title=$('shTitle').value});
$('shHear').onclick=()=>{if(!sheet)return;const spb=60/(sheet.tempo||90);let t=0.05;sheet.notes.slice(0,64).forEach(([p,b])=>{pluck(p,t,'sh');t+=b*spb})};
$('shOpen').onclick=()=>{
  if(!sheet)return;const b=$('shOpen');b.textContent='Fitting…';b.disabled=true;
  setTimeout(()=>{
    const sg={title:sheet.title.trim()||'Imported song',n:sheet.notes,ts:sheet.ts||null};
    if(sheet.tempo){const tv=Math.max(40,Math.min(160,Math.round(sheet.tempo/5)*5));$('tempo').value=tv;$('tempoVal').textContent=tv}
    let opts={keepKey:true};
    const ok=openLib(sg,opts);
    if(!ok){$('shMsg').className='msg err';$('shMsg').textContent='This melody doesn\'t fit any tuning in positions 0.5–5.'}
    b.textContent='Open in Tabs';b.disabled=false;
  },30);
};
$('im-sheet').onclick=()=>imTab('sheet');$('im-audio').onclick=()=>imTab('audio');
function imTab(k){$('imSheet').hidden=k!=='sheet';$('imAudio').hidden=k!=='audio';$('im-sheet').setAttribute('aria-selected',k==='sheet');$('im-audio').setAttribute('aria-selected',k==='audio');if(k==='audio'){drawWave();drawRoll()}else showSheet()}

