/* SideScroll volume controls (window.SideScrollVolumeControls): the "Box volume" checkbox and its Width / Height / Depth / Turn
 * sliders, added to a node's editor panel (Thought, Camera, Fade). See trigger-volume.js for what the volume means.
 *   mount({panel, after, radiusRow, node(), changed(node), commit(node)}) → {sync()}
 *     panel: the editor panel element; after: the row to insert the controls after (usually the radius row);
 *     radiusRow: the radius label, hidden while the box is on; node(): the selected node or null;
 *     changed(node): called while a slider moves (live); commit(node): on release / tick (save).
 *   sync() is called from the panel's own sync each time it shows: it writes to the page only when something changed. */
(function (root) {
  'use strict';
  const V = () => root.SideScrollVolume;
  const ROWS = [
    ['w', 'WIDTH', 0.5, 40, 0.1, v => `${v.toFixed(1)} m`],
    ['h', 'HEIGHT', 0.5, 20, 0.1, v => `${v.toFixed(1)} m`],
    ['d', 'DEPTH', 0.5, 30, 0.1, v => `${v.toFixed(1)} m`],
    ['yaw', 'TURN', -180, 180, 1, v => `${Math.round(v)}°`]
  ];
  function mount(o) {
    const doc = root.document, wrap = doc.createElement('div');
    wrap.className = 'sidescroll-volume-controls';
    const box = doc.createElement('label');
    box.className = 'sidescroll-thought-radius-label sidescroll-volume-check';
    box.innerHTML = '<span>BOX VOLUME <small>instead of the radius</small></span><input type="checkbox">';
    const tick = box.querySelector('input'); wrap.appendChild(box);
    const rows = {};
    for (const [key, label, min, max, step, fmt] of ROWS) {
      const row = doc.createElement('label'); row.className = 'sidescroll-thought-radius-label';
      row.innerHTML = `<span>${label} <b></b></span><input type="range" min="${min}" max="${max}" step="${step}">`;
      rows[key] = { row, input: row.querySelector('input'), out: row.querySelector('b'), fmt };
      wrap.appendChild(row);
    }
    o.after.insertAdjacentElement('afterend', wrap);
    wrap.addEventListener('pointerdown', e => e.stopPropagation(), { passive: true });
    tick.addEventListener('change', () => {
      const n = o.node(); if (!n) return;
      if (tick.checked) n.volume = { ...V().DEFAULT }; else delete n.volume;
      o.changed(n); o.commit(n); sync();
    });
    for (const key of Object.keys(rows)) {
      const r = rows[key];
      r.input.addEventListener('input', () => {
        const n = o.node(); if (!n) return;
        n.volume = V().clean({ ...(n.volume || V().DEFAULT), box: true, [key]: Number(r.input.value) });
        r.out.textContent = r.fmt(n.volume[key]); o.changed(n);
      });
      r.input.addEventListener('change', () => { const n = o.node(); if (n) o.commit(n); });
    }
    let shown = null;
    function sync() {
      const n = o.node(), vol = n ? V().clean(n.volume) : null, on = !!vol;
      if (tick.checked !== on) tick.checked = on;
      if (wrap.dataset.on !== String(on)) {
        wrap.dataset.on = String(on);
        for (const key of Object.keys(rows)) rows[key].row.hidden = !on;
        if (o.radiusRow) o.radiusRow.hidden = on;
      }
      if (!vol) return;
      for (const key of Object.keys(rows)) {
        const r = rows[key];
        if (root.document.activeElement !== r.input && r.input.value !== String(vol[key])) r.input.value = String(vol[key]);
        const t = r.fmt(vol[key]); if (r.out.textContent !== t) r.out.textContent = t;
      }
    }
    return { sync };
  }
  root.SideScrollVolumeControls = Object.freeze({ mount });
})(typeof window !== 'undefined' ? window : globalThis);
