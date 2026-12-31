// BiT Hub - app shell (main process)
const { app, BrowserWindow, ipcMain, shell, dialog, safeStorage } = require('electron');
const path = require('path');
const fs = require('fs');

const PEOPLE = ['trevor', 'brandon', 'amanda'];
const SHOT = process.argv.find(a => a.startsWith('--screenshot='));

function settingsPath() { return path.join(app.getPath('userData'), 'settings.json'); }
function readSettings() {
  let s = {};
  try { s = JSON.parse(fs.readFileSync(settingsPath(), 'utf8')); } catch (e) { s = {}; }
  if (!s.projectsDir) s.projectsDir = path.join(app.getPath('videos'), 'BiT Hub');
  if (!PEOPLE.includes(s.user)) s.user = null;
  return s;
}
function writeSettings(s) {
  fs.mkdirSync(path.dirname(settingsPath()), { recursive: true });
  fs.writeFileSync(settingsPath(), JSON.stringify(s, null, 2));
}
function readJson(file) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return null; } }
function cleanName(name) {
  return String(name || '').replace(/[<>:"/\\|?*\x00-\x1f]/g, '').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '').slice(0, 80);
}

const MEDIA = ['.mp4', '.mkv', '.mov', '.webm', '.m4v', '.wav', '.mp3', '.m4a', '.flac'];
function listProjects() {
  const dir = readSettings().projectsDir;
  let names = [];
  try { names = fs.readdirSync(dir, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name); } catch (e) { return []; }
  const out = [];
  for (const n of names) {
    const meta = readJson(path.join(dir, n, 'project.json'));
    if (!meta) continue; // not a BiT Hub project
    const plan = readJson(path.join(dir, n, 'plan.json'));
    let recordings = [];
    try { recordings = fs.readdirSync(path.join(dir, n, 'source')).filter((f) => MEDIA.includes(path.extname(f).toLowerCase())); } catch (e) { recordings = []; }
    out.push({
      folder: n,
      name: meta.name || n,
      owner: meta.owner || null,
      recordings,
      created: meta.created || null,
      instructions: plan && Array.isArray(plan.instructions) ? plan.instructions.length : 0
    });
  }
  out.sort((a, b) => String(b.created).localeCompare(String(a.created)));
  return out;
}

function createProject(rawName) {
  const s = readSettings();
  if (!s.user) return { ok: false, error: 'Choose who is editing first.' };
  const name = cleanName(rawName);
  if (!name) return { ok: false, error: 'Give the project a name.' };
  const dir = path.join(s.projectsDir, name);
  if (fs.existsSync(dir)) return { ok: false, error: 'A project with that name already exists.' };
  for (const sub of ['source', 'layers', 'renders']) fs.mkdirSync(path.join(dir, sub), { recursive: true });
  const now = new Date().toISOString();
  fs.writeFileSync(path.join(dir, 'project.json'), JSON.stringify({
    formatVersion: 1, name, owner: s.user, created: now, hubVersion: app.getVersion(), recording: null
  }, null, 2));
  fs.writeFileSync(path.join(dir, 'plan.json'), JSON.stringify({ formatVersion: 1, instructions: [] }, null, 2));
  fs.writeFileSync(path.join(dir, 'decisions.json'), JSON.stringify({ formatVersion: 1, decisions: [] }, null, 2));
  return { ok: true, folder: name };
}

ipcMain.handle('hub:info', () => {
  const s = readSettings();
  return { version: app.getVersion(), projectsDir: s.projectsDir, user: s.user, people: PEOPLE, dev: !app.isPackaged };
});
ipcMain.handle('hub:setUser', async (e, user) => {
  if (!PEOPLE.includes(user)) return { ok: false };
  const s = readSettings();
  if (s.user && s.user !== user) {
    const cap = (n) => n.charAt(0).toUpperCase() + n.slice(1);
    const r = await dialog.showMessageBox(BrowserWindow.fromWebContents(e.sender), {
      type: 'question', buttons: ['Keep ' + cap(s.user), 'Switch to ' + cap(user)], defaultId: 0, cancelId: 0,
      title: 'Change who is editing', message: 'This PC is set to ' + cap(s.user) + '.',
      detail: 'Everything saved from now on would be tagged as ' + cap(user) + '. Switch?'
    });
    if (r.response !== 1) return { ok: false };
  }
  s.user = user; writeSettings(s); return { ok: true };
});
function newer(a, b) { // is version a newer than b
  const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); }
  return false;
}
// Updates. Installed copy: checks Cloudflare, downloads in the background, installs on restart.
// Development copy (run from the folder): a new version is whatever is now in the folder.
const upd = { available: null, state: 'idle', error: null };
let autoUpdater = null;
if (app.isPackaged) {
  autoUpdater = require('electron-updater').autoUpdater;
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on('update-available', (i) => { upd.available = i.version; upd.state = 'downloading'; upd.error = null; });
  autoUpdater.on('update-not-available', () => { upd.state = 'idle'; upd.error = null; });
  autoUpdater.on('update-downloaded', (i) => { upd.available = i.version; upd.state = 'ready'; });
  autoUpdater.on('error', (e) => { upd.state = 'idle'; upd.error = String(e && e.message ? e.message : e).split('\n')[0]; });
}
ipcMain.handle('hub:checkUpdate', async (e, fresh) => {
  const current = app.getVersion();
  if (!autoUpdater) {
    const onDisk = readJson(path.join(__dirname, 'package.json'));
    const available = onDisk && onDisk.version ? onDisk.version : current;
    const isNewer = newer(available, current);
    return { current, available, newer: isNewer, state: isNewer ? 'ready' : 'idle', error: null };
  }
  if (fresh && upd.state === 'idle') { try { await autoUpdater.checkForUpdates(); } catch (err) { /* reported through the error event */ } }
  const available = upd.available || current;
  return { current, available, newer: newer(available, current), state: upd.state, error: upd.error };
});
// Publish button. Only exists in the development copy (run from the folder), never in an installed copy.
let publishing = false;
async function publishedVersion() {
  try {
    const url = readJson(path.join(__dirname, 'package.json')).build.publish[0].url.replace(/\/$/, '');
    const res = await fetch(url + '/latest.yml', { cache: 'no-store' });
    if (!res.ok) return null;
    const m = (await res.text()).match(/^version:\s*(\S+)/m);
    return m ? m[1] : null;
  } catch (e) { return null; }
}
ipcMain.handle('hub:published', async () => (app.isPackaged ? null : { published: await publishedVersion(), onDisk: (readJson(path.join(__dirname, 'package.json')) || {}).version, busy: publishing }));
ipcMain.handle('hub:publish', async (e) => {
  if (app.isPackaged) return { ok: false, error: 'Only the development copy can publish.' };
  if (publishing) return { ok: false, error: 'Already publishing.' };
  const onDisk = (readJson(path.join(__dirname, 'package.json')) || {}).version;
  const out = await publishedVersion();
  if (out && !newer(onDisk, out)) return { ok: false, error: 'v' + out + ' is already published. There is nothing newer to send.' };
  const win = BrowserWindow.fromWebContents(e.sender);
  const pick = await dialog.showMessageBox(win, { type: 'question', buttons: ['Publish v' + onDisk, 'Cancel'], defaultId: 1, cancelId: 1,
    title: 'Publish BiT Hub', message: 'Send v' + onDisk + ' to everyone?',
    detail: (out ? 'Everyone is on v' + out + ' now. ' : '') + 'Every installed copy will update to v' + onDisk + ' the next time it is opened. This takes a few minutes and cannot be taken back.' });
  if (pick.response !== 0) return { ok: false, cancelled: true };
  publishing = true;
  const { spawn } = require('child_process');
  const log = fs.createWriteStream(path.join(__dirname, 'publish.log'));
  return await new Promise((resolve) => {
    let last = '', stopped = '';
    const child = spawn('node', ['scripts/publish.js'], { cwd: __dirname, shell: true, windowsHide: true });
    const feed = (buf) => {
      log.write(buf);
      String(buf).split(/\r?\n/).forEach((line) => {
        line = line.trim(); if (!line) return;
        if (/^STOPPED:/.test(line)) stopped = line.replace(/^STOPPED:\s*/, '');
        last = line; if (!e.sender.isDestroyed()) e.sender.send('hub:publishLog', line.slice(0, 120));
      });
    };
    child.stdout.on('data', feed); child.stderr.on('data', feed);
    child.on('error', (err) => { publishing = false; log.end(); resolve({ ok: false, error: 'Could not start the publish: ' + err.message }); });
    child.on('close', (code) => { publishing = false; log.end(); resolve(code === 0 ? { ok: true, version: onDisk } : { ok: false, error: stopped || last || 'The publish stopped. See publish.log in the BiTHUB folder.' }); });
  });
});
ipcMain.handle('hub:restart', () => {
  if (autoUpdater && upd.state === 'ready') autoUpdater.quitAndInstall(true, true);
  else { app.relaunch(); app.exit(0); }
});
ipcMain.handle('hub:chooseProjectsDir', async () => {
  const r = await dialog.showOpenDialog({ properties: ['openDirectory', 'createDirectory'], title: 'Where should BiT Hub keep projects?' });
  if (r.canceled || !r.filePaths[0]) return { ok: false };
  const s = readSettings(); s.projectsDir = r.filePaths[0]; writeSettings(s); return { ok: true };
});
// Crew: who is connected and the shared thread. Talks to the BiT Hub Crew service on Cloudflare.
function crewUrl() {
  const c = readJson(path.join(__dirname, 'app', 'crew-config.json'));
  return c && typeof c.url === 'string' && c.url.startsWith('https://') ? c.url.replace(/\/$/, '') : null;
}
function devCrewUrl() { return app.isPackaged ? null : (process.env.BITHUB_CREW_URL || null); } // testing only
function savePass(s, pass) {
  if (safeStorage.isEncryptionAvailable()) s.crewPass = { enc: safeStorage.encryptString(pass).toString('base64') };
  else s.crewPass = { plain: pass };
}
function loadPass(s) {
  try {
    if (s.crewPass && s.crewPass.enc) return safeStorage.decryptString(Buffer.from(s.crewPass.enc, 'base64'));
    if (s.crewPass && s.crewPass.plain) return s.crewPass.plain;
  } catch (e) { /* unreadable: treat as not set */ }
  return null;
}
async function crewCall(route, body, pass) {
  const url = devCrewUrl() || crewUrl();
  if (!url) return { ok: false, error: 'Crew is not set up yet.' };
  try {
    const res = await fetch(url + route, {
      method: 'POST', signal: AbortSignal.timeout(8000),
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + pass },
      body: JSON.stringify(body)
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) return { ok: false, code: 401, error: 'That pass was not recognised.' };
    if (!res.ok) return { ok: false, code: res.status, error: data.error || ('The crew service answered ' + res.status + '.') };
    return Object.assign({ ok: true }, data);
  } catch (e) {
    return { ok: false, code: 0, error: 'Could not reach the crew service. Check the internet connection.' };
  }
}
const capName = (n) => n ? n.charAt(0).toUpperCase() + n.slice(1) : '';
ipcMain.handle('crew:status', () => {
  const s = readSettings();
  return { configured: !!(devCrewUrl() || crewUrl()), hasPass: !!loadPass(s), user: s.user };
});
ipcMain.handle('crew:setPass', async (e, raw) => {
  const s = readSettings();
  if (!s.user) return { ok: false, error: 'Choose who is editing first.' };
  const pass = String(raw || '').trim();
  if (pass.length < 16) return { ok: false, error: 'That does not look like a crew pass.' };
  const r = await crewCall('/sync', { version: app.getVersion(), since: 0 }, pass);
  if (!r.ok) return { ok: false, error: r.error };
  if (r.me !== s.user) return { ok: false, error: 'That pass belongs to ' + capName(r.me) + ', but this PC is set to ' + capName(s.user) + '.' };
  savePass(s, pass); writeSettings(s);
  return { ok: true };
});
ipcMain.handle('crew:forgetPass', () => { const s = readSettings(); delete s.crewPass; writeSettings(s); return { ok: true }; });
ipcMain.handle('crew:sync', async (e, since) => {
  const s = readSettings(); const pass = loadPass(s);
  if (!pass) return { ok: false, code: 'nopass', error: 'No crew pass on this PC.' };
  const r = await crewCall('/sync', { version: app.getVersion(), since: Number(since) || 0 }, pass);
  if (r.ok && r.me !== s.user) return { ok: false, code: 'mismatch', error: 'The crew pass on this PC belongs to ' + capName(r.me) + ', but "Who is editing" is set to ' + capName(s.user) + '.' };
  return r;
});
ipcMain.handle('crew:send', async (e, text) => {
  const s = readSettings(); const pass = loadPass(s);
  if (!pass) return { ok: false, error: 'No crew pass on this PC.' };
  return crewCall('/send', { text: String(text || '') }, pass);
});

