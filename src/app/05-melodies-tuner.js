/* ---------- public-domain melodies (pitch, beats) ---------- */
const LIB=[
 {title:'Ode to Joy',desc:"The theme from the last movement of Beethoven's Ninth Symphony, first heard in Vienna in 1824. It moves mostly in steps, so it sits well in one position.",by:'Beethoven, 1824',n:[[66,1],[66,1],[67,1],[69,1],[69,1],[67,1],[66,1],[64,1],[62,1],[62,1],[64,1],[66,1],[66,1.5],[64,.5],[64,2],[66,1],[66,1],[67,1],[69,1],[69,1],[67,1],[66,1],[64,1],[62,1],[62,1],[64,1],[66,1],[64,1.5],[62,.5],[62,2]]},
 {title:'Twinkle, Twinkle, Little Star',desc:"A French melody from 1761, Ah! vous dirai-je, maman, later used for the English nursery rhyme and Mozart's variations.",by:'Traditional',n:[62,62,69,69,71,71,69,67,67,66,66,64,64,62,69,69,67,67,66,66,64,69,69,67,67,66,66,64,62,62,69,69,71,71,69,67,67,66,66,64,64,62].map((m,i)=>[m,i%7===6?2:1])},
 {title:'Frère Jacques',desc:'A French round from the 18th century. Each phrase repeats once, which makes it good practice for Line by line.',by:'Traditional',n:[[62,1],[64,1],[66,1],[62,1],[62,1],[64,1],[66,1],[62,1],[66,1],[67,1],[69,2],[66,1],[67,1],[69,2],[69,.5],[71,.5],[69,.5],[67,.5],[66,1],[62,1],[69,.5],[71,.5],[69,.5],[67,.5],[66,1],[62,1],[62,1],[57,1],[62,2],[62,1],[57,1],[62,2]]},
 {title:'Für Elise',desc:"Beethoven's bagatelle from about 1810, published in 1867. The opening rocks between two neighbouring notes before it falls away.",by:'Beethoven, 1810 · opening',n:[[76,.5],[75,.5],[76,.5],[75,.5],[76,.5],[71,.5],[74,.5],[72,.5],[69,1],[60,.5],[64,.5],[69,.5],[71,1],[64,.5],[68,.5],[71,.5],[72,1],[64,.5],[76,.5],[75,.5],[76,.5],[75,.5],[76,.5],[71,.5],[74,.5],[72,.5],[69,1],[60,.5],[64,.5],[69,.5],[71,1],[64,.5],[72,.5],[71,.5],[69,1.5]]},
 {title:'Jingle Bells',desc:'Written by James Lord Pierpont and published in 1857. The chorus repeats one note many times: practise even, quick plucks.',by:'James Lord Pierpont, 1857 · chorus',n:[[64,1],[64,1],[64,2],[64,1],[64,1],[64,2],[64,1],[67,1],[60,1.5],[62,.5],[64,4],[65,1],[65,1],[65,1.5],[65,.5],[65,1],[64,1],[64,1],[64,.5],[64,.5],[64,1],[62,1],[62,1],[64,1],[62,2],[67,2],[64,1],[64,1],[64,2],[64,1],[64,1],[64,2],[64,1],[67,1],[60,1.5],[62,.5],[64,4],[65,1],[65,1],[65,1.5],[65,.5],[65,1],[64,1],[64,1],[64,.5],[64,.5],[67,1],[67,1],[65,1],[62,1],[60,4]]},
 {title:'Happy Birthday',desc:'The tune began as Good Morning to All by the Hill sisters in the 1890s. It has one big leap, an octave, on the third line.',by:'Hill sisters, 1890s',n:[[67,.5],[67,.5],[69,1],[67,1],[72,1],[71,2],[67,.5],[67,.5],[69,1],[67,1],[74,1],[72,2],[67,.5],[67,.5],[79,1],[76,1],[72,1],[71,1],[69,2],[77,.5],[77,.5],[76,1],[72,1],[74,1],[72,2]]},
 {title:'When the Saints Go Marching In',desc:'An American spiritual that became a New Orleans jazz standard. Long held notes leave room for slides.',by:'Traditional',n:[[60,1],[64,1],[65,1],[67,4],[60,1],[64,1],[65,1],[67,4],[60,1],[64,1],[65,1],[67,2],[64,2],[60,2],[64,2],[62,4],[64,1],[64,1],[62,1],[60,3],[60,1],[64,1],[67,2],[67,1],[65,3],[64,1],[65,1],[67,2],[64,2],[60,2],[62,2],[60,4]]},
 {title:'Star City',by:'Your sheet · swing',keep:true,swing:true,desc:"A swung bass figure, the same in all four bars: G – B♭ – D climbing to a G held across the beat, then G – F – D falling back. From your sheet: bass clef, 4/4, swing.",n:[[43,.5],[46,.5],[50,.5],[55,1],[55,.5],[53,.5],[50,.5],[43,.5],[46,.5],[50,.5],[55,1],[55,.5],[53,.5],[50,.5],[43,.5],[46,.5],[50,.5],[55,1],[55,.5],[53,.5],[50,.5],[43,.5],[46,.5],[50,.5],[55,1],[55,.5],[53,.5],[50,.5]]},
 {title:'Asman Ai',by:'Your sheet · swing',keep:true,swing:true,desc:"Four bars from your sheet, bass clef in 4/4. Each bar climbs three notes to a note held across the beat, then turns back: from G, then C, then D twice, rising each time.",n:[[43,.5],[46,.5],[50,.5],[55,1],[55,.5],[53,.5],[50,.5],[48,.5],[52,.5],[55,.5],[57,1],[57,.5],[58,.5],[55,.5],[50,.5],[53,.5],[57,.5],[62,1],[62,.5],[60,.5],[57,.5],[50,.5],[53,.5],[57,.5],[62,1],[62,.5],[60,.5],[57,.5]]},
 {title:'Test 1',by:'Your sheet · bars 9–12',keep:true,desc:"Bars 9 to 12 of your sheet, treble clef in 4/4: G – A – B♭ rising to a long D, a quick turn around E, F, D and C, then a long A and a final A an octave up. Rests are folded into the note before them.",n:[[55,.5],[57,.5],[58,.5],[62,3.5],[64,.5],[65,.5],[62,.5],[64,.5],[60,.5],[62,1.5],[57,6],[69,1]]},
 {title:'Lost',by:'Your sheet · F minor',keep:true,desc:"Four bars from your sheet, bass clef with four flats, in 4/4 and played softly. A low F, then a quick sixteenth-note turn around C and D♭ that settles on a long C; the answer bar circles D♭, F, E♭ and C before stepping down to B♭. Rests are folded into the note before them.",n:[[41,1.5],[46,.25],[48,.25],[49,.25],[48,1.75],[49,1.5],[48,.25],[49,.25],[53,.25],[51,.5],[48,.25],[49,.25],[48,.25],[46,.5],[41,1.5],[46,.25],[48,.25],[49,.25],[48,1.75],[49,1.5],[48,.25],[49,.25],[53,.25],[51,.5],[48,.25],[49,.25],[48,.25],[46,.5]]},
 {title:'Greensleeves',desc:'An English ballad from the 16th century, in a lilting three-beat feel and a minor mode.',by:'Traditional, 16th century',n:[[64,1],[67,2],[69,1],[71,1.5],[72,.5],[71,1],[69,2],[66,1],[62,1.5],[64,.5],[66,1],[67,2],[64,1],[64,1.5],[63,.5],[64,1],[66,2],[63,1],[59,2],[64,1],[67,2],[69,1],[71,1.5],[72,.5],[71,1],[69,2],[66,1],[62,1.5],[64,.5],[66,1],[67,1.5],[66,.5],[64,1],[63,1.5],[61,.5],[63,1],[64,3]]},
];
/* fit a melody into a tuning: the whole song moves only by octaves, never single notes */
function reachOf(t){return {lo:Math.min(t[1],t[2],t[3]),hi:Math.max(t[1],t[2],t[3])+KCore.MAXW+3}}
/* song rows [m,beats,sec,slide,meas,chordTones?] -> core mel */
const melPack=m=>m.map(x=>({p:x[0],b:x[1],sec:x[2]||null,sl:!!x[3]})),melUnpack=m=>Array.isArray(m)?m.map(x=>Array.isArray(x)?x:[x.p,x.b,x.sec||null,!!x.sl]):null;
function melOf(n){return n.map(x=>[Array.isArray(x[5])&&x[5].length?x[5].slice():[x[0]],x[1],x[2]||null,!!x[3]])}
function fitSong(sg,t,opts={}){
  const mel=melUnpack(sg.mel)||melOf(sg.n),r=KCore.fitMelody(mel,t,{oct:opts.oct,chordMode:opts.chordMode,secOct:opts.secOct,partial:!!opts.partial});
  return r.toks?{sc:r.cost,sh:12*r.oct,oct:r.oct,r:{toks:r.toks,cost:r.cost},folded:0,mel}:null;
}
/* tunings that fit, best first (KCore.recommendTunings): every tuning that plays it as written, then whole-song
   shifts (oct); least hand movement, outer strings at Si♭ or below, near the current tuning only as a tie-break */
