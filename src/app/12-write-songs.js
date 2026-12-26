/* ---------- Write: open a song, save it ---------- */
/* a saved song's key in wr.songId: its id, or its title for browser-only songs saved before songs had ids */
const wrDocKey=sg=>sg.id||('t:'+String(sg.title||'').toLowerCase());
const wrFindDoc=k=>k?songs.find(sg=>wrDocKey(sg)===k)||(String(k).startsWith('t:')&&songs.find(sg=>'t:'+String(sg.title||'').toLowerCase()===k))||null:null;
const wrByTitle=t=>t?songs.find(x=>String(x.title||'').toLowerCase()===t.toLowerCase())||null:null;
/* a saved doc's notes: its mel, else read from its tab */
function wrDocMel(doc){
  if(doc.mel&&doc.mel.length)return melUnpack(doc.mel);
  try{return doc.tab?KCore.melFromTab(doc.tab,normT(doc.tabTuning||doc.tuning)):[]}catch(e){return []}
}
/* the engine's own tab for these notes in tuning t ('' when they do not fit) */
function wrEngineTab(mel,t,o){
  try{const r=KCore.fitMelody(mel,normT(t),{oct:o.oct,chordMode:o.chordMode});return r&&r.toks?r.toks.map(tokText).join(' '):''}
  catch(e){return ''}
}
function wrSay(text,err){const n=$('wrNote');n.hidden=!text;n.className='msg'+(err?' err':'');n.textContent=text||''}
/* an inline question in the Write panel: q, an optional body element, buttons [{t, fn, ghost}] (a click closes it first) */
function wrAsk(q,body,btns){
  $('wrAskQ').textContent=q;
  const b=$('wrAskBody');b.innerHTML='';if(body)b.appendChild(body);b.hidden=!body;
  const r=$('wrAskBtns');r.innerHTML='';
  btns.forEach(x=>{const e=document.createElement('button');e.className='btn small'+(x.ghost?' ghost':'');e.textContent=x.t;
    e.onclick=()=>{wrAskClose();if(x.fn)x.fn()};r.appendChild(e)});
  const box=$('wrAsk');box.hidden=false;
  const f=r.querySelector('button');if(f)f.focus({preventScroll:true});
  try{box.scrollIntoView({block:'nearest'})}catch(e){}
}
function wrAskClose(){$('wrAsk').hidden=true;$('wrAskBody').innerHTML='';$('wrAskBtns').innerHTML=''}
/* put a score on the sheet as a fresh start (no undo history) */
function wrLoad(score,o){wrFull(true);
  wrAskClose();wrOpenPick(false);wrOpenSyms(false);wrSay('');
  wr.score=score;wr.cur={bar:0,ev:0};wr.sel=null;wrNoRange();wr.undo=[];wr.redo=[];
  wr.songId=o.songId||null;wr.dirty=!!o.dirty;$('wrTitle').value=o.title||'';$('wrBarTtl').textContent=o.title||'Untitled song';
  wrSaveDraft();wrInfo();renderWrite(); // renderWrite draws nothing until VexFlow is there; openWrite draws it then
}
/* rebuild a sheet from notes; on lengths it cannot write it says so and the current sheet stays */
function wrRebuild(mel,base,opts,oldScore){
  let s;
  try{s=KScore.fromMel(mel,opts)}
  catch(e){wrSay("This song has note lengths the sheet can't show yet: "+e.message,true);return null}
  if(oldScore)s=wrCarryLook(oldScore,KScore.playOrder(oldScore),s);
  wrLoad(s,base);return s;
}
function wrKeyHint(f){
  const n=$('wrNote');n.hidden=false;n.className='msg';n.innerHTML='';
  const b=document.createElement('button');b.className='chip';b.id='wrKeyHint';b.textContent='Key guessed: '+wrSig(f)+' — tap to change';
  b.onclick=()=>{wr.cur={bar:0,ev:0};wr.sel=null;wrNoRange();wrSay('');renderWrite();wrOpenPick(true);$('wrKey').focus()};
  n.appendChild(b);
}
/* an older song (notes only): ask the time signature and pickup once, then lay the notes into bars */
function wrAskTs(mel,base,tempo){
  const box=document.createElement('div');box.className='row';box.style.gap='6px';
  let ts='4/4';
  const chips=['4/4','3/4','6/8','2/4'].map(v=>{const c=document.createElement('button');c.type='button';c.className='chip';c.textContent=v;
    c.setAttribute('aria-pressed',v===ts?'true':'false');
    c.onclick=()=>{ts=v;chips.forEach(x=>x.setAttribute('aria-pressed',x.textContent===ts?'true':'false'))};return c});
  const pk=document.createElement('input');pk.type='number';pk.id='wrAskPickup';pk.min='0';pk.step='0.5';pk.value='0';pk.className='pgnum wr-num';
  pk.setAttribute('aria-label','Pickup beats before bar 1 (0 for none)');
  const lab=document.createElement('span');lab.className='sub';lab.textContent='pickup beats';
  box.append(...chips,pk,lab);
  wrAsk('How is “'+(base.title||'this song')+'” counted? Pick the time signature and any pickup beats before bar 1.',box,[
    {t:'Open',fn:()=>{const t=ts.split('/').map(Number),p=wrPickupBeats(pk.value,t[0]*4/t[1]);
      const s=wrRebuild(mel,base,{ts:t,pickup:p,tempo:Number(tempo)||90});
      if(s)wrKeyHint(s.bars[0].key)}},
    {t:'Cancel',ghost:true}]);
}
/* the sheet settings an old score was written in, for rebuilding it from changed notes */
function wrRebuildOpts(score){
  const c=KScore.ctx(score,0);
  return {ts:c.ts,key:c.key,clef:c.clef,pickup:score.pickup||0,tempo:score.tempo};
}
/* open a song in Write. it: a shelf item {kind:'lib'|'saved', src}, or {kind:'tabs'} for the song open in Tabs */
function openInWrite(it){
  if(!it)return;
  let doc=null,mel=[],title='',songId=null,tempo=null;
  if(it.kind==='lib'){const sg=it.src;mel=melUnpack(sg.mel)||melOf(sg.n);title=sg.title||'';tempo=sg.tempo}
  else if(it.kind==='shared'){const sg=it.src;mel=wrDocMel(sg);title=sg.title||'';tempo=sg.tempo}
  else if(it.kind==='saved'){doc=wrFindDoc(wrDocKey(it.src))||it.src;mel=wrDocMel(doc);title=doc.title||'';songId=wrDocKey(doc);tempo=doc.tempo}
  else{ // Tabs: its notes as they are now; the saved song with that name (if any) gives the sheet and is saved over
    title=$('songTitle').value.trim();
    try{mel=melUnpack(currentSong(title).mel)||[]}catch(e){mel=[]}
    const ex=wrByTitle(title);
    if(ex){doc={...ex,mel:melPack(mel)};songId=wrDocKey(ex)}
    tempo=Number($('tempo').value)||null;
  }
  setView('write');
  if(!mel.length){wrSay('This song has no notes to put on a sheet.',true);return}
  const go=()=>{
    const base={songId,title},ch=doc?wrOpenChoice(doc,KScore.melPrint(mel)):'rebuild';
    if(ch==='score')wrLoad(structuredClone(doc.score),base);
    else if(ch==='changed')wrAsk('This song was changed in Tabs since you last saved the sheet.',null,[
      {t:'Open the Tabs version',fn:()=>wrRebuild(mel,{...base,dirty:true},wrRebuildOpts(doc.score),doc.score)},
      {t:'Open the sheet as last saved',ghost:true,fn:()=>wrLoad(structuredClone(doc.score),{...base,dirty:true})}]);
    else wrAskTs(mel,base,tempo);
  };
  if(wr.dirty&&wr.score&&!wrIsEmpty(wr.score))
    wrAsk('The sheet has changes that are not saved. Open “'+(title||'this song')+'” instead?',null,[{t:'Open it',fn:go},{t:'Keep my sheet',ghost:true}]);
  else go();
}
/* Import in Write: a MusicXML or MIDI file opens on the sheet (after the same time-signature question as a song);
   photos and PDFs go to the Import screen, where the pages are chosen and the reading is checked */
