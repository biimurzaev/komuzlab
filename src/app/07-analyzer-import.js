/* ---------- analyzer ---------- */
const an={buf:null,name:'',notes:null,bpm:90,src:null};
const cssv=n=>getComputedStyle(document.documentElement).getPropertyValue(n).trim()||'#888';
function fmtT(x){return Number(x).toFixed(1)}
$('audioFile').addEventListener('change',async e=>{
  const f=e.target.files&&e.target.files[0];if(!f)return;
  const m=$('anMsg');m.className='msg';m.textContent='Reading '+f.name+'…';$('anResult').hidden=true;
  try{const c=ac();if(!c)throw new Error('no audio');
    const ab=await f.arrayBuffer();an.buf=await new Promise((res,rej)=>{const p=c.decodeAudioData(ab,res,rej);if(p&&p.then)p.then(res,rej)});
    an.name=f.name.replace(/\.[^.]+$/,'');const D=an.buf.duration;
    m.textContent=f.name+' · '+fmtT(D)+' s';
    ['anFrom','anTo'].forEach(id=>{$(id).max=fmtT(D)});$('anFrom').value=0;$('anTo').value=fmtT(Math.min(D,30));
    syncRange();$('anClip').hidden=false;drawWave();
  }catch(err){m.className='msg err';m.textContent='Could not read that file. Try an mp3, m4a or wav.';$('anClip').hidden=true}
});
function syncRange(){let a=Number($('anFrom').value),b=Number($('anTo').value);if(b<=a+0.5){b=Math.min(Number($('anTo').max),a+0.5);$('anTo').value=b}
  if(b-a>45){b=a+45;$('anTo').value=b}$('anFromV').textContent=fmtT(a);$('anToV').textContent=fmtT(b);drawWave()}
$('anFrom').addEventListener('input',syncRange);$('anTo').addEventListener('input',syncRange);
function fitCanvas(cv){const r=cv.getBoundingClientRect(),dpr=window.devicePixelRatio||1;if(!r.width)return null;cv.width=Math.round(r.width*dpr);cv.height=Math.round(r.height*dpr);const g=cv.getContext('2d');g.setTransform(dpr,0,0,dpr,0,0);return {g,w:r.width,h:r.height}}
function monoData(buf){const n=buf.length,out=new Float32Array(n);for(let ch=0;ch<buf.numberOfChannels;ch++){const d=buf.getChannelData(ch);for(let i=0;i<n;i++)out[i]+=d[i]/buf.numberOfChannels}return out}
let monoCache=null;
function drawWave(){
  if(!an.buf||$('anClip').hidden)return;const cv=$('wave'),F=fitCanvas(cv);if(!F)return;const {g,w,h}=F;
  if(!monoCache||monoCache.buf!==an.buf)monoCache={buf:an.buf,d:monoData(an.buf)};
  const d=monoCache.d,D=an.buf.duration,step=Math.max(1,Math.floor(d.length/w));
  const a=Number($('anFrom').value)/D*w,b=Number($('anTo').value)/D*w;
  g.clearRect(0,0,w,h);g.fillStyle=cssv('--soft');g.fillRect(a,0,b-a,h);
  for(let x=0;x<w;x++){let mx=0;const s0=Math.floor(x*d.length/w);for(let i=s0;i<s0+step&&i<d.length;i+=4)mx=Math.max(mx,Math.abs(d[i]));
    g.fillStyle=x>=a&&x<=b?cssv('--accent'):cssv('--muted');g.globalAlpha=x>=a&&x<=b?1:.45;const bh=Math.max(1,mx*h*.95);g.fillRect(x,(h-bh)/2,1,bh)}
  g.globalAlpha=1;
}
function stopAn(){if(Transport.is('analyze'))Transport.stop();if(an.src){try{an.src.stop()}catch(e){}an.src=null}}
$('anPlayClip').onclick=()=>{const c=ac();if(!c||!an.buf)return;if(an.src){stopAn();icoText($('anPlayClip'),'play','Hear this part');return}
  const s=c.createBufferSource();s.buffer=an.buf;s.connect(c.destination);const a=Number($('anFrom').value),b=Number($('anTo').value);
  Transport.start('analyze',T=>{T.track(s,null);T.onStop(()=>{if(an.src===s)an.src=null;icoText($('anPlayClip'),'play','Hear this part')})});
  s.start(0,a,b-a);an.src=s;icoText($('anPlayClip'),'stop','Stop');s.onended=()=>{if(an.src!==s)return;an.src=null;if(Transport.is('analyze'))Transport.end();icoText($('anPlayClip'),'play','Hear this part')}};

function detectMelody(buf,t0,t1){
  if(!monoCache||monoCache.buf!==buf)monoCache={buf,d:monoData(buf)};
  const sr=buf.sampleRate,F=Math.max(1,Math.round(sr/11025)),sr2=sr/F;
  const s0=Math.floor(t0*sr),s1=Math.min(monoCache.d.length,Math.floor(t1*sr));
  const n=Math.floor((s1-s0)/F),x=new Float32Array(n);
  for(let i=0;i<n;i++){let v=0;for(let k=0;k<F;k++)v+=monoCache.d[s0+i*F+k]||0;x[i]=v/F}
  const N=1024,hop=256,maxLag=Math.floor(sr2/70),minLag=Math.floor(sr2/1100),W=N-maxLag;
  const frames=[];let maxR=0;
  for(let st=0;st+N<n;st+=hop){let e=0;for(let j=0;j<N;j++)e+=x[st+j]*x[st+j];const r=Math.sqrt(e/N);frames.push({st,r});if(r>maxR)maxR=r}
  const dd=new Float32Array(maxLag+1);
  frames.forEach(fr=>{
    fr.m=null;if(fr.r<maxR*0.06)return;
    const st=fr.st;
    for(let tau=1;tau<=maxLag;tau++){let sum=0;for(let j=0;j<W;j++){const df=x[st+j]-x[st+j+tau];sum+=df*df}dd[tau]=sum}
    let run=0,best=-1,bestV=1;dd[0]=1;
    for(let tau=1;tau<=maxLag;tau++){run+=dd[tau];dd[tau]=run?dd[tau]*tau/run:1}
    for(let tau=minLag;tau<=maxLag;tau++){if(dd[tau]<0.15){while(tau+1<=maxLag&&dd[tau+1]<dd[tau])tau++;best=tau;bestV=dd[tau];break}}
    if(best<0){for(let tau=minLag;tau<=maxLag;tau++)if(dd[tau]<bestV){bestV=dd[tau];best=tau}if(bestV>0.3)return}
    let tb=best;if(best>1&&best<maxLag){const a=dd[best-1],b=dd[best],c=dd[best+1],den=a-2*b+c;if(den)tb=best+0.5*(a-c)/den}
    const f=sr2/tb;if(f<70||f>1100)return;fr.m=69+12*Math.log2(f/440);
  });
  // median smooth
  const sm=frames.map((fr,i)=>{const w=[];for(let k=-2;k<=2;k++){const q=frames[i+k];if(q&&q.m!=null)w.push(q.m)}if(fr.m==null||w.length<2)return null;w.sort((a,b)=>a-b);return w[Math.floor(w.length/2)]});
  const segs=[];let cur=null,lastOn=-99;const dt=hop/sr2;
  sm.forEach((m,i)=>{
    const rm=m==null?null:Math.round(m);
    const prevMin=i>=4?Math.min(frames[i-1].r,frames[i-2].r,frames[i-3].r,frames[i-4].r):Infinity;
    const onset=cur&&frames[i].r>1.3*prevMin&&frames[i].r>maxR*0.15&&(i-cur.a)>=5&&(i-lastOn)>=5;
    if(onset)lastOn=i;
    if(rm==null){if(cur){segs.push(cur);cur=null}return}
    if(cur&&(rm===cur.m||(Math.abs(m-cur.m)<0.7&&i-cur.a<2))&&!onset){cur.b=i;return}
    if(cur&&!onset&&i-cur.b<=1&&frames.slice(i,i+3).every((q,k)=>sm[i+k]!=null&&Math.round(sm[i+k])===cur.m)){cur.b=i;return}
    if(cur)segs.push(cur);cur={m:rm,a:i,b:i,on:!!onset};
  });
  if(cur)segs.push(cur);
  const notes=segs.filter(sg=>sg.b-sg.a+1>=3).map(sg=>({m:sg.m,on:sg.on,t:sg.a*dt+t0,len:(sg.b-sg.a+1)*dt}));
  // merge identical neighbours with tiny gaps and no onset
  const out=[];notes.forEach(nt=>{const p=out[out.length-1];if(p&&p.m===nt.m&&!nt.on&&nt.t-(p.t+p.len)<0.03){p.len=nt.t+nt.len-p.t}else out.push({...nt})});
  if(!out.length)return {notes:[],bpm:90};
  const ioi=out.map((nt,i)=>i+1<out.length?Math.min(out[i+1].t-nt.t,2.5):nt.len);
  const srt=ioi.slice().sort((a,b)=>a-b);let beat=srt[Math.floor(srt.length/2)]||0.5;
  let bpm=60/beat;while(bpm<60){bpm*=2;beat/=2}while(bpm>170){bpm/=2;beat*=2}
  const res=out.slice(0,160).map((nt,i)=>[nt.m,Math.min(4,Math.max(0.5,Math.round(ioi[i]/beat*2)/2)),nt.t,ioi[i]]);
  return {notes:res,bpm:Math.round(bpm/5)*5};
}
$('anRun').onclick=()=>{
  if(!an.buf)return;const m=$('anMsg');$('anRun').disabled=true;$('anRun').textContent='Listening…';
  setTimeout(()=>{
    try{const r=detectMelody(an.buf,Number($('anFrom').value),Number($('anTo').value));an.notes=r.notes;an.bpm=r.bpm;
      if(!r.notes.length){m.className='msg err';m.textContent='No clear melody found in that part. Try a part where one voice or instrument stands out.';$('anResult').hidden=true}
      else{m.className='msg';const ms=r.notes.map(x=>x[0]);
        $('anSummary').textContent=r.notes.length+' notes · about '+r.bpm+' BPM · '+nm(Math.min(...ms))+oct(Math.min(...ms))+' to '+nm(Math.max(...ms))+oct(Math.max(...ms));
        $('anResult').hidden=false;drawRoll()}
    }catch(e){m.className='msg err';m.textContent='Analysis failed on this file. Try a shorter part.'}
    $('anRun').disabled=false;$('anRun').textContent='Find the melody';
  },30);
};
function drawRoll(){
  if(!an.notes||!an.notes.length||$('anResult').hidden)return;const F=fitCanvas($('roll'));if(!F)return;const {g,w,h}=F;
  const ms=an.notes.map(x=>x[0]),lo=Math.min(...ms)-1,hi=Math.max(...ms)+1,t0=an.notes[0][2],t1=an.notes[an.notes.length-1][2]+an.notes[an.notes.length-1][3];
  g.clearRect(0,0,w,h);g.strokeStyle=cssv('--line');g.lineWidth=1;
  for(let p=lo;p<=hi;p++){const y=h-(p-lo+.5)/(hi-lo+1)*h;if(p%12===9||p%12===4){g.beginPath();g.moveTo(0,y);g.lineTo(w,y);g.stroke();g.fillStyle=cssv('--muted');g.font='11px '+cssv('--mono');g.fillText(nm(p)+oct(p),3,y-2)}}
  g.fillStyle=cssv('--accent');
  an.notes.forEach(([p,,t,d])=>{const x=(t-t0)/(t1-t0)*(w-36)+32,ww=Math.max(3,d/(t1-t0)*(w-36)-2),y=h-(p-lo+1)/(hi-lo+1)*h;g.fillRect(x,y+1,ww,Math.max(3,h/(hi-lo+1)-2))});
}
$('anPlayNotes').onclick=()=>{if(!an.notes)return;const spb=60/an.bpm;let t=0.05;an.notes.forEach(([p,b])=>{pluck(p,t,'an');t+=b*spb})};
$('anOpen').onclick=()=>{if(!an.notes||!an.notes.length)return;$('tempo').value=an.bpm;$('tempoVal').textContent=an.bpm;
  const b=$('anOpen');b.textContent='Fitting…';setTimeout(()=>{openLib({title:an.name||'My recording',n:an.notes.map(x=>[x[0],x[1]])});b.textContent='Open in Tabs'},20)};