function recommendFor(sg,opts={}){
  const mel=melUnpack(sg.mel)||melOf(sg.n);
  const recs=KCore.recommendTunings(mel,{cur:tuning,lo:LO,hi:HI,limit:opts.limit||5,secOct:opts.secOct,closest:true});
  return recs.map(x=>{const f=fitSong({mel},x.t,{oct:x.oct,chordMode:opts.chordMode,secOct:opts.secOct,partial:!!x.misses});return f?{t:x.t,oct:x.oct,sc:x.score,f,misses:x.misses||0}:null}).filter(Boolean);
}
const moves=r=>Math.max(0,r.toks.filter(t=>t.pos!=null).length-1);
const plural=(n,w)=>n+' '+w+(n===1?'':'s');
let libOpen=null,lastFit=null;
function openLib(sg,opts={}){const prevSong={songMel,songOct,songSecOct,chordMode,lastGood,lastGoodKey,curOct,songScore,songTs,songPickup};songScore=sg.score&&sg.score.bars&&sg.score.bars.length?sg.score:null;songTs=sg.ts||null;songPickup=sg.pickup||0;songMel=melUnpack(sg.mel)||melOf(sg.n);songOct=null;songSecOct={};chordMode=sg.chordMode||(songMel.some(x=>x[0].length>1)?'together':'melody');lastGood=null;lastGoodKey='';curOct=0;if(sg.keep)opts={...opts,keepKey:true};setSwing(sg.swing);if(sg.tempo){$('tempo').value=sg.tempo;$('tempoVal').textContent=sg.tempo}
  if(!songMel.length){({songMel,songOct,songSecOct,chordMode,lastGood,lastGoodKey,curOct,songScore,songTs,songPickup}=prevSong);$('libMsg').className='msg err';$('libMsg').textContent=sg.title+' has no notes.';return false}
  // the tab behind the song keeps every note: as written in this tuning, else a whole-song octave here, else the best tuning
  const here=fitSong(sg,tuning,{...opts,oct:0}),recs=recommendFor(sg,opts),rec=recs.find(x=>!x.misses);
  let use=here,useT=tuning;
  if(!use)use=fitSong(sg,tuning,opts);
  if(!use&&rec){use=rec.f;useT=rec.t}
  let meta=sg.n?sg.n.map(x=>({sec:x[2]||null,sl:!!x[3]})):null;
  if(!use){const r=KCore.fitMelody(songMel,tuning,{chordMode,partial:true}),gone=new Set(r.missing.map(x=>x.i)); // nothing in range plays it whole
    use={r:{toks:r.toks.filter(t=>!t.miss),cost:r.cost}};if(meta)meta=meta.filter((x,i)=>!gone.has(i))}
  $('libMsg').textContent='';libOpen=sg;
  $('tabInput').value=decorate(use.r.toks,meta).map(tokText).join(' ');
  tabTuning={...useT};$('songTitle').value=sg.title;
  lastFit={folded:0,auto:false,title:sg.title};
  $('fitNote').hidden=true;
  const box=$('tabRec');box.hidden=true;tabRecTun='';
  const others=recs.filter(x=>tuningKey(x.t)!==tuningKey(tuning)&&!x.oct);
  if(here&&others.length&&moves(here.r)-moves(others[0].f.r)>=2){ // plays as written here, but a lot of moving around
    $('tabRecText').innerHTML=`<b>${escH(sg.title)}</b> moves around a lot in ${tuningName(tuning)} (${plural(moves(here.r),'position change')}). These tunings make it easier:`;
    recRows($('tabRecOpts'),others,t=>{tuning={...t};renderTuning();openLib(sg);$('tabRec').hidden=true;strum([tuning[3],tuning[2],tuning[1]])});
    box.hidden=false;tabRecTun=tuningKey(tuning);
  }
  // stay: draw it on the screen showing now (Play mode keeps #/play-mode); else go to Play
  if(opts.stay){refreshView();ctxUpdate()}else setView('tabs');saveDraft();return true;
}

