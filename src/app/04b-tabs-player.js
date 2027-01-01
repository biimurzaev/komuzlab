function renderSheetIfShown(){if(!$('sheetView').hidden)drawSheet()}
/* ---------- clean MusicXML & OpenSheetMusicDisplay (HandSplit Studio viewer) ---------- */
function toMusicXML(notes,title,tempo,fing){
  const ts=(songScore&&songScore.bars&&songScore.bars[0]&&songScore.bars[0].ts)||songTs||[4,4];
  const pickup=(songScore&&songScore.pickup)||songPickup||0;
  return KTabLayout.toMusicXML(notes,{title,tempo,ts,pickup,fing:!!fing,sup:SUP}).xml;
}
let sheetSel=null,osmdReady=null,osmdInst=null,sheetZoom=0.85,sheetZoomTouched=false,sheetSteps=[],sheetCurStep=0,sheetNoteBeats=[],sheetRenderSeq=0,sheetLoadedSig='',sheetLastW=0;
function getOSMD(){
  if(window.opensheetmusicdisplay&&window.opensheetmusicdisplay.OpenSheetMusicDisplay)return Promise.resolve(window.opensheetmusicdisplay.OpenSheetMusicDisplay);
  if(!osmdReady)osmdReady=loadScript('https://cdn.jsdelivr.net/npm/opensheetmusicdisplay@1.8.9/build/opensheetmusicdisplay.min.js').then(()=>window.opensheetmusicdisplay&&window.opensheetmusicdisplay.OpenSheetMusicDisplay);
  return osmdReady;
}
function songTitle(){return $('songTitle').value.trim()||'KomuzLab song'}
function sheetEffZoom(w){return !sheetZoomTouched&&w>0&&w<520?0.68:sheetZoom}
function sheetBuildTimeline(){
  sheetSteps=[];sheetCurStep=0;
  if(!osmdInst||!osmdInst.cursor)return;
  const cursor=osmdInst.cursor;
  cursor.reset();
  let step=0;
  while(!cursor.Iterator.EndReached&&step<10000){
    const ts=cursor.Iterator.CurrentSourceTimestamp;
    const beats=ts?ts.RealValue*4:0;
    sheetSteps.push({beats,step});
    cursor.next();
    step++;
  }
  cursor.reset();
  sheetCurStep=0;
}
function markSheet(i,scroll){
  if(!osmdInst||!osmdInst.cursor||!sheetSteps.length||$('sheetView').hidden)return;
  if(i==null||sheetNoteBeats[i]==null){osmdInst.cursor.reset();sheetCurStep=0;return}
  const targetBeat=sheetNoteBeats[i];
  let lo=0,hi=sheetSteps.length-1;
  while(lo<hi){const mid=(lo+hi+1)>>1;if(sheetSteps[mid].beats<=targetBeat+0.02)lo=mid;else hi=mid-1}
  const targetStep=sheetSteps[lo].step;
  if(targetStep===sheetCurStep)return;
  const cursor=osmdInst.cursor;
  if(targetStep<sheetCurStep){cursor.reset();sheetCurStep=0}
  while(sheetCurStep<targetStep&&!cursor.Iterator.EndReached){cursor.next();sheetCurStep++}
}
function sheetSyncZoomUI(){const el=$('shZoomVal'),w=$('sheetOut')?$('sheetOut').clientWidth:0;if(el)el.textContent=Math.round(sheetEffZoom(w)*100)+'%'}
function sheetSetZoom(z){
  sheetZoomTouched=true;
  sheetZoom=Math.max(0.5,Math.min(1.4,Math.round(z*100)/100));
  sheetSyncZoomUI();
  const out=$('sheetOut');
  if(osmdInst&&osmdInst.Sheet&&!$('sheetView').hidden&&out&&out.clientWidth>40){
    osmdInst.Zoom=sheetZoom;
    osmdInst.render();
    if(osmdInst.cursor){osmdInst.cursor.show();osmdInst.cursor.reset();sheetCurStep=0}
  }
}
async function drawSheet(){
  const out=$('sheetOut'),seq=++sheetRenderSeq;
  if(!out||$('sheetView').hidden)return;
  if(!staffNotes.length){out.innerHTML='<p class="msg" style="padding:12px">No notes yet.</p>';sheetSteps=[];sheetNoteBeats=[];sheetLoadedSig='';return}
  // Wait one frame if layout width has not settled yet (prevents OSMD division-by-zero NaN SVG attributes!)
  if(out.clientWidth<=40){
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    if(seq!==sheetRenderSeq||$('sheetView').hidden||out.clientWidth<=40)return;
  }
  const w=out.clientWidth,effZ=sheetEffZoom(w);
  const ts=(songScore&&songScore.bars&&songScore.bars[0]&&songScore.bars[0].ts)||songTs||[4,4];
  const pickup=(songScore&&songScore.pickup)||songPickup||0;
  const fing=$('shFing').checked;
  const built=KTabLayout.toMusicXML(staffNotes,{title:songTitle(),tempo:Number($('tempo').value),ts,pickup,fing,sup:SUP});
  sheetNoteBeats=built.noteBeats;
  const sig=built.xml;
  const sm=$('sheetMsg');if(sm)sm.textContent=`Tap anywhere on the score to jump there · Treble clef (8vb) in ${ts[0]}/${ts[1]}`;
  if(sig===sheetLoadedSig&&osmdInst&&osmdInst.Sheet){
    if(Math.abs(w-sheetLastW)>8){
      sheetLastW=w;osmdInst.Zoom=effZ;osmdInst.render();
      if(osmdInst.cursor){osmdInst.cursor.show();osmdInst.cursor.reset();sheetCurStep=0}
      sheetBuildTimeline();
    }
    sheetSyncZoomUI();return;
  }
  try{
    const OSMD=await getOSMD();
    if(seq!==sheetRenderSeq||$('sheetView').hidden||out.clientWidth<=40)return;
    // Recreate cleanly if container was emptied or previous render hit a hidden-resize edge case
    if(!osmdInst||!out.firstChild){
      out.innerHTML='';
      osmdInst=new OSMD(out,{
        autoResize:false,
        backend:'svg',
        drawingParameters:'compacttight',
        drawTitle:false,
        drawSubtitle:false,
        drawComposer:false,
        drawPartNames:false,
        followCursor:true,
        measureNumberInterval:2,
        autoBeam:false,
        cursorsOptions:[{type:3,color:'#8A3B2E',alpha:0.85,follow:true}],
      });
    }
    await osmdInst.load(built.xml);
    if(seq!==sheetRenderSeq||$('sheetView').hidden||out.clientWidth<=40)return;
    sheetLastW=out.clientWidth;
    osmdInst.Zoom=sheetEffZoom(sheetLastW);
    osmdInst.render();
    osmdInst.cursor.show();
    osmdInst.cursor.reset();
    sheetBuildTimeline();
    sheetLoadedSig=sig;
    sheetSyncZoomUI();
  }catch(e){
    if(seq!==sheetRenderSeq)return;
    osmdInst=null;sheetLoadedSig='';
    out.innerHTML='<p class="msg err" style="padding:12px">Could not load the sheet music renderer. Check your connection and try again.</p>';
  }
}
{let shRszT=0;window.addEventListener('resize',()=>{if($('sheetView').hidden)return;clearTimeout(shRszT);shRszT=setTimeout(()=>{if(!$('sheetView').hidden&&$('sheetOut').clientWidth>40)drawSheet()},180)})}
$('sheetOut').addEventListener('click',e=>{
  if(!staffNotes.length||!sheetNoteBeats.length)return;
  const svg=$('sheetOut').querySelector('svg');if(!svg)return;
  const heads=[...svg.querySelectorAll('.vf-notehead')];
  if(!heads.length)return;
  let bestIdx=0,bestD=Infinity;
  heads.forEach((h,idx)=>{
    const r=h.getBoundingClientRect();
    const dx=r.left+r.width/2-e.clientX,dy=r.top+r.height/2-e.clientY;
    const d=dx*dx+dy*dy*4;
    if(d<bestD){bestD=d;bestIdx=idx}
  });
  const ni=Math.min(staffNotes.length-1,bestIdx);
  const n=staffNotes[ni];if(!n)return;
  sheetSel=ni;
  if(player.on){stopPlay();playRange(ni,staffNotes.length-1,null,tabsEnd)}
  else{pluck(n.m,0,n.s);(n.ex||[]).forEach(x=>pluck(x.m,0,x.s));markNow(ni)}
});
function viewAs(k){const sh=k==='sheet';$('sheetView').hidden=!sh;$('staff').hidden=sh;$('tabLegend').hidden=sh;$('vw-tab').setAttribute('aria-selected',!sh);$('vw-sheet').setAttribute('aria-selected',sh);if(sh)drawSheet()}
$('vw-tab').onclick=()=>viewAs('tab');$('vw-sheet').onclick=()=>viewAs('sheet');$('shFing').onchange=()=>{sheetLoadedSig='';drawSheet()};
if($('shZoomOut'))$('shZoomOut').onclick=()=>sheetSetZoom(sheetZoom-0.1);
if($('shZoomIn'))$('shZoomIn').onclick=()=>sheetSetZoom(sheetZoom+0.1);
let dls=null;try{window.claude?.use?.('downloads')?.then(x=>{dls=x;if(!x){$('dlSvg').hidden=true;$('dlXml').hidden=true}})}catch(e){}
async function saveFile(name,data){const m=$('dlMsg');m.className='msg';
  if(!dls){
    try{const bl=data instanceof Blob?data:new Blob([data],{type:'application/octet-stream'});const u=URL.createObjectURL(bl);const a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1500);m.textContent='Downloaded '+name+'.';return}
    catch(e){m.className='msg err';m.textContent='Downloads are not available in this view.';return}
  }
  try{await dls.save({filename:name,data});m.textContent='Saved '+name+'.'}catch(e){if(e.code==='declined')m.textContent='Download cancelled.';else{m.className='msg err';m.textContent='Could not save the file ('+(e.code||'error')+').'}}}