addEventListener('resize',()=>{drawWave();drawRoll()});

/* ---------- Full song / link Mix & Match (HandSplit 6-Model Arena at 127.0.0.1:8765) ---------- */
const ENGINE_URL='http://127.0.0.1:8765';
const ai={bundle:null,mixed:null,file:null,bestRec:null};
function aiOpts(){
  return{
    vocal:$('mxVocal').checked,
    lead:$('mxLead').checked,
    bass:$('mxBass')?$('mxBass').checked:false,
    chords:$('mxChords').checked,
    lyrics:$('mxLyrics').checked,
    chordNotes:$('mxChordNotes').checked,
  };
}
function aiRefreshMix(){
  if(!ai.bundle||typeof KTranscribe==='undefined')return;
  ai.mixed=KTranscribe.mixTracks(ai.bundle,aiOpts(),typeof KScore!=='undefined'?KScore:null);
  const m=ai.mixed;
  const lyrCount=m.events.filter(e=>e.lyric).length;
  const chCount=m.events.filter(e=>e.chord).length;
  const metaParts=[m.title||'Song'];
  if(m.model)metaParts.push('['+m.model+']');
  if(m.key)metaParts.push(m.key);
  metaParts.push(m.bpm+' BPM',m.mel.length+' events',chCount+' chords',lyrCount+' lyric cues');
  $('mxSummary').textContent=metaParts.join(' · ');

  // Recommend the best Komuz tuning via Toom so notes fit cleanly without jumps/misses
  ai.bestRec=null;
  const hint=$('mxTuningHint'),bestBtn=$('mxTabsBest');
  const playable=m.mel.filter(x=>x[0]&&x[0].length>0);
  if(typeof KCore!=='undefined'&&playable.length){
    try{
      const recs=KCore.recommendTunings(playable,{limit:3,closest:true,cur:tuning});
      if(recs&&recs.length){
        ai.bestRec=recs[0];
        const missTxt=recs[0].misses?(recs[0].misses+' out of reach'):'0 missed notes';
        const octTxt=recs[0].oct?(' · '+(recs[0].oct>0?'+':'')+recs[0].oct+' oct'):'';
        if(hint)hint.textContent='Best komuz tuning: '+tuningName(recs[0].t)+' ('+missTxt+octTxt+')';
        if(bestBtn){bestBtn.hidden=false;bestBtn.textContent='Open in '+tuningName(recs[0].t)}
      }else{
        if(hint)hint.textContent='';
        if(bestBtn)bestBtn.hidden=true;
      }
    }catch(e){
      if(hint)hint.textContent='';
      if(bestBtn)bestBtn.hidden=true;
    }
  }else{
    if(hint)hint.textContent='';
    if(bestBtn)bestBtn.hidden=true;
  }
}
['mxVocal','mxLead','mxBass','mxChords','mxLyrics','mxChordNotes'].forEach(id=>{
  const el=$(id);if(el)el.addEventListener('change',aiRefreshMix);
});
$('audioFile').addEventListener('change',e=>{
  const f=e.target.files&&e.target.files[0];
  ai.file=f||null;
  if($('aiRunFile'))$('aiRunFile').hidden=!ai.file;
});
async function aiLoadLibrary(){
  const sel=$('aiLibSelect');
  if(!sel)return;
  try{
    const res=await fetch(ENGINE_URL+'/library/handsplit');
    if(!res.ok)return;
    const items=await res.json();
    if(!Array.isArray(items)||!items.length)return;
    sel.innerHTML='<option value="">Import from HandSplit Studio ('+items.length+')…</option>'+
      items.map(it=>'<option value="'+escH(it.job_id)+'">'+escH(it.title)+' · '+escH(it.key)+' · '+it.bpm+' BPM</option>').join('');
    sel.hidden=false;
  }catch(e){/* offline PWA mode — stay quiet */}
}
if($('aiLibSelect'))$('aiLibSelect').addEventListener('change',async e=>{
  const jid=e.target.value;if(!jid)return;
  const msg=$('aiMsg');
  msg.className='msg';msg.textContent='Importing from HandSplit Studio…';
  try{
    const res=await fetch(ENGINE_URL+'/library/handsplit/'+encodeURIComponent(jid));
    const data=await res.json();
    if(!res.ok)throw new Error(data.detail||'Could not import song');
    ai.bundle=data;
    aiRefreshMix();
    $('aiMixBox').hidden=false;
    msg.textContent='Imported instantly! Toggle parts below or open in the best komuz tuning.';
  }catch(err){
    msg.className='msg err';msg.textContent=(err&&err.message)||'Import failed';
  }
});
aiLoadLibrary();
async function aiRunRequest(endpoint,fetchOpts){
  const msg=$('aiMsg');
  const model=$('aiModel')?$('aiModel').value:'nocturne';
  msg.className='msg';msg.textContent='Running '+model.toUpperCase()+' engine (stems, chords, lyrics & consensus — 1–3 min on CPU)…';
  $('aiMixBox').hidden=true;
  $('aiRunUrl').disabled=true;if($('aiRunFile'))$('aiRunFile').disabled=true;
  try{
    const res=await fetch(ENGINE_URL+endpoint,fetchOpts);
    const data=await res.json();
    if(!res.ok)throw new Error(data.detail||'Engine error');
    ai.bundle=data;
    aiRefreshMix();
    $('aiMixBox').hidden=false;
    msg.textContent='Ready! Toggle parts below to mix & match.';
  }catch(err){
    msg.className='msg err';
    msg.textContent=(err&&err.message&&err.message!=='Failed to fetch')?err.message:'Could not reach local engine at '+ENGINE_URL+'. Run engine/start-engine.bat first.';
  }finally{
    $('aiRunUrl').disabled=false;if($('aiRunFile'))$('aiRunFile').disabled=false;
  }
}
if($('aiRunUrl'))$('aiRunUrl').onclick=()=>{
  const url=($('aiUrl').value||'').trim();
  if(!url){$('aiMsg').className='msg err';$('aiMsg').textContent='Paste a song link first.';return}
  const model=$('aiModel')?$('aiModel').value:'nocturne';
  const maxSec=$('aiMaxSec')?Number($('aiMaxSec').value):35;
  aiRunRequest('/transcribe/url',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url,model,max_sec:maxSec})});
};
if($('aiRunFile'))$('aiRunFile').onclick=()=>{
  if(!ai.file)return;
  const fd=new FormData();
  fd.append('file',ai.file);
  fd.append('model',$('aiModel')?$('aiModel').value:'nocturne');
  fd.append('max_sec',$('aiMaxSec')?$('aiMaxSec').value:'35');
  aiRunRequest('/transcribe/file',{method:'POST',body:fd});
};
if($('mxPlay'))$('mxPlay').onclick=()=>{
  if(!ai.mixed||!ai.mixed.mel.length)return;
  const spb=60/ai.mixed.bpm;let t=0.05;
  ai.mixed.mel.slice(0,64).forEach(([ps,b])=>{ps.forEach(p=>pluck(p,t,'an'));t+=b*spb});
};
if($('mxTabsBest'))$('mxTabsBest').onclick=()=>{
  if(!ai.mixed||!ai.mixed.mel.length||!ai.bestRec)return;
  const playable=ai.mixed.mel.filter(x=>x[0]&&x[0].length>0);
  if(!playable.length)return;
  $('tempo').value=ai.mixed.bpm;$('tempoVal').textContent=ai.mixed.bpm;
  openLib({title:ai.mixed.title,tempo:ai.mixed.bpm,ts:ai.mixed.ts,tuning:ai.bestRec.t,score:ai.mixed.score,n:playable.map(x=>[x[0],x[1]])});
};
if($('mxTabs'))$('mxTabs').onclick=()=>{
  if(!ai.mixed||!ai.mixed.mel.length)return;
  const playable=ai.mixed.mel.filter(x=>x[0]&&x[0].length>0);
  if(!playable.length)return;
  $('tempo').value=ai.mixed.bpm;$('tempoVal').textContent=ai.mixed.bpm;
  openLib({title:ai.mixed.title,tempo:ai.mixed.bpm,ts:ai.mixed.ts,score:ai.mixed.score,n:playable.map(x=>[x[0],x[1]])});
};
if($('mxWrite'))$('mxWrite').onclick=()=>{
  if(!ai.mixed||!ai.mixed.score)return;
  setView('write');
  wrLoad(ai.mixed.score,{title:ai.mixed.title,dirty:true});
};

