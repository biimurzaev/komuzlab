/* ---------- songs (account storage, falls back to this browser) ---------- */
let store=null,songs=[],songsDocs=null;
function lsGet(k){try{return JSON.parse(localStorage.getItem(k)||'null')}catch(e){return null}}
function lsSet(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}
function currentSong(title){const tt={...(tabTuning||tuning)};const mel=songMel||KCore.melFromTab($('tabInput').value,tt);
  const missN=convToks?convToks.filter(t=>t.miss).length:0;
  const shown=!shownAsWritten&&convToks&&KCore.isAcceptableFit(mel.length,missN);const so_=Object.keys(songSecOct).filter(k=>songSecOct[k]);
  return {swing:player.swing,title,tuning:{...tuning},chords:$('chordInput').value,chordPins,tab:shown?convToks.map(tokText).filter(Boolean).join(' '):$('tabInput').value,tabTuning:shown?{...tuning}:tt,mel:melPack(mel),oct:songOct,secOct:so_.length?Object.fromEntries(so_.map(k=>[k,songSecOct[k]])):null,chordMode,updated:Date.now()}}
function openSaved(sg,opts={}){chordPins=sg.chordPins||{};songScore=sg.score&&sg.score.bars&&sg.score.bars.length?sg.score:null;songTs=sg.ts||null;songPickup=sg.pickup||0;songMel=sg.mel&&sg.mel.length?melUnpack(sg.mel):null;lastGoodKey='';curOct=0;songOct=sg.oct??null;songSecOct=secOctOf(sg.secOct);chordMode=sg.chordMode||(songMel&&songMel.some(x=>x[0].length>1)?'together':'melody');lastGood=null;setSwing(sg.swing);if(sg.tempo){$('tempo').value=sg.tempo;$('tempoVal').textContent=sg.tempo}tuning=safeT(sg.tuning);tabTuning=normT(sg.tabTuning||sg.tuning);$('chordInput').value=sg.chords||'';$('tabInput').value=sg.tab||'';$('songTitle').value=sg.title;selChord=0;selShape=null;refresh();if(!opts.stay)setView(sg.tab&&!sg.chords?'tabs':'chords');saveDraft()}
async function removeSong(sg){
  songs=songs.filter(x=>x!==sg);renderSongs();
  const offShelves=()=>{if(sg.id&&shelves&&shelves.some(x=>x.songIds.includes(sg.id))){shelves=KLib.setSongShelves(shelves,sg.id,[]);shelvesSave();renderSongs()}};
  if(acct){if(sg.id)acct.deleteSong(sg.id).catch(()=>{});offShelves();return}
  if(store&&sg.id){try{await store.doc(sg.id).delete();offShelves()}catch(e){$('libNote').textContent='Could not delete from your account. Try again.'}}
  else{lsSet('komuz-songs',songs);offShelves()}
}
/* song-pure:start (DOM-free, tested from core/test/song-save.test.js) */
/* the doc a save writes over ex: ex's fields the save does not set (score, scorePrint, tempo, by, desc…) are kept,
   since the account database's set() replaces the whole doc. The id is never written into the doc. */
function songDocMerge(ex,data){const {id,...keep}=ex||{};return {...keep,...data}}
/* write a song: st is the account collection (null: this browser's list `list`); ex the song it updates (null: new).
   Returns {id, doc}. In this browser ex is updated in place, a new song is added to list. */
