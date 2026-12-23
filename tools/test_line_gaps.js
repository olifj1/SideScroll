// node tools/test_line_gaps.js — line-gaps.js (pure) with the real walking-lines runtime: a moved house, then joined again.
const G = require('../line-gaps.js'), Game = require('../walking-lines-game.js');
let pass = 0, fail = 0; const ok = (n, v) => { v ? pass++ : fail++; if (!v) console.log('✗', n); };
const make = () => ({ lines: [{ id: 'w1', name: 'Road', from: { x: -7, y: 0, z: 0, hx: -2 }, to: { x: -15, y: 0, z: -6 }, via: [{ x: -12.5, y: 0, z: -5.4, hx: -3, hz: -1 }], camera: 'follow', exitFrom: true, exitTo: true },
  { id: 'w2', from: { x: 33, y: 0, z: 0 }, to: { x: 35, y: 0, z: -2 }, exitFrom: true, exitTo: true }],
  pads: [{ id: 'p', label: 'Road', x: -15, half: 0.8, line: 'w1', end: 'to', auto: true }],
  objects: { house: { lines: [{ id: 'stairs', route: true, from: { x: -0.3, y: 0.4, z: 1 }, to: { x: 1.2, y: 4, z: 1 } }], pads: [] } } });
const at = z => [{ id: 'h1', asset: 'house', x: -25.6, z: -6.9 + z }, { id: 'tree', asset: 'tree', x: -20, z: -6 }];
const walk = (data, start) => { // walks right from the house: does she reach the main path (depth 0)?
  global.localStorage = { getItem: () => JSON.stringify(data) }; let x = -20;
  const g = Game.create({ placed: () => [], flags: () => ({}), x: () => x, speed: () => 1.4, active: () => true });
  g.restore({ z: start });
  for (let i = 0; i < 900; i++) { x += 0.02; const r = g.update(1 / 60, x, 1); if (r.clampX !== undefined) x = r.clampX; }
  return g.depth() === 0;
};
ok('as built: nothing to report', G.find(make(), at(0)).length === 0 && walk(make(), -5.9));
ok('a small move still meets', G.find(make(), at(0.4)).length === 0 && walk(make(), -5.5));
for (const dz of [1, 2.5, -1]) {
  const d = make(), gaps = G.find(d, at(dz)), g = gaps[0];
  ok(`moved ${dz}: one gap, the road's far end`, gaps.length === 1 && g.line === 'w1' && g.end === 'to' && g.own === 'stairs' && Math.abs(g.to - (-5.9 + dz)) < 1e-9);
  ok(`moved ${dz}: she misses the road`, !walk(d, -5.9 + dz));
  G.move(d.lines[0], g.end, g.to);
  ok(`moved ${dz}: joined, she reaches the main path and nothing is reported`, walk(d, -5.9 + dz) && G.find(d, at(dz)).length === 0);
  ok(`moved ${dz}: the main path end stays, the curve keeps its shape`, d.lines[0].from.z === 0 && Math.abs(d.lines[0].via[0].z / d.lines[0].to.z - 0.9) < 0.01);
}
ok('upstairs line ends are another floor', G.find({ ...make(), lines: [{ id: 'w', from: { x: -7, y: 0, z: 0 }, to: { x: -15, y: 4, z: -6 } }], objects: { house: { lines: [{ id: 's', from: { x: 0, y: 0, z: 1 }, to: { x: 1, y: 0, z: 1 } }], pads: [] } } }, at(1)).length === 0);
ok('no object lines: nothing', G.find({ lines: make().lines, pads: [] }, at(1)).length === 0 && G.find(null, []).length === 0);
console.log(`${fail ? '✗' : '✓'} line gaps: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
