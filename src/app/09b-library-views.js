function heartSet(b,on,title){b.setAttribute('aria-pressed',on);b.setAttribute('aria-label',(on?'In your library. Shelves for ':'Save to my library: ')+title);
  b.innerHTML='<svg class="ic" aria-hidden="true"><use href="#i-heart'+(on?'-fill':'')+'"/></svg>'}
function avatarEl(name,url,size){const letter=()=>{const x=document.createElement('span');x.className='ac-av';x.setAttribute('aria-hidden','true');x.textContent=String(name||'?').trim().slice(0,1).toUpperCase()||'?';return x};
  if(typeof url!=='string'||!/^https:\/\//.test(url))return letter();
  const av=document.createElement('img');av.className='ac-av';av.alt='';av.width=av.height=size||20;av.loading='lazy';av.referrerPolicy='no-referrer';av.onerror=()=>av.replaceWith(letter());av.src=url;return av}
function savedRow(sg){const e=easeFor(sg);
  return libRow({title:sg.title||'Untitled',meta:[sg.artist||sg.by,sg.tuning?tuningName(normT(sg.tuning)):null].filter(Boolean).join(' · '),
    level:KLib.levelOf(e.score),strip:stripOf(sg),song:sg,tun:sg.tuning,open:()=>openItem(savedItem(sg)),menu:b=>songMenu(sg,b),tag:acct&&sg.visibility==='shared'?'Shared':null})}
/* a copy saved from the shared library: "from <uploader>", and "Update available" when the original is newer */
function favRow(x){const e=easeFor(x);
  return libRow({title:x.title||'Untitled',meta:[x.artist||x.by,x.tuning?tuningName(normT(x.tuning)):null,x.fromName?'from '+x.fromName:'from the shared library'].filter(Boolean).join(' · '),
    level:KLib.levelOf(e.score),strip:stripOf(x),song:x,tun:x.tuning,open:()=>openItem(favItem(x)),menu:b=>favMenu(x,b),
    act:SH.updates.has(x.id)?{t:'Update available',fn:b=>{b.disabled=true;favRefresh(x)}}:null})}
const myRow=sg=>isFav(sg)?favRow(sg):savedRow(sg);
function favMenu(x,btn){menuOpen(btn,m=>{
  menuItem(m,'Add to shelf…',()=>shelfPick(x,btn,true));
  menuItem(m,'Details',()=>{menuClose();openDetail(favItem(x),btn.closest('.lr'))});
  menuItem(m,'Fix in Write',()=>{menuClose();openInWrite(favItem(x))});
  if(SH.updates.has(x.id))menuItem(m,'Get the update',()=>{menuClose();favRefresh(x)});
  menuRule(m);
  menuItem(m,'Remove',b=>armed(b,'Remove from your library?',()=>{menuClose();favRemove(x)}),{danger:true})})}
/* a shared-library result: the uploader under the title, ♡ when signed in (not on your own songs) */
function sharedRow(h){const sg=h.song,own=!!acctUid&&h.owner===acctUid,lv=h.level||(typeof h.ease==='number'?KLib.levelOf(h.ease):null);
  return libRow({title:h.title||'Untitled',meta:[h.artist,h.tuningName?fmtNoteStr(h.tuningName):(sg.tuning?tuningName(normT(sg.tuning)):null)].filter(Boolean).join(' · '),level:lv,strip:stripOf(sg),
    by:{name:own?'You':h.uploaderName||'Komuz player',avatar:h.uploaderAvatar},tag:h.pinned?'Recommended':null,
    open:()=>openItem(sharedItem(h)),menu:b=>sharedMenu(h,b),fav:acct&&!own?{on:!!favOf(h.id),fn:b=>favTap(h,b)}:null})}
function sharedMenu(h,btn){const own=!!acctUid&&h.owner===acctUid;menuOpen(btn,m=>{
  menuItem(m,'Open',()=>{menuClose();openItem(sharedItem(h))});
  menuItem(m,'Details',()=>{menuClose();openDetail(sharedItem(h),btn.closest('.lr'))});
  if(acct&&!own){menuItem(m,favOf(h.id)?'Add to shelf…':'Save to my library',()=>{const hb=btn.closest('.lr').querySelector('.lr-fav');menuClose();favTap(h,hb||btn)});
    menuRule(m);menuItem(m,'Report…',()=>{menuClose();reportOpen(h,btn)})}
  if(acctAdmin){menuRule(m);menuItem(m,h.pinned?'Remove from Recommended':'Pin as Recommended',()=>{menuClose();pinSet(h,!h.pinned)})}})}
function builtinRow(x){
  return libRow({title:x.src.title,meta:[x.src.by,x.e.tuning?tuningName(x.e.tuning):null].filter(Boolean).join(' · '),
    level:KLib.levelOf(x.e.score),strip:x.e.tuning?stripOf(x.sg,x.e.tuning):null,song:x.sg,tun:x.e.tuning,open:()=>openBuiltin(x),menu:b=>libMenu(x,b)})}
function sbRow(s){const it=sbItem(s),t=KLib.normTuning(s.tuning);
  return libRow({title:s.title,meta:['Songbook p. '+s.bookPage,t?tuningName(t):null].filter(Boolean).join(' · '),strip:t?stripOf(s,t):null,song:s,tun:t,open:()=>openDetail(it),menu:b=>menuOpen(b,m=>{menuItem(m,'Open',()=>{menuClose();openItem(it)})})})}
/* a built-in opens in the tuning its row names (the one it was ranked in) */
function openBuiltin(x){if(x.e.tuning&&tuningKey(x.e.tuning)!==tuningKey(tuning)){tuning={...x.e.tuning};renderTuning()}openItem(libItem(x))}
function listInto(el,rows){el.innerHTML='';el.setAttribute('role','list');rows.forEach(r=>el.appendChild(r))}
function emptyNote(text,act){const p=document.createElement('div');p.className='lib-empty';const s=document.createElement('p');s.textContent=text;p.appendChild(s);
  if(act){const b=document.createElement('button');b.type='button';b.className='btn ghost small';b.textContent=act.t;b.onclick=act.fn;p.appendChild(b)}return p}
/* first visit: the 3 to 5 easiest built-in melodies */
function firstPicks(list){const all=(list||libSongs()).filter(x=>x.e.tuning).sort((a,b)=>a.e.score-b.e.score),easy=all.filter(x=>x.e.level==='easy');
  return (easy.length>=3?easy:all).slice(0,5)}
let shelfSig='';
function renderShelves(){
  const el=$('shelfRows');if(!el||!shelves)return;
  if(PHONE.matches){bkRender();return}
  const mine=myAll(),sig=JSON.stringify([shelves,mine.map(x=>[x.id,x.title,x.artist,x.by])]);if(sig===shelfSig&&!LB.ren&&el.children.length)return;shelfSig=sig;
  el.innerHTML='';const list=shelfList(),byId=new Map(mine.map(s=>[s.id,s]));
  list.forEach((s,si)=>{const ss=shelfSongs(s,byId);
    const sec=document.createElement('section');sec.className='shelf';sec.dataset.id=s.id;sec.setAttribute('aria-label',s.name);
    sec.innerHTML=`<div class="shelf-hd"><h2></h2><span class="lbl">${plural(ss.length,'song')}</span><button type="button" class="lr-m" aria-haspopup="menu" aria-expanded="false">${DOTS}</button></div>`;
    sec.querySelector('h2').textContent=s.name;const mb=sec.querySelector('.lr-m');mb.setAttribute('aria-label','Shelf options: '+s.name);
    mb.onclick=e=>{e.stopPropagation();shelfMenu(s,si,list.length,mb)};
    let row;
    if(!ss.length){row=document.createElement('p');row.className='shelf-empty';row.textContent='Nothing here yet. In All my songs, use ⋯ and Add to shelf.'}
    else{row=document.createElement('div');row.className='covs';
      ss.slice(0,COV_MAX).forEach((sg,i)=>{const b=document.createElement('button');b.type='button';b.className='cov';b.title=sg.title||'Untitled';
        b.innerHTML=`<span class="bk"><svg viewBox="0 0 120 170" aria-hidden="true">${coverArt({title:sg.title||'Untitled',by:sg.artist||sg.by||'',src:sg},'c'+si+'_'+i+'_')}</svg></span><span class="ct"></span>`;
        b.querySelector('.ct').textContent=sg.title||'Untitled';b.onclick=()=>openDetail(myItem(sg),b);row.appendChild(b)});
      if(ss.length>COV_MAX){const b=document.createElement('button');b.type='button';b.className='cov more';b.innerHTML=`<span class="bk"><span>All ${ss.length}</span></span><span class="ct">See the list</span>`;
        b.onclick=()=>{LB.shelfId=s.id;LB.limit=LIB_PAGE;renderAll();$('songList').closest('.lib-all').scrollIntoView({behavior:RM.matches?'auto':'smooth'})};row.appendChild(b)}}
    sec.appendChild(row);el.appendChild(sec);
    if(LB.ren&&LB.ren.id===s.id)shelfRenameField(sec,s)});
  $('shelfNew').hidden=list.length>=KLib.MAX_SHELVES}
/* the komuz songbook (songbook.json next to the page): traditional küüs read from the scanned book, not yet checked by ear */
let SB=null,sbBusy=false;
function sbLoad(){if(SB||sbBusy)return;sbBusy=true;fetch('songbook.json').then(r=>r.ok?r.json():null).then(d=>{SB=(d&&d.songs||[]).map(s=>({...s,rights:{kind:'traditional',source:'Komuz songbook, page '+s.bookPage}}))})
  .catch(()=>{SB=[]}).finally(()=>{sbBusy=false;shelfSig='';if(SB.length){renderShelves();if(LB.tab==='shared')renderShared()}})}
function sbItem(s){return {...savedItem(s),kind:'shared',key:'sb:'+s.id,by:'Komuz songbook · page '+s.bookPage,
  desc:'A traditional küü from the komuz songbook (page '+s.bookPage+'). KomuzLab read it from the scan and nobody has checked it by ear yet, so some notes may be off.'}}
function renderAll(){
  const el=$('songList');if(!el||!shelves)return;
  const songs=myAll(); // here "songs" are all of yours, the saved copies included
  const sl=shelfList();if(LB.shelfId&&!sl.some(s=>s.id===LB.shelfId))LB.shelfId='';
  $('fShelf').innerHTML='<option value="">All shelves</option>'+sl.map(s=>`<option value="${escH(s.id)}">${escH(s.name)}</option>`).join('');$('fShelf').value=LB.shelfId;
  const tk=new Map();songs.forEach(s=>{const t=KLib.normTuning(s.tuning);if(t)tk.set(tuningKey(t),t)});if(LB.tune&&!tk.has(LB.tune))LB.tune='';
  $('fTune').innerHTML='<option value="">All tunings</option>'+[...tk].map(([k,t])=>`<option value="${k}">${escH(tuningName(t))}</option>`).join('');$('fTune').value=LB.tune;
  $('fLevel').value=LB.level;$('fSort').value=LB.sort;
  if(LB.level||LB.sort==='ease')songs.forEach(easeFor);
  const res=KLib.searchLocal(songs,{q:LB.q,shelfId:LB.shelfId,tuning:LB.tune?tk.get(LB.tune):null,level:LB.level,sort:LB.sort},shelves);
  $('allCount').textContent=!songs.length?'':res.length===songs.length?plural(songs.length,'song'):res.length+' of '+songs.length;
  $('libMore').hidden=res.length<=LB.limit;$('libMore').textContent='Show more ('+(res.length-LB.limit)+')';
  if(!res.length){el.innerHTML='';el.removeAttribute('role');
    const lib=LB.q?KLib.searchLocal(libSongs().map(x=>x.sg),{q:LB.q}):[];
    let note;
    if(lib.length)note=emptyNote(`Nothing in your library matches. The shared library has ${plural(lib.length,'match')}.`,{t:'Show them',fn:()=>libTab('shared')});
    else if(LB.q)note=emptyNote('No songs match “'+LB.q+'”.');
    else if(songs.length)note=emptyNote('No songs match these filters.',{t:'Clear filters',fn:()=>{Object.assign(LB,{shelfId:'',tune:'',level:''});renderAll()}});
    else note=emptyNote('No songs yet. Save one from Play, or use Add song to read sheet music.');
    el.appendChild(note);return}
  listInto(el,res.slice(0,LB.limit).map(myRow))}
/* the melodies that come with KomuzLab, easiest first (all of them, or those matching the search) */
function builtinMatches(){const all=libSongs(),by=new Map(all.map(x=>[x.sg,x]));
  return KLib.searchLocal(all.map(x=>x.sg),{q:LB.q,sort:'ease'}).map(sg=>by.get(sg))}
/* Shared tab. Without a cloud (the claude.ai artifact, a site with no site-config.json): the built-in melodies by ease.
   With one: the shared library's search, 20 a page; the built-ins stand in when it is offline or has nothing. */
function renderShared(){const el=$('libList');if(!el)return;const on=cloudOn();
  $('shSoon').hidden=on;$('shFilt').hidden=!on;
  if(!on){$('shNote').hidden=true;$('shMore').hidden=true;$('shHint').hidden=true;
    const res=builtinMatches(),sb=SB?KLib.searchLocal(SB,{q:LB.q}):[];if(!SB)sbLoad();
    if(!res.length&&!sb.length){el.innerHTML='';el.removeAttribute('role');el.appendChild(emptyNote('No melodies match “'+LB.q+'”.'));return}
    listInto(el,res.map(builtinRow).concat(sb.map(sbRow)));return}
  if(SH.key!==sharedKey()){sharedLoad(false);return}
  sharedDraw()}
const sharedKey=()=>JSON.stringify([LB.q,SH.tune,SH.level]);
async function sharedLoad(more){
  const seq=++SH.seq;if(!more)SH.key=sharedKey();SH.busy=true;sharedDraw();
  let rows=null,err='';
  try{await cloudStart();rows=await cloud.search({q:LB.q,tuning:SH.tune,level:SH.level,limit:SH_PAGE+1,offset:more?SH.rows.length:0})}
  catch(e){err=e&&e.code==='OFFLINE'?'offline':'error'}
  if(seq!==SH.seq)return;
  SH.busy=false;SH.err=err;
  if(rows){SH.more=rows.length>SH_PAGE;rows=rows.slice(0,SH_PAGE);
    if(more){const have=new Set(SH.rows.map(x=>x.id));SH.rows=[...SH.rows,...rows.filter(x=>!have.has(x.id))]}else SH.rows=rows}
  else if(!more){SH.rows=[];SH.more=false}
  if(LB.tab==='shared')sharedDraw()}
function sharedNote(text,act){const n=$('shNote');n.textContent='';n.hidden=!text;if(!text)return;
  const t=document.createElement('span');t.textContent=text;n.appendChild(t);
  if(act){const b=document.createElement('button');b.type='button';b.className='btn ghost small';b.textContent=act.t;b.onclick=act.fn;n.appendChild(b)}}
function sharedDraw(){const el=$('libList');if(!el||LB.tab!=='shared')return;
  const names=new Set([tuning,...KLib.COMMON_TUNINGS].map(t=>KLib.normTuning(t)).filter(Boolean).map(tuningName));
  SH.rows.forEach(h=>{if(h.tuningName)names.add(h.tuningName)});if(SH.tune)names.add(SH.tune);
  const ft=$('shTune'),sig=[...names].join('|')+'|'+noteSys;
  if(ft.dataset.sig!==sig){ft.dataset.sig=sig;ft.innerHTML='<option value="">All tunings</option>'+[...names].map(n=>`<option value="${escH(n)}">${escH(fmtNoteStr(n))}</option>`).join('')}
  ft.value=SH.tune;$('shLevel').value=SH.level;
  const q=LB.q,filt=!!(SH.tune||SH.level);let rows=SH.rows.map(sharedRow),note='',act=null;
  const again={t:'Try again',fn:()=>sharedLoad(false)};
  if(SH.err&&SH.rows.length){note=SH.err==='offline'?'You are offline. Showing what was loaded before.':'Could not reach the shared library.';if(SH.err!=='offline')act=again}
  else if(!SH.rows.length){
    if(SH.busy)note='Searching…';
    else{const bi=SH.err||!filt?builtinMatches():[];rows=bi.map(builtinRow);
      if(SH.err==='offline')note=bi.length?'You are offline. These melodies come with KomuzLab.':'You are offline, and no built-in melody matches “'+q+'”.';
      else if(SH.err){note='Could not reach the shared library.'+(bi.length?' These melodies come with KomuzLab.':'');act=again}
      else if(filt){note='No shared songs match these filters.';act={t:'Clear filters',fn:()=>{SH.tune='';SH.level='';renderSongs()}}}
      else if(q)note=bi.length?'No shared songs match “'+q+'”. These come with KomuzLab.':'No songs match “'+q+'”.';
      else note='Nobody has shared a song yet. These melodies come with KomuzLab.'}}
  sharedNote(note,act);
  if(rows.length)listInto(el,rows);else{el.innerHTML='';el.removeAttribute('role')}
  el.hidden=!rows.length;
  const mb=$('shMore');mb.hidden=!SH.more||!SH.rows.length;mb.disabled=SH.busy;
  $('shHint').hidden=!!acct||!SH.rows.length}
/* first visit: the cloud's picks (pinned easy songs, then the easiest shared ones), asked for once the Songs screen shows */
function recLoad(){if(!cloudOn()||SH.recBusy||$('v-songs').hidden)return;if(SH.rec&&Date.now()-SH.recAt<300000)return;
  SH.recBusy=true;(async()=>{let r=null;try{await cloudStart();r=await cloud.recommended(5)}catch(e){}
    SH.recBusy=false;SH.recAt=Date.now();SH.rec=r||[];if(r&&r.length&&LB.tab==='mine')renderSongs()})()}
function firstRows(){recLoad();const rec=cloudOn()&&SH.rec?SH.rec.slice(0,5):[];
  return [...rec.map(sharedRow),...(rec.length>=3?[]:firstPicks().slice(0,5-rec.length).map(builtinRow))]}

/* ♡: a snapshot copy into your library, then which shelves it goes on */
async function favTap(h,btn){if(!acct)return;let x=favOf(h.id);const isNew=!x;
  if(!x){btn.disabled=true;
    try{x=await acct.favs.add(h);if(!acctFavs.some(y=>y.id===x.id))acctFavs=[...acctFavs,x]}
    catch(e){btn.disabled=false;cloudToast('Could not save it to your library. Try again.');return}
    btn.disabled=false;if(btn.classList.contains('lr-fav'))heartSet(btn,true,h.title||'Untitled');shelfSig=''}
  // from the first-visit list the library takes over the screen: the copy goes on the first shelf
  if(LB.tab==='mine'&&!$('libFirst').hidden){shelfAddNew(x.id);renderSongs();cloudToast('Saved to your library');return}
  if(btn.isConnected)shelfPick(x,btn,false,isNew?'Saved to your library. Put it on a shelf':null)}
function favRemove(x){acctFavs=acctFavs.filter(y=>y!==x);SH.updates.delete(x.id);
  if(shelves&&shelves.some(s=>s.songIds.includes(x.id))){shelves=KLib.setSongShelves(shelves,x.id,[]);shelvesSave()}
  if(acct)acct.favs.remove(x.id).catch(()=>{});shelfSig='';renderSongs()}
async function favRefresh(x){if(!acct)return;
  try{const g=await acct.favs.refresh(x.id);acctFavs=acctFavs.map(y=>y.id===x.id?g:y);SH.updates.delete(x.id);shelfSig='';renderSongs();
    cloudToast(g.fromId?'Updated to the newest version':'The original is no longer shared. Your copy stays as it is.')}
  catch(e){renderSongs();cloudToast(e&&e.code==='OFFLINE'?'You are offline. Update it when you are back online.':'Could not get the update. Try again.')}}
/* are the originals of your copies newer, or gone? Asked after sign-in and when the Songs screen opens (at most once a minute) */
async function favCheck(force){if(!acct||!acctFavs.some(x=>x.fromId))return;const now=Date.now();if(!force&&now-SH.favAt<60000)return;SH.favAt=now;
  const who=acctUid;
  try{const r=await acct.favs.check();if(acctUid!==who)return;
    SH.updates=new Set(r.updates);if(r.dropped.length){const c=cloud.cached();if(c&&c.favs){acctFavs=c.favs;shelfSig=''}}
    if(r.updates.length||r.dropped.length)renderSongs()}catch(e){}}

/* dialogs: publish, report, admin */
function dlgOpen(d,from){d._from=from||null;if(!d.open)try{d.showModal()}catch(e){d.setAttribute('open','')}}
['pubDlg','repDlg','admDlg'].forEach(id=>{const d=$(id);d.addEventListener('click',e=>{if(e.target===d)d.close()});
  d.addEventListener('close',()=>{const b=d._from;d._from=null;if(b&&b.isConnected)try{b.focus({preventScroll:true})}catch(e){}})});
let pubFor=null,repFor=null;
function publishOpen(sg,from){pubFor=sg;$('pubSong').textContent='“'+(sg.title||'Untitled')+'”';$('pubArtist').value=sg.artist||'';$('pubRights').value=sg.rights&&sg.rights.kind||'';$('pubRightsMsg').textContent='';dlgOpen($('pubDlg'),from);$('pubArtist').focus()}
/* shared = the song's data only (KCloud sends the song doc; scans never leave the device), with its ease score */
function publishSet(sg,on,artist,rights){if(!acct||!songs.includes(sg))return;
  if(on){const a=String(artist||'').trim().slice(0,200),why=KCloud.shareable(a?{...sg,artist:a}:sg);
    if(why){cloudToast(why==='image'?'This song holds a picture, so it cannot be shared.':'This song is too large to share.');return}
    if(a)sg.artist=a;else delete sg.artist;if(rights)sg.rights={kind:rights,at:Date.now()};sg.ease=easeCalc(sg);sg.visibility='shared'}
  else sg.visibility='private';
  cloudPut(sg);shelfSig='';SH.key=null;SH.rec=null;renderSongs();
  cloudToast(!on?'No longer shared. Copies people saved stay with them.':cloud.online()?'Shared. Others can find it in the Shared library.':'It will be shared when you are back online.')}
$('pubNo').onclick=()=>$('pubDlg').close();
$('pubRights').addEventListener('change',()=>{$('pubRightsMsg').textContent=$('pubRights').value==='other'?'Songs by other people stay in your own library for now. KomuzLab can share them once it has the rights.':''});
$('pubForm').addEventListener('submit',e=>{e.preventDefault();const r=$('pubRights').value;if(!r||r==='other'){$('pubRights').focus();return}
  const sg=pubFor;pubFor=null;$('pubDlg').close();if(sg)publishSet(sg,true,$('pubArtist').value,r)});
function reportOpen(h,from){repFor=h;$('repSong').textContent='“'+(h.title||'Untitled')+'”';$('repWhy').selectedIndex=0;$('repText').value='';$('repMsg').textContent='';dlgOpen($('repDlg'),from);$('repWhy').focus()}
$('repNo').onclick=()=>$('repDlg').close();
$('repForm').addEventListener('submit',async e=>{e.preventDefault();const h=repFor;if(!h||!acct)return;
  const why=$('repWhy').value,txt=$('repText').value.trim(),b=$('repSend');b.disabled=true;
  try{await acct.report(h.id,txt?why+': '+txt:why);repFor=null;$('repDlg').close();cloudToast('Thanks — the admin will look at it')}
  catch(err){$('repMsg').textContent=err&&err.code==='42501'?'This song cannot be reported.':'Could not send the report. Try again.'}
  b.disabled=false});
async function pinSet(h,on){
  try{await cloud.pin(h.id,on);h.pinned=on;SH.rows.forEach(x=>{if(x.id===h.id)x.pinned=on});SH.rec=null;
    cloudToast(on?'Pinned as Recommended':'No longer Recommended');if($('admDlg').open)adminLoad();renderSongs()}
  catch(e){cloudToast(e&&e.code==='OFFLINE'?'You are offline. Try again when you are back online.':e&&e.code==='NOT_CHANGED'?'Nothing changed. The song may be gone, or this account is not the admin.':'Could not change it. Only the admin can pin songs.');
    if($('admDlg').open)adminLoad()}}
function adminOpen(){$('admMsg').textContent='';dlgOpen($('admDlg'));adminLoad()}
$('admClose').onclick=()=>$('admDlg').close();
function admItem(h,acts){const d=document.createElement('div');d.className='adm-it';
  const t=document.createElement('div');t.className='adm-t';const b=document.createElement('b');b.textContent=h.title||'Untitled';
  const who=document.createElement('span');who.textContent=[h.uploaderName||'Komuz player',h.shared===false?'Not shared now':h.hidden?'Hidden':null,h.reports.length?plural(h.reports.length,'report'):null].filter(Boolean).join(' · ');t.append(b,who);
  if(h.reports.length){const r=document.createElement('span');r.textContent=h.reports.map(x=>x.reason).join(' / ');t.appendChild(r)}
  const a=document.createElement('div');a.className='adm-a';
  const mk=(txt,fn,danger)=>{const x=document.createElement('button');x.type='button';x.className='btn ghost small'+(danger?' del':'');x.textContent=txt;x.setAttribute('aria-label',txt+': '+(h.title||'Untitled'));x.onclick=fn;a.appendChild(x)};
  mk('Open',()=>{$('admDlg').close();openItem(sharedItem(h))});acts.forEach(([txt,fn,dg])=>mk(txt,fn,dg));
  d.append(t,a);return d}
async function adminLoad(){const q=$('admQueue'),p=$('admPinned'),st=$('admState'),note=t=>{const x=document.createElement('p');x.textContent=t;return x};
  if(!q.children.length)st.textContent='Loading…';
  let l;try{l=await cloud.admin.list()}
  catch(e){q.textContent='';p.textContent='';st.textContent=e&&e.code==='OFFLINE'?'You are offline. Connect to review songs.':e&&e.code==='42501'?'This account is not the admin.':'Could not load the list. Try again.';return}
  st.textContent='';q.textContent='';p.textContent='';
  if(!l.queue.length)q.appendChild(note('Nothing to review.'));
  l.queue.forEach(h=>q.appendChild(admItem(h,h.shared===false?[['Close reports',()=>admAct(h,'approve')]]:[['Approve',()=>admAct(h,'approve')],['Remove',()=>admAct(h,'remove'),true]])));
  if(!l.pinned.length)p.appendChild(note('No pinned songs. Pin one from its ⋯ in the Shared library.'));
  l.pinned.forEach(h=>p.appendChild(admItem(h,[['Unpin',()=>pinSet(h,false)]])))}
async function admAct(h,action){
  try{await cloud.review(h.id,action);SH.key=null;SH.rec=null;cloudToast(h.shared===false?'Reports closed.':action==='approve'?'Approved. It is back in the library.':'Removed from the shared library.');
    await adminLoad();try{$('admClose').focus({preventScroll:true})}catch(e){}if(LB.tab==='shared')renderSongs()}
  catch(e){$('admState').textContent=e&&e.code==='OFFLINE'?'You are offline. Connect to review songs.':'Could not do that. Try again.'}}
$('admEase').onclick=async()=>{const b=$('admEase'),m=$('admMsg');b.disabled=true;m.className='msg';m.textContent='Scoring…';
  try{const r=await cloud.admin.recomputeEase(sg=>easeCalc(sg),KLib.EASE_VERSION);
    m.textContent=!r.checked?'Every song already has the current score.':'Scored '+plural(r.updated,'song')+' again'+(r.failed?'; '+r.failed+' could not be saved':'')+'.';
    if(r.updated&&acct){SH.key=null;SH.rec=null;const list=await acct.listMine();if(acct){songs=list;shelfSig='';renderSongs()}}}
  catch(e){m.className='msg err';m.textContent=e&&e.code==='OFFLINE'?'You are offline. Connect to score the songs.':e&&e.code==='42501'?'This account is not the admin.':'Could not finish. Try again.'}
  b.disabled=false};
addEventListener('online',()=>{if(SH.err){SH.key=null;if(LB.tab==='shared')renderSongs()}});
const renderLib=()=>{if(LB.tab==='shared')renderShared()};
function renderSongs(){
  if(!shelves||!$('libMine'))return;
  if(PHONE.matches){bkRender();return}
  if(LB.tab==='shared'){renderShared();return}
  const none=!myAll().length,first=none&&!LB.q;
  $('libFirst').hidden=!first;if(first)listInto($('firstList'),firstRows());
  $('shelfRows').hidden=none;$('shelfNew').hidden=none;$('libMine').querySelector('.lib-all').hidden=first;
  $('libMine').querySelector('.lib-filt').hidden=none;
  if(!none)renderShelves();renderAll()}
const PHONE=matchMedia('(max-width:767px)');
try{PHONE.addEventListener('change',()=>{shelfSig='';lpClose(true);renderSongs();if(staffNotes.length)renderStaff();lpSync()})}catch(e){}
function libTab(t){LB.tab=t;menuClose();const mine=t==='mine';
  [['tabMine',mine],['tabShared',!mine]].forEach(([id,on])=>{const b=$(id);b.setAttribute('aria-selected',on);b.tabIndex=on?0:-1});
  $('libMine').hidden=!mine;$('libShared').hidden=mine;
  $('libQ').placeholder=!mine&&cloudOn()?'Search by title, artist, tuning or uploader':'Search by title, artist or source';
  renderSongs();if(mine)favCheck()}
$('tabMine').onclick=()=>libTab('mine');$('tabShared').onclick=()=>libTab('shared');
document.querySelector('.lib-tabs').addEventListener('keydown',e=>{if(e.key!=='ArrowLeft'&&e.key!=='ArrowRight')return;e.preventDefault();const t=LB.tab==='mine'?'shared':'mine';libTab(t);$(t==='mine'?'tabMine':'tabShared').focus()});
{let qT=0;$('libQ').addEventListener('input',()=>{clearTimeout(qT);qT=setTimeout(()=>{LB.q=$('libQ').value.trim();LB.limit=LIB_PAGE;const sc=document.querySelector('[data-screen="songs"]');if(sc)sc.classList.toggle('lib-searching',!!LB.q);renderSongs()},LB.tab==='shared'?250:150)})}
$('shTune').onchange=()=>{SH.tune=$('shTune').value;renderSongs()};
$('shLevel').onchange=()=>{SH.level=$('shLevel').value;renderSongs()};
$('shMore').onclick=()=>{if(!SH.busy)sharedLoad(true)};
$('fShelf').onchange=()=>{LB.shelfId=$('fShelf').value;LB.limit=LIB_PAGE;renderAll()};
$('fTune').onchange=()=>{LB.tune=$('fTune').value;LB.limit=LIB_PAGE;renderAll()};
$('fLevel').onchange=()=>{LB.level=$('fLevel').value;LB.limit=LIB_PAGE;renderAll()};
$('fSort').onchange=()=>{LB.sort=$('fSort').value;renderAll()};
$('libMore').onclick=()=>{LB.limit+=LIB_PAGE;renderAll()};

/* Hear: the first 48 notes, as Transport owner 'shelf' (the detail sheet's Hear button turns into stop) */
function hearUI(on){icoText($('dtHear'),on?'stop':'play',on?'Stop':'Hear it')}
function hearItem(it){if(!it||!it.n)return;const f=itemFit(it);const sh=f.ok?f.lo-Math.min(...it.n.map(x=>x[0])):0;const spb=60/Number((it.src&&it.src.tempo)||$('tempo').value||90);const sw=!!(it.src&&it.src.swing);
  Transport.start('shelf',T=>{T.onStop(()=>hearUI(false));hearUI(true);
    let b=0;it.n.slice(0,48).forEach(([p,d])=>{pluck(p+sh,0.05+(sw?swT(b):b)*spb,'sh');b+=d});
    T.timer(()=>T.end(),(0.05+(sw?swT(b):b)*spb)*1000+150)})}
/* open a song on the Play screen (#/play); a saved song with only chords opens in Chords */
function openItem(it){if(!it||!it.src)return;Transport.stop();menuClose();
  if(it.kind==='shared'&&acct){const id=String(it.key||'').startsWith('sh:')?it.key.slice(3):it.src.fromId;if(id)acct.played(id)}
  // openSaved is told to stay, so this adds exactly one history entry (Songs → Play or Chords) and Back returns to Songs
  if(it.kind==='lib'){if(openLib(it.src)===false)return}else openSaved(it.src,{stay:true});
  homeRemember(it);setView(openView(it.kind,it.src))}
/* home (top of Songs): Continue learning = the last song opened, kept in komuz-last with the tuning it opened in */
function homeRemember(it){lsSet('komuz-last',{kind:it.kind,title:it.title,by:it.by||'',src:it.src,tune:{...tuning}});homeRender();if(PHONE.matches)bkRender()}
function homeRender(){const L=lsGet('komuz-last'),c=$('homeCont');if(!c)return;c.hidden=$('hmCont').hidden=!(L&&L.src);if(c.hidden)return;
  $('homeTtl').textContent=$('hmTtl').textContent=L.title||'Untitled song';
  const bits=[L.by&&!/^Saved · /.test(L.by)?L.by:null,L.tune?tuningName(L.tune):null];$('homeMeta').textContent=$('hmMeta').textContent=bits.filter(Boolean).join(' · ');
  const hh=$('homeHeat');if(hh&&L.src)tprevQueue(hh,L.src,L.tune)}
function homeOpen(mode){const L=lsGet('komuz-last');if(!L||!L.src)return;Transport.stop();
  if(L.kind==='lib'){const was=tuning;if(L.tune&&tuningKey(L.tune)!==tuningKey(tuning)){tuning={...L.tune};renderTuning()}
    if(openLib(L.src,{stay:true})===false){if(tuning!==was){tuning=was;renderTuning()}return}}
  else openSaved(L.src,{stay:true});
  if(mode==='3d')location.hash='#/play-mode';else setView(openView(L.kind,L.src))}
$('homePractice').onclick=()=>homeOpen('practice');
/* Home: the komuz opens Play mode on the song you were learning (Books first if there is none); Wait for me opens it
   with the song waiting for you; Hum a tune opens Create with the hum recorder */
/* the camera: Play mode's face-on komuz (body left, neck right), tilted so the neck points up right; drawn once, still */
function hmCam(W,H){const c=KNeck.camFor({view:KNeck.VIEWS.front,zoom:0,focusX:50,W,H,t:0,amp:0});c.roll+=HM_TILT;c.f*=HM_SIZE;
  const h=KNeck.project(c,-KNeck.HEAD,.35,0),e=KNeck.project(c,KNeck.END,.35,0);c.cx+=(W*.5-(h.x+e.x)/2)/W;c.cy+=(H*.3-(h.y+e.y)/2)/H;return c}
const HM_TILT=-.6,HM_SIZE=.62;
let hmRAF=0,hmBg=null,hmKey='',hmLast=0;
function hmStart(){cancelAnimationFrame(hmRAF);hmLast=0;hmPaint(performance.now())}
function hmPaint(tm){hmRAF=0;const cv=$('hmCv');if(!cv||curScreen!=='home'||pOpen)return;
  const still=true;if(!still&&tm-hmLast<33){hmRAF=requestAnimationFrame(hmPaint);return}hmLast=tm;
  const W=cv.clientWidth,H=cv.clientHeight;if(!W||!H)return;const D=LITE?1:Math.min(2,devicePixelRatio||1);
  if(still&&cv.dataset.drawn===W+'x'+H)return; // drawn already and it never changes: opening Home is instant
  if(cv.width!==Math.round(W*D)||cv.height!==Math.round(H*D)){cv.width=Math.round(W*D);cv.height=Math.round(H*D)}
  if(hmKey!==W+'x'+H){hmKey=W+'x'+H;hmBg=document.createElement('canvas');hmBg.width=W;hmBg.height=H;try{KLLaunch.backdrop(hmBg.getContext('2d'),W,H,'roof')}catch(e){hmBg=null}}
  if(nvFont==='system-ui')nvFont=getComputedStyle(document.body).fontFamily;
  const keep=[nvNow,nvFlashes];nvNow=null;nvFlashes=[];
  nvOut={cv,W,H,dpr:D,cam:hmCam(W,H),bg:hmBg};try{nvDraw(tm);cv.dataset.drawn=W+'x'+H}finally{nvOut=null;nvNow=keep[0];nvFlashes=keep[1]}
  if(!still)hmRAF=requestAnimationFrame(hmPaint)}
if(window.ResizeObserver)new ResizeObserver(()=>{if(curScreen==='home')hmStart()}).observe($('hmCv'));
const hmHas=()=>{const L=lsGet('komuz-last');return !!(L&&L.src)};
$('hmKomuz').onclick=()=>{if(hmHas())homeOpen('3d');else setView('songs')};
$('hmLearn').onclick=()=>homeOpen('practice');
$('hmWait').onclick=()=>{if(!hmHas()){setView('songs');return}homeOpen('3d');setTimeout(()=>{const b=$('nvWait');if(b&&!b.checked){b.checked=true;nvWaitSet(true)}},300)};
$('hmHum').onclick=()=>{setView('write');if(typeof humOpen==='function')humOpen({})};
$('homePlay3d').onclick=()=>homeOpen('3d');
homeRender();
/* detail sheet: grows out of the row it was opened from */
const BLOTS=[[38,62,0],[86,113,120],[63,23,220],[23,144,300],[101,47,360],[66,162,420],[58,89,180]];
let dtItem=null,dtRaf=0,dtFrom=null;
const fromRect=()=>dtFrom&&dtFrom.isConnected?dtFrom.getBoundingClientRect():null;
const EASE='cubic-bezier(0.22,1,0.36,1)';
function originOf(d,r){d.style.transformOrigin=r?`${r.left+r.width/2}px ${r.top+r.height/2+d.scrollTop}px`:'50% 40%'}
function openDetail(it,from){
  if(!it||!$('detail').hidden)return;dtItem=it;dtFrom=from||null;
  const f=itemFit(it);
  $('dtSub').textContent=it.by||'';$('dtTitle').textContent=it.title;
  const secs=[...new Set((it.n||[]).map(x=>x[2]).filter(Boolean))];
  $('dtMeta').textContent=[plural(it.n?it.n.length:0,'note'),f.ok?`${nm(f.lo)}${oct(f.lo)}–${nm(f.hi)}${oct(f.hi)}`:null,f.ok?(f.folded?'simplified to fit':f.moves?plural(f.moves,'position change'):'one position')+' in '+tuningName(tuning):null,secs.length?plural(secs.length,'section'):null].filter(Boolean).join(' · ');
  $('dtSyn').textContent=it.desc||'';
  $('dtArt').innerHTML=coverArt(it,'dp_');$('detail').classList.remove('more');
  const g=$('dtBlots');g.innerHTML=BLOTS.map(([x,y])=>`<circle cx="${x}" cy="${y}" r="0" fill="#fff"/>`).join('');
  const d=$('detail');d.hidden=false;d.scrollTop=0;lockScroll();
  const r=fromRect(),fast=RM.matches;
  d.getAnimations().forEach(a=>a.cancel());
  originOf(d,r);
  d.animate(fast?[{opacity:0},{opacity:1}]:[{opacity:0,transform:'scale(.94)'},{opacity:1,transform:'none'}],{duration:fast?300:500,easing:EASE,fill:'both'});
  if(!fast)[...d.querySelectorAll('.dt-m>*')].forEach((el,i)=>el.animate([{transform:'translateY(110%)'},{transform:'translateY(0)'}],{duration:500,delay:Math.min(400,120+i*60),easing:EASE,fill:'both'}));
  const cs=[...g.children],t0=performance.now()-(fast?5000:0);cancelAnimationFrame(dtRaf);
  const step=now=>{let more=false;cs.forEach((c,i)=>{const e=Math.max(0,Math.min(1,(now-t0-200-BLOTS[i][2])/1250));c.setAttribute('r',(182*(1-Math.pow(1-e,3))).toFixed(1));if(e<1)more=true});if(more&&!d.hidden)dtRaf=requestAnimationFrame(step)};
  dtRaf=requestAnimationFrame(step);
  setTimeout(()=>$('dtClose').focus({preventScroll:true}),fast?0:500);
}
function closeDetail(after){
  const d=$('detail');if(d.hidden)return;const r=fromRect();
  originOf(d,r);
  const a=d.animate(RM.matches?[{opacity:1},{opacity:0}]:[{opacity:1,transform:'none'},{opacity:0,transform:'scale(.94)'}],{duration:after?1:RM.matches?300:500,easing:EASE,fill:'both'});
  a.onfinish=()=>{d.hidden=true;d.getAnimations().forEach(x=>x.cancel());lockScroll();cancelAnimationFrame(dtRaf);if(after)after();else{const b=dtFrom&&dtFrom.isConnected&&dtFrom.querySelector('.lr-m');if(b)b.focus({preventScroll:true})}};
}
/* leaving the Songs screen (a link, Back): the sheet goes at once, no animation, focus left to the router */
function dropDetail(){const d=$('detail');if(d.hidden)return;d.getAnimations().forEach(x=>x.cancel());d.hidden=true;cancelAnimationFrame(dtRaf);lockScroll()}
$('dtClose').onclick=()=>closeDetail();
addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('detail').hidden){e.preventDefault();closeDetail()}});
$('dtHear').onclick=()=>{if(Transport.is('shelf'))Transport.stop();else hearItem(dtItem)};
const dtGo=(it,d3)=>{if(!it)return;if(it._x)openBuiltin(it._x);else openItem(it);if(d3)location.hash='#/play-mode'};
$('dtOpen').onclick=()=>{const it=dtItem;closeDetail(()=>dtGo(it))};
$('dtPlay3d').onclick=()=>{const it=dtItem;closeDetail(()=>dtGo(it,true))};
$('dtMore').onclick=()=>{const on=$('detail').classList.toggle('more');$('dtMore').setAttribute('aria-expanded',on)};

