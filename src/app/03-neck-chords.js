/* ---------- neck ---------- */
/* neck columns: the open column is narrower (nothing is pressed there) */
const neckX=o=>o===0?34:34+24+(o-1)*30, neckW=o=>o===0?24:30, neckC=o=>neckX(o)+neckW(o)/2;
function renderNeck(){
  const svg=$('neck'),L=34,CW=30,top=24,gap=34,END=neckX(NECK_OFF)+CW;let keys='';
  const rowY=s=>top+(s-1)*gap+12; // string 1 on top
  let h=`<rect x="${L}" y="${top}" width="${END-L}" height="${gap*2+24}" rx="8" fill="var(--wood)" opacity=".35"/>`;
  // the komuz's painted marks: those fret columns are lighter, so they read at a glance
  NECK_DOTS.forEach(o=>{h+=`<rect class="nk-mark" x="${neckX(o)}" y="${top}" width="${CW}" height="${gap*2+24}" fill="#fff" opacity=".85" pointer-events="none"/>`});
  if(neckWindow!=null){h+=`<rect x="${neckX(neckWindow)}" y="${top-4}" width="${CW*4}" height="${gap*2+32}" rx="8" fill="var(--accent)" opacity=".14" stroke="var(--accent)" stroke-opacity=".5"/>`;
    h+=`<text x="${neckX(neckWindow)+CW*2}" y="${top-12}" text-anchor="middle" font-size="11" fill="var(--accent)">${posName(neckWindow)}</text>`}
  // painted dots on the fingerboard, like a real komuz: centred between strings 1-2 and 2-3, same offsets for every string
  for(let o=0;o<=NECK_OFF;o++){
    h+=`<text x="${neckC(o)}" y="${top+gap*2+38}" text-anchor="middle" font-size="11" fill="var(--muted)">${o===0?'open':'+'+o}</text>`;
    if(o>0)h+=`<line x1="${neckX(o)}" y1="${top+2}" x2="${neckX(o)}" y2="${top+gap*2+22}" stroke="var(--wood-deep)" stroke-opacity=".18" stroke-dasharray="2 3"/>`;
  }
  for(let s=1;s<=3;s++){
    const y=rowY(s);
    h+=`<text x="4" y="${y+4}" font-size="11" fill="var(--muted)">S${s}</text>`;
    h+=`<line x1="${L}" y1="${y}" x2="${END}" y2="${y}" stroke="var(--wood-deep)" stroke-width="${s===2?2:1.4}" opacity=".7"/>`;
    for(let o=0;o<=NECK_OFF;o++){
      const m=tuning[s]+o,cx=neckC(o);
      const mk=neckMarks.find(k=>k.s===s&&k.off===o);
      if(mk){h+=`<circle cx="${cx}" cy="${y}" r="11" fill="var(--dot)"/><text x="${cx}" y="${y+4}" text-anchor="middle" font-size="11" font-weight="600" fill="var(--dot-fg)">${mk.f}</text>`;
        h+=`<text x="${cx}" y="${y-14}" text-anchor="middle" font-size="11" fill="var(--fg)">${nm(m)}</text>`}
      else{h+=`<rect x="${cx-12}" y="${y-12}" width="24" height="24" fill="transparent" data-m="${m}" data-s="${s}" style="cursor:pointer"/><text x="${cx}" y="${y-4}" text-anchor="middle" font-size="11" fill="var(--muted)" pointer-events="none">${nm(m)}</text>`;
        const kl=HOVER&&KLAB[s][o];if(kl){const kw=Math.max(14,kl.length*7+4);keys+=`<rect x="${cx-kw/2}" y="${y+3}" width="${kw}" height="14" rx="3" fill="var(--surface)" stroke="var(--line-strong)" stroke-width=".75"/><text x="${cx}" y="${y+14}" text-anchor="middle" font-size="11" fill="var(--muted)" font-family="var(--mono)">${kl.replace('&','&amp;').replace('<','&lt;')}</text>`}}
    }
  }
  if(keys)h+=`<g class="nk-keys" pointer-events="none" aria-hidden="true">${keys}</g>`;
  svg.innerHTML=h;
}
/* keycaps on the neck show while the computer keyboard is in use, and fade after 4 s without a key */
let kbIdle=0;function kbSeen(){const n=$('neck');if(!n)return;n.classList.add('kb-on');clearTimeout(kbIdle);kbIdle=setTimeout(()=>n.classList.remove('kb-on'),4000)}
/* neck: tap to pluck, drag along a string to slide */
const NECK={L:34,CW:30,OW:24,top:24,gap:34};
let neckDrag=null;
function neckCell(ev){const svg=$('neck');const pt=svg.createSVGPoint();pt.x=ev.clientX;pt.y=ev.clientY;const ctm=svg.getScreenCTM();if(!ctm)return null;const p=pt.matrixTransform(ctm.inverse());
  const o=p.x<NECK.L+NECK.OW?(p.x<NECK.L?-1:0):1+Math.floor((p.x-NECK.L-NECK.OW)/NECK.CW);const s=Math.round((p.y-NECK.top-12)/NECK.gap)+1;return {o:Math.max(0,Math.min(NECK_OFF,o)),s,y:p.y,inside:o>=0&&o<=NECK_OFF&&s>=1&&s<=3&&Math.abs(p.y-(NECK.top+(s-1)*NECK.gap+12))<17}}
