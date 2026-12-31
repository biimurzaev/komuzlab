/* ---------- draft & views ---------- */
function saveDraft(){lsSet('komuz-draft',{tuning,tabTuning,chords:$('chordInput').value,chordPins,tab:$('tabInput').value,mel:songMel,score:songScore,ts:songTs,pickup:songPickup,oct:songOct,secOct:songSecOct,chordMode,title:$('songTitle').value})}
/* a stored secOct: {label: whole octaves -3..3}, anything else dropped */
function secOctOf(o){const out={};if(o&&typeof o==='object')for(const k of Object.keys(o)){const v=Math.round(Number(o[k]));if(k&&v&&Math.abs(v)<=3)out[k]=v}return out}
/* the panel inside a screen (the old in-page views, by their old names) */
/* the Play screen stays empty (Choose a song) until a song is open, a tab is typed, or "Type my own tab" is chosen */
function playEmptySync(){const sc=document.querySelector('[data-screen="play"]');if(!sc)return;
  const empty=!$('tabInput').value.trim()&&!(songMel&&songMel.length)&&!songScore;
  sc.classList.toggle('is-empty',empty);$('playEmpty').hidden=!empty;const fp=$('tbPlay');if(fp&&fp.dataset.mode==='play')fp.hidden=empty;
  const L=lsGet('komuz-last'),c=$('playEmptyCont');c.hidden=!(L&&L.src);if(!c.hidden)c.textContent='Continue: '+(L.title||'Untitled song')}
function showView(v){if(v==='tabs')playEmptySync();if(Transport.owner!=null&&Transport.owner!==v)Transport.stop();if(v!==view){const el=$('v-'+v);if(el){el.classList.remove('reveal');void el.offsetWidth;el.classList.add('reveal')}}view=v;['chords','tabs','write','analyze','tuner','songs'].forEach(k=>{$('v-'+k).hidden=k!==v});if(v!=='tuner'){stopTone();if(typeof stopMic==='function')stopMic()}if(v!=='tabs'){stopPlay();if(typeof tabWaitOff==='function')tabWaitOff()}if(v!=='write')wrPlayStop();wrPtrReset();if(v!=='analyze'&&typeof stopAn==='function'){stopAn();icoText($('anPlayClip'),'play','Hear this part')}refreshView()}
/* old call sites keep working: setView('tabs') goes to #/play, 'analyze' to #/import, 'tuner' to #/tune */
function setView(v){const r=viewToRoute(v),h='#/'+r;
  if(location.hash!==h){routeSeen=h;try{history.pushState({kl:1},'',h)}catch(e){location.hash=h}}
  showScreen(r,false)}

/* ---------- screens: hash router (#/songs #/play #/write #/chords #/tune #/import; #/ = launch, for now songs) ---------- */
/* route-pure:start */
function routeToView(r){return({home:'home',songs:'songs',play:'tabs',write:'write',chords:'chords',tune:'tuner',import:'analyze'})[r]||null}
function viewToRoute(v){return({home:'home',songs:'songs',tabs:'play',write:'write',chords:'chords',tuner:'tune',analyze:'import'})[v]||'songs'}
/* '#/chords' → {screen:'chords'}; '#/play-mode' → the Play screen with Play mode open over it; '#play' (the old Play mode
   link) → the same, legacy; '', '#' and '#/' → the launch screen; anything else → null (the caller goes to songs) */
function parseRoute(h){
  h=String(h||'');if(h==='#play')return{screen:'play',mode:true,legacy:true};
  if(h===''||h==='#'||h==='#/')return{screen:'launch'};
  const m=/^#\/([a-z-]+)\/?$/.exec(h);if(!m)return null;
  if(m[1]==='play-mode')return{screen:'play',mode:true};
  if(m[1]==='tuner')return{screen:'tune'};
  return routeToView(m[1])?{screen:m[1]}:null;
}
/* the launch screen shows for '', '#' and '#/'; on a cold open (init) "Skip intro next time" sends those to the songs
   instead, while a later visit to #/ (Show intro, Back) always shows it */