/* ---------- tuner ---------- */
let holdOsc=null,holdStr=null,pluckTimer=null,toneMode='pluck';
function stopTone(){if(holdOsc){try{holdOsc.g.gain.setTargetAtTime(0,ctx.currentTime,0.05);holdOsc.o.stop(ctx.currentTime+0.3)}catch(e){}holdOsc=null}clearInterval(pluckTimer);pluckTimer=null;holdStr=null}
function startTone(s){
  stopTone();holdStr=s;const m=tuning[s];
  if(toneMode==='pluck'){pluck(m,0,s);pluckTimer=setInterval(()=>pluck(m,0,s),1500);return}
  const c=ac();if(!c)return;const o=c.createOscillator();o.type='triangle';o.frequency.value=freq(m);
  const g=c.createGain();g.gain.value=0;g.gain.setTargetAtTime(0.25,c.currentTime,0.05);o.connect(g);g.connect(c.destination);o.start();holdOsc={o,g};
}
function renderTuner(){
  const el=$('tunerStrings');el.innerHTML='';
  [3,2,1].forEach(s=>{const b=document.createElement('button');b.dataset.s=s;b.setAttribute('aria-pressed',mic?micLock===s:holdStr===s);
    b.innerHTML=`<span class="lbl">String ${s}</span><b>${nm(tuning[s])}</b><span class="msg">${freq(tuning[s]).toFixed(1)} Hz</span>`;
    b.onclick=()=>{if(mic){micLock=micLock===s?null:s;micLockMsg();renderTuner();return} // while listening: tune only this string
      if(holdStr===s){stopTone()}else startTone(s);renderTuner()};el.appendChild(b)});
}

