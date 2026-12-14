/* SideScroll: the ground shadow settings of the active 3D character, shown in the game's Light panel.
 * window.SideScrollShadowPanel.create({ root, current(), isLibrary(id), liveSetup(id), changed(id) }) → { sync() }
 *   root: the element inside the Light panel to fill; current() → {id, name, shadow} or null (no 3D body: hidden).
 * Changes are saved where Character Lab saves them: the character's setup.body3d.shadow, in the character library entry
 * (library characters) or in sidescroll.animlab.setup.v1 (original characters). No new storage key.
 */
(() => {
  'use strict';
  const S = window.SideScrollShapes3D;
  if (!S) return;
  const LIBRARY_KEY = 'sidescroll.animlab.character-library.v1';
  const SETUP_KEY = 'sidescroll.animlab.setup.v1';
  const FIELDS = [
    ['strength', 'DARKNESS', 0, 1, 0.01], ['softness', 'SOFTNESS', 0, 1, 0.01],
    ['lean', 'SLANT SIDEWAYS', -1, 1, 0.01], ['back', 'SLANT AWAY', -1, 1, 0.01], ['fade', 'LIGHTEST AT JUMP HEIGHT ×', 0.1, 3, 0.05]
  ];

  function create(host) {
    const root = host.root;
    if (!root) return { sync() {} };
    const parse = key => { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch (_) { return null; } };

    // Writes `shadow` into the character's saved setup (and the live copy of a library character's setup).
    function save(id, shadow) {
      if (host.isLibrary(id)) {
        const library = parse(LIBRARY_KEY);
        const entry = library?.entries?.find(e => e && e.id === id);
        if (entry?.setup?.body3d) { entry.setup.body3d.shadow = shadow; localStorage.setItem(LIBRARY_KEY, JSON.stringify(library)); }
        const live = host.liveSetup(id);
        if (live?.body3d) live.body3d.shadow = shadow;
      } else {
        const all = parse(SETUP_KEY);
        if (all?.[id]?.body3d) { all[id].body3d.shadow = shadow; localStorage.setItem(SETUP_KEY, JSON.stringify(all)); }
      }
      host.changed(id);
    }

    const title = document.createElement('div');
    title.className = 'sidescroll-shadow-title';
    const on = document.createElement('input');
    on.type = 'checkbox';
    const onLabel = document.createElement('label');
    onLabel.className = 'sidescroll-shadow-on';
    const onText = document.createElement('span');
    onText.textContent = 'SHADOW ON';
    onLabel.append(on, onText);
    root.append(title, onLabel);
    const rows = FIELDS.map(([key, label, min, max, step]) => {
      const row = document.createElement('label');
      const span = document.createElement('span');
      const text = document.createElement('i');
      text.textContent = label;
      const value = document.createElement('b');
      span.append(text, value);
      const range = document.createElement('input');
      range.type = 'range'; range.min = min; range.max = max; range.step = step;
      row.append(span, range);
      root.append(row);
      range.addEventListener('input', () => {
        const cur = host.current();
        if (!cur) return;
        const next = S.cleanShadow({ ...cur.shadow, [key]: Number(range.value) });
        value.textContent = next[key].toFixed(2);
        save(cur.id, next);
      });
      return { key, range, value };
    });
    on.addEventListener('change', () => {
      const cur = host.current();
      if (!cur) return;
      save(cur.id, S.cleanShadow({ ...cur.shadow, on: on.checked }));
      sync();
    });

    let shown = '';
    // Called when the panel opens and when the character changes; writes the page only on a change.
    function sync() {
      const cur = host.current();
      root.hidden = !cur;
      if (!cur) { shown = ''; return; }
      const key = cur.id + JSON.stringify(cur.shadow);
      if (key === shown) return;
      shown = key;
      title.textContent = `GROUND SHADOW · ${String(cur.name || cur.id).toUpperCase()}`;
      on.checked = cur.shadow.on !== false;
      for (const r of rows) {
        if (document.activeElement !== r.range) r.range.value = String(cur.shadow[r.key]);
        r.value.textContent = Number(cur.shadow[r.key]).toFixed(2);
        r.range.disabled = !on.checked;
      }
    }
    return { sync };
  }
  window.SideScrollShadowPanel = Object.freeze({ create });
})();
