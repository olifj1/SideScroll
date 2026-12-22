# SideScroll — Export and Recovery Coverage

## 14 December 2026 — Front ground
- No new storage key. `sidescroll.terrain-sections.v1` (content, World) may carry `front: {"<section>": {piece:
  asset name, lift?, shift?}}` (the first version's `halves [name, name]` is still read), written only when set. Project Backup, World exports and publishing carry it
  with the terrain; the models travel with the Assets area.

## 14 December 2026 — Publishing the start screen's name and splash
- A publish package may have `listing {splash: data URL}` (area `Listing`; only when the device has its own
  `image-splash`). `tools/bake_project.py` writes `splash-<hash>.jpg` into the project's assets (Woodland: `assets/`) and
  `projects/list.json` (name from the file's `project`). Replaces the "not yet published" note below. No new storage key;
  choosing a published project adds it to `sidescroll.projects.v1`.

## 14 December 2026 — Start screen: splash pictures and Remember last project
- A Narration step's clip (`clip {kind:'indexeddb', id}`) is an audio Blob (type audio/…) in the artwork database, so Project Backup captures and restores it (restore accepts the audio data-URL mimes); publishing writes it to `assets/narration-<hash>.<ext>` and the step becomes `{kind:'bundled', file}` (`bake_project.py` `publish_narration`).
- A project's splash picture is the JPEG blob `image-splash` in its artwork database (`atlas-images`; Woodland:
  `sidescroll-animlab-art-v1`), so Project Backup captures and restores it with the other artwork, Copy copies it and
  Delete removes it. It is **not yet published**: publish packages and the bake tool don't carry it.
- New keys: `sidescroll.start.remember.v1` (local, this device, shared by every project) and
  `sidescroll.start.open.v1` (sessionStorage, transient). Neither is published.

## 14 December 2026 — Imported terrain textures
- A terrain surface in `sidescroll.terrain-surfaces.v1` (`defs[id]`, ids `custom-<time>-<rand>`) may carry
  `art {kind:'indexeddb', id 'asset-art-…', width, height} | {kind:'bundled', file 'terrain-<id>-<hash>.png'}`. The picture is
  a PNG in the artwork database (asset-library.js `putArt`), so Project Backup captures and restores it like any artwork.
  Publish Lab adds it to the package's `assetArt`; `tools/bake_project.py` writes `terrain-<id>-<hash>.png` (into the
  project's assets in a project) and removes unused ones. No new storage key.

## 14 December 2026 — Made models on 3D bodies (3D PR 4)
- A 3D body part may be `{shape:'model', model {kind:'indexeddb', id 'image-model-…'} | {kind:'bundled', file 'mdl-….glb'},
  node, m, size}` (in the setup, so saved with it). The `.glb` is a Blob (type model/gltf-binary) in the artwork database:
  Project Backup captures and restores it like any artwork (restore accepts `data:model/gltf-binary`); character packages
  embed it (`body3dImageIds` finds it) and restore it under the same id; `tools/bake_project.py` writes
  `mdl-<character id>-<hash>.glb` (into the project's assets in a project; listed in its `assets`) and removes that
  character's unused ones. `asset-paths.js` resolves `.glb` like art. No new storage key. The ground shadow settings (`body3d.shadow`) live in the same setup and travel with it; no new key.

## 12 December 2026 — 3D scene objects (3D PR 3)
- A 3D object's `art.collision {model, name, pieces}` (a collision `.glb` in the artwork database, `image-model-…`) is backed up with
  the artwork and published with the Assets area (`assets/<name>-<hash>.glb`); its baked pieces (`hulls`: up to 64 lists of up to 26 [x, y, z] corners, in the object's metres) are part of the same `art.collision` and the game uses them (`docs/COLLISION_PLAN.md` stage 2).
- A model part of such art may carry `pivot: 'file'` (use the .glb's own origin as the pivot); it rides in the asset library like the other part fields.
- An imported asset's art may be `{kind:'shapes3d', width, height (mm, side-on), shade, parts}` (objects3d.js) in
  `sidescroll.asset-library.v1`, so it is published, backed up and restored with the Assets area. Pages without the 3D scripts
  keep its parts as plain data (asset-library.js `plainPart`). Pictures on its shapes are artwork-database images (`image-…`,
  Project Backup carries them); Publish Lab adds them to `assetArt` and the bake tool writes `asset-<name>-<hash>.png` and
  points the shape at it (`publish_object3d_pictures`; `tidy_asset_art` keeps them). No new storage key.
- **14 December — models as scenery.** A part may be `shape 'model'` with `model {kind 'indexeddb', id 'image-model-…'}`: the
  whole `.glb` in the artwork database (Project Backup carries it), sent in `assetArt` and published as
  `asset-<name>-<hash>.glb`. No new storage key. A replaced or deleted model stays on the device, as pictures do.

## 12 December 2026 — Pictures on 3D parts (3D PR 2)
- A 3D part's `texture` is `{kind:'indexeddb', id 'image-…'}` in the artwork database (`atlas-images`, so Project Backup carries
  it) until published, then `{kind:'bundled', file 'tex-<character id>-<hash>.png'}`. Character packages embed every picture
  their slices name under `body3d` (`body3dImageIds`) and restore them under the same ids (Add as copy too). The bake tool
  writes `tex-…` files (`publish_body3d_textures`), removes that character's older unused ones and lists them in a project's
  `assets`. No new storage key.

## 22 December 2026 — dressing screen
- New progress key `sidescroll.player.outfit.v1` (`{characters: {id: {row: {item, colour} | null}}}`, per project): the clothes
  chosen on the dressing screen, only the rows she touched. Written only by the dressing screen in play mode; in Project Backup;
  never published; cleared by Delete save.
- A sequence's area (`zone` component in `sidescroll.story.sequences.v1`) may hold `floor {z, y}` (m from the path / above its
  ground): it then counts the player on that floor only. A line's `do` may hold `{type 'dress', rows?}`. Same key, Story area.
- `sidescroll.player.position.v1` may hold `y` (the height of the raised 3D floor she stands on above the ground).

## 12 December 2026 — 3D bodies (3D PR 1)
- A 3D body's clothes (`body3d.wardrobe`, `wardrobe.js`) are part of the same setup: Save, Project Backup, character packages
  (`body3dImageIds` walks everything under `body3d`) and publishing (`bake_project.py` `body3d_parts`) carry them and their models. No new key.
- A two-legged character's setup may hold `body3d` (`shapes3d.js` format: enabled, widths, turn, shade, parts). It is part of
  the setup, so it is saved, exported (character packages: library entry / setup slices), backed up and published exactly like
  `holds`. No new storage key.

## 11 December 2026 — Publishing per project (projects, stage 4)
- Publish Lab packages (`project`), character exports and collections (`project`) and Project Backups (`project`, since
  stage 2) made inside a project record it. `tools/bake_project.py` bakes them into `projects/<id>/defaults-data.js`
  (`project`, `assets`) and `projects/<id>/assets/`, and lists the version in `projects/published.json`; Woodland's files are
  untouched. A project's Design Lab document is left out (design-doc.json is Woodland's). No new storage key.

## 11 December 2026 — Project style (projects, stage 3)
- New content key `sidescroll.project-style.v1` (World area; published, backed up and restored like other content):
  `{schema, woodlandArt}`. Absent in Woodland. A new project is made with `woodlandArt: false`.
- **Copy** (Menu → Projects) copies a project's two databases record for record.

## 11 December 2026 — Project storage (projects, stage 2)
- A project other than Woodland keeps every `sidescroll…` / `gamehub…` key except the shared editor settings in IndexedDB
  `sidescroll-project-<id>` (store `keys`), and its artwork in `sidescroll-project-<id>-art` (store `atlas-images`, same
  layout as Woodland's `sidescroll-animlab-art-v1`). sessionStorage keys are stored as `<id>::<key>`. Woodland's keys and
  databases are untouched. Deleting a project deletes both databases.
- **Project Backup** inside a project backs up that project (its keys, the shared settings and its artwork) and records
  `project {id, name}`; the file is named `SS-PROJECT-SNAPSHOT-<id>-….json`. A backup without `project` is Woodland's.
  Restoring a backup into a different project asks first. Woodland's backups are unchanged, and no longer warn about
  projects' databases (`sidescroll-project-*`).
- Publish Lab can't prepare a package inside a project yet (per-project publishing is stage 4).

## 11 December 2026 — Projects (stage 1)
- New key `sidescroll.projects.v1` (scope local): this device's list of projects other than Woodland
  `{schema, projects:[{id, name, created}]}`. Written only when a project is made, renamed or deleted. **Not in a Project
  Backup** (`project-snapshot.js` `NOT_BACKED_UP`) and never published: it is the device's list, not a project's data, and
  restoring an old backup must not change which projects exist.

## 10 December 2026 — Taking turns
- No new storage key: story progress (`sidescroll.player.story-progress.v2`, progress scope) gains `swap {companion, home,
  playing}` and a component's `character` override; events may hold `companion` steps (content, as before).

## 10 December 2026 — Old puzzle systems converted (logic stage 6)
- No new storage key. A puzzle's logic record may hold curve moves (`move.kind 'path'`) and the actions `place` / swap
  `state`; its runtime progress `reward` gains `byRule` / `height`. Old `entry-exit`, `socket-completion`, `completion-reward`
  and `cart-path` records in saved logic arrays are converted into rules on load and dropped at the next Save; the old
  `cartPath` / `cartPathDraft` fields are only read (for that conversion) and are no longer written by new snapshots.

## 8 December 2026 — Puzzle barriers
- No new storage key: a puzzle's logic record (Start State / template, like its areas and rules) gains `barriers`.

## 8 December 2026 — Mechanism locks
- No new storage key: a puzzle's runtime progress gains `mechLocks {mechanism id: true}` (progress scope, cleared by Reset).

## 8 December 2026 — Weights (logic areas)
- No new storage key. `sidescroll.asset-layout.v1[asset].weight` (kg, Asset Lab → Collision → Weight; stored only when set)
  and `sidescroll.characters.registry.v1` `characters[id].weight` (kg, Character Lab → ••• → Weight). Both are content keys
  already published and backed up; character packages carry the registry entry, so a character's weight travels with it.

## 8 December 2026 — Logic values (counters, timers)
- No new storage key. Counters are content inside existing records: a sequence's counter components (`kind 'counter'`,
  `start`, `scope`) in `sidescroll.story.sequences.v1`, and a puzzle's `counters: [{id cn-…, name, start, scope}]` in its
  puzzle-rules logic record (Start State / template, like spots and rules). Value / timer triggers, compare / played-as
  conditions, *Change a counter* actions and the mechanism *Follows a value* behaviour sit in the same records.
- Progress: `sidescroll.player.story-progress.v2` gains `numbers {name: n}` (whole-game counters) and
  `components["sq:c"].value` (a sequence's own counter); a puzzle's runtime state gains `counters {id: n}` and
  `rules.numbers {name: before}` (what its Reset puts back). All progress scope, in Project Backup, never published.
  No migration: absent = each counter's start value.

## 3 December 2026 — Terrain detail and water
- No new storage key. A section's detail is saved in the existing `sidescroll.terrain-sections.v1` (content, World) as
  `detail: {"<section>": {steps, offsets, layers}}` and the shared section edges as `detailEdges: {"<boundary>": m}`
  (World Lab keeps fields it doesn't know). Water planes are imported
  effect assets in `sidescroll.asset-library.v1` (`art.shader 'water'`), placed like any asset. Both are carried by
  Project Backup and publishing as before.

## 2 December 2026 — Mechanisms
- No new storage key. Asset Lab → Moves is saved in the existing `sidescroll.asset-mechanisms.v3` (content, Assets) as
  `{type:'moves', kind, hingeU, hingeV, angle, slideX, slideY}` beside the counterweight plank's entry. A puzzle's mechanisms
  are part of its existing puzzle-rules logic record (`mechanisms: [...]`, in the puzzle's Start State / Template like spots
  and rules). How open each one is lives in the puzzle's runtime progress (`mechanisms: {id: value}`, cleared by Reset).
- (5 Dec) A mechanism part may carry its own `move` ({kind 'turn', px, py, from, to} | {kind 'slide', fromX, fromY, toX, toY}) in the same
  record; no new key, older parts have none and keep using Asset Lab → Moves.
- (6 Dec) Mechanisms keep `controls: [...]` instead of `driver` (read as one Hold control until next saved) and parts may have
  `parent`; rules may have `{type 'mech'}` actions. Progress adds `mechTargets {id: 0 | 1}` beside `mechanisms` (cleared by Reset).
- (6 Dec, logic stage 2a) Puzzle rules' `when` may be any puzzle trigger (`load`, `enter` / `leave` / `action` {spot}, `use` {object?, label},
  `spots`, `finish` {line}, `flag` {flag, value?}) and rules may have `once: false`; mechanism Tap / Flag behaviours are rewritten as rules on
  the next save. Sequence lines may have `do: [actions]` and a null `event`; flag triggers `value: false`. No new keys; older data reads as before.
  All three are already carried by Project Backup and publishing.

## 1 December 2026 — Collision copy / paste
- New local key `sidescroll.assetlab.collision-clipboard` (Asset Lab's copied collision, in metres; not content, not exported). Pasted collisions are saved in the existing `sidescroll.asset-collisions.v1`.

## 1 December 2026 — Stack height
- No new storage key or field: a stackable asset's stack height is the top of its collision shape, already saved in `sidescroll.asset-collisions.v1` (Asset Lab).

## 1 December 2026 — Walk start / stop in step
- No new storage key. Optional `walkStride` / `runStride` (metres per cycle, stored only when set) beside them in the setup, same places. Two optional booleans in a character's setup, `walkStartInStep` and `walkStopInStep` (stored only when on): original characters in `sidescroll.animlab.setup.v1`, library characters in their entry in `sidescroll.animlab.character-library.v1`. Character packages, publishing and Project Backup carry them with the setup.

## 30 November 2026 — Puzzle spots and rules
- No new storage key. A puzzle's spots and rules are one record (`type: 'puzzle-rules'`) in its existing `logic` array, so they travel wherever puzzle logic already does: Start States (`sidescroll.puzzle-groups.starts.v1`), templates (`sidescroll.puzzle-groups.library.v1`), the working layout (`sidescroll.puzzle-groups.state.v1` → `logicDraft`), Solved States, publishing (Puzzles area) and Project Backup. A Standalone puzzle's Save also writes the record into its Start State.
- `sidescroll.player.puzzle-state.v1` (progress) gains `rules: {fired, flags}` per puzzle: rules that fired and the story flags they set (with the value before), cleared by the puzzle's Reset.
- Session storage `sidescroll.puzzle.graph-view` (graph size and zoom; catalogued, scope local).

## 26 November 2026 — Hold
- `sidescroll.asset-interactions.v1` entries gain `hold: {flag, layer}` (content, Assets area; `layer` = an action slot id, the arm pose).
- Progress `sidescroll.player.collected.v1` / `sidescroll.collected.v1` gain `held: {asset, from}` and `dropped: [{id, asset, x, y, z, flip}]` (older saves: none). Progress is not published; Project Backup carries it as before.

## 26 November 2026 — Asset lights
- `sidescroll.asset-interactions.v1` entries gain `light: {color, strength, radius, flicker, flickerSpeed, u, v}` (Asset Lab → Light). Same key, Assets area: published, exported and backed up as before. No migration.

## 25 November 2026 — Point lights slider
- `sidescroll.render.light.v1` and each look's `light` gain `points` (0–2, scale for every point light); absent = 1. No migration.
- A Player Start is the built-in `player-start` placed in the game editor; its object record saves `playerStart: {facing, line?, cam?}` (carried by `pointLightField`) beside x / z / y; no new storage key. World Lab's `sidescroll.world.player-start.v1` is the fallback when no node is placed.
- A fade node is the built-in `fade-node` placed in the game editor; each copy saves `fadeNode: {target, radius, min, max, easeIn, easeOut}` on its object record (carried by `pointLightField`). No new storage key.
- A Thought, Camera or Fade node may also save `volume: {box, w, h, d, yaw}` on its object record (carried by `pointLightField`); absent = the node's radius. No new storage key.

## 25 November 2026 — Point lights
- A light is the built-in `light-node` placed in the game editor; each placed copy saves `pointLight: {color, strength, radius, flicker, flickerSpeed}` in its scene / puzzle / World Group object record (only Light nodes carry the field). No new key or migration; published, exported and backed up with the scene, puzzles and groups.
- (3 Dec) Any placed copy may save `rotate` (degrees, + clockwise, about its floor point; only when not 0) in the same records (scene `added` and `overrides`, puzzle and World Group objects); Camera Nodes may save `cameraNodeSeconds`. Older data has none = 0° / 2 s; no migration.
- Lights made earlier in Asset Lab (imported-asset entries with `art: {kind:'effect', shader:'light', params}`) keep working.

## 25 November 2026 — Global light
- New content key `sidescroll.render.light.v1` (World area, Game editor → Menu → Light): `{color:[r,g,b], strength}` of the base look. Published with the World area and carried by Project Backup like Fog / Post; absent = white × 1 (as painted).
- `sidescroll.looks.v1`: each look gains `light: {color, strength}`; looks without it read as white × 1. No migration.

## 25 November 2026 — Animation library and manager
- No new keys or formats. Picking a library animation for a character writes an extra animation with `link: {id, mode:'instance', revision}` into that character's saved animations (library entry or `sidescroll.animlab.character-clips.v1`) — the same shape *Use this template* on a created animation already wrote, so packages, publishing and backup carry it unchanged.

## 24 November 2026 — Climb animation
- `sidescroll.action-slots.v1` gains a built-in `climb` slot (no migration: built-ins are added on load; saved orders get it after Jump).
- A character's Climb animation is an ordinary created animation (`extraClips[clip-…]`) named by `slotAnimations.climb` in its library entry or in `sidescroll.animlab.character-clips.v1`; it travels with character packages, publishing and backup like any animation. No new key.

## 24 November 2026 — Fire effect
- Imported-asset entries (`sidescroll.asset-library.v1`) may have `art.shader: 'fire'` with its own params. No new key or migration; published, exported and backed up like other effect assets (no art file).

## 24 November 2026 — Skip
- The progress key `sidescroll.player.story-progress.v2` gains an optional `running: {"<placed id>:<line id>": true}` — lines whose event has taken control (Control step) and not yet finished. It is cleared when the event ends, is skipped, or its sequence is stopped / reset; if the game closes first, the next start applies that event's end state and clears it. Progress scope (not published; in Project Backup). No migration: absent = nothing running. No new storage key.

## 24 November 2026 — Wear (outfit parts)
- `sidescroll.asset-interactions.v1` entries gain `wear: {holdsInventory, refuse, flag?}`.
- Parts-assembly instances (character setup, `artLayout.assembly.instances[]`) gain an optional `wornWith` (asset name), kept by walk-lab's setup cleaner; it travels with the character's setup (packages, publishing, backup).
- The progress key `sidescroll.player.collected.v1` / `sidescroll.collected.v1` gains `worn: {asset: source}` (a placed object id, `seq:<sequence id>` or `story:<sequence id>`). Reset all clears it; a sequence's Reset clears what it put on.
- New event step `wear` `{action 'on'|'off', asset}` in `sidescroll.story.events.v1` (no migration: new type).

## 24 November 2026 — Collect (picked-up assets, inventory)
- `sidescroll.asset-interactions.v1` entries gain `collect: {label, description, flag?}` and `inspect.flag` (no migration: absent = not collectable / no flag).
- New progress keys `sidescroll.player.collected.v1` (player mode) and `sidescroll.collected.v1` (editor testing): `{objects: {placed object id: asset name}}` — placed copies the player picked up. Progress scope, so not published; in Project Backup. Progress → Reset all clears it and takes those items back (inventory source `collect:<object id>`).
- The inventory (`sidescroll.player.inventory.v1`) can now hold any collectable asset, keyed by asset name. A picked-up sequence object is `hidden` in its story-progress component, with inventory source `seq:<sequence id>`, as Item steps already were.
- Flags set by inspecting / picking up are ordinary story flags in `sidescroll.player.story-progress.v2`.

## 24 November 2026 — Asset interactions (Inspect)
- New content key `sidescroll.asset-interactions.v1` (Assets area; `asset-interactions.js`): `{<asset name>: {inspect: {title, text, large}}}`, set in Asset Lab → Interactions. Publishes with the Assets area, is in Asset Lab's data export (an `Assets` catalogue key) and in Project Backup. Asset Lab's *Reset Asset Defaults* leaves it alone (it is written text, not a default). Nothing is saved when the player inspects.

## 20 November 2026 — Props (held assets)
- No new keys. A character's grips are `setup.holds` (`{<asset name>: {hand, x, y, angle, size, flip, layer}}`, `character-props.js`): original characters in `sidescroll.animlab.setup.v1[id]`, library characters in their library entry's `setup`. Written only when the character has at least one prop; travels with the setup in character packages, publish packages and Project Backup; no migration.
- A sequence character's starting props are `holding` (asset names) on its component in `sidescroll.story.sequences.v1` (Story area). What a Prop step changed is play progress (`sidescroll.player.story-progress.v2` → `components["sq:c"].holding` / `.dropped`), not content; a sequence's Reset clears it.
- Character Lab's Props view choices (selected prop, pose, *Show in Animate and Play*) are in sessionStorage only, as is Asset Lab's character effect preview choice (`sidescroll.assetlab.effect-preview`: character, prop, pose).

## 19 November 2026 — Character effects
- No new keys: a character effect (Dissolve) is an effect asset with `art.shader: 'dissolve'` in `sidescroll.asset-library.v1`, publishing and backing up like the darkness effect. A character it dissolves completely is recorded as `hidden` in its story-progress component, as the Effect step's *hide* already was.

## 14 November 2026 — Shader effects
- Effect states (17 Nov) are stored in the effect's `art.states`, so they travel with it.
- Effect assets live in `sidescroll.asset-library.v1` like imported art, with `art: {kind:'effect', shader, width, height, params}` (no image file). They publish with the Assets area and travel in Project Backup; the bake tool leaves them as they are (nothing to write to `assets/`).

## 14 November 2026 — Looks
- New content key `sidescroll.looks.v1` (World area): named fog + post sets. Publishes with the World area; in Project Backup (all `sidescroll.` keys). The existing `sidescroll.render.fog.v1` / `.post.v1` are the base look, unchanged.
- `sidescroll.player.story-progress.v2` gains `look` ({id, by}): the look a Look step set, restored when a player reopens the game.

## 13 November 2026 — Player start; World Lab moves sequences
- New content key `sidescroll.walking-lines.v1` (World area; `{lines:[{id, from, to, camera, auto, exitFrom, exitTo}], pads:[{id, label, x, half, line, end}]}`): walking lines and Action pads. Content, so Publish Lab / `bake_project.py` carry it through the catalogue; Project Backup carries every storage key. No editor yet.
- `sidescroll.terrain-sections.v1` (content) may hold `flatGround: true` (Terrain → Depth layers → Flat ground), written only when on; published and backed up with the rest of the terrain.
- `sidescroll.player.position.v1` (progress) may hold `z` (her walking-line layer, depth in m), `line` (the line she is on) and `cam` (the camera's layer depth after a followed line), written only when she is off the main layer; restored by `restorePlayerPosition` → `walkLines.restore`. In Project Backup with the rest of progress.
- `sidescroll.editor.position.v1` (local, this device only) holds where she last was in the editor (`x`, `facing`); the editor opens there when the Player Start node is switched off (`playerStart.off`, kept with the node in the scene). Not in the game save.
- New content key `sidescroll.world.player-start.v1` (World area; `{x, facing}`): set by World Lab's START flag, read by the game when there is no saved player position. Publishes with the World area; in Project Backup.
- `sidescroll.story.sequences.v1` components may be kind `barrier` (`dx`, `active` condition, `say`), and conditions may list several flags (`flags`, `match`). Object components may carry `takeWhen` (condition), `notYet` and `rotate` (°). Same key and area; no new storage.
- World Lab now writes `sidescroll.story.sequences.v1` (a placed sequence's anchor `x`) and shifts the matching component positions in this device's `sidescroll.player.story-progress.v2`.

## 12 November 2026 — Imported assets
- New content key `sidescroll.asset-library.v1` (Assets area): imported assets (name, label, group, library, kind, starting height / floor line, art). Their height, collision, behaviour and states live in the existing Asset Lab keys under the asset's name.
- Imported art is kept in IndexedDB (`sidescroll-animlab-art-v1` / `atlas-images`, ids `asset-art-…`), the store Character Lab uses, so **Project Backup** exports and restores it with the character artwork.
- Publishing: Publish Lab's Assets area adds `assetArt` {art id: PNG data URL} to the package; `tools/bake_project.py` writes each to `assets/<asset name>-<hash>.png`, switches the entry to `{kind:'bundled', file}`, removes asset files nothing refers to, and notes assets still phone-only.

## 12 November 2026 — Progress window, puzzle Solved State, Item step
- New content keys `sidescroll.puzzle-groups.solved.v1` (Puzzles area; Puzzle Lab's own copy `sidescroll.puzzle-lab.solved.v1`): each puzzle's Solved State (keyed `tpl:<group>` for linked instances, else the marker id), written by *Set Solved State*. In Project Backup (all `sidescroll.` keys); published with the Puzzles area.
- `sidescroll.player.story-progress.v2` gains `taken` ({sequence id: {item: count}}): items an Item step took, given back when the sequence is reset. Items a sequence gives carry the inventory source `seq:<sequence id>`.

## 10 November 2026 — Sequences and events
- New content keys `sidescroll.story.events.v1` (events library) and `sidescroll.story.sequences.v1` (templates and placed sequences), Story area: published with the Publish Lab Story area, in Project Backup (all `sidescroll.` keys). Written by the game editor's Sequences scope (*Save*); empty libraries remove the key.
- New progress key `sidescroll.player.story-progress.v2` (flags, fired once-only lines, lasting changes to sequence components). Never published; cleared by Delete save and the TEST bar's Reset story.
- Retired (stale in the catalogue): `sidescroll.story.world-characters.v1`, `sidescroll.story.marks.v1`, `sidescroll.story.triggers.v1`, `sidescroll.player.story-progress.v1`.

## 9 November 2026 — Story triggers and progress
- New content key `sidescroll.story.triggers.v1` (Story area; publishes with the Publish Lab Story area, travels in Project Backup).
- New progress key `sidescroll.player.story-progress.v1` (flags, fired once-only triggers, lasting changes triggers made to world characters). Never published; in Project Backup like other `sidescroll.` keys; cleared by the game's Delete save and the Story editor's *Reset story progress*.

## 8 November 2026 — Story: world characters and marks
- New content keys `sidescroll.story.world-characters.v1` and `sidescroll.story.marks.v1` (Story area in `storage-catalogue.json`), written by the game editor's Story scope (`story-editor.js`, *Save story*). They publish with the Publish Lab **Story** area and travel in Project Backup (all `sidescroll.` keys). An empty list removes the key, so the device falls back to the built-in story content. Route progress is not saved (worked out from time since the route started).

## 7 November 2026 — Export tidy-up and automatic publishing
- World Lab's *Export Complete Game* is retired: **Project Backup** is the full device backup and the **Publish Lab** publishes. World Lab keeps *Import older Complete Game file* for files exported before.
- `baked-game-design.js` is retired: every key it supplied (asset behaviours/collisions/climb paths, scene edits, collectables, puzzle starts/library, camera) is in the built-in content.
- Puzzle Lab / Asset Lab data exports (`lab-data.js`) cover every catalogue key in the Lab's areas (Puzzles + Puzzle Lab; Assets), excluding backup/stale/transient scopes, plus the earlier name patterns.
- Publishing can run on GitHub: a file uploaded to `publish/` is baked by `.github/workflows/publish.yml` into a pull request.

## 7 November 2026 — Skin pin to body
A part's `skinBinding` may hold `pin: {bone, strength, fade, curve}` (8 Nov; 7 Nov pins hold `reach` instead) (kept by walk-lab's binding cleaner). Its effect is also baked into `weights`, so older game builds and exports render it. No new key; it travels with the character's setup (character packages, publish packages, Project Backup).

## 5 November 2026 — Puzzle Lab delete / hide
Puzzle Lab writes the puzzle library (`sidescroll.puzzle-groups.library.v1`): *Delete puzzle* removes a library puzzle's `groups[id]`, `templates[id]` and `puzzleTemplates` entry (refused while `markers` place it in the world); *Hide* adds a built-in puzzle id to `hiddenBuiltIns`. No new key: both travel with the library (Puzzles area, Project Backup).

## 5 November 2026 — Character roles & categories in publish packages
The registry's project-wide `roles` and `categories` (Default player, playable categories) were in Project Backup but in no publish route: the registry key is left out of the Publish Lab areas (character packages carry each character's own entry). The Publish Lab now has a **Character roles & categories** row; a ticked package carries `registryShared: {roles, categories}`, which `tools/bake_project.py` writes into the built-in registry, keeping its per-character entries. *Use published* replaces only those two lists on the device.

## 4 November 2026 — Near-side rows
A biome profile in `sidescroll.biomes.v1` may hold `nearRows` (see `near-rows.js`), written by the game editor's Near-side rows panel. No new key: it travels with the biome data in Project Backup, publish packages (World area) and World Lab's export, and World Lab keeps it when saving. Hand edits of row items use the usual scene overrides (`nearrow-…` ids) and Reset procedural placement.

## 4 November 2026 — Held item draw order
A character's setup may hold `heldItemLayer` (Quick Play → *Held item drawn*): original characters in `sidescroll.animlab.setup.v1[id]`, library characters in their library entry's `setup`. It is written only when not *Auto*, travels with the setup in character packages, Project Backup and publish packages, and needs no new key or migration. Quick Play's test boxes are not saved.

## 4 November 2026 — Project Backup includes artwork
Project Backup (`sidescroll.project-snapshot.v1`, same schema) adds `storage.artwork`: `{status, database:'sidescroll-animlab-art-v1', store:'atlas-images', images:[{key, type, bytes, sha256, dataUrl}]}` and `manifest.artwork` `{status, images, bytes}`; `binaryAssetsIncluded` is true when captured. Export fails rather than producing a backup without artwork if the image database can't be read. Restore validates every image (size + SHA-256), offers *Character artwork* as an area, merges (missing ids) or overwrites, puts artwork back on failure, and the pre-restore safety backup includes the device's artwork. Backups without `storage.artwork` import as before. The bake tool still reads only `storage.localStorage`. This is now the one full device backup; character exports remain the way to move or publish single characters.

## 3 November 2026 — Publish Lab
`publish-lab.html` adds two exports and stores no new keys. **Publish package** (`SS-PUBLISH-….json`, schema `sidescroll.publish-package.v1`): for each ticked area, every content/migration key the catalogue puts in that area (this device's value, or the built-in one), plus a character package per ticked character (artwork from IndexedDB embedded). The bake tool builds in only those areas and characters and refuses any key whose scope isn't content/migration. **My settings** (`SS-MY-SETTINGS-….json`, schema `sidescroll.my-settings.v1`): every `local`-scope key; import writes back only keys the catalogue marks local. Project Backup is unchanged and still the full device backup.

## 30 October 2026 — Renamed keys and files
Six storage keys were renamed (`storage-catalogue.json` → `renamed`): `sidescroll.fox.rig.v3/v2/baseline-id`, `sidescroll.fox.collider.v1/baseline-id`, `sidescroll.animlab.fox.clips.v1` → `quadruped` equivalents. Devices migrate on first load; Project Backups and character files exported earlier still import/bake (old names are mapped). Renamed art files resolve from their old names via `asset-paths.js`.

## 30 October 2026 — Character registry
`sidescroll.characters.registry.v1` (content) holds character names, categories, order, roles and deleted original characters. It is in Project Backup and built-in content like any content key, and each character package carries that character's registry entry, so Replace restores its name, category and order (and un-deletes a deleted original character). Roles and categories themselves are project-wide and travel with Project Backup, not with character files.

## 30 October 2026 — Publishing character artwork
`tools/bake_project.py` accepts character exports alongside (or instead of) a Project Backup. Imported atlas PNGs become `assets/char-<character id>-<content hash>.png` and the published atlas document says `{kind:"bundled", file, width, height}`. Devices with their own saved atlas document (the author's phone) keep using their IndexedDB image; everyone else loads the published file. Exporting a character whose atlas is bundled embeds no pixels (the art ships with the game).

## 30 October 2026 — Character packages (Character Lab export / import)
Every character has **Export**; **Export all characters** writes one file with every character. Each package (`sidescroll.character-package.v1`, collection `sidescroll.character-collection.v1`) contains:
- the character's raw saved pieces: library entry or built-in setup map entry, sparse clips family, compiled clips, rig and collider keys, atlas document, static and motion reference alignment;
- a library-entry copy for **Add as copy**;
- **imported artwork pixels** (IndexedDB PNG) as base64 — the first export that carries artwork.
Import: Replace (exact restore, also from an older file of the same character), Add (same ID, when not on the device), Add as a copy (new ID, new image key), Skip. Hero 1 and Hero 2 share animation/collider storage, so replacing one changes both (the import screen says so). Older `animlab.character-handoff.v1` files import as copy only, without artwork. Removed: Fox Handoff export, "All Character Lab Data" (`lab-data.js` characters scope) — Project Backup still covers raw keys.

## 30 October 2026 — Built-in project content from a Project Backup export
A Project Backup export can now be baked into the game with `tools/bake_project.py`, producing `project-defaults-data.js` (58 content keys) and `design-doc.json`. `project-defaults.js` serves those values from `localStorage.getItem` only when the device has no saved value, so device data always wins and nothing is written. Consequences for backup/restore:
- A fresh install shows the built-in content, but **Project Backup and Lab exports list only keys actually saved on the device**, so an untouched fresh install exports almost nothing. Its content is already in the build.
- Removing a key (Reset, or a restore that deletes a key) falls back to the built-in value, not to empty.
- IndexedDB pixels (imported character PNGs) are still not exported and are not built in.
- What is built in is decided by `storage-catalogue.json` (scope `content` or `migration`); play progress, view preferences, the selected character, transient lab state, backups and stale keys are not.
- A save of a value identical to the built-in one is skipped on devices without their own copy, so a device only holds content it has genuinely changed.

## v1.1.18 — Optional Skin Joint Fit metadata, no new art export coverage

In an Atlas-assembly part's existing `animlab.skin-binding.v1` under `artLayout.assembly.instances[]`, a binary rectangle bind may now optionally carry `jointFit:true`. Absence/false means the original independent bone-local rectangles. Existing setup Save/Undo/Redo, character JSON, and raw project snapshots carry this small JSON flag with saved weights; there is no new file, storage location or schema version. Fitted polygon corners are **derived from saved rest rig + rectangles + jointFit** and are not an independently saved/duplicated mesh. Changing Joint Fit explicitly rebuilds per-vertex binary weights inside the existing binding. No automatic rewriting of prior bindings. Imported phone PNG bytes remain device-local IndexedDB and still do not accompany the JSON backup; portable character export is unresolved.

## v1.1.3 — Atlas preview versus durable geometry (20 October 2026)

All new geometry previews, unsaved source-path handle drags, control numbers, and selection are **transient** until Commit/Apply. Atlas Apply/Regenerate/Trim face/Split face/Connect verts/vertex drag change only the editor's Atlas working draft. Normal Anim Lab **Save** writes the same `sidescroll.animlab.atlas-docs.v1` map; Undo/Discard still protect this draft. Newly saved outlined source shapes include `generator.fillSpacing` (in pixel units), while already-saved v1.1.2 `fillDetail` outlines keep their exact saved triangulation until an explicitly approved regenerate replaces it. No storage key/schema migration or new portable file type is introduced. Top-level source-mesh translation persists through the existing saved `vertices` pixel coordinates AND generator rectangle origins/outline-or-strip controls; it changes derived atlas UVs but not Parts transforms, skin weights or runtime meshes. Select/Move, like vertex dragging, becomes a single undoable draft transaction before Save, with no schema change. The existing JSON snapshot may include saved mesh coordinates/topology but **not imported PNG bytes**, which remain in IndexedDB (`sidescroll-animlab-art-v1`). Do not claim restored JSON is a complete or cross-device art backup. No GitHub-relative texture lookup or runtime adoption of authored source meshes is added.


## v1.1.2 — Atlas Stage B: geometry persistence (20 October 2026)

The same saved browser key `sidescroll.animlab.atlas-docs.v1` / schema `animlab.atlas-document.v1` now optionally contains `generator.type='outline-spline'` (`controls`, `curveDetail`, `fillDetail`) and `'spline-strip'` (`controls`, `width`, `taper`, `across`, `along`), in addition to rectangle generators. All save the actual pixel-space `vertices` and triangle index arrays; mesh names, duplicate IDs and deletions are explicitly saved and covered by the existing raw localStorage Lab/Global JSON export. Temporary spline drafts and source list selection/show/solo/lock are excluded. `sidescroll.animlab.atlas-wires.v1` stores the local All/Selected/Off preview preference, never authored mesh geometry. The new image file byte coverage is **still zero**: IndexedDB PNG blobs and imported image bytes are missing from all JSON backups; device-local only. No schema migration was required; no new archive/restore feature is claimed. GitHub relative path support remains pending.


## v1.1.1 Atlas preview setting and art source limits (20 October 2026)

Atlas transparent-pixel background preference `sidescroll.animlab.atlas-view.v1` is a device-local **view setting** (`dark` default, `checker` optional) and never alters image bytes, saved meshes, UVs or rig/skin data. It may be copied as a localStorage string by broad-scoped backups but is not a portable art asset. **No change** to IndexedDB binary storage or export coverage in this release. Import from iPhone PNG continues to persist locally only; creating a PNG file in the GitHub repo does not automatically register it in the Atlas editor. GitHub-backed image selection and self-contained image/mesh export/import remain required work before reliable roundtrip and deployment of custom art.

## v1.1.0 Atlas Stage A — shipped storage, incomplete backup (20 October 2026)

Atlas creation and Save add localStorage key **`sidescroll.animlab.atlas-docs.v1`** (`animlab.atlas-map.v1` by stable character ID; nested `animlab.atlas-document.v1` objects hold named rectangle meshes, pixel-space vertices, triangles, generator settings and imported-art references). Because the key begins `sidescroll.animlab.`, existing v205 Anim Lab / global JSON scanners **will include its text value**, but this is not a complete art backup. Imported PNG bytes are written to IndexedDB **`sidescroll-animlab-art-v1` / `atlas-images`** as blobs by generated `image-...` IDs; these are **not read or written by v205 Lab export, character export, project snapshot, or project restore**, and no portable image manifest exists yet. A restored Atlas JSON can therefore reference missing art: the editor warns instead of silently switching images. Built-in Fox files remain bundled and unchanged. Current raw JSON exports' `binaryAssetsIncluded:false` must remain truthful.

**NEXT mandatory work before portable character acceptance:** safely capture binary images with integrity/version, package them in per-character + whole-AnimLab + global backup, preview missing/stale art before import, restore images with rollback before committing Atlas JSON, and test cross-device/second-browser restoration. Existing localStorage backup compatibility and originals must be retained. No destructive project import on the primary iPhone until verified.


**As of v1.0.205 (20 October 2026).** This is an operational source audit, not a promise of complete device recovery. The project's saved work lives in browser origin storage, and individual editors sometimes hold unsaved drafts. All exporters are non-mutating. Import operations may replace current saved work; preserve a newer export before importing older data.

## User-facing export choices

| Action | UI location | File format | Saved data | Import | What remains out of scope |
|---|---|---|---|---|---|
| Global Project Snapshot | Home → Project Backup → Export Project / Import Project | `sidescroll.project-snapshot.v1` | SideScroll-related localStorage + sessionStorage raw values with SHA-256 and audit manifest | **Yes — v205**: validates, previews, selective Merge/Restore, required safety snapshot and final confirmation | In-memory drafts, bundled images/audio, IndexedDB records, external files; full device roundtrip still unapproved |
| World/Complete Game Design | World Lab → Data → Export Complete Game | `SideScrollGameDesign` format **v3** | World scene, terrain, biomes, puzzle and world group configurations, environment, most shared asset configurations, puzzle sandbox saved keys, current + legacy working design doc, legacy hero anim clips | Yes, destructive/confirmed World import | Not every unrelated character-library or editor preference key; use Global and other Lab exports |
| Puzzle Lab Data | Puzzle Lab → Lab Data → Export Puzzle Data | `sidescroll.lab-data.v1`, lab=`puzzles` | All saved `sidescroll.puzzle-*`, `sidescroll.puzzle.*`, puzzle group/template/workshop data, isolated Puzzle Lab data, world-group relation markers, puzzle player state/inventory | Yes, validated scope-specific import; originals retained for omitted keys | Actual world scene placement and terrain (World Lab export); bundled puzzle artwork pixels |
| Asset Lab Data | Asset Lab → bottom Data section | `sidescroll.lab-data.v1`, lab=`assets` | Saved asset defaults, behaviours, collisions, shapes, paths, sockets, mechanisms, states and placement overrides from `sidescroll.asset-*`/`.asset.*` | Yes, validated scope-specific import | PNG pixels and static asset catalog (bundled with game); world placements |
| All Anim Lab Data | Anim Lab → Character Library → Load → All Anim Lab data | `sidescroll.lab-data.v1`, lab=`characters` | Saved built-in Hero/Fox edits, Fox rig/binding/skin, local Character Library, animation clips, character/editor preferences and legacy WalkLab keys | Yes, validated scope-specific import; unavailable while editing unsaved changes | Image pixels; new local characters are editor-only. This is a complete *saved-data* subset, not a game-integrated character. |
| Single character JSON | Anim Lab → Load → ⋯ Export (or Save → Export) | existing `animlab.character-handoff.v1` / Fox handoff | Selected character's rig/layout/skin and clips (Fox is handled separately) | Custom JSON import supported; built-in Fox handoff has its own tooling | Custom image pixels; Hero 1/Hero 2 do not yet share identical per-character handoff capabilities |
| Design Lab | Design Lab → Data → Export | Design Lab native JSON | Saved working design document (current storage key `sidescroll-design-doc-working-v2`; the pre-rewrite copy kept in `sidescroll-design-doc-previous` travels in Project Backup only) | Yes | Unsaved/queued document edits; external images |
| Concept Lab | Concept Lab → Data → Export | Concept Lab native JSON | Saved concept document state | Yes | Separate source PNGs, externally held concept files |

## Validated snapshot comparison

The user-submitted v203 Snapshot (2026-10-20 13:09:48Z) contains **75 localStorage keys and 1 sessionStorage key**. Comparison with source names and v204 test harness:

- Puzzle Lab scoped export picks up **32 keys / 302,023 UTF-8 bytes**, including puzzle starts, library, Puzzle Lab scene, puzzle runtime save and migration metadata. World Lab v3 independently covers the isolated Puzzle Lab storage as structured `puzzles.labStorage` and the player puzzle runtime; older World exports (v1/v2) still import via existing routes.
- Asset Lab scoped export picks up **7 keys / 19,685 bytes**.
- Anim Lab scoped export picks up **18 keys / 225,027 bytes**. The `gamehub.walklab.anim.*` history is deliberately retained rather than silently migrated.
- World Lab v3 now exports the active Design Lab v2 working document **and** its v1 legacy copy separately. Earlier World exports used the v1 key.
- Two relevant legacy keys omitted from the v203 global snapshot (`gamehub.sidescroll.scene.v2`, `gamehub.walklab.character.v1`) are included in **future v204 Global Snapshots**, if still present. They are not implicitly restored, migrated, or applied to the live scene by this change.
- Browser origin-wide unrelated keys/possible secrets are intentionally excluded. Server-supplied resources / art PNG bytes are not automatically embedded.

## Lab format and import safety

`{schema,app,lab,exportedAt,sourcePath,manifest:{entries,bytes,binaryAssetsIncluded,note},entries:[{key,value,bytes}]}`. Values are the original stored **strings**, never parsed/reformatted to avoid losing undocumented fields, and are sorted deterministically. Export selects keys only within the matching Lab ownership rules; potential credential keys are excluded. On Import, the parser validates schema, Lab identity, permitted key names, duplicates, lengths, entry count and manifest **before any writes**. It displays the number of new/overwritten/unchanged keys, requires explicit confirmation, snapshots preexisting values and attempts rollback if writes fail. Keys omitted from an export are not deleted. Successful import reloads the Lab; import remains **potentially destructive** if the file is older.

## Correct order for disaster recovery and GitHub promotion

1. **Save inside each Lab**; export global snapshot to Files/iCloud. When publishing substantial work, also export from the Labs you edited. Keep several dated copies off-device.
2. For single Lab recovery, import its matching Lab export after backing up current data. For whole-project recovery, open Project Backup → Import Project, review the differences, save a pre-restore safety JSON and select Merge or Restore. The importer preserves unlisted keys and rejects corrupt/out-of-scope data. Do not clear Safari website data.
3. To promote authored data into GitHub source, share the Global Snapshot plus relevant Lab/World exports and identify which work is approved for bundling. Inspect the data formats and migrate deliberately into the game's baked resources/configuration. **Uploading the Snapshot JSON to GitHub alone does not make the game use it.** Keep local user-saved data isolated from bundled defaults; migrations must not overwrite newer phone saves.
4. Planned follow-ups: complete **on-device** global restore roundtrip, native individual Hero exports, artwork/image packaging for imported character/asset artwork, robust recovery tests across iPhone/PWA installs, and improved build promotion scripts.

**QA:** v204 automated headless Chromium with the uploaded snapshot values validated exact-roundtrip Puzzle/Asset/Anim exports, verified out-of-scope import rejection and World v3 export/import with current Design Lab v2 and Puzzle Lab scene. iPhone Safari share-sheet interactions and end-to-end manual iPhone recovery remain unapproved.

## v1.0.205 — Global Restore contract

The `project-restore.js` importer checks `schema`, app, complete storage statuses, timestamp, origin, entry count, duplicate keys, exact original string byte counts, current permitted key patterns, categories/manifest totals and SHA-256 for each item when supplied. It does not parse/migrate individual JSON values. A legacy snapshot with missing checksum fields is accepted only with a visible warning; byte counts are still required. It refuses partial/read-failure snapshots, secrets, unrelated keys and malformed records. Imports are **non-deleting**.

After file selection, the UI shows a **preview** (per-category checkboxes, Merge missing / Restore overwrite, optional session-only keys off by default, counts). A complete pre-restore browser-storage snapshot is captured to a downloadable JSON *before any mutation*. The user must use native iPhone share or Download JSON and explicitly confirm it was saved. The final Apply operation rechecks that the original storage is unchanged from the preview, asks for final confirmation, writes only changed selected keys, verifies readback and tries an in-memory rollback on failures. A browser crash mid-write cannot be perfectly undone automatically: the safety JSON is the documented recovery path.

**Not included:** unpersisted editor drafts, external art/image bytes, bundled PNGs/audio, offline caches, IndexedDB records; local `sessionStorage` is optional because ephemeral editor state can be undesirable on a new device. Restored local values become visible after reloading the game or the Lab. Newer extra keys are kept, no implicit migration. Imported data is **not** a new GitHub baked project.

**Verification:** Node WebCrypto validated all 76 checksums from the real Oct 20 v203 snapshot; invalid sizes/hashes/foreign keys/duplicates rejected; merge preserves the local Design Doc and unrelated origin keys; stale-storage check works. Chromium rendered 390×844 and 844×390 import UI, chose JSON via file input, toggled modes/categories and had no horizontal overflow. Real iPhone Share Sheet, true device restore and interruption/transaction durability remain to be tested.

## v1.1.0 Atlas workspace — new storage/backup ownership (Stage A implemented; binary backup pending)

Atlas-first authored characters will add actual imported **image bytes** and source atlas-space mesh definitions. Current v205 Global Project Snapshot is **not** a complete image backup: it does not collect IndexedDB, external originals or uploaded-image pixels, and current single character JSON exports do not embed all required PNG data. Do not represent an exported character as restorable until its source art is present.

Requirements before acceptance: (1) durable on-device art storage with stable image ID/version/hash; (2) per-part atlas-coordinate vertices, derived UVs, topology, generator settings and stable IDs; (3) portable character + imported art package; (4) All Anim Lab scoped package includes binary art; (5) Global Project Backup/Restore includes art if stored outside localStorage; (6) integrity/size/version validation, missing-art warning, explicit import conflict behaviour; (7) test on spare browser/device. Keep v205 JSON schema support and never silently alter the user's existing storage to accommodate the new atlas.

**Versioning:** next actual game code release is v1.1.0; v1.1.0 Stage A test patch adds Atlas editor data and device-local IDB bytes, not yet portable backups.

## v1.1.4 — Assembly export coverage audit / future shared assets

Opt-in Atlas Parts instances now live in each character's `setup.artLayout.assembly`. They point at stable per-character Atlas mesh IDs. Their transforms, draw order and proposed `boneTarget` are Setup JSON; **referential completeness is not guaranteed by exporting only Setup**. A restorable package also requires the character's Atlas document, the actual imported PNG Blob from IndexedDB and later its Skin bind/rig assets. Current project snapshot and character JSON exports do not contain the imported PNG bytes. Verify all referenced sources resolve on restore; never substitute a different character's mesh with the same label. Future multi-page/shared clothing must additionally ship/pin referenced atlas-page and shared-mesh version identities or emit explicit missing-dependency errors. v1.1.4 does not change any export/restore implementation.

## v1.1.5 — Single Parts inventory, authoring usability correction (21 October 2026)

The separate v1.1.4 **Use Atlas Parts / Show original Parts** panel has been retired from the user-facing workflow. In Parts there is one normal part list with **Add**, **Delete selected**, **Select all** and **Clear all**. Add opens a modal with selectable saved Atlas meshes. Clicking existing part entries can mark multiple for deletion; the most recently clicked remains the transform target. The existing Part Layout numeric inputs, thumb pad, move/rotate/scale/pivot, draw-order and clipboard commands now operate on either a legacy pre-migration layout or an Atlas assembly. Rig joint suggestion/snap controls are hidden; binding is still the responsibility of the later Skin stage. Remove/Clear deletes assembly instances only, never the Atlas source document. Save/Discard/Undo remain Setup transactions.

**Compatibility:** `artLayout.assembly` keeps its v1 schema and stable instance IDs. Existing v1.1.4 saved assemblies and transforms survive; old workspaces without assemblies show their original six pieces until the first structural Add/Delete/Clear, which converts them to `atlas-builtin-<partId>` source-linked instances (read-only source geometry). The old artLayout fields remain persisted for backwards compatibility but are not a second user-facing switch. Missing custom sources are clearly labelled as missing. Assembly transforms now include `pivotX/pivotY` in normalisation and previews. A multi-instance label displays the current source name resolved by stable Atlas `meshId`; repeated references are numbered rather than appending `copy`. Atlas's separate *Duplicate source* operation still creates a distinct source with a deliberate `copy` suffix; source rename is not equivalent to instance duplication. These controls do **not** establish Skin bone assignments, deformation, animation or runtime use.

**Future Hierarchy/Shared Atlas:** preserve the already proposed Character Hierarchy, linked atlas pages, shared outfits and validation work; do not implement them in the inventory editor. Subsequent Skin generalisation should consume stable instances from this streamlined list, not restore a competing part inventory panel.



### C2c — biped rig, Parts and Skin (1 Nov)

No new keys. Original bipeds now save their own rest rig (`rig`) plus Parts
(`artLayout`, assembly and skin bindings), `artRestRig` and `skinBindRig` in their
`sidescroll.animlab.setup.v1` entry, as the original quadruped already did; library
bipeds keep these in their entry's `setup`. The Biped rig template stores real
proportions. Carried by Project Backup, the bake tool and character packages (setup
slice / library entry) as before.

### C3c — animation template box (31 Oct)

No new keys. Animations a character created can follow a template
(`extraClips[key].link`); templates created with *Save as template* are written to
`sidescroll.animation-templates.v1`. Character packages carry every template a
character's animations follow (slot animations and created ones).

### C3b — action slots and animations (31 Oct)

New key `sidescroll.action-slots.v1` (content): `{schema, slots: {id: {name}}, order}`
— the project-wide action slots (Idle/Walk/Run/Jump built in; added ones `slot-…`),
written only when slots are added, renamed, reordered or removed. Per character, next
to its clips (original characters: `sidescroll.animlab.character-clips.v1`
`characters[id]`; library characters: their entry): `extraClips: {clip-…: {name,
basedOn, clip, link?}}` (animations it made), `animationNames: {key: name}` and
`slotAnimations: {slotId: animationKey | null}` (no entry: a built-in slot plays the
animation of the same name). Bipeds gain an `idle` clip (absent until edited). Project
Backup, bake tool and character packages carry these; packages also carry the custom
slots a character uses (added on import only if missing).

### C3a — animation templates and own clips (31 Oct)

New keys (content): `sidescroll.animation-templates.v1` `{schema, templates: {id:
{name, family, slot, clip, revision, updatedAt}}, order}` (written only when a
template changes; built-ins *Biped walk* etc. start from the shared family set) and
`sidescroll.animlab.character-clips.v1` `{schema, characters: {id: {sparseClips,
links}}}` for original characters' own clips and links (library characters keep
`sparseClips` and gain `animationLinks` in their entry). The shared family banks
(`sidescroll.animlab.sparse.clips.v1`, compiled `gamehub.walklab.anim.v6`,
`sidescroll.animlab.quadruped.clips.v1`) are no longer written; slots without an own
copy still play them. Project Backup (all `sidescroll.*` keys), bake tool and
character packages (slice `['characters', id]` plus linked templates, added only if
missing) carry them.

### C2b — rig templates (31 Oct)

New key `sidescroll.rig-templates.v1` (content): `{schema, templates: {id: {name,
family, restRig, revision, updatedAt}}, order}`, written only when a template is
created, edited, renamed or removed (until then Biped and Quadruped are defaults; the
Quadruped's proportions are the original quadruped's rig). Characters' setups gain
`rigTemplate: {id, mode, revision}`. In the Project Backup (all `sidescroll.*` keys)
and the bake tool (content scope). Character packages carry the linked template as a
slice `['templates', id]`; import adds it only when missing.

### C2a — neutral IDs (31 Oct)

No new keys. Values inside these keys changed: original character IDs (`original` /
`alternate` / `fox` → `char-1` / `char-2` / `char-3`) in the setup map, atlas
documents, registry, static-reference and reference-settings contexts and the game's
character choice; rig families (`human` / `fox` → `biped` / `quadruped`) in sparse
clips, library entries and clip documents (`foxBaselineId` → `quadrupedBaselineId`);
starters; the quadruped baseline marker, rest-rig schema and clip source IDs.
Devices migrate on load; Project Backups and character exports made before this are
upgraded when restored (next load), imported or baked.

### Biped library characters' artwork (31 Oct)

A biped library entry (`sidescroll.animlab.character-library.v1`) may carry
`art`: the bare file name of the original biped artwork it draws with
(`walklab-rig-v4.png` or `walklab-rig-v4-alt-b.png`; anything else is ignored).
No new key. Character packages carry it in the entry and in *Add as copy*.

### C1c — drawing method and original characters' mesh sources

No new storage key. A character's drawing method is its Parts assembly's
`enabled` flag (Mesh = enabled, Parts = disabled; the instances and skin are kept
either way). An original character (not in the library) saved as a Mesh now also
stores `legacyAtlasSource` (its original parts' mesh vertices and triangles, no
image bytes) in its `sidescroll.animlab.setup.v1` entry, as library entries
already did; the game reads it to draw the mesh. Character Lab also draws and skins from these recorded meshes (31 Oct), so
skin bindings stay valid on every device. Carried by everything that
carries that key: character packages (the character's setup slice; a copy gets it
too), Project Backup and the bake tool (content scope).

### v1.1.8 — per-instance Skin weight storage coverage

**3 Nov 2026 (jump timing):** a clip may carry `liftOff` (0–15) and `landing` (1–16) frames (absent = 0 / 16), kept by `normaliseSparseClip` and read by Quick Play and the game for the animation the Jump action plays. Inside the clip data; no new key.

**3 Nov 2026 (jump height):** a character setup may carry `jumpHeight` (world metres, 0.3–2.5; absent = 1.49, the original jump), saved with walk/run speeds in the setup map or library entry and read by the game (`characterMotionSettings().jump`). No new key.

**2 Nov 2026 (contact, toes):** biped clips may carry `contact:'auto'` or `'off'` (absent = contact from the keys), poses `aToeBend`/`bToeBend`, `neckBend`/`headTilt` (absent = 0), and biped rest rigs `ballNear`/`ballFar` joints (computed on load when missing). Inside existing data; no new key.

**2 Nov 2026 (Animate):** a biped sparse-clip key may carry `channels` (the controls it sets, from `GameHubWalkRig.KEY_CHANNELS`; absent = all, as every older key), biped clips keep `interpolation:'smooth'`, and poses may carry `pelvisX` (root left/right, absent = 0). All inside the existing clip data (`sparseClips`, `extraClips`, the clip stores), sanitised by `normaliseSparseClip`; no new key.

**2 Nov 2026:** a skin binding may also carry `bones` (the rig bone indices the part follows, chosen in Skin; absent on older bindings = its group's bones as described by its saved joint lines/rectangles) and `blend` (metres, joint-line blend width; absent/0 = hard edges). Both live inside the binding in the same Setup data, sanitised by `walk-lab.js`, and travel with every existing export; no new key. The biped rest rig gains `spine` (and `handNear`/`handFar` earlier) joints; rigs saved without them get them computed on load. Clips may carry `spineBend` (and `aHandAngle`/`bHandAngle`), absent = 0.

`artLayout.assembly.instances[].skinBinding` is authored current-character Setup data saved alongside the existing `sidescroll.animlab.setup.v1` map for built-ins or in the custom Character Library entry's Setup document. It is included automatically wherever *that exact saved Setup key/document* is exported (Lab Data raw-storage backup and Project Snapshot), but **not** in unsaved in-memory workspace edits. It contains validated per-vertex rig-bone-link index/weight pairs and a source topology/vertex-position signature, not image bytes or triangulated atlas source copies. To restore successfully the matching **Atlas source mesh document** must also exist with the same vertex order/positions and triangles; currently this document is stored in `sidescroll.animlab.atlas-docs.v1`, while **PNG image bytes remain in IndexedDB** `sidescroll-animlab-art-v1/atlas-images`, not packed in JSON exports. Restoring only Setup produces unresolved links; restoring topology-changed source produces a *Needs rebind* diagnostic and rigid preview. Normal-game runtime consumption and tested cross-device restore remain outstanding.

### v1.1.9 — per-instance automatic baseline and tuning in exports

The Skin binding schema remains `animlab.skin-binding.v1` and still writes the authoritative **final** `weights[vertexIndex]` rows consumed by Animate/Quick Play. The same Setup record may now also include optional `baseWeights` (matching vertex-count auto-bind rows), indexed `boneProfiles` (normalised `peakWeight` and `spread`), and sparse `manualWeights` per vertex. They are stored *inside each assembled instance* and carried by existing saved Setup JSON and the existing snapshot mechanisms; no new global key or binary packaging is introduced. Previous v1.1.8 binding records lacking these optional fields must round-trip unchanged until deliberately edited. Changing Atlas vertex order/positions or topology still invalidates the binding's mesh signature and requires intentional rebind. Exports still do **not** package imported PNG bytes stored in IndexedDB, nor do they install characters into normal SideScroll runtime. Future hierarchy/graph validation should flag these unresolved dependencies and stale skinning.


### v1.1.10 — weight data compatibility

`Rigid bind` uses existing `animlab.skin-binding.v1.manualWeights` per-vertex override rows (`[[boneIndex,1]]`), leaving `baseWeights` available for `Reset Part`; no schema bump and no automatic data migrations. The user still needs to Save setup to persist changes. Imported atlas PNG bytes are still **not** included in the existing project JSON export; this release does not change export coverage.


## v1.1.11 Skin envelope persistence (21 October 2026)

Existing optional `setup.artLayout.assembly.instances[].skinBinding` (`animlab.skin-binding.v1`) now includes `envelopeMode:'capsule-v1'` and per-link `envelopes:{<index>:{strength,inner,outer}}` in metres. `walk-lab.js` accepts/sanitizes these fields, retains old weight arrays/boneProfiles unchanged when no spatial mode is authored, and stores the resulting final `weights` for animation preview. In capsule mode, sums < 1 deliberately retain rest/unassigned influence and empty per-vertex manual override rows are valid. This is a JSON/Setup data addition only. **Actual imported atlas PNG bytes still reside in IndexedDB and remain excluded from current JSON export/snapshot; no portable project claim is made.** GPU compositor contains no persisted state.

### v1.1.13 renderer-only optimization

Canvas2D batching and per-pose affine bone-map caching are transient rendering implementation details. No new persistent keys, no schema changes, and no changes to saved skin weights, art assembly, Atlas UV vertices or project exports. `AnimLabAssemblySkinInspect.performance()` returns ephemeral, read-only last-frame numbers, not a portable export. IndexedDB imported PNG bytes remain outside existing JSON-only project exports.


## v1.1.16 optional Skin rectangle data

`artLayout.assembly.instances[].skinBinding` retains schema `animlab.skin-binding.v1`. Binary rectangle assignments store `envelopeMode:'rect-binary-v1'` and per-bone `rectangles:{index:{scaleX,scaleY,offsetX,offsetY}}`, plus explicit `weights`/`baseWeights` rows (each binary row `[]` or `[[boneIndex,1]]`). Core normalisation accepts and clamps dimensions/offsets and **preserves empty manual-weight rows** in binary mode. This is JSON setup data, not an image export. The user's locally imported PNG remains device-local IndexedDB and is **not** made portable by this patch. Previously saved capsule metadata is preserved until explicit conversion.


## v1.1.19 joint-owned Skin data

Optional `setup.artLayout.assembly.instances[].skinBinding` of schema `animlab.skin-binding.v1` now permits `envelopeMode:'joint-boundaries-v1'` and `jointBoundaries:{[rigJointId]:{width,rotation,offsetX,offsetY}}` in addition to the authoritative per-vertex `weights`, `baseWeights` and optional sparse `manualWeights`. `walk-lab.js` validates and clamps each named joint's four fields when saving/loading Setup, preserves explicit empty manual override rows in this binary mode, and leaves previous rectangle metadata intact for reversible comparison. No additional persistent storage key, mesh copy, Atlas image export or runtime character installation is introduced. **Current JSON-only backups still exclude imported PNG blobs in IndexedDB** and are not fully portable until that issue is separately addressed.


## v1.1.20 joint-boundary data compatibility

Optional `jointBoundaries[jointId].endExtension` is a signed **metre** value clamped to -0.25…+0.65 m and defaults to 0 when absent; only chain endpoints apply it. New-format records add `skinBinding.jointOffsetFrame:'rotated-v1'`. A v1.1.19 record **without** that marker retains its previously baked `weights` and legacy rest-frame offset interpretation on read, and is converted to rotated-frame X/Y offsets only upon a deliberate Skin editor change (rest-space guide position preserved). `walk-lab.js` normalises both optional fields within the existing `animlab.skin-binding.v1` schema; existing rest/bind mesh signatures and per-vertex binary rows remain unchanged by loading. No new storage key or portable PNG payload; imported art is still in IndexedDB rather than JSON.

## v1.1.21 — Joint-boundary compatibility

Joint-authored skin bindings continue in `animlab.skin-binding.v1` with `jointBoundaries` and `jointOffsetFrame:'rotated-v1'`. New records store only `{width, rotation, offsetX, offsetY}` for each boundary. The old nonzero `endExtension` is **read for backward compatibility only**, folded into rotated local offsets at first edit with equivalent geometry, then dropped from the saved joint entry. The weight array remains authoritative. All-guide rendering, ±1 mm nudges, and valid concave outlines require no new serialized fields. Patch installation itself does not rewrite existing exports or auto-rebind.


## Next Character-to-Game milestone — Runtime source inventory / portability boundary (23 October 2026; PLANNED, NOT IMPLEMENTED)

The proposed runtime reader must resolve three sources by stable character ID on the SAME site origin: `sidescroll.animlab.character-library.v1` (custom character Setup/clip metadata), `sidescroll.animlab.atlas-docs.v1` (saved Atlas mesh source topology and image references) and IndexedDB `sidescroll-animlab-art-v1` / `atlas-images` (actual imported PNG bytes). Built-in shipped image URLs remain supported for legacy characters. `artLayout.assembly.instances[]` and their Skin `skinBinding` live inside saved per-character Setup and link to the Atlas source mesh; verify mesh signature and bone rig link compatibility. Existing JSON exports do **NOT** include the local imported PNG bytes. A local runtime reader does **not** solve data export/backup across phones or deploying custom art to a new GitHub origin; future image-inclusive portable format or explicit project asset deployment needs its own tested stage.

The game must keep the existing rigid-part render route for original Fox/Hero content. Deformable custom mesh rendering must use the saved per-vertex weights and Atlas UVs without changing source schema simply to enter gameplay. Report unresolved art/mesh/rig/clip dependencies instead of silently substituting default character art. v1.1.21 has **NO** completed game integration, **NO** portable image-inclusive package, and **NO** authenticated device-independent sync. Verify these constraints before updating any export-coverage statement.


## Character Lab animation collection/registry — proposed storage contract (23 October 2026; DESIGN ONLY)

Visible **Character Lab** naming is a UI label change; the existing `sidescroll.animlab.*` keys, `animlab.*` schema identifiers and `walk-lab.html` route remain intact. The existing saved custom-character `sparseClips` currently uses fixed family-compatible sets (Human Walk/Run/Jump; Fox Idle/Walk/Run/Jump), while the game produces Climb and Pick Up/Put Down/Carry poses procedurally. **There is no new animation library key or runtime-climb/interaction clip export in v1.1.21.** Do not label existing lab/global backups as covering future library assets.

When implemented, document the **exact newly chosen keys and versioned schemas** for (a) reusable animation assets and templates, (b) per-character action-slot bindings and uniquely owned clips, (c) compatibility metadata and event/contact markers, and (d) optional body-region mask or attachment metadata. Do not commit fictitious new production key names now. The new format must read old per-character `sparseClips` and built-in Human/Fox save banks safely, preserve IDs when moving a clip between character and shared library, validate linked references, and never silently overwrite existing custom clips when new defaults are introduced.

Extend **Single Character**, **All Character Lab Data** (historical UI/export label: All Anim Lab Data), and **Global Project Backup/Restore** coverage tables **when each exporter/importer is actually implemented**, with dependency manifests for every referenced reusable animation, own/linked relationships and actual image bytes where required. Shareable animation-only export/import should include rig family/schema/source attribution and avoid automating incompatible retargeting. Until image-inclusive packaging passes tests, all IndexedDB PNG limitations above remain unchanged. Rebranding alone must not migrate or rewrite stored records.


## v1.1.23 — Same-device game runtime reads saved Character Lab data (no backup upgrade)

`character-game-runtime.js` is **read-only** against existing `sidescroll.animlab.character-library.v1`, `sidescroll.animlab.atlas-docs.v1` and IndexedDB `sidescroll-animlab-art-v1 / atlas-images`. It accepts only fully assembled saved quadrupeds with valid mesh references and stored image bytes, and uses their original IDs/vertex UVs and binding rows. It does not make JSON-only exports complete, embed/import PNGs, or restore image blobs on a second phone. The existing global snapshot (including the supplied 23 Oct 2026 example) does **not** include IndexedDB data. Missing pixels mean the saved user character is not playable, even if all JSON objects exist.

New runtime preference **`sidescroll.game.local-character.v1`** stores the selected user character ID as a simple string. This key is not a character export and can be absent without loss; game defaults to built-in character until the preferred imported character loads. Do not confuse this with the built-in selector `gamehub.walklab.character.v1`. Neither selection key writes authoring data. The authoring Lab and running game must be under the same origin and browser data container; iOS standalone PWA versus Safari can have distinct storage.

Custom biped, legacy atlas-builtin parts and remote/cross-device image provisioning remain future work. Imported images also must remain available in IndexedDB for offline use.


## v1.1.24 — Chooser and biped starter compatibility (no export changes)

The game chooses from existing saved user character JSON and the built-in character records; the overlay does not write a new schema, make copies or export artwork. Built-in IDs still persist under `gamehub.walklab.character.v1` and custom IDs under `sidescroll.game.local-character.v1`. Saving/opening in Character Lab continues to use the same `sidescroll.animlab.character-library.v1` and existing workspace data. A saved custom Biped starter (`starter:'original'`) can now be read at runtime without a custom PNG because its renderer explicitly uses shipped Hero 1 *starter* art; it still uses saved own Human sparse clips for Walk/Run/Jump. This does **not** make user-created Biped atlases or any IndexedDB imported PNG portable. Custom quadruped deformable assemblies still need their device-local imported source pixels.


## v1.1.25 — Snapshot of referenced bundled Fox mesh sources

When a local Fox character saves Parts that still reference `atlas-builtin-*`, Character Lab writes **geometry only** under optional `entry.legacyAtlasSource` in the existing `sidescroll.animlab.character-library.v1` record. This optional data survives the existing single-character handoff JSON export/import, and the same bundled Fox deform PNG is available in the game distribution (offline after caching). Legacy custom characters saved before this version must be opened and re-saved to acquire the geometry. No new browser store or migration rewrites previous entries.

`atlas-docs` for imported meshes and source PNG blobs in IndexedDB are *not* included in that JSON export, nor in the older project-snapshot JSON. Exporting a mixed character's geometry cannot make its imported PNG available on another device. A portable image-inclusive backup/restore workflow remains a separate deliverable.


## v1.1.26 — Capability descriptions, unchanged character storage

Character Lab now exposes an in-memory `CHARACTER_PROFILES` map giving semantic biped/quadruped family and feature availability. **This is not a new file format.** No existing stored `family:'human'|'fox'`, `starter:'original'|'fox'`, character-library schema, atlas-doc schema, IndexedDB artwork schema or saved old Fox handoff payload was migrated or renamed. Play speed edits remain in the existing character `setup.walkSpeed` / `setup.runSpeed` fields for local characters, or existing built-in Setup map for Hero 1/Hero 2/Fox. These fields are not created until explicit Save. v1.1.26's game runtime consumes built-in/custom Biped saved speeds as it already did for Fox.

The Save panel names the built-in Fox-specific export **Export legacy Fox handoff**, so it is not confused with portable all-character export. That export is still limited to the built-in Fox. Custom-character JSON still lacks imported IndexedDB source image pixels; project snapshot still is not a restorable full backup. No new export coverage is claimed. Plan full character/animation/assets bundle as a dedicated, tested migration gate.


### v1.1.27 compatibility + outstanding export coverage
- Library entries now have a semantic `rigFamily` alias (`quadruped` / `biped`) in new saves/exports; legacy `starter` and `family` remain mandatory compatibility identities. Older imports gain the derived value only in memory until an explicit write.
- Per-character Static Reference preferences are editor-only, stored in `sidescroll.animlab.static-reference.v1` under `character:<id>`; not currently part of portable character handoff, nor expected to affect in-game size. Legacy family keys remain read-compatible.
- Character scale from 0.55–8 is carried in existing `setup.scale`; game runtime now permits the matching range. No schema bump required. The game still requires same-origin local character data and imported PNG bytes in IndexedDB.
- Still **missing**: true one-file portable character export with embedded PNG bytes, generalized rig topology/attachment data and action-asset mappings, reliable cross-device restore with verification. Fox Handoff is still legacy only, not a replacement.

- `sidescroll.interaction.v1` (18 Dec 2026, content, Assets area): `{ahead m, style 'outline'|'dot', colour}` — Menu → Reach. Written only when changed; published, exported and backed up like other content keys. No migration.

- (18 Dec) New local key `sidescroll.light-lab.v1` (Assets area, Light Lab; `{objects:{<asset name>:{ambient:{colour,strength}, lights:[{id,type,colour,strength, yaw/elev | x/y/z/radius}]}}}`): the lights placed round each 3D object. Per project (in `PER_PROJECT_LOCAL`), never published; Project Backup carries it with every other `sidescroll.` key. The light map it will bake lives in the object's `.glb` (not built yet).
