/* ---- range selection, clipboard, transpose. wr.range = {a: anchor event, b: other end}; wr.rgap = {anchor, focus}
   gaps while Shift+←/→ grow it from the cursor. Every edit is one undo step (wrPush). ---- */
function wrNoRange(){wr.range=null;wr.rgap=null}
const wrRangeOk=()=>!!(wr.range&&wrEvAt(wr.range.a)&&wrEvAt(wr.range.b));
function wrSetRange(a,b,gap){
  wr.range=a&&b?{a:{bar:a.bar,ev:a.ev},b:{bar:b.bar,ev:b.ev}}:null;wr.rgap=gap||null;wr.sel=null;
  renderWrite();
}
/* what range edits act on: the range, else the selected note / the note before the cursor (one event) */
function wrActRange(){
  if(wrRangeOk())return wr.range;
  const tg=wrTarget();return tg&&wrEvAt(tg)?{a:tg,b:tg}:null;
}
const wrRangeCount=()=>wrRangeOk()?KScore.rangeList(wr.score,wr.range.a,wr.range.b).length:0;
/* Shift+←/→: grow or shrink the range from the cursor (the anchor stays where the range began) */
function wrExtend(dir){
  const s=wr.score;if(!s)return;
  const bars=s.bars,f=wrFlat(bars).length;
  let g=wr.rgap;
  if(!g){
    if(wrRangeOk()){
      const r=wr.range,ga=wrGapOf(bars,r.a),gb=wrGapOf(bars,r.b);
      g=gb>=ga?{anchor:ga,focus:gb+1}:{anchor:ga+1,focus:gb};
    }else{const c=wrGapOf(bars,wr.cur);g={anchor:c,focus:c}}
  }
  g={anchor:g.anchor,focus:Math.max(0,Math.min(f,g.focus+dir))};
  const r=wrGapRange(bars,g.anchor,g.focus);
  wr.cur=wrGapPos(bars,g.focus);
  wr.range=r;wr.rgap=g;wr.sel=null;wrSaveDraft();renderWrite();
}
function wrSelectAll(){
  const f=wrFlat(wr.score.bars);if(!f.length)return;
  wr.cur=wrGapPos(wr.score.bars,f.length);wrSetRange(f[0],f[f.length-1]);
}
/* Shift+click / Select mode: from the anchor (range start, selected note, or the note before the cursor) to p */
function wrExtendTo(p){
  const an=wrRangeOk()?wr.range.a:(wr.sel&&wrEvAt(wr.sel)?wr.sel:wrTarget());
  if(!an){wrSelect(p);return}
  wr.cur={bar:p.bar,ev:p.ev+1};wrSetRange(an,p);
}
/* copy / cut / clear act on the range or the selected note only */
const wrSelRange=()=>wrRangeOk()?wr.range:(wr.sel&&wrEvAt(wr.sel)?{a:wr.sel,b:wr.sel}:null);
function wrCopy(){
  const r=wrSelRange();if(!r)return false;
  wrClip=KScore.copyRange(wr.score,r.a,r.b);
  const n=wrClip.events.length;
  try{const t=wrClipText(wrClip);if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(t).catch(()=>{})}catch(e){}
  wrSay('Copied '+n+(n===1?' note.':' notes.'));wrSyncSelBar();
  return true;
}
/* take a list of notes out ({bar, ev} in order); bars that empties go (bar 1 stays) */
function wrDelList(score,list){
  const hit=new Set(list.map(q=>q.bar)),lo=list[0];let sc=score;
  for(let k=list.length-1;k>=0;k--)sc=KScore.remove(sc,list[k]).score;
  for(let i=sc.bars.length-1;i>0;i--)if(hit.has(i)&&!sc.bars[i].ev.length)sc=KScore.remove(sc,{bar:i,ev:0}).score;
  const b=Math.min(lo.bar,sc.bars.length-1);
  return {score:sc,cur:{bar:b,ev:Math.min(b===lo.bar?lo.ev:sc.bars[b].ev.length,sc.bars[b].ev.length)}};
}
function wrClearSel(){
  const r=wrSelRange();if(!r)return;
  const list=KScore.rangeList(wr.score,r.a,r.b);if(!list.length)return;
  wrNoRange();wr.sel=null;wrPush(wrDelList(wr.score,list));
}
/* move a list of notes, as one block in their order, to the gap 'to' ({bar, ev}); the bars are packed again.
   Plain sheets only (one time signature, key and clef, no repeats or bar sections): else null */
