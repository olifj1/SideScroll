#!/usr/bin/env node
// Wardrobe (wardrobe.js): rows, clothes, what is worn, what is hidden, lining up. Run: node tools/test_wardrobe.js
'use strict';
const path = require('path');
global.window = {};
for (const f of ['biped-rig.js', 'wardrobe.js', 'shapes3d.js', 'models3d.js']) require(path.join(__dirname, '..', f));
const S = window.SideScrollShapes3D, W = window.SideScrollWardrobe, Mo = window.SideScrollModels3D, R = window.GameHubWalkRig;
let pass = 0, fail = 0;
const ok = (c, name) => { if (c) pass++; else { fail++; console.log('✗ ' + name); } };
const shape = (name, bone, o = {}) => ({ id: S.newPartId(), name, bone, shape: 'ball', colour: '#ffffff', ...o });
const item = (id, row, parts, o = {}) => ({ id: `wi-${id}`, name: id, row, parts, colours: ['#ffffff'], hides: [], over: [], ...o });

const plain = S.clean(S.starter());
ok(!('wardrobe' in plain), 'a body with no clothes gains no field');
ok(W.dress(plain, { hat: null }) === plain, 'and is drawn as it is');

const w = { rows: W.starter().rows.map(r => ({ ...r, none: r.id !== 'top' && r.id !== 'hair' })), start: {}, items: [
  item('beanie', 'hat', [shape('Beanie', 'head')], { colours: ['#ffffff', '#ff0000'], hides: ['hair'] }),
  item('straw', 'hat', [shape('Straw', 'head')]),
  item('jumper', 'top', [shape('J body', 'spine'), shape('J arm', 'upperArm.L', { mirror: true }), shape('J belt', 'hips')]),
  item('coat', 'coat', [shape('C body', 'spine'), shape('C arm', 'upperArm.L', { mirror: true })], { over: ['top', 'coat', 'nowhere'] }),
  item('lost', 'cape', [shape('X', 'spine')]) ] };
const body = S.clean({ ...plain, wardrobe: w }), cw = body.wardrobe;
ok(cw.items.length === 4, 'clothes in a row that does not exist are dropped');
ok(cw.items[3].over.join() === 'top', 'over keeps only other real rows');
ok(JSON.stringify(S.clean(JSON.parse(JSON.stringify(body)))) === JSON.stringify(body), 'cleaning twice changes nothing');

ok(W.options(cw, 'hat').length === 4 && W.options(cw, 'hat')[0] === null, 'hat: nothing, two colours of beanie, straw');
ok(W.options(cw, 'top').length === 1, 'a row that cannot be empty offers no "nothing"');
ok(W.resolve(cw, null).top.item === 'wi-jumper' && W.resolve(cw, null).hat === null, 'with no start: something on top, no hat');
let worn = {}; const seen = [];
for (let i = 0; i < 4; i++) { worn = W.step(cw, worn, 'hat', 1); seen.push(worn.hat ? worn.hat.item + worn.hat.colour : '-'); }
ok(seen.join() === 'wi-beanie0,wi-beanie1,wi-straw0,-', 'stepping goes round every choice: ' + seen);
ok(W.step(cw, {}, 'hat', -1).hat.item === 'wi-straw', 'and backwards');
ok(W.resolve(cw, { hat: { item: 'wi-gone', colour: 0 }, top: null }).hat === null && W.resolve(cw, { top: null }).top.item === 'wi-jumper', 'clothes that no longer exist, or an empty row that must not be, fall back');
const started = S.clean({ ...body, wardrobe: { ...cw, start: { hat: { item: 'wi-beanie', colour: 1 }, coat: null } } }).wardrobe;
ok(W.resolve(started, null).hat.colour === 1 && W.resolve(started, { hat: null }).hat === null, 'the starting outfit, and taking its hat off');