function shouldShowLaunch(h,skip,init){const p=parseRoute(h);return !!p&&p.screen==='launch'&&!(init&&skip)}
/* one tap on a shelf book opens one screen: Play ('tabs') for a library song or a saved song with a tab or melody,
   Chords for a saved song with only chords */
function openView(kind,src){src=src||{};return kind==='lib'||src.tab||(src.mel&&src.mel.length)?'tabs':'chords'}
/* route-pure:end */
var curScreen=null,routeSeen=null;
/* Play: the neck sits under the tab and folds (Show neck / Hide neck), remembered in komuz-neck-open; first visit folded
   on phones (768 px and less), open on desktop. Chords and Tune always show it. */
/* launch screen (#/): KLLaunch mounts on entering and unmounts on leaving (renderer, listeners and its filter chain go);
   its plucks run on the Transport as owner 'launch', so Esc and a route change silence them */
const skipIntro=()=>{try{return localStorage.getItem('komuz-skip-intro')==='1'}catch(e){return false}};
function setSkipIntro(on){try{on?localStorage.setItem('komuz-skip-intro','1'):localStorage.removeItem('komuz-skip-intro')}catch(e){}}
if(/[?&]bg=(1|only|komuz)\b/.test(location.search))document.documentElement.classList.add('bg-only');
if(/[?&]bg=only\b/.test(location.search))document.documentElement.classList.add('bg-only-scene');
function launchMount(){const L=window.KLLaunch,el=$('klLaunch');if(!L||!el)return;
  const m=/[?&]model=1\b/.test(location.search)?1:0;
  L.mount(el,{model:m,skip:skipIntro(),onSkip:setSkipIntro,ac,play:launchPlay,
    track:(s,g)=>{if(curScreen!=='launch')return;if(!Transport.is('launch'))Transport.start('launch');const un=Transport.track(s,g);if(un)s.onended=un}})}
/* launch screen songs: every string press plays the next note of the tune (Dracula, then Attack, then again), with the app's komuz sample */
const LAUNCH_TUNES=[{"name":"Dracula","ev":[[54],[51],[54],[55],[57],[59],[57],[55],[54],[50],[52],[54],[51],[54],[55],[57],[59],[57],[55],[54],[50],[52],[59,54,50],[60,55,52],[59,54,50],[57,54,50],[60,55,52],[59,54,51],[60,55,52],[63,57,54],[63,57,54],[64,59,55],[47],[52],[52],[52],[55],[57],[57],[54],[54],[52],[52],[52],[54],[52],[47],[52],[52],[52],[55],[57],[57],[54],[54],[52],[52],[52],[54],[52],[47],[52],[52],[52],[55],[57],[57],[54],[54],[52],[52],[52],[54],[52],[62,55],[60],[59],[59],[59],[55],[55],[55],[54],[52],[54],[59]]},{"name":"Attack","ev":[[62],[62],[65],[64],[60],[60],[62],[62],[65],[64],[60],[69],[65],[67],[64],[65],[62],[64],[60],[69],[65],[67],[64],[65],[64],[62],[60]]}];
let launchPos={t:0,i:0};
function launchPlay(i,strum){if(curScreen!=='launch')return;if(!Transport.is('launch'))Transport.start('launch');
  /* strum (Open the lab): this string only, its open note in the current tuning, soft */
  if(strum){pluck(tuning[i+1],0,null,.45);return}
  const tune=LAUNCH_TUNES[launchPos.t];const ev=tune.ev[launchPos.i];ev.forEach(p=>pluck(p,0));
  if(++launchPos.i>=tune.ev.length){launchPos.i=0;launchPos.t=(launchPos.t+1)%LAUNCH_TUNES.length}}
