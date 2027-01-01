/* ---------- phones (PHONE, 767 px and less): the Books page, and Learn's play bar and big view ----------
   Both run on the same data and player as the laptop pages. Books: one song to start, easy melodies, your shelves, the
   songbook, one search over all of them. Learn: a bar is picked by tapping it; Play counts in four beats (silently, the
   app has only recorded komuz sounds) and shows the bar being played large on top, the next one under it. */

/* ---------- Books ---------- */
const BK_N=6,bk={q:'',all:new Set(),sig:'',io:null};
/* covers and opening notes are drawn when their row comes near the screen (the songbook has 239) */
function bkWatch(el,fn){
  if(!bk.io&&window.IntersectionObserver)bk.io=new IntersectionObserver(es=>es.forEach(e=>{if(!e.isIntersecting)return;bk.io.unobserve(e.target);const f=e.target._draw;e.target._draw=null;if(f)f()}),{rootMargin:'300px 0px'});
  if(!bk.io){fn();return}el._draw=fn;bk.io.observe(el)}
let bkUid=0;
const bkCover=it=>`<svg viewBox="0 0 120 170" aria-hidden="true">${coverArt(it,'bk'+(++bkUid)+'_')}</svg>`;
const bkHead=(t,n)=>{const h=document.createElement('div');h.className='shelf-hd';h.innerHTML='<h2></h2><span class="lbl"></span>';h.firstChild.textContent=t;h.lastChild.textContent=n||'';return h};
/* o: {it (for the cover), title, sub, page, song, tun (opening notes), open(), menu(btn)} */
function bkRow(o){const r=document.createElement('div');r.className='bk-row';r.setAttribute('role','listitem');
  const b=document.createElement('button');b.type='button';b.className='bk-open';
  b.innerHTML='<span class="bk-cov"></span><span class="bk-t"><span class="bk-l"><b></b><i></i></span><span class="bk-s"></span><span class="bk-inc"></span></span>';
  b.querySelector('b').textContent=o.title;b.querySelector('i').textContent=o.page||'';b.querySelector('.bk-s').textContent=o.sub||'';b.onclick=o.open;r.appendChild(b);
  bkWatch(r,()=>{b.querySelector('.bk-cov').innerHTML=bkCover(o.it);if(o.song)tprevQueue(b.querySelector('.bk-inc'),o.song,o.tun)});
  if(o.menu){const m=document.createElement('button');m.type='button';m.className='lr-m';m.innerHTML=DOTS;m.setAttribute('aria-label','More: '+o.title);m.setAttribute('aria-haspopup','menu');m.setAttribute('aria-expanded','false');
    m.onclick=e=>{e.stopPropagation();o.menu(m)};r.appendChild(m)}
  return r}
const bkMine=sg=>{const it=myItem(sg);return bkRow({it,title:it.title,sub:[sg.artist||sg.by,isFav(sg)&&sg.fromName?'from '+sg.fromName:null].filter(Boolean).join(' · '),song:sg,tun:sg.tuning,open:()=>openItem(it),menu:b=>isFav(sg)?favMenu(sg,b):songMenu(sg,b)})};
const bkEasy=x=>bkRow({it:libItem(x),title:x.src.title,sub:x.src.by,song:x.sg,tun:x.e.tuning,open:()=>openBuiltin(x),menu:b=>libMenu(x,b)});
const bkBook=s=>{const it=sbItem(s);return bkRow({it,title:s.title,page:'page '+s.bookPage,song:s,tun:KLib.normTuning(s.tuning),open:()=>openItem(it)})};
/* a list that shows its first few rows; the rest on request */
function bkList(sec,key,list,row,all){const l=document.createElement('div');l.className='bk-list';l.setAttribute('role','list');const open=bk.all.has(key);
  (open?list:list.slice(0,BK_N)).forEach(x=>l.appendChild(row(x)));sec.appendChild(l);
  if(!open&&list.length>BK_N){const b=document.createElement('button');b.type='button';b.className='btn ghost bk-more';b.textContent=all+' '+list.length;
    b.onclick=()=>{bk.all.add(key);b.remove();list.slice(BK_N).forEach(x=>l.appendChild(row(x)));const f=l.children[BK_N];if(f)f.querySelector('button').focus({preventScroll:true})};sec.appendChild(b)}}
