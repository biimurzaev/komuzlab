/* ---------- Write view: Draw mode (freehand ink -> notation) ---------- */
/* Uses core/ink.js (KInk) for DOM-free gesture recognition. When Draw mode is ON, #wrInkCanvas sits above the SVG
   inside #wrStaff so 1 finger draws ink and 2 fingers pinch-zoom/pan cleanly without fighting existing Write gestures. */
let wrDrawSt={on:false,ptrs:new Map(),pts:[],pinch:null,fadeRaf:0,toastTimer:0,canvas:null,toast:null};

function wrDrawEnsure(){
  const st=$('wrStaff');if(!st)return null;
  if(!wrDrawSt.canvas||!wrDrawSt.canvas.parentElement){
    const c=document.createElement('canvas');
    c.id='wrInkCanvas';c.className='wr-ink';c.setAttribute('aria-hidden','true');
    c.hidden=!wrDrawSt.on;
    st.appendChild(c);
    wrDrawSt.canvas=c;
    wrDrawBind(c);
  }
  if(!wrDrawSt.toast){
    const t=document.createElement('div');
    t.id='wrInkToast';t.className='wr-ink-toast';t.setAttribute('aria-live','polite');t.hidden=true;
    document.body.appendChild(t);
    wrDrawSt.toast=t;
  }
  return wrDrawSt.canvas;
}

function wrDrawSyncCanvas(){
  const st=$('wrStaff'),c=wrDrawEnsure();if(!st||!c)return;
  c.hidden=!wrDrawSt.on;
  if(!wrDrawSt.on)return;
  const svg=st.querySelector('svg');
  const w=Math.max(st.clientWidth||0,svg?Math.ceil(svg.getBoundingClientRect().width):0);
  const h=Math.max(st.clientHeight||104,svg?Math.ceil(svg.getBoundingClientRect().height):104);
  const dpr=Math.min(2,window.devicePixelRatio||1);
  if(c.dataset.w!==String(w)||c.dataset.h!==String(h)||c.dataset.dpr!==String(dpr)){
    c.width=Math.max(1,Math.round(w*dpr));
    c.height=Math.max(1,Math.round(h*dpr));
    c.style.width=w+'px';
    c.style.height=h+'px';
    c.dataset.w=String(w);c.dataset.h=String(h);c.dataset.dpr=String(dpr);
  }
}

function wrDrawToast(text,cx,cy){
  wrDrawEnsure();const t=wrDrawSt.toast;if(!t)return;
  clearTimeout(wrDrawSt.toastTimer);
  t.textContent=text;
  const W=document.documentElement.clientWidth||400;
  const x=cx==null?W/2:Math.max(72,Math.min(W-72,cx));
  const y=cy==null?120:Math.max(52,cy-42);
  t.style.left=x+'px';t.style.top=y+'px';
  t.hidden=false;t.classList.add('show');
  wrDrawSt.toastTimer=setTimeout(()=>{t.classList.remove('show');setTimeout(()=>{if(!t.classList.contains('show'))t.hidden=true},180)},1400);
}

function wrToggleDraw(on){
  wrDrawSt.on=on==null?!wrDrawSt.on:!!on;
  const st=$('wrStaff'),btn=$('wrDrawBtn'),hint=$('wrDrawHint');
  if(st)st.classList.toggle('wr-drawing',wrDrawSt.on);
  if(btn)btn.setAttribute('aria-pressed',wrDrawSt.on?'true':'false');
  if(hint)hint.hidden=!wrDrawSt.on;
  wrDrawSt.ptrs.clear();wrDrawSt.pts=[];wrDrawSt.pinch=null;
  wrDrawSyncCanvas();
  if(wrDrawSt.on){wrDrawClear();wrHideHints();wrHoldClose();wrDrawMaybeGuide()}
}

function wrDrawClear(){
  const c=wrDrawSt.canvas;if(!c)return;
  cancelAnimationFrame(wrDrawSt.fadeRaf);
  const ctx=c.getContext('2d');if(ctx)ctx.clearRect(0,0,c.width,c.height);
}

