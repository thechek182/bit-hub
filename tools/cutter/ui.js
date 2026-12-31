// Cutter's screen. Mark where a part starts and where it stops. Everything between is kept. Nothing is rendered here.
(function () {
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const cap = (x) => String(x || '').charAt(0).toUpperCase() + String(x || '').slice(1);
  const clock = (t) => { t = Math.max(0, Math.floor(t)); const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0'); };
  const api = window.hub.cutter;
  const S = { projects: [], folder: null, d: null, sections: [], from: null, player: null, preview: null, dur: 0, rows: {} };
  const body = () => $('ctBody');
  const note = (t) => { $('ctNote').textContent = t || ''; };
  const saved = () => { $('ctSaved').textContent = 'Saved ' + new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); };

  async function refresh() {
    const st = await api.status();
    $('ctVersion').textContent = 'v' + st.version;
    $('twWho').textContent = st.user ? 'Editing as ' + cap(st.user) : 'Choose who is editing in BiT Hub first';
    S.projects = await api.projects();
    const sel = $('ctProject'); const keep = S.folder || st.lastProject; sel.innerHTML = '';
    if (!S.projects.length) { const o = el('option', null, 'No projects yet'); o.value = ''; sel.appendChild(o); }
    S.projects.forEach((p) => { const o = el('option', null, p.name + (p.sections ? '  (' + p.sections + (p.sections === 1 ? ' part kept)' : ' parts kept)') : '')); o.value = p.folder; sel.appendChild(o); });
    if (keep && S.projects.some((p) => p.folder === keep)) sel.value = keep;
    S.folder = sel.value || null;
    openProject();
  }
  function explain(title, text) { const box = el('div', 'empty ct-start'); box.appendChild(el('h2', null, title)); box.appendChild(el('div', null, text)); body().innerHTML = ''; body().appendChild(box); }

  async function openProject() {
    note(''); S.preview = null; S.from = null;
    const p = S.projects.find((x) => x.folder === S.folder);
    if (!p) return explain('No project yet', 'In the BiT Hub window, go to Projects, make a project and add its recording. Then come back.');
    const r = await api.load(p.folder);
    if (!r.ok) return explain('Add the recording for "' + p.name + '" first', 'This project has no recording yet. Add it on the Projects screen in BiT Hub, then come back.');
    S.d = r; S.sections = r.sections.map((x) => ({ start: x.start, end: x.end, part: x.part || null }));
    build();
  }

  async function save() {
    const r = await api.save({ folder: S.folder, sections: S.sections });
    if (!r.ok) { note(r.error); return; }
    S.sections = r.sections.map((x) => ({ start: x.start, end: x.end, part: x.part || null })); saved(); draw();
  }
  const inCut = (t) => S.sections.some((x) => t >= x.start && t < x.end);
  const keptTotal = () => S.sections.reduce((n, x) => n + (x.end - x.start), 0);

  function build() {
    const d = S.d; const b = body(); b.innerHTML = ''; S.rows = {};
    const work = el('div', 'mm-work');
    const left = el('div', 'mm-left');
    const v = el(d.isVideo ? 'video' : 'audio'); v.src = d.mediaUrl; v.controls = true; v.preload = 'metadata'; left.appendChild(v); S.player = v;
    v.addEventListener('loadedmetadata', () => { S.dur = v.duration || 0; draw(); });
    v.addEventListener('timeupdate', tick);

    const bar = el('div', 'ct-bar'); bar.title = 'The whole recording, left to right. Green is kept. Click to jump there.';
    bar.addEventListener('click', (e) => { if (!S.dur) return; const r = bar.getBoundingClientRect(); stopPreview(); v.currentTime = S.dur * (e.clientX - r.left) / r.width; });
    left.appendChild(bar); S.bar = bar;
    if (d.scenes) {   // the scene log: what is on screen, start to finish
      const sb = el('div', 'ct-scenebar'); sb.title = 'The scenes of the recording. Hover for what is on screen. Click to jump there.'; left.appendChild(sb); S.sceneBar = sb;
    }

    const marks = el('div', 'ct-marks');
    const bStart = el('button', null, 'Start here'); bStart.title = 'A part to keep starts at this moment (key: I)';
    const bStop = el('button', null, 'Stop here'); bStop.title = 'The part ends at this moment. Everything between is kept (key: O)';
    const bPrev = el('button', 'ghost', 'Play the cut'); bPrev.title = 'Plays only the kept parts, one after the other, so you can hear how the cut flows.';
    bStart.addEventListener('click', markStart); bStop.addEventListener('click', markStop); bPrev.addEventListener('click', () => (S.preview != null ? stopPreview() : startPreview()));
    marks.appendChild(bStart); marks.appendChild(bStop); marks.appendChild(bPrev); left.appendChild(marks); S.bStart = bStart; S.bStop = bStop; S.bPrev = bPrev;
    const pending = el('div', 'ct-pending'); left.appendChild(pending); S.pending = pending;

    const stats = el('div', 'mm-stats ct-stats'); left.appendChild(stats); S.stats = stats;
    const warn = el('div', 'ct-warn'); left.appendChild(warn); S.warn = warn;
    { const kd = el('details', 'ct-flt'); kd.appendChild(el('summary', null, 'Keyboard')); kd.appendChild(el('div', 'mm-legend', 'Space plays and pauses. I marks a start, O marks a stop. Left and right arrows move one second (hold Shift for five).')); left.appendChild(kd); }
    const list = el('div', 'ct-sections'); left.appendChild(list); S.list = list;
    work.appendChild(left);

    const right = el('div', 'mm-right');
    let fbox = null; const flt = () => { if (!fbox) { fbox = el('details', 'ct-flt'); fbox.appendChild(el('summary', null, 'Show only part of it: follow a thread, or one kind of scene')); right.appendChild(fbox); } return fbox; };
    if (d.lines || d.scenes) {
      right.appendChild(el('div', 'ct-hint', (d.scenes ? 'The scene headings say what is on screen. "Keep this scene" keeps all of it. ' : '') + (d.lines ? '' : 'This project has no transcript yet, so only the scenes are listed.')));
    }
    if (d.lines || d.scenes) {
      const tools = el('div', 'mm-filters'); const ca = el('button', 'link', 'Collapse all scenes'); const ea = el('button', 'link', 'Expand all');
      ca.addEventListener('click', () => { S.closed = new Set((d.scenes || []).map((x) => String(x.start))); applyTag(); }); ea.addEventListener('click', () => { S.closed = new Set(); applyTag(); });
      if (d.scenes) { tools.appendChild(ca); tools.appendChild(ea); right.appendChild(tools); }
      if (d.threads && d.threads.length) {
        const tb = el('div', 'mm-filters ct-tagfilter'); tb.appendChild(el('span', 'hint', 'Follow one thread:'));
        d.threads.forEach((th) => { const ch = el('button', 'chip thr-' + th.kind, th.name); ch.title = th.kind === 'reference' ? 'A reference to something outside the game' : 'A running thread in this recording';
          ch.addEventListener('click', () => { S.thread = S.thread === th ? null : th; tb.querySelectorAll('.chip').forEach((x) => x.classList.toggle('on', x === ch && S.thread === th)); if (S.thread) S.closed = new Set(); applyTag(); }); tb.appendChild(ch); });
        flt().appendChild(tb);
      }
      const allTags = [...new Set((d.scenes || []).flatMap((x) => x.tags || []))];
      if (allTags.length) {
        const bar = el('div', 'mm-filters ct-tagfilter'); bar.appendChild(el('span', 'hint', 'Show only scenes tagged:'));
        allTags.forEach((tag) => { const ch = el('button', 'chip', tag); ch.addEventListener('click', () => { S.tag = S.tag === tag ? null : tag; bar.querySelectorAll('.chip').forEach((x) => x.classList.toggle('on', x === ch && S.tag === tag)); applyTag(); }); bar.appendChild(ch); });
        flt().appendChild(bar);
      }
      right.appendChild(el('div', 'ct-hint', 'Every line from Mumble. Click a line to jump to it. "Start" and "Stop" on a line put the cut exactly at the edge of that line, so no word gets clipped.'));
      const box = el('div', 'ct-lines'); const frag = document.createDocumentFragment();
      const kept = {}; (d.keeps || []).forEach((k) => { kept[k.segment] = true; });
      let si = 0; const scenes = d.scenes || [];
      const heading = (sc) => {
        const h = el('div', 'ct-scene k-' + sc.kind.replace(/\s+/g, '-'));
        h.dataset.tags = (sc.tags || []).join('|'); h.dataset.start = String(sc.start);
        const fold = el('button', 'fold', ''); fold.title = 'Collapse or expand this scene'; fold.addEventListener('click', () => { S.closed = S.closed || new Set(); if (S.closed.has(h.dataset.start)) S.closed.delete(h.dataset.start); else S.closed.add(h.dataset.start); applyTag(); }); h.appendChild(fold);
        const t = el('button', 't', clock(sc.start)); t.addEventListener('click', () => { stopPreview(); v.currentTime = sc.start; v.play().catch(() => {}); }); h.appendChild(t);
        const mid = el('div', 'what'); mid.appendChild(el('b', null, sc.title)); mid.appendChild(el('span', 'kind', sc.kind + ', ' + clock(sc.end - sc.start))); if (sc.tags && sc.tags.length) { const tg = el('span', 'tags'); sc.tags.forEach((x) => tg.appendChild(el('span', 'tagchip', x))); mid.appendChild(tg); }
        const on = el('div', 'on', sc.onScreen); on.hidden = true; mid.appendChild(on);
        const more = el('button', 'link more', 'What is on screen'); more.style.display = 'block'; more.style.marginTop = '4px'; more.addEventListener('click', () => { on.hidden = !on.hidden; more.textContent = on.hidden ? 'What is on screen' : 'Hide'; }); mid.appendChild(more);
        h.appendChild(mid);
        const k = el('button', 'link', 'Keep this scene'); k.title = 'Keep everything from the start of this scene to its end. Scene edges are rough: adjust with Start and Stop on the lines.'; k.addEventListener('click', () => addSection(sc.start, sc.end)); h.appendChild(k);
        frag.appendChild(h);
      };
      (d.lines || []).forEach((ln) => {
        while (si < scenes.length && scenes[si].start <= ln.start) heading(scenes[si++]);
        const row = el('div', 'ct-line' + (kept[ln.id] ? ' must' : '')); row.dataset.start = ln.start; row.dataset.text = ln.text.toLowerCase();
        const t = el('button', 't', clock(ln.start)); t.addEventListener('click', () => { stopPreview(); v.currentTime = ln.start; v.play().catch(() => {}); }); row.appendChild(t);
        row.appendChild(el('span', 'spk ' + (ln.speaker || ''), cap(ln.speaker)));
        const txt = el('span', 'txt', ln.text); if (kept[ln.id]) txt.appendChild(el('span', 'tag2', 'must-keep')); row.appendChild(txt);
        const acts = el('span', 'acts');
        const a = el('button', 'link', 'Start'); a.title = 'Start a kept part at the beginning of this line'; a.addEventListener('click', () => { S.from = Math.max(0, ln.start - 0.15); draw(); });
        const o = el('button', 'link', 'Stop'); o.title = 'End the kept part at the end of this line'; o.addEventListener('click', () => addSection(S.from, ln.end + 0.15));
        acts.appendChild(a); acts.appendChild(o); row.appendChild(acts);
        S.rows[ln.id] = { row, ln }; frag.appendChild(row);
      });
      while (si < scenes.length) heading(scenes[si++]);
      box.appendChild(frag); right.appendChild(box); S.linesBox = box;
    } else {
      right.appendChild(el('div', 'empty', 'This project has no transcript yet. Cutter still works: play the recording and use "Start here" and "Stop here". If you run Mumble first, every line shows up here and you can cut exactly at the edge of a line.'));
    }
    work.appendChild(right); b.appendChild(work);
    draw();
  }

  // What is shown in the list: the chosen tag, the chosen thread, and which scenes are collapsed.
  function applyTag() {
    if (!S.linesBox) return; S.closed = S.closed || new Set();
    const kids = [...S.linesBox.children]; let head = null, tagOk = true, shut = false, any = false;
    const close = () => { if (head) { head.hidden = !tagOk || (!!S.thread && !any); head.classList.toggle('shut', shut); } };
    kids.forEach((row) => {
      if (row.classList.contains('ct-scene')) { close(); head = row; any = false; tagOk = !S.tag || (row.dataset.tags || '').split('|').includes(S.tag); shut = S.closed.has(row.dataset.start); return; }
      const hit = !S.thread || S.thread.words.some((w) => row.dataset.text.includes(w));
      row.hidden = !tagOk || !hit || shut; row.classList.toggle('thread', !!S.thread && hit); if (hit) any = true;
    });
    close();
  }
  function markStart() { stopPreview(); S.from = S.player.currentTime; draw(); }
  function markStop() { stopPreview(); addSection(S.from, S.player.currentTime); }
  function addSection(from, to) {
    if (from == null) { note('Mark where the part starts first ("Start here"), then where it stops.'); return; }
    if (to - from < 0.1) { note('The stop has to come after the start (' + clock(from) + ').'); return; }
    note('');
    if (S.sections.some((x) => x.part)) {   // the parts are in Story Board's order: change the one it touches, or slot the new one in beside its neighbour
      const hit = S.sections.find((x) => from < x.end && to > x.start);
      if (hit) { hit.start = Math.min(hit.start, from); hit.end = Math.max(hit.end, to); }
      else { let at = -1; S.sections.forEach((x, n) => { if (x.start <= from && (at < 0 || x.start >= S.sections[at].start)) at = n; }); S.sections.splice(at + 1, 0, { start: from, end: to, part: at >= 0 ? S.sections[at].part : S.sections[0].part }); }
    } else S.sections.push({ start: from, end: to });
    S.from = null; save();
  }

  function draw() {
    const d = S.d; if (!d) return; const dur = S.dur || 0;
    // the bar
    const bar = S.bar; bar.innerHTML = '';
    if (dur) {
      (d.deadAir || []).forEach((x) => { const m = el('span', 'dead'); m.style.left = (100 * x.start / dur) + '%'; m.style.width = (100 * (x.end - x.start) / dur) + '%'; bar.appendChild(m); });
      S.sections.forEach((x) => { const m = el('span', 'kept'); m.style.left = (100 * x.start / dur) + '%'; m.style.width = 'max(2px, ' + (100 * (x.end - x.start) / dur) + '%)'; bar.appendChild(m); });
      (d.keeps || []).forEach((x) => { const m = el('span', 'must'); m.style.left = (100 * x.start / dur) + '%'; bar.appendChild(m); });
      if (S.from != null) { const m = el('span', 'from'); m.style.left = (100 * S.from / dur) + '%'; bar.appendChild(m); }
      const head = el('span', 'head'); bar.appendChild(head); S.head = head; tick();
    }
    if (S.sceneBar && dur && !S.sceneBar.children.length) (d.scenes || []).forEach((sc) => {
      const m = el('button', 'k-' + sc.kind.replace(/\s+/g, '-')); m.style.left = (100 * sc.start / dur) + '%'; m.style.width = (100 * (sc.end - sc.start) / dur) + '%';
      m.title = clock(sc.start) + '  ' + sc.title + '\n' + sc.onScreen; m.addEventListener('click', () => { stopPreview(); S.player.currentTime = sc.start; }); S.sceneBar.appendChild(m);
    });
    S.pending.textContent = S.from != null ? 'A part starts at ' + clock(S.from) + '. Now mark where it stops.' : '';
    if (S.from != null) { const x = el('button', 'link', 'Forget this start'); x.addEventListener('click', () => { S.from = null; draw(); }); S.pending.appendChild(document.createTextNode(' ')); S.pending.appendChild(x); }
    S.bStart.classList.toggle('ghost', S.from != null); S.bStop.classList.toggle('ghost', S.from == null);
    S.bPrev.textContent = S.preview != null ? 'Stop playing the cut' : 'Play the cut'; S.bPrev.disabled = !S.sections.length;
    // numbers
    const kept = keptTotal(); S.stats.innerHTML = '';
    [['Parts kept', S.sections.length], ['Length of the cut', clock(kept)], ['Recording', dur ? clock(dur) : '...'], ['Kept', dur ? Math.round(100 * kept / dur) + '%' : '...']].forEach(([k, val]) => { const s = el('div', 'mm-stat'); s.appendChild(el('b', null, String(val))); s.appendChild(el('span', null, k)); S.stats.appendChild(s); });
    const out = (d.keeps || []).filter((k) => !S.sections.some((x) => k.start >= x.start - 0.2 && k.end <= x.end + 0.2));
    S.warn.textContent = S.sections.length && out.length ? out.length + (out.length === 1 ? ' must-keep line is' : ' must-keep lines are') + ' not inside any kept part yet. They are marked in yellow on the bar.' : '';
    // the list of parts
    const list = S.list; list.innerHTML = '';
    if (!S.sections.length) list.appendChild(el('div', 'empty', 'Nothing is kept yet. Play the recording, click "Start here" where a good part begins and "Stop here" where it ends.'));
    const ordered = S.sections.some((x) => x.part); if (ordered) list.appendChild(el('div', 'ct-order', 'In Story Board\'s order. Trim a part with Start and Stop on its lines; the order stays.'));
    S.sections.forEach((x, n) => {
      if (ordered && (!n || S.sections[n - 1].part !== x.part)) list.appendChild(el('div', 'ct-part', x.part || 'Added in the Cutter'));
      const row = el('div', 'ct-section');
      const t = el('button', 't', clock(x.start) + ' to ' + clock(x.end)); t.title = 'Play this part'; t.addEventListener('click', () => { stopPreview(); S.player.currentTime = x.start; S.player.play().catch(() => {}); S.stopAt = x.end; }); row.appendChild(t);
      row.appendChild(el('span', 'len', clock(x.end - x.start)));
      const first = d.lines ? d.lines.find((ln) => ln.end > x.start && ln.start < x.end) : null;
      row.appendChild(el('span', 'txt', first ? first.text : 'Part ' + (n + 1)));
      const rm = el('button', 'link', 'Remove'); rm.title = 'Stop keeping this part. The recording itself is not touched.'; rm.addEventListener('click', () => { S.sections.splice(n, 1); save(); }); row.appendChild(rm);
      list.appendChild(row);
    });
    // lines inside the cut
    Object.values(S.rows).forEach(({ row, ln }) => row.classList.toggle('in', inCut((ln.start + ln.end) / 2)));
  }

  // ---- playing ----
  function tick() {
    const v = S.player; if (!v || !S.dur) return;
    if (S.head) S.head.style.left = (100 * v.currentTime / S.dur) + '%';
    if (S.stopAt != null && v.currentTime >= S.stopAt) { v.pause(); S.stopAt = null; }
    if (S.preview != null) {
      const x = S.sections[S.preview];
      if (!x) return stopPreview();
      if (v.currentTime >= x.end - 0.03) { S.preview++; const nx = S.sections[S.preview]; if (!nx) { v.pause(); return stopPreview(); } v.currentTime = nx.start; }
    }
  }
  function startPreview() { if (!S.sections.length) return; S.stopAt = null; S.preview = 0; S.player.currentTime = S.sections[0].start; S.player.play().catch(() => {}); draw(); const w = () => { if (S.preview == null) return; tick(); requestAnimationFrame(w); }; requestAnimationFrame(w); }
  function stopPreview() { if (S.preview == null) return; S.preview = null; if (S.d) draw(); }

  document.addEventListener('keydown', (e) => {
    if (!S.player || !S.d || e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA' || e.ctrlKey || e.altKey || e.metaKey) return;
    const v = S.player;
    if (e.key === ' ') { e.preventDefault(); if (v.paused) v.play().catch(() => {}); else v.pause(); }
    else if (e.key === 'i' || e.key === 'I') { e.preventDefault(); markStart(); }
    else if (e.key === 'o' || e.key === 'O') { e.preventDefault(); markStop(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); stopPreview(); v.currentTime = Math.max(0, v.currentTime - (e.shiftKey ? 5 : 1)); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); stopPreview(); v.currentTime = v.currentTime + (e.shiftKey ? 5 : 1); }
  });

  async function checkForUpdate() {
    const r = await window.hub.checkUpdate(false); const bar = $('twUpdate'); if (!bar) return;
    if (!(r.newer && r.state === 'ready') || bar.dataset.later === r.available) { bar.hidden = true; return; }
    if (bar.dataset.shown === r.available) return;
    bar.dataset.shown = r.available; bar.innerHTML = ''; bar.hidden = false;
    bar.appendChild(el('span', null, 'An update is ready (BiT Hub v' + r.available + '). Everything you have done in Cutter is already saved. Restart to get it.'));
    const go = el('button', null, 'Restart now'); const later = el('button', 'ghost', 'Later');
    go.addEventListener('click', () => window.hub.restart()); later.addEventListener('click', () => { bar.dataset.later = r.available; bar.hidden = true; });
    bar.appendChild(go); bar.appendChild(later);
  }
  $('ctProject').addEventListener('change', (e) => { S.folder = e.target.value || null; api.remember(S.folder); openProject(); });
  window.addEventListener('focus', checkForUpdate); setInterval(checkForUpdate, 60000); checkForUpdate();
  refresh();
})();
