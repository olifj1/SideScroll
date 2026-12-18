/* SideScroll — shadows for the Light Lab (window.SideScrollLightShadow). Browser only, lab only: the game never loads it.
 *
 * create(gl, {onTextureLoad}) → {draw, depthFor, invalidate, ...}
 *   draw(items, {view, projection, setup, lit, shadows, shade, target, span})
 *     Draws a posed 3D object lit by a lights3d.js setup, with shadows: one pass for the ambient fill, then one added pass per
 *     light (the sun with an orthographic shadow map, each point light with a cube shadow map), using the game's own fragment
 *     shader with the lights block swapped (shapes3d-gl.js `create(gl, {frag})`), so materials look exactly as in the game.
 *     Shadow maps are kept per light and made again only when that light (or the object, `invalidate()`) changes.
 *   Depth is packed into RGBA8 (WebGL 1 on an iPhone has no portable depth texture) and read back with highp floats.
 *   `bakeKit` is what the baker (light-bake.js) shares: the GLSL chunk, matrices and the shadow-map makers.
 */
(() => {
  'use strict';
  const GLM = window.SideScrollShapes3DGL, S = window.SideScrollShapes3D;
  if (!GLM || !S) return;
  const SUN_SIZE = 1024, CUBE_SIZE = 256;

  // ---- tiny matrix helpers (column-major, like the rest of the engine) -----------------------------------------------------
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  function lookAt(eye, target, up) {
    const f = norm(sub(target, eye)), r = norm(cross(f, up)), u = cross(r, f);
    return new Float32Array([r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, -dot(r, eye), -dot(u, eye), dot(f, eye), 1]);
  }
  const ortho = (h, near, far) => new Float32Array([1 / h, 0, 0, 0, 0, 1 / h, 0, 0, 0, 0, -2 / (far - near), 0, 0, 0, -(far + near) / (far - near), 1]);
  function perspective90(near, far) { return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0]); }
  // The six cube faces: look direction and up, as OpenGL's cube maps expect.
  const FACES = [[[1, 0, 0], [0, -1, 0]], [[-1, 0, 0], [0, -1, 0]], [[0, 1, 0], [0, 0, 1]], [[0, -1, 0], [0, 0, -1]], [[0, 0, 1], [0, -1, 0]], [[0, 0, -1], [0, -1, 0]]];

  // The sun's view of the object: from `dir` (towards the sun) across a sphere of radius `span` about `target`.
  function sunMatrix(dir, target, span) {
    const R = span * 1.08, eye = [target[0] + dir[0] * R * 2, target[1] + dir[1] * R * 2, target[2] + dir[2] * R * 2];
    const up = Math.abs(dir[1]) > 0.97 ? [0, 0, 1] : [0, 1, 0];
    return S.M.mul(ortho(R, R * 0.5, R * 3.5), lookAt(eye, target, up));
  }

  // ---- shaders --------------------------------------------------------------------------------------------------------------
  const PACK = `
    vec4 packD(float d) {
      d = clamp(d, 0.0, 0.99999);
      vec4 e = fract(d * vec4(1.0, 255.0, 65025.0, 16581375.0));
      e -= e.yzww * vec4(1.0 / 255.0, 1.0 / 255.0, 1.0 / 255.0, 0.0);
      return e;
    }
    float unpackD(vec4 c) { return dot(c, vec4(1.0, 1.0 / 255.0, 1.0 / 65025.0, 1.0 / 16581375.0)); }`;
  const DEPTH_VERT = `
    attribute vec3 aPosition;
    uniform mat4 uModel, uVP;
    varying vec3 vWorld;
    varying float vDepth;
    void main() {
      vec4 w = uModel * vec4(aPosition, 1.0);
      vWorld = w.xyz;
      gl_Position = uVP * w;
      vDepth = gl_Position.z / gl_Position.w * 0.5 + 0.5;
    }`;
  const DEPTH_FRAG = `
    precision highp float;
    uniform float uMode, uFar;
    uniform vec3 uLightPos;
    varying vec3 vWorld;
    varying float vDepth;
    ${PACK}
    void main() { gl_FragColor = packD(uMode > 0.5 ? length(vWorld - uLightPos) / uFar : vDepth); }`;
  // The game's fragment shader with the lights block replaced by one light per pass, with its shadow.
  const SHADOW_DECLS = `
    uniform sampler2D uSunShadow;
    uniform samplerCube uPointShadow;
    uniform mat4 uSunMat;
    uniform vec3 uShadowParams; // x softness, y normal offset (m), z the point map's far distance (m)
    uniform float uShadowOn, uPass; // pass 0 = ambient, 1 = sun, 2 = point light
    ${PACK}
    float sunVis(vec3 n) {
      if (uShadowOn < 0.5) return 1.0;
      vec4 sp = uSunMat * vec4(vWorld + n * uShadowParams.y, 1.0);
      vec3 c = sp.xyz / sp.w * 0.5 + 0.5;
      if (c.x < 0.0 || c.x > 1.0 || c.y < 0.0 || c.y > 1.0 || c.z > 1.0) return 1.0;
      float v = 0.0;
      for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) {
        float d = unpackD(texture2D(uSunShadow, c.xy + vec2(float(i), float(j)) * uShadowParams.x));
        v += (c.z - 0.0025 > d) ? 0.0 : 1.0;
      }
      return v / 9.0;
    }
    float tap(vec3 L, float dist) { return (dist - 0.006 > unpackD(textureCube(uPointShadow, L))) ? 0.0 : 1.0; }
    float pointVis(vec3 n) {
      if (uShadowOn < 0.5) return 1.0;
      vec3 L = vWorld + n * uShadowParams.y - uPointPos[0].xyz;
      float len = length(L), dist = len / uShadowParams.z, r = uShadowParams.x * len;
      float v = tap(L, dist);
      v += tap(L + vec3(r, 0.0, 0.0), dist); v += tap(L - vec3(r, 0.0, 0.0), dist);
      v += tap(L + vec3(0.0, r, 0.0), dist); v += tap(L - vec3(0.0, r, 0.0), dist);
      v += tap(L + vec3(0.0, 0.0, r), dist); v += tap(L - vec3(0.0, 0.0, r), dist);
      return v / 7.0;
    }`;
  const LIGHT_BLOCK = `vec3 light = uLight;
      vec3 lit = normalize(vNormal);
      if (!gl_FrontFacing) lit = -lit;
      if (uPass > 0.5 && uPass < 1.5) {
        light += uSunCol * max(dot(lit, uSunDir), 0.0) * sunVis(lit);
      } else if (uPass > 1.5) {
        vec3 toL = uPointPos[0].xyz - vWorld;
        float reach = 1.0 - clamp(length(toL) / max(uPointPos[0].w, 0.01), 0.0, 1.0);
        light += uPointCol[0].rgb * reach * reach * max(dot(lit, normalize(toL)), 0.0) * pointVis(lit);
      }
      float shade = 1.0;`;
  function variantFrag() {
    let f = GLM.FRAG;
    f = f.replace('precision mediump float;', 'precision highp float;');
    f = f.replace('    void main() {', `${SHADOW_DECLS}\n    void main() {`);
    f = f.replace(/vec3 light = uLight;[\s\S]*?float shade = 1\.0;/, LIGHT_BLOCK);
    if (!f.includes('sunVis(lit)')) throw Error('The 3D shader changed; Light Lab\'s shadow variant needs updating.');
    return f;
  }
  const EXTRA = ['uSunShadow', 'uPointShadow', 'uSunMat', 'uShadowParams', 'uShadowOn', 'uPass'];

  function create(gl, opts = {}) {
    const compile = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s)); return s; };
    const renderer = GLM.create(gl, { onTextureLoad: opts.onTextureLoad, frag: variantFrag(), extraUniforms: EXTRA });
    const depthProg = gl.createProgram();
    gl.attachShader(depthProg, compile(gl.VERTEX_SHADER, DEPTH_VERT));
    gl.attachShader(depthProg, compile(gl.FRAGMENT_SHADER, DEPTH_FRAG));
    gl.bindAttribLocation(depthProg, 0, 'aPosition');
    gl.linkProgram(depthProg);
    if (!gl.getProgramParameter(depthProg, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(depthProg));
    const DU = {};
    for (const n of ['uModel', 'uVP', 'uMode', 'uFar', 'uLightPos']) DU[n] = gl.getUniformLocation(depthProg, n);

    const makeTexture = (target, size, faces) => {
      const tex = gl.createTexture();
      gl.bindTexture(target, tex);
      for (const t of faces) gl.texImage2D(t, 0, gl.RGBA, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(target, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(target, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return tex;
    };
    const fbo = gl.createFramebuffer();
    const rbs = new Map();
    const depthBuffer = size => { let r = rbs.get(size); if (!r) { r = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, size, size); rbs.set(size, r); } return r; };
    const dummy2D = makeTexture(gl.TEXTURE_2D, 1, [gl.TEXTURE_2D]);
    const dummyCube = makeTexture(gl.TEXTURE_CUBE_MAP, 1, [0, 1, 2, 3, 4, 5].map(i => gl.TEXTURE_CUBE_MAP_POSITIVE_X + i));

    // Draw every mesh's depth with `vp`: into whatever framebuffer / viewport the caller set. mode 0 = ortho depth, 1 = distance from lightPos.
    function depthPass(items, vp, mode, lightPos, far) {
      const prev = gl.getParameter(gl.CURRENT_PROGRAM), cull = gl.isEnabled(gl.CULL_FACE), on0 = gl.getVertexAttrib(0, gl.VERTEX_ATTRIB_ARRAY_ENABLED);
      gl.useProgram(depthProg);
      gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true);
      gl.clearColor(1, 1, 1, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enableVertexAttribArray(0);
      gl.uniformMatrix4fv(DU.uVP, false, vp);
      gl.uniform1f(DU.uMode, mode); gl.uniform1f(DU.uFar, far || 1); gl.uniform3f(DU.uLightPos, lightPos[0], lightPos[1], lightPos[2]);
      for (const item of items) {
        if (item.mesh.indices instanceof Uint32Array && !renderer.uintIndices) continue;
        const b = renderer.buffersFor(item.mesh);
        gl.bindBuffer(gl.ARRAY_BUFFER, b.vbo);
        gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 44, 0);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b.ibo);
        gl.uniformMatrix4fv(DU.uModel, false, item.matrix);
        gl.drawElements(gl.TRIANGLES, b.count, b.type, 0);
      }
      if (!on0) gl.disableVertexAttribArray(0);
      if (cull) gl.enable(gl.CULL_FACE);
      gl.useProgram(prev);
    }
    function renderSun(items, dir, target, span, size = SUN_SIZE) {
      const tex = makeTexture(gl.TEXTURE_2D, size, [gl.TEXTURE_2D]), m = sunMatrix(dir, target, span);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depthBuffer(size));
      gl.viewport(0, 0, size, size);
      depthPass(items, m, 0, [0, 0, 0], 1);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return { tex, matrix: m, size };
    }
    function renderCube(items, pos, far, size = CUBE_SIZE) {
      const tex = makeTexture(gl.TEXTURE_CUBE_MAP, size, FACES.map((_, i) => gl.TEXTURE_CUBE_MAP_POSITIVE_X + i));
      const proj = perspective90(Math.max(0.02, far * 0.002), far);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depthBuffer(size));
      gl.viewport(0, 0, size, size);
      FACES.forEach(([d, up], i) => {
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + i, tex, 0);
        depthPass(items, S.M.mul(proj, lookAt(pos, [pos[0] + d[0], pos[1] + d[1], pos[2] + d[2]], up)), 1, pos, far);
      });
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return { tex, far, size };
    }

    // Shadow maps kept per light.
    const maps = new Map();
    let epoch = 0;
    const invalidate = () => { epoch++; };
    function forget(id) { const m = maps.get(id); if (m) { gl.deleteTexture(m.tex); maps.delete(id); } }
    function mapFor(items, l, target, span) {
      const key = `${epoch}|${l.type}|${l.type === 'sun' ? `${l.yaw},${l.elev}` : `${l.x},${l.y},${l.z}`}|${span}|${items.length}`;
      let m = maps.get(l.id);
      if (m && m.key === key) return m;
      if (m) gl.deleteTexture(m.tex);
      if (l.type === 'sun') m = { ...renderSun(items, window.SideScrollLights3D.sunDirection(l), target, span), key };
      else m = { ...renderCube(items, [l.x, l.y, l.z], pointFar(l, target, span)), key };
      maps.set(l.id, m);
      return m;
    }
    const pointFar = (l, target, span) => Math.hypot(l.x - target[0], l.y - target[1], l.z - target[2]) + span * 1.2;

    function draw(items, o) {
      const L = window.SideScrollLights3D, setup = L.cleanSetup(o.setup), canvasVP = gl.getParameter(gl.VIEWPORT);
      const lights = o.lit ? setup.lights : [];
      const shadows = !!(o.lit && o.shadows && setup.shadows);
      const live = new Set(lights.map(l => l.id));
      for (const id of [...maps.keys()]) if (!live.has(id) || !shadows) forget(id);
      // Shadow maps first (they change the framebuffer and viewport).
      const made = shadows ? lights.map(l => mapFor(items, l, o.target, o.span)) : [];
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(canvasVP[0], canvasVP[1], canvasVP[2], canvasVP[3]);
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true);
      const bias = Math.max(0.005, o.span * 0.02);
      const pass = (scene, style, kind, map, l) => renderer.draw(items, S.M.ident(), scene, { ...style, setup: (g, U) => {
        g.uniform1f(U.uPass, kind); g.uniform1f(U.uShadowOn, map ? 1 : 0);
        g.uniform1i(U.uSunShadow, 2); g.uniform1i(U.uPointShadow, 3);
        g.activeTexture(g.TEXTURE2); g.bindTexture(g.TEXTURE_2D, map && l.type === 'sun' ? map.tex : dummy2D);
        g.activeTexture(g.TEXTURE3); g.bindTexture(g.TEXTURE_CUBE_MAP, map && l.type === 'point' ? map.tex : dummyCube);
        if (map && l.type === 'sun') { g.uniformMatrix4fv(U.uSunMat, false, map.matrix); g.uniform3f(U.uShadowParams, l.soft * 3 / map.size, bias, 1); }
        else if (map) g.uniform3f(U.uShadowParams, l.soft * 0.04, bias, map.far);
        else { g.uniformMatrix4fv(U.uSunMat, false, S.M.ident()); g.uniform3f(U.uShadowParams, 0, 0, 1); }
      } });
      const base = { view: o.view, projection: o.projection, fogAmount: 0 };
      const u = L.uniforms(setup);
      // Ambient (or, with lights off, the plain object as in the game).
      gl.disable(gl.BLEND);
      pass({ ...base, light: o.lit ? u.ambient : [1, 1, 1] }, { shade: o.lit ? 0 : o.shade }, 0, null, null);
      if (!o.lit) return;
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      lights.forEach((l, i) => {
        const col = L.lightColour(l);
        if (l.type === 'sun') {
          const dir = L.sunDirection(l);
          pass({ ...base, light: [0, 0, 0] }, { shade: 0, lit: { dir, col } }, 1, made[i], l);
        } else {
          const pos = new Float32Array(32), pc = new Float32Array(32);
          pos.set([l.x, l.y, l.z, l.radius]); pc.set([col[0], col[1], col[2], 1]);
          pass({ ...base, light: [0, 0, 0], pointPos: pos, pointCol: pc, pointCount: 1 }, { shade: 0, lit: { dir: [0, 1, 0], col: [0, 0, 0] } }, 2, made[i], l);
        }
      });
      gl.disable(gl.BLEND);
    }
    return { draw, invalidate, renderer, renderSun, renderCube, depthPass, forget, textureFor: renderer.textureFor };
  }

  window.SideScrollLightShadow = Object.freeze({ create, sunMatrix, lookAt, ortho, perspective90, FACES, PACK, SUN_SIZE, CUBE_SIZE });
})();
