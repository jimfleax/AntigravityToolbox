import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AppRoutes } from "../../App.jsx";
import { AuthProvider } from "../../hooks/useAuth.jsx";
import { ToastProvider } from "../../components/ui/toast.jsx";
import { setBrowserRedirectHandler } from "../../api/auth.js";

function jsonResp(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? "OK" : "Error",
    headers: { get: () => "application/json" },
    json: async () => body,
  };
}

describe("Phase 5 Client Multi-Route E2E User Flows", () => {
  const originalFetch = globalThis.fetch;
  const originalEventSource = globalThis.EventSource;

  beforeEach(() => {
    vi.restoreAllMocks();
    setBrowserRedirectHandler(null);
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    globalThis.EventSource = originalEventSource;
    setBrowserRedirectHandler(null);
  });

  it("completes unauthenticated redirect -> Sign-In -> /conversations Back up to Drive -> Drive Connect -> Backup SSE -> Restore Preview & Execute -> Rollback -> Sign-Out", async () => {
    const state = {
      authenticated: false,
      driveConnected: false,
      snapshots: [],
      restoreJobs: [],
      jobs: new Map(),
    };

    setBrowserRedirectHandler((url) => {
      if (String(url).includes("/api/auth/google")) {
        state.authenticated = true;
      } else if (String(url).includes("/api/integrations/google-drive")) {
        state.driveConnected = true;
      }
    });

    class MockES {
      constructor(url) {
        this.listeners = {};
        const match = String(url).match(/\/api\/sync\/jobs\/([^/]+)\/events/);
        const jobId = match ? decodeURIComponent(match[1]) : "job-1";
        setTimeout(() => {
          const job = state.jobs.get(jobId);
          if (!job) return;
          this.listeners.progress?.forEach((fn) =>
            fn({
              data: JSON.stringify({
                ...job,
                status: "running",
                phase: "uploading",
                completed: 1,
                total: 2,
              }),
            }),
          );
          const completed = {
            ...job,
            status: "completed",
            phase: "completed",
            completed: 2,
            total: 2,
          };
          state.jobs.set(jobId, completed);
          this.listeners.completed?.forEach((fn) =>
            fn({ data: JSON.stringify(completed) }),
          );
        }, 15);
      }
      addEventListener(type, fn) {
        this.listeners[type] = this.listeners[type] || [];
        this.listeners[type].push(fn);
      }
      close() {}
    }
    globalThis.EventSource = MockES;

    globalThis.fetch = vi.fn(async (url, options = {}) => {
      const urlStr = String(url);
      const method = (options.method || "GET").toUpperCase();

      if (urlStr.includes("/api/auth/session")) {
        return jsonResp(200, {
          authenticated: state.authenticated,
          offlineGrace: false,
          user: state.authenticated
            ? {
                ownerId: "google_1",
                email: "e2e@example.com",
                name: "E2E User",
                picture: "",
              }
            : null,
          driveConnected: state.driveConnected,
        });
      }
      if (urlStr.includes("/api/auth/config")) {
        return jsonResp(200, {
          configured: true,
          credentialSource: "env",
          electronLoopback: true,
        });
      }
      if (urlStr.includes("/api/auth/signout") && method === "POST") {
        state.authenticated = false;
        return jsonResp(200, { ok: true });
      }
      if (urlStr.includes("/api/conversations/stats")) {
        return jsonResp(200, { total: 1, totalSteps: 10, projectsCount: 1 });
      }
      if (urlStr.includes("/api/conversations")) {
        return jsonResp(200, {
          data: [
            {
              conversation_id: "conv-e2e-1",
              app_data_dir: "antigravity-cli",
              title: "E2E Conversation",
              preview: "Hello world",
              step_count: 10,
              last_modified_time: "2026-11-29T10:00:00.000Z",
              project_name: "Hub",
              source: "cli",
            },
          ],
          pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
        });
      }
      if (urlStr.includes("/api/projects")) {
        return jsonResp(200, { data: [{ name: "Hub", count: 1 }] });
      }
      if (urlStr.includes("/api/integrations/google-drive/status")) {
        return jsonResp(200, {
          connected: state.driveConnected,
          folderId: state.driveConnected ? "folder-e2e" : null,
          folderUrl: state.driveConnected
            ? "https://drive.google.com/drive/folders/folder-e2e"
            : null,
          quota: state.driveConnected
            ? {
                usedInDrive: 1000,
                usedByApp: 500,
                limit: 10000,
                remaining: 9000,
              }
            : null,
          networkOnline: true,
        });
      }
      if (urlStr.includes("/api/sync/config")) {
        return jsonResp(200, {
          scheduleMode: "off",
          includeSubagents: true,
          encryptionEnabled: false,
          hasEncryptionCanary: false,
          hasRememberedPassphrase: false,
          rollbackMaxAgeDays: 7,
          rollbackKeepLastN: 5,
        });
      }
      if (urlStr.includes("/api/sync/inventory")) {
        return jsonResp(200, {
          chats: [
            {
              entityType: "chat",
              entityKey: "antigravity-cli:conv-e2e-1",
              conversationId: "conv-e2e-1",
              appDataDir: "antigravity-cli",
              title: "E2E Conversation",
              parentConversationId: "",
              nestingDepth: 0,
              stepCount: 10,
              lastModifiedTime: "2026-11-29T10:00:00.000Z",
              projectName: "Hub",
              source: "cli",
              subagentCount: 0,
              estimatedBytes: 2048,
              syncStatus: "never_backed_up",
            },
          ],
          artifacts: [],
          skills: [],
          summary: { chats: 1, artifacts: 0, skills: 0 },
        });
      }
      if (urlStr.endsWith("/api/backups") && method === "POST") {
        const jobId = "job-e2e-backup";
        state.jobs.set(jobId, {
          jobId,
          type: "backup",
          status: "running",
          phase: "uploading",
          completed: 0,
          total: 2,
          uploadedBundles: 1,
          reusedBundles: 0,
          bytesTransferred: 2048,
          totalBytes: 2048,
        });
        state.snapshots = [
          {
            snapshotId: "snap-e2e-1",
            machineName: "e2e-box",
            createdAt: "2026-11-29T10:05:00.000Z",
            encrypted: false,
            chatCount: 1,
            artifactCount: 0,
            skillCount: 0,
            totalBytes: 2048,
          },
        ];
        return jsonResp(202, { jobId });
      }
      if (urlStr.includes("/api/sync/snapshots")) {
        return jsonResp(200, {
          snapshots: state.snapshots,
          networkOnline: true,
        });
      }
      if (urlStr.includes("/api/restore/preview") && method === "POST") {
        return jsonResp(200, {
          planId: "plan-e2e-1",
          snapshotId: "snap-e2e-1",
          expiresAt: new Date(Date.now() + 600000).toISOString(),
          encryptionEnabled: false,
          summary: {
            newCount: 0,
            conflictCount: 1,
            blockedCount: 0,
            orphanedSubagentCount: 0,
          },
          items: {
            new: [],
            conflicts: [
              {
                entityType: "chat",
                entityKey: "antigravity-cli:conv-e2e-1",
                title: "E2E Conversation",
                stepCount: 10,
                lastModifiedTime: "2026-11-29T10:05:00.000Z",
                local: {
                  stepCount: 8,
                  lastModifiedTime: "2026-11-29T09:00:00.000Z",
                },
              },
            ],
            blocked: [],
            orphanedSubagents: [],
          },
          warnings: [],
          unmappedPrefixes: ["/foreign/e2e"],
          suggestedRemaps: [
            { fromPrefix: "/foreign/e2e", toPrefix: "/local/e2e" },
          ],
        });
      }
      if (urlStr.includes("/api/restore/execute") && method === "POST") {
        const jobId = "job-e2e-restore";
        const restoreId = "rest-e2e-1";
        state.jobs.set(jobId, {
          jobId,
          type: "restore",
          restoreId,
          status: "running",
          phase: "swapping_files",
          completed: 0,
          total: 2,
          bytesTransferred: 2048,
          totalBytes: 2048,
          result: {
            restoreId,
            insertedCount: 0,
            updatedCount: 1,
            skippedCount: 0,
            blockedCount: 0,
            integrityStatus: "ok",
          },
        });
        state.restoreJobs = [
          {
            restoreId,
            snapshotId: "snap-e2e-1",
            conflictPolicy: "overwrite_newer",
            status: "completed",
            insertedCount: 0,
            updatedCount: 1,
            skippedCount: 0,
            blockedCount: 0,
            integrityStatus: "ok",
            canRollback: true,
            createdAt: "2026-11-29T10:06:00.000Z",
          },
        ];
        return jsonResp(202, { jobId, restoreId });
      }
      if (
        urlStr.includes("/api/restore/jobs/rest-e2e-1/rollback") &&
        method === "POST"
      ) {
        return jsonResp(200, {
          restoreId: "rest-e2e-1",
          status: "rolled_back",
          restoredFiles: 1,
          restoredDbRows: 1,
        });
      }
      if (urlStr.includes("/api/restore/jobs")) {
        return jsonResp(200, { jobs: state.restoreJobs });
      }
      return jsonResp(200, {});
    });

    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false, gcTime: 0 },
        mutations: { retry: false },
      },
    });

    const user = userEvent.setup();
    render(
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <MemoryRouter initialEntries={["/sync"]}>
            <AuthProvider>
              <AppRoutes />
            </AuthProvider>
          </MemoryRouter>
        </ToastProvider>
      </QueryClientProvider>,
    );

    // 1. Unauthenticated /sync -> redirected to /signin
    const signInBtn = await screen.findByRole("button", {
      name: /Continue with Google/i,
    });
    await user.click(signInBtn);
    await queryClient.invalidateQueries({ queryKey: ["auth", "session"] });

    // 2. Authenticated on /sync -> navigate to /conversations and click "Back up to Drive"
    await waitFor(
      () => {
        expect(screen.getByText(/Cloud Backup & Restore/i)).toBeInTheDocument();
      },
      { timeout: 5000 },
    );

    await user.click(screen.getByRole("link", { name: /Conversations/i }));
    const backupQuickBtn = await screen.findByRole(
      "button",
      { name: /Back up to Drive/i },
      { timeout: 5000 },
    );
    await user.click(backupQuickBtn);

    // 3. Back on /sync?preselect=... with 1 chat selected; Connect Google Drive
    await waitFor(() => {
      expect(
        screen.getByText(/1 chat · 0 artifacts · 0 skills/i),
      ).toBeInTheDocument();
    });

    await user.click(
      screen.getByRole("button", { name: /Connect Google Drive/i }),
    );
    await queryClient.invalidateQueries({ queryKey: ["drive", "status"] });

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /Start Backup/i }),
      ).toBeEnabled();
    });

    // 4. Start Backup -> Confirm Upload Size & Drive Space -> SSE completes
    await user.click(screen.getByRole("button", { name: /Start Backup/i }));
    const confirmUploadBtn = await screen.findByRole("button", {
      name: /Confirm & Upload/i,
    });
    await user.click(confirmUploadBtn);
    await waitFor(() => {
      expect(screen.getByText(/Backup Job/i)).toBeInTheDocument();
      expect(screen.getAllByText(/Completed/i).length).toBeGreaterThan(0);
    });

    // 5. Switch to Restore from Drive -> open preview -> Execute Restore -> Rollback
    await user.click(
      screen.getByRole("button", { name: /Restore from Drive/i }),
    );
    const restoreBtn = await screen.findByRole("button", {
      name: /Restore Entire Snapshot/i,
    });
    await user.click(restoreBtn);

    const execRestoreBtn = await screen.findByRole("button", {
      name: /Execute Restore/i,
    });
    await user.click(execRestoreBtn);

    const rollbackBtn = await screen.findByRole("button", {
      name: /Rollback This Restore/i,
    });
    await user.click(rollbackBtn);

    // 6. Sign out from Sidebar -> returns to /signin
    await user.click(screen.getByRole("button", { name: /Sign Out/i }));
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /Continue with Google/i }),
      ).toBeInTheDocument();
    });
  }, 15000);
});
