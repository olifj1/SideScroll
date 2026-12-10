/* SideScroll · mechanism paths (window.SideScrollMechPaths) — logic stage 6, docs/LOGIC_SYSTEM_PLAN.md.
 *
 * A mechanism part can follow a curve instead of turning or sliding (what the old Cart Path did for the
 * broken bridge's handcart). The part's move is
 *   {kind 'path', x0, y0 (start), x1, y1 (first bend), x2, y2 (second bend), x3, y3 (end),
 *    spin (° turned by the end, + clockwise), speeds [start, middle, end] (×, how fast along the curve)}
 * x in metres from the puzzle's marker, y in metres above the floor at the marker (the part's base). One
 * cubic curve; the mechanism's value 0…1 is time along it and `speeds` share that time out along its length
 * (the old cart's START / MID / END), so a part can roll off slowly and drop fast.
 * At 0 the part is wherever it stands (pushed there, say); just above 0 it eases onto the curve.
 * Pure: no DOM, no game state. Tests: node tools/test_logic.js.
 */
(() => {
  'use strict';
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const smooth = t => t * t * (3 - 2 * t);
  const lerp = (a, b, t) => a + (b - a) * t;
  const EASE_IN = 0.08; // the part eases from where it stands onto the curve over this much of the value

  function points(m) {
    return [[m.x0, m.y0], [m.x1, m.y1], [m.x2, m.y2], [m.x3, m.y3]].map(([x, y]) => ({ x: Number(x) || 0, y: Number(y) || 0 }));
  }
  function bezier(p, t) {
    const u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
    return { x: a * p[0].x + b * p[1].x + c * p[2].x + d * p[3].x, y: a * p[0].y + b * p[1].y + c * p[2].y + d * p[3].y };
  }
  // How fast the part goes at a fraction of the curve's length: start → middle → end, eased between.
  function speedAt(speeds, s) {
    const [a, b, c] = (Array.isArray(speeds) ? speeds : []).map(v => clamp(Number(v) || 1, 0.2, 3)).concat([1, 1, 1]).slice(0, 3);
    return s <= 0.5 ? lerp(a, b, smooth(s * 2)) : lerp(b, c, smooth((s - 0.5) * 2));
  }
  // Time (0…1) → place on the curve: {t (curve parameter), along (fraction of its length)}.
  const STEPS = 56;
  const cache = new WeakMap();
  function table(m) {
    let tab = cache.get(m);
    if (tab) return tab;
    const p = points(m), samples = [{ t: 0, dist: 0, time: 0 }];
    let prev = p[0], length = 0;
    for (let i = 1; i <= STEPS; i++) {
      const t = i / STEPS, q = bezier(p, t);
      length += Math.hypot(q.x - prev.x, q.y - prev.y); prev = q;
      samples.push({ t, dist: length, time: 0 });
    }
    let total = 0;
    for (let i = 1; i < samples.length; i++) {
      const a = samples[i - 1], b = samples[i];
      const mid = length > 1e-6 ? (a.dist + b.dist) / 2 / length : 0;
      total += (b.dist - a.dist) / Math.max(0.05, speedAt(m.speeds, mid));
      b.time = total;
    }
    tab = { p, samples, length, total };
    cache.set(m, tab);
    return tab;
  }
  function timed(m, v) {
    const k = clamp(Number(v) || 0, 0, 1), tab = table(m);
    if (tab.length < 1e-4 || tab.total < 1e-9) return { t: k, along: k };
    const target = k * tab.total, s = tab.samples;
    let hi = 1;
    while (hi < s.length - 1 && s[hi].time < target) hi++;
    const a = s[hi - 1], b = s[hi], q = clamp((target - a.time) / Math.max(1e-9, b.time - a.time), 0, 1);
    return { t: lerp(a.t, b.t, q), along: clamp(lerp(a.dist, b.dist, q) / tab.length, 0, 1) };
  }
  // Where the part's base is at value v: {x, y (marker / floor units), spin (degrees, + clockwise)}.
  // from: {x, y} where it stands (same units) — it eases from there onto the curve just after 0.
  function at(m, v, from = null) {
    const tab = table(m), k = clamp(Number(v) || 0, 0, 1), tt = timed(m, k), q = bezier(tab.p, tt.t);
    // The spin happens over the curve after its first tenth (as the old cart tipped as it dropped).
    const spin = (Number(m.spin) || 0) * smooth(clamp((tt.along - 0.1) / 0.9, 0, 1));
    if (!from || k >= EASE_IN) return { x: q.x, y: q.y, spin };
    const e = smooth(k / EASE_IN);
    return { x: lerp(from.x, q.x, e), y: lerp(from.y, q.y, e), spin };
  }
  // A few points along it (for drawing the curve in the editor).
  function sample(m, count = 24) {
    const p = points(m), out = [];
    for (let i = 0; i <= count; i++) out.push(bezier(p, i / count));
    return out;
  }
  // A clean move (puzzle-logic.js keeps the same fields; this is the default a new one starts from).
  function starter(x = 0, y = 0) {
    return { kind: 'path', x0: x, y0: y, x1: x + 1, y1: y + 0.2, x2: x + 2.5, y2: y + 0.2, x3: x + 3.5, y3: y - 1.5, spin: 0, speeds: [1, 1, 1] };
  }

  // A moved part's steps (the game's mechStepsOf: each {angle (rad, about hx, hy from the origin ox, oy), dx, dy}, in
  // order) applied to a point, and undone (the point on the part as placed) — so whoever stands on a part can be carried
  // with it (logic stage 5: the player rides a drawbridge or a lift).
  function moveSteps(steps, x, y, ox, oy) {
    let px = x, py = y;
    for (const st of steps || []) {
      if (st.angle) {
        const hx = ox + st.hx, hy = oy + st.hy, c = Math.cos(st.angle), s = Math.sin(st.angle), dx = px - hx, dy = py - hy;
        px = hx + dx * c - dy * s; py = hy + dx * s + dy * c;
      }
      px += st.dx || 0; py += st.dy || 0;
    }
    return { x: px, y: py };
  }
  function unmoveSteps(steps, x, y, ox, oy) {
    let px = x, py = y;
    for (const st of [...(steps || [])].reverse()) {
      px -= st.dx || 0; py -= st.dy || 0;
      if (st.angle) {
        const hx = ox + st.hx, hy = oy + st.hy, c = Math.cos(-st.angle), s = Math.sin(-st.angle), dx = px - hx, dy = py - hy;
        px = hx + dx * c - dy * s; py = hy + dx * s + dy * c;
      }
    }
    return { x: px, y: py };
  }

  window.SideScrollMechPaths = Object.freeze({ at, timed, sample, starter, speedAt, EASE_IN, moveSteps, unmoveSteps });
})();
