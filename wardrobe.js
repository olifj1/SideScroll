/* SideScroll wardrobe (window.SideScrollWardrobe): clothes a 3D body can change into. Pure; tools/test_wardrobe.js.
 *
 * A 3D body (setup.body3d, shapes3d.js) may hold `wardrobe`, so everything that carries the body (Save, packages, backup,
 * publishing) carries its clothes. A body without one is drawn exactly as before.
 *   wardrobe = {
 *     rows:  [{id, name, none (the row may be left empty)}]           top to bottom, as the player sees them
 *     items: [{id 'wi-…', name, row, parts: [body part, shapes3d.js], colours: ['#rrggbb', …] (tints; white = as made; a
 *              part with fixed: true keeps its own colours),
 *              hides: [names of body parts not drawn under it], over: [row ids whose clothes are not drawn under it, on the
 *              bones this item covers]}]
 *     start: {row id: {item, colour (index)} | null}                  what a new game starts in
 *   }
 * `worn` has the shape of `start`; a row it doesn't mention wears what `start` says. A row that can't be empty always wears
 * something if it has clothes.
 *
 *   clean(raw)                     → wardrobe or null
 *   starter()                      → the usual rows, no clothes
 *   options(w, row)                → [null | {item, colour}] what ‹ › steps through
 *   step(w, worn, row, dir)        → worn with that row moved on by one
 *   resolve(w, worn)               → {row id: {item, colour} | null} for every row, only things that exist
 *   dress(body, worn, ready?)      → the body to draw: its own parts less the hidden ones, plus the worn clothes. ready(part)
 *                                    false (a model still loading) leaves that item, and what it hides, for later
 *   guess(model, {row, place, …})  → which bone each object of a clothing file goes on
 *   fit(model, picks, ref, {body, geometry}) → parts lined up with the body's own model (made in the same scene)
 *   refit(item, body, geometry)    → the item's parts lined up again after the body changed
 *   standIn(row, body, geometry)   → simple shapes sized to the body, to try the system before the art exists */
