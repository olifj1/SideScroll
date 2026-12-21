#!/usr/bin/env node
// 3D bodies (shapes3d.js): shapes, cleaning, posing. Pure, no browser. Run: node tools/test_shapes3d.js
'use strict';
const path = require('path');
global.window = {};
require(path.join(__dirname, '..', 'biped-rig.js'));
require(path.join(__dirname, '..', 'shapes3d.js'));
require(path.join(__dirname, '..', 'objects3d.js'));
require(path.join(__dirname, '..', 'models3d.js'));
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
{
  const away = S.turn(null, 1, 0, 0, undefined, -0.5); // walking right along a line that goes back: turned away from the camera
  ok('turn: a line\'s yaw turns the body along it (right, going back = away)', Math.abs(away.heading + 0.5) < 1e-9 && S.M.point(S.worldMatrix(0, 0, 0, 1, away.heading), [1, 0, 0])[2] < 0);
  const left = S.turn(null, -1, 0, 0, undefined, 0.5); // walking left on the same line (same slope): also away
  ok('turn: …and walking back left along it is turned the other way', S.M.point(S.worldMatrix(0, 0, 0, 1, left.heading), [1, 0, 0])[2] < 0 && S.M.point(S.worldMatrix(0, 0, 0, 1, left.heading), [1, 0, 0])[0] < 0);
  ok('turn: takes the short way round (2.0 rad to −3.2 rad goes up, not back through 0)', S.turn({ heading: 2.0, at: 0 }, 1, 0, 50, undefined, -3.2).heading > 2.0);
}
ok('near side by heading', S.nearIsLeft(0) && !S.nearIsLeft(Math.PI));

// 3D objects (objects3d.js): clean, measure, pose, mirror, presets.
const O = window.SideScrollObjects3D;
const cube = O.clean({ parts: [{ shape: 'box', y: 0.5, w: 0.5, h: 0.5, d: 0.5, round: 0 }] });
ok('object: a 1 m cube measures 1000 × 1000 mm', Math.abs(cube.width - 1000) <= 1 && Math.abs(cube.height - 1000) <= 1, `${cube.width} × ${cube.height}`);
ok('object: clean is stable', JSON.stringify(O.clean(cube)) === JSON.stringify(cube));
const off = O.clean({ parts: [{ shape: 'ball', x: 1, y: 0.2, w: 0.2, h: 0.2, d: 0.2, mirror: 'x' }] });
const xs = O.pose(off).map(i => S.M.point(i.matrix, [0, 0, 0])[0]).sort((a, b) => a - b);
ok('object: a mirrored shape is drawn on both sides', O.pose(off).length === 2 && Math.abs(xs[0] + 1) < 1e-6 && Math.abs(xs[1] - 1) < 1e-6);
ok('object: width is measured about the floor point', Math.abs(off.width - 2400) <= 2, String(off.width));
const front = O.pose(O.clean({ parts: [{ shape: 'ball', w: 0.3, h: 0.3, d: 0.1 }] }))[0];
const n = S.M.point(front.matrix, [1, 0, 0]);
ok('object: a shape’s front (+X of its mesh) faces the camera', Math.abs(n[2] - 1) < 1e-6 && Math.abs(n[0]) < 1e-6);
const bb = O.bounds(O.clean({ parts: [{ shape: 'ball', w: 0.3, h: 0.2, d: 0.1 }] }));
ok('object: half sizes are across / up / deep', Math.abs(bb.maxX - 0.3) < 1e-3 && Math.abs(bb.maxY - 0.2) < 1e-3 && Math.abs(bb.maxZ - 0.1) < 1e-3);
const junk = O.clean({ shade: 9, parts: [null, { shape: 'blob', colour: 'x', x: 99, texture: { kind: 'indexeddb', id: 'image-abcd1234' } }] });
ok('object: junk is cleaned', junk.shade === 1 && junk.parts.length === 1 && junk.parts[0].shape === 'box' && junk.parts[0].x === 20 && junk.parts[0].map === 'wrap');
for (const k of Object.keys(O.PRESETS)) { const a = O.starter(k); ok(`object preset ${k}: on the floor`, a.parts.length > 0 && O.bounds(a).minY > -0.02, String(O.bounds(a).minY)); }

