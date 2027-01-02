// Story Board - main-process side. One job: decide what the episode is.
// Sections in order, a length to aim for, the notes and ideas that shape it, and a first pick of moments that fits.
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');

const TOOL_VERSION = '0.14.0';
const MEDIA = ['.mp4', '.mkv', '.mov', '.webm', '.m4v', '.wav', '.mp3', '.m4a', '.flac'];

exports.register = function ({ ipcMain, readSettings, writeSettings, readJson }) {
  const dirOf = (folder) => path.join(readSettings().projectsDir, path.basename(String(folder)));
  const L = (folder, f) => path.join(dirOf(folder), 'layers', f);
  const writeJson = (file, data) => { fs.mkdirSync(path.dirname(file), { recursive: true }); const t = file + '.part'; fs.writeFileSync(t, JSON.stringify(data, null, 1)); fs.renameSync(t, file); };
  const board = (folder) => L(folder, 'storyboard.json');

  ipcMain.handle('storyboard:status', () => ({ version: TOOL_VERSION, user: readSettings().user || null, lastProject: readSettings().currentProject || null }));
  ipcMain.handle('storyboard:remember', (e, folder) => { const s = readSettings(); s.currentProject = folder ? path.basename(String(folder)) : s.currentProject || null; writeSettings(s); require('electron').BrowserWindow.getAllWindows().forEach((w) => { if (!w.isDestroyed()) w.webContents.send('project:changed', s.currentProject); }); return { ok: true }; });
  ipcMain.handle('storyboard:projects', () => {
    const dir = readSettings().projectsDir; const out = []; let names = [];
    try { names = fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name); } catch (e) { return out; }
    for (const n of names) { const meta = readJson(path.join(dir, n, 'project.json')); if (!meta || meta.hidden) continue; out.push({ folder: n, name: meta.name || n, has: fs.existsSync(board(n)) }); }
    return out;
  });

  // Every episode opens and closes the same way. These are sections to make, not parts of the recording.
  const standard = (which) => (which === 'intro'
    ? { id: 'intro', standard: 'intro', title: 'Brand intro', purpose: 'The channel title. Every episode opens with it.', from: null, to: null, target: null, notes: [], removed: [], extra: [] }
    : { id: 'outro', standard: 'outro', title: 'Outro', purpose: 'Like, subscribe, what is coming next. Every episode ends with it.', from: null, to: null, target: null, notes: [], removed: [], extra: [] });
  // The board comes FIRST: an outline of the whole recording in sections, each with a purpose. Moments are then picked to fit it.
  // First draft by rules, from the scene log. Claude (or a person) writes a better one.
  function draft(folder) {
    const sc = ((readJson(L(folder, 'scenes.json')) || {}).scenes) || [];
    const t = readJson(L(folder, 'transcript.json')); const dur = t && t.segments && t.segments.length ? t.segments[t.segments.length - 1].end : 0;
    if (!sc.length) return { sections: [{ id: 's1', title: 'The whole recording', purpose: 'There is no scene log yet, so this is one section. Run BiT Sense and ask Claude for the scene log, then make a new draft.', from: 0, to: dur || 1e9, target: null, notes: [], bridge: null, removed: [], extra: [] }] };
    const fam = (x) => (x.kind === 'character creator' ? 'creator' : x.kind === 'story' ? 'story' : x.kind === 'boss' ? 'boss' : x.kind === 'shop' ? 'shop' : x.kind === 'performance' ? 'show' : 'play');
    const groups = [];
    sc.forEach((x) => { const g = groups[groups.length - 1]; if (g && g.fam === fam(x) && x.end - g.from <= 12 * 60) { g.to = x.end; g.scenes.push(x); } else groups.push({ fam: fam(x), from: x.start, to: x.end, scenes: [x] }); });
    const name = { creator: 'Making the character', story: 'Story', boss: 'Boss', shop: 'Shop', show: 'The show' };
    const body = groups.map((g, n) => {
      const tags = [...new Set(g.scenes.flatMap((x) => x.tags || []))];
      const title = g.fam === 'play' ? (g.scenes.length > 1 ? g.scenes[0].title + ' to ' + g.scenes[g.scenes.length - 1].title : g.scenes[0].title) : (g.scenes.length > 1 ? name[g.fam] : g.scenes[0].title);
      return { id: 's' + (n + 1), title, purpose: (tags.length ? tags.join(', ') + '. ' : '') + g.scenes.map((x) => x.title).join(', ') + '.', from: g.from, to: g.to, target: null, notes: [], bridge: null, removed: [], extra: [] };
    });
    return { sections: [standard('intro')].concat(body, [standard('outro')]) };
  }
  const clockS = (t) => { t = Math.max(0, Math.floor(t)); const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0'); };
  // Every moment Marker found that nobody dropped. Kept ones are the person's picks; the rest are still open.
  const live = (folder) => (((readJson(L(folder, 'marks.json')) || {}).marks) || []).filter((m) => !m.decision || m.decision === 'keep').sort((a, b) => a.start - b.start);
  const inSec = (m, sec) => { const mid = (m.start + m.end) / 2; return sec.from != null && mid >= sec.from && mid < sec.to; };
  const has = (sec, k, id) => (sec[k] || []).includes(id);
  // Is this moment in the video? A person's word wins both ways (removed, must). Then the fit (added, fitOut). Then: kept in Marker means in.
  const chosen = (m, sec) => !has(sec, 'removed', m.id) && (has(sec, 'must', m.id) || has(sec, 'added', m.id) || (m.decision === 'keep' && !has(sec, 'fitOut', m.id)));

  // Cut on the picture. The Watcher measures how much the screen changes, five times a second. In a game, what you react to
  // happens on screen before anyone speaks, so a clip should start where the movement starts, and end on the game's own cut.
  // The words only decide that a cut never lands inside one.
  function picture(folder) {
    const mo = readJson(L(folder, 'motion.json')); if (!mo || !mo.done || !Array.isArray(mo.m) || mo.m.length < 50) return null;
    const m = mo.m, step = mo.step || 0.2; const t = readJson(L(folder, 'transcript.json')); const words = [];
    ((t && t.segments) || []).forEach((s) => { if ((s.kind || 'speech') === 'speech') (s.words || []).forEach((w) => { if (w.end > w.start) words.push([w.start, w.end]); }); }); words.sort((a, b) => a[0] - b[0]);
    const at = (x) => Math.max(0, Math.min(m.length - 1, Math.round(x / step)));
    return (s, e) => {
      const win = m.slice(at(s - 14), at(e + 5) + 1).slice().sort((a, b) => a - b); if (win.length < 10) return null;
      const base = win[win.length >> 1], hi = Math.max(base * 2.5, base + 3), cutThr = Math.max(28, base * 8);
      const first = words.find((w) => w[1] > s + 0.05 && w[0] < e); const fw = first ? Math.max(s, first[0]) : s;
      let lastW = s; words.forEach((w) => { if (w[0] < e - 0.05 && w[1] > s) lastW = Math.max(lastW, Math.min(w[1], e)); });
      const a0 = at(s - 13), a1 = at(fw) - 1; let last = -1, lastCut = -1;
      for (let k = a1; k >= a0; k--) { if (lastCut < 0 && m[k] >= cutThr) lastCut = k; if (last < 0 && m[k] >= hi && m[k] < cutThr) last = k; }
      let start = null, end = null; const why = [];
      if (last >= 0 && fw - last * step <= 3.5) {
        let j = last; while (j - 1 >= a0 && m[j - 1] >= base * 1.4 && m[j - 1] < cutThr) j--;
        let cand = Math.max(j * step - 1.0, s - 8); if (lastCut >= 0 && lastCut * step + 0.15 > cand) cand = lastCut * step + 0.15;
        if (cand < s - 0.7) { start = cand; why.push('Starts where the movement starts, ' + (s - cand).toFixed(1) + ' seconds before the words.'); }
      } else if (lastCut >= 0 && lastCut * step > s - 4 && lastCut * step + 0.15 < s - 0.5) { start = lastCut * step + 0.15; why.push('Starts on the game\'s own cut.'); }
      for (let k = at(Math.max(lastW, e - 0.3)) + 1; k <= at(e + 4.5); k++) if (m[k] >= cutThr) { const c = k * step - 0.1; if (c > e + 0.5) { end = c; why.push('Ends on the game\'s next cut.'); } break; }
      return start == null && end == null ? null : { start, end, why: why.join(' ') };
    };
  }

  function fill(folder, d) {
    const all = live(folder); const sc = ((readJson(L(folder, 'scenes.json')) || {}).scenes) || []; const used = new Set(); const pic = picture(folder);
    const sections = (d.sections || []).map((sec) => {
      const made = sec.from == null; const mine = all.filter((m) => inSec(m, sec) && !used.has(m.id));      // a moment plays once: the first section that uses it has it
      const clips = mine.filter((m) => chosen(m, sec)).map((m) => { const tr = (sec.trim || {})[m.id]; const ok = tr && tr.end > tr.start && tr.start >= m.start - 3 && tr.end <= m.end + 3; return ({ mark: m.id, start: ok ? tr.start : m.start, end: ok ? tr.end : m.end, quick: ok ? (tr.text || '') : null, full: [m.start, m.end], why: m.why, note: m.note || null, text: m.text, reason: (sec.why || {})[m.id] || null, by: has(sec, 'must', m.id) || m.decision === 'keep' ? 'person' : 'board' }); })
        .concat((sec.extra || []).map((c) => Object.assign({ mark: null, why: ['Added for the story'], by: 'person' }, c)))
        .map((c) => { // a clip can be made longer or shorter at either end, right on the board
          const key = c.mark || 'x:' + Math.round(c.start * 10); const pd = (sec.pad || {})[key] || [0, 0];
          // the picture decides the edges, unless a person (or Claude, by eye) has already moved them, or it is a deliberate quick hit
          const pe = pic && !(sec.pad || {})[key] && c.quick == null && !(sec.noPicture || []).includes(key) ? pic(c.start, c.end) : null;
          if (pe) c = Object.assign({}, c, { start: pe.start != null ? pe.start : c.start, end: pe.end != null ? pe.end : c.end, picture: pe.why });
          const s2 = Math.max(0, c.start - (+pd[0] || 0)), e2 = c.end + (+pd[1] || 0);
          return Object.assign({}, c, { key, pad: pd, start: e2 - s2 >= 0.5 ? s2 : c.start, end: e2 - s2 >= 0.5 ? e2 : c.end }); }).sort((a, b) => a.start - b.start);
      const out = mine.filter((m) => !chosen(m, sec)).map((m) => ({ mark: m.id, start: m.start, end: m.end, text: m.text, why: has(sec, 'removed', m.id) ? 'Taken out by hand' : m.decision === 'keep' ? 'Kept in Marker, left out to fit the length' : 'Found by Marker, not picked' }));
      clips.forEach((c) => { if (c.mark) used.add(c.mark); });
      const len = clips.reduce((x, c) => x + (c.end - c.start), 0); const flags = [];
      if (!made) {
        if (!clips.length) flags.push(mine.length ? 'Nothing is picked for this part yet. ' + mine.length + ' moments are waiting below. Put some in, or press "Fit to the goal".' : 'Marker found nothing in this part of the recording (' + clockS(sec.from) + ' to ' + clockS(sec.to) + '). Mark something in the Cutter, or take this part off the board.');
        sc.filter((x) => (x.tags || []).includes('Sets up a joke') && x.start >= sec.from && x.start < sec.to).forEach((x) => { if (clips.length && !clips.some((c) => c.start <= x.start + 30 && c.end >= x.start)) flags.push('"' + x.title + '" sets up a joke, and its opening is not picked. The payoff may not land without it.'); });
        if (sec.target && len > sec.target * 1.3) flags.push('Runs ' + Math.round(len) + ' seconds against an aim of ' + sec.target + '. Press "Fit to the goal", take a clip out, or tighten it in the Cutter.');
        if (clips.length >= 3 && !clips.some((c) => c.end - c.start <= 6)) flags.push('No quick shots here: every clip runs longer than 6 seconds, so this section will play slow. Cut one or two down to the punchline.');
        clips.forEach((c) => { if (c.note) flags.push('Note on ' + clockS(c.start) + ': ' + c.note); });
      }
      const file = made ? assetOf(folder, sec) : null;
      return Object.assign({}, sec, { made, clips, out, seconds: len, flags, file: file ? { name: file.name, from: file.from } : null });
    });
    const kept = all.filter((m) => m.decision === 'keep');
    return { sections, unused: kept.filter((m) => !used.has(m.id)).length, pool: kept.length, found: all.length };
  }

  // How strong a moment looks, from what Marker and the person said about it. Per second, so a long clip has to earn its length.
  const score = (m) => {
    const w = (m.why || []).join(' | '); const l = /(\d+) laughs/.exec(w);
    let s = (l ? +l[1] * 2 : 0) + (/loud/i.test(w) ? 1 : 0) + (w.match(/Mentions/g) || []).length * 1.5 + (/Sets up a joke/.test(w) ? 6 : 0) + (/Mumble|tag/i.test(w) ? 3 : 0);
    const st = m.sceneTags || []; if (st.includes('Sets up a joke')) s += 4; if (st.includes('Key moment')) s += 2;      // later jokes lean on these scenes
    if (m.decision === 'keep') s += 5; if (/Good opening|Sound bite/i.test(m.note || '')) s += 3;
    return (s + 1) / Math.sqrt(Math.max(6, m.end - m.start));
  };
  // The job: pick the moments. For each section, take the strongest until the section reaches its aim.
  // What a person put in stays in; what a person took out stays out. Everything else is re-picked each time.
  function fit(folder, d) {
    const all = live(folder); let n = 0, secs = 0; const taken = new Set(); const chosenBy = new Map();
    (d.sections || []).forEach((sec) => {
      if (sec.from == null) return; sec.added = []; sec.fitOut = [];
      if (!sec.target) return;
      const c = all.filter((m) => inSec(m, sec) && !has(sec, 'removed', m.id) && !taken.has(m.id)); const take = new Set(); let len = 0;
      c.filter((m) => has(sec, 'must', m.id)).forEach((m) => { take.add(m.id); len += m.end - m.start; });
      c.filter((m) => !take.has(m.id)).sort((a, b) => score(b) - score(a)).forEach((m) => { const L2 = m.end - m.start; if (!take.size || len + L2 <= sec.target * 1.1) { take.add(m.id); len += L2; } });
      sec.fitOut = c.filter((m) => m.decision === 'keep' && !take.has(m.id)).map((m) => m.id);
      sec.added = c.filter((m) => m.decision !== 'keep' && take.has(m.id) && !has(sec, 'must', m.id)).map((m) => m.id);
      take.forEach((id) => { taken.add(id); chosenBy.set(id, sec.id); }); n += take.size; secs += len;
    });
    // Sections that came in short leave time over. Spend it on the best moments still out, wherever they are, without letting one section balloon.
    if (d.goal && secs < d.goal) {
      const lenOf = (sec) => all.filter((m) => inSec(m, sec) && taken.has(m.id) && chosenBy.get(m.id) === sec.id).reduce((x, m) => x + (m.end - m.start), 0);
      all.filter((m) => !taken.has(m.id)).sort((a, b) => score(b) - score(a)).forEach((m) => {
        const sec = (d.sections || []).find((x) => x.target && inSec(m, x) && !has(x, 'removed', m.id)); const L2 = m.end - m.start;
        if (!sec || secs + L2 > d.goal || lenOf(sec) + L2 > sec.target * 1.5) return;
        taken.add(m.id); chosenBy.set(m.id, sec.id); secs += L2; n++;
        if (m.decision === 'keep') sec.fitOut = sec.fitOut.filter((x) => x !== m.id); else sec.added.push(m.id);
      });
    }
    d.fitted = { at: new Date().toISOString(), by: readSettings().user || null };
    return { clips: n, seconds: secs };
  }

  // Ideas the tool can stand behind, because they come from the layers and not from guessing.
  // Claude and people add the rest. An idea someone already answered is never brought back or changed.
  function suggest(folder, d) {
    d.ideas = (d.ideas || []).filter((x) => !(String(x.id).startsWith('auto-') && x.status === 'open'));
    const put = (id, kind, section, text) => { if (!d.ideas.some((x) => x.id === id)) d.ideas.push({ id, kind, section, text, by: 'story board', status: 'open' }); };
    const secs = fill(folder, d).sections; const real = secs.filter((s) => !s.made);
    if (!secs.some((s) => s.standard === 'intro')) put('auto-intro', 'Intro', null, 'Every episode opens with the brand title. This board has no intro section yet.');
    if (!secs.some((s) => s.standard === 'outro')) put('auto-outro', 'Outro', null, 'Every episode ends the same way: like, subscribe, what is next. This board has no outro section yet.');
    const sc = ((readJson(L(folder, 'scenes.json')) || {}).scenes) || []; const clips = secs.flatMap((s) => s.clips);
    if (clips.length) {
      const covered = (x) => clips.some((c) => c.start < x.end && c.end > x.start); const home = (x) => (real.find((s) => x.start >= s.from && x.start < s.to) || {}).id || null;
      sc.filter((x) => (x.tags || []).some((t) => t === 'Key moment' || t === 'Story') && !covered(x)).forEach((x) => put('auto-skip-' + Math.round(x.start), 'Gap', home(x), 'Nothing from "' + x.title + '" (' + clockS(x.start) + ', ' + x.tags.join(', ') + ') is in the video. If a later joke leans on it, put a moment in, or cover it with a line.'));
      const ex = sc.filter((x) => (x.tags || []).includes('Explains the game')); if (ex.length && !ex.some(covered)) put('auto-explain', 'Gap', null, 'No part of the video shows how the game works. A viewer who has not played it may be lost. One short clip or a line of voiceover would do.');
    }
    const t = readJson(L(folder, 'transcript.json')); const lines = (t && t.segments) || [];
    const th = (((readJson(L(folder, 'threads.json')) || {}).threads) || []).map((x) => {
      const hits = lines.filter((l) => (x.words || []).some((w) => String(l.text || '').toLowerCase().includes(String(w).toLowerCase())));
      return { x, hits, parts: real.filter((s) => hits.some((l) => l.start >= s.from && l.start < s.to)).length };
    }).filter((o) => o.parts >= 3 && o.hits.length >= 5).sort((a, b) => b.hits.length - a.hits.length).slice(0, 4);
    th.forEach((o) => put('auto-thread-' + o.x.name.toLowerCase().replace(/[^a-z0-9]+/g, '-'), 'Running gag', null, '"' + o.x.name + '" comes up ' + o.hits.length + ' times across ' + o.parts + ' sections, first at ' + clockS(o.hits[0].start) + '. It can run through the episode as a callback, or be pulled together into its own section.'));
  }

  // The direction is a kind of episode plus a running list of what people (and Claude) have said about it.
  // Older boards kept one sentence, and Claude's read sat apart as a proposal. Both become entries, once.
  const seeDirection = (x) => { const dir = Object.assign({}, x || {}); if (!Array.isArray(dir.entries)) { dir.entries = []; const pr = dir.proposal;
      if (pr && pr.point) dir.entries.push({ by: pr.by || 'claude', text: pr.point + (pr.playUp ? '\n\nPlay up: ' + pr.playUp : '') + (pr.playDown ? '\n\nPlay down: ' + pr.playDown : '') });
      if (dir.point) dir.entries.push({ by: dir.setBy || 'someone', text: dir.point + (dir.playUp ? '\n\nPlay up: ' + dir.playUp : '') + (dir.playDown ? '\n\nPlay down: ' + dir.playDown : '') }); }
    return dir; };
  // A scene to make becomes real when it has a file. The brand intro and the outro are kept once, for every episode.
  const VIDEO = ['.mp4', '.mov', '.mkv', '.webm', '.m4v'];
  const libDir = () => path.join(readSettings().projectsDir, '_library');
  const libFile = (which) => { try { const f = fs.readdirSync(libDir()).find((x) => x.toLowerCase().startsWith('brand-' + which + '.') && VIDEO.includes(path.extname(x).toLowerCase())); return f ? path.join(libDir(), f) : null; } catch (e) { return null; } };
  const assetOf = (folder, sec) => { if (sec.asset) { const f = path.join(dirOf(folder), sec.asset); if (fs.existsSync(f)) return { file: f, name: path.basename(f), from: 'project' }; } if (sec.standard) { const f = libFile(sec.standard); if (f) return { file: f, name: path.basename(f), from: 'library' }; } return null; };
  ipcMain.handle('storyboard:attach', async (e, { folder, id }) => {
    const s = readSettings(); if (!s.user) return { ok: false, error: 'Choose who is editing in BiT Hub first.' };
    const d = readJson(board(folder)); const sec = d && (d.sections || []).find((x) => x.id === id); if (!sec) return { ok: false, error: 'That section is not on the board any more.' };
    const { dialog, BrowserWindow } = require('electron'); const pick = process.env.BITHUB_TEST_ASSET ? { filePaths: [process.env.BITHUB_TEST_ASSET] } : await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), { title: 'Choose the video for "' + sec.title + '"', properties: ['openFile'], filters: [{ name: 'Video', extensions: VIDEO.map((x) => x.slice(1)) }] });
    const from = pick.filePaths && pick.filePaths[0]; if (!from) return { ok: false, cancelled: true };
    const ext = path.extname(from).toLowerCase(); if (!VIDEO.includes(ext)) return { ok: false, error: 'That is not a video file Assembler can use. Use mp4, mov, mkv or webm.' };
    try {
      const big = fs.statSync(from).size; if (big > 2 * 1024 * 1024 * 1024) return { ok: false, error: 'That file is over 2 GB. A scene to make should be a short clip.' };
      if (sec.standard) { fs.mkdirSync(libDir(), { recursive: true }); const old = libFile(sec.standard); if (old && path.extname(old).toLowerCase() !== ext) { try { fs.renameSync(old, old + '.old'); } catch (err) { /* keep going */ } } fs.copyFileSync(from, path.join(libDir(), 'brand-' + sec.standard + ext)); delete sec.asset; }
      else { const dir = path.join(dirOf(folder), 'assets'); fs.mkdirSync(dir, { recursive: true }); const name = path.basename(from).replace(/[^\w. -]+/g, '_'); fs.copyFileSync(from, path.join(dir, name)); sec.asset = 'assets/' + name; }
    } catch (err) { return { ok: false, error: 'The file could not be copied: ' + err.message }; }
    d.editedBy = s.user; d.editedAt = new Date().toISOString(); writeJson(board(folder), d); return { ok: true };
  });
  ipcMain.handle('storyboard:detach', (e, { folder, id }) => { const d = readJson(board(folder)); const sec = d && (d.sections || []).find((x) => x.id === id); if (!sec) return { ok: false }; delete sec.asset; writeJson(board(folder), d); return { ok: true }; });
  const stamp = () => ({ formatVersion: 2, layer: 'storyboard', addedBy: 'story board' });
  ipcMain.handle('storyboard:draft', (e, folder, say) => {
    const s = readSettings(); if (!s.user) return { ok: false, error: 'Choose who is editing in BiT Hub first.' };
    const r = draft(folder);
    const old = readJson(board(folder)); if (old) { try { fs.copyFileSync(board(folder), board(folder).replace(/\.json$/, '.previous.json')); } catch (err) { /* keep going */ } }
    const d = Object.assign(stamp(), { draftedBy: 'rules', created: new Date().toISOString(), editedBy: null, summary: null, goal: (old && old.goal) || null, notes: (old && old.notes) || [], ideas: [], sections: r.sections });
    // The direction outlives any draft. What was typed on the way in becomes its first entry.
    d.direction = seeDirection(old && old.direction); if (say && String(say.text || say.kind || '').trim()) { if (say.kind) d.direction.kind = String(say.kind).slice(0, 60); if (String(say.text || '').trim()) d.direction.entries.push({ by: s.user, text: String(say.text).trim().slice(0, 2000) }); d.direction.changedAt = new Date().toISOString(); }
    suggest(folder, d); writeJson(board(folder), d);
    return { ok: true };
  });
  ipcMain.handle('storyboard:load', (e, folder) => {
    let d = readJson(board(folder)); if (d && d.formatVersion !== 2) d = null;      // an old-style board: make a new one
    let recs = []; try { recs = fs.readdirSync(path.join(dirOf(folder), 'source')).filter((f) => MEDIA.includes(path.extname(f).toLowerCase())); } catch (err) { recs = []; }
    const t = readJson(L(folder, 'transcript.json')); const file = t && t.source && recs.includes(path.basename(String(t.source))) ? path.basename(String(t.source)) : recs[0];
    const f = d ? fill(folder, d) : { sections: [], unused: 0, pool: 0, found: 0 };
    const lines = (t && t.segments) || []; const say = (x) => (x.speaker ? x.speaker.charAt(0).toUpperCase() + x.speaker.slice(1) + ': ' : '') + x.text;
    const marksAll = d ? live(folder) : [];
    // Every time written in an idea becomes something you can play: the whole bit, with what is said in it.
    const plays = (text) => [...new Map([...String(text || '').matchAll(/\b(?:(\d):)?(\d{1,3}):([0-5]\d)\b/g)].map((mm) => { const at = (+mm[1] || 0) * 3600 + +mm[2] * 60 + +mm[3]; const mk = marksAll.find((x) => at >= x.start - 2 && at <= x.end);      // the whole exchange Marker found there, or a good stretch around the time
      const a = mk ? Math.min(mk.start, at - 4) : at - 6, z = mk ? Math.max(mk.end, at + 8) : at + 14; const near = lines.filter((x) => x.end > a && x.start < z);
      return [mm[0], { label: mm[0], start: Math.max(0, a), end: z, text: near.map(say).join('  ') }]; })).values()];      // each time once, however often the idea says it
    return { ok: true, board: d ? Object.assign({}, d, { sections: f.sections, notes: d.notes || [], made: d.made || [], direction: seeDirection(d.direction), ideas: (d.ideas || []).filter((i, n, all) => { // a running gag the tool counted is noise once someone has written a real idea about the same thing
        if (!String(i.id).startsWith('auto-thread-') || i.status !== 'open') return true; const name = (/^"([^"]+)"/.exec(i.text) || [])[1]; return !(name && all.some((o) => !String(o.id).startsWith('auto-') && String(o.text).toLowerCase().includes(name.toLowerCase()))); })
        .map((i) => Object.assign({}, i, { plays: plays(i.text) })) }) : null, pool: f.pool, unused: f.unused, found: f.found, hasScenes: fs.existsSync(L(folder, 'scenes.json')), hasTranscript: !!t,
      review: d ? review(folder, d, f) : null, hasMotion: fs.existsSync(L(folder, 'motion.json')) && !!(readJson(L(folder, 'motion.json')) || {}).done,
      mediaUrl: file ? pathToFileURL(path.join(dirOf(folder), 'source', file)).href : null, isVideo: file ? !['.wav', '.mp3', '.m4a', '.flac'].includes(path.extname(file).toLowerCase()) : false };
  });
  // A person changed the board. Only the outline, the notes and the ideas are stored; the clips are worked out fresh each time.
  const num = (v) => (v == null || v === '' || isNaN(+v) ? null : +v); const ids = (a) => (Array.isArray(a) ? a.map(String) : []);
  ipcMain.handle('storyboard:save', (e, { folder, sections, goal, notes, ideas, direction, made, reviewOk }) => {
    const s = readSettings(); if (!s.user) return { ok: false, error: 'Choose who is editing in BiT Hub first.' };
    const d = readJson(board(folder)); if (!d) return { ok: false, error: 'There is no story board yet.' };
    d.sections = (sections || []).map((x) => { const from = num(x.from), to = num(x.to); const rec = from != null && to != null && to > from;
      return { id: String(x.id), standard: x.standard === 'intro' || x.standard === 'outro' ? x.standard : undefined, asset: x.asset ? String(x.asset) : undefined, why: x.why && typeof x.why === 'object' ? x.why : undefined, trim: x.trim && typeof x.trim === 'object' ? x.trim : undefined, pad: x.pad && typeof x.pad === 'object' ? x.pad : undefined, noPicture: Array.isArray(x.noPicture) && x.noPicture.length ? x.noPicture.map(String) : undefined,
        transition: x.transition && String(x.transition.text || '').trim() ? { kind: String(x.transition.kind || 'Hard cut').slice(0, 30), text: String(x.transition.text).trim().slice(0, 400), by: x.transition.by || s.user } : undefined,
        transitionOptions: Array.isArray(x.transitionOptions) ? x.transitionOptions.filter((o) => o && String(o.text || '').trim()).map((o) => ({ kind: String(o.kind || 'Hard cut').slice(0, 30), text: String(o.text).trim().slice(0, 400), by: o.by || s.user })).slice(0, 8) : undefined, title: String(x.title || '').slice(0, 80), purpose: String(x.purpose || '').slice(0, 600), from: rec ? from : null, to: rec ? to : null, target: num(x.target), notes: x.notes || [], bridge: x.bridge || null, removed: ids(x.removed), must: ids(x.must), added: ids(x.added), fitOut: ids(x.fitOut), extra: x.extra || [] }; });
    if (goal !== undefined) d.goal = num(goal);
    if (Array.isArray(made)) d.made = made.map(String).slice(0, 500);
    if (Array.isArray(reviewOk)) d.reviewOk = reviewOk.map(String).slice(0, 2000);
    if (direction) { const was = seeDirection(d.direction); const keep = d.direction && d.direction.proposal; const sig = (x) => JSON.stringify([x.kind || '', (x.entries || []).map((y) => y.text)]); const changedAt = d.direction && d.direction.changedAt; d.direction = { kind: String(direction.kind || '').slice(0, 60), entries: (direction.entries || []).map((x) => ({ by: String(x.by || s.user), text: String(x.text || '').slice(0, 2000) })).filter((x) => x.text) }; if (keep) d.direction.proposal = keep;
      d.direction.changedAt = sig(was) !== sig(d.direction) ? new Date().toISOString() : changedAt; }      // so the board knows it was shaped for an older direction
    if (notes) d.notes = notes.map((n) => ({ text: String(n.text || '').slice(0, 400), by: n.by || s.user })).filter((n) => n.text);
    if (ideas) d.ideas = ideas.map((i) => ({ id: String(i.id), kind: String(i.kind || 'Idea').slice(0, 30), section: i.section || null, text: String(i.text || '').slice(0, 600), by: i.by || s.user, status: ['open', 'yes', 'no'].includes(i.status) ? i.status : 'open', how: i.how ? String(i.how).slice(0, 600) : undefined, uses: Array.isArray(i.uses) && i.uses.length ? i.uses.map(String).slice(0, 8) : undefined })).filter((i) => i.text);
    d.editedBy = s.user; d.editedAt = new Date().toISOString(); writeJson(board(folder), d); return { ok: true };
  });
  ipcMain.handle('storyboard:fit', (e, folder) => {
    const s = readSettings(); if (!s.user) return { ok: false, error: 'Choose who is editing in BiT Hub first.' };
    const d = readJson(board(folder)); if (!d || d.formatVersion !== 2) return { ok: false, error: 'There is no story board yet.' };
    if (!(d.sections || []).some((x) => x.from != null && x.target)) return { ok: false, error: 'Set a length to aim for first.' };
    if (!live(folder).length) return { ok: false, error: 'Marker has not found any moments yet. Open Marker once, then come back.' };
    const r = fit(folder, d); suggest(folder, d); writeJson(board(folder), d); return Object.assign({ ok: true }, r);
  });
  // No cut may land inside a word. Both of you are on the same sound, so a cut that is clean for one voice can chop the other.
  // Each edge is moved outward to the nearest moment when nobody is speaking, then given a little air.
  function snapper(folder) {
    const t = readJson(L(folder, 'transcript.json')); const words = [];
    ((t && t.segments) || []).forEach((s) => { if ((s.kind || 'speech') !== 'speech') return; (s.words || []).forEach((w) => { if (w.end > w.start) words.push([w.start, w.end]); }); });
    words.sort((a, b) => a[0] - b[0]);
    const inside = (x) => words.find((w) => w[0] - 0.02 < x && x < w[1] + 0.02);
    return (start, end) => {
      if (!words.length) return [start, end];
      let s = start, e = end, w;
      for (let k = 0; k < 12 && (w = inside(s)) && start - (w[0] - 0.03) <= 1.5; k++) s = w[0] - 0.03;
      for (let k = 0; k < 12 && (w = inside(e)) && (w[1] + 0.03) - end <= 1.5; k++) e = w[1] + 0.03;
      const before = words.filter((x) => x[1] <= s).pop(), after = words.find((x) => x[0] >= e);
      s = Math.max(before ? before[1] + 0.02 : 0, s - 0.12, 0); e = Math.min(after ? after[0] - 0.02 : e + 0.2, e + 0.2);
      return [s, e];
    };
  }
  // The review: every join in the episode, checked. This is what "watching the cut" can be done by rule:
  // does a clip start or stop partway through a line, does the video jump a long way with nothing to say where we are,
  // does a clip start on a reaction with nothing before it. Each finding comes with the fix.
  function review(folder, d, f) {
    const t = readJson(L(folder, 'transcript.json')); const lines = ((t && t.segments) || []).filter((s) => (s.kind || 'speech') === 'speech' && s.text && s.end > s.start).sort((a, b) => a.start - b.start);
    const say = (x) => (x.speaker ? x.speaker.charAt(0).toUpperCase() + x.speaker.slice(1) + ': ' : '') + x.text; const snap = snapper(folder);
    const seq = []; f.sections.forEach((sec) => sec.clips.forEach((c, k) => { const [s, e] = snap(+c.start, +c.end); seq.push({ sec: sec.id, title: sec.title, first: k === 0, key: c.key, start: s, end: e, why: (c.why || []).join(' | '), reason: c.reason || '', pad: c.pad || [0, 0], text: c.quick || c.text || '' }); }));
    // You talk over each other, so one line often runs into the next. Follow the chain to where somebody actually starts, or stops.
    const backTo = (s0) => { let s = s0; for (let k = 0; k < 6; k++) { const x = lines.find((y) => y.start < s - 0.35 && y.end > s + 0.35 - (k ? 0.5 : 0)); if (!x || s0 - x.start > 10) break; s = x.start; } return s; };
    const onTo = (e0) => { let e = e0; for (let k = 0; k < 6; k++) { const x = lines.find((y) => y.start < e - 0.35 + (k ? 0.5 : 0) && y.end > e + 0.35); if (!x || x.end - e0 > 10) break; e = x.end; } return e; };
    const ok = new Set(d.reviewOk || []); const joins = []; let flagged = 0; const hasMotion = !!picture(folder);
    const extra = ((readJson(L(folder, 'review.json')) || {}).findings || []).filter((x) => x && x.key && x.text);
    seq.forEach((b, n) => {
      const a = n ? seq[n - 1] : null; const flags = []; const add = (code, text, fix) => { const id = b.sec + '|' + b.key + '|' + code; if (!ok.has(id)) flags.push({ id, code, text, fix: fix || null }); };
      const mid = lines.find((x) => x.start < b.start - 0.35 && x.end > b.start + 0.35);
      if (mid) add('midstart', 'Starts partway through a line: "' + say(mid).slice(0, 90) + '"', { label: 'Start at the beginning of the line', sec: b.sec, key: b.key, side: 0, by: +(b.start - backTo(b.start) + 0.1).toFixed(1) });
      const cut = lines.find((x) => x.start < b.end - 0.35 && x.end > b.end + 0.35);
      if (cut) add('midend', 'Stops partway through a line: "' + say(cut).slice(0, 90) + '"', { label: 'Let the line finish', sec: b.sec, key: b.key, side: 1, by: +(onTo(b.end) - b.end + 0.1).toFixed(1) });
      // A shout that comes out of silence is a reaction to something on screen. If the clip starts right on it, the cause is not shown.
      if (!hasMotion && /A loud moment/.test(b.why) && !/laughs|Sets up/.test(b.why) && !(b.pad[0] > 0)) { const firstLine = lines.find((x) => x.end > b.start + 0.2); const before = lines.filter((x) => x.end <= b.start + 0.2).pop(); if (firstLine && firstLine.start - b.start < 1.2 && (!before || b.start - before.end > 3)) add('nocause', 'Starts on the reaction. What caused it is probably in the seconds before, and is not shown.', { label: 'Start 6 seconds earlier', sec: b.sec, key: b.key, side: 0, by: 6 }); }
      if (a && b.first && b.start - a.end > 300 && !/^The way in/.test(b.why)) add('jump', 'The video jumps ' + Math.round((b.start - a.end) / 60) + ' minutes of the recording here, and this section starts on a joke with no line to say where we are. Find a way-in line, or write a transition.', null);
      if (b.end - b.start < 1.0) add('short', 'Under a second long. It may flash by.', { label: 'Give it a second more', sec: b.sec, key: b.key, side: 1, by: 1 });
      extra.filter((x) => x.key === b.sec + '|' + b.key).forEach((x, k) => { const id = b.sec + '|' + b.key + '|c' + k + ':' + String(x.text).slice(0, 24); if (!ok.has(id)) flags.push({ id, code: 'claude', text: x.text, by: x.by || 'claude', fix: x.fix && x.fix.by ? { label: x.fix.label || 'Do it', sec: b.sec, key: b.key, side: x.fix.side ? 1 : 0, by: +x.fix.by } : null }); });
      flagged += flags.length ? 1 : 0;
      joins.push({ n: n + 1, sec: b.sec, key: b.key, title: b.title, first: b.first, from: a ? { title: a.title, end: a.end, tail: a.text.split('  ').filter(Boolean).pop() || '' } : null, start: b.start, end: b.end, head: b.text.split('  ').filter(Boolean)[0] || '', flags });
    });
    return { joins, flagged, clips: seq.length };
  }
  // Ask the Watcher for a still at the start and the end of every clip, so Claude can see each cut.
  ipcMain.handle('storyboard:stills', (e, folder) => {
    const d = readJson(board(folder)); if (!d || d.formatVersion !== 2) return { ok: false, error: 'There is no story board yet.' };
    const rv = review(folder, d, fill(folder, d)); const at = []; rv.joins.forEach((j) => { at.push(+(j.start + 0.3).toFixed(1), +Math.max(j.start + 0.3, j.end - 0.3).toFixed(1)); });
    if (!at.length) return { ok: false, error: 'Nothing is picked yet.' };
    const file = L(folder, 'look-requests.json'); const old = readJson(file) || { formatVersion: 1, requests: [] };
    old.requests = (old.requests || []).filter((x) => x.why !== 'Review: the start and end of every clip in the cut').concat([{ at: at.slice(0, 280), why: 'Review: the start and end of every clip in the cut' }]);
    writeJson(file, old); return { ok: true, count: Math.min(at.length, 280) };
  });
  // Hand the board to the Cutter and Assembler: the clips become the kept parts, in board order.
  ipcMain.handle('storyboard:send', (e, folder, force) => {
    const s = readSettings(); if (!s.user) return { ok: false, error: 'Choose who is editing in BiT Hub first.' };
    const d = readJson(board(folder)); if (!d || d.formatVersion !== 2) return { ok: false, error: 'There is no story board yet.' };
    const f = fill(folder, d); const planFile = path.join(dirOf(folder), 'plan.json'); const plan = readJson(planFile) || { formatVersion: 1, instructions: [] };
    const now = new Date().toISOString(); let n = 0; const made = []; const snap = snapper(folder);
    f.sections.forEach((sec) => sec.clips.forEach((c) => { n++; const [cs, ce] = snap(+c.start, +c.end); made.push({ id: 'section-' + String(n).padStart(3, '0'), type: 'section', start: +cs.toFixed(2), end: +ce.toFixed(2), order: n, part: sec.title, added_by: 'story board', decided_by: s.user, at: now, reason: 'From the story board: ' + sec.title }); }));
    if (!n) return { ok: false, error: 'Nothing is picked yet. Press "Fit to the goal", or put some moments in.' };
    const touched = (plan.instructions || []).filter((i) => i.type === 'section' && (i.changed_in === 'cutter' || i.added_by === 'cutter')).length;
    if (touched && !force) return { ok: false, ask: touched + (touched === 1 ? ' part was' : ' parts were') + ' changed in the Cutter. Sending the board again replaces them with the board\'s clips, and that trimming is lost. Send anyway?' };
    const files = []; f.sections.forEach((sec, k) => { if (!sec.made) return; const a = assetOf(folder, d.sections[k]); if (a) files.push({ id: 'insert-' + sec.id, type: 'insert', file: a.file, part: sec.title, added_by: 'story board', at: now }); });
    plan.parts = f.sections.map((sec) => sec.title);
    plan.instructions = (plan.instructions || []).filter((i) => i.type !== 'section' && i.type !== 'insert').concat(made, files);
    writeJson(planFile, plan);
    try { const rv = review(folder, d, f); writeJson(L(folder, 'review-joins.json'), { formatVersion: 1, layer: 'review-joins', addedBy: 'story board', created: now, note: 'Every clip of the episode in playing order. key is "section id|clip key". Claude reads this, looks at the stills around each start and end, and writes findings to review.json.', joins: rv.joins.map((j) => ({ n: j.n, key: j.sec + '|' + j.key, section: j.title, start: +j.start.toFixed(2), end: +j.end.toFixed(2), comesAfter: j.from ? +j.from.end.toFixed(2) : null, firstLine: j.head, flags: j.flags.map((x) => x.text) })) }); } catch (err) { /* the review list is a help, never a reason to fail */ }
    return { ok: true, clips: n, seconds: made.reduce((x, c) => x + (c.end - c.start), 0), files: files.length, toMake: f.sections.filter((x) => x.made).length - files.length };
  });
};
