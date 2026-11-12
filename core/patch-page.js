// one-off: switch komuzlab.html to the melody core (Task 3). Fails loudly if any target text is missing.
const fs=require('fs');const F=process.argv[2];let h=fs.readFileSync(F,'utf8');
const rep=(a,b)=>{const n=h.split(a).length-1;if(n!==1)throw new Error((n?'ambiguous':'missing')+': '+a.slice(0,80));h=h.replace(a,()=>b)};

// positions and tab notation come from the core
rep("const POSNAME={1:'0.5',2:'1',3:'1.5',4:'2',5:'3'};\nconst NAMEPOS={'0.5':1,'1':2,'1.5':3,'2':4,'3':5};",
"const POSNAME=KCore.POSNAME,NAMEPOS=KCore.NAMEPOS; // 0.5,1,1.5,2,3,4,5 = 1,2,3,4,5,7,9 half-steps");
rep("const posName=w=>POSNAME[w]?POSNAME[w]+(POSNAME[w]==='1.5'||POSNAME[w]==='0.5'?'':POSNAME[w]==='1'?'st':POSNAME[w]==='2'?'nd':'rd')+' pos':'window +'+w;",
"const posName=w=>POSNAME[w]?({'0.5':'0.5','1':'1st','1.5':'1.5','2':'2nd','3':'3rd','4':'4th','5':'5th'}[POSNAME[w]])+' pos':'window +'+w;");
rep("  return `${t.f}<sup>${t.s}</sup>${durSuf(t.d)}${t.sl?'<b class=\"slm\">/</b>':''}`;",
"  return `${[t,...(t.extra||[])].map(n=>n.f+'<sup>'+n.s+'</sup>').join('+')}${durSuf(t.d)}${t.sl?'<b class=\"slm\">/</b>':''}`;");
rep("function tokText(t){if(t.sec!=null)return '{'+t.sec.replace(/[{}]/g,'')+'}';return t.pos!=null?'['+posTag(t.pos)+']':t.f+SUP[t.s]+durSuf(t.d)+(t.sl?'/':'')}",
"function tokText(t){return KCore.tokText(t)}");
{const a=h.indexOf('function parseTab(txt){'),b=h.indexOf('  return {toks:out,errs};\n}',a);if(a<0||b<0)throw new Error('parseTab');
 h=h.slice(0,a)+'function parseTab(txt){return KCore.parseTab(txt)}'+h.slice(b+'  return {toks:out,errs};\n}'.length)}
// fingering: the core DP (positions up to 5, string 3 avoided)
{const a=h.indexOf('function fingerMelody(pitches,t,durs,slides){'),b=h.indexOf('  return {cost:prev[bi].c,toks};\n}',a);if(a<0||b<0)throw new Error('fingerMelody');
 h=h.slice(0,a)+'function fingerMelody(pitches,t,durs,slides){return KCore.finger(pitches.map((m,i)=>({ps:[m],d:durs?durs[i]:1,sl:!!(slides&&slides[i])})),t)}'+h.slice(b+'  return {cost:prev[bi].c,toks};\n}'.length)}
// whole-song fitting: octaves only, never folds single notes
rep("function reachOf(t){return {lo:Math.min(t[1],t[2],t[3]),hi:Math.max(t[1],t[2],t[3])+MELW+3}}",
"function reachOf(t){return {lo:Math.min(t[1],t[2],t[3]),hi:Math.max(t[1],t[2],t[3])+KCore.MAXW+3}}\n/* song rows [m,beats,sec,slide,meas,chordTones?] -> core mel */\nfunction melOf(n){return n.map(x=>[Array.isArray(x[5])&&x[5].length?x[5].slice():[x[0]],x[1],x[2]||null,!!x[3]])}");
{const a=h.indexOf('function fitSong(sg,t,opts={}){'),b=h.indexOf('  return best;\n}',a);if(a<0||b<0)throw new Error('fitSong');
 h=h.slice(0,a)+"function fitSong(sg,t,opts={}){\n  const mel=sg.mel||melOf(sg.n),r=KCore.fitMelody(mel,t,{oct:opts.oct,chordMode:opts.chordMode});\n  return r.toks?{sc:r.cost,sh:12*r.oct,oct:r.oct,r:{toks:r.toks,cost:r.cost},folded:0,mel}:null;\n}"+h.slice(b+'  return best;\n}'.length)}