function launchUnmount(){const L=window.KLLaunch;if(L&&L.mounted)L.unmount()}
/* Open the lab: the strum is let go (end, not stop) so it rings out under the songs; any other way off the launch cuts it */
if(window.KLLaunch)KLLaunch.onOpen(()=>{if(curScreen!=='launch')return;if(Transport.is('launch'))Transport.end();setView(startScreen())});
const SCREEN_TITLE={home:'Home',songs:'Library',play:'Practice',write:'Create',chords:'Tune',tune:'Tune',import:'Import'};
/* the page stops scrolling while any overlay is open: phone menu, song detail sheet, Play mode, the Hum window */
function lockScroll(){const n=$('knav');document.documentElement.style.overflow=(curScreen==='launch'||pOpen||!$('detail').hidden||!$('humWin').hidden||(n&&n.classList.contains('open')))?'hidden':''}
/* where the app starts: Library on both phones and laptops */
function startScreen(){return 'songs'}
function showScreen(r,mode,init){
  const changed=r!==curScreen;
  if(changed){
    Transport.stop();lpClose(true);if(curScreen==='launch')launchUnmount();curScreen=r;dropDetail();
    const scr=document.querySelector(`[data-screen="${r}"]`);
    document.querySelectorAll('[data-screen]').forEach(s=>{s.hidden=s!==scr});
    document.body.classList.toggle('on-launch',r==='launch');
    if(r==='launch')launchMount();
    // the song bar and the neck travel with the screen that shows them
    const put=(id,slot)=>{const el=$(id),to=scr&&scr.querySelector(`[data-slot="${slot}"]`);if(el&&to&&el.parentNode!==to)to.appendChild(el)};
    put('songCtx','ctx');put('neckPanel','neck');
    document.querySelectorAll('[data-slot]').forEach(s=>{s.hidden=!s.children.length});
    document.querySelectorAll('#tabBar a[data-route]').forEach(a=>{const on=a.dataset.route===r||(r==='chords'&&a.dataset.route==='tune')||(r==='import'&&a.dataset.route==='write');if(on)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');a.querySelector('use').setAttribute('href','#i-'+a.dataset.ic+(on?'-fill':''))});
    tbMode(r);if(r!=='write'&&typeof wrFull==='function')wrFull(false);
    document.querySelectorAll('#navMenu a[data-route]').forEach(a=>{const on=a.dataset.route===r||(r==='chords'&&a.dataset.route==='tune')||(r==='import'&&a.dataset.route==='write');if(on)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')});
    navMenu(false,false);lockScroll();
    // tell keyboard and screen reader users the page changed: focus the new screen's heading (not on the first load)
    const h1=scr&&scr.querySelector('h1');if(!init&&h1){h1.tabIndex=-1;try{h1.focus({preventScroll:true})}catch(e){}}
    document.title=(SCREEN_TITLE[r]&&r!=='songs'?SCREEN_TITLE[r]+' · ':'')+'KomuzLab';
    scrollTo(0,0);
  }
  showView(routeToView(r));ctxUpdate();lpSync();if(r==='home')hmStart();if(r==='write'&&typeof crRender==='function')crRender();
  if(changed){menuClose();const tog=$('ctxSaveTog');tog.hidden=r==='write';if(r==='write'){$('ctxSave').hidden=true;tog.setAttribute('aria-expanded','false')}}
  if(mode)openPlayMode();else{closePlayMode();if(r==='play'&&typeof tutMaybeOpen==='function')setTimeout(tutMaybeOpen,250)}
}
function replaceRoute(h,kl){routeSeen=h;try{history.replaceState({kl},'',h)}catch(e){location.replace(h)}}
/* a hash change from a link, back/forward, a reload or a typed address. Entries made inside the app are marked kl:1,
   so leaving Play mode can step back instead of stacking another entry. */
function onRoute(init){
  const h=location.hash;if(!init&&h===routeSeen)return;
  let p=parseRoute(h);const kl=init?0:1;
  if(!p||(p.screen==='launch'&&!shouldShowLaunch(h,skipIntro()||LITE,init))){p={screen:startScreen()};replaceRoute('#/'+p.screen,kl)}
  else if(p.screen==='launch'){routeSeen=h;if(init||history.state==null)try{history.replaceState({kl},'',h||location.pathname+location.search)}catch(e){}}
  else if(p.legacy)replaceRoute('#/play-mode',kl);
  else{routeSeen=h;if(init||history.state==null)try{history.replaceState({kl},'',h)}catch(e){}}
  const from=curScreen,to=p.screen,mode=!!p.mode;
  if(init||!tabAnimOk(from,to,mode)){showScreen(to,mode,init);return}
  tabAnim(from,to,()=>showScreen(to,mode,init));
}
/* changing tab: Home opens as a dark circle growing from where you pressed; other tabs slide in from the side of
   their tab and fade. View transitions where the browser has them; never on weak phones or with reduced motion */
let tapAt=null;
addEventListener('pointerdown',e=>{tapAt={x:e.clientX,y:e.clientY,t:performance.now()}},{capture:true,passive:true});
const TAB_ORDER=['songs','play','tune','write'];
function tabAnimOk(from,to,mode){return !!document.startViewTransition&&!LITE&&!RM.matches&&!mode&&from&&from!==to&&from!=='launch'&&to!=='launch'&&!pOpen}
function tabAnim(from,to,swap){
  const tap=tapAt&&performance.now()-tapAt.t<1200?tapAt:null,W=innerWidth,H=innerHeight;
  const x=tap?tap.x:W/2,y=tap?tap.y:H-40,far=Math.hypot(Math.max(x,W-x),Math.max(y,H-y));
  const a=TAB_ORDER.indexOf(from==='chords'?'tune':from),b=TAB_ORDER.indexOf(to==='chords'?'tune':to),dir=a<0||b<0?0:Math.sign(b-a);
  let vt;try{vt=document.startViewTransition(swap)}catch(e){swap();return}
  vt.ready.then(()=>{const de=document.documentElement,E='cubic-bezier(.22,1,.36,1)';
    if(to==='home'){
      de.animate({clipPath:[`circle(0px at ${x}px ${y}px)`,`circle(${far}px at ${x}px ${y}px)`],filter:['brightness(1.6)','brightness(1)']},{duration:650,easing:E,pseudoElement:'::view-transition-new(root)'});
      de.animate({opacity:[1,.6]},{duration:650,easing:'linear',pseudoElement:'::view-transition-old(root)'});
    }else{
      de.animate({transform:[`translateX(${dir*28}px)`,'none'],opacity:[0,1]},{duration:380,easing:E,pseudoElement:'::view-transition-new(root)'});
      de.animate({transform:['none',`translateX(${-dir*20}px)`],opacity:[1,0]},{duration:220,easing:'ease-in',pseudoElement:'::view-transition-old(root)'});
    }}).catch(()=>{})}
function leavePlayMode(){if(history.state&&history.state.kl===1&&location.hash==='#/play-mode')history.back();else{replaceRoute('#/play',history.state?history.state.kl:0);showScreen('play',false)}}
/* the song bar on Play, Write and Chords */
function ctxUpdate(){const t=$('ctxTitle');if(!t)return;const ti=$('songTitle').value.trim();t.textContent=ti||'Untitled song';$('ctxTune').textContent=tuningName(tuning);
  // on Practice the tuning is an informative chip that opens the exact song tuner
  $('ctxChange').textContent=curScreen==='play'?'Tuning: '+tuningName(tuning):'Change tuning';
  const L=lsGet('komuz-last'),by=L&&L.title===ti&&L.by&&!/^Saved · /.test(L.by)?L.by:null,n=(staffNotes||[]).filter(x=>!x.miss).length;
  $('ctxMeta').textContent=[by,n?plural(n,'note'):null].filter(Boolean).join(' · ');
  const kept=!!ti&&myAll().some(s=>(s.title||'').trim()===ti),h=$('ctxHeart');h.setAttribute('aria-pressed',kept);h.setAttribute('aria-label',kept?'In your Books':'Keep in Books');h.querySelector('use').setAttribute('href',kept?'#i-heart-fill':'#i-heart')}
/* phone menu: a full height panel; links rise in one after another (CSS) */
function navMenu(open,focus=true){const n=$('knav'),t=$('navTog');if(!n)return;const was=n.classList.contains('open');if(open==null)open=!was;if(open===was)return;
  n.classList.toggle('open',open);t.setAttribute('aria-expanded',open);t.setAttribute('aria-label',open?'Close menu':'Open menu');
  $('main').inert=open;n.querySelector('.knav-brand').inert=open;lockScroll();
  if(focus)try{(open?$('navMenu').querySelector('a'):t).focus({preventScroll:true})}catch(e){}}
$('navTog').onclick=()=>navMenu();
/* ⋯ menu beside the six sections: Show intro lives here on a laptop (in the phone menu it sits at the foot of the list) */
function navMoreSet(open){const b=$('navMore'),p=$('navMorePop');if(!b)return;p.hidden=!open;b.setAttribute('aria-expanded',open)}
$('navMore').onclick=e=>{e.stopPropagation();const open=$('navMorePop').hidden;navMoreSet(open);if(open)try{$('navMorePop').querySelector('a').focus({preventScroll:true})}catch(_){}};
$('navMorePop').addEventListener('click',e=>{if(e.target.closest('a'))navMoreSet(false)});
addEventListener('click',e=>{if(!e.target.closest('.knav-more'))navMoreSet(false)});
addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('navMorePop').hidden){navMoreSet(false);try{$('navMore').focus()}catch(_){}}});
/* Skip to content: focus the current screen's content in place; following href="#main" would leave the route (→ Songs) */
document.querySelector('a.skip').addEventListener('click',e=>{e.preventDefault();const m=$('main');try{m.focus({preventScroll:true})}catch(_){m.focus()}});
$('knav').addEventListener('click',e=>{const l=e.target.closest('a');if(l)navMenu(false,l.getAttribute('href')===location.hash)}); // same screen: focus back to the toggle
addEventListener('keydown',e=>{if(e.key==='Escape'&&$('knav').classList.contains('open')){e.preventDefault();navMenu(false)}});
try{matchMedia('(max-width:768px)').addEventListener('change',e=>{if(!e.matches)navMenu(false,false)})}catch(e){}
$('songTitle').addEventListener('input',ctxUpdate);
window.__route={parse:parseRoute,go:setView,get screen(){return curScreen}};
function refreshView(){
  if(view==='chords')renderChords();
  else if(view==='tabs')renderTabs();
  else if(view==='write'){openWrite();showOnNeck([],null,'Neck')}
  else if(view==='analyze'){showOnNeck([],null,'Neck');if(!$('imAudio').hidden){drawWave();drawRoll()}else showSheet()}
  else if(view==='tuner'){renderTuner();showOnNeck([1,2,3].map(s=>({s,off:0,f:'○'})),null,'Open strings')}
  else {renderSongs();favCheck();showOnNeck([],null,'Neck')}
}
function refresh(){stopPlay();renderTuning();$('chordSugg').innerHTML='';$('tabSugg').innerHTML='';if(holdStr&&view==='tuner')startTone(holdStr);refreshView();if(kb.on)renderKb();saveDraft()}

const d=lsGet('komuz-draft');
if(d&&d.tuning){tuning=safeT(d.tuning);tabTuning=null}else tabTuning={1:52,2:45,3:50};
$('chordInput').value='';$('tabInput').value='';
try{localStorage.removeItem('komuz-sound')}catch(e){}
setTimeout(()=>{try{loadSamples()}catch(e){}},200); // decode the recordings early, so the first note is not late
function wrSyncNoteSys(){
  const names=noteSys==='abc'?['C','D','E','F','G','A','B']:['Do','Re','Mi','Fa','Sol','La','Si'];
  document.querySelectorAll('.wr-sf[data-step]').forEach(b=>{const i=Number(b.dataset.step);if(names[i])b.textContent=names[i]});
  if(typeof wrInfo==='function')wrInfo();
  if(typeof view!=='undefined'&&view==='write'&&typeof renderWrite==='function')renderWrite();
}
function syncGlobalPrefsUI(){
  document.querySelectorAll('[data-notesys]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.notesys===noteSys)));
  document.querySelectorAll('[data-fmode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.fmode===fingerMode)));
  document.querySelectorAll('[data-harmopt]').forEach(cb=>{cb.checked=!!harmonyOpt});
  document.querySelectorAll('.g-harm').forEach(el=>{el.hidden=fingerMode!=='struck'});
}
function setNoteSys(v){
  const nv=v==='abc'?'abc':'solfege';if(nv===noteSys){syncGlobalPrefsUI();return}
  noteSys=nv;try{localStorage.setItem('komuz-notes',nv)}catch(e){}
  syncGlobalPrefsUI();
  renderTuning();
  if(typeof renderTuner==='function')renderTuner();
  if(typeof micLockMsg==='function')micLockMsg();
  if(typeof refreshView==='function')refreshView();
  if(typeof ctxUpdate==='function')ctxUpdate();
  if(typeof libRender==='function')libRender();
  if(typeof bkRender==='function')bkRender();
  if(typeof homeRender==='function')homeRender();
  wrSyncNoteSys();
  if(typeof humDraw==='function'&&$('humWin')&&!$('humWin').hidden)humDraw();
  if(typeof nvTuneSync==='function')nvTuneSync();
  if(typeof nvKick==='function')nvKick();
}
function setFingerMode(v){
  const nv=v==='struck'?'struck':'melody';if(nv===fingerMode){syncGlobalPrefsUI();return}
  fingerMode=nv;chordMode=nv==='struck'?'together':'melody';
  try{localStorage.setItem('komuz-play-mode',nv)}catch(e){}
  syncGlobalPrefsUI();
  if($('tabInput').value.trim()||songMel){ensureMel();renderTabs();saveDraft();if(typeof pOpen!=='undefined'&&pOpen&&typeof nvLoad==='function')nvLoad()}
  else if(typeof nvChordSync==='function')nvChordSync();
}
function setHarmonyOpt(on){
  harmonyOpt=!!on;try{localStorage.setItem('komuz-harmony',harmonyOpt?'1':'0')}catch(e){}
  syncGlobalPrefsUI();
  if(fingerMode==='struck'&&($('tabInput').value.trim()||songMel)){ensureMel();renderTabs();saveDraft();if(typeof pOpen!=='undefined'&&pOpen&&typeof nvLoad==='function')nvLoad()}
}
document.addEventListener('click',e=>{
  const nb=e.target.closest('[data-notesys]');if(nb){e.stopPropagation();setNoteSys(nb.dataset.notesys);return}
  const fb=e.target.closest('[data-fmode]');if(fb){e.stopPropagation();setFingerMode(fb.dataset.fmode);return}
});
document.addEventListener('change',e=>{
  if(e.target&&e.target.matches('[data-harmopt]'))setHarmonyOpt(e.target.checked);
});
function mobPrefsSet(open){const b=$('mobPrefsBtn'),p=$('mobPrefsPop');if(!b||!p)return;p.hidden=!open;b.setAttribute('aria-expanded',String(open))}
if($('mobPrefsBtn'))$('mobPrefsBtn').onclick=e=>{e.stopPropagation();mobPrefsSet($('mobPrefsPop').hidden)};
addEventListener('click',e=>{if($('mobPrefsPop')&&!$('mobPrefsPop').hidden&&!e.target.closest('#mobPrefs'))mobPrefsSet(false)});
addEventListener('keydown',e=>{if(e.key==='Escape'&&$('mobPrefsPop')&&!$('mobPrefsPop').hidden){mobPrefsSet(false);try{$('mobPrefsBtn').focus()}catch(_){}}});
syncGlobalPrefsUI();wrSyncNoteSys();
renderKeys();renderTuning();renderNeck();refreshView();renderKb();initStore();
addEventListener('hashchange',()=>onRoute(false));onRoute(true);
