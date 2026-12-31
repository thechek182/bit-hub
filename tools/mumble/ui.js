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
  function saved() { const b = $('mmSaved'); if (b) b.textContent = 'Saved ' + new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); }

  async function refresh() {
    const st = await api.status(); S.engine = st.engine;
    if (st.tuning) { if (st.tuning.fillers && st.tuning.fillers.length) FILLER = new Set(st.tuning.fillers); CHECK = Object.assign(CHECK, st.tuning.check); }
    $('mmVersion').textContent = 'v' + st.version + (st.engine ? (st.engine.gpuCount > 0 ? ' - runs on the graphics card' : ' - runs on the processor (slower)') : '');
    S.projects = await api.projects();
    const sel = $('mmProject'); const keep = S.folder || st.lastProject; sel.innerHTML = '';
    if (!S.projects.length) { const o = el('option', null, 'No projects yet'); o.value = ''; sel.appendChild(o); }
    S.projects.forEach((p) => { const o = el('option', null, p.name + (p.hasTranscript ? '  (transcribed)' : '')); o.value = p.folder; sel.appendChild(o); });
    if (keep && S.projects.some((p) => p.folder === keep)) sel.value = keep;
    S.folder = sel.value || null;
    if (S.folder && S.folder !== st.lastProject) api.remember(S.folder);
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
    if (!p) { body().appendChild(el('div', 'empty', 'No project yet. In the BiT Hub window, go to Projects, type the name of the video and click "New project". Then come back here.')); return; }
    if (p.hasTranscript) { const r = await api.load(p.folder); if (r.ok) return showTranscript(r); }
    if (!p.recordings.length) return showAdd(p);
    showTracks(p, p.recordings[0]);
  }

  // No recording yet: one button (or drag the file in) and the hub copies it to the right place.
  let copyMsg = null;
  window.hub.onCopyProgress((pr) => { if (copyMsg) copyMsg.textContent = 'Copying ' + pr.name + '... ' + Math.floor(100 * pr.done / Math.max(1, pr.size)) + '%'; });
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => e.preventDefault());
  function showAdd(p) {
    const box = el('div', 'empty mm-add');
    box.appendChild(el('h2', null, 'Add the recording for "' + p.name + '"'));
    box.appendChild(el('div', null, 'Choose the video you recorded, or drag it onto this window. Mumble copies it into the project for you.'));
    const b = el('button', null, 'Add recording'); box.appendChild(b);
    const msg = el('div', 'hint'); box.appendChild(msg);
    let busy = false;
    const go = async (file) => {
      if (busy) return; busy = true; b.disabled = true; msg.textContent = file ? 'Starting...' : '';
      copyMsg = msg;
      const r = await window.hub.addRecording(p.folder, file);
      busy = false; b.disabled = false; copyMsg = null;
      if (r.ok) { await refresh(); return; }
      msg.textContent = r.cancelled ? '' : r.error;
    };
    b.addEventListener('click', () => go(null));
    box.addEventListener('dragover', (e) => { e.preventDefault(); box.classList.add('drop'); });
    box.addEventListener('dragleave', () => box.classList.remove('drop'));
    box.addEventListener('drop', (e) => { e.preventDefault(); box.classList.remove('drop'); const f = e.dataTransfer.files[0]; if (f) go(f); });
    body().appendChild(box);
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
    const gpu = !!(S.engine && S.engine.gpuCount > 0);
    [['best', gpu ? 'Best (recommended)' : 'Best (slow on this PC)'], ['fast', gpu ? 'Fast (many more mistakes)' : 'Fast (recommended)']].forEach(([v, t]) => { const o = el('option', null, t); o.value = v; qs.appendChild(o); }); qs.value = gpu ? 'best' : 'fast'; q.appendChild(qs); opts.appendChild(q);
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
    segs.forEach((s) => { if (s.kind === 'bleed') return; s.words.forEach((w, i) => { words++; if (needsCheck(w, s, i)) unsure++; }); });
    return { lines: segs.filter((s) => s.kind !== 'bleed').length, words, unsure, kept: Object.keys(S.kept).length };
  }
  function drawStats() {
    const st = stats(); const box = $('mmStats'); box.innerHTML = '';
    [['Lines', st.lines], ['Words', st.words], ['To check', st.unsure], ['Must-keep', st.kept]].forEach(([k, v]) => { const d = el('div', 'mm-stat'); d.appendChild(el('b', null, String(v))); d.appendChild(el('span', null, k)); box.appendChild(d); });
  }
  // Words like "ugh" or "okay" are often unclear to Mumble and never matter. They are not counted as needing a check.
  let FILLER = new Set(['ugh', 'uh', 'um', 'oh', 'okay', 'yeah']);   // replaced by the tool's tuning file on start
  let CHECK = { firstWordBelow: 0.15, otherWordsBelow: 0.3, quietUnlessAbove: 0.9 };
  const bare = (w) => w.toLowerCase().replace(/[^a-z0-9']/g, '');
  // Drawn-out noises ("hahaha", "ooooh", "du du du") in any spelling.
  const NOISY = /^(?:(ha|he|ho|hee|heh)+h?|o+h+|a+h+|u+h+|e+w+|m+|h+m+|w+o+a*h*|y+e+a+h*|n+o+|a+w+|o+o+h*|u+g+h+|d[uo]+|la+|na+|da+|bo+m+|ba+m+)$/;
  const isFiller = (w) => { const b = bare(w.w); return b === '' || FILLER.has(b) || NOISY.test(b); };
  // What counts as "needs a check". Tuned on the Ultimate Drummer session:
  // - only real speech lines count, never laughs, sounds or filler words
  // - the model's confidence has to be properly low (under 30%), and lower still for the first word of a line,
  //   because the first word after a pause always scores low even when it is right
  // - a word with no sound near it counts unless the model was very sure
  // - a phrase speech models are known to invent always counts
  const needsCheck = (w, seg, i) => {
    if (w.by || w.ok || w.bleed || !seg || seg.kind !== 'speech' || isFiller(w)) return false;
    if (w.phantom || w.faint) return true;
    if (seg.words.length === 1 && w.p < (CHECK.oneWordLineBelow || 0)) return true;
    if (w.p < (i === 0 ? CHECK.firstWordBelow : CHECK.otherWordsBelow)) return true;
    return !!(w.quiet && w.p < CHECK.quietUnlessAbove);
  };
  const lineNeedsCheck = (seg) => seg.words.some((w, i) => needsCheck(w, seg, i));
  const isReaction = (seg) => seg.kind === 'reaction' || (seg.kind === 'speech' && seg.words.length > 0 && seg.words.length <= 4 && seg.words.every(isFiller));

  function fillWords(row, seg) {
    const txt = row.querySelector('.txt'); txt.innerHTML = '';
    const kind = seg.kind !== 'speech' ? seg.kind : (isReaction(seg) ? 'reaction' : null);
    row.classList.toggle('reaction', kind === 'reaction');
    row.classList.toggle('bleed', seg.kind === 'bleed'); row.classList.toggle('noise', !!seg.noiseBy);
    const nb = row.querySelector('.noisebtn'); if (nb) { nb.hidden = !(seg.kind === 'speech' || seg.noiseBy); nb.textContent = seg.noiseBy ? 'Undo noise' : 'Whole line is noise'; }
    if (kind) txt.appendChild(el('span', 'tag2', kind === 'bleed' ? 'mic bleed' : kind));
    if (seg.overlap && seg.kind !== 'bleed') txt.appendChild(el('span', 'tag2', 'talking over'));
    seg.words.forEach((w, i) => {
      const soft = w.p < 0.3 && isFiller(w); const chk = needsCheck(w, seg, i);
      const sp = el('span', 'w' + (chk ? ' unsure' : '') + (w.bleed ? ' bleedw' : '') + (soft ? ' soft' : '') + (w.by ? ' fixed' : '') + (w.auto ? ' auto' : ''), w.w);
      sp.title = w.by ? 'Changed by ' + cap(w.by) + (w.was ? ' (was "' + w.was + '")' : '') : (w.auto ? 'Corrected automatically from an earlier fix (was "' + w.was + '")' : (chk && w.phantom ? 'Speech software is known to invent this phrase when it hears noise. It was probably not said.' : chk && w.quiet ? 'There is no sound at this point on ' + cap(seg.speaker) + '\'s track. This word may not have been said.' : chk ? 'Mumble is not sure about this word.' : (soft ? 'Unclear, but it is just a filler word.' : '')));
      if (chk && w.faint) sp.title = 'The other microphone is much louder here. This may be the other person, picked up faintly by this mic.';
      else if (chk && seg.words.length === 1 && !w.phantom && !w.quiet) sp.title = 'A one-word line Mumble was not sure of. These are easy to mishear.';
      sp.dataset.i = i;
      txt.appendChild(sp); txt.appendChild(document.createTextNode(' '));
    });
    const ok = row.querySelector('.ok');
    ok.hidden = !lineNeedsCheck(seg);
  }
  // Tags: recurring bits and sound bites. Recorded here, used by later tools.
  const tagOf = (seg) => (S.tags || []).find((x) => x.segment === seg.id);
  function drawTag(row, seg) {
    const t = tagOf(seg); const b = row.querySelector('.tagbtn'); if (!b) return;
    row.classList.toggle('tagged', !!t);
    b.textContent = !t ? 'Tag' : (t.type === 'bit' ? 'Bit: ' + t.name : 'Sound bite');
  }
  function tagMenu(row, seg, anchor) {
    closeWordMenu();
    const m = el('div', 'mm-wordmenu'); const cur = tagOf(seg);
    const set = async (type, name) => {
      closeWordMenu();
      const x = await api.tag({ folder: S.folder, segId: seg.id, type, name }); if (!x.ok) { note(x.error); return; }
      S.tags = x.tags; S.bitNames = x.bitNames; drawTag(row, seg); saved(); if (S.filter === 'tagged') applyFilter();
    };
    m.appendChild(el('div', 'q', 'Recurring bit'));
    const input = el('input'); input.type = 'text'; input.maxLength = 60; input.placeholder = 'Name of the bit'; input.value = cur && cur.type === 'bit' ? cur.name : ''; m.appendChild(input);
    const names = (S.bitNames || []).slice(0, 6);
    if (names.length) { const sug = el('div', 'sug'); names.forEach((n) => { const c = el('button', 'chip', n); c.addEventListener('click', () => set('bit', n)); sug.appendChild(c); }); m.appendChild(sug); }
    const save = el('button', null, 'Save as a bit'); save.addEventListener('click', () => set('bit', input.value)); m.appendChild(save);
    input.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') set('bit', input.value); });
    const sb = el('button', null, 'It\'s a sound bite'); sb.title = 'A short clip worth reusing as a sound effect or stinger.'; sb.addEventListener('click', () => set('soundbite')); m.appendChild(sb);
    if (cur) { const rm = el('button', 'link', 'Remove the tag'); rm.addEventListener('click', () => set(null)); m.appendChild(rm); }
    m.addEventListener('click', (ev) => ev.stopPropagation());
    document.body.appendChild(m);
    const r = anchor.getBoundingClientRect(); m.style.left = Math.max(8, Math.min(window.innerWidth - m.offsetWidth - 8, r.right - m.offsetWidth)) + 'px';
    m.style.top = (r.bottom + 6 + m.offsetHeight > window.innerHeight ? r.top - m.offsetHeight - 6 : r.bottom + 6) + 'px';
    input.focus();
  }
  // Clicking an underlined word asks about that word only.
  function closeWordMenu() { const m = document.querySelector('.mm-wordmenu'); if (m) m.remove(); }
  document.addEventListener('click', (ev) => { if (!ev.target.closest('.mm-wordmenu') && !ev.target.closest('.w.unsure')) closeWordMenu(); });
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') closeWordMenu(); });
  function wordMenu(row, seg, span) {
    closeWordMenu();
    const i = Number(span.dataset.i); const word = seg.words[i]; if (!word) return;
    const m = el('div', 'mm-wordmenu');
    m.appendChild(el('div', 'q', 'Did ' + cap(seg.speaker) + ' say "' + word.w.replace(/[.,!?]+$/, '') + '" here?'));
    const act = async (action, span) => {
      closeWordMenu();
      const x = await api.wordAction({ folder: S.folder, segId: seg.id, index: i, action, span });
      if (!x.ok) { note(x.error); return; }
      delete seg.wasKind; delete seg.noiseBy; Object.assign(seg, x.seg); fillWords(row, seg); drawStats(); saved(); if (S.filter === 'unsure') applyFilter();
    };
    [['Yes, it\'s right', () => act('right')], ['No, nothing was said', () => act('remove')], ['It was a different word', () => { closeWordMenu(); editLine(row, seg, i); }]].concat(i > 0 ? [['Nothing was said from the start of the line to here', () => act('remove', 'before')]] : []).concat(i < seg.words.length - 1 ? [['Nothing was said from here to the end of the line', () => act('remove', 'after')]] : []).forEach(([label, fn]) => { const b = el('button', null, label); b.addEventListener('click', fn); m.appendChild(b); });
    const hear = el('button', 'link', 'Hear it again'); hear.addEventListener('click', () => { const t = row.querySelector('.t'); if (t) t.click(); }); m.appendChild(hear);
    document.body.appendChild(m);
    const r = span.getBoundingClientRect(); m.style.left = Math.max(8, Math.min(window.innerWidth - m.offsetWidth - 8, r.left)) + 'px';
    m.style.top = (r.bottom + 6 + m.offsetHeight > window.innerHeight ? r.top - m.offsetHeight - 6 : r.bottom + 6) + 'px';
  }
  function editLine(row, seg, wordIndex) {
    if (row.querySelector('textarea')) return;
    const txt = row.querySelector('.txt');
    const box = el('textarea'); box.value = seg.words.map((w) => w.w).join(' '); box.maxLength = 2000; box.rows = 1; box.spellcheck = true;
    txt.innerHTML = ''; txt.appendChild(box);
    const fit = () => { box.style.height = 'auto'; box.style.height = box.scrollHeight + 'px'; }; fit(); box.addEventListener('input', fit);
    box.focus();
    if (wordIndex != null) { let pos = 0; for (let k = 0; k < wordIndex; k++) pos += seg.words[k].w.length + 1; box.setSelectionRange(pos, pos + seg.words[wordIndex].w.length); }
    let done = false;
    const finish = async (save) => {
      if (done) return; done = true;
      const next = box.value.replace(/\s+/g, ' ').trim();
      if (!save || next === seg.words.map((w) => w.w).join(' ')) { fillWords(row, seg); return; }
      if (!next && !confirm('Delete this line from the transcript?')) { fillWords(row, seg); return; }
      const r = await api.editLine({ folder: S.folder, segId: seg.id, text: next });
      if (!r.ok) { note(r.error); fillWords(row, seg); return; }
      if (r.removed) { row.remove(); delete S.rows[seg.id]; S.data.segments = S.data.segments.filter((x) => x.id !== seg.id); drawStats(); note('Line deleted.'); return; }
      Object.assign(seg, r.seg); fillWords(row, seg); saved();
      (r.others || []).forEach((o) => { const mine = S.data.segments.find((x) => x.id === o.id); if (mine) { Object.assign(mine, o); fillWords(S.rows[o.id], mine); } });
      drawStats();
      const n = (r.others || []).length;
      note(r.learned ? 'Saved. Mumble learned ' + r.learned + (r.learned === 1 ? ' fix' : ' fixes') + (n ? ' and applied it to ' + n + ' other ' + (n === 1 ? 'line' : 'lines') : '') + '. It will make the same fix by itself on future recordings.' : 'Saved.');
    };
    box.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); finish(true); } if (e.key === 'Escape') finish(false); });
    box.addEventListener('blur', () => finish(true));
  }
  // ---- sound: the video plays the full mix; each voice also has its own audio so it can be heard alone ----
  function activeTrack() { return S.lineTrack != null ? S.lineTrack : S.hear; }
  function syncSound() {
    const p = S.player; if (!p) return;
    const want = activeTrack(); const has = want !== 'mix' && S.voices[want];
    p.muted = !!has;
    Object.keys(S.voices).forEach((k) => {
      const a = S.voices[k];
      if (has && String(k) === String(want)) {
        if (Math.abs(a.currentTime - p.currentTime) > 0.12) a.currentTime = p.currentTime;
        a.playbackRate = p.playbackRate; a.volume = p.volume;
        if (p.paused) a.pause(); else if (a.paused) a.play().catch(() => {});
      } else if (!a.paused) a.pause();
    });
  }
  function playLine(seg) {
    const p = S.player; if (!p) return;
    S.stopAt = seg.end + 0.12; S.oursUntil = Date.now() + 1000;
    S.lineTrack = S.voices[seg.track] ? seg.track : null;
    p.currentTime = Math.max(0, seg.start - 0.12);
    syncSound();
    p.play();
    const watch = () => { if (S.stopAt == null || S.player !== p) return; if (p.currentTime >= S.stopAt) { endLine(); return; } requestAnimationFrame(watch); };
    requestAnimationFrame(watch);
  }
  function endLine() { const p = S.player; S.stopAt = null; S.lineTrack = null; if (p) p.pause(); syncSound(); }
  function drawHear() {
    const box = $('mmHear'); if (!box) return; box.innerHTML = '';
    box.appendChild(el('span', 'hint', 'Hear:'));
    const opts = [['mix', 'Everything']].concat(Object.keys(S.data.speakers).filter((k) => S.voices[k]).map((k) => [k, cap(S.data.speakers[k]) + ' only']));
    opts.forEach(([k, t]) => { const c = el('button', 'chip' + (String(S.hear) === String(k) ? ' on' : ''), t); c.addEventListener('click', () => { S.hear = k; drawHear(); syncSound(); }); box.appendChild(c); });
    if (opts.length === 1) box.appendChild(el('span', 'hint', S.voicesNote || 'Clicking a time plays the full mix.'));
    else box.appendChild(el('span', 'hint', 'Clicking a time always plays just that person.'));
  }
  async function loadVoices(r) {
    S.voices = {}; S.hear = 'mix'; S.lineTrack = null; S.voicesNote = '';
    const use = (map) => Object.keys(map || {}).forEach((k) => { const a = new Audio(map[k]); a.preload = 'auto'; S.voices[k] = a; });
    use(r.voices);
    const missing = Object.keys(S.data.speakers).filter((k) => !S.voices[k]);
    drawHear();
    if (missing.length && r.canMakeVoices) {
      S.voicesNote = 'Preparing each voice so it can be played alone...'; drawHear();
      const folder = S.folder; const v = await api.voices(folder);
      if (S.folder !== folder) return;
      S.voicesNote = v.ok ? '' : 'Could not prepare the separate voices, so lines play the full mix.';
      if (v.ok) { S.voices = {}; use(v.voices); }
      drawHear();
    }
  }
  function playSpan(track, from, to) {
    const p = S.player; if (!p) return;
    S.stopAt = to; S.oursUntil = Date.now() + 1000;
    S.lineTrack = S.voices[track] ? track : null;
    p.currentTime = Math.max(0, from); syncSound(); p.play();
    const watch = () => { if (S.stopAt == null || S.player !== p) return; if (p.currentTime >= S.stopAt) { endLine(); return; } requestAnimationFrame(watch); };
    requestAnimationFrame(watch);
  }

  // ---- what Mumble has learned, and whether it is shared ----
  async function drawMemory(syncResult) {
    const box = $('mmMemory'); if (!box) return;
    const m = await api.memory(); const parts = [];
    ['trevor', 'brandon', 'amanda'].forEach((p) => { const n = m.per[p].fixes + m.per[p].known; if (n) parts.push(cap(p) + ' ' + n); });
    const shared = m.per.all.fixes + m.per.all.known; if (shared) parts.push('everyone ' + shared);
    if (m.per.watch) parts.push(m.per.watch + ' it will always ask about');
    if (syncResult) S.syncState = syncResult;
    const sr = S.syncState; let state = '';
    if (sr) {
      if (sr.ok) state = ' Shared with the crew.';
      else if (sr.state === 'nopass') state = ' Saved on this PC only. Connect in the hub\'s Crew tab to share it.';
      else if (sr.state === 'old-service') state = ' Saved on this PC only. Run "Set up Crew" again to share it.';
      else state = ' Saved on this PC. It will be shared when the crew service can be reached.';
    }
    box.innerHTML = '';
    box.appendChild(document.createTextNode((parts.length ? 'Learned so far: ' + parts.join(', ') + '.' : 'Nothing learned yet. Fixes you make are remembered for next time.') + state + ' '));
    box.appendChild(document.createTextNode(m.logged + (m.logged === 1 ? ' correction' : ' corrections') + ' logged for tuning. '));
    const open = el('button', 'link', 'Open the learning folder'); open.addEventListener('click', () => api.openLearning()); box.appendChild(open);
  }

  // ---- everything Mumble has learned, with a way to make it forget ----
  async function showLearned(right, script, filters) {
    const old = right.querySelector('.mm-wc'); if (old) old.remove();
    script.hidden = true; filters.hidden = true;
    const panel = el('div', 'mm-wc'); right.appendChild(panel);
    const close = () => { panel.remove(); script.hidden = false; filters.hidden = false; drawMemory(); };
    const draw = async () => {
      const list = await api.learned(); panel.innerHTML = '';
      const top = el('div', 'wc-top'); top.appendChild(el('span', 'wc-q', 'What Mumble has learned'));
      const back = el('button', 'link', 'Back to the transcript'); back.addEventListener('click', close); top.appendChild(back); panel.appendChild(top);
      if (!list.length) { panel.appendChild(el('div', 'empty', 'Nothing yet.')); return; }
      panel.appendChild(el('div', 'hint', 'If something here is wrong, click Forget. It is forgotten on every PC.'));
      const table = el('table'); const head = el('tr');
      ['When it hears', 'It', 'For', 'Applies', 'Taught by', ''].forEach((h) => head.appendChild(el('th', null, h))); table.appendChild(head);
      list.forEach((x) => {
        const tr = el('tr');
        tr.appendChild(el('td', 'name', x.heard));
        tr.appendChild(el('td', null, x.type === 'fix' ? 'writes "' + x.writes + '"' : (x.type === 'known' ? 'trusts it' : 'asks you (was also "' + x.writes + '")')));
        tr.appendChild(el('td', null, x.speaker === 'all' ? 'Everyone' : cap(x.speaker)));
        tr.appendChild(el('td', null, x.type !== 'fix' ? '' : (x.always ? 'Every time' : 'Only where unsure')));
        tr.appendChild(el('td', null, cap(x.by || '')));
        const td = el('td'); const f = el('button', 'ghost', 'Forget'); f.addEventListener('click', async () => { await api.forget(x.id); draw(); }); td.appendChild(f); tr.appendChild(td);
        table.appendChild(tr);
      });
      panel.appendChild(table);
    };
    draw();
  }

  // ---- word check: a few questions about doubtful words, before going line by line ----
  async function wordCheck(right, script, filters) {
    const r = await api.wordCheck(S.folder);
    const words = r.ok ? r.words : [];
    const btn = $('mmWordBtn'); if (btn) { btn.textContent = 'Word check' + (words.length ? ' (' + words.length + ')' : ''); btn.disabled = !words.length; }
    return words;
  }
  function showWordCheck(words, right, script, filters) {
    const old = right.querySelector('.mm-wc'); if (old) old.remove();
    if (!words.length) { script.hidden = false; filters.hidden = false; return; }
    script.hidden = true; filters.hidden = true;
    const panel = el('div', 'mm-wc'); right.appendChild(panel);
    let at = 0; let fixed = 0; let confirmed = 0;
    const done = async () => { panel.remove(); script.hidden = false; filters.hidden = false; const sr = await api.sync(); const again = await api.load(S.folder); if (again.ok) { showTranscript(again, true); note((fixed + confirmed) ? 'Word check done: ' + fixed + ' corrected, ' + confirmed + ' confirmed. Mumble will remember them.' : ''); } drawMemory(sr); };
    const draw = () => {
      panel.innerHTML = '';
      if (at >= words.length) { done(); return; }
      const w = words[at];
      const top = el('div', 'wc-top');
      top.appendChild(el('span', 'hint', 'Word check: question ' + (at + 1) + ' of ' + words.length));
      const skipAll = el('button', 'link', 'Skip the rest and go to the transcript'); skipAll.addEventListener('click', done); top.appendChild(skipAll);
      panel.appendChild(top);
      panel.appendChild(el('div', 'wc-q', w.watched ? 'This word has needed different answers before' : (w.name ? 'Is this a name Mumble should know?' : 'Did Mumble hear this word right?')));
      panel.appendChild(el('div', 'wc-word', w.word));
      const who = Object.keys(w.speakers).map((k) => cap(k) + ' ' + w.speakers[k]).join(', ');
      panel.appendChild(el('div', 'hint', 'Heard ' + w.count + (w.count === 1 ? ' time' : ' times') + ' (' + who + ').' + (w.watched && w.watched.length ? ' Before, it was sometimes "' + w.watched.join('", "') + '".' : '') + (w.more > 0 ? ' Showing the ' + w.places.length + (w.places.length === 1 ? ' place' : ' places') + ' it was least sure of.' : '') + ' Each place has its own box. Leave a box alone if the word is right there.'));

      // one change for every place at once
      const bulk = el('div', 'wc-act');
      const all = el('input'); all.type = 'text'; all.placeholder = 'Same fix for all of them...'; all.maxLength = 80;
      const fill = el('button', 'ghost', 'Put in every box');
      bulk.appendChild(all); bulk.appendChild(fill); panel.appendChild(bulk);

      const list = el('div', 'wc-list'); const boxes = [];
      w.places.forEach((x) => {
        const row = el('div', 'wc-ex');
        const play = el('button', 'ghost', 'Play'); play.addEventListener('click', () => playSpan(x.track, Math.max(x.lineStart, x.wordStart - 1.5), Math.min(x.lineEnd + 0.12, x.wordEnd + 1.2)));
        row.appendChild(play);
        row.appendChild(el('span', 'spk ' + x.speaker, cap(x.speaker)));
        const t = el('span', 'wc-line'); t.appendChild(document.createTextNode(x.before ? '... ' + x.before + ' ' : ''));
        const input = el('input'); input.type = 'text'; input.value = x.word; input.maxLength = 80; input.className = 'wc-in' + (x.unsure ? ' unsure' : ''); input.size = Math.max(6, x.word.length + 2);
        input.addEventListener('input', () => input.classList.toggle('changed', input.value.trim() !== x.word));
        t.appendChild(input); t.appendChild(document.createTextNode(x.after ? ' ' + x.after + ' ...' : '')); row.appendChild(t);
        boxes.push({ x, input }); list.appendChild(row);
      });
      panel.appendChild(list);
      fill.addEventListener('click', () => { const v = all.value.trim(); if (!v) return; boxes.forEach((b) => { const lead = /^[^A-Za-z0-9']*/.exec(b.x.word)[0]; const tail = /[^A-Za-z0-9']*$/.exec(b.x.word)[0]; b.input.value = lead + v + tail; b.input.classList.add('changed'); }); });
      all.addEventListener('keydown', (e) => { if (e.key === 'Enter') fill.click(); });

      const act = el('div', 'wc-act');
      const save = el('button', null, 'Save and next'); const skip = el('button', 'ghost', 'Not sure, skip'); const msg = el('span', 'msg');
      save.addEventListener('click', async () => {
        const r = await api.wordAnswer({ folder: S.folder, key: w.key, answers: boxes.map((b) => ({ segId: b.x.segId, index: b.x.index, to: b.input.value })) });
        if (!r.ok) { msg.textContent = r.error; return; }
        fixed += r.changed; confirmed += r.kept; saved(); at++; draw();
      });
      skip.addEventListener('click', async () => { await api.wordAnswer({ folder: S.folder, key: w.key, skip: true }); at++; draw(); });
      act.appendChild(save); act.appendChild(skip); act.appendChild(msg);
      panel.appendChild(act);
      panel.appendChild(el('div', 'hint', 'What Mumble learns from this: if you change two or more places for a person to the same thing, it makes that change by itself next time. If the boxes differ, or it is an everyday word, it will not guess. It will ask you about the word every time instead.'));
    };
    draw();
  }

  function visible(seg) {
    if (S.filter === 'unsure' && !lineNeedsCheck(seg)) return false;
    if (S.filter === 'spot' && !(S.data.spotCheck && S.data.spotCheck.ids.includes(seg.id))) return false;
    if (S.filter === 'reactions' && !isReaction(seg)) return false;
    if (S.filter === 'kept' && !S.kept[seg.id]) return false;
    if (S.filter === 'tagged' && !tagOf(seg)) return false;
    if (S.filter === 'sounds' && (seg.kind === 'speech' || seg.kind === 'bleed')) return false;
    if (S.filter === 'bleed' && seg.kind !== 'bleed' && !seg.words.some((w) => w.bleed)) return false;
    if (S.filter === 'all' && seg.kind === 'bleed' && !S.showBleed) return false;
    if (['trevor', 'brandon', 'amanda'].includes(S.filter) && seg.speaker !== S.filter) return false;
    if (S.query && !seg.text.toLowerCase().includes(S.query)) return false;
    return true;
  }
  // Spot check: random lines Mumble did not flag. Right / Wrong on each gives a real miss rate.
  function spotSummary() {
    const sc = S.data.spotCheck; if (!sc) return '';
    const a = Object.values(sc.answers || {}); const wrong = a.filter((x) => !x.right).length; const n = sc.ids.length;
    if (a.length < n) return 'Spot check: ' + a.length + ' of ' + n + ' answered. Play each line and say if every word is right.';
    return 'Spot check done: ' + wrong + ' of ' + n + ' had a mistake. That suggests about ' + Math.round(100 * wrong / n) + '% of the ' + sc.pool + ' lines Mumble did not flag have one.';
  }
  function drawSpot(seg) {
    const row = S.rows[seg.id]; if (!row) return; const sc = S.data.spotCheck;
    let box = row.querySelector('.spotacts'); if (box) box.remove();
    if (!sc || !sc.ids.includes(seg.id)) return;
    box = el('span', 'spotacts'); const ans = (sc.answers || {})[seg.id];
    if (ans) box.appendChild(el('span', 'tag2', ans.right ? 'right' : 'had a mistake'));
    else [['Right', true], ['Wrong', false]].forEach(([label, right]) => {
      const b = el('button', right ? 'ok' : 'noisebtn', label); b.title = right ? 'Every word in this line is correct.' : 'Something in this line is wrong. The line opens so you can fix it.';
      b.addEventListener('click', async () => {
        const x = await api.spot({ folder: S.folder, action: 'answer', segId: seg.id, right }); if (!x.ok) { note(x.error); return; }
        S.data.spotCheck = x.spotCheck; saved(); drawSpot(seg); $('mmShown').textContent = spotSummary(); if (!right) editLine(row, seg, null);
      });
      box.appendChild(b);
    });
    row.querySelector('.acts').prepend(box);
  }
  async function startSpot(again) {
    if (!S.data.spotCheck || again) { const x = await api.spot({ folder: S.folder, action: 'start' }); if (!x.ok) { note(x.error); return false; } S.data.spotCheck = x.spotCheck; saved(); }
    S.data.segments.forEach(drawSpot); return true;
  }
  function applyFilter() {
    let shown = 0;
    S.data.segments.forEach((seg) => { const v = visible(seg); S.rows[seg.id].hidden = !v; if (v) shown++; });
    document.body.classList.toggle('spotmode', S.filter === 'spot');
    if (S.filter === 'spot') { $('mmShown').textContent = spotSummary(); return; }
    $('mmShown').textContent = (shown === S.data.segments.length ? '' : shown + ' of ' + S.data.segments.length + ' lines') + (S.filter === 'unsure' && shown ? '  -  Mumble is only unsure of the underlined words. Click one to answer for just that word.' : '');
  }
  function showTranscript(r, afterWordCheck) {
    Object.keys(S.voices || {}).forEach((k) => S.voices[k].pause());
    S.tags = []; S.bitNames = []; api.tags(S.folder).then((x) => { if (x && x.ok) { S.tags = x.tags; S.bitNames = x.bitNames; S.data.segments.forEach((sg) => { if (S.rows[sg.id]) drawTag(S.rows[sg.id], sg); }); } });
    S.data = r.transcript; S.kept = r.kept || {}; S.rows = {}; S.filter = 'all'; S.query = ''; S.voices = {};
    const b = body(); b.innerHTML = '';
    const work = el('div', 'mm-work');
    const left = el('div', 'mm-left');
    let player = null;
    if (r.mediaUrl) { player = el(r.isVideo ? 'video' : 'audio'); player.controls = true; player.preload = 'metadata'; player.src = r.mediaUrl; left.appendChild(player); }
    else left.appendChild(el('div', 'empty', 'The recording is no longer in the source folder, so lines cannot be played.'));
    S.player = player;
    const hear = el('div', 'mm-filters'); hear.id = 'mmHear'; left.appendChild(hear);
    const st = el('div', 'mm-stats'); st.id = 'mmStats'; left.appendChild(st);
    const who = Object.keys(S.data.speakers).map((k) => cap(S.data.speakers[k]) + ' on track ' + (Number(k) + 1)).join(', ');
    left.appendChild(el('div', 'mm-legend', who + '. ' + (S.data.device === 'cuda' ? 'Graphics card' : 'Processor') + ', ' + (S.data.model === 'small.en' ? 'Fast' : 'Best') + ' quality. Underlined words are ones Mumble was unsure of. Click a line to edit it. Click a time to hear just that line, with only that person\'s voice. Use the play button under the video to keep playing.'));
    if (S.data.model === 'small.en' && S.data.device === 'cuda') left.appendChild(el('div', 'msg', 'This was transcribed on Fast. On this PC, Best gets several times fewer words wrong. Use "Transcribe again" and choose Best.'));
    const mem = el('div', 'mm-legend'); mem.id = 'mmMemory'; left.appendChild(mem);
    const actions = el('div', 'mm-bar');
    const wcb = el('button', null, 'Word check'); wcb.id = 'mmWordBtn'; wcb.disabled = true; actions.appendChild(wcb);
    const lrn = el('button', 'ghost', 'What it has learned'); actions.appendChild(lrn);
    const again = el('button', 'ghost', 'Transcribe again'); const srt = el('button', 'ghost', 'Export subtitles'); const txt = el('button', 'ghost', 'Export script');
    actions.appendChild(again); actions.appendChild(srt); actions.appendChild(txt); left.appendChild(actions);
    again.addEventListener('click', () => { const edited = S.data.segments.filter((x) => x.edits || x.checked).length; if (edited && !confirm('Transcribing again replaces this transcript, including the ' + edited + (edited === 1 ? ' line' : ' lines') + ' you have edited or checked.\n\nWord fixes Mumble has learned are kept and re-applied. A copy of this transcript is saved as transcript.previous.json.\n\nGo ahead?')) return; const p = S.projects.find((x) => x.folder === S.folder); if (p && p.recordings.length) showTracks(p, S.data.source && p.recordings.includes(S.data.source) ? S.data.source : p.recordings[0]); else note('The recording is no longer in the source folder.'); });
    srt.addEventListener('click', async () => { const x = await api.export({ folder: S.folder, kind: 'srt' }); note(x.ok ? 'Saved to the project\'s renders folder.' : x.error); });
    txt.addEventListener('click', async () => { const x = await api.export({ folder: S.folder, kind: 'txt' }); note(x.ok ? 'Saved to the project\'s renders folder.' : x.error); });
    work.appendChild(left);

    const right = el('div', 'mm-right');
    const filters = el('div', 'mm-filters');
    const search = el('input'); search.type = 'text'; search.placeholder = 'Search the transcript'; filters.appendChild(search);
    const speakers = [...new Set(S.data.segments.map((s) => s.speaker))];
    const hasBleed = S.data.segments.some((x) => x.kind === 'bleed' || x.words.some((w) => w.bleed));
    const chips = [['all', 'All'], ['unsure', 'To check'], ['spot', 'Spot check'], ['kept', 'Must-keep'], ['tagged', 'Tagged'], ['reactions', 'Reactions'], ['sounds', 'Sounds']].concat(hasBleed ? [['bleed', 'Mic bleed']] : []).concat(speakers.map((s) => [s, cap(s)]));
    chips.forEach(([k, t]) => { const c = el('button', 'chip' + (k === 'all' ? ' on' : ''), t); c.addEventListener('click', async () => { if (k === 'spot') { const sc = S.data.spotCheck; const done = sc && Object.keys(sc.answers || {}).length >= sc.ids.length; if (!(await startSpot(done && S.filter === 'spot' && confirm('Start a new spot check with 30 different lines?')))) return; } S.filter = k; filters.querySelectorAll('.chip').forEach((x) => x.classList.toggle('on', x === c)); applyFilter(); }); filters.appendChild(c); });
    const shown = el('span', 'hint'); shown.id = 'mmShown'; shown.style.margin = '0 0 0 8px'; filters.appendChild(shown);
    search.addEventListener('input', () => { S.query = search.value.trim().toLowerCase(); applyFilter(); });
    right.appendChild(filters);
    const script = el('div', 'mm-script');
    const frag = document.createDocumentFragment();
    S.data.segments.forEach((seg) => {
      const row = el('div', 'mm-line ' + seg.kind + (S.kept[seg.id] ? ' kept' : ''));
      const t = el('button', 't', clock(seg.start)); t.title = 'Play just this line';
      t.addEventListener('click', () => playLine(seg));
      row.appendChild(t);
      row.appendChild(el('span', 'spk ' + seg.speaker, cap(seg.speaker)));
      const txt = el('span', 'txt'); txt.title = 'Click to edit this line';
      txt.addEventListener('click', (ev) => { if (ev.target.tagName === 'TEXTAREA') return; const w = ev.target.closest('.w'); if (w && w.classList.contains('unsure')) return wordMenu(row, seg, w); editLine(row, seg, w ? Number(w.dataset.i) : null); });
      row.appendChild(txt);
      const acts = el('span', 'acts');
      const ok = el('button', 'ok', 'Whole line is right'); ok.title = 'Every word in this line is correct as written. Clears its underlines.';
      ok.addEventListener('click', async () => { const x = await api.confirmLine({ folder: S.folder, segId: seg.id }); if (!x.ok) { note(x.error); return; } Object.assign(seg, x.seg); fillWords(row, seg); drawStats(); saved(); if (S.filter === 'unsure') applyFilter(); });
      acts.appendChild(ok);
      const nz = el('button', 'noisebtn', 'Whole line is noise'); nz.title = 'Nobody said ANY of these words. The whole line was a grunt, a cough or a game sound. For one wrong word, click the underlined word instead.';
      nz.addEventListener('click', async () => { const x = await api.noiseLine({ folder: S.folder, segId: seg.id, undo: !!seg.noiseBy }); if (!x.ok) { note(x.error); return; } delete seg.wasKind; delete seg.noiseBy; Object.assign(seg, x.seg); fillWords(row, seg); drawStats(); saved(); if (S.filter === 'unsure') applyFilter(); });
      acts.appendChild(nz);
      const k = el('button', 'keep', S.kept[seg.id] ? 'Kept' : 'Keep'); k.title = 'Mark this line as must-keep. It goes in the cut no matter what.';
      k.addEventListener('click', async () => { const x = await api.toggleKeep({ folder: S.folder, segId: seg.id }); if (!x.ok) { note(x.error || 'Could not save.'); return; } if (x.kept) S.kept[seg.id] = x.by; else delete S.kept[seg.id]; row.classList.toggle('kept', x.kept); k.textContent = x.kept ? 'Kept' : 'Keep'; drawStats(); saved(); });
      acts.appendChild(k);
      const tg = el('button', 'tagbtn', 'Tag'); tg.title = 'Mark this line as a recurring bit or a sound bite, to reuse later.';
      tg.addEventListener('click', (ev) => { ev.stopPropagation(); tagMenu(row, seg, tg); });
      acts.appendChild(tg); row.appendChild(acts); drawTag(row, seg);
      fillWords(row, seg); S.rows[seg.id] = row; frag.appendChild(row);
    });
    if (!S.data.segments.length) frag.appendChild(el('div', 'empty', 'Mumble did not find any speech on the tracks you tagged. Use "Transcribe again" to check who is on each track.'));
    script.appendChild(frag); right.appendChild(script); work.appendChild(right); b.appendChild(work);
    applyFilter();
    drawStats();
    loadVoices(r);
    drawMemory(); api.sync().then(drawMemory);
    lrn.addEventListener('click', () => showLearned(right, script, filters));
    wordCheck(right, script, filters).then((words) => {
      wcb.onclick = async () => showWordCheck(await wordCheck(right, script, filters), right, script, filters);
      if (words.length && !afterWordCheck && !(S.data.wordCheck && Object.keys(S.data.wordCheck.answered || {}).length)) showWordCheck(words, right, script, filters);
    });
    if (player) {
      const starts = S.data.segments.map((s) => s.start); let last = [];
      const mine = () => Date.now() < (S.oursUntil || 0);
      player.addEventListener('play', () => { if (!mine()) { S.stopAt = null; S.lineTrack = null; } syncSound(); });
      player.addEventListener('seeking', () => { if (!mine()) { S.stopAt = null; S.lineTrack = null; } });
      ['pause', 'seeked', 'ratechange', 'volumechange'].forEach((ev) => player.addEventListener(ev, syncSound));
      player.addEventListener('timeupdate', () => {
        const t = player.currentTime;
        if (S.stopAt != null && t >= S.stopAt) endLine(); let lo = 0, hi = starts.length;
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

  // ---- update bar ----
  let barShown = null;
  async function checkForUpdate() {
    const r = await window.hub.checkUpdate(false);
    const bar = $('twUpdate'); if (!bar) return;
    if (!(r.newer && r.state === 'ready')) { bar.hidden = true; return; }
    if (barShown === r.available && bar.dataset.later === r.available) return;
    barShown = r.available; bar.innerHTML = ''; bar.hidden = false;
    bar.appendChild(el('span', null, 'An update is ready (BiT Hub v' + r.available + '). Everything you have done in Mumble is already saved. Restart to get it.'));
    const go = el('button', null, 'Restart now'); const later = el('button', 'ghost', 'Later'); const msg = el('span', 'msg');
    go.addEventListener('click', async () => {
      const st = await api.status();
      if (st.busy) { msg.textContent = st.busy === 'run' ? 'Mumble is transcribing. Restart when it has finished, or stop it first.' : 'Setup is running. Restart when it has finished.'; return; }
      const box = document.querySelector('.mm-line textarea'); if (box) box.blur();
      setTimeout(() => window.hub.restart(), 300);
    });
    later.addEventListener('click', () => { bar.dataset.later = r.available; bar.hidden = true; });
    bar.appendChild(go); bar.appendChild(later); bar.appendChild(msg);
  }

  window.Mumble = {
    open: () => refresh(),
    init: () => { $('mmProject').addEventListener('change', (e) => { S.folder = e.target.value || null; api.remember(S.folder); openProject(); });
      const of = $('mmOpenFolder'); if (of) of.addEventListener('click', () => { if (S.folder) window.hub.openProject(S.folder); }); checkForUpdate(); setInterval(checkForUpdate, 60000); window.addEventListener('focus', checkForUpdate); }
  };
})();