// song state: the melody is the core; the tab is rebuilt from it
rep("let convToks=null;","let convToks=null;\nlet songMel=null,songOct=null,chordMode='melody',lastGood=null,curOct=0,shownAsWritten=true;");
rep("function onTabInput(){$('fitNote').hidden=true;","function onTabInput(){songMel=null;songOct=null;lastGood=null;$('fitNote').hidden=true;");
{const a=h.indexOf("  const P=tabPitches(toks,tabTuning);\n  const meta=noteMeta(toks);"),b=h.indexOf("  const r={...r0,toks:decorate(r0.toks,meta)};",a);if(a<0||b<0)throw new Error('renderTabs head');
 h=h.slice(0,a)+`  const P=tabPitches(toks,tabTuning);
  const mel=songMel||KCore.melFromTab($('tabInput').value,tabTuning);
  const asWritten=!songMel&&songOct==null&&tuningKey(tabTuning)===tuningKey(tuning);shownAsWritten=asWritten;
  let fit=asWritten?{toks,oct:0}:KCore.fitMelody(mel,tuning,{oct:songOct,chordMode});let adj=null;
  if(!fit.toks&&fit.reason==='octave'&&lastGood){adj={kind:'octave'};fit={toks:lastGood,oct:curOct}}
  else if(fit.toks&&!asWritten){lastGood=fit.toks;curOct=fit.oct}
  if(fit.toks&&fit.oct&&!adj)adj={kind:'oct',sh:12*fit.oct};
  if(!fit.toks)adj={kind:fit.reason||'range'};
  renderOctRow(mel);
  const r0={toks:fit.toks,cost:fit.cost||0};
`+h.slice(b)}
rep("  const r={...r0,toks:decorate(r0.toks,meta)};","  const r={...r0};");
rep("  const same=tuningKey(tabTuning)===tuningKey(tuning);","  const same=asWritten;");
rep("  if(adj){fitN.hidden=false;fitN.textContent=adj.kind==='high'?'It doesn\\'t fit the low positions here, so every note is kept and played higher up the neck.':adj.kind==='oct'?`It doesn't fit here as written, so the whole tune is played an octave ${adj.sh<0?'lower':'higher'}${Math.abs(adj.sh)>12?' (two octaves)':''}. Same notes, same shape.`:`It doesn't fit here as written, so ${plural(adj.n,'note')} moved an octave to fit.`;tabRecFor(P)}",
"  const melP=mel.map(x=>({m:Math.max(...x[0]),d:x[1]}));\n  if(adj){fitN.hidden=false;fitN.textContent=adj.kind==='oct'?`The whole tune is played ${Math.abs(adj.sh)>12?'two octaves':'an octave'} ${adj.sh<0?'lower':'higher'} than written. Every note keeps its place in the melody.`:adj.kind==='octave'?'It doesn\\'t fit at this octave, so the last octave that fit is shown.':'It doesn\\'t fit in positions 0.5–5 at any octave in this tuning.';if(adj.kind!=='oct')tabRecFor(melP)}");
rep("  if(!r.toks){$('tabConverted').innerHTML='<span class=\"msg err\">Some notes are out of reach in this tuning.</span>';",
"  if(!r.toks){$('tabConverted').innerHTML='<span class=\"msg err\">Doesn\\'t fit in positions 0.5–5 at any octave in this tuning.</span>';");
rep("if(!same){$('staff').innerHTML='<p class=\"msg err\">This tune can\\'t be placed on '+tuningFull(tuning)+'. Pick one of the tunings above.</p>';tabRecFor(P)}return}",
"if(!same){$('staff').innerHTML='<p class=\"msg err\">This tune doesn\\'t fit '+tuningFull(tuning)+' in positions 0.5–5 at any octave. Pick one of the tunings above.</p>';tabRecFor(melP)}return}");

