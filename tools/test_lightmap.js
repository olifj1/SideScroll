#!/usr/bin/env node
// Light maps (second UV set): models3d.js reads TEXCOORD_1, objects3d.js keeps a part's lightmap, shapes3d-gl.js multiplies it in.
// Run: node tools/test_lightmap.js   (own server on 8767)
'use strict';
const path = require('path'), http = require('http'), fs = require('fs');
global.window = {};
for (const f of ['shapes3d.js', 'objects3d.js', 'models3d.js']) require(path.join(__dirname, '..', f));
const X = window.SideScrollModels3D, O = window.SideScrollObjects3D;
let passed = 0, failed = 0;
const ok = (name, cond, detail = '') => { if (cond) passed++; else { failed++; console.log(`✗ ${name} ${detail}`); } };

// A GLB: one quad facing +z, 2 m wide and 2 m high, with two UV sets (UV1 is the light map's layout, here the same as UV0).
function quadGLB(withUV2) {
  const pos = [-1, 0, 0, 1, 0, 0, 1, 2, 0, -1, 2, 0], nrm = [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], uv = [0, 1, 1, 1, 1, 0, 0, 0], idx = [0, 1, 2, 0, 2, 3];
  const f32 = a => Buffer.from(new Float32Array(a).buffer), u16 = Buffer.from(new Uint16Array(idx).buffer);
  const parts = [f32(pos), f32(nrm), f32(uv), ...(withUV2 ? [f32(uv)] : []), u16];
  const pad = b => Buffer.concat([b, Buffer.alloc((4 - b.length % 4) % 4)]);
  const bin = Buffer.concat(parts.map(pad));
  let off = 0; const views = [], acc = [];
  parts.forEach((b, i) => { views.push({ buffer: 0, byteOffset: off, byteLength: b.length }); off += pad(b).length; });
  const n = parts.length;
  acc.push({ bufferView: 0, componentType: 5126, count: 4, type: 'VEC3', min: [-1, 0, 0], max: [1, 2, 0] }, { bufferView: 1, componentType: 5126, count: 4, type: 'VEC3' }, { bufferView: 2, componentType: 5126, count: 4, type: 'VEC2' });
  if (withUV2) acc.push({ bufferView: 3, componentType: 5126, count: 4, type: 'VEC2' });
  acc.push({ bufferView: n - 1, componentType: 5123, count: 6, type: 'SCALAR' });
  const attrs = { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2, ...(withUV2 ? { TEXCOORD_1: 3 } : {}) };
  const json = { asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name: 'Quad' }],
    meshes: [{ primitives: [{ attributes: attrs, indices: acc.length - 1, material: 0 }] }], materials: [{ pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1] } }],
    accessors: acc, bufferViews: views, buffers: [{ byteLength: bin.length }] };
  let js = Buffer.from(JSON.stringify(json)); js = Buffer.concat([js, Buffer.alloc((4 - js.length % 4) % 4, 0x20)]);
  const head = Buffer.alloc(12); head.write('glTF', 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + js.length + 8 + bin.length, 8);
  const ch = (len, type) => { const h = Buffer.alloc(8); h.writeUInt32LE(len, 0); h.write(type, 4); return h; };
  return Buffer.concat([head, ch(js.length, 'JSON'), js, ch(bin.length, 'BIN\0'), bin]);
}
const withUV2 = quadGLB(true), without = quadGLB(false);
const ab = b => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
const m2 = X.parse(ab(withUV2)), m1 = X.parse(ab(without));
const prim = m2.nodes[0].prims[0].mesh;
ok('parse: TEXCOORD_1 read', prim.uvs2 && prim.uvs2.length === 8, JSON.stringify(prim.uvs2));
ok('parse: v flipped like UV0', Math.abs(prim.uvs2[1] - (1 - 1)) < 1e-6 && Math.abs(prim.uvs2[5] - 1) < 1e-6, JSON.stringify(Array.from(prim.uvs2)));
ok('parse: a model with no second set has none', !m1.nodes[0].prims[0].mesh.uvs2);
ok('summary: uv2 flag', X.summary(m2).uv2 === true && X.summary(m1).uv2 === false);

