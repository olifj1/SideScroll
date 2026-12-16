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
 * Positions on a line are t = 0…1 from `from` to `to`. */
(function (root) {
  'use strict';
  const MIN_SCREEN_RUN = 0.15; // metres of x a line needs to count as left / right
  const JOIN = 0.35;           // metres: two line ends this close are one junction
  const dist = (a, b) => Math.hypot(a.x - b.x, (a.y || 0) - (b.y || 0), (a.z || 0) - (b.z || 0));
  const length = l => dist(l.from, l.to);
  // +1 = runs to the right, -1 = to the left, 0 = toward / away from the camera (arrow line)
  function screenDir(l) { const dx = l.to.x - l.from.x; return Math.abs(dx) < MIN_SCREEN_RUN ? 0 : Math.sign(dx); }
  function pointAt(l, t) {
    t = Math.max(0, Math.min(1, t));
    return { x: l.from.x + (l.to.x - l.from.x) * t, y: (l.from.y || 0) + ((l.to.y || 0) - (l.from.y || 0)) * t, z: (l.from.z || 0) + ((l.to.z || 0) - (l.from.z || 0)) * t };
  }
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
  root.SideScrollWalkingLines = Object.freeze({ screenDir, pointAt, stepT, endOf, waysOn, atJunction, enter, cameraFor, route, length });
  if (typeof module !== 'undefined' && module.exports) module.exports = root.SideScrollWalkingLines;
})(typeof window !== 'undefined' ? window : globalThis);
