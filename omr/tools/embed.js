// node tools/embed.js ../komuzlab.html  -> puts omr.js into <script type="text/plain" id="omr-src"> (replacing an older copy)
const fs=require('fs'),path=require('path');const f=process.argv[2];let html=fs.readFileSync(f,'utf8');
const src=fs.readFileSync(path.join(__dirname,'..','omr.js'),'utf8');if(/<\/script/i.test(src))throw new Error('omr.js contains </script');
const block='<script type="text/plain" id="omr-src">\n'+src+'\n</script>\n';
const re=/<script type="text\/plain" id="omr-src">[\s\S]*?<\/script>\n/;
if(re.test(html))html=html.replace(re,()=>block);else{const i=html.indexOf('<script>');if(i<0)throw new Error('no <script>');html=html.slice(0,i)+block+html.slice(i)}
fs.writeFileSync(f,html);console.log('embedded',src.length,'chars');
