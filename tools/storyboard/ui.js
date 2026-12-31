// Story Board's screen. The episode as sections in order, with its length, notes and ideas. Fit it, change it, send it on.
(function () {
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const cap = (x) => String(x || '').charAt(0).toUpperCase() + String(x || '').slice(1);
  const clock = (t) => { t = Math.max(0, Math.round(t)); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
  const api = window.hub.storyboard;
  const S = { projects: [], folder: null, player: null, stopAt: null, user: null, openOut: new Set(), tab: 'outline' };
  const body = () => $('sbBody'); const note = (t) => { $('sbNote').textContent = t || ''; };

  async function refresh() {
    const st = await api.status(); $('sbVersion').textContent = 'v' + st.version; S.user = st.user;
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
    if (!r.board) return explain('Lay out "' + p.name + '"', 'Story Board comes first. It breaks the whole recording into sections, each with a purpose, and then picks moments to fit the length you want.' + (r.hasScenes ? ' The first draft is made by simple rules from the scene log. Ask Claude to write a better one, or change it yourself.' : ' There is no scene log yet, so the draft will be one big section. Ask Claude for the scene log first for a much better board.'), 'Make a first draft', draft);
    show(r, p);
  }

  const KINDS = ['Note', 'Idea', 'Intro', 'Outro', 'Meme', 'Sound bite', 'Outside clip', 'Talking heads', 'Voiceover', 'Bridge', 'Foreshadow', 'Running gag'];
  const secs = (v) => { const m = /^\s*(\d+):(\d{1,2})\s*$/.exec(v || ''); if (m) return +m[1] * 60 + +m[2]; return /^\s*\d+(\.\d+)?\s*$/.test(v || '') ? +v * 60 : null; };

  function show(r, p) {
    const D = r.board; const b = body(); b.innerHTML = ''; const who = (S.user || 'someone');
    const work = el('div', 'mm-work'); const left = el('div', 'mm-left');
    if (r.mediaUrl) { const v = el(r.isVideo ? 'video' : 'audio'); v.src = r.mediaUrl; v.controls = true; v.preload = 'metadata'; left.appendChild(v); S.player = v; } else S.player = null;
    const stats = el('div', 'mm-stats'); left.appendChild(stats);
    const save = async (then) => { const x = await api.save({ folder: S.folder, sections: D.sections, goal: D.goal, notes: D.notes, ideas: D.ideas, direction: D.direction }); if (!x.ok) { note(x.error); return; } if (then) await then(); const fresh = await api.load(S.folder); Object.assign(D, fresh.board); r.found = fresh.found; draw(); };

    // The length to aim for, and the button that does the picking.
    const goalRow = el('div', 'sb-goal'); goalRow.appendChild(el('span', null, 'Aim for'));
    const goal = el('input'); goal.type = 'text'; goal.placeholder = '9:00'; goal.title = 'How long the finished episode should be. Minutes, or minutes:seconds.'; goalRow.appendChild(goal);
    goalRow.appendChild(el('span', null, 'of video'));
    const fitB = el('button', null, 'Fit to the goal'); fitB.title = 'Picks the strongest moments for each section until it reaches its share of the length. What you put in stays in, and what you took out stays out. Your keeps from Marker go first. Anything left out is listed under its section, and you can put it back.';
    goalRow.appendChild(fitB); left.appendChild(goalRow);
    const spread = (g) => { const real = D.sections.filter((s) => !s.made); let w = real.map((s) => s.target || 0); if (!w.some(Boolean)) w = real.map((s) => s.clips.concat(s.out).reduce((n, c) => n + (c.end - c.start), 0) + 5); const sum = w.reduce((a, x) => a + x, 0) || 1; const fixed = D.sections.filter((s) => s.made).reduce((n, s) => n + (s.target || 0), 0); real.forEach((s, k) => { s.target = Math.max(10, Math.round((Math.max(30, g - fixed) * w[k] / sum) / 5) * 5); }); };
    goal.addEventListener('change', () => { const g = secs(goal.value); if (!g || g < 30) { note('Type a length like 9 or 9:30.'); goal.value = D.goal ? clock(D.goal) : ''; return; } D.goal = g; spread(g); save(); note('The length is shared out over the sections. Press "Fit to the goal" to pick moments for it.'); });
    fitB.addEventListener('click', async () => { if (!D.goal) { const t = D.sections.reduce((n, s) => n + (s.target || 0), 0); if (!t) { note('Type a length to aim for first.'); goal.focus(); return; } D.goal = t; }
      await save(async () => { const x = await api.fit(S.folder); note(x.ok ? 'Picked ' + x.clips + ' moments, ' + clock(x.seconds) + ' in all. Change anything you disagree with: take a clip out, or put one back from "Not in the video".' : x.error); }); });

    const facts = el('div', 'mm-legend'); left.appendChild(facts);
    const row = el('div', 'wt-btns'); const again = el('button', 'ghost', 'Make a new draft'); again.addEventListener('click', () => { if (confirm('Replace this board with a fresh draft made by simple rules? The current one is kept as a backup file. Your episode notes stay.')) draft(); }); row.appendChild(again);
    const send = el('button', null, 'Send to the Cutter'); send.title = 'The clips on the board become the kept parts, in this order. Cutter is where you trim them. Assembler makes the video.';
    send.addEventListener('click', async () => { const x = await api.send(S.folder); note(x.ok ? 'Sent: ' + x.clips + ' clips, ' + clock(x.seconds) + '. Open the Cutter to trim, or Assembler to make the video.' + (x.toMake ? ' ' + x.toMake + (x.toMake === 1 ? ' section is' : ' sections are') + ' not from the recording. Assembler cannot add those yet, so they are left out of the video for now.' : '') : x.error); }); row.appendChild(send); left.appendChild(row);
    work.appendChild(left);
    const right = el('div', 'mm-right'); const tabs = el('div', 'sb-tabs'); right.appendChild(tabs); const list = el('div', 'ls-list sb-list'); right.appendChild(list);

    // One small form used everywhere: pick what it is, type it, add it.
    function adder(secId, label) {
      const f = el('div', 'sb-add'); const k = el('select'); KINDS.forEach((x) => { const o = el('option', null, x); o.value = x; k.appendChild(o); });
      const t = el('input'); t.type = 'text'; t.maxLength = 400; t.placeholder = label; const go = el('button', 'ghost', 'Add');
      const add = () => { const text = t.value.trim(); if (!text) return;
        if (k.value === 'Note') { if (secId) { const s = D.sections.find((x) => x.id === secId); s.notes = (s.notes || []).concat([{ text, by: who }]); } else D.notes = (D.notes || []).concat([{ text, by: who }]); }
        else D.ideas = (D.ideas || []).concat([{ id: 'p-' + Date.now(), kind: k.value, section: secId, text, by: who, status: 'yes' }]);
        save(); };
      go.addEventListener('click', add); t.addEventListener('keydown', (e) => { if (e.key === 'Enter') add(); });
      f.appendChild(k); f.appendChild(t); f.appendChild(go); return f;
    }
    function newSection(at, title, purpose) { const id = 's' + Date.now(); D.sections.splice(at, 0, { id, title: title || 'New section', purpose: purpose || '', from: null, to: null, target: null, notes: [], removed: [], must: [], added: [], fitOut: [], extra: [], clips: [], out: [], flags: [] }); return id; }
    // An idea someone said yes to. Some kinds are a new part of the video, so they become a section to make.
    function useIdea(i) { i.status = 'yes'; const at = i.section ? D.sections.findIndex((s) => s.id === i.section) : -1;
      if (i.id === 'auto-intro') addStd('intro'); else if (i.id === 'auto-outro') addStd('outro'); else if (i.kind === 'Intro') newSection(Math.max(0, at), 'Intro', i.text); else if (i.kind === 'Outro') newSection(D.sections.length, 'Outro', i.text);
      else if (i.kind === 'Outside clip' || i.kind === 'Meme' || i.kind === 'Talking heads') newSection(at < 0 ? D.sections.length : at + 1, i.kind, i.text); save(); }
    function ideaRow(i) {
      const d = el('div', 'sb-idea' + (i.status === 'yes' ? ' in' : '')); d.appendChild(el('span', 'kind', i.kind)); const tx = el('span', 'txt', i.text + ' '); tx.appendChild(el('em', null, i.by === 'story board' ? '' : '(' + cap(i.by) + ')')); d.appendChild(tx);
      if (i.status === 'open') { const y = el('button', 'ghost', 'Use it'); y.addEventListener('click', () => useIdea(i)); d.appendChild(y); }
      else d.appendChild(el('span', 'hint', 'Using'));
      const n = el('button', 'link', i.status === 'open' ? 'No' : 'Take off'); n.addEventListener('click', () => { i.status = 'no'; save(); }); d.appendChild(n); return d;
    }
    const noteText = (t) => (typeof t === 'string' ? t : t.text + (t.by ? '  (' + cap(t.by) + ')' : ''));

    const TABS = [['goals', 'Episode goals'], ['outline', 'Outline'], ['ideas', 'Ideas'], ['notes', 'Notes']];
    const KIND = ['Just having fun with it', 'A proper review', 'Showing off the game', 'Telling the story', 'Something else'];
    const stdSec = (which) => (which === 'intro' ? { id: 'intro', standard: 'intro', title: 'Brand intro', purpose: 'The channel title. Every episode opens with it.' } : { id: 'outro', standard: 'outro', title: 'Outro', purpose: 'Like, subscribe, what is coming next. Every episode ends with it.' });
    function addStd(which) { if (D.sections.some((s) => s.standard === which)) return; const id = newSection(which === 'intro' ? 0 : D.sections.length); Object.assign(D.sections.find((s) => s.id === id), stdSec(which)); }

    function goalsTab() {
      const c = el('div', 'sb-sec sb-goals'); const dir = D.direction || (D.direction = {}); const setDir = () => save();
      c.appendChild(el('h3', null, 'What is this episode?')); c.appendChild(el('div', 'hint', 'This is the direction. Everything else on the board is picked and ordered to serve it, by you and by Claude.'));
      const chips = el('div', 'sb-chips'); KIND.forEach((k) => { const bt = el('button', 'chip' + (dir.kind === k ? ' on' : ''), k); bt.addEventListener('click', () => { dir.kind = dir.kind === k ? '' : k; setDir(); }); chips.appendChild(bt); }); c.appendChild(chips);
      const field = (label, key, ph, rows) => { c.appendChild(el('label', 'sb-lab', label)); const t = el(rows ? 'textarea' : 'input'); if (rows) t.rows = rows; else t.type = 'text'; t.value = dir[key] || ''; t.placeholder = ph; t.addEventListener('change', () => { dir[key] = t.value.trim(); setDir(); }); c.appendChild(t); };
      field('The point of the episode, in a sentence or two', 'point', 'What should someone walk away with? What is the joke of the whole thing?', 3);
      field('Play up', 'playUp', 'The things to lean on: a character, a running gag, a kind of moment');
      field('Play down', 'playDown', 'The things to skip or keep short');
      const pr = dir.proposal; if (pr && !dir.point && !dir.kind) { const box = el('div', 'sb-idea'); box.appendChild(el('span', 'kind', cap(pr.by || 'claude') + "'s read")); box.appendChild(el('span', 'txt', pr.kind + '. ' + pr.point + ' Play up: ' + pr.playUp + ' Play down: ' + pr.playDown));
        const y = el('button', 'ghost', 'Use this'); y.addEventListener('click', () => { Object.assign(dir, { kind: pr.kind, point: pr.point, playUp: pr.playUp, playDown: pr.playDown }); setDir(); }); box.appendChild(y); box.appendChild(el('span')); c.appendChild(box); }
      c.appendChild(el('h3', 'gap', 'Every episode has')); const stdRow = el('div', 'wt-btns');
      [['intro', 'the brand intro'], ['outro', 'the outro']].forEach(([w, name]) => { const hasIt = D.sections.some((s) => s.standard === w); const bt = el('button', 'ghost', hasIt ? cap(name) + ' is on the board' : 'Add ' + name); bt.disabled = hasIt; bt.addEventListener('click', () => { addStd(w); save(); }); stdRow.appendChild(bt); }); c.appendChild(stdRow);
      c.appendChild(el('div', 'hint', 'These are sections to make, not parts of the recording. Assembler cannot add them to the video yet.'));
      return c;
    }
    function secCard(sec, n) {
      const card = el('div', 'sb-sec' + (sec.clips.length || sec.made ? '' : ' empty-sec') + (sec.made ? ' made' : '')); const head = el('div', 'sb-head');
      head.appendChild(el('span', 'num', String(n + 1)));
      const title = el('input'); title.type = 'text'; title.value = sec.title; title.maxLength = 80; title.addEventListener('change', () => { sec.title = title.value.trim() || sec.title; save(); }); head.appendChild(title);
      const aim = el('label', 'sb-aim'); aim.appendChild(el('span', null, clock(sec.seconds) + ' of')); const ai = el('input'); ai.type = 'text'; ai.value = sec.target ? clock(sec.target) : ''; ai.placeholder = '0:00'; ai.title = 'How long this section should run in the finished video. Type 1:30, or seconds like 90.';
      ai.addEventListener('change', () => { const v = /:/.test(ai.value) ? secs(ai.value) : (ai.value.trim() ? +ai.value : null); sec.target = v && v > 0 ? Math.round(v) : null; save(); }); aim.appendChild(ai); head.appendChild(aim);
      const up = el('button', 'ghost', 'Up'); up.disabled = n === 0; up.addEventListener('click', () => { D.sections.splice(n - 1, 0, D.sections.splice(n, 1)[0]); save(); });
      const dn = el('button', 'ghost', 'Down'); dn.disabled = n === D.sections.length - 1; dn.addEventListener('click', () => { D.sections.splice(n + 1, 0, D.sections.splice(n, 1)[0]); save(); });
      const off = el('button', 'ghost', 'Take off'); off.title = 'Take this whole section off the board.'; off.addEventListener('click', () => { if (confirm('Take "' + sec.title + '" off the board?')) { D.sections.splice(n, 1); save(); } });
      head.appendChild(up); head.appendChild(dn); head.appendChild(off); card.appendChild(head);
      const rg = el('div', 'sb-range'); const fi = el('input'), ti = el('input'); [fi, ti].forEach((x) => { x.type = 'text'; x.placeholder = 'm:ss'; }); fi.value = sec.made ? '' : clock(sec.from); ti.value = sec.made ? '' : clock(sec.to);
      const setRange = () => { const a = secs(fi.value), z = secs(ti.value); if (!fi.value.trim() && !ti.value.trim()) { sec.from = null; sec.to = null; save(); return; } if (a == null || z == null || z <= a) { note('Type both times like 10:35 and 17:48, with the end after the start.'); return; } sec.from = a; sec.to = z; save(); };
      fi.addEventListener('change', setRange); ti.addEventListener('change', setRange);
      rg.appendChild(el('span', null, sec.made ? 'Not from the recording: something to make or bring in. To draw on the recording, type from' : 'Draws on the recording from')); rg.appendChild(fi); rg.appendChild(el('span', null, 'to')); rg.appendChild(ti);
      if (!sec.made) { const pl = el('button', 'link', 'Play'); pl.addEventListener('click', () => play(sec.from, sec.to)); rg.appendChild(pl); }
      const mine = (D.ideas || []).filter((i) => i.section === sec.id && i.status !== 'no'); if (mine.length) { const ib = el('button', 'link sb-ideas-link', mine.length + (mine.length === 1 ? ' idea' : ' ideas')); ib.addEventListener('click', () => { S.tab = 'ideas'; draw(); }); rg.appendChild(ib); }
      card.appendChild(rg);
      const pur = el('textarea', 'sb-purpose'); pur.rows = 2; pur.value = sec.purpose || ''; pur.placeholder = 'What is this section for? What does the viewer get from it?'; pur.addEventListener('change', () => { sec.purpose = pur.value.trim(); save(); }); card.appendChild(pur);
      (sec.notes || []).forEach((t, k) => { const d = el('div', 'sb-note free'); d.appendChild(el('span', null, noteText(t))); const x = el('button', 'link', 'Remove'); x.addEventListener('click', () => { sec.notes.splice(k, 1); save(); }); d.appendChild(x); card.appendChild(d); });
      sec.flags.forEach((t) => card.appendChild(el('div', 'sb-note', t)));
      sec.clips.forEach((c) => {
        const cr = el('div', 'sb-clip'); const t = el('button', 't', clock(c.start) + ' to ' + clock(c.end)); t.addEventListener('click', () => play(c.start, c.end)); cr.appendChild(t);
        const tx = el('span', 'txt', c.text || ''); if (c.by === 'board' || c.reason) { tx.textContent = ''; tx.appendChild(el('b', 'by', c.reason ? 'Why: ' + c.reason : 'Board pick')); tx.appendChild(document.createTextNode(' ' + (c.text || ''))); tx.title = (c.reason ? c.reason + '\n\n' : '') + (c.text || ''); } cr.appendChild(tx);
        const rm = el('button', 'link', 'Take out'); rm.title = 'Take this clip out of the video. It stays listed under "Not in the video".';
        rm.addEventListener('click', () => { if (c.mark) { sec.removed = (sec.removed || []).concat([c.mark]); sec.must = (sec.must || []).filter((x) => x !== c.mark); } else sec.extra = (sec.extra || []).filter((x) => !(x.start === c.start && x.end === c.end)); save(); }); cr.appendChild(rm); card.appendChild(cr);
      });
      if (sec.out.length) { const det = el('details', 'sb-out'); det.open = S.openOut.has(sec.id); det.addEventListener('toggle', () => { if (det.open) S.openOut.add(sec.id); else S.openOut.delete(sec.id); });
        det.appendChild(el('summary', null, 'Not in the video from this part: ' + sec.out.length));
        sec.out.forEach((c) => { const cr = el('div', 'sb-clip'); const t = el('button', 't', clock(c.start) + ' to ' + clock(c.end)); t.addEventListener('click', () => play(c.start, c.end)); cr.appendChild(t);
          const tx = el('span', 'txt'); tx.appendChild(el('b', 'by', c.why)); tx.appendChild(document.createTextNode(' ' + (c.text || ''))); cr.appendChild(tx);
          const pb = el('button', 'link', 'Put in'); pb.addEventListener('click', () => { sec.must = (sec.must || []).concat([c.mark]); sec.removed = (sec.removed || []).filter((x) => x !== c.mark); sec.fitOut = (sec.fitOut || []).filter((x) => x !== c.mark); save(); }); cr.appendChild(pb); det.appendChild(cr); });
        card.appendChild(det); }
      card.appendChild(adder(sec.id, 'A note or an idea for this section'));
      return card;
    }
    // An idea, with every time it mentions as something to play and the line said there.
    function ideaCard(i) {
      const wrap = el('div', 'sb-ideacard'); wrap.appendChild(ideaRow(i));
      (i.plays || []).forEach((pl) => { const cr = el('div', 'sb-clip'); const t = el('button', 't', 'Play ' + pl.label); t.addEventListener('click', () => play(pl.start, pl.end)); cr.appendChild(t); const tx = el('span', 'txt', pl.text || 'Nobody is talking here.'); tx.title = pl.text || ''; cr.appendChild(tx); cr.appendChild(el('span')); wrap.appendChild(cr); });
      return wrap;
    }
    function ideasTab(into) {
      const live = (D.ideas || []).filter((i) => i.status !== 'no'); const group = (title, items, secId) => { const c = el('div', 'sb-sec sb-whole'); c.appendChild(el('h3', null, title)); items.forEach((i) => c.appendChild(ideaCard(i))); if (!items.length) c.appendChild(el('div', 'hint', 'No ideas here yet.')); c.appendChild(adder(secId, 'An idea: an intro, a meme, a sound bite, an outside clip, talking heads')); into.appendChild(c); };
      group('For the whole episode', live.filter((i) => !i.section || !D.sections.some((s) => s.id === i.section)), null);
      D.sections.forEach((s, n) => { const it = live.filter((i) => i.section === s.id); if (it.length) group((n + 1) + '. ' + s.title, it, s.id); });
      const no = (D.ideas || []).filter((i) => i.status === 'no'); if (no.length) { const det = el('details', 'sb-out sb-said-no'); det.appendChild(el('summary', null, 'Ideas you said no to: ' + no.length)); no.forEach((i) => { const d = el('div', 'sb-clip'); d.appendChild(el('span', 't', i.kind)); d.appendChild(el('span', 'txt', i.text)); const bk = el('button', 'link', 'Bring back'); bk.addEventListener('click', () => { i.status = 'open'; save(); }); d.appendChild(bk); det.appendChild(d); }); into.appendChild(det); }
    }
    function notesTab(into) {
      const c = el('div', 'sb-sec sb-whole'); c.appendChild(el('h3', null, 'Notes for the whole episode'));
      (D.notes || []).forEach((t, k) => { const d = el('div', 'sb-note free'); d.appendChild(el('span', null, noteText(t))); const x = el('button', 'link', 'Remove'); x.addEventListener('click', () => { D.notes.splice(k, 1); save(); }); d.appendChild(x); c.appendChild(d); });
      if (!(D.notes || []).length) c.appendChild(el('div', 'hint', 'Anything to remember while shaping this one: a title idea, something to check, a thing one of you said.'));
      c.appendChild(adder(null, 'A note for the whole episode')); into.appendChild(c);
      D.sections.forEach((s, n) => { const all = (s.notes || []).map(noteText).concat(s.flags); if (!all.length) return; const k = el('div', 'sb-sec sb-whole'); k.appendChild(el('h3', null, (n + 1) + '. ' + s.title)); all.forEach((t) => k.appendChild(el('div', 'sb-note', t))); into.appendChild(k); });
    }

    function draw() {
      if (document.activeElement !== goal) goal.value = D.goal ? clock(D.goal) : '';
      const total = D.sections.reduce((n, s) => n + s.seconds, 0); const open = (D.ideas || []).filter((i) => i.status === 'open').length;
      stats.innerHTML = ''; [['Sections', D.sections.length], ['Clips picked', D.sections.reduce((n, s) => n + s.clips.length, 0)], ['Length so far', clock(total) + (D.goal ? ' of ' + clock(D.goal) : '')], ['Ideas to answer', open]].forEach(([k, v]) => { const d = el('div', 'mm-stat'); d.appendChild(el('b', null, String(v))); d.appendChild(el('span', null, k)); stats.appendChild(d); });
      facts.innerHTML = ''; if (D.summary) facts.appendChild(el('div', 'sb-summary', D.summary));
      const dir = D.direction || {}; facts.appendChild(el('div', dir.point || dir.kind ? 'sb-summary' : 'sb-warn', dir.point || dir.kind ? 'Direction: ' + [dir.kind, dir.point].filter(Boolean).join('. ') : 'No direction yet. Open "Episode goals" and say what this episode is.'));
      facts.appendChild(el('div', null, 'Drafted by ' + (D.draftedBy === 'rules' ? 'simple rules: grouped by scene, in recording order' : cap(D.draftedBy)) + (D.editedBy ? ', then changed by ' + cap(D.editedBy) : '') + '.'));
      facts.appendChild(el('div', null, r.found ? 'Marker found ' + r.found + ' moments. ' + r.pool + ' are kept by a person.' : 'Marker has not found any moments yet. Open Marker once so there is something to pick from.'));
      facts.appendChild(el('div', null, 'To have the board reworked, tell your Claude chat what you want: "open with the Vincent fight", "group the Stone Cold moments", "where could a meme go?". It rewrites the board and adds ideas, and you see them here.'));
      const noteCount = (D.notes || []).length + D.sections.reduce((n, s) => n + (s.notes || []).length + s.flags.length, 0);
      tabs.innerHTML = ''; TABS.forEach(([id, name]) => { const count = id === 'ideas' ? open : id === 'notes' ? noteCount : id === 'outline' ? D.sections.length : 0; const bt = el('button', 'sb-tab' + (S.tab === id ? ' on' : ''), name + (count ? '  ' + count : '')); bt.addEventListener('click', () => { S.tab = id; draw(); list.scrollTop = 0; }); tabs.appendChild(bt); });
      list.innerHTML = '';
      if (S.tab === 'goals') list.appendChild(goalsTab());
      else if (S.tab === 'ideas') ideasTab(list);
      else if (S.tab === 'notes') notesTab(list);
      else { const plus = (at) => { const a = el('button', 'link sb-plus', '+ Add a section here'); a.addEventListener('click', () => { newSection(at); save(); }); return a; };
        list.appendChild(plus(0)); D.sections.forEach((sec, n) => { if (sec.bridge) list.appendChild(el('div', 'sb-bridge', 'Bridge: ' + sec.bridge)); list.appendChild(secCard(sec, n)); list.appendChild(plus(n + 1)); }); }
    }
    draw(); work.appendChild(right); b.appendChild(work);
  }
  $('sbProject').addEventListener('change', (e) => { S.folder = e.target.value || null; api.remember(S.folder); open(); });
  window.addEventListener('focus', () => { if (S.folder && document.querySelector('.sb-list') && !document.activeElement.matches('input, textarea, select')) open(); });
  refresh();
})();
