# Kernel-Aware Presence Lock Detection & Safe Pruning Implementation Plan

**Goal:** Enhance Antigravity presence lock detection to verify active OS kernel file locks (`flock` via `/proc/locks`), distinguish genuine live agent sessions from abandoned/stale lock files, and provide safe stale-lock pruning.

**Architecture:** A dedicated `presenceLockService.js` inspects Linux kernel advisory locks (`/proc/locks`) and verifies process liveness by inode and PID, falling back safely on non-Linux or test environments. `conversationService`, `discoveryService`, and `operationsService` integrate this service so live counts, session audits, and deletion guards reflect real running agents rather than historical leftover files. A new maintenance endpoint `POST /api/presence/prune` enables automated and on-demand cleanup of unheld lock files.

**Tech Stack:** Node.js 22 (ESM), Linux `/proc/locks` inspection, Express 4, Vitest, Supertest.

---

### Task 1: Kernel-Aware Lock Service (`presenceLockService.js`)

**Files:**

- Create: `server/src/services/presenceLockService.js`
- Test: `server/tests/presenceLockService.test.js`

**Step 1: Write the failing test**
Create `server/tests/presenceLockService.test.js`:

```javascript
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import {
  parseProcLocks,
  getHeldInodes,
  isLockFileHeld,
  getLivePresenceLocks,
  pruneStalePresenceLocks,
} from "../src/services/presenceLockService.js";

describe("presenceLockService", () => {
  let tempDir;
  let presenceDir;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-lock-test-"));
    presenceDir = path.join(tempDir, "presence");
    fs.mkdirSync(presenceDir, { recursive: true });
  });

  afterEach(() => {
    if (fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  describe("parseProcLocks", () => {
    it("parses FLOCK ADVISORY WRITE entries and extracts inodes", () => {
      const sampleLocks = [
        "1: FLOCK  ADVISORY  WRITE 54907 00:23:4884492 0 EOF",
        "2: POSIX  ADVISORY  READ  1234 00:23:1111111 0 EOF",
        "3: FLOCK  ADVISORY  WRITE 56596 00:23:4884058 0 EOF",
      ].join("\n");

      const inodes = parseProcLocks(sampleLocks);
      expect(inodes.has(4884492)).toBe(true);
      expect(inodes.has(4884058)).toBe(true);
      expect(inodes.has(1111111)).toBe(false);
    });

    it("handles empty or malformed content gracefully", () => {
      expect(parseProcLocks("").size).toBe(0);
      expect(parseProcLocks("invalid line").size).toBe(0);
    });
  });

  describe("isLockFileHeld", () => {
    it("returns true when file inode is in held set", () => {
      const lockPath = path.join(presenceDir, "session-1.lock");
      fs.writeFileSync(lockPath, "");
      const stat = fs.statSync(lockPath);

      const heldInodes = new Set([stat.ino]);
      expect(isLockFileHeld(lockPath, { heldInodes })).toBe(true);
    });

    it("returns false when file inode is not in held set", () => {
      const lockPath = path.join(presenceDir, "stale-session.lock");
      fs.writeFileSync(lockPath, "");

      const heldInodes = new Set([9999999]);
      expect(isLockFileHeld(lockPath, { heldInodes })).toBe(false);
    });
  });

  describe("getLivePresenceLocks", () => {
    it("filters out stale lock files when heldInodes is supplied", () => {
      const activeLock = path.join(presenceDir, "active-1.lock");
      const staleLock = path.join(presenceDir, "stale-1.lock");
      fs.writeFileSync(activeLock, "");
      fs.writeFileSync(staleLock, "");

      const activeStat = fs.statSync(activeLock);
      const heldInodes = new Set([activeStat.ino]);

      const live = getLivePresenceLocks(presenceDir, { heldInodes });
      expect(live.has("active-1")).toBe(true);
      expect(live.has("stale-1")).toBe(false);
      expect(live.size).toBe(1);
    });
  });

  describe("pruneStalePresenceLocks", () => {
    it("safely deletes unheld lock files and preserves held ones", () => {
      const activeLock = path.join(presenceDir, "active-1.lock");
      const staleLock1 = path.join(presenceDir, "stale-1.lock");
      const staleLock2 = path.join(presenceDir, "stale-2.lock");
      fs.writeFileSync(activeLock, "");
      fs.writeFileSync(staleLock1, "");
      fs.writeFileSync(staleLock2, "");

      const activeStat = fs.statSync(activeLock);
      const heldInodes = new Set([activeStat.ino]);

      const result = pruneStalePresenceLocks(presenceDir, { heldInodes });
      expect(result.pruned).toEqual(
        expect.arrayContaining(["stale-1", "stale-2"]),
      );
      expect(result.active).toEqual(["active-1"]);
      expect(fs.existsSync(activeLock)).toBe(true);
      expect(fs.existsSync(staleLock1)).toBe(false);
      expect(fs.existsSync(staleLock2)).toBe(false);
    });
  });
});
```

