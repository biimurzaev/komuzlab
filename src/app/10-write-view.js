/* ---------- Write view (sheet editor) ---------- */
/* The score (KScore model) is drawn with VexFlow, loaded the first time Write opens. wr.lay maps the drawing for
   hit-testing: every x/y in it is in CSS px from the top-left of the <svg> in #wrStaff (zoom already applied). */
const VF_URL='https://cdn.jsdelivr.net/npm/vexflow@4.2.5/build/cjs/vexflow.js';
let wr={score:null,cur:{bar:0,ev:0},sel:null,range:null,rgap:null,selMode:false,zoom:1,undo:[],redo:[],songId:null,dirty:false,lay:null,
  tool:{base:'q',dots:0,tup:0,rest:false,alter:null,chord:false}}; // tool: what the next tap / Do-Re-Mi / key enters
let wrVF=null,wrW=0,wrClip=null; // wrClip: the copied events (KScore.copyRange), kept for the session
function loadVexFlow(){
  if(window.Vex&&Vex.Flow)return Promise.resolve(Vex.Flow);
  if(wrVF)return wrVF;
  wrVF=new Promise((res,rej)=>{
    const s=document.createElement('script');s.src=VF_URL;s.async=true;
    s.onload=()=>window.Vex&&Vex.Flow?res(Vex.Flow):rej(new Error('VexFlow did not start'));
    s.onerror=()=>{s.remove();rej(new Error('VexFlow did not load'))};
    document.head.appendChild(s);
  }).catch(e=>{wrVF=null;throw e});
  return wrVF;
}
/* wr-pure:start (DOM-free helpers, tested from core/test/write-layout.test.js) */
const WR_STEP='cdefgab';
const wrMod7=n=>((n%7)+7)%7;
/* key signature in fifths -> VexFlow key spec */
function wrKeySpec(f){f=Math.max(-7,Math.min(7,f|0));return f<0?['C','F','Bb','Eb','Ab','Db','Gb','Cb'][-f]:['C','G','D','A','E','B','F#','C#'][f]}
/* staff step (dia, C4 = 28) -> VexFlow key 'c/4' */
const wrVfKey=dia=>WR_STEP[wrMod7(dia)]+'/'+Math.floor(dia/7);
const WR_ACC={'-2':'bb','-1':'b','0':'n','1':'#','2':'##'};
/* bars:[{start,mid}] (minimum width when the bar opens a line / follows another bar) -> lines [{from,to,used}],
   bars from..to-1 on each line; greedy, at least one bar per line even if it is wider than W */
/* bars on one line of an A4 page: 4 up to four quarter beats a bar, 3 up to six, else 2 */
const WR_PAGE=680,wrPerLine=ts=>{const q=ts[0]*4/ts[1];return q<=4?4:q<=6?3:2};
function wrPackFixed(meas,s){const lines=[];let i=0;
  while(i<meas.length){const n=wrPerLine(KScore.ctx(s,i).ts),j=Math.min(meas.length,i+n);let used=meas[i].start;for(let k=i+1;k<j;k++)used+=meas[k].mid;lines.push({from:i,to:j,used,n});i=j}
  return lines}
function wrPackLines(bars,W){
  const lines=[];let i=0;
  while(i<bars.length){
    let used=bars[i].start,j=i+1;
    while(j<bars.length&&used+bars[j].mid<=W+1e-6){used+=bars[j].mid;j++}
    lines.push({from:i,to:j,used});i=j;
  }
  return lines;
}
/* a bar's notes part from span = the notes' extent when VexFlow packs them as tight as it can (heads 2 px apart,
   flags and ledger lines not counted): plus the stave's 12 px before the first head, 10 px before the barline,
   1.5 px of air per note, 6 per unbeamed flag and 4 per note with ledger lines */
const wrBarNoteWidth=(span,n,flags,ledgers)=>Math.max(36,span+22+1.5*n+6*(flags||0)+4*(ledgers||0));
/* stretch one line's bars to W: the extra goes to each bar's notes part (min - fixed) in proportion; a short last line
   (under 60% full) is not stretched. The minimums are what the notes really need, so a line wider than W (only ever a
   single bar: packing never adds a bar that does not fit) keeps them and scrolls inside the staff box. */
function wrStretch(mins,fixed,W,last){
  const used=mins.reduce((a,b)=>a+b,0);
  if(used>=W||(last&&used<W*.6))return mins.slice();
  const flex=mins.map((m,k)=>Math.max(1,m-fixed[k])),fsum=flex.reduce((a,b)=>a+b,0);
  return mins.map((m,k)=>m+(W-used)*flex[k]/fsum);
}
/* triplet groups in a bar: runs of consecutive tup events cut where the sounding length fills twice the shortest
   written value so far (3 eighths = 1 beat, quarter + eighth = 1 beat, 3 quarters = 2 beats) -> [[evIdx...]] */
function wrTupGroups(evs,beatsOf){
  const BB={w:4,h:2,q:1,'8':.5,'16':.25,'32':.125},out=[];let g=null,acc=0,mn=9;
  evs.forEach((e,k)=>{
    if(!e.tup){if(g)out.push(g);g=null;return}
    if(!g){g=[];acc=0;mn=9}
    g.push(k);acc+=beatsOf(e);mn=Math.min(mn,BB[e.base]*(e.dots?1.5:1));
    const span=2*mn;
    if(Math.abs(acc/span-Math.round(acc/span))<1e-6&&Math.round(acc/span)>=1){out.push(g);g=null}
  });
  if(g)out.push(g);
  return out;
}
/* x of n events spread evenly over a bar's note area, for a bar VexFlow could not draw (keeps hit-testing working) */
function wrFallbackX(n,x0,x1){const step=(x1-x0)/Math.max(1,n);return Array.from({length:n},(_,k)=>x0+step*(k+.5))}
/* --- entering notes --- */
/* dia of the top staff line: F5 in treble, A3 in bass (bottom lines E4 / G2 are 8 steps lower) */
const wrTopDia=clef=>clef==='bass'?26:38;
const WR_LEDGER=8; // staff steps reachable above the top line / below the bottom line (4 ledger lines)
/* y (same units as staveTopY/lineGap) -> dia, snapped to the nearest line or space, kept within 4 ledger lines */
function wrYToDia(y,staveTopY,lineGap,clef){
  const top=wrTopDia(clef),steps=Math.round((y-staveTopY)/(lineGap/2));
  return Math.max(top-8-WR_LEDGER,Math.min(top+WR_LEDGER,top-steps));
}
const wrDiaToY=(dia,staveTopY,lineGap,clef)=>staveTopY+(wrTopDia(clef)-dia)*lineGap/2;
/* touch drag: dia moves one line/space per `step` px of vertical finger travel (dy < 0 = up) */
function wrDragDia(dia0,dy,step,clef){
  const top=wrTopDia(clef),d=dia0-Math.round(dy/step);
  return Math.max(top-8-WR_LEDGER,Math.min(top+WR_LEDGER,d));
}
/* the dia of staff step `step` (0 = Do/C … 6 = Si/B) nearest to dia `ref` (always within 3 steps) */
function wrNearDia(step,ref){let d=wrMod7(step-ref);if(d>3)d-=7;return ref+d}
const WR_SOLF=['Do','Re','Mi','Fa','Sol','La','Si'];
const WR_ABC=['C','D','E','F','G','A','B'];
const WR_ACC_SIGN={'-2':'♭♭','-1':'♭','0':'','1':'♯','2':'♯♯'};
const wrStepNames=abc=>(abc!=null?abc:(typeof noteSys!=='undefined'&&noteSys==='abc'))?WR_ABC:WR_SOLF;
/* 'Mi5' / 'E5', 'Si♭4' / 'B♭4', 'Fa♯4' / 'F♯4': note name of the staff step, accidental, octave */
const wrNoteName=(dia,alter,abc)=>wrStepNames(abc)[wrMod7(dia)]+(WR_ACC_SIGN[alter|0]||'')+Math.floor(dia/7);
/* one semitone up (dir 1) or down (-1) from (dia, alter), respelt: a natural if there is one, else a sharp going up /
   a flat going down -> {dia, alter} */