/* ---------- computer keyboard: rows = strings, columns = half steps ---------- */
const KROWS={1:['KeyQ','KeyW','KeyE','KeyR','KeyT','KeyY','KeyU','KeyI','KeyO','KeyP','BracketLeft','BracketRight'],
 2:['KeyA','KeyS','KeyD','KeyF','KeyG','KeyH','KeyJ','KeyK','KeyL','Semicolon','Quote'],
 3:['IntlBackslash','KeyZ','KeyX','KeyC','KeyV','KeyB','KeyN','KeyM','Comma','Period','Slash']};
const KMAP={};Object.entries(KROWS).forEach(([st,arr])=>arr.forEach((c,o)=>KMAP[c]={s:Number(st),o}));
/* numpad reaches the top of the neck: 7 8 9 = string 1, 4 5 6 = string 2, 1 2 3 = string 3, each at +11 +12 +13 */
[[1,[7,8,9]],[2,[4,5,6]],[3,[1,2,3]]].forEach(([st,ks])=>ks.forEach((d,i)=>{KMAP['Numpad'+d]={s:st,o:11+i}}));
KMAP.Backslash={s:3,o:0}; // keyboards without the extra key next to Z
const kb={on:false,offs:{1:0,2:0,3:0},note:''};
const CQ=[['',[0,4,7]],['m',[0,3,7]],['7',[0,4,7,10]],['m7',[0,3,7,10]],['maj7',[0,4,7,11]],['sus4',[0,5,7]],['sus2',[0,2,7]],['dim',[0,3,6]],['aug',[0,4,8]],['6',[0,4,7,9]],['m6',[0,3,7,9]],['add9',[0,2,4,7]],['5',[0,7]]];
function chordName(ms){
  const pc=m=>((m%12)+12)%12,pcs=[...new Set(ms.map(pc))],bass=pc(Math.min(...ms));
  if(pcs.length===1)return SOLF[pcs[0]];
  let best=null;
  for(let r=0;r<12;r++)CQ.forEach(([q,iv],qi)=>{const full=iv.map(i=>(r+i)%12);const opts=[full];if(iv.includes(7)&&iv.length>2)opts.push(full.filter((p,i)=>iv[i]!==7));
    opts.forEach((set,oi)=>{if(set.length!==pcs.length||!set.every(p=>pcs.includes(p)))return;
      const sc=qi+oi*3+(r===bass?0:0.5);if(!best||sc<best.sc)best={sc,name:NAMES[r]+q}})});
  return best?best.name:null;
}
function kbWindow(){const p=[1,2,3].map(st=>kb.offs[st]).filter(o=>o>0);if(!p.length)return null;const lo=Math.min(...p),hi=Math.max(...p);if(hi-lo>3)return -1;
  for(let w=lo;w>=Math.max(1,hi-3);w--)if(POSNAME[w])return w;return lo}
function renderKb(){
  const bar=$('kbBar');if(!HOVER&&!kb.on){bar.hidden=true;return}bar.hidden=false;
  if(!kb.on){bar.innerHTML=`<span class="msg"><kbd>Q</kbd><kbd>A</kbd><kbd>\\</kbd> start strings 1–3 · <kbd>7–9</kbd><kbd>4–6</kbd><kbd>1–3</kbd> on the numpad reach +11…+13</span>`;return}
  const ms=[3,2,1].map(st=>tuning[st]+kb.offs[st]),name=chordName(ms),w=kbWindow();
  const fing=st=>kb.offs[st]===0?0:(w>0?kb.offs[st]-w+1:null);
  const tab=(w>0?`<span class="pos">[${posTag(w)}]</span>`:w===-1?'<span class="pos">too wide</span>':'<span class="pos">open</span>')+' '+[3,2,1].map(st=>(fing(st)??'•')+'<sup>'+st+'</sup>').join(' ');
  bar.innerHTML=`<b class="kbname">${name||ms.map(nm).join(' ')}</b><span class="tab-out">${tab}</span><span class="msg"><kbd>Space</kbd> strum · <kbd>Enter</kbd> add to chords · <kbd>Esc</kbd> open strings</span>${kb.note?`<span class="msg" style="color:var(--accent)">${kb.note}</span>`:''}`;
  showOnNeck([1,2,3].map(st=>({s:st,off:kb.offs[st],f:kb.offs[st]===0?'○':(fing(st)??'•')})),w>0?w:null,(name?name+' · ':'')+'from keyboard');
}
const kbHeld={1:[],2:[],3:[]};
addEventListener('keyup',e=>{
  const k=KMAP[e.code];if(!k)return;const h=kbHeld[k.s];const was=h[h.length-1]===k.o;
  kbHeld[k.s]=h.filter(o=>o!==k.o);
  if(was&&kbHeld[k.s].length){const back=kbHeld[k.s][kbHeld[k.s].length-1];glide(tuning[k.s]+back,0,k.s,0.06);kb.offs[k.s]=back;renderKb()}
});
addEventListener('blur',()=>{kbHeld[1]=[];kbHeld[2]=[];kbHeld[3]=[]});
addEventListener('keydown',e=>{
  if(wrInView())return; // the Write view owns the keys (its own listener); no komuz plucks while writing
  const tg=e.target;if(tg&&((tg.tagName==='INPUT'&&tg.type!=='range')||tg.tagName==='TEXTAREA'||tg.tagName==='SELECT'||tg.isContentEditable))return;
  if(e.ctrlKey||e.metaKey||e.altKey)return;
  const k=KMAP[e.code];
  if(k){e.preventDefault();kbSeen();if(e.repeat)return;kb.on=true;kb.note='';
    const h=kbHeld[k.s];
    if(h.length&&voices[k.s])glide(tuning[k.s]+k.o,0,k.s,0.07);else pluck(tuning[k.s]+k.o,0,k.s);nvFlash(k.s,k.o);
    kbHeld[k.s]=h.filter(o=>o!==k.o).concat(k.o);kb.offs[k.s]=k.o;renderKb();return}
  if(!kb.on||pOpen)return; // Play mode: Space is play/pause (nvKeys), Enter is not a chord for the Chords list
  if(e.code==='Space'){e.preventDefault();if(!e.repeat)strum([3,2,1].map(st=>tuning[st]+kb.offs[st]));return}
  if(e.code==='Escape'){kb.offs={1:0,2:0,3:0};kb.note='';renderKb();return}
  if(e.code==='Enter'||e.code==='NumpadEnter'){e.preventDefault();if(e.repeat)return;
    const n=chordName([3,2,1].map(st=>tuning[st]+kb.offs[st]));const base=n&&n.split('/')[0];
    if(!base||!parseChord(base)){kb.note='Not a chord the list can use yet';renderKb();return}
    const ci=$('chordInput');ci.value=(ci.value.trim()+' '+base).trim();saveDraft();
    if(view==='chords'){selChord=ci.value.trim().split(/\s+/).length-1;selShape=null;renderChords()}
    kb.note='Added '+base+' to Chords';renderKb();}
});

