/* ---------- song covers: the book art, drawn for each song from its title ---------- */
function hashStr(t){let h=2166136261;for(const c of String(t)){h^=c.charCodeAt(0);h=Math.imul(h,16777619)}return h>>>0}
function mulberry(a){return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
/* ---------- book covers: made from Kyrgyz art (boz üy, tunduk, kochkor müyüz, shyrdak felt, runes, mountains, lake,
   eagle, komuz) on felt grain, in muted earth dyes like the intro. The title picks the layout; the mood picks the dyes.
   Drawn in a 120 x 170 box. ---------- */
const MOODS={calm:[['#33504F','#6E8682','#E6DCC8','#B39563','#141A19'],['#3E5446','#7E9081','#E8DFCB','#B08A5A','#151C17']],
  joyful:[['#94573A','#C49A63','#EFE4CE','#5E6E54','#24170F'],['#9C6A3A','#CFAA6E','#F0E6D0','#7A4A3A','#22160D']],
  sad:[['#4A4558','#857E92','#E2DCD6','#A3877D','#18161D'],['#45505E','#808C99','#E1E2DF','#A08A72','#161A20']],
  epic:[['#5C2C24','#A3824C','#E7DAC2','#2A201B','#0F0C0A'],['#3A2A24','#9A4A36','#E4D6BC','#A3824C','#0E0B09']],
  folk:[['#7A3D2C','#BF975A','#ECE1CB','#45594E','#1E1511'],['#45594E','#93503A','#EAE0CB','#BF975A','#141B17']]};
/* mood: a kuu is Folk; otherwise minor or major (the third above the last note) and slow or fast (90 bpm) */
function moodOf(it){const src=it.src||it,by=String(it.by||src.artist||src.by||'')+' '+String(it.title||'');
  if(/\bku+u?s?\b|күү/i.test(by))return 'folk';
  const n=it.n||(src.mel&&src.mel.map(x=>[x.p!=null?x.p:x[0]]))||[],ps=n.map(x=>x[0]).filter(p=>typeof p==='number');
  const fast=Number(src.tempo||90)>=100;if(!ps.length)return fast?'joyful':'calm';
  const t=ps[ps.length-1],pc=p=>((p-t)%12+12)%12;let m3=0,M3=0;ps.forEach(p=>{const k=pc(p);if(k===3)m3++;else if(k===4)M3++});
  return m3>M3?(fast?'epic':'sad'):(fast?'joyful':'calm')}
const CE={
 grain:(id,o)=>`<filter id="f${id}"><feTurbulence type="fractalNoise" baseFrequency="${o}" numOctaves="3" seed="${hashStr(id)%97}"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 .34 0"/><feComposite in2="SourceGraphic" operator="in"/></filter><rect width="120" height="170" filter="url(#f${id})"/><radialGradient id="v${id}" cx=".5" cy=".45" r=".75"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".45"/></radialGradient><rect width="120" height="170" fill="url(#v${id})"/>`,
 sky:(c,id)=>`<linearGradient id="s${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c[1]}"/><stop offset="1" stop-color="${c[2]}"/></linearGradient><rect width="120" height="170" fill="url(#s${id})"/>`,
 night:(c,id,r)=>`<linearGradient id="n${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c[4]}"/><stop offset="1" stop-color="${c[0]}"/></linearGradient><rect width="120" height="170" fill="url(#n${id})"/>`+Array.from({length:20},()=>`<circle cx="${(r()*120).toFixed(1)}" cy="${(r()*80).toFixed(1)}" r="${(r()*.8+.3).toFixed(1)}" fill="${c[2]}" opacity="${(r()*.5+.2).toFixed(2)}"/>`).join(''),
 rays:(c,x,y,r)=>{let s=`<rect width="120" height="170" fill="${c[4]}"/>`;for(let k=0;k<26;k++){const a=k/26*Math.PI*2+r()*.08;s+=`<line x1="${x}" y1="${y}" x2="${(x+Math.cos(a)*190).toFixed(1)}" y2="${(y+Math.sin(a)*190).toFixed(1)}" stroke="${k%3?c[0]:c[1]}" stroke-width="${(1.2+r()*1.4).toFixed(1)}" opacity=".7"/>`}return s},
 sun:(c,x,y,R)=>`<circle cx="${x}" cy="${y}" r="${R}" fill="${c[3]}" opacity=".9"/>`,
 tunduk:(c,x,y,R,col,fill)=>`<g fill="none" stroke="${col}" stroke-width="${R/7}">${fill?`<circle cx="${x}" cy="${y}" r="${R}" fill="${fill}"/>`:''}<circle cx="${x}" cy="${y}" r="${R}"/>${[-.45,0,.45].map(k=>`<path d="M${x+k*R*1.6} ${y-R*.95}Q${x+k*R*.8} ${y} ${x+k*R*1.6} ${y+R*.95}"/><path d="M${x-R*.95} ${y+k*R*1.6}Q${x} ${y+k*R*.8} ${x+R*.95} ${y+k*R*1.6}"/>`).join('')}</g>`,
 mountains:(c,r,base,col,snow)=>{let s='';for(let L=0;L<2;L++){let d=`M-5 ${base}`,x=-5;const h=L?18:34;while(x<125){const w=14+r()*22,pk=base-h-r()*h;d+=`L${(x+w/2).toFixed(1)} ${pk.toFixed(1)}L${(x+w).toFixed(1)} ${(base-r()*8).toFixed(1)}`;if(snow&&!L)s+=`<path d="M${(x+w/2-4).toFixed(1)} ${(pk+6).toFixed(1)}L${(x+w/2).toFixed(1)} ${pk.toFixed(1)}L${(x+w/2+4).toFixed(1)} ${(pk+6).toFixed(1)}Z" fill="${c[2]}" opacity=".75"/>`;x+=w}s=`<path d="${d}L125 170L-5 170Z" fill="${col[L]}" opacity="${L?1:.8}"/>`+s;base+=14}return s},
 lake:(c,y)=>`<rect y="${y}" width="120" height="${170-y}" fill="${c[1]}" opacity=".75"/>`+[0,1,2,3].map(k=>`<line x1="${20+k*17}" y1="${y+6+k*5}" x2="${44+k*17}" y2="${y+6+k*5}" stroke="${c[2]}" stroke-width="1" opacity=".45"/>`).join(''),
 yurt:(c,x,y,s)=>`<g transform="translate(${x} ${y}) scale(${s})"><path d="M-24 0V-14Q0 -34 24 -14V0Z" fill="${c[2]}"/><path d="M-24 -14Q0 -34 24 -14" fill="none" stroke="${c[4]}" stroke-width="1.5"/><rect x="-24" y="-12" width="48" height="4" fill="${c[0]}"/><path d="M-21 -11h42" stroke="${c[3]}" stroke-width="1" stroke-dasharray="3 2"/><rect x="-5" y="-9" width="10" height="9" fill="${c[0]}"/><circle cx="0" cy="-30" r="3.2" fill="none" stroke="${c[4]}" stroke-width="1.2"/></g>`,
 horn:(c,x,y,s,col)=>`<g transform="translate(${x} ${y}) scale(${s})" fill="none" stroke="${col}" stroke-width="2.6" stroke-linecap="round"><path d="M0 8V-2C0-10-8-14-13-9S-14 2-8 1-4-5-8-6"/><path d="M0-2C0-10 8-14 13-9S14 2 8 1 4-5 8-6"/><path d="M0 8C0 14-6 17-10 14M0 8C0 14 6 17 10 14"/></g>`,
 hornBand:(c,y,col,bg)=>`<rect y="${y-9}" width="120" height="18" fill="${bg}"/>`+[0,1,2,3,4].map(k=>CE.horn(c,12+k*24,y,.62,col)).join(''),
 shyrdak:c=>{let s=`<rect width="120" height="170" fill="${c[0]}"/>`;for(let j=0;j<5;j++)for(let i=0;i<3;i++){const x=20+i*40,y=18+j*34,col=(i+j)%2?c[3]:c[2];s+=`<g transform="translate(${x} ${y})"><path d="M0-15L15 0 0 15-15 0Z" fill="${col}" opacity=".85"/>${CE.horn(c,0,0,.75,(i+j)%2?c[4]:c[0])}</g>`}return s},
 runes:(c,y,col,r)=>{const G=['M0 0V10M0 0L5 5','M0 0L5 10L10 0','M0 0V10M0 5H6','M0 10L5 0L10 10M2 6H8','M0 0H8V10','M0 0L8 5L0 10','M4 0V10M0 3L8 7','M0 0Q8 5 0 10'];let s='';for(let k=0;k<7;k++)s+=`<path d="${G[Math.floor(r()*G.length)]}" transform="translate(${10+k*15} ${y}) scale(.9)" fill="none" stroke="${col}" stroke-width="1.6" stroke-linecap="round" opacity=".85"/>`;return s},
 eagle:(c,x,y,s,col)=>`<path transform="translate(${x} ${y}) scale(${s})" d="M0 0C-6-4-14-6-22-4C-15-2-9 1-5 4L-2 3 0 8 2 3 5 4C9 1 15-2 22-4C14-6 6-4 0 0Z" fill="${col}"/>`,
 komuz:(c,x,y,s,col)=>`<g transform="translate(${x} ${y}) rotate(35) scale(${s})" fill="${col}"><rect x="-1.2" y="-30" width="2.4" height="26" rx="1"/><path d="M0-6C3-6 7-1 7 5 7 10 4 13 0 13S-7 10-7 5C-7-1-3-6 0-6Z"/></g>`,
 frame:(c,col)=>`<rect x="5" y="5" width="110" height="160" fill="none" stroke="${col}" stroke-width="1" opacity=".8"/><rect x="8" y="8" width="104" height="154" fill="none" stroke="${col}" stroke-width=".5" stroke-dasharray="2 2" opacity=".7"/>`};
const coverPlate=(t,a,c,y,dark)=>{const fs=t.length>12?10:12,T=escH(t.length>22?t.slice(0,21)+'…':t);return `<rect x="12" y="${y}" width="96" height="34" rx="2" fill="${dark?c[4]:c[2]}" opacity=".9"/><text x="60" y="${y+15}" text-anchor="middle" font-family="Georgia,serif" font-size="${fs}" font-weight="600" fill="${dark?c[2]:c[4]}"${t.length>16?' textLength="90" lengthAdjust="spacingAndGlyphs"':''}>${T}</text><text x="60" y="${y+27}" text-anchor="middle" font-family="sans-serif" font-size="6.5" letter-spacing=".8" fill="${dark?c[1]:c[0]}">${escH(String(a||'').toUpperCase().slice(0,26))}</text>`};
const COVER_LAY=[
 (c,r,id,t,a)=>CE.sky(c,id)+(r()<.5?CE.sun(c,85,40,13):CE.tunduk(c,85,40,13,c[3]))+CE.mountains(c,r,112,[c[0],c[4]],1)+CE.yurt(c,38+r()*30,132,.8+r()*.3)+CE.hornBand(c,158,c[3],c[4])+CE.grain(id,.9)+coverPlate(t,a,c,14,1),
 (c,r,id,t,a)=>`<rect width="120" height="170" fill="${c[0]}"/>`+CE.frame(c,c[3])+CE.horn(c,60,70,2.6,c[3])+CE.tunduk(c,60,70,8,c[2])+CE.runes(c,112,c[2],r)+CE.grain(id,1.1)+coverPlate(t,a,c,126,0),
 (c,r,id,t,a)=>CE.night(c,id,r)+`<circle cx="${30+r()*60}" cy="34" r="10" fill="${c[2]}" opacity=".8"/>`+CE.eagle(c,70,72,1.2,c[3])+CE.mountains(c,r,118,[c[4],'#0B0908'],1)+CE.lake(c,146)+CE.grain(id,.8)+coverPlate(t,a,c,92,1),
 (c,r,id,t,a)=>CE.shyrdak(c)+CE.grain(id,1.3)+coverPlate(t,a,c,68,0),
 (c,r,id,t,a)=>CE.rays(c,60,56,r)+CE.tunduk(c,60,56,24,c[4],c[2])+CE.runes(c,100,c[2],r)+CE.hornBand(c,156,c[1],c[4])+CE.grain(id,.95)+coverPlate(t,a,c,112,0),
 (c,r,id,t,a)=>CE.sky(c,id)+CE.tunduk(c,60,62,34,c[0])+CE.komuz(c,60,78,1.6,c[4])+CE.runes(c,126,c[4],r)+CE.hornBand(c,150,c[2],c[0])+CE.grain(id,.9)+coverPlate(t,a,c,12,1),
 (c,r,id,t,a)=>`<rect width="120" height="170" fill="${c[2]}"/>`+CE.mountains(c,r,70,[c[1],c[0]],0)+CE.lake(c,86)+CE.yurt(c,30,86,.55)+CE.yurt(c,52,88,.45)+CE.eagle(c,88,30,.8,c[4])+CE.grain(id,1)+coverPlate(t,a,c,124,1)];
/* the inside of an <svg viewBox="0 0 120 170">; pid keeps the ids apart when several covers share a page */
function coverArt(item,pid){const t=String(item.title||'Untitled'),r=mulberry(hashStr(t)),P=MOODS[moodOf(item)],c=P[Math.floor(r()*P.length)];
  return COVER_LAY[Math.floor(r()*COVER_LAY.length)](c,r,pid,t,item.by||item.artist||'')+'<rect width="4" height="170" fill="#000" opacity=".22"/>'}
const RM=matchMedia('(prefers-reduced-motion: reduce)');
const FIT={};
function itemFit(it){
  const key=it.key+'|'+((it.src&&it.src.updated)||'')+'|'+tuningKey(tuning);if(FIT[key])return FIT[key];
  let res={ok:false};
  if(it.n&&it.n.length){const sg={title:it.title,n:it.n.map(x=>[x[0],x[1]])};let f=fitSong(sg,tuning,{keepKey:it.kind==='saved'||it.kind==='shared'||!!(it.src&&it.src.keep)});
    let high=false;if(!f){MELW=9;f=fitSong(sg,tuning,{keepKey:!!(it.src&&it.src.keep)});MELW=6;high=!!f}
    if(f){const ms=it.n.map(x=>x[0]+f.sh),R=reachOf(tuning);res={ok:true,high,moves:moves(f.r),folded:f.folded||0,lo:Math.min(...ms),hi:Math.max(...ms),R,notes:it.n.length}}}
  return FIT[key]=res;
}

/* ---------- library: shelves, the list of your songs, first-visit picks, the shared (built-in) melodies ----------
   Shelves (KLib, at most 3) live in localStorage komuz-shelves, or in the claude.ai artifact in the account collection
   as the doc 'shelves' ({list, updated}). Each song keeps its ease ({score, version}) so lists don't refit it. */
const LIB_PAGE=50,COV_MAX=24,EASE_NAME={easy:'Easy',medium:'Medium',hard:'Hard'};
const DOTS='<svg class="ic" viewBox="0 0 256 256" aria-hidden="true"><circle cx="60" cy="128" r="14"/><circle cx="128" cy="128" r="14"/><circle cx="196" cy="128" r="14"/></svg>';
const LB={tab:'mine',q:'',shelfId:'',tune:'',level:'',sort:'recent',limit:LIB_PAGE,ren:null};
/* the shared library on screen: rows = search results so far (20 a page), key = the query they answer; rec = the
   first-visit picks from the cloud; updates = ids of favourite copies whose original is newer */
const SH_PAGE=20,SH={key:null,rows:[],more:false,busy:false,err:'',seq:0,tune:'',level:'',rec:null,recAt:0,recBusy:false,updates:new Set(),favAt:0};
const cloudOn=()=>!!cloudCfg;
/* your library: your songs and, signed in, the copies you saved from the shared library */
const myAll=()=>acctFavs.length?[...songs,...acctFavs]:songs;
const isFav=sg=>acctFavs.includes(sg);
const favOf=id=>acctFavs.find(x=>x.fromId===id);
let shelves=null;
const shelfList=()=>(shelves||[]).slice().sort((a,b)=>(a.order||0)-(b.order||0));
const shelfSongs=(s,byId)=>s.songIds.map(id=>byId.get(id)).filter(Boolean).reverse();
/* local songs get an id once, so shelves can point at them */
function ensureIds(list){let ch=false;list.forEach((s,i)=>{if(s&&!s.id){s.id='s'+Date.now().toString(36)+i.toString(36);ch=true}});return ch}
/* stored: the shelves found in storage (null: none yet). True when new shelves were made (the caller saves them):
   a new library gets one shelf, "My songs", holding the songs saved so far */
/* stored shelves, cleaned: bad entries dropped, ids unique, at most 3, orders 0..n-1; null when nothing usable is left */
function shelvesValid(list){if(!Array.isArray(list))return null;const seen=new Set(),out=[];
  list.forEach(s=>{if(!s||typeof s.id!=='string'||!s.id||seen.has(s.id))return;seen.add(s.id);
    out.push({id:s.id,name:String(typeof s.name==='string'&&s.name.trim()?s.name:'Shelf').slice(0,40),order:Number(s.order)||0,songIds:[...new Set((Array.isArray(s.songIds)?s.songIds:[]).filter(x=>typeof x==='string'&&x))]})});
  return out.length?out.sort((a,b)=>a.order-b.order).slice(0,KLib.MAX_SHELVES).map((s,i)=>({...s,order:i})):null}
function shelvesInit(list,stored){const ok=shelvesValid(stored);
  if(ok){shelves=ok;return false}
  shelves=KLib.newShelves();shelves[0].songIds=list.filter(s=>s.id).map(s=>s.id);return true}
/* the account's shelves doc as last seen (null: none yet) and the 'updated' ours are based on */
let shelvesRemote=null,shelvesAt=0;
/* a newer doc than ours was written elsewhere: keep our layout, add the songs it has on the same shelves */
function shelvesUnion(ours,theirs){const t=new Map((theirs||[]).map(s=>[s.id,s]));
  return ours.map(s=>{const o=t.get(s.id);return o?{...s,songIds:[...new Set([...s.songIds,...o.songIds])]}:s})}
async function shelvesSave(){
  // ids of songs that are gone are dropped (once the song list has loaded)
  if(!store||songsDocs){const have=new Set([...songs,...acctFavs].map(x=>x.id));shelves=shelves.map(s=>({...s,songIds:s.songIds.filter(id=>have.has(id))}))}
  if(acct){const old=shelfList();shelves=KCloud.rekeyShelves(shelves);shelfIdMap=new Map(old.map((s,i)=>[s.id,shelves[i]?shelves[i].id:s.id]));acct.shelves.put(shelves).catch(()=>{});return}
  if(!store){lsSet('komuz-shelves',shelves);return}
  try{
    const ref=store.doc('shelves');
    if(typeof ref.get==='function'){try{const d=await ref.get(),v=d&&(typeof d.data==='function'?d.data():d);const l=v&&shelvesValid(v.list);if(l)shelvesRemote={list:l,updated:v.updated||0}}catch(e){}}
    if(shelvesRemote&&shelvesRemote.updated>shelvesAt)shelves=shelvesUnion(shelves,shelvesRemote.list);
    const now=Date.now();shelvesAt=now;shelvesRemote={list:shelves,updated:now};
    await ref.set({list:shelves,updated:now});
  }catch(e){$('libNote').textContent='Could not save your shelves. Try again.'}}
function shelvesSet(next){shelves=next;shelvesSave();renderSongs()}
/* a new song goes onto the first shelf (unless it is on one already) */
function shelfAddNew(id){if(!id||!shelves||shelves.some(s=>s.songIds.includes(id)))return;const f=shelfList()[0];if(!f)return;
  shelves=shelves.map(s=>s.id===f.id?{...s,songIds:[...s.songIds,id]}:s);shelvesSave()}
/* ease: stored with the song; worked out once for songs saved before it existed, then written back */
const easeOk=sg=>sg&&sg.ease&&typeof sg.ease.score==='number'&&sg.ease.version===KLib.EASE_VERSION;
function easeCalc(sg){try{const r=KLib.ease(sg,KCore);return {score:r.score,version:r.version}}catch(e){return {score:9.9,version:KLib.EASE_VERSION}}}
const easeDirty=new Set();let easeT=0;
function easeFor(sg){if(easeOk(sg))return sg.ease;sg.ease=easeCalc(sg);easeDirty.add(sg);clearTimeout(easeT);easeT=setTimeout(easeFlush,800);return sg.ease}
function easeFlush(){const list=[...easeDirty].filter(sg=>songs.includes(sg));easeDirty.clear();if(!list.length)return;
  if(acct)list.forEach(cloudPut);
  else if(store)list.forEach(sg=>{if(sg.id)try{Promise.resolve(store.doc(sg.id).set(songDocMerge(sg,{}))).catch(()=>{})}catch(e){}});
  else lsSet('komuz-songs',songs)}
const stripCache=new WeakMap();
/* the first notes of a song as komuz tab (3 strings, finger numbers in the finger colours), drawn when the card shows */
const tprevCache=new WeakMap();let tprevQ=[],tprevT=0;
function tprevQueue(el,sg,t){tprevQ.push([el,sg,t]);if(!tprevT)tprevT=setTimeout(tprevRun,30)}
function tprevRun(){tprevT=0;const t0=performance.now();
  while(tprevQ.length&&performance.now()-t0<12){const [el,sg,t]=tprevQ.shift();if(el&&el.isConnected)el.innerHTML=tprevSvg(sg,t)}
  if(tprevQ.length)tprevT=setTimeout(tprevRun,16)}
function tprevSvg(sg,t){
  let map=tprevCache.get(sg);
  if(!map){map={pts:[],max:0,lo:14,hi:0};try{const tu=normT(t||sg.tuning)||tuning,tt=normT(sg.tabTuning||sg.tuning);let all=null;
    if(sg.tab&&tt&&tuningKey(tt)===tuningKey(tu))all=parseTab(sg.tab).toks;
    else{const f=fitSong({mel:melUnpack(sg.mel)||melOf(sg.n||[])},tu,{partial:true,fast:true});if(f)all=f.r.toks}
    if(all){
      const cnt=new Map();
      all.forEach(x=>{if(!isNote(x))return;
        [x,...(x.extra||[])].forEach(a=>{const off=a.f===0?0:Math.max(1,Math.min(14,(x.w||2)+a.f-1)),k=a.s+':'+off;
          cnt.set(k,(cnt.get(k)||0)+1);if(off>0){if(off<map.lo)map.lo=off;if(off>map.hi)map.hi=off}});
      });
      cnt.forEach((n,k)=>{const [s,off]=k.split(':').map(Number);map.pts.push({s,off,n});if(n>map.max)map.max=n});
    }}catch(e){}
    tprevCache.set(sg,map)}
  if(!map.pts.length)return '';
  const W=216,H=38,padL=8,padR=6,cw=(W-padL-padR)/15,y=s=>9+(s-1)*10,xOf=off=>padL+(off+0.5)*cw;
  let h=`<svg class="tprev fheat" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true">`;
  h+=`<rect x="0" y="0" width="${W}" height="${H}" rx="7" fill="#231914"/>`;
  // Nut line + subtle fret bars
  h+=`<rect x="${padL+cw-0.8}" y="3" width="1.6" height="${H-6}" fill="#C9B496" opacity=".65"/>`;
  for(let f=1;f<=14;f++){const fx=padL+(f+1)*cw;h+=`<line x1="${fx.toFixed(1)}" y1="4" x2="${fx.toFixed(1)}" y2="${H-4}" stroke="#8A6238" stroke-opacity=".28" stroke-width="0.8"/>`}
  // Highlight active fret span
  if(map.lo<=map.hi){
    const sx=padL+map.lo*cw,sw=(map.hi-map.lo+1)*cw;
    h+=`<rect x="${sx.toFixed(1)}" y="3" width="${sw.toFixed(1)}" height="${H-6}" rx="3" fill="#D98A5F" opacity=".16"/>`;
  }
  // 3 strings
  for(let s=1;s<=3;s++)h+=`<line x1="${padL}" y1="${y(s)}" x2="${W-padR}" y2="${y(s)}" stroke="#C9B496" stroke-opacity=".35" stroke-width="${s===2?1.2:0.9}"/>`;
  // Neck reference dots
  [2,4,5,7,9,12].forEach(f=>{h+=`<circle cx="${xOf(f).toFixed(1)}" cy="${H-4.5}" r="1" fill="#C9B496" opacity=".45"/>`});
  // Heat dots (brighter & slightly larger where played more)
  map.pts.forEach(p=>{
    const ratio=map.max?p.n/map.max:1,op=(0.38+0.62*ratio).toFixed(2),r=(2.6+1.6*ratio).toFixed(1);
    h+=`<circle cx="${xOf(p.off).toFixed(1)}" cy="${y(p.s)}" r="${r}" fill="${p.off===0?'#EFE4CE':'#E58A54'}" opacity="${op}"/>`;
  });
  return h+'</svg>'}
function stripOf(sg,t){if(stripCache.has(sg))return stripCache.get(sg);let r=null;try{r=KLib.strip(sg,t||sg.tuning,KCore)}catch(e){}stripCache.set(sg,r);return r}
/* the mini neck: 15 columns from the lowest open string, light columns where the neck has its marks, the song's range shaded */
const STRIP_MARKS=[2,4,5,7,9,13];
function neckStrip(r){const C=15,cw=8,W=C*cw,H=20;
  let h=`<svg class="nstrip" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true"><rect width="${W}" height="${H}" rx="4" fill="var(--wood)"/>`;
  STRIP_MARKS.forEach(c=>{h+=`<rect x="${c*cw}" width="${cw}" height="${H}" fill="#fff" opacity=".7"/>`});
  if(r){const lo=Math.max(0,Math.min(C-1,r.lo)),hi=Math.max(lo,Math.min(C-1,r.hi));h+=`<rect x="${lo*cw+1}" y="7" width="${(hi-lo+1)*cw-2}" height="6" rx="3" fill="var(--ink)"/>`}
  return h+'</svg>'}
/* the built-in melodies as library songs, ranked by the full komuz-tuning-lab brain (original octave first, fewest jumps) */
let libEase={key:'',list:null};
function libSongs(){const k=tuningKey(tuning);if(libEase.key===k&&libEase.list)return libEase.list;
  const list=LIB.map((x,i)=>{const sg={title:x.title,by:x.by,mel:melOf(x.n),tuning:x.tuning||null,updated:LIB.length-i};let e;
    try{e=KLib.ease(sg,KCore)}catch(err){e={score:9.9,level:'hard',tuning:null}}
    sg.ease={score:e.score,version:KLib.EASE_VERSION};if(e.tuning)sg.tuning=e.tuning;return {sg,src:x,i,e}});
  libEase={key:k,list};return list}
function savedItem(sg){const tt=normT(sg.tabTuning||sg.tuning);let n=[];try{n=tabPitches(parseTab(sg.tab||'').toks,tt).map(p=>[p.m,p.d])}catch(e){}
  return {kind:'saved',key:'s:'+(sg.id||sg.title),title:sg.title||'Untitled',by:sg.artist||sg.by||('Saved · '+tuningName(normT(sg.tuning))),desc:sg.desc||(sg.chords?'Your saved song. Chords: '+sg.chords+'.':'Your saved song.'),n,src:sg}}
const libItem=x=>({kind:'lib',key:'lib'+x.i,title:x.src.title,by:x.src.by,desc:x.src.desc,n:x.src.n,src:x.src});
/* someone else's song (a shared-library result or your copy of one): opens like a saved song, but Write starts a new song from it */
function sharedItem(h){const it=savedItem(h.song);return {...it,kind:'shared',key:'sh:'+h.id,by:[h.artist,h.uploaderName?'Shared by '+h.uploaderName:null].filter(Boolean).join(' · ')||it.by,desc:h.song.desc||'From the shared library.'}}
function favItem(x){const it=savedItem(x);return {...it,kind:'shared',key:'fav:'+x.id,by:[x.artist||x.by,x.fromName?'from '+x.fromName:null].filter(Boolean).join(' · ')||it.by,desc:x.desc||'A copy you saved from the shared library.'}}
const myItem=sg=>isFav(sg)?favItem(sg):savedItem(sg);
/* ⋯ menus: one floating menu, placed under the button that opened it */
let menuFrom=null;
function menuClose(focus){const m=$('libMenu');if(!m||m.hidden)return;m.hidden=true;m.innerHTML='';
  if(menuFrom){menuFrom.setAttribute('aria-expanded','false');if(focus&&menuFrom.isConnected)menuFrom.focus({preventScroll:true})}menuFrom=null}
function menuOpen(from,build,swap){const m=$('libMenu');if(!swap&&menuFrom===from&&!m.hidden){menuClose();return}menuClose();menuFrom=from;from.setAttribute('aria-expanded','true');build(m);m.hidden=false;
  const r=from.getBoundingClientRect(),w=m.offsetWidth,h=m.offsetHeight;
  const x=Math.max(16,Math.min(r.right-w,innerWidth-w-16));let y=r.bottom+4;if(y+h>innerHeight-16)y=Math.max(16,r.top-h-4);
  m.style.left=x+'px';m.style.top=y+'px';const f=menuItems()[0];if(f)f.focus({preventScroll:true})}
const menuItems=()=>[...$('libMenu').querySelectorAll('[role^="menuitem"]:not(:disabled)')];
$('libMenu').addEventListener('keydown',e=>{const it=menuItems();if(!it.length)return;const i=it.indexOf(document.activeElement);let j=null;
  if(e.key==='ArrowDown')j=(i+1)%it.length;else if(e.key==='ArrowUp')j=(i-1+it.length)%it.length;else if(e.key==='Home')j=0;else if(e.key==='End')j=it.length-1;else if(e.key==='Tab'){menuClose();return}
  if(j!=null){e.preventDefault();it[j].focus()}});
$('libMenu').addEventListener('focusout',()=>setTimeout(()=>{const m=$('libMenu'),a=document.activeElement;if(!m.hidden&&!m.contains(a)&&a!==menuFrom&&!m.matches(':hover'))menuClose()},0));
function menuItem(m,t,fn,o={}){const b=document.createElement('button');b.type='button';b.setAttribute('role','menuitem');b.textContent=t;
  if(o.danger)b.className='danger';if(o.disabled)b.disabled=true;b.onclick=e=>{e.stopPropagation();fn(b)};m.appendChild(b);return b}
const menuRule=m=>m.appendChild(document.createElement('hr'));
/* delete buttons ask once: the first tap arms them */
const armed=(b,label,fn)=>{if(b.dataset.armed){fn();return}b.dataset.armed=1;b.textContent=label};
addEventListener('click',e=>{if(!e.target.closest('#libMenu'))menuClose()});
addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('libMenu').hidden){e.preventDefault();menuClose(true)}});
addEventListener('resize',()=>menuClose());
addEventListener('scroll',()=>menuClose(),{passive:true});
function songMenu(sg,btn){menuOpen(btn,m=>{
  menuItem(m,'Add to shelf…',()=>shelfPick(sg,btn,true));
  if(acct){const on=sg.visibility==='shared';menuItem(m,on?'Stop sharing':'Share to the library…',()=>{menuClose();if(on)publishSet(sg,false);else publishOpen(sg,btn)})}
  menuItem(m,'Details',()=>{menuClose();openDetail(savedItem(sg),btn.closest('.lr'))});
  menuItem(m,'Fix in Write',()=>{menuClose();openInWrite({kind:'saved',src:sg})});
  menuRule(m);
  menuItem(m,'Delete',b=>armed(b,'Delete this song?',()=>{menuClose();removeSong(sg)}),{danger:true})})}