function wrSemitone(dia,alter,dir){
  const nat=d=>12*(Math.floor(d/7)+1)+[0,2,4,5,7,9,11][wrMod7(d)],m=nat(dia)+(alter|0)+dir;
  const c=[dia-1,dia,dia+1].map(d=>({dia:d,alter:m-nat(d)})).filter(o=>Math.abs(o.alter)<=1);
  return c.find(o=>o.alter===0)||c.find(o=>o.alter===dir)||c[0]||{dia,alter:(alter|0)+dir};
}
/* the event before position cur (crossing back into earlier bars) -> {bar, ev} or null */
function wrPrevAt(bars,cur){
  const bi=Math.min(cur.bar,bars.length-1),k=bi<cur.bar?bars[bi].ev.length:Math.min(cur.ev,bars[bi].ev.length);
  if(k>0)return {bar:bi,ev:k-1};
  for(let b=bi-1;b>=0;b--)if(bars[b].ev.length)return {bar:b,ev:bars[b].ev.length-1};
  return null;
}
/* the event the edit ops (length, dot, triplet, accidental, tie, slide, octave, semitone, ⌫) act on: the selection when it
   still exists, else the most recently placed note = the last event before the cursor in score order (so right after a
   note fills a bar and the cursor sits at {bar+1, ev:0}, it is that note) -> {bar, ev} or null */
function wrEditTarget(bars,cur,sel){
  if(sel&&bars[sel.bar]&&sel.ev>=0&&sel.ev<bars[sel.bar].ev.length)return {bar:sel.bar,ev:sel.ev};
  return wrPrevAt(bars,cur);
}
/* top pitch dia of the nearest sounding event before cur, else the middle line of the clef */
function wrRefDia(bars,cur,clef){
  for(let p=wrPrevAt(bars,cur);p;p=wrPrevAt(bars,p)){const e=bars[p.bar].ev[p.ev];if(!e.rest&&e.ps&&e.ps.length)return e.ps[0].dia}
  return wrTopDia(clef)-4;
}
/* hit-test a point (x, y in wr.lay units: CSS px from the svg's top-left) against the layout.
   barInfo(i) -> {clef, evs}. Result: bar, ev (insert index: the events whose head centre is left of x), dia (snapped,
   in that bar's clef), near (event whose head is nearest in x, if within ~a head width), onEv (near, when the point is
   also on one of its heads, ±1 step; on a rest: within 3 steps of the middle line), line (index in lay.lines). */
/* the empty staff under the music that y falls in, if any */
function wrGhostRow(lay,y){const r=lay&&lay.ghost&&lay.ghost.rows.find(q=>y>=q.y0&&y<q.y1);return r?{staveTopY:r.staveTopY,gap:lay.lines.length?lay.lines[0].lineGap:10}:null}
function wrHit(lay,x,y,barInfo){
  if(!lay||!lay.lines||!lay.lines.length)return null;
  {const G=wrGhostRow(lay,y);if(G){ // the empty staves: the note goes at the end, at the height tapped
    const li=lay.lines.length-1,L=lay.lines[li],B=L.bars[L.bars.length-1];if(!B)return null;
    const info=barInfo(B.i)||{},clef=info.clef||'treble';
    return {bar:B.i,ev:B.evX.length,dia:wrYToDia(y,G.staveTopY,G.gap,clef),line:li,top:G.staveTopY}}}
  const Ls=lay.lines;
  let li=Ls.findIndex(l=>y>=l.y0&&y<l.y1);
  if(li<0)li=y<Ls[0].y0?0:Ls.length-1;
  const L=Ls[li];if(!L.bars.length)return null;
  const B=L.bars.find(b=>x>=b.x0&&x<b.x1)||(x<L.bars[0].x0?L.bars[0]:L.bars[L.bars.length-1]);
  const info=barInfo(B.i)||{},clef=info.clef||'treble',evs=info.evs||[];
  const dia=wrYToDia(y,L.staveTopY,L.lineGap,clef),hw=L.lineGap*1.2;
  let near=-1,nd=1e9;
  B.evX.forEach((ex,k)=>{const d=Math.abs(x-(ex+hw/2));if(d<nd){nd=d;near=k}});
  const out={bar:B.i,ev:B.evX.filter(ex=>ex+hw/2<x).length,dia,line:li};
  if(near>=0&&nd<=hw*1.1){
    out.near=near;
    {const ex=B.evX,nb=Math.min(near>0?ex[near]-ex[near-1]:1e9,near<ex.length-1?ex[near+1]-ex[near]:1e9);
      if(nd<=Math.min(hw*.75,nb*.38))out.col=near}
    const e=evs[near];
    if(e&&nd<=hw*.75){
      const rest=e.rest||!e.ps||!e.ps.length;
      if(rest?Math.abs(dia-(wrTopDia(clef)-4))<=3:e.ps.some(p=>Math.abs(p.dia-dia)<=1))out.onEv=near;
    }
  }
  if(out.onEv!=null)delete out.col;
  return out;
}
/* zoom steps for the −/+ buttons; pinch is free within the same limits */
const WR_ZOOMS=[.75,1,1.25,1.5,2,2.5,3,4];
const wrClampZoom=z=>Math.max(.75,Math.min(4,Math.round(z*100)/100));
function wrZoomStep(z,dir){
  if(dir>0){const n=WR_ZOOMS.find(v=>v>z+1e-6);return n==null?4:n}
  const p=WR_ZOOMS.filter(v=>v<z-1e-6);return p.length?p[p.length-1]:.75;
}
/* key signature (fifths) -> "1♭ — Fa major / Re minor" */
const wrSig=f=>f?Math.abs(f)+(f<0?'♭':'♯'):'no ♯/♭';
function wrKeyName(f,abc){
  const maj=wrMod7(4*f),min=wrMod7(maj+5),N=wrStepNames(abc);
  const acc=(lo,hi)=>f>=hi?'♯':f<=lo?'♭':'';
  return wrSig(f)+' — '+N[maj]+acc(-2,6)+' major / '+N[min]+acc(-5,3)+' minor';
}
/* custom time signature -> [n, d] or null (n 1..32 whole, d one of 2 4 8 16) */
function wrParseTs(n,d){
  n=Number(n);d=Number(d);
  return Number.isInteger(n)&&n>=1&&n<=32&&[2,4,8,16].includes(d)?[n,d]:null;
}
/* pickup beats typed by the user -> beats on a quarter-beat grid, 0 when none or not shorter than a full bar (cap) */
function wrPickupBeats(v,cap){
  const b=Math.round(Number(v)*4)/4;
  return Number.isFinite(b)&&b>0&&b<cap?b:0;
}
/* where a section name goes: the edit target, except that with the cursor at the start of a bar and nothing selected it
   is the cursor's bar (its first event), not the note before it in the previous bar */
function wrSecTarget(bars,cur,sel){
  const hasSel=sel&&bars[sel.bar]&&sel.ev>=0&&sel.ev<bars[sel.bar].ev.length;
  if(!hasSel&&cur.ev===0&&cur.bar<bars.length)return {bar:cur.bar,ev:0};
  return wrEditTarget(bars,cur,sel)||{bar:Math.min(cur.bar,bars.length-1),ev:0};
}
/* which version a saved doc opens in Write: 'score' (made in Write, notes unchanged since), 'changed' (made in Write,
   then changed in Tabs) or 'rebuild' (no sheet yet). curPrint: melPrint of the doc's current notes */
function wrOpenChoice(doc,curPrint){
  if(!doc||!doc.score||!doc.score.bars||!doc.score.bars.length||!doc.scorePrint)return 'rebuild';
  return doc.scorePrint===curPrint?'score':'changed';
}
/* the saved tab is the user's own fingering when it differs from the engine's tab for the same notes (spacing ignored);
   an empty saved tab has nothing to lose */
const wrTabNorm=t=>String(t||'').trim().split(/\s+/).filter(Boolean).join(' ');
function wrHandMade(savedTab,engineTab){
  const a=wrTabNorm(savedTab);
  return !!a&&a!==wrTabNorm(engineTab);
}
/* look-only symbols (ev.look) of the old sheet carried onto a rebuilt one, bar by bar where a bar's notes still match
   (pitches and lengths). Old bars are taken in playing order (oldOrder, e.g. KScore.playOrder) since a rebuild writes
   repeats in full; a bar is looked for a few bars ahead so one inserted or removed bar does not lose the rest. */
