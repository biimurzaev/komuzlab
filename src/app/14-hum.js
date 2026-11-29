/* ---------- Hum: hum a tune with a metronome, live pitch line (transcription after Stop: next step) ---------- */
/* hum-pure:start — metronome, blink, count-in and calibration maths for the Hum window. No DOM, no audio.
   bpm is always quarter notes (like the sheet's ♩ =). The meter says what the metronome clicks: the beat note in simple
   time, the dotted quarter in 6/8, 9/8, 12/8 (or the eighths, when asked). beat = quarter notes per click, n = clicks a bar. */
function humMeter(ts,eighths){const compound=ts[1]===8&&ts[0]>3&&ts[0]%3===0;
  return compound&&!eighths?{beat:1.5,n:ts[0]/3,compound}:{beat:4/ts[1],n:ts[0],compound}}
function humBeatSec(bpm,M){return 60/bpm*M.beat}
/* clicks k >= nextK starting before `until` (k = 0 is the first count-in click at t0; one bar of count-in, so beat 1 of
   the take is k = n). accent: beat 1 of a bar; count: the count-in number shown (n..1), 0 after it. maxK caps the run. */
function humDue(bpm,M,t0,nextK,until,maxK){
  const b=humBeatSec(bpm,M),n=M.n,out=[];
  for(let k=nextK;maxK==null||k<maxK;k++){const t=t0+k*b;if(t>=until)break;out.push({k,t,accent:k%n===0,count:k<n?n-k:0})}
  return out;
}
/* flash cap (photosensitivity): the blink shows on every `every`-th click so it never flashes more than 3 times a second */
function humBlinkEvery(bpm,M){return Math.max(1,Math.ceil(bpm/60/M.beat/3-1e-9))}
/* which clicks blink: beat 1 always, other beats only when at least `every` clicks from the last blink and the next beat 1;
   when a whole bar is shorter than that, beat 1 of every few bars */
function humBlinkOn(k,n,every){
  if(every<=1)return true;const p=k%n;
  if(n>=every)return p%every===0&&(p===0||n-p>=every);
  return p===0&&Math.floor(k/n)%Math.ceil(every/n)===0;
}
/* blink brightness at `now`: 1 on beat 1, 0.55 on the other beats, fading out (ease-out) over 60 % of the beat */
function humBlink(bpm,M,t0,now,maxK){
  const b=humBeatSec(bpm,M);if(now<t0-1e-9)return{level:0,k:-1,accent:false};
  const x=(now-t0)/b,k=Math.floor(x+1e-9),accent=k%M.n===0;
  if((maxK!=null&&k>=maxK)||!humBlinkOn(k,M.n,humBlinkEvery(bpm,M)))return{level:0,k,accent};
  const e=Math.max(0,1-Math.max(0,x-k)/0.6);return{level:e*e*(accent?1:0.55),k,accent};
}
/* the count-in number to show at `now` (n..1 over the first bar), 0 before and after */
function humCountAt(bpm,M,t0,now){if(now<t0)return 0;const k=Math.floor((now-t0)/humBeatSec(bpm,M)+1e-9);return k<M.n?M.n-k:0}
/* calibration: each tap goes to its nearest click when within a third of a beat; one tap per click (the closer one);
   the offset is the median of tap - click in ms (rounded), or null when fewer than 5 clicks got a tap */
function humTapOffset(taps,clicks,beat){
  const best=new Map();
  for(const t of taps){let ci=-1,d=Infinity;clicks.forEach((c,i)=>{if(Math.abs(t-c)<Math.abs(d)){ci=i;d=t-c}});
    if(ci<0||Math.abs(d)>beat/3)continue;if(!best.has(ci)||Math.abs(d)<Math.abs(best.get(ci)))best.set(ci,d)}
  if(best.size<5)return null;
  const s=[...best.values()].sort((x,y)=>x-y),m=s.length;
  return Math.round(1000*(m%2?s[m>>1]:(s[m/2-1]+s[m/2])/2));
}
/* tap tempo: the taps follow the clicks; the field shows quarter notes, 30..240 */
function humTapBpm(perClick,M){return perClick==null?null:Math.max(30,Math.min(240,Math.round(perClick*M.beat)))}
/* pitch lanes on the live view keep their span and move by octaves to keep the voice inside (2 lanes of margin) */
function humRange(r,m){if(m==null)return r;const[lo,hi]=r;let k=0;
  while(m<lo+12*k+2&&k>-8)k--;while(m>hi+12*k-2&&k<8)k++;return[lo+12*k,hi+12*k]}
/* a recording time (AudioContext clock) -> quarter beats after beat 1, with the latency taken off */
function humToBeat(t,beat1,lat,bpm){return(t-lat-beat1)*bpm/60}
function humJoin(chunks){let n=0;for(const c of chunks)n+=c.length;const o=new Float32Array(n);let i=0;for(const c of chunks){o.set(c,i);i+=c.length}return o}
/* ---- after Stop (still no DOM, no audio). mel = [[midi], beats, null, false][]; K = KScore ---- */
/* beats in the first bar when the first note starts at grid beat startBeat (beat 0 = beat 1 after the count-in): 0 when it
   starts on a bar line, else what is left of that bar, so every later bar line falls where the metronome had it. A note
   sung during the count-in (startBeat < 0) gives the pickup */
function humPickup(startBeat,bar){const p=((startBeat%bar)+bar)%bar;return p<1e-9||bar-p<1e-9?0:Math.round((bar-p)*1e6)/1e6}
function humShift(mel,semis){return semis?mel.map(e=>[e[0].map(p=>p+semis),e[1],e[2],e[3]]):mel}
/* a length in beats as text: ¼ ½ ¾ 1 1½ … */
function humLen(b){const q=Math.max(1,Math.round(b*4)),w=Math.floor(q/4),f=['','¼','½','¾'][q%4];return(w||!f?String(w):'')+f}
/* where each note starts: {on (grid beat), bar (bar number on the metronome's grid, the count-in bar is -1)} */
function humOns(mel,startBeat,bar){let t=startBeat;return mel.map(e=>{const on=t;t+=e[1];return{on,bar:Math.floor(on/bar+1e-9)}})}
/* a new song: bars of ts, the key guessed for spelling, the first bar short when the take did not start on a bar line,
   the last bar filled up with rests */
function humSong(K,mel,o){
  const ts=o.ts||[4,4],bar=ts[0]*4/ts[1];
  const s=K.fromMel(mel,{ts,key:K.guessKey(mel.flatMap(e=>e[0])),tempo:o.tempo||90,pickup:humPickup(o.startBeat||0,bar)});
  const i=s.bars.length-1,last=s.bars[i],left=K.barCap(s,i)-last.ev.reduce((t,e)=>t+K.evBeats(e),0);
  if(left>1e-6&&!(i===0&&s.pickup>0)){const v=K.splitBeats(left);if(v)for(const x of v.slice().reverse())last.ev.push({base:x.base,dots:x.dots||0,rest:true,ps:[]})}
  return s;
}
/* the notes as a KScore clipboard ({events, beats, key}) for pasteAt: written in one long bar, so only the sheet's own
   bar lines cut them; spelt in the key at the cursor. Ends where the last note ends. null when there are no notes */
