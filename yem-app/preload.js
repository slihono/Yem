const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("yemAPI", {
    // History management
    saveHistory: (data) => ipcRenderer.send("save-history", data),
    loadHistory: () => ipcRenderer.invoke("load-history"),

    // Preferences management
    savePreferences: (data) => ipcRenderer.send("save-preferences", data),
    loadPreferences: () => ipcRenderer.invoke("load-preferences")
});

