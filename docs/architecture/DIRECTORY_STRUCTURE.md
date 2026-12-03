# Antigravity Conversations — Directory Structure Audit & Target Architecture

> **Status:** Proposed -> Target for Refactoring  
> **Scope:** Full repository (`root`, `bin/`, `electron/`, `server/`, `client/`, `scripts/`, `docs/`)  
> **Use Case:** Local-first multi-runtime management hub (Electron Desktop Shell + Local Express API/Sync/Restore Engine + React 19/Vite SPA + CLI launcher `antigravity-hub`).

---

## 1. Current Directory Evaluation — Risks & Issues

Based on a full-repository audit across all 7 directory chunks (306 files), the current layout works as a three-runtime package (`bin/`, `electron/`, `server/`, `client/`) but suffers from layer leaks, asset duplication, test-tier mixing, and helper duplication.

### 🔴 Critical / High-Risk Structural Issues

1. **Test Double Shipped in Production Server Code**
   - `server/src/services/drive/fakeDriveAdapter.js` (fault-injection test double with `simulateRevoked`, `corruptFile`, `simulateOffline`) lives inside `server/src/services/`, which is packaged into the Electron ASAR bundle (`"server/src/**/*"` in `package.json`).
   - Only `server/tests/*` imports it; production code has zero references to it.

2. **Cross-Layer Test Misplacement & Mixed Test Tiers**
   - **Frontend unit tests inside `server/tests/`:** `server/tests/clientApi.test.js` imports `../../client/src/api/client.js`, and `server/tests/transcriptGrouping.test.js` imports `../../client/src/utils/transcriptGrouping.js`. Running client tests does not run these suites, and running server tests drags in client source paths.
   - **Live-host environment coupling in `server/tests/`:** `phase1.integration.test.js`, `phase2.integration.test.js`, `phase3.integration.test.js`, and blocks of `db.test.js` inspect live `~/.gemini` storage and hardcode author-local conversation UUIDs (`0212f9b1-...`, `ca61f9c9-...`), artifact names, and `< 150ms` timing assertions. On clean/CI machines without `~/.gemini`, `phase1` fails unconditionally while `phase2`/`phase3` silently pass via early returns.
   - **Flat test directories:** Both `server/tests/` (41 test files) and `client/src/tests/` (20 test files) mix unit, component, HTTP integration, fault-injection, CLI process, and Electron cross-boundary tests in flat directories.

3. **Duplicate Static & Bundled Assets**
   - **`build/` vs `electron/assets/`:** `build/icon.png` and all 9 PNGs in `build/icons/` are MD5-identical duplicates of `electron/assets/icon.png` and `electron/assets/icons/*.png`. Root `package.json` configures `build.linux.icon: "electron/assets/icons"` and `.gitignore` ignores `/build/`.
   - **Internal `electron/assets/` duplication:** `tray-icon.png` duplicates `icons/16x16.png`, `tray-icon@2x.png` duplicates `icons/32x32.png` (unreferenced in `tray.js`), `icon.png` duplicates `icons/512x512.png`, `192x192.png` duplicates `icons/192x192.png`, and `512x512.png` diverges in size from `icons/512x512.png`.
   - **Client font duplication & preload URL mismatch:** `client/public/fonts/product-sans/` and `client/src/assets/fonts/product-sans/` contain MD5-identical `.ttf` copies. `client/index.html` preloads `/fonts/product-sans/*.ttf` (served from `public/`), whereas `client/src/index.css` imports `./assets/fonts/product-sans/*.ttf` (bundled by Vite to hashed `dist/assets/*.ttf`), shipping fonts twice in `client/dist/` and causing double downloads.

4. **ESLint Blind Spots & Undeclared Build Dependency**
   - `eslint.config.js` ignores `"**/build/**"`, which inadvertently excludes `scripts/build/build-electron.js` from linting.
   - `eslint.config.js` matches `electron/**/*.js` and omits `electron/preload.cjs`.
   - `scripts/build/build-electron.js` imports `dotenv`, which is not declared in root `package.json` `devDependencies`.

