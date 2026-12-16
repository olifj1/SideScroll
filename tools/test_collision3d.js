#!/usr/bin/env node
// 3D collision (collision3d.js): pieces, floors, levels, walls, ceilings, extruded polygons. Pure, no browser.
// Run: node tools/test_collision3d.js
'use strict';
const path = require('path');
const C = require(path.join(__dirname, '..', 'collision3d.js'));
let passed = 0, failed = 0;
const ok = (name, cond, detail = '') => { if (cond) passed++; else { failed++; console.log(`✗ ${name} ${detail}`); } };
const near = (a, b, e = 0.01) => Math.abs(a - b) <= e;
const body = { radius: 0.25, height: 1.7, clearance: 0.12, depth: 0.15 };

// Pieces
{
  const b = C.box(-1, 0, -1, 1, 2, 1);
  ok('box: 6 faces', b && b.planes.length === 6, b && String(b.planes.length));
  ok('box: 12 edges', C.edges(b).length === 12, String(C.edges(b).length));
  const s = C.span(b, 0, 0);
  ok('box: vertical span', s && near(s.lo, 0) && near(s.hi, 2) && s.top.ny > 0.99);
  ok('box: outside is empty', C.span(b, 1.5, 0) === null);
  // a flat floor plane becomes a thin slab at its height
  const f = C.hull([[-3, 2.5, -2], [3, 2.5, -2], [3, 2.5, 2], [-3, 2.5, 2]]);
  const fs = f && C.span(f, 0, 0);
  ok('flat plane: thickened to 4 cm around its height', fs && near(fs.hi - fs.lo, 0.04, 0.005) && near((fs.hi + fs.lo) / 2, 2.5, 0.005), JSON.stringify(fs && [fs.lo, fs.hi]));
  // a slanted plane is a ramp
  const r = C.hull([[-3, 0, -1], [-1, 1.5, -1], [-1, 1.5, 1], [-3, 0, 1]]);
  const rs = r && C.span(r, -2, 0);
  ok('slanted plane: a ramp with its slope', rs && near(rs.hi, 0.75 + 0.02 / 0.8, 0.03), JSON.stringify(rs && [rs.lo, rs.hi]));
  ok('degenerate points make nothing', C.hull([[0, 0, 0], [1, 0, 0], [2, 0, 0]]) === null && C.hull([]) === null);
  const moved = C.transform(b, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 10, 5, 0, 1]);
  ok('transform: moved by the matrix', moved && near(moved.min[0], 9) && near(moved.max[1], 7));
}

