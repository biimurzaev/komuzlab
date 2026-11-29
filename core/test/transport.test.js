/* makeTransport, the one playback transport, taken from komuzlab.html between the tr-pure markers. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, '..', '..', 'komuzlab.html'), 'utf8');
const a = html.indexOf('/* tr-pure:start'), b = html.indexOf('/* tr-pure:end */');
const makeTransport = new Function(html.slice(a, b) + '\nreturn makeTransport;')();

function rig() {
  const env = { t: 5, timers: new Map(), id: 0, cut: [] };
  env.now = () => env.t;
  env.setTimer = (f, ms) => { const id = ++env.id; env.timers.set(id, { f, ms }); return id; };
  env.clearTimer = id => env.timers.delete(id);
  env.afterCut = ns => env.cut.push(ns.length);
  env.fire = id => { const x = env.timers.get(id); env.timers.delete(id); x.f(); };
  return { env, T: makeTransport(env) };
}
function node() {
  const log = [];
  const gain = { value: 1.4, cancelScheduledValues: t => log.push(['cancel', t]), setValueAtTime: (v, t) => log.push(['set', v, t]), linearRampToValueAtTime: (v, t) => log.push(['ramp', v, t]) };
  return { log, s: { stop: t => log.push(['stop', t]) }, g: { gain } };
}

test('nothing is tracked without an owner', () => {
  const { T } = rig();
  assert.equal(T.track({}, null), null);
  assert.equal(T.timer(() => {}, 10), null);
  assert.equal(T.stop(), false);
});

test('stop fades and stops every node now, clears timers, runs onStop once', () => {
  const { env, T } = rig();
  const n1 = node(), n2 = node();let stops = 0, fired = 0;
  T.start('shelf', t => { t.onStop(() => stops++); t.track(n1.s, n1.g); t.track(n2.s, n2.g); t.timer(() => fired++, 100); t.timer(() => fired++, 200); });
  assert.equal(T.owner, 'shelf');
  assert.equal(env.timers.size, 2);
  assert.equal(T.stop(), true);
  assert.equal(T.owner, null);
  assert.equal(env.timers.size, 0);
  assert.equal(fired, 0);
  assert.equal(stops, 1);
  assert.deepEqual(env.cut, [2]);
  for (const n of [n1, n2]) {
    assert.deepEqual(n.log[0], ['cancel', 5]);
    assert.deepEqual(n.log[1], ['set', 1.4, 5]);
    assert.equal(n.log[2][0], 'ramp'); assert.equal(n.log[2][1], 0); assert.ok(n.log[2][2] - 5 <= 0.05);
    assert.equal(n.log[3][0], 'stop'); assert.ok(n.log[3][1] - 5 <= 0.06);
  }
  assert.equal(T.stop(), false); // second stop is a no-op
  assert.equal(stops, 1);
});

test('starting another owner stops the current one', () => {
  const { T } = rig();
  const n = node(); const seen = [];
  T.start('tabs', t => { t.onStop(() => seen.push('tabs stopped')); t.track(n.s, n.g); });
  T.start('shelf', t => t.onStop(() => seen.push('shelf stopped')));
  assert.deepEqual(seen, ['tabs stopped']);
  assert.equal(T.owner, 'shelf');
  assert.ok(n.log.some(x => x[0] === 'stop'));
  assert.ok(T.is('shelf') && !T.is('tabs'));
});

test('end closes a finished run without silencing the last note', () => {
  const { env, T } = rig();
  const n = node(); let stops = 0;
  T.start('write', t => { t.onStop(() => stops++); t.track(n.s, n.g); t.timer(() => {}, 900); });
  assert.equal(T.end(), true);
  assert.equal(n.log.length, 0);
  assert.equal(env.timers.size, 0);
  assert.equal(stops, 1);
  assert.equal(T.owner, null);
});

test('fired timers drop out; cut keeps the owner; untrack removes a finished node', () => {
  const { env, T } = rig();
  let fired = 0; const n = node(), m = node();
  T.start('tabs');
  const id = T.timer(() => fired++, 10); T.timer(() => fired++, 20);
  env.fire(id);
  assert.equal(fired, 1); assert.equal(T.timers.length, 1);
  const untrack = T.track(n.s, n.g); T.track(m.s, m.g);
  untrack();
  assert.equal(T.cut(), 1);
  assert.equal(n.log.length, 0);
  assert.ok(m.log.some(x => x[0] === 'stop'));
  assert.equal(T.owner, 'tabs');
  assert.equal(env.timers.size, 0);
});

test('a node whose stop throws (already stopped) does not break the rest', () => {
  const { T } = rig();
  const bad = { stop() { throw new Error('InvalidStateError'); } }, n = node();
  T.start('chords', t => { t.track(bad, null); t.track(n.s, n.g); });
  T.stop();
  assert.ok(n.log.some(x => x[0] === 'stop'));
});
