# Autonomous PRD Execution Workflow Architecture

**Target Specs:** [`prd/PRD.md`](../../prd/PRD.md) (Phases 0–5 + Global Verification)  
**Orchestrator Script:** [`scripts/workflow/execute-prds.py`](../../scripts/workflow/execute-prds.py)  
**Pre-Flight Setup Wizard:** [`scripts/setup-google-oauth.sh`](../../scripts/setup-google-oauth.sh)

---

## 1. Architectural Foundations (Industry & Harness Best Practices)

Grounded in Anthropic's _Building Effective Agents_ / Claude Code harness patterns and spec-first worktree verification loops:

1. **Deterministic Code Controls Flow; LLMs Control Reasoning:**
   - Python orchestration (`execute-prds.py` inside `run_workflow`) deterministically manages phase dependencies, disk state persistence, git branch/worktree merges, shell verification commands (`eslint`, `vitest`, `vite build`, real simulated HTTP E2E), and bounded retry counters (`MAX_RETRIES = 3`).
   - Specialized LLM agents handle non-deterministic tasks: planning, TDD implementation, failure diagnosis, and skeptical adversarial evaluation.
2. **Fresh Context Windows + Externalized Disk Ledger:**
   - Every phase spawns fresh, role-scoped agents reading only the exact PRD slice (`prd/<section>/*`) and disk state files under `.agent-workflow/` (`state.json`, `phase-N-plan.md`, `phase-N-review.json`). Agents never inherit stale conversation bloat from earlier phases.
3. **Evaluator-Optimizer Separation:**
   - Code-writing `Executor` agents (`type_name="self"`) never grade their own work. Every phase passes deterministic shell gates first, then faces **3 parallel read-only Critics** (`type_name="research"`) auditing Security, Database/Architecture, and PRD/Test Compliance.
4. **Zero Collision via Disjoint DAG + Isolated `workspace="share"`:**
   - Coupled foundation/integration phases (`0 -> 1`, `4 -> 5`) execute sequentially on `feat/google-auth-drive-sync`.
   - Disjoint tracks (**Phase 2 `client/` Sign-In UI** `||` **Phase 3 `server/` Drive & Backup**) execute concurrently inside isolated `workspace="share"` worktrees on dedicated branches (`wf/phase-2-client-auth` and `wf/phase-3-drive-backup`) and merge deterministically back before Phase 4 starts.
   - Because `prd/` is listed in `.gitignore`, all `workspace="share"` agents read PRD files via the main repository's absolute `PRD_DIR` path.

---

## 2. Execution DAG Topology

```text
[Stage 00: Deterministic Preflight]
  ├─ Assert clean git working tree (git status --porcelain == "")
  ├─ Checkout/create feature branch: feat/google-auth-drive-sync
  ├─ Verify Node >= 20, Python >= 3.8, baseline lint + server vitest + vite build
  └─ Initialize .agent-workflow/state.json
          │
          ▼
[Phase 0: Security, Presence Lock & Symlink Hardening]  ──▶ (Gates + 3 Critics + Commit)
          │
          ▼
[Phase 1: Hub DB, Secret Custody, Google OAuth & Electron IPC] ──▶ (Gates + 3 Critics + Commit)
          │
          ├───────────────────────────────────────────┐
          ▼ (workspace="share": wf/phase-2-*)         ▼ (workspace="share": wf/phase-3-*)
[Phase 2: Sign-In UI, Auth Guard, 401 Debounce]   [Phase 3: Drive Adapter & Incremental Backup]
  + Setup Client Vitest + RTL                       + FakeDriveAdapter + SSE Job Manager
  (Gates + 3 Critics + Local Commit)                (Gates + 3 Critics + Local Commit)
          │                                           │
          └───────────────────┬───────────────────────┘
                              ▼
             [Deterministic Merge & Parity Gate]
              ├─ git merge --no-ff wf/phase-2-* wf/phase-3-*
              └─ Run combined lint + server vitest + client vitest + vite build
                              │
                              ▼
[Phase 4: 8-Stage Transactional Restore Engine & Rollback] ──▶ (Gates + 3 Critics + Commit)
          │
          ▼
[Phase 5: SyncPage UX, RestorePreviewModal, Settings & E2E] ──▶ (Gates + 3 Critics + Commit)
          │
          ▼
[Stage 99: Global Verification & Completion Audit]
  ├─ Run npm run lint
  ├─ Run npm --prefix server test -- --coverage
  ├─ Run npm --prefix client test
  ├─ Run npm run build
  ├─ Run Real Simulated Request E2E (Supertest cookie jar + live local Express & Mock OAuth/Drive HTTP servers + temp ANTIGRAVITY_DATA_DIR)
  ├─ Run Client RTL Multi-Page Flow Tests (`npm --prefix client test`)
  ├─ Run ELECTRON_SMOKE_TEST=1 npm run electron
  ├─ Parallel PRD Completion Audit across all R-* & G-* specs in prd/
  └─ Write .agent-workflow/FINAL_COMPLETION_REPORT.md (Human diff review before main merge/push)
```

---

## 3. Inner Phase Execution Loop (Per-Phase Quality Pipeline)

Every phase `N` executes this exact 6-step deterministic-plus-agentic pipeline:

