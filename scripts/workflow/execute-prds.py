"""
Autonomous PRD Execution Orchestrator for `run_workflow`.

Executes Phases 0-5 of `/run/media/jimfleax/DEV/Projects/AntigravityConversations/prd/`
with deterministic shell gates, bounded self-healing retries (max 3),
parallel disjoint `workspace="share"` tracks (Phase 2 || Phase 3),
3-angle read-only skeptical critics, and a final global verification gate.

Usage via `run_workflow` tool:
    run_workflow(
        ScriptPath="/abs/path/scripts/workflow/execute-prds.py",
        Description="Autonomous execution of Antigravity Auth, Drive & Restore PRDs",
        Args={"resume": False, "featureBranch": "feat/google-auth-drive-sync"}
    )
"""

from __future__ import annotations

import asyncio
import json
import os
import re
import subprocess
import time
from datetime import datetime, timezone
from pathlib import Path

ROOT_DIR = Path(WORKSPACES[0]) if "WORKSPACES" in globals() and WORKSPACES else Path.cwd()
PRD_DIR = ROOT_DIR / "prd"
STATE_DIR = ROOT_DIR / ".agent-workflow"
PLANS_DIR = STATE_DIR / "plans"
REPORTS_DIR = STATE_DIR / "reports"
STATE_FILE = STATE_DIR / "state.json"

MAX_RETRIES = 4
DEFAULT_BRANCH = (args.get("featureBranch") if "args" in globals() and isinstance(args, dict) else None) or "feat/google-auth-drive-sync"
RESUME_MODE = bool(args.get("resume")) if "args" in globals() and isinstance(args, dict) else False

PHASE_SPECS = {
    0: {
        "name": "Phase 0: Security, Presence Lock & Symlink Hardening",
        "branchMode": "current",
        "prdFiles": [
            "4-technical-specifications/4.1-architecture/PRD.md",
            "4-technical-specifications/4.1-architecture/requirements.md",
            "5-risks-roadmap/5.1-phased-rollout-and-completion-checks/PRD.md",
            "5-risks-roadmap/5.2-testing-and-validation-strategy/PRD.md",
        ],
        "gates": ["lint", "server_test", "build", "secret_scan"],
        "commitMsg": "fix(security): harden CORS, live presence lock checks, symlink realpath validation, and CLI shutdown",
    },
    1: {
        "name": "Phase 1: Hub DB, Secret Custody, Google OAuth & Electron IPC",
        "branchMode": "current",
        "prdFiles": [
            "4-technical-specifications/4.2-auth-and-security/PRD.md",
            "4-technical-specifications/4.2-auth-and-security/requirements.md",
            "4-technical-specifications/4.3-database-and-storage-schema/PRD.md",
            "4-technical-specifications/4.3-database-and-storage-schema/requirements.md",
            "4-technical-specifications/4.6-backend-api-contracts/PRD.md",
        ],
        "gates": ["lint", "server_test", "secret_scan"],
        "commitMsg": "feat(auth): add hub.db, AES-256-GCM secret store, Google OAuth PKCE loopback, and Electron IPC",
    },
    2: {
        "name": "Phase 2: Sign-In UI, Auth Guard, 401 Debounce & Client RTL Harness",
        "branchMode": "share",
        "shareBranch": "wf/phase-2-client-auth",
        "prdFiles": [
            "2-user-experience/2.1-personas-and-flows/PRD.md",
            "2-user-experience/2.2-signin-screen-and-auth-ux/PRD.md",
            "2-user-experience/2.2-signin-screen-and-auth-ux/requirements.md",
            "5-risks-roadmap/5.2-testing-and-validation-strategy/PRD.md",
        ],
        "gates": ["lint", "client_test", "build", "secret_scan"],
        "commitMsg": "feat(client-auth): implement SignInPage, ProtectedRoute, 401 debounce, and client Vitest/RTL suite",
    },
    3: {
        "name": "Phase 3: Google Drive Adapter & Incremental SHA-256 Backup Engine",
        "branchMode": "share",
        "shareBranch": "wf/phase-3-drive-backup",
        "prdFiles": [
            "4-technical-specifications/4.4-google-drive-api-and-packaging/PRD.md",
            "4-technical-specifications/4.4-google-drive-api-and-packaging/requirements.md",
            "4-technical-specifications/4.5-restoration-engine-and-algorithms/PRD.md",
            "4-technical-specifications/4.6-backend-api-contracts/PRD.md",
        ],
        "gates": ["lint", "server_test", "secret_scan"],
        "commitMsg": "feat(drive-backup): add DriveStorageAdapter, incremental SHA-256 bundling, and backup engine",
    },
    4: {
        "name": "Phase 4: 8-Stage Transactional Restoration Engine & Rollback",
        "branchMode": "current",
        "prdFiles": [
            "4-technical-specifications/4.3-database-and-storage-schema/PRD.md",
            "4-technical-specifications/4.5-restoration-engine-and-algorithms/PRD.md",
            "4-technical-specifications/4.5-restoration-engine-and-algorithms/requirements.md",
            "4-technical-specifications/4.6-backend-api-contracts/PRD.md",
        ],
        "gates": ["lint", "server_test", "secret_scan"],
        "commitMsg": "feat(restore): implement 8-stage dry-run restore engine, FTS5 sync, path remapper, and rollback",
    },
    5: {
        "name": "Phase 5: SyncPage Hub UX, RestorePreviewModal, Settings & E2E",
        "branchMode": "current",
        "prdFiles": [
            "2-user-experience/2.3-sync-backup-restore-ux/PRD.md",
            "2-user-experience/2.3-sync-backup-restore-ux/requirements.md",
            "5-risks-roadmap/5.1-phased-rollout-and-completion-checks/PRD.md",
            "5-risks-roadmap/5.2-testing-and-validation-strategy/PRD.md",
        ],
        "gates": ["lint", "client_test", "server_test", "build", "secret_scan"],
        "commitMsg": "feat(sync-ui): build SyncPage selective backup/restore hub, modals, and E2E verification",
    },
}

