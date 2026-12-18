/* SideScroll — Light Lab's Shadow casters section (light-lab.html, after light-lab.js). Other 3D objects that stand in the open
 * object's space and block light in the preview and the bake without being baked (lights3d.js `casters`, saved with the object).
 * Writes only when the author changes something. */
(() => {
  'use strict';
  const H = window.SideScrollLightLabHost;
  if (!H) return;
  const $ = id => document.getElementById(id);
  const fmt = v => (Math.round(v * 100) / 100).toString();
  let sel = -1;
  const casters = () => H.setup().casters || [];
  const labelOf = name => H.objectList().find(o => o.name === name)?.label || 'Missing object';

  function sync() {
    $('ll-casters-section').hidden = !H.objectName();
    if (!H.objectName()) return;
    const pick = $('ll-caster-pick'), others = H.objectList().filter(o => o.name !== H.objectName());
    pick.innerHTML = '';
    for (const o of others) { const e = document.createElement('option'); e.value = o.name; e.textContent = o.label; pick.appendChild(e); }
    pick.disabled = $('ll-caster-add').disabled = !others.length || casters().length >= 6;
    const chips = $('ll-caster-chips'); chips.innerHTML = '';
    casters().forEach((c, i) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'll-chip' + (i === sel ? ' sel' : ''); b.dataset.i = i; b.textContent = labelOf(c.asset); chips.appendChild(b);
    });
    if (sel >= casters().length) sel = casters().length - 1;
    const c = casters()[sel];
    $('ll-caster').hidden = !c;
    if (c) {
      const m = Math.max(4, H.span() * 4);
      for (const [k, lo, hi] of [['x', -m, m], ['y', -m, m], ['z', -m, m]]) { const el = $(`ll-c${k}`); el.min = fmt(lo); el.max = fmt(hi); el.value = c[k]; $(`ll-c${k}-v`).textContent = `${fmt(c[k])} m`; }
      $('ll-cyaw').value = c.yaw; $('ll-cyaw-v').textContent = `${Math.round(c.yaw)}°`;
    }
    $('ll-caster-show').checked = H.isShowingCasters();
  }
  $('ll-caster-add').addEventListener('click', () => {
    const asset = $('ll-caster-pick').value; if (!asset) return;
    H.edit(s => { s.casters = [...(s.casters || []), { asset, x: 0, y: 0, z: 0, yaw: 0 }]; });
    sel = casters().length - 1; sync();
  });
  $('ll-caster-chips').addEventListener('click', e => { const b = e.target.closest('.ll-chip'); if (b) { sel = Number(b.dataset.i); sync(); } });
  for (const k of ['x', 'y', 'z', 'yaw']) $(`ll-c${k}`).addEventListener('input', e => {
    const v = Number(e.target.value); H.edit(s => { if (s.casters?.[sel]) s.casters[sel][k] = v; });
    const c = casters()[sel]; if (c) $(`ll-c${k}-v`).textContent = k === 'yaw' ? `${Math.round(c.yaw)}°` : `${fmt(c[k])} m`;
  });
  $('ll-caster-remove').addEventListener('click', () => { H.edit(s => { s.casters = (s.casters || []).filter((_, i) => i !== sel); }); sel = Math.min(sel, casters().length - 1); sync(); });
  $('ll-caster-show').addEventListener('change', e => H.showCasters(e.target.checked));
  H.onOpen(() => { sel = casters().length ? 0 : -1; sync(); });
  window.SideScrollLightLabCasters = { sync };
  if (H.objectName()) sel = casters().length ? 0 : -1; // the first object opened before this file loaded
  sync();
})();