// A house: street ground, a ground floor, stairs up to an upper floor with a gap, walls, a roof.
function house() {
  const w = C.createWorld();
  w.add('ground', [C.box(-20, -0.5, -3, 20, 0, 3)]);
  w.add('house', [
    C.box(-6, 3.0, -2, 2, 3.2, 2),                       // upper floor, left part (gap from x = 2 to 4 for the stairs)
    C.box(4, 3.0, -2, 6, 3.2, 2),                        // upper floor, right part
    C.box(-6.2, 0, -2, -6, 6, 2),                        // left wall
    C.box(6, 0, -2, 6.2, 6, 2),                          // right wall
    C.hull([[2, 0, -1], [4, 3.2, -1], [4, 3.2, 1], [2, 0, 1]]),   // stairs as a ramp (slanted plane)
    C.box(-6, 5.9, -2, 6, 6.1, 2)                        // roof
  ]);
  return w;
}
{
  const w = house();
  const g = w.floorAt(-3, 0, 0);
  ok('floor: the street under her', g && g.y === 0 && g.key === 'ground', JSON.stringify(g && [g.y, g.key]));
  const up = w.floorAt(-3, 0, 3.3);
  ok('levels: standing on the upper floor from above', up && near(up.y, 3.2) && up.key === 'house', JSON.stringify(up && [up.y, up.key]));
  const low = w.floorAt(-3, 0, 0.1);
  ok('levels: under the upper floor she stays on the ground', low && low.y === 0, JSON.stringify(low));
  ok('levels: a feet height between floors finds the lower one', w.floorAt(-3, 0, 1.5).y === 0);
  const ramp = w.floorAt(3, 0, 1.5);
  ok('ramp: height partway up', ramp && ramp.y > 1.4 && ramp.y < 1.9 && ramp.key === 'house', JSON.stringify(ramp && ramp.y));
  ok('ceiling: the underside above her', near(w.ceilingAt(-3, 0, 0), 3.0), String(w.ceilingAt(-3, 0, 0)));
  ok('ceiling: open sky outside the house', w.ceilingAt(12, 0, 0) === Infinity);
  ok('ceiling: a gap in the upper floor lets her through to the roof', near(w.ceilingAt(3, 0, 2.7), 5.9, 0.05), String(w.ceilingAt(3, 0, 2.7)));
  ok('depth: nothing at a different depth', w.floorAt(-3, 9, 3.3) === null);

  // walls
  const m = w.blocked(5, 7, 0, 0, body);
  ok('wall: stops her short of the right wall', m.hit && near(m.x, 6 - 0.25), JSON.stringify(m.x));
  const l = w.blocked(-5, -7, 0, 0, body);
  ok('wall: and the left one', l.hit && near(l.x, -6 + 0.25 + 0.0, 0.01) || (l.hit && near(l.x, -6.2 + 0 + 0.25 + 0.2, 0.3)), JSON.stringify(l.x));
  ok('wall: a long step does not tunnel through', w.blocked(4, 12, 0, 0, body).x < 6);
  ok('wall: free movement is untouched', w.blocked(-3, -2, 0, 0, body).x === -2 && !w.blocked(-3, -2, 0, 0, body).hit);
  ok('wall: the floor she stands on does not stop her', !w.blocked(-3, -2, 3.2, 3.2, body).hit);
  ok('wall: the upper floor edge does not stop her at ground level, walking under', !w.blocked(-5, -3, 0, 0, body).hit);

  // walking up the stairs: step by step, never through the floor, ends on the upper floor
  let x = 1.5, y = 0, steps = 0;
  while (x < 4.6 && steps++ < 400) { const r = w.move(x, x + 0.05, 0, y, body); x = r.x; y = r.y; if (!r.supported) break; }
  ok('stairs: she walks up the ramp onto the upper floor', x >= 4.5 && near(y, 3.2, 0.06), JSON.stringify([x, y, steps]));
  // …and back down
  steps = 0;
  while (x > 1.5 && steps++ < 400) { const r = w.move(x, x - 0.05, 0, y, body); x = r.x; y = r.y; if (!r.supported) break; }
  ok('stairs: and back down to the street', x <= 1.55 && near(y, 0, 0.06), JSON.stringify([x, y]));
  // the upper floor gap is a hole: walking along it at height drops (no support within a step)
  const gap = w.floorAt(2.5, 0, 3.2, 0.5);
  ok('gap: over the stairwell the only floor under her is the stairs', gap && gap.y < 3.2 && gap.key === 'house', JSON.stringify(gap && gap.y));
}

// Terrain as a provider, with a piece standing on it
{
  const w = C.createWorld();
  w.setTerrain((x, z) => 0.1 * x);
  w.add('crate', [C.box(4, 0.4, -1, 5, 1.4, 1)]);
  ok('terrain: floor from the height function', near(w.floorAt(2, 0, 5).y, 0.2) && w.floorAt(2, 0, 5).source === 'terrain');
  ok('terrain + piece: the higher one wins', w.floorAt(4.5, 0, 5).source === 'piece' && near(w.floorAt(4.5, 0, 5).y, 1.4));
  ok('terrain: she is under the crate top, on the terrain', w.floorAt(4.5, 0, 0.45).source === 'terrain' || near(w.floorAt(4.5, 0, 0.45).y, 0.45));
  const slopeStep = w.move(1, 1.05, 0, 0.1, body);
  ok('terrain: moving up a gentle slope rises with it', near(slopeStep.y, 0.105, 0.002) && slopeStep.supported, JSON.stringify(slopeStep));
  const blockedByCrate = w.move(3.2, 4.2, 0, 0.32, body);
  ok('terrain: a crate taller than a step blocks her', blockedByCrate.hit && blockedByCrate.x < 4, JSON.stringify(blockedByCrate));
  w.setTerrain(null);
  ok('no terrain: nothing under her', w.floorAt(0, 0, 5) === null);
}