### 🟡 Structural & Layering Issues

5. **Empty, Split, and Misplaced Client Directories**
   - `client/src/services/` is empty (API modules live in `client/src/api/`).
   - `client/src/utils/transcriptGrouping.js` sits alone in `utils/` while all other pure helpers (`utils.js`, `formatters.js`, `routePreload.js`, `gravity/*`) live in `client/src/lib/`.
   - `client/src/components/conversations/ProjectsView.jsx` belongs under `client/src/components/projects/`.
   - `client/src/api/artifacts.js` (`getArtifactRawUrl`) and `client/src/api/operations.js` (`getExportUrl`) construct bare `/api/...` strings instead of using `buildApiUrl()` from `client/src/api/client.js`, breaking Electron/cross-origin URL resolution.

6. **Mixed Concerns & Cross-Module Helper Duplication in `server/src/`**
   - `server/src/db/hubConnection.js` mixes SQLite schema/connection management with filesystem rollback pruning (`pruneStaleRollbackDirs`), which belongs in `server/src/services/restore/restoreRollback.js` (and currently has mismatched option names `{ rollbackRoot }` vs `{ rootDir }` across callers).
   - `tableExists` is duplicated across 5 server files (`operationsService.js`, `searchService.js`, `restoreSqlite.js`, `restoreRollback.js`, `backupEngine.js`).
   - `createPathError` (`pathSecurity.js`) and `createCommandError` (`commandSecurity.js`) duplicate `createHttpError` (`httpError.js`).
   - `ALLOWED_CATEGORIES` is duplicated in `artifactController.js` and `transcriptController.js`; DB resolution (`resolveRequestDb`) is applied inconsistently across controllers.
   - Parent-workspace `/worktrees/` and `/brain/` resolution is duplicated across `artifactService.js`, `conversationService.js`, and `projectService.js`.
   - `server/src/utils/oauth/google.js` embeds ~500 lines of HTML rendering (`renderElectronOAuthHtml`) alongside OAuth PKCE/token logic.
   - `conversationService.js` has two latent bugs discovered during chunk inspection: `getConversationStats` omits `conversation_id` from its `SELECT`, and `getConversationTree` drops `options` in recursion.

7. **Test Fixture Duplication & Brittle Cross-Package Checks**
   - `createRichFixtureGeminiRoot` and `waitForJobTerminal` are duplicated across `backupEngine.test.js`, `restoreEngine.test.js`, `e2eSimulatedFlow.test.js`, and `restoreFaultRollback.test.js`.
   - `projectService` tests are split across `projectService.test.js` and 53-line `projects.test.js`.
   - `securityHardening.test.js` asserts single-quoted `'127.0.0.1'` via regex against source files (failing under double-quoted `"127.0.0.1"` formatting).
   - `CloudAuthSettingsTab.jsx` vs `SettingsCloudAuth.test.jsx` / `SettingsSkeletons.jsx` drifted out of sync (leaving unused imports and a failing client test).

8. **Documentation & Plan Organization Drift**
   - `docs/plans/` mixes numbered MVP plans (`phase-1..6-plan.md`), `PHASE_CHECKLIST.md`, dated design/impl plans, and feature plans in one flat folder.
   - `README.md` and `.env.example` reference outdated port `5173` (actual Vite dev port is `3000`, Express API `3001`), outdated test counts, and omit Google OAuth/encryption env vars.
   - `server/scripts/verify-frontend-contract.js` is unwired from npm scripts and checks outdated paths/routes.

---

## 2. Why This Structure Fits the Project Use-Case