const safeName=x=>x.replace(/[\\/:*?"<>|]+/g,' ').trim().slice(0,80)||'KomuzLab song';
$('dlSvg').onclick=async()=>{await drawSheet();const svgs=[...$('sheetOut').querySelectorAll('svg')];if(!svgs.length)return;
  const c=svgs[0].cloneNode(true);c.setAttribute('xmlns','http://www.w3.org/2000/svg');
  const xml='<?xml version="1.0" encoding="UTF-8"?>\n'+c.outerHTML.replace('<svg','<svg style="background:#fff"');saveFile(safeName(songTitle())+'.svg',xml)};
$('dlXml').onclick=async()=>{if(!staffNotes.length)return;const m=$('dlMsg');m.className='msg';m.textContent='Preparing…';
  try{const nmx=safeName(songTitle());const xml=toMusicXML(staffNotes,songTitle(),Number($('tempo').value),$('shFing').checked);
    saveFile(nmx+'.musicxml',new Blob([xml],{type:'application/vnd.recordare.musicxml+xml'}))}catch(e){m.className='msg err';m.textContent='Could not prepare the MusicXML file.'}};
/* ---------- staff & player ---------- */
let staffBars=[]; // the bars on the page: {b (KTabLayout bar), from, to (notes that start in it), held}
let staffNotes=[]; // {s,f,w,d,off,m,row}
let staffRows=[];
function buildStaffNotes(userToks,useUser){
  const src=useUser?userToks:convToks;staffToks=src?src.map(t=>t.miss?{f:0,s:2,w:1,d:t.d||1,miss:true}:t):null;if(!src)return [];
  const out=[];let lastW=null,sec=null;
  src.forEach(t=>{if(t.sec!=null){sec=t.sec;return}
    if(t.miss){out.push({miss:true,s:0,f:null,w:lastW,d:t.d||1,off:null,m:t.m,showPos:false,sl:false,sec,ex:[]});sec=null;return}
    if(!isNote(t))return;const off=t.f===0?0:t.w+t.f-1;
    const showPos=t.f>0&&t.w!==lastW;if(t.f>0)lastW=t.w;
    const ex=(t.extra||[]).map(x=>{const o=x.f===0?0:t.w+x.f-1;return {s:x.s,f:x.f,off:o,m:tuning[x.s]+o}});
    out.push({s:t.s,f:t.f,w:t.w,d:t.d||1,off,m:tuning[t.s]+off,showPos,sl:!!t.sl,sec,ex});sec=null});
  return out;
}
/* the song's sheet (Write) and time signature, for laying the tab out in bars */
let songScore=null,songTs=null,songPickup=0,staffToks=null;
/* View options for the tab (Play screen), per device */
const VIEW_DEF={per:'auto',size:'m',names:false,dots:true},VIEW_SCALE={s:.85,m:1,l:1.2};
let viewOpt=(()=>{const v=lsGet('komuz-view');return {...VIEW_DEF,...(v&&typeof v==='object'?v:{})}})();
function setViewOpt(p){viewOpt={...viewOpt,...p};lsSet('komuz-view',viewOpt);syncViewPop();renderStaff()}
function syncViewPop(){
  $('vwPer').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.v===String(viewOpt.per))));
  $('vwSize').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.v===viewOpt.size)));
  $('vwNames').checked=!!viewOpt.names;
}
function viewPopOpen(on){$('viewPop').hidden=!on;$('viewBtn').setAttribute('aria-expanded',String(on));if(on)syncViewPop()}
$('viewBtn').onclick=e=>{e.stopPropagation();viewPopOpen($('viewPop').hidden)};
$('vwPer').querySelectorAll('button').forEach(b=>b.onclick=()=>setViewOpt({per:b.dataset.v==='auto'?'auto':Number(b.dataset.v)}));
$('vwSize').querySelectorAll('button').forEach(b=>b.onclick=()=>setViewOpt({size:b.dataset.v}));
$('vwNames').onchange=()=>setViewOpt({names:$('vwNames').checked});

