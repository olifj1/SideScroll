#!/usr/bin/env node
// Walking lines, junctions and routes (walking-lines.js). Pure. Run: node tools/test_walking_lines.js
'use strict';
const W = require(require('path').join(__dirname, '..', 'walking-lines.js'));
let passed = 0, failed = 0;
const ok = (n, c, d = '') => { if (c) passed++; else { failed++; console.log('✗ ' + n + ' ' + d); } };
const P = (x, y, z) => ({ x, y, z });
const road = { id: 'road', from: P(0, 0, 0), to: P(20, 0, 0), camera: 'fixed' };
const gate = { id: 'gate', label: 'Garden gate', from: P(10, 0, 0), to: P(10.1, 0, -6), camera: 'follow' }; // almost straight back
const shop = { id: 'shop', label: 'Shop door', from: P(10, 0, 0), to: P(8, 0, -4), camera: 'follow' };   // angled left
const stairs = { id: 'stairs', from: P(8, 0, -4), to: P(4, 3, -4), auto: true, camera: 'follow' };       // climbs to the left
const lines = [road, gate, shop, stairs];
ok('right line: screen direction +1', W.screenDir(road) === 1);
ok('line to the left: -1', W.screenDir(shop) === -1 && W.screenDir(stairs) === -1);
ok('straight-back line: arrow (0)', W.screenDir(gate) === 0);
ok('Right walks a right-going line on', W.stepT(road, 1, false, 1, 2) > 0 && Math.abs(W.stepT(road, 1, false, 1, 2) - 0.1) < 1e-9);
ok('Left walks a right-going line back', W.stepT(road, -1, false, 1, 2) < 0);
ok('Left walks a left-going line on', W.stepT(shop, -1, false, 1, 2) > 0 && W.stepT(shop, 1, false, 1, 2) < 0);
ok('arrow line ignores Left / Right, Action walks it', W.stepT(gate, 1, false, 1, 2) === 0 && W.stepT(gate, 0, true, 1, 2) > 0);
ok('auto line walks itself on any input, none = still', W.stepT(stairs, -1, false, 1, 2) > 0 && W.stepT(stairs, 0, false, 1, 2) === 0);
ok('pointAt: middle of the stairs', (() => { const p = W.pointAt(stairs, 0.5); return p.x === 6 && p.y === 1.5 && p.z === -4; })());
ok('pointAt clamps', W.pointAt(road, 2).x === 20 && W.pointAt(road, -1).x === 0);
ok('endOf', W.endOf(0) === 'from' && W.endOf(1) === 'to' && W.endOf(0.5) === null);
// Junctions: the road's middle is not an end; the road's end has no way on
ok('end of road: nothing further', W.atJunction(lines, road, 'to').kind === 'end');
// Gate and shop both start at the road's x = 10 but the road's own ends are at 0 and 20, so give the road a joint at 10
const road2 = { id: 'roadW', from: P(0, 0, 0), to: P(10, 0, 0) }, road3 = { id: 'roadE', from: P(10, 0, 0), to: P(20, 0, 0) };
const all = [road2, road3, gate, shop, stairs];
const j = W.atJunction(all, road2, 'to');
ok('three ways meet: a choice, labelled', j.kind === 'choice' && j.options.length === 3 && j.options.some(o => o.label === 'Garden gate'), JSON.stringify(j.options && j.options.map(o => o.label)));
const single = W.atJunction(all, shop, 'to');
ok('one way on: automatic', single.kind === 'auto' && single.next.line.id === 'stairs' && single.next.end === 'from');
ok('enter gives the joining end', W.enter(single.next).t === 0 && W.enter({ line: stairs, end: 'to' }).t === 1);
ok('camera follows only on follow lines', W.cameraFor(road, 0.5) === null && W.cameraFor(stairs, 1).y === 3);
ok('route: road to stairs through the shop door', JSON.stringify(W.route(all, 'roadW', 'stairs')) === JSON.stringify(['roadW', 'shop', 'stairs']), JSON.stringify(W.route(all, 'roadW', 'stairs')));
ok('route: none to an unconnected line', W.route([...all, { id: 'island', from: P(100, 0, 0), to: P(110, 0, 0) }], 'roadW', 'island') === null);
console.log((failed ? '✗' : '✓') + ' walking lines: ' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