function bkSection(cls,label){const s=document.createElement('section');s.className='bk-sec '+(cls||'');s.setAttribute('aria-label',label);return s}
/* the song to start now: the last one you opened, else the easiest melody */
function bkStage(last,first){const s=document.createElement('div');s.className='bk-stage';
  const it=last?{title:last.title||'Untitled song',by:last.by,src:last.src,kind:last.kind}:libItem(first),n=last?(last.kind==='lib'?(last.src.n||[]).length:0):first.src.n.length;
  const by=it.by&&!/^Saved · /.test(it.by)?it.by:'';
  s.innerHTML='<div class="bk-sr"><span class="bk-cov"></span><div class="bk-sx"><span class="bk-kicker"></span><h3></h3><p></p><span class="bk-inc"></span></div></div><div class="bk-acts"><button type="button" class="btn bk-go"><svg class="ic" aria-hidden="true"><use href="#i-play"/></svg><span></span></button><button type="button" class="bk-go3d">Play in 3D</button></div>';
  s.querySelector('.bk-cov').innerHTML=bkCover(it);s.querySelector('.bk-kicker').textContent=last?'Up next':'Recommended first song';s.querySelector('h3').textContent=it.title;s.querySelector('p').textContent=[by,n?plural(n,'note'):null].filter(Boolean).join(' · ');
  s.querySelector('.bk-go span').textContent=last?'Continue':'Start practicing';
  tprevQueue(s.querySelector('.bk-inc'),last?last.src:first.sg,last?last.tune:first.e.tuning);
  s.querySelector('.bk-go').onclick=()=>{if(last)homeOpen('practice');else openBuiltin(first)};
  s.querySelector('.bk-go3d').onclick=()=>{if(last)homeOpen('3d');else{openBuiltin(first);openPlayMode()}};
  return s}
/* ranking the melodies takes seconds and opening a song changes the tuning: Books keeps the ranking it has */
const bkLib=()=>libEase.list||libSongs();
function bkRender(){
  const el=$('bkBody');if(!el||!shelves||!PHONE.matches)return;
  if(!SB)sbLoad();
  const mine=myAll(),L=lsGet('komuz-last'),last=L&&L.src?L:null;
  const sig=JSON.stringify([bk.q,shelves,mine.map(x=>[x.id,x.title,x.artist,x.by,x.updated]),last&&[last.title,last.kind],!!(SB&&SB.length),LB.ren&&LB.ren.id]);
  if(sig===bk.sig&&el.children.length)return;bk.sig=sig;
  if(bk.io)bk.io.disconnect();el.innerHTML='';
  const scr=document.querySelector('[data-screen="songs"]');if(scr)scr.classList.toggle('bk-searching',!!bk.q);
  if(bk.q){bkFind(el,mine);return}
  $('bkStat').textContent='';
  const easy=firstPicks(bkLib()).filter(x=>!last||x.src.title!==last.title);
  if(last){const s=bkSection('','Continue learning');s.append(bkHead('Continue learning'),bkStage(last));el.appendChild(s)}
  if(easy.length){const s=bkSection('','Easy to start');s.appendChild(bkHead('Easy to start',plural(easy.length,'song')));
    if(!last)s.appendChild(bkStage(null,easy[0]));
    const g=document.createElement('div');g.className='bk-four';
    easy.slice(last?0:1).slice(0,4).forEach(x=>{const b=document.createElement('button');b.type='button';b.innerHTML='<span class="bk-cov">'+bkCover(libItem(x))+'</span><b></b>';b.lastChild.textContent=x.src.title;b.onclick=()=>openBuiltin(x);g.appendChild(b)});
    s.appendChild(g);el.appendChild(s)}
  const list=shelfList(),byId=new Map(mine.map(s=>[s.id,s])),on=new Set();
  list.forEach((sh,i)=>{const ss=shelfSongs(sh,byId);ss.forEach(x=>on.add(x));
    if(!ss.length&&!mine.length&&list.length===1){const p=document.createElement('p');p.className='bk-saved-hint';p.textContent='Tap the heart on any song to save it to My songs.';el.appendChild(p);return}
    const s=bkSection('',sh.name),h=bkHead(sh.name,ss.length+' saved');s.appendChild(h);
    if(mine.length||list.length>1){const m=document.createElement('button');m.type='button';m.className='lr-m';m.innerHTML=DOTS;m.setAttribute('aria-label','Shelf options: '+sh.name);m.setAttribute('aria-haspopup','menu');m.setAttribute('aria-expanded','false');
      m.onclick=e=>{e.stopPropagation();shelfMenu(sh,i,list.length,m)};h.appendChild(m)}
    if(ss.length)bkList(s,sh.id,ss,bkMine,'Show all');
    else{const p=document.createElement('p');p.className='bk-none';p.textContent=mine.length?'Nothing on this shelf yet. Use ⋯ on a song to add it.':'Tap the heart on a song to keep it here.';s.appendChild(p)}
    el.appendChild(s);if(LB.ren&&LB.ren.id===sh.id)shelfRenameField(s,sh)});
  const off=mine.filter(x=>!on.has(x));
  if(off.length){const s=bkSection('','Not on a shelf');s.appendChild(bkHead('Not on a shelf',plural(off.length,'song')));bkList(s,'off',off,bkMine,'Show all');el.appendChild(s)}
  if(SB&&SB.length){const s=bkSection('','Komuz songbook');s.appendChild(bkHead('Komuz songbook',plural(SB.length,'song')));
    const p=document.createElement('p');p.className='bk-none';p.textContent='Read from the printed book, not yet checked by ear. Each row shows how the song opens.';s.appendChild(p);
    bkList(s,'sb',SB,bkBook,'Show all');el.appendChild(s)}}