/* ---------- sheet music import ---------- */
const STEPS={C:0,D:2,E:4,F:5,G:7,A:9,B:11};
function loadScript(src){return new Promise((res,rej)=>{const sc=document.createElement('script');sc.src=src;sc.onload=res;sc.onerror=()=>rej(new Error('load '+src));document.head.appendChild(sc)})}
let zipLib=null;async function getZip(){if(!window.JSZip)await loadScript('https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js');return window.JSZip}
function namePitch(str){const mt=/^\s*([A-Ga-g])\s*(##|#|♯|bb|b|♭|x)?\s*(-?\d)\s*$/.exec(str||'');if(!mt)return null;let a=0;const ac_=mt[2]||'';
  if(/^(##|x)$/.test(ac_))a=2;else if(/[#♯]/.test(ac_))a=1;else if(ac_==='bb')a=-2;else if(/[b♭]/.test(ac_))a=-1;
  return 12*(Number(mt[3])+1)+STEPS[mt[1].toUpperCase()]+a}
/* turns a raw note list [{m|null(rest), b, meas, sec, sl}] into song rows [m,beats,sec,sl] */
function finishNotes(raw){
  const out=[];let pendSec=null;
  raw.forEach(r=>{
    if(r.sec)pendSec=r.sec;
    if(r.m==null){if(out.length)out[out.length-1][1]+=r.b;return}
    out.push([r.m,r.b,pendSec,!!r.sl,r.meas,r.ps&&r.ps.length>1?[...new Set(r.ps)].sort((a,b)=>b-a):undefined]);pendSec=null;
  });
  // rounding carries over to the next note, so triplets (1/3 beat has no tab sign) still fill their beat and bars stay in place
  let carry=0;out.forEach(x=>{const want=x[1]+carry,q=qDur(want);carry=Math.abs(want-q)<.2?want-q:0;x[1]=q});
  return out;
}
/* when a sheet has no named parts: split at double bars, else every 8 bars */
function autoSections(rows,bars){
  if(!rows.length)return rows;
  if(rows.some(r=>r[2]))return rows;
  let starts=[...(bars||[])].filter(m=>m>1).sort((a,b)=>a-b);
  const maxM=rows[rows.length-1][4]||1;
  if(!starts.length&&maxM>8)for(let m=9;m<=maxM;m+=8)starts.push(m);
  if(!starts.length)return rows;
  const L='ABCDEFGHIJKLMNOP';let k=0;rows[0][2]='Part A';
  starts.forEach(m=>{const i=rows.findIndex(r=>(r[4]||0)>=m);if(i>0&&!rows[i][2])rows[i][2]='Part '+L[++k%L.length]});
  return rows;
}
function parseMusicXML(txt){
  const doc=new DOMParser().parseFromString(txt,'application/xml');
  if(doc.getElementsByTagName('parsererror').length)throw new Error('This file is not valid MusicXML.');
  const q=(el,sel)=>el.querySelector(sel);
  const title=(q(doc,'work-title')||q(doc,'movement-title')||{}).textContent||'';
  const parts=[...doc.querySelectorAll('part')];if(!parts.length)throw new Error('No music found in this file.');
  const pitched=p=>p.querySelectorAll('note pitch').length;
  const part=parts.find(p=>pitched(p))||parts[0];
  let div=1,tempo=null,raw=[],meas=0,chords=0,bars=new Set(),pendSec=null,lastNote=null;
  part.querySelectorAll(':scope > measure').forEach(M=>{
    meas++;
    [...M.children].forEach(ch=>{
      const tag=ch.tagName;
      if(tag==='attributes'){const d=q(ch,'divisions');if(d)div=Number(d.textContent)||div}
      else if(tag==='direction'){
        const reh=q(ch,'rehearsal');const wd=q(ch,'words');const snd=q(ch,'sound[tempo]');
        if(snd&&!tempo)tempo=Number(snd.getAttribute('tempo'));
        const met=q(ch,'metronome per-minute');if(met&&!tempo)tempo=Number(met.textContent);
        if(reh&&reh.textContent.trim())pendSec=reh.textContent.trim();
        else if(wd&&/^\s*(intro|verse|chorus|refrain|bridge|outro|coda|interlude|pre-?chorus|solo|part\b|section\b)/i.test(wd.textContent))pendSec=wd.textContent.trim().slice(0,24);
      }
      else if(tag==='sound'&&ch.getAttribute('tempo')&&!tempo)tempo=Number(ch.getAttribute('tempo'));
      else if(tag==='barline'){const st=q(ch,'bar-style');const rp=q(ch,'repeat');
        if((st&&/light-light|light-heavy|heavy-light/.test(st.textContent))||rp){bars.add(ch.getAttribute('location')==='left'?meas:meas+1)}}
      else if(tag==='forward'){const d=Number((q(ch,'duration')||{}).textContent||0)/div;const v=q(ch,'voice');if(!v||v.textContent.trim()==='1')raw.push({m:null,b:d,meas})}
      else if(tag==='note'){
        if(q(ch,'grace')||q(ch,'cue'))return;
        const v=q(ch,'voice'),stf=q(ch,'staff');
        if(v&&v.textContent.trim()!=='1')return;if(stf&&stf.textContent.trim()!=='1')return;
        const d=Number((q(ch,'duration')||{}).textContent||0)/div;
        const isChord=!!q(ch,'chord');
        const sl=!!(q(ch,'notations slide[type="start"]')||q(ch,'notations glissando[type="start"]'));
        if(q(ch,'rest')){raw.push({m:null,b:d,meas,sec:pendSec});pendSec=null;lastNote=null;return}
        const p=q(ch,'pitch');if(!p)return;
        const m=12*(Number(q(p,'octave').textContent)+1)+STEPS[q(p,'step').textContent.trim()]+Math.round(Number((q(p,'alter')||{}).textContent||0));
        if(isChord){chords++;if(lastNote){lastNote.ps=(lastNote.ps||[lastNote.m]).concat(m);if(m>lastNote.m)lastNote.m=m}if(sl&&lastNote)lastNote.sl=true;return}
        const tieStop=[...ch.querySelectorAll('tie')].some(t=>t.getAttribute('type')==='stop');
        if(tieStop&&lastNote&&lastNote.m===m){lastNote.b+=d;return}
        lastNote={m,b:d,meas,sec:pendSec,sl};pendSec=null;raw.push(lastNote);
      }
    });
  });
  return {title:title.trim(),tempo,notes:autoSections(finishNotes(raw),bars),chords,measures:meas};
}
function parseMIDI(buf){
  const d=new DataView(buf);let p=0;const str=n=>{let s_='';for(let i=0;i<n;i++)s_+=String.fromCharCode(d.getUint8(p+i));p+=n;return s_};
  const u32=()=>{const v=d.getUint32(p);p+=4;return v},u16=()=>{const v=d.getUint16(p);p+=2;return v};
  if(str(4)!=='MThd')throw new Error('This is not a MIDI file.');const hl=u32();u16();const nt=u16();const ppq=u16();p+=hl-6;
  if(ppq&0x8000)throw new Error('This MIDI timing format is not supported.');
  let tempo=null,title='',markers=[],tracks=[];
  for(let k=0;k<nt&&p<d.byteLength;k++){
    if(str(4)!=='MTrk')break;const len=u32(),end=p+len;let t=0,rs=0;const on={},notes=[];let name='';
    const vlq=()=>{let v=0,b;do{b=d.getUint8(p++);v=(v<<7)|(b&0x7f)}while(b&0x80);return v};
    while(p<end){t+=vlq();let st=d.getUint8(p);
      if(st===0xff){p++;const ty=d.getUint8(p++);const l=vlq();
        if(ty===0x51&&tempo==null)tempo=Math.round(60000000/((d.getUint8(p)<<16)|(d.getUint8(p+1)<<8)|d.getUint8(p+2)));
        if(ty===0x03||ty===0x06||ty===0x01){let s_='';for(let i=0;i<l;i++)s_+=String.fromCharCode(d.getUint8(p+i));if(ty===0x03)name=s_;else if(ty===0x06)markers.push({t,name:s_.trim()})}
        p+=l;continue}
      if(st===0xf0||st===0xf7){p++;p+=vlq();continue}
      if(st&0x80){rs=st;p++}else st=rs;
      const ty=st&0xf0,chn=st&0x0f;
      if(ty===0x90||ty===0x80){const n=d.getUint8(p++),v=d.getUint8(p++);
        if(chn===9)continue;
        if(ty===0x90&&v>0){(on[n]=on[n]||[]).push(t)}else{const a=(on[n]||[]).shift();if(a!=null)notes.push({t0:a,t1:t,m:n})}}
      else if(ty===0xc0||ty===0xd0)p+=1;else p+=2;
    }
    p=end;if(k===0&&name)title=name;tracks.push({notes,name});
  }
  const cand=tracks.filter(tr=>tr.notes.length);if(!cand.length)throw new Error('No notes found in this MIDI file.');
  const mx=Math.max(...cand.map(tr=>tr.notes.length));
  const mean=tr=>tr.notes.reduce((a,n)=>a+n.m,0)/tr.notes.length;
  const tr=cand.filter(c=>c.notes.length>=mx*0.25).reduce((a,b)=>mean(b)>mean(a)?b:a);
  const g=ppq/4;const by=new Map();let chords=0;
  tr.notes.forEach(n=>{const k=Math.round(n.t0/g);const ex=by.get(k);if(ex){chords++;if(n.m>ex.m)by.set(k,{...n})}else by.set(k,{...n})});
  const keys=[...by.keys()].sort((a,b)=>a-b);
  const raw=[];const bar=ppq*4;
  if(keys[0]>0)raw.push({m:null,b:keys[0]*g/ppq,meas:1});
  keys.forEach((k,i)=>{const n=by.get(k);const next=i+1<keys.length?keys[i+1]*g:n.t1;const meas=Math.floor(k*g/bar)+1;
    const mk=markers.find(x=>Math.abs(x.t-k*g)<g*2&&!x.used);if(mk)mk.used=true;
    raw.push({m:n.m,b:Math.max(g,next-k*g)/ppq,meas,sec:mk?mk.name.slice(0,24):null})});
  return {title:(title||tr.name||'').trim(),tempo,notes:autoSections(finishNotes(raw),[]),chords,measures:raw.length?raw[raw.length-1].meas:0};
}
/* photo / PDF: Claude reads the page */
let samp=null,shAbort=null;
try{window.claude?.use?.('sample')?.then(x=>{samp=x}).catch(()=>{})}catch(e){}
async function pdfToImages(file){
  if(!window.pdfjsLib)await loadScript('https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js');
  pdfjsLib.GlobalWorkerOptions.workerSrc='https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';
  const pdf=await pdfjsLib.getDocument({data:await file.arrayBuffer()}).promise;const out=[];
  for(let i=1;i<=Math.min(pdf.numPages,6);i++){const pg=await pdf.getPage(i);const vp0=pg.getViewport({scale:1});const sc=Math.min(2.5,1800/Math.max(vp0.width,vp0.height));const vp=pg.getViewport({scale:sc});
    const cv=document.createElement('canvas');cv.width=vp.width;cv.height=vp.height;const g=cv.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,cv.width,cv.height);
    await pg.render({canvasContext:g,viewport:vp}).promise;out.push(await new Promise(r=>cv.toBlob(r,'image/jpeg',0.88)))}
  return {images:out,pages:pdf.numPages};
}
const OMR_PROMPT=`You are transcribing printed sheet music from the attached page image(s), in page order, for a melody instrument.
Return ONLY JSON, no prose:
{"title": string, "tempo": number or null, "notes": [ {"p": "E4" | "rest", "b": beats, "sec": optional section name on the FIRST note of a section, "sl": optional true if this note slides/glissandos into the next} ]}
Rules:
- Melody only: the top line of the first staff (the vocal or lead line). For chords take the highest note. Skip lyrics, chord symbols, grace notes and accompaniment staves.
- "p" is the sounding note name with octave, scientific pitch (middle C = C4). Apply the key signature and accidentals (they last until the bar line). Use # or b.
- "b" is the length in quarter-note beats (quarter=1, eighth=0.5, dotted quarter=1.5, half=2, sixteenth=0.25). Merge tied notes into one. Rests are {"p":"rest","b":...}.
- Write the music in the order it is printed; do not unfold repeats.
- Sections: if the music labels its parts (Intro, Verse, Chorus, rehearsal letters A/B/C), put that label in "sec" on the first note of that part. If there are no labels, start a new section "Part A", "Part B"... at double bar lines, or every 8 bars.
- If something is unreadable, make your best guess rather than leaving it out.`;
let busyEl='shBusyText';
/* photos go to Claude as JPEG: decodes iPhone HEIC where the browser can, and keeps big photos under the size limit */
async function toJpeg(f){
  try{const url=URL.createObjectURL(f);const im=new Image();await new Promise((res,rej)=>{im.onload=res;im.onerror=rej;im.src=url});
    const w=im.naturalWidth,h=im.naturalHeight;if(!w||!h)throw 0;const sc=Math.min(1,2200/Math.max(w,h));
    const c=document.createElement('canvas');c.width=Math.round(w*sc);c.height=Math.round(h*sc);const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.drawImage(im,0,0,c.width,c.height);URL.revokeObjectURL(url);
    const b=await new Promise(r=>c.toBlob(r,'image/jpeg',0.9));return b||f}catch(e){return f}
}
async function readSheetImages(files){
  if(!samp){try{samp=await window.claude?.use?.('sample')}catch(e){}}
  if(!samp)throw {code:'no_claude'};
  let lim=null;try{lim=await samp.limits()}catch(e){}
  if(!lim)throw {code:'no_claude'};
  if(!lim.images)throw {code:'no_images'};
  let imgs=[];let pages=0;
  for(const f of files){if(/pdf$/i.test(f.type)||/\.pdf$/i.test(f.name)){$(busyEl).textContent='Opening the PDF…';const r=await pdfToImages(f);imgs.push(...r.images);pages+=r.pages}else{$(busyEl).textContent='Preparing the photo…';imgs.push(await toJpeg(f));pages++}}
  imgs=imgs.slice(0,lim.images.maxCount||6);
  shAbort=new AbortController();
  const t0=Date.now();const tick=setInterval(()=>{$(busyEl).textContent=`Claude is reading ${plural(imgs.length,'page')}… ${Math.round((Date.now()-t0)/1000)} s`},1000);
  try{
    const tier=(lim.modelTiers||[]).includes('complex')?'complex':undefined;
    const res=await samp.json(OMR_PROMPT,{images:imgs,signal:shAbort.signal,...(tier?{modelTier:tier}:{})});
    if(!res||!Array.isArray(res.notes))throw {code:'invalid_json'};
    const raw=res.notes.map(n=>({m:/^rest$/i.test(String(n.p))?null:namePitch(String(n.p)),b:Math.max(0.25,Number(n.b)||1),sec:n.sec?String(n.sec).slice(0,24):null,sl:!!n.sl}));
    const rows=autoSections(finishNotes(raw),[]);
    return {title:res.title||'',tempo:Number(res.tempo)||null,notes:rows,chords:0,measures:null,readBy:'claude',pages:Math.min(pages,imgs.length),skipped:pages>imgs.length?pages-imgs.length:0};
  }finally{clearInterval(tick);shAbort=null}
}
$('shStop').onclick=()=>{importRun++;if(shAbort)shAbort.abort();if(scanStop)scanStop();if(pickResolve){pickResolve=null}$('shPick').hidden=true;$('shBusy').hidden=true;const m=$('shMsg');m.className='msg';m.textContent='Stopped'};
/* ---- in-app sheet reader (no AI): PDF pages and photos are read by OMR in a background worker ---- */
const SCAN_H=1070; // pages are drawn about this tall, the size the reader is tuned for
let omrPart="upper",importRun=0,scanStop=null,pickDoc=null,pickFile=null,pickResolve=null,lastScan=null;
async function ensurePdf(){if(!window.pdfjsLib)await loadScript('https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js');
  pdfjsLib.GlobalWorkerOptions.workerSrc='https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js'}
function canvasGray(cv){const g=cv.getContext('2d').getImageData(0,0,cv.width,cv.height).data,o=new Uint8Array(cv.width*cv.height);
  for(let i=0;i<o.length;i++)o[i]=(g[i*4]*299+g[i*4+1]*587+g[i*4+2]*114)/1000|0;return {gray:o,w:cv.width,h:cv.height}}
async function pdfPageCanvas(doc,i,targetH){const pg=await doc.getPage(i),vp0=pg.getViewport({scale:1}),vp=pg.getViewport({scale:targetH/Math.max(vp0.height,vp0.width)});
  const cv=document.createElement('canvas');cv.width=Math.round(vp.width);cv.height=Math.round(vp.height);const g=cv.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,cv.width,cv.height);
  await pg.render({canvasContext:g,viewport:vp}).promise;return cv}
async function imageCanvas(f){const url=URL.createObjectURL(f);try{const im=new Image();await new Promise((res,rej)=>{im.onload=res;im.onerror=()=>rej(new Error('This photo could not be opened. Try a JPG or PNG.'));im.src=url});
  // portrait pages and phone screenshots: about 710 px wide, the scale the reader is tuned for
  const sc=im.naturalHeight>=im.naturalWidth?Math.min(2,710/im.naturalWidth):SCAN_H/im.naturalWidth,cv=document.createElement('canvas');cv.width=Math.round(im.naturalWidth*sc);cv.height=Math.round(im.naturalHeight*sc);
  const g=cv.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,cv.width,cv.height);g.drawImage(im,0,0,cv.width,cv.height);return cv}finally{URL.revokeObjectURL(url)}}
