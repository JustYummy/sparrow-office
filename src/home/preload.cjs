const { contextBridge, ipcRenderer, webUtils } = require("electron");
contextBridge.exposeInMainWorld("workspace", {
  run: (cmd, data) => ipcRenderer.invoke("workspace", cmd, data),
  drop: (file) =>
    ipcRenderer.invoke("workspace", "drop", {
      path: webUtils.getPathForFile(file),
    }),
  events: (state, notice, command) => {
    ipcRenderer.on("workspace-state", (_, s) => state(s));
    ipcRenderer.on("workspace-notice", (_, text) => notice(text));
    ipcRenderer.on("workspace-command", (_, cmd) => command(cmd));
  },
});
