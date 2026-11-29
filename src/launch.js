
/* KomuzLab launch screen (route #/). Exposes window.KLLaunch = { mount(el,opts), unmount(), onOpen(cb) }.
   A classic script: three.js comes in by a dynamic import of its full CDN URL (no import map) only when mount() runs,
   so no other screen fetches it. opts: model (0..2), ac() the app's AudioContext, track(src,gain) hands each pluck
   to the app's Transport, skip (bool) and onSkip(bool) for "Skip intro next time". */
(function(){
const TAU=Math.PI*2, clamp=(x,a,b)=>Math.min(b,Math.max(a,x)), lerp=(a,b,t)=>a+(b-a)*t;
const ss=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)};
const sp=(v,e)=>Math.sign(v)*Math.pow(Math.abs(v),e);
let seed=7;
const R=()=>{seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
const pick=a=>a[Math.floor(R()*a.length)];
const hex=h=>[parseInt(h.slice(1,3),16),parseInt(h.slice(3,5),16),parseInt(h.slice(5,7),16)];
const mix=(a,b,t)=>{const A=hex(a),B=hex(b);return`rgb(${A.map((v,i)=>Math.round(lerp(v,B[i],t))).join(',')})`};
/* the base curve cubic-bezier(0.22,1,0.36,1) as a function */
function ease(p){
  p=clamp(p,0,1);let t=p;
  for(let k=0;k<8;k++){const u=1-t,x=3*u*u*t*.22+3*u*t*t*.36+t*t*t-p,dx=3*u*u*.22+6*u*t*.14+3*t*t*.64;t=clamp(t-x/Math.max(dx,1e-4),0,1)}
  const u=1-t;return 3*u*u*t+3*u*t*t+t*t*t;
}

/* dry-brush stroke: many jittered bristles following a polyline */
function stroke(c,pts,w,col,a,o={}){
  const gap=o.gap||1.7, dry=o.dry??.5, n=Math.max(1,Math.round(w/gap)), m=pts.length, w0=o.w0??1, w1=o.w1??1, wobA=o.wob??.6;
  c.strokeStyle=col;c.lineCap='butt';c.lineJoin='round';
  const nx=[],ny=[];
  for(let k=0;k<m;k++){const p=pts[Math.max(0,k-1)],q=pts[Math.min(m-1,k+1)],dx=q[0]-p[0],dy=q[1]-p[1],l=Math.hypot(dx,dy)||1;nx.push(-dy/l);ny.push(dx/l)}
  if(o.base!==0&&w>gap*1.5){
    const bw=w*(o.baseW??.78)/2;
    c.fillStyle=col;c.globalAlpha=a*(o.base??.7);c.beginPath();
    for(let k=0;k<m;k++){const f=bw*(w0+(w1-w0)*k/(m-1));k?c.lineTo(pts[k][0]+nx[k]*f,pts[k][1]+ny[k]*f):c.moveTo(pts[k][0]+nx[k]*f,pts[k][1]+ny[k]*f)}
    for(let k=m-1;k>=0;k--){const f=bw*(w0+(w1-w0)*k/(m-1));c.lineTo(pts[k][0]-nx[k]*f,pts[k][1]-ny[k]*f)}
    c.closePath();c.fill();
  }
  for(let b=0;b<n;b++){
    if(R()<dry*.3)continue;
    const off=(n>1?b/(n-1)-.5:0)*w+(R()-.5)*gap, ph=R()*TAU, wob=wobA*R();
    c.globalAlpha=a*(.3+.7*R());c.lineWidth=gap*(.5+R()*1.2);
    if(R()<dry){const L=o.dash||60;c.setLineDash([L*(.3+R()*2),L*R()*.5+1,L*(.2+R()),L*R()*.3+1]);c.lineDashOffset=R()*200}else c.setLineDash([]);
    const k0=Math.floor(R()*dry*.3*m), k1=m-Math.floor(R()*dry*.3*m);
    c.beginPath();
    for(let k=k0;k<k1;k++){const t=k/(m-1), f=off*(w0+(w1-w0)*t)+Math.sin(k*1.3+ph)*wob;const x=pts[k][0]+nx[k]*f,y=pts[k][1]+ny[k]*f;k===k0?c.moveTo(x,y):c.lineTo(x,y)}
    c.stroke();
  }
  c.setLineDash([]);c.globalAlpha=1;
}
const line=(x0,y0,x1,y1,m=5)=>Array.from({length:m},(_,k)=>[lerp(x0,x1,k/(m-1)),lerp(y0,y1,k/(m-1))]);
const dab=(c,x,y,len,w,ang,col,a,dry=.35)=>{const dx=Math.cos(ang)*len/2,dy=Math.sin(ang)*len/2;stroke(c,line(x-dx,y-dy,x+dx,y+dy,3),w,col,a,{dry,dash:len,wob:.3})};

/* ───────── the three instruments ─────────
   y runs along the instrument: tail -1.6, shoulders -0.01, nut 1.12, tip of the head +1.62. Proportions from a komuz
   drawing (as Play mode's neck, core/neckview.js): nut to bridge = 100 units, neck meets the body at 50, head 22 long,
   body 70 long (bridge at 30% of it from the tail); 1 unit = 0.02268 here.
   pts: half-width of the paddle against t (0 tail … 1 shoulders). */
const Y0=-1.6, BL=1.588, NY0=-.05, NY1=1.62, HEAD=1.121, BRIDGE_T=.285, PEG_Y=[1.221,1.377,1.513];
/* the traced body (Play mode's outline), as [t, half-width] */
const BODY_PTS=[[0,0],[.0071,.059],[.0214,.118],[.0471,.188],[.0857,.263],[.1286,.315],[.1857,.372],[.2429,.399],[.2857,.404],[.3286,.39],[.3857,.354],[.4429,.299],[.5,.236],[.5429,.209],[.5857,.184],[.6286,.161],[.6714,.15],[.7429,.141],[.8286,.134],[.9286,.13],[.9643,.122],[1,.1]];
const MODELS=[
  {id:'classic',name:{en:'Classic',ky:'Классика'},seed:21,tone:3600,
   pts:BODY_PTS,
   rough:0,D:.105,hole:[-.012,.53],
   top:['#dcbb80','#e7cb94','#cfa96c','#f0dbab','#c59d62','#e2c389'],grain:['#b98f58','#f4e2b8','#a67e4c','#d1ad73'],edge:'#8a6238',edgeW:18,edgeA:.14,edgeN:1,
   back:['#dcbb80','#e7cb94','#cfa96c','#e2c389','#c59d62'],
   neck:['#7a4630','#93573a','#5c3323','#a86a45','#6b3c29','#84503a'],head:['#3a2019','#4a2a20','#2a1712','#553126'],
   nw0:.062,nw1:.058,hw:0,ht:.008,bend:0,tip:.07,
   peg:['#2a1a15','#3a251d','#1c110e','#4a3026'],bridge:['#8d4a30','#a55d3c','#703824','#b87049'],
   pegs:'left',tail:'leather'},
  {id:'toktogul',name:{en:'Toktogul',ky:'Токтогул'},seed:88,tone:2700,
   pts:[[0,0],[.006,.07],[.025,.15],[.07,.235],[.15,.29],[.25,.305],[.38,.272],[.52,.224],[.67,.176],[.82,.138],[.94,.118],[1,.11]],
   rough:1,D:.112,hole:[.02,.5],
   top:['#b59870','#c7ad84','#a38660','#d2bb95','#93775a','#bda27c'],grain:['#7d6248','#d9c6a2','#6b523c','#9a7f5e'],edge:'#3d281c',edgeW:44,edgeA:.34,edgeN:4,
   back:['#5e3c28','#73492f','#472b1d','#84583a','#3a2318'],
   neck:['#4a2a1e','#5e3626','#361d15','#6f4330','#2a1711','#553123'],head:['#2c1812','#3a2119','#20110d','#44281e'],
   nw0:.08,nw1:.068,hw:.003,ht:.006,bend:.3,tip:.14,
   peg:['#2b1b14','#3d281d','#1b100c','#4b3325'],bridge:['#3d281c','#553a28','#2a1a12','#6b4a33'],
   pegs:'sides',tail:'button',aged:true},
  {id:'modern',name:{en:'Modern',ky:'Заманбап'},seed:133,tone:4300,
   pts:BODY_PTS,
   rough:0,D:.095,hole:[-.012,.6],
   top:['#ead7b4','#f3e5c8','#dfc9a2','#f7ecd4','#e4cfa8','#eedcba'],grain:['#d2b98e','#fbf2de','#c9ad80','#e0c9a0'],edge:'#b9986a',edgeW:14,edgeA:.14,edgeN:1,
   back:['#ead7b4','#f3e5c8','#dfc9a2','#eedcba','#e4cfa8'],
   neck:['#4a2630','#5c2f3a','#381c26','#6b3a44','#2e1720','#532a36'],head:['#2a1820','#35202a','#1e1118','#40262f'],
   nw0:.062,nw1:.058,hw:0,ht:.01,bend:0,tip:.07,
   peg:['#6b3528','#814534','#52271d','#96553f'],bridge:['#d9bd92','#e8d2ab','#c4a478','#f0dfbe'],
   pegs:'left',tail:'leather'}
];
function halfW(m,t,side=1){
  const p=m.pts;t=clamp(t,0,1);let k=0;while(k<p.length-2&&t>p[k+1][0])k++;
  const a=p[k],b=p[k+1],h=b[0]-a[0],u=(t-a[0])/h,pa=p[Math.max(0,k-1)],pb=p[Math.min(p.length-1,k+2)];
  const m0=k===0?(b[1]-a[1])/h:(b[1]-pa[1])/(b[0]-pa[0]), m1=k===p.length-2?(b[1]-a[1])/h:(pb[1]-a[1])/(pb[0]-a[0]);
  const u2=u*u,u3=u2*u;
  let w=(2*u3-3*u2+1)*a[1]+(u3-2*u2+u)*h*m0+(-2*u3+3*u2)*b[1]+(u3-u2)*h*m1;
  if(m.rough)w*=1+.022*Math.sin(t*19+side*1.9)+.012*Math.sin(t*47+side*4)+side*.018*Math.sin(t*5+.6);
  return Math.max(1e-4,w);
}
function bodyRing(m,t){
  const wL=halfW(m,t,-1),wR=halfW(m,t,1),wm=Math.min(wL,wR);
  return{y:Y0+BL*t,v:t,wL,wR,zf:.012*Math.min(1,wm/.03),zb:m.D*(1-.22*t)*Math.min(1,Math.pow(wm/.1,.7)),zo:0,nx:3.4,nf:9,nb:2.5};
}
function neckRing(m,y){
  const hb=ss(HEAD-.03,HEAD+.05,y);
  let w=lerp(m.nw0,m.nw1,ss(NY0,HEAD,y))+m.hw*hb, zb=.068+m.ht*hb, zf=.017;
  const yt=NY1-m.tip;
  if(y>yt){const k=Math.sqrt(Math.max(0,1-Math.pow((y-yt)/m.tip,2)));w*=Math.max(.04,lerp(.25,1,k)*Math.pow(k,.5));zb*=Math.max(.2,lerp(.5,1,k));zf*=Math.max(.2,k)}
  return{y,v:(y-NY0)/(NY1-NY0),wL:w,wR:w,zf,zb,zo:-m.bend*Math.pow(Math.max(0,y-HEAD),2),nx:6,nf:6,nb:4};
}

/* ───────── painted textures ───────── */
function paintBodyTex(m){
  const cv=document.createElement('canvas');cv.width=cv.height=1024;const c=cv.getContext('2d');seed=m.seed;
  const X=x=>768+800*x, XB=x=>256+800*x, Y=t=>(1-t)*1024;
  // back and sides
  c.fillStyle=m.back[0];c.fillRect(0,0,512,1024);
  for(let i=0;i<170;i++){const x=R()*512,y=R()*1024,l=160+R()*600;stroke(c,line(x,y-l/2,x+(R()-.5)*24,y+l/2,5),6+R()*40,pick(m.back),.3+R()*.4,{dry:.6,gap:2.2,dash:200})}
  // soundboard: washes, then fine lengthwise grain
  c.fillStyle=m.top[0];c.fillRect(512,0,512,1024);
  for(let i=0;i<110;i++){const x=512+R()*512,y=R()*1024,l=260+R()*700;stroke(c,line(x,y-l/2,x+(R()-.5)*8,y+l/2,5),10+R()*46,pick(m.top),.25+R()*.4,{dry:.55,gap:2,dash:240})}
  for(let i=0;i<170;i++){
    const x=512+R()*512,ph=R()*TAU,am=1+R()*3,pts=[];for(let k=0;k<=12;k++)pts.push([x+Math.sin(k*.5+ph)*am,k/12*1024]);
    stroke(c,pts,1.4+R()*2.6,pick(m.grain),.18+R()*.32,{dry:.75,gap:1.3,dash:300,wob:.2,base:0});
  }
  for(let i=0;i<16;i++)dab(c,X((R()-.5)*.4),Y(.1+R()*.8),100+R()*240,12+R()*30,Math.PI/2+(R()-.5)*.2,m.top[3],.22+R()*.25,.65);
  if(m.aged){
    for(let i=0;i<70;i++)dab(c,X((R()-.5)*.6),Y(R()),60+R()*220,10+R()*46,Math.PI/2+(R()-.5)*.7,pick(['#5a4030','#3d2a1e','#6e553f','#7a6048']),.12+R()*.2,.6);
    for(let i=0;i<34;i++)dab(c,X(.1+(R()-.5)*.16),Y(.36+(R()-.5)*.24),50+R()*150,10+R()*30,Math.PI/2+(R()-.5)*1.1,pick(['#e4d6b6','#d8c6a0','#efe3c8']),.2+R()*.3,.65);
    for(let i=0;i<22;i++)dab(c,X(-.12+(R()-.5)*.12),Y(.2+(R()-.5)*.2),40+R()*120,10+R()*26,Math.PI/2+(R()-.5),'#3a281c',.14+R()*.16,.6);
    for(let i=0;i<26;i++)dab(c,X((R()-.5)*.2),Y(.82+R()*.18),50+R()*120,10+R()*30,Math.PI/2+(R()-.5)*.4,'#33221a',.16+R()*.2,.55);
    for(let i=0;i<46;i++){const x=X((R()-.5)*.5),y=Y(R()),a=R()*TAU,l=20+R()*90;stroke(c,line(x,y,x+Math.cos(a)*l,y+Math.sin(a)*l,3),1.4,R()<.5?'#2f2018':'#e9dcc0',.3+R()*.3,{dry:.5,base:0,wob:.2})}
  }
  // painted edge: worn, darker rim following the outline
  // (the aged Toktogul also gets a dark rim on its sides; the others keep light sides, no dark band at the edge)
  [[X,m.edge,m.edgeW,m.edgeA],...(m.aged?[[XB,'#2a1810',26,.34]]:[])].forEach(([fx,col,w,a])=>{
    for(const s of[-1,1])for(let n=0;n<m.edgeN;n++){
      const pts=[];for(let k=0;k<=44;k++){const t=k/44;pts.push([fx(s*(halfW(m,t,s)-.004-n*.006)),Y(t)])}
      stroke(c,pts,w*(1-n*.15),col,a,{dry:.55,gap:2,dash:150});
    }
  });
  for(let k=0;k<3;k++)dab(c,X(0),Y(1)+8,360,22,0,m.edge,.3,.5);
  // shadow under the bridge, the small round hole
  for(let k=0;k<3;k++)dab(c,X(.004),Y(BRIDGE_T)+13,124,12,0,'#4a3222',.26,.5);
  const hx=X(m.hole[0]),hy=Y(m.hole[1]);
  c.fillStyle='#1a100c';c.beginPath();c.ellipse(hx,hy,6.5,7,0,0,TAU);c.fill();
  c.strokeStyle='#6b4a30';c.globalAlpha=.6;c.lineWidth=1.6;c.beginPath();c.arc(hx,hy,8,.3,2.6);c.stroke();c.globalAlpha=1;
  for(let i=0;i<260;i++){c.globalAlpha=.2+R()*.4;c.fillStyle=R()<.5?m.edge:m.top[3];const s=1+R()*4;c.fillRect(R()*1024,R()*1024,s,s*(.4+R()*.6))}
  c.globalAlpha=1;return cv;
}
function paintNeckTex(m){
  const W=256,H=1024,cv=document.createElement('canvas');cv.width=W;cv.height=H;const c=cv.getContext('2d');seed=m.seed+5;
  const Y=y=>(1-(y-NY0)/(NY1-NY0))*H;
  c.fillStyle=m.neck[0];c.fillRect(0,0,W,H);
  for(let i=0;i<150;i++){const x=R()*W,y=R()*H,l=160+R()*600;stroke(c,line(x,y-l/2,x+(R()-.5)*6,y+l/2,4),4+R()*26,pick(m.neck),.3+R()*.45,{dry:.65,gap:1.9,dash:220})}
  for(let i=0;i<36;i++)dab(c,R()*W,Y(-.3+R()*1.5),120+R()*320,3+R()*10,Math.PI/2,m.neck[3],.3+R()*.35,.8);
  if(m.aged)for(let i=0;i<40;i++)dab(c,R()*128,Y(.1+R()*.9),80+R()*240,8+R()*22,Math.PI/2,pick(['#8a6044','#9c7252','#75503a']),.16+R()*.22,.7);
  // head: darker, with a ragged painted boundary
  const yh=Y(HEAD);c.fillStyle=m.head[0];c.fillRect(0,0,W,yh-6);
  for(let i=0;i<70;i++){const x=R()*W;stroke(c,line(x,-10,x,yh+R()*16,3),8+R()*24,pick(m.head),.5+R()*.4,{dry:.5,gap:2})}
  for(let i=0;i<16;i++)dab(c,R()*W,R()*yh,60+R()*100,3+R()*8,Math.PI/2,m.head[3],.3+R()*.3,.8);
  for(let k=0;k<2;k++)stroke(c,line(0,yh+2,W,yh+2,5),5,'#d9c49c',m.aged?.25:.5,{dry:.5});
  return cv;
}
function paintWood(cols,sd){
  const s=128,cv=document.createElement('canvas');cv.width=cv.height=s;const c=cv.getContext('2d');seed=sd;
  c.fillStyle=cols[0];c.fillRect(0,0,s,s);
  for(let i=0;i<46;i++){const y=R()*s;stroke(c,line(0,y,s,y+(R()-.5)*14,4),3+R()*14,pick(cols),.35+R()*.4,{dry:.6,dash:60})}
  return cv;
}
function paintBrushTex(){
  const s=256,cv=document.createElement('canvas');cv.width=cv.height=s;const c=cv.getContext('2d');seed=45;
  c.fillStyle='#808080';c.fillRect(0,0,s,s);
  for(let i=0;i<140;i++){const x=R()*s,y=R()*s,a=(R()-.5)*.9;const v=Math.floor(R()*255);dab(c,x,y,40+R()*120,6+R()*26,a,`rgb(${v},${v},${v})`,.35+R()*.35,.6)}
  return cv;
}

const I18N={
  en:{h1:'Play any melody<br>on three strings',sub:'Sheets, recordings and photos become komuz tabs',open:'Open the lab',hint:'Drag to turn · tap a string',models:'Komuz model',lang:'Language',skip:'Skip intro next time'},
  ky:{h1:'Каалаган обонду<br>үч кылда ойноңуз',sub:'Ноталар, жазуулар жана сүрөттөр комуз табына айланат',open:'Лабораторияны ачуу',hint:'Буруп көрүңүз · кылды чертиңиз',models:'Комуздун түрү',lang:'Тил',skip:'Кийинки жолу бул бетти өткөрүү'}
};
const FREQ=[329.63,440,246.94];
const openCbs=[];
let inst=null;

function mount(root,opts={}){
  if(inst)unmount();
  if(!root)return;
  root.classList.add('kl-launch');
  root.innerHTML=`
  <div class="kl-stage" aria-hidden="true">
    <canvas class="kl-bg"></canvas><canvas class="kl-still"></canvas><canvas class="kl-gl"></canvas><canvas class="kl-fx"></canvas><div class="kl-grain"></div>
  </div>
  <div class="kl-ui">
    <header class="kl-head">
      <div class="kl-mark">KomuzLab</div>
      <div class="kl-lang" role="group"><button type="button" data-lang="en" aria-pressed="true">EN</button><span aria-hidden="true">·</span><button type="button" data-lang="ky" aria-pressed="false" lang="ky">КЫ</button></div>
    </header>
    <div class="kl-copy">
      <div class="kl-models" role="radiogroup">${MODELS.map((m,i)=>`<button type="button" class="kl-chip" role="radio" data-model="${i}" aria-checked="${i===0}"></button>`).join('')}</div>
      <h1 class="kl-h1"></h1>
      <p class="kl-sub"></p>
      <div class="kl-row"><button class="kl-btn" type="button"></button><span class="kl-hint"></span></div>
      ${typeof opts.onSkip==='function'?`<label class="kl-skip"><input type="checkbox"${opts.skip?' checked':''}><span></span></label>`:''}
    </div>
  </div>`;
  const q=s=>root.querySelector(s), qa=s=>[...root.querySelectorAll(s)];
  const stage=q('.kl-stage'), bg=q('.kl-bg'), fx=q('.kl-fx'), glc=q('.kl-gl'), still=q('.kl-still');
  const abort=new AbortController(), sig={signal:abort.signal};
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const LITE=document.documentElement.classList.contains('lite'),DPR=()=>LITE?1:Math.min(window.devicePixelRatio||1,2);
  const I={alive:true,abort,raf:0,timers:[],dispose:[],ac:null};
  inst=I;I.root=root;
  let lang='en', cur=clamp(opts.model|0,0,MODELS.length-1);

  function setText(){
    const T=I18N[lang];
    q('.kl-h1').innerHTML=T.h1;q('.kl-sub').textContent=T.sub;q('.kl-btn').textContent=T.open;q('.kl-hint').textContent=T.hint;const sk=q('.kl-skip span');if(sk)sk.textContent=T.skip;
    q('.kl-models').setAttribute('aria-label',T.models);q('.kl-lang').setAttribute('aria-label',T.lang);
    qa('.kl-chip').forEach((b,i)=>{b.textContent=MODELS[i].name[lang];b.setAttribute('aria-checked',i===cur);b.tabIndex=i===cur?0:-1});
    qa('.kl-lang button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.lang===lang));
  }
  setText();

  function layout(){
    const W=root.clientWidth||innerWidth,H=root.clientHeight||innerHeight,land=W>H;
    let cy=land?.36:.34,fill=land?.62:.56,Rr=Math.min(W,H)*(land?.25:.29);
    /* the instrument spans cy±fill/2 of the height: keep all of it between the top bar and the copy, 16 px clear of the
       model chips (plus 2% for the idle bob); a short screen makes the komuz smaller rather than overlap the text */
    const cp=root.querySelector('.kl-copy'),hd=root.querySelector('.kl-head');
    if(cp&&H){
      const top=hd?hd.offsetTop+hd.offsetHeight:0, lim=cp.offsetTop-16-H*.02, avail=lim-top;
      if(cy*H+fill*H/2>lim){
        if(avail>=fill*H)cy=(lim-fill*H/2)/H;
        else{fill=Math.max(.2,avail/H);cy=(top+Math.max(avail,0)/2)/H}
      }
      Rr=Math.min(Rr,Math.max(avail,H*.2)*.55);
    }
    return{W,H,land,cy,R:Rr,tilt:lerp(-.32,-1.15,ss(.7,1.6,W/H)),fill};
  }

  /* ───────── painted backdrop ───────── */
  function paintBackdrop(){
    const {W,H,cy:cyf,R:Rr}=layout(), dpr=DPR();
    const cw=Math.ceil(W*1.08), ch=Math.ceil(H*1.08);
    bg.width=Math.round(cw*dpr);bg.height=Math.round(ch*dpr);
    const c=bg.getContext('2d');c.setTransform(dpr,0,0,dpr,0,0);
    seed=11;
    const ox=W*.04, oy=H*.04, cx=ox+W*.5, cy=oy+H*cyf, sy=f=>oy+H*f;
    const far=Math.hypot(Math.max(cx,cw-cx),Math.max(cy,ch-cy))+30;
    const P=(a,r)=>[cx+Math.cos(a)*r,cy+Math.sin(a)*r];

    // felt in shadow: warm umber and smoke
    c.fillStyle='#211915';c.fillRect(0,0,cw,ch);
    for(let i=0;i<150;i++){
      const a=R()*TAU, r0=Rr*(1+R()*3), r1=r0+Rr*(.6+R()*2.2), p=P(a,r0), q2=P(a,r1);
      stroke(c,line(p[0],p[1],q2[0],q2[1],4),18+R()*70,pick(['#30251d','#1a1411','#3b2e25','#141010','#2c2521','#473a30','#35302d','#3a2a24']),.28+R()*.3,{dry:.6,gap:2.4,dash:120,w0:.7,w1:1.5});
    }
    // daylight blooming on the felt
    c.globalCompositeOperation='screen';
    let g=c.createRadialGradient(cx,cy,Rr*.6,cx,cy,Rr*3.8);
    g.addColorStop(0,'rgba(242,226,198,.6)');g.addColorStop(.3,'rgba(216,190,160,.27)');g.addColorStop(.65,'rgba(152,122,100,.09)');g.addColorStop(1,'rgba(0,0,0,0)');
    c.fillStyle=g;c.fillRect(0,0,cw,ch);
    c.globalCompositeOperation='source-over';

    // kochkor muyuz: faint ram's-horn ornament on the felt, in dusty tones
    const horn=(a,r,size,col,al)=>{
      const o=P(a,r),ux=Math.cos(a),uy=Math.sin(a),rx=-uy,ry=ux,M=(lx,ly)=>[o[0]+rx*lx*size+ux*ly*size,o[1]+ry*lx*size+uy*ly*size];
      for(const s of[-1,1]){
        const pts=[M(0,0),M(0,.3)];
        for(let k=0;k<=26;k++){const u=k/26,rr=.45-.3*u,th=Math.PI-u*1.8*Math.PI;pts.push(M(s*(.45+rr*Math.cos(th)),.56+rr*Math.sin(th)))}
        stroke(c,pts,size*.085,col,al,{dry:.6,gap:1.8,dash:size*.8,wob:.4});
      }
      const d=M(0,-.22);dab(c,d[0],d[1],size*.16,size*.1,a,col,al,.5);
    };
    [[2.02,13,.36,0],[3.15,17,.42,.5]].forEach(([rf,n,sz,off])=>{
      for(let i=0;i<n;i++){const a=(i+off)/n*TAU,lit=Math.exp(-(rf-1)*.35);horn(a,Rr*rf,Rr*sz,pick(['#9a6a55','#8c735c','#a5806a','#7d5548']),(.1+.2*lit)*(.6+R()*.4))}
    });

    // uuk: roof poles, wood painted a muted madder red
    const N=W<600?58:76, sockets=[];
    for(let i=0;i<N;i++){
      const a=i/N*TAU+(R()-.5)*.035; sockets.push(a);
      const lit=.72+.28*Math.cos(a-Math.PI*.62)*Math.cos(a-Math.PI*.62), R0=Rr*1.05, segs=6;
      {const p=P(a+.016,R0),q2=P(a+.016,far);stroke(c,line(p[0],p[1],q2[0],q2[1],6),Rr*.03,'#120b09',.5,{dry:.55,w0:.8,w1:far/Rr*.55,dash:140})}
      for(let s=0;s<segs;s++){
        const r0=R0+(far-R0)*Math.pow(s/segs,1.7), r1=R0+(far-R0)*Math.pow((s+1)/segs,1.7)+6, rm=(r0+r1)/2;
        const fall=Math.exp(-(rm-Rr)/(Rr*1.75)), p=P(a,r0), q2=P(a,r1);
        stroke(c,line(p[0],p[1],q2[0],q2[1],4),Rr*.026*(.75+r0/Rr*.5),mix('#6e2f27','#b9694f',fall),(.26+.62*fall)*lit,{dry:.4+.35*(1-fall),w0:1,w1:r1/r0,dash:90+rm*.3,wob:.5});
        if(fall>.3){const p2=P(a-.006,r0),q3=P(a-.006,r1);stroke(c,line(p2[0],p2[1],q3[0],q3[1],3),Rr*.007,'#d79a76',(fall-.3)*.8*lit,{dry:.7,dash:60,base:0})}
      }
    }

    // shafts of light
    c.globalCompositeOperation='screen';
    [[Math.PI*.66,.2,4.6],[Math.PI*.4,.16,4.2],[Math.PI*.54,.11,5.2],[Math.PI*.82,.09,3.6],[Math.PI*.27,.08,3.4]].forEach(([a,spr,len])=>{
      for(let k=0;k<5;k++){
        const aa=a+(R()-.5)*spr, p=P(aa,Rr*(.35+R()*.3)), q2=P(aa+(R()-.5)*.05,Rr*(len*(.7+R()*.3)));
        stroke(c,line(p[0],p[1],q2[0],q2[1],5),Rr*(.2+R()*.3),'#f4e7cc',.05,{dry:.5,gap:3.2,w0:.5,w1:2.4,dash:260,wob:0,base:.35});
      }
    });
    c.globalCompositeOperation='source-over';

    // tunduk: disc of warm cream daylight
    g=c.createRadialGradient(cx-Rr*.15,cy-Rr*.2,Rr*.1,cx,cy,Rr);
    g.addColorStop(0,'#fdf7e8');g.addColorStop(.7,'#f0e4ca');g.addColorStop(1,'#dccaa9');
    c.fillStyle=g;c.beginPath();c.arc(cx,cy,Rr,0,TAU);c.fill();
    c.save();c.beginPath();c.arc(cx,cy,Rr,0,TAU);c.clip();
    for(let i=0;i<70;i++){const a=R()*TAU,r=Math.sqrt(R())*Rr;dab(c,cx+Math.cos(a)*r,cy+Math.sin(a)*r,Rr*(.15+R()*.5),Rr*(.04+R()*.14),R()*TAU,pick(['#ffffff','#fff8e8','#e8dcc0','#d3c3a4','#f7eed8']),.22+R()*.25,.5)}
    // crossed bent slats, red wood seen against the light
    const band=(phi,offs)=>{
      const dx=Math.cos(phi),dy=Math.sin(phi),px=-dy,py=dx;
      offs.forEach(o=>{
        const L=Math.sqrt(Math.max(0,1-o*o))*Rr*1.02, bow=o*Rr*.5, pts=[];
        for(let k=0;k<=24;k++){const t=k/24*2-1, b=(1-t*t)*bow; pts.push([cx+dx*t*L+px*(o*Rr+b),cy+dy*t*L+py*(o*Rr+b)])}
        stroke(c,pts,Rr*.062,'#4c211b',.88,{dry:.3,dash:Rr});
        stroke(c,pts.map(p=>[p[0]-px*Rr*.012,p[1]-py*Rr*.012]),Rr*.02,'#2c120f',.5,{dry:.6,dash:Rr*.6});
        stroke(c,pts.map(p=>[p[0]+px*Rr*.016,p[1]+py*Rr*.016]),Rr*.013,'#a2513f',.7,{dry:.6,dash:Rr*.5});
      });
    };
    band(.42,[-.17,0,.17]);band(.42+Math.PI/2,[-.17,0,.17]);
    c.restore();
    // the ring itself
    const ring=(r,m=90)=>Array.from({length:m+1},(_,k)=>P(k/m*TAU+.3,r));
    stroke(c,ring(Rr*1.0),Rr*.15,'#6e2f27',.96,{dry:.15,dash:Rr*2});
    stroke(c,ring(Rr*1.035),Rr*.06,'#8a3b2e',.75,{dry:.6,dash:Rr*.8});
    stroke(c,ring(Rr*.99),Rr*.04,'#55231d',.5,{dry:.7,dash:Rr*.6});
    stroke(c,ring(Rr*.955),Rr*.032,'#c9845f',.7,{dry:.7,dash:Rr*.5});
    stroke(c,ring(Rr*1.075),Rr*.014,'#170c0a',.85,{dry:.4,dash:Rr});
    stroke(c,ring(Rr*.925),Rr*.01,'#22100d',.7,{dry:.5,dash:Rr*.6});
    sockets.forEach(a=>{const p=P(a,Rr*.97),q2=P(a,Rr*1.06);stroke(c,line(p[0],p[1],q2[0],q2[1],3),Rr*.02,'#1b0e0b',.72,{dry:.3})});
    c.globalCompositeOperation='screen';
    g=c.createRadialGradient(cx,cy,Rr*.5,cx,cy,Rr*1.5);
    g.addColorStop(0,'rgba(255,244,220,.2)');g.addColorStop(.6,'rgba(250,232,202,.15)');g.addColorStop(1,'rgba(0,0,0,0)');
    c.fillStyle=g;c.fillRect(0,0,cw,ch);
    c.globalCompositeOperation='source-over';

    // chips of paint
    for(let i=0;i<70;i++){
      const a=R()*TAU, r=Rr*(1.5+R()*3.2), p=P(a,r);
      dab(c,p[0],p[1],20+R()*110,10+R()*46,a+Math.PI/2+(R()-.5)*1.2,pick(['#130d0b','#1c1411','#2d211b','#0e0a08','#3b2a22','#3d1c17']),.45+R()*.4,.3);
    }
    for(let i=0;i<16;i++){
      const a=Math.PI*(.15+R()*.7), r=Rr*(1.25+R()*1.6), p=P(a,r);
      dab(c,p[0],p[1],14+R()*50,6+R()*22,a+(R()-.5),pick(['#e9dcc2','#cdbb9d','#b38a72','#f4ead6','#a2513f']),.25+R()*.4,.55);
    }
    // ochre ribbon tied to the rim
    {
      const A=P(Math.PI*.78,Rr*1.02), B=[A[0]-Rr*.7,A[1]+Rr*.25], C=[A[0]-Rr*.9,A[1]+Rr*1.25], D=[A[0]-Rr*2.2,A[1]+Rr*1.05], L=[],Rt=[];
      for(let k=0;k<=70;k++){
        const t=k/70,u=1-t, x=u*u*u*A[0]+3*u*u*t*B[0]+3*u*t*t*C[0]+t*t*t*D[0], y=u*u*u*A[1]+3*u*u*t*B[1]+3*u*t*t*C[1]+t*t*t*D[1];
        const tx=3*u*u*(B[0]-A[0])+6*u*t*(C[0]-B[0])+3*t*t*(D[0]-C[0]), ty=3*u*u*(B[1]-A[1])+6*u*t*(C[1]-B[1])+3*t*t*(D[1]-C[1]), l=Math.hypot(tx,ty)||1;
        const w=(.6+Rr*.022*Math.pow(Math.sin(Math.PI*t),.5)*(.55+.45*Math.sin(t*11+1)));
        L.push([x-ty/l*w,y+tx/l*w]);Rt.push([x+ty/l*w,y-tx/l*w]);
      }
      c.fillStyle='#c9762c';c.globalAlpha=.92;c.beginPath();L.forEach((p,i)=>i?c.lineTo(p[0],p[1]):c.moveTo(p[0],p[1]));Rt.reverse().forEach(p=>c.lineTo(p[0],p[1]));c.fill();
      c.globalAlpha=1;stroke(c,L,1.6,'#e9a45c',.5,{dry:.7,dash:40});
    }
    // darker ground under the text
    g=c.createLinearGradient(0,sy(.5),0,sy(.84));
    g.addColorStop(0,'rgba(18,12,10,0)');g.addColorStop(1,'rgba(18,12,10,.9)');
    c.fillStyle=g;c.fillRect(0,sy(.5),cw,ch);
    for(let i=0;i<46;i++){
      const y=sy(.6+Math.pow(R(),.8)*.48), x=R()*cw;
      dab(c,x,y,cw*(.2+R()*.5),24+R()*80,(R()-.5)*.35,pick(['#120c0a','#0e0908','#18110e','#1e1512']),.4+R()*.35,.45);
    }
    for(let i=0;i<10;i++)dab(c,R()*cw,sy(.6+R()*.4),30+R()*90,8+R()*26,(R()-.5)*.8,pick(['#34261f','#2b1f19','#3f2a24','#42201a']),.3+R()*.25,.6);
    for(let i=0;i<(W<600?220:420);i++){
      const x=R()*cw,y=R()*ch,d=Math.hypot(x-cx,y-cy)/Rr, light=R()<.55, s=.6+R()*R()*4.5;
      if(d<1.05)continue;
      c.save();c.translate(x,y);c.rotate(R()*TAU);
      c.globalAlpha=light?(.15+R()*.55)*Math.exp(-d*.28):.4+R()*.4;
      c.fillStyle=light?pick(['#f1e5cd','#fff7e6','#cfbd9f','#c98a6c']):pick(['#0e0908','#19110e']);
      c.fillRect(-s/2,-s*(.3+R()*.5)/2,s,s*(.3+R()*.5));c.restore();
    }
    g=c.createRadialGradient(cx,cy,Rr*1.6,cx,cy,far);
    g.addColorStop(0,'rgba(11,7,6,0)');g.addColorStop(1,'rgba(11,7,6,.72)');
    c.fillStyle=g;c.fillRect(0,0,cw,ch);
  }
  function makeGrain(){
    const s=220,cv=document.createElement('canvas');cv.width=cv.height=s;const c=cv.getContext('2d'),im=c.createImageData(s,s);
    seed=3;
    for(let i=0;i<s*s;i++){const v=128+(R()-.5)*86+(R()<.012?(R()-.5)*160:0);im.data[i*4]=v;im.data[i*4+1]=v;im.data[i*4+2]=v;im.data[i*4+3]=255}
    c.putImageData(im,0,0);
    for(let i=0;i<70;i++){c.globalAlpha=.05+R()*.08;c.fillStyle=R()<.5?'#fff':'#000';R()<.5?c.fillRect(0,Math.floor(R()*s),s,1):c.fillRect(Math.floor(R()*s),0,1,s)}
    q('.kl-grain').style.backgroundImage=`url(${cv.toDataURL()})`;
  }

  /* ───────── audio: Karplus-Strong gut string ───────── */
  /* the app's AudioContext when it lends one (opts.ac): then only our filter chain is ours, and unmount disconnects it
     instead of closing the context */
  let chain=null,lpF=null;const bufs={};
  function initAudio(){
    if(I.ac){if(I.ac.state==='suspended')I.ac.resume();return}
    try{
      let ac=null;
      if(typeof opts.ac==='function'){ac=opts.ac();I.ownAc=false}
      else{const AC=window.AudioContext||window.webkitAudioContext;if(AC){ac=new AC();I.ownAc=true}}
      if(!ac)return;I.ac=ac;
      lpF=ac.createBiquadFilter();lpF.type='lowpass';lpF.frequency.value=MODELS[cur].tone;
      const bodyEq=ac.createBiquadFilter();bodyEq.type='peaking';bodyEq.frequency.value=290;bodyEq.Q.value=1.2;bodyEq.gain.value=6;
      const out=ac.createGain();out.gain.value=.55;
      lpF.connect(bodyEq);bodyEq.connect(out);out.connect(ac.destination);chain=lpF;
      I.out=out;
    }catch(e){I.ac=null}
  }
  function ksBuffer(f){
    if(bufs[f])return bufs[f];
    const ac=I.ac,sr=ac.sampleRate,len=Math.floor(sr*2.6),N=Math.round(sr/f),b=ac.createBuffer(1,len,sr),d=b.getChannelData(0);
    let prev=0;for(let i=0;i<=N;i++){prev=prev*.6+(Math.random()*2-1)*.4;d[i]=prev}
    for(let i=N+1;i<len;i++)d[i]=.9968*.5*(d[i-N]+d[i-N-1]);
    let mx=0;for(let i=0;i<len;i++)mx=Math.max(mx,Math.abs(d[i]));
    for(let i=0;i<len;i++)d[i]=d[i]/mx*Math.min(1,i/40);
    return bufs[f]=b;
  }
  function playString(i,strum){
    if(typeof opts.play==='function'){opts.play(i,!!strum);return}
    initAudio();if(!I.ac||!chain)return;
    try{const s=I.ac.createBufferSource();s.buffer=ksBuffer(FREQ[i]);const g=I.ac.createGain();g.gain.value=.8+Math.random()*.2;s.connect(g);g.connect(chain);s.start();if(typeof opts.track==='function')opts.track(s,g)}catch(e){}
  }

  /* ───────── dust motes and paint flecks ───────── */
  const fc=fx.getContext('2d');let motes=[],flecks=[];
  function sizeFx(){
    const {W,H}=layout(),d=DPR();fx.width=Math.round(W*d);fx.height=Math.round(H*d);
    seed=57;motes=Array.from({length:W<600?46:90},()=>({x:R()*W,y:R()*H,r:R()<.14?3+R()*4:.5+R()*1.5,vy:3+R()*9,ph:R()*TAU,a:.25+R()*.6}));
  }
  function puff(x,y,n=16){
    for(let i=0;i<n;i++){const a=Math.random()*TAU,s=40+Math.random()*170,r=Math.random();flecks.push({x,y,vx:Math.cos(a)*s,vy:Math.sin(a)*s-50,rot:Math.random()*TAU,vr:(Math.random()-.5)*10,w:2+Math.random()*5,h:1+Math.random()*2.5,life:1,d:.9+Math.random()*.9,col:r<.16?'#d98a3a':r<.34?'#a2513f':r<.66?'#fff6df':'#e6d7b4'})}
  }
  function drawFx(t,dt,px,py){
    const {W,H,cy,R:Rr}=layout(),d=DPR();
    fc.setTransform(d,0,0,d,0,0);fc.clearRect(0,0,W,H);
    const cx=W/2,cyp=H*cy;
    for(const m of motes){
      if(!reduced){m.y+=m.vy*dt;m.x+=Math.sin(t*.4+m.ph)*4*dt;if(m.y>H+8){m.y=-8;m.x=Math.random()*W}}
      const dist=Math.hypot(m.x-cx,m.y-cyp)/Rr, lit=Math.exp(-Math.max(0,dist-.8)*.55), tw=reduced?1:.65+.35*Math.sin(t*1.3+m.ph*3);
      fc.globalAlpha=m.a*lit*tw*(m.r>3?.12:.85);fc.fillStyle='#fff3d6';
      fc.beginPath();fc.arc(m.x+px*-6*m.r,m.y+py*-4*m.r,m.r,0,TAU);fc.fill();
    }
    for(let i=flecks.length-1;i>=0;i--){
      const f=flecks[i];f.life-=dt*f.d;if(f.life<=0){flecks.splice(i,1);continue}
      f.vx*=Math.exp(-2.4*dt);f.vy=f.vy*Math.exp(-2.4*dt)+70*dt;f.x+=f.vx*dt;f.y+=f.vy*dt;f.rot+=f.vr*dt;
      fc.save();fc.translate(f.x,f.y);fc.rotate(f.rot);fc.globalAlpha=Math.min(1,f.life*1.6);fc.fillStyle=f.col;fc.fillRect(-f.w/2,-f.h/2,f.w,f.h);fc.restore();
    }
    fc.globalAlpha=1;
  }

  /* ───────── interaction ───────── */
  const S={ry:.25,rx:0,vy:0,drag:null,relT:-10,px:0,py:0,tpx:0,tpy:0};
  let onTap=()=>{}, onHover=()=>false, showModel=()=>{}, pluckAll=()=>{[2,0,1].forEach((i,k)=>I.timers.push(setTimeout(()=>I.alive&&playString(i,true),k*160)));const L=layout();puff(L.W/2,L.H*L.cy,16)};
  const local=e=>{const r=root.getBoundingClientRect();return[e.clientX-r.left,e.clientY-r.top]};
  stage.addEventListener('pointerdown',e=>{
    try{stage.setPointerCapture(e.pointerId)}catch(_){}
    S.drag={x:e.clientX,y:e.clientY,t:performance.now(),moved:0};S.vy=0;stage.style.cursor='grabbing';initAudio();
  },sig);
  stage.addEventListener('pointermove',e=>{
    const [lx,ly]=local(e),L=layout();
    if(e.pointerType==='mouse'&&!reduced){S.tpx=lx/L.W*2-1;S.tpy=ly/L.H*2-1}
    const d=S.drag;
    if(d){
      const dx=e.clientX-d.x,dy=e.clientY-d.y;d.x=e.clientX;d.y=e.clientY;d.moved+=Math.abs(dx)+Math.abs(dy);
      if(d.moved>6){S.ry+=dx*.008;S.rx=clamp(S.rx+dy*.005,-.75,.75);S.vy=lerp(S.vy,dx*.008*60,.5)}
    }else if(e.pointerType==='mouse')stage.style.cursor=onHover(lx,ly)?'pointer':'grab';
  },sig);
  const endDrag=e=>{
    const d=S.drag;if(!d)return;S.drag=null;S.relT=performance.now()/1000;stage.style.cursor='grab';
    if(e.type==='pointerup'&&d.moved<8&&performance.now()-d.t<500){S.vy=0;const [lx,ly]=local(e);onTap(lx,ly,e.pointerType)}
  };
  stage.addEventListener('pointerup',endDrag,sig);stage.addEventListener('pointercancel',endDrag,sig);
  if(!reduced)window.addEventListener('deviceorientation',e=>{
    if(e.gamma==null||matchMedia('(pointer:fine)').matches)return;
    S.tpx=clamp(e.gamma/28,-1,1);S.tpy=clamp((e.beta-45)/28,-1,1);
  },sig);
  qa('.kl-lang button').forEach(b=>b.addEventListener('click',()=>{lang=b.dataset.lang;setText();if(I.relayout)I.relayout()},sig));
  q('.kl-skip input')?.addEventListener('change',e=>{if(typeof opts.onSkip==='function')opts.onSkip(e.target.checked)},sig);
  const chips=qa('.kl-chip');
  function setModel(i){
    i=(i+MODELS.length)%MODELS.length;if(i===cur)return;
    cur=i;chips.forEach((b,k)=>{b.setAttribute('aria-checked',k===i);b.tabIndex=k===i?0:-1});
    if(lpF)lpF.frequency.value=MODELS[i].tone;
    showModel(i);
  }
  chips.forEach((b,i)=>{
    b.addEventListener('click',()=>setModel(i),sig);
    b.addEventListener('keydown',e=>{const d=e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0;if(d){e.preventDefault();setModel(cur+d);chips[cur].focus()}},sig);
  });
  /* Open the lab: the strum starts, then the open callbacks run 450 ms later (a tracked timer, so unmount clears it), long
     enough for all three strings to sound; the app lets them ring out. With reduced motion it opens at once. */
  const fireOpen=()=>openCbs.forEach(cb=>{try{cb()}catch(e){console.error(e)}});
  q('.kl-btn').addEventListener('click',e=>{
    if(I.opening)return;I.opening=true;e.currentTarget.setAttribute('aria-disabled','true');
    initAudio();pluckAll();
    if(reduced)fireOpen();else I.timers.push(setTimeout(()=>{if(I.alive)fireOpen()},450));
  },sig);

  /* ───────── fallback: a still painted komuz ───────── */
  function drawStill(){
    const {W,H,cy,tilt,fill}=layout(),d=DPR(),m=MODELS[cur];still.style.display='block';still.width=Math.round(W*d);still.height=Math.round(H*d);
    const c=still.getContext('2d');c.setTransform(d,0,0,d,0,0);seed=71;
    const vert=3.3*Math.cos(tilt)+.7*Math.sin(-tilt), hor=3.3*Math.sin(-tilt)+.7*Math.cos(tilt), sc=Math.min(H*fill/vert,W*.86/hor), G=1/sc;
    c.translate(W/2,H*cy);c.rotate(-tilt);c.scale(sc,-sc);c.lineJoin='round';
    const shape=(fn,y0,y1)=>{c.beginPath();for(let i=0;i<=120;i++){const y=lerp(y0,y1,i/120);c.lineTo(fn(y,1),y)}for(let i=120;i>=0;i--){const y=lerp(y0,y1,i/120);c.lineTo(-fn(y,-1),y)}c.closePath()};
    const nk=y=>neckRing(m,y).wL, bd=(y,s)=>halfW(m,(y-Y0)/BL,s);
    shape(nk,NY0,NY1);c.strokeStyle='#120d0a';c.lineWidth=.03;c.stroke();c.fillStyle=m.neck[0];c.fill();
    c.save();shape(nk,NY0,NY1);c.clip();
    for(let i=0;i<70;i++){const x=(R()-.5)*.18,y=NY0+R()*2;stroke(c,line(x,y,x,y+.2+R()*.6,3),G*(3+R()*10),pick(m.neck),.4+R()*.4,{dry:.6,gap:G*1.8,dash:.3,wob:0})}
    c.fillStyle=m.head[0];c.globalAlpha=.85;c.fillRect(-.2,HEAD,.4,.5);c.globalAlpha=1;c.restore();
    shape(bd,Y0,Y0+BL);c.strokeStyle='#120d0a';c.lineWidth=.03;c.stroke();c.fillStyle=m.top[0];c.fill();
    c.save();shape(bd,Y0,Y0+BL);c.clip();
    for(let i=0;i<150;i++){const x=(R()-.5)*.64,y=Y0+R()*BL;stroke(c,line(x,y,x,y+.1+R()*.5,3),G*(2+R()*12),pick(m.top.concat(m.grain)),.35+R()*.4,{dry:.6,gap:G*1.8,dash:.3,wob:0})}
    for(const s of[-1,1]){const pts=[];for(let k=0;k<=40;k++){const t=k/40;pts.push([s*(halfW(m,t,s)-.01),Y0+BL*t])}stroke(c,pts,G*m.edgeW*.5,m.edge,m.edgeA+.1,{dry:.5,gap:G*2,dash:.2,wob:0})}
    c.restore();
    const yb=Y0+BL*BRIDGE_T;
    c.fillStyle='#1a100c';c.beginPath();c.arc(m.hole[0],Y0+BL*m.hole[1],.009,0,TAU);c.fill();
    c.fillStyle=m.bridge[0];c.strokeStyle='#120d0a';c.lineWidth=.008;c.beginPath();c.rect(-.065,yb-.012,.13,.024);c.fill();c.stroke();
    c.strokeStyle='#f1e6cb';c.lineWidth=G*1.3;
    [-1,0,1].forEach(k=>{c.beginPath();c.moveTo(k*.006,Y0+.02);c.lineTo(k*.036,yb);c.lineTo(k*.022,HEAD);c.lineTo(k*.01,HEAD+.1+(k+1)*.09);c.stroke()});
    c.fillStyle=m.peg[0];c.strokeStyle='#120d0a';c.lineWidth=.01;
    [0,1,2].forEach(k=>{const y=PEG_Y[k],s=m.pegs==='sides'?(k%2?1:-1):-1;c.beginPath();c.rect(s>0?.03:-.15,y-.012,.12,.024);c.fill();c.stroke();c.beginPath();c.rect(s*.15-.014,y-.04,.028,.08);c.fill();c.stroke()});
    still.classList.add('kl-on');
  }

  /* ───────── three.js scene ───────── */
  async function start3D(){
    let THREE;
    try{THREE=await import('https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js')}catch(e){return false}
    if(!I.alive)return false;
    let renderer;
    try{renderer=new THREE.WebGLRenderer({canvas:glc,alpha:true,antialias:!LITE,powerPreference:'high-performance'})}catch(e){return false}
    if(!renderer.getContext()){try{renderer.dispose()}catch(e){}return false}
    /* a throw while building the scene must not leave a live WebGL context behind */
    try{return build3D(THREE,renderer)}catch(e){console.warn('KomuzLab launch: 3D scene failed',e);try{renderer.dispose();renderer.forceContextLoss()}catch(_){}return false}
  }
  function build3D(THREE,renderer){
    renderer.setClearColor(0x000000,0);
    const scene=new THREE.Scene(), camera=new THREE.PerspectiveCamera(32,1,.1,60);
    const rig=new THREE.Group(), tiltG=new THREE.Group();rig.add(tiltG);scene.add(rig);
    const texs=[];
    const tex=(cv,rep)=>{const t=new THREE.CanvasTexture(cv);t.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());if(rep)t.wrapS=t.wrapT=THREE.RepeatWrapping;texs.push(t);return t};
    const brushTex=tex(paintBrushTex(),true);

    const toonVS=`varying vec2 vUv;varying vec3 vN;varying vec3 vV;varying vec3 vP;
      void main(){vUv=uv;vP=position;vec4 mv=modelViewMatrix*vec4(position,1.);vN=normalMatrix*normal;vV=-mv.xyz;gl_Position=projectionMatrix*mv;}`;
    /* lift (the body material only) marks the soundboard, the right half of its planar UVs: there the shadow band stays
       light and soft and the brush noise is finer and weaker, so a board turned away from the light reads as pale wood
       with painted shading, never as big dark islands */
    const toonFS=`uniform sampler2D map;uniform sampler2D brush;uniform float lift;varying vec2 vUv;varying vec3 vN;varying vec3 vV;varying vec3 vP;
      void main(){
        vec3 n=normalize(vN);if(!gl_FrontFacing)n=-n;
        vec3 v=normalize(vV);
        vec3 alb=texture2D(map,vUv).rgb;
        float top=lift>1.5?1.:lift*step(.5,vUv.x); // lift 2: the whole piece keeps the light, soft shading (no dark band on the far side)
        float bn=(texture2D(brush,vP.xy*mix(vec2(1.9,1.1),vec2(6.,3.6),top)+vP.z*.7).r-.5)*mix(1.,.45,top);
        float ndl=dot(n,normalize(vec3(-.42,.55,.72)))+bn*.42;
        float band=smoothstep(mix(-.16,-.5,top),mix(-.02,.12,top),ndl)*.45+smoothstep(.36,.47,ndl)*.55;
        vec3 col=alb*mix(mix(vec3(.3,.2,.21),vec3(.68,.6,.54),top),vec3(1.08,1.01,.9),band);
        float fr=1.-max(dot(n,v),0.);
        float rim=smoothstep(.58,.72,fr+.3*n.y+bn*.22-.08);
        col+=rim*vec3(1.,.84,.62)*.42;
        col*=mix(1.,mix(.42,.8,top),smoothstep(.62,.92,fr+bn*.15)*(1.-rim));
        float l=dot(col,vec3(.3,.59,.11));
        col=mix(col,l*vec3(1.07,.96,.84),.16);
        gl_FragColor=vec4(col,1.);
      }`;
    const mats=[];
    const toon=(map,lift=0)=>{const m=new THREE.ShaderMaterial({uniforms:{map:{value:map},brush:{value:brushTex},lift:{value:lift}},vertexShader:toonVS,fragmentShader:toonFS});mats.push(m);return m};
    const ink=th=>{const m=new THREE.ShaderMaterial({side:THREE.BackSide,uniforms:{th:{value:th}},
      vertexShader:`uniform float th;void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position+normal*th,1.);}`,
      fragmentShader:`void main(){gl_FragColor=vec4(.075,.045,.036,1.);}`});mats.push(m);return m};
    const inkBig=ink(.0085), inkSmall=ink(.0045);
    const Yv=new THREE.Vector3(0,1,0);

    /* loft a closed tube of super-elliptic rings; flat front, rounder back */
    function loft(NYn,NR,fn,planar,capA,capB){
      const pos=[],uv=[],idx=[],rows=[];
      for(let i=0;i<=NYn;i++){
        const r=fn(i/NYn);rows.push(r);
        for(let j=0;j<=NR;j++){
          const th=j/NR*TAU,c=Math.cos(th),s=Math.sin(th);
          const x=(c>=0?r.wR:r.wL)*sp(c,2/r.nx), z=s>=0?r.zf*sp(s,2/r.nf):r.zb*sp(s,2/r.nb);
          pos.push(x,r.y,r.zo+z);
          uv.push(planar?(s>=0?768+800*x:256+800*x)/1024:j/NR,r.v);
        }
      }
      for(let i=0;i<NYn;i++)for(let j=0;j<NR;j++){const a=i*(NR+1)+j,b=a+1,d=a+NR+1,c2=d+1;idx.push(a,d,b,b,d,c2)}
      const cap=(i,up)=>{
        const r=rows[i],base=pos.length/3,o=i*(NR+1);
        for(let j=0;j<=NR;j++){pos.push(pos[(o+j)*3],pos[(o+j)*3+1],pos[(o+j)*3+2]);uv.push(uv[(o+j)*2],uv[(o+j)*2+1])}
        pos.push(0,r.y,r.zo+(r.zf-r.zb)/2);uv.push(planar?.25:.5,r.v);const cI=base+NR+1;
        for(let j=0;j<NR;j++)up?idx.push(cI,base+j+1,base+j):idx.push(cI,base+j,base+j+1);
      };
      if(capA)cap(0,false);if(capB)cap(NYn,true);
      const g=new THREE.BufferGeometry();
      g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(idx);g.computeVertexNormals();
      return g;
    }

    function buildModel(m){
      const g=new THREE.Group();g.visible=false;tiltG.add(g);
      const add=(geo,mat,parent=g,inkM=inkSmall)=>{const me=new THREE.Mesh(geo,mat);parent.add(me);me.add(new THREE.Mesh(geo,inkM));return me};
      const bodyMat=toon(tex(paintBodyTex(m)),2), neckMat=toon(tex(paintNeckTex(m)),2);
      const pegMat=toon(tex(paintWood(m.peg,m.seed+1),true)), brMat=toon(tex(paintWood(m.bridge,m.seed+2),true));
      const body=add(loft(96,56,tt=>bodyRing(m,Math.pow(tt,1.6)),true,false,true),bodyMat,g,inkBig);
      const neck=add(loft(72,28,tt=>neckRing(m,lerp(NY0,NY1,1-Math.pow(1-tt,1.5))),false,true,true),neckMat,g,inkBig);
      const top=.012, yb=Y0+BL*BRIDGE_T;
      // bridge and nut
      const bridge=add(new THREE.BoxGeometry(.13,.022,.034),brMat);bridge.position.set(.004,yb,top+.015);bridge.rotation.z=m.aged?.05:0;
      const nr=neckRing(m,HEAD);
      const nut=add(new THREE.BoxGeometry(nr.wL*1.9,.016,.014),m.tail==='piece'?pegMat:brMat);nut.position.set(0,HEAD,nr.zf+.004);
      // tail
      let anchors;
      const gut=new THREE.MeshBasicMaterial({color:0xd9ccb0});mats.push(gut);
      const thin=(a,b,r,mat)=>{const d=new THREE.Vector3().subVectors(b,a),len=d.length(),me=new THREE.Mesh(new THREE.CylinderGeometry(r,r,len,5,1,true),mat);me.position.copy(a).addScaledVector(d,.5);me.quaternion.setFromUnitVectors(Yv,d.normalize());g.add(me);return me};
      if(m.tail==='leather'){
        // a black leather strap over the bottom of the body: the strings are tied to its top end
        const lea=toon(tex(paintWood(['#1a1412','#241c18','#120e0c','#2c221d'],7),true));
        const st=add(new THREE.BoxGeometry(.05,.15,.008),lea);st.position.set(0,Y0+.07,top+.002);
        const wr=add(new THREE.BoxGeometry(.044,.016,.05),lea);wr.position.set(0,Y0-.002,-.012);
        anchors=[-1,0,1].map(k=>new THREE.Vector3(k*.01,Y0+.14,top+.008));
      }else if(m.tail==='knot'){
        const kn=add(new THREE.SphereGeometry(.017,10,8),toon(tex(paintWood(['#d8ccb0','#efe6cf','#b9ab8c','#c9bb9c'],9),true)));kn.position.set(0,Y0-.006,.006);kn.scale.set(1.2,1,.9);
        thin(new THREE.Vector3(0,Y0-.01,.004),new THREE.Vector3(-.05,Y0-.075,-.004),.004,gut);
        thin(new THREE.Vector3(0,Y0-.01,.004),new THREE.Vector3(-.012,Y0-.09,.002),.004,gut);
        thin(new THREE.Vector3(-.05,Y0-.075,-.004),new THREE.Vector3(-.072,Y0-.06,-.004),.004,gut);
        anchors=[-1,0,1].map(k=>new THREE.Vector3(k*.004,Y0+.006,.014));
      }else if(m.tail==='button'){
        const bt=add(new THREE.SphereGeometry(.026,12,10),pegMat);bt.position.set(0,Y0-.012,-.016);bt.scale.set(1,1.1,.85);
        thin(new THREE.Vector3(-.012,Y0+.01,.014),new THREE.Vector3(.012,Y0+.01,.014),.005,gut);
        anchors=[-1,0,1].map(k=>new THREE.Vector3(k*.005,Y0+.008,.015));
      }else{
        const tp=add(new THREE.BoxGeometry(.062,.12,.02),pegMat);tp.position.set(0,Y0+.095,top+.006);
        anchors=[-1,0,1].map(k=>{const p=add(new THREE.SphereGeometry(.0085,8,6),brMat);p.position.set(k*.019,Y0+.125,top+.02);return new THREE.Vector3(k*.019,Y0+.125,top+.024)});
      }
      // pegs: a shaft with a flat T-head
      const pegEnds=[0,1,2].map(k=>{
        const y=PEG_Y[k],r=neckRing(m,y);let p,dir,bar,len=.105;
        if(m.pegs==='top'){p=new THREE.Vector3(-.012,y,r.zo+r.zf-.004);dir=new THREE.Vector3(-.42,0,1).normalize();bar='z';len=.1}
        else if(m.pegs==='sides'){const s=k%2?1:-1;p=new THREE.Vector3(s*(r.wL-.006),y,r.zo-.028);dir=new THREE.Vector3(s,0,.12).normalize();bar='x'}
        else{p=new THREE.Vector3(-(r.wL-.006),y,r.zo-.03);dir=new THREE.Vector3(-1,0,.1).normalize();bar='x';len=.055} // short ears
        const G=new THREE.Group();G.position.copy(p);G.quaternion.setFromUnitVectors(Yv,dir);g.add(G);
        const sh=add(new THREE.CylinderGeometry(.011,.014,len,8),pegMat,G);sh.position.y=len/2;
        const hd=add(bar==='x'?(m.pegs==='left'?new THREE.BoxGeometry(.05,.02,.024):new THREE.BoxGeometry(.082,.024,.03)):new THREE.BoxGeometry(.03,.024,.082),pegMat,G);hd.position.y=len;
        return m.pegs==='top'?p.clone().addScaledVector(dir,.03):new THREE.Vector3((k-1)*.012,y,r.zo+r.zf+.003);
      });
      // strings: gut with an ink edge so they read on pale wood and on the dark neck
      const strVS=`uniform float amp;uniform float time;uniform float th;varying float vE;
        void main(){vec3 p=position+normal*th;float e=sin(3.14159*uv.y);vE=e*amp;p.x+=amp*e*(sin(time*92.)+.35*sin(time*61.+uv.y*9.42));gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`;
      const strings=[],hit=[],hitMat=new THREE.MeshBasicMaterial({visible:false});mats.push(hitMat);
      [-1,0,1].forEach((k,i)=>{
        const A=new THREE.Vector3(.004+k*.036,yb,top+.034), B=new THREE.Vector3(k*.022,HEAD,nr.zf+.013);
        const U={amp:{value:0},time:{value:0}};
        const core=new THREE.ShaderMaterial({uniforms:{...U,th:{value:0}},vertexShader:strVS,fragmentShader:`varying float vE;void main(){gl_FragColor=vec4(mix(vec3(.95,.89,.75),vec3(1.,.98,.9),clamp(vE*60.,0.,1.)),1.);}`});
        const edge=new THREE.ShaderMaterial({side:THREE.BackSide,uniforms:{...U,th:{value:.0032}},vertexShader:strVS,fragmentShader:`void main(){gl_FragColor=vec4(.2,.13,.1,1.);}`});
        mats.push(core,edge);
        const seg=(a,b,hs,stat)=>{
          const d=new THREE.Vector3().subVectors(b,a),len=d.length(),geo=new THREE.CylinderGeometry(.0042,.0042,len,5,hs,true);
          [stat?gut:core,edge].forEach(mt=>{if(stat&&mt===edge)return;const me=new THREE.Mesh(geo,mt);me.position.copy(a).addScaledVector(d,.5);me.quaternion.setFromUnitVectors(Yv,d.clone().normalize());g.add(me)});
        };
        seg(A,B,30,false);seg(anchors[i],A,1,true);seg(B,pegEnds[i],1,true);
        const d=new THREE.Vector3().subVectors(B,A),hb=new THREE.Mesh(new THREE.BoxGeometry(.05,d.length(),.06),hitMat);
        hb.position.copy(A).addScaledVector(d,.5);hb.quaternion.setFromUnitVectors(Yv,d.clone().normalize());hb.userData.string=i;g.add(hb);hit.push(hb);
        strings.push({A,B,U,t0:-10});
      });
      return{g,strings,hit,solids:[body,neck,...hit]};
    }
    const models=MODELS.map(buildModel);
    let shown=cur;models[shown].g.visible=true;
    const F={on:false,t0:0,to:0,swapped:true};
    showModel=i=>{
      if(reduced){models[shown].g.visible=false;shown=i;models[i].g.visible=true;return}
      F.on=true;F.t0=performance.now()/1000;F.to=i;F.swapped=false;
    };

    // picking
    const ray=new THREE.Raycaster(),v3=new THREE.Vector3(),nrm=new THREE.Vector3();
    function nearest(x,y){
      const {W,H}=layout(),M=models[shown];let best=-1,bd=1e9,bx=x,by=y;
      M.strings.forEach((s,i)=>{for(let k=0;k<=24;k++){v3.copy(s.A).lerp(s.B,k/24);M.g.localToWorld(v3);v3.project(camera);const sx=(v3.x+1)/2*W,sy=(1-v3.y)/2*H,d=Math.hypot(sx-x,sy-y);if(d<bd){bd=d;best=i;bx=sx;by=sy}}});
      return{i:best,d:bd,x:bx,y:by};
    }
    function probe(x,y,thr){
      const {W,H}=layout(),M=models[shown];
      nrm.set(0,0,1).transformDirection(M.g.matrixWorld);if(nrm.z<.12)return null;
      const n=nearest(x,y);
      ray.setFromCamera({x:x/W*2-1,y:-(y/H*2-1)},camera);
      const hits=ray.intersectObjects(M.solids,false);
      const boxHit=hits.length&&hits[0].object.userData.string!=null;
      return (boxHit||n.d<thr)?n:null;
    }
    function pluck(i,x,y,strum){
      const M=models[shown],s=M.strings[i];
      s.t0=performance.now()/1000;playString(i,strum);
      if(x==null){v3.copy(s.A).lerp(s.B,.3);M.g.localToWorld(v3);v3.project(camera);const {W,H}=layout();x=(v3.x+1)/2*W;y=(1-v3.y)/2*H}
      puff(x,y,reduced?8:16);
    }
    onTap=(x,y,type)=>{const n=probe(x,y,type==='mouse'?16:28);if(n)pluck(n.i,n.x,n.y)};
    onHover=(x,y)=>!!probe(x,y,14);
    pluckAll=()=>[2,0,1].forEach((i,k)=>I.timers.push(setTimeout(()=>I.alive&&pluck(i,null,null,true),k*160)));

    let Hw=6,baseY=0;
    function resize(){
      const {W,H,cy,tilt,fill}=layout();
      renderer.setPixelRatio(DPR());renderer.setSize(W,H,false);
      camera.aspect=W/H;
      const vert=3.3*Math.cos(tilt)+.7*Math.sin(-tilt), hor=3.3*Math.sin(-tilt)+.7*Math.cos(tilt);
      Hw=Math.max(vert/fill,hor/(.86*camera.aspect));
      camera.position.z=Hw/(2*Math.tan(camera.fov*Math.PI/360));camera.updateProjectionMatrix();
      baseY=(.5-cy)*Hw;tiltG.rotation.z=tilt;
    }
    resize();

    let last=performance.now()/1000,t=0;
    function frame(){
      if(!I.alive)return;
      const now=performance.now()/1000,dt=Math.min(.05,now-last);last=now;t+=dt;
      S.px+=(S.tpx-S.px)*(1-Math.exp(-dt*3));S.py+=(S.tpy-S.py)*(1-Math.exp(-dt*3));
      // idle: a wide slow sway around the front, so the strings always face the viewer
      const sway=reduced?.25:.12+Math.sin(t*.3)*.72, swayX=reduced?0:Math.sin(t*.23)*.08;
      if(I.fixed){S.ry=I.fixed[0];S.rx=I.fixed[1];S.vy=0}
      else if(!S.drag){
        S.ry+=S.vy*dt;S.vy*=Math.exp(-3*dt);
        const k=ss(.35,2.2,now-S.relT)*1.5, e=1-Math.exp(-k*dt), target=sway+TAU*Math.round((S.ry-sway)/TAU);
        S.ry+=(target-S.ry)*e;S.rx+=(swayX-S.rx)*e;
      }
      let flip=0;
      if(F.on){
        const p=(now-F.t0)/.9,e=ease(p);
        if(e>=.5&&!F.swapped){models[shown].g.visible=false;shown=F.to;models[shown].g.visible=true;F.swapped=true}
        flip=(F.swapped?e-1:e)*Math.PI;if(p>=1)F.on=false;
      }
      rig.rotation.set(S.rx,S.ry+flip,0);
      rig.position.set(0,baseY+(reduced?0:Math.sin(t*.7)*.025*Hw/6),0);
      camera.position.x=S.px*.1;camera.position.y=-S.py*.06;camera.lookAt(0,0,0);
      for(const s of models[shown].strings){const age=now-s.t0;s.U.amp.value=age<1.3?.016*Math.exp(-3.4*age):0;s.U.time.value=now%100}
      renderer.render(scene,camera);
      bg.style.transform=`translate3d(${(-S.px*14).toFixed(2)}px,${(-S.py*10).toFixed(2)}px,0)`;
      drawFx(t,dt,S.px,S.py);
      I.raf=requestAnimationFrame(frame);
    }
    I.raf=requestAnimationFrame(frame);
    glc.classList.add('kl-on');
    I.dispose.push(()=>{
      scene.traverse(o=>{if(o.geometry)o.geometry.dispose()});
      mats.forEach(m=>m.dispose());texs.forEach(x=>x.dispose());
      renderer.dispose();try{renderer.forceContextLoss()}catch(e){}
    });
    return{resize};
  }

  /* ───────── boot ───────── */
  paintBackdrop();makeGrain();sizeFx();drawFx(0,0,0,0);
  root.classList.add('kl-ready');
  start3D().then(gl3=>{
    if(!I.alive)return;
    if(!gl3){
      glc.style.display='none';drawStill();showModel=()=>drawStill();
      let last=performance.now()/1000,t=0;
      (function loop(){if(!I.alive)return;const now=performance.now()/1000,dt=Math.min(.05,now-last);last=now;t+=dt;drawFx(t,dt,0,0);I.raf=requestAnimationFrame(loop)})();
    }
    let rz;
    const onResize=I.relayout=()=>{clearTimeout(rz);rz=setTimeout(()=>{if(!I.alive)return;paintBackdrop();sizeFx();gl3?gl3.resize():drawStill()},150);I.timers.push(rz)};
    window.addEventListener('resize',onResize,sig);
    if(window.ResizeObserver){const ro=new ResizeObserver(onResize);ro.observe(root);I.dispose.push(()=>ro.disconnect())}
  });
}

function unmount(){
  const I=inst;if(!I)return;inst=null;
  I.alive=false;I.abort.abort();cancelAnimationFrame(I.raf);I.timers.forEach(clearTimeout);
  I.dispose.forEach(f=>{try{f()}catch(e){}});
  /* a borrowed context stays open: our chain fades (a strum from Open the lab rings out over about a second) and is
     disconnected; anything the app's Transport still held was already cut by its own stop() */
  if(I.ac){try{if(I.ownAc)I.ac.close();else if(I.out){const o=I.out,t=I.ac.currentTime;o.gain.cancelScheduledValues(t);o.gain.setValueAtTime(o.gain.value,t);o.gain.setTargetAtTime(0,t+.5,.3);setTimeout(()=>{try{o.disconnect()}catch(e){}},2600)}}catch(e){}}
  I.root.classList.remove('kl-ready');I.root.innerHTML='';
}
function onOpen(cb){if(typeof cb==='function')openCbs.push(cb)}
/* _setAngle(ry,rx): debug, holds the komuz at a fixed turn (null releases it) */
/* Play mode backdrops, painted in the intro's dry-brush style but dim and soft so the komuz stays in front.
   kind 'wall': a yurt wall hung with shyrdak felt (ram's-horn diamonds, a zigzag border); 'roof': the roof poles
   rising to a tunduk above the screen. Same picture every time (fixed seed). */
function backdrop(c,cw,ch,kind){
  seed=kind==='roof'?41:17;
  const S=Math.min(cw,ch);
  c.fillStyle='#1b1411';c.fillRect(0,0,cw,ch);
  for(let i=0;i<110;i++){const x=R()*cw,y=R()*ch,a=(R()-.5)*.5+(kind==='roof'?R()*TAU:0);
    dab(c,x,y,S*(.25+R()*.6),S*(.04+R()*.1),a,pick(['#2a201b','#171110','#33281f','#241b17','#3a2c24']),.3+R()*.3,.55)}
  const horn=(x,y,size,a,col,al)=>{const ux=Math.cos(a),uy=Math.sin(a),rx=-uy,ry=ux,M=(lx,ly)=>[x+rx*lx*size+ux*ly*size,y+ry*lx*size+uy*ly*size];
    for(const s of[-1,1]){const pts=[M(0,0),M(0,.3)];
      for(let k=0;k<=22;k++){const u=k/22,rr=.45-.3*u,th=Math.PI-u*1.8*Math.PI;pts.push(M(s*(.45+rr*Math.cos(th)),.56+rr*Math.sin(th)))}
      stroke(c,pts,size*.09,col,al,{dry:.55,gap:1.8,dash:size*.8,wob:.4})}};
  if(kind==='roof'){
    const cx=cw*.5,cy=-ch*.45,far=Math.hypot(cw,ch)*1.4,N=46;
    for(let i=0;i<N;i++){const a=Math.PI*.1+i/(N-1)*Math.PI*.8,p=[cx+Math.cos(a)*ch*.3,cy+Math.sin(a)*ch*.3],q=[cx+Math.cos(a)*far,cy+Math.sin(a)*far];
      stroke(c,line(p[0],p[1],q[0],q[1],6),S*.022,'#120b09',.45,{dry:.55,w0:.7,w1:2.6,dash:140});
      stroke(c,line(p[0],p[1],q[0],q[1],6),S*.016,mix('#5a2721','#9a4a39',.3+.7*Math.cos(a-Math.PI/2)**2),.5,{dry:.45,w0:.7,w1:2.4,dash:120,wob:.5})}
    // a felt band with ram's horns along the bottom, where the roof meets the wall
    const by=ch*.86;c.fillStyle='rgba(60,22,18,.55)';c.fillRect(0,by-S*.06,cw,S*.12);
    for(let x=S*.06;x<cw;x+=S*.16)horn(x,by+S*.04,S*.075,-Math.PI/2,'#cdb89a',.22);
  }else{
    // zigzag border along the top, then rows of diamonds with four horns each
    const top=ch*.16;c.fillStyle='rgba(70,24,20,.6)';c.fillRect(0,0,cw,top);
    const zz=[];for(let x=-S*.05,k=0;x<cw+S*.1;x+=S*.05,k++)zz.push([x,top+(k%2?S*.04:-S*.01)]);
    stroke(c,zz,S*.022,'#d8c8a6',.28,{dry:.5,dash:S*.4});
    for(let x=S*.08;x<cw;x+=S*.14)horn(x,top*.5,S*.06,-Math.PI/2,'#c9a77a',.2);
    const D=S*.34;let row=0;
    for(let y=top+D*.55;y<ch+D;y+=D*.6,row++)for(let x=(row%2?D*.5:0);x<cw+D;x+=D){
      const d=[[x,y-D*.42],[x+D*.42,y],[x,y+D*.42],[x-D*.42,y],[x,y-D*.42]];
      stroke(c,d,S*.012,'#7f3027',.3,{dry:.5,dash:S*.3});
      for(let k=0;k<4;k++)horn(x,y,D*.17,k*Math.PI/2,row%2?'#b98c6c':'#8c3a2f',.2);
      dab(c,x,y,D*.08,D*.08,0,'#c9a77a',.18,.5)}
  }
  // warm light from above, then keep it dim: the komuz is what you look at
  c.globalCompositeOperation='screen';let g=c.createRadialGradient(cw*.5,-ch*.1,0,cw*.5,-ch*.1,ch*1.1);
  g.addColorStop(0,'rgba(240,214,176,.22)');g.addColorStop(1,'rgba(0,0,0,0)');c.fillStyle=g;c.fillRect(0,0,cw,ch);
  c.globalCompositeOperation='source-over';
  c.fillStyle='rgba(12,8,7,.38)';c.fillRect(0,0,cw,ch);
  g=c.createRadialGradient(cw*.5,ch*.5,S*.3,cw*.5,ch*.5,Math.hypot(cw,ch)*.62);g.addColorStop(0,'rgba(10,7,6,0)');g.addColorStop(1,'rgba(10,7,6,.7)');
  c.fillStyle=g;c.fillRect(0,0,cw,ch);
}
window.KLLaunch={mount,unmount,onOpen,backdrop,get mounted(){return !!inst},_setAngle(ry,rx){if(inst)inst.fixed=ry==null?null:[ry,rx||0]}};
})();
