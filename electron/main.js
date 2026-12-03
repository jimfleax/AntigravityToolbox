import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import {
  app,
  BrowserWindow,
  ipcMain,
  shell,
  nativeImage,
  safeStorage,
} from "electron";
import { createApp } from "../server/src/app.js";
import { loadProjectEnv } from "../server/src/config/env.js";
import { getAntigravityPaths } from "../server/src/config/paths.js";
import { closeAllConnections } from "../server/src/db/connection.js";
import { initWindowState } from "./windowState.js";
import { initTray } from "./tray.js";
import {
  createElectronSecretProvider,
  focusBrowserWindow,
  isAllowedExternalUrl,
  isAllowedLocalAppNavigation,
} from "./securityBridge.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let mainWindow = null;
let serverInstance = null;
let trayInstance = null;
let boundServerPort = 0;

const isDev =
  process.env.NODE_ENV === "development" || process.argv.includes("--dev");
const isSmokeTest =
  process.env.ELECTRON_SMOKE_TEST === "1" ||
  process.argv.includes("--smoke-test");

// Set application identity for Linux desktop and window manager grouping
app.setName("Antigravity Toolbox");
if (process.platform === "linux") {
  app.setDesktopName("com.google.antigravity.conversations.desktop");
}

// Single instance lock to prevent multi-instance conflicts
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

/**
 * Starts the internal Express server on a loopback dynamic port.
 * @returns {Promise<number>}
 */
function startEmbeddedServer() {
  return new Promise((resolve, reject) => {
    try {
      loadProjectEnv();
      const paths = getAntigravityPaths();
      const clientDistDir = path.resolve(__dirname, "../client/dist");
      const hasClientDist = fs.existsSync(clientDistDir);

      const secretProvider = createElectronSecretProvider(safeStorage);
      const expressApp = createApp({
        rootDir: paths.geminiRoot,
        clientDistDir,
        serveStatic: hasClientDist,
        secretProvider,
        enableScheduler: !isSmokeTest,
        electronHooks: {
          focusWindow: () => focusBrowserWindow(mainWindow),
        },
      });

      // Bind to 127.0.0.1 on port 0 (OS assigns an available ephemeral port)
      serverInstance = expressApp.listen(0, "127.0.0.1", () => {
        const address = serverInstance.address();
        boundServerPort = address.port;
        console.log(
          `[Electron Main] Embedded Express server running on http://127.0.0.1:${boundServerPort}`,
        );
        resolve(boundServerPort);
      });

      serverInstance.on("error", (err) => {
        console.error("[Electron Main] Express server error:", err);
        reject(err);
      });
    } catch (err) {
      reject(err);
    }
  });
}

/**
 * Registers secure IPC handlers.
 */
function registerIpcHandlers() {
  ipcMain.on("window-minimize", () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.minimize();
    }
  });

  ipcMain.on("window-maximize", () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMaximized()) {
        mainWindow.unmaximize();
      } else {
        mainWindow.maximize();
      }
    }
  });

  ipcMain.on("window-close", () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.close();
    }
  });

  ipcMain.on("window-reload", () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.reloadIgnoringCache();
    }
  });

  ipcMain.handle("window-is-maximized", () => {
    return mainWindow && !mainWindow.isDestroyed()
      ? mainWindow.isMaximized()
      : false;
  });

  ipcMain.handle("shell-open-path", async (_event, targetPath) => {
    if (!targetPath || typeof targetPath !== "string")
      return { success: false, error: "Invalid path" };
    try {
      const err = await shell.openPath(targetPath);
      return { success: !err, error: err || null };
    } catch (err) {
      return { success: false, error: err.message };
    }
  });

  ipcMain.handle("shell-show-item", async (_event, targetPath) => {
    if (!targetPath || typeof targetPath !== "string")
      return { success: false };
    try {
      shell.showItemInFolder(targetPath);
      return { success: true };
    } catch (err) {
      return { success: false, error: err.message };
    }
  });

  ipcMain.handle("shell-open-external", async (_event, url) => {
    if (!isAllowedExternalUrl(url)) {
      return {
        success: false,
        error: "Blocked disallowed external URL protocol",
      };
    }
    try {
      await shell.openExternal(url);
      return { success: true };
    } catch (err) {
      return { success: false, error: err.message };
    }
  });

  ipcMain.handle("get-server-port", () => boundServerPort);
  ipcMain.handle("get-app-version", () => app.getVersion());
  ipcMain.handle("get-platform", () => process.platform);
  ipcMain.handle("focus-window", () => focusBrowserWindow(mainWindow));
}

