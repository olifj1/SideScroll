/* collision-legacy.js — the old side-on (2D) collision of an asset as 3D pieces (collision stage 4, scaffolding).
 * window.SideScrollCollisionLegacy.pieces(def, {width, height}) → pieces in the object's own metres:
 *   x across (middle = 0), y up from the floor line, z depth (middle = 0).
 * def = the asset's saved collision {halfWidthRatio, heightRatio, depthRatio, fixedHeight?, shapes:[{points:[{x -1..1, y 0..1}]}]}
 * (points are x × halfWidth, y × height). Each shape is extruded across the asset's depth; non-convex shapes become
 * several convex pieces. Pure; needs collision3d.js. Not used by the game yet: the old walker still decides what stops her.
 * Parity is checked in tools/test_collision3d.js against the old "top of the shape at x" rule. */
(function (root) {
  'use strict';
  const C = root.SideScrollCollision3D || (typeof require === 'function' ? require('./collision3d.js') : null);
  function shapesOf(def) {
    if (!def) return [];
    if (Array.isArray(def.shapes) && def.shapes.length) return def.shapes.map(s => s && s.points).filter(p => Array.isArray(p) && p.length >= 3);
    return Array.isArray(def.points) && def.points.length >= 3 ? [def.points] : [];
  }
  function pieces(def, size) {
    if (!C || !def || !size) return [];
    const width = Number(size.width), height = Number(size.height);
    if (!(width > 0) || !(height > 0)) return [];
    const hw = (Number(def.halfWidthRatio) || 0.5) * width;
    const hh = (def.fixedHeight > 0 ? Number(def.fixedHeight) : (Number(def.heightRatio) || 1) * height);
    const half = Math.max(0.05, (Number(def.depthRatio) || 0.18) * width) / 2;
    const out = [];
    for (const pts of shapesOf(def)) {
      const poly = pts.map(p => ({ x: Number(p.x) * hw, y: Number(p.y) * hh }));
      for (const piece of C.extrude(poly, -half, half)) out.push(piece);
    }
    return out;
  }
  // The old rule, for parity: the highest y of the shapes at local x (null when none covers x).
  function oldTopAt(def, size, x) {
    const hw = (Number(def.halfWidthRatio) || 0.5) * size.width;
    const hh = (def.fixedHeight > 0 ? Number(def.fixedHeight) : (Number(def.heightRatio) || 1) * size.height);
    let top = null;
    for (const pts of shapesOf(def)) {
      const P = pts.map(p => [p.x * hw, p.y * hh]);
      for (let i = 0; i < P.length; i++) {
        const a = P[i], b = P[(i + 1) % P.length];
        if ((a[0] <= x && b[0] >= x) || (b[0] <= x && a[0] >= x)) {
          if (a[0] === b[0]) { top = Math.max(top ?? -Infinity, a[1], b[1]); continue; }
          const y = a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]);
          top = Math.max(top ?? -Infinity, y);
        }
      }
    }
    return top;
  }
  root.SideScrollCollisionLegacy = Object.freeze({ pieces, oldTopAt });
  if (typeof module !== 'undefined' && module.exports) module.exports = root.SideScrollCollisionLegacy;
})(typeof window !== 'undefined' ? window : globalThis);