1. **Step A — Phase Planner (`model="pro"`, `type_name="self"`):**
   - Reads exact `prd/` sections assigned to Phase `N` plus target source files.
   - Freezes exact file list, DB schema/API contracts, and test cases into `.agent-workflow/plans/phase-<N>-plan.md`.
   - Returns structured JSON `{ planPath, targetFiles, acceptanceChecks }`.
2. **Step B — TDD Executor (`model="inherit"`, `type_name="self"`):**
   - Reads `phase-<N>-plan.md`.
   - Writes failing tests (`RED`) matching PRD requirements first, observes test failure, implements production code (`GREEN`), and adheres to DRY, shallow nesting, and security rules.
   - Updates `.agent-workflow/reports/phase-<N>-impl.json`.
3. **Step C — Deterministic Shell Quality Gate (Python `subprocess.run`, NO LLM):**
   - Runs phase-applicable deterministic checks:
     - `npm run lint`
     - `npm --prefix server test`
     - `npm --prefix client test` (Phase 2+)
     - `npm run build`
     - Regex secret-leak scan on modified files + `npm audit --audit-level=high` check when `package.json` changes.
   - If ANY deterministic check fails -> feeds exact failing command + `stderr` tail into a bounded **Self-Heal Fixer** (`max 3` retries). Exhausting 3 retries triggers the **Circuit Breaker** (`status = "halted"`, halts workflow cleanly for human inspection).
4. **Step D — 3 Parallel Independent Read-Only Critics (`type_name="research"`, `workspace="inherit"` or phase worktree):**
   - **Critic 1 — Security & Boundary Auditor (`model="pro"`):** Checks CORS origin enforcement, CSRF/PKCE/state validation, `txSecret`, AES-256-GCM encryption, zero token/secret leaks, `fs.realpathSync()` symlink traversal checks, Zip-Slip defenses, and live `/proc/locks` safety.
   - **Critic 2 — DB Integrity & Architecture Reviewer (`model="pro"`):** Checks SQLite WAL online backup (`db.backup()`), `.db-wal`/`.db-shm` removal before swap, `BEGIN IMMEDIATE` transactions, idempotent `conversations_fts` `DELETE`+`INSERT`, Stage 3 rollback snapshot completeness, DRYness, and error handling.
   - **Critic 3 — PRD & Test-Quality Auditor (`model="flash"`):** Cross-checks `git diff` against every `R-*` requirement in the phase's PRD files, verifies real assertions (no skipped/tautological/vacuous tests), and confirms UI token adherence (`client/src/index.css`).
5. **Step E — Critic Remediation Loop (`max 3` iterations):**
   - If ANY Critic returns `approved: false` with `critical` or `important` findings, a targeted **Fixer** resolves all listed issues, re-runs **Step C Deterministic Gates**, and asks only the dissenting Critic(s) to re-verify. Exhausting 3 iterations trips the **Circuit Breaker**.
6. **Step F — Atomic Phase Checkpoint:**
   - Commits changes locally on the active workflow branch (`feat(phase-N): ...`) — **never pushes**.
   - Updates `.agent-workflow/state.json` (`status: "completed"`, `commitSha`, gate metrics).

---

## 4. Persistent Disk State Schema (`.agent-workflow/state.json`)

```json
{
  "workflowVersion": 1,
  "featureBranch": "feat/google-auth-drive-sync",
  "baseCommit": "061a9b4...",
  "startedAt": "2026-11-29T02:50:00Z",
  "status": "running",
  "phases": {
    "0": {
      "status": "completed",
      "retries": 0,
      "commitSha": "...",
      "criticsApproved": true
    },
    "1": {
      "status": "completed",
      "retries": 1,
      "commitSha": "...",
      "criticsApproved": true
    },
    "2": {
      "status": "in_progress",
      "branch": "wf/phase-2-client-auth",
      "retries": 0
    },
    "3": {
      "status": "in_progress",
      "branch": "wf/phase-3-drive-backup",
      "retries": 0
    },
    "4": { "status": "pending", "retries": 0 },
    "5": { "status": "pending", "retries": 0 }
  },
  "globalVerify": { "status": "pending" }
}
```

- **Resumability:** Passing `Args={"resume": True}` skips phases already marked `"completed"` in `.agent-workflow/state.json`, re-entering cleanly from the exact unfinished phase after a circuit-breaker fix.

---

## 5. Model Allocation & Cost Guardrails

| Role                       | `type_name` | `model`   | Why                                                                    |
| -------------------------- | ----------- | --------- | ---------------------------------------------------------------------- |
| Phase Planner              | `self`      | `pro`     | High-precision contract freezing & dependency analysis                 |
| TDD Executor / Fixer       | `self`      | `inherit` | Full model strength for cryptography, SQLite WAL restore & React state |
| Security & Boundary Critic | `research`  | `pro`     | Adversarial read-only security review isolated from builder context    |
| DB & Architecture Critic   | `research`  | `pro`     | Adversarial read-only audit of transactions, rollbacks & DRYness       |
| PRD & Test Auditor         | `research`  | `flash`   | Fast checklist cross-referencing against `prd/` requirements           |
| Global Completion Auditor  | `research`  | `pro`     | Final holistic requirement-to-code coverage verification               |
