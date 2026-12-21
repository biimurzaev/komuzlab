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
let songMel=null,songOct=null,chordMode='melody',lastGood=null,lastGoodKey='',curOct=0,shownAsWritten=true,octMiss=false;
let songSecOct={}; // {section label: octaves}: a section moved by the player, saved with the song (secOct)
function renderOctRow(mel){const o=songOct??curOct;$('octVal').textContent=(o>0?'+':'')+o;$('octAuto').setAttribute('aria-pressed',songOct==null);
  const has=!!mel&&mel.some(x=>x[0].length>1);$('chordCtl').hidden=!has;$('chMel').setAttribute('aria-pressed',chordMode!=='together');$('chTog').setAttribute('aria-pressed',chordMode==='together')}
function ensureMel(){if(!songMel)songMel=KCore.melFromTab($('tabInput').value,tabTuning||tuning)}
$('octDown').onclick=()=>{ensureMel();songOct=(songOct??curOct)-1;renderTabs();saveDraft()};
$('octUp').onclick=()=>{ensureMel();songOct=(songOct??curOct)+1;renderTabs();saveDraft()};
$('octAuto').onclick=()=>{ensureMel();songOct=null;renderTabs();saveDraft()};
$('chMel').onclick=()=>{ensureMel();chordMode='melody';renderTabs();saveDraft()};
$('chTog').onclick=()=>{ensureMel();chordMode='together';renderTabs();saveDraft()};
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
  if(!miss.length){box.hidden=true;return}
  const n=miss.length,tn=tuningName(tuning),secs=[...new Set(miss.map(x=>x.sec))],named=secs.filter(x=>x!=null),are=n===1?'is':'are';
  let txt=secs.length===1&&secs[0]!=null?`${plural(n,'note')} in ${secs[0]} ${are} out of reach in ${tn}.`
    :`${plural(n,'note')} ${are} out of reach in ${tn}${named.length?': '+secs.map(x=>miss.filter(y=>y.sec===x).length+' in '+(x==null?'the opening':x)).join(', '):''}.`;
  $('missText').textContent=txt+' They show in red and play at their written pitch.';
  const opts=$('missOpts');opts.innerHTML='';
  const fewer=(o)=>{try{const r=KCore.fitMelody(mel,tuning,{chordMode,partial:true,fast:true,...o});return r.toks&&r.missing.length<n}catch(e){return false}};
  named.forEach(sec=>[-1,1].forEach(d=>{const so2={...songSecOct,[sec]:(songSecOct[sec]|0)+d};if(!so2[sec])delete so2[sec];
    if(Math.abs(so2[sec]|0)>2||!fewer({oct:fit.oct,secOct:so2}))return;
    const b=document.createElement('button');b.className='btn ghost small';b.textContent=sec+' an octave '+(d<0?'lower':'higher');
    b.onclick=()=>{ensureMel();if(songOct==null)songOct=fit.oct;songSecOct=so2;renderTabs();saveDraft()};opts.appendChild(b)}));
  if(!named.length||secs.includes(null))[-1,1].forEach(d=>{const k=fit.oct+d;if(Math.abs(k)>3||!fewer({oct:k,secOct:songSecOct}))return;
    const b=document.createElement('button');b.className='btn ghost small';b.textContent='Whole tune an octave '+(d<0?'lower':'higher');
    b.onclick=()=>{ensureMel();songOct=k;renderTabs();saveDraft()};opts.appendChild(b)});
  opts.hidden=!opts.children.length;
  const recs=recommendFor({mel},{chordMode,secOct:songSecOct}).filter(x=>tuningKey(x.t)!==tuningKey(tuning)&&x.misses<n); // closest ones only when they leave fewer out
  $('missRecLbl').hidden=!recs.length;$('missRecLbl').textContent=recs.some(x=>!x.misses)?'Tunings that fit':'Closest tunings';recRows($('missRecs'),recs,switchTo);
  box.hidden=false;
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
  const asWritten=!songMel&&songOct==null&&!moved&&tuningKey(tabTuning)===tuningKey(tuning);shownAsWritten=asWritten;
  // never refused: notes out of reach stay in the tab as red miss tokens (played at their written pitch)
  const fit=asWritten?{toks,oct:0,missing:[]}:(mel.length?fitOnce(mel,tuning,{oct:songOct,chordMode,secOct:songSecOct,partial:true}):{toks:null,oct:0,missing:[]});
  const missing=fit.missing||[];octMiss=false;
  if(fit.toks&&!asWritten){curOct=fit.oct;if(!missing.length){lastGood=fit.toks;lastGoodKey=tuningKey(tuning)}}
  renderOctRow(mel);renderSecOctRow();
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
  $('tabConverted').innerHTML=r.toks.map(tokHTML).join(' ')+`<div class="msg">${ws<=1?'Stays in one position':ws-1+' position change'+(ws>2?'s':'')} · ${nn} notes${missing.length?' · '+missing.length+' out of reach':''}</div>`;
  const notes=r.toks.filter(isNote);
  const marks=[];notes.forEach(n=>{const off=n.f===0?0:n.w+n.f-1;if(!marks.some(m=>m.s===n.s&&m.off===off))marks.push({s:n.s,off,f:n.f||'○'})});
  const firstW=(r.toks.find(t=>t.pos!=null)||{}).pos??null;
  showOnNeck(marks,firstW,missing.length?'The notes in reach in this tab':'All notes in this tab');
}
function renderSheetIfShown(){if(!$('sheetView').hidden)drawSheet()}
/* ---------- sheet music out: ABC for the screen, MusicXML for other apps ---------- */
const FL=['C','D','D','E','E','F','G','G','A','A','B','B'],FA=[0,-1,0,-1,0,0,-1,0,-1,0,-1,0];
const UNITS=[16,12,8,6,4,3,2,1];
function chunks(u,room){const out=[];while(u>0){const take=Math.min(u,room);let k=UNITS.find(x=>x<=take);out.push(k);u-=k;room-=k;if(room<=0)room=16}return out}
function noteChunks(notes){ // split each note into bar-respecting pieces
  let pos=0;const res=[];
  notes.forEach((n,i)=>{let u=Math.max(1,Math.round(n.d*4));const parts=[];
    while(u>0){const room=16-(pos%16);let k=UNITS.find(x=>x<=Math.min(u,room));parts.push({u:k,bar:(pos+k)%16===0});pos+=k;u-=k}
    res.push({n,i,parts})});
  return res;
}
function toABC(notes,title,tempo,fing){
  const ts=(songScore&&songScore.bars&&songScore.bars[0]&&songScore.bars[0].ts)||songTs||[4,4];
  const pickup=(songScore&&songScore.pickup)||songPickup||0;
  return KTabLayout.sheetABC(notes,{title,tempo,fing,swing:player.swing,ts,pickup,sup:SUP}).abc;
}
const XTYPE={1:['16th',0],2:['eighth',0],3:['eighth',1],4:['quarter',0],6:['quarter',1],8:['half',0],12:['half',1],16:['whole',0]};
function toMusicXML(notes,title,tempo){
  const ch=noteChunks(notes);const esc=x=>String(x).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  let meas=[],cur='',mno=1,first=true;
  const open=()=>{cur=`<measure number="${mno}">`+(first?`<attributes><divisions>4</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line><clef-octave-change>-1</clef-octave-change></clef></attributes><direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${tempo}</per-minute></metronome></direction-type><sound tempo="${tempo}"/></direction>`:'');first=false};
  open();
  ch.forEach(({n,i,parts})=>{
    const pc=((n.m%12)+12)%12,o=Math.floor(n.m/12)-1;const pv=notes[i-1];const slideIn=pv&&pv.sl&&pv.s===n.s;const slideOut=n.sl&&notes[i+1]&&notes[i+1].s===n.s;
    parts.forEach((p,j)=>{
      if(j===0&&n.sec)cur+=`<direction placement="above"><direction-type><rehearsal>${esc(n.sec)}</rehearsal></direction-type></direction>`;
      const [ty,dot]=XTYPE[p.u];const tieS=j<parts.length-1,tieE=j>0;
      let nots='';
      if(tieE)nots+='<tied type="stop"/>';if(tieS)nots+='<tied type="start"/>';
      if(j===0&&slideIn)nots+='<slide type="stop" number="1"/>';
      if(j===parts.length-1&&slideOut)nots+='<slide type="start" number="1" line-type="solid"/>';
      if(j===0&&!n.miss)nots+=`<technical><string>${n.s}</string><fingering>${n.f}</fingering></technical>`;
      cur+=`<note><pitch><step>${FL[pc]}</step>${FA[pc]?'<alter>-1</alter>':''}<octave>${o}</octave></pitch><duration>${p.u}</duration>${tieE?'<tie type="stop"/>':''}${tieS?'<tie type="start"/>':''}<voice>1</voice><type>${ty}</type>${dot?'<dot/>':''}${FA[pc]?'<accidental>flat</accidental>':''}${nots?'<notations>'+nots+'</notations>':''}</note>`;
      if(p.bar){meas.push(cur+'</measure>');mno++;open()}
    });
  });
  if(cur!==`<measure number="${mno}">`){const used=ch.reduce((a,c)=>a+c.parts.reduce((x,y)=>x+y.u,0),0)%16;if(used)cur+=`<note><rest/><duration>${16-used}</duration><voice>1</voice></note>`;meas.push(cur+'<barline location="right"><bar-style>light-heavy</bar-style></barline></measure>')}
  return `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">\n<score-partwise version="4.0"><work><work-title>${esc(title||'KomuzLab song')}</work-title></work><identification><encoding><software>KomuzLab</software></encoding></identification><part-list><score-part id="P1"><part-name>Komuz</part-name></score-part></part-list><part id="P1">${meas.join('')}</part></score-partwise>\n`;
}
let abcReady=null,sheetMap=null,sheetSel=null,sheetScrollY=-1,sheetSongKey='';
function getABC(){if(window.ABCJS)return Promise.resolve(window.ABCJS);if(!abcReady)abcReady=loadScript('https://cdn.jsdelivr.net/npm/abcjs@6.4.4/dist/abcjs-basic-min.js').then(()=>window.ABCJS);return abcReady}
function songTitle(){return $('songTitle').value.trim()||'KomuzLab song'}
function markSheet(i,scroll){
  if(!sheetMap||$('sheetView').hidden)return;
  const {noteToParts,svgNotes,cursor}=sheetMap;
  svgNotes.forEach(g=>g.classList.remove('sh-now'));
  const parts=i!=null?noteToParts[i]:null;
  if(!parts||!parts.length){if(cursor)cursor.setAttribute('hidden','');return}
  parts.forEach(idx=>{if(svgNotes[idx])svgNotes[idx].classList.add('sh-now')});
  const el=svgNotes[parts[0]];
  if(el&&cursor){
    try{
      const b=el.getBBox(),padX=6,padTop=6,padBot=4,w=Math.max(b.width+padX*2,22),x=b.x+b.width/2-w/2;
      cursor.setAttribute('x',x.toFixed(1));cursor.setAttribute('y',(b.y-padTop).toFixed(1));
      cursor.setAttribute('width',w.toFixed(1));cursor.setAttribute('height',(b.height+padTop+padBot).toFixed(1));
      cursor.removeAttribute('hidden');
    }catch(e){}
  }
  if(scroll&&el){
    try{
      const r=el.getBoundingClientRect();
      if(Math.abs(r.top-sheetScrollY)>24&&(r.top<110||r.bottom>innerHeight-130)){
        sheetScrollY=r.top;
        el.scrollIntoView({block:'center',behavior:RM.matches?'auto':'smooth'});
      }
    }catch(e){}
  }
}
async function drawSheet(){
  const out=$('sheetOut');sheetMap=null;
  const sk=songTitle()+'|'+staffNotes.length;if(sk!==sheetSongKey){sheetSongKey=sk;sheetSel=null}
  if(!staffNotes.length){out.innerHTML='<p class="msg" style="padding:8px">No notes yet.</p>';return}
  const ts=(songScore&&songScore.bars&&songScore.bars[0]&&songScore.bars[0].ts)||songTs||[4,4];
  const pickup=(songScore&&songScore.pickup)||songPickup||0;
  const built=KTabLayout.sheetABC(staffNotes,{title:songTitle(),tempo:Number($('tempo').value),fing:$('shFing').checked,swing:player.swing,ts,pickup,sup:SUP});
  const sm=$('sheetMsg');if(sm)sm.textContent=`Click any note to hear it or start playing from there · Treble clef with an 8 below, in ${ts[0]}/${ts[1]}`;
  try{const A=await getABC();const w=Math.max(280,out.clientWidth-16);
    A.renderAbc(out,built.abc,{staffwidth:Math.max(300,w),paddingleft:6,paddingright:6,paddingbottom:24,add_classes:true,responsive:'resize'});
    const svg=out.querySelector('svg');
    if(svg){
      const ns='http://www.w3.org/2000/svg',cursor=document.createElementNS(ns,'rect');
      cursor.setAttribute('class','sh-cur');cursor.setAttribute('rx','5');cursor.setAttribute('ry','5');cursor.setAttribute('hidden','');
      svg.insertBefore(cursor,svg.firstChild);
      const svgNotes=[...svg.querySelectorAll('.abcjs-note')];
      svgNotes.forEach((el,idx)=>{
        const ni=built.partToNote[idx];if(ni==null)return;
        el.classList.add('sh-nt');el.dataset.ni=ni;
        el.addEventListener('click',()=>{
          const n=staffNotes[ni];if(!n)return;
          sheetSel=ni;sheetScrollY=-1;
          if(player.on){stopPlay();playRange(ni,staffNotes.length-1,null,tabsEnd)}
          else{pluck(n.m,0,n.s);(n.ex||[]).forEach(x=>pluck(x.m,0,x.s));markNow(ni)}
        });
      });
      sheetMap={partToNote:built.partToNote,noteToParts:built.noteToParts,svgNotes,cursor};
      if(sheetSel!=null&&staffNotes[sheetSel])markSheet(sheetSel,false);
    }
  }catch(e){out.innerHTML='<p class="msg err" style="padding:8px">Could not load the music engraver. Check your connection and try again.</p>'}
}
function viewAs(k){const sh=k==='sheet';$('sheetView').hidden=!sh;$('staff').hidden=sh;$('tabLegend').hidden=sh;$('vw-tab').setAttribute('aria-selected',!sh);$('vw-sheet').setAttribute('aria-selected',sh);if(sh)drawSheet()}
$('vw-tab').onclick=()=>viewAs('tab');$('vw-sheet').onclick=()=>viewAs('sheet');$('shFing').onchange=drawSheet;
let dls=null;try{window.claude?.use?.('downloads')?.then(x=>{dls=x;if(!x){$('dlSvg').hidden=true;$('dlXml').hidden=true}})}catch(e){}
async function saveFile(name,data){const m=$('dlMsg');m.className='msg';
  if(!dls){m.className='msg err';m.textContent='Downloads are not available in this view.';return}
  try{await dls.save({filename:name,data});m.textContent='Saved '+name+'.'}catch(e){if(e.code==='declined')m.textContent='Download cancelled.';else{m.className='msg err';m.textContent='Could not save the file ('+(e.code||'error')+').'}}}
