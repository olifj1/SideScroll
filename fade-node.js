/* SideScroll Fade nodes (window.SideScrollFadeNode): a world node that fades one placed object as the player comes near,
 * made for the front of a house: walk in and the front becomes see-through, walk out and it comes back.
 *
 * A Fade node is a placed editor node (asset `fade-node`, like a Light or Camera node) carrying `obj.fadeNode`:
 *   {target (the id of the object it fades), radius (m), min (opacity inside), max (opacity outside), easeIn (s), easeOut (s)}
 * The player is "inside" while her distance to the node, across and in depth, is within the radius. Opacity eases from max
 * to min over easeIn seconds on the way in and back over easeOut on the way out (smoothstep, so it starts and stops softly).
 * Several nodes may fade the same object: the lowest opacity wins. Runs in play and in the editor's ▶ Play only; nothing is
 * stored but the node's own settings, which travel with the node on every save path (sidescroll.js `pointLightField`).
 *   api: {nodes() → [{id, x, y, z, fade, volume?}], playerX(), playerZ(), playerY?(), active()} */
(function (root) {
  'use strict';
  const DEFAULT = Object.freeze({ target: '', radius: 4, min: 0.15, max: 1, easeIn: 0.4, easeOut: 0.6 });
  const num = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
  const round = (n, k) => Math.round(n * k) / k;
  function clean(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const min = round(num(raw.min, 0, 1, DEFAULT.min), 100), max = round(num(raw.max, 0, 1, DEFAULT.max), 100);
    return {
      target: String(raw.target || '').slice(0, 120),
      radius: round(num(raw.radius, 0.5, 20, DEFAULT.radius), 10),
      min: Math.min(min, max), max: Math.max(min, max),
      easeIn: round(num(raw.easeIn, 0, 5, DEFAULT.easeIn), 100), easeOut: round(num(raw.easeOut, 0, 5, DEFAULT.easeOut), 100)
    };
  }
  const smooth = v => { const k = Math.max(0, Math.min(1, v)); return k * k * (3 - 2 * k); };
  // t: 0 = fully out (max opacity) … 1 = fully in (min opacity). Moves towards where the player is, at the ease time's pace.
  function step(t, inside, dt, fade) {
    const secs = inside ? fade.easeIn : fade.easeOut;
    if (!(secs > 0)) return inside ? 1 : 0;
    return inside ? Math.min(1, t + dt / secs) : Math.max(0, t - dt / secs);
  }
  const alpha = (t, fade) => fade.max + (fade.min - fade.max) * smooth(t);
  const Vol = root.SideScrollVolume || (typeof require !== 'undefined' ? require('./trigger-volume.js') : null);
  // A node may carry a box volume (trigger-volume.js) instead of the radius; py = her feet's world height.
  const insideOf = (node, px, pz, fade, py) => {
    const vol = Vol && Vol.clean(node.volume);
    return Vol ? Vol.inside(vol, fade.radius, node, { x: px, y: py, z: pz }) : Math.hypot(node.x - px, node.z - pz) <= fade.radius;
  };

  function create(api) {
    const state = new Map();   // node id → t
    const alphas = new Map();  // target object id → opacity factor
    function update(dt) {
      alphas.clear();
      if (!api.active()) { state.clear(); return; }
      const px = api.playerX(), pz = api.playerZ(), py = api.playerY ? api.playerY() : undefined, seen = new Set();
      for (const n of api.nodes()) {
        const fade = clean(n.fade);
        if (!fade || !fade.target) continue;
        seen.add(n.id);
        const inNow = insideOf(n, px, pz, fade, py);
        const t = step(state.get(n.id) ?? (inNow ? 1 : 0), inNow, dt, fade);
        state.set(n.id, t);
        const a = alpha(t, fade), prior = alphas.get(fade.target);
        alphas.set(fade.target, prior === undefined ? a : Math.min(prior, a));
      }
      for (const id of [...state.keys()]) if (!seen.has(id)) state.delete(id);
    }
    return { update, alphaFor: id => (alphas.size ? (alphas.get(id) ?? 1) : 1), any: () => alphas.size > 0, alphaList: () => [...alphas.values()] };
  }
  const exported = Object.freeze({ DEFAULT, clean, step, alpha, insideOf, create });
  root.SideScrollFadeNode = exported;
  if (typeof module !== 'undefined' && module.exports) module.exports = exported;
})(typeof window !== 'undefined' ? window : globalThis);
