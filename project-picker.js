/* SideScroll start screen → Menu → Projects (docs/PROJECTS_PLAN.md stage 1).
 * The list of projects (projects.js), with Open, New project, Rename and Delete. Woodland is always
 * first and can't be renamed or deleted. Opening a project goes to the start screen with
 * ?project=<id>; every link from there carries it. Making a project's storage, copying a character
 * into it and deleting its storage are project-store.js's (SideScrollProjectStore), when loaded.
 * Nothing is written until the author makes, renames or deletes a project.
 */
(() => {
  'use strict';
  const P = window.SideScrollProject;
  const openButton = document.getElementById('ss-projects-open');
  if (!P || !openButton) return;
  const store = () => window.SideScrollProjectStore || null;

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
.ss-projects-row{display:flex;align-items:center;gap:6px;padding:8px;border-radius:12px;background:rgba(255,255,255,.04);margin-top:6px}
.ss-projects-row.here{outline:2px solid #4c8a6c}
.ss-projects-name{flex:1;min-width:0}
.ss-projects-name strong{display:block;font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ss-projects-name small{opacity:.7;font-size:11px}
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
  const open = id => { location.href = P.url('index.html', id); };

  async function makeProject() {
    const name = prompt('Name of the new project:', 'New project');
    if (name === null) return;
    const entry = P.create(name);
    const s = store();
    if (!s?.setUp) {
      render(`“${entry.name}” is on the list. Opening projects arrives with project storage in the next update.`);
      return;
    }
    render(`Making “${entry.name}”…`);
    try {
      await s.setUp(entry.id);
      open(entry.id);
    } catch (error) {
      render(`Couldn’t make “${entry.name}”: ${error.message || error}`);
    }
  }
  function renameProject(p) {
    const name = prompt('Rename the project:', p.name);
    if (name === null) return;
    P.rename(p.id, name);
    render();
  }
  async function deleteProject(p) {
    const s = store();
    const backup = s?.backupUrl ? `\n\nTo keep a copy, open the project and make a Project Backup first.` : '';
    if (!confirm(`Delete “${p.name}” and everything in it from this phone? This can’t be undone.${backup}`)) return;
    try { await s?.forget?.(p.id); } catch (error) { render(`Couldn’t delete “${p.name}”: ${error.message || error}`); return; }
    P.remove(p.id);
    if (p.id === P.id) open(P.MAIN);
    else render(`“${p.name}” deleted.`);
  }

  function render(note = '') {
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
      row.className = `ss-projects-row${p.id === P.id ? ' here' : ''}`;
      const name = document.createElement('div');
      name.className = 'ss-projects-name';
      const strong = document.createElement('strong');
      strong.textContent = p.name;
      const small = document.createElement('small');
      small.textContent = p.main ? 'The woodland adventure · always here' : `Made ${when(p.created)}`;
      name.append(strong, small);
      row.appendChild(name);
      row.appendChild(p.id === P.id ? button('Open here', () => { sheet.hidden = true; }) : button('Open', () => open(p.id), 'primary'));
      if (!p.main) {
        row.appendChild(button('Rename', () => renameProject(p)));
        row.appendChild(button('Delete', () => deleteProject(p), 'danger'));
      }
      card.appendChild(row);
    }
    const p = document.createElement('p');
    p.className = 'ss-projects-note';
    p.textContent = note || 'Each project is its own game on the same tools. Woodland is never changed by the others.';
    card.appendChild(p);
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