PLAN_SCHEMA = {
    "type": "object",
    "properties": {
        "planPath": {"type": "string"},
        "targetFiles": {"type": "array", "items": {"type": "string"}},
        "acceptanceChecks": {"type": "array", "items": {"type": "string"}},
    },
    "required": ["planPath", "targetFiles", "acceptanceChecks"],
}

EXEC_SCHEMA = {
    "type": "object",
    "properties": {
        "summary": {"type": "string"},
        "filesModified": {"type": "array", "items": {"type": "string"}},
        "testsAdded": {"type": "array", "items": {"type": "string"}},
        "branch": {"type": "string"},
        "commitSha": {"type": "string"},
    },
    "required": ["summary", "filesModified", "testsAdded"],
}

CRITIC_SCHEMA = {
    "type": "object",
    "properties": {
        "approved": {"type": "boolean"},
        "criticalIssues": {"type": "array", "items": {"type": "string"}},
        "importantIssues": {"type": "array", "items": {"type": "string"}},
        "notes": {"type": "string"},
    },
    "required": ["approved", "criticalIssues", "importantIssues"],
}

AUDIT_SCHEMA = {
    "type": "object",
    "properties": {
        "allRequirementsMet": {"type": "boolean"},
        "missingRequirements": {"type": "array", "items": {"type": "string"}},
        "reportPath": {"type": "string"},
        "summary": {"type": "string"},
    },
    "required": ["allRequirementsMet", "missingRequirements", "reportPath", "summary"],
}


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def run_shell(cmd: str, cwd: Path = ROOT_DIR, env_extra: dict | None = None, timeout: int = 900) -> tuple[int, str]:
    env = os.environ.copy()
    if env_extra:
        env.update(env_extra)
    proc = subprocess.run(
        ["bash", "-lc", cmd],
        cwd=str(cwd),
        env=env,
        capture_output=True,
        text=True,
        timeout=timeout,
    )
    output = (proc.stdout or "") + ("\n" + proc.stderr if proc.stderr else "")
    return proc.returncode, output.strip()


