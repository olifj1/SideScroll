#!/usr/bin/env node
// Light baker (pure): ray hits, surface points from UV2, and a bake of a floor with a box on it.
'use strict';
global.window = {};
require('../lights3d.js');
require('../light-bake.js');
const B = window.SideScrollLightBake, L = window.SideScrollLights3D;
let passed = 0, failed = 0;
const ok = (n, c, d = '') => { if (c) passed++; else { failed++; console.log(`✗ ${n} ${d}`); } };
const quad = (y, half) => ({ positions: new Float32Array([-half, y, -half, half, y, -half, half, y, half, -half, y, half]), normals: new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]),
  uvs2: new Float32Array([0, 1, 1, 1, 1, 0, 0, 0]), indices: new Uint16Array([0, 2, 1, 0, 3, 2]) });
function box(cx, cz, h, w) { // a closed box on y = 0 (12 triangles), positions only
  const x0 = cx - w, x1 = cx + w, z0 = cz - w, z1 = cz + w, v = [[x0, 0, z0], [x1, 0, z0], [x1, 0, z1], [x0, 0, z1], [x0, h, z0], [x1, h, z0], [x1, h, z1], [x0, h, z1]];
  const f = [0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6, 0, 5, 1, 0, 4, 5, 1, 6, 2, 1, 5, 6, 2, 7, 3, 2, 6, 7, 3, 4, 0, 3, 7, 4];
  return { positions: new Float32Array(v.flat()), indices: new Uint16Array(f) };
}
const floor = quad(0, 3), crate = box(0, 0, 1, 0.5);

const tree = B.buildTree(B.worldTriangles([floor, crate]));
ok('ray down onto the crate top is blocked', B.blocked(tree, 0, 3, 0, 0, -1, 0, 10));
ok('ray beside the crate, above the floor, is free', !B.blocked(tree, 2, 3, 2, 0, -1, 0, 2.5));
ok('short ray stops short', !B.blocked(tree, 0, 3, 0, 0, -1, 0, 1));
ok('ray sideways at the crate is blocked', B.blocked(tree, -2, 0.5, 0, 1, 0, 0, 10));
ok('ray sideways above the crate is free', !B.blocked(tree, -2, 1.5, 0, 1, 0, 0, 10));

const sp = B.surfacePoints([floor], 16);
let cov = 0; for (const m of sp.mask) cov += m;
ok('a quad filling the map covers every texel', cov === 256, String(cov));
// Texel (x=0,row=0) is the top-left: u≈0, v'≈1. The quad maps v'=1 to z = −3 (vertices 0,1 have v'=1 and z = −half).
ok('top row is the back edge', sp.pos[2] < -2.7 && sp.pos[0] < -2.7, JSON.stringify([sp.pos[0], sp.pos[2]]));
ok('bottom row is the front edge', sp.pos[(15 * 16) * 3 + 2] > 2.7);

