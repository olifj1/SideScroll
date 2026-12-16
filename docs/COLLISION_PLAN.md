# Collision plan — one 3D collision world (agreed direction, 16 Dec 2026)

Status: **plan only; nothing in the game uses it yet.** Written before any code so it can be agreed first.

## Why
Today's collision is flat: each asset has side-on polygons (`sidescroll.asset-collisions.v1`) with one `depth` reach, tested
against the player at a single walking line (`pathZ`). That cannot describe a house (several floors, stairs, walls at
different depths), a street that bends, or a terrain that is already 3D. A first attempt (PR #231) flattened a 3D collision
file into those side-on shapes; it lost depth, produced many shapes, and was slow. This plan replaces that idea.

## Principles
1. **One collision world in 3D** (x across, y up, z depth). Everything that blocks or holds her up is a piece in it.
2. **Authored as 3D**, like Unreal: a collision object is a set of simple convex pieces (boxes, wedges / ramps, convex hulls),
   not a mesh of the picture. Imported 3D objects carry their own; the terrain is plane geometry.
3. **The old side-on shapes become 3D too**: each polygon is *extruded* over its depth into a prism piece, so the old and new
   data answer the same questions. Old collision keeps working unchanged until it has been converted (stage 4); Woodland must
   behave exactly as before (parity tests, below).
4. **Fast on a phone**: pieces are prepared once (not parsed per frame), placed copies cache their world pieces (rebuilt when
   a copy moves), and a grid by x finds the few pieces near her. No per-frame allocation, and no per-frame work for things far away.
5. **Levels and lines are queries, not copies**: which floor she is on is simply which piece is under her feet at her depth.

## The questions the world answers
- `floorAt(x, z, y, maxStep)` → the highest piece top at or below `y + maxStep` that she can stand on: `{y, piece, normal}`.
- `blocked(from, to, body)` → how far a move gets before a wall (pieces too steep to stand on) stops the capsule; slides along it.
- `ceilingAt(x, z, y, height)` → the lowest underside above her head (jumping, low ceilings).
- `contacts(box)` → pieces touching a box (areas, pushing, placing things).
`body` is the player's existing capsule (`colliderWorld()`), so character sizes need no change. A piece is a floor, wall or ceiling
by its face normals, not by a tag; a piece may be tagged *Door* (gated by a flag) or *Trigger* (no blocking).

## Data
- A piece: `{kind: 'hull', points [[x,y,z]…] ≤ 24, in the object's own space}`; boxes and wedges are hulls. Baked from the collision
  `.glb` at import (Asset Lab), stored with the object (`art.collision.pieces`), so the game never parses a file at run time.
  The `.glb` is kept (published, backed up) so it can be baked again. Caps: 64 pieces per object, shown at import with a count.
- **Terrain**: a section's ground is a height surface (`groundAt(x, z)`) from its planes / detail, plus its front-ground piece's
  own pieces. `terrainCollisionAvailableAt` and the path elevation functions become one of the world's providers.
- A placed copy: world pieces = its pieces × its position / turn / scale, cached per copy. A mechanism-moved part (`obj.mech`)
  re-places its pieces when it moves.
- Per-level filtering is by the player's *line* (see walking lines): a line lists the z it walks at and the floor it starts on.

## Authoring
- Asset Lab → 3D object → **Collision**: load the file → a count of pieces, drawn as wire boxes over the picture (not the
  side-on polygon editor); Remove really removes. (Today's box only keeps the file.)
- Old assets keep their polygon editor until stage 4, which converts them to extruded pieces with the same shape.
- World Lab / the game editor show terrain planes and let them be tuned (stage 3).

## Stages
1. **Core** `collision3d.js` (pure, Node tests): hulls, extrusion of a side-on polygon, the grid, `floorAt` / `blocked` / `ceilingAt`.
   Tests: stand on a floor and a ramp, a wall stops a move, a ceiling stops a jump, a house with two floors.
2. **Imported 3D objects**: bake the collision file to pieces; the game uses them for placed copies (support and blocking) beside
   the old system. Asset Lab shows the wire pieces. First thing you can walk on in the new system.
3. **Terrain** through the same queries: the world's *terrain provider* is the height function the terrain mesh is built from
   (`terrainPathElevationAt` + detail + front-ground levelling, path strip ±3.6 m), so the mesh and the walking surface cannot
   disagree. No plane geometry and no World Lab authoring: sculpting the terrain moves collision with it. `floorAt` takes the
   highest of the terrain and any piece under her, so she walks from road onto a house floor, or up a crate, without a seam.
4. **Old 2D collision as extruded pieces**: converted at load; a parity test walks every Woodland puzzle and asset both ways
   and the answers must match (heights, stops) before the old walker is removed. Woodland byte-identical as always.
5. **Walking lines and junctions** (see the lines plan) sit on top: a line sets z, level and camera; an Action at a junction moves
   her to another line.

## Risks and open questions
- **Parity (stage 4)** is the risky part: the old code has years of special cases (stacking, pushing, carrying, mechanisms,
  support surfaces, cart rails). Convert asset by asset, behind a per-asset switch, and compare.
- Concave pieces need splitting into convex ones; the importer warns and offers to split.
- Terrain authoring: settled. The terrain's own height function is the collision surface (stage 3), nothing new to author.
- **Seeing it (agreed 16 Dec):** pieces are drawn as wire in Asset Lab (stage 2) and in the game with a Menu toggle (*Show collision*,
  stage 2), terrain included from stage 3. **Levels:** floors stacked in height just work (`floorAt` finds the surface under her
  feet within a step; stairs, ramps and upper floors need no tags); walking lines (stage 5) choose which depth and floor she follows.
- Stage 1 as built: `floorAt(x, z, y, maxStep)`, `ceilingAt`, `blocked`, `move` (feet raised to the floor under her leading edge so
  a ramp is not a wall); walkable slope ≤ 60°; a flat plane gets 4 cm of thickness.
- Budget: aim for ≤ 200 candidate pieces tested per frame, measured on the iPhone before stage 4.
- What happens to the shapes PR #231 made from a collision file: **Remove** on the object clears them.