const names = b => b.parts.map(p => p.name);
let d = W.dress(body, { hat: { item: 'wi-beanie', colour: 1 } });
ok(!names(d).includes('Hair') && names(d).includes('Head') && names(d).includes('Beanie'), 'the beanie hides the hair');
ok(d.parts.find(p => p.name === 'Beanie').colour === '#ff0000', 'and is tinted');
ok(names(W.dress(body, {})).includes('Hair'), 'hair is back without it');
ok(W.dress(body, { hat: { item: 'wi-beanie', colour: 1 } }) === d, 'the same outfit is the same body (nothing rebuilt per frame)');
d = W.dress(body, { coat: { item: 'wi-coat', colour: 0 } });
ok(!names(d).includes('J body') && !names(d).includes('J arm') && names(d).includes('J belt'), 'the coat hides the jumper only where it covers it');
d = W.dress(body, { hat: { item: 'wi-beanie', colour: 0 } }, p => p.name !== 'Beanie');
ok(names(d).includes('Hair') && !names(d).includes('Beanie'), 'clothes still loading hide nothing yet');
ok(new Set(W.dress(body, { coat: { item: 'wi-coat', colour: 0 } }).parts.map(p => p.id)).size === W.dress(body, { coat: { item: 'wi-coat', colour: 0 } }).parts.length, 'part ids stay unique');
ok(W.tint('#808080', '#ff0000') === '#800000', 'tint multiplies');

// Lining up: a body and clothes made in one scene, at an odd size and place, must meet on the rig.
const rest = R.normalizedRestRig ? R.normalizedRestRig(null) : undefined, geometry = R.geometry(R.restPose(rest), rest);
const quad = (x, y, z) => ({ positions: new Float32Array([x, y, z, x + .1, y, z, x, y + .1, z, x + .1, y + .1, z + .1]), normals: new Float32Array(12).fill(.577), indices: new Uint16Array([0, 1, 2, 1, 3, 2]), colour: [1, 1, 1] });
const glb = list => Mo.parse(Mo.writeGLB(list.map(([name, x, y, z]) => ({ name, ...quad(x, y, z) }))));
const bodyModel = glb([['hips', 5, 1.4, 2], ['chest', 5, 1.8, 2], ['head', 5, 2.4, 2], ['upperArm.L', 5.3, 2.1, 2], ['foot.L', 5.1, 0, 2]]);
const bodyRef = { kind: 'indexeddb', id: 'image-model-body1' };
Mo.remember(bodyRef, bodyModel);
const prep = Mo.prepare(bodyModel, { geometry, body: plain, fit: true });
const made = S.clean({ enabled: true, shoulder: prep.shoulder, hip: prep.hip, parts: Mo.partsFor(bodyModel, prep.rows, prep, { geometry, ref: bodyRef }) });
const clothes = glb([['jumper_chest', 5, 1.8, 2], ['jumper_upperArm_L', 5.3, 2.1, 2], ['Bobble hat', 5, 2.4, 2], ['blob', 5.1, 0, 2]]);
const ref = { kind: 'indexeddb', id: 'image-model-cloth1' };
Mo.remember(ref, clothes);
const picks = W.guess(clothes, { row: 'top', body: made, geometry });
ok(picks[0].bone === 'spine' && picks[1].bone === 'upperArm.R' && picks[2].bone === 'head', 'bones read from the names: ' + picks.map(p => p.bone));
ok(/^foot|^lowerLeg/.test(picks[3].bone) && picks[3].how === 'nearest', 'an unknown name goes on the nearest bone: ' + picks[3].bone);
const parts = W.fit(clothes, picks, ref, { body: made, geometry });
const corner = (b, name) => { const i = S.pose({ ...b, enabled: true }, geometry, true).find(x => x.part.name === name); return S.M.point(i.matrix, Array.from(i.mesh.positions.slice(0, 3))); };
const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 1e-3;
const both = { ...made, parts: [...made.parts, ...parts] };
ok(near(corner(both, 'chest'), corner(both, 'jumper_chest')), 'the jumper body sits on the chest');
ok(near(corner(both, 'upperArm.L'), corner(both, 'jumper_upperArm_L')), 'the sleeve sits on the arm');
ok(near(corner(both, 'foot.L'), corner(both, 'blob')), 'a piece on a bone the body has no part on lands where it was made');
const wide = S.clean({ ...made, shoulder: made.shoulder + .1 }), again = W.refit({ parts }, wide, geometry);
ok(near(corner({ ...wide, parts: [...wide.parts, ...again] }, 'upperArm.L'), corner({ ...wide, parts: [...wide.parts, ...again] }, 'jumper_upperArm_L')), 'still on the arm after the shoulders are widened');