function humClip(K,mel,key){
  if(!mel||!mel.length)return null;
  const tot=mel.reduce((t,e)=>t+e[1],0),s=K.fromMel(mel,{ts:[Math.ceil(tot)+1,4],key:key||0});
  return K.copyRange(s,{bar:0,ev:0},{bar:0,ev:s.bars[0].ev.length-1});
}
/* hum-pure:end */
/* The window: tempo (typed, ±, tap), time signature (locked from Write), metronome Sound / Blink / Both + volume,
   Practice (the beat without recording), Calibrate (tap along 8 clicks), Record → one bar of count-in → live pitch line
   → Stop. All sound goes through the Transport as owner 'hum'; closing (Esc, Close) stops the mic and the clicks.
   The take is kept in __hum.state.take for the transcription:
     {pcm, sr, t0, beat1, startT, bpm, ts, eighths, latencyMs (hardware: output + base + input), tapBiasMs (Calibrate, or 0),
      from, capture, dur}
   Transcription passes latencyMs: take.latencyMs + take.tapBiasMs to KHum.analyze (startT is seconds into pcm). */
const HUM_MODES=['sound','blink','both'];
const HUM={open:false,from:'import',ts:[4,4],eighths:false,tsLocked:false,bpm:90,mode:'both',vol:70,phase:'idle',attempt:0,
  t0:0,beat1:0,nextK:0,maxK:null,clicks:[],taps:[],tapTimes:[],mic:null,raf:0,frames:[],range:[48,67],peak:0,latSec:0,hwMs:0,biasMs:0,take:null,ret:null,ro:null,pv:null,job:0,rest:null};
{const m=lsGet('komuz-hum-metro');if(HUM_MODES.includes(m))HUM.mode=m;const v=lsGet('komuz-hum-vol');if(typeof v==='number'&&v>=0&&v<=100)HUM.vol=v}
const humM=()=>humMeter(HUM.ts,HUM.eighths);
const humBias=()=>{const v=lsGet('komuz-hum-latency');return typeof v==='number'&&isFinite(v)?v:null};
const humPv=()=>HUM.phase==='work'||HUM.phase==='done'; // after Stop: finding the notes / the preview
const humIdleBeat=()=>humPv()?HUM.rest:null;
const humBusy=()=>['asking','count','rec','cal','practice'].includes(HUM.phase);
const humSoundOn=()=>HUM.mode!=='blink'&&HUM.vol>0;
const humBlinkShown=()=>HUM.mode!=='sound'||HUM.vol===0; // Sound with the volume off falls back to Blink
const humOutMs=c=>((c.outputLatency||0)+(c.baseLatency||0))*1000;
/* Safari can leave the context 'interrupted' (a call, another app's audio): resume on the next gesture in the window */
function humWake(c){if(c&&c.state!=='running'&&c.state!=='closed')try{c.resume()}catch(e){}}
/* the AudioContext time being heard right now (or at a performance.now() stamp): clicks line up with what the ear gets */
function humHeard(c,perf){const p=perf==null?performance.now():perf;
  try{const o=c.getOutputTimestamp&&c.getOutputTimestamp();if(o&&o.contextTime>0&&o.performanceTime>0)return o.contextTime+(p-o.performanceTime)/1000}catch(e){}
  return c.currentTime-(performance.now()-p)/1000-humOutMs(c)/1000}
let humNoise=null,humWk=null;
/* the click: ~15 ms of band-passed noise with a fast decay, unpitched so the pitch tracker leaves it alone */
function humClick(c,t,accent){
  if(!humNoise||humNoise.sampleRate!==c.sampleRate){const n=Math.round(c.sampleRate*0.015);humNoise=c.createBuffer(1,n,c.sampleRate);const y=humNoise.getChannelData(0);for(let i=0;i<n;i++)y[i]=(Math.random()*2-1)*Math.exp(-i/(n*0.22))}
  const s=c.createBufferSource(),f=c.createBiquadFilter(),g=c.createGain(),v=HUM.vol/100;
  s.buffer=humNoise;f.type='bandpass';f.frequency.value=accent?3400:2300;f.Q.value=0.9;g.gain.value=(accent?1:0.6)*2.2*v*v;
  s.connect(f);f.connect(g);g.connect(c.destination);s.start(t);
  const un=Transport.track(s,g);if(un)s.onended=un;
}
/* lookahead scheduler: every 25 ms, the clicks due in the next 300 ms go on the AudioContext clock (a stalled main thread
   or a throttled tab does not drop them). A click whose time has passed is skipped and not counted. */
const HUM_AHEAD=0.3;
function humTick(until){
  if(!Transport.is('hum')||!ctx)return;
  const now=ctx.currentTime,due=humDue(HUM.bpm,humM(),HUM.t0,HUM.nextK,Math.max(until||0,now+HUM_AHEAD),HUM.maxK);
  for(const d of due){if(d.t<now)continue;HUM.clicks.push(d.t);if(humSoundOn())humClick(ctx,d.t,d.accent)}
  if(due.length)HUM.nextK=due[due.length-1].k+1;
  if(humPhase())return;
  Transport.timer(()=>humTick(),25);
}
/* start the clicks: the whole count-in bar goes on the clock at once */
function humStartBeat(c,maxK){
  const M=humM();HUM.t0=c.currentTime+0.3;HUM.beat1=HUM.t0+M.n*humBeatSec(HUM.bpm,M);HUM.nextK=0;HUM.maxK=maxK;HUM.clicks=[];
  humTick(HUM.beat1+0.001);
}
/* ---- microphone ---- */
const HUM_WK="registerProcessor('khum-cap',class extends AudioWorkletProcessor{constructor(){super();this.b=new Float32Array(2048);this.n=0;this.t=0;"+
  "this.port.onmessage=e=>{if(e.data==='flush'){this.f();this.port.postMessage({flushed:true})}}}"+
  "f(){if(this.n)this.port.postMessage({t:this.t,d:this.b.slice(0,this.n)});this.n=0}"+
  "process(i){const c=i[0]&&i[0][0];if(c){if(this.n+c.length>this.b.length)this.f();if(!this.n)this.t=currentTime;this.b.set(c,this.n);this.n+=c.length;if(this.n>=1024)this.f()}return true}})";
function humErrKind(e){const n=e&&e.name;
  if(n==='NotAllowedError'||n==='SecurityError'||n==='PermissionDeniedError')return'blocked';
  if(n==='NotFoundError'||n==='DevicesNotFoundError'||n==='OverconstrainedError')return'nodevice';
  if(n==='NotReadableError'||n==='TrackStartError'||n==='AbortError')return'busy';return'other'}
const HUM_ERR={
  blocked:'Microphone is blocked for this page. Allow it in the browser\'s site settings, or open KomuzLab on its own site.',
  nodevice:'No microphone found. Plug one in or pick one in the browser\'s settings, then press Record again.',
  busy:'The microphone is in use by another app, or it could not start. Close the other app and press Record again.',
  lost:'The microphone stopped during the take (unplugged, or taken by another app). Check it and press Record again.',
  insecure:'The microphone only works on a secure page (https). Open KomuzLab on its own site to hum.',
  unsupported:'This browser can\'t use the microphone here. Try a current Chrome, Safari or Firefox.',
  other:'The microphone could not start. Press Record to try again.'};
