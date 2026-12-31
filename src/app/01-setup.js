(function(){
const $=id=>document.getElementById(id);
const LITE=(()=>{try{const q=new URLSearchParams(location.search).get('lite');if(q!=null){localStorage.setItem('komuz-lite',q==='0'?'0':'1');return q!=='0'}
  const v=localStorage.getItem('komuz-lite');if(v!=null)return v==='1';const n=navigator;return !!((n.deviceMemory&&n.deviceMemory<=2)||(n.hardwareConcurrency&&n.hardwareConcurrency<=4))}catch(e){return false}})();
if(LITE)document.documentElement.classList.add('lite'); // weak phones: no animations or blur, Play mode drawn at 1x, no intro on opening
/* Phosphor icon from the sprite at the top of the body; icoText puts an icon and a label in a button */
const ICO=n=>`<svg class="ic" aria-hidden="true"><use href="#i-${n}"/></svg>`;
function icoText(el,n,t){el.innerHTML=ICO(n)+(t?`<span>${t}</span>`:'')}
const NAMES=['C','D♭','D','E♭','E','F','G♭','G','A♭','A','B♭','B'];
const SOLF=['Do','Re♭','Re','Mi♭','Mi','Fa','Sol♭','Sol','La♭','La','Si♭','Si'];
let noteSys=(()=>{try{return localStorage.getItem('komuz-notes')==='abc'?'abc':'solfege'}catch(e){return 'solfege'}})();
let fingerMode=(()=>{try{return localStorage.getItem('komuz-play-mode')==='struck'?'struck':'melody'}catch(e){return 'melody'}})();
let harmonyOpt=(()=>{try{const v=localStorage.getItem('komuz-harmony');return v==null?true:v==='1'}catch(e){return true}})();
const nm=m=>(noteSys==='abc'?NAMES:SOLF)[((m%12)+12)%12]; // global note names: Do Re Mi or A B C
const so=m=>nm(m);
const SOLF_TO_ABC={'Re♭':'D♭','Mi♭':'E♭','Sol♭':'G♭','La♭':'A♭','Si♭':'B♭','Do♯':'C♯','Fa♯':'F♯','Sol♯':'G♯','Do':'C','Re':'D','Mi':'E','Fa':'F','Sol':'G','La':'A','Si':'B'};
function fmtNoteStr(s){if(!s||noteSys!=='abc')return s;return String(s).replace(/Re♭|Mi♭|Sol♭|La♭|Si♭|Do♯|Fa♯|Sol♯|Sol|Do|Re|Mi|Fa|La|Si/g,k=>SOLF_TO_ABC[k]||k)}
function fitModeOpts(o={}){return fingerMode==='struck'?{...o,playMode:'struck',harmonyFilter:harmonyOpt,chordMode:'together'}:{...o,playMode:'melody',harmonyFilter:false,chordMode:o.chordMode||'melody'}}
const oct=m=>Math.floor(m/12)-1;
const SUP={1:'¹',2:'²',3:'³'};
// strings indexed 1..3: 1 = farthest from face, 3 = nearest. The middle string (2) is always the highest.
const PRESETS=[
  {n:'Mi · La · Mi',t:{1:52,2:57,3:52}},
  {n:'Re · La · Re',t:{1:50,2:57,3:50}},
  {n:'Mi · Si · Sol',t:{1:55,2:59,3:52}},
];
const middleHighest=t=>t[2]>=t[1]&&t[2]>=t[3];
const S3_COST=1.2; // string 3 is the hardest to play: tabs use it only when strings 1 and 2 can't do it cheaply
const POSNAME=KCore.POSNAME,NAMEPOS=KCore.NAMEPOS,NECK_DOTS=KCore.NECK_DOTS,onDot=KCore.onDot,NECK_OFF=14; // neck drawn to +14 (reach of window 11)
 // 0.5,1,1.5,2,3,4,5 = 1,2,3,4,5,7,9 half-steps
const posName=w=>POSNAME[w]?({'0.5':'0.5','1':'1st','1.5':'1.5','2':'2nd','3':'3rd','4':'4th','5':'5th'}[POSNAME[w]])+' pos':'window +'+w;
const posTag=w=>POSNAME[w]||('+'+w);
const MAXOFF=12, MAXW=9;
let MELW=6;

const HOVER=matchMedia('(hover: hover) and (pointer: fine)').matches;
const KLAB={1:'QWERTYUIOP[]'.split(''),2:"ASDFGHJKL;'".split(''),3:['\\','Z','X','C','V','B','N','M',',','.','/']};
/* numpad labels on the neck for +11..+13 (string 1 keeps ] at +11) */
KLAB[1][12]='n8';KLAB[1][13]='n9';KLAB[2][11]='n4';KLAB[2][12]='n5';KLAB[2][13]='n6';KLAB[3][11]='n1';KLAB[3][12]='n2';KLAB[3][13]='n3';
const LO=44,HI=59; // La♭2 (≈104 Hz) to Si3 (≈247 Hz): Si is the safe maximum (a string snapped at Do)
let tuning={1:52,2:57,3:50};
function normT(t){if(!t)return t;t={...t};while(Math.max(t[1],t[2],t[3])>HI&&Math.min(t[1],t[2],t[3])-12>=LO-2){t[1]-=12;t[2]-=12;t[3]-=12}return t}
/* the tuning you play in: never a string above HI (a remembered Do4 would snap a string); else the nearest safe tuning */
function safeT(t){t=normT(t);if(!t||Math.max(t[1],t[2],t[3])<=HI)return t;let best=null,bd=Infinity;for(const c of allTunings()){const d=dist(c,t);if(d<bd){bd=d;best=c}}return {...best}}
let tabTuning=null;
let view='chords';
let neckMarks=[]; // {s,off,f}
let neckWindow=null;

function tuningName(t){return so(t[3])+' · '+so(t[2])+' · '+so(t[1])}
function tuningFull(t){return [3,2,1].map(k=>so(t[k])+oct(t[k])).join(' · ')}
function tuningKey(t){return t[1]+','+t[2]+','+t[3]}

