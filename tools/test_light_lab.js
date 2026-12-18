#!/usr/bin/env node
// Light Lab: pure lights maths (lights3d.js) and the page in headless Chromium (opens a 3D object, lights it, saves).
// Run: node tools/test_light_lab.js   (starts its own server on 8766)
'use strict';
const path = require('path'), http = require('http'), fs = require('fs');
global.window = {};
require(path.join(__dirname, '..', 'lights3d.js'));
const L = window.SideScrollLights3D;
let passed = 0, failed = 0;
const ok = (name, cond, detail = '') => { if (cond) passed++; else { failed++; console.log(`✗ ${name} ${detail}`); } };

// ---- pure
const dirty = L.cleanSetup({ ambient: { colour: 'red', strength: 9 }, lights: [{ type: 'sun', yaw: 999, elev: 200, strength: -2 }, { type: 'laser' }, null, { type: 'point', x: 1, radius: 0 }] });
ok('clean: bad ambient colour falls back', dirty.ambient.colour === L.DEFAULT_AMBIENT.colour);
ok('clean: ambient clamped', dirty.ambient.strength === 2);
ok('clean: unknown lights dropped', dirty.lights.length === 2);
ok('clean: sun clamped', dirty.lights[0].yaw === 360 && dirty.lights[0].elev === 90 && dirty.lights[0].strength === 0);
ok('clean: point radius floor', dirty.lights[1].radius === 0.1);
ok('clean: idempotent', JSON.stringify(L.cleanSetup(dirty)) === JSON.stringify(dirty));
const d = L.sunDirection({ yaw: 0, elev: 0 }); ok('sun yaw 0 = towards the camera', Math.abs(d[2] - 1) < 1e-9 && Math.abs(d[0]) < 1e-9);
const up = L.sunDirection({ yaw: 30, elev: 90 }); ok('sun overhead points up', Math.abs(up[1] - 1) < 1e-9);
const u = L.uniforms({ ambient: { colour: '#ffffff', strength: 0.5 }, lights: [{ type: 'sun', colour: '#ffffff', strength: 2, yaw: 90, elev: 0 }, { type: 'point', colour: '#ff0000', strength: 1, x: 1, y: 2, z: 3, radius: 5 }] });
ok('uniforms: ambient', Math.abs(u.ambient[0] - 0.5) < 1e-6);
ok('uniforms: sun colour x strength, from +x', Math.abs(u.sunCol[1] - 2) < 1e-6 && Math.abs(u.sunDir[0] - 1) < 1e-6);
ok('uniforms: one point light packed', u.pointCount === 1 && u.pointPos[3] === 5 && u.pointCol[0] === 1 && u.pointCol[1] === 0);
ok('uniforms: no lights = no light', L.uniforms({ lights: [] }).sunCol.every(v => v === 0));
const nine = L.uniforms({ lights: Array.from({ length: 12 }, () => ({ type: 'point' })) });
ok('uniforms: at most 8 point lights', nine.pointCount === 8);

// ---- page
(async () => {
  const root = path.join(__dirname, '..'), TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png' };
  const server = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0]).replace(/^\/+/, '') || 'index.html'); fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); r.end(b); } }); }).listen(8766);
  const { chromium } = require('/opt/npm-tools/node_modules/playwright/index.js');
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errors = [], missing = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('response', r => { if (r.status() === 404) missing.push(r.url()); });
  const base = 'http://localhost:8766';

  // 1. No objects: the page says so and writes nothing.
  await page.goto(`${base}/light-lab.html`); await page.waitForTimeout(800);
  ok('empty: message shown', await page.evaluate(() => !document.getElementById('ll-empty').hidden));
  ok('empty: nothing saved at load', await page.evaluate(() => localStorage.getItem('sidescroll.light-lab.v1') === null));

  // 2. One white crate in the library.
  await page.evaluate(() => {
    const art = window.SideScrollObjects3D.starter('crate');
    const part = { ...art.parts[0], colour: '#ffffff' }; art.parts = [part];
    localStorage.setItem('sidescroll.asset-library.v1', JSON.stringify({ assets: [{ name: 'asset-abc-def', label: 'Test crate', group: 'T', scope: 'environment', category: 'dressing', height: 1, groundLine: 0, art: window.SideScrollObjects3D.clean(art), createdAt: 1 }] }));
  });
  await page.goto(`${base}/light-lab.html`); await page.waitForTimeout(800);
  let st = await page.evaluate(() => window.SideScrollLightLab.state());
  ok('opens the object', st.name === 'asset-abc-def' && st.items > 0, JSON.stringify(st));
  ok('starts with a sun', st.lights.length === 1 && st.lights[0].type === 'sun');
  ok('opening saves nothing', await page.evaluate(() => localStorage.getItem('sidescroll.light-lab.v1') === null));

  // The lit side is brighter than the shaded side: draw with the sun to the right, sample left and right of the middle.
  const sample = async () => page.evaluate(() => {
    const [w, h] = window.SideScrollLightLab.size();
    const L = window.SideScrollLightLab;
    return { left: L.pixel(Math.round(w * 0.43), Math.round(h * 0.5)), right: L.pixel(Math.round(w * 0.57), Math.round(h * 0.5)) };
  });
  const lum = p => p[0] + p[1] + p[2];
  await page.evaluate(() => { const s = document.getElementById('ll-yaw'); s.value = 90; s.dispatchEvent(new Event('input')); const e = document.getElementById('ll-elev'); e.value = 20; e.dispatchEvent(new Event('input')); });
  const a = await sample();
  ok('lit: pixels are drawn', lum(a.left) > 0 && lum(a.right) > 0, JSON.stringify(a));
  await page.screenshot({ path: '/tmp/ll/sun-right.png' });
  await page.evaluate(() => { const s = document.getElementById('ll-yaw'); s.value = -90; s.dispatchEvent(new Event('input')); });
  const b = await sample();
  // The camera sees the crate's front and right faces: a sun on the right lights the right face, one on the left does not.
