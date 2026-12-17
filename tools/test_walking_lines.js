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

// The game side (walking-lines-game.js): pads, entering a line, a junction, auto stairs, leaving
{
  global.window = global; require(require('path').join(__dirname, '..', 'logic-core.js')); delete global.window; // puts SideScrollLogic on globalThis, as the page does
  const G = require(require('path').join(__dirname, '..', 'walking-lines-game.js'));
  const store = { v: JSON.stringify({ lines: [
    { id: 'in', from: P(10, 0, 0), to: P(14, 0, -3), camera: 'follow' },
    { id: 'up', from: P(14, 0, -3), to: P(17, 3, -3), auto: true, exitTo: true },
    { id: 'back', from: P(10, 0, 0), to: P(10.05, 0, -4) }, { id: 'bad' }],
    pads: [{ id: 'd', label: 'Go in', x: 10, half: 1, line: 'in', end: 'from' }, { id: 'x', label: 'Lost', x: 50, line: 'nope' }] }) };
  global.localStorage = { getItem: () => store.v };
  global.document = { createElement: () => ({ style: {}, addEventListener() {}, appendChild() {}, remove() {} }), body: { appendChild() {} } };
  let x = 9.5;
  const g = G.create({ x: () => x, setX: v => { x = v; }, speed: () => 1.5, active: () => true });
  ok('game: bad lines and pads are dropped', G.clean(JSON.parse(store.v)).lines.length === 3 && G.clean(JSON.parse(store.v)).pads.length === 1);
  ok('game: no pad away from the door', g.actionLabel(30) === null);
  ok('game: pad label by the door', g.actionLabel(9.5) === 'Go in');
  {
    const saved = store.v;
    store.v = JSON.stringify({ lines: [], pads: [], objects: { house: { lines: [{ id: 'in', from: P(0, 0, 0), to: P(3, 0, -3) }], pads: [{ id: 'd', label: 'Go in', x: 0, half: 1, line: 'in', end: 'from' }] } } });
    let hx = 40, px = 40;
    const h = G.create({ x: () => px, setX: v => { px = v; }, speed: () => 1, active: () => true, placed: () => [{ id: 'h1', asset: 'house', x: hx, z: 0 }, { id: 'h2', asset: 'house', x: 100, z: 2 }, { id: 'o', asset: 'tree', x: 5, z: 0 }] });
    ok('game: an object\'s pad is where its copy stands', h.actionLabel(40) === 'Go in' && h.actionLabel(100.5) === 'Go in' && h.actionLabel(0) === null);
    ok('game: Action puts her on the copy\'s line, at its depth', h.act(40.2) === true && h.onLine() === 'h1:in' && (h.update(0.016, 40), true));
    px = 41.5; for (let i = 0; i < 10; i++) h.update(0.1, px);
    ok('game: the object line runs from the copy (depth from its floor point)', Math.abs(h.view.z + 1.5) < 0.2, String(h.view.z));
    store.v = saved;
  }
  {
    const saved = store.v; let flags = {};
    store.v = JSON.stringify({ lines: [{ id: 'in', from: P(10, 0, 0), to: P(14, 0, -3) }], pads: [{ id: 'd', label: 'Go in', x: 10, half: 1, line: 'in', end: 'from', condition: { flag: 'has-key', when: 'set' } }] });
    const h = G.create({ x: () => 10, setX() {}, speed: () => 1, active: () => true, flags: () => flags });
    ok('game: a pad with an only-if is hidden until its flag is set', h.actionLabel(10) === null && h.act(10) === false);
    flags = { 'has-key': true };
    ok('game: …and offered once it is', h.actionLabel(10) === 'Go in');
    store.v = saved;
  }
  {
    const saved = store.v;
    store.v = JSON.stringify({ lines: [{ id: 'a', from: P(10, 0, 0), to: P(14, 0, -3), exitFrom: true }, { id: 'c', from: P(30, 0, 0), to: P(34, 0, -3) }],
      pads: [{ id: 'p', label: 'Go', x: 10, half: 1, line: 'a', end: 'from' }, { id: 'q', label: 'Go', x: 30, half: 1, line: 'c', end: 'from' }] });
    let hx = 10;
    const h = G.create({ x: () => hx, setX: v => { hx = v; }, speed: () => 1, active: () => true });
    h.act(10); hx = 9.9; h.update(0.016, hx);
    ok('game: an open start lets her step straight back off the end she was put on', h.onLine() === null);
    hx = 30; const c = G.create({ x: () => hx, setX: v => { hx = v; }, speed: () => 1, active: () => true });
    c.act(30); hx = 29.9; const o = c.update(0.016, hx);
    ok('game: a closed start still holds her there', c.onLine() === 'c' && o.clampX === 30);
    store.v = saved;
  }
  ok('game: Action puts her on the line without moving her', g.act(9.5) === true && g.onLine() === 'in' && x === 9.5, 'x ' + x); // no jump: she walks onto the line from where she stood
  g.update(0.05, x); // still at the start end: no junction yet
  ok('game: not thrown off the line she was put on', g.onLine() === 'in');
  x = 10.2; for (let i = 0; i < 4; i++) g.update(0.05, x);
  ok('game: she is not thrown to the start: x is hers', x === 10.2);
  x = 12; for (let i = 0; i < 14; i++) g.update(0.05, x); // her depth eases in over under half a second
  ok('game: depth and camera follow the line', Math.abs(g.view.z + 1.5) < 1e-9 && g.view.cam && Math.abs(g.view.cam.dz + 1.5) < 1e-9);
  ok('game: not forced to walk on a normal line', g.forced() === null);
  x = 14.2; const r = g.update(0.05, x);
  ok('game: one way on at the end is taken at once (the stairs)', g.onLine() === 'up' && r.clampX === undefined);
  ok('game: stairs walk her on their own, to the right', g.forced() && g.forced().dir === 1);
  x = 15.5; g.update(0.05, x);
  ok('game: height rises along the stairs', Math.abs(g.view.y - 1.5) < 1e-9 && g.support(15.5).offset > 1.4);
  x = 17.2; g.update(0.05, x);
  ok('game: the open end lets her off the line, at the end\'s level (no jump)', g.onLine() === null && Math.abs(g.view.z + 3) < 1e-9 && g.levelZ() !== null, String(g.view.z));
  x = 17.9; g.update(0.05, x);
  ok('game: …then eases back to the path as she walks on', g.view.z > -3 && g.view.z < 0 && g.support(17.9) && g.support(17.9).offset > 0);
  x = 19.3; g.update(0.05, x);
  ok('game: …and is on the path after a step or two', g.view.z === 0 && g.levelZ() === null && g.support(19.3) === null);
  {
    const saved = store.v;
    store.v = JSON.stringify({ lines: [{ id: 'r', from: P(10, 0, 0), to: P(14, 0, -3), exitTo: true, exitStay: true }, { id: 'q', from: P(30, 0, 0), to: P(34, 0, -3) }],
      pads: [{ id: 'p', label: 'Go', x: 9.4, half: 1, line: 'r', end: 'from' }] });
    let hx = 9.4;
    const h = G.create({ x: () => hx, setX: v => { hx = v; }, speed: () => 1, active: () => true });
    h.act(9.4);
    ok('game: pressed a little before the line\'s start: she stays put, then walks to it', h.onLine() === 'r' && hx === 9.4);
    for (let x = 9.4; x < 10; x += 0.1) { hx = x; h.update(0.05, hx); }
    ok('game: …no end rules or holding while she approaches', h.onLine() === 'r' && Math.abs(h.view.z) < 0.5);
    hx = 14.2; for (let i = 0; i < 12; i++) h.update(0.05, hx);
    ok('game: a line set to stay at its depth keeps it after the end', h.onLine() === null && Math.abs(h.view.z + 3) < 1e-9 && h.levelZ() === -3);
    hx = 20; h.update(0.05, hx);
    ok('game: …however far she walks on', h.levelZ() === -3 && h.view.z === -3);
    hx = 9.4; const h2 = G.create({ x: () => hx, setX: v => { hx = v; }, speed: () => 1, active: () => true });
    h2.act(9.4); hx = 8.5; h2.update(0.05, hx);
    ok('game: walking away from the line before reaching it cancels the step on', h2.onLine() === null && h2.levelZ() === null);
    store.v = saved;
  }
  ok('game: not active (editing) = no line', (() => { const h = G.create({ x: () => 10, setX() {}, speed: () => 1, active: () => false }); return h.act(9.5) === false && h.actionLabel(9.5) === null; })());
}
// Curves: points along a line and Bezier handles
{
  const bend = { id: 'bend', from: P(0, 0, 0), to: P(8, 0, 0), via: [{ x: 4, y: 0, z: -4, hx: 1.5 }] };
  const straight = { id: 's', from: P(0, 0, 0), to: P(8, 0, -4) };
  ok('curve: a line with no points or handles is straight and as before', !W.hasCurve(straight) && W.pointAt(straight, 0.5).z === -2 && Math.abs(W.length(straight) - Math.hypot(8, 4)) < 1e-9);
  ok('curve: a via point makes it a curve; ends and the point are on it', W.hasCurve(bend) && W.pointAt(bend, 0).z === 0 && W.pointAt(bend, 1).x === 8 && Math.abs(W.pointAt(bend, 0.5).z + 4) < 0.05, JSON.stringify(W.pointAt(bend, 0.5)));
  ok('curve: x is still the position along it', Math.abs(W.pointAt(bend, 0.25).x - 2) < 1e-9 && Math.abs(W.pointAt(bend, 0.75).x - 6) < 1e-9);
  ok('curve: it is longer than the straight way', W.length(bend) > 8);
  ok('curve: it goes back, then returns: slope changes sign', W.slopeAt(bend, 0.2) < 0 && W.slopeAt(bend, 0.8) > 0, W.slopeAt(bend, 0.2) + ' ' + W.slopeAt(bend, 0.8));
  ok('curve: handles that overshoot are held between the points (x never runs back)', (() => { const l = { from: P(0, 0, 0), to: P(8, 0, 0), via: [{ x: 4, y: 0, z: -3, hx: 20 }] }; let last = -1; for (let i = 0; i <= 40; i++) { const x = W.pointAt(l, i / 40).x; if (x < last - 1e-9) return false; last = x; } return true; })());
  ok('curve: a handle alone bends a line', W.hasCurve({ from: { ...P(0, 0, 0), hz: -2 }, to: P(8, 0, 0) }) && W.slopeAt({ from: { ...P(0, 0, 0), hz: -3 }, to: P(8, 0, 0) }, 0.05) < 0);
  ok('curve: outline is a polyline through it', W.outline(bend).length > 10 && W.outline(straight).length === 2);
  const Gm = require(require('path').join(__dirname, '..', 'walking-lines-game.js'));
  const c = Gm.clean({ lines: [{ id: 'a', from: { x: 0, y: 0, z: 0, hx: 1 }, to: { x: 8, y: 0, z: 0 }, via: [{ x: 4, y: 0, z: -4, hz: 0.5 }, null] }], pads: [] });
  ok('curve: saved data keeps points and handles', c.lines[0].via.length === 2 && c.lines[0].from.hx === 1 && c.lines[0].via[0].hz === 0.5 && !('hx' in c.lines[0].to));
}
console.log((failed ? '✗' : '✓') + ' walking lines: ' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
