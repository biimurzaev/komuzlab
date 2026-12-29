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

/* ---------- Full song / link Mix & Match (HandSplit 6-Model Arena: local 127.0.0.1:8765 or live HTTPS tunnel via engine-url.json) ---------- */
let ENGINE_URL='http://127.0.0.1:8765';
const engineUrlReady=(async()=>{
  try{
    const q=new URLSearchParams(location.search).get('engine');
    if(q&&/^https?:\/\//i.test(q)){ENGINE_URL=q.replace(/\/+$/,'');return ENGINE_URL}
    if(!/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)&&/^https?:$/.test(location.protocol)){
      const r=await fetch('engine-url.json',{cache:'no-cache'});
      if(r.ok){const j=await r.json();if(j&&typeof j.url==='string'&&/^https?:\/\//i.test(j.url))ENGINE_URL=j.url.replace(/\/+$/,'')}
    }
  }catch(e){}
  return ENGINE_URL;
})();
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
function aiSyncModelControls(){
  const model=$('aiModel')?$('aiModel').value:'nocturne';
  const isSolo=model==='solo_piano'||model==='solo_komuz';
  if($('aiLayout'))$('aiLayout').hidden=isSolo;
  if($('aiLhStyle'))$('aiLhStyle').hidden=isSolo;
  if($('aiLyricsWrap'))$('aiLyricsWrap').hidden=isSolo;
}
if($('aiModel'))$('aiModel').addEventListener('change',aiSyncModelControls);
aiSyncModelControls();
async function aiLoadLibrary(){
  const sel=$('aiLibSelect');
  const msg=$('aiMsg');
  try{
    await engineUrlReady;
    const hRes=await fetch(ENGINE_URL+'/health');
    if(hRes.ok){
      const h=await hRes.json();
      if(msg&&!ai.bundle)msg.textContent='Local engine ready (v'+(h.version||'?')+' · Transkun + Komuz + 6-Model Arena)';
    }
    if(!sel)return;
    const res=await fetch(ENGINE_URL+'/library/handsplit');
    if(!res.ok)return;
    const items=await res.json();
    if(!Array.isArray(items)||!items.length)return;
    sel.innerHTML='<option value="">Import from HandSplit Studio ('+items.length+')…</option>'+
      items.map(it=>'<option value="'+escH(it.job_id)+'">'+escH(it.title)+' · '+escH(it.key)+' · '+it.bpm+' BPM</option>').join('');
    sel.hidden=false;
  }catch(e){
    if(msg&&!ai.bundle)msg.textContent='Local engine offline at '+ENGINE_URL+'. Run engine/start-engine.bat to transcribe links locally.';
  }
}
if($('aiLibSelect'))$('aiLibSelect').addEventListener('change',async e=>{
  const jid=e.target.value;if(!jid)return;
  const msg=$('aiMsg');
  msg.className='msg';msg.textContent='Importing from HandSplit Studio…';
  try{
    await engineUrlReady;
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
  msg.className='msg';msg.textContent='Running '+model.toUpperCase()+' engine locally (may take 1–3 min on CPU)…';
  $('aiMixBox').hidden=true;
  $('aiRunUrl').disabled=true;if($('aiRunFile'))$('aiRunFile').disabled=true;
  try{
    await engineUrlReady;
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
  const splitLayout=$('aiLayout')?$('aiLayout').value:'3_way';
  const lhStyle=$('aiLhStyle')?$('aiLhStyle').value:'balanced';
  const customLyrics=$('aiCustomLyrics')?($('aiCustomLyrics').value||'').trim():'';
  aiRunRequest('/transcribe/url',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url,model,max_sec:maxSec,split_layout:splitLayout,lh_style:lhStyle,custom_lyrics:customLyrics})});
};
if($('aiRunFile'))$('aiRunFile').onclick=()=>{
  if(!ai.file)return;
  const fd=new FormData();
  fd.append('file',ai.file);
  fd.append('model',$('aiModel')?$('aiModel').value:'nocturne');
  fd.append('max_sec',$('aiMaxSec')?$('aiMaxSec').value:'35');
  fd.append('split_layout',$('aiLayout')?$('aiLayout').value:'3_way');
  fd.append('lh_style',$('aiLhStyle')?$('aiLhStyle').value:'balanced');
  fd.append('custom_lyrics',$('aiCustomLyrics')?($('aiCustomLyrics').value||'').trim():'');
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
  if(typeof nvKick==='function'&&pOpen)nvKick();
});
addEventListener('blur',()=>{kbHeld[1]=[];kbHeld[2]=[];kbHeld[3]=[];if(typeof nvKick==='function'&&pOpen)nvKick()});
addEventListener('keydown',e=>{
  if(wrInView())return; // the Write view owns the keys (its own listener); no komuz plucks while writing
  const tg=e.target;if(tg&&((tg.tagName==='INPUT'&&tg.type!=='range')||tg.tagName==='TEXTAREA'||tg.tagName==='SELECT'||tg.isContentEditable))return;
  if(e.ctrlKey||e.metaKey||e.altKey)return;
  const k=KMAP[e.code];
  if(k){e.preventDefault();kbSeen();if(e.repeat)return;kb.on=true;kb.note='';
    const h=kbHeld[k.s];
    if(h.length&&voices[k.s])glide(tuning[k.s]+k.o,0,k.s,0.07);else pluck(tuning[k.s]+k.o,0,k.s);
    kbHeld[k.s]=h.filter(o=>o!==k.o).concat(k.o);kb.offs[k.s]=k.o;nvFlash(k.s,k.o);renderKb();return}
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

