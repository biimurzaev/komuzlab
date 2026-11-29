const test=require('node:test'),assert=require('node:assert');const {loadGray}=require('./load');const OMR=require('../omr');const fs=require('fs'),path=require('path');
const STEP={C:0,D:2,E:4,F:5,G:7,A:9,B:11};
const midi=p=>{if(p==='rest')return null;if(p==='?')return '?';const m=/^([A-G])(#|b)?(\d)$/.exec(p);return 12*(+m[3]+1)+STEP[m[1]]+(m[2]==='#'?1:m[2]==='b'?-1:0)};
/* align expected [[m,b]] with got [{m,b}] (edit distance on pitch, '?' = wildcard) */
function score(exp,got){const n=exp.length,m=got.length,D=[...Array(n+1)].map(()=>new Array(m+1).fill(0));
  for(let i=0;i<=n;i++)D[i][0]=i;for(let j=0;j<=m;j++)D[0][j]=j;
  const eq=(e,g)=>e[0]==='?'||e[0]===g.m;
  for(let i=1;i<=n;i++)for(let j=1;j<=m;j++)D[i][j]=Math.min(D[i-1][j]+1,D[i][j-1]+1,D[i-1][j-1]+(eq(exp[i-1],got[j-1])?0:1));
  let i=n,j=m,pm=0,dm=0,cnt=0;while(i>0&&j>0){if(D[i][j]===D[i-1][j-1]+(eq(exp[i-1],got[j-1])?0:1)){if(exp[i-1][0]!=='?'){cnt++;if(eq(exp[i-1],got[j-1])){pm++;if(Math.abs(exp[i-1][1]-got[j-1].b)<1e-6)dm++}}i--;j--}else if(D[i][j]===D[i-1][j]+1){if(exp[i-1][0]!=='?')cnt++;i--}else j--}
  while(i>0){if(exp[i-1][0]!=='?')cnt++;i--}
  return {pitch:pm/cnt,dur:pm?dm/pm:0,cnt,got:m};
}
function run(fx){const f=JSON.parse(fs.readFileSync(path.join(__dirname,'..','fixtures',fx+'.json'),'utf8'));const p=loadGray('fixtures/'+f.page+'.jpg');const r=OMR.readPages([p]);
  const exp=[],got=[];f.staves.forEach(s=>{exp.push(...s.notes.map(([p,b])=>[midi(p),b]));got.push(...r.staves[0][s.i])});return score(exp,got)}
for(const fx of ['mash','onkay'])test(fx+': pitch >= 0.90, duration >= 0.80',()=>{const s=run(fx);console.log(fx,JSON.stringify(s));assert.ok(s.pitch>=0.9,'pitch '+s.pitch);assert.ok(s.dur>=0.8,'dur '+s.dur)});
test('ornament-only page has no music',()=>{const r=OMR.readPages([loadGray('fixtures/blank.jpg')]);assert.equal(r.pagesWithMusic,0)});
