// Story Board's screen. The episode as sections in order, with its length, notes and ideas. Fit it, change it, send it on.
(function () {
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const cap = (x) => String(x || '').charAt(0).toUpperCase() + String(x || '').slice(1);
  const clock = (t) => { t = Math.max(0, Math.round(t)); const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0'); };      // the same as the video player and every other tool: 1:21:06, not 81:06
  const api = window.hub.storyboard;
  const S = { projects: [], folder: null, player: null, stopAt: null, user: null, openOut: new Set(), tab: 'outline', playId: 0, openSec: new Set(), openIdea: new Set(), addOpen: null, setOpen: null, editEntry: null, editJoin: null };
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
  async function draft(say) { note(''); const r = await api.draft(S.folder, say && say.text !== undefined ? say : undefined); if (!r.ok) { note(r.error); return; } await refresh(); }
  function play(a, b, done) { const p = S.player; if (!p) return; const my = ++S.playId; p.currentTime = Math.max(0, a); p.play().catch(() => {}); const w = () => { if (S.playId !== my) return; if (p.currentTime >= b || p.ended) { p.pause(); if (done) done(); return; } requestAnimationFrame(w); }; requestAnimationFrame(w); }
  function playAll(list) { let k = 0; const next = () => { if (k >= list.length) return; const x = list[k++]; play(x.start, x.end, next); }; next(); }

  async function open() {
    note(''); if (S.player) S.player.pause();
    const p = S.projects.find((x) => x.folder === S.folder);
    if (!p) return explain('No project yet', 'In the BiT Hub window, go to Projects and pick a project. Then come back.');
    let r = await api.load(p.folder);
    // Story Board finds the moments itself. Nobody should have to open Marker first.
    if (r && !r.found && r.hasTranscript && window.hub.marker) { try { await window.hub.marker.find(p.folder); r = await api.load(p.folder); } catch (err) { /* carry on without */ } }
    if (!r.hasTranscript) return explain('Run BiT Sense on "' + p.name + '" first', 'Story Board lays out the whole recording before anything is picked. It needs to know what is in it.');
    if (!r.board) { // Goals first. Say what the episode is, then the outline is made for it.
      const box = el('div', 'empty ls-start sb-first'); box.appendChild(el('h2', null, 'What is "' + p.name + '" going to be?'));
      box.appendChild(el('div', null, 'Start with the goal, not the clips. Say what this episode is for, how long, what to play up and what to keep short. The outline, the picks and the ideas are all made to serve it. You can keep adding to it afterwards.'));
      const t = el('textarea'); t.rows = 6; t.placeholder = 'A stupid 12-minute run through a silly game. Lean on the running gags and the janky characters. Fast through the cutscenes...'; box.appendChild(t);
      const b = el('button', null, 'Create the outline'); b.addEventListener('click', () => draft({ text: t.value })); box.appendChild(b);
      if (!r.hasScenes) box.appendChild(el('div', 'hint', 'There is no scene log yet, so the outline will be one big section. Ask Claude for the scene log first for a much better board.'));
      body().innerHTML = ''; body().appendChild(box); S.tab = 'outline'; return; }
    const dd = r.board.direction || {}; if (!S.tabSet) { S.tab = dd.kind || (dd.entries || []).some((x) => x.by !== 'claude') ? 'outline' : 'goals'; S.tabSet = true; }
    show(r, p);
  }

  const KINDS = ['Note', 'Idea', 'Intro', 'Outro', 'Meme', 'Sound bite', 'Outside clip', 'Talking heads', 'Voiceover', 'Bridge', 'Foreshadow', 'Running gag'];
  const secs = (v) => { const h = /^\s*(\d+):(\d{1,2}):(\d{1,2})\s*$/.exec(v || ''); if (h) return +h[1] * 3600 + +h[2] * 60 + +h[3]; const m = /^\s*(\d+):(\d{1,2})\s*$/.exec(v || ''); if (m) return +m[1] * 60 + +m[2]; return /^\s*\d+(\.\d+)?\s*$/.test(v || '') ? +v * 60 : null; };

  function show(r, p) {
    const D = r.board; const b = body(); b.innerHTML = ''; const who = (S.user || 'someone');
    const work = el('div', 'mm-work'); const left = el('div', 'mm-left');
    if (r.mediaUrl) { const v = el(r.isVideo ? 'video' : 'audio'); v.src = r.mediaUrl; v.controls = true; v.preload = 'metadata'; left.appendChild(v); S.player = v; } else S.player = null;
    const stats = el('div', 'mm-stats'); left.appendChild(stats);
    const save = async (then) => { const x = await api.save({ folder: S.folder, sections: D.sections, goal: D.goal, notes: D.notes, ideas: D.ideas, direction: D.direction, made: D.made, reviewOk: D.reviewOk }); if (!x.ok) { note(x.error); return; } if (then) await then(); const fresh = await api.load(S.folder); Object.assign(D, fresh.board); r.found = fresh.found; r.review = fresh.review; r.hasMotion = fresh.hasMotion; draw(); };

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
    const sendIt = async () => { let x = await api.send(S.folder); if (x.ask) { if (!confirm(x.ask)) return null; x = await api.send(S.folder, true); } if (!x.ok) { note(x.error); return null; } return x; };
    const tail = (x) => (x.files ? ' ' + x.files + (x.files === 1 ? ' file goes' : ' files go') + ' in with them.' : '') + (x.toMake ? ' ' + x.toMake + (x.toMake === 1 ? ' scene to make has' : ' scenes to make have') + ' no file yet, so ' + (x.toMake === 1 ? 'it is' : 'they are') + ' left out for now.' : '');
    // One button for the whole way: the board goes to the Cutter's list and Assembler makes the video from it, here, without opening either.
    const make = el('button', null, 'Make the video'); make.title = 'Sends the board and has Assembler make the video, in one go. The file lands in the project\'s renders folder.';
    const prog = el('div', 'mm-progress'); prog.hidden = true; const pfill = el('div'); prog.appendChild(pfill); const pstage = el('div', 'mm-legend'); pstage.hidden = true; const stopB = el('button', 'link', 'Stop'); stopB.hidden = true; stopB.addEventListener('click', () => window.hub.assembler.cancel());
    if (!S.progHook) { S.progHook = true; window.hub.assembler.onProgress((m) => { if (S.onProg) S.onProg(m); }); }
    make.addEventListener('click', async () => {
      if (S.making) return; const x = await sendIt(); if (!x) return;
      S.making = true; make.disabled = true; make.textContent = 'Making the video...'; madeBox.hidden = true; prog.hidden = false; pstage.hidden = false; stopB.hidden = false; pfill.style.width = '0'; pstage.textContent = 'Starting...'; note('Making the video: ' + x.clips + ' clips, ' + clock(x.seconds) + '.' + tail(x));
      S.onProg = (m) => { if (m.event === 'progress') { pfill.style.width = (m.done * 100).toFixed(1) + '%'; pstage.textContent = 'Clip ' + m.part + ' of ' + m.parts + (m.secondsLeft != null ? ', about ' + clock(m.secondsLeft) + ' left' : ''); } else if (m.event === 'start') pstage.textContent = m.encoder === 'h264_nvenc' ? 'Using the graphics card.' : 'Using the processor. This is the slow way.'; };
      const r2 = await window.hub.assembler.run(S.folder);
      S.making = false; S.onProg = null; make.disabled = false; make.textContent = 'Make the video'; prog.hidden = true; pstage.hidden = true; stopB.hidden = true;
      if (!r2.ok) { note(r2.error); return; }
      S.lastMade = { folder: S.folder, name: r2.name, seconds: r2.seconds, at: Date.now() }; showMade(); note('Done. ' + r2.name + ' is made.');
    });
    const madeBox = el('div', 'sb-madebox'); madeBox.hidden = true;
    function showMade() { const m = S.lastMade; if (!m || m.folder !== S.folder) { madeBox.hidden = true; return; } madeBox.hidden = false; madeBox.innerHTML = ''; madeBox.appendChild(el('b', null, 'The video is made')); madeBox.appendChild(el('span', null, m.name + ', ' + clock(m.seconds) + ', finished at ' + new Date(m.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) + '.')); const sh = el('button', 'ghost', 'Show the file'); sh.addEventListener('click', () => window.hub.assembler.showRender({ folder: m.folder, name: m.name })); madeBox.appendChild(sh); }
    row.appendChild(make); left.appendChild(row); left.appendChild(prog); left.appendChild(pstage); left.appendChild(stopB); left.appendChild(madeBox); showMade();
    const only = el('button', 'link sb-only', 'Only send it to the Cutter, to trim by hand first'); only.addEventListener('click', async () => { const x = await sendIt(); if (x) note('Sent: ' + x.clips + ' clips, ' + clock(x.seconds) + '.' + tail(x) + ' Open the Cutter to trim.'); }); left.appendChild(only);
    work.appendChild(left);
    const right = el('div', 'mm-right'); const nextBox = el('div', 'sb-next'); right.appendChild(nextBox); const tabs = el('div', 'sb-tabs'); right.appendChild(tabs); const list = el('div', 'ls-list sb-list'); right.appendChild(list);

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

    const TABS = [['goals', 'Episode goals'], ['outline', 'Outline'], ['ideas', 'Ideas'], ['make', 'To make'], ['review', 'Review'], ['notes', 'Notes']];
    const TKIND = ['Hard cut', 'From the game', 'Sound', 'Voiceover line', 'Title card', 'Scene to make'];
    const NOMAKE = ['Hard cut', 'From the game'];      // nothing to make for these: they are already in the footage
    const USES = ['Overlay', 'Sound', 'Video', 'Voiceover', 'Text on screen', 'Cut'];
    const SCENES = ['Talking heads', 'Acted-out scene', 'Outside clip', 'Meme', 'Title card'];
    const NEEDS = ['Intro', 'Outro', 'Meme', 'Sound bite', 'Outside clip', 'Talking heads', 'Voiceover', 'Running gag', 'Foreshadow'];
    const KIND = ['Just having fun with it', 'A proper review', 'Showing off the game', 'Telling the story', 'Something else'];
    const stdSec = (which) => (which === 'intro' ? { id: 'intro', standard: 'intro', title: 'Brand intro', purpose: 'The channel title. Every episode opens with it.' } : { id: 'outro', standard: 'outro', title: 'Outro', purpose: 'Like, subscribe, what is coming next. Every episode ends with it.' });
    function addStd(which) { if (D.sections.some((s) => s.standard === which)) return; const id = newSection(which === 'intro' ? 0 : D.sections.length); Object.assign(D.sections.find((s) => s.id === id), stdSec(which)); }

    function goalsTab() {
      const c = el('div', 'sb-pane'); const dir = D.direction || (D.direction = {}); dir.entries = dir.entries || []; const pr = dir.proposal || {};
      c.appendChild(el('h3', null, 'What kind of episode is this?'));
      const chips = el('div', 'sb-chips'); KIND.forEach((k) => { const bt = el('button', 'chip' + (dir.kind === k ? ' on' : (!dir.kind && pr.kind === k ? ' pick' : '')), k); if (!dir.kind && pr.kind === k) bt.title = "Claude's guess. Click to agree."; bt.addEventListener('click', () => { dir.kind = dir.kind === k ? '' : k; save(); }); chips.appendChild(bt); }); c.appendChild(chips);
      c.appendChild(el('h3', 'gap', 'The direction'));
      c.appendChild(el('div', 'hint', 'What the episode is for, what to play up, what to keep short. Anyone can add to it. Every pick is judged against all of it.'));
      dir.entries.forEach((e, k) => {
        const row = el('div', 'sb-entry'); row.appendChild(el('div', 'who', cap(e.by)));
        if (S.editEntry === k) { const t = el('textarea'); t.rows = 5; t.value = e.text; row.appendChild(t); const ok = el('button', 'ghost', 'Save'); ok.addEventListener('click', () => { e.text = t.value.trim() || e.text; S.editEntry = null; save(); }); row.appendChild(ok); setTimeout(() => t.focus(), 0); }
        else { row.appendChild(el('div', 'txt', e.text)); const acts = el('div', 'acts'); const ed = el('button', 'link', 'Edit'); ed.addEventListener('click', () => { S.editEntry = k; draw(); }); const rm = el('button', 'link', 'Remove'); rm.addEventListener('click', () => { if (confirm('Remove this from the direction?')) { dir.entries.splice(k, 1); save(); } }); acts.appendChild(ed); acts.appendChild(rm); row.appendChild(acts); }
        c.appendChild(row);
      });
      const box = el('div', 'sb-entry new'); box.appendChild(el('div', 'who', cap(who))); const t = el('textarea'); t.rows = 3; t.id = 'sbDirAdd'; t.placeholder = dir.entries.length ? 'Add your own context. What is missing, what you would change, what this episode is really about.' : 'What is the point of this episode? What should it play up?'; box.appendChild(t);
      const go = el('button', null, 'Add to the direction'); go.addEventListener('click', () => { const v = t.value.trim(); if (!v) { t.focus(); return; } dir.entries.push({ by: who, text: v }); save(); note('Added. Keep going if there is more. When you are done, have the board reworked to match.'); }); box.appendChild(go); c.appendChild(box);
      c.appendChild(el('h3', 'gap', 'Every episode has')); const stdRow = el('div', 'wt-btns');
      [['intro', 'the brand intro'], ['outro', 'the outro']].forEach(([w, name]) => { const hasIt = D.sections.some((s) => s.standard === w); const bt = el('button', 'ghost', hasIt ? cap(name) + ' is on the board' : 'Add ' + name); bt.disabled = hasIt; bt.addEventListener('click', () => { addStd(w); save(); }); stdRow.appendChild(bt); }); c.appendChild(stdRow);
      return c;
    }
    // One section. Shut, it is a single line: what it is, how long it runs against its aim, and what is waiting. Open, it is the clips.
    function secCard(sec, n) {
      const isOpen = S.openSec.has(sec.id); const card = el('div', 'sb-row' + (isOpen ? ' open' : '') + (sec.made ? ' made' : '') + (!sec.made && !sec.clips.length ? ' empty-sec' : ''));
      const problems = sec.flags.filter((f) => !/^Note on /.test(f)); const mine = (D.ideas || []).filter((i) => i.section === sec.id && i.status !== 'no'); const notes = sec.notes || [];
      const head = el('div', 'sb-rowhead'); head.addEventListener('click', () => { if (isOpen) S.openSec.delete(sec.id); else S.openSec.add(sec.id); draw(); });
      head.appendChild(el('span', 'num', String(n + 1))); head.appendChild(el('span', 'ttl', sec.title));
      const meter = el('span', 'sb-meter' + (sec.target && sec.seconds > sec.target * 1.15 ? ' over' : '')); const fillEl = el('i'); fillEl.style.width = (sec.target ? Math.min(100, sec.seconds / sec.target * 100) : (sec.seconds ? 100 : 0)) + '%'; meter.appendChild(fillEl); if (!sec.made) head.appendChild(meter); else head.appendChild(el('span'));
      head.appendChild(el('span', 'len' + (sec.made && sec.file ? ' ok' : ''), sec.made ? (sec.file ? 'has its file' : 'to make') : clock(sec.seconds) + (sec.target ? ' / ' + clock(sec.target) : '')));
      const tags = el('span', 'tags'); if (!sec.made) tags.appendChild(el('span', 'tag', sec.clips.length + (sec.clips.length === 1 ? ' clip' : ' clips'))); if (problems.length) tags.appendChild(el('span', 'tag warn', problems.length + ' to sort out')); if (mine.length) tags.appendChild(el('span', 'tag idea', mine.length + (mine.length === 1 ? ' idea' : ' ideas'))); if (notes.length) tags.appendChild(el('span', 'tag', notes.length + (notes.length === 1 ? ' note' : ' notes'))); head.appendChild(tags);
      const mv = el('span', 'mv'); const up = el('button', 'ghost', '\u25B2'); up.title = 'Earlier in the episode'; up.disabled = n === 0; up.addEventListener('click', (e) => { e.stopPropagation(); D.sections.splice(n - 1, 0, D.sections.splice(n, 1)[0]); save(); });
      const dn = el('button', 'ghost', '\u25BC'); dn.title = 'Later in the episode'; dn.disabled = n === D.sections.length - 1; dn.addEventListener('click', (e) => { e.stopPropagation(); D.sections.splice(n + 1, 0, D.sections.splice(n, 1)[0]); save(); }); mv.appendChild(up); mv.appendChild(dn); head.appendChild(mv);
      card.appendChild(head); if (!isOpen) return card;
      const bodyEl = el('div', 'sb-rowbody');
      bodyEl.appendChild(el('div', 'sb-purpose-t', sec.purpose || (sec.made ? 'Not from the recording: something to make or bring in.' : 'No purpose written yet.')));
      if (sec.clips.length > 1) { const pace = el('div', 'sb-pace'); pace.title = 'The rhythm of this section. Short blocks are quick shots, long ones are where it breathes.'; sec.clips.forEach((c) => { const L = c.end - c.start; const bl = el('i', L <= 6 ? 'q' : (L >= 20 ? 'l' : '')); bl.style.flexGrow = String(Math.max(1.5, L)); bl.title = clock(c.start) + ', ' + Math.round(L) + ' seconds'; bl.addEventListener('click', () => play(c.start, c.end)); pace.appendChild(bl); }); bodyEl.appendChild(pace); }
      if (sec.made) { const fr = el('div', 'sb-file' + (sec.file ? ' has' : '')); fr.appendChild(el('span', null, sec.file ? (sec.file.from === 'library' ? 'The channel\'s ' + (sec.standard === 'intro' ? 'brand intro' : 'outro') + ', used for every episode: ' : 'File: ') + sec.file.name : (sec.standard ? 'No file yet. Choose it once and every episode uses it.' : 'No file yet. When this scene is made, choose its video and Assembler puts it in here.')));
        const pickB = el('button', 'ghost', sec.file ? 'Change the file' : 'Choose the file'); pickB.addEventListener('click', async () => { const x = await api.attach({ folder: S.folder, id: sec.id }); if (x.ok) { const fresh = await api.load(S.folder); Object.assign(D, fresh.board); draw(); note('Added. Assembler will put it in at this point of the episode.'); } else if (!x.cancelled) note(x.error); }); fr.appendChild(pickB);
        if (!sec.standard) { const mk = el('button', 'ghost', 'Make a card'); mk.title = 'Open Text Tool to make words on screen for this scene.'; mk.addEventListener('click', () => window.hub.openTool('text-tool')); fr.appendChild(mk); }
        if (sec.file && sec.file.from === 'project') { const rmB = el('button', 'link', 'Remove'); rmB.addEventListener('click', async () => { await api.detach({ folder: S.folder, id: sec.id }); const fresh = await api.load(S.folder); Object.assign(D, fresh.board); draw(); }); fr.appendChild(rmB); }
        bodyEl.appendChild(fr); }
      sec.clips.forEach((c) => {
        const cr = el('div', 'sb-clip'); const L = c.end - c.start; const t = el('button', 't', clock(c.start) + (L < 10 ? '  ' + L.toFixed(0) + ' s' : ' to ' + clock(c.end))); t.addEventListener('click', () => play(c.start, c.end)); cr.appendChild(t);
        const tx = el('span', 'txt'); if (c.picture) { const pb = el('b', 'by pic', 'Cut on the picture'); pb.title = c.picture + ' Click to go back to cutting this one on the words.'; pb.addEventListener('click', () => { sec.noPicture = (sec.noPicture || []).concat([c.key]); save(); }); tx.appendChild(pb); }
        if (c.quick != null) { const q = el('b', 'by quick', 'Quick hit'); q.title = 'Cut down to the punchline. Click to go back to the whole clip.'; q.addEventListener('click', () => { delete sec.trim[c.mark]; save(); }); tx.appendChild(q); } if (c.note) tx.appendChild(el('b', 'by warn', c.note)); if (c.by === 'board' && !c.reason) tx.appendChild(el('b', 'by', 'Board pick')); tx.appendChild(document.createTextNode(c.quick || c.text || '')); tx.title = c.text || ''; if (c.reason) { const why = el('em', 'why', c.reason); tx.appendChild(why); } cr.appendChild(tx);
        const adj = el('span', 'sb-adj'); const nudge = (side, by) => { sec.pad = sec.pad || {}; const p = (sec.pad[c.key] || [0, 0]).slice(); p[side] = Math.round(((+p[side] || 0) + by) * 10) / 10; sec.pad[c.key] = p; save(); };
        const nb = (label, title, side, by) => { const b = el('button', 'ghost', label); b.title = title; b.addEventListener('click', () => nudge(side, by)); return b; };
        adj.appendChild(el('span', null, 'start')); adj.appendChild(nb('\u25C2', 'Start 2 seconds earlier: show more of what led to it', 0, 2)); adj.appendChild(nb('\u25B8', 'Start 2 seconds later', 0, -2));
        adj.appendChild(el('span', null, 'end')); adj.appendChild(nb('\u25C2', 'End 2 seconds earlier', 1, -2)); adj.appendChild(nb('\u25B8', 'End 2 seconds later: let it play on', 1, 2));
        if (c.pad && (c.pad[0] || c.pad[1])) { const z = el('button', 'link', 'reset'); z.title = 'Back to the clip as it was picked'; z.addEventListener('click', () => { delete sec.pad[c.key]; save(); }); adj.appendChild(z); }
        cr.appendChild(adj);
        const rm = el('button', 'link', 'Take out'); rm.title = 'Take this clip out of the video. It stays listed under "Not in the video".';
        rm.addEventListener('click', () => { if (c.mark) { sec.removed = (sec.removed || []).concat([c.mark]); sec.must = (sec.must || []).filter((x) => x !== c.mark); } else sec.extra = (sec.extra || []).filter((x) => !(x.start === c.start && x.end === c.end)); save(); }); cr.appendChild(rm); bodyEl.appendChild(cr);
      });
      if (sec.out.length) { const det = el('details', 'sb-out'); det.open = S.openOut.has(sec.id); det.addEventListener('toggle', () => { if (det.open) S.openOut.add(sec.id); else S.openOut.delete(sec.id); });
        det.appendChild(el('summary', null, 'Not in the video from this part: ' + sec.out.length));
        sec.out.forEach((c) => { const cr = el('div', 'sb-clip'); const t = el('button', 't', clock(c.start) + ' to ' + clock(c.end)); t.addEventListener('click', () => play(c.start, c.end)); cr.appendChild(t);
          const tx = el('span', 'txt'); tx.appendChild(el('b', 'by', c.why)); tx.appendChild(document.createTextNode(c.text || '')); tx.title = c.text || ''; cr.appendChild(tx);
          const pb = el('button', 'link', 'Put in'); pb.addEventListener('click', () => { sec.must = (sec.must || []).concat([c.mark]); sec.removed = (sec.removed || []).filter((x) => x !== c.mark); sec.fitOut = (sec.fitOut || []).filter((x) => x !== c.mark); save(); }); cr.appendChild(pb); det.appendChild(cr); });
        bodyEl.appendChild(det); }
      if (problems.length || notes.length) { const side = el('div', 'sb-side');
        problems.forEach((t) => side.appendChild(el('div', 'line warn', t)));
        notes.forEach((t, k) => { const d = el('div', 'line'); d.appendChild(el('span', null, noteText(t))); const x = el('button', 'link', 'Remove'); x.addEventListener('click', () => { sec.notes.splice(k, 1); save(); }); d.appendChild(x); side.appendChild(d); });
        bodyEl.appendChild(side); }
      const foot = el('div', 'sb-foot'); const link = (label, fn) => { const a = el('button', 'link', label); a.addEventListener('click', fn); foot.appendChild(a); };
      if (!sec.made) link('Play this stretch of the recording', () => play(sec.from, sec.to));
      link('+ Note or idea', () => { S.addOpen = S.addOpen === sec.id ? null : sec.id; draw(); });
      if (mine.length) link('See the ' + (mine.length === 1 ? 'idea' : mine.length + ' ideas'), () => { S.tab = 'ideas'; draw(); });
      link('+ Scene to make after this', () => { const id = newSection(n + 1, 'Scene to make'); S.openSec.add(id); S.setOpen = id; save(); });
      link('Change this section', () => { S.setOpen = S.setOpen === sec.id ? null : sec.id; draw(); }); bodyEl.appendChild(foot);
      if (S.addOpen === sec.id) bodyEl.appendChild(adder(sec.id, 'A note or an idea for this section'));
      if (S.setOpen === sec.id) { const set = el('div', 'sb-set'); const fld = (label, node) => { const l = el('label'); l.appendChild(el('span', null, label)); l.appendChild(node); set.appendChild(l); };
        const title = el('input'); title.type = 'text'; title.value = sec.title; title.maxLength = 80; title.addEventListener('change', () => { sec.title = title.value.trim() || sec.title; save(); }); fld('Name', title);
        const pur = el('textarea'); pur.rows = 3; pur.value = sec.purpose || ''; pur.placeholder = 'What is this section for? What does the viewer get from it?'; pur.addEventListener('change', () => { sec.purpose = pur.value.trim(); save(); }); fld('Purpose', pur);
        const ai = el('input'); ai.type = 'text'; ai.className = 'short'; ai.value = sec.target ? clock(sec.target) : ''; ai.placeholder = '1:30'; ai.addEventListener('change', () => { const v = /:/.test(ai.value) ? secs(ai.value) : (ai.value.trim() ? +ai.value : null); sec.target = v && v > 0 ? Math.round(v) : null; save(); }); fld('Length to aim for', ai);
        const rg = el('span', 'rg'); const fi = el('input'), ti = el('input'); [fi, ti].forEach((x) => { x.type = 'text'; x.className = 'short'; x.placeholder = 'm:ss'; }); fi.value = sec.made ? '' : clock(sec.from); ti.value = sec.made ? '' : clock(sec.to);
        const setRange = () => { const a = secs(fi.value), z = secs(ti.value); if (!fi.value.trim() && !ti.value.trim()) { sec.from = null; sec.to = null; save(); return; } if (a == null || z == null || z <= a) { note('Type both times like 10:35 and 17:48, with the end after the start.'); return; } sec.from = a; sec.to = z; save(); };
        fi.addEventListener('change', setRange); ti.addEventListener('change', setRange); rg.appendChild(fi); rg.appendChild(el('span', null, 'to')); rg.appendChild(ti); fld(sec.made ? 'Stretch of the recording (empty: not from the recording)' : 'Stretch of the recording it draws on', rg);
        const off = el('button', 'ghost', 'Take this section off the board'); off.addEventListener('click', () => { if (confirm('Take "' + sec.title + '" off the board?')) { D.sections.splice(n, 1); save(); } }); set.appendChild(off); bodyEl.appendChild(set); }
      card.appendChild(bodyEl); return card;
    }
    // An idea: one line shut. The bits it talks about are play buttons right on it. Click the text for all of it.
    function ideaCard(i) {
      const isOpen = S.openIdea.has(i.id); const wrap = el('div', 'sb-ideacard' + (isOpen ? ' open' : '') + (i.status === 'yes' ? ' in' : ''));
      const top = el('div', 'top'); top.appendChild(el('span', 'kind', i.kind)); const tx = el('div', 'txt', i.text); tx.title = 'Click to read all of it'; tx.addEventListener('click', () => { if (isOpen) S.openIdea.delete(i.id); else S.openIdea.add(i.id); draw(); }); top.appendChild(tx); wrap.appendChild(top);
      const pl = i.plays || [];
      if (pl.length) { const pr = el('div', 'plays'); pl.forEach((x) => { const b = el('button', 'playchip', '\u25B6 ' + x.label); b.title = x.text || ''; b.addEventListener('click', () => play(x.start, x.end)); pr.appendChild(b); });
        if (pl.length > 1) { const b = el('button', 'playchip all', '\u25B6 Play all ' + pl.length); b.addEventListener('click', () => playAll(pl)); pr.appendChild(b); } wrap.appendChild(pr); }
      const bar = el('div', 'bar'); bar.appendChild(el('span', 'by', i.by === 'story board' ? 'From the tool' : 'From ' + cap(i.by)));
      if (i.status === 'open') { const y = el('button', 'ghost', 'Use it'); y.addEventListener('click', () => { S.openIdea.add(i.id); useIdea(i); }); bar.appendChild(y); } else bar.appendChild(el('span', 'hint using', 'Using'));
      if (!isOpen) { const hw = el('button', 'link', i.how || (i.uses || []).length ? 'Change how' : 'Say how'); hw.addEventListener('click', () => { S.openIdea.add(i.id); draw(); }); bar.appendChild(hw); }
      const no = el('button', 'link', i.status === 'open' ? 'No' : 'Take off'); no.addEventListener('click', () => { i.status = 'no'; save(); }); bar.appendChild(no); wrap.appendChild(bar);
      if (!isOpen && (i.how || (i.uses || []).length)) wrap.appendChild(el('div', 'howline', 'How: ' + [(i.uses || []).join(', '), i.how].filter(Boolean).join('. ')));
      if (isOpen) { const how = el('div', 'how'); how.appendChild(el('span', 'lab', 'How will you use it?')); const chips = el('span', 'sb-chips');
        USES.forEach((x) => { const on = (i.uses || []).includes(x); const b = el('button', 'chip' + (on ? ' on' : ''), x); b.addEventListener('click', () => { i.uses = on ? i.uses.filter((y) => y !== x) : (i.uses || []).concat([x]); save(); }); chips.appendChild(b); }); how.appendChild(chips);
        const t = el('textarea'); t.rows = 2; t.value = i.how || ''; t.placeholder = 'What happens, and where else in the video it comes back. "Glass sound plus a crack overlay on every Stone Cold." "The line is the tease, the bass sting is the transition."'; t.addEventListener('change', () => { i.how = t.value.trim(); save(); }); how.appendChild(t); wrap.appendChild(how); }
      if (isOpen) pl.forEach((x) => { const cr = el('div', 'sb-clip'); const t = el('button', 't', clock(x.start) + ' to ' + clock(x.end)); t.addEventListener('click', () => play(x.start, x.end)); cr.appendChild(t); cr.appendChild(el('span', 'txt full', x.text || 'Nobody is talking here.')); cr.appendChild(el('span')); wrap.appendChild(cr); });
      return wrap;
    }
    function ideasTab(into) {
      const live = (D.ideas || []).filter((i) => i.status !== 'no'); const group = (title, items, secId) => { const c = el('div', 'sb-pane'); c.appendChild(el('h3', null, title)); items.forEach((i) => c.appendChild(ideaCard(i))); if (!items.length) c.appendChild(el('div', 'hint', 'No ideas here yet.')); if (!secId) c.appendChild(adder(secId, 'An idea: an intro, a meme, a sound bite, an outside clip, talking heads')); into.appendChild(c); };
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

    // What carries the viewer from the end of one section into the next.
    function joinRow(sec, prev) {
      const tr = sec.transition; const opts = sec.transitionOptions || (sec.transitionOptions = []); const isOpen = S.editJoin === sec.id; const row = el('div', 'sb-join' + (tr ? ' set' : '') + (isOpen ? ' open' : ''));
      const words = (c) => String((c && (c.quick || c.text)) || '').split('  ').filter(Boolean); const a = words(prev.clips[prev.clips.length - 1]).pop() || '', z = words(sec.clips[0])[0] || '';
      const same = (x, y) => x && y && x.kind === y.kind && x.text === y.text; const others = opts.filter((o) => !same(o, tr)).length;
      const head = el('div', 'jl'); head.appendChild(el('span', 'arrow', '\u2193'));
      if (tr) { head.appendChild(el('span', 'kind', tr.kind)); head.appendChild(el('span', 'txt', tr.text)); }
      else head.appendChild(el('span', 'txt none', a && z ? '"' + a + '"  into  "' + z + '"' : 'No transition yet'));
      const ed = el('button', 'link', isOpen ? 'Close' : (others ? others + (others === 1 ? ' other option' : ' other options') : (tr ? 'Change' : '+ Transition'))); ed.addEventListener('click', () => { S.editJoin = isOpen ? null : sec.id; draw(); }); head.appendChild(ed); row.appendChild(head);
      if (!isOpen) return row;
      const box = el('div', 'opts'); if (a || z) box.appendChild(el('div', 'ends', (a ? 'Out on: "' + a + '"' : '') + (a && z ? '\n' : '') + (z ? 'In on: "' + z + '"' : '')));
      const all = opts.slice(); if (tr && !opts.some((o) => same(o, tr))) all.unshift(tr);
      all.forEach((o) => { const r = el('div', 'opt' + (same(o, tr) ? ' on' : '')); r.appendChild(el('span', 'kind', o.kind)); r.appendChild(el('span', 'txt', o.text + (o.by && o.by !== 'claude' ? '  (' + cap(o.by) + ')' : '')));
        if (same(o, tr)) r.appendChild(el('span', 'hint', 'Using')); else { const b = el('button', 'ghost', 'Use this'); b.addEventListener('click', () => { if (tr && !opts.some((x) => same(x, tr))) opts.push(tr); sec.transition = { kind: o.kind, text: o.text, by: o.by }; save(); }); r.appendChild(b); }
        const x = el('button', 'link', 'Remove'); x.addEventListener('click', () => { sec.transitionOptions = opts.filter((y) => !same(y, o)); if (same(o, tr)) sec.transition = null; save(); }); r.appendChild(x); box.appendChild(r); });
      const mine = el('div', 'opt own'); const k = el('select'); TKIND.forEach((x) => { const o = el('option', null, x); o.value = x; k.appendChild(o); }); const t = el('input'); t.type = 'text'; t.maxLength = 400; t.placeholder = 'Write your own: how does it get from one to the other?';
      const ok = el('button', 'ghost', 'Add and use'); const done = () => { const v = t.value.trim(); if (!v) { t.focus(); return; } if (tr && !opts.some((x) => same(x, tr))) opts.push(tr); const o = { kind: k.value, text: v, by: who }; opts.push(o); sec.transition = o; save(); }; ok.addEventListener('click', done); t.addEventListener('keydown', (e) => { if (e.key === 'Enter') done(); });
      mine.appendChild(k); mine.appendChild(t); mine.appendChild(ok); box.appendChild(mine); row.appendChild(box); return row;
    }
    // Everything this episode needs that is not in the recording. Ticking one off is all this does for now.
    function makeTab(into) {
      const items = []; D.made = D.made || [];
      D.sections.forEach((s, n) => { if (s.made) items.push({ key: 'sec:' + s.id, kind: s.standard ? cap(s.standard) : 'Scene', what: s.title, detail: s.file ? 'Has its file: ' + s.file.name : s.purpose, where: 'Section ' + (n + 1), auto: !!s.file }); });
      D.sections.forEach((s, n) => { const t = s.transition; if (t && !NOMAKE.includes(t.kind)) items.push({ key: 'tr:' + s.id, kind: t.kind, what: t.text, detail: '', where: 'Into section ' + (n + 1) + ', ' + s.title }); });
      (D.ideas || []).filter((i) => i.status === 'yes' && NEEDS.includes(i.kind)).forEach((i) => { const n = D.sections.findIndex((s) => s.id === i.section); items.push({ key: 'idea:' + i.id, kind: i.kind, what: i.text, detail: [(i.uses || []).join(', '), i.how].filter(Boolean).join('. '), where: n < 0 ? 'Whole episode' : 'Section ' + (n + 1) + ', ' + D.sections[n].title, plays: i.plays }); });
      const c = el('div', 'sb-pane'); const left = items.filter((x) => !x.auto && !D.made.includes(x.key)).length; c.appendChild(el('h3', null, items.length ? left + ' of ' + items.length + ' still to make' : 'Nothing to make yet'));
      c.appendChild(el('div', 'hint', 'Everything the episode needs that is not in the recording: scenes to shoot, cards, sounds, overlays, voiceover. Things land here when you add a scene to make, write a transition that has to be made, or press "Use it" on an idea.'));
      items.forEach((x) => { const done = x.auto || D.made.includes(x.key); const r = el('label', 'sb-make' + (done ? ' done' : '')); const cb = el('input'); cb.type = 'checkbox'; cb.checked = done; cb.addEventListener('change', () => { D.made = cb.checked ? D.made.concat([x.key]) : D.made.filter((k) => k !== x.key); save(); }); r.appendChild(cb);
        r.appendChild(el('span', 'kind', x.kind)); const mid = el('span', 'txt'); mid.appendChild(el('b', null, x.what)); if (x.detail) mid.appendChild(el('em', null, x.detail)); r.appendChild(mid); r.appendChild(el('span', 'where', x.where)); c.appendChild(r); });
      const open = (D.ideas || []).filter((i) => i.status === 'open' && NEEDS.includes(i.kind)).length; if (open) { const a = el('button', 'link', open + ' ideas are waiting for a yes or a no. Each yes lands here.'); a.addEventListener('click', () => { S.tab = 'ideas'; draw(); }); c.appendChild(a); }
      into.appendChild(c);
    }

    // Every join of the episode, checked. Play any of them straight from the recording, and fix the flagged ones with one click.
    function reviewTab(into) {
      const rv = r.review || { joins: [], flagged: 0, clips: 0 }; const c = el('div', 'sb-pane');
      c.appendChild(el('h3', null, rv.flagged ? rv.flagged + ' of ' + rv.clips + ' clips need a look' : (rv.clips ? 'All ' + rv.clips + ' clips pass the checks' : 'Nothing is picked yet')));
      c.appendChild(el('div', 'hint', 'The checks: does a clip start or stop partway through a line, does it start on a reaction with nothing before it, does the video jump a long way with nothing to say where we are. "Play the join" plays the end of the clip before and the start of this one, so you hear the cut without making the video. Claude adds what it sees in the stills.'));
      const shots = el('button', 'ghost', 'Take stills of every join, for Claude'); shots.title = 'Has the Watcher take a still at the start and end of every clip. Claude reads them to see what is on screen at each cut.';
      shots.addEventListener('click', async () => { const x = await api.stills(S.folder); if (!x.ok) { note(x.error); return; } shots.disabled = true; note('Taking ' + x.count + ' stills. This takes a minute or two.'); const w2 = await window.hub.watcher.look(S.folder); shots.disabled = false; note(w2 && w2.ok ? 'Stills taken. Now tell your Claude chat: "review the cut for ' + p.name + '". What it finds shows up here.' : ((w2 && w2.error) || 'The Watcher could not take the stills.')); }); c.appendChild(shots);
      const show = S.reviewAll ? rv.joins : rv.joins.filter((j) => j.flags.length);
      show.forEach((j) => { const row = el('div', 'sb-join2' + (j.flags.length ? ' bad' : ''));
        const top = el('div', 'top'); top.appendChild(el('span', 'num', String(j.n))); top.appendChild(el('span', 'ttl', j.title + '  ' + clock(j.start) + ' to ' + clock(j.end)));
        const pj = el('button', 'playchip', '\u25B6 Play the join'); pj.addEventListener('click', () => playAll((j.from ? [{ start: Math.max(0, j.from.end - 3.5), end: j.from.end }] : []).concat([{ start: j.start, end: Math.min(j.end, j.start + 5) }]))); top.appendChild(pj);
        const pc = el('button', 'playchip all', '\u25B6 Whole clip'); pc.addEventListener('click', () => play(j.start, j.end)); top.appendChild(pc); row.appendChild(top);
        row.appendChild(el('div', 'words', (j.from ? '"' + j.from.tail.slice(0, 70) + '"  \u2192  ' : '') + '"' + j.head.slice(0, 70) + '"'));
        j.flags.forEach((fl) => { const fr = el('div', 'flag'); fr.appendChild(el('span', 'txt', (fl.by ? cap(fl.by) + ': ' : '') + fl.text));
          if (fl.fix) { const fx = el('button', 'ghost', fl.fix.label); fx.addEventListener('click', () => { const sec = D.sections.find((s) => s.id === fl.fix.sec); if (!sec) return; sec.pad = sec.pad || {}; const pd = (sec.pad[fl.fix.key] || [0, 0]).slice(); pd[fl.fix.side] = Math.round(((+pd[fl.fix.side] || 0) + fl.fix.by) * 10) / 10; sec.pad[fl.fix.key] = pd; save(); }); fr.appendChild(fx); }
          const okB = el('button', 'link', 'Fine as it is'); okB.addEventListener('click', () => { D.reviewOk = (D.reviewOk || []).concat([fl.id]); save(); }); fr.appendChild(okB); row.appendChild(fr); });
        c.appendChild(row); });
      const tg = el('button', 'link', S.reviewAll ? 'Show only the ones that need a look' : 'Show all ' + rv.clips + ' joins'); tg.addEventListener('click', () => { S.reviewAll = !S.reviewAll; draw(); }); c.appendChild(tg);
      into.appendChild(c);
    }
    // One line that says what to do now.
    function nextLine() {
      const dir = D.direction || {}; const has = dir.kind || (dir.entries || []).some((x) => x.by !== 'claude'); const clips = D.sections.reduce((n, s) => n + s.clips.length, 0); const rv = r.review || {};
      const dch = Date.parse(dir.changedAt || '') || 0, shaped = Date.parse(D.shapedAt || '') || 0; const go = (tab) => () => { S.tab = tab; draw(); };
      if (!has) return ['Say what this episode is.', 'Open Episode goals', go('goals')];
      if (clips && !r.hasMotion) return [S.measuring ? 'Measuring the picture... ' + (S.measured || '') : 'The clips are cut on your words, not on what is on screen. Have the Watcher measure the picture, once, so each clip starts where the action starts. About five minutes.', S.measuring ? null : 'Measure the picture', S.measuring ? null : measure];
      if (!clips) return [D.goal ? 'Nothing is picked yet.' : 'Set the length you want, next to "Aim for".', D.goal ? 'Fit to the goal' : null, D.goal ? () => fitB.click() : null];
      if (dch > shaped) return ['The direction changed since the board was shaped. Have Claude rework it.', 'See how', go('outline')];
      if (rv.flagged) return [rv.flagged + (rv.flagged === 1 ? ' clip needs' : ' clips need') + ' a look before you make the video.', 'Open Review', go('review')];
      const m = S.lastMade && S.lastMade.folder === S.folder ? S.lastMade : null; const edited = Date.parse(D.editedAt || '') || 0;
      if (!m || edited > m.at) return ['The board is ready.', 'Make the video', () => make.click()];
      return ['The video is made. Watch it, then fix what is wrong here: the arrows on a clip make it longer or shorter, and Review plays any join.', null, null];
    }

    async function measure() { if (S.measuring) return; S.measuring = true; S.measured = ''; if (!S.motionHook) { S.motionHook = true; window.hub.watcher.onMotion((mm) => { if (mm.event === 'progress' && S.measuring) { S.measured = Math.round(mm.done * 100) + '%'; const sp = document.querySelector('.sb-next span'); if (sp) sp.textContent = 'Measuring the picture... ' + S.measured; } }); }
      draw(); const x = await window.hub.watcher.motion(S.folder); S.measuring = false; if (!x.ok) { note(x.error); draw(); return; }
      const fresh = await api.load(S.folder); Object.assign(D, fresh.board); r.review = fresh.review; r.hasMotion = fresh.hasMotion; draw(); note('Done. Clips marked "Cut on the picture" now start where the movement starts, or end on the game\'s own cut.'); }

    function draw() {
      if (document.activeElement !== goal) goal.value = D.goal ? clock(D.goal) : '';
      const total = D.sections.reduce((n, s) => n + s.seconds, 0); const open = (D.ideas || []).filter((i) => i.status === 'open').length;
      stats.innerHTML = ''; [['Sections', D.sections.length], ['Clips picked', D.sections.reduce((n, s) => n + s.clips.length, 0)], ['Length so far', clock(total) + (D.goal ? ' of ' + clock(D.goal) : '')], ['Ideas to answer', open]].forEach(([k, v]) => { const d = el('div', 'mm-stat'); d.appendChild(el('b', null, String(v))); d.appendChild(el('span', null, k)); stats.appendChild(d); });
      facts.innerHTML = ''; const dir = D.direction || {}; const said = (dir.entries || []).length;
      const dl = el('button', 'link sb-dirline' + (dir.kind || said ? '' : ' sb-warn'), dir.kind || said ? 'Direction: ' + (dir.kind || 'not chosen yet') + (said ? '  (' + said + (said === 1 ? ' note' : ' notes') + ')' : '') : 'No direction yet. Say what this episode is.'); dl.addEventListener('click', () => { S.tab = 'goals'; draw(); }); facts.appendChild(dl);
      const more = el('details', 'sb-about'); more.appendChild(el('summary', null, 'About this board'));
      if (D.summary) more.appendChild(el('div', null, D.summary));
      more.appendChild(el('div', null, 'Drafted by ' + (D.draftedBy === 'rules' ? 'simple rules: grouped by scene, in recording order' : cap(D.draftedBy)) + (D.editedBy ? ', then changed by ' + cap(D.editedBy) : '') + '.'));
      more.appendChild(el('div', null, r.found ? 'Marker found ' + r.found + ' moments. ' + r.pool + ' are kept by a person.' : 'No moments were found in this recording yet. BiT Sense has to finish first.'));
      more.appendChild(el('div', null, 'To have the board reworked, tell your Claude chat what you want: "open with the Vincent fight", "group the Stone Cold moments", "where could a meme go?".')); facts.appendChild(more);
      const noteCount = (D.notes || []).length + D.sections.reduce((n, s) => n + (s.notes || []).length + s.flags.length, 0);
      { const [txt, label, fn] = nextLine(); nextBox.innerHTML = ''; nextBox.appendChild(el('b', null, 'Next')); nextBox.appendChild(el('span', null, txt)); if (label && fn) { const nb = el('button', null, label); nb.addEventListener('click', fn); nextBox.appendChild(nb); } }
      tabs.innerHTML = ''; TABS.forEach(([id, name]) => { const mk = D.made || []; const toMake = D.sections.filter((s) => s.made && !s.file && !mk.includes('sec:' + s.id)).length + D.sections.filter((s) => s.transition && !NOMAKE.includes(s.transition.kind) && !mk.includes('tr:' + s.id)).length + (D.ideas || []).filter((i) => i.status === 'yes' && NEEDS.includes(i.kind) && !mk.includes('idea:' + i.id)).length;
        const count = id === 'ideas' ? open : id === 'notes' ? noteCount : id === 'outline' ? D.sections.length : id === 'make' ? toMake : id === 'review' ? ((r.review || {}).flagged || 0) : 0; const bt = el('button', 'sb-tab' + (S.tab === id ? ' on' : ''), name + (count ? '  ' + count : '')); bt.addEventListener('click', () => { S.tab = id; draw(); list.scrollTop = 0; }); tabs.appendChild(bt); });
      list.innerHTML = '';
      const dch = Date.parse((D.direction || {}).changedAt || '') || 0, shaped = Date.parse(D.shapedAt || '') || 0;
      if (dch && dch > shaped) { const bn = el('div', 'sb-banner'); bn.appendChild(el('span', null, shaped ? 'The direction changed after this board was shaped. Keep adding if you have more, then have the board reworked to match.' : 'The direction is in. The outline here was made by simple rules and does not follow it yet. Have the board reworked to match.'));
        const cp = el('button', null, 'Copy the message for Claude'); cp.addEventListener('click', async () => { const msg = 'Read the AI Handbook again if it has changed. Then rework the story board for "' + p.name + '" against everything in Episode goals: the sections and their order, which moments are in with a reason for each, and new ideas. Tell me what you changed.'; try { await navigator.clipboard.writeText(msg); note('Copied. Paste it into your Claude chat. When Claude is done, this board updates by itself.'); } catch (e) { note('Could not copy. Tell your Claude chat: rework the story board for "' + p.name + '" against the Episode goals.'); } }); bn.appendChild(cp); list.appendChild(bn); }
      if (S.tab === 'goals') list.appendChild(goalsTab());
      else if (S.tab === 'ideas') ideasTab(list);
      else if (S.tab === 'notes') notesTab(list);
      else if (S.tab === 'make') makeTab(list);
      else if (S.tab === 'review') reviewTab(list);
      else { const tools = el('div', 'sb-tools'); const all = D.sections.every((s) => S.openSec.has(s.id)); const tog = el('button', 'link', all ? 'Close all' : 'Open all'); tog.addEventListener('click', () => { if (all) S.openSec.clear(); else D.sections.forEach((s) => S.openSec.add(s.id)); draw(); }); tools.appendChild(tog);
        const sc = el('select', 'sb-scene'); [['', '+ Add a scene to make']].concat(SCENES.map((x) => [x, x])).forEach(([v, t]) => { const o = el('option', null, t); o.value = v; sc.appendChild(o); }); sc.title = 'Something that is not in the recording: you two as talking heads, a scene acted out, an outside clip, a meme, a card.'; sc.addEventListener('change', () => { if (!sc.value) return; const id = newSection(D.sections.length, sc.value); S.openSec.add(id); S.setOpen = id; save(); note('Added at the end. Move it with the arrows, and say what happens in it.'); }); tools.appendChild(sc);
        const addB = el('button', 'link', '+ Add a section'); addB.title = 'Adds a section at the end. Move it with the arrows.'; addB.addEventListener('click', () => { const id = newSection(D.sections.length); S.openSec.add(id); S.setOpen = id; save(); }); tools.appendChild(addB); list.appendChild(tools);
        const strip = el('div', 'sb-strip'); D.sections.forEach((sec, n) => { if (n) strip.appendChild(joinRow(sec, D.sections[n - 1])); strip.appendChild(secCard(sec, n)); }); list.appendChild(strip); }
    }
    draw(); work.appendChild(right); b.appendChild(work);
  }
  $('sbProject').addEventListener('change', (e) => { S.folder = e.target.value || null; api.remember(S.folder); open(); });
  window.addEventListener('focus', () => { if (S.making || S.measuring) return; if (S.folder && document.querySelector('.sb-list') && !document.activeElement.matches('input, textarea, select')) open(); });
  refresh();
})();