/* search: titles and composers, Cyrillic or Latin letters (KLib.fold), over your songs, the melodies and the songbook */
function bkFind(el,mine){
  const lib=bkLib(),by=new Map(lib.map(x=>[x.sg,x])),q={q:bk.q,sort:'az'};
  const a=KLib.searchLocal(mine,q),b=KLib.searchLocal(lib.map(x=>x.sg),q),c=KLib.searchLocal(SB||[],{q:bk.q}),n=a.length+b.length+c.length;
  const s=bkSection('','Results');s.appendChild(bkHead('Results',plural(n,'song')));$('bkStat').textContent=plural(n,'song')+' found';
  const l=document.createElement('div');l.className='bk-list';l.setAttribute('role','list');
  a.forEach(x=>l.appendChild(bkMine(x)));b.forEach(x=>l.appendChild(bkEasy(by.get(x))));c.forEach(x=>l.appendChild(bkBook(x)));
  if(n)s.appendChild(l);else{const p=document.createElement('p');p.className='bk-none';p.textContent='No songs match “'+bk.q+'”. Try part of a title or a composer, in Cyrillic or Latin letters.';s.appendChild(p)}
  el.appendChild(s)}
{let t=0;const set=()=>{bk.q=$('bkQ').value.trim();$('bkClr').hidden=!$('bkQ').value;bkRender()};
  $('bkQ').addEventListener('input',()=>{clearTimeout(t);t=setTimeout(set,150)});
  $('bkClr').onclick=()=>{$('bkQ').value='';clearTimeout(t);set();$('bkQ').focus()}}

/* ---------- Learn: the play bar and the big view ---------- */
/* bar = the picked (or sounding) bar; cur = the note sounding; from = where Pause goes on; run = playing, count-in included */
var lp={open:false,loop:false,bar:0,cur:null,from:0,count:false,sheet:false,song:'',drawn:'',tempoT:0,lock:null};
const lpBarOf=i=>{const k=staffBars.findIndex(x=>!x.held&&i>=x.from&&i<=x.to);return k<0?0:k};
const lpSpb=()=>60/Number($('tempo').value);
/* icons, labels and the picked bar follow the player; called whenever the tab is drawn or the player stops */
function lpSync(){
  const dock=$('lpDock');if(!dock||typeof lp==='undefined'||!lp)return;
  const on=PHONE.matches&&curScreen==='play'&&staffNotes.length>0;dock.hidden=!on;document.body.classList.toggle('lp-docked',on);if(!on)return;
  const key=$('songTitle').value+'|'+staffNotes.length+'|'+staffNotes.slice(0,12).map(n=>n.d).join();
  if(key!==lp.song){lp.song=key;lp.bar=0;lp.from=0;lp.cur=null;lp.loop=false}
  if(lp.bar>=staffBars.length)lp.bar=0;
  const b=staffBars[lp.bar],playing=player.on;
  $('lpPlay').querySelector('use').setAttribute('href',playing?'#i-pause':'#i-play');$('lpPlay').setAttribute('aria-label',playing?'Pause':'Play from bar '+(b?b.b.n:1));
  $('lpLoop').setAttribute('aria-pressed',lp.loop);$('lpLoopT').textContent='Loop bar '+(b?b.b.n:1);
  $('lpBpmV').textContent=$('tempo').value;$('lpBpm').setAttribute('aria-label','Tempo '+$('tempo').value+', change');$('lpRange').value=$('tempo').value;
  if(b&&!lp.open){const N=lpNeckSvg(lp.from);$('lpRest').innerHTML=N.svg;$('lpRestT').textContent='Bar '+b.b.n+': hand at '+posTag(N.w)+(N.nx!=null?', then '+posTag(N.nx):'')}
  $('staff').querySelectorAll('.lp-bar').forEach(r=>{const s=Number(r.dataset.bar)===lp.bar;r.classList.toggle('sel',s);if(s)r.setAttribute('aria-current','true');else r.removeAttribute('aria-current')})}
