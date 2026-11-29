const {loadGray}=require('../test/load');const OMR=require('../omr');const p=loadGray(process.argv[2]);const pg=OMR.prep(p.gray,p.w,p.h);
const {bin,w,h}=pg;console.log('angle',pg.angle);
for(let y=440;y<560;y++){let run=0,mx=0,n=0;for(let x=0;x<w;x++){if(bin[y*w+x]){run++;n++;mx=Math.max(mx,run)}else run=0}console.log(y,mx,n)}
