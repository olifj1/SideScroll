/* walking-lines.js — walking lines, junctions and routes (collision stage 5, pure; not wired into the game yet).
 * window.SideScrollWalkingLines. A line = {id, name?, from:{x,y,z}, to:{x,y,z}, camera:'follow'|'fixed', auto?, label?}
 * (x across the screen, y height, z depth; `auto` = walks itself along the line, e.g. stairs, with the walking animation).
 * Rules (agreed 16 Dec):
 *  - Left / right moves along a line in the line's own on-screen direction: a line that runs to the left is walked with Left.
 *  - A line running straight at the camera (almost no x change) has no screen direction: it is an 'arrow' line, walked
 *    start → end by Action (or Up), until the author angles it a little.
 *  - An Action prompt exists only at a junction with a real choice (2+ other ways on). A single way on is taken
 *    automatically; no way on is just the end of the line.
 *  - The camera follows a line's depth and height when its `camera` is 'follow'.
 * Positions on a line are t = 0…1 from `from` to `to`.
 *  - ROUTE lines (`route: true`, 19 Dec): any shape in x, y and z (a U-shaped stair, a loop): x may run back, t is the fraction of
 *    the path's length (not x), she is walked end to end by the game, and `screenDir` is 0 (no left / right). `tangentAt` gives
 *    the way she is heading. Everything else about a line (ends, junctions, pads, camera) is the same. */