function lpPick(k){const b=staffBars[k];if(!b)return;lp.bar=k;while(staffBars[lp.bar].held&&lp.bar)lp.bar--;lp.from=staffBars[lp.bar].from;lp.cur=null;lpSync()}
/* play from note i: to the end, or round the picked bar; count: four silent beats first, to get the hand back on the neck */
function lpGo(i,count){
  if(!staffNotes.length)return;if(!ac())return;
  if(player.on||Transport.is('tabs'))stopPlay();
  lp.bar=lpBarOf(i);lp.from=i;lp.cur=null;lp.count=!!count;
  const spb=lpSpb(),lead=count?4*spb:0,b=staffBars[lp.bar];
  const round=()=>{lp.count=false;playRange(b.from,b.to,null,round,0,-50)};
  if(lp.loop)playRange(Math.min(i,b.to),b.to,null,round,lead,-50);else playRange(i,staffNotes.length-1,null,tabsEnd,lead);
  for(let k=0;k<4&&count;k++)Transport.timer(()=>lpCap('Starts in '+(4-k)),k*spb*1000);
  if(count)Transport.timer(()=>{lp.count=false},lead*1000);
  lpOpen();lpPaint();lpSync()}
/* Play. The practice modes under the tab (loop line, line by line, loop section) keep their own way of going round */
function lpStart(){
  if(!staffNotes.length)return;
  if(!lp.loop&&player.mode!=='whole'){const r=staffRows.findIndex(x=>lp.from>=x.from&&lp.from<=x.to);if(r>=0)player.line=r;lpOpen();startPlay();lpSync();return}
  lpGo(lp.from,true)}
function lpToggle(){if(player.on){if(lp.cur!=null)lp.from=lp.cur;stopPlay();lpPaint()}else lpStart()}
/* from markNow: note i sounds now; on the last note of a bar, smoothly glide to the next bar halfway through so eyes are ready early */
function lpEarlyTurn(nextBar){
  if(!lp||!lp.open||!player.on||!PHONE.matches||lp.loop||lp.bar>=nextBar)return;
  lp.bar=nextBar;lpSync();lpPaint();
}
function lpMark(i){if(!lp||!player.on||!PHONE.matches)return;lp.cur=i;lp.count=false;const k=lpBarOf(i);if(k!==lp.bar){lp.bar=k;lpSync()}if(lp.open)lpPaint();
  const curB=staffBars[k];
  if(lp.open&&!lp.loop&&!tabWt&&curB&&i===curB.to){
    const nxt=staffBars.findIndex((x,j)=>j>k&&!x.held);
    if(nxt>=0&&staffNotes[i]){
      const delay=Math.max(120,staffNotes[i].d*lpSpb()*550);
      Transport.timer(()=>lpEarlyTurn(nxt),delay);
    }
  }
}
/* the song played to its end */
function lpDone(){if(!lp||!PHONE.matches)return;lp.cur=null;lp.from=0;lp.bar=0;lpClose();lpSync()}
function lpOpen(){if(lp.open||!PHONE.matches)return;lp.open=true;lp.drawn='';
  try{history.pushState({...(history.state||{}),lp:1},'',location.hash)}catch(e){}
  $('lpTtl').textContent=$('songTitle').value.trim()||'Untitled song';$('lpView').hidden=false;document.body.classList.add('lp-on');
  ['main','tabBar','knav'].forEach(id=>{$(id).inert=true});document.documentElement.style.overflow='hidden';
  try{navigator.wakeLock&&navigator.wakeLock.request('screen').then(l=>{if(lp.open)lp.lock=l;else l.release()}).catch(()=>{})}catch(e){}}