def load_or_init_state(base_commit: str) -> dict:
    STATE_DIR.mkdir(parents=True, exist_ok=True)
    PLANS_DIR.mkdir(parents=True, exist_ok=True)
    REPORTS_DIR.mkdir(parents=True, exist_ok=True)

    if RESUME_MODE and STATE_FILE.exists():
        state = json.loads(STATE_FILE.read_text(encoding="utf-8"))
        state["status"] = "running"
        save_state(state)
        return state

    state = {
        "workflowVersion": 1,
        "featureBranch": DEFAULT_BRANCH,
        "baseCommit": base_commit,
        "startedAt": utc_now(),
        "status": "running",
        "phases": {str(k): {"status": "pending", "retries": 0} for k in PHASE_SPECS},
        "globalVerify": {"status": "pending"},
    }
    save_state(state)
    return state


def save_state(state: dict) -> None:
    tmp = STATE_DIR / f"state.{os.getpid()}.{time.time_ns()}.tmp"
    tmp.write_text(json.dumps(state, indent=2) + "\n", encoding="utf-8")
    tmp.replace(STATE_FILE)


def ensure_workflow_git_exclude() -> None:
    exclude_file = ROOT_DIR / ".git" / "info" / "exclude"
    if not exclude_file.parent.exists():
        return
    existing = exclude_file.read_text(encoding="utf-8") if exclude_file.exists() else ""
    if ".agent-workflow/" not in existing.splitlines():
        prefix = "" if (not existing or existing.endswith("\n")) else "\n"
        exclude_file.write_text(existing + prefix + ".agent-workflow/\n", encoding="utf-8")


def run_deterministic_gates(gates: list[str], cwd: Path = ROOT_DIR) -> tuple[bool, str]:
    failures = []
    for gate in gates:
        if gate == "lint":
            code, out = run_shell("npm run lint", cwd=cwd)
        elif gate == "server_test":
            code, out = run_shell("npm --prefix server test", cwd=cwd)
        elif gate == "client_test":
            code, out = run_shell("npm --prefix client test", cwd=cwd)
        elif gate == "build":
            code, out = run_shell("npm run build", cwd=cwd)
        elif gate == "secret_scan":
            code, out = run_shell(
                r"""git diff --unified=0 HEAD | grep -E "^\+" | grep -vE "^\+\+\+" | """
                r"""grep -nE "(AIza[0-9A-Za-z_-]{35}|GOCSPX-[0-9A-Za-z_-]{20,}|-----BEGIN (RSA |EC |)PRIVATE KEY-----)" || true""",
                cwd=cwd,
            )
            if out.strip():
                code = 1
                out = f"Potential hardcoded secret detected in diff:\n{out}"
            else:
                code = 0
        else:
            code, out = 1, f"Unknown gate: {gate}"

        if code != 0:
            tail = "\n".join(out.splitlines()[-60:])
            failures.append(f"[{gate}] exit={code}\n{tail}")
            break  # Fail fast per deterministic gate cascade
    return (len(failures) == 0), "\n\n".join(failures)


def format_prd_paths(rel_paths: list[str]) -> str:
    return "\n".join(f"- {(PRD_DIR / p).resolve()}" for p in rel_paths)


