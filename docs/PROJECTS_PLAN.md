# Projects, a second style, and 3D characters — plan (11 Dec 2026, for discussion)

**Status: agreed 11 Dec (§5); stages 0–4 built (11 Dec). Next: stage 5.**

The aim: be able to start a **new project** — a variant of SideScroll in a different style, with its own art, world,
puzzles, sequences and characters — on the same engine and tools, and switch between projects, **without any risk to
the woodland project** (everything made so far). Alongside it, a separate track: **3D characters** with a **toon shader
and outline**, borrowing from Dance Monkey's engine, tried out in the new project first.

---

## 1. What a project is

Everything SideScroll makes is already separate from the engine:

| Part | Where it lives today |
|---|---|
| Authored content (world, scene, puzzles, sequences, events, characters, animations, looks, interactions…) | `localStorage` keys `sidescroll.*` scoped *content* / *migration* in `storage-catalogue.json` (82 of 124 keys) |
| Play progress (position, story progress, collected, inventory…) | `localStorage` keys scoped *progress* |
| Imported artwork (character atlases, imported assets) | IndexedDB (the Character Lab image store and the asset library's store) |
| Built-in (published) content | `project-defaults-data.js` (1.3 MB) |
| Published art and audio | `assets/` (179 files, 144 MB) |
| Editor and device settings | keys scoped *local* / *transient*, sessionStorage |

So **a project = its own copy of the content, progress, artwork, built-in content and published art**, all running on
one shared engine (the `.js` / `.html` / `.css` files). An engine improvement made for one project reaches all of them;
nothing made *in* one project touches another.

**The woodland project stays exactly where it is.** It becomes the project called *Woodland* (id `main`) without any
of its keys, databases, files or URLs changing. Every other project is kept *beside* it under its own names. That is
the main safety rule of this plan: no migration of existing data, ever, to make projects work.

---

## 2. The space problem (why new projects can't simply use localStorage)

On the iPhone a website gets about **5 MB of localStorage in total**, shared by everything on the site (stored as
UTF-16, so 2 bytes per character). The woodland content alone is about 1.2 million characters (≈ 2.3 MB if a device
held all of it; today a device only holds the keys it has changed, plus the built-in file fills the rest in). A
second project in localStorage could run the woodland project out of space — exactly the kind of compromise to avoid.

**IndexedDB** has far more room (hundreds of MB on iPhone, and it already holds the artwork). So:

- **Woodland** keeps using localStorage, unchanged.
- **New projects keep their content in IndexedDB.** The engine reads localStorage synchronously all over the place
  (`sidescroll.js` alone has ~140 calls), so a new project's keys are loaded from IndexedDB into memory **before the
  game's scripts start**, then served from memory and written back to IndexedDB in the background (debounced, and
  straight away when the page is hidden). The code keeps calling `localStorage.getItem` / `setItem` as it does now; the
  existing layer in `project-defaults.js` that already sits in front of localStorage decides where each key really
  lives. The splash screen already loads the game's scripts itself (`home.js`), so waiting for IndexedDB first is a
  small change there and in each lab page's start-up.

---

## 3. Stages

Each stage is one or more PRs, merged and tested on the iPhone before the next. Stages 0–4 give working projects with
nothing visibly different in Woodland; stage 5 onwards is the new style.

### Stage 0 — Safety net first
- Take a **Project Backup** of Woodland on the phone and keep it somewhere safe (Files / iCloud) before stage 1 merges.
- A headless check added to the test tools: load every page in Woodland and confirm **no key, database or file name
  changes** and no storage is written that wasn't before. *Built:* `tools/test_woodland.js` compares every key, value and
  IndexedDB record byte for byte against `origin/main`. It runs on **every pull request** (`woodland-check.yml`) rather than
  in the publish Action: engine changes arrive by pull request, while a publish changes the built-in content on purpose.

### Stage 1 — The project list and the switch
- A small registry, `sidescroll.projects.v1` (localStorage, a few hundred bytes): `{current, projects:[{id, name,
  created, style?}]}`. Woodland is always there as `main` and can't be deleted.
- **Start screen → Projects**: the list, with **New project**, **Open**, **Rename**, **Duplicate**, **Delete**
  (Delete always offers a backup first). The open project's name shows on the start screen and as a small badge on every
  lab and editor, so it's always clear which project you're in.
- How the current project is chosen: a `?project=<id>` on the URL wins (so lab links and the Home button carry it),
  else the registry's `current`. Opening a project from the list sets `current`.
- New project starts from: **empty**, **a copy of Woodland's built-in content** (to restyle), or **a copy of a project
  backup file**. *(§5 decided: empty only, for now.)*
