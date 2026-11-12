const test=require('node:test'),assert=require('node:assert');const {loadGray}=require('./load');const OMR=require('../omr');
function rotate(g,w,h,deg){const a=deg*Math.PI/180,c=Math.cos(a),s=Math.sin(a),o=new Uint8Array(w*h).fill(255),cx=w/2,cy=h/2;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const sx=Math.round(c*(x-cx)+s*(y-cy)+cx),sy=Math.round(-s*(x-cx)+c*(y-cy)+cy);if(sx>=0&&sy>=0&&sx<w&&sy<h)o[y*w+x]=g[sy*w+sx]}return o}
test('prep doubles size',()=>{const p=loadGray('fixtures/p200.jpg');const r=OMR.prep(p.gray,p.w,p.h);assert.equal(r.w,1420);assert.equal(r.h,p.h*2)});
test('ink ratio sane',()=>{const p=loadGray('fixtures/p200.jpg');const r=OMR.prep(p.gray,p.w,p.h);let n=0;for(const v of r.bin)n+=v;const f=n/r.bin.length;assert.ok(f>0.03&&f<0.30,'ink '+f)});
test('deskew straightens a rotated page',()=>{const p=loadGray('fixtures/p200.jpg');const r=OMR.prep(rotate(p.gray,p.w,p.h,1.5),p.w,p.h);assert.ok(Math.abs(r.angle)>=1.25,'found '+r.angle);assert.ok(Math.abs(OMR.skewOf(r.bin,r.w,r.h))<=0.25,'residual')});
test('p60 straightened',()=>{const p=loadGray('fixtures/p60.jpg');const r=OMR.prep(p.gray,p.w,p.h);assert.ok(Math.abs(OMR.skewOf(r.bin,r.w,r.h))<=0.25)});
