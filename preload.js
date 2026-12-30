// BiT Hub - the only bridge between the screens and the PC
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('hub', {
  info: () => ipcRenderer.invoke('hub:info'),
  setUser: (u) => ipcRenderer.invoke('hub:setUser', u),
  checkUpdate: () => ipcRenderer.invoke('hub:checkUpdate'),
  restart: () => ipcRenderer.invoke('hub:restart'),
  chooseProjectsDir: () => ipcRenderer.invoke('hub:chooseProjectsDir'),
  listProjects: () => ipcRenderer.invoke('projects:list'),
  createProject: (name) => ipcRenderer.invoke('projects:create', name),
  openProject: (folder) => ipcRenderer.invoke('projects:open', folder),
  listTools: () => ipcRenderer.invoke('tools:list'),
  changelog: () => ipcRenderer.invoke('changelog:get')
});
