// BiT Hub - the only bridge between the screens and the PC
const { contextBridge, ipcRenderer, webUtils } = require('electron');
contextBridge.exposeInMainWorld('hub', {
  info: () => ipcRenderer.invoke('hub:info'),
  setUser: (u) => ipcRenderer.invoke('hub:setUser', u),
  checkUpdate: (fresh) => ipcRenderer.invoke('hub:checkUpdate', !!fresh),
  restart: () => ipcRenderer.invoke('hub:restart'),
  currentProject: () => ipcRenderer.invoke('project:current'),
  setCurrentProject: (folder) => ipcRenderer.invoke('project:setCurrent', folder),
  onProjectChanged: (fn) => ipcRenderer.on('project:changed', (e, f) => fn(f)),
  handbook: () => ipcRenderer.invoke('handbook:get'),
  openHandbook: () => ipcRenderer.invoke('handbook:open'),
  published: () => ipcRenderer.invoke('hub:published'),
  publish: () => ipcRenderer.invoke('hub:publish'),
  onPublishLog: (fn) => ipcRenderer.on('hub:publishLog', (e, line) => fn(line)),
  chooseProjectsDir: () => ipcRenderer.invoke('hub:chooseProjectsDir'),
  assembler: {
    status: () => ipcRenderer.invoke('assembler:status'),
    remember: (folder) => ipcRenderer.invoke('assembler:remember', folder),
    projects: () => ipcRenderer.invoke('assembler:projects'),
    load: (folder) => ipcRenderer.invoke('assembler:load', folder),
    run: (folder) => ipcRenderer.invoke('assembler:run', folder),
    cancel: () => ipcRenderer.invoke('assembler:cancel'),
    showRender: (o) => ipcRenderer.invoke('assembler:showRender', o),
    onProgress: (fn) => ipcRenderer.on('assembler:progress', (e, m) => fn(m))
  },
  storyboard: {
    status: () => ipcRenderer.invoke('storyboard:status'),
    remember: (folder) => ipcRenderer.invoke('storyboard:remember', folder),
    projects: () => ipcRenderer.invoke('storyboard:projects'),
    load: (folder) => ipcRenderer.invoke('storyboard:load', folder),
    draft: (folder, say) => ipcRenderer.invoke('storyboard:draft', folder, say),
    save: (o) => ipcRenderer.invoke('storyboard:save', o),
    fit: (folder) => ipcRenderer.invoke('storyboard:fit', folder),
    attach: (o) => ipcRenderer.invoke('storyboard:attach', o),
    stills: (folder) => ipcRenderer.invoke('storyboard:stills', folder),
    detach: (o) => ipcRenderer.invoke('storyboard:detach', o),
    send: (folder, force) => ipcRenderer.invoke('storyboard:send', folder, force)
  },
  marker: {
    status: () => ipcRenderer.invoke('marker:status'),
    remember: (folder) => ipcRenderer.invoke('marker:remember', folder),
    projects: () => ipcRenderer.invoke('marker:projects'),
    load: (folder) => ipcRenderer.invoke('marker:load', folder),
    find: (folder) => ipcRenderer.invoke('marker:find', folder),
    decide: (o) => ipcRenderer.invoke('marker:decide', o),
    adjust: (o) => ipcRenderer.invoke('marker:adjust', o)
  },
  form: {
    status: () => ipcRenderer.invoke('form:status'),
    remember: (folder) => ipcRenderer.invoke('form:remember', folder),
    projects: () => ipcRenderer.invoke('form:projects'),
    state: (folder) => ipcRenderer.invoke('form:state', folder),
    summary: (folder) => ipcRenderer.invoke('form:summary', folder)
  },
  text: {
    status: () => ipcRenderer.invoke('text:status'),
    remember: (folder) => ipcRenderer.invoke('text:remember', folder),
    projects: () => ipcRenderer.invoke('text:projects'),
    load: (folder) => ipcRenderer.invoke('text:load', folder),
    begin: (o) => ipcRenderer.invoke('text:begin', o),
    frame: (o) => ipcRenderer.invoke('text:frame', o),
    finish: (o) => ipcRenderer.invoke('text:finish', o),
    show: (o) => ipcRenderer.invoke('text:show', o)
  },
  sense: {
    status: () => ipcRenderer.invoke('sense:status'),
    remember: (folder) => ipcRenderer.invoke('sense:remember', folder),
    projects: () => ipcRenderer.invoke('sense:projects'),
    state: (folder) => ipcRenderer.invoke('sense:state', folder),
    questions: (folder) => ipcRenderer.invoke('sense:questions', folder),
    summary: (folder) => ipcRenderer.invoke('sense:summary', folder)
  },
  cutter: {
    status: () => ipcRenderer.invoke('cutter:status'),
    remember: (folder) => ipcRenderer.invoke('cutter:remember', folder),
    projects: () => ipcRenderer.invoke('cutter:projects'),
    load: (folder) => ipcRenderer.invoke('cutter:load', folder),
    save: (o) => ipcRenderer.invoke('cutter:save', o)
  },
  watcher: {
    status: () => ipcRenderer.invoke('watcher:status'),
    remember: (folder) => ipcRenderer.invoke('watcher:remember', folder),
    projects: () => ipcRenderer.invoke('watcher:projects'),
    load: (folder) => ipcRenderer.invoke('watcher:load', folder),
    run: (folder) => ipcRenderer.invoke('watcher:run', folder),
    cancel: () => ipcRenderer.invoke('watcher:cancel'),
    showStills: (folder) => ipcRenderer.invoke('watcher:showStills', folder),
    look: (folder) => ipcRenderer.invoke('watcher:look', folder),
    motion: (folder) => ipcRenderer.invoke('watcher:motion', folder),
    onMotion: (fn) => ipcRenderer.on('watcher:motionProgress', (e, m) => fn(m)),
    onProgress: (fn) => ipcRenderer.on('watcher:progress', (e, m) => fn(m))
  },
  listener: {
    status: () => ipcRenderer.invoke('listener:status'),
    remember: (folder) => ipcRenderer.invoke('listener:remember', folder),
    projects: () => ipcRenderer.invoke('listener:projects'),
    load: (folder) => ipcRenderer.invoke('listener:load', folder),
    run: (folder) => ipcRenderer.invoke('listener:run', folder),
    cancel: () => ipcRenderer.invoke('listener:cancel'),
    onProgress: (fn) => ipcRenderer.on('listener:progress', (e, m) => fn(m))
  },
  mumble: {
    status: () => ipcRenderer.invoke('mumble:status'),
    setup: () => ipcRenderer.invoke('mumble:setup'),
    openPythonSite: () => ipcRenderer.invoke('mumble:openPythonSite'),
    projects: () => ipcRenderer.invoke('mumble:projects'),
    remember: (folder) => ipcRenderer.invoke('mumble:remember', folder),
    probe: (o) => ipcRenderer.invoke('mumble:probe', o),
    run: (o) => ipcRenderer.invoke('mumble:run', o),
    cancel: () => ipcRenderer.invoke('mumble:cancel'),
    load: (folder) => ipcRenderer.invoke('mumble:load', folder),
    voices: (folder) => ipcRenderer.invoke('mumble:voices', folder),
    editLine: (o) => ipcRenderer.invoke('mumble:editLine', o),
    confirmLine: (o) => ipcRenderer.invoke('mumble:confirmLine', o),
    noiseLine: (o) => ipcRenderer.invoke('mumble:noiseLine', o),
    wordAction: (o) => ipcRenderer.invoke('mumble:wordAction', o),
    spot: (o) => ipcRenderer.invoke('mumble:spot', o),
    tags: (folder) => ipcRenderer.invoke('mumble:tags', folder),
    tag: (o) => ipcRenderer.invoke('mumble:tag', o),
    wordCheck: (folder) => ipcRenderer.invoke('mumble:wordCheck', folder),
    wordAnswer: (o) => ipcRenderer.invoke('mumble:wordAnswer', o),
    sync: () => ipcRenderer.invoke('mumble:sync'),
    memory: () => ipcRenderer.invoke('mumble:memory'),
    openLearning: () => ipcRenderer.invoke('mumble:openLearning'),
    learned: () => ipcRenderer.invoke('mumble:learned'),
    forget: (id) => ipcRenderer.invoke('mumble:forget', id),
    toggleKeep: (o) => ipcRenderer.invoke('mumble:toggleKeep', o),
    export: (o) => ipcRenderer.invoke('mumble:export', o),
    onLog: (cb) => { const f = (e, d) => cb(d); ipcRenderer.on('mumble:log', f); return () => ipcRenderer.removeListener('mumble:log', f); },
    onProgress: (cb) => { const f = (e, d) => cb(d); ipcRenderer.on('mumble:progress', f); return () => ipcRenderer.removeListener('mumble:progress', f); }
  },
  crewStatus: () => ipcRenderer.invoke('crew:status'),
  crewSetPass: (p) => ipcRenderer.invoke('crew:setPass', p),
  crewForgetPass: () => ipcRenderer.invoke('crew:forgetPass'),
  crewSync: (since) => ipcRenderer.invoke('crew:sync', since),
  crewSend: (text) => ipcRenderer.invoke('crew:send', text),
  listProjects: (showHidden) => ipcRenderer.invoke('projects:list', !!showHidden),
  removeProject: (folder) => ipcRenderer.invoke('projects:remove', folder),
  unhideProject: (folder) => ipcRenderer.invoke('projects:unhide', folder),
  createProject: (name) => ipcRenderer.invoke('projects:create', name),
  openProject: (folder) => ipcRenderer.invoke('projects:open', folder),
  addRecording: (folder, file) => ipcRenderer.invoke('projects:addRecording', folder, file ? webUtils.getPathForFile(file) : null),
  shareProject: (folder) => ipcRenderer.invoke('projects:share', folder),
  openShared: (file) => ipcRenderer.invoke('projects:openShared', file ? webUtils.getPathForFile(file) : null),
  onCopyProgress: (fn) => ipcRenderer.on('projects:copyProgress', (e, p) => fn(p)),
  openTool: (id) => ipcRenderer.invoke('tools:open', id),
  listTools: () => ipcRenderer.invoke('tools:list'),
  changelog: () => ipcRenderer.invoke('changelog:get')
});

// When the current project changes anywhere, every open tool window follows, unless it is in the middle of a job.
ipcRenderer.on('project:changed', (e, folder) => {
  const sel = document.querySelector('.tw-pick select'); if (!sel || !folder || sel.value === folder) return;
  const busy = [...document.querySelectorAll('.mm-progress')].some((b) => !b.hidden && b.offsetParent !== null);
  if (busy || document.querySelector('textarea')) return;
  if (![...sel.options].some((o) => o.value === folder)) return;
  sel.value = folder; sel.dispatchEvent(new Event('change'));
});