/* run the reader off the main thread; falls back to the page if workers are blocked */
function runOMR(pages,onProg){
  const inPage=(resolve,reject)=>setTimeout(()=>{try{const m={exports:{}};new Function('module','self',src)(m,{});resolve(m.exports.readPages(pages,onProg,{part:omrPart}))}catch(err){reject(err)}},30);
  const src=$('omr-src').textContent;
  return new Promise((resolve,reject)=>{
    let wk=null;
    try{const glue=`;self.onmessage=e=>{try{const r=OMR.readPages(e.data.pages,(i,n)=>self.postMessage({progress:[i,n]}),e.data.opts);self.postMessage({result:{notes:r.notes,badBars:r.badBars,pagesWithMusic:r.pagesWithMusic,sectionBars:r.sectionBars}})}catch(err){self.postMessage({error:String(err&&err.message||err)})}}`;
      const url=URL.createObjectURL(new Blob([src+glue],{type:'text/javascript'}));wk=new Worker(url);URL.revokeObjectURL(url)}catch(e){wk=null}
    if(wk){
      const copy=pages.map(p=>({gray:p.gray.slice(),w:p.w,h:p.h}));let started=false;
      const stop=()=>{wk.terminate();if(scanStop===stop)scanStop=null;reject({code:'cancelled'})};scanStop=stop;
      wk.onmessage=e=>{const d=e.data;started=true;if(d.progress)onProg(d.progress[0],d.progress[1]);else{wk.terminate();if(scanStop===stop)scanStop=null;d.error?reject(new Error('The reader stopped: '+d.error)):resolve(d.result)}};
      wk.onerror=e=>{wk.terminate();if(scanStop===stop)scanStop=null;if(!started){pages=copy;inPage(resolve,reject)}else reject(new Error('The reader stopped unexpectedly. Try fewer pages.'))};
      wk.postMessage({pages,opts:{part:omrPart}},pages.map(p=>p.gray.buffer));
    }else{
      inPage(resolve,reject);
    }
  });
}
async function scanToSheet(canvases,ui,meta){
  if(!ui.live())throw {code:'cancelled'};ui.busy(`Reading ${plural(canvases.length,'page')}…`);const pages=canvases.map(canvasGray);
  const r=await runOMR(pages,(i,n)=>ui.live()&&ui.busy(`Reading page ${i+1} of ${n}…`));
  if(!r.pagesWithMusic)throw new Error(`No music found on ${meta.label}. Check the page numbers, or try a sharper scan.`);
  const rows=autoSections(finishNotes(r.notes),r.sectionBars||[]);
  const meas=r.notes.length?r.notes[r.notes.length-1].meas:null;
  return {title:'',tempo:null,notes:rows,chords:0,measures:meas,readBy:'scan',pages:canvases.length,badBars:r.badBars||0};
}
/* PDF page picker: resolves with the canvases of the chosen pages */
async function drawThumb(){if(!pickDoc)return;const i=Math.min(pickDoc.numPages,Math.max(1,Number($('shFrom').value)||1));
  try{const cv=await pdfPageCanvas(pickDoc,i,520),t=$('shThumb');t.width=cv.width;t.height=cv.height;t.getContext('2d').drawImage(cv,0,0)}catch(e){}}