async def run_critics(
    phase_id: int,
    spec: dict,
    impl_summary: dict,
    branch_hint: str,
    prior_findings: list[dict] | None = None,
) -> list[dict]:
    prd_list = format_prd_paths(spec["prdFiles"])
    diff_target = branch_hint or "HEAD"
    follow_up_note = ""
    if prior_findings:
        follow_up_note = (
            "\n\nRE-VERIFICATION ROUND: Only verify whether these previously reported issues are now resolved "
            "and check for any regressions introduced by the remediation edits:\n"
            f"{json.dumps(prior_findings, indent=2)}\n"
            "Do NOT introduce unrelated nitpicks outside this phase's scope."
        )
    common_ctx = (
        f"Phase {phase_id}: {spec['name']}\n"
        f"Git diff context: inspect changes on branch `{diff_target}` (if different from current HEAD, run `git diff HEAD...{diff_target}` and `git show {diff_target}:<file>`).\n"
        f"PRD files to verify against:\n{prd_list}\n"
        f"Executor summary:\n{json.dumps(impl_summary, indent=2)}\n"
        "Strictly read-only audit. Never skip real assertions."
        f"{follow_up_note}"
    )

    # Model selection rationale (token-efficient):
    # - Note: `"flash"` currently fails in this runtime (`gemini-4-hydrogen-tiered-high` model not found),
    #   so `"inherit"` is used to inherit the session's Medium model instead of `"pro"`.
    # - Security Critic: inherit — checklist-driven read-only audit, pattern matching
    # - DB & Architecture Critic: inherit — structured checklist against known patterns
    # - PRD & Test Critic: inherit — coverage mapping
    # Fixer/Executor agents also use inherit; only Global Completion Auditor uses pro.
    critics = [
        {
            "role": f"P{phase_id} Security Critic",
            "model": "inherit",
            "focus": (
                "Audit strictly for security & containment: CORS loopback allowlist, Origin CSRF checks, "
                "PKCE S256 & single-use OAuth state, txSecret, AES-256-GCM scrypt encryption, zero secret/token leaks, "
                "fs.realpathSync() symlink checks, Zip-Slip defenses, and live /proc/locks checks."
            ),
        },
        {
            "role": f"P{phase_id} DB & Architecture Critic",
            "model": "inherit",
            "focus": (
                "Audit strictly for DB & architecture robustness: SQLite online backup (db.backup()), "
                "WAL/SHM removal before swap, PRAGMA integrity_check, BEGIN IMMEDIATE transactions, "
                "idempotent conversations_fts DELETE+INSERT, Stage 3 rollback snapshot completeness, DRYness, and error handling."
            ),
        },
        {
            "role": f"P{phase_id} PRD & Test Critic",
            "model": "inherit",
            "focus": (
                "Audit strictly for PRD & test fidelity: every requirement R-* in the phase PRD files has concrete "
                "implementation and real Vitest/RTL tests (no vacuous passes or relaxed assertions), and UI matches "
                "client/src/index.css design tokens."
            ),
        },
    ]

    # Run critics SEQUENTIALLY (not parallel) to avoid quota exhaustion.
    # With 2 phases running in parallel each spawning 3 concurrent critics (all pro),
    # we were hitting 6 simultaneous pro-model calls → HTTP 429.
    # Sequential critics within each phase: max 2 concurrent pro calls at once (one per phase).
    for retry_idx in range(4):
        results = []
        rate_limited = False
        for critic in critics:
            try:
                res = await agent(
                    f"{common_ctx}\n\nYour focus:\n{critic['focus']}\nReturn JSON matching CRITIC_SCHEMA.",
                    schema=CRITIC_SCHEMA,
                    role=critic["role"],
                    type_name="research",
                    workspace="inherit",
                    model=critic["model"],
                )
                results.append(res)
            except Exception as exc:
                msg = str(exc)
                is_rate_limit = "429" in msg or "ResourceExhausted" in msg or "RESOURCE_EXHAUSTED" in msg
                if is_rate_limit and retry_idx < 3:
                    wait_s = 30 * (retry_idx + 1)
                    log(f"Phase {phase_id} critic '{critic['role']}' hit 429; backing off {wait_s}s (retry {retry_idx + 1}/3)")
                    await asyncio.sleep(wait_s)
                    rate_limited = True
                    break
                raise
        if rate_limited:
            # restart the full critic loop for this phase
            results = []
            continue
        return results