/* ---------- listening tuner: YIN pitch from the microphone ---------- */
var mic=null,micLock=null,micHist=[],micLast=0;
function pitchYIN(x,sr){ // x: mono frame. Returns Hz or null
  let e=0;for(let i=0;i<x.length;i++)e+=x[i]*x[i];if(Math.sqrt(e/x.length)<0.008)return null;
  const minLag=Math.floor(sr/700),maxLag=Math.ceil(sr/60),W=x.length-maxLag;if(W<64)return null;
  const d=new Float32Array(maxLag+2);
  for(let tau=1;tau<=maxLag+1;tau++){let s=0;for(let j=0;j<W;j++){const df=x[j]-x[j+tau];s+=df*df}d[tau]=s}
  let run=0;d[0]=1;for(let tau=1;tau<=maxLag+1;tau++){run+=d[tau];d[tau]=run?d[tau]*tau/run:1}
  let best=-1;for(let tau=minLag;tau<=maxLag;tau++){if(d[tau]<0.12){while(tau+1<=maxLag&&d[tau+1]<d[tau])tau++;best=tau;break}}
  if(best<0)return null;
  const a=d[best-1],b=d[best],c=d[best+1],den=a-2*b+c;const tb=den?best+0.5*(a-c)/den:best;
  return sr/tb;
}
function micLockMsg(){$('mtLock').textContent=micLock?`Tuning string ${micLock} only (${nm(tuning[micLock])}). Tap it again for the nearest string`:'Picks the nearest string; tap one below to tune only that one'}
async function startMic(){
  const c=ac(),m=$('micMsg');if(!c){m.textContent='This browser has no audio support.';return}
  if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia){m.className='msg err';m.textContent='This browser can\'t use the microphone here. Try the page in Chrome, or tune by ear with the strings below.';return}
  m.className='msg';m.textContent='Asking for the microphone…';
  let stream;try{stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false}})}
  catch(err){m.className='msg err';m.textContent=err&&err.name==='NotAllowedError'?'The microphone was blocked. Allow it for this page in the browser\'s site settings (or open the page in its own tab), then tap Listen again.':'No microphone found, or it is in use by another app.';return}
  stopTone();
  const src=c.createMediaStreamSource(stream),an=c.createAnalyser();an.fftSize=4096;src.connect(an);
  const F=Math.max(1,Math.round(c.sampleRate/12000)),buf=new Float32Array(an.fftSize),x=new Float32Array(Math.floor(an.fftSize/F));
  mic={stream,src,an,F,buf,x,sr:c.sampleRate/F,raf:0,tick:0};micHist=[];micLast=0;micLock=null;micLockMsg();
  icoText($('micBtn'),'stop','Stop listening');$('micBtn').setAttribute('aria-pressed','true');$('mtRead').hidden=false;
  m.textContent='Listening. Pluck one open string and let it ring.';renderTuner();
  const loop=()=>{if(!mic)return;mic.raf=requestAnimationFrame(loop);if(++mic.tick%2)return;micFrame()};loop();
}
function stopMic(){if(!mic)return;cancelAnimationFrame(mic.raf);try{mic.src.disconnect()}catch(e){}mic.stream.getTracks().forEach(t=>t.stop());mic=null;micLock=null;
  icoText($('micBtn'),'microphone','Listen');$('micBtn').setAttribute('aria-pressed','false');$('mtRead').hidden=true;$('micMsg').className='msg';$('micMsg').textContent='Uses the microphone; nothing is recorded or sent';
  document.querySelectorAll('#tunerStrings button.hit').forEach(b=>b.classList.remove('hit'));renderTuner()}
