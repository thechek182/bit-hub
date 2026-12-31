// Story Board - main-process side. One job: turn the pool of kept moments into the shape of a video.
// Sections, in an order, with what is missing named. A first draft is made by rules; Claude or a person improves it.
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');

const TOOL_VERSION = '0.2.0';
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
    return { sections: groups.map((g, n) => {
      const tags = [...new Set(g.scenes.flatMap((x) => x.tags || []))];
      const title = g.fam === 'play' ? (g.scenes.length > 1 ? g.scenes[0].title + ' to ' + g.scenes[g.scenes.length - 1].title : g.scenes[0].title) : (g.scenes.length > 1 ? name[g.fam] : g.scenes[0].title);
      return { id: 's' + (n + 1), title, purpose: (tags.length ? tags.join(', ') + '. ' : '') + g.scenes.map((x) => x.title).join(', ') + '.', from: g.from, to: g.to, target: null, notes: [], bridge: null, removed: [], extra: [] };
    }) };
  }
  // What is in each section right now: every kept moment that falls inside it, unless a person took it out.
  function fill(folder, d) {
    const mk = readJson(L(folder, 'marks.json')); const pool = ((mk && mk.marks) || []).filter((m) => m.decision === 'keep').sort((a, b) => a.start - b.start);
    const sc = ((readJson(L(folder, 'scenes.json')) || {}).scenes) || []; const used = new Set();
    const sections = (d.sections || []).map((sec, n, all) => {
      const clips = pool.filter((m) => { const mid = (m.start + m.end) / 2; return mid >= sec.from && mid < sec.to && !(sec.removed || []).includes(m.id); }).map((m) => ({ mark: m.id, start: m.start, end: m.end, why: m.why, note: m.note || null, text: m.text }))
        .concat((sec.extra || []).map((c) => Object.assign({ mark: null, why: ['Added for the story'] }, c))).sort((a, b) => a.start - b.start);
      clips.forEach((c) => { if (c.mark) used.add(c.mark); });
      const len = clips.reduce((x, c) => x + (c.end - c.start), 0); const flags = [];
      if (!clips.length) flags.push('Nothing is picked for this part yet. Open Marker and keep something from ' + Math.floor(sec.from / 60) + ':' + String(Math.floor(sec.from % 60)).padStart(2, '0') + ' to ' + Math.floor(sec.to / 60) + ':' + String(Math.floor(sec.to % 60)).padStart(2, '0') + ', or take this part off the board.');
      sc.filter((x) => (x.tags || []).includes('Sets up a joke') && x.start >= sec.from && x.start < sec.to).forEach((x) => { if (clips.length && !clips.some((c) => c.start <= x.start + 30 && c.end >= x.start)) flags.push('"' + x.title + '" sets up a joke, and its opening is not picked. The payoff may not land without it.'); });
      if (sec.target && len > sec.target * 1.3) flags.push('Runs ' + Math.round(len) + ' seconds against a target of about ' + sec.target + '. Tighten it in the Cutter, or take a clip out.');
      clips.forEach((c) => { if (c.note) flags.push('Your note on ' + Math.floor(c.start / 60) + ':' + String(Math.floor(c.start % 60)).padStart(2, '0') + ': ' + c.note); });
      return Object.assign({}, sec, { clips, seconds: len, flags });
    });
    return { sections, unused: pool.filter((m) => !used.has(m.id)).length, pool: pool.length };
  }

  ipcMain.handle('storyboard:draft', (e, folder) => {
    const s = readSettings(); if (!s.user) return { ok: false, error: 'Choose who is editing in BiT Hub first.' };
    const r = draft(folder);
    const old = readJson(board(folder)); if (old) { try { fs.copyFileSync(board(folder), board(folder).replace(/\.json$/, '.previous.json')); } catch (err) { /* keep going */ } }
    writeJson(board(folder), { formatVersion: 2, layer: 'storyboard', addedBy: 'story board', draftedBy: 'rules', created: new Date().toISOString(), editedBy: null, summary: null, sections: r.sections });
    return { ok: true };
  });
  ipcMain.handle('storyboard:load', (e, folder) => {
    let d = readJson(board(folder)); if (d && d.formatVersion !== 2) d = null;      // an old-style board: make a new one
    let recs = []; try { recs = fs.readdirSync(path.join(dirOf(folder), 'source')).filter((f) => MEDIA.includes(path.extname(f).toLowerCase())); } catch (err) { recs = []; }
    const t = readJson(L(folder, 'transcript.json')); const file = t && t.source && recs.includes(path.basename(String(t.source))) ? path.basename(String(t.source)) : recs[0];
    const f = d ? fill(folder, d) : { sections: [], unused: 0, pool: 0 };
    return { ok: true, board: d ? Object.assign({}, d, { sections: f.sections }) : null, pool: f.pool, unused: f.unused, hasScenes: fs.existsSync(L(folder, 'scenes.json')), hasTranscript: !!t,
      mediaUrl: file ? pathToFileURL(path.join(dirOf(folder), 'source', file)).href : null, isVideo: file ? !['.wav', '.mp3', '.m4a', '.flac'].includes(path.extname(file).toLowerCase()) : false };
  });
  // A person moved, renamed or removed something. Only the outline is stored; the clips are worked out fresh each time.
  ipcMain.handle('storyboard:save', (e, { folder, sections }) => {
    const s = readSettings(); if (!s.user) return { ok: false, error: 'Choose who is editing in BiT Hub first.' };
    const d = readJson(board(folder)); if (!d) return { ok: false, error: 'There is no story board yet.' };
    d.sections = (sections || []).map((x) => ({ id: x.id, title: String(x.title || '').slice(0, 80), purpose: x.purpose || '', from: x.from, to: x.to, target: x.target || null, notes: x.notes || [], bridge: x.bridge || null, removed: x.removed || [], extra: x.extra || [] }));
    d.editedBy = s.user; d.editedAt = new Date().toISOString(); writeJson(board(folder), d); return { ok: true };
  });
  // Hand the board to the Cutter and Assembler: the clips become the kept parts, in board order.
  ipcMain.handle('storyboard:send', (e, folder) => {
    const s = readSettings(); if (!s.user) return { ok: false, error: 'Choose who is editing in BiT Hub first.' };
    const d = readJson(board(folder)); if (!d || d.formatVersion !== 2) return { ok: false, error: 'There is no story board yet.' };
    const f = fill(folder, d); const planFile = path.join(dirOf(folder), 'plan.json'); const plan = readJson(planFile) || { formatVersion: 1, instructions: [] };
    const now = new Date().toISOString(); let n = 0; const made = [];
    f.sections.forEach((sec) => sec.clips.forEach((c) => { n++; made.push({ id: 'section-' + String(n).padStart(3, '0'), type: 'section', start: +(+c.start).toFixed(2), end: +(+c.end).toFixed(2), order: n, part: sec.title, added_by: 'story board', decided_by: s.user, at: now, reason: 'From the story board: ' + sec.title }); }));
    if (!n) return { ok: false, error: 'Nothing is picked yet. Keep some moments in Marker first.' };
    plan.instructions = (plan.instructions || []).filter((i) => i.type !== 'section').concat(made);
    writeJson(planFile, plan);
    return { ok: true, clips: n, seconds: made.reduce((x, c) => x + (c.end - c.start), 0) };
  });
};
