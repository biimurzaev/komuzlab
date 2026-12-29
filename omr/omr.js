/* KomuzLab sheet reader: plain-image optical music reading for scanned single-staff melodies.
   No DOM. Works in Node (module.exports) and in a Web Worker (self.OMR). */
(function(root){
'use strict';

/* ---------- preprocessing ---------- */
function upscale2(g,w,h){
  const W=w*2,H=h*2,o=new Uint8Array(W*H);
  for(let y=0;y<H;y++){const fy=Math.min(h-1,(y-0.5)/2<0?0:(y-0.5)/2),y0=Math.floor(fy),y1=Math.min(h-1,y0+1),ty=fy-y0;
    for(let x=0;x<W;x++){const fx=Math.min(w-1,(x-0.5)/2<0?0:(x-0.5)/2),x0=Math.floor(fx),x1=Math.min(w-1,x0+1),tx=fx-x0;
      const a=g[y0*w+x0]*(1-tx)+g[y0*w+x1]*tx,b=g[y1*w+x0]*(1-tx)+g[y1*w+x1]*tx;o[y*W+x]=a*(1-ty)+b*ty}}
  return o;
}
function otsu(g){
  const hist=new Float64Array(256);for(let i=0;i<g.length;i++)hist[g[i]]++;
  let sum=0;for(let i=0;i<256;i++)sum+=i*hist[i];
  let sB=0,wB=0,best=0,thr=128;const n=g.length;
  for(let t=0;t<256;t++){wB+=hist[t];if(!wB)continue;const wF=n-wB;if(!wF)break;sB+=t*hist[t];
    const mB=sB/wB,mF=(sum-sB)/wF,v=wB*wF*(mB-mF)*(mB-mF);if(v>best){best=v;thr=t}}
  return thr;
}
function skewScore(bin,w,h,deg){
  const t=Math.tan(deg*Math.PI/180),rows=new Float64Array(h+Math.ceil(w*Math.abs(t))*2+2),off=Math.ceil(w*Math.abs(t))+1;
  for(let y=0;y<h;y+=1)for(let x=0;x<w;x+=2)if(bin[y*w+x])rows[y+Math.round(x*t)+off]++;
  let s=0;for(const r of rows)s+=r*r;return s;
}
function rotateBin(bin,w,h,deg,fill){
  const a=deg*Math.PI/180,c=Math.cos(a),s=Math.sin(a),o=new Uint8Array(w*h),cx=w/2,cy=h/2;if(fill)o.fill(fill);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const sx=Math.round(c*(x-cx)-s*(y-cy)+cx),sy=Math.round(s*(x-cx)+c*(y-cy)+cy);
    if(sx>=0&&sy>=0&&sx<w&&sy<h)o[y*w+x]=bin[sy*w+sx]}
  return o;
}
/* returns {bin (1=ink), w, h, angle}; angle = degrees the page was rotated by to straighten it */
function prep(gray,w,h,opts){
  const g=upscale2(gray,w,h),W=w*2,H=h*2,o=otsu(g);
  // opts.mid: cut halfway between Otsu and paper white, for thin anti-aliased lines in screenshots
  let thr=o;if(opts&&opts.mid){const hist=new Float64Array(256);for(let i=0;i<g.length;i+=7)hist[g[i]]++;let paper=o;for(let i=o;i<256;i++)if(hist[i]>hist[paper])paper=i;thr=Math.round((o+paper)/2)}
  let bin=new Uint8Array(W*H);for(let i=0;i<bin.length;i++)bin[i]=g[i]<=thr?1:0;
  let best=0,bs=-1;for(let d=-5;d<=5.0001;d+=0.25){const s=skewScore(bin,W,H,d);if(s>bs){bs=s;best=d}}
  best=Math.round(best*100)/100;
  let gr=g;if(best!==0){bin=rotateBin(bin,W,H,-best);gr=rotateBin(g,W,H,-best,255)}
  return {bin,gray:gr,w:W,h:H,angle:best};
}

/* ---------- staves ---------- */
/* global line thickness and spacing from vertical run-lengths */
function runStats(bin,w,h){
  const bl=new Float64Array(64),wl=new Float64Array(128);
  for(let x=0;x<w;x+=3){let y=0;while(y<h){const v=bin[y*w+x];let e=y;while(e<h&&bin[e*w+x]===v)e++;const L=e-y;
      if(v){if(L<64)bl[L]++}else if(y>0&&e<h&&L<128)wl[L]++;y=e}}
  let thick=1,bw=0;for(let i=1;i<64;i++)if(bl[i]>bl[thick])thick=i;
  for(let i=3;i<128;i++)if(wl[i]>wl[bw])bw=i;
  return {thick,sp:thick+bw};
}
/* Staves are found in vertical strips (scanned pages curve), then linked across strips.
   Each staff: {y:[5 mean line ys], top:Float32Array(w) top-line y per column, sp, thick, x0, x1} */
function findStaves(pg){
  const {bin,w,h}=pg,{thick,sp}=runStats(bin,w,h);
  if(sp<6||sp>60)return [];
  // decorative page border: columns that are dense with ink over the whole page height
  // rows that are mostly ink (app bars, banners in screenshots) do not count towards a border column
  const solidRow=new Uint8Array(h);for(let y=0;y<h;y++){let n=0;for(let x=0;x<w;x+=2)n+=bin[y*w+x];solidRow[y]=n*2>w*0.6?1:0}
  const border=new Uint8Array(w);for(let x=0;x<w;x++){let n=0,m=0;for(let y=0;y<h;y+=2){if(solidRow[y])continue;m++;n+=bin[y*w+x]}border[x]=m&&n>m*0.22?1:0}
  const S=Math.max(40,Math.round(sp*8)),nS=Math.floor(w/S),segs=[];
  for(let s=0;s<nS;s++){
    const xa=s*S,xb=xa+S,prof=new Float64Array(h);
    for(let y=0;y<h;y++){let n=0;const r=y*w;for(let x=xa;x<xb;x++)n+=bin[r+x];prof[y]=n}
    const lines=[];
    for(let y=1;y<h-1;y++){if(prof[y]>=S*0.5){let e=y,m=0,acc=0;while(e<h&&prof[e]>=S*0.5){acc+=prof[e]*e;m+=prof[e];e++}
        if(e-y<=thick*2+2)lines.push(acc/m);y=e}}
    const out=[];
    for(let i=0;i+4<lines.length;){
      const L=lines.slice(i,i+5),g=[1,2,3,4].map(k=>L[k]-L[k-1]);
      if(g.every(v=>Math.abs(v-sp)<=Math.max(2,sp*0.25))){out.push(L);i+=5}else i++;
    }
    segs.push(out.map(L=>({x:(xa+xb)/2,L,used:false})));
  }
  // cluster strip pieces by vertical position (staves are far apart), then drop pieces shifted by a line (robust line fit)
  const all=segs.flat().map(p=>({...p,c:p.L[2]})).sort((a,b)=>a.c-b.c),clusters=[];
  for(const p of all){const cl=clusters[clusters.length-1];if(cl&&p.c-cl[cl.length-1].c<=sp*2.5)cl.push(p);else clusters.push([p])}
  const chains=[];
  for(let cl of clusters){
    for(let pass=0;pass<3&&cl.length>=2;pass++){
      const n=cl.length,mx=cl.reduce((a,p)=>a+p.x,0)/n,mc=cl.reduce((a,p)=>a+p.c,0)/n;
      let sxx=0,sxy=0;for(const p of cl){sxx+=(p.x-mx)**2;sxy+=(p.x-mx)*(p.c-mc)}
      // robust start: median offset
      const k=sxx?sxy/sxx:0,res=cl.map(p=>p.c-(mc+k*(p.x-mx))),med=res.slice().sort((a,b)=>a-b)[n>>1];
      cl=cl.filter((p,i)=>Math.abs(res[i]-med)<=sp*0.5);
    }
    // one piece per strip
    const by=new Map();for(const p of cl)if(!by.has(p.x))by.set(p.x,p);
    chains.push([...by.values()].sort((a,b)=>a.x-b.x));
  }
  const staves=[];
  for(const ch of chains){
    if(ch.length*S<w*0.25)continue;
    const top=new Float32Array(w),off=[0,1,2,3,4].map(k=>ch.reduce((a,p)=>a+p.L[k]-p.L[0],0)/ch.length);
    for(let x=0;x<w;x++){let i=0;while(i<ch.length-1&&ch[i+1].x<x)i++;const a=ch[i],b=ch[Math.min(i+1,ch.length-1)];
      top[x]=a===b||x<=a.x?a.L[0]:x>=b.x?b.L[0]:a.L[0]+(b.L[0]-a.L[0])*(x-a.x)/(b.x-a.x)}
    // horizontal extent: columns where >=4 of the 5 lines have ink
    let x0=-1,x1=-1,bestLen=0,cs=-1,miss=0;
    for(let x=0;x<=w;x++){let n=0,gap=0;if(x<w){for(const o of off){const r=Math.round(top[x]+o);for(let d=-thick;d<=thick;d++)if(bin[(r+d)*w+x]){n++;break}}if(border[x])n=0}
      if(x<w&&n>=4){if(cs<0)cs=x;miss=0}else if(cs>=0&&(++miss>sp*3||x===w)){const e=x-miss;if(e-cs>bestLen){bestLen=e-cs;x0=cs;x1=e}cs=-1;miss=0}}
    if(bestLen<w*0.3)continue;
    const ym=off.map(o=>top[Math.round((x0+x1)/2)]+o);
    staves.push({y:ym,off,top,sp:(off[4]-off[0])/4,thick,x0,x1});
  }
  return staves.sort((a,b)=>a.y[0]-b.y[0]);
}


/* ---------- symbols on one staff ---------- */
/* Local copy of the staff band with staff lines erased. Coords local to the band. */
function staffBand(pg,s){
  const {bin,w}=pg,sp=s.sp,X0=Math.max(0,s.x0-Math.round(sp)),X1=Math.min(w-1,s.x1+Math.round(sp));
  const Y0=Math.max(0,Math.round(Math.min(s.top[s.x0],s.top[s.x1])-sp*4.5)),Y1=Math.min(pg.h-1,Math.round(Math.max(s.top[s.x0],s.top[s.x1])+s.off[4]+sp*4.5));
  const W=X1-X0+1,H=Y1-Y0+1,img=new Uint8Array(W*H);
  for(let y=0;y<H;y++)img.set(bin.subarray((y+Y0)*w+X0,(y+Y0)*w+X0+W),y*W);
  const lim=s.thick+2;
  for(let x=0;x<W;x++){const gx=Math.min(s.x1,Math.max(s.x0,x+X0));
    for(const o of s.off){const r=Math.round(s.top[gx]+o)-Y0;if(r<1||r>=H-1)continue;
      let a=r,b=r;if(!img[r*W+x]){if(img[(r-1)*W+x])a=b=r-1;else if(img[(r+1)*W+x])a=b=r+1;else continue}
      while(a>0&&img[(a-1)*W+x])a--;while(b<H-1&&img[(b+1)*W+x])b++;
      if(b-a+1<=lim)for(let y=a;y<=b;y++)img[y*W+x]=0}}
  const lineY=x=>s.top[Math.min(s.x1,Math.max(s.x0,Math.round(x)+X0))]-Y0;
  return {img,W,H,X0,Y0,sp,lineY,off:s.off};
}
function integral(img,W,H){const I=new Uint32Array((W+1)*(H+1));for(let y=0;y<H;y++){let r=0;for(let x=0;x<W;x++){r+=img[y*W+x];I[(y+1)*(W+1)+x+1]=I[y*(W+1)+x+1]+r}}return I}
function boxSum(I,W,x0,y0,x1,y1){const w1=W+1;return I[(y1+1)*w1+x1+1]-I[y0*w1+x1+1]-I[(y1+1)*w1+x0]+I[y0*w1+x0]}
function components(img,W,H){
  const lab=new Int32Array(W*H),out=[];let n=0;const st=[];
  for(let i=0;i<W*H;i++){if(!img[i]||lab[i])continue;n++;let x0=W,y0=H,x1=0,y1=0,c=0;st.push(i);lab[i]=n;
    while(st.length){const j=st.pop(),x=j%W,y=(j-x)/W;c++;if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y;
      for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const xx=x+dx,yy=y+dy;if(xx<0||yy<0||xx>=W||yy>=H)continue;const k=yy*W+xx;if(img[k]&&!lab[k]){lab[k]=n;st.push(k)}}}
    out.push({id:n,x0,y0,x1,y1,w:x1-x0+1,h:y1-y0+1,n:c})}
  return {lab,list:out};
}
function vrun(img,W,H,x,y){if(x<0||x>=W||y<0||y>=H||!img[y*W+x])return [y,y-1];let a=y,b=y;while(a>0&&img[(a-1)*W+x])a--;while(b<H-1&&img[(b+1)*W+x])b++;return [a,b]}