ok('sun from the right lights the right face', lum(a.right) > lum(a.left) + 150 && lum(b.right) === lum(a.left), JSON.stringify([a, b]));
  await page.screenshot({ path: '/tmp/ll/sun-left.png' });

  // Saved after the change, to the object's name.
  await page.waitForTimeout(500);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('sidescroll.light-lab.v1')));
  ok('saved per object', saved.objects['asset-abc-def']?.lights[0].yaw === -90, JSON.stringify(saved));

  // A point light: add, colour it red, put it close; the nearest face turns red.
  await page.click('#ll-add-point');
  await page.evaluate(() => { const s = document.getElementById('ll-strength'); s.value = 0; s.dispatchEvent(new Event('input')); }); // point light selected: strength 0 first
  await page.evaluate(() => { const c = document.getElementById('ll-colour'); c.value = '#ff0000'; c.dispatchEvent(new Event('input')); const s = document.getElementById('ll-strength'); s.value = 4; s.dispatchEvent(new Event('input')); });
  st = await page.evaluate(() => window.SideScrollLightLab.state());
  ok('point light added', st.lights.length === 2 && st.lights[1].type === 'point' && st.lights[1].colour === '#ff0000');
  await page.screenshot({ path: '/tmp/ll/point.png' });

  // Lights off = plain; on again = lit.
  await page.click('#ll-lit');
  const off = await sample();
  await page.click('#ll-lit');
  const on = await sample();
  ok('lights off differs from lights on', JSON.stringify(off) !== JSON.stringify(on));

  // Reload: the lights are back.
  await page.evaluate(() => window.SideScrollLightLab.flush());
  await page.reload(); await page.waitForTimeout(800);
  st = await page.evaluate(() => window.SideScrollLightLab.state());
  ok('reload keeps the lights', st.lights.length === 2 && st.lights[0].yaw === -90, JSON.stringify(st.lights));
  await page.click('#ll-delete');
  st = await page.evaluate(() => window.SideScrollLightLab.state());
  ok('delete a light', st.lights.length === 1);

  // ---- shadows: a crate on a slab. Shadows on vs off: some floor pixels get darker, none get brighter.
  await page.evaluate(() => window.SideScrollLightLab.flush());
  await page.evaluate(() => {
    const O = window.SideScrollObjects3D, crate = O.starter('crate').parts[0];
    const slab = { ...crate, id: 'pt-slab1', name: 'Slab', colour: '#ffffff', w: 5, h: 0.1, d: 5, y: 0, x: 0, z: 0 };
    const box = { ...crate, id: 'pt-box1', name: 'Box', colour: '#ffffff', w: 1, h: 1, d: 1, y: 0.1, x: 0, z: 0 };
    const art = O.clean({ kind: 'shapes3d', parts: [slab, box] });
    const lib = JSON.parse(localStorage.getItem('sidescroll.asset-library.v1'));
    lib.assets[0].art = art; localStorage.setItem('sidescroll.asset-library.v1', JSON.stringify(lib));
    localStorage.setItem('sidescroll.light-lab.v1', JSON.stringify({ objects: { 'asset-abc-def': { ambient: { colour: '#ffffff', strength: 0.2 }, shadows: true,
      lights: [{ type: 'sun', colour: '#ffffff', strength: 1.2, yaw: 90, elev: 35, soft: 0.3 }] } } }));
  });
  await page.reload(); await page.waitForTimeout(900);
  const compare = () => page.evaluate(() => {
    const H = window.SideScrollLightLab, gl = H.gl(), [w, h] = H.size(), n = w * h * 4, a = new Uint8Array(n), b = new Uint8Array(n);
    H.setShadows(true); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, a);
    H.setShadows(false); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, b);
    let darker = 0, brighter = 0;
    for (let i = 0; i < n; i += 4) { const d = (a[i] + a[i + 1] + a[i + 2]) - (b[i] + b[i + 1] + b[i + 2]); if (d < -45) darker++; else if (d > 45) brighter++; }
    H.setShadows(true);
    return { darker, brighter };
  });
  let c = await compare();
  ok('sun shadow: the crate darkens the slab', c.darker > 100 && c.brighter < 20, JSON.stringify(c));
  await page.screenshot({ path: '/tmp/ll/shadow-sun.png' });
  // A point light above the crate (sun off): its shadow falls straight down round the crate.
  await page.evaluate(() => window.SideScrollLightLab.flush());
  await page.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem('sidescroll.light-lab.v1')), o = raw.objects['asset-abc-def'];
    o.lights = [{ type: 'point', colour: '#ffffff', strength: 2.5, x: 0.9, y: 2.2, z: 0.9, radius: 9, soft: 0.2 }];
    localStorage.setItem('sidescroll.light-lab.v1', JSON.stringify(raw));
  });
  await page.reload(); await page.waitForTimeout(900);
  c = await compare();
  ok('point shadow: the crate darkens the slab', c.darker > 100 && c.brighter < 20, JSON.stringify(c));
  await page.screenshot({ path: '/tmp/ll/shadow-point.png' });
  await page.evaluate(() => { const c = document.getElementById('ll-shadows'); c.checked = false; c.dispatchEvent(new Event('change')); });
  st = await page.evaluate(() => window.SideScrollLightLab.state());
  ok('shadows switch saved in the setup', st.shadows === false);

  ok('no page errors', errors.length === 0, errors.join(' | '));
  ok('no 404s', missing.length === 0, missing.join(' '));
  await browser.close(); server.close();
  console.log(`${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