function wrDrawStroke(pts,alpha){
  const c=wrDrawSt.canvas;if(!c||!pts.length)return;
  const ctx=c.getContext('2d');if(!ctx)return;
  const dpr=Number(c.dataset.dpr)||1;
  ctx.save();
  ctx.setTransform(dpr,0,0,dpr,0,0);
  ctx.clearRect(0,0,c.width/dpr,c.height/dpr);
  ctx.globalAlpha=alpha==null?0.9:alpha;
  ctx.strokeStyle='#8A3B2E';
  ctx.fillStyle='#8A3B2E';
  ctx.lineWidth=3.2;
  ctx.lineCap='round';
  ctx.lineJoin='round';
  if(pts.length===1){
    ctx.beginPath();ctx.arc(pts[0].x,pts[0].y,2.2,0,Math.PI*2);ctx.fill();
  }else{
    ctx.beginPath();ctx.moveTo(pts[0].x,pts[0].y);
    for(let i=1;i<pts.length-1;i++){
      const mx=(pts[i].x+pts[i+1].x)/2,my=(pts[i].y+pts[i+1].y)/2;
      ctx.quadraticCurveTo(pts[i].x,pts[i].y,mx,my);
    }
    const last=pts[pts.length-1];ctx.lineTo(last.x,last.y);
    ctx.stroke();
  }
  ctx.restore();
}

function wrDrawFadeOut(pts){
  cancelAnimationFrame(wrDrawSt.fadeRaf);
  const snap=pts.slice(),t0=performance.now(),dur=260;
  const step=()=>{
    const k=1-(performance.now()-t0)/dur;
    if(k<=0){wrDrawClear();return}
    wrDrawStroke(snap,0.85*k);
    wrDrawSt.fadeRaf=requestAnimationFrame(step);
  };
  wrDrawSt.fadeRaf=requestAnimationFrame(step);
}

function wrInkCtx(){
  const lay=wr.lay,s=wr.score;
  if(!lay||!s||!lay.lines||!lay.lines.length)return {lineGap:10,lines:[],noteHeads:[]};
  const heads=[];
  lay.lines.forEach((L,li)=>{
    L.bars.forEach(B=>{
      const bar=s.bars[B.i];if(!bar)return;
      const clef=wrClefAt(B.i),hw=L.lineGap*1.2;
      B.evX.forEach((ex,k)=>{
        const ev=bar.ev[k];if(!ev)return;
        const isRest=!!ev.rest||!ev.ps||!ev.ps.length;
        const dia=isRest?wrTopDia(clef)-4:ev.ps[Math.floor(ev.ps.length/2)].dia;
        heads.push({
          bar:B.i,ev:k,
          x:ex+hw/2,
          y:wrDiaToY(dia,L.staveTopY,L.lineGap,clef),
          line:li,
          isRest,
        });
      });
    });
  });
  return {lineGap:lay.lines[0].lineGap||10,lines:lay.lines,noteHeads:heads};
}

function wrInkToLocal(cx,cy){
  const c=wrDrawSt.canvas;if(!c)return null;
  const r=c.getBoundingClientRect();
  return {x:cx-r.left,y:cy-r.top,r};
}

