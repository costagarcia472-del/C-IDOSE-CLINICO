'use strict';
// Ponte mínima e segura: a interface (sem Node) só pode chamar o roteador IPC. Sem acesso a fs, require ou ipcRenderer.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('ceidose', {
  real: true,
  callSync: (channel, args) => ipcRenderer.sendSync('ceidose:sync', String(channel), args === undefined ? {} : args),
  call: (channel, args) => ipcRenderer.invoke('ceidose:call', String(channel), args === undefined ? {} : args),
});
