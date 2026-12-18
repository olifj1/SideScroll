/* SideScroll — Light Lab (light-lab.html). Opens one 3D object from the asset library, lets the author place a sun and
 * point lights round it and shows the result live with the game's own 3D shader (shapes3d-gl.js, `style.lit`).
 * Lights are saved per object in `sidescroll.light-lab.v1` (lights3d.js). Baking them into a light map is the next stage.
 * Writes storage only when the author changes something. Per-frame work: it draws only when something changed.
 */
(() => {
  'use strict';
  const S = window.SideScrollShapes3D, GLM = window.SideScrollShapes3DGL, O = window.SideScrollObjects3D;
  const Lib = window.SideScrollAssetLibrary, L = window.SideScrollLights3D, X = window.SideScrollModels3D;
  const $ = id => document.getElementById(id);
  const glCanvas = $('ll-gl'), overlay = $('ll-overlay'), help = $('ll-help');
  const FOV = 40 * Math.PI / 180;
  const state = { name: null, label: '', art: null, setup: L.starter(), sel: null, lit: true, yaw: 28, pitch: 16, dist: 4, target: [0, 0.5, 0], span: 1, dirty: false, showBaked: false, showCasters: true };
  const openHooks = [], casterCache = new Map();
  let gl = null, shadow = null, items = [], drawQueued = false, saveTimer = 0, view = null;

  // ---- Objects -------------------------------------------------------------------------------------------------------
  const objects = () => (Lib?.list?.() || []).filter(e => e?.art?.kind === 'shapes3d');
  function fillPicker(keep) {
    const list = objects(), sel = $('ll-object');
    sel.innerHTML = '';
    for (const e of list) { const o = document.createElement('option'); o.value = e.name; o.textContent = e.label || e.name; sel.appendChild(o); }
    $('ll-empty').hidden = list.length > 0;
    $('ll-lights-section').hidden = $('ll-ambient-section').hidden = !list.length;
    sel.disabled = !list.length;
    const want = keep && list.some(e => e.name === keep) ? keep : list[0]?.name;
    if (want) { sel.value = want; openObject(want); } else { state.name = null; $('ll-name').textContent = 'None'; queueDraw(); }
  }
  function openObject(name) {
    const entry = objects().find(e => e.name === name);
    if (!entry) return;
    state.name = name; state.label = entry.label || name;
    items = []; if (shadow) shadow.invalidate();
    state.art = O.clean(entry.art) || entry.art;
    state.setup = L.setupFor(name);
    state.lit = state.setup.view?.lit !== false; state.showBaked = !!state.setup.view?.baked; state.showCasters = state.setup.view?.casters !== false;
    casterCache.clear();
    state.sel = state.setup.lights[0]?.id || null;
    $('ll-name').textContent = state.label;
    const b = O.bounds(state.art);
    state.target = [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2, (b.minZ + b.maxZ) / 2];
    state.span = Math.max(0.2, Math.hypot(b.maxX - b.minX, b.maxY - b.minY, b.maxZ - b.minZ) / 2);
    state.bounds = b;
    resetView();
    loadModels();
    syncPanel(); queueDraw();
    for (const f of openHooks) f();
  }
  // Scenery models load their .glb first; draw again when they have.
  function loadModels() {
    const mine = state.name;
    loadCasterModels();
    Promise.all((state.art.parts || []).filter(p => p.shape === 'model').map(p => X?.load(p.model).catch(() => {}))).then(() => { if (state.name === mine) queueDraw(); });
  }
  // Shadow casters: other 3D objects standing in this object's space. They block light (preview and bake) but are never baked.
  function casterArt(name) {
    if (!casterCache.has(name)) { const e = Lib.get(name); casterCache.set(name, e?.art?.kind === 'shapes3d' ? (O.clean(e.art) || e.art) : null); }
    return casterCache.get(name);
  }
  function loadCasterModels() {
    for (const c of state.setup.casters || []) for (const p of casterArt(c.asset)?.parts || []) if (p.shape === 'model') X?.load(p.model).catch(() => {});
  }
  let casterPending = false;
  function casterItems() {
    const out = []; casterPending = false;
    for (const c of state.setup.casters || []) {
      const art = casterArt(c.asset); if (!art) continue;
      const posed = O.pose(art); if (posed.pending) casterPending = true;
      const m = S.M.mul(S.M.translate(c.x, c.y, c.z), S.M.rotY(c.yaw * Math.PI / 180));
      for (const it of posed) out.push({ ...it, matrix: S.M.mul(m, it.matrix), lightmap: null, caster: true });
    }
    return out;
  }
  function resetView() { state.yaw = 28; state.pitch = 16; state.dist = state.span / Math.tan(FOV / 2) * 1.25; queueDraw(); }

  // ---- Camera ----------------------------------------------------------------------------------------------------------
  function camera(w, h) {
    const yaw = state.yaw * Math.PI / 180, pitch = state.pitch * Math.PI / 180, t = state.target;
    const eye = [t[0] + Math.sin(yaw) * Math.cos(pitch) * state.dist, t[1] + Math.sin(pitch) * state.dist, t[2] + Math.cos(yaw) * Math.cos(pitch) * state.dist];
    const f = norm(sub(t, eye)), r = norm(cross(f, [0, 1, 0])), u = cross(r, f);
    const v = new Float32Array([r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, -dot(r, eye), -dot(u, eye), dot(f, eye), 1]);
    const near = Math.max(0.05, state.dist * 0.05), far = state.dist * 6 + state.span * 4, k = 1 / Math.tan(FOV / 2), a = w / h;
    const p = new Float32Array([k / a, 0, 0, 0, 0, k, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0]);
    return { eye, f, r, u, view: v, projection: p, vp: S.M.mul(p, v), w, h };
  }
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  function project(cam, p) {
    const m = cam.vp, x = m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], y = m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
    if (w <= 0.001) return null;
    return [(x / w * 0.5 + 0.5) * cam.w, (0.5 - y / w * 0.5) * cam.h];
  }
  // The point under a screen position on the plane through `at` facing the camera.
  function onPlane(cam, sx, sy, at) {
    const tx = Math.tan(FOV / 2), nx = (sx / cam.w * 2 - 1) * tx * (cam.w / cam.h), ny = (1 - sy / cam.h * 2) * tx;
    const d = norm([cam.f[0] + cam.r[0] * nx + cam.u[0] * ny, cam.f[1] + cam.r[1] * nx + cam.u[1] * ny, cam.f[2] + cam.r[2] * nx + cam.u[2] * ny]);
    const den = dot(d, cam.f);
    if (Math.abs(den) < 1e-4) return null;
    const t = dot(sub(at, cam.eye), cam.f) / den;
    return [cam.eye[0] + d[0] * t, cam.eye[1] + d[1] * t, cam.eye[2] + d[2] * t];
  }

  // ---- Lights as markers ---------------------------------------------------------------------------------------------------
  const sunRadius = () => state.span * 1.5;
  function markerPos(l) {
    if (l.type === 'sun') { const d = L.sunDirection(l), t = state.target, r = sunRadius(); return [t[0] + d[0] * r, t[1] + d[1] * r, t[2] + d[2] * r]; }
    return [l.x, l.y, l.z];
  }
  function moveMarker(l, p) {
    if (l.type === 'sun') {
      const t = state.target, d = norm(sub(p, t));
      l.elev = Math.max(-10, Math.min(90, Math.asin(Math.max(-1, Math.min(1, d[1]))) * 180 / Math.PI));
      l.yaw = Math.atan2(d[0], d[2]) * 180 / Math.PI;
    } else { l.x = clampTo(p[0], 50); l.y = clampTo(p[1], 50); l.z = clampTo(p[2], 50); }
  }
  const clampTo = (v, m) => Math.max(-m, Math.min(m, v));
  const selected = () => state.setup.lights.find(l => l.id === state.sel) || null;

  // ---- Drawing ---------------------------------------------------------------------------------------------------------------
  function size() {
    const dpr = Math.min(2, window.devicePixelRatio || 1), w = glCanvas.clientWidth, h = glCanvas.clientHeight;
    const pw = Math.max(2, Math.round(w * dpr)), ph = Math.max(2, Math.round(h * dpr));
    if (glCanvas.width !== pw || glCanvas.height !== ph) { glCanvas.width = overlay.width = pw; glCanvas.height = overlay.height = ph; }
    return { w, h, dpr };
  }
  function ensureGL() {
    if (gl) return true;
    gl = glCanvas.getContext('webgl', { antialias: true, alpha: false, preserveDrawingBuffer: true });
    if (!gl) { help.textContent = '3D drawing is not available on this device.'; return false; }
    shadow = window.SideScrollLightShadow.create(gl, { onTextureLoad: queueDraw });
    X?.onLoad?.(queueDraw);
    return true;
  }
  function queueDraw() { if (drawQueued) return; drawQueued = true; requestAnimationFrame(() => { drawQueued = false; draw(); }); }
  function draw() {
    if (!ensureGL()) return;
    const { w, h, dpr } = size();
    gl.viewport(0, 0, glCanvas.width, glCanvas.height);
    gl.clearColor(0.106, 0.145, 0.169, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.BLEND);
    const cam = view = camera(w, h);
    if (state.art) {
      const was = items.length;
      items = O.pose(state.art);
      if (items.length !== was) shadow.invalidate(); // a model finished loading
      // Live lights are added on top of the surface, so a baked light map is left off while they are shown; "Show baked" draws it with the lights off.
      let shown = state.showBaked ? items : items.map(i => (i.lightmap ? { ...i, lightmap: null } : i));
      if (state.showCasters && (state.setup.casters || []).length) shown = shown.concat(casterItems());
      shadow.draw(shown, { view: cam.view, projection: cam.projection, setup: state.setup, lit: state.lit && !state.showBaked, shadows: state.setup.shadows, shade: state.art.shade, target: state.target, span: state.span });
    }
    drawOverlay(cam, dpr);
  }
  function drawOverlay(cam, dpr) {
    const c = overlay.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, cam.w, cam.h);
    if (!state.art) return;
    // The floor point and a ring on the floor.
    c.strokeStyle = 'rgba(134,181,200,.55)'; c.lineWidth = 1;
    const ringR = Math.max(0.5, state.span * 0.9);
    c.beginPath();
    for (let i = 0; i <= 48; i++) { const a = i / 48 * Math.PI * 2, p = project(cam, [Math.sin(a) * ringR, 0, Math.cos(a) * ringR]); if (!p) continue; i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]); }
    c.stroke();
    for (const l of state.setup.lights) {
      const pos = markerPos(l), p = project(cam, pos);
      if (!p) continue;
      const sel = l.id === state.sel;
      if (l.type === 'sun') { const o = project(cam, state.target); if (o) { c.strokeStyle = sel ? 'rgba(255,211,77,.8)' : 'rgba(255,255,255,.35)'; c.setLineDash([4, 4]); c.beginPath(); c.moveTo(p[0], p[1]); c.lineTo(o[0], o[1]); c.stroke(); c.setLineDash([]); } }
      c.fillStyle = l.colour; c.strokeStyle = sel ? '#ffd34d' : 'rgba(255,255,255,.7)'; c.lineWidth = sel ? 3 : 1.5;
      c.beginPath(); c.arc(p[0], p[1], sel ? 12 : 10, 0, Math.PI * 2); c.fill(); c.stroke();
      if (l.type === 'sun') { c.beginPath(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; c.moveTo(p[0] + Math.cos(a) * 15, p[1] + Math.sin(a) * 15); c.lineTo(p[0] + Math.cos(a) * 20, p[1] + Math.sin(a) * 20); } c.stroke(); }
      else if (sel) { // the reach as a circle facing the camera
        const q = project(cam, [pos[0] + cam.r[0] * l.radius, pos[1] + cam.r[1] * l.radius, pos[2] + cam.r[2] * l.radius]);
        if (q) { c.strokeStyle = 'rgba(255,211,77,.45)'; c.setLineDash([5, 5]); c.beginPath(); c.arc(p[0], p[1], Math.hypot(q[0] - p[0], q[1] - p[1]), 0, Math.PI * 2); c.stroke(); c.setLineDash([]); }
      }
    }
  }

  // ---- Panel ---------------------------------------------------------------------------------------------------------------------
  const fmt = (v, d = 2) => (Math.round(v * 10 ** d) / 10 ** d).toString();
  function syncPanel() {
    const chips = $('ll-chips');
    chips.innerHTML = '';
    let sun = 0, point = 0;
    for (const l of state.setup.lights) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'll-chip' + (l.id === state.sel ? ' sel' : ''); b.dataset.id = l.id;
      b.innerHTML = `<i style="background:${l.colour}"></i>${l.type === 'sun' ? `Sun ${++sun}` : `Light ${++point}`}`;
      chips.appendChild(b);
    }
    const l = selected();
    $('ll-light').hidden = !l;
    if (l) {
      $('ll-colour').value = l.colour;
      $('ll-strength').value = l.strength; $('ll-strength-v').textContent = fmt(l.strength);
      $('ll-sun-fields').hidden = l.type !== 'sun'; $('ll-point-fields').hidden = l.type !== 'point';
      if (l.type === 'sun') {
        $('ll-yaw').value = l.yaw; $('ll-yaw-v').textContent = `${Math.round(l.yaw)}°`;
        $('ll-elev').value = l.elev; $('ll-elev-v').textContent = `${Math.round(l.elev)}°`;
      } else {
        const b = state.bounds, m = Math.max(2, state.span * 2);
        for (const [axis, lo, hi] of [['x', Math.min(b.minX, -m), Math.max(b.maxX, m)], ['y', Math.min(0, b.minY) - 0.5, Math.max(b.maxY, m)], ['z', Math.min(b.minZ, -m), Math.max(b.maxZ, m)]]) {
          const el = $(`ll-${axis}`); el.min = fmt(lo); el.max = fmt(hi); el.value = l[axis]; $(`ll-${axis}-v`).textContent = `${fmt(l[axis])} m`;
        }
        $('ll-radius').value = l.radius; $('ll-radius-v').textContent = `${fmt(l.radius, 1)} m`;
      }
    }
    $('ll-shadows').checked = state.setup.shadows; $('ll-soft-wrap').hidden = !l;
    if (l) { $('ll-soft').value = l.soft; $('ll-soft-v').textContent = fmt(l.soft); }
    $('ll-amb-colour').value = state.setup.ambient.colour;
    $('ll-amb').value = state.setup.ambient.strength; $('ll-amb-v').textContent = fmt(state.setup.ambient.strength);
    $('ll-add-point').disabled = state.setup.lights.filter(x => x.type === 'point').length >= L.MAX_LIGHTS;
    $('ll-lit').classList.toggle('active', state.lit); $('ll-lit').setAttribute('aria-pressed', String(state.lit));
    $('ll-lit').textContent = state.lit ? 'Lights on' : 'Lights off';
  }
  // Every change goes through here: redraw now, save shortly after (never at load).
  function changed() {
    state.dirty = true; $('ll-state').textContent = 'Saving…';
    queueDraw();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flush, 250);
  }
  function flush() {
    clearTimeout(saveTimer);
    if (!state.dirty || !state.name) return;
    state.setup = L.save(state.name, state.setup);
    state.dirty = false; $('ll-state').textContent = 'Saved';
  }
  function bindSlider(id, apply) {
    $(id).addEventListener('input', e => { const l = selected(); if (!l) return; apply(l, Number(e.target.value)); state.setup = L.cleanSetup(state.setup); changed(); syncValues(); });
  }
  // Only the numbers and the markers move while a slider is dragged; the lists are not rebuilt.
  function syncValues() {
    const l = selected();
    if (!l) return;
    $('ll-strength-v').textContent = fmt(l.strength); $('ll-soft-v').textContent = fmt(l.soft);
    if (l.type === 'sun') { $('ll-yaw-v').textContent = `${Math.round(l.yaw)}°`; $('ll-elev-v').textContent = `${Math.round(l.elev)}°`; }
    else { for (const a of ['x', 'y', 'z']) $(`ll-${a}-v`).textContent = `${fmt(l[a])} m`; $('ll-radius-v').textContent = `${fmt(l.radius, 1)} m`; }
  }
  bindSlider('ll-strength', (l, v) => { l.strength = v; });
  bindSlider('ll-yaw', (l, v) => { l.yaw = v; });
  bindSlider('ll-elev', (l, v) => { l.elev = v; });
  bindSlider('ll-x', (l, v) => { l.x = v; });
  bindSlider('ll-y', (l, v) => { l.y = v; });
  bindSlider('ll-z', (l, v) => { l.z = v; });
  bindSlider('ll-radius', (l, v) => { l.radius = v; });
  bindSlider('ll-soft', (l, v) => { l.soft = v; });
  $('ll-shadows').addEventListener('change', e => { state.setup.shadows = e.target.checked; state.setup = L.cleanSetup(state.setup); changed(); });
  $('ll-colour').addEventListener('input', e => { const l = selected(); if (!l) return; l.colour = e.target.value; state.setup = L.cleanSetup(state.setup); changed(); syncPanel(); });
  $('ll-amb-colour').addEventListener('input', e => { state.setup.ambient.colour = e.target.value; state.setup = L.cleanSetup(state.setup); changed(); });
  $('ll-amb').addEventListener('input', e => { state.setup.ambient.strength = Number(e.target.value); state.setup = L.cleanSetup(state.setup); $('ll-amb-v').textContent = fmt(state.setup.ambient.strength); changed(); });
  $('ll-chips').addEventListener('click', e => { const b = e.target.closest('.ll-chip'); if (b) { state.sel = b.dataset.id; syncPanel(); queueDraw(); } });
  function addLight(type) {
    if (!state.name) return;
    const t = state.target, base = type === 'sun' ? { type } : { type, x: t[0] + state.span * 0.6, y: t[1] + state.span * 0.8, z: t[2] + state.span * 0.8, radius: Math.max(2, state.span * 3) };
    const made = L.cleanLight(base);
    state.setup.lights.push(made); state.setup = L.cleanSetup(state.setup);
    state.sel = made.id; syncPanel(); changed();
  }
  $('ll-add-sun').addEventListener('click', () => addLight('sun'));
  $('ll-add-point').addEventListener('click', () => addLight('point'));
  $('ll-delete').addEventListener('click', () => {
    state.setup.lights = state.setup.lights.filter(l => l.id !== state.sel);
    state.sel = state.setup.lights[0]?.id || null; syncPanel(); changed();
  });
  $('ll-object').addEventListener('change', e => { flush(); openObject(e.target.value); });
  $('ll-reset-view').addEventListener('click', resetView);
  $('ll-lit').addEventListener('click', () => { state.lit = !state.lit; remember(); syncPanel(); queueDraw(); });
  // The view choices come back with the object.
  function remember() { state.setup.view = { lit: state.lit, baked: state.showBaked, casters: state.showCasters }; changed(); }

  // ---- Touch: drag a marker, else turn the object; two fingers zoom ---------------------------------------------------------------
  const pointers = new Map();
  let drag = null, pinch = 0;
  const local = e => { const r = overlay.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  function markerAt(x, y) {
    if (!view) return null;
    let best = null, bd = 28;
    for (const l of state.setup.lights) { const p = project(view, markerPos(l)); if (!p) continue; const d = Math.hypot(p[0] - x, p[1] - y); if (d < bd) { bd = d; best = l; } }
    return best;
  }
  overlay.addEventListener('pointerdown', e => {
    overlay.setPointerCapture(e.pointerId);
    const [x, y] = local(e);
    pointers.set(e.pointerId, [x, y]);
    if (pointers.size === 2) { const [a, b] = [...pointers.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); drag = null; return; }
    const hit = markerAt(x, y);
    if (hit) { state.sel = hit.id; syncPanel(); drag = { kind: 'light', id: hit.id }; queueDraw(); } else drag = { kind: 'orbit', x, y };
  });
  overlay.addEventListener('pointermove', e => {
    if (!pointers.has(e.pointerId)) return;
    const [x, y] = local(e);
    pointers.set(e.pointerId, [x, y]);
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (pinch > 0 && d > 0) { state.dist = Math.max(state.span * 0.6, Math.min(state.span * 30, state.dist * pinch / d)); queueDraw(); }
      pinch = d; return;
    }
    if (!drag) return;
    if (drag.kind === 'orbit') {
      state.yaw -= (x - drag.x) * 0.45; state.pitch = Math.max(-5, Math.min(85, state.pitch + (y - drag.y) * 0.35));
      drag.x = x; drag.y = y; queueDraw();
    } else {
      const l = state.setup.lights.find(q => q.id === drag.id), p = l && view && onPlane(view, x, y, markerPos(l));
      if (p) { moveMarker(l, p); state.setup = L.cleanSetup(state.setup); syncValuesAndFields(); changed(); }
    }
  });
  const up = e => { pointers.delete(e.pointerId); if (pointers.size < 2) pinch = 0; if (!pointers.size) drag = null; };
  overlay.addEventListener('pointerup', up); overlay.addEventListener('pointercancel', up);
  overlay.addEventListener('wheel', e => { e.preventDefault(); state.dist = Math.max(state.span * 0.6, Math.min(state.span * 30, state.dist * (e.deltaY > 0 ? 1.1 : 0.9))); queueDraw(); }, { passive: false });
  // After a marker drag the sliders follow (values only).
  function syncValuesAndFields() {
    const l = selected();
    if (!l) return;
    if (l.type === 'sun') { $('ll-yaw').value = l.yaw; $('ll-elev').value = l.elev; } else { for (const a of ['x', 'y', 'z']) $(`ll-${a}`).value = l[a]; }
    syncValues();
  }

  window.addEventListener('resize', queueDraw);
  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
  window.addEventListener('storage', () => { if (!state.dirty && state.name) fillPicker(state.name); });
  // Test hook (read-only view of the state, plus a way to draw and pick).
  window.SideScrollLightLab = { state: () => ({ name: state.name, lights: state.setup.lights, ambient: state.setup.ambient, shadows: state.setup.shadows, lit: state.lit, items: items.length }), open: openObject, flush, draw,
    pixel: (x, y) => { const px = new Uint8Array(4); draw(); gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return Array.from(px); }, size: () => [glCanvas.width, glCanvas.height], gl: () => gl, setView: (yaw, pitch) => { state.yaw = yaw; state.pitch = pitch; draw(); }, setShadows: on => { state.setup.shadows = on; draw(); } };

  // What the baker (light-lab-bake.js) needs from the lab.
  window.SideScrollLightLabHost = {
    name: () => state.name, art: () => state.art, setup: () => state.setup, items: () => O.pose(state.art),
    setArt(art) { state.art = O.clean(art) || art; items = []; if (shadow) shadow.invalidate(); queueDraw(); },
    showBaked(on, quiet) { state.showBaked = !!on; if (!quiet) remember(); queueDraw(); },
    showCasters(on) { state.showCasters = !!on; remember(); shadow?.invalidate(); queueDraw(); }, isShowingCasters: () => state.showCasters, isShowingBaked: () => state.showBaked,
    // Change the saved setup (casters, bake choices); saved a moment later like every other edit.
    edit(fn) { fn(state.setup); state.setup = L.cleanSetup(state.setup); changed(); casterCache.clear(); loadCasterModels(); shadow?.invalidate(); queueDraw(); },
    span: () => state.span, objectName: () => state.name, objectList: () => objects().map(e => ({ name: e.name, label: e.label || e.name })),
    casterItems: () => casterItems(), casterPending: () => { casterItems(); return casterPending; }, redraw: queueDraw, onOpen: f => openHooks.push(f),
    artDb: () => window.SideScrollProjectStore?.artDbName?.() || 'sidescroll-animlab-art-v1'
  };
  const wanted = new URLSearchParams(location.search).get('asset');
  fillPicker(wanted);
})();
