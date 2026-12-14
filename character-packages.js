/* SideScroll character packages.
 * One file per character, or one file with every character, holding everything
 * needed to:
 *   - Replace: restore a character exactly as it was when exported (rollback,
 *     or update with a newer version). Stored as the raw saved pieces ("slices").
 *   - Add as copy: start a new character from it, with its own ID ("copy").
 * Imported artwork (PNG pixels in IndexedDB) travels inside the file. Art that
 * ships with the game is referenced, not copied.
 * Built-in characters (the original characters) and library characters use the same
 * format. the two original bipeds share one animation set and collider in storage, so
 * each original biped's package carries those shared pieces.
 */
(() => {
  'use strict';
  const PACKAGE_SCHEMA = 'sidescroll.character-package.v1';
  const COLLECTION_SCHEMA = 'sidescroll.character-collection.v1';
  const OLD_CHARACTER_SCHEMA = 'animlab.character-handoff.v1';
  const KEY = Object.freeze({
    library: 'sidescroll.animlab.character-library.v1',
    atlas: 'sidescroll.animlab.atlas-docs.v1',
    setup: 'sidescroll.animlab.setup.v1',
    sparse: 'sidescroll.animlab.sparse.clips.v1',
    staticRef: 'sidescroll.animlab.static-reference.v1',
    motionRef: 'sidescroll.animlab.reference.settings.v1',
    registry: 'sidescroll.characters.registry.v1',
    rigTemplates: 'sidescroll.rig-templates.v1',
    clips: 'sidescroll.animlab.character-clips.v1',
    animTemplates: 'sidescroll.animation-templates.v1',
    slots: 'sidescroll.action-slots.v1'
  });
  // Project-wide keys other characters may rely on (templates, action slots):
  // a package carries the entries a character uses; imports only add missing ones.
  const SHARED_KEYS = Object.freeze({
    [KEY.rigTemplates]: { field: 'templates', id: /^rig-[a-z0-9-]{3,60}$/ },
    [KEY.animTemplates]: { field: 'templates', id: /^anim-[a-z0-9-]{3,60}$/ },
    [KEY.slots]: { field: 'slots', id: /^slot-[a-z0-9-]{3,60}$/ }
  });
  const EMPTY = Object.freeze({
    [KEY.library]: () => ({ schema: 'animlab.character-library.v1', entries: [] }),
    [KEY.atlas]: () => ({ schema: 'animlab.atlas-map.v1', characters: {} }),
    [KEY.setup]: () => ({}),
    [KEY.sparse]: () => ({ schema: 'animlab.sparse.v1', sampleCount: 16, families: {} }),
    [KEY.staticRef]: () => ({ schema: 'animlab.static-reference.v1', contexts: {} }),
    [KEY.motionRef]: () => ({ schema: 'animlab.reference.settings.v1', contexts: {} }),
    [KEY.registry]: () => ({ schema: 'sidescroll.character-registry.v1', characters: {} }),
    [KEY.rigTemplates]: () => ({ schema: 'sidescroll.rig-templates.v1', templates: {}, order: [] }),
    [KEY.clips]: () => ({ schema: 'sidescroll.character-clips.v1', characters: {} }),
    [KEY.animTemplates]: () => ({ schema: 'sidescroll.animation-templates.v1', templates: {}, order: [] }),
    [KEY.slots]: () => ({ schema: 'sidescroll.action-slots.v1', slots: {}, order: [] })
  });
  const BUILT_IN = Object.freeze({
    'char-1': { name: 'Hero 1', family: 'biped' },
    'char-2': { name: 'Hero 2', family: 'biped' },
    'char-3': { name: 'Fox', family: 'quadruped' }
  });
  // Whole storage keys owned by a built-in rig family.
  const FAMILY_KEYS = Object.freeze({
    biped: ['gamehub.walklab.anim.v6', 'gamehub.walklab.anim.v5', 'gamehub.walklab.anim.v4', 'sidescroll.walklab.collider.v1'],
    quadruped: ['sidescroll.animlab.quadruped.clips.v1', 'sidescroll.quadruped.rig.v3', 'sidescroll.quadruped.rig.v2', 'sidescroll.quadruped.rig.baseline-id',
      'sidescroll.quadruped.collider.v1', 'sidescroll.quadruped.collider.baseline-id']
  });
  const USER_ID = /^user-[a-z0-9-]{5,40}$/;
  const IMAGE_ID = /^image-[a-z0-9-]{4,60}$/;
  const MAX_LIBRARY = 24;
  const DB_NAME = window.SideScrollProjectStore?.artDbName?.() || 'sidescroll-animlab-art-v1'; // a project's own (project-store.js)
  const DB_STORE = 'atlas-images';

  const clone = value => value === undefined ? undefined : JSON.parse(JSON.stringify(value));
  const has = (obj, key) => !!obj && Object.prototype.hasOwnProperty.call(obj, key);
  const isBuiltIn = id => has(BUILT_IN, id);
  const newId = prefix => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

  // Where saved data is read from: this device (its own copies, else the
  // built-in published content), or — for the Publish Lab — the published
  // content only (withReader).
  const deviceRead = key => localStorage.getItem(key);
  const publishedRead = key => window.SIDESCROLL_PROJECT_DEFAULTS?.storage?.[key] ?? null;
  let readRaw = deviceRead;
  function withReader(read, work) {
    const previous = readRaw;
    readRaw = read;
    try { return work(); } finally { readRaw = previous; }
  }
  function readJSON(key) {
    try { return JSON.parse(readRaw(key) || 'null'); } catch (_) { return null; }
  }
  function libraryEntries() {
    const lib = readJSON(KEY.library);
    return Array.isArray(lib?.entries) ? lib.entries : [];
  }

  // ---- IndexedDB artwork --------------------------------------------------
  function openDB() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(DB_STORE)) request.result.createObjectStore(DB_STORE);
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || Error('Image database unavailable'));
    });
  }
  async function withStore(mode, work) {
    const db = await openDB();
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(DB_STORE, mode);
        const request = work(tx.objectStore(DB_STORE));
        tx.oncomplete = () => resolve(request.result ?? null);
        tx.onerror = () => reject(tx.error || Error('Image database error'));
        tx.onabort = () => reject(tx.error || Error('Image database cancelled'));
      });
    } finally { db.close(); }
  }
  const getImage = key => withStore('readonly', store => store.get(key));
  const putImage = (key, blob) => withStore('readwrite', store => store.put(blob, key));
  const blobToDataUrl = blob => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error || Error('Artwork could not be read'));
    reader.readAsDataURL(blob);
  });
  async function dataUrlToBlob(dataUrl) {
    return (await fetch(dataUrl)).blob();
  }

  // ---- Listing --------------------------------------------------------------
  // Names, order and deletions come from the character registry when present.
  function listCharacters() {
    const registry = window.SideScrollCharacters;
    if (registry) return registry.list().map(c => ({ id: c.id, name: c.name, family: c.family, builtIn: !c.library }));
    return [
      ...Object.entries(BUILT_IN).map(([id, c]) => ({ id, name: c.name, family: c.family, builtIn: true })),
      ...libraryEntries().filter(e => USER_ID.test(e?.id)).map(e => ({ id: e.id, name: String(e.name || e.id), family: e.starter === 'quadruped' ? 'quadruped' : 'biped', builtIn: false }))
    ];
  }
  const findCharacter = id => listCharacters().find(c => c.id === id) || null;

  // ---- Export ----------------------------------------------------------------
  // A slice is one saved piece: a whole key (path null), a value inside a key
  // (path), a library entry, or every context whose name starts with a prefix.
  function sliceAt(key, path) {
    const root = readJSON(key);
    let node = root;
    for (const part of path) {
      if (!has(node, part)) return { key, path, present: false };
      node = node[part];
    }
    return { key, path, present: true, value: clone(node) };
  }
  function wholeKey(key) {
    const value = readRaw(key);
    return value === null ? { key, path: null, present: false } : { key, path: null, present: true, value };
  }
  function contextPrefix(key, prefix) {
    const contexts = readJSON(key)?.contexts || {};
    const value = {};
    for (const [name, ctx] of Object.entries(contexts)) if (name.startsWith(prefix)) value[name] = ctx;
    return { key, prefix, value: clone(value) };
  }

  function slicesFor(character) {
    const { id, family, builtIn } = character;
    const slices = [];
    if (builtIn) {
      slices.push(sliceAt(KEY.setup, [id]));
      slices.push(sliceAt(KEY.sparse, ['families', family]));
      if (family === 'quadruped') slices.push(sliceAt(KEY.sparse, ['quadrupedBaselineId']));
      slices.push(sliceAt(KEY.clips, ['characters', id]));
      for (const key of FAMILY_KEYS[family]) slices.push(wholeKey(key));
    } else {
      const entry = libraryEntries().find(e => e.id === id);
      slices.push({ key: KEY.library, entry: id, present: !!entry, value: clone(entry) });
    }
    slices.push(sliceAt(KEY.atlas, ['characters', id]));
    // A built-in character also carries its rig family's reference fallback.
    if (builtIn) slices.push(sliceAt(KEY.staticRef, ['contexts', family]));
    slices.push(sliceAt(KEY.staticRef, ['contexts', `character:${id}`]));
    slices.push(contextPrefix(KEY.motionRef, `${id}|`));
    slices.push(sliceAt(KEY.registry, ['characters', id]));
    // The rig template the character links to (or started from), when it is
    // saved on this device. Imports add it only if it is missing there.
    const templates = window.SideScrollRigTemplates;
    if (templates) {
      const setup = builtIn ? readJSON(KEY.setup)?.[id] : libraryEntries().find(e => e.id === id)?.setup;
      const link = templates.linkFor({ id, family, library: !builtIn }, setup);
      if (has(readJSON(KEY.rigTemplates)?.templates, link.id)) slices.push(sliceAt(KEY.rigTemplates, ['templates', link.id]));
    }
    // Animation templates its clips link to, when saved on this device.
    const animTemplates = window.SideScrollAnimationTemplates, savedAnim = readJSON(KEY.animTemplates)?.templates;
    if (animTemplates && savedAnim) {
      const links = builtIn ? readJSON(KEY.clips)?.characters?.[id]?.links : libraryEntries().find(e => e.id === id)?.animationLinks;
      const ids = new Set((animTemplates.SLOTS[family] || []).map(slot => animTemplates.linkFor({ id, family, library: !builtIn }, slot, links).id));
      const extras = builtIn ? readJSON(KEY.clips)?.characters?.[id]?.extraClips : libraryEntries().find(e => e.id === id)?.extraClips;
      for (const extra of Object.values(extras || {})) if (extra?.link?.id) ids.add(extra.link.id);
      for (const tid of ids) if (has(savedAnim, tid)) slices.push(sliceAt(KEY.animTemplates, ['templates', tid]));
    }
    // Custom action slots its animations are assigned to.
    const slotMap = (builtIn ? readJSON(KEY.clips)?.characters?.[id]?.slotAnimations : libraryEntries().find(e => e.id === id)?.slotAnimations) || {};
    const savedSlots = readJSON(KEY.slots)?.slots;
    for (const slot of Object.keys(slotMap)) if (SHARED_KEYS[KEY.slots].id.test(slot) && has(savedSlots, slot)) slices.push(sliceAt(KEY.slots, ['slots', slot]));
    return slices;
  }

  // Pictures on a 3D body's parts (setup.body3d, shapes3d.js) kept in IndexedDB, found anywhere in the slices.
  function body3dImageIds(slices) {
    const ids = new Set();
    const walk = (v, inBody) => {
      if (!v || typeof v !== 'object') return;
      if (inBody && v.kind === 'indexeddb' && IMAGE_ID.test(String(v.id))) ids.add(String(v.id));
      for (const [k, x] of Object.entries(v)) walk(x, inBody || k === 'body3d');
    };
    for (const s of slices) walk(typeof s.value === 'string' ? (() => { try { return JSON.parse(s.value); } catch (_) { return null; } })() : s.value, false);
    return [...ids];
  }
  async function artworkFor(slices) {
    const artwork = {};
    const atlas = slices.find(s => s.key === KEY.atlas)?.value?.atlas;
    if (atlas?.kind === 'indexeddb' && IMAGE_ID.test(String(atlas.id))) {
      const blob = await getImage(atlas.id);
      if (!blob) throw Error(`The artwork for this character is missing on this device (${atlas.name || atlas.id}).`);
      artwork[atlas.id] = { name: String(atlas.name || ''), type: blob.type || 'image/png', dataUrl: await blobToDataUrl(blob) };
    }
    for (const id of body3dImageIds(slices)) {
      const blob = await getImage(id);
      if (!blob) throw Error(`A picture or model on this character's 3D body is missing on this device (${id}).`);
      const isModel = /^image-model-/.test(id);
      // A model's Blob type is fixed so its data URL says what it is (older browsers may drop it).
      const typed = isModel && blob.type !== 'model/gltf-binary' ? new Blob([blob], { type: 'model/gltf-binary' }) : blob;
      artwork[id] = { name: isModel ? '3D model' : '3D body picture', type: typed.type || 'image/png', dataUrl: await blobToDataUrl(typed) };
    }
    return artwork;
  }

  // Files made in a project other than Woodland record it (tools/bake_project.py publishes them there).
  const projectField = () => (window.SideScrollProject && !window.SideScrollProject.isMain
    ? { project: { id: window.SideScrollProject.id, name: window.SideScrollProject.name } } : {});
  async function exportCharacter(id, copySource) {
    const character = findCharacter(id);
    if (!character) throw Error('Unknown character.');
    const slices = slicesFor(character);
    return {
      schema: PACKAGE_SCHEMA,
      app: 'SideScroll',
      exportedAt: new Date().toISOString(),
      ...projectField(),
      character: { id: character.id, name: character.name, family: character.family, builtIn: character.builtIn,
        sharedWith: character.family === 'biped' && character.builtIn ? Object.keys(BUILT_IN).filter(k => k !== id && BUILT_IN[k].family === 'biped') : [] },
      slices,
      copy: copySource ? clone(copySource(id)) : null,
      artwork: await artworkFor(slices)
    };
  }

  async function exportAll(copySource) {
    const characters = [];
    for (const c of listCharacters()) characters.push(await exportCharacter(c.id, copySource));
    return { schema: COLLECTION_SCHEMA, app: 'SideScroll', exportedAt: new Date().toISOString(), ...projectField(), characters };
  }

  // ---- Reading a file --------------------------------------------------------
  const BAD = message => { throw Error(message); };
  // Files exported before a storage key was renamed still use the old name.
  function renameOldKeys(p) {
    const renamed = window.SideScrollProjectDefaults?.renamedKeys || {};
    if (Array.isArray(p?.slices)) p.slices = p.slices.map(s => renamed[s?.key] ? { ...s, key: renamed[s.key] } : s);
    return p;
  }
  // Files exported before C2a name characters original / alternate / fox and rig
  // families human / fox. Upgrade the whole file first (saved-data-migrations.js),
  // so validation and import only ever see current names.
  const SLICE_PATHS = Object.freeze({
    [KEY.setup]: ([id]) => [M.characterId(id)],
    [KEY.atlas]: ([a, id]) => [a, M.characterId(id)],
    [KEY.registry]: ([a, id]) => [a, M.characterId(id)],
    [KEY.sparse]: path => path[0] === 'families' ? ['families', M.family(path[1])]
      : path[0] === 'foxBaselineId' ? ['quadrupedBaselineId'] : path,
    [KEY.staticRef]: ([a, name]) => [a, String(name).startsWith('character:')
      ? `character:${M.characterId(String(name).slice(10))}`
      // Older files also named a built-in character's own slot by its ID.
      : (BUILT_IN[M.characterId(name)]?.family ?? M.family(name))]
  });
  const M = window.SideScrollMigrations || { characterId: x => x, family: x => x, migrateValue: (k, v) => v, migrateRaw: (k, v) => v };
  const at = (root, path) => path.reduce((node, part) => (node && has(node, part) ? node[part] : undefined), root);
  function upgradeSlice(s) {
    if (s.entry !== undefined) return { ...s, value: s.present ? M.migrateValue(KEY.library, s.value) : s.value };
    if (s.prefix !== undefined) {
      const id = s.prefix.slice(0, -1);
      return { ...s, prefix: `${M.characterId(id)}|`,
        value: M.migrateValue(KEY.motionRef, { contexts: s.value || {} }).contexts };
    }
    if (s.path === null) return { ...s, value: s.present ? M.migrateRaw(s.key, s.value) : s.value };
    if (!Array.isArray(s.path) || !SLICE_PATHS[s.key]) return s;
    const path = SLICE_PATHS[s.key](s.path);
    if (!s.present) return { ...s, path };
    const doc = {};
    let node = doc;
    s.path.forEach((part, i) => { node = node[part] = i === s.path.length - 1 ? clone(s.value) : {}; });
    return { ...s, path, value: at(M.migrateValue(s.key, doc), path) };
  }
  function upgradePackage(p) {
    const c = p.character || {};
    p.character = { ...c, id: M.characterId(c.id), family: M.family(c.family),
      sharedWith: Array.isArray(c.sharedWith) ? c.sharedWith.map(M.characterId) : c.sharedWith };
    if (Array.isArray(p.slices)) p.slices = p.slices.map(upgradeSlice);
    if (p.copy) p.copy = M.migrateValue(KEY.library, p.copy);
    return p;
  }
  function validatePackage(p) {
    if (p?.schema !== PACKAGE_SCHEMA) BAD('Not a SideScroll character file.');
    renameOldKeys(p);
    upgradePackage(p);
    const c = p.character || {};
    const builtIn = isBuiltIn(c.id);
    if (!builtIn && !USER_ID.test(String(c.id))) BAD('Character file has an invalid character ID.');
    const family = builtIn ? BUILT_IN[c.id].family : (c.family === 'quadruped' ? 'quadruped' : 'biped');
    const allowedPaths = new Set([
      JSON.stringify([KEY.atlas, 'characters', c.id]),
      JSON.stringify([KEY.staticRef, 'contexts', c.id]),
      JSON.stringify([KEY.staticRef, 'contexts', `character:${c.id}`]),
      JSON.stringify([KEY.registry, 'characters', c.id])
    ]);
    if (builtIn) {
      allowedPaths.add(JSON.stringify([KEY.setup, c.id]));
      allowedPaths.add(JSON.stringify([KEY.sparse, 'families', family]));
      allowedPaths.add(JSON.stringify([KEY.staticRef, 'contexts', family]));
      allowedPaths.add(JSON.stringify([KEY.clips, 'characters', c.id]));
      if (family === 'quadruped') allowedPaths.add(JSON.stringify([KEY.sparse, 'quadrupedBaselineId']));
    }
    for (const s of Array.isArray(p.slices) ? p.slices : BAD('Character file has no saved data.')) {
      if (s.entry !== undefined) {
        if (builtIn || s.key !== KEY.library || s.entry !== c.id) BAD('Character file contains data for another character.');
        if (s.present && (s.value?.id !== c.id || !s.value?.name)) BAD('Character file entry is damaged.');
      } else if (s.prefix !== undefined) {
        if (s.key !== KEY.motionRef || s.prefix !== `${c.id}|`) BAD('Character file contains data for another character.');
        if (Object.keys(s.value || {}).some(name => !name.startsWith(s.prefix))) BAD('Character file contains data for another character.');
      } else if (s.path === null) {
        if (!builtIn || !FAMILY_KEYS[family].includes(s.key)) BAD('Character file contains data it is not allowed to change.');
        if (s.present && typeof s.value !== 'string') BAD('Character file data is damaged.');
      } else if (SHARED_KEYS[s.key]) {
        const shared = SHARED_KEYS[s.key];
        if (!Array.isArray(s.path) || s.path.length !== 2 || s.path[0] !== shared.field || !shared.id.test(String(s.path[1])))
          BAD('Character file contains a damaged template or action slot.');
      } else if (!Array.isArray(s.path) || !allowedPaths.has(JSON.stringify([s.key, ...s.path]))) {
        BAD('Character file contains data for another character.');
      }
    }
    for (const [key, art] of Object.entries(p.artwork || {})) {
      // Pictures are PNG; a 3D body's made models (models3d.js, ids image-model-…) are .glb.
      const ok = /^image-model-/.test(key) ? /^data:model\/gltf-binary;base64,/.test(String(art?.dataUrl)) : /^data:image\/png;base64,/.test(String(art?.dataUrl));
      if (!IMAGE_ID.test(key) || !ok) BAD('Character file artwork is damaged.');
    }
    return { pkg: p, id: c.id, name: String(c.name || c.id), family, builtIn, replaceable: true,
      sharedWith: Array.isArray(c.sharedWith) ? c.sharedWith.filter(isBuiltIn) : [] };
  }
  // Files exported before character packages existed: custom characters only,
  // no artwork. They can only be added as a copy.
  function fromOldCharacterFile(doc) {
    const entry = M.migrateValue(KEY.library, doc.character || {});
    if (!entry.name || !entry.setup || !entry.sparseClips) BAD('This older character file is incomplete.');
    return { pkg: { copy: { name: entry.name, starter: entry.starter, setup: entry.setup, sparseClips: entry.sparseClips,
      legacyAtlasSource: entry.legacyAtlasSource || null, ...(entry.art ? { art: entry.art } : {}) }, artwork: {}, slices: [] },
      id: String(entry.id || ''), name: String(entry.name), family: entry.starter === 'quadruped' ? 'quadruped' : 'biped',
      builtIn: false, replaceable: false, sharedWith: [], old: true };
  }

  // Returns [{id, name, family, builtIn, exists, replaceable, sharedWith, ...}]
  function readFile(json) {
    if (json?.schema === COLLECTION_SCHEMA) {
      if (!Array.isArray(json.characters) || !json.characters.length) BAD('This file contains no characters.');
      return json.characters.map(validatePackage).map(withExists);
    }
    if (json?.schema === PACKAGE_SCHEMA) return [withExists(validatePackage(json))];
    if (json?.schema === OLD_CHARACTER_SCHEMA) return [withExists(fromOldCharacterFile(json))];
    BAD('Not a SideScroll character file.');
  }
  function withExists(item) {
    return { ...item, exists: !!(item.id && findCharacter(item.id)) };
  }

  // ---- Applying an import ----------------------------------------------------
  function writeJSON(key, value) { localStorage.setItem(key, JSON.stringify(value)); }
  function setPath(key, path, present, value) {
    // Removing something from a key the device doesn't have is a no-op; writing
    // an empty copy would stop later published updates reaching this device.
    if (!present && readJSON(key) === null) return;
    const root = readJSON(key) || EMPTY[key]();
    let node = root;
    for (const part of path.slice(0, -1)) {
      if (!node[part] || typeof node[part] !== 'object') node[part] = {};
      node = node[part];
    }
    const last = path[path.length - 1];
    if (present) node[last] = clone(value); else delete node[last];
    writeJSON(key, root);
  }
  function setLibraryEntry(id, present, value) {
    const root = readJSON(KEY.library) || EMPTY[KEY.library]();
    const entries = Array.isArray(root.entries) ? root.entries.filter(e => e?.id !== id) : [];
    if (present) {
      const index = (root.entries || []).findIndex(e => e?.id === id);
      if (index < 0 && entries.length >= MAX_LIBRARY) BAD(`The character library is full (${MAX_LIBRARY}).`);
      entries.splice(index < 0 ? entries.length : index, 0, clone(value));
    }
    root.entries = entries;
    writeJSON(KEY.library, root);
  }
  function setContextPrefix(key, prefix, value) {
    const root = readJSON(key) || EMPTY[key]();
    root.contexts = Object.fromEntries(Object.entries(root.contexts || {}).filter(([name]) => !name.startsWith(prefix)));
    Object.assign(root.contexts, clone(value || {}));
    writeJSON(key, root);
  }

  async function restoreArtwork(artwork, renames = {}) {
    for (const [key, art] of Object.entries(artwork || {})) {
      await putImage(renames[key] || key, await dataUrlToBlob(art.dataUrl));
    }
  }

  // Replace (or add with the same ID): write every slice back exactly.
  async function replaceCharacter(item) {
    await restoreArtwork(item.pkg.artwork);
    for (const s of item.pkg.slices) {
      if (s.entry !== undefined) setLibraryEntry(s.entry, s.present, s.value);
      else if (s.prefix !== undefined) setContextPrefix(s.key, s.prefix, s.value);
      else if (s.path === null) { if (s.present) localStorage.setItem(s.key, s.value); else localStorage.removeItem(s.key); }
      else if (SHARED_KEYS[s.key]) addMissingShared(s);
      else setPath(s.key, s.path, s.present, s.value);
    }
  }
  // A template or slot other characters may use is never replaced by an import.
  function addMissingShared(s) {
    if (!s.present || has(readJSON(s.key)?.[SHARED_KEYS[s.key].field], s.path[1])) return;
    setPath(s.key, s.path, true, s.value);
    const root = readJSON(s.key);
    if (Array.isArray(root?.order) && !root.order.includes(s.path[1])) { root.order.push(s.path[1]); writeJSON(s.key, root); }
  }

  // Add as copy: addLibraryCharacter (Character Lab core) validates the setup and
  // clips and creates the new entry; then the atlas, artwork and reference
  // alignment are copied across under the new ID.
  async function copyCharacter(item, name, addLibraryCharacter) {
    const copy = item.pkg.copy;
    if (!copy) BAD(`${item.name} cannot be copied from this file.`);
    const id = addLibraryCharacter({ schema: OLD_CHARACTER_SCHEMA, character: { ...clone(copy), name } });
    if (!id) BAD(`Could not add ${name}. Save or discard edits first, or the library may be full.`);
    const atlas = item.pkg.slices.find(s => s.key === KEY.atlas && s.present)?.value;
    if (atlas) {
      const doc = clone(atlas), renames = {};
      if (doc.atlas?.kind === 'indexeddb' && item.pkg.artwork?.[doc.atlas.id]) {
        renames[doc.atlas.id] = newId('image');
        doc.atlas.id = renames[doc.atlas.id];
      }
      await restoreArtwork(Object.fromEntries(Object.entries(item.pkg.artwork || {}).filter(([k]) => renames[k])), renames);
      setPath(KEY.atlas, ['characters', id], true, doc);
    }
    // Pictures on its 3D body keep their ids (the copy's setup refers to them).
    const body3d = new Set(body3dImageIds(item.pkg.slices));
    await restoreArtwork(Object.fromEntries(Object.entries(item.pkg.artwork || {}).filter(([k]) => body3d.has(k))));
    for (const s of item.pkg.slices) if (SHARED_KEYS[s.key]) addMissingShared(s);
    const staticRef = item.pkg.slices.find(s => s.key === KEY.staticRef && s.present && s.path?.[1] === `character:${item.id}`)
      || item.pkg.slices.find(s => s.key === KEY.staticRef && s.present);
    if (staticRef) setPath(KEY.staticRef, ['contexts', `character:${id}`], true, staticRef.value);
    const motion = item.pkg.slices.find(s => s.prefix !== undefined)?.value || {};
    const renamed = Object.fromEntries(Object.entries(motion).map(([k, v]) => [`${id}|${k.slice(k.indexOf('|') + 1)}`, v]));
    if (Object.keys(renamed).length) setContextPrefix(KEY.motionRef, `${id}|`, renamed);
    return id;
  }

  // choices: [{item, action:'replace'|'add'|'copy'|'skip', name?}]
  async function applyImport(choices, addLibraryCharacter) {
    const done = [];
    // Copies go first: they are created through the Character Lab core, which
    // writes its in-memory library list. Raw replacements then read storage fresh.
    for (const c of choices.filter(c => c.action === 'copy')) {
      await copyCharacter(c.item, c.name || `${c.item.name} copy`, addLibraryCharacter);
      done.push(`${c.name || c.item.name + ' copy'} added`);
    }
    for (const c of choices.filter(c => c.action === 'replace' || c.action === 'add')) {
      if (!c.item.replaceable) BAD(`${c.item.name} can only be added as a copy from this file.`);
      await replaceCharacter(c.item);
      done.push(`${c.item.name} ${c.action === 'replace' ? 'replaced' : 'added'}`);
    }
    return done;
  }

  // ---- Publish Lab ------------------------------------------------------------
  // JSON with sorted object keys, so equal data compares equal whatever order
  // it was saved in.
  const canonical = value => JSON.stringify(value, (k, v) => (v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map(key => [key, v[key]])) : v));
  // A character's own pieces (shared templates and slots are their own area).
  const ownSlices = (character, read) => withReader(read, () => slicesFor(character)).filter(s => !SHARED_KEYS[s.key])
    .map(s => s.path === null && s.present ? { ...s, value: (() => { try { return JSON.parse(s.value); } catch (_) { return s.value; } })() } : s);
  // Published: the same as the game's built-in content. Changed: edited here.
  // New: not in the built-in content at all. phoneOnlyArt: its artwork is only
  // on this device (publishing carries it).
  // After publishing, this device still keeps its artwork in IndexedDB while the
  // published atlas points at assets/char-<id>-<hash>.png. When the picture is the
  // same (checkPublishedArt: the file name carries the first 10 hex of the PNG's
  // SHA-256, as tools/bake_project.py writes it), the two count as equal.
  const artMatches = new Map();
  const atlasOf = slices => slices.find(s => s.key === KEY.atlas)?.value?.atlas;
  function compareWithPublished(id) {
    const character = findCharacter(id);
    if (!character) return null;
    const device = ownSlices(character, deviceRead), published = ownSlices(character, publishedRead);
    const isNew = !character.builtIn && !published.find(s => s.entry !== undefined)?.present;
    const mine = atlasOf(device), theirs = atlasOf(published);
    const sameArt = mine?.kind === 'indexeddb' && theirs?.kind === 'bundled' && artMatches.get(id) === `${mine.id}|${theirs.file}`;
    if (sameArt) device.find(s => s.key === KEY.atlas).value = { ...device.find(s => s.key === KEY.atlas).value, atlas: theirs };
    return { id, name: character.name, family: character.family, builtIn: character.builtIn,
      status: isNew ? 'new' : canonical(device) === canonical(published) ? 'published' : 'changed',
      phoneOnlyArt: mine?.kind === 'indexeddb' && !sameArt,
      artToCheck: mine?.kind === 'indexeddb' && theirs?.kind === 'bundled' && !artMatches.has(id) };
  }
  async function checkPublishedArt(id) {
    const character = findCharacter(id);
    const mine = character && atlasOf(ownSlices(character, deviceRead)), theirs = character && atlasOf(ownSlices(character, publishedRead));
    if (mine?.kind !== 'indexeddb' || theirs?.kind !== 'bundled') return false;
    try {
      const blob = await getImage(mine.id);
      if (!blob || !crypto?.subtle) { artMatches.set(id, null); return false; }
      const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())), n => n.toString(16).padStart(2, '0')).join('');
      const same = String(theirs.file || '').endsWith(`-${hash.slice(0, 10)}.png`);
      artMatches.set(id, same ? `${mine.id}|${theirs.file}` : null);
      return same;
    } catch (_) { artMatches.set(id, null); return false; }
  }
  // Put a character back to its published version (its own pieces only).
  async function usePublished(id) {
    const character = findCharacter(id);
    const state = character && compareWithPublished(id);
    if (!state || state.status !== 'changed') BAD('Only a character changed on this device can go back to its published version.');
    const slices = withReader(publishedRead, () => slicesFor(character)).filter(s => !SHARED_KEYS[s.key]);
    await replaceCharacter({ pkg: { slices, artwork: {} } });
  }

  window.SideScrollCharacterPackages = Object.freeze({
    compareWithPublished, checkPublishedArt, usePublished,
    PACKAGE_SCHEMA, COLLECTION_SCHEMA,
    listCharacters, exportCharacter, exportAll, readFile, applyImport
  });
})();
