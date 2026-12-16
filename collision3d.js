/* SideScroll 3D collision (docs/COLLISION_PLAN.md, stage 1). window.SideScrollCollision3D. Pure: no DOM, no storage.
 *
 * One collision world in metres: x across, y up, z depth (+z nearer the camera).
 *   hull(points) / box(...) / extrude(polygon, z0, z1) → *pieces*: convex solids kept as their face planes
 *     {points, planes [{nx, ny, nz, d}] (n · p ≤ d is inside), min [x,y,z], max [x,y,z]}.
 *     A flat set of points (a floor or ramp plane) is given a few cm of thickness along its normal.
 *   createWorld({cell}) → a world: add(key, pieces) / remove(key) / setTerrain(fn(x, z) → y|null), and the questions
 *     floorAt(x, z, y, maxStep) → {y, source 'terrain'|'piece', key, piece, level} of the highest surface she can stand on
 *       at or below y + maxStep (a surface steeper than maxSlope is a wall, not a floor); null if none.
 *     ceilingAt(x, z, y) → the lowest underside above y, or Infinity.
 *     blocked(x0, x1, z, feetY, body) → {x, hit}: how far a move along x gets before a wall stops the body.
 *     move(x0, x1, z, y, body) → {x, y, supported, hit}: step up onto the floor under the new spot, then stop at walls.
 *   body = {radius, height, clearance, depth} (defaults 0.25, 1.7, 0.12, 0.15): `clearance` is how far above her feet a
 *   wall must reach to stop her (so she walks over the surface she stands on), `depth` how far from a piece in z still counts.
 * Levels are not tags: a floor is whichever surface is under her feet, so floors stacked in height just work.
 * Pieces are found through a grid by x, so only the few near a query are tested.
 */
