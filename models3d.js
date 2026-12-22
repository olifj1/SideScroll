/* SideScroll 3D models (docs/CHARACTER_3D_OPTION.md §10, 3D PR 4). window.SideScrollModels3D.
 *
 * Reads .glb files (glTF 2.0 binary, as Blender, Nomad Sculpt and most 3D apps export them) so made models can be body
 * parts of a 3D body (a part with shape 'model', shapes3d.js). Only what a rigid, flat-lit part needs is read: each
 * node's triangles (positions, normals — worked out if missing — and the first UV set), its material's base colour
 * and base colour picture (embedded PNG / JPEG). Skins, animations, morph targets and lights are ignored;
 * Draco / meshopt compression is refused with a message.
 *
 * Coordinates: glTF is Y up, metres, the model facing +Z with its own left at +X. Character space (shapes3d.js) faces
 * +X with the camera side at +Z, so model → character is x_c = z, y_c = y, z_c = −x (a turn, never a mirror). A model's
 * own left side therefore sits at −Z, beside the bones called '.R' inside the engine (the near limbs when facing right
 * are the character's right): `boneFor(name)` maps a file's `upperArm.L` (its left) to `upperArm.R`.
 *
 * A stored model is the whole .glb, kept in the artwork database as a Blob (id `image-model-…`, type model/gltf-binary)
 * until published, then `{kind:'bundled', file 'mdl-….glb'}` in assets/. A part refers to it and to one node.
 *
 * Pure (Node: tools/test_shapes3d.js): parse(arrayBuffer), boneFor(name), toCharacter, writeGLB(nodes).
 * Browser: load(ref) → Promise<model>, primsFor(ref, node) (null until loaded), imageUrl(ref, index), onLoad(fn),
 * put(blob) → ref, cleanRef(ref).
 */
