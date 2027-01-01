// Assembler - main-process side. One job: turn the kept parts in the edit plan into one finished video file.
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const { pathToFileURL } = require('url');

const TOOL_VERSION = '0.4.0';
const MEDIA = ['.mp4', '.mkv', '.mov', '.webm', '.m4v'];

exports.register = function ({ app, ipcMain, shell, readSettings, writeSettings, readJson }) {
  // Borrows the private Python that Mumble sets up.
  const engineHome = () => path.join(app.getPath('userData'), 'engines', 'mumble');
  const venvPython = () => (process.platform === 'win32' ? path.join(engineHome(), 'venv', 'Scripts', 'python.exe') : path.join(engineHome(), 'venv', 'bin', 'python'));
  const engineReady = () => !!readJson(path.join(engineHome(), 'ready.json')) && fs.existsSync(venvPython());
  const engineScript = () => path.join(__dirname, 'engine', 'assembler_engine.py').replace('app.asar' + path.sep, 'app.asar.unpacked' + path.sep);
  const projectDir = (folder) => path.join(readSettings().projectsDir, path.basename(String(folder)));
  const rendersDir = (folder) => path.join(projectDir(folder), 'renders');
  const sectionsOf = (folder) => { const l = ((readJson(path.join(projectDir(folder), 'plan.json')) || {}).instructions || []).filter((i) => i.type === 'section'); const ordered = l.length && l.every((i) => i.order != null); return l.sort((a, b) => (ordered ? a.order - b.order : a.start - b.start)); };
  function recordingOf(folder) {
    let recs = []; try { recs = fs.readdirSync(path.join(projectDir(folder), 'source')).filter((f) => MEDIA.includes(path.extname(f).toLowerCase())); } catch (e) { recs = []; }
    const t = readJson(path.join(projectDir(folder), 'layers', 'transcript.json'));
    const want = t && t.source ? path.basename(String(t.source)) : null;
    return recs.includes(want) ? want : (recs[0] || null);
  }
  const rendersOf = (folder) => {
    try { return fs.readdirSync(rendersDir(folder)).filter((f) => /\.mp4$/i.test(f) && !/\.part\.mp4$/i.test(f)).map((f) => { const st = fs.statSync(path.join(rendersDir(folder), f)); return { name: f, bytes: st.size, at: st.mtimeMs, url: pathToFileURL(path.join(rendersDir(folder), f)).href }; }).sort((a, b) => b.at - a.at); }
    catch (e) { return []; }
  };
  let running = null;

  ipcMain.handle('assembler:status', () => ({ version: TOOL_VERSION, engineReady: engineReady(), busy: !!running, user: readSettings().user || null, lastProject: readSettings().currentProject || readSettings().assemblerLastProject || null }));
  ipcMain.handle('assembler:remember', (e, folder) => { const s = readSettings(); s.assemblerLastProject = folder ? path.basename(String(folder)) : null; s.currentProject = s.assemblerLastProject || s.currentProject || null; writeSettings(s); require('electron').BrowserWindow.getAllWindows().forEach((w) => { if (!w.isDestroyed()) w.webContents.send('project:changed', s.currentProject); }); return { ok: true }; });
  ipcMain.handle('assembler:projects', () => {
    const dir = readSettings().projectsDir; const out = []; let names = [];
    try { names = fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name); } catch (e) { return out; }
    for (const n of names) { const meta = readJson(path.join(dir, n, 'project.json')); if (!meta || meta.hidden) continue; out.push({ folder: n, name: meta.name || n, parts: sectionsOf(n).length }); }
    return out;
  });
  ipcMain.handle('assembler:load', (e, folder) => {
    const parts = sectionsOf(folder).map((i) => ({ start: i.start, end: i.end }));
    const added = ((readJson(path.join(readSettings().projectsDir, path.basename(String(folder)), 'plan.json')) || {}).instructions || []).filter((i) => i.type === 'insert').map((i) => ({ part: i.part, file: path.basename(String(i.file)) }));
    return { ok: true, parts, added, seconds: parts.reduce((n, x) => n + (x.end - x.start), 0), recording: recordingOf(folder), renders: rendersOf(folder), engineReady: engineReady() };
  });
  ipcMain.handle('assembler:showRender', (e, { folder, name }) => { const f = path.join(rendersDir(folder), path.basename(String(name))); if (fs.existsSync(f)) shell.showItemInFolder(f); return { ok: true }; });

  ipcMain.handle('assembler:run', async (e, folder) => {
    const s = readSettings(); if (!s.user) return { ok: false, error: 'Choose who is editing in BiT Hub first.' };
    if (running) return { ok: false, error: 'Assembler is already making a video.' };
    if (!engineReady()) return { ok: false, error: 'Open Mumble once first. It sets up what Assembler needs.' };
    const rec = recordingOf(folder); if (!rec) return { ok: false, error: 'This project has no video recording. Add it on the Projects screen in BiT Hub.' };
    const parts = sectionsOf(folder); if (!parts.length) return { ok: false, error: 'Nothing is marked to keep yet. Mark the parts in the Cutter first.' };
    const meta = readJson(path.join(projectDir(folder), 'project.json')) || {};
    const base = String(meta.name || folder).replace(/[<>:"/\\|?*\x00-\x1f]/g, '').trim() || 'cut';
    fs.mkdirSync(rendersDir(folder), { recursive: true });
    let n = 1; while (fs.existsSync(path.join(rendersDir(folder), base + ' - cut ' + String(n).padStart(2, '0') + '.mp4'))) n++;
    const name = base + ' - cut ' + String(n).padStart(2, '0') + '.mp4'; const out = path.join(rendersDir(folder), name);
    const need = parts.reduce((x, p) => x + (p.end - p.start), 0) * 2.5 * 1048576;   // generous guess: 2.5 MB a second
    try { const free = fs.statfsSync(rendersDir(folder)); if (free.bavail * free.bsize < need + 500 * 1048576) return { ok: false, error: 'There is not enough free space on this drive to make the video.' }; } catch (err) { /* cannot tell: try anyway */ }
    const args = [engineScript(), 'render', '--input', path.join(projectDir(folder), 'source', rec), '--plan', path.join(projectDir(folder), 'plan.json'), '--out', out];
    // Mumble recorded which sound track each of you is on. With that, Assembler makes its own mix: voices at full, the game held under them.
    const tr = readJson(path.join(projectDir(folder), 'layers', 'transcript.json')); const voices = [...new Set(((tr && tr.segments) || []).map((x) => x.track).filter((x) => Number.isInteger(x) && x > 0))].sort();
    if (voices.length) { const top = Math.max(...voices); const game = []; for (let k = 1; k <= top + 1; k++) if (!voices.includes(k)) game.push(k); args.push('--voices', voices.join(','), '--game', game.join(',')); }
    return await new Promise((resolve) => {
      let error = null, done = null, buf = '', errText = ''; let child;
      try { child = spawn(venvPython(), args, { windowsHide: true, env: Object.assign({}, process.env, { PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' }) }); }
      catch (err) { return resolve({ ok: false, error: 'Assembler could not start: ' + err.message }); }
      running = child;
      const send = (m) => { if (!e.sender.isDestroyed()) e.sender.send('assembler:progress', m); };
      child.stdout.on('data', (d) => {
        buf += String(d); let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!line) continue;
          let m; try { m = JSON.parse(line); } catch (err) { continue; }
          if (m.event === 'error') error = m.text; else if (m.event === 'done') done = m; else send(m);
        }
      });
      child.stderr.on('data', (d) => { errText = (errText + String(d)).slice(-600); });
      child.on('error', (err) => { running = null; resolve({ ok: false, error: 'Assembler could not start: ' + err.message }); });
      child.on('close', (code) => {
        const stopped = running !== child; running = null;
        try { fs.unlinkSync(out + '.part.mp4'); } catch (err) { /* finished cleanly or never started */ }
        if (done && code === 0) return resolve({ ok: true, name, seconds: done.seconds, took: done.took, encoder: done.encoder });
        resolve({ ok: false, cancelled: stopped, error: stopped ? 'Stopped. Nothing was saved.' : (error || ('Assembler stopped unexpectedly. ' + errText.trim().split('\n').pop())) });
      });
    });
  });
  ipcMain.handle('assembler:cancel', () => { if (running) { const c = running; running = null; try { c.kill(); } catch (err) { /* already gone */ } } return { ok: true }; });
};