const safeName=x=>x.replace(/[\\/:*?"<>|]+/g,' ').trim().slice(0,80)||'KomuzLab song';
$('dlSvg').onclick=async()=>{await drawSheet();const svgs=[...$('sheetOut').querySelectorAll('svg')];if(!svgs.length)return;
  const c=svgs[0].cloneNode(true);c.querySelectorAll('.sh-cur').forEach(e=>e.remove());c.querySelectorAll('.sh-now').forEach(e=>e.classList.remove('sh-now'));c.setAttribute('xmlns','http://www.w3.org/2000/svg');c.querySelectorAll('path,text').forEach(e=>{if(!e.getAttribute('fill')||e.getAttribute('fill')==='currentColor')e.setAttribute('fill','#000')});
  c.querySelectorAll('[stroke="currentColor"]').forEach(e=>e.setAttribute('stroke','#000'));
  const xml='<?xml version="1.0" encoding="UTF-8"?>\n'+c.outerHTML.replace(/currentColor/g,'#000').replace('<svg','<svg style="background:#fff"');saveFile(safeName(songTitle())+'.svg',xml)};
$('dlXml').onclick=async()=>{if(!staffNotes.length)return;const m=$('dlMsg');m.className='msg';m.textContent='Preparing…';
  try{const Z=await getZip();const z=new Z();const nmx=safeName(songTitle());z.file(nmx+'.musicxml',toMusicXML(staffNotes,songTitle(),Number($('tempo').value)));
    const blob=await z.generateAsync({type:'blob',compression:'DEFLATE'});saveFile(nmx+' (MusicXML).zip',blob)}catch(e){m.className='msg err';m.textContent='Could not prepare the MusicXML file.'}};
/* ---------- staff & player ---------- */
let staffBars=[]; // the bars on the page: {b (KTabLayout bar), from, to (notes that start in it), held}
let staffNotes=[]; // {s,f,w,d,off,m,row}
let staffRows=[];
function buildStaffNotes(userToks,useUser){
  const src=useUser?userToks:convToks;staffToks=src?src.map(t=>t.miss?{f:0,s:2,w:1,d:t.d||1,miss:true}:t):null;if(!src)return [];
  const out=[];let lastW=null,sec=null;
  src.forEach(t=>{if(t.sec!=null){sec=t.sec;return}
    if(t.miss){out.push({miss:true,s:0,f:null,w:lastW,d:t.d||1,off:null,m:t.m,showPos:false,sl:false,sec,ex:[]});sec=null;return}
    if(!isNote(t))return;const off=t.f===0?0:t.w+t.f-1;
    const showPos=t.f>0&&t.w!==lastW;if(t.f>0)lastW=t.w;
    const ex=(t.extra||[]).map(x=>{const o=x.f===0?0:t.w+x.f-1;return {s:x.s,f:x.f,off:o,m:tuning[x.s]+o}});
    out.push({s:t.s,f:t.f,w:t.w,d:t.d||1,off,m:tuning[t.s]+off,showPos,sl:!!t.sl,sec,ex});sec=null});
  return out;
}
/* the song's sheet (Write) and time signature, for laying the tab out in bars */
let songScore=null,songTs=null,songPickup=0,staffToks=null;
/* View options for the tab (Play screen), per device */
const VIEW_DEF={per:'auto',size:'m',names:false,sheet:false,dots:true},VIEW_SCALE={s:.85,m:1,l:1.2};
let viewOpt=(()=>{const v=lsGet('komuz-view');return {...VIEW_DEF,...(v&&typeof v==='object'?v:{})}})();
function setViewOpt(p){viewOpt={...viewOpt,...p};lsSet('komuz-view',viewOpt);syncViewPop();renderStaff()}
function syncViewPop(){
  $('vwPer').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.v===String(viewOpt.per))));
  $('vwSize').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.v===viewOpt.size)));
  $('vwNames').checked=!!viewOpt.names;$('vwSheet').checked=!!viewOpt.sheet;
}
function viewPopOpen(on){$('viewPop').hidden=!on;$('viewBtn').setAttribute('aria-expanded',String(on));if(on)syncViewPop()}
$('viewBtn').onclick=e=>{e.stopPropagation();viewPopOpen($('viewPop').hidden)};
$('vwPer').querySelectorAll('button').forEach(b=>b.onclick=()=>setViewOpt({per:b.dataset.v==='auto'?'auto':Number(b.dataset.v)}));
$('vwSize').querySelectorAll('button').forEach(b=>b.onclick=()=>setViewOpt({size:b.dataset.v}));
$('vwNames').onchange=()=>setViewOpt({names:$('vwNames').checked});
$('vwSheet').onchange=()=>setViewOpt({sheet:$('vwSheet').checked});