ipcMain.handle('projects:list', () => listProjects());
ipcMain.handle('projects:create', (e, name) => createProject(name));
ipcMain.handle('projects:open', (e, folder) => {
  const dir = path.join(readSettings().projectsDir, path.basename(String(folder)));
  if (!fs.existsSync(dir)) return { ok: false };
  shell.openPath(dir); return { ok: true };
});
// Add recording: copies a recording into the project's "source" folder so nobody has to know that folder exists.
let copying = false;
ipcMain.handle('projects:addRecording', async (e, folder, given) => {
  const dir = path.join(readSettings().projectsDir, path.basename(String(folder || '')));
  if (!folder || !fs.existsSync(path.join(dir, 'project.json'))) return { ok: false, error: 'That project could not be found.' };
  if (copying) return { ok: false, error: 'Another recording is still being copied. Wait for it to finish.' };
  let from = given ? String(given) : null;
  if (!from) {
    const pick = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), { title: 'Choose the recording', properties: ['openFile'],
      filters: [{ name: 'Recordings', extensions: MEDIA.map((x) => x.slice(1)) }] });
    if (pick.canceled || !pick.filePaths.length) return { ok: false, cancelled: true };
    from = pick.filePaths[0];
  }
  if (!MEDIA.includes(path.extname(from).toLowerCase())) return { ok: false, error: 'That is not a recording Mumble can read. Use one of: ' + MEDIA.map((x) => x.slice(1)).join(', ') + '.' };
  let size;
  try { const st = fs.statSync(from); if (!st.isFile()) throw new Error(); size = st.size; } catch (err) { return { ok: false, error: 'That file could not be opened.' }; }
  const src = path.join(dir, 'source'); fs.mkdirSync(src, { recursive: true });
  const name = path.basename(from); const to = path.join(src, name);
  if (path.resolve(from).toLowerCase() === path.resolve(to).toLowerCase()) return { ok: true, name, already: true };
  if (fs.existsSync(to)) {
    if (fs.statSync(to).size === size) return { ok: true, name, already: true };
    return { ok: false, error: 'This project already has a different file called "' + name + '". Rename the new one first.' };
  }
  try { const free = fs.statfsSync(src); if (free.bavail * free.bsize < size + 500 * 1048576) return { ok: false, error: 'There is not enough free space on this drive for that recording (' + (size / 1073741824).toFixed(1) + ' GB).' }; } catch (err) { /* cannot tell: try anyway */ }
  copying = true;
  const part = to + '.copying';
  const say = (done) => { if (!e.sender.isDestroyed()) e.sender.send('projects:copyProgress', { folder, name, done, size }); };
  try {
    await new Promise((resolve, reject) => {
      let done = 0, last = 0;
      const r = fs.createReadStream(from, { highWaterMark: 4 * 1048576 }); const w = fs.createWriteStream(part);
      r.on('data', (b) => { done += b.length; const now = Date.now(); if (now - last > 250) { last = now; say(done); } });
      r.on('error', reject); w.on('error', reject); w.on('finish', resolve); r.pipe(w);
    });
    fs.renameSync(part, to); say(size);
    return { ok: true, name };
  } catch (err) {
    try { fs.unlinkSync(part); } catch (x) { /* nothing to clean */ }
    return { ok: false, error: 'The copy did not finish: ' + String(err && err.message ? err.message : err).split('\n')[0] };
  } finally { copying = false; }
});
ipcMain.handle('tools:list', () => readJson(path.join(__dirname, 'tools', 'registry.json')) || { stages: [], tools: [] });
// Each tool opens in its own window.
const toolWindows = {};
ipcMain.handle('tools:open', (e, id) => {
  const reg = readJson(path.join(__dirname, 'tools', 'registry.json')) || { tools: [] };
  const tool = reg.tools.find((t) => t.id === id && t.status === 'ready');
  if (!tool) return { ok: false };
  const open = toolWindows[id];
  if (open && !open.isDestroyed()) { if (open.isMinimized()) open.restore(); open.focus(); return { ok: true }; }
  const win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 1000, minHeight: 640,
    backgroundColor: '#151a17', title: tool.name, autoHideMenuBar: true,
    icon: path.join(__dirname, 'tools', id, 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false }
  });
  if (process.platform === 'win32') { try { win.setAppDetails({ appId: 'com.bitstuff.bithub.' + id }); } catch (err) { /* cosmetic only */ } }
  win.loadFile(path.join(__dirname, 'tools', id, 'window.html'));
  win.on('closed', () => { delete toolWindows[id]; });
  toolWindows[id] = win;
  return { ok: true };
});
ipcMain.handle('changelog:get', () => {
  try { return fs.readFileSync(path.join(__dirname, 'CHANGELOG.md'), 'utf8'); } catch (e) { return ''; }
});