function pickPages(file,doc){
  pickDoc=doc;pickFile=file;$('shPick').hidden=false;
  $('shPickInfo').textContent=`“${file.name}” has ${plural(doc.numPages,'page')}. Which pages hold the song?`;
  $('shFrom').max=$('shTo').max=doc.numPages;$('shFrom').value=1;$('shTo').value=Math.min(doc.numPages,1);drawThumb();
  return new Promise((res,rej)=>{pickResolve={res,rej}});
}
for(const [id,part] of [['shPartUp','upper'],['shPartLow','lower']])$(id).onclick=()=>{omrPart=part;$('shPartUp').setAttribute('aria-pressed',part==='upper');$('shPartLow').setAttribute('aria-pressed',part==='lower')};
$('shFrom').addEventListener('change',()=>{const a=Math.max(1,Number($('shFrom').value)||1);if((Number($('shTo').value)||0)<a)$('shTo').value=a;drawThumb()});
$('shRead').onclick=()=>{if(!pickDoc||!pickResolve)return;const n=pickDoc.numPages;let a=Math.round(Number($('shFrom').value)||1),b=Math.round(Number($('shTo').value)||a);
  a=Math.max(1,Math.min(n,a));b=Math.max(a,Math.min(n,b));if(b-a>=10){b=a+9;$('shTo').value=b}
  $('shPick').hidden=true;const p=pickResolve;pickResolve=null;p.res({a,b})};
$('shPickCancel').onclick=()=>{$('shPick').hidden=true;if(pickResolve){const p=pickResolve;pickResolve=null;p.rej({code:'cancelled'})}};
async function readScan(files,ui){
  const f=files[0];let canvases=[],label='';
  if(/pdf$/i.test(f.type)||/\.pdf$/i.test(f.name)){
    ui.busy('Opening the PDF…');await ensurePdf();
    let doc;try{doc=await pdfjsLib.getDocument({data:await f.arrayBuffer(),disableAutoFetch:true}).promise}catch(e){throw new Error(/password/i.test(e&&e.name||'')?'This PDF is password-protected. Remove the password and try again.':'This PDF could not be opened. It may be damaged; try downloading it again.')}
    ui.busy(null);
    if(!ui.live())throw {code:'cancelled'};const {a,b}=doc.numPages===1?{a:1,b:1}:await pickPages(f,doc);
    label=a===b?'page '+a:`pages ${a}–${b}`;lastScan={file:f,doc,a,b};
    // Digital sheet music PDFs (MuseScore, SheetMusicGo, Dorico, Finale): read exact vector SMuFL symbols directly
    if(window.KPdfScore){
      const vPages=[];
      for(let i=a;i<=b;i++){if(!ui.live())throw {code:'cancelled'};ui.busy(`Reading page ${i}…`);const pg=await doc.getPage(i);vPages.push(await KPdfScore.extractPdfPage(pg,pdfjsLib))}
      if(KPdfScore.hasMusicGlyphs(vPages)){
        const r=KPdfScore.readVectorPages(vPages,{part:omrPart});
        if(r.notes.length){
          const rows=autoSections(finishNotes(r.notes),r.sectionBars||[]);
          return {title:'',tempo:r.tempo||null,ts:r.ts||null,notes:rows,chords:0,measures:r.notes[r.notes.length-1].meas,readBy:'pdf',pages:b-a+1,badBars:0,range:label+(omrPart==='lower'?', lower staff':'')};
        }
      }
    }
    for(let i=a;i<=b;i++){if(!ui.live())throw {code:'cancelled'};ui.busy(`Opening page ${i}…`);canvases.push(await pdfPageCanvas(doc,i,SCAN_H))}
  }else{
    for(const im of files.slice(0,10)){if(!ui.live())throw {code:'cancelled'};ui.busy('Opening the photo…');canvases.push(await imageCanvas(im))}
    label=files.length>1?'these photos':'this photo';lastScan={file:f,images:files.slice(0,10)};
  }
  const sh=await scanToSheet(canvases,ui,{label});sh.range=label+(omrPart==='lower'?', lower staff':'');return sh;
}
/* optional: the same pages read by Claude, only when this view can reach it */
async function scanPagesAsJpegs(){if(!lastScan)return [];if(lastScan.images)return lastScan.images;const out=[];
  for(let i=lastScan.a;i<=lastScan.b&&out.length<6;i++){const cv=await pdfPageCanvas(lastScan.doc,i,1800);const bl=await new Promise(r=>cv.toBlob(r,'image/jpeg',0.88));if(bl)out.push(bl)}return out}