async function songPut(st,list,ex,data){
  const doc=songDocMerge(ex,data);
  if(st){const id=ex&&ex.id?ex.id:'s'+Date.now();await st.doc(id).set(doc);return {id,doc}}
  if(ex){Object.assign(ex,doc);return {id:ex.id,doc:ex}}
  list.push(doc);return {id:doc.id,doc};
}
/* song-pure:end */
/* exIn: the saved song to update (null: a new one); left out, it is the song with the same title */
async function saveSongData(data,exIn){
  const ex=exIn!==undefined?exIn:songs.find(x=>x.title.toLowerCase()===data.title.toLowerCase());
  data.ease=easeCalc({...ex,...data});
  if(acct){if(!ex)data.id=KCloud.uuid();const r=await songPut(null,songs,ex,data);if(!ex)shelfAddNew(r.doc.id);renderSongs();cloudPut(r.doc);return 's:'+data.title}
  const r=await songPut(store,songs,ex,data);
  if(store){if(!ex)shelfAddNew(r.id);if(!songsDocs){const i=songs.indexOf(ex),sg={...r.doc,id:r.id};if(i>=0)songs[i]=sg;else songs.push(sg);renderSongs()}return 's:'+r.id}
  if(!r.doc.id)r.doc.id='s'+Date.now().toString(36);
  if(!ex)shelfAddNew(r.doc.id);
  lsSet('komuz-songs',songs);renderSongs();return 's:'+data.title;
}
$('ctxSaveTog').onclick=()=>{const p=$('ctxSave'),open=p.hidden;p.hidden=!open;$('ctxSaveTog').setAttribute('aria-expanded',open);if(open){$('songMsg').textContent='';$('songTitle').focus()}};
$('songTitle').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();$('saveSong').click()}});
function partialSaveWarning(title,missing,t){
  const who=missing?plural(missing,'note')+' are':'some notes are';
  const inT=t?' in '+tuningName(t):' on the komuz';
  return `Saved “${title}” — warning: ${who} out of reach${inT} (even an octave lower), so you won't be able to play the whole song.`;
}
$('saveSong').onclick=async()=>{
  const title=$('songTitle').value.trim();const m=$('songMsg');
  if(!title){m.className='msg err';m.textContent='Give the song a name first.';return}
  let partialWarn=false,marginNote='';
  const mel=songMel||KCore.melFromTab($('tabInput').value,tabTuning||tuning);
  if(mel.length){
    const check=KCore.fitMelody(mel,tuning,fitModeOpts({oct:songOct,chordMode,secOct:songSecOct,allowMargin:true,fast:true}));
    if(!check.toks){
      // try moving the whole song by octaves (e.g. an octave lower) first
      const autoCheck=songOct!=null?KCore.fitMelody(mel,tuning,fitModeOpts({chordMode,secOct:songSecOct,allowMargin:true,fast:true})):null;
      if(autoCheck&&autoCheck.toks){
        songOct=autoCheck.oct;renderTabs();
        if(autoCheck.marginFit&&autoCheck.missing&&autoCheck.missing.length){
          marginNote=` (${mel.length-autoCheck.missing.length} of ${mel.length} notes in reach — within 3% margin)`;
        }
      }else{
        partialWarn=true;
      }
    }else if(check.marginFit&&check.missing&&check.missing.length){
      marginNote=` (${mel.length-check.missing.length} of ${mel.length} notes in reach — within 3% margin)`;
    }
  }
  const ex=songs.find(x=>x.title.toLowerCase()===title.toLowerCase());
  const data=currentSong(title);
  try{await saveSongData(data,ex||null);
    if(partialWarn){
      $('ctxSave').hidden=false;$('ctxSaveTog').setAttribute('aria-expanded','true');
      m.className='msg err';
      m.textContent=partialSaveWarning(title,0,tuning);
    }else{
      m.className='msg';
      m.textContent=(store||acct?(ex?'Updated "'+title+'".':'Saved "'+title+'".'):(ex?'Updated':'Saved')+' "'+title+'" in this browser.')+marginNote;
    }}
  catch(e){m.className='msg err';m.textContent='Could not save to your account ('+(e.code||'error')+'). Try again in a moment.'}
};
async function initStore(){
  songs=lsGet('komuz-songs')||[];if(ensureIds(songs))lsSet('komuz-songs',songs);
  {const raw=lsGet('komuz-shelves');if(shelvesInit(songs,raw)||JSON.stringify(raw)!==JSON.stringify(shelves))shelvesSave()}renderSongs();
  try{
    if(!window.claude||!window.claude.use){cloudInit().catch(()=>{});return}
    const [db,user]=await Promise.all([window.claude.use('db'),window.claude.use('user')]);
    if(!db||!user)return;
    const id=await user.id();if(!id)return;
    store=db.collection('data/users/'+id);
    $('saveWhere').textContent='Saved to your account, so the songs are there on any device. Saving keeps the tuning, chords and tab you have now.';
    const timer=setTimeout(()=>{$('libNote').textContent='Still loading your songs…'},10000);
    // the collection holds the songs (ids s…) and one 'shelves' doc
    store.onSnapshot(snap=>{clearTimeout(timer);$('libNote').textContent='';songsDocs=true;
      songs=snap.docs.filter(d=>d.id.startsWith('s')&&d.id!=='shelves').map(d=>({...d.data(),id:d.id}));
      const sd=snap.docs.find(d=>d.id==='shelves'),sv=sd?(sd.data()||{}):null,ok=sv&&shelvesValid(sv.list);
      if(ok){shelves=ok;shelvesAt=sv.updated||0;shelvesRemote={list:ok,updated:shelvesAt}}
      else if(!shelvesRemote){shelvesInit(songs,null); // defaults in memory: written on your first shelf action, or now if the server says there is no doc
        if(snap.metadata&&snap.metadata.fromCache===false)shelvesSave()}
      renderSongs()},
      err=>{clearTimeout(timer);$('libNote').className='msg err';$('libNote').textContent='Could not load saved songs ('+err.code+').'});
  }catch(e){}
}

