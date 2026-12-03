# Electron Desktop App Implementation Plan

**Goal:** Transform Antigravity Conversations into a unified Electron desktop application featuring an embedded Express/SQLite engine, custom Google Antigravity-themed frameless titlebar, system tray, and Fedora Linux RPM + portable executable packaging.

**Architecture:** Electron main process launches the existing Express backend on a local loopback dynamic port (`127.0.0.1:0`), serving the React 19 frontend in an isolated BrowserWindow. A secure Preload script exposes native OS window controls, file exploration, and shell launchers via IPC, while retaining the standalone CLI (`bin/antigravity-hub.js`) for terminal users.

**Tech Stack:** Electron 35+, electron-builder, @electron/rebuild, Express 4, React 19, Vite 6, Tailwind CSS v4, better-sqlite3 / node:sqlite.

---

### Task 1: Electron Dependencies & Tooling Configuration

**Files:**

- Modify: `package.json`
- Create: `electron/assets/icon.png` (or SVG generator)

**Step 1: Inspect root package dependencies and add Electron tooling**
Add devDependencies:

- `electron`
- `electron-builder`
- `@electron/rebuild`
- `cross-env`
- `wait-on`

**Step 2: Install dependencies**
Run: `npm install -D electron electron-builder @electron/rebuild cross-env wait-on`
Expected: Dependencies installed and recorded in `package.json`.

**Step 3: Setup app asset directory**
Create `electron/assets` and generate application icon assets.

**Step 4: Verification**
Run: `npx electron -v`
Expected: Outputs Electron version (e.g., `v35.x.x` or installed version).

---

### Task 2: Electron Main Process & Embedded Server Lifecycle

**Files:**

- Create: `electron/main.js`
- Create: `electron/windowState.js`
- Reference: `server/src/app.js`, `server/src/config/paths.js`

**Step 1: Create window state manager (`electron/windowState.js`)**
Track and restore `{ x, y, width, height, isMaximized }` persisted to `app.getPath('userData')/window-state.json`.

**Step 2: Create Electron entry point (`electron/main.js`)**

- Initialize Express app using `createApp()` from `server/src/app.js`.
- Listen on `127.0.0.1` with port `0` (dynamic/ephemeral).
- Once bound, get actual listening port (`server.address().port`).
- Launch `BrowserWindow` with:
  - `frame: false` (frameless)
  - `titleBarStyle: 'hidden'`
  - `webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false }`
- In development: load `http://localhost:3000?apiPort=${port}`.
- In production: serve static assets via Express or load `http://127.0.0.1:${port}`.
- Wire app lifecycle events (`window-all-closed`, `before-quit`) to gracefully stop Express and close SQLite connections.

**Step 3: Verification**
Run smoke test: `ELECTRON_SMOKE_TEST=1 npx electron electron/main.js`
Expected: Express server starts, port logged, window creates and exits cleanly.

---

### Task 3: Secure Preload Script & IPC Handlers

**Files:**

- Create: `electron/preload.js`
- Modify: `electron/main.js` (register IPC handlers)

**Step 1: Create `electron/preload.js`**
Expose `window.electronAPI` safely via `contextBridge.exposeInMainWorld`:

```javascript
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("electronAPI", {
  isElectron: true,
  // Window controls
  minimize: () => ipcRenderer.send("window-minimize"),
  maximize: () => ipcRenderer.send("window-maximize"),
  close: () => ipcRenderer.send("window-close"),
  isMaximized: () => ipcRenderer.invoke("window-is-maximized"),
  onMaximizedChange: (callback) => {
    const handler = (_event, val) => callback(val);
    ipcRenderer.on("window-maximized-changed", handler);
    return () =>
      ipcRenderer.removeListener("window-maximized-changed", handler);
  },
  // Shell actions
  openPath: (pathStr) => ipcRenderer.invoke("shell-open-path", pathStr),
  showItemInFolder: (pathStr) => ipcRenderer.invoke("shell-show-item", pathStr),
  openExternal: (url) => ipcRenderer.invoke("shell-open-external", url),
  // App info
  getServerPort: () => ipcRenderer.invoke("get-server-port"),
  getAppVersion: () => ipcRenderer.invoke("get-app-version"),
});
```

**Step 2: Register IPC handlers in `electron/main.js`**

- `ipcMain.on('window-minimize')`
- `ipcMain.on('window-maximize')`
- `ipcMain.on('window-close')`
- `ipcMain.handle('window-is-maximized')`
- `ipcMain.handle('shell-open-path')`
- `ipcMain.handle('shell-show-item')`
- `ipcMain.handle('shell-open-external')`
- `ipcMain.handle('get-server-port')`
- `ipcMain.handle('get-app-version')`

**Step 3: Verification**
Verify IPC registration via automated unit/smoke test script.

---

### Task 4: Custom Antigravity Frameless Titlebar & Window Controls UI

**Files:**

- Create: `client/src/components/layout/TitleBar.jsx`
- Modify: `client/src/components/layout/AppLayout.jsx`
- Modify: `client/src/api/client.js`

