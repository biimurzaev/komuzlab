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
  let toks=tprevCache.get(sg);
  if(!toks){toks=[];try{const tu=normT(t||sg.tuning)||tuning,mel=(melUnpack(sg.mel)||melOf(sg.n||[])).slice(0,9);
    const f=fitSong({mel},tu,{partial:true});if(f)toks=f.r.toks.filter(x=>isNote(x)).slice(0,9).map(x=>({s:x.s,f:x.f}))}catch(e){}
    tprevCache.set(sg,toks)}
  if(!toks.length)return '';
  const cw=22,W=12+toks.length*cw,H=40,y=k=>8+(k-1)*12,FC=['var(--f1)','var(--f2)','var(--f3)','var(--f4)'];
  let h='<svg class="tprev" viewBox="0 0 '+W+' '+H+'" width="'+W+'" height="'+H+'" aria-hidden="true">';
  for(let k=1;k<=3;k++)h+='<rect x="0" y="'+(y(k)-.5)+'" width="'+W+'" height="1" fill="var(--line-strong)"/>';
  toks.forEach((x,i)=>{const cx=12+i*cw+6,cy=y(x.s||1),open=!x.f;
    h+='<circle cx="'+cx+'" cy="'+cy+'" r="6" fill="'+(open?'var(--surface)':FC[(x.f-1)%4])+'" stroke="'+(open?'var(--ink)':'none')+'" stroke-width="1"/>'+
      '<text x="'+cx+'" y="'+(cy+3.4)+'" text-anchor="middle" font-size="9" font-weight="600" fill="'+(open?'var(--ink)':'#fff')+'" font-family="var(--mono)">'+(x.f||0)+'</text>'});
  return h+'</svg>'}
function stripOf(sg,t){if(stripCache.has(sg))return stripCache.get(sg);let r=null;try{r=KLib.strip(sg,t||sg.tuning,KCore)}catch(e){}stripCache.set(sg,r);return r}
/* the mini neck: 15 columns from the lowest open string, light columns where the neck has its marks, the song's range shaded */
const STRIP_MARKS=[2,4,5,7,9,13];
function neckStrip(r){const C=15,cw=8,W=C*cw,H=20;
  let h=`<svg class="nstrip" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true"><rect width="${W}" height="${H}" rx="4" fill="var(--wood)"/>`;
  STRIP_MARKS.forEach(c=>{h+=`<rect x="${c*cw}" width="${cw}" height="${H}" fill="#fff" opacity=".7"/>`});
  if(r){const lo=Math.max(0,Math.min(C-1,r.lo)),hi=Math.max(lo,Math.min(C-1,r.hi));h+=`<rect x="${lo*cw+1}" y="7" width="${(hi-lo+1)*cw-2}" height="6" rx="3" fill="var(--ink)"/>`}
  return h+'</svg>'}
