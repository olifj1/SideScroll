# 3D characters: an option (12 Dec 2026, being tried)

**Status: being tried (12 Dec), as stacked PRs, to see whether 3D blends with the painted style.** PR 1 built: the engine,
3D bodies in the game and Character Lab's 3D stage (§10). It replaces stage 7 of `docs/PROJECTS_PLAN.md`, which is kept
there only as background.

---

## 1. The idea in one paragraph

A **third kind of character**, beside today's Mesh and Parts characters: a body built from simple **3D shapes**
(capsules, spheres, boxes, cones, lathed shapes) that each follow one bone of a **3D rig**. Each shape has its own
**texture** (a picture wrapped on it) or a flat colour. The first version uses **flat lighting** — the same lighting
today's painted scenery gets (scene light, point lights, fog) — not toon shading. It plays the character's existing
animations by converting them, and it works everywhere a character works today.

## 2. Shared engine, not a project feature

This is an engine feature, the same in every project, Woodland included:

- **Any project can make one**, because it is just a character kind. Nothing about it is switched by the project id, and
  no style record is needed to *allow* it. (This drops the plan's earlier "characters allowed" style setting.)
- **Nothing changes until someone makes one.** A project with no 3D character stores, loads and draws exactly what it does
  today. `tools/test_woodland.js` proves this for Woodland on every pull request (byte-identical storage, no new 404s or
  page errors), and `tools/test_projects.js` for a new project.
- **Its data is ordinary character data.** Its shapes and textures live in its Character Lab library entry and the
  project's artwork database (textures exactly like atlas pictures today), so character packages, Project Backup,
  Publish Lab, the bake tool (`projects/<id>/assets/` or `assets/`), Copy project and Delete project all carry it with
  no new machinery.
- **The style record decides only the look**, and only later: e.g. a project might one day switch on toon shading for
  its 3D characters. Off unless a project turns it on.

Mixing looks in one project (a 3D character among painted billboards) is a matter of art direction, not engineering: flat
lighting with painted textures is chosen first partly because it sits closest to the painted scenery.

## 3. What a 3D character is made of

**3D rig.** A biped skeleton with real joints in 3D (Dance Monkey's `engine/rig.js`: world matrices, pose blending).
Its proportions come from a rest rig like today's, plus the widths a flat rig doesn't have (shoulder width, hip width,
body depth). Biped first; a four-legged 3D rig later, if wanted.

**Parts (shapes).** Each part is:

| Field | What it is |
|---|---|
| `shape` | capsule (two radii), sphere / ellipsoid, rounded box, cylinder, open cone, disc, lathe (a drawn outline turned round) |
| `bone` | the bone it follows (moves and turns with it) |
| size / offset / turn | its size in metres and where it sits on the bone (along, out, round) |
| `colour` | a flat colour (also tints a texture) |
| `texture` | optional: an image id in the project's artwork database (`{kind:'indexeddb', id}`), or a published file once published (`{kind:'bundled', file}`) |
| `mapping` | how the picture wraps: **round** (cylinder — limbs, body), **ball** (sphere — head), **boxed** (one picture per face, or one picture across the front); plus offset / scale / turn of the picture on the shape, and **front only** (the picture on the front, the rest the flat colour) |
| `hidden` / `wornWith` | the same switches today's parts have (worn items, Character Lab → Skin → Worn item) |

Shapes are generated in code from their numbers (Dance Monkey's `engine/shapes.js`), so a character is a few hundred
bytes of numbers plus its textures. Low-poly by default (a capsule is a few hundred triangles).

**Faces and painted detail.** Faces, buttons, belts and the like are simplest as **textures on the front** of a shape
(the head's texture is the face). A texture can be painted anywhere and imported, exactly like Atlas pictures today.

## 4. Drawing it in the game

- A new file (never `sidescroll.js`) draws a 3D character into the game's existing WebGL scene: **same camera, same depth
  buffer** (so scenery in front still covers it), **same fog, scene light and point lights**. One draw per part.
- **Flat lighting** = the scene's colour maths applied to the texture (`texture × tint × light`, then fog), as for a
  billboard — no light-and-shade on the shapes. Optional later: a gentle shade so round shapes read as round, then toon
  bands and an outline (inverted hull) if a project wants them.
- **Facing left / right becomes a real turn** of the body (quick, eased), not a mirror — so a texture with writing on
  it reads correctly both ways.
- It hooks into the places that draw characters today (`drawRigCharacter` for the player, `drawStoryCharacter` for
  sequence characters, `drawLocalMeshCharacter`'s held-items list), so these each get the 3D kind with a check:
  held props (the grip from Character Lab → Props, at the 3D hand), wearing, character effects (dissolve draws the
  character into its own picture first — works the same), taking turns, sequence characters, Asset Lab's player
  reference and character preview.

## 5. Character Lab

Character Lab gets a third family, `3d`, beside `biped` and `quadruped`:

| Stage | For a 3D character |
|---|---|
| Atlas, Skin | hidden (nothing to cut or skin) |
| **Shapes** (new) | add a part, pick a shape, the bone it follows, size / position / turn on the viewport pad (as Props does), colour, texture (import or pick an image), mapping and its offset / scale; duplicate a part to the other side (mirror) |
| Rig | today's rest-rig editing, plus the widths (shoulder, hip, depth) |
| Props | as today (grip per asset), shown on the 3D hand |
| Animate | as today: the same keys and controls (channels); the preview is drawn in 3D, from the side by default, with a turn-the-camera control |
| Play | as today (Quick Play test box) |

Previews use a small 3D viewport (WebGL, like today's GPU mesh drawing). New 3D characters start from a **starter
body** (a simple shape person) so there is always something to edit.

## 6. Animation

Today's biped animations are side-on angles (bending in the side plane), which is most of what a side-scroller needs.
The first version **converts** them onto the 3D rig as it plays (each channel → a bend about the side axis at that
joint), so every existing animation, action slot, library animation and Character Lab tool works at once. A 3D character
can share the Biped library animations like any biped. Limits: no twist or sideways lean (the clips don't hold any), so it
may look a little stiff from an angle. Later, if wanted: extra 3D channels (twist, lean), then animating the 3D rig
directly and Dance Monkey's capture.

## 7. Steps (each a pull request, each tested on the phone)

1. **Prove it on the phone.** Shapes + 3D rig + flat-lit textured drawing in their own files; one made-up test character
   drawn in the game (in a test project), walking with a converted walk. **Measure the frame rate on the iPhone** before
   anything else.
2. **The `3d` kind in the data.** Registry family and library-entry format (parts, textures in the artwork database);
   packages, backup, publishing and the bake tool carry it (tests extended). Pick it in the game; make it Default player.
3. **Character Lab: Shapes stage and 3D preview**, Rig widths, starter body; Animate / Play through the conversion.
4. **Textures:** import, mapping (round / ball / boxed / front only), offset / scale / turn on the shape.
5. **Game hooks:** real turning, held props, wearing, effects, taking turns, sequence characters, Asset Lab preview —
   each with a check.
6. **Later, optional:** gentle shading, toon bands and outline (switched by a project's style record), twist / lean
   channels, a 3D quadruped, animating in 3D, capture.

Every step: `tools/test_woodland.js` (Woodland byte-identical), `tools/test_projects.js`, `tools/test_logic.js`, a
Playwright check for 404s / page errors on every page touched, and exact iPhone checks in `TASKS.md`.

## 8. Risks

| Risk | Answer |
|---|---|
| Slow on the iPhone | Low-poly generated shapes, one draw per part, flat lighting (cheaper than toon); step 1 measures before going on |
| Looks out of place beside painted scenery | Flat lighting and painted textures first; it's an art-direction call, tried in a test project first |
| Converted animations look stiff | Fine side-on, which is how the game is seen; 3D channels later if needed |
| Woodland changes by accident | No 3D character = nothing new stored or drawn; the Woodland-unchanged check on every PR |
| `sidescroll.js` grows | Every piece is its own file; the game only calls into it from the existing draw hooks |
| Textures on shapes look stretched | Mapping choices per part plus offset / scale; *front only* for faces and painted detail |

## 9. Open questions (for when it's picked up)

- Starter body: one generic shape person, or several (round, tall, small)?
- Texture painting: imported pictures only, or simple painting in Character Lab later?
- Should 3D characters ever be allowed in Woodland's own published content, or only in other projects at first?
  (The engine allows both; this is a content decision.)
- Is Dance Monkey's code taken as it is (copied into its own files) or rewritten to SideScroll's style? Re-check it when
  starting: this write-up relies on the plan's notes, not a fresh read of Dance Monkey.

## 10. As built

**PR 1 (12 Dec).** Simpler than §3–§6 in one way that matters: a 3D body is a **drawing method** of a two-legged character
(beside Parts and Mesh), not a new kind with its own rig. The character keeps its 2D rig and every animation; each frame the
2D rig's joints (`GameHubWalkRig.geometry`) are lifted into 3D — centre joints at depth 0, the near / far limbs at ± the
shoulder or hip width — and each shape rides on the bone between two joints. So every existing animation, action slot, Hold
layer, carry and push pose, climb and sequence works with no conversion step, and the 2D bones overlay in Character Lab lines
up exactly.
- `shapes3d.js` (`window.SideScrollShapes3D`, pure): shapes with normals and picture coordinates (limb, ball, rounded box, open
  cone), `clean` / `cleanPart` / `starter` (the shape person), `pose(body, geometry, nearIsLeft)` → parts with matrices,
  `worldMatrix` / `headingFor` / `turn` (facing the other way eases round in 0.22 s; *Turn to camera* yaws the body).
  Bones are named by the character's own sides (`upperArm.L` …): facing right its left is the near side.
- `shapes3d-gl.js` (`window.SideScrollShapes3DGL.create(gl)`): one small program whose fragment maths is the game's scene shader
  (texture × colour × light, point lights, fog, highlight) plus `shade`; static buffers per shape, one draw per part; leaves the
  host's GL state as it found it. `orthoView` for lab previews.
- `body3d-game.js` (`window.SideScrollBody3DGame.create(host)`): the game side. `sidescroll.js` only creates it
  (`body3dGame()`, host = gl, scene uniforms, setup / rest rig lookup) and calls `draw` from `drawRigCharacter` (player) and
  `drawStoryCharacter` (sequence characters) before the picture paths. Held props and a carried box are drawn at the near hand's
  depth.
- `anim-lab-body3d.js`: Character Lab → **3D** stage (setupTool `body3d`, bipeds) and an art renderer that draws the body into
  an offscreen WebGL canvas copied onto the view, in every stage but Atlas. `walk-lab.js` keeps `setup.body3d` (stored only
  when there is one).
- Data: `setup.body3d` = `{enabled, shoulder, hip, toward, shade, parts}` (format in `shapes3d.js`). No new storage key.

**PR 2 (12 Dec): pictures on parts.** A part's `texture` (artwork-database id, or a published `tex-…png`) with `map`
`wrap` (the shape's own picture coordinates: round a limb / ball the picture's centre is the character's front, a box has the
picture on each face) or `front` (projected from the side the character faces, only on surfaces that face that way), and
`mapScale` / `mapX` / `mapY`. The picture is drawn as it is; the part's colour shows where the picture is clear (or, front only, round the sides).
Exports, backups and the bake tool carry them (see `SIDESCROLL_EXPORT_COVERAGE.md`).

**PR 4 (14 Dec): made models.** `models3d.js` reads `.glb` (glTF 2.0 binary: node triangles, normals, first UVs,
material base colour × embedded texture; no skins, animation or compression) and writes one (the rig to model over).
A body part `{shape:'model', model ref, node, m (16 numbers: the node at rest → its bone's frame, rig units), size}` is
drawn by `shapes3d.js` `pose` (once `primsFor` has the loaded model) at `boneFrame(joint) · nudges · size · m`, so it
follows its bone rigidly; *Both sides* reflects it in Z. Import (`prepare` / `partsFor`): model → character space is a
turn (x_c = z, y_c = y, z_c = −x); a whole character is scaled to the rest rig's height and stood on the ground, centred
on its torso; widths come from its upper arms / thighs; names map to bones (`boneFor`, a file's left = engine '.R'),
others to the nearest bone. The `.glb` is a Blob in the artwork database (`image-model-…`, model/gltf-binary) until
published as `mdl-<character id>-<hash>.glb`. Guide for modellers: `docs/3D_MODEL_GUIDE.md`.

**PR 6 (14 Dec): ground shadow.** `shadow3d.js`: no light, just the body flattened onto the floor (optionally slanted by `lean` / `back`) into a small texture, softened and drawn as a dark plane under the feet at the floor height; in a jump it lightens and softens with `lift`. Settings `body3d.shadow`; on by default.

**PR 5 (14 Dec): the rig moved to fit a model.** `rigFromModel(model, {restRig, keep})`: when every needed part's node origin
is its joint (hips = pelvis, chest = waist, upper arms = shoulders, head = base of skull, lower arm = elbow, hand = wrist, lower
leg = knee, foot = ankle, hair / hairEnd), a new 2D rest rig is built from those origins (x forward, y up; Near = Far), scaled so
the pelvis height is the current rig's (`keep 'legs'`, animations' leg reach unchanged) or the whole height is (`'height'`);
head top / fingertips / heel / toe from the parts' bounds; widths from the arm and leg origins. Character Lab writes it to
`setup.rig` (rigTemplate made unique), optionally divides `setup.scale` by the height ratio and multiplies the collider by it,
and imports the parts against the new rest geometry (so each part's origin sits at its bone's start). Vertex colours
(COLOR_0) are a fourth attribute in `shapes3d-gl.js` (part `linear` = convert from linear).

**PR 3 (12 Dec): 3D scene objects.** An imported asset whose art is `{kind:'shapes3d', width, height, shade, parts}`:
shapes placed in metres from the object's floor point (across, up, towards the camera), each turned so its front faces the
camera (so *Front only* pictures face the player). `objects3d.js` (`window.SideScrollObjects3D`: pure `clean` / `pose` /
`bounds` / `measure` / `starter`, tested in `tools/test_shapes3d.js`; `preview()` one shared offscreen canvas for Asset Lab and
thumbnails; `game(host)` for the game). `asset-lab-objects3d.js` is Asset Lab's section (through `window.AssetLabHost`); the
stage shows the preview canvas in the asset's place, at its height. In the game, `drawObject` draws a placed copy of such an
asset with its shapes at the copy's floor point, turn, mirror and height (scale = the copy's height ÷ the object's measured
height), depth-tested with the scenery; everything else about a placed copy (collision, picking, Transform, World Groups,
puzzles) is unchanged because it still has its usual box. The art's width / height are kept equal to the measured size, and
when they change Asset Lab rescales placed copies (`rescalePlaced(name, widthFactor, heightFactor)`).