function claudeAvailable(){return !!(samp||(window.claude&&window.claude.use))}
let sheet=null;
const sheetErr=err=>{const c=err&&err.code;
  if(c==='cancelled')return 'Stopped.';
  if(c==='no_claude'||c==='unavailable'||c==='sampling_disabled'||c==='capability_disabled'||c==='capability_removed')return 'Reading photos needs Claude, and it isn\'t reachable from this view. Open KomuzLab inside the Claude app or on claude.ai while signed in (a shared public link can\'t use it), or choose a MusicXML or MIDI file instead.';
  if(c==='no_images'||c==='images_unavailable')return 'This view can\'t send photos to Claude. Try KomuzLab on claude.ai in a browser, or choose a MusicXML or MIDI file.';
  if(c==='not_granted')return 'KomuzLab needs your OK to use Claude for reading photos. Reload the page, try again and choose Allow when it asks.';
  if(c==='image_rejected')return 'Claude couldn\'t open that image. Try a JPG or PNG photo or screenshot of the page.';
  if(c==='rate_limited'||c==='queue_overflow')return 'Claude is busy right now. Try again in a minute.';
  if(c==='invalid_json'||c==='empty_completion')return 'Claude couldn\'t turn this page into notes. Try a sharper, straight-on photo, one page at a time.';
  if(c==='session_expired')return 'Your Claude session expired. Reload the page and try again.';
  if(c)return 'Could not read this sheet ('+c+'). Try again, or use a clearer photo.';
  return err&&err.message?err.message:'Could not read this sheet. Try a clearer photo, or a MusicXML file.'};
/* read any sheet file(s) into {title, tempo, notes, ...}; ui = {say(text), busy(text|null), busyId} */
async function readSheetFiles(files,ui){
  const f=files[0],nm_=f.name.replace(/\.[^.]+$/,'');let res;
  if(/\.(musicxml|xml)$/i.test(f.name))res=parseMusicXML(await f.text());
  else if(/\.mxl$/i.test(f.name)){ui.say('Unpacking…');const Z=await getZip();const z=await Z.loadAsync(await f.arrayBuffer());
    let path=null;const ct=z.file('META-INF/container.xml');if(ct){const mt=/full-path="([^"]+)"/.exec(await ct.async('string'));if(mt)path=mt[1]}
    if(!path)path=Object.keys(z.files).find(k=>/\.(musicxml|xml)$/i.test(k)&&!/^META-INF/.test(k));
    if(!path)throw new Error('No score inside this .mxl file.');res=parseMusicXML(await z.file(path).async('string'))}
  else if(/\.(mid|midi)$/i.test(f.name))res=parseMIDI(await f.arrayBuffer());
  else if(/^image\//.test(f.type)||/\.pdf$/i.test(f.name)||/pdf$/.test(f.type)||/\.(heic|heif|jpe?g|png|webp)$/i.test(f.name)){
    busyEl=ui.busyId;
    try{res=await readScan(files,ui)}catch(err){ui.busy(null);throw new Error(err&&err.code?sheetErr(err):(err&&err.message)||'Could not read this sheet.')}
    ui.busy(null)}
  else throw new Error('Use a photo or PDF of sheet music, or a MusicXML (.musicxml, .mxl) or MIDI (.mid) file.');
  if(!res.notes.length)throw new Error('No melody notes found on this sheet.');
  return {...res,title:res.title||nm_,fileName:f.name};
}
const scanNote=sh=>sh.readBy==='pdf'?` · ${sh.range||plural(sh.pages,'page')} read directly from the PDF symbols.`
  :sh.readBy==='scan'?` · ${sh.range||plural(sh.pages,'page')} read from the scan in KomuzLab — check by ear.${sh.badBars?' '+plural(sh.badBars,'bar')+' don\'t add up.':''}`
  :sh.readBy==='claude'?` · read by Claude from ${plural(sh.pages,'page')}${sh.skipped?` (first ${sh.pages} only)`:''}`:'';
/* a KomuzLab songs file: added to the songs kept in this browser. Both lists are written or neither is (lsSet hides a full browser) */
async function importSongsFile(f){
  if(store||acct)throw new Error('A songs file can only be added on KomuzLab\'s own site, signed out, where songs are kept in the browser.');
  const r=KLib.importFile(await f.text(),{songs,shelves:shelves||[]});
  let old=null;
  try{old=localStorage.getItem('komuz-songs');localStorage.setItem('komuz-songs',JSON.stringify(r.songs));localStorage.setItem('komuz-shelves',JSON.stringify(r.shelves))}
  catch(e){try{if(old==null)localStorage.removeItem('komuz-songs');else localStorage.setItem('komuz-songs',old)}catch(e2){}
    throw new Error('This browser has no room for these songs, or does not allow saving. Nothing was changed.')}
  songs=r.songs;shelves=r.shelves;shelfSig='';renderSongs();return r.text}
async function importSheetFiles(files){
  const run=++importRun,live=()=>run===importRun;if(scanStop)scanStop();pickResolve=null;
  const m=$('shMsg');m.className='msg';$('shResult').hidden=true;$('shClaude').hidden=true;$('shSaveMsg').textContent='';$('shPick').hidden=true;
  try{
    if(files.length===1&&/\.json$/i.test(files[0].name)){$('shBusy').hidden=true;m.textContent=await importSongsFile(files[0]);return}
    const got=await readSheetFiles(files,{live,say:t=>{if(live())m.textContent=t},busy:t=>{if(!live())return;$('shBusy').hidden=t==null;if(t!=null){$('shBusyText').textContent=t;m.textContent=''}},busyId:'shBusyText'});
    if(!live())return;sheet=got;
    m.textContent=sheet.fileName+scanNote(sheet);
    showSheet();
    $('shClaude').hidden=!(sheet.readBy==='scan'&&claudeAvailable());
  }catch(err){if(!live())return;$('shBusy').hidden=true;m.className=err&&err.message==='Stopped.'?'msg':'msg err';m.textContent=err.message||'Could not read this file.'}
}
$('sheetFile').addEventListener('change',e=>{const files=[...(e.target.files||[])];e.target.value='';if(files.length)importSheetFiles(files)});
$('shClaude').onclick=async()=>{if(!lastScan)return;const m=$('shMsg');m.className='msg';$('shResult').hidden=true;$('shClaude').hidden=true;$('shBusy').hidden=false;busyEl='shBusyText';
  try{const imgs=await scanPagesAsJpegs();const r=await readSheetImages(imgs);sheet={...r,title:r.title||sheet&&sheet.title||'',fileName:lastScan.file.name};m.textContent=sheet.fileName+scanNote(sheet);showSheet()}
  catch(err){m.className='msg err';m.textContent=sheetErr(err)+(sheet?' The in-app reading is still below.':'');if(sheet){$('shResult').hidden=false;$('shClaude').hidden=false}}$('shBusy').hidden=true};