// Extruded polygons (the old side-on shapes)
{
  const rect = C.extrude([{ x: -1, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: -1, y: 1 }], -0.5, 0.5);
  ok('extrude: a convex polygon is one piece', rect.length === 1);
  const ell = [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 1 }, { x: 1, y: 1 }, { x: 1, y: 3 }, { x: 0, y: 3 }];   // an L
  const pieces = C.extrude(ell, -1, 1);
  ok('extrude: an L becomes several convex pieces', pieces.length >= 2 && pieces.length <= 4, String(pieces.length));
  const w = C.createWorld(); w.add('L', pieces);
  ok('extrude: the arm is solid', w.floorAt(2.5, 0, 1.2).y === 1 || near(w.floorAt(2.5, 0, 1.2).y, 1));
  ok('extrude: the notch is empty', w.floorAt(2.5, 0, 5) && near(w.floorAt(2.5, 0, 5).y, 1) && w.ceilingAt(2.5, 0, 1.01) === Infinity);
  ok('extrude: the tall part stands to 3', near(w.floorAt(0.5, 0, 5).y, 3));
  ok('extrude: reversed winding works', C.extrude(ell.slice().reverse(), -1, 1).length === pieces.length);
  ok('extrude: nothing from a degenerate polygon or depth', C.extrude([{ x: 0, y: 0 }, { x: 1, y: 0 }], -1, 1).length === 0 && C.extrude(ell, 1, 1).length === 0);
}

// Replace / remove, and the grid keeps queries cheap
{
  const w = C.createWorld();
  w.add('a', [C.box(0, 0, -1, 1, 1, 1)]);
  ok('world: has / count', w.has('a') && w.count() === 1);
  w.add('a', [C.box(5, 0, -1, 6, 1, 1)]);
  ok('world: adding again replaces', w.floorAt(0.5, 0, 2) === null && near(w.floorAt(5.5, 0, 2).y, 1));
  w.remove('a');
  ok('world: remove', !w.has('a') && w.floorAt(5.5, 0, 2) === null);
  for (let i = 0; i < 2000; i++) w.add('p' + i, [C.box(i * 3, 0, -1, i * 3 + 1, 1 + (i % 3), 1)]);
  const t0 = Date.now(); let hits = 0;
  for (let i = 0; i < 20000; i++) { const x = (i * 7) % 6000 + 0.5; if (w.floorAt(x, 0, 5)) hits++; w.blocked(x, x + 0.1, 0, 0, body); }
  const ms = Date.now() - t0;
  ok('perf: 20 000 floor + wall queries among 2000 pieces', ms < 800 && hits > 0, `${ms} ms`);
}

// The game's side (collision-game.js): pieces follow their object; nothing is done when no asset has pieces
{
  const G = require(path.join(__dirname, '..', 'collision-game.js'));
  const house = { assetName: 'h', x: 10 }, tree = { assetName: 't', x: 12 }, gone = { assetName: 'h', x: 11, deleted: true };
  const hulls = [[[-2, 0, -1], [2, 0, -1], [2, 1, -1], [-2, 1, -1], [-2, 0, 1], [2, 0, 1], [2, 1, 1], [-2, 1, 1]]];
  let any = true;
  const g = G.create({ objects: () => [house, tree, gone], hullsFor: n => n === 'h' ? hulls : null,
    matrixFor: o => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, o.x, 0, 0, 1], hasAny: () => any });
  g.sync(10);
  ok('game: a copy gets its pieces, others none', g.count() === 1);
  ok('game: floor under the copy, at its position', near(g.floorAt(10, 0, 5).y, 1) && g.floorAt(10, 0, 5).obj === house && g.floorAt(20, 0, 5) === null);
  ok('game: a wall stops her', near(g.blocked(5, 9, 0, 0, body), 8 - 0.25 + 0) || g.blocked(5, 9, 0, 0, body) < 8);
  house.x = 30; g.sync(30);
  ok('game: the pieces move with the copy', g.floorAt(10, 0, 5) === null && near(g.floorAt(30, 0, 5).y, 1));
  g.sync(200);
  ok('game: far copies are dropped', g.count() === 0);
  g.sync(30); g.setTerrain((x, z) => x < 100 ? 0.01 * x : null);
  ok('game: terrain and piece are one surface', g.surfaceAt(5, 0, 50).source === 'terrain' && near(g.surfaceAt(5, 0, 50).y, 0.05) && g.surfaceAt(30, 0, 50).source === 'piece' && g.surfaceAt(150, 0, 50) === null);
  any = false; g.sync(30);
  ok('game: with no pieces anywhere it does nothing', g.count() === 0 && g.floorAt(30, 0, 5) === null && g.blocked(0, 5, 0, 0, body) === 5);
}


