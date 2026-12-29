// KNeck: komuz neck geometry, perspective camera and views (DOM-free). World units: scale length 100, x along the neck from the nut,
// y up off the fingerboard, z toward the player; string 1 far, 3 near.
(function(root){
const L=100,MAXO=16;
// the instrument is drawn in the proportions of a komuz drawing (nut to bridge = 100, neck meeting the body at 50); the
// semitone spacing is fitted into that neck so the joint falls midway between 14 and 15, where the player's hand ends
const JOINT=50,fr=o=>1-Math.pow(2,-o/12),SCALE=(JOINT+.9)/((fr(14)+fr(15))/2);
const pressX=o=>SCALE*fr(o);
const noteX=o=>o===0?-1.6:pressX(o)-0.9;
// the head is 22 long, the body stays about twice the neck's width, then swells into a round bottom widest at the bridge
const HEAD=22,BRIDGE=100,TAIL=116,END=120;
const halfW=x=>2.55+0.004*x;
const gap=x=>1.15+0.003*x;
const BODY=[[50,2.75],[51,4.4],[52.5,5.4],[55,5.75],[62,5.9],[68,6.2],[73,6.6],[76,7.1],[79,8.1],[82,9.2],[85,10.4],[89,13.2],[93,15.6],[97,17.2],[100,17.8],[103,17.6],[107,16.4],[111,13.9],[114,11.6],[116.7,8.3],[118.5,5.2],[119.5,2.6],[120,0]];
/* half width of the instrument's top at x: the neck up to the joint, then the body outline */
const BODYX=BODY;
function bodyHalf(x){if(x<JOINT)return halfW(Math.max(x,0));if(x>=END)return 0;
  for(let i=1;i<BODYX.length;i++)if(x<=BODYX[i][0]){const a=BODYX[i-1],b=BODYX[i],t=(x-a[0])/(b[0]-a[0]);return a[1]+(b[1]-a[1])*t}return 0}
const stringZ=(s,x)=>(s-2)*gap(x);
const dotZ=x=>-.25*gap(x); // the white dots: a quarter of the way from string 2 toward string 1
const VIEWS={side:{yaw:.78,pitch:.95,roll:-.14,cx:.5,cy:.44,far:104,near:36,whole:34,lens:1.05},
  rise:{yaw:1.0,pitch:.8,roll:-.05,cx:.46,cy:.48,far:100,near:40,whole:40,lens:1.1},
  front:{yaw:3.1416,pitch:1.48,roll:0,cx:.5,cy:.5,far:170,near:44,whole:49,lens:1.05}}; // front: face-on, as if someone in front of you plays it: body left, neck right
function blendView(a,b,t){const r={};for(const k in a)r[k]=a[k]*(1-t)+b[k]*t;return r}
function ambient(t,amp){amp=amp||0;
  return {yaw:amp*(.05*Math.sin(.21*t)+.025*Math.sin(.53*t)),pitch:amp*.035*Math.sin(.17*t+1),roll:amp*.018*Math.sin(.13*t+2),dist:amp*.025*Math.sin(.11*t)}}
function camFor(o){const v=o.view,z=o.zoom,W=o.W,H=o.H,a=ambient(o.t||0,o.amp||0);
  return {tx:(1-z)*v.whole+z*o.focusX,dist:(v.far-z*(v.far-v.near))*(1+a.dist),yaw:v.yaw+a.yaw,pitch:v.pitch+a.pitch,roll:v.roll+a.roll,
    f:Math.max(Math.min(W,1.6*H),.95*H)*v.lens,cx:v.cx,cy:v.cy,W,H}}
let basisC=null,basisTx=0,basisB=null; // hundreds of points per frame share one camera
function basis(c){if(c===basisC&&c.tx===basisTx)return basisB;basisC=c;basisTx=c.tx;return basisB=basisOf(c)}
function basisOf(c){const cp=Math.cos(c.pitch),sp=Math.sin(c.pitch),cy=Math.cos(c.yaw),sy=Math.sin(c.yaw);
  const C=[c.tx+c.dist*cp*sy,c.dist*sp,c.dist*cp*cy],F=[-cp*sy,-sp,-cp*cy];
  let R=[-F[2],0,F[0]];const rl=Math.hypot(R[0],R[2]);R=[R[0]/rl,0,R[2]/rl];
  const U=[R[1]*F[2]-R[2]*F[1],R[2]*F[0]-R[0]*F[2],R[0]*F[1]-R[1]*F[0]];
  return {C,F,R,U}}
function project(c,x,y,z){const {C,F,R,U}=basis(c),d=[x-C[0],y-C[1],z-C[2]];
  const xc=d[0]*R[0]+d[1]*R[1]+d[2]*R[2],yc=d[0]*U[0]+d[1]*U[1]+d[2]*U[2],zc=d[0]*F[0]+d[1]*F[1]+d[2]*F[2];
  const k=c.f/Math.max(zc,.5),sx=xc*k,sy=-yc*k,cr=Math.cos(c.roll),sr=Math.sin(c.roll);
  return {x:c.W*c.cx+sx*cr-sy*sr,y:c.H*c.cy+sx*sr+sy*cr,k,zc}}
function unproject(c,px,py,y0){if(y0===undefined)y0=.35;const {C,F,R,U}=basis(c);
  const dx=px-c.W*c.cx,dy=py-c.H*c.cy,cr=Math.cos(c.roll),sr=Math.sin(c.roll);
  const sx=dx*cr+dy*sr,sy=-dx*sr+dy*cr,a=sx/c.f,b=-sy/c.f;
  const D=[0,1,2].map(i=>F[i]+a*R[i]+b*U[i]);
  if(Math.abs(D[1])<1e-9)return null;const t=(y0-C[1])/D[1];if(!(t>0))return null;
  return {x:C[0]+t*D[0],z:C[2]+t*D[2]}}
function hitNote(c,px,py){const p=unproject(c,px,py,.35);if(!p)return null;
  if(p.x<-4||p.x>noteX(MAXO)+2||Math.abs(p.z)>bodyHalf(p.x)+.3)return null;
  let s=1,bd=1e9;for(let i=1;i<=3;i++){const d=Math.abs(p.z-stringZ(i,p.x));if(d<bd){bd=d;s=i}}
  if(bd>.6*gap(p.x))return null;
  let off=0,od=1e9;for(let o=0;o<=MAXO;o++){const d=Math.abs(p.x-noteX(o));if(d<od){od=d;off=o}}
  return {s,off}}
/* ---- timeline: the tab as events in played beats; ev.i is the index in the notes array ---- */
function timeline(notes,o){const sw=o&&o.swing,ev=[],secs=[];let raw=0;
  notes.forEach((n,i)=>{const b=sw?sw(raw):raw;
    if(n.sec!=null)secs.push({name:n.sec,b});
    if(!n.miss)ev.push({i,b,d:n.d,s:n.s,f:n.f,w:n.w,off:n.off,m:n.m,sl:n.sl,ex:n.ex||[],sec:n.sec});
    raw+=n.d});
  return {ev,len:sw?sw(raw):raw,secs}}
/* at().i is the index into tl.ev */
function at(tl,beat){const ev=tl.ev;if(!ev.length)return {i:-1,cur:null,next:[],win:1};
  let i=0;while(i+1<ev.length&&ev[i+1].b<=beat)i++;
  let k=i,w=ev[i].w;while(!w&&k>0)w=ev[--k].w; // an open string keeps the previous window
  return {i,cur:ev[i],next:ev.slice(i+1,i+3),win:Math.max(w||0,1)}}
const band=win=>({a:noteX(win)-1.1,b:noteX(win+3)+1.1});
/* ---- clock: pure and immutable; the page keeps one and swaps it. next indexes tl.ev ---- */
const clock=bpm=>({playing:false,beat:0,t0:0,bpm,next:0});
const beatAt=(c,now)=>c.playing?c.beat+(now-c.t0)*c.bpm/60:c.beat;
const firstFrom=(tl,beat)=>{const i=tl.ev.findIndex(e=>e.b>=beat);return i<0?tl.ev.length:i};
/* tl is optional: given, the queue restarts at the paused beat so notes cut by the pause are not skipped */
const play=(c,now,tl)=>c.playing?c:{...c,playing:true,t0:now,next:tl?firstFrom(tl,c.beat):c.next};
const pause=(c,now)=>c.playing?{...c,playing:false,beat:beatAt(c,now)}:c;
const setTempo=(c,now,bpm)=>({...c,beat:beatAt(c,now),t0:now,bpm});
function seek(c,tl,beat,now){const b=Math.max(0,Math.min(tl.len,beat));return {...c,beat:b,t0:now,next:firstFrom(tl,b)}}
/* notes[].i is the ev's note index (what the page highlights); when is in the caller's clock seconds */
function due(c,tl,now,ahead){if(ahead===undefined)ahead=0.2;if(!c.playing)return {c,notes:[]};
  const cur=beatAt(c,now),hz=beatAt(c,now+ahead),notes=[];let n=c.next;
  while(n<tl.ev.length&&tl.ev[n].b<hz){notes.push({i:tl.ev[n].i,when:now+(tl.ev[n].b-cur)*60/c.bpm});n++}
  return {c:n===c.next?c:{...c,next:n},notes}}
/* ---- strip ---- */
const stripX=(b,beat,o)=>o.ph+(b-beat)*o.px;
const beatFromDrag=(beat,dx,px)=>beat-dx/px;
function snapSec(tl,beat,dir){
  if(dir<0){let r=0;for(const s of tl.secs)if(s.b<beat-1)r=s.b;return r}
  for(const s of tl.secs)if(s.b>beat)return s.b;return tl.len}
/* ---- Wait for me: is the note heard the one asked for? In tune (40 cents, octave errors do not count), held 120 ms.
   A note that was just played must be plucked again: its old ringing does not count (armed by a rise in level) ---- */
const waitStart=(want,prev)=>({want,armed:!want.some(m=>prev&&prev.includes(m)),floor:Infinity,since:null,last:-Infinity,wm:null,wt:0,heard:null,done:false});
function waitHear(s,hz,rms,now){
  const floor=Math.min(s.floor,rms),armed=s.armed||(rms>floor*1.6&&rms>.008);
  if(hz==null)return {...s,floor,armed,since:now-s.last>80?null:s.since,wm:null,heard:null};
  const m=69+12*Math.log2(hz/440),near=s.want.some(w=>Math.abs(m-w)<=.4);
  if(near&&armed){const since=s.since==null?now:s.since;return {...s,floor,armed,since,last:now,wm:null,heard:null,done:now-since>=120}}
  if(near)return {...s,floor,armed,since:null,wm:null,heard:null};
  const r=Math.round(m),wt=s.wm===r?s.wt:now;
  return {...s,floor,armed,since:null,wm:r,wt,heard:now-wt>=120?r:null};
}
/* ---- sheet: written diatonic step (an octave above sounding, like guitar music) ---- */
const FL=['C','D','D','E','E','F','G','G','A','A','B','B'],FA=[0,-1,0,-1,0,0,-1,0,-1,0,-1,0],LETTERS='CDEFGAB';
function writtenDia(m){const w=m+12,pc=((w%12)+12)%12;return {dia:(Math.floor(w/12)-1)*7+LETTERS.indexOf(FL[pc]),flat:FA[pc]<0}}
const staffStep=(m,ref)=>writtenDia(m).dia-ref;
/* ---- Rigid-bone 3D skeletal hand solver (FABRIK IK with fixed phalanx lengths & flat barre support) ---- */
const BONE_LEN={
  1:[3.3,2.1,1.5], // index: proximal, middle, distal
  2:[3.7,2.3,1.6], // middle
  3:[3.4,2.2,1.5], // ring
  4:[2.8,1.7,1.3], // pinkie
};
const THUMB_LEN=[3.1,2.4]; // thumb: proximal, distal
const vSub=(a,b)=>({x:a.x-b.x,y:a.y-b.y,z:a.z-b.z});
const vAdd=(a,b)=>({x:a.x+b.x,y:a.y+b.y,z:a.z+b.z});
const vScale=(a,s)=>({x:a.x*s,y:a.y*s,z:a.z*s});
const vLen=a=>Math.hypot(a.x,a.y,a.z)||1e-9;
const vNorm=a=>vScale(a,1/vLen(a));
const vLerp=(a,b,t)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:a.z+(b.z-a.z)*t});