document.addEventListener('click',e=>{if(!$('viewPop').hidden&&!e.target.closest('#viewPop,#viewBtn'))viewPopOpen(false)});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('viewPop').hidden){e.preventDefault();viewPopOpen(false);$('viewBtn').focus()}});
/* the tab box's width: re-lay the bars when it changes (debounced) */
let staffW=0,staffWT=0;
function staffWidthChanged(){clearTimeout(staffWT);staffWT=setTimeout(()=>{const w=Math.round($('staff').clientWidth);if(w&&w!==staffW&&staffNotes.length)renderStaff()},150)}
try{new ResizeObserver(staffWidthChanged).observe($('staff'))}catch(e){addEventListener('resize',staffWidthChanged)}
/* the tab in bars: lines of equal bar cells, notes placed by their start beat. Sheet music (optional) drawn above on
   the same grid. Bars come from the song's score when it has one (repeats written out, numbered in played order). */
const writtenDia=KNeck.writtenDia;
/* the song on the neck: every note the tab uses (bigger = more often), open string to 14; the note in hand glows */
let tabMapCur=-1,tabMapFor=null;
function tabMapPaint(){const box=$('tabMap'),svg=$('tabMapSvg');if(!box||!svg)return;
  const ns=staffNotes.filter(n=>!n.miss&&n.s);if(!ns.length){box.hidden=true;tabMapFor=null;return}box.hidden=false;
  const X=o=>14+o*20.4,Y=k=>14+(k-1)*12,MK=[2,4,5,7,9,12];
  if(tabMapFor!==staffNotes){tabMapFor=staffNotes;const cnt=new Map();ns.forEach(n=>{const o=Math.max(0,Math.min(14,n.off|0)),k=n.s+','+o;cnt.set(k,(cnt.get(k)||0)+1)});
    const mx=Math.max(...cnt.values());let h='<rect x="24" y="4" width="294" height="44" rx="4" fill="#6E311D"/><rect x="0" y="4" width="24" height="44" rx="4" fill="#4A2313"/>';
    for(let o=1;o<=14;o++)h+='<rect x="'+(X(o)-10.2)+'" y="4" width="0.8" height="44" fill="rgba(255,226,200,.16)"/>';
    MK.forEach(o=>{h+='<circle cx="'+X(o)+'" cy="44" r="1.6" fill="#F3ECE0" opacity=".8"/>'});
    h+='<rect x="23" y="4" width="2.4" height="44" fill="#CFCFCB"/>';
    for(let k=1;k<=3;k++)h+='<rect x="0" y="'+(Y(k)-.6)+'" width="320" height="1.2" fill="rgba(236,224,204,.85)"/>';
    cnt.forEach((c,key)=>{const [k,o]=key.split(',').map(Number),r=2.6+3.6*Math.sqrt(c/mx);h+='<circle cx="'+X(o)+'" cy="'+Y(k)+'" r="'+r.toFixed(1)+'" fill="rgba(232,135,95,'+(.25+.75*c/mx).toFixed(2)+')"/>'});
    const fr=ns.map(n=>n.off|0).filter(o=>o>0).sort((a,b)=>a-b),lo=fr[Math.floor(fr.length*.1)],hi=fr[Math.floor(fr.length*.9)];
    $('tmSub').textContent='Brighter is played more'+(fr.length?' · hand at '+(lo===hi?'fret '+lo:lo+'–'+hi):'');ctxUpdate();
    for(let o=0;o<=14;o++)h+='<text x="'+X(o)+'" y="62" text-anchor="middle" font-size="8.5" fill="'+(MK.includes(o)?'#F1E7D8':'#A99A88')+'" font-family="var(--font)">'+o+'</text>';
    svg.innerHTML=h+'<g id="tmCur"></g>'}
  const cur=tabMapCur>=0&&staffNotes[tabMapCur]&&!staffNotes[tabMapCur].miss?staffNotes[tabMapCur]:null;let o='';
  if(cur&&cur.f>0&&cur.w!=null){const a=Math.max(1,cur.w),x0=X(a)-10,x1=X(Math.min(14,a+3))+10;o+='<rect x="'+x0+'" y="4" width="'+(x1-x0)+'" height="44" fill="rgba(255,196,150,.2)" stroke="rgba(255,196,150,.7)"/>'}
  if(cur){const cx=X(Math.max(0,Math.min(14,cur.off|0))),cy=Y(cur.s);o+='<circle cx="'+cx+'" cy="'+cy+'" r="9" fill="rgba(232,135,95,.45)"/><circle cx="'+cx+'" cy="'+cy+'" r="5" fill="#FFE3CF"/>'}
  $('tmCur').innerHTML=o}