function libMenu(x,btn){menuOpen(btn,m=>{
  menuItem(m,'Open',()=>{menuClose();openBuiltin(x)});
  menuItem(m,'Details',()=>{menuClose();openDetail(libItem(x),btn.closest('.lr'))});
  menuItem(m,'Fix in Write',()=>{menuClose();openInWrite({kind:'lib',src:x.src})})})}
function shelfPick(sg,btn,swap,head){menuOpen(btn,m=>{const h=document.createElement('div');h.className='mh';h.textContent=head||'Shelves for “'+(sg.title||'Untitled')+'”';m.appendChild(h);
  shelfList().forEach(s=>{const b=document.createElement('button');b.type='button';b.className='mchk';b.setAttribute('role','menuitemcheckbox');
    b.setAttribute('aria-checked',s.songIds.includes(sg.id));b.innerHTML='<i aria-hidden="true"></i><span></span>';b.lastChild.textContent=s.name;
    b.onclick=e=>{e.stopPropagation();const on=b.getAttribute('aria-checked')!=='true';b.setAttribute('aria-checked',on);
      const ids=shelfList().filter(x=>x.id===s.id?on:x.songIds.includes(sg.id)).map(x=>x.id);shelves=KLib.setSongShelves(shelves,sg.id,ids);shelvesSave();renderShelves()};
    m.appendChild(b)})},swap)}
