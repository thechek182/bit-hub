// BiT Sense - main-process side. The conductor: it runs no engine of its own. It reports what Mumble, Listener and Watcher
// have done for a project, so its screen can run them in the right order.
const path = require('path');
const fs = require('fs');

const TOOL_VERSION = '0.4.0';
const MEDIA = ['.mp4', '.mkv', '.mov', '.webm', '.m4v'];

exports.register = function ({ ipcMain, readSettings, writeSettings, readJson }) {
  const dirOf = (folder) => path.join(readSettings().projectsDir, path.basename(String(folder)));
  const when = (f) => { try { return fs.statSync(f).mtimeMs; } catch (e) { return 0; } };
  ipcMain.handle('sense:status', () => ({ version: TOOL_VERSION, user: readSettings().user || null, lastProject: readSettings().currentProject || readSettings().senseLastProject || null }));
  ipcMain.handle('sense:remember', (e, folder) => { const s = readSettings(); s.senseLastProject = folder ? path.basename(String(folder)) : null; s.currentProject = s.senseLastProject || s.currentProject || null; writeSettings(s); require('electron').BrowserWindow.getAllWindows().forEach((w) => { if (!w.isDestroyed()) w.webContents.send('project:changed', s.currentProject); }); return { ok: true }; });
  ipcMain.handle('sense:projects', () => {
    const dir = readSettings().projectsDir; const out = []; let names = [];
    try { names = fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name); } catch (e) { return out; }
    for (const n of names) { const meta = readJson(path.join(dir, n, 'project.json')); if (meta && !meta.hidden) out.push({ folder: n, name: meta.name || n }); }
    return out;
  });
  // The question list: everything the three tools were unsure of, in one place, with the answers recorded against it.
  // Rebuilt each time from the layers. Answers already given (by Claude or a person) are kept.
  const bare = (w) => String(w).toLowerCase().replace(/[^a-z0-9']/g, '');
  ipcMain.handle('sense:questions', (e, folder) => {
    const L = path.join(dirOf(folder), 'layers'); const file = path.join(L, 'questions.json');
    const t = readJson(path.join(L, 'transcript.json')), w = readJson(path.join(L, 'watcher.json'));
    const words = readJson(path.join(L, 'screen-words.json')), scenes = readJson(path.join(L, 'scenes.json'));
    const old = {}; (((readJson(file) || {}).questions) || []).forEach((q) => { old[q.id] = q; });
    const onScreen = {}; ((words && words.words) || []).forEach((x) => String(x.text).split(/\s+/).forEach((p) => { const k = bare(p); if (k.length >= 3) onScreen[k] = x; }));
    const sc = (scenes && scenes.scenes) || []; const sceneAt = (m) => sc.find((x) => x.start <= m && m < x.end);
    const out = []; const add = (q) => out.push(q);
    if (w && !words) add({ id: 'screen-words', from: 'mumble', at: 0, ask: 'Nobody has read the screen yet. Which names and labels are written on screen?' });
    if (w && !scenes) add({ id: 'scene-log', from: 'watcher', at: 0, ask: 'There is no scene log yet. What is on screen from start to finish?' });
    sc.filter((x) => x.kind === 'unclear').forEach((x) => add({ id: 'scene-unclear-' + Math.round(x.start), from: 'watcher', at: x.start, end: x.end, ask: 'This scene could not be understood: ' + x.onScreen }));
    ((w && w.quiet) || []).forEach((g) => {
      const secs = Math.round(g.end - g.start); const here = sceneAt((g.start + g.end) / 2);
      if (g.picture !== 'moving') add({ id: 'watcher-quiet-' + Math.round(g.start), from: 'listener', at: g.start, end: g.end, ask: 'Nobody talks for ' + secs + ' seconds and the screen looks ' + g.picture + '. Is anything happening?',
        auto: here && here.kind !== 'unclear' ? { answer: 'Scene: ' + here.title + '. ' + here.onScreen, evidence: 'the scene log' } : null });
      else if (secs >= 8) add({ id: 'scene-quiet-' + Math.round(g.start), from: 'listener', at: g.start, end: g.end, ask: 'Nobody talks for ' + secs + ' seconds. What is on screen?',
        auto: here && here.kind !== 'unclear' ? { answer: 'Scene: ' + here.title + '. ' + here.onScreen, evidence: 'the scene log' } : null });
    });
    let n = 0;
    ((t && t.segments) || []).forEach((seg) => {
      if (seg.kind !== 'speech' || seg.checked || n >= 80) return;
      const doubt = seg.words.find((x, i) => !x.ok && !x.by && !x.bleed && bare(x.w).length >= 3 && (x.faint || x.phantom || x.p < (i === 0 ? 0.08 : 0.15)));
      if (!doubt) return; n++;
      const hit = onScreen[bare(doubt.w)];
      add({ id: 'mumble-' + seg.id, from: 'mumble', at: seg.start, end: seg.end, ask: 'Mumble is not sure of "' + doubt.w.replace(/[.,!?]+$/, '') + '" in ' + (seg.speaker || 'someone') + '\'s line: "' + seg.text.slice(0, 140) + '"',
        auto: hit ? { answer: 'That word is written on screen (' + hit.where + ').', evidence: 'screen words' } : null });
    });
    const questions = out.map((q) => {
      const was = old[q.id]; const auto = q.auto; delete q.auto;
      if (was && was.status && was.status !== 'open' && was.answeredBy !== 'bit sense') return Object.assign(q, { status: was.status, answer: was.answer || null, evidence: was.evidence || null, answeredBy: was.answeredBy || null });
      if (auto) return Object.assign(q, { status: 'answered', answer: auto.answer, evidence: auto.evidence, answeredBy: 'bit sense' });
      return Object.assign(q, { status: 'open', answer: null, evidence: null, answeredBy: null });
    }).sort((a, b) => a.at - b.at);
    try { fs.mkdirSync(L, { recursive: true }); fs.writeFileSync(file + '.part', JSON.stringify({ formatVersion: 1, layer: 'questions', addedBy: 'bit sense', updated: new Date().toISOString(), questions }, null, 1)); fs.renameSync(file + '.part', file); } catch (err) { /* read-only folder: still show them */ }
    return { ok: true, questions };
  });
  // For the hub: can BiT Sense do something for this project right now?
  ipcMain.handle('sense:summary', (e, folder) => {
    if (!folder || !fs.existsSync(path.join(dirOf(folder), 'project.json'))) return { state: 'none' };
    const L = path.join(dirOf(folder), 'layers'); const at = (f) => when(path.join(L, f));
    let recs = []; try { recs = fs.readdirSync(path.join(dirOf(folder), 'source')).filter((f) => MEDIA.includes(path.extname(f).toLowerCase())); } catch (err) { recs = []; }
    const t = at('transcript.json'), li = at('listener.json'), w = at('watcher.json');
    const wj = w ? readJson(path.join(L, 'watcher.json')) : null; const sawListener = !!(wj && (wj.quiet || []).length);
    const moDone = !!(readJson(path.join(L, 'motion.json')) || {}).done;
    const run = (recs.length && w && !moDone) || (recs.length && !w) || (t && (!li || li < t - 1000)) || (li && (!w || w < li - 1000 || !sawListener));
    if (run) return { state: 'run', text: 'Ready to be run' };
    const looks = (((readJson(path.join(L, 'look-requests.json')) || {}).requests) || []).filter((r) => !r.done).length;
    if (looks) return { state: 'run', text: 'Closer looks waiting' };
    if (w && (!at('screen-words.json') || !at('scenes.json'))) return { state: 'claude', text: 'Waiting on Claude' };
    if (recs.length && !t) return { state: 'you', text: 'Mumble needs you' };
    return { state: w ? 'done' : 'none', text: w ? 'Up to date' : '' };
  });
  ipcMain.handle('sense:state', (e, folder) => {
    const L = path.join(dirOf(folder), 'layers');
    let recs = []; try { recs = fs.readdirSync(path.join(dirOf(folder), 'source')).filter((f) => MEDIA.includes(path.extname(f).toLowerCase())); } catch (err) { recs = []; }
    const t = readJson(path.join(L, 'transcript.json')), li = readJson(path.join(L, 'listener.json')), w = readJson(path.join(L, 'watcher.json'));
    const words = readJson(path.join(L, 'screen-words.json')), scenes = readJson(path.join(L, 'scenes.json'));
    const speech = t && Array.isArray(t.segments) ? t.segments.filter((s) => s.kind === 'speech') : [];
    const mo = readJson(path.join(L, 'motion.json'));
    return {
      motion: !!(mo && mo.done),
      ok: true, recording: recs[0] || null,
      transcript: t ? { at: when(path.join(L, 'transcript.json')), lines: speech.length, words: speech.reduce((n, s) => n + s.words.length, 0), checked: speech.filter((s) => s.checked).length } : null,
      listener: li ? { at: when(path.join(L, 'listener.json')), counts: (li.summary || {}).counts || {} } : null,
      watcher: w ? { at: when(path.join(L, 'watcher.json')), stills: (w.summary || {}).stills || 0, quiet: (w.quiet || []).length, sawListener: (w.quiet || []).length > 0 || (w.stills || []).some((s) => s.why.includes('laugh') || s.why.includes('loud')) } : null,
      screenWords: words ? { at: when(path.join(L, 'screen-words.json')), count: (words.words || []).length, by: words.addedBy || null, sample: (words.words || []).slice(0, 8).map((x) => x.text) } : null,
      pendingLooks: (((readJson(path.join(L, 'look-requests.json')) || {}).requests) || []).filter((r) => !r.done).length,
      scenes: scenes ? { at: when(path.join(L, 'scenes.json')), count: (scenes.scenes || []).length, by: scenes.addedBy || null } : null
    };
  });
};
