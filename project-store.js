/* SideScroll project store (docs/PROJECTS_PLAN.md stages 2–3): where a project other than Woodland keeps
 * its data.
 *
 * Woodland (`main`) never loads this file for itself: projects.js writes it into a project's pages
 * only. The start screen also loads it on demand (Menu → Projects) to make and delete projects; there
 * it changes nothing about storage.
 *
 * In a project:
 * - Its saved data lives in IndexedDB `sidescroll-project-<id>` (store `keys`: key → the string a
 *   page would have put in localStorage), not in localStorage: iPhone gives a site about 5 MB of
 *   localStorage and Woodland already uses about half of it.
 * - Before any other script runs (projects.js holds the page back), the whole store is read into
 *   memory. Then localStorage.getItem / setItem / removeItem / key / length / clear for the project's
 *   keys go to that copy, and changes are written back to IndexedDB shortly afterwards (300 ms, and
 *   at once when the page is hidden). Other tabs of the same project hear about each change
 *   (BroadcastChannel) and get a `storage` event, as they would from localStorage.
 * - A project's keys are every `sidescroll…` / `gamehub…` key except the editor settings shared by
 *   every project (SHARED: the catalogue's `local` keys, less the ones that name a character); those,
 *   and anything that isn't SideScroll's, stay in localStorage as before. Woodland's own keys are
 *   never read, listed or written from a project.
 * - sessionStorage keys get `<id>::` in front, so remembered views don't cross projects.
 * - Woodland's built-in content (project-defaults-data.js) is never used: SIDESCROLL_PROJECT_DEFAULTS
 *   is the project's own (empty until it is published) and can't be replaced by Woodland's file.
 * - Artwork (Character Lab images, imported assets) lives in `sidescroll-project-<id>-art`
 *   (artDbName), which every script that opens the artwork database asks for.
 *
 * setUp(id, {character}) makes a new project's storage from the start screen (Woodland): plain flat
 * ground in a default white surface, no world, puzzles or sequences, and a copy of one of Woodland's
 * two-legged library characters, with its artwork, as the project's Default player.
 * forget(id) deletes both databases.
 */
