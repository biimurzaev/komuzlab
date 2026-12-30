/* ---------- play mode: the komuz neck in perspective (KNeck). Press a string to play it; a song drives nvNow ---------- */
/* nv-pure:start — Play mode's DOM-free rules */
const NV_DEF={view:'side',zoom:.35,show:'tab',names:true,hand:true,handStyle:'ghost'};
/* the remembered choices, each checked (a bad or missing value falls back to the default) */
function nvState(s){s=s&&typeof s==='object'?s:{};
  const z=typeof s.zoom==='number'&&isFinite(s.zoom)?Math.max(0,Math.min(1,s.zoom)):NV_DEF.zoom;
  return {view:s.view==='rise'||s.view==='front'?s.view:'side',zoom:z,show:s.show==='sheet'||s.show==='nums'?s.show:'tab',names:typeof s.names==='boolean'?s.names:NV_DEF.names,neck:s.neck==='nums'?'nums':'fingers',bg:s.bg==='studio'||s.bg==='roof'?s.bg:'wall',hand:typeof s.hand==='boolean'?s.hand:NV_DEF.hand,handStyle:s.handStyle==='color'?'color':'ghost'}}
/* one easing step toward a target; lands exactly on it once close, so the frames can stop */
function nvEase(v,to,k){const n=v+(to-v)*k;return Math.abs(to-n)<1e-3?to:n}
const NV_FLASH=0.6; // seconds a pressed spot stays lit
const nvLit=(fl,t)=>fl.filter(f=>t-f.t0<NV_FLASH);
/* frames run only while something moves: a camera glide, the float settling, a lit spot, a playing song, an easing */
const nvMoving=m=>m.blend<1||m.amp!==m.ampTo||m.lit>0||!!m.playing||!!m.easing;
/* the beats a Section choice plays: '' the whole song, k the k-th section start up to the next one (tl from KNeck.timeline) */
function nvRange(tl,k){const s=tl.secs,i=k===''||k==null?-1:Number(k);
  return i>=0&&i<s.length?{a:s[i].b,b:i+1<s.length?s[i+1].b:tl.len}:{a:0,b:tl.len}}
/* bar lines in played beats: bars of the time signature (4/4 when none) after the pickup; map = the notes' swing */
function nvBars(len,ts,pickup,map){map=map||(b=>b);const full=ts&&ts[0]&&ts[1]?ts[0]*4/ts[1]:4,out=[0];
  for(let t=pickup>0&&pickup<full?pickup:full;map(t)<=len+1e-6;t+=full)out.push(map(t));return out}
/* a strip released faster than NV_FLICK px/ms snaps to a section start behind the motion (dragging right goes back) */
const NV_FLICK=0.8,nvFlickDir=v=>Math.abs(v)>NV_FLICK?-Math.sign(v):0;
/* the komuz reaches 14 semitones above the open string; a press past that plays nothing */
const NV_REACH=14,nvReach=h=>!!h&&h.off<=NV_REACH;
/* the note glow's pulse (grows the glow, lifts the badge); none under reduced motion */
const nvPulse=(glow,rm)=>rm?0:glow;
/* the Songs sheet: your songs with a tab or melody (newest first; a chords-only song has nothing to play along to),
   then the built-ins ([{sg}], in their order); both narrowed by q. search = KLib.searchLocal */
const nvPlayable=sg=>!!sg&&(!!sg.tab||!!(sg.mel&&sg.mel.length));
function nvLibList(mine,built,q,search){const hit=new Set(search(built.map(x=>x.sg),{q}));
  return {mine:search(mine.filter(nvPlayable),{q,sort:'recent'}),built:built.filter(x=>hit.has(x.sg))}}
/* a note due more than 50 ms ago is skipped, not sounded late (a background tab's timers fire about once a second) */
const nvLate=(when,now)=>when<now-0.05;
/* in Play mode Space plays/pauses, unless focus is in a field that types or ticks with Space */
const nvSpaceToggles=(tag,type,editable)=>!(editable||tag==='TEXTAREA'||tag==='SELECT'||tag==='INPUT'&&type!=='range');
/* the tab strip's rows for a strip H px tall: the [position] labels, the three string lanes (box = a digit's backing), section names */
function nvLanes(H){const gap=Math.min(30,(H-30)/3),l1=gap+4,box=Math.min(18,gap);
  return {pos:Math.min(12,l1-box/2-6),lanes:[l1,l1+gap,l1+2*gap],box,sec:Math.max(H-12,l1+2*gap+box/2+6)}}
/* the staff's line spacing on a strip H px tall (9 on the full strip) */
const nvStaffSp=H=>Math.min(9,H/14);
/* nv-pure:end */
const NV=nvState(lsGet('komuz-nv'));
const nvSave=()=>lsSet('komuz-nv',{view:NV.view,zoom:NV.zoom,show:NV.show,names:NV.names,neck:NV.neck,bg:NV.bg,hand:NV.hand,handStyle:NV.handStyle});
let pOpen=false,nvRAF=0,nvLast=0,wakeLock=null,nvW=0,nvH=0,nvDPR=1,nvFont='system-ui',nvCamera=null;
/* filled by the song (play along): nvNow = KNeck.at(…) {cur,next,win} or null; nvPlaying while it plays; nvGlow = 1 on each new note */
let nvNow=null,nvPlaying=false,nvGlow=0;
let nvFlashes=[]; // pressed spots {s,off,t0}
let nvOut=null; // {cv,W,H,dpr,cam,bg}: nvDraw paints there instead (Home's komuz)
const NVC={from:KNeck.VIEWS[NV.view],to:KNeck.VIEWS[NV.view],blend:1,amp:0,focus:22};
const nvBand={a:0,b:0,on:0};
/* smooth 3D skeletal hand state (rigid bones eased in nvStep, drawn in nvDraw when NV.hand is on) */
const nvHandSt={on:0,fingers:null,thumb:null,palm:null,wrist:null,metacarpals:null};
const nvPtrHeld=new Map(); // live pointer holds on the 3D neck: pointerId -> { s, off }
let nvFreeWin=1; // sticky hand position during free play: stays locked while held notes fit in [w..w+3]
let nvIdleT=0; // idle animation clock (seconds since last note/tap)
let nvConfuse=null; // { f: 1..4, t0: sec, off, s } when trying to play an unreachable note
const NV_CONFUSE_DUR=2.3;
let nvSplay=null; // { t0: sec } chaotic keyboard-smash -> snap open -> drunk wobble -> exhausted shake behind neck
const NV_SPLAY_DUR=3.2;
let nvMashWin=[]; // recent large position jumps: [{ t, w }]
let nvLastFreeWin=1;
function nvTriggerConfuse(s,off){
  const f=off<nvFreeWin?1:4;
  nvConfuse={f,s,off,t0:nvSec()};
  nvIdleT=0;
  nvKick();
}
function nvTriggerSplay(){
  const t=nvSec();
  if(nvSplay&&t-nvSplay.t0<NV_SPLAY_DUR*0.75)return;
  nvSplay={t0:t};
  nvConfuse=null;
  nvIdleT=0;
  nvMashWin=[];
  nvKick();
}
const nvHandMode=()=>{try{const m=/[?&]handStyle=(2|3|ghost|color)/.exec(location.search);if(m)return m[1]==='3'||m[1]==='color'?3:2}catch(e){}return NV.handStyle==='color'?3:2};
function nvLiveHeld(){
  const list=[];
  if(typeof kbHeld!=='undefined'){
    for(const s of [1,2,3]){
      for(const off of kbHeld[s]||[])if(off>0)list.push({s,off});
    }
  }
  for(const h of nvPtrHeld.values())if(h&&h.off>0)list.push({s:h.s,off:h.off});
  return list;
}
function nvHandTarget(){
  const held=nvLiveHeld();
  const activeFl=nvFlashes.filter(f=>f&&f.off>0);
  // While paused (or in free play):
  // - Currently held notes stay down for as long as you hold them
  // - Normal tapped notes linger gently (NV_FLASH = 0.6s) so you can clearly see which finger played
  // - Sliding/moving to a new fret on the SAME string drops the old finger immediately (no double-finger tangle)
  if(!nvPlaying&&(held.length||activeFl.length)){
    nvIdleT=0;
    const byStr=new Map();
    for(const f of activeFl)byStr.set(f.s,{s:f.s,off:f.off,t0:f.t0});
    for(const h of held)byStr.set(h.s,{s:h.s,off:h.off,t0:nvSec()});
    const notes=[...byStr.values()].sort((a,b)=>a.t0-b.t0);
    const lf=notes[notes.length-1];
    // Wide-stretch (>6 semitones apart on separate strings) -> confused reach/stun/scratch animation
    if(held.length>=2){
      let minO=99,maxO=-1;
      for(const h of held){if(h.off<minO)minO=h.off;if(h.off>maxO)maxO=h.off}
      if(maxO-minO>6&&!nvConfuse&&!nvSplay)nvTriggerConfuse(lf.s,lf.off);
    }
    // 5+ simultaneous keys held -> chaotic button-mash exhausted shake
    if(held.length>=5&&!nvSplay)nvTriggerSplay();
    const prevWin=nvFreeWin;
    if(lf.off<nvFreeWin)nvFreeWin=Math.max(1,lf.off);
    else if(lf.off>nvFreeWin+3)nvFreeWin=Math.min(11,lf.off-3);
    // 4 chaotic large position jumps (>=2 frets) within 1.8s -> button-mash exhausted shake
    if(Math.abs(nvFreeWin-prevWin)>=2){
      const t=nvSec();
      nvMashWin=nvMashWin.filter(e=>t-e.t<1.8);
      nvMashWin.push({t,w:nvFreeWin});
      if(nvMashWin.length>=4)nvTriggerSplay();
    }
    const toNote=f=>({s:f.s,f:f.s===3?'T':Math.max(1,Math.min(4,f.off-nvFreeWin+1)),off:f.off,w:nvFreeWin,d:1});
    const main=toNote(lf);
    const ex=notes.slice(0,-1).map(toNote);
    return KNeck.handPose({...main,ex},nvFreeWin);
  }
  if(nvNow&&nvNow.cur){
    nvFreeWin=Math.max(1,Math.min(11,nvNow.win||1));
    if(nvPlaying)nvIdleT=0;
    return KNeck.handPose(nvNow.cur,nvFreeWin);
  }
  return KNeck.handPose(null,nvFreeWin);
}
function nvEasePt(a,b,k){
  const nx=nvEase(a.x,b.x,k),ny=nvEase(a.y,b.y,k),nz=nvEase(a.z,b.z,k);
  const moved=nx!==b.x||ny!==b.y||nz!==b.z;
  a.x=nx;a.y=ny;a.z=nz;
  return moved;
}
const nvSec=()=>performance.now()/1000;
const nvSmooth=t=>t*t*(3-2*t);
const nvView=()=>KNeck.blendView(NVC.from,NVC.to,nvSmooth(NVC.blend));
const nvFocusTo=()=>{if(!nvNow)return 22;const b=KNeck.band(nvNow.win);return (b.a+b.b)/2}; // the camera looks at the window in use
let nvPan=0,nvMag=1; // nvMag: pinch magnification (a longer lens), 0.6 to 4 // two-finger glide along the neck, in world units (0 = where the song or the default puts the camera)
const nvPortrait=()=>nvH>nvW*1.1&&NV.view==='front';
function nvCamAt(tm){const port=nvPortrait();
  const c=KNeck.camFor({view:nvView(),zoom:NV.zoom,focusX:NVC.focus,W:port?nvH:nvW,H:port?nvW:nvH,t:tm/1000,amp:NVC.amp});
  c.tx+=nvPan;c.f*=nvMag;
  if(port){c.W=nvW;c.H=nvH;c.roll-=Math.PI/2;const cx=c.cx;c.cx=c.cy;c.cy=1-cx; // turned a quarter: the nut at the top
    // then straight up and down, whatever the camera's slant, and centred across the screen
    const a=KNeck.project(c,0,.35,0),b=KNeck.project(c,30,.35,0);c.roll+=Math.atan2(b.x-a.x,b.y-a.y);
    const m=KNeck.project(c,c.tx,.35,0);c.cx+=(nvW/2-m.x)/nvW}
  return c}