Given `kaizen` (incremental, no over-engineering) and `codebase-design` (deep modules behind clean seams, locality for maintainers):
- Keep the **three-runtime package layout** (`bin/`, `electron/`, `server/`, `client/`) at repository root instead of forcing a complex npm workspaces / `packages/*` rewrite that breaks existing relative packaging and CLI scripts.
- Enforce **strict vertical seams**:
  - `server/src/` contains **only** production runtime modules; all fakes/fixtures live in `server/tests/helpers/`.
  - `server/tests/` separates **`unit/`**, **`integration/`**, **`live/`** (opt-in host `~/.gemini` checks), and **`helpers/`**.
  - `client/src/` separates **`api/`**, **`lib/`** (pure utilities, no redundant `utils/` or empty `services/`), **`hooks/`**, **`components/`** (grouped strictly by domain), **`pages/`**, and **`tests/`** (`unit/`, `components/`, `integration/`).
  - `electron/assets/icons/` is the single canonical icon set; `build/` and `client/src/assets/fonts/` duplicates are eliminated.
  - `docs/` separates `architecture/`, `plans/mvp/`, `plans/features/`, `code-review/`, `research/`, and `workflows/`.

---

## 3. Exact Target Directory Structure

```text
AntigravityConversations/
├── .env.example                      # Updated with PORT, NODE_ENV, Google OAuth, encryption vars
├── .gitignore                        # Clean ignores (no dead /build/ workaround needed)
├── README.md                         # Accurate ports (3000/3001), test scripts, layout & OAuth docs
├── eslint.config.js                  # Root-anchored build ignore; covers scripts/ & electron/*.cjs
├── package.json                      # Includes dotenv devDependency; clean build.files & scripts
├── run.sh                            # Dev runner aligned with root workspace ports/commands
│
├── bin/
│   └── antigravity-hub.js            # CLI binary entrypoint (127.0.0.1 bound)
│
├── electron/
│   ├── main.js                       # BrowserWindow, embedded Express server, IPC handlers
│   ├── preload.cjs                   # ContextBridge preload (linted by eslint)
│   ├── securityBridge.js             # URL/nav allowlists, safeStorage secret provider
│   ├── tray.js                       # Tray menu reading assets/icons/32x32.png & 16x16.png
│   ├── windowState.js                # Persisted window bounds helper
│   ├── assets/
│   │   ├── icon.ico                  # Windows fallback icon (optional)
│   │   └── icons/                    # Single canonical icon set (16..512px PNGs)
│   └── tests/
│       └── smoke.test.js             # Electron boot, securityBridge & IPC tests
│
├── scripts/
│   ├── setup-google-oauth.sh         # Interactive .env OAuth generator
│   ├── build/
│   │   └── build-electron.js         # Electron packaging script (now linted)
│   └── workflow/
│       └── execute-prds.py           # PRD execution workflow runner
│
├── server/
│   ├── package.json                  # Server scripts incl. test, test:live, verify:contract
│   ├── vitest.config.js              # Excludes tests/live/** from default hermetic run
│   ├── scripts/
│   │   └── verify-frontend-contract.js
│   ├── src/
│   │   ├── app.js                    # Express app factory & DI container
│   │   ├── cli.js                    # CLI args & version helper
│   │   ├── index.js                  # Standalone server entrypoint
│   │   ├── config/
│   │   │   ├── constants.js          # Shared server constants (ALLOWED_ARTIFACT_CATEGORIES, etc.)
│   │   │   ├── env.js                # Root .env loader
│   │   │   ├── paths.js              # Antigravity ~/.gemini & IDE path resolvers
│   │   │   └── terminalRegistry.js   # Cross-platform terminal & CLI detection
│   │   ├── db/
│   │   │   ├── connection.js         # Antigravity read-only/rw SQLite connections
│   │   │   ├── hubConnection.js      # hub.db schema, migrations, retention config queries
│   │   │   └── sqliteHelpers.js      # Shared SQLite helpers (tableExists, etc.)
│   │   ├── middleware/
│   │   │   └── authMiddleware.js     # Loopback Origin/Referer & session/Bearer auth
│   │   ├── routes/
│   │   │   ├── api.js
│   │   │   ├── authRoutes.js
│   │   │   ├── integrationRoutes.js
│   │   │   ├── restoreRoutes.js
│   │   │   └── syncRoutes.js
│   │   ├── controllers/              # Unified resolveRequestDb + shared validators
│   │   │   ├── artifactController.js
│   │   │   ├── conversationController.js
│   │   │   ├── operationsController.js
│   │   │   ├── searchController.js
│   │   │   ├── skillController.js
│   │   │   ├── systemController.js
│   │   │   └── transcriptController.js
│   │   ├── services/
│   │   │   ├── shared/
│   │   │   │   └── workspaceResolution.js  # Shared parent/worktree/brain workspace resolver
│   │   │   ├── drive/
│   │   │   │   ├── backupEngine.js
│   │   │   │   ├── backupScheduler.js
│   │   │   │   ├── bundlePackager.js
│   │   │   │   ├── driveAdapter.js
│   │   │   │   ├── driveIntegrationService.js
│   │   │   │   ├── syncConfigService.js
│   │   │   │   ├── syncInventoryService.js
│   │   │   │   └── syncJobManager.js
│   │   │   ├── restore/
│   │   │   │   ├── restoreArchive.js
│   │   │   │   ├── restoreFsUtils.js
│   │   │   │   ├── restorePlanStore.js
│   │   │   │   ├── restoreRemapper.js
│   │   │   │   ├── restoreRollback.js      # Owns pruneStaleRollbackDirs
│   │   │   │   └── restoreSqlite.js
│   │   │   ├── artifactService.js
│   │   │   ├── authService.js
│   │   │   ├── conversationService.js
│   │   │   ├── discoveryService.js
│   │   │   ├── operationsService.js
│   │   │   ├── presenceLockService.js
│   │   │   ├── projectService.js
│   │   │   ├── restoreEngine.js
│   │   │   ├── searchService.js
│   │   │   ├── skillService.js
│   │   │   ├── systemService.js
│   │   │   └── transcriptService.js
│   │   └── utils/
│   │       ├── browser.js
│   │       ├── commandSecurity.js    # Delegates error creation to httpError.js
│   │       ├── crypto.js
│   │       ├── httpError.js          # Single canonical HTTP error & query validation module
│   │       ├── network.js
│   │       ├── pathSecurity.js       # Delegates error creation to httpError.js
│   │       ├── secretStore.js
│   │       └── oauth/
│   │           ├── google.js         # OAuth PKCE, token exchange, config resolution
│   │           └── oauthHtmlTemplate.js # Extracted Electron loopback HTML renderer
│   └── tests/
│       ├── helpers/
│       │   ├── fakeDriveAdapter.js   # Moved from server/src/services/drive/
│       │   ├── fixtureBuilders.js    # Shared createRichFixtureGeminiRoot, waitForJobTerminal
│       │   ├── testAuth.js
│       │   └── testDb.js
│       ├── unit/                     # Hermetic service/util/middleware unit tests
│       │   ├── artifactService.test.js
│       │   ├── authMiddleware.test.js
│       │   ├── backupEngine.test.js
│       │   ├── conversationService.test.js
│       │   ├── crypto.test.js
│       │   ├── db.test.js
│       │   ├── discoveryService.test.js
│       │   ├── driveAdapter.test.js
│       │   ├── hubDb.test.js
│       │   ├── paths.test.js
│       │   ├── presenceLockService.test.js
│       │   ├── projectService.test.js # Merged with legacy projects.test.js
│       │   ├── restoreEngine.test.js
│       │   ├── skillService.test.js
│       │   └── systemService.test.js
│       ├── integration/              # Hermetic HTTP/CLI/E2E/security integration tests
│       │   ├── artifactsEndpoint.test.js
│       │   ├── authRoutes.test.js
│       │   ├── conversations.test.js
│       │   ├── driveIntegration.test.js
│       │   ├── e2eSimulatedFlow.test.js
│       │   ├── frontendApiContract.test.js
│       │   ├── health.test.js
│       │   ├── operations.test.js
│       │   ├── phase4.integration.test.js
│       │   ├── phase6.integration.test.js
│       │   ├── pruneOperations.test.js
│       │   ├── restoreFaultRollback.test.js
│       │   ├── search.test.js
│       │   ├── securityHardening.test.js
│       │   ├── skillsEndpoint.test.js
│       │   ├── storageApi.test.js
│       │   ├── storageOperations.test.js
│       │   ├── storageService.test.js
│       │   ├── systemApi.test.js
│       │   └── transcript.test.js
│       └── live/                     # Host ~/.gemini-dependent tests (run via npm run test:live)
│           ├── phase1.integration.test.js
│           ├── phase2.integration.test.js
│           └── phase3.integration.test.js
│
├── client/
│   ├── index.html                    # Preloads /fonts/product-sans/*.ttf matching index.css
│   ├── package.json
│   ├── vite.config.js
│   ├── vitest.config.js
│   ├── public/
│   │   ├── fonts/product-sans/       # Single canonical copy of Product Sans fonts
│   │   ├── site.webmanifest
│   │   └── *.png / favicon.ico
│   └── src/
│       ├── App.jsx
│       ├── main.jsx
│       ├── index.css                 # @font-face references /fonts/product-sans/*.ttf
│       ├── api/                      # All endpoints use buildApiUrl() from client.js
│       ├── hooks/
│       ├── lib/
│       │   ├── download.js           # Shared blob/anchor download helper (revokes object URLs)
│       │   ├── formatters.js
│       │   ├── preselect.js          # Unified sync preselect token builder
│       │   ├── routePreload.js
│       │   ├── transcriptGrouping.js # Moved from client/src/utils/
│       │   ├── utils.js
│       │   └── gravity/
│       ├── pages/
│       ├── components/
│       │   ├── artifacts/
│       │   ├── auth/
│       │   ├── common/
│       │   ├── conversations/        # ConversationCard.jsx (ProjectsView moved out)
│       │   ├── easter-egg/
│       │   ├── layout/
│       │   ├── modals/
│       │   ├── projects/
│       │   │   ├── ProjectCard.jsx
│       │   │   └── ProjectsView.jsx  # Moved from components/conversations/
│       │   ├── settings/
│       │   ├── skills/
│       │   ├── sync/
│       │   ├── transcript/
│       │   └── ui/
│       └── tests/
│           ├── setup.js
│           ├── unit/
│           │   ├── authClient.test.js
│           │   ├── clientApi.test.js         # Moved from server/tests/
│           │   ├── gravityDomCollector.test.js
│           │   ├── gravityPhysics.test.js
│           │   └── transcriptGrouping.test.js # Moved from server/tests/
│           ├── components/
│           │   ├── BootScreenAndSidebar.test.jsx
│           │   ├── ContextMenu.test.jsx
│           │   ├── GravityEasterEgg.test.jsx
│           │   ├── ProtectedRoute.test.jsx
│           │   ├── RestorePreviewModal.test.jsx
│           │   ├── ScrollTopFadeAndToolbar.test.jsx
│           │   ├── SettingsCloudAuth.test.jsx
│           │   ├── SettingsSkeletonsAndErrors.test.jsx
│           │   ├── TitleBar.test.jsx
│           │   └── TranscriptMarkdownCode.test.jsx
│           └── integration/
│               ├── asyncInfinitePages.test.jsx
│               ├── e2eUserFlows.test.jsx
│               ├── SettingsWiring.test.jsx
│               ├── SignInPage.test.jsx
│               ├── SyncPage.test.jsx
│               └── uxCleanupAndSettings.test.jsx
│
└── docs/
    ├── architecture/
    │   └── DIRECTORY_STRUCTURE.md    # This document
    ├── code-review/
    ├── plans/
    │   ├── mvp/                      # phase-1..6-plan.md, PHASE_CHECKLIST.md
    │   └── features/                 # Dated & feature design/implementation plans
    ├── research/
    └── workflows/
```

