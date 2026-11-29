// node tools/crop.js fixture.jpg out.jpg x0 y0 x1 y1 scale  (coords in original pixels)
const fs=require('fs'),J=require('jpeg-js');const [f,out,a,b,c,d,s]=process.argv.slice(2);const im=J.decode(fs.readFileSync(f));
const x0=+a,y0=+b,x1=+c,y1=+d,S=+s,W=(x1-x0)*S,H=(y1-y0)*S,o=Buffer.alloc(W*H*4);
for(let y=0;y<H;y++)for(let x=0;x<W;x++){const fx=x/S+x0,fy=y/S+y0,X=Math.floor(fx),Y=Math.floor(fy),tx=fx-X,ty=fy-Y;const g=(xx,yy)=>im.data[(Math.min(im.height-1,yy)*im.width+Math.min(im.width-1,xx))*4];
 const v=(g(X,Y)*(1-tx)+g(X+1,Y)*tx)*(1-ty)+(g(X,Y+1)*(1-tx)+g(X+1,Y+1)*tx)*ty;const i=(y*W+x)*4;o[i]=o[i+1]=o[i+2]=v;o[i+3]=255}
fs.writeFileSync(out,J.encode({data:o,width:W,height:H},90).data);