function wrInkApply(res,clientX,clientY){
  if(!res||!wr.score||!wr.lay)return;
  const s=wr.score;
  if(res.kind==='quarter'||res.kind==='whole'){
    const h=wrHit(wr.lay,res.x,res.y,i=>({clef:wrClefAt(i),evs:s.bars[i]?s.bars[i].ev:[]}));
    if(!h)return;
    const base=res.kind==='whole'?'w':'q';
    const r=KScore.place(s,{bar:h.bar,ev:h.ev},{base,dots:0,dia:h.dia});
    wr.sel=null;wrNoRange();wrPush(r);
    const a=KScore.alterAt(r.score,{bar:h.bar,ev:h.ev},h.dia);
    const nm=wrNoteName(h.dia,a);
    wrDrawToast((res.kind==='whole'?'Whole note ':'Quarter note ')+nm,clientX,clientY);
    try{if(typeof pluck==='function')pluck(KScore.diaToMidi(h.dia,a),0,null,.45)}catch(_){}
    return;
  }
  if(res.kind==='beam'){
    let sc=s,changed=0,sample='8';
    for(const n of res.notes){
      const ev=sc.bars[n.bar]&&sc.bars[n.bar].ev[n.ev];
      if(!ev||ev.rest)continue;
      const nb=KInk.inkNextBeamLen(ev.base);
      sample=nb;
      sc=KScore.setLength(sc,{bar:n.bar,ev:n.ev},{base:nb,dots:ev.dots||0,tup:ev.tup===3?3:0}).score;
      changed++;
    }
    if(!changed)return;
    wrNoRange();wr.sel=null;wrPush({score:sc,cur:wr.cur});
    const label={8:'eighth','16':'sixteenth','32':'32nd'}[sample]||sample;
    wrDrawToast(changed+' → '+label+(changed===1?' note':' notes'),clientX,clientY);
    return;
  }
  if(res.kind==='tie'){
    const evA=s.bars[res.from.bar]&&s.bars[res.from.bar].ev[res.from.ev];
    if(!evA||evA.rest||!evA.ps||!evA.ps.length)return;
    const wasTied=!!evA.tie;
    const r=KScore.toggleTie(s,res.from);
    if(r&&r.score){
      const evAfter=r.score.bars[res.from.bar]&&r.score.bars[res.from.bar].ev[res.from.ev];
      if(evAfter&&!!evAfter.tie===wasTied){
        wrDrawToast('Same pitch needed to tie',clientX,clientY);
      }else{
        wrEdit(r);
        wrDrawToast(wasTied?'Untied':'Tied',clientX,clientY);
      }
    }
    return;
  }
  if(res.kind==='lasso'){
    const first=res.notes[0],last=res.notes[res.notes.length-1];
    wr.cur={bar:last.bar,ev:last.ev+1};
    wrSetRange({bar:first.bar,ev:first.ev},{bar:last.bar,ev:last.ev});
    wrDrawToast('Selected '+res.notes.length+(res.notes.length===1?' note':' notes'),clientX,clientY);
    return;
  }
  if(res.kind==='tap'){
    if(res.hit){
      const pt={bar:res.hit.bar,ev:res.hit.ev};
      wrHoldMenu({a:pt,b:{...pt}},clientX,clientY);
    }else{
      const h=wrHit(wr.lay,res.x,res.y,i=>({clef:wrClefAt(i),evs:s.bars[i]?s.bars[i].ev:[]}));
      wrNoRange();wr.sel=null;
      if(h)wr.cur={bar:h.bar,ev:h.ev};
      wrSaveDraft();renderWrite();
    }
    return;
  }
  wrDrawToast('Try stick · circle · line · smile · loop',clientX,clientY);
}

function wrDuplicate(){
  const r=wrSelRange();if(!r||!wr.score)return false;
  const clip=KScore.copyRange(wr.score,r.a,r.b);
  if(!clip||!clip.events||!clip.events.length)return false;
  const hi=wrCmp(r.a,r.b)<=0?r.b:r.a;
  const after={bar:hi.bar,ev:hi.ev+1};
  const res=KScore.pasteAt(wr.score,after,clip);
  wr.sel=null;
  if(res&&res.range)wr.range=res.range;else wrNoRange();
  wr.rgap=null;
  wrPush({score:res.score,cur:res.cur||after});
  const n=clip.events.length;
  wrSay('Duplicated '+n+(n===1?' note.':' notes.'));
  wrDrawToast('Duplicated '+n+(n===1?' note':' notes'));
  return true;
}

function wrDrawPinchStart(){
  const [a,b]=[...wrDrawSt.ptrs.values()],svg=$('wrStaff').querySelector('svg');
  const m={x:(a.x+b.x)/2,y:(a.y+b.y)/2};
  wrDrawSt.pinch={d0:Math.hypot(a.x-b.x,a.y-b.y)||1,z0:wr.zoom||1,z:wr.zoom||1,last:m,svg};
  wrDrawSt.pts=[];wrDrawClear();
  if(svg){const r=svg.getBoundingClientRect();svg.style.transformOrigin=(m.x-r.left)+'px '+(m.y-r.top)+'px'}
}
function wrDrawPinchMove(){
  const p=wrDrawSt.pinch;if(!p||wrDrawSt.ptrs.size<2)return;
  const [a,b]=[...wrDrawSt.ptrs.values()],m={x:(a.x+b.x)/2,y:(a.y+b.y)/2};
  p.z=wrClampZoom(p.z0*Math.hypot(a.x-b.x,a.y-b.y)/p.d0);
  $('wrStaff').scrollLeft-=m.x-p.last.x;window.scrollBy(0,-(m.y-p.last.y));
  p.last=m;
  if(p.svg)p.svg.style.transform='scale('+(p.z/p.z0)+')';
}
function wrDrawPinchEnd(){
  const p=wrDrawSt.pinch;if(!p)return;
  wrDrawSt.pinch=null;
  if(p.svg){p.svg.style.transform='';p.svg.style.transformOrigin=''}
  wrSetZoom(p.z,p.last.x,p.last.y);
  wrDrawSyncCanvas();
}

