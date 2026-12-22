/* SideScroll 3D bodies (docs/CHARACTER_3D_OPTION.md): the pure part — shapes, the 3D skeleton and posing.
 * window.SideScrollShapes3D. No WebGL here (shapes3d-gl.js draws); runs in Node for tools/test_shapes3d.js.
 *
 * A 3D body is a drawing method of a two-legged character, beside Parts and Mesh: the character keeps its rig,
 * animations, props, collider and everything else, and its setup holds `body3d` (saved with the setup, so
 * packages, backups and publishing carry it):
 *   {enabled, shoulder, hip (half-widths, rig units), toward (° the body is turned towards the camera), shade (0–1),
 *    parts: [part]}
 *   part = {id 'pt-…', name, bone, shape 'limb'|'ball'|'box'|'cone', mirror (also drawn on the other side),
 *           r1, r2, len (limb / cone), rx, ry, rz, round (ball / box), along (0–1 down the bone),
 *           fx, fy, fz (offset: forward, along, outward; rig units), tx, ty, tz (turn °), colour '#rrggbb',
 *           texture? {kind 'indexeddb', id} | {kind 'bundled', file}, map 'wrap'|'front', mapScale, mapX, mapY}
 *   or a made model (3D PR 4, models3d.js): {…, shape 'model', model {kind 'indexeddb', id 'image-model-…'} |
 *           {kind 'bundled', file '….glb'}, node (index in the .glb), m [16] (the node at rest → bone space, rig units),
 *           size (× on top), colour (tints the model's own colours; white = as made)}
 *
 * Bone ids: '.L' bones are the limbs nearer the camera when the character faces right (z = +shoulder / +hip), '.R'
 * the far ones. Facing right, the side towards the camera is really the character's *right*, so labels (boneLabel)
 * call '.L' bones right and '.R' bones left, and a made model's own left arm goes on '.R' (models3d.js boneFor).
 *
 * Spaces. Character space: X forward (the 2D rig's x), Y up, Z the '.L' side (towards the camera facing right); rig units (×body scale in
 * the game). A joint of the 2D rig (x, y) on a side sits at z = ±shoulder or ±hip. A bone's frame: Y along the
 * bone, Z = character Z, X = Y × Z (forward when the bone points up). Shapes are made with their length up +Y.
 */
