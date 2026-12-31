// BiT Hub - the only bridge between the screens and the PC
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('hub', {
  info: () => ipcRenderer.invoke('hub:info'),
  setUser: (u) => ipcRenderer.invoke('hub:setUser', u),
  checkUpdate: (fresh) => ipcRenderer.invoke('hub:checkUpdate', !!fresh),
  restart: () => ipcRenderer.invoke('hub:restart'),
  chooseProjectsDir: () => ipcRenderer.invoke('hub:chooseProjectsDir'),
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
  listProjects: () => ipcRenderer.invoke('projects:list'),
  createProject: (name) => ipcRenderer.invoke('projects:create', name),
  openProject: (folder) => ipcRenderer.invoke('projects:open', folder),
  openTool: (id) => ipcRenderer.invoke('tools:open', id),
  listTools: () => ipcRenderer.invoke('tools:list'),
  changelog: () => ipcRenderer.invoke('changelog:get')
});
