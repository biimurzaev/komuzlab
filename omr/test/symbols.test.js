const test=require('node:test'),assert=require('node:assert');const {loadGray}=require('./load');const OMR=require('../omr');
const cache={};function staves(f){if(!cache[f]){const p=loadGray('fixtures/'+f+'.jpg');const pg=OMR.prep(p.gray,p.w,p.h);cache[f]={pg,st:OMR.findStaves(pg)}}return cache[f]}
const ev=(f,i)=>{const {pg,st}=staves(f);return OMR.readStaff(pg,st[i])};
const chords=e=>{const n=e.filter(x=>x.t==='note'&&!x.grace);const xs=[];n.forEach(a=>{if(!xs.some(x=>Math.abs(x-a.x)<6))xs.push(a.x)});return xs.length};
test('mash staff 1: key 2 sharps',()=>{const e=ev('p34',0);assert.equal((e.find(x=>x.t==='key')||{}).sharps,2)});
test('mash staff 1: 20 stems-up note positions',()=>{const e=ev('p34',0);const up=e.filter(x=>x.t==='note'&&x.stem==='up'&&!x.grace);const xs=[];up.forEach(a=>{if(!xs.some(x=>Math.abs(x-a.x)<6))xs.push(a.x)});assert.ok(Math.abs(xs.length-20)<=1,'got '+xs.length)});
test('mash staff 1: 4 barlines',()=>{const e=ev('p34',0);assert.equal(e.filter(x=>x.t==='bar').length,4)});
test('onkay staff 1: key 3 flats',()=>{const e=ev('p39',0);assert.equal((e.find(x=>x.t==='key')||{}).sharps,-3)});
test('onkay staff 2: 17 note positions, 1 rest',()=>{const e=ev('p39',1);assert.ok(Math.abs(chords(e)-17)<=1,'got '+chords(e));assert.equal(e.filter(x=>x.t==='rest').length,1)});