const base = { name: 'Quad', model: { kind: 'indexeddb', id: 'image-model-abcd1234' }, bx: 2, by: 2, bz: 0.01, oy: 0 };
const part = O.cleanPart({ shape: 'model', ...base, lightmap: { kind: 'indexeddb', id: 'image-lm-abcd1234' }, lightmapStrength: 7 });
ok('part keeps its lightmap, strength clamped', part.lightmap?.id === 'image-lm-abcd1234' && part.lightmapStrength === 1);
ok('part without a lightmap has no fields', !('lightmap' in O.cleanPart({ shape: 'model', ...base })) && !('lightmapStrength' in O.cleanPart({ shape: 'model', ...base })));
ok('bad lightmap ref dropped', !('lightmap' in O.cleanPart({ shape: 'model', ...base, lightmap: { kind: 'indexeddb', id: '../x' } })));
ok('clean is idempotent', JSON.stringify(O.cleanPart(part)) === JSON.stringify(part));

// ---- page
(async () => {
  const root = path.join(__dirname, '..'), TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png' };
  const server = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0]).replace(/^\/+/, '') || 'index.html'); fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); r.end(b); } }); }).listen(8767);
  const { chromium } = require('/opt/npm-tools/node_modules/playwright/index.js');
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await (await browser.newContext({ viewport: { width: 844, height: 390 }, serviceWorkers: 'block' })).newPage();
  const errors = [], missing = [];
  page.on('pageerror', e => errors.push(String(e))); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); }); page.on('response', r => { if (r.status() === 404) missing.push(r.url()); });
  const base = 'http://localhost:8767';
  await page.goto(`${base}/light-lab.html`); await page.waitForTimeout(500);
  // The quad as a library object, and a light map half black, half white, in the artwork database.
  await page.evaluate(async (b64) => {
    const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
    const ref = await window.SideScrollModels3D.put(new Blob([bytes], { type: 'model/gltf-binary' }));
    const model = await window.SideScrollModels3D.load(ref);
    const part = window.SideScrollObjects3D.modelPart(ref, 'Quad', window.SideScrollModels3D.summary(model));
    const c = document.createElement('canvas'); c.width = 64; c.height = 2; const g = c.getContext('2d');
    g.fillStyle = '#000'; g.fillRect(0, 0, 32, 2); g.fillStyle = '#fff'; g.fillRect(32, 0, 32, 2);
    const png = await new Promise(r => c.toBlob(r, 'image/png'));
    await new Promise((res, rej) => { const q = indexedDB.open('sidescroll-animlab-art-v1', 1); q.onupgradeneeded = () => { if (!q.result.objectStoreNames.contains('atlas-images')) q.result.createObjectStore('atlas-images'); }; q.onsuccess = () => { const t = q.result.transaction('atlas-images', 'readwrite'); t.objectStore('atlas-images').put(png, 'image-lm-test0001'); t.oncomplete = () => { q.result.close(); res(); }; }; q.onerror = rej; });
    part.lightmap = { kind: 'indexeddb', id: 'image-lm-test0001' }; part.lightmapStrength = 1;
    const art = window.SideScrollObjects3D.clean({ kind: 'shapes3d', parts: [part] });
    localStorage.setItem('sidescroll.asset-library.v1', JSON.stringify({ assets: [{ name: 'asset-lm-test', label: 'Quad', group: 'T', scope: 'environment', category: 'dressing', height: 2, groundLine: 0, art, createdAt: 1 }] }));
  }, withUV2.toString('base64'));
  await page.goto(`${base}/light-lab.html`); await page.waitForTimeout(1200);
  // Lights off: the picture is the object's colour × the light map. Scan the middle row for the quad's two halves.
  await page.evaluate(() => { const b = document.getElementById('ll-lit'); if (b.getAttribute('aria-pressed') === 'true') b.click(); window.SideScrollLightLabHost.showBaked(true); window.SideScrollLightLab.setView(0, 0); });
  await page.waitForTimeout(800);
  const scan = () => page.evaluate(() => {
    const H = window.SideScrollLightLab, gl = H.gl(), [w, h] = H.size(), row = new Uint8Array(w * 4);
    H.draw(); gl.readPixels(0, Math.round(h * 0.5), w, 1, gl.RGBA, gl.UNSIGNED_BYTE, row);
    const bg = [row[0], row[1], row[2]]; let lo = -1, hi = -1;
    for (let x = 0; x < w; x++) { const d = Math.abs(row[x * 4] - bg[0]) + Math.abs(row[x * 4 + 1] - bg[1]) + Math.abs(row[x * 4 + 2] - bg[2]); if (d > 12 || (row[x * 4] > 200)) { if (lo < 0) lo = x; hi = x; } }
    // lo..hi covers the white right half only if the left is black = background-like; use the middle of the object instead
    return { w, lo, hi, left: Array.from(row.slice(Math.round(w * 0.47) * 4, Math.round(w * 0.47) * 4 + 3)), right: Array.from(row.slice(Math.round(w * 0.53) * 4, Math.round(w * 0.53) * 4 + 3)), bg };
  });
  let s = await scan();
  const lum = p => p[0] + p[1] + p[2];
  ok('light map: the dark half is dark, the bright half bright', lum(s.right) > 500 && lum(s.left) < 120, JSON.stringify(s));
  await page.screenshot({ path: '/tmp/ll/lightmap.png' });
  // Strength 0: as if there were no light map.
  await page.evaluate(() => { const lib = JSON.parse(localStorage.getItem('sidescroll.asset-library.v1')); lib.assets[0].art.parts[0].lightmapStrength = 0; localStorage.setItem('sidescroll.asset-library.v1', JSON.stringify(lib)); });
  await page.reload(); await page.waitForTimeout(1200);
  await page.evaluate(() => { const b = document.getElementById('ll-lit'); if (b.getAttribute('aria-pressed') === 'true') b.click(); window.SideScrollLightLabHost.showBaked(true); window.SideScrollLightLab.setView(0, 0); });
  await page.waitForTimeout(800);
  s = await scan();
  ok('strength 0: both halves plain', lum(s.right) > 500 && lum(s.left) > 500, JSON.stringify(s));
  // Bake: remove the hand-made map, bake the quad with a sun from the right, check what was stored.
  await page.evaluate(() => { const lib = JSON.parse(localStorage.getItem('sidescroll.asset-library.v1')); delete lib.assets[0].art.parts[0].lightmap; delete lib.assets[0].art.parts[0].lightmapStrength; localStorage.setItem('sidescroll.asset-library.v1', JSON.stringify(lib));
    localStorage.setItem('sidescroll.light-lab.v1', JSON.stringify({ objects: { 'asset-lm-test': { ambient: { colour: '#ffffff', strength: 0.25 }, lights: [{ id: 'lt-aaa1', type: 'sun', colour: '#ffffff', strength: 1, yaw: 0, elev: 40, soft: 0 }] } } })); });
  await page.reload(); await page.waitForTimeout(1500);
  const note = await page.evaluate(() => document.getElementById('ll-bake-note').textContent);
  ok('bake section offers the part', /1 model part has/.test(note), note);
  await page.click('#ll-bake-size'); await page.selectOption('#ll-bake-size', '128');
  await page.click('#ll-bake');
  await page.waitForFunction(() => /Baked 1 part/.test(document.getElementById('ll-bake-status').textContent), null, { timeout: 60000 }).catch(() => {});
  const res = await page.evaluate(async () => {
    const part = JSON.parse(localStorage.getItem('sidescroll.asset-library.v1')).assets[0].art.parts[0];
    let blob = null;
    if (part.lightmap) blob = await new Promise(r => { const q = indexedDB.open('sidescroll-animlab-art-v1', 1); q.onsuccess = () => { const g = q.result.transaction('atlas-images').objectStore('atlas-images').get(part.lightmap.id); g.onsuccess = () => r(g.result); }; });
    let px = null;
    if (blob) { const bm = await createImageBitmap(blob); const c = document.createElement('canvas'); c.width = bm.width; c.height = bm.height; const g = c.getContext('2d'); g.drawImage(bm, 0, 0); px = Array.from(g.getImageData(64, 64, 1, 1).data); px.size = bm.width; px = { rgba: px, size: bm.width }; }
    return { lightmap: part.lightmap, strength: part.lightmapStrength, px, status: document.getElementById('ll-bake-status').textContent };
  });
  ok('bake stores a light map on the part', res.lightmap?.kind === 'indexeddb' && /^image-lm-/.test(res.lightmap.id) && res.strength === 1, JSON.stringify(res));
  ok('the map is 128 px and lit (ambient 0.25 + sun·N·L ≈ 1.0 → ~0.6)', res.px?.size === 128 && res.px.rgba[0] > 120 && res.px.rgba[0] < 200, JSON.stringify(res.px));
  await page.evaluate(() => { document.getElementById('ll-lm-remove').click(); });
  await page.waitForTimeout(300);
  ok('remove takes the map off', await page.evaluate(() => !JSON.parse(localStorage.getItem('sidescroll.asset-library.v1')).assets[0].art.parts[0].lightmap));
  // Settings come back with the object: change the bake choices, reload, they are restored (and nothing is written at load).
  await page.evaluate(() => { const set = (id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event(id === 'll-bake-size' || id === 'll-bake-q' ? 'change' : 'input', { bubbles: true })); };
    set('ll-bake-size', '512'); set('ll-bake-q', '2'); set('ll-smooth', '0.8'); set('ll-expo', '1.5'); set('ll-gi', '1.4'); set('ll-aocol', '#336699');
    const pc = document.getElementById('ll-p-ao'); pc.checked = false; pc.dispatchEvent(new Event('change', { bubbles: true })); window.SideScrollLightLab.flush(); });
  await page.reload(); await page.waitForTimeout(1200);
  const back = await page.evaluate(() => ({ size: document.getElementById('ll-bake-size').value, q: document.getElementById('ll-bake-q').value, sm: document.getElementById('ll-smooth').value, ex: document.getElementById('ll-expo').value, gi: document.getElementById('ll-gi').value, col: document.getElementById('ll-aocol').value, ao: document.getElementById('ll-p-ao').checked, direct: document.getElementById('ll-p-direct').checked }));
  ok('bake choices are remembered per object', back.size === '512' && back.q === '2' && back.sm === '0.8' && back.ex === '1.5' && back.gi === '1.4' && back.col === '#336699' && back.ao === false && back.direct === true, JSON.stringify(back));
  // Shadow casters: a big wall in front of the quad blocks the sun, so the baked map is dark; with the wall removed it is lit.
  await page.evaluate(() => { const lib = JSON.parse(localStorage.getItem('sidescroll.asset-library.v1'));
    const art = window.SideScrollObjects3D.clean({ kind: 'shapes3d', parts: [{ shape: 'box', name: 'Wall', w: 8, h: 8, d: 0.2, x: 0, y: 0, z: 0, colour: '#888888' }] });
    lib.assets.push({ name: 'asset-wall-test', label: 'Wall', group: 'T', scope: 'environment', category: 'dressing', height: 8, groundLine: 0, art, createdAt: 2 });
    localStorage.setItem('sidescroll.asset-library.v1', JSON.stringify(lib)); });
  await page.reload(); await page.waitForTimeout(1200);
  await page.selectOption('#ll-bake-size', '128'); await page.selectOption('#ll-bake-q', '0');
  const bakeOnce = async () => { await page.evaluate(() => { document.getElementById('ll-bake-status').textContent = ''; }); await page.click('#ll-bake'); await page.waitForFunction(() => /Baked 1 part/.test(document.getElementById('ll-bake-status').textContent), null, { timeout: 60000 }).catch(() => {});
    return page.evaluate(async () => { const part = JSON.parse(localStorage.getItem('sidescroll.asset-library.v1')).assets[0].art.parts[0]; const blob = await new Promise(r => { const q = indexedDB.open('sidescroll-animlab-art-v1', 1); q.onsuccess = () => { const g = q.result.transaction('atlas-images').objectStore('atlas-images').get(part.lightmap.id); g.onsuccess = () => r(g.result); }; });
      const bm = await createImageBitmap(blob), c = document.createElement('canvas'); c.width = bm.width; c.height = bm.height; const g = c.getContext('2d'); g.drawImage(bm, 0, 0); return g.getImageData(64, 64, 1, 1).data[0]; }); };
  const lit = await bakeOnce();
  await page.evaluate(() => { document.getElementById('ll-caster-pick').value = 'asset-wall-test'; document.getElementById('ll-caster-add').click(); const z = document.getElementById('ll-cz'); z.value = 1.5; z.dispatchEvent(new Event('input', { bubbles: true })); window.SideScrollLightLab.flush(); });
  const shaded = await bakeOnce();
  ok('a shadow caster blocks the sun in the bake', lit > 100 && shaded < lit - 40, `${lit} → ${shaded}`);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('sidescroll.light-lab.v1')).objects['asset-lm-test'].casters);
  ok('the caster is saved with the object', saved?.length === 1 && saved[0].asset === 'asset-wall-test' && Math.abs(saved[0].z - 1.5) < 0.06, JSON.stringify(saved));
  ok('no page errors', errors.length === 0, errors.join(' | '));
  ok('no 404s', missing.length === 0, missing.join(' '));
  await browser.close(); server.close();
  console.log(`${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
