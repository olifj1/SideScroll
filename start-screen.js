/* SideScroll start screen (index.html only): which project's splash to show.
 *
 * index.html with no ?project= is a blank screen listing every project, Woodland included, all alike.
 * Choosing one shows its splash: index.html?project=<id> (Woodland: ?project=main). Two things skip
 * the list:
 *   - *Remember last project* (localStorage `sidescroll.start.remember.v1` {schema, on, id}, this
 *     device only, shared by every project), and
 *   - having chosen Woodland in this session (sessionStorage `sidescroll.start.open.v1`): Woodland's
 *     pages link home with no ?project=, so Home from a lab goes back to Woodland's splash.
 * index.html?choose=1 always shows the list (the splash's Projects button).
 * Nothing is written until the author chooses something here.
 *
 * Each project may have its own splash picture: the image `image-splash` in that project's artwork
 * database (Woodland: Character Lab's), so Project Backup carries it, Copy copies it and Delete
 * removes it. Without one, Woodland shows its built-in art and another project shows its name.
 *
 * window.SideScrollStartScreen: {choosing, choose(id), refresh(), splash(id), setSplash(id, file),
 * clearSplash(id)}. home.js skips the game preload while `choosing`.
 */
(() => {
  'use strict';
  const P = window.SideScrollProject;
  if (!P) return;
  const assetPath = window.SideScrollAssetPath || (url => url);
  const REMEMBER_KEY = 'sidescroll.start.remember.v1';
  const OPEN_KEY = 'sidescroll.start.open.v1';
  const SPLASH_ID = 'image-splash';
  const STORE = 'atlas-images';
  const MAX_SIDE = 2048;

  const params = new URLSearchParams(location.search);
  const named = params.has('project');
  const asked = params.has('choose');

  // ---- What is remembered --------------------------------------------------------------------------
  function remembered() {
    try {
      const raw = JSON.parse(localStorage.getItem(REMEMBER_KEY) || 'null');
      return { on: !!raw?.on, id: String(raw?.id || '') };
    } catch (_) { return { on: false, id: '' }; }
  }
  function remember(on, id) {
    try { localStorage.setItem(REMEMBER_KEY, JSON.stringify({ schema: REMEMBER_KEY, on, id })); } catch (_) {}
  }
  const session = {
    get: () => { try { return sessionStorage.getItem(OPEN_KEY); } catch (_) { return null; } },
    set: id => { try { sessionStorage.setItem(OPEN_KEY, id); } catch (_) {} },
    clear: () => { try { sessionStorage.removeItem(OPEN_KEY); } catch (_) {} }
  };

  const address = id => `index.html?project=${encodeURIComponent(id)}`;
  // Open a project's splash. Remembered if the tick box is on.
  function choose(id) {
    const r = remembered();
    if (r.on) remember(true, id);
    if (id === P.MAIN) session.set(P.MAIN);
    else session.clear();
    location.href = address(id);
  }

  // ---- Splash pictures --------------------------------------------------------------------------------
  const artDbName = id => (!id || id === P.MAIN) ? 'sidescroll-animlab-art-v1' : `sidescroll-project-${id}-art`;
  // create: false never makes a database that isn't there (reading leaves storage as it was).
  function openArt(id, create) {
    return new Promise(resolve => {
      let request;
      try { request = indexedDB.open(artDbName(id), 1); } catch (_) { resolve(null); return; }
      request.onupgradeneeded = () => {
        if (!create) { request.transaction.abort(); return; }
        if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE);
      };
      request.onsuccess = () => {
        if (request.result.objectStoreNames.contains(STORE)) resolve(request.result);
        else { request.result.close(); resolve(null); }
      };
      request.onerror = event => { event.preventDefault(); resolve(null); };
    });
  }
  async function splash(id) {
    const db = await openArt(id, false);
    if (!db) return null;
    try {
      return await new Promise(resolve => {
        const request = db.transaction(STORE).objectStore(STORE).get(SPLASH_ID);
        request.onsuccess = () => resolve(request.result instanceof Blob ? request.result : null);
        request.onerror = () => resolve(null);
      });
    } finally { db.close(); }
  }
  async function writeSplash(id, blob) {
    const db = await openArt(id, true);
    if (!db) throw Error('This project’s picture store could not be opened.');
    try {
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, 'readwrite');
        if (blob) tx.objectStore(STORE).put(blob, SPLASH_ID);
        else tx.objectStore(STORE).delete(SPLASH_ID);
        tx.oncomplete = resolve;
        tx.onerror = tx.onabort = () => reject(tx.error || Error('The picture could not be saved.'));
      });
    } finally { db.close(); }
  }
  // Any picture the phone can show, stored as a JPEG no larger than MAX_SIDE (a splash has no clear parts).
  async function prepare(file) {
    const url = URL.createObjectURL(file);
    try {
      const image = await new Promise((resolve, reject) => {
        const i = new Image();
        i.onload = () => resolve(i);
        i.onerror = () => reject(Error('That picture could not be read.'));
        i.src = url;
      });
      const k = Math.min(1, MAX_SIDE / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.naturalWidth * k));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * k));
      const g = canvas.getContext('2d');
      g.fillStyle = '#10181d';
      g.fillRect(0, 0, canvas.width, canvas.height);
      g.drawImage(image, 0, 0, canvas.width, canvas.height);
      return await new Promise((resolve, reject) =>
        canvas.toBlob(b => b ? resolve(b) : reject(Error('That picture could not be saved.')), 'image/jpeg', 0.88));
    } finally { URL.revokeObjectURL(url); }
  }
  const setSplash = async (id, file) => writeSplash(id, await prepare(file));
  const clearSplash = id => writeSplash(id, null);

  // ---- Which screen -----------------------------------------------------------------------------------
  // 'list', 'splash' (this page's project) or 'away' (on to the remembered project).
  function screen() {
    if (named) return 'splash';
    if (asked) return 'list';
    if (session.get() === P.MAIN) return 'splash';
    const r = remembered();
    if (!r.on || !r.id || !P.find(r.id)) return 'list';
    return r.id === P.MAIN ? 'splash' : 'away';
  }
  const mode = screen();
  const choosing = mode !== 'splash';

  const css = document.createElement('style');
  css.textContent = `
html.ss-choosing .ss-splash-shell{display:none}
.ss-start{position:fixed;inset:0;overflow:auto;display:flex;background:#10181d;color:#eef2ef;
  padding:max(16px,env(safe-area-inset-top)) max(16px,env(safe-area-inset-right)) max(16px,env(safe-area-inset-bottom)) max(16px,env(safe-area-inset-left));
  font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
.ss-start-inner{margin:auto;width:min(760px,100%);display:flex;flex-direction:column;align-items:center;gap:16px}
.ss-start-list{display:flex;flex-wrap:wrap;justify-content:center;gap:12px;width:100%}
.ss-start-card{width:min(220px,44vw);padding:0;overflow:hidden;border-radius:14px;border:1px solid rgba(255,255,255,.16);
  background:#1a2428;color:inherit;font:inherit;text-align:left}
.ss-start-card:active{transform:scale(.98)}
.ss-start-picture{display:block;aspect-ratio:16/9;background:linear-gradient(160deg,#2b3b42,#141d21) center/cover no-repeat}
.ss-start-card strong{display:block;padding:9px 11px;font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ss-start-remember{display:flex;align-items:center;gap:8px;font-size:13px;font-weight:700;padding:6px}
.ss-start-remember input{width:20px;height:20px;margin:0;accent-color:#4c8a6c}
.ss-start-manage,.ss-start-back{font:inherit;font-size:12px;font-weight:700;border:1px solid rgba(255,255,255,.16);border-radius:11px;
  background:rgba(30,42,46,.82);color:#eef2ef;padding:8px 13px}
.ss-start-back{position:absolute;top:max(8px,env(safe-area-inset-top));left:max(10px,env(safe-area-inset-left));z-index:1}
.ss-splash-title{position:absolute;left:0;right:0;top:20%;margin:0;text-align:center;font-size:clamp(28px,6vw,52px);color:#eef2ef;z-index:-1}
html.ss-own-splash .ss-splash-art{display:none}
.ss-splash-shell.ss-plain{background:linear-gradient(160deg,#2b3b42,#10181d)}`;
  document.head.appendChild(css);

  // ---- The list ---------------------------------------------------------------------------------------
  let root = null;
  const urls = [];
  const pictureUrl = blob => { const u = URL.createObjectURL(blob); urls.push(u); return u; };
  async function refresh() {
    if (!root) return;
    for (const u of urls.splice(0)) URL.revokeObjectURL(u);
    const list = root.querySelector('.ss-start-list');
    list.replaceChildren();
    const pictures = [];
    for (const project of P.list()) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'ss-start-card';
      card.dataset.project = project.id;
      const picture = document.createElement('span');
      picture.className = 'ss-start-picture';
      if (project.main) picture.style.backgroundImage = `url("${assetPath('splash-screen.png')}")`;
      const name = document.createElement('strong');
      name.textContent = project.name;
      card.append(picture, name);
      card.addEventListener('click', () => choose(project.id));
      list.appendChild(card);
      pictures.push(splash(project.id).then(blob => { if (blob) picture.style.backgroundImage = `url("${pictureUrl(blob)}")`; }));
    }
    await Promise.all(pictures);
  }
  function showList() {
    document.documentElement.classList.add('ss-choosing');
    root = document.createElement('main');
    root.className = 'ss-start';
    root.setAttribute('aria-label', 'Choose a project');
    const inner = document.createElement('div');
    inner.className = 'ss-start-inner';
    const list = document.createElement('div');
    list.className = 'ss-start-list';
    const label = document.createElement('label');
    label.className = 'ss-start-remember';
    const tick = document.createElement('input');
    tick.type = 'checkbox';
    tick.checked = remembered().on;
    tick.addEventListener('change', () => remember(tick.checked, remembered().id));
    label.append(tick, document.createTextNode('Remember last project'));
    const manage = document.createElement('button');
    manage.type = 'button';
    manage.className = 'ss-start-manage';
    manage.textContent = 'Manage projects';
    manage.addEventListener('click', () => document.getElementById('ss-projects-open')?.click());
    inner.append(list, label, manage);
    root.appendChild(inner);
    document.body.appendChild(root);
    refresh();
  }

  // ---- A project's splash -----------------------------------------------------------------------------
  async function dressSplash() {
    const shell = document.querySelector('.ss-splash-shell');
    if (!shell) return;
    const back = document.createElement('button');
    back.type = 'button';
    back.className = 'ss-start-back';
    back.textContent = '‹ Projects';
    back.addEventListener('click', () => { session.clear(); location.href = 'index.html?choose=1'; });
    shell.appendChild(back);
    const art = shell.querySelector('.ss-splash-art');
    // Another project never flashes Woodland's picture while its own is read.
    if (!P.isMain) document.documentElement.classList.add('ss-own-splash');
    const blob = await splash(P.id);
    if (blob && art) {
      art.src = URL.createObjectURL(blob);
      document.documentElement.classList.remove('ss-own-splash');
    } else if (!P.isMain) {
      shell.classList.add('ss-plain');
      const title = document.createElement('h1');
      title.className = 'ss-splash-title';
      title.textContent = P.name;
      shell.appendChild(title);
    }
  }

  window.SideScrollStartScreen = { choosing, choose, refresh, splash, setSplash, clearSplash };
  if (mode === 'away') {
    document.documentElement.classList.add('ss-choosing');
    location.replace(address(remembered().id));
  } else if (mode === 'list') showList();
  else dressSplash();
  document.documentElement.classList.remove('ss-start-pending');
})();
