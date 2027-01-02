// Watcher - main-process side. Runs the engine and reads its layer. One job: look at the picture.
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const { pathToFileURL } = require('url');

const TOOL_VERSION = '0.3.0';

exports.register = function ({ app, ipcMain, shell, readSettings, writeSettings, readJson }) {
  // Watcher borrows the private Python that Mumble sets up.
  const engineHome = () => path.join(app.getPath('userData'), 'engines', 'mumble');
  const venvPython = () => (process.platform === 'win32' ? path.join(engineHome(), 'venv', 'Scripts', 'python.exe') : path.join(engineHome(), 'venv', 'bin', 'python'));
  const engineReady = () => !!readJson(path.join(engineHome(), 'ready.json')) && fs.existsSync(venvPython());
  const engineScript = () => path.join(__dirname, 'engine', 'watcher_engine.py').replace('app.asar' + path.sep, 'app.asar.unpacked' + path.sep);
  const projectDir = (folder) => path.join(readSettings().projectsDir, path.basename(String(folder)));
  const layerFile = (folder) => path.join(projectDir(folder), 'layers', 'watcher.json');
  const transcriptFile = (folder) => path.join(projectDir(folder), 'layers', 'transcript.json');
  const stillsDir = (folder) => path.join(projectDir(folder), 'layers', '.cache', 'watcher');
  const listenerFile = (folder) => path.join(projectDir(folder), 'layers', 'listener.json');
  const MEDIA = ['.mp4', '.mkv', '.mov', '.webm', '.m4v'];
  const recordingOf = (folder) => { let r = []; try { r = fs.readdirSync(path.join(projectDir(folder), 'source')).filter((f) => MEDIA.includes(path.extname(f).toLowerCase())); } catch (e) { r = []; } const t = readJson(transcriptFile(folder)); const want = t && t.source ? path.basename(String(t.source)) : null; return r.includes(want) ? want : (r[0] || null); };
  let running = null;

  ipcMain.handle('watcher:status', () => ({ version: TOOL_VERSION, engineReady: engineReady(), busy: !!running, user: readSettings().user || null, lastProject: readSettings().currentProject || readSettings().watcherLastProject || null }));
  ipcMain.handle('watcher:remember', (e, folder) => { const s = readSettings(); s.watcherLastProject = folder ? path.basename(String(folder)) : null; s.currentProject = s.watcherLastProject || s.currentProject || null; writeSettings(s); require('electron').BrowserWindow.getAllWindows().forEach((w) => { if (!w.isDestroyed()) w.webContents.send('project:changed', s.currentProject); }); return { ok: true }; });

  ipcMain.handle('watcher:projects', () => {
    const dir = readSettings().projectsDir; const out = []; let names = [];
    try { names = fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name); } catch (e) { return out; }
    for (const n of names) {
      const meta = readJson(path.join(dir, n, 'project.json')); if (!meta || meta.hidden) continue;
      out.push({ folder: n, name: meta.name || n, hasRecording: !!recordingOf(n), hasListener: fs.existsSync(listenerFile(n)), hasLayer: fs.existsSync(layerFile(n)) });
    }
    return out;
  });

  ipcMain.handle('watcher:load', (e, folder) => {
    const layer = readJson(layerFile(folder)); if (!layer || layer.formatVersion !== 1) return { ok: false };
    const media = path.join(projectDir(folder), 'source', path.basename(String(layer.source || '')));
    const t = readJson(transcriptFile(folder));
    let stale = false;   // Listener ran again after Watcher: the quiet stretches may have moved
    try { stale = fs.statSync(listenerFile(folder)).mtimeMs > fs.statSync(layerFile(folder)).mtimeMs + 1000; } catch (err) { stale = false; }
    const sc = readJson(path.join(projectDir(folder), 'layers', 'scenes.json'));
    const haveStills = fs.existsSync(stillsDir(folder)) && layer.stills.length > 0 && fs.existsSync(path.join(stillsDir(folder), layer.stills[0].file));
    return { ok: true, layer, stale, haveStills, scenes: sc && Array.isArray(sc.scenes) ? sc.scenes : [], stillsUrl: pathToFileURL(stillsDir(folder)).href + '/', mediaUrl: fs.existsSync(media) ? pathToFileURL(media).href : null,
      lines: t && Array.isArray(t.segments) ? t.segments.filter((s) => s.kind === 'speech').map((s) => ({ start: s.start, end: s.end, speaker: s.speaker, text: s.text })) : [] };
  });
  ipcMain.handle('watcher:showStills', (e, folder) => { if (fs.existsSync(stillsDir(folder))) shell.openPath(stillsDir(folder)); return { ok: true }; });

  ipcMain.handle('watcher:run', async (e, folder) => {
    const s = readSettings(); if (!s.user) return { ok: false, error: 'Choose who is editing in BiT Hub first.' };
    if (running) return { ok: false, error: 'Watcher is already working on a recording.' };
    if (!engineReady()) return { ok: false, error: 'Open Mumble once first. It sets up what Watcher needs.' };
    const rec = recordingOf(folder);
    if (!rec) return { ok: false, error: 'This project has no video recording. Add it on the Projects screen in BiT Hub.' };
    const media = path.join(projectDir(folder), 'source', rec);
    const args = [engineScript(), 'scan', '--input', media, '--out', layerFile(folder), '--stills', stillsDir(folder), '--by', s.user];
    if (fs.existsSync(listenerFile(folder))) args.push('--listener', listenerFile(folder));
    if (fs.existsSync(transcriptFile(folder))) args.push('--transcript', transcriptFile(folder));
    fs.mkdirSync(path.join(projectDir(folder), 'layers'), { recursive: true });
    return await new Promise((resolve) => {
      let error = null, done = null, buf = '';
      let child;
      try { child = spawn(venvPython(), args, { windowsHide: true, env: Object.assign({}, process.env, { PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' }) }); }
      catch (err) { return resolve({ ok: false, error: 'Watcher could not start: ' + err.message }); }
      running = child;
      const send = (m) => { if (!e.sender.isDestroyed()) e.sender.send('watcher:progress', m); };
      child.stdout.on('data', (d) => {
        buf += String(d); let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!line) continue;
          let m; try { m = JSON.parse(line); } catch (err) { continue; }
          if (m.event === 'error') error = m.text; else if (m.event === 'done') done = m; else send(m);
        }
      });
      let errText = ''; child.stderr.on('data', (d) => { errText = (errText + String(d)).slice(-600); });
      child.on('error', (err) => { running = null; resolve({ ok: false, error: 'Watcher could not start: ' + err.message }); });
      child.on('close', (code) => {
        const stopped = running !== child; running = null;
        if (done && code === 0) return resolve({ ok: true, stills: done.stills });
        resolve({ ok: false, cancelled: stopped, error: stopped ? 'Stopped.' : (error || ('Watcher stopped unexpectedly. ' + errText.trim().split('\n').pop())) });
      });
    });
  });
  // Closer looks: Claude (or a person) lists moments in layers/look-requests.json. This takes the stills.
  ipcMain.handle('watcher:look', async (e, folder) => {
    if (running) return { ok: false, error: 'Watcher is already working on a recording.' };
    if (!engineReady()) return { ok: false, error: 'Open Mumble once first. It sets up what Watcher needs.' };
    const file = path.join(projectDir(folder), 'layers', 'look-requests.json'); const d = readJson(file);
    const todo = ((d && d.requests) || []).filter((r) => !r.done); if (!todo.length) return { ok: true, stills: 0 };
    const rec = recordingOf(folder); if (!rec) return { ok: false, error: 'This project has no video recording.' };
    let times = [];
    todo.forEach((r) => {
      (Array.isArray(r.at) ? r.at : (r.at != null ? [r.at] : [])).forEach((x) => times.push(Number(x)));
      if (r.from != null && r.to != null) { const step = Math.max(0.5, Number(r.every) || 5); for (let x = Number(r.from); x <= Number(r.to) && times.length < 400; x += step) times.push(x); }
    });
    times = [...new Set(times.filter((x) => Number.isFinite(x) && x >= 0).map((x) => Math.round(x * 10) / 10))].sort((a, b) => a - b).slice(0, 300);
    if (!times.length) return { ok: false, error: 'The closer-look list has no usable times in it.' };
    const args = [engineScript(), 'look', '--input', path.join(projectDir(folder), 'source', rec), '--stills', stillsDir(folder), '--times', times.join(','), '--out', layerFile(folder)];
    return await new Promise((resolve) => {
      let out = ''; let errText = ''; let child;
      try { child = spawn(venvPython(), args, { windowsHide: true, env: Object.assign({}, process.env, { PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' }) }); } catch (err) { return resolve({ ok: false, error: 'Watcher could not start: ' + err.message }); }
      running = child;
      child.stdout.on('data', (x) => { out += String(x); }); child.stderr.on('data', (x) => { errText = (errText + String(x)).slice(-400); });
      child.on('error', (err) => { running = null; resolve({ ok: false, error: 'Watcher could not start: ' + err.message }); });
      child.on('close', (code) => {
        running = null;
        if (code !== 0 || !/"event": "done"/.test(out)) return resolve({ ok: false, error: 'The closer looks did not finish. ' + errText.trim().split('\n').pop() });
        const now = new Date().toISOString(); d.requests.forEach((r) => { if (!r.done) { r.done = true; r.doneAt = now; } });
        try { fs.writeFileSync(file, JSON.stringify(d, null, 1)); } catch (err) { /* leave as is */ }
        resolve({ ok: true, stills: times.length });
      });
    });
  });
  // The motion pass: how much the picture changes, five times a second, for the whole recording. Story Board cuts on it.
  ipcMain.handle('watcher:motion', async (e, folder) => {
    if (running) return { ok: false, error: 'Watcher is already working on a recording.' };
    if (!engineReady()) return { ok: false, error: 'Open Mumble once first. It sets up what Watcher needs.' };
    const rec = recordingOf(folder); if (!rec) return { ok: false, error: 'This project has no video recording.' };
    const script = path.join(__dirname, 'engine', 'motion_engine.py').replace('app.asar' + path.sep, 'app.asar.unpacked' + path.sep);
    const args = [script, 'run', '--input', path.join(projectDir(folder), 'source', rec), '--out', path.join(projectDir(folder), 'layers', 'motion.json')];
    return await new Promise((resolve) => {
      let buf = '', errText = '', done = null, error = null; let child;
      try { child = spawn(venvPython(), args, { windowsHide: true, env: Object.assign({}, process.env, { PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' }) }); } catch (err) { return resolve({ ok: false, error: 'Watcher could not start: ' + err.message }); }
      running = child;
      child.stdout.on('data', (x) => { buf += String(x); let i; while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!line) continue; let m; try { m = JSON.parse(line); } catch (err) { continue; } if (m.event === 'done') done = m; else if (m.event === 'error') error = m.text; else if (!e.sender.isDestroyed()) e.sender.send('watcher:motionProgress', m); } });
      child.stderr.on('data', (x) => { errText = (errText + String(x)).slice(-400); });
      child.on('error', (err) => { running = null; resolve({ ok: false, error: 'Watcher could not start: ' + err.message }); });
      child.on('close', (code) => { running = null; resolve(done && code === 0 ? { ok: true, seconds: done.upto, took: done.took } : { ok: false, error: error || ('Measuring the picture did not finish. ' + errText.trim().split('\n').pop()) }); });
    });
  });
  ipcMain.handle('watcher:cancel', () => { if (running) { const c = running; running = null; try { c.kill(); } catch (err) { /* already gone */ } } return { ok: true }; });
};