function humErr(kind){$('humErr').hidden=!kind;$('humErrTxt').textContent=kind?HUM_ERR[kind]||HUM_ERR.other:'';HUM.errKind=kind||null;if(kind){HUM.phase='error';humRender()}}
async function humCapture(c,stream){
  const src=c.createMediaStreamSource(stream),sink=c.createGain();sink.gain.value=0;sink.connect(c.destination);
  const F=Math.max(1,Math.round(c.sampleRate/12000)),tr=stream.getAudioTracks()[0];
  let inMs=0;try{const st=tr&&tr.getSettings&&tr.getSettings();if(st&&typeof st.latency==='number')inMs=st.latency*1000}catch(e){}
  const m={stream,src,sink,node:null,kind:'',chunks:[],t0:null,n:0,sr:c.sampleRate,F,dsr:c.sampleRate/F,lv:[],lOff:0,lp:0,acc:0,accN:0,inMs,flushed:null};
  const onChunk=(t,d)=>{if(HUM.mic!==m)return;if(m.t0==null)m.t0=t;m.chunks.push(d);m.n+=d.length;humLive(m,d)};
  if(window.AudioWorkletNode&&c.audioWorklet&&!window.__humNoWorklet){
    try{
      if(!humWk){const u=URL.createObjectURL(new Blob([HUM_WK],{type:'text/javascript'}));humWk=c.audioWorklet.addModule(u);humWk.then(()=>URL.revokeObjectURL(u),()=>URL.revokeObjectURL(u))}
      await humWk;
      const n=new AudioWorkletNode(c,'khum-cap',{numberOfInputs:1,numberOfOutputs:1,channelCount:1,channelCountMode:'explicit',outputChannelCount:[1]});
      n.port.onmessage=e=>{const d=e.data;if(d&&d.flushed){const f=m.flushed;m.flushed=null;if(f)f()}else if(d&&d.d)onChunk(d.t,d.d)};m.node=n;m.kind='worklet';
    }catch(e){humWk=null;m.node=null}
  }
  if(!m.node){
    const n=c.createScriptProcessor(2048,1,1);
    n.onaudioprocess=e=>{const d=e.inputBuffer.getChannelData(0);onChunk(c.currentTime-d.length/c.sampleRate,d.slice(0))};
    m.node=n;m.kind='script';
  }
  src.connect(m.node);m.node.connect(sink);
  if(tr)tr.onended=()=>{if(HUM.mic!==m)return;const t=HUM.phase;HUM.phase='idle';humHalt();humMsg('');if(t==='count'||t==='rec')humErr('lost')};
  return m;
}
/* the worklet holds up to 1024 samples: ask for them before the take is put together (at most 150 ms) */
function humFlush(m){if(!m||m.kind!=='worklet')return Promise.resolve();
  return new Promise(res=>{const done=()=>{clearTimeout(to);res()},to=setTimeout(()=>{m.flushed=null;res()},150);m.flushed=done;try{m.node.port.postMessage('flush')}catch(e){done()}})}
/* live line: the input, averaged down to ~12 kHz, through KHum.pitchFrames on 40 ms windows every 10 ms */
function humLive(m,d){
  const F=m.F;for(let i=0;i<d.length;i++){m.acc+=d[i];if(++m.accN===F){m.lv.push(m.acc/F);m.acc=0;m.accN=0}}
  const W=Math.round(0.04*m.dsr),hop=Math.round(0.01*m.dsr);
  while(m.lp+W<=m.lOff+m.lv.length){
    const s=m.lp-m.lOff,fr=KHum.pitchFrames(Float32Array.from(m.lv.slice(s,s+W)),m.dsr)[0];
    if(fr)humFrame(m.t0+(m.lp+W/2)*F/m.sr,fr);m.lp+=hop;
  }
  if(m.lp-m.lOff>4096){m.lv.splice(0,m.lp-m.lOff);m.lOff=m.lp}
}
function humFrame(t,fr){
  HUM.peak=Math.max(HUM.peak*0.995,fr.rms);
  const gate=Math.max(0.004,HUM.peak*0.1),on=!!fr.f&&fr.clarity<=0.2&&fr.rms>=gate;
  const m=on?69+12*Math.log2(fr.f/440):null,b=humToBeat(t,HUM.beat1,HUM.latSec,HUM.bpm);
  HUM.frames.push({b,m});
  if(m!=null){const v=HUM.frames.slice(-7).map(x=>x.m).filter(x=>x!=null).sort((x,y)=>x-y);HUM.range=humRange(HUM.range,v[v.length>>1])}
  if(HUM.frames.length>6000)HUM.frames.splice(0,2000);
}
function humDropMic(){const m=HUM.mic;if(!m)return;HUM.mic=null;
  try{m.src.disconnect()}catch(e){}try{m.node.disconnect()}catch(e){}try{m.sink.disconnect()}catch(e){}
  if(m.node.port)try{m.node.port.onmessage=null;m.node.port.close()}catch(e){}
  if(m.kind==='script')m.node.onaudioprocess=null;
  m.stream.getTracks().forEach(t=>{t.onended=null;try{t.stop()}catch(e){}})}
/* everything off: clicks (Transport), mic, animation. Safe to call twice (Transport.stop calls it back). A pending
   microphone request is cancelled too (its attempt token goes stale). */
