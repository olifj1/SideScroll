/* SideScroll 3D bodies in the game (docs/CHARACTER_3D_OPTION.md): window.SideScrollBody3DGame.create(host).
 * sidescroll.js gives it a host and calls draw() for the player and sequence characters whose setup has a 3D
 * body switched on; everything else about the character (rig, animation, props, collider) is unchanged.
 *
 * host = {
 *   gl,
 *   scene(view) → {view, projection, fogColor, fogNear, fogFar, fogAmount, fogCurve, light, pointPos, pointCol, pointCount},
 *   setupOf(id) → the character's setup (library entry's, or the original characters' saved one),
 *   restRig(id) → its rest rig (as GameHubWalkRig.geometry wants), rig → GameHubWalkRig, zBias → number,
 *   fineDepth() → true once the scene has 24-bit depth (asked for by the first body drawn): then nothing close behind cuts into it
 * }
 * body.ground (world y of the floor under it) and body.lift (how far it is above that floor, e.g. mid-jump) place its
 * ground shadow (shadow3d.js); without ground no shadow is drawn.
 */
(() => {
  'use strict';
  const S = window.SideScrollShapes3D, GL = window.SideScrollShapes3DGL;
  if (!S || !GL) return;

  // Gives the bound framebuffer 24-bit depth in place of its 16-bit (about 1 cm a step at the player's distance, too coarse for
  // BACK_KEEP). Returns whether it has it; if not, the 16-bit one is put back.
  function fineDepth(gl, buffer, w, h) {
    const attach = (format, off, on) => {
      gl.bindRenderbuffer(gl.RENDERBUFFER, buffer);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, off, gl.RENDERBUFFER, null);
      gl.renderbufferStorage(gl.RENDERBUFFER, format, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, on, gl.RENDERBUFFER, buffer);
      return gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    };
    if (attach(gl.DEPTH_STENCIL, gl.DEPTH_ATTACHMENT, gl.DEPTH_STENCIL_ATTACHMENT) && gl.getParameter(gl.DEPTH_BITS) >= 24) return true;
    attach(gl.DEPTH_COMPONENT16, gl.DEPTH_STENCIL_ATTACHMENT, gl.DEPTH_ATTACHMENT);
    return false;
  }

  // How much of the depth behind a body's middle counts against the scenery: 0.5 m of hair reaches back only 2.5 cm.
  const BACK_KEEP = 0.05;

  function create(host) {
    let renderer = null, failed = false, shadow = null, shadowFailed = false;
    const cleaned = new WeakMap();     // setup → cleaned body (null = none / off)
    const worn = new Map();            // character id → what it has on (wardrobe.js); none = its starting outfit
    const preloaded = new WeakSet();
    const Wardrobe = window.SideScrollWardrobe;
    const turns = new Map();           // key → heading state (a real turn when the facing changes)

    function bodyOf(id) {
      const setup = host.setupOf(id);
      if (!setup || typeof setup !== 'object') return null;
      if (cleaned.has(setup)) return cleaned.get(setup);
      const body = setup.body3d ? S.clean(setup.body3d) : null;
      const on = S.isOn(body) ? body : null;
      cleaned.set(setup, on);
      return on;
    }
    function rendererFor() {
      if (renderer || failed) return renderer;
      try { renderer = GL.create(host.gl); } catch (error) { failed = true; console.error('[3D body] renderer failed', error); }
      return renderer;
    }

    // Draws character `id` in `pose` (a biped pose) for `body` {x, y, z, scale, tint, opacity, highlight}.
    // held: [{layer, draw(z)}] props in its hands (drawn at the near hand's depth, or behind for 'back').
    // Returns the drawn top above body.y in world units (for character effects), or null when it has no 3D body.
    function draw(id, key, view, pose, facing, body, held = null) {
      const own = bodyOf(id);
      if (!own) return null;
      if (own.wardrobe && !preloaded.has(own)) { preloaded.add(own); Wardrobe?.preload(own); } // so a change of clothes is instant
      const b = own.wardrobe && Wardrobe ? Wardrobe.dress(own, worn.get(id)) : own;
      const r = rendererFor();
      if (!r) return null;
      const geometry = host.rig.geometry(pose, host.restRig(id));
      const now = performance.now ? performance.now() : Date.now();
      const toward = Number.isFinite(body.toward) ? body.toward : b.toward * (Number.isFinite(body.towardScale) ? body.towardScale : 1); // less turn toward the camera on a walking line heading into the scene
      const state = S.turn(turns.get(key), facing, toward, now, undefined, body.yaw);
      turns.set(key, state);
      const items = S.pose(b, geometry, S.nearIsLeft(state.heading));
      const z = body.z + host.zBias;
      const world = S.worldMatrix(body.x, body.y, z, body.scale, state.heading);
      if (Number.isFinite(body.ground) && b.shadow?.on && window.SideScrollShadow3D && !shadowFailed && !(body.opacity < 0.99)) {
        try {
          shadow ||= window.SideScrollShadow3D.create(host.gl, r);
          const height = Math.max(0.2, (geometry.headTop?.y || 1.2) * body.scale);
          shadow.draw(items, world, host.scene(view), { ground: body.ground, height, x: body.x, z, lift: body.lift || 0 }, b.shadow);
        } catch (error) { shadowFailed = true; console.error('[3D body] shadow failed', error); }
      }
      r.draw(items, world, host.scene(view), { tint: body.tint, opacity: body.opacity ?? 1, highlight: body.highlight || 0, shade: b.shade, back: host.fineDepth?.() ? { z, keep: BACK_KEEP } : null });
      const near = z + (b.shoulder + 0.02) * body.scale * Math.abs(Math.cos(state.heading));
      for (const item of held || []) item.draw(item.layer === 'back' ? z - (b.shoulder + 0.03) * body.scale : near);
      let top = 0;
      for (const p of ['headTop', 'hairRoot']) if (geometry[p]) top = Math.max(top, geometry[p].y);
      return top * body.scale;
    }
    // forget(id): its setup changed in place (the Light panel's shadow settings): clean it again next time.
    const forget = id => { const setup = host.setupOf(id); if (setup && typeof setup === 'object') cleaned.delete(setup); };
    // wear(id, {row: {item, colour} | null}): changes its clothes from the next frame (null = the starting outfit again).
    const wear = (id, outfit) => { if (outfit) worn.set(id, outfit); else worn.delete(id); };
    const wearing = id => { const w = bodyOf(id)?.wardrobe; return w && Wardrobe ? Wardrobe.resolve(w, worn.get(id)) : null; };
    return { draw, bodyOf, has: id => !!bodyOf(id), forget, wear, wearing };
  }
  window.SideScrollBody3DGame = Object.freeze({ create, fineDepth });
})();