/* lights a pressed spot for NV_FLASH s (with its note name when Note names is on) */
function nvFlash(s,off){if(!pOpen)return;const t=nvSec();
  // Replacing the note on the same string drops the previous flash fast (clean slide/glide), while other strings linger!
  nvFlashes=nvLit(nvFlashes,t).filter(f=>f.s!==s).concat({s,off,t0:t});nvKick()}
function nvKick(){if(!pOpen||nvRAF)return;nvRAF=requestAnimationFrame(nvFrame)}
function nvStep(dt){
  if(nvSong){const a=KNeck.at(nvSong.tl,nvBeat()); // the neck follows the song's clock
    if(a.i!==nvAtI){if(nvPlaying)nvGlow=1;nvAtI=a.i}nvNow=a}
  const rm=RM.matches,ampTo=nvPlaying&&!nvWt&&!rm&&!LITE?1:0;
  NVC.blend=rm?1:Math.min(1,NVC.blend+dt/0.8);
  NVC.amp=rm?0:nvEase(NVC.amp,ampTo,Math.min(1,dt*1.2));
  let easing=false;
  const activeWin=(!nvPlaying&&nvFlashes.some(f=>f&&f.off>0))?nvFreeWin:(nvNow?nvNow.win:(NV.hand?nvFreeWin:null));
  if(activeWin!=null){const b=KNeck.band(activeWin),k=rm?1:Math.min(1,dt*6);
    if(nvBand.on===0){nvBand.a=b.a;nvBand.b=b.b}
    nvBand.a=nvEase(nvBand.a,b.a,k);nvBand.b=nvEase(nvBand.b,b.b,k);nvBand.on=nvEase(nvBand.on,1,rm?1:Math.min(1,dt*4));
    easing=nvBand.a!==b.a||nvBand.b!==b.b||nvBand.on!==1}
  else{nvBand.on=rm?0:nvEase(nvBand.on,0,Math.min(1,dt*4));if(nvBand.on<.01)nvBand.on=0;easing=nvBand.on!==0}
  const ft=nvFocusTo();NVC.focus=rm?ft:nvEase(NVC.focus,ft,Math.min(1,dt*2.2));if(NVC.focus!==ft)easing=true;
  if(nvWt&&nvPlaying&&nvSong){const b=nvBeat(),g=b-nvWaitB,st=dt*nvClock.bpm/20; // the strip glides to the next note at a pace set by the tempo
    nvWaitB=rm||Math.abs(g)<=st?b:nvWaitB+Math.sign(g)*st;if(nvWaitB!==b)easing=true}
  nvGlow=Math.max(0,nvGlow-dt*2.5);if(nvGlow>0)easing=true;
  nvFlashes=nvLit(nvFlashes,nvSec());
  // Ease the 3D playing hand smoothly toward the current note or tapped spot
  const nowS=nvSec();
  if(nvConfuse&&nowS-nvConfuse.t0>=NV_CONFUSE_DUR)nvConfuse=null;
  if(nvSplay&&nowS-nvSplay.t0>=NV_SPLAY_DUR)nvSplay=null;
  const idleActive=NV.hand&&!nvPlaying&&!nvFlashes.length&&!nvLiveHeld().length&&!rm&&!LITE&&!nvSplay&&!nvConfuse;
  if(idleActive){nvIdleT+=dt;easing=true}else nvIdleT=0;
  const ht=NV.hand?nvHandTarget():null;
  if(ht){
    const hk=rm?1:Math.min(1,dt*14);
    const splayT=nvSplay?nowS-nvSplay.t0:-1;
    let palmT={...ht.palm},wristT={...ht.wrist};
    let thBaseT={...ht.thumb.base},thMidT={...ht.thumb.mid},thTipT={...ht.thumb.tip};
    // Video-matched exhausted shake: snap open -> drunk wobble -> deep forearm-twist shake BEHIND neck -> relief
    if(nvSplay){
      easing=true;
      if(splayT>=1.35&&splayT<2.65){
        const st=(splayT-1.35)/1.3;
        const env=Math.sin(st*Math.PI);
        const shake=Math.sin((splayT-1.35)*20)*env;
        const dip=env*6.2;
        palmT.y-=dip*0.65;palmT.z-=dip*0.85;palmT.x+=shake*1.3;
        wristT.y-=dip*0.55;wristT.z-=dip*0.95;wristT.x+=shake*0.6;
        thBaseT.y-=dip*0.65;thBaseT.z-=dip*0.8;
        thMidT.y-=dip*0.6;thMidT.z-=dip*0.8+shake*1.1;
        thTipT.y-=dip*0.5;thTipT.z-=dip*0.9+shake*1.8;
      }else if(splayT>=0.22&&splayT<1.35){
        const wob=Math.sin((splayT-0.22)*11)*0.75;
        palmT.x+=wob*0.4;palmT.y+=0.9;
        wristT.x+=wob*0.2;wristT.y+=0.4;
      }else if(splayT<0.22){
        palmT.y+=1.1;wristT.y+=0.6;
      }
    }
    if(!nvHandSt.fingers){
      nvHandSt.fingers=ht.fingers.map(fg=>({f:fg.f,down:fg.down?1:0,barre:fg.barre,barreZ0:fg.barreZ0,barreZ1:fg.barreZ1,off:fg.off,mcp:{...fg.mcp},pip:{...fg.pip},dip:{...fg.dip},tip:{...fg.tip}}));
      nvHandSt.metacarpals=ht.metacarpals.map(mc=>({f:mc.f,from:{...mc.from},to:{...mc.to}}));
      nvHandSt.thumb={down:ht.thumb.down?1:0,base:{...ht.thumb.base},mid:{...ht.thumb.mid},tip:{...ht.thumb.tip}};
      nvHandSt.palm={...ht.palm};
      nvHandSt.wrist={...ht.wrist};
    }else{
      if(nvEasePt(nvHandSt.palm,palmT,hk))easing=true;
      if(nvEasePt(nvHandSt.wrist,wristT,hk))easing=true;
      if(nvEasePt(nvHandSt.thumb.base,thBaseT,hk))easing=true;
      if(nvEasePt(nvHandSt.thumb.mid,thMidT,hk))easing=true;
      if(nvEasePt(nvHandSt.thumb.tip,thTipT,hk))easing=true;
      const td=nvEase(nvHandSt.thumb.down||0,ht.thumb.down?1:0,rm?1:Math.min(1,dt*16));
      if(td!==(ht.thumb.down?1:0))easing=true;
      nvHandSt.thumb.down=td;
      // 3 subtle idle animations cycled softly when waiting to play:
      // 1) Breathing hover wave, 2) Playful finger-drum ripple (1->2->3->4), 3) Quick stretch & relax
      const cycle=nvIdleT%18;
      for(let i=0;i<4;i++){
        const curM=nvHandSt.metacarpals[i],tgtM=ht.metacarpals[i];
        if(nvEasePt(curM.from,tgtM.from,hk))easing=true;
        if(nvEasePt(curM.to,tgtM.to,hk))easing=true;
        const curF=nvHandSt.fingers[i],tgtF=ht.fingers[i];
        curF.barre=tgtF.barre;curF.barreZ0=tgtF.barreZ0;curF.barreZ1=tgtF.barreZ1;curF.off=tgtF.off;
        let tipT={...tgtF.tip},dipT={...tgtF.dip},pipT={...tgtF.pip};
        if(idleActive&&!tgtF.down){
          // Anim 1: gentle breathing wave (continuous)
          const breath=Math.sin(nvIdleT*2.1+i*0.55)*0.22;
          tipT.y+=breath;dipT.y+=breath*0.65;pipT.y+=breath*0.4;
          // Anim 2: playful impatient finger drum (seconds 5..8 of every 18s cycle)
          if(cycle>=5&&cycle<8.2){
            const ph=(cycle-5)-i*0.28;
            if(ph>0&&ph<0.55){
              const tap=Math.sin((ph/0.55)*Math.PI);
              tipT.y-=tap*1.05;dipT.y-=tap*0.55;
            }
          }
          // Anim 3: subtle musician hand stretch (seconds 12..15 of every 18s cycle)
          if(cycle>=12&&cycle<15){
            const stAmt=Math.sin(((cycle-12)/3)*Math.PI);
            const spread=(i-1.5)*0.48*stAmt;
            tipT.x+=spread;dipT.x+=spread*0.6;
            tipT.y+=stAmt*0.35;
          }
        }
        // Extended confused "can't reach" animation:
        // 0..0.7s reach & wiggle, 0.7..1.4s stunned wide-open freeze, 1.4..2.3s scratch neighbor finger
        if(nvConfuse&&curF.f===nvConfuse.f){
          easing=true;
          const ct=nowS-nvConfuse.t0;
          const nb=nvHandSt.fingers[curF.f===4?2:1];
          if(ct<0.7){
            const dir=curF.f===4?1:-1;
            const wig=Math.sin(ct*34)*0.52;
            tipT={x:tgtF.tip.x+dir*2.3+wig*0.5,y:tgtF.tip.y-0.5+Math.abs(wig)*0.55,z:tgtF.tip.z+wig*0.35};
            dipT={x:tgtF.dip.x+dir*1.4+wig*0.3,y:tgtF.dip.y-0.25,z:tgtF.dip.z+wig*0.2};
            pipT={x:tgtF.pip.x+dir*0.7,y:tgtF.pip.y,z:tgtF.pip.z};
          }else if(ct<1.4){
            // Stunned open freeze
            const dir=curF.f===4?1:-1;
            tipT={x:tgtF.tip.x+dir*1.2,y:tgtF.tip.y+2.2,z:tgtF.tip.z-0.8};
            dipT={x:tgtF.dip.x+dir*0.8,y:tgtF.dip.y+1.4,z:tgtF.dip.z-0.4};
            pipT={x:tgtF.pip.x+dir*0.4,y:tgtF.pip.y+0.7,z:tgtF.pip.z-0.2};
          }else if(nb){
            const sc=Math.sin((ct-1.4)*24)*0.48;
            tipT={x:nb.pip.x+sc*0.45,y:nb.pip.y+0.55+Math.abs(sc)*0.32,z:nb.pip.z+0.25};
            dipT={x:(tipT.x+tgtF.pip.x)/2,y:tipT.y+0.68,z:(tipT.z+tgtF.pip.z)/2};
          }
        }
        // Exhausted keyboard-smash animation: snap open -> drunk wobble -> deep forearm-twist shake behind neck -> relief
        if(nvSplay){
          const sp=(i-1.5)*1.25;
          if(splayT<0.22){
            // Snap wide open
            tipT={x:tgtF.mcp.x+sp*1.5,y:tgtF.mcp.y+2.6,z:tgtF.mcp.z-2.2};
            dipT={x:tgtF.mcp.x+sp*1.1,y:tgtF.mcp.y+1.8,z:tgtF.mcp.z-1.4};
            pipT={x:tgtF.mcp.x+sp*0.65,y:tgtF.mcp.y+0.9,z:tgtF.mcp.z-0.7};
          }else if(splayT<1.35){
            // Drunk wobble
            const w=Math.sin((splayT-0.22)*14+i*1.35);
            const w2=Math.cos((splayT-0.22)*10+i*0.9);
            tipT={x:tgtF.mcp.x+sp*1.3+w*0.9,y:tgtF.mcp.y+2.1+w2*0.8,z:tgtF.mcp.z-1.8+w*0.6};
            dipT={x:tgtF.mcp.x+sp*0.9+w*0.5,y:tgtF.mcp.y+1.4+w2*0.4,z:tgtF.mcp.z-1.1+w*0.3};
          }else if(splayT<2.65){
            // Deep shake behind the neck with palm flipped down
            const st=(splayT-1.35)/1.3;
            const env=Math.sin(st*Math.PI);
            const sh=Math.sin((splayT-1.35)*22+i*0.4)*env;
            const dip=env*6.2;
            tipT={x:tgtF.mcp.x+sp*0.9+sh*2.4,y:tgtF.mcp.y-dip*0.6+sh*0.9,z:tgtF.mcp.z-dip*1.05+sh*1.1};
            dipT={x:tgtF.mcp.x+sp*0.7+sh*1.6,y:tgtF.mcp.y-dip*0.62,z:tgtF.mcp.z-dip*0.95+sh*0.6};
            pipT={x:tgtF.mcp.x+sp*0.45+sh*0.9,y:tgtF.mcp.y-dip*0.64,z:tgtF.mcp.z-dip*0.85};
          }else{
            // Wide-open relief before settling back
            const r=1-(splayT-2.65)/0.55;
            tipT={x:tgtF.tip.x+sp*0.9*r,y:tgtF.tip.y+1.6*r,z:tgtF.tip.z-0.9*r};
            dipT={x:tgtF.dip.x+sp*0.5*r,y:tgtF.dip.y+1.0*r,z:tgtF.dip.z-0.5*r};
          }
        }
        // Direct rigid joint easing (zero artificial noodle hop distortion)
        if(nvEasePt(curF.mcp,tgtF.mcp,hk))easing=true;
        if(nvEasePt(curF.pip,pipT,hk))easing=true;
        if(nvEasePt(curF.dip,dipT,hk))easing=true;
        if(nvEasePt(curF.tip,tipT,hk))easing=true;
        const dn=nvEase(curF.down,tgtF.down?1:0,rm?1:Math.min(1,dt*16));
        if(dn!==(tgtF.down?1:0))easing=true;
        curF.down=dn;
      }
    }
    nvHandSt.on=nvEase(nvHandSt.on,1,rm?1:Math.min(1,dt*8));
    if(nvHandSt.on!==1)easing=true;
  }else{
    nvHandSt.on=rm?0:nvEase(nvHandSt.on,0,Math.min(1,dt*6));
    if(nvHandSt.on<0.01){nvHandSt.on=0;nvHandSt.fingers=null}
    if(nvHandSt.on!==0)easing=true;
  }
  return nvMoving({blend:NVC.blend,amp:NVC.amp,ampTo,lit:nvFlashes.length,playing:nvPlaying&&!nvWt,easing});
}
function nvFrame(tm){nvRAF=0;if(!pOpen){nvLast=0;return}
  const dt=nvLast?Math.min(.05,(tm-nvLast)/1000):0;nvLast=tm;
  const more=nvStep(dt);nvDraw(tm);
  if(more)nvRAF=requestAnimationFrame(nvFrame);else nvLast=0}