/* ---------- account: Google sign-in and the library in the cloud (KCloud), on KomuzLab's own site only ----------
   Never in the claude.ai artifact (it keeps its own db, above) and never in a frame. A site-config.json next to the
   page ({supabaseUrl, supabaseAnonKey}) turns it on; without it there is no sign-in UI and nothing is loaded. The
   Supabase library is imported only on "Sign in with Google" or when a session is stored on the device.
   Dev switch: on localhost only, ?fakecloud=1 uses KCloud.fake (its "server" lives in localStorage komuz-fakecloud;
   no network, no site-config.json needed).
   Signed in, the songs and shelves on screen are the account's (KCloud keeps a copy on the device and queues writes
   made offline); the guest library stays untouched in komuz-songs / komuz-shelves and is shown again after sign-out. */
let cloud=null,acct=null,acctUid=null,acctFavs=[],acctAdmin=false,cloudCfg=null,cloudBusy=false,shelfIdMap=new Map(); // acctFavs: the account's favourite copies (shelves may hold their ids)
const SAVE_WHERE={guest:'Saves the tuning, chords and tab you have now.',acct:'Saved to your account, so the songs are there on any device. Saving keeps the tuning, chords and tab you have now.'};
function cloudSite(){let framed=true;try{framed=window.top!==window.self}catch(e){framed=true}
  return !framed&&!(window.claude&&window.claude.use)&&/^https?:$/.test(location.protocol)&&!/(^|\.)(claude\.ai|claudeusercontent\.com)$/i.test(location.hostname)}
const cloudLocal=()=>/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
function cloudCfgOk(c){try{if(!c||typeof c.supabaseUrl!=='string'||typeof c.supabaseAnonKey!=='string')return null;
    const u=new URL(c.supabaseUrl),key=c.supabaseAnonKey.trim();
    if(u.protocol!=='https:'&&!(u.protocol==='http:'&&/^(localhost|127\.0\.0\.1)$/.test(u.hostname)))return null;
    if(/YOUR-PROJECT/i.test(u.hostname)||key.length<20||/\s|PASTE/.test(key))return null;
    // only the anon (public) key belongs in a page: a service key is refused here as in tools/build-site.js
    let pay='';try{pay=atob((key.split('.')[1]||'').replace(/-/g,'+').replace(/_/g,'/'))}catch(e){}
    if(/^sb_secret_/.test(key)||/service_role/.test(pay)){try{console.warn('KomuzLab: site-config.json holds a service key. Use the anon (public) key.')}catch(e){}return null}
    return {url:u.origin,anonKey:key}}catch(e){return null}}