**Step 2: Run test to verify it fails**
Run: `npm --prefix server test tests/presenceLockService.test.js`
Expected: FAIL (Cannot find module `../src/services/presenceLockService.js`)

**Step 3: Write minimal implementation**
Create `server/src/services/presenceLockService.js`:
Implement `parseProcLocks`, `getHeldInodes`, `isLockFileHeld`, `getLivePresenceLocks`, and `pruneStalePresenceLocks`.

**Step 4: Run test to verify it passes**
Run: `npm --prefix server test tests/presenceLockService.test.js`
Expected: PASS

---

### Task 2: Integrate `presenceLockService` into `conversationService.js` and `discoveryService.js`

**Files:**

- Modify: `server/src/services/conversationService.js`
- Modify: `server/src/services/discoveryService.js`
- Test: `server/tests/conversationService.test.js`
- Test: `server/tests/discoveryService.test.js`

**Step 1: Write the failing tests**

- In `server/tests/conversationService.test.js`, add test asserting `getPresenceLocks` ignores unheld stale lock files when live verification is active.
- In `server/tests/discoveryService.test.js`, add test asserting `auditConversations` reports `staleLocks` and `staleLocksCount`.

**Step 2: Run tests to verify failure**
Run: `npm --prefix server test tests/conversationService.test.js tests/discoveryService.test.js`
Expected: FAIL

**Step 3: Write minimal implementation**

- Update `getPresenceLocks(presenceDir, options)` in `conversationService.js` to call `getLivePresenceLocks`.
- Update `getActiveLocks(options)` and `auditConversations(options)` in `discoveryService.js` to distinguish held vs stale locks.

**Step 4: Run tests to verify pass**
Run: `npm --prefix server test tests/conversationService.test.js tests/discoveryService.test.js`
Expected: PASS

---

### Task 3: Integrate Lock Verification into `operationsService.js`

**Files:**

- Modify: `server/src/services/operationsService.js`
- Test: `server/tests/operations.test.js`

**Step 1: Write the failing test**
In `server/tests/operations.test.js`, add test verifying that a stale unheld `.lock` file does _not_ throw 409 PRESENCE_LOCKED during deletion, but an actively held lock _does_ throw 409.

**Step 2: Run test to verify failure**
Run: `npm --prefix server test tests/operations.test.js`
Expected: FAIL

**Step 3: Write minimal implementation**
Update `isConversationLocked(conversationId, options)` in `operationsService.js` to check `isLockFileHeld(lockPath, options)` rather than naive `fs.existsSync(lockPath)`.

**Step 4: Run test to verify pass**
Run: `npm --prefix server test tests/operations.test.js`
Expected: PASS

---

### Task 4: Expose Prune Endpoint in API & Controller

**Files:**

- Modify: `server/src/controllers/operationsController.js`
- Modify: `server/src/routes/api.js`
- Test: `server/tests/pruneOperations.test.js`

**Step 1: Write the failing test**
Create `server/tests/pruneOperations.test.js` using Supertest against `POST /api/presence/prune` to verify:

- It prunes stale lock files.
- It returns `{ success: true, prunedCount, prunedLocks, activeCount, activeLocks }`.
- It preserves actively held locks.

**Step 2: Run test to verify failure**
Run: `npm --prefix server test tests/pruneOperations.test.js`
Expected: FAIL (404 Not Found)

**Step 3: Write minimal implementation**

- Add `pruneLocks` controller in `operationsController.js`.
- Register `router.post('/presence/prune', pruneLocks)` in `server/src/routes/api.js`.

**Step 4: Run test to verify pass**
Run: `npm --prefix server test tests/pruneOperations.test.js`
Expected: PASS

---

### Verification and Safe Prune Execution

Once all 4 tasks pass their unit and integration tests:

1. Run full test suite: `npm test`
2. Test real live detection: Verify that the app's `active_presence_count` accurately shows **4** instead of **527**.
3. Proceed with Option 1: Safely prune the 523 stale locks using the newly implemented prune service / endpoint or safe command.
