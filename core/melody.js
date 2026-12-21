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
const S3_COST=2,S3_THUMB=0.5,S3_THUMB3=0.9; // the thumb reaches string 3 on frets 1-3 of the window on long notes (quarter+), never in a fast run
// a position change inside a run of 16ths costs half again more
// a high position is hard to reach, not to stay in: its full cost on arrival, a little per note while the hand stays
const STAY=0.5;
// position 1 is home: the hand is easiest near the nut, so every fretted note pays a little for each step away from it
const HOME=0.1;
// every jump costs about the same, whatever its size: one big jump beats several small ones; shifting after an open string is easier
const JUMP=10,JUMP_STEP=0.1,OPEN_SHIFT=0.85;
// fast short stepwise notes (8ths/16ths, 1-3 semitones) prefer the same string for hammer-on / pull-off (legato)
const FAST_CROSS=0.75,MOTIF_PEN=11;
const brk=d=>d!=null&&d<0.5?1.5:1;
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
function tokText(t){if(t.miss)return '';if(t.sec!=null)return '{'+String(t.sec).replace(/[{}]/g,'')+'}';if(t.pos!=null)return '['+posTag(t.pos)+']';
  return [t,...(t.extra||[])].map(noteText).join('+')+durSuf(t.d)+(t.sl?'/':'')}
/* sounding pitch of a fretted/open note in window w */
const pitchOf=(t,n,w)=>t[n.s]+(n.f===0?0:w+n.f-1);

/* ===== Toom: KomuzLab's fingering planner (тоом = a hand position on the komuz neck). Its rules, cheapest first:
   stay in one position (each position the song uses costs POS_PEN, each jump JUMP); move inside fast runs only when forced;
   strings 1 and 2 before string 3 (the thumb takes string 3 on long notes); a high position costs on arrival, little while
   the hand stays; position 1 is home (HOME: a little per step away, per note). ===== */
/* the whole song in as few positions as it can: each position the song uses costs POS_PEN, so the fingering is tried
   inside every set of up to 4 positions (fewer than the free fingering uses) and the cheapest total wins */
const POS_PEN=8;
const posCount=toks=>new Set(toks.filter(k=>isNote(k)&&k.f>0).map(k=>k.w)).size;
/* motif consistency: repeated melodic phrases (4+ identical pitches) should land in the same hand position */
function consistentMotifs(events,t,opts,r){
  if(!r.toks||events.length<8)return r;
  const mel=events.map(e=>Math.max(...e.ps));
  const noteW=[];let ni=0;
  for(const k of r.toks){if(k.miss){noteW.push(null);ni++}else if(isNote(k)){noteW.push(k.f>0?k.w:0);ni++}}
  if(noteW.length!==events.length)return r;
  const pref=new Int8Array(events.length);
  let anyDiff=false;
  const L=6;
  const map=new Map();
  for(let i=0;i<=mel.length-L;i++){
    const key=mel.slice(i,i+L).join(',');
    if(!map.has(key))map.set(key,[]);
    const arr=map.get(key);
    if(!arr.length||i-arr[arr.length-1]>=L)arr.push(i);
  }
  for(const starts of map.values()){
    if(starts.length<2)continue;
    for(let off=0;off<L;off++){
      const counts=new Map();
      for(const st of starts){const w=noteW[st+off];if(w>0)counts.set(w,(counts.get(w)||0)+1)}
      if(counts.size<=1)continue;
      anyDiff=true;
      let bestW=0,bestC=-1;
      for(const [w,cnt] of counts){if(cnt>bestC||(cnt===bestC&&w<bestW)){bestC=cnt;bestW=w}}
      for(const st of starts)if(!pref[st+off])pref[st+off]=bestW;
    }
  }
  if(!anyDiff)return r;
  const ws=[...new Set(noteW.filter(w=>w>0))];
  const q=finger(events,t,{...opts,ws:ws.length?ws:undefined,pref});
  if(!q.toks)return r;
  const rJ=r.toks.filter(k=>k.pos!=null).length,qJ=q.toks.filter(k=>k.pos!=null).length;
  return qJ<=rJ+2?q:r;
}
function fewPositions(events,t,opts,r){
  if(!r.toks)return r;const pen=Math.max(POS_PEN,events.length*0.09),k0=posCount(r.toks);let best=r,bs=r.cost+pen*k0;if(k0<2)return consistentMotifs(events,t,opts,r);
  const cand=[];for(let w=1;w<=MAXW;w++)cand.push(w);
  const sets=[];const pick=(i,cur,k)=>{if(cur.length===k){sets.push(cur.slice());return}for(let j=i;j<cand.length;j++){cur.push(cand[j]);pick(j+1,cur,k);cur.pop()}};
  for(let k=1;k<Math.min(k0,5);k++)pick(0,[],k);
  for(const ws of sets){if(pen*ws.length>=bs)continue;const q=finger(events,t,{...opts,ws,abort:bs-pen*ws.length});if(!q.toks)continue;
    const sc=q.cost+pen*posCount(q.toks);if(sc<bs){bs=sc;best=q}}
  return consistentMotifs(events,t,opts,best)}
