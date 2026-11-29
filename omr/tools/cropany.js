// node tools/cropany.js in.(png|jpg) out.jpg x0 y0 x1 y1 scale
const fs=require('fs'),J=require('jpeg-js');const [f,out,a,b,c,d,s]=process.argv.slice(2);let im;
if(/png$/i.test(f)){const {PNG}=require('pngjs');im=PNG.sync.read(fs.readFileSync(f))}else im=J.decode(fs.readFileSync(f));
const x0=+a,y0=+b,x1=+c,y1=+d,S=+s,W=Math.round((x1-x0)*S),H=Math.round((y1-y0)*S),o=Buffer.alloc(W*H*4);
for(let y=0;y<H;y++)for(let x=0;x<W;x++){const X=Math.min(im.width-1,Math.floor(x/S+x0)),Y=Math.min(im.height-1,Math.floor(y/S+y0)),i=(Y*im.width+X)*4,k=(y*W+x)*4;o[k]=im.data[i];o[k+1]=im.data[i+1];o[k+2]=im.data[i+2];o[k+3]=255}
fs.writeFileSync(out,J.encode({data:o,width:W,height:H},90).data);