(function(){const svg=$('neck');
  svg.addEventListener('pointerdown',ev=>{const c=neckCell(ev);if(!c||!c.inside)return;neckDrag={s:c.s,o:c.o,id:ev.pointerId};try{svg.setPointerCapture(ev.pointerId)}catch(e){}pluck(tuning[c.s]+c.o,0,c.s);neckFlash(c.s,c.o)});
  svg.addEventListener('pointermove',ev=>{if(!neckDrag||ev.pointerId!==neckDrag.id)return;const c=neckCell(ev);if(!c||c.o===neckDrag.o)return;neckDrag.o=c.o;glide(tuning[neckDrag.s]+c.o,0,neckDrag.s,0.05);neckFlash(neckDrag.s,c.o)});
  const end=ev=>{if(neckDrag&&ev.pointerId===neckDrag.id){neckDrag=null;neckFlash(null)}};
  svg.addEventListener('pointerup',end);svg.addEventListener('pointercancel',end);
})();
function neckFlash(s,o){const svg=$('neck');let d=svg.querySelector('#neckDot');if(s==null){if(d)d.remove();return}
  if(!d){d=document.createElementNS('http://www.w3.org/2000/svg','circle');d.id='neckDot';d.setAttribute('r','9');d.setAttribute('fill','var(--accent)');d.setAttribute('opacity','.55');d.setAttribute('pointer-events','none');svg.appendChild(d)}
  d.setAttribute('cx',neckC(o));d.setAttribute('cy',NECK.top+(s-1)*NECK.gap+12)}
function showOnNeck(marks,w,label){neckMarks=marks;neckWindow=w;$('neckLabel').textContent=label||'Neck';renderNeck()}

/* ---------- notation ---------- */
const isNote=t=>t&&t.f!=null;
function durSuf(d){return KCore.durSuf(d)} function sufDur(s){return KCore.sufDur(s)} // single source of truth in kcore (incl. triplet "t")
function qDur(b){const ok=[0.25,0.375,0.5,0.75];if(b<0.875){return ok.reduce((a,x)=>Math.abs(x-b)<Math.abs(a-b)?x:a)}return Math.max(1,Math.round(b*4)/4)}
const escH=x=>String(x).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
function tokHTML(t){
  if(t.miss)return `<span class="miss" title="Out of reach in this tuning">${so(t.m)}${oct(t.m)}</span>`;
  if(t.sec!=null)return `<span class="sec">${escH(t.sec)}</span>`;
  if(t.pos!=null)return `<span class="pos">[${posTag(t.pos)}]</span>`;
  return `${[t,...(t.extra||[])].map(n=>n.f+'<sup>'+n.s+'</sup>').join('+')}${durSuf(t.d)}${t.sl?'<b class="slm">/</b>':''}`;
}
function tokText(t){return KCore.tokText(t)}
/* per-note extras (section start, slide to next) by note index */
function decorate(toks,meta){
  if(!toks||!meta)return toks;const out=[];let i=0,pend=null;
  toks.forEach(t=>{if(t.pos!=null){pend=t;return}
    if(isNote(t)){const mm=meta[i]||{};if(mm.sec)out.push({sec:mm.sec});if(pend){out.push(pend);pend=null}out.push({...t,sl:!!mm.sl});i++}});
  return out;
}
function parseTab(txt){return KCore.parseTab(txt)}
function tabPitches(toks,t){return toks.filter(isNote).map(k=>({m:t[k.s]+(k.f===0?0:k.w+k.f-1),d:k.d||1,sl:!!k.sl,src:k}))}

