// local preview: serves the session folder; /book.pdf streams the user's songbook PDF for testing
const http=require('http'),fs=require('fs'),path=require('path');const root=path.resolve(__dirname,'..','..');const BOOK=process.env.BOOK||'C:/Users/biimu/Downloads/-_compress.pdf';
const T={'.html':'text/html; charset=utf-8','.js':'text/javascript','.pdf':'application/pdf','.jpg':'image/jpeg'};
http.createServer((q,r)=>{if(q.method==='POST'&&q.url==='/dump'){let b='';q.on('data',c=>b+=c);q.on('end',()=>{fs.writeFileSync(path.join(root,'omr','songs-dump.json'),b);r.end('ok')});return}let u=decodeURIComponent(q.url.split('?')[0]);if(u==='/')u='/komuzlab.html';
  const f=u==='/book.pdf'&&BOOK?BOOK:path.join(root,u);if(!f.startsWith(root)&&f!==BOOK){r.writeHead(403);return r.end()}
  fs.stat(f,(e,s)=>{if(e){r.writeHead(404);return r.end('not found')}r.writeHead(200,{'Content-Type':T[path.extname(f)]||'application/octet-stream','Content-Length':s.size});fs.createReadStream(f).pipe(r)})
}).listen(5173,()=>console.log('http://localhost:5173'));
