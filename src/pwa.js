
/* Offline and install (PWA), only on KomuzLab's own site. In the claude.ai artifact (sandboxed iframe), in any frame,
   on an insecure origin or where service workers do not exist, nothing here runs and the page is as before. */
/* pwa-pure:start (DOM-free, tested from core/test/pwa.test.js) */
function pwaEligible(env){
  if(!env||!env.hasSW||!env.secure||env.framed)return false;
  const h=String(env.host||'').toLowerCase();
  return !/(^|\.)(claude\.ai|claudeusercontent\.com)$/.test(h);
}
/* pwa-pure:end */
(function(){
  let framed=true;try{framed=window.top!==window.self}catch(e){framed=true}
  let ok=false;try{ok=pwaEligible({hasSW:'serviceWorker' in navigator,secure:window.isSecureContext,framed,host:location.hostname})}catch(e){}
  if(!ok)return;
  // libraries the user may not have opened online yet: the launch screen's 3D, Practice's OSMD sheet viewer, and Write's VexFlow engraver
  const WARM=['https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js','https://cdn.jsdelivr.net/npm/opensheetmusicdisplay@1.8.9/build/opensheetmusicdisplay.min.js','https://cdn.jsdelivr.net/npm/vexflow@4.2.5/build/cjs/vexflow.js'];
  const add=(tag,attrs)=>{const el=document.createElement(tag);for(const k in attrs)el.setAttribute(k,attrs[k]);document.head.appendChild(el)};
  let note=null,hideT=0;
  function show(text,action){
    if(!note){note=document.createElement('div');note.className='pwa-note';note.setAttribute('role','status');note.setAttribute('aria-live','polite');document.body.appendChild(note)}
    clearTimeout(hideT);note.textContent='';note.classList.toggle('only',!action);
    if(!action)note.insertAdjacentHTML('beforeend','<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/></svg>');
    const t=document.createElement('span');t.textContent=text;note.appendChild(t);
    if(action){const b=document.createElement('button');b.type='button';b.className='btn small';b.textContent=action.label;b.onclick=action.run;note.appendChild(b)}
    requestAnimationFrame(()=>note.classList.add('on'));
    if(!action)hideT=setTimeout(()=>{note.classList.remove('on')},5000);
  }
  function readyOnce(){
    try{if(localStorage.getItem('komuz-offline-ready')==='1')return;localStorage.setItem('komuz-offline-ready','1')}catch(e){}
    show('Ready to use offline');
  }
  let wantReload=false;
  function offerUpdate(w){show('Update available',{label:'Reload',run:()=>{wantReload=true;w.postMessage({type:'skipWaiting'})}})}
  try{
    add('link',{rel:'manifest',href:'manifest.webmanifest'});
    add('link',{rel:'apple-touch-icon',href:'icons/apple-touch-icon.png'});
    add('meta',{name:'theme-color',content:'#8A3B2E'});
    const sw=navigator.serviceWorker;
    sw.addEventListener('controllerchange',()=>{if(wantReload){wantReload=false;location.reload()}});
    sw.register('sw.js',{scope:'./'}).then(reg=>{
      if(reg.waiting&&sw.controller)offerUpdate(reg.waiting);
      reg.addEventListener('updatefound',()=>{const w=reg.installing;if(!w)return;
        w.addEventListener('statechange',()=>{if(w.state==='installed'){if(sw.controller)offerUpdate(w);else readyOnce()}})});
      sw.ready.then(r=>{const go=()=>{try{r.active&&r.active.postMessage({type:'warm',urls:WARM})}catch(e){}
          // font files are fetched per weight and script on first use; ask for the rest now so they are cached too
          // (Cyrillic for the Kyrgyz text, Geist Mono for numbers), only once this page is controlled by the worker
          try{if(sw.controller&&document.fonts)for(const f of ['400 16px Geist','500 16px Geist','600 16px Geist','400 16px "Geist Mono"','500 16px "Geist Mono"'])document.fonts.load(f,'Aa Кыргыз 123').catch(()=>{})}catch(e){}};
        'requestIdleCallback' in window?requestIdleCallback(go,{timeout:8000}):setTimeout(go,3000)});
    }).catch(()=>{});
  }catch(e){}
})();