function wrDrawBind(c){
  c.addEventListener('pointerdown',e=>{
    if(!wrDrawSt.on||!wr.score||!wr.lay||(e.pointerType==='mouse'&&e.button!==0))return;
    e.preventDefault();e.stopPropagation();
    try{c.setPointerCapture(e.pointerId)}catch(_){}
    wrHoldClose();
    wrDrawSt.ptrs.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(wrDrawSt.ptrs.size===2){wrDrawPinchStart();return}
    if(wrDrawSt.ptrs.size>2||wrDrawSt.pinch)return;
    cancelAnimationFrame(wrDrawSt.fadeRaf);
    const p=wrInkToLocal(e.clientX,e.clientY);
    wrDrawSt.pts=p?[{x:p.x,y:p.y}]:[];
    wrDrawStroke(wrDrawSt.pts,0.92);
  });
  c.addEventListener('pointermove',e=>{
    if(!wrDrawSt.on||!wrDrawSt.ptrs.has(e.pointerId))return;
    e.preventDefault();e.stopPropagation();
    wrDrawSt.ptrs.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(wrDrawSt.pinch){wrDrawPinchMove();return}
    if(wrDrawSt.ptrs.size!==1||!wrDrawSt.pts.length)return;
    const p=wrInkToLocal(e.clientX,e.clientY);if(!p)return;
    const last=wrDrawSt.pts[wrDrawSt.pts.length-1];
    if(Math.hypot(p.x-last.x,p.y-last.y)>=1.5){
      wrDrawSt.pts.push({x:p.x,y:p.y});
      wrDrawStroke(wrDrawSt.pts,0.92);
    }
  });
  const finish=(e,cancel)=>{
    if(!wrDrawSt.ptrs.has(e.pointerId))return;
    e.stopPropagation();
    wrDrawSt.ptrs.delete(e.pointerId);
    if(wrDrawSt.pinch){
      if(wrDrawSt.ptrs.size<2)wrDrawPinchEnd();
      return;
    }
    const pts=wrDrawSt.pts;wrDrawSt.pts=[];
    if(cancel||!pts.length){wrDrawClear();return}
    wrDrawFadeOut(pts);
    const res=KInk.inkClassify(pts,wrInkCtx());
    wrInkApply(res,e.clientX,e.clientY);
    wrDrawSyncCanvas();
  };
  c.addEventListener('pointerup',e=>finish(e,false));
  c.addEventListener('pointercancel',e=>finish(e,true));
}

/* ---------- Draw mode animated tutorial / demo ---------- */
const WR_GUIDE_KEY='komuzlab.drawGuideSeen.v1';
const WR_GUIDE_STAFF='<g stroke="#C8BBAE" stroke-width="1.2">'
  +'<line x1="20" y1="36" x2="320" y2="36"/><line x1="20" y1="50" x2="320" y2="50"/>'
  +'<line x1="20" y1="64" x2="320" y2="64"/><line x1="20" y1="78" x2="320" y2="78"/>'
  +'<line x1="20" y1="92" x2="320" y2="92"/></g>';
