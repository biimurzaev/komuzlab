/* KomuzLab core: tab notation, fingering and whole-song fitting. No DOM.
   Works in Node (module.exports) and in the page (self.KCore). */
(function(root){
'use strict';
// strings 1..3: 1 = farthest from face, 3 = nearest. Window w = semitone under the index finger (frets w..w+3).
const POSNAME={1:'0.5',2:'1',3:'1.5',4:'2',5:'3',7:'4',9:'5'};
const NAMEPOS={'0.5':1,'1':2,'1.5':3,'2':4,'3':5,'4':7,'5':9};
const MAXW=11;         // window 11 = frets 11–14 above the open string: the user reaches 8–9 steps past the first-position pinky (13, 14 squeezed); above position 5 costs more
const NECK_DOTS=[2,4,5,7,9,13]; // painted dots on the fingerboard, semitones above the open string (same on all three strings)
const onDot=off=>NECK_DOTS.includes(off);
const S3_COST=4;     // string 3 is the hardest to play: worth a position change to avoid
const SUP={1:'¹',2:'²',3:'³'};
const posTag=w=>POSNAME[w]||('+'+w);
const isNote=t=>!!t&&t.f!=null;

function durSuf(d){if(!d||d===1)return '';const q4=d*4,q6=d*6;if(Math.abs(q4-Math.round(q4))>1e-6&&Math.abs(q6-Math.round(q6))<=1e-6)return durSuf(d*1.5)+'t';if(d<1){return d<=0.3?',,':d<=0.4?',,.':d<=0.6?',':',.'}
  const n=Math.floor(d+1e-9),fr=Math.round((d-n)*4)/4;return '-'.repeat(n-1)+(fr>=.5?'.':'')+(fr===.25||fr===.75?"'":'')}
function sufDur(suf){if(suf.endsWith('t'))return sufDur(suf.slice(0,-1))*2/3;const c=(suf.match(/,/g)||[]).length,dot=suf.includes('.');
  if(c)return (c>=2?0.25:0.5)*(dot?1.5:1);return 1+(suf.match(/-/g)||[]).length+(dot?0.5:0)+(suf.match(/'/g)||[]).length*0.25}

/* tab text -> tokens. A note: finger^string (1¹). A chord: notes joined by + (1¹+0²), duration suffix once after the group. */
function parseTab(txt){
  const out=[],errs=[];let w=2;
  const src=String(txt||'').replace(/¹/g,'^1').replace(/²/g,'^2').replace(/³/g,'^3');
  const NOTE='([0-4])\\s*\\^\\s*([1-3])';
  const re=new RegExp('\\{([^}]*)\\}|\\[([^\\]]*)\\]|('+NOTE.replace(/\(/g,'(?:')+'(?:\\s*\\+\\s*'+NOTE.replace(/\(/g,'(?:')+')*)([,.\'\\-t]*)(\\/?)|([0-4])\\s*\\/\\s*([1-3])([,.\'\\-t]*)|(\\S+)','g');
  let mt;
  while((mt=re.exec(src))){
    if(mt[1]!=null){const n=mt[1].trim();if(n)out.push({sec:n});continue}
    if(mt[2]!=null){const k=mt[2].trim().replace(/^\+/,'');let ww=NAMEPOS[k];
      if(ww==null&&/^\+\d+$/.test(mt[2].trim()))ww=Number(k);
      if(ww==null||ww<1){errs.push('Unknown position ['+mt[2]+']');continue}w=ww;out.push({pos:w});continue}
    if(mt[3]!=null){
      const parts=[...mt[3].matchAll(/([0-4])\s*\^\s*([1-3])/g)].map(p=>({f:Number(p[1]),s:Number(p[2])}));
      const tok={f:parts[0].f,s:parts[0].s,w,d:sufDur(mt[4]||''),sl:mt[5]==='/'};
      if(parts.length>1)tok.extra=parts.slice(1);
      out.push(tok);continue}
    if(mt[6]!=null){out.push({f:Number(mt[6]),s:Number(mt[7]),w,d:sufDur(mt[8]||''),sl:false});continue} // older finger/string form: 1/2
    if(mt[9]==='/'){const last=[...out].reverse().find(isNote);if(last){last.sl=true;continue}}
    errs.push('Can\'t read "'+mt[9]+'"');
  }
  return {toks:out,errs};
}
function noteText(n){return n.f+SUP[n.s]}
function tokText(t){if(t.sec!=null)return '{'+String(t.sec).replace(/[{}]/g,'')+'}';if(t.pos!=null)return '['+posTag(t.pos)+']';
  return [t,...(t.extra||[])].map(noteText).join('+')+durSuf(t.d)+(t.sl?'/':'')}
/* sounding pitch of a fretted/open note in window w */
const pitchOf=(t,n,w)=>t[n.s]+(n.f===0?0:w+n.f-1);

/* ---------- fingering ----------
   events: [{ps:[pitches], d, sl}], melody note = highest pitch. Returns {cost, toks|null}. */
function finger(events,t,opts){
  opts=opts||{};const maxW=Math.min(MAXW,opts.maxW||MAXW),chords=!!opts.chords;
  const W=[];for(let w=1;w<=maxW;w++)W.push(w);
  const n=events.length;if(!n)return {cost:0,toks:[]};
  const INF=1e9;
  const mel=events.map(e=>Math.max(...e.ps));
  const opt=mel.map(m=>{const o=[];for(let s=1;s<=3;s++){const off=m-t[s];if(off===0)o.push({s,off:0});else if(off>=1&&off<=maxW+3)o.push({s,off})}return o});
  if(opt.some(o=>!o.length))return {cost:INF,toks:null};
  const high=w=>(w>5?0.8:0)+(w>7?1.5:0)+(w>9?3:0)+(w>10?3:0); // windows 10–11 only when nothing lower fits
  let prev=W.map(w=>({c:Math.abs(w-2)*0.15+(POSNAME[w]?0:0.4),bk:null}));const trail=[];
  for(let i=0;i<n;i++){
    const cur=W.map(()=>({c:INF,bk:null,op:null}));
    W.forEach((w,wi)=>{opt[i].forEach(op=>{
      if(op.off>0&&(op.off<w||op.off>w+3))return;
      W.forEach((pw,pwi)=>{
        if(prev[pwi].c>=INF)return;let c=prev[pwi].c;
        if(op.off===0){if(pw!==w)return}
        else if(pw!==w)c+=2+Math.abs(pw-w)*0.6+(POSNAME[w]?0:0.4);
        if(i>0){const pop=trail[i-1][pwi].op;if(pop&&pop.s!==op.s)c+=(events[i-1].sl)?2.5:0.25;if(events[i-1].sl&&op.off===0)c+=1.5}
        if(op.s===3)c+=op.off===0?S3_COST*0.4:S3_COST; // an open string 3 is easier than fretting it
        if(op.off>0){c+=high(w);if(op.off-w+1===4)c+=0.1}
        if(c<cur[wi].c)cur[wi]={c,bk:pwi,op};
      })})});
    trail.push(cur);prev=cur;
  }
  let bi=0;prev.forEach((p,i)=>{if(p.c<prev[bi].c)bi=i});
  if(prev[bi].c>=INF)return {cost:INF,toks:null};
  const picks=[];let wi=bi;for(let i=n-1;i>=0;i--){const st=trail[i][wi];picks.unshift({w:W[wi],op:st.op});wi=st.bk}
  const toks=[];let shown=null;
  picks.forEach((p,i)=>{
    const e=events[i];
    if(p.op.off>0&&p.w!==shown){toks.push({pos:p.w});shown=p.w}
    const tok={f:p.op.off===0?0:p.op.off-p.w+1,s:p.op.s,w:p.w,d:e.d,sl:!!e.sl};
    if(chords){const extra=chordExtras(e.ps,mel[i],t,p.w,tok);if(extra.length)tok.extra=extra}
    if(e.sec)toks.push({sec:e.sec});
    toks.push(tok);
  });
  // a section marker belongs before the position change of its first note
  for(let i=1;i<toks.length;i++)if(toks[i].sec!=null&&toks[i-1].pos!=null){const s=toks[i];toks[i]=toks[i-1];toks[i-1]=s}
  return {cost:prev[bi].c,toks};
}
/* chord tones playable together with the melody note in window w: one per string, distinct fingers; string 3 last */
function chordExtras(ps,m,t,w,tok){
  const used=new Set([tok.s]),fingers=new Set(tok.f?[tok.f]:[]),out=[];
  const others=[...new Set(ps)].filter(p=>p!==m).sort((a,b)=>b-a);
  for(const p of others){if(used.size>=3)break;
    let best=null;
    for(const s of [1,2,3]){if(used.has(s))continue;const off=p-t[s];let f=null;
      if(off===0)f=0;else if(s!==3&&off>=w&&off<=w+3&&!fingers.has(off-w+1))f=off-w+1; // chord notes on string 3 only as an open string
      if(f==null)continue;
      if(!best||(best.s===3&&s!==3))best={f,s}}
    if(best){out.push(best);used.add(best.s);if(best.f)fingers.add(best.f)}}
  return out;
}

/* ---------- whole-song fitting ----------
   mel: [[pitches[], beats, sec|null, slide]]. Only the whole song moves, by octaves. Never folds single notes. */
function fitMelody(mel,t,opts){
  opts=opts||{};const chords=opts.chordMode==='together';
  const ks=opts.oct!=null?[opts.oct]:[0,-1,1,-2,2,-3,3];
  let best=null;
  for(const k of ks){
    const ev=mel.map(x=>({ps:x[0].map(p=>p+12*k),d:x[1],sec:x[2]||null,sl:!!x[3]}));
    const r=finger(ev,t,{chords});if(!r.toks)continue;
    const sc=r.cost+Math.abs(k)*0.05;
    if(!best||sc<best.sc)best={sc,toks:r.toks,oct:k,cost:r.cost};
  }
  if(!best&&opts.fold){
    /* last resort (opts.fold): the tune is wider than this tuning reaches, so only the notes out of reach
       move by octaves (low ones up, high ones down); the fewest moved notes win, then the cheapest fingering */
    const lo=Math.min(t[1],t[2],t[3]),hi=Math.max(t[1],t[2],t[3])+MAXW+3;
    for(const k of ks){let folded=0;
      const ev=mel.map(x=>{let moved=false;const ps=x[0].map(p=>{let q=p+12*k;while(q<lo){q+=12;moved=true}while(q>hi){q-=12;moved=true}return q});
        if(moved)folded++;return {ps,d:x[1],sec:x[2]||null,sl:!!x[3]}});
      const r=finger(ev,t,{chords});if(!r.toks)continue;
      const sc=folded*100+r.cost+Math.abs(k)*0.05;
      if(!best||sc<best.sc)best={sc,toks:r.toks,oct:k,cost:r.cost,folded};
    }
  }
  if(!best)return {toks:null,oct:opts.oct!=null?opts.oct:null,cost:Infinity,reason:opts.oct!=null?'octave':'range'};
  return best.folded?{toks:best.toks,oct:best.oct,cost:best.cost,folded:best.folded}:{toks:best.toks,oct:best.oct,cost:best.cost};
}
/* a tab (older songs) -> mel, keeping every note as it sounds */
function melFromTab(tab,t){
  const out=[];let sec=null;
  for(const k of parseTab(tab).toks){if(k.sec!=null){sec=k.sec;continue}if(!isNote(k))continue;
    const ps=[k,...(k.extra||[])].map(n=>pitchOf(t,n,k.w)).sort((a,b)=>b-a);
    out.push([ps,k.d,sec,!!k.sl]);sec=null}
  return out;
}
const KCore={POSNAME,NAMEPOS,MAXW,NECK_DOTS,onDot,S3_COST,posTag,isNote,durSuf,sufDur,parseTab,tokText,pitchOf,finger,fitMelody,melFromTab};
if(typeof module!=='undefined'&&module.exports)module.exports=KCore;else root.KCore=KCore;
})(typeof self!=='undefined'?self:this);