// Lets a tool talk to the crew service as whoever is signed in on this PC.
async function crewRequest(route, body) {
  const pass = loadPass(readSettings());
  if (!pass) return { ok: false, code: 'nopass', error: 'No crew pass on this PC.' };
  return crewCall(route, body, pass);
}
require('./tools/mumble/main').register({ app, ipcMain, shell, readSettings, writeSettings, readJson, crewRequest });

function createWindow() {
  const win = new BrowserWindow({
    width: 1280, height: 820, minWidth: 980, minHeight: 640,
    backgroundColor: '#0e0f11', title: 'BiT Hub', autoHideMenuBar: true,
    icon: path.join(__dirname, 'branding', 'BiTLogo.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false }
  });
  win.loadFile(path.join(__dirname, 'app', 'index.html'), SHOT ? { hash: SHOT.split('=')[1].split(',')[1] || '' } : undefined);
  if (SHOT) {
    win.webContents.once('did-finish-load', () => setTimeout(async () => {
      const img = await win.webContents.capturePage();
      fs.writeFileSync(SHOT.split('=')[1].split(',')[0], img.toPNG());
      app.quit();
    }, 1200));
  }
}

app.whenReady().then(() => {
  createWindow();
  if (autoUpdater) autoUpdater.checkForUpdates().catch(() => {});
});
app.on('window-all-closed', () => app.quit());
