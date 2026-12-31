// Assembler's screen. One button: make the video from the parts kept in the Cutter.
(function () {
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const cap = (x) => String(x || '').charAt(0).toUpperCase() + String(x || '').slice(1);
  const clock = (t) => { t = Math.max(0, Math.round(t)); const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0'); };
  const size = (n) => (n >= 1073741824 ? (n / 1073741824).toFixed(1) + ' GB' : Math.max(1, Math.round(n / 1048576)) + ' MB');
  const api = window.hub.assembler;
  const S = { projects: [], folder: null, onProgress: null };
  const body = () => $('asBody');
  const note = (t) => { $('asNote').textContent = t || ''; };

  async function refresh(keepNote) {
    const st = await api.status();
    $('asVersion').textContent = 'v' + st.version;
    $('twWho').textContent = st.user ? 'Editing as ' + cap(st.user) : 'Choose who is editing in BiT Hub first';
    S.projects = await api.projects();
    const sel = $('asProject'); const keep = S.folder || st.lastProject; sel.innerHTML = '';
    if (!S.projects.length) { const o = el('option', null, 'No projects yet'); o.value = ''; sel.appendChild(o); }
    S.projects.forEach((p) => { const o = el('option', null, p.name + (p.parts ? '  (' + p.parts + (p.parts === 1 ? ' part kept)' : ' parts kept)') : '')); o.value = p.folder; sel.appendChild(o); });
    if (keep && S.projects.some((p) => p.folder === keep)) sel.value = keep;
    S.folder = sel.value || null;
    if (st.busy) return;
    openProject(keepNote);
  }

  async function openProject(keepNote) {
    if (!keepNote) note('');
    const b = body(); b.innerHTML = '';
    const p = S.projects.find((x) => x.folder === S.folder);
    if (!p) { const box = el('div', 'empty ct-start'); box.appendChild(el('h2', null, 'No project yet')); box.appendChild(el('div', null, 'In the BiT Hub window, go to Projects, make a project and add its recording. Mark the parts to keep in the Cutter. Then come back.')); b.appendChild(box); return; }
    const d = await api.load(p.folder);
    const card = el('div', 'mm-card as-card');
    card.appendChild(el('h2', null, 'Make the video for "' + p.name + '"'));
    let block = null;
    if (!d.recording) block = 'This project has no video recording. Add it on the Projects screen in BiT Hub.';
    else if (!d.parts.length) block = 'Nothing is picked yet. Send the board from Story Board, or mark parts to keep in the Cutter, then come back.';
    else if (!d.engineReady) block = 'Open Mumble once first. It sets up the parts Assembler needs.';
    if (block) card.appendChild(el('div', 'as-block', block));
    else {
      const stats = el('div', 'mm-stats'); [['Parts', d.parts.length], ['Length of the video', clock(d.seconds)], ['From', d.recording]].forEach(([k, v]) => { const s = el('div', 'mm-stat'); s.appendChild(el('b', null, String(v))); s.appendChild(el('span', null, k)); stats.appendChild(s); }); card.appendChild(stats);
      card.appendChild(el('div', 'mm-legend', (d.added && d.added.length ? 'Also going in, each in its section\'s place: ' + d.added.map((x) => x.part + ' (' + x.file + ')').join(', ') + '. ' : '') + 'Assembler joins the kept parts into one new video file, in the order Story Board sent them. A scene to make goes in once it has a file; until then it is left out. It uses the sound exactly as recorded (the first audio track). Your recording is not changed. If this PC has an NVIDIA graphics card it is used and the video is made quickly; otherwise expect roughly half the length of the video, or more on a slow PC.'));
      const go = el('button', null, 'Make the video'); go.addEventListener('click', () => run(p, d)); card.appendChild(go);
    }
    b.appendChild(card);
    const list = el('div', 'mm-card'); list.appendChild(el('h2', null, 'Videos made so far'));
    if (!d.renders.length) list.appendChild(el('div', 'hint', 'None yet.'));
    d.renders.forEach((r, i) => {
      const row = el('div', 'as-render');
      row.appendChild(el('span', 'name', r.name)); row.appendChild(el('span', 'hint', size(r.bytes) + ', ' + new Date(r.at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })));
      const play = el('button', 'ghost', 'Watch'); play.addEventListener('click', () => { let v = list.querySelector('video'); if (!v) { v = el('video'); v.controls = true; list.appendChild(v); } v.src = r.url; v.play().catch(() => {}); });
      const show = el('button', 'ghost', 'Show the file'); show.addEventListener('click', () => api.showRender({ folder: p.folder, name: r.name }));
      row.appendChild(play); row.appendChild(show); list.appendChild(row);
      if (i === 0 && S.justMade === r.name) row.classList.add('new');
    });
    b.appendChild(list);
  }

  async function run(p, d) {
    const b = body(); b.innerHTML = ''; note('');
    const card = el('div', 'mm-card'); card.appendChild(el('h2', null, 'Making the video for "' + p.name + '"'));
    const stage = el('div', null, 'Starting...'); card.appendChild(stage);
    const bar = el('div', 'mm-progress'); const fill = el('div'); bar.appendChild(fill); card.appendChild(bar);
    const info = el('div', 'hint'); card.appendChild(info);
    const cancel = el('button', 'ghost', 'Stop'); cancel.addEventListener('click', () => { if (confirm('Stop making this video? Nothing will be saved.')) api.cancel(); }); card.appendChild(cancel);
    b.appendChild(card);
    S.onProgress = (m) => {
      if (m.event === 'note') { S.notes = S.notes || []; const notes = S.notes; notes.push(m.text); note(notes.join(' ')); }
      else if (m.event === 'start') info.textContent = (m.encoder === 'h264_nvenc' ? 'Using the graphics card.' : 'Using the processor.') + ' ' + m.size + ', ' + Math.round(m.fps) + ' frames a second.';
      else if (m.event === 'progress') { fill.style.width = (m.done * 100).toFixed(1) + '%'; stage.textContent = 'Part ' + m.part + ' of ' + m.parts + '  -  ' + Math.round(m.done * 100) + '%' + (m.secondsLeft != null ? '  -  about ' + clock(m.secondsLeft) + ' left' : ''); }
    };
    const r = await api.run(p.folder); S.onProgress = null;
    if (r.ok) { S.justMade = r.name; note('Made "' + r.name + '" (' + clock(r.seconds) + ' long) in ' + clock(r.took) + '.'); await refresh(true); }
    else { await refresh(true); note(r.cancelled ? 'Stopped. Nothing was saved.' : r.error); }
  }
  api.onProgress((m) => { if (S.onProgress) S.onProgress(m); });

  async function checkForUpdate() {
    const r = await window.hub.checkUpdate(false); const bar = $('twUpdate'); if (!bar) return;
    if (!(r.newer && r.state === 'ready') || bar.dataset.later === r.available) { bar.hidden = true; return; }
    if (bar.dataset.shown === r.available) return;
    bar.dataset.shown = r.available; bar.innerHTML = ''; bar.hidden = false;
    bar.appendChild(el('span', null, 'An update is ready (BiT Hub v' + r.available + '). Restart to get it.'));
    const go = el('button', null, 'Restart now'); const later = el('button', 'ghost', 'Later'); const msg = el('span', 'msg');
    go.addEventListener('click', async () => { const st = await api.status(); if (st.busy) { msg.textContent = 'Assembler is making a video. Restart when it has finished, or stop it first.'; return; } window.hub.restart(); });
    later.addEventListener('click', () => { bar.dataset.later = r.available; bar.hidden = true; });
    bar.appendChild(go); bar.appendChild(later); bar.appendChild(msg);
  }
  $('asProject').addEventListener('change', (e) => { S.folder = e.target.value || null; api.remember(S.folder); openProject(); });
  window.addEventListener('focus', () => { checkForUpdate(); api.status().then((st) => { if (!st.busy && !S.onProgress) refresh(true); }); });
  setInterval(checkForUpdate, 60000); checkForUpdate();
  refresh();
})();
