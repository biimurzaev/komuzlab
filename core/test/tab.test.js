const test=require('node:test'),assert=require('node:assert');const K=require('../melody');
test('chord token parses with one duration',()=>{const {toks,errs}=K.parseTab('[1] 1¹+0², 3²');assert.deepEqual(errs,[]);const n=toks.filter(K.isNote);
  assert.equal(n.length,2);assert.equal(n[0].d,0.5);assert.equal(n[0].extra.length,1);assert.deepEqual(n[0].extra[0],{f:0,s:2});assert.equal(n[1].extra,undefined)});
test('chord token text round-trips',()=>{const {toks}=K.parseTab('[1] 1¹+0², 3²');assert.equal(toks.map(K.tokText).join(' '),'[1] 1¹+0², 3²')});
test('positions 4 and 5',()=>{assert.equal(K.parseTab('[4] 1¹').toks[0].pos,7);assert.equal(K.parseTab('[5] 1¹').toks[0].pos,9);assert.equal(K.posTag(7),'4');assert.equal(K.posTag(9),'5')});
test('older finger/string form 1/2 still parses',()=>{const {toks,errs}=K.parseTab('[1] 1/2, 0/3');assert.deepEqual(errs,[]);const n=toks.filter(K.isNote);assert.equal(n.length,2);assert.deepEqual([n[0].f,n[0].s,n[0].d],[1,2,0.5]);assert.deepEqual([n[1].f,n[1].s],[0,3])});
