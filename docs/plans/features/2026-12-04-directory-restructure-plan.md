# Directory Restructure & Architectural Cleanup Implementation Plan

> **Architecture Spec:** [DIRECTORY_STRUCTURE.md](../../architecture/DIRECTORY_STRUCTURE.md)  
> **Execution Method:** TDD (`/tdd`) + Parallel/Sequential Subagent Batches (`/subagent-driven-development`)  
> **Goal:** Eliminate layer leaks, duplicate assets, empty/split directories, and duplicated core helpers while keeping all npm/Electron/CLI entrypoints and existing tests green.

---

## Phase 1 — TDD Seam Tests (Red -> Green Anchor)

Before moving or refactoring modules, establish tests at the target public seams:
1. **Asset & Structure Seam Checks (`electron/tests/smoke.test.js` or `server/tests/integration/structureContract.test.js`)**:
   - Verify canonical icon paths exist under `electron/assets/icons/{16,32,512}x*.png` and no redundant `build/` directory exists.
   - Verify `server/src/` contains zero test doubles (`fakeDriveAdapter.js` absent from `server/src/`).
   - Verify `client/src/assets/fonts/` and empty `client/src/services/` & `client/src/utils/` are absent; `client/public/fonts/product-sans/` exists and `client/src/index.css` points to `/fonts/product-sans/`.
2. **Server Seam & Bugfix Unit Tests (Red first)**:
   - `conversationService.getConversationStats`: subagent row with `/worktrees/` workspace resolves parent workspace via `conversation_id` (currently fails because `SELECT` omits `conversation_id`).
   - `conversationService.getConversationTree`: passes `options.rootDir` recursively to child nodes.
   - `server/src/db/sqliteHelpers.js` (`tableExists`), `server/src/config/constants.js` (`ALLOWED_ARTIFACT_CATEGORIES`), `server/src/services/shared/workspaceResolution.js`, `server/src/services/restore/restoreRollback.js` (`pruneStaleRollbackDirs` accepting both `rootDir` and `rollbackRoot`).
3. **Client Seam Unit Tests (Red first)**:
   - `client/src/api/artifacts.js#getArtifactRawUrl` and `client/src/api/operations.js#getExportUrl` respect `window.__API_BASE__` / `?apiPort=` via `buildApiUrl()`.
   - `client/src/lib/download.js` creates blob/anchor download and revokes object URLs cleanly.
   - `client/src/lib/preselect.js` builds canonical `preselect` tokens using `conversation.source` (`ide` -> `antigravity`, else `antigravity-cli`).
   - `client/src/components/settings/CloudAuthSettingsTab.jsx` renders read-only Google OAuth status card matching `SettingsCloudAuth.test.jsx` and `CloudAuthSettingsSkeleton`.

---

## Phase 2 — File Moves, Deletions & Import Link Rewrite Map

### 2.1 Asset & Empty Directory Cleanup
| Action | Path | Reference / Import Link Updates |
|---|---|---|
| Delete dir | `build/` (`icon.png`, `icons/*.png`) | None (`package.json` `build.linux.icon` already uses `electron/assets/icons`) |
| Delete files | `electron/assets/{icon.png,192x192.png,512x512.png,tray-icon.png,tray-icon@2x.png}` | Update `electron/main.js` L195–197 fallback from `assets/icon.png` -> `assets/icons/192x192.png`; update `electron/tray.js` L19–24 candidates to `assets/icons/32x32.png`, `assets/icons/16x16.png` |
| Delete dir | `client/src/assets/fonts/` (and empty `client/src/assets/`) | Update `client/src/index.css` L6, L15, L24, L33 `url("./assets/fonts/product-sans/...")` -> `url("/fonts/product-sans/...")` (matches `client/index.html` preload links) |
| Delete dir | `client/src/services/` | None (empty directory) |