function shelfMenu(s,i,n,btn){menuOpen(btn,m=>{
  menuItem(m,'Rename',()=>{menuClose();shelfRename(s.id)});
  menuItem(m,'Move up',()=>{menuClose();shelvesSet(KLib.moveShelf(shelves,s.id,i-1))},{disabled:i===0});
  menuItem(m,'Move down',()=>{menuClose();shelvesSet(KLib.moveShelf(shelves,s.id,i+1))},{disabled:i===n-1});
  menuRule(m);
  menuItem(m,'Delete shelf',b=>armed(b,'Delete? Its songs stay in your library',()=>{menuClose();shelvesSet(KLib.deleteShelf(shelves,s.id))}),{danger:true,disabled:n<=1})})}
/* rename in place: the shelf name turns into a field (it survives a redraw while you type) */
function shelfRename(id){LB.ren={id,value:null};renderShelves()}
function shelfRenameField(sec,s){const h=sec.querySelector('h2'),inp=document.createElement('input');inp.type='text';inp.className='shelf-name';inp.maxLength=40;
  inp.value=LB.ren.value!=null?LB.ren.value:s.name;inp.setAttribute('aria-label','Shelf name');h.replaceWith(inp);inp.focus({preventScroll:true});if(LB.ren.value==null)inp.select();
  const fin=ok=>{if(!inp.isConnected||!LB.ren)return;LB.ren=null;if(ok&&inp.value.trim()&&inp.value.trim()!==s.name)shelvesSet(KLib.renameShelf(shelves,s.id,inp.value));else renderShelves()};
  inp.oninput=()=>{if(LB.ren)LB.ren.value=inp.value};
  inp.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();fin(true)}else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();fin(false)}};
  inp.onblur=()=>fin(true)}