function micHz(m){const {an,F,buf,x,sr}=m;an.getFloatTimeDomainData(buf);
  for(let i=0;i<x.length;i++){let v=0;for(let k=0;k<F;k++)v+=buf[i*F+k];x[i]=v/F}
  return pitchYIN(x,sr)}
function micFrame(){
  const hz=micHz(mic),now=performance.now();
  if(hz==null){if(now-micLast>1500){micHist=[];showReading(null)}return}
  const mm=69+12*Math.log2(hz/440);
  if(micHist.length&&Math.abs(mm-micHist[micHist.length-1])>0.8)micHist=[]; // a new note: start fresh
  micHist.push(mm);if(micHist.length>7)micHist.shift();micLast=now;
  const s=micHist.slice().sort((a,b)=>a-b);showReading(s[Math.floor(s.length/2)],hz);
}
function tunerTarget(mm){ // nearest string, or the one you picked
  if(micLock)return micLock;let best=null;
  [1,2,3].forEach(s=>{const d=Math.abs(mm-tuning[s]);if(best==null||d<best.d)best={s,d}});return best.d<=7?best.s:null}
function showReading(mm,hz){
  const nd=$('mtNeedle'),say=$('mtSay');
  document.querySelectorAll('#tunerStrings button').forEach(b=>b.classList.remove('hit'));
  if(mm==null){$('mtNote').textContent='–';$('mtHz').textContent='pluck a string';nd.style.left='50%';nd.className='mt-needle';say.className='mt-say';say.innerHTML='&nbsp;';return}
  const r=Math.round(mm);$('mtNote').textContent=nm(r)+oct(r);$('mtHz').textContent=hz.toFixed(1)+' Hz';
  const s=tunerTarget(mm);
  if(s==null){nd.style.left='50%';nd.className='mt-needle';say.className='mt-say';say.textContent='Not near any string in '+tuningName(tuning)+'.';return}
  const btn=document.querySelector('#tunerStrings button[data-s="'+s+'"]');if(btn)btn.classList.add('hit');
  const cents=Math.round((mm-tuning[s])*100),shown=Math.max(-50,Math.min(50,cents));
  nd.style.left=(50+shown)+'%';const ok=Math.abs(cents)<=5;nd.className='mt-needle '+(ok?'ok':'off');
  say.className='mt-say '+(ok?'ok':'off');
  const tgt=nm(tuning[s])+oct(tuning[s]);
  say.textContent=ok?`String ${s} is in tune (${tgt})`:Math.abs(cents)>=100?`String ${s}: ${Math.abs(cents/100).toFixed(1)} half steps ${cents<0?'low, tune up':'high, tune down'} to ${tgt}`:`String ${s}: ${Math.abs(cents)} cents ${cents<0?'flat, tune up':'sharp, tune down'} to ${tgt}`;
}
$('micBtn').onclick=()=>{mic?stopMic():startMic()};
$('toneHold').onclick=()=>{toneMode='hold';$('toneHold').setAttribute('aria-pressed','true');$('tonePluck').setAttribute('aria-pressed','false');if(holdStr)startTone(holdStr)};
$('tonePluck').onclick=()=>{toneMode='pluck';$('tonePluck').setAttribute('aria-pressed','true');$('toneHold').setAttribute('aria-pressed','false');if(holdStr)startTone(holdStr)};

