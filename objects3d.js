/* SideScroll 3D scene objects (docs/CHARACTER_3D_OPTION.md §10, 3D PR 3). window.SideScrollObjects3D.
 *
 * An imported asset (asset-library.js) whose art is built from 3D shapes instead of a picture:
 *   art = {kind:'shapes3d', width, height (its size seen side-on, in mm: the asset's shape), shade (0–1),
 *          parts:[part]}
 *   part = {id 'pt-…', name, shape 'limb'|'ball'|'box'|'cone', colour '#rrggbb',
 *           x, y, z (metres from the object's floor point: across, up, towards the camera), tx, ty, tz (turn °),
 *           w, h, d (half sizes across / up / deep, ball and box), round (box),
 *           r1, r2, len (limb and cone: radius at the bottom and top, length up), flat (limb: across ÷ deep),
 *           mirror '' | 'x' (also drawn at −x) | 'z' (also drawn at −z),
 *           texture? {kind 'indexeddb', id} | {kind 'bundled', file}, map 'wrap'|'front', mapScale, mapX, mapY}
 *   or a made model (models3d.js): {…, shape 'model', model {kind 'indexeddb', id 'image-model-…'} |
 *           {kind 'bundled', file 'mdl-….glb'}, size (×), colour (tints it; white = as made),
 *           bx, by, bz (its size as made, m), ox, oy, oz (its bottom middle as made: put on the part's x, y, z), tris}
 *           Its pictures, repeats and cut-outs are the .glb's own; nodes named col_… are not drawn.
 *   art.collision? {model (as above), name, pieces}: a **collision model** (.glb of simple convex pieces: boxes, ramps,
 *           slabs) in the same coordinates as the picture's first model part. Never drawn. collisionDef(art) turns each
 *           piece's side-on outline into the game's collision shapes (Asset Lab writes them to the asset's collision).
 * Shapes and drawing are the 3D bodies' (shapes3d.js / shapes3d-gl.js), so an object is lit and fogged like the
 * painted scenery and a 3D character. A picture's front (wrap centre, or *Front only*) faces the camera.
 *
 * Pure part (Node: tools/test_shapes3d.js): cleanPart, clean, bounds, measure, pose, starter, PRESETS.
 * Drawing (needs shapes3d-gl.js): preview() — one shared offscreen canvas for Asset Lab and thumbnails;
 * thumbnail(art) → Promise<data URL>; game(host) → {draw(art, world, view, style)} for sidescroll.js.
 */
