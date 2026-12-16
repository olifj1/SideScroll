/* collision-decompose.js — a collision model's meshes as convex solids (pure; Node + browser).
 * window.SideScrollCollisionDecompose.pieces(points [[x,y,z]…], indices [i,i,i…], {cell}) → [[[x,y,z]…]…]
 * (each piece = the corner points of one convex solid, ≤ 26 points).
 * A mesh is split into connected solids (vertices at the same spot are one). A solid that is convex (every corner behind every
 * face plane) stays one piece; a solid that is not (a wall with a doorway, a floor with a stair hole) is rebuilt as boxes:
 * a ray along z through each cell of an x–y grid gives exact z intervals, equal neighbouring columns are merged into boxes.
 * Needs closed solids (open meshes are kept as their hull). */
(function (root) {
  'use strict';
  const MAX_PIECES = 400;
  function components(P, I) {
    const n = P.length, key = new Map(), rep = new Int32Array(n);
    for (let i = 0; i < n; i++) { const k = Math.round(P[i][0] * 1000) + ',' + Math.round(P[i][1] * 1000) + ',' + Math.round(P[i][2] * 1000); if (!key.has(k)) key.set(k, i); rep[i] = key.get(k); }
    const up = new Int32Array(n); for (let i = 0; i < n; i++) up[i] = i;
    const find = a => { while (up[a] !== a) { up[a] = up[up[a]]; a = up[a]; } return a; };
    for (let t = 0; t + 2 < I.length; t += 3) for (const q of [1, 2]) { const a = find(rep[I[t]]), b = find(rep[I[t + q]]); if (a !== b) up[a] = b; }
    const by = new Map();
    for (let t = 0; t + 2 < I.length; t += 3) { const r = find(rep[I[t]]); (by.get(r) || by.set(r, []).get(r)).push(I[t], I[t + 1], I[t + 2]); }
    return [...by.values()];
  }
  function isConvex(P, T) {
    const used = new Set(T);
    let anyPos = false, anyNeg = false;
    for (let t = 0; t + 2 < T.length; t += 3) {
      const a = P[T[t]], b = P[T[t + 1]], c = P[T[t + 2]];
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      let nx = u[1] * v[2] - u[2] * v[1], ny = u[2] * v[0] - u[0] * v[2], nz = u[0] * v[1] - u[1] * v[0];
      const len = Math.hypot(nx, ny, nz); if (len < 1e-9) continue;
      nx /= len; ny /= len; nz /= len;
      const d = nx * a[0] + ny * a[1] + nz * a[2];
      for (const i of used) { const s = nx * P[i][0] + ny * P[i][1] + nz * P[i][2] - d; if (s > 0.004) anyPos = true; else if (s < -0.004) anyNeg = true; }
      if (anyPos && anyNeg) return false;
    }
    return !(anyPos && anyNeg);
  }
  const boxPoints = (x0, y0, z0, x1, y1, z1) => [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
  // Boxes for one solid by ray casting along z; null when it would take too many (the caller tries a coarser cell).
  function boxes(P, T, cell) {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const i of new Set(T)) { x0 = Math.min(x0, P[i][0]); x1 = Math.max(x1, P[i][0]); y0 = Math.min(y0, P[i][1]); y1 = Math.max(y1, P[i][1]); }
    const nx = Math.max(1, Math.ceil((x1 - x0) / cell)), ny = Math.max(1, Math.ceil((y1 - y0) / cell));
    if (nx * ny > 4e6) return null;
    const hits = new Array(nx * ny);
    const ox = 1.3e-5, oy = 2.9e-5; // keeps cell centres off shared edges
    for (let t = 0; t + 2 < T.length; t += 3) {
      const a = P[T[t]], b = P[T[t + 1]], c = P[T[t + 2]];
      const den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
      if (Math.abs(den) < 1e-12) continue;
      const i0 = Math.max(0, Math.floor((Math.min(a[0], b[0], c[0]) - x0) / cell)), i1 = Math.min(nx - 1, Math.floor((Math.max(a[0], b[0], c[0]) - x0) / cell));
      const j0 = Math.max(0, Math.floor((Math.min(a[1], b[1], c[1]) - y0) / cell)), j1 = Math.min(ny - 1, Math.floor((Math.max(a[1], b[1], c[1]) - y0) / cell));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const px = x0 + (i + 0.5) * cell + ox, py = y0 + (j + 0.5) * cell + oy;
        const l1 = ((b[1] - c[1]) * (px - c[0]) + (c[0] - b[0]) * (py - c[1])) / den;
        const l2 = ((c[1] - a[1]) * (px - c[0]) + (a[0] - c[0]) * (py - c[1])) / den;
        const l3 = 1 - l1 - l2;
        if (l1 < 0 || l2 < 0 || l3 < 0) continue;
        (hits[j * nx + i] || (hits[j * nx + i] = [])).push(l1 * a[2] + l2 * b[2] + l3 * c[2]);
      }
    }
    const keyOf = new Array(nx * ny).fill(null);
    for (let k = 0; k < nx * ny; k++) {
      const h = hits[k]; if (!h || h.length < 2 || h.length % 2) continue;
      h.sort((p, q) => p - q);
      keyOf[k] = h.map(z => Math.round(z * 1000)).join(',');
    }
    // runs along x in each row, then rows of equal runs stacked in y
    const out = [], open = new Map();
    for (let j = 0; j <= ny; j++) {
      const row = new Map();
      if (j < ny) for (let i = 0; i < nx;) {
        const k = keyOf[j * nx + i]; if (!k) { i++; continue; }
        let e = i + 1; while (e < nx && keyOf[j * nx + e] === k) e++;
        row.set(i + ':' + e + ':' + k, { i, e, k, j0: j }); i = e;
      }
      for (const [id, r] of open) if (!row.has(id)) {
        open.delete(id);
        const z = r.k.split(',').map(v => v / 1000);
        for (let q = 0; q + 1 < z.length; q += 2) { if (z[q + 1] - z[q] < 0.002) continue; out.push(boxPoints(x0 + r.i * cell, y0 + r.j0 * cell, z[q], x0 + r.e * cell, y0 + j * cell, z[q + 1])); }
        if (out.length > MAX_PIECES) return null;
      }
      for (const [id, r] of row) if (open.has(id)) row.set(id, open.get(id)); else open.set(id, r);
    }
    return out;
  }
  function pieces(P, I, opts = {}) {
    const out = [];
    for (const T of components(P, I)) {
      if (isConvex(P, T)) { out.push([...new Set(T)].map(i => P[i])); continue; }
      let b = null;
      for (const cell of [opts.cell || 0.05, 0.1, 0.2, 0.4]) { b = boxes(P, T, cell); if (b && b.length) break; b = null; }
      if (b) b.forEach(x => out.push(x)); else out.push([...new Set(T)].map(i => P[i]));
      if (out.length > MAX_PIECES) break;
    }
    return out;
  }
  root.SideScrollCollisionDecompose = Object.freeze({ pieces, components, isConvex });
  if (typeof module !== 'undefined' && module.exports) module.exports = root.SideScrollCollisionDecompose;
})(typeof window !== 'undefined' ? window : globalThis);