function wrCarryLook(oldScore,oldOrder,newScore){
  const sig=b=>JSON.stringify(b.ev.map(e=>[e.rest||!e.ps?0:e.ps.map(p=>p.m),e.base,e.dots||0,e.tup||0]));
  const olds=oldOrder.map(i=>oldScore.bars[i]),oSig=olds.map(sig),out=structuredClone(newScore);
  let j=0;
  out.bars.forEach(b=>{
    const s=sig(b);
    for(let k=j;k<olds.length&&k<j+4;k++){
      if(oSig[k]!==s)continue;
      olds[k].ev.forEach((e,x)=>{if(e.look)b.ev[x].look=structuredClone(e.look)});
      j=k+1;return;
    }
  });
  return out;
}
/* the saved-song doc for a Write save. ex: the doc being updated (null for a new song); mel: toMel(score).
   o: {title, tuning (app tuning, for new songs), oldMel (ex's notes, from its mel or its tab), now, melPrint, melPack,
   fitTab(mel, tuning, {oct, chordMode}) -> tab text or ''}. Other fields of ex are kept; the tab is re-fitted for the
   doc's tab tuning (tabTuning, else tuning; kept) only when the notes changed. */
function wrSongDoc(ex,score,mel,o){
  const d=ex?{...ex}:{tuning:{...o.tuning},tabTuning:{...o.tuning},chords:'',chordPins:{},oct:null,
    chordMode:mel.some(x=>x[0].length>1)?'together':'melody',by:'Written in KomuzLab',tab:''};
  delete d.id;
  const print=o.melPrint(mel),changed=!ex||!o.oldMel||!o.oldMel.length||o.melPrint(o.oldMel)!==print;
  d.title=o.title;d.score=score;d.scorePrint=print;d.mel=o.melPack(mel);d.tempo=score.tempo;d.updated=o.now;
  if(changed){const tt=d.tabTuning||d.tuning;d.tab=o.fitTab(mel,tt,{oct:d.oct,chordMode:d.chordMode})||'';d.tabTuning={...tt}}
  return d;
}
/* The playing schedule from startBar: [{t (s from start), dur (s), ps:[midi, high->low], bar, ev}], repeats and endings
   played out (KScore.playOrder, from the first time startBar is played). Rests are silent; a tie to the next event with
   the same pitches (in the next played bar) lengthens one entry instead of sounding again; tempo is quarter = N, per bar. */
function wrSchedule(score,startBar){
  const K=KScore,order=K.playOrder(score);
  let from=order.indexOf(startBar||0);
  if(from<0){from=order.findIndex(b=>b>=(startBar||0));if(from<0)from=0}
  const out=[];let t=0,tied=false,prevBi=-1,last=null;
  for(let oi=from;oi<order.length;oi++){
    const bi=order[oi],bar=score.bars[bi],spb=60/(K.ctx(score,bi).tempo||90);
    if(oi>from&&bi!==prevBi+1)tied=false; // a repeat jump: a tie never reaches the jumped-to note
    prevBi=bi;
    bar.ev.forEach((ev,k)=>{
      const d=K.evBeats(ev)*spb;
      if(ev.rest||!ev.ps||!ev.ps.length){tied=false;t+=d;return}
      const ps=ev.ps.map(p=>p.m).sort((a,b)=>b-a);
      if(tied&&last&&last.ps.length===ps.length&&last.ps.every((m,j)=>m===ps[j]))last.dur+=d;
      else{last={t,dur:d,ps,bar:bi,ev:k};out.push(last)}
      tied=!!ev.tie;t+=d;
    });
  }
  return out;
}
/* the bar ▶ starts from: the cursor's bar when it has something written; when it is empty or past the end (as right
   after a bar fills), the last bar before it with something written; else bar 0 */
function wrPlayStart(score,cur){
  const n=score.bars.length;let b=Math.max(0,Math.min(cur.bar,n-1));
  while(b>0&&!score.bars[b].ev.length)b--;
  return b;
}
/* where a Write save goes: byId, the song the sheet came from, is updated; a song found only by its title (byTitle) is
   another song, so the user is asked first. -> {ex, ask} */
function wrSaveTarget(byId,byTitle){
  if(byId)return {ex:byId,ask:false};
  return byTitle?{ex:byTitle,ask:true}:{ex:null,ask:false};
}
/* a title not in titles (case ignored): t itself, else "t (2)", "t (3)"… (a "(n)" already on t is counted on from) */
function wrFreeTitle(t,titles){
  const has=x=>titles.some(y=>String(y||'').toLowerCase()===x.toLowerCase());
  if(!has(t))return t;
  const m=/^(.*) \((\d+)\)$/.exec(t),base=m?m[1]:t;let k=m?+m[2]+1:2;
  while(has(base+' ('+k+')'))k++;
  return base+' ('+k+')';
}
/* one finger on the staff: travelling more than 3 staff steps (step px each) within the first 150 ms is a flick to
   scroll the page, not a pitch drag; slower drags keep picking the pitch. dx, dy: px from the touch-down, dt: ms */
function wrIsFlick(dx,dy,dt,step){return dt<=150&&Math.hypot(dx,dy)>3*step}
/* tracked pointers ({t: ms of their last event}) not heard from for over 1 s at now: their up/cancel was lost */
function wrStalePtrs(ptrs,now){const out=[];for(const [id,p] of ptrs)if(now-p.t>1000)out.push(id);return out}
/* range selection. A gap is a cursor position counted in events from the start of the score (0 = before the first
   event); a range is {a, b}: the anchor event and the other end, either order. */
const wrFlat=bars=>{const out=[];bars.forEach((bar,i)=>bar.ev.forEach((_,k)=>out.push({bar:i,ev:k})));return out};
function wrGapOf(bars,cur){
  let g=0;const bi=Math.min(cur.bar,bars.length-1);
  for(let i=0;i<bi;i++)g+=bars[i].ev.length;
  return g+(bi<cur.bar?bars[bi].ev.length:Math.min(cur.ev,bars[bi].ev.length));
}
/* the cursor position of gap g: after event g-1, in that event's bar */
function wrGapPos(bars,g){
  const f=wrFlat(bars);g=Math.max(0,Math.min(g,f.length));
  if(!g)return {bar:0,ev:0};
  const p=f[g-1];return {bar:p.bar,ev:p.ev+1};
}
/* the events between the anchor gap and the focus gap -> {a (anchor side), b} or null when they meet */
function wrGapRange(bars,anchor,focus){
  if(anchor===focus)return null;
  const f=wrFlat(bars);
  return anchor<focus?{a:f[anchor],b:f[focus-1]}:{a:f[anchor-1],b:f[focus]};
}
const wrCmp=(p,q)=>p.bar-q.bar||p.ev-q.ev;
function wrInRange(r,bar,ev){
  if(!r||!r.a||!r.b)return false;
  const [lo,hi]=wrCmp(r.a,r.b)<=0?[r.a,r.b]:[r.b,r.a],p={bar,ev};
  return wrCmp(p,lo)>=0&&wrCmp(p,hi)<=0;
}
/* the mouse band from p0 to p1 (lay units): on every line the rectangle spans (lines by y, as wrHit picks them), the
   events whose head centre lies in its x-span; the range runs from the first to the last of them in reading order
   -> {a, b} or null */
function wrBandRange(lay,p0,p1){
  if(!lay||!lay.lines||!lay.lines.length)return null;
  const Ls=lay.lines,line=y=>{const i=Ls.findIndex(l=>y>=l.y0&&y<l.y1);return i>=0?i:(y<Ls[0].y0?0:Ls.length-1)};
  const l0=Math.min(line(p0.y),line(p1.y)),l1=Math.max(line(p0.y),line(p1.y)),x0=Math.min(p0.x,p1.x),x1=Math.max(p0.x,p1.x);
  const hits=[];
  Ls.forEach((L,li)=>{
    if(li<l0||li>l1)return;
    const hw=L.lineGap*1.2;
    for(const B of L.bars)B.evX.forEach((ex,k)=>{
      const cx=ex+hw/2;
      if(cx>=x0&&cx<=x1)hits.push({bar:B.i,ev:k});
    });
  });
  return hits.length?{a:hits[0],b:hits[hits.length-1]}:null;
}
/* is (x, y) (lay units) where a click enters a note: inside a bar (not the clef/key margin at the line start), on the staff
   or up to 3 ledger lines off it */
