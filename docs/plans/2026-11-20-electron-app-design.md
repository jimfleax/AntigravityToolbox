# Design Document: Antigravity Conversations Electron Desktop Application

- **Date:** 2026-11-20
- **Status:** Proposed & Validated via Grilling
- **Target OS:** Linux (Fedora 44 / x86_64, GNOME / Wayland & X11)
- **Primary Package Targets:** Compressed `.rpm` installer + `linux-unpacked` portable executable directory

---

## 1. Executive Summary & Goals

This project transforms **Antigravity Conversations** from a browser-based web hub into a unified, high-performance native desktop application powered by **Electron.js**.

Rather than splitting the application into separate desktop client and detached server processes, the application adopts an **Embedded Engine Architecture**:
- The Node.js Express backend and SQLite database layer run directly inside the Electron runtime on a dynamic local loopback port (`127.0.0.1:0`).
- The React 19 / Vite 6 frontend runs inside an Electron `BrowserWindow` with full context isolation and a secure preload script.
- The UI features a custom frameless window with a Google Antigravity-themed titlebar and native Linux desktop integrations (System Tray, OS file managers, native external browser delegation, and window state persistence).
- The existing headless CLI tool (`bin/antigravity-hub.js`) remains completely intact and functional for terminal users.
- The build pipeline uses `electron-builder` configured for Fedora Linux to produce both an installable `.rpm` package and an unpacked directory for immediate local execution.

---

## 2. System Architecture

```mermaid
flowchart TD
    subgraph Electron["Electron Application Process (Main Runtime)"]
        Main["electron/main.js\n(App Lifecycle & Window Management)"]
        Tray["electron/tray.js\n(System Tray & App Status)"]
        WindowState["electron/windowState.js\n(Geometry Persistence)"]
        
        subgraph Backend["Embedded Express Engine"]
            ExpressApp["server/src/app.js\n(createApp)"]
            SqliteDriver["server/src/db/connection.js\n(better-sqlite3 & node:sqlite)"]
            Services["server/src/services/*\n(Transcript, Search, Presence, Operations)"]
            DataRoot[("~/.gemini/antigravity-cli\nLocal DBs & Logs")]
        end
        
        Preload["electron/preload.js\n(Secure Context Bridge)"]
    end

    subgraph Renderer["Chromium Renderer (BrowserWindow)"]
        Titlebar["TitleBar.jsx\n(Google-styled Window Controls)"]
        ReactApp["client/src/App.jsx\n(Pages, Cards, Modals)"]
        ApiClient["client/src/api/client.js\n(HTTP Fetch to Loopback)"]
    end

    Main -->|Spawns on 127.0.0.1:0| ExpressApp
    ExpressApp --> Services
    Services --> SqliteDriver
    SqliteDriver --> DataRoot
    Main --> Preload
    Preload -->|contextBridge.exposeInMainWorld| ReactApp
    ReactApp --> Titlebar
    Titlebar -->|IPC: minimize / maximize / close| Preload
    Preload -->|ipcRenderer.send / invoke| Main
    ApiClient -->|HTTP REST API| ExpressApp
    Main --> Tray
    Main --> WindowState
```

### Component Roles & Responsibilities

1. **Electron Main (`electron/main.js`):**
   - Bootstraps the embedded Express engine on an available random port (`127.0.0.1:0`).
   - Retrieves the bound ephemeral port and initializes `BrowserWindow`.
   - Injects the port via `window.__API_BASE__` or query parameters so the frontend `apiClient` knows where to direct REST requests.
   - Manages graceful shutdown: closes SQLite connections, terminates Express server, and tears down tray handlers.

2. **Preload Script (`electron/preload.js`):**
   - Enforces `contextIsolation: true` and `nodeIntegration: false`.
   - Exposes `window.electronAPI` safely using `contextBridge.exposeInMainWorld()`.
   - Provides strictly vetted IPC channels for:
     - Window controls (`minimize`, `maximize`, `toggleMaximize`, `close`, `isMaximized`).
     - System shell (`openPath`, `showItemInFolder`, `openExternal`).
     - App information (`getVersion`, `getServerPort`, `getPlatform`).