(async () => {
  const setup = { ambient: { colour: '#ffffff', strength: 0.2 }, shadows: true, lights: [{ type: 'sun', colour: '#ffffff', strength: 1, yaw: 0, elev: 90, soft: 0 }] };
  const r = await B.bake({ receivers: [floor], occluders: [floor, crate], setup, size: 32, shadowSamples: 1, aoSamples: 0, giSamples: 0 });
  const at = (x, z) => { const col = Math.floor((x + 3) / 6 * 32), row = Math.floor((z + 3) / 6 * 32); return r.light[(row * 32 + col) * 3]; };
  ok('sun from above lights open floor (0.2 + 1)', Math.abs(at(2.5, 2.5) - 1.2) < 0.02, String(at(2.5, 2.5)));
  ok('floor under the crate is in shadow (ambient only)', Math.abs(at(0, 0) - 0.2) < 0.02, String(at(0, 0)));
  const r2 = await B.bake({ receivers: [floor], occluders: [floor, crate], setup: { ...setup, shadows: false }, size: 32, aoSamples: 0, giSamples: 0 });
  ok('shadows off lights under the crate', Math.abs(r2.light[(16 * 32 + 16) * 3] - 1.2) < 0.02);
  // Ambient occlusion darkens the floor next to the crate more than far away.
  const ao = await B.bake({ receivers: [floor], occluders: [floor, crate], setup: { ambient: { colour: '#ffffff', strength: 1 }, lights: [] }, size: 32, aoSamples: 48, aoRadius: 3, giSamples: 0 });
  const a = (x, z) => ao.light[(Math.floor((z + 3) / 6 * 32) * 32 + Math.floor((x + 3) / 6 * 32)) * 3];
  ok('occlusion: near the crate darker than far', a(0.8, 0) < a(2.8, 2.8) - 0.1, `${a(0.8, 0)} ${a(2.8, 2.8)}`);
  ok('open floor far away is nearly unoccluded', a(2.8, 2.8) > 0.9);
  // Point light above, and padding: nothing is left at 0 for a half-covered map.
  const half = { ...floor, uvs2: new Float32Array([0, 1, 0.5, 1, 0.5, 0, 0, 0]) };
  const hp = await B.bake({ receivers: [half], occluders: [half], setup: { ambient: { colour: '#ffffff', strength: 0.5 }, lights: [] }, size: 16, aoSamples: 0, giSamples: 0 });
  ok('padding fills a few texels past the island, the rest plain', Math.abs(hp.light[(5 * 16 + 9) * 3] - 0.5) < 1e-3 && hp.light[(5 * 16 + 15) * 3] === 1, `${hp.light[(5 * 16 + 9) * 3]} ${hp.light[(5 * 16 + 15) * 3]}`);
  // Smoothing: a noisy bake (one ray per light) gets calmer, and the crate's shadow edge stays.
  const noisy = { receivers: [floor], occluders: [floor, crate], setup: { ambient: { colour: '#ffffff', strength: 0.2 }, shadows: true, lights: [{ type: 'sun', colour: '#ffffff', strength: 1, yaw: 30, elev: 50, soft: 1 }] }, size: 48, shadowSamples: 2, aoSamples: 0, giSamples: 0 };
  const raw = await B.bake({ ...noisy, smooth: 0 }), sm = await B.bake({ ...noisy, smooth: 0.6 });
  const sd = (r, x0, x1, z0, z1) => { const v = []; for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) v.push(r.light[(z * 48 + x) * 3]); const m = v.reduce((a, b) => a + b) / v.length; return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length); };
  ok('smoothing calms the penumbra noise', sd(sm, 40, 47, 2, 46) <= sd(raw, 40, 47, 2, 46) + 1e-9);
  const edgeRaw = raw.light[(24 * 48 + 24) * 3], edgeSm = sm.light[(24 * 48 + 24) * 3];
  ok('smoothing keeps the lit / shadow contrast', Math.abs(sm.light[(2 * 48 + 45) * 3] - raw.light[(2 * 48 + 45) * 3]) < 0.2 && Math.abs(edgeSm - edgeRaw) < 0.5);
  const px = B.toPixels(r.light, 32, 1);
  ok('pixels: light 1.0 → 128', px[(2 * 32 + 30) * 4] === Math.round(0.6 * 255) && px[3] === 255, String(px[(2 * 32 + 30) * 4]));
  const pr = await B.bake({ receivers: [floor], occluders: [floor], setup: { ambient: { colour: '#000000', strength: 0 }, lights: [{ type: 'point', colour: '#ffffff', strength: 1, x: 0, y: 1, z: 0, radius: 5, soft: 0 }] }, size: 16, aoSamples: 0, shadowSamples: 1, giSamples: 0 });
  ok('point light: brighter under it than at the edge', pr.light[(8 * 16 + 8) * 3] > pr.light[(0 * 16 + 0) * 3] + 0.2);
  // Bounced colour: a red wall beside a white floor, sun from above-and-beside. The floor next to the wall picks up red; far away it does not.
  const wall = { positions: new Float32Array([-3, 0, -1, 3, 0, -1, 3, 6, -1, -3, 6, -1]), indices: new Uint16Array([0, 1, 2, 0, 2, 3]), albedo: [0.9, 0.1, 0.1] };
  const flr = { ...floor, albedo: [0.8, 0.8, 0.8] };
  const gset = { ambient: { colour: '#ffffff', strength: 0.1 }, shadows: true, lights: [{ type: 'sun', colour: '#ffffff', strength: 1, yaw: 0, elev: 45, soft: 0 }] };
  const gi = await B.bake({ receivers: [floor], occluders: [flr, wall], setup: gset, size: 32, shadowSamples: 1, aoSamples: 0, giSamples: 64, parts: { direct: false, ambient: false, ao: false, gi: true } });
  const at2 = (x, z) => { const k = (Math.floor((z + 3) / 6 * 32) * 32 + Math.floor((x + 3) / 6 * 32)) * 3; return [gi.light[k], gi.light[k + 1], gi.light[k + 2]]; };
  const near = at2(0, -0.8), far = at2(0, 2.8);
  ok('bounce only: floor by the wall picks up red', near[0] > near[1] * 1.5 && near[0] > 0.02, JSON.stringify(near));
  ok('bounce falls off with distance', far[0] < near[0], JSON.stringify([near, far]));
  const noGi = await B.bake({ receivers: [floor], occluders: [flr, wall], setup: gset, size: 32, shadowSamples: 1, aoSamples: 0, giSamples: 64, parts: { direct: false, ambient: false, ao: false, gi: false } });
  ok('every part switched off gives no light', noGi.light[(10 * 32 + 16) * 3] === 0);
  const onlyDirect = await B.bake({ receivers: [floor], occluders: [flr, wall], setup: gset, size: 32, shadowSamples: 1, giSamples: 64, parts: { direct: true, ambient: false, ao: false, gi: false } });
  ok('direct only: no ambient, no bounce on the floor in shade of nothing', Math.abs(onlyDirect.light[(24 * 32 + 16) * 3] - Math.sin(45 * Math.PI / 180)) < 0.03, String(onlyDirect.light[(24 * 32 + 16) * 3]));
  // Occlusion colour: occluded ambient turns towards the colour instead of black.
  const aoSet = { ambient: { colour: '#ffffff', strength: 1 }, lights: [] };
  const aoPlain = await B.bake({ receivers: [floor], occluders: [floor, crate], setup: aoSet, size: 32, aoSamples: 48, aoRadius: 3, giSamples: 0, parts: { direct: false, ambient: true, ao: true, gi: false } });
  const aoTint = await B.bake({ receivers: [floor], occluders: [floor, crate], setup: aoSet, size: 32, aoSamples: 48, aoRadius: 3, giSamples: 0, aoColour: [0.6, 0.3, 0.7], parts: { direct: false, ambient: true, ao: true, gi: false } });
  const nearC = (Math.floor(0 / 6 * 32 + 16) + 16 * 32) * 3 + 0; const k2 = (16 * 32 + 22) * 3;
  ok('occlusion colour tints the dark corners', aoTint.light[k2 + 2] > aoPlain.light[k2 + 2] + 0.05 && aoTint.light[k2 + 1] < aoTint.light[k2 + 2], `${aoPlain.light[k2 + 2]} → ${aoTint.light[k2 + 2]}`); void nearC;
  // Bounce with a picture: a wall textured half red / half blue (uv), bounce colour follows the picture.
  const T = { w: 2, h: 1, data: new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 255, 255]) };
  const tw = { positions: wall.positions, indices: wall.indices, albedo: [1, 1, 1], tex: T, uvs: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]) };
  const gt = await B.bake({ receivers: [floor], occluders: [flr, tw], setup: gset, size: 32, shadowSamples: 1, aoSamples: 0, giSamples: 96, parts: { direct: false, ambient: false, ao: false, gi: true } });
  const kl = (Math.floor((-2.5 + 3) / 6 * 0 + 0) , (Math.floor((-0.8 + 3) / 6 * 32) * 32 + Math.floor((-2 + 3) / 6 * 32)) * 3), kr = (Math.floor((-0.8 + 3) / 6 * 32) * 32 + Math.floor((2 + 3) / 6 * 32)) * 3;
  ok('bounce picks up the wall picture: red on one side, blue on the other', gt.light[kl] > gt.light[kl + 2] * 2 && gt.light[kr + 2] > gt.light[kr] * 2, JSON.stringify([[gt.light[kl], gt.light[kl + 2]], [gt.light[kr], gt.light[kr + 2]]]));
  // Ambient fill alone must not make a bounce.
  const amb = await B.bake({ receivers: [floor], occluders: [flr, wall], setup: { ...gset, lights: [] }, size: 32, shadowSamples: 1, aoSamples: 0, giSamples: 32, parts: { direct: false, ambient: false, ao: false, gi: true } });
  ok('no lights, no bounce', amb.light[(10 * 32 + 16) * 3] === 0);
  console.log(`${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