function renderStaff(){queueMicrotask(tabMapPaint);
  const el=$('staff');el.innerHTML='';staffRows=[];
  if(!staffNotes.length){el.innerHTML='<p class="msg">No notes yet. Open a melody from Songs, or write one under Edit the tab.</p>';return}
  const boxW=Math.round(el.clientWidth)||staffW||Math.min(1100,Math.max(320,innerWidth-48));staffW=Math.round(el.clientWidth)||staffW;
  const ph=PHONE.matches,sc=VIEW_SCALE[viewOpt.size]||1;
  let bars;
  try{bars=KTabLayout.barsForSong({score:songMel?songScore:null,toks:staffToks||[],ts:songTs,pickup:songPickup})}catch(e){bars=KTabLayout.barsForSong({toks:staffToks||[]})}
  const per=ph&&viewOpt.per==='auto'?KTabLayout.phonePer(bars,boxW/sc):KTabLayout.perLineFor(boxW,viewOpt.per);
  staffBars=KTabLayout.barNotes(bars).map((x,i)=>({...x,b:bars[i]}));
  const lines=KTabLayout.toLines(bars,per);
  const W=Math.max(200,boxW-(ph?0:36))/sc,L=ph?18:24,PAD=14,bw=(W-L-3)/per,sheet=!!viewOpt.sheet,names=!!viewOpt.names,dots=viewOpt.dots!==false;{const lg=$('tabLegend').querySelector('.lg-dot');if(lg)lg.hidden=!dots}
  const top=ph&&!bars.some(b=>b.marks.some(m=>m.sec!=null))?2:16,sTop=top,sBot=sTop+58,tabTop=top+(sheet?84:0),posY=tabTop+11,lineY=s=>tabTop+(ph?26:28)+(s-1)*(ph?22:25);
  const H=lineY(3)+16+(names?16:0);
  const ink='var(--fg)',noteX=[];let lastSec=null;
  // phones: one note size for the whole song, set by its closest notes
  let phR=12;if(ph)bars.forEach(b=>{const t=b.events.filter(e=>!e.cont).map(e=>e.start);for(let k=1;k<t.length;k++)phR=Math.min(phR,(t[k]-t[k-1])/b.cell*(bw-2*PAD)/2-1)});phR=Math.max(10,phR);
  lines.forEach((line,li)=>{
    const bx=j=>L+j*bw,xIn=(b,j,t)=>bx(j)+PAD+((b.offset+t)/b.cell)*(bw-2*PAD);
    let gap=Infinity;line.forEach((b,j)=>{const xs=b.events.filter(e=>!e.cont).map(e=>xIn(b,j,e.start));for(let k=1;k<xs.length;k++)gap=Math.min(gap,xs[k]-xs[k-1])});
    const R=ph?phR:Math.max(8,Math.min(12,gap/2-1)),FS=Math.max(11,R+1);
    const endX=bx(line.length),lastLine=li===lines.length-1;
    let h=`<svg viewBox="0 0 ${W.toFixed(1)} ${H}" role="${ph?'group':'img'}" aria-label="${line.length>1?'Bars '+line[0].n+' to '+line[line.length-1].n:'Bar '+line[0].n}">`;
    // phones: tap a bar to start from it (and to loop it)
    if(ph)line.forEach((b,j)=>{h+=`<rect class="lp-bar" data-bar="${b.i}" role="button" tabindex="0" aria-label="Start from bar ${b.n}" x="${bx(j)+1}" y="1" width="${bw-2}" height="${H-2}" rx="8"/>`});
    // grid: strings, staff, bar lines, bar number
    for(let s=1;s<=3;s++)h+=`<text x="2" y="${lineY(s)+4}" font-size="11" fill="var(--muted)">S${s}</text><line x1="${L}" y1="${lineY(s)}" x2="${endX}" y2="${lineY(s)}" stroke="var(--muted)" stroke-opacity=".55" stroke-width="${s===2?1.6:1.1}"/>`;
    if(sheet){for(let k=0;k<5;k++)h+=`<line x1="${L}" y1="${sTop+30+k*7}" x2="${endX}" y2="${sTop+30+k*7}" stroke="${ink}" stroke-opacity=".55" stroke-width="1"/>`;
      h+=`<text x="1" y="${sBot+6}" font-size="34" fill="${ink}" style="font-family:serif">𝄞</text><text x="9" y="${sBot+21}" font-size="11" fill="${ink}">8</text>`}
    line.forEach((b,j)=>{const x=bx(j);
      h+=`<line class="bl" x1="${x}" y1="${lineY(1)}" x2="${x}" y2="${lineY(3)}" stroke="var(--muted)" stroke-width="1.2"/>`;
      if(sheet)h+=`<line x1="${x}" y1="${sTop+30}" x2="${x}" y2="${sBot}" stroke="${ink}" stroke-opacity=".7" stroke-width="1"/>`});
    const fin=lastLine&&line[line.length-1]===bars[bars.length-1];
    [[lineY(1),lineY(3)]].concat(sheet?[[sTop+30,sBot]]:[]).forEach(([y1,y2])=>{h+=`<line class="bl" x1="${endX}" y1="${y1}" x2="${endX}" y2="${y2}" stroke="var(--muted)" stroke-width="1.2"/>`;if(fin)h+=`<line x1="${endX-4}" y1="${y1}" x2="${endX-4}" y2="${y2}" stroke="var(--muted)" stroke-width="1.2"/>`});
    if(ph)line.forEach((b,j)=>{h+=`<text class="bn" x="${bx(j)+5}" y="${posY}">${b.n}</text>`});else h+=`<text class="bn" x="2" y="${posY}">${line[0].n}</text>`;
    // marks: sections over the bar where they start
    line.forEach((b,j)=>b.marks.forEach(m=>{if(m.sec!=null)h+=`<text class="secl" x="${Math.max(bx(j)+2,xIn(b,j,m.start)-R)}" y="11" font-size="11">${escH(String(m.sec))}</text>`}));
    // notes
    let from=-1,to=-1;
    line.forEach((b,j)=>b.events.forEach(e=>{
      const n=staffNotes[e.ni];if(!n)return;const all=[n,...(n.ex||[])];
      if(n.miss){if(e.cont)return;const x=xIn(b,j,e.start),y=lineY(2),full=so(n.m)+oct(n.m),lab=full.length*6.4+8>gap-3?so(n.m):full,wd=Math.max(2*R,Math.min(lab.length*6.4+8,gap-3));if(from<0)from=e.ni;to=e.ni;noteX[e.ni]={li,x};
        h+=`<g class="nt miss" data-i="${e.ni}" style="cursor:pointer"><title>${full} is out of reach in this tuning</title><rect x="${x-wd/2}" y="${y-R}" width="${wd}" height="${2*R}" rx="6" fill="var(--danger-soft)" stroke="var(--danger)" stroke-width="1.5" stroke-dasharray="3 2"/><text x="${x}" y="${y+4}" text-anchor="middle" font-size="11" font-weight="600" fill="var(--danger)" pointer-events="none">${lab}</text></g>`;
        if(names)h+=`<text class="nn" x="${x}" y="${lineY(3)+28}" text-anchor="middle" font-size="11">${lab}</text>`;return}
      const x=e.cont?bx(j)+PAD*0.9:xIn(b,j,e.start),xe=e.tieOut?bx(j+1)-4:xIn(b,j,e.start+e.dur)-6;
      if(e.cont){
        all.forEach(a=>{const y=lineY(a.s);h+=`<path class="tie" d="M${bx(j)+3} ${y-6} Q${bx(j)+PAD} ${y-15} ${bx(j)+2*PAD-3} ${y-6}" stroke="${a.f?`var(--f${a.f})`:'var(--muted)'}" stroke-width="2" fill="none" stroke-linecap="round"/>`;
          if(xe>bx(j)+6)h+=`<line x1="${bx(j)+4}" y1="${y}" x2="${xe}" y2="${y}" stroke="${a.f?`var(--f${a.f})`:'var(--muted)'}" stroke-width="5" stroke-linecap="round" opacity=".45"/>`});
      }else{
        if(from<0)from=e.ni;to=e.ni;noteX[e.ni]={li,x};
        const y=lineY(n.s),col=n.f?`var(--f${n.f})`:'var(--surface)';
        if(n.showPos)h+=`<text x="${ph?Math.max(x,bx(j)+29):x}" y="${posY}" text-anchor="middle" font-size="${ph?12:11}" fill="var(--accent)" font-weight="600">[${posTag(n.w)}]</text>`;
        if(e.dur>1||e.tieOut)all.forEach(a=>{const ey=lineY(a.s);if(xe>x+8)h+=`<line x1="${x+8}" y1="${ey}" x2="${xe}" y2="${ey}" stroke="${a.f?`var(--f${a.f})`:'var(--muted)'}" stroke-width="5" stroke-linecap="round" opacity=".45"/>`});
        const ex=n.ex||[];
        if(ex.length){const ys=all.map(a=>lineY(a.s));h+=`<line x1="${x}" y1="${Math.min(...ys)}" x2="${x}" y2="${Math.max(...ys)}" stroke="var(--muted)" stroke-width="2.5" stroke-linecap="round"/>`}
        ex.forEach(a=>{const yy=lineY(a.s),cc=a.f?`var(--f${a.f})`:'var(--surface)';h+=`<circle cx="${x}" cy="${yy}" r="${R}" fill="${cc}" ${a.f?'':'stroke="var(--muted)" stroke-width="1.5"'}/><text x="${x}" y="${yy+FS/3}" text-anchor="middle" font-size="${FS}" font-weight="600" fill="${a.f?'var(--fx)':'var(--fg)'}" pointer-events="none">${a.f}</text>`});
        h+=`<g class="nt" data-i="${e.ni}" style="cursor:pointer"><circle class="c" cx="${x}" cy="${y}" r="${R}" fill="${col}" ${n.f?'':'stroke="var(--muted)" stroke-width="1.5"'}/><text x="${x}" y="${y+FS/3}" text-anchor="middle" font-size="${FS}" font-weight="600" fill="${n.f?'var(--fx)':'var(--fg)'}" pointer-events="none">${n.f}</text></g>`;
        if(names)h+=`<text class="nn" x="${x}" y="${lineY(3)+28}" text-anchor="middle" font-size="11">${so(n.m)}${oct(n.m)}</text>`;
      }
      if(sheet){ // noteheads on the same grid: written an octave up, flats, no beams
        const hs=all.map(a=>({...writtenDia(a.m)})),y=d=>sBot-(d-30)*3.5,hx=e.cont?bx(j)+PAD*1.4:x,dur=e.dur;
        hs.forEach(p=>{
          for(let d=28;d>=p.dia;d-=2)h+=`<line x1="${hx-7}" y1="${y(d)}" x2="${hx+7}" y2="${y(d)}" stroke="${ink}" stroke-width="1"/>`;
          for(let d=40;d<=p.dia;d+=2)h+=`<line x1="${hx-7}" y1="${y(d)}" x2="${hx+7}" y2="${y(d)}" stroke="${ink}" stroke-width="1"/>`;
          h+=`<ellipse cx="${hx}" cy="${y(p.dia)}" rx="4.6" ry="3.3" transform="rotate(-20 ${hx} ${y(p.dia)})" fill="${dur<2?ink:'none'}" stroke="${ink}" stroke-width="1.3"/>`;
          if(p.flat&&!e.cont)h+=`<text x="${hx-11}" y="${y(p.dia)+4}" font-size="11" fill="${ink}" text-anchor="middle">♭</text>`;
          if([0.375,0.75,1.5,3].some(v=>Math.abs(v-dur)<1e-6))h+=`<circle cx="${hx+8}" cy="${y(p.dia)-1}" r="1.3" fill="${ink}"/>`});
        if(e.cont){const p=hs[0];h+=`<path d="M${bx(j)+2} ${y(p.dia)-6} Q${bx(j)+PAD*0.7} ${y(p.dia)-11} ${hx-3} ${y(p.dia)-6}" stroke="${ink}" stroke-width="1.2" fill="none"/>`}
        if(dur<4-1e-6){const ds=hs.map(p=>p.dia),lo=Math.min(...ds),hi=Math.max(...ds),up=(lo+hi)/2<34;
          const sx=up?hx+4.3:hx-4.3,y1=up?y(lo):y(hi),y2=up?y(hi)-24:y(lo)+24;
          h+=`<line x1="${sx}" y1="${y1}" x2="${sx}" y2="${y2}" stroke="${ink}" stroke-width="1.2"/>`;
          const fl=dur<0.5-1e-6?2:dur<1-1e-6?1:0;
          for(let k=0;k<fl;k++){const fy=y2+(up?k*6:-k*6);h+=`<path d="M${sx} ${fy} q6 ${up?6:-6} 5 ${up?13:-13}" stroke="${ink}" stroke-width="1.4" fill="none"/>`}}
      }
    }));
    // slides between notes on the same line
    line.forEach(b=>b.events.forEach(e=>{if(e.cont)return;const i=e.ni,n=staffNotes[i],nx=staffNotes[i+1],p=noteX[i],c=noteX[i+1];
      if(!n||!n.sl||!nx||nx.s!==n.s||!c||c.li!==li)return;const y0=lineY(n.s);
      h+=`<path d="M${p.x+R-1} ${y0-3} L${c.x-R+1} ${y0-3+(nx.m>n.m?-6:6)}" stroke="var(--accent)" stroke-width="2.4" fill="none" stroke-linecap="round"/><text x="${(p.x+c.x)/2}" y="${y0-12}" text-anchor="middle" font-size="11" font-weight="600" fill="var(--accent)">sl.</text>`}));
    h+='</svg>';
    const wrap=document.createElement('div');wrap.className='staff-row';wrap.innerHTML=h;
    const btn=document.createElement('button');btn.className='rp';btn.innerHTML=ICO(player.on&&player.row===staffRows.length?'stop':'play');btn.setAttribute('aria-label','Play line '+(li+1));
    const ri=staffRows.length;btn.onclick=()=>rowClicked(ri);
    wrap.prepend(btn);el.appendChild(wrap);
    if(from<0){const p=staffRows[staffRows.length-1];from=to=p?p.to:0}
    for(let i=0;i<=from;i++)if(staffNotes[i]&&staffNotes[i].sec)lastSec=staffNotes[i].sec;
    staffRows.push({el:wrap,from,to,sec:lastSec});
  });
  buildSections();updateLineUI();lpSync();
  el.querySelectorAll('.nt').forEach(g=>g.addEventListener('click',()=>{const n=staffNotes[Number(g.dataset.i)];pluck(n.m,0,n.s);(n.ex||[]).forEach(x=>pluck(x.m,0,x.s));markNow(Number(g.dataset.i))}));
}
const player={on:false,timers:[],row:null,line:0,mode:'whole',reps:2,count:0,swing:false};
const swT=b=>{b=Math.round(b*1e6)/1e6;const w=Math.floor(b),f=b-w;return w+(f<0.5?f*4/3:2/3+(f-0.5)*2/3)};
function setSwing(on){player.swing=!!on;const b=$('swingBtn');if(b)b.setAttribute('aria-pressed',player.swing)}
function markNow(i){lpMark(i);
  $('staff').querySelectorAll('.nt.now').forEach(g=>g.classList.remove('now'));
  const g=$('staff').querySelector('.nt[data-i="'+i+'"]');if(g)g.classList.add('now');
  staffRows.forEach(r=>r.el.classList.toggle('active',i>=r.from&&i<=r.to));
  if(!$('sheetView').hidden)markSheet(i,player.on);
}
let sections=[];
function buildSections(){
  sections=[];staffRows.forEach((r,i)=>{if(r.sec&&(!sections.length||sections[sections.length-1].name!==r.sec||staffNotes[r.from].sec))sections.push({name:r.sec,from:i,to:i});else if(sections.length)sections[sections.length-1].to=i});
  const el=$('secRow');el.querySelectorAll('button').forEach(b=>b.remove());
  el.hidden=sections.length<1;$('secModeBtn').hidden=sections.length<1;
  if(!sections.length&&player.mode==='section'){player.mode='whole';$('modeRow').querySelectorAll('[data-mode]').forEach(x=>x.setAttribute('aria-pressed',x.dataset.mode==='whole'))}
  sections.forEach((sc,k)=>{const b=document.createElement('button');b.className='chip';b.textContent=sc.name;b.dataset.sec=k;
    b.onclick=()=>{player.line=sc.from;player.count=0;
      try{staffRows[sc.from].el.scrollIntoView({block:'nearest',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'})}catch(e){}
      if(player.on)playLine(sc.from);else updateLineUI()};el.appendChild(b)});
}
const secOf=ri=>sections.find(sc=>ri>=sc.from&&ri<=sc.to);
function updateLineUI(){
  const n=staffRows.length;if(player.line>=n)player.line=Math.max(0,n-1);
  const cs=secOf(player.line);$('secRow').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',cs&&sections[b.dataset.sec]===cs));
  const practice=player.mode!=='whole';
  $('lineCtl').hidden=!practice||!n;$('repRow').hidden=player.mode!=='step'||!n;
  $('lineInfo').textContent=(player.mode==='section'&&cs?cs.name+' · line '+(player.line-cs.from+1)+' of '+(cs.to-cs.from+1):'Line '+(n?player.line+1:0)+' of '+n)+(player.on&&player.mode==='step'?' · '+(player.count+1)+'/'+player.reps:'');
  $('prevLine').disabled=player.line<=0;$('nextLine').disabled=player.line>=n-1;
  staffRows.forEach((r,i)=>r.el.classList.toggle('sel',practice&&i===player.line));
}
/* Tabs playback runs on the Transport as owner 'tabs': stopPlay() silences it, tabsEnd() closes a run that finished (last note rings) */
function stopPlay(){if(Transport.is('tabs'))Transport.stop();else tabsReset()}
function tabsEnd(){sheetSel=null;if(Transport.is('tabs'))Transport.end();else tabsReset();renderTabs();lpDone()}
function tabsReset(){tabMapCur=-1;sheetScrollY=-1;try{tabMapPaint()}catch(e){}player.on=false;player.row=null;icoText($('playTab'),'play','Play');
  staffRows.forEach(r=>{r.el.classList.remove('active');r.el.querySelector('.rp').innerHTML=ICO('play')});if(!$('sheetView').hidden)markSheet(sheetSel,false);updateLineUI();lpSync()}

/* ---------- Wait for me in Tabs: listens to the real komuz and advances note by note ---------- */
var tabWt=null,tabWtIdx=0,tabWtEnd=0;
function tabWaitSay(t){const e=$('tabWaitSay');if(!e)return;e.textContent=t||'';e.hidden=!t}
function tabWaitSyncUI(){
  const on=!!tabWt;
  ['tabWait','lpWait'].forEach(id=>{const b=$(id);if(b)b.setAttribute('aria-pressed',on)});
}
async function tabWaitSet(on){
  if(!on){tabWaitOff();return}
  if(player.on)stopPlay();
  const c=ac();
  if(!c||!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia){tabWaitSay('This browser cannot use the microphone here.');tabWaitSyncUI();return}
  if(typeof stopMic==='function')stopMic();
  if(typeof nvWaitOff==='function')nvWaitOff();
  tabWaitSay('Asking for microphone…');
  let stream;
  try{stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false}})}
  catch(err){tabWaitSay(err&&err.name==='NotAllowedError'?'Microphone blocked — allow it in browser settings, then tap Wait for me again.':'No microphone found.');tabWaitSyncUI();return}
  const src=c.createMediaStreamSource(stream),an=c.createAnalyser();an.fftSize=4096;src.connect(an);
  const F=Math.max(1,Math.round(c.sampleRate/12000));
  tabWt={stream,src,an,F,buf:new Float32Array(an.fftSize),x:new Float32Array(Math.floor(an.fftSize/F)),sr:c.sampleRate/F,st:null,k:-1};
  tabWaitSyncUI();
  tabWaitSay('Wait for me is on — press Play, then play each highlighted note on your komuz.');
}
function tabWaitOff(){
  const w=tabWt;tabWt=null;
  if(w){try{w.src.disconnect()}catch(e){}w.stream.getTracks().forEach(t=>t.stop())}
  tabWaitSyncUI();tabWaitSay('');
}
function tabWaitTick(){
  if(!tabWt||!player.on||!Transport.is('tabs'))return;
  const i=tabWtIdx,n=staffNotes[i];
  if(!n||i>tabWtEnd){tabWaitSay('Well played!');tabsEnd();return}
  if(tabWt.k!==i){
    tabWt.k=i;markNow(i);
    const want=[n.m,...(n.ex||[]).map(x=>x.m)];
    const prev=[staffNotes[i-1],staffNotes[i-2]].filter(Boolean).flatMap(p=>[p.m,...(p.ex||[]).map(x=>x.m)]);
    tabWt.st=KNeck.waitStart(want,prev);
  }
  const hz=micHz(tabWt);let en=0;for(const v of tabWt.x)en+=v*v;
  tabWt.st=KNeck.waitHear(tabWt.st,hz,Math.sqrt(en/tabWt.x.length),performance.now());
  const wantNm=nm(n.m)+oct(n.m),heardNm=tabWt.st.heard!=null?nm(tabWt.st.heard)+oct(tabWt.st.heard):null;
  tabWaitSay((heardNm?'Heard '+heardNm+' · ':'')+'Play '+wantNm+(n.f!=null?' ('+(n.f===0?'open':('finger '+n.f))+' on S'+n.s+')':''));
  if(tabWt.st.done){
    tabWtIdx++;
    if(tabWtIdx>tabWtEnd){tabWaitSay('Well played!');tabsEnd();return}
  }
  Transport.timer(tabWaitTick,40);
}
if($('tabWait'))$('tabWait').onclick=()=>tabWaitSet(!tabWt);
if($('lpWait'))$('lpWait').onclick=()=>tabWaitSet(!tabWt);
document.addEventListener('visibilitychange',()=>{if(document.hidden&&tabWt)tabWaitOff()});

