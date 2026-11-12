const {loadGray}=require('../test/load');const OMR=require('../omr');const p=loadGray(process.argv[2]);const pg=OMR.prep(p.gray,p.w,p.h);
const {bin,w,h}=pg;const out=[];
for(let y=0;y<h-1;y++){let run=0,tot=0;const r=y*w;for(let x=0;x<=w;x++){if(x<w&&bin[r+x])run++;else{if(run>=20)tot+=run;run=0}}if(tot>w*0.25)out.push(y+':'+tot)}
console.log(out.join(' '));