function wrMoveList(score,list,to){
  const B=score.bars;
  for(let i=1;i<B.length;i++)for(const k of ['ts','key','clef','sec','repStart','repEnd','ending','tempo'])if(B[i][k]!=null)return null;
  if(B[0].repStart||B[0].repEnd||B[0].ending)return null;
  const fi=q=>{let n=0;for(let i=0;i<q.bar&&i<B.length;i++)n+=B[i].ev.length;return n+q.ev};
  const flat=B.flatMap(b=>b.ev),idx=list.map(fi),set=new Set(idx),block=idx.map(i=>flat[i]);
  let t=fi(to);t-=idx.filter(i=>i<t).length;
  const rest=flat.filter((_,i)=>!set.has(i));rest.splice(t,0,...block);
  const one={...structuredClone(score),bars:[{...structuredClone(B[0]),ev:structuredClone(rest)}]},cur={bar:0,ev:t+block.length};
  return wrReflow(one,cur)||{score:one,cur};
}
function wrCut(){if(wrCopy())wrClearSel()}
/* paste over from the range start (or the cursor); the cursor ends after the pasted notes */
function wrPaste(){
  if(!wrClip||!wr.score)return;
  let at=wr.cur;
  if(wrRangeOk()){const r=wr.range;at=wrCmp(r.a,r.b)<=0?r.a:r.b}
  const res=KScore.pasteAt(wr.score,at,wrClip);
  wrNoRange();wr.sel=null;wrPush({score:res.score,cur:res.cur||at});
  wrSay('Pasted '+wrClip.events.length+(wrClip.events.length===1?' note.':' notes.'));
}
/* the range (or the target note) up/down by semitones; the range stays selected for the next step */
function wrTranspose(semis){
  const r=wrActRange();if(!r||!semis)return;
  const list=KScore.rangeList(wr.score,r.a,r.b);
  if(!list.some(p=>wrSounding(wrEvAt(p))))return;
  wrPush({score:KScore.transposeRange(wr.score,r.a,r.b,semis).score});
}
/* the soft band behind the range, one per line (svg user units = lay units / zoom) */
function wrDrawBand(svg,lay,z,col){
  const r=wr.range;
  for(const L of lay.lines){
    let x0=Infinity,x1=-Infinity;const hw=L.lineGap*1.2;
    for(const B of L.bars)B.evX.forEach((ex,k)=>{if(wrInRange(r,B.i,k)){x0=Math.min(x0,ex);x1=Math.max(x1,ex+hw)}});
    if(x0===Infinity)continue;
    const el=document.createElementNS('http://www.w3.org/2000/svg','rect'),pad=L.lineGap*.6;
    el.setAttribute('x',(x0-pad)/z);el.setAttribute('width',(x1-x0+2*pad)/z);
    el.setAttribute('y',(L.staveTopY-L.lineGap*1.6)/z);el.setAttribute('height',(L.lineGap*7.2)/z);
    el.setAttribute('rx',6);el.setAttribute('fill',wrAlpha(col.blue,.12));el.setAttribute('class','wr-band');
    svg.insertBefore(el,svg.firstChild);
  }
}
function wrSyncSelBar(){
  const bar=$('wrSelBar');if(!bar)return;
  const n=wrRangeCount();bar.hidden=!n&&!(wrClip&&wrClip.events&&wrClip.events.length);bar.classList.toggle('clip-only',!n);
  $('wrSelN').textContent=n?n+(n===1?' note':' notes'):'Copied '+(wrClip?wrClip.events.length:0)+' · tap where to paste';
  $('wrSelPaste').disabled=!wrClip;
  const sm=$('wrPal').querySelector('[data-act="selmode"]');if(sm)sm.setAttribute('aria-pressed',wr.selMode?'true':'false');
}
function wrUndoRedo(from,to){
  if(!from.length)return;
  wrPlayStop();
  to.push({score:wr.score,cur:wr.cur});
  const u=from.pop();wr.score=u.score;wr.cur=u.cur;wr.sel=null;wr.dirty=true;
  wr.rgap=null;if(!wrRangeOk())wrNoRange(); // the range stays when it still exists (a transpose undone)
  wrSaveDraft();renderWrite();
}
const wrUndo=()=>wrUndoRedo(wr.undo,wr.redo),wrRedo=()=>wrUndoRedo(wr.redo,wr.undo);
/* zoom, keeping the point (cx, cy) in client px where it was (default: the middle of the staff box, sideways only) */
function wrSetZoom(z,cx,cy){
  z=wrClampZoom(z);const box=$('wrStaff'),z0=wr.zoom||1;
  if(Math.abs(z-z0)<1e-6){wrSyncPal();return}
  const svg=box.querySelector('svg'),r=svg&&svg.getBoundingClientRect();
  if(cx==null){const br=box.getBoundingClientRect();cx=br.left+br.width/2;cy=null}
  wr.zoom=z;renderWrite();
  const s2=box.querySelector('svg');if(!r||!s2)return;
  const r2=s2.getBoundingClientRect(),f=z/z0;
  box.scrollLeft+=r2.left+(cx-r.left)*f-cx;
  if(cy!=null)window.scrollBy(0,r2.top+(cy-r.top)*f-cy);
}
/* client px -> wr.lay units (the svg's own rect already moves with #wrStaff's scrollLeft and the page scroll) */
function wrPoint(cx,cy){const svg=$('wrStaff').querySelector('svg');if(!svg)return null;const r=svg.getBoundingClientRect();return {x:cx-r.left,y:cy-r.top,r}}
/* hitTest(clientX, clientY) -> {bar, ev (insert index), dia, onEv?, near?, line} or null */
function hitTest(cx,cy){
  if(!wr.lay||!wr.score)return null;
  const p=wrPoint(cx,cy);if(!p)return null;
  return wrHit(wr.lay,p.x,p.y,i=>({clef:wrClefAt(i),evs:wr.score.bars[i]?wr.score.bars[i].ev:[]}));
}
/* client px of a point for tests and the browser checklist: bar i, staff step dia, on head k (k omitted: after the
   bar's last head, where a click appends) */
function wrPointFor(bar,dia,k){
  const lay=wr.lay;if(!lay)return null;
  let L=null,B=null;
  for(const l of lay.lines){const b=l.bars.find(q=>q.i===bar);if(b){L=l;B=b;break}}
  if(!B)return null;
  const p=wrPoint(0,0),hw=L.lineGap*1.2;if(!p)return null;
  let x;
  if(k!=null&&k<B.evX.length)x=B.evX[k]+hw/2;
  else if(B.evX.length)x=Math.min(B.x1-3,B.evX[B.evX.length-1]+hw*1.5);
  else x=Math.min(B.x1-3,Math.max(B.nx0,B.x0)+hw);
  return {x:p.r.left+x,y:p.r.top+wrDiaToY(dia,L.staveTopY,L.lineGap,wrClefAt(bar))};
}
function wrHitName(h){return (h.col!=null?'Chord + ':'')+wrHitName0(h)}
function wrHitName0(h){
  if(wr.tool.rest&&!wr.tool.chord)return 'Rest';
  const a=wr.tool.alter!=null?wr.tool.alter:KScore.alterAt(wr.score,{bar:h.bar,ev:h.ev},h.dia);
  return wrNoteName(h.dia,a);
}
/* ghost head centred at client x cx on h's staff step; returns its top in client px */
/* a finger held still on the staff (500 ms, a ring fills): the coming note shows at the insertion point, not under the
   finger, starting at the previous note's pitch; sliding up/down changes it, letting go enters it there */