(() => {
  'use strict';
  const P = window.SideScrollProject;
  if (!P || window.SideScrollProjectStore) return;

  const MAIN_ART_DB = 'sidescroll-animlab-art-v1';
  const ART_STORE = 'atlas-images';
  const KEYS = 'keys';
  const dbName = id => `sidescroll-project-${id}`;
  const artDbName = id => (!id || id === P.MAIN) ? MAIN_ART_DB : `sidescroll-project-${id}-art`;

  // Editor and device settings shared by every project (storage-catalogue.json scope local, without
  // the three that name a character). Checked against the catalogue by tools/test_projects.js.
  const SHARED = new Set([
    'sidescroll.projects.v1',
    'sidescroll.start.remember.v1',
    'sidescroll.asset-lab.panel-collapsed.v1',
    'sidescroll.audio.settings.v1',
    'sidescroll.editor.section-collapse.v1',
    'sidescroll.animlab.editor-display.v1',
    'sidescroll.animlab.ik-view.v2',
    'sidescroll.animlab.atlas-view.v1',
    'sidescroll.animlab.atlas-wires.v1',
    'sidescroll.editor.recent-colours',
    'sidescroll.editor.move-pad',
    'sidescroll.story.folded',
    'sidescroll.assetlab.collision-clipboard',
    'sidescroll.puzzle.graph-view',
    'sidescroll.story.timeline-view',
    'sidescroll.puzzle-lab.ui.v1'
  ]);
  // Local keys that name a character, or an object of the project's own, so they belong to a project.
  const PER_PROJECT_LOCAL = Object.freeze(['gamehub.walklab.character.v1', 'sidescroll.game.local-character.v1', 'sidescroll.animlab.editor.selection.v1', 'sidescroll.editor.position.v1', 'sidescroll.light-lab.v1']);
  const isProjectKey = key => /^(?:sidescroll|gamehub)/i.test(String(key)) && !SHARED.has(String(key));
  const SESSION_SHARED = new Set(['sideScrollReloadedForUpdate']);

  // ---- IndexedDB helpers --------------------------------------------------------------------------
  const request = r => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
  function openDb(name, store) {
    return new Promise((resolve, reject) => {
      const r = indexedDB.open(name, 1);
      r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(store)) r.result.createObjectStore(store); };
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error || Error(`${name} could not be opened`));
      r.onblocked = () => reject(Error(`${name} is open in another tab`));
    });
  }
  function write(db, store, entries, removed = []) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(store, 'readwrite'), os = tx.objectStore(store);
      for (const [key, value] of entries) os.put(value, key);
      for (const key of removed) os.delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || Error('Saving failed'));
      tx.onabort = () => reject(tx.error || Error('Saving was cancelled'));
    });
  }
  async function readAll(db, store) {
    const tx = db.transaction(store), os = tx.objectStore(store);
    const [keys, values] = await Promise.all([request(os.getAllKeys()), request(os.getAll())]);
    return keys.map((k, i) => [k, values[i]]);
  }
  const deleteDb = name => new Promise((resolve, reject) => {
    const r = indexedDB.deleteDatabase(name);
    r.onsuccess = () => resolve();
    r.onerror = () => reject(r.error || Error(`${name} could not be deleted`));
    r.onblocked = () => resolve();
  });

  // ---- Making and deleting projects (start screen) ---------------------------------------------------
  const loadScript = src => new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src; s.async = false;
    s.onload = resolve; s.onerror = () => reject(Error(`Could not load ${src}`));
    document.head.appendChild(s);
  });
  async function needScripts() {
    if (!window.SideScrollCharacters) await loadScript('character-registry.js?v=1.1.156');
    if (!window.SideScrollRigTemplates) await loadScript('rig-templates.js?v=1.1.39');
    if (!window.SideScrollAnimationTemplates) await loadScript('animation-templates.js?v=1.1.109');
    if (!window.SideScrollActionSlots) await loadScript('action-slots.js?v=1.1.123');
    if (!window.SideScrollCharacterPackages) await loadScript('character-packages.js?v=1.1.39');
  }
  // Woodland's two-legged library characters (they carry their own animations and artwork).
  async function starterCharacters() {
    if (!P.isMain) return [];
    await needScripts();
    return window.SideScrollCharacters.list().filter(c => c.library && c.family === 'biped').map(c => ({ id: c.id, name: c.name }));
  }
  function defaultStarter(list) {
    const id = window.SideScrollCharacters?.defaultPlayer?.();
    return list.find(c => c.id === id)?.id || list[0]?.id || null;
  }

  const plainGround = () => ({
    // No Woodland art in the libraries (§5.3; project-style.js).
    'sidescroll.project-style.v1': { schema: 'sidescroll.project-style.v1', woodlandArt: false },
    'sidescroll.biomes.v1': {
      version: 3, defs: { plain: { id: 'plain', label: 'Plain', colour: '#ffffff' } }, defaultBiome: 'plain', defaultProfile: 'default',
      maxActiveBiomes: 2, stream: { preload: 12, unload: 12 }, transitions: [], assetOwners: {},
      profiles: { plain: { default: { id: 'default', label: 'Plain', assets: {} } } }
    },
    'sidescroll.terrain-surfaces.v1': {
      version: 1, defs: { plain: { id: 'plain', label: 'Plain white', colour: '#ffffff', plain: true } }, defaultSurface: 'plain', transitions: []
    }
  });
  const EMPTY = {
    'sidescroll.animlab.character-library.v1': () => ({ schema: 'animlab.character-library.v1', entries: [] }),
    'sidescroll.animlab.atlas-docs.v1': () => ({ schema: 'animlab.atlas-map.v1', characters: {} }),
    'sidescroll.animlab.static-reference.v1': () => ({ schema: 'animlab.static-reference.v1', contexts: {} }),
    'sidescroll.animlab.reference.settings.v1': () => ({ schema: 'animlab.reference.settings.v1', contexts: {} }),
    'sidescroll.characters.registry.v1': () => ({ schema: 'sidescroll.character-registry.v1', characters: {} }),
    'sidescroll.rig-templates.v1': () => ({ schema: 'sidescroll.rig-templates.v1', templates: {}, order: [] }),
    'sidescroll.animation-templates.v1': () => ({ schema: 'sidescroll.animation-templates.v1', templates: {}, order: [] }),
    'sidescroll.action-slots.v1': () => ({ schema: 'sidescroll.action-slots.v1', slots: {}, order: [] })
  };
  const SHARED_LISTS = { 'sidescroll.rig-templates.v1': 'templates', 'sidescroll.animation-templates.v1': 'templates', 'sidescroll.action-slots.v1': 'slots' };

  // A character package's pieces written into a fresh project (as Character Lab's Replace does).
  function applyPackage(seed, pkg) {
    const obj = key => (seed[key] ??= (EMPTY[key] ? EMPTY[key]() : {}));
    for (const s of pkg.slices) {
      if (s.entry !== undefined) {
        if (s.present) obj(s.key).entries = [...(obj(s.key).entries || []).filter(e => e.id !== s.entry), JSON.parse(JSON.stringify(s.value))];
      } else if (s.prefix !== undefined) {
        Object.assign((obj(s.key).contexts ??= {}), JSON.parse(JSON.stringify(s.value || {})));
      } else if (s.path === null) {
        if (s.present) seed[s.key] = { raw: s.value };
      } else if (s.present) {
        let node = obj(s.key);
        for (const part of s.path.slice(0, -1)) node = (node[part] ??= {});
        node[s.path[s.path.length - 1]] = JSON.parse(JSON.stringify(s.value));
        const list = SHARED_LISTS[s.key];
        if (list && Array.isArray(obj(s.key).order) && !obj(s.key).order.includes(s.path[1])) obj(s.key).order.push(s.path[1]);
      }
    }
  }
  const newImageId = () => `image-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  async function characterArtwork(atlas, pkg) {
    if (atlas?.kind === 'indexeddb' && pkg.artwork?.[atlas.id]) return (await fetch(pkg.artwork[atlas.id].dataUrl)).blob();
    if (atlas?.kind === 'bundled' && atlas.file) {
      const assetPath = window.SideScrollAssetPath || (url => `assets/${url}`);
      const response = await fetch(assetPath(atlas.file));
      if (!response.ok) throw Error(`The artwork ${atlas.file} could not be loaded (${response.status}).`);
      return response.blob();
    }
    return null;
  }

  async function setUp(id, { character } = {}) {
    if (!P.isMain) throw Error('Projects are made from Woodland’s start screen.');
    if (!P.find(id) || id === P.MAIN) throw Error('No such project.');
    const seed = plainGround();
    const images = [];
    const list = await starterCharacters();
    const chosen = list.find(c => c.id === character)?.id || defaultStarter(list);
    if (chosen) {
      const pkg = await window.SideScrollCharacterPackages.exportCharacter(chosen);
      applyPackage(seed, pkg);
      // Its artwork becomes the project's own image (never a link to Woodland's file).
      const doc = seed['sidescroll.animlab.atlas-docs.v1']?.characters?.[chosen];
      const blob = doc && await characterArtwork(doc.atlas, pkg);
      if (blob) {
        const imageId = newImageId();
        images.push([imageId, blob]);
        doc.atlas = { kind: 'indexeddb', id: imageId, name: String(doc.atlas.name || '').slice(0, 120),
          ...(doc.atlas.width ? { width: doc.atlas.width, height: doc.atlas.height } : {}), bytes: blob.size };
      }
      // Only this character: the original characters are hidden, and it is the Default player.
      const woodland = window.SideScrollCharacters.load();
      const registry = seed['sidescroll.characters.registry.v1'] = EMPTY['sidescroll.characters.registry.v1']();
      registry.categories = JSON.parse(JSON.stringify(woodland.categories || []));
      const playable = registry.categories.find(c => c.playable)?.id || registry.categories[0]?.id || 'playable';
      for (const original of window.SideScrollCharacters.ORIGINAL_IDS) registry.characters[original] = { hidden: true };
      registry.characters[chosen] = { order: 0, category: playable };
      registry.roles = [{ id: 'default-player', name: 'Default player', character: chosen }];
    }
    const entries = Object.entries(seed).map(([key, value]) => [key, value?.raw !== undefined ? value.raw : JSON.stringify(value)]);
    const db = await openDb(dbName(id), KEYS);
    try { await write(db, KEYS, entries); } finally { db.close(); }
    if (images.length) {
      const art = await openDb(artDbName(id), ART_STORE);
      try { await write(art, ART_STORE, images); } finally { art.close(); }
    }
    return { character: chosen };
  }
  // A copy of a project (not Woodland) under a new id: both databases, record for record.
  async function duplicate(fromId, toId) {
    if (!fromId || fromId === P.MAIN || !toId || toId === P.MAIN) throw Error('Only projects other than Woodland can be duplicated.');
    if (fromId === P.id && !P.isMain) await api.flush();
    for (const [name, store] of [[dbName, KEYS], [artDbName, ART_STORE]]) {
      const from = await openDb(name(fromId), store);
      let records;
      try { records = await readAll(from, store); } finally { from.close(); }
      const to = await openDb(name(toId), store);
      try { await write(to, store, records); } finally { to.close(); }
    }
  }
  async function forget(id) {
    if (!id || id === P.MAIN) throw Error('Woodland can’t be deleted.');
    await deleteDb(dbName(id));
    await deleteDb(artDbName(id));
  }

  const api = {
    id: P.id,
    artDbName: () => artDbName(P.id),
    dbName: () => dbName(P.id),
    isProjectKey, SHARED, PER_PROJECT_LOCAL,
    setUp, duplicate, forget, starterCharacters, defaultStarter,
    ready: Promise.resolve(),
    flush: async () => {},
    // Which script a held page should load instead of `src` (null = skip it).
    scriptSrc: src => src
  };
  window.SideScrollProjectStore = api;
  if (P.isMain || P.missing) return;

  // ---- A project: storage served from memory ------------------------------------------------------------
  const id = P.id;
  const cache = new Map();
  const dirty = new Set();
  let listed = null;
  let db = null, timer = 0, saving = Promise.resolve();
  const channel = 'BroadcastChannel' in window ? new BroadcastChannel(`sidescroll-project-${id}`) : null;

  let local = null, session = null;
  try { local = window.localStorage; } catch (_) {}
  try { session = window.sessionStorage; } catch (_) {}
  const proto = Storage.prototype;
  const raw = {
    getItem: proto.getItem, setItem: proto.setItem, removeItem: proto.removeItem, key: proto.key, clear: proto.clear,
    length: Object.getOwnPropertyDescriptor(proto, 'length').get
  };
  const sessionKey = key => SESSION_SHARED.has(String(key)) ? String(key) : `${id}::${key}`;
  const sessionPrefix = `${id}::`;

  // The keys this page sees: the project's, then the shared ones in localStorage.
  function localKeys() {
    if (listed) return listed;
    const out = [...cache.keys()];
    const n = raw.length.call(local);
    for (let i = 0; i < n; i++) { const k = raw.key.call(local, i); if (k !== null && !isProjectKey(k)) out.push(k); }
    return (listed = out);
  }
  function sessionKeys() {
    const out = [], n = raw.length.call(session);
    for (let i = 0; i < n; i++) {
      const k = raw.key.call(session, i);
      if (k === null) continue;
      if (k.startsWith(sessionPrefix)) out.push(k.slice(sessionPrefix.length));
      else if (SESSION_SHARED.has(k)) out.push(k);
    }
    return out;
  }

  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(flush, 300);
  }
  function flush() {
    clearTimeout(timer);
    if (!dirty.size || !db) return saving;
    const keys = [...dirty];
    dirty.clear();
    const puts = keys.filter(k => cache.has(k)).map(k => [k, cache.get(k)]);
    const dels = keys.filter(k => !cache.has(k));
    saving = saving.then(() => write(db, KEYS, puts, dels)).catch(error => {
      for (const k of keys) dirty.add(k);
      api.lastError = error;
      console.warn('SideScroll project store: saving failed', error);
    });
    return saving;
  }
  function changed(key, oldValue, newValue, fromOtherTab = false) {
    listed = null;
    if (fromOtherTab) {
      try { window.dispatchEvent(new StorageEvent('storage', { key, oldValue, newValue, storageArea: local, url: location.href })); } catch (_) {}
      return;
    }
    dirty.add(key);
    schedule();
    try { channel?.postMessage({ key, value: newValue }); } catch (_) {}
  }

  proto.getItem = function (key) {
    if (this === local && isProjectKey(key)) { const v = cache.get(String(key)); return v === undefined ? null : v; }
    if (this === session) return raw.getItem.call(this, sessionKey(key));
    return raw.getItem.call(this, key);
  };
  proto.setItem = function (key, value) {
    if (this === local && isProjectKey(key)) {
      const k = String(key), v = String(value), old = cache.has(k) ? cache.get(k) : null;
      cache.set(k, v);
      if (old !== v) changed(k, old, v);
      return;
    }
    if (this === session) return raw.setItem.call(this, sessionKey(key), value);
    const result = raw.setItem.call(this, key, value);
    if (this === local) listed = null;
    return result;
  };
  proto.removeItem = function (key) {
    if (this === local && isProjectKey(key)) {
      const k = String(key);
      if (!cache.has(k)) return;
      const old = cache.get(k);
      cache.delete(k);
      changed(k, old, null);
      return;
    }
    if (this === session) return raw.removeItem.call(this, sessionKey(key));
    const result = raw.removeItem.call(this, key);
    if (this === local) listed = null;
    return result;
  };
  proto.key = function (index) {
    if (this === local) return localKeys()[index] ?? null;
    if (this === session) return sessionKeys()[index] ?? null;
    return raw.key.call(this, index);
  };
  Object.defineProperty(proto, 'length', {
    configurable: true, enumerable: true,
    get() {
      if (this === local) return localKeys().length;
      if (this === session) return sessionKeys().length;
      return raw.length.call(this);
    }
  });
  // clear() empties this project only, never Woodland's or the shared settings.
  proto.clear = function () {
    if (this === local) { for (const k of [...cache.keys()]) this.removeItem(k); return; }
    if (this === session) { for (const k of sessionKeys()) this.removeItem(k); return; }
    return raw.clear.call(this);
  };

  // Built-in content: the project's own (empty until it is published); Woodland's file can't replace it.
  let defaults = { schema: 'sidescroll.project-defaults.v1', project: id, storage: {}, renamedKeys: {} };
  Object.defineProperty(window, 'SIDESCROLL_PROJECT_DEFAULTS', {
    configurable: false, enumerable: true,
    get: () => defaults,
    set: value => { if (value && value.project === id && value.storage) defaults = value; }
  });
  // A published project's built-in content is projects/<id>/defaults-data.js (tools/bake_project.py), listed with
  // its version in projects/published.json; it takes the place of Woodland's file. Unpublished: no file at all.
  let published = null;
  api.scriptSrc = src => {
    if (!/(^|\/)project-defaults-data\.js(\?|$)/.test(String(src).split('#')[0])) return src;
    return published ? `projects/${id}/defaults-data.js?v=${encodeURIComponent(published)}` : null;
  };
  async function findPublished() {
    try {
      const response = await fetch('projects/published.json', { cache: 'no-cache' });
      if (!response.ok) return;
      const list = await response.json();
      if (typeof list?.[id] === 'string') published = list[id];
    } catch (_) {} // offline and never fetched: no built-in content this time
  }

  channel && (channel.onmessage = event => {
    const { key, value } = event.data || {};
    if (typeof key !== 'string') return;
    const old = cache.has(key) ? cache.get(key) : null;
    if (value === null) cache.delete(key); else cache.set(key, String(value));
    changed(key, old, value, true);
  });
  const flushNow = () => { flush(); };
  window.addEventListener('pagehide', flushNow);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushNow(); });

  api.flush = () => flush();
  api.keys = () => [...cache.keys()];
  api.ready = (async () => {
    const publishedReady = findPublished();
    try {
      db = await openDb(dbName(id), KEYS);
      for (const [k, v] of await readAll(db, KEYS)) if (typeof k === 'string' && typeof v === 'string') cache.set(k, v);
      listed = null;
    } catch (error) {
      api.lastError = error;
      P.notice(`${P.name} couldn’t be opened`, `Its saved data could not be read (${error.message || error}). Nothing has been changed; try closing other tabs and opening it again.`);
      throw error;
    }
    await publishedReady;
    api.published = published;
    await P.resume({ scriptSrc: api.scriptSrc });
  })();
  api.ready.catch(() => {});
})();
