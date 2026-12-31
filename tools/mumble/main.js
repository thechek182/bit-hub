// Mumble - main-process side. Runs the engine, reads and writes the transcript layer.
const path = require('path');
const fs = require('fs');
const { spawn, spawnSync } = require('child_process');
const { pathToFileURL } = require('url');

const TOOL_VERSION = '0.1.0';
const MEDIA = ['.mp4', '.mkv', '.mov', '.webm', '.m4v', '.wav', '.mp3', '.m4a', '.flac'];
const ROLES = ['trevor', 'brandon', 'amanda', 'game', 'mix', 'ignore'];
const PEOPLE = ['trevor', 'brandon', 'amanda'];

exports.register = function ({ app, ipcMain, shell, readSettings, writeSettings, readJson }) {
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

  let busy = null;      // the running engine process, if any
  let busyKind = null;  // 'setup' or 'run'
  let cancelled = false;

  function send(e, channel, data) { if (!e.sender.isDestroyed()) e.sender.send(channel, data); }

  // Run a command, passing each output line to onLine. Resolves with the exit code.
  function run(cmd, args, onLine, track) {
    return new Promise((resolve) => {
      let child;
      try { child = spawn(cmd, args, { windowsHide: true }); } catch (err) { onLine('Could not start: ' + err.message); return resolve(1); }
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
    return { version: TOOL_VERSION, engineReady: !!(ready && fs.existsSync(venvPython())), engine: ready, busy: busyKind, user: readSettings().user, roles: ROLES };
  });

  ipcMain.handle('mumble:setup', async (e) => {
    if (busyKind) return { ok: false, error: 'Mumble is already busy.' };
    busyKind = 'setup';
    const log = (line) => send(e, 'mumble:log', line);
    try {
      const py = findPython();
      if (!py) return { ok: false, code: 'nopython', error: 'Mumble needs Python (version 3.9 to 3.13) on this PC, and could not find it.' };
      log('Found Python ' + py.version + '.');
      fs.mkdirSync(engineHome(), { recursive: true });
      try { fs.unlinkSync(readyFile()); } catch (err) { /* first setup */ }
      if (!fs.existsSync(venvPython())) {
        log('Making a private workspace for the engine...');
        if (await run(py.cmd, [...py.pre, '-m', 'venv', path.join(engineHome(), 'venv')], log) !== 0) return { ok: false, error: 'Could not create the engine workspace.' };
      }
      log('Updating the installer...');
      await run(venvPython(), ['-m', 'pip', 'install', '--upgrade', 'pip', '--quiet', '--disable-pip-version-check'], log);
      log('Installing the speech engine. This is the long step...');
      if (await run(venvPython(), ['-m', 'pip', 'install', 'faster-whisper==1.2.1', '--disable-pip-version-check'], log) !== 0) return { ok: false, error: 'The speech engine did not install. The text above says why.' };
      const gpu = hasNvidia();
      if (gpu) {
        log('Found a graphics card: ' + gpu + '. Installing what it needs...');
        if (await run(venvPython(), ['-m', 'pip', 'install', 'nvidia-cublas-cu12', 'nvidia-cudnn-cu12', '--disable-pip-version-check'], log) !== 0) log('The graphics card add-on did not install. Mumble will use the processor.');
      } else log('No NVIDIA graphics card found. Mumble will use the processor.');
      log('Checking the engine...');
      const r = await engine(['check']);
      const check = r.events.find((x) => x.event === 'check');
      if (!r.ok || !check) return { ok: false, error: 'The engine installed but did not start: ' + (r.error || 'no answer') };
      writeJson(readyFile(), { at: new Date().toISOString(), toolVersion: TOOL_VERSION, python: py.version, gpuName: gpu, gpuCount: check.gpuCount, fasterWhisper: check.fasterWhisper });
      log('Mumble is ready.');
      return { ok: true };
    } finally { busyKind = null; }
  });

  ipcMain.handle('mumble:projects', () => {
    const dir = readSettings().projectsDir; const out = [];
    let names = [];
    try { names = fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name); } catch (e) { return out; }
    for (const n of names) {
      const meta = readJson(path.join(dir, n, 'project.json')); if (!meta) continue;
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
    const corr = path.join(engineHome(), 'corrections.json');
    writeJson(corr, (readJson(vocabFile()) || { corrections: [] }).corrections || []);
    const out = transcriptFile(opts.folder);
    if (fs.existsSync(out)) { try { fs.copyFileSync(out, out.replace(/\.json$/, '.previous.json')); } catch (err) { /* keep going */ } }
    busyKind = 'run'; cancelled = false;
    try {
      const args = ['transcribe', '--input', input, '--tracks', voices.map((i) => i + ':' + roles[i]).join(','), '--out', out,
        '--model', model, '--vocab', String(opts.vocab || ''), '--corrections', corr, '--by', s.user];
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
  ipcMain.handle('mumble:load', (e, folder) => {
    const t = readJson(transcriptFile(folder));
    if (!t || t.formatVersion !== 2 || !Array.isArray(t.segments)) return { ok: false };
    const plan = keepsOf(folder);
    const kept = {};
    (plan.instructions || []).forEach((i) => { if (i.type === 'keep' && i.locked && i.added_by === 'mumble' && i.segment) kept[i.segment] = i.decided_by; });
    const media = path.join(projectDir(folder), 'source', path.basename(String(t.source || '')));
    return { ok: true, transcript: t, kept, mediaUrl: fs.existsSync(media) ? pathToFileURL(media).href : null,
      isVideo: !['.wav', '.mp3', '.m4a', '.flac'].includes(path.extname(media).toLowerCase()) };
  });

  ipcMain.handle('mumble:editWord', (e, { folder, segId, index, to }) => {
    const s = readSettings(); if (!s.user) return { ok: false, error: 'Choose who is editing first.' };
    const file = transcriptFile(folder); const t = readJson(file); if (!t) return { ok: false, error: 'No transcript.' };
    const seg = t.segments.find((x) => x.id === segId); if (!seg || !seg.words[index]) return { ok: false, error: 'That word is gone.' };
    const word = seg.words[index]; const from = word.w; const next = String(to || '').replace(/\s+/g, ' ').trim().slice(0, 80);
    if (next === from) return { ok: true, seg };
    if (!next) seg.words.splice(index, 1);
    else { if (!word.was) word.was = from; word.w = next; word.p = 1; word.by = s.user; delete word.auto; }
    seg.text = seg.words.map((w) => w.w).join(' ');
    seg.edits = (seg.edits || []).concat([{ by: s.user, at: new Date().toISOString(), from, to: next }]);
    writeJson(file, t);
    // Remember single-word fixes so the same mistake is corrected automatically next time.
    const bare = (w) => w.toLowerCase().replace(/[^a-z0-9']/g, '');
    let remembered = false;
    if (next && !/\s/.test(next) && bare(from) && bare(from) !== bare(next)) {
      const v = readJson(vocabFile()) || { formatVersion: 1, corrections: [] };
      const right = next.replace(/^[^A-Za-z0-9']+|[^A-Za-z0-9']+$/g, '');
      const hit = v.corrections.find((c) => c.wrong === bare(from));
      if (hit) { hit.right = right; hit.count = (hit.count || 1) + 1; hit.by = s.user; }
      else v.corrections.push({ wrong: bare(from), right, by: s.user, at: new Date().toISOString(), count: 1 });
      writeJson(vocabFile(), v); remembered = true;
    }
    return { ok: true, seg, remembered };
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
      body = t.segments.map((s) => '[' + stamp(s.start, '.').slice(0, 8) + '] ' + cap(s.speaker) + ': ' + (s.kind === 'speech' ? s.text : '(' + s.kind + ') ' + s.text)).join('\r\n');
    }
    fs.writeFileSync(out, body);
    shell.showItemInFolder(out);
    return { ok: true, file: out };
  });
};
