<div align="center">

<img src="client/public/antigravity-icon.png" alt="Antigravity Toolbox Icon" width="96" height="96" />

# Antigravity Toolbox

**Local management hub, full-text search engine, transcript explorer, and encrypted backup center for Google Antigravity IDE and CLI sessions.**

[![Version](https://img.shields.io/badge/version-1.0.0-1a73e8?style=flat-square)](package.json)
[![License: MIT](https://img.shields.io/badge/license-MIT-34a853?style=flat-square)](package.json)
[![Build Desktop Executables](https://github.com/jimfleax/AntigravityToolbox/actions/workflows/build-executables.yml/badge.svg)](https://github.com/jimfleax/AntigravityToolbox/actions/workflows/build-executables.yml)
[![Node.js](https://img.shields.io/badge/node-%3E%3D22-43853d?style=flat-square&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Electron](https://img.shields.io/badge/Electron-45-47848F?style=flat-square&logo=electron&logoColor=white)](https://www.electronjs.org/)
[![React](https://img.shields.io/badge/React-19-20232a?style=flat-square&logo=react&logoColor=61DAFB)](https://react.dev/)
[![SQLite FTS5](https://img.shields.io/badge/SQLite-FTS5-07405e?style=flat-square&logo=sqlite&logoColor=white)](https://www.sqlite.org/)
[![Platforms](https://img.shields.io/badge/platforms-Linux%20%7C%20macOS%20%7C%20Windows-5f6368?style=flat-square)](https://github.com/jimfleax/AntigravityToolbox/releases)

[Overview](#overview) · [Features](#core-features) · [Architecture](#architecture-design) · [Directory Structure](#directory-structure) · [Usage Guide](#usage-guide) · [Configuration](#configuration--google-drive-oauth) · [Development](#development--packaging)

</div>

---

## Overview

**Antigravity Toolbox** (`antigravity-hub`) indexes and manages agent conversations stored locally by Google Antigravity across both CLI (`~/.gemini/antigravity-cli`) and IDE (`~/.gemini/antigravity`) surfaces. It runs either as a native **Electron desktop application** or as a **standalone CLI web server** bound strictly to loopback (`127.0.0.1`).

> [!NOTE]
> All indexing, search, transcript parsing, and workspace inspection run locally on your machine. Cloud connectivity is strictly opt-in for Google Sign-In and encrypted Google Drive snapshot backups.

---

## Core Features

| Area | Capabilities |
| :--- | :--- |
| **Session Discovery** | Inspects Antigravity CLI and IDE storage (`~/.gemini`, `projects.json`, IDE `state.vscdb`), maps conversations to workspaces, and detects active presence locks. |
| **Full-Text Search** | Queries conversation titles, user prompts, assistant responses, and workspace paths using SQLite FTS5 with BM25 ranking and highlighted snippets. |
| **Transcript & Tree View** | Renders turn-by-turn exchanges with collapsible reasoning blocks, tool calls, and parent-to-child subagent hierarchy navigation. |
| **Artifacts & Skills** | Browses and previews generated artifacts, scratch files, and local Antigravity skills (`SKILL.md`), with one-click reveal or editor launch. |
| **Usage & Quota** | Discovers local Antigravity Language Server instances to display live model credit and quota status. |
| **Session Operations** | Copies conversation IDs or `agy --conversation <id>` commands, opens a terminal session directly, exports transcripts to Markdown or JSON, and performs lock-guarded cascade deletion. |
| **Encrypted Cloud Sync** | Backs up selected or all conversations, artifacts, and skills to Google Drive with optional passphrase encryption (`AES-256-GCM` + `scrypt`), dry-run restore previews, path remapping, and rollback snapshots. |

### Visual Design & Branding

The interface follows Google Antigravity visual tokens defined in [`client/src/index.css`](client/src/index.css) and [`client/public/`](client/public/):

- **Iconography**: Multi-gradient Antigravity emblem (`client/public/antigravity-icon.png`) paired with Lucide icons and platform icons under `electron/assets/icons/`.
- **Surface Palette**: Soft blue-tinted canvas (`#f5f8fe`), elevated white cards (`#ffffff`), and hairline borders (`#d5e1f5` / `#c2d4f0`).
- **Brand Accents**: Google core palette (`#4285f4` Blue, `#ea4335` Red, `#fbbc05` Yellow, `#34a853` Green) with semantic status indicators for active locks, subagent nesting, and sync states.
- **Typography**: Bundled **Product Sans** display/UI font stack with Open Sans fallback and monospace code blocks.

---

## Architecture Design

Antigravity Toolbox uses a **local-first three-runtime architecture** sharing a single Node.js Express backend and React 19 SPA across desktop and CLI modes.

```mermaid
flowchart TB
    subgraph Clients["Runtime Shells"]
        CLI["CLI Launcher<br/>bin/antigravity-hub.js"]
        Electron["Electron Desktop Shell<br/>electron/main.js + preload.cjs + tray.js"]
        Browser["Web Browser / Electron Renderer<br/>React 19 + Vite 6 + Tailwind 4 SPA"]
    end

    subgraph Backend["Local Express 4 Server (127.0.0.1)"]
        API["REST API & SSE Job Events<br/>Auth · Origin Guard · Rate/Path/Cmd Security"]
        Services["Core Services<br/>Discovery · Search · Transcript · Artifacts · Skills · Usage"]
        SyncEngine["Backup & Restore Engine<br/>Packager · AES-256-GCM Crypto · Rollback"]
    end

    subgraph LocalStorage["Local Machine"]
        Gemini["Antigravity Data Root (~/.gemini)<br/>SQLite summaries · .pb trajectories · brain/ · skills/"]
        HubDB["Hub Database & Secrets<br/>hub.db · safeStorage / 0600 master.key"]
        LS["Antigravity Language Server & CLI (agy)"]
    end

    subgraph Cloud["Opt-In Cloud"]
        GDrive["Google OAuth (RFC 8252 Loopback) & Drive API"]
    end

    CLI -->|"Starts Express + opens browser"| API
    Electron -->|"Embeds Express on ephemeral loopback port"| API
    Electron -->|"ContextBridge IPC"| Browser
    Browser <-->|"/api/* JSON + SSE"| API

    API --> Services
    API --> SyncEngine
    Services <--> Gemini
    Services <--> LS
    SyncEngine <--> Gemini
    Backend <--> HubDB
    SyncEngine <-.->|"Optional encrypted snapshots"| GDrive
```

### Key Architectural & Security Boundaries

- **Loopback Isolation**: Both the CLI server and embedded Electron server bind strictly to `127.0.0.1`. Mutating `/api/*` requests enforce loopback `Origin`/`Referer` checks and session authentication.
- **Electron Hardening**: Browser windows run with `contextIsolation: true`, `nodeIntegration: false`, strict external-URL/navigation allowlists (`electron/securityBridge.js`), and a single-instance lock with system tray controls.
- **SQLite Resilience**: Uses `better-sqlite3` and falls back automatically to Node's built-in `node:sqlite` (`server/src/db/connection.js`) when native bindings are unavailable for a target ABI.
- **Secret & Path Protection**: OAuth tokens and keys are encrypted at rest via Electron OS `safeStorage` or a `0600` `master.key` file (`server/src/utils/secretStore.js`). File and terminal operations validate canonical path containment and command allowlists.

### Tech Stack

<p>
  <img src="https://img.shields.io/badge/Node.js-339933?style=for-the-badge&logo=nodedotjs&logoColor=white" alt="Node.js" />
  <img src="https://img.shields.io/badge/Express-404d59?style=for-the-badge&logo=express&logoColor=white" alt="Express" />
  <img src="https://img.shields.io/badge/SQLite-07405e?style=for-the-badge&logo=sqlite&logoColor=white" alt="SQLite" />
  <img src="https://img.shields.io/badge/Electron-47848F?style=for-the-badge&logo=electron&logoColor=white" alt="Electron" />
  <img src="https://img.shields.io/badge/React-20232a?style=for-the-badge&logo=react&logoColor=61DAFB" alt="React" />
  <img src="https://img.shields.io/badge/Vite-646CFF?style=for-the-badge&logo=vite&logoColor=white" alt="Vite" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-38B2AC?style=for-the-badge&logo=tailwindcss&logoColor=white" alt="Tailwind CSS" />
</p>

---

## Directory Structure

The repository keeps `bin/`, `electron/`, `server/`, `client/`, and `showcase/` cleanly separated without requiring a complex monorepo workspace rewrite. See [DIRECTORY_STRUCTURE.md](docs/architecture/DIRECTORY_STRUCTURE.md) for the complete module-level specification.

```text
AntigravityToolbox/
├── .github/workflows/       # Cross-platform CI test, lint, and executable packaging
├── bin/
│   └── antigravity-hub.js   # CLI entrypoint (127.0.0.1 server + graceful shutdown)
├── electron/                # Desktop shell (main, preload.cjs, tray, securityBridge, windowState)
│   ├── assets/icons/        # Canonical app & tray icons (16px–512px PNGs + icon.ico)
│   └── tests/               # Electron smoke tests
├── server/                  # Express 4 backend, SQLite/FTS5 catalog, Drive sync & restore engine
│   ├── src/
│   │   ├── config/          # Env loader, ~/.gemini path resolvers, terminal registry, constants
│   │   ├── db/              # Antigravity SQLite readers & hub.db migrations
│   │   ├── middleware/      # Auth & loopback guards
│   │   ├── routes/          # api, authRoutes, integrationRoutes, syncRoutes, restoreRoutes
│   │   ├── controllers/     # Request validation & response handlers
│   │   ├── services/        # Discovery, search, transcript, artifacts, skills, usage, drive/, restore/
│   │   └── utils/           # Crypto, secretStore, OAuth PKCE/templates, path/command security
│   ├── scripts/             # Frontend/backend contract verification utility
│   └── tests/               # helpers/, unit/, integration/, and opt-in live/ (~/.gemini) suites
├── client/                  # React 19 + Vite 6 + Tailwind CSS 4 SPA (dev port 3000 -> /api 3001)
│   ├── public/              # App icons, manifest, og-image, and Product Sans fonts
│   └── src/                 # api/, hooks/, lib/, pages/, domain-grouped components/, tests/
├── showcase/                # Standalone marketing, download, and legal showcase web app
├── scripts/
│   ├── build/               # Electron packaging orchestrator (build-electron.js)
│   ├── setup-google-oauth.sh# Interactive Google Cloud Desktop OAuth setup wizard
│   └── workflow/            # Automation scripts
├── docs/                    # Architecture specs, research notes, and workflow docs
├── .env.example             # Environment variable template
├── eslint.config.js         # Unified ESLint configuration across root, client, server, electron
├── package.json             # Root scripts, electron-builder config, and CLI bin mapping
└── run.sh                   # Convenience multi-service dev runner (--lint, --prettify)
```

---

## Usage Guide

### Prerequisites

- **Node.js 22+** (matches CI and provides built-in `node:sqlite` fallback)
- An initialized Google Antigravity data directory (defaults to `~/.gemini`, or specify `--data-dir`)

### 1. Run from Source (CLI Hub)

```bash
git clone https://github.com/jimfleax/AntigravityToolbox.git
cd AntigravityToolbox

# Install root, server, and client dependencies
npm install
npm --prefix server install
npm --prefix client install

# Build the production frontend and start the local hub on http://127.0.0.1:3001
npm run start:prod
```

If `client/dist` is already built, start directly with `npm start` or `./bin/antigravity-hub.js`.

### 2. Run as Desktop App (Electron)

- **Prebuilt Releases**: Download installers or portable archives for Linux (`AppImage`, `.deb`, `.rpm`, `.tar.gz`), Windows (`Setup.exe`, `Portable.exe`, `.zip`), or macOS (`.dmg`, `.zip`) from [GitHub Releases](https://github.com/jimfleax/AntigravityToolbox/releases).
- **Local Electron Launch**:

```bash
# Build frontend first, then launch Electron
npm run build
npm run electron

# Or run fullstack Electron in hot-reload dev mode (Vite :3000 + Express :3001)
npm run dev:electron
```

### 3. CLI Reference (`antigravity-hub`)

```text
antigravity-hub [OPTIONS]
```

| Flag | Short | Default | Description |
| :--- | :--- | :--- | :--- |
| `--port <number>` | `-p` | `3001` | Port for the local web server (or `$PORT`) |
| `--no-open` | | `false` | Do not automatically open the browser on startup |
| `--data-dir <path>` | | `~/.gemini` | Override the Antigravity storage root directory |
| `--help` | `-h` | | Print usage help and exit |
| `--version` | `-v` | | Print version and exit |

```bash
# Custom port without launching a browser tab
./bin/antigravity-hub.js --port 8080 --no-open

# Point to an alternate Antigravity storage root
./bin/antigravity-hub.js --data-dir /path/to/.gemini
```

### 4. Dashboard Pages & API Surface

| Route | Purpose |
| :--- | :--- |
| `/` | Overview dashboard with workspace stats and quick navigation |
| `/conversations` | Filterable conversation catalog and workspace/project view |
| `/conversations/:id` | Turn-by-turn transcript reader, thinking traces, subagent tree, and artifacts |
| `/artifacts` | Global artifact explorer and Markdown/file previewer |
| `/skills` | Local Antigravity skills catalog with editor launch and folder reveal |
| `/usage` | Live Language Server discovery and model credit/quota breakdown |
| `/sync` | Google Drive connection, selective/full backup jobs, snapshots, and restore preview |
| `/settings` | Storage maintenance, terminal/editor preferences, polling, reading defaults, and OAuth status |

<details>
<summary><b>API Endpoint Groups (mounted under <code>/api</code>)</b></summary>

- **Health & System**: `GET /api/health`, `GET /api/system/preflight`, `GET|POST /api/system/config`, `GET /api/system/storage`, `POST /api/system/storage/clean`, `POST /api/system/check-db`, `POST /api/system/refresh-db`
- **Conversations & Search**: `GET /api/conversations`, `GET /api/conversations/stats`, `GET /api/conversations/:id`, `GET /api/conversations/:id/tree`, `GET /api/conversations/:id/transcript`, `GET /api/conversations/:id/artifacts`, `GET /api/conversations/:id/export`, `POST /api/conversations/:id/launch`, `DELETE /api/conversations/:id`, `GET /api/projects`, `GET /api/search`
- **Artifacts, Skills & Usage**: `GET /api/artifacts`, `GET /api/artifacts/content`, `GET /api/artifacts/raw`, `GET /api/skills`, `GET /api/skills/content`, `POST /api/skills/open-editor`, `POST /api/skills/reveal`, `GET|DELETE /api/usage`, `POST /api/usage/launch`
- **Auth & Google Drive**: `GET /api/auth/config`, `GET /api/auth/session`, `GET /api/auth/google`, `POST /api/auth/tx`, `GET /api/integrations/google-drive`, `GET /api/integrations/google-drive/status`, `POST /api/integrations/google-drive/disconnect`
- **Backup & Restore**: `GET /api/sync/inventory`, `GET|PATCH /api/sync/config`, `POST /api/backups`, `GET /api/sync/jobs/:jobId`, `GET /api/sync/jobs/:jobId/events` (SSE), `GET|DELETE /api/sync/snapshots`, `POST /api/restore/preview`, `POST /api/restore/execute`, `GET /api/restore/jobs`, `POST /api/restore/jobs/:restoreId/rollback`

</details>

---

## Configuration & Google Drive OAuth

Local conversation browsing, search, transcript viewing, and usage inspection work with zero configuration. To enable Google Sign-In and Google Drive backup/restore, copy `.env.example` to `.env` or run `./scripts/setup-google-oauth.sh`.

```bash
cp .env.example .env
# Or run the interactive Google Cloud OAuth setup wizard:
./scripts/setup-google-oauth.sh
```

| Variable | Default | Description |
| :--- | :--- | :--- |
| `PORT` | `3001` | Express API / production hub port (Vite dev server runs on `3000` and proxies `/api`) |
| `NODE_ENV` | `development` | Runtime mode (`development`, `production`, `test`) |
| `ANTIGRAVITY_DATA_DIR` | `~/.gemini` | Optional override for the Antigravity data root directory |
| `ANTIGRAVITY_GOOGLE_CLIENT_ID` | | Google Cloud Desktop App OAuth Client ID (enables Sign-In & Drive sync) |
| `ANTIGRAVITY_GOOGLE_CLIENT_SECRET` | | Google Cloud Desktop App OAuth Client Secret |
| `AUTH_SECRET` | Auto-derived | Session signing secret (derived from `HUB_ENCRYPTION_KEY` / local key store if omitted) |
| `HUB_ENCRYPTION_KEY` | Auto-managed | Master key for local secret encryption (falls back to Electron `safeStorage` or `~/.gemini/antigravity-hub/master.key`) |

> [!TIP]
> The data root also honors `GEMINI_CLI_HOME` and `GEMINI_HOME` environment variables if `ANTIGRAVITY_DATA_DIR` and `--data-dir` are unset.

---

## Development & Packaging

### Development & Testing Commands

```bash
# Run Express API (3001) + Vite SPA (3000) with hot reload
npm run dev

# Or use the bash runner with optional preflight lint/format
./run.sh --lint

# Lint across root, bin, scripts, electron, server, and client
npm run lint

# Run hermetic server, client, and Electron smoke tests
npm test
```

<details>
<summary><b>Additional Scripts (Live Tests, Coverage, Showcase, and Cross-Platform Packaging)</b></summary>

| Command | Description |
| :--- | :--- |
| `npm run dev:server` / `npm run dev:client` | Run backend (`3001`) or frontend (`3000`) individually |
| `npm --prefix server run test:live` | Run opt-in integration tests against host `~/.gemini` storage |
| `npm run test:electron` | Run Electron boot, `securityBridge`, and IPC smoke tests |
| `npm run test:coverage` | Run server Vitest suite with coverage report |
| `npm --prefix server run verify:contract` | Verify frontend-to-backend API route contract |
| `npm --prefix showcase run dev` | Run the standalone showcase site locally |
| `npm run build:electron` | Build unpacked Electron app in `dist-electron/` |
| `npm run dist:linux` | Build Linux `AppImage`, `deb`, `rpm`, and `tar.gz` (`rpmbuild` required for `.rpm`) |
| `npm run dist:pacman` | Build Arch/Manjaro `.pacman` package (requires `bsdtar`) |
| `npm run dist:win` / `npm run dist:win:cross` | Build Windows installers (`nsis`/`portable`/`zip`, or `portable`/`zip` cross-build without Wine) |
| `npm run dist:mac` / `npm run dist:mac:zip` | Build macOS `.dmg`/`.zip` (on macOS) or unsigned `.zip` (`arm64` + `x64`) |
| `npm run dist:all` | Cross-build Linux, Windows (`portable`, `zip`), and macOS (`zip`) targets |

</details>

### Cross-Platform Notes

- **Build Output**: Packaged binaries are written to `dist-electron/`. Pass `-- --skip-client-build` to `scripts/build/build-electron.js` scripts when `client/dist` is already built.
- **CI Releases**: [`.github/workflows/build-executables.yml`](.github/workflows/build-executables.yml) runs `lint` + `test` across `ubuntu-latest`, `windows-latest`, and `macos-latest`, then builds native desktop packages on `v*` tag pushes or manual dispatch.

---

## License

Licensed under the [MIT License](package.json).