document.addEventListener('click',e=>{if(!$('viewPop').hidden&&!e.target.closest('#viewPop,#viewBtn'))viewPopOpen(false)});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('viewPop').hidden){e.preventDefault();viewPopOpen(false);$('viewBtn').focus()}});
/* the tab box's width: re-lay the bars when it changes (debounced) */
let staffW=0,staffWT=0;
function staffWidthChanged(){clearTimeout(staffWT);staffWT=setTimeout(()=>{const w=Math.round($('staff').clientWidth);if(w&&w!==staffW&&staffNotes.length)renderStaff()},150)}
try{new ResizeObserver(staffWidthChanged).observe($('staff'))}catch(e){addEventListener('resize',staffWidthChanged)}
/* the tab in bars: lines of equal bar cells, notes placed by their start beat. Sheet music (optional) drawn above on
   the same grid. Bars come from the song's score when it has one (repeats written out, numbered in played order). */
const writtenDia=KNeck.writtenDia;
/* the song on the neck: every note the tab uses (bigger = more often), open string to 14; the note in hand glows */
let tabMapCur=-1,tabMapFor=null;
function hmColor(ratio){
  if(ratio<=0)return '#171310';
  const r=Math.round(92+ratio*150),g=Math.round(62+Math.sin(ratio*Math.PI*0.85)*110),b=Math.round(28+(1-ratio)*14);
  return `rgb(${r},${g},${b})`;
}
function tabMapPaint(){
  const box=$('tabMap'),svg=$('tabMapSvg'),tl=$('tmTimeline');if(!box||!svg)return;
  const ns=staffNotes.filter(n=>!n.miss&&n.s);if(!ns.length){box.hidden=true;tabMapFor=null;if(tl)tl.innerHTML='';return}box.hidden=false;
  // Build full heat map counts (including chord & drone extras!) from lastAnalysis or staffNotes
  const hm={1:Array.from({length:15},(_,o)=>({total:0,open:0,thumb:0,barre:0,ring:0,midi:tuning[1]+o})),
    2:Array.from({length:15},(_,o)=>({total:0,open:0,thumb:0,barre:0,ring:0,midi:tuning[2]+o})),
    3:Array.from({length:15},(_,o)=>({total:0,open:0,thumb:0,barre:0,ring:0,midi:tuning[3]+o}))};
  const segs=lastAnalysis&&lastAnalysis.segments||[];
  const st=lastAnalysis&&lastAnalysis.stats||null;
  if(lastAnalysis&&lastAnalysis.heatmap){
    [1,2,3].forEach(s=>{for(let o=0;o<=14;o++)if(lastAnalysis.heatmap[s][o])hm[s][o]={...lastAnalysis.heatmap[s][o]}});
  }else{
    ns.forEach(n=>{[n,...(n.ex||[])].forEach(a=>{const o=Math.max(0,Math.min(14,a.off|0));if(hm[a.s]&&hm[a.s][o]){hm[a.s][o].total++;if(a.f===0)hm[a.s][o].open++}})});
  }
  const activeW=tmSelWin!=null?tmSelWin:(segs[0]?segs[0].w:((ns.find(x=>x.f>0)||{}).w||2));
  const maxHit=Math.max(1,...[1,2,3].flatMap(s=>hm[s].map(c=>c.total)));
  const L=60,CW=40.5,RH=31,top=18,gap=4;
  const cx=o=>L+o*CW+CW/2;
  let h='';
  for(let o=0;o<=14;o++){
    h+=`<text x="${cx(o).toFixed(1)}" y="11" text-anchor="middle" font-size="9.5" fill="${onDot(o)?'#F1E7D8':'#9E8F7E'}" font-family="var(--font)">${o===0?'OPEN':'+'+o}</text>`;
  }
  [1,2,3].forEach((s,ri)=>{
    const y=top+ri*(RH+gap);
    h+=`<text x="4" y="${y+13}" font-size="10.5" font-weight="600" fill="#F1E7D8">S${s}</text>`;
    h+=`<text x="4" y="${y+24}" font-size="9" fill="#9E8F7E">${s===1?'far':s===2?'high':'near'}</text>`;
    for(let o=0;o<=14;o++){
      const c=hm[s][o],x=L+o*CW,ratio=c.total/maxHit,bg=c.total?hmColor(ratio):'#171310';
      const inWin=s===3?(o===activeW+1||o===activeW+2):(o>=activeW&&o<=activeW+3);
      const stroke=inWin?(s===3?'#6FB3F2':'#48C78E'):(o===0?'#594F40':'#2E2620');
      const sw=inWin?'1.8':'0.8';
      const darkText=c.total>0&&ratio>0.62;
      const ntName=so(c.midi);
      h+=`<rect x="${x.toFixed(1)}" y="${y}" width="${(CW-3).toFixed(1)}" height="${RH}" rx="5" fill="${bg}" stroke="${stroke}" stroke-width="${sw}"/>`;
      h+=`<text x="${(x+(CW-3)/2).toFixed(1)}" y="${y+(c.total?12.5:19)}" text-anchor="middle" font-size="9.5" font-weight="700" fill="${darkText?'#16110A':'#EFE4CE'}">${ntName}</text>`;
      if(c.total){
        const tag=c.thumb?'T':c.barre?'B':c.ring?'R':(o===0?'O':'');
        h+=`<text x="${(x+(CW-3)/2).toFixed(1)}" y="${y+24.5}" text-anchor="middle" font-size="9" font-weight="700" fill="${darkText?'#1E150F':'#FFE4C9'}">×${c.total}${tag?' '+tag:''}</text>`;
      }
    }
  });
  const cur=tabMapCur>=0&&staffNotes[tabMapCur]&&!staffNotes[tabMapCur].miss?staffNotes[tabMapCur]:null;
  if(cur){
    const y=top+(cur.s-1)*(RH+gap),x=L+Math.max(0,Math.min(14,cur.off|0))*CW;
    h+=`<rect x="${(x-1).toFixed(1)}" y="${y-1}" width="${(CW-1).toFixed(1)}" height="${RH+2}" rx="6" fill="none" stroke="#FFFFFF" stroke-width="2.2"/>`;
  }
  svg.setAttribute('viewBox','0 0 680 124');
  svg.innerHTML=h;
  if(st){
    const pTxt=st.fitsInOnePosition?'1 fixed position (0 jumps)':`${st.positionsUsed} pos · ${st.jumpCount} jump${st.jumpCount===1?'':'s'}`;
    const s3Txt=st.s3Total?` · S3: ${st.s3Open} open, ${st.s3Thumb} thumb${st.s3Barre?', '+st.s3Barre+' barre':''}`:'';
    $('tmSub').textContent=`${pTxt} · Ease ${st.score}/100 · Box ${posTag(activeW)} (frets ${activeW}–${activeW+3})${s3Txt}`;
  }else{
    $('tmSub').textContent=`Showing 4-finger box at ${posTag(activeW)} (frets ${activeW}–${activeW+3})`;
  }
  // Clickable position timeline chips
  if(tl){
    if(segs.length){
      tl.hidden=false;tl.innerHTML='';
      segs.slice(0,18).forEach((sg,si)=>{
        if(si>0&&sg.jumpFrom){
          const ar=document.createElement('span');ar.className='tm-jmp '+sg.jumpFrom.ease;
          ar.textContent=`→ ${sg.jumpFrom.ease}`;tl.appendChild(ar);
        }
        const b=document.createElement('button');b.type='button';b.className='tm-seg';
        b.setAttribute('aria-pressed',String(sg.w===activeW));
        b.innerHTML=`<span>${sg.label?escH(sg.label)+': ':''}Pos ${sg.posTag}</span><small>${sg.noteCount}n</small>`;
        b.onclick=()=>{tmSelWin=sg.w;tabMapPaint()};
        tl.appendChild(b);
      });
      if(segs.length>18){const m=document.createElement('span');m.className='tm-sub';m.textContent=`+${segs.length-18} more`;tl.appendChild(m)}
    }else{tl.hidden=true;tl.innerHTML=''}
  }
  tabMapFor=staffNotes;
  ctxUpdate();
}
function renderStaff(){queueMicrotask(tabMapPaint);
  const el=$('staff');el.innerHTML='';staffRows=[];
  if(!staffNotes.length){el.innerHTML='<p class="msg">No notes yet. Open a melody from Songs, or write one under Edit the tab.</p>';return}
  const boxW=Math.round(el.clientWidth)||staffW||Math.min(1100,Math.max(320,innerWidth-48));staffW=Math.round(el.clientWidth)||staffW;
  const ph=PHONE.matches,sc=VIEW_SCALE[viewOpt.size]||1;
  let bars;
  try{bars=KTabLayout.barsForSong({score:songMel?songScore:null,toks:staffToks||[],ts:songTs,pickup:songPickup})}catch(e){bars=KTabLayout.barsForSong({toks:staffToks||[]})}
  const per=ph&&viewOpt.per==='auto'?KTabLayout.phonePer(bars,boxW/sc):KTabLayout.perLineFor(boxW,viewOpt.per);
  staffBars=KTabLayout.barNotes(bars).map((x,i)=>({...x,b:bars[i]}));
  const lines=KTabLayout.toLines(bars,per);
  const W=Math.max(200,boxW-(ph?0:36))/sc,L=ph?18:24,PAD=14,bw=(W-L-3)/per,names=!!viewOpt.names,dots=viewOpt.dots!==false;{const lg=$('tabLegend').querySelector('.lg-dot');if(lg)lg.hidden=!dots}
  const top=ph&&!bars.some(b=>b.marks.some(m=>m.sec!=null))?2:16,tabTop=top,posY=tabTop+11,lineY=s=>tabTop+(ph?26:28)+(s-1)*(ph?24:25);
  const H=lineY(3)+16+(names?16:0);
  const noteX=[];let lastSec=null;
  lines.forEach((line,li)=>{
    const bx=j=>L+j*bw,xIn=(b,j,t)=>bx(j)+PAD+((b.offset+t)/b.cell)*(bw-2*PAD);
    let gap=Infinity;line.forEach((b,j)=>{const xs=b.events.filter(e=>!e.cont).map(e=>xIn(b,j,e.start));for(let k=1;k<xs.length;k++)gap=Math.min(gap,xs[k]-xs[k-1])});
    const R=ph?Math.max(6.5,Math.min(11.5,gap/2-1.2)):Math.max(8,Math.min(12,gap/2-1)),FS=Math.max(ph?9.5:11,Math.round(R+1));
    let lastPosX=-999;
    const endX=bx(line.length),lastLine=li===lines.length-1;
    let h=`<svg viewBox="0 0 ${W.toFixed(1)} ${H}" role="${ph?'group':'img'}" aria-label="${line.length>1?'Bars '+line[0].n+' to '+line[line.length-1].n:'Bar '+line[0].n}">`;
    // phones: tap a bar to start from it (and to loop it)
    if(ph)line.forEach((b,j)=>{h+=`<rect class="lp-bar" data-bar="${b.i}" role="button" tabindex="0" aria-label="Start from bar ${b.n}" x="${bx(j)+1}" y="1" width="${bw-2}" height="${H-2}" rx="8"/>`});
    // grid: strings, bar lines, bar number
    for(let s=1;s<=3;s++)h+=`<text x="2" y="${lineY(s)+4}" font-size="11" fill="var(--muted)">S${s}</text><line x1="${L}" y1="${lineY(s)}" x2="${endX}" y2="${lineY(s)}" stroke="var(--muted)" stroke-opacity=".55" stroke-width="${s===2?1.6:1.1}"/>`;
    line.forEach((b,j)=>{const x=bx(j);
      h+=`<line class="bl" x1="${x}" y1="${lineY(1)}" x2="${x}" y2="${lineY(3)}" stroke="var(--muted)" stroke-width="1.2"/>`});
    const fin=lastLine&&line[line.length-1]===bars[bars.length-1];
    h+=`<line class="bl" x1="${endX}" y1="${lineY(1)}" x2="${endX}" y2="${lineY(3)}" stroke="var(--muted)" stroke-width="1.2"/>`;if(fin)h+=`<line x1="${endX-4}" y1="${lineY(1)}" x2="${endX-4}" y2="${lineY(3)}" stroke="var(--muted)" stroke-width="1.2"/>`;
    if(ph)line.forEach((b,j)=>{h+=`<text class="bn" x="${bx(j)+5}" y="${posY}">${b.n}</text>`});else h+=`<text class="bn" x="2" y="${posY}">${line[0].n}</text>`;
    // marks: sections over the bar where they start
    line.forEach((b,j)=>b.marks.forEach(m=>{if(m.sec!=null)h+=`<text class="secl" x="${Math.max(bx(j)+2,xIn(b,j,m.start)-R)}" y="11" font-size="11">${escH(String(m.sec))}</text>`}));
    // notes
    let from=-1,to=-1;
    line.forEach((b,j)=>b.events.forEach(e=>{
      const n=staffNotes[e.ni];if(!n)return;const all=[n,...(n.ex||[])];
      if(n.miss){if(e.cont)return;const x=xIn(b,j,e.start),y=lineY(2),full=so(n.m)+oct(n.m),lab=full.length*6.4+8>gap-3?so(n.m):full,wd=Math.max(2*R,Math.min(lab.length*6.4+8,gap-3));if(from<0)from=e.ni;to=e.ni;noteX[e.ni]={li,x};
        h+=`<g class="nt miss" data-i="${e.ni}" style="cursor:pointer"><title>${full} is out of reach in this tuning</title><rect x="${x-wd/2}" y="${y-R}" width="${wd}" height="${2*R}" rx="6" fill="var(--danger-soft)" stroke="var(--danger)" stroke-width="1.5" stroke-dasharray="3 2"/><text x="${x}" y="${y+4}" text-anchor="middle" font-size="11" font-weight="600" fill="var(--danger)" pointer-events="none">${lab}</text></g>`;
        if(names)h+=`<text class="nn" x="${x}" y="${lineY(3)+28}" text-anchor="middle" font-size="11">${lab}</text>`;return}
      const x=e.cont?bx(j)+PAD*0.9:xIn(b,j,e.start),xe=e.tieOut?bx(j+1)-4:xIn(b,j,e.start+e.dur)-6;
      if(e.cont){
        all.forEach(a=>{const y=lineY(a.s);h+=`<path class="tie" d="M${bx(j)+3} ${y-6} Q${bx(j)+PAD} ${y-15} ${bx(j)+2*PAD-3} ${y-6}" stroke="${a.f?`var(--f${a.f})`:'var(--muted)'}" stroke-width="2" fill="none" stroke-linecap="round"/>`;
          if(xe>bx(j)+6)h+=`<line x1="${bx(j)+4}" y1="${y}" x2="${xe}" y2="${y}" stroke="${a.f?`var(--f${a.f})`:'var(--muted)'}" stroke-width="5" stroke-linecap="round" opacity=".45"/>`});
      }else{
        if(from<0)from=e.ni;to=e.ni;noteX[e.ni]={li,x};
        const y=lineY(n.s),col=n.f?`var(--f${n.f})`:'var(--surface)';
        if(n.showPos){const px=ph?Math.max(x,bx(j)+28):x;if(!ph||px-lastPosX>=26){h+=`<text x="${px}" y="${posY}" text-anchor="middle" font-size="${ph?10.5:11}" fill="var(--accent)" font-weight="600">[${posTag(n.w)}]</text>`;lastPosX=px}}
        if(e.dur>1||e.tieOut)all.forEach(a=>{const ey=lineY(a.s);if(xe>x+8)h+=`<line x1="${x+8}" y1="${ey}" x2="${xe}" y2="${ey}" stroke="${a.f?`var(--f${a.f})`:'var(--muted)'}" stroke-width="5" stroke-linecap="round" opacity=".45"/>`});
        const ex=n.ex||[];
        if(ex.length){const ys=all.map(a=>lineY(a.s));h+=`<line x1="${x}" y1="${Math.min(...ys)}" x2="${x}" y2="${Math.max(...ys)}" stroke="var(--muted)" stroke-width="2.5" stroke-linecap="round"/>`}
        ex.forEach(a=>{const yy=lineY(a.s),cc=a.f?`var(--f${a.f})`:'var(--surface)';h+=`<circle cx="${x}" cy="${yy}" r="${R}" fill="${cc}" ${a.f?'':'stroke="var(--muted)" stroke-width="1.5"'}/><text x="${x}" y="${yy+FS/3}" text-anchor="middle" font-size="${FS}" font-weight="600" fill="${a.f?'var(--fx)':'var(--fg)'}" pointer-events="none">${a.f}</text>`});
        h+=`<g class="nt" data-i="${e.ni}" style="cursor:pointer"><circle class="c" cx="${x}" cy="${y}" r="${R}" fill="${col}" ${n.f?'':'stroke="var(--muted)" stroke-width="1.5"'}/><text x="${x}" y="${y+FS/3}" text-anchor="middle" font-size="${FS}" font-weight="600" fill="${n.f?'var(--fx)':'var(--fg)'}" pointer-events="none">${n.f}</text></g>`;
        if(names)h+=`<text class="nn" x="${x}" y="${lineY(3)+28}" text-anchor="middle" font-size="11">${so(n.m)}${oct(n.m)}</text>`;
      }
    }));
    // slides between notes on the same line
    line.forEach(b=>b.events.forEach(e=>{if(e.cont)return;const i=e.ni,n=staffNotes[i],nx=staffNotes[i+1],p=noteX[i],c=noteX[i+1];
      if(!n||!n.sl||!nx||nx.s!==n.s||!c||c.li!==li)return;const y0=lineY(n.s);
      h+=`<path d="M${p.x+R-1} ${y0-3} L${c.x-R+1} ${y0-3+(nx.m>n.m?-6:6)}" stroke="var(--accent)" stroke-width="2.4" fill="none" stroke-linecap="round"/><text x="${(p.x+c.x)/2}" y="${y0-12}" text-anchor="middle" font-size="11" font-weight="600" fill="var(--accent)">sl.</text>`}));
    h+='</svg>';
    const wrap=document.createElement('div');wrap.className='staff-row';wrap.innerHTML=h;
    const btn=document.createElement('button');btn.className='rp';btn.innerHTML=ICO(player.on&&player.row===staffRows.length?'stop':'play');btn.setAttribute('aria-label','Play line '+(li+1));
    const ri=staffRows.length;btn.onclick=()=>rowClicked(ri);
    wrap.prepend(btn);el.appendChild(wrap);
    if(from<0){const p=staffRows[staffRows.length-1];from=to=p?p.to:0}
    for(let i=0;i<=from;i++)if(staffNotes[i]&&staffNotes[i].sec)lastSec=staffNotes[i].sec;
    staffRows.push({el:wrap,from,to,sec:lastSec});
  });
  buildSections();updateLineUI();lpSync();
  el.querySelectorAll('.nt').forEach(g=>g.addEventListener('click',()=>{const n=staffNotes[Number(g.dataset.i)];pluck(n.m,0,n.s);(n.ex||[]).forEach(x=>pluck(x.m,0,x.s));markNow(Number(g.dataset.i))}));
}
const player={on:false,timers:[],row:null,line:0,mode:'whole',reps:2,count:0,swing:false};
const swT=b=>{b=Math.round(b*1e6)/1e6;const w=Math.floor(b),f=b-w;return w+(f<0.5?f*4/3:2/3+(f-0.5)*2/3)};
function setSwing(on){player.swing=!!on;const b=$('swingBtn');if(b)b.setAttribute('aria-pressed',player.swing)}
function markNow(i){lpMark(i);
  $('staff').querySelectorAll('.nt.now').forEach(g=>g.classList.remove('now'));
  const g=$('staff').querySelector('.nt[data-i="'+i+'"]');if(g)g.classList.add('now');
  staffRows.forEach(r=>r.el.classList.toggle('active',i>=r.from&&i<=r.to));
  if(!$('sheetView').hidden)markSheet(i,player.on);
}
let sections=[];
function buildSections(){
  sections=[];staffRows.forEach((r,i)=>{if(r.sec&&(!sections.length||sections[sections.length-1].name!==r.sec||staffNotes[r.from].sec))sections.push({name:r.sec,from:i,to:i});else if(sections.length)sections[sections.length-1].to=i});
  const el=$('secRow');el.querySelectorAll('button').forEach(b=>b.remove());
  el.hidden=sections.length<1;$('secModeBtn').hidden=sections.length<1;
  if(!sections.length&&player.mode==='section'){player.mode='whole';$('modeRow').querySelectorAll('[data-mode]').forEach(x=>x.setAttribute('aria-pressed',x.dataset.mode==='whole'))}
  sections.forEach((sc,k)=>{const b=document.createElement('button');b.className='chip';b.textContent=sc.name;b.dataset.sec=k;
    b.onclick=()=>{player.line=sc.from;player.count=0;
      try{staffRows[sc.from].el.scrollIntoView({block:'nearest',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'})}catch(e){}
      if(player.on)playLine(sc.from);else updateLineUI()};el.appendChild(b)});
}
const secOf=ri=>sections.find(sc=>ri>=sc.from&&ri<=sc.to);
function updateLineUI(){
  const n=staffRows.length;if(player.line>=n)player.line=Math.max(0,n-1);
  const cs=secOf(player.line);$('secRow').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',cs&&sections[b.dataset.sec]===cs));
  const practice=player.mode!=='whole';
  $('lineCtl').hidden=!practice||!n;$('repRow').hidden=player.mode!=='step'||!n;
  $('lineInfo').textContent=(player.mode==='section'&&cs?cs.name+' · line '+(player.line-cs.from+1)+' of '+(cs.to-cs.from+1):'Line '+(n?player.line+1:0)+' of '+n)+(player.on&&player.mode==='step'?' · '+(player.count+1)+'/'+player.reps:'');
  $('prevLine').disabled=player.line<=0;$('nextLine').disabled=player.line>=n-1;
  staffRows.forEach((r,i)=>r.el.classList.toggle('sel',practice&&i===player.line));
}
/* Tabs playback runs on the Transport as owner 'tabs': stopPlay() silences it, tabsEnd() closes a run that finished (last note rings) */
function stopPlay(){if(Transport.is('tabs'))Transport.stop();else tabsReset()}
function tabsEnd(){sheetSel=null;if(Transport.is('tabs'))Transport.end();else tabsReset();renderTabs();lpDone()}
function tabsReset(){tabMapCur=-1;sheetScrollY=-1;try{tabMapPaint()}catch(e){}player.on=false;player.row=null;icoText($('playTab'),'play','Play');
  staffRows.forEach(r=>{r.el.classList.remove('active');r.el.querySelector('.rp').innerHTML=ICO('play')});if(!$('sheetView').hidden)markSheet(sheetSel,false);updateLineUI();lpSync()}

/* ---------- Wait for me in Tabs: listens to the real komuz and advances note by note ---------- */
var tabWt=null,tabWtIdx=0,tabWtEnd=0;
function tabWaitSay(t){const e=$('tabWaitSay');if(!e)return;e.textContent=t||'';e.hidden=!t}
function tabWaitSyncUI(){
  const on=!!tabWt;
  ['tabWait','lpWait'].forEach(id=>{const b=$(id);if(b)b.setAttribute('aria-pressed',on)});
}
async function tabWaitSet(on){
  if(!on){tabWaitOff();return}
  if(player.on)stopPlay();
  const c=ac();
  if(!c||!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia){tabWaitSay('This browser cannot use the microphone here.');tabWaitSyncUI();return}
  if(typeof stopMic==='function')stopMic();
  if(typeof nvWaitOff==='function')nvWaitOff();
  tabWaitSay('Asking for microphone…');
  let stream;
  try{stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false}})}
  catch(err){tabWaitSay(err&&err.name==='NotAllowedError'?'Microphone blocked — allow it in browser settings, then tap Wait for me again.':'No microphone found.');tabWaitSyncUI();return}
  const src=c.createMediaStreamSource(stream),an=c.createAnalyser();an.fftSize=4096;src.connect(an);
  const F=Math.max(1,Math.round(c.sampleRate/12000));
  tabWt={stream,src,an,F,buf:new Float32Array(an.fftSize),x:new Float32Array(Math.floor(an.fftSize/F)),sr:c.sampleRate/F,st:null,k:-1};
  tabWaitSyncUI();
  tabWaitSay('Wait for me is on — press Play, then play each highlighted note on your komuz.');
}
function tabWaitOff(){
  const w=tabWt;tabWt=null;
  if(w){try{w.src.disconnect()}catch(e){}w.stream.getTracks().forEach(t=>t.stop())}
  tabWaitSyncUI();tabWaitSay('');
}
function tabWaitTick(){
  if(!tabWt||!player.on||!Transport.is('tabs'))return;
  const i=tabWtIdx,n=staffNotes[i];
  if(!n||i>tabWtEnd){tabWaitSay('Well played!');tabsEnd();return}
  if(tabWt.k!==i){
    tabWt.k=i;markNow(i);
    const want=[n.m,...(n.ex||[]).map(x=>x.m)];
    const prev=[staffNotes[i-1],staffNotes[i-2]].filter(Boolean).flatMap(p=>[p.m,...(p.ex||[]).map(x=>x.m)]);
    tabWt.st=KNeck.waitStart(want,prev);
  }
  const hz=micHz(tabWt);let en=0;for(const v of tabWt.x)en+=v*v;
  tabWt.st=KNeck.waitHear(tabWt.st,hz,Math.sqrt(en/tabWt.x.length),performance.now());
  const wantNm=nm(n.m)+oct(n.m),heardNm=tabWt.st.heard!=null?nm(tabWt.st.heard)+oct(tabWt.st.heard):null;
  tabWaitSay((heardNm?'Heard '+heardNm+' · ':'')+'Play '+wantNm+(n.f!=null?' ('+(n.f===0?'open':('finger '+n.f))+' on S'+n.s+')':''));
  if(tabWt.st.done){
    tabWtIdx++;
    if(tabWtIdx>tabWtEnd){tabWaitSay('Well played!');tabsEnd();return}
  }
  Transport.timer(tabWaitTick,40);
}
if($('tabWait'))$('tabWait').onclick=()=>tabWaitSet(!tabWt);
if($('lpWait'))$('lpWait').onclick=()=>tabWaitSet(!tabWt);
document.addEventListener('visibilitychange',()=>{if(document.hidden&&tabWt)tabWaitOff()});