function wrInStaffBand(lay,x,y){
  const G=wrGhostRow(lay,y);if(G)return y>=G.staveTopY-3*G.gap&&y<=G.staveTopY+7*G.gap;
  const L=lay&&lay.lines&&lay.lines.find(l=>y>=l.y0&&y<l.y1);if(!L)return false;
  if(L===lay.lines[lay.lines.length-1]&&L.bars.length&&x>=L.bars[L.bars.length-1].x1)return y>=L.staveTopY-3*L.lineGap&&y<=L.staveTopY+7*L.lineGap; // the empty bars after the end
  const top=L.staveTopY-3*L.lineGap,bot=L.staveTopY+7*L.lineGap;
  if(y<top||y>bot)return false;
  return L.bars.some((B,j)=>x>=(j?B.x0:Math.max(B.x0,B.nx0))&&x<B.x1); // the line's clef/key margin enters nothing
}
/* the clipboard as text for other apps: 'Re5 q · rest 8. · Si♭4+Re4 h' */
function wrClipText(clip){
  return clip.events.map(e=>{
    const len=e.base+(e.dots?'.':'')+(e.tup?'3':'');
    if(e.rest||!e.ps||!e.ps.length)return 'rest '+len;
    return e.ps.map(p=>wrNoteName(p.dia,p.m-12*(Math.floor(p.dia/7)+1)-[0,2,4,5,7,9,11][wrMod7(p.dia)])).join('+')+' '+len;
  }).join(' · ');
}
/* wr-pure:end */
/* x extent of formatted VexFlow notes, from their tick contexts (no stave needed) */
function wrSpan(notes){
  let a=1e9,b=-1e9;
  for(const n of notes){
    const x=n.getTickContext().getX(),m=n.getMetrics();
    a=Math.min(a,x-(m.modLeftPx||0)-(m.leftDisplacedHeadPx||0));
    b=Math.max(b,x+m.notePx+(m.modRightPx||0)+(m.rightDisplacedHeadPx||0));
  }
  return notes.length?b-a:0;
}
const wrBadge=(f)=>f?Math.abs(f)+(f<0?'♭':'♯'):'no ♯/♭';
function wrInfo(){
  const s=wr.score;if(!s)return;
  const b=Math.min(wr.cur.bar,s.bars.length-1),c=KScore.ctx(s,b);
  $('wrInfo').textContent=c.ts[0]+'/'+c.ts[1]+' · '+wrBadge(c.key)+' · bar '+(b+1)+' of '+s.bars.length;
}
function wrSaveDraft(){lsSet('komuz-write-draft',{score:wr.score,cur:wr.cur,songId:wr.songId,dirty:wr.dirty,title:$('wrTitle').value})}
/* next = {score, cur?} as the KScore ops return it, or a bare Score */
/* auto-fix bars: after an edit, notes flow forward or back across bar lines so every bar is full (the last may be
   short); a note that crosses a bar line is split and tied. Only plain sheets: one time signature, key and clef, no
   repeats, endings, bar sections or triplets (else the sheet is left as it is and shows the bar in red). */
function wrReflow(sc,cur){
  const B=sc.bars,E=1e-6;if(!B.length)return null;
  for(let i=1;i<B.length;i++)for(const k of ['ts','key','clef','sec','repStart','repEnd','ending','tempo'])if(B[i][k]!=null)return null;
  if(B[0].repStart||B[0].repEnd||B[0].ending||B.some(b=>b.ev.some(e=>e.tup)))return null;
  let bad=false;for(let i=0;i<B.length;i++){const st=KScore.barStatus(sc,i).state;if(st!=='ok'){bad=true;break}}
  if(!bad&&!(B.length>1&&!B[B.length-1].ev.length&&!(cur&&cur.bar===B.length-1)))return null;
  const ts=B[0].ts||[4,4],full=ts[0]*4/ts[1];
  let ci=0;if(cur){for(let i=0;i<cur.bar&&i<B.length;i++)ci+=B[i].ev.length;ci+=cur.ev}
  // tied pieces of one note (same pitches) join back when they make a single written value; the packing below splits again where needed
  const flat=[];for(const e of B.flatMap(b=>b.ev)){const p=flat[flat.length-1];
    if(p&&p.tie&&!e.rest&&!p.rest&&p.ps&&e.ps&&p.ps.map(q=>q.m).join()===e.ps.map(q=>q.m).join()&&!e.sec){const v=KScore.splitBeats(KScore.evBeats(p)+KScore.evBeats(e));
      if(v&&v.length===1){const m=structuredClone(p);m.base=v[0].base;m.dots=v[0].dots;if(e.tie)m.tie=true;else delete m.tie;flat[flat.length-1]=m;if(ci>=flat.length)ci--;continue}}
    flat.push(e)}
  const first=Object.assign({},structuredClone(B[0]),{ev:[]}),out=[first];let bar=first,cap=KScore.barCap(sc,0),used=0,newCi=null,k=0;
  const next=()=>{bar={ev:[]};out.push(bar);cap=full;used=0};
  for(const e0 of flat){
    if(k===ci&&newCi==null)newCi={bar:out.length-1+(cap-used<=E?1:0),ev:cap-used<=E?0:bar.ev.length};
    k++;let d=KScore.evBeats(e0),e=structuredClone(e0),firstPart=true;
    while(d>E){
      if(cap-used<=E)next();
      const room=cap-used;
      if(d<=room+E){bar.ev.push(e);used+=d;break}
      const a=KScore.splitBeats(room),b=KScore.splitBeats(d-room);
      if(!a||!b)return null; // a length that cannot be written: leave the sheet alone
      const note=!e.rest&&e.ps&&e.ps.length;
      a.forEach(v=>{const x=structuredClone(e);x.base=v.base;x.dots=v.dots;if(!firstPart){delete x.sec;delete x.look}if(note)x.tie=true;bar.ev.push(x);firstPart=false});
      used=cap;d-=room;
      // what is left keeps the original tie out of the event; parts of a rest stay rests
      e=structuredClone(e0);delete e.sec;delete e.look;
      if(d>E&&b.length===1){e.base=b[0].base;e.dots=b[0].dots}
      else if(d>E){ // more than one value left: write them now, bar by bar, through the loop again
        const parts=b.map(v=>({...structuredClone(e),base:v.base,dots:v.dots}));
        for(let q=0;q<parts.length;q++){const x=parts[q],dx=KScore.evBeats(x);if(cap-used<=E)next();
          if(note&&(q<parts.length-1||e0.tie))x.tie=true;else delete x.tie;bar.ev.push(x);used+=dx}
        d=0;break}
    }
  }
  if(newCi==null)newCi={bar:out.length-1,ev:bar.ev.length};
  while(out.length>1&&!out[out.length-1].ev.length&&newCi.bar<out.length-1)out.pop();
  const r=KScore.respell({...structuredClone(sc),bars:out});
  newCi.bar=Math.min(newCi.bar,out.length-1);newCi.ev=Math.min(newCi.ev,out[newCi.bar].ev.length);
  return {score:r,cur:newCi};
}
function wrPush(next){
  let n=next&&next.bars?{score:next}:next;
  if(!n||!n.score)return;
  // the selection follows its notes through the auto-fix: they are tagged, packed, then found again
  let keep=null;
  try{const sc=n.score,ra=wr.range,ok=q=>q&&sc.bars[q.bar]&&sc.bars[q.bar].ev[q.ev];
    if(ra&&ok(ra.a)&&ok(ra.b)){const tagged=structuredClone(sc);KScore.rangeList(tagged,ra.a,ra.b).forEach(q=>{tagged.bars[q.bar].ev[q.ev]._sel=1});
      const rf=wrReflow(tagged,n.cur||wr.cur);
      if(rf){const pos=[];rf.score.bars.forEach((b,bi)=>b.ev.forEach((e,ei)=>{if(e._sel){pos.push({bar:bi,ev:ei});delete e._sel}}));n={score:rf.score,cur:rf.cur};if(pos.length)keep={a:pos[0],b:pos[pos.length-1]}}}
    else{const rf=wrReflow(sc,n.cur||wr.cur);if(rf)n={score:rf.score,cur:rf.cur}}}catch(e){console.warn('Write: auto-fix bars skipped',e)}
  wrPlayStop();
  wr.undo.push({score:wr.score,cur:wr.cur});if(wr.undo.length>200)wr.undo.shift();
  wr.redo=[];wr.score=n.score;
  if(n.cur)wr.cur=n.cur;
  wr.cur={bar:Math.min(wr.cur.bar,wr.score.bars.length-1),ev:wr.cur.ev};
  wr.cur.ev=Math.min(wr.cur.ev,wr.score.bars[wr.cur.bar].ev.length);
  wr.dirty=true;if(keep){wr.range=keep;wr.rgap=null}
  wrSaveDraft();renderWrite(); // renderWrite never throws; the draft is saved first anyway
}
/* the pop-up for an unsaved sheet: Open it, Later (it stays aside), or Discard (asks first) */
function wrPendingAsk(){const pend=lsGet('komuz-write-pending')||[],d=pend[0],dl=$('wrDraftDlg');if(!d||dl.open)return;
  const bars=d.score.bars.length,notes=d.score.bars.reduce((a,b)=>a+b.ev.length,0);
  $('wrDraftName').textContent=d.title?'“'+d.title+'”':'A sheet without a name';
  $('wrDraftMeta').textContent=notes+(notes===1?' note':' notes')+' in '+bars+(bars===1?' bar':' bars')+(pend.length>1?' · '+(pend.length-1)+' more after this one':'');
  $('wrDraftMain').hidden=false;$('wrDraftSure').hidden=true;dl.showModal()}
