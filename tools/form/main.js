// BiT Form - main-process side. The conductor of the Shape section.
// It does no shaping itself. It reads what Story Board, Marker, Cutter and Assembler have written and says what happens next, and who does it.
const path = require('path');
const fs = require('fs');

const TOOL_VERSION = '0.1.2';
const MEDIA = ['.mp4', '.mkv', '.mov', '.webm', '.m4v'];

exports.register = function ({ ipcMain, readSettings, writeSettings, readJson }) {
  const dirOf = (folder) => path.join(readSettings().projectsDir, path.basename(String(folder)));
  const when = (f) => { try { return fs.statSync(f).mtimeMs; } catch (e) { return 0; } };

  ipcMain.handle('form:status', () => ({ version: TOOL_VERSION, user: readSettings().user || null, lastProject: readSettings().currentProject || null }));
  ipcMain.handle('form:remember', (e, folder) => { const s = readSettings(); s.currentProject = folder ? path.basename(String(folder)) : s.currentProject || null; writeSettings(s); require('electron').BrowserWindow.getAllWindows().forEach((w) => { if (!w.isDestroyed()) w.webContents.send('project:changed', s.currentProject); }); return { ok: true }; });
  ipcMain.handle('form:projects', () => {
    const dir = readSettings().projectsDir; const out = []; let names = [];
    try { names = fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name); } catch (e) { return out; }
    for (const n of names) { const meta = readJson(path.join(dir, n, 'project.json')); if (meta && !meta.hidden) out.push({ folder: n, name: meta.name || n }); }
    return out;
  });

  function state(folder) {
    const P = dirOf(folder); const L = (f) => path.join(P, 'layers', f);
    const b = readJson(L('storyboard.json')); const board = b && b.formatVersion === 2 ? b : null;
    const mk = readJson(L('marks.json')); const marks = (mk && mk.marks) || [];
    const plan = readJson(path.join(P, 'plan.json')); const sent = ((plan && plan.instructions) || []).filter((i) => i.type === 'section' && i.added_by === 'story board');
    let newest = 0, renders = 0; try { fs.readdirSync(path.join(P, 'renders')).filter((f) => MEDIA.includes(path.extname(f).toLowerCase()) && !/\.part\./.test(f)).forEach((f) => { renders++; newest = Math.max(newest, when(path.join(P, 'renders', f))); }); } catch (e) { /* no renders yet */ }
    const dir = (board && board.direction) || {}; const secs = (board && board.sections) || [];
    return {
      ok: true, transcriptAt: when(L('transcript.json')), scenes: fs.existsSync(L('scenes.json')),
      board: board ? { at: when(L('storyboard.json')), sections: secs.length, toMake: secs.filter((s) => s.from == null).length, goal: board.goal || null, draftedBy: board.draftedBy || null,
        direction: dir.kind || dir.point || (dir.entries || []).some((x) => x.by !== 'claude') ? [dir.kind, ((dir.entries || []).length ? dir.entries.length + ((dir.entries || []).length === 1 ? ' note' : ' notes') + ' on the direction' : dir.point)].filter(Boolean).join('. ') : null, proposal: !!dir.proposal || (dir.entries || []).some((x) => x.by === 'claude'),
        stale: (Date.parse(dir.changedAt || '') || 0) > (Date.parse(board.shapedAt || '') || 0),
        fittedAt: board.fitted ? Date.parse(board.fitted.at) || 0 : 0, reasons: secs.reduce((n, s) => n + Object.keys(s.why || {}).length, 0),
        picked: secs.reduce((n, s) => n + (s.added || []).length + (s.must || []).length, 0),
        ideasOpen: (board.ideas || []).filter((i) => i.status === 'open').length, ideasUsed: (board.ideas || []).filter((i) => i.status === 'yes').length } : null,
      marks: marks.length ? { at: when(L('marks.json')), found: marks.length, kept: marks.filter((m) => m.decision === 'keep').length } : null,
      sent: sent.length ? { at: when(path.join(P, 'plan.json')), clips: sent.length, seconds: sent.reduce((n, i) => n + (i.end - i.start), 0) } : null,
      renders: { count: renders, newest }
    };
  }
  ipcMain.handle('form:state', (e, folder) => state(folder));
  // For the hub: one word on where the Shape section stands for this project.
  ipcMain.handle('form:summary', (e, folder) => {
    if (!folder || !fs.existsSync(path.join(dirOf(folder), 'project.json'))) return { state: 'none' };
    const d = state(folder); if (!d.transcriptAt) return { state: 'none', text: '' };
    const B = d.board, M = d.marks;
    if (!B || !M || M.at < d.transcriptAt - 1000) return { state: 'run', text: 'Ready to be run' };
    if (B.goal && !B.reasons && (!B.fittedAt || M.at > B.fittedAt + 1000)) return { state: 'run', text: 'Ready to be run' };
    if (!B.direction) return { state: 'you', text: 'Needs the direction' };
    if (!B.reasons || B.stale) return { state: 'claude', text: 'Waiting on Claude' };
    if (B.ideasOpen) return { state: 'you', text: B.ideasOpen + ' ideas to answer' };
    if (!d.sent || d.sent.at < B.at - 1000) return { state: 'you', text: 'Ready to send' };
    if (d.renders.newest < d.sent.at) return { state: 'you', text: 'Ready to make' };
    return { state: 'done', text: 'Up to date' };
  });
};
