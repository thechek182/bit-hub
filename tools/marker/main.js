// Marker - main-process side. One job: find the moments worth keeping and say why. A person keeps or drops each one.
// It reads what Mumble, Listener, Watcher and Claude wrote. It never cuts anything by itself.
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');

const TOOL_VERSION = '0.3.3';
const MEDIA = ['.mp4', '.mkv', '.mov', '.webm', '.m4v', '.wav', '.mp3', '.m4a', '.flac'];

exports.register = function ({ ipcMain, readSettings, writeSettings, readJson }) {
  const dirOf = (folder) => path.join(readSettings().projectsDir, path.basename(String(folder)));
  const L = (folder, f) => path.join(dirOf(folder), 'layers', f);
  const writeJson = (file, data) => { fs.mkdirSync(path.dirname(file), { recursive: true }); const t = file + '.part'; fs.writeFileSync(t, JSON.stringify(data, null, 1)); fs.renameSync(t, file); };
  const logFile = () => path.join(readSettings().projectsDir, '_marker-learning', 'decisions-' + (readSettings().user || 'unknown') + '.jsonl');

  ipcMain.handle('marker:status', () => ({ version: TOOL_VERSION, user: readSettings().user || null, lastProject: readSettings().currentProject || readSettings().markerLastProject || null }));
  ipcMain.handle('marker:remember', (e, folder) => { const s = readSettings(); s.markerLastProject = folder ? path.basename(String(folder)) : null; s.currentProject = s.markerLastProject || s.currentProject || null; writeSettings(s); require('electron').BrowserWindow.getAllWindows().forEach((w) => { if (!w.isDestroyed()) w.webContents.send('project:changed', s.currentProject); }); return { ok: true }; });
  ipcMain.handle('marker:projects', () => {
    const dir = readSettings().projectsDir; const out = []; let names = [];
    try { names = fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name); } catch (e) { return out; }
    for (const n of names) { const meta = readJson(path.join(dir, n, 'project.json')); if (!meta || meta.hidden) continue; const m = readJson(L(n, 'marks.json')); out.push({ folder: n, name: meta.name || n, marks: m ? (m.marks || []).length : 0 }); }
    return out;
  });

  // Build the list of moments from every layer that exists. More layers, better marks.
  function findMarks(folder) {
    const t = readJson(L(folder, 'transcript.json')); if (!t || !Array.isArray(t.segments)) return { error: 'This project has no transcript yet. Run BiT Sense on it first.' };
    const li = readJson(L(folder, 'listener.json')), sc = readJson(L(folder, 'scenes.json')), th = readJson(L(folder, 'threads.json')), tg = readJson(L(folder, 'tags.json'));
    const plan = readJson(path.join(dirOf(folder), 'plan.json')) || {};
    const lines = t.segments.filter((s) => s.kind === 'speech').sort((a, b) => a.start - b.start);
    if (!lines.length) return { error: 'The transcript has no spoken lines.' };
    const raw = [];   // { start, end, why, weight }
    // A moment is a whole exchange, not a shout on its own. Start where the talking that led to it began (the last real pause before),
    // and stop at the next pause. Trevor's first review: 8 of 23 moments "needed their setup", and every trim made one longer.
    const upTo = []; let far = 0; lines.forEach((x, n) => { upTo[n] = far; far = Math.max(far, x.end); });   // latest anyone was still talking before line n
    const around = (a, b, before, after, lead = 0) => {
      let i0 = lines.findIndex((x) => x.end >= a); if (i0 < 0) i0 = lines.length - 1;
      while (i0 > 0 && lines[i0].start - upTo[i0] < 2.0 && a - lines[i0 - 1].start <= Math.max(before, 22)) i0--;
      let i1 = lines.findIndex((x) => x.start > b) - 1; if (i1 < 0) i1 = lines.length - 1; if (i1 < i0) i1 = i0;
      while (i1 + 1 < lines.length && lines[i1 + 1].start - Math.max(lines[i1].end, upTo[i1 + 1]) < 1.5 && lines[i1 + 1].end - b <= Math.max(after, 8)) i1++;
      // What causes a shout is often on screen, not said. So every moment also gets a run-up before it, even through silence.
      const s0 = Math.min(lines[i0].start - 0.2, a - lead), e0 = Math.max(lines[i1].end, upTo[i1 + 1] || 0) + 0.3;
      return [Math.max(0, Math.min(s0, e0 - 8)), e0];
    };
    const ev = (li && li.events) || [];
    // 1. runs of laughter
    const laughs = ev.filter((x) => x.type === 'laugh').sort((a, b) => a.start - b.start);
    for (let i = 0; i < laughs.length; i++) {
      let j = i; while (j + 1 < laughs.length && laughs[j + 1].start - laughs[j].end < 15) j++;
      const both = laughs.slice(i, j + 1).some((x) => x.who.length > 1); const n = j - i + 1;
      if (n >= 2 || both) { const [a, b] = around(laughs[i].start, laughs[j].end, 10, 2, 8); raw.push({ start: a, end: b, why: n >= 2 ? n + ' laughs close together' : 'Both of you laugh', weight: 2 + n + (both ? 2 : 0) }); }
      i = j;
    }
    // 2. the loudest moments
    ev.filter((x) => x.type === 'loud' && x.strength >= 14).forEach((x) => { const [a, b] = around(x.start, x.end, 4, 2, 6); raw.push({ start: a, end: b, why: 'A loud moment (' + (x.who[0] || 'someone') + ')', weight: 2 + (x.strength - 14) / 4 }); });
    // 3. mentions of something outside the game
    ((th && th.threads) || []).filter((x) => x.kind === 'reference').forEach((x) => {
      lines.forEach((ln) => { const low = ln.text.toLowerCase(); if ((x.words || []).some((w) => low.includes(String(w).toLowerCase()))) { const [a, b] = around(ln.start, ln.end, 6, 5); raw.push({ start: a, end: b, why: 'Mentions ' + x.name, weight: 2.5, thread: x.name }); } });
    });
    // 4. what a person already marked in Mumble
    (plan.instructions || []).filter((i) => i.type === 'keep' && i.locked).forEach((i) => { const [a, b] = around(i.start, i.end, 3, 2); raw.push({ start: a, end: b, why: 'Marked must-keep in Mumble', weight: 10 }); });
    ((tg && tg.tags) || []).forEach((x) => { const [a, b] = around(x.start, x.end, 3, 2); raw.push({ start: a, end: b, why: x.type === 'bit' ? 'Tagged as the bit "' + x.name + '"' : 'Tagged as a sound bite', weight: 6 }); });
    // 5. scenes Claude tagged as mattering: the first lines of a "Sets up a joke" scene, since a later line depends on them
    ((sc && sc.scenes) || []).filter((x) => (x.tags || []).includes('Sets up a joke')).forEach((x) => { const [a, b] = around(x.start, Math.min(x.end, x.start + 25), 0, 0); raw.push({ start: a, end: b, why: 'Sets up a joke: ' + x.title, weight: 3 }); });
    // merge what overlaps
    raw.sort((a, b) => a.start - b.start); const merged = [];
    raw.forEach((m) => { const last = merged[merged.length - 1]; if (last && m.start <= last.end + 1.5) { last.end = Math.max(last.end, m.end); last.weight += m.weight; if (!last.why.includes(m.why)) last.why.push(m.why); } else merged.push({ start: m.start, end: m.end, weight: m.weight, why: [m.why] }); });
    const split = [];
    merged.forEach((mm) => {
      if (mm.end - mm.start <= 35) { split.push(mm); return; }
      const inside = lines.filter((x) => x.start >= mm.start - 0.3 && x.end <= mm.end + 0.4); let cuts = [];
      for (let n = 1; n < inside.length; n++) { const gap = inside[n].start - inside[n - 1].end; if (gap >= 1.2) cuts.push({ at: inside[n].start - 0.2, gap }); }
      cuts = cuts.sort((x, y) => y.gap - x.gap).slice(0, Math.ceil((mm.end - mm.start) / 30) - 1).map((x) => x.at).sort((x, y) => x - y);
      let a0 = mm.start; cuts.concat([mm.end]).forEach((cut, n, all) => { if (cut - a0 >= 4) { split.push({ start: a0, end: n === all.length - 1 ? cut : cut - 0.1, weight: mm.weight / all.length, why: mm.why.concat(all.length > 1 ? ['Part ' + (split.filter((s) => s.from === mm).length + 1) + ' of a longer run'] : []), from: mm }); a0 = cut; } });
    });
    merged.length = 0; split.forEach((x) => merged.push(x));
    const sceneAt = (m) => ((sc && sc.scenes) || []).find((x) => x.start <= m && m < x.end);
    return { marks: merged.map((m) => { const s = sceneAt((m.start + m.end) / 2); const said = lines.filter((x) => x.end > m.start && x.start < m.end);
      return { id: 'mark-' + Math.round(m.start * 10), start: +m.start.toFixed(2), end: +m.end.toFixed(2), score: +m.weight.toFixed(1), why: m.why, scene: s ? s.title : null, sceneTags: s ? (s.tags || []) : [],
        text: said.map((x) => (x.speaker ? x.speaker.charAt(0).toUpperCase() + x.speaker.slice(1) : '?') + ': ' + x.text).join('  ').slice(0, 600) }; }),
      used: { laughs: laughs.length, loud: ev.filter((x) => x.type === 'loud').length, scenes: !!sc, threads: !!th, listener: !!li } };
  }

  ipcMain.handle('marker:find', (e, folder) => {
    const s = readSettings(); if (!s.user) return { ok: false, error: 'Choose who is editing in BiT Hub first.' };
    const r = findMarks(folder); if (r.error) return { ok: false, error: r.error };
    const old = {}; (((readJson(L(folder, 'marks.json')) || {}).marks) || []).forEach((m) => { if (m.decision || m.note || m.trimmedBy) old[m.id] = m; });
    const settled = Object.values(old);
    const marks = settled.concat(r.marks.filter((m) => !settled.some((o) => m.start < o.end && m.end > o.start))).sort((a, b) => a.start - b.start).map((m) => (old[m.id] ? Object.assign(m, old[m.id].trimmedBy ? { start: old[m.id].start, end: old[m.id].end, foundStart: old[m.id].foundStart, foundEnd: old[m.id].foundEnd, trimmedBy: old[m.id].trimmedBy, text: old[m.id].text } : {}, { decision: old[m.id].decision, decidedBy: old[m.id].decidedBy, note: old[m.id].note || null, noteBy: old[m.id].noteBy || null }) : m));
    writeJson(L(folder, 'marks.json'), { formatVersion: 1, layer: 'marks', addedBy: 'marker', toolVersion: TOOL_VERSION, created: new Date().toISOString(), runBy: s.user, used: r.used, marks });
    return { ok: true };
  });

  ipcMain.handle('marker:load', (e, folder) => {
    const d = readJson(L(folder, 'marks.json'));
    let recs = []; try { recs = fs.readdirSync(path.join(dirOf(folder), 'source')).filter((f) => MEDIA.includes(path.extname(f).toLowerCase())); } catch (err) { recs = []; }
    const t = readJson(L(folder, 'transcript.json')); const file = t && t.source && recs.includes(path.basename(String(t.source))) ? path.basename(String(t.source)) : recs[0];
    const plan = readJson(path.join(dirOf(folder), 'plan.json')) || {};
    return { ok: true, layer: d, hasTranscript: !!t, mediaUrl: file ? pathToFileURL(path.join(dirOf(folder), 'source', file)).href : null, isVideo: file ? !['.wav', '.mp3', '.m4a', '.flac'].includes(path.extname(file).toLowerCase()) : false,
      sections: (plan.instructions || []).filter((i) => i.type === 'section').map((i) => ({ start: i.start, end: i.end })) };
  });

  // Keep means "this is good material". It goes into the pool that Story Board builds the video from. Nothing is cut here.
  ipcMain.handle('marker:decide', (e, { folder, id, decision }) => {
    const s = readSettings(); if (!s.user) return { ok: false, error: 'Choose who is editing in BiT Hub first.' };
    const d = readJson(L(folder, 'marks.json')); const m = d && (d.marks || []).find((x) => x.id === id); if (!m) return { ok: false, error: 'That moment is gone. Click "Find the moments" again.' };
    m.decision = decision === 'undo' ? null : decision; m.decidedBy = decision === 'undo' ? null : s.user; writeJson(L(folder, 'marks.json'), d);
    try { fs.mkdirSync(path.dirname(logFile()), { recursive: true }); fs.appendFileSync(logFile(), JSON.stringify({ at: new Date().toISOString(), by: s.user, project: folder, decision, seconds: +(m.end - m.start).toFixed(1), score: m.score, why: m.why, scene: m.scene, sceneTags: m.sceneTags, note: m.note || null, text: m.text.slice(0, 300) }) + '\n'); } catch (err) { /* learning log is best effort */ }
    return { ok: true, mark: m };
  });
  // Lengthen or shorten a moment, or leave a note on it for Story Board and the Cutter.
  ipcMain.handle('marker:adjust', (e, { folder, id, start, end, note }) => {
    const s = readSettings(); if (!s.user) return { ok: false, error: 'Choose who is editing in BiT Hub first.' };
    const d = readJson(L(folder, 'marks.json')); const m = d && (d.marks || []).find((x) => x.id === id); if (!m) return { ok: false, error: 'That moment is gone.' };
    if (start != null || end != null) {
      const a = start != null ? Math.max(0, Number(start)) : m.start, b = end != null ? Number(end) : m.end;
      if (!(b - a >= 1)) return { ok: false, error: 'A moment has to be at least a second long.' };
      if (m.foundStart == null) { m.foundStart = m.start; m.foundEnd = m.end; }
      m.start = +a.toFixed(2); m.end = +b.toFixed(2); m.trimmedBy = s.user;
      const t = readJson(L(folder, 'transcript.json')); const said = ((t && t.segments) || []).filter((x) => x.kind === 'speech' && x.end > m.start && x.start < m.end);
      m.text = said.map((x) => (x.speaker ? x.speaker.charAt(0).toUpperCase() + x.speaker.slice(1) : '?') + ': ' + x.text).join('  ').slice(0, 600);
    }
    if (note != null) { m.note = String(note).replace(/\s+/g, ' ').trim().slice(0, 200) || null; m.noteBy = m.note ? s.user : null; }
    writeJson(L(folder, 'marks.json'), d);
    return { ok: true, mark: m };
  });
};