document.querySelectorAll('.tune-seg [data-go]').forEach(b=>b.onclick=()=>{location.hash=b.dataset.go});
$('wrImport').onclick=()=>$('wrImportFile').click();
$('crImport').onclick=()=>$('wrImportFile').click();
$('crHum').onclick=()=>{if(typeof humOpen==='function')humOpen({})};
if($('crSong'))$('crSong').onclick=()=>{if(typeof imTab==='function')imTab('audio');location.hash='#/import'};
/* Create: your songs (the ones with a sheet) as books; a song or New song opens the sheet in its own full-screen window */
function wrFull(on){const sc=document.querySelector('[data-screen="write"]');if(!sc||sc.classList.contains('wr-on')===on)return;
  sc.classList.toggle('wr-on',on);document.body.classList.toggle('wr-full',on);
  if(on){$('wrBarTtl').textContent=$('wrTitle').value.trim()||'Untitled song';scrollTo(0,0);openWrite()}else crRender()}
function crRender(){const el=$('crSongs');if(!el)return;const list=myAll().filter(s=>s&&s.score&&s.score.bars).sort((a,b)=>(b.updated||0)-(a.updated||0));
  el.innerHTML='';const pend=lsGet('komuz-write-pending')||[];$('crEmpty').hidden=!!(list.length||pend.length);
  // sheets left unsaved: first, marked Unsaved; tapping one opens it (and takes it off the unsaved list)
  pend.forEach((d,i)=>{if(!d||!d.score||!d.score.bars)return;const bt=document.createElement('button');bt.type='button';bt.className='cov';const t=d.title||'Unsaved sheet';
    bt.innerHTML=`<span class="bk"><svg viewBox="0 0 120 170" aria-hidden="true">${coverArt({title:t,by:'Unsaved'},'cu'+i+'_')}</svg></span><span class="ct"></span><span class="cb"></span>`;
    bt.querySelector('.ct').textContent=t;bt.querySelector('.cb').textContent='Unsaved · '+plural(d.score.bars.length,'bar');
    bt.onclick=()=>{const p=lsGet('komuz-write-pending')||[];p.splice(i,1);lsSet('komuz-write-pending',p);wrLoad(d.score,{songId:d.songId,dirty:true,title:d.title})};el.appendChild(bt)});
  list.forEach((sg,i)=>{const it=myItem(sg),bt=document.createElement('button');bt.type='button';bt.className='cov';
    bt.innerHTML=`<span class="bk"><svg viewBox="0 0 120 170" aria-hidden="true">${coverArt(it,'cr'+i+'_')}</svg></span><span class="ct"></span><span class="cb"></span>`;
    bt.querySelector('.ct').textContent=sg.title||'Untitled';bt.querySelector('.cb').textContent=plural(sg.score.bars.length,'bar');
    bt.onclick=()=>{wrFull(true);openInWrite(it)};el.appendChild(bt)})}
