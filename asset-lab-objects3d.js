/* Asset Lab → 3D objects (asset-lab-objects3d.js; objects3d.js; docs/CHARACTER_3D_OPTION.md §10).
 *
 * + Add ▾ → New 3D object makes an imported asset whose art is built from shapes (box, ball, post, open cone),
 * each with a colour and optionally a picture. This file is its section: the shapes (add, duplicate, delete,
 * mirror left–right or front–back; size, place, turn), Shade, and a session-only *Look round* for the stage.
 * Everything else (name, library, height, floor line, collision, behaviours, interactions) is Asset Lab's as for
 * any imported asset. Edits save at once (the asset library); when the object's size changes, placed copies
 * are rescaled so each keeps its look (asset-library.js rescalePlaced).
 */
(() => {
  'use strict';
  const O = window.SideScrollObjects3D, Lib = window.SideScrollAssetLibrary, host = window.AssetLabHost;
  const section = document.getElementById('assetlab-object3d-section');
  const newBtn = document.getElementById('assetlab-new-object3d');
  if (!O || !Lib || !host || !section || !O.preview()) { if (newBtn) newBtn.hidden = true; return; }

  const css = document.createElement('style');
  css.textContent = `
.assetlab-object3d .o3-row{display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin:6px 0}
.assetlab-object3d .o3-parts{display:flex;flex-direction:column;gap:4px;margin:6px 0;max-height:240px;overflow:auto}
.assetlab-object3d .o3-part{display:flex;align-items:center;gap:8px;text-align:left;padding:7px 9px;border-radius:10px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.04);color:inherit;font:600 12px/1.2 system-ui,-apple-system,sans-serif}
.assetlab-object3d .o3-part.on{border-color:#7ed8c7;background:rgba(126,216,199,.14)}
.assetlab-object3d .o3-part i{width:14px;height:14px;border-radius:4px;flex:none;border:1px solid rgba(0,0,0,.4)}
.assetlab-object3d .o3-part small{margin-left:auto;opacity:.7;font-weight:500}
.assetlab-object3d .o3-grid{display:grid;grid-template-columns:auto 1fr 64px;gap:4px 8px;align-items:center;font:600 11px/1.2 system-ui,-apple-system,sans-serif}
.assetlab-object3d .o3-grid input[type=range]{width:100%}
.assetlab-object3d .o3-grid input[type=number]{width:64px;font:12px system-ui;padding:3px;border-radius:6px;border:1px solid rgba(255,255,255,.2);background:#0f171b;color:#e6efec}
.assetlab-object3d select,.assetlab-object3d input[type=text]{font:13px system-ui;padding:5px;border-radius:7px;border:1px solid rgba(255,255,255,.2);background:#0f171b;color:#e6efec}
.assetlab-object3d .o3-label{margin:10px 0 4px;font:700 10px/1.2 system-ui;letter-spacing:.08em;text-transform:uppercase;opacity:.75}`;
  document.head.appendChild(css);

  const h = (tag, attrs = {}, ...kids) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'on') for (const [ev, fn] of Object.entries(v)) el.addEventListener(ev, fn);
      else if (k in el && k !== 'list') el[k] = v; else el.setAttribute(k, v);
    }
    for (const kid of kids.flat()) if (kid != null) el.append(kid);
    return el;
  };

  let yaw = 0, selectedId = null, builtKey = '', before = null;
  const current = () => { const e = host.current(); return e && O.isObject(e.art) ? e : null; };
  const artOf = e => O.clean(e.art);

  // Saves the object. live: a slider is moving (copies are rescaled when it is let go).
  function write(fn, live = false) {
    const entry = current();
    if (!entry) return;
    const art = artOf(entry);
    if (!before) before = { name: entry.name, w: art.width, h: art.height };
    fn(art);
    const next = O.clean(art);
    Lib.update(entry.name, { art: next });
    if (!live) commit();
    host.redraw();
    if (!live) render();
  }
  // The object's size changed: placed copies, its starting height and Asset Lab's height grow with it.
  function commit() {
    const b = before; before = null;
    const entry = b && Lib.get(b.name);
    if (!entry) return;
    const fw = entry.art.width / b.w, fh = entry.art.height / b.h;
    if (Math.abs(fw - 1) > 0.002 || Math.abs(fh - 1) > 0.002) {
      Lib.rescalePlaced(entry.name, fw, fh);
      Lib.update(entry.name, { height: entry.height * fh });
      const lh = host.layoutHeight(entry.name);
      if (lh != null) host.setLayoutHeight(entry.name, lh * fh);
    }
    host.saved('Saved');
    host.redraw();
  }

  function slider(label, get, set, min, max, step) {
    const range = h('input', { type: 'range', min, max, step });
    const numIn = h('input', { type: 'number', step, inputMode: 'decimal' });
    const v = get(); range.value = v; numIn.value = +Number(v).toFixed(3);
    range.addEventListener('input', () => { numIn.value = range.value; write(a => set(a, Number(range.value)), true); });
    range.addEventListener('change', () => { commit(); render(); });
    numIn.addEventListener('change', () => { const n = Number(numIn.value); if (Number.isFinite(n)) write(a => set(a, n)); });
    return [h('span', { textContent: label }), range, numIn];
  }
  const partSet = (key) => (a, v) => { const p = a.parts.find(x => x.id === selectedId); if (p) p[key] = v; };

  // ---- Pictures on parts: PNG in the artwork database (Project Backup carries it; publishing writes a file) ----
  const ART_DB = () => window.SideScrollProjectStore?.artDbName?.() || 'sidescroll-animlab-art-v1';
  function putImage(id, blob) {
    return new Promise((resolve, reject) => {
      const r = indexedDB.open(ART_DB(), 1);
      r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains('atlas-images')) r.result.createObjectStore('atlas-images'); };
      r.onerror = () => reject(r.error);
      r.onsuccess = () => {
        const db = r.result, t = db.transaction('atlas-images', 'readwrite');
        t.objectStore('atlas-images').put(blob, id);
        t.oncomplete = () => { db.close(); resolve(); };
        t.onerror = () => { db.close(); reject(t.error); };
      };
    });
  }
  function toPng(file) {
    return new Promise((resolve, reject) => {
      const img = new Image(), url = URL.createObjectURL(file);
      img.onload = () => {
        const k = Math.min(1, 1024 / Math.max(img.naturalWidth, img.naturalHeight));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        c.toBlob(b => b ? resolve(b) : reject(Error('Could not read the picture.')), 'image/png');
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(Error('That file is not a picture this browser can read.')); };
      img.src = url;
    });
  }
  const picker = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*', hidden: true });
  picker.dataset.object3dPicture = '';
  document.body.appendChild(picker);
  let pickFor = null;
  picker.addEventListener('change', async () => {
    const file = picker.files?.[0], partId = pickFor;
    picker.value = '';
    if (!file || !partId) return;
    try {
      const png = await toPng(file);
      const id = `image-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      await putImage(id, png);
      write(a => { const q = a.parts.find(x => x.id === partId); if (q) { q.texture = { kind: 'indexeddb', id }; q.map ||= 'wrap'; } });
    } catch (error) { alert(error.message || String(error)); }
  });
  O.preview().onLoad(() => host.redraw());

  // ---- New 3D object --------------------------------------------------------------------------------
  function newObject(preset = 'crate') {
    const art = O.starter(preset);
    const entry = Lib.add({
      label: O.PRESETS[preset]?.label || '3D object', group: '3D OBJECTS',
      scope: host.filter() === 'puzzle' ? 'puzzle' : 'environment', category: 'dressing',
      height: Math.max(0.25, Math.min(12, art.height / 1000)), groundLine: 0, art
    });
    selectedId = art.parts[0]?.id || null;
    host.show(entry.name);
    host.saved('3D object created');
    host.focusName();
  }
  newBtn?.addEventListener('click', () => newObject('crate'));

  // ---- The section ----------------------------------------------------------------------------------
  function render() {
    const entry = current();
    section.hidden = !entry;
    if (!entry) { builtKey = ''; return; }
    const art = artOf(entry);
    if (!art.parts.some(p => p.id === selectedId)) selectedId = art.parts[0]?.id || null;
    const key = JSON.stringify([entry.name, art, selectedId]);
    if (key === builtKey) return;
    builtKey = key;
    const kids = [h('div', { className: 'assetlab-control-heading' }, h('small', { textContent: '3D OBJECT' }), h('strong', { textContent: 'Shapes' }))];
    kids.push(h('div', { className: 'o3-grid' },
      slider('Shade', () => art.shade, (a, v) => { a.shade = v; }, 0, 1, 0.01),
      h('span', { textContent: 'Look round (°)' }),
      (() => { const r = h('input', { type: 'range', min: -70, max: 70, step: 1, value: yaw }); r.addEventListener('input', () => { yaw = Number(r.value); host.redraw(); }); return r; })(),
      h('small', { textContent: 'preview only' })));
    kids.push(h('p', { className: 'assetlab-note', textContent: 'Seen side-on in the game, lit like the scenery (Shade 0 = flat). Look round turns this preview only, so you can check its depth.' }));

    kids.push(h('div', { className: 'o3-label', textContent: `Shapes (${art.parts.length})` }));
    kids.push(h('div', { className: 'o3-parts' }, art.parts.map(p => h('button', {
      type: 'button', className: 'o3-part' + (p.id === selectedId ? ' on' : ''), on: { click: () => { selectedId = p.id; render(); } }
    }, h('i', { style: `background:${p.colour}` }), p.name + (p.mirror ? ' ×2' : ''), h('small', { textContent: O.SHAPES[p.shape].split(' ')[0] })))));
    const addShape = h('select', {}, Object.entries(O.SHAPES).map(([v, t]) => h('option', { value: v, textContent: t })));
    kids.push(h('div', { className: 'o3-row' }, addShape, h('button', { type: 'button', textContent: '+ Add shape', on: { click: () => {
      const p = O.cleanPart({ shape: addShape.value, name: O.SHAPES[addShape.value].split(' ')[0], y: addShape.value === 'limb' || addShape.value === 'cone' ? 0 : 0.25 });
      selectedId = p.id;
      write(a => a.parts.push(p));
    } } })));
    const presetSel = h('select', {}, h('option', { value: '', textContent: 'Start again from…' }), Object.entries(O.PRESETS).map(([v, d]) => h('option', { value: v, textContent: d.label })));
    presetSel.addEventListener('change', () => {
      const v = presetSel.value; presetSel.value = '';
      if (!v || !confirm(`Replace every shape of this object with “${O.PRESETS[v].label}”?`)) return;
      const fresh = O.starter(v); selectedId = fresh.parts[0]?.id;
      write(a => { a.parts = fresh.parts; });
    });
    kids.push(h('div', { className: 'o3-row' }, presetSel));

    const p = art.parts.find(x => x.id === selectedId);
    if (p) {
      kids.push(h('div', { className: 'o3-label', textContent: 'This shape' }));
      const name = h('input', { type: 'text', value: p.name, maxLength: 40 });
      name.addEventListener('change', () => write(a => partSet('name')(a, name.value)));
      const colour = h('input', { type: 'color', value: p.colour });
      colour.addEventListener('input', () => write(a => partSet('colour')(a, colour.value), true));
      colour.addEventListener('change', () => { commit(); render(); });
      const shape = h('select', {}, Object.entries(O.SHAPES).map(([v, t]) => h('option', { value: v, textContent: t, selected: v === p.shape })));
      shape.addEventListener('change', () => write(a => partSet('shape')(a, shape.value)));
      const mirror = h('select', {}, [['', 'Just this one'], ['x', 'Also on the other side (left ↔ right)'], ['z', 'Also at the back (front ↔ back)']]
        .map(([v, t]) => h('option', { value: v, textContent: t, selected: v === p.mirror })));
      mirror.addEventListener('change', () => write(a => partSet('mirror')(a, mirror.value)));
      kids.push(h('div', { className: 'o3-row' }, name, colour, shape), h('div', { className: 'o3-row' }, mirror));
      const rows = [];
      if (p.shape === 'limb' || p.shape === 'cone') {
        rows.push(...slider('Radius at the bottom (m)', () => p.r1, partSet('r1'), 0.005, 2, 0.005),
          ...slider('Radius at the top (m)', () => p.r2, partSet('r2'), 0.005, 2, 0.005),
          ...slider('Length up (m)', () => p.len, partSet('len'), 0.01, 6, 0.01));
        if (p.shape === 'limb') rows.push(...slider('Flatten (across ÷ deep)', () => p.flat, partSet('flat'), 0.2, 5, 0.01));
      } else {
        rows.push(...slider('Half width (m)', () => p.w, partSet('w'), 0.005, 3, 0.005),
          ...slider('Half height (m)', () => p.h, partSet('h'), 0.005, 3, 0.005),
          ...slider('Half depth (m)', () => p.d, partSet('d'), 0.005, 3, 0.005));
        if (p.shape === 'box') rows.push(...slider('Rounded edges', () => p.round, partSet('round'), 0, 1, 0.01));
      }
      rows.push(...slider('Across (m, + right)', () => p.x, partSet('x'), -3, 3, 0.005),
        ...slider('Up (m)', () => p.y, partSet('y'), -0.5, 6, 0.005),
        ...slider('Depth (m, + nearer)', () => p.z, partSet('z'), -3, 3, 0.005),
        ...slider('Tip forward (°)', () => p.tx, partSet('tx'), -180, 180, 1),
        ...slider('Turn round (°)', () => p.ty, partSet('ty'), -180, 180, 1),
        ...slider('Lean (°)', () => p.tz, partSet('tz'), -180, 180, 1));
      kids.push(h('div', { className: 'o3-grid' }, rows));

      kids.push(h('div', { className: 'o3-label', textContent: 'Picture on this shape' }));
      if (!p.texture) {
        kids.push(h('div', { className: 'o3-row' }, h('button', { type: 'button', textContent: 'Add a picture…', on: { click: () => { pickFor = p.id; picker.click(); } } })));
      } else {
        const map = h('select', {}, [['wrap', 'Wrap round'], ['front', 'Front only (facing the camera)']].map(([v, t]) => h('option', { value: v, textContent: t, selected: v === p.map })));
        map.addEventListener('change', () => write(a => partSet('map')(a, map.value)));
        kids.push(h('div', { className: 'o3-row' }, map,
          h('button', { type: 'button', textContent: 'Replace…', on: { click: () => { pickFor = p.id; picker.click(); } } }),
          h('button', { type: 'button', textContent: 'Remove picture', on: { click: () => write(a => { const q = a.parts.find(x => x.id === p.id); if (q) delete q.texture; }) } })));
        kids.push(h('div', { className: 'o3-grid' },
          ...slider('Picture size', () => p.mapScale, partSet('mapScale'), 0.1, 10, 0.01),
          ...slider('Across', () => p.mapX, partSet('mapX'), -1, 1, 0.01),
          ...slider('Up', () => p.mapY, partSet('mapY'), -1, 1, 0.01)));
        kids.push(h('p', { className: 'assetlab-note', textContent: 'The picture is drawn as it is: the shape’s colour shows only where the picture is clear (or, front only, round the sides).' }));
      }
      kids.push(h('div', { className: 'o3-row' },
        h('button', { type: 'button', textContent: 'Duplicate', on: { click: () => {
          const copy = O.cleanPart({ ...p, id: undefined, name: p.name + ' copy', x: p.x + 0.1 }); selectedId = copy.id;
          write(a => a.parts.splice(a.parts.findIndex(x => x.id === p.id) + 1, 0, copy));
        } } }),
        h('button', { type: 'button', className: 'assetlab-danger', textContent: 'Delete shape', on: { click: () => {
          if (art.parts.length <= 1) { alert('An object needs at least one shape.'); return; }
          write(a => { a.parts = a.parts.filter(x => x.id !== p.id); });
        } } })));
    }
    section.replaceChildren(...kids);
  }

  window.AssetLabObjects3D = Object.freeze({ sync: render, yaw: () => yaw, newObject, selected: () => selectedId });
  render();
})();
