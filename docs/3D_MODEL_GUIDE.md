# Making 3D models for a character (3D PR 4)

Character Lab → **3D** → **Import a 3D model (.glb)…** reads a `.glb` file (glTF 2.0 binary): Blender, Nomad Sculpt,
Maya, Cinema 4D and most other 3D apps export it. Each object in the file becomes one rigid body part that follows one
bone of the character's rig. **Download the rig as a model** gives you a `.glb` of the body in its rest pose with every
part already named. Open it in your 3D app and model over it.

## Parts and their names

One object per body part, named after its bone. Spelling is forgiving: `upperArm.L`, `UpperArm_L`, `Left upper arm`
and `upper_arm.l` all work, and Blender's `.001` copies count as the same name.

| Name | Part | From → to |
|---|---|---|
| `hips` (or `pelvis`, `waist`) | Hips / lower body | pelvis → waist |
| `chest` (or `spine`, `torso`, `body`) | Chest / upper body | waist → shoulders |
| `neck` | Neck | shoulders → base of skull |
| `head` (or `face`) | Head | base of skull → top of head |
| `hair` (or `ponytail`) | Hair, top half | back of head → halfway down |
| `hairEnd` | Hair, bottom half | halfway → tip |
| `upperArm.L` / `.R` | Upper arm | shoulder → elbow |
| `lowerArm.L` / `.R` (or `forearm`) | Forearm | elbow → wrist |
| `hand.L` / `.R` | Hand | wrist → fingertips |
| `upperLeg.L` / `.R` (or `thigh`) | Thigh | hip → knee |
| `lowerLeg.L` / `.R` (or `shin`, `calf`) | Shin | knee → ankle |
| `foot.L` / `.R` (or `shoe`, `boot`) | Foot | heel → toe |

`.L` and `.R` are the character's **own** left and right. Anything else (a hat, a belt, a bag, a sword) can have any
name. It goes on the nearest bone, and you can choose a different bone before importing.

## Pose, size and direction

- **Pose:** stand straight, facing forward. Feet are together and legs straight. Arms hang straight down at the sides,
  with palms in and toes forward.
- **Size and place:** feet on the ground at the origin, Y up, real size in metres. A whole character (one with a head
  and feet or legs) is fitted to the rig's height. The importer also reads its shoulder and hip widths.
- **Separate parts:** a loose part, or a set without a whole body, keeps its size. It's placed as if beside a character
  of the height you give, 1.60 m by default.

Joint heights for a 1.60 m character in that pose (metres from the ground):

| Joint | Height | Joint | Height |
|---|---|---|---|
| Top of head | 1.60 | Elbows | 0.86 |
| Base of skull | 1.17 | Wrists | 0.62 |
| Shoulders | 1.12 | Fingertips | 0.53 |
| Waist | 0.92 | Knees | 0.39 |
| Pelvis / hips | 0.72 | Ankles | 0.09 |

- **Feet:** the heel is 0.05 m behind the ankle and the toe 0.15 m in front.
- **Hair:** it hangs from the back of the head at 1.35 m down to about 0.70 m, about 0.3 m behind.

## Parts made around their joints (moving the rig to fit the model)

If each part's **origin is its joint** (the point it turns about: the shoulder for an upper arm, the knee for a
shin, the ankle for a foot, the base of the skull for the head), export the assembled character with each part placed
by its node's position. Character Lab then offers **Move the rig to fit the model**. The character's rig is rebuilt from
those origins, and its shoulder and hip widths come from the arms and legs. Every part then bends exactly where it was
made to, and the model stays in the pose it was made in.

- **Keep the legs as long as now** (the default): the existing walk, run and jump were made for the rig's legs, so the
  legs keep their length and the rest of the body takes the model's proportions. A big-headed character becomes a
  taller rig. **Keep its height in the game** then draws it smaller (Scale) and grows the collider to match.
- **Keep the character as tall as now:** the whole model fits the current height instead. Short legs may make the walk
  look stiff, because the animations expect longer ones.
- **Which origins are used:** `hips` = pelvis, `chest` = waist, the upper arms = shoulders, `head` = base of the skull,
  `lowerArm` = elbow, `hand` = wrist, `lowerLeg` = knee, `foot` = ankle, `hair` / `hairEnd` = the hair's two joints.
  The head top, fingertips, heel and toe are read from the parts' shapes.
- **What else changes:** the rig becomes this character's own rig, unlinked from its template. Its 2D pictures were
  fitted to the old rig, so duplicate the character first if you want to keep a 2D version. Undo puts everything back.
- **Vertex colours** are used as stored. Tick *linear* for Blender exports whose colours look too dark.

## What is used

