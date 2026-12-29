// What the page finds of the app: see web/app.mjs.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('DetectiveApp', { speak: (language) => ipcRenderer.send('speak', String(language)) });