### 2.2 Production Module Moves & New Shared Seams
| Action | Old Path | New Path | Files Whose Imports/References Must Change |
|---|---|---|---|
| Move | `server/src/services/drive/fakeDriveAdapter.js` | `server/tests/helpers/fakeDriveAdapter.js` | `backupEngine.test.js`, `restoreEngine.test.js`, `restoreFaultRollback.test.js`, `driveAdapter.test.js`, `driveIntegration.test.js`, `e2eSimulatedFlow.test.js` -> `import { createFakeDriveAdapter } from "../helpers/fakeDriveAdapter.js"` |
| Move | `client/src/utils/transcriptGrouping.js` | `client/src/lib/transcriptGrouping.js` (delete empty `client/src/utils/`) | `client/src/pages/TranscriptPage.jsx` L14 (`"../lib/transcriptGrouping.js"`), moved `client/src/tests/unit/transcriptGrouping.test.js` (`"../../lib/transcriptGrouping.js"`) |
| Move | `client/src/components/conversations/ProjectsView.jsx` | `client/src/components/projects/ProjectsView.jsx` | Inside `ProjectsView.jsx`: check relative imports (still `../../api/...`, `../../hooks/...`, `../common/...`, `../layout/...`, `../ui/...` — identical depth, plus update `./ProjectCard.jsx` if imported from `../projects/ProjectCard.jsx`!); `client/src/pages/ConversationsPage.jsx` L28 (`"../components/projects/ProjectsView.jsx"`); `client/src/tests/integration/SettingsWiring.test.jsx` (`"../../components/projects/ProjectsView.jsx"`); `server/scripts/verify-frontend-contract.js` L106 (`uiUsages: ["components/projects/ProjectsView.jsx"]`) |
| Create | — | `server/src/config/constants.js` | Export `ALLOWED_ARTIFACT_CATEGORIES`; import in `artifactController.js` & `transcriptController.js` |
| Create | — | `server/src/db/sqliteHelpers.js` | Export `tableExists(db, tableName)`; import in `operationsService.js`, `searchService.js`, `restoreSqlite.js`, `restoreRollback.js`, `backupEngine.js` |
| Create | — | `server/src/services/shared/workspaceResolution.js` | Export `buildRootWorkspaceMap` & `resolveConversationWorkspace`; import in `artifactService.js`, `conversationService.js`, `projectService.js` |
| Create | — | `server/src/utils/oauth/oauthHtmlTemplate.js` | Move `renderElectronOAuthHtml` + icon asset loader from `server/src/utils/oauth/google.js` (adjust icon path depth if same subdir: still `../../../../client/{dist,public}/icon-192x192.png`) |
| Move fn | `server/src/db/hubConnection.js#pruneStaleRollbackDirs` | `server/src/services/restore/restoreRollback.js#pruneStaleRollbackDirs` | Export from `restoreRollback.js` (accepting `{ rootDir, rollbackRoot, maxAgeDays, keepLastN }`). Update imports in `server/src/routes/restoreRoutes.js`, `server/src/services/restoreEngine.js`, `server/src/services/drive/syncConfigService.js`, `server/src/db/hubConnection.js` (call from `restoreRollback.js` or inject), and `server/tests/unit/hubDb.test.js` |
| Unify | `createPathError` (`pathSecurity.js`), `createCommandError` (`commandSecurity.js`) | `createHttpError` (`server/src/utils/httpError.js`) | `server/src/utils/pathSecurity.js`, `server/src/utils/commandSecurity.js` import `createHttpError` from `./httpError.js` |
| Create | — | `client/src/lib/download.js` | Export `downloadBlobFile` / `downloadTextFile`; reuse in `ArtifactCard.jsx`, `ConversationCard.jsx`, `SleekMarkdownReader.jsx` |
| Create | — | `client/src/lib/preselect.js` | Export `buildPreselectToken`; reuse in `HomePage.jsx`, `ConversationsPage.jsx`, `TranscriptPage.jsx` |

### 2.3 Server Test Reorganization (`server/tests/`)
Move tests into `unit/`, `integration/`, `live/`, and `helpers/`. For every moved file in `unit/`, `integration/`, `live/`:
- `"../src/..."` -> `"../../src/..."`
- `"./helpers/..."` -> `"../helpers/..."`
- `"../../bin/..."` -> `"../../../bin/..."`
- `"../../electron/..."` -> `"../../../electron/..."`
- `path.resolve(__dirname, "../..")` -> `path.resolve(__dirname, "../../..")` (`securityHardening.test.js`, `phase6.integration.test.js`)
- `fakeDriveAdapter.js` -> `"../helpers/fakeDriveAdapter.js"`

**Target mapping:**
- `server/tests/helpers/`:
  - `testAuth.js`, `testDb.js`, `fakeDriveAdapter.js`, `fixtureBuilders.js` (shared `createRichFixtureGeminiRoot` & `waitForJobTerminal`)
- `server/tests/unit/`:
  - `artifactService.test.js`, `authMiddleware.test.js`, `backupEngine.test.js`, `conversationService.test.js`, `crypto.test.js`, `db.test.js`, `discoveryService.test.js`, `driveAdapter.test.js`, `hubDb.test.js`, `paths.test.js`, `presenceLockService.test.js`, `projectService.test.js` (merged with `projects.test.js`), `restoreEngine.test.js`, `skillService.test.js`, `systemService.test.js`
- `server/tests/integration/`:
  - `artifactsEndpoint.test.js`, `authRoutes.test.js`, `conversations.test.js`, `driveIntegration.test.js`, `e2eSimulatedFlow.test.js`, `frontendApiContract.test.js`, `health.test.js`, `operations.test.js`, `phase4.integration.test.js`, `phase6.integration.test.js`, `pruneOperations.test.js`, `restoreFaultRollback.test.js`, `search.test.js`, `securityHardening.test.js` (fix quote regex `'127.0.0.1'` -> `['"]127\.0\.0\.1['"]`), `skillsEndpoint.test.js`, `storageApi.test.js`, `storageOperations.test.js`, `storageService.test.js`, `systemApi.test.js`, `transcript.test.js`
