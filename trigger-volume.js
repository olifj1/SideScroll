/* SideScroll trigger volumes (window.SideScrollVolume): the area a Thought, Camera or Fade node reacts to.
 *
 * Until now every such node had only a radius (a circle across the journey and in depth). A node may now carry
 * `obj.volume = {box: true, w, h, d, yaw}` instead: a box w m across (along its own x), d m deep, h m tall, standing on
 * the node's floor level and turned by yaw degrees about the vertical. A node with no `volume` keeps its radius exactly as
 * before (no height test), so existing content is unchanged. The node's own marker is the box's middle.
 *
 *   clean(raw) → null (sphere / radius) | {box:true, w, h, d, yaw}
 *   local(vol, node, p) → {lx, lz} the player's place in the box's own axes (node {x, z}, p {x, z})
 *   inside(vol, radius, node, p) → bool;  node {x, y (its floor), z}, p {x, y (her feet), z}
 *   score(vol, radius, node, p) → 0 at the middle … 1 at the edge (Camera: nearest wins)
 *   corners(vol, node) → 8 world points [{x,y,z}] (bottom 0–3, top 4–7) for drawing
 *   draw(ctx, project, vol, node, style) draws the wire box; project(x, y, z) → {x, y} | null */
(function (root) {
  'use strict';
  const DEFAULT = Object.freeze({ box: true, w: 4, h: 3, d: 3, yaw: 0 });
  const num = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
  const round = (n, k) => Math.round(n * k) / k;
  const FOOT_SLACK = 0.3; // her feet may be this far below the box's floor and still count (steps, slopes)
  function clean(raw) {
    if (!raw || typeof raw !== 'object' || !raw.box) return null;
    return { box: true, w: round(num(raw.w, 0.5, 40, DEFAULT.w), 10), h: round(num(raw.h, 0.5, 20, DEFAULT.h), 10),
      d: round(num(raw.d, 0.5, 30, DEFAULT.d), 10), yaw: round(num(raw.yaw, -180, 180, 0), 10) };
  }
  function local(vol, node, p) {
    const dx = p.x - node.x, dz = p.z - node.z, a = (vol.yaw || 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    return { lx: dx * c + dz * s, lz: -dx * s + dz * c };
  }
  function inside(vol, radius, node, p) {
    if (!vol) return Math.hypot(node.x - p.x, node.z - p.z) <= radius;
    const { lx, lz } = local(vol, node, p), y = Number.isFinite(p.y) && Number.isFinite(node.y) ? p.y - node.y : 0;
    return Math.abs(lx) <= vol.w / 2 && Math.abs(lz) <= vol.d / 2 && y >= -FOOT_SLACK && y <= vol.h;
  }
  function score(vol, radius, node, p) {
    if (!vol) return Math.hypot(node.x - p.x, node.z - p.z) / Math.max(0.001, radius);
    const { lx, lz } = local(vol, node, p);
    return Math.max(Math.abs(lx) / (vol.w / 2), Math.abs(lz) / (vol.d / 2));
  }
  function corners(vol, node) {
    const a = (vol.yaw || 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), out = [];
    for (const y of [node.y, node.y + vol.h]) for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const lx = sx * vol.w / 2, lz = sz * vol.d / 2;
      out.push({ x: node.x + lx * c - lz * s, y, z: node.z + lx * s + lz * c });
    }
    return out;
  }
  function draw(ctx, project, vol, node, style) {
    const pts = corners(vol, node).map(q => project(q.x, q.y, q.z));
    if (pts.some(q => !q)) return;
    const sel = !!style.selected;
    ctx.save();
    ctx.strokeStyle = style.stroke; ctx.fillStyle = style.fill; ctx.lineWidth = sel ? 2.5 : 1.5; ctx.setLineDash([7, 5]);
    ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y); for (let i = 1; i < 4; i++) ctx.lineTo(pts[i].x, pts[i].y); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(pts[4].x, pts[4].y); for (let i = 5; i < 8; i++) ctx.lineTo(pts[i].x, pts[i].y); ctx.closePath(); ctx.stroke();
    ctx.beginPath(); for (let i = 0; i < 4; i++) { ctx.moveTo(pts[i].x, pts[i].y); ctx.lineTo(pts[i + 4].x, pts[i + 4].y); } ctx.stroke();
    ctx.restore();
  }
  const exported = Object.freeze({ DEFAULT, FOOT_SLACK, clean, local, inside, score, corners, draw });
  root.SideScrollVolume = exported;
  if (typeof module !== 'undefined' && module.exports) module.exports = exported;
})(typeof window !== 'undefined' ? window : globalThis);
