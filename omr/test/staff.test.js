const test=require('node:test'),assert=require('node:assert');const {loadGray}=require('./load');const OMR=require('../omr');
const st=f=>{const p=loadGray(f);return OMR.findStaves(OMR.prep(p.gray,p.w,p.h))};
test('p200 has 10 staves',()=>{const s=st('fixtures/p200.jpg');assert.equal(s.length,10);s.forEach(x=>assert.ok(x.sp>=10&&x.sp<=13,'sp '+x.sp))});
test('p60 has 3 staves',()=>assert.equal(st('fixtures/p60.jpg').length,3));
test('p34 has 10 staves',()=>assert.equal(st('fixtures/p34.jpg').length,10));
test('ornament page has none',()=>assert.equal(st('fixtures/blank.jpg').length,0));