function wrHoldToAdd(g0){
  wrRing(g0.x0,g0.y0);
  g0.hold=setTimeout(()=>{
    if(wrG!==g0||g0.moved)return;wrRingOff();
    const c=wr.lay&&wr.lay.cursor,L=c&&wr.lay.lines[c.line],p=wrPoint(0,0);if(!c||!L||!p)return;
    const dia=wrRefDia(wr.score.bars,wr.cur,wrClefAt(c.bar));
    g0.mode='place';g0.y0=g0.ly!=null?g0.ly:g0.y0;g0.dia0=dia;
    g0.h={bar:c.bar,ev:c.ev,dia,line:c.line};g0.gx=p.r.left+c.x+L.lineGap*.9;
    wrShowBubble(wrHitName(g0.h)+' · slide for pitch',g0.gx,wrShowGhost(g0.h,g0.gx)-6);
    wrLoupeTick(g0.x0,g0.y0);
    try{navigator.vibrate&&navigator.vibrate(15)}catch(_){}
  },500);
}
/* the magnifier: a copy of the staff (and the coming note) at 2x around the point being edited, held above the finger */
const WR_LOUPE=112,WR_LOUPE_Z=2;
function wrLoupeOff(){const l=$('wrLoupe');if(l)l.hidden=true}
function wrLoupe(fx,fy,tx,ty){
  const svg=$('wrStaff').querySelector('svg');if(!svg)return;
  let l=$('wrLoupe');
  if(!l){l=document.createElement('div');l.id='wrLoupe';l.className='wr-loupe';l.hidden=true;document.body.appendChild(l);
    let el=$('wrStaff'),bg='';while(el&&(!bg||bg==='transparent'||/rgba\(0, 0, 0, 0\)/.test(bg))){bg=getComputedStyle(el).backgroundColor;el=el.parentElement}
    l.style.background=bg||'#fff'}
  const r=svg.getBoundingClientRect(),gh=$('wrGhost');let inner=l.firstChild;
  if(l._src!==svg){l._src=svg;inner=document.createElement('div');const c=svg.cloneNode(true),k=document.createElement('div');k.className='wr-ghost';
    c.setAttribute('width',r.width);c.setAttribute('height',r.height);c.style.transform='';c.style.width=r.width+'px';c.style.height=r.height+'px';
    inner.style.width=r.width+'px';inner.style.height=r.height+'px';inner.append(c,k);l.replaceChildren(inner)}
  {const k=inner.lastChild;k.hidden=!gh||gh.hidden;if(!k.hidden){k.style.width=gh.style.width;k.style.height=gh.style.height;k.style.left=(parseFloat(gh.style.left)-r.left)+'px';k.style.top=(parseFloat(gh.style.top)-r.top)+'px'}}
  const S=WR_LOUPE,Z=WR_LOUPE_Z;
  inner.style.transform='translate('+(S/2-(tx-r.left)*Z)+'px,'+(S/2-(ty-r.top)*Z)+'px) scale('+Z+')';
  const W=document.documentElement.clientWidth||400;
  let top=fy-72-S;if(top<4)top=4;
  l.style.left=Math.max(4,Math.min(W-S-4,fx-S/2))+'px';l.style.top=top+'px';l.hidden=false;
}
/* what the magnifier looks at: the coming note, the note being dragged, or (moving notes) the finger */
function wrLoupeTick(fx,fy){
  const g=wrG;if(!g||!g.touch||!['place','edit','lift','move'].includes(g.mode)||g.del){wrLoupeOff();return}
  let tx=fx,ty=fy;
  if(g.mode==='place'){const gh=$('wrGhost');if(gh&&!gh.hidden){const b=gh.getBoundingClientRect();tx=b.left+b.width/2;ty=b.top+b.height/2}}
  else if(g.mode==='edit'){let best=null,bd=1e9;
    $('wrStaff').querySelectorAll('.vf-notehead').forEach(n=>{const b=n.getBoundingClientRect(),cx=b.left+b.width/2,cy=b.top+b.height/2,d=Math.abs(cx-g.x0)*4+Math.abs(cy-fy)*.05;if(d<bd){bd=d;best=[cx,cy]}});
    if(best){tx=best[0];ty=best[1]}else{tx=g.x0;ty=g.y0}}
  wrLoupe(fx,fy,tx,ty);
}
function wrShowGhost(h,cx){
  const g=$('wrGhost'),L=wr.lay&&wr.lay.lines[h.line],p=wrPoint(0,0);if(!L||!p)return 0;
  if(h.col!=null){const B=L.bars.find(b=>b.i===h.bar);if(B&&B.evX[h.col]!=null)cx=p.r.left+B.evX[h.col]+L.lineGap*.6} // stacks on the note
  const y=p.r.top+wrDiaToY(h.dia,h.top!=null?h.top:L.staveTopY,L.lineGap,wrClefAt(h.bar)),w=L.lineGap*1.3,hh=L.lineGap*.95;
  g.style.left=(cx-w/2)+'px';g.style.top=(y-hh/2)+'px';g.style.width=w+'px';g.style.height=hh+'px';g.hidden=false;
  return y-hh/2;
}
function wrShowBubble(text,cx,bottom){const b=$('wrBubble');b.textContent=text;b.style.left=Math.max(40,Math.min((document.documentElement.clientWidth||400)-40,cx))+'px';b.style.top=Math.max(44,bottom)+'px';b.hidden=false}
function wrHideHints(){$('wrGhost').hidden=true;$('wrBubble').hidden=true;const d=$('wrDragBand');if(d)d.hidden=true}
/* the mouse selection band (client px) */
function wrShowDragBand(x0,y0,x1,y1){
  const d=$('wrDragBand');if(!d)return;
  d.style.left=Math.min(x0,x1)+'px';d.style.top=Math.min(y0,y1)+'px';
  d.style.width=Math.abs(x1-x0)+'px';d.style.height=Math.max(4,Math.abs(y1-y0))+'px';d.hidden=false;
}
/* dragging a selected head: the range follows by the staff steps moved (spelt as the grabbed note), drawn live */
/* sideways on a note (or the selection): shorter (left) or longer (right), one step per 40 px, each note from its own
   length; dots and triplets are kept */
const WR_LENS=['16','8','q','h','w'],WR_LEN_NAMES={'16':'Sixteenth','8':'Eighth',q:'Quarter',h:'Half',w:'Whole'};
function wrLenMove(g,e,dx){
  const base=g.base,pt={bar:g.h.bar,ev:g.h.onEv},ev=base&&base.bars[pt.bar]&&base.bars[pt.bar].ev[pt.ev];if(!ev)return;
  const steps=Math.round(dx/40),list=wrRangeOk()?KScore.rangeList(base,wr.range.a,wr.range.b):[pt];
  const i0=Math.max(0,WR_LENS.indexOf(ev.base)),i=Math.max(0,Math.min(WR_LENS.length-1,i0+steps));
  wrShowBubble((list.length>1?list.length+' notes · '+(steps>0?'+':'')+steps+' · ':'')+(WR_LEN_NAMES[WR_LENS[i]]||'')+(ev.dots?' dotted':''),e.clientX,e.clientY-24);
  if(steps===g.lenStep&&g.lenDone)return;g.lenStep=steps;g.lenDone=true;
  let sc=base;
  if(steps)for(const q of list){const x=sc.bars[q.bar]&&sc.bars[q.bar].ev[q.ev];if(!x)continue;
    const j=Math.max(0,Math.min(WR_LENS.length-1,Math.max(0,WR_LENS.indexOf(x.base))+steps));
    sc=KScore.setLength(sc,q,{base:WR_LENS[j],dots:x.dots||0,tup:x.tup===3?3:0}).score}
  wr.score=sc;renderWrite();
}
/* chords: up to 3 notes at once (three strings) */
const WR_MAXCH=Infinity; // no limit while writing: the tab decides what a komuz can play
function wrChordFull(pt){const ev=wrEvAt(pt);if(ev&&wrSounding(ev)&&ev.ps.length>=WR_MAXCH){wrSay('A komuz plays up to 3 notes at once.');
  try{const p=wrPoint(0,0);if(p)wrShowBubble('Up to 3 notes at once',p.r.left+40,p.r.top+20);setTimeout(wrHideHints,1400)}catch(_){}return true}return false}
function wrChordAdd(pt,dia){const ev=wrEvAt(pt);if(!ev||dia==null||wrChordFull(pt))return;
  const o={dia};if(wr.tool.alter!=null)o.alter=wr.tool.alter;wr.tool.alter=null;
  const r=KScore.addToChord(wr.score,pt,o);wr.sel=null;wrNoRange();wrPush({score:r.score,cur:wr.cur});
  try{const e2=wrEvAt(pt);if(e2&&e2.ps&&typeof pluck==='function')e2.ps.forEach(q=>pluck(q.m,0,null,.45))}catch(_){}}
/* chords by name for the current tuning: each string plays one chord note within 7 half steps of open; the root and
   the third must sound; the cheapest hand shape first. Only chords that contain the note's own pitch are offered. */
const WR_PC=['Do','Do♯','Re','Mi♭','Mi','Fa','Fa♯','Sol','Sol♯','La','Si♭','Si'];
const WR_PC_ABC=['C','C♯','D','E♭','E','F','F♯','G','G♯','A','B♭','B'];
function wrChordOpts(pc,key){
  const st=[tuning[3],tuning[2],tuning[1]],out=[];
  const scale=[0,2,4,5,7,9,11].map(x=>(((key||0)*7%12)+12+x)%12); // the major scale of the key signature
  for(let root=0;root<12;root++)for(const [q,iv] of [['',[0,4,7]],[' minor',[0,3,7]],['7',[0,4,7,10]]]){
    const pcs=iv.map(x=>(root+x)%12);if(pc!=null&&!pcs.includes(pc))continue;
    // how easy the chord is on this komuz: each string one chord note within 7 half steps of open, root and third sounding
    const opts=st.map(o=>{const a=[];for(let f=0;f<=7;f++)if(pcs.includes((o+f)%12))a.push(o+f);return a});
    let best=null;
    for(const a of opts[0])for(const b of opts[1])for(const c of opts[2]){const set=new Set([a,b,c].map(x=>x%12));if(!set.has(pcs[0])||!set.has(pcs[1]))continue;
      const fr=[a-st[0],b-st[1],c-st[2]],held=fr.filter(x=>x>0),span=held.length?Math.max(...held)-Math.min(...held):0;
      const cost=fr.reduce((t,x)=>t+x,0)+(span>4?20:span*2)+(set.size<3?3:0);
      if(!best||cost<best.cost)best={cost,ms:[a,b,c]}}
    if(!best)continue;
    const inKey=pcs.slice(0,3).every(x=>scale.includes(x));
    out.push({name:(noteSys==='abc'?WR_PC_ABC:WR_PC)[root]+q,pcs,ms:best.ms,cost:best.cost+(inKey?0:12)+(q==='7'?6:0)});
  }
  out.sort((a,b)=>a.cost-b.cost);
  return out.slice(0,8);
}
/* the note keeps its pitch on top; the chord's other notes go right under it (a 7th chord keeps root, third and 7th:
   three notes); a rest takes the chord as the komuz strings play it */