/* gone: the page is changing or Back was pressed, so the history entry is already spent */
function lpClose(gone){if(!lp||!lp.open)return;lp.open=false;if(player.on){if(lp.cur!=null)lp.from=lp.cur;stopPlay()}
  $('lpView').hidden=true;document.body.classList.remove('lp-on');['main','tabBar','knav'].forEach(id=>{$(id).inert=false});lockScroll();
  try{lp.lock&&lp.lock.release()}catch(e){}lp.lock=null;
  if(!gone&&history.state&&history.state.lp)history.back();
  lpSync();const s=$('staff').querySelector('.lp-bar.sel');if(s&&!gone)try{s.closest('.staff-row').scrollIntoView({block:'center'})}catch(e){}
  if(!gone)$('lpPlay').focus({preventScroll:true})}
addEventListener('popstate',()=>{if(lp.open)lpClose(true)});
/* a new tempo takes hold at once: the player goes on from the note that sounds */
function lpTempo(v){v=Math.max(40,Math.min(160,v));$('tempo').value=v;$('tempo').dispatchEvent(new Event('input'));lpSync();clearTimeout(lp.tempoT);
  if(player.on)lp.tempoT=setTimeout(()=>{if(player.on&&(lp.loop||player.mode==='whole'))lpGo(lp.cur!=null?lp.cur:lp.from,lp.count)},300)}
$('lpPlay').onclick=lpToggle;
$('lpAll').onclick=()=>lpClose();
$('lpSlow').onclick=()=>lpTempo(Number($('tempo').value)-5);$('lpFast').onclick=()=>lpTempo(Number($('tempo').value)+5);
$('lpRange').addEventListener('input',()=>lpTempo(Number($('lpRange').value)));
$('lpBpm').onclick=()=>{const o=$('lpRangeBox').hidden;$('lpRangeBox').hidden=!o;$('lpBpm').setAttribute('aria-expanded',o)};
$('lpLoop').onclick=()=>{lp.loop=!lp.loop;if(player.on)lpGo(lp.cur!=null?lp.cur:lp.from,lp.count);lpSync()};
$('lpMode').onclick=()=>{lp.sheet=!lp.sheet;viewAs(lp.sheet?'sheet':'tab');lp.drawn='';lpPaint()};
$('staff').addEventListener('click',e=>{if(!PHONE.matches)return;const b=e.target.closest('.lp-bar'),n=e.target.closest('.nt');
  if(b)lpPick(Number(b.dataset.bar));else if(n){const i=Number(n.dataset.i);lpPick(lpBarOf(i));lp.from=i}});
$('staff').addEventListener('keydown',e=>{const b=e.target.closest&&e.target.closest('.lp-bar');if(b&&(e.key==='Enter'||e.key===' ')){e.preventDefault();lpPick(Number(b.dataset.bar))}});
addEventListener('keydown',e=>{if(e.key==='Escape'&&lp.open){e.preventDefault();lpClose()}});

