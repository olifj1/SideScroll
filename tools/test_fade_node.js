// Fade nodes (fade-node.js): the clean-up, the easing and the "lowest opacity wins" rule.
const F = require('../fade-node.js');
let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { if (cond) pass++; else { fail++; console.log('✗', name, extra); } };
const near = (a, b, e = 1e-6) => Math.abs(a - b) < e;

const c = F.clean({ target: 'house', radius: 99, min: 0.9, max: 0.2, easeIn: -1, easeOut: 9 });
ok('radius is clamped', c.radius === 20);
ok('min and max are put in order', c.min === 0.2 && c.max === 0.9, JSON.stringify(c));
ok('ease times are clamped', c.easeIn === 0 && c.easeOut === 5);
ok('nothing in, nothing out', F.clean(null) === null && F.clean('x') === null);
ok('defaults fill a bare node', F.clean({}).radius === 4 && F.clean({}).min === 0.15 && F.clean({}).max === 1);

const f = F.clean({ target: 'h', radius: 4, min: 0.2, max: 1, easeIn: 0.5, easeOut: 1 });
let t = 0;
for (let i = 0; i < 25; i++) t = F.step(t, true, 0.01, f); // 0.25 s of 0.5 s
ok('halfway in after half the ease-in time', near(t, 0.5), t);
ok('opacity is halfway between max and min there', near(F.alpha(t, f), 0.6), F.alpha(t, f));
for (let i = 0; i < 100; i++) t = F.step(t, true, 0.01, f);
ok('fully in = min opacity', near(F.alpha(t, f), 0.2));
for (let i = 0; i < 50; i++) t = F.step(t, false, 0.01, f); // 0.5 s of 1 s out
ok('halfway out after half the ease-out time', near(t, 0.5), t);
for (let i = 0; i < 200; i++) t = F.step(t, false, 0.01, f);
ok('fully out = max opacity', near(F.alpha(t, f), 1));
ok('a zero ease is instant', F.step(0, true, 0.01, F.clean({ easeIn: 0 })) === 1 && F.step(1, false, 0.01, F.clean({ easeOut: 0 })) === 0);

const node = { x: 10, z: 0 };
ok('inside the radius across', F.insideOf(node, 13, 0, f));
ok('outside the radius across', !F.insideOf(node, 14.5, 0, f));
ok('depth counts', !F.insideOf(node, 10, 4.5, f) && F.insideOf(node, 10, 3.5, f));

// The runtime: a node, a player, two nodes on one target.
let px = 0, pz = 0, active = true;
const nodes = [
  { id: 'a', x: 10, z: 0, fade: { target: 'house', radius: 4, min: 0.2, max: 1, easeIn: 0.5, easeOut: 0.5 } },
  { id: 'b', x: 10, z: 0, fade: { target: 'house', radius: 4, min: 0.5, max: 1, easeIn: 0.5, easeOut: 0.5 } },
  { id: 'c', x: 50, z: 0, fade: { target: '', radius: 4 } }
];
const run = F.create({ nodes: () => nodes, playerX: () => px, playerZ: () => pz, active: () => active });
run.update(0.016);
ok('far away: untouched', run.alphaFor('house') === 1 && run.alphaFor('other') === 1);
px = 10;
for (let i = 0; i < 20; i++) run.update(0.016);
ok('walking in starts to fade it', run.alphaFor('house') < 1 && run.alphaFor('house') > 0.2, run.alphaFor('house'));
for (let i = 0; i < 100; i++) run.update(0.016);
ok('two nodes on one object: the lowest wins', near(run.alphaFor('house'), 0.2), run.alphaFor('house'));
ok('an object nothing targets is untouched', run.alphaFor('tree') === 1);
px = 40;
for (let i = 0; i < 100; i++) run.update(0.016);
ok('walking away brings it back', near(run.alphaFor('house'), 1), run.alphaFor('house'));
px = 10;
for (let i = 0; i < 100; i++) run.update(0.016);
active = false; run.update(0.016);
ok('inactive (editing): nothing is faded', run.alphaFor('house') === 1 && !run.any());
active = true; px = 10; run.update(0.016);
ok('starting inside begins already faded in (no pop when the game starts there)', run.alphaFor('house') < 0.25, run.alphaFor('house'));

// box volume: fades by the box, not the radius
{
  const F2 = F.create({ nodes: () => [{ id: 'n', x: 10, y: 0, z: 0, fade: { target: 'h', radius: 1, min: 0.2, max: 1, easeIn: 0, easeOut: 0 }, volume: { box: true, w: 10, h: 2, d: 2, yaw: 0 } }], playerX: () => 14, playerZ: () => 0.5, playerY: () => 0, active: () => true });
  F2.update(0.1); ok('inside a wide box beyond the radius fades', Math.abs(F2.alphaFor('h') - 0.2) < 1e-9);
  const F3 = F.create({ nodes: () => [{ id: 'n', x: 10, y: 0, z: 0, fade: { target: 'h', radius: 1, min: 0.2, max: 1, easeIn: 0, easeOut: 0 }, volume: { box: true, w: 10, h: 2, d: 2, yaw: 0 } }], playerX: () => 14, playerZ: () => 0.5, playerY: () => 5, active: () => true });
  F3.update(0.1); ok('above the box does not fade', F3.alphaFor('h') === 1);
}
console.log(`${fail ? '✗' : '✓'} fade node: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
