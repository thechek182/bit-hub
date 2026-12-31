// Story Board - main-process side. One job: turn the pool of kept moments into the shape of a video.
// Sections, in an order, with what is missing named. A first draft is made by rules; Claude or a person improves it.
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');

const TOOL_VERSION = '0.1.0';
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

  // First draft, by rules: group the pool by scene, keep recording order, and name what looks missing.
  function draft(folder) {
    const mk = readJson(L(folder, 'marks.json')); const pool = ((mk && mk.marks) || []).filter((m) => m.decision === 'keep').sort((a, b) => a.start - b.start);
    if (!pool.length) return { error: 'The pool is empty. Keep some moments in Marker first.' };
    const sc = ((readJson(L(folder, 'scenes.json')) || {}).scenes) || [];
    const sceneOf = (m) => sc.find((x) => x.start <= (m.start + m.end) / 2 && (m.start + m.end) / 2 < x.end) || null;
    const sections = [];
    pool.forEach((m) => {
      const s = sceneOf(m); const title = s ? s.title : 'Part ' + (sections.length + 1); const last = sections[sections.length - 1];
      const clip = { mark: m.id, start: m.start, end: m.end, why: m.why, note: m.note || null, text: m.text };
      if (last && last.title === title) last.clips.push(clip); else sections.push({ id: 's' + (sections.length + 1), title, scene: s ? { start: s.start, end: s.end, kind: s.kind, tags: s.tags || [], onScreen: s.onScreen } : null, clips: [clip], notes: [], bridge: null });
    });
    sections.forEach((sec, n) => {
      const len = sec.clips.reduce((x, c) => x + (c.end - c.start), 0); const s = sec.scene;
      if (s && (s.tags || []).includes('Sets up a joke') && !sec.clips.some((c) => c.start <= s.start + 30)) sec.notes.push('The start of this scene sets up a joke, and none of it is in the pool. The payoff may not land without it.');
      if (len > 75) sec.notes.push('Runs ' + Math.round(len) + ' seconds. Worth tightening in the Cutter.');
      sec.clips.forEach((c) => { if (c.note) sec.notes.push('Your note: ' + c.note); });
      const prev = sections[n - 1];
      if (prev) {
        const gap = sec.clips[0].start - prev.clips[prev.clips.length - 1].end;
        if (gap > 240) sec.bridge = 'This jumps ' + Math.round(gap / 60) + ' minutes ahead, from "' + prev.title + '" to "' + sec.title + '". A line of voiceover or a title card would tell the viewer where they are now.';
      }
    });
    if (sc.length && !sections.some((x) => x.scene && x.scene.start <= sc[0].end + 600)) sections[0].notes.unshift('Nothing from the first ten minutes is in the pool. The viewer never sees how this started.');
    return { sections };
  }

  ipcMain.handle('storyboard:draft', (e, folder) => {
    const s = readSettings(); if (!s.user) return { ok: false, error: 'Choose who is editing in BiT Hub first.' };
    const r = draft(folder); if (r.error) return { ok: false, error: r.error };
    const old = readJson(board(folder)); if (old) { try { fs.copyFileSync(board(folder), board(folder).replace(/\.json$/, '.previous.json')); } catch (err) { /* keep going */ } }
    writeJson(board(folder), { formatVersion: 1, layer: 'storyboard', addedBy: 'story board', draftedBy: 'rules', created: new Date().toISOString(), editedBy: null, summary: null, sections: r.sections });
    return { ok: true };
  });
  ipcMain.handle('storyboard:load', (e, folder) => {
    const d = readJson(board(folder)); const mk = readJson(L(folder, 'marks.json'));
    let recs = []; try { recs = fs.readdirSync(path.join(dirOf(folder), 'source')).filter((f) => MEDIA.includes(path.extname(f).toLowerCase())); } catch (err) { recs = []; }
    const t = readJson(L(folder, 'transcript.json')); const file = t && t.source && recs.includes(path.basename(String(t.source))) ? path.basename(String(t.source)) : recs[0];
    const pool = ((mk && mk.marks) || []).filter((m) => m.decision === 'keep');
    const used = new Set(((d && d.sections) || []).flatMap((x) => x.clips.map((c) => c.mark)));
    return { ok: true, board: d, pool: pool.length, unused: pool.filter((m) => !used.has(m.id)).length, hasMarks: !!mk, mediaUrl: file ? pathToFileURL(path.join(dirOf(folder), 'source', file)).href : null, isVideo: file ? !['.wav', '.mp3', '.m4a', '.flac'].includes(path.extname(file).toLowerCase()) : false };
  });
  // A person moved, renamed or removed something.
  ipcMain.handle('storyboard:save', (e, { folder, sections }) => {
    const s = readSettings(); if (!s.user) return { ok: false, error: 'Choose who is editing in BiT Hub first.' };
    const d = readJson(board(folder)); if (!d) return { ok: false, error: 'There is no story board yet.' };
    d.sections = (sections || []).filter((x) => x && Array.isArray(x.clips) && x.clips.length); d.editedBy = s.user; d.editedAt = new Date().toISOString();
    writeJson(board(folder), d); return { ok: true };
  });
  // Hand the board to the Cutter and Assembler: the clips become the kept parts, in board order.
  ipcMain.handle('storyboard:send', (e, folder) => {
    const s = readSettings(); if (!s.user) return { ok: false, error: 'Choose who is editing in BiT Hub first.' };
    const d = readJson(board(folder)); if (!d || !(d.sections || []).length) return { ok: false, error: 'There is no story board yet.' };
    const planFile = path.join(dirOf(folder), 'plan.json'); const plan = readJson(planFile) || { formatVersion: 1, instructions: [] };
    const now = new Date().toISOString(); let n = 0; const made = [];
    d.sections.forEach((sec) => sec.clips.forEach((c) => { n++; made.push({ id: 'section-' + String(n).padStart(3, '0'), type: 'section', start: +(+c.start).toFixed(2), end: +(+c.end).toFixed(2), order: n, part: sec.title, added_by: 'story board', decided_by: s.user, at: now, reason: 'From the story board: ' + sec.title }); }));
    plan.instructions = (plan.instructions || []).filter((i) => i.type !== 'section').concat(made);
    writeJson(planFile, plan);
    return { ok: true, clips: n, seconds: made.reduce((x, c) => x + (c.end - c.start), 0) };
  });
};
