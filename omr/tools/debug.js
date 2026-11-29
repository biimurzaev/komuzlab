// node tools/debug.js fixture.jpg out.jpg [y0 y1]  -> draws binarized page with staff overlay (and events if OMR.readStaff exists)
const fs=require('fs'),J=require('jpeg-js');const {loadGray}=require('../test/load');const O=require('../omr');
const [f,out,ya,yb]=process.argv.slice(2);const p=loadGray(f);const pg=O.prep(p.gray,p.w,p.h);const {bin,w,h}=pg;
const st=O.findStaves(pg);const y0=+ya||0,y1=+yb||h,H=y1-y0;const d=Buffer.alloc(w*H*4);
for(let y=0;y<H;y++)for(let x=0;x<w;x++){const v=bin[(y+y0)*w+x]?0:255,i=(y*w+x)*4;d[i]=d[i+1]=d[i+2]=v;d[i+3]=255}
const px=(x,y,r,g,b)=>{x=Math.round(x);y=Math.round(y)-y0;if(x<0||y<0||x>=w||y>=H)return;const i=(y*w+x)*4;d[i]=r;d[i+1]=g;d[i+2]=b};
const box=(xa,ya,xb,yb,c)=>{for(let x=xa;x<=xb;x++){px(x,ya,...c);px(x,yb,...c)}for(let y=ya;y<=yb;y++){px(xa,y,...c);px(xb,y,...c)}};
st.forEach(s=>{for(let x=s.x0;x<=s.x1;x+=3)s.off.forEach(o=>px(x,s.top[x]+o,255,0,0));box(s.x0,s.top[s.x0]-4,s.x1,s.top[s.x0]+s.off[4]+4,[0,160,0]);
  if(O.readStaff){const ev=O.readStaff(pg,s,O.TEMPLATES||{});ev.forEach(e=>{const c=e.t==='note'?(e.stem==='down'?[220,0,0]:e.grace?[0,180,180]:[0,0,255]):e.t==='bar'?[0,170,0]:e.t==='rest'?[200,120,0]:[160,0,160];
    const yy=e.y!=null?e.y:s.top[e.x]+s.sp*2;box(Math.round(e.x-s.sp*0.6),Math.round(yy-s.sp*0.5),Math.round(e.x+s.sp*0.6),Math.round(yy+s.sp*0.5),c)})}});
fs.writeFileSync(out,J.encode({data:d,width:w,height:H},85).data);console.log('staves',st.length);
