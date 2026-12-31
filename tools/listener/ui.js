// Listener's screen. Shows what the engine found on a timeline and in a list. Click anything to hear it.
(function () {
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const cap = (x) => String(x || '').charAt(0).toUpperCase() + String(x || '').slice(1);
  const clock = (t) => { t = Math.max(0, Math.floor(t)); const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0'); };
  const api = window.hub.listener;
  const TYPES = [['laugh', 'Laughs'], ['deadair', 'Nobody talking'], ['loud', 'Loud moments'], ['swear', 'Swears']];
  const NAME = { laugh: 'Laugh', deadair: 'Quiet', loud: 'Loud', swear: 'Swear' };
  const S = { projects: [], folder: null, layer: null, filter: 'all', sort: 'time', player: null, stopAt: null, rows: {} };
  const body = () => $('lsBody');
  const note = (t) => { $('lsNote').textContent = t || ''; };

  async function refresh() {
    const st = await api.status();
    $('lsVersion').textContent = 'v' + st.version;
    $('twWho').textContent = st.user ? 'Editing as ' + cap(st.user) : 'Choose who is editing in BiT Hub first';
    S.projects = await api.projects();
    const sel = $('lsProject'); const keep = S.folder || st.lastProject; sel.innerHTML = '';
    if (!S.projects.length) { const o = el('option', null, 'No projects yet'); o.value = ''; sel.appendChild(o); }
    S.projects.forEach((p) => { const o = el('option', null, p.name + (p.hasLayer ? '  (listened)' : '')); o.value = p.folder; sel.appendChild(o); });
    if (keep && S.projects.some((p) => p.folder === keep)) sel.value = keep;
    S.folder = sel.value || null;
    if (st.busy) return;
    openProject(st);
  }

  function explain(title, text, button, fn) {
    const box = el('div', 'empty ls-start');
    box.appendChild(el('h2', null, title)); box.appendChild(el('div', null, text));
    if (button) { const b = el('button', null, button); b.addEventListener('click', fn); box.appendChild(b); }
    body().innerHTML = ''; body().appendChild(box); return box;
  }

  async function openProject(st) {
    note(''); stop();
    st = st || await api.status();
    const p = S.projects.find((x) => x.folder === S.folder);
    if (!p) return explain('No project yet', 'In the BiT Hub window, go to Projects, make a project and add its recording. Then run Mumble on it. Listener comes after Mumble.');
    if (p.hasLayer) { const r = await api.load(p.folder); if (r.ok) return show(r); }
    if (!p.hasTranscript) return explain('Run Mumble on "' + p.name + '" first', 'Listener uses Mumble\'s transcript to find the laughs and the swears, and to know whose microphone is whose. Open Mumble from BiT Hub, transcribe this project, then come back.');
    if (!p.hasRecording) return explain('The recording is missing', 'This project has a transcript but not its recording. Add the recording on the Projects screen in BiT Hub, then come back.');
    if (!st.engineReady) return explain('Open Mumble once first', 'Mumble sets up the parts Listener needs. Open Mumble from BiT Hub, let its setup finish, then come back.');
    explain('Listen to "' + p.name + '"', 'Listener goes through the whole recording and finds four things: the laughs, the stretches where nobody talks, the loud moments, and the swears. It takes about a minute and changes nothing in your recording or transcript.', 'Listen', () => run(p));
  }

  async function run(p) {
    body().innerHTML = ''; note('');
    const card = el('div', 'mm-card'); card.appendChild(el('h2', null, 'Listening to "' + p.name + '"'));
    const stage = el('div', null, 'Starting...'); card.appendChild(stage);
    const bar = el('div', 'mm-progress'); const fill = el('div'); bar.appendChild(fill); card.appendChild(bar);
    const cancel = el('button', 'ghost', 'Stop'); cancel.addEventListener('click', () => api.cancel()); card.appendChild(cancel);
    body().appendChild(card);
    S.onProgress = (m) => { if (m.event === 'stage') { stage.textContent = m.text; fill.style.width = '0'; } else if (m.event === 'progress') fill.style.width = Math.round(m.done * 100) + '%'; };
    const r = await api.run(p.folder); S.onProgress = null;
    if (!r.ok) { await refresh(); if (!r.cancelled) note(r.error); return; }
    await refresh();
  }
  api.onProgress((m) => { if (S.onProgress) S.onProgress(m); });

  // ---- playing one moment ----
  function stop() { if (S.player) { S.player.pause(); } S.stopAt = null; document.querySelectorAll('.ls-row.playing, .ls-mark.playing').forEach((x) => x.classList.remove('playing')); }
  function play(ev) {
    const p = S.player; if (!p) { note('The recording is not in this project, so moments cannot be played. Add it on the Projects screen in BiT Hub.'); return; }
    const was = S.playing === ev.id && !p.paused; stop(); if (was) { S.playing = null; return; }
    const lead = ev.type === 'deadair' ? 2 : 1.5; const tail = ev.type === 'deadair' ? Math.min(ev.end - ev.start, 6) + 1 : (ev.end - ev.start) + 1.5;
    p.currentTime = Math.max(0, ev.start - lead); S.stopAt = ev.start + tail; S.playing = ev.id;
    if (S.rows[ev.id]) { S.rows[ev.id].classList.add('playing'); S.rows[ev.id].scrollIntoView({ block: 'nearest' }); }
    const mk = document.querySelector('.ls-mark[data-id="' + ev.id + '"]'); if (mk) mk.classList.add('playing');
    p.play().catch(() => {});
    const watch = () => { if (S.stopAt == null || S.playing !== ev.id) return; if (p.currentTime >= S.stopAt) { stop(); S.playing = null; return; } requestAnimationFrame(watch); };
    requestAnimationFrame(watch);
  }

  // ---- results ----
  function show(r) {
    const L = S.layer = r.layer; S.rows = {}; S.filter = 'all'; S.sort = 'time';
    const b = body(); b.innerHTML = '';
    const work = el('div', 'mm-work');
    const left = el('div', 'mm-left');
    if (r.mediaUrl) { const v = el(r.isVideo ? 'video' : 'audio'); v.src = r.mediaUrl; v.controls = true; v.preload = 'metadata'; left.appendChild(v); S.player = v; }
    else { S.player = null; left.appendChild(el('div', 'empty', 'The recording is not in this project, so moments cannot be played.')); }
    const c = L.summary.counts || {}; const stats = el('div', 'mm-stats');
    [['Laughs', c.laugh || 0], ['Nobody talking', clock(L.summary.deadAirSeconds || 0)], ['Loud moments', c.loud || 0], ['Swears', c.swear || 0]].forEach(([k, v]) => { const d = el('div', 'mm-stat'); d.appendChild(el('b', null, String(v))); d.appendChild(el('span', null, k)); stats.appendChild(d); });
    left.appendChild(stats);
    const facts = el('div', 'mm-legend');
    const share = Math.round(100 * (L.summary.deadAirShare || 0));
    facts.appendChild(el('div', null, 'Nobody talking: ' + (c.deadair || 0) + ' stretches of ' + L.settings.deadAirSeconds + ' seconds or more, ' + share + '% of the ' + clock(L.duration) + ' recording. That only means the mics were quiet. Something may well be happening on screen. Watcher shows what.'));
    const words = Object.entries(L.summary.swearWords || {}).sort((x, y) => y[1] - x[1]).map(([w, n]) => w + ' ' + n).join(', ');
    if (words) facts.appendChild(el('div', null, 'Swears: ' + words + '.' + (L.summary.firstStrongSwear != null ? ' First strong one at ' + clock(L.summary.firstStrongSwear) + '.' : '')));
    facts.appendChild(el('div', null, 'Laughs come from Mumble\'s transcript, so a laugh Mumble missed is missed here too.'));
    left.appendChild(facts);
    const again = el('button', 'ghost', 'Listen again'); again.title = 'Run Listener again, for example after correcting the transcript in Mumble.';
    again.addEventListener('click', () => run(S.projects.find((x) => x.folder === S.folder))); left.appendChild(again);
    work.appendChild(left);

    const right = el('div', 'mm-right');
    if (r.stale) right.appendChild(el('div', 'ls-stale', 'The transcript was changed in Mumble after Listener ran. Click "Listen again" to bring the laughs and swears up to date.'));
    // timeline: one lane per kind of moment, the whole recording left to right
    const tl = el('div', 'ls-timeline');
    TYPES.forEach(([type, label]) => {
      const lane = el('div', 'ls-lane'); lane.appendChild(el('span', 'ls-lane-name', label)); const track = el('div', 'ls-track');
      L.events.filter((e) => e.type === type).forEach((e) => {
        const m = el('button', 'ls-mark ' + type); m.dataset.id = e.id;
        m.style.left = (100 * e.start / L.duration) + '%'; m.style.width = 'max(3px, ' + (100 * (e.end - e.start) / L.duration) + '%)';
        m.title = clock(e.start) + '  ' + e.text; m.addEventListener('click', () => play(e)); track.appendChild(m);
      });
      lane.appendChild(track); tl.appendChild(lane);
    });
    const ticks = el('div', 'ls-lane ls-ticks'); ticks.appendChild(el('span', 'ls-lane-name', '')); const tt = el('div', 'ls-track');
    const step = L.duration > 3600 ? 600 : L.duration > 900 ? 300 : 60;
    for (let t = 0; t < L.duration; t += step) { const k = el('span', 'ls-tick', clock(t)); k.style.left = (100 * t / L.duration) + '%'; tt.appendChild(k); }
    ticks.appendChild(tt); tl.appendChild(ticks);
    right.appendChild(tl);

    const filters = el('div', 'mm-filters');
    [['all', 'All']].concat(TYPES).forEach(([k, t]) => { const ch = el('button', 'chip' + (k === 'all' ? ' on' : ''), t); ch.addEventListener('click', () => { S.filter = k; filters.querySelectorAll('.chip.f').forEach((x) => x.classList.toggle('on', x === ch)); draw(); }); ch.classList.add('f'); filters.appendChild(ch); });
    const sort = el('button', 'link', 'Show the biggest first'); sort.addEventListener('click', () => { S.sort = S.sort === 'time' ? 'size' : 'time'; sort.textContent = S.sort === 'time' ? 'Show the biggest first' : 'Show in time order'; draw(); });
    filters.appendChild(sort); const shown = el('span', 'hint'); filters.appendChild(shown);
    right.appendChild(filters);
    const list = el('div', 'ls-list'); right.appendChild(list);
    function draw() {
      list.innerHTML = ''; S.rows = {};
      let ev = L.events.filter((e) => S.filter === 'all' || e.type === S.filter);
      if (S.sort === 'size') ev = ev.slice().sort((x, y) => (y.type === x.type ? y.strength - x.strength : 0));
      shown.textContent = ev.length + (ev.length === 1 ? ' moment' : ' moments');
      if (!ev.length) list.appendChild(el('div', 'empty', 'Nothing of this kind was found.'));
      const frag = document.createDocumentFragment();
      ev.forEach((e) => {
        const row = el('div', 'ls-row ' + e.type);
        const t = el('button', 't', clock(e.start)); t.title = 'Play this moment'; t.addEventListener('click', () => play(e)); row.appendChild(t);
        row.appendChild(el('span', 'ls-kind ' + e.type, NAME[e.type]));
        row.appendChild(el('span', 'spk ' + (e.who.length === 1 ? e.who[0] : ''), e.who.length ? e.who.map(cap).join(' + ') : ''));
        const how = e.type === 'deadair' ? Math.round(e.end - e.start) + ' s' : e.type === 'loud' ? '+' + Math.round(e.strength) + ' dB' : e.type === 'swear' ? (e.strength === 2 ? 'strong' : 'mild') : (e.end - e.start).toFixed(1) + ' s';
        row.appendChild(el('span', 'ls-how', how));
        const txt = el('span', 'txt');
        if (e.type === 'swear') { const i = e.text.toLowerCase().indexOf(e.word); if (i >= 0) { txt.appendChild(document.createTextNode(e.text.slice(0, i))); txt.appendChild(el('b', null, e.text.slice(i, i + e.word.length))); txt.appendChild(document.createTextNode(e.text.slice(i + e.word.length))); } else txt.textContent = e.text; }
        else txt.textContent = e.type === 'loud' ? e.text : e.text;
        row.appendChild(txt);
        S.rows[e.id] = row; frag.appendChild(row);
      });
      list.appendChild(frag);
    }
    draw();
    work.appendChild(right); b.appendChild(work);
  }

  // ---- update bar (same as every tool window) ----
  async function checkForUpdate() {
    const r = await window.hub.checkUpdate(false); const bar = $('twUpdate'); if (!bar) return;
    if (!(r.newer && r.state === 'ready') || bar.dataset.later === r.available) { bar.hidden = true; return; }
    if (bar.dataset.shown === r.available) return;
    bar.dataset.shown = r.available; bar.innerHTML = ''; bar.hidden = false;
    bar.appendChild(el('span', null, 'An update is ready (BiT Hub v' + r.available + '). Restart to get it.'));
    const go = el('button', null, 'Restart now'); const later = el('button', 'ghost', 'Later'); const msg = el('span', 'msg');
    go.addEventListener('click', async () => { const st = await api.status(); if (st.busy) { msg.textContent = 'Listener is working. Restart when it has finished, or stop it first.'; return; } window.hub.restart(); });
    later.addEventListener('click', () => { bar.dataset.later = r.available; bar.hidden = true; });
    bar.appendChild(go); bar.appendChild(later); bar.appendChild(msg);
  }

  $('lsProject').addEventListener('change', (e) => { S.folder = e.target.value || null; api.remember(S.folder); openProject(); });
  window.addEventListener('focus', () => { checkForUpdate(); });
  setInterval(checkForUpdate, 60000); checkForUpdate();
  refresh();
})();