$('crNew').onclick=()=>{if(wr.dirty&&wr.score){const pend=lsGet('komuz-write-pending')||[];pend.unshift({score:wr.score,title:$('wrTitle').value,songId:wr.songId,dirty:true});lsSet('komuz-write-pending',pend.slice(0,5))}
  wrLoad(KScore.newScore(),{})};
$('wrClose').onclick=()=>wrFull(false);
$('wrDone').onclick=()=>{if(!$('wrTitle').value.trim()){saveWrite();return}saveWrite();setTimeout(()=>{if(!wr.dirty)wrFull(false)},600)};
$('wrTitle').addEventListener('input',()=>{$('wrBarTtl').textContent=$('wrTitle').value.trim()||'Untitled song'});
$('wrImportFile').addEventListener('change',async e=>{
  const files=[...(e.target.files||[])];e.target.value='';if(!files.length)return;
  if(files.some(f=>/^image\//.test(f.type)||/pdf$/i.test(f.type)||/\.(pdf|heic|heif|jpe?g|png|webp)$/i.test(f.name))){setView('analyze');$('im-sheet').click();importSheetFiles(files);return}
  wrSay('Reading '+files[0].name+'…');
  try{
    const sh=await readSheetFiles(files,{say:t=>wrSay(t),busy:t=>{if(t!=null)wrSay(t)},busyId:'wrNote'});
    const mel=melOf(sh.notes||[]);if(!mel.length)throw new Error('No notes were found in this file.');
    const base={songId:null,title:(sh.title||files[0].name.replace(/\.[^.]+$/,'')).trim(),dirty:true};
    const go=()=>{wrSay('');wrAskTs(mel,base,sh.tempo?Math.max(40,Math.min(160,Math.round(sh.tempo))):null)};
    if(wr.dirty&&wr.score&&!wrIsEmpty(wr.score))wrAsk('The sheet has changes that are not saved. Open “'+(base.title||'this file')+'” instead?',null,[{t:'Open it',fn:go},{t:'Keep my sheet',ghost:true}]);
    else go();
  }catch(err){wrSay(err&&err.message||'Could not read this file.',true)}
});
/* save the sheet as a saved song: the one it was opened from, else the one with this name, else a new one */
function saveWrite(){
  const s=wr.score;if(!s)return;
  const title=$('wrTitle').value.trim();
  if(!title){wrSay('Give the song a name first.',true);$('wrTitle').focus();return}
  const mel=KScore.toMel(s);
  if(!mel.length){wrSay('Write some notes first.',true);return}
  const tg=wrSaveTarget(wrFindDoc(wr.songId),wrByTitle(title));
  const checkT=tg.ex?(tg.ex.tabTuning||tg.ex.tuning):tuning;
  const checkCm=tg.ex?tg.ex.chordMode:(mel.some(x=>x[0].length>1)?'together':'melody');
  const partialWarn=!KCore.fitMelody(mel,normT(checkT),{chordMode:checkCm,fast:true}).toks;
  const into=(ex,title)=>{ // save over ex (null: as a new song), warning first when that replaces hand fingering
    const oldMel=ex?wrDocMel(ex):null;
    const changed=!ex||KScore.melPrint(mel)!==KScore.melPrint(oldMel);
    const hand=ex&&changed&&oldMel.length&&wrHandMade(ex.tab,wrEngineTab(oldMel,ex.tabTuning||ex.tuning,ex));
    const go=()=>wrSaveNow(s,mel,ex,oldMel,title,partialWarn);
    if(hand)wrAsk('Your own fingering in Tabs will be replaced.',null,[{t:'Replace and save',fn:go},{t:'Cancel',ghost:true}]);
    else go();
  };
  if(tg.ask)wrAsk('A song called “'+tg.ex.title+'” already exists. Replace it?',null,[
    {t:'Replace',fn:()=>into(tg.ex,title)},
    {t:'Save as new',ghost:true,fn:()=>{const t=wrFreeTitle(title,songs.map(x=>x.title));$('wrTitle').value=t;into(null,t)}},
    {t:'Cancel',ghost:true}]);
  else into(tg.ex,title);
}
async function wrSaveNow(s,mel,ex,oldMel,title,partialWarn){
  const data=wrSongDoc(ex,structuredClone(s),mel,{title,tuning,oldMel,now:Date.now(),melPrint:KScore.melPrint,melPack,fitTab:wrEngineTab});
  if(!ex&&!store)data.id='s'+Date.now();
  const was=ex?String(ex.title||''):title;
  $('wrSave').disabled=true;
  try{
    const key=await saveSongData(data,ex);
    const id=store?String(key).slice(2):(ex&&ex.id)||data.id,saved=id?{...data,id}:{...data};
    wr.songId=wrDocKey(saved);if(wr.score===s)wr.dirty=false;wrSaveDraft();
    if(partialWarn)wrSay(`Saved “${title}” — warning: some notes are out of reach on the komuz (even an octave lower), so you won't be able to play the whole song.`,true);
    else wrSay((ex?'Updated “':'Saved “')+title+'”'+(store||acct?'.':' in this browser.'));
    const open=$('songTitle').value.trim().toLowerCase();
    if(open&&(open===was.toLowerCase()||open===title.toLowerCase()))openSaved(saved,{stay:true});
  }catch(e){wrSay('Could not save to your account ('+((e&&e.code)||'error')+'). Try again in a moment.',true)}
  finally{$('wrSave').disabled=false}
}
$('wrSave').onclick=saveWrite;
$('wrTitle').addEventListener('input',()=>{if(wr.score)wrSaveDraft()});
$('wrTitle').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();saveWrite()}});
$('dtWrite').onclick=()=>{const it=dtItem;closeDetail(()=>{if(!it)return;openInWrite(it)})};
$('tabToWrite').onclick=()=>openInWrite({kind:'tabs'});
const WR_KEYLEN={'1':'w','2':'h','4':'q','8':'8','6':'16'};
/* laptop keys; capture phase so the komuz keyboard does not also play the letters while writing */
addEventListener('keydown',e=>{
  if(!wrInView())return;
  if(e.key==='Escape'&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&wrClosePops()){
    const ae=document.activeElement;if(ae&&ae.closest&&ae.closest('#wrPick,#wrSyms'))ae.blur();
    e.preventDefault();e.stopPropagation();return;
  }
  const tg=e.target;
  if(tg&&(/^(INPUT|TEXTAREA|SELECT)$/.test(tg.tagName)||tg.isContentEditable))return;
  const k=e.key,l=(k||'').toLowerCase();
  let done=true;
  if(e.ctrlKey||e.metaKey){
    if(e.altKey)done=false;
    else if(l==='z'&&!e.shiftKey)wrUndo();
    else if(l==='z'||l==='y')wrRedo();
    else if(l==='a'&&!e.shiftKey)wrSelectAll();
    else if(l==='c'&&!e.shiftKey)done=wrCopy();
    else if(l==='x'&&!e.shiftKey)wrCut();
    else if(l==='v'&&!e.shiftKey)wrPaste();
    else if(k==='ArrowUp'||k==='ArrowDown')wrOctave(k==='ArrowUp'?1:-1);
    else done=false;
  }
  else if(e.altKey)done=false;
  else if(k===' ')wrPlayToggle();
  else if(WR_KEYLEN[k])wrLen({base:WR_KEYLEN[k]});
  else if(k==='.')wrLen({dots:wr.tool.dots?0:1});
  else if(l==='t')wrLen({tup:wr.tool.tup?0:3});
  else if(l==='r')wrEnter(null,null,null,true);
  else if(/^[a-g]$/.test(l))wrStep(WR_STEP.indexOf(l));
  else if(k==='ArrowUp'||k==='ArrowDown')wrTranspose((k==='ArrowUp'?1:-1)*(e.shiftKey?2:1)); // semitone; Shift: a whole tone
  else if(k==='ArrowLeft'||k==='ArrowRight'){if(e.shiftKey)wrExtend(k==='ArrowLeft'?-1:1);else wrMove(k==='ArrowLeft'?-1:1)}
  else if(k==='+'||k==='=')wrToggleChord();
  else if(k==='-')wrTie();
  else if(k==='/')wrSlide();
  else if(k==='Backspace'||k==='Delete')wrDelete();
  else if(k==='Escape'&&(wr.sel||wr.range||wr.selMode)){wr.sel=null;wrNoRange();wr.selMode=false;renderWrite()}
  else done=false;
  if(done){e.preventDefault();e.stopPropagation()}
},true);
/* ---- playback: the schedule plays through pluck(); the sounding note is lit by a class on its SVG group (no redraw) ---- */
function wrPlayMark(at,scroll){
  const box=$('wrStaff');box.querySelectorAll('.wr-playing').forEach(e=>e.classList.remove('wr-playing'));
  if(!at||!wr.lay)return;
  for(const L of wr.lay.lines){const B=L.bars.find(q=>q.i===at.bar);if(!B)continue;
    const el=B.els&&B.els[at.ev];if(!el)return;
    el.classList.add('wr-playing');
    if(scroll){
      const r=el.getBoundingClientRect(),sr=box.getBoundingClientRect(),vh=innerHeight;
      if(r.left<sr.left+8||r.right>sr.right-8||r.top<56||r.bottom>vh-8||r.top>vh||r.bottom<0){
        try{el.scrollIntoView({block:'center',inline:'center',behavior:RM.matches?'auto':'smooth'})}catch(e){}
      }
    }
    return;
  }
}
function wrPlayStop(){if(Transport.is('write'))Transport.stop();else wrPlayReset()}
function wrPlayReset(){
  const p=wr.playing;if(!p)return;
  wr.playing=null;
  wrPlayMark(null);
  const b=$('wrPlay');if(b){b.innerHTML=ICO('play');b.setAttribute('aria-label','Play');b.title='Play (Space)'}
}
function wrPlay(){
  if(!wr.score)return;
  wrPlayStop();
  let sched=wrSchedule(wr.score,wrPlayStart(wr.score,wr.cur));
  if(!sched.length)sched=wrSchedule(wr.score,0); // only rests from there on: play it all
  if(!sched.length){wrSay('Nothing to play from here.');return}
  const c=ac(),LEAD=0.08,AHEAD=150,p={cur:null};
  const a0=c?c.currentTime+LEAD:0,p0=performance.now()+LEAD*1000;
  Transport.start('write',T=>T.onStop(wrPlayReset));
  wr.playing=p;wr.playLog=[];
  const b=$('wrPlay');b.innerHTML=ICO('stop');b.setAttribute('aria-label','Stop');b.title='Stop (Space)';
  sched.forEach(it=>{
    const fire=p0+it.t*1000;
    // the sound is queued a moment ahead on the audio clock, so timer jitter does not reach the ear
    Transport.timer(()=>{if(wr.playing!==p||!c)return;const w=Math.max(0,a0+it.t-c.currentTime);it.ps.forEach(m=>pluck(m,w))},Math.max(0,fire-AHEAD-performance.now()));
    Transport.timer(()=>{
      if(wr.playing!==p)return;
      p.cur={bar:it.bar,ev:it.ev};wr.playLog.push({bar:it.bar,ev:it.ev,at:performance.now()});
      wrPlayMark(p.cur,true);
    },Math.max(0,fire-performance.now()));
  });
  const end=sched[sched.length-1];
  Transport.timer(()=>{if(wr.playing===p&&Transport.is('write'))Transport.end()},Math.max(0,p0+(end.t+end.dur)*1000-performance.now()));
}
const wrPlayToggle=()=>{if(wr.playing)wrPlayStop();else wrPlay()};
/* the centre of the bottom bar on Tab and Write: play / pause what the page shows. Pause keeps the place: Write puts
   the cursor on the note that was sounding, Tab (the whole song) goes on from the note it stopped at */
