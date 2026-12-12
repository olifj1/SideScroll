#!/usr/bin/env node
// 3D bodies (shapes3d.js): shapes, cleaning, posing. Pure, no browser. Run: node tools/test_shapes3d.js
'use strict';
const path = require('path');
global.window = {};
require(path.join(__dirname, '..', 'biped-rig.js'));
require(path.join(__dirname, '..', 'shapes3d.js'));
const S = window.SideScrollShapes3D, R = window.GameHubWalkRig;
let passed = 0, failed = 0;
const ok = (name, cond, detail = '') => { if (cond) passed++; else { failed++; console.log(`✗ ${name} ${detail}`); } };
const finite = arr => Array.from(arr).every(Number.isFinite);

// Shapes: finite, indices in range, closed shapes wound outwards (signed volume > 0).
const volume = m => { let v = 0; const P = m.positions, I = m.indices; for (let t = 0; t < I.length; t += 3) { const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
  v += (P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c])) / 6; } return v; };
for (const [name, mesh, closed] of [['limb', S.shapes.limb(.04, .03, .2), true], ['ball', S.shapes.ball(.1, .12, .08), true], ['box', S.shapes.box(.1, .2, .05, .5), true],
  ['sharp box', S.shapes.box(.1, .2, .05, 0), true], ['cone', S.shapes.cone(.1, .05, .2), false]]) {
  ok(`${name}: finite`, finite(mesh.positions) && finite(mesh.normals) && finite(mesh.uvs));
  ok(`${name}: indices in range`, Math.max(...mesh.indices) < mesh.positions.length / 3);
  ok(`${name}: uvs 0–1`, Array.from(mesh.uvs).every(u => u >= -1e-6 && u <= 1 + 1e-6));
  if (closed) ok(`${name}: wound outwards`, volume(mesh) > 0, `volume ${volume(mesh)}`);
}

// Cleaning: unknown values fall back, numbers are clamped, a cleaned body cleans to itself.
const dirty = { enabled: 1, shoulder: 9, toward: 'x', parts: [{ shape: 'blob', bone: 'tail', r1: -3, colour: 'red' }, null, { shape: 'limb', bone: 'upperArm.L', mirror: true, texture: { kind: 'indexeddb', id: 'image-abcd1234' }, map: 'front' }] };
const clean = S.clean(dirty);
ok('clean: on', clean.enabled === true);
ok('clean: shoulder clamped', clean.shoulder === 0.5);
ok('clean: toward default', clean.toward === 0);
ok('clean: bad part fixed', clean.parts.length === 2 && clean.parts[0].shape === 'ball' && clean.parts[0].bone === 'spine' && clean.parts[0].colour === '#d8d0c4');
ok('clean: texture kept', clean.parts[1].texture?.id === 'image-abcd1234' && clean.parts[1].map === 'front');
ok('clean: idempotent', JSON.stringify(S.clean(clean)) === JSON.stringify(clean));
ok('clean: null', S.clean(null) === null && !S.isOn(null));

// Posing the shape person on the default rest rig.
const body = S.starter(), rig = R.DEFAULT_REST_RIG, g = R.geometry(R.restPose(rig), rig);
const items = S.pose(body, g, true);
const mirrored = body.parts.filter(p => p.mirror).length;
ok('pose: every part drawn (mirrored twice)', items.length === body.parts.length + mirrored, `${items.length}`);
ok('pose: finite matrices', items.every(i => finite(i.matrix)));
const at = (name, bone) => S.M.point(items.find(i => i.part.name === name && i.bone === bone).matrix, [0, 0, 0]);
const l = at('Thigh', 'upperLeg.L'), r = at('Thigh', 'upperLeg.R');
ok('pose: legs either side', l[2] > 0 && r[2] < 0 && Math.abs(l[2] + r[2]) < 1e-6, `${l} / ${r}`);
ok('pose: head above hips', at('Head', 'head')[1] > at('Hips', 'hips')[1]);
// The near limbs follow the 2D rig's near (a) joints: facing right those are the left ones.
const walk = R.geometry(R.normalizedPose({ ...R.restPose(rig), aHandX: 0.2, aHandY: 0.1 }), rig);
const handL = S.M.point(S.pose(body, walk, true).find(i => i.bone === 'lowerArm.L').matrix, [0, 0, 0]);
const handR = S.M.point(S.pose(body, walk, false).find(i => i.bone === 'lowerArm.R').matrix, [0, 0, 0]);
ok('pose: near arm is left when facing right, right when facing left', Math.abs(handL[0] - handR[0]) < 1e-6 && Math.abs(handL[1] - handR[1]) < 1e-6);

// World placement and turning.
const w = S.worldMatrix(10, 2, -1, 2, S.headingFor(1, 0));
ok('world: facing right keeps x forward', JSON.stringify(S.M.point(w, [1, 0, 0]).map(v => +v.toFixed(6))) === JSON.stringify([12, 2, -1]));
const wl = S.worldMatrix(0, 0, 0, 1, S.headingFor(-1, 0));
ok('world: facing left turns round', Math.abs(S.M.point(wl, [1, 0, 0])[0] + 1) < 1e-6 && Math.abs(S.M.point(wl, [0, 0, 1])[2] + 1) < 1e-6);
let st = S.turn(null, 1, 0, 0);
for (let t = 16; t <= 400; t += 16) st = S.turn(st, -1, 0, t);
ok('turn: reaches the other way', Math.abs(st.heading - Math.PI) < 1e-6);
ok('near side by heading', S.nearIsLeft(0) && !S.nearIsLeft(Math.PI));

console.log(`${failed ? '✗' : '✓'} shapes3d: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