/* ---------- fingering ----------
   events: [{ps:[pitches], d, sl}], melody note = highest pitch. Returns {cost, toks|null}.
   opts.partial: a note no string reaches becomes a miss token {miss:true,m,d} (its time kept) instead of failing; miss = event indices.
   opts.abort: give up (aborted) once every path costs at least this much. */
function finger(events,t,opts){
  opts=opts||{};const maxW=Math.min(MAXW,opts.maxW||MAXW),chords=!!opts.chords,partial=!!opts.partial;
  const W=[];for(let w=1;w<=maxW;w++)if(!opts.ws||opts.ws.includes(w))W.push(w);
  const n=events.length;if(!n)return {cost:0,toks:[]};
  const INF=1e9;
  const mel=events.map(e=>Math.max(...e.ps));
  const opt=mel.map(m=>{const o=[];for(let s=1;s<=3;s++){const off=m-t[s];if(off===0)o.push({s,off:0});else if(off>=1&&off<=maxW+3)o.push({s,off})}return o});
  const miss=[];opt.forEach((o,i)=>{if(!o.length)miss.push(i)});
  if(miss.length&&!partial)return {cost:INF,toks:null,miss};
  const lim=opts.abort||INF;
  const high=w=>(w>5?0.8:0)+(w>7?1.5:0)+(w>9?3:0)+(w>10?3:0); // windows 10–11 only when nothing lower fits
  const pref=opts.pref||null;
  let prev=W.map(w=>({c:Math.abs(w-2)*0.15+(POSNAME[w]?0:0.4),bk:null}));const trail=[];
  for(let i=0;i<n;i++){
    if(!opt[i].length){const cur=prev.map((p,wi)=>({c:p.c,bk:wi,op:null}));trail.push(cur);prev=cur;continue} // a miss: the hand stays where it was
    const cur=W.map(()=>({c:INF,bk:null,op:null}));
    const fastStep=i>0&&events[i-1].d<=0.5&&events[i].d<=0.5&&Math.abs(mel[i]-mel[i-1])<=3&&mel[i]!==mel[i-1];
    W.forEach((w,wi)=>{opt[i].forEach(op=>{
      if(op.off>0&&(op.off<w||op.off>w+3))return;
      W.forEach((pw,pwi)=>{
        if(prev[pwi].c>=INF)return;let c=prev[pwi].c;
        const pop=i>0?trail[i-1][pwi].op:null;
        if(op.off===0){if(pw!==w)return}
        else if(pw!==w){const mul=pop&&pop.off===0?OPEN_SHIFT:brk(i>0?events[i-1].d:null);c+=(JUMP+Math.abs(pw-w)*JUMP_STEP)*mul+(POSNAME[w]?0:0.4)}
        if(i>0){if(pop&&pop.s!==op.s)c+=(events[i-1].sl)?2.5:(fastStep?FAST_CROSS:0.25);if(events[i-1].sl&&op.off===0)c+=1.5}
        if(op.s===3)c+=op.off===0?S3_COST*0.4:(events[i].d>=1&&op.off-w<=2?(op.off-w<2?S3_THUMB:S3_THUMB3):S3_COST);
        if(op.off>0){c+=high(w)*(pw===w?STAY:1)+HOME*Math.abs(w-2);if(op.off-w+1===4)c+=0.1;if(pref&&pref[i]&&pref[i]!==w)c+=MOTIF_PEN}
        if(c<cur[wi].c)cur[wi]={c,bk:pwi,op};
      })})});
    trail.push(cur);prev=cur;
    if(lim<INF){let mn=INF;for(const x of cur)if(x.c<mn)mn=x.c;if(mn>=lim)return {cost:INF,toks:null,miss,aborted:true}} // costs only grow: stop once past the bound
  }
  let bi=0;prev.forEach((p,i)=>{if(p.c<prev[bi].c)bi=i});
  if(prev[bi].c>=INF)return {cost:INF,toks:null};
  const picks=[];let wi=bi;for(let i=n-1;i>=0;i--){const st=trail[i][wi];picks.unshift({w:W[wi],op:st.op});wi=st.bk}
  const toks=[];let shown=null;
  picks.forEach((p,i)=>{
    const e=events[i];
    if(!p.op){if(e.sec)toks.push({sec:e.sec});toks.push({miss:true,m:mel[i],d:e.d});return}
    if(p.op.off>0&&p.w!==shown){toks.push({pos:p.w});shown=p.w}
    const tok={f:p.op.off===0?0:p.op.off-p.w+1,s:p.op.s,w:p.w,d:e.d,sl:!!e.sl};
    if(chords){const extra=chordExtras(e.ps,mel[i],t,p.w,tok);if(extra.length)tok.extra=extra}
    if(e.sec)toks.push({sec:e.sec});
    toks.push(tok);
  });
  // a section marker belongs before the position change of its first note
  for(let i=1;i<toks.length;i++)if(toks[i].sec!=null&&toks[i-1].pos!=null){const s=toks[i];toks[i]=toks[i-1];toks[i-1]=s}
  return {cost:prev[bi].c,toks,miss};
}
/* chord tones playable together with the melody note in window w: one per string, distinct fingers; string 3 last */
function chordExtras(ps,m,t,w,tok){
  const used=new Set([tok.s]),fingers=new Set(tok.f?[tok.f]:[]),out=[];
  const others=[...new Set(ps)].filter(p=>p!==m).sort((a,b)=>b-a),played=new Set([((m%12)+12)%12]);
  for(const p0 of others){if(used.size>=3)break;
    const pc=((p0%12)+12)%12;if(played.has(pc))continue; // that note already sounds (in some octave)
    let best=null;
    for(const p of [p0,p0-12,p0+12,p0-24,p0+24]){
      for(const s of [1,2,3]){if(used.has(s))continue;const off=p-t[s];let f=null;
        if(off===0)f=0;else if(s!==3&&off>=w&&off<=w+3&&!fingers.has(off-w+1))f=off-w+1; // chord notes on string 3 only as an open string
        if(f==null)continue;
        if(!best||(best.s===3&&s!==3))best={f,s}}
      if(best)break}
    if(best){out.push(best);used.add(best.s);played.add(pc);if(best.f)fingers.add(best.f)}}
  return out;
}

