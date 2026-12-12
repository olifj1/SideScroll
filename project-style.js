/* SideScroll project style (docs/PROJECTS_PLAN.md stages 3 and 5): settings that make one project's game
 * different from another's, kept as that project's own content (`sidescroll.project-style.v1`, World area,
 * published with the project). Engine features read these settings, never the project's id. With no record
 * (Woodland) everything is today's behaviour.
 *
 * Today: `woodlandArt` (default true) — whether the libraries (the game editor's asset library and pickers,
 * Asset Lab's list, Character Lab's props and scene objects) offer Woodland's built-in art. A new project is
 * made with false (§5.3: it starts with no art). Engine objects (Thought / Camera nodes, Light) and the
 * project's own imported assets are always offered. Stage 5 adds renderer look, characters allowed, UI skin.
 */
(() => {
  'use strict';
  const KEY = 'sidescroll.project-style.v1';
  const SCHEMA = 'sidescroll.project-style.v1';
  let cached = null, cachedText;
  function load() {
    let text = null;
    try { text = localStorage.getItem(KEY); } catch (_) {}
    if (text === cachedText && cached) return cached;
    let raw = null;
    try { raw = JSON.parse(text || 'null'); } catch (_) {}
    cachedText = text;
    cached = Object.freeze({ schema: SCHEMA, woodlandArt: raw?.woodlandArt !== false });
    return cached;
  }
  window.SideScrollProjectStyle = Object.freeze({
    KEY, SCHEMA, load,
    woodlandArt: () => load().woodlandArt,
    // Whether a library lists this asset: imported ones always; built-in ones while woodlandArt is on.
    offers: asset => !!asset && (!!asset.imported || load().woodlandArt),
    // A new project's record (project-store.js setUp).
    fresh: () => ({ schema: SCHEMA, woodlandArt: false })
  });
})();
