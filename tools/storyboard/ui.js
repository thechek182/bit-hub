// Story Board's screen. The video as sections in order. Move them, rename them, take clips out, then send it on.
(function () {
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const cap = (x) => String(x || '').charAt(0).toUpperCase() + String(x || '').slice(1);
  const clock = (t) => { t = Math.max(0, Math.round(t)); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
  const api = window.hub.storyboard;
  const S = { projects: [], folder: null, player: null, stopAt: null };
  const body = () => $('sbBody'); const note = (t) => { $('sbNote').textContent = t || ''; };

  async function refresh() {
    const st = await api.status(); $('sbVersion').textContent = 'v' + st.version;
    $('twWho').textContent = st.user ? 'Editing as ' + cap(st.user) : 'Choose who is editing in BiT Hub first';
    S.projects = await api.projects(); const sel = $('sbProject'); const keep = S.folder || st.lastProject; sel.innerHTML = '';
    if (!S.projects.length) { const o = el('option', null, 'No projects yet'); o.value = ''; sel.appendChild(o); }
    S.projects.forEach((p) => { const o = el('option', null, p.name + (p.has ? '  (has a board)' : '')); o.value = p.folder; sel.appendChild(o); });
    if (keep && S.projects.some((p) => p.folder === keep)) sel.value = keep;
    S.folder = sel.value || null; open();
  }
  function explain(title, text, button, fn) { const box = el('div', 'empty ls-start'); box.appendChild(el('h2', null, title)); box.appendChild(el('div', null, text)); if (button) { const b = el('button', null, button); b.addEventListener('click', fn); box.appendChild(b); } body().innerHTML = ''; body().appendChild(box); }
  async function draft() { note(''); const r = await api.draft(S.folder); if (!r.ok) { note(r.error); return; } await refresh(); }
  function play(a, b) { const p = S.player; if (!p) return; p.currentTime = Math.max(0, a); S.stopAt = b; p.play().catch(() => {}); const w = () => { if (S.stopAt == null) return; if (p.currentTime >= S.stopAt) { p.pause(); S.stopAt = null; return; } requestAnimationFrame(w); }; requestAnimationFrame(w); }

  async function open() {
    note(''); if (S.player) S.player.pause();
    const p = S.projects.find((x) => x.folder === S.folder);
    if (!p) return explain('No project yet', 'In the BiT Hub window, go to Projects and pick a project. Then come back.');
    const r = await api.load(p.folder);
    if (!r.hasTranscript) return explain('Run BiT Sense on "' + p.name + '" first', 'Story Board lays out the whole recording before anything is picked. It needs to know what is in it.');
    if (!r.board) return explain('Lay out "' + p.name + '"', 'Story Board comes first. It breaks the whole recording into sections, each with a purpose, so that moments are picked to fit the story and not the other way round.' + (r.hasScenes ? ' The first draft is made by simple rules from the scene log. Ask Claude to write a better one, or change it yourself.' : ' There is no scene log yet, so the draft will be one big section. Ask Claude for the scene log first for a much better board.'), 'Make a first draft', draft);
    show(r, p);
  }

  function show(r, p) {
    const D = r.board; const b = body(); b.innerHTML = '';
    const work = el('div', 'mm-work'); const left = el('div', 'mm-left');
    if (r.mediaUrl) { const v = el(r.isVideo ? 'video' : 'audio'); v.src = r.mediaUrl; v.controls = true; v.preload = 'metadata'; left.appendChild(v); S.player = v; } else S.player = null;
    const stats = el('div', 'mm-stats'); left.appendChild(stats);
    const facts = el('div', 'mm-legend'); left.appendChild(facts);
    if (D.summary) facts.appendChild(el('div', 'sb-summary', D.summary));
    facts.appendChild(el('div', null, 'Drafted by ' + (D.draftedBy === 'rules' ? 'simple rules: grouped by scene, in recording order' : cap(D.draftedBy)) + (D.editedBy ? ', then changed by ' + cap(D.editedBy) : '') + '.'));
    facts.appendChild(el('div', null, r.pool ? r.pool + ' moments are in the pool from Marker.' + (r.unused ? ' ' + r.unused + ' of them fall outside every section, or were taken out.' : '') : 'No moments are picked yet. The board is the plan; open Marker to fill it.'));
    facts.appendChild(el('div', null, 'To have it reworked, tell your Claude chat what you want: "make it shorter", "open with the Vincent fight", "group the Stone Cold moments". It rewrites the board and you see it here.'));
    const row = el('div', 'wt-btns'); const again = el('button', 'ghost', 'Make a new draft'); again.addEventListener('click', () => { if (confirm('Replace this board with a fresh draft made by simple rules? The current one is kept as a backup file.')) draft(); }); row.appendChild(again);
    const send = el('button', null, 'Send to the Cutter'); send.title = 'The clips on the board become the kept parts, in this order. Cutter is where you trim them. Assembler makes the video.';
    send.addEventListener('click', async () => { const x = await api.send(S.folder); note(x.ok ? 'Sent: ' + x.clips + ' clips, ' + clock(x.seconds) + '. Open the Cutter to trim, or Assembler to make the video.' : x.error); }); row.appendChild(send); left.appendChild(row);
    work.appendChild(left);
    const right = el('div', 'mm-right'); const list = el('div', 'ls-list sb-list'); right.appendChild(list);
    const save = async () => { const x = await api.save({ folder: S.folder, sections: D.sections }); if (!x.ok) { note(x.error); return; } const fresh = await api.load(S.folder); D.sections = fresh.board.sections; draw(); };
    function draw() {
      const total = D.sections.reduce((n, s) => n + s.seconds, 0); const target = D.sections.reduce((n, s) => n + (s.target || 0), 0);
      stats.innerHTML = ''; [['Sections', D.sections.length], ['Clips picked', D.sections.reduce((n, s) => n + s.clips.length, 0)], ['Length so far', clock(total) + (target ? ' of ' + clock(target) : '')], ['Things to look at', D.sections.reduce((n, s) => n + s.flags.length + (s.notes || []).length + (s.bridge ? 1 : 0), 0)]].forEach(([k, v]) => { const d = el('div', 'mm-stat'); d.appendChild(el('b', null, String(v))); d.appendChild(el('span', null, k)); stats.appendChild(d); });
      list.innerHTML = '';
      D.sections.forEach((sec, n) => {
        if (sec.bridge) list.appendChild(el('div', 'sb-bridge', 'Bridge: ' + sec.bridge));
        const card = el('div', 'sb-sec' + (sec.clips.length ? '' : ' empty-sec')); const head = el('div', 'sb-head');
        head.appendChild(el('span', 'num', String(n + 1)));
        const title = el('input'); title.type = 'text'; title.value = sec.title; title.maxLength = 80; title.addEventListener('change', () => { sec.title = title.value.trim() || sec.title; save(); }); head.appendChild(title);
        head.appendChild(el('span', 'ls-how', clock(sec.seconds) + (sec.target ? ' / ' + clock(sec.target) : '')));
        const up = el('button', 'ghost', 'Up'); up.disabled = n === 0; up.addEventListener('click', () => { D.sections.splice(n - 1, 0, D.sections.splice(n, 1)[0]); save(); });
        const dn = el('button', 'ghost', 'Down'); dn.disabled = n === D.sections.length - 1; dn.addEventListener('click', () => { D.sections.splice(n + 1, 0, D.sections.splice(n, 1)[0]); save(); });
        const off = el('button', 'ghost', 'Take off'); off.title = 'Take this whole part off the board.'; off.addEventListener('click', () => { if (confirm('Take "' + sec.title + '" off the board?')) { D.sections.splice(n, 1); save(); } });
        head.appendChild(up); head.appendChild(dn); head.appendChild(off); card.appendChild(head);
        const range = el('button', 'link sb-range', 'From the recording: ' + clock(sec.from) + ' to ' + clock(sec.to)); range.title = 'Play from the start of this part of the recording'; range.addEventListener('click', () => play(sec.from, sec.to)); card.appendChild(range);
        if (sec.purpose) card.appendChild(el('div', 'sb-purpose', sec.purpose));
        (sec.notes || []).forEach((t) => card.appendChild(el('div', 'sb-note', t)));
        sec.flags.forEach((t) => card.appendChild(el('div', 'sb-note', t)));
        sec.clips.forEach((c) => {
          const cr = el('div', 'sb-clip'); const t = el('button', 't', clock(c.start) + ' to ' + clock(c.end)); t.addEventListener('click', () => play(c.start, c.end)); cr.appendChild(t);
          cr.appendChild(el('span', 'txt', c.text || '')); const rm = el('button', 'link', 'Take out'); rm.title = 'Take this clip off the board. It stays in the pool.';
          rm.addEventListener('click', () => { if (c.mark) sec.removed = (sec.removed || []).concat([c.mark]); else sec.extra = (sec.extra || []).filter((x) => !(x.start === c.start && x.end === c.end)); save(); }); cr.appendChild(rm); card.appendChild(cr);
        });
        list.appendChild(card);
      });
    }
    draw(); work.appendChild(right); b.appendChild(work);
  }
  $('sbProject').addEventListener('change', (e) => { S.folder = e.target.value || null; api.remember(S.folder); open(); });
  window.addEventListener('focus', () => { if (S.folder && document.querySelector('.sb-list') && !document.activeElement.matches('input')) open(); });
  refresh();
})();