/* the studio komuz: geometry and camera from KNeck; world x along the neck from the nut, y up, z toward the player */
const nvGrain=Array.from({length:46},(_,i)=>({z:(Math.sin(i*12.9898)*43758.5453%1+1)%1*2-1,x0:-12+((i*37)%30),x1:62+((i*53)%40),a:.05+((i*7)%5)*.02}));
const NV_DOTS=[2,4,5,7,9,12]; // the painted dots on the Play-mode neck: the octave at 12, none at 13
function nvDraw(tm){
  const O=nvOut,cv=O?O.cv:$('nvNeck'),g=cv.getContext('2d'),W=O?O.W:nvW,H=O?O.H:nvH;if(!W||!H)return;
  const cam=O?O.cam:nvCamAt(tm);if(!O)nvCamera=cam;
  const K=KNeck,P=(x,y,z)=>K.project(cam,x,y,z),half=K.halfW,sz=K.stringZ,noteX=K.noteX,J=K.JOINT;
  const rm=RM.matches,t=tm/1000,now=nvSec();
  const line=(a,b,w,c)=>{g.beginPath();g.moveTo(a.x,a.y);g.lineTo(b.x,b.y);g.lineWidth=w;g.strokeStyle=c;g.stroke()};
  const glowLine=(a,b,w,k)=>{g.save();g.lineCap='round';line(a,b,w+16,`rgba(232,135,95,${.08*k})`);line(a,b,w+8,`rgba(232,135,95,${.14*k})`);line(a,b,w,`rgba(232,135,95,${.45*k})`);line(a,b,2.4,`rgba(255,226,200,${.95*k})`);g.restore()};
  const path=ps=>{g.beginPath();ps.forEach((p,i)=>i?g.lineTo(p.x,p.y):g.moveTo(p.x,p.y));g.closePath()};
  const poly=(ps,fill)=>{path(ps);g.fillStyle=fill;g.fill()};
  const flat=(pts,y)=>pts.map(([x,z])=>P(x,y||0,z));
  const circ=(cx,cz,r,n)=>Array.from({length:n||28},(_,i)=>{const a=i/(n||28)*Math.PI*2;return [cx+Math.cos(a)*r,cz+Math.sin(a)*r]});
  const D=O?O.dpr:nvDPR,BG=O?O.bg:nvBgC;g.setTransform(D,0,0,D,0,0);g.clearRect(0,0,W,H);
  // studio backdrop: charcoal, lit from above
  if(BG&&BG.width)g.drawImage(BG,0,0,W,H);
  else{const vg=g.createRadialGradient(W*.55,H*.15,0,W*.5,H*.4,Math.max(W,H)*.9);vg.addColorStop(0,'#4B4A48');vg.addColorStop(.5,'#272625');vg.addColorStop(1,'#0F0F0E');g.fillStyle=vg;g.fillRect(0,0,W,H)}
  const X0=-K.HEAD,X1=K.END,BR=K.BRIDGE,TAIL=K.TAIL;
  // body (outline traced from a komuz drawing): about twice the neck's width at the joint, a narrow waist of dark wood,
  // then the light spruce top swelling into a round bottom, widest at the bridge; the ram's-horn inlay where it swells
  const bh=K.bodyHalf;
  const xsA=[];for(let x=J-1;x<X1;x+=.5)xsA.push(x);xsA.push(X1);
  const outline=[...xsA.map(x=>[x,-bh(x)]),...xsA.slice().reverse().map(x=>[x,bh(x)])];
  poly([...xsA.map(x=>P(x,0,bh(x))),...xsA.slice().reverse().map(x=>P(x,-5,bh(x)))],'#2E140A');
  const xs=J+(BR-J)*.56; // where the dark waist meets the spruce
  {const a=P(J,0,0),b=P(xs,0,0),gr=g.createLinearGradient(a.x,a.y,b.x,b.y);gr.addColorStop(0,'#6A2F1C');gr.addColorStop(1,'#7E3A22');path(flat(outline));g.fillStyle=gr;g.fill()}
  g.save();path(flat(outline));g.clip();
  for(const q of nvGrain){const zz=q.z*8;line(P(J,0,zz),P(xs,0,zz*1.05),1,`rgba(30,10,4,${q.a})`)}
  {const a=P(xs,0,0),b=P(xs+40,0,0),gr=g.createLinearGradient(a.x,a.y,b.x,b.y);gr.addColorStop(0,'#D59A55');gr.addColorStop(1,'#C2833F');
   path(flat([[xs,-20],[X1,-20],[X1,20],[xs,20]]));g.fillStyle=gr;g.fill()}
  for(let i=0;i<26;i++){const zz=-16+i*1.3+((i*7)%3)*.2;line(P(xs,0,zz),P(X1,0,zz+.3),1,`rgba(140,80,30,${.08+(i%4)*.03})`)}
  // кочкор мүйүз: a stem out of the dark wood with a ring at its tip; from it two horns sweep out and curl back on themselves,
  // a band that thins as it winds in, and a small curl below each
  const dark='#6E311D',spruce='#D39852';
  const horn=(cx,cz,sg,R0,turns,w0)=>{const n=64,out=[],inn=[];
    for(let i=0;i<=n;i++){const th=i/n*turns*Math.PI*2,R=R0*Math.exp(-.2*th),w=w0*Math.exp(-.28*th)+.1,a=-Math.PI/2+th;
      const c=Math.cos(a),s=Math.sin(a);out.push([cx+c*(R+w),sg*(cz+s*(R+w))]);inn.push([cx+c*(R-w),sg*(cz+s*(R-w))])}
    path(flat([...out,...inn.reverse()]));g.fillStyle=dark;g.fill()};
  path(flat([[xs-1,-.6],[xs+2.4,-.4],[xs+2.4,.4],[xs-1,.6]]));g.fillStyle=dark;g.fill();
  for(const sg of [-1,1]){horn(xs+2.6,3.1,sg,2.7,1.35,.72);horn(xs+.4,6.6,sg,1.2,1.15,.34)}
  path(flat(circ(xs+2.6,0,.95)));g.fillStyle=dark;g.fill();path(flat(circ(xs+2.6,0,.44)));g.fillStyle=spruce;g.fill();
  // black leather strap over the bottom, the strings tied to its top
  path(flat([[TAIL-3,-1.5],[X1,-2.2],[X1,2.2],[TAIL-3,1.5]]));g.fillStyle='#161110';g.fill();
  g.restore();
  // bridge
  poly([P(BR-.8,1.6,-3.6),P(BR+.8,1.6,-3.6),P(BR+.8,1.6,3.6),P(BR-.8,1.6,3.6)],'#B07A45');poly([P(BR-.8,0,3.6),P(BR+.8,0,3.6),P(BR+.8,1.6,3.6),P(BR-.8,1.6,3.6)],'#5E3418');
  // Pass 1 of the 3D rigid-bone skeletal hand (BEHIND/UNDERNEATH the neck):
  // Wrist carpus block + 4 metacarpal bones fanning cleanly to the knuckle sockets
  const nvHandBehind=!!(nvSplay&&(now-nvSplay.t0)>=1.35&&(now-nvSplay.t0)<2.65);
  const drawHandDigits=()=>{
    if(!O&&NV.hand&&nvHandSt.on>.01&&nvHandSt.fingers&&nvHandSt.thumb){
      const ha=nvHandSt.on,fgs=nvHandSt.fingers,th=nvHandSt.thumb,st=nvHandMode();
      const FCOLS=['','#D95F3B','#4C9668','#DC9B35','#4A7EC0'];
      // 1. Contact shadows on the fretboard under active pressing fingertips (only when in front of the neck)
      if(!nvHandBehind){
        for(const fg of fgs){
          if(fg.down<0.15)continue;
          if(fg.barre){
            const bx=noteX(fg.off);
            const s0=P(bx,0.06,fg.barreZ0-0.15),s1=P(bx,0.06,fg.barreZ1+0.15);
            g.save();g.lineCap='round';g.globalAlpha=ha*fg.down*0.42;
            g.strokeStyle='#120804';g.lineWidth=Math.max(9,s0.k*1.3);
            g.beginPath();g.moveTo(s0.x,s0.y);g.lineTo(s1.x,s1.y);g.stroke();
            g.restore();
          }else{
            const sh=P(fg.tip.x,0.06,fg.tip.z),sr=Math.max(5.5,sh.k*1.05);
            g.save();g.globalAlpha=ha*fg.down*(st===2?0.28:0.44);
            g.fillStyle='#120804';g.beginPath();g.ellipse(sh.x,sh.y,sr*1.15,sr*0.65,0,0,Math.PI*2);g.fill();
            g.restore();
          }
        }
        if((th.down||0)>0.15){
          const ts=P(th.tip.x,0.08,th.tip.z),sr=Math.max(5,ts.k*1.05);
          g.save();g.globalAlpha=ha*th.down*0.38;
          g.fillStyle='#120804';g.beginPath();g.ellipse(ts.x,ts.y,sr*1.2,sr*0.65,0,0,Math.PI*2);g.fill();
          g.restore();
        }
      }
      // 2. Render each rigid bone segment (proximal, middle, distal) + spherical knuckle/hinge joints, sorted back-to-front
      const boneSegs=[];
      const joints=[];
      const pushChain=(pts,rBase,rTip,act,fNum,isThumb)=>{
        for(let i=0;i<pts.length-1;i++){
          const a=pts[i],b=pts[i+1];
          const u=(i+0.5)/(pts.length-1);
          const w=2*(rBase*(1-u)+rTip*u);
          boneSegs.push({zc:(a.zc+b.zc)/2,a,b,w,act,fNum,isThumb});
        }
        for(let i=0;i<pts.length;i++){
          const p=pts[i],u=i/(pts.length-1);
          const r=(rBase*(1-u)+rTip*u)*(i===pts.length-1?1.02:1.12);
          joints.push({zc:p.zc,p,r,act,fNum,isThumb,isTip:i===pts.length-1});
        }
      };
      const tb=P(th.base.x,th.base.y,th.base.z),tm2=P(th.mid.x,th.mid.y,th.mid.z),tt=P(th.tip.x,th.tip.y,th.tip.z);
      pushChain([tb,tm2,tt],Math.max(4.4,tb.k*0.62),Math.max(3.6,tt.k*0.50),th.down||0,0,true);
      for(const fg of fgs){
        const a0=P(fg.mcp.x,fg.mcp.y,fg.mcp.z),a1=P(fg.pip.x,fg.pip.y,fg.pip.z),a2=P(fg.dip.x,fg.dip.y,fg.dip.z),a3=P(fg.tip.x,fg.tip.y,fg.tip.z);
        const scale=fg.f===4?0.84:fg.f===1?0.96:1.0;
        pushChain([a0,a1,a2,a3],Math.max(3.8,a0.k*0.52*scale),Math.max(3.0,a3.k*0.42*scale),fg.down,fg.f,false);
      }
      boneSegs.sort((u,v)=>v.zc-u.zc);
      joints.sort((u,v)=>v.zc-u.zc);
      g.save();g.lineCap='round';
      for(const bs of boneSegs){
        const act=bs.act>0.5;
        g.globalAlpha=ha*(nvHandBehind?0.68:1)*(bs.isThumb?(act?0.95:0.58):(act?0.96:0.46));
        g.strokeStyle=st===2
          ?(act?'rgba(255,216,184,0.92)':'rgba(245,232,216,0.48)')
          :(act?'rgba(255,238,220,0.45)':'rgba(245,232,216,0.22)');
        g.lineWidth=bs.w+2.0;
        g.beginPath();g.moveTo(bs.a.x,bs.a.y);g.lineTo(bs.b.x,bs.b.y);g.stroke();
        const gr=g.createLinearGradient(bs.a.x,bs.a.y,bs.b.x,bs.b.y);
        if(st===2){
          if(act){gr.addColorStop(0,'#D9946A');gr.addColorStop(1,'#F4BE96')}
          else{gr.addColorStop(0,'rgba(245,232,216,0.28)');gr.addColorStop(1,'rgba(245,232,216,0.42)')}
        }else{
          if(act){gr.addColorStop(0,'#52423A');gr.addColorStop(1,'#735D52')}
          else{gr.addColorStop(0,'#392E29');gr.addColorStop(1,'#4F4039')}
        }
        g.strokeStyle=gr;g.lineWidth=bs.w;
        g.beginPath();g.moveTo(bs.a.x,bs.a.y);g.lineTo(bs.b.x,bs.b.y);g.stroke();
      }
      for(const j of joints){
        const act=j.act>0.5;
        g.globalAlpha=ha*(nvHandBehind?0.68:1)*(j.isThumb?(act?0.96:0.62):(act?0.98:0.50));
        if(j.isTip){
          const col=j.isThumb?'#C96A42':(FCOLS[j.fNum]||'#E8875F');
          g.fillStyle=st===2?(act?'#FFE8D4':'rgba(245,232,216,0.52)'):col;
          g.beginPath();g.arc(j.p.x,j.p.y,j.r*(act?1.35:0.95),0,Math.PI*2);g.fill();
          if(act){
            g.strokeStyle=st===2?'#8A3B2E':'#FFF4EA';g.lineWidth=1.8;g.stroke();
            g.fillStyle=st===2?'#2B150C':'#FFF';
            g.font=`700 ${Math.max(9,Math.min(12,j.r*1.55))}px ${nvFont}`;
            g.fillText(j.isThumb?'T':String(j.fNum),j.p.x,j.p.y+0.5);
          }
        }else{
          g.fillStyle=st===2?(act?'#F5CCA8':'rgba(245,232,216,0.58)'):(act?'#8C7466':'#5B4B43');
          g.beginPath();g.arc(j.p.x,j.p.y,j.r*0.92,0,Math.PI*2);g.fill();
          g.strokeStyle=st===2?'rgba(255,244,232,0.55)':'rgba(245,232,216,0.22)';
          g.lineWidth=1;g.stroke();
        }
      }
      if(nvConfuse&&nvHandSt.fingers){
        const cf=nvHandSt.fingers[nvConfuse.f-1];
        if(cf){
          const ct=now-nvConfuse.t0;
          if(ct>1.25&&ct<NV_CONFUSE_DUR){
            const fade=ct<1.45?(ct-1.25)/0.2:ct>NV_CONFUSE_DUR-0.25?(NV_CONFUSE_DUR-ct)/0.25:1;
            const qp=P(cf.tip.x,cf.tip.y+2.2,cf.tip.z);
            g.save();g.globalAlpha=Math.max(0,Math.min(1,fade))*ha;
            g.fillStyle='#F1E7D8';g.beginPath();g.arc(qp.x,qp.y-10,10,0,Math.PI*2);g.fill();
            g.fillStyle='#8A3B2E';g.font=`700 13px ${nvFont}`;
            g.fillText('?',qp.x,qp.y-9.5);
            g.restore();
          }
        }
      }
      g.restore();
    }
  };
  if(nvHandBehind)drawHandDigits();
  if(!O&&NV.hand&&nvHandSt.on>.01&&nvHandSt.metacarpals&&nvHandSt.wrist){
    const ha=nvHandSt.on,mcs=nvHandSt.metacarpals,wr=nvHandSt.wrist,st=nvHandMode();
    const wP=P(wr.x,wr.y,wr.z);
    g.save();g.lineCap='round';
    // Translucent palm envelope around the metacarpals
    const mcps=mcs.map(mc=>P(mc.to.x,mc.to.y,mc.to.z));
    const froms=mcs.map(mc=>P(mc.from.x,mc.from.y,mc.from.z));
    g.globalAlpha=ha*(st===2?0.24:0.52);
    g.fillStyle=st===2?'rgba(241,231,216,0.28)':'#332823';
    g.beginPath();
    g.moveTo(froms[0].x,froms[0].y);
    g.lineTo(mcps[0].x,mcps[0].y);
    for(let i=1;i<4;i++)g.lineTo(mcps[i].x,mcps[i].y);
    g.lineTo(froms[3].x,froms[3].y);
    g.closePath();g.fill();
    // Draw the 4 rigid metacarpal bones + wrist carpus joints
    for(let i=0;i<4;i++){
      const a=froms[i],b=mcps[i],bw=Math.max(4,(a.k+b.k)*0.34);
      g.globalAlpha=ha*(st===2?0.58:0.84);
      g.strokeStyle=st===2?'rgba(245,232,216,0.52)':'#58463E';
      g.lineWidth=bw;
      g.beginPath();g.moveTo(a.x,a.y);g.lineTo(b.x,b.y);g.stroke();
      g.fillStyle=st===2?'rgba(255,244,232,0.72)':'#7A6358';
      g.beginPath();g.arc(b.x,b.y,bw*0.58,0,Math.PI*2);g.fill();
    }
    // Wrist joint bar
    g.globalAlpha=ha*(st===2?0.45:0.75);
    g.strokeStyle=st===2?'rgba(245,232,216,0.44)':'#4E3E37';
    g.lineWidth=Math.max(7,wP.k*0.95);
    g.beginPath();g.moveTo(froms[0].x,froms[0].y);g.lineTo(froms[3].x,froms[3].y);g.stroke();
    g.restore();
  }
  // head: long and narrow with a rounded tip; the pegs (ears) stick out on the left as you face the komuz (the near side)
  const hh=half(0),tip=Array.from({length:13},(_,i)=>{const a=Math.PI/2+i/12*Math.PI;return [X0+hh+Math.cos(a)*hh,Math.sin(a)*hh]});
  poly(flat([[0,-hh],...tip.slice().reverse(),[0,hh]]),'#6C321E');
  poly([P(X0+hh,0,hh),P(0,0,hh),P(0,-3.4,hh),P(X0+hh,-3.4,hh)],'#3E1B0F');
  for(const px of [-4.4,-11.3,-17.3]){const a=P(px,-1.2,hh),b=P(px,-1.2,hh+1.7);line(a,b,Math.max(3,a.k*1.1),'#8D4D2C');g.fillStyle='#A0603A';g.beginPath();g.arc(b.x,b.y,Math.max(2.5,b.k*.9),0,7);g.fill()}
  poly([P(0,0,half(0)),P(J,0,half(J)),P(J,-3.4,half(J)),P(0,-3.4,half(0))],'#3E1B0F');
  const nb=[P(0,0,-half(0)),P(J,0,-half(J)),P(J,0,half(J)),P(0,0,half(0))];
  {const a=P(0,0,0),b=P(J,0,0),gr=g.createLinearGradient(a.x,a.y,b.x,b.y);gr.addColorStop(0,'#86452A');gr.addColorStop(1,'#7A3B22');poly(nb,gr)}
  g.save();path(nb);g.clip();
  for(const q of nvGrain){const zz=q.z*half(30);line(P(q.x0,0,zz),P(q.x1,0,zz+q.z*.4),1,`rgba(30,10,4,${q.a})`)}
  {const m=J*.45,a=P(m,0,-half(m)),b=P(m,0,half(m)),gr=g.createLinearGradient(a.x,a.y,b.x,b.y);gr.addColorStop(0,'rgba(255,214,170,0)');gr.addColorStop(.3,'rgba(255,214,170,.13)');gr.addColorStop(.55,'rgba(255,214,170,0)');poly(nb,gr)}
  // the komuz's small white dots, just below string 2
  for(const o of NV_DOTS){const x=noteX(o);path(flat(circ(x,K.dotZ(x),.42,16),.02));g.fillStyle='#F3ECE0';g.fill()}
  // position band (the window in use)
  const nums=NV.neck==='nums'; // Numbers: the plain semitone on the badge, no position band
  if(nvBand.on>.01&&!nums){const q=[P(nvBand.a,.05,-half(nvBand.a)),P(nvBand.b,.05,-half(nvBand.b)),P(nvBand.b,.05,half(nvBand.b)),P(nvBand.a,.05,half(nvBand.a))];
    poly(q,`rgba(255,196,150,${.20*nvBand.on})`);path(q);g.strokeStyle=`rgba(255,196,150,${.7*nvBand.on})`;g.lineWidth=1.5;g.stroke()}
  g.restore();
  // nut
  line(P(0,.3,-half(0)),P(0,.3,half(0)),Math.max(3,P(0,0,0).k*1.6),'#CFCFCB');line(P(.15,.5,-half(0)),P(.15,.5,half(0)),1,'rgba(255,255,255,.8)');
  // semitone numbers past the far edge, upright
  const win=(!nvPlaying&&nvFlashes.some(f=>f&&f.off>0))?nvFreeWin:(nvNow?nvNow.win:(NV.hand?nvFreeWin:null));
  g.textAlign='center';g.textBaseline='middle';
  if(!O)for(let o=1;o<=K.MAXO;o++){const p=P(noteX(o),1.2,-bh(noteX(o))-2.6),inW=win!=null&&o>=win&&o<=win+3;
    g.font=`${inW?600:400} ${Math.max(9,Math.min(15,p.k*2.4))}px ${nvFont}`;
    g.fillStyle=inW?'#F3C9B4':NV_DOTS.includes(o)?'rgba(241,231,216,.75)':'rgba(169,154,136,.6)';g.fillText(o,p.x,p.y)}
  if(win!=null&&nvBand.on>.01&&!nums){const p=P((nvBand.a+nvBand.b)/2,1.2,-half(20)-6.5);g.font=`500 13px ${nvFont}`;g.fillStyle=`rgba(232,135,95,${nvBand.on})`;g.fillText('Position '+posTag(win),p.x,p.y)}
  // strings
  for(let s=1;s<=3;s++){const p0=P(0,.35,sz(s,0)),p1=P(BR,1.7,sz(s,BR)),p2=P(TAIL,.3,sz(s,BR)*.6);line(p1,p2,1.2,'rgba(236,224,204,.7)');line(p0,p1,s===2?2:1.6,'rgba(236,224,204,.85)');line(p0,p1,.6,'rgba(255,255,255,.5)')}
  // an open string keeps its marks at the nut, and the whole string glows (below)
  const at=n=>{const x=noteX(n.off);return P(x,.4,sz(n.s,x))};
  // the song: faint rings on the notes after the next, an arc to the next, a glow and the finger number on the note in hand
  const cur=nvNow&&nvNow.cur,nxt=nvNow?nvNow.next:[];
  // Every active string (open OR fretted) glows from the pressing finger (or nut if open) all the way down to the bridge
  const glowFrom=(s,off,w,k)=>{const x0=off>0?noteX(off):0,y0=0.35+(x0/BR)*(1.7-0.35);glowLine(P(x0,y0,sz(s,x0)),P(BR,1.7,sz(s,BR)),w,k)};
  if(cur)for(const x of [cur,...(cur.ex||[])]){const pl=nvPulse(nvGlow,rm);glowFrom(x.s,x.off,6+pl*3,1)}
  if(cur){
    // the next two notes: an arc and a ring to each, the farther one 50% more transparent; drawn farthest first
    [1,0].forEach(j=>{const n=nxt[j];if(!n)return;const a=j?.5:1,p=at(j?nxt[0]:cur),q=at(n),d=Math.hypot(p.x-q.x,p.y-q.y);
      if(d>4){const up=nvPortrait(),mx=up?Math.min(p.x,q.x)-30-d*.25:(p.x+q.x)/2,my=up?(p.y+q.y)/2:Math.min(p.y,q.y)-30-d*.25;
        g.save();g.setLineDash([4,5]);g.lineDashOffset=rm?0:-t*20;g.beginPath();g.moveTo(p.x,p.y-8);g.quadraticCurveTo(mx,my,q.x,q.y-8);g.strokeStyle=`rgba(241,231,216,${.55*a})`;g.lineWidth=1.5;g.stroke();g.restore()}
      g.beginPath();g.arc(q.x,q.y,Math.max(6,q.k*1.2),0,7);g.strokeStyle=`rgba(232,135,95,${.8*a})`;g.lineWidth=2;g.stroke()});
    // chord tones played with it: their own glow and a smaller finger number
    for(const x of cur.ex||[]){const p=at(x),r=Math.max(7,p.k*1.4);
      const gr=g.createRadialGradient(p.x,p.y,0,p.x,p.y,r*2.3);gr.addColorStop(0,'rgba(255,190,140,.85)');gr.addColorStop(.35,'rgba(232,135,95,.45)');gr.addColorStop(1,'rgba(232,135,95,0)');
      g.fillStyle=gr;g.beginPath();g.arc(p.x,p.y,r*2.3,0,7);g.fill();g.fillStyle='#FFE3CF';g.beginPath();g.arc(p.x,p.y,r*.5,0,7);g.fill();
      const by=p.y+30;line({x:p.x,y:p.y+r*.6},{x:p.x,y:by-10},1,'rgba(241,231,216,.4)');
      g.fillStyle='#F1E7D8';g.beginPath();g.arc(p.x,by,10,0,7);g.fill();g.fillStyle='#14110F';g.font=`600 12px ${nvFont}`;g.fillText(nums?x.off:(x.f||0),p.x,by+.5)}
    const p=at(cur),pulse=nvPulse(nvGlow,rm),r=Math.max(8,p.k*1.6)*(1+pulse*.5);
    const gr=g.createRadialGradient(p.x,p.y,0,p.x,p.y,r*2.6);gr.addColorStop(0,'rgba(255,190,140,.95)');gr.addColorStop(.35,'rgba(232,135,95,.55)');gr.addColorStop(1,'rgba(232,135,95,0)');
    g.fillStyle=gr;g.beginPath();g.arc(p.x,p.y,r*2.6,0,7);g.fill();
    g.fillStyle='#FFE3CF';g.beginPath();g.arc(p.x,p.y,r*.55,0,7);g.fill();
    const by=Math.max(18,p.y-44-pulse*6);line({x:p.x,y:p.y-r*.6},{x:p.x,y:by+13},1,'rgba(241,231,216,.45)');
    g.fillStyle='#F1E7D8';g.beginPath();g.arc(p.x,by,13,0,7);g.fill();
    g.fillStyle='#14110F';g.font=`600 14px ${nvFont}`;g.fillText(nums?cur.off:(cur.f===0?'0':cur.f),p.x,by+.5)}
  // pressed spots: a short glow, the vibrating string from finger to bridge, and the note's name above it
  for(const f of nvFlashes){const a=Math.max(0,1-(now-f.t0)/NV_FLASH),p=at(f),r=Math.max(7,p.k*1.4);
    glowFrom(f.s,f.off,6,a); // vibrating segment from the finger (or nut if open) down to the bridge
    const gr=g.createRadialGradient(p.x,p.y,0,p.x,p.y,r*2.4);gr.addColorStop(0,`rgba(255,236,214,${.95*a})`);gr.addColorStop(.4,`rgba(232,135,95,${.5*a})`);gr.addColorStop(1,'rgba(232,135,95,0)');
    g.fillStyle=gr;g.beginPath();g.arc(p.x,p.y,r*2.4,0,7);g.fill();
    g.fillStyle=`rgba(255,244,232,${a})`;g.beginPath();g.arc(p.x,p.y,r*.45,0,7);g.fill();
    if(NV.names){const tx=nm(tuning[f.s]+f.off),y=Math.max(14,p.y-r*1.6-10);g.font=`600 13px ${nvFont}`;const w=g.measureText(tx).width+14;
      g.fillStyle=`rgba(20,17,15,${.8*a})`;g.beginPath();g.roundRect?g.roundRect(p.x-w/2,y-11,w,22,11):g.rect(p.x-w/2,y-11,w,22);g.fill();
      g.fillStyle=`rgba(241,231,216,${a})`;g.fillText(tx,p.x,y+.5)}}
  // Pass 2 of the 3D rigid-bone skeletal hand (OVER the neck & strings when playing normally)
  if(!nvHandBehind)drawHandDigits();
  if(!O)nvDrawStrip();
}
/* the strip under the neck: the song's tab (or its notes on a staff) scrolling past a playhead, the same px per beat in both */
const nvPx=()=>Math.max(56,$('nvStripWrap').clientWidth/9);
function nvDrawStrip(){const wrap=$('nvStripWrap');if(!nvSong||wrap.hidden)return;
  const cv=$('nvStrip'),g=cv.getContext('2d'),W=wrap.clientWidth,H=wrap.clientHeight;if(!W||!H)return;
  const tl=nvSong.tl,o={ph:Math.min(.3*W,160),px:nvPx()},beat=nvWt&&nvPlaying?nvWaitB:nvBeat(),X=b=>KNeck.stripX(b,beat,o),cur=nvNow?nvNow.i:-1;
  const ink=k=>k===cur?'#F3C9B4':k<cur?'rgba(241,231,216,.4)':'#F1E7D8',font=(w,s)=>`${w} ${s}px ${nvFont}`;
  const vline=(x,y1,y2,c)=>{g.fillStyle=c;g.fillRect(Math.round(x)-.5,y1,1,y2-y1)};
  g.setTransform(nvDPR,0,0,nvDPR,0,0);g.clearRect(0,0,W,H);g.textBaseline='middle';
  if(NV.show==='sheet'){
    // one treble staff with the "8": written an octave above the sounding pitch, bottom line E (written dia 30), as on the Play screen
    // on a short strip the staff shrinks (sk = 1 on the full strip)
    const L=56,sp=nvStaffSp(H),sk=sp/9,bot=H/2+2*sp,y=d=>bot-(d-30)*sp/2,lc='rgba(241,231,216,.35)';
    for(let i=0;i<5;i++){g.fillStyle=lc;g.fillRect(16,bot-i*sp-.5,W-32,1)}
    g.fillStyle='#A99A88';g.textAlign='left';g.textBaseline='alphabetic';g.font=`${Math.round(44*sk)}px "Segoe UI Symbol","Noto Music",serif`;g.fillText('𝄞',18,bot+sp*.6);
    g.font=font(600,11);g.textAlign='center';g.fillText('8',29,bot+sp*2.9);g.textBaseline='middle';
    g.save();g.beginPath();g.rect(L-10,0,W-L+10,H);g.clip();
    for(const b of nvSong.bars){const x=X(b);if(x>L-10&&x<W)vline(x,bot-4*sp,bot,'rgba(241,231,216,.55)')}
    g.textAlign='left';g.font=font(400,11);g.fillStyle='#A99A88';for(const s of tl.secs){const x=X(s.b);if(x>-60&&x<W)g.fillText(s.name,x+3,12)}
    g.textAlign='center';
    tl.ev.forEach((e,k)=>{const x=X(e.b);if(x<L-10||x>W+10)return;const c=ink(k),hs=[e,...e.ex].map(n=>KNeck.writtenDia(n.m));
      for(const h of hs){const hy=y(h.dia);g.fillStyle=lc;
        for(let d=28;d>=h.dia;d-=2)g.fillRect(x-9,y(d)-.5,18,1);
        for(let d=40;d<=h.dia;d+=2)g.fillRect(x-9,y(d)-.5,18,1);
        g.save();g.translate(x,hy);g.rotate(-.35);g.beginPath();g.ellipse(0,0,5.6*sk,4*sk,0,0,7);
        if(e.d>=2){g.strokeStyle=c;g.lineWidth=1.6;g.stroke()}else{g.fillStyle=c;g.fill()}g.restore();
        if(h.flat){g.fillStyle=c;g.font=font(400,14);g.fillText('♭',x-13,hy-1)}}
      if(e.d<4){const ds=hs.map(h=>h.dia),lo=Math.min(...ds),hi=Math.max(...ds),up=(lo+hi)/2<34,sx=up?x+5*sk:x-5*sk;
        g.strokeStyle=c;g.lineWidth=1.2;g.beginPath();g.moveTo(sx,up?y(lo):y(hi));g.lineTo(sx,up?y(hi)-28*sk:y(lo)+28*sk);g.stroke()}
      if(k===cur){g.fillStyle=c;g.font=font(600,11);g.fillText(e.f+['','¹','²','³'][e.s],x,H-10)}});
    g.restore();
  }else{
    // three string lanes (1 on top, as in the tab), finger numbers, [position] where the window changes, section names
    const L=32,R=nvLanes(H),ly=s=>R.lanes[s-1],bx=R.box;
    g.textAlign='center';g.font=font(400,12);
    for(let s=1;s<=3;s++){g.fillStyle='#A99A88';g.fillText(String(s),16,ly(s));g.fillStyle='rgba(241,231,216,.16)';g.fillRect(L,ly(s)-.5,W-L-16,1)}
    g.save();g.beginPath();g.rect(L-10,0,W-L+10,H);g.clip();
    g.textAlign='left';g.font=font(400,11);g.fillStyle='#A99A88';for(const s of tl.secs){const x=X(s.b);if(x>-60&&x<W)g.fillText(s.name,x+3,R.sec)}
    // Fingers: finger numbers with the position marked where it changes; Numbers: the plain semitone on the string
    g.textAlign='center';let lastW=null;const nums=NV.show==='nums';
    tl.ev.forEach((e,k)=>{const x=X(e.b),vis=x>L-20&&x<W+20;
      if(!nums&&e.f>0&&e.w!==lastW){lastW=e.w;if(vis){g.fillStyle='#E8875F';g.font=font(500,11);g.fillText('['+posTag(e.w)+']',x,R.pos)}}
      if(!vis)return;const on=k===cur;
      for(const n of [e,...e.ex]){const yy=ly(n.s);g.fillStyle='#1C1815';g.fillRect(x-bx/2,yy-bx/2,bx,bx);
        g.font=font(on?600:500,on?16:14);g.fillStyle=ink(k);g.fillText(String(nums?n.off:n.f),x,yy+1)}});
    g.restore();
  }
  g.fillStyle='rgba(241,231,216,.9)';g.fillRect(o.ph-1,4,2,H-8);
}
/* both canvases follow the stage at the device pixel ratio (at most 2) */
function nvSize(){if(!pOpen)return;nvDPR=LITE?1:Math.min(2,window.devicePixelRatio||1);
  const st=$('nvStage'),sw=$('nvStripWrap'),c=$('nvNeck'),s=$('nvStrip');
  nvW=st.clientWidth;nvH=st.clientHeight;c.width=Math.round(nvW*nvDPR);c.height=Math.round(nvH*nvDPR);
  s.width=Math.round(sw.clientWidth*nvDPR);s.height=Math.round(sw.clientHeight*nvDPR);
  clearTimeout(nvBgT);if(!nvBgC)nvBgPaint();else nvBgT=setTimeout(()=>{nvBgPaint();nvKick()},200); // repaint the backdrop once resizing settles
  nvDraw(performance.now());nvKick()}