$('shelfNew').onclick=()=>{if(!shelves||shelves.length>=KLib.MAX_SHELVES)return;const next=KLib.addShelf(shelves,'Shelf '+(shelves.length+1));
  const nw=next.find(x=>!shelves.some(y=>y.id===x.id));shelves=next;shelvesSave();if(nw)LB.ren={id:acct&&shelfIdMap.get(nw.id)||nw.id,value:null};renderSongs()};
/* one row of a list: title, artist or source and tuning, the mini neck and the level; ⋯ for the rest */
function libRow(o){const r=document.createElement('div');r.className='lr';r.setAttribute('role','listitem');
  const b=document.createElement('button');b.type='button';b.className='lr-open';
  b.innerHTML=`<span class="lr-t"><b></b><span></span></span><span class="lr-x">${o.song?'<span class="lr-prev"></span>':neckStrip(o.strip)}<span class="lv">${o.level?EASE_NAME[o.level]:''}</span></span>`;
  if(o.song)tprevQueue(b.querySelector('.lr-prev'),o.song,o.tun);
  const ttl=b.querySelector('b');ttl.textContent=o.title;b.querySelector('.lr-t span').textContent=o.meta;b.onclick=o.open;r.appendChild(b);
  const m=document.createElement('button');m.type='button';m.className='lr-m';m.innerHTML=DOTS;m.setAttribute('aria-label','More: '+o.title);
  m.setAttribute('aria-haspopup','menu');m.setAttribute('aria-expanded','false');m.onclick=e=>{e.stopPropagation();o.menu(m)};
  if(o.by){const y=document.createElement('span');y.className='lr-by';const n=document.createElement('span');n.textContent=o.by.name;y.append(avatarEl(o.by.name,o.by.avatar,16),n);b.querySelector('.lr-t').appendChild(y)}
  if(o.tag){const hd=document.createElement('span');hd.className='lr-h';const t=document.createElement('span');t.className='lr-tag';t.textContent=o.tag;b.querySelector('b').replaceWith(hd);hd.append(ttl,t)}
  if(o.act){const a=document.createElement('button');a.type='button';a.className='lr-tag';a.textContent=o.act.t;a.onclick=e=>{e.stopPropagation();o.act.fn(a)};r.appendChild(a)}
  if(o.fav){const h=document.createElement('button');h.type='button';h.className='lr-m lr-fav';h.setAttribute('aria-haspopup','menu');h.setAttribute('aria-expanded','false');heartSet(h,o.fav.on,o.title);
    h.onclick=e=>{e.stopPropagation();o.fav.fn(h)};r.appendChild(h)}
  r.appendChild(m);
  return r}