---

## 4. Transformation Changes Required

1. **Deduplicate Assets & Remove Empty Directories**
   - Delete `build/` (redundant copy of `electron/assets/`).
   - Delete `electron/assets/{icon.png,192x192.png,512x512.png,tray-icon.png,tray-icon@2x.png}`; update `electron/main.js` and `electron/tray.js` to reference `electron/assets/icons/*`.
   - Delete `client/src/assets/fonts/` (and empty `client/src/assets/`); update `client/src/index.css` `@font-face` URLs to `/fonts/product-sans/*.ttf` so Vite serves the single `client/public/fonts/product-sans/` copy matching `client/index.html` preloads.
   - Delete empty `client/src/services/` and `client/src/utils/` (after moving `transcriptGrouping.js` -> `client/src/lib/transcriptGrouping.js`).

2. **Re-home Misplaced Modules & Test Suites**
   - Move `server/src/services/drive/fakeDriveAdapter.js` -> `server/tests/helpers/fakeDriveAdapter.js`.
   - Move `server/tests/clientApi.test.js` -> `client/src/tests/unit/clientApi.test.js`.
   - Move `server/tests/transcriptGrouping.test.js` -> `client/src/tests/unit/transcriptGrouping.test.js`.
   - Move `client/src/utils/transcriptGrouping.js` -> `client/src/lib/transcriptGrouping.js`.
   - Move `client/src/components/conversations/ProjectsView.jsx` -> `client/src/components/projects/ProjectsView.jsx`.
   - Organize `server/tests/` into `helpers/`, `unit/`, `integration/`, and `live/` (excluding `tests/live/**` in `server/vitest.config.js` with `test:live` script in `server/package.json`). Merge `projects.test.js` into `unit/projectService.test.js`.
   - Organize `client/src/tests/` into `unit/`, `components/`, and `integration/` while keeping `setup.js` at `client/src/tests/setup.js`.
   - Organize `docs/plans/` into `docs/plans/mvp/` and `docs/plans/features/`.