/* FABRIK solver for a 3-bone (4-joint) or 2-bone (3-joint) rigid chain with upward (+y) dorsal pole hint */
function solveChain(root,target,lens,pole){
  const n=lens.length+1;
  const pts=[{...root}];
  const total=lens.reduce((s,l)=>s+l,0);
  const toT=vSub(target,root);
  const dT=vLen(toT);
  // Initial arched seed biased toward the pole hint so joints always bend dorsally (never invert or twist)
  for(let i=1;i<n;i++){
    const u=i/(n-1);
    const base=vLerp(root,target,u);
    const arch=Math.sin(u*Math.PI)*Math.min(2.6,Math.max(0.9,total*0.32));
    pts.push(vAdd(base,vScale(pole,arch)));
  }
  const endGoal=dT>=total*0.999?vAdd(root,vScale(vNorm(toT),total*0.999)):{...target};
  for(let it=0;it<10;it++){
    // Forward pass: pull from target back toward root
    pts[n-1]={...endGoal};
    for(let i=n-2;i>=0;i--){
      const dir=vNorm(vSub(pts[i],pts[i+1]));
      pts[i]=vAdd(pts[i+1],vScale(dir,lens[i]));
    }
    // Backward pass: pin root and project outward with exact rigid bone lengths
    pts[0]={...root};
    for(let i=0;i<n-1;i++){
      const dir=vNorm(vSub(pts[i+1],pts[i]));
      pts[i+1]=vAdd(pts[i],vScale(dir,lens[i]));
    }
  }
  return pts;
}