/* the built-in melodies as library songs, ranked in the tuning (near yours) where each is easiest */
let libEase={key:'',list:null};
function libSongs(){const k=tuningKey(tuning);if(libEase.key===k&&libEase.list)return libEase.list;
  const tunings=[{...tuning},...KLib.COMMON_TUNINGS,...allTunings().filter(t=>dist(t,tuning)<=4)];
  const list=LIB.map((x,i)=>{const sg={title:x.title,by:x.by,mel:melOf(x.n),updated:LIB.length-i};let e;
    try{e=KLib.ease(sg,KCore,{tunings})}catch(err){e={score:9.9,level:'hard',tuning:null}}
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
  return libRow({title:h.title||'Untitled',meta:[h.artist,h.tuningName||(sg.tuning?tuningName(normT(sg.tuning)):null)].filter(Boolean).join(' · '),level:lv,strip:stripOf(sg),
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
function firstPicks(){const all=libSongs().filter(x=>x.e.tuning).sort((a,b)=>a.e.score-b.e.score),easy=all.filter(x=>x.e.level==='easy');
  return (easy.length>=3?easy:all).slice(0,5)}
let shelfSig='';
function renderShelves(){
  const el=$('shelfRows');if(!el||!shelves)return;
  const mine=myAll(),sig=JSON.stringify([shelves,mine.map(x=>[x.id,x.title,x.artist,x.by])]);if(sig===shelfSig&&!LB.ren&&el.children.length)return;shelfSig=sig;
  el.innerHTML='';const list=shelfList(),byId=new Map(mine.map(s=>[s.id,s]));
  list.forEach((s,si)=>{const ss=s.songIds.map(id=>byId.get(id)).filter(Boolean).reverse();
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
  bookRow(el,'Recent',mine.slice().sort((a,b)=>(b.updated||0)-(a.updated||0)).slice(0,COV_MAX).map(sg=>({it:myItem(sg)})));
  bookRow(el,'Easy to start',firstPicks().map(x=>({it:Object.assign(libItem(x),{_x:x})})));
  if(SB){const row=bookRow(el,'Komuz songbook',sbAll?sbRows():sbRows().slice(0,COV_MAX));
    if(row&&!sbAll&&SB.length>COV_MAX){const b=document.createElement('button');b.type='button';b.className='cov more';b.innerHTML='<span class="bk"><span>All '+SB.length+'</span></span><span class="ct">See the list</span>';
      b.onclick=()=>{sbAll=true;shelfSig='';renderShelves()};row.appendChild(b)}
    if(row&&sbAll)row.classList.add('covs-all')}
  else sbLoad();
  $('shelfNew').hidden=list.length>=KLib.MAX_SHELVES}
/* a row of books that is not one of your shelves (phones only, in CSS): opens the song page */
/* the komuz songbook (songbook.json next to the page): traditional küüs read from the scanned book, not yet checked by ear */
let SB=null,sbBusy=false,sbAll=false;
function sbLoad(){if(SB||sbBusy)return;sbBusy=true;fetch('songbook.json').then(r=>r.ok?r.json():null).then(d=>{SB=(d&&d.songs||[]).map(s=>({...s,rights:{kind:'traditional',source:'Komuz songbook, page '+s.bookPage}}))})
  .catch(()=>{SB=[]}).finally(()=>{sbBusy=false;shelfSig='';if(SB.length){renderShelves();if(LB.tab==='shared')renderShared()}})}
function sbItem(s){return {...savedItem(s),kind:'shared',key:'sb:'+s.id,by:'Komuz songbook · page '+s.bookPage,
  desc:'A traditional küü from the komuz songbook (page '+s.bookPage+'). KomuzLab read it from the scan and nobody has checked it by ear yet, so some notes may be off.'}}
function sbRows(){return (SB||[]).map(s=>({it:sbItem(s)}))}
function bookRow(el,name,rows){if(!rows.length)return;const sec=document.createElement('section');sec.className='shelf shelf-x';sec.setAttribute('aria-label',name);
  sec.innerHTML='<div class="shelf-hd"><h2></h2></div>';sec.querySelector('h2').textContent=name;const row=document.createElement('div');row.className='covs';
  rows.forEach(({it},i)=>{const b=document.createElement('button');b.type='button';b.className='cov';b.title=it.title||'Untitled';
    b.innerHTML=`<span class="bk"><svg viewBox="0 0 120 170" aria-hidden="true">${coverArt(it,'x'+hashStr(name)%999+'_'+i+'_')}</svg></span><span class="ct"></span>`;
    b.querySelector('.ct').textContent=it.title||'Untitled';b.onclick=()=>openDetail(it,b);row.appendChild(b)});
  sec.appendChild(row);el.appendChild(sec);return row}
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
  const ft=$('shTune'),sig=[...names].join('|');
  if(ft.dataset.sig!==sig){ft.dataset.sig=sig;ft.innerHTML='<option value="">All tunings</option>'+[...names].map(n=>`<option>${escH(n)}</option>`).join('')}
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
  if(LB.tab==='shared'){renderShared();return}
  const none=!myAll().length,first=none&&!LB.q;
  $('libFirst').hidden=!first;if(first)listInto($('firstList'),firstRows());
  // phones hide the Recommended list, so an empty library still shows the book rows (Easy to start, Komuz songbook)
  const rows=!none||PHONE.matches;
  $('shelfRows').hidden=!rows;$('shelfNew').hidden=none;$('libMine').querySelector('.lib-all').hidden=first;
  $('libMine').querySelector('.lib-filt').hidden=none;
  if(rows)renderShelves();renderAll()}
const PHONE=matchMedia('(max-width:767px)');
try{PHONE.addEventListener('change',()=>renderSongs())}catch(e){}
function libTab(t){LB.tab=t;menuClose();const mine=t==='mine';
  [['tabMine',mine],['tabShared',!mine]].forEach(([id,on])=>{const b=$(id);b.setAttribute('aria-selected',on);b.tabIndex=on?0:-1});
  $('libMine').hidden=!mine;$('libShared').hidden=mine;
  $('libQ').placeholder=!mine&&cloudOn()?'Search by title, artist, tuning or uploader':'Search by title, artist or source';
  renderSongs();if(mine)favCheck()}
$('tabMine').onclick=()=>libTab('mine');$('tabShared').onclick=()=>libTab('shared');
document.querySelector('.lib-tabs').addEventListener('keydown',e=>{if(e.key!=='ArrowLeft'&&e.key!=='ArrowRight')return;e.preventDefault();const t=LB.tab==='mine'?'shared':'mine';libTab(t);$(t==='mine'?'tabMine':'tabShared').focus()});
{let qT=0;$('libQ').addEventListener('input',()=>{clearTimeout(qT);qT=setTimeout(()=>{LB.q=$('libQ').value.trim();LB.limit=LIB_PAGE;renderSongs()},LB.tab==='shared'?250:150)})}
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
function homeRemember(it){lsSet('komuz-last',{kind:it.kind,title:it.title,by:it.by||'',src:it.src,tune:{...tuning}});homeRender()}
function homeRender(){const L=lsGet('komuz-last'),c=$('homeCont');if(!c)return;c.hidden=$('hmCont').hidden=!(L&&L.src);if(c.hidden)return;
  $('homeTtl').textContent=$('hmTtl').textContent=L.title||'Untitled song';
  const bits=[L.by&&!/^Saved · /.test(L.by)?L.by:null,L.tune?tuningName(L.tune):null];$('homeMeta').textContent=$('hmMeta').textContent=bits.filter(Boolean).join(' · ')}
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