async def execute_phase(phase_id: int, state: dict, workspace_mode: str = "inherit") -> dict:
    spec = PHASE_SPECS[phase_id]
    phase_state = state["phases"][str(phase_id)]
    if phase_state.get("status") == "completed":
        log(f"Skipping already completed Phase {phase_id}")
        return phase_state

    phase(spec["name"])
    phase_state["status"] = "in_progress"
    save_state(state)

    prd_list = format_prd_paths(spec["prdFiles"])
    plan_file = PLANS_DIR / f"phase-{phase_id}-plan.md"

    branch_hint = DEFAULT_BRANCH
    resumed_share_branch = False
    if workspace_mode == "share":
        share_branch = spec["shareBranch"]
        branch_hint = share_branch
        if RESUME_MODE:
            # Prefer a -fix branch if one exists (created by a previous fixer agent round)
            fix_branch = f"{share_branch}-fix"
            hint_from_state = phase_state.get("shareBranchHint", "")
            # Priority: explicit hint in state > -fix branch > original share branch
            for candidate in [hint_from_state, fix_branch, share_branch]:
                if not candidate:
                    continue
                cnt_code, cnt_out = run_shell(
                    f"git rev-list --count HEAD..{candidate} 2>/dev/null || echo 0", cwd=ROOT_DIR
                )
                if cnt_code == 0 and cnt_out.strip().isdigit() and int(cnt_out.strip()) > 0:
                    share_branch = candidate
                    branch_hint = candidate
                    _, sha_out = run_shell(f"git rev-parse {candidate}", cwd=ROOT_DIR)
                    resumed_share_branch = True
                    log(f"Resuming Phase {phase_id} directly at critics for existing branch `{candidate}` ({sha_out.strip()[:8]})")
                    break

    if resumed_share_branch:
        plan_res = {"planPath": str(plan_file)}
        impl_res = {
            "summary": f"Resumed Phase {phase_id} from existing branch {branch_hint}.",
            "filesModified": [],
            "testsAdded": [],
            "branch": branch_hint,
            "commitSha": sha_out.strip(),
        }
        exec_agent = None
    else:
        # Step A: Planner
        planner_prompt = (
            f"You are the Phase {phase_id} Planner for AntigravityConversations.\n"
            f"Read the PRD specifications at these absolute paths:\n{prd_list}\n"
            "Inspect existing relevant files in the repository and produce a concise, concrete, file-by-file "
            f"implementation plan at `{plan_file}` covering exact schemas, API contracts, edge cases, and TDD test cases.\n"
            "Do NOT edit application source code in this step; write only the plan file and return the JSON result."
        )
        plan_res = await agent(
            planner_prompt,
            schema=PLAN_SCHEMA,
            role=f"P{phase_id} Planner",
            type_name="self",
            workspace="inherit",
            # inherit: structured read-PRDs + write-plan task (flash alias broken in runtime)
            model="inherit",
        )

        branch_instr = ""
        if workspace_mode == "share":
            share_branch = spec["shareBranch"]
            branch_instr = (
                f"\nIMPORTANT WORKTREE RULE: You are running in an isolated `workspace=\"share\"` copy.\n"
                f"1. Create and checkout branch `{share_branch}` from current HEAD (`git checkout -b {share_branch}`).\n"
                f"2. Read PRD files from the main repo absolute paths:\n{prd_list}\n"
                f"3. Read the plan from `{plan_res['planPath']}` (absolute path).\n"
                "4. When tests and lint pass locally, `git add -A && git commit` on that branch, and return `branch` and `commitSha`."
            )

        # Step B: TDD Executor
        exec_prompt = (
            f"You are the Phase {phase_id} TDD Executor.\n"
            f"Follow the validated plan at `{plan_res['planPath']}` and PRD files:\n{prd_list}\n"
            "Workflow:\n"
            "1. Write failing unit/integration tests (`RED`) for the acceptance criteria.\n"
            "2. Run the targeted test command to observe the expected failure.\n"
            "3. Implement minimal, clean, well-factored code (`GREEN`) reusing existing helpers.\n"
            "4. Run targeted tests and `npm run lint` to confirm green.\n"
            f"{branch_instr}\n"
            "Return JSON matching EXEC_SCHEMA."
        )
        exec_agent = agent(
            role=f"P{phase_id} Executor",
            type_name="self",
            workspace=workspace_mode,
            model="inherit",
        )
        impl_res = await exec_agent(exec_prompt, EXEC_SCHEMA)

    # Step C & E: Deterministic Gates + Parallel Critics + Bounded Self-Heal
    attempt = 0
    prior_findings = None
    while attempt < MAX_RETRIES:
        attempt += 1
        phase_state["retries"] = attempt - 1
        save_state(state)

        if workspace_mode == "inherit":
            gates_ok, gate_err = run_deterministic_gates(spec["gates"], cwd=ROOT_DIR)
        elif resumed_share_branch and attempt == 1:
            gates_ok, gate_err = True, ""
        else:
            # Verify inside the share worktree branch via temporary check or agent verification
            # Merge/fetch check happens after share branch returns cleanly
            gates_ok, gate_err = True, ""
            if exec_agent is None:
                fix_branch = f"{branch_hint}-fix"
                exec_agent = agent(
                    role=f"P{phase_id} Fixer",
                    type_name="self",
                    workspace="share",
                    model="inherit",
                )
                check_out = await exec_agent(
                    f"Create branch `{fix_branch}` from `{branch_hint}` (`git checkout -B {fix_branch} {branch_hint}`), "
                    f"run verification commands: {', '.join(spec['gates'])}, fix any failure, commit, and return EXEC_SCHEMA with `branch`='{fix_branch}'.",
                    EXEC_SCHEMA,
                )
            else:
                check_out = await exec_agent(
                    f"Run these deterministic verification commands in your workspace: {', '.join(spec['gates'])} "
                    "(mapping: lint=`npm run lint`, server_test=`npm --prefix server test`, client_test=`npm --prefix client test`, build=`npm run build`). "
                    "Fix any failure, commit updates to your branch, and return updated EXEC_SCHEMA.",
                    EXEC_SCHEMA,
                )
            impl_res = check_out
            if impl_res.get("branch"):
                branch_hint = impl_res["branch"]

        if not gates_ok:
            log(f"Phase {phase_id} deterministic gate failed on attempt {attempt}/{MAX_RETRIES}")
            if attempt >= MAX_RETRIES:
                phase_state["status"] = "halted"
                phase_state["error"] = gate_err
                save_state(state)
                raise RuntimeError(f"CIRCUIT BREAKER: Phase {phase_id} failed deterministic gates after {MAX_RETRIES} retries:\n{gate_err}")
            impl_res = await exec_agent(
                f"Deterministic verification failed:\n```\n{gate_err}\n```\nFix the root cause cleanly and verify.",
                EXEC_SCHEMA,
            )
            continue

        # Run 3 Parallel Read-Only Critics
        critic_results = await run_critics(phase_id, spec, impl_res, branch_hint, prior_findings=prior_findings)
        unapproved = [c for c in critic_results if not c["approved"] or c["criticalIssues"] or c["importantIssues"]]

        if not unapproved:
            log(f"Phase {phase_id} approved by all 3 critics.")
            break

        log(f"Phase {phase_id} critics raised findings on round {attempt}/{MAX_RETRIES}")
        if attempt >= MAX_RETRIES:
            phase_state["status"] = "halted"
            phase_state["error"] = json.dumps(unapproved, indent=2)
            save_state(state)
            raise RuntimeError(f"CIRCUIT BREAKER: Phase {phase_id} critic issues unresolved after {MAX_RETRIES} rounds.")

        prior_findings = unapproved
        findings_text = json.dumps(unapproved, indent=2)
        if exec_agent is None:
            fix_branch = f"{branch_hint}-fix"
            exec_agent = agent(
                role=f"P{phase_id} Fixer",
                type_name="self",
                workspace="share",
                model="inherit",
            )
            impl_res = await exec_agent(
                f"First run `git checkout -B {fix_branch} {branch_hint}`.\n"
                f"Address ALL critical and important issues raised by the independent critics:\n{findings_text}\n"
                f"Re-run tests and lint afterward, commit to `{fix_branch}`, and return EXEC_SCHEMA with `branch`='{fix_branch}'.",
                EXEC_SCHEMA,
            )
            branch_hint = impl_res.get("branch") or fix_branch
        else:
            impl_res = await exec_agent(
                f"Address ALL critical and important issues raised by the independent critics:\n{findings_text}\n"
                "Re-run tests and lint afterward." + (" Commit updated fix to your share branch." if workspace_mode == "share" else ""),
                EXEC_SCHEMA,
            )

    if exec_agent is not None:
        del exec_agent

    # Commit if running in primary workspace
    commit_sha = impl_res.get("commitSha", "")
    if workspace_mode == "inherit":
        code, status_out = run_shell("git status --porcelain", cwd=ROOT_DIR)
        if status_out:
            c_code, c_out = run_shell(f'git add -A && git commit -m "{spec["commitMsg"]}" && git rev-parse HEAD', cwd=ROOT_DIR)
            if c_code != 0:
                raise RuntimeError(f"Git commit failed for Phase {phase_id}: {c_out}")
            commit_sha = c_out.splitlines()[-1].strip()

    phase_state["status"] = "completed"
    phase_state["commitSha"] = commit_sha
    phase_state["branch"] = impl_res.get("branch", DEFAULT_BRANCH)
    phase_state["criticsApproved"] = True
    phase_state["completedAt"] = utc_now()
    save_state(state)
    return phase_state


