// Cutter - main-process side. One job: start, stop, keep what is between. Writes "section" instructions to the edit plan.
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');

const TOOL_VERSION = '0.5.1';
const MEDIA = ['.mp4', '.mkv', '.mov', '.webm', '.m4v', '.wav', '.mp3', '.m4a', '.flac'];

exports.register = function ({ ipcMain, readSettings, writeSettings, readJson }) {
  const projectDir = (folder) => path.join(readSettings().projectsDir, path.basename(String(folder)));
  const planFile = (folder) => path.join(projectDir(folder), 'plan.json');
  const writeJson = (file, data) => { const t = file + '.part'; fs.writeFileSync(t, JSON.stringify(data, null, 1)); fs.renameSync(t, file); };
  const recordings = (folder) => { try { return fs.readdirSync(path.join(projectDir(folder), 'source')).filter((f) => MEDIA.includes(path.extname(f).toLowerCase())); } catch (e) { return []; } };

  ipcMain.handle('cutter:status', () => ({ version: TOOL_VERSION, user: readSettings().user || null, lastProject: readSettings().currentProject || readSettings().cutterLastProject || null }));
  ipcMain.handle('cutter:remember', (e, folder) => { const s = readSettings(); s.cutterLastProject = folder ? path.basename(String(folder)) : null; s.currentProject = s.cutterLastProject || s.currentProject || null; writeSettings(s); require('electron').BrowserWindow.getAllWindows().forEach((w) => { if (!w.isDestroyed()) w.webContents.send('project:changed', s.currentProject); }); return { ok: true }; });
  ipcMain.handle('cutter:projects', () => {
    const dir = readSettings().projectsDir; const out = []; let names = [];
    try { names = fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name); } catch (e) { return out; }
    for (const n of names) {
      const meta = readJson(path.join(dir, n, 'project.json')); if (!meta || meta.hidden) continue;
      const plan = readJson(planFile(n)) || {};
      out.push({ folder: n, name: meta.name || n, hasRecording: recordings(n).length > 0, sections: (plan.instructions || []).filter((i) => i.type === 'section').length });
    }
    return out;
  });

  ipcMain.handle('cutter:load', (e, folder) => {
    const recs = recordings(folder); if (!recs.length) return { ok: false, error: 'norecording' };
    const t = readJson(path.join(projectDir(folder), 'layers', 'transcript.json'));
    const file = t && t.source && recs.includes(path.basename(String(t.source))) ? path.basename(String(t.source)) : recs[0];
    const media = path.join(projectDir(folder), 'source', file);
    const plan = readJson(planFile(folder)) || { formatVersion: 1, instructions: [] };
    const listener = readJson(path.join(projectDir(folder), 'layers', 'listener.json'));
    const scenes = readJson(path.join(projectDir(folder), 'layers', 'scenes.json'));
    const threads = readJson(path.join(projectDir(folder), 'layers', 'threads.json'));
    return {
      ok: true, mediaUrl: pathToFileURL(media).href, file, isVideo: !['.wav', '.mp3', '.m4a', '.flac'].includes(path.extname(media).toLowerCase()),
      sections: (plan.instructions || []).filter((i) => i.type === 'section').sort((a, b) => (a.order || 0) - (b.order || 0)).map((i) => ({ start: i.start, end: i.end, by: i.decided_by, part: i.part || null })),
      keeps: (plan.instructions || []).filter((i) => i.type === 'keep' && i.locked).map((i) => ({ start: i.start, end: i.end, segment: i.segment })),
      lines: t && Array.isArray(t.segments) ? t.segments.filter((s) => s.kind === 'speech' || s.kind === 'laugh' || s.kind === 'reaction').map((s) => ({ id: s.id, start: s.start, end: s.end, speaker: s.speaker, kind: s.kind, text: s.text })) : null,
      scenes: scenes && Array.isArray(scenes.scenes) ? scenes.scenes.map((x) => ({ start: x.start, end: x.end, kind: x.kind, title: x.title, onScreen: x.onScreen, tags: Array.isArray(x.tags) ? x.tags : [] })) : null, scenesFrom: scenes ? scenes.addedBy : null,
      threads: threads && Array.isArray(threads.threads) ? threads.threads.map((x) => ({ name: x.name, kind: x.kind || 'game', words: (x.words || []).map((w) => String(w).toLowerCase()) })).filter((x) => x.name && x.words.length) : [],
      deadAir: listener && Array.isArray(listener.events) ? listener.events.filter((x) => x.type === 'deadair').map((x) => ({ start: x.start, end: x.end })) : null
    };
  });

  // Replaces every section in the plan with the list given. Other tools' instructions are left alone.
  ipcMain.handle('cutter:save', (e, { folder, sections }) => {
    const s = readSettings(); if (!s.user) return { ok: false, error: 'Choose who is editing in BiT Hub first.' };
    if (!fs.existsSync(path.join(projectDir(folder), 'project.json'))) return { ok: false, error: 'That project could not be found.' };
    const plan = readJson(planFile(folder)) || { formatVersion: 1, instructions: [] };
    const old = (plan.instructions || []).filter((i) => i.type === 'section');
    // When the parts came from Story Board they are in the episode's order, which is not recording order (a tease from the end can come first).
    // Then the order and the section names are kept exactly as they arrive. Only a plain Cutter list is sorted by time and joined up.
    const boardOrder = (sections || []).some((x) => x.part);
    const clean = (sections || []).map((x) => ({ start: Math.max(0, +(+x.start).toFixed(2)), end: +(+x.end).toFixed(2), part: x.part || null })).filter((x) => Number.isFinite(x.start) && Number.isFinite(x.end) && x.end - x.start >= 0.1);
    if (!boardOrder) clean.sort((a, b) => a.start - b.start);
    const merged = [];
    clean.forEach((x) => { const last = merged[merged.length - 1]; if (!boardOrder && last && x.start <= last.end) last.end = Math.max(last.end, x.end); else merged.push(x); });
    const now = new Date().toISOString();
    const made = merged.map((x, n) => {
      const same = old.find((o) => o.start === x.start && o.end === x.end);   // keep the name of whoever first made an unchanged section
      const o = { id: 'section-' + String(n + 1).padStart(3, '0'), type: 'section', start: x.start, end: x.end, added_by: same ? same.added_by : 'cutter', decided_by: same ? same.decided_by : s.user, at: same ? same.at : now,
        reason: same ? same.reason : 'Kept in the Cutter' };
      if (boardOrder) { o.order = n + 1; o.part = x.part || 'Added in the Cutter'; if (!same) o.changed_in = 'cutter'; else if (same.changed_in) o.changed_in = same.changed_in; }
      return o;
    });
    plan.instructions = (plan.instructions || []).filter((i) => i.type !== 'section').concat(made);
    writeJson(planFile(folder), plan);
    return { ok: true, sections: made.map((i) => ({ start: i.start, end: i.end, by: i.decided_by, part: i.part || null })) };
  });
};
