# SideScroll — working notes for Claude sessions

Read this first, then `TASKS.md`. Keep both current as part of any change.

## What this is
SideScroll is a 2.5D side-scrolling woodland adventure built as an offline PWA,
plus a set of in-browser authoring tools ("Labs"). It is plain HTML/JS/CSS with
**no build step**, hosted on GitHub Pages from `main`, installed to an iPhone
Home Screen and developed phone-first. It will later be wrapped for app stores.

Current version: **1.1.27** (see `CHANGELOG.md`).

## How a change ships
1. Work on the session's branch; commit and push.
2. Open a pull request into `main` when the work is done (the user merges it on their phone).
3. The user merges on their phone. GitHub Pages redeploys `main` automatically
   ("pages build and deployment" action, ~1 minute). Nothing else to do.

**Publishing content** needs no session: the user uploads a Publish Lab package (or
character export / Project Backup) to `publish/` on github.com; the *Publish uploaded
package* Action (`.github/workflows/publish.yml`) runs `tools/bake_project.py` and
`tools/test_migrations.js`, removes the upload and opens a pull request
(`auto-publish/…` branch) to merge. A session can still bake files the user attaches.
4. The user tests the installed app on iPhone; close/reopen if it looks stale.

The old "flat changed-files-only patch ZIP + README per patch" workflow is
**retired**. Do not produce patch ZIPs or per-patch `README-PATCH-*.md` files;
record changes in `CHANGELOG.md` and the PR description instead.

## Tasks
- **Content catalogue:** every puzzle and sequence has a page in `docs/content/` (what it is, steps,
  mechanics, pieces, save / reset, open questions). Keep it current in the same change as the content or
  the mechanic.
- `TASKS.md` is the **only** task list. Add, reorder and remove items there in the
  same PR as the work. Finished items leave `TASKS.md` and get a line in
  `CHANGELOG.md`.
- `docs/archive/SIDESCROLL_TASKS.md` is the historical log up to 1.1.27. Read it
  for background on a feature; never add to it.
- The Design Lab (`design-doc.json`) is for game design (story, locations,
  mechanics), not for tasks.

## Layout
- Root — the live app: pages, scripts and data, plus the two app icons
  (`icon-192.png`, `icon-512.png`, which the Home Screen install expects here).
- `assets/` — all art and audio the game and labs load (see **Art and audio paths**).
- `docs/` — design and engine docs. `docs/patch-notes/` old per-patch notes,
  `docs/audits/` one-off audit JSON, `docs/archive/` the old task log.
- `assets/unplaced/` — art kept for future use, not referenced by code yet.
- `review/` — unreferenced files awaiting a keep/delete decision (`review/README.md`).

## Art and audio paths
Code, bundled data and saved data refer to art by **bare filename**
(`'quadruped-deform-atlas-v2.png?v=1.1.25'`). `asset-paths.js` defines
`window.SideScrollAssetPath(name)`, which turns a bare art/audio filename into
`assets/<name>` at the moment it loads, and leaves data:/blob:/http URLs and
anything with a folder unchanged. So:
- New art goes in `assets/` and is referenced by bare filename as before.
- `ASSET_VERSIONS` in `asset-paths.js` is the **only** place an art file's `?v=`
  is set; for listed files any `?v=` written at a call site is ignored. Add new
  art there, and bump a file's version there when its artwork changes. Every page
  then requests the same URL, so one cached copy serves the game, the splash
  preload and the labs.
- If the game loads a file at startup, add it to `GAME_PRELOAD` in `home.js` too,
  or it will pop in during play on a first launch.
- Files renamed so nothing is named after a character keep their old names as
  aliases (`RENAMED` in `asset-paths.js`), because saved data and older exports
  still use them; compare file names through `SideScrollAssetRename()`.
- Every place that sets an image `src`, CSS `background-image` or fetches audio
  must pass the URL through `assetPath(...)`. Each script takes a local
  `const assetPath = window.SideScrollAssetPath || (url => url);`.
- Any page that loads art must include `asset-paths.js` before its other scripts.
- Plain `<img src>` in static HTML (splash, concept overview) uses `assets/...` directly.

## Built-in content (project defaults)
The authored project ships as built-in defaults so a fresh install has it:
- (Projects other than Woodland: `projects/<id>/defaults-data.js`, see **Projects**.)
- `project-defaults-data.js` is **generated** by `python3 tools/bake_project.py
  FILE [FILE ...]` from files the user exports on the phone: a Project Backup
  (rebuilds everything, also rewrites `design-doc.json`) and/or character exports
  (publishes those characters on top; with only character files the current
  built-in content is the starting point), and/or a **publish package** from the
  Publish Lab (`sidescroll.publish-package.v1`: the ticked areas' content keys plus
  character packages, and `registryShared` {roles, categories} when *Character roles
  & categories* is ticked; only those are built in). Never edit it by hand.
- **Publishing character art:** the tool writes a character's imported PNG to
  `assets/char-<character id>-<content hash>.png` and switches its atlas document
  to `{kind:'bundled', file}`; the game and Character Lab load that pattern only
  (plus `quadruped-deform-atlas-v2.png`). A new hash means a new file name, so changed
  art is fetched fresh; older files for that character are removed. The bake tool
  ignores the artwork inside a Project Backup (the tool says which characters stay
  phone-only); art is published through character exports or a publish package.
- `storage-catalogue.json` lists **every** storage key with its scope (content,
  migration, local, progress, transient, backup, stale). Its `renamed` map lists
  old key → new key: devices migrate once on load (`project-defaults.js`), and the
  bake tool and character imports map old names, so a key can be renamed safely. The bake tool builds in
  content + migration keys only and warns about any key it doesn't know. **Add a
  catalogue line whenever code introduces a new storage key.**
- `project-defaults.js` also stamps every write (`window.SideScrollStorageStamp(key)`, bumped by setItem / removeItem /
  clear and other tabs' storage events): code that reads a big key often (the character registry and library,
  `savedCharacterSetups`) re-reads only when the stamp changes — never read a large key every frame without it.
- `project-defaults.js` makes `localStorage.getItem(key)` return the built-in
  value when the device has no saved value for that key. Saved data always wins;
  removing a key (a lab's Reset) falls back to built-in content. A save of a value
  identical to the built-in one, on a device without its own copy, is skipped, so
  devices only hold copies of content they have genuinely changed (otherwise the
  game's on-load re-saves would pin players to an old version).
- Both load before any other script on index, play, walk-lab, asset-lab,
  puzzle-lab, world-lab and publish-lab. New pages that read saved data must include them.
- Left out on purpose: everything not scoped content/migration in the catalogue.
- `baked-game-design.js` (an older baked export) was retired on 7 Nov 2026; code still
  reading `BAKED_GAME_DESIGN` / `SIDESCROLL_BAKED_GAME_DESIGN` gets nothing and falls
  back to the built-in content through localStorage.
- **Project Backup** (`project-snapshot.js` / `project-restore.js`) is the one full
  device backup: every SideScroll storage key plus every IndexedDB artwork image
  (`storage.artwork.images`: id, type, bytes, sha256, dataUrl). Restore checks each
  item's SHA-256, offers artwork as its own area (merge adds missing ids, restore
  overwrites), and rolls back on failure.
- Changing a stored format? The built-in data is in the *old* format until it is
  re-baked, so migrations must handle it exactly as they handle a device's data.

## Projects
`docs/PROJECTS_PLAN.md`. One engine, several games. **Woodland** (`main`) is today's game, and its keys, databases, files and
URLs never change; any other project is chosen by `?project=<id>` and only by that (no `?project=` = Woodland, always,
except that `index.html` then shows the project list).
- `start-screen.js` (index only, after asset-paths, before home.js; `window.SideScrollStartScreen`): `index.html` with no
  `?project=` is the project list (all projects alike; home.js preloads nothing there), unless *Remember last project*
  (`sidescroll.start.remember.v1`, shared) or a Woodland choice earlier in the session (`sidescroll.start.open.v1`, so Home
  from Woodland's labs returns to its splash) applies; `?choose=1` always lists. Woodland's splash is `?project=main`.
  Splash pictures are image `image-splash` in each project's artwork database (Woodland: Character Lab's); reading never
  creates a database, and nothing is written until the author chooses.
  Published projects: `projects/list.json` (`{id: {name, splash?}, main: {splash}}`, written by `bake_project.py`
  `publish_listing`; Publish Lab's *Start screen* row, area id `Listing`, sends the picture) is listed too; choosing one, or
  opening its link, adds it to the device's list (`P.adopt`). Shown picture: this device's own, else the published one.
- `projects.js` (`window.SideScrollProject`) is the **first script on every page**: `id`, `isMain`, `name`, the list
  (`list` / `find` / `create` / `rename` / `remove`; localStorage `sidescroll.projects.v1`, scope local, written only when the
  author changes the list, never backed up), `url(href, id?)` (adds / removes `?project=` on a same-site page address), the
  badge, and `hold()`: in a project other than Woodland it `document.write`s an inert `<template id="ss-project-hold">`, so
  every later element and script waits until that project's storage is ready. A tap on any same-site link carries the project
  (capture-phase click handler); **code that navigates must pass the address through `projectUrl(...)`** (each script takes a
  local `const projectUrl = window.SideScrollProject?.url || (url => url);`). A new page includes `projects.js` before its
  other scripts and goes in `tools/test_woodland.js` `PAGES`.
- `project-store.js` (`window.SideScrollProjectStore`) — only in projects other than Woodland (projects.js writes it in
  before holding the page) and on demand on Woodland's start screen. In a project: IndexedDB `sidescroll-project-<id>` (store
  `keys`) read into memory, then `Storage.prototype` getItem / setItem / removeItem / key / length / clear serve the project's
  keys (`isProjectKey`: every `sidescroll…` / `gamehub…` key except `SHARED`, the catalogue's local keys less
  `PER_PROJECT_LOCAL`; checked by `tools/test_projects.js`) from that copy, written back after 300 ms and on pagehide
  (`flush()`), other tabs told by BroadcastChannel; sessionStorage keys become `<id>::key`; `SIDESCROLL_PROJECT_DEFAULTS` is
  the project's own (Woodland's file can't replace it; `scriptSrc` skips loading it) and then `SideScrollProject.resume()`
  runs the held page in order. **Artwork:** every script that opens the artwork database takes
  `window.SideScrollProjectStore?.artDbName?.() || 'sidescroll-animlab-art-v1'` (`sidescroll-project-<id>-art` in a project).
  `setUp(id, {character})` / `forget(id)` make and delete a project (start screen). Project Backup records `project` and
  restore asks before crossing projects. A new local key: decide whether it is shared (add to `SHARED`) or per project.
- **Publishing a project:** files made in a project (Publish Lab package, character export, Project Backup) carry
  `project {id, name}`; `tools/bake_project.py` bakes them into `projects/<id>/defaults-data.js` (with `project` and `assets`)
  and `projects/<id>/assets/`, and versions it in `projects/published.json` (one project per run; Woodland's files untouched).
  `project-store.js` reads `published.json` and loads that file in place of Woodland's; `asset-paths.js` loads the files in
  its `assets` list from `projects/<id>/assets/`. `projects/README.md`.
- `project-style.js` (`window.SideScrollProjectStyle`, play / asset-lab / walk-lab, after project-defaults.js): the
  project's style, content key `sidescroll.project-style.v1` (absent in Woodland = today's behaviour). `woodlandArt()` (false in
  a new project) / `offers(asset)`: libraries that list built-in assets skip them when it is off — the game editor's library
  and `host.props()` (sidescroll.js), Asset Lab (`assetMatchesFilter`, `showNoAssets`), `anim-lab-props.js`,
  `anim-lab-scene-objects.js`. **A new project-specific behaviour is a new field here, never a check of the project id.**
- `project-picker.js` (index only): the list's **Manage projects** (Open, New project, Splash image, Rename, Copy, Delete). New projects are made from
  Woodland's start screen (the character list comes from Woodland's data).
- Tests: `node tools/test_projects.js` (≈ 1½ min) makes a project on a device holding Woodland data, opens every page in it
  and checks its storage, and that Woodland's localStorage and artwork are byte-identical afterwards.
- Rule: an engine feature for a project is switched by that project's own data (a style record), **never by its id**.

## Saved-data migrations
`saved-data-migrations.js` (`window.SideScrollMigrations`) changes values *inside*
saved data when a stored format changes (storage keys that are renamed go in the
catalogue's `renamed` map instead). It loads just before `project-defaults.js`,
which runs it over this device's own copies on every load (each step only maps
old → new, so re-running is harmless and a restored old backup is upgraded next
load). Character imports upgrade old export files with it, and
`tools/saved_data_migrations.py` mirrors it for the bake tool, which also writes
JSON exactly as the browser does (`js_json`). After changing either, run
`node tools/test_migrations.js [exports…]` — it checks the two agree. Any page that
loads `project-defaults.js` must load `saved-data-migrations.js` first.

