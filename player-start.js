/* SideScroll player start (window.SideScrollPlayerStart): the placed node that says where a new game begins.
 *
 * The built-in `player-start` node (WORLD OBJECTS → PLAYER START, or the TEST bar's 📍 Start here) is a scene object like a
 * Camera or Fade node. Its x / z are where she stands (z = her layer's depth), its floor level her height, and
 * `obj.playerStart = {facing 1 | -1, line?, cam?}` the way she faces, the walking line she was on and the camera's layer
 * offset (the same things `walkLines.saved()` keeps with her position). More than one may be placed: the last placed is used.
 * The older World Lab START (`sidescroll.world.player-start.v1`, x and facing only) is used when there is no node.
 *   clean(raw) → {facing, off?, line?, cam?}  (off: true = the editor ignores the node and opens where she last was; the game never does)
 *   enabled(node) → false when switched off
 *   pick(objects) → the node to use, or null
 *   position(node, pathZ, rise?) → {x, facing, z (depth from the main path, only when not 0), y (floor above the ground, only when not 0), line?, cam?} as saved with her position */
(function (root) {
  'use strict';
  const NAME = 'player-start';
  const round = n => Math.round(n * 1000) / 1000;
  function clean(raw) {
    const o = { facing: raw && Number(raw.facing) === -1 ? -1 : 1 };
    if (raw && raw.off) o.off = true; // switched off for the editor (the game always uses it)
    if (raw && raw.line) o.line = String(raw.line).slice(0, 120);
    if (raw && Number.isFinite(Number(raw.cam)) && raw.cam !== null && raw.cam !== '') o.cam = round(Number(raw.cam));
    return o;
  }
  function pick(objects) {
    let found = null;
    for (const o of objects || []) if (o && !o.deleted && o.assetName === NAME && !o.puzzleInstanceId && Number.isFinite(Number(o.x))) found = o;
    return found;
  }
  const enabled = node => !(node && node.playerStart && node.playerStart.off);
  function position(node, pathZ, rise) {
    const s = clean(node.playerStart), out = { x: Number(node.x), facing: s.facing }, z = (Number(node.z) || 0) - (pathZ || 0);
    if (Math.abs(z) > 1e-6) out.z = round(z);
    if (Number.isFinite(rise) && Math.abs(rise) > 0.05) out.y = round(rise); // her floor above the ground there (a start upstairs)
    if (s.line) out.line = s.line;
    if (s.cam !== undefined) out.cam = s.cam;
    return out;
  }
  const exported = Object.freeze({ NAME, clean, pick, enabled, position });
  root.SideScrollPlayerStart = exported;
  if (typeof module !== 'undefined' && module.exports) module.exports = exported;
})(typeof window !== 'undefined' ? window : globalThis);