/**
 * Creates the primary application window.
 */
async function createMainWindow() {
  const windowStateManager = initWindowState(app, {
    defaultWidth: 1280,
    defaultHeight: 820,
  });

  const { state, track } = windowStateManager;

  const iconPath = path.join(__dirname, "assets", "icons", "512x512.png");
  const fallbackIconPath = path.join(
    __dirname,
    "assets",
    "icons",
    "192x192.png",
  );
  const chosenIcon = fs.existsSync(iconPath) ? iconPath : fallbackIconPath;
  const windowIcon = fs.existsSync(chosenIcon)
    ? nativeImage.createFromPath(chosenIcon)
    : undefined;

  mainWindow = new BrowserWindow({
    title: "Antigravity Toolbox",
    x: state.x,
    y: state.y,
    width: state.width,
    height: state.height,
    minWidth: 960,
    minHeight: 640,
    frame: false,
    titleBarStyle: "hidden",
    backgroundColor: "#f8f9fa",
    icon: windowIcon,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  track(mainWindow);

  // Synchronize maximized state to renderer for UI toggle
  mainWindow.on("maximize", () => {
    mainWindow?.webContents.send("window-maximized-changed", true);
  });
  mainWindow.on("unmaximize", () => {
    mainWindow?.webContents.send("window-maximized-changed", false);
  });

  // Reveal window once contents are rendered to eliminate white flash
  mainWindow.once("ready-to-show", () => {
    if (state.isMaximized) {
      mainWindow.maximize();
    }
    mainWindow.show();
  });

  // Intercept new window requests and open external links in system default browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isAllowedExternalUrl(url)) {
      shell.openExternal(url);
    }
    return { action: "deny" };
  });

  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (!isAllowedLocalAppNavigation(url, boundServerPort)) {
      event.preventDefault();
      if (isAllowedExternalUrl(url)) {
        shell.openExternal(url);
      }
    }
  });

  // Determine target URL
  if (isDev) {
    const devUrl = `http://localhost:3000?apiPort=${boundServerPort}`;
    console.log(`[Electron Main] Loading development URL: ${devUrl}`);
    await mainWindow.loadURL(devUrl);
  } else {
    const prodUrl = `http://127.0.0.1:${boundServerPort}`;
    console.log(`[Electron Main] Loading production URL: ${prodUrl}`);
    await mainWindow.loadURL(prodUrl);
  }

  // Initialize System Tray
  trayInstance = initTray(app, mainWindow);

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

// App lifecycle initialization
app.whenReady().then(async () => {
  registerIpcHandlers();

  try {
    await startEmbeddedServer();

    if (isSmokeTest) {
      console.log(
        "[Electron Smoke Test] Embedded server started successfully on port",
        boundServerPort,
      );
      console.log(
        "[Electron Smoke Test] IPC handlers registered. Exiting cleanly.",
      );
      shutdownGracefully(0);
      return;
    }

    await createMainWindow();
  } catch (err) {
    console.error("[Electron Main] Startup initialization failure:", err);
    shutdownGracefully(1);
  }

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    shutdownGracefully(0);
  }
});

let isShuttingDown = false;
function shutdownGracefully(exitCode = 0) {
  if (isShuttingDown) return;
  isShuttingDown = true;

  console.log("[Electron Main] Gracefully shutting down services...");

  try {
    if (trayInstance && !trayInstance.isDestroyed()) {
      trayInstance.destroy();
      trayInstance = null;
    }
  } catch {}

  try {
    closeAllConnections();
  } catch {}

  if (serverInstance) {
    serverInstance.close(() => {
      console.log("[Electron Main] Express server closed.");
      app.exit(exitCode);
    });

    // Hard fallback after 2 seconds
    setTimeout(() => {
      app.exit(exitCode);
    }, 2000).unref();
  } else {
    app.exit(exitCode);
  }
}

process.on("SIGINT", () => shutdownGracefully(0));
process.on("SIGTERM", () => shutdownGracefully(0));