function wrChordVoice(top,o){
  if(top==null)return o.ms.slice();
  const want=(o.pcs.length>3?[o.pcs[1],o.pcs[3],o.pcs[0],o.pcs[2]]:[o.pcs[0],o.pcs[1],o.pcs[2]]).filter(x=>x!==((top%12)+12)%12).slice(0,2);
  return [top].concat(want.map(x=>{let m=top-1;while(((m%12)+12)%12!==x)m--;return m}));
}
function wrChordSet(pt,o){const sc=structuredClone(wr.score),e=sc.bars[pt.bar]&&sc.bars[pt.bar].ev[pt.ev];if(!e)return;
  const key=KScore.ctx(sc,pt.bar).key||0,top=wrSounding(e)?e.ps[0].m:null,u=[...new Set(wrChordVoice(top,o))].sort((a,b)=>b-a).slice(0,WR_MAXCH);
  delete e.rest;e.ps=u.map(m=>KScore.spellIn(m,key));
  wrPush({score:KScore.respell(sc),cur:wr.cur});try{if(typeof pluck==='function')u.forEach((m,i)=>pluck(m,i*.03,null,.45))}catch(_){}}
function wrChordMenu(pt){
  const m=$('wrHold'),ev=wrEvAt(pt);if(!ev)return;
  const key=KScore.ctx(wr.score,pt.bar).key||0,top=wrSounding(ev)?ev.ps[0].m:null,pc=top==null?null:((top%12)+12)%12;
  const opts=wrChordOpts(pc,key),box=$('wrHoldChords');
  if(top==null)opts.unshift({name:'Open strings',ms:[tuning[3],tuning[2],tuning[1]],pcs:[]});
  box.innerHTML='';opts.forEach(o=>{const b=document.createElement('button');b.type='button';b.setAttribute('role','menuitem');b.textContent=o.name;
    b.title=wrChordVoice(top,o).sort((a,c)=>c-a).map(x=>WR_PC[((x%12)+12)%12]).join(' · ');b.onclick=()=>{wrHoldClose();wrChordSet(pt,o)};box.appendChild(b)});
  m.classList.add('chords');
  const r=m.getBoundingClientRect(),W=document.documentElement.clientWidth;if(r.right>W-8)m.style.left=Math.max(8,W-r.width-8)+'px';
}
/* the hold menu: acts on one note (it becomes the selected note) */
function wrHoldMenu(rg,x,y){
  const pt=rg.a,m=$('wrHold'),ev=wrEvAt(pt);if(!m||!ev)return;
  const many=wrCmp(rg.a,rg.b)!==0;
  if(!many){wrNoRange();wr.sel=pt}renderWrite();
  m.dataset.a=JSON.stringify(rg.a);m.dataset.b=JSON.stringify(rg.b);
  const note=wrSounding(ev);
  m.querySelectorAll('[data-hold]').forEach(b=>{const k=b.dataset.hold;b.hidden=(['sharp','flat','nat','tie'].includes(k)&&!note)||((k==='tie'||k==='chord')&&many)||(k==='rest'&&!note)||(k==='note'&&note);
    if(k==='dot')b.setAttribute('aria-pressed',ev.dots?'true':'false');if(k==='tie')b.setAttribute('aria-pressed',ev.tie?'true':'false')});
  m.hidden=false;const r=m.getBoundingClientRect(),W=document.documentElement.clientWidth;
  m.style.left=Math.max(8,Math.min(W-r.width-8,x-r.width/2))+'px';m.style.top=Math.max(8,y-r.height-28)+'px';
  m.dataset.bar=pt.bar;m.dataset.ev=pt.ev;
  try{navigator.vibrate&&navigator.vibrate(12)}catch(_){}
}
function wrHoldClose(){const m=$('wrHold');if(m){m.hidden=true;m.classList.remove('chords')}}
function wrHoldAct(k){
  const m=$('wrHold'),a=JSON.parse(m.dataset.a||'null'),b=JSON.parse(m.dataset.b||'null');wrHoldClose();if(!a||!wrEvAt(a))return;
  const s=wr.score,list=KScore.rangeList(s,a,b),first=wrEvAt(a);if(!list.length)return;
  if(k==='del'){wrNoRange();wr.sel=null;wrPush(wrDelList(s,list));return}
  if(k==='tie'){wrEdit(KScore.toggleTie(s,a));return}
  if(k==='chord'){$('wrHold').hidden=false;wrChordMenu(a);return}
  let sc=s;
  if(k==='sharp'||k==='flat'||k==='nat'){for(const q of list)if(wrSounding(sc.bars[q.bar].ev[q.ev]))sc=KScore.setAlter(sc,q,k==='sharp'?1:k==='flat'?-1:0).score}
  else if(k==='dot'){const on=!first.dots;for(const q of list){const x=sc.bars[q.bar].ev[q.ev];sc=KScore.setLength(sc,q,{base:x.base,dots:on?1:0,tup:x.tup===3?3:0}).score}}
  else{sc=structuredClone(s);const flat=sc.bars.flatMap(b=>b.ev);
    for(const q of list){const e=sc.bars[q.bar].ev[q.ev];
      if(k==='rest'){e.rest=true;e.ps=[];delete e.tie}
      else if(e.rest||!e.ps||!e.ps.length){ // a rest becomes a note at the pitch of the note before it (else Si4)
        const i=sc.bars.slice(0,q.bar).reduce((t,bb)=>t+bb.ev.length,0)+q.ev;let prev=null;
        for(let j=i-1;j>=0;j--)if(flat[j].ps&&flat[j].ps.length){prev=flat[j].ps[0];break}
        delete e.rest;e.ps=[prev?{m:prev.m,dia:prev.dia}:{m:71,dia:34}]}}
    sc=KScore.respell(sc)}
  wrPush({score:sc,cur:wr.cur});
}
/* the ring that fills while a note is held */
function wrRing(x,y){const r=$('wrRing');if(!r)return;r.style.left=x+'px';r.style.top=y+'px';r.style.animation='none';void r.offsetWidth;r.style.animation='wrfill 500ms linear forwards';r.hidden=false}
function wrRingOff(){const r=$('wrRing');if(r)r.hidden=true}
document.addEventListener('pointerdown',e=>{const m=$('wrHold');if(m&&!m.hidden&&!m.contains(e.target))wrHoldClose()},true);
document.addEventListener('keydown',e=>{if(e.key==='Escape')wrHoldClose()});
function wrShiftMove(g,e){
  const base=g.base,ev=base&&base.bars[g.h.bar]&&base.bars[g.h.bar].ev[g.h.onEv];
  const L=wr.lay&&wr.lay.lines[g.h.line];if(!ev||!L||!wrSounding(ev))return;
  const clef=wrClefAt(g.h.bar),dy=e.clientY-g.y0;
  let dia;
  if(g.touch)dia=wrDragDia(g.dia0,dy,Math.max(L.lineGap/2,8),clef);
  else dia=g.dia0+Math.round(-dy/(L.lineGap/2));
  const p=ev.ps.reduce((a,b)=>Math.abs(b.dia-g.dia0)<Math.abs(a.dia-g.dia0)?b:a),nd=p.dia+(dia-g.dia0);
  const semis=KScore.diaToMidi(nd,KScore.alterAt(base,{bar:g.h.bar,ev:g.h.onEv},nd))-p.m;
  wrShowBubble(semis>0?'+'+semis:semis<0?'−'+(-semis):'0',e.clientX,e.clientY-24);
  if(semis===g.semis)return;
  g.semis=semis;
  wr.score=semis&&wrRangeOk()?KScore.transposeRange(base,wr.range.a,wr.range.b,semis).score:base;
  renderWrite();
  try{if(typeof pluck==='function')ev.ps.forEach(q=>pluck(q.m+semis,0,null,.5))}catch(_){}
}
var wrPtrs=new Map(),wrG=null,wrLastTap=null,wrLoupeRaf=0; // pointers down on the staff ({x, y, t: ms of their last event}); the gesture in progress
/* forget every tracked pointer and the gesture in progress: an up/cancel that never came (lost capture), leaving the
   view, the page hidden. (var: setView may call this before the line above has run) */
