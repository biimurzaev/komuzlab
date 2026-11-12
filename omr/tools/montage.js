// node tools/montage.js out.jpg scale cols img1.jpg img2.jpg ...
const fs=require('fs'),J=require('jpeg-js');const [out,sc,cols,...ins]=process.argv.slice(2);const s=+sc,C=+cols;
const ims=ins.map(f=>J.decode(fs.readFileSync(f),{useTArray:true}));
const tw=Math.round(710*s),th=Math.round(1070*s),R=Math.ceil(ims.length/C);const W=tw*C,H=th*R;const d=Buffer.alloc(W*H*4,255);
ims.forEach((im,k)=>{const ox=(k%C)*tw,oy=Math.floor(k/C)*th;for(let y=0;y<th;y++)for(let x=0;x<tw;x++){const sx=Math.min(im.width-1,Math.floor(x/s)),sy=Math.min(im.height-1,Math.floor(y/s));const si=(sy*im.width+sx)*4,di=((oy+y)*W+ox+x)*4;
 // min-pool for readability
 let v=255;for(let dy=0;dy<Math.ceil(1/s);dy++)for(let dx=0;dx<Math.ceil(1/s);dx++){const yy=Math.min(im.height-1,sy+dy),xx=Math.min(im.width-1,sx+dx);v=Math.min(v,im.data[(yy*im.width+xx)*4])}
 d[di]=d[di+1]=d[di+2]=v;if(x<2||y<2)d[di]=200,d[di+1]=0,d[di+2]=0}});
fs.writeFileSync(out,J.encode({data:d,width:W,height:H},80).data);
