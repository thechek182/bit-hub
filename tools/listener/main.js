// Listener - main-process side. Runs the engine and reads its layer. One job: laughs, dead air, loud moments, swears.
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const { pathToFileURL } = require('url');

const TOOL_VERSION = '0.1.1';

exports.register = function ({ app, ipcMain, readSettings, writeSettings, readJson }) {
  // Listener borrows the private Python that Mumble sets up. It needs Mumble's transcript anyway.
  const engineHome = () => path.join(app.getPath('userData'), 'engines', 'mumble');
  const venvPython = () => (process.platform === 'win32' ? path.join(engineHome(), 'venv', 'Scripts', 'python.exe') : path.join(engineHome(), 'venv', 'bin', 'python'));
  const engineReady = () => !!readJson(path.join(engineHome(), 'ready.json')) && fs.existsSync(venvPython());
  const engineScript = () => path.join(__dirname, 'engine', 'listener_engine.py').replace('app.asar' + path.sep, 'app.asar.unpacked' + path.sep);
  const projectDir = (folder) => path.join(readSettings().projectsDir, path.basename(String(folder)));
  const layerFile = (folder) => path.join(projectDir(folder), 'layers', 'listener.json');
  const transcriptFile = (folder) => path.join(projectDir(folder), 'layers', 'transcript.json');
  const settingsFile = () => path.join(__dirname, 'settings.json');
  let running = null;

  ipcMain.handle('listener:status', () => ({ version: TOOL_VERSION, engineReady: engineReady(), busy: !!running, user: readSettings().user || null, lastProject: readSettings().currentProject || readSettings().listenerLastProject || null }));
  ipcMain.handle('listener:remember', (e, folder) => { const s = readSettings(); s.listenerLastProject = folder ? path.basename(String(folder)) : null; s.currentProject = s.listenerLastProject || s.currentProject || null; writeSettings(s); require('electron').BrowserWindow.getAllWindows().forEach((w) => { if (!w.isDestroyed()) w.webContents.send('project:changed', s.currentProject); }); return { ok: true }; });

  ipcMain.handle('listener:projects', () => {
    const dir = readSettings().projectsDir; const out = []; let names = [];
    try { names = fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name); } catch (e) { return out; }
    for (const n of names) {
      const meta = readJson(path.join(dir, n, 'project.json')); if (!meta || meta.hidden) continue;
      const t = readJson(transcriptFile(n));
      const media = t && t.source ? path.join(dir, n, 'source', path.basename(String(t.source))) : null;
      out.push({ folder: n, name: meta.name || n, hasTranscript: !!(t && Array.isArray(t.segments)), hasRecording: !!(media && fs.existsSync(media)), hasLayer: fs.existsSync(layerFile(n)) });
    }
    return out;
  });

  ipcMain.handle('listener:load', (e, folder) => {
    const layer = readJson(layerFile(folder)); if (!layer || layer.formatVersion !== 1) return { ok: false };
    const t = readJson(transcriptFile(folder));
    const media = path.join(projectDir(folder), 'source', path.basename(String(layer.source || '')));
    // If the transcript was corrected after Listener ran, the laughs and swears may be out of date.
    let stale = false;
    try { stale = !!t && fs.statSync(transcriptFile(folder)).mtimeMs > fs.statSync(layerFile(folder)).mtimeMs + 1000; } catch (err) { stale = false; }
    return { ok: true, layer, stale, mediaUrl: fs.existsSync(media) ? pathToFileURL(media).href : null, isVideo: !['.wav', '.mp3', '.m4a', '.flac'].includes(path.extname(media).toLowerCase()) };
  });

  ipcMain.handle('listener:run', async (e, folder) => {
    const s = readSettings(); if (!s.user) return { ok: false, error: 'Choose who is editing in BiT Hub first.' };
    if (running) return { ok: false, error: 'Listener is already working on a recording.' };
    if (!engineReady()) return { ok: false, error: 'Open Mumble once first. It sets up what Listener needs.' };
    const t = readJson(transcriptFile(folder));
    if (!t || !Array.isArray(t.segments)) return { ok: false, error: 'This project has no transcript yet. Run Mumble on it first.' };
    const media = path.join(projectDir(folder), 'source', path.basename(String(t.source || '')));
    if (!fs.existsSync(media)) return { ok: false, error: 'The recording is not in this project. Add it on the Projects screen in BiT Hub.' };
    const args = [engineScript(), 'scan', '--input', media, '--transcript', transcriptFile(folder), '--out', layerFile(folder), '--settings', settingsFile(), '--by', s.user];
    return await new Promise((resolve) => {
      let error = null, done = null, buf = '';
      let child;
      try { child = spawn(venvPython(), args, { windowsHide: true, env: Object.assign({}, process.env, { PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' }) }); }
      catch (err) { return resolve({ ok: false, error: 'Listener could not start: ' + err.message }); }
      running = child;
      const send = (m) => { if (!e.sender.isDestroyed()) e.sender.send('listener:progress', m); };
      child.stdout.on('data', (d) => {
        buf += String(d); let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!line) continue;
          let m; try { m = JSON.parse(line); } catch (err) { continue; }
          if (m.event === 'error') error = m.text; else if (m.event === 'done') done = m; else send(m);
        }
      });
      let errText = ''; child.stderr.on('data', (d) => { errText = (errText + String(d)).slice(-600); });
      child.on('error', (err) => { running = null; resolve({ ok: false, error: 'Listener could not start: ' + err.message }); });
      child.on('close', (code) => {
        const stopped = running !== child; running = null;
        if (done && code === 0) return resolve({ ok: true, counts: done.counts });
        resolve({ ok: false, cancelled: stopped, error: stopped ? 'Stopped.' : (error || ('Listener stopped unexpectedly. ' + errText.trim().split('\n').pop())) });
      });
    });
  });
  ipcMain.handle('listener:cancel', () => { if (running) { const c = running; running = null; try { c.kill(); } catch (err) { /* already gone */ } } return { ok: true }; });
};
