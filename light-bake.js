/* SideScroll — light baker (window.SideScrollLightBake). Pure maths, no drawing and no storage, so it runs in node too.
 *
 * Bakes the lights of one object (lights3d.js setups) into a light map laid out by a model's second UV set (TEXCOORD_1):
 * every texel of the map is a point on the surface; rays towards each light (jittered over its softness) and over the
 * hemisphere (ambient occlusion) are cast against all of the object's triangles with a small bounding-volume tree.
 *
 *   bake({receivers, occluders, setup, size, shadowSamples, aoSamples, aoRadius, aoStrength, aoColour [r,g,b], giSamples, giStrength, parts {direct, ambient, ao, gi}, smooth (0–1), onProgress}) → Promise<{light, size, covered}>
 *     receivers: [{positions, normals, uvs2, indices, matrix}]  the mesh(es) sharing one light map (matrix = mesh → object space)
 *     occluders: [{positions, indices, matrix}]                 everything that blocks light (receivers included)
 *     light: Float32Array size×size×3, row 0 = the top of the picture (v' = 1; models3d.js stores v flipped, textures load flipped)
 *   toPixels(light, size, exposure) → Uint8ClampedArray RGBA: the map holds the light ÷ 2 × exposure (0.5 = leaves a surface unchanged).
 * Same lighting as Light Lab's preview: ambient (× occlusion) + sun × N·L + point lights × falloff² × N·L, each × its shadow.
 */