(() => {
  'use strict';
  const root = typeof window !== 'undefined' ? window : globalThis;
  const EPS = 1e-6;
  const MAX_SLOPE_DEG = 60;
  const WALKABLE = Math.cos(MAX_SLOPE_DEG * Math.PI / 180);
  const THIN = 0.04;

  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const len = a => Math.hypot(a[0], a[1], a[2]);

  // ---- Pieces -------------------------------------------------------------------------------------------
  // The convex solid of a set of points, or null for fewer than 3 distinct / all collinear points.
  // A flat set (every point on one plane) becomes a slab of `thin` metres.
  function hull(points, opts = {}) {
    const thin = opts.thin ?? THIN;
    let pts = [];
    for (const p of points || []) {
      if (!p || !Number.isFinite(p[0] + p[1] + p[2])) continue;
      if (!pts.some(q => Math.abs(q[0] - p[0]) < 1e-5 && Math.abs(q[1] - p[1]) < 1e-5 && Math.abs(q[2] - p[2]) < 1e-5)) pts.push([p[0], p[1], p[2]]);
    }
    if (pts.length < 3 || pts.length > 64) return null;
    // A plane through the first non-collinear triple; if every point lies on it the shape is flat.
    let flat = null;
    outer: for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) for (let k = j + 1; k < pts.length; k++) {
      const n = cross(sub(pts[j], pts[i]), sub(pts[k], pts[i])), l = len(n);
      if (l < 1e-9) continue;
      flat = { n: [n[0] / l, n[1] / l, n[2] / l], p: pts[i] };
      break outer;
    }
    if (!flat) return null;
    if (pts.every(p => Math.abs(dot(flat.n, sub(p, flat.p))) < 1e-5)) {
      const h = thin / 2;
      pts = pts.flatMap(p => [[p[0] + flat.n[0] * h, p[1] + flat.n[1] * h, p[2] + flat.n[2] * h], [p[0] - flat.n[0] * h, p[1] - flat.n[1] * h, p[2] - flat.n[2] * h]]);
    }
    const planes = [];
    for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) for (let k = j + 1; k < pts.length; k++) {
      const n = cross(sub(pts[j], pts[i]), sub(pts[k], pts[i])), l = len(n);
      if (l < 1e-9) continue;
      let nx = n[0] / l, ny = n[1] / l, nz = n[2] / l, d = nx * pts[i][0] + ny * pts[i][1] + nz * pts[i][2];
      let pos = 0, neg = 0;
      for (const p of pts) { const s = nx * p[0] + ny * p[1] + nz * p[2] - d; if (s > 1e-5) pos++; else if (s < -1e-5) neg++; if (pos && neg) break; }
      if (pos && neg) continue;
      if (pos) { nx = -nx; ny = -ny; nz = -nz; d = -d; }
      if (!planes.some(q => Math.abs(q.nx - nx) < 1e-6 && Math.abs(q.ny - ny) < 1e-6 && Math.abs(q.nz - nz) < 1e-6 && Math.abs(q.d - d) < 1e-5)) planes.push({ nx, ny, nz, d });
    }
    if (planes.length < 4) return null;
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (const p of pts) for (let c = 0; c < 3; c++) { if (p[c] < min[c]) min[c] = p[c]; if (p[c] > max[c]) max[c] = p[c]; }
    return { points: pts, planes, min, max };
  }
  const box = (x0, y0, z0, x1, y1, z1) => hull([[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]);
  // A piece moved by a 4×4 column-major matrix (shapes3d.js M): the world piece of a placed copy.
  function transform(piece, m) {
    const at = p => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];
    return hull(piece.points.map(at), { thin: 0 }) || null;
  }

  // A side-on polygon [{x, y}] (any winding, convex or not) standing from z0 to z1: one piece, or several convex ones.
  function extrude(poly, z0, z1) {
    let P = (poly || []).filter(q => q && Number.isFinite(q.x) && Number.isFinite(q.y)).map(q => [q.x, q.y]);
    if (P.length < 3 || !(z1 > z0)) return [];
    let area = 0;
    P.forEach((q, i) => { const r = P[(i + 1) % P.length]; area += q[0] * r[1] - r[0] * q[1]; });
    if (Math.abs(area) < 1e-9) return [];
    if (area < 0) P = P.slice().reverse();
    const prism = tri => hull(tri.flatMap(q => [[q[0], q[1], z0], [q[0], q[1], z1]]), { thin: 0.001 });
    const turn = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (P.every((q, i) => turn(q, P[(i + 1) % P.length], P[(i + 2) % P.length]) >= -1e-9)) return [prism(P)].filter(Boolean);
    // Ear clipping: a non-convex polygon becomes triangles, each a convex prism.
    const out = [], idx = P.map((_, i) => i);
    let guard = idx.length * idx.length;
    while (idx.length > 3 && guard-- > 0) {
      let cut = false;
      for (let i = 0; i < idx.length; i++) {
        const a = P[idx[(i + idx.length - 1) % idx.length]], b = P[idx[i]], c = P[idx[(i + 1) % idx.length]];
        if (turn(a, b, c) <= 1e-9) continue;
        const inside = idx.some(j => { const p = P[j]; return p !== a && p !== b && p !== c && turn(a, b, p) >= -1e-9 && turn(b, c, p) >= -1e-9 && turn(c, a, p) >= -1e-9; });
        if (inside) continue;
        out.push([a, b, c]); idx.splice(i, 1); cut = true; break;
      }
      if (!cut) break;
    }
    if (idx.length === 3) out.push(idx.map(i => P[i]));
    return out.map(prism).filter(Boolean);
  }

  // The edges of a piece, [[i, j]…] into its points: two points are an edge when two faces both contain them. Cached on the piece.
  function edges(piece) {
    if (piece.edges) return piece.edges;
    const out = [], P = piece.points;
    for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
      let shared = 0;
      for (const pl of piece.planes) {
        if (Math.abs(pl.nx * P[i][0] + pl.ny * P[i][1] + pl.nz * P[i][2] - pl.d) < 1e-4 && Math.abs(pl.nx * P[j][0] + pl.ny * P[j][1] + pl.nz * P[j][2] - pl.d) < 1e-4 && ++shared === 2) { out.push([i, j]); break; }
      }
    }
    return (piece.edges = out);
  }

  // ---- Questions on one piece ---------------------------------------------------------------------------
  // The vertical line through (x, z) inside a piece: {lo, hi, top (the plane that is its upper surface)}, or null.
  function span(piece, x, z) {
    let lo = -Infinity, hi = Infinity, top = null;
    for (const pl of piece.planes) {
      if (Math.abs(pl.ny) < 1e-9) { if (pl.nx * x + pl.nz * z > pl.d + 1e-7) return null; continue; }
      const t = (pl.d - pl.nx * x - pl.nz * z) / pl.ny;
      if (pl.ny > 0) { if (t < hi) { hi = t; top = pl; } } else if (t > lo) lo = t;
    }
    return lo <= hi + 1e-9 ? { lo, hi, top } : null;
  }
  // The x range of the piece's side-on slice at depth z, between heights ya and yb: [xa, xb] or null.
  function sliceX(piece, z, ya, yb) {
    let poly = [[-1e5, ya], [1e5, ya], [1e5, yb], [-1e5, yb]];
    for (const pl of piece.planes) {
      const a = pl.nx, b = pl.ny, c = pl.d - pl.nz * z, next = [];
      for (let i = 0; i < poly.length; i++) {
        const p = poly[i], q = poly[(i + 1) % poly.length], sp = a * p[0] + b * p[1] - c, sq = a * q[0] + b * q[1] - c;
        if (sp <= 0) next.push(p);
        if ((sp < 0 && sq > 0) || (sp > 0 && sq < 0)) { const t = sp / (sp - sq); next.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
      }
      poly = next;
      if (poly.length < 3) return null;
    }
    let xa = Infinity, xb = -Infinity;
    for (const p of poly) { if (p[0] < xa) xa = p[0]; if (p[0] > xb) xb = p[0]; }
    return [xa, xb];
  }

  // ---- The world ----------------------------------------------------------------------------------------
  function createWorld(options = {}) {
    const cell = options.cell || 2;
    const entries = new Map();   // key → pieces
    const grid = new Map();      // cell index → Set of pieces
    let terrain = null;
    const cellsOf = p => { const out = []; for (let c = Math.floor(p.min[0] / cell); c <= Math.floor(p.max[0] / cell); c++) out.push(c); return out; };
    function remove(key) {
      for (const p of entries.get(key) || []) for (const c of cellsOf(p)) grid.get(c)?.delete(p);
      entries.delete(key);
    }
    function add(key, pieces) {
      remove(key);
      const list = (pieces || []).filter(p => p && p.planes);
      entries.set(key, list);
      for (const p of list) { p.key = key; for (const c of cellsOf(p)) { if (!grid.has(c)) grid.set(c, new Set()); grid.get(c).add(p); } }
    }
    function near(x0, x1) {
      const out = new Set();
      for (let c = Math.floor(Math.min(x0, x1) / cell); c <= Math.floor(Math.max(x0, x1) / cell); c++) for (const p of grid.get(c) || []) out.add(p);
      return out;
    }
    // z for a piece: its own span if the query is within `depth` of it, else null (not near enough).
    const zFor = (p, z, depth) => (z < p.min[2] - depth || z > p.max[2] + depth) ? null : Math.max(p.min[2], Math.min(p.max[2], z));

    function floorAt(x, z, y, maxStep = 0.5, depth = 0.15) {
      let best = null;
      const reach = y + maxStep;
      if (terrain) {
        const ty = terrain(x, z);
        if (Number.isFinite(ty) && ty <= reach + 1e-9) best = { y: ty, source: 'terrain', key: null, piece: null };
      }
      for (const p of near(x, x)) {
        if (x < p.min[0] - EPS || x > p.max[0] + EPS || p.min[1] > reach) continue;
        const zz = zFor(p, z, depth);
        if (zz == null) continue;
        const s = span(p, x, zz);
        if (!s || !s.top || s.top.ny < WALKABLE || s.hi > reach + 1e-9) continue;
        if (!best || s.hi > best.y) best = { y: s.hi, source: 'piece', key: p.key, piece: p };
      }
      return best;
    }
    function ceilingAt(x, z, y, depth = 0.15) {
      let low = Infinity;
      for (const p of near(x, x)) {
        if (x < p.min[0] - EPS || x > p.max[0] + EPS || p.max[1] < y) continue;
        const zz = zFor(p, z, depth);
        if (zz == null) continue;
        const s = span(p, x, zz);
        if (s && s.lo > y - 1e-9 && s.lo < low) low = s.lo;
      }
      return low;
    }
    function blocked(x0, x1, z, feetY, body = {}) {
      const r = body.radius ?? 0.25, h = body.height ?? 1.7, clear = body.clearance ?? 0.12, depth = body.depth ?? 0.15;
      const dir = Math.sign(x1 - x0);
      if (!dir) return { x: x0, hit: null };
      const ya = feetY + clear, yb = feetY + h;
      let x = x1, hit = null;
      for (const p of near(x0 - r, x1 + r)) {
        if (p.max[1] < ya || p.min[1] > yb) continue;
        const zz = zFor(p, z, depth);
        if (zz == null) continue;
        const sl = sliceX(p, zz, Math.max(ya, p.min[1]), Math.min(yb, p.max[1]));
        if (!sl) continue;
        const A = sl[0] - r, B = sl[1] + r;
        if (dir > 0) {
          const crosses = x0 <= A + 0.025 && x > A, deeper = x0 > A && x0 < B && x0 < (A + B) / 2;
          if (crosses || deeper) { const stop = Math.max(x0, Math.min(x, A)); if (stop < x) { x = stop; hit = p; } }
        } else {
          const crosses = x0 >= B - 0.025 && x < B, deeper = x0 > A && x0 < B && x0 > (A + B) / 2;
          if (crosses || deeper) { const stop = Math.min(x0, Math.max(x, B)); if (stop > x) { x = stop; hit = p; } }
        }
      }
      return { x, hit };
    }
    function move(x0, x1, z, y, body = {}, maxStep = 0.5) {
      const depth = body.depth ?? 0.15;
      // Feet are raised to the floor under the new spot and under her leading edge, so a ramp or stair she can
      // step onto is not taken for a wall.
      const r0 = body.radius ?? 0.25, lead = x1 + Math.sign(x1 - x0) * r0;
      let feet = y;
      for (const px of [x1, lead]) { const f = floorAt(px, z, y, maxStep, depth); if (f && f.y > feet) feet = f.y; }
      const r = blocked(x0, x1, z, feet, body);
      const here = floorAt(r.x, z, y, maxStep, depth);
      return { x: r.x, y: here ? here.y : y, supported: !!here, source: here?.source || null, hit: r.hit };
    }
    return { add, remove, has: key => entries.has(key), setTerrain: fn => { terrain = typeof fn === 'function' ? fn : null; },
      floorAt, ceilingAt, blocked, move, pieces: () => [...entries.values()].flat(), count: () => [...entries.values()].reduce((n, l) => n + l.length, 0) };
  }

  root.SideScrollCollision3D = Object.freeze({ hull, box, transform, extrude, edges, span, sliceX, createWorld, MAX_SLOPE_DEG });
  if (typeof module !== 'undefined' && module.exports) module.exports = root.SideScrollCollision3D;
})();