(() => {
  'use strict';
  const root = typeof window !== 'undefined' ? window : globalThis;

  // ---- glTF binary --------------------------------------------------------------------------------------
  const COMPONENTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
  const TYPED = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
  const NORMALISE = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };
  const fail = msg => { throw Error(msg); };

  function parse(arrayBuffer) {
    const dv = new DataView(arrayBuffer);
    if (arrayBuffer.byteLength < 20 || dv.getUint32(0, true) !== 0x46546C67) fail('That is not a .glb file (glTF binary). Export the model as .glb.');
    if (dv.getUint32(4, true) !== 2) fail('Only glTF 2.0 .glb files can be read.');
    let json = null, bin = null;
    for (let off = 12; off + 8 <= arrayBuffer.byteLength;) {
      const len = dv.getUint32(off, true), type = dv.getUint32(off + 4, true);
      const body = new Uint8Array(arrayBuffer, off + 8, len);
      if (type === 0x4E4F534A) json = JSON.parse(new TextDecoder().decode(body));
      else if (type === 0x004E4942) bin = body;
      off += 8 + len;
    }
    if (!json) fail('The .glb file has no scene description.');
    const req = json.extensionsRequired || [];
    if (req.some(e => /draco|meshopt/i.test(e))) fail('This model is compressed (Draco / meshopt). Export it again with compression turned off.');

    const buffers = (json.buffers || []).map((b, i) => {
      if (i === 0 && !b.uri) return bin || fail('The .glb file is missing its data.');
      if (typeof b.uri === 'string' && b.uri.startsWith('data:')) return Uint8Array.from(atob(b.uri.split(',')[1]), c => c.charCodeAt(0));
      return fail('The model refers to separate files. Export a single .glb with everything included.');
    });
    const viewBytes = i => {
      const v = json.bufferViews[i], buf = buffers[v.buffer];
      return new Uint8Array(buf.buffer, buf.byteOffset + (v.byteOffset || 0), v.byteLength);
    };
    // An accessor as plain numbers (normalised integers → 0…1 or −1…1), packed `size` per element.
    function accessor(i) {
      const a = json.accessors?.[i];
      if (!a) return null;
      const size = COMPONENTS[a.type], T = TYPED[a.componentType];
      if (!size || !T) fail('The model uses a data type that cannot be read.');
      const out = new Float32Array(a.count * size);
      if (a.bufferView == null) return out;
      const v = json.bufferViews[a.bufferView], bytes = viewBytes(a.bufferView);
      const stride = v.byteStride || size * T.BYTES_PER_ELEMENT;
      const dview = new DataView(bytes.buffer, bytes.byteOffset + (a.byteOffset || 0));
      const get = { 5120: 'getInt8', 5121: 'getUint8', 5122: 'getInt16', 5123: 'getUint16', 5125: 'getUint32', 5126: 'getFloat32' }[a.componentType];
      const scale = a.normalized ? NORMALISE[a.componentType] : 0;
      for (let e = 0; e < a.count; e++) {
        for (let c = 0; c < size; c++) {
          let x = dview[get](e * stride + c * T.BYTES_PER_ELEMENT, true);
          if (scale) x = Math.max(-1, x / scale);
          out[e * size + c] = x;
        }
      }
      return out;
    }
    // Images: embedded in the binary or as data URLs.
    const images = (json.images || []).map(im => {
      if (im.bufferView != null) return { mime: im.mimeType || 'image/png', bytes: viewBytes(im.bufferView).slice() };
      if (typeof im.uri === 'string' && im.uri.startsWith('data:')) {
        const [head, b64] = im.uri.split(',');
        return { mime: (head.match(/data:([^;]+)/) || [])[1] || 'image/png', bytes: Uint8Array.from(atob(b64), c => c.charCodeAt(0)) };
      }
      return null;
    });
    // Linear base colour → the sRGB colour our flat shader works in.
    const toSrgb = c => Math.pow(Math.max(0, Math.min(1, c)), 1 / 2.2);
    function material(i) {
      const m = json.materials?.[i]?.pbrMetallicRoughness || {};
      const f = m.baseColorFactor || [1, 1, 1, 1];
      const tex = m.baseColorTexture ? json.textures?.[m.baseColorTexture.index] : null;
      const source = tex ? (tex.source ?? tex.extensions?.EXT_texture_webp?.source) : null;
      // Cut-outs (leaves, fences, railings): MASK uses its own cut-off; BLEND is cut at half, as parts aren't blended.
      const full = json.materials?.[i] || {};
      const cut = full.alphaMode === 'MASK' ? Number(full.alphaCutoff ?? 0.5) : full.alphaMode === 'BLEND' ? 0.5 : 0;
      const sampler = tex ? json.samplers?.[tex.sampler] : null;
      return { colour: [toSrgb(f[0]), toSrgb(f[1]), toSrgb(f[2])], image: source != null && images[source] ? source : -1, cut, blend: full.alphaMode === 'BLEND',
        clamped: sampler?.wrapS === 33071 && sampler?.wrapT === 33071,
        transform: m.baseColorTexture?.extensions?.KHR_texture_transform || null };
    }
    function primitive(p) {
      if (p.mode != null && p.mode !== 4) return null; // triangles only
      const pos = accessor(p.attributes?.POSITION);
      if (!pos || !pos.length) return null;
      const n = pos.length / 3;
      let idx = p.indices != null ? accessor(p.indices) : Float32Array.from({ length: n }, (_, k) => k);
      const indices = n > 65535 ? Uint32Array.from(idx) : Uint16Array.from(idx);
      let normals = p.attributes.NORMAL != null ? accessor(p.attributes.NORMAL) : null;
      if (!normals) normals = smoothNormals(pos, indices);
      const uv = p.attributes.TEXCOORD_0 != null ? accessor(p.attributes.TEXCOORD_0) : new Float32Array(n * 2);
      // A second UV set (TEXCOORD_1) is where a baked light map is laid out (Light Lab); glTF's v runs down the picture here too.
      let uv2 = null;
      if (p.attributes.TEXCOORD_1 != null) { uv2 = Float32Array.from(accessor(p.attributes.TEXCOORD_1)); for (let k = 1; k < uv2.length; k += 2) uv2[k] = 1 - uv2[k]; }
      const mat = material(p.material);
      // A picture scaled, turned or moved on the model (Blender's Mapping node) is worked into the UVs.
      if (mat.transform) {
        const [ox, oy] = mat.transform.offset || [0, 0], [sx, sy] = mat.transform.scale || [1, 1], r = mat.transform.rotation || 0;
        const c = Math.cos(r), s = Math.sin(r);
        for (let k = 0; k + 1 < uv.length; k += 2) {
          const u = uv[k] * sx, v = uv[k + 1] * sy;
          uv[k] = c * u - s * v + ox; uv[k + 1] = s * u + c * v + oy;
        }
      }
      // A picture that runs past its edges repeats across the surface.
      const repeat = !mat.clamped && uv.some(v => v < -0.001 || v > 1.001);
      for (let k = 1; k < uv.length; k += 2) uv[k] = 1 - uv[k]; // glTF's v runs down the picture; textures here are flipped
      // Vertex colours (COLOR_0), kept as stored (0–1 rgb); a part says whether they are linear (Blender) or not.
      let colours = null;
      if (p.attributes.COLOR_0 != null) {
        const raw = accessor(p.attributes.COLOR_0), size = COMPONENTS[json.accessors[p.attributes.COLOR_0].type];
        colours = new Float32Array(n * 3);
        for (let k = 0; k < n; k++) for (let c = 0; c < 3; c++) colours[k * 3 + c] = raw[k * size + c];
      }
      return { mesh: { positions: pos, normals, uvs: uv, indices, ...(colours ? { colours } : {}), ...(uv2 && uv2.length === n * 2 ? { uvs2: uv2 } : {}) }, colour: mat.colour, image: mat.image, cut: mat.cut, blend: !!mat.blend, repeat };
    }
    // Node world matrices from the scene's roots.
    const nodes = json.nodes || [];
    const world = new Array(nodes.length).fill(null);
    const walk = (i, parent) => {
      const nd = nodes[i];
      if (!nd || world[i]) return;
      world[i] = M.mul(parent, localMatrix(nd));
      for (const c of nd.children || []) walk(c, world[i]);
    };
    const scene = json.scenes?.[json.scene ?? 0];
    for (const r of scene?.nodes || nodes.map((_, k) => k)) walk(r, M.ident());
    nodes.forEach((_, k) => { if (!world[k]) walk(k, M.ident()); });
    const meshCache = new Map();
    const out = [];
    nodes.forEach((nd, k) => {
      if (nd.mesh == null) return;
      let prims = meshCache.get(nd.mesh);
      if (!prims) { prims = (json.meshes?.[nd.mesh]?.primitives || []).map(primitive).filter(Boolean); meshCache.set(nd.mesh, prims); }
      if (!prims.length) return;
      // A skinned mesh's vertices are already where the model stands (glTF ignores the node's own move then).
      out.push({ index: k, name: String(nd.name || json.meshes?.[nd.mesh]?.name || `Part ${out.length + 1}`).slice(0, 60), world: nd.skin != null ? M.ident() : world[k], prims });
    });
    if (!out.length) fail('The model has no triangles to use.');
    return { nodes: out, images };
  }
  function smoothNormals(pos, idx) {
    const n = new Float32Array(pos.length);
    for (let t = 0; t + 2 < idx.length; t += 3) {
      const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
      const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
      const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (const q of [a, b, c]) { n[q] += nx; n[q + 1] += ny; n[q + 2] += nz; }
    }
    for (let q = 0; q < n.length; q += 3) { const l = Math.hypot(n[q], n[q + 1], n[q + 2]) || 1; n[q] /= l; n[q + 1] /= l; n[q + 2] /= l; }
    return n;
  }

  // ---- 4×4 column-major matrices (glTF's layout) --------------------------------------------------------
  const M = {
    ident: () => Float32Array.from([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]),
    mul(a, b) {
      const o = new Float32Array(16);
      for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
        o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
      }
      return o;
    },
    point: (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]],
    invert(m) {
      const inv = new Float32Array(16), a = m;
      inv[0] = a[5] * a[10] * a[15] - a[5] * a[11] * a[14] - a[9] * a[6] * a[15] + a[9] * a[7] * a[14] + a[13] * a[6] * a[11] - a[13] * a[7] * a[10];
      inv[4] = -a[4] * a[10] * a[15] + a[4] * a[11] * a[14] + a[8] * a[6] * a[15] - a[8] * a[7] * a[14] - a[12] * a[6] * a[11] + a[12] * a[7] * a[10];
      inv[8] = a[4] * a[9] * a[15] - a[4] * a[11] * a[13] - a[8] * a[5] * a[15] + a[8] * a[7] * a[13] + a[12] * a[5] * a[11] - a[12] * a[7] * a[9];
      inv[12] = -a[4] * a[9] * a[14] + a[4] * a[10] * a[13] + a[8] * a[5] * a[14] - a[8] * a[6] * a[13] - a[12] * a[5] * a[10] + a[12] * a[6] * a[9];
      inv[1] = -a[1] * a[10] * a[15] + a[1] * a[11] * a[14] + a[9] * a[2] * a[15] - a[9] * a[3] * a[14] - a[13] * a[2] * a[11] + a[13] * a[3] * a[10];
      inv[5] = a[0] * a[10] * a[15] - a[0] * a[11] * a[14] - a[8] * a[2] * a[15] + a[8] * a[3] * a[14] + a[12] * a[2] * a[11] - a[12] * a[3] * a[10];
      inv[9] = -a[0] * a[9] * a[15] + a[0] * a[11] * a[13] + a[8] * a[1] * a[15] - a[8] * a[3] * a[13] - a[12] * a[1] * a[11] + a[12] * a[3] * a[9];
      inv[13] = a[0] * a[9] * a[14] - a[0] * a[10] * a[13] - a[8] * a[1] * a[14] + a[8] * a[2] * a[13] + a[12] * a[1] * a[10] - a[12] * a[2] * a[9];
      inv[2] = a[1] * a[6] * a[15] - a[1] * a[7] * a[14] - a[5] * a[2] * a[15] + a[5] * a[3] * a[14] + a[13] * a[2] * a[7] - a[13] * a[3] * a[6];
      inv[6] = -a[0] * a[6] * a[15] + a[0] * a[7] * a[14] + a[4] * a[2] * a[15] - a[4] * a[3] * a[14] - a[12] * a[2] * a[7] + a[12] * a[3] * a[6];
      inv[10] = a[0] * a[5] * a[15] - a[0] * a[7] * a[13] - a[4] * a[1] * a[15] + a[4] * a[3] * a[13] + a[12] * a[1] * a[7] - a[12] * a[3] * a[5];
      inv[14] = -a[0] * a[5] * a[14] + a[0] * a[6] * a[13] + a[4] * a[1] * a[14] - a[4] * a[2] * a[13] - a[12] * a[1] * a[6] + a[12] * a[2] * a[5];
      inv[3] = -a[1] * a[6] * a[11] + a[1] * a[7] * a[10] + a[5] * a[2] * a[11] - a[5] * a[3] * a[10] - a[9] * a[2] * a[7] + a[9] * a[3] * a[6];
      inv[7] = a[0] * a[6] * a[11] - a[0] * a[7] * a[10] - a[4] * a[2] * a[11] + a[4] * a[3] * a[10] + a[8] * a[2] * a[7] - a[8] * a[3] * a[6];
      inv[11] = -a[0] * a[5] * a[11] + a[0] * a[7] * a[9] + a[4] * a[1] * a[11] - a[4] * a[3] * a[9] - a[8] * a[1] * a[7] + a[8] * a[3] * a[5];
      inv[15] = a[0] * a[5] * a[10] - a[0] * a[6] * a[9] - a[4] * a[1] * a[10] + a[4] * a[2] * a[9] + a[8] * a[1] * a[6] - a[8] * a[2] * a[5];
      const det = a[0] * inv[0] + a[1] * inv[4] + a[2] * inv[8] + a[3] * inv[12];
      if (!det) return M.ident();
      for (let k = 0; k < 16; k++) inv[k] /= det;
      return inv;
    }
  };
  function localMatrix(nd) {
    if (Array.isArray(nd.matrix) && nd.matrix.length === 16) return Float32Array.from(nd.matrix);
    const [tx, ty, tz] = nd.translation || [0, 0, 0], [x, y, z, w] = nd.rotation || [0, 0, 0, 1], [sx, sy, sz] = nd.scale || [1, 1, 1];
    return Float32Array.from([
      (1 - 2 * (y * y + z * z)) * sx, (2 * (x * y + z * w)) * sx, (2 * (x * z - y * w)) * sx, 0,
      (2 * (x * y - z * w)) * sy, (1 - 2 * (x * x + z * z)) * sy, (2 * (y * z + x * w)) * sy, 0,
      (2 * (x * z + y * w)) * sz, (2 * (y * z - x * w)) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
      tx, ty, tz, 1]);
  }
  // Model (glTF) space → character space: x_c = z, y_c = y, z_c = −x.
  const toCharacter = Float32Array.from([0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1]);

  // ---- A model used as scenery (objects3d.js) -------------------------------------------------------------
  // Nodes named col_… are collision shapes: kept in the file, never drawn.
  const isCollisionName = name => /^col[_-]/i.test(String(name || ''));
  const sceneryNodes = model => model.nodes.filter(nd => !isCollisionName(nd.name));
  // What is drawn, in glTF space (Y up, front at +Z): its box in metres, triangle count and collision shapes.
  function summary(model) {
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    let triangles = 0, uv2 = false;
    for (const nd of sceneryNodes(model)) {
      for (const prim of nd.prims) {
        if (prim.mesh.uvs2) uv2 = true;
        const P = prim.mesh.positions;
        triangles += prim.mesh.indices.length / 3;
        for (let i = 0; i < P.length; i += 3) {
          const q = M.point(nd.world, [P[i], P[i + 1], P[i + 2]]);
          for (let c = 0; c < 3; c++) { if (q[c] < min[c]) min[c] = q[c]; if (q[c] > max[c]) max[c] = q[c]; }
        }
      }
    }
    if (!triangles) fail('The model has only collision shapes (col_…), nothing to draw.');
    return { min, max, triangles, uv2, collisionShapes: model.nodes.length - sceneryNodes(model).length };
  }

  // ---- Which bone a node name means -----------------------------------------------------------------------
  // `.L` in a file is the model's own left (see the top of this file): it goes on the engine's '.R' bone.
  const BASES = [
    ['hairEnd', /^(hairend|hairtip|hair2|ponytailend|ponytail2|braidend)$/],
    ['hair', /^(hair|hair1|ponytail|ponytail1|braid|hairback)$/],
    ['head', /^(head|face|skull)$/],
    ['neck', /^neck$/],
    ['spine', /^(chest|spine|spine1|torso|upperbody|body|ribcage|upperchest)$/],
    ['hips', /^(hips|hip|pelvis|lowerbody|waist|abdomen|belly)$/],
    ['upperArm', /^(upperarm|arm|bicep|shoulder)$/],
    ['lowerArm', /^(lowerarm|forearm)$/],
    ['hand', /^(hand|fist|palm)$/],
    ['upperLeg', /^(upperleg|thigh|leg)$/],
    ['lowerLeg', /^(lowerleg|shin|calf)$/],
    ['foot', /^(foot|shoe|boot|feet)$/]
  ];
  const SIDED = new Set(['upperArm', 'lowerArm', 'hand', 'upperLeg', 'lowerLeg', 'foot']);
  // The name a bone has in a file (the reverse of boneFor): engine 'upperArm.L' is the model's right.
  const fileBoneName = bone => bone === 'spine' ? 'chest' : /\.L$/.test(bone) ? bone.replace(/\.L$/, '.R') : /\.R$/.test(bone) ? bone.replace(/\.R$/, '.L') : bone;
  function boneFor(name) {
    let s = String(name || '').replace(/\.\d{3}$/, '').trim(); // Blender's .001 copies
    let side = '';
    const take = re => { const m = s.match(re); if (m) { s = s.replace(re, ''); return true; } return false; };
    if (take(/[._\s-]+(l|left)$/i) || take(/^(l|left)[._\s-]+/i) || take(/left$/i) || take(/^left/i)) side = 'L';
    else if (take(/[._\s-]+(r|right)$/i) || take(/^(r|right)[._\s-]+/i) || take(/right$/i) || take(/^right/i)) side = 'R';
    const key = s.toLowerCase().replace(/[^a-z0-9]/g, '');
    for (const [base, re] of BASES) {
      if (!re.test(key)) continue;
      if (!SIDED.has(base)) return side ? null : base;
      if (!side) return null;
      return `${base}.${side === 'L' ? 'R' : 'L'}`; // the model's left is the engine's '.R'
    }
    return null;
  }
  // A name that ends in a bone after the item's own words ('jumper_upperArm.L', 'pyjama_chest_01'), or that names a region
  // ('base.pj.sleeve.lower.L', 'base.sock.L', 'coat_rain_hood'). Null when it says nothing.
  const LIMBS = [[/^(sleeve|arm|cuff)$/, 'Arm'], [/^(leg|trouser|trousers|legging|leggings)$/, 'Leg']];
  const REGIONS = [[/^(hat|cap|beanie|bobble|helmet|hood|glasses|crown|scalp|hair)$/, 'head'], [/^(scarf|collar|necklace|tie)$/, 'neck'],
    [/^(belt|skirt|shorts)$/, 'hips'], [/^top$/, 'spine']];
  const SIDE_REGIONS = [[/^(sock|shoe|boot|trainer|sole|slipper)$/, 'foot'], [/^(glove|mitten)$/, 'hand']];
  function boneIn(name) {
    const exact = boneFor(name);
    if (exact) return exact;
    const full = String(name || '').replace(/\.\d{3}$/, '').replace(/([._\s-]+\d+)+$/, '').trim();
    for (let s = full; s;) {
      const b = boneFor(s);
      if (b) return b;
      const cut = s.search(/[._\s-]/);
      if (cut < 0) break;
      s = s.slice(cut + 1);
    }
    const words = full.toLowerCase().split(/[._\s-]+/), last = words[words.length - 1];
    const side = /^(l|left)$/.test(last) ? '.R' : /^(r|right)$/.test(last) ? '.L' : ''; // the model's left is the engine's '.R'
    if (side) {
      const part = words.find(w => w === 'upper' || w === 'lower');
      for (const [re, limb] of LIMBS) if (part && words.some(w => re.test(w))) return part + limb + side;
      for (const [re, bone] of SIDE_REGIONS) if (words.some(w => re.test(w))) return bone + side;
      return null;
    }
    // A limb piece with no side can't be placed by its name.
    if (words.some(w => LIMBS.some(([re]) => re.test(w)) || SIDE_REGIONS.some(([re]) => re.test(w)))) return null;
    for (const w of [...words].reverse()) for (const [re, bone] of REGIONS) if (re.test(w)) return bone;
    return null;
  }
  // The bones of a whole file. Only an object called exactly 'hair' (or a set that also has a …hairEnd) is the ponytail: other
  // hair ('hat_with_hair') is static and turns with the head.
  function bonesIn(nodes) {
    const bones = nodes.map(n => boneIn(n.name));
    const tail = nodes.some((n, i) => bones[i] === 'hairEnd' && !boneFor(n.name));
    return bones.map((b, i) => (b === 'hair' && !tail && !boneFor(nodes[i].name) ? 'head' : b));
  }

  // ---- Fitting a model to a character's rig (pure; needs shapes3d.js) ------------------------------------------
  // geometry: the 2D rig's joints at rest (GameHubWalkRig.geometry(restPose(rig), rig)); body: the current 3D body
  // (for its widths). fit: scale the whole model to the rig's height and stand it on the ground, centred on its body;
  // otherwise it was made at real size for a character `tallness` m tall, standing on its origin.
  // Returns {place (model → character space at rest), shoulder, hip, rows:[{node, name, bone|null, how 'name'|'nearest'|''}]}.
  function prepare(model, { geometry, body = {}, fit = true, tallness = 1.6 } = {}) {
    const S = root.SideScrollShapes3D;
    const top = geometry?.headTop?.y || 1.2, names = bonesIn(model.nodes);
    const info = model.nodes.map((nd, at) => {
      const m = M.mul(toCharacter, nd.world);
      const b = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
      for (const prim of nd.prims) {
        const P = prim.mesh.positions;
        const step = Math.max(3, Math.floor(P.length / 3 / 4000) * 3); // big meshes: a sample is enough
        for (let i = 0; i < P.length; i += step) {
          const q = M.point(m, [P[i], P[i + 1], P[i + 2]]);
          for (let c = 0; c < 3; c++) { if (q[c] < b.min[c]) b.min[c] = q[c]; if (q[c] > b.max[c]) b.max[c] = q[c]; }
        }
      }
      return { nd, bone: names[at], b, centre: [0, 1, 2].map(c => (b.min[c] + b.max[c]) / 2) };
    });
    const all = { min: [0, 1, 2].map(c => Math.min(...info.map(x => x.b.min[c]))), max: [0, 1, 2].map(c => Math.max(...info.map(x => x.b.max[c]))) };
    let k, shift = [0, 0, 0];
    if (fit) {
      k = top / Math.max(1e-6, all.max[1] - all.min[1]);
      const torso = info.filter(x => x.bone === 'hips' || x.bone === 'spine');
      const ref = torso.length ? torso : info;
      const cx = ref.reduce((n, x) => n + x.centre[0], 0) / ref.length, cz = ref.reduce((n, x) => n + x.centre[2], 0) / ref.length;
      shift = [-cx * k, -all.min[1] * k, -cz * k];
    } else k = top / Math.max(0.05, tallness);
    const place = M.mul(Float32Array.from([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, shift[0], shift[1], shift[2], 1]),
      M.mul(Float32Array.from([k, 0, 0, 0, 0, k, 0, 0, 0, 0, k, 0, 0, 0, 0, 1]), toCharacter));
    const at = x => [x.centre[0] * k + shift[0], x.centre[1] * k + shift[1], x.centre[2] * k + shift[2]];
    const width = (base, fallback) => {
      const zs = info.filter(x => x.bone && x.bone.startsWith(base)).map(x => Math.abs(at(x)[2]));
      return zs.length ? Math.max(0.01, Math.min(0.25, zs.reduce((a, b) => a + b, 0) / zs.length)) : fallback;
    };
    const shoulder = width('upperArm', Number(body.shoulder) || 0.085), hip = width('upperLeg', Number(body.hip) || 0.055);
    // Anything not named after a bone goes on the nearest one (its centre to the bone's line).
    const joints = S ? S.joints(geometry, { shoulder, hip }, true) : {};
    const nearest = p => {
      let best = null, bestD = Infinity;
      for (const [id, j] of Object.entries(joints)) {
        const d = [j.b[0] - j.a[0], j.b[1] - j.a[1], j.b[2] - j.a[2]], l2 = d[0] * d[0] + d[1] * d[1] + d[2] * d[2] || 1;
        const t = Math.max(0, Math.min(1, ((p[0] - j.a[0]) * d[0] + (p[1] - j.a[1]) * d[1] + (p[2] - j.a[2]) * d[2]) / l2));
        const dist = Math.hypot(p[0] - j.a[0] - d[0] * t, p[1] - j.a[1] - d[1] * t, p[2] - j.a[2] - d[2] * t);
        if (dist < bestD) { bestD = dist; best = id; }
      }
      return best;
    };
    const rows = info.map(x => ({ node: x.nd.index, name: x.nd.name, bone: x.bone || nearest(at(x)), how: x.bone ? 'name' : 'nearest' }));
    return { place, k, shoulder, hip, rows };
  }
  // ---- Moving the rig to fit a model (each part's origin is its joint) ---------------------------------------------
  // For a character made as separate parts whose local origins sit at their joints (the pivot each turns about),
  // the rig's rest pose is rebuilt from those origins, so every part turns where it was made to. The 2D rig is side-on:
  // joints get x (forward) and y (up); the left / right spread becomes the body's shoulder / hip widths.
  // restRig: the character's current rest rig (normalised, {joints}). keep 'legs' (default): the legs stay as long as
  // now, so the existing animations (made for those legs) still fit — the rest of the body follows the model's
  // proportions; 'height': the whole character stays as tall as now.
  // Returns {rig, place, shoulder, hip, k, height (new head top), rows} or {missing:[…]}.
  const NEEDED = ['hips', 'spine', 'head', 'upperArm', 'lowerArm', 'hand', 'upperLeg', 'lowerLeg', 'foot'];
  function rigFromModel(model, { restRig, keep = 'legs' } = {}) {
    const names = bonesIn(model.nodes);
    const info = model.nodes.map((nd, at) => {
      const m = M.mul(toCharacter, nd.world);
      const b = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
      for (const prim of nd.prims) {
        const P = prim.mesh.positions, step = Math.max(3, Math.floor(P.length / 3 / 6000) * 3);
        for (let i = 0; i < P.length; i += step) {
          const q = M.point(m, [P[i], P[i + 1], P[i + 2]]);
          for (let c = 0; c < 3; c++) { if (q[c] < b.min[c]) b.min[c] = q[c]; if (q[c] > b.max[c]) b.max[c] = q[c]; }
        }
      }
      return { nd, bone: names[at], exact: !!boneFor(nd.name), b, pivot: M.point(m, [0, 0, 0]) };
    });
    // The object named exactly after the bone carries its joint; others on the same bone (skin_upperArm.L) only if there is none.
    const pick = b => info.find(x => x.exact && x.bone === b) || info.find(x => x.bone === b);
    const find = base => info.find(x => x.exact && (x.bone === base || x.bone === `${base}.L`)) || pick(base) || pick(`${base}.L`) || pick(`${base}.R`);
    const missing = NEEDED.filter(b => !find(b));
    if (missing.length) return { missing };
    const hips = find('hips');
    // Parts all made at the origin carry no joints.
    if (info.every(x => Math.hypot(...x.pivot) < 1e-6)) return { missing: ['joint positions (every part is at the origin)'] };
    const ground = Math.min(...info.map(x => x.b.min[1]));
    const all = Math.max(...info.map(x => x.b.max[1])) - ground;
    const rest = restRig.joints;
    const k = keep === 'height' ? rest.headTop.y / Math.max(1e-6, all) : rest.pelvis.y / Math.max(1e-6, hips.pivot[1] - ground);
    const ox = hips.pivot[0], oz = hips.pivot[2];
    const P = v => ({ x: (v[0] - ox) * k, y: (v[1] - ground) * k });
    const arm = find('upperArm'), elbow = find('lowerArm'), hand = find('hand'), leg = find('upperLeg'), knee = find('lowerLeg'), foot = find('foot');
    const head = find('head');
    const pelvis = P(hips.pivot), spine = P(find('spine').pivot), chest = P(arm.pivot);
    const neck = P(head.pivot), headTop = { x: neck.x, y: (head.b.max[1] - ground) * k };
    const headMid = { x: (neck.x + headTop.x) / 2, y: (neck.y + headTop.y) / 2 };
    const wrist = P(hand.pivot);
    const limb = {
      elbow: P(elbow.pivot), wrist, hand: { x: wrist.x, y: Math.min(wrist.y - 0.01, (hand.b.min[1] - ground) * k) },
      knee: P(knee.pivot), ankle: P(foot.pivot),
      heel: { x: (foot.b.min[0] - ox) * k, y: 0 }, toe: { x: (foot.b.max[0] - ox) * k, y: 0 }
    };
    // Hair: from its parts' origins, else where the current rig has it relative to the head.
    const hair = find('hair'), hairEnd = find('hairEnd');
    let hairRoot, hairMid, hairTip;
    if (hair && hairEnd) {
      hairRoot = P(hair.pivot); hairMid = P(hairEnd.pivot);
      const dx = hairMid.x - hairRoot.x, dy = hairMid.y - hairRoot.y, l = Math.hypot(dx, dy) || 1;
      const reach = Math.max(0.02, hairMid.y - (hairEnd.b.min[1] - ground) * k);
      hairTip = { x: hairMid.x + dx / l * reach, y: hairMid.y + dy / l * reach };
    } else {
      const off = j => ({ x: headMid.x + (rest[j].x - rest.head.x), y: headMid.y + (rest[j].y - rest.head.y) });
      hairRoot = off('hairRoot'); hairMid = off('hairMid'); hairTip = off('hairTip');
    }
    const joints = { pelvis, spine, chest, neck, head: headMid, headTop, hairRoot, hairMid, hairTip };
    for (const S of ['Near', 'Far']) for (const [j, v] of Object.entries(limb)) joints[`${j}${S}`] = { ...v };
    const place = M.mul(Float32Array.from([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -ox * k, -ground * k, -oz * k, 1]),
      M.mul(Float32Array.from([k, 0, 0, 0, 0, k, 0, 0, 0, 0, k, 0, 0, 0, 0, 1]), toCharacter));
    const width = (x, fallback) => Math.max(0.005, Math.min(0.25, Math.abs((x.pivot[2] - oz) * k))) || fallback;
    // Parts not named after a bone: the nearest bone of the new rig (by the part's middle).
    const R = root.GameHubWalkRig, S = root.SideScrollShapes3D;
    let nearest = () => 'spine';
    if (R && S) {
      const geo = R.geometry(R.restPose({ ...restRig, joints }), { ...restRig, joints });
      const js = S.joints(geo, { shoulder: Math.abs((arm.pivot[2] - oz) * k), hip: Math.abs((leg.pivot[2] - oz) * k) }, true);
      nearest = x => {
        const c = [0, 1, 2].map(i => (x.b.min[i] + x.b.max[i]) / 2), p = [(c[0] - ox) * k, (c[1] - ground) * k, (c[2] - oz) * k];
        let best = 'spine', bestD = Infinity;
        for (const [id, j] of Object.entries(js)) {
          const d = [j.b[0] - j.a[0], j.b[1] - j.a[1], j.b[2] - j.a[2]], l2 = d[0] * d[0] + d[1] * d[1] + d[2] * d[2] || 1;
          const t = Math.max(0, Math.min(1, ((p[0] - j.a[0]) * d[0] + (p[1] - j.a[1]) * d[1] + (p[2] - j.a[2]) * d[2]) / l2));
          const dist = Math.hypot(p[0] - j.a[0] - d[0] * t, p[1] - j.a[1] - d[1] * t, p[2] - j.a[2] - d[2] * t);
          if (dist < bestD) { bestD = dist; best = id; }
        }
        return best;
      };
    }
    return {
      rig: { ...restRig, joints }, place, k, height: headTop.y,
      shoulder: width(arm, 0.085), hip: width(leg, 0.055),
      rows: info.map(x => ({ node: x.nd.index, name: x.nd.name, bone: x.bone || nearest(x), how: x.bone ? 'name' : 'nearest' }))
    };
  }

  // The body parts for the chosen rows: each node where it was made, relative to its bone at rest.
  function partsFor(model, rows, prep, { geometry, ref } = {}) {
    const S = root.SideScrollShapes3D;
    const joints = S.joints(geometry, { shoulder: prep.shoulder, hip: prep.hip }, true);
    const out = [];
    for (const row of rows) {
      const nd = model.nodes.find(n => n.index === row.node);
      const j = row.bone && joints[row.bone];
      if (!nd || !j) continue;
      const full = M.mul(prep.place, nd.world);
      const m = M.mul(M.invert(S.boneFrame(j)), full);
      out.push(S.cleanPart({ id: S.newPartId(), name: row.name, bone: row.bone, shape: 'model', model: ref, node: nd.index, m: Array.from(m), size: 1, colour: '#ffffff' }));
    }
    return out.filter(Boolean);
  }

  // ---- Writing a .glb (the rig to model over) ---------------------------------------------------------------
  // nodes: [{name, positions Float32Array (glTF space), normals, indices Uint16Array, colour [r,g,b] sRGB}]
  function writeGLB(list, extras = {}) {
    const chunks = [], views = [], accessors = [], meshes = [], nodes = [], materials = [];
    let offset = 0;
    const add = (typed, target) => {
      const bytes = new Uint8Array(typed.buffer, typed.byteOffset, typed.byteLength);
      const pad = (4 - (bytes.length % 4)) % 4;
      chunks.push(bytes, new Uint8Array(pad));
      views.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length, ...(target ? { target } : {}) });
      offset += bytes.length + pad;
      return views.length - 1;
    };
    for (const nd of list) {
      const p = nd.positions, min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
      for (let k = 0; k < p.length; k += 3) for (let c = 0; c < 3; c++) { min[c] = Math.min(min[c], p[k + c]); max[c] = Math.max(max[c], p[k + c]); }
      const pa = accessors.push({ bufferView: add(p, 34962), componentType: 5126, count: p.length / 3, type: 'VEC3', min, max }) - 1;
      const na = accessors.push({ bufferView: add(nd.normals, 34962), componentType: 5126, count: nd.normals.length / 3, type: 'VEC3' }) - 1;
      const ia = accessors.push({ bufferView: add(nd.indices, 34963), componentType: 5123, count: nd.indices.length, type: 'SCALAR' }) - 1;
      const c = nd.colour || [0.8, 0.8, 0.8], lin = v => Math.pow(v, 2.2);
      materials.push({ name: nd.name, pbrMetallicRoughness: { baseColorFactor: [lin(c[0]), lin(c[1]), lin(c[2]), 1], metallicFactor: 0, roughnessFactor: 1 } });
      meshes.push({ name: nd.name, primitives: [{ attributes: { POSITION: pa, NORMAL: na }, indices: ia, material: materials.length - 1 }] });
      nodes.push({ name: nd.name, mesh: meshes.length - 1 });
    }
    const json = { asset: { version: '2.0', generator: 'SideScroll', ...extras }, scene: 0, scenes: [{ nodes: nodes.map((_, k) => k) }],
      nodes, meshes, materials, accessors, bufferViews: views, buffers: [{ byteLength: offset }] };
    let jsonBytes = new TextEncoder().encode(JSON.stringify(json));
    const jpad = (4 - (jsonBytes.length % 4)) % 4;
    const total = 12 + 8 + jsonBytes.length + jpad + 8 + offset;
    const out = new Uint8Array(total), dv = new DataView(out.buffer);
    dv.setUint32(0, 0x46546C67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
    dv.setUint32(12, jsonBytes.length + jpad, true); dv.setUint32(16, 0x4E4F534A, true);
    out.set(jsonBytes, 20); out.fill(0x20, 20 + jsonBytes.length, 20 + jsonBytes.length + jpad);
    let o = 20 + jsonBytes.length + jpad;
    dv.setUint32(o, offset, true); dv.setUint32(o + 4, 0x004E4942, true); o += 8;
    for (const c of chunks) { out.set(c, o); o += c.length; }
    return out.buffer;
  }

  // ---- Loading (browser) -------------------------------------------------------------------------------------
  const MODEL_ID = /^image-model-[a-z0-9-]{4,60}$/;
  function cleanRef(r) {
    if (r?.kind === 'indexeddb' && MODEL_ID.test(String(r.id))) return { kind: 'indexeddb', id: String(r.id) };
    if (r?.kind === 'bundled' && /^[a-z0-9][a-z0-9._-]{0,120}\.glb$/i.test(String(r.file))) return { kind: 'bundled', file: String(r.file) };
    return null;
  }
  const refKey = r => r ? `${r.kind}:${r.id || r.file}` : '';
  const ART_DB = () => root.SideScrollProjectStore?.artDbName?.() || 'sidescroll-animlab-art-v1';
  function idb(mode, fn) {
    return new Promise((resolve, reject) => {
      const r = indexedDB.open(ART_DB(), 1);
      r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains('atlas-images')) r.result.createObjectStore('atlas-images'); };
      r.onerror = () => reject(r.error);
      r.onsuccess = () => {
        const db = r.result, t = db.transaction('atlas-images', mode), q = fn(t.objectStore('atlas-images'));
        t.oncomplete = () => { db.close(); resolve(q?.result); };
        t.onerror = () => { db.close(); reject(t.error); };
      };
    });
  }
  async function bytesOf(ref) {
    if (ref.kind === 'indexeddb') {
      const blob = await idb('readonly', s => s.get(ref.id));
      if (!(blob instanceof Blob)) throw Error('This model is missing on this device.');
      return blob.arrayBuffer();
    }
    const assetPath = root.SideScrollAssetPath || (u => u);
    const res = await fetch(assetPath(ref.file));
    if (!res.ok) throw Error(`Could not load ${ref.file}.`);
    return res.arrayBuffer();
  }
  const cache = new Map(), listeners = new Set();
  function load(ref) {
    const clean = cleanRef(ref);
    if (!clean) return Promise.reject(Error('No model.'));
    const key = refKey(clean);
    let rec = cache.get(key);
    if (!rec) {
      rec = { model: null, error: null };
      rec.promise = bytesOf(clean).then(parse).then(model => {
        rec.model = model;
        listeners.forEach(fn => { try { fn(); } catch (_) {} });
        return model;
      }, error => { rec.error = error; throw error; });
      rec.promise.catch(() => {});
      cache.set(key, rec);
    }
    return rec.promise;
  }
  // A whole model once it has loaded, else null (and it starts loading).
  function loaded(ref) {
    const clean = cleanRef(ref);
    if (!clean) return null;
    const rec = cache.get(refKey(clean));
    if (!rec) { load(clean).catch(() => {}); return null; }
    return rec.model;
  }
  // The triangles of one node, or null while the model loads (a part then simply isn't drawn yet).
  function primsFor(ref, node) {
    const clean = cleanRef(ref);
    if (!clean) return null;
    const rec = cache.get(refKey(clean));
    if (!rec) { load(clean); return null; }
    return rec.model?.nodes.find(n => n.index === node)?.prims || null;
  }
  const urls = new Map();
  async function imageUrl(ref, index) {
    const key = `${refKey(ref)}#${index}`;
    if (urls.has(key)) return urls.get(key);
    const model = await load(ref);
    const im = model.images[index];
    if (!im) throw Error('No picture.');
    const url = URL.createObjectURL(new Blob([im.bytes], { type: im.mime }));
    urls.set(key, url);
    return url;
  }
  async function put(blobOrBuffer) {
    const blob = blobOrBuffer instanceof Blob ? blobOrBuffer : new Blob([blobOrBuffer], { type: 'model/gltf-binary' });
    const id = `image-model-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    await idb('readwrite', s => s.put(blob.type === 'model/gltf-binary' ? blob : new Blob([blob], { type: 'model/gltf-binary' }), id));
    return { kind: 'indexeddb', id };
  }
  // A model already parsed in this session (just imported) is remembered so it draws at once.
  function remember(ref, model) {
    const clean = cleanRef(ref);
    if (!clean) return;
    cache.set(refKey(clean), { model, error: null, promise: Promise.resolve(model) });
    listeners.forEach(fn => { try { fn(); } catch (_) {} });
  }

  root.SideScrollModels3D = Object.freeze({
    M, MODEL_ID, parse, boneFor, boneIn, bonesIn, toCharacter, writeGLB, prepare, rigFromModel, partsFor, smoothNormals, fileBoneName, cleanRef, refKey,
    load, loaded, primsFor, imageUrl, put, remember, onLoad: fn => listeners.add(fn), isCollisionName, sceneryNodes, summary
  });
})();
