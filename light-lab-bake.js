/* SideScroll — Light Lab's Bake section (light-lab.html, after light-lab.js). Bakes the object's lights into a light map for
 * each model part that has a second UV set (light-bake.js does the maths), stores each map as a PNG in the artwork database
 * (image id `image-lm-…`) and records it on the part (`lightmap`, `lightmapStrength`; objects3d.js) in the asset library.
 * Writes only when the author presses Bake / Remove or moves Strength.
 */
(() => {
  'use strict';
  const H = window.SideScrollLightLabHost, B = window.SideScrollLightBake, L3 = window.SideScrollLights3D, Lib = window.SideScrollAssetLibrary;
  const $ = id => document.getElementById(id);
  if (!H || !B || !Lib) { // never leave the button dead: say what did not load
    const missing = [!H && 'the lab (light-lab.js)', !B && 'the baker (light-bake.js)', !Lib && 'the asset library'].filter(Boolean).join(', ');
    const b = $('ll-bake'); if (b) b.addEventListener('click', () => { $('ll-bake-status').textContent = `Bake can't start: ${missing} did not load. ${(window.__llErrors || []).slice(0, 3).join(' | ')}`; });
    return;
  }
  const setText = (el, t) => { if (el.textContent !== t) el.textContent = t; };
  const fmt = v => (Math.round(v * 100) / 100).toString();
  let running = false, cancelled = false, strengthTimer = 0;

  const modelParts = () => (H.art()?.parts || []).filter(p => p.shape === 'model');
  // The model parts that can be baked: loaded, with a second UV set, on a non-mirrored copy.
  function targets() {
    const byPart = new Map();
    for (const it of H.items()) {
      if (it.part?.shape !== 'model' || it.mirrored || !it.mesh.uvs2) continue;
      if (!byPart.has(it.part.id)) byPart.set(it.part.id, []);
      byPart.get(it.part.id).push(it);
    }
    return byPart;
  }
  function sync() {
    let can;
    try { can = targets(); } catch (e) { can = new Map(); setText($('ll-bake-status'), `Reading the models failed: ${e.message || e}`); }
    const parts = modelParts(), baked = parts.filter(p => p.lightmap);
    $('ll-bake-section').hidden = !H.name() || !parts.length;
    if (!parts.length) return;
    setText($('ll-bake-note'), can.size
      ? `${can.size} model ${can.size === 1 ? 'part has' : 'parts have'} a second UV set and can be baked.`
      : 'None of this object\'s models has a second UV set (TEXCOORD_1) yet, or they are still loading. Export the model with a second, non-overlapping UV map.');
    $('ll-bake').disabled = running || !can.size;
    if ($('ll-baked-tools').hidden !== !baked.length) $('ll-baked-tools').hidden = !baked.length;
    if (baked.length && !strengthTimer) { const s = baked[0].lightmapStrength ?? 1; if (Number($('ll-lm').value) !== s) $('ll-lm').value = s; setText($('ll-lm-v'), fmt(s)); }
    setText($('ll-smooth-v'), fmt(Number($('ll-smooth').value)));
    setText($('ll-ao-v'), fmt(Number($('ll-ao').value))); setText($('ll-gi-v'), fmt(Number($('ll-gi').value))); setText($('ll-expo-v'), fmt(Number($('ll-expo').value)));
  }

  // ---- Storage of the maps ------------------------------------------------------------------------------------------------------
  function idb(mode, fn) {
    return new Promise((resolve, reject) => {
      const r = indexedDB.open(H.artDb(), 1);
      r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains('atlas-images')) r.result.createObjectStore('atlas-images'); };
      r.onerror = () => reject(r.error);
      r.onsuccess = () => { const db = r.result, t = db.transaction('atlas-images', mode); fn(t.objectStore('atlas-images')); t.oncomplete = () => { db.close(); resolve(); }; t.onerror = () => { db.close(); reject(t.error); }; };
    });
  }
  const putImage = (id, blob) => idb('readwrite', s => s.put(blob, id));
  const deleteImage = id => idb('readwrite', s => s.delete(id));
  function pngOf(pixels, size) {
    const c = document.createElement('canvas'); c.width = c.height = size;
    c.getContext('2d').putImageData(new ImageData(pixels, size, size), 0, 0);
    return new Promise((res, rej) => c.toBlob(b => (b ? res(b) : rej(Error('The picture could not be made'))), 'image/png'));
  }
  const newId = () => `image-lm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  // Replace the parts' light-map fields in the library entry (and the lab's copy of it).
  function saveParts(change) {
    const name = H.name(), entry = Lib.get ? Lib.get(name) : Lib.list().find(e => e.name === name);
    if (!entry) return false;
    const art = JSON.parse(JSON.stringify(entry.art));
    for (const p of art.parts || []) change(p);
    const next = Lib.update(name, { art });
    if (!next) return false;
    H.setArt(next.art);
    return true;
  }

  // The colour a surface sends on as bounced light: its colour (hex or [r,g,b]) × the part's tint, kept a little under white.
  function albedoOf(item) {
    const rgb = c => Array.isArray(c) ? [c[0], c[1], c[2]] : /^#[0-9a-f]{6}$/i.test(String(c)) ? [1, 3, 5].map(k => parseInt(String(c).slice(k, k + 2), 16) / 255) : [1, 1, 1];
    const a = rgb(item.colour), b = item.part && item.part.shape !== 'model' ? rgb(item.part.colour) : [1, 1, 1];
    return [0, 1, 2].map(k => Math.max(0.02, Math.min(0.95, a[k] * b[k])));
  }
  // A model's picture, shrunk to at most 128 px, so a bounce can pick up its colours.
  const texCache = new Map();
  async function textureOf(ref) {
    if (!ref || ref.kind !== 'model-image' || !window.SideScrollModels3D) return null;
    const key = (ref.model.id || ref.model.file || '') + '#' + ref.index;
    if (texCache.has(key)) return texCache.get(key);
    let out = null;
    try {
      const wait = (pr, what) => Promise.race([pr, new Promise((_, no) => setTimeout(() => no(new Error(what + ' took too long')), 8000))]);
      const img = new Image(); img.src = await wait(window.SideScrollModels3D.imageUrl(ref.model, ref.index), 'Loading a model picture'); await wait(img.decode(), 'Decoding a model picture');
      const k = Math.min(1, 128 / Math.max(img.naturalWidth, img.naturalHeight)), w = Math.max(1, Math.round(img.naturalWidth * k)), h = Math.max(1, Math.round(img.naturalHeight * k));
      const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, w, h);
      out = { w, h, data: x.getImageData(0, 0, w, h).data };
    } catch (e) { out = null; }
    texCache.set(key, out); return out;
  }
  const hexRgb = h => [1, 3, 5].map(k => parseInt(h.slice(k, k + 2), 16) / 255);

  const QUALITY = [[8, 24, 16], [32, 64, 48], [96, 192, 128]]; // shadow, occlusion and bounce rays per texel
  const PART_IDS = ['direct', 'ambient', 'ao', 'gi'];
  const partsChosen = () => Object.fromEntries(PART_IDS.map(k => [k, $('ll-p-' + k).checked]));

  // ---- Bake ------------------------------------------------------------------------------------------------------------------------
  async function bakeAll() {
    if (running) return;
    $('ll-bake-status').textContent = 'Starting…';
    let can;
    try { can = targets(); } catch (e) { $('ll-bake-status').textContent = `Bake can't start: ${e.message || e}`; return; }
    if (!can.size) { $('ll-bake-status').textContent = 'Nothing to bake: no model part with a second UV set is loaded yet.'; return; }
    running = true; cancelled = false; $('ll-bake').disabled = true; $('ll-bake-cancel').hidden = false;
    const status = $('ll-bake-status');
    status.textContent = 'Starting…';
    try {
      const all = H.items(), occluders = [];
      status.textContent = 'Reading surface colours…';
      for (const i of all.concat(H.casterItems()).filter(i => !i.cut)) {
        const oc = { positions: i.mesh.positions, indices: i.mesh.indices, matrix: i.matrix, albedo: albedoOf(i) };
        const tex = await textureOf(i.image); if (tex && i.mesh.uvs) { oc.tex = tex; oc.uvs = i.mesh.uvs; }
        if (i.mesh.colours) { oc.colourSize = 3; oc.colours = i.linear ? i.mesh.colours.map(c => Math.pow(Math.max(0, c), 1 / 2.2)) : i.mesh.colours; }
        occluders.push(oc);
      }
      const size = Number($('ll-bake-size').value) || 256, aoStrength = Number($('ll-ao').value), exposure = Number($('ll-expo').value);
      const [shadowSamples, aoSamples, giSamples] = QUALITY[Number($('ll-bake-q').value)] || QUALITY[1];
      const parts = partsChosen();
      if (H.casterPending()) { status.textContent = 'A shadow caster\'s model is still loading. Try again in a moment.'; return; }
      const made = new Map(); let n = 0, brightest = 0;
      for (const [partId, its] of can) {
        n++;
        const r = await B.bake({
          receivers: its.map(i => ({ positions: i.mesh.positions, normals: i.mesh.normals, uvs2: i.mesh.uvs2, indices: i.mesh.indices, matrix: i.matrix })),
          occluders, setup: H.setup(), size, shadowSamples, aoSamples, giSamples, giStrength: Number($('ll-gi').value), aoColour: hexRgb($('ll-aocol').value), parts, aoStrength, smooth: Number($('ll-smooth').value),
          onProgress: f => { status.textContent = `Baking part ${n} of ${can.size}… ${Math.round(f * 100)}%`; }, cancelled: () => cancelled
        });
        if (!r) { status.textContent = 'Cancelled. Nothing was changed.'; return; }
        if (!r.covered) { status.textContent = `A part has nothing on its second UV set (${r.covered} texels), so it was skipped.`; continue; }
        brightest = Math.max(brightest, B.brightness(r.light, size));
        made.set(partId, await pngOf(B.toPixels(r.light, size, exposure), size));
      }
      if (!made.size) { if (!/skipped|Cancelled/.test(status.textContent)) status.textContent = 'Nothing was baked.'; return; }
      const old = [], ids = new Map();
      for (const [partId, blob] of made) { const id = newId(); await putImage(id, blob); ids.set(partId, id); }
      const ok = saveParts(p => {
        if (!ids.has(p.id)) return;
        if (p.lightmap?.kind === 'indexeddb') old.push(p.lightmap.id);
        p.lightmap = { kind: 'indexeddb', id: ids.get(p.id) }; p.lightmapStrength = p.lightmapStrength ?? 1;
      });
      if (!ok) { status.textContent = 'The object could not be saved.'; return; }
      for (const id of old) deleteImage(id).catch(() => {});
      status.textContent = `Baked ${made.size} ${made.size === 1 ? 'part' : 'parts'} at ${size} px. Average light ${fmt(brightest)} (1 = as the game's own light).`;
      $('ll-baked').checked = true; H.showBaked(true);
    } catch (e) {
      status.textContent = `Baking failed: ${e.message || e}`;
    } finally {
      running = false; $('ll-bake-cancel').hidden = true; sync();
    }
  }
  $('ll-bake').addEventListener('click', () => bakeAll().catch(e => { $('ll-bake-status').textContent = `Bake failed: ${e && e.message || e}`; }));
  $('ll-bake-cancel').addEventListener('click', () => { cancelled = true; });
  $('ll-baked').addEventListener('change', e => H.showBaked(e.target.checked));
  $('ll-lm').addEventListener('input', e => {
    const s = Number(e.target.value); $('ll-lm-v').textContent = fmt(s);
    clearTimeout(strengthTimer);
    strengthTimer = setTimeout(() => saveParts(p => { if (p.lightmap) p.lightmapStrength = s; }), 200);
  });
  $('ll-lm-remove').addEventListener('click', () => {
    const old = [];
    saveParts(p => { if (p.lightmap) { if (p.lightmap.kind === 'indexeddb') old.push(p.lightmap.id); delete p.lightmap; delete p.lightmapStrength; } });
    for (const id of old) deleteImage(id).catch(() => {});
    $('ll-baked').checked = false; H.showBaked(false); $('ll-bake-status').textContent = 'Light map removed.'; sync();
  });
  // The bake choices live in the object's saved setup (lights3d.js `bake`), so an object comes back as it was left.
  function loadChoices() {
    const b = L3.cleanBake(H.setup().bake || {});
    $('ll-bake-size').value = String(b.size); $('ll-bake-q').value = String(b.quality); $('ll-ao').value = b.ao; $('ll-expo').value = b.expo; $('ll-smooth').value = b.smooth;
    for (const k of PART_IDS) $('ll-p-' + k).checked = b.parts[k];
    $('ll-gi').value = b.gi; $('ll-aocol').value = b.aoColour; sync();
  }
  function saveChoices() {
    const bake = { size: Number($('ll-bake-size').value), quality: Number($('ll-bake-q').value), ao: Number($('ll-ao').value), expo: Number($('ll-expo').value), smooth: Number($('ll-smooth').value), parts: partsChosen(), gi: Number($('ll-gi').value), aoColour: $('ll-aocol').value };
    H.edit(s => { s.bake = bake; });
  }
  for (const id of ['ll-bake-size', 'll-bake-q']) $(id).addEventListener('change', saveChoices);
  for (const id of PART_IDS.map(k => 'll-p-' + k)) $(id).addEventListener('change', saveChoices);
  $('ll-aocol').addEventListener('change', saveChoices);
  for (const id of ['ll-ao', 'll-gi', 'll-expo', 'll-smooth']) $(id).addEventListener('input', () => { sync(); saveChoices(); });
  const opened = () => {
    $('ll-bake-status').textContent = ''; loadChoices();
    // A remembered "Show baked" only holds while the object still has a light map.
    const has = modelParts().some(p => p.lightmap);
    if (!has && H.isShowingBaked()) H.showBaked(false, true);
    $('ll-baked').checked = H.isShowingBaked(); sync();
  };
  H.onOpen(opened);
  if (H.objectName()) opened(); // the first object opened before this file loaded
  // Models load a moment after the object opens: look again once they have.
  const timer = setInterval(() => { if (!running) sync(); }, 1500);
  window.addEventListener('pagehide', () => clearInterval(timer));
  window.SideScrollLightLabBake = { bake: bakeAll, sync };
  sync();
})();
