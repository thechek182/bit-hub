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

  let showHidden = false;
  async function loadProjects() {
    const list = await window.hub.listProjects(showHidden);
    const current = await window.hub.currentProject();
    const box = $('projectList');
    box.innerHTML = '';
    if (!list.length) { box.appendChild(el('div', 'empty', 'No projects yet. Name a video above to start one.')); return; }
    const table = el('table');
    const head = el('tr');
    ['Project', 'Recording', 'Owner', 'Created', ''].forEach(h => head.appendChild(el('th', null, h)));
    table.appendChild(head);
    list.forEach(p => {
      const tr = el('tr'); tr.dataset.folder = p.folder;
      if (p.folder === current) tr.classList.add('current');
      const nm = el('td', 'name'); const pick = el('button', 'pickproj', p.name); pick.title = p.folder === current ? 'This is the project every tool is working on.' : 'Work on this project. Every tool switches to it.';
      pick.addEventListener('click', async () => { await window.hub.setCurrentProject(p.folder); });
      nm.appendChild(pick); if (p.folder === current) nm.appendChild(el('span', 'curtag', 'working on this')); tr.appendChild(nm);
      const rec = el('td', 'rec');
      if (p.recordings.length) { rec.textContent = p.recordings[0] + (p.recordings.length > 1 ? ' +' + (p.recordings.length - 1) + ' more' : ''); rec.title = p.recordings.join('\n'); }
      else { const add = el('button', null, 'Add recording'); add.addEventListener('click', () => addRecording(p.folder, null, rec)); rec.appendChild(add); rec.appendChild(el('div', 'drophint', 'or drag the file onto this row')); }
      tr.appendChild(rec);
      tr.appendChild(el('td', null, p.owner ? cap(p.owner) : 'Unknown'));
      tr.appendChild(el('td', null, p.created ? new Date(p.created).toLocaleDateString() : 'Unknown'));
      const td = el('td');
      if (p.recordings.length) { const more = el('button', 'ghost', 'Add another'); more.addEventListener('click', () => addRecording(p.folder, null, rec)); td.appendChild(more); td.appendChild(document.createTextNode(' ')); }
      const sh = el('button', 'ghost', 'Share'); sh.title = 'Pack this project into one file to send to the others.';
      sh.addEventListener('click', async () => {
        copyCell = rec; copyVerb = 'Packing'; const r = await window.hub.shareProject(p.folder); copyCell = null; copyVerb = 'Copying';
        $('newMsg').textContent = r.ok ? 'Packed. Send that file to the others (Google Drive works). They click "Open shared project".' : (r.cancelled ? '' : r.error);
        loadProjects();
      });
      td.appendChild(sh); td.appendChild(document.createTextNode(' '));
      if (p.hidden) { tr.classList.add('hiddenproj'); const un = el('button', 'ghost', 'Bring back'); un.addEventListener('click', async () => { await window.hub.unhideProject(p.folder); loadProjects(); }); td.appendChild(un); td.appendChild(document.createTextNode(' ')); }
      else { const rm = el('button', 'ghost danger', 'Remove'); rm.title = 'Hide this project, or delete it. You will be asked which.'; rm.addEventListener('click', async () => { const r = await window.hub.removeProject(p.folder); if (!r.ok && !r.cancelled) $('newMsg').textContent = r.error; else if (r.ok) $('newMsg').textContent = r.hidden ? 'Hidden. Its files are still on this PC.' : 'Sent to the Recycle Bin.'; loadProjects(); }); td.appendChild(rm); td.appendChild(document.createTextNode(' ')); }
      const b = el('button', 'ghost', 'Open folder');
      b.addEventListener('click', () => window.hub.openProject(p.folder));
      td.appendChild(b); tr.appendChild(td);
      tr.addEventListener('dragover', (e) => { e.preventDefault(); tr.classList.add('drop'); });
      tr.addEventListener('dragleave', () => tr.classList.remove('drop'));
      tr.addEventListener('drop', (e) => { e.preventDefault(); tr.classList.remove('drop'); const f = e.dataTransfer.files[0]; if (!f || /\.bithub$/i.test(f.name)) return; e.stopPropagation(); addRecording(p.folder, f, rec); });
      table.appendChild(tr);
    });
    box.appendChild(table);
    const tg = el('button', 'link showhidden', showHidden ? 'Stop showing hidden projects' : 'Show hidden projects'); tg.addEventListener('click', () => { showHidden = !showHidden; loadProjects(); }); box.appendChild(tg);
  }
  let copyCell = null, copyVerb = 'Copying';
  async function openShared(file) {
    $('newMsg').textContent = 'Opening...'; copyVerb = 'Opening';
    const r = await window.hub.openShared(file); copyVerb = 'Copying';
    if (r.ok) $('newMsg').textContent = (r.updated ? 'Updated "' : 'Opened "') + r.name + '" from ' + cap(r.sharedBy || 'someone') + '.' + (r.hasRecording ? '' : ' It came without the recording: click "Add recording" on it.');
    else $('newMsg').textContent = r.cancelled ? '' : r.error;
    loadProjects();
  }
  $('openShared').addEventListener('click', () => openShared(null));
  async function addRecording(folder, file, cell) {
    copyCell = cell; cell.textContent = file ? 'Starting...' : '';
    const r = await window.hub.addRecording(folder, file);
    copyCell = null;
    if (!r.ok && !r.cancelled) $('newMsg').textContent = r.error; else $('newMsg').textContent = '';
    loadProjects();
  }
  window.hub.onCopyProgress((p) => { const t = copyVerb + '... ' + Math.floor(100 * p.done / Math.max(1, p.size)) + '%'; if (copyCell) copyCell.textContent = t; else if (copyVerb === 'Opening') $('newMsg').textContent = t; });
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f && /\.bithub$/i.test(f.name)) openShared(f); });
  window.hub.onProjectChanged(() => loadProjects());
  $('newProject').addEventListener('submit', async (e) => {
    e.preventDefault();
    const r = await window.hub.createProject($('newName').value);
    $('newMsg').textContent = r.ok ? '' : r.error;
    if (r.ok) { $('newName').value = ''; await window.hub.setCurrentProject(r.folder); loadProjects(); $('newMsg').textContent = 'Project made. Now add its recording below.'; }
  });

  let senseTimers = [];
  async function loadTools() {
    const reg = await window.hub.listTools();
    const box = $('toolList');
    box.innerHTML = '';
    senseTimers.forEach(clearInterval); senseTimers = [];
    const built = reg.tools.filter(t => t.status === 'ready').length;
    $('toolCount').textContent = built + ' of ' + reg.tools.length + ' built';
    reg.stages.forEach(stage => {
      const tools = reg.tools.filter(t => t.stage === stage && !t.conductor);
      if (!tools.length) return;
      const h = el('h2', 'stagehead', stage); box.appendChild(h);
      const sense = reg.tools.find(t => t.conductor && t.stage === stage && t.status === 'ready');
      if (sense) {   // A conductor (BiT Sense, BiT Form) is not one of the tools: it runs the ones below. It sits beside the heading.
        const b = el('button', 'sensebtn', sense.name); b.title = sense.job; const st = el('span', 'sensestate', '');
        b.addEventListener('click', () => window.hub.openTool(sense.id)); h.appendChild(b); h.appendChild(st);
        const paint = async () => { const cur = await window.hub.currentProject(); const r = await window.hub[sense.id].summary(cur); b.className = 'sensebtn s-' + r.state; st.textContent = cur ? (r.text ? r.text + ' for "' + cur + '"' : '') : 'Pick a project on the Projects screen'; };
        paint(); senseTimers.push(setInterval(paint, 8000)); window.addEventListener('focus', paint);
      }
      const grid = el('div', 'tiles'); const behind = el('div', 'tiles');
      tools.forEach(t => {
        const tile = el('div', 'tile');
        if (t.status === 'ready') { const ic = el('img', 'ticon'); ic.src = '../tools/' + t.id + '/icon.svg'; ic.alt = ''; tile.appendChild(ic); }
        tile.appendChild(el('div', 't', t.name));
        tile.appendChild(el('div', 'j', t.job));
        tile.appendChild(el('span', 'tag' + (t.status === 'ready' ? ' ready' : ''), t.status === 'ready' ? 'Open  v' + t.version : 'Not built yet'));
        if (t.status === 'ready') { tile.classList.add('open'); tile.tabIndex = 0; tile.addEventListener('click', () => window.hub.openTool(t.id)); tile.addEventListener('keydown', (e) => { if (e.key === 'Enter') window.hub.openTool(t.id); }); }
        (t.behind && t.status === 'ready' ? behind : grid).appendChild(tile);
      });
      box.appendChild(grid);
      if (behind.children.length) {   // tools another tool runs for you: still there, still openable, out of the way
        const owner = reg.tools.find(t => t.id === tools.find(x => x.behind).behind); const d = el('details', 'behind'); const names = [...behind.querySelectorAll('.t')].map(n => n.textContent);
        d.appendChild(el('summary', null, (owner ? owner.name : 'Another tool') + ' runs ' + names.slice(0, -1).join(', ') + (names.length > 1 ? ' and ' : '') + names[names.length - 1] + ' for you. Open one by hand')); d.appendChild(behind); box.appendChild(d);
      }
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
  // Publish: development copy only.
  async function drawPublish() {
    const r = await window.hub.published();
    if (!r) return;
    $('pub').hidden = false;
    if (r.busy) return;
    const behind = !r.published || r.published !== r.onDisk;
    $('pubState').textContent = r.published ? 'Everyone has v' + r.published : 'Could not read what is published';
    $('pubGo').hidden = !behind;
    $('pubGo').textContent = 'Publish v' + r.onDisk;
  }
  $('pubGo').addEventListener('click', async () => {
    $('pubGo').hidden = true; $('pubState').textContent = 'Starting...';
    const r = await window.hub.publish();
    if (r.ok) { $('pubState').textContent = 'Published v' + r.version; setTimeout(drawPublish, 4000); }
    else if (r.cancelled) drawPublish();
    else { $('pubState').textContent = r.error; $('pubGo').hidden = false; }
  });
  window.hub.onPublishLog((line) => { $('pubState').textContent = line; });
  drawPublish();
  // Utilities: the AI Handbook
  async function loadHandbook() {
    const r = await window.hub.handbook(); if (!r) return;
    $('hbDir').textContent = r.projectsDir; $('hbText').textContent = r.text;
    $('hbCopy').onclick = async () => { try { await navigator.clipboard.writeText(r.starter); $('hbMsg').textContent = 'Copied. Paste it into your Claude chat.'; } catch (e) { $('hbMsg').textContent = 'Could not copy. Open the handbook file and tell Claude to read it.'; } };
    $('hbOpen').onclick = () => window.hub.openHandbook();
  }
  loadHandbook();
  $('check').addEventListener('click', () => checkUpdate(false));
  window.addEventListener('focus', () => checkUpdate(true));
  setTimeout(() => checkUpdate(true), 5000);

  // ---- Crew ----
  const crew = { since: 0, ready: false, timer: null, me: null, names: {} };
  const ago = (ms) => {
    const m = Math.round(ms / 60000);
    if (m < 1) return 'just now';
    if (m < 60) return m + ' min ago';
    const h = Math.round(m / 60);
    if (h < 24) return h + (h === 1 ? ' hour ago' : ' hours ago');
    const d = Math.round(h / 24);
    return d + (d === 1 ? ' day ago' : ' days ago');
  };
  function crewPeople(people, now) {
    const box = $('crewPeople'); box.innerHTML = '';
    const table = el('table'); const head = el('tr');
    ['Who', 'Status', 'Last seen', 'Version'].forEach(t => head.appendChild(el('th', null, t)));
    table.appendChild(head);
    people.forEach(p => {
      const online = p.lastSeen && (now - p.lastSeen) < 75000;
      const tr = el('tr');
      tr.appendChild(el('td', 'name', cap(p.name) + (p.name === crew.me ? ' (you)' : '')));
      const st = el('td'); st.appendChild(el('span', 'pill ' + (online ? 'on' : 'off'), online ? 'Connected' : (p.lastSeen ? 'Away' : 'Never connected'))); tr.appendChild(st);
      tr.appendChild(el('td', null, online ? 'Now' : (p.lastSeen ? ago(now - p.lastSeen) : 'Not yet')));
      tr.appendChild(el('td', null, p.version ? 'v' + p.version : 'Unknown'));
      table.appendChild(tr);
    });
    box.appendChild(table);
  }
  function crewAdd(messages) {
    const box = $('crewThread');
    const empty = box.querySelector('.empty'); if (empty && messages.length) empty.remove();
    let fromOthers = false;
    messages.forEach(m => {
      if (m.id <= crew.since) return;
      crew.since = m.id;
      const row = el('div', 'line' + (m.from === crew.me ? ' mine' : ''));
      const meta = el('div', 'meta');
      meta.appendChild(el('span', 'from', cap(m.from)));
      meta.appendChild(el('span', 'at', new Date(m.at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })));
      row.appendChild(meta); row.appendChild(el('div', 'text', m.text));
      box.appendChild(row);
      if (m.from !== crew.me) fromOthers = true;
    });
    if (messages.length) box.scrollTop = box.scrollHeight;
    return fromOthers;
  }
  async function crewTick() {
    clearTimeout(crew.timer);
    const first = !crew.ready;
    const r = await window.hub.crewSync(crew.since);
    if (r.ok) {
      crew.me = r.me;
      $('crewSetup').innerHTML = ''; $('crewMain').hidden = false;
      $('crewState').textContent = 'Connected as ' + cap(r.me);
      crewPeople(r.people, r.now);
      if (first && !r.messages.length) { $('crewThread').innerHTML = ''; $('crewThread').appendChild(el('div', 'empty', 'No messages yet.')); }
      const others = crewAdd(r.messages);
      if (others && !first && !$('view-crew').classList.contains('on')) $('crewDot').classList.add('show');
      crew.ready = true;
    } else if (r.code === 'nopass' || r.code === 401 || r.code === 'mismatch') {
      crew.ready = false; crewSetup(r.code === 'nopass' ? '' : r.error); return;
    } else {
      $('crewState').textContent = r.error;
    }
    crew.timer = setTimeout(crewTick, document.hasFocus() ? 6000 : 30000);
  }
  async function crewSetup(message) {
    clearTimeout(crew.timer);
    const st = await window.hub.crewStatus();
    const box = $('crewSetup'); box.innerHTML = ''; $('crewMain').hidden = true; $('crewState').textContent = '';
    if (!st.configured) { box.appendChild(el('div', 'empty', 'Crew is not set up yet.')); return; }
    if (st.hasPass && !message) { crewTick(); return; }
    const form = el('form', 'new');
    const input = el('input'); input.type = 'password'; input.placeholder = 'Paste your crew pass'; input.autocomplete = 'off';
    const btn = el('button', null, 'Connect'); btn.type = 'submit';
    const msg = el('span', 'msg', message || '');
    form.appendChild(input); form.appendChild(btn); form.appendChild(msg);
    form.addEventListener('submit', async (e) => {
      e.preventDefault(); msg.textContent = 'Checking...';
      const r = await window.hub.crewSetPass(input.value);
      if (r.ok) { crew.since = 0; crew.ready = false; $('crewThread').innerHTML = ''; crewTick(); } else msg.textContent = r.error;
    });
    box.appendChild(el('div', 'hint', 'Each of us has a personal crew pass. Trevor sends you yours. It is entered once on this PC.'));
    box.appendChild(form);
  }
  $('crewForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = $('crewText').value.trim(); if (!text) return;
    $('crewMsg').textContent = '';
    const r = await window.hub.crewSend(text);
    if (r.ok) { $('crewText').value = ''; crewAdd([r.message]); } else $('crewMsg').textContent = r.error;
  });
  document.querySelectorAll('.nav').forEach(n => n.addEventListener('click', () => { if (n.dataset.view === 'crew') $('crewDot').classList.remove('show'); }));
  window.addEventListener('focus', () => { if (crew.ready) crewTick(); });
  $('user').addEventListener('change', () => setTimeout(() => crewSetup(''), 500));
  crewSetup('');

  const start = location.hash.replace('#', '');
  if (['projects', 'tools', 'crew', 'changelog'].includes(start)) show(start);
  loadInfo(); loadProjects(); loadTools(); loadChangelog();
})();