// staff, player and neck show every note of a chord
rep("    out.push({s:t.s,f:t.f,w:t.w,d:t.d||1,off,m:tuning[t.s]+off,showPos,sl:!!t.sl,sec});sec=null});",
"    const ex=(t.extra||[]).map(x=>{const o=x.f===0?0:t.w+x.f-1;return {s:x.s,f:x.f,off:o,m:tuning[x.s]+o}});\n    out.push({s:t.s,f:t.f,w:t.w,d:t.d||1,off,m:tuning[t.s]+off,showPos,sl:!!t.sl,sec,ex});sec=null});");
rep("      h+=`<g class=\"nt\" data-i=\"${i}\" style=\"cursor:pointer\"><circle class=\"c\"",
"      (n.ex||[]).forEach(x=>{const yy=lineY(x.s),cc=x.f?`var(--f${x.f})`:'var(--surface)';h+=`<circle cx=\"${x}\" cy=\"${yy}\" r=\"${n.d<1?9:11}\" fill=\"${cc}\" ${x.f?'':'stroke=\"var(--muted)\" stroke-width=\"1.5\"'}/><text x=\"${x}\" y=\"${yy+4}\" text-anchor=\"middle\" font-size=\"${n.d<1?10:12}\" font-weight=\"700\" fill=\"${x.f?'var(--fx)':'var(--fg)'}\" pointer-events=\"none\">${x.f}</text>`});\n      h+=`<g class=\"nt\" data-i=\"${i}\" style=\"cursor:pointer\"><circle class=\"c\"");
rep("  el.querySelectorAll('.nt').forEach(g=>g.addEventListener('click',()=>{const n=staffNotes[Number(g.dataset.i)];pluck(n.m,0,n.s);markNow(Number(g.dataset.i))}));",
"  el.querySelectorAll('.nt').forEach(g=>g.addEventListener('click',()=>{const n=staffNotes[Number(g.dataset.i)];pluck(n.m,0,n.s);(n.ex||[]).forEach(x=>pluck(x.m,0,x.s));markNow(Number(g.dataset.i))}));");
rep("  showOnNeck([{s:n.s,off:n.off,f:n.f||'○'}],n.f?n.w:null,",
"  showOnNeck([{s:n.s,off:n.off,f:n.f||'○'},...(n.ex||[]).map(x=>({s:x.s,off:x.off,f:x.f||'○'}))],n.f||(n.ex||[]).some(x=>x.f)?n.w:null,");
rep("    if(i>from&&p&&p.sl&&p.s===n.s)glide(n.m,t,n.s,Math.min(0.12,p.d*spb*0.5));else pluck(n.m,t,n.s);",
"    if(i>from&&p&&p.sl&&p.s===n.s)glide(n.m,t,n.s,Math.min(0.12,p.d*spb*0.5));else pluck(n.m,t,n.s);\n    (n.ex||[]).forEach(x=>pluck(x.m,t,x.s));");

// saving and opening keep the melody, octave and chord choice
rep("function currentSong(title){return {swing:player.swing,title,tuning:{...tuning},chords:$('chordInput').value,tab:$('tabInput').value,tabTuning:{...(tabTuning||tuning)},updated:Date.now()}}",
"function currentSong(title){const tt={...(tabTuning||tuning)};const mel=songMel||KCore.melFromTab($('tabInput').value,tt);\n  const shown=!shownAsWritten&&convToks;return {swing:player.swing,title,tuning:{...tuning},chords:$('chordInput').value,tab:shown?convToks.map(tokText).join(' '):$('tabInput').value,tabTuning:shown?{...tuning}:tt,mel,oct:songOct,chordMode,updated:Date.now()}}");
rep("function openSaved(sg){setSwing(sg.swing);",
"function openSaved(sg){songMel=sg.mel&&sg.mel.length?sg.mel:KCore.melFromTab(sg.tab||'',normT(sg.tabTuning||sg.tuning));songOct=sg.oct??null;chordMode=sg.chordMode||'melody';lastGood=null;setSwing(sg.swing);");
rep("function openLib(sg,opts={}){","function openLib(sg,opts={}){songMel=sg.mel||melOf(sg.n);songOct=null;chordMode=sg.chordMode||(songMel.some(x=>x[0].length>1)?'together':'melody');lastGood=null;");
{const a=h.indexOf('function songTextFor(sg,opts={}){'),b=h.indexOf('function uniqueTitle(',a);if(a<0||b<0)throw new Error('songTextFor');
 h=h.slice(0,a)+`function songTextFor(sg,opts={}){
  const mel=sg.mel||melOf(sg.n),cm=opts.chordMode||'melody';let useT=tuning,f=fitSong({mel},tuning,{chordMode:cm});
  if(!f){const recs=recommendFor({...sg,mel},{chordMode:cm});if(recs[0]){useT=recs[0].t;f=fitSong({mel},useT,{chordMode:cm})}}
  if(!f)return null;
  return {tab:f.r.toks.map(tokText).join(' '),tabTuning:{...useT},folded:0,mel,oct:null,chordMode:cm};
}
`+h.slice(b)}
rep("  const title=uniqueTitle(sh.title);const sg={title,n:sh.notes.map(x=>[x[0],x[1],x[2],x[3]])};",
"  const title=uniqueTitle(sh.title);const sg={title,n:sh.notes};");
rep("  const data={title,tuning:{...r.tabTuning},chords:'',tab:r.tab,tabTuning:{...r.tabTuning},updated:Date.now(),",
"  const data={title,tuning:{...r.tabTuning},chords:'',tab:r.tab,tabTuning:{...r.tabTuning},mel:r.mel,oct:null,chordMode:r.chordMode,updated:Date.now(),");
// import: no folding, no simplify options
rep("  try{const o=shOpt==='high'?{high:true}:{};const r=await addSheetAsSong(","  try{const o={};const r=await addSheetAsSong(");
{const a=h.indexOf("  if(span<=reach){box.innerHTML=`<div><b>Fits on the komuz</b>"),b=h.indexOf("    box.querySelectorAll('input').forEach(i=>i.onchange=()=>{shOpt=i.value})\n  }",a);if(a<0||b<0)throw new Error('showSheet range');
 h=h.slice(0,a)+"  const chordN=sheet.notes.filter(x=>Array.isArray(x[5])&&x[5].length>1).length;\n  box.innerHTML=span<=reach?`<div><b>Fits on the komuz</b><div class=\"meta\">The melody spans ${plural(span,'half step')}; ${tuningName(tuning)} reaches ${reach} in positions 0.5–5. Every note is kept; only the whole tune moves by octaves.</div></div>`:`<div><b>Wider than ${tuningName(tuning)} reaches</b><div class=\"meta\">The melody spans ${span} half steps; positions 0.5–5 reach ${reach}. Every note is kept, so it may not fit this tuning: the Tabs view will suggest tunings where it does.</div></div>`;\n  if(chordN)box.innerHTML+=`<div class=\"meta\">${plural(chordN,'chord')} kept. In Tabs choose Melody only or Play together.</div>`;\n  {"+h.slice(b+"    box.querySelectorAll('input').forEach(i=>i.onchange=()=>{shOpt=i.value})\n".length)}
