# Phase 6 Implementation Plan: Production Packaging, CLI Runner & End-to-End Verification

**Goal:** Package Antigravity Conversations Manager into a production-ready, zero-configuration executable CLI tool and web server. Express unifies API routing, static asset serving (`client/dist`), and SPA history fallback. A standalone launcher (`bin/antigravity-hub.js`) provides CLI flags, cross-platform browser auto-opening, and graceful shutdown. Comprehensive documentation (`README.md`) and automated integration tests (`server/tests/phase6.integration.test.js`) guarantee full system reliability.

**Tech Stack:** Node.js 22 (ESM), Express 4.x, Vite 6.x (React 19 build output), `node:util` (`parseArgs`), `node:child_process`, Vitest 3.x, Supertest 7.x.

---

## 1. System Architecture & Seams

```
User Terminal Command:
$ npx antigravity-hub --port 3001
             │
             ▼
CLI Binary (`bin/antigravity-hub.js`)
   ├── Shebang: #!/usr/bin/env node
   ├── Argument Parsing (`server/src/cli.js`: parseCliArgs)
   │     ├── --port, -p      (default: 3001 / process.env.PORT)
   │     ├── --no-open       (suppress browser launch)
   │     ├── --data-dir      (custom ANTIGRAVITY_DATA_DIR)
   │     ├── --help, -h      (display help & exit)
   │     └── --version, -v   (display version & exit)
   ├── Cross-Platform Browser Launcher (open / xdg-open / cmd.exe start)
   ├── Graceful Process Lifecycle (SIGINT / SIGTERM handlers)
   └── Boots Express Application (`server/src/app.js`)
             │
             ▼
Unified Express Application (`server/src/app.js`)
   ├── 1. Static Asset Middleware (`express.static(clientDistDir)`)
   │      Serves `/assets/*`, `/antigravity-icon.png`, `/favicon.ico`
   │
   ├── 2. Health Endpoint (`GET /api/health`)
   │      Returns `{ status: "ok", service: "..." }`
   │
   ├── 3. API Subsystem (`/api/*` -> `server/src/routes/api.js`)
   │      Phase 1–4 REST endpoints (conversations, search, transcript, operations)
   │
   ├── 4. API 404 Guard (`ALL /api/*`)
   │      Returns JSON 404 error for unknown API routes (never serves HTML)
   │
   ├── 5. SPA Route Fallback (`GET *`)
   │      Sends `client/dist/index.html` for client-side HTML5 history routing
   │
   └── 6. Global Error Handler (`app.use((err, req, res, next))`)
          Returns structured JSON error payloads
```

### Seam Boundaries & Responsibilities

1. **CLI Execution Seam (`bin/antigravity-hub.js`)**:
   - Thin executable entry point with `#!/usr/bin/env node` and executable mode (`0o755`).
   - Delegates argument parsing to `server/src/cli.js` for unit testability.
   - Manages stdout/stderr banners, platform-specific browser launch, and POSIX process signal handling (`SIGINT`, `SIGTERM`).

2. **CLI Logic & Argument Parsing Seam (`server/src/cli.js`)**:
   - Pure functional argument parser using native Node 22 `node:util.parseArgs`.
   - Validates port numbers (range 1–65535), handles aliases (`-p`, `-h`, `-v`), extracts boolean flags (`--no-open`).
   - Formats help text and version output without side-effects.

3. **Unified Server Seam (`server/src/app.js`)**:
   - Extended `createApp(dependencies = {})` options:
     - `clientDistDir`: Path to pre-built Vite assets (defaults to `client/dist`).
     - `serveStatic`: Boolean flag to enable/disable static and SPA routing (defaults to `true` when directory exists).
     - `db`, `presenceLocks`, `rootDir`: Existing Phase 1–4 dependency injection hooks.
   - Enforces strict routing precedence: Static Files → API Endpoints → API 404 Guard → SPA History Fallback → Error Handler.

4. **Distribution & Packaging Seam (`package.json`)**:
   - Root `package.json` exposes `"bin": { "antigravity-hub": "bin/antigravity-hub.js" }`.
   - Production build script `npm run start:prod` builds client assets and boots the hub.

---

## 2. Deliverables & Detailed File Specifications

### 2.1 CLI Argument Parser & Utilities (`server/src/cli.js`)

Extract CLI argument parsing into an isolated, unit-testable module:

```javascript
import { parseArgs } from "node:util";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function getPackageVersion() {
  const pkgPath = path.resolve(__dirname, "../../package.json");
  try {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
    return pkg.version || "1.0.0";
  } catch {
    return "1.0.0";
  }
}

export function parseCliArgs(rawArgs = process.argv.slice(2)) {
  const options = {
    port: { type: "string", short: "p" },
    "no-open": { type: "boolean", default: false },
    "data-dir": { type: "string" },
    help: { type: "boolean", short: "h", default: false },
    version: { type: "boolean", short: "v", default: false },
  };

  const { values, positionals } = parseArgs({
    args: rawArgs,
    options,
    allowPositionals: true,
    strict: false,
  });

  let port = 3001;
  if (values.port) {
    const parsed = parseInt(values.port, 10);
    if (!Number.isNaN(parsed) && parsed > 0 && parsed <= 65535) {
      port = parsed;
    } else {
      throw new Error(
        `Invalid port number: "${values.port}". Must be between 1 and 65535.`,
      );
    }
  } else if (process.env.PORT) {
    const parsed = parseInt(process.env.PORT, 10);
    if (!Number.isNaN(parsed) && parsed > 0 && parsed <= 65535) {
      port = parsed;
    }
  }

  return {
    port,
    openBrowser: !values["no-open"],
    dataDir: values["data-dir"] || process.env.ANTIGRAVITY_DATA_DIR || null,
    help: values.help,
    version: values.version,
    positionals,
  };
}

export function getHelpText() {
  const version = getPackageVersion();
  return `
Antigravity Conversations Hub v${version}
Local management hub and dashboard for Google Antigravity agent conversations.

USAGE:
  $ antigravity-hub [OPTIONS]
  $ npx antigravity-hub [OPTIONS]

OPTIONS:
  -p, --port <number>     Port to run web server on (default: 3001, or $PORT)
  --no-open               Do not automatically launch web browser on startup
  --data-dir <path>       Custom Antigravity data root directory (overrides ~/.gemini)
  -h, --help              Display this help message and exit
  -v, --version           Display package version and exit

EXAMPLES:
  $ antigravity-hub
  $ antigravity-hub --port 8080 --no-open
  $ antigravity-hub --data-dir /custom/gemini/data
`;
}
```

---

### 2.2 Cross-Platform Browser Launcher (`server/src/utils/browser.js`)

Robust browser launcher supporting Linux, macOS, and Windows with safe fallback when running in headless / SSH environments:

```javascript
import { spawn } from "node:child_process";

/**
 * Attempts to launch default system browser to the target URL.
 * Fails silently with a logged message if headless / no display server.
 * @param {string} url
 * @returns {Promise<boolean>}
 */