const WR_GUIDE_STEPS=[
  {
    title:'1. Draw a quarter note',
    desc:'Draw a vertical stick on a line or space. Its middle sets the pitch.',
    svg:WR_GUIDE_STAFF
      +'<path class="wr-guide-stroke" d="M 165 34 L 166 90"/>'
      +'<ellipse cx="165" cy="64" rx="8" ry="5.8" transform="rotate(-18 165 64)" fill="#2A211C" opacity=".28"/>'
      +'<line x1="172" y1="64" x2="172" y2="30" stroke="#2A211C" stroke-width="2" opacity=".28"/>'
  },
  {
    title:'2. Draw a whole note',
    desc:'Draw a small closed circle on an empty line or space to place a whole note.',
    svg:WR_GUIDE_STAFF
      +'<path class="wr-guide-stroke" d="M 150 64 A 15 11 0 1 1 180 64 A 15 11 0 1 1 150 64"/>'
      +'<ellipse cx="165" cy="64" rx="10" ry="6.5" fill="none" stroke="#2A211C" stroke-width="2.4" opacity=".28"/>'
  },
  {
    title:'3. Beam notes (8th & 16th)',
    desc:'Draw a line across notes to turn them into eighths. Draw a second line across a pair to turn just those into sixteenths.',
    svg:WR_GUIDE_STAFF
      +'<g fill="#2A211C" stroke="#2A211C">'
      +'<ellipse cx="95" cy="71" rx="7" ry="5" transform="rotate(-18 95 71)"/>'
      +'<ellipse cx="145" cy="71" rx="7" ry="5" transform="rotate(-18 145 71)"/>'
      +'<ellipse cx="195" cy="71" rx="7" ry="5" transform="rotate(-18 195 71)"/>'
      +'<ellipse cx="245" cy="71" rx="7" ry="5" transform="rotate(-18 245 71)"/>'
      +'<line x1="101" y1="71" x2="101" y2="34" stroke-width="2"/>'
      +'<line x1="151" y1="71" x2="151" y2="34" stroke-width="2"/>'
      +'<line x1="201" y1="71" x2="201" y2="34" stroke-width="2"/>'
      +'<line x1="251" y1="71" x2="251" y2="34" stroke-width="2"/></g>'
      +'<path class="wr-guide-stroke" d="M 96 34 L 256 34"/>'
      +'<path class="wr-guide-stroke d2" d="M 196 42 L 256 42"/>'
  },
  {
    title:'4. Draw a smile to tie',
    desc:'Draw a curved smile or frown between two notes of the same pitch to tie or untie them.',
    svg:WR_GUIDE_STAFF
      +'<g fill="#2A211C" stroke="#2A211C">'
      +'<ellipse cx="125" cy="64" rx="7.5" ry="5.5" transform="rotate(-18 125 64)"/>'
      +'<ellipse cx="215" cy="64" rx="7.5" ry="5.5" transform="rotate(-18 215 64)"/>'
      +'<line x1="132" y1="64" x2="132" y2="28" stroke-width="2"/>'
      +'<line x1="222" y1="64" x2="222" y2="28" stroke-width="2"/></g>'
      +'<path class="wr-guide-stroke" d="M 125 78 Q 170 106 215 78"/>'
  },
  {
    title:'5. Circle to select & duplicate',
    desc:'Loop around any group of notes to select them, then Copy, Duplicate, transpose, or Delete.',
    svg:WR_GUIDE_STAFF
      +'<g fill="#2A211C" stroke="#2A211C">'
      +'<ellipse cx="115" cy="64" rx="7" ry="5" transform="rotate(-18 115 64)"/>'
      +'<ellipse cx="165" cy="57" rx="7" ry="5" transform="rotate(-18 165 57)"/>'
      +'<ellipse cx="215" cy="64" rx="7" ry="5" transform="rotate(-18 215 64)"/>'
      +'<line x1="121" y1="64" x2="121" y2="30" stroke-width="2"/>'
      +'<line x1="171" y1="57" x2="171" y2="24" stroke-width="2"/>'
      +'<line x1="221" y1="64" x2="221" y2="30" stroke-width="2"/></g>'
      +'<path class="wr-guide-stroke" d="M 85 58 C 85 20 245 20 245 58 C 245 96 85 96 85 58 Z"/>'
  },
  {
    title:'6. Pinch to zoom & tap to edit',
    desc:'Use two fingers anytime to pinch-zoom and pan around the sheet. Tap any single note to edit its pitch, accidental, dot, or delete it.',
    svg:WR_GUIDE_STAFF
      +'<circle cx="135" cy="64" r="14" fill="none" stroke="#8A3B2E" stroke-width="2.5" stroke-dasharray="4 4"/>'
      +'<circle cx="205" cy="64" r="14" fill="none" stroke="#8A3B2E" stroke-width="2.5" stroke-dasharray="4 4"/>'
      +'<path class="wr-guide-stroke" d="M 122 64 L 84 64"/>'
      +'<path class="wr-guide-stroke d2" d="M 218 64 L 256 64"/>'
  },
];
let wrGuideIdx=0,wrGuideEl=null;

function wrDrawMaybeGuide(){
  try{if(localStorage.getItem(WR_GUIDE_KEY)==='1')return}catch(_){}
  wrDrawOpenGuide(0);
}