/* ---------- melody fingering (DP over position windows) ---------- */
function fingerMelody(pitches,t,durs,slides){return KCore.finger(pitches.map((m,i)=>({ps:[m],d:durs?durs[i]:1,sl:!!(slides&&slides[i])})),t)}

/* ---------- chords ---------- */
const QUAL={'':[0,4,7],'maj':[0,4,7],'m':[0,3,7],'min':[0,3,7],'7':[0,4,7,10],'m7':[0,3,7,10],'maj7':[0,4,7,11],'sus2':[0,2,7],'sus4':[0,5,7],'sus':[0,5,7],'dim':[0,3,6],'aug':[0,4,8],'+':[0,4,8],'5':[0,7],'6':[0,4,7,9],'m6':[0,3,7,9],'add9':[0,4,7,2],'9':[0,4,10,2]};
const ROOT={C:0,D:2,E:4,F:5,G:7,A:9,B:11};
function parseChord(str){
  const mt=/^([A-Ga-g])([#b♯♭]?)(.*)$/.exec(str.trim());if(!mt)return null;
  let r=ROOT[mt[1].toUpperCase()];if(/[#♯]/.test(mt[2]))r++;if(/[b♭]/.test(mt[2]))r--;r=(r+12)%12;
  const q=mt[3].replace(/^M(?=aj)/,'m').toLowerCase()==='major'?'':mt[3];
  const key=Object.prototype.hasOwnProperty.call(QUAL,q)?q:(Object.prototype.hasOwnProperty.call(QUAL,q.toLowerCase())?q.toLowerCase():null);
  if(key==null)return null;
  const iv=QUAL[key];const set=iv.map(i=>(r+i)%12);
  let req,opt=[];
  if(iv.length>=4){req=set.filter((p,i)=>iv[i]!==7);opt=set.filter((p,i)=>iv[i]===7);if(key==='9'){req=[(r)%12,(r+4)%12,(r+10)%12];opt=[(r+2)%12]}}
  else if(key==='5'){req=set}
  else if(key==='dim'||key==='aug'){req=set}
  else{req=[set[0],set[1]];opt=[set[2]]}
  return {name:NAMES[r]+(key==='maj'?'':key==='min'?'m':key==='sus'?'sus4':key==='+'?'aug':key),root:r,set,req,opt};
}
function chordShapes(ch,t){
  const res=new Map();
  for(let w=1;w<=MAXW;w++){
    const per=[1,2,3].map(s=>{const o=[];[0,w,w+1,w+2,w+3].forEach(off=>{if(off>MAXOFF)return;if(ch.set.includes((t[s]+off)%12))o.push(off)});return o});
    per[0].forEach(a=>per[1].forEach(b=>per[2].forEach(c=>{
      const offs={1:a,2:b,3:c};const pcs=[1,2,3].map(s=>(t[s]+offs[s])%12);
      if(!ch.req.every(p=>pcs.includes(p)))return;
      const pressed=[1,2,3].filter(s=>offs[s]>0);
      const usesW=pressed.length>0;
      if(usesW&&!pressed.some(s=>offs[s]-w+1===1||offs[s]-w+1===2)&&POSNAME[w]==null)return;
      const omit=ch.opt.length&&!ch.opt.some(p=>pcs.includes(p));
      const pitches=[1,2,3].map(s=>t[s]+offs[s]);const low=Math.min(...pitches);
      const rootBass=(low%12)===ch.root;
      const fingers=pressed.map(s=>offs[s]-w+1);
      let cost=(usesW?w*0.35:0)+pressed.length*0.45+(omit?1.2:0)+(usesW&&!POSNAME[w]?0.5:0)+(rootBass?-0.4:0)+(new Set(fingers).size<pressed.length?0.2:0);
      const key=a+','+b+','+c;const ex=res.get(key);
      if(ex&&ex.cost<=cost)return;
      res.set(key,{offs,w:usesW?w:null,cost,omit,fingers:{1:a?a-w+1:0,2:b?b-w+1:0,3:c?c-w+1:0},pitches});
    })));
  }
  return [...res.values()].sort((x,y)=>x.cost-y.cost);
}
function shapeToks(sh){return [3,2,1].map(s=>({f:sh.fingers[s],s}))}
function shapeTab(sh){const pre=sh.w!=null?`<span class="pos">[${posTag(sh.w)}]</span>`:'<span class="pos">open</span>';return pre+' '+shapeToks(sh).map(tokHTML).join(' ')}
function shapeMarks(sh){return [1,2,3].map(s=>({s,off:sh.offs[s],f:sh.fingers[s]||'○'}))}
const shapeKey=sh=>sh.offs[1]+','+sh.offs[2]+','+sh.offs[3];
function bestProgression(chs,t,pins){
  const cand=chs.map(c=>{const all=chordShapes(c,t),pk=pins&&pins[c.name];
    if(pk){const p=all.find(s=>shapeKey(s)===pk);if(p)return [p]} // your own pick for this chord
    return all.slice(0,10)});
  if(cand.some(c=>!c.length))return {cost:1e9,picks:null,missing:chs.filter((c,i)=>!cand[i].length).map(c=>c.name)};
  let prev=cand[0].map(s=>({c:s.cost,bk:null}));const trail=[prev];
  for(let i=1;i<cand.length;i++){
    const cur=cand[i].map(s=>{let best={c:1e9,bk:null};
      cand[i-1].forEach((p,pi)=>{let c=prev[pi].c+s.cost;
        if(p.w!=null&&s.w!=null&&p.w!==s.w)c+=1.2+Math.abs(p.w-s.w)*0.6;
        if(c<best.c)best={c,bk:pi}});return best});
    trail.push(cur);prev=cur;
  }
  let bi=0;prev.forEach((p,i)=>{if(p.c<prev[bi].c)bi=i});
  const picks=[];let k=bi;for(let i=cand.length-1;i>=0;i--){picks.unshift(cand[i][k]);k=trail[i][k].bk}
  return {cost:prev[bi].c,picks};
}
/* the outer strings can go up to Do too, but it is not recommended: suggestions avoid it unless nothing else works */
const outerHigh=t=>(Math.max(t[1],t[3])>58?8*(Math.max(t[1],t[3])-58):0);
let _allT=null;function allTunings(){if(_allT)return _allT;const out=[];for(let m=LO;m<=HI;m++)for(let a=LO;a<=m;a++)for(let c=LO;c<=m;c++)out.push({1:a,2:m,3:c});return _allT=out}
function dist(a,b){return Math.abs(a[1]-b[1])+Math.abs(a[2]-b[2])+Math.abs(a[3]-b[3])}
function renderSuggestions(el,list,onPick){
  el.innerHTML='';
  if(!list.length){el.innerHTML='<p class="msg">No tuning in range can play all of this.</p>';return}
  const h=document.createElement('div');h.className='lbl';h.textContent='Easiest tunings near yours';el.appendChild(h);
  list.forEach(x=>{const r=document.createElement('div');r.className='sugg-row';
    const d=dist(x.t,tuning);
    r.innerHTML=`<div class="nm">${tuningName(x.t)}<div class="meta">${x.note} · ${d===0?'your current tuning':d+' half step'+(d>1?'s':'')+' of retuning'}</div></div>`;
    const b=document.createElement('button');b.className='btn small';b.textContent=d===0?'Current':'Try';b.disabled=d===0;if(d===0)b.classList.add('ghost');
    b.onclick=()=>{onPick(x.t)};r.appendChild(b);el.appendChild(r)});
}

/* ---------- chords view ---------- */
let progPicks=[],selShape=null,selChord=0;
let chordPins={}; // {tuningKey: {chordName: 'off1,off2,off3'}}: shapes you picked, kept with the song
const pinsHere=()=>chordPins[tuningKey(tuning)]||{};
function setPin(name,sh){const k=tuningKey(tuning),p={...(chordPins[k]||{})};if(sh)p[name]=shapeKey(sh);else delete p[name];
  chordPins={...chordPins,[k]:p};if(!Object.keys(p).length)delete chordPins[k];saveDraft()}
function renderChords(){
  const chs=[],bad=[];
  $('chordInput').value.split(/[\s,|]+/).filter(Boolean).forEach(x=>{const c=parseChord(x);c?chs.push(c):bad.push(x)});
  const prog=$('prog');prog.innerHTML='';$('altShapes').innerHTML='';
  const msg=$('progMsg');msg.className='msg';msg.textContent=bad.length?'Not recognized: '+bad.join(', ')+'. Try names like Am, F, G7, Dsus4.':'';
  if(bad.length)msg.className='msg err';
  if(!chs.length){progPicks=[];return}
  const pins=pinsHere();
  const r=bestProgression(chs,tuning,pins);
  if(!r.picks){msg.className='msg err';msg.textContent='Can\'t play '+r.missing.join(', ')+' in this tuning within reach. Try "Find easier tunings".';progPicks=[];return}
  progPicks=r.picks.map((p,i)=>({ch:chs[i],sh:p}));
  if(selChord>=progPicks.length)selChord=0;
  progPicks.forEach((p,i)=>{
    const b=document.createElement('button');b.className='shape';b.setAttribute('aria-pressed',i===selChord);
    b.innerHTML=`<h2>${p.ch.name}</h2><div class="tab-out">${shapeTab(p.sh)}</div><small>${p.sh.w!=null?posName(p.sh.w):'all open'}${p.sh.omit?' · no 5th':''}${pins[p.ch.name]?' · <b style="color:var(--accent)">your shape</b>':''}</small>`;
    b.onclick=()=>{selChord=i;selShape=null;renderChords();strum(p.sh.pitches.slice().reverse())};
    prog.appendChild(b);
  });
  const cur=progPicks[selChord];const sh=cur.sh,pinned=!!pins[cur.ch.name];
  showOnNeck(shapeMarks(sh),sh.w,cur.ch.name+(sh.w!=null?' · '+posName(sh.w):''));
  $('altLbl').textContent='Shapes for '+cur.ch.name+' · tap one to use it for every '+cur.ch.name+' in this song';
  const all=chordShapes(cur.ch,tuning);let list=all.slice(0,12);if(!list.some(s=>shapeKey(s)===shapeKey(sh)))list=[sh,...list.slice(0,11)];
  list.forEach(s=>{
    const on=shapeKey(s)===shapeKey(sh);
    const b=document.createElement('button');b.className='shape';b.setAttribute('aria-pressed',on);
    b.innerHTML=`<div class="tab-out">${shapeTab(s)}</div><small>${s.w!=null?posName(s.w):'all open'}${s.omit?' · no 5th':''}${on?(pinned?' · your shape':' · auto pick'):''}</small>`;
    b.onclick=()=>{setPin(cur.ch.name,s);renderChords();strum(s.pitches.slice().reverse())};
    $('altShapes').appendChild(b);
  });
  if(pinned){const b=document.createElement('button');b.className='btn small ghost';b.textContent='Back to auto for '+cur.ch.name;
    b.onclick=()=>{setPin(cur.ch.name,null);renderChords()};$('altShapes').appendChild(b)}
}
function renderChordsKeep(){ // re-render selection without recomputing best progression
  const prog=$('prog');[...prog.children].forEach((b,i)=>{const p=progPicks[i];b.setAttribute('aria-pressed',i===selChord);
    b.querySelector('.tab-out').innerHTML=shapeTab(p.sh);b.querySelector('small').textContent=(p.sh.w!=null?posName(p.sh.w):'all open')+(p.sh.omit?' · no 5th':'')});
  const sh=progPicks[selChord].sh;showOnNeck(shapeMarks(sh),sh.w,progPicks[selChord].ch.name+(sh.w!=null?' · '+posName(sh.w):''));
  [...$('altShapes').children].forEach(b=>b.setAttribute('aria-pressed','false'));
}
$('chordInput').addEventListener('input',()=>{selChord=0;selShape=null;$('chordSugg').innerHTML='';renderChords();saveDraft()});
$('playProg').onclick=()=>{if(Transport.is('chords')){Transport.stop();return}if(!progPicks.length)return;
  Transport.start('chords',T=>{const b=$('playProg');icoText(b,'stop','Stop');T.onStop(()=>{icoText(b,'play','Play chords')});
    progPicks.forEach((p,i)=>T.timer(()=>{strum(p.sh.pitches.slice().reverse());selChord=i;renderChordsKeep()},i*900));
    T.timer(()=>T.end(),progPicks.length*900)})};
$('findChordTuning').onclick=()=>{
  const chs=$('chordInput').value.split(/[\s,|]+/).map(parseChord).filter(Boolean);if(!chs.length)return;
  const list=allTunings().map(t=>{const r=bestProgression(chs,t);return {t,score:r.cost+dist(t,tuning)*0.25,raw:r.cost,picks:r.picks}}).filter(x=>x.picks).sort((a,b)=>a.score-b.score);
  const top=[];const seen=new Set();for(const x of list){const k=tuningKey(x.t);if(seen.has(k))continue;seen.add(k);
    const ws=x.picks.map(p=>p.w).filter(w=>w!=null);const moves=ws.filter((w,i)=>i&&w!==ws[i-1]).length;
    x.note=ws.length?(moves?moves+' position change'+(moves>1?'s':''):'one position: '+posName(ws[0])):'all open strings';top.push(x);if(top.length>=6)break}
  renderSuggestions($('chordSugg'),top,t=>{tuning={...t};refresh();strum([t[3],t[2],t[1]])});
};

