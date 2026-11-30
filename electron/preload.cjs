const { contextBridge, ipcRenderer } = require("electron");

/**
 * Expose safe desktop integration APIs to React renderer.
 */
contextBridge.exposeInMainWorld("electronAPI", {
  isElectron: true,

  // Window chrome controls
  minimize: () => ipcRenderer.send("window-minimize"),
  maximize: () => ipcRenderer.send("window-maximize"),
  close: () => ipcRenderer.send("window-close"),
  reload: () => ipcRenderer.send("window-reload"),
  isMaximized: () => ipcRenderer.invoke("window-is-maximized"),
  onMaximizedChange: (callback) => {
    if (typeof callback !== "function") return () => {};
    const listener = (_event, isMax) => callback(Boolean(isMax));
    ipcRenderer.on("window-maximized-changed", listener);
    return () =>
      ipcRenderer.removeListener("window-maximized-changed", listener);
  },

  // Native shell operations
  openPath: (targetPath) => ipcRenderer.invoke("shell-open-path", targetPath),
  showItemInFolder: (targetPath) =>
    ipcRenderer.invoke("shell-show-item", targetPath),
  openExternal: (url) => ipcRenderer.invoke("shell-open-external", url),

  // Application and server metadata
  getServerPort: () => ipcRenderer.invoke("get-server-port"),
  getAppVersion: () => ipcRenderer.invoke("get-app-version"),
  getPlatform: () => ipcRenderer.invoke("get-platform"),
  focusWindow: () => ipcRenderer.invoke("focus-window"),
});