## Imported assets
`asset-library.js` (`window.SideScrollAssetLibrary`, key `sidescroll.asset-library.v1`) is the
list of assets the author imported in Asset Lab (**+ Import asset**): `{name 'asset-<time>-<rand>'
(permanent; everything is keyed by it), label, group, scope 'environment'|'puzzle', category
'dressing'|'gameplay', height, groundLine, art}`. Art is `{kind:'indexeddb', id 'asset-art-…'}` in
Character Lab's image store (so Project Backup carries it) until published, then
`{kind:'bundled', file 'asset-…-<hash>.png'}` in `assets/` (Publish Lab adds `assetArt` to the
package; `bake_project.py` `publish_asset_art` / `tidy_asset_art`). Art is used exactly as
imported — no trimming or clean-up. Height, floor line, collision, behaviours and states are
Asset Lab's usual per-name stores. The game (`sidescroll.js`: `importedAssets`, after
`editorAssetGroups`) adds them to the editor library under their group heading and creates
their textures at start-up (`createImageTexture` accepts a promised URL); a placed copy whose
asset is missing draws nothing (`missingAssetTexture`). Asset Lab refuses to delete an asset
that any `sidescroll.` key still mentions (`usedIn`). Replace Art with a different aspect calls
`rescalePlaced(name, newAspect/oldAspect)`, which walks those keys and scales every placed copy's
`sx` / `baseSx` / `width` and collision `halfWidth` (copies keep their height). Any page that lists or draws imported
assets loads `asset-library.js` (play, asset-lab, publish-lab). The built-in assets are still
listed separately in `sidescroll.js` (`editorAssetGroups`) and in `builtin-assets.js`
(`window.SideScrollBuiltInAssets`: `list()` a fresh copy, `get(name)`; Asset Lab's `ASSETS` and
Character Lab's scene objects).

**Duplicate** (Asset Lab, `Lib.duplicate(name, label)`): clones the entry (picture copied in IndexedDB so deleting one never takes the other's; bundled files and model refs are shared) and every per-name store in `SETUP_KEYS` plus `sidescroll.asset-interactions.v1`, replacing the old name inside the clone; Asset Lab re-reads its in-memory stores afterwards. **Properties panel type scale:** the block at the end of `style.css` headed *Asset Lab properties panel* is the only place its sizes are set (title 17 / sub-heading 13 / label and button 12.5 / hint and note 11 / eyebrow 10); a new control joins an existing class (`.assetlab-button-row` button, `.assetlab-inline-action`, `.assetlab-rule-add`, `.assetlab-behaviour`, `.assetlab-danger`) rather than adding sizes. 3D objects' pieces are `#assetlab-object3d-section` (shapes / models) and `#assetlab-object3d-collision-section`, both built by `asset-lab-objects3d.js`.

**Imported terrain textures:** a terrain surface def (`sidescroll.terrain-surfaces.v1` `defs`, read by `normaliseTerrainSurfaceState` in sidescroll.js and world-lab.js) may carry `art {kind 'indexeddb'|'bundled'}` like an imported asset; World Lab → Terrain Surfaces → *+ Import texture…* (`importSurfaceTexture`: PNG ≤ 1024 px via `AssetLibrary.putArt`, ids `custom-…`; Rename / Remove). The game's `terrainSurfaceTexture` loads it through `createRepeatingImageTexture` (which accepts a promised URL). Publish: `publish-lab.js` adds the picture to `assetArt`, `bake_project.py` `publish_terrain_art` / `tidy_terrain_art` write `assets/terrain-<id>-<hash>.png`.
**Select several** (18 Dec; `multi-select.js`, `window.SideScrollMultiSelect.create(host)`, session only, panel `#sidescroll-multi-panel` in `DOCK_IDS`, tool `#sidescroll-editor-multi`, Environment scope): `multiSel` in sidescroll.js after the move pad; while active a scene tap in `endDrag` toggles the hit (no `selectObject`); *Apply* / *Space* loop `moveSelectedTransformAxis(axis, v, {live:true})` with `selectedObject` set to each member, then `recordObjectEdit` each (edits within 350 ms = one Undo step; `sceneUndoNote` on add so Undo knows the start). `SideScrollMultiSelect.spread` is the pure row maths, `average` the mean behind the **Same plane** buttons (`data-multi-avg`: every member's axis value set to the selection's average through `applyTo`). The Transform pad also drives the selection: `movePadTarget()` returns `{object: last, multi: [...]}` and `eachPadObject(t, fn)` runs each pad move per member (made `selectedObject` in turn); fields are `type=text inputmode=decimal` with a ± button (`data-multi-sign`) because the iPhone number pad has no minus. Test hook `SideScrollMultiHook`.
**Reach & highlight** (18 Dec; `interact-reach.js`, `window.SideScrollReach`, key `sidescroll.interaction.v1` `{ahead, style 'outline'|'dot', colour}`, Assets area; Menu → Reach `#sidescroll-reach-panel`, authoring only): `nearestTargetWhere` measures from `Reach.reachX(her x, facing)`; `drawPlayerInteractionHints` shows a placed copy's `Reach.outline` (a ring built once per picture from `assetPictureUrl`, drawn on the overlay at `objectScreenBounds`) or the dot; `drawReachGuide` draws the cross while the panel is open. Nothing is written until changed.
**Asset interactions** (`asset-interactions.js`, `window.SideScrollInteractions`, key
`sidescroll.asset-interactions.v1`, Assets area): what the player can do to an asset, per asset name —
`{inspect: {title, text, large, flag?}, collect: {label, description, flag?}, wear: {holdsInventory,
refuse, flag?}}`; later actions (use…) sit beside them. Asset Lab → **Interactions** (`syncInteractions` / `saveAction`;
Inspect + one *When taken* choice `chooseTake('none'|'collect'|'hold'|'wear')`, which writes only that action, carries its
flag over and removes the other two; older data with several shows the winner, Wear > Hold > Collect, and a note). Game (`sidescroll.js`):
`assetInteractions` / `assetInspect` / `assetCollect` are read beside `INVENTORY_ITEM_DEFS` (reloaded on
`storage` / visibility); `nearestInspectable()` (placed copies via `allSceneObjects()` and visible
sequence objects with either action, within the player's radius + 0.45 m and 2.5 m of the path) draws
the dot and is tried in `performAction` after story Action lines: `openInspect` if it has Inspect, else
`collectTarget` straight away. The Inspect view (`.sidescroll-inspect`, `.large` = the asset's picture via
`assetPictureUrl`) has **Pick up** when collectable; from the inventory (`fromInventory`) it always shows
the picture, with Close. `inspectOpen` is part of `storyControlLocked()`. **Collect:** `inventoryDef(id)`
= a built-in item or a collectable asset (id = asset name), so `addInventoryItem`, the Item step and the
story editor's item list take any collectable; inventory cards for them are buttons that reopen the view.
A picked-up placed copy is recorded in progress `sidescroll.player.collected.v1` (`sidescroll.collected.v1`
outside player mode) `{objects: {object id: asset}}` with inventory source `collect:<id>`;
`syncCollectedObjects()` (each frame, after `updatePuzzleRewards`) takes such copies out of the scene
lists while not `editLocked()` and puts scene copies back while editing (puzzle copies are rebuilt when
they stream). A sequence object picked up is hidden in its story progress, with source `seq:<id>`, so
that sequence's Reset gives it back. Progress → Reset all calls `resetCollected()` (which also empties the bag: `restoreInventory(null, {persist:true})`;
put-down entries keep their `from` — a placed copy's id too — so a later Put in bag keeps its source). Flags: Inspect /
Collect `flag` is set in story progress when inspected / picked up (`setInteractionFlag`) and listed by
both flag pickers. **Wear** (wins over Collect; the view's button says *Put on*): `wearTarget` takes the copy
out like a collect but records `collectedState.worn[asset] = source` (same key) instead of an inventory
item; parts whose assembly instance has `wornWith` (Character Lab → Skin → **Worn item**, kept by
walk-lab's setup cleaner, copied to `part.wornWith` by `character-game-runtime.js` `makePart`) are skipped
in `drawLocalMeshCharacter` unless `isWorn(asset)` (player's state, also for sequence copies). While any
asset has `wear.holdsInventory`, `canCarry()` is false until one is worn: collecting says `refuse`, the
view hides Pick up, and `syncInventoryAvailable()` hides the Items button (unless items are already held).
Event step `wear` (`{action 'on'|'off', asset}`, Player row) → `setWorn` with source `story:<sequence id>`;
`seqResetSequence` takes off what that sequence put on; Reset all clears `worn`. Loaded by play, asset-lab
and walk-lab (the Worn item list).
**Hold** (same store, `hold: {flag}`; Asset Lab → Interactions → Hold): Wear wins over Hold, Hold over Collect
(`collectTarget` → `holdTarget`). The placed copy leaves the scene like a collected one; progress (same
collected key) `held: {asset, from}` and `dropped: [{id, asset, x, y (her floor), z, flip}]`. The player
draws it through `playerHeldItems` → `storyHeldProps` (her grip, `Props.holdFor`), in `drawRigCharacter`
(mesh and parts paths); `putDownHeld` (Action while holding, unless an Inspect is in reach; not mid-jump);
`drawPlayerDroppedProps` stands put-down things on the floor and `nearestInspectable` offers them again
(`target.drop`). One thing at a time (`handsFullText`; box pick-up is never reached while holding).
Biped only; not while `editLocked()`; `resetCollected` clears held and dropped.
**Hand button** (29 Nov, `docs/ITEMS_PLAN.md` → 6; `#sidescroll-hand` + `#sidescroll-hand-menu` in play.html, `syncHandButton`
each frame after `updateActionUI`): shown while `playerHeldName()` (biped). Tap = `handTap` by `hold.action` (Asset Lab →
Interactions → Hand button, kept by `cleanHold`): `animate` → `startHandAction` (one-shot `handAction`, the slot's clip
sampled over its `basedOn` cycle, applied by `applyHandAction` after `applyHoldLayer` as an overlay of `HAND_OVERLAY_CHANNELS`
by `action.body` — 'arms', '' = upper (arms, spineBend, neckBend, headTilt), 'whole' = the whole pose; only whole makes
`handLocked()` stop moving, Jump and Action; at 55 % `finishHandHit` → `useItemOn(nearestUseTarget(useRuleFor…), {kind 'held'})`), `light` → toggles `held.off`
(carried to / from `dropped[].off`; `drawPropAt` skips `notePropLight` for `tr.dark`), none → `putDownHeld`. Press and hold
(`HAND_HOLD_MS`, judged by time held at release too) → menu Put down / Put in bag (`putAwayHeld`; any holdable: `inventoryDef`
falls back to `hold`, so hold-only assets are items too). **Quick swap:** `holdTarget` while holding
calls `putDownHeld` first (Action reads PICK UP), so `handsFullText` is only for a carried box. **Arm pose:** `hold.layer` (a
custom action slot) → `applyHoldLayer(pose)` in `drawRigCharacter` (after the base / climb pose, before
push / carry): the character's animation for that slot (`GameCharacters.slotAnimation` / `clipFor` /
`sampleBipedClip`, looping on its own clock) replaces the holding hand's channels (grip hand near → `aHand*`,
far → `bHand*`), blended over `HOLD_LAYER_BLEND`; no animation for the slot = unchanged; a layer equal to the hand action's slot is ignored (Asset Lab clears one when the
other takes the same slot). `ActionSlots.isHookedUp`
counts a slot used by any Hold.
**Items** (28 Nov, `docs/ITEMS_PLAN.md`; same store): `say` on collect / hold / wear (thought when taken,
`tookSay`); collect + hold = **into the bag, can be held** (Asset Lab *Can be held*; `takeOf` order Wear > Collect >
Hold; the game's `collectTarget` picks such an item up into the hand (`holdTarget`, which also uses the collect
flag / say) unless `hold.toBag` (*Picked up into the bag*); Asset Lab's hand → bag switch keeps `hold`; Items → Hold = `holdFromBag` → `held {asset, from 'bag', bag: source}`, Put away = `putAwayHeld`; put-down
entries keep `bag` / `from`); `inspect.thought` (think it; a Use rule's `hint` when the player has its item; then
take it if takeable); `use: [{item, say, consume, becomes {asset, state}, gives, flag, hint}]` + `useNo` on the asset
used *on*; `combine: [{with, makes, say, keep, keepOther}]` on an item (`combineRule` reads either side).
`DEFAULTS` in asset-interactions.js = the cart puzzle (axle-pin, cart-wheel-loose, handcart-broken), used until an
entry is saved for that asset (emptied = `{}`; `reset(name)` / Asset Lab *Back to the built-in setup*); `set()`
returns what is stored (never write `load()` back). Game: `nearestTargetWhere(test)` (shared by
`nearestInspectable` / `nearestUseTarget`; placed copies by `interactionName(obj)`: a broken handcart is
`handcart-broken`), `handItem()` (carried object or held), `nearestPuzzleContextAction` = USE with the hand item,
`useItemOn(target, {item, kind 'bag'|'held'|'carried'})` → `swapObjectAsset` (pushable result goes on the path),
`combineItems`, `takeOneFromBag` (keeps sources). A puzzle's own piece taken into the bag / hand is `obj.deleted` +
source / `held.from 'puzzle:<id>'`, so `removePuzzleOwnedInventoryItems` (puzzle Reset) takes it back. The cart's old
hard-coded actions are gone. **Items panel** (`#sidescroll-inventory-panel`: banner, grid, `#sidescroll-inventory-detail`;
`itemsUi` modes browse / combine / use / offer, `openItems(mode, opts)`, `renderInventory` / `renderItemDetail`);
shown in the editor's ▶ Play too; since 30 Nov a full-height left side panel (2-column grid, fixed footer
buttons Look · Hold/Pack · Use… · Combine…, never closing itself; walking closes it), cards in `inventoryState.order`
(`inventoryCards()`; bag ↔ hand moves draw once via `inventoryStep`; Use closes only when `useItemOn` returns `true`, a
refusal returns `'refused'`; Pack adds quietly), the held item keeps its card; one of each unless `collect.many` (`collectTarget`); **quick bar**
`#sidescroll-quick` (`inventoryState.quick`, ≤ `QUICK_MAX` 3, ☆ Quick in Items, `syncQuickBar` / `quickTap`). **Ask for an item** (event step `ask`: `{actor, want, label, accepts:[{item, reply}],
take, flag, no}`): `run.prompt = {label, ask}`; Action → `openItems('offer')`; `offerItem` (accepted: taken into progress
`taken`, flag, reply, `answerSeqPrompt`; else `no`, keeps waiting); `declineOffer` (Nothing: `seqEndRun(run, true)`, the
line's `fired` cleared). Skip is off while an ask waits; Complete sets its flag; recovery replays the line instead. The offer panel opens even when
`syncInventoryAvailable` would hide Items (no bag, nothing carried), so Nothing is always reachable.
**Asset light** (same store, `light: {color, strength, radius, flicker, flickerSpeed, u, v}`; `cleanLight`,
`LIGHT_DEFAULT`; Asset Lab → **Light**, `syncAssetLight` / `saveAssetLight`, stage marker `drawAssetLight`):
in the game `collectPointLights` adds a light for every placed copy (point `u` across / `v` up the picture,
mirrored when flipped) and for props drawn by `drawPropAt` (`notePropLight` → used the next frame:
sequence objects, dropped and held props; faint editor ghosts don't light).

**Shader effects** (`effects.js`, `window.SideScrollEffects`): an imported-asset entry with
`art: {kind:'effect', shader:'darkness'|'fire'|'light'|'dissolve', width, height (the plane's shape), params}`; params are
the shader's controls (`SHADERS[shader].params`: number ranges and [r,g,b] colours; `clean()`
clamps them). Asset Lab: **+ Add ▾ → New darkness effect** (or **New light**, **New fire effect**, **New character effect**), the *Effect* section (sliders; Shape rescales placed
copies), the shared canvas renderer animates the stage (`tickEffects`); thumbnails are still
frames (`thumbnail`, also what `artUrl` returns). The game (`renderEffectTextures`, called at the
start of each frame before the scene framebuffer is bound) renders each visible copy into its own
384-px-high texture with `createRenderer(gl)` and sets `obj.texture`, so the normal object path
draws it; `obj.effectParams` overrides settings per copy (for sequences). `render(params, time, aspect,
shader)`; **Fire** (`FIRE_FRAGMENT`, flames on the plane's bottom edge) is the first of the generic plane
shaders: listed in `PLANE_FRAGMENTS`, its program built on first use, each param passed as uniform
`p_<key>` (colours vec3). New plane shaders: add a fragment shader with `p_` uniforms + params to
`SHADERS` and `PLANE_FRAGMENTS` (Asset Lab builds the sliders from the params; add a **+ Add** button). Effect **states**
(`art.states: [{id st-…, name, params}]`, Asset Lab → States) are what the **Effect on a character**
event step (`effect`: `{actor, asset, delay, size, hideAt, keys:[{state 'gone'|st-…, seconds}]}`)
blends between: `seqEffects` in sidescroll.js (`updateSeqEffects` after `updateWorldCharacters`,
`drawSeqEffects` after the characters) attaches a transient object to the character's frame and
hides it at `hideAt`. Hidden sequence characters still get a frame (`frame.hidden`) and keep
moving; they are just not drawn or blocking.
**Character effects** (`SHADERS[s].target: 'character'`; today `dissolve`): no plane. The step's
blended params go in `seqCharacterEffects` (key → {entry, params}) and `drawWorldCharacters` calls
`drawDissolvedCharacter`, which draws that character (`drawStoryCharacter`) into `charFx`'s
framebuffer with `projection` squeezed to its screen box (snapped to whole scene pixels so it maps back 1:1 without resampling; up to `charFxMaxSize()`, 4096 px; sized from how tall the character was
last drawn, props included — `storyDrawnTop`, noted by `drawStoryCharacter` — or its collider if
taller; colliders are only rough), then draws the image back through
`createDissolveRenderer` (`uBody` = feet/head in the image, measured from the image's alpha by
`measureCharFxBody`, since colliders are only rough; `uDepth` = the character's middle in NDC z, drawn depth-tested without writing, so scenery in front still covers it). Each shader's `start` / `gone` params are
what a step blends from / to for *Gone*; a character effect that ends gone hides the character
(that same frame too: `hideStoryFrameNow`, so it never flashes back for a frame).
Asset Lab previews character effects on `quadruped-reference.png`, or on a real character:
*Preview on* / *Holding* / *Pose* (sessionStorage `sidescroll.assetlab.effect-preview`) —
`character-preview.js` (`window.SideScrollCharacterPreview`) draws any character — Mesh ones (two- or
four-legged, via `character-game-runtime.js` `load` / `poseParts`) and parts-drawn originals (the rig's
`drawCanvas` into a 2D canvas) — posed as the game's `storyPose` would, holding one of its props, into a
texture on the effect renderer's context (`canvasRenderer().gl`); `render(art, time, sample)` dissolves
that instead of the picture. The sample carries `metres` / `ground` (2.31 × the game's scale, the game's
sole lift: 0 for library characters), and Asset Lab's `computeRender` draws the effect at that size.
`image(id)` (same drawer) gives a 2D canvas of the character standing, with `metres` / `ground` / `head`: Asset Lab's
**player reference** (`playerReference` / `drawReference`) draws the Default player role's character that way at game
scale beside the asset (the old 2.70 m capsule only while it loads).

## Character registry
`character-registry.js` (`window.SideScrollCharacters`) is the one list of
characters for Character Lab and the game: display names (library characters keep
theirs in their library entry), categories with display order (the game picker
shows categories marked playable), order within a category, roles (protected tags
such as Default player: each on one character, movable, never removed; a character
with a role can't be deleted) and deleted original characters (hidden, since their
data is shared storage). Stored in `sidescroll.characters.registry.v1`, written only
when the author changes something. Load it on any page that lists characters.
Character Lab edits roles and categories in its **Settings** dialog (top bar). A library character's ••• has
**Copy as Biped / Quadruped** (`copyLibraryCharacterAs` in walk-lab.js: `createLibraryCharacter(name, starter, prepare)`
with the other starter; `prepare` copies its `sidescroll.animlab.atlas-docs.v1` entry — same IndexedDB image — and its
parts assembly without `boneTarget` / `skinBinding`). **Change rig in place:** the Rig stage's Template list also offers
the other family's templates for a library character (`rigTemplateState().otherTemplates`); choosing one asks, then
`changeLibraryCharacterRig(id, templateId)` rebuilds the entry from `starterParts(starter)` keeping id, name, created,
Atlas and parts (`carryPartsOnto`), saved at once. **Duplicate** (••• on any character, `duplicateCharacter`): a library
entry is cloned whole, a built-in one is built from `characterCopySource`; the Atlas entry is copied; same registry category,
no roles.
The **Default player** role is the character a new game starts with (any playable
character, library ones included; the game applies it when the device has no character
choice saved) and the one Character Lab opens on (unless sessionStorage holds the
session's selection). Moving it clears this device's saved game choice. The game's
start-up apply uses `applyCharacterVariant(id,false,false)` (show, don't save), so a
saved library-character choice survives until the library characters load.

## Rig templates
`rig-templates.js` (`window.SideScrollRigTemplates`, key `sidescroll.rig-templates.v1`):
named rigs (family + rest proportions). A character's setup holds
`rigTemplate: {id, mode: 'instance'|'unique', revision}`; with none saved, bipeds are
instances of Biped, the original quadruped an instance of Quadruped and library
quadrupeds unique copies. Every character keeps its **own saved copy** of its rig
(the game reads only that), so a template change reaches a character only when the
author accepts *Use updated* in Character Lab (`anim-lab-rig-templates.js`, which also
asks *Edit template / Make unique* on the first edit of a linked rig). Templates are
managed in Settings; character packages carry the linked template and imports add it
only if missing (never overwrite a shared one).

## Animation templates
`animation-templates.js` (`window.SideScrollAnimationTemplates`, key
`sidescroll.animation-templates.v1`): named clips per rig family and slot, the same
model as rig templates. `list()` / `get()` share one parsed store until the saved text changes (`read`;
Character Lab asks per animation per character on every update) — never change what they return;
changes go through `load()` (fresh) and `save()`. Every character keeps its **own saved copy** of each clip —
original characters in `sidescroll.animlab.character-clips.v1` (`characters[id]` =
`{sparseClips, links}`), library characters in their entry (`sparseClips`,
`animationLinks`) — and the game plays only that (a slot with no saved copy plays the
shared family set, which is also where the built-in templates *Biped walk* etc. start
from). Without saved links, original characters are instances of their family's
built-in templates (the heroes share the Biped set), library characters unique.
**Action slots** (`action-slots.js`, key `sidescroll.action-slots.v1`) are one
project-wide list: Idle/Walk/Run/Jump/Climb built in (played by the game; `OPTIONAL` = Climb, which may
play nothing: then the game's coded climbing `poseForClimbing`; a missing built-in slot is inserted
after the built-in before it in a saved order), others added in
Settings ("not hooked up yet" until C5 code or a C6 action path uses them). Each
character maps slots to its animations (`slotAnimations`; no entry = a built-in slot
plays the animation of the same name). Animations the character made (`extraClips`,
key `clip-…`) and names (`animationNames`) sit next to its clips; starter animations removed from the list are in
`hiddenAnimations` (still stored; listed again while any slot plays them; `deleteAnimation` / `deleteCharacterAnimation`); the game and Quick
Play resolve a slot through the map (`slotClips` in `character-game-runtime.js`,
`evaluateClip` in `walk-lab.js`). `anim-lab-animation-list.js` is the Animate list
(Actions with an animation menu each; Animations with New, Duplicate, Rename,
Delete), saved straight away. **New** asks for a name and a start pose
(`newAnimationStarts` / `newAnimationStartPose`: its Idle slot's first frame by default, the pose
on screen, the rig's rest pose, or another animation's first frame) and creates two keys (frames 0
and 15) holding it — `normaliseSparseClip` replaces any clip with fewer than two keys by the
built-in frames. Bipeds have an `idle` slot (default: the standing pose
the game always used).
Biped keys may set only some controls (`key.channels`, from `GameHubWalkRig.KEY_CHANNELS`;
absent = all): such clips, and Smooth ones, are sampled by `GameHubWalkRig.sampleSparse`
in both Character Lab and the game; others keep the original whole-key path.
`simplifySparse` is Key Pose Tools → Simplify keys. **All keys** (Key Pose Tools toggle, `setOffsetAllKeys`,
session only): `commitPoseDrag` / `commitTransaction` call `offsetOtherKeys(tx.before, frame)`, which adds
every numeric change of the edited frame's pose (`poseDeltas`, nested fields too) to every other key, as
one Undo step.
**Climb animation:** `character-game-runtime.js` `slotClips` includes `climb` (no clip unless the slot
map names one; `ANIMATIONS` is the four built-in animations). The game (`climbClipFor` / `climbClipPose`
in sidescroll.js, tried first in `drawRigCharacter` while `climbState`) samples it at phase = distance
along the climb path / `CLIMB_ANIM_CYCLE_WORLD` (0.92 m; negated going down), blended from standing over
the entry. Character Lab: **New → Today's climbing, converted** (`newAnimationStarts` value `'climb'`,
bipeds) builds 16 keys with `convertedClimbKeys()` (the coded climb's maths on a vertical path at the
setup's scale, from the shared biped walk's standing pose) and fills an empty Climb slot; `clipDuration`
of the Climb slot's animation is `CLIMB_CYCLE_MS` (0.92 m at 1.45 m/s); `anim-lab-stage4.js` Ground Motion
treats Climb as a gait and draws `drawClimbWall`. Slanted climb paths play the same (vertical) animation.
**Scene objects** (`anim-lab-scene-objects.js`, Animate and Play): any asset — every built-in one
(`builtin-assets.js`, grouped as in Asset Lab) and every imported one — stood beside the
character at game size (asset height × Size, its `groundLine` on the ground; both read through
Asset Lab's `sidescroll.asset-layout.v1` overrides), Distance from the
character (in Play, world metres from `AnimLabQuickPlay.state().x`), drawn behind (underlay
renderer) or in front (plugin renderer); session only, nothing saved; test hook
`window.AnimLabSceneObjects.list()`.
**Quick Play test box** (`anim-lab-play.js`): game-sized boxes (0.96 × 0.68 m) to walk
into, jump on, pick up, put down and stack — the body is the character's collider in world
metres (collider × 2.31 × scale, as `colliderWorld()` in the game) — using the game's carry pose
(`GameHubWalkRig.carryPose`). A character's `setup.heldItemLayer` ('auto' | 'front' |
'back' | 'part:<part id or original part name>'; stored only when not auto) says where a
held item is drawn among its parts (`GameHubWalkRig.heldItemIndex`); the game and
Character Lab both use it (Character Lab: `core.setHeldItemDrawer`, the Skin module draws
the parts in two passes around it). `window.AnimLabQuickPlay.state()` is a read-only test hook.
**Stack height** (1 Dec): stacking reads `stackHeightOf(obj)` (= the collision's `height` × the highest point of its shapes; a
stackable's frame stays `STACK_ITEM_HEIGHT` 0.68 and its points may go above 1) in `crateHeight`, `restYForGameplayObject`,
`stackColumnFor`, so unchanged boxes stack at 0.68. Asset Lab → Collision → *Stack height*
(`stackTopOf` / `setStackTop`: scales every point's height from the floor line; *Match the picture's height*). **Box size / copy** (same section,
`#assetlab-box-size`): `setBoxSize('x'|'y', m)` on the selected shape (`shapeBounds`; width about its middle, height from its
bottom), the ⤡ handle (`scaleHandleScreen`, `state.draggingScale`) scales evenly about the bottom middle; `copyCollision` stores
every shape in world metres + depth in local `sidescroll.assetlab.collision-clipboard`, `pasteCollisionTo(asset)` rebuilds a
def (stackables keep `fixedHeight` 0.68) and `saveWorldPoints` per shape; *Paste to the whole group* = `groupMates` (imported,
same group and scope).
**Walk / run stride** (14 Dec; `setup.walkStride` / `runStride`, metres of body travel per cycle, stored only when set; `cleanStride` in walk-lab.js, Quick Play sliders + *Match feet to ground* = `matchedStride`: 2 × the foot's range × 2.31 × Scale): the game's `setupStride(run, id)` replaces the rig's `WALK_STRIDE` / `RUN_STRIDE` (1.45 / 2.05) in the player's `locomotionPhase`, walk-settle and `storyPhase` when set. Never change those constants (Woodland).
**Walk start / stop in step** (1 Dec; Quick Play toggles, `setup.walkStartInStep` / `setup.walkStopInStep`, stored only when on,
kept by walk-lab's `defaultSetupFor` / `setScopeValue` / Save like `heldItemLayer`; two-legged only): `GameHubWalkRig.passingPhases(sample)`
(phases where the feet are least apart along the ground), `walkStartPhase(sample, idlePose)`, `phaseToNextPassing(phases, phase)`. Game
(`sidescroll.js`, `characterSetupValue(key)`): on the first walking frame (`bipedWasWalking`) `locomotionPhase` jumps to the start phase;
on let-go `walkSettle {dir, speed, remaining m}` keeps moving to the next passing point (cancelled by jump, climb, push, carry actions,
locks), one per let-go (`lastWalkMove`). Quick Play does the same with its time-based `sim.gaitPhase` (`sim.settle`).
**Animation library (UI name for animation templates, 25 Nov):** shared animations per rig family.
Each action menu (`anim-lab-animation-list.js`) lists the character's animations, then an optgroup
*Library (shared)* (`core.libraryAnimations()`, ones it doesn't already follow; value `lib:<id>`) →
`addLibraryAnimation(id, slot)`: reuses the character's animation already linked to it, else creates an
extra `{name, basedOn, clip, link:{id, mode:'instance', revision}}`, and sets the slot. `animationList`
items carry `library` (linked template id). **New** start `library:<id>` = a full copy, link mode
`unique` ("started from"). `anim-lab-animation-templates.js` is the **This animation** box (status, *Use
library update*, *Make it <name>'s own* = `makeClipUnique`, *Add to library* = `saveClipAsTemplate`;
links of created animations live in `extraClips[key].link`; a pending link waits in `pendingClipLinks`
until Save) and asks *Change for everyone / Make it own* on the first edit of a linked clip and *Use
updated / Keep previous* when its library animation changed. **Animation manager**
(`anim-lab-animation-manager.js`, `window.AnimLabAnimationManager.open()`; from Animate → *Manage
animations…* and Settings → Animations) reads `core.animationManagerData()` (library with
`libraryUsers`; every character with `slots`, `choices` {own, library} and its animations with status
linked / started / own and `deletable`). Tabs: **Characters** (slots with a menu each →
`setSlotAnimationFor` / `addLibraryAnimationFor`, Go to) and **Animations & library** (library: users with
Go to / `makeAnimationOwn`, `renameLibraryAnimation`, `duplicateLibraryAnimation`, `removeLibraryAnimation`;
own: `renameCharacterAnimation`, `duplicateCharacterAnimation`, `addAnimationToLibrary`,
`deleteCharacterAnimation`). These work on any character (`addExtraClip` writes another character's saved
animations directly; the open one goes through the usual paths). `openAnimation(characterId, key)` is
guarded by Save / Discard.

## Props (held assets)
`character-props.js` (`window.SideScrollProps`; loaded by play and walk-lab): any asset can be
held. A character's **grip** for an asset is `setup.holds[asset name]` = `{hand 'near'|'far', x, y
(prop centre from the wrist, along / across the wrist→hand bone, rig units), angle (°, from the
hand bone), scale (× the asset's height in Asset Lab: ×1 = its size on the floor), flip, layer 'hand'|'front'|
'back'|'part:…'}`; grips saved before 29 Nov have `size` (rig units; metres = × 2.31 × setup scale) instead, kept
until edited (`place(geometry, hold)` → centre / angle in character space; `holdFor(setup, name, height, scale)` /
`resolve` give a sized hold — `size` worked out from `scale` × height ÷ (2.31 × scale) — and a default ×1 grip when
none is saved; `storeHold` converts an edited hold back to `scale`; `assetHeight(name)` = Asset Lab's height outside
the game). The game passes the body's real scale (`body.scale / BASE_CHARACTER_SCALE`, a component's Scale included),
so ×1 is exactly `propHeightOf` (the height put-down things use). Character Lab → Props shows *Size ×* and *Match Asset
Lab (×1)*. Saved with the setup (Save), so packages, publishing and backup
carry it. Character Lab → **Props** stage (`anim-lab-props.js`, setupTool `'props'`, bipeds):
add a prop (built-in `Props.BUILT_IN` + imported assets), Move / Turn / Size on the viewport pad,
numbers, Mirror, hand, *Drawn*; preview in any animation (`core.setSetupPoseProvider`) and
optionally in Animate / Play (`core.setPropItemsProvider` → items drawn among the parts). Held
things are drawn among a character's parts as a list `[{layer, draw}]` (`heldItems` in
`GameHubWalkRig.drawCanvas`, the Skin mesh renderer and the game's `drawLocalMeshCharacter`, each
placed by `heldItemIndex`). Game: a sequence character component's `holding` (asset names) and
the **Prop** step (`{actor, action 'give'|'take'|'drop'|'release', asset}`) decide what is held;
`storyHeldProps` draws each with `drawPropAt` (centred billboard, follows the hand); a drop
(`seqDropProp`) falls and lies on the ground (progress `components["sq:c"].dropped`, drawn by
`drawSeqDroppedProps`); **Let go** (`release`) records it where it was last drawn in the hand (`seqPropLast`) with
`stay: {y, z}` and no fall, so it stays put (an axe left in a block); skipped before it was ever drawn = a drop. **The player can take it** (dropped or let go): `nearestInspectable`
offers every `dropped` entry (reach by its turned width, as `target.left {key, d}`) whose asset has an interaction; the
step's `takeWhen` / `notYet` (Drop / Let go only, *Player can take it*) are copied into the entry and checked by
`seqTakeRefusal`; `takeLeftProp` removes it from progress; collect → item source `seq:<id>`, hold → `held.from` /
put-down `dropped[].from` `seq:<id>`, wear → `seq:<id>`, so `seqResetSequence` takes it back (flag readers:
`flagIndex` type `leftTake`, `runIn`). It is placed
where the hand is at the step's **scheduled** time (`seqStepTime(run, step, now)` = run start + pauses + `at`, not the
frame that ran it), worked out by `seqPropPlaceAt` → `storyPoseAt` (read-only pose at a time; `storyBlendedPose` records
what was drawn) → `storyHeldProps`. A looping Animate step starts its animation from its first frame at its scheduled
time (`seqLive.loopFrom` → `phaseStart`), and `storyCycleSeconds` times an action slot by its animation's `basedOn`
(as Character Lab does), so the same moment of an event is always the same pose; progress `holding` overrides the component's. Story editor: component
*Holds*, Prop step, picker from `host.props()`. Player pick-up / use is the planned next step
(`docs/CHARACTER_SYSTEM_DESIGN.md` → Props).

## 3D bodies
`docs/CHARACTER_3D_OPTION.md` §10. A two-legged character's setup may hold `body3d` (`shapes3d.js`: `{enabled, shoulder, hip,
toward, shade, parts:[{id, name, bone, shape 'limb'|'ball'|'box'|'cone', mirror, sizes, along, fx/fy/fz, tx/ty/tz, colour,
texture? {kind indexeddb|bundled}, map 'wrap'|'front', mapScale, mapX, mapY}]}`; pictures published as
`tex-<character id>-<hash>.png` by `bake_project.py`, embedded by `character-packages.js` `body3dImageIds`): drawn from shapes instead of its pictures, still on its 2D rig (the rig's joints lifted into 3D each
frame, near / far limbs at ± shoulder / hip width), so all animation, props and gameplay are unchanged. `shapes3d.js` (pure,
`tools/test_shapes3d.js`), `shapes3d-gl.js` (drawing; scene-shader maths + shade), `body3d-game.js` (game: `body3dGame()` in
sidescroll.js, called first in `drawRigCharacter` and `drawStoryCharacter`), `anim-lab-body3d.js` (Character Lab → **3D**
stage, setupTool `body3d`, and its art renderer). walk-lab.js keeps `setup.body3d` like `holds`. New 3D code goes in these
files, never sidescroll.js.
**Wardrobe** (22 Dec, stage 1; `docs/WARDROBE_PLAN.md`): `body3d.wardrobe` `{rows [{id, name, none}], items [{id 'wi-…', name, row, parts (body parts), colours (tints), hides (body part names), over (row ids)}], start {row: {item, colour} | null}}`, absent = drawn exactly as before. `wardrobe.js` (`window.SideScrollWardrobe`, pure, before shapes3d.js on play and walk-lab, `tools/test_wardrobe.js`): `resolve` / `options` / `step` (what is worn, ‹ ›), `dress(body, worn)` → the body to draw (cached per outfit; clothes still loading are left out with what they hide), a part's `fixed` = not tinted (`fixedIn` guesses it from the names), an item over another row on the head also hides `hair` / `hairEnd`, rows ≤ 12; `guess` / `fit` / `refit` (a clothing `.glb` made in the body's scene is lined up through the body's own model parts, bone by bone), `standIn`. Game: `body3dGame().wear(id, worn)` / `wearing(id)` (session only; the dressing screen saves). Lab: `anim-lab-wardrobe.js` (3D → *Wardrobe* page; tried-on outfit kept per session, used by the 3D art renderer in every stage). `shapes3d.clean` keeps an unknown wardrobe untouched on pages without wardrobe.js; anything that walks a body's parts for files must include the clothes' (`bake_project.py` `body3d_parts`).
**Bodies in front of close scenery** (23 Dec): `r.draw` style `back {z, keep}` (`shapes3d-gl.js` `uBack`, only passed by `body3d-game.js`) squeezes the depth of what is behind the body's middle to `BACK_KEEP` 5 %, so an upright picture just behind never cuts through hair; its place on screen and own order don't change. Needs 24-bit depth: `host.fineDepth()` asks for it on the first 3D body drawn, `SideScrollBody3DGame.fineDepth` swaps the scene's (and `charFx`'s) renderbuffer at the next frame, falling back to 16-bit without the squeeze.
**Dressing screen** (22 Dec, stage 2; `dressing-screen.js`, `window.SideScrollDressing.create(host)`, play only, after body3d-game.js): `dressing()` in sidescroll.js; `open({rows, onDone})`, `look()` (her turn, read by `drawRigCharacter` → `body.toward`), `frame(eye, target, …)` (camera, in `render`), `restore`, `clear`. Rows with ≥ 2 choices only; body class `sidescroll-dressing` hides the game's controls. Opened by the action `dress` {rows?} (sequence lines only, `Seq.LINE_STEPS`): it parks the run as a prompt (`run.prompt.dress`) until ✓; whatever ends that run closes the screen (`closeDressingFor`). Saved in progress `sidescroll.player.outfit.v1` `{characters: {id: {row: {item, colour} | null}}}`, only rows she touched and only in `PLAYER_MODE`. Story → *+ Dressing spot here* = `addDressingSpot`. **Area floor:** a zone's `floor {z, y}` limits it to one floor (`playerOnFloor`, `host.playerSpot()`). **Saved height:** `savedStandingHeight()` adds `y` to the saved position on raised 3D floors only; `settleStartHeight` puts her back.
**Ground shadow** (3D PR 6): `shadow3d.js` (`window.SideScrollShadow3D.create(gl, renderer)` → `draw(items, world, scene, at, settings)`, play only, before `body3d-game.js`) squashes the posed body onto the floor into a 128 px texture seen from above, then draws it softened (13 taps) on a flat plane at the floor, taking its depth from an upright sheet just in front of the character so the painted floor never hides it. `body3d-game.js` draws it before the body when `body.ground` is passed (`playerShadowGround()` / `drawStoryCharacter`; `body.lift` = height above the floor in a jump). Settings `body3d.shadow` `{on, strength, softness, lean, back, fade}` (`shapes3d.js` `cleanShadow`); Character Lab → 3D → Ground shadow, and in the game Menu → Light (`shadow-panel.js`, `window.SideScrollShadowPanel`, play only: shows the active character's settings, writes `setup.body3d.shadow` to its library entry or `sidescroll.animlab.setup.v1`, then `body3dGame().forget(id)`).
**Made models** (3D PR 4, `docs/3D_MODEL_GUIDE.md`): a body part `{shape:'model', model ref (`image-model-…` Blob in the artwork
database, published `mdl-<character id>-<hash>.glb`), node, m (node at rest → bone frame), size, nudges, colour = tint}` —
`models3d.js` (`window.SideScrollModels3D`: `parse` / `writeGLB` / `boneFor` / `fileBoneName` / `prepare` / `partsFor`, pure; `load` /
`primsFor` / `imageUrl` / `put` / `remember`); `shapes3d.js` `pose` draws it once `primsFor` returns its triangles. Character Lab →
3D → *Import a 3D model (.glb)…* (sheet: bone per object, Fit, Add / Replace) and *Download the rig as a model*. **'.L' bones are
the near limbs facing right = the character's real right**: labels say the real side, a file's `upperArm.L` → engine `upperArm.R`.
File names: `boneIn` (exact name, else the bone or region the name ends in / mentions) and `bonesIn(nodes)` for a whole file (hair is static, on the head, unless named exactly `hair` / `hairEnd`); several objects may share a bone, the exactly named one carries the joint.
`rigFromModel` (3D PR 5): a jointed model (node origins = joints) rebuilds `setup.rig` from those origins (Import → *Move the rig to fit
the model*; keep legs / height; Scale and collider kept in game height). Vertex colours = attribute 3 (`aColor`), part `linear`.
**3D collision core** (16 Dec, `docs/COLLISION_PLAN.md` stage 1): `collision3d.js` (`window.SideScrollCollision3D`, pure; not loaded by any page yet, `tools/test_collision3d.js`): `hull` / `box` / `transform` / `extrude`, `createWorld()` → `add` / `remove` / `setTerrain(fn)` / `floorAt` / `ceilingAt` / `blocked` / `move`. Levels are whichever surface is under the feet.
**3D collision in the game** (17 Dec, stage 2): `collision-game.js` (`window.SideScrollCollisionGame.create(api)`, play only, after `collision3d.js`) keeps one `SideScrollCollision3D` world of the copies' pieces (`art.collision.hulls`, `Objects3D.collisionHulls(art)` = the baked ones, else made from the loaded model; asset-library keeps `hulls` as plain data). sidescroll.js: `collisionPieces()` syncs once a frame (`collisionHullsFor`, `objectCollisionMatrix` = the copy's drawn matrix without mech / follow-surface tilt); `walkableSupportAt` adds the highest piece within reach (no ceiling given = from where she stands: `jumpOffset + stepUp`; foot probe strictly within a step), `resolveObstacleMove` adds `pieces.blocked`, `drawCollisionDebugOverlay` draws the wire. Asset Lab: `bakeCollision`, `drawCollisionPieces`, session key `sidescroll.assetlab.show-collision`. Stage 3: A rising jump asks `pieces.ceilingAt(x, character.z, head)` (collision-game.js) and stops her head under a piece's underside (`jumpVelocity = 0`). `collisionPieces()` registers `setTerrain((x, z) => terrainCollisionAvailableAt ? playSurfaceYAt(x) : null)`; `surfaceAt(x, z, y)` = highest of terrain / piece. `collision-legacy.js` (`SideScrollCollisionLegacy.pieces(def, {width, height})`, pure, loaded by play, not used by the game yet): an old side-on collision def extruded to pieces (stage 4 scaffolding; `oldTopAt` is the old rule for parity tests). `node tools/test_collision_parity.js` checks every built-in collision (floor heights agree except on faces steeper than ~63°). **Paths editor** (17 Dec, `paths-editor.js`, `window.SideScrollPathsEditor.draw(ctx)`; editor scope `paths`, button `#sidescroll-scope-paths`, panel `#sidescroll-paths-panel`; sidescroll.js only switches the scope, sends `sidescroll:paths-tap {x}` (where a tap crosses the path) and calls `draw` from the overlay; host `window.SideScrollPathsHost`): edits `sidescroll.walking-lines.v1` directly and saves each change, then `host.reload()` → `walkLines.reload()`; it re-reads the key only when the text changed (`stamp`), so open pages keep editing the same objects. **Walking lines in the game** (`walking-lines-game.js`, `SideScrollWalkingLinesGame.create(api)`, play only, after walking-lines.js; content key `sidescroll.walking-lines.v1` `{lines, pads}`; `walkLines` in sidescroll.js): `update(dt, x)` each frame after her move (depth → `character.z`, `clampX` at a closed end, camera offset `view.cam` added to eye / target z in `render`), `forced()` (auto lines drive `moveDir`; `inPlace` for a line straight at the camera → walking animation without x change), **layers (18 Dec):** each end of a line is a layer; off a line she keeps `layer` (her depth, `view.z`; `character.z = pathZ + view.z` always), stepping off an open end leaves her on that end's depth; her height is never the line's: `walkableSupportAt` reads the terrain at her depth (`layerGroundOffset(x, z)`, 0 on the main layer) and 3D pieces at `character.z`; `walkSurfaceYAt(x, z, fromY)` = what she would stand on there; pads are matched by x and by the depth of the line end they lead from (`LAYER_MATCH`); **pads are switches (18 Dec):** `act` sets / clears `armed` (label `✓ …`; cleared when she leaves the pad's area or layer); `switchAt(x, prev, input)` each off-line frame puts her on the line when she crosses its end x (`put(…, ease)`: `join {x, dz}` eases `yaw` and any depth gap over `JOIN_M` 0.25 m, `joinEase`; `speedScale` is never eased, so her speed along the line is her walking speed from the first step); **auto pads** (`pad.auto`, Paths → pad → *Always set*; no button, `padHere` skips them) are always armed but only catch her moving in the line's own direction; from the far side `latch` holds her at the end; `moved()` = metres along the line this frame (hypot of x and depth), used for the walk cycle (`travel` in sidescroll.js); `towardScale()` = cos² of her line angle, × a 3D body's `toward` (`body.towardScale` → body3d-game.js); `update(dt, x, input)` takes the player's own Left / Right so an open end is not stepped off while she still holds the direction she came in with (`latch`); `speedScale()` keeps her speed along a line (`analogSpeed` × it, walk animation ÷ it); `saved()` / `restore()` ride in `sidescroll.player.position.v1` (`z`, `line`, `cam`, only off the main layer), pads may carry `condition` (flags, `SideScrollLogic.conditionMet` with `api.flags()` = story progress flags; edited with `SideScrollLogicKit.conditionField`), `actionLabel(x)` / `act(x)` (pads, `performAction` / `actionUiState`), a junction menu `.sidescroll-line-menu`. **Route display** (`route-hint.js`, `window.SideScrollRouteHint.create(api)`, play only, after walking-lines-game.js; drawn by `drawEditorOverlay` while not `editLocked()`): `walkLines.hint(x)` (off a line, on a button pad — auto pads show nothing: `{z, switchX, set, pts}` = the first 2 m of the line) → on the overlay, not set = only the other way: a solid line down the route ending in an arrow (her own path is not drawn), set = her track to the line's start, then down the line to an arrow; fades in / out; heights are her own floor plus the ground's rise (`surfaceY`), stores nothing. Collision queries use `character.z`. y of a point = metres above the path, filled in by the editor from the surface under it (drawing and joining ends only). **Curves (17 Dec):** a line may have `via: [{x,y,z,hx?,hy?,hz?}]`, and from / to / via points may carry a smooth Bezier handle (`hx hy hz`: offset to the next control point, mirrored behind; the End's is drawn on its incoming side). `walking-lines.js` `anchors` / `segment` / `table` (24 samples a segment, cached per line by its geometry) give `pointAt` / `length` / `slopeAt` (z per x) / `outline`; x is held monotone (anchors and control points clamped between neighbours) so t stays x across the line and the game's x → t maths is unchanged; a line with no via and no handles takes the old straight path. `walkLines.yaw(facing)` = the extra heading (radians) for a 3D body on the line (`atan(slope)`; an arrow line ±90°), passed as `body.yaw` to `body3d-game.js` → `SideScrollShapes3D.turn(…, yaw)` (shortest-way easing). Path points and handles are moved with the game's **transform pad** (`#sidescroll-move-pad`, X·Y / X·Depth, Fine): `movePadTarget()` returns `{path}` = `SideScrollPathsEditor.padTarget()` (`readout`, `vText`, `apply(mx, my, mode)`, `commit`, `ground` = back to depth 0 / straighten) while the Paths tab's line page has a point chosen; the panel's *✛ Transform pad* opens it (`host.movePad`); points are snapped to the walkable surface (`snap` → `host.surfaceY` = `walkSurfaceYAt`), so a point's y is never typed. **Object lines:** the key may hold `objects {asset: {lines, pads}}` (coordinates from a copy's floor point); `refresh()` in walking-lines-game.js builds `all` = world lines + each placed copy's (`api.placed()`, ids `<copy id>:<line id>`) and rebuilds only when a copy or the key changes; the Paths tab's *Lines belong to* picker edits them (`view.owner`, `host.nearbyAssets()`, 3D objects only). The editor shows and takes their x / depth (and pad x) as world places beside the copy nearest the player (`off()`); storage stays local. Not scaled / mirrored with the copy yet. **Walking lines rules** (`walking-lines.js`, `window.SideScrollWalkingLines`, pure, `tools/test_walking_lines.js`): `{id, from, to {x,y,z}, camera 'follow'|'fixed', auto?, label?}`; `screenDir` (0 = arrow line, straight at the camera), `stepT`, `atJunction` (end / auto / choice), `route`, `cameraFor`. Test hook `window.SideScrollPlayerState()`.
**Lines that no longer meet** (23 Dec; `line-gaps.js`, `window.SideScrollLineGaps`, pure, play only, before paths-editor.js, `tools/test_line_gaps.js`): `find(data, placed)` = world line ends off the main path that meet nothing while an object's own line end on the same floor (≤ 1 m), within 15 m across and 4 m in depth, is unmet too (the object was moved in depth); `move(line, end, z)` keeps the curve. Paths list → card *Join them again* (`joinGap`; also `host.shiftStart`: the Player Start node when at the old depth); `SideScrollPathsEditor.objectMoved(asset)` from `recordObjectEdit` shows a tappable notice (Tap to fix it in Paths).
**Route lines** (19 Dec): a line with `route: true` (Paths → line → *Route*; `walking-lines.js` `routeAt`, `tools/test_walking_lines.js`) is free in x, y and z (`anchors` / `segment` don't clamp x), `t` = fraction of its arc length (`table().cum`), `screenDir` 0 so the game walks it like an arrow line (`walkT`, by `api.speed()`), but sets her x from the path (`clampX = p.x`) and facing from its heading (`view.face` → `forced().face` → `character.lastFacing`; 3D yaw from `routeAt`'s `tx`/`tz`). Her height is still never the line's: she stands on the floor under her, and the editor's *Drop to the floor* snaps its points there (`snap` is not applied on move for routes; X·Y on the transform pad changes `y`). Setting x directly skips obstacle push-back. A route may carry `seconds` (0.5–300): `t` then advances by `dt / seconds` instead of `api.speed()`. A set button pad (`armed`) on an auto or route line (`walksTo`) makes `forced()` walk her to the line's end x first, then `switchAt` puts her on. If she is already out along it (any line with a set pad: past the start by `JOIN_PAST_M` 0.25 m, on the side the line heads, within `JOIN_LEAD_M` 3 m: `joinAlong`), `switchAt` puts her on at once, part-way along, instead (a route eases her depth on over `JOIN_M` of x), so she never has to walk back to the start and turn round. A pad is only on her floor (`padHeightOk`, `HEIGHT_MATCH` 1 m) when her height above the path (`api.y(x)`) is near its line end's `y` (stairs).
**Collision model** (16 Dec): a 3D object's `art.collision {model, name, pieces}` is a second `.glb` of convex pieces in the
picture model's coordinates, **only kept for now** (Asset Lab → Collision; published like a part's model by `publish-lab.js` /
`bake_project.py` `publish_object3d_pictures`, backed up with the artwork). The game walks on its baked pieces (stage 2). `objects3d.js` `collisionShapes` /
`collisionDef` (each node → convex hull on the across / up plane) remain for the plan, but converting to side-on shapes (PR #231) was
dropped: slow, and it lost depth. `AssetLabHost.clearModelCollision` removes shapes that version made (`fromModel`). The direction is
`docs/COLLISION_PLAN.md`: one 3D collision world (imported 3D objects and terrain first, old side-on shapes extruded later).
**3D objects** (3D PR 3): an imported asset whose art is `{kind:'shapes3d', width, height (mm, measured side-on), shade,
parts:[{id, name, shape, colour, x, y, z (m from the floor point), tx/ty/tz, w/h/d | r1/r2/len, round, flat, mirror ''|'x'|'z',
texture?, map…}]}` — `objects3d.js` (`window.SideScrollObjects3D`; `clean` re-measures width / height), Asset Lab → **+ Add →
New 3D object** and its section `asset-lab-objects3d.js` (via `window.AssetLabHost`; size changes rescale placed copies with
`Lib.rescalePlaced(name, fw, fh)`), game: `object3dAssets` / `objects3dGame()` in sidescroll.js, drawn first in `drawObject`
(scale = copy's `sy` ÷ measured height; `scene3d(view)` is shared with 3D bodies). asset-library.js keeps the parts as plain data
on pages without the 3D scripts; `artUrl` is a side-on thumbnail. Pictures publish as `asset-<name>-<hash>.png`.
**Light Lab** (18 Dec, `light-lab.html` / `light-lab.js` / `light-lab.css`, pure `lights3d.js` = `window.SideScrollLights3D`, `tools/test_light_lab.js`; Menu → Light Lab): opens one 3D object from the asset library (`?asset=<name>`), orbit camera (drag / pinch), draggable light markers on a 2D overlay, panel for a sun (`yaw`, `elev`) and up to 8 point lights (`x y z radius`, metres in object space, y up), colour / strength, ambient fill. Local key `sidescroll.light-lab.v1` `{objects:{asset: {ambient, lights}}}` (per project: in `PER_PROJECT_LOCAL`), written only after the author changes something (debounced, flushed on pagehide). The preview is the game's shader: `shapes3d-gl.js` takes `style.lit {dir, col}` (sun) and then also shades point lights by the surface normal (`uLit`; the game never sets it = unchanged). `Lights3D.uniforms(setup)` → `{ambient, sunDir, sunCol, pointPos, pointCol, pointCount}` is what a baker will reuse. **Shadows** (`light-shadow.js`, `window.SideScrollLightShadow.create(gl)`, lab only): `draw(items, {view, projection, setup, lit, shadows, shade, target, span})` = an ambient pass then one added pass per light (`uPass` 1 sun / 2 point) in a variant of the game's fragment shader (`variantFrag()` splices `LIGHT_BLOCK` over the game's lights block and throws if the game shader changes shape); per-light shadow maps cached by a key (`invalidate()` on a new object / loaded model); sun = ortho 1024², point = 6-face cube 256², depth packed RGBA8, 3×3 / 7-tap soft edges (`soft`). `renderSun` / `renderCube` / `depthPass` are what the baker reuses. **Bake** (18 Dec, stage 4): `light-bake.js` (`window.SideScrollLightBake`, pure, `tools/test_light_bake.js`) rasterises a model part's UV2 layout into texels (`surfacePoints`), casts rays over a bounding-volume tree (`buildTree` / `blocked`: per light with jittered soft shadows, plus hemisphere rays for ambient occlusion), pads past island edges, and `toPixels` stores light ÷ 2 × brightness. `light-lab-bake.js` (host `SideScrollLightLabHost` from light-lab.js) bakes every non-mirrored model part with `uvs2`, writes each as a PNG `image-lm-…` in the artwork database, and sets the part's `lightmap` / `lightmapStrength` in the asset library (old maps deleted). The live preview strips `lightmap` from items (the additive passes would multiply it); *Show baked* draws it with the lights off. `smooth` (bilateral, in `bake`) calms noise. **Bake elements** (`bake.parts {direct, ambient, ao, gi}`, `gi` strength 0–2, `aoColour`): `bake()` takes `parts`, `giSamples`, `giStrength`, `aoColour`; GI = cosine rays to the `nearest()` hit, the light there (each light only — never the ambient fill — with one shadow ray) × `albedoAt` the hit (occluder `albedo` × its `tex` {w,h,data} sampled by uv × `colours`; `light-lab-bake.js` `textureOf` shrinks a model picture to ≤128 px), so bounce can be baked alone with direct off; AO turns ambient towards `aoColour`. The setup (`lights3d.js`) also remembers `bake` {size, quality, ao, expo, smooth}, `view` {lit, baked, casters} and `casters` [{asset, x, y, z, yaw}] (other 3D objects: drawn and shadow-casting in the preview, added as occluders in the bake via `host.casterItems()`, never receivers; `light-lab-casters.js`). Keys are added only once the author sets them. Next ideas are in `TASKS.md`.
**Light maps** (18 Dec, stage 3): a model part may have `lightmap` (`{kind indexeddb|bundled}`, a PNG: lighting ÷ 2, so 0.5 = unchanged) and `lightmapStrength` 0–1, for models with `TEXCOORD_1` (`models3d.js` `uvs2`, `summary().uv2`); `objects3d.js` passes them on non-mirrored copies, `shapes3d-gl.js` binds the picture to unit 1 + a separate UV2 buffer (attribute 4) and does `tex.rgb *= mix(1, lm*2, strength)` (`uHasLM` 0 otherwise). Published via `bake_project.py` / `publish-lab.js` like a shape picture. `tools/test_lightmap.js`.
**Models as scenery** (14 Dec): a 3D object part may be `shape 'model'` (`model` ref, `size`, place / turn / tint / mirror,
`bx by bz` its size and `ox oy oz` its bottom middle as imported, `tris`): the whole `.glb`, nodes named `col_…` not drawn
(`models3d.js` `sceneryNodes` / `summary` / `loaded`). Bounds come from the recorded box, so measuring never waits for the file;
`pose()` marks `.pending` until it loads (don't cache then). Only scenery items carry `cut` (alpha Mask / Blend → discard) and `blend` (material alphaMode BLEND): the game's `objects3d.js` `game().draw` passes `glass: true`, and `shapes3d-gl.js` then draws an item blended (after the solid ones, sorted far to near, no depth write, texture alpha × opacity via `uBlend`) when its picture scans as translucent (`scanTranslucent`: > 10 % of pixels neither clear nor solid; thin soft edges stay cut-outs). Labs and bodies never pass `glass`. The baker skips `cut` items as occluders, so glass casts no shadow. A model part may carry `pivot: 'file'` (Asset Lab checkbox): `modelMatrix` then skips the `-ox -oy -oz` shift, so the .glb's own origin sits on the part's x / y / z instead of the box's bottom middle (`bounds` offsets the recorded box the same way; `front-ground.js` `originY` too). **Align to…** (Transform panel `#sidescroll-transform-align-to`, `alignPicking` / `alignObjectTo` in sidescroll.js, beside `fadePicking` in `selectObject`): the next other object tapped is what the selected copy moves onto (x, z, floor height; one Undo step). Scenery items also carry
`image.repeat` (UVs past 0–1 → power-of-two REPEAT with mipmaps); 3D bodies are drawn as before. Published as
`asset-<name>-<hash>.glb` (`publish_object3d_pictures`).

## Character packages
`character-packages.js` exports one character or all characters to a file and
imports them. A package holds the character's raw saved pieces ("slices", used
for **Replace** — an exact restore) plus a library-entry copy (used for **Add as
copy**), and embeds imported artwork from IndexedDB as PNG data. Built-in
characters (Hero 1 / Hero 2 / Fox) and library characters use the same format;
the heroes share one animation set and collider, so both heroes' packages carry
those. Packages also carry the character's registry entry (name, category, order). Import validates that a file only touches that character's own keys.
Any new per-character storage must be added to `slicesFor()` there.

## Pages and what they load
| Page | Purpose | Main scripts |
|---|---|---|
| `index.html` | Project list, then that project's splash (preloads game assets) | `projects.js` (first on every page), `start-screen.js`, `project-picker.js`, `project-defaults-data.js`, `project-defaults.js`, `asset-paths.js`, `site-config.js`, `core.js`, `audio.js`, `home.js` |
| `play.html` | The game + in-game scene/puzzle/sequences editor (`?mode=player` = play only) | `biped-rig.js`, `quadruped-baseline.js`, `quadruped-rig.js`, `puzzle-groups.js`, `character-game-runtime.js`, `narration.js`, `wardrobe.js`, `shapes3d.js`, `shapes3d-gl.js`, `models3d.js`, `objects3d.js`, `shadow3d.js`, `body3d-game.js`, `dressing-screen.js`, `shadow-panel.js`, `collision3d.js`, `collision-game.js`, `near-rows.js`, `action-slots.js`, `logic-core.js`, `sequence-data.js`, `puzzle-logic.js`, `logic-runtime.js`, `logic-areas.js`, `asset-interactions.js`, `character-props.js`, `sidescroll.js`, `editor-help.js`, `line-gaps.js`, `paths-editor.js`, `logic-editor-kit.js`, `story-flow.js`, `sequence-editor.js`, `puzzle-logic-editor.js`, `editor-layout.js`, `colour-picker.js` |
| `walk-lab.html` | Character Lab (atlas, parts, rig, skin, props, 3D, animate, scene objects, animation manager) | `wardrobe.js`, `shapes3d.js`, `shapes3d-gl.js`, `models3d.js`, `anim-lab-body3d.js`, `anim-lab-wardrobe.js`, `walk-lab.js`, `anim-lab-*.js`, `asset-library.js`, `character-props.js`, `rig-templates.js`, `animation-templates.js`, `action-slots.js`, `character-packages.js` (export/import, see below) |
| `asset-lab.html` | Asset collision/states; **+ Import asset**, 3D objects | `asset-library.js`, `builtin-assets.js`, `asset-interactions.js`, `asset-lab.js`, `effects.js`, `shapes3d.js`, `shapes3d-gl.js`, `objects3d.js`, `asset-lab-objects3d.js`; for the character effect preview `biped-rig.js`, `character-game-runtime.js`, `character-props.js`, `character-preview.js` |
| `light-lab.html` | Light Lab: lights round one 3D object, and bakes them into light maps | `shapes3d.js`, `shapes3d-gl.js`, `models3d.js`, `objects3d.js`, `asset-library.js`, `lights3d.js`, `light-shadow.js`, `light-bake.js`, `light-lab.js`, `light-lab-bake.js` |
| `puzzle-lab.html` | Reusable puzzle groups | `puzzle-lab.js`, `puzzle-groups.js` |
| `world-lab.html` | Journey layout / placement; Sequences track; player start | `world-lab.js`, `logic-core.js`, `sequence-data.js`, `asset-library.js` |
| `design-lab.html` | Living game design doc | `design-lab.js`, `design-doc.json` |
| `concept-lab.html` | Concept art boards | inline + `concept-lab-data.json` |
| `publish-lab.html` | Status of each area/character vs published; publish package; Use published; My settings | `publish-lab.js`, `character-packages.js` (+ registry/templates/slots) |
| `project-snapshot.html` | Backup / restore of all local data | `project-snapshot.js`, `project-restore.js` |

**Editor screen zones** (`editor-layout.js`, `window.SideScrollEditorLayout`; rules in the UX bible →
Screen zones): every panel you edit in opens in one **dock** on the left (`DOCK_IDS`, CSS block at the end
of `style.css` keyed by panel id; `--ss-dock-w`, `--ss-top`): the last one opened is on top (`ss-dock-top`),
the others stay open but hidden (`ss-dock-under`), the editor drawer is always the bottom. `--ss-dock-right`
(the top panel's right edge) places the object toolbar and status line; `clearLeft()` keeps canvas labels
off the dock. New panels go in `DOCK_IDS`, never on the right. The object toolbar never scrolls:
`fitToolbar()` (same file) moves tools that don't fit behind a **More** button (`OVERFLOW_FIRST`, then from
the end, Delete last; `ss-overflowed`, a second row above when open). **Transform pad** (`#sidescroll-move-pad`, modes X·Y / X·Depth / Turn / Size (`turnSelectedTo` / `sizeSelectedTo`, live),
sidescroll.js `setMovePadOpen` / `syncMovePad` from `updateEditorButtons`): relative drags of the selected
object or locked World Group, X·Y / X·Depth, Fine (sessionStorage `sidescroll.editor.move-pad`), through
`moveSelectedTransformAxis(axis, value, {live:true})` per frame and one `recordObjectEdit` when the drag
ends (`movePadCommit`). **Colour picker** (`colour-picker.js`, `window.SideScrollColourPicker`): every
`input[type=color]` on the game page gets a swatch and an inline picker under its row (hue / saturation /
brightness bars, recent colours in localStorage `sidescroll.editor.recent-colours`, hex, Done) instead of
iPhone's full-screen one. The input keeps the value: the picker fires `input` (once a frame while
dragging) and `change` (on release); values set by code reach the swatch through a per-input `value`
setter, ignored while a bar is held. New colour fields need nothing extra. **Tuck:** while the body has
`sidescroll-placement-mode` or `ss-pad-open` (not in puzzle testing or with the story timeline open), or
`ss-framing` (Frame it, `seqFrameShot`: also hides the touch controls unless `ss-framing-controls`, the
framing bar's Controls button),
`editor-layout.js` adds `ss-dock-tucked` (the dock slides off the left edge) and shows `#sidescroll-dock-tab`;
the tab sets a peek (dock back), a tap on the canvas or pad surface clears it; `--ss-dock-right` is then the
tab's edge. Other modes that need the whole scene can join `tuckState()`.

**ⓘ Info** (`editor-help.js`, `window.SideScrollHelp`; rules in the UX bible → Editor panels: tidy lists
and ⓘ Info): every editor explanation is one entry in its `TEXTS` dictionary (neutral wording: "the player");
`SideScrollHelp.button(id)` makes the ⓘ, which opens a card after the nearest `[data-help-anchor]` (else the
label / field / h4 it sits in); one card at a time; a card left open reopens after a panel re-render. The Story
editor uses it through `info(id)`, `fieldI`, `sectionI`, `foldSection` (Components / Logic fold, sessionStorage
`sidescroll.story.folded`) and `stepHelpId(step)` (the ⓘ in the timeline sheet's header). New explanations
go in the dictionary, never as inline paragraphs; `help()` is only for empty states and "do this first" lines.
**Story editor pages** (stage 2): `view.page` 'list' | 'sequence' | 'component' | 'line' | 'event'. The sequence
page is a header (name, ▶ Play, ⋯ = `seqMenuOpen`: anchor, Move by tap, Show, To view centre, template, delete),
then Components (rows → `componentPage`) and Logic (sentence cards from `lineSentence` → `linePage` /
`lineEditor`). ‹ Back names its target (component / line → sequence; an event opened from a line →
`view.returnLine`). `autoFill(body, line)` fills an empty placeholder with the same-named or only component of
its kind (run when a line's event is chosen, a component is added, and on opening a sequence or line page via
`autoFillSequence`, with a hint); it never changes a chosen one. A tap on a component in the scene opens its page.
**Flow view, story map, flags** (stages 3, 5, 6): `story-flow.js` (`window.SideScrollStoryFlow`, pure) builds
`sequenceGraph(body, ctx)` (nodes: trigger / event = one per logic line / flag / wait; edges run, sets, clears, when,
finish, only, waits), `layout(graph)` (columns = longest path over the ranking edges, back edges found by a DFS from
the roots become loop arrows under the rows; rows = threads, roots ordered start → zones along the path),
`flagIndex(story, ctx)` (flag → sets [Flag steps with `runIn` lines, interactions] / reads [when, only, barrier, take])
and `storyGraph` (placed sequences + flag links). The timeline's layer has `timeline.mode` 'event' | 'flow' | 'map'
(`renderFlow` / `renderMap`, shared shell `mountLayer` / `afterMount` / `layerChrome`); event box → `flowToEvent`
(`timeline.flowReturn` gives the timeline ‹ Flow); panel pages close the layer (`flowToPanel`). 3b: `host.flowState(placedId)`
→ {playing, paused, runs:[{line, clock}], flags, fired} polled by `syncFlowLive` each frame. 3c: `flowAddLine(p, when)`.
Story tab → **Flags & values** (`flagsPage`; `view.flag` focuses one; `countersSection()` below it reads `Flow.counterIndex(story, puzzles, {bodyOf})` — every counter keyed `g:<name>` (whole game) or `p:<piece kind>:<piece>:<id>`, with homes / changes / reads — and `host.puzzleValues()` (each puzzle's logic record + counter numbers)); ⚑ Progress → *Where each flag is used…* →
`SideScrollSequenceEditor.openFlags()`. Nothing here is stored (zoom is in memory).

`sw.js` is the service worker. `style.css` is shared by index/play/walk-lab/asset-lab.

**Sequences and events** (`sequence-data.js`, `window.SideScrollSequences`; `sequence-editor.js`;
design `docs/SEQUENCE_SYSTEM_DESIGN.md`, steps 1–2 done). Content keys `sidescroll.story.events.v1`
(`events:[{id ev-…, name, roles:[{id r-…, name, kind 'character'|'mark'}], steps:[{type
(Seq.STEPS: move, animate, face, say, think, wait, flag, show, control, camera, screen, prompt, item,
effect, look, prop, object, wear), with (run with the
previous step), background (don't wait: the next beat starts while it runs; the run ends only when
it has finished too — `run.background` in `advanceSequenceRuns`), actor/to/target (role ids; a
Say step's actor may be `Seq.PLAYER` = the player, named by `storyPlayerName()`), …}]}]`) and `sidescroll.story.sequences.v1`
(`{templates:[{id sqt-…, name, body}], placed:[{id sq-…, name, x (anchor), template | body}]}`,
body = `{components:[{id c-…, kind 'character'|'mark'|'zone'|'object'|'barrier', name, dx (from the anchor), depth,
facing, character, animation (action slot), scale, blocks, holding? | width | asset, size, lift (m), rotate (°, + clockwise), startHidden, takeWhen?, notYet? | active?, say?}], logic:[{id l-…, when:{type
(Seq.WHEN: load, enter, action, finish, flag), zone, label, line, flag}, event, roles:{role id:
component id}, condition?, once}]}`; `Seq.bodyOf` gives a placed sequence's body). A **condition**
(a line's `condition`, a barrier's `active`) is `{flag, when 'set'|'unset'}` or, for several flags,
`{flags:[…], match 'all'|'any', when}` (`Seq.normaliseCondition` / `conditionMet` / `conditionFlags`;
unset + any = "until all are set"; editor: `conditionField`). **Barrier** components (kind `barrier`, `dx`,
`active?`, `say?`) are invisible walls: `resolveSequenceBarriers` (after `resolveWorldCharacterBlocking`) keeps
the player on their side while `active` holds and shows `say` as a thought (throttled 4 s). An **Object**
component's `takeWhen` condition and `notYet` text gate picking it up / putting it on (`seqTakeRefusal`,
checked in `openInspect` and `collectTarget`). Animations in
events and components are **action slots**: each character plays its own animation for the slot.
The game's runtime (`sidescroll.js`: `updateWorldCharacters`, `drawWorldCharacters`,
`resolveWorldCharacterBlocking`, `updateStoryTriggers` → `seqFireLine` / `advanceSequenceRuns` /
`seqStartStep`) draws sequence characters with the player's drawing code (`drawLocalMeshCharacter`
and `drawRigPartWebGL` take a `body`), keeps the player out of blocking ones, fires lines outside
edit mode (and in ▶ Play), runs events as beats, and `storyControlLocked()` pauses the player while
a Control step holds it (released when the event ends). Camera steps set `seqCamera` (a shot
eases from the current view: deltas dx/dy/dz/dt added to the view in `render`, height following
the ground under the target via `legacyPathGroundYAt`); Screen steps drive `.sidescroll-seq-fade` /
`.sidescroll-seq-bars` (a Camera step with 0 s is a cut; the editor's **Frame it** calls
`host.frameShot` → `seqFrameShot`: a held shot plus a gesture overlay, values back through
`onChange`, released on Done / Cancel; shot `distance` −20…30 m, negative = closer, so a shot can pass the path); `seqReleaseRun` lets go of camera, fade and bars when the owning event ends (a shot with `keep`
stays until a Camera *back* step). A *Wait for Action* step (`prompt`) parks its run until Action
is pressed (`seqPromptRun` / `answerSeqPrompt`; works while control is taken); logic `leave` lines
fire when the player's body leaves a zone. Progress `sidescroll.player.story-progress.v2`
(`Seq.loadProgress/saveProgress`: flags, `fired["sq:l"]`, `components["sq:c"]` {x, depth, facing,
animation, hidden, asset}). **Objects** (kind `object`, role kind `object`): any asset drawn by
`drawSeqObjects` (after `drawSeqDroppedProps`; billboard at game height × size, floor line from
`groundLine`, `seqObjectBox` for hit-tests and the editor outline; hidden ones faint while editing);
the **Object** step (`{actor, action 'show'|'hide'|'swap', asset}`) sets progress `hidden` / `asset`. The editor (the **Story** tab) talks to the game through `window.SideScrollSequenceHost` (pick-lists use
its `openPicker`, the asset browser's right-hand window); taps arrive as `sidescroll:story-tap`; the scope id is `'story'`. Zones the player already stands
in fire only once she has left them. The 8–9 Nov world characters / marks / triggers are retired.
**Narration** (21 Dec; `narration.js` = `window.SideScrollNarration`, play only, after asset-library.js; `tools/test_narration.js`, `tools/test_narration_game.js`): event step `narrate` `{clip, volume 0–1, take, text}`; `clip` = `{kind:'indexeddb', id, name, seconds}` (a blob in the artwork database, put by `importFile` via `AssetLibrary.putArt`, so Project Backup carries it; `project-restore.js` accepts the audio mimes) or, once published, `{kind:'bundled', file:'narration-<hash>.<ext>'}` (`publish-lab.js` adds the blob to `assetArt`; `bake_project.py` `narration_steps` / `publish_narration` / `tidy_narration` write it to `assets/` and rewrite the step). No storage key of its own. `createPlayer({context, load, duck})` plays through `SideScrollAudio.context()` and ducks music with `SideScrollAudio.setDuck`; the position is always `now − t0` on the story clock (`seqStepTime`), so Pause, seek and Skip need nothing special: `sync(now, paused)` each frame (in `updateStoryTriggers`) restarts on drift > 0.3 s and stops while paused. A due, loaded clip while the context isn't `running` (iPhone suspended / interrupted) calls `deps.resume` (`SideScrollAudio.unlock`) once a second; `waitingForSound()` (blocked ≥ 1.5 s) makes `syncNarrationTapHint` show "Tap the screen for sound" on the hint line, and the next touch (audio.js unlocks on any pointerdown) starts it part-way. A failed load is retried up to 4 times. `preload(clips)` (from `setSeqState`, 240 s of audio) decodes ahead so the first word isn't lost. `take` adds the run to `seqControlLocks` and releases it in `onEnd`; `stopNarration` is called from `seqEndRun`, `seqStopSequence`, `seqFinishRunNow`, `resetStoryProgress` and the editor preview. The editor's *Listen* uses a separate preview player on its own clock. Next: a clip library (rename / remove), waveform, per-character voices.
**Timed events** (`event.timed`): steps carry `at` (seconds from the event's start) instead of
`with` / `background`; the game's `advanceTimedRun` keeps a clock per run and starts each step
when it reaches `at` (`seqStepOrder`); a *Wait for Action* step stops the clock (`run.pauseFrom`)
until answered; the run ends when every step has finished. Untimed events (older saves) still run
beat by beat, but the editor converts every event on load (`timeAll` / `makeTimed`, keeping each
step's start; saved with the next Save). **Story editor:** an event is made on its **⤢ Timeline**
(`openTimeline(step?)` / `renderTimeline`, a full-screen layer on `document.body`, z 1005, hidden
while a pick-list is open); the event page shows only a summary in time order (`summaryRow`, tap →
the timeline on that step). Rows are by subject (`timelineRows`: one per character role, Player,
Camera, Screen, Look, Game; `rowKeyOf(step)` decides a step's row, nothing about rows is stored;
overlapping steps get extra lines). Tap an empty spot on a row → that row's `ADD` choices at that
time (`createStep`); drag ⋮⋮ or press-and-hold to move (snap 0.1 s, magnet to other steps' edges;
to another row only where `canMoveTo` allows — a line changes speaker, a character step changes
character — `putOnRow`); drag the right edge (`resizable` / `setLength`) to set a length; instant
steps (`isInstant`) are diamonds; tap → side sheet (`stepEditor`, Duplicate / Remove / Done);
pinch / ctrl + wheel zoom (`zoomTimeline`); ↶ ↷ (`history`, snapshots of the whole Story draft;
typing within 1 s is one step), + Add, + Character, Discard, Save. **Docked with the game:** sizes
`timeline.size` 'bar' | 'half' | 'full' (▁ ▄ █, or the top-edge handle: `bindHandle`) and
`timeline.aside` (‹ / swipe left on the handle → `.sidescroll-tl-rail`, a copy of the editor panel's
collapsed rail placed over the panel's box; tap or swipe right to expand), kept in
sessionStorage `sidescroll.story.timeline-view` (with `focus` and `opacity`). Body class `sidescroll-tl-open`
hides the editor drawer only: the TEST bar stays (z 1012; Full starts 64 px down, below it);
`sidescroll-tl-shown` (open and not collapsed) is what hides the touch controls in timeline focus.
**Focus** (🎮 / ✎, `timeline.focus`): on the timeline, the touch controls are hidden under it; on
the game (`.focus-game`, body `sidescroll-tl-focus-game`) the timeline lets taps through (only its
top line, handle and side sheet stay live), the controls sit above it, and a playing Bar is
raised above them. ▶ gives the game the focus and ■ hands it back (`focusBeforePlay`). **◐**
cycles `--tl-alpha` (100 / 75 / 50 / 25 %). The timeline only overlays the game: the game view
never changes size.
Bar shows a strip of the whole event (`.sidescroll-tl-mini`: a line per row, tap = edit) instead of
rows; at Bar / Half the side sheet is fixed at the right over the game.
**Story clock** (`storyNow()` in sidescroll.js): wall time, but `setStoryPaused(on)` freezes it
(`storyPausedAt`; resuming shifts it by the pause, `storyClockShift`) and seeking moves it. Walks,
animation phases, effects, the sequence camera, speech (`storySpeechUntil` / `updateStorySpeech`)
and looks (`lookState.t0` in story ms) all read it, so they pause and seek with it; while paused
the player can't move (`storyControlLocked`), Action is ignored and the follow camera holds.
Think bubbles (puzzle thoughts, a timer) and CSS fades still run on wall time. **Animation
blending:** `storyBlendedPose` (in `drawStoryCharacter`) eases a sequence character from the pose
it was last drawn in to its new animation over `STORY_BLEND` (0.3 s of story time) via the rig's
`interpolatePose`; `seqSeekEvent` clears `storyBlends`. Any new
sequence timing must use `storyNow()`. TEST bar **❚❚ Pause / ▶ Resume** (`#sidescroll-test-pause`,
while playing); editor play stopping, ↺ Restart and leaving edit mode unpause.
**Transport, shared by the TEST bar and the timeline:** `host.transport(eventId)` → `{playing
(editor play), paused, clock (seconds into the open event's run, or null), prompt}`; the timeline
polls it every frame (`syncTransport`), so its playhead, clock and ▶ / ❚❚ follow the event however
it started (▶ here, TEST bar ▶ Play / ↺ Restart and walking into the zone, …), and focus follows
the game (`followFocus`: playing → 🎮, paused or stopped → back). **▶** (`togglePlay`) resumes a paused
run, or plays from the playhead (or the start) via `seekTo`; **❚❚** → `host.setPaused`; **⏮**
(`toStart`) → seek 0, paused. **Scrubbing:** drag or tap the ruler or the playhead itself (Half / Full) or the Bar's strip
(`bindStripScrub`; a tap on a step's line still opens it) → `scrubTo` → `host.seekEvent(eventId,
placedId, t)` = `seqSeekEvent` (stop every sequence, reset the one whose line runs the event, turn on
editor play if off, player on the line's zone, fire the line paused, then advance the story clock
in 1/30 s ticks of the sequence updates until the event's clock (`seqEventClock`) reaches *t*,
answering Wait for Action on the way; fades and bars land without their transitions); scrubbing
lands paused and resumes if it was playing. **Edits replay to the playhead:** `preview()` calls
`replayAtPlayhead` (paused or playing as before). `host.playEvent` = seek 0 then resume;
`host.stopEvent` remains. **📷 Frame it** pauses and pushes the timeline aside, restoring it on Done.
Next: a sequence-level node graph.
**Free view** (3 Dec, TEST bar `#sidescroll-free-view`): `freeView {on, homeX, homeFacing, dy, dz}`, `setFreeView(on)` /
`freeViewActive()` (editing, not ▶ Play, not puzzle testing). The view's x still moves the hidden player (`freeViewMoveX`, so
streaming, culling, wrap and Follow Player keep working); `dy` / `dz` are added to the eye / target in `render` and in
`cameraRayFromClient` (picking matches); `drawRigCharacter` is skipped; fog near / far are shifted by `fogDistanceShift()` (`fogNearNow` / `fogFarNow`: the Camera Node's `cameraNodeCurrentOffset.z` plus the free view's `dz`, so moving the eye back moves the fog back too; sequence shots are not included).
Gestures: a 'pan'-kind editor drag pans by `freeViewPixelsPerMetre()`; a second finger during a pan → `freePinch` (zoom by
finger spread, pan by the midpoint; no tap or selection); wheel zooms. Off (🎥, ▶ Play, leaving the editor) → `placePlayerAt(homeX)`.
**Scene undo** (4 Dec): outside an edit session (`activeEditorSession()` null, not puzzle testing) `recordObjectEdit` (the
saving part is now `recordSceneObjectEdit`) feeds `sceneUndoRecord`: per object `SCENE_UNDO_FIELDS` before (noted by `selectObject` →
`sceneUndoNote`, and after each record) / after, edits within 350 ms merged into one step; `undoSceneEdit` / `redoSceneEdit` write the
fields back and save through `recordObjectEdit`; the drawer's Undo / Redo use it when no session is open. Session only. A new object
field that an edit can change belongs in `SCENE_UNDO_FIELDS`. `deleteSelected` ignores a tap within `DELETE_AFTER_SELECT_MS` of a new selection.
**Editor TEST bar** (`#sidescroll-test-bar`, every scope): ▶ Play sets `editorPlayTest` — the game
runs inside edit mode (`setEditorPlayTest`; body class `sidescroll-edit-playing` shows the game
controls). Gameplay code tests `editLocked()` (= editing and not playing) where Play must work;
`editMode` alone still means "the editor is open". New test controls belong in this bar.
**⚑ Progress** (TEST bar, `renderProgressWindow`, palette mode `'progress'`): puzzles and placed
sequences by x with Go / Complete / Reset, flag chips, Complete all / Reset all. Puzzles:
`progressCompletePuzzle` applies the **Solved State** (`sidescroll.puzzle-groups.solved.v1`, keyed
like starts: `tpl:<group>` for instances, set by *Set Solved State*), marks solved, adds the reward;
`progressResetPuzzle` reverses it. Sequences: `seqCompleteSequence` runs each line's steps instantly
(moves land), `seqResetSequence` undoes its components, fired lines, flags, and items (given items
carry inventory source `seq:<id>`; the **Item** step's takes are recorded in progress `taken`).
**Skip** (`seqSkip`, button `#sidescroll-seq-skip` made by `seqSkipButton`, top centre, z 1011): shown
by `syncSeqSkip` (in `advanceSequenceRuns`) while `seqCanSkip()` — not `editLocked()`, not paused, and a
run holds control (`seqControlLocks`); held for `SEQ_SKIP_HOLD_MS` (or Escape) → `seqFinishRunNow` on
each such run: its characters' walks land, its effects end (`seqEffectEndsHidden`; effects carry `run`),
its remaining steps go through **`seqApplyStepInstant`** (the one place a step's lasting result is
defined — also used by `seqCompleteSequence` and recovery; with `run.instant` a Look is set without a
blend and a dropped prop doesn't fall), fade / bars / camera cut back (a kept shot lands), then
`seqEndRun(run, true)` (quiet: the skip fires its *finish* lines itself and skips those runs too).
A Control *take* records progress `running["sq:l"]`; `seqEndRun` / `seqStopSequence` / preview clear it
(`seqForgetRunning`). On the first unlocked `updateStoryTriggers`, `seqFinishInterrupted` applies the
end state of any line still `running` (the game closed mid-event) and feeds them to the *finish* lines.

**Logic core** (6 Dec, `docs/LOGIC_SYSTEM_PLAN.md` stage 1): `logic-core.js` (`window.SideScrollLogic`, pure, loaded before
`sequence-data.js` on play and world-lab) is the shared vocabulary of puzzles and sequences — `flagName`, `normaliseCondition` /
`conditionFlags` / `conditionMet` / `conditionText`, `TRIGGERS` (`triggersFor(piece)`; `Seq.WHEN` = `triggersFor('sequence')`), `ACTIONS`
(= `PuzzleLogic.ACTIONS`; `step` = the matching event step), `MECH_TO`, `actionParts`. Seq / PuzzleLogic re-export them under their old
names. New triggers, conditions and actions are defined there first, with a case in `tools/test_logic.js` (run it after any change to
logic-core / sequence-data / puzzle-logic; the publish Action runs it too). **Stage 2a (6 Dec):** `TRIGGERS[id].labels[piece]` (`triggersFor`),
`cleanWhen(raw, piece, refs)` (areas = a sequence's zones (`zone`) / a puzzle's spots (`spot`); `use` {object?, label}; `flag` {flag, value false =
cleared}), `whenParts` / `whenMissing`; `ACTIONS[id].pieces` (`actionsFor`), `cleanAction(raw, piece)`, `actionMissing`, `actionStep` (a sequence
line's action as an event step, objects as role `do:<component id>`). Sequence lines may have `do: [actions]` (`event` may be null): the game's
`seqLineEvent(l)` puts their steps first (timed at 0; untimed as background beats) and `seqBound` reads `do:` roles, so every path that used
`seqEvents.get(l.event)` now uses `seqLineEvent`. Puzzle rules: any puzzle trigger, `once: false` = every time (`when.spots` always present);
runtime `checkPuzzleRules(instance, spotsToo)` each frame (session state `puzzleLogicLive`: started, spots stood in, flags seen, filled-before),
`firePuzzleRuleChain` (rules waiting on *After*), `puzzleActionTrigger()` (Action in a spot / at an object), reached through `storyActionTrigger`.
`PuzzleLogic.normalise` turns mechanism Tap / Flag behaviours into rules (`pr-<behaviour id>t|o|c`) and keeps their speeds as a Rules behaviour.
**Stage 2b (7 Dec): one editor, one graph.** `logic-editor-kit.js` (`window.SideScrollLogicKit`, play only, after editor-help) is the line
editor both the Story tab's line page (`lineEditor`) and a puzzle rule page (`rulePage` / `ruleContext`) are built from: `lineForm(ctx, extra)` =
`whenField`, `onlyField`, `doField`, then `extra` (a line's event and placeholders), `runsField`; ctx = {piece, line, editing, set(fn, label) — the
editor's own save: the Story draft + `change()`, or the puzzle's `edit()` — areas, addArea, objects, lines, flags(), items, mechs, chooseAsset,
assetName; optional condition / writeCondition}; `conditionField` (also barriers / objects in the Story tab), `flagInput`, `sentenceNodes`,
`flowArrows` (shared graph arrows). ⓘ ids `line.when|only|do|event|runs`. Sentences: `SideScrollLogic.lineParts(line, piece, names, extra)`
(`ruleSentence` and the Story `lineSentence` wrap it). Graph: `SideScrollStoryFlow.puzzleGraph(record, names)` (ids s: / r: / m: / f: / solved /
t:) laid out by `layout` like a sequence's flow; `PL.graph` is gone. New line fields go in the kit, never in one editor.
**Stage 3 (8 Dec): values.** logic-core `VALUES` / `valuesFor(piece)` (value refs `{type 'counter'|'item'|'mech'|'spot', <type>: id}`;
`cleanValue`, `valueParts`, `OPS` (gte lte eq ne gt lt), `compareOp`); a condition may add `compare: [{value, op, n}]` and `playing` (character id),
read through `conditionMet(c, flags, ctx {read(value), playing})` — every caller passes its piece's ctx (`puzzleValueCtx(instance)`,
`seqValueCtx(p)`, `seqCtxFor(id)`; barriers / takeWhen too). Triggers `value` {value, op, n} and `timer` {seconds, repeat?, line?} run in the logic
runtime on **logic time** (`logicNow()` = the story clock, so paused with it, less the time an Inspect view was open: `holdLogicTime(on)` in `openInspect` / `closeInspect`; worlds' `now` and `noteRan` use it). Action `count` {counter, op 'add'|'set', n} (puzzle `setPuzzleCounter`; sequence line-only step `count`, `Seq.LINE_STEPS`) and mech
`to 'set'` {n %}. Counters: sequence component kind `counter` {start, scope 'piece'|'game'} (value in progress `components["sq:c"].value`), puzzle
record `counters [{id cn-…, name, start, scope}]` (value in runtime `counters`); scope game = story progress `numbers[flagName(name)]` (puzzle Reset
restores from `rules.numbers`, sequence Reset deletes the ones its lines change). Mechanism control `follow` {value, from, to} sets `mechTargets`
each frame. Kit: `numberField` (± for negatives), `valueChoices` / `valueSelect` / `compareRow`; ctx adds `counters`, `characters`.
**Stage 4a (8 Dec): areas** — a sequence's zones and a puzzle's spots are both *areas* in the editors (data keeps `zone` / `spot`;
`Seq.COMPONENT_KINDS.zone` = 'Area'). Values `spot` {spot} (how many things) and `weight` {weight} (kg) take either kind of id; runtime
`looseThings()` (carryable / stackable blocks not carried, scene and puzzle, plus `collectedState.dropped`; cached once a frame), `areaContents(box,
playerIn, accept)`, `puzzleAreaContents(instance, record, spotId)` and, in `seqValueCtx`, a zone's span across the whole path. The maths is `logic-areas.js` (`window.SideScrollLogicAreas`, pure, play only, after logic-runtime.js): `box` (= `puzzleSpotWorld`), `accepts`, `fill` (= `puzzleSpotFill`, blocks given as `areaBlock(obj)` records), `contents`, `countResult`. Weights: `assetWeightKg`
(asset layout `weight`, default 10) and `playerWeightKg` (`SideScrollCharacters.weight(id)` / `setWeight`, registry `characters[id].weight`, default 50).
**Stage 5a (8 Dec): the logic runtime** — `logic-runtime.js` (`window.SideScrollLogicRuntime`, pure, play only, after puzzle-logic.js) runs
every piece's lines: `newState()` (per piece: started, startedAt, inside, latched, timers, ran, filledWas), `step(lines, state, world, {spots,
finished})` (start + load lines, enter / leave, flag / value latches, timers, spots filled, *After* chains), `fire` (an Action press, with its
chain), `ready`, `actionLine`, `noteInside`, `noteRan`. sidescroll.js is only the **world** adapter: `puzzleWorld(instance, record)` (spots via
`playerInPuzzleSpot`, objects via `playerAtPuzzleObject`, `filled`, `run` = `firePuzzleRule` → 'done') with state `puzzleLive(id)`, and
`seqWorld(p, body)` (zones, `run` = `seqFireLine` → 'running'; ended runs come back through `opts.finished`) with state `seqLogicState(p.id)`
(map `seqLogic`; a sequence's Reset deletes its entry). `seqLineReady` = `LogicRuntime.ready`. New trigger kinds are handled in the runtime,
tested in `tools/test_logic.js` against its fake world. **Breaking up sidescroll.js** (plan §9): new systems get their own file, never
sidescroll.js.
**Puzzle logic: spots and rules** (30 Nov, `docs/PUZZLE_LOGIC_PLAN.md`; `puzzle-logic.js` = `window.SideScrollPuzzleLogic`, pure:
`normalise`, `ruleSentence`, `stackBase`; `puzzle-logic-editor.js` = the list in `#sidescroll-puzzle-rules` (Logic tab, rendered from
`renderPuzzleLogicWorkspace`, throttled) and the
⤢ Graph layer `.pzl-graph` (sizes bar / half / full, sessionStorage `sidescroll.puzzle.graph-view`; shrinks to bar while playing; its own rAF loop
follows `host.graphable()` and polls `host.live()`, writing classes only on change)). Data: one record `{id 'logic-puzzle-rules', type 'puzzle-rules',
spots, rules}` — the only record in the puzzle's `logic` array (`isPuzzleLogicType`, `normalisePuzzleLogic`);
Standalone Save also writes it into the Start State (`puzzleRulesIntoStart`), `keepPuzzleRules` keeps it when a Solved State is applied. Game
(`sidescroll.js`, after `checkPuzzleCompletion`): `puzzleSpotWorld`, `puzzleSpotFill` (floor spots: a block inside the box at the bottom of its
stack; stacked: on the block filling `on`), Snap in `dropTargetForCarried` (`puzzleSpotSnapTarget`), `updatePuzzleRules` (each frame; only
`puzzleRulesDirty` instances — marked by `recordPuzzleObjectState`, `completePickup`, `applyPuzzleSnapshot` — plus a 0.5 s re-check; not while
`editLocked()` unless `puzzleTestMode`), `firePuzzleRule` (think / flag / hide / swap / give / solve; progress `rules {fired, flags}` in the
puzzle's runtime state; `clearPuzzleRulesProgress` in `applyPuzzleSnapshot` restores flags), `completePuzzleRules` (⚑ Progress → Complete),
`drawPuzzleSpotsGuide` (Logic tab or graph open), spot Move by tap (`puzzleSpotTap`, the tap's crossing of the path).
**Puzzle barriers** (8 Dec): the record's `barriers: [{id br-…, name, dx, active?, say?}]` (`PL.normalise`); `barriersNear(x)` gives every
sequence and puzzle barrier near x as {key, x, say, on()} to `resolveSequenceBarriers`; editor `barrierPage` / `addBarrier` (view.page 'barrier',
`host.placeByTap` / `selectSpot` reused), overlay `drawPuzzleBarriersGuide`, graph node kind `barrier` (`b:<id>`).
**Mechanisms** (2 Dec; general since 6 Dec): the record's `mechanisms: [{id mc-…, name, parts:[{object, start 'placed'|'moved', move?,
parent? (rides on another part: `mechLinkParents` → `obj.mech.chain`, `mechStepsOf`, `mechTotalAngle`)}], controls:[{id ct-…, kind
'hold'|'tap'|'flag'|'rules', at 'object'|'puzzle', object?, open, back, close, slot, label, condition?}]}]` (an older `driver` = controls[0]:
`mechControls`); rule action `{type 'mech', mech, to}` → `setMechanismTarget` (progress `mechTargets`, speeds from `mechTargetBy`); flag
behaviours act on change (`mechFlagWas`); a Hold's let-go is the last Hold used (`mechLastHold`); `nearestWinch` returns {instance, mech,
control, obj}. Pad modes PIVOT / CLOSED / OPEN (`mechPadPart`, `movePadMode`, live in the record, one Undo per drag; host `selectPart`). (`puzzle-logic.js` `cleanMechanism` / `cleanControl`,
`mechanismSummary`, graph kind `mech` in column 0); editor page `mechPage` (Try it → `host.previewMechanism`). How a part moves is its asset's
**Asset Lab → Moves** (`sidescroll.asset-mechanisms.v3[name] = {type:'moves', kind 'turn'|'slide', hingeU, hingeV, angle °, slideX, slideY m}`;
`effectiveMoves` / `drawMovesPreview` in asset-lab.js; game `assetMotion`) — the fallback since 5 Dec: a part's own `move` ({kind 'turn', px, py
(pivot, m from its base centre as placed, `mechPartOrigin`), from, to (°, + clockwise)} | {kind 'slide', fromX, fromY, toX, toY}) wins
(`setPartMotion(obj, t, part)`, `obj.mech.px/py`). Set up on the mechanism page (`moveEditor`; host `selectMech`, `pivotByTap` → `mechPivotTap`,
handled in the canvas tap before spots), drawn by `drawMechanismGuide` (pivot, CLOSED / OPEN outlines); the page previews at the Try it value. Game: `updatePuzzleMechanisms(dt, now)` (after `updatePuzzleRules`)
moves each value (winding: `windState`, else falls by `back`), keeps it in the puzzle's progress `mechanisms {id: value}` (saved at most once a
second; Reset clears it in `clearPuzzleRulesProgress`) and sets each part's transient `obj.mech` {angle, hingeU, hingeV, dx, dy} via `setPartMotion`
— never its x / y, so nothing moved is saved; while `editLocked()` parts show as placed (or the editor's preview). `mechMovePoint` applies it in
`drawObject` (origin + rotation) and `collisionWorldShapePoints` (so collision follows). **Winding:** `actionHeld` (Action button pointer down /
E key down), `nearestWinch()` (puzzle winch object in reach, same height), `performAction` → `startWinding`; ACTION label HOLD TO WIND / WINDING;
`windState` blocks walking and Jump; **locks** (rule action mech `to 'lock'|'unlock'`, progress `mechLocks`, `mechanismLocked(instance, mech)`, value `locked`): a locked mechanism keeps its value and `nearestWinch` skips it; `applyWindPose` loops the driver's slot animation (biped). `host.live()` has `mechs` / `winding`. Host
`window.SideScrollPuzzleHost` (`current`, `save` = one editor transaction, `live`, `placeByTap`, `pick`, …; `puzzleLogicInstance()` = the open
puzzle, also in ▶ Play, or the one under test). ⓘ ids `pzl.*`.

**Stage 6a (10 Dec): pieces for the old puzzles.** Trigger `sockets` (puzzle: `puzzleSocketsAllFilled`, `world.socketsFilled`);
action `place` {item, dx?} → `ensurePuzzleCompletionReward(instance, x, given)` (the puzzle's progress `reward` gets `byRule`;
`completionRewardFor` reads it first; one item at a time); `swap` {…, state}. Mechanism part move `{kind 'path', x0, y0, x1, y1, x2,
y2, x3, y3 (m from the marker / above the floor at the marker, `pathMoveFloorY`), spin (°), speeds [3]}`: `mechanism-paths.js`
(`window.SideScrollMechPaths`, pure, play only) → `setPathMotion` (eases on from where the part stands; stops a push; turns a
handcart's wheels). Editor: Curve, *Set … by tap* (`host.pointByTap(ref, which, done)`, `pointTapping`, `partPoint`),
`drawMechPathGuide`; kit swap *Look* (`ctx.assetStates` → `host.assetStates`), place fields. Pushable things count in areas
(`puzzleSpotBlocks`, `looseThings`); pushing marks the puzzle's rules dirty; a part moved by a mechanism isn't pushable.

**Stage 6b (10 Dec): the old coded puzzle systems are gone.** Saved logic arrays may still hold `entry-exit`,
`socket-completion`, `completion-reward` and `cart-path` records (start states, templates, built-in content, old exports):
`normalisePuzzleLogic` → `convertLegacyPuzzleLogic` → `puzzle-legacy.js` (`window.SideScrollPuzzleLegacy.convert(records, {bounds,
floorY, cartPath, cartObject})`, pure, play only, after puzzle-logic.js) turns them into rules with fixed ids (`sp-legexit`,
`pr-legexit`, `pr-legsock`, `pr-legrewd`, `sp-legcart`, `mc-legcart`, `pr-legcart`, `pr-legland`) on every load; a puzzle already
solved gets them marked fired. The old cart path is read only for that (`legacyCartPathFor`: `puzzleCartPathDraft` raw /
runtime `cartPathDraft` / start `cartPath`); new snapshots don't write `cartPath`. Trigger `solved` (puzzle; `world.solved()`).
`completionRewardFor` reads only the puzzle's progress `reward`. **Riding (stage 5):** `updatePuzzleMechanisms` notes the
player's feet on `standingOnObject` as placed (`mechRideStart`: `SideScrollMechPaths.unmoveSteps` of `mechStepsOf`, origin
`mechRideOrigin`) and, if that part moved, carries her to the same point (`mechRideApply`: `camera.x` through
`resolveObstacleMove`, `previousCameraX` shifted so she doesn't walk, `jumpOffset` for height). `mechMovePoint` = `moveSteps`. The counterweight plank asset still draws (and its old
bridge socket stays suppressed) but has no physics; `obj.counterweightVisualAngle` is only a handcart wheel's turn.

**Taking turns (10 Dec, stage 7):** `character-swap.js` (`window.SideScrollSwap.create(api)`, play only, before sidescroll.js) —
event step `companion` {actor, action 'join'|'leave'} (a character row) → `characterTurns().join/leave(key)`; story progress
`swap {companion 'sq:c', home (character id), playing}` (kept by `Seq.loadProgress` / `saveProgress`); a swap exchanges places and
characters: the player `applyCharacterVariant(id, false, false)` + `placePlayerAt`, the component's progress `character` override
(`seqComponentPlace().character`, drawn by `updateWorldCharacters`, named by the character). Button `#sidescroll-turns` (`update`
each frame after `updateWorldCharacters`, writes only on change; `canSwap`: playing, not locked / jumping / climbing / carrying /
pushing). Swapping while winding keeps that mechanism held (`standInHold`, no falling back) until swapping back.
`seqResetSequence` → `reset(prefix)`. Areas' weight adds standing sequence characters (`standingCharactersKg`, `characterWeightKg`).

**Front ground** (14 Dec; `front-ground.js` = `window.SideScrollFrontGround`, play only, before sidescroll.js): terrain
sections field `front` {section: {piece, lift, shift}} (old `halves` read as one piece) puts a 3D object in place of the section's
path strip and near band (`spans` / `open`), back edge 3.5 m behind the walking line, scaled evenly to 10 m across, model origin = walking level,
path undulation levelled (`levelWeight`), procedural scenery in front hidden (`hides`). Panel `#sidescroll-front-ground`
(built by the module); ⓘ `terrain.front`. Tests in `tools/test_shapes3d.js`. 3D objects may be 0.02 m high.

**Terrain detail** (3 Dec): `terrainSectionDetail` (Map section → `{steps 2|4|5|10, offsets[steps−1] m, layers {path, near,
farA, farB}}`, `cleanTerrainDetail`), saved as `detail` in `sidescroll.terrain-sections.v1` and in the terrain editor snapshot.
Section **edges** are shared points: `terrainDetailEdges` (boundary i = between sections i and i + 1 → offset m), saved as
`detailEdges`; an edge counts for a layer when either neighbouring sculpted section shapes that layer (or neither is sculpted).
`terrainDetailOffsetAt(x, layer)` (monotone cubic through each section's knots — left edge, sub-steps, right edge —
`terrainDetailKnots` (cached in `terrainDetailKnotCache`, cleared on every change), slopes from the neighbouring section's
knots at the ends, so it is smooth across section lines) is added in
`terrainLayerElevationAt` / `terrainPathElevationAt`, so meshes, collision and footing follow. Panel *Detail · Sculpt this
section* (`syncTerrainDetailUi` from `updateTerrainSectionUi`, profile canvas `drawTerrainDetailCanvas`, drag = one
`beginEditorTransaction` / `commitEditorTransaction`; `setTerrainSectionDetail` keeps terrain-bound objects' footing;
`resampleTerrainDetail` when the steps change). **Flat ground** (18 Dec, `terrainFlatGround`, terrain key field `flatGround` only when on, Depth layers → *Flat ground*, `setTerrainFlatGround` re-anchors terrain-bound objects): `terrainLayerElevationAt` gives every layer the Path's height, `pathProfileHeight` = `PATH_TOP_RISE` at any depth, the path strip has no sloped edges, ground bands are lifted to just under it (`FLAT_BAND_LIFT`) and the render-only layer offsets are 0 (`visualLayerOffset`). Off = unchanged. **Flat effects:** `SHADERS[s].flat` (`water`, `Effects.isFlat`) — `drawObject`
draws such a copy with `flatPlaneMesh()` (width sx × depth sy, at its y), not standing up.

**World Lab sequences and player start:** the SEQUENCES track (`renderSequences`,
`renderSequenceSelection`) draws each placed sequence over its components' extent and moves its
anchor by drag or Anchor X, saving `sidescroll.story.sequences.v1` straight away (`saveSequenceX`,
which also shifts this device's story-progress component positions by the same amount; Undo
restores anchors). **Player start** (`sidescroll.world.player-start.v1`, content, World area:
`{x, facing}`; World Lab's START flag) is where the game begins when the device has no saved
position (`restorePlayerPosition`, player mode); the editor opens there too (`editorOpenStart`)
unless World Lab sent a `worldX`.

**Box volumes** (`trigger-volume.js`, `window.SideScrollVolume`, pure, `tools/test_trigger_volume.js`; `volume-controls.js` = the panel's *Box volume* tick + Width / Height / Depth / Turn sliders, mounted for the Thought, Camera and Fade panels): a Thought / Camera / Fade node may carry `obj.volume {box:true, w, h, d, yaw°}` (`clean`; carried by `pointLightField` like `fadeNode`, undo field `volume`). No `volume` = the radius exactly as before (circle across + depth, no height test). A box stands on the node's floor level (`objectFloorWorldY`), is turned by `yaw`, and counts her feet (`character.y`) from 0.3 m below its floor to `h` above. `inside` / `score` (0 middle … 1 edge, Camera's nearest-wins and Thought's order) / `corners` / `draw`; `drawNodeVolume` in sidescroll.js draws it in the editor overlay. A new trigger node reuses these, never its own radius maths.
**Player Start node** (`player-start.js`; `playerStart.off` = switched off for the editor only: `placedPlayerStart(true)` returns 'off' and `editorOpenStart` uses `sidescroll.editor.position.v1`, saved by `saveEditorPosition` — the game ignores `off`;, `window.SideScrollPlayerStart`, pure, `tools/test_player_start.js`; built-in `player-start`, WORLD OBJECTS → PLAYER START, an editor node): `obj.playerStart {facing, line?, cam?}` (`clean`; carried by `pointLightField`, undo field `playerStart`) beside the object's x / z (layer depth) / floor. `pick(objects)` = the last placed live node, `position(node, pathZ)` = a saved-position record (`{x, facing, z?, line?, cam?}`). sidescroll.js `placedPlayerStart()` feeds `restorePlayerPosition` (no saved position: node, else World Lab's `sidescroll.world.player-start.v1`) and `editorOpenStart` (x only); `moveStartHere()` (TEST bar `#sidescroll-test-start`, panel `#sidescroll-player-start-editor`) makes / moves the node to the player (x, `character.z`, floor, `walkLines.saved()`), `goToStart()`. `position(node, pathZ, rise)` also carries `y` (the node's floor above the ground there, only when upstairs): `settleStartHeight` / `applyStartHeight` stand her on the floor at that height (`walkableSupportAt` with a finite ceiling; retried each frame for 120 frames until found, since the 3D pieces may not be ready at start-up). Layers only restore where walking lines exist (`walkLines.restore`).
**Fade node** (`fade-node.js`, `window.SideScrollFadeNode`, pure, `tools/test_fade_node.js`; built-in `fade-node`, WORLD OBJECTS → FADE, an editor node like Light / Camera): each placed copy keeps `obj.fadeNode` `{target (object id string), radius m, min, max, easeIn s, easeOut s}` (`clean`; carried by `pointLightField`, so every save / copy / group path keeps it). `create({nodes, playerX, playerZ, active})` → `update(dt)` each frame (sidescroll.js, after the walking-lines update; only while `!editLocked() && !introLocked`, so tune with ▶ Play) and `alphaFor(id)`, which `drawObject` multiplies into the object's opacity (also 3D objects). Distance = across + depth from the node; lowest alpha wins. Panel `#sidescroll-fade-node-editor` (`syncFadeNodeEditor`, `fadePicking`: the next tapped non-node object in `selectObject` is bound; test hook `window.SideScrollFadeAlpha(id)`). World-level objects only for now.
**Looks** (`looks.js`, `window.SideScrollLooks`, key `sidescroll.looks.v1`, World area):
`{looks:[{id look-…, name, fog:{enabled, color, near, far, amount, curve}, post:{brightness,
contrast, saturation, tintColor, tintAmount}, light:{color, strength}}]}`. The saved Fog / Post /
Light settings are the **base look** (`baseFog` / `basePost` / `baseLight`); `fogSettings` /
`postSettings` / `lightSettings` are the live values the renderer reads. **Global light** (Menu →
**Light**, key `sidescroll.render.light.v1`, `DEFAULT_LIGHT` white × 1, strength 0–1.5, `points` 0–2 =
scale for every point light, applied in `collectPointLights`, blended with looks): the scene
shader's `uLight` (= `lightRgb`, colour × strength, refreshed by `syncLightRgb`) multiplies every
object's colour before fog (`tex.rgb * uTint * uLight`), uploaded next to `uFogColor` at each draw
setup; `saveLightSettings` writes the active look or the base. **Point lights:** the built-in **Light** node
(`light-node`, editor library → WORLD OBJECTS, an editor node like Thought / Camera Nodes:
`isEditorNodeObject`, hidden in play in `drawObject`). Each placed copy keeps its own
`obj.pointLight` `{color, strength 0–3, radius 0.5–20 m, flicker 0–1, flickerSpeed}` (`cleanPointLight`;
carried by `pointLightField(src)` on every save / copy / puzzle / World Group path beside the camera-node
fields; it also carries every copy's own turn `rotate` (degrees, + clockwise, about the floor point, only when not 0;
`objectTurnDeg` / `objectTurnRad`, added to the visual angle in `drawObject`, collision and climb paths; scene overrides store it
too; Transform's TURN row and the transform pad), a Camera Node's `cameraNodeSeconds` (transition time, 0.2–10 s, stored only when not 2 s;
`cameraNodeSecondsOf`, the tween duration in `updateCameraNodeOffset`, leaving uses the last node's) and `cameraNodeOnce` (One shot: `spentCameraNodes` in `cameraNodeTargetForPlayer`,
session-only like Thought nodes) — a new path that copies node fields must carry it too). Selecting one opens the Light panel
(`#sidescroll-light-node-editor`, `syncLightNodeEditor`, called from `syncCameraNodeEditor`; inputs live,
`change` = `recordObjectEdit`); the editor overlay draws its reach circle. Older lights made in Asset Lab
(effect entries with `SHADERS.light`, `Effects.isLight`, `lightAssets`) still light the scene; Asset Lab
no longer offers *New light*.
`collectPointLights` (each frame, after `renderEffectTextures`) takes the 8 lights nearest the camera
(position = the marker's centre, flicker applied) and `uploadPointLights` sets `uPointPos[8]` (xyz +
radius) / `uPointCol[8]` / `uPointCount` once per frame after `gl.useProgram(program)`; the shader adds
`colour × (1 − d/r)²` (world distance via `vWorld`) to `uLight`. `liveLook()` is the live {fog, post,
light}; looks saved before light have none (`cleanLight` → white 1). `setWorldLook(id|null, seconds)` blends the live values (`updateWorldLook` in `render`);
while a look is active `saveFogSettings` / `savePostSettings` write into that look
(`saveLiveLookEdit`), else into base. Menu → Looks (`syncLookUi`). Event step `look` (`{look,
seconds}`) sets it and records `progress.look {id, by}` (applied on load in player mode;
cleared by Reset story / that sequence's reset). New look parameters: add them to looks.js
`clean…`, `copyFog` / `copyPost`, `writeLiveLook` and the blend in `updateWorldLook`.

**Environment list and search** (`renderEnvironmentSelectionTools`): the Select Filter (chips
from `environmentSelectionCategories`; items may carry their own `selectionKey`, e.g. Thought /
Camera Nodes) limits scene taps and the list; `environmentSearchQuery` matches label, asset name,
group and thought text, and also lists puzzle contents (`puzzleSearchEntries`: live copies, else
the Start State); `openPuzzleObject` moves the player there (puzzles stream by player x), opens
the puzzle's edit session and selects the object (node settings open).

**Near-side rows** (`near-rows.js`, `window.SideScrollNearRows`, loaded by play and
world-lab): a biome profile's optional `nearRows` (`{enabled, rows:[3 × {on, depth,
depthJitter, scale, scaleJitter, spacing, spacingJitter, textures}]}` in
`sidescroll.biomes.v1`). The game builds row items (`nearrow-<profile>-<row>-<n>`,
seeded per profile and row) in `buildNearRows()`; `proceduralBiomeVisibleAt` shows a
profile's rows where its rows are on and the old scattered near side (`nearClassic`)
elsewhere. Edited in the game editor (Environment → Near-side rows, live rebuild, own
Save/Revert). World Lab's `normaliseBiomeState` must keep `nearRows`.

## Rules (carried over from Design Lab → Project Workflow)
1. **Phone-first.** No package manager, bundler or desktop-only toolchain unless
   the user agrees. Every change must work by merging to `main`.
2. **Protect local authoring data.** Players' and the user's work lives in
   `localStorage` and IndexedDB on the device. Never require clearing site data;
   prefer migrations and fix-forward. Saved data references art by **bare
   filename** (e.g. `quadruped-deform-atlas-v2.png`, or its old name
   `fox-deform-atlas-v2.png`, checked in `character-game-runtime.js`), so renaming/moving art needs a path resolver,
   not a find-and-replace.
3. **Design Lab merge rule.** On load, Design Lab only adds *missing IDs* from
   `design-doc.json`; it never overwrites an existing ID. To get new design
   content to an existing user, add a new entry with a new stable ID. A full
   rewrite bumps the document's `schemaVersion` (now 2, rewritten 28 Nov 2026):
   the device's older copy is then replaced and kept in `sidescroll-design-doc-previous`,
   and Publish Lab / `bake_project.py` won't publish an older-layout copy. Entries use
   status `DECIDED`/`IDEA`/`OPEN` and `implementation` `YES`/`PARTLY`/`NOT YET`/''
   ("in the game?"); write each idea once, in plain words. The document is game
   design only: engine and workflow notes belong in `docs/`.
4. **Service worker / caching.** `sw.js` has one cache name (`CACHE`). **Do not
   change it for normal releases**: a new name deletes every cached file on
   players' devices and forces a full (~70 MB) re-download, which is what made the
   first launch after the `assets/` move take minutes. HTML/JS/CSS/JSON are
   network-first, so code updates arrive without it. **Images/audio are
   cache-first by exact URL**, so changed art needs a new version in
   `asset-paths.js` (see below). Don't add parallel cache strategies.
5. **Small blast radius.** Smallest safe change; identify data ownership before
   adding a system; never duplicate authoritative state between labs and runtime.
6. **Ownership model.** Asset = what an object is. Puzzle = how objects/rules
   combine (puzzle-owned elements are relative to the puzzle marker). World
   Element = where content sits in the journey. Section = runtime/streaming chunk.
7. **Persistence changes** must update `docs/SIDESCROLL_EXPORT_COVERAGE.md` and
   the Project Backup export/restore in the same change, and every new storage key
   needs a line in `storage-catalogue.json`.
8. **Durable architecture/UX rules** go in `docs/SIDESCROLL_ENGINE_UX_BIBLE.md`.

## Testing
- Serve locally: `python3 -m http.server 8765` in the repo root, then drive pages
  with Playwright (pre-installed). Check for 404s and page errors on every page
  you touched; `serviceWorkers:'block'` avoids stale caches.
- **Projects:** `node tools/test_projects.js` (see **Projects**).
- **Woodland unchanged:** `node tools/test_woodland.js` (≈ 3½ min; `--pages index,play` for fewer, `--baseline <ref>` or
  `--baseline-dir DIR`, default `origin/main`) loads every page with no `?project=` from this checkout and from the baseline,
  on a fresh device and on one holding Woodland data (time frozen, `Math.random` seeded), and compares every
  localStorage / sessionStorage key and value and every IndexedDB record byte for byte; also new 404s / page errors and
  any project storage written with no project chosen. Run it on every change; it also runs on every pull request
  (`.github/workflows/woodland-check.yml`). A new page goes in its `PAGES` list.
- Headless Chromium is **not** iPhone acceptance. Always tell the user exactly
  what to check on the device, and add it to `TASKS.md` → Needs iPhone testing.

## Gotchas
- `sidescroll.js` is ~26.6k lines and `style.css` ~16.6k; grep, don't read whole. It is being taken apart one area at a time
  (`docs/LOGIC_SYSTEM_PLAN.md` §9): **a new system gets its own file, never `sidescroll.js`.**
- `biped-rig.js` line 79 is an 821 KB base64 image — never print it.
- Rigs: any rig with a `RIG_DESIGNER` (joints, bones, groups) and rest-rig functions
  works in the Rig Designer, Parts, Skin and game mesh drawing. The Biped
  (`biped-rig.js`) measures its bone lengths, spine directions, pelvis X and elbow/knee
  bend sides from a rest rig (`restLengths`) while its animation channels still drive
  it (so `geometry(restPose(rig),rig)` lands on the rig's joints); `restPose(restRig)` stands it on its rest
  rig and its geometry also reports joints by rig name (`kneeNear`, …). Every biped
  keeps its own rest rig in its setup (original bipeds in `sidescroll.animlab.setup.v1`);
  the game reads it via `bipedRestRig()`. Bipeds have no original parts meshes, so a
  biped's Mesh is built from Atlas meshes only.
- Skin weights refer to a rig's bones by their **position** in `RIG_DESIGNER.boneLinks`,
  so new bones are only ever appended at the end (biped hands, then Lower/Upper Back, then
  Sole/Toes; bone 0 stays the pelvis-to-chest *Whole Back* and the ankle-to-toe *Whole Foot*
  bones stay for older skins, which keep the bones their saved shape describes). A binding's `bones`
  list (Skin → *Bones this part follows*) wins over its `group`; a jointGroup may list
  its `bones` explicitly. `blend` (metres) shares points near joint lines. `pin`
  ({bone, strength, fade, curve}; Skin → *Pin to body*) adds a body bone's influence to
  points by their place along the part's own bone chain from its root joint (hip/shoulder):
  `strength` there, fading over `fade` of the chain (`curve` −1 gentle … 1 sharp; older
  pins have a radius `reach`, read along the chain), applied after the mode's weights
  (`applyPin` in `anim-lab-assembly-skin.js`) and baked into `weights` — the game reads
  only `weights`. walk-lab's skin binding cleaner must keep each new binding field.
- Character Lab draws posed meshes with WebGL (`gpuDrawMeshes` in `anim-lab-assembly-skin.js`,
  one offscreen canvas composited per frame); the clipped-triangle Canvas path
  (`rasterTriangles`) is the fallback and Display → GPU mesh off. Safari is very
  slow at the Canvas path, so keep heavy per-triangle Canvas work out of playback.
- A character's drawing method (Parts / Mesh) is its Parts assembly's `enabled` flag.
  `anim-lab-mesh.js`'s old Skin Prototype is retired; the file only still builds the
  original parts' mesh (`window.AnimLabLegacyAtlas`) that Mesh drawing uses.
- PLAY on the splash screen loads the game into the splash page using the script
  list in `play.html` (`home.js`), so a script added to `play.html` is picked up
  automatically.
- About the first 10,000 lines of `style.css` are leftover styles from older
  GameHub games (clock, sums, laser, racer…); cleanup is a planned task.
- Script/CSS `?v=` numbers in the HTML pages are still hand-maintained and
  inconsistent (art versions are centralised in `asset-paths.js`).
- Per-frame code (`render`, `updateActionUI`, `syncHandButton`, `syncQuickBar`…) must write to the page only when a
  value changes (`setStatusText`, compare before setting `textContent` / `hidden` / classes): a write every frame
  restyles the page each frame, and `editor-layout.js` watches `hidden` in the toolbar, so a same-value write there
  re-measures the page every frame.
- Text is UK English (colour, behaviour, centre).
- Nothing is named after a character except display names (agreed design). The
  original characters' IDs are `char-1` (Hero 1), `char-2` (Hero 2), `char-3` (Fox);
  rig families are `biped` / `quadruped`. Code that means "the original quadruped"
  finds it by rig (`isOriginalQuadruped`, `ORIGINAL_QUADRUPED_ID`), never by ID.
  Older saved data (`original` / `alternate` / `fox`, families `human` / `fox`,
  `fox-authoring-baseline-…`) is migrated by `saved-data-migrations.js` (see
  **Saved-data migrations**). Globals: `SideScrollQuadrupedRig`, `GameHubWalkRig`
  (biped), `SideScrollQuadrupedBaseline`, `AnimLabQuadrupedStarter`.

## Docs index (`docs/`)
- `content/` — **game content catalogue**: one page per puzzle (`puzzles/P…`) and sequence (`sequences/S…`), `MECHANICS.md` (every mechanic, built / old / planned, where used) and the index table in `content/README.md`. Update the page and tables whenever a puzzle or sequence is added or changed (new pages from `content/TEMPLATE.md`).
- `SIDESCROLL_ENGINE_UX_BIBLE.md` — architecture and UX rules (authoritative).
- `3D_MODEL_GUIDE.md` — for modellers: part names, pose, sizes and export settings for `.glb` body parts.
- `CHARACTER_3D_OPTION.md` — **being tried (12 Dec)**: 3D bodies from shapes on the 2D rig, flat lighting first, an engine feature for every project; §10 is what is built.
- `WARDROBE_PLAN.md` — **agreed (22 Dec), stages 1–2 built**: clothes for 3D characters: data, the dressing screen, *Open dressing* in the story, *is wearing* conditions.
- `CHARACTER_SYSTEM_DESIGN.md` — **agreed target** for characters: templates (instance / unique copy), actions, abilities, action paths. Read before any Character Lab work.
- `STORY_EDITOR_UX_PLAN.md` — staged plan (27 Nov) for the Story editor: 1 tidy page + ⓘ Info, 2 restructure, 3 the **sequence flow view** (design there), 4 Asset Lab interactions, 5 flags overview, 6 story map — all built.
- `PROJECTS_PLAN.md` — **agreed (11 Dec), stages 0–4 built**: several projects on one engine (Woodland untouched as `main`, new projects in IndexedDB), per-project publishing and style; its 3D stage is now `CHARACTER_3D_OPTION.md`. See **Projects** above.
- `LOGIC_SYSTEM_PLAN.md` — **agreed (6 Dec), stage 1 built**: one logic system for puzzles and sequences (pieces, components, values, *When → only if → do* lines, one action catalogue, `logic-core.js` / `logic-runtime.js`, stages 1–7). Read before adding any trigger, action or puzzle mechanic.
- `PUZZLE_LOGIC_PLAN.md` — puzzle logic (30 Nov, stages 1–2 built): spots, rules, list and graph; next triggers / actions, then rebuilding the old puzzles.
- `ITEMS_PLAN.md` — items (28 Nov, built): bag and hand, the Items panel, Use with, Combine, Ask for an item; the cart as rules.
- `SEQUENCE_SYSTEM_DESIGN.md` — **agreed target** (10 Nov) for story and world behaviour: sequences placed like puzzles (components + logic of *When → run event*), a game-wide events library with roles. The 8–9 Nov world characters / marks / triggers model is retired.
- `SIDESCROLL_CHARACTER_AUTHORING.md` — Character Lab / rig / skin / animation system.
- `SIDESCROLL_EXPORT_COVERAGE.md` — what is persisted and exported, per lab.
- `ART_ASSET_PIPELINE.md`, `SETTLEMENT_TEXTURE_PROCESSING_WORKFLOW.md` — art processing checklists.
- `CONCEPT_ART_BRIEF.md` — brief for concept-art generation sessions.
- `ART_GEN_PROMPT.md` — the short style prompt to paste into an image generator for new game assets (with reference images).
- `TEXTURE_COMPRESSION_PLAN.md` — parked plan: texture streaming, then KTX2 / Basis compressed textures.
- `SETTLEMENT_STAGE1_SOURCE_AUDIT.md`, `TEXEL_AUDIT.md` — past art audits.
