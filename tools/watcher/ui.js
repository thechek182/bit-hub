// Watcher's screen. Shows what the picture was doing, with the stills, so a person can judge each quiet stretch.
(function () {
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const cap = (x) => String(x || '').charAt(0).toUpperCase() + String(x || '').slice(1);
  const clock = (t) => { t = Math.max(0, Math.floor(t)); const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0'); };
  const api = window.hub.watcher;
  const WHY = { quiet: 'Nobody talking', laugh: 'Laugh', loud: 'Loud moment', changed: 'Screen froze or came back', regular: 'Every 30 seconds' };
  const S = { projects: [], folder: null, view: 'quiet', player: null, stopAt: null, onProgress: null };
  const body = () => $('wtBody');
  const note = (t) => { $('wtNote').textContent = t || ''; };

  async function refresh() {
    const st = await api.status();
    $('wtVersion').textContent = 'v' + st.version;
    $('twWho').textContent = st.user ? 'Editing as ' + cap(st.user) : 'Choose who is editing in BiT Hub first';
    S.projects = await api.projects();
    const sel = $('wtProject'); const keep = S.folder || st.lastProject; sel.innerHTML = '';
    if (!S.projects.length) { const o = el('option', null, 'No projects yet'); o.value = ''; sel.appendChild(o); }
    S.projects.forEach((p) => { const o = el('option', null, p.name + (p.hasLayer ? '  (watched)' : '')); o.value = p.folder; sel.appendChild(o); });
    if (keep && S.projects.some((p) => p.folder === keep)) sel.value = keep;
    S.folder = sel.value || null;
    if (st.busy) return;
    openProject(st);
  }
  function explain(title, text, button, fn) {
    const box = el('div', 'empty ls-start'); box.appendChild(el('h2', null, title)); box.appendChild(el('div', null, text));
    if (button) { const b = el('button', null, button); b.addEventListener('click', fn); box.appendChild(b); }
    body().innerHTML = ''; body().appendChild(box);
  }
  async function openProject(st) {
    note(''); if (S.player) S.player.pause();
    st = st || await api.status();
    const p = S.projects.find((x) => x.folder === S.folder);
    if (!p) return explain('No project yet', 'In the BiT Hub window, go to Projects, make a project and add its recording. Then come back.');
    if (p.hasLayer) { const r = await api.load(p.folder); if (r.ok) return show(r, p); }
    if (!p.hasRecording) return explain('Add the recording for "' + p.name + '" first', 'Watcher needs the video. Add it on the Projects screen in BiT Hub, then come back.');
    if (!st.engineReady) return explain('Open Mumble once first', 'Mumble sets up the parts Watcher needs. Open Mumble from BiT Hub, let its setup finish, then come back.');
    explain('Watch "' + p.name + '"', 'Watcher goes through the picture of the whole recording. It measures where the screen is moving and where it is frozen, and it saves a still of every moment that matters: every stretch where nobody talks, every laugh and every loud moment.'
      + (p.hasListener ? '' : ' Listener has not run on this project yet, so Watcher does not know where those moments are. Run Listener first for a much more useful result.')
      + ' It takes about a minute. Everything stays in the project folder on this PC.', 'Watch', () => run(p));
  }
  async function run(p) {
    body().innerHTML = ''; note('');
    const card = el('div', 'mm-card'); card.appendChild(el('h2', null, 'Watching "' + p.name + '"'));
    const stage = el('div', null, 'Starting...'); card.appendChild(stage);
    const bar = el('div', 'mm-progress'); const fill = el('div'); bar.appendChild(fill); card.appendChild(bar);
    const cancel = el('button', 'ghost', 'Stop'); cancel.addEventListener('click', () => api.cancel()); card.appendChild(cancel);
    body().appendChild(card);
    S.onProgress = (m) => { if (m.event === 'stage') stage.textContent = m.text; else if (m.event === 'progress') fill.style.width = Math.round(m.done * 100) + '%'; };
    const r = await api.run(p.folder); S.onProgress = null;
    await refresh(); if (!r.ok && !r.cancelled) note(r.error);
  }
  api.onProgress((m) => { if (S.onProgress) S.onProgress(m); });

  function play(from, to) {
    const p = S.player; if (!p) { note('The recording is not in this project, so it cannot be played.'); return; }
    p.currentTime = Math.max(0, from); S.stopAt = to; p.play().catch(() => {});
    const w = () => { if (S.stopAt == null) return; if (p.currentTime >= S.stopAt) { p.pause(); S.stopAt = null; return; } requestAnimationFrame(w); }; requestAnimationFrame(w);
  }

  function show(r, p) {
    const L = r.layer; const b = body(); b.innerHTML = '';
    const work = el('div', 'mm-work');
    const left = el('div', 'mm-left');
    if (r.mediaUrl) { const v = el('video'); v.src = r.mediaUrl; v.controls = true; v.preload = 'metadata'; left.appendChild(v); S.player = v; } else S.player = null;
    const q = L.summary.quietByPicture || {}; const quietN = L.quiet.length;
    const stats = el('div', 'mm-stats');
    [['Stills saved', L.summary.stills], ['Quiet, screen moving', q.moving || 0], ['Quiet, screen frozen', (q.frozen || 0) + (q['mostly frozen'] || 0)], ['Frozen in total', clock(L.summary.frozenSeconds || 0)]].forEach(([k, v]) => { const d = el('div', 'mm-stat'); d.appendChild(el('b', null, String(v))); d.appendChild(el('span', null, k)); stats.appendChild(d); });
    left.appendChild(stats);
    const facts = el('div', 'mm-legend');
    if (quietN) facts.appendChild(el('div', null, (quietN === 1 ? 'Nobody talks for one stretch, and the screen was ' + (q.moving ? 'moving' : 'frozen') + ' in it.' : 'Of the ' + quietN + ' stretches where nobody talks, the screen was moving in ' + (q.moving || 0) + '.') + ' Quiet does not mean nothing is happening.'));
    else facts.appendChild(el('div', null, 'Listener had not run when Watcher did, so there are no quiet stretches, laughs or loud moments to show. Run Listener, then click "Watch again".'));
    facts.appendChild(el('div', null, 'Watcher measures the picture. It does not understand it. "Moving" means something on screen changed, not that it was interesting. On this recording it looked about every ' + (L.summary.secondsBetweenLooks || 0).toFixed(1) + ' seconds.'));
    left.appendChild(facts);
    const row = el('div', 'wt-btns');
    const again = el('button', 'ghost', 'Watch again'); again.addEventListener('click', () => run(p)); row.appendChild(again);
    const open = el('button', 'ghost', 'Open the stills folder'); open.addEventListener('click', () => api.showStills(p.folder)); row.appendChild(open);
    left.appendChild(row);
    work.appendChild(left);

    const right = el('div', 'mm-right');
    if (r.stale) right.appendChild(el('div', 'ls-stale', 'Listener ran again after Watcher did. Click "Watch again" to bring the stills up to date.'));
    if (!r.haveStills) right.appendChild(el('div', 'ls-stale', 'The stills are not on this PC (they are not included when a project is shared). Click "Watch again" to make them.'));
    // the whole recording: frozen stretches, and how much the picture was moving
    const tl = el('div', 'ls-timeline');
    const lane = (name) => { const l = el('div', 'ls-lane'); l.appendChild(el('span', 'ls-lane-name', name)); const t = el('div', 'ls-track'); l.appendChild(t); tl.appendChild(l); return t; };
    const mv = lane('Movement'); const max = Math.max(0.05, ...L.curve);
    L.curve.forEach((c, i) => { const m = el('span', 'wt-bar'); m.style.left = (100 * i * L.curveStep / L.duration) + '%'; m.style.width = (100 * L.curveStep / L.duration) + '%'; m.style.height = Math.max(4, Math.round(100 * c / max)) + '%'; mv.appendChild(m); });
    const fz = lane('Frozen');
    L.scenes.filter((s) => s.kind === 'frozen').forEach((s) => { const m = el('button', 'ls-mark deadair'); m.style.left = (100 * s.start / L.duration) + '%'; m.style.width = 'max(3px, ' + (100 * (s.end - s.start) / L.duration) + '%)'; m.title = clock(s.start) + '  frozen for ' + Math.round(s.end - s.start) + ' seconds'; m.addEventListener('click', () => play(s.start - 1, s.end + 1)); fz.appendChild(m); });
    const qt = lane('Nobody talking');
    L.quiet.forEach((g) => { const m = el('button', 'ls-mark ' + (g.picture === 'moving' ? 'loud' : 'deadair')); m.style.left = (100 * g.start / L.duration) + '%'; m.style.width = 'max(3px, ' + (100 * (g.end - g.start) / L.duration) + '%)'; m.title = clock(g.start) + '  ' + Math.round(g.end - g.start) + ' s, screen ' + g.picture; m.addEventListener('click', () => play(g.start - 2, g.end + 1)); qt.appendChild(m); });
    right.appendChild(tl);

    const filters = el('div', 'mm-filters');
    const views = [['quiet', 'Nobody talking'], ['laugh', 'Laughs'], ['loud', 'Loud moments'], ['changed', 'Screen changes'], ['all', 'Every still']];
    views.forEach(([k, t]) => { const ch = el('button', 'chip f' + (k === S.view ? ' on' : ''), t); ch.addEventListener('click', () => { S.view = k; filters.querySelectorAll('.chip.f').forEach((x) => x.classList.toggle('on', x === ch)); draw(); }); filters.appendChild(ch); });
    const shown = el('span', 'hint'); filters.appendChild(shown); right.appendChild(filters);
    const list = el('div', 'ls-list wt-list'); right.appendChild(list);
    const said = (a, z) => r.lines.filter((ln) => ln.end > a && ln.start < z).map((ln) => cap(ln.speaker) + ': ' + ln.text).join('  ');
    const img = (file, t) => { const i = el('img', 'wt-still'); i.loading = 'lazy'; i.src = r.stillsUrl + file; i.alt = ''; i.title = clock(t) + '  (click to play from here)'; i.addEventListener('click', () => play(t - 1, t + 6)); return i; };
    function draw() {
      list.innerHTML = ''; const frag = document.createDocumentFragment(); let n = 0;
      if (S.view === 'quiet') {
        L.quiet.slice().sort((x, y) => (y.end - y.start) - (x.end - x.start)).forEach((g) => {
          n++; const row = el('div', 'wt-row');
          const head = el('div', 'wt-head');
          const t = el('button', 't', clock(g.start)); t.addEventListener('click', () => play(g.start - 2, g.end + 1)); head.appendChild(t);
          head.appendChild(el('span', 'ls-how', Math.round(g.end - g.start) + ' s quiet'));
          head.appendChild(el('span', 'ls-kind ' + (g.picture === 'moving' ? 'loud' : 'deadair'), 'screen ' + g.picture));
          const mid = (g.start + g.end) / 2; const sc = (r.scenes || []).find((s) => s.start <= mid && mid < s.end);
          if (sc) { head.appendChild(el('b', 'wt-scene', sc.title)); }
          const before = said(g.start - 8, g.start), after = said(g.end, g.end + 8);
          row.appendChild(head);
          if (sc) row.appendChild(el('div', 'wt-said', 'On screen: ' + sc.onScreen));
          if (before) row.appendChild(el('div', 'wt-said', 'Before: ' + before));
          const strip = el('div', 'wt-strip'); if (r.haveStills) g.stills.forEach((f) => { const s = L.stills.find((x) => x.file === f); if (s) strip.appendChild(img(f, s.t)); }); row.appendChild(strip);
          if (after) row.appendChild(el('div', 'wt-said', 'After: ' + after));
          frag.appendChild(row);
        });
        shown.textContent = n + (n === 1 ? ' quiet stretch' : ' quiet stretches, longest first');
      } else {
        const grid = el('div', 'wt-grid');
        L.stills.filter((s) => S.view === 'all' || s.why.includes(S.view)).forEach((s) => {
          n++; const cell = el('div', 'wt-cell'); if (r.haveStills) cell.appendChild(img(s.file, s.t));
          cell.appendChild(el('div', 'wt-cap', clock(s.t) + '  ' + s.why.map((w) => WHY[w] || w).join(', '))); grid.appendChild(cell);
        });
        frag.appendChild(grid); shown.textContent = n + (n === 1 ? ' still' : ' stills');
      }
      if (!n) frag.appendChild(el('div', 'empty', 'Nothing of this kind.'));
      list.appendChild(frag);
    }
    draw();
    work.appendChild(right); b.appendChild(work);
  }

  async function checkForUpdate() {
    const r = await window.hub.checkUpdate(false); const bar = $('twUpdate'); if (!bar) return;
    if (!(r.newer && r.state === 'ready') || bar.dataset.later === r.available) { bar.hidden = true; return; }
    if (bar.dataset.shown === r.available) return;
    bar.dataset.shown = r.available; bar.innerHTML = ''; bar.hidden = false;
    bar.appendChild(el('span', null, 'An update is ready (BiT Hub v' + r.available + '). Restart to get it.'));
    const go = el('button', null, 'Restart now'); const later = el('button', 'ghost', 'Later'); const msg = el('span', 'msg');
    go.addEventListener('click', async () => { const st = await api.status(); if (st.busy) { msg.textContent = 'Watcher is working. Restart when it has finished, or stop it first.'; return; } window.hub.restart(); });
    later.addEventListener('click', () => { bar.dataset.later = r.available; bar.hidden = true; });
    bar.appendChild(go); bar.appendChild(later); bar.appendChild(msg);
  }
  $('wtProject').addEventListener('change', (e) => { S.folder = e.target.value || null; api.remember(S.folder); openProject(); });
  window.addEventListener('focus', checkForUpdate); setInterval(checkForUpdate, 60000); checkForUpdate();
  refresh();
})();