- **Triangles:** each object's triangles, normals (worked out if missing), first UV set and vertex colours. A second UV set (`TEXCOORD_1`, Blender: a second UV map) is read too and is the layout for a baked light map (Light Lab); keep it non-overlapping, 0–1.
- **Material:** its base colour, and its base colour texture if embedded (PNG or JPEG). Everything is lit flat, like
  the painted scenery; *Shade* adds light and shadow.
- **Rigid parts:** each part turns about its joint, so give elbows, knees, shoulders and hips rounded, overlapping ends.
  That way no gap opens when they bend.
- **Not used:** skins, animations, morph targets, lights and cameras. One deforming mesh with skin weights is not
  supported yet.
- **Export settings:** a single `.glb` with textures included and no Draco compression. Up to about 20,000 triangles
  for a whole character is comfortable on a phone.

## After importing

Each part shows in the parts list as *model*. You can change its bone and tint it (white = its own colours). It also
has *Size ×*, *Forward / Up the bone / Outward* and *Tip / Spin / Lean* to nudge it, and *Both sides*, which adds a
mirror image on the other side. The same file can be imported again to add more parts, or to replace them all.

The model file is stored with the character on the device. Project Backup, character exports and publishing carry it.
Publishing writes it as `mdl-<character id>-<hash>.glb`.

*(For engineers: the engine's `.L` bones are the limbs nearer the camera when the character faces right, which is
really its right side, so a file's `upperArm.L` goes on `upperArm.R` and Character Lab labels bones by the real side.
See `models3d.js`.)*

## Clothes (Character Lab → 3D → Wardrobe)
Each piece of clothing is its **own `.glb`**, imported into a row (hat, top, coat…). The body file holds only the body.

- **Make it over the body, in the same scene, and export it without moving it.** The wardrobe lines it up from the body.
- **Split it at the joints**, one object per bone it covers, named after the bone. The item's own name may come first:
  `jumper_chest`, `jumper_upperArm.L`, `jumper_lowerArm.L`. A hat (or cap, hood, glasses) goes on the head and a scarf on the
  neck by name; other names go on the nearest bone, which you can change when importing.
- **The body:** give it a plain base layer (pyjamas, vest, leggings) and no hair: each hairstyle is an item in the *Hair* row,
  so a hat (with its own fitted hair) can replace it. Use the exact bone names for the main objects and extra ones for what
  hides separately (`skin_upperArm.L` under a sleeve), all with their origin at the bone's joint. Clothes hide body parts by
  name, so keep the names when you export it again.
- **Hair is static** and goes on the head (`hat_bobble_hair_head`). Only objects named exactly `hair` and `hairEnd` are the
  moving ponytail.
- **Poke-through:** make clothes a little bigger than what is under them. *Hides these body parts* and *Goes over* remove
  what is underneath.
- **Colours:** a tint multiplies the item's own colours, so make it white or pale if it should come in several colours.
  Fitted hair, buttons, soles and trim must be separate objects: untick *Tint* on them and they keep their own colours.

## Collision model (Asset Lab → 3D object → Collision)
A second `.glb` beside the picture: floors, walls, steps and ramps as simple **convex** pieces (one object each, any name),
in the **same position and units as the picture model** (the same origin). Asset Lab makes each piece into its
corners (at most 26 points, 64 pieces) when you load the file; the game walks on them and is stopped by them at any height,
so floors can be stacked. A flat plane is given 4 cm of thickness. Ramps and stairs: **keep a ramp under about 40°** (a
steeper one is a wall); a floor you can walk onto is any top face up to 60° from flat. Model an L-shaped piece as two, and
leave a gap in an upper floor where the stairs come up (the body is 2.6 m tall and a floor above her head stops her).

## Ground pieces (Terrain Edit → Front ground)

A piece that stands in for the ground in front of the far scenery, such as a street.

- **10 m wide**, one terrain section. Another width is scaled evenly (height and depth too) to 10 m.
- **Origin on the surface the player walks on.** Lower things, like a road, sit below it.
- The back edge goes 3.5 m behind the walking line. Make it about **10 m deep** (6.5 m in front) to run well past the
  bottom of the screen; a shallower one has grass in front.
- Flat along its width, with ends that match, so copies join.

## Scenery models (Asset Lab → Import 3D model)
A different use from character parts: any `.glb`, any names.
- **Size and pose:** real size in metres, Y up, front facing +Z (the camera). It is stood on the middle of its bottom face,
  whatever its origin.
- **Weight:** aim under 30,000 triangles and a few MB per file; no Draco / meshopt compression. Textures up to 1024 px.
- **Textures:** repeating (tiled) UVs repeat. Leaves, fences and railings: alpha mode **Mask** (Blend is cut the same way;
  there is no soft see-through). Only the base colour, its picture and vertex colours are used; lighting is the game's.
- **Collision:** name collision meshes `col_…` and they are not drawn. The game doesn't use their shapes yet; set collision
  in Asset Lab.

