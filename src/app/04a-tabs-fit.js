/* ---------- tabs view ---------- */
const EXAMPLE='[1] 1³ 2³ 0² 1² 3² [2] 1¹ 2¹ 4² 1¹';
let pendFinger=null;
function renderKeys(){
  const pk=$('posKeys');pk.innerHTML='<span class="lbl">Position</span>';
  ['0.5','1','1.5','2','3'].forEach(p=>{const b=document.createElement('button');b.className='chip';b.textContent=p;b.onclick=()=>insertTok('['+p+']');pk.appendChild(b)});
  const fk=$('fingerKeys');fk.innerHTML='';
  [0,1,2,3,4].forEach(f=>{const b=document.createElement('button');b.textContent=f===0?'0 open':f;b.setAttribute('aria-pressed',pendFinger===f);b.setAttribute('aria-label',f===0?'Open string':'Finger '+f);b.onclick=()=>{pendFinger=f;renderKeys()};fk.appendChild(b)});
  [1,2,3].forEach(s=>{const b=document.createElement('button');b.innerHTML='S'+s;b.setAttribute('aria-label','String '+s);b.disabled=pendFinger==null;b.style.opacity=pendFinger==null?.45:1;b.onclick=()=>{if(pendFinger==null)return;insertTok(pendFinger+SUP[s]);pendFinger=null;renderKeys()};fk.appendChild(b)});
  const lk=document.createElement('div');lk.className='row';lk.style.gridColumn='1 / -1';lk.innerHTML='<span class="lbl">Length of last note</span>';
  [[',,','¼'],[',','½'],['','1'],['.','1½'],['-','2'],['--','3']].forEach(([sx,lab])=>{const b=document.createElement('button');b.className='chip';b.textContent=lab;b.style.fontFamily='var(--mono)';b.setAttribute('aria-label',lab+' beat');
    b.onclick=()=>{const ta=$('tabInput');ta.value=ta.value.replace(/([0-4][¹²³])[,.'\-t]*\s*$/,(m0,g)=>g+sx);onTabInput()};lk.appendChild(b)});
  const sk=document.createElement('div');sk.className='row';sk.style.gridColumn='1 / -1';
  const slb=document.createElement('button');slb.className='chip';slb.textContent='Slide to next /';slb.onclick=()=>{const ta=$('tabInput');if(/[¹²³][,.\-t]*\s*$/.test(ta.value)){ta.value=ta.value.replace(/\s*$/,'')+'/';onTabInput()}};
  const scb=document.createElement('button');scb.className='chip';scb.textContent='+ Section name';scb.onclick=()=>{insertTok('{Part}');const ta=$('tabInput');const i=ta.value.lastIndexOf('{Part}');ta.focus();try{ta.setSelectionRange(i+1,i+5)}catch(e){}};
  sk.append(slb,scb);
  const del=document.createElement('button');del.textContent='⌫';del.setAttribute('aria-label','Delete last');del.onclick=()=>{const ta=$('tabInput');ta.value=ta.value.trimEnd().replace(/\S+$/,'').trimEnd();onTabInput()};fk.appendChild(del);fk.appendChild(lk);fk.appendChild(sk);
}
function insertTok(t){const ta=$('tabInput');ta.value=(ta.value.trimEnd()+' '+t).trim();onTabInput()}
function onTabInput(){songMel=null;songScore=null;songTs=null;songPickup=0;songOct=null;songSecOct={};lastGood=null;lastGoodKey='';curOct=0;$('fitNote').hidden=true;if(!tabTuning)tabTuning={...tuning};renderTabs();saveDraft()}
let convToks=null;
let songMel=null,songOct=null,chordMode='melody',lastGood=null,lastGoodKey='',curOct=0,shownAsWritten=true,octMiss=false,songPosLock=null;
let songSecOct={}; // {section label: octaves}: a section moved by the player, saved with the song (secOct)
let lastBrain=null,lastAnalysis=null,tmSelWin=null; // Tuning Brain state & heat-map selected window
function renderOctRow(mel){const o=songOct??curOct;$('octVal').textContent=(o>0?'+':'')+o;$('octAuto').setAttribute('aria-pressed',songOct==null);
  if($('chMel'))$('chMel').setAttribute('aria-pressed',fingerMode!=='struck');
  if($('chTog'))$('chTog').setAttribute('aria-pressed',fingerMode==='struck')}
function ensureMel(){if(!songMel)songMel=KCore.melFromTab($('tabInput').value,tabTuning||tuning)}
$('octDown').onclick=()=>{ensureMel();songOct=(songOct??curOct)-1;songPosLock=null;renderTabs();saveDraft()};
$('octUp').onclick=()=>{ensureMel();songOct=(songOct??curOct)+1;songPosLock=null;renderTabs();saveDraft()};
$('octAuto').onclick=()=>{ensureMel();songOct=null;songPosLock=null;renderTabs();saveDraft()};
if($('chMel'))$('chMel').onclick=()=>typeof setFingerMode==='function'?setFingerMode('melody'):(ensureMel(),chordMode='melody',renderTabs(),saveDraft());
if($('chTog'))$('chTog').onclick=()=>typeof setFingerMode==='function'?setFingerMode('struck'):(ensureMel(),chordMode='together',renderTabs(),saveDraft());
let tabRecTun=''; // the tuning the panel above the tab was filled for
const octWords=k=>(Math.abs(k)>1?'two octaves ':'an octave ')+(k<0?'lower':'higher');
/* rows of recommended tunings: Do Re Mi names, whether every note plays as written, hand movement, retuning */
/* each row says at a glance what changes: which pegs to turn (up = tighter, down = looser, in half steps), whether the
   tune plays as written or an octave away (or misses notes), and how much the hand moves; badges mark the easiest to
   play and the least retuning */
function recRows(el,recs,onPick){el.innerHTML='';if(!recs.length)return;
  if(el.id==='tabRecOpts'&&$('tabRecSum')&&!/fit/.test($('tabRecSum').textContent))$('tabRecSum').textContent=plural(recs.length,'tuning')+' fit this song better';
  const info=recs.map(x=>({x,d:dist(x.t,tuning),mv:moves(x.f.r)})),full=(f=>f.length?f:info.filter(o=>!o.x.misses))(info.filter(o=>!o.x.misses&&!o.x.oct)); // easiest among those that play it as written
  const maxMv=Math.max(1,...info.map(o=>o.mv)),easy=full.length?full.reduce((a,b)=>b.mv<a.mv?b:a):null,least=info.reduce((a,b)=>b.d<a.d?b:a);
  const help=document.createElement('p');help.className='tr-help';help.textContent='Pegs: ↑ tighten, ↓ loosen, by half steps (one fret). Fewer hand moves is easier to play.';el.appendChild(help);
  info.forEach(({x,d,mv},i)=>{const r=document.createElement('div');r.className='tr-row';
    const badges=[easy&&easy.x===x?'Easiest to play':null,least.x===x&&d?'Least retuning':null].filter(Boolean);
    const pegs=[3,2,1].map(k=>{const v=x.t[k]-tuning[k];return `<span class="tr-peg"><small>${so(x.t[k])}</small><i class="${v>0?'up':v<0?'dn':'eq'}">${v>0?'↑'+v:v<0?'↓'+(-v):'='}</i></span>`}).join('');
    const fit=x.misses?`<span class="tr-fact bad">✕ ${plural(x.misses,'note')} missing</span>`:x.oct?`<span class="tr-fact warn">${x.oct<0?'↓':'↑'} ${(w=>w[0].toUpperCase()+w.slice(1))(octWords(x.oct))}</span>`:'<span class="tr-fact ok">✓ As written</span>';
    r.innerHTML=`<div class="tr-top"><b>${tuningName(x.t)}</b>${badges.map(b=>'<span class="tr-badge">'+b+'</span>').join('')}</div>
      <div class="tr-pegs"><span class="lbl">Pegs</span>${d?pegs:'<span class="tr-fact">Your tuning</span>'}</div>
      <div class="tr-facts">${fit}<span class="tr-fact" title="Position changes: how often the hand moves along the neck"><span class="tr-meter"><b style="width:${Math.round(100*mv/maxMv)}%"></b></span>${mv?plural(mv,'hand move'):'No hand moves'}</span></div>`;
    const b=document.createElement('button');b.className='btn small'+(i?' ghost':'');b.textContent='Switch to '+tuningName(x.t);b.onclick=()=>onPick(x.t);r.appendChild(b);el.appendChild(r)});
}
const switchTo=t=>{tuning={...t};$('tabRec').hidden=true;refresh();strum([tuning[3],tuning[2],tuning[1]])};
/* the current tuning plays this tune only a whole octave away: say so and offer tunings that keep it as written */
function tabRecFor(mel,oct){
  const recs=recommendFor({mel},{chordMode,secOct:songSecOct}).filter(x=>tuningKey(x.t)!==tuningKey(tuning));const box=$('tabRec');
  tabRecTun=tuningKey(tuning);
  if(!recs.length){box.hidden=true;return}
  $('tabRecText').innerHTML=`<b>${escH($('songTitle').value.trim()||'This tune')}</b> doesn't fit ${tuningName(tuning)} as written, so it is played ${octWords(oct)}.`;
  recRows($('tabRecOpts'),recs,switchTo);box.hidden=false;
  $('tabRecSum').textContent=`Played ${octWords(oct)} in ${tuningName(tuning)} · ${plural(recs.length,'tuning')} fit as written`;
}
/* notes out of reach in this tuning: how many and where, the section moves that help, and tunings that fit */
function renderMissBox(mel,fit){
  const box=$('missBox'),miss=fit.missing||[];
  if(!miss.length){box.hidden=true;delete box.dataset.margin;return}
  const n=miss.length,total=mel.length,tn=tuningName(tuning),secs=[...new Set(miss.map(x=>x.sec))],named=secs.filter(x=>x!=null),are=n===1?'is':'are';
  const okMargin=KCore.isAcceptableFit(total,n);
  box.dataset.margin=okMargin?'1':'';
  const pct=total?Math.round(100*(total-n)/total):0;
  let txt=okMargin
    ?`${pct}% in reach in ${tn} (${plural(n,'note')} out of ${total} shown in red).`
    :(secs.length===1&&secs[0]!=null?`${plural(n,'note')} in ${secs[0]} ${are} out of reach in ${tn}.`
      :`${plural(n,'note')} ${are} out of reach in ${tn}${named.length?': '+secs.map(x=>miss.filter(y=>y.sec===x).length+' in '+(x==null?'the opening':x)).join(', '):''}.`);
  $('missText').textContent=txt+(okMargin?' Within the 3% margin for long songs — saves cleanly.':' They show in red and play at their written pitch.');
  const opts=$('missOpts');opts.innerHTML='';
  const fewer=(o)=>{try{const r=KCore.fitMelody(mel,tuning,fitModeOpts({chordMode,partial:true,fast:true,...o}));return r.toks&&r.missing.length<n}catch(e){return false}};
  named.forEach(sec=>[-1,1].forEach(d=>{const so2={...songSecOct,[sec]:(songSecOct[sec]|0)+d};if(!so2[sec])delete so2[sec];
    if(Math.abs(so2[sec]|0)>2||!fewer({oct:fit.oct,secOct:so2}))return;
    const b=document.createElement('button');b.className='btn ghost small';b.textContent=sec+' an octave '+(d<0?'lower':'higher');
    b.onclick=()=>{ensureMel();if(songOct==null)songOct=fit.oct;songSecOct=so2;songPosLock=null;renderTabs();saveDraft()};opts.appendChild(b)}));
  if(!named.length||secs.includes(null))[-1,1].forEach(d=>{const k=fit.oct+d;if(Math.abs(k)>3||!fewer({oct:k,secOct:songSecOct}))return;
    const b=document.createElement('button');b.className='btn ghost small';b.textContent='Whole tune an octave '+(d<0?'lower':'higher');
    b.onclick=()=>{ensureMel();songOct=k;songPosLock=null;renderTabs();saveDraft()};opts.appendChild(b)});
  opts.hidden=!opts.children.length;
  const recs=recommendFor({mel},{chordMode,secOct:songSecOct}).filter(x=>tuningKey(x.t)!==tuningKey(tuning)&&x.misses<n); // closest ones only when they leave fewer out
  $('missRecLbl').hidden=!recs.length;$('missRecLbl').textContent=recs.some(x=>!x.misses)?'Tunings that fit':'Closest tunings';recRows($('missRecs'),recs,switchTo);
  box.hidden=false;
}
/* Optimal Tunings & Positions knob ("Brain Knob") right on Practice */
function renderBrainBar(mel,fit){
  const bar=$('brainBar');if(!bar)return;
  if(!mel||!mel.length||curScreen!=='play'){bar.hidden=true;return}
  const pm=fingerMode==='struck'?'struck':'melody',hf=harmonyOpt;
  const brain=KCore.runTuningBrain(mel,{cur:tuning,lo:LO,hi:HI,limit:4,secOct:songSecOct,playMode:pm,harmonyFilter:hf,closest:true,allowMargin:true});
  lastBrain=brain;
  const keyTxt=brain.detectedKey?` · Key ${fmtNoteStr(brain.detectedKey.name)}`:'';
  const statTxt=brain.physicallyReachable
    ?`${brain.physicallyReachable} playable · ${brain.onePositionCount?brain.onePositionCount+' fit in 1 pos':'multi-position'}${keyTxt}`
    :(brain.usedMargin?`Long-song 3% margin${keyTxt}`:`Closest options${keyTxt}`);
  $('brainMeta').textContent=statTxt;

  // Build pills: top 4 from brain, plus an octave-down 1-position pick if oct=0 has none!
  const picks=brain.results.slice(0,4).map(x=>({...x}));
  if(picks.length&&picks[0].oct===0&&!picks.some(x=>x.stats&&x.stats.fitsInOnePosition)&&!songOct){
    const bDown=KCore.runTuningBrain(mel,{cur:tuning,lo:LO,hi:HI,limit:1,secOct:songSecOct,playMode:pm,harmonyFilter:hf,octaveShifts:[-1]});
    if(bDown.results.length&&bDown.results[0].stats&&bDown.results[0].stats.fitsInOnePosition){
      picks.push(bDown.results[0]);
    }
  }
  const row=$('brainTunings');row.innerHTML='';
  picks.forEach((x,i)=>{
    const b=document.createElement('button');b.type='button';
    const isCur=tuningKey(x.t)===tuningKey(tuning)&&(songOct==null?curOct===x.oct:songOct===x.oct);
    b.className='bb-pill'+(x.oct?' oct':'');b.setAttribute('aria-pressed',String(isCur));
    const st=x.stats||{};
    const posTxt=x.misses?`${x.misses} miss`:(st.fitsInOnePosition?'1 pos · 0 jumps':`${st.positionsUsed||1} pos · ${st.jumpCount||0} jump${st.jumpCount===1?'':'s'}`);
    const scTxt=st.score!=null?` · ${st.score}/100`:'';
    const octTxt=x.oct?` · ${x.oct>0?'+':''}${x.oct} oct`:'';
    b.innerHTML=`<b>${tuningName(x.t)}</b><small>${i===0?'★ ':''}${posTxt}${scTxt}${octTxt}</small>`;
    b.onclick=()=>{
      tuning={...x.t};songOct=x.oct||null;songPosLock=null;tmSelWin=null;$('tabRec').hidden=true;
      refresh();strum([tuning[3],tuning[2],tuning[1]]);
    };
    row.appendChild(b);
  });

  // Hand position knob: Auto + alternative single-position windows in the active tuning
  const posRow=$('brainPosRow');
  const alts=(lastAnalysis&&lastAnalysis.altWindows)||[];
  if(alts.length>1||(songPosLock!=null)){
    posRow.hidden=false;posRow.innerHTML='<span class="lbl">Position</span>';
    const auto=document.createElement('button');auto.type='button';auto.className='bb-pos-chip';
    auto.textContent='Auto';auto.setAttribute('aria-pressed',String(songPosLock==null));
    auto.onclick=()=>{songPosLock=null;tmSelWin=null;renderTabs()};
    posRow.appendChild(auto);
    alts.forEach(aw=>{
      const c=document.createElement('button');c.type='button';c.className='bb-pos-chip';
      c.textContent=`Pos ${aw.posTag} (${aw.w}–${aw.w+3})${aw.s3Thumb?' · T':''}`;
      c.title=`Lock hand to position ${aw.posTag} (frets ${aw.w}–${aw.w+3})`;
      c.setAttribute('aria-pressed',String(songPosLock===aw.w));
      c.onclick=()=>{songPosLock=aw.w;tmSelWin=aw.w;renderTabs()};
      posRow.appendChild(c);
    });
  }else{
    posRow.hidden=true;posRow.innerHTML='';
  }
  bar.hidden=!picks.length;
}
/* chips for the sections moved by an octave; × puts a section back */
function renderSecOctRow(){
  const row=$('secOctRow');row.querySelectorAll('button').forEach(b=>b.remove());
  const ks=Object.keys(songSecOct).filter(k=>songSecOct[k]);row.hidden=!ks.length;
  ks.forEach(k=>{const v=songSecOct[k],b=document.createElement('button');b.className='chip';
    b.innerHTML=`${escH(k)} ${v<0?'−':'+'}${Math.abs(v)} octave${Math.abs(v)>1?'s':''}<span class="x" aria-hidden="true">×</span>`;
    b.setAttribute('aria-label',k+' moved '+octWords(v)+'. Put it back');
    b.onclick=()=>{const o={...songSecOct};delete o[k];songSecOct=o;renderTabs();saveDraft()};row.appendChild(b)});
}
/* fingering a long song takes seconds and one opening asks for it several times: the last results are kept */
const fitMemo=new Map();
function fitOnce(mel,t,o){const k=JSON.stringify([mel,tuningKey(t),o]);let r=fitMemo.get(k);if(r)fitMemo.delete(k);else r=KCore.fitMelody(mel,t,o);
  fitMemo.set(k,r);if(fitMemo.size>12)fitMemo.delete(fitMemo.keys().next().value);return r}
function renderTabs(){
  if(!tabTuning)tabTuning={...tuning};
  const {toks,errs}=parseTab($('tabInput').value);
  $('tabWritten').innerHTML=`Your tab is written for <b>${tuningFull(tabTuning)}</b>${tuningKey(tabTuning)!==tuningKey(tuning)?' (the sound stays the same when you change tuning)':''}.`;
  const msg=$('tabMsg');msg.className=errs.length?'msg err':'msg';msg.textContent=errs.join(' · ');
  const P=tabPitches(toks,tabTuning);
  const mel=songMel||KCore.melFromTab($('tabInput').value,tabTuning);
  const moved=Object.keys(songSecOct).some(k=>songSecOct[k]);
  const asWritten=!songMel&&songOct==null&&!moved&&!songPosLock&&tuningKey(tabTuning)===tuningKey(tuning)&&fingerMode!=='struck';shownAsWritten=asWritten;
  // never refused: notes out of reach stay in the tab as red miss tokens (played at their written pitch)
  const fitOpts=fitModeOpts({oct:songOct,chordMode,secOct:songSecOct,partial:true,allowMargin:true,ws:songPosLock?[songPosLock]:undefined});
  let fit=asWritten?{toks,oct:0,missing:[]}:(mel.length?fitOnce(mel,tuning,fitOpts):{toks:null,oct:0,missing:[]});
  if(!fit.toks&&songPosLock){songPosLock=null;fit=mel.length?fitOnce(mel,tuning,{...fitOpts,ws:undefined}):{toks:null,oct:0,missing:[]}}
  const missing=fit.missing||[];octMiss=false;
  if(fit.toks&&!asWritten){curOct=fit.oct;if(!missing.length){lastGood=fit.toks;lastGoodKey=tuningKey(tuning)}}
  if(fit.toks&&mel.length){
    try{lastAnalysis=KCore.analyzeTuning(mel,tuning,{toks:fit.toks,oct:fit.oct||0,cost:fit.cost||0,playMode:fingerMode==='struck'?'struck':'melody',harmonyFilter:harmonyOpt,secOct:songSecOct})}
    catch(e){lastAnalysis=null}
  }else lastAnalysis=null;
  renderOctRow(mel);renderSecOctRow();
  renderBrainBar(mel,fit);
  const r={toks:fit.toks,cost:fit.cost||0};
  $('convLbl').textContent='Best fingering in '+tuningName(tuning);
  const same=asWritten;
  $('staffSub').textContent=same?'Your fingering, in '+tuningName(tuning)+'.':'Re-fingered for '+tuningFull(tuning)+' (written for '+tuningFull(tabTuning)+').'+(fit.oct||moved||missing.length?'':' It sounds the same.');
  const fitN=$('fitNote');
  fitN.hidden=!fit.oct;
  if(fit.oct)fitN.textContent=`The whole tune is played ${octWords(fit.oct)} than written${songOct==null&&!missing.length?', because it doesn\'t fit '+tuningName(tuning)+' as written':''}. Every note keeps its place in the melody.`;
  if(!same)renderMissBox(mel,fit);else $('missBox').hidden=true;
  if(!same&&!missing.length&&fit.oct&&songOct==null)tabRecFor(mel,fit.oct);
  else if(missing.length||tabRecTun!==tuningKey(tuning))$('tabRec').hidden=true;
  if(!player.on)stopPlay();
  if(!r.toks||!r.toks.some(t=>isNote(t)||t.miss)){$('tabConverted').innerHTML='<span class="msg">Write some notes above to see them here.</span>';convToks=null;staffNotes=[];renderStaff();showOnNeck([],null,'Neck');return}
  convToks=r.toks;
  staffNotes=buildStaffNotes(toks,same);renderStaff();
  $('staffTitle').textContent=($('songTitle').value.trim()||'Read and play');
  const ws=r.toks.filter(t=>t.pos!=null).length,nn=r.toks.filter(t=>isNote(t)||t.miss).length;
  renderSheetIfShown();
  const okM=missing.length&&KCore.isAcceptableFit(mel.length,missing.length);
  $('tabConverted').innerHTML=r.toks.map(tokHTML).join(' ')+`<div class="msg">${ws<=1?'Stays in one position':ws-1+' position change'+(ws>2?'s':'')} · ${nn} notes${missing.length?' · '+missing.length+' out of reach'+(okM?' (within 3%)':''):''}</div>`;
  const notes=r.toks.filter(isNote);
  const marks=[];notes.forEach(n=>{const off=n.f===0?0:n.w+n.f-1;if(!marks.some(m=>m.s===n.s&&m.off===off))marks.push({s:n.s,off,f:n.f||'○'})});
  const firstW=(r.toks.find(t=>t.pos!=null)||{}).pos??null;
  showOnNeck(marks,firstW,missing.length?'The notes in reach in this tab':'All notes in this tab');
}