/* ---------- whole-song fitting ----------
   mel: [[pitches[], beats, sec|null, slide]]. The whole song moves by octaves (opts.oct, or Auto: the written octave
   whenever it fits, else the cheapest shift; opts.cheapest: the cheapest octave, for scoring difficulty), and a section by opts.secOct ({label: octaves}, every section with that
   label). Never moves single notes. opts.partial: when nothing fits, still a tab: notes out of reach become miss
   tokens ({miss:true,m,d}) listed in missing [{i, sec, m}]; Auto then takes the octave with the fewest misses. */
const REACH=MAXW+3;
const tops=mel=>mel.map(x=>Math.max(...x[0]));
/* section label of every event (a label starts a section and holds until the next one) */
function secsOf(mel){let cur=null;return mel.map(x=>{if(x[2])cur=x[2];return cur})}
function shiftSections(mel,secOct){
  if(!secOct||!Object.keys(secOct).some(k=>secOct[k]))return mel;
  const secs=secsOf(mel);
  return mel.map((x,i)=>{const k=secs[i]!=null?(secOct[secs[i]]|0):0;return k?[x[0].map(p=>p+12*k),x[1],x[2],x[3]]:x});
}
const reachable=(m,t)=>{for(let s=1;s<=3;s++){const off=m-t[s];if(off>=0&&off<=REACH)return true}return false};
function fitMelody(mel,t,opts){
  opts=opts||{};const chords=opts.chordMode==='together',fast=!!opts.fast;
  const src=shiftSections(mel,opts.secOct),top=tops(src);
  const evAt=k=>src.map(x=>({ps:x[0].map(p=>p+12*k),d:x[1],sec:x[2]||null,sl:!!x[3]}));
  const ks=opts.oct!=null?[opts.oct]:[0,-1,1,-2,2,-3,3];
  let best=null;
  for(const k of ks){
    if(!top.every(m=>reachable(m+12*k,t)))continue;
    const ev=evAt(k),f0=finger(ev,t,{chords});
    const r=fast?f0:fewPositions(ev,t,{chords},f0);if(!r.toks)continue;
    if(opts.oct==null&&k===0&&!opts.cheapest){best={toks:r.toks,oct:0,cost:r.cost};break} // as written whenever it fits
    const sc=r.cost+Math.abs(k)*0.05;
    if(!best||sc<best.sc)best={sc,toks:r.toks,oct:k,cost:r.cost};
  }
  if(best)return opts.partial?{toks:best.toks,oct:best.oct,cost:best.cost,missing:[]}:{toks:best.toks,oct:best.oct,cost:best.cost};
  const reason=opts.oct!=null?'octave':'range';
  if(!opts.partial||!src.length)return {toks:null,oct:opts.oct!=null?opts.oct:null,cost:Infinity,reason};
  let bk=ks[0],bn=Infinity;
  for(const k of ks){const n=top.filter(m=>!reachable(m+12*k,t)).length;if(n<bn){bn=n;bk=k}}
  const ev=evAt(bk),f0=finger(ev,t,{chords,partial:true});
  const r=fast?f0:fewPositions(ev,t,{chords,partial:true},f0),secs=secsOf(src);
  return {toks:r.toks,oct:bk,cost:r.cost,reason,missing:r.miss.map(i=>({i,sec:secs[i],m:top[i]+12*bk}))};
}