/* ---------- First-time "How to read tabs" tutorial ---------- */
let tutStep=0;
function tutShow(step){
  const dlg=$('tabTut');if(!dlg)return;
  tutStep=Math.max(0,Math.min(2,step));
  dlg.querySelectorAll('.tut-slide').forEach(s=>{s.hidden=Number(s.dataset.slide)!==tutStep});
  $('tutStepLbl').textContent=`Step ${tutStep+1} of 3`;
  $('tutPrev').hidden=tutStep===0;
  $('tutNext').textContent=tutStep===2?'Got it':'Next';
}
function tutOpen(){const dlg=$('tabTut');if(!dlg||dlg.open)return;tutShow(0);try{dlg.showModal()}catch(e){dlg.setAttribute('open','')}}
function tutDone(){const dlg=$('tabTut');try{localStorage.setItem('komuz-tut-seen','1')}catch(e){}if(dlg&&dlg.open)dlg.close()}
if($('tabTutBtn'))$('tabTutBtn').onclick=tutOpen;
if($('tutClose'))$('tutClose').onclick=tutDone;
if($('tutPrev'))$('tutPrev').onclick=()=>tutShow(tutStep-1);
if($('tutNext'))$('tutNext').onclick=()=>tutStep>=2?tutDone():tutShow(tutStep+1);
function tutMaybeOpen(){try{if(!localStorage.getItem('komuz-tut-seen')&&staffNotes.length)tutOpen()}catch(e){}}
/* lead: seconds of silence first (the count-in); tail: when `after` runs, in ms past the last note (a loop goes round early to keep time) */
function playRange(from,to,row,after,lead=0,tail=120){
  const c=ac();if(!c||!staffNotes.length)return;
  if(!Transport.is('tabs'))Transport.start('tabs',T=>T.onStop(tabsReset));
  player.on=true;player.row=row;icoText($('playTab'),'stop','Stop');
  staffRows.forEach((r,i)=>r.el.querySelector('.rp').innerHTML=ICO(row===i?'stop':'play'));
  updateLineUI();
  if(tabWt){tabWtIdx=from;tabWtEnd=to;tabWt.k=-1;tabWaitTick();return}
  const spb=60/Number($('tempo').value);const pos=[];let acc=0;staffNotes.forEach(n=>{pos.push(acc);acc+=n.d});
  const map=b=>player.swing?swT(b):b,tOf=b=>(map(b)-map(pos[from]))*spb+0.05+lead;
  const grid=strumGrid(staffNotes.map(n=>n.d));
  for(let i=from;i<=to;i++){const n=staffNotes[i],p=staffNotes[i-1],t=tOf(pos[i]),sl=i>from&&p&&p.sl&&p.s===n.s?dt=>glide(n.m,dt,n.s,Math.min(0.12,p.d*spb*0.5)):null;
    if(strumMode!=='pluck')stroke(n,t,pos[i],grid,sl);
    else{if(sl)sl(t);else pluck(n.m,t,n.s);(n.ex||[]).forEach(x=>pluck(x.m,t,x.s))}
    Transport.timer(()=>markNow(i),t*1000)}
  Transport.timer(after,tOf(pos[to]+staffNotes[to].d)*1000+tail);
}
function playLine(ri){
  const r=staffRows[ri];if(!r)return stopPlay();
  player.line=ri;
  playRange(r.from,r.to,ri,()=>{
    if(player.mode==='loop'){playLine(ri)}
    else if(player.mode==='section'){const sc=secOf(ri);playLine(sc&&ri<sc.to?ri+1:(sc?sc.from:ri))}
    else if(player.mode==='step'){player.count++;if(player.count<player.reps)playLine(ri);else if(ri+1<staffRows.length){player.count=0;playLine(ri+1)}else tabsEnd()}
    else tabsEnd()
  });
}
function startPlay(){
  stopPlay();player.count=0;sheetScrollY=-1;
  if(player.mode==='whole'){const from=!$('sheetView').hidden&&sheetSel!=null&&sheetSel>0&&sheetSel<staffNotes.length?sheetSel:0;playRange(from,staffNotes.length-1,null,tabsEnd)}
  else playLine(player.line);
}
function rowClicked(ri){
  if(player.on&&player.row===ri){stopPlay();renderTabs();return}
  player.line=ri;player.count=0;stopPlay();
  if(player.mode==='whole'){const r=staffRows[ri];playRange(r.from,staffNotes.length-1,null,tabsEnd)}
  else playLine(ri);
}
$('playTab').onclick=()=>{if(player.on){stopPlay();renderTabs();return}startPlay()};
$('tempo').addEventListener('input',()=>{$('tempoVal').textContent=$('tempo').value});
$('swingBtn').onclick=()=>setSwing(!player.swing);
$('modeRow').querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{player.mode=b.dataset.mode;$('modeRow').querySelectorAll('[data-mode]').forEach(x=>x.setAttribute('aria-pressed',x===b));const was=player.on;stopPlay();if(was)startPlay();updateLineUI()});
$('repRow').querySelectorAll('[data-rep]').forEach(b=>b.onclick=()=>{player.reps=Number(b.dataset.rep);$('repRow').querySelectorAll('[data-rep]').forEach(x=>x.setAttribute('aria-pressed',x===b));updateLineUI()});
function moveLine(d){const n=player.line+d;if(n<0||n>=staffRows.length)return;player.line=n;player.count=0;if(player.on){Transport.cut();playLine(n)}else updateLineUI();
  try{staffRows[n].el.scrollIntoView({block:'nearest',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'})}catch(e){}}
$('prevLine').onclick=()=>moveLine(-1);$('nextLine').onclick=()=>moveLine(1);

$('tabInput').addEventListener('input',onTabInput);
$('tabRecNo').onclick=()=>{$('tabRec').hidden=true};
$('adoptConv').onclick=()=>{if(!convToks||convToks.some(t=>t.miss))return;$('tabInput').value=convToks.map(tokText).join(' ');tabTuning={...tuning};renderTabs();saveDraft()};
$('findTabTuning').onclick=()=>{
  const mel=songMel||KCore.melFromTab($('tabInput').value,tabTuning||tuning);if(!mel.length)return;
  const recs=recommendFor({mel},{limit:6});
  const top=recs.map(x=>{const st=x.stats||{},mv=st.jumpCount!=null?st.jumpCount:moves(x.f.r);const octT=x.oct?` (${octWords(x.oct)})`:'';const note=(mv===0?'1 position':mv+' position change'+(mv>1?'s':''))+(st.score!=null?` · ${st.score}/100`:'')+octT;return {t:x.t,note}});
  renderSuggestions($('tabSugg'),top,t=>{tuning={...t};songPosLock=null;refresh()});
};