- *Built (11 Dec):* `projects.js` (first script on every page: the list, `id`, `url()`, the badge, and `hold()`, which puts the
  rest of a project's page into an inert `<template>` until its storage is ready) and `project-picker.js` (Menu → Projects).
  The address alone chooses the project: **no `?project=` is always Woodland** (the plan's remembered `current` was dropped,
  so opening the installed app is always today's game). The badge shows only in projects other than Woodland.

### Stage 2 — Storage that keeps projects apart
- New file `project-store.js` (loads first on every page, before `project-defaults.js`):
  - Which keys belong to a project: everything scoped content / migration / progress in the catalogue. Device and
    editor settings (*local*, *transient*) can stay shared or be per project — a choice to make (§5).
  - For `main`: does nothing (today's behaviour exactly).
  - For any other project: an in-memory map filled from IndexedDB database `sidescroll-project-<id>` before start-up;
    `getItem` / `setItem` / `removeItem` for project keys go to the map (and its write-back), everything else to
    localStorage as now.
  - The three files that walk every key (`asset-library.js` *usedIn*, `lab-data.js`, `world-lab.js`) see only the
    open project's keys.
  - sessionStorage keys get the project id added for non-main projects (they're only remembered selections and views).
- Built-in content for a project is that project's own published file (stage 4); a project with none published simply
  has no built-in fallback.
- *Built (11 Dec):* `project-store.js`, written into a project's pages by `projects.js` before it holds the rest, so
  Woodland's pages never load it. The artwork database per project (stage 3) came with it, since a project must not be
  openable while its artwork would still land in Woodland's database; so did Project Backup per project. Making a project
  (§5.2): `setUp(id, {character})` from Woodland's start screen — a plain white `sidescroll.terrain-surfaces.v1` surface
  (`plain: true`), a biome with no scattered assets, the chosen library biped exported with `character-packages.js` and
  written in as-is (same id), its picture copied into the project's artwork database, the originals hidden and the copy
  given the Default player role.

### Stage 3 — Artwork per project
- The two artwork databases (Character Lab's image store and the asset library's) get a project suffix for non-main
  projects. The five places that open them go through one helper, so the name is decided in one place.
- Project Backup / Restore work on the open project only, and the backup file records which project it came from
  (restoring into a different project asks first).
- *Built (11 Dec):* the databases and backups with stage 2; then `project-style.js` / `sidescroll.project-style.v1`
  (`woodlandArt: false` in a new project) hides Woodland's built-in art from the libraries (editor library and prop
  pickers, Asset Lab, Character Lab props and scene objects) — the first of stage 5's style settings, so the engine reads
  data, not the project id. Still offered in a new project: Woodland's built-in terrain surfaces and biomes (World Lab /
  terrain editor). Also **Copy** a project (stage 1's Duplicate).

### Stage 4 — Publishing per project
- Published content goes to `projects/<id>/defaults-data.js` and published art to `projects/<id>/assets/`; Woodland
  keeps `project-defaults-data.js` and `assets/` exactly as now.
- `asset-paths.js` looks in the open project's `assets/` first and then the shared `assets/`, so a new project can use
  any woodland art it likes without copying it, and add its own.
- Publish Lab puts the project id in the package; `tools/bake_project.py` and the *Publish uploaded package* Action
  write into that project's folder.
- The service worker needs no new cache name: code stays network-first and new art is cached by its own URL.
- *Built (11 Dec):* files made in a project carry `project {id, name}`; the bake tool picks the folder from it (one project
  per run), writes `defaults-data.js` with `project` and `assets` (its published file names) and versions it in
  `projects/published.json`, which `project-store.js` reads before the page starts so the project's file replaces Woodland's
  `project-defaults-data.js`. `asset-paths.js` sends exactly the listed files to `projects/<id>/assets/` (no guessing, no
  404s); the rest stay shared. A project's Design Lab document isn't published yet.

### Stage 5 — Project style settings
Here the variant becomes *different*. A project gets a **style** record (`sidescroll.project-style.v1`, content, so
it's per project and publishes with it), and engine features read that, **never the project id**:

- **Renderer look:** today's painted billboards, or **toon** (flat / banded light, outlines on 3D things, optional
  outline post-pass on the whole scene), plus the existing Fog / Post / Light / Looks, which are already per project
  once stage 2 is in.
- **Characters allowed:** dropped (12 Dec) — 3D characters, if built, are a character kind every project can use (`docs/CHARACTER_3D_OPTION.md`).
- **UI skin:** fonts and colours of the game's buttons and panels (so the variant doesn't look like woodland
  wearing a costume).
- Anything not set falls back to today's behaviour, so Woodland — with no style record — is unchanged.

### Stage 6 — Move a project between devices
- **Export project** writes one file (content + artwork, like a Project Backup, with the project's name and style);
  **Import project** adds it as a new project. Useful on its own, and the base for sharing a project.

### Stage 7 — 3D characters (separate track; can start after stage 2, tested only in the new project)
> **12 Dec: superseded by `docs/CHARACTER_3D_OPTION.md`** (parked option: flat lighting first instead of toon, textured
> shapes as body parts, an engine-wide character kind rather than a project feature). Kept below as background.

Dance Monkey (`olifj1/DanceMonkey-`) already has, in small separate files: maths (`engine/math.js`), procedural shapes
(lathe, capsule with two radii, ellipsoid, open cone, rounded box, disc — `engine/shapes.js`), a 3D biped rig with
world matrices and pose blending (`engine/rig.js`), soft toon shading with lights and shadow maps
(`engine/renderer.js`), and an avatar built from shapes on the rig with an avatar editor.

1. **Bring the pieces over** as their own files (never into `sidescroll.js`): shapes, the 3D rig, and a character
   renderer that draws into SideScroll's existing WebGL scene — same camera, same depth buffer (so scenery in front
   still covers the character), same fog and point lights.
2. **Toon shading and outline:** banded light (two or three tones from a ramp, colour per part) and an **inverted-hull
   outline** (each part drawn again slightly fattened, back faces only, in a dark line colour; width set in metres so
   it stays even as the camera moves). Cheap enough for the iPhone.
3. **A new character kind, `3d`,** in the character registry beside Mesh / Parts. Character Lab gets a **Shapes**
   stage for it (like Dance Monkey's avatar editor: add a part, pick a shape, size, colour, which bone it follows),
   saved in the character's library entry so packages, publishing and backups carry it.
4. **Animation:** SideScroll's biped clips are side-on angles. They map well onto a 3D rig for a side-scroller
   (most of it is bending in the side plane), so the first version **converts the existing biped clips** onto the 3D
   rig: every existing animation and action slot works at once. Turning the 3D character to face left / right becomes
   a real turn instead of a mirror. Animating the 3D rig directly (and Dance Monkey's capture) can come later.
5. **Everything else that touches the player** — holding props, wearing, effects, the swap, sequences — works through
   the same hooks as today's characters; each gets a check that it draws the 3D kind.

**On style:** a character made entirely of simple shapes — a big round head, simple body, stick-like limbs, flat
colours, rosy cheeks, bold dark outline — is exactly what this approach does well. It would be an **original**
design (not a copy of an existing character from a show or book); stage 7 would start with one made-up test character
to prove the look.

---

## 4. Risks and how the plan answers them

| Risk | Answer |
|---|---|
| Woodland data damaged or moved | Woodland's keys, databases, files and URLs never change (§1); stage 0's check guards it on every publish |
| Storage running out on the phone | New projects live in IndexedDB, not localStorage (§2) |
| Editing the wrong project | Project badge on every page; the URL carries the project; Delete always offers a backup |
| Start-up slower in a new project | Reading one IndexedDB database at start-up is fast (tens of ms for a few MB) |
| An engine change for the variant changes Woodland | Features are switched by the project's style record, never by project id; no style record = today's behaviour |
| 3D characters slow on the iPhone | Low-poly shapes, one draw per part, outline by the cheap inverted hull; measured on the phone before going further |
| `sidescroll.js` growing again | Every new system is its own file (the existing rule) |

---

## 5. Decisions (agreed 11 Dec)

1. **The variant is a different game.** Stage 5 (style settings) matters, but it comes after projects work.
2. **A new project starts empty**, with the same engine and tools but no art: the same flat terrain with a default
   white texture, no puzzles, sequences or world layout, and **a copy of one existing biped character** (with its art)
   so there is something to walk around with. That copy is the project's Default player.
3. **Art:** a new project has none of Woodland's art in its libraries. Stage 4's fallback to shared `assets/` stays
   for engine files (UI, default textures) only; whether a project may also borrow Woodland art is left until later.
4. **Editor settings** (dock size, recent colours, last tabs): shared across projects (simplest).
5. **Characters between projects:** character packages (export / import) are enough for now.
6. **A separate app:** maybe later, by forking the repo; not planned.
7. **Order:** projects first (stages 0–4), as a series of PRs merged in order. The 3D toon character comes after.
   Projects are worth having anyway: a clean engine that can hold test projects, not one tied to Woodland.

**Unchanged rule:** Woodland's keys, databases, files and URLs never change. Opening the app with no project chosen is
exactly today's game.