/* note-head candidates by elliptical fill, then non-max suppression */
function findHeads(B){
  const {img,W,H,sp}=B,I=integral(img,W,H),rx=sp*0.62,ry=sp*0.46,mask=[];
  const ca=Math.cos(-0.35),sa=Math.sin(-0.35);
  for(let dy=-Math.ceil(ry+2);dy<=Math.ceil(ry+2);dy++)for(let dx=-Math.ceil(rx+2);dx<=Math.ceil(rx+2);dx++){
    const u=dx*ca-dy*sa,v=dx*sa+dy*ca,e=(u/rx)**2+(v/ry)**2;if(e<=1)mask.push([dx,dy,e<0.3?1:0])}
  const nIn=mask.length,nCore=mask.filter(m=>m[2]).length,hx=Math.ceil(rx*0.7),hy=Math.ceil(ry*0.7),cand=[];
  const P=Math.ceil(rx+2);
  for(let y=P;y<H-P;y++)for(let x=P;x<W-P;x++){
    const bf=boxSum(I,W,x-hx,y-hy,x+hx,y+hy)/((2*hx+1)*(2*hy+1));
    if(bf<0.25)continue;
    let a=0,core=0;for(const m of mask){const v=img[(y+m[1])*W+x+m[0]];a+=v;if(m[2])core+=v}
    const f=a/nIn,cf=core/nCore;
    if(f>=0.82)cand.push({x,y,score:f,head:'black',f,cf});
    else if(f>=0.45&&cf<=0.35&&(a-core)/(nIn-nCore)>=0.6)cand.push({x,y,score:0.7+(1-cf)*0.1,head:'half',f,cf});
  }
  cand.sort((a,b)=>b.score-a.score);const keep=[];
  for(const c of cand){if(keep.some(k=>Math.abs(k.x-c.x)<sp*0.95&&Math.abs(k.y-c.y)<sp*0.8))continue;keep.push(c)}
  return keep;
}
/* stem attached to a head: right side going up, or left side going down */
function stemOf(B,h){
  const {img,W,H,sp}=B,need=sp*2.2;let best=null;
  const tryCol=(x,dir)=>{for(let dy=-Math.round(sp*0.4);dy<=Math.round(sp*0.4);dy++){const y=Math.round(h.y+dy);if(y<0||y>=H)continue;const r=vrun(img,W,H,x,y);
      const len=dir==='up'?h.y-r[0]:r[1]-h.y;if(len>=need&&(!best||len>best.len))best={dir,x,end:dir==='up'?r[0]:r[1],len}}};
  for(let dx=Math.round(sp*0.35);dx<=Math.round(sp*0.85);dx++){tryCol(Math.round(h.x+dx),'up');tryCol(Math.round(h.x-dx),'down')}
  return best;
}
/* beams/flags at the far end of a stem: thick bands beside the stem */
function beamCount(B,st){
  const {img,W,H,sp}=B,span=Math.round(sp*2.2),minT=Math.max(3,sp*0.3);let best=0;
  const step=st.dir==='up'?1:-1;
  const ym=Math.round(st.end+step*Math.min(st.len*0.5,sp*1.5));let L=st.x,R=st.x;while(L>0&&img[ym*W+L-1]&&st.x-L<sp*0.4)L--;while(R<W-1&&img[ym*W+R+1]&&R-st.x<sp*0.4)R++;
  for(const side of [-1,1]){const vals=[];for(const d of [2,3,4,5]){const x=side<0?L-d:R+d;if(x<0||x>=W){vals.push(0);continue}let n=0,run=0;
    for(let k=0;k<=span;k++){const y=st.end+k*step;if(y<0||y>=H)break;if(img[y*W+x])run++;else{if(run>=minT)n+=Math.max(1,Math.round(run/(sp*0.7)));run=0}}if(run>=minT)n+=Math.max(1,Math.round(run/(sp*0.7)));
    vals.push(n)}vals.sort((a,b)=>a-b);const med=vals[1];if(med>best)best=med}
  return Math.min(best,3);
}

