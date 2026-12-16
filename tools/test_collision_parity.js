#!/usr/bin/env node
// Stage 4 parity: every built-in (Woodland) asset collision, extruded to 3D pieces (collision-legacy.js), must give the same standing height
// as the old side-on rule at every x. Reads the built-in content (project-defaults-data.js); no browser. Run: node tools/test_collision_parity.js
const path = require('path');
global.window = global; // the data file assigns to window
require(path.join(__dirname, '..', 'project-defaults-data.js'));
delete global.window;
const C = require(path.join(__dirname, '..', 'collision3d.js'));
const L = require(path.join(__dirname, '..', 'collision-legacy.js'));
const S = global.SIDESCROLL_PROJECT_DEFAULTS.storage;
const defs = JSON.parse(S['sidescroll.asset-collisions.v1'] || '{}');
const layout = JSON.parse(S['sidescroll.asset-layout.v1'] || '{}');
let passed = 0, failed = 0;
const ok = (n, c, d = '') => { if (c) passed++; else { failed++; console.log('✗ ' + n + ' ' + d); } };
for (const [name, def] of Object.entries(defs)) {
  for (const size of [{ width: 2, height: layout[name]?.defaultHeight || 1.5 }, { width: 6, height: 3 }]) {
    const w = C.createWorld(); w.add(name, L.pieces(def, size));
    const hw = (def.halfWidthRatio || 0.5) * size.width;
    const pts = (def.shapes?.length ? def.shapes.flatMap(sh => sh.points || []) : def.points || []).map(q => q.x * hw);
    const lo = Math.min(...pts), hi = Math.max(...pts); // a sample right at the outline's left / right edge may fall either side of it
    let worst = 0, n = 0, steep = 0;
    for (let x = -0.97 * hw + 0.013; x <= 0.97 * hw; x += hw / 25) {
      const want = L.oldTopAt(def, size, x);
      if (want === null || want === undefined || x < lo + 0.05 || x > hi - 0.05) continue;
      const step = hw / 25, a = L.oldTopAt(def, size, x - step), c = L.oldTopAt(def, size, x + step);
      // A face steeper than ~63° (2 m up per m across) is not a floor in the new world (she can't stand on it), but the old rule gave it a top.
      if ((a != null && Math.abs(want - a) / step > 2) || (c != null && Math.abs(c - want) / step > 2)) { steep++; continue; }
      const got = w.floorAt(x, 0, 50, 0, 0.2);
      n++; worst = Math.max(worst, got ? Math.abs(got.y - want) : 99);
    }
    ok(`${name} @${size.width}×${size.height}: ${n} samples (${steep} on steep faces skipped), worst ${worst.toFixed(3)} m`, n === 0 || worst < 0.03, `worst ${worst}`);
  }
}
console.log(`${failed ? '✗' : '✓'} collision parity: ${passed} passed, ${failed} failed (${Object.keys(defs).length} built-in collisions)`);
process.exit(failed ? 1 : 0);
