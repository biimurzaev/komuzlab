// node core/tools-embed.js komuzlab.html -> embeds core/melody.js as <script id="kcore"> before the main script
const fs=require('fs'),path=require('path');const f=process.argv[2];let h=fs.readFileSync(f,'utf8');
const src=fs.readFileSync(path.join(__dirname,'melody.js'),'utf8');if(/<\/script/i.test(src))throw new Error('</script in core');
const block='<script id="kcore">\n'+src+'\n</script>\n';const re=/<script id="kcore">[\s\S]*?<\/script>\n/;
if(re.test(h))h=h.replace(re,()=>block);else{const i=h.indexOf('<script>');if(i<0)throw new Error('no <script>');h=h.slice(0,i)+block+h.slice(i)}
fs.writeFileSync(f,h);console.log('core embedded',src.length);
