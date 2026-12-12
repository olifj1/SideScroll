/* Character Lab → 3D stage (anim-lab-body3d.js; docs/CHARACTER_3D_OPTION.md).
 *
 * A two-legged character can have a 3D body: simple shapes (limbs, balls, boxes, cones), each following one bone,
 * drawn instead of its pictures here and in the game. It keeps its rig, animations, props and collider. The body
 * is `setup.body3d` (shapes3d.js), saved with Save like the rest of the setup.
 *
 * - This stage: switch it on, start from the shape person, body widths, turn towards the camera, shade, and the
 *   parts (add, duplicate, delete, mirror to the other side; shape, bone, colour, size, place, turn).
 * - Everywhere in Character Lab (Rig, Props, Animate, Play): a character with its 3D body on is drawn in 3D (an
 *   art renderer: the shapes are drawn into an offscreen WebGL canvas and copied onto the view).
 */
(() => {
  'use strict';
  const core = window.AnimLabCore;
  const S = window.SideScrollShapes3D, GL = window.SideScrollShapes3DGL;
  const canvas = document.getElementById('animlab-canvas');
  const setupSection = document.getElementById('animlab-setup-section');
  if (!core || !S || !GL || !canvas || !setupSection || typeof core.registerArtRenderer !== 'function') return;

  const state = () => core.peekArtRenderState();
  const fits = s => s.family === 'biped';
  const bodyOf = s => (s.setup && s.setup.body3d) || null;
  const isActive = (s = state()) => s.mode === 'setup' && s.setupTool === 'body3d' && fits(s);

  // ---- Drawing -------------------------------------------------------------------------------------
  let off = null, glr = null, renderer = null;
  function rendererFor() {
    if (renderer) return renderer;
    off = document.createElement('canvas');
    glr = off.getContext('webgl', { alpha: true, premultipliedAlpha: false, antialias: true, depth: true, preserveDrawingBuffer: true });
    if (!glr) return null;
    renderer = GL.create(glr, { onTextureLoad: () => core.redrawOnly() });
    return renderer;
  }
  const cleanCache = new WeakMap();
  const cleanBody = raw => { if (!raw) return null; let b = cleanCache.get(raw); if (!b) { b = S.clean(raw); cleanCache.set(raw, b); } return b; };
  core.registerArtRenderer('body3d', args => {
    const s = state();
    if (!fits(s) || s.setupTool === 'atlas' && s.mode === 'setup') return false;
    const body = cleanBody(bodyOf(s));
    if (!S.isOn(body)) return false;
    const r = rendererFor();
    if (!r) return false;
    const w = args.canvas.width, h = args.canvas.height;
    if (off.width !== w || off.height !== h) { off.width = w; off.height = h; }
    glr.viewport(0, 0, w, h);
    glr.clearColor(0, 0, 0, 0);
    glr.clear(glr.COLOR_BUFFER_BIT | glr.DEPTH_BUFFER_BIT);
    glr.enable(glr.DEPTH_TEST);
    glr.depthFunc(glr.LEQUAL);
    glr.enable(glr.BLEND);
    glr.blendFunc(glr.SRC_ALPHA, glr.ONE_MINUS_SRC_ALPHA);
    const facing = (args.view.flipX || 1) < 0 ? -1 : 1;
    const heading = S.headingFor(facing, body.toward);
    const geometry = s.rig.geometry(args.pose, args.restRig);
    const items = S.pose(body, geometry, S.nearIsLeft(heading));
    const view = { cx: args.view.cx, groundY: args.view.groundY, scale: args.view.scale };
    const cam = GL.orthoView(w, h, view);
    r.draw(items, S.worldMatrix(0, 0, 0, 1, heading), { view: cam.view, projection: cam.projection, light: [1, 1, 1], fogAmount: 0 },
      { opacity: args.alpha ?? 1, shade: body.shade });
    const ctx = args.ctx;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(off, 0, 0);
    ctx.restore();
    for (const item of args.heldItems || []) { try { item.draw(); } catch (_) {} }
    return true;
  });

  // ---- Panel ---------------------------------------------------------------------------------------
  const section = document.createElement('section');
  section.className = 'animlab-section animlab-body3d-section';
  section.hidden = true;
  setupSection.insertAdjacentElement('afterend', section);
  const css = document.createElement('style');
  css.textContent = `
.animlab-body3d-section .b3-row{display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin:6px 0}
.animlab-body3d-section .b3-check{display:flex;align-items:center;gap:6px;margin:6px 0;font:600 12px/1.3 system-ui,-apple-system,sans-serif;color:#e6efec}
.animlab-body3d-section .b3-parts{display:flex;flex-direction:column;gap:4px;margin:6px 0;max-height:220px;overflow:auto}
.animlab-body3d-section .b3-part{display:flex;align-items:center;gap:8px;text-align:left;padding:7px 9px;border-radius:10px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.04);color:#e6efec;font:600 12px/1.2 system-ui,-apple-system,sans-serif}
.animlab-body3d-section .b3-part.on{border-color:#7ed8c7;background:rgba(126,216,199,.14)}
.animlab-body3d-section .b3-part i{width:14px;height:14px;border-radius:4px;flex:none;border:1px solid rgba(0,0,0,.4)}
.animlab-body3d-section .b3-part small{margin-left:auto;opacity:.7;font-weight:500}
.animlab-body3d-section .b3-grid{display:grid;grid-template-columns:auto 1fr 64px;gap:4px 8px;align-items:center;font:600 11px/1.2 system-ui,-apple-system,sans-serif;color:#cfdcd8}
.animlab-body3d-section .b3-grid input[type=range]{width:100%}
.animlab-body3d-section .b3-grid input[type=number]{width:64px;font:12px system-ui;padding:3px;border-radius:6px;border:1px solid rgba(255,255,255,.2);background:#0f171b;color:#e6efec}
.animlab-body3d-section select,.animlab-body3d-section input[type=text]{font:13px system-ui;padding:5px;border-radius:7px;border:1px solid rgba(255,255,255,.2);background:#0f171b;color:#e6efec}
.animlab-body3d-section .b3-label{margin:10px 0 4px;font:700 10px/1.2 system-ui;letter-spacing:.08em;text-transform:uppercase;color:#9fb6b0}`;
  document.head.appendChild(css);

  let selectedId = null, builtKey = '', tx = null;
  const h = (tag, attrs = {}, ...kids) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'on') for (const [ev, fn] of Object.entries(v)) el.addEventListener(ev, fn);
      else if (k in el && k !== 'list') el[k] = v; else el.setAttribute(k, v);
    }
    for (const kid of kids.flat()) if (kid != null) el.append(kid);
    return el;
  };
  const edit = (label, fn) => core.edit('setup', label, setup => { setup.body3d = S.clean(setup.body3d) || S.clean({ parts: [] }); fn(setup.body3d); setup.body3d = S.clean(setup.body3d); });
  // Sliders: one Undo step per drag (preview while dragging, commit on release).
  function liveEdit(label, fn, done) {
    if (!tx) tx = core.beginTransaction('setup', label);
    core.previewTransaction(tx, setup => { setup.body3d = S.clean(setup.body3d); fn(setup.body3d); setup.body3d = S.clean(setup.body3d); });
    if (done) { core.commitTransaction(tx); tx = null; }
  }
  const partOf = body => body?.parts.find(p => p.id === selectedId) || null;

  // ---- Pictures on parts: stored as PNG in the artwork database (Project Backup and exports carry them) ----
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
  // Any picture → a PNG no bigger than 1024 px (publishing takes PNG).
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
  picker.dataset.body3dPicture = '';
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
      edit('Add a picture', b => { const q = b.parts.find(x => x.id === partId); if (q) { q.texture = { kind: 'indexeddb', id }; q.map ||= 'wrap'; } });
    } catch (error) { alert(error.message || String(error)); }
  });

  // A labelled slider + number for a field of the body or the selected part.
  function slider(label, get, set, min, max, step, unit = '') {
    const range = h('input', { type: 'range', min, max, step });
    const num = h('input', { type: 'number', min, max, step, inputMode: 'decimal' });
    const sync = () => { const v = get(); if (v == null) return; if (document.activeElement !== range) range.value = v; if (document.activeElement !== num) num.value = +Number(v).toFixed(3); };
    range.addEventListener('input', () => liveEdit(label, b => set(b, Number(range.value)), false));
    range.addEventListener('change', () => liveEdit(label, b => set(b, Number(range.value)), true));
    num.addEventListener('change', () => { const v = Number(num.value); if (Number.isFinite(v)) edit(label, b => set(b, v)); });
    sync();
    return { nodes: [h('span', { textContent: label + (unit ? ` (${unit})` : '') }), range, num], sync };
  }

  let syncers = [];
  function build(s) {
    const body = cleanBody(bodyOf(s));
    section.replaceChildren();
    syncers = [];
    section.append(h('div', { className: 'animlab-section-title', textContent: '3D body · shapes on the rig' }));
    if (!body) {
      section.append(
        h('p', { className: 'animlab-contact-note', textContent: 'Build this character from simple 3D shapes — limbs, balls, boxes and cones — that follow its bones. It keeps its rig, animations and props, and is drawn in 3D here and in the game.' }),
        h('div', { className: 'b3-row' },
          h('button', { type: 'button', textContent: 'Start from the shape person', on: { click: () => { core.edit('setup', 'Start a 3D body', setup => { setup.body3d = S.starter(); }); selectedId = null; } } })));
      return;
    }
    const onBox = h('input', { type: 'checkbox', checked: body.enabled, on: { change: () => edit(onBox.checked ? 'Use the 3D body' : 'Use the pictures', b => { b.enabled = onBox.checked; }) } });
    section.append(h('label', { className: 'b3-check' }, onBox, 'Draw it in 3D (here and in the game)'));
    section.append(h('div', { className: 'b3-label', textContent: 'Body' }));
    const grid = h('div', { className: 'b3-grid' });
    for (const sl of [
      slider('Shoulders', () => cleanBody(bodyOf(state()))?.shoulder, (b, v) => { b.shoulder = v; }, 0, 0.25, 0.005),
      slider('Hips', () => cleanBody(bodyOf(state()))?.hip, (b, v) => { b.hip = v; }, 0, 0.25, 0.005),
      slider('Turn to camera', () => cleanBody(bodyOf(state()))?.toward, (b, v) => { b.toward = v; }, -45, 45, 1, '°'),
      slider('Shade', () => cleanBody(bodyOf(state()))?.shade, (b, v) => { b.shade = v; }, 0, 1, 0.05)
    ]) { grid.append(...sl.nodes); syncers.push(sl.sync); }
    section.append(grid,
      h('p', { className: 'animlab-contact-note', textContent: 'Shade 0 = flat, lit like the painted scenery; higher gives the shapes light and shadow. Turn to camera shows a little of its front (held props are placed for 0°).' }));

    // Parts
    section.append(h('div', { className: 'b3-label', textContent: `Parts (${body.parts.length})` }));
    const list = h('div', { className: 'b3-parts' });
    for (const p of body.parts) {
      list.append(h('button', { type: 'button', className: `b3-part${p.id === selectedId ? ' on' : ''}`, on: { click: () => { selectedId = p.id === selectedId ? null : p.id; builtKey = ''; render(); } } },
        h('i', { style: `background:${p.colour}` }), p.name, h('small', { textContent: S.boneLabel(p.bone) + (p.mirror ? ' · both sides' : '') })));
    }
    section.append(list);
    const shapeAdd = h('select', {}, ...Object.entries(S.SHAPES).map(([k, v]) => h('option', { value: k, textContent: v })));
    const boneAdd = h('select', {}, ...Object.keys(S.MAIN_BONES).map(k => h('option', { value: k, textContent: S.boneLabel(k).replace(' (left)', '') })));
    boneAdd.value = 'spine';
    section.append(h('div', { className: 'b3-row' }, shapeAdd, boneAdd,
      h('button', { type: 'button', textContent: '+ Add part', on: { click: () => {
        const part = S.cleanPart({ id: S.newPartId(), shape: shapeAdd.value, bone: boneAdd.value, mirror: /\.L$/.test(boneAdd.value), colour: '#c9b79c' });
        edit('Add a part', b => { b.parts.push(part); });
        selectedId = part.id; builtKey = '';
      } } })));

    const p = partOf(body);
    if (p) {
      section.append(h('div', { className: 'b3-label', textContent: 'Selected part' }));
      const name = h('input', { type: 'text', value: p.name, maxLength: 40, on: { change: () => edit('Rename part', b => { const q = partOf(b); if (q) q.name = name.value; }) } });
      const colour = h('input', { type: 'color', value: p.colour, on: { input: () => liveEdit('Part colour', b => { const q = partOf(b); if (q) q.colour = colour.value; }, false), change: () => liveEdit('Part colour', b => { const q = partOf(b); if (q) q.colour = colour.value; }, true) } });
      const shape = h('select', { on: { change: () => edit('Part shape', b => { const q = partOf(b); if (q) q.shape = shape.value; }) } }, ...Object.entries(S.SHAPES).map(([k, v]) => h('option', { value: k, textContent: v })));
      shape.value = p.shape;
      const bone = h('select', { on: { change: () => edit('Part bone', b => { const q = partOf(b); if (q) { q.bone = bone.value; if (S.otherSide(q.bone) === q.bone) q.mirror = false; } }) } },
        ...Object.keys(S.BONES).map(k => h('option', { value: k, textContent: S.boneLabel(k) })));
      bone.value = p.bone;
      const mirror = h('input', { type: 'checkbox', checked: p.mirror, disabled: S.otherSide(p.bone) === p.bone, on: { change: () => edit('Mirror part', b => { const q = partOf(b); if (q) q.mirror = mirror.checked; }) } });
      section.append(h('div', { className: 'b3-row' }, name, colour), h('div', { className: 'b3-row' }, shape, bone),
        h('label', { className: 'b3-check' }, mirror, 'Both sides (a mirrored copy on the other side)'));
      const g = h('div', { className: 'b3-grid' });
      const field = (label, key, min, max, step, unit) => slider(label, () => partOf(cleanBody(bodyOf(state())))?.[key], (b, v) => { const q = partOf(b); if (q) q[key] = v; }, min, max, step, unit);
      const fields = p.shape === 'limb' || p.shape === 'cone'
        ? [field('Start radius', 'r1', 0.002, 0.3, 0.002), field('End radius', 'r2', 0.002, 0.3, 0.002), field('Length ×', 'len', 0.05, 3, 0.05),
          ...(p.shape === 'limb' ? [field('Depth ×', 'flat', 0.2, 3, 0.05)] : [])]
        : [field('Width', 'rx', 0.002, 0.5, 0.002), field('Height', 'ry', 0.002, 0.5, 0.002), field('Depth', 'rz', 0.002, 0.5, 0.002),
          ...(p.shape === 'box' ? [field('Rounding', 'round', 0, 1, 0.05)] : [])];
      fields.push(field('Along the bone', 'along', -0.5, 1.5, 0.01), field('Forward', 'fx', -0.3, 0.3, 0.002), field('Up', 'fy', -0.3, 0.3, 0.002),
        field('Outward', 'fz', -0.3, 0.3, 0.002), field('Tip', 'tx', -180, 180, 1, '°'), field('Spin', 'ty', -180, 180, 1, '°'), field('Lean', 'tz', -180, 180, 1, '°'));
      for (const f of fields) { g.append(...f.nodes); syncers.push(f.sync); }
      section.append(g);
      // Its picture.
      section.append(h('div', { className: 'b3-label', textContent: 'Picture on this part' }));
      if (!p.texture) {
        section.append(h('div', { className: 'b3-row' },
          h('button', { type: 'button', textContent: 'Add a picture…', on: { click: () => { pickFor = p.id; picker.click(); } } })),
          h('p', { className: 'animlab-contact-note', textContent: 'Wrap round: the picture goes round the shape (left edge at the back). Front only: it sits on the front, the rest keeps the colour — good for faces, buttons, belts. Clear parts of a PNG show the colour.' }));
      } else {
        const map = h('select', { on: { change: () => edit('Picture fit', b => { const q = partOf(b); if (q) q.map = map.value; }) } },
          h('option', { value: 'wrap', textContent: 'Wrap round' }), h('option', { value: 'front', textContent: 'Front only' }));
        map.value = p.map || 'wrap';
        const tg = h('div', { className: 'b3-grid' });
        for (const f of [field('Picture size', 'mapScale', 0.1, 4, 0.05), field('Across', 'mapX', -1, 1, 0.01), field('Up', 'mapY', -1, 1, 0.01)]) { tg.append(...f.nodes); syncers.push(f.sync); }
        section.append(h('div', { className: 'b3-row' }, map,
          h('button', { type: 'button', textContent: 'Replace…', on: { click: () => { pickFor = p.id; picker.click(); } } }),
          h('button', { type: 'button', textContent: 'Remove picture', on: { click: () => edit('Remove picture', b => { const q = partOf(b); if (q) { delete q.texture; delete q.map; } }) } })), tg);
      }
      section.append(h('div', { className: 'b3-row' },
        h('button', { type: 'button', textContent: 'Duplicate', on: { click: () => { const copy = S.cleanPart({ ...p, id: S.newPartId(), name: `${p.name} copy` }); edit('Duplicate part', b => { b.parts.push(copy); }); selectedId = copy.id; builtKey = ''; } } }),
        h('button', { type: 'button', textContent: 'Delete part', on: { click: () => { edit('Delete part', b => { b.parts = b.parts.filter(q => q.id !== p.id); }); selectedId = null; builtKey = ''; } } })));
    }
    section.append(h('div', { className: 'b3-row' },
      h('button', { type: 'button', textContent: 'Remove the 3D body', on: { click: () => { if (confirm('Remove this character’s 3D body? (Undo brings it back until you leave.)')) { core.edit('setup', 'Remove the 3D body', setup => { setup.body3d = null; }); selectedId = null; } } } })),
      h('p', { className: 'animlab-contact-note', textContent: 'Sizes are in the character’s own units (it is about 1.2 tall). Save keeps the 3D body with this character, so exports, backups and publishing carry it.' }));
  }
  function render() {
    const s = state();
    section.hidden = !isActive(s);
    if (section.hidden) return;
    const body = cleanBody(bodyOf(s));
    const p = partOf(body);
    // Rebuild only when what is listed changes (never mid-drag); otherwise just refresh the numbers.
    const key = JSON.stringify([s.characterId, !!body, body?.enabled, body?.parts.map(q => [q.id, q.name, q.colour, q.bone, q.mirror, q.shape]), selectedId, p?.shape, p?.texture?.id || p?.texture?.file || '', p?.map]);
    if (key !== builtKey && !tx) { builtKey = key; build(s); }
    else for (const sync of syncers) sync();
  }
  core.subscribe(() => render());
  render();
  window.AnimLabBody3D = Object.freeze({ select: id => { selectedId = id; builtKey = ''; render(); }, selected: () => selectedId });
})();
