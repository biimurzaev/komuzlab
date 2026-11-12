// fixes from the final review (komuzlab.html outside the embedded <script id="kcore">)
const fs=require('fs');const F=process.argv[2];let h=fs.readFileSync(F,'utf8');
// work only on the main page script, never inside the embedded core
const coreEnd=h.indexOf('</script>',h.indexOf('<script id="kcore">'))+9;let head=h.slice(0,coreEnd),body=h.slice(coreEnd);
const rep=(a,b)=>{const n=body.split(a).length-1;if(n!==1)throw new Error((n?'ambiguous':'missing')+': '+a.slice(0,90));body=body.replace(a,()=>b)};
// 1. the page's own tab reader -> the core's (understands + chords and the older 1/2 form)
{const a=body.indexOf('function parseTab(txt){'),b=body.indexOf('  return {toks:out,errs};\n}',a);if(a<0||b<0)throw new Error('page parseTab');
 body=body.slice(0,a)+'function parseTab(txt){return KCore.parseTab(txt)}'+body.slice(b+'  return {toks:out,errs};\n}'.length)}
// 2. a remembered tab only counts for the tuning it was made for
rep("let songMel=null,songOct=null,chordMode='melody',lastGood=null,curOct=0,shownAsWritten=true;",
"let songMel=null,songOct=null,chordMode='melody',lastGood=null,lastGoodKey='',curOct=0,shownAsWritten=true,octMiss=false;");
rep("  if(!fit.toks&&fit.reason==='octave'&&lastGood){adj={kind:'octave'};fit={toks:lastGood,oct:curOct}}\n  else if(fit.toks&&!asWritten){lastGood=fit.toks;curOct=fit.oct}",
"  octMiss=!fit.toks&&fit.reason==='octave';\n  if(octMiss&&lastGood&&lastGoodKey===tuningKey(tuning)){adj={kind:'octave'};fit={toks:lastGood,oct:curOct}}\n  else if(octMiss){adj={kind:'octave0'}}\n  else if(fit.toks&&!asWritten){lastGood=fit.toks;lastGoodKey=tuningKey(tuning);curOct=fit.oct}");
rep("  if(!fit.toks)adj={kind:fit.reason||'range'};","  if(!fit.toks&&!adj)adj={kind:fit.reason||'range'};");
rep(":adj.kind==='octave'?'It doesn\\'t fit at this octave, so the last octave that fit is shown.':",
":adj.kind==='octave'?'It doesn\\'t fit at this octave, so the last octave that fit is shown.':adj.kind==='octave0'?'It doesn\\'t fit at this octave. Press Auto, or try the other direction.':");
// 3. saving stores the octave actually shown
rep("tabTuning:shown?{...tuning}:tt,mel:melPack(mel),oct:songOct,chordMode,updated:Date.now()}}",
"tabTuning:shown?{...tuning}:tt,mel:melPack(mel),oct:octMiss?(lastGood?curOct:null):songOct,chordMode,updated:Date.now()}}");
// 4. older songs (no saved melody): the tab stays the source, so your own fingering shows in its own tuning
rep("function openSaved(sg){songMel=sg.mel&&sg.mel.length?melUnpack(sg.mel):KCore.melFromTab(sg.tab||'',normT(sg.tabTuning||sg.tuning));",
"function openSaved(sg){songMel=sg.mel&&sg.mel.length?melUnpack(sg.mel):null;lastGoodKey='';curOct=0;");
// 5. typing a new tab starts fresh: octave and chord choice don't carry over
rep("function onTabInput(){songMel=null;songOct=null;lastGood=null;","function onTabInput(){songMel=null;songOct=null;lastGood=null;lastGoodKey='';curOct=0;");
// 6. a library/sheet tune that doesn't fit leaves the current song alone
rep("function openLib(sg,opts={}){songMel=melUnpack(sg.mel)||melOf(sg.n);songOct=null;chordMode=sg.chordMode||(songMel.some(x=>x[0].length>1)?'together':'melody');lastGood=null;",
"function openLib(sg,opts={}){const prevSong={songMel,songOct,chordMode,lastGood,lastGoodKey,curOct};songMel=melUnpack(sg.mel)||melOf(sg.n);songOct=null;chordMode=sg.chordMode||(songMel.some(x=>x[0].length>1)?'together':'melody');lastGood=null;lastGoodKey='';curOct=0;");
rep("  if(!use){MELW=6;$('libMsg').className='msg err';",
"  if(!use){({songMel,songOct,chordMode,lastGood,lastGoodKey,curOct}=prevSong);MELW=6;$('libMsg').className='msg err';");
fs.writeFileSync(F,head+body);console.log('review fixes applied');