**Step 1: Create `TitleBar.jsx`**

- Build sleek `h-9` (36px) bar with Google Antigravity tokens:
  - Left: Logo icon + "Antigravity Conversations" in Product Sans font + presence lock live pulse indicator.
  - Center: Non-clickable draggable zone (`-webkit-app-region: drag`).
  - Right: Window control buttons (Minimize `—`, Maximize/Restore, Close `✕` with Google-red hover) styled with `-webkit-app-region: no-drag`.
  - Condition: Render titlebar only when `window.electronAPI?.isElectron` is true.

**Step 2: Embed TitleBar in `AppLayout.jsx`**

- Add `<TitleBar />` at top of `AppLayout`.
- Add conditional top padding or layout adjustment so contents don't clip beneath titlebar.

**Step 3: Update `client/src/api/client.js`**
Ensure API base URL uses port passed by Electron:

```javascript
const API_BASE_URL =
  (typeof window !== "undefined" && window.__API_BASE__) ||
  (typeof window !== "undefined" &&
  window.electronAPI &&
  window.__ELECTRON_PORT__
    ? `http://127.0.0.1:${window.__ELECTRON_PORT__}`
    : "") ||
  import.meta.env?.VITE_API_BASE_URL ||
  "";
```

**Step 4: Verification**
Run: `npm --prefix client run build`
Expected: Frontend builds with 0 errors.

---

### Task 5: System Tray & Linux Desktop Integration

**Files:**

- Create: `electron/tray.js`
- Modify: `electron/main.js`

**Step 1: Implement `electron/tray.js`**

- Create `Tray` instance with custom app icon.
- Build context menu:
  - `Open Antigravity Conversations`
  - `Toggle Always on Top`
  - `Open Storage Directory (~/.gemini)`
  - Separator
  - `Quit`
- Handle double-click to restore/focus main window.

**Step 2: Wire close behavior to tray or quit**
Provide option to minimize to tray or quit directly on close.

**Step 3: Verification**
Verify tray module imports and executes cleanly without throwing.

---

### Task 6: Scripts & Dual-Mode Configuration

**Files:**

- Modify: `package.json`

**Step 1: Configure npm scripts in root `package.json`**

- `"dev:electron"`: `"concurrently -n \"server,client,electron\" -c \"blue,green,magenta\" \"npm run dev:server\" \"npm run dev:client\" \"wait-on http://localhost:3000 && electron .\""`
- `"build:electron"`: `"npm run build && electron-builder --dir"`
- `"dist:dir"`: `"npm run build && electron-builder --linux dir"`
- `"dist:rpm"`: `"npm run build && electron-builder --linux rpm"`
- `"rebuild"`: `"electron-rebuild -f -w better-sqlite3"`

**Step 2: Verify `bin/antigravity-hub.js` CLI remains intact**
Run: `node bin/antigravity-hub.js --help`
Expected: Prints CLI help text unchanged.

---

### Task 7: Packaging & RPM Build Configuration

**Files:**

- Modify: `package.json` (`build` field)

**Step 1: Add `build` configuration to `package.json`**

```json
"build": {
  "appId": "com.google.antigravity.conversations",
  "productName": "Antigravity Conversations",
  "directories": {
    "output": "dist-electron"
  },
  "asar": true,
  "asarUnpack": [
    "**/node_modules/better-sqlite3/**"
  ],
  "files": [
    "electron/**/*",
    "server/**/*",
    "client/dist/**/*",
    "package.json"
  ],
  "linux": {
    "target": [
      "rpm",
      "dir"
    ],
    "category": "Development",
    "synopsis": "Antigravity Conversation Manager & Transcript Hub",
    "description": "Local management hub, catalog, search engine, and dashboard for Google Antigravity agent conversations.",
    "executableName": "antigravity-conversations",
    "icon": "electron/assets/icon.png"
  },
  "rpm": {
    "fpm": ["--rpm-compression", "xz"]
  }
}
```

**Step 2: Configure `@electron/rebuild` and `postinstall` hook**
Ensure `better-sqlite3` native addon is compiled for Electron's Node runtime.

---

### Task 8: Verification & End-to-End Testing

**Step 1: Regression check backend tests**
Run: `npm test`
Expected: 30 test files, 303 tests pass.

**Step 2: Client production build**
Run: `npm --prefix client run build`
Expected: Vite builds successfully with 0 errors.

**Step 3: Build unpacked executable**
Run: `npm run dist:dir`
Expected: Generates `dist-electron/linux-unpacked/antigravity-conversations` executable.

**Step 4: Smoke test unpacked executable**
Run: `./dist-electron/linux-unpacked/antigravity-conversations --version` or smoke test flag.
Expected: Process runs and exits code 0.

**Step 5: Build compressed RPM package**
Run: `npm run dist:rpm`
Expected: Generates `dist-electron/antigravity-conversations-*.x86_64.rpm`.

**Step 6: Inspect RPM package metadata**
Run: `rpm -qip dist-electron/*.rpm`
Expected: Displays package name, version, architecture (`x86_64`), synopsis, and clean metadata.