function handPose(cur,win){
  let w0=Math.max(1,Math.min(11,(cur&&cur.w)||win||1));
  const active=new Map(); // finger (1..4) -> { s, off, barre, barreZ0, barreZ1, notes }
  let thumbNote=null;

  if(cur){
    const all=[cur,...(cur.ex||[])].filter(n=>n&&n.off>0);
    // Group simultaneous notes by fret (off) to detect barres (2+ strings on the same fret)
    const byFret=new Map();
    for(const n of all){
      if(!byFret.has(n.off))byFret.set(n.off,[]);
      byFret.get(n.off).push(n);
    }
    // Check if there is a multi-string barre: Index (1) ALWAYS takes the barre (never middle/ring/pinkie)
    const barreFrets=[...byFret.entries()].filter(([,g])=>g.length>=2).sort((a,b)=>a[0]-b[0]);
    const hasBarre=barreFrets.length>0;
    if(hasBarre)w0=Math.max(1,Math.min(11,barreFrets[0][0]));

    for(const [off,grp] of byFret){
      if(grp.length>=2){
        // Multiple strings on the same fret -> ALWAYS Index (1) laying flat across them
        const tx=noteX(off);
        const zs=grp.map(n=>stringZ(n.s,tx)).sort((a,b)=>a-b);
        active.set(1,{s:grp[0].s,off,barre:true,barreZ0:zs[0],barreZ1:zs[zs.length-1],notes:grp});
      }else{
        const n=grp[0];
        // When paired with a barre, higher chord note defaults to Ring finger (3) instead of impossible ring-barre + pinkie
        if(hasBarre&&n.off>w0){
          const fChord=active.has(3)?([2,4].find(k=>!active.has(k))||3):3;
          active.set(fChord,{s:n.s,off:n.off,barre:false,barreZ0:0,barreZ1:0,notes:[n]});
        }else if(n.s===3&&n.off>0&&!thumbNote){
          // String 3 (closest to the player) belongs to the Thumb (T) whenever it isn't part of a multi-string barre
          thumbNote=n;
        }else if(n.f>=1&&n.f<=4){
          if(!active.has(n.f)){
            active.set(n.f,{s:n.s,off:n.off,barre:false,barreZ0:0,barreZ1:0,notes:[n]});
          }else{
            const alt=[3,2,4,1].find(k=>!active.has(k));
            if(alt)active.set(alt,{s:n.s,off:n.off,barre:false,barreZ0:0,barreZ1:0,notes:[n]});
          }
        }
      }
    }
  }

  const hx=(noteX(w0)+noteX(Math.min(MAXO,w0+3)))/2;
  const hw=halfW(Math.max(0,hx));
  // Palm / wrist frame sits behind/under the neck (y < 0); wrist enters from player's side (+z) angled slightly toward body (+x)
  const palm={x:hx+0.2,y:-2.5,z:0.1};
  const wrist={x:hx+4.2,y:-4.1,z:hw+6.8};

  // Thumb 2-bone rigid chain from near (+z) palm heel
  const thX=thumbNote?noteX(thumbNote.off):noteX(Math.min(MAXO,w0+1))-0.4;
  const thW=halfW(Math.max(0,thX));
  const thBase={x:thX+0.8,y:-1.8,z:thW+1.8};
  const thTarget=thumbNote
    ?{x:thX,y:0.46,z:stringZ(3,thX)}
    :{x:thX-1.2,y:0.35,z:thW+1.05};
  const thPts=solveChain(thBase,thTarget,THUMB_LEN,{x:0,y:0.85,z:0.5});
  const thumb={
    down:!!thumbNote,s:3,off:thumbNote?thumbNote.off:Math.min(MAXO,w0+1),
    base:thPts[0],mid:thPts[1],tip:thPts[2],
  };

  const fingers=[];
  const metacarpals=[];
  for(let f=1;f<=4;f++){
    const a=active.get(f);
    const homeOff=Math.min(MAXO,w0+f-1);
    const fx=noteX(homeOff);
    const fW=halfW(Math.max(0,fx));
    const down=!!a;
    const isBarre=!!(a&&a.barre);

    // Knuckle (MCP) sits just outside the far (-z) edge on a rigid metacarpal from the wrist
    const kx=fx-1.4+(f-2.5)*0.22;
    const kz=-(fW+2.35+(f===4?0.22:f===1?0.08:0));
    const ky=isBarre?0.65:-0.45-(f===4?0.12:0);
    const mcp={x:kx,y:ky,z:kz};
    const carpus={x:wrist.x+(f-2.5)*0.75-1.2,y:wrist.y+0.8,z:wrist.z-2.2};
    metacarpals.push({f,from:carpus,to:mcp});

    const lens=BONE_LEN[f];
    let pip,dip,tip;
    if(isBarre){
      // Rigid flat barre: straight phalanges laid horizontally across the pressed strings (zero arch)
      const bx=noteX(a.off);
      const z0=Math.min(a.barreZ0,kz+1.2),z1=a.barreZ1+0.25;
      const span=Math.max(lens[0]+lens[1]+lens[2],z1-z0);
      const u1=lens[0]/span,u2=(lens[0]+lens[1])/span;
      const yFlat=0.58;
      pip={x:bx,y:yFlat+0.12,z:kz+(z1-kz)*u1};
      dip={x:bx,y:yFlat+0.05,z:kz+(z1-kz)*u2};
      tip={x:bx,y:yFlat,z:z1};
      // Enforce exact rigid bone lengths along the flat line toward +z
      const d1=vNorm(vSub(pip,mcp));
      pip=vAdd(mcp,vScale(d1,lens[0]));
      const d2=vNorm(vSub(dip,pip));
      dip=vAdd(pip,vScale(d2,lens[1]));
      const d3=vNorm(vSub(tip,dip));
      tip=vAdd(dip,vScale(d3,lens[2]));
    }else{
      const tx=down?noteX(a.off):fx-0.4;
      const tz=down?stringZ(a.s,tx):-(fW+1.0+(f===4?0.25:f===1?0.15:0));
      const ty=down?0.46:1.75+(f===4?0.12:0);
      const target={x:tx,y:ty,z:tz};
      const pts=solveChain(mcp,target,lens,{x:-0.15,y:0.96,z:-0.2});
      pip=pts[1];dip=pts[2];tip=pts[3];
    }

    fingers.push({
      f,down,barre:isBarre,
      barreZ0:isBarre?a.barreZ0:0,
      barreZ1:isBarre?a.barreZ1:0,
      s:a?a.s:2,off:a?a.off:homeOff,
      mcp,pip,dip,tip,
    });
  }

  return {fingers,thumb,palm,wrist,metacarpals,win:w0,hw};
}
const X={L,SCALE,JOINT,HEAD,BRIDGE,TAIL,END,bodyHalf,MAXO,pressX,noteX,halfW,stringZ,dotZ,VIEWS,blendView,ambient,camFor,project,unproject,hitNote,
  timeline,at,band,clock,beatAt,play,pause,setTempo,seek,due,stripX,beatFromDrag,snapSec,writtenDia,staffStep,waitStart,waitHear,handPose};
if(typeof module!=='undefined'&&module.exports)module.exports=X;else root.KNeck=X;
})(typeof self!=='undefined'?self:this);
