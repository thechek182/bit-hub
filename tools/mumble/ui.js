// Mumble - the screen. Everything it does goes through window.hub.mumble (see preload.js).
(function () {
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const cap = (s) => s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
  const clock = (x) => { const h = Math.floor(x / 3600), m = Math.floor(x % 3600 / 60), s = Math.floor(x % 60); return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0'); };
  const api = window.hub.mumble;
  const ROLE_LABEL = { trevor: 'Trevor', brandon: 'Brandon', amanda: 'Amanda', game: 'Game audio', mix: 'Full mix', ignore: 'Ignore' };
  const S = { projects: [], folder: null, file: null, probe: null, data: null, kept: {}, filter: 'all', query: '', rows: {}, player: null, follow: true };

  const body = () => $('mmBody');
  function note(text) { $('mmNote').textContent = text || ''; }

  async function refresh() {
    const st = await api.status();
    $('mmVersion').textContent = 'v' + st.version + (st.engine ? (st.engine.gpuCount > 0 ? ' - graphics card' : ' - processor') : '');
    S.projects = await api.projects();
    const sel = $('mmProject'); const keep = S.folder; sel.innerHTML = '';
    if (!S.projects.length) { const o = el('option', null, 'No projects yet'); o.value = ''; sel.appendChild(o); }
    S.projects.forEach((p) => { const o = el('option', null, p.name + (p.hasTranscript ? '  (transcribed)' : '')); o.value = p.folder; sel.appendChild(o); });
    if (keep && S.projects.some((p) => p.folder === keep)) sel.value = keep;
    S.folder = sel.value || null;
    if (!st.engineReady) return showSetup(st);
    if (st.busy === 'run') return;
    openProject();
  }

  // ---- first-time setup ----
  function showSetup(st) {
    body().innerHTML = '';
    const card = el('div', 'mm-card');
    card.appendChild(el('h2', null, 'Set up Mumble'));
    card.appendChild(el('div', 'hint', 'Mumble does its listening on this PC, so nothing you record leaves it. That needs a speech engine, which Mumble downloads and installs by itself the first time. One click, a few minutes, about 2 GB of disk space. You do not need to install anything yourself.'));
    const btn = el('button', null, 'Set up Mumble'); card.appendChild(btn);
    const msg = el('span', 'msg'); msg.style.marginLeft = '12px'; card.appendChild(msg);
    const log = el('div', 'mm-log'); card.appendChild(log);
    const off = api.onLog((line) => { log.textContent += line + '\n'; log.scrollTop = log.scrollHeight; });
    btn.addEventListener('click', async () => {
      btn.disabled = true; msg.textContent = 'Working...'; log.textContent = '';
      const r = await api.setup();
      btn.disabled = false;
      if (r.ok) { off(); refresh(); return; }
      msg.textContent = r.error;
      if (r.code === 'nopython') {
        log.textContent += '\nWhat to do: install Python yourself, then click Set up Mumble again.\n1. Click "Get Python" below. A web page opens.\n2. Download and run the installer.\n3. On its first screen, tick "Add python.exe to PATH", then click Install Now.\n';
        if (!card.querySelector('.getpy')) { const g = el('button', 'ghost getpy', 'Get Python'); g.style.marginLeft = '10px'; g.addEventListener('click', () => api.openPythonSite()); btn.after(g); }
      }
    });
    body().appendChild(card);
  }

  // ---- choosing a recording and tagging tracks ----
  async function openProject() {
    body().innerHTML = ''; note('');
    const p = S.projects.find((x) => x.folder === S.folder);
    if (!p) { body().appendChild(el('div', 'empty', 'Create a project on the Projects screen first.')); return; }
    if (p.hasTranscript) { const r = await api.load(p.folder); if (r.ok) return showTranscript(r); }
    if (!p.recordings.length) { body().appendChild(el('div', 'empty', 'This project has no recording yet. Put one in its "source" folder, then come back.')); return; }
    showTracks(p, p.recordings[0]);
  }

  async function showTracks(p, file) {
    body().innerHTML = ''; S.file = file;
    const card = el('div', 'mm-card');
    card.appendChild(el('h2', null, 'Who is on each track'));
    if (p.recordings.length > 1) {
      const pick = el('select'); p.recordings.forEach((f) => { const o = el('option', null, f); o.value = f; pick.appendChild(o); }); pick.value = file;
      pick.addEventListener('change', () => showTracks(p, pick.value)); card.appendChild(pick);
    } else card.appendChild(el('div', 'hint', file));
    const wait = el('div', 'hint', 'Listening to the recording...'); card.appendChild(wait);
    body().appendChild(card);
    const r = await api.probe({ folder: p.folder, file });
    if (S.file !== file || S.folder !== p.folder) return;
    if (!r.ok) { wait.textContent = r.error; wait.className = 'msg'; return; }
    S.probe = r; wait.textContent = 'Length ' + clock(r.duration) + '. Play each sample and say who it is. Mumble remembers this for next time.';
    const table = el('table', 'mm-tracks'); const head = el('tr');
    ['Track', 'Sounds like', 'Sample', 'Who'].forEach((h) => head.appendChild(el('th', null, h))); table.appendChild(head);
    const selects = {};
    r.tracks.forEach((t) => {
      const tr = el('tr');
      tr.appendChild(el('td', 'name', 'Track ' + (t.index + 1)));
      tr.appendChild(el('td', null, t.guess === 'voice' ? 'One voice' : (t.guess === 'silent' ? 'Silent' : 'Constant sound')));
      const a = el('td'); if (t.sampleUrl) { const au = el('audio'); au.controls = true; au.preload = 'none'; au.src = t.sampleUrl; a.appendChild(au); } else a.textContent = 'None'; tr.appendChild(a);
      const w = el('td'); const sel = el('select');
      Object.keys(ROLE_LABEL).forEach((k) => { const o = el('option', null, ROLE_LABEL[k]); o.value = k; sel.appendChild(o); });
      sel.value = (r.savedRoles && r.savedRoles[t.index]) || (t.guess === 'voice' ? '' : (t.guess === 'silent' ? 'ignore' : 'mix'));
      if (!sel.value) { const o = el('option', null, 'Choose...'); o.value = ''; sel.insertBefore(o, sel.firstChild); sel.value = ''; }
      selects[t.index] = sel; w.appendChild(sel); tr.appendChild(w); table.appendChild(tr);
    });
    card.appendChild(table);
    const opts = el('div', 'mm-opts');
    const q = el('div'); q.appendChild(el('label', null, 'Quality')); const qs = el('select');
    [['fast', 'Fast'], ['best', 'Best (slower)']].forEach(([v, t]) => { const o = el('option', null, t); o.value = v; qs.appendChild(o); }); q.appendChild(qs); opts.appendChild(q);
    const v = el('div'); v.appendChild(el('label', null, 'Words it should know (game name, in-jokes), separated by commas')); const vi = el('input'); vi.type = 'text'; vi.maxLength = 400; v.appendChild(vi); opts.appendChild(v);
    const go = el('button', null, 'Transcribe'); opts.appendChild(go);
    card.appendChild(opts);
    const msg = el('div', 'msg'); msg.style.marginTop = '10px'; card.appendChild(msg);
    go.addEventListener('click', async () => {
      const roles = {}; let missing = false;
      Object.keys(selects).forEach((i) => { if (!selects[i].value) missing = true; roles[i] = selects[i].value; });
      if (missing) { msg.textContent = 'Say who is on every track first. Use Ignore for one you do not need.'; return; }
      showRunning(p, { folder: p.folder, file, roles, trackCount: r.tracks.length, quality: qs.value, vocab: vi.value });
    });
  }

  async function showRunning(p, opts) {
    body().innerHTML = '';
    const card = el('div', 'mm-card');
    card.appendChild(el('h2', null, 'Transcribing'));
    const stage = el('div', 'hint', 'Starting...'); card.appendChild(stage);
    const bar = el('div', 'mm-progress'); const fill = el('div'); bar.appendChild(fill); card.appendChild(bar);
    const eta = el('div', 'hint', ''); card.appendChild(eta);
    const stop = el('button', 'ghost', 'Stop'); card.appendChild(stop);
    body().appendChild(card);
    const began = Date.now();
    const off = api.onProgress((ev) => {
      if (ev.event === 'stage') stage.textContent = ev.text;
      if (ev.event === 'note') eta.textContent = ev.text;
      if (ev.event === 'device') stage.textContent = 'Using the ' + (ev.device === 'cuda' ? 'graphics card' : 'processor') + '.';
      if (ev.event === 'progress' && ev.phase === 'transcribe') {
        const overall = ((ev.trackNumber - 1) + ev.share) / ev.trackCount;
        fill.style.width = Math.round(overall * 100) + '%';
        const spent = (Date.now() - began) / 1000;
        if (overall > 0.03) eta.textContent = Math.round(overall * 100) + '% done, about ' + clock(spent / overall - spent) + ' left';
      }
    });
    stop.addEventListener('click', () => api.cancel());
    const r = await api.run(opts);
    off();
    if (!r.ok) { stage.textContent = r.error; stage.className = 'msg'; stop.textContent = 'Back'; stop.onclick = () => refresh(); return; }
    await refresh();
    note('Done in ' + clock(r.summary.seconds) + '. ' + r.summary.words + ' words, ' + r.summary.unsure + ' to check.');
  }

  // ---- the transcript ----
  function stats() {
    const segs = S.data.segments; let words = 0, unsure = 0;
    segs.forEach((s) => s.words.forEach((w) => { words++; if (w.p < 0.5) unsure++; }));
    return { lines: segs.length, words, unsure, kept: Object.keys(S.kept).length };
  }
  function drawStats() {
    const st = stats(); const box = $('mmStats'); box.innerHTML = '';
    [['Lines', st.lines], ['Words', st.words], ['To check', st.unsure], ['Must-keep', st.kept]].forEach(([k, v]) => { const d = el('div', 'mm-stat'); d.appendChild(el('b', null, String(v))); d.appendChild(el('span', null, k)); box.appendChild(d); });
  }
  function fillWords(row, seg) {
    const txt = row.querySelector('.txt'); txt.innerHTML = '';
    if (seg.kind !== 'speech') txt.appendChild(el('span', 'tag2', seg.kind));
    if (seg.overlap) txt.appendChild(el('span', 'tag2', 'talking over'));
    seg.words.forEach((w, i) => {
      const sp = el('span', 'w' + (w.p < 0.5 ? ' unsure' : '') + (w.by ? ' fixed' : '') + (w.auto ? ' auto' : ''), w.w);
      sp.title = w.by ? 'Fixed by ' + cap(w.by) + ' (was "' + w.was + '")' : (w.auto ? 'Corrected automatically (was "' + w.was + '")' : (w.p < 0.5 ? 'Mumble is not sure about this word. Click to fix it.' : 'Click to fix'));
      sp.addEventListener('click', () => editWord(row, seg, i, sp));
      txt.appendChild(sp); txt.appendChild(document.createTextNode(' '));
    });
  }
  function editWord(row, seg, i, sp) {
    const input = el('input'); input.type = 'text'; input.value = seg.words[i].w; input.maxLength = 80;
    sp.replaceWith(input); input.focus(); input.select();
    let done = false;
    const finish = async (save) => {
      if (done) return; done = true;
      if (!save || input.value.trim() === seg.words[i].w) { fillWords(row, seg); return; }
      const r = await api.editWord({ folder: S.folder, segId: seg.id, index: i, to: input.value });
      if (!r.ok) { note(r.error); fillWords(row, seg); return; }
      Object.assign(seg, r.seg); fillWords(row, seg); drawStats();
      note(r.remembered ? 'Fixed, and Mumble will correct that word by itself next time.' : 'Fixed.');
    };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') finish(true); if (e.key === 'Escape') finish(false); });
    input.addEventListener('blur', () => finish(true));
  }
  function visible(seg) {
    if (S.filter === 'unsure' && !seg.words.some((w) => w.p < 0.5)) return false;
    if (S.filter === 'kept' && !S.kept[seg.id]) return false;
    if (S.filter === 'sounds' && seg.kind === 'speech') return false;
    if (['trevor', 'brandon', 'amanda'].includes(S.filter) && seg.speaker !== S.filter) return false;
    if (S.query && !seg.text.toLowerCase().includes(S.query)) return false;
    return true;
  }
  function applyFilter() {
    let shown = 0;
    S.data.segments.forEach((seg) => { const v = visible(seg); S.rows[seg.id].hidden = !v; if (v) shown++; });
    $('mmShown').textContent = shown === S.data.segments.length ? '' : shown + ' of ' + S.data.segments.length + ' lines';
  }
  function showTranscript(r) {
    S.data = r.transcript; S.kept = r.kept || {}; S.rows = {}; S.filter = 'all'; S.query = '';
    const b = body(); b.innerHTML = '';
    const work = el('div', 'mm-work');
    const left = el('div', 'mm-left');
    let player = null;
    if (r.mediaUrl) { player = el(r.isVideo ? 'video' : 'audio'); player.controls = true; player.preload = 'metadata'; player.src = r.mediaUrl; left.appendChild(player); }
    else left.appendChild(el('div', 'empty', 'The recording is no longer in the source folder, so lines cannot be played.'));
    S.player = player;
    const st = el('div', 'mm-stats'); st.id = 'mmStats'; left.appendChild(st);
    const who = Object.keys(S.data.speakers).map((k) => cap(S.data.speakers[k]) + ' on track ' + (Number(k) + 1)).join(', ');
    left.appendChild(el('div', 'mm-legend', who + '. ' + (S.data.device === 'cuda' ? 'Graphics card' : 'Processor') + ', ' + (S.data.model === 'small.en' ? 'Fast' : 'Best') + ' quality. Underlined words are ones Mumble was unsure of. Click any word to fix it; click a time to play from there.'));
    const actions = el('div', 'mm-bar');
    const again = el('button', 'ghost', 'Transcribe again'); const srt = el('button', 'ghost', 'Export subtitles'); const txt = el('button', 'ghost', 'Export script');
    actions.appendChild(again); actions.appendChild(srt); actions.appendChild(txt); left.appendChild(actions);
    again.addEventListener('click', () => { const p = S.projects.find((x) => x.folder === S.folder); if (p && p.recordings.length) showTracks(p, S.data.source && p.recordings.includes(S.data.source) ? S.data.source : p.recordings[0]); else note('The recording is no longer in the source folder.'); });
    srt.addEventListener('click', async () => { const x = await api.export({ folder: S.folder, kind: 'srt' }); note(x.ok ? 'Saved to the project\'s renders folder.' : x.error); });
    txt.addEventListener('click', async () => { const x = await api.export({ folder: S.folder, kind: 'txt' }); note(x.ok ? 'Saved to the project\'s renders folder.' : x.error); });
    work.appendChild(left);

    const right = el('div', 'mm-right');
    const filters = el('div', 'mm-filters');
    const search = el('input'); search.type = 'text'; search.placeholder = 'Search the transcript'; filters.appendChild(search);
    const speakers = [...new Set(S.data.segments.map((s) => s.speaker))];
    const chips = [['all', 'All'], ['unsure', 'To check'], ['kept', 'Must-keep'], ['sounds', 'Sounds']].concat(speakers.map((s) => [s, cap(s)]));
    chips.forEach(([k, t]) => { const c = el('button', 'chip' + (k === 'all' ? ' on' : ''), t); c.addEventListener('click', () => { S.filter = k; filters.querySelectorAll('.chip').forEach((x) => x.classList.toggle('on', x === c)); applyFilter(); }); filters.appendChild(c); });
    const shown = el('span', 'hint'); shown.id = 'mmShown'; shown.style.margin = '0 0 0 8px'; filters.appendChild(shown);
    search.addEventListener('input', () => { S.query = search.value.trim().toLowerCase(); applyFilter(); });
    right.appendChild(filters);
    const script = el('div', 'mm-script');
    const frag = document.createDocumentFragment();
    S.data.segments.forEach((seg) => {
      const row = el('div', 'mm-line ' + seg.kind + (S.kept[seg.id] ? ' kept' : ''));
      const t = el('button', 't', clock(seg.start)); t.title = 'Play from here';
      t.addEventListener('click', () => { if (S.player) { S.player.currentTime = Math.max(0, seg.start - 0.15); S.player.play(); } });
      row.appendChild(t);
      row.appendChild(el('span', 'spk ' + seg.speaker, cap(seg.speaker)));
      row.appendChild(el('span', 'txt'));
      const k = el('button', 'keep', S.kept[seg.id] ? 'Kept' : 'Keep'); k.title = 'Mark this line as must-keep. It goes in the cut no matter what.';
      k.addEventListener('click', async () => { const x = await api.toggleKeep({ folder: S.folder, segId: seg.id }); if (!x.ok) { note(x.error || 'Could not save.'); return; } if (x.kept) S.kept[seg.id] = x.by; else delete S.kept[seg.id]; row.classList.toggle('kept', x.kept); k.textContent = x.kept ? 'Kept' : 'Keep'; drawStats(); });
      row.appendChild(k);
      fillWords(row, seg); S.rows[seg.id] = row; frag.appendChild(row);
    });
    if (!S.data.segments.length) frag.appendChild(el('div', 'empty', 'Mumble did not find any speech on the tracks you tagged. Use "Transcribe again" to check who is on each track.'));
    script.appendChild(frag); right.appendChild(script); work.appendChild(right); b.appendChild(work);
    drawStats();
    if (player) {
      const starts = S.data.segments.map((s) => s.start); let last = [];
      player.addEventListener('timeupdate', () => {
        const t = player.currentTime; let lo = 0, hi = starts.length;
        while (lo < hi) { const m = (lo + hi) >> 1; if (starts[m] <= t) lo = m + 1; else hi = m; }
        const now = [];
        for (let i = Math.max(0, lo - 8); i < lo; i++) { const s = S.data.segments[i]; if (s.end >= t - 0.1) now.push(s.id); }
        if (now.join() === last.join()) return;
        last.forEach((id) => S.rows[id] && S.rows[id].classList.remove('now'));
        now.forEach((id) => S.rows[id].classList.add('now'));
        last = now;
        const first = now.length && S.rows[now[0]];
        if (first && !first.hidden && !player.paused && !script.matches(':hover')) first.scrollIntoView({ block: 'center', behavior: 'smooth' });
      });
    }
  }

  window.Mumble = {
    open: () => refresh(),
    init: () => { $('mmProject').addEventListener('change', (e) => { S.folder = e.target.value || null; openProject(); }); }
  };
})();
