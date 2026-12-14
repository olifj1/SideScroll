/* SideScroll start screen → Menu → Projects (docs/PROJECTS_PLAN.md stage 1).
 * The list of projects (projects.js), with Open, New project, Splash image, Rename and Delete; also the
 * project list's *Manage projects* (start-screen.js). Woodland is always first and can't be renamed or
 * deleted. Opening a project shows its splash (?project=<id>); every link from there carries it. Copy duplicates a project (not Woodland). Making a project's storage, copying a character
 * into it and deleting its storage are project-store.js's (SideScrollProjectStore), when loaded.
 * Nothing is written until the author makes, renames or deletes a project.
 */
(() => {
  'use strict';
  const P = window.SideScrollProject;
  const openButton = document.getElementById('ss-projects-open');
  if (!P || !openButton) return;
  // project-store.js makes and deletes a project's storage; the start screen loads it only when needed.
  let storeLoading = null;
  function loadStore() {
    if (window.SideScrollProjectStore) return Promise.resolve(window.SideScrollProjectStore);
    return storeLoading ||= new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'project-store.js?v=1.1.173';
      s.onload = () => resolve(window.SideScrollProjectStore);
      s.onerror = () => reject(Error('Project storage could not be loaded.'));
      document.head.appendChild(s);
    });
  }

  const current = document.getElementById('ss-projects-current');
  if (current) current.textContent = `${P.name} · switch or start a new game`;

  const css = document.createElement('style');
  css.textContent = `
.ss-projects{position:fixed;inset:0;z-index:2000;display:grid;place-items:center;padding:max(12px,env(safe-area-inset-top)) 12px max(12px,env(safe-area-inset-bottom));
  background:rgba(4,8,9,.62);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#eef2ef}
.ss-projects[hidden]{display:none}
.ss-projects-card{width:min(460px,100%);max-height:100%;overflow:auto;padding:14px;border-radius:18px;background:#141c1e;border:1px solid rgba(255,255,255,.16);
  box-shadow:0 18px 48px rgba(0,0,0,.4)}
.ss-projects-head{display:flex;align-items:center;gap:8px;margin-bottom:8px}
.ss-projects-head h2{flex:1;margin:0;font-size:17px}
.ss-projects button{font:inherit;font-size:13px;font-weight:700;border:0;border-radius:10px;padding:8px 11px;background:#2a3639;color:#eef2ef}
.ss-projects button.primary{background:#2f6b4f}
.ss-projects button.danger{background:#6b2f2f}
.ss-projects-row{display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:8px;border-radius:12px;background:rgba(255,255,255,.04);margin-top:6px}
.ss-projects-row.here{outline:2px solid #4c8a6c}
.ss-projects-name{flex:1;min-width:120px}
.ss-projects-name strong{display:block;font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ss-projects-name small{opacity:.7;font-size:11px}
.ss-projects-select{flex:1;min-width:0;font:inherit;font-size:14px;padding:7px;border-radius:9px;background:#0d1416;color:#eef2ef;border:1px solid rgba(255,255,255,.2)}
.ss-projects-note{margin:10px 2px 0;font-size:12px;opacity:.75;line-height:1.4}`;
  document.head.appendChild(css);

  const sheet = document.createElement('section');
  sheet.className = 'ss-projects';
  sheet.hidden = true;
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-modal', 'true');
  sheet.setAttribute('aria-label', 'Projects');
  document.body.appendChild(sheet);

  const button = (text, onClick, cls = '') => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    if (cls) b.className = cls;
    b.addEventListener('click', onClick);
    return b;
  };
  const when = ms => ms ? new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  const Start = window.SideScrollStartScreen; // start-screen.js
  const open = id => Start.choose(id);

  // New project: a name, then which of Woodland's two-legged characters to start with (a copy, with its
  // artwork, becomes the new project's Default player). Made from Woodland's start screen only.
  async function makeProject() {
    if (!P.isMain) { render('New projects are made from Woodland’s start screen (open Woodland first).'); return; }
    const name = prompt('Name of the new project:', 'New project');
    if (name === null) return;
    render('Getting ready…');
    let s, characters;
    try { s = await loadStore(); characters = await s.starterCharacters(); }
    catch (error) { render(`Couldn’t start a project: ${error.message || error}`); return; }
    const make = async character => {
      const entry = P.create(name);
      render(`Making “${entry.name}”…`);
      try {
        await s.setUp(entry.id, { character });
        open(entry.id);
      } catch (error) {
        try { await s.forget(entry.id); } catch (_) {}
        P.remove(entry.id);
        render(`Couldn’t make “${entry.name}”: ${error.message || error}`);
      }
    };
    if (characters.length < 2) { make(characters[0]?.id); return; }
    // Choose the character.
    render('', card => {
      const p = document.createElement('p');
      p.className = 'ss-projects-note';
      p.textContent = 'Start with a copy of which character? It becomes the new project’s player; Woodland keeps its own.';
      const select = document.createElement('select');
      select.className = 'ss-projects-select';
      for (const c of characters) select.add(new Option(c.name, c.id));
      select.value = s.defaultStarter(characters) || characters[0].id;
      const row = document.createElement('div');
      row.className = 'ss-projects-row';
      row.append(select, button('Make project', () => make(select.value), 'primary'), button('Cancel', () => render()));
      card.append(p, row);
    });
  }
  function renameProject(p) {
    const name = prompt('Rename the project:', p.name);
    if (name === null) return;
    P.rename(p.id, name);
    render();
  }
  async function duplicateProject(p) {
    const name = prompt('Name of the copy:', `${p.name} copy`);
    if (name === null) return;
    const entry = P.create(name);
    render(`Copying “${p.name}”…`);
    try {
      await (await loadStore()).duplicate(p.id, entry.id);
      render(`“${entry.name}” made — a copy of “${p.name}”.`);
    } catch (error) {
      try { await (await loadStore()).forget(entry.id); } catch (_) {}
      P.remove(entry.id);
      render(`Couldn’t copy “${p.name}”: ${error.message || error}`);
    }
  }
  async function deleteProject(p) {
    if (!confirm(`Delete “${p.name}” and everything in it from this phone? This can’t be undone.`)) return;
    try { await (await loadStore()).forget(p.id); } catch (error) { render(`Couldn’t delete “${p.name}”: ${error.message || error}`); return; }
    P.remove(p.id);
    if (p.id === P.id && !Start.choosing) location.href = 'index.html?choose=1';
    else render(`“${p.name}” deleted.`);
  }

  // A project's splash picture, from the phone's photos or files.
  function chooseSplash(p) {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.addEventListener('change', async () => {
      const file = input.files?.[0];
      if (!file) return;
      render('Saving the picture…');
      try { await Start.setSplash(p.id, file); splashChanged(p); }
      catch (error) { render(`Couldn’t use that picture: ${error.message || error}`); }
    });
    input.click();
  }
  async function resetSplash(p) {
    try { await Start.clearSplash(p.id); splashChanged(p); }
    catch (error) { render(`Couldn’t remove the picture: ${error.message || error}`); }
  }
  function splashChanged(p) {
    if (p.id === P.id && !Start.choosing) { location.reload(); return; }
    render(`Splash picture for “${p.name}” updated.`);
  }

  function render(note = '', extra = null) {
    Start.refresh(); // the list behind this sheet
    sheet.replaceChildren();
    const card = document.createElement('div');
    card.className = 'ss-projects-card';
    const head = document.createElement('div');
    head.className = 'ss-projects-head';
    const h = document.createElement('h2');
    h.textContent = 'Projects';
    head.append(h, button('New project', makeProject, 'primary'), button('Close', () => { sheet.hidden = true; }));
    card.appendChild(head);
    for (const p of P.list()) {
      const row = document.createElement('div');
      row.className = `ss-projects-row${p.id === P.id && !Start.choosing ? ' here' : ''}`;
      const name = document.createElement('div');
      name.className = 'ss-projects-name';
      const strong = document.createElement('strong');
      strong.textContent = p.name;
      const small = document.createElement('small');
      small.textContent = p.main ? 'The woodland adventure' : `Made ${when(p.created)}`;
      name.append(strong, small);
      row.appendChild(name);
      const here = p.id === P.id && !Start.choosing;
      row.appendChild(here ? button('Open here', () => { sheet.hidden = true; }) : button('Open', () => open(p.id), 'primary'));
      row.appendChild(button('Splash image', () => chooseSplash(p)));
      const reset = button('Default splash', () => resetSplash(p));
      reset.hidden = true;
      row.appendChild(reset);
      Start.splash(p.id).then(blob => { reset.hidden = !blob; });
      if (!p.main) {
        row.appendChild(button('Rename', () => renameProject(p)));
        row.appendChild(button('Copy', () => duplicateProject(p)));
        row.appendChild(button('Delete', () => deleteProject(p), 'danger'));
      }
      card.appendChild(row);
    }
    if (extra) extra(card);
    else {
      const p = document.createElement('p');
      p.className = 'ss-projects-note';
      p.textContent = note || 'Each project is its own game on the same tools. Woodland is never changed by the others.';
      card.appendChild(p);
    }
    sheet.appendChild(card);
  }

  openButton.addEventListener('click', () => {
    document.getElementById('ss-splash-menu')?.setAttribute('hidden', '');
    document.getElementById('ss-splash-menu-button')?.setAttribute('aria-expanded', 'false');
    document.getElementById('ss-splash-menu-button')?.classList.remove('active');
    render();
    sheet.hidden = false;
  });
  sheet.addEventListener('click', event => { if (event.target === sheet) sheet.hidden = true; });
})();
