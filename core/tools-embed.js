// node core/tools-embed.js komuzlab.html -> embeds core/melody.js as <script id="kcore">, core/score.js as <script id="kscore">, core/tablayout.js as <script id="ktablayout">, core/hum.js as <script id="khum">, core/library.js as <script id="klib"> core/cloud.js as <script id="kcloud"> and core/neckview.js as <script id="kneck"> before the main script (idempotent: an existing block is replaced)
const fs=require('fs'),path=require('path');const f=process.argv[2];let h=fs.readFileSync(f,'utf8');
const parts=[['kcore','melody.js'],['kscore','score.js'],['ktablayout','tablayout.js'],['khum','hum.js'],['klib','library.js'],['kcloud','cloud.js'],['kneck','neckview.js']];let block='';const names=[];
for(const [id,file] of parts){const src=fs.readFileSync(path.join(__dirname,file),'utf8');if(/<\/script/i.test(src))throw new Error('</script in '+file);
  block+='<script id="'+id+'">\n'+src+'\n</script>\n';names.push(id+' '+src.length)}
const re=/<script id="kcore">[\s\S]*?<\/script>\n(?:<script id="kscore">[\s\S]*?<\/script>\n)?(?:<script id="ktablayout">[\s\S]*?<\/script>\n)?(?:<script id="khum">[\s\S]*?<\/script>\n)?(?:<script id="klib">[\s\S]*?<\/script>\n)?(?:<script id="kcloud">[\s\S]*?<\/script>\n)?(?:<script id="kneck">[\s\S]*?<\/script>\n)?/;
if(re.test(h))h=h.replace(re,()=>block);else{const i=h.indexOf('<script>');if(i<0)throw new Error('no <script>');h=h.slice(0,i)+block+h.slice(i)}
fs.writeFileSync(f,h);console.log('cores embedded: '+names.join(', '));
