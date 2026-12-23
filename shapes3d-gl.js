/* SideScroll 3D bodies — drawing (docs/CHARACTER_3D_OPTION.md). window.SideScrollShapes3DGL.create(gl, opts).
 *
 * Draws posed parts (SideScrollShapes3D.pose) into whatever WebGL context it is given: the game's scene (same camera,
 * depth buffer, fog, scene light and point lights — the host passes them each frame in `scene`) or a lab's preview.
 * Its fragment maths is the game's scene shader (texture × colour × light, point lights, fog, highlight), so a 3D
 * part is lit exactly like painted scenery; `shade` (0–1) adds a gentle light-and-shade from the part's normals.
 *
 * renderer.draw(items, world, scene, style)
 *   items  from SideScrollShapes3D.pose(...) (or a 3D object's parts), each {part, mesh, key, matrix}
 *   world  4×4 (Float32Array): character / object space → world
 *   scene  {view, projection, fogColor[3], fogNear, fogFar, fogAmount, fogCurve, light[3], pointPos, pointCol, pointCount}
 *   style  {tint[3], opacity, highlight, highlightColor[3], shade, lit?: {dir[3], col[3]}, setup?(gl, U)}  (lit, setup = Light Lab only)
 * create(gl, {onTextureLoad, frag?, extraUniforms?}): frag replaces the fragment shader (Light Lab's shadow variant).
 * The renderer leaves the context's program, culling and attribute arrays as it found them, apart from the
 * program in use (the caller switches back) and texture unit 0's binding.
 */