/* ---------- First-time "How to read tabs" tutorial ---------- */
let tutStep=0;
function tutShow(step){
  const dlg=$('tabTut');if(!dlg)return;
  tutStep=Math.max(0,Math.min(2,step));
  dlg.querySelectorAll('.tut-slide').forEach(s=>{s.hidden=Number(s.dataset.slide)!==tutStep});
  $('tutStepLbl').textContent=`Step ${tutStep+1} of 3`;
  $('tutPrev').hidden=tutStep===0;
  $('tutNext').textContent=tutStep===2?'Got it':'Next';
}
function tutOpen(){const dlg=$('tabTut');if(!dlg||dlg.open)return;tutShow(0);try{dlg.showModal()}catch(e){dlg.setAttribute('open','')}}
function tutDone(){const dlg=$('tabTut');try{localStorage.setItem('komuz-tut-seen','1')}catch(e){}if(dlg&&dlg.open)dlg.close()}
if($('tabTutBtn'))$('tabTutBtn').onclick=tutOpen;
if($('tutClose'))$('tutClose').onclick=tutDone;
if($('tutPrev'))$('tutPrev').onclick=()=>tutShow(tutStep-1);
if($('tutNext'))$('tutNext').onclick=()=>tutStep>=2?tutDone():tutShow(tutStep+1);
function tutMaybeOpen(){try{if(!localStorage.getItem('komuz-tut-seen')&&staffNotes.length)tutOpen()}catch(e){}}
/* lead: seconds of silence first (the count-in); tail: when `after` runs, in ms past the last note (a loop goes round early to keep time) */
function playRange(from,to,row,after,lead=0,tail=120){
  const c=ac();if(!c||!staffNotes.length)return;
  if(!Transport.is('tabs'))Transport.start('tabs',T=>T.onStop(tabsReset));
  player.on=true;player.row=row;icoText($('playTab'),'stop','Stop');
  staffRows.forEach((r,i)=>r.el.querySelector('.rp').innerHTML=ICO(row===i?'stop':'play'));
  updateLineUI();
  if(tabWt){tabWtIdx=from;tabWtEnd=to;tabWt.k=-1;tabWaitTick();return}
  const spb=60/Number($('tempo').value);const pos=[];let acc=0;staffNotes.forEach(n=>{pos.push(acc);acc+=n.d});
  const map=b=>player.swing?swT(b):b,tOf=b=>(map(b)-map(pos[from]))*spb+0.05+lead;
  const grid=strumGrid(staffNotes.map(n=>n.d));
  for(let i=from;i<=to;i++){const n=staffNotes[i],p=staffNotes[i-1],t=tOf(pos[i]),sl=i>from&&p&&p.sl&&p.s===n.s?dt=>glide(n.m,dt,n.s,Math.min(0.12,p.d*spb*0.5)):null;
    if(strumMode!=='pluck')stroke(n,t,pos[i],grid,sl);
    else{if(sl)sl(t);else pluck(n.m,t,n.s);(n.ex||[]).forEach(x=>pluck(x.m,t,x.s))}
    Transport.timer(()=>markNow(i),t*1000)}
  Transport.timer(after,tOf(pos[to]+staffNotes[to].d)*1000+tail);
}
function playLine(ri){
  const r=staffRows[ri];if(!r)return stopPlay();
  player.line=ri;
  playRange(r.from,r.to,ri,()=>{
    if(player.mode==='loop'){playLine(ri)}
    else if(player.mode==='section'){const sc=secOf(ri);playLine(sc&&ri<sc.to?ri+1:(sc?sc.from:ri))}
    else if(player.mode==='step'){player.count++;if(player.count<player.reps)playLine(ri);else if(ri+1<staffRows.length){player.count=0;playLine(ri+1)}else tabsEnd()}
    else tabsEnd()
  });
}
function startPlay(){
  stopPlay();player.count=0;sheetScrollY=-1;
  if(player.mode==='whole'){const from=!$('sheetView').hidden&&sheetSel!=null&&sheetSel>0&&sheetSel<staffNotes.length?sheetSel:0;playRange(from,staffNotes.length-1,null,tabsEnd)}
  else playLine(player.line);
}
function rowClicked(ri){
  if(player.on&&player.row===ri){stopPlay();renderTabs();return}
  player.line=ri;player.count=0;stopPlay();
  if(player.mode==='whole'){const r=staffRows[ri];playRange(r.from,staffNotes.length-1,null,tabsEnd)}
  else playLine(ri);
}
$('playTab').onclick=()=>{if(player.on){stopPlay();renderTabs();return}startPlay()};
$('tempo').addEventListener('input',()=>{$('tempoVal').textContent=$('tempo').value});
$('swingBtn').onclick=()=>setSwing(!player.swing);
$('modeRow').querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{player.mode=b.dataset.mode;$('modeRow').querySelectorAll('[data-mode]').forEach(x=>x.setAttribute('aria-pressed',x===b));const was=player.on;stopPlay();if(was)startPlay();updateLineUI()});
$('repRow').querySelectorAll('[data-rep]').forEach(b=>b.onclick=()=>{player.reps=Number(b.dataset.rep);$('repRow').querySelectorAll('[data-rep]').forEach(x=>x.setAttribute('aria-pressed',x===b));updateLineUI()});
function moveLine(d){const n=player.line+d;if(n<0||n>=staffRows.length)return;player.line=n;player.count=0;if(player.on){Transport.cut();playLine(n)}else updateLineUI();
  try{staffRows[n].el.scrollIntoView({block:'nearest',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'})}catch(e){}}
$('prevLine').onclick=()=>moveLine(-1);$('nextLine').onclick=()=>moveLine(1);

$('tabInput').addEventListener('input',onTabInput);
$('tabRecNo').onclick=()=>{$('tabRec').hidden=true};
$('adoptConv').onclick=()=>{if(!convToks||convToks.some(t=>t.miss))return;$('tabInput').value=convToks.map(tokText).join(' ');tabTuning={...tuning};renderTabs();saveDraft()};
$('findTabTuning').onclick=()=>{
  const {toks}=parseTab($('tabInput').value);const P=tabPitches(toks,tabTuning||tuning).map(p=>p.m);if(!P.length)return;
  const list=allTunings().map(t=>{const r=fingerMelody(P,t);return {t,r,score:r.cost+dist(t,tuning)*0.25}}).filter(x=>x.r.toks).sort((a,b)=>a.score-b.score);
  const top=list.slice(0,6).map(x=>{const n=x.r.toks.filter(t=>t.pos!=null).length;x.note=n<=1?'one position':(n-1)+' position change'+(n>2?'s':'');return x});
  renderSuggestions($('tabSugg'),top,t=>{tuning={...t};refresh()});
};

