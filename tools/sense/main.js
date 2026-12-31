// BiT Sense - main-process side. The conductor: it runs no engine of its own. It reports what Mumble, Listener and Watcher
// have done for a project, so its screen can run them in the right order.
const path = require('path');
const fs = require('fs');

const TOOL_VERSION = '0.1.0';
const MEDIA = ['.mp4', '.mkv', '.mov', '.webm', '.m4v'];

exports.register = function ({ ipcMain, readSettings, writeSettings, readJson }) {
  const dirOf = (folder) => path.join(readSettings().projectsDir, path.basename(String(folder)));
  const when = (f) => { try { return fs.statSync(f).mtimeMs; } catch (e) { return 0; } };
  ipcMain.handle('sense:status', () => ({ version: TOOL_VERSION, user: readSettings().user || null, lastProject: readSettings().senseLastProject || null }));
  ipcMain.handle('sense:remember', (e, folder) => { const s = readSettings(); s.senseLastProject = folder ? path.basename(String(folder)) : null; writeSettings(s); return { ok: true }; });
  ipcMain.handle('sense:projects', () => {
    const dir = readSettings().projectsDir; const out = []; let names = [];
    try { names = fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name); } catch (e) { return out; }
    for (const n of names) { const meta = readJson(path.join(dir, n, 'project.json')); if (meta) out.push({ folder: n, name: meta.name || n }); }
    return out;
  });
  ipcMain.handle('sense:state', (e, folder) => {
    const L = path.join(dirOf(folder), 'layers');
    let recs = []; try { recs = fs.readdirSync(path.join(dirOf(folder), 'source')).filter((f) => MEDIA.includes(path.extname(f).toLowerCase())); } catch (err) { recs = []; }
    const t = readJson(path.join(L, 'transcript.json')), li = readJson(path.join(L, 'listener.json')), w = readJson(path.join(L, 'watcher.json'));
    const words = readJson(path.join(L, 'screen-words.json')), scenes = readJson(path.join(L, 'scenes.json'));
    const speech = t && Array.isArray(t.segments) ? t.segments.filter((s) => s.kind === 'speech') : [];
    return {
      ok: true, recording: recs[0] || null,
      transcript: t ? { at: when(path.join(L, 'transcript.json')), lines: speech.length, words: speech.reduce((n, s) => n + s.words.length, 0), checked: speech.filter((s) => s.checked).length } : null,
      listener: li ? { at: when(path.join(L, 'listener.json')), counts: (li.summary || {}).counts || {} } : null,
      watcher: w ? { at: when(path.join(L, 'watcher.json')), stills: (w.summary || {}).stills || 0, quiet: (w.quiet || []).length, sawListener: (w.quiet || []).length > 0 || (w.stills || []).some((s) => s.why.includes('laugh') || s.why.includes('loud')) } : null,
      screenWords: words ? { at: when(path.join(L, 'screen-words.json')), count: (words.words || []).length, by: words.addedBy || null, sample: (words.words || []).slice(0, 8).map((x) => x.text) } : null,
      scenes: scenes ? { at: when(path.join(L, 'scenes.json')), count: (scenes.scenes || []).length, by: scenes.addedBy || null } : null
    };
  });
};
