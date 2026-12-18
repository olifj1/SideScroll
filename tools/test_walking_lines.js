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
    ok('game: an object\'s pad is where its copy stands', h.actionLabel(40) === 'Go in' && h.actionLabel(0) === null);
    ok('game: a copy set 2 m back has its pad on the 2 m layer, not the path', h.actionLabel(100.5) === null);
    px = 40.2; h.update(0.016, px);
    ok('game: Action at the copy\'s pad sets its switch (she is not moved)', h.act(40.2) === true && h.armed() === 'h1:d' && h.onLine() === null && px === 40.2);
    px = 39.9; const held = h.update(0.016, px, -1);
    ok('game: …crossing the line\'s start puts her on; from the far side she is held at its start', h.onLine() === 'h1:in' && held.clampX === 40);
    px = 40.5; h.update(0.1, px, 1); px = 41.5; h.update(0.1, px, 1);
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
    hx = 9.8; h.update(0.016, hx); h.act(hx); hx = 10.05; h.update(0.016, hx, 1); hx = 9.9; h.update(0.016, hx, -1);
    ok('game: an open start lets her step straight back off the end she was put on', h.onLine() === null);
    ok('game: …and she stays on the layer of that end (depth 0 here)', h.view.z === 0 && h.depth() === 0);
    hx = 30; const c = G.create({ x: () => hx, setX: v => { hx = v; }, speed: () => 1, active: () => true });
    hx = 29.8; c.update(0.016, hx); c.act(hx); hx = 30.05; c.update(0.016, hx, 1); hx = 29.9; const o = c.update(0.016, hx);
    ok('game: a closed start still holds her there', c.onLine() === 'c' && o.clampX === 30);
    store.v = saved;
  }
  g.update(0.05, x);
  ok('game: Action at the pad sets the switch: she is not moved or walked', g.act(9.5) === true && g.onLine() === null && x === 9.5 && g.forced() === null);
  ok('game: the button shows the switch is set', g.actionLabel(9.6) === '✓ Go in');
  x = 9.8; g.update(0.05, x, 1);
  ok('game: still on the path until she reaches the line\'s start', g.onLine() === null);
  x = 10.03; g.update(0.05, x, 1);
  ok('game: crossing the start switches her onto the line', g.onLine() === 'in');
  ok('…her turn eases in (none yet)', Math.abs(g.yaw(1)) < 0.05 && g.towardScale() > 0.95);
  ok('…but her speed along the line is her walking speed from the first step (no speed-up as she joins)', Math.abs(g.speedScale() * Math.hypot(1, 0.75) - 1) < 1e-6, String(g.speedScale()));
  { const before = g.moved(); x = 10.23; g.update(0.05, x, 1); ok('…and the walk cycle counts the same metres per metre walked', Math.abs(g.moved() - 0.2 * Math.hypot(1, 0.75)) < 1e-3, String(g.moved())); }
  g.update(0.05, x); // still at the start end: no junction yet
  ok('game: not thrown off the line she was put on', g.onLine() === 'in');
  x = 12; g.update(0.05, x);
  ok('game: depth and camera follow the line', Math.abs(g.view.z + 1.5) < 1e-9 && g.view.cam && Math.abs(g.view.cam.dz + 1.5) < 1e-9);
  ok('game: not forced to walk on a normal line', g.forced() === null);
  ok('game: on the line her body faces along it, the turn toward the camera faded (cos² of the line\'s angle)', Math.abs(g.towardScale() - 0.64) < 1e-3 && Math.abs(Math.abs(g.yaw(1)) - Math.atan(0.75)) < 1e-6, String(g.towardScale()));
  x = 12.4; g.update(0.05, x);
  ok('game: the walk cycle counts real metres along the line (across and in depth)', Math.abs(g.moved() - 0.5) < 1e-6, String(g.moved()));
  x = 12; g.update(0.05, x);
  ok('game: slower across the screen where the line goes back (same speed along it)', Math.abs(g.speedScale() - 1 / Math.hypot(1, 0.75)) < 1e-3, String(g.speedScale()));
  x = 14.2; const r = g.update(0.05, x);
  ok('game: one way on at the end is taken at once (the stairs)', g.onLine() === 'up' && r.clampX === undefined);
  ok('game: stairs walk her on their own, to the right', g.forced() && g.forced().dir === 1);
  ok('game: a line has no floor of its own (height is the ground / collision under her)', g.support === undefined && g.view.y === 0);
  x = 17.2; g.update(0.05, x);
  ok('game: the open end lets her off the line', g.onLine() === null);
  ok('game: …and she stays at that end\'s depth (a layer), no pop back to 0', g.view.z === -3 && g.depth() === -3);
  x = 25; g.update(0.05, x, 1);
  ok('game: walking on along the layer keeps the depth', g.view.z === -3);
  ok('game: pads on the 0 m layer are not offered at -3 m', g.actionLabel(9.5) === null && g.act(9.5) === false);
  ok('game: her layer is saved', JSON.stringify(g.saved()) === JSON.stringify({ z: -3 }), JSON.stringify(g.saved()));
  {
    let rx = 25; const re = G.create({ x: () => rx, setX: v => { rx = v; }, speed: () => 1, active: () => true });
    re.restore({ z: -3 }); re.update(0.016, rx);
    ok('game: …and restored on reload', re.depth() === -3 && re.view.z === -3);
    rx = 12; const ro = G.create({ x: () => rx, setX: v => { rx = v; }, speed: () => 1, active: () => true });
    ro.restore({ line: 'in', z: -1.5 }); ro.update(0.016, rx);
    ok('game: on a line when saved = back on that line', ro.onLine() === 'in' && Math.abs(ro.view.z + 1.5) < 1e-9);
  }
  {
    const saved = store.v;
    // a pad on the -3 m layer: leads from the line end that is at -3 m
    store.v = JSON.stringify({ lines: [{ id: 'out', from: P(30, 0, -3), to: P(34, 0, 0), exitTo: true }], pads: [{ id: 'b', label: 'Back', x: 30, half: 1, line: 'out', end: 'from' }] });
    let lx = 30; const h = G.create({ x: () => lx, setX: v => { lx = v; }, speed: () => 1, active: () => true });
    h.update(0.016, lx);
    ok('game: a pad whose line end is at -3 m is not offered on the 0 m layer', h.actionLabel(30) === null);
    h.restore({ z: -3 }); h.update(0.016, lx);
    ok('game: …but is on the -3 m layer', h.actionLabel(30) === 'Back');
    store.v = saved;
  }
  {
    const saved = store.v;
    // a line running to the left with an open start: she comes at it from the left, walking right
    store.v = JSON.stringify({ lines: [{ id: 'L', from: P(20, 0, 0), to: P(16, 0, -3), exitFrom: true }], pads: [{ id: 'p', label: 'Go', x: 20, half: 1.5, line: 'L', end: 'from' }] });
    let lx = 18.7; const h = G.create({ x: () => lx, setX: v => { lx = v; }, speed: () => 1, active: () => true });
    h.update(0.05, lx);
    ok('left-running line: pad offered approaching from the left', h.actionLabel(lx) === 'Go');
    h.act(lx); lx = 19.9; h.update(0.05, lx, 1);
    ok('left-running line: set, still walking the path', h.onLine() === null && h.armed() === 'p');
    lx = 20.04; const o = h.update(0.05, lx, 1);
    ok('left-running line: crossing its start from the far side switches her on and holds her there', h.onLine() === 'L' && o.clampX === 20, String(h.onLine()));
    lx = 20.1; const o2 = h.update(0.05, lx, 1);
    ok('left-running line: still holding Right keeps her held (no stepping off)', h.onLine() === 'L' && o2.clampX === 20);
    lx = 19; h.update(0.05, lx, -1);
    ok('left-running line: Left walks her along it', h.onLine() === 'L' && h.view.z < 0);
    lx = 17.6; h.update(0.05, lx, -1);
    ok('…fully on the line after the short ease', Math.abs(h.view.z + 1.8) < 1e-6 && Math.abs(Math.abs(h.yaw(-1)) - Math.atan(0.75)) < 1e-6, String(h.view.z));
    lx = 15.9; h.update(0.05, lx, -1);
    ok('left-running line: the far end holds her (closed)', h.onLine() === 'L');
    lx = 20.1; h.update(0.05, lx, 1); lx = 19.2; h.update(0.05, lx, -1); h.act(lx); lx = 19.2; h.update(0.05, lx, 0);
    ok('already out along the line when set: she joins it where she stands (no walking back to its start)', h.onLine() === 'L', String(h.onLine()));
    lx = 20.1; h.update(0.05, lx, 1);
    lx = 20.1; h.update(0.05, lx, 1);
    ok('left-running line: she can walk back to the start and off it', h.onLine() === null && h.depth() === 0);
    store.v = saved;
  }
  {
    const saved = store.v;
    store.v = JSON.stringify({ lines: [{ id: 'a', from: P(10, 0, 0), to: P(14, 0, -3) }], pads: [{ id: 'p', label: 'Go', x: 10, half: 1, line: 'a', end: 'from' }] });
    let sx = 9.2; const h = G.create({ x: () => sx, setX: v => { sx = v; }, speed: () => 1, active: () => true });
    h.update(0.05, sx); h.act(sx);
    ok('switch: Action again clears it', h.armed() === 'p' && (h.act(sx), h.armed() === null) && h.actionLabel(sx) === 'Go');
    h.act(sx); sx = 8; h.update(0.05, sx, -1);
    ok('switch: walking out of the pad clears it', h.armed() === null);
    sx = 9.5; h.update(0.05, sx, 1); sx = 10.2; h.update(0.05, sx, 1);
    ok('switch: …so walking past the line\'s start stays on the path', h.onLine() === null && h.depth() === 0);
    store.v = saved;
  }
  {
    const saved = store.v;
    // road at 0, house at -6: a Go pad on the road, an auto pad at the house end that takes her back
    store.v = JSON.stringify({ lines: [{ id: 'g', from: P(10, 0, 0), to: P(14, 0, -6), camera: 'follow', exitFrom: true, exitTo: true }],
      pads: [{ id: 'go', label: 'Garden', x: 10, half: 0.8, line: 'g', end: 'from' }, { id: 'back', label: '', x: 14, half: 0.8, line: 'g', end: 'to', auto: true }] });
    let gx = 9; const h = G.create({ x: () => gx, setX: v => { gx = v; }, speed: () => 1, active: () => true });
    h.update(0.05, gx);
    ok('auto pad: no button for it', h.actionLabel(14) === null);
    gx = 14.5; h.update(0.05, gx); gx = 13.5; h.update(0.05, gx);
    ok('auto pad: walking past it on the road (0 m) does nothing', h.onLine() === null && h.depth() === 0);
    gx = 9.5; h.update(0.05, gx); h.act(gx); gx = 10.2; h.update(0.05, gx, 1); gx = 12; h.update(0.05, gx, 1); gx = 14.3; h.update(0.05, gx, 1);
    ok('auto pad: walks the line to the house layer and steps off there', h.onLine() === null && h.depth() === -6);
    gx = 14.6; h.update(0.05, gx, 1);
    ok('auto pad: stepping off onto it does not take her straight back', h.onLine() === null && h.depth() === -6);
    gx = 15.5; h.update(0.05, gx, 1); gx = 17; h.update(0.05, gx, 1);
    ok('auto pad: walking on along the house layer', h.onLine() === null && h.depth() === -6);
    { // the reported case: on the house layer, walking past the end pad towards the house (the line's own way out) — no slow-down, no snag
      let wx = 12; const w = G.create({ x: () => wx, setX: v => { wx = v; }, speed: () => 1, active: () => true });
      w.restore({ z: -6 }); w.update(0.05, wx);
      let caught = false, slowed = false;
      for (wx = 12.2; wx <= 16; wx += 0.2) { w.update(0.05, wx, 1); if (w.onLine()) caught = true; if (w.speedScale() < 1) slowed = true; }
      ok('auto pad: walking past it towards the house on the 6 m layer never catches or slows her', !caught && !slowed && w.depth() === -6);
    }
    gx = 14.7; h.update(0.05, gx, -1);
    gx = 13.98; h.update(0.05, gx, -1);
    ok('auto pad: walking back across the line\'s end (out of the house) switches her onto it', h.onLine() === 'g', String(h.onLine()));
    gx = 13.5; h.update(0.05, gx, -1); gx = 11; h.update(0.05, gx, -1); gx = 9.9; h.update(0.05, gx, -1);
    ok('auto pad: …back to the road', h.onLine() === null && h.depth() === 0);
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
{ // route lines (19 Dec): free shape, walked end to end
  const U = { id: 'u', route: true, camera: 'follow', from: P(0, 0, 0), via: [P(6, 2, 0), P(6, 3, -2)], to: P(0, 5, -2) };
  ok('route: no screen direction (never left / right)', W.screenDir(U) === 0 && W.screenDir({ from: P(0, 0, 0), to: P(5, 0, 0) }) === 1);
  ok('route: it is longer than the straight way', W.length(U) > 6);
  const a = W.pointAt(U, 0), b = W.pointAt(U, 1), mid = W.pointAt(U, 0.5);
  ok('route: ends are the end points', Math.abs(a.x) < 1e-9 && Math.abs(b.x) < 1e-9 && Math.abs(b.z + 2) < 1e-9 && Math.abs(b.y - 5) < 1e-9);
  let maxX = -1, xs = []; for (let i = 0; i <= 40; i++) { const q = W.pointAt(U, i / 40); xs.push(q.x); maxX = Math.max(maxX, q.x); }
  ok('route: x runs out and back (a U)', maxX > 5 && xs[40] < xs[20] && xs[20] > xs[0]);
  let steps = []; for (let i = 1; i <= 40; i++) { const p = W.pointAt(U, (i - 1) / 40), q = W.pointAt(U, i / 40); steps.push(Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z)); }
  ok('route: equal steps in t are about equal distance (walked at one speed)', Math.max(...steps) / Math.min(...steps) < 2.2, steps.map(v => v.toFixed(2)).join(' '));
  ok('route: heading is a unit step, forward then back', Math.abs(Math.hypot(W.pointAt(U, 0.1).tx, W.pointAt(U, 0.1).tz) - 1) < 1e-9 && W.pointAt(U, 0.05).tx > 0 && W.pointAt(U, 0.95).tx < 0);
  ok('route: outline is the curve', W.outline(U).length > 10 && W.outline({ id: 's', route: true, from: P(0, 0, 0), to: P(5, 0, 0) }).length >= 2);
  const Gm = require(require('path').join(__dirname, '..', 'walking-lines-game.js'));
  ok('route: saved data keeps the flag, other lines gain nothing', Gm.clean({ lines: [{ id: 'r', route: true, from: P(0, 0, 0), to: P(1, 0, 1) }, { id: 'n', from: P(0, 0, 0), to: P(1, 0, 1) }] }).lines.map(l => !!l.route).join() === 'true,false' && !('route' in Gm.clean({ lines: [{ id: 'n', from: P(0, 0, 0), to: P(1, 0, 1) }] }).lines[0]));
  // the game walks her along it: her x comes from the path
  let x = 0;
  global.localStorage = { getItem: () => JSON.stringify({ lines: [U], pads: [{ id: 'p', label: 'Up', x: 0, half: 1, line: 'u', end: 'from', auto: true }] }), setItem() {} };
  const h = Gm.create({ x: () => x, setX() {}, speed: () => 1, active: () => true });
  x = -0.5; h.update(0.016, x, 0); x = 0.5; h.update(0.016, x, 1); // across the pad's line end: switched on
  let seen = [], xmax = 0, guard = 0, faces = new Set();
  while (guard++ < 4000) { const o = h.update(0.05, x, 0); if (o.clampX !== undefined) { x = o.clampX; xmax = Math.max(xmax, x); seen.push(x); const f = h.forced(); if (f && f.face) faces.add(f.face); } if (!h.onLine?.() && guard > 5) break; if (o.clampX === undefined && guard > 5) break; if (guard > 3000) break; }
  ok('route: it faces right going out and left coming back', faces.has(1) && faces.has(-1), [...faces].join());
  ok('route: in the game x goes out and comes back', xmax > 5 && Math.abs(x) < 1.5, 'xmax ' + xmax + ' x ' + x);
}
console.log((failed ? '✗' : '✓') + ' walking lines: ' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