3. **Renderer Process (`client/`):**
   - Renders the custom Antigravity titlebar at the top of the viewport.
   - Interacts with backend data through standard HTTP calls via `client/src/api/client.js` targeting the loopback URL.
   - Interacts with native desktop controls through `window.electronAPI`.

4. **Coexistent CLI (`bin/antigravity-hub.js`):**
   - Unaffected by Electron files; continues to serve as the headless / CLI browser launcher.

---

## 3. Desktop Native Feature Specifications

### 3.1 Custom Frameless Window & Titlebar
- `BrowserWindow` instantiated with `{ frame: false, titleBarStyle: 'hidden' }`.
- Titlebar component (`client/src/components/layout/TitleBar.jsx`):
  - Height: `36px` (`h-9`), matching Google Chrome / macOS tab strip height.
  - Draggable region: CSS `-webkit-app-region: drag` across the title and empty space; window control buttons set to `-webkit-app-region: no-drag`.
  - Branding: Subtle Antigravity icon + "Antigravity Conversations" in Product Sans font.
  - Window Action Buttons:
    - Minimize: `—`
    - Maximize / Restore: Square / dual square icon toggled via `isMaximized` listener.
    - Close: `✕` with Google-red hover effect (`hover:bg-google-red hover:text-white`).
  - Active presence indicator badge indicating count of active CLI locks.

### 3.2 System Tray
- Tray icon generated from app assets.
- Context menu:
  - `Open Dashboard` (restores and focuses window).
  - `Toggle Always on Top`.
  - `Open Storage Directory (~/.gemini)`.
  - Separator.
  - `Quit Antigravity Conversations`.
- Double-clicking tray icon restores/toggles window visibility.

### 3.3 Window State Persistence
- Stores `{ width, height, x, y, isMaximized }` in `userData/window-state.json`.
- Restores previous coordinates and dimensions upon next launch, ensuring multi-monitor setups are respected and off-screen coordinates are guarded.

### 3.4 Native Shell Actions
- External HTTP links (GitHub repo, docs) automatically invoke `shell.openExternal()`.
- Directory paths (e.g. project workspace directories) open with `shell.openPath()`.

---

## 4. Native Module Compatibility (`better-sqlite3`)

`better-sqlite3` is a compiled C++ Node.js addon. When running inside Electron, it requires:
1. Compilation against Electron's Node ABI version using `@electron/rebuild`.
2. Unpacking outside the `.asar` archive during packaging (`asarUnpack: ["**/node_modules/better-sqlite3/**"]`).
3. Fallback support: `server/src/db/connection.js` already includes dynamic fallback to `node:sqlite`, ensuring high resilience.

---

## 5. Build, Compilation & Packaging Pipeline

### 5.1 Tooling
- **`electron`**: Runtime framework.
- **`electron-builder`**: Native packaging and distribution engine.
- **`@electron/rebuild`**: Automatic C++ addon rebuilder for target Electron versions.

### 5.2 Package Configuration (`package.json` -> `build`)
```json
{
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
}
```

### 5.3 Scripts Workflow
- `npm run dev:electron`: Runs Vite dev server + boots Electron in development mode with hot reload.
- `npm run build:electron`: Builds client production assets (`client/dist`) and prepares files.
- `npm run pack:dir`: Produces unpacked native Linux executable in `dist-electron/linux-unpacked/` for immediate testing.
- `npm run pack:rpm`: Produces compressed `.rpm` installer in `dist-electron/`.

---

## 6. Verification and Testing Plan

1. **Unit & Integration Regression:**
   - Execute existing Vitest suite (`npm test`): verify all 30 suites and 303 tests pass unchanged.
2. **Client Build Verification:**
   - Run `npm run build` in `client`: ensure production bundle builds cleanly.
3. **Electron Launch Smoke Test:**
   - Boot Electron in headless/smoke mode:
     - Verify embedded Express server initializes on loopback port.
     - Verify IPC handlers register properly.
     - Verify `window.__API_BASE__` and preload script bridge inject correctly.
4. **Native Executable Test:**
   - Run `npm run pack:dir`.
   - Execute `./dist-electron/linux-unpacked/antigravity-conversations --smoke-test` or verify process spawn and exit code.
5. **RPM Generation Test:**
   - Run `npm run pack:rpm`.
   - Verify generated `.rpm` file exists, is non-empty, and can be inspected via `rpm -qip dist-electron/*.rpm`.