// Made models (models3d.js): names, a .glb round trip, and fitting a model to the rig.
const X = window.SideScrollModels3D;
ok('model names: a file’s left arm goes on the engine’s .R bone', X.boneFor('upperArm.L') === 'upperArm.R' && X.boneFor('Thigh_R') === 'upperLeg.L' && X.boneFor('Left Hand') === 'hand.R');
ok('model names: torso, head, copies', X.boneFor('chest') === 'spine' && X.boneFor('Hips') === 'hips' && X.boneFor('Head.001') === 'head' && X.boneFor('Hat') === null && X.boneFor('foot') === null);
ok('model names: file names are the reverse', X.fileBoneName('upperArm.L') === 'upperArm.R' && X.fileBoneName('spine') === 'chest' && X.boneFor(X.fileBoneName('foot.L')) === 'foot.L');
{
  const rest = R.DEFAULT_REST_RIG, geo = R.geometry(R.restPose(rest), rest);
  const body = S.starter();
  const items = S.pose(body, geo, true);
  const k = 1.6 / geo.headTop.y, seen = {};
  const nodes = items.map(item => {
    const P = item.mesh.positions, pos = new Float32Array(P.length);
    for (let i = 0; i < P.length; i += 3) { const q = S.M.point(item.matrix, [P[i], P[i + 1], P[i + 2]]); pos[i] = -q[2] * k; pos[i + 1] = q[1] * k; pos[i + 2] = q[0] * k; }
    const base = X.fileBoneName(item.bone), n = seen[base] = (seen[base] || 0) + 1;
    return { name: n > 1 ? `${base}.${String(n - 1).padStart(3, '0')}` : base, positions: pos, normals: X.smoothNormals(pos, item.mesh.indices), indices: Uint16Array.from(item.mesh.indices), colour: [0.5, 0.6, 0.7] };
  });
  const glb = X.writeGLB(nodes);
  const model = X.parse(glb);
  ok('glb: written and read back', model.nodes.length === items.length && model.nodes[0].prims[0].mesh.positions.length === items[0].mesh.positions.length);
  ok('glb: colours come back', Math.abs(model.nodes[0].prims[0].colour[0] - 0.5) < 1e-3);
  const prep = X.prepare(model, { geometry: geo, body, fit: true });
  ok('fit: every part found by name', prep.rows.every((r, i) => r.how === 'name' && r.bone === items[i].bone), JSON.stringify(prep.rows.filter((r, i) => r.bone !== items[i].bone).slice(0, 3)));
  ok('fit: shoulder and hip widths read from the model', Math.abs(prep.shoulder - body.shoulder) < 0.01 && Math.abs(prep.hip - body.hip) < 0.01, `${prep.shoulder} ${prep.hip}`);
  const parts = X.partsFor(model, prep.rows, prep, { geometry: geo, ref: { kind: 'indexeddb', id: 'image-model-test1' } });
  ok('fit: one model part per node', parts.length === items.length && parts.every(p => p.shape === 'model'));
  // Posed at rest, each model part lands where the shape it was made from was (allow for the fit's centring).
  window.SideScrollModels3D = { ...X, primsFor: (ref, node) => model.nodes.find(n => n.index === node)?.prims };
  const back = S.pose({ ...body, shoulder: prep.shoulder, hip: prep.hip, parts }, geo, true);
  const headA = items.find(i => i.bone === 'head'), headB = back.find(i => i.bone === 'head');
  const pa = S.M.point(headA.matrix, [0, 0, 0]), pb = S.M.point(headB.matrix, [headB.mesh.positions[0], headB.mesh.positions[1], headB.mesh.positions[2]]);
  const pa0 = S.M.point(headA.matrix, [headA.mesh.positions[0], headA.mesh.positions[1], headA.mesh.positions[2]]);
  ok('fit: a model part posed at rest sits where it was made', Math.hypot(pa0[0] - pb[0], pa0[1] - pb[1], pa0[2] - pb[2]) < 0.03, `${pa0} vs ${pb}`);
  // Bending the arm moves the hand model with it.
  const bent = R.restPose(rest); bent.aHandX += 0.25; bent.aHandY += 0.2;
  const geo2 = R.geometry(bent, rest);
  const handRest = back.find(i => i.bone === 'hand.L'), handBent = S.pose({ ...body, shoulder: prep.shoulder, hip: prep.hip, parts }, geo2, true).find(i => i.bone === 'hand.L');
  const q1 = S.M.point(handRest.matrix, [0, 0, 0]), q2 = S.M.point(handBent.matrix, [0, 0, 0]);
  ok('fit: a model part follows its bone', Math.hypot(q1[0] - q2[0], q1[1] - q2[1]) > 0.1, `${q1} ${q2}`);
  ok('clean: a model part keeps its data', JSON.stringify(S.cleanPart(parts[0])) === JSON.stringify(parts[0]));
  // A character made of parts whose origins are their joints: the rig moves to fit it.
  const box = (hx, hy, hz, cy = 0) => { const P = []; for (const x of [-hx, hx]) for (const y of [cy - hy, cy + hy]) for (const z of [-hz, hz]) P.push(x, y, z);
    return { positions: Float32Array.from(P), normals: new Float32Array(24), uvs: new Float32Array(16), indices: Uint16Array.from([0, 1, 2, 1, 3, 2]) }; };
  const at = (x, y, z) => Float32Array.from([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);
  const pieces = [['hips', [0, 1.4, 0], box(.3, .2, .2, .2)], ['chest', [0, 1.9, 0], box(.3, .3, .2, .3)], ['neck', [0, 2.5, 0], box(.1, .1, .1, .1)],
    ['head', [0, 2.7, 0], box(.5, 1, .5, 1)], ['upperArm.L', [.3, 2.5, 0], box(.05, .25, .05, -.25)], ['lowerArm.L', [.3, 2, 0], box(.05, .25, .05, -.25)],
    ['hand.L', [.3, 1.5, 0], box(.05, .1, .05, -.1)], ['upperLeg.L', [.25, 1.4, 0], box(.05, .3, .05, -.3)], ['lowerLeg.L', [.25, .8, 0], box(.05, .25, .05, -.25)],
    ['foot.L', [.25, .3, 0], box(.1, .15, .2, -.15)], ['upperArm.R', [-.3, 2.5, 0], box(.05, .25, .05, -.25)], ['upperLeg.R', [-.25, 1.4, 0], box(.05, .3, .05, -.3)]];
  const jointed = { nodes: pieces.map(([name, p, mesh], i) => ({ index: i, name, world: at(...p), prims: [{ mesh, colour: [1, 1, 1], image: -1 }] })), images: [] };
  const rr = X.rigFromModel(jointed, { restRig: R.normalizedRestRig(rest), keep: 'legs' });
  ok('rig from model: every joint found', !rr.missing, JSON.stringify(rr.missing));
  ok('rig from model: legs keep their length', Math.abs(rr.rig.joints.pelvis.y - geo.pelvis.y) < 1e-6);
  ok('rig from model: joints where the parts turn', Math.abs(rr.rig.joints.kneeNear.y / rr.rig.joints.pelvis.y - (0.8 - 0) / 1.4) < 1e-3
    && Math.abs(rr.rig.joints.elbowNear.y / rr.rig.joints.pelvis.y - 2 / 1.4) < 1e-3, JSON.stringify(rr.rig.joints.kneeNear));
  ok('rig from model: widths from the arms and legs', Math.abs(rr.shoulder - .3 * rr.k) < 1e-6 && Math.abs(rr.hip - .25 * rr.k) < 1e-6);
  const geoR = R.geometry(R.restPose(rr.rig), rr.rig);
  const partsR = X.partsFor(jointed, rr.rows, rr, { geometry: geoR, ref: { kind: 'indexeddb', id: 'image-model-test2' } });
  const offsets = partsR.filter(p => p.bone !== 'head' && !p.bone.startsWith('foot')).map(p => Math.hypot(p.m[12], p.m[13], p.m[14]));
  ok('rig from model: each part’s origin sits on its joint (feet start at the heel)', offsets.every(d => d < 0.02), offsets.map(d => d.toFixed(3)).join(' '));
  ok('rig from model: parts at the origin carry no joints', !!X.rigFromModel(model, { restRig: R.normalizedRestRig(rest) }).missing);
  ok('clean: a model part without a model is dropped', S.cleanPart({ shape: 'model', m: parts[0].m }) === null);
}

// A made model as a 3D object (scenery): measured from its recorded box, drawn once loaded, col_ nodes hidden.
{
  const quad = (name, w, h, uvMax) => ({ name, positions: Float32Array.from([-w / 2, 0, 0, w / 2, 0, 0, w / 2, h, 0, -w / 2, h, 0]),
    normals: Float32Array.from([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]), indices: Uint16Array.from([0, 1, 2, 0, 2, 3]) });
  const model = X.parse(X.writeGLB([quad('Wall', 4, 3), quad('col_wall', 4, 3)]));
  const info = X.summary(model);
  ok('scenery: size and triangles, collision shapes left out', Math.abs(info.max[0] - info.min[0] - 4) < 1e-6 && info.triangles === 2 && info.collisionShapes === 1, JSON.stringify(info));
  const ref = { kind: 'indexeddb', id: 'image-model-scenery' };
  const part = O.modelPart(ref, 'Wall', info);
  const art = O.clean({ parts: [part] });
  ok('scenery: measured in mm without the file', art.width === 4000 && art.height === 3000, `${art.width} × ${art.height}`);
  ok('scenery: clean is stable', JSON.stringify(O.clean(art)) === JSON.stringify(art));
  ok('scenery: sized and turned', O.clean({ parts: [{ ...part, size: 2, ty: 90 }] }).height === 6000 && O.clean({ parts: [{ ...part, ty: 90 }] }).width === 20);
  ok('scenery: a part with no model is dropped', O.cleanPart({ shape: 'model' }) === null);
  // The file's own origin as the pivot: a model made 2–6 m to the right of its origin keeps that offset.
  const off = O.modelPart(ref, 'Shop', { min: [2, 0, -2], max: [6, 3, 2], triangles: 2 });
  ok('pivot: by default the box is centred on the floor point', O.clean({ parts: [off] }).width === 4000);
  const filePivot = O.clean({ parts: [{ ...off, pivot: 'file' }] });
  ok('pivot: from the file origin, the model stays 2–6 m across', filePivot.width === 12000 && filePivot.height === 3000, `${filePivot.width} × ${filePivot.height}`);
  ok('pivot: kept by clean, stable', filePivot.parts[0].pivot === 'file' && JSON.stringify(O.clean(filePivot)) === JSON.stringify(filePivot));
  ok('pivot: anything else is left out (older data unchanged)', O.cleanPart({ ...off, pivot: 'x' }).pivot === undefined && O.cleanPart(off).pivot === undefined);
  window.SideScrollModels3D = { ...X, loaded: () => null };
  ok('scenery: nothing drawn (and marked waiting) until loaded', O.pose(art).length === 0 && O.pose(art).pending === true);
  window.SideScrollModels3D = { ...X, loaded: () => model };
  ok('scenery: drawn once loaded', O.pose(art).length === 1 && !O.pose(art).pending);
  const tx = p => O.pose(O.clean({ parts: [p] }))[0].matrix[12];
  ok('pivot: the box middle goes on the floor point by default, the file origin when asked', Math.abs(tx({ ...part, ox: 1 }) + 1) < 1e-6 && Math.abs(tx({ ...part, ox: 1, pivot: 'file' })) < 1e-6, `${tx({ ...part, ox: 1 })} ${tx({ ...part, ox: 1, pivot: 'file' })}`);
  window.SideScrollModels3D = X;
}

// A collision model (art.collision): each piece becomes a side-on shape in the game's collision format.
{
  const quad = (name, p) => ({ name, positions: Float32Array.from(p), normals: Float32Array.from([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]), indices: Uint16Array.from([0, 1, 2, 0, 2, 3]) });
  const box = (name, x0, y0, z0, x1, y1, z1) => ({ name, positions: Float32Array.from([x0, y0, z0, x1, y0, z0, x1, y1, z0, x0, y1, z0, x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1]),
    normals: new Float32Array(24), indices: Uint16Array.from([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7, 0, 4, 7, 0, 7, 3, 1, 5, 6, 1, 6, 2, 3, 2, 6, 3, 6, 7, 0, 1, 5, 0, 5, 4]) });
  const floor = quad('col_floor_1', [-3, 2.5, -2, 3, 2.5, -2, 3, 2.5, 2, -3, 2.5, 2]);              // a flat plane: a line seen side-on
  const wall = quad('col_wall', [3, 0, -2, 3, 0, 2, 3, 5, 2, 3, 5, -2]);                              // a vertical plane
  const ramp = quad('col_ramp', [-3, 0, -1, -1, 1.5, -1, -1, 1.5, 1, -3, 0, 1]);                     // a slanted plane
  const step = box('col_step', 0, 0, -1, 1, 0.4, 1);
  const model = X.parse(X.writeGLB([floor, wall, ramp, step]));
  const ref = { kind: 'indexeddb', id: 'image-model-colltest' };
  const art = O.clean({ parts: [O.modelPart({ kind: 'indexeddb', id: 'image-model-house' }, 'House', { min: [-3, 0, -2], max: [3, 5, 2], triangles: 2 })],
    collision: { model: ref, name: 'house-collision.glb', pieces: 4 } });
  ok('collision: kept by clean', art.collision?.model.id === 'image-model-colltest' && art.collision.pieces === 4);
  ok('collision: a bad model reference is dropped', O.clean({ parts: art.parts, collision: { model: { kind: 'indexeddb', id: '../x' } } }).collision === undefined);
  window.SideScrollModels3D = { ...X, loaded: () => null };
  ok('collision: nothing until the file has loaded', O.collisionShapes(art) === null && O.collisionDef(art) === null);
  window.SideScrollModels3D = { ...X, loaded: r => r.id === ref.id ? model : null };
  const shapes = O.collisionShapes(art), by = n => shapes.find(s => s.name === n);
  const ext = s => { const xs = s.points.map(q => q.x), ys = s.points.map(q => q.y); return [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]; };
  ok('collision: four pieces', shapes.length === 4, shapes.map(s => s.name).join());
  const f = ext(by('col_floor_1')), w = ext(by('col_wall')), r = by('col_ramp'), st = ext(by('col_step'));
  ok('collision: a floor plane becomes a thin slab at its height', Math.abs(f[0] + 3) < 0.02 && Math.abs(f[1] - 3) < 0.02 && f[3] - f[2] > 0.03 && f[3] - f[2] < 0.06 && Math.abs((f[2] + f[3]) / 2 - 2.5) < 0.02, f.join());
  ok('collision: a wall plane becomes a thin tall slab', w[3] - w[2] > 4.9 && w[1] - w[0] > 0.03 && w[1] - w[0] < 0.06, w.join());
  ok('collision: a ramp plane keeps its slope', r.points.length === 4 && ext(r)[3] > 1.5 && ext(r)[2] < 0.02, JSON.stringify(ext(r)));
  ok('collision: a box is its outline, with its depth', Math.abs(st[1] - st[0] - 1) < 0.02 && Math.abs(st[3] - 0.4) < 0.02 && by('col_step').zMin === -1 && by('col_step').zMax === 1);
  const def = O.collisionDef(art), size = O.measure(art);
  ok('collision: the game definition is in ratios of the object', def && Math.abs(def.halfWidthRatio * size.width - 3) < 0.02 && Math.abs(def.heightRatio * size.height - 5.02) < 0.05, JSON.stringify([def?.halfWidthRatio, def?.heightRatio]));
  ok('collision: points are −1…1 across and up to 1', def.shapes.length === 4 && def.shapes.every(s => s.points.every(q => Math.abs(q.x) <= 1.0001 && q.y <= 1.0001)) && def.points === def.shapes[0].points || def.points.length === def.shapes[0].points.length);
  ok('collision: reaches as deep as the deepest piece', Math.abs(def.depthRatio * size.width - 2) < 0.03, String(def.depthRatio * size.width));
  window.SideScrollModels3D = X;
}

// Front ground (front-ground.js): 3D pieces in place of a section's Path and Near bands.
{
  const F = require(path.join(__dirname, '..', 'front-ground.js'));
  ok('front: an entry with no piece is dropped', F.cleanEntry({ piece: '', lift: 1 }) === null);
  ok('front: nudges kept only when set', JSON.stringify(F.cleanEntry({ piece: 'asset-a' })) === '{"piece":"asset-a"}');
  ok('front: the two-halves form is read as one piece', JSON.stringify(F.cleanEntry({ halves: ['', 'asset-a'], lift: -0.1 })) === '{"piece":"asset-a","lift":-0.1}');
  const art = { parts: [{ shape: 'model', y: 0, oy: -0.15, size: 1, tx: 0, tz: 0 }] };
  const f = F.fit(art, { minX: -2.5, maxX: 2.5, minY: 0, maxY: 0.15, minZ: -2.5, maxZ: 2.5 });
  ok('front: scaled to 10 m, the model’s origin is the walking level', f.s === 2 && Math.abs(f.originY - 0.15) < 1e-9 && f.backZ === -2.5, JSON.stringify(f));
  const drawn = [];
  const front = F.create({ assets: new Map([['asset-a', art]]), ready: () => true, label: n => n, walkY: () => 0, draw: (a, m) => drawn.push(m),
    objects3d: { bounds: () => ({ minX: -2.5, maxX: 2.5, minY: -0.15, maxY: 0, minZ: -2.5, maxZ: 2.5 }) },
    sectionBounds: i => ({ minX: i * 10 - 5 }), indexAt: x => Math.floor((x + 5) / 10) });
  ok('front: nothing set changes nothing', front.levelWeight(3) === 1 && JSON.stringify(front.open(0, -5, 5)) === '[[-5,5]]' && !front.coversAt(0) && !front.hides(0, 1));
  front.load({ 1: { piece: 'asset-a' }, 2: { piece: 'asset-gone' } });
  ok('front: the whole section loses its ground, depth scaled with the width', JSON.stringify(front.open(1, 5, 15)) === '[]' && front.spans(1, 5, 15)[0][2].front === 6.5);
  front.draw([1], null);
  ok('front: scaled the same in all three directions', drawn[0][0] === 2 && drawn[0][5] === 2 && drawn[0][10] === 2 && drawn[0][12] === 10 && drawn[0][14] === 1.5, String(drawn[0]));
  ok('front: level over the piece, easing back beside it', front.levelWeight(12) === 0 && front.levelWeight(4.25) === 0.5 && front.levelWeight(3) === 1);
  ok('front: a deleted asset leaves normal ground', JSON.stringify(front.open(2, 15, 25)) === '[[15,25]]');
  ok('front: automatic scenery hidden only in front of the back edge', front.hides(12, 2) && !front.hides(12, -5) && !front.hides(2, 2));
  ok('front: saved as read', front.snapshot()[1].piece === 'asset-a');
}

console.log(`${failed ? '✗' : '✓'} shapes3d: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
