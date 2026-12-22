/* Character Lab → 3D stage (anim-lab-body3d.js; docs/CHARACTER_3D_OPTION.md).
 *
 * A two-legged character can have a 3D body: simple shapes (limbs, balls, boxes, cones), each following one bone,
 * drawn instead of its pictures here and in the game. It keeps its rig, animations, props and collider. The body
 * is `setup.body3d` (shapes3d.js), saved with Save like the rest of the setup.
 *
 * - This stage: switch it on, start from the shape person, body widths, turn towards the camera, shade, and the
 *   parts (add, duplicate, delete, mirror to the other side; shape, bone, colour, size, place, turn).
 * - Made models (3D PR 4, models3d.js): *Import a 3D model (.glb)…* — a whole character set (parts named after
 *   bones go on those bones, others on the nearest) or single parts; *Download the rig as a model* gives a .glb of
 *   the body at rest with every part named, to model over.
 * - Everywhere in Character Lab (Rig, Props, Animate, Play): a character with its 3D body on is drawn in 3D (an
 *   art renderer: the shapes are drawn into an offscreen WebGL canvas and copied onto the view).
 */
(() => {
  'use strict';
  const core = window.AnimLabCore;
  const S = window.SideScrollShapes3D, GL = window.SideScrollShapes3DGL, Models = window.SideScrollModels3D;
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
    const own = cleanBody(bodyOf(s));
    if (!S.isOn(own)) return false;
    const body = window.AnimLabWardrobe?.dress(s, own) || own; // in the clothes being tried on (anim-lab-wardrobe.js)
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
.animlab-body3d-section button:not(.b3-part):not(.wd-now){min-height:34px;padding:6px 11px;border-radius:10px;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.07);color:#e6efec;font:650 12px/1.2 system-ui,-apple-system,sans-serif;touch-action:manipulation}
.animlab-body3d-section button:disabled{opacity:.4}
.animlab-body3d-section .b3-row{display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin:6px 0}
.animlab-body3d-section .b3-check{display:flex;align-items:center;gap:6px;margin:6px 0;font:600 12px/1.3 system-ui,-apple-system,sans-serif;color:#e6efec}
.animlab-body3d-section .b3-parts{display:flex;flex-direction:column;gap:4px;margin:6px 0;max-height:220px;overflow:auto}
.animlab-body3d-section .b3-part{display:flex;align-items:center;gap:8px;text-align:left;padding:7px 9px;border-radius:10px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.04);color:#e6efec;font:600 12px/1.2 system-ui,-apple-system,sans-serif}
.animlab-body3d-section .b3-part.on{border-color:#7ed8c7;background:rgba(126,216,199,.14)}
.animlab-body3d-section .b3-part i{width:14px;height:14px;border-radius:4px;flex:none;border:1px solid rgba(0,0,0,.4)}
.animlab-body3d-section .b3-part small{margin-left:auto;opacity:.7;font-weight:500}
.animlab-body3d-section .b3-grid{display:grid;grid-template-columns:minmax(0,1fr) 64px;gap:2px 8px;align-items:center;font:600 11px/1.2 system-ui,-apple-system,sans-serif;color:#cfdcd8}
.animlab-body3d-section .b3-grid>span{grid-column:1/-1;margin-top:6px}
.animlab-body3d-section .b3-grid input[type=range]{width:100%;min-width:0;margin:0;touch-action:pan-x}
.animlab-body3d-section .b3-grid input[type=number]{width:64px;font:12px system-ui;padding:3px;border-radius:6px;border:1px solid rgba(255,255,255,.2);background:#0f171b;color:#e6efec}
.animlab-body3d-section select,.animlab-body3d-section input[type=text]{font:13px system-ui;padding:5px;border-radius:7px;border:1px solid rgba(255,255,255,.2);background:#0f171b;color:#e6efec}
.animlab-body3d-section .b3-tabs button{flex:1}
.animlab-body3d-section .b3-row.b3-tabs button[aria-pressed=true]{border-color:#7ed8c7;background:rgba(126,216,199,.22)}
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

  // ---- Made models (.glb) ------------------------------------------------------------------------------
  let pending = null; // {file, model, buffer, how 'rig'|'fit'|'keep', keep 'legs'|'height', gameHeight, tallness, mode, prep, rows}
  const restGeometry = s => s.rig.geometry(s.rig.restPose(s.setup?.rig), s.setup?.rig);
  const restRigOf = s => s.rig.normalizedRestRig ? s.rig.normalizedRestRig(s.setup?.rig) : s.setup?.rig;
  const modelPicker = Object.assign(document.createElement('input'), { type: 'file', accept: '.glb,model/gltf-binary', hidden: true });
  modelPicker.dataset.body3dModel = '';
  document.body.appendChild(modelPicker);
  if (Models) Models.onLoad(() => core.redrawOnly());
  modelPicker.addEventListener('change', async () => {
    const file = modelPicker.files?.[0];
    modelPicker.value = '';
    if (!file || !Models) return;
    try {
      const buffer = await file.arrayBuffer();
      const model = Models.parse(buffer);
      const s = state();
      // A whole character (it has a head and feet or legs) is fitted to the rig's height; loose parts keep their size.
      const bones = Models.bonesIn(model.nodes);
      const whole = bones.includes('head') && bones.some(b => /^(foot|lowerLeg)\./.test(b || ''));
      // A whole character whose parts sit on their joints can move the rig to fit it (each part turns where it was made to).
      const found = whole ? Models.rigFromModel(model, { restRig: restRigOf(s) }) : { missing: [] };
      const rigOk = !found.missing;
      // The same character again (its joints are where the rig's are), say without its hat: it stays the size it is, even if it is
      // now shorter. Another character is scaled to keep the height in the game.
      const was = restRigOf(s)?.joints, again = rigOk && !!bodyOf(s) && !!was
        && ['spine', 'chest', 'neck', 'kneeNear', 'ankleNear', 'elbowNear'].every(j => Math.hypot(found.rig.joints[j].x - was[j]?.x, found.rig.joints[j].y - was[j]?.y) < 0.012);
      pending = { file: file.name, model, buffer, how: rigOk ? 'rig' : whole ? 'fit' : 'keep', rigOk, keep: 'legs', gameHeight: !again, again,
        tallness: 1.6, mode: whole ? 'replace' : 'add' };
      replan();
    } catch (error) { alert(error.message || String(error)); }
  });
  function replan() {
    const s = state();
    const prep = pending.how === 'rig'
      ? Models.rigFromModel(pending.model, { restRig: restRigOf(s), keep: pending.keep })
      : Models.prepare(pending.model, { geometry: restGeometry(s), body: cleanBody(bodyOf(s)) || {}, fit: pending.how === 'fit', tallness: pending.tallness });
    const old = new Map((pending.rows || []).map(r => [r.node, r]));
    pending.prep = prep;
    pending.rows = prep.rows.map(r => old.has(r.node) && old.get(r.node).picked ? { ...r, bone: old.get(r.node).bone, picked: true } : r);
    builtKey = ''; render();
  }
  async function finishImport() {
    const s = state(), p = pending;
    try {
      const ref = await Models.put(p.buffer);
      Models.remember(ref, p.model);
      const rows = p.rows.filter(r => r.bone);
      const rig = p.how === 'rig' ? p.prep.rig : null;
      const geometry = rig ? s.rig.geometry(s.rig.restPose(rig), rig) : restGeometry(s);
      const parts = Models.partsFor(p.model, rows, p.prep, { geometry, ref }).map(q => p.linear ? S.cleanPart({ ...q, linear: true }) : q);
      if (!parts.length) { alert('Nothing to import: every part is left out.'); return; }
      const oldTop = restGeometry(s).headTop?.y || 1.2;
      core.edit('setup', `Import ${p.file}`, setup => {
        const body = S.clean(setup.body3d) || S.clean({ parts: [] });
        body.enabled = true;
        if (p.mode === 'replace') body.parts = [];
        body.parts.push(...parts);
        if (p.how !== 'keep') { body.shoulder = p.prep.shoulder; body.hip = p.prep.hip; }
        setup.body3d = S.clean(body);
        if (rig) {
          // The rig now has the model's proportions: this character's own rig from here on (not its template's).
          setup.rig = JSON.parse(JSON.stringify(rig));
          const link = setup.rigTemplate || core.rigTemplateState?.()?.link;
          if (link?.id) setup.rigTemplate = { id: link.id, mode: 'unique', revision: link.revision || 1 };
          // Same height in the game: a taller rig is drawn smaller, and the collider (rig units) grows to match.
          const r = p.prep.height / oldTop;
          if (p.gameHeight && Math.abs(r - 1) > 0.001) {
            setup.scale = Math.max(0.55, Math.min(8, (Number(setup.scale) || 1) / r));
            if (setup.collider && typeof setup.collider === 'object')
              for (const [key, v] of Object.entries(setup.collider)) if (typeof v === 'number') setup.collider[key] = v * r;
          }
        }
      });
      selectedId = parts[0].id;
      pending = null; builtKey = ''; render();
    } catch (error) { alert(error.message || String(error)); }
  }
  function importSheet() {
    const p = pending, nodes = [];
    nodes.push(h('div', { className: 'b3-label', textContent: `Importing ${p.file}` }));
    nodes.push(h('p', { className: 'animlab-contact-note', textContent: `${p.rows.length} part${p.rows.length === 1 ? '' : 's'}. Parts named after a bone go on it; the others on the nearest bone — change any below, or leave one out.` }));
    const boneOptions = sel => [h('option', { value: '', textContent: 'Leave out', selected: !sel }),
      ...Object.keys(S.BONES).map(k => h('option', { value: k, textContent: S.boneLabel(k), selected: k === sel }))];
    const list = h('div', { className: 'b3-parts' });
    for (const row of p.rows) {
      const sel = h('select', { on: { change: () => { row.bone = sel.value || null; row.picked = true; } } }, ...boneOptions(row.bone));
      list.append(h('div', { className: 'b3-row' }, h('span', { textContent: row.name, style: 'flex:1;font:600 12px system-ui;color:#e6efec' }), sel,
        h('small', { textContent: row.how === 'name' && !row.picked ? 'by name' : row.picked ? '' : 'nearest', style: 'opacity:.6' })));
    }
    nodes.push(list);
    const how = h('select', { on: { change: () => { p.how = how.value; replan(); } } },
      ...(p.rigOk ? [h('option', { value: 'rig', textContent: 'Move the rig to fit the model', selected: p.how === 'rig' })] : []),
      h('option', { value: 'fit', textContent: 'Fit the model to the rig', selected: p.how === 'fit' }),
      h('option', { value: 'keep', textContent: 'Keep its size (separate parts)', selected: p.how === 'keep' }));
    nodes.push(h('div', { className: 'b3-row' }, how));
    if (p.how === 'rig') {
      const keep = h('select', { on: { change: () => { p.keep = keep.value; replan(); } } },
        h('option', { value: 'legs', textContent: 'Keep the legs as long as now (animations fit)', selected: p.keep === 'legs' }),
        h('option', { value: 'height', textContent: 'Keep the character as tall as now', selected: p.keep === 'height' }));
      const gh = h('input', { type: 'checkbox', checked: p.gameHeight, on: { change: () => { p.gameHeight = gh.checked; } } });
      const now = restGeometry(state()).headTop?.y || 1.2, ratio = p.prep.height / now;
      nodes.push(h('div', { className: 'b3-row' }, keep),
        h('label', { className: 'b3-check' }, gh, 'Keep its height in the game (adjusts Scale and the collider)'),
        ...(p.again ? [h('p', { className: 'animlab-contact-note', textContent: 'Same joints as now, so it stays the size it is.' })] : []),
        h('p', { className: 'animlab-contact-note', textContent: `Each part’s origin becomes its joint, so it bends exactly where it was made to, and the model stays in its resting pose. The rig becomes ${ratio.toFixed(2)}× as tall${p.keep === 'legs' ? ' with the same leg length' : ''}; shoulders ${p.prep.shoulder.toFixed(3)}, hips ${p.prep.hip.toFixed(3)}. This character’s 2D pictures were fitted to the old rig and will look stretched if you switch 3D off — duplicate the character first if you want to keep them. Undo puts everything back.` }));
    } else if (p.how === 'fit') {
      nodes.push(h('p', { className: 'animlab-contact-note', textContent: 'The whole model is scaled to this character’s height; each part follows the rig’s bones from where it sits, so it bends at the rig’s joints.' }));
    }
    if (p.how === 'keep') {
      const tall = h('input', { type: 'number', value: p.tallness, min: 0.2, max: 10, step: 0.05, style: 'width:70px', on: { change: () => { p.tallness = Number(tall.value) || 1.6; replan(); } } });
      nodes.push(h('div', { className: 'b3-row' }, h('span', { textContent: 'Made for a character this tall (m)', style: 'font:600 12px system-ui;color:#cfdcd8' }), tall),
        h('p', { className: 'animlab-contact-note', textContent: 'Kept where it was made, standing on the model’s origin — as if beside the rig in its rest pose. Nudge and size it after.' }));
    }
    if (p.model.nodes.some(n => n.prims.some(q => q.mesh.colours))) {
      const lin = h('input', { type: 'checkbox', checked: !!p.linear, on: { change: () => { p.linear = lin.checked; } } });
      nodes.push(h('label', { className: 'b3-check' }, lin, 'Its vertex colours are linear (tick for Blender exports if colours look too dark)'));
    }
    const mode = h('select', { on: { change: () => { p.mode = mode.value; } } },
      h('option', { value: 'add', textContent: 'Add to this body', selected: p.mode === 'add' }),
      h('option', { value: 'replace', textContent: 'Replace all of this body’s parts', selected: p.mode === 'replace' }));
    nodes.push(h('div', { className: 'b3-row' }, mode),
      h('div', { className: 'b3-row' },
        h('button', { type: 'button', textContent: 'Import', on: { click: finishImport } }),
        h('button', { type: 'button', textContent: 'Cancel', on: { click: () => { pending = null; builtKey = ''; render(); } } })));
    return nodes;
  }
  // The body at rest as a .glb, every part named as the importer reads it, 1.60 m tall, facing +Z: to model over.
  function downloadRig() {
    const s = state();
    const geometry = restGeometry(s);
    const own = cleanBody(bodyOf(s));
    const shapes = (own && own.parts.some(p => p.shape !== 'model') ? own : S.starter());
    const body = { ...shapes, enabled: true, parts: shapes.parts.filter(p => p.shape !== 'model') };
    const k = 1.6 / (geometry.headTop?.y || 1.2), seen = {};
    const nodes = S.pose(body, geometry, true).map(item => {
      const P = item.mesh.positions, pos = new Float32Array(P.length);
      for (let i = 0; i < P.length; i += 3) {
        const q = S.M.point(item.matrix, [P[i], P[i + 1], P[i + 2]]);
        pos[i] = -q[2] * k; pos[i + 1] = q[1] * k; pos[i + 2] = q[0] * k;
      }
      const base = Models.fileBoneName(item.bone), n = seen[base] = (seen[base] || 0) + 1;
      const hex = parseInt(item.part.colour.slice(1), 16);
      return { name: n > 1 ? `${base}.${String(n - 1).padStart(3, '0')}` : base, positions: pos,
        normals: Models.smoothNormals(pos, item.mesh.indices), indices: Uint16Array.from(item.mesh.indices),
        colour: [(hex >> 16 & 255) / 255, (hex >> 8 & 255) / 255, (hex & 255) / 255] };
    });
    const blob = new Blob([Models.writeGLB(nodes, { extras: { note: 'SideScroll rig to model over: 1.60 m, facing +Z, Y up. Name each part after its bone.' } })], { type: 'model/gltf-binary' });
    const a = h('a', { href: URL.createObjectURL(blob), download: 'sidescroll-rig.glb' });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }
  const modelButtons = () => Models ? [h('div', { className: 'b3-row' },
    h('button', { type: 'button', textContent: 'Import a 3D model (.glb)…', on: { click: () => modelPicker.click() } }),
    h('button', { type: 'button', textContent: 'Download the rig as a model', on: { click: downloadRig } }))] : [];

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

  // Two pages in this stage: the body itself, and its clothes (anim-lab-wardrobe.js).
  let tab = 'body';
  const tabs = () => h('div', { className: 'b3-row b3-tabs' }, ...[['body', 'Body'], ['wardrobe', 'Wardrobe']].map(([id, label]) =>
    h('button', { type: 'button', textContent: label, 'aria-pressed': String(tab === id), on: { click: () => showTab(id) } })));
  function showTab(id) { tab = id; builtKey = ''; render(); window.AnimLabWardrobe?.render(); }

  let syncers = [];
  function build(s) {
    const body = cleanBody(bodyOf(s));
    section.replaceChildren();
    syncers = [];
    section.append(h('div', { className: 'animlab-section-title', textContent: '3D body · shapes on the rig' }));
    if (body && !pending) section.append(tabs());
    if (!body) {
      section.append(
        h('p', { className: 'animlab-contact-note', textContent: 'Build this character from simple 3D shapes — limbs, balls, boxes and cones — that follow its bones. It keeps its rig, animations and props, and is drawn in 3D here and in the game.' }),
        h('div', { className: 'b3-row' },
          h('button', { type: 'button', textContent: 'Start from the shape person', on: { click: () => { core.edit('setup', 'Start a 3D body', setup => { setup.body3d = S.starter(); }); selectedId = null; } } })),
        ...modelButtons());
      if (pending) section.append(...importSheet());
      return;
    }
    if (pending) { section.append(...importSheet()); return; }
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

    // Ground shadow (shadow3d.js): the body's footprint laid on the floor under it, in the game.
    section.append(h('div', { className: 'b3-label', textContent: 'Ground shadow' }));
    const shOn = h('input', { type: 'checkbox', checked: body.shadow?.on !== false, on: { change: () => edit(shOn.checked ? 'Ground shadow on' : 'Ground shadow off', b => { b.shadow = { ...(b.shadow || {}), on: shOn.checked }; }) } });
    section.append(h('label', { className: 'b3-check' }, shOn, 'A soft shadow on the ground under it (seen in the game)'));
    if (body.shadow?.on !== false) {
      const sg = h('div', { className: 'b3-grid' });
      const shField = (label, key, min, max, step) => slider(label, () => cleanBody(bodyOf(state()))?.shadow?.[key], (b, v) => { b.shadow = { ...(b.shadow || {}), [key]: v }; }, min, max, step);
      for (const sl of [shField('Darkness', 'strength', 0, 1, 0.01), shField('Softness', 'softness', 0, 1, 0.01),
        shField('Slant sideways', 'lean', -1, 1, 0.01), shField('Slant away', 'back', -1, 1, 0.01), shField('Lightest at jump height ×', 'fade', 0.1, 3, 0.05)]) { sg.append(...sl.nodes); syncers.push(sl.sync); }
      section.append(sg, h('p', { className: 'animlab-contact-note', textContent: 'Not lit: the body squashed onto the floor (straight down, or slanted), softened. It follows every animation, stays on the floor in a jump and grows lighter as the body rises. Look at it in the game or ▶ Play.' }));
    }

    // Parts
    section.append(h('div', { className: 'b3-label', textContent: `Parts (${body.parts.length})` }));
    const list = h('div', { className: 'b3-parts' });
    for (const p of body.parts) {
      list.append(h('button', { type: 'button', className: `b3-part${p.id === selectedId ? ' on' : ''}`, on: { click: () => { selectedId = p.id === selectedId ? null : p.id; builtKey = ''; render(); } } },
        h('i', { style: p.shape === 'model' ? `background:linear-gradient(135deg,${p.colour},#5d7fa6)` : `background:${p.colour}` }), p.name, h('small', { textContent: (p.shape === 'model' ? 'model · ' : '') + S.boneLabel(p.bone) + (p.mirror ? ' · both sides' : '') })));
    }
    section.append(list);
    const shapeAdd = h('select', {}, ...Object.entries(S.SHAPES).map(([k, v]) => h('option', { value: k, textContent: v })));
    const boneAdd = h('select', {}, ...Object.keys(S.MAIN_BONES).map(k => h('option', { value: k, textContent: S.boneLabel(k).replace(/ \((left|right)\)$/, '') })));
    boneAdd.value = 'spine';
    section.append(h('div', { className: 'b3-row' }, shapeAdd, boneAdd,
      h('button', { type: 'button', textContent: '+ Add part', on: { click: () => {
        const part = S.cleanPart({ id: S.newPartId(), shape: shapeAdd.value, bone: boneAdd.value, mirror: /\.L$/.test(boneAdd.value), colour: '#c9b79c' });
        edit('Add a part', b => { b.parts.push(part); });
        selectedId = part.id; builtKey = '';
      } } })), ...modelButtons());

    const p = partOf(body);
    if (p && p.shape === 'model') {
      section.append(h('div', { className: 'b3-label', textContent: 'Selected part · made model' }));
      const name = h('input', { type: 'text', value: p.name, maxLength: 40, on: { change: () => edit('Rename part', b => { const q = partOf(b); if (q) q.name = name.value; }) } });
      const colour = h('input', { type: 'color', value: p.colour, title: 'Tint (white = its own colours)', on: { input: () => liveEdit('Part tint', b => { const q = partOf(b); if (q) q.colour = colour.value; }, false), change: () => liveEdit('Part tint', b => { const q = partOf(b); if (q) q.colour = colour.value; }, true) } });
      const bone = h('select', { on: { change: () => edit('Part bone', b => { const q = partOf(b); if (q) { q.bone = bone.value; if (S.otherSide(q.bone) === q.bone) q.mirror = false; } }) } },
        ...Object.keys(S.BONES).map(k => h('option', { value: k, textContent: S.boneLabel(k) })));
      bone.value = p.bone;
      const mirror = h('input', { type: 'checkbox', checked: p.mirror, disabled: S.otherSide(p.bone) === p.bone, on: { change: () => edit('Mirror part', b => { const q = partOf(b); if (q) q.mirror = mirror.checked; }) } });
      const linear = h('input', { type: 'checkbox', checked: !!p.linear, on: { change: () => edit('Vertex colours', b => { const q = partOf(b); if (q) { if (linear.checked) q.linear = true; else delete q.linear; } }) } });
      section.append(h('div', { className: 'b3-row' }, name, colour, bone),
        h('label', { className: 'b3-check' }, mirror, 'Both sides (a mirror image on the other side)'),
        h('label', { className: 'b3-check' }, linear, 'Vertex colours are linear (Blender)'));
      const g = h('div', { className: 'b3-grid' });
      const field = (label, key, min, max, step, unit) => slider(label, () => partOf(cleanBody(bodyOf(state())))?.[key], (b, v) => { const q = partOf(b); if (q) q[key] = v; }, min, max, step, unit);
      for (const f of [field('Size ×', 'size', 0.05, 4, 0.01), field('Forward', 'fx', -0.3, 0.3, 0.002), field('Up the bone', 'fy', -0.3, 0.3, 0.002),
        field('Outward', 'fz', -0.3, 0.3, 0.002), field('Tip', 'tx', -180, 180, 1, '°'), field('Spin', 'ty', -180, 180, 1, '°'), field('Lean', 'tz', -180, 180, 1, '°')]) { g.append(...f.nodes); syncers.push(f.sync); }
      section.append(g, h('p', { className: 'animlab-contact-note', textContent: 'It follows its bone rigidly from where it was made. Changing the bone keeps it where it was made relative to the new bone. The colour tints it (white = its own colours).' }),
        h('div', { className: 'b3-row' },
          h('button', { type: 'button', textContent: 'Duplicate', on: { click: () => { const copy = S.cleanPart({ ...p, id: S.newPartId(), name: `${p.name} copy` }); edit('Duplicate part', b => { b.parts.push(copy); }); selectedId = copy.id; builtKey = ''; } } }),
          h('button', { type: 'button', textContent: 'Delete part', on: { click: () => { edit('Delete part', b => { b.parts = b.parts.filter(q => q.id !== p.id); }); selectedId = null; builtKey = ''; } } })));
    } else if (p) {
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
      h('button', { type: 'button', textContent: 'Remove the 3D body', on: { click: () => { if (confirm('Remove this character’s 3D body and its wardrobe? (Undo brings it back until you leave.)')) { core.edit('setup', 'Remove the 3D body', setup => { setup.body3d = null; }); selectedId = null; } } } })),
      h('p', { className: 'animlab-contact-note', textContent: 'Sizes are in the character’s own units (it is about 1.2 tall). Save keeps the 3D body with this character, so exports, backups and publishing carry it.' }));
  }
  function render() {
    const s = state();
    if (tab === 'wardrobe' && isActive(s) && !bodyOf(s)) tab = 'body';
    section.hidden = !isActive(s) || tab !== 'body';
    if (section.hidden) return;
    const body = cleanBody(bodyOf(s));
    const p = partOf(body);
    // Rebuild only when what is listed changes (never mid-drag); otherwise just refresh the numbers.
    const key = JSON.stringify([s.characterId, !!pending, p?.linear, pending?.how, pending?.keep, pending?.tallness, !!body, body?.enabled, body?.shadow?.on, body?.parts.map(q => [q.id, q.name, q.colour, q.bone, q.mirror, q.shape]), selectedId, p?.shape, p?.texture?.id || p?.texture?.file || '', p?.map]);
    if (key !== builtKey && !tx) { builtKey = key; build(s); }
    else for (const sync of syncers) sync();
  }
  core.subscribe(() => render());
  render();
  window.AnimLabBody3D = Object.freeze({ select: id => { selectedId = id; builtKey = ''; render(); }, selected: () => selectedId, pending: () => pending, importNow: () => finishImport(),
    // For the wardrobe page (anim-lab-wardrobe.js).
    h, tabs, showTab, tab: () => tab, section, state, isActive, cleanBody, bodyOf, restGeometry });
})();
