/* SideScroll route display (window.SideScrollRouteHint): like a railway signal, shows where she will go when she stands on a
 * walking-line pad. Not set: a solid line down the route ending in an arrow (her own path is not drawn). An auto pad shows nothing. Set (Action, or an auto pad):
 * the track runs on to where the line starts and turns down it, ending in an arrow a few metres along the new path.
 * Drawn on the 2D overlay each frame; stores nothing.
 *   api: {hint(): walkLines.hint at her x or null, x(), project(x, y, z) → {x, y} | null (world z),
 *         worldZ(z) (a layer depth → world z), layerZ() (her layer depth), surfaceY(x, z) → y | null (what she stands on there), y() (her y)} */
(function (root) {
  'use strict';
  const FADE_S = 0.25;
  function create(api) {
    let alpha = 0, last = null, t0 = 0;
    const screen = (x, z) => {
      // Her own floor height, plus how the ground rises or falls from where she stands to there.
      const here = api.surfaceY(api.x(), api.layerZ()), there = api.surfaceY(x, z);
      const dy = Number.isFinite(here) && Number.isFinite(there) ? there - here : 0;
      return api.project(x, api.y() + dy + 0.04, api.worldZ(z));
    };
    function track(ctx, pts, bright, dashed, arrow) {
      const s = pts.map(p => screen(p.x, p.z)).filter(Boolean);
      if (s.length < 2) return;
      ctx.setLineDash(dashed ? [9, 8] : []);
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(22,34,36,' + (bright ? 0.6 : 0.3) + ')'; ctx.lineWidth = bright ? 8 : 6;
      ctx.beginPath(); s.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.stroke();
      ctx.strokeStyle = bright ? 'rgba(255,236,160,.96)' : 'rgba(247,238,207,.55)'; ctx.lineWidth = bright ? 4.5 : 3;
      ctx.beginPath(); s.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.stroke();
      ctx.setLineDash([]);
      if (!arrow) return;
      const head = (b, a) => {
        const ang = Math.atan2(b.y - a.y, b.x - a.x), k = 12;
        const tip = { x: b.x + Math.cos(ang) * 5, y: b.y + Math.sin(ang) * 5 };
        ctx.beginPath();
        ctx.moveTo(tip.x, tip.y);
        ctx.lineTo(tip.x - Math.cos(ang - 0.5) * k, tip.y - Math.sin(ang - 0.5) * k);
        ctx.lineTo(tip.x - Math.cos(ang + 0.5) * k, tip.y - Math.sin(ang + 0.5) * k);
        ctx.closePath();
        ctx.fillStyle = bright ? 'rgba(255,236,160,.98)' : 'rgba(247,238,207,.6)'; ctx.strokeStyle = 'rgba(22,34,36,.7)'; ctx.lineWidth = 1.5;
        ctx.stroke(); ctx.fill();
      };
      const far = (end, step) => { // the point at least 10 px back along the track from one end
        for (let i = end + step; i >= 0 && i < s.length; i += step) if (Math.hypot(s[end].x - s[i].x, s[end].y - s[i].y) > 10) return s[i];
        return s[end + step] || s[end];
      };
      head(s[s.length - 1], far(s.length - 1, -1));
      if (arrow === 'both') head(s[0], far(0, 1));
    }
    function draw(ctx) {
      const now = performance.now(), dt = Math.min(0.1, (now - t0) / 1000); t0 = now;
      const x = api.x(), h = api.hint(x);
      if (h) last = h;
      alpha = Math.max(0, Math.min(1, alpha + (h ? dt : -dt) / FADE_S));
      if (alpha <= 0 || !last) return;
      const f = last;
      ctx.save();
      ctx.globalAlpha = alpha;
      if (f.set) {
        // Her path to the start of the line, then down the line.
        const run = [{ x, z: f.z }, { x: f.switchX, z: f.z }, ...f.pts.slice(1)];
        track(ctx, run, true, false, true);
      } else {
        track(ctx, f.pts, true, false, true); // only the other way is shown: a solid line down the route, ending in an arrow
      }
      ctx.restore();
    }
    return { draw };
  }
  root.SideScrollRouteHint = Object.freeze({ create });
})(typeof window !== 'undefined' ? window : globalThis);
