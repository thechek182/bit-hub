// BiT Form's screen. One checklist for shaping an episode: what is done, what can run now, what is waiting on a person or on Claude.
(function () {
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const cap = (x) => String(x || '').charAt(0).toUpperCase() + String(x || '').slice(1);
  const clock = (t) => { t = Math.max(0, Math.round(t)); const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0'); };
  const hub = window.hub; const api = hub.form;
  const S = { projects: [], folder: null, busy: false, live: null };
  const body = () => $('fmBody'); const note = (t) => { $('fmNote').textContent = t || ''; };
  const CLAUDE = ' Set Claude up from Utilities, AI Handbook in BiT Hub, then ask it.';

  async function refresh() {
    const st = await api.status(); $('fmVersion').textContent = 'v' + st.version;
    $('twWho').textContent = st.user ? 'Editing as ' + cap(st.user) : 'Choose who is editing in BiT Hub first';
    S.projects = await api.projects(); const sel = $('fmProject'); const keep = S.folder || st.lastProject; sel.innerHTML = '';
    if (!S.projects.length) { const o = el('option', null, 'No projects yet'); o.value = ''; sel.appendChild(o); }
    S.projects.forEach((p) => { const o = el('option', null, p.name); o.value = p.folder; sel.appendChild(o); });
    if (keep && S.projects.some((p) => p.folder === keep)) sel.value = keep;
    S.folder = sel.value || null; draw();
  }

  // Not a straight line. A later step can send an earlier one round again: new moments mean a new pick, a changed board means sending again.
  function plan(d) {
    const steps = []; const add = (id, tool, title, why, state, detail, extra) => steps.push(Object.assign({ id, tool, title, why, state, detail }, extra || {}));
    const B = d.board, M = d.marks, ready = !!d.transcriptAt;
    add('sense', 'sense', 'The recording is understood', 'BiT Sense has to finish first. Shaping works from the transcript and the scene log.',
      ready && d.scenes ? 'done' : (ready ? 'claude' : 'you'), ready ? (d.scenes ? 'Transcript and scene log are in.' : 'There is a transcript but no scene log, so the outline will be rough. Claude writes the scene log.' + CLAUDE) : 'Open BiT Sense and run it on this recording.');
    add('outline', 'storyboard', 'Story Board lays out the episode', 'The whole recording in sections, each with a purpose, plus the brand intro and the outro.',
      B ? 'done' : (ready ? 'ready' : 'waiting'), B ? B.sections + ' sections, drafted by ' + (B.draftedBy === 'rules' ? 'simple rules' : cap(B.draftedBy)) + (B.toMake ? '. ' + B.toMake + ' are not from the recording and have to be made.' : '.') : 'A first outline from the scene log. A few seconds.', { run: () => hub.storyboard.draft(S.folder) });
    add('direction', 'storyboard', 'Say what this episode is', 'Is it a review, a showcase, or a dumb game you are having fun with? What to play up, what to play down. Everything after this is judged against it.',
      !B ? 'waiting' : (B.direction ? 'done' : 'you'), !B ? 'Needs the outline.' : (B.direction || (B.proposal ? 'Claude left its read of the recording in Story Board, under Episode goals. Accept it or write your own.' : 'Open Story Board, Episode goals.')));
    const stale = M && M.at < d.transcriptAt - 1000;
    add('find', 'marker', 'Marker finds the moments', 'Every laugh, shout, reference and setup, as whole exchanges. This is the pile the episode is picked from.',
      !ready ? 'waiting' : (M && !stale ? 'done' : 'ready'), M ? (stale ? 'The transcript changed since Marker last looked. It should look again. Your decisions are kept.' : M.found + ' moments found.') : 'A few seconds.', { run: () => hub.marker.find(S.folder) });
    const fresh = B && M && B.fittedAt && M.at <= B.fittedAt + 1000;
    const pick = !B || !M ? ['waiting', 'Needs the outline and the moments.']
      : B.reasons && B.stale ? ['claude', 'The direction changed after Claude shaped the board. Open Story Board and copy the message for Claude.']
      : B.reasons ? ['done', 'Picked by judgement: ' + B.reasons + ' clips carry a reason.']
      : !B.goal ? ['you', 'Type the length you want in Story Board, next to "Aim for".']
      : !fresh ? ['ready', B.fittedAt ? 'Marker found new moments since the last pick. Fit again.' : 'A first pick by score, to fit ' + clock(B.goal) + '. It is a placeholder until Claude picks.']
      : !B.direction ? ['waiting', 'A first pick by score is in. The real pick needs the direction first.']
      : ['claude', 'A first pick by score is in. Now ask Claude to pick against the direction, with a reason for each clip and the order reworked.' + CLAUDE];
    add('pick', 'storyboard', 'Pick the moments', 'First by score, so there is something to look at. Then by judgement: what the viewer feels, and whether it serves the direction.', pick[0], pick[1], { run: () => hub.storyboard.fit(S.folder) });
    add('ideas', 'storyboard', 'Answer the ideas', 'Intros, memes, sound bites, outside clips, running gags. From the tool, from Claude and from you.',
      !B ? 'waiting' : (B.ideasOpen ? 'you' : 'done'), !B ? 'Needs the outline.' : (B.ideasOpen ? B.ideasOpen + ' waiting for a yes or a no in Story Board, under Ideas.' : B.ideasUsed + ' in use. Nothing waiting.'));
    const sentOld = B && d.sent && d.sent.at < B.at - 1000;
    add('send', 'storyboard', 'Send it to the Cutter', 'The picked clips become the kept parts, in board order. Cutter is where each one is tightened.',
      !B || !(B.picked || M) ? 'waiting' : (d.sent && !sentOld ? 'done' : 'you'), d.sent ? (sentOld ? 'The board changed since it was sent. Send it again from Story Board.' : d.sent.clips + ' clips, ' + clock(d.sent.seconds) + '.') : 'When the board looks right, press "Send to the Cutter" in Story Board.');
    add('make', 'assembler', 'Assembler makes the video', 'One file, in board order. Watch it, then come back round: the board is where it gets fixed.',
      !d.sent || sentOld ? 'waiting' : (d.renders.newest >= d.sent.at ? 'done' : 'you'), !d.sent || sentOld ? 'Needs the clips sent first.' : (d.renders.newest >= d.sent.at ? d.renders.count + (d.renders.count === 1 ? ' video' : ' videos') + ' in the renders folder.' : 'Open Assembler and make the video.'));
    return steps;
  }
  const LABEL = { done: 'Done', ready: 'Can run now', you: 'Needs you', claude: 'Needs Claude', waiting: 'Waiting', running: 'Running' };

  async function draw() {
    const b = body(); b.innerHTML = ''; if (!S.busy) note('');
    const p = S.projects.find((x) => x.folder === S.folder);
    if (!p) { const box = el('div', 'empty ls-start'); box.appendChild(el('h2', null, 'No project yet')); box.appendChild(el('div', null, 'In the BiT Hub window, go to Projects and pick a project. Then come back.')); b.appendChild(box); return; }
    const d = await api.state(p.folder); const steps = plan(d); const left = steps.filter((s) => s.state !== 'done').length;
    const head = el('div', 'sn-head'); head.appendChild(el('h2', null, left ? 'Shaping "' + p.name + '": ' + (steps.length - left) + ' of ' + steps.length + ' steps done' : '"' + p.name + '" is shaped and made'));
    const runnable = steps.filter((s) => s.state === 'ready' && s.run);
    const go = el('button', null, runnable.length ? 'Run what can run now' : 'Nothing to run right now'); go.disabled = !runnable.length || S.busy; go.addEventListener('click', runAll); head.appendChild(go); b.appendChild(head);
    const list = el('div', 'sn-steps');
    steps.forEach((s, n) => {
      const state = S.live === s.id ? 'running' : s.state; const row = el('div', 'sn-step s-' + state);
      row.appendChild(el('div', 'num', String(n + 1)));
      const mid = el('div', 'what'); mid.appendChild(el('b', null, s.title)); mid.appendChild(el('div', 'why', s.why)); mid.appendChild(el('div', 'detail', s.detail)); row.appendChild(mid);
      const right = el('div', 'side'); right.appendChild(el('span', 'badge', LABEL[state]));
      const o = el('button', 'link', 'Open ' + ({ sense: 'BiT Sense', storyboard: 'Story Board', marker: 'Marker', assembler: 'Assembler' }[s.tool])); o.addEventListener('click', () => hub.openTool(s.tool)); right.appendChild(o);
      row.appendChild(right); list.appendChild(row);
    });
    b.appendChild(list);
  }
  async function runAll() {
    if (S.busy) return; S.busy = true; let did = 0, err = null;
    try {
      for (let guard = 0; guard < 6 && !err; guard++) {
        const next = plan(await api.state(S.folder)).find((s) => s.state === 'ready' && s.run); if (!next) break;
        S.live = next.id; await draw(); note(next.title + '...');
        const r = await next.run(); if (r && r.ok === false) err = r.error || 'That step did not finish.'; else did++;
      }
    } catch (e) { err = String(e.message || e); }
    S.live = null; S.busy = false; await draw(); note(err || (did ? 'Done. ' + did + (did === 1 ? ' step' : ' steps') + ' ran.' : ''));
  }
  $('fmProject').addEventListener('change', (e) => { S.folder = e.target.value || null; api.remember(S.folder); draw(); });
  window.addEventListener('focus', () => { if (!S.busy) draw(); });
  refresh();
})();