var tbResume=null;
function tbMode(r){const b=$('tbPlay');if(!b)return;const m=r==='play'||r==='write'?r:'';b.dataset.mode=m;b.hidden=!m;
  $('tbPlayL').textContent=r==='write'?'Create':'Learn';if(r!=='play')tbResume=null;tbSync()}
function tbSync(){const b=$('tbPlay'),bar=b;if(!b||b.hidden)return;
  let on=false;try{on=bar.dataset.mode==='write'?!!wr.playing:!!player.on}catch(e){}
  b.querySelector('use').setAttribute('href',on?'#i-pause':'#i-play');b.setAttribute('aria-label',(on?'Pause ':'Play ')+(bar.dataset.mode==='write'?'the sheet':'the tab'))}
$('tbPlay').onclick=()=>{const m=$('tbPlay').dataset.mode;
  if(m==='write'){const p=wr.playing;
    if(p){wrPlayStop();if(p.cur){wr.cur={bar:p.cur.bar,ev:p.cur.ev};renderWrite()}}else wrPlay()}
  else if(m==='play'){
    if(player.on){const n=$('staff').querySelector('.nt.now');tbResume=player.mode==='whole'&&n?Number(n.dataset.i):null;stopPlay();renderTabs()}
    else if(tbResume!=null&&player.mode==='whole'&&tbResume<staffNotes.length){const i=tbResume;tbResume=null;playRange(i,staffNotes.length-1,null,tabsEnd)}
    else{tbResume=null;startPlay()}}
  tbSync()};
{const mo=new MutationObserver(()=>tbSync());['playTab','wrPlay'].forEach(id=>{const el=$(id);if(el)mo.observe(el,{attributes:true,childList:true,subtree:true,characterData:true})})}
tbMode(curScreen);
$('wrPlay').onclick=wrPlayToggle;
window.__wr={get state(){return wr},play:wrPlay,stop:wrPlayStop,schedule:wrSchedule,renderWrite,wrPush,loadVexFlow,hitTest,pointFor:wrPointFor,undo:wrUndo,redo:wrRedo,
  setZoom:wrSetZoom,select:wrSelect,step:wrStep,openPick:wrOpenPick,openSyms:wrOpenSyms,barSet:wrBarSet,setTempo:wrSetTempo,
  setPickup:wrSetPickup,applySec:wrApplySec,symClick:wrSymClick,openInWrite,saveWrite,
  setRange:wrSetRange,extend:wrExtend,selectAll:wrSelectAll,copy:wrCopy,cut:wrCut,paste:wrPaste,clearSel:wrClearSel,
  transpose:wrTranspose,get clip(){return wrClip}};
/* ---------- end Write view ---------- */

