/* SideScroll ground shadow for 3D bodies (3D PR 6). window.SideScrollShadow3D.
 *
 * Not a lit shadow: the posed body is squashed straight down (or slanted by `lean` / `back`) onto the ground, drawn as a
 * white silhouette into a small offscreen texture seen from above, and that texture is laid on a flat plane at the
 * character's ground height, softened and darkened. So the shadow is the body's real footprint — feet, legs, a held box
 * — and follows every animation, with no light needed. It stays on the ground during a jump and grows lighter and softer as the body rises.
 *
 * Settings (body3d.shadow, shapes3d.js cleanShadow): {on, strength 0–1, softness 0–1, lean −1…1 (sideways), back −1…1
 * (towards / away from the camera), fade (× the body's height: the jump height at which it is lightest, ¼)}.
 *
 * create(gl, renderer) → {draw(items, world, scene, {ground, height, x, z, settings})}; renderer = a shapes3d-gl renderer
 * (its vertex buffers are reused). Draw it before the body (it doesn't write depth).
 */
(() => {
  'use strict';
  const SIZE = 128;

  // Pass 1: the body from above, squashed onto the ground plane (slanted by uSkew), into the shadow texture.
  const CASTER_VERT = `
    attribute vec3 aPosition;
    uniform mat4 uModel;
    uniform vec2 uSkew;      // x / z moved per metre above the ground
    uniform vec3 uCentre;    // the texture's middle (x, ground, z)
    uniform float uHalf;     // half the texture's width in metres
    void main() {
      vec4 w = uModel * vec4(aPosition, 1.0);
      float h = max(0.0, w.y - uCentre.y);
      vec2 p = (vec2(w.x, w.z) + uSkew * h - uCentre.xz) / uHalf;
      gl_Position = vec4(p, 0.0, 1.0);
    }`;
  const CASTER_FRAG = `
    precision mediump float;
    void main() { gl_FragColor = vec4(1.0); }`;

  // Pass 2: a flat square on the ground, darkened where the texture is white, softened by a small blur.
  const PLANE_VERT = `
    attribute vec2 aCorner;  // −1…1
    uniform mat4 uView, uProjection;
    uniform vec3 uCentre;
    uniform float uHalf, uDepthZ;
    varying vec2 vUV;
    varying float vDepth;
    void main() {
      vec4 world = vec4(uCentre.x + aCorner.x * uHalf, uCentre.y, uCentre.z + aCorner.y * uHalf, 1.0);
      vec4 viewPos = uView * world;
      vDepth = max(0.0, -viewPos.z);
      vUV = aCorner * 0.5 + 0.5;
      vec4 clip = uProjection * viewPos;
      // The floor in a side-scroller is often painted on an upright surface at the path, which would hide the half of a
      // flat shadow behind it. So the shadow keeps its flat shape on screen but takes the depth of an upright sheet just
      // in front of the character: the painted floor and backdrop never cover it, things nearer the camera still do.
      vec4 sheet = uProjection * (uView * vec4(world.x, world.y, uDepthZ, 1.0));
      gl_Position = vec4(clip.xy, sheet.z / sheet.w * clip.w, clip.w);
    }`;
  const PLANE_FRAG = `
    precision mediump float;
    uniform sampler2D uShadow;
    uniform float uStrength, uSoft, uFogNear, uFogFar, uFogAmount, uFogCurve;
    uniform vec3 uColour;
    varying vec2 vUV;
    varying float vDepth;
    void main() {
      float s = 0.0;
      // 13 taps in two rings: soft edges without a separate blur pass.
      s += texture2D(uShadow, vUV).a * 0.2;
      for (int i = 0; i < 6; i++) {
        float a = float(i) * 1.0472;
        vec2 d = vec2(cos(a), sin(a)) * uSoft;
        s += texture2D(uShadow, vUV + d * 0.5).a * 0.08;
        s += texture2D(uShadow, vUV + d).a * 0.0533;
      }
      // Fade out at the square's edge so nothing is ever cut off sharply.
      vec2 e = abs(vUV - 0.5) * 2.0;
      s *= 1.0 - smoothstep(0.82, 1.0, max(e.x, e.y));
      float fog = pow(smoothstep(uFogNear, uFogFar, vDepth), uFogCurve) * uFogAmount;
      float a = clamp(s, 0.0, 1.0) * uStrength * (1.0 - fog);
      if (a < 0.004) discard;
      gl_FragColor = vec4(uColour, a);
    }`;

  function compile(gl, vs, fs, attrs) {
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s)); return s; };
    const p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
    attrs.forEach((a, i) => gl.bindAttribLocation(p, i, a));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
    const U = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const u = gl.getActiveUniform(p, i); U[u.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(p, u.name); }
    return { p, U };
  }

  function create(gl, renderer) {
    const caster = compile(gl, CASTER_VERT, CASTER_FRAG, ['aPosition']);
    const plane = compile(gl, PLANE_VERT, PLANE_FRAG, ['aCorner']);
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, SIZE, SIZE, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const M = window.SideScrollShapes3D.M;

    // items / world: as for renderer.draw. at = {ground (world y), height (body's height in world units), x, z, lift (how far
    // the body is above the ground now)}; settings: the body's shadow settings.
    function draw(items, world, scene, at, settings) {
      if (!settings?.on || !(settings.strength > 0)) return;
      const lift = Math.max(0, at.lift || 0), fadeAt = Math.max(0.05, (settings.fade || 1.2) * at.height);
      // Lighter (never quite gone) the higher the body is: lighter by ¾ at `fade` × its height.
      const strength = settings.strength * (1 - 0.5 * Math.min(1, lift / fadeAt));
      if (strength < 0.01) return;
      const skew = [settings.lean || 0, -(settings.back || 0)];
      const half = at.height * (0.55 + 0.6 * Math.max(Math.abs(skew[0]), Math.abs(skew[1]))) + lift * 0.3;
      const centre = [at.x + skew[0] * at.height * 0.35, at.ground, at.z + skew[1] * at.height * 0.35];

      // Keep what the scene had bound.
      const prev = {
        fbo: gl.getParameter(gl.FRAMEBUFFER_BINDING), vp: gl.getParameter(gl.VIEWPORT), program: gl.getParameter(gl.CURRENT_PROGRAM),
        blend: gl.isEnabled(gl.BLEND), depth: gl.isEnabled(gl.DEPTH_TEST), cull: gl.isEnabled(gl.CULL_FACE),
        mask: gl.getParameter(gl.DEPTH_WRITEMASK), offset: gl.isEnabled(gl.POLYGON_OFFSET_FILL),
        clear: gl.getParameter(gl.COLOR_CLEAR_VALUE), array: gl.getParameter(gl.ARRAY_BUFFER_BINDING),
        attr: [0, 1, 2, 3].map(i => gl.getVertexAttrib(i, gl.VERTEX_ATTRIB_ARRAY_ENABLED)),
        tex: gl.getParameter(gl.TEXTURE_BINDING_2D), unit: gl.getParameter(gl.ACTIVE_TEXTURE),
        src: gl.getParameter(gl.BLEND_SRC_RGB), dst: gl.getParameter(gl.BLEND_DST_RGB)
      };
      // Pass 1: the silhouette from above.
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.viewport(0, 0, SIZE, SIZE);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
      gl.useProgram(caster.p);
      gl.uniform2f(caster.U.uSkew, skew[0], skew[1]);
      gl.uniform3f(caster.U.uCentre, centre[0], centre[1], centre[2]);
      gl.uniform1f(caster.U.uHalf, half);
      for (let i = 1; i < 4; i++) gl.disableVertexAttribArray(i);
      gl.enableVertexAttribArray(0);
      for (const item of items) {
        if (item.mesh.indices instanceof Uint32Array && !renderer.uintIndices) continue;
        const b = renderer.buffersFor(item.mesh);
        gl.bindBuffer(gl.ARRAY_BUFFER, b.vbo);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b.ibo);
        gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 44, 0);
        gl.uniformMatrix4fv(caster.U.uModel, false, M.mul(world, item.matrix));
        gl.drawElements(gl.TRIANGLES, b.count, b.type, 0);
      }
      // Pass 2: the shadow on the ground.
      gl.bindFramebuffer(gl.FRAMEBUFFER, prev.fbo);
      gl.viewport(prev.vp[0], prev.vp[1], prev.vp[2], prev.vp[3]);
      gl.useProgram(plane.p);
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.enable(gl.DEPTH_TEST); gl.depthMask(false);
      gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-2, -2);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
      const U = plane.U;
      gl.uniform1i(U.uShadow, 0);
      gl.uniformMatrix4fv(U.uView, false, scene.view);
      gl.uniformMatrix4fv(U.uProjection, false, scene.projection);
      gl.uniform3f(U.uCentre, centre[0], centre[1] + 0.012, centre[2]);
      gl.uniform1f(U.uHalf, half);
      gl.uniform1f(U.uDepthZ, at.z + Math.max(0.06, at.height * 0.12));
      gl.uniform1f(U.uStrength, strength);
      gl.uniform1f(U.uSoft, (0.004 + (settings.softness ?? 0.5) * 0.05) * (1 + 0.6 * lift / Math.max(0.1, at.height)));
      gl.uniform3f(U.uColour, 0.05, 0.04, 0.05);
      gl.uniform1f(U.uFogNear, scene.fogNear ?? 1e6); gl.uniform1f(U.uFogFar, scene.fogFar ?? 1e7);
      gl.uniform1f(U.uFogAmount, scene.fogAmount ?? 0); gl.uniform1f(U.uFogCurve, scene.fogCurve ?? 1);
      gl.bindBuffer(gl.ARRAY_BUFFER, quad);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      // Put the scene's state back.
      gl.depthMask(prev.mask);
      if (!prev.offset) gl.disable(gl.POLYGON_OFFSET_FILL);
      if (!prev.blend) gl.disable(gl.BLEND); else gl.blendFunc(prev.src, prev.dst);
      if (!prev.depth) gl.disable(gl.DEPTH_TEST);
      if (prev.cull) gl.enable(gl.CULL_FACE);
      gl.clearColor(prev.clear[0], prev.clear[1], prev.clear[2], prev.clear[3]);
      gl.bindTexture(gl.TEXTURE_2D, prev.tex); gl.activeTexture(prev.unit);
      gl.bindBuffer(gl.ARRAY_BUFFER, prev.array);
      prev.attr.forEach((on, i) => on ? gl.enableVertexAttribArray(i) : gl.disableVertexAttribArray(i));
      gl.useProgram(prev.program);
    }
    return { draw };
  }

  window.SideScrollShadow3D = Object.freeze({ create });
})();
