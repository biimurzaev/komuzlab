const fs=require('fs');const buf=fs.readFileSync(process.argv[2]);const s=buf.toString('latin1');
const re=/\/DCTDecode[\s\S]{0,400}?stream\r?\n/g;let m,i=0;const want=new Set(process.argv.slice(3).map(Number));const dims=[];
while((m=re.exec(s))){const st=m.index+m[0].length;const en=s.indexOf('endstream',st);const j=buf.subarray(st,en);
 // SOF dims
 let p=2,w=0,h=0;while(p<j.length-9){if(j[p]!==0xFF){p++;continue}const mk=j[p+1];if(mk>=0xC0&&mk<=0xC2){h=j.readUInt16BE(p+5);w=j.readUInt16BE(p+7);break}p+=2+j.readUInt16BE(p+2)}
 dims.push(w+'x'+h+' '+Math.round(j.length/1024)+'K');
 if(want.has(i))fs.writeFileSync(`fixtures/p${i}.jpg`,j);i++}
console.log(i,'images');const c={};dims.forEach(d=>{const k=d.split(' ')[0];c[k]=(c[k]||0)+1});console.log(c);console.log(dims.slice(0,5));
