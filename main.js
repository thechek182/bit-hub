// BiT Hub - app shell (main process)
const { app, BrowserWindow, ipcMain, shell, dialog } = require('electron');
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

function listProjects() {
  const dir = readSettings().projectsDir;
  let names = [];
  try { names = fs.readdirSync(dir, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name); } catch (e) { return []; }
  const out = [];
  for (const n of names) {
    const meta = readJson(path.join(dir, n, 'project.json'));
    if (!meta) continue; // not a BiT Hub project
    const plan = readJson(path.join(dir, n, 'plan.json'));
    out.push({
      folder: n,
      name: meta.name || n,
      owner: meta.owner || null,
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
  return { version: app.getVersion(), projectsDir: s.projectsDir, user: s.user, people: PEOPLE };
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
// Development copy: a new version is whatever is now in this folder. The installed copy will check Cloudflare instead.
ipcMain.handle('hub:checkUpdate', () => {
  const onDisk = readJson(path.join(__dirname, 'package.json'));
  const available = onDisk && onDisk.version ? onDisk.version : app.getVersion();
  return { current: app.getVersion(), available, newer: newer(available, app.getVersion()) };
});
ipcMain.handle('hub:restart', () => { app.relaunch(); app.exit(0); });
ipcMain.handle('hub:chooseProjectsDir', async () => {
  const r = await dialog.showOpenDialog({ properties: ['openDirectory', 'createDirectory'], title: 'Where should BiT Hub keep projects?' });
  if (r.canceled || !r.filePaths[0]) return { ok: false };
  const s = readSettings(); s.projectsDir = r.filePaths[0]; writeSettings(s); return { ok: true };
});
ipcMain.handle('projects:list', () => listProjects());
ipcMain.handle('projects:create', (e, name) => createProject(name));
ipcMain.handle('projects:open', (e, folder) => {
  const dir = path.join(readSettings().projectsDir, path.basename(String(folder)));
  if (!fs.existsSync(dir)) return { ok: false };
  shell.openPath(dir); return { ok: true };
});
ipcMain.handle('tools:list', () => readJson(path.join(__dirname, 'tools', 'registry.json')) || { stages: [], tools: [] });
ipcMain.handle('changelog:get', () => {
  try { return fs.readFileSync(path.join(__dirname, 'CHANGELOG.md'), 'utf8'); } catch (e) { return ''; }
});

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

app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());