/* ---------- tuning recommendations ----------
   Every safe tuning (each string lo..hi, default 44..59 = La♭2..Si3) that plays the melody: first every tuning that
   plays it at the written octave, then (only to fill the list) whole-song shifts, labelled by oct. Within a group:
   least hand movement (the fitting cost: position changes, high windows, string 3), then outer strings above Si♭,
   then a little for distance from opts.cur. Ranked on the first opts.slice notes (120); the winners' costs are
   re-taken on the whole song. Returns [{t, oct, cost, score}] (opts.limit, 5); near-duplicates (1 half step apart)
   are skipped. */
const outerHigh=t=>(Math.max(t[1],t[3])>58?8*(Math.max(t[1],t[3])-58):0);
const tdist=(a,b)=>a&&b?Math.abs(a[1]-b[1])+Math.abs(a[2]-b[2])+Math.abs(a[3]-b[3]):0;
/* finger's cost alone (same steps, same ties), on plain arrays: melody tops, slide flags. For ranking many tunings. */
const HIGHW=new Float64Array(MAXW+1),PENW=new Float64Array(MAXW+1);
for(let w=1;w<=MAXW;w++){HIGHW[w]=(w>5?0.8:0)+(w>7?1.5:0)+(w>9?3:0)+(w>10?3:0);PENW[w]=POSNAME[w]?0:0.4}
function fingerCost(top,sl,t,lim,du){
  const n=top.length,INF=1e9;if(!n)return 0;lim=lim||INF;
  let pc=new Float64Array(MAXW+1),ps=new Int8Array(MAXW+1),po=new Int8Array(MAXW+1),cc=new Float64Array(MAXW+1),cs=new Int8Array(MAXW+1),co=new Int8Array(MAXW+1);
  for(let w=1;w<=MAXW;w++)pc[w]=Math.abs(w-2)*0.15+PENW[w];
  for(let i=0;i<n;i++){
    const m=top[i],psl=i>0&&sl[i-1];let mn=INF;
    const fastStep=i>0&&du&&du[i-1]<=0.5&&du[i]<=0.5&&Math.abs(m-top[i-1])<=3&&m!==top[i-1];
    for(let w=1;w<=MAXW;w++){let best=INF,bs=0,bo=0;
      for(let s=1;s<=3;s++){const off=m-t[s];if(off<0||off>REACH)continue;if(off>0&&(off<w||off>w+3))continue;
        for(let pw=1;pw<=MAXW;pw++){let c=pc[pw];if(c>=INF)continue;
          if(off===0){if(pw!==w)continue}else if(pw!==w){const mul=i>0&&po[pw]===1?OPEN_SHIFT:brk(i>0&&du?du[i-1]:null);c+=(JUMP+Math.abs(pw-w)*JUMP_STEP)*mul+PENW[w]}
          if(i>0){const pop=ps[pw];if(pop&&pop!==s)c+=psl?2.5:(fastStep?FAST_CROSS:0.25);if(psl&&off===0)c+=1.5}
          if(s===3)c+=off===0?S3_COST*0.4:(du&&du[i]>=1&&off-w<=2?(off-w<2?S3_THUMB:S3_THUMB3):S3_COST);
          if(off>0){c+=HIGHW[w]*(pw===w?STAY:1)+HOME*Math.abs(w-2);if(off-w+1===4)c+=0.1}
          if(c<best){best=c;bs=s;bo=off===0?1:0}}}
      cc[w]=best;cs[w]=bs;co[w]=bo;if(best<mn)mn=best}
    if(mn>=INF)return INF;
    if(mn>=lim)return -1; // past the bound: costs only grow
    let x=pc;pc=cc;cc=x;let y=ps;ps=cs;cs=y;let z=po;po=co;co=z;
  }
  let b=INF;for(let w=1;w<=MAXW;w++)if(pc[w]<b)b=pc[w];return b;
}
const recCache=new Map(); // melody key -> Map('a,b,c|oct' -> cost on the slice)
function recommendTunings(mel,opts){
  opts=opts||{};const lo=opts.lo!=null?opts.lo:44,hi=opts.hi!=null?opts.hi:59,limit=opts.limit||5,N=opts.slice||120,cur=opts.cur||null;
  const src=shiftSections(mel,opts.secOct);if(!src.length)return [];
  const top=tops(src),mn=Math.min(...top),mx=Math.max(...top);
  const sl=src.length>N?src.slice(0,N):src,stop=tops(sl),ssl=sl.map(x=>!!x[3]);
  const sdu=sl.map(x=>x[1]),key=stop.join(',')+'|'+ssl.map(x=>x?1:0).join('')+'|'+sdu.join(',');
  let memo=recCache.get(key);if(!memo){memo=new Map();recCache.set(key,memo);if(recCache.size>8)recCache.delete(recCache.keys().next().value)}
  const rk='res|'+(sl===src?'':top.join(','))+'|'+lo+'|'+hi+'|'+limit+'|'+(opts.closest?'c':'')+(cur?cur[1]+','+cur[2]+','+cur[3]:'');
  if(memo.has(rk))return memo.get(rk).map(x=>({...x,t:{...x.t}}));
  const out=[];
  for(const k of [0,-1,1,-2,2]){
    const L=mn+12*k,H=mx+12*k,cands=[];
    for(let a=lo;a<=hi;a++)for(let b=lo;b<=hi;b++)for(let c=lo;c<=hi;c++){
      if(L<Math.min(a,b,c)||H>Math.max(a,b,c)+REACH)continue; // range: lowest note on an open string or above, highest within reach
      const t={1:a,2:b,3:c};cands.push({t,extra:outerHigh(t)+(cur?0.05*tdist(t,cur):0),mk:a+','+b+','+c+'|'+k})}
    if(!cands.length)continue;
    cands.sort((x,y)=>x.extra-y.extra); // cheap order first, so the bound prunes most of the rest
    const kt=stop.map(m=>m+12*k),keep=[],room=Math.max(limit*6,24);let bound=Infinity;
    for(const c of cands){
      if(c.extra>=bound)continue;
      let cost=memo.get(c.mk);
      if(cost==null){cost=fingerCost(kt,ssl,c.t,bound<Infinity?bound-c.extra:0,sdu);
        if(cost<0)continue; // pruned: not stored, a looser bound later may still need it
        if(cost>=1e9)cost=Infinity;memo.set(c.mk,cost)}
      if(cost===Infinity)continue;
      const score=cost+c.extra;if(score>=bound)continue;
      keep.push({t:c.t,cost,score});
      if(keep.length>=room*2){keep.sort((x,y)=>x.score-y.score);keep.length=room;bound=keep[room-1].score}
    }
    keep.sort((x,y)=>x.score-y.score);
    const ev=kt.map((m,i)=>({ps:[m],d:sl[i][1],sl:ssl[i]}));
    for(const x of keep){if(out.length>=limit)break;
      if(out.some(p=>tdist(p.t,x.t)<2))continue;
      const r=finger(ev,x.t);if(!r.toks)continue;
      const used=[1,2,3].filter(s=>r.toks.some(q=>q.s===s));
      if(out.some(p=>p.oct===k&&used.every(s=>p.t[s]===x.t[s])))continue; // same fingering: differs only on a string it never uses
      let cost=x.cost;
      if(sl!==src){const full=fingerCost(top.map(m=>m+12*k),src.map(e=>!!e[3]),x.t,0,src.map(e=>e[1]));if(full>=1e9)continue;cost=full}
      out.push({t:x.t,oct:k,cost,score:x.score})}
    if(out.length>=limit)break;
  }
  if(!out.length&&opts.closest)closestTunings(src,top,{lo,hi,limit,cur}).forEach(x=>out.push(x));
  memo.set(rk,out.map(x=>({...x,t:{...x.t}})));
  return out;
}
/* no tuning plays every note: the tunings that leave the fewest notes out of reach (written octave before a shift),
   then the least hand movement on the notes that do play */