// Names a file may use (docs/3D_MODEL_GUIDE.md → Clothes).
const bones = { 'top_star_upperArm.L': 'upperArm.R', 'pyjama_chest': 'spine', 'top_star_chest_01': 'spine', 'coat_rain_hood': 'head', 'hair_default_01': 'head', 'base.pj.sleeve.lower.L': 'lowerArm.R', 'base.pj.leg.upper.R': 'upperLeg.L',
  'body.arm.lower.L': 'lowerArm.R', 'base.sock.L': 'foot.R', 'base.pj.top': 'spine', 'top.torso': 'spine', 'top_sleeve': null, 'blob': null, 'hair': 'hair', 'hairEnd': 'hairEnd' };
for (const [n, b] of Object.entries(bones)) ok(Mo.boneIn(n) === b, `${n} goes on ${b}: ${Mo.boneIn(n)}`);
const inFile = (...n) => Mo.bonesIn(n.map(name => ({ name }))).join();
ok(inFile('hat_with_hair') === 'head' && inFile('hair', 'hairEnd', 'fitted_hair') === 'hair,hairEnd,head', 'static hair turns with the head; only exact names are the ponytail');
ok(inFile('tied_head', 'tied_hair', 'tied_hairEnd') === 'head,hair,hairEnd', 'unless the hairstyle brings its own ponytail');
ok(W.fixedIn(['hat_bobble_fabric_head', 'hat_bobble_hair_head']).join() === 'false,true', 'fitted hair is not tinted');
ok(W.fixedIn(['top_star_chest', 'top_star_upperArm.L', 'top_star_trim_chest']).join() === 'false,false,true', 'nor trim; the item’s own name doesn’t count');
ok(W.fixedIn(['hair_bob_head']).join() === 'false' && W.fixedIn(['hair_tied_hair_head', 'hair_tied_scalp_head']).join() === 'false,false', 'a hairstyle is tinted');
{
  const rows = ['hair', 'hat', 'scarf', 'top', 'coat', 'legwear', 'bottoms', 'shoes', 'hands', 'accessory'].map(id => ({ id, name: id, none: id !== 'hair' }));
  const b = S.clean({ ...plain, wardrobe: { rows, start: {}, items: [item('tied', 'hair', [shape('scalp', 'head'), shape('tail', 'hair'), shape('tip', 'hairEnd')]),
    item('bob', 'hat', [shape('fabric', 'head'), { ...parts[2], id: S.newPartId(), name: 'fitted', fixed: true }], { over: ['hair'], colours: ['#ff0000'] })] } });
  ok(b.wardrobe.rows.length === 10, 'ten rows are kept');
  const on = W.dress(b, { hat: { item: 'wi-bob', colour: 0 } });
  ok(!names(on).some(n => /scalp|tail|tip/.test(n)) && names(W.dress(b, {})).includes('tail'), 'a hat hides the ponytail too, and it comes back');
  ok(on.parts.find(p => p.name === 'fabric').colour === '#ff0000' && on.parts.find(p => p.name === 'fitted').colour === '#ffffff', 'the hat is tinted, its hair is not');
}
{ // the player's dressing screen: ‹ › by item, colours apart
  const liked = {}; let o = { hat: { item: 'wi-beanie', colour: 1 } }; liked['wi-beanie'] = 1;
  const go = d => { const v = W.stepItem(cw, o, 'hat', d, liked); o = { hat: v }; return v ? v.item + v.colour : '-'; };
  ok([go(1), go(1), go(1)].join() === 'wi-straw0,-,wi-beanie1', 'items in turn, and the beanie comes back in the colour she liked');
  ok(W.stepItem(cw, {}, 'top', 1).item === 'wi-jumper', 'a row that cannot be empty never empties');
}
for (const r of W.ROWS) ok(W.standIn(r.id, plain, geometry).length > 0, `stand-in ${r.id}`);
console.log(`${fail ? '✗' : '✓'} wardrobe: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
