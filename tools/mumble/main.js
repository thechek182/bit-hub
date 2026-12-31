// Mumble - main-process side. Runs the engine, reads and writes the transcript layer.
const path = require('path');
const fs = require('fs');
const { spawn, spawnSync } = require('child_process');
const { pathToFileURL } = require('url');

const TOOL_VERSION = '0.16.1';
const MEDIA = ['.mp4', '.mkv', '.mov', '.webm', '.m4v', '.wav', '.mp3', '.m4a', '.flac'];
const ROLES = ['trevor', 'brandon', 'amanda', 'game', 'mix', 'ignore'];
const PEOPLE = ['trevor', 'brandon', 'amanda'];

exports.register = function ({ app, ipcMain, shell, readSettings, writeSettings, readJson, crewRequest }) {
  const engineHome = () => path.join(app.getPath('userData'), 'engines', 'mumble');
  const venvPython = () => process.platform === 'win32'
    ? path.join(engineHome(), 'venv', 'Scripts', 'python.exe')
    : path.join(engineHome(), 'venv', 'bin', 'python');
  const readyFile = () => path.join(engineHome(), 'ready.json');
  const engineScript = () => path.join(__dirname, 'engine', 'mumble_engine.py').replace('app.asar' + path.sep, 'app.asar.unpacked' + path.sep);
  const vocabFile = () => path.join(app.getPath('userData'), 'library', 'vocabulary.json');
  const projectDir = (folder) => path.join(readSettings().projectsDir, path.basename(String(folder)));
  const transcriptFile = (folder) => path.join(projectDir(folder), 'layers', 'transcript.json');
  const writeJson = (file, data) => { fs.mkdirSync(path.dirname(file), { recursive: true }); const t = file + '.part'; fs.writeFileSync(t, JSON.stringify(data, null, 1)); fs.renameSync(t, file); };

  // Settings Mumble runs on. Shipped with the tool, and replaced when Claude re-tunes it from the learning log.
  const tuning = readJson(path.join(__dirname, 'tuning.json')) || {};
  const TCHECK = Object.assign({ firstWordBelow: 0.15, otherWordsBelow: 0.3, quietUnlessAbove: 0.9 }, tuning.check);
  const TWORD = Object.assign({ minLetters: 5, maxQuestions: 20, askIfAnyBelow: 0.45, showPlacesBelow: 0.6, maxPlaces: 8 }, tuning.wordCheck);
  const FILLERS = new Set(tuning.fillers || []);
  const NOISY = /^(?:(ha|he|ho|hee|heh)+h?|o+h+|a+h+|u+h+|e+w+|m+|h+m+|w+o+a*h*|y+e+a+h*|n+o+|a+w+|o+o+h*|u+g+h+|d[uo]+|la+|na+|da+|bo+m+|ba+m+)$/;
  const COMMON = new Set(tuning.commonWords || []);

  // Every correction is also written to a plain log, so Mumble can be re-tuned from what we actually changed.
  const learningDir = () => path.join(readSettings().projectsDir, '_mumble-learning');
  function logEvent(ev) {
    try {
      const s = readSettings(); fs.mkdirSync(learningDir(), { recursive: true });
      fs.appendFileSync(path.join(learningDir(), 'events-' + (s.user || 'unknown') + '.jsonl'), JSON.stringify(Object.assign({ at: new Date().toISOString(), by: s.user, tool: TOOL_VERSION }, ev)) + '\n');
    } catch (e) { /* the log is a bonus; never block the edit */ }
  }
  function loggedCount() { let n = 0; try { fs.readdirSync(learningDir()).filter((f) => f.endsWith('.jsonl')).forEach((f) => { n += fs.readFileSync(path.join(learningDir(), f), 'utf8').split('\n').filter(Boolean).length; }); } catch (e) { n = 0; } return n; }

  let busy = null;      // the running engine process, if any
  let busyKind = null;  // 'setup' or 'run'
  let cancelled = false;

  function send(e, channel, data) { if (!e.sender.isDestroyed()) e.sender.send(channel, data); }

  // Run a command, passing each output line to onLine. Resolves with the exit code.
  function run(cmd, args, onLine, track, env) {
    return new Promise((resolve) => {
      let child;
      try { child = spawn(cmd, args, { windowsHide: true, env: env ? Object.assign({}, process.env, env) : process.env }); } catch (err) { onLine('Could not start: ' + err.message); return resolve(1); }
      if (track) busy = child;
      const feed = (stream) => {
        let buf = '';
        stream.on('data', (d) => { buf += d.toString(); const parts = buf.split(/\r?\n/); buf = parts.pop(); parts.forEach((l) => l.trim() && onLine(l)); });
        stream.on('end', () => buf.trim() && onLine(buf));
      };
      feed(child.stdout); feed(child.stderr);
      child.on('error', (err) => { onLine('Could not start: ' + err.message); resolve(1); });
      child.on('close', (code) => { if (track) busy = null; resolve(code === null ? 1 : code); });
    });
  }
  // Run the engine and collect its JSON events.
  async function engine(args, onEvent, track) {
    const events = []; const other = [];
    const code = await run(venvPython(), ['-u', engineScript(), ...args], (line) => {
      let ev = null;
      try { ev = JSON.parse(line); } catch (e) { /* not an event */ }
      if (ev && ev.event) { events.push(ev); if (onEvent) onEvent(ev); }
      else if (!/Warning|warn\(/.test(line)) other.push(line);
    }, track);
    const error = events.find((e) => e.event === 'error');
    return { ok: code === 0 && !error, events, error: error ? error.text : (code !== 0 ? (other.slice(-3).join(' ') || 'The engine stopped unexpectedly.') : null) };
  }

  function findPython() {
    const candidates = process.platform === 'win32' ? [['py', ['-3']], ['python', []], ['python3', []]] : [['python3', []], ['python', []]];
    for (const [cmd, pre] of candidates) {
      try {
        const r = spawnSync(cmd, [...pre, '-c', 'import sys;print("%d.%d" % sys.version_info[:2])'], { encoding: 'utf8', windowsHide: true, timeout: 15000 });
        const m = r.status === 0 && /^(\d+)\.(\d+)/.exec((r.stdout || '').trim());
        if (m && Number(m[1]) === 3 && Number(m[2]) >= 9 && Number(m[2]) <= 13) return { cmd, pre, version: m[0] };
      } catch (e) { /* try the next one */ }
    }
    return null;
  }
  function hasNvidia() {
    try { const r = spawnSync('nvidia-smi', ['--query-gpu=name', '--format=csv,noheader'], { encoding: 'utf8', windowsHide: true, timeout: 15000 }); return r.status === 0 ? (r.stdout || '').trim().split(/\r?\n/)[0] : null; } catch (e) { return null; }
  }

  ipcMain.handle('mumble:status', () => {
    const ready = readJson(readyFile());
    return { version: TOOL_VERSION, engineReady: !!(ready && fs.existsSync(venvPython())), engine: ready, busy: busyKind, user: readSettings().user, roles: ROLES, lastProject: readSettings().currentProject || readSettings().mumbleLastProject || null,
      tuning: { check: TCHECK, fillers: tuning.fillers || [], version: tuning.version || 0, tunedOn: tuning.tunedOn || '' } };
  });

  // ---- setup: Mumble gets everything it needs by itself ----
  const uvHome = () => path.join(engineHome(), 'uv');
  const uvEnv = () => ({ UV_PYTHON_INSTALL_DIR: path.join(engineHome(), 'python'), UV_CACHE_DIR: path.join(engineHome(), 'cache'), UV_NO_PROGRESS: '1' });
  function findFile(dir, name) {
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return null; }
    for (const d of entries) {
      const p = path.join(dir, d.name);
      if (d.isFile() && d.name === name) return p;
      if (d.isDirectory()) { const hit = findFile(p, name); if (hit) return hit; }
    }
    return null;
  }
  // Download the small helper that fetches a private copy of Python for Mumble.
  async function getHelper(log) {
    const exe = process.platform === 'win32' ? 'uv.exe' : 'uv';
    const have = findFile(uvHome(), exe);
    if (have) return have;
    const asset = process.platform === 'win32' ? 'uv-x86_64-pc-windows-msvc.zip'
      : (process.platform === 'darwin' ? 'uv-aarch64-apple-darwin.tar.gz' : 'uv-x86_64-unknown-linux-gnu.tar.gz');
    fs.mkdirSync(uvHome(), { recursive: true });
    const file = path.join(uvHome(), asset);
    const res = await fetch('https://github.com/astral-sh/uv/releases/latest/download/' + asset, { signal: AbortSignal.timeout(120000) });
    if (!res.ok) throw new Error('download answered ' + res.status);
    fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
    if (await run('tar', ['-xf', file, '-C', uvHome()], log) !== 0) throw new Error('could not unpack the download');
    try { fs.unlinkSync(file); } catch (e) { /* leave it */ }
    const got = findFile(uvHome(), exe);
    if (!got) throw new Error('the download did not contain what was expected');
    if (process.platform !== 'win32') fs.chmodSync(got, 0o755);
    return got;
  }

  ipcMain.handle('mumble:setup', async (e) => {
    if (busyKind) return { ok: false, error: 'Mumble is already busy.' };
    busyKind = 'setup';
    const log = (line) => send(e, 'mumble:log', line);
    const venv = path.join(engineHome(), 'venv');
    const packages = ['faster-whisper==1.2.1'];
    const gpuPackages = ['nvidia-cublas-cu12', 'nvidia-cudnn-cu12'];
    try {
      fs.mkdirSync(engineHome(), { recursive: true });
      try { fs.unlinkSync(readyFile()); } catch (err) { /* first setup */ }
      let install = null; let pythonNote = '';

      // Way 1: Mumble downloads its own private Python. Nothing else on the PC is touched.
      log('Step 1 of 4: getting a private copy of Python for Mumble...');
      try {
        const uv = await getHelper(log);
        if (!fs.existsSync(venvPython())) {
          if (await run(uv, ['venv', '--python', '3.12', '--python-preference', 'only-managed', venv], log, false, uvEnv()) !== 0) throw new Error('could not set up Python');
        }
        install = (pkgs) => run(uv, ['pip', 'install', '--python', venvPython(), ...pkgs], log, false, uvEnv());
        pythonNote = 'private copy';
      } catch (err) {
        log('That did not work (' + err.message + '). Looking for Python already on this PC...');
      }

      // Way 2: use a Python that is already installed.
      if (!install) {
        const py = findPython();
        if (!py) return { ok: false, code: 'nopython', error: 'Mumble could not download Python and there is none on this PC.' };
        log('Found Python ' + py.version + ' on this PC. Using that.');
        if (!fs.existsSync(venvPython()) && await run(py.cmd, [...py.pre, '-m', 'venv', venv], log) !== 0) return { ok: false, error: 'Could not create the engine workspace.' };
        await run(venvPython(), ['-m', 'pip', 'install', '--upgrade', 'pip', '--quiet', '--disable-pip-version-check'], log);
        install = (pkgs) => run(venvPython(), ['-m', 'pip', 'install', '--disable-pip-version-check', ...pkgs], log);
        pythonNote = 'Python ' + py.version + ' already on this PC';
      }

      log('Step 2 of 4: installing the speech engine. This is the long step...');
      if (await install(packages) !== 0) return { ok: false, error: 'The speech engine did not install. Check the internet connection and try again.' };

      log('Step 3 of 4: checking for a graphics card...');
      const gpu = hasNvidia();
      if (gpu) {
        log('Found ' + gpu + '. Installing what it needs...');
        if (await install(gpuPackages) !== 0) log('The graphics card add-on did not install. Mumble will use the processor, which is slower but works.');
      } else log('No NVIDIA graphics card found. Mumble will use the processor, which is slower but works.');

      log('Step 4 of 4: starting the engine...');
      const r = await engine(['check']);
      const check = r.events.find((x) => x.event === 'check');
      if (!r.ok || !check) return { ok: false, error: 'The engine installed but did not start: ' + (r.error || 'no answer') };
      writeJson(readyFile(), { at: new Date().toISOString(), toolVersion: TOOL_VERSION, python: check.python + ' (' + pythonNote + ')', gpuName: gpu, gpuCount: check.gpuCount, fasterWhisper: check.fasterWhisper });
      log('Mumble is ready.');
      return { ok: true };
    } catch (err) {
      return { ok: false, error: 'Setup stopped: ' + err.message };
    } finally { busyKind = null; }
  });
  ipcMain.handle('mumble:openPythonSite', () => { shell.openExternal('https://www.python.org/downloads/'); return { ok: true }; });

  ipcMain.handle('mumble:remember', (e, folder) => { const s = readSettings(); s.mumbleLastProject = folder ? path.basename(String(folder)) : null; s.currentProject = s.mumbleLastProject || s.currentProject || null; writeSettings(s); require('electron').BrowserWindow.getAllWindows().forEach((w) => { if (!w.isDestroyed()) w.webContents.send('project:changed', s.currentProject); }); return { ok: true }; });

  ipcMain.handle('mumble:projects', () => {
    const dir = readSettings().projectsDir; const out = [];
    let names = [];
    try { names = fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name); } catch (e) { return out; }
    for (const n of names) {
      const meta = readJson(path.join(dir, n, 'project.json')); if (!meta || meta.hidden) continue;
      let files = [];
      try { files = fs.readdirSync(path.join(dir, n, 'source')).filter((f) => MEDIA.includes(path.extname(f).toLowerCase())); } catch (e) { files = []; }
      out.push({ folder: n, name: meta.name || n, recordings: files, hasTranscript: fs.existsSync(path.join(dir, n, 'layers', 'transcript.json')) });
    }
    return out;
  });

  ipcMain.handle('mumble:probe', async (e, { folder, file }) => {
    const input = path.join(projectDir(folder), 'source', path.basename(String(file)));
    if (!fs.existsSync(input)) return { ok: false, error: 'That recording is no longer in the project.' };
    const r = await engine(['probe', '--input', input]);
    const probe = r.events.find((x) => x.event === 'probe');
    if (!r.ok || !probe) return { ok: false, error: r.error || 'Could not read the recording.' };
    const cache = path.join(projectDir(folder), 'layers', '.cache', 'mumble');
    for (const t of probe.tracks) {
      if (t.guess === 'silent') continue;
      const out = path.join(cache, 'track-' + t.index + '.wav');
      const s = await engine(['sample', '--input', input, '--track', String(t.index), '--start', String(t.sampleAt), '--out', out]);
      if (s.ok) t.sampleUrl = pathToFileURL(out).href + '?t=' + Date.now();
    }
    const saved = (readSettings().mumbleRoles || {})[String(probe.tracks.length)] || null;
    return { ok: true, duration: probe.duration, tracks: probe.tracks, savedRoles: saved };
  });

  ipcMain.handle('mumble:run', async (e, opts) => {
    if (busyKind) return { ok: false, error: 'Mumble is already busy.' };
    const s = readSettings();
    if (!s.user) return { ok: false, error: 'Choose who is editing first.' };
    const input = path.join(projectDir(opts.folder), 'source', path.basename(String(opts.file)));
    if (!fs.existsSync(input)) return { ok: false, error: 'That recording is no longer in the project.' };
    const roles = opts.roles || {};
    const voices = Object.keys(roles).filter((i) => PEOPLE.includes(roles[i]));
    if (!voices.length) return { ok: false, error: 'Tag at least one track with a person.' };
    const who = voices.map((i) => roles[i]);
    if (new Set(who).size !== who.length) return { ok: false, error: 'The same person is on two tracks. Each person can only be on one.' };
    const model = opts.quality === 'best' ? 'large-v3-turbo' : 'small.en';
    s.mumbleRoles = Object.assign({}, s.mumbleRoles, { [String(opts.trackCount)]: roles }); writeSettings(s);
    await syncMemory().catch(() => {});
    const typed = String(opts.vocab || '').split(',').map((x) => x.trim()).filter(Boolean).concat(screenWords(opts.folder));
    const memFile = path.join(engineHome(), 'memory.json');
    writeJson(memFile, memoryFor(loadMemory(), typed));
    const out = transcriptFile(opts.folder);
    if (fs.existsSync(out)) { try { fs.copyFileSync(out, out.replace(/\.json$/, '.previous.json')); } catch (err) { /* keep going */ } }
    busyKind = 'run'; cancelled = false;
    try {
      const args = ['transcribe', '--input', input, '--tracks', voices.map((i) => i + ':' + roles[i]).join(','), '--out', out,
        '--model', model, '--memory', memFile, '--by', s.user];
      const r = await engine(args, (ev) => send(e, 'mumble:progress', ev), true);
      const done = r.events.find((x) => x.event === 'done');
      if (!r.ok || !done) return { ok: false, error: cancelled ? 'Stopped. Nothing was changed.' : (r.error || 'Mumble stopped before finishing.') };
      const p = path.join(projectDir(opts.folder), 'project.json'); const meta = readJson(p);
      if (meta) { meta.recording = path.basename(String(opts.file)); writeJson(p, meta); }
      return { ok: true, summary: done };
    } finally { busyKind = null; }
  });
  ipcMain.handle('mumble:cancel', () => { cancelled = true; if (busy) { try { busy.kill(); } catch (e) { /* already gone */ } } return { ok: true }; });

  function keepsOf(folder) {
    const plan = readJson(path.join(projectDir(folder), 'plan.json')) || { formatVersion: 1, instructions: [] };
    return plan;
  }
  const voiceFile = (folder, i) => path.join(projectDir(folder), 'layers', '.cache', 'mumble', 'voice-' + i + '.m4a');
  // Make a separate file of each voice so a line can be played without the game or the other person.
  ipcMain.handle('mumble:voices', async (e, folder) => {
    const t = readJson(transcriptFile(folder)); if (!t) return { ok: false };
    const media = path.join(projectDir(folder), 'source', path.basename(String(t.source || '')));
    if (!fs.existsSync(media)) return { ok: false, error: 'The recording is no longer in the source folder.' };
    const tracks = Object.keys(t.speakers || {});
    const r = await engine(['voices', '--input', media, '--tracks', tracks.join(','), '--outdir', path.dirname(voiceFile(folder, 0))]);
    if (!r.ok) return { ok: false, error: r.error };
    const voices = {}; tracks.forEach((i) => { if (fs.existsSync(voiceFile(folder, i))) voices[i] = pathToFileURL(voiceFile(folder, i)).href; });
    return { ok: true, voices };
  });

  ipcMain.handle('mumble:load', (e, folder) => {
    const t = readJson(transcriptFile(folder));
    if (!t || t.formatVersion !== 2 || !Array.isArray(t.segments)) return { ok: false };
    const plan = keepsOf(folder);
    const kept = {};
    (plan.instructions || []).forEach((i) => { if (i.type === 'keep' && i.locked && i.added_by === 'mumble' && i.segment) kept[i.segment] = i.decided_by; });
    const media = path.join(projectDir(folder), 'source', path.basename(String(t.source || '')));
    const voices = {};
    Object.keys(t.speakers || {}).forEach((i) => { const v = voiceFile(folder, i); if (fs.existsSync(v)) voices[i] = pathToFileURL(v).href; });
    return { ok: true, transcript: t, kept, voices, canMakeVoices: fs.existsSync(media) && !!readJson(readyFile()), mediaUrl: fs.existsSync(media) ? pathToFileURL(media).href : null,
      isVideo: !['.wav', '.mp3', '.m4a', '.flac'].includes(path.extname(media).toLowerCase()) };
  });

  // ---- editing ----
  const bare = (w) => String(w).toLowerCase().replace(/[^a-z0-9']/g, '');
  const trimPunct = (w) => String(w).replace(/^[^A-Za-z0-9']+|[^A-Za-z0-9']+$/g, '');
  // ---- what Mumble has learned ----
  // One list of entries. A "fix" says: when you hear <wrong> from <speaker>, write <right>.
  // A "known" says: <word> is a real word this speaker uses, so stop doubting it.
  // speaker is a person, or "all" once the same thing has been learned for more than one person.
  function loadMemory() {
    const v = readJson(vocabFile()) || {};
    if (v.formatVersion === 2 && Array.isArray(v.entries)) {
      if ((v.cleaned || 0) < 2) {
        // Versions before 0.9 learned word swaps from line edits and applied them everywhere. Those are all untrustworthy: forget them.
        const now = Date.now();
        v.entries.forEach((e) => { if (e.type === 'fix' && !e.deleted) { e.deleted = true; e.at = now; e.dirty = true; e.why = 'forgotten by the 0.9 clean-up'; } });
        v.cleaned = 2; writeJson(vocabFile(), v);
      }
      return v;
    }
    const m = { formatVersion: 2, entries: [], syncedAt: 0, cleaned: 2 };   // old single-list fixes are not carried over: they came from the faulty learning
    (v.known || []).forEach((k) => m.entries.push({ id: 'known:all:' + k.word, type: 'known', speaker: 'all', word: k.word, as: k.as, by: k.by || 'unknown', at: Date.now(), count: k.count || 1, dirty: true }));
    return m;
  }
  const saveMemory = (m) => writeJson(vocabFile(), m);
  function learn(m, type, speaker, key, value, user, always) {
    const now = Date.now();
    const other = type === 'watch' ? null : m.entries.find((e) => e.type === type && !e.deleted && (type === 'fix' ? e.wrong : e.word) === key && e.speaker !== speaker && e.speaker !== 'all' && (type !== 'fix' || e.right === value));
    const where = other ? 'all' : speaker;   // learned for a second person: it is a word, not an accent
    const id = type + ':' + where + ':' + key;
    let e = m.entries.find((x) => x.id === id);
    if (!e) { e = { id, type, speaker: where, by: user, count: 0 }; if (type === 'fix') e.wrong = key; else e.word = key; m.entries.push(e); }
    if (type === 'fix') { e.right = value; e.always = !!always || (!!e.always && e.right === value); } else if (type === 'known') e.as = value; else e.options = value;
    e.count = (e.count || 0) + 1; e.at = now; e.by = user; e.dirty = true; delete e.deleted;
    if (other) { other.deleted = true; other.at = now; other.dirty = true; }
  }
  function memoryFor(m, typed) {
    const fixes = { all: {} }; const known = { all: typed.slice() };
    PEOPLE.forEach((p) => { fixes[p] = {}; known[p] = []; });
    m.entries.filter((e) => !e.deleted).forEach((e) => {
      if (!fixes[e.speaker]) return;
      if (e.type === 'fix') { if (!COMMON.has(e.wrong)) fixes[e.speaker][e.wrong] = { to: e.right, always: !!e.always }; known[e.speaker].push(e.right); }
      else if (e.type === 'known' && e.count >= 1) known[e.speaker].push(e.as);
    });
    return { fixes, known, leadIn: tuning.leadIn || '', fillers: tuning.fillers || [], check: TCHECK, bleed: tuning.bleed || {} };
  }
  // Share what was learned with the other two PCs through the crew service.
  let syncChain = Promise.resolve();
  function syncMemory() { const next = syncChain.then(syncOnce, syncOnce); syncChain = next.catch(() => {}); return next; }
  async function syncOnce() {
    if (!crewRequest) return { ok: false, state: 'off' };
    {
      let m = loadMemory();
      const dirty = m.entries.filter((e) => e.dirty).map((e) => { const c = Object.assign({}, e); delete c.dirty; return c; });
      let pulled = [];
      let since = m.syncedAt || 0; let now = since;
      for (let i = 0; i < Math.max(1, Math.ceil(dirty.length / 80)); i++) {
        const r = await crewRequest('/vocab/sync', { entries: dirty.slice(i * 80, i * 80 + 80), since });
        if (!r.ok) return { ok: false, state: r.code === 'nopass' ? 'nopass' : (r.code === 404 ? 'old-service' : 'offline'), error: r.error };
        pulled = pulled.concat(r.entries || []); now = r.now;
      }
      m = loadMemory();   // re-read in case something was learned while we were talking to the service
      dirty.forEach((d) => { const e = m.entries.find((x) => x.id === d.id); if (e && e.at === d.at) delete e.dirty; });
      let got = 0;
      pulled.forEach((p) => { const e = m.entries.find((x) => x.id === p.id); if (!e) { m.entries.push(p); got++; } else if (p.at > e.at) { Object.assign(e, p); delete e.dirty; got++; } });
      m.syncedAt = now; saveMemory(m);
      return { ok: true, state: 'shared', sent: dirty.length, got };
    }
  }
  ipcMain.handle('mumble:sync', () => syncMemory());
  ipcMain.handle('mumble:learned', () => loadMemory().entries.filter((e) => !e.deleted).map((e) => ({ id: e.id, type: e.type, speaker: e.speaker, heard: e.wrong || e.word, writes: e.type === 'fix' ? e.right : (e.type === 'known' ? e.as : Object.keys(e.options || {}).filter((o) => o !== '=').join(' / ')), always: !!e.always, by: e.by, count: e.count || 1, at: e.at })).sort((x, y) => y.at - x.at));
  ipcMain.handle('mumble:forget', (e, id) => {
    const m = loadMemory(); const hit = m.entries.find((x) => x.id === id); if (!hit) return { ok: false };
    hit.deleted = true; hit.at = Date.now(); hit.dirty = true; saveMemory(m); syncMemory().catch(() => {});
    logEvent({ type: 'forget', id });
    return { ok: true };
  });
  ipcMain.handle('mumble:openLearning', () => { fs.mkdirSync(learningDir(), { recursive: true }); shell.openPath(learningDir()); return { ok: true }; });
  ipcMain.handle('mumble:memory', () => {
    const m = loadMemory(); const live = m.entries.filter((e) => !e.deleted);
    const per = {}; ['all'].concat(PEOPLE).forEach((p) => { per[p] = { fixes: live.filter((e) => e.type === 'fix' && e.speaker === p).length, known: live.filter((e) => e.type === 'known' && e.speaker === p).length }; });
    per.watch = live.filter((e) => e.type === 'watch').length;
    return { per, waiting: m.entries.filter((e) => e.dirty).length, logged: loggedCount(), tunedOn: tuning.tunedOn || '', tuningVersion: tuning.version || 0 };
  });

  // Fit an edited line back onto the original word timings.
  function realign(seg, text, user) {
    const old = seg.words; const tokens = String(text).replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
    const a = old.map((w) => bare(w.w)); const b = tokens.map(bare);
    const n = a.length, m = b.length;
    const L = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = (a[i] && a[i] === b[j]) ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    const out = []; const learned = [];
    const block = (i0, i1, j0, j1) => {
      if (j1 <= j0) return;
      let t0, t1;
      if (i1 > i0) { t0 = old[i0].start; t1 = old[i1 - 1].end; }
      else { t0 = i0 > 0 ? old[i0 - 1].end : seg.start; t1 = i0 < n ? old[i0].start : seg.end; if (t1 < t0) t1 = t0; }
      const step = (t1 - t0) / (j1 - j0);
      for (let j = j0; j < j1; j++) {
        const w = { w: tokens[j], start: +(t0 + step * (j - j0)).toFixed(2), end: +(t0 + step * (j - j0 + 1)).toFixed(2), p: 1, by: user };
        if (i1 - i0 === 1 && j1 - j0 === 1) { w.was = old[i0].was || old[i0].w; w.p0 = old[i0].p0 != null ? old[i0].p0 : old[i0].p; if (a[i0] && b[j] && a[i0] !== b[j]) learned.push({ wrong: a[i0], right: trimPunct(tokens[j]) }); }
        out.push(w);
      }
    };
    let i = 0, j = 0, bi = 0, bj = 0;
    while (i < n && j < m) {
      if (a[i] && a[i] === b[j]) {
        block(bi, i, bj, j);
        const w = Object.assign({}, old[i], { w: tokens[j], p: 1 }); if (w.p0 == null) w.p0 = old[i].p; delete w.auto; delete w.quiet; delete w.phantom; delete w.faint;
        if (old[i].w !== tokens[j]) { w.by = user; if (!w.was) w.was = old[i].w; }
        out.push(w); i++; j++; bi = i; bj = j;
      } else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++;
    }
    block(bi, n, bj, m);
    // Only a clean swap teaches anything: exactly one word changed for one similar-sounding word, nothing else touched.
    const sameLength = n === m; let diffs = 0;
    if (sameLength) for (let k = 0; k < n; k++) if (a[k] !== b[k]) diffs++;
    const alike = (x, y) => { const d = Array.from({ length: x.length + 1 }, (_, r) => [r].concat(new Array(y.length).fill(0))); for (let c = 0; c <= y.length; c++) d[0][c] = c; for (let r = 1; r <= x.length; r++) for (let c = 1; c <= y.length; c++) d[r][c] = Math.min(d[r - 1][c] + 1, d[r][c - 1] + 1, d[r - 1][c - 1] + (x[r - 1] === y[c - 1] ? 0 : 1)); return d[x.length][y.length] <= Math.max(1, Math.floor(Math.max(x.length, y.length) / 2)); };
    const keep = (sameLength && diffs === 1) ? learned.filter((c) => c.wrong.length >= 4 && !COMMON.has(c.wrong) && !COMMON.has(bare(c.right)) && alike(c.wrong, bare(c.right))) : [];
    return { words: out, learned: keep };
  }
  // Apply a learned fix to the same unsure word elsewhere in this transcript.
  function spread(t, learned, skipId) {
    const map = {}; learned.forEach((c) => { if (!COMMON.has(c.wrong)) map[c.wrong] = c.right; });
    const touched = [];
    t.segments.forEach((seg) => {
      if (seg.id === skipId) return; let hit = false;
      seg.words.forEach((w) => {
        if (w.by || (w.p >= 0.3 && !w.quiet)) return; const k = bare(w.w);
        if (!map[k]) return;
        const lead = /^[^A-Za-z0-9']*/.exec(w.w)[0]; const tail = /[^A-Za-z0-9']*$/.exec(w.w)[0];
        w.was = w.w; w.w = lead + map[k] + tail; w.auto = true; w.p = 0.9; hit = true;
      });
      if (hit) { seg.text = seg.words.map((w) => w.w).join(' '); touched.push(seg); }
    });
    return touched;
  }
  function remember(learned, user, speaker) {
    if (!learned.length) return;
    const m = loadMemory();
    learned.forEach((c) => learn(m, 'fix', speaker, c.wrong, c.right, user, false));   // from one line edit: only ever applied where Mumble was unsure
    saveMemory(m); syncMemory().catch(() => {});
  }

  ipcMain.handle('mumble:editLine', (e, { folder, segId, text }) => {
    const s = readSettings(); if (!s.user) return { ok: false, error: 'Choose who is editing first.' };
    const file = transcriptFile(folder); const t = readJson(file); if (!t) return { ok: false, error: 'No transcript.' };
    const at = t.segments.findIndex((x) => x.id === segId); if (at < 0) return { ok: false, error: 'That line is gone.' };
    const seg = t.segments[at]; const before = seg.text;
    const clean = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 2000);
    if (!clean) {
      t.segments.splice(at, 1);
      t.removed = (t.removed || []).concat([{ id: segId, by: s.user, at: new Date().toISOString(), text: before, start: seg.start, end: seg.end }]);
      writeJson(file, t);
      logEvent({ type: 'delete-line', project: folder, speaker: seg.speaker, from: before, lowest: Math.min.apply(null, seg.words.map((w) => (w.p0 != null ? w.p0 : w.p))) });
      return { ok: true, removed: true };
    }
    const was = seg.words.map((w) => ({ w: w.w, p: w.p0 != null ? w.p0 : w.p, q: w.quiet ? 1 : 0 }));
    const r = realign(seg, clean, s.user);
    seg.words = r.words; seg.text = clean; seg.checked = s.user;
    if (clean !== before) seg.edits = (seg.edits || []).concat([{ by: s.user, at: new Date().toISOString(), from: before, to: clean }]);
    if (clean !== before) logEvent({ type: 'edit-line', project: folder, speaker: seg.speaker, from: before, to: clean, words: was, learned: r.learned });
    const others = spread(t, r.learned, segId);
    writeJson(file, t);
    remember(r.learned, s.user, seg.speaker);
    return { ok: true, seg, others, learned: r.learned.length };
  });

  // ---- word check: ask about the doubtful longer words once, instead of line by line ----
  // Words that were read off the screen for this project (by Watcher, or by Claude looking at Watcher's stills).
  // A name that is written on screen does not need asking about, and it is spelled the way the screen spells it.
  function screenWords(folder) {
    const d = readJson(path.join(projectDir(folder), 'layers', 'screen-words.json'));
    return ((d && d.words) || []).map((x) => String(x.text || '').trim()).filter(Boolean);
  }
  function candidates(t, folder) {
    const done = (t.wordCheck && t.wordCheck.answered) || {};
    const mem = loadMemory(); const watch = {}; const known = {};
    mem.entries.forEach((e) => { if (e.deleted) return; if (e.type === 'watch') watch[e.speaker + ':' + e.word] = e; if (e.type === 'known') known[e.speaker + ':' + e.word] = true; });
    (folder ? screenWords(folder) : []).forEach((phrase) => phrase.split(/\s+/).forEach((w) => { const k = bare(w); if (k.length >= 3) known['all:' + k] = true; }));
    const groups = {};
    t.segments.forEach((seg) => {
      if (seg.kind !== 'speech') return;
      seg.words.forEach((w, i) => {
        if (w.by || w.ok || w.bleed) return;
        const k = bare(w.w); if (!k || done[k] || FILLERS.has(k) || NOISY.test(k)) return;
        const watched = watch[seg.speaker + ':' + k] || watch['all:' + k];
        const isKnown = known[seg.speaker + ':' + k] || known['all:' + k];
        if (!watched && (k.length < TWORD.minLetters || COMMON.has(k) || COMMON.has(k.replace(/'/g, '')))) return;
        if (!watched && isKnown && w.p >= 0.2) return;   // we already told Mumble this word is real
        const capital = i > 0 && /^[A-Z]/.test(trimPunct(w.w)) && !/[.?!]$/.test(seg.words[i - 1].w);
        const g = groups[k] || (groups[k] = { key: k, forms: {}, count: 0, sumP: 0, minP: 1, capital: 0, speakers: {}, at: [], watched: null, known: !!isKnown });
        g.count++; g.sumP += w.p; g.minP = Math.min(g.minP, w.p); if (capital) g.capital++; if (watched) g.watched = watched;
        const form = trimPunct(w.w); g.forms[form] = (g.forms[form] || 0) + 1;
        g.speakers[seg.speaker] = (g.speakers[seg.speaker] || 0) + 1;
        g.at.push({ seg, i, p: w.p });
      });
    });
    const out = [];
    Object.values(groups).forEach((g) => {
      const doubtful = g.minP < TWORD.askIfAnyBelow;
      const name = !g.known && g.capital >= Math.max(1, g.count / 2);
      if (!doubtful && !name && !g.watched) return;
      const score = (1 - g.minP) * 2 + (name ? 0.4 : 0) + (g.watched ? 5 : 0) + Math.min(g.count, 10) * 0.02;
      g.at.sort((a, b) => a.p - b.p);
      // Only show the places Mumble was unsure of. If it was sure everywhere (a name), show the three it was least sure of.
      let shown = g.watched ? g.at.slice(0, 30) : g.at.filter((x) => x.p < TWORD.showPlacesBelow).slice(0, TWORD.maxPlaces);
      if (!shown.length) shown = g.at.slice(0, 3);
      shown = shown.slice().sort((a, b) => a.seg.start - b.seg.start);
      out.push({ key: g.key, word: Object.keys(g.forms).sort((a, b) => g.forms[b] - g.forms[a])[0], count: g.count, more: g.count - shown.length, speakers: g.speakers, name: name && !doubtful, score,
        watched: g.watched ? Object.keys(g.watched.options || {}).filter((o) => o !== '=') : null,
        places: shown.map(({ seg, i, p }) => ({ segId: seg.id, index: i, speaker: seg.speaker, track: seg.track, lineStart: seg.start, lineEnd: seg.end, unsure: p < TWORD.askIfAnyBelow,
          wordStart: seg.words[i].start, wordEnd: seg.words[i].end, before: seg.words.slice(Math.max(0, i - 6), i).map((x) => x.w).join(' '), word: seg.words[i].w, after: seg.words.slice(i + 1, i + 7).map((x) => x.w).join(' ') })) });
    });
    out.sort((a, b) => b.score - a.score);
    return out.slice(0, TWORD.maxQuestions);
  }
  ipcMain.handle('mumble:wordCheck', (e, folder) => { const t = readJson(transcriptFile(folder)); return t ? { ok: true, words: candidates(t, folder) } : { ok: false }; });

  // answers: one per place the word was heard, each saying what it should be there (unchanged means it was right).
  ipcMain.handle('mumble:wordAnswer', (e, { folder, key, answers, skip }) => {
    const s = readSettings(); if (!s.user) return { ok: false, error: 'Choose who is editing first.' };
    const file = transcriptFile(folder); const t = readJson(file); if (!t) return { ok: false, error: 'No transcript.' };
    t.wordCheck = t.wordCheck || { answered: {} };
    if (skip) { t.wordCheck.answered[key] = { action: 'skip', by: s.user, at: new Date().toISOString() }; writeJson(file, t); logEvent({ type: 'word-skip', project: folder, word: key }); return { ok: true, changed: 0, kept: 0 }; }
    const tally = {};   // speaker -> { '=': n, 'new word': n }
    let changed = 0, kept = 0;
    (answers || []).forEach((a) => {
      const seg = t.segments.find((x) => x.id === a.segId); const w = seg && seg.words[a.index];
      if (!w || w.by || bare(w.w) !== key) return;
      const to = String(a.to || '').replace(/\s+/g, ' ').trim().slice(0, 80);
      if (!to) return;
      if (w.p0 == null) w.p0 = w.p;
      const same = bare(to) === key;
      const spk = tally[seg.speaker] || (tally[seg.speaker] = {});
      if (same) { if (to !== w.w) { w.was = w.w; w.w = to; } w.ok = s.user; kept++; spk['='] = (spk['='] || 0) + 1; }
      else { w.was = w.w; w.w = to; w.by = s.user; changed++; const r = trimPunct(to); spk[r] = (spk[r] || 0) + 1; }
      logEvent({ type: same ? 'word-right' : 'word-fix', project: folder, speaker: seg.speaker, word: key, from: w.was || w.w, to, p: w.p0, quiet: !!w.quiet, line: seg.text.slice(0, 160) });
      w.p = 1; delete w.quiet; delete w.phantom; delete w.faint;
      seg.text = seg.words.map((x) => x.w).join(' ');
    });
    // The same word twice in one line gets the same fix: "he's candled, we're fully candled" should not be half corrected.
    (answers || []).forEach((a) => {
      const seg = t.segments.find((x) => x.id === a.segId); const src = seg && seg.words[a.index]; if (!src || !src.by || !src.was) return;
      seg.words.forEach((w) => { if (w !== src && !w.by && bare(w.w) === key) { const tail = (w.w.match(/[.,!?;:]+$/) || [''])[0]; w.was = w.w; w.w = trimPunct(src.w) + tail; w.by = s.user; if (w.p0 == null) w.p0 = w.p; w.p = 1; delete w.quiet; delete w.phantom; delete w.faint; changed++; } });
      seg.text = seg.words.map((x) => x.w).join(' ');
    });
    if (kept && !changed) t.segments.forEach((seg) => { if (!tally[seg.speaker]) return; seg.words.forEach((w) => { if (!w.by && !w.ok && bare(w.w) === key) { if (w.p0 == null) w.p0 = w.p; w.ok = s.user; w.p = 1; } }); });
    // Learn. Same answer every time for a person: remember it and apply it by itself next time.
    // Mixed answers: never guess. Remember to ask about this word every time instead.
    const m = loadMemory(); const learned = [];
    const first = (answers || []).map((a) => { const sg = t.segments.find((x) => x.id === a.segId); return sg && sg.words[a.index]; }).find((w) => w && w.ok);
    const shown = first ? trimPunct(first.w) : key;
    Object.keys(tally).forEach((sp) => {
      const opts = Object.keys(tally[sp]);
      if (opts.length === 1 && opts[0] === '=') { learn(m, 'known', sp, key, shown, s.user); learned.push(sp + ': known'); }
      else if (opts.length === 1 && !COMMON.has(key) && key.length >= 4) { const sure = tally[sp][opts[0]] >= 2; learn(m, 'fix', sp, key, opts[0], s.user, sure); learned.push(sp + (sure ? ': always ' : ': when unsure, ') + opts[0]); }
      else { learn(m, 'watch', sp, key, tally[sp], s.user); learned.push(sp + ': ask every time'); }
    });
    t.wordCheck.answered[key] = { action: 'answered', by: s.user, at: new Date().toISOString(), changed, kept };
    writeJson(file, t); saveMemory(m); syncMemory().catch(() => {});
    return { ok: true, changed, kept, learned };
  });

  // "This line is right as it is."
  // Spot check: 30 random lines nobody has touched and Mumble did not flag. The answers measure what slips through.
  function flaggedWord(w, seg, i) {
    const b = bare(w.w);
    if (w.by || w.ok || w.bleed || !b || FILLERS.has(b) || NOISY.test(b)) return false;
    if (w.phantom || w.faint) return true;
    if (seg.words.length === 1 && w.p < (TCHECK.oneWordLineBelow || 0)) return true;
    if (w.p < (i === 0 ? TCHECK.firstWordBelow : TCHECK.otherWordsBelow)) return true;
    return !!(w.quiet && w.p < TCHECK.quietUnlessAbove);
  }
  ipcMain.handle('mumble:spot', (e, { folder, action, segId, right }) => {
    const s = readSettings(); if (!s.user) return { ok: false, error: 'Choose who is editing first.' };
    const file = transcriptFile(folder); const t = readJson(file); if (!t) return { ok: false, error: 'No transcript.' };
    if (action === 'start') {
      const pool = t.segments.filter((seg) => seg.kind === 'speech' && !seg.checked && !seg.edits && !seg.words.some((w, i) => w.by || w.ok || flaggedWord(w, seg, i)));
      if (pool.length < 5) return { ok: false, error: 'There are not enough unchecked lines left for a spot check.' };
      const pick = pool.map((seg) => [Math.random(), seg]).sort((a, b) => a[0] - b[0]).slice(0, 30).map((x) => x[1]).sort((a, b) => a.start - b.start);
      t.spotCheck = { ids: pick.map((x) => x.id), answers: {}, pool: pool.length, by: s.user, at: new Date().toISOString() };
    } else if (action === 'answer') {
      const seg = t.segments.find((x) => x.id === segId); if (!seg || !t.spotCheck || !t.spotCheck.ids.includes(segId)) return { ok: false, error: 'That line is not in the spot check.' };
      t.spotCheck.answers[segId] = { right: !!right, by: s.user };
      logEvent({ type: 'spot', project: folder, speaker: seg.speaker, right: !!right, line: seg.text.slice(0, 200), seconds: +(seg.end - seg.start).toFixed(2), words: seg.words.map((w) => ({ w: w.w, p: w.p, q: w.quiet ? 1 : 0 })) });
      if (right) seg.checked = s.user;
    } else return { ok: false, error: 'Unknown action.' };
    fs.writeFileSync(file, JSON.stringify(t));
    return { ok: true, spotCheck: t.spotCheck };
  });

  // One underlined word: "it's right" or "not said". Leaves the rest of the line alone.
  ipcMain.handle('mumble:wordAction', (e, { folder, segId, index, action, span }) => {
    const s = readSettings(); if (!s.user) return { ok: false, error: 'Choose who is editing first.' };
    const file = transcriptFile(folder); const t = readJson(file); if (!t) return { ok: false, error: 'No transcript.' };
    const seg = t.segments.find((x) => x.id === segId); const w = seg && seg.words[index]; if (!w) return { ok: false, error: 'That word is gone.' };
    const p = w.p0 != null ? w.p0 : w.p;
    if (action === 'right') {
      logEvent({ type: 'word-right', project: folder, speaker: seg.speaker, word: bare(w.w), from: w.w, to: w.w, p, quiet: !!w.quiet, line: seg.text.slice(0, 160), one: 1 });
      if (w.p0 == null) w.p0 = w.p; w.ok = s.user; w.p = 1; delete w.quiet; delete w.phantom; delete w.faint;
    } else if (action === 'remove') {
      logEvent({ type: 'word-not-said', project: folder, speaker: seg.speaker, word: bare(w.w), from: w.w, p, quiet: !!w.quiet, phantom: !!w.phantom, d: +(w.end - w.start).toFixed(2), at0: index === 0, line: seg.text.slice(0, 160) });
      const from = span === 'before' ? 0 : index; const to = span === 'after' ? seg.words.length - 1 : index;
      if (to - from + 1 >= seg.words.length) { seg.wasKind = seg.kind; seg.kind = 'sound'; seg.noiseBy = s.user; seg.checked = s.user; }
      else {
        seg.removed = (seg.removed || []).concat(seg.words.slice(from, to + 1).map((x, n) => ({ w: x.w, index: from + n, by: s.user })));
        if (to > from) logEvent({ type: 'words-not-said', project: folder, speaker: seg.speaker, span, words: seg.words.slice(from, to + 1).map((x) => ({ w: x.w, p: x.p0 != null ? x.p0 : x.p, bleed: !!x.bleed, faint: !!x.faint })), otherMicLouderBy: seg.otherMicLouderBy != null ? seg.otherMicLouderBy : null, line: seg.text.slice(0, 200) });
        seg.words.splice(from, to - from + 1); seg.start = seg.words[0].start; seg.end = seg.words[seg.words.length - 1].end;
        seg.text = seg.words.map((x) => x.w).join(' '); seg.edits = (seg.edits || 0) + 1;
      }
    } else return { ok: false, error: 'Unknown action.' };
    fs.writeFileSync(file, JSON.stringify(t));
    return { ok: true, seg };
  });

  // "Just a noise": the speech model wrote words for a grunt, cough or game sound. The line stops being speech.
  ipcMain.handle('mumble:noiseLine', (e, { folder, segId, undo }) => {
    const s = readSettings(); if (!s.user) return { ok: false, error: 'Choose who is editing first.' };
    const file = transcriptFile(folder); const t = readJson(file); if (!t) return { ok: false, error: 'No transcript.' };
    const seg = t.segments.find((x) => x.id === segId); if (!seg) return { ok: false, error: 'That line is gone.' };
    if (undo) { if (seg.wasKind) { seg.kind = seg.wasKind; delete seg.wasKind; delete seg.noiseBy; } }
    else if (seg.kind !== 'sound') {
      logEvent({ type: 'line-noise', project: folder, speaker: seg.speaker, otherMicLouderBy: seg.otherMicLouderBy != null ? seg.otherMicLouderBy : null, line: seg.text.slice(0, 200), seconds: +(seg.end - seg.start).toFixed(2), words: seg.words.map((w) => ({ w: w.w, p: w.p0 != null ? w.p0 : w.p, d: +(w.end - w.start).toFixed(2) })) });
      seg.wasKind = seg.kind; seg.kind = 'sound'; seg.noiseBy = s.user; seg.checked = s.user;
    }
    fs.writeFileSync(file, JSON.stringify(t));
    return { ok: true, seg };
  });

  ipcMain.handle('mumble:confirmLine', (e, { folder, segId }) => {
    const s = readSettings(); if (!s.user) return { ok: false, error: 'Choose who is editing first.' };
    const file = transcriptFile(folder); const t = readJson(file); if (!t) return { ok: false, error: 'No transcript.' };
    const seg = t.segments.find((x) => x.id === segId); if (!seg) return { ok: false, error: 'That line is gone.' };
    logEvent({ type: 'line-right', project: folder, speaker: seg.speaker, line: seg.text.slice(0, 200), doubted: seg.words.filter((w) => w.p < TCHECK.otherWordsBelow || w.quiet).map((w) => ({ w: w.w, p: w.p, q: w.quiet ? 1 : 0 })) });
    const v = loadMemory(); let changed = false;
    seg.words.forEach((w) => {
      if (w.p0 == null) w.p0 = w.p;
      if (w.quiet || w.phantom || w.faint) { delete w.quiet; delete w.phantom; delete w.faint; w.p = 1; }
      if (w.p < 0.3) {
        const k = bare(w.w);
        if (k.length > 3 && !['okay', 'yeah', 'whoa'].includes(k)) { learn(v, 'known', seg.speaker, k, trimPunct(w.w), s.user); changed = true; }
        w.p = 1;
      }
      w.p = 1;
    });
    seg.checked = s.user;
    writeJson(file, t); if (changed) { saveMemory(v); syncMemory().catch(() => {}); }
    return { ok: true, seg };
  });

  ipcMain.handle('mumble:toggleKeep', (e, { folder, segId }) => {
    const s = readSettings(); if (!s.user) return { ok: false, error: 'Choose who is editing first.' };
    const t = readJson(transcriptFile(folder)); const seg = t && t.segments.find((x) => x.id === segId); if (!seg) return { ok: false };
    const file = path.join(projectDir(folder), 'plan.json'); const plan = keepsOf(folder);
    const at = (plan.instructions || []).findIndex((i) => i.type === 'keep' && i.added_by === 'mumble' && i.segment === segId);
    let kept = false;
    if (at >= 0) plan.instructions.splice(at, 1);
    else {
      plan.instructions = (plan.instructions || []).concat([{ id: 'keep-' + segId, type: 'keep', locked: true, start: seg.start, end: seg.end,
        segment: segId, added_by: 'mumble', decided_by: s.user, at: new Date().toISOString(), reason: 'Marked must-keep in the transcript: "' + seg.text.slice(0, 80) + '"' }]);
      kept = true;
    }
    writeJson(file, plan);
    return { ok: true, kept, by: s.user };
  });

  // Tags: "this is a recurring bit" / "this is a sound bite". Mumble only records them. A later tool collects and reuses them.
  const tagsFile = (folder) => path.join(projectDir(folder), 'layers', 'tags.json');
  function bitNames() {   // every bit name used in any project on this PC, most used first
    const count = {}; let names = [];
    try { names = fs.readdirSync(readSettings().projectsDir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name); } catch (e) { names = []; }
    names.forEach((n) => { const t = readJson(path.join(readSettings().projectsDir, n, 'layers', 'tags.json')); ((t && t.tags) || []).forEach((x) => { if (x.type === 'bit' && x.name) count[x.name] = (count[x.name] || 0) + 1; }); });
    return Object.keys(count).sort((a, b) => count[b] - count[a]);
  }
  ipcMain.handle('mumble:tags', (e, folder) => ({ ok: true, tags: (readJson(tagsFile(folder)) || {}).tags || [], bitNames: bitNames() }));
  ipcMain.handle('mumble:tag', (e, { folder, segId, type, name }) => {
    const s = readSettings(); if (!s.user) return { ok: false, error: 'Choose who is editing first.' };
    const t = readJson(transcriptFile(folder)); const seg = t && t.segments.find((x) => x.id === segId); if (!seg) return { ok: false, error: 'That line is gone.' };
    const data = readJson(tagsFile(folder)) || { formatVersion: 1, layer: 'tags', addedBy: 'mumble', tags: [] };
    data.tags = (data.tags || []).filter((x) => x.segment !== segId);
    if (type === 'bit' || type === 'soundbite') {
      const clean = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 60);
      if (type === 'bit' && !clean) return { ok: false, error: 'Give the bit a name, so the next time it comes up it gets the same one.' };
      data.tags.push({ segment: segId, type, name: type === 'bit' ? clean : null, speaker: seg.speaker, track: seg.track, start: seg.start, end: seg.end, text: seg.text.slice(0, 300), by: s.user, at: new Date().toISOString() });
      logEvent({ type: 'tag', project: folder, tag: type, name: clean || null, speaker: seg.speaker, line: seg.text.slice(0, 200) });
    }
    writeJson(tagsFile(folder), data);
    return { ok: true, tags: data.tags, bitNames: bitNames() };
  });

  ipcMain.handle('mumble:export', (e, { folder, kind }) => {
    const t = readJson(transcriptFile(folder)); if (!t) return { ok: false, error: 'No transcript.' };
    const dir = path.join(projectDir(folder), 'renders'); fs.mkdirSync(dir, { recursive: true });
    const cap = (n) => n.charAt(0).toUpperCase() + n.slice(1);
    const pad = (n, w) => String(n).padStart(w || 2, '0');
    const stamp = (x, sep) => pad(Math.floor(x / 3600)) + ':' + pad(Math.floor(x % 3600 / 60)) + ':' + pad(Math.floor(x % 60)) + sep + pad(Math.round((x % 1) * 1000) % 1000, 3);
    let out, body;
    if (kind === 'srt') {
      out = path.join(dir, 'transcript.srt');
      body = t.segments.filter((s) => s.kind === 'speech').map((s, i) => (i + 1) + '\r\n' + stamp(s.start, ',') + ' --> ' + stamp(s.end, ',') + '\r\n' + cap(s.speaker) + ': ' + s.text + '\r\n').join('\r\n');
    } else {
      out = path.join(dir, 'transcript.txt');
      body = t.segments.filter((s) => s.kind !== 'bleed').map((s) => '[' + stamp(s.start, '.').slice(0, 8) + '] ' + cap(s.speaker) + ': ' + (s.kind === 'speech' ? s.text : '(' + s.kind + ') ' + s.text)).join('\r\n');
    }
    fs.writeFileSync(out, body);
    shell.showItemInFolder(out);
    return { ok: true, file: out };
  });
};