// Stage 4: old side-on collision as extruded pieces, checked against the old "top of the shape at x" rule
{
  const L = require(path.join(__dirname, '..', 'collision-legacy.js'));
  const size = { width: 4, height: 3 };
  const defs = {
    crate: { halfWidthRatio: 0.5, heightRatio: 0.5, depthRatio: 0.3, shapes: [{ points: [{ x: -1, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: -1, y: 1 }] }] },
    ramp: { halfWidthRatio: 0.5, heightRatio: 0.5, depthRatio: 0.3, shapes: [{ points: [{ x: -1, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }] }] },
    lshape: { halfWidthRatio: 0.5, heightRatio: 1, depthRatio: 0.2, shapes: [{ points: [{ x: -1, y: 0 }, { x: 1, y: 0 }, { x: 1, y: .4 }, { x: 0, y: .4 }, { x: 0, y: 1 }, { x: -1, y: 1 }] }] }
  };
  for (const [name, def] of Object.entries(defs)) {
    const w = C.createWorld(); w.add(name, L.pieces(def, size));
    ok('legacy ' + name + ': made pieces', w.count() >= 1);
    let worst = 0, n = 0;
    for (let x = -0.95 * def.halfWidthRatio * size.width + 0.037; x <= 0.95 * def.halfWidthRatio * size.width; x += 0.1) {
      const want = L.oldTopAt(def, size, x), got = w.floorAt(x, 0, 50, 0, 0.2);
      if (want === null) continue;
      n++; worst = Math.max(worst, got ? Math.abs(got.y - want) : 99);
    }
    ok('legacy ' + name + ': floor matches the old top (worst ' + worst.toFixed(3) + ' m over ' + n + ')', n > 5 && worst < 0.02);
  }
  const w = C.createWorld(); w.add('crate', L.pieces(defs.crate, size));
  ok('legacy crate: stops a walker, front and back of its depth only', w.blocked(-3, -0.5, 0, 0, body).hit !== null && w.blocked(-3, -0.5, 2, 0, body).hit === null);
  ok('legacy: empty def gives nothing', L.pieces(null, size).length === 0 && L.pieces({}, size).length === 0);
}

// Decompose: a collision model's meshes as convex solids; openings stay open
{
  const D = require(path.join(__dirname, '..', 'collision-decompose.js'));
  // a closed box as 12 triangles
  const boxMesh = (x0, y0, z0, x1, y1, z1, at = 0) => {
    const P = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
    const T = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 3, 7, 6, 3, 6, 2, 0, 4, 7, 0, 7, 3, 1, 2, 6, 1, 6, 5].map(i => i + at);
    return { P, T };
  };
  const two = [boxMesh(0, 0, 0, 1, 1, 1, 0), boxMesh(5, 0, 0, 6, 1, 1, 8)];
  const r2 = D.pieces([...two[0].P, ...two[1].P], [...two[0].T, ...two[1].T]);
  ok('decompose: two separate boxes are two pieces', r2.length === 2, String(r2.length));
  // an L-shaped solid made of two boxes sharing a face (not convex): one mesh built as the union outline is hard, so use a
  // wall with a doorway: three boxes (left, right, lintel) merged into one mesh by shared vertices is the same as separate boxes;
  // check the doorway stays open once pieces are in a world
  const L = boxMesh(0, 0, 0, 1, 3, 0.2, 0), R = boxMesh(2, 0, 0, 3, 3, 0.2, 8), top = boxMesh(1, 2, 0, 2, 3, 0.2, 16);
  const rd = D.pieces([...L.P, ...R.P, ...top.P], [...L.T, ...R.T, ...top.T]);
  ok('decompose: boxes that touch stay solid and the opening is kept', rd.length >= 3);
  const w = C.createWorld(); w.add('wall', rd.map(h => C.hull(h)).filter(Boolean));
  ok('doorway: open below the lintel, blocked in the posts', w.blocked(1.3, 1.6, 0.1, 0, body).hit === null && w.blocked(-0.9, 0.5, 0.1, 0, body).hit !== null);
  ok('decompose: convex solid stays one piece', D.pieces(boxMesh(0, 0, 0, 2, 2, 2).P, boxMesh(0, 0, 0, 2, 2, 2).T).length === 1);
}
console.log(`${failed ? '✗' : '✓'} collision3d: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
