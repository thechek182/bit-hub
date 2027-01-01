// Text Tool's screen. Type the words, pick a style, see it, make it. The card is drawn here, one frame at a time.
(function () {
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const cap = (x) => String(x || '').charAt(0).toUpperCase() + String(x || '').slice(1);
  const api = window.hub.text; const W = 1920, H = 1080, FPS = 30;
  const S = { projects: [], folder: null, words: '', style: 'phosphor', enter: 'slam', secs: 2, section: '', busy: false, t0: 0, raf: 0 };
  const body = () => $('txBody'); const note = (t) => { $('txNote').textContent = t || ''; };

  // ---- the saved styles. Each one is how our words look on screen. ----
  const STYLES = {
    phosphor: { name: 'Phosphor', about: 'Green on the dark screen, like the hub.', font: (px) => '700 ' + px + 'px "Cascadia Mono", Consolas, "Lucida Console", monospace', upper: true, size: 150, colour: '#3dff62', glow: 34, scan: true },
    stamp: { name: 'Stamp', about: 'A red stamp slapped across the screen.', font: (px) => '900 ' + px + 'px Impact, "Arial Black", "Segoe UI Black", sans-serif', upper: true, size: 230, colour: '#ff3b3b', glow: 10, scan: true, box: true, tilt: -0.12 },
    plain: { name: 'Plain', about: 'White on black. For a line that should just be read.', font: (px) => '600 ' + px + 'px "Segoe UI", Arial, sans-serif', upper: false, size: 120, colour: '#f2f2f2', glow: 0, scan: false }
  };
  const ENTER = { cut: 'Just there', slam: 'Slams in', type: 'Types on' };
  function layout(ctx, st, text) {      // break the words into lines and find the biggest size that fits
    const words = (st.upper ? text.toUpperCase() : text).split(/\s+/).filter(Boolean); const hard = (st.upper ? text.toUpperCase() : text).split('\n').map((l) => l.trim()).filter(Boolean);
    for (let px = st.size; px >= 36; px -= 6) {
      ctx.font = st.font(px); const max = W * (st.box ? 0.7 : 0.82); const lines = [];
      (hard.length > 1 ? hard : [words.join(' ')]).forEach((para) => { let line = ''; para.split(/\s+/).forEach((w) => { const tryL = line ? line + ' ' + w : w; if (ctx.measureText(tryL).width <= max || !line) line = tryL; else { lines.push(line); line = w; } }); if (line) lines.push(line); });
      const wide = Math.max(...lines.map((l) => ctx.measureText(l).width), 0);
      if (lines.length * px * 1.18 <= H * 0.72 && wide <= max) return { px, lines, wide };
    }
    ctx.font = st.font(36); return { px: 36, lines: [words.join(' ')], wide: ctx.measureText(words.join(' ')).width };
  }
  function drawCard(ctx, t, o) {
    const st = STYLES[o.style]; ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.shadowBlur = 0;
    ctx.fillStyle = o.style === 'plain' ? '#000' : '#0a0d0b'; ctx.fillRect(0, 0, W, H);
    if (st.scan) { const g = ctx.createRadialGradient(W / 2, H / 2, H * 0.2, W / 2, H / 2, H * 0.95); g.addColorStop(0, 'rgba(61,255,98,0.07)'); g.addColorStop(1, 'rgba(0,0,0,0.55)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); }
    const text = (o.words || '').trim(); if (text) {
      const L = layout(ctx, st, text); const lh = L.px * 1.18; const total = L.lines.join('').length;
      let scale = 1, alpha = 1, shown = total;
      if (o.enter === 'slam') { const k = Math.min(1, t / 0.2); const e = 1 - Math.pow(1 - k, 3); scale = 1 + (1 - e) * 0.9; alpha = Math.min(1, t / 0.08); }
      if (o.enter === 'type') shown = Math.floor(total * Math.min(1, t / Math.max(0.3, Math.min(o.secs * 0.5, total * 0.05))));
      const flick = o.style === 'phosphor' ? 0.93 + 0.07 * Math.sin(t * 47) : 1;
      ctx.translate(W / 2, H / 2); ctx.rotate(st.tilt || 0); ctx.scale(scale, scale); ctx.globalAlpha = alpha * flick;
      ctx.font = st.font(L.px); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = st.colour; ctx.strokeStyle = st.colour; ctx.shadowColor = st.colour; ctx.shadowBlur = st.glow;
      if (st.box) { const bw = L.wide + L.px * 0.9, bh = L.lines.length * lh + L.px * 0.5; ctx.lineWidth = Math.max(10, L.px * 0.09); ctx.strokeRect(-bw / 2, -bh / 2, bw, bh); }
      let left = shown; L.lines.forEach((line, n) => { const part = line.slice(0, Math.max(0, left)); left -= line.length; const y = (n - (L.lines.length - 1) / 2) * lh;
        if (o.enter === 'type') { ctx.textAlign = 'left'; const x0 = -ctx.measureText(line).width / 2; ctx.fillText(part, x0, y); if (part.length < line.length && part.length >= 0 && left + line.length >= 0 && Math.floor(t * 4) % 2 === 0) ctx.fillRect(x0 + ctx.measureText(part).width + 6, y - L.px * 0.42, L.px * 0.5, L.px * 0.84); ctx.textAlign = 'center'; }
        else ctx.fillText(part, 0, y); });
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.shadowBlur = 0;
    }
    if (st.scan) { ctx.fillStyle = 'rgba(0,0,0,0.22)'; for (let y = 0; y < H; y += 4) ctx.fillRect(0, y, W, 1.5); }
  }

  async function refresh() {
    const st = await api.status(); $('txVersion').textContent = 'v' + st.version;
    $('twWho').textContent = st.user ? 'Editing as ' + cap(st.user) : 'Choose who is editing in BiT Hub first';
    S.projects = await api.projects(); const sel = $('txProject'); const keep = S.folder || st.lastProject; sel.innerHTML = '';
    if (!S.projects.length) { const o = el('option', null, 'No projects yet'); o.value = ''; sel.appendChild(o); }
    S.projects.forEach((p) => { const o = el('option', null, p.name); o.value = p.folder; sel.appendChild(o); });
    if (keep && S.projects.some((p) => p.folder === keep)) sel.value = keep;
    S.folder = sel.value || null; open();
  }
  async function open() {
    cancelAnimationFrame(S.raf); const b = body(); b.innerHTML = ''; note('');
    const p = S.projects.find((x) => x.folder === S.folder);
    if (!p) { const box = el('div', 'empty ls-start'); box.appendChild(el('h2', null, 'No project yet')); box.appendChild(el('div', null, 'In the BiT Hub window, go to Projects and pick a project. Then come back.')); b.appendChild(box); return; }
    const d = await api.load(p.folder);
    const work = el('div', 'mm-work'); const left = el('div', 'mm-left tx-left');
    const cv = el('canvas', 'tx-canvas'); cv.width = W; cv.height = H; left.appendChild(cv); const ctx = cv.getContext('2d');
    const again = el('button', 'ghost', 'Play it again'); again.addEventListener('click', () => { S.t0 = performance.now(); }); left.appendChild(again);
    left.appendChild(el('div', 'mm-legend', 'This is the card exactly as it will be made: full size, ' + FPS + ' frames a second.'));
    const loop = () => { const t = (performance.now() - S.t0) / 1000; drawCard(ctx, Math.min(t, S.secs), S); if (!S.busy) S.raf = requestAnimationFrame(loop); }; S.t0 = performance.now(); loop();
    const made = el('div', 'tx-made'); left.appendChild(made);
    const listCards = (cards) => { made.innerHTML = ''; made.appendChild(el('h3', null, 'Cards made for this project')); if (!cards.length) made.appendChild(el('div', 'hint', 'None yet.')); cards.forEach((c) => { const r = el('div', 'tx-card'); r.appendChild(el('span', null, c.name)); const sh = el('button', 'link', 'Show the file'); sh.addEventListener('click', () => api.show({ folder: S.folder, name: c.name })); r.appendChild(sh); made.appendChild(r); }); };
    listCards(d.cards); work.appendChild(left);

    const right = el('div', 'mm-right tx-form'); const field = (label, node, hint) => { right.appendChild(el('label', 'tx-lab', label)); right.appendChild(node); if (hint) right.appendChild(el('div', 'hint', hint)); };
    const forSel = el('select'); const none = el('option', null, 'No scene. Just save it in the project.'); none.value = ''; forSel.appendChild(none);
    d.wants.forEach((s) => { const o = el('option', null, s.n + '. ' + s.title + (s.hasFile ? '  (has a file: this replaces it)' : '')); o.value = s.id; forSel.appendChild(o); });
    (d.sections || []).forEach((s) => { const o = el('option', null, 'A new scene, right after ' + s.n + '. ' + s.title); o.value = 'after:' + s.id; forSel.appendChild(o); });
    if ([...forSel.options].some((o) => o.value === S.section)) forSel.value = S.section; else S.section = '';
    const words = el('textarea'); words.rows = 3; words.value = S.words; words.placeholder = 'The words on the card. Press Enter to start a new line.'; words.addEventListener('input', () => { S.words = words.value; S.t0 = performance.now(); });
    forSel.addEventListener('change', () => { S.section = forSel.value; const s = d.wants.find((x) => x.id === S.section); if (s && !words.value.trim()) { const q = /["\u201c]([^"\u201d]{2,80})["\u201d]/.exec(s.purpose); if (q) { words.value = q[1]; S.words = q[1]; S.t0 = performance.now(); } } });
    field('Where does it go?', forSel, (d.sections || []).length ? 'Pick a place in this project\'s outline and the card is put there for you. It plays between two sections. Story Board\'s "Make the video" then includes it.' : 'This project has no Story Board yet, so the card is just saved in the project.');
    field('The words', words);
    const chips = (obj, key, label) => { const c = el('div', 'sb-chips tx-chips'); Object.keys(obj).forEach((k) => { const b = el('button', 'chip' + (S[key] === k ? ' on' : ''), label(obj[k])); b.title = obj[k].about || ''; b.addEventListener('click', () => { S[key] = k; [...c.children].forEach((x) => x.classList.remove('on')); b.classList.add('on'); S.t0 = performance.now(); }); c.appendChild(b); }); return c; };
    field('Style', chips(STYLES, 'style', (x) => x.name)); field('How it comes in', chips(ENTER, 'enter', (x) => x));
    const len = el('select'); [1, 1.5, 2, 3, 4, 5].forEach((n) => { const o = el('option', null, n + (n === 1 ? ' second' : ' seconds')); o.value = String(n); len.appendChild(o); }); len.value = String(S.secs); len.addEventListener('change', () => { S.secs = +len.value; S.t0 = performance.now(); }); field('How long it stays', len);
    const go = el('button', null, 'Make the card'); const bar = el('div', 'mm-progress'); bar.hidden = true; const fill = el('div'); bar.appendChild(fill);
    if (!d.engineReady) { go.disabled = true; right.appendChild(el('div', 'sb-warn', 'Text Tool uses the engine that Mumble sets up. Open Mumble once on this PC and let it finish setting up, then come back.')); }
    go.addEventListener('click', async () => {
      if (S.busy) return; if (!S.words.trim()) { note('Type the words first.'); words.focus(); return; }
      const b0 = await api.begin({ folder: S.folder }); if (!b0.ok) { note(b0.error); return; }
      S.busy = true; cancelAnimationFrame(S.raf); go.disabled = true; bar.hidden = false; note('Making the card. Leave this window open.');
      const n = Math.round(S.secs * FPS); let failed = null;
      for (let k = 0; k < n && !failed; k++) { drawCard(ctx, k / FPS, S); const blob = await new Promise((res) => cv.toBlob(res, 'image/jpeg', 0.95)); const r = await api.frame({ jpeg: await blob.arrayBuffer() }); if (!r.ok) failed = 'The card could not be saved.'; fill.style.width = (100 * (k + 1) / n * 0.9).toFixed(1) + '%'; }
      const r = failed ? { ok: false, error: failed } : await api.finish({ fps: FPS, words: S.words, sectionId: S.section && !S.section.startsWith('after:') ? S.section : null, afterId: S.section.startsWith('after:') ? S.section.slice(6) : null });
      S.busy = false; go.disabled = false; bar.hidden = true; fill.style.width = '0'; S.t0 = performance.now(); loop();
      if (!r.ok) { note(r.error); return; }
      listCards(r.cards); note('Made: ' + r.name + ', ' + r.seconds + ' seconds.' + (r.placed ? ' It is on the Story Board as "' + r.placed + '". Press "Make the video" there and it is in.' : ' It is in the project\'s assets folder, not in the video. Pick a place for it above and make it again to put it in.'));
    });
    right.appendChild(go); right.appendChild(bar); work.appendChild(right); b.appendChild(work);
  }
  $('txProject').addEventListener('change', (e) => { S.folder = e.target.value || null; api.remember(S.folder); open(); });
  refresh();
})();
