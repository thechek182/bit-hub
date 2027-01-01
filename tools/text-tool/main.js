// Text Tool - main-process side. One job: make a card (words on screen, in one of our styles) as a short video file.
// The window draws every frame. This side saves them, has the engine join them into a video, and puts the file where it belongs.
const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawn } = require('child_process');
const { pathToFileURL } = require('url');

const TOOL_VERSION = '0.2.0';

exports.register = function ({ app, ipcMain, shell, readSettings, writeSettings, readJson }) {
  const engineHome = () => path.join(app.getPath('userData'), 'engines', 'mumble');     // borrows the private Python that Mumble sets up
  const venvPython = () => (process.platform === 'win32' ? path.join(engineHome(), 'venv', 'Scripts', 'python.exe') : path.join(engineHome(), 'venv', 'bin', 'python'));
  const engineReady = () => !!readJson(path.join(engineHome(), 'ready.json')) && fs.existsSync(venvPython());
  const engineScript = () => path.join(__dirname, 'engine', 'text_engine.py').replace('app.asar' + path.sep, 'app.asar.unpacked' + path.sep);
  const dirOf = (folder) => path.join(readSettings().projectsDir, path.basename(String(folder)));
  const boardFile = (folder) => path.join(dirOf(folder), 'layers', 'storyboard.json');
  const writeJson = (file, data) => { fs.mkdirSync(path.dirname(file), { recursive: true }); const t = file + '.part'; fs.writeFileSync(t, JSON.stringify(data, null, 1)); fs.renameSync(t, file); };
  const cardsOf = (folder) => { try { return fs.readdirSync(path.join(dirOf(folder), 'assets')).filter((f) => /^card-.*\.mp4$/i.test(f)).map((f) => { const full = path.join(dirOf(folder), 'assets', f); return { name: f, at: fs.statSync(full).mtimeMs, url: pathToFileURL(full).href }; }).sort((a, b) => b.at - a.at); } catch (e) { return []; } };

  ipcMain.handle('text:status', () => ({ version: TOOL_VERSION, user: readSettings().user || null, lastProject: readSettings().currentProject || null, engineReady: engineReady() }));
  ipcMain.handle('text:remember', (e, folder) => { const s = readSettings(); s.currentProject = folder ? path.basename(String(folder)) : s.currentProject || null; writeSettings(s); require('electron').BrowserWindow.getAllWindows().forEach((w) => { if (!w.isDestroyed()) w.webContents.send('project:changed', s.currentProject); }); return { ok: true }; });
  ipcMain.handle('text:projects', () => {
    const dir = readSettings().projectsDir; const out = []; let names = [];
    try { names = fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name); } catch (e) { return out; }
    for (const n of names) { const meta = readJson(path.join(dir, n, 'project.json')); if (meta && !meta.hidden) out.push({ folder: n, name: meta.name || n }); }
    return out;
  });
  // What the card could be for: the scenes on this project's board that still have to be made, with the words already written for them.
  ipcMain.handle('text:load', (e, folder) => {
    const d = readJson(boardFile(folder)); const secs = (d && d.formatVersion === 2 && d.sections) || [];
    const wants = secs.map((s, n) => ({ id: s.id, n: n + 1, title: s.title, purpose: s.purpose || '', made: s.from == null, standard: s.standard || null, hasFile: !!s.asset })).filter((s) => s.made && !s.standard);
    return { ok: true, wants, sections: secs.map((s, n) => ({ id: s.id, n: n + 1, title: s.title })), cards: cardsOf(folder), engineReady: engineReady() };
  });
  ipcMain.handle('text:show', (e, { folder, name }) => { shell.showItemInFolder(path.join(dirOf(folder), 'assets', path.basename(String(name)))); return { ok: true }; });

  let job = null;
  ipcMain.handle('text:begin', (e, { folder }) => {
    const s = readSettings(); if (!s.user) return { ok: false, error: 'Choose who is editing in BiT Hub first.' };
    if (!fs.existsSync(path.join(dirOf(folder), 'project.json'))) return { ok: false, error: 'That project could not be found.' };
    if (!engineReady()) return { ok: false, error: 'Text Tool uses the engine that Mumble sets up. Open Mumble once on this PC and let it finish setting up, then come back.' };
    if (job) { try { fs.rmSync(job.dir, { recursive: true, force: true }); } catch (err) { /* old leftovers */ } }
    job = { dir: fs.mkdtempSync(path.join(os.tmpdir(), 'bithub-card-')), n: 0, folder };
    return { ok: true };
  });
  ipcMain.handle('text:frame', (e, { jpeg }) => { if (!job) return { ok: false }; fs.writeFileSync(path.join(job.dir, 'f' + String(job.n++).padStart(5, '0') + '.jpg'), Buffer.from(jpeg)); return { ok: true }; });
  ipcMain.handle('text:finish', async (e, { fps, words, sectionId, afterId }) => {
    if (!job) return { ok: false, error: 'Nothing was being made.' };
    const mine = job; job = null; const folder = mine.folder;
    const slug = String(words || 'card').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'card';
    const dir = path.join(dirOf(folder), 'assets'); fs.mkdirSync(dir, { recursive: true });
    let name = 'card-' + slug + '.mp4'; for (let k = 2; fs.existsSync(path.join(dir, name)); k++) name = 'card-' + slug + '-' + k + '.mp4';
    const out = path.join(dir, name);
    const r = await new Promise((resolve) => {
      let done = null, error = null, buf = '', errText = ''; let child;
      try { child = spawn(venvPython(), [engineScript(), 'make', '--frames', mine.dir, '--fps', String(fps || 30), '--out', out], { windowsHide: true, env: Object.assign({}, process.env, { PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' }) }); }
      catch (err) { return resolve({ ok: false, error: 'Text Tool could not start: ' + err.message }); }
      child.stdout.on('data', (d) => { buf += String(d); let i; while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!line) continue; let m; try { m = JSON.parse(line); } catch (err) { continue; } if (m.event === 'error') error = m.text; else if (m.event === 'done') done = m; } });
      child.stderr.on('data', (d) => { errText = (errText + String(d)).slice(-600); });
      child.on('error', (err) => resolve({ ok: false, error: 'Text Tool could not start: ' + err.message }));
      child.on('close', (code) => resolve(done && code === 0 ? { ok: true, seconds: done.seconds } : { ok: false, error: error || ('The card could not be made. ' + errText.trim().split('\n').pop()) }));
    });
    try { fs.rmSync(mine.dir, { recursive: true, force: true }); } catch (err) { /* temp files; Windows clears them later */ }
    if (!r.ok) { try { fs.unlinkSync(out + '.part.mp4'); } catch (err) { /* nothing left */ } return r; }
    let placed = null;
    if (sectionId) { const d = readJson(boardFile(folder)); const sec = d && (d.sections || []).find((x) => x.id === sectionId); if (sec && sec.from == null) { sec.asset = 'assets/' + name; d.editedBy = readSettings().user; d.editedAt = new Date().toISOString(); writeJson(boardFile(folder), d); placed = sec.title; } }
    if (afterId) { const d = readJson(boardFile(folder)); const at = d ? (d.sections || []).findIndex((x) => x.id === afterId) : -1; if (at >= 0) { const title = 'Card: ' + String(words || '').replace(/\s+/g, ' ').trim().slice(0, 40); d.sections.splice(at + 1, 0, { id: 'card' + Date.now(), title, purpose: 'A card made in Text Tool: "' + String(words || '').trim() + '"', from: null, to: null, target: null, notes: [], removed: [], extra: [], asset: 'assets/' + name }); d.editedBy = readSettings().user; d.editedAt = new Date().toISOString(); writeJson(boardFile(folder), d); placed = title; } }
    return { ok: true, name, seconds: r.seconds, placed, cards: cardsOf(folder) };
  });
};
