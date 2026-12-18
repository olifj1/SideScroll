/* SideScroll: multi-select in the game editor — pick several placed assets and set their X, Y or Z together,
 * or space them evenly in a row.
 * window.SideScrollMultiSelect (play only, before sidescroll.js). Session only: nothing here is saved.
 *   spread(items, gap, mode) — pure: items [{id, value, size}] in any order → [{id, value}]; sorted by value,
 *     the first keeps its place and each next sits `gap` after the one before: mode 'centres' (gap between
 *     middles) or 'edges' (gap between edges, using each item's size).
 *   create(host) → {active(), setActive(on), toggle(obj), has(obj), count(), objects(), clear(), draw(ctx), sync()}
 *     host {panel (element), objects() → every placed object, editable(obj), bounds(obj) → screen box | null,
 *           value(obj, axis 'x'|'y'|'z'), size(obj, axis), setAxis(obj, axis, value) → bool, noted(obj) (called when added, for Undo), done(obj) (save one
 *           object's edit), finished() (once, after a batch), note(text), changed() (mode or members changed)}
 * Applying loops the host's own move for the selected object, so every rule that holds for a single move
 * (floor height, gameplay layers, groups, puzzles) holds here; edits within 350 ms are one Undo step.
 */
(() => {
  'use strict';

  function spread(items, gap, mode) {
    const list = (items || []).map((it, i) => ({ ...it, i })).sort((a, b) => (a.value - b.value) || (a.i - b.i));
    const out = [];
    let prev = null;
    for (const it of list) {
      let v = it.value;
      if (prev) v = prev.value + (mode === 'edges' ? (prev.size || 0) / 2 + gap + (it.size || 0) / 2 : gap);
      out.push({ id: it.id, value: Math.round(v * 1000) / 1000 });
      prev = { value: v, size: it.size };
    }
    return out;
  }

  const CSS = `
  #sidescroll-multi-panel .multi-row{display:grid;grid-template-columns:34px minmax(0,1fr) 62px;gap:6px;align-items:center;margin:6px 0}
  #sidescroll-multi-panel .multi-row>b{font-size:13px;color:#b9cbc8;letter-spacing:.05em}
  #sidescroll-multi-panel input[type=number],#sidescroll-multi-panel select{width:100%;min-height:32px;box-sizing:border-box;border:1px solid rgba(237,244,244,.22);border-radius:8px;background:rgba(255,255,255,.08);color:#f2f7f8;font-size:13px;padding:0 8px}
  #sidescroll-multi-panel button.multi-btn{min-height:32px;border:1px solid rgba(237,244,244,.22);border-radius:8px;background:rgba(255,255,255,.1);color:#f2f7f8;font-size:12.5px;font-weight:800}
  #sidescroll-multi-panel button.multi-btn.wide{width:100%;margin:5px 0}
  #sidescroll-multi-panel h4{margin:12px 0 4px;font-size:13px;letter-spacing:.04em;color:#e6f2f0}
  #sidescroll-multi-panel .multi-count{font-size:12.5px;color:#b9cbc8;margin:2px 0 6px}
  #sidescroll-multi-panel .multi-sp{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:6px;margin:6px 0}`;

  function create(host) {
    const panel = host.panel;
    const ids = []; // member object ids, in the order they were tapped
    let on = false;
    const byId = () => { const m = new Map(); for (const o of host.objects()) if (o?.id) m.set(o.id, o); return m; };
    const objects = () => { const m = byId(); return ids.map(id => m.get(id)).filter(o => o && !o.deleted); };

    const style = document.createElement('style');
    style.textContent = CSS;
    document.head.append(style);

    panel.innerHTML = `
      <div class="sidescroll-thought-head"><span><small>EDITOR</small><strong>SELECT SEVERAL</strong></span><button type="button" data-multi-close aria-label="Stop selecting several">×</button></div>
      <div class="multi-count" data-multi-count></div>
      <button type="button" class="multi-btn wide" data-multi-same>Also select every copy of the last one tapped</button>
      <button type="button" class="multi-btn wide" data-multi-clear>Clear the selection</button>
      <h4>Set or move together</h4>
      <label class="multi-row" style="grid-template-columns:1fr"><select data-multi-how><option value="set">Set to a position</option><option value="add">Move by an amount</option></select></label>
      ${['x', 'y', 'z'].map(a => `<div class="multi-row"><b>${a.toUpperCase()}</b><input type="number" step="0.05" inputmode="decimal" data-multi-value="${a}" placeholder="metres"><button type="button" class="multi-btn" data-multi-apply="${a}">Apply</button></div>`).join('')}
      <h4>Space in a row</h4>
      <div class="multi-sp"><select data-multi-axis><option value="x">Along X</option><option value="z">Along Z (depth)</option></select><select data-multi-mode><option value="centres">Gap between middles</option><option value="edges">Gap between edges</option></select></div>
      <div class="multi-row" style="grid-template-columns:34px minmax(0,1fr) 62px"><b>GAP</b><input type="number" step="0.05" inputmode="decimal" value="0.5" data-multi-gap><button type="button" class="multi-btn" data-multi-spread>Space</button></div>
      <p>Tap Select several in the tool bar, then tap each asset to add it or take it off. X, Y (floor height) and Z (depth) are set the same way as for one asset. Space keeps the left-most (or nearest) one where it is and lines the rest up after it.</p>`;
    const q = s => panel.querySelector(s);
    const countEl = q('[data-multi-count]');

    function sync() {
      const n = objects().length;
      if (countEl) countEl.textContent = n === 0 ? 'Tap assets to add them.' : `${n} selected`;
      panel.hidden = !on;
      host.changed?.();
    }
    function setActive(next) {
      next = !!next;
      if (on === next) return;
      on = next;
      if (!on) ids.length = 0;
      sync();
    }
    function toggle(obj) {
      if (!obj?.id || !host.editable(obj)) return false;
      const i = ids.indexOf(obj.id);
      if (i >= 0) ids.splice(i, 1); else { ids.push(obj.id); host.noted?.(obj); } // noted: so Undo knows where it was
      sync();
      return true;
    }
    const has = obj => !!obj?.id && ids.includes(obj.id);
    function clear() { ids.length = 0; sync(); }

    function applyTo(entries, axis) { // entries [{obj, value}]
      let moved = 0, kept = 0;
      for (const { obj, value } of entries) {
        const before = host.value(obj, axis);
        if (host.setAxis(obj, axis, value) !== false && Math.abs(host.value(obj, axis) - value) < 0.02) moved++;
        else if (Math.abs(host.value(obj, axis) - before) < 1e-6) kept++;
        host.done(obj);
      }
      host.finished?.();
      host.note(`${axis.toUpperCase()} set on ${moved} of ${entries.length}${kept ? ` · ${kept} could not move (locked layer?)` : ''}`);
      sync();
    }

    panel.addEventListener('click', ev => {
      const btn = ev.target.closest('button');
      if (!btn) return;
      const list = objects();
      if (btn.hasAttribute('data-multi-close')) { setActive(false); return; }
      if (btn.hasAttribute('data-multi-clear')) { clear(); return; }
      if (btn.hasAttribute('data-multi-same')) {
        const last = list[list.length - 1];
        if (!last) return;
        for (const o of host.objects()) if (o && !o.deleted && o.assetName === last.assetName && host.editable(o) && !ids.includes(o.id)) { ids.push(o.id); host.noted?.(o); }
        sync(); return;
      }
      if (btn.hasAttribute('data-multi-apply')) {
        const axis = btn.getAttribute('data-multi-apply');
        const raw = q(`[data-multi-value="${axis}"]`).value.trim();
        const n = Number(raw);
        if (!list.length || raw === '' || !Number.isFinite(n)) { host.note(list.length ? `Type a number for ${axis.toUpperCase()} first` : 'Select some assets first'); return; }
        const add = q('[data-multi-how]').value === 'add';
        applyTo(list.map(obj => ({ obj, value: add ? host.value(obj, axis) + n : n })), axis);
        return;
      }
      if (btn.hasAttribute('data-multi-spread')) {
        if (list.length < 2) { host.note('Select at least two assets'); return; }
        const axis = q('[data-multi-axis]').value, mode = q('[data-multi-mode]').value;
        const gap = Number(q('[data-multi-gap]').value);
        if (!Number.isFinite(gap)) { host.note('Type a gap first'); return; }
        const placed = spread(list.map(o => ({ id: o.id, value: host.value(o, axis), size: host.size(o, axis) })), gap, mode);
        const m = new Map(list.map(o => [o.id, o]));
        applyTo(placed.map(p => ({ obj: m.get(p.id), value: p.value })), axis);
      }
    });
    q('[data-multi-close]')?.addEventListener('click', () => {});

    function draw(ctx) {
      if (!on) return;
      const list = objects();
      ctx.save();
      ctx.lineWidth = 3; ctx.font = '800 12px -apple-system,BlinkMacSystemFont,sans-serif'; ctx.textAlign = 'center';
      list.forEach((obj, i) => {
        const b = host.bounds(obj);
        if (!b) return;
        ctx.strokeStyle = '#ffd93b'; ctx.fillStyle = 'rgba(255,217,59,.14)';
        ctx.setLineDash([8, 5]);
        ctx.fillRect(b.left, b.top, b.width, b.height);
        ctx.strokeRect(b.left, b.top, b.width, b.height);
        ctx.setLineDash([]);
        ctx.fillStyle = '#ffd93b';
        ctx.beginPath(); ctx.arc(b.left + 11, b.top + 11, 10, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#1b2a2d';
        ctx.fillText(String(i + 1), b.left + 11, b.top + 15);
      });
      ctx.restore();
    }

    return { active: () => on, setActive, toggle, has, count: () => objects().length, objects, clear, draw, sync };
  }

  window.SideScrollMultiSelect = { spread, create };
})();