/* ---------- drawing the big view ---------- */
const lpCap=(t,next)=>{const c=$('lpCap');c.textContent=t;if(next){const i=document.createElement('i');i.textContent=next;c.appendChild(i)}};
const lpCol=f=>f?`var(--f${f})`:'var(--surface)';
const lpHand=i=>{for(let k=i;k>=0;k--)if(staffNotes[k]&&staffNotes[k].f>0)return staffNotes[k].w;const n=staffNotes.find(x=>x.f>0);return n?n.w:1};
/* one bar, as tab or as notes on the staff with the finger under each (written an octave up, like the app's sheet) */
function lpBarSvg(k,sheet){
  const B=staffBars[k];if(!B)return '<p class="lp-end">End of the song</p>';
  const b=B.b,W=360,evs=b.events,own=evs.filter(e=>!e.cont),chord=own.some(e=>(staffNotes[e.ni].ex||[]).length);
  let gap=1;for(let j=1;j<own.length;j++)gap=Math.min(gap,(own[j].start-own[j-1].start)/b.cell);
  const L=sheet?50:8,cw=W-L-8,R=sheet?15:Math.max(7.5,Math.min(chord?17:26,(cw-48)*gap/2-1.5)),pad=R+6,end=own.length?(b.offset+own[own.length-1].start)/b.cell:0,wide=(cw-2*pad)*Math.min(1.2,end?1/end:1.2),x=t=>L+pad+((b.offset+t)/b.cell)*wide; // the last note stays clear of the bar line
  let h='',top=0,bot=0,lastHandX=-999;
  if(!sheet){const Y=s=>56+R*.6+(s-1)*40;top=0;bot=Y(3)+Math.max(14,R*.6+4);
    for(let s=1;s<=3;s++)h+=`<line x1="${L}" x2="${W-8}" y1="${Y(s)}" y2="${Y(s)}" stroke="var(--muted)" stroke-opacity=".6" stroke-width="${s===2?2.4:1.6}"/>`;
    h+=`<line x1="${W-8}" x2="${W-8}" y1="${Y(1)}" y2="${Y(3)}" stroke="var(--muted)" stroke-width="2"/>`;
    evs.forEach(e=>{const n=staffNotes[e.ni],all=[n,...(n.ex||[])],cx=e.cont?L+2:x(e.start),xe=e.tieOut?W-10:Math.min(W-12,x(e.start+e.dur)-R*.6);
      if(n.miss){if(!e.cont)h+=`<g class="lp-n" data-i="${e.ni}"><circle cx="${cx}" cy="${Y(2)}" r="${R}" fill="var(--danger-soft)" stroke="var(--danger)" stroke-width="2" stroke-dasharray="4 3"/><text x="${cx}" y="${Y(2)+5}" text-anchor="middle" font-size="14" font-weight="600" fill="var(--danger)">${so(n.m)}</text></g>`;return}
      if((e.cont||e.dur>1||e.tieOut)&&xe>cx+R)all.forEach(a=>{h+=`<line x1="${cx}" x2="${xe}" y1="${Y(a.s)}" y2="${Y(a.s)}" stroke="${a.f?lpCol(a.f):'var(--muted)'}" stroke-width="9" stroke-linecap="round" opacity=".45"/>`});
      if(e.cont)return;
      if(n.showPos){const hx=Math.min(W-44,Math.max(cx,74));if(hx-lastHandX>=70){h+=`<text x="${hx}" y="22" text-anchor="middle" font-size="16" font-weight="600" fill="var(--accent)">hand ${posTag(n.w)}</text>`;lastHandX=hx}}
      if(n.sl&&staffNotes[e.ni+1]&&staffNotes[e.ni+1].s===n.s&&e.ni<B.to)h+=`<text x="${cx+R+8}" y="${Y(n.s)-12}" font-size="13" font-weight="600" fill="var(--accent)">slide</text>`;
      h+=`<g class="lp-n" data-i="${e.ni}"><rect class="hl" x="${cx-R-7}" y="${Math.min(...all.map(a=>Y(a.s)))-R-7}" width="${2*R+14}" height="${Math.max(...all.map(a=>Y(a.s)))-Math.min(...all.map(a=>Y(a.s)))+2*R+14}" rx="10"/>`
        +all.map(a=>`<circle class="dot" cx="${cx}" cy="${Y(a.s)}" r="${R}" fill="${lpCol(a.f)}" ${a.f?'':'stroke="var(--muted)" stroke-width="2"'}/><text x="${cx}" y="${Y(a.s)+R*.42}" text-anchor="middle" font-size="${(R*1.2).toFixed(1)}" font-weight="600" fill="${a.f?'var(--fx)':'var(--fg)'}">${a.f}</text>`).join('')+'</g>'});
  }else{const y=d=>130-(d-30)*6,dias=own.flatMap(e=>{const n=staffNotes[e.ni];return [n,...(n.ex||[])].map(a=>KNeck.writtenDia(a.m).dia)}),lo=Math.min(30,...dias),hi=Math.max(38,...dias);
    const fy=y(lo)+(lo<30?32:40);top=Math.min(0,y(hi)-50);bot=fy+8;
    for(let j=0;j<5;j++)h+=`<line x1="8" x2="${W-8}" y1="${y(30+2*j)}" y2="${y(30+2*j)}" stroke="var(--ink)" stroke-opacity=".55" stroke-width="1.4"/>`;
    h+=`<line x1="${W-8}" x2="${W-8}" y1="${y(38)}" y2="${y(30)}" stroke="var(--ink)" stroke-width="1.6"/><text x="8" y="${y(30)+1}" font-size="76" fill="var(--ink)" style="font-family:serif">𝄞</text><text x="27" y="${y(30)+31}" font-size="14" fill="var(--ink)">8</text>`;
    evs.forEach(e=>{const n=staffNotes[e.ni],cx=e.cont?L+10:x(e.start),d=e.dur,hs=[n,...(n.ex||[])].map(a=>KNeck.writtenDia(a.m)),ds=hs.map(p=>p.dia),mn=Math.min(...ds),mx=Math.max(...ds);let g='';
      for(let v=28;v>=mn;v-=2)g+=`<line x1="${cx-12}" x2="${cx+12}" y1="${y(v)}" y2="${y(v)}" stroke="var(--ink)" stroke-width="1.6"/>`;
      for(let v=40;v<=mx;v+=2)g+=`<line x1="${cx-12}" x2="${cx+12}" y1="${y(v)}" y2="${y(v)}" stroke="var(--ink)" stroke-width="1.6"/>`;
      hs.forEach(p=>{g+=`<ellipse cx="${cx}" cy="${y(p.dia)}" rx="7.6" ry="5.4" transform="rotate(-20 ${cx} ${y(p.dia)})" fill="${d<2?'var(--ink)':'none'}" stroke="var(--ink)" stroke-width="2"/>`;
        if(p.flat&&!e.cont)g+=`<text x="${cx-15}" y="${y(p.dia)+6}" text-anchor="middle" font-size="18" fill="var(--ink)">♭</text>`;
        if([.375,.75,1.5,3].some(v=>Math.abs(v-d)<1e-6))g+=`<circle cx="${cx+13}" cy="${y(p.dia)-3}" r="2.2" fill="var(--ink)"/>`});
      if(d<4-1e-6){const up=(mn+mx)/2<34,sx=up?cx+7:cx-7,y1=up?y(mn):y(mx),y2=up?y(mx)-40:y(mn)+40;g+=`<line x1="${sx}" x2="${sx}" y1="${y1}" y2="${y2}" stroke="var(--ink)" stroke-width="1.8"/>`;
        for(let f=0;f<(d<.5-1e-6?2:d<1-1e-6?1:0);f++){const s=up?1:-1,f0=y2+s*f*9;g+=`<path d="M${sx} ${f0} q9 ${s*9} 7 ${s*20}" stroke="var(--ink)" stroke-width="2.2" fill="none"/>`}}
      if(e.cont){h+=g+`<path d="M${L-6} ${y(mn)+12} Q${L+2} ${y(mn)+18} ${cx-2} ${y(mn)+12}" stroke="var(--ink)" stroke-width="1.6" fill="none"/>`;return}
      h+=`<g class="lp-n" data-i="${e.ni}"><rect class="hl" x="${cx-16}" y="${top+4}" width="32" height="${bot-top-6}" rx="10"/>${g}<text x="${cx}" y="${fy}" text-anchor="middle" font-size="23" font-weight="600" fill="${n.f?`var(--f${n.f})`:'var(--ink)'}">${n.miss?'–':n.f}</text></g>`})}
  return `<svg viewBox="0 ${top.toFixed(1)} ${W} ${(bot-top).toFixed(1)}" role="img" aria-label="Bar ${b.n}">${h}</svg>`}
