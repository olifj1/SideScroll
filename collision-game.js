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
    // The lowest underside of a piece above worldY at (x, z): world y, or Infinity (a jump's head stops there).
    function ceilingAt(x, z, worldY) {
      if (!tracked.size) return Infinity;
      return world.ceilingAt(x, z, worldY, 0.2);
    }
    // The terrain (the same height the terrain mesh is built from, on the path strip) as one more surface of the world.
    // setTerrain(fn(x, z) → world y | null); null = no terrain collision there (a river gap, collision off).
    function setTerrain(fn) { world.setTerrain(fn); }
    // The highest surface under (x, z) at or below worldY, terrain or piece: {y, obj (null for terrain), source}.
    function surfaceAt(x, z, worldY) {
      const f = world.floorAt(x, z, worldY, 0, 0.2);
      return f ? { y: f.y, obj: f.source === 'piece' ? f.key : null, source: f.source } : null;
    }
    // How far a body moving from x0 to x1 at depth z with its feet at feetY gets before a wall.
    function blocked(x0, x1, z, feetY, body) {
      if (!tracked.size) return x1;
      return world.blocked(x0, x1, z, feetY, body).x;
    }
    // Wire pieces near the view, as screen lines: draw(ctx, project(x, y, z) → {x, y}|null).
    function draw(ctx, project) {
      if (!tracked.size && !api.terrainLine) return;
      ctx.save(); ctx.lineWidth = 1.4; ctx.strokeStyle = 'rgba(80,255,220,.95)'; ctx.fillStyle = 'rgba(80,255,220,.07)';
      for (const p of world.pieces()) {
        if (p.max[0] < lastX - 20 || p.min[0] > lastX + 20) continue;
        const pts = p.points.map(q => project(q[0], q[1], q[2]));
        ctx.beginPath();
        for (const [i, j] of C.edges(p)) { const a = pts[i], b = pts[j]; if (a && b) { ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); } }
        ctx.stroke();
      }
      if (api.terrainLine) { // the terrain's walking surface (path strip) as a mint line
        ctx.strokeStyle = 'rgba(150,255,190,.9)'; ctx.lineWidth = 2; ctx.beginPath();
        let open = false;
        for (let x = lastX - 14; x <= lastX + 14; x += 0.25) {
          const y = world.floorAt(x, 0, 1e4, 0, 0.2);
          const p = y && y.source === 'terrain' ? project(x, y.y + 0.02, 0) : null;
          if (p) { open ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); open = true; } else open = false;
        }
        ctx.stroke();
      }
      ctx.restore();
    }
    return { sync, floorAt, ceilingAt, surfaceAt, setTerrain, blocked, draw, world, count: () => world.count() };
  }
  root.SideScrollCollisionGame = Object.freeze({ create });
  if (typeof module !== 'undefined' && module.exports) module.exports = root.SideScrollCollisionGame;
})();
