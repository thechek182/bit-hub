// BiT Hub - hub screens
(function () {
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const cap = (s) => s ? s.charAt(0).toUpperCase() + s.slice(1) : '';

  function show(view) {
    document.querySelectorAll('.view').forEach(v => v.classList.toggle('on', v.id === 'view-' + view));
    document.querySelectorAll('.nav').forEach(n => n.classList.toggle('on', n.dataset.view === view));
  }
  document.querySelectorAll('.nav').forEach(n => n.addEventListener('click', () => show(n.dataset.view)));

  async function loadInfo() {
    const info = await window.hub.info();
    $('ver').textContent = 'v' + info.version;
    $('dir').textContent = info.projectsDir;
    const sel = $('user');
    sel.innerHTML = '';
    if (!info.user) { const o = el('option', null, 'Choose...'); o.value = ''; sel.appendChild(o); }
    info.people.forEach(p => { const o = el('option', null, cap(p)); o.value = p; sel.appendChild(o); });
    sel.value = info.user || '';
    sel.classList.toggle('unset', !info.user);
  }
  $('user').addEventListener('change', async (e) => { if (e.target.value) await window.hub.setUser(e.target.value); loadInfo(); });
  $('changeDir').addEventListener('click', async () => { const r = await window.hub.chooseProjectsDir(); if (r.ok) { loadInfo(); loadProjects(); } });

  async function loadProjects() {
    const list = await window.hub.listProjects();
    const box = $('projectList');
    box.innerHTML = '';
    if (!list.length) { box.appendChild(el('div', 'empty', 'No projects yet. Name a video above to start one.')); return; }
    const table = el('table');
    const head = el('tr');
    ['Project', 'Owner', 'Created', 'Edit plan', ''].forEach(h => head.appendChild(el('th', null, h)));
    table.appendChild(head);
    list.forEach(p => {
      const tr = el('tr');
      tr.appendChild(el('td', 'name', p.name));
      tr.appendChild(el('td', null, p.owner ? cap(p.owner) : 'Unknown'));
      tr.appendChild(el('td', null, p.created ? new Date(p.created).toLocaleDateString() : 'Unknown'));
      tr.appendChild(el('td', null, p.instructions === 1 ? '1 instruction' : p.instructions + ' instructions'));
      const td = el('td'); const b = el('button', 'ghost', 'Open folder');
      b.addEventListener('click', () => window.hub.openProject(p.folder));
      td.appendChild(b); tr.appendChild(td);
      table.appendChild(tr);
    });
    box.appendChild(table);
  }
  $('newProject').addEventListener('submit', async (e) => {
    e.preventDefault();
    const r = await window.hub.createProject($('newName').value);
    $('newMsg').textContent = r.ok ? '' : r.error;
    if (r.ok) { $('newName').value = ''; loadProjects(); }
  });

  async function loadTools() {
    const reg = await window.hub.listTools();
    const box = $('toolList');
    box.innerHTML = '';
    const built = reg.tools.filter(t => t.status === 'ready').length;
    $('toolCount').textContent = built + ' of ' + reg.tools.length + ' built';
    reg.stages.forEach(stage => {
      const tools = reg.tools.filter(t => t.stage === stage);
      if (!tools.length) return;
      box.appendChild(el('h2', null, stage));
      const grid = el('div', 'tiles');
      tools.forEach(t => {
        const tile = el('div', 'tile');
        tile.appendChild(el('div', 't', t.name));
        tile.appendChild(el('div', 'j', t.job));
        tile.appendChild(el('span', 'tag' + (t.status === 'ready' ? ' ready' : ''), t.status === 'ready' ? 'Ready' : 'Not built yet'));
        grid.appendChild(tile);
      });
      box.appendChild(grid);
    });
  }

  async function loadChangelog() {
    const text = await window.hub.changelog();
    const box = $('changelog');
    box.innerHTML = '';
    let ul = null;
    text.split(/\r?\n/).forEach(line => {
      if (line.startsWith('## ')) { box.appendChild(el('h2', null, line.slice(3))); ul = el('ul'); box.appendChild(ul); }
      else if (line.startsWith('- ') && ul) ul.appendChild(el('li', null, line.slice(2)));
    });
    if (!box.children.length) box.appendChild(el('div', 'empty', 'No changelog found.'));
  }

  let updTimer = null;
  async function checkUpdate(quiet) {
    const r = await window.hub.checkUpdate(!quiet);
    const box = $('upd');
    box.innerHTML = '';
    clearTimeout(updTimer);
    if (r.newer && r.state === 'ready') {
      box.appendChild(el('div', 'ready', 'v' + r.available + ' is ready'));
      const b = el('button', null, 'Restart now');
      b.addEventListener('click', () => window.hub.restart());
      box.appendChild(b);
    } else if (r.state === 'downloading') {
      box.appendChild(el('div', 'ready', 'Downloading v' + r.available + '...'));
      updTimer = setTimeout(() => checkUpdate(true), 3000);
    } else if (!quiet) {
      box.appendChild(el('div', null, r.error ? 'Could not check: ' + r.error : 'You have the latest version.'));
      updTimer = setTimeout(() => { box.innerHTML = ''; }, 6000);
    }
  }
  $('check').addEventListener('click', () => checkUpdate(false));
  window.addEventListener('focus', () => checkUpdate(true));
  setTimeout(() => checkUpdate(true), 5000);

  const start = location.hash.replace('#', '');
  if (['projects', 'tools', 'changelog'].includes(start)) show(start);
  loadInfo(); loadProjects(); loadTools(); loadChangelog();
})();