/* ---------- events -> notes ---------- */
const SHARP_ORDER=[3,0,4,1,5,2,6],FLAT_ORDER=[6,2,5,1,4,0,3],LETTER_PC=[0,2,4,5,7,9,11];
/* staff step (0 = bottom line E4 in treble) -> {letter, oct} */
function stepLetter(step,bass){const dia=(bass?2*7+4:4*7+2)+step;return {l:((dia%7)+7)%7,o:Math.floor(dia/7)}}
function chordDur(c){const n=c[0];let b=n.head==='whole'?4:n.head==='half'?2:1/Math.pow(2,Math.max(...c.map(x=>x.beams||0)));const d=Math.max(...c.map(x=>x.dots||0));if(d)b*=d===1?1.5:1.75;return b}
/* events of one staff (left to right) -> {notes:[{m,b,sec?}], badBars, carry} */
/* opts.low: read the bass line (lowest note of a chord; the lower voice leads where two voices share a staff) */
function interpret(events,carry,opts){const low=!!(opts&&opts.low);
  carry=Object.assign({sharps:0,num:null,den:null,meas:0,secStarts:[]},carry||{});
  const clef=events.find(e=>e.t==='clef'),sp=clef&&clef.sp||11.5;if(clef)carry.bass=clef.kind==='bass';const bass=!!carry.bass;
  const keyEv=events.find(e=>e.t==='key');if(keyEv&&keyEv.sharps!=null)carry.sharps=keyEv.sharps;
  const keyAlter=l=>{const k=carry.sharps;if(k>0)return SHARP_ORDER.slice(0,k).includes(l)?1:0;if(k<0)return FLAT_ORDER.slice(0,-k).includes(l)?-1:0;return 0};
  // split into bars
  const bars=[[]],barKinds=[];
  for(const e of events){if(e.t==='bar'){bars.push([]);barKinds.push(e.kind)}else if(e.t==='note'||e.t==='rest'||e.t==='time')bars[bars.length-1].push(e)}
  const out=[];let badBars=0,pendingSec=false;
  bars.forEach((bar,bi)=>{
    if(bar.some(e=>e.t==='note'||e.t==='rest')){carry.meas++;if(pendingSec){carry.secStarts.push(carry.meas);pendingSec=false}}
    const tm=bar.find(e=>e.t==='time');if(tm&&tm.num&&tm.den){carry.num=tm.num;carry.den=tm.den}
    // chords: heads on the same stem
    const chords=[];
    for(const n of bar.filter(e=>e.t==='note'&&!e.grace)){const c=chords.find(c=>c[0].stem===n.stem&&n.stemX!=null&&c[0].stemX!=null&&Math.abs(c[0].stemX-n.stemX)<=3);if(c)c.push(n);else chords.push([n])}
    const items=chords.map(c=>({x:Math.min(...c.map(n=>n.x)),dir:c[0].stem,c,b:chordDur(c)}));
    bar.filter(e=>e.t==='rest').forEach(r=>items.push({x:r.x,dir:null,rest:true,b:r.beats*(r.dots?1.5:1)}));
    items.sort((a,b)=>a.x-b.x);
    const two=items.some(a=>a.dir==='up'&&items.some(b=>b.dir==='down'&&Math.abs(a.x-b.x)<=sp*1.4));
    let seq;
    if(!two)seq=items;
    else{
      const lead=low?'down':'up',upv=items.filter(i=>i.dir===lead||i.rest),dn=items.filter(i=>!i.rest&&i.dir!==lead);
      let t=0;const cover=[];upv.forEach(i=>{i.t=t;cover.push([t,t+i.b]);t+=i.b});
      t=0;dn.forEach(i=>{i.t=t;t+=i.b});
      seq=[...upv,...dn.filter(i=>!cover.some(([a,b])=>i.t>=a-1e-6&&i.t<b-1e-6))].sort((a,b)=>a.t-b.t||a.x-b.x);
      // a filled-in lower note only lasts until the next melody note
      seq.forEach((it,k)=>{const nx=seq[k+1];if(!it.rest&&it.dir!==lead&&nx)it.b=Math.min(it.b,nx.t-it.t)});
    }
    // pitches with accidentals that last to the barline
    const accs=new Map();let sum=0;
    for(const it of seq){
      sum+=it.b;
      if(it.rest){out.push({m:null,b:it.b,meas:carry.meas});continue}
      let best=null;const all=[];
      for(const n of it.c){const {l,o}=stepLetter(n.step,bass),key=l+':'+o;if(n.acc!=null)accs.set(key,n.acc);
        const alt=accs.has(key)?accs.get(key):keyAlter(l),m=12*(o+1)+LETTER_PC[l]+alt;all.push(m);if(best==null||(low?m<best:m>best))best=m}
      const note={m:best,b:it.b,meas:carry.meas};if(!low&&all.length>1)note.ps=[...new Set(all)].sort((a,b)=>b-a);
      out.push(note);
    }
    if(carry.num&&seq.length&&bi>0&&bi<bars.length-1&&Math.abs(sum-carry.num*4/carry.den)>1e-6)badBars++;
    const k=barKinds[bi];if(k==='repeatStart'||k==='double')pendingSec=true;
  });
  return {notes:out,badBars,carry};
}