function wrPtrReset(){
  if(!wrPtrs)return;
  wrPtrs.clear();const g=wrG;wrG=null;try{cancelAnimationFrame(wrLoupeRaf);wrLoupeOff()}catch(_){}
  if(g&&g.mode==='shift'&&g.base){wr.score=g.base;if(view==='write')renderWrite()}
  if(g&&g.pinch&&g.svg){g.svg.style.transform='';g.svg.style.transformOrigin=''}
  wrHideHints();
}
function wrPinchStart(){
  wrHideHints();
  const [a,b]=[...wrPtrs.values()],svg=$('wrStaff').querySelector('svg'),m={x:(a.x+b.x)/2,y:(a.y+b.y)/2};
  wrG={pinch:true,d0:Math.hypot(a.x-b.x,a.y-b.y)||1,z0:wr.zoom||1,z:wr.zoom||1,last:m,svg};
  if(svg){const r=svg.getBoundingClientRect();svg.style.transformOrigin=(m.x-r.left)+'px '+(m.y-r.top)+'px'}
}
function wrPinchMove(){
  const g=wrG;if(g.done||wrPtrs.size<2)return;
  const [a,b]=[...wrPtrs.values()],m={x:(a.x+b.x)/2,y:(a.y+b.y)/2};
  g.z=wrClampZoom(g.z0*Math.hypot(a.x-b.x,a.y-b.y)/g.d0);
  $('wrStaff').scrollLeft-=m.x-g.last.x;window.scrollBy(0,-(m.y-g.last.y)); // two fingers also pan
  g.last=m;
  if(g.svg)g.svg.style.transform='scale('+(g.z/g.z0)+')';
}
function wrPinchEnd(){
  const g=wrG;if(!g||g.done)return;g.done=true;
  if(g.svg){g.svg.style.transform='';g.svg.style.transformOrigin=''}
  wrSetZoom(g.z,g.last.x,g.last.y);
}
{
  const st=$('wrStaff');
  st.addEventListener('pointerdown',e=>{
    if(!wr.lay||!wr.score||(e.pointerType==='mouse'&&e.button!==0))return;
    const ae=document.activeElement;if(ae&&/^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName))ae.blur();
    const now=performance.now();
    if(e.isPrimary&&wrStalePtrs(wrPtrs,now).length)wrPtrReset(); // a first finger: anything still tracked is left over
    wrPtrs.set(e.pointerId,{x:e.clientX,y:e.clientY,t:now});
    try{st.setPointerCapture(e.pointerId)}catch(_){}
    e.preventDefault();
    if(wrPtrs.size===2){wrPinchStart();return}
    if(wrPtrs.size>2||(wrG&&wrG.pinch))return;
    const h=hitTest(e.clientX,e.clientY),touch=e.pointerType!=='mouse';
    const lt=wrLastTap,second=touch&&lt&&now-lt.t<400&&Math.hypot(e.clientX-lt.x,e.clientY-lt.y)<48;wrLastTap=null;
    if(second&&(!h||h.onEv==null)){ // tap, then press again: drag to select, like the mouse
      wrG={id:e.pointerId,touch,h,x0:e.clientX,y0:e.clientY,t0:now,p0:wrPoint(e.clientX,e.clientY),moved:false,mode:'band0',staff:false};
      wrShowBubble('Drag to select',e.clientX,e.clientY-56);return}
    if(!h){ // off the lines: a finger taps, holds or scrolls; the mouse may drag a selection band
      wrG=touch?{id:e.pointerId,touch,h:null,x0:e.clientX,y0:e.clientY,t0:now,moved:false,mode:'tap0'}:{id:e.pointerId,touch,x0:e.clientX,y0:e.clientY,p0:wrPoint(e.clientX,e.clientY),moved:false,mode:'band0'};
      if(touch)wrHoldToAdd(wrG);
      return;
    }
    if(!touch&&e.shiftKey&&h.onEv!=null){wrExtendTo({bar:h.bar,ev:h.onEv});return} // Shift+click: extend the range
    // the mouse off a head: a drag (any direction) is a selection band, a click on the staff enters a note
    const p0=wrPoint(e.clientX,e.clientY),staff=!!p0&&wrInStaffBand(wr.lay,p0.x,p0.y);
    wrG={id:e.pointerId,touch,h,dia0:h.dia,x0:e.clientX,y0:e.clientY,t0:now,moved:false,mode:h.onEv!=null?'select':touch?'tap0':'band0',
      p0,staff,inRange:h.onEv!=null&&wrRangeOk()&&wrInRange(wr.range,h.bar,h.onEv)};
    if(h.onEv!=null){const g0=wrG,cx=e.clientX,cy=e.clientY;wrRing(cx,cy);
      g0.hold=setTimeout(()=>{if(wrG!==g0||g0.moved)return;wrRingOff();g0.mode='lift';g0.cur0=wr.cur;
        if(!g0.inRange){const pt={bar:h.bar,ev:h.onEv};wr.range={a:pt,b:{...pt}};wr.rgap=null;wr.sel=null}
        wrHideHints();renderWrite();wrShowBubble('Slide to move · let go for the menu',cx,cy-56);if(g0.touch)wrLoupeTick(cx,cy);try{navigator.vibrate&&navigator.vibrate(15)}catch(_){}},500)}
    if(wrG.mode==='tap0')wrHoldToAdd(wrG);
    if(wrG.mode==='band0'&&staff&&!wr.range&&!wr.selMode&&!touch){const top=wrShowGhost(h,e.clientX);wrShowBubble(wrHitName(h),e.clientX,touch?e.clientY-56:top-6)}
  });
  st.addEventListener('pointermove',e=>{
    if(wrPtrs.has(e.pointerId))wrPtrs.set(e.pointerId,{x:e.clientX,y:e.clientY,t:performance.now()});
    const g=wrG;
    if(g&&g.touch&&g.id===e.pointerId){const fx=e.clientX,fy=e.clientY;cancelAnimationFrame(wrLoupeRaf);wrLoupeRaf=requestAnimationFrame(()=>wrLoupeTick(fx,fy))}
    if(g&&g.pinch){wrPinchMove();return}
    if(g&&g.id===e.pointerId&&g.scroll){ // the finger scrolls the page (and the staff sideways when zoomed in)
      if(Math.hypot(e.clientX-g.x0,e.clientY-g.y0)>10)g.moved=true;
      st.scrollLeft-=e.clientX-g.lx;window.scrollBy(0,-(e.clientY-g.ly));g.lx=e.clientX;g.ly=e.clientY;return;
    }
    if(g&&g.id===e.pointerId){
      if(g.mode==='tap0'){g.ly=e.clientY; // before the hold: moving the finger scrolls the page
        if(Math.hypot(e.clientX-g.x0,e.clientY-g.y0)>10){clearTimeout(g.hold);wrRingOff();wrHideHints();
          wrG={id:g.id,touch:true,scroll:true,lx:g.x0,ly:g.y0,x0:g.x0,y0:g.y0,moved:true};
          st.scrollLeft-=e.clientX-g.x0;window.scrollBy(0,-(e.clientY-g.y0));wrG.lx=e.clientX;wrG.ly=e.clientY}
        return}
      const dy=e.clientY-g.y0;
      if(g.touch&&g.mode==='select'){ // a quick flick is a scroll: no note; the page moves by what the finger has travelled so far
        const L0=wr.lay&&wr.lay.lines[g.h.line];
        if(wrIsFlick(e.clientX-g.x0,dy,performance.now()-g.t0,Math.max(L0?L0.lineGap/2:0,8))){
          wrHideHints();wrG={id:g.id,touch:true,scroll:true,lx:g.x0,ly:g.y0};
          st.scrollLeft-=e.clientX-g.x0;window.scrollBy(0,-dy);wrG.lx=e.clientX;wrG.ly=e.clientY;return;
        }
      }
      const dx=e.clientX-g.x0;
      if(g.mode==='lift'||g.mode==='move'){
        if(g.mode==='lift'){if(Math.abs(dx)<=6)return;g.mode='move';wrPlayStop()}
        const h2=hitTest(e.clientX,e.clientY),single=wrRangeOk()&&wrCmp(wr.range.a,wr.range.b)===0;
        const on=h2&&(h2.onEv!=null?h2.onEv:h2.col);g.onto=null;
        if(single&&h2&&on!=null&&!(h2.bar===wr.range.a.bar&&on===wr.range.a.ev)&&wrSounding(wrEvAt({bar:h2.bar,ev:on}))){g.onto={bar:h2.bar,ev:on};wrShowBubble('Make a chord',e.clientX,e.clientY-40);return}
        if(h2){g.to={bar:h2.bar,ev:h2.ev};if(!wr.cur||wr.cur.bar!==g.to.bar||wr.cur.ev!==g.to.ev){wr.cur=g.to;renderWrite()}}
        wrShowBubble('Drop here',e.clientX,e.clientY-40);return}
      if(!g.moved&&Math.hypot(dx,dy)>6){
        g.moved=true;clearTimeout(g.hold);wrRingOff();
        if(g.mode==='select'){ // a drag from a head edits that note; from a selected note, the whole selection
          if(!g.inRange){const pt={bar:g.h.bar,ev:g.h.onEv};wr.range={a:pt,b:{...pt}};wr.rgap=null;wr.sel=null}
          g.mode='edit';g.axis=null;g.lenStep=0}
        else if(g.mode==='band0')g.mode='band'; // the mouse dragged from off a head: select
        if(g.mode==='band')wrHideHints();
        if(g.mode==='shift'){wrPlayStop();g.base=wr.score;g.semis=0;wrHideHints()}
      }
      if(g.mode==='band'){wrShowDragBand(g.x0,g.y0,e.clientX,e.clientY);return}
      if(g.mode==='shift'){wrShiftMove(g,e);return}
      if(g.mode==='edit'){
        if(g.axis){const R=st.getBoundingClientRect(),off=e.clientY<R.top-24||e.clientY>R.bottom+24||Math.abs(dy)>110;
          if(off){if(!g.del){g.del=true;wr.score=g.base;renderWrite()}wrHideHints();wrShowBubble('Let go to delete',e.clientX,e.clientY-24);$('wrBubble').classList.add('del');return}
          if(g.del){g.del=false;$('wrBubble').classList.remove('del');g.semis=0;g.lenDone=false}}
        if(!g.axis){if(Math.hypot(dx,dy)<6)return;g.axis=Math.abs(dx)>Math.abs(dy)?'len':'pitch';wrPlayStop();g.base=wr.score;g.semis=0;wrHideHints()}
        if(g.axis==='pitch'){wrShiftMove(g,e);return}
        wrLenMove(g,e,dx);return}
      if(g.mode!=='place')return;
      const L=wr.lay&&wr.lay.lines[g.h.line];if(!L)return;
      const clef=wrClefAt(g.h.bar);
      if(g.gx!=null){g.h=Object.assign({},g.h,{dia:wrDragDia(g.dia0,dy,Math.max(L.lineGap/2,8),clef)});
        wrShowBubble(wrHitName(g.h),g.gx,wrShowGhost(g.h,g.gx)-6);return}
      let dia;
      if(g.touch)dia=wrDragDia(g.dia0,dy,Math.max(L.lineGap/2,8),clef); // a finger: one step per 8+ px of travel
      else{const p=wrPoint(e.clientX,e.clientY);dia=wrYToDia(p.y,g.h.top!=null?g.h.top:L.staveTopY,L.lineGap,clef)}
      g.h=Object.assign({},g.h,{dia});
      const top=wrShowGhost(g.h,g.touch?g.x0:e.clientX);
      wrShowBubble(wrHitName(g.h),e.clientX,g.touch?e.clientY-56:top-6);
      return;
    }
    if(e.pointerType==='mouse'&&!e.buttons&&!g){ // hover: the ghost follows the mouse, snapped to lines and spaces
      const h=hitTest(e.clientX,e.clientY);
      st.style.cursor=h&&h.onEv!=null?'pointer':'';
      const p=wrPoint(e.clientX,e.clientY);
      if(!h||h.onEv!=null||wr.range||wr.selMode||!p||!wrInStaffBand(wr.lay,p.x,p.y)){wrHideHints();return} // no note goes there
      wrShowBubble(wrHitName(h),e.clientX,wrShowGhost(h,e.clientX)-6);
    }
  });
  const end=(e,cancel)=>{
    wrPtrs.delete(e.pointerId);
    const g=wrG;
    if(g&&g.pinch){if(wrPtrs.size<2)wrPinchEnd();if(!wrPtrs.size)wrG=null;return}
    if(!g||g.id!==e.pointerId)return;
    clearTimeout(g.hold);wrRingOff();cancelAnimationFrame(wrLoupeRaf);wrLoupeOff();
    if(g.mode==='lift'){wrG=null;wrHideHints();if(!cancel&&wrRangeOk())wrHoldMenu(wr.range,e.clientX,e.clientY);return}
    if(g.mode==='move'){wrG=null;wrHideHints();
      if(!cancel&&g.onto&&wrRangeOk()){ // onto a note: the lifted note joins it as a chord (up to 3)
        const src=wr.range.a,se=wrEvAt(src),te=wrEvAt(g.onto);wr.cur=g.cur0||wr.cur;
        if(se&&te&&wrSounding(se)){const n=new Set(te.ps.map(q=>q.m).concat(se.ps.map(q=>q.m)));
          if(n.size>WR_MAXCH){wrChordFull({bar:g.onto.bar,ev:g.onto.ev,_:0})||wrSay('A komuz plays up to 3 notes at once.');renderWrite();return}
          let sc=wr.score;for(const q of se.ps)sc=KScore.addToChord(sc,g.onto,{dia:q.dia,alter:q.m-KScore.diaToMidi(q.dia,0)}).score;
          sc=KScore.remove(sc,src).score;wrNoRange();wr.sel=null;wrPush({score:sc,cur:wr.cur});wrSay('Made a chord.');return}}
      if(cancel||!g.to||!wrRangeOk()){wr.cur=g.cur0||wr.cur;renderWrite();return}
      const list=KScore.rangeList(wr.score,wr.range.a,wr.range.b),res=wrMoveList(wr.score,list,g.to);
      if(!res){wr.cur=g.cur0||wr.cur;renderWrite();wrSay('Moving notes works on sheets without key, time or repeat changes.');return}
      wrNoRange();wr.sel=null;wrPush(res);wrSay(list.length>1?'Moved '+list.length+' notes.':'Note moved.');return}
    wrG=null;wrHideHints();
    if(g.mode==='edit'){ // one note: the drag is one undo step
      const base=g.base;$('wrBubble').classList.remove('del');if(!base){renderWrite();return}
      if(g.del&&!cancel){wr.score=base;const list=wrRangeOk()?KScore.rangeList(base,wr.range.a,wr.range.b):[{bar:g.h.bar,ev:g.h.onEv}];
        {const q=list.length===1&&list[0],ev=q&&base.bars[q.bar].ev[q.ev];
          if(ev&&wrSounding(ev)&&ev.ps.length>1){const sc=structuredClone(base),e2=sc.bars[q.bar].ev[q.ev],j=e2.ps.reduce((bi,pp,k)=>Math.abs(pp.dia-g.dia0)<Math.abs(e2.ps[bi].dia-g.dia0)?k:bi,0);
            e2.ps.splice(j,1);wrNoRange();wr.sel=null;wrPush({score:KScore.respell(sc),cur:wr.cur});wrSay('Note taken out of the chord.');return}}
        wrNoRange();wr.sel=null;wrPush(wrDelList(base,list));wrSay((list.length>1?list.length+' notes':'Note')+' deleted. Undo brings '+(list.length>1?'them':'it')+' back.');return}
      const now=wr.score;wr.score=base;
      if(!cancel&&now!==base)wrPush({score:g.axis==='pitch'&&g.semis&&wrRangeOk()?KScore.transposeRange(base,wr.range.a,wr.range.b,g.semis).score:now});else renderWrite();
      return;
    }
    if(g.mode==='shift'){ // the range drag: put the score back, then the move as one undo step
      const base=g.base;if(base)wr.score=base;
      if(!cancel&&base&&g.semis&&wrRangeOk())wrPush({score:KScore.transposeRange(base,wr.range.a,wr.range.b,g.semis).score});else renderWrite();
      return;
    }
    if(g.touch&&!cancel&&(g.mode==='tap0'||(g.scroll&&!g.moved)))wrLastTap={t:performance.now(),x:e.clientX,y:e.clientY}; // a tap: a second press may select
    if(cancel||g.scroll)return;
    if(g.mode==='band'){
      const r=g.p0?wrBandRange(wr.lay,g.p0,wrPoint(e.clientX,e.clientY)):null;
      if(r){wr.cur={bar:r.b.bar,ev:r.b.ev+1};wrSetRange(r.a,r.b)}
      else if(wr.range){wrNoRange();renderWrite()}
      return;
    }
    // a click (or a tap in Select mode) off the staff, with a range, or in Select mode: only the cursor moves
    const cursorOnly=g.mode==='tap0'||(g.mode==='band0'&&(g.touch||!g.staff||wr.range))||(g.mode!=='select'&&wr.selMode);
    if(cursorOnly||!g.h){
      wrNoRange();wr.sel=null;if(g.h)wr.cur={bar:g.h.bar,ev:g.h.ev};wrSaveDraft();renderWrite();return;
    }
    if(g.mode==='select'&&wr.selMode&&(wrRangeOk()||(wr.sel&&wrEvAt(wr.sel)))){wr.selMode=false;wrExtendTo({bar:g.h.bar,ev:g.h.onEv});return}
    if(g.mode==='select')wrSelect({bar:g.h.bar,ev:g.h.onEv});
    else if(wr.tool.chord)wrEnter(g.h.dia,null,g.h.near!=null?{bar:g.h.bar,ev:g.h.near}:null,false);
    else if(g.h.col!=null&&!wr.tool.rest)wrChordAdd({bar:g.h.bar,ev:g.h.col},g.h.dia);
    else wrEnter(g.h.dia,{bar:g.h.bar,ev:g.h.ev},null,wr.tool.rest);
  };
  st.addEventListener('pointerup',e=>end(e,false));
  st.addEventListener('pointercancel',e=>end(e,true));
  st.addEventListener('lostpointercapture',e=>end(e,true)); // after a pointerup this finds nothing left to do
  document.addEventListener('visibilitychange',()=>{if(document.hidden)wrPtrReset()});
  st.addEventListener('pointerleave',e=>{if(e.pointerType==='mouse'&&!wrG){wrHideHints();st.style.cursor=''}});
  addEventListener('scroll',()=>{if(!wrG)wrHideHints()},{passive:true});
  $('wrPal').addEventListener('click',e=>{
    const b=e.target.closest('button');if(!b||!wr.score)return;
    const d=b.dataset;
    if(d.sel){({copy:wrCopy,cut:wrCut,paste:wrPaste,clear:wrClearSel}[d.sel]||(()=>wrTranspose(+d.sel)))();return}
    if(d.len)wrLen({base:d.len});
    else if(d.alt!=null)wrAlter(+d.alt);
    else if(d.step!=null)wrStep(+d.step);
    else({dot:()=>wrLen({dots:wr.tool.dots?0:1}),tup:()=>wrLen({tup:wr.tool.tup?0:3}),rest:wrToggleRest,tie:wrTie,
      chord:wrToggleChord,del:wrDelete,up:()=>wrOctave(1),down:()=>wrOctave(-1),
      selmode:()=>{wr.selMode=!wr.selMode;wrSyncSelBar()}}[d.act]||(()=>{}))();
  });
  $('wrUndo').onclick=wrUndo;$('wrRedo').onclick=wrRedo;
  $('wrZoomIn').onclick=()=>wrSetZoom(wrZoomStep(wr.zoom||1,1));
  $('wrZoomOut').onclick=()=>wrSetZoom(wrZoomStep(wr.zoom||1,-1));
}
/* ---------- Write: bar settings (header picker) and More symbols ---------- */
/* Bar settings apply from the cursor's bar on (KScore.setBar); note symbols act on the edit target. */
const wrCurBar=()=>Math.min(wr.cur.bar,wr.score.bars.length-1);
const wrIsEmpty=s=>s.bars.length===1&&!s.bars[0].ev.length;
function wrBarSet(patch){const s=wr.score;if(s)wrPush({score:KScore.setBar(s,wrCurBar(),patch).score})}
/* quarter-note tempo from the cursor's bar on; on bar 1 it is the song's tempo */
function wrSetTempo(v){
  const s=wr.score,n=Math.round(Number(v));if(!s||!(n>=20&&n<=400)){wrSyncPal();return}
  const b=wrCurBar();
  if(b>0){wrBarSet({tempo:n});return}
  const c=structuredClone(s);c.tempo=n;delete c.bars[0].tempo;wrPush({score:c});
}
function wrSetPickup(v){
  const s=wr.score;if(!s||!wrIsEmpty(s))return;
  const ts=KScore.ctx(s,0).ts,p=wrPickupBeats(v,ts[0]*4/ts[1]);
  if(p===(s.pickup||0)){wrSyncPick();return}
  const c=structuredClone(s);c.pickup=p;wrPush({score:c});
}
function wrSyncPick(){
  const s=wr.score;if(!s)return;
  const b=wrCurBar(),c=KScore.ctx(s,b),ts=c.ts[0]+'/'+c.ts[1],pr=(el,on)=>el.setAttribute('aria-pressed',on?'true':'false');
  $('wrPickFrom').textContent='From bar '+(b+1)+' on';
  $('wrPick').querySelectorAll('[data-ts]').forEach(el=>pr(el,el.dataset.ts===ts));
  $('wrPick').querySelectorAll('[data-clef]').forEach(el=>pr(el,el.dataset.clef===c.clef));
  const keep=el=>document.activeElement===el; // never overwrite a field being typed in
  if(!keep($('wrTsN')))$('wrTsN').value=c.ts[0];
  if(!keep($('wrTsD')))$('wrTsD').value=String(c.ts[1]);
  $('wrKey').value=String(c.key);
  if(!keep($('wrTempo')))$('wrTempo').value=c.tempo;
  $('wrPickupRow').hidden=!wrIsEmpty(s);
  if(!keep($('wrPickup')))$('wrPickup').value=s.pickup||0;
}
function wrOpenPick(open){
  open=open==null?$('wrPick').hidden:open;
  $('wrPick').hidden=!open;$('wrInfo').setAttribute('aria-expanded',open?'true':'false');
  if(open)wrSyncPick();
}
function wrOpenSyms(open){
  open=open==null?$('wrSyms').hidden:open;
  $('wrSyms').hidden=!open;$('wrMore').setAttribute('aria-expanded',open?'true':'false');
  icoText($('wrMore'),'caret-down','More symbols');$('wrMore').append($('wrMore').firstChild);
  if(open)wrSyncSyms();
}
/* the section shown for the edit target: its own, or the bar's when it is the bar's first event */
function wrSecAt(p){
  const s=wr.score;if(!p||!s.bars[p.bar])return '';
  const e=s.bars[p.bar].ev[p.ev];
  return (e&&e.sec)||(p.ev===0&&s.bars[p.bar].sec)||'';
}
function wrSyncSyms(){
  const box=$('wrSyms');if(!box||box.hidden||!wr.score)return;
  const s=wr.score,b=wrCurBar(),bar=s.bars[b],tg=wrTarget(),e=wrEvAt(tg),L=(e&&e.look)||{},snd=wrSounding(e);
  const pr=(el,on,dis)=>{el.setAttribute('aria-pressed',on?'true':'false');el.disabled=!!dis};
  $('wrSymBar').textContent='Bar '+(b+1);
  box.querySelectorAll('[data-bar]').forEach(el=>{const k=el.dataset.bar;pr(el,k==='end1'?bar.ending===1:k==='end2'?bar.ending===2:!!bar[k])});
  box.querySelectorAll('[data-look]').forEach(el=>{const k=el.dataset.look;pr(el,k==='sl'?!!(e&&e.sl):!!L[k],k==='sl'?!snd:!e)});
  box.querySelectorAll('[data-slur]').forEach(el=>pr(el,L.slur===el.dataset.slur,!e));
  box.querySelectorAll('[data-dyn]').forEach(el=>pr(el,L.dyn===el.dataset.dyn,!e));
  if(document.activeElement!==$('wrSec'))$('wrSec').value=wrSecAt(wrSecTarget(s.bars,wr.cur,wr.sel));
  if(document.activeElement!==$('wrSymTempo'))$('wrSymTempo').value=KScore.ctx(s,b).tempo;
}
function wrLook(patch){const tg=wrTarget();if(tg&&wrEvAt(tg))wrEdit(KScore.setLook(wr.score,tg,patch))}
function wrSymClick(el){
  const d=el.dataset,s=wr.score,bar=s.bars[wrCurBar()],L=(wrEvAt(wrTarget())||{}).look||{};
  if(d.bar==='end1'||d.bar==='end2'){const n=d.bar==='end1'?1:2;wrBarSet({ending:bar.ending===n?null:n})}
  else if(d.bar)wrBarSet({[d.bar]:!bar[d.bar]});
  else if(d.look==='sl')wrSlide();
  else if(d.look)wrLook({[d.look]:!L[d.look]});
  else if(d.slur)wrLook({slur:L.slur===d.slur?null:d.slur});
  else if(d.dyn)wrLook({dyn:L.dyn===d.dyn?null:d.dyn});
}
/* section name (as typed; empty clears) where wrSecTarget says: the edit target, or the cursor's bar at a bar start */
function wrApplySec(){
  const s=wr.score;if(!s)return;
  const v=$('wrSec').value.trim(),tg=wrSecTarget(s.bars,wr.cur,wr.sel);
  if(v===wrSecAt(tg))return;
  wrEdit(KScore.setSection(s,tg,v||null));
}
/* Escape closes the picker, else the sheet; true when something closed */
function wrClosePops(){
  if(!$('wrPick').hidden){wrOpenPick(false);return true}
  if(!$('wrSyms').hidden){wrOpenSyms(false);return true}
  return false;
}
{
  const kSel=$('wrKey');
  for(let f=-7;f<=7;f++){const o=document.createElement('option');o.value=String(f);o.textContent=wrKeyName(f);kSel.appendChild(o)}
  $('wrInfo').onclick=()=>{if(wr.score)wrOpenPick()};
  $('wrPickClose').onclick=()=>wrOpenPick(false);
  $('wrPick').addEventListener('click',e=>{
    const b=e.target.closest('button');if(!b||!wr.score)return;
    if(b.dataset.ts)wrBarSet({ts:b.dataset.ts.split('/').map(Number)});
    else if(b.dataset.clef)wrBarSet({clef:b.dataset.clef});
  });
  const setTs=()=>{const ts=wrParseTs($('wrTsN').value,$('wrTsD').value);if(ts&&wr.score)wrBarSet({ts});else wrSyncPick()};
  $('wrTsSet').onclick=setTs;
  $('wrTsN').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();setTs()}});
  kSel.onchange=()=>{if(wr.score)wrBarSet({key:+kSel.value})};
  $('wrTempo').onchange=()=>wrSetTempo($('wrTempo').value);
  $('wrPickup').onchange=()=>wrSetPickup($('wrPickup').value);
  $('wrMore').onclick=()=>{if(wr.score)wrOpenSyms()};
  $('wrSyms').addEventListener('click',e=>{const b=e.target.closest('button');if(b&&wr.score&&!b.disabled)wrSymClick(b)});
  $('wrSec').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();wrApplySec()}});
  $('wrSymTempo').onchange=()=>wrSetTempo($('wrSymTempo').value);
}