function wrPendingDrop(){const pend=lsGet('komuz-write-pending')||[];pend.shift();lsSet('komuz-write-pending',pend)}
$('wrDraftOpen').onclick=()=>{const d=(lsGet('komuz-write-pending')||[])[0];$('wrDraftDlg').close();if(!d)return;wrPendingDrop();wrLoad(d.score,{songId:d.songId,dirty:true,title:d.title})};
$('wrDraftLater').onclick=()=>$('wrDraftDlg').close();
$('wrDraftDel').onclick=()=>{$('wrDraftMain').hidden=true;$('wrDraftSure').hidden=false;$('wrDraftNo').focus()};
$('wrDraftNo').onclick=()=>{$('wrDraftMain').hidden=false;$('wrDraftSure').hidden=true};
$('wrDraftYes').onclick=()=>{wrPendingDrop();$('wrDraftDlg').close();setTimeout(wrPendingAsk,150)};
function openWrite(){
  if(!wr.score){
    const d=lsGet('komuz-write-draft');
    wr.score=KScore.newScore();wr.cur={bar:0,ev:0};
    const has=d&&d.score&&d.score.bars&&d.score.bars.some(b=>b.ev&&b.ev.length);
    // an unsaved sheet from last time is kept aside (komuz-write-pending, newest first) so the new sheet cannot overwrite it
    if(has&&d.dirty){const pend=(lsGet('komuz-write-pending')||[]).filter(x=>JSON.stringify(x.score)!==JSON.stringify(d.score));pend.unshift(d);lsSet('komuz-write-pending',pend.slice(0,5));lsSet('komuz-write-draft',null)}
    if(view==='write')setTimeout(()=>{if(typeof crRender==='function')crRender()},0); // shown as Unsaved books in Your songs, no popup
  }
  wrInfo();
  if(window.Vex&&Vex.Flow){renderWrite();return}
  $('wrMsg').hidden=false;$('wrMsg').textContent='Loading the sheet…';$('wrRetry').hidden=true;
  loadVexFlow().then(()=>{$('wrMsg').hidden=true;if(view==='write')renderWrite()},
    ()=>{$('wrMsg').textContent='The sheet could not load. Check the connection and try again.';$('wrRetry').hidden=false});
}
function wrColors(){
  const cs=getComputedStyle(document.documentElement),t=(n,f)=>cs.getPropertyValue(n).trim()||f;
  return {ink:t('--ink','#2A211C'),muted:t('--muted','#756559'),blue:t('--accent','#8A3B2E'),red:t('--danger','#B3261E')};
}
function wrAlpha(c,a){
  const m=/^#([0-9a-f]{6})$/i.exec(c);
  if(!m)return c;
  const n=parseInt(m[1],16);return 'rgba('+(n>>16)+','+((n>>8)&255)+','+(n&255)+','+a+')';
}
/* build the VexFlow notes of bar i. prevEv: the last event of bar i-1 (for ties into this bar) */
function wrBarNotes(VF,s,i,prevEv){
  const bar=s.bars[i],c=KScore.ctx(s,i),clef=c.clef,sel=wr.sel,col=wrColors();
  const notes=bar.ev.map((ev,k)=>{
    let n;
    const rest=ev.rest||!ev.ps||!ev.ps.length;
    if(rest)n=new VF.StaveNote({keys:[clef==='bass'?'d/3':'b/4'],duration:ev.base+'r',dots:ev.dots||0,clef});
    else{
      const ps=ev.ps.slice().reverse(); // low -> high
      n=new VF.StaveNote({keys:ps.map(p=>wrVfKey(p.dia)),duration:ev.base,dots:ev.dots||0,clef,auto_stem:true});
      const prev=k?bar.ev[k-1]:prevEv,tiedIn=prev&&prev.tie&&!prev.rest&&prev.ps;
      ps.forEach((p,j)=>{
        if(p.shown==null||WR_ACC[p.shown]==null)return;
        if(tiedIn&&prev.ps.some(q=>q.m===p.m))return; // a tied-over note never repeats its accidental
        n.addModifier(new VF.Accidental(WR_ACC[p.shown]),j);
      });
    }
    if(ev.dots)VF.Dot.buildAndAttach([n],{all:true});
    if((sel&&sel.bar===i&&sel.ev===k)||wrInRange(wr.range,i,k))n.setStyle({fillStyle:col.blue,strokeStyle:col.blue});
    return n;
  });
  const tuplets=wrTupGroups(bar.ev,KScore.evBeats).map(g=>({g,notes:g.map(k=>notes[k])}));
  tuplets.forEach(t=>{t.vf=new VF.Tuplet(t.notes,{num_notes:3,notes_occupied:2})});
  let voice=null,beams=[];
  if(notes.length){
    const ts=c.ts,group=ts[1]===8&&ts[0]%3===0?new VF.Fraction(3,8):new VF.Fraction(1,4);
    beams=VF.Beam.generateBeams(notes,{groups:[group]});
    voice=new VF.Voice({num_beats:ts[0],beat_value:ts[1]}).setMode(VF.Voice.Mode.SOFT);
    voice.addTickables(notes);
  }
  // look-only symbols (after beaming, so the stem direction is final)
  bar.ev.forEach((ev,k)=>{
    const L=ev.look,n=notes[k];if(!L)return;
    const up=n.getStemDirection&&n.getStemDirection()===1,P=VF.Modifier.Position;
    if(L.ferm)n.addModifier(new VF.Articulation('a@a').setPosition(P.ABOVE),0);
    if(L.acc)n.addModifier(new VF.Articulation('a>').setPosition(up?P.BELOW:P.ABOVE),0);
    if(L.stacc)n.addModifier(new VF.Articulation('a.').setPosition(up?P.BELOW:P.ABOVE),0);
    if(L.dyn){const a=new VF.Annotation(String(L.dyn));a.setFont('Geist, system-ui, sans-serif',12,'600','normal');a.setVerticalJustification(VF.Annotation.VerticalJustify.BOTTOM);n.addModifier(a,0)}
  });
  return {notes,voice,beams,tuplets,ctx:c};
}
/* which stave modifiers bar i shows */
function wrBarMods(s,i,lineStart){
  const bar=s.bars[i],c=KScore.ctx(s,i),p=i?KScore.ctx(s,i-1):null;
  const clefCh=i===0||(bar.clef!=null&&bar.clef!==p.clef),keyCh=i===0||(bar.key!=null&&bar.key!==p.key);
  const tsCh=i===0||(bar.ts!=null&&(bar.ts[0]!==p.ts[0]||bar.ts[1]!==p.ts[1]));
  return {clef:lineStart||clefCh?c.clef:null,key:lineStart||keyCh?c.key:null,cancel:keyCh&&p&&p.key!==c.key?p.key:null,ts:tsCh?c.ts:null};
}
function wrMakeStave(VF,x,y,w,s,i,lineStart,col){
  const bar=s.bars[i],m=wrBarMods(s,i,lineStart);
  const st=new VF.Stave(x,y,w,{space_above_staff_ln:0,space_below_staff_ln:0,fill_style:col?col.ink:'#2A211C'});
  if(m.clef)st.addClef(m.clef);
  if(m.key!=null&&(m.key!==0||m.cancel!=null))st.addKeySignature(wrKeySpec(m.key),m.cancel!=null?wrKeySpec(m.cancel):undefined);
  if(m.ts)st.addTimeSignature(m.ts[0]+'/'+m.ts[1]);
  if(bar.repStart)st.setBegBarType(VF.Barline.type.REPEAT_BEGIN);
  if(bar.repEnd)st.setEndBarType(VF.Barline.type.REPEAT_END);
  else if(i===s.bars.length-1)st.setEndBarType(VF.Barline.type.END);
  return st;
}
/* the event after (bar i, event k), crossing into the next bar */
function wrNextEv(s,i,k){
  if(k+1<s.bars[i].ev.length)return {bar:i,ev:k+1};
  for(let b=i+1;b<s.bars.length;b++)if(s.bars[b].ev.length)return b===i+1?{bar:b,ev:0}:null;
  return null;
}
/* draws the score; never throws. A bar VexFlow rejects is drawn as an empty red stave with a note, the rest as usual. */
function renderWrite(){
  let lay=null;
  try{lay=wrDraw()}
  catch(e){
    console.error('Write: drawing failed',e);
    wr.lay=null; // the old map no longer matches the score: no hit-testing until the next good draw
    $('wrMsg').hidden=false;$('wrMsg').textContent='The sheet could not be drawn. Your notes are kept; undo the last change or try again.';
    wrSyncPal();
    return null;
  }
  wrSyncPal();
  if(lay){
    const bad=lay.lines.flatMap(l=>l.bars).filter(b=>b.bad).map(b=>b.i+1);
    $('wrMsg').hidden=!bad.length;
    if(bad.length)$('wrMsg').textContent=(bad.length>1?'Bars '+bad.join(', ')+' could':'Bar '+bad[0]+' could')+' not be drawn. The notes are kept; undo or change them.';
  }
  return lay;
}
function wrDraw(){
  const box=$('wrStaff'),VF=window.Vex&&Vex.Flow,s=wr.score;
  if(!VF||!s||!box)return null;
  const cw=box.clientWidth||wrW;
  if(!cw)return null;
  wrW=cw;
  // a page, not the screen: every line is WR_PAGE wide with a set number of bars, the page is scaled to fit, zoom on top
  const W=WR_PAGE,z=Math.min(1,(cw-2)/(W+2))*(wr.zoom||1),col=wrColors(),SP=10;
  // 1. measure every bar: fixed (modifiers + barlines) and minimum note width, at a line start and mid-line
  const built=[],meas=s.bars.map((bar,i)=>{
    let b,nw=36;
    try{
      b=wrBarNotes(VF,s,i,i?s.bars[i-1].ev[s.bars[i-1].ev.length-1]:null);
      if(b.voice){const f=new VF.Formatter();f.joinVoices([b.voice]);f.format([b.voice],1);const top=KScore.ctx(s,i).clef==='bass'?26:38,led=bar.ev.filter(e=>(e.ps||[]).some(p=>p.dia>top+1||p.dia<top-9)).length;
        nw=wrBarNoteWidth(wrSpan(b.notes),b.notes.length,b.notes.filter(n=>n.hasFlag&&n.hasFlag()).length,led)}
    }catch(e){console.warn('Write: bar '+(i+1)+' cannot be drawn',e);b={bad:true,notes:[],voice:null,beams:[],tuplets:[]};nw=110}
    built[i]=b;
    const fx=ls=>{try{const st=wrMakeStave(VF,0,0,1000,s,i,ls);return st.getNoteStartX()+(1000-st.getNoteEndX())}catch(e){b.bad=true;return 20}};
    const f0=fx(true),f1=fx(false);
    return {start:f0+nw,mid:f1+nw,f0,f1};
  });
  const lines=wrPackFixed(meas,s);
  // 2. vertical room per line
  const extent=(from,to)=>{
    let hi=-1e9,lo=1e9,text=false,volta=false,below=false,above=false;
    for(let i=from;i<to;i++){
      const bar=s.bars[i],cl=KScore.ctx(s,i).clef,top=cl==='bass'?26:38,bot=top-8;
      if(bar.sec||(bar.tempo&&i>0))text=true;
      if(bar.ending)volta=true;
      for(const ev of bar.ev){
        if(ev.sec)text=true;
        if(ev.look&&(ev.look.ferm||ev.look.acc||ev.look.stacc||ev.look.slur))above=true;
        if(ev.look&&ev.look.dyn)below=true;
        if(ev.tup)above=true;
        for(const p of ev.ps||[]){hi=Math.max(hi,p.dia-top);lo=Math.min(lo,p.dia-bot)}
      }
    }
    const nu=Math.max(22,hi*SP/2+28)+(above?12:0),dn=Math.max(24,-lo*SP/2+30)+(below?18:0);
    return {nu,text,volta,up:nu+(volta?24:0)+(text?18:0)+4,dn};
  };
  let y=4;
  const L=lines.map((ln,li)=>{
    const e=extent(ln.from,ln.to),o={from:ln.from,to:ln.to,y0:y,top:y+e.up,e};
    y=o.top+4*SP+e.dn;o.y1=y;
    const idx=[];for(let i=ln.from;i<ln.to;i++)idx.push(i);
    const mins=idx.map((i,k)=>k?meas[i].mid:meas[i].start),fixed=idx.map((i,k)=>k?meas[i].f1:meas[i].f0);
    o.w=wrStretch(mins,fixed,W*idx.length/ln.n,false); // a short last line keeps the same bar length
    return o;
  });
  // two empty staves under the last line, drawn only (not bars of the song), so writing never sits on the bottom edge
  const GH=[];for(let k=0;k<2;k++){const top=y+30;GH.push(top);y=top+4*SP+30}
  const full=Math.max(W,...L.map(o=>o.w.reduce((a,b)=>a+b,0)))+2,H=y+8;
  // 3. draw
  box.innerHTML='';
  const R=new VF.Renderer(box,VF.Renderer.Backends.SVG);
  R.resize(Math.ceil(full*z-.01),Math.ceil(H*z));
  const g=R.getContext();g.scale(z,z);
  g.setFillStyle(col.ink);g.setStrokeStyle(col.ink);
  const svg=box.querySelector('svg');if(svg){svg.style.display='block';svg.setAttribute('role','img');svg.setAttribute('aria-label','Sheet music, '+s.bars.length+' bars')}
  const lay={zoom:z,width:full*z,height:H*z,lines:[]},where=[],staves=[];
  const text=(str,x,yy,size,weight,colr,style)=>{g.save();g.setFont('Geist, system-ui, sans-serif',size,weight||'normal','normal');g.setFillStyle(colr);g.fillText(str,x,yy);g.restore()};
  L.forEach((o,li)=>{
    const ll={y0:o.y0*z,y1:o.y1*z,staveTopY:o.top*z,lineGap:SP*z,bars:[]};
    let x=1;
    for(let i=o.from;i<o.to;i++){
      const w=o.w[i-o.from],bar=s.bars[i],b=built[i];
      const stt=KScore.barStatus(s,i);
      const tinted=stt.state!=='ok'||b.bad;
      if(tinted){g.save();g.setFillStyle(wrAlpha(col.red,.13));g.fillRect(x,o.top-12,w,4*SP+24);g.restore()}
      // everything VexFlow draws for this bar goes in one group, so a failure part-way can be taken out again
      const depth=g.groups?g.groups.length:0,grp=g.openGroup('wrbar');
      let st=null,evX,els=[];
      try{
      if(b.bad)throw new Error('bar could not be built');
      st=wrMakeStave(VF,x,o.top,w,s,i,i===o.from,col);
      if(bar.ending){
        const same=j=>j>=0&&j<s.bars.length&&s.bars[j].ending===bar.ending,T=VF.Volta.type;
        const segStart=!(i>o.from&&same(i-1)),segEnd=!(i+1<o.to&&same(i+1)),closed=!same(i+1)&&bar.ending===1;
        const fresh=!same(i-1); // a run continued from the line before has no left hook
        const tp=segStart&&fresh?(segEnd&&closed?T.BEGIN_END:T.BEGIN):(segEnd&&closed?T.END:T.MID);
        const vTop=o.y0+(o.e.text?18:0)+2;
        st.setVoltaType(tp,segStart&&fresh?bar.ending+'.':'',vTop-(o.top-60));
      }
      st.setContext(g).draw();
      if(b.voice){
        new VF.Formatter().joinVoices([b.voice]).format([b.voice],st.getNoteEndX()-st.getNoteStartX()-12);
        b.voice.draw(g,st);
        b.beams.forEach(bm=>bm.setContext(g).draw());
        b.tuplets.forEach(t=>t.vf.setContext(g).draw());
      }
      evX=b.notes.map(n=>n.getAbsoluteX()*z);
      els=b.notes.map(n=>{try{return n.getSVGElement()||null}catch(e){return null}});
      if(evX.some(v=>!isFinite(v)))throw new Error('bad note positions');
      }catch(e){
        if(!b.bad)console.warn('Write: bar '+(i+1)+' cannot be drawn',e);
        if(g.groups)while(g.groups.length>depth+1)g.closeGroup();
        while(grp.firstChild)grp.removeChild(grp.firstChild);
        b.bad=true;b.notes=[];b.voice=null;b.beams=[];b.tuplets=[];
        if(!tinted){g.save();g.setFillStyle(wrAlpha(col.red,.13));g.fillRect(x,o.top-12,w,4*SP+24);g.restore()}
        g.setFillStyle(col.ink);g.setStrokeStyle(col.ink);
        st=new VF.Stave(x,o.top,w,{space_above_staff_ln:0,space_below_staff_ln:0,fill_style:col.ink});
        st.setContext(g).draw();
        text('This bar could not be drawn',st.getX()+8,o.top+4*SP+14,12,'normal',col.red);
        evX=wrFallbackX(bar.ev.length,(st.getX()+12)*z,(st.getX()+w-8)*z);
      }
      if(g.groups)while(g.groups.length>depth)g.closeGroup();
      staves[i]=st;
      ll.bars.push({i,x0:x*z,x1:(x+w)*z,nx0:st.getNoteStartX()*z,nx1:st.getNoteEndX()*z,evX,els:b.bad?[]:els,bad:b.bad||undefined});
      where[i]=li;
      // section names: the bar's above its start, an event's above that event
      const ty=o.y0+13;
      let tx=i===o.from?x+2:x+6;
      if(i===o.from)text(String(i+1),x+1,o.top-Math.min(o.e.nu,16)+2,9,'normal',col.muted);
      if(bar.sec){text(bar.sec,tx,ty,11,'bold',col.blue);tx+=bar.sec.length*7+10}
      if(bar.tempo&&i>0)text('♩ = '+bar.tempo,tx,ty,11,'normal',col.ink);
      bar.ev.forEach((ev,k)=>{
        if(ev.sec)text(ev.sec,evX[k]/z-2,ty,11,'bold',col.blue);
        if(ev.chord)text(ev.chord,evX[k]/z-2,o.top-6,11,'bold',col.blue);
        if(ev.lyric)text(ev.lyric,evX[k]/z-2,o.top+4*SP+20,10,'normal',col.ink);
      });
      x+=w;
    }
    lay.lines.push(ll);
  });
  // ties (half ties at line breaks), slides, slurs
  const noteAt=p=>p&&built[p.bar]&&built[p.bar].notes[p.ev];
  const safe=f=>{const d=g.groups?g.groups.length:0;try{f()}catch(e){console.warn('Write: a tie, slide or slur cannot be drawn',e);if(g.groups)while(g.groups.length>d)g.closeGroup()}};
  s.bars.forEach((bar,i)=>bar.ev.forEach((ev,k)=>safe(()=>{
    if(built[i].bad||ev.rest||!ev.ps||!ev.ps.length)return;
    const nx=wrNextEv(s,i,k),nev=nx&&s.bars[nx.bar].ev[nx.ev],a=built[i].notes[k],bn=noteAt(nx);
    if(ev.tie&&bn&&nev&&!nev.rest&&nev.ps){
      const lo=ev.ps.slice().reverse(),nlo=nev.ps.slice().reverse(),fi=[],la=[];
      lo.forEach((p,j)=>{const q=nlo.findIndex(r=>r.m===p.m);if(q>=0){fi.push(j);la.push(q)}});
      if(fi.length){
        if(where[i]===where[nx.bar])new VF.StaveTie({first_note:a,last_note:bn,first_indices:fi,last_indices:la}).setContext(g).draw();
        else{
          new VF.StaveTie({first_note:a,last_note:null,first_indices:fi,last_indices:fi}).setContext(g).draw();
          new VF.StaveTie({first_note:null,last_note:bn,first_indices:la,last_indices:la}).setContext(g).draw();
        }
      }
    }
    if(ev.sl){
      const ya=a.getYs()[a.getYs().length-1],xa=a.getNoteHeadEndX()+2;
      let xb,yb;
      if(bn&&nev&&nev.ps&&nev.ps.length&&where[i]===where[nx.bar]){xb=bn.getNoteHeadBeginX()-2;yb=bn.getYs()[bn.getYs().length-1]}
      else{ // next note on another line (or none): a short stroke towards it
        const d=nev&&nev.ps&&nev.ps.length?Math.sign(nev.ps[0].m-ev.ps[0].m):0;
        xb=Math.min(xa+16,staves[i].getX()+staves[i].getWidth()-2);yb=ya-5*d}
      g.save();g.setLineWidth(1.4);g.beginPath();g.moveTo(xa,ya);g.lineTo(xb,yb);g.stroke();g.restore();
    }
  })));
  let open=null;
  s.bars.forEach((bar,i)=>bar.ev.forEach((ev,k)=>safe(()=>{
    const sl=ev.look&&ev.look.slur;if(!sl)return;
    const n=built[i].notes[k];if(!n)return; // bad bar
    if(sl==='start'){open={i,n};return}
    if(sl==='end'&&open){
      if(where[open.i]===where[i])new VF.Curve(open.n,n,{}).setContext(g).draw();
      else{new VF.Curve(open.n,null,{}).setContext(g).draw();new VF.Curve(null,n,{}).setContext(g).draw()}
      open=null;
    }
  })));
  if(open)safe(()=>new VF.Curve(open.n,null,{}).setContext(g).draw());
  // cursor: a blue line before the event at cur.ev, or after the last one
  const cb=Math.min(wr.cur.bar,s.bars.length-1),line=L[where[cb]],lb=line&&lay.lines[where[cb]].bars.find(q=>q.i===cb);
  if(lb){
    const ns=built[cb].notes,ce=Math.min(wr.cur.ev,ns.length);
    let cx;
    if(built[cb].bad){const ex=lb.evX;cx=ce<ex.length?ex[ce]/z-6:(ex.length?ex[ex.length-1]/z+8:staves[cb].getNoteStartX()+6)}
    else if(ce<ns.length)cx=ns[ce].getAbsoluteX()-((ns[ce].getMetrics&&ns[ce].getMetrics().modLeftPx)||0)-5;
    else if(ns.length){const l=ns[ns.length-1];cx=Math.min(l.getNoteHeadEndX()+10,staves[cb].getNoteEndX()+4)}
    else cx=staves[cb].getNoteStartX()+6;
    g.save();g.setStrokeStyle(col.blue);g.setLineWidth(2);g.beginPath();g.moveTo(cx,line.top-8);g.lineTo(cx,line.top+4*SP+8);g.stroke();g.restore();
    lay.cursor={x:cx*z,bar:cb,ev:ce,line:where[cb]};
  }
  {const gc=wrAlpha(col.ink,.32),ghost=(x,y,w,clef)=>{if(w<24)return;try{const st=new VF.Stave(x,y,w,{space_above_staff_ln:0,space_below_staff_ln:0,fill_style:gc});st.setStyle({strokeStyle:gc,fillStyle:gc});if(clef)st.addClef(KScore.ctx(s,s.bars.length-1).clef||'treble');st.setContext(g).draw()}catch(e){}};
    const lastL=L[L.length-1];if(lastL){const used=1+lastL.w.reduce((a,b)=>a+b,0),rest=W-used;if(rest>=48){const n=Math.max(1,Math.round(rest/Math.max(120,W/4))),bw=rest/n;for(let k=0;k<n;k++)ghost(used+k*bw,lastL.top,bw,false)}}
    GH.forEach(top=>{const n=Math.max(2,Math.round(W/Math.max(140,W/4))),bw=(W-1)/n;for(let k=0;k<n;k++)ghost(1+k*bw,top,bw,k===0)})}
  lay.ghost={rows:GH.map(top=>({y0:(top-30)*z,y1:(top+4*SP+30)*z,staveTopY:top*z}))};
  if(wr.range&&svg)wrDrawBand(svg,lay,z,col);
  wr.lay=lay;
  wrInfo();
  if(wr.playing&&wr.playing.cur)wrPlayMark(wr.playing.cur,false); // a redraw keeps the sounding note lit
  return lay;
}
addEventListener('resize',()=>{if(view==='write'&&wr.score&&window.Vex){const w=$('wrStaff').clientWidth;if(w&&w!==wrW)renderWrite()}});
try{matchMedia('(prefers-color-scheme: dark)').addEventListener('change',()=>{if(view==='write'&&wr.score&&window.Vex)renderWrite()})}catch(e){}
$('wrRetry').onclick=openWrite;