function humHalt(){
  cancelAnimationFrame(HUM.raf);HUM.raf=0;HUM.attempt++;
  if(Transport.is('hum'))Transport.stop();
  humDropMic();
  if(humBusy())HUM.phase='idle';
  humRender();humDraw(humIdleBeat());
}
async function humRecord(){
  if(HUM.phase==='practice')humHalt();
  if(humBusy())return;
  humErr(null);HUM.phase='idle';
  const c=ac();if(!c){humErr('unsupported');return}
  humWake(c);
  if(window.isSecureContext===false){humErr('insecure');return}
  if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia){humErr('unsupported');return}
  const tok=++HUM.attempt;
  HUM.phase='asking';humMsg('Asking for the microphone…');humRender();
  const gone=()=>tok!==HUM.attempt||!HUM.open||HUM.phase!=='asking';
  let stream;
  try{stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:false,autoGainControl:false,channelCount:1}})}
  catch(e){if(!gone()){humMsg('');humErr(humErrKind(e))}return}
  if(gone()){stream.getTracks().forEach(t=>t.stop());return}
  let m;try{m=await humCapture(c,stream)}catch(e){stream.getTracks().forEach(t=>t.stop());if(!gone()){humMsg('');humErr('other')}return}
  if(gone()){HUM.mic=m;humDropMic();return}
  HUM.mic=m;
  Transport.start('hum');Transport.onStop(humHalt);
  HUM.hwMs=humOutMs(c)+m.inMs;HUM.biasMs=humBias()||0;HUM.latSec=(HUM.hwMs+HUM.biasMs)/1000;
  HUM.frames=[];HUM.peak=0;HUM.take=null;HUM.phase='count';
  humMsg('');humRender();humStartBeat(c,null);humLoop();
}
/* Stop: keep the take for the transcription (the worklet's last samples are fetched first) */
async function humStop(){
  const m=HUM.mic,had=HUM.phase==='rec';
  if(had&&m&&m.t0!=null){
    HUM.phase='stopping';cancelAnimationFrame(HUM.raf);HUM.raf=0;if(Transport.is('hum'))Transport.cut();
    await humFlush(m);
    const pcm=humJoin(m.chunks);
    HUM.take={pcm,sr:m.sr,t0:m.t0,beat1:HUM.beat1,startT:HUM.beat1-m.t0,bpm:HUM.bpm,ts:HUM.ts.slice(),eighths:humM().compound&&HUM.eighths,
      latencyMs:Math.round(HUM.hwMs),tapBiasMs:Math.round(HUM.biasMs),from:HUM.from,capture:m.kind,dur:pcm.length/m.sr};
  }
  HUM.phase=had&&HUM.take?'work':'idle';HUM.rest=HUM.lastNow;humHalt();
  if(HUM.phase==='work')humAnalyze();
  else humMsg('Stopped during the count-in. Press Record when you are ready.');
}
/* ---- after Stop: the take becomes notes. Pitch detection runs once (downsampled to 16 kHz, in a Worker made from the
   embedded hum core; where a Worker can't start, in 12 ms slices on this thread); its segments are kept in HUM.pv, and
   Octave / Simpler rhythm / Snap to key only re-quantise them (KHum.grid).
   HUM.pv = {segs, simple, snap, oct (semitones on top of the sung pitch), raw (mel as sung), mel (shown, kept),
             startBeat (grid beat of the first note), play (while ▶ runs)} ---- */
let humWorker=null,humWorkerUrl=null;
function humWorkerStop(){
  if(humWorker){try{humWorker.terminate()}catch(e){}humWorker=null}
  if(humWorkerUrl){try{URL.revokeObjectURL(humWorkerUrl)}catch(e){}humWorkerUrl=null}
}
const humYield=()=>new Promise(r=>setTimeout(r,0));
/* no Worker (blocked, failed, too slow): the same work on this thread in slices of ~12 ms, resampling first */
async function humSegsSliced(take,tok){
  const step=async(n,by,fn)=>{for(let k=0;k<n;){if(tok!==HUM.job)return false;const t=performance.now();
    while(k<n&&performance.now()-t<12){fn(k,Math.min(n,k+by));k+=by}await humYield()}return tok===HUM.job};
  await humYield();
  let pcm=take.pcm,sr=take.sr;
  if(sr>16000){const out=new Float32Array(KHum.downsampleLen(pcm.length,sr,16000)),src=pcm,r=sr;
    if(!await step(out.length,256,(a,b)=>KHum.downsampleRange(src,r,16000,out,a,b)))return null;pcm=out;sr=16000}
  const total=KHum.frameCount(pcm.length,sr),frames=[];
  if(!await step(total,4,(a,b)=>{for(const x of KHum.framesRange(pcm,sr,a,b))frames.push(x)}))return null;
  return tok===HUM.job?KHum.segment(frames):null;
}
const HUM_WORKER_MS=20000; // a Worker that has not answered by then is dropped for the sliced path
function humSegs(take,tok){
  return new Promise((res,rej)=>{
    let w=null,done=false,dog=0;
    const clean=()=>{clearTimeout(dog);if(w&&humWorker===w)humWorkerStop()};
    const slow=why=>{if(done)return;done=true;clean();if(why)console.warn('Hum: worker '+why+', analysing on the page');humSegsSliced(take,tok).then(res,rej)};
    if(!window.Worker||window.__humNoWorker){slow();return}
    try{
      const src=$('khum').textContent+'\nself.onmessage=function(e){var d=KHum.downsample(e.data.pcm,e.data.sr,16000);self.postMessage({segs:KHum.segment(KHum.pitchFrames(d.pcm,d.sr))})};';
      humWorkerStop();
      humWorkerUrl=URL.createObjectURL(new Blob([src],{type:'text/javascript'}));
      w=humWorker=new Worker(humWorkerUrl);
      w.onmessage=e=>{if(done)return;done=true;clean();res(e.data&&e.data.segs||[])};
      w.onmessageerror=()=>slow('message error');
      w.onerror=e=>{if(e&&e.preventDefault)e.preventDefault();slow('error'+(e&&e.message?': '+e.message:''))};
      dog=setTimeout(()=>slow('timed out'),window.__humWorkerMs||HUM_WORKER_MS);
      w.postMessage({pcm:take.pcm,sr:take.sr});
    }catch(e){slow(String(e))}
  });
}
function humAnalyze(){
  const take=HUM.take,tok=++HUM.job;
  HUM.pv=null;HUM.ask=false;HUM.phase='work';humRender();humStrip();
  humMsg('Finding the notes in your take…');
  try{$('humCancel').focus({preventScroll:true})}catch(e){}
  try{loadSamples()}catch(e){}
  const show=(segs,failed)=>{
    if(tok!==HUM.job||!HUM.open||HUM.take!==take)return;
    try{
      HUM.pv={segs:segs||[],simple:false,snap:false,oct:0,raw:[],mel:[],startBeat:0,play:null};
      humQuant(true);
    }catch(e){console.error('Hum: turning the take into notes failed',e);HUM.pv={segs:[],simple:false,snap:false,oct:0,raw:[],mel:[],startBeat:0,play:null};failed=true}
    HUM.phase='done';HUM.failed=!!failed;
    humRender();humStrip();humPvMsg();humDraw(HUM.rest);
    try{(HUM.pv.mel.length?$('humKeep'):$('humRedo')).focus({preventScroll:true})}catch(e){}
  };
  humSegs(take,tok).then(s=>show(s),e=>{console.error('Hum: analysing the take failed',e);show([],true)});
}
function humQuant(first){
  const pv=HUM.pv,t=HUM.take;
  let g;try{g=KHum.grid(pv.segs,{bpm:t.bpm,ts:t.ts,startT:t.startT,unit:pv.simple?0.5:0.25,latencyMs:t.latencyMs+t.tapBiasMs,snapKey:pv.snap})}catch(e){g={mel:[],startBeat:0}}
  pv.raw=g.mel;pv.startBeat=g.startBeat;
  // the canvas rests one beat before the first note (or where the take stopped, when there are none)
  if(g.mel.length){const M=humM(),bar=M.n*M.beat;HUM.rest=g.startBeat-1+0.65*Math.max(8,2*bar)}
  if(first)pv.oct=KHum.chooseOctave(g.mel,tuning);
  pv.mel=humShift(g.mel,pv.oct);
}
function humPvMsg(){const n=HUM.pv?HUM.pv.mel.length:0;
  humMsg(HUM.failed?'Something went wrong while finding the notes.':!n?'':`${n} ${n===1?'note':'notes'} found. Play them back, then keep them or try again.`)}