/* the neck, open string to 14: the hand, the finger that sounds, and (dashed) where the hand goes next */
const LP_X=o=>o<=0?11:34+(o-.5)*23,LP_POS=[2,4,5,7,9];
function lpNeckSvg(i){const n=staffNotes[i],w=lpHand(i),hw=a=>`x="${LP_X(a)-11.5}" width="${92-Math.max(0,a-11)*23}"`;
  const end=staffBars[Math.min(staffBars.length-1,lp.bar+1)].to;let nx=null;for(let k=i+1;k<=end&&nx==null;k++)if(staffNotes[k].f>0&&staffNotes[k].w!==w)nx=staffNotes[k].w;
  let h='<rect x="0" y="2" width="356" height="60" rx="5" fill="#DDB27A"/><rect x="0" y="2" width="22" height="60" rx="5" fill="#B98850"/><rect x="22" y="2" width="4" height="60" fill="#FBF7F1"/>';
  for(let o=1;o<14;o++)h+=`<line x1="${LP_X(o)+11.5}" x2="${LP_X(o)+11.5}" y1="2" y2="62" stroke="#8A6238" stroke-opacity=".45"/>`;
  for(let s=1;s<=3;s++)h+=`<line x1="0" x2="356" y1="${14+(s-1)*18}" y2="${14+(s-1)*18}" stroke="#2A211C" stroke-width="${s===2?2:1.4}"/>`;
  h+=`<rect class="hand" ${hw(w)} y="4" height="56" rx="8" fill="#FBF7F1" fill-opacity=".62"/>`;
  if(nx!=null)h+=`<rect ${hw(nx)} y="4" height="56" rx="8" fill="none" stroke="#2A211C" stroke-width="2" stroke-dasharray="5 4"/>`;
  LP_POS.forEach(a=>{h+=`<text x="${LP_X(a)}" y="82" text-anchor="middle" font-size="16" font-weight="${a===w?700:500}" fill="${a===w?'var(--accent)':'var(--muted)'}">${posTag(a)}</text>`});
  if(n&&!n.miss)[...(n.ex||[]),n].forEach(a=>{h+=`<circle cx="${LP_X(a.off)}" cy="${14+(a.s-1)*18}" r="12.5" fill="${lpCol(a.f)}" stroke="#FBF7F1" stroke-width="2"/><text x="${LP_X(a.off)}" y="${14+(a.s-1)*18+6}" text-anchor="middle" font-size="17" font-weight="600" fill="${a.f?'var(--fx)':'var(--fg)'}">${a.f}</text>`});
  return {w,nx,svg:`<svg viewBox="0 0 356 86" role="img" aria-label="Hand at ${posTag(w)}">${h}</svg>`}}