if(window.ResizeObserver){const ro=new ResizeObserver(()=>nvSize());ro.observe($('nvStage'));ro.observe($('nvStripWrap'))}else addEventListener('resize',nvSize);
/* pressing: each pointer is turned into a string and a semitone on the fingerboard; several at once */
(function(){const cv=$('nvNeck');
  const ptrs=new Map();let G=null;
  const two=()=>{const [a,b]=[...ptrs.values()];return {d:Math.hypot(a.x-b.x,a.y-b.y)||1,x:(a.x+b.x)/2,y:(a.y+b.y)/2}};
  cv.addEventListener('pointerdown',ev=>{if(!pOpen)return;ev.preventDefault();
    ptrs.set(ev.pointerId,{x:ev.clientX,y:ev.clientY});try{cv.setPointerCapture(ev.pointerId)}catch(_){}
    if(ptrs.size===2){const m=two();G={d0:m.d,z0:nvMag,x0:m.x,y0:m.y,lx:m.x,ly:m.y,moved:false}}
    const r=cv.getBoundingClientRect(),h=KNeck.hitNote(nvCamera||nvCamAt(performance.now()),ev.clientX-r.left,ev.clientY-r.top);
    if(!h)return;
    if(!nvReach(h)){nvTriggerConfuse(h.s,h.off);return}
    nvPtrHeld.set(ev.pointerId,{s:h.s,off:h.off});
    pluck(tuning[h.s]+h.off,0,h.s);nvFlash(h.s,h.off)});
  cv.addEventListener('pointermove',ev=>{if(!ptrs.has(ev.pointerId))return;ptrs.set(ev.pointerId,{x:ev.clientX,y:ev.clientY});
    if(!G||ptrs.size<2)return;const m=two();
    if(!G.moved){const zd=Math.abs(m.d-G.d0),pd=Math.hypot(m.x-G.x0,m.y-G.y0);if(zd<12&&pd<12)return;
      G.moved=true;G.mode=zd>pd?'zoom':'glide';G.lx=m.x;G.ly=m.y;G.d0=m.d;G.z0=nvMag}
    // pinch: zoom in or out (a finger-spread of 80% of the short side covers the whole range)
    if(G.mode==='zoom'){nvMag=Math.max(.6,Math.min(4,G.z0*m.d/G.d0));nvKick();return} // pinch: closer or farther, nothing else
    // glide: the neck follows the fingers along its length
    const c=nvCamera||nvCamAt(performance.now()),a=KNeck.project(c,c.tx,0,0),b=KNeck.project(c,c.tx+1,0,0),dx=b.x-a.x,dy=b.y-a.y,L2=dx*dx+dy*dy;
    if(L2>1e-6){nvPan-=((m.x-G.lx)*dx+(m.y-G.ly)*dy)/L2;nvPan=Math.max(-50,Math.min(70,nvPan))}
    G.lx=m.x;G.ly=m.y;nvKick()});
  const up=ev=>{ptrs.delete(ev.pointerId);nvPtrHeld.delete(ev.pointerId);if(ptrs.size<2)G=null;nvKick()};
  cv.addEventListener('pointerup',up);cv.addEventListener('pointercancel',up);
  cv.addEventListener('contextmenu',e=>e.preventDefault());
})();
function nvSync(){if(typeof nvTuneSync==="function")nvTuneSync();
  document.querySelectorAll('[data-nvview]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.nvview===NV.view)));
  document.querySelectorAll('[data-nvshow]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.nvshow===NV.show)));
  document.querySelectorAll('[data-nvneck]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.nvneck===NV.neck)));
  document.querySelectorAll('[data-nvbg]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.nvbg===NV.bg)));
  $('nvZoom').value=Math.round(NV.zoom*100);$('nvNames').checked=NV.names;$('nvHand').checked=NV.hand;$('nvReal').checked=soundMode==='komuz';
  document.querySelectorAll('[data-nvhs]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.nvhs===NV.handStyle)));
  if($('nvHandStyle'))$('nvHandStyle').hidden=!NV.hand}
function nvSetView(v){if(v===NV.view||!KNeck.VIEWS[v])return;nvPan=0;nvMag=1;NVC.from=nvView();NVC.to=KNeck.VIEWS[v];NVC.blend=0;NV.view=v;nvSave();nvSync();nvKick();if(typeof nvQCamSync==='function')nvQCamSync()}
document.querySelectorAll('[data-nvview]').forEach(b=>b.onclick=()=>nvSetView(b.dataset.nvview));
/* the painted backdrop (KLLaunch.backdrop), painted once per size and choice */
let nvBgC=null,nvBgKey='',nvBgT=0;
function nvBgPaint(){const k=NV.bg+'|'+nvW+'x'+nvH;if(k===nvBgKey)return;nvBgKey=k;
  if(NV.bg==='studio'||!window.KLLaunch||!KLLaunch.backdrop||!nvW||!nvH){nvBgC=null;return}
  const cv=document.createElement('canvas');cv.width=nvW;cv.height=nvH;try{KLLaunch.backdrop(cv.getContext('2d'),nvW,nvH,NV.bg);nvBgC=cv}catch(e){nvBgC=null}}
document.querySelectorAll('[data-nvbg]').forEach(b=>b.onclick=()=>{NV.bg=b.dataset.nvbg;nvSave();nvSync();nvBgPaint();nvKick()});
document.querySelectorAll('[data-nvneck]').forEach(b=>b.onclick=()=>{NV.neck=b.dataset.nvneck;nvSave();nvSync();nvKick()});
document.querySelectorAll('[data-nvshow]').forEach(b=>b.onclick=()=>{NV.show=b.dataset.nvshow;nvSave();nvSync();nvKick()});
$('nvZoom').oninput=()=>{NV.zoom=Number($('nvZoom').value)/100;nvSave();nvKick()};
$('nvNames').onchange=()=>{NV.names=$('nvNames').checked;nvSave();nvKick()};
$('nvHand').onchange=()=>{NV.hand=$('nvHand').checked;nvSave();nvSync();nvKick()};
document.querySelectorAll('[data-nvhs]').forEach(b=>b.onclick=()=>{NV.handStyle=b.dataset.nvhs;nvSave();nvSync();nvKick()});
$('nvReal').onchange=()=>setSound($('nvReal').checked?'komuz':'simple');
/* ---- play along: the song from the Play screen (staffNotes) on KNeck's beat clock, read against the audio clock.
   Playback is the Transport owner 'along'; a 25 ms timer queues the notes due in the next 0.2 s. ---- */
let nvSong=null,nvClock=KNeck.clock(100),nvAtI=-1,nvPrevK=-1,nvLoopOn=false;
const nvAudioNow=()=>ctx?ctx.currentTime:0;
const nvBeat=()=>nvSong?KNeck.beatAt(nvClock,nvAudioNow()):0;
const nvRng=()=>nvRange(nvSong.tl,$('nvSec').value);
function nvPlayUI(){icoText($('nvPlay'),nvPlaying?'pause':'play',nvPlaying?'Pause':'Play');icoText($('nvQPlay'),nvPlaying?'pause':'play',nvPlaying?'Pause':'Play');$('nvQPlay').hidden=$('nvQBack').hidden=$('nvQClose').hidden=$('nvSongCtl').hidden;{const o=$('nvQOpen'),has=!$('nvSongCtl').hidden;o.classList.toggle('nv-qplay',!has);o.classList.toggle('nv-qsm',has);o.setAttribute('aria-label',has?'Open another song':'Open a song');o.title=has?'Open another song':''}if(typeof nvQCamSync==='function')nvQCamSync()}
/* build the song from the current tab; with no notes, only the instrument shows */
/* chords: the same Melody only / Play together choice as the Play screen (chordMode), shown when the song has chords */
function nvChordSync(){const has=!!songMel&&songMel.some(x=>x[0].length>1);$('nvChord').hidden=!has;
  $('nvChord').querySelectorAll('[data-nvch]').forEach(b=>b.setAttribute('aria-pressed',String((chordMode==='together')===(b.dataset.nvch==='together'))))}
function nvSetChord(v){if((chordMode==='together')===(v==='together'))return;ensureMel();chordMode=v;renderTabs();saveDraft();nvLoad()}
document.querySelectorAll('[data-nvch]').forEach(b=>b.onclick=()=>nvSetChord(b.dataset.nvch));
function nvLoad(){nvStop();nvPan=0;nvChordSync();
  const tl=staffNotes.some(n=>!n.miss)?KNeck.timeline(staffNotes,{swing:player.swing?swT:null}):null;
  nvSong=tl?{title:songTitle(),tl,tuning:{...tuning},kOf:new Map(tl.ev.map((e,k)=>[e.i,k])),bars:nvBars(tl.len,songTs,songPickup,player.swing?swT:null)}:null;
  $('nvTempo').value=Number($('tempo').value)||100;$('nvTempoV').textContent=$('nvTempo').value;
  nvClock=KNeck.clock(Number($('nvTempo').value));nvAtI=-1;nvPrevK=-1;nvGlow=0;
  $('nvSec').innerHTML='<option value="">Whole song</option>'+(tl?tl.secs.map((s,k)=>`<option value="${k}">${escH(s.name)}</option>`).join(''):'');
  $('nvSec').hidden=!tl||!tl.secs.length;
  nvNow=tl?KNeck.at(tl,0):null;
  $('nvSongCtl').hidden=!tl;$('nvShow').hidden=!tl;$('nvStripWrap').hidden=!tl;nvPlayUI();
  nvTuneSync();nvSize()}
/* stops play-along (the Transport's onStop pauses the clock) */
function nvStop(){if(Transport.is('along'))Transport.stop();else nvStopped()}
function nvStopped(){if(nvSong)nvClock=KNeck.pause(nvClock,nvAudioNow());nvPlaying=false;nvPlayUI();nvKick()}
function nvPlay(){if(!nvSong||nvPlaying)return;const c=ac();if(!c)return;
  if(!Transport.is('along'))Transport.start('along',T=>T.onStop(nvStopped));
  const now=c.currentTime,r=nvRng(),b=KNeck.beatAt(nvClock,now);
  if(b<r.a||b>=r.b-1e-6)nvClock=KNeck.seek(nvClock,nvSong.tl,r.a,now);
  if(nvWt){const tl=nvSong.tl;nvClock=KNeck.seek(nvClock,tl,tl.ev[KNeck.at(tl,KNeck.beatAt(nvClock,now)).i].b,now);nvWaitB=nvClock.beat;nvWt.k=-1}
  else nvClock=KNeck.play(nvClock,now,nvSong.tl);
  nvPlaying=true;nvPrevK=-1;nvPlayUI();nvTick();nvKick()}
function nvPause(){if(!nvPlaying)return;nvClock=KNeck.pause(nvClock,nvAudioNow());nvPlaying=false;Transport.cut();nvPlayUI();nvKick()}
/* one tick: at the range end loop back (on time) or pause there; then sound the notes now due */
function nvTick(){if(!nvPlaying||!Transport.is('along'))return;
  if(nvWt)return nvWaitTick();
  const tl=nvSong.tl,now=nvAudioNow(),r=nvRng();
  if(KNeck.beatAt(nvClock,now+.03)>=r.b){const tEnd=now+(r.b-KNeck.beatAt(nvClock,now))*60/nvClock.bpm;
    if(nvLoopOn){nvClock=KNeck.seek(nvClock,tl,r.a,tEnd);nvPrevK=-1}
    else{nvClock=KNeck.pause(nvClock,tEnd);nvPlaying=false;nvPlayUI();nvKick();return}}
  const d=KNeck.due(nvClock,tl,now);nvClock=d.c;
  for(const q of d.notes){const k=nvSong.kOf.get(q.i);if(tl.ev[k].b<r.b-1e-9&&!nvLate(q.when,now))nvSound(k,Math.max(0,q.when-now))}
  Transport.timer(nvTick,25)}
/* Wait for me: the app stays silent (the mic would hear it) and holds the clock on the note until you play it */
var nvWt=null,nvWaitB=0;
function nvWaitSay(t){const e=$('nvWaitSay');if(e.textContent!==(t||''))e.textContent=t||'';e.hidden=!t}
const nvNoteName=m=>nm(m)+oct(m);
function nvWaitTick(){
  const w=nvWt,tl=nvSong.tl,r=nvRng(),k=KNeck.at(tl,nvBeat()).i,e=tl.ev[k],now=performance.now();
  if(k!==w.k){w.k=k;const pv=[tl.ev[k-1],tl.ev[k-2]].filter(Boolean).flatMap(p=>[p.m,...p.ex.map(x=>x.m)]);w.st=KNeck.waitStart([e.m,...e.ex.map(x=>x.m)],pv)}
  const hz=micHz(w);let en=0;for(const v of w.x)en+=v*v;
  w.st=KNeck.waitHear(w.st,hz,Math.sqrt(en/w.x.length),now);
  nvWaitSay((w.st.heard!=null?'Heard '+nvNoteName(w.st.heard)+' · ':'')+'Play '+nvNoteName(e.m));
  if(w.st.done){const nx=tl.ev[k+1];
    if(nx&&nx.b<r.b-1e-9)nvClock=KNeck.seek(nvClock,tl,nx.b,nvAudioNow());
    else if(nvLoopOn){nvClock=KNeck.seek(nvClock,tl,r.a,nvAudioNow());w.k=-1}
    else{nvClock=KNeck.seek(nvClock,tl,r.b,nvAudioNow());nvPlaying=false;nvPlayUI();nvWaitSay('Well played');nvKick();return}
    nvKick()}
  Transport.timer(nvTick,40)}
/* the mic opens only while the switch is on, and closes when you leave Play mode or the app */
async function nvWaitSet(on){const box=$('nvWait');
  if(!on){nvWaitOff();return}
  if(nvPlaying)nvPause();const c=ac(),no=t=>{box.checked=false;nvWaitSay(t);setTimeout(()=>{if(!nvWt)nvWaitSay('')},4000)};
  if(!c||!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia)return no('This browser can\'t use the microphone here');
  if(mic)stopMic();nvWaitSay('Asking for the microphone…');
  let stream;try{stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false}})}
  catch(err){return no(err&&err.name==='NotAllowedError'?'Microphone blocked, so Wait for me is off':'No microphone found, so Wait for me is off')}
  if(!box.checked||!pOpen){stream.getTracks().forEach(t=>t.stop());nvWaitSay('');return}
  const src=c.createMediaStreamSource(stream),an=c.createAnalyser();an.fftSize=4096;src.connect(an);
  const F=Math.max(1,Math.round(c.sampleRate/12000));
  nvWt={stream,src,an,F,buf:new Float32Array(an.fftSize),x:new Float32Array(Math.floor(an.fftSize/F)),sr:c.sampleRate/F,k:-1,st:null};
  nvWaitSay(nvSong?'Press play, then play each note':'Open a song, then press play')}
function nvWaitOff(){const w=nvWt;if(nvPlaying&&w)nvPause();nvWt=null;$('nvWait').checked=false;nvWaitSay('');
  if(w){try{w.src.disconnect()}catch(e){}w.stream.getTracks().forEach(t=>t.stop())}}
$('nvWait').onchange=e=>nvWaitSet(e.target.checked);
document.addEventListener('visibilitychange',()=>{if(document.hidden)nvWaitOff()});
/* a note as the tab says: a slide from the note just played on the same string glides, else a pluck; chord tones pluck */
function nvSound(k,dt){const ev=nvSong.tl.ev,e=ev[k],p=ev[k-1],sl=p&&p.sl&&p.s===e.s&&nvPrevK===k-1?t=>glide(e.m,t,e.s,Math.min(.12,p.d*30/nvClock.bpm)):null;
  if(strumMode!=='pluck'){if(nvSong.grid==null)nvSong.grid=strumGrid(ev.map(x=>x.d));stroke(e,dt,e.b,nvSong.grid,sl)}
  else{if(sl)sl(dt);else pluck(e.m,dt,e.s);e.ex.forEach(x=>pluck(x.m,dt,x.s))}nvPrevK=k}
/* move the clock; while playing the queued notes are cut and queued again from there */
function nvSeek(beat){const r=nvRng(),now=nvAudioNow();
  nvClock=KNeck.seek(nvClock,nvSong.tl,Math.max(r.a,Math.min(r.b,beat)),now);
  if(nvPlaying){Transport.cut();nvPrevK=-1;nvTick()}nvKick()}
$('nvPlay').onclick=()=>nvPlaying?nvPause():nvPlay();
/* quick bar on the stage: back, play and camera stay in reach with the menu closed */
$('nvQPlay').onclick=()=>nvPlaying?nvPause():nvPlay();
$('nvQBack').onclick=()=>nvSeek(nvRng().a);
$('nvQOpen').onclick=()=>nvLib(true);
/* Close the song: back to the bare komuz (no finger marks, no strip); the Tab screen goes back to Choose a song too */
$('nvQClose').onclick=()=>{nvStop();$('tabInput').value='';songMel=null;songScore=null;songTs=null;songPickup=0;$('songTitle').value='';refreshView();nvLoad();$('nvQOpen').focus()};
const NV_CAMS=[['side','Across'],['rise','Up the neck'],['front','From the front']];
function nvQCamSync(){const c=NV_CAMS.find(x=>x[0]===NV.view)||NV_CAMS[0];$('nvQCamL').textContent=c[1];$('nvQCam').setAttribute('aria-label','Camera: '+c[1]+'. Change the camera')}
$('nvQCam').onclick=()=>{const i=NV_CAMS.findIndex(x=>x[0]===NV.view);nvSetView(NV_CAMS[(i+1)%NV_CAMS.length][0]);nvQCamSync()};
/* clean view for screen capture: every control hidden; "neck" also hides the tab strip. A faint eye button (top right) or Esc brings them back */
function nvCleanMenu(on){$('nvCleanMenu').hidden=!on;$('nvQClean').setAttribute('aria-expanded',on)}
$('nvQClean').onclick=e=>{e.stopPropagation();nvCleanMenu($('nvCleanMenu').hidden)};
document.addEventListener('pointerdown',e=>{if(!$('nvCleanMenu').hidden&&!e.target.closest('.nv-qwrap'))nvCleanMenu(false)});
function nvClean(kind){const pl=$('play');nvCleanMenu(false);if(typeof nvPanel==='function'&&!$('nvPanel').hidden)nvPanel(false);
  pl.classList.toggle('nv-clean',!!kind);pl.classList.toggle('nv-clean-neck',kind==='neck');
  if(!kind)$('nvQClean').focus();nvSize()}
document.querySelectorAll('[data-clean]').forEach(b=>b.onclick=()=>nvClean(b.dataset.clean));
$('nvCleanX').onclick=()=>nvClean(null);
document.addEventListener('keydown',e=>{if(e.key!=='Escape'||!pOpen)return;
  if(!$('nvCleanMenu').hidden){e.preventDefault();nvCleanMenu(false);$('nvQClean').focus();return}
  if($('play').classList.contains('nv-clean')){e.preventDefault();e.stopImmediatePropagation();nvClean(null)}},true);
$('nvBack').onclick=()=>nvSeek(nvRng().a);
/* keys in Play mode: Space plays/pauses (once: a focused button does not also activate, and nothing strums);
   the komuz letter keys still play the neck (its listener skips Space and Enter while Play mode is open) */
function nvKeys(e){if(!pOpen||e.code!=='Space'||e.ctrlKey||e.metaKey||e.altKey||!$('nvLib').hidden)return;
  const tg=e.target||{};if(!nvSpaceToggles(tg.tagName,tg.type,tg.isContentEditable))return;
  e.preventDefault();if(e.type==='keydown'&&!e.repeat&&nvSong)nvPlaying?nvPause():nvPlay()}
addEventListener('keydown',nvKeys);addEventListener('keyup',nvKeys);
$('nvTempo').oninput=()=>{const v=Number($('nvTempo').value);$('nvTempoV').textContent=v;
  $('tempo').value=v;$('tempoVal').textContent=v;if(nvSong)nvClock=KNeck.setTempo(nvClock,nvAudioNow(),v)};
$('nvSec').onchange=()=>{if(nvSong)nvSeek(nvRng().a)};
$('nvLoop').onclick=()=>{nvLoopOn=!nvLoopOn;$('nvLoop').setAttribute('aria-pressed',String(nvLoopOn))};
/* scrub: drag the strip to move through the song (silent while dragging, the neck follows); a flick snaps to a section start */
(function(){const el=$('nvStrip');let drag=null;
  el.addEventListener('pointerdown',e=>{if(!nvSong||drag)return;e.preventDefault();try{el.setPointerCapture(e.pointerId)}catch(_){}
    const was=nvPlaying;if(was){nvClock=KNeck.pause(nvClock,nvAudioNow());nvPlaying=false;Transport.cut()}
    drag={id:e.pointerId,x0:e.clientX,b0:nvClock.beat,was,pts:[{x:e.clientX,t:e.timeStamp}]}});
  el.addEventListener('pointermove',e=>{if(!drag||e.pointerId!==drag.id)return;
    nvSeek(KNeck.beatFromDrag(drag.b0,e.clientX-drag.x0,nvPx()));
    drag.pts.push({x:e.clientX,t:e.timeStamp});while(drag.pts.length>2&&e.timeStamp-drag.pts[0].t>100)drag.pts.shift()});
  const up=e=>{if(!drag||e.pointerId!==drag.id)return;const d=drag;drag=null;
    const a=d.pts[0],b=d.pts[d.pts.length-1],v=b.t>a.t&&e.timeStamp-b.t<80?(b.x-a.x)/(b.t-a.t):0,dir=e.type==='pointerup'?nvFlickDir(v):0;
    if(dir)nvSeek(KNeck.snapSec(nvSong.tl,nvClock.beat,dir));
    if(d.was){Transport.cut();if(nvClock.beat<nvRng().b-1e-6)nvPlay();else nvPlayUI()}};
  el.addEventListener('pointerup',up);el.addEventListener('pointercancel',up);
})();
window.__nv={get song(){return nvSong},get clock(){return nvClock},get now(){return nvNow},get playing(){return nvPlaying},beat:nvBeat};
function nvMenu(on){} // the options live in the menu panel now, always shown there
$('nvMenu').hidden=false;
function nvPanel(on){$('nvPanel').hidden=!on;$('nvPanelBtn').setAttribute('aria-expanded',String(on))}
$('nvPanelBtn').onclick=e=>{e.stopPropagation();nvPanel($('nvPanel').hidden)};
document.addEventListener('pointerdown',e=>{if(pOpen&&!$('nvPanel').hidden&&!e.target.closest('#nvPanel,#nvPanelBtn,#nvLib'))nvPanel(false)});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&pOpen&&!$('nvPanel').hidden&&$('nvLib').hidden){e.preventDefault();nvPanel(false);$('nvPanelBtn').focus()}});
function nvTuneSync(){const t=nvSong&&nvSong.tuning||tuning;$('nvTune').textContent=t?tuningName(t):''}
$('nvMenuBtn').onclick=e=>{e.stopPropagation();nvMenu($('nvMenu').hidden)};
/* a short screen (a phone on its side) keeps the bar to one row: Show, Camera and Zoom move into the options menu */
const nvShort=matchMedia('(max-height:500px)');
function nvFit(){$('nvMenuView').hidden=true} // every control sits in the menu panel, nothing moves for short screens
if(nvShort.addEventListener)nvShort.addEventListener('change',nvFit);else nvShort.addListener(nvFit);
nvFit();
document.addEventListener('click',e=>{if(!$('nvMenu').hidden&&!e.target.closest('#nvMenu,#nvMenuBtn'))nvMenu(false)});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&pOpen&&!$('nvMenu').hidden){e.preventDefault();nvMenu(false);$('nvMenuBtn').focus()}});
function openPlayMode(){
  if(pOpen)return;pOpen=true;Transport.stop();$('play').hidden=false;lockScroll();
  loadSamples();nvSync();nvFont=getComputedStyle(document.body).fontFamily;
  NVC.from=NVC.to=KNeck.VIEWS[NV.view];NVC.blend=1;
  nvLoad();
  try{navigator.wakeLock?.request('screen').then(l=>{wakeLock=l}).catch(()=>{})}catch(e){}
}
function closePlayMode(){if(!pOpen)return;nvWaitOff();nvStop();nvPanel(false);pOpen=false;$('play').hidden=true;lockScroll();nvMenu(false);nvLib(false,false);
  cancelAnimationFrame(nvRAF);nvRAF=0;nvLast=0;nvFlashes=[];
  try{wakeLock&&wakeLock.release()}catch(e){}wakeLock=null;try{document.fullscreenElement&&document.exitFullscreen()}catch(e){}}
