/* SideScroll: the game's side of the 3D collision world (docs/COLLISION_PLAN.md, stage 2). window.SideScrollCollisionGame.
 * Play only, after collision3d.js, before sidescroll.js. Keeps one SideScrollCollision3D world holding the collision
 * pieces of every placed copy of a 3D object that has them (art.collision.hulls), moved with the copy, and answers the
 * game's two questions: what can she stand on at x (floorAt) and how far can she walk (blocked).
 * create(api): api = {objects() → the scene's objects, hullsFor(assetName) → baked pieces or null, matrixFor(obj) → the
 * copy's 4×4 model matrix (as drawn) or null, hasAny() → whether any asset has pieces at all (false = nothing is done)}.
 * Objects with no pieces cost nothing: Woodland, which has none, never reaches the loops.
 */
(() => {
  'use strict';
  const root = typeof window !== 'undefined' ? window : globalThis;
  function create(api) {
    const C = root.SideScrollCollision3D;
    if (!C) return null;
    const world = C.createWorld({ cell: 2 });
    const tracked = new Map();   // object → {sig}
    const base = new Map();      // an asset's hulls array → its pieces in the object's own space
    let lastX = 0, range = 45;

    function basePieces(hulls) {
      let list = base.get(hulls);
      if (!list) { list = hulls.map(h => C.hull(h)).filter(Boolean); base.set(hulls, list); }
      return list;
    }
    // Brings the world up to date: copies near x get (or keep) their pieces, others lose them.
    function sync(nearX) {
      lastX = nearX;
      if (!api.hasAny()) { if (tracked.size) { for (const o of tracked.keys()) world.remove(o); tracked.clear(); } return; }
      const seen = new Set();
      for (const obj of api.objects()) {
        if (!obj || obj.deleted || obj.carried) continue;
        const hulls = api.hullsFor(obj.assetName);
        if (!hulls || Math.abs(obj.x - nearX) > range) continue;
        const m = api.matrixFor(obj);
        if (!m) continue;
        seen.add(obj);
        const sig = m.join(',');
        if (tracked.get(obj)?.sig === sig) continue;
        world.add(obj, basePieces(hulls).map(p => C.transform(p, m)).filter(Boolean));
        tracked.set(obj, { sig });
      }
      for (const o of [...tracked.keys()]) if (!seen.has(o)) { world.remove(o); tracked.delete(o); }
    }
    // The highest surface under (x, z) at or below worldY: {y, obj}, or null.
    function floorAt(x, z, worldY) {
      if (!tracked.size) return null;
      const f = world.floorAt(x, z, worldY, 0, 0.2);
      return f && f.source === 'piece' ? { y: f.y, obj: f.key } : null;
    }
    // How far a body moving from x0 to x1 at depth z with its feet at feetY gets before a wall.
    function blocked(x0, x1, z, feetY, body) {
      if (!tracked.size) return x1;
      return world.blocked(x0, x1, z, feetY, body).x;
    }
    // Wire pieces near the view, as screen lines: draw(ctx, project(x, y, z) → {x, y}|null).
    function draw(ctx, project) {
      if (!tracked.size) return;
      ctx.save(); ctx.lineWidth = 1.4; ctx.strokeStyle = 'rgba(80,255,220,.95)'; ctx.fillStyle = 'rgba(80,255,220,.07)';
      for (const p of world.pieces()) {
        if (p.max[0] < lastX - 20 || p.min[0] > lastX + 20) continue;
        const pts = p.points.map(q => project(q[0], q[1], q[2]));
        ctx.beginPath();
        for (const [i, j] of C.edges(p)) { const a = pts[i], b = pts[j]; if (a && b) { ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); } }
        ctx.stroke();
      }
      ctx.restore();
    }
    return { sync, floorAt, blocked, draw, world, count: () => world.count() };
  }
  root.SideScrollCollisionGame = Object.freeze({ create });
  if (typeof module !== 'undefined' && module.exports) module.exports = root.SideScrollCollisionGame;
})();