/* bars are redrawn when they change; a note only moves the mark, the hand and the line above the neck */
function lpPaint(){
  if(!lp.open||!staffBars.length)return;
  const i=lp.cur!=null?lp.cur:lp.from,k=lp.bar,next=lp.loop?k:staffBars.findIndex((x,j)=>j>k&&!x.held),key=[k,next,lp.sheet,lp.loop,staffNotes.length].join();
  if(key!==lp.drawn){const turn=lp.drawn!=='';lp.drawn=key;
    $('lpNow').innerHTML=`<span class="lp-no">Bar ${staffBars[k].b.n}</span>`+lpBarSvg(k,lp.sheet);
    $('lpNext').innerHTML=(next>=0?`<span class="lp-no">${lp.loop?'Again':'Next, bar '+staffBars[next].b.n}</span>`:'')+lpBarSvg(next<0?-1:next,lp.sheet);
    if(turn&&!LITE&&!RM.matches){
      $('lpNow').animate([{transform:'translateY(28%)',opacity:.35},{transform:'none',opacity:1}],{duration:320,easing:'cubic-bezier(.22,1,.36,1)'});
      $('lpNext').animate([{transform:'translateY(18%)',opacity:.25},{transform:'none',opacity:1}],{duration:320,easing:'cubic-bezier(.22,1,.36,1)'});
    }
    const n=8,a=Math.floor(k/n)*n;$('lpStrip').innerHTML=staffBars.slice(a,a+n).map((x,j)=>`<button type="button" data-bar="${a+j}" class="${a+j<k?'done':''}"${a+j===k?' aria-current="true"':''} aria-label="Bar ${x.b.n}">${x.b.n}</button>`).join('')}
  $('lpMode').textContent=lp.sheet?'Komuz tab':'Sheet music';
  $('lpNow').querySelectorAll('.lp-n').forEach(g=>g.classList.toggle('on',Number(g.dataset.i)===i));
  const N=lpNeckSvg(i);$('lpNeck').innerHTML=N.svg;if(!lp.count)lpCap('Hand at '+posTag(N.w),N.nx!=null?', then '+posTag(N.nx):'')}
$('lpStrip').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const on=player.on;if(on)stopPlay();lpPick(Number(b.dataset.bar));if(on)lpGo(lp.from,false);else lpPaint()});
window.__lp={get state(){return lp},go:lpGo,close:lpClose};