async function cloudConfig(){
  if(cloudLocal()&&/[?&]fakecloud=1(&|$)/.test(location.search))return {fake:true};
  let r;try{r=await fetch('site-config.json',{cache:'no-cache'})}
  catch(e){const c=lsGet('komuz-site-config');return c&&c.url&&c.anonKey?c:null} // offline: the copy from the last visit
  let c=null;if(r.ok){try{c=cloudCfgOk(await r.json())}catch(e){}}
  if(c)lsSet('komuz-site-config',c);else try{localStorage.removeItem('komuz-site-config')}catch(e){}
  return c}
/* back from Google: a failed sign-in leaves ?error=…&error_description=… (or #error=…) in the address: taken out, with one
   quiet line. The screen you were on is put back (the address Google returns to carries no #/route; Supabase compares
   it with its allow list, so the route travels in sessionStorage instead). -> {code, error} */
function cloudReturn(){const res={code:false,error:false};
  try{const q=new URLSearchParams(location.search);res.code=q.has('code');res.error=q.has('error')||q.has('error_description');
    let hash=location.hash;if(/^#(.*&)?error(_description)?=/.test(hash)){res.error=true;hash=''}
    if(res.error){['error','error_code','error_description'].forEach(k=>q.delete(k));const rest=q.toString();
      history.replaceState(history.state,'',location.pathname+(rest?'?'+rest:'')+hash)}
    if(res.code||res.error){const r=sessionStorage.getItem('komuz-auth-route');sessionStorage.removeItem('komuz-auth-route');
      if(r&&/^#\//.test(r)&&r!==location.hash)location.replace(r);else if(!location.hash)location.replace('#/songs')}
  }catch(e){}
  return res}
async function cloudInit(){
  if(!cloudSite()||typeof KCloud==='undefined')return;
  const back=cloudReturn();
  cloudCfg=await cloudConfig();if(!cloudCfg)return;
  acRender();
  if(back.error)cloudToast('The sign-in did not finish. Try again from the menu.');
  let stored=!!cloudCfg.fake;
  if(!stored)try{stored=KCloud.hasSession()||back.code}catch(e){}
  if(stored)cloudStart()}
function cloudStart(){
  if(cloud)return cloud.ready;
  cloud=cloudCfg.fake?KCloud.fake({persist:true}):KCloud.create({url:cloudCfg.url,anonKey:cloudCfg.anonKey,redirectTo:location.origin+location.pathname});
  cloud.onAuth(u=>{cloudAuth(u)});
  cloud.onError((e,ent)=>{
    if(ent&&ent.kind==='play')return; // a play count the server refused: nothing the user changed
    // a refused share: the song goes back to private here and in the account, and loses its "Shared" tag
    if(ent&&ent.kind==='song'&&ent.op==='put'&&ent.payload&&ent.payload.visibility==='shared'){const sg=songs.find(x=>x.id===ent.id);
      if(sg&&sg.visibility==='shared'){sg.visibility='private';cloudPut(sg);shelfSig='';SH.key=null;renderSongs();cloudToast('Could not share “'+(sg.title||'Untitled')+'”. It stays private.');return}}
    const n=$('libNote');if(n){n.className='msg err';n.textContent=/MAX_SONGS/.test(e&&e.message)?'Your account is full. Delete a song to save new ones.':'A change could not be saved to your account.'}});
  return cloud.ready}
function acctShow(list,sh,favs){songs=list||[];if(favs)acctFavs=favs;shelves=shelvesValid(sh)||KLib.newShelves();shelfSig='';renderSongs()}
async function cloudAuth(u){
  acRender();
  if(u&&acctUid!==u.id){
    acctUid=u.id;acct=cloud;easeDirty.clear();acctAdmin=false;SH.updates.clear();
    cloud.isAdmin().then(v=>{if(acctUid===u.id){acctAdmin=!!v;acRender();if(LB.tab==='shared')renderSongs()}},()=>{});
    const guest={songs:lsGet('komuz-songs')||[],shelves:lsGet('komuz-shelves')||[]};
    const c=cloud.cached()||{};acctShow(c.songs,c.shelves,c.favs||[]);$('saveWhere').textContent=SAVE_WHERE.acct;
    try{const r=await cloud.syncGuest(guest);
      if(acct!==cloud||acctUid!==u.id)return;
      const now=cloud.cached()||{};acctShow(now.songs||r.songs,now.shelves||r.shelves,now.favs||r.favs); // the cache also has what was saved meanwhile
      if(r.summary&&r.summary.text)cloudToast(r.summary.text+(r.summary.note?'. '+r.summary.note:'')); // every sign-in that brought something from this device
      favCheck(true);
    }catch(e){if(acctUid===u.id){const n=$('libNote');n.className='msg';n.textContent='Could not reach your account. Showing the copy on this device.'}}
  }else if(!u&&acctUid){
    acctUid=null;acct=null;acctFavs=[];easeDirty.clear();acctAdmin=false;SH.updates.clear();acRender();
    songs=lsGet('komuz-songs')||[];if(shelvesInit(songs,lsGet('komuz-shelves')))shelvesSave();shelfSig='';
    $('saveWhere').textContent=SAVE_WHERE.guest;$('libNote').textContent='';renderSongs()}}
function cloudPut(sg){if(acct&&sg&&sg.id)acct.upsertSong(sg).catch(()=>{})} // refused writes are shown by cloud.onError; offline ones wait in the outbox
let ctEl=null,ctT=0;
function cloudToast(text){
  if(!ctEl){ctEl=document.createElement('div');ctEl.className='pwa-note only';ctEl.setAttribute('role','status');ctEl.setAttribute('aria-live','polite');document.body.appendChild(ctEl)}
  clearTimeout(ctT);ctEl.textContent='';const t=document.createElement('span');t.textContent=text;ctEl.appendChild(t);
  requestAnimationFrame(()=>ctEl.classList.add('on'));ctT=setTimeout(()=>ctEl.classList.remove('on'),6000)}
async function acSignIn(){if(cloudBusy)return;cloudBusy=true;acRender();
  try{await cloudStart();if(!cloud.user()){try{sessionStorage.setItem('komuz-auth-route',location.hash)}catch(e){}await cloud.signInGoogle()}}
  catch(e){cloudToast(e&&e.code==='OFFLINE'?'You are offline. Sign in when you are back online.':'Could not start the sign-in. Try again.')}
  cloudBusy=false;acRender()}
/* changes still waiting to be sent would be lost: ask first */
async function acSignOut(sure){if(!cloud)return;
  if(sure!==true){try{if(cloud.online())await cloud.flush()}catch(e){}
    const n=cloud.pending();if(n){$('outTxt').textContent=plural(n,'change')+' not sent yet. Sign out anyway? '+(n===1?'It':'They')+' will be lost.';
      const d=$('outDlg');if(!d.open)try{d.showModal()}catch(e){d.setAttribute('open','')}$('outNo').focus();return}}
  try{const r=await cloud.signOut();
    cloudToast(r&&r.dropped?'Signed out. '+plural(r.dropped,'change')+' made offline could not be sent.':'Signed out. Your account songs are off this device.')}catch(e){}}
function acRender(){const on=!!cloudCfg,u=cloud&&cloud.user();
  for(const [id,phone] of [['acPop',false],['acPhone',true]]){const el=$(id);if(!el)continue;el.hidden=!on;el.textContent='';if(!on)continue;
    const btn=(t,fn)=>{const b=document.createElement('button');b.type='button';b.textContent=t;b.onclick=()=>{if(phone)navMenu(false,false);fn()};el.appendChild(b);return b};
    if(u){const me=document.createElement('div');me.className='ac-me';
      const letter=()=>{const x=document.createElement('span');x.className='ac-av';x.setAttribute('aria-hidden','true');x.textContent=String(u.firstName||u.name||'?').slice(0,1).toUpperCase();return x};
      let av;if(u.avatar){av=document.createElement('img');av.className='ac-av';av.alt='';av.width=av.height=phone?24:20;av.referrerPolicy='no-referrer';av.onerror=()=>av.replaceWith(letter());av.src=u.avatar}else av=letter();
      const n=document.createElement('span');n.textContent=u.firstName||u.name||'Signed in';me.append(av,n);el.appendChild(me);
      if(acctAdmin)btn('Admin',adminOpen);
      btn('Sign out',acSignOut)}
    else btn('Sign in with Google',acSignIn).disabled=cloudBusy;
    btn('Privacy',privOpen)}}
$('outNo').onclick=()=>$('outDlg').close();$('outYes').onclick=()=>{$('outDlg').close();acSignOut(true)};
$('outDlg').addEventListener('click',e=>{if(e.target===$('outDlg'))$('outDlg').close()});
function privState(sure){const u=cloud&&cloud.user();$('privAcct').hidden=!u;$('privGuest').hidden=!!u;$('privDel').hidden=sure;$('privSure').hidden=!sure;$('privMsg').textContent=''}
function privOpen(){const d=$('privDlg');privState(false);if(!d.open)try{d.showModal()}catch(e){d.setAttribute('open','')}}
$('privClose').onclick=()=>$('privDlg').close();
$('wrHold').addEventListener('click',e=>{const b=e.target.closest('[data-hold]');if(!b)return;if(b.dataset.hold==='chord'){const m=$('wrHold'),a=JSON.parse(m.dataset.a||'null');if(a)wrChordMenu(a);return}wrHoldAct(b.dataset.hold)});
/* Notes about this tab: one line; it shows when there is something to say and warns when notes are out of reach (calm if within 3% long-song margin) */
function fitFoldSync(){const f=$('fitFold');if(!f)return;const mb=$('missBox'),sub=$('staffSub').textContent.trim(),fn=!$('fitNote').hidden&&$('fitNote').textContent.trim();
  const miss=!mb.hidden&&$('missText').textContent.trim(),okMargin=mb.dataset.margin==='1';const m=miss&&/^(\d+|One|one)\s+notes?/.exec(miss);
  f.hidden=!(sub||fn||miss);f.classList.toggle('warn',!!miss&&!okMargin);
  if(miss&&okMargin){const pct=/^\d+%/.exec(miss);$('fitSum').textContent=(pct?pct[0]+' in reach':'Within 3% margin')+' · details';return}
  $('fitSum').textContent=miss?(m?m[0]+' out of reach · see what to change':'Some notes are out of reach · see what to change'):'Notes about this tab'}
{const mo=new MutationObserver(fitFoldSync);['staffSub','fitNote','missBox','missText'].forEach(id=>mo.observe($(id),{attributes:true,childList:true,characterData:true,subtree:true}))}
fitFoldSync();
if($('tmMobTog'))$('tmMobTog').onclick=()=>{const box=$('tabMap');if(!box)return;const on=box.classList.toggle('tm-open');$('tmMobTog').setAttribute('aria-expanded',String(on));$('tmMobTog').textContent=on?'Hide map':'Heat map'};
$('tabMapGo').onclick=()=>{location.hash='#/play-mode'};$('tabMapSvg').addEventListener('click',()=>{location.hash='#/play-mode'});
{const st=$('staff'),m=st&&st.nextElementSibling;if(m){m.after($('tabLegend'));$('tabLegend').after($('pracFold'))}} // the tab comes first; the finger key and practice options follow it
$('playEmptyCont').onclick=()=>homeOpen('practice');
/* phones: the bottom bar's More opens the same menu as the top bar's button */
/* tuning pop-up: the Tune screen's tuning panel (strings, presets, sound) moves into a dialog over Play or Play mode and
   moves back when it closes; in Play mode the neck reloads in the new tuning */
function openTuneDlg(songOnly){
  const d=$('tuneDlg'),body=$('tuneDlgBody');if(d.open)return;
  body.innerHTML='';
  if(songOnly){
    const origT={...tuning};
    $('tuneDlgTtl').textContent='Tuning: '+tuningName(tuning);
    $('tuneDlgTuner').hidden=true;
    const p=document.createElement('p');p.className='sub';
    p.textContent='Tune your komuz to these notes with the mic, or use − / + to set your own custom tuning for this song.';
    body.appendChild(p);
    body.appendChild($('micTuner'));
    const row=document.createElement('div');row.className='strings';
    const paintRow=()=>{
      $('tuneDlgTtl').textContent='Tuning: '+tuningName(tuning);
      row.innerHTML='';
      [3,2,1].forEach(s=>{
        const card=document.createElement('div');card.className='str';card.dataset.s=s;
        if(typeof mic!=='undefined'&&mic)card.setAttribute('aria-pressed',micLock===s);
        card.innerHTML=`<span class="lbl">String ${s}${s===3?' · near':s===1?' · far':''}</span>`+
          `<span class="note">${nm(tuning[s])}<small>${oct(tuning[s])}</small></span>`+
          `<span class="solf">${freq(tuning[s]).toFixed(1)} Hz</span>`+
          `<div class="ctl"><button type="button" aria-label="Lower string ${s}" data-d="-1">−</button><button type="button" aria-label="Play string ${s}" data-p="1">♪</button><button type="button" aria-label="Raise string ${s}" data-d="1">+</button></div>`;
        card.onclick=e=>{if(e.target.closest('button'))return;if(typeof mic!=='undefined'&&mic){micLock=micLock===s?null:s;micLockMsg();paintRow()}};
        card.querySelectorAll('button').forEach(b=>b.onclick=()=>{
          if(b.dataset.p){pluck(tuning[s],0,s);return}
          const nv=tuning[s]+Number(b.dataset.d);if(nv<LO||nv>HI)return;
          tuning={...tuning,[s]:nv};pluck(nv,0,s);refresh();paintAll();
        });
        row.appendChild(card);
      });
      rst.hidden=tuningKey(tuning)===tuningKey(origT);
    };
    const pr=document.createElement('div');pr.className='row';
    const paintPresets=()=>{
      pr.innerHTML='<span class="lbl">Quick tunings</span>';
      PRESETS.forEach(p=>{
        const b=document.createElement('button');b.type='button';b.className='chip';b.textContent=tuningName(p.t);
        b.setAttribute('aria-pressed',tuningKey(p.t)===tuningKey(tuning));
        b.onclick=()=>{tuning={...p.t};refresh();strum([tuning[3],tuning[2],tuning[1]]);paintAll()};
        pr.appendChild(b);
      });
    };
    const rst=document.createElement('button');rst.type='button';rst.className='btn ghost small';rst.textContent='Reset to '+tuningName(origT);rst.hidden=true;
    rst.onclick=()=>{tuning={...origT};songPosLock=null;refresh();strum([tuning[3],tuning[2],tuning[1]]);paintAll()};
    const brainWrap=document.createElement('div');
    const paintBrain=()=>{
      brainWrap.innerHTML='';
      const mel=songMel||($('tabInput').value.trim()?KCore.melFromTab($('tabInput').value,tabTuning||tuning):[]);
      if(!mel||!mel.length)return;
      const pm=fingerMode==='struck'?'struck':'melody';
      const br=KCore.runTuningBrain(mel,{cur:tuning,lo:LO,hi:HI,limit:4,secOct:songSecOct,playMode:pm,harmonyFilter:harmonyOpt,closest:true,allowMargin:true});
      if(!br.results||!br.results.length)return;
      const lbl=document.createElement('div');lbl.className='lbl';lbl.style.margin='8px 0 4px';
      lbl.textContent=`Optimized for this song · ${br.physicallyReachable} playable`+(br.onePositionCount?` · ${br.onePositionCount} in 1 pos`:'');
      brainWrap.appendChild(lbl);
      const brow=document.createElement('div');brow.className='row';brow.style.flexWrap='wrap';
      br.results.forEach((x,i)=>{
        const b=document.createElement('button');b.type='button';b.className='bb-pill'+(x.oct?' oct':'');
        b.setAttribute('aria-pressed',String(tuningKey(x.t)===tuningKey(tuning)));
        const st=x.stats||{},pt=x.misses?`${x.misses} miss`:(st.fitsInOnePosition?'1 pos · 0 jumps':`${st.positionsUsed||1} pos · ${st.jumpCount||0} jumps`);
        const pegs=[3,2,1].map(k=>{const v=x.t[k]-tuning[k];return v?so(x.t[k])+(v>0?'↑'+v:'↓'+(-v)):''}).filter(Boolean).join(' ');
        b.innerHTML=`<b>${tuningName(x.t)}</b><small>${i===0?'★ ':''}${pt} · ${st.score||0}/100${x.oct?' · '+x.oct+' oct':''}${pegs?' · '+pegs:''}</small>`;
        b.onclick=()=>{tuning={...x.t};songOct=x.oct||null;songPosLock=null;tmSelWin=null;refresh();strum([tuning[3],tuning[2],tuning[1]]);paintAll()};
        brow.appendChild(b);
      });
      brainWrap.appendChild(brow);
    };
    const paintAll=()=>{paintRow();paintPresets();paintBrain()};
    body.appendChild(row);
    body.appendChild(brainWrap);
    body.appendChild(pr);
    body.appendChild(rst);
    paintAll();
  }else{
    $('tuneDlgTtl').textContent='Tuning';
    $('tuneDlgTuner').hidden=false;
    body.appendChild($('tunePanel'));renderTuning();
  }
  d.showModal();
}
$('tuneDlg').addEventListener('close',()=>{
  if(typeof stopMic==='function')stopMic();
  if($('micTunerHome')&&$('micTuner').parentNode!==$('v-tuner'))$('micTunerHome').after($('micTuner'));
  if($('tunePanelHome')&&$('tunePanel').parentNode!==$('v-tuner'))$('tunePanelHome').after($('tunePanel'));
  $('tuneDlgBody').innerHTML='';
  if(!$('play').hidden&&typeof nvLoad==='function')nvLoad();
});
$('tuneDlgDone').onclick=()=>$('tuneDlg').close();
$('tuneDlgTuner').onclick=()=>$('tuneDlg').close();
$('ctxChange').onclick=()=>openTuneDlg(curScreen==='play');
/* the heart: keeps the song in your Books (asks for a name first when it has none) */
$('ctxHeart').onclick=()=>{if($('songTitle').value.trim()){$('saveSong').click();setTimeout(ctxUpdate,800)}else $('ctxSaveTog').click()};
$('nvTune').onclick=()=>openTuneDlg(false);
$('privDlg').addEventListener('click',e=>{if(e.target===$('privDlg'))$('privDlg').close()});
$('privDel').onclick=()=>{privState(true);$('privNo').focus()};$('privNo').onclick=()=>privState(false);
$('privYes').onclick=async()=>{const b=$('privYes');b.disabled=true;
  try{await cloud.deleteAccount();$('privDlg').close();cloudToast('Your account and its songs are deleted.')}
  catch(e){$('privMsg').textContent=e&&e.code==='OFFLINE'?'You are offline. Connect to delete your account.':'Could not delete the account. Try again.'}
  b.disabled=false};

