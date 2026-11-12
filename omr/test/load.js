const fs=require('fs'),J=require('jpeg-js'),path=require('path');
function decode(p){const b=fs.readFileSync(path.resolve(__dirname,'..',p));if(/\.png$/i.test(p)){const {PNG}=require('pngjs');const im=PNG.sync.read(b);return {data:im.data,width:im.width,height:im.height}}return J.decode(b,{useTArray:true})}
/* grey page; optional target width (area-average resize), like the app does for photos/screenshots */
function loadGray(p,targetW){const im=decode(p);let w=im.width,h=im.height,g=new Uint8Array(w*h);
  for(let i=0;i<g.length;i++){const a=im.data[i*4+3];const v=(im.data[i*4]*299+im.data[i*4+1]*587+im.data[i*4+2]*114)/1000;g[i]=a===0?255:v|0}
  if(targetW&&targetW!==w){const s=targetW/w,W=targetW,H=Math.round(h*s),o=new Uint8Array(W*H);
    for(let y=0;y<H;y++)for(let x=0;x<W;x++){let t=0,n=0;for(let yy=Math.floor(y/s);yy<Math.min(h,Math.ceil((y+1)/s));yy++)for(let xx=Math.floor(x/s);xx<Math.min(w,Math.ceil((x+1)/s));xx++){t+=g[yy*w+xx];n++}o[y*W+x]=n?t/n:255}
    g=o;w=W;h=H}
  return {gray:g,w,h}}
module.exports={loadGray};