(() => {
  'use strict';
  const root = typeof window !== 'undefined' ? window : globalThis;
  const L3 = root.SideScrollLights3D || (typeof require === 'function' ? require('./lights3d.js') && root.SideScrollLights3D : null);

  function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  // ---- Triangles in object space, and a bounding-volume tree over them ----------------------------------------------------
  function worldTriangles(meshes) {
    let n = 0;
    for (const m of meshes) n += m.indices.length / 3;
    const tri = new Float32Array(n * 9);
    let o = 0;
    for (const m of meshes) {
      const P = m.positions, I = m.indices, M = m.matrix;
      const at = i => { const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; return M ? [M[0] * x + M[4] * y + M[8] * z + M[12], M[1] * x + M[5] * y + M[9] * z + M[13], M[2] * x + M[6] * y + M[10] * z + M[14]] : [x, y, z]; };
      for (let t = 0; t < I.length; t += 3) for (let k = 0; k < 3; k++) { const p = at(I[t + k]); tri[o++] = p[0]; tri[o++] = p[1]; tri[o++] = p[2]; }
    }
    return tri;
  }
  function buildTree(tri) {
    const n = tri.length / 9, cen = new Float32Array(n * 3), order = new Uint32Array(n);
    for (let i = 0; i < n; i++) { order[i] = i; for (let a = 0; a < 3; a++) cen[i * 3 + a] = (tri[i * 9 + a] + tri[i * 9 + 3 + a] + tri[i * 9 + 6 + a]) / 3; }
    const nodes = []; // {min:[3], max:[3], left, right, start, count}
    const build = (lo, hi) => {
      const node = { min: [1e30, 1e30, 1e30], max: [-1e30, -1e30, -1e30], left: -1, right: -1, start: lo, count: hi - lo };
      for (let k = lo; k < hi; k++) { const t = order[k]; for (let v = 0; v < 3; v++) for (let a = 0; a < 3; a++) { const c = tri[t * 9 + v * 3 + a]; if (c < node.min[a]) node.min[a] = c; if (c > node.max[a]) node.max[a] = c; } }
      const id = nodes.push(node) - 1;
      if (hi - lo <= 4) return id;
      let axis = 0, ext = -1;
      for (let a = 0; a < 3; a++) { const e = node.max[a] - node.min[a]; if (e > ext) { ext = e; axis = a; } }
      const slice = Array.from(order.subarray(lo, hi)).sort((p, q) => cen[p * 3 + axis] - cen[q * 3 + axis]);
      order.set(slice, lo);
      const mid = (lo + hi) >> 1;
      node.left = build(lo, mid); node.right = build(mid, hi); node.count = 0;
      return id;
    };
    if (n) build(0, n);
    // Flatten for fast traversal.
    const N = nodes.length, box = new Float32Array(N * 6), link = new Int32Array(N * 4);
    nodes.forEach((nd, i) => { box.set([...nd.min, ...nd.max], i * 6); link.set([nd.left, nd.right, nd.start, nd.count], i * 4); });
    return { tri, order, box, link, size: N };
  }
  // Is anything between o and o + d·tmax? (d need not be unit; tmax in units of d.) Both faces block.
  const stack = new Int32Array(64);
  function blocked(tree, ox, oy, oz, dx, dy, dz, tmax) {
    if (!tree.size) return false;
    const { tri, order, box, link } = tree;
    const ix = 1 / (dx || 1e-30), iy = 1 / (dy || 1e-30), iz = 1 / (dz || 1e-30);
    let sp = 0; stack[sp++] = 0;
    while (sp) {
      const id = stack[--sp], b = id * 6;
      let t0 = 0, t1 = tmax;
      let a = (box[b] - ox) * ix, c = (box[b + 3] - ox) * ix; if (a > c) { const s = a; a = c; c = s; } if (a > t0) t0 = a; if (c < t1) t1 = c; if (t0 > t1) continue;
      a = (box[b + 1] - oy) * iy; c = (box[b + 4] - oy) * iy; if (a > c) { const s = a; a = c; c = s; } if (a > t0) t0 = a; if (c < t1) t1 = c; if (t0 > t1) continue;
      a = (box[b + 2] - oz) * iz; c = (box[b + 5] - oz) * iz; if (a > c) { const s = a; a = c; c = s; } if (a > t0) t0 = a; if (c < t1) t1 = c; if (t0 > t1) continue;
      const l = id * 4, count = link[l + 3];
      if (count) {
        for (let k = link[l + 2], e = k + count; k < e; k++) {
          const o = order[k] * 9;
          const e1x = tri[o + 3] - tri[o], e1y = tri[o + 4] - tri[o + 1], e1z = tri[o + 5] - tri[o + 2];
          const e2x = tri[o + 6] - tri[o], e2y = tri[o + 7] - tri[o + 1], e2z = tri[o + 8] - tri[o + 2];
          const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x;
          const det = e1x * px + e1y * py + e1z * pz;
          if (det > -1e-12 && det < 1e-12) continue;
          const inv = 1 / det, tx = ox - tri[o], ty = oy - tri[o + 1], tz = oz - tri[o + 2];
          const u = (tx * px + ty * py + tz * pz) * inv; if (u < 0 || u > 1) continue;
          const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
          const v = (dx * qx + dy * qy + dz * qz) * inv; if (v < 0 || u + v > 1) continue;
          const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
          if (t > 1e-6 && t < tmax) return true;
        }
      } else { stack[sp++] = link[l]; stack[sp++] = link[l + 1]; }
    }
    return false;
  }

  // ---- Surface points: rasterise the receivers' triangles in UV2 space --------------------------------------------------------
  function surfacePoints(receivers, size) {
    const N = size * size, pos = new Float32Array(N * 3), nor = new Float32Array(N * 3), mask = new Uint8Array(N);
    for (const m of receivers) {
      const P = m.positions, Nn = m.normals, U = m.uvs2, I = m.indices, M = m.matrix;
      const world = i => { const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; return M ? [M[0] * x + M[4] * y + M[8] * z + M[12], M[1] * x + M[5] * y + M[9] * z + M[13], M[2] * x + M[6] * y + M[10] * z + M[14]] : [x, y, z]; };
      const wnorm = i => { const x = Nn[i * 3], y = Nn[i * 3 + 1], z = Nn[i * 3 + 2]; const v = M ? [M[0] * x + M[4] * y + M[8] * z, M[1] * x + M[5] * y + M[9] * z, M[2] * x + M[6] * y + M[10] * z] : [x, y, z]; const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
      for (let t = 0; t < I.length; t += 3) {
        const a = I[t], b = I[t + 1], c = I[t + 2];
        // Texel space: x = u·size, y = (1 − v')·size (row 0 = top).
        const ax = U[a * 2] * size, ay = (1 - U[a * 2 + 1]) * size, bx = U[b * 2] * size, by = (1 - U[b * 2 + 1]) * size, cx = U[c * 2] * size, cy = (1 - U[c * 2 + 1]) * size;
        const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
        if (Math.abs(area) < 1e-9) continue;
        const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx) - 0.5)), x1 = Math.min(size - 1, Math.ceil(Math.max(ax, bx, cx) + 0.5));
        const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy) - 0.5)), y1 = Math.min(size - 1, Math.ceil(Math.max(ay, by, cy) + 0.5));
        const pa = world(a), pb = world(b), pc = world(c), na = wnorm(a), nb = wnorm(b), nc = wnorm(c);
        const eps = -0.02; // a texel whose centre is just outside still counts, so edges are not left with gaps
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
          const px = x + 0.5, py = y + 0.5;
          const w1 = ((px - ax) * (cy - ay) - (cx - ax) * (py - ay)) / area, w2 = ((bx - ax) * (py - ay) - (px - ax) * (by - ay)) / area, w0 = 1 - w1 - w2;
          if (w0 < eps || w1 < eps || w2 < eps) continue;
          const o = y * size + x;
          if (mask[o]) continue;
          mask[o] = 1;
          for (let k = 0; k < 3; k++) { pos[o * 3 + k] = pa[k] * w0 + pb[k] * w1 + pc[k] * w2; nor[o * 3 + k] = na[k] * w0 + nb[k] * w1 + nc[k] * w2; }
          const l = Math.hypot(nor[o * 3], nor[o * 3 + 1], nor[o * 3 + 2]) || 1; nor[o * 3] /= l; nor[o * 3 + 1] /= l; nor[o * 3 + 2] /= l;
        }
      }
    }
    return { pos, nor, mask };
  }

  // ---- The bake ---------------------------------------------------------------------------------------------------------------------
  const tick = () => new Promise(r => setTimeout(r, 0));
  // The nearest surface along a ray: {t, tri} (tri −1 = nothing within tmax). Both faces count.
  function nearest(tree, ox, oy, oz, dx, dy, dz, tmax) {
    let best = tmax, bt = -1, bu = 0, bv = 0;
    if (!tree.size) return { t: tmax, tri: -1, u: 0, v: 0 };
    const { tri, order, box, link } = tree;
    const ix = 1 / (dx || 1e-30), iy = 1 / (dy || 1e-30), iz = 1 / (dz || 1e-30);
    let sp = 0; stack[sp++] = 0;
    while (sp) {
      const id = stack[--sp], b = id * 6;
      let t0 = 0, t1 = best;
      let a = (box[b] - ox) * ix, c = (box[b + 3] - ox) * ix; if (a > c) { const s = a; a = c; c = s; } if (a > t0) t0 = a; if (c < t1) t1 = c; if (t0 > t1) continue;
      a = (box[b + 1] - oy) * iy; c = (box[b + 4] - oy) * iy; if (a > c) { const s = a; a = c; c = s; } if (a > t0) t0 = a; if (c < t1) t1 = c; if (t0 > t1) continue;
      a = (box[b + 2] - oz) * iz; c = (box[b + 5] - oz) * iz; if (a > c) { const s = a; a = c; c = s; } if (a > t0) t0 = a; if (c < t1) t1 = c; if (t0 > t1) continue;
      const l = id * 4, count = link[l + 3];
      if (count) {
        for (let k = link[l + 2], e = k + count; k < e; k++) {
          const tr = order[k], o = tr * 9;
          const e1x = tri[o + 3] - tri[o], e1y = tri[o + 4] - tri[o + 1], e1z = tri[o + 5] - tri[o + 2];
          const e2x = tri[o + 6] - tri[o], e2y = tri[o + 7] - tri[o + 1], e2z = tri[o + 8] - tri[o + 2];
          const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x;
          const det = e1x * px + e1y * py + e1z * pz;
          if (det > -1e-12 && det < 1e-12) continue;
          const inv = 1 / det, tx = ox - tri[o], ty = oy - tri[o + 1], tz = oz - tri[o + 2];
          const u = (tx * px + ty * py + tz * pz) * inv; if (u < 0 || u > 1) continue;
          const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
          const v = (dx * qx + dy * qy + dz * qz) * inv; if (v < 0 || u + v > 1) continue;
          const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
          if (t > 1e-6 && t < best) { best = t; bt = tr; bu = u; bv = v; }
        }
      } else { stack[sp++] = link[l]; stack[sp++] = link[l + 1]; }
    }
    return { t: best, tri: bt, u: bu, v: bv };
  }

  // What the bake is made of; each part can be left out (o.parts), so the author chooses.
  const ALL_PARTS = { direct: true, ambient: true, ao: true, gi: true };
  async function bake(o) {
    const size = Math.max(8, Math.min(1024, o.size | 0 || 256));
    const parts = { ...ALL_PARTS, ...(o.parts || {}) };
    const setup = L3.cleanSetup(o.setup), shadowSamples = Math.max(1, o.shadowSamples | 0 || 8), aoSamples = Math.max(0, o.aoSamples == null ? 16 : o.aoSamples | 0);
    const giSamples = Math.max(0, o.giSamples == null ? 24 : o.giSamples | 0), giStrength = o.giStrength == null ? 1 : Math.max(0, Math.min(3, o.giStrength));
    const aoStrength = o.aoStrength == null ? 1 : Math.max(0, Math.min(1, o.aoStrength));
    const aoColour = o.aoColour || [0, 0, 0]; // what occluded ambient turns towards (0–1 each; black = plain darkening)
    const tri = worldTriangles(o.occluders), tree = buildTree(tri);
    // Which occluder each triangle belongs to (its colour is what bounced light picks up).
    const owner = new Uint32Array(tri.length / 9);
    { let k = 0; o.occluders.forEach((m, mi) => { for (let t = 0; t < m.indices.length / 3; t++) owner[k++] = mi; }); }
    const first = []; { let k = 0; o.occluders.forEach(m => { first.push(k); k += m.indices.length / 3; }); }
    // Colour of the surface at a hit: its flat colour × its picture (sampled by uv) × vertex colours, where it has them.
    const albedoAt = (ti, bu, bv) => {
      const m = o.occluders[owner[ti]], base = m?.albedo || [0.7, 0.7, 0.7];
      if (!m || !(m.tex || m.colours)) return base;
      const lt = ti - first[owner[ti]], i0 = m.indices[lt * 3], i1 = m.indices[lt * 3 + 1], i2 = m.indices[lt * 3 + 2], w0 = 1 - bu - bv;
      let r = base[0], g = base[1], b = base[2];
      if (m.tex && m.uvs) {
        const T = m.tex; let u = w0 * m.uvs[i0 * 2] + bu * m.uvs[i1 * 2] + bv * m.uvs[i2 * 2], v = w0 * m.uvs[i0 * 2 + 1] + bu * m.uvs[i1 * 2 + 1] + bv * m.uvs[i2 * 2 + 1];
        u -= Math.floor(u); v -= Math.floor(v);
        const x = Math.min(T.w - 1, Math.floor(u * T.w)), y = Math.min(T.h - 1, Math.floor((1 - v) * T.h)), k = (y * T.w + x) * 4;
        r *= T.data[k] / 255; g *= T.data[k + 1] / 255; b *= T.data[k + 2] / 255;
      }
      if (m.colours) { const c = m.colours, n = m.colourSize || 4; r *= w0 * c[i0 * n] + bu * c[i1 * n] + bv * c[i2 * n]; g *= w0 * c[i0 * n + 1] + bu * c[i1 * n + 1] + bv * c[i2 * n + 1]; b *= w0 * c[i0 * n + 2] + bu * c[i1 * n + 2] + bv * c[i2 * n + 2]; }
      return [Math.min(0.95, r), Math.min(0.95, g), Math.min(0.95, b)];
    };
    const sp = surfacePoints(o.receivers, size);
    // Scale of the object for ray offsets and the default occlusion reach.
    let lo = [1e30, 1e30, 1e30], hi = [-1e30, -1e30, -1e30];
    for (let i = 0; i < tri.length; i += 3) for (let a = 0; a < 3; a++) { if (tri[i + a] < lo[a]) lo[a] = tri[i + a]; if (tri[i + a] > hi[a]) hi[a] = tri[i + a]; }
    const diag = tri.length ? Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) : 1;
    const bias = diag * 0.002, aoRadius = o.aoRadius > 0 ? o.aoRadius : diag * 0.5;
    const castShadows = setup.shadows !== false;
    const ambient = L3.uniforms({ ...setup, lights: [] }).ambient;
    const ambStrength = setup.ambient.strength;
    const lights = setup.lights.map(l => l.type === 'sun'
      ? { sun: true, dir: L3.sunDirection(l), col: L3.lightColour(l), soft: l.soft }
      : { sun: false, pos: [l.x, l.y, l.z], radius: l.radius, col: L3.lightColour(l), soft: l.soft });
    const out = new Float32Array(size * size * 3), rand = rng(o.seed || 12345);
    // Light arriving from the sun and point lights at a point p facing n (rays start at q = p + a little along n), n samples per light.
    const direct = (px, py, pz, nx, ny, nz, qx0, qy0, qz0, n, acc) => {
      for (const l of lights) {
        let sum = 0, fall = 1, any = false;
        const reps = castShadows ? n : 1;
        for (let s = 0; s < reps; s++) {
          let dx, dy, dz, tmax;
          if (l.sun) {
            // Jitter the direction within a cone (softness 1 ≈ 0.12 rad).
            const j = l.soft * 0.12, a1 = (rand() * 2 - 1) * j, a2 = (rand() * 2 - 1) * j;
            const d = l.dir; let ux, uy, uz; if (Math.abs(d[1]) < 0.9) { ux = d[2]; uy = 0; uz = -d[0]; } else { ux = 1; uy = 0; uz = 0; }
            const ul = Math.hypot(ux, uy, uz) || 1; ux /= ul; uy /= ul; uz /= ul;
            const vx = d[1] * uz - d[2] * uy, vy = d[2] * ux - d[0] * uz, vz = d[0] * uy - d[1] * ux;
            dx = d[0] + ux * a1 + vx * a2; dy = d[1] + uy * a1 + vy * a2; dz = d[2] + uz * a1 + vz * a2; tmax = 1e9;
          } else {
            const j = l.soft * 0.3; // softness 1 = a 0.3 m wide light
            const qx = l.pos[0] + (rand() * 2 - 1) * j, qy = l.pos[1] + (rand() * 2 - 1) * j, qz = l.pos[2] + (rand() * 2 - 1) * j;
            dx = qx - qx0; dy = qy - qy0; dz = qz - qz0; tmax = 1;
          }
          const dl = Math.hypot(dx, dy, dz) || 1, ln = (nx * dx + ny * dy + nz * dz) / dl;
          if (!l.sun) { const dist = Math.hypot(l.pos[0] - px, l.pos[1] - py, l.pos[2] - pz); fall = Math.max(0, 1 - dist / l.radius); fall *= fall; }
          if (ln <= 0 || fall <= 0) continue;
          any = true;
          if (castShadows && blocked(tree, qx0, qy0, qz0, dx, dy, dz, tmax)) continue;
          sum += ln * fall;
        }
        if (!any) continue;
        const k = sum / reps;
        acc[0] += l.col[0] * k; acc[1] += l.col[1] * k; acc[2] += l.col[2] * k;
      }
    };
    const hitL = [0, 0, 0];
    const N = size * size; let done = 0, last = Date.now();
    for (let i = 0; i < N; i++) {
      if (!sp.mask[i]) continue;
      const px = sp.pos[i * 3], py = sp.pos[i * 3 + 1], pz = sp.pos[i * 3 + 2], nx = sp.nor[i * 3], ny = sp.nor[i * 3 + 1], nz = sp.nor[i * 3 + 2];
      const ox = px + nx * bias, oy = py + ny * bias, oz = pz + nz * bias;
      // Tangent frame for jittering and the hemisphere.
      let tx, ty, tz; if (Math.abs(nx) < 0.9) { tx = 0; ty = nz; tz = -ny; } else { tx = -nz; ty = 0; tz = nx; }
      let tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
      const bx = ny * tz - nz * ty, by = nz * tx - nx * tz, bz = nx * ty - ny * tx;
      const hemi = () => { const u1 = rand(), u2 = rand(), rr = Math.sqrt(u1), ph = 2 * Math.PI * u2, lx = rr * Math.cos(ph), ly = rr * Math.sin(ph), lz = Math.sqrt(Math.max(0, 1 - u1)); return [tx * lx + bx * ly + nx * lz, ty * lx + by * ly + ny * lz, tz * lx + bz * ly + nz * lz]; };
      let r = 0, g = 0, b = 0;
      // Ambient fill; occlusion pulls it towards the occlusion colour (black = just darker).
      if (parts.ambient || parts.ao) {
        let occ = 0;
        if (parts.ao && aoSamples) {
          for (let s = 0; s < aoSamples; s++) { const d = hemi(); if (blocked(tree, ox, oy, oz, d[0], d[1], d[2], aoRadius)) occ++; }
          occ = occ / aoSamples * aoStrength;
        }
        if (parts.ambient) { r += ambient[0] * (1 - occ) + aoColour[0] * ambStrength * occ; g += ambient[1] * (1 - occ) + aoColour[1] * ambStrength * occ; b += ambient[2] * (1 - occ) + aoColour[2] * ambStrength * occ; }
        else if (occ > 0) { r += aoColour[0] * ambStrength * occ; g += aoColour[1] * ambStrength * occ; b += aoColour[2] * ambStrength * occ; }
      }
      // Direct light.
      if (parts.direct) { const acc = [0, 0, 0]; direct(px, py, pz, nx, ny, nz, ox, oy, oz, shadowSamples, acc); r += acc[0]; g += acc[1]; b += acc[2]; }
      // One bounce of colour: rays out over the hemisphere pick up the light on what they hit, tinted by its colour.
      if (parts.gi && giSamples && giStrength > 0) {
        let gr = 0, gg = 0, gb = 0;
        for (let s = 0; s < giSamples; s++) {
          const d = hemi(), h = nearest(tree, ox, oy, oz, d[0], d[1], d[2], diag * 2);
          if (h.tri < 0) continue;
          const q = h.tri * 9, e1x = tri[q + 3] - tri[q], e1y = tri[q + 4] - tri[q + 1], e1z = tri[q + 5] - tri[q + 2], e2x = tri[q + 6] - tri[q], e2y = tri[q + 7] - tri[q + 1], e2z = tri[q + 8] - tri[q + 2];
          let fx = e1y * e2z - e1z * e2y, fy = e1z * e2x - e1x * e2z, fz = e1x * e2y - e1y * e2x; const fl = Math.hypot(fx, fy, fz) || 1; fx /= fl; fy /= fl; fz /= fl;
          if (fx * d[0] + fy * d[1] + fz * d[2] > 0) { fx = -fx; fy = -fy; fz = -fz; }
          const hx = ox + d[0] * h.t, hy = oy + d[1] * h.t, hz = oz + d[2] * h.t;
          hitL[0] = 0; hitL[1] = 0; hitL[2] = 0; // only real lights bounce: the flat ambient fill is not light from anywhere
          direct(hx, hy, hz, fx, fy, fz, hx + fx * bias, hy + fy * bias, hz + fz * bias, 1, hitL);
          const al = albedoAt(h.tri, h.u, h.v);
          gr += al[0] * hitL[0]; gg += al[1] * hitL[1]; gb += al[2] * hitL[2];
        }
        r += gr / giSamples * giStrength; g += gg / giSamples * giStrength; b += gb / giSamples * giStrength;
      }
      out[i * 3] = r; out[i * 3 + 1] = g; out[i * 3 + 2] = b;
      done++;
      if ((done & 255) === 0 && Date.now() - last > 40) { o.onProgress?.(i / N); await tick(); last = Date.now(); if (o.cancelled?.()) return null; }
    }
    if (o.smooth > 0) smooth(out, size, sp, o.smooth);
    // Pad past the edges of the islands so filtering never reads an empty texel.
    const have = Uint8Array.from(sp.mask);
    for (let pass = 0; pass < 6; pass++) {
      const add = [];
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const i = y * size + x; if (have[i]) continue;
        let sr = 0, sg = 0, sb = 0, c = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= size || yy >= size) continue;
          const j = yy * size + xx; if (have[j]) { sr += out[j * 3]; sg += out[j * 3 + 1]; sb += out[j * 3 + 2]; c++; }
        }
        if (c) add.push([i, sr / c, sg / c, sb / c]);
      }
      if (!add.length) break;
      for (const [i, r, g, b] of add) { out[i * 3] = r; out[i * 3 + 1] = g; out[i * 3 + 2] = b; have[i] = 1; }
    }
    // Anything still empty (a map with nothing on it) is left as plain light (1 = unchanged).
    let covered = 0;
    for (let i = 0; i < N; i++) { if (sp.mask[i]) covered++; if (!have[i]) { out[i * 3] = out[i * 3 + 1] = out[i * 3 + 2] = 1; } }
    o.onProgress?.(1);
    return { light: out, size, covered };
  }
  // Edge-preserving smoothing over covered texels: neighbours count when they face the same way and have a similar light,
  // so noise melts away while shadow edges and creases stay. amount 0–1 → a 1–3 texel reach, two passes.
  function smooth(light, size, sp, amount) {
    const reach = Math.max(1, Math.round(amount * 3)), sig = reach * 0.6 + 0.2;
    let src = light, dst = new Float32Array(light.length);
    for (let pass = 0; pass < 2; pass++) {
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const i = y * size + x;
        if (!sp.mask[i]) { continue; }
        const lum = (src[i * 3] + src[i * 3 + 1] + src[i * 3 + 2]) / 3, range = 0.18 * Math.max(0.15, lum) + 0.03;
        let r = 0, g = 0, b = 0, ws = 0;
        for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) {
          const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= size || yy >= size) continue;
          const j = yy * size + xx; if (!sp.mask[j]) continue;
          if (sp.nor[i * 3] * sp.nor[j * 3] + sp.nor[i * 3 + 1] * sp.nor[j * 3 + 1] + sp.nor[i * 3 + 2] * sp.nor[j * 3 + 2] < 0.8) continue;
          const l2 = (src[j * 3] + src[j * 3 + 1] + src[j * 3 + 2]) / 3, dl = l2 - lum;
          const w = Math.exp(-(dx * dx + dy * dy) / (2 * sig * sig)) * Math.exp(-(dl * dl) / (2 * range * range));
          r += src[j * 3] * w; g += src[j * 3 + 1] * w; b += src[j * 3 + 2] * w; ws += w;
        }
        dst[i * 3] = r / ws; dst[i * 3 + 1] = g / ws; dst[i * 3 + 2] = b / ws;
      }
      const t = src; src = dst; dst = t === light ? new Float32Array(light.length) : t;
    }
    // After two passes `src` holds the result.
    if (src !== light) for (let i = 0; i < size * size; i++) if (sp.mask[i]) { light[i * 3] = src[i * 3]; light[i * 3 + 1] = src[i * 3 + 1]; light[i * 3 + 2] = src[i * 3 + 2]; }
  }
  function toPixels(light, size, exposure = 1) {
    const px = new Uint8ClampedArray(size * size * 4);
    for (let i = 0; i < size * size; i++) { for (let k = 0; k < 3; k++) px[i * 4 + k] = Math.round(Math.min(1, Math.max(0, light[i * 3 + k] * exposure / 2)) * 255); px[i * 4 + 3] = 255; }
    return px;
  }
  // Average light over the covered part, so the author can see how bright a map is (and pick an exposure).
  function brightness(light, size) { let s = 0, n = 0; for (let i = 0; i < size * size; i++) { const v = (light[i * 3] + light[i * 3 + 1] + light[i * 3 + 2]) / 3; if (v !== 1) { s += v; n++; } } return n ? s / n : 1; }

  root.SideScrollLightBake = Object.freeze({ smooth, nearest, bake, toPixels, brightness, worldTriangles, buildTree, blocked, surfacePoints });
})();
