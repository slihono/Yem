const { app, BrowserWindow, ipcMain } = require("electron");
const path = require("path");
const fs = require("fs");
const { spawn } = require("child_process");

// -----------------------------
// 1. START BACKEND AUTOMATICALLY
// -----------------------------
let backendProcess = null;

function startBackend() {
    // MODIFICATION ICI : On enlève "shell: true"
    backendProcess = spawn("node", ["backend.js"], {
        cwd: __dirname
    });

    backendProcess.stdout.on("data", data => {
        console.log("[Backend]", data.toString());
    });

    backendProcess.stderr.on("data", data => {
        console.error("[Backend ERROR]", data.toString());
    });
}

// -----------------------------
// 2. DATA FOLDERS
// -----------------------------
const dataDir = path.join(app.getPath("userData"), "data");
const historyPath = path.join(dataDir, "history.json");
const prefsPath = path.join(dataDir, "preferences.json");

if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
}

// -----------------------------
// 3. IPC HANDLERS
// -----------------------------
ipcMain.handle("load-history", () => {
    try {
        if (!fs.existsSync(historyPath)) return [];
        return JSON.parse(fs.readFileSync(historyPath, "utf-8"));
    } catch {
        return [];
    }
});

ipcMain.on("save-history", (event, data) => {
    fs.writeFileSync(historyPath, JSON.stringify(data, null, 2));
});

ipcMain.handle("load-preferences", () => {
    try {
        if (!fs.existsSync(prefsPath)) return { mode: "auto", context: "default" };
        return JSON.parse(fs.readFileSync(prefsPath, "utf-8"));
    } catch {
        return { mode: "auto", context: "default" };
    }
});

ipcMain.on("save-preferences", (event, data) => {
    fs.writeFileSync(prefsPath, JSON.stringify(data, null, 2));
});

// -----------------------------
// 4. CREATE WINDOW
// -----------------------------
function createWindow() {
    const win = new BrowserWindow({
        width: 1200,
        height: 800,
        backgroundColor: "#050509",
        webPreferences: {
            preload: path.join(__dirname, "preload.js"),
            nodeIntegration: false,
            contextIsolation: true
        }
    });

    win.loadFile("index.html");
}


// -----------------------------
// 5. APP STARTUP
// -----------------------------
app.whenReady().then(() => {
    startBackend();
    createWindow();
});

// -----------------------------
// 6. CLEAN EXIT
// -----------------------------
app.on("window-all-closed", () => {
    if (backendProcess) backendProcess.kill();
    if (process.platform !== "darwin") app.quit();
});