export async function openBrowser(url) {
  const platform = process.platform;
  let command;
  let args;

  if (platform === "darwin") {
    command = "open";
    args = [url];
  } else if (platform === "win32") {
    command = "cmd.exe";
    args = ["/c", "start", '""', url];
  } else {
    // Linux, BSD, etc.
    command = "xdg-open";
    args = [url];
  }

  return new Promise((resolve) => {
    try {
      const child = spawn(command, args, { stdio: "ignore", detached: true });
      child.on("error", () => {
        console.log(
          `ℹ️  Could not open browser automatically. Access at: ${url}`,
        );
        resolve(false);
      });
      child.unref();
      resolve(true);
    } catch {
      console.log(
        `ℹ️  Could not open browser automatically. Access at: ${url}`,
      );
      resolve(false);
    }
  });
}
```

---

### 2.3 Standalone Executable Binary (`bin/antigravity-hub.js`)

The executable runner file:

```javascript
#!/usr/bin/env node

import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import {
  parseCliArgs,
  getHelpText,
  getPackageVersion,
} from "../server/src/cli.js";
import { createApp } from "../server/src/app.js";
import { openBrowser } from "../server/src/utils/browser.js";
import {
  getAntigravityPaths,
  verifyPaths,
} from "../server/src/config/paths.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function main() {
  let cliOptions;
  try {
    cliOptions = parseCliArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`Error: ${err.message}`);
    console.log(getHelpText());
    process.exit(1);
  }

  if (cliOptions.help) {
    console.log(getHelpText());
    process.exit(0);
  }

  if (cliOptions.version) {
    console.log(getPackageVersion());
    process.exit(0);
  }

  // Set custom data-dir if provided
  if (cliOptions.dataDir) {
    process.env.ANTIGRAVITY_DATA_DIR = path.resolve(cliOptions.dataDir);
  }

  const paths = getAntigravityPaths(cliOptions.dataDir);
  const pathStatus = verifyPaths(paths);

  const clientDistDir = path.resolve(__dirname, "../client/dist");
  const hasClientBuild = fs.existsSync(clientDistDir);

  const app = createApp({
    rootDir: paths.geminiRoot,
    clientDistDir,
    serveStatic: hasClientBuild,
  });

  const server = app.listen(cliOptions.port, async () => {
    const url = `http://localhost:${cliOptions.port}`;
    console.log("");
    console.log(
      "  ┌─────────────────────────────────────────────────────────────┐",
    );
    console.log(
      `  │   Antigravity Conversations Hub v${getPackageVersion().padEnd(26)}│`,
    );
    console.log(
      "  ├─────────────────────────────────────────────────────────────┤",
    );
    console.log(`  │   Dashboard:     ${url.padEnd(41)}│`);
    console.log(`  │   API Health:    ${(url + "/api/health").padEnd(41)}│`);
    console.log(
      `  │   Storage Root:  ${paths.geminiRoot.slice(-37).padEnd(41)}│`,
    );
    console.log(
      `  │   Web Assets:    ${(hasClientBuild ? "Loaded (client/dist)" : "Not Built (API Only)").padEnd(41)}│`,
    );
    console.log(
      "  └─────────────────────────────────────────────────────────────┘",
    );
    console.log("");

    if (!pathStatus.summariesDbExists) {
      console.warn(
        `  [Warning] conversation_summaries.db not found at ${paths.cli.summariesDb}`,
      );
      console.warn(
        "      Ensure Antigravity has run at least once or set --data-dir.",
      );
      console.log("");
    }

    if (cliOptions.openBrowser && hasClientBuild) {
      await openBrowser(url);
    }
  });

  // Graceful termination handling
  const shutdown = () => {
    console.log("\n  Stopping Antigravity Conversations Hub...");
    server.close(() => {
      console.log("  Server shut down successfully.");
      process.exit(0);
    });

    // Enforce hard exit after 3 seconds if connections linger
    setTimeout(() => {
      console.error("  Force terminating server.");
      process.exit(1);
    }, 3000).unref();
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((err) => {
  console.error("Fatal initialization error:", err);
  process.exit(1);
});
```

---

### 2.4 Express Static Asset & SPA Fallback Integration (`server/src/app.js`)

Update `server/src/app.js` to serve `client/dist`, isolate `/api/*` from HTML fallback, and route unmatched frontend routes to `index.html`:

```javascript
import express from "express";
import cors from "cors";
import morgan from "morgan";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import apiRouter from "./routes/api.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function createApp(dependencies = {}) {
  const app = express();

  if (dependencies.db) {
    app.locals.db = dependencies.db;
  }
  if (dependencies.presenceLocks) {
    app.locals.presenceLocks = dependencies.presenceLocks;
  }
  if (dependencies.rootDir) {
    app.locals.rootDir = dependencies.rootDir;
  }

  app.use(cors());
  app.use(express.json());
  if (process.env.NODE_ENV !== "test") {
    app.use(morgan("dev"));
  }

  // 1. Health check endpoint
  app.get("/api/health", (req, res) => {
    res.json({
      status: "ok",
      timestamp: new Date().toISOString(),
      service: "antigravity-conversations-server",
    });
  });

  // 2. Mount API router
  app.use("/api", apiRouter);

  // 3. API 404 Guard: Ensure unknown API routes return JSON 404, never index.html
  app.all("/api/*", (req, res) => {
    res.status(404).json({
      error: {
        message: `API endpoint not found: ${req.method} ${req.path}`,
        code: "NOT_FOUND",
      },
    });
  });

  // 4. Production Static File & SPA Fallback
  const defaultDistDir = path.resolve(__dirname, "../../client/dist");
  const clientDistDir = dependencies.clientDistDir || defaultDistDir;
  const shouldServeStatic =
    dependencies.serveStatic !== false && fs.existsSync(clientDistDir);

  if (shouldServeStatic) {
    // Serve static frontend assets (css, js, images, fonts)
    app.use(express.static(clientDistDir));

    // SPA fallback: any non-API GET route returns index.html
    app.get("*", (req, res, next) => {
      const indexPath = path.join(clientDistDir, "index.html");
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        next();
      }
    });
  }

  // 5. Global Error Handler
  app.use((err, req, res, next) => {
    console.error("Unhandled server error:", err);
    res.status(err.status || 500).json({
      error: {
        message: err.message || "Internal Server Error",
        code: err.code || "INTERNAL_ERROR",
      },
    });
  });

  return app;
}
```

---

### 2.5 Root Package Configuration (`package.json`)

Configure root scripts and binary mapping:

```json
{
  "name": "antigravity-conversations",
  "version": "1.0.0",
  "description": "Antigravity Conversation Manager - Catalog, search, view, and organize agent conversations across all workspaces",
  "private": true,
  "type": "module",
  "bin": {
    "antigravity-hub": "bin/antigravity-hub.js"
  },
  "scripts": {
    "dev": "concurrently -n \"server,client\" -c \"blue,green\" \"npm run dev:server\" \"npm run dev:client\"",
    "dev:server": "npm --prefix server run dev",
    "dev:client": "npm --prefix client run dev",
    "start": "node bin/antigravity-hub.js",
    "start:prod": "npm run build && node bin/antigravity-hub.js",
    "build": "npm --prefix client run build",
    "test": "npm --prefix server test",
    "test:coverage": "npm --prefix server run test:coverage"
  },
  "devDependencies": {
    "concurrently": "^9.1.2"
  }
}
```

---

### 2.6 Comprehensive Documentation (`README.md`)

Create production-grade `README.md` covering:

- **Product Overview & Visual Design**: Built for Google Antigravity dark palette (`#121317`, glassmorphism, accent glows, Google Sans Flex).
- **Core Capabilities**:
  - Unified cross-project discovery across CLI (`antigravity-cli`) and IDE (`antigravity`).
  - High-performance SQLite FTS5 full-text search with BM25 ranking and match snippets.
  - Turn-by-turn transcript explorer with collapsible thinking traces, formatted tool execution blocks, and artifacts scanner.
  - One-click management operations: Copy ID, Copy CLI resume (`agy --conversation <id>`), Launch in terminal, Markdown/JSON export, and cascade deletion with presence-lock protection.
- **Quick Start Guide**:
  ```bash
  git clone https://github.com/jimfleax/AntigravityConversations.git
  cd AntigravityConversations
  npm install && npm --prefix server install && npm --prefix client install
  npm run build
  npm start
  ```
- **CLI Command-Line Options Reference Table**:
  | Flag         | Short | Default     | Description                                  |
  | ------------ | ----- | ----------- | -------------------------------------------- |
  | `--port`     | `-p`  | `3001`      | Server listening port (or `$PORT` env)       |
  | `--no-open`  |       | `false`     | Suppress automatic browser launch on startup |
  | `--data-dir` |       | `~/.gemini` | Custom Antigravity storage directory         |
  | `--help`     | `-h`  |             | Display help documentation and options       |
  | `--version`  | `-v`  |             | Print current version                        |
- **REST API Reference Table**:
  | Method   | Endpoint                            | Description                                                      |
  | -------- | ----------------------------------- | ---------------------------------------------------------------- |
  | `GET`    | `/api/health`                       | Service health status                                            |
  | `GET`    | `/api/conversations`                | Paginated list with filtering & sorting                          |
  | `GET`    | `/api/conversations/stats`          | Aggregated KPI counts (conversations, steps, projects)           |
  | `GET`    | `/api/conversations/:id`            | Detailed conversation metadata, presence, and resume link        |
  | `GET`    | `/api/conversations/:id/tree`       | Subagent hierarchy tree                                          |
  | `GET`    | `/api/conversations/:id/transcript` | Structured turns, thinking traces, and tool calls                |
  | `GET`    | `/api/conversations/:id/artifacts`  | Generated artifacts and scratch files                            |
  | `GET`    | `/api/conversations/:id/export`     | Download transcript as Markdown or JSON                          |
  | `POST`   | `/api/conversations/:id/launch`     | Spawn terminal session running `agy --conversation <id>`         |
  | `DELETE` | `/api/conversations/:id`            | Cascade delete across DB and filesystem (supports `?force=true`) |
  | `GET`    | `/api/search`                       | FTS5 full-text search                                            |
  | `GET`    | `/api/projects`                     | Unique projects and workspace mapping                            |
- **Development & Verification Scripts**:
  - `npm run dev`: Concurrent hot-reloading development (Vite + Nodemon).
  - `npm test`: Full 17-suite test run across all backend phases.
  - `npm run build`: Vite frontend production build.

---

## 3. Test-Driven Development (TDD) Plan & Phase 6 Integration Tests

### Test File: `server/tests/phase6.integration.test.js`

The integration test suite will verify all Phase 6 deliverables in isolation using Vitest and Supertest:

```javascript
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import request from "supertest";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawnSync } from "node:child_process";
import { createApp } from "../src/app.js";
import { parseCliArgs, getHelpText, getPackageVersion } from "../src/cli.js";
import { createTestDb } from "./helpers/testDb.js";

describe("Phase 6: Production Packaging & CLI Integration Tests", () => {
  let app;
  let testDb;
  let tempClientDir;

  beforeEach(() => {
    testDb = createTestDb();
    tempClientDir = path.join(
      os.tmpdir(),
      `agy-phase6-client-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    );
    fs.mkdirSync(path.join(tempClientDir, "assets"), { recursive: true });

    // Seed mock index.html and static asset
    fs.writeFileSync(
      path.join(tempClientDir, "index.html"),
      '<!DOCTYPE html><html><head><title>Antigravity Hub</title></head><body><div id="root"></div></body></html>',
    );
    fs.writeFileSync(
      path.join(tempClientDir, "assets", "app.js"),
      'console.log("Antigravity Client Loaded");',
    );
    fs.writeFileSync(
      path.join(tempClientDir, "antigravity-icon.png"),
      "mock-binary-icon-data",
    );

    app = createApp({
      db: testDb,
      clientDistDir: tempClientDir,
      serveStatic: true,
    });
  });

  afterEach(() => {
    if (testDb && testDb.close) {
      try {
        testDb.close();
      } catch {}
    }
    if (fs.existsSync(tempClientDir)) {
      fs.rmSync(tempClientDir, { recursive: true, force: true });
    }
  });

  describe("Unified Production Static Hosting", () => {
    it("serves index.html at root GET /", async () => {
      const res = await request(app).get("/");
      expect(res.status).toBe(200);
      expect(res.headers["content-type"]).toMatch(/text\/html/);
      expect(res.text).toContain("<title>Antigravity Hub</title>");
    });

    it("serves static assets from /assets directory", async () => {
      const res = await request(app).get("/assets/app.js");
      expect(res.status).toBe(200);
      expect(res.headers["content-type"]).toMatch(/javascript/);
      expect(res.text).toContain('console.log("Antigravity Client Loaded");');
    });

    it("serves static root assets like /antigravity-icon.png", async () => {
      const res = await request(app).get("/antigravity-icon.png");
      expect(res.status).toBe(200);
      expect(res.text).toBe("mock-binary-icon-data");
    });

    it("falls back to index.html for non-API client routes (GET /conversations)", async () => {
      const res = await request(app).get("/conversations");
      expect(res.status).toBe(200);
      expect(res.headers["content-type"]).toMatch(/text\/html/);
      expect(res.text).toContain('<div id="root"></div>');
    });

    it("falls back to index.html for parameterized client routes (GET /conversations/uuid-1234)", async () => {
      const res = await request(app).get("/conversations/uuid-1234");
      expect(res.status).toBe(200);
      expect(res.headers["content-type"]).toMatch(/text\/html/);
      expect(res.text).toContain('<div id="root"></div>');
    });
  });

  describe("API Precedence and Route Isolation", () => {
    it("retains JSON response for valid API route GET /api/health", async () => {
      const res = await request(app).get("/api/health");
      expect(res.status).toBe(200);
      expect(res.headers["content-type"]).toMatch(/json/);
      expect(res.body).toHaveProperty("status", "ok");
    });

    it("returns JSON 404 for unknown /api/* routes instead of index.html", async () => {
      const res = await request(app).get("/api/does-not-exist");
      expect(res.status).toBe(404);
      expect(res.headers["content-type"]).toMatch(/json/);
      expect(res.body).toHaveProperty("error");
      expect(res.body.error.code).toBe("NOT_FOUND");
    });
  });

  describe("CLI Arguments & Options Parsing", () => {
    it("defaults to port 3001 and openBrowser true", () => {
      const opts = parseCliArgs([]);
      expect(opts.port).toBe(3001);
      expect(opts.openBrowser).toBe(true);
      expect(opts.help).toBe(false);
      expect(opts.version).toBe(false);
    });

    it("parses custom port flag --port 8080 and alias -p 9000", () => {
      expect(parseCliArgs(["--port", "8080"]).port).toBe(8080);
      expect(parseCliArgs(["-p", "9000"]).port).toBe(9000);
    });

    it("throws descriptive error on invalid port", () => {
      expect(() => parseCliArgs(["--port", "not-a-port"])).toThrow(
        /Invalid port number/,
      );
      expect(() => parseCliArgs(["--port", "999999"])).toThrow(
        /Invalid port number/,
      );
    });

    it("parses --no-open flag to disable browser launching", () => {
      const opts = parseCliArgs(["--no-open"]);
      expect(opts.openBrowser).toBe(false);
    });

    it("parses --data-dir flag", () => {
      const opts = parseCliArgs(["--data-dir", "/tmp/custom-gemini"]);
      expect(opts.dataDir).toBe("/tmp/custom-gemini");
    });

    it("parses --help and -h flags", () => {
      expect(parseCliArgs(["--help"]).help).toBe(true);
      expect(parseCliArgs(["-h"]).help).toBe(true);
      expect(getHelpText()).toContain("USAGE:");
    });

    it("parses --version and -v flags", () => {
      expect(parseCliArgs(["--version"]).version).toBe(true);
      expect(parseCliArgs(["-v"]).version).toBe(true);
      expect(getPackageVersion()).toMatch(/^\d+\.\d+\.\d+/);
    });
  });

  describe("Executable Binary CLI Smoke Tests", () => {
    const binPath = path.resolve(__dirname, "../../bin/antigravity-hub.js");

    it("executes bin/antigravity-hub.js --help and returns exit code 0", () => {
      const proc = spawnSync("node", [binPath, "--help"], { encoding: "utf8" });
      expect(proc.status).toBe(0);
      expect(proc.stdout).toContain("Antigravity Conversations Hub");
      expect(proc.stdout).toContain("--port");
    });

    it("executes bin/antigravity-hub.js --version and returns exit code 0", () => {
      const proc = spawnSync("node", [binPath, "--version"], {
        encoding: "utf8",
      });
      expect(proc.status).toBe(0);
      expect(proc.stdout.trim()).toMatch(/^\d+\.\d+\.\d+/);
    });
  });
});
```

---

## 4. Objective Verification Checklist & Provable Commands

| #   | Check / Goal                 | Provable Command                                                                    | Expected Result                                                            |
| --- | ---------------------------- | ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| 1   | **Unit & Integration Tests** | `npm test`                                                                          | All 17 test suites pass (150+ total tests passing, 0 failures)             |
| 2   | **Frontend Build**           | `npm run build`                                                                     | Exits code 0; produces `client/dist/index.html` and `client/dist/assets/*` |
| 3   | **CLI Help Display**         | `node bin/antigravity-hub.js --help`                                                | Exits code 0; outputs ASCII banner, usage, options, examples               |
| 4   | **CLI Version Display**      | `node bin/antigravity-hub.js --version`                                             | Exits code 0; outputs `1.0.0`                                              |
| 5   | **CLI Invalid Port Error**   | `node bin/antigravity-hub.js --port abc`                                            | Exits code 1; outputs error message indicating invalid port                |
| 6   | **Production Static Route**  | `curl -s -o /dev/null -w "%{http_code}" http://localhost:3001/`                     | Returns `200` with `text/html`                                             |
| 7   | **SPA Client Fallback**      | `curl -s -o /dev/null -w "%{http_code}" http://localhost:3001/conversations/any-id` | Returns `200` with `text/html`                                             |
| 8   | **API JSON Precedence**      | `curl -s http://localhost:3001/api/health`                                          | Returns `{"status":"ok",...}`                                              |
| 9   | **API 404 Isolation**        | `curl -s -o /dev/null -w "%{http_code}" http://localhost:3001/api/nonexistent`      | Returns `404` with JSON body `{ error: { code: "NOT_FOUND" } }`            |
| 10  | **Real Session Querying**    | `curl -s "http://localhost:3001/api/conversations?limit=1"`                         | Returns real Antigravity session from `~/.gemini/antigravity-cli`          |

---

## 5. Execution Steps Order for Implementer

1. **Step 1: Create `server/src/cli.js`**
   - Implement `parseCliArgs`, `getHelpText`, `getPackageVersion`.
2. **Step 2: Create `server/src/utils/browser.js`**
   - Implement cross-platform browser launch helper with error handling.
3. **Step 3: Update `server/src/app.js`**
   - Add static asset middleware for `client/dist`.
   - Add API 404 guard (`app.all('/api/*')`).
   - Add SPA fallback handler (`app.get('*')`).
4. **Step 4: Create `bin/antigravity-hub.js`**
   - Shebang, chmod `+x`, parse CLI flags, banner, launch server, graceful shutdown.
5. **Step 5: Update Root `package.json`**
   - Add `"bin": { "antigravity-hub": "bin/antigravity-hub.js" }`.
   - Add `"start": "node bin/antigravity-hub.js"`, `"start:prod"`.
6. **Step 6: Write Comprehensive `README.md`**
   - Visual tour, Quick start, CLI options, REST API table, dev commands.
7. **Step 7: Create Integration Test `server/tests/phase6.integration.test.js`**
   - Execute `npm test` and ensure 100% test pass rate across all suites.
8. **Step 8: End-to-End Verification**
   - Verify `npm run build && npm start` launches dashboard and serves live conversations.