function wrDrawCloseGuide(){
  if(wrGuideEl)wrGuideEl.hidden=true;
  try{localStorage.setItem(WR_GUIDE_KEY,'1')}catch(_){}
}

function wrDrawRenderGuide(){
  if(!wrGuideEl)return;
  const s=WR_GUIDE_STEPS[wrGuideIdx];
  wrGuideEl.querySelector('.wr-guide-stage').innerHTML='<svg viewBox="0 0 340 124" aria-hidden="true">'+s.svg+'</svg>';
  wrGuideEl.querySelector('.wr-guide-step').textContent=s.title;
  wrGuideEl.querySelector('.wr-guide-desc').textContent=s.desc;
  wrGuideEl.querySelectorAll('.wr-guide-dot').forEach((d,i)=>d.classList.toggle('on',i===wrGuideIdx));
  wrGuideEl.querySelector('[data-g="prev"]').disabled=wrGuideIdx===0;
  const nx=wrGuideEl.querySelector('[data-g="next"]');
  nx.textContent=wrGuideIdx===WR_GUIDE_STEPS.length-1?'Start drawing':'Next';
}

function wrDrawOpenGuide(start){
  if(start!=null)wrGuideIdx=Math.max(0,Math.min(WR_GUIDE_STEPS.length-1,start));
  if(!wrGuideEl){
    const back=document.createElement('div');
    back.id='wrGuideBack';back.className='wr-guide-back';back.hidden=true;
    back.setAttribute('role','dialog');back.setAttribute('aria-modal','true');back.setAttribute('aria-label','Draw mode guide');
    back.innerHTML='<div class="wr-guide">'
      +'<div class="wr-guide-top"><h3>Draw Mode Guide</h3><button type="button" class="wr-guide-x" data-g="close" aria-label="Close guide">×</button></div>'
      +'<div class="wr-guide-stage"></div>'
      +'<p class="wr-guide-step"></p><p class="wr-guide-desc"></p>'
      +'<div class="wr-guide-dots">'+WR_GUIDE_STEPS.map((_,i)=>'<button type="button" class="wr-guide-dot" data-gi="'+i+'" aria-label="Step '+(i+1)+'"></button>').join('')+'</div>'
      +'<div class="wr-guide-foot"><button type="button" class="btn ghost small" data-g="prev">Back</button><button type="button" class="btn small" data-g="next">Next</button></div>'
      +'</div>';
    back.addEventListener('click',e=>{
      if(e.target===back){wrDrawCloseGuide();return}
      const b=e.target.closest('button');if(!b)return;
      if(b.dataset.gi!=null){wrGuideIdx=+b.dataset.gi;wrDrawRenderGuide();return}
      if(b.dataset.g==='close'){wrDrawCloseGuide();return}
      if(b.dataset.g==='prev'){wrGuideIdx=Math.max(0,wrGuideIdx-1);wrDrawRenderGuide();return}
      if(b.dataset.g==='next'){
        if(wrGuideIdx>=WR_GUIDE_STEPS.length-1)wrDrawCloseGuide();
        else{wrGuideIdx++;wrDrawRenderGuide()}
      }
    });
    document.addEventListener('keydown',e=>{
      if(!wrGuideEl||wrGuideEl.hidden)return;
      if(e.key==='Escape')wrDrawCloseGuide();
      else if(e.key==='ArrowRight'&&wrGuideIdx<WR_GUIDE_STEPS.length-1){wrGuideIdx++;wrDrawRenderGuide()}
      else if(e.key==='ArrowLeft'&&wrGuideIdx>0){wrGuideIdx--;wrDrawRenderGuide()}
    });
    document.body.appendChild(back);
    wrGuideEl=back;
  }
  wrDrawRenderGuide();
  wrGuideEl.hidden=false;
}

/* Keep the canvas sized after every Write render and wire buttons */
{
  const _origRender=renderWrite;
  renderWrite=function(){
    _origRender.apply(this,arguments);
    if(wrDrawSt.on)wrDrawSyncCanvas();
  };
  const db=$('wrDrawBtn');
  if(db)db.onclick=()=>wrToggleDraw();
  const gb=$('wrDrawGuideBtn');
  if(gb)gb.onclick=()=>wrDrawOpenGuide(0);
  const pal=$('wrPal');
  if(pal)pal.addEventListener('click',e=>{
    const b=e.target.closest('button[data-sel="dup"]');
    if(b&&wr.score)wrDuplicate();
  },true);
}
