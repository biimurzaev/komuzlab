// local preview: serves the session folder; /book.pdf streams the user's songbook PDF for testing
const http=require('http'),fs=require('fs'),path=require('path');const root=process.env.ROOT?path.resolve(process.env.ROOT):path.resolve(__dirname,'..','..');const BOOK=process.env.BOOK||'C:/Users/biimu/Downloads/-_compress.pdf';
const T={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.pdf':'application/pdf','.jpg':'image/jpeg',
  '.webmanifest':'application/manifest+json','.json':'application/json','.png':'image/png','.svg':'image/svg+xml','.css':'text/css; charset=utf-8','.ico':'image/x-icon'};
// sw.js is at the root next to the page, so its default scope covers the app (no Service-Worker-Allowed needed); PORT picks another port
const PORT=Number(process.env.PORT)||5173, NOCACHE=new Set(['.html','.js','.webmanifest']);
http.createServer((q,r)=>{if(q.method==='POST'&&q.url==='/dump'){let b='';q.on('data',c=>b+=c);q.on('end',()=>{fs.writeFileSync(path.join(root,'omr','songs-dump.json'),b);r.end('ok')});return}let u=decodeURIComponent(q.url.split('?')[0]);if(u.endsWith('/'))u+=fs.existsSync(path.join(root,u,'index.html'))?'index.html':'komuzlab.html';
  const f=u==='/book.pdf'&&BOOK?BOOK:path.join(root,u);if(!f.startsWith(root)&&f!==BOOK){r.writeHead(403);return r.end()}
  fs.stat(f,(e,s)=>{if(e){r.writeHead(404);return r.end('not found')}const x=path.extname(f);r.writeHead(200,{'Content-Type':T[x]||'application/octet-stream','Content-Length':s.size,...(NOCACHE.has(x)?{'Cache-Control':'no-cache'}:{})});fs.createReadStream(f).pipe(r)})
}).listen(PORT,()=>console.log('http://localhost:'+PORT));
