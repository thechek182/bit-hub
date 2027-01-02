// BiT Sense's screen. One checklist for a recording: what has been understood, what can run now, what is waiting on a person or on Claude.
(function () {
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const cap = (x) => String(x || '').charAt(0).toUpperCase() + String(x || '').slice(1);
  const hub = window.hub; const api = hub.sense;
  const S = { projects: [], folder: null, busy: false, live: null };
  const body = () => $('snBody');
  const note = (t) => { $('snNote').textContent = t || ''; };

  async function refresh() {
    const st = await api.status();
    $('snVersion').textContent = 'v' + st.version;
    $('twWho').textContent = st.user ? 'Editing as ' + cap(st.user) : 'Choose who is editing in BiT Hub first';
    S.projects = await api.projects();
    const sel = $('snProject'); const keep = S.folder || st.lastProject; sel.innerHTML = '';
    if (!S.projects.length) { const o = el('option', null, 'No projects yet'); o.value = ''; sel.appendChild(o); }
    S.projects.forEach((p) => { const o = el('option', null, p.name); o.value = p.folder; sel.appendChild(o); });
    if (keep && S.projects.some((p) => p.folder === keep)) sel.value = keep;
    S.folder = sel.value || null;
    draw();
  }

  // The order matters: each step makes the next one better.
  function plan(d) {
    const steps = [];
    const add = (id, tool, title, why, state, detail, extra) => steps.push(Object.assign({ id, tool, title, why, state, detail }, extra || {}));
    const w = d.watcher, t = d.transcript, li = d.listener;
    add('watch1', 'watcher', 'Watcher takes a first look', 'Stills across the whole recording, so the screen can be read before anything is transcribed.',
      !d.recording ? 'blocked' : (w ? 'done' : 'ready'), !d.recording ? 'Add the recording on the Projects screen in BiT Hub first.' : (w ? w.stills + ' stills saved' : 'About a minute.'), { run: () => hub.watcher.run(S.folder) });
    add('words', 'claude', 'Read the screen', 'Names, boss names and menu labels that are written on screen. Mumble then knows how to spell them and stops asking about them.',
      d.screenWords ? 'done' : (w ? 'claude' : 'waiting'), d.screenWords ? d.screenWords.count + (d.screenWords.count === 1 ? ' word: ' : ' words: ') + d.screenWords.sample.join(', ') + (d.screenWords.count > 8 ? '...' : '') : (w ? 'Claude does this by looking at the stills. Set Claude up from Utilities, AI Handbook in BiT Hub, then tell it this project is ready to read.' : 'Needs the first look.'));
    add('mumble', 'mumble', 'Mumble transcribes', 'Who said what, and when.',
      t ? 'done' : (d.recording ? 'you' : 'waiting'), t ? t.lines + ' spoken lines, ' + t.checked + ' checked by a person' : 'Open Mumble, say who is on each track, and transcribe. This is the one step that needs you.', { open: 'mumble', late: t && d.screenWords && d.screenWords.at > t.at });
    add('listen', 'listener', 'Listener listens', 'The laughs, the quiet stretches, the loud moments and the swears.',
      !t ? 'waiting' : (li && li.at >= t.at - 1000 ? 'done' : 'ready'), li ? (li.at < (t ? t.at : 0) - 1000 ? 'The transcript changed since Listener ran. It should run again.' : Object.entries(li.counts).map(([k, v]) => v + ' ' + ({ laugh: 'laughs', deadair: 'quiet stretches', loud: 'loud moments', swear: 'swears' }[k] || k)).join(', ')) : (t ? 'About a minute.' : 'Needs the transcript.'), { run: () => hub.listener.run(S.folder) });
    const fresh = w && li && w.at >= li.at - 1000 && w.sawListener;
    add('watch2', 'watcher', 'Watcher looks again', 'A still of every quiet stretch, laugh and loud moment, now that Listener has found them.',
      !li ? 'waiting' : (fresh ? 'done' : 'ready'), fresh ? w.quiet + ' quiet stretches with stills' : (li ? 'About a minute.' : 'Needs Listener.'), { run: () => hub.watcher.run(S.folder) });
    add('motion', 'watcher', 'Watcher measures the picture', 'How much the screen changes, five times a second, for the whole recording. Clips are cut on this: they start where the action starts, not where the talking starts.',
      !d.recording ? 'blocked' : (d.motion ? 'done' : 'ready'), d.motion ? 'Measured from start to finish' : 'About five minutes for an 80 minute recording.', { run: () => hub.watcher.motion(S.folder) });
    add('scenes', 'claude', 'Scene log', 'What is on screen from start to finish. Cutter shows it beside the transcript.',
      d.scenes ? 'done' : (fresh ? 'claude' : 'waiting'), d.scenes ? d.scenes.count + (d.scenes.count === 1 ? ' scene' : ' scenes') + (d.scenes.by ? ', written by ' + cap(d.scenes.by) : '') : (fresh ? 'Claude writes this from the stills. Set Claude up from Utilities, AI Handbook in BiT Hub, then tell it this project is ready to read.' : 'Needs the second look.'));
    return steps;
  }
  const LABEL = { done: 'Done', ready: 'Can run now', you: 'Needs you', claude: 'Needs Claude', waiting: 'Waiting', blocked: 'Blocked', running: 'Running', failed: 'Did not finish' };

  async function draw() {
    const b = body(); b.innerHTML = ''; if (!S.busy) note('');
    const p = S.projects.find((x) => x.folder === S.folder);
    if (!p) { const box = el('div', 'empty ls-start'); box.appendChild(el('h2', null, 'No project yet')); box.appendChild(el('div', null, 'In the BiT Hub window, go to Projects, make a project and add its recording. Then come back.')); b.appendChild(box); return; }
    const d = await api.state(p.folder); const steps = plan(d);
    const head = el('div', 'sn-head');
    const left = steps.filter((s) => s.state !== 'done').length;
    head.appendChild(el('h2', null, left ? 'Understanding "' + p.name + '": ' + (steps.length - left) + ' of ' + steps.length + ' steps done' : '"' + p.name + '" is fully understood'));
    const runnable = steps.filter((s) => s.state === 'ready' && s.run);
    const go = el('button', null, runnable.length ? 'Run what can run now' : 'Nothing to run right now'); go.disabled = !runnable.length || S.busy; go.addEventListener('click', () => runAll()); head.appendChild(go);
    b.appendChild(head);
    const list = el('div', 'sn-steps');
    steps.forEach((s, n) => {
      const row = el('div', 'sn-step s-' + (S.live === s.id ? 'running' : s.state)); row.dataset.id = s.id;
      row.appendChild(el('div', 'num', String(n + 1)));
      const mid = el('div', 'what'); mid.appendChild(el('b', null, s.title)); mid.appendChild(el('div', 'why', s.why)); const det = el('div', 'detail', s.detail); mid.appendChild(det);
      if (s.late) mid.appendChild(el('div', 'late', 'The screen was read after this transcript was made. Transcribing again in Mumble would use those words, but it replaces your corrections, so only do that on a fresh recording.'));
      const bar = el('div', 'mm-progress'); bar.hidden = true; bar.appendChild(el('div')); mid.appendChild(bar); row.appendChild(mid);
      const right = el('div', 'side'); right.appendChild(el('span', 'badge', LABEL[S.live === s.id ? 'running' : s.state]));
      if (s.tool !== 'claude') { const o = el('button', 'link', 'Open ' + cap(s.tool)); o.addEventListener('click', () => hub.openTool(s.tool)); right.appendChild(o); }
      row.appendChild(right); list.appendChild(row);
    });
    b.appendChild(list);
    if (d.pendingLooks) {
      const lk = el('div', 'sn-looks'); lk.appendChild(el('span', null, 'Claude asked for a closer look at ' + d.pendingLooks + (d.pendingLooks === 1 ? ' spot' : ' spots') + ' in this recording.'));
      const bt = el('button', null, 'Take the closer looks'); bt.disabled = S.busy;
      bt.addEventListener('click', async () => { S.busy = true; bt.disabled = true; note('Taking the closer looks. Leave this window open.'); const r = await hub.watcher.look(S.folder); S.busy = false; await draw(); note(r.ok ? 'Done: ' + r.stills + ' new stills. Tell Claude they are ready.' : r.error); });
      lk.appendChild(bt); b.appendChild(lk);
    }
    const qr = await api.questions(p.folder); const qs = qr.questions || [];
    if (qs.length) {
      const open = qs.filter((q) => q.status === 'open').length, you = qs.filter((q) => q.status === 'for-person').length, done = qs.length - open - you;
      const card = el('div', 'sn-q');
      card.appendChild(el('h2', null, 'Questions: ' + done + ' answered, ' + open + ' open' + (you ? ', ' + you + ' for you' : '')));
      card.appendChild(el('div', 'why', 'Everything the tools were not sure of. The tools answer each other where they can. Claude answers the rest from the stills. Only what nobody can settle comes to you.'));
      const tabs = el('div', 'mm-filters'); const listEl = el('div', 'sn-qlist');
      const show = (k) => {
        listEl.innerHTML = ''; tabs.querySelectorAll('.chip').forEach((c) => c.classList.toggle('on', c.dataset.k === k));
        const rows = qs.filter((q) => (k === 'open' ? q.status === 'open' : k === 'you' ? q.status === 'for-person' : q.status === 'answered'));
        if (!rows.length) listEl.appendChild(el('div', 'empty', 'None.'));
        rows.slice(0, 200).forEach((q) => {
          const r = el('div', 'sn-qrow'); const t = Math.floor(q.at);
          r.appendChild(el('span', 't', Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'))); r.appendChild(el('span', 'from', cap(q.from)));
          const m = el('div'); m.appendChild(el('div', null, q.ask)); if (q.answer) m.appendChild(el('div', 'ans', cap(q.answeredBy || '') + ': ' + q.answer + (q.evidence ? '  (from ' + q.evidence + ')' : ''))); r.appendChild(m);
          listEl.appendChild(r);
        });
      };
      [['open', 'Open (' + open + ')'], ['you', 'For you (' + you + ')'], ['done', 'Answered (' + done + ')']].forEach(([k, label]) => { const c = el('button', 'chip', label); c.dataset.k = k; c.addEventListener('click', () => show(k)); tabs.appendChild(c); });
      card.appendChild(tabs); card.appendChild(listEl); b.appendChild(card); show(you ? 'you' : (open ? 'open' : 'done'));
    }
    b.appendChild(el('div', 'sn-foot', 'BiT Sense runs nothing of its own. Mumble, Listener and Watcher stay separate tools: it only runs them in the order that lets each one help the next. Everything stays in the project folder on this PC until Claude is asked to read it.'));
  }

  async function runAll() {
    if (S.busy) return; S.busy = true;
    try {
      for (let guard = 0; guard < 6; guard++) {
        const d = await api.state(S.folder); const next = plan(d).find((s) => s.state === 'ready' && s.run);
        if (!next) break;
        S.live = next.id; await draw();
        const row = document.querySelector('.sn-step[data-id="' + next.id + '"]'); const bar = row.querySelector('.mm-progress'); bar.hidden = false;
        S.onProgress = (m) => { if (m.event === 'progress' && m.done != null) bar.firstChild.style.width = Math.round(m.done * 100) + '%'; else if (m.event === 'stage') row.querySelector('.detail').textContent = m.text; };
        note('Running: ' + next.title + '. Leave this window open.');
        const r = await next.run(); S.onProgress = null; S.live = null;
        if (!r.ok) { note(next.title + ' did not finish: ' + (r.error || 'stopped')); break; }
        note('');
      }
    } finally { S.busy = false; S.live = null; S.onProgress = null; draw(); }
  }
  hub.listener.onProgress((m) => { if (S.onProgress) S.onProgress(m); });
  hub.watcher.onProgress((m) => { if (S.onProgress) S.onProgress(m); });
  hub.watcher.onMotion((m) => { if (S.onProgress) S.onProgress(m); });

  $('snProject').addEventListener('change', (e) => { S.folder = e.target.value || null; api.remember(S.folder); draw(); });
  window.addEventListener('focus', () => { if (!S.busy) draw(); });
  refresh();
})();