(() => {
  'use strict';
  const S = window.SideScrollShapes3D;
  if (!S) return;
  const assetPath = window.SideScrollAssetPath || (url => url);
  const ART_DB = () => window.SideScrollProjectStore?.artDbName?.() || 'sidescroll-animlab-art-v1';

  const VERT = `
    attribute vec3 aPosition;
    attribute vec3 aNormal;
    attribute vec2 aUV;
    attribute vec2 aUV2; // a baked light map's layout (second UV set); constant 0 when a mesh has none
    attribute vec3 aColor;
    uniform mat4 uModel, uView, uProjection;
    uniform float uVcLinear;
    uniform vec2 uBack;     // x: a world depth, y: how much of the depth behind it is kept (1 = all)
    uniform vec4 uMap;      // wrap: scale, offset x, offset y, unused
    uniform vec4 uFront;    // front: 1 = on, min y, max y, half z
    varying vec2 vUV;
    varying vec2 vUV2;
    varying float vDepth;
    varying vec3 vWorld;
    varying vec3 vNormal;
    varying float vMask;
    varying vec3 vColor;
    void main() {
      vColor = uVcLinear > 0.5 ? pow(aColor, vec3(1.0 / 2.2)) : aColor;
      vec4 worldPos = uModel * vec4(aPosition, 1.0);
      vec4 viewPos = uView * worldPos;
      if (uFront.x > 0.5) {
        vUV = vec2(0.5 - aPosition.z / (2.0 * uFront.w), (aPosition.y - uFront.y) / max(0.0001, uFront.z - uFront.y));
        vUV = (vUV - 0.5) / uMap.x + 0.5 + uMap.yz;
        vMask = smoothstep(0.05, 0.35, aNormal.x);
      } else {
        vUV = aUV * uMap.x + uMap.yz;
        vMask = 1.0;
      }
      vUV2 = aUV2;
      vNormal = normalize(mat3(uModel) * aNormal);
      vWorld = worldPos.xyz;
      vDepth = max(0.0, -viewPos.z);
      gl_Position = uProjection * viewPos;
      // A body among upright pictures (style.back): what is behind its middle only just goes behind it, so furniture or a
      // wall close behind never cuts through the back of its hair. Its place on screen and its own order stay the same.
      if (uBack.y < 1.0 && worldPos.z < uBack.x) {
        vec4 near = uProjection * (uView * vec4(worldPos.xy, uBack.x + (worldPos.z - uBack.x) * uBack.y, 1.0));
        gl_Position.z = near.z / near.w * gl_Position.w;
      }
    }`;
  const FRAG = `
    precision mediump float;
    uniform sampler2D uTexture;
    uniform float uHasTexture, uTexMul, uCut, uBlend;
    uniform vec3 uColour, uTint, uLight, uFogColor, uHighlightColor;
    uniform vec4 uPointPos[8];
    uniform vec4 uPointCol[8];
    uniform float uPointCount, uFogNear, uFogFar, uFogAmount, uFogCurve, uOpacity, uHighlight, uShade;
    uniform sampler2D uLightMap;
    uniform float uHasLM, uLMStrength; // a baked light map (second UV set): 0 = none (the default)
    uniform float uLit; // Light Lab only: 1 = lights shade by the surface's normal; 0 (the game) = as before
    uniform vec3 uSunDir, uSunCol;
    varying vec2 vUV;
    varying vec2 vUV2;
    varying float vDepth;
    varying vec3 vWorld;
    varying vec3 vNormal;
    varying float vMask;
    varying vec3 vColor;
    void main() {
      vec4 tex = vec4(1.0);
      float ta = 1.0;
      if (uHasTexture > 0.5) {
        vec4 t = texture2D(uTexture, vUV);
        if (uCut > 0.0 && t.a < uCut) discard; // a model's cut-out (leaves, railings)
        ta = t.a; // used only by see-through parts (glass), drawn blended
        // Outside the picture (front only, or a picture with clear parts) the part's own colour shows.
        float m = vMask * t.a * step(0.0, vUV.x) * step(vUV.x, 1.0) * step(0.0, vUV.y) * step(vUV.y, 1.0);
        // A made model's picture is multiplied by its material colour (glTF); a shape's picture sits on its colour.
        tex.rgb = uTexMul > 0.5 ? t.rgb * uColour : mix(uColour, t.rgb, m);
      } else tex.rgb = uColour;
      tex.rgb *= vColor; // a made model's vertex colours (white otherwise)
      // A baked light map holds the lighting divided by 2 (so 0.5 = unchanged); strength 0 leaves the surface as it was.
      if (uHasLM > 0.5) tex.rgb *= mix(vec3(1.0), texture2D(uLightMap, vUV2).rgb * 2.0, uLMStrength);
      float alpha = uOpacity * (uBlend > 0.5 ? ta : 1.0);
      if (alpha < 0.045) discard;
      float fogT = smoothstep(uFogNear, uFogFar, vDepth);
      float fog = pow(fogT, uFogCurve) * uFogAmount;
      vec3 light = uLight;
      vec3 lit = normalize(vNormal);
      if (!gl_FrontFacing) lit = -lit;
      if (uLit > 0.5) light += uSunCol * max(dot(lit, uSunDir), 0.0);
      for (int i = 0; i < 8; i++) {
        if (float(i) >= uPointCount) break;
        float reach = 1.0 - clamp(distance(vWorld, uPointPos[i].xyz) / max(uPointPos[i].w, 0.01), 0.0, 1.0);
        float facing = uLit > 0.5 ? max(dot(lit, normalize(uPointPos[i].xyz - vWorld)), 0.0) : 1.0;
        light += uPointCol[i].rgb * reach * reach * facing;
      }
      float shade = 1.0;
      if (uShade > 0.0) {
        float d = dot(normalize(vNormal), normalize(vec3(-0.35, 0.8, 0.5)));
        shade = mix(1.0, 0.62 + 0.48 * clamp(d * 0.5 + 0.5, 0.0, 1.0), uShade);
      }
      vec3 base = tex.rgb * uTint * light * shade;
      base = mix(base, uHighlightColor, clamp(uHighlight, 0.0, 1.0) * 0.72);
      vec3 rgb = mix(base, uFogColor, fog * (1.0 - uHighlight * 0.72));
      gl_FragColor = vec4(clamp(rgb, 0.0, 1.0), alpha);
    }`;

  const hexRgb = hex => { const n = parseInt(String(hex || '#ffffff').slice(1), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };

  // A picture for a texture reference: an object URL from the artwork database, or a published file.
  function readArtImage(id) {
    return new Promise((resolve, reject) => {
      const r = indexedDB.open(ART_DB(), 1);
      r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains('atlas-images')) r.result.createObjectStore('atlas-images'); };
      r.onerror = () => reject(r.error);
      r.onsuccess = () => {
        const db = r.result;
        try {
          const q = db.transaction('atlas-images').objectStore('atlas-images').get(id);
          q.onsuccess = () => { db.close(); q.result instanceof Blob ? resolve(URL.createObjectURL(q.result)) : reject(Error('missing')); };
          q.onerror = () => { db.close(); reject(q.error); };
        } catch (error) { db.close(); reject(error); }
      };
    });
  }
  function textureUrl(ref) {
    if (ref?.kind === 'model-image') return window.SideScrollModels3D ? window.SideScrollModels3D.imageUrl(ref.model, ref.index) : Promise.reject(Error('no models'));
    if (ref?.kind === 'indexeddb') return readArtImage(ref.id);
    if (ref?.kind === 'bundled') return Promise.resolve(assetPath(ref.file));
    return Promise.reject(Error('no picture'));
  }
  const textureKey = ref => !ref ? '' : ref.kind === 'model-image' ? `mi:${ref.model.id || ref.model.file}#${ref.index}${ref.repeat ? ':r' : ''}` : `${ref.kind}:${ref.id || ref.file}`;

  function powerOfTwo(img) {
    const side = n => Math.min(1024, 2 ** Math.round(Math.log2(Math.max(1, n))));
    const w = side(img.naturalWidth || img.width), h = side(img.naturalHeight || img.height);
    if (w === img.width && h === img.height) return img;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    c.getContext('2d').drawImage(img, 0, 0, w, h);
    return c;
  }

  function create(gl, opts = {}) {
    const compile = (type, src) => {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src); gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(sh));
      return sh;
    };
    const program = gl.createProgram();
    gl.attachShader(program, compile(gl.VERTEX_SHADER, VERT));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, opts.frag || FRAG)); // opts.frag: a lab's own variant of FRAG (light-shadow.js); the game passes none
    gl.bindAttribLocation(program, 0, 'aPosition');
    gl.bindAttribLocation(program, 1, 'aNormal');
    gl.bindAttribLocation(program, 2, 'aUV');
    gl.bindAttribLocation(program, 3, 'aColor');
    gl.bindAttribLocation(program, 4, 'aUV2');
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    const U = {};
    const uintIndices = gl.getExtension('OES_element_index_uint');
    for (const name of ['uModel', 'uView', 'uProjection', 'uMap', 'uFront', 'uTexture', 'uHasTexture', 'uTexMul', 'uCut', 'uBlend', 'uBack', 'uVcLinear', 'uColour', 'uTint', 'uLight', 'uFogColor',
      'uHighlightColor', 'uPointPos', 'uPointCol', 'uPointCount', 'uFogNear', 'uFogFar', 'uFogAmount', 'uFogCurve', 'uOpacity', 'uHighlight', 'uShade', 'uLit', 'uSunDir', 'uSunCol', 'uLightMap', 'uHasLM', 'uLMStrength', ...(opts.extraUniforms || [])]) {
      U[name] = gl.getUniformLocation(program, name);
    }

    // GPU copies of each mesh (by the mesh object, which SideScrollShapes3D caches by its shape numbers).
    const buffers = new WeakMap();
    function buffersFor(mesh) {
      let b = buffers.get(mesh);
      if (b) return b;
      const n = mesh.positions.length / 3, data = new Float32Array(n * 11), cols = mesh.colours;
      let minY = Infinity, maxY = -Infinity, maxZ = 0;
      for (let i = 0; i < n; i++) {
        data.set(mesh.positions.subarray(i * 3, i * 3 + 3), i * 11);
        data.set(mesh.normals.subarray(i * 3, i * 3 + 3), i * 11 + 3);
        data.set(mesh.uvs.subarray(i * 2, i * 2 + 2), i * 11 + 6);
        if (cols) data.set(cols.subarray(i * 3, i * 3 + 3), i * 11 + 8); else data.fill(1, i * 11 + 8, i * 11 + 11);
        const y = mesh.positions[i * 3 + 1], z = Math.abs(mesh.positions[i * 3 + 2]);
        if (y < minY) minY = y; if (y > maxY) maxY = y; if (z > maxZ) maxZ = z;
      }
      const vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      const ibo = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
      let uvbo = null;
      if (mesh.uvs2) { uvbo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, uvbo); gl.bufferData(gl.ARRAY_BUFFER, mesh.uvs2, gl.STATIC_DRAW); }
      b = { vbo, ibo, uvbo, count: mesh.indices.length, type: mesh.indices instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, minY, maxY, maxZ: maxZ || 0.01 };
      buffers.set(mesh, b);
      return b;
    }

    // Pictures: loaded once per reference; until then (or if missing) the part shows its colour.
    const textures = new Map();
    const redraw = typeof opts.onTextureLoad === 'function' ? opts.onTextureLoad : () => {};
    // A picture is see-through (glass) when a good share of its pixels are neither clear nor solid; a leaf or railing
    // cut-out has only a thin soft edge, so it stays a cut-out.
    function scanTranslucent(img) {
      try {
        const k = Math.min(1, 64 / Math.max(img.naturalWidth, img.naturalHeight)), w = Math.max(1, Math.round(img.naturalWidth * k)), h = Math.max(1, Math.round(img.naturalHeight * k));
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, w, h);
        const d = x.getImageData(0, 0, w, h).data; let mid = 0;
        for (let i = 3; i < d.length; i += 4) if (d[i] > 12 && d[i] < 243) mid++;
        return mid / (w * h) > 0.1;
      } catch (e) { return false; }
    }
    const isGlass = item => !!(item.blend && item.image && textures.get(textureKey(item.image))?.translucent);
    function textureFor(ref) {
      const key = textureKey(ref);
      if (!key) return null;
      let rec = textures.get(key);
      if (!rec) {
        rec = { tex: null };
        textures.set(key, rec);
        textureUrl(ref).then(url => new Promise((resolve, reject) => {
          const img = new Image();
          img.onload = () => resolve(img); img.onerror = reject; img.src = url;
        })).then(img => {
          const tex = gl.createTexture();
          gl.bindTexture(gl.TEXTURE_2D, tex);
          gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
          gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
          // A repeating picture needs power-of-two sides in WebGL 1 (then mipmaps stop it shimmering far off).
          const repeat = !!ref.repeat;
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, repeat ? powerOfTwo(img) : img);
          if (repeat) gl.generateMipmap(gl.TEXTURE_2D);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, repeat ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
          rec.translucent = scanTranslucent(img);
          rec.tex = tex;
          redraw();
        }).catch(() => { rec.failed = true; });
      }
      return rec.tex;
    }

    const NO_POINTS = new Float32Array(32);
    function draw(items, world, scene, style = {}) {
      if (!items || !items.length) return;
      const prevProgram = gl.getParameter(gl.CURRENT_PROGRAM);
      const cull = gl.isEnabled(gl.CULL_FACE);
      const attr2 = gl.getVertexAttrib(2, gl.VERTEX_ATTRIB_ARRAY_ENABLED), attr3 = gl.getVertexAttrib(3, gl.VERTEX_ATTRIB_ARRAY_ENABLED);
      const attrOn = [gl.getVertexAttrib(0, gl.VERTEX_ATTRIB_ARRAY_ENABLED), gl.getVertexAttrib(1, gl.VERTEX_ATTRIB_ARRAY_ENABLED)];
      gl.useProgram(program);
      for (let i = 0; i < 4; i++) gl.enableVertexAttribArray(i);
      gl.uniformMatrix4fv(U.uView, false, scene.view);
      gl.uniformMatrix4fv(U.uProjection, false, scene.projection);
      const fc = scene.fogColor || [1, 1, 1], light = scene.light || [1, 1, 1];
      gl.uniform3f(U.uFogColor, fc[0], fc[1], fc[2]);
      gl.uniform1f(U.uFogNear, scene.fogNear ?? 1e6);
      gl.uniform1f(U.uFogFar, scene.fogFar ?? 1e6 + 1);
      gl.uniform1f(U.uFogAmount, scene.fogAmount || 0);
      gl.uniform1f(U.uFogCurve, scene.fogCurve || 1);
      gl.uniform3f(U.uLight, light[0], light[1], light[2]);
      gl.uniform4fv(U.uPointPos, scene.pointPos || NO_POINTS);
      gl.uniform4fv(U.uPointCol, scene.pointCol || NO_POINTS);
      gl.uniform1f(U.uPointCount, scene.pointCount || 0);
      const tint = style.tint || [1, 1, 1], hc = style.highlightColor || [1, 0.18, 0.48];
      gl.uniform3f(U.uTint, tint[0], tint[1], tint[2]);
      gl.uniform3f(U.uHighlightColor, hc[0], hc[1], hc[2]);
      gl.uniform1f(U.uHighlight, style.highlight || 0);
      gl.uniform1f(U.uOpacity, style.opacity ?? 1);
      gl.uniform1f(U.uShade, style.shade || 0);
      gl.uniform2f(U.uBack, style.back ? style.back.z : 0, style.back ? style.back.keep : 1);
      const sun = style.lit; // {dir[3], col[3]}: Light Lab's sun and normal-shaded lights (the game never sets it)
      gl.uniform1f(U.uLit, sun ? 1 : 0);
      gl.uniform3f(U.uSunDir, sun ? sun.dir[0] : 0, sun ? sun.dir[1] : 1, sun ? sun.dir[2] : 0);
      gl.uniform3f(U.uSunCol, sun ? sun.col[0] : 0, sun ? sun.col[1] : 0, sun ? sun.col[2] : 0);
      gl.uniform1i(U.uTexture, 0);
      gl.uniform1i(U.uLightMap, 1);
      gl.uniform1f(U.uHasLM, 0);
      const attr4 = gl.getVertexAttrib(4, gl.VERTEX_ATTRIB_ARRAY_ENABLED);
      gl.disableVertexAttribArray(4); gl.vertexAttrib2f(4, 0, 0);
      gl.activeTexture(gl.TEXTURE0);
      if (typeof style.setup === 'function') { style.setup(gl, U); gl.activeTexture(gl.TEXTURE0); } // a lab's extra uniforms / textures
      // A mirrored placement (a flipped scene object, a mirrored model part) turns triangles inside out: swap
      // which side is the front.
      const det3 = m => m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5]);
      const frontWas = gl.getParameter(gl.FRONT_FACE);
      const run = (list, blended) => { for (const item of list) {
        if (item.mesh.indices instanceof Uint32Array && !uintIndices) continue; // too big for this device
        const p = item.part, b = buffersFor(item.mesh);
        gl.bindBuffer(gl.ARRAY_BUFFER, b.vbo);
        gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 44, 0);
        gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 44, 12);
        gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 44, 24);
        gl.vertexAttribPointer(3, 3, gl.FLOAT, false, 44, 32);
        // A baked light map on a model part: its picture on unit 1 and the second UV set, once the picture has loaded.
        let lm = null;
        if (item.lightmap && b.uvbo) lm = textureFor(item.lightmap);
        gl.uniform1f(U.uHasLM, lm ? 1 : 0);
        if (lm) {
          gl.uniform1f(U.uLMStrength, item.lightmapStrength ?? 1);
          gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, lm); gl.activeTexture(gl.TEXTURE0);
          gl.bindBuffer(gl.ARRAY_BUFFER, b.uvbo); gl.vertexAttribPointer(4, 2, gl.FLOAT, false, 8, 0); gl.enableVertexAttribArray(4);
          gl.bindBuffer(gl.ARRAY_BUFFER, b.vbo);
        } else gl.disableVertexAttribArray(4);
        gl.uniform1f(U.uVcLinear, item.linear ? 1 : 0);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b.ibo);
        const model = S.M.mul(world, item.matrix);
        gl.frontFace(det3(model) < 0 ? gl.CW : gl.CCW);
        gl.uniformMatrix4fv(U.uModel, false, model);
        let c = hexRgb(p.colour);
        if (item.colour) c = [c[0] * item.colour[0], c[1] * item.colour[1], c[2] * item.colour[2]];
        gl.uniform3f(U.uColour, c[0], c[1], c[2]);
        const tex = item.image ? textureFor(item.image) : (p.texture ? textureFor(p.texture) : null);
        gl.uniform1f(U.uHasTexture, tex ? 1 : 0);
        gl.uniform1f(U.uTexMul, item.image ? 1 : 0);
        gl.uniform1f(U.uCut, !blended && item.image && item.cut ? item.cut : 0);
        gl.uniform1f(U.uBlend, blended ? 1 : 0);
        if (tex) gl.bindTexture(gl.TEXTURE_2D, tex);
        const front = tex && !item.image && p.map === 'front';
        if (item.image) gl.uniform4f(U.uMap, 1, 0, 0, 0);
        else gl.uniform4f(U.uMap, p.mapScale || 1, p.mapX || 0, p.mapY || 0, 0);
        gl.uniform4f(U.uFront, front ? 1 : 0, b.minY, b.maxY, b.maxZ);
        // Closed shapes hide their insides; an open cone shows both sides.
        // Made models are drawn from both sides (exports often have open or flipped surfaces).
        if (p.shape === 'cone' || p.shape === 'model') gl.disable(gl.CULL_FACE); else { gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); }
        gl.drawElements(gl.TRIANGLES, b.count, b.type, 0);
      } };
      // See-through parts (glass: `style.glass`, only the game asks) are drawn after the solid ones, far to near, without writing depth.
      const glass = style.glass ? items.filter(isGlass) : [];
      run(glass.length ? items.filter(i => !isGlass(i)) : items, false);
      if (glass.length) {
        const depthOf = it => {
          const m = S.M.mul(scene.view, S.M.mul(world, it.matrix)), ps = it.mesh.positions;
          if (!it.mesh._mid) { let a = [1e9, 1e9, 1e9], z = [-1e9, -1e9, -1e9]; for (let i = 0; i < ps.length; i += 3) for (let k = 0; k < 3; k++) { a[k] = Math.min(a[k], ps[i + k]); z[k] = Math.max(z[k], ps[i + k]); } it.mesh._mid = a.map((v, k) => (v + z[k]) / 2); }
          const c = it.mesh._mid; return m[2] * c[0] + m[6] * c[1] + m[10] * c[2] + m[14]; // view-space z (more negative = further)
        };
        const blendWas = gl.isEnabled(gl.BLEND), maskWas = gl.getParameter(gl.DEPTH_WRITEMASK), fn = [gl.getParameter(gl.BLEND_SRC_RGB), gl.getParameter(gl.BLEND_DST_RGB), gl.getParameter(gl.BLEND_SRC_ALPHA), gl.getParameter(gl.BLEND_DST_ALPHA)];
        gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
        run(glass.map(it => [depthOf(it), it]).sort((a, b) => a[0] - b[0]).map(e => e[1]), true);
        gl.depthMask(maskWas); gl.blendFuncSeparate(fn[0], fn[1], fn[2], fn[3]); if (!blendWas) gl.disable(gl.BLEND);
      }
      gl.frontFace(frontWas);
      if (cull) gl.enable(gl.CULL_FACE); else gl.disable(gl.CULL_FACE);
      gl.disableVertexAttribArray(4); if (attr4) gl.enableVertexAttribArray(4);
      if (!attr2) gl.disableVertexAttribArray(2);
      if (!attr3) gl.disableVertexAttribArray(3);
      for (let i = 0; i < 2; i++) if (!attrOn[i]) gl.disableVertexAttribArray(i);
      gl.useProgram(prevProgram);
    }
    return { draw, textureFor, program, buffersFor, uintIndices: !!uintIndices };
  }

  // Orthographic side view for lab previews: rig units → canvas pixels (x right, y down), with depth.
  function orthoView(canvasW, canvasH, view) {
    // view: {cx, groundY, scale (px per rig unit), flipX?}
    const sx = 2 * view.scale / canvasW, sy = 2 * view.scale / canvasH;
    const tx = (view.cx / canvasW) * 2 - 1, ty = 1 - (view.groundY / canvasH) * 2;
    return {
      view: S.M.ident(),
      // z: −10 … 10 rig units into clip space (nearer = larger z = drawn in front).
      projection: new Float32Array([sx, 0, 0, 0, 0, sy, 0, 0, 0, 0, -0.05, 0, tx, ty, 0, 1])
    };
  }

  window.SideScrollShapes3DGL = Object.freeze({ create, orthoView, hexRgb, textureUrl, FRAG, VERT });
})();