/* ---------- whole pages ---------- */
/* pages: [{gray,w,h}] -> {notes, badBars, pagesWithMusic, staves:[[notes per staff] per page], layout} */
/* opts.part: "upper" (default), "lower", or "all"; opts.staffPick: optional [[idx,...], ...] per page */
function readPages(pages,onProgress,opts){
  const wantPart=(opts&&opts.part==="lower")?"lower":(opts&&opts.part==="all")?"all":"upper";
  const lowerPart=wantPart==="lower";
  const staffPick=opts&&Array.isArray(opts.staffPick)?opts.staffPick:null;
  let carry={sharps:0,num:null,den:null,meas:0,secStarts:[]};const notes=[],perPage=[],layout=[];let badBars=0,withMusic=0;
  pages.forEach((p,pi)=>{
    if(onProgress)onProgress(pi,pages.length);
    let pg=prep(p.gray,p.w,p.h),st=findStaves(pg);
    // screenshots: thin grey lines need a higher cutoff; keep whichever finds more staves
    {const pm=prep(p.gray,p.w,p.h,{mid:true}),sm=findStaves(pm);if(sm.length>st.length){pg=pm;st=sm}}
    // piano grand staff: staves joined by a left system line/brace OR clear bimodal vertical gap clustering
    const joined=(a,b)=>{const top=Math.round(a.y[4]),bot=Math.round(b.y[0]),x0=Math.min(a.x0,b.x0);if(bot-top>a.sp*16||bot<=top)return false;
      for(let x=Math.max(0,x0-Math.round(a.sp*2.2));x<=Math.min(pg.w-1,x0+Math.round(a.sp*0.8));x++){let n=0;for(let y=top;y<=bot;y++)n+=pg.bin[y*pg.w+x];if(n>=(bot-top+1)*0.8)return true}return false};
    const isLow=new Array(st.length).fill(false);
    st.forEach((s,i)=>{isLow[i]=i>0&&!isLow[i-1]&&joined(st[i-1],s)});
    // Fallback when left barline/brace is missing or curved: detect bimodal intra-pair vs inter-system gaps
    if(!isLow.some(Boolean)&&st.length>=4){
      const gaps=[];for(let i=0;i+1<st.length;i++)gaps.push(st[i+1].y[0]-st[i].y[4]);
      const minG=Math.min(...gaps),maxG=Math.max(...gaps);
      if(minG<maxG*0.75&&minG<st[0].sp*16){
        const cut=(minG+maxG)/2;
        for(let i=1;i<st.length;i++)if(!isLow[i-1]&&gaps[i-1]<=cut)isLow[i]=true;
      }
    }
    const roles=st.map((_,i)=>isLow[i]?'lower':isLow[i+1]?'upper':'solo');
    const hasLower=roles.includes('lower');
    const explicit=staffPick&&Array.isArray(staffPick[pi])?new Set(staffPick[pi]):null;
    const selIdx=[];
    st.forEach((_,i)=>{
      let sel=false;
      if(explicit)sel=explicit.has(i);
      else if(wantPart==='all')sel=true;
      else if(lowerPart)sel=hasLower?roles[i]==='lower':true;
      else sel=roles[i]!=='lower';
      if(sel)selIdx.push(i);
    });
    const selSet=new Set(selIdx);
    layout.push(st.map((s,i)=>({idx:i,role:roles[i],y0:s.y[0],y4:s.y[4],x0:s.x0,x1:s.x1,sp:s.sp,pageW:pg.w,pageH:pg.h,selected:selSet.has(i)})));
    st=selIdx.map(i=>st[i]);
    const evs=st.map(s=>readStaff(pg,s));
    // key signatures: a staff that disagrees with neighbours that agree is a misread
    const ks=evs.map(e=>{const k=e.find(x=>x.t==='key');return k?k.sharps:0});
    const fixed=ks.map((k,i)=>{const a=ks[i-1],b=ks[i+1];if(a!=null&&b!=null&&a===b&&k!==a)return a;
      const nb=a!=null?a:b;if(nb!=null&&(a==null||b==null)&&k!==nb&&(Math.sign(k)===Math.sign(nb)||k===0)&&Math.abs(k)<Math.abs(nb))return nb;return k});
    // a key read one or more accidentals short of the page's usual key (or not read at all) takes the usual key
    {const cnt=new Map();fixed.forEach(k=>{if(k)cnt.set(k,(cnt.get(k)||0)+1)});let mode=0,mc=0;for(const [k,c] of cnt)if(c>mc||(c===mc&&Math.abs(k)>Math.abs(mode))){mode=k;mc=c}
      if(mode)fixed.forEach((k,i)=>{if(k===0||(Math.sign(k)===Math.sign(mode)&&Math.abs(k)<Math.abs(mode))||(cnt.get(k)===1&&mc>=2))fixed[i]=mode})}
    evs.forEach((e,i)=>{const k=e.find(x=>x.t==='key');if(k)k.sharps=fixed[i]});
    const staffNotes=[];
    for(const e of evs){const r=interpret(e,carry,{low:lowerPart});carry=r.carry;badBars+=r.badBars;staffNotes.push(r.notes);notes.push(...r.notes)}
    if(st.length&&staffNotes.some(n=>n.length))withMusic++;
    perPage.push(staffNotes);
  });
  return {notes,badBars,pagesWithMusic:withMusic,staves:perPage,sectionBars:carry.secStarts,layout};
}
/* time-signature digit from a component: nearest stored template (TEMPLATES.digits), else null */
function digit(comps,c,W){const T=OMR_T.digits;if(!T)return null;const g=sampleComp(comps,c,W,8,12);let best=null,bd=1e9;for(const k in T){const t=T[k];let d=0;for(let i=0;i<96;i++)d+=(t[i]-g[i])**2;if(d<bd){bd=d;best=+k}}return best}
function sampleComp(comps,c,W,gw,gh){const g=new Float32Array(gw*gh);for(let j=0;j<gh;j++)for(let i=0;i<gw;i++){let n=0,k=0;for(let y=Math.floor(c.y0+j*c.h/gh);y<Math.floor(c.y0+(j+1)*c.h/gh)||y===Math.floor(c.y0+j*c.h/gh);y++)for(let x=Math.floor(c.x0+i*c.w/gw);x<Math.floor(c.x0+(i+1)*c.w/gw)||x===Math.floor(c.x0+i*c.w/gw);x++){k++;if(comps.lab[y*W+x]===c.id)n++}g[j*gw+i]=k?n/k:0}return g}
const OMR_T={digits:null};
let HOLLOW_GRAY=35;
function readStaff(pg,s){
  const B=staffBand(pg,s),{img,W,H,sp,lineY}=B,ev=[];
  const comps=components(img,W,H);
  const bot=x=>lineY(x)+B.off[4],stepAt=(x,y)=>Math.round((bot(x)-y)/(sp/2));
  // barlines: thin verticals spanning the staff and not much beyond
  const bars=[];
  for(let x=0;x<W;x++){const t=lineY(x),b=bot(x),r=vrun(img,W,H,x,Math.round((t+b)/2));
    if(r[0]<=t+2&&r[1]>=b-2&&r[0]>=t-sp*0.6&&r[1]<=b+sp*0.6){const last=bars[bars.length-1];if(last&&x-last.x1<=1)last.x1=x;else bars.push({x0:x,x1:x})}}
  const strokeXs=(c,minLen)=>{const xs=[];let prev=false;for(let x=c.x0;x<=c.x1;x++){let mx=0,run=0;for(let y=c.y0;y<=c.y1;y++){if(comps.lab[y*W+x]===c.id){run++;if(run>mx)mx=run}else run=0}const on=mx>=minLen;if(on&&!prev)xs.push(x);prev=on}return xs};
  const strokes=c=>strokeXs(c,Math.min(c.h*0.6,sp*1.2)).length;
  // type from the first accidental: a sharp shows two strokes at its top (wide), a flat one (narrow); count from total width
  const sharpsFlats=c=>{let top=-1;for(let y=c.y0;y<=c.y1&&top<0;y++)for(let x=c.x0;x<=Math.min(c.x1,c.x0+sp);x++)if(comps.lab[y*W+x]===c.id){top=y;break}
    let mn=1e9,mx=-1;for(let y=top;y<top+Math.round(sp*0.6);y++)for(let x=c.x0;x<=Math.min(c.x1,c.x0+sp);x++)if(comps.lab[y*W+x]===c.id){if(x<mn)mn=x;if(x>mx)mx=x}
    let up=0,lo=0;const hh=c.y1-c.y0+1;for(let y=c.y0;y<=c.y1;y++)for(let x=c.x0;x<=Math.min(c.x1,c.x0+sp);x++)if(comps.lab[y*W+x]===c.id){if(y<c.y0+hh*0.4)up++;else if(y>c.y0+hh*0.6)lo++}
    // a flat is a thin stem above a heavy bowl; a sharp is about as heavy at top and bottom
    const sharp=mx-mn+1>=sp*0.45&&up>=lo*0.6;const n=Math.max(1,Math.round(sharp?(c.w+sp*0.3)/(sp*1.3):(c.w+sp*0.15)/(sp*1.1)));return sharp?[n,0]:[0,n]};
  const sx0=s.x0-B.X0,mid=x=>lineY(x)+B.off[2];
  // clef: the tall component at the staff start
  const clef=comps.list.filter(c=>c.x0<sx0+sp*5&&c.h>=sp*4.5&&c.h<=sp*8&&c.w>=sp*1.5&&c.w<=sp*3.5&&c.y0>=lineY(c.x0)-sp*2.5&&c.y1<=lineY(c.x0)+B.off[4]+sp*2.5).sort((a,b)=>b.n-a.n)[0];
  // bass clef: a shorter glyph hanging from the top line, followed by two dots
  const bassClef=clef?null:comps.list.filter(c=>c.x0<sx0+sp*5&&c.h>=sp*2.3&&c.h<=sp*4.4&&c.w>=sp*1.5&&c.w<=sp*3.5&&Math.abs(c.y0-lineY(c.x0))<=sp*0.8).sort((a,b)=>b.n-a.n)[0];
  let hdrEnd=clef?clef.x1:bassClef?bassClef.x1:sx0+sp*2.6;
  if(bassClef)for(const c of comps.list)if(c.x0>bassClef.x1-2&&c.x0<bassClef.x1+sp&&c.w<=sp*0.6&&c.h<=sp*0.6)hdrEnd=Math.max(hdrEnd,c.x1);
  const used=new Set(clef?[clef.id]:bassClef?[bassClef.id]:[]);
  // key signature: accidental-shaped components right after the clef
  const keyC=[],keyFrag=[];let lastX=hdrEnd;
  for(const c of comps.list.filter(c=>c.x0>hdrEnd-2&&c.x0<hdrEnd+sp*8).sort((a,b)=>a.x0-b.x0)){
    const prevX=lastX;
    if(c.x0-prevX>sp*(keyC.length?1.0:2.6))break;
    if(c.h>=sp*1.5&&c.h<=sp*5.2&&c.w<=sp*4.5&&c.w>=sp*0.4&&c.h>c.w*0.9&&c.y0>lineY(c.x0)-sp*2&&c.y1<lineY(c.x0)+B.off[4]+sp*1.2){keyC.push(c);lastX=Math.max(lastX,c.x1)}
    else if(c.w<=2||c.h<=2)continue;else if(keyC.length&&c.w<sp*0.75&&c.h>=sp*0.6&&c.h<=sp*3.3){lastX=Math.max(lastX,c.x1);keyFrag.push(c);continue}else break;
  }
  let keyN=0;if(keyC.length){let sh=0,fl=0;keyC.forEach(c=>{const r=sharpsFlats(c);sh+=r[0];fl+=r[1]});
    // an accidental broken into pieces (thin strokes lost) still counts once
    let extra=0,gx=-1e9;for(const f of keyFrag.sort((a,b)=>a.x0-b.x0)){if(keyC.some(c=>f.x1>=c.x0-2&&f.x0<=c.x1+2))continue;if(f.x0-gx>sp*0.35)extra++;gx=f.x1}
    const tot=sh+fl+extra;keyN=sh>fl?tot:-tot}
  keyC.forEach(c=>used.add(c.id));if(keyC.length)hdrEnd=keyC[keyC.length-1].x1;
  ev.push({t:'clef',kind:bassClef?'bass':'treble',sp,x:clef?clef.x0:bassClef?bassClef.x0:sx0},{t:'key',sharps:keyN,x:keyC.length?keyC[0].x0:hdrEnd});
  // time signatures anywhere: two stacked digit blobs (upper half / lower half), no stem
  const dig=comps.list.filter(c=>!used.has(c.id)&&c.h>=sp*1.3&&c.h<=sp*2.5&&c.w>=sp*0.6&&c.w<=sp*1.9);
  const timeBoxes=[];
  for(const a of dig){const ym=mid(a.x0);if((a.y0+a.y1)/2>=ym)continue;
    const b=dig.find(b=>b!==a&&(b.y0+b.y1)/2>ym&&Math.min(a.x1,b.x1)-Math.max(a.x0,b.x0)>=Math.min(a.w,b.w)*0.5&&b.y0-a.y1<sp*0.8&&a.y0>=lineY(a.x0)-sp*0.6&&b.y1<=lineY(b.x0)+B.off[4]+sp*0.6);
    if(!b)continue;used.add(a.id);used.add(b.id);
    const box={x0:Math.min(a.x0,b.x0),x1:Math.max(a.x1,b.x1)};timeBoxes.push(box);
    ev.push({t:'time',x:box.x0,num:digit(comps,a,W),den:digit(comps,b,W)});
    if(box.x0<hdrEnd+sp*2.5)hdrEnd=Math.max(hdrEnd,box.x1)}
  // a merged time signature: one tall blob over the whole staff that is not a barline (no full-height columns)
  const fullCols=c=>{let n=0;for(let x=c.x0;x<=c.x1;x++){const r=vrun(img,W,H,x,Math.round((c.y0+c.y1)/2));if(r[1]-r[0]+1>=c.h*0.6)n++}return n};
  for(const c of comps.list){if(used.has(c.id))continue;const t=lineY(c.x0),b=t+B.off[4];
    if(c.h>=sp*3.5&&c.h<=sp*4.9&&c.w>=sp*0.9&&c.w<=sp*1.9&&c.y0>=t-sp*0.5&&c.y0<=t+sp*0.5&&c.y1<=b+sp*0.6&&c.y1>=b-sp*0.5&&fullCols(c)===0){
      used.add(c.id);const ym=Math.round(mid(c.x0)),top={...c,y1:ym-1,h:ym-c.y0},low={...c,y0:ym+1,h:c.y1-ym};
      timeBoxes.push({x0:c.x0,x1:c.x1});ev.push({t:"time",x:c.x0,num:digit(comps,top,W),den:digit(comps,low,W),_c:[top,low]});if(c.x0<hdrEnd+sp*2.5)hdrEnd=Math.max(hdrEnd,c.x1)}}
  // thick barlines (repeat / final): heads detected inside them are clutter
  const thickBars=bars.filter(b=>b.x1-b.x0+1>=sp*0.3);
  // heads after the header, not inside time signatures
  let heads=findHeads(B).filter(h=>{const st=stepAt(h.x,h.y);return st>=-6&&st<=14&&(h.head==="black"||(st>=-3&&st<=11))&&h.x>hdrEnd+sp*0.3&&!timeBoxes.some(b=>h.x>=b.x0-2&&h.x<=b.x1+2)&&!thickBars.some(b=>h.x>=b.x0-sp&&h.x<=b.x1+sp*1.2)});
  // heads sitting on a beam: the ink row through them runs far sideways
  const hrun=(x,y)=>{x=Math.round(x);y=Math.round(y);let a=x,b=x;while(a>0&&img[y*W+a-1])a--;while(b<W-1&&img[y*W+b+1])b++;return b-a+1};
  heads=heads.filter(h=>[-0.35,-0.18,0,0.18,0.35].filter(d=>hrun(h.x,h.y+d*sp)>sp*2.2).length<2&&(h.head==="black"||Math.max(hrun(h.x,h.y-sp*0.42),hrun(h.x,h.y+sp*0.42))<=sp*2));
  // above/below the staff a head needs a ledger line
  const hasLedger=(x,st)=>{const y=Math.round(bot(x)-st*sp/2);for(let d=-2;d<=2;d++){if(hrun(x-sp*0.9,y+d)>=sp*0.5||hrun(x+sp*0.9,y+d)>=sp*0.5)return true}return false};
  heads=heads.filter(h=>{const st=stepAt(h.x,h.y);if(st>=10)return hasLedger(h.x,10);if(st<=-2)return hasLedger(h.x,-2);return true});
  // barlines must not be a stem: no head right beside them
  const barsOk=bars.filter(b=>{const bx=(b.x0+b.x1)/2;return bx>hdrEnd&&!heads.some(h=>Math.abs(h.x-bx)<=sp*0.95)});
  bars.length=0;bars.push(...barsOk);
  const barX=bars.map(b=>(b.x0+b.x1)/2);
  const firstX=heads.length?Math.min(...heads.map(h=>h.x)):W;
  const notes=[];
  for(const h of heads){const st=stemOf(B,h);
    notes.push({t:'note',x:h.x,y:h.y,step:stepAt(h.x,h.y),head:h.head,stem:st?st.dir:null,stemX:st?st.x:null,beams:st&&h.head==='black'?beamCount(B,st):0,dots:0,acc:null,tie:false,grace:false})}
  for(const n of notes)if(!n.stem){const m=notes.find(o=>o!==n&&o.stem&&Math.abs(o.x-n.x)<sp*0.3);if(m){n.stem=m.stem;n.beams=m.beams;n.stemX=m.stemX}}
  // scans fill in hollow heads: a half note keeps a lighter centre than a black head
  if(pg.gray)for(const n of notes){const gx=n.x+B.X0,gy=n.y+B.Y0,r=Math.max(1,Math.round(sp*0.18));let s_=0,k=0;for(let dy=-r;dy<=r;dy++)for(let dx=-r;dx<=r;dx++){s_+=pg.gray[Math.round(gy+dy)*pg.w+Math.round(gx+dx)];k++}n.core=s_/k;if(n.head==="black"&&n.core>=HOLLOW_GRAY)n.head="half";else if(n.head==="half"&&n.core>150)n.drop=1}
  for(let i=notes.length-1;i>=0;i--)if(notes[i].drop)notes.splice(i,1);
  // black heads need a stem (stemless black blobs are beams or clutter); hollow without stem = whole note
  for(let i=notes.length-1;i>=0;i--){if(!notes[i].stem)notes.splice(i,1)}
  for(const n of notes){const c=comps.list.find(c=>c.w<=sp*0.6&&c.h<=sp*0.6&&c.w>=2&&c.h>=2&&c.x0>n.x+sp*0.55&&c.x0<n.x+sp*1.7&&Math.abs((c.y0+c.y1)/2-n.y)<sp*0.6);if(c){n.dots=1;used.add(c.id)}}
  for(const n of notes){const c=comps.list.find(c=>!used.has(c.id)&&c.x1<n.x-sp*0.4&&c.x1>n.x-sp*2&&c.h>=sp*1.6&&c.h<=sp*3.4&&c.w<=sp*1.2&&n.y>c.y0&&n.y<c.y1);
    if(c){const k=strokes(c);n.acc=k>=2?(c.w>=sp*0.75?1:0):-1;used.add(c.id)}}
  notes.forEach(n=>ev.push(n));
  // rests: components inside the staff not touching heads, stems or bars
  const headComp=new Set();for(const n of notes)headComp.add(comps.lab[Math.round(n.y)*W+Math.round(n.x)]);
  for(const c of comps.list){if(used.has(c.id)||headComp.has(c.id))continue;const cx=(c.x0+c.x1)/2;if(cx<hdrEnd||c.x0<firstX-sp)continue;
    if(barX.some(bx=>bx>=c.x0-1&&bx<=c.x1+1))continue;const t=lineY(cx),b=bot(cx);
    if(c.y0<t-sp*0.5||c.y1>b+sp*0.5)continue;
    if(c.h>=sp*2.2&&c.h<=sp*3.4&&c.w>=sp*0.5&&c.w<=sp*1.2&&c.n>c.w*c.h*0.25)ev.push({t:'rest',x:cx,y:(c.y0+c.y1)/2,beats:1,dots:0});
    else if(c.h>=sp*1.2&&c.h<2.2*sp&&c.w>=sp*0.5&&c.w<=sp*1.1&&c.y0<t+sp*2.2)ev.push({t:'rest',x:cx,y:(c.y0+c.y1)/2,beats:0.5,dots:0});
    else if(c.w>=sp*0.8&&c.w<=sp*1.5&&c.h>=sp*0.35&&c.h<=sp*0.7&&c.n>c.w*c.h*0.75){const yc=(c.y0+c.y1)/2;ev.push({t:'rest',x:cx,y:yc,beats:yc<t+sp*1.5?4:2,dots:0})}
  }
  for(const b of bars){ev.push({t:'bar',x:(b.x0+b.x1)/2,kind:b.x1-b.x0+1>=sp*0.35?'thick':'single'})}
  ev.sort((a,b)=>a.x-b.x);
  const out=[];for(const e of ev){const p=out[out.length-1];if(e.t==='bar'&&p&&p.t==='bar'&&e.x-p.x<sp*1.2){p.kind=e.kind==='thick'?'final':p.kind==='thick'?'repeatStart':'double';continue}out.push(e)}
  for(const e of out)if(e.t==='bar'&&e.kind!=='single'){const dl=comps.list.filter(c=>c.w<=sp*0.6&&c.h<=sp*0.6&&c.w>=2&&Math.abs((c.x0+c.x1)/2-e.x)<sp*1.6);
    if(dl.length>=2){const left=dl.filter(c=>c.x1<e.x).length;e.kind=left*2>=dl.length?'repeatEnd':'repeatStart'}}
  // rests right beside a double/repeat bar are its dots or remnants
  for(let i=out.length-1;i>=0;i--){const e=out[i];if(e.t==="rest"&&out.some(b=>b.t==="bar"&&b.kind!=="single"&&Math.abs(b.x-e.x)<sp*2.6))out.splice(i,1)}
  out.forEach(e=>{e.x+=B.X0;if(e.y!=null)e.y+=B.Y0;if(e.stemX!=null)e.stemX+=B.X0});
  return out;
}
function skewOf(bin,w,h){let b=0,bs=-1;for(let d=-5;d<=5.0001;d+=0.25){const s=skewScore(bin,w,h,d);if(s>bs){bs=s;b=d}}return Math.round(b*100)/100}
const OMR={prep,findStaves,otsu,skewOf,readStaff,staffBand,findHeads,components,sampleComp,interpret,readPages,T:OMR_T};
if(typeof module!=='undefined'&&module.exports)module.exports=OMR;else root.OMR=OMR;
})(typeof self!=='undefined'?self:this);