/* ---------- Write: entering and editing notes ---------- */
/* Edits act on the selected note, else on the note before the cursor ("last placed"). Pointer: one finger / mouse on the
   staff places (bubble with the name while the finger is down, ghost head under the mouse), a tap on a head selects
   it; two fingers pinch-zoom and pan. */
const wrInView=()=>view==='write'&&!!wr.score&&$('play').hidden&&$('detail').hidden&&$('humWin').hidden;
const wrEvAt=p=>p&&wr.score&&wr.score.bars[p.bar]?wr.score.bars[p.bar].ev[p.ev]:undefined;
const wrClefAt=i=>KScore.ctx(wr.score,Math.min(i,wr.score.bars.length-1)).clef;
const wrTarget=()=>wrEditTarget(wr.score.bars,wr.cur,wr.sel);
const wrSounding=e=>e&&!e.rest&&e.ps&&e.ps.length;
/* phones: the keypad folds down to one "Show keys" line, remembered in komuz-keys-min */
function wrPalMin(on){const pal=$('wrPal'),b=$('wrPalTog');pal.classList.toggle('wr-pal-min',on);b.setAttribute('aria-expanded',String(!on));b.querySelector('span').textContent=on?'Show keys':'Hide keys';lsSet('komuz-keys-min',on)}
$('wrPalTog').onclick=()=>wrPalMin(!$('wrPal').classList.contains('wr-pal-min'));
if(lsGet('komuz-keys-min')===true)wrPalMin(true);
function wrSyncPal(){
  const pal=$('wrPal');if(!pal)return;if(typeof wrSyncSelBar==='function')wrSyncSelBar();
  const t=wr.tool,pr=(b,on)=>b&&b.setAttribute('aria-pressed',on?'true':'false');
  pal.querySelectorAll('[data-len]').forEach(b=>pr(b,b.dataset.len===t.base));
  pal.querySelectorAll('[data-alt]').forEach(b=>pr(b,t.alter!=null&&+b.dataset.alt===t.alter));
  pr(pal.querySelector('[data-act="dot"]'),t.dots);pr(pal.querySelector('[data-act="tup"]'),t.tup);
  pr(pal.querySelector('[data-act="rest"]'),t.rest);pr(pal.querySelector('[data-act="chord"]'),t.chord);
  $('wrUndo').disabled=!wr.undo.length;$('wrRedo').disabled=!wr.redo.length;
  const z=wr.zoom||1;$('wrZoomLbl').textContent=Math.round(z*100)+'%';
  $('wrZoomOut').disabled=z<=.75+1e-6;$('wrZoomIn').disabled=z>=4-1e-6;
  wrSyncSyms();wrSyncSelBar();if(!$('wrPick').hidden)wrSyncPick();
}
/* an edit of an existing event: keeps the cursor and the selection */
const wrEdit=r=>{if(r&&r.score)wrPush({score:r.score})};
/* enter a note at `at` (default the cursor) or, in chord mode, add it to chordAt (default the target). rest: a rest */
function wrEnter(dia,at,chordAt,rest){
  const t=wr.tool,s=wr.score;if(!s)return;
  if(t.chord&&!rest){
    const tg=chordAt||wrTarget();if(!tg||!wrEvAt(tg)||dia==null)return;
    if(wrChordFull(tg))return;
    const o={dia};if(t.alter!=null)o.alter=t.alter;
    t.alter=null;wrEdit(KScore.addToChord(s,tg,o));return;
  }
  const o={base:t.base,dots:t.dots};
  if(t.tup)o.tup=3;
  if(rest)o.rest=true;else{o.dia=dia;if(t.alter!=null)o.alter=t.alter}
  const r=KScore.place(s,at||wr.cur,o);
  t.alter=null;wr.sel=null;wrNoRange();wrPush(r);
}
/* Do-Re-Mi button / letter key: that step in the octave nearest the previous note (in chord mode: the chord's top) */
function wrStep(step){
  const s=wr.score;if(!s)return;
  const e=wr.tool.chord?wrEvAt(wrTarget()):null;
  wrEnter(wrNearDia(step,wrSounding(e)?e.ps[0].dia:wrRefDia(s.bars,wr.cur,wrClefAt(wr.cur.bar))),null,null,false);
}
/* length / dot / triplet: sets the tool, and changes the selected note */
function wrLen(patch){
  const t=wr.tool;Object.assign(t,patch);
  if(wr.sel&&wrEvAt(wr.sel)){wrEdit(KScore.setLength(wr.score,wr.sel,{base:t.base,dots:t.dots,tup:t.tup?3:0}));return}
  wrSyncPal();
}
/* ♯ ♭ ♮: on the selected note; with nothing selected, for the next note entered */
function wrAlter(a){
  if(wr.sel&&wrEvAt(wr.sel)){if(wrSounding(wrEvAt(wr.sel)))wrEdit(KScore.setAlter(wr.score,wr.sel,a));return}
  wr.tool.alter=wr.tool.alter===a?null:a;wrSyncPal();
}
function wrOn(op,arg){const tg=wrTarget();if(tg&&wrSounding(wrEvAt(tg)))wrEdit(op(wr.score,tg,arg))}
const wrOct=dir=>wrOn(KScore.octave,dir);
const wrOctave=dir=>{if(wrRangeOk())wrTranspose(12*dir);else wrOct(dir)}; // Ctrl+↑/↓, ▲▼
const wrTie=()=>wrOn(KScore.toggleTie);
const wrSlide=()=>wrOn(KScore.toggleSlide);
function wrToggleChord(){wr.tool.chord=!wr.tool.chord;wrSyncPal()}
function wrToggleRest(){wr.tool.rest=!wr.tool.rest;wrSyncPal()}
/* ⌫: the selected note; else the note before the cursor; an empty last bar is taken away */
function wrDelete(){
  const s=wr.score,c=wr.cur;if(!s)return;
  if(wrRangeOk()){wrClearSel();return}
  if(wr.sel&&wrEvAt(wr.sel)){
    const t=wr.sel,r=KScore.remove(s,t);
    wr.sel=null;wrPush({score:r.score,cur:c.bar===t.bar&&c.ev>t.ev?{bar:c.bar,ev:c.ev-1}:c});return;
  }
  const p=wrEditTarget(s.bars,c,null);if(!p)return;
  if(p.bar===c.bar){wrPush(KScore.remove(s,p));return}
  // cursor at the start of a bar: the last note before it goes; an empty last bar goes with it (one undo step)
  if(!s.bars[c.bar].ev.length&&c.bar===s.bars.length-1&&p.bar===c.bar-1){
    const r=KScore.remove(KScore.remove(s,c).score,p);wrPush({score:r.score,cur:{bar:p.bar,ev:p.ev}});return;
  }
  if(p.bar===c.bar-1)wrPush({score:KScore.remove(s,p).score,cur:c});
  else{wr.cur={bar:c.bar-1,ev:s.bars[c.bar-1].ev.length};wrSaveDraft();renderWrite()} // empty bar in the middle: just step back
}
/* ←/→: move the cursor one event (into the neighbouring bar at the ends) */
function wrMove(dir){
  const s=wr.score,c=wr.cur;if(!s)return;
  let n=c;
  if(dir<0){if(c.ev>0)n={bar:c.bar,ev:c.ev-1};else if(c.bar>0)n={bar:c.bar-1,ev:s.bars[c.bar-1].ev.length}}
  else if(c.ev<s.bars[c.bar].ev.length)n={bar:c.bar,ev:c.ev+1};
  else if(c.bar+1<s.bars.length)n={bar:c.bar+1,ev:0};
  wr.sel=null;wrNoRange();wr.cur=n;wrSaveDraft();renderWrite();
}
/* select an event: the cursor goes after it, the tool takes its length */
function wrSelect(p){
  const e=wrEvAt(p);if(!e)return;
  wr.sel={bar:p.bar,ev:p.ev};wr.cur={bar:p.bar,ev:p.ev+1};wrNoRange();
  Object.assign(wr.tool,{base:e.base,dots:e.dots||0,tup:e.tup?3:0,alter:null});
  wrSaveDraft();renderWrite();
}