function humStrip(){
  const el=$('humStrip'),pv=HUM.pv;
  if(HUM.phase==='work'||!pv){el.setAttribute('aria-busy','true');el.innerHTML=Array(10).fill('<span class="skel hum-sk"></span>').join('');return}
  el.removeAttribute('aria-busy');
  const t=HUM.take,bar=t.ts[0]*4/t.ts[1],ons=humOns(pv.mel,pv.startBeat,bar);let h='',last=null;
  pv.mel.forEach((e,i)=>{const m=e[0][0],len=humLen(e[1]);
    if(last!=null&&ons[i].bar!==last)h+='<i class="hum-bl" aria-hidden="true"></i>';last=ons[i].bar;
    h+=`<span class="hum-n" role="listitem" data-i="${i}" style="--w:${Math.min(4,e[1])}" aria-label="${so(m)} ${oct(m)}, ${len} ${e[1]===1?'beat':'beats'}"><b class="body-4" aria-hidden="true">${so(m)}<sub>${oct(m)}</sub></b><small class="caption-5" aria-hidden="true">${len}</small></span>`});
  el.innerHTML=h;el.scrollTop=0;
}
function humMark(i){
  const el=$('humStrip');el.querySelectorAll('.hum-n.on').forEach(n=>n.classList.remove('on'));
  const n=i>=0?el.querySelector('.hum-n[data-i="'+i+'"]'):null;if(!n)return;
  n.classList.add('on');
  if(n.offsetTop<el.scrollTop||n.offsetTop+n.offsetHeight>el.scrollTop+el.clientHeight)el.scrollTop=Math.max(0,n.offsetTop-8);
}
/* ▶: the notes on the komuz sample at the take's tempo, one voice (each note damps the one before) */
function humPlay(){
  const pv=HUM.pv;if(HUM.phase!=='done'||!pv||!pv.mel.length)return;
  if(pv.play){Transport.stop();return}
  const c=ac();if(!c)return;humWake(c);
  const spb=60/HUM.take.bpm,lead=0.12,ons=[];let b=0;
  Transport.start('hum');
  pv.mel.forEach(e=>{ons.push(b);pluck(e[0][0],lead+b*spb,'hum');b+=e[1]});
  pv.play={t0:c.currentTime+lead,ons,end:b,i:-1};
  Transport.onStop(humPlayOff);
  Transport.timer(()=>Transport.end(),(lead+b*spb+0.5)*1000);
  humRender();
  cancelAnimationFrame(HUM.raf);
  const step=()=>{
    const P=HUM.pv&&HUM.pv.play;if(!P||!ctx){HUM.raf=0;return}
    const at=(humHeard(ctx)-P.t0)*HUM.take.bpm/60;let i=-1;while(i+1<P.ons.length&&P.ons[i+1]<=at)i++;
    if(at>=P.end)i=-1;
    if(i!==P.i){P.i=i;humMark(i)}
    const hb=HUM.pv.startBeat+Math.max(0,Math.min(at,P.end));humDraw(Math.max(HUM.rest,hb),hb);
    HUM.raf=requestAnimationFrame(step);
  };
  HUM.raf=requestAnimationFrame(step);
}
function humPlayOff(){
  const pv=HUM.pv;if(!pv||!pv.play)return;
  pv.play=null;cancelAnimationFrame(HUM.raf);HUM.raf=0;humMark(-1);humRender();humDraw(HUM.rest);
}
function humPvStop(){if(HUM.pv&&HUM.pv.play&&Transport.is('hum'))Transport.stop()}
function humOctave(d){
  const pv=HUM.pv;if(HUM.phase!=='done'||!pv||!pv.mel.length)return;
  const ps=pv.raw.map(e=>e[0][0]),lo=Math.min(...ps)+pv.oct+d,hi=Math.max(...ps)+pv.oct+d;
  if(lo<24||hi>96)return;
  humPvStop();pv.oct+=d;pv.mel=humShift(pv.raw,pv.oct);humRender();humStrip();
}
function humToggle(k){
  const pv=HUM.pv;if(HUM.phase!=='done'||!pv)return;
  humPvStop();pv[k]=!pv[k];humQuant(false);humRender();humStrip();humPvMsg();humDraw(HUM.rest);
}
/* Redo: back to ready, same tempo and beat mode; the take is dropped */
function humRedo(){
  if(!humPv())return;
  HUM.job++;humWorkerStop();humPvStop();
  HUM.pv=null;HUM.ask=false;HUM.take=null;HUM.frames=[];HUM.rest=null;HUM.phase='idle';
  humMsg('Ready for another take. Press Record.');humRender();humDraw();
  try{$('humRec').focus({preventScroll:true})}catch(e){}
}
/* Keep. From Import: a new song on the sheet (unsaved draft). From Write: over the sheet from the cursor, like a
   paste: one undo step, the sheet's tempo and time signature stay, the new notes end up selected */