rep("    const sg={title:sheet.title.trim()||'Imported song',n:sheet.notes.map(x=>[x[0],x[1],x[2],x[3]])};","    const sg={title:sheet.title.trim()||'Imported song',n:sheet.notes};");
rep("    let opts={keepKey:true};\n    if(shOpt==='fold')opts.fold=true;else if(shOpt==='high'){opts.high=true;opts.fold=true}\n    else if(shOpt==='tune'){const w=widestTuningFor(sg);if(w){tuning={...w};renderTuning()}opts.fold=true}\n","    let opts={keepKey:true};\n");
rep("    if(!ok){$('shMsg').className='msg err';$('shMsg').textContent='Could not fit this melody. Try another simplify option.'}",
"    if(!ok){$('shMsg').className='msg err';$('shMsg').textContent='This melody doesn\\'t fit any tuning in positions 0.5–5.'}");
rep("  // stray far-off notes (accent chords, misreads) would make the tune unplayable: fold them by octaves to within an octave of the middle\n  if(rows.length){const s_=rows.map(x=>x[0]).sort((a,b)=>a-b),med=s_[s_.length>>1];rows.forEach(x=>{while(x[0]>med+12)x[0]-=12;while(x[0]<med-12)x[0]+=12})}\n","");
// chord tones travel through the note rows (index 5)
rep("    out.push([r.m,r.b,pendSec,!!r.sl,r.meas]);pendSec=null;","    out.push([r.m,r.b,pendSec,!!r.sl,r.meas,r.ps&&r.ps.length>1?[...new Set(r.ps)].sort((a,b)=>b-a):undefined]);pendSec=null;");
rep("        if(isChord){chords++;if(lastNote&&m>lastNote.m)lastNote.m=m;if(sl&&lastNote)lastNote.sl=true;return}",
"        if(isChord){chords++;if(lastNote){lastNote.ps=(lastNote.ps||[lastNote.m]).concat(m);if(m>lastNote.m)lastNote.m=m}if(sl&&lastNote)lastNote.sl=true;return}");
// drafts keep the core too
rep("function saveDraft(){lsSet('komuz-draft',{tuning,tabTuning,chords:$('chordInput').value,tab:$('tabInput').value})}",
"function saveDraft(){lsSet('komuz-draft',{tuning,tabTuning,chords:$('chordInput').value,tab:$('tabInput').value,mel:songMel,oct:songOct,chordMode})}");
rep("if(d&&d.tuning){tuning=normT(d.tuning);","if(d&&d.tuning){songMel=d.mel||null;songOct=d.oct??null;chordMode=d.chordMode||'melody';tuning=normT(d.tuning);");
fs.writeFileSync(F,h);console.log('patched');
// mel is stored as objects (databases often reject arrays inside arrays)
h=fs.readFileSync(F,'utf8');
rep("function melOf(n){","const melPack=m=>m.map(x=>({p:x[0],b:x[1],sec:x[2]||null,sl:!!x[3]})),melUnpack=m=>Array.isArray(m)?m.map(x=>Array.isArray(x)?x:[x.p,x.b,x.sec||null,!!x.sl]):null;\nfunction melOf(n){");
rep("tabTuning:shown?{...tuning}:tt,mel,oct:songOct,chordMode,updated:Date.now()}}","tabTuning:shown?{...tuning}:tt,mel:melPack(mel),oct:songOct,chordMode,updated:Date.now()}}");
rep("function openSaved(sg){songMel=sg.mel&&sg.mel.length?sg.mel:","function openSaved(sg){songMel=sg.mel&&sg.mel.length?melUnpack(sg.mel):");
rep("tab:r.tab,tabTuning:{...r.tabTuning},mel:r.mel,oct:null,","tab:r.tab,tabTuning:{...r.tabTuning},mel:melPack(r.mel),oct:null,");
rep("function fitSong(sg,t,opts={}){\n  const mel=sg.mel||melOf(sg.n)","function fitSong(sg,t,opts={}){\n  const mel=melUnpack(sg.mel)||melOf(sg.n)");
rep("function openLib(sg,opts={}){songMel=sg.mel||melOf(sg.n);","function openLib(sg,opts={}){songMel=melUnpack(sg.mel)||melOf(sg.n);");
rep("  const mel=sg.mel||melOf(sg.n),cm=opts.chordMode||'melody';","  const mel=melUnpack(sg.mel)||melOf(sg.n),cm=opts.chordMode||'melody';");
// Octave and Chords controls (Task 4)
rep('    <div class="row" id="secRow" hidden><span class="lbl">Sections</span></div>',
'    <div class="row" id="octRow"><span class="lbl">Octave</span>\n      <button class="chip" id="octDown" aria-label="Whole song an octave lower">−</button>\n      <span class="mono" id="octVal" style="min-width:2.5em;text-align:center;font-weight:700">0</span>\n      <button class="chip" id="octUp" aria-label="Whole song an octave higher">+</button>\n      <button class="chip" id="octAuto" aria-pressed="true">Auto</button>\n      <span id="chordCtl" hidden style="display:contents"><span class="lbl" style="margin-left:10px">Chords</span>\n      <button class="chip" id="chMel" aria-pressed="true">Melody only</button>\n      <button class="chip" id="chTog" aria-pressed="false">Play together</button></span>\n    </div>\n    <div class="row" id="secRow" hidden><span class="lbl">Sections</span></div>');
rep("let songMel=null,songOct=null,chordMode='melody',lastGood=null,curOct=0,shownAsWritten=true;",
"let songMel=null,songOct=null,chordMode='melody',lastGood=null,curOct=0,shownAsWritten=true;\nfunction renderOctRow(mel){const o=songOct??curOct;$('octVal').textContent=(o>0?'+':'')+o;$('octAuto').setAttribute('aria-pressed',songOct==null);\n  const has=!!mel&&mel.some(x=>x[0].length>1);$('chordCtl').hidden=!has;$('chMel').setAttribute('aria-pressed',chordMode!=='together');$('chTog').setAttribute('aria-pressed',chordMode==='together')}\nfunction ensureMel(){if(!songMel)songMel=KCore.melFromTab($('tabInput').value,tabTuning||tuning)}\n$('octDown').onclick=()=>{ensureMel();songOct=(songOct??curOct)-1;renderTabs();saveDraft()};\n$('octUp').onclick=()=>{ensureMel();songOct=(songOct??curOct)+1;renderTabs();saveDraft()};\n$('octAuto').onclick=()=>{ensureMel();songOct=null;renderTabs();saveDraft()};\n$('chMel').onclick=()=>{ensureMel();chordMode='melody';renderTabs();saveDraft()};\n$('chTog').onclick=()=>{ensureMel();chordMode='together';renderTabs();saveDraft()};");
fs.writeFileSync(F,h);console.log('patched 2');