/* turn a melody into a saved lab song without leaving the page; tries as written, then whole-song octave lower/shift, else saves with a partial-fit warning */
function songTextFor(sg,opts={}){
  const mel=melUnpack(sg.mel)||melOf(sg.n),cm=opts.chordMode||'melody';
  let useT=tuning,f=fitSong({mel},tuning,{chordMode:cm});
  if(!f){
    const recs=recommendFor({...sg,mel},{chordMode:cm}).filter(x=>!x.misses);
    if(recs[0]){useT=recs[0].t;f=fitSong({mel},useT,{chordMode:cm})}
  }
  if(f)return {tab:f.r.toks.map(tokText).join(' '),tabTuning:{...useT},folded:0,mel,oct:f.oct||null,chordMode:cm,missing:0};
  // Still doesn't fit whole even an octave lower: keep every note intact and save with a warning
  const p=KCore.fitMelody(mel,tuning,{chordMode:cm,partial:true,fast:true});
  const toks=p&&p.toks?p.toks.filter(t=>!t.miss):[];
  return {tab:toks.map(tokText).join(' '),tabTuning:{...tuning},folded:0,mel,oct:p&&p.oct?p.oct:null,chordMode:cm,missing:p&&p.missing?p.missing.length:mel.length};
}
function uniqueTitle(t){let base=(t||'Imported song').trim().slice(0,60)||'Imported song',x=base,k=2;while(songs.some(s_=>s_.title.toLowerCase()===x.toLowerCase()))x=`${base} (${k++})`;return x}
async function addSheetAsSong(sh,opts){
  const title=uniqueTitle(sh.title);const sg={title,n:sh.notes};
  const r=songTextFor(sg,opts);
  const secs=[...new Set(sh.notes.map(x=>x[2]).filter(Boolean))];
  const shifted=r.oct?` (moved ${octWords(r.oct)} to fit)`:'';
  const data={title,tuning:{...r.tabTuning},chords:'',tab:r.tab,tabTuning:{...r.tabTuning},mel:melPack(r.mel),ts:sh.ts||null,oct:r.oct,chordMode:r.chordMode,updated:Date.now(),tempo:sh.tempo?Math.max(40,Math.min(160,Math.round(sh.tempo/5)*5)):null,
    by:sh.readBy==='claude'?'From a sheet photo':sh.readBy==='pdf'?'From a PDF sheet':sh.readBy==='scan'?'From a scanned page':'From '+(sh.fileName||'sheet music'),
    desc:`Transcribed in KomuzLab from ${sh.fileName||'sheet music'}${sh.range?' ('+sh.range+')':''}: ${plural(sh.notes.length,'note')}${secs.length?', '+plural(secs.length,'section'):''}${shifted}.${sh.readBy==='scan'?' Read from the scan in KomuzLab, so check it by ear.':sh.readBy?' Read from a photo, so check it by ear.':''}`};
  const key=await saveSongData(data);return {title,key,oct:r.oct,tuning:r.tabTuning,missing:r.missing||0};
}
$('shSave').onclick=async()=>{if(!sheet)return;const b=$('shSave'),m=$('shSaveMsg');b.disabled=true;m.className='msg';m.textContent='Saving…';
  try{const o={};const r=await addSheetAsSong({...sheet,title:$('shTitle').value||sheet.title},o);
    if(r.missing){
      m.className='msg err';
      m.textContent=`Saved “${r.title}” — warning: ${plural(r.missing,'note')} are out of reach on the komuz (even an octave lower), so you won't be able to play the whole song.`;
    }else{
      const note=r.oct?` Moved ${octWords(r.oct)} to fit ${tuningName(r.tuning)}.`:'';
      m.textContent=`Added “${r.title}” to your songs.${note} It's on the shelf now.`;
    }}
  catch(err){m.className='msg err';m.textContent=err.message||'Could not save.'}b.disabled=false};
/* shelf: one-step add from a sheet photo or file */
$('shelfFile').addEventListener('change',async e=>{
  const files=[...(e.target.files||[])];e.target.value='';if(!files.length)return;
  // PDFs and photos are read in the lab's Import screen, so the pages can be chosen and the melody heard before saving
  if(files.some(f=>/^image\//.test(f.type)||/pdf$/i.test(f.type)||/\.(pdf|heic|heif|jpe?g|png|webp)$/i.test(f.name))){
    setView('analyze');$('im-sheet').click();importSheetFiles(files);return}
  const m=$('shAddMsg'),btn=$('shAddBtn');m.className='msg';m.textContent='';m.hidden=true;btn.hidden=true;$('shAddBusy').hidden=false;$('shAddBusyText').textContent='Opening…';
  try{
    const sh=await readSheetFiles(files,{say:t=>{$('shAddBusyText').textContent=t},busy:t=>{if(t!=null)$('shAddBusyText').textContent=t},busyId:'shAddBusyText'});
    $('shAddBusyText').textContent='Writing it as a komuz tab…';
    const r=await addSheetAsSong(sh,{});
    if(r.missing){m.className='msg err';m.textContent=`Saved “${r.title}” — warning: ${plural(r.missing,'note')} are out of reach on the komuz (even an octave lower), so you won't be able to play the whole song.`}
    else m.textContent=`Added “${r.title}” · ${plural(sh.notes.length,'note')}${r.oct?' · moved '+octWords(r.oct):''}${sh.readBy?' · read from a photo, check it by ear':''}. It's on your first shelf.`;
  }catch(err){m.className='msg err';m.textContent=err.message||'Could not read this file.'}
  $('shAddBusy').hidden=true;btn.hidden=true;m.hidden=!m.textContent;
});
$('shAddStop').onclick=()=>{if(shAbort)shAbort.abort()};

let shOpt='fold';
function showSheet(){
  if(!sheet)return;$('shResult').hidden=false;$('shTitle').value=sheet.title;
  const ms=sheet.notes.map(x=>x[0]),lo=Math.min(...ms),hi=Math.max(...ms),span=hi-lo,beats=sheet.notes.reduce((a,x)=>a+x[1],0);
  $('shStats').textContent=[plural(sheet.notes.length,'note'),sheet.measures?plural(sheet.measures,'bar'):Math.round(beats/4)+' bars (approx.)',sheet.tempo?Math.round(sheet.tempo)+' BPM':null,`range ${nm(lo)}${oct(lo)}–${nm(hi)}${oct(hi)} (${plural(span,'half step')})`,sheet.chords?'chords reduced to the top note':null].filter(Boolean).join(' · ');
  const secs=[...new Set(sheet.notes.map(x=>x[2]).filter(Boolean))];
  $('shSecs').innerHTML=secs.length?'<span class="lbl">Sections</span>'+secs.map(x=>`<span class="chip" style="cursor:default">${escH(x)}</span>`).join(''):'';
  const R=reachOf(tuning),reach=R.hi-R.lo;
  const box=$('shRange');
  const chordN=sheet.notes.filter(x=>Array.isArray(x[5])&&x[5].length>1).length;
  const mel=melOf(sheet.notes),fitHere=fitSong({mel},tuning,{fast:true});
  const fitRec=!fitHere?recommendFor({mel},{limit:3}).find(x=>!x.misses):null;
  if(fitHere){
    const how=fitHere.oct?` (moved ${octWords(fitHere.oct)})`:' as written';
    box.innerHTML=`<div><b>Fits in ${tuningName(tuning)}${how}</b><div class="meta">The melody spans ${plural(span,'half step')}; ${tuningName(tuning)} reaches ${reach}. Every note is kept — no individual notes are changed.</div></div>`;
  }else if(fitRec){
    const how=fitRec.oct?` (${octWords(fitRec.oct)})`:'';
    box.innerHTML=`<div><b>Fits in ${tuningName(fitRec.t)}${how}</b><div class="meta">Too wide for ${tuningName(tuning)} (${span} half steps), even an octave lower, but every note fits in ${tuningName(fitRec.t)}.</div></div>`;
  }else{
    box.innerHTML=`<div><b>Doesn't fully fit on the komuz</b><div class="meta">This melody spans ${plural(span,'half step')}, which is wider than the komuz can play even an octave lower. You can still save it, but you won't be able to play the whole song.</div></div>`;
  }
  if(chordN)box.innerHTML+=`<div class="meta">${plural(chordN,'chord')} kept. In Tabs choose Melody only or Play together.</div>`;
  {  }
}
$('shTitle').addEventListener('input',()=>{if(sheet)sheet.title=$('shTitle').value});
$('shHear').onclick=()=>{if(!sheet)return;const spb=60/(sheet.tempo||90);let t=0.05;sheet.notes.slice(0,64).forEach(([p,b])=>{pluck(p,t,'sh');t+=b*spb})};
$('shOpen').onclick=()=>{
  if(!sheet)return;const b=$('shOpen');b.textContent='Fitting…';b.disabled=true;
  setTimeout(()=>{
    const sg={title:sheet.title.trim()||'Imported song',n:sheet.notes,ts:sheet.ts||null};
    if(sheet.tempo){const tv=Math.max(40,Math.min(160,Math.round(sheet.tempo/5)*5));$('tempo').value=tv;$('tempoVal').textContent=tv}
    let opts={keepKey:true};
    const ok=openLib(sg,opts);
    if(!ok){$('shMsg').className='msg err';$('shMsg').textContent='This melody doesn\'t fit any tuning in positions 0.5–5.'}
    b.textContent='Open in Tabs';b.disabled=false;
  },30);
};
$('im-sheet').onclick=()=>imTab('sheet');$('im-audio').onclick=()=>imTab('audio');
function imTab(k){$('imSheet').hidden=k!=='sheet';$('imAudio').hidden=k!=='audio';$('im-sheet').setAttribute('aria-selected',k==='sheet');$('im-audio').setAttribute('aria-selected',k==='audio');if(k==='audio'){drawWave();drawRoll()}else showSheet()}