- `server/tests/live/`:
  - `phase1.integration.test.js`, `phase2.integration.test.js`, `phase3.integration.test.js`
  - Add `server/vitest.config.js` excluding `tests/live/**` from default `vitest run`, and add `"test:live": "vitest run tests/live"` in `server/package.json`!
- **Move out of `server/tests/` to `client/src/tests/unit/`:**
  - `server/tests/clientApi.test.js` -> `client/src/tests/unit/clientApi.test.js` (update `"../../client/src/api/client.js"` -> `"../../api/client.js"`)
  - `server/tests/transcriptGrouping.test.js` -> `client/src/tests/unit/transcriptGrouping.test.js` (update `"../../client/src/utils/transcriptGrouping.js"` -> `"../../lib/transcriptGrouping.js"`)

### 2.4 Client Test Reorganization (`client/src/tests/`)
Keep `client/src/tests/setup.js` at `client/src/tests/setup.js` (referenced by `client/vitest.config.js`).
Move test files into `unit/`, `components/`, `integration/`:
- For every moved test file:
  - `"../<dir>/..."` -> `"../../<dir>/..."` (including `vi.mock("../...")` -> `vi.mock("../../...")` in `ContextMenu.test.jsx` and `SettingsSkeletonsAndErrors.test.jsx`!)
  - `"../App.jsx"` -> `"../../App.jsx"`
- `client/src/tests/unit/`:
  - `authClient.test.js`, `clientApi.test.js`, `gravityDomCollector.test.js`, `gravityPhysics.test.js`, `transcriptGrouping.test.js`
- `client/src/tests/components/`:
  - `BootScreenAndSidebar.test.jsx`, `ContextMenu.test.jsx`, `GravityEasterEgg.test.jsx`, `ProtectedRoute.test.jsx`, `RestorePreviewModal.test.jsx`, `ScrollTopFadeAndToolbar.test.jsx`, `SettingsCloudAuth.test.jsx`, `SettingsSkeletonsAndErrors.test.jsx`, `TitleBar.test.jsx`, `TranscriptMarkdownCode.test.jsx`
- `client/src/tests/integration/`:
  - `asyncInfinitePages.test.jsx`, `e2eUserFlows.test.jsx`, `SettingsWiring.test.jsx`, `SignInPage.test.jsx`, `SyncPage.test.jsx`, `uxCleanupAndSettings.test.jsx`

### 2.5 Docs, Config & Tooling Updates
| File | Required Changes |
|---|---|
| `docs/plans/` | Move `phase-1..6-plan.md` and `PHASE_CHECKLIST.md` -> `docs/plans/mvp/`; move dated/feature plans (`2026-11-14-*`, `2026-11-20-*`, `transcript-collapsible-ui-plan.md`, `2026-12-04-directory-restructure-plan.md`) -> `docs/plans/features/` (or keep active plan in `docs/plans/`). |
| `eslint.config.js` | Change `"**/build/**"` -> `"build/**"`; add `{ files: ["electron/**/*.cjs"], languageOptions: { sourceType: "commonjs", globals: { ...globals.node, ...globals.browser, ...globals.es2024 } } }`. |
| `package.json` | Add `"dotenv": "^16.4.7"` to `devDependencies`. |
| `server/package.json` | Add `"test:live": "vitest run tests/live"` and `"verify:contract": "node scripts/verify-frontend-contract.js"`. |
| `server/vitest.config.js` | New config excluding `tests/live/**` by default. |
| `.gitignore` | Remove stale `/build/` entry or keep clean. |
| `README.md` & `.env.example` | Fix Vite dev port `5173` -> `3000`, document `3001` API port, accurate test scripts, new directory layout, and Google OAuth/encryption env vars. |
| `client/src/api/{artifacts,operations,transcript}.js` | Use `buildApiUrl()` in `getArtifactRawUrl` and `getExportUrl`; clean up `transcript.js`. |
| `client/src/components/settings/CloudAuthSettingsTab.jsx` | Restore read-only Google OAuth status card (`KeyRound`, `Badge`, `authConfig`) matching `SettingsCloudAuth.test.jsx` and `CloudAuthSettingsSkeleton`. |
| `server/src/services/conversationService.js` | Select `conversation_id` in `getConversationStats`; pass `options` in `getConversationTree` recursion. |
| `server/src/utils/commandSecurity.js` | Update `validateCliResumeTemplate` error text to list `agy, antigravity, gemini`. |

---

## Phase 3 — Verification & Release Gate
1. `npm run lint` — 0 errors, 0 warnings across all JS/JSX/CJS/build scripts.
2. `npm test` — server unit+integration tests, client unit+component+integration tests, electron smoke tests all green.
3. `node server/scripts/verify-frontend-contract.js` — passes 11/11 core endpoints.
4. `npm run build` — Vite production bundle succeeds with single font payload (`/fonts/product-sans/*.ttf` only, no duplicate `dist/assets/*.ttf`).
5. `npm run dist:dir` (and `npm run dist:rpm` if `rpmbuild` present, or `dist:all`) — Electron packaging succeeds cleanly.
6. Clean `git status` & atomic commits to `git`.