function humKeep(force){
  const pv=HUM.pv,t=HUM.take;if(HUM.phase!=='done'||!pv||!pv.mel.length||!t)return;
  const mel=pv.mel,n=mel.length,cant=()=>humMsg("These notes can't be written on the sheet as they are. Turn on Simpler rhythm, or try again.");
  if(HUM.from==='write'&&wr.score){
    let at=wr.cur;if(wrRangeOk()){const r=wr.range;at=wrCmp(r.a,r.b)<=0?r.a:r.b}
    let res;
    try{res=KScore.pasteAt(wr.score,at,humClip(KScore,mel,KScore.ctx(wr.score,Math.min(at.bar,wr.score.bars.length-1)).key))}catch(e){cant();return}
    humClose();wrNoRange();wr.sel=null;
    wrPush({score:res.score,cur:res.cur||at});
    if(res.range&&res.range.a&&res.range.b)wrSetRange(res.range.a,res.range.b);
    wrSay(`Added ${n} hummed ${n===1?'note':'notes'} at the cursor. Undo takes them out.`);
    return;
  }
  let s;try{s=humSong(KScore,mel,{ts:t.ts,tempo:t.bpm,startBeat:pv.startBeat})}catch(e){cant();return}
  // unsaved work on the sheet: ask here first, with the take still open; nothing closes until the user says so
  if(force!==true&&wr.dirty&&wr.score&&!wrIsEmpty(wr.score)){humPvStop();HUM.ask=true;humRender();try{$('humAskYes').focus({preventScroll:true})}catch(e){}return}
  HUM.ask=false;humClose();setView('write');
  wrLoad(s,{title:'Hummed melody',dirty:true});wrKeyHint(s.bars[0].key);
}
function humAskNo(){HUM.ask=false;humRender();try{$('humKeep').focus({preventScroll:true})}catch(e){}}
/* ---- Practice: the count-in and the beat, no microphone, until Stop ---- */
function humPractice(){
  if(HUM.phase==='practice'){humHalt();humMsg('');return}
  if(humBusy())return;const c=ac();if(!c)return;humWake(c);
  humErr(null);Transport.start('hum');Transport.onStop(humHalt);
  HUM.phase='practice';HUM.frames=[];HUM.latSec=0;
  humMsg('Practice: the count-in, then the beat. Nothing is recorded.');
  humRender();humStartBeat(c,null);humLoop();
}
/* ---- calibration: tap along 8 clicks; the median offset is this device's timing ---- */
function humCalibrate(){
  if(humBusy())return;const c=ac();if(!c)return;humWake(c);
  humErr(null);Transport.start('hum');Transport.onStop(humHalt);
  HUM.phase='cal';HUM.taps=[];
  humMsg(humSoundOn()?'Tap with each click: 8 clicks. Use the button, Space or Enter.':'Tap with each blink: 8 blinks. Use the button, Space or Enter.');
  humRender();humStartBeat(c,8);humLoop();$('humCalV').textContent='0 of 8 taps';
  Transport.timer(humCalDone,(HUM.t0-c.currentTime+8*humBeatSec(HUM.bpm,humM())+0.3)*1000);
}
function humCalTap(perf){if(HUM.phase!=='cal'||!ctx)return;HUM.taps.push(humHeard(ctx,perf));$('humCalV').textContent=`${Math.min(8,HUM.taps.length)} of 8 taps`}
function humCalDone(){
  if(HUM.phase!=='cal')return;
  const off=humTapOffset(HUM.taps,HUM.clicks,humBeatSec(HUM.bpm,humM()));
  HUM.phase='idle';humHalt();
  if(off==null)humMsg('Not enough taps landed near the beat. Press Calibrate and try again.');
  else{lsSet('komuz-hum-latency',off);humMsg(`Saved: you tap ${off>0?'+':''}${off} ms against the beat. Takes are lined up with that.`)}
  humRender();
}
/* count-in over -> recording; the longest take ends itself. From the scheduler too, so a hidden tab (no frames) still moves on. true when it stopped */
function humPhase(){
  if(HUM.phase==='count'&&ctx&&humHeard(ctx)>=HUM.beat1){HUM.phase='rec';humRender();humSay('Recording')}
  if(HUM.phase==='rec'&&HUM.mic&&HUM.mic.n/HUM.mic.sr>180){humStop().then(()=>humMsg('Stopped after 3 minutes, the longest take.'));return true}
  return false;
}
/* ---- animation: blink, count-in, canvas ---- */
function humLoop(){
  cancelAnimationFrame(HUM.raf);
  const step=()=>{
    if(!humBusy()||!ctx){HUM.raf=0;return}
    const now=humHeard(ctx);
    if(humPhase())return;
    const M=humM(),bl=humBlink(HUM.bpm,M,HUM.t0,now,HUM.maxK),counting=HUM.phase==='count'||(HUM.phase==='practice'&&now<HUM.beat1);
    const cnt=counting?humCountAt(HUM.bpm,M,HUM.t0,now):0;
    humShowBlink(humBlinkShown()?bl.level:0,cnt,humBlinkShown());
    if(cnt&&cnt!==HUM.lastCnt)humSay(String(cnt));HUM.lastCnt=cnt;
    if(HUM.phase!=='cal')humDraw((now-HUM.beat1)*HUM.bpm/60);
    HUM.raf=requestAnimationFrame(step);
  };
  HUM.lastCnt=0;HUM.raf=requestAnimationFrame(step);
}
/* the disc: 0.08 -> 1 opacity (and a small scale) on a blink; with reduced motion only a gentle 0.6 -> 1 opacity change */
function humShowBlink(level,cnt,on){
  const el=$('humBlink'),disc=el.firstElementChild,n=$('humCount'),rm=RM.matches&&on&&humBusy();
  const op=rm?0.6+0.4*level:0.08+0.92*level;
  disc.style.opacity=op.toFixed(3);
  disc.style.transform=RM.matches?'':`scale(${(0.86+0.14*level).toFixed(3)})`;
  n.textContent=cnt?String(cnt):'';n.style.color=op>0.5?'var(--on-accent)':'var(--ink)';
}
let humCol=null;
function humDraw(nowBeat,head){
  const cv=$('humCv');if(!cv||!HUM.open)return;
  const dpr=Math.min(2,window.devicePixelRatio||1),w=cv.clientWidth,h=cv.clientHeight;if(!w||!h)return;
  if(cv.width!==Math.round(w*dpr)||cv.height!==Math.round(h*dpr)){cv.width=Math.round(w*dpr);cv.height=Math.round(h*dpr)}
  if(!humCol){const cs=getComputedStyle(document.documentElement),g=k=>cs.getPropertyValue(k).trim();humCol={ink:g('--ink'),muted:g('--muted'),line:g('--line'),strong:g('--line-strong'),accent:g('--accent'),paper:g('--paper'),font:g('--font')}}
  const C=humCol,x2=cv.getContext('2d');x2.setTransform(dpr,0,0,dpr,0,0);x2.clearRect(0,0,w,h);
  const M=humM(),step=M.beat,bar=M.n*M.beat,start=-bar,gut=44,pw=w-gut,top=24,ph=h-top-8;
  if(nowBeat==null)nowBeat=start;
  const span=Math.max(8,2*bar),ppb=pw/span,view=Math.max(start,nowBeat-0.65*span);
  const X=b=>gut+(b-view)*ppb,[lo,hi]=HUM.range,Y=m=>top+(hi-m)/(hi-lo)*ph;
  x2.font=`500 12px ${C.font||'sans-serif'}`;x2.textBaseline='middle';
  // the count-in bar, shaded
  const ci0=Math.max(gut,X(start)),ci1=Math.min(w,X(0));if(ci1>ci0){x2.fillStyle=C.paper;x2.fillRect(ci0,top,ci1-ci0,ph)}
  // lanes: natural notes, Do stronger, labelled Do Re Mi (labels thinned so they never overlap)
  let lastY=1e9;for(let m=Math.ceil(lo);m<=hi;m++){const pc=((m%12)+12)%12;if(![0,2,4,5,7,9,11].includes(pc))continue;const y=Math.round(Y(m))+.5;
    x2.strokeStyle=pc===0?C.strong:C.line;x2.lineWidth=1;x2.beginPath();x2.moveTo(gut,y);x2.lineTo(w,y);x2.stroke();
    if(y<=lastY-13){lastY=y;x2.fillStyle=pc===0?C.ink:C.muted;x2.textAlign='left';x2.fillText(so(m)+(pc===0?oct(m):''),4,y)}}
  // beats and bars (beat 1 of the take in the accent colour)
  const k0=Math.ceil((view-start)/step-1e-9),k1=Math.floor((view+span-start)/step+1e-9);
  for(let k=k0;k<=k1;k++){const b=start+k*step,x=Math.round(X(b))+.5,q=(b-start)/bar,isBar=Math.abs(q-Math.round(q))<1e-6,one=Math.abs(b)<1e-6;
    x2.strokeStyle=one?C.accent:isBar?C.strong:C.line;x2.lineWidth=one?2:isBar?1.5:1;
    x2.beginPath();x2.moveTo(x,top);x2.lineTo(x,top+ph);x2.stroke();
    if(isBar){const bi=Math.round(b/bar);x2.fillStyle=bi<0?C.muted:C.ink;x2.textAlign='left';x2.fillText(bi<0?'count-in':'bar '+(bi+1),x+4,top/2)}}
  // the live pitch line
  x2.strokeStyle=C.accent;x2.lineWidth=3;x2.lineJoin='round';x2.lineCap='round';x2.beginPath();
  let pen=false,pb=0,pm=0;const lineEnd=humPv()?view+span+0.2:nowBeat+0.2; // after Stop the whole line stays
  for(const f of HUM.frames){
    if(f.m==null||f.b<view-0.2||f.b>lineEnd||f.m<lo-1||f.m>hi+1){pen=false;continue}
    const x=X(f.b),y=Y(f.m);
    if(pen&&f.b-pb<0.15&&Math.abs(f.m-pm)<2.5)x2.lineTo(x,y);else x2.moveTo(x,y);pen=true;pb=f.b;pm=f.m}
  x2.stroke();
  // the notes found, on the pitch they were sung at (under the line they came from)
  if(HUM.phase==='done'&&HUM.pv&&HUM.pv.mel.length){
    const pv=HUM.pv,lane=Math.max(6,Math.min(14,ph/(hi-lo)));let b=pv.startBeat;
    x2.save();x2.beginPath();x2.rect(gut,top,pw,ph);x2.clip();
    pv.raw.forEach((e,i)=>{const x=X(b),wd=Math.max(3,e[1]*ppb-2),y=Y(e[0][0]);b+=e[1];
      if(x>w||x+wd<gut)return;
      x2.globalAlpha=pv.play&&pv.play.i===i?0.75:0.28;x2.fillStyle=C.accent;
      if(x2.roundRect){x2.beginPath();x2.roundRect(x+1,y-lane/2,wd,lane,3);x2.fill()}else x2.fillRect(x+1,y-lane/2,wd,lane)});
    x2.restore();x2.globalAlpha=1;
  }
  // playhead
  if(['count','rec','practice'].includes(HUM.phase)||(HUM.phase==='done'&&HUM.pv&&HUM.pv.play)){const x=Math.round(X(head!=null?head:nowBeat))+.5;if(x>=gut&&x<=w){x2.strokeStyle=C.ink;x2.lineWidth=2;x2.beginPath();x2.moveTo(x,top-4);x2.lineTo(x,top+ph);x2.stroke()}}
  HUM.lastNow=nowBeat;
}
/* ---- the window ---- */
function humMsg(t){$('humMsg').textContent=t||''}
function humSay(t){$('humLive').textContent=t}
function humSetBpm(v){v=Math.round(Number(v));if(!isFinite(v)||!v)v=HUM.bpm;HUM.bpm=Math.max(30,Math.min(240,v));$('humBpm').value=HUM.bpm;humRender()}
function humRender(){
  if(!HUM.open)return;
  const busy=humBusy(),p=HUM.phase,cal=p==='cal',prac=p==='practice',M=humM();
  ['humBpm','humSlower','humFaster','humTap'].forEach(id=>$(id).disabled=busy);
  if(document.activeElement!==$('humBpm'))$('humBpm').value=HUM.bpm;
  const tsTxt=HUM.ts[0]+'/'+HUM.ts[1];
  $('humTsPick').hidden=HUM.tsLocked;$('humTsLock').hidden=!HUM.tsLocked;$('humTsLock').textContent=tsTxt+' · from the sheet';
  $('humTsPick').querySelectorAll('button[data-ts]').forEach(b=>{b.setAttribute('aria-pressed',String(b.dataset.ts===tsTxt));b.disabled=busy});
  const e8=$('humEighths');e8.hidden=!M.compound;e8.setAttribute('aria-pressed',String(!!HUM.eighths));e8.disabled=busy;
  $('humMetro').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.m===HUM.mode)));
  $('humVol').value=HUM.vol;$('humVolV').textContent=HUM.vol?HUM.vol+' %':'off · Blink only';
  $('humBlinkNote').hidden=!(HUM.mode==='sound'&&HUM.vol===0);
  const cb=$('humCal');cb.disabled=busy&&!cal;cb.textContent=cal?'Tap here with each beat':'Calibrate';cb.classList.toggle('on',cal);
  if(!cal){const b=humBias();$('humCalV').textContent=b==null?'Not calibrated: uses the latency your device reports.':`Your offset: ${b>0?'+':''}${b} ms`}
  const pr=$('humPrac');pr.disabled=busy&&!prac;icoText(pr,prac?'stop':'play',prac?'Stop practice':'Practice');pr.setAttribute('aria-pressed',String(prac));
  const r=$('humRec'),lbl=p==='asking'?'Starting…':p==='count'||p==='rec'||p==='stopping'?'Stop':p==='done'?'Record again':'Record';
  r.disabled=p==='asking'||p==='stopping'||cal;icoText(r,p==='count'||p==='rec'||p==='stopping'?'stop':'microphone',lbl);
  if(p==='count')r.setAttribute('aria-label','Stop, counting in');else r.removeAttribute('aria-label');
  $('humWin').dataset.phase=p;
  if(!busy)humShowBlink(0,0,false);
  // after Stop
  const pvOn=humPv(),pv=HUM.pv,has=p==='done'&&!!pv&&pv.mel.length>0,none=p==='done'&&!has;
  $('humPv').hidden=!pvOn;
  if(pvOn){
    $('humStrip').hidden=none;$('humNone').hidden=!none;
    $('humNoneT').textContent=HUM.failed?'Those notes could not be worked out.':'No notes found in that take.';
    $('humNoneS').textContent=HUM.failed?'Press Redo and hum it again. If it keeps happening, upload a recording instead.':'Hum a little louder or closer to the microphone, on "la" or "da", and try again.';$('humPvC').hidden=none;
    ['humPlay','humOctDn','humOctUp','humSimple','humSnap'].forEach(id=>$(id).disabled=!has);
    const playing=!!(pv&&pv.play);icoText($('humPlay'),playing?'stop':'play',playing?'Stop':'Play');
    if(has){const ps=pv.raw.map(e=>e[0][0]),k=pv.oct/12;
      $('humOctDn').disabled=Math.min(...ps)+pv.oct-12<24;$('humOctUp').disabled=Math.max(...ps)+pv.oct+12>96;
      $('humOctV').textContent=k===0?'as sung':(k>0?'+':'−')+Math.abs(k)+(Math.abs(k)===1?' octave':' octaves')}
    else $('humOctV').textContent='';
    $('humSimple').setAttribute('aria-pressed',String(!!(pv&&pv.simple)));$('humSnap').setAttribute('aria-pressed',String(!!(pv&&pv.snap)));
    $('humAsk').hidden=!(has&&HUM.ask);if(HUM.ask&&has)$('humPvC').hidden=true;
    const k=$('humKeep');k.hidden=none||!!HUM.ask;k.disabled=!has;k.textContent=HUM.from==='write'?'Keep: add to the sheet':'Keep: open in Write';
    $('humRedo').classList.toggle('ghost',!none);
    $('humCv').setAttribute('aria-label',has?'Your pitch line with the notes found under it':'Live pitch line over the beat grid');
  }
}
function humFocusables(){return[...$('humWin').querySelectorAll('button,input,select,[tabindex]:not([tabindex="-1"])')].filter(el=>!el.disabled&&el.offsetParent!==null)}
function humOpen(o={}){
  if(HUM.open)return;
  Transport.stop();
  HUM.open=true;HUM.from=o.from==='write'?'write':'import';
  if(o.ts&&o.ts.length===2)HUM.ts=[o.ts[0],o.ts[1]];HUM.tsLocked=o.tsLocked!=null?!!o.tsLocked:HUM.from==='write';
  if(o.bpm)HUM.bpm=Math.max(30,Math.min(240,Math.round(o.bpm)));
  HUM.job++;HUM.phase='idle';HUM.frames=[];HUM.take=null;HUM.pv=null;HUM.ask=false;HUM.rest=null;HUM.tapTimes=[];if(o.range)HUM.range=o.range;
  HUM.ret=document.activeElement;
  $('humTtl').textContent=HUM.from==='write'?'Hum here':'Hum a song';
  $('humSub').textContent=HUM.from==='write'?'Hum a phrase and it goes into the sheet at the cursor. Press Record, wait for the count-in, and hum along with the beat.':'Set the tempo, press Record, wait for the count-in and hum along with the beat.';
  humMsg('');humErr(null);
  const w=$('humWin');w.hidden=false;$('main').inert=true;$('knav').inert=true;document.querySelector('a.skip').inert=true;lockScroll();
  const box=w.firstElementChild;box.classList.remove('reveal');void box.offsetWidth;box.classList.add('reveal');
  humRender();humDraw();
  if(!HUM.ro&&window.ResizeObserver){HUM.ro=new ResizeObserver(()=>{if(HUM.open&&!HUM.raf)humDraw(humIdleBeat())});HUM.ro.observe($('humCv'))}
  try{$('humRec').focus({preventScroll:true})}catch(e){}
}
function humClose(){
  if(!HUM.open)return;
  HUM.job++;humWorkerStop();humHalt();HUM.open=false;HUM.pv=null;
  $('humWin').hidden=true;$('main').inert=false;$('knav').inert=false;document.querySelector('a.skip').inert=false;lockScroll();
  const r=HUM.ret;HUM.ret=null;if(r&&r.isConnected&&r.focus)try{r.focus({preventScroll:true})}catch(e){}
}
/* the fallback when the mic can't be used: the Import recording path, file picker open */
function humUpload(){humClose();setView('analyze');imTab('audio');$('audioFile').click()}
$('humClose').onclick=humClose;
$('humRec').onclick=()=>{const p=HUM.phase;if(p==='count'||p==='rec')humStop();else humRecord()};
$('humPrac').onclick=humPractice;
$('humPlay').onclick=humPlay;$('humOctDn').onclick=()=>humOctave(-12);$('humOctUp').onclick=()=>humOctave(12);
$('humSimple').onclick=()=>humToggle('simple');$('humSnap').onclick=()=>humToggle('snap');
$('humKeep').onclick=()=>humKeep();$('humAskYes').onclick=()=>humKeep(true);$('humAskNo').onclick=humAskNo;$('humRedo').onclick=humRedo;$('humCancel').onclick=humClose;
$('humUpload').onclick=humUpload;
$('humWin').addEventListener('pointerdown',()=>{if(ctx)humWake(ctx)},true);
$('humSlower').onclick=()=>humSetBpm(HUM.bpm-1);$('humFaster').onclick=()=>humSetBpm(HUM.bpm+1);
$('humBpm').addEventListener('change',e=>humSetBpm(e.target.value));
$('humTap').onclick=()=>{
  const now=performance.now();HUM.tapTimes.push(now);if(HUM.tapTimes.length>16)HUM.tapTimes.shift();
  const bpm=humTapBpm(KHum.tapTempo(HUM.tapTimes),humM());
  let run=1;for(let i=HUM.tapTimes.length-1;i>0&&HUM.tapTimes[i]-HUM.tapTimes[i-1]<=2000;i--)run++;
  if(bpm){humSetBpm(bpm);humMsg(`Tempo ${bpm} from your taps. Keep tapping to refine it.`)}
  else{const left=4-Math.min(run,3);humMsg(`Tap ${left} more ${left===1?'time':'times'} with the beat.`)}
};
$('humTsPick').addEventListener('click',e=>{const b=e.target.closest('button[data-ts]');if(!b||HUM.tsLocked||humBusy())return;HUM.ts=b.dataset.ts.split('/').map(Number);HUM.tapTimes=[];humRender();humDraw()});
$('humEighths').onclick=()=>{if(humBusy())return;HUM.eighths=!HUM.eighths;HUM.tapTimes=[];humRender();humDraw()};
$('humMetro').addEventListener('click',e=>{const b=e.target.closest('button[data-m]');if(!b)return;HUM.mode=b.dataset.m;lsSet('komuz-hum-metro',HUM.mode);humRender()});
$('humVol').addEventListener('input',e=>{HUM.vol=Math.max(0,Math.min(100,Number(e.target.value)||0));lsSet('komuz-hum-vol',HUM.vol);humRender()});
$('humCal').addEventListener('pointerdown',e=>{if(HUM.phase==='cal'){e.preventDefault();humCalTap(e.timeStamp)}});
$('humCal').addEventListener('click',e=>{if(HUM.phase==='cal')return;humCalibrate()});
/* keys while the window is open: Esc closes it (one Esc, one action), Tab stays inside, Space/Enter tap during Calibrate,
   and nothing reaches the screen underneath (Write shortcuts, the komuz keyboard). Capture phase, so it runs first. */
