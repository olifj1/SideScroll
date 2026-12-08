/* SideScroll logic areas (window.SideScrollLogicAreas) — breaking up sidescroll.js, step 2
 * (docs/LOGIC_SYSTEM_PLAN.md §9), with logic stage 4a.
 *
 * Pure maths for areas (a puzzle's spots, a sequence's zones): where a puzzle area is, which block fills
 * each one, and how many things stand in an area and what they weigh. No game state: the game (sidescroll.js)
 * hands in plain records of the things around, so this is tested in node (tools/test_logic.js).
 *
 *   box(markerX, baseZ, record, spot, stackBase)
 *         a puzzle area's place: {x, z, level, base, minX, maxX, minZ, maxZ}; a stacked area stands over the floor
 *         area at the bottom of its stack, `level` blocks up. stackBase = puzzle-logic.js stackBase.
 *   accepts(spot, thing)       the area takes this block (any / one kind (asset) / one particular block (objectId))
 *   fill(record, boxOf, blocks, {stackBase, align})
 *         Map(area id → block): floor areas first (the most particular choose first), each the nearest accepted
 *         block inside it at the bottom of its stack; then stacked areas, lowest first, the block resting on the
 *         one filling the area below. One block fills one area.
 *   contents(box, things, {playerKg, accept})   {count, weight} of the things inside a box (+ the player's weight)
 *   countResult(now, op, n)    a counter after Change a counter (add / set), kept to ±9999
 *
 * A block / thing is {ref, x, z, y?, top?, bottom?, asset, objectId?, kg?, xNear?(x)}: `xNear` gives its x near
 * another (the journey wraps), `top` its top (y + stack height), `bottom` whether it sits at the bottom of a stack.
 */
(() => {
  'use strict';
  const Z_SLACK = 0.05;      // a block a hair outside an area's depth still counts
  const STACK_Y_SLACK = 0.2; // a block rests on another when its foot is this close to the other's top

  const near = (t, x) => (typeof t.xNear === 'function' ? t.xNear(x) : t.x);
  function box(markerX, baseZ, record, spot, stackBase) {
    if (!spot) return null;
    const { base, level } = spot.mode === 'stack' ? (stackBase ? stackBase(record, spot) : { base: null, level: 0 }) : { base: spot, level: 0 };
    if (!base) return null;
    const x = markerX + base.dx, z = baseZ + base.dz;
    const halfW = (spot.mode === 'stack' ? spot.width : base.width) * 0.5, halfD = base.depth * 0.5;
    return { x, z, level, base, minX: x - halfW, maxX: x + halfW, minZ: z - halfD, maxZ: z + halfD };
  }
  function accepts(spot, thing) {
    const a = spot?.accepts || { kind: 'any' };
    if (a.kind === 'asset') return !!a.asset && thing.asset === a.asset;
    if (a.kind === 'object') return !!a.object && thing.objectId === a.object;
    return true;
  }
  const inside = (b, x, z) => x >= b.minX && x <= b.maxX && z >= b.minZ - Z_SLACK && z <= b.maxZ + Z_SLACK;
  function fill(record, boxOf, blocks, { stackBase = null, align = 0.3 } = {}) {
    const out = new Map();
    if (!record?.spots?.length) return out;
    const used = new Set();
    const rank = s => (s.accepts?.kind === 'object' ? 0 : s.accepts?.kind === 'asset' ? 1 : 2);
    for (const spot of record.spots.filter(s => s.mode !== 'stack').sort((a, b) => rank(a) - rank(b))) {
      const w = boxOf(spot); if (!w) continue;
      let best = null, bestD = Infinity;
      for (const t of blocks) {
        if (used.has(t) || !accepts(spot, t)) continue;
        const x = near(t, w.x);
        if (!inside(w, x, t.z) || t.bottom === false) continue; // on the floor, not up a stack
        const d = Math.abs(x - w.x);
        if (d < bestD) { bestD = d; best = t; }
      }
      if (best) { out.set(spot.id, best); used.add(best); }
    }
    const level = s => (stackBase ? stackBase(record, s).level : 0);
    for (const spot of record.spots.filter(s => s.mode === 'stack').sort((a, b) => level(a) - level(b))) {
      const under = out.get(spot.on); if (!under) continue;
      const ux = near(under, under.x), top = under.top;
      const reach = Math.max(align, spot.width * 0.5);
      let best = null, bestD = Infinity;
      for (const t of blocks) {
        if (used.has(t) || t === under || !accepts(spot, t)) continue;
        const x = near(t, ux);
        if (Math.abs(x - ux) > reach || Math.abs(t.y - top) > STACK_Y_SLACK) continue;
        const d = Math.abs(x - ux);
        if (d < bestD) { bestD = d; best = t; }
      }
      if (best) { out.set(spot.id, best); used.add(best); }
    }
    return out;
  }
  function contents(b, things, { playerKg = 0, accept = null } = {}) {
    let count = 0, weight = playerKg || 0;
    const mid = (b.minX + b.maxX) / 2;
    for (const t of things) {
      if (accept && !accept(t)) continue;
      if (!inside(b, near(t, mid), t.z)) continue;
      count++; weight += Number(t.kg) || 0;
    }
    return { count, weight: Math.round(weight * 10) / 10 };
  }
  const countResult = (now, op, n) => Math.max(-9999, Math.min(9999, op === 'set' ? Number(n) || 0 : now + (Number(n) || 0)));

  window.SideScrollLogicAreas = Object.freeze({ box, accepts, fill, contents, countResult });
})();