$('pExit').onclick=()=>leavePlayMode(); // Play mode is the #/play-mode route (the router opens and closes it)
$('pFull').onclick=()=>{const el=$('play');try{if(document.fullscreenElement)document.exitFullscreen();else el.requestFullscreen?.().catch(()=>{})}catch(e){}};
if(!document.fullscreenEnabled)$('pFull').hidden=true;
/* Songs: the library in a sheet over the stage. Picking a song loads it on the Play screen underneath (the route stays
   #/play-mode, so Back and Exit land on Play with that song open) and on the neck */
function nvRow(title,meta,fn){const r=document.createElement('div');r.className='lr';r.setAttribute('role','listitem');
  const b=document.createElement('button');b.type='button';b.className='lr-open';b.innerHTML='<span class="lr-t"><b></b><span></span></span>';
  b.querySelector('b').textContent=title;b.querySelector('.lr-t span').textContent=meta;b.onclick=fn;r.appendChild(b);return r}
function nvLibDraw(){const el=$('nvLibList'),q=$('nvLibQ').value.trim(),r=nvLibList(myAll(),libSongs(),q,KLib.searchLocal);el.textContent='';
  const group=(name,rows)=>{if(!rows.length)return;const h=document.createElement('h2');h.className='nv-lib-h';h.textContent=name;
    const l=document.createElement('div');listInto(l,rows);l.setAttribute('aria-label',name);el.append(h,l)};
  // the tuning it opens in (openSaved makes an out-of-range tuning safe)
  group('My songs',r.mine.map(sg=>nvRow(sg.title||'Untitled',sg.tuning?tuningName(safeT(sg.tuning)):'',()=>nvPick(myItem(sg)))));
  // a built-in opens in the tuning its row names (the one it was ranked in), as in the library
  group('Built-in',r.built.map(x=>nvRow(x.src.title,tuningName(x.e.tuning||tuning),()=>nvPick({...libItem(x),tune:x.e.tuning}))));
  if(!el.children.length)el.appendChild(emptyNote(q?'No songs match “'+q+'”.':'No songs yet.'))}