3. **Extract Shared Seams & Eliminate Duplication**
   - `server/src/config/constants.js`: centralize `ALLOWED_ARTIFACT_CATEGORIES` (`artifactController.js`, `transcriptController.js`).
   - `server/src/db/sqliteHelpers.js`: centralize `tableExists` (used in 5 services).
   - `server/src/services/shared/workspaceResolution.js`: centralize parent-workspace `/worktrees/` and `/brain/` lookup (`artifactService.js`, `conversationService.js`, `projectService.js`).
   - Move `pruneStaleRollbackDirs` out of `server/src/db/hubConnection.js` into `server/src/services/restore/restoreRollback.js` with unified `{ rootDir, maxAgeDays, keepLastN }` signature (and compatibility alias for `rollbackRoot` if passed), updating `restoreEngine.js` and `syncConfigService.js`.
   - Extract `renderElectronOAuthHtml` from `server/src/utils/oauth/google.js` into `server/src/utils/oauth/oauthHtmlTemplate.js`.
   - Unify `createPathError` / `createCommandError` to delegate to `createHttpError` (`server/src/utils/httpError.js`).
   - Extract `client/src/lib/download.js` and `client/src/lib/preselect.js`; use `buildApiUrl()` in `client/src/api/artifacts.js` and `client/src/api/operations.js`.

4. **Fix Config, Lint, Bugs & Docs**
   - `eslint.config.js`: scope build ignore to `build/**` instead of `**/build/**` so `scripts/build/build-electron.js` is linted; add `electron/**/*.cjs` config for `preload.cjs`.
   - `package.json`: add `"dotenv": "^16.4.7"` to `devDependencies`.
   - `server/src/services/conversationService.js`: include `conversation_id` in `getConversationStats` query; pass `options` in `getConversationTree` recursion.
   - `server/tests/integration/securityHardening.test.js`: allow single or double quotes (`['"]127\.0\.0\.1['"]`) in bind check.
   - `client/src/components/settings/CloudAuthSettingsTab.jsx`: restore the read-only Google OAuth status card expected by `SettingsCloudAuth.test.jsx` and `CloudAuthSettingsSkeleton`, resolving unused-var lint warnings and test failure.
   - Update `README.md`, `.env.example`, and `server/scripts/verify-frontend-contract.js`.