addEventListener('keydown',e=>{
  if(!HUM.open)return;
  if(ctx)humWake(ctx);
  if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();humClose();return}
  if(HUM.phase==='cal'&&(e.key===' '||e.key==='Enter')){e.preventDefault();if(!e.repeat)humCalTap(e.timeStamp)}
  else if(e.key==='Tab'){const f=humFocusables();if(f.length){const i=f.indexOf(document.activeElement);
    if(e.shiftKey&&i<=0){e.preventDefault();f[f.length-1].focus()}else if(!e.shiftKey&&(i<0||i===f.length-1)){e.preventDefault();f[0].focus()}}}
  else if(e.key==='Enter'&&e.target===$('humBpm')){e.preventDefault();humSetBpm(e.target.value)}
  e.stopPropagation();
},true);
$('humImport').onclick=()=>humOpen({from:'import'});
$('wrHum').onclick=()=>{if(!wr.score)return;const c=KScore.ctx(wr.score,wrCurBar());humOpen({from:'write',ts:c.ts,tsLocked:true,bpm:c.tempo})};
window.__hum={open:humOpen,close:humClose,get state(){return HUM},draw:humDraw,analyze:humAnalyze};
addEventListener('hashchange',()=>{if(HUM.open)humClose()});
/* Escape: one press does one thing. Whatever is open (View popover, phone menu, song sheet, Write pickers, a Write
   selection) closes first and marks the event handled; only when nothing took it does Escape stop the sound.
   Registered last so every other Escape handler has run before this one looks. */
addEventListener('keydown',e=>{if(e.key==='Escape'&&!e.defaultPrevented&&Transport.owner!=null)Transport.stop()});
})();