(() => {
  'use strict';
  const root = typeof window !== 'undefined' ? window : globalThis;
  const DEG = Math.PI / 180;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const num = (v, d, lo = -Infinity, hi = Infinity) => { const n = Number(v); return Number.isFinite(n) ? clamp(n, lo, hi) : d; };

  // ---- 4×4 matrices (column-major, as WebGL) ----------------------------------------------------
  const M = {
    ident: () => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]),
    mul(a, b) {
      const o = new Float32Array(16);
      for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
        o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
      }
      return o;
    },
    translate: (x, y, z) => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]),
    scale: (x, y, z) => new Float32Array([x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1]),
    rotX(a) { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]); },
    rotY(a) { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]); },
    rotZ(a) { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); },
    // Columns x, y, z axes and the origin.
    basis: (x, y, z, o) => new Float32Array([x[0], x[1], x[2], 0, y[0], y[1], y[2], 0, z[0], z[1], z[2], 0, o[0], o[1], o[2], 1]),
    point: (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]]
  };

  // ---- Shapes: {positions, normals, uvs, indices} (Float32Array / Uint16Array) -------------------
  // A lathe: a profile [{r, y, nr, ny}] (bottom → top) turned round +Y. u goes round (0 and 1 at the back, 0.5 at the front, +X),
  // v up the profile (0 at the bottom). rz / rx squash it into an oval (depth / width ratio).
  function lathe(profile, segs, sx = 1, sz = 1) {
    const P = [], N = [], U = [], I = [];
    const n = profile.length;
    let total = 0; const dist = [0];
    for (let i = 1; i < n; i++) { total += Math.hypot(profile[i].r - profile[i - 1].r, profile[i].y - profile[i - 1].y); dist.push(total); }
    for (let i = 0; i < n; i++) {
      const p = profile[i];
      for (let j = 0; j <= segs; j++) {
        const a = (j / segs) * Math.PI * 2 + Math.PI, c = Math.cos(a), s = Math.sin(a); // u 0 at the back, 0.5 at the front
        P.push(p.r * c * sx, p.y, p.r * s * sz);
        const nx = p.nr * c / sx, ny = p.ny, nz = p.nr * s / sz, l = Math.hypot(nx, ny, nz) || 1;
        N.push(nx / l, ny / l, nz / l);
        U.push(j / segs, total ? dist[i] / total : 0);
      }
    }
    const row = segs + 1;
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < segs; j++) {
      const a = i * row + j, b = a + row;
      I.push(a, a + 1, b, a + 1, b + 1, b);
    }
    return finish(P, N, U, I);
  }
  // A smooth limb from y = 0 (radius r1) to y = len (radius r2), rounded ends.
  function limb(r1, r2, len, flat = 1, segs = 16, rings = 5) {
    const a = Math.asin(clamp((r1 - r2) / Math.max(len, 1e-4), -1, 1)), prof = [];
    for (let k = 0; k <= rings; k++) { const t = -Math.PI / 2 + (a + Math.PI / 2) * (k / rings); prof.push({ r: r1 * Math.cos(t), y: r1 * Math.sin(t), nr: Math.cos(t), ny: Math.sin(t) }); }
    for (let k = 0; k <= rings; k++) { const t = a + (Math.PI / 2 - a) * (k / rings); prof.push({ r: r2 * Math.cos(t), y: len + r2 * Math.sin(t), nr: Math.cos(t), ny: Math.sin(t) }); }
    return lathe(prof, segs, 1, flat);
  }
  // An ellipsoid centred on the origin.
  function ball(rx, ry, rz, segs = 20, rings = 12) {
    const prof = [];
    for (let k = 0; k <= rings; k++) { const t = -Math.PI / 2 + Math.PI * (k / rings); prof.push({ r: Math.cos(t), y: Math.sin(t) * ry, nr: Math.cos(t) * ry, ny: Math.sin(t) }); }
    return lathe(prof, segs, rx, rz);
  }
  // An open cone (skirts, sleeves, hats): radius r1 at y = 0 to r2 at y = len.
  function cone(r1, r2, len, segs = 20) {
    const prof = [{ r: r1, y: 0 }, { r: (r1 + r2) / 2, y: len / 2 }, { r: r2, y: len }];
    const tr = r2 - r1, l = Math.hypot(tr, len) || 1;
    for (const p of prof) { p.nr = len / l; p.ny = -tr / l; }
    return lathe(prof, segs);
  }
  // A box with half sizes rx, ry, rz and rounded edges (round, 0–1 of the smallest half size). Each face is a
  // grid; u, v run across it as seen from outside, so a picture on the front (+X) face reads the right way up.
  function box(rx, ry, rz, round = 0.3, steps = 3) {
    const h = [rx, ry, rz];
    const r = Math.max(0.0005, clamp(round, 0, 1) * Math.min(rx, ry, rz) * 0.999);
    const inner = h.map(v => Math.max(0, v - r));
    // Coordinates along one axis: the rounded edge (even angles), then the flat middle.
    const coords = ax => {
      const hi = inner[ax], out = [];
      for (let k = steps; k >= 1; k--) out.push(-hi - r * Math.tan((Math.PI / 4) * (k / steps)));
      out.push(-hi, hi);
      for (let k = 1; k <= steps; k++) out.push(hi + r * Math.tan((Math.PI / 4) * (k / steps)));
      return out;
    };
    const P = [], N = [], U = [], I = [];
    // For each face: its axis, sign, and the axes that run across (a) and up (b) the face seen from outside.
    const FACES = [[0, 1, 2, 1, -1], [0, -1, 2, 1, 1], [2, 1, 0, 1, 1], [2, -1, 0, 1, -1], [1, 1, 0, 2, 1], [1, -1, 0, 2, -1]];
    for (const [axis, sign, a, b, flip] of FACES) {
      const ca = coords(a), cb = coords(b), base = P.length / 3;
      for (const va of ca) for (const vb of cb) {
        const v = [0, 0, 0]; v[axis] = sign * h[axis]; v[a] = va; v[b] = vb;
        const inn = v.map((x, i) => clamp(x, -inner[i], inner[i]));
        let n = [v[0] - inn[0], v[1] - inn[1], v[2] - inn[2]];
        const l = Math.hypot(n[0], n[1], n[2]);
        if (l < 1e-9) { n = [0, 0, 0]; n[axis] = sign; } else n = n.map(x => x / l);
        P.push(inn[0] + n[0] * r, inn[1] + n[1] * r, inn[2] + n[2] * r); N.push(n[0], n[1], n[2]);
        U.push(clamp((flip * va / h[a]) * 0.5 + 0.5, 0, 1), clamp((vb / h[b]) * 0.5 + 0.5, 0, 1));
      }
      const row = cb.length;
      for (let i = 0; i < ca.length - 1; i++) for (let j = 0; j < row - 1; j++) {
        const q = base + i * row + j;
        I.push(q, q + row, q + 1, q + 1, q + row, q + row + 1);
      }
    }
    return finish(P, N, U, I);
  }
  // Every triangle anticlockwise seen from outside (from its normals' side).
  function finish(P, N, U, I) {
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
      const e1 = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], e2 = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]];
      const f = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      const vn = [N[a] + N[b] + N[c], N[a + 1] + N[b + 1] + N[c + 1], N[a + 2] + N[b + 2] + N[c + 2]];
      if (f[0] * vn[0] + f[1] * vn[1] + f[2] * vn[2] < 0) { const s = I[t + 1]; I[t + 1] = I[t + 2]; I[t + 2] = s; }
    }
    return { positions: new Float32Array(P), normals: new Float32Array(N), uvs: new Float32Array(U), indices: new Uint16Array(I) };
  }

  // ---- The skeleton ------------------------------------------------------------------------------
  // id → [start joint, end joint, side 'C' | 'L' | 'R'] (2D rig joint names; a / b = near / far, chosen per side).
  const BONES = Object.freeze({
    hips: ['pelvis', 'spine', 'C', 'Hips'],
    spine: ['spine', 'chest', 'C', 'Chest'],
    neck: ['chest', 'neck', 'C', 'Neck'],
    head: ['neck', 'headTop', 'C', 'Head'],
    hair: ['hairRoot', 'hairMid', 'C', 'Hair'],
    hairEnd: ['hairMid', 'hairTip', 'C', 'Hair end'],
    'upperArm.L': ['shoulder', '*E', 'L', 'Upper arm'],
    'lowerArm.L': ['*E', '*W', 'L', 'Forearm'],
    'hand.L': ['*W', '*Hand', 'L', 'Hand'],
    'upperLeg.L': ['pelvis', '*K', 'L', 'Thigh'],
    'lowerLeg.L': ['*K', '*Ankle', 'L', 'Shin'],
    'foot.L': ['*Heel', '*Toe', 'L', 'Foot']
  });
  // The right side mirrors the left.
  const ALL_BONES = Object.freeze(Object.fromEntries(Object.entries(BONES).flatMap(([id, b]) =>
    b[2] === 'L' ? [[id, b], [id.replace('.L', '.R'), [b[0], b[1], 'R', b[3]]]] : [[id, b]])));
  const otherSide = bone => /\.L$/.test(bone) ? bone.replace(/\.L$/, '.R') : /\.R$/.test(bone) ? bone.replace(/\.R$/, '.L') : bone;
  // '.L' bones are the character's real right (see the top of this file); labels say the real side.
  const boneLabel = bone => (ALL_BONES[bone] ? ALL_BONES[bone][3] : bone) + (/\.L$/.test(bone) ? ' (right)' : /\.R$/.test(bone) ? ' (left)' : '');

  // ---- Data --------------------------------------------------------------------------------------
  const SHAPES = Object.freeze({ limb: 'Limb (rounded, along the bone)', ball: 'Ball', box: 'Box', cone: 'Cone (open)' });
  const COLOUR = /^#[0-9a-f]{6}$/i;
  const newPartId = () => `pt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  function cleanTexture(t) {
    if (t?.kind === 'indexeddb' && /^image-[a-z0-9-]{4,60}$/.test(String(t.id))) return { kind: 'indexeddb', id: String(t.id) };
    if (t?.kind === 'bundled' && /^[a-z0-9][a-z0-9._-]{0,120}\.png$/i.test(String(t.file))) return { kind: 'bundled', file: String(t.file) };
    return null;
  }
  // A made model (models3d.js): the stored .glb and which node of it.
  function cleanModelRef(r) {
    if (r?.kind === 'indexeddb' && /^image-model-[a-z0-9-]{4,60}$/.test(String(r.id))) return { kind: 'indexeddb', id: String(r.id) };
    if (r?.kind === 'bundled' && /^[a-z0-9][a-z0-9._-]{0,120}\.glb$/i.test(String(r.file))) return { kind: 'bundled', file: String(r.file) };
    return null;
  }
  function cleanPart(p) {
    if (!p || typeof p !== 'object') return null;
    if (p.shape === 'model') {
      const model = cleanModelRef(p.model);
      const m = Array.isArray(p.m) && p.m.length === 16 && p.m.every(Number.isFinite) ? p.m.map(v => Math.round(v * 1e6) / 1e6) : null;
      if (!model || !m) return null;
      const bone = ALL_BONES[p.bone] ? p.bone : 'spine';
      return {
        id: /^pt-[a-z0-9-]{3,40}$/.test(String(p.id)) ? String(p.id) : newPartId(),
        name: String(p.name ?? '').slice(0, 40) || 'Model', bone, shape: 'model', model,
        node: Math.round(num(p.node, 0, 0, 9999)), m, size: num(p.size, 1, 0.05, 20),
        ...(p.fixed ? { fixed: true } : {}), // clothes: keeps its own colours (wardrobe.js)
        ...(p.linear ? { linear: true } : {}), // its vertex colours are linear (as Blender writes them)
        mirror: !!p.mirror && bone !== otherSide(bone),
        fx: num(p.fx, 0, -1, 1), fy: num(p.fy, 0, -1, 1), fz: num(p.fz, 0, -1, 1),
        tx: num(p.tx, 0, -180, 180), ty: num(p.ty, 0, -180, 180), tz: num(p.tz, 0, -180, 180),
        colour: COLOUR.test(String(p.colour)) ? String(p.colour).toLowerCase() : '#ffffff'
      };
    }
    const shape = SHAPES[p.shape] ? p.shape : 'ball';
    const bone = ALL_BONES[p.bone] ? p.bone : 'spine';
    const out = {
      id: /^pt-[a-z0-9-]{3,40}$/.test(String(p.id)) ? String(p.id) : newPartId(),
      name: String(p.name ?? '').slice(0, 40) || SHAPES[shape].split(' ')[0],
      bone, shape, mirror: !!p.mirror && bone !== otherSide(bone),
      along: num(p.along, shape === 'limb' || shape === 'cone' ? 0 : 0.5, -1, 2),
      fx: num(p.fx, 0, -1, 1), fy: num(p.fy, 0, -1, 1), fz: num(p.fz, 0, -1, 1),
      tx: num(p.tx, 0, -180, 180), ty: num(p.ty, 0, -180, 180), tz: num(p.tz, 0, -180, 180),
      colour: COLOUR.test(String(p.colour)) ? String(p.colour).toLowerCase() : '#d8d0c4'
    };
    if (shape === 'limb' || shape === 'cone') Object.assign(out, { r1: num(p.r1, 0.04, 0.002, 1), r2: num(p.r2, 0.035, 0.002, 1), len: num(p.len, 1, 0.05, 4) });
    else Object.assign(out, { rx: num(p.rx, 0.08, 0.002, 1), ry: num(p.ry, 0.08, 0.002, 1), rz: num(p.rz, 0.08, 0.002, 1) });
    if (shape === 'box') out.round = num(p.round, 0.3, 0, 1);
    if (shape === 'limb') out.flat = num(p.flat, 1, 0.2, 3);
    if (p.fixed) out.fixed = true;
    const tex = cleanTexture(p.texture);
    if (tex) {
      out.texture = tex;
      out.map = p.map === 'front' ? 'front' : 'wrap';
      out.mapScale = num(p.mapScale, 1, 0.1, 10);
      out.mapX = num(p.mapX, 0, -1, 1);
      out.mapY = num(p.mapY, 0, -1, 1);
    }
    return out;
  }
  function clean(body) {
    if (!body || typeof body !== 'object') return null;
    const parts = (Array.isArray(body.parts) ? body.parts : []).map(cleanPart).filter(Boolean).slice(0, 80);
    const seen = new Set();
    for (const p of parts) { while (seen.has(p.id)) p.id = newPartId(); seen.add(p.id); }
    // Its clothes (wardrobe.js), only when it has some; kept as they are on a page that doesn't load that script.
    const wardrobe = body.wardrobe ? (root.SideScrollWardrobe ? root.SideScrollWardrobe.clean(body.wardrobe) : body.wardrobe) : null;
    return {
      enabled: !!body.enabled,
      shoulder: num(body.shoulder, 0.085, 0, 0.5), hip: num(body.hip, 0.055, 0, 0.5),
      toward: num(body.toward, 0, -45, 45), shade: num(body.shade, 0, 0, 1),
      shadow: cleanShadow(body.shadow),
      parts,
      ...(wardrobe ? { wardrobe } : {})
    };
  }
  // The ground shadow (shadow3d.js): on by default; lean / back slant it (metres sideways / away per metre of height).
  const SHADOW_DEFAULT = Object.freeze({ on: true, strength: 0.5, softness: 0.5, lean: 0, back: 0.3, fade: 1 });
  function cleanShadow(raw) {
    const r = raw && typeof raw === 'object' ? raw : {};
    return {
      on: r.on !== false, strength: num(r.strength, SHADOW_DEFAULT.strength, 0, 1), softness: num(r.softness, SHADOW_DEFAULT.softness, 0, 1),
      lean: num(r.lean, SHADOW_DEFAULT.lean, -1, 1), back: num(r.back, SHADOW_DEFAULT.back, -1, 1), fade: num(r.fade, SHADOW_DEFAULT.fade, 0.1, 3)
    };
  }
  const isOn = body => !!(body && body.enabled && Array.isArray(body.parts) && body.parts.length);

  // The shape person: something to start from, sized to a rest rig (rig units).
  function starter(colours = {}) {
    const skin = colours.skin || '#f0c7a4', top = colours.top || '#5d7fa6', legs = colours.legs || '#3d4a5c', shoe = colours.shoe || '#4a3428', hair = colours.hair || '#6b3d26';
    const P = (o) => cleanPart({ id: newPartId(), ...o });
    return clean({
      enabled: true, shoulder: 0.085, hip: 0.052, toward: 0, shade: 0,
      parts: [
        P({ name: 'Body', bone: 'spine', shape: 'ball', rx: 0.085, ry: 0.13, rz: 0.1, along: 0.15, colour: top }),
        P({ name: 'Hips', bone: 'hips', shape: 'ball', rx: 0.08, ry: 0.075, rz: 0.095, along: 0.25, colour: legs }),
        P({ name: 'Neck', bone: 'neck', shape: 'limb', r1: 0.03, r2: 0.03, len: 1, colour: skin }),
        P({ name: 'Head', bone: 'head', shape: 'ball', rx: 0.1, ry: 0.105, rz: 0.095, along: 0.5, colour: skin }),
        P({ name: 'Hair', bone: 'head', shape: 'ball', rx: 0.105, ry: 0.075, rz: 0.1, along: 0.66, fx: -0.012, colour: hair }),
        P({ name: 'Upper arm', bone: 'upperArm.L', mirror: true, shape: 'limb', r1: 0.034, r2: 0.03, colour: top }),
        P({ name: 'Forearm', bone: 'lowerArm.L', mirror: true, shape: 'limb', r1: 0.029, r2: 0.025, colour: skin }),
        P({ name: 'Hand', bone: 'hand.L', mirror: true, shape: 'ball', rx: 0.028, ry: 0.04, rz: 0.02, along: 0.55, colour: skin }),
        P({ name: 'Thigh', bone: 'upperLeg.L', mirror: true, shape: 'limb', r1: 0.048, r2: 0.04, colour: legs }),
        P({ name: 'Shin', bone: 'lowerLeg.L', mirror: true, shape: 'limb', r1: 0.038, r2: 0.032, colour: legs }),
        P({ name: 'Shoe', bone: 'foot.L', mirror: true, shape: 'box', rx: 0.026, ry: 0.078, rz: 0.036, round: 0.8, along: 0.5, fx: -0.024, colour: shoe })
      ]
    });
  }

  // ---- Posing ------------------------------------------------------------------------------------
  // geometry: the 2D rig's joints for a pose (GameHubWalkRig.geometry). nearIsLeft: the near (a) limbs are
  // the character's left (facing right). Returns {bone id: {a, b, len}} in character space.
  function joints(geometry, body, nearIsLeft) {
    const g = geometry, out = {};
    const at = (name, side) => {
      const key = name.startsWith('*') ? (((side === 'L') === nearIsLeft ? 'a' : 'b') + name.slice(1)) : name;
      const p = g[key];
      if (!p) return null;
      const z = side === 'C' ? 0 : (side === 'L' ? 1 : -1) * (/E$|W$|Hand$/.test(name) || name === 'shoulder' ? body.shoulder : body.hip);
      return [p.x, p.y, z];
    };
    for (const [id, [from, to, side]] of Object.entries(ALL_BONES)) {
      let a = at(from, side), b = at(to, side);
      if (!a || !b) continue;
      if (side !== 'C') a = [a[0], a[1], b[2]]; // a limb starts beside the body, at its own depth
      out[id] = { a, b, len: Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) };
    }
    return out;
  }
  // A bone's frame (character space): Y along it, Z the character's left, X = Y × Z.
  function boneFrame(j) {
    let d = [j.b[0] - j.a[0], j.b[1] - j.a[1], 0];
    const l = Math.hypot(d[0], d[1]);
    d = l > 1e-6 ? [d[0] / l, d[1] / l, 0] : [0, 1, 0];
    const z = [0, 0, 1], x = [d[1], -d[0], 0]; // d × z
    return M.basis(x, d, z, j.a);
  }
  // A part's own matrix within its bone (shape space → bone space), for a bone of length len.
  function partLocal(p, len, side) {
    if (p.shape === 'model') {
      // Where it was made, then the author's nudges (about the bone's start) and size on top.
      let m = M.translate(p.fx, p.fy, p.fz);
      m = M.mul(m, M.rotX(p.tx * DEG));
      m = M.mul(m, M.rotY(p.ty * DEG));
      m = M.mul(m, M.rotZ(p.tz * DEG));
      m = M.mul(m, M.scale(p.size, p.size, p.size));
      return M.mul(m, Float32Array.from(p.m));
    }
    const s = side === 'R' ? -1 : 1; // the right side mirrors outward offsets and turns
    let m = M.translate(p.fx, p.along * len + p.fy, p.fz * s);
    m = M.mul(m, M.rotX(p.tx * DEG * s));
    m = M.mul(m, M.rotY(p.ty * DEG * s));
    m = M.mul(m, M.rotZ(p.tz * DEG));
    if (p.shape === 'limb') m = M.mul(m, M.scale(1, len, 1)); // made one unit long
    return m;
  }
  // The mesh a part is drawn with (shape space), cached by its shape numbers.
  const meshCache = new Map();
  function meshFor(p) {
    const key = p.shape === 'limb' ? `l${p.r1},${p.r2},${p.len},${p.flat}` : p.shape === 'cone' ? `c${p.r1},${p.r2},${p.len}` : `${p.shape[0]}${p.rx},${p.ry},${p.rz},${p.round ?? ''}`;
    let mesh = meshCache.get(key);
    if (mesh) return { key, mesh };
    if (p.shape === 'limb') {
      // One unit long (stretched to the bone each frame); the radii are kept round by building it at the
      // bone's usual length and then scaling y back to one unit.
      const L = 0.2 * p.len;
      mesh = limb(p.r1, p.r2, L, p.flat);
      for (let i = 1; i < mesh.positions.length; i += 3) mesh.positions[i] /= 0.2; // y: 0 … len units
      for (let i = 1; i < mesh.normals.length; i += 3) mesh.normals[i] *= 0.2;
      for (let i = 0; i < mesh.normals.length; i += 3) {
        const l = Math.hypot(mesh.normals[i], mesh.normals[i + 1], mesh.normals[i + 2]) || 1;
        mesh.normals[i] /= l; mesh.normals[i + 1] /= l; mesh.normals[i + 2] /= l;
      }
    } else if (p.shape === 'cone') mesh = cone(p.r1, p.r2, p.len * 0.2);
    else if (p.shape === 'box') mesh = box(p.rx, p.ry, p.rz, p.round);
    else mesh = ball(p.rx, p.ry, p.rz);
    if (meshCache.size > 400) meshCache.clear();
    meshCache.set(key, mesh);
    return { key, mesh };
  }
  // Everything to draw for one pose: [{part, side, key, mesh, matrix (shape → character space)}].
  // A limb's mesh is one unit long × its bone (len = how many bone lengths); a cone's length is len × 0.2.
  function pose(body, geometry, nearIsLeft) {
    if (!isOn(body)) return [];
    const js = joints(geometry, body, nearIsLeft), out = [];
    for (const p of body.parts) {
      const sides = p.mirror ? [p.bone, otherSide(p.bone)] : [p.bone];
      for (const bone of sides) {
        const j = js[bone];
        if (!j) continue;
        const side = /\.R$/.test(bone) ? (/\.R$/.test(p.bone) ? 'L' : 'R') : 'L'; // 'R' = this is the mirrored copy
        if (p.shape === 'model') {
          // Drawn once its .glb has loaded (models3d.js); a mirrored copy is the whole placement reflected in Z.
          const prims = root.SideScrollModels3D?.primsFor(p.model, p.node);
          if (!prims) continue;
          const mirrored = bone !== p.bone;
          let matrix = M.mul(boneFrame(j), mirrored ? M.mul(M.scale(1, 1, -1), partLocal(p, j.len, 'L')) : partLocal(p, j.len, 'L'));
          prims.forEach((prim, k) => out.push({ part: p, bone, mirrored, key: `${p.id}#${k}`, mesh: prim.mesh, colour: prim.colour, linear: !!p.linear,
            image: prim.image >= 0 ? { kind: 'model-image', model: p.model, index: prim.image } : null, matrix }));
          continue;
        }
        const { key, mesh } = meshFor(p);
        out.push({ part: p, bone, mirrored: side === 'R', key, mesh, matrix: M.mul(boneFrame(j), partLocal(p, j.len, side)) });
      }
    }
    return out;
  }
  // Character space → world: heading θ (0 = facing right; π = left), turned towards the camera by `toward`.
  function headingFor(facing, toward = 0) { return facing >= 0 ? toward * DEG : Math.PI - toward * DEG; }
  function worldMatrix(x, y, z, scale, heading) {
    const c = Math.cos(heading), s = Math.sin(heading);
    // X → (cos θ, 0, sin θ), Y → up, Z → (−sin θ, 0, cos θ): facing right with θ = 0 its left is towards +z.
    return M.basis([c * scale, 0, s * scale], [0, scale, 0], [-s * scale, 0, c * scale], [x, y, z]);
  }
  // Eases a body's heading towards where it faces (a real turn). state: {heading, at}.
  function turn(state, facing, toward, now, seconds = 0.22, yaw = 0) {
    const target = headingFor(facing, toward) + (Number(yaw) || 0);
    if (!state || !Number.isFinite(state.heading)) return { heading: target, at: now };
    const dt = Math.max(0, Math.min(0.1, (now - state.at) / 1000));
    let diff = target - state.heading;
    if (diff > Math.PI) diff -= 2 * Math.PI; else if (diff < -Math.PI) diff += 2 * Math.PI; // the short way round
    const step = (Math.PI / seconds) * dt;
    const heading = Math.abs(diff) <= step ? target : state.heading + Math.sign(diff) * step;
    return { heading, at: now };
  }
  // Which limbs are near the camera for a heading: the character's left while it faces right (cos θ > 0).
  const nearIsLeft = heading => Math.cos(heading) >= 0;

  root.SideScrollShapes3D = Object.freeze({
    M, DEG, SHAPES, BONES: ALL_BONES, MAIN_BONES: BONES, otherSide, boneLabel,
    shapes: { lathe, limb, ball, cone, box },
    clean, cleanPart, cleanTexture, cleanModelRef, cleanShadow, SHADOW_DEFAULT, isOn, starter, newPartId,
    joints, boneFrame, partLocal, meshFor, pose, headingFor, worldMatrix, turn, nearIsLeft
  });
})();
