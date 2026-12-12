/* SideScroll projects (docs/PROJECTS_PLAN.md stage 1): which project this page is in.
 *
 * One engine, several games. Woodland — everything made before projects — is the project `main`
 * and is exactly today's game: its keys, databases, files and URLs never change, and a page opened
 * with no ?project= (or ?project=main) is Woodland. Any other project is chosen by ?project=<id> on
 * the URL, and only by that: links and the code's own navigation carry it (url()), so a page never
 * drops into Woodland by accident.
 *
 * The list of projects lives in localStorage `sidescroll.projects.v1` (scope local: a device's own
 * list, never published, shared by every project): {schema, projects:[{id, name, created}]}.
 * Woodland is not stored in it — it is always there, can't be renamed or deleted — and the key is
 * written only when the author makes, renames or deletes a project, so Woodland's storage is
 * untouched until then.
 *
 * Must be the first script on every page. In any project but Woodland it holds back the rest of the
 * page (hold(): every later script and element goes into an inert <template>) until that project's
 * storage is ready, then runs them in order (resume(), project-store.js). With no store loaded it
 * shows a notice instead, so a project's page never runs against Woodland's data.
 */
(() => {
  'use strict';
  const KEY = 'sidescroll.projects.v1';
  const SCHEMA = 'sidescroll.projects.v1';
  const MAIN = 'main';
  const MAIN_NAME = 'Woodland';
  const ID = /^[a-z0-9][a-z0-9-]{0,39}$/;
  const MAX_NAME = 40;

  const param = (() => { try { return new URLSearchParams(location.search).get('project'); } catch (_) { return null; } })();
  const requested = param && param !== MAIN ? param : null;

  // ---- The list -----------------------------------------------------------------------------------
  const cleanName = name => String(name ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);
  function load() {
    let raw = null;
    try { raw = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (_) {}
    const seen = new Set([MAIN]);
    const projects = (Array.isArray(raw?.projects) ? raw.projects : []).map(p => ({
      id: String(p?.id || ''), name: cleanName(p?.name) || 'Untitled', created: Number(p?.created) || 0
    })).filter(p => ID.test(p.id) && !seen.has(p.id) && seen.add(p.id));
    return { schema: SCHEMA, projects };
  }
  function save(list) {
    localStorage.setItem(KEY, JSON.stringify({ schema: SCHEMA, projects: list.projects }));
  }
  const woodland = () => ({ id: MAIN, name: MAIN_NAME, created: 0, main: true });
  // Every project, Woodland first.
  const list = () => [woodland(), ...load().projects];
  const find = id => (!id || id === MAIN) ? woodland() : load().projects.find(p => p.id === id) || null;
  function newId() {
    const taken = new Set(list().map(p => p.id));
    for (;;) {
      const id = `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      if (!taken.has(id)) return id;
    }
  }
  function create(name) {
    const entry = { id: newId(), name: cleanName(name) || 'New project', created: Date.now() };
    const all = load();
    all.projects.push(entry);
    save(all);
    return { ...entry };
  }
  function rename(id, name) {
    if (id === MAIN) throw Error('Woodland keeps its name.');
    const all = load(), entry = all.projects.find(p => p.id === id);
    if (!entry) throw Error('No such project.');
    entry.name = cleanName(name) || entry.name;
    save(all);
    return { ...entry };
  }
  // Takes the project off the list. Its storage is deleted by project-store.js (forget()).
  function remove(id) {
    if (id === MAIN) throw Error('Woodland can’t be deleted.');
    const all = load();
    all.projects = all.projects.filter(p => p.id !== id);
    save(all);
  }

  // ---- This page's project --------------------------------------------------------------------------
  const entry = requested ? find(requested) : woodland();
  const id = requested || MAIN;
  const isMain = id === MAIN;
  const missing = !!requested && !entry;

  // The same address in this project: adds ?project=<id> to same-site pages. Woodland: unchanged.
  function url(href, projectId = id) {
    if (projectId === MAIN && isMain) return href;
    try {
      const u = new URL(String(href), location.href);
      if (u.origin !== location.origin || !/(\.html|\/)$/.test(u.pathname)) return href;
      if (projectId === MAIN) u.searchParams.delete('project');
      else u.searchParams.set('project', projectId);
      const here = new URL('.', location.href).pathname;
      return u.pathname.startsWith(here) ? u.pathname.slice(here.length) + u.search + u.hash : u.href;
    } catch (_) { return href; }
  }

  // ---- Holding the page back --------------------------------------------------------------------------
  // Everything after this script goes into an inert template (scripts don't run, styles don't
  // apply), so nothing reads storage before the project's storage is ready.
  let held = false;
  function hold() {
    if (held || document.readyState !== 'loading') return;
    held = true;
    document.write('<template id="ss-project-hold">');
  }

  const style = () => {
    if (document.getElementById('ss-project-style')) return;
    const css = document.createElement('style');
    css.id = 'ss-project-style';
    css.textContent = `
.ss-project-badge{position:fixed;z-index:2147483000;left:50%;top:max(3px,env(safe-area-inset-top));transform:translateX(-50%);
  max-width:46vw;padding:3px 9px;border-radius:999px;background:rgba(40,70,140,.86);color:#fff;pointer-events:none;
  font:800 10px/1.3 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;letter-spacing:.04em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;
  box-shadow:0 2px 8px rgba(0,0,0,.25)}
.ss-project-notice{position:fixed;inset:0;z-index:2147482000;display:grid;place-items:center;padding:24px;background:#10171a;color:#eef2ef;
  font:15px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
.ss-project-notice div{max-width:420px}
.ss-project-notice h1{font-size:19px;margin:0 0 8px;color:#fff}
.ss-project-notice a{display:inline-block;margin-top:14px;padding:10px 16px;border-radius:12px;background:#2f6b4f;color:#fff;text-decoration:none;font-weight:700}`;
    (document.head || document.documentElement).appendChild(css);
  };
  // A small label on every page of a project other than Woodland (Woodland's pages stay as they are).
  function badge() {
    if (isMain || !document.body || document.querySelector('.ss-project-badge')) return;
    style();
    const el = document.createElement('div');
    el.className = 'ss-project-badge';
    el.setAttribute('aria-label', 'Project');
    el.textContent = `Project · ${entry?.name || id}`;
    document.body.appendChild(el);
  }
  // Instead of the page, when a project can't be opened.
  function notice(title, text) {
    style();
    const box = document.createElement('section');
    box.className = 'ss-project-notice';
    box.setAttribute('role', 'alert');
    const inner = document.createElement('div');
    const h = document.createElement('h1'); h.textContent = title;
    const p = document.createElement('p'); p.textContent = text;
    const a = document.createElement('a'); a.href = 'index.html'; a.textContent = 'Back to the start screen (Woodland)';
    inner.append(h, p, a);
    box.appendChild(inner);
    document.body.appendChild(box);
  }

  // Links: a tap on any same-site page link carries the project (capture phase, before the page's
  // own handlers read the link's href).
  if (!isMain) {
    document.addEventListener('click', event => {
      const link = event.target?.closest?.('a[href]');
      if (!link) return;
      const next = url(link.getAttribute('href'));
      if (next !== link.getAttribute('href')) link.setAttribute('href', next);
    }, true);
  }

  const api = {
    MAIN, MAIN_NAME, KEY,
    id, isMain, missing,
    name: entry?.name || (isMain ? MAIN_NAME : id),
    url, list, find, create, rename, remove,
    hold, badge, notice,
    held: () => held
  };
  window.SideScrollProject = api;

  if (isMain) return;
  hold();
  badge();
  if (missing) {
    notice('No such project', `This device has no project “${requested}”. It may have been deleted, or made on another device.`);
    return;
  }
  // project-store.js (next) takes over from here. Without it, nothing may run in this project.
  setTimeout(() => {
    if (window.SideScrollProjectStore) return;
    notice(`${api.name} can’t be opened yet`, 'Projects other than Woodland need project storage, which arrives in the next update. Nothing has been changed.');
  }, 0);
})();