(() => {
  'use strict';
  const root = typeof window !== 'undefined' ? window : globalThis;
  const Shapes = () => root.SideScrollShapes3D, Models = () => root.SideScrollModels3D;
  const COLOUR = /^#[0-9a-f]{6}$/i, ROW_ID = /^[a-z][a-z0-9-]{0,30}$/, ITEM_ID = /^wi-[a-z0-9-]{3,40}$/;
  const MAX = Object.freeze({ rows: 12, items: 80, parts: 24, colours: 12 });
  const text = (v, d, n = 40) => String(v ?? '').trim().slice(0, n) || d;
  const newId = p => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

  const ROWS = Object.freeze([
    { id: 'hair', name: 'Hair', none: false }, { id: 'hat', name: 'Hat', none: true }, { id: 'scarf', name: 'Scarf', none: true },
    { id: 'top', name: 'Top', none: true }, { id: 'coat', name: 'Coat', none: true }, { id: 'bottoms', name: 'Bottoms', none: true }, { id: 'shoes', name: 'Shoes', none: true }
  ]);
  const ROW_OVER = { hat: ['hair'], coat: ['top'] }; // what a new item in the row goes over
  const ROW_BONE = { hair: 'head', hat: 'head', scarf: 'neck', top: 'spine', coat: 'spine', bottoms: 'hips' };
  const overFor = (w, row) => (ROW_OVER[row] || []).filter(r => !w || w.rows.some(x => x.id === r));
  const starter = () => ({ rows: ROWS.map(r => ({ ...r })), items: [], start: {} });

  // ---- Data ----------------------------------------------------------------------------------------------
  function clean(raw) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.rows)) return null;
    const rows = [], rowIds = new Set();
    for (const r of raw.rows) {
      if (!r || !ROW_ID.test(String(r.id)) || rowIds.has(r.id) || rows.length >= MAX.rows) continue;
      rowIds.add(r.id);
      rows.push({ id: r.id, name: text(r.name, 'Row', 24), none: r.none !== false });
    }
    const items = [], itemIds = new Set();
    for (const it of Array.isArray(raw.items) ? raw.items : []) {
      if (!it || !rowIds.has(it.row) || items.length >= MAX.items) continue;
      let id = ITEM_ID.test(String(it.id)) ? String(it.id) : newId('wi');
      while (itemIds.has(id)) id = newId('wi');
      itemIds.add(id);
      const parts = (Array.isArray(it.parts) ? it.parts : []).map(p => Shapes().cleanPart(p)).filter(Boolean).slice(0, MAX.parts);
      const seen = new Set();
      for (const p of parts) { while (seen.has(p.id)) p.id = Shapes().newPartId(); seen.add(p.id); }
      const colours = (Array.isArray(it.colours) ? it.colours : []).filter(c => COLOUR.test(String(c))).map(c => String(c).toLowerCase()).slice(0, MAX.colours);
      items.push({
        id, name: text(it.name, 'Clothes'), row: it.row, parts, colours: colours.length ? colours : ['#ffffff'],
        hides: [...new Set((Array.isArray(it.hides) ? it.hides : []).map(n => text(n, '')).filter(Boolean))].slice(0, 40),
        over: [...new Set((Array.isArray(it.over) ? it.over : []).filter(r => rowIds.has(r) && r !== it.row))]
      });
    }
    const w = { rows, items, start: {} };
    for (const r of rows) {
      const s = raw.start?.[r.id];
      if (s === null) { if (r.none) w.start[r.id] = null; continue; }
      const it = s && items.find(i => i.id === s.item && i.row === r.id);
      if (it) w.start[r.id] = { item: it.id, colour: colourIndex(it, s.colour) };
    }
    return w;
  }
  const colourIndex = (item, n) => { const i = Math.round(Number(n)); return i >= 0 && i < item.colours.length ? i : 0; };

  // ---- Choosing --------------------------------------------------------------------------------------------
  function options(w, rowId) {
    const row = w?.rows.find(r => r.id === rowId);
    if (!row) return [];
    const out = [];
    for (const it of w.items) if (it.row === rowId) it.colours.forEach((_, colour) => out.push({ item: it.id, colour }));
    return row.none || !out.length ? [null, ...out] : out;
  }
  const same = (a, b) => (!a && !b) || !!(a && b && a.item === b.item && a.colour === b.colour);
  function resolve(w, worn) {
    const out = {};
    for (const row of w?.rows || []) {
      const opts = options(w, row.id);
      const pick = v => {
        if (v === null) return opts.includes(null) ? null : undefined;
        const it = v && w.items.find(i => i.id === v.item && i.row === row.id);
        return it ? { item: it.id, colour: colourIndex(it, v.colour) } : undefined;
      };
      let v = worn && Object.prototype.hasOwnProperty.call(worn, row.id) ? pick(worn[row.id]) : undefined;
      if (v === undefined) v = pick(w.start?.[row.id]);
      out[row.id] = v === undefined ? (opts[0] ?? null) : v;
    }
    return out;
  }
  function step(w, worn, rowId, dir) {
    const now = resolve(w, worn), opts = options(w, rowId);
    if (opts.length < 2) return now;
    const at = Math.max(0, opts.findIndex(o => same(o, now[rowId])));
    return { ...now, [rowId]: opts[(at + (dir < 0 ? -1 : 1) + opts.length) % opts.length] };
  }

  // ‹ › by item (the player's dressing screen, where colours are swatches). liked: {item id: colour index last worn}.
  function stepItem(w, worn, rowId, dir, liked = {}) {
    const now = resolve(w, worn)[rowId], row = w.rows.find(r => r.id === rowId), items = w.items.filter(i => i.row === rowId);
    const list = !row || row.none || !items.length ? [null, ...items] : items;
    const at = Math.max(0, list.findIndex(i => (i?.id || null) === (now?.item || null)));
    const next = list[(at + (dir < 0 ? -1 : 1) + list.length) % list.length];
    return next ? { item: next.id, colour: next.id === now?.item ? now.colour : colourIndex(next, liked[next.id] ?? (w.start?.[rowId]?.item === next.id ? w.start[rowId].colour : 0)) } : null;
  }

  // ---- Drawing -----------------------------------------------------------------------------------------------
  function tint(a, b) {
    if (b === '#ffffff') return a;
    const x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16);
    const c = s => Math.round(((x >> s) & 255) * ((y >> s) & 255) / 255);
    return `#${((1 << 24) | (c(16) << 16) | (c(8) << 8) | c(0)).toString(16).slice(1)}`;
  }
  const bonesOf = parts => { const s = new Set(); for (const p of parts) { s.add(p.bone); if (p.mirror) s.add(Shapes().otherSide(p.bone)); } return s; };
  const key = name => String(name).toLowerCase();
  const loadedPart = p => p.shape !== 'model' || !!Models()?.primsFor(p.model, p.node);
  const dressed = new WeakMap(); // body → Map(what is worn → the body to draw)
  function dress(body, worn, ready = loadedPart) {
    const w = body?.wardrobe;
    if (!w || !w.items.length) return body;
    const now = resolve(w, worn), wearing = [];
    for (const row of w.rows) {
      const v = now[row.id], it = v && w.items.find(i => i.id === v.item);
      if (it && it.parts.length && it.parts.map(p => ready(p)).every(Boolean)) wearing.push({ it, colour: it.colours[v.colour] });
    }
    if (!wearing.length) return body;
    const id = wearing.map(x => `${x.it.id}:${x.colour}`).join('|');
    let known = dressed.get(body);
    if (!known) dressed.set(body, known = new Map());
    if (known.has(id)) return known.get(id);
    const hidden = new Set(wearing.flatMap(x => x.it.hides.map(key)));
    const parts = body.parts.filter(p => !hidden.has(key(p.name)));
    for (const { it, colour } of wearing) {
      const covered = new Set();
      for (const o of wearing) if (o.it.over.includes(it.row)) {
        const on = bonesOf(o.it.parts);
        if (on.has('head')) { on.add('hair'); on.add('hairEnd'); } // a hat hides the whole hairstyle, ponytail too
        for (const b of on) covered.add(b);
      }
      for (const p of it.parts) {
        const near = covered.has(p.bone), far = p.mirror && covered.has(Shapes().otherSide(p.bone));
        if (near && (far || !p.mirror)) continue;
        parts.push({ ...p, id: `${it.id}/${p.id}`, colour: p.fixed ? p.colour : tint(p.colour, colour) });
      }
    }
    const out = { ...body, parts };
    if (known.size > 60) known.clear();
    known.set(id, out);
    return out;
  }
  // Starts loading every model the wardrobe uses, so a swap is instant. Returns true once they have all loaded.
  function preload(body) {
    let all = true;
    for (const it of body?.wardrobe?.items || []) for (const p of it.parts) if (!loadedPart(p)) all = false;
    return all;
  }

  // ---- Lining clothes up with the body -------------------------------------------------------------------------
  // The body's model parts say where its scene sits on the rig: anything made in the same scene goes in the same place.
  function anchors(body, geometry) {
    const S = Shapes(), Mo = Models(), M = Mo.M, js = S.joints(geometry, body, true), byBone = {};
    for (const p of body?.parts || []) {
      if (p.shape !== 'model' || byBone[p.bone] || !js[p.bone]) continue;
      const nd = Mo.loaded(p.model)?.nodes.find(n => n.index === p.node);
      if (nd) byBone[p.bone] = M.mul(S.partLocal(p, js[p.bone].len, 'L'), M.invert(nd.world)); // the file's space → this bone
    }
    const first = ['hips', 'spine', 'head', ...Object.keys(byBone)].find(b => byBone[b]);
    return { js, byBone, place: first ? M.mul(S.boneFrame(js[first]), byBone[first]) : null };
  }
  function placeOf(model, body, geometry) {
    return anchors(body, geometry).place || Models().prepare(model, { geometry, body, fit: false, tallness: 1.6 }).place;
  }
  // Pieces that keep their own colours when the item is tinted, by the words the item's objects don't all share: the hair under
  // a hat, buttons, soles. An item made only of such pieces (a hairstyle) is tinted.
  const FIXED = /^(hair|skin|buttons?|soles?|laces?|trims?|stars?|badge|pompom|eyes?)$/;
  function fixedIn(names) {
    const words = names.map(n => String(n).toLowerCase().split(/[._\s-]+/));
    const shared = words[0]?.filter(w => words.every(x => x.includes(w))) || [];
    const out = words.map(ws => ws.some((w, i) => i < ws.length - 1 && !shared.includes(w) && FIXED.test(w)) || (!shared.includes('hair') && /^hair$/.test(ws[ws.length - 1])));
    return out.every(Boolean) ? out.map(() => false) : out;
  }
  function guess(model, { row = '', body, geometry }) {
    const S = Shapes(), M = Models().M, place = placeOf(model, body, geometry), js = S.joints(geometry, body, true);
    const nodes = model.nodes.filter(nd => nd.prims.length), names = Models().bonesIn(nodes), fixed = fixedIn(nodes.map(nd => nd.name));
    return nodes.map((nd, at) => ({ ...one(nd, names[at]), fixed: fixed[at] }));
    function one(nd, named) {
      if (named) return { node: nd.index, name: nd.name, bone: named, how: 'name' };
      if (model.nodes.length === 1 && ROW_BONE[row]) return { node: nd.index, name: nd.name, bone: ROW_BONE[row], how: 'row' };
      const m = M.mul(place, nd.world), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
      for (const prim of nd.prims) for (let i = 0; i < prim.mesh.positions.length; i += 3) {
        const q = M.point(m, prim.mesh.positions.subarray(i, i + 3));
        for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], q[c]); hi[c] = Math.max(hi[c], q[c]); }
      }
      const p = [0, 1, 2].map(c => (lo[c] + hi[c]) / 2);
      let best = 'spine', bestD = Infinity;
      for (const [id, j] of Object.entries(js)) {
        const d = j.b.map((v, c) => v - j.a[c]), l2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2 || 1;
        const t = Math.max(0, Math.min(1, d.reduce((n, v, c) => n + v * (p[c] - j.a[c]), 0) / l2));
        const dist = Math.hypot(...d.map((v, c) => p[c] - j.a[c] - v * t));
        if (dist < bestD) { bestD = dist; best = id; }
      }
      return { node: nd.index, name: nd.name, bone: best, how: 'nearest' };
    }
  }
  function matrixFor(model, nodeIndex, bone, at, fallback) {
    const M = Models().M, nd = model.nodes.find(n => n.index === nodeIndex);
    if (!nd || !at.js[bone]) return null;
    const m = at.byBone[bone] ? M.mul(at.byBone[bone], nd.world)
      : M.mul(M.invert(Shapes().boneFrame(at.js[bone])), M.mul(at.place || fallback(), nd.world));
    return Array.from(m);
  }
  function fit(model, picks, ref, { body, geometry, linear = false }) {
    const S = Shapes(), at = anchors(body, geometry), fallback = () => placeOf(model, body, geometry);
    return picks.filter(p => p.bone).map(p => {
      const m = matrixFor(model, p.node, p.bone, at, fallback);
      return m && S.cleanPart({ id: S.newPartId(), name: p.name, bone: p.bone, shape: 'model', model: ref, node: p.node, m, size: 1, colour: '#ffffff', ...(p.fixed ? { fixed: true } : {}), ...(linear ? { linear: true } : {}) });
    }).filter(Boolean);
  }
  function refit(item, body, geometry) {
    const at = anchors(body, geometry);
    return item.parts.map(p => {
      const model = p.shape === 'model' && Models().loaded(p.model);
      const m = model && matrixFor(model, p.node, p.bone, at, () => placeOf(model, body, geometry));
      return m ? { ...p, m } : p;
    });
  }

  // ---- Stand-ins --------------------------------------------------------------------------------------------------
  // The body's own size on a bone, in that bone's space (X forward, Y along, Z out).
  function boxOn(body, geometry, bone) {
    const S = Shapes(), Mo = Models(), js = S.joints(geometry, body, true), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (const p of body?.parts || []) {
      if (p.bone !== bone || !js[bone]) continue;
      const local = S.partLocal(p, js[bone].len, 'L');
      const meshes = p.shape === 'model' ? (Mo?.primsFor(p.model, p.node) || []).map(q => q.mesh) : [S.meshFor(p).mesh];
      for (const mesh of meshes) for (let i = 0; i < mesh.positions.length; i += 3) {
        const q = S.M.point(local, mesh.positions.subarray(i, i + 3));
        for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], q[c]); hi[c] = Math.max(hi[c], q[c]); }
      }
    }
    if (hi[0] < lo[0]) return null;
    return { mid: [0, 1, 2].map(c => (lo[c] + hi[c]) / 2), half: [0, 1, 2].map(c => (hi[c] - lo[c]) / 2), lo, hi, len: js[bone].len };
  }
  function standIn(row, body, geometry) {
    const S = Shapes(), out = [];
    const add = (name, bone, o) => out.push(S.cleanPart({ id: S.newPartId(), name, bone, colour: '#ffffff', ...o }));
    const ball = (name, bone, grow, o = {}) => {
      const b = boxOn(body, geometry, bone);
      if (b) add(name, bone, { shape: 'ball', along: 0, fx: b.mid[0], fy: b.mid[1], fz: b.mid[2], rx: b.half[0] * grow, ry: b.half[1] * grow, rz: b.half[2] * grow, ...(typeof o === 'function' ? o(b) : o) });
    };
    const limb = (name, bone, grow, len = 1) => {
      for (const side of [bone, S.otherSide(bone)]) {
        const b = boxOn(body, geometry, side);
        if (b) { const r = Math.max(b.half[0], b.half[2]) * grow; add(name, side, { shape: 'limb', r1: r, r2: r, len, fx: b.mid[0], fz: /\.R$/.test(side) ? b.mid[2] : b.mid[2] }); }
      }
    };
    if (row === 'hair') ball('Hair', 'head', 1.05, b => ({ fx: b.mid[0] - b.half[0] * 0.24, fy: b.lo[1] + b.half[1] * 1.3, rx: b.half[0] * 0.84, ry: b.half[1] * 0.8 }));
    else if (row === 'hat') {
      ball('Hat', 'head', 1.08, b => ({ fy: b.lo[1] + b.half[1] * 1.45, ry: b.half[1] * 0.68 }));
      ball('Bobble', 'head', 1, b => ({ fy: b.hi[1] + b.half[1] * 0.2, rx: b.half[0] * 0.22, ry: b.half[0] * 0.22, rz: b.half[0] * 0.22 }));
    } else if (row === 'scarf') ball('Scarf', 'neck', 1.25);
    else if (row === 'top' || row === 'coat') {
      const g = row === 'coat' ? 1.22 : 1.1;
      ball('Body', 'spine', g);
      limb('Sleeve', 'upperArm.L', g); limb('Cuff', 'lowerArm.L', g, row === 'coat' ? 0.95 : 0.8);
      if (row === 'coat') ball('Skirt', 'hips', 1.35);
    } else if (row === 'bottoms') { ball('Waist', 'hips', 1.1); limb('Leg', 'upperLeg.L', 1.3); limb('Shin', 'lowerLeg.L', 1.35, 0.9); }
    else if (row === 'shoes') for (const f of ['foot.L', 'foot.R']) ball('Shoe', f, 1.12);
    else ball('Item', 'spine', 1.15);
    return out;
  }

  const api = Object.freeze({ MAX, ROWS, newId, starter, clean, options, same, resolve, step, stepItem, tint, dress, preload, guess, fixedIn, overFor, fit, refit, standIn });
  root.SideScrollWardrobe = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