(function (root) {
  'use strict';
  const MIN_SCREEN_RUN = 0.15; // metres of x a line needs to count as left / right
  const JOIN = 0.35;           // metres: two line ends this close are one junction
  const dist = (a, b) => Math.hypot(a.x - b.x, (a.y || 0) - (b.y || 0), (a.z || 0) - (b.z || 0));
  // ---- curves (17 Dec): a line may run through `via` points; every anchor (from, via…, to) may carry a smooth
  // Bezier handle {hx, hy, hz} (offset to the next control point; the previous one is its mirror). x must keep running one way
  // along a line (so t, which is x across the line, stays a position), so anchors and control points are held between neighbours.
  const hasCurve = l => !!(l.via && l.via.length) || !!(l.from.hx || l.from.hy || l.from.hz || l.to.hx || l.to.hy || l.to.hz);
  const clampBetween = (v, a, b) => Math.max(Math.min(a, b), Math.min(Math.max(a, b), v));
  function anchors(l) {
    const out = [l.from, ...((l.via) || []), l.to].map(p => ({ x: p.x, y: p.y || 0, z: p.z || 0, hx: p.hx || 0, hy: p.hy || 0, hz: p.hz || 0 }));
    if (!l.route) for (let i = 1; i < out.length - 1; i++) out[i].x = clampBetween(out[i].x, out[i - 1].x, out[out.length - 1].x);
    return out;
  }
  // The four Bezier points of segment i (between anchors i and i + 1).
  function segment(a, i, route) {
    const p = a[i], q = a[i + 1];
    const cx = (v, lo, hi) => route ? v : clampBetween(v, lo, hi);
    return [{ x: p.x, y: p.y, z: p.z }, { x: cx(p.x + p.hx, p.x, q.x), y: p.y + p.hy, z: p.z + p.hz },
      { x: cx(q.x - q.hx, p.x, q.x), y: q.y - q.hy, z: q.z - q.hz }, { x: q.x, y: q.y, z: q.z }];
  }
  const bez = (P, u) => { const m = 1 - u, a = m * m * m, b = 3 * m * m * u, c = 3 * m * u * u, d = u * u * u; return { x: a * P[0].x + b * P[1].x + c * P[2].x + d * P[3].x, y: a * P[0].y + b * P[1].y + c * P[2].y + d * P[3].y, z: a * P[0].z + b * P[1].z + c * P[2].z + d * P[3].z }; };
  const SAMPLES = 24, tables = new WeakMap();
  // Points along the curve, x running one way: [{x, y, z}], and its length.
  function table(l) {
    const sig = JSON.stringify([l.from, l.via, l.to, !!l.route]);
    const hit = tables.get(l);
    if (hit && hit.sig === sig) return hit;
    const a = anchors(l), pts = [];
    for (let i = 0; i < a.length - 1; i++) { const P = segment(a, i, l.route); for (let k = i ? 1 : 0; k <= SAMPLES; k++) pts.push(bez(P, k / SAMPLES)); }
    let len = 0;
    const cum = [0];
    for (let i = 1; i < pts.length; i++) { len += dist(pts[i - 1], pts[i]); cum.push(len); }
    const t = { sig, pts, len, cum };
    tables.set(l, t);
    return t;
  }
  const length = l => (l.route || hasCurve(l)) ? table(l).len : dist(l.from, l.to);
  // +1 = runs to the right, -1 = to the left, 0 = toward / away from the camera (arrow line)
  function screenDir(l) { if (l.route) return 0; const dx = l.to.x - l.from.x; return Math.abs(dx) < MIN_SCREEN_RUN ? 0 : Math.sign(dx); }
  // A route line: t is the fraction of its length. Returns {x, y, z, tx, tz} (the way she heads, unit in x / depth, 0 when straight up).
  function routeAt(l, t) {
    const T = table(l), pts = T.pts;
    const d = Math.max(0, Math.min(1, t)) * T.len;
    let lo = 0, hi = pts.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (T.cum[mid] <= d) lo = mid; else hi = mid; }
    const a = pts[lo], b = pts[hi], seg = T.cum[hi] - T.cum[lo], f = seg < 1e-9 ? 0 : (d - T.cum[lo]) / seg;
    const dx = b.x - a.x, dz = (b.z || 0) - (a.z || 0), h = Math.hypot(dx, dz);
    return { x: a.x + dx * f, y: (a.y || 0) + ((b.y || 0) - (a.y || 0)) * f, z: (a.z || 0) + dz * f, tx: h > 1e-9 ? dx / h : 0, tz: h > 1e-9 ? dz / h : 0 };
  }
  function pointAt(l, t) {
    if (l.route) return routeAt(l, t);
    t = Math.max(0, Math.min(1, t));
    const span = l.to.x - l.from.x;
    if (hasCurve(l) && Math.abs(span) >= MIN_SCREEN_RUN) {
      const pts = table(l).pts, x = l.from.x + span * t, dir = Math.sign(span);
      let lo = 0, hi = pts.length - 1;
      while (hi - lo > 1) { const mid = (lo + hi) >> 1; if ((pts[mid].x - x) * dir <= 0) lo = mid; else hi = mid; }
      const a = pts[lo], b = pts[hi], dx = b.x - a.x, f = Math.abs(dx) < 1e-9 ? 0 : Math.max(0, Math.min(1, (x - a.x) / dx));
      return { x, y: a.y + (b.y - a.y) * f, z: a.z + (b.z - a.z) * f };
    }
    return { x: l.from.x + span * t, y: (l.from.y || 0) + ((l.to.y || 0) - (l.from.y || 0)) * t, z: (l.from.z || 0) + ((l.to.z || 0) - (l.from.z || 0)) * t };
  }
  // How far the line goes back (z) for each metre across (x) at t: the direction she is turned to when walking it.
  function slopeAt(l, t) {
    const e = 0.02, a = pointAt(l, Math.max(0, t - e)), b = pointAt(l, Math.min(1, t + e)), dx = b.x - a.x;
    return Math.abs(dx) < 1e-6 ? 0 : (b.z - a.z) / dx;
  }
  // The curve as a polyline for drawing: [{x, y, z}].
  const outline = l => (l.route || hasCurve(l)) ? table(l).pts : [l.from, l.to];
  // The change of t for one step: `input` = -1 (Left), +1 (Right), `forward` = Action / Up held on an arrow line or an auto line.
  function stepT(l, input, forward, dt, speed) {
    const len = length(l);
    if (!(len > 0) || !(speed > 0)) return 0;
    const d = screenDir(l);
    let sign = 0;
    if (l.auto) sign = forward || input ? 1 : 0;
    else if (d === 0) sign = forward ? 1 : 0;
    else sign = input === d ? 1 : (input === -d ? -1 : 0);
    return sign * speed * dt / len;
  }
  // Which end of line l is t at: 'from', 'to' or null.
  const endOf = (t, eps = 1e-6) => t <= eps ? 'from' : (t >= 1 - eps ? 'to' : null);
  // The ways on from a line's end: every other line with an end at the same spot, {line, end 'from'|'to' (where it joins)}.
  function waysOn(lines, line, end) {
    const here = line[end], out = [];
    for (const o of lines) {
      if (o === line || o.id === line.id) continue;
      for (const e of ['from', 'to']) if (dist(o[e], here) <= JOIN) { out.push({ line: o, end: e }); break; }
    }
    return out;
  }
  // What happens at an end: {kind 'end'} nothing further; {kind 'auto', next} one way on; {kind 'choice', options} Action offers them.
  function atJunction(lines, line, end) {
    const ways = waysOn(lines, line, end);
    if (!ways.length) return { kind: 'end' };
    if (ways.length === 1) return { kind: 'auto', next: ways[0] };
    return { kind: 'choice', options: ways.map(w => ({ line: w.line, end: w.end, label: w.line.label || w.line.name || w.line.id })) };
  }
  // Join a line at a given end: the starting t and the direction it will be walked in.
  const enter = way => ({ line: way.line, t: way.end === 'from' ? 0 : 1 });
  // Camera offsets while on a line: only lines that follow.
  function cameraFor(line, t) { return line && line.camera === 'follow' ? pointAt(line, t) : null; }
  // A route over lines from one line to another (breadth first through junctions): [line ids] or null.
  function route(lines, fromId, toId) {
    const by = new Map(lines.map(l => [l.id, l]));
    if (!by.has(fromId) || !by.has(toId)) return null;
    const prev = new Map([[fromId, null]]), queue = [fromId];
    while (queue.length) {
      const id = queue.shift();
      if (id === toId) { const out = []; for (let c = id; c; c = prev.get(c)) out.unshift(c); return out; }
      for (const e of ['from', 'to']) for (const w of waysOn(lines, by.get(id), e)) if (!prev.has(w.line.id)) { prev.set(w.line.id, id); queue.push(w.line.id); }
    }
    return null;
  }
  root.SideScrollWalkingLines = Object.freeze({ screenDir, pointAt, stepT, endOf, waysOn, atJunction, enter, cameraFor, route, length, hasCurve, anchors, segment, slopeAt, outline, routeAt });
  if (typeof module !== 'undefined' && module.exports) module.exports = root.SideScrollWalkingLines;
})(typeof window !== 'undefined' ? window : globalThis);
