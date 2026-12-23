/* line-gaps.js — finds walking lines that no longer meet, and joins them again (window.SideScrollLineGaps; pure, tools/test_line_gaps.js).
 * An object's own lines (a house's stairs) move with the object; the world's lines stay. Move the house in depth and the world line
 * that led away from it is left at the old depth, where a pad (LAYER_MATCH) can't catch her any more.
 * find(data, placed) → [{line (world line id), end 'from'|'to', asset, copy, own (the object's line), z (where that end is), to (where
 *   the object's line end is), gap}]: world line ends away from the main path that meet nothing, with an unmet object line end on
 *   the same floor close by. data = sidescroll.walking-lines.v1 (cleaned), placed = [{id, asset, x, z}].
 * move(line, end, z): puts that end at depth z; the points between keep the line's shape (their depths scale with it). */
(function (root) {
  'use strict';
  const MATCH = 0.6, FLOOR = 1, NEAR_X = 15, MAX_GAP = 4; // MATCH = LAYER_MATCH in walking-lines-game.js
  const ENDS = ['from', 'to'], n = v => Number(v) || 0;
  function find(data, placed) {
    if (!data?.objects) return [];
    const world = [], own = [];
    for (const l of data.lines || []) for (const end of ENDS) world.push({ l, end, x: n(l[end].x), y: n(l[end].y), z: n(l[end].z) });
    for (const c of placed || []) for (const l of data.objects[c.asset]?.lines || []) for (const end of ENDS)
      own.push({ l, c, x: n(l[end].x) + n(c.x), y: n(l[end].y), z: n(l[end].z) + n(c.z) });
    const near = (a, b) => Math.abs(a.x - b.x) <= NEAR_X && Math.abs(a.y - b.y) <= FLOOR;
    const meets = (a, b) => near(a, b) && Math.abs(a.z - b.z) <= MATCH;
    const out = [];
    for (const w of world) {
      if (Math.abs(w.z) <= MATCH || own.some(o => meets(w, o)) || world.some(o => o.l !== w.l && meets(w, o))) continue;
      const free = own.filter(o => near(w, o) && Math.abs(o.z) > MATCH && Math.abs(o.z - w.z) <= MAX_GAP && !world.some(q => meets(q, o)))
        .sort((a, b) => Math.abs(a.z - w.z) - Math.abs(b.z - w.z))[0];
      if (free) out.push({ line: w.l.id, end: w.end, asset: free.c.asset, copy: free.c.id, own: free.l.id, z: w.z, to: free.z, gap: free.z - w.z });
    }
    return out;
  }
  function move(line, end, z) {
    const fixed = n(line[end === 'to' ? 'from' : 'to'].z), was = n(line[end].z), r = v => Math.round(v * 1000) / 1000;
    const k = Math.abs(was - fixed) > 0.01 ? (z - fixed) / (was - fixed) : null;
    for (const p of [line.from, ...(line.via || []), line.to]) {
      if (k !== null && p !== line[end]) p.z = r(fixed + (n(p.z) - fixed) * k);
      if (k !== null && p.hz) p.hz = r(p.hz * k);
    }
    line[end].z = r(z);
    return line;
  }
  const api = Object.freeze({ find, move, MATCH });
  root.SideScrollLineGaps = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