function closestTunings(src,top,o){
  const hist=new Map();top.forEach(m=>hist.set(m,(hist.get(m)||0)+1));const ps=[...hist.keys()];
  const playable=(m,t)=>{for(const s of [1,2,3]){const off=m-t[s];if(off===0||(off>=1&&off<=REACH))return true}return false};
  const cands=[];
  for(const k of [0,-1,1,-2,2])for(let a=o.lo;a<=o.hi;a++)for(let b=o.lo;b<=o.hi;b++)for(let c=o.lo;c<=o.hi;c++){
    const t={1:a,2:b,3:c};let miss=0;for(const m of ps)if(!playable(m+12*k,t))miss+=hist.get(m);
    cands.push({t,oct:k,misses:miss,pre:miss*10+(k?1:0)+outerHigh(t)+(o.cur?0.05*tdist(t,o.cur):0)})}
  cands.sort((x,y)=>x.pre-y.pre);
  const out=[],sl=src.map(e=>!!e[3]);
  for(const x of cands){if(out.length>=o.limit)break;if(x.misses>cands[0].misses+3)break;
    if(out.some(p=>tdist(p.t,x.t)<2))continue;
    const keep=top.map((m,i)=>playable(m+12*x.oct,x.t)?i:-1).filter(i=>i>=0);
    const cost=fingerCost(keep.map(i=>top[i]+12*x.oct),keep.map(i=>sl[i]),x.t,0,keep.map(i=>src[i][1]));if(cost>=1e9)continue;
    out.push({t:x.t,oct:x.oct,cost,score:cost+x.pre,misses:x.misses})}
  return out.sort((x,y)=>x.misses-y.misses||Math.abs(x.oct)-Math.abs(y.oct)||x.score-y.score);
}
/* a tab (older songs) -> mel, keeping every note as it sounds */
function melFromTab(tab,t){
  const out=[];let sec=null;
  for(const k of parseTab(tab).toks){if(k.sec!=null){sec=k.sec;continue}if(!isNote(k))continue;
    const ps=[k,...(k.extra||[])].map(n=>pitchOf(t,n,k.w)).sort((a,b)=>b-a);
    out.push([ps,k.d,sec,!!k.sl]);sec=null}
  return out;
}
const KCore={POSNAME,NAMEPOS,MAXW,NECK_DOTS,onDot,S3_COST,posTag,isNote,durSuf,sufDur,parseTab,tokText,pitchOf,finger,fitMelody,melFromTab,
  secsOf,shiftSections,recommendTunings,fingerCost,outerHigh};
if(typeof module!=='undefined'&&module.exports)module.exports=KCore;else root.KCore=KCore;
})(typeof self!=='undefined'?self:this);