async def main():
    phase("Stage 00: Preflight & Feature Branch Setup")
    code, status_out = run_shell("git status --porcelain", cwd=ROOT_DIR)
    if code != 0 or (status_out and not RESUME_MODE):
        raise RuntimeError(f"Repository must be clean before starting workflow. `git status --porcelain`:\n{status_out}")

    c_branch, cur_branch = run_shell("git rev-parse --abbrev-ref HEAD", cwd=ROOT_DIR)
    if cur_branch != DEFAULT_BRANCH:
        chk_code, _ = run_shell(f"git rev-parse --verify {DEFAULT_BRANCH}", cwd=ROOT_DIR)
        cmd = f"git checkout {DEFAULT_BRANCH}" if chk_code == 0 else f"git checkout -b {DEFAULT_BRANCH}"
        b_code, b_out = run_shell(cmd, cwd=ROOT_DIR)
        if b_code != 0:
            raise RuntimeError(f"Failed switching to {DEFAULT_BRANCH}: {b_out}")

    _, base_sha = run_shell("git rev-parse HEAD", cwd=ROOT_DIR)
    ensure_workflow_git_exclude()
    state = load_or_init_state(base_sha)

    if not RESUME_MODE:
        ok, err = run_deterministic_gates(["lint", "server_test", "build"], cwd=ROOT_DIR)
        if not ok:
            raise RuntimeError(f"Baseline preflight gates failed before Phase 0:\n{err}")
    log(f"Preflight passed on branch `{DEFAULT_BRANCH}` (base {base_sha[:8]})")

    # Coupled Foundation: Phase 0 -> Phase 1
    await execute_phase(0, state, workspace_mode="inherit")
    await execute_phase(1, state, workspace_mode="inherit")

    # Parallel Disjoint Tracks: Phase 2 (Client UI) || Phase 3 (Server Drive & Backup)
    p2_done = state["phases"]["2"].get("status") == "completed"
    p3_done = state["phases"]["3"].get("status") == "completed"
    if not (p2_done and p3_done):
        phase("Sequential Tracks: Phase 2 (Client) then Phase 3 (Server Drive)")
        # NOTE: Phases 2 & 3 are logically disjoint (client UI vs server Drive adapter) and were
        # originally run in parallel(). However parallel execution caused 2× concurrent critics
        # (up to 6 pro calls simultaneously) → HTTP 429 quota exhaustion.
        # Running them sequentially costs ~same wall-clock time given the quota throttle anyway,
        # and eliminates all rate-limit failures.
        p2_res = await execute_phase(2, state, workspace_mode="share")
        p3_res = await execute_phase(3, state, workspace_mode="share")
        # Merge both branches into DEFAULT_BRANCH
        for label, res in [("Phase 2", p2_res), ("Phase 3", p3_res)]:
            target_ref = res.get("branch") or res.get("commitSha")
            if not target_ref:
                raise RuntimeError(f"{label} share execution did not return a branch or commitSha")
            m_code, m_out = run_shell(f"git merge --no-ff {target_ref} -m 'merge: integrate {label} into {DEFAULT_BRANCH}'", cwd=ROOT_DIR)
            if m_code != 0:
                raise RuntimeError(f"Merge conflict integrating {label} ({target_ref}):\n{m_out}")

        ok, err = run_deterministic_gates(["lint", "server_test", "client_test", "build"], cwd=ROOT_DIR)
        if not ok:
            raise RuntimeError(f"Post-merge parity gate failed after Phases 2+3:\n{err}")

    # Sequential Integration: Phase 4 -> Phase 5
    await execute_phase(4, state, workspace_mode="inherit")
    await execute_phase(5, state, workspace_mode="inherit")

    # Stage 99: Global Verification & PRD Completion Audit
    phase("Stage 99: Global E2E, Electron Smoke & PRD Completion Audit")
    final_ok, final_err = run_deterministic_gates(["lint", "server_test", "client_test", "build", "secret_scan"], cwd=ROOT_DIR)
    if not final_ok:
        raise RuntimeError(f"Global verification gates failed:\n{final_err}")

    e2e_code, e2e_out = run_shell(
        "npm --prefix server test -- tests/e2eSimulatedFlow.test.js && "
        "npm --prefix client test -- src/tests/e2eUserFlows.test.jsx && "
        "ELECTRON_SMOKE_TEST=1 npm run electron",
        cwd=ROOT_DIR,
    )
    if e2e_code != 0:
        raise RuntimeError(f"Global E2E / Electron smoke failed:\n{e2e_out}")

    audit = await agent(
        f"Perform a holistic PRD-to-code Completion Audit across ALL files in `{PRD_DIR}`.\n"
        "Verify every requirement R-* and completion gate in `prd/5-risks-roadmap/5.1-phased-rollout-and-completion-checks/PRD.md` "
        f"against the actual codebase on `{DEFAULT_BRANCH}` and write a comprehensive report to "
        f"`{STATE_DIR / 'FINAL_COMPLETION_REPORT.md'}`.",
        schema=AUDIT_SCHEMA,
        role="Global PRD Completion Auditor",
        type_name="research",
        workspace="inherit",
        model="pro",
    )

    state["globalVerify"] = {"status": "completed", "audit": audit, "completedAt": utc_now()}
    state["status"] = "completed" if audit["allRequirementsMet"] else "audit_gaps_found"
    save_state(state)
    log(f"Workflow finished with status={state['status']}. Report: {audit['reportPath']}")


await main()
