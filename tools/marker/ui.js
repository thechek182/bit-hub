// Marker's screen. A list of moments, each with the reasons it was picked. Keep it, drop it, or leave it for later.
(function () {
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const cap = (x) => String(x || '').charAt(0).toUpperCase() + String(x || '').slice(1);
  const clock = (t) => { t = Math.max(0, Math.round(t)); const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0'); };
  const api = window.hub.marker;
  const S = { projects: [], folder: null, player: null, stopAt: null, view: 'open', sort: 'time' };
  const body = () => $('mkBody');
  const note = (t) => { $('mkNote').textContent = t || ''; };

  async function refresh() {
    const st = await api.status();
    $('mkVersion').textContent = 'v' + st.version;
    $('twWho').textContent = st.user ? 'Editing as ' + cap(st.user) : 'Choose who is editing in BiT Hub first';
    S.projects = await api.projects();
    const sel = $('mkProject'); const keep = S.folder || st.lastProject; sel.innerHTML = '';
    if (!S.projects.length) { const o = el('option', null, 'No projects yet'); o.value = ''; sel.appendChild(o); }
    S.projects.forEach((p) => { const o = el('option', null, p.name + (p.marks ? '  (' + p.marks + ' moments)' : '')); o.value = p.folder; sel.appendChild(o); });
    if (keep && S.projects.some((p) => p.folder === keep)) sel.value = keep;
    S.folder = sel.value || null; open();
  }
  function explain(title, text, button, fn) { const box = el('div', 'empty ls-start'); box.appendChild(el('h2', null, title)); box.appendChild(el('div', null, text)); if (button) { const b = el('button', null, button); b.addEventListener('click', fn); box.appendChild(b); } body().innerHTML = ''; body().appendChild(box); }
  async function find() { note(''); const r = await api.find(S.folder); if (!r.ok) { note(r.error); return; } await refresh(); }

  async function open() {
    note(''); if (S.player) S.player.pause();
    const p = S.projects.find((x) => x.folder === S.folder);
    if (!p) return explain('No project yet', 'In the BiT Hub window, go to Projects, make a project and add its recording. Run BiT Sense on it. Then come back.');
    const r = await api.load(p.folder);
    if (!r.hasTranscript) return explain('Run BiT Sense on "' + p.name + '" first', 'Marker picks moments from what Mumble, Listener and Watcher found. It needs at least the transcript, and it does much better with all three and with Claude\'s scene log.');
    if (!r.layer) return explain('Find the moments in "' + p.name + '"', 'Marker looks for the moments worth keeping: runs of laughter, the loudest moments, mentions of things outside the game, anything you marked in Mumble, and the setups that later jokes depend on. It shows each one with its reasons. Story Board picks from everything found, so you do not have to go through them. A Keep goes to the front of the line and a Drop is never used. Nothing is cut here.', 'Find the moments', find);
    show(r, p);
  }

  function play(a, b) {
    const p = S.player; if (!p) { note('The recording is not in this project, so moments cannot be played.'); return; }
    p.currentTime = Math.max(0, a); S.stopAt = b; p.play().catch(() => {});
    const w = () => { if (S.stopAt == null) return; if (p.currentTime >= S.stopAt) { p.pause(); S.stopAt = null; return; } requestAnimationFrame(w); }; requestAnimationFrame(w);
  }

  function show(r, p) {
    const D = r.layer; const b = body(); b.innerHTML = '';
    const work = el('div', 'mm-work'); const left = el('div', 'mm-left');
    // The preview shows only the moment being looked at: no scrubbing off into the rest of the recording.
    if (r.mediaUrl) {
      const v = el(r.isVideo ? 'video' : 'audio'); v.src = r.mediaUrl; v.preload = 'metadata'; left.appendChild(v); S.player = v;
      const pv = el('div', 'mk-preview'); const pb = el('button', null, 'Play'); const bar = el('div', 'mk-pbar'); const fill = el('div'); bar.appendChild(fill); const lab = el('span', 'hint', 'Pick a moment'); pv.appendChild(pb); pv.appendChild(bar); pv.appendChild(lab); left.appendChild(pv);
      S.pv = { pb, fill, lab, bar };
      pb.addEventListener('click', () => { if (!S.cur) return; if (v.paused) play(S.cur.start, S.cur.end); else { v.pause(); S.stopAt = null; } });
      v.addEventListener('click', () => pb.click());
      bar.addEventListener('click', (ev) => { if (!S.cur) return; const q = bar.getBoundingClientRect(); v.currentTime = S.cur.start + (S.cur.end - S.cur.start) * (ev.clientX - q.left) / q.width; });
      v.addEventListener('timeupdate', () => { if (!S.cur) return; const f = (v.currentTime - S.cur.start) / Math.max(0.1, S.cur.end - S.cur.start); fill.style.width = Math.max(0, Math.min(1, f)) * 100 + '%'; if (v.currentTime > S.cur.end + 0.05 || v.currentTime < S.cur.start - 0.5) { v.pause(); v.currentTime = S.cur.start; } });
      v.addEventListener('play', () => { pb.textContent = 'Pause'; }); v.addEventListener('pause', () => { pb.textContent = 'Play'; });
    } else S.player = null;
    const stats = el('div', 'mm-stats'); left.appendChild(stats);
    const facts = el('div', 'mm-legend'); left.appendChild(facts);
    const u = D.used || {};
    facts.appendChild(el('div', null, 'Picked from: ' + (u.laughs || 0) + ' laughs, ' + (u.loud || 0) + ' loud moments' + (u.threads ? ', outside references' : '') + (u.scenes ? ', the scene log' : '') + ', and anything marked in Mumble.' + (u.listener ? '' : ' Listener has not run, so there are no laughs or loud moments to go on.') + (u.scenes ? '' : ' There is no scene log yet, so setups cannot be found.')));
    facts.appendChild(el('div', null, 'Story Board picks from everything listed here, so you do not have to go through them. A Keep goes to the front of the line and a Drop is never used. Both are recorded, and that is what Marker will learn from.'));
    const again = el('button', 'ghost', 'Find the moments again'); again.title = 'Run again after BiT Sense has learned more. Your Keep and Drop answers are kept.'; again.addEventListener('click', find); left.appendChild(again);
    work.appendChild(left);
    const right = el('div', 'mm-right');
    const filters = el('div', 'mm-filters'); const shown = el('span', 'hint');
    [['open', 'To decide'], ['keep', 'Kept'], ['drop', 'Dropped'], ['all', 'All']].forEach(([k, t]) => { const ch = el('button', 'chip f' + (k === S.view ? ' on' : ''), t); ch.addEventListener('click', () => { S.view = k; filters.querySelectorAll('.chip.f').forEach((x) => x.classList.toggle('on', x === ch)); draw(); }); filters.appendChild(ch); });
    const sort = el('button', 'link', 'Strongest first'); sort.addEventListener('click', () => { S.sort = S.sort === 'time' ? 'score' : 'time'; sort.textContent = S.sort === 'time' ? 'Strongest first' : 'In time order'; draw(); }); filters.appendChild(sort); filters.appendChild(shown);
    right.appendChild(filters);
    const list = el('div', 'ls-list mk-list'); right.appendChild(list);
    function draw() {
      const all = D.marks; const kept = all.filter((m) => m.decision === 'keep');
      stats.innerHTML = ''; [['Moments found', all.length], ['In the pool', kept.length], ['Length of the pool', clock(kept.reduce((n, m) => n + (m.end - m.start), 0))], ['Still to decide', all.filter((m) => !m.decision).length]].forEach(([k, v]) => { const d = el('div', 'mm-stat'); d.appendChild(el('b', null, String(v))); d.appendChild(el('span', null, k)); stats.appendChild(d); });
      let rows = all.filter((m) => (S.view === 'all' ? true : S.view === 'open' ? !m.decision : m.decision === S.view));
      if (S.sort === 'score') rows = rows.slice().sort((x, y) => y.score - x.score);
      shown.textContent = rows.length + (rows.length === 1 ? ' moment' : ' moments'); list.innerHTML = '';
      if (!rows.length) list.appendChild(el('div', 'empty', S.view === 'open' ? 'Nothing left to decide.' : 'None.'));
      rows.forEach((m) => {
        const row = el('div', 'mk-row' + (m.decision ? ' d-' + m.decision : ''));
        const head = el('div', 'mk-head');
        const t = el('button', 't', clock(m.start) + ' to ' + clock(m.end)); t.title = 'Play this moment'; t.addEventListener('click', () => { S.cur = m; if (S.pv) S.pv.lab.textContent = clock(m.start) + ' to ' + clock(m.end) + (m.scene ? '  ' + m.scene : ''); list.querySelectorAll('.mk-row').forEach((x) => x.classList.toggle('cur', x === row)); play(m.start, m.end); }); head.appendChild(t);
        head.appendChild(el('span', 'ls-how', Math.round(m.end - m.start) + ' s'));
        if (m.scene) head.appendChild(el('b', 'mk-scene', m.scene));
        m.why.forEach((w) => head.appendChild(el('span', 'tagchip', w)));
        row.appendChild(head); row.appendChild(el('div', 'mk-text', m.text));
        const acts = el('div', 'mk-acts');
        const mk = (label, cls, decision) => { const bt = el('button', cls, label); bt.addEventListener('click', async () => { const x = await api.decide({ folder: S.folder, id: m.id, decision }); if (!x.ok) { note(x.error); return; } Object.assign(m, x.mark); draw(); }); acts.appendChild(bt); };
        if (!m.decision) { mk('Keep', '', 'keep'); mk('Drop', 'ghost', 'drop'); }
        else { acts.appendChild(el('span', 'hint', (m.decision === 'keep' ? 'Kept by ' : 'Dropped by ') + cap(m.decidedBy) + (m.decision === 'keep' ? '. It is in the pool for Story Board.' : '.'))); mk('Undo', 'link', 'undo'); }
        // lengthen or shorten, a few seconds at a time
        const trim = el('div', 'mk-trim'); trim.appendChild(el('span', 'hint', 'Start'));
        const nudge = (label, ds, de, title) => { const bt = el('button', 'ghost', label); bt.title = title; bt.addEventListener('click', async () => { const x = await api.adjust({ folder: S.folder, id: m.id, start: m.start + ds, end: m.end + de }); if (!x.ok) { note(x.error); return; } Object.assign(m, x.mark); S.cur = m; draw(); play(ds ? m.start : Math.max(m.start, m.end - 4), m.end); }); return bt; };
        trim.appendChild(nudge('earlier', -3, 0, 'Start 3 seconds earlier')); trim.appendChild(nudge('later', 3, 0, 'Start 3 seconds later'));
        trim.appendChild(el('span', 'hint', 'End')); trim.appendChild(nudge('earlier', 0, -3, 'End 3 seconds earlier')); trim.appendChild(nudge('later', 0, 3, 'End 3 seconds later'));
        if (m.trimmedBy) trim.appendChild(el('span', 'hint', 'changed from ' + clock(m.foundStart) + ' to ' + clock(m.foundEnd)));
        row.appendChild(trim);
        // a note that travels with the moment to Story Board and the Cutter
        const nt = el('div', 'mk-note'); const inp = el('input'); inp.type = 'text'; inp.maxLength = 200; inp.placeholder = 'Note for later (optional)'; inp.value = m.note || '';
        const saveNote = async (val) => { const x = await api.adjust({ folder: S.folder, id: m.id, note: val }); if (x.ok) { Object.assign(m, x.mark); inp.value = m.note || ''; } };
        inp.addEventListener('change', () => saveNote(inp.value)); inp.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') inp.blur(); });
        ['Cut this down', 'Needs its setup', 'Good opening', 'Good ending', 'Callback', 'Sound bite'].forEach((q) => { const c = el('button', 'chip', q); c.addEventListener('click', () => { const cur = inp.value.trim(); inp.value = cur ? (cur.includes(q) ? cur : cur + '. ' + q) : q; saveNote(inp.value); }); nt.appendChild(c); });
        nt.appendChild(inp); row.appendChild(nt);
        row.appendChild(acts); list.appendChild(row);
      });
    }
    draw(); work.appendChild(right); b.appendChild(work);
  }
  $('mkProject').addEventListener('change', (e) => { S.folder = e.target.value || null; api.remember(S.folder); open(); });
  refresh();
})();