function nvLib(on,focus=true){const el=$('nvLib');if(on===!el.hidden)return;el.hidden=!on;$('nvSongs').setAttribute('aria-expanded',String(on));
  if(on){nvMenu(false);nvLibDraw();$('nvLibList').scrollTop=0;if(focus)$('nvLibQ').focus({preventScroll:true})}
  else if(focus)$('nvSongs').focus({preventScroll:true})}
function nvPick(it){if(!it||!it.src)return;nvStop();
  if(it.kind==='lib'){const was=tuning;if(it.tune&&tuningKey(it.tune)!==tuningKey(tuning)){tuning={...it.tune};renderTuning()}
    if(openLib(it.src,{stay:true})===false){if(tuning!==was){tuning=was;renderTuning()}return}}
  else{openSaved(it.src,{stay:true});ctxUpdate()}
  if(typeof homeRemember==='function')homeRemember(it);nvLoad();nvLib(false)}
$('nvSongs').onclick=()=>nvLib(true);$('nvLibX').onclick=()=>nvLib(false);
$('nvLib').addEventListener('click',e=>{if(e.target===$('nvLib'))nvLib(false)});
{let qT=0;$('nvLibQ').addEventListener('input',()=>{clearTimeout(qT);qT=setTimeout(nvLibDraw,150)})}
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&pOpen&&!$('nvLib').hidden){e.preventDefault();nvLib(false)}});