(() => {
  'use strict';
  const root = typeof window !== 'undefined' ? window : globalThis;
  const S = root.SideScrollShapes3D;
  if (!S) return;
  const { M, DEG } = S;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const num = (v, d, lo, hi) => { const n = Number(v); return Number.isFinite(n) ? clamp(n, lo, hi) : d; };
  const COLOUR = /^#[0-9a-f]{6}$/i;
  const SHAPES = Object.freeze({ box: 'Box', ball: 'Ball', limb: 'Post (rounded ends)', cone: 'Cone (open)' });

  const cleanModel = r => r?.kind === 'indexeddb' && /^image-model-[a-z0-9-]{4,60}$/.test(String(r.id)) ? { kind: 'indexeddb', id: String(r.id) }
    : r?.kind === 'bundled' && /^[a-z0-9][a-z0-9._-]{0,120}\.glb$/i.test(String(r.file)) ? { kind: 'bundled', file: String(r.file) } : null;
  function cleanModelPart(p) {
    const model = cleanModel(p.model);
    if (!model) return null;
    const lightmap = S.cleanTexture(p.lightmap);
    const out = {
      id: /^pt-[a-z0-9-]{3,40}$/.test(String(p.id)) ? String(p.id) : S.newPartId(),
      name: String(p.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 40) || 'Model',
      shape: 'model', model, colour: COLOUR.test(String(p.colour)) ? String(p.colour).toLowerCase() : '#ffffff',
      x: num(p.x, 0, -20, 20), y: num(p.y, 0, -5, 30), z: num(p.z, 0, -20, 20),
      tx: num(p.tx, 0, -180, 180), ty: num(p.ty, 0, -180, 180), tz: num(p.tz, 0, -180, 180),
      mirror: p.mirror === 'x' || p.mirror === 'z' ? p.mirror : '',
      size: num(p.size, 1, 0.01, 100),
      bx: num(p.bx, 1, 0, 1e4), by: num(p.by, 1, 0, 1e4), bz: num(p.bz, 1, 0, 1e4),
      ox: num(p.ox, 0, -1e4, 1e4), oy: num(p.oy, 0, -1e4, 1e4), oz: num(p.oz, 0, -1e4, 1e4),
      tris: Math.round(num(p.tris, 0, 0, 1e8))
    };
    // A baked light map (Light Lab): a picture laid out by the model's second UV set; strength 0 = off … 1 = as baked.
    if (lightmap) { out.lightmap = lightmap; out.lightmapStrength = num(p.lightmapStrength, 1, 0, 1); }
    // 'file' = pivot at the .glb's own origin (as exported), not the bottom middle of its box; absent = the box (as before).
    if (p.pivot === 'file') out.pivot = 'file';
    return out;
  }
  // A new part for a model, from models3d.js summary(): standing on the object's floor point.
  function modelPart(ref, name, info) {
    const size = [0, 1, 2].map(i => info.max[i] - info.min[i]);
    return cleanModelPart({ name, model: ref, bx: size[0], by: size[1], bz: size[2],
      ox: (info.min[0] + info.max[0]) / 2, oy: info.min[1], oz: (info.min[2] + info.max[2]) / 2, tris: info.triangles });
  }

  function cleanCollision(c) {
    const model = cleanModel(c?.model);
    if (!model) return null;
    const out = { model, name: String(c.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 60), pieces: Math.round(num(c.pieces, 0, 0, 1000)) };
    const hulls = cleanHulls(c.hulls);
    if (hulls) { out.hulls = hulls; out.pieces = hulls.length; }
    return out;
  }
  // Baked collision pieces: [[ [x, y, z] … ] …], each at most 26 points (the corners of a convex solid), at most 64 pieces,
  // in the object's own metres (docs/COLLISION_PLAN.md). Null when there are none.
  function cleanHulls(list) {
    if (!Array.isArray(list)) return null;
    const out = [];
    for (const h of list.slice(0, 64)) {
      if (!Array.isArray(h)) continue;
      const pts = h.slice(0, 26).filter(q => Array.isArray(q) && q.length >= 3 && q.slice(0, 3).every(Number.isFinite)).map(q => [num(q[0], 0, -500, 500), num(q[1], 0, -500, 500), num(q[2], 0, -500, 500)]);
      if (pts.length >= 3) out.push(pts);
    }
    return out.length ? out : null;
  }

  function cleanPart(p) {
    if (!p || typeof p !== 'object') return null;
    if (p.shape === 'model') return cleanModelPart(p);
    const shape = SHAPES[p.shape] ? p.shape : 'box';
    const out = {
      id: /^pt-[a-z0-9-]{3,40}$/.test(String(p.id)) ? String(p.id) : S.newPartId(),
      name: String(p.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 40) || SHAPES[shape].split(' ')[0],
      shape, colour: COLOUR.test(String(p.colour)) ? String(p.colour).toLowerCase() : '#b89a72',
      x: num(p.x, 0, -20, 20), y: num(p.y, 0, -5, 30), z: num(p.z, 0, -20, 20),
      tx: num(p.tx, 0, -180, 180), ty: num(p.ty, 0, -180, 180), tz: num(p.tz, 0, -180, 180),
      mirror: p.mirror === 'x' || p.mirror === 'z' ? p.mirror : ''
    };
    if (shape === 'limb' || shape === 'cone') Object.assign(out, { r1: num(p.r1, 0.1, 0.005, 10), r2: num(p.r2, 0.1, 0.005, 10), len: num(p.len, 1, 0.01, 30) });
    else Object.assign(out, { w: num(p.w, 0.25, 0.005, 20), h: num(p.h, 0.25, 0.005, 20), d: num(p.d, 0.25, 0.005, 20) });
    if (shape === 'box') out.round = num(p.round, 0.15, 0, 1);
    if (shape === 'limb') out.flat = num(p.flat, 1, 0.2, 5);
    const tex = S.cleanTexture(p.texture);
    if (tex) {
      out.texture = tex;
      out.map = p.map === 'front' ? 'front' : 'wrap';
      out.mapScale = num(p.mapScale, 1, 0.1, 10);
      out.mapX = num(p.mapX, 0, -1, 1);
      out.mapY = num(p.mapY, 0, -1, 1);
    }
    return out;
  }

  // ---- Posing: [{part, mesh, key, matrix (shape → object space, metres)}] --------------------------------
  // Shapes are made with their front (u = 0.5 of a wrapped picture, the side a front-only picture is painted
  // from) at +X and their depth along Z; an object part is turned so that front faces the camera (+Z):
  // mesh X → object Z, mesh Z → object −X. So a ball / box is built as (d, h, w).
  const FACE_CAMERA = M.rotY(-Math.PI / 2);
  const meshCache = new Map();
  function meshFor(p) {
    const key = p.shape === 'limb' ? `L${p.r1},${p.r2},${p.len},${p.flat}` : p.shape === 'cone' ? `C${p.r1},${p.r2},${p.len}`
      : `${p.shape === 'box' ? 'B' : 'O'}${p.w},${p.h},${p.d},${p.round ?? ''}`;
    let mesh = meshCache.get(key);
    if (!mesh) {
      const sh = S.shapes;
      if (p.shape === 'limb') mesh = sh.limb(p.r1, p.r2, p.len, p.flat);
      else if (p.shape === 'cone') mesh = sh.cone(p.r1, p.r2, p.len);
      else if (p.shape === 'box') mesh = sh.box(p.d, p.h, p.w, p.round);
      else mesh = sh.ball(p.d, p.h, p.w);
      if (meshCache.size > 400) meshCache.clear();
      meshCache.set(key, mesh);
    }
    return { key, mesh };
  }
  function partMatrix(p, mx, mz, face = FACE_CAMERA) {
    // A mirrored copy sits on the other side with its turns reflected (so it is a true mirror image in shape;
    // the shapes themselves are symmetric, and a picture on it still reads the right way round).
    const sx = mx ? -1 : 1, sz = mz ? -1 : 1;
    let m = M.translate(p.x * sx, p.y, p.z * sz);
    m = M.mul(m, M.rotY(p.ty * DEG * sx * sz));
    m = M.mul(m, M.rotX(p.tx * DEG * sz));
    m = M.mul(m, M.rotZ(p.tz * DEG * sx));
    return face ? M.mul(m, face) : m;
  }
  const copiesOf = p => p.mirror ? [[false, false], [p.mirror === 'x', p.mirror === 'z']] : [[false, false]];
  // A model's own space (glTF: Y up, front at +Z, which is already towards the camera) → object space.
  function modelMatrix(p, mx, mz) {
    let m = partMatrix(p, mx, mz, null);
    m = M.mul(m, M.scale(p.size, p.size, p.size));
    return p.pivot === 'file' ? m : M.mul(m, M.translate(-p.ox, -p.oy, -p.oz));
  }
  // A model part is added once its .glb has loaded (the result's `pending` is true until then).
  function poseModel(p, out) {
    const X = root.SideScrollModels3D;
    const model = X?.loaded(p.model);
    if (!model) { out.pending = true; return; }
    copiesOf(p).forEach(([mx, mz], c) => {
      const base = modelMatrix(p, mx, mz);
      for (const nd of X.sceneryNodes(model)) {
        const matrix = M.mul(base, nd.world);
        nd.prims.forEach((prim, i) => out.push({ part: p, key: `M${p.id}:${nd.index}:${i}`, mesh: prim.mesh, mirrored: c > 0, matrix,
          ...(p.lightmap && prim.mesh.uvs2 && c === 0 ? { lightmap: p.lightmap, lightmapStrength: p.lightmapStrength ?? 1 } : {}),
          colour: prim.colour, linear: true, cut: prim.cut || 0, blend: !!prim.blend,
          image: prim.image >= 0 ? { kind: 'model-image', model: p.model, index: prim.image, repeat: !!prim.repeat } : null }));
      }
    });
  }
  function pose(art) {
    const out = [];
    for (const p of art?.parts || []) {
      if (p.shape === 'model') { poseModel(p, out); continue; }
      const { key, mesh } = meshFor(p);
      out.push({ part: p, key, mesh, matrix: partMatrix(p, false, false) });
      if (p.mirror) out.push({ part: p, key, mesh, mirrored: true, matrix: partMatrix(p, p.mirror === 'x', p.mirror === 'z') });
    }
    return out;
  }
  // ---- Collision model ------------------------------------------------------------------------------
  // The pieces of a collision .glb, seen side-on: each piece (a node with a mesh; a floor, wall, ramp, step…) becomes the
  // convex outline of its points on the across / up plane, in metres from the object's floor point, with the depth it
  // reaches. Flat pieces (a floor plane, a wall plane) are given 4 cm of thickness so they still stop her.
  const HULL_STEP = 0.01, MIN_THICK = 0.04;
  function convexHull(points) {
    const seen = new Set(), pts = [];
    for (const [x, y] of points) {
      const q = [Math.round(x / HULL_STEP) * HULL_STEP, Math.round(y / HULL_STEP) * HULL_STEP], k = q.join(',');
      if (!seen.has(k)) { seen.add(k); pts.push(q); }
    }
    pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    if (pts.length < 3) return pts;
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const half = list => { const h = []; for (const p of list) { while (h.length >= 2 && cross(h[h.length - 2], h[h.length - 1], p) <= 1e-9) h.pop(); h.push(p); } h.pop(); return h; };
    return half(pts).concat(half(pts.slice().reverse()));
  }
  // [{name, points:[{x,y}] (a polygon, metres), zMin, zMax}] or null until the collision model has loaded.
  function collisionShapes(art) {
    const X = root.SideScrollModels3D, c = cleanCollision(art?.collision);
    const model = c && X?.loaded(c.model);
    if (!model) return null;
    const visual = (art.parts || []).find(p => p.shape === 'model');
    const base = visual ? modelMatrix(visual, false, false) : M.scale(1, 1, 1);
    const out = [];
    for (const nd of model.nodes) {
      const xy = []; let zMin = Infinity, zMax = -Infinity;
      const matrix = M.mul(base, nd.world);
      for (const prim of nd.prims || []) {
        const P = prim.mesh.positions;
        for (let i = 0; i < P.length; i += 3) {
          const q = M.point(matrix, [P[i], P[i + 1], P[i + 2]]);
          xy.push([q[0], q[1]]);
          if (q[2] < zMin) zMin = q[2]; if (q[2] > zMax) zMax = q[2];
        }
      }
      if (!xy.length) continue;
      let hull = convexHull(xy);
      const xs = hull.map(q => q[0]), ys = hull.map(q => q[1]);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      if (hull.length < 3) {
        // A flat piece seen edge-on is a line: a floor or wall is a thin box, a ramp a thin slanted slab.
        const pts = xy.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
        const a = pts[0], b = pts[pts.length - 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (len < MIN_THICK) {
          const cx = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2, h = MIN_THICK / 2;
          hull = [[cx - h, cy - h], [cx + h, cy - h], [cx + h, cy + h], [cx - h, cy + h]];
        } else {
          const nx = -(b[1] - a[1]) / len * MIN_THICK / 2, ny = (b[0] - a[0]) / len * MIN_THICK / 2;
          hull = [[a[0] + nx, a[1] + ny], [b[0] + nx, b[1] + ny], [b[0] - nx, b[1] - ny], [a[0] - nx, a[1] - ny]];
        }
      } else if (x1 - x0 < MIN_THICK || y1 - y0 < MIN_THICK) {
        const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, hx = Math.max(x1 - x0, MIN_THICK) / 2, hy = Math.max(y1 - y0, MIN_THICK) / 2;
        hull = [[cx - hx, cy - hy], [cx + hx, cy - hy], [cx + hx, cy + hy], [cx - hx, cy + hy]];
      }
      if (hull.length > 24) hull = hull.filter((_, i) => i % Math.ceil(hull.length / 24) === 0);
      out.push({ name: String(nd.name || '').slice(0, 40), points: hull.map(q => ({ x: q[0], y: q[1] })), zMin, zMax });
      if (out.length >= 80) break;
    }
    return out;
  }
  // The game's collision definition for these shapes (asset-collisions: ratios of the object's width / height, points
  // in −1…1 across and 0…1 up), or null.
  function collisionDef(art) {
    const shapes = collisionShapes(art);
    if (!shapes?.length) return null;
    const size = measure(art);
    let half = 0.02, top = 0.02, zMax = 0.05;
    for (const s of shapes) {
      for (const q of s.points) { half = Math.max(half, Math.abs(q.x)); top = Math.max(top, q.y); }
      zMax = Math.max(zMax, Math.abs(s.zMin), Math.abs(s.zMax));
    }
    const round = v => Math.round(v * 10000) / 10000;
    const list = shapes.map(s => ({ points: s.points.map(q => ({ x: round(q.x / half), y: round(q.y / top) })) }));
    return { halfWidthRatio: round(half / size.width), heightRatio: round(top / size.height), fixedHeight: null,
      depthRatio: round(zMax / size.width), points: list[0].points.map(q => ({ ...q })), shapes: list, autoGenerated: false, fromModel: true };
  }
  // The collision pieces of an object: the baked ones, else made from the loaded collision model (every node → the
  // corners of its convex hull, at most 26 extreme points, in the object's metres, to the mm). Null until available.
  const DIRS = (() => { const d = []; for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) if (x || y || z) d.push([x, y, z]); return d; })();
  function collisionHulls(art) {
    const c = cleanCollision(art?.collision);
    if (!c) return null;
    if (c.hulls) return c.hulls;
    const X = root.SideScrollModels3D, model = X?.loaded(c.model);
    if (!model) return null;
    const visual = (art.parts || []).find(p => p.shape === 'model');
    const base = visual ? modelMatrix(visual, false, false) : M.scale(1, 1, 1);
    const out = [];
    for (const nd of model.nodes) {
      const matrix = M.mul(base, nd.world), pts = [];
      for (const prim of nd.prims || []) {
        const P = prim.mesh.positions;
        for (let i = 0; i < P.length; i += 3) pts.push(M.point(matrix, [P[i], P[i + 1], P[i + 2]]));
      }
      if (pts.length < 3) continue;
      const keep = new Map();
      for (const d of DIRS) {
        let best = pts[0], bd = -Infinity;
        for (const q of pts) { const v = q[0] * d[0] + q[1] * d[1] + q[2] * d[2]; if (v > bd) { bd = v; best = q; } }
        const r = best.map(v => Math.round(v * 1000) / 1000);
        keep.set(r.join(','), r);
      }
      const list = [...keep.values()];
      if (list.length >= 3) out.push(list);
      if (out.length >= 64) break;
    }
    return out.length ? out : null;
  }
  async function loadCollision(art) {
    const c = cleanCollision(art?.collision);
    if (c) await root.SideScrollModels3D?.load(c.model).catch(() => {});
    return collisionDef(art);
  }

  // Object-space bounds of everything drawn: {minX, maxX, minY, maxY, minZ, maxZ}.
  function bounds(art) {
    const b = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity, minZ: Infinity, maxZ: -Infinity };
    const grow = q => {
      if (q[0] < b.minX) b.minX = q[0]; if (q[0] > b.maxX) b.maxX = q[0];
      if (q[1] < b.minY) b.minY = q[1]; if (q[1] > b.maxY) b.maxY = q[1];
      if (q[2] < b.minZ) b.minZ = q[2]; if (q[2] > b.maxZ) b.maxZ = q[2];
    };
    for (const p of art?.parts || []) {
      // A model is measured by the box recorded when it was imported, so sizes don't wait for the file.
      if (p.shape === 'model') {
        for (const [mx, mz] of copiesOf(p)) {
          const m = partMatrix(p, mx, mz, null);
          const hx = p.bx * p.size / 2, h = p.by * p.size, hz = p.bz * p.size / 2;
          // The pivot at the file's origin: the recorded box sits where the file had it, not centred on the part.
          const cx = p.pivot === 'file' ? p.ox * p.size : 0, cy = p.pivot === 'file' ? p.oy * p.size : 0, cz = p.pivot === 'file' ? p.oz * p.size : 0;
          for (const x of [cx - hx, cx + hx]) for (const y of [cy, cy + h]) for (const z of [cz - hz, cz + hz]) grow(M.point(m, [x, y, z]));
        }
        continue;
      }
      for (const it of pose({ parts: [p] })) {
        const P = it.mesh.positions;
        for (let i = 0; i < P.length; i += 3) grow(M.point(it.matrix, [P[i], P[i + 1], P[i + 2]]));
      }
    }
    if (!Number.isFinite(b.minX)) return { minX: -0.5, maxX: 0.5, minY: 0, maxY: 1, minZ: -0.5, maxZ: 0.5 };
    return b;
  }
  // Its size seen side-on as the game places it: centred on its floor point (x = 0), from the floor (y = 0) up.
  // {width, height} in metres; the art's width / height are these in mm.
  function measure(art) {
    const b = bounds(art);
    return { width: Math.max(0.02, 2 * Math.max(Math.abs(b.minX), Math.abs(b.maxX))), height: Math.max(0.02, b.maxY) };
  }
  function clean(art) {
    if (!art || typeof art !== 'object') return null;
    const parts = (Array.isArray(art.parts) ? art.parts : []).map(cleanPart).filter(Boolean).slice(0, 80);
    const seen = new Set();
    for (const p of parts) { while (seen.has(p.id)) p.id = S.newPartId(); seen.add(p.id); }
    const out = { kind: 'shapes3d', width: 1000, height: 1000, shade: num(art.shade, 0, 0, 1), parts };
    const collision = cleanCollision(art.collision);
    if (collision) out.collision = collision;
    const size = measure(out);
    out.width = Math.max(1, Math.round(size.width * 1000));
    out.height = Math.max(1, Math.round(size.height * 1000));
    return out;
  }
  const naturalHeight = art => Math.max(0.001, Number(art?.height) / 1000 || 1);

  // Things to start from (Asset Lab → + Add → New 3D object).
  const P = o => cleanPart({ id: S.newPartId(), ...o });
  const PRESETS = Object.freeze({
    crate: { label: 'Crate', make: () => [P({ name: 'Crate', shape: 'box', y: 0.34, w: 0.34, h: 0.34, d: 0.34, round: 0.08, colour: '#a07a4e' })] },
    barrel: { label: 'Barrel', make: () => [
      P({ name: 'Barrel', shape: 'ball', y: 0.46, w: 0.27, h: 0.46, d: 0.27, colour: '#8a6240' }),
      P({ name: 'Hoop', shape: 'ball', y: 0.24, w: 0.245, h: 0.025, d: 0.245, colour: '#4a4643' }),
      P({ name: 'Hoop', shape: 'ball', y: 0.68, w: 0.245, h: 0.025, d: 0.245, colour: '#4a4643' })] },
    table: { label: 'Table', make: () => [
      P({ name: 'Top', shape: 'box', y: 0.74, w: 0.6, h: 0.03, d: 0.35, round: 0.4, colour: '#9a7550' }),
      P({ name: 'Leg', shape: 'box', x: 0.52, y: 0.36, z: 0.28, w: 0.035, h: 0.36, d: 0.035, round: 0.3, mirror: 'x', colour: '#7c5b3c' }),
      P({ name: 'Leg', shape: 'box', x: 0.52, y: 0.36, z: -0.28, w: 0.035, h: 0.36, d: 0.035, round: 0.3, mirror: 'x', colour: '#7c5b3c' })] },
    tree: { label: 'Little tree', make: () => [
      P({ name: 'Trunk', shape: 'limb', r1: 0.12, r2: 0.08, len: 1.3, y: 0.12, colour: '#6b4a30' }),
      P({ name: 'Leaves', shape: 'ball', y: 1.75, w: 0.7, h: 0.6, d: 0.65, colour: '#5d8a4a' }),
      P({ name: 'Leaves', shape: 'ball', x: 0.35, y: 1.45, z: 0.1, w: 0.45, h: 0.4, d: 0.45, colour: '#6a9a52' })] },
    shape: { label: 'One box', make: () => [P({ name: 'Box', shape: 'box', y: 0.5, w: 0.5, h: 0.5, d: 0.5, round: 0.15 })] }
  });
  const starter = (preset = 'crate') => clean({ shade: 0.35, parts: (PRESETS[preset] || PRESETS.crate).make() });
  const isObject = art => art?.kind === 'shapes3d';

  // ---- Drawing (browser only) ------------------------------------------------------------------------------
  const GL = () => root.SideScrollShapes3DGL;
  // The camera's view of an object (object space → world): yaw ° about Y, for Asset Lab's *Look round*.
  const looking = (yaw = 0) => M.rotY(-yaw * DEG);

  // One offscreen canvas shared by Asset Lab's stage and thumbnails. render(art, {px, yaw}) draws the object side-on
  // filling exactly its measured frame (width × height, floor at the bottom), px pixels per metre.
  let shared = null;
  function preview() {
    if (shared) return shared;
    if (!GL() || typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl', { premultipliedAlpha: false, preserveDrawingBuffer: true, antialias: true });
    if (!gl) return null;
    const listeners = new Set();
    const renderer = GL().create(gl, { onTextureLoad: () => listeners.forEach(fn => { try { fn(); } catch (_) {} }) });
    function render(art, opts = {}) {
      const W = Math.max(0.02, art.width / 1000), H = naturalHeight(art);
      const px = clamp(opts.px || 200, 8, 2048 / Math.max(W, H));
      const w = Math.max(2, Math.round(W * px)), h = Math.max(2, Math.round(H * px));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      gl.viewport(0, 0, w, h);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
      gl.disable(gl.BLEND);
      const cam = GL().orthoView(w, h, { cx: w / 2, groundY: h, scale: px });
      // The view's depth range is ±20 units: objects up to 20 m deep fit.
      renderer.draw(pose(art), looking(opts.yaw || 0), { view: cam.view, projection: cam.projection, light: [1, 1, 1], fogAmount: 0 },
        { shade: art.shade, opacity: 1 });
      return canvas;
    }
    // Resolves when every picture the object uses has loaded (or failed), so a thumbnail shows them.
    async function ready(art) {
      const X = root.SideScrollModels3D;
      await Promise.all((art.parts || []).filter(p => p.shape === 'model').map(p => X?.load(p.model).catch(() => {})));
      const refs = [...(art.parts || []).map(p => p.texture), ...pose(art).map(i => i.image)].filter(Boolean);
      if (!refs.length) return;
      return new Promise(resolve => {
        const check = () => {
          refs.forEach(r => renderer.textureFor(r));
          if (refs.every(r => renderer.textureFor(r))) { listeners.delete(check); resolve(); }
        };
        listeners.add(check);
        check();
        setTimeout(() => { listeners.delete(check); resolve(); }, 2500);
      });
    }
    shared = { canvas, gl, renderer, render, ready, onLoad: fn => listeners.add(fn) };
    root.SideScrollModels3D?.onLoad(() => listeners.forEach(fn => { try { fn(); } catch (_) {} }));
    return shared;
  }
  async function thumbnail(art) {
    const r = preview();
    if (!r) throw Error('3D drawing is not available here.');
    await r.ready(art);
    const W = art.width / 1000, H = naturalHeight(art);
    return r.render(art, { px: 256 / Math.max(W, H) }).toDataURL('image/png');
  }

  // The game: host = {gl, scene(view) → {view, projection, fogColor, fogNear, fogFar, fogAmount, fogCurve, light,
  // pointPos, pointCol, pointCount}}. draw(art, world, view, style): world = object space → world (the placed copy's
  // floor point, turn, mirror and scale); style = {tint, opacity, highlight, fogOff}.
  function game(host) {
    let renderer = null;
    const poses = new WeakMap(); // art object → posed parts (the asset library hands out the same art until it changes)
    return {
      draw(art, world, view, style = {}) {
        if (!isObject(art) || !GL()) return false;
        renderer ||= GL().create(host.gl);
        let items = poses.get(art);
        if (!items) { items = pose(art); if (!items.pending) poses.set(art, items); }
        const scene = host.scene(view);
        if (style.fogOff) scene.fogAmount = 0;
        renderer.draw(items, world, scene, { glass: true, tint: style.tint, opacity: style.opacity ?? 1, highlight: style.highlight || 0, shade: art.shade });
        return true;
      }
    };
  }

  root.SideScrollObjects3D = Object.freeze({
    SHAPES, PRESETS, cleanPart, modelPart, clean, cleanCollision, collisionHulls, collisionShapes, collisionDef, loadCollision, pose, bounds, measure, naturalHeight, starter, isObject, looking,
    preview, thumbnail, game
  });
})();
