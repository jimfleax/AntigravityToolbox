import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SyncPage } from "../../pages/SyncPage.jsx";
import { AuthProvider } from "../../hooks/useAuth.jsx";
import { ToastProvider } from "../../components/ui/toast.jsx";

function createTestQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false },
    },
  });
}

function jsonResp(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? "OK" : "Error",
    headers: { get: () => "application/json" },
    json: async () => body,
  };
}

const SAMPLE_INVENTORY = {
  chats: [
    {
      entityType: "chat",
      entityKey: "antigravity-cli:c1",
      conversationId: "c1",
      appDataDir: "antigravity-cli",
      title: "Hub Refactor",
      parentConversationId: "",
      nestingDepth: 0,
      stepCount: 12,
      lastModifiedTime: "2026-11-29T10:00:00.000Z",
      projectName: "Hub",
      source: "cli",
      subagentCount: 1,
      estimatedBytes: 4096,
      syncStatus: "never_backed_up",
    },
    {
      entityType: "chat",
      entityKey: "antigravity:c2",
      conversationId: "c2",
      appDataDir: "antigravity",
      title: "IDE Debugging",
      parentConversationId: "",
      nestingDepth: 0,
      stepCount: 5,
      lastModifiedTime: "2026-11-28T10:00:00.000Z",
      projectName: "Docs",
      source: "ide",
      subagentCount: 0,
      estimatedBytes: 2048,
      syncStatus: "modified",
    },
  ],
  artifacts: [
    {
      entityType: "artifact",
      entityKey: "antigravity-cli:c1:artifacts/plan.md",
      conversationId: "c1",
      conversationTitle: "Hub Refactor",
      appDataDir: "antigravity-cli",
      relativePath: "artifacts/plan.md",
      name: "plan.md",
      category: "plan",
      size: 1024,
      modifiedAt: "2026-11-29T10:00:00.000Z",
      syncStatus: "never_backed_up",
    },
  ],
  skills: [
    {
      entityType: "skill",
      entityKey: "config-skills:my-skill",
      slug: "my-skill",
      sourceRoot: "config-skills",
      name: "my-skill",
      description: "Custom skill",
      modifiedAt: "2026-11-29T10:00:00.000Z",
      isSymlink: false,
      symlinkTarget: null,
      fileCount: 2,
      size: 512,
      syncStatus: "backed_up",
    },
  ],
  summary: { chats: 2, artifacts: 1, skills: 1 },
};

function renderSyncPage(initialEntry = "/sync") {
  const queryClient = createTestQueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <MemoryRouter initialEntries={[initialEntry]}>
          <AuthProvider>
            <Routes>
              <Route path="/sync" element={<SyncPage />} />
            </Routes>
          </AuthProvider>
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
}

describe("SyncPage & Cloud Sync Hub", () => {
  const originalFetch = globalThis.fetch;
  const originalEventSource = globalThis.EventSource;
  const originalElectronAPI = window.electronAPI;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    globalThis.EventSource = originalEventSource;
    window.electronAPI = originalElectronAPI;
  });

  function setupDefaultFetch(overrides = {}) {
    return vi.fn(async (url, options = {}) => {
      const urlStr = String(url);
      if (urlStr.includes("/api/auth/session")) {
        return jsonResp(200, {
          authenticated: true,
          offlineGrace: false,
          user: {
            ownerId: "google_1",
            email: "alice@example.com",
            name: "Alice",
            picture: "",
          },
          driveConnected: overrides.connected ?? false,
        });
      }
      if (urlStr.includes("/api/auth/config")) {
        return jsonResp(200, {
          configured: true,
          credentialSource: "env",
          electronLoopback: true,
        });
      }
      if (urlStr.includes("/api/integrations/google-drive/status")) {
        if (overrides.driveStatus)
          return overrides.driveStatus(urlStr, options);
        return jsonResp(200, {
          connected: overrides.connected ?? false,
          folderId: overrides.connected ? "folder-1" : null,
          folderUrl: overrides.connected
            ? "https://drive.google.com/drive/folders/folder-1"
            : null,
          quota: overrides.quota !== undefined ? overrides.quota : null,
          networkOnline: true,
        });
      }
      if (urlStr.includes("/api/sync/config")) {
        if (overrides.syncConfig) return overrides.syncConfig(urlStr, options);
        return jsonResp(200, {
          scheduleMode: "off",
          includeSubagents: true,
          encryptionEnabled: false,
          hasEncryptionCanary: false,
          hasRememberedPassphrase: false,
          lastAutoBackupAt: null,
          updatedAt: null,
          rollbackMaxAgeDays: 7,
          rollbackKeepLastN: 5,
        });
      }
      if (urlStr.includes("/api/sync/inventory")) {
        return jsonResp(200, SAMPLE_INVENTORY);
      }
      if (urlStr.includes("/api/sync/snapshots")) {
        if (overrides.snapshots) return overrides.snapshots(urlStr, options);
        return jsonResp(200, { snapshots: [], networkOnline: true });
      }
      if (
        urlStr.includes("/api/restore/jobs") &&
        !urlStr.includes("/rollback")
      ) {
        if (overrides.restoreJobs)
          return overrides.restoreJobs(urlStr, options);
        return jsonResp(200, { jobs: [] });
      }
      if (overrides.extra) {
        const res = await overrides.extra(urlStr, options);
        if (res) return res;
      }
      return jsonResp(200, {});
    });
  }

  it("renders disconnected Drive card with drive.file scope and XSS-safe ?drive_error= banners", async () => {
    globalThis.fetch = setupDefaultFetch({ connected: false });

    const { unmount } = renderSyncPage("/sync?drive_error=drive_scope_missing");
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /Connect Google Drive/i }),
      ).toBeInTheDocument();
    });
    expect(screen.getAllByText(/drive\.file/i).length).toBeGreaterThan(0);
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toMatch(/permission|scope/i);
    unmount();

    renderSyncPage(
      "/sync?drive_error=%3Cimg%20src%3Dx%20onerror%3Dalert(1)%3E",
    );
    await waitFor(() => {
      const unknownAlert = screen.getByRole("alert");
      expect(unknownAlert).toBeInTheDocument();
      expect(unknownAlert.textContent).not.toContain("<img");
      expect(unknownAlert.textContent).not.toContain("onerror");
    });
  });

  it("supports Electron Drive Connect flow (tx -> openExternal -> poll -> focusWindow, never calling /claim)", async () => {
    const openExternal = vi.fn().mockResolvedValue({ success: true });
    const focusWindow = vi.fn().mockResolvedValue({ success: true });
    window.electronAPI = { isElectron: true, openExternal, focusWindow };

    let connected = false;
    let pollCount = 0;
    const fetchMock = setupDefaultFetch({
      driveStatus: () =>
        jsonResp(200, {
          connected,
          folderId: connected ? "folder-e" : null,
          folderUrl: connected
            ? "https://drive.google.com/drive/folders/folder-e"
            : null,
          quota: connected
            ? {
                usedInDrive: 1024,
                usedByApp: 512,
                limit: null,
                remaining: null,
              }
            : null,
          networkOnline: true,
        }),
      extra: async (urlStr, options) => {
        if (
          urlStr.includes("/api/integrations/google-drive/tx") &&
          options.method === "POST"
        ) {
          return jsonResp(201, {
            txId: "tx-drive-1",
            txSecret: "sec-1",
            authUrl: "https://accounts.google.com/o/oauth2/v2/auth?state=s1",
            expiresAt: new Date(Date.now() + 60000).toISOString(),
          });
        }
        if (
          urlStr.includes("/api/auth/tx/tx-drive-1") &&
          !urlStr.includes("/claim")
        ) {
          pollCount += 1;
          if (pollCount >= 1) {
            connected = true;
            return jsonResp(200, { status: "completed", errorCode: null });
          }
          return jsonResp(200, { status: "pending", errorCode: null });
        }
        if (urlStr.includes("/claim")) {
          throw new Error("Drive connect must never call /claim");
        }
        return null;
      },
    });
    globalThis.fetch = fetchMock;

    const user = userEvent.setup();
    renderSyncPage("/sync");

    const connectBtn = await screen.findByRole("button", {
      name: /Connect Google Drive/i,
    });
    await user.click(connectBtn);

    await waitFor(() => {
      expect(openExternal).toHaveBeenCalledWith(
        "https://accounts.google.com/o/oauth2/v2/auth?state=s1",
      );
      expect(focusWindow).toHaveBeenCalled();
    });

    await waitFor(() => {
      expect(
        screen.getByText(/Unlimited workspace quota/i),
      ).toBeInTheDocument();
    });
    expect(
      fetchMock.mock.calls.some(([u]) => String(u).includes("/claim")),
    ).toBe(false);
  });

  it("displays safe OAuth unconfigured message when Electron Drive tx returns 503 OAUTH_NOT_CONFIGURED", async () => {
    window.electronAPI = {
      isElectron: true,
      openExternal: vi.fn(),
      focusWindow: vi.fn(),
    };

    globalThis.fetch = setupDefaultFetch({
      extra: async (urlStr, options) => {
        if (
          urlStr.includes("/api/integrations/google-drive/tx") &&
          options.method === "POST"
        ) {
          return jsonResp(503, {
            error: {
              code: "OAUTH_NOT_CONFIGURED",
              message: "Google OAuth credentials are not configured",
              retryable: false,
              details: {},
            },
          });
        }
        return null;
      },
    });

    const user = userEvent.setup();
    renderSyncPage("/sync");

    const connectBtn = await screen.findByRole("button", {
      name: /Connect Google Drive/i,
    });
    await user.click(connectBtn);

    expect(
      await screen.findByText(
        /Google OAuth credentials are not configured in the server environment/i,
      ),
    ).toBeInTheDocument();
  });

  it("supports connected quota bar, Disconnect dialog, and immediate Reconnect banner on 401 INTEGRATION_ERROR", async () => {
    let returnRevoked = false;
    let isConnected = true;
    const disconnectMock = vi.fn().mockImplementation(async () => {
      isConnected = false;
      return jsonResp(200, { connected: false });
    });

    const fetchMock = setupDefaultFetch({
      connected: true,
      driveStatus: () => {
        if (returnRevoked) {
          return jsonResp(401, {
            error: { code: "INTEGRATION_ERROR", message: "Token revoked" },
          });
        }
        return jsonResp(200, {
          connected: isConnected,
          folderId: isConnected ? "folder-1" : null,
          folderUrl: isConnected
            ? "https://drive.google.com/drive/folders/folder-1"
            : null,
          quota: isConnected
            ? {
                usedInDrive: 500_000_000,
                usedByApp: 100_000_000,
                limit: 15_000_000_000,
                remaining: 14_500_000_000,
              }
            : null,
          networkOnline: true,
        });
      },
      extra: async (urlStr, options) => {
        if (
          urlStr.includes("/api/integrations/google-drive/disconnect") &&
          options.method === "POST"
        ) {
          return disconnectMock(urlStr, options);
        }
        return null;
      },
    });
    globalThis.fetch = fetchMock;

    const user = userEvent.setup();
    renderSyncPage("/sync");

    await waitFor(() => {
      expect(screen.getByRole("progressbar")).toBeInTheDocument();
      expect(
        screen.getByRole("link", { name: /Open Drive Folder/i }),
      ).toHaveAttribute(
        "href",
        "https://drive.google.com/drive/folders/folder-1",
      );
    });

    // Trigger 401 INTEGRATION_ERROR via Refresh Quota
    returnRevoked = true;
    await user.click(screen.getByRole("button", { name: /Refresh Quota/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/Drive connection revoked or expired/i),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: /Reconnect Google Drive/i }),
      ).toBeInTheDocument();
    });

    // Recover connection and exercise Disconnect confirmation Dialog
    returnRevoked = false;
    isConnected = true;
    // Remount cleanly or refresh: in connected state, click Disconnect -> confirm Disconnect Drive
    const { unmount } = renderSyncPage("/sync");
    await waitFor(() => {
      expect(
        screen.getAllByRole("button", { name: /^Disconnect$/i }).length,
      ).toBeGreaterThan(0);
    });
    await user.click(
      screen.getAllByRole("button", { name: /^Disconnect$/i })[0],
    );
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /Disconnect Drive/i }),
      ).toBeInTheDocument();
    });
    await user.click(screen.getByRole("button", { name: /Disconnect Drive/i }));
    await waitFor(() => {
      expect(disconnectMock).toHaveBeenCalledTimes(1);
    });
    unmount();
  }, 15000);

  it("supports Custom Selection tabs, filters, ?preselect= hydration, and submits exact POST /api/backups payload", async () => {
    const startBackupMock = vi
      .fn()
      .mockResolvedValue(jsonResp(202, { jobId: "job-b1" }));
    const patchSubagentsMock = vi.fn().mockResolvedValue(
      jsonResp(200, {
        scheduleMode: "off",
        includeSubagents: false,
        encryptionEnabled: false,
        hasEncryptionCanary: false,
        hasRememberedPassphrase: false,
        rollbackMaxAgeDays: 7,
        rollbackKeepLastN: 5,
      }),
    );
    globalThis.fetch = setupDefaultFetch({
      connected: true,
      syncConfig: (_u, opts) => {
        if (opts.method === "PATCH") return patchSubagentsMock(_u, opts);
        return jsonResp(200, {
          scheduleMode: "off",
          includeSubagents: true,
          encryptionEnabled: false,
          hasEncryptionCanary: false,
          hasRememberedPassphrase: false,
          lastAutoBackupAt: null,
          updatedAt: null,
          rollbackMaxAgeDays: 7,
          rollbackKeepLastN: 5,
        });
      },
      extra: async (urlStr, options) => {
        if (urlStr.endsWith("/api/backups") && options.method === "POST") {
          return startBackupMock(urlStr, options);
        }
        if (urlStr.includes("/api/sync/jobs/job-b1")) {
          return jsonResp(200, {
            jobId: "job-b1",
            type: "backup",
            status: "completed",
            phase: "completed",
            completed: 1,
            total: 1,
            skipped: 0,
            uploadedBundles: 1,
            reusedBundles: 0,
            bytesTransferred: 1024,
            totalBytes: 1024,
            currentItem: null,
          });
        }
        return null;
      },
    });

    // Mock EventSource
    class MockES {
      constructor() {
        this.listeners = {};
        setTimeout(() => {
          this.listeners.completed?.forEach((fn) =>
            fn({
              data: JSON.stringify({
                jobId: "job-b1",
                status: "completed",
                phase: "completed",
                completed: 1,
                total: 1,
              }),
            }),
          );
        }, 20);
      }
      addEventListener(type, fn) {
        this.listeners[type] = this.listeners[type] || [];
        this.listeners[type].push(fn);
      }
      close() {}
    }
    globalThis.EventSource = MockES;

    const user = userEvent.setup();
    renderSyncPage(
      "/sync?preselect=artifact%3Aantigravity-cli%3Ac1%3Aartifacts%2Fplan.md",
    );

    await waitFor(() => {
      expect(
        screen.getByText(/0 chats · 1 artifact · 0 skills/i),
      ).toBeInTheDocument();
    });

    // Switch to Chats & Sessions tab, test Select All -> Clear -> Select All Matching Filter -> Include Child Subagents -> Skills tab
    await user.click(screen.getByRole("tab", { name: /Chats & Sessions/i }));
    await waitFor(() => {
      expect(screen.getByText("Hub Refactor")).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /^Select All$/i }));
    expect(
      screen.getByText(/2 chats · 1 artifact · 1 skill/i),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^Clear$/i }));
    expect(
      screen.getByText(/0 chats · 0 artifacts · 0 skills/i),
    ).toBeInTheDocument();

    await user.type(
      screen.getByPlaceholderText(/Filter chats, artifacts, or skills/i),
      "Hub Refactor",
    );
    await user.click(
      screen.getByRole("button", { name: /Select All Matching Filter/i }),
    );
    expect(
      screen.getByText(/1 chat · 0 artifacts · 0 skills/i),
    ).toBeInTheDocument();
    await user.clear(
      screen.getByPlaceholderText(/Filter chats, artifacts, or skills/i),
    );

    await user.click(
      screen.getByRole("switch", { name: /Include Child Subagents/i }),
    );
    await waitFor(() => {
      expect(patchSubagentsMock).toHaveBeenCalled();
    });

    // Switch to Skills tab and select my-skill
    await user.click(screen.getByRole("tab", { name: /Skills/i }));
    const skillCheckbox = await screen.findByRole("checkbox", {
      name: /Select skill my-skill/i,
    });
    await user.click(skillCheckbox);
    expect(
      screen.getByText(/1 chat · 0 artifacts · 1 skill/i),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Start Backup/i }));

    await waitFor(() => {
      expect(screen.getByText("Confirm Backup Upload")).toBeInTheDocument();
      expect(screen.getByText("Estimated Upload Size")).toBeInTheDocument();
      expect(screen.getByText("Remaining Drive Space")).toBeInTheDocument();
    });
    await user.click(screen.getByRole("button", { name: /Confirm & Upload/i }));

    await waitFor(() => {
      expect(startBackupMock).toHaveBeenCalledTimes(1);
    });
    const body = JSON.parse(startBackupMock.mock.calls[0][1].body);
    expect(body.selectionMode).toBe("selected");
    expect(body.chatIds).toEqual(["antigravity-cli:c1"]);
    expect(body.skillKeys).toEqual(["config-skills:my-skill"]);
  }, 15000);

  it("handles SSE error fallback to polling and Cancel Safely, plus History & Schedule rollback", async () => {
    const cancelMock = vi
      .fn()
      .mockResolvedValue(
        jsonResp(200, { jobId: "job-poll", status: "cancelled" }),
      );
    const rollbackMock = vi.fn().mockResolvedValue(
      jsonResp(409, {
        error: {
          code: "BLOCKED_ACTIVE_LOCK",
          message: "File locked by PID 4242",
        },
      }),
    );
    const patchConfigMock = vi.fn().mockResolvedValue(
      jsonResp(200, {
        scheduleMode: "daily",
        includeSubagents: true,
        encryptionEnabled: false,
        hasEncryptionCanary: false,
        hasRememberedPassphrase: false,
        rollbackMaxAgeDays: 7,
        rollbackKeepLastN: 5,
      }),
    );

    globalThis.fetch = setupDefaultFetch({
      connected: true,
      syncConfig: (_u, opts) => {
        if (opts.method === "PATCH") return patchConfigMock(_u, opts);
        return jsonResp(200, {
          scheduleMode: "off",
          includeSubagents: true,
          encryptionEnabled: false,
          hasEncryptionCanary: false,
          hasRememberedPassphrase: false,
          rollbackMaxAgeDays: 7,
          rollbackKeepLastN: 5,
        });
      },
      restoreJobs: () =>
        jsonResp(200, {
          jobs: [
            {
              restoreId: "rest-1",
              snapshotId: "snap-1",
              conflictPolicy: "overwrite_newer",
              status: "completed",
              insertedCount: 2,
              updatedCount: 1,
              skippedCount: 0,
              blockedCount: 0,
              integrityStatus: "ok",
              canRollback: true,
              createdAt: "2026-11-29T09:00:00.000Z",
            },
          ],
        }),
      extra: async (urlStr, options) => {
        if (urlStr.endsWith("/api/backups") && options.method === "POST") {
          return jsonResp(202, { jobId: "job-poll" });
        }
        if (urlStr.includes("/api/sync/jobs/job-poll/cancel")) {
          return cancelMock();
        }
        if (urlStr.includes("/api/sync/jobs/job-poll")) {
          return jsonResp(200, {
            jobId: "job-poll",
            type: "backup",
            status: "running",
            phase: "uploading",
            completed: 1,
            total: 4,
            skipped: 0,
            uploadedBundles: 1,
            reusedBundles: 0,
            bytesTransferred: 512,
            totalBytes: 2048,
            currentItem: "Hub Refactor",
          });
        }
        if (urlStr.includes("/api/restore/jobs/rest-1/rollback")) {
          return rollbackMock();
        }
        return null;
      },
    });

    // EventSource fires error immediately so polling fallback activates
    class FailingES {
      constructor() {
        this.listeners = {};
        setTimeout(() => {
          this.listeners.error?.forEach((fn) => fn(new Event("error")));
        }, 5);
      }
      addEventListener(type, fn) {
        this.listeners[type] = this.listeners[type] || [];
        this.listeners[type].push(fn);
      }
      close() {}
    }
    globalThis.EventSource = FailingES;

    const user = userEvent.setup();
    renderSyncPage("/sync");

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /Start Backup/i }),
      ).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /Start Backup/i }));
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /Confirm & Upload/i }),
      ).toBeInTheDocument();
    });
    await user.click(screen.getByRole("button", { name: /Confirm & Upload/i }));

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /Cancel Safely/i }),
      ).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /Cancel Safely/i }));
    await waitFor(() => {
      expect(cancelMock).toHaveBeenCalled();
    });

    // Switch to History & Schedule
    await user.click(
      screen.getByRole("button", { name: /History & Schedule/i }),
    );
    await waitFor(() => {
      expect(screen.getByText("snap-1")).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /^Rollback$/i }));
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /Confirm Rollback/i }),
      ).toBeInTheDocument();
    });
    await user.click(screen.getByRole("button", { name: /Confirm Rollback/i }));

    await waitFor(() => {
      expect(rollbackMock).toHaveBeenCalled();
      expect(screen.getByText(/File locked by PID 4242/i)).toBeInTheDocument();
    });
  });

  it("supports grouped inventory table, smart presets, multi-facet Filter panel, Snapshots filters, and History filters", async () => {
    globalThis.fetch = setupDefaultFetch({
      connected: true,
      snapshots: () =>
        jsonResp(200, {
          networkOnline: true,
          snapshots: [
            {
              snapshotId: "snap-enc-alpha",
              createdAt: "2026-11-29T10:00:00.000Z",
              machineName: "workstation-1",
              encrypted: true,
              chatCount: 2,
              artifactCount: 1,
              skillCount: 0,
              totalBytes: 4096,
            },
            {
              snapshotId: "snap-std-beta",
              createdAt: "2026-11-27T10:00:00.000Z",
              machineName: "laptop-2",
              encrypted: false,
              chatCount: 1,
              artifactCount: 0,
              skillCount: 1,
              totalBytes: 1024,
            },
          ],
        }),
      restoreJobs: () =>
        jsonResp(200, {
          jobs: [
            {
              restoreId: "r1",
              snapshotId: "snap-enc-alpha",
              conflictPolicy: "overwrite_newer",
              status: "completed",
              insertedCount: 2,
              updatedCount: 0,
              skippedCount: 0,
              integrityStatus: "ok",
              canRollback: true,
              createdAt: "2026-11-29T11:00:00.000Z",
            },
            {
              restoreId: "r2",
              snapshotId: "snap-std-beta",
              conflictPolicy: "skip_existing",
              status: "rolled_back",
              insertedCount: 0,
              updatedCount: 1,
              skippedCount: 1,
              integrityStatus: "ok",
              canRollback: false,
              createdAt: "2026-11-28T11:00:00.000Z",
            },
          ],
        }),
    });

    const user = userEvent.setup();
    renderSyncPage("/sync");

    // Quick preset on Full Workspace Backup jumps straight into Custom Selection grouped table
    const needsBackupJump = await screen.findByRole("button", {
      name: /Filter: Needs Backup/i,
    });
    await user.click(needsBackupJump);

    await waitFor(() => {
      expect(screen.getByText("Hub Refactor")).toBeInTheDocument();
      expect(screen.getByText("IDE Debugging")).toBeInTheDocument();
      expect(screen.getByText("plan.md")).toBeInTheDocument();
      // Backed-up skill excluded by active Needs Backup preset
      expect(screen.queryByText("my-skill")).not.toBeInTheDocument();
    });

    // Clear chips via Reset Filters -> all 3 groups (Never Backed Up, Modified, Backed Up) visible
    await user.click(screen.getByRole("button", { name: /Reset Filters/i }));
    await waitFor(() => {
      expect(screen.getByText("my-skill")).toBeInTheDocument();
    });

    // Select an entire status group cleanly
    await user.click(
      screen.getByRole("button", { name: /Select Group \(2\)/i }),
    );
    expect(
      screen.getByText(/1 chat · 1 artifact · 0 skills/i),
    ).toBeInTheDocument();

    // Open friendly multi-facet Filter panel & narrow by IDE source
    await user.click(screen.getByRole("button", { name: /^Filter$/i }));
    await user.click(screen.getByRole("button", { name: /^ide$/i }));
    await waitFor(() => {
      expect(screen.getByText("IDE Debugging")).toBeInTheDocument();
      expect(screen.queryByText("Hub Refactor")).not.toBeInTheDocument();
    });

    // Snapshots tab filters
    await user.click(
      screen.getByRole("button", { name: /Restore from Drive/i }),
    );
    await waitFor(() => {
      expect(screen.getByText("snap-enc-alpha")).toBeInTheDocument();
      expect(screen.getByText("snap-std-beta")).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /^Encrypted$/i }));
    expect(screen.getByText("snap-enc-alpha")).toBeInTheDocument();
    expect(screen.queryByText("snap-std-beta")).not.toBeInTheDocument();

    // History tab filters
    await user.click(
      screen.getByRole("button", { name: /History & Schedule/i }),
    );
    await waitFor(() => {
      expect(screen.getByText("snap-enc-alpha")).toBeInTheDocument();
      expect(screen.getByText("snap-std-beta")).toBeInTheDocument();
    });

    await user.click(
      screen.getByRole("button", { name: /Rollback Ready Only/i }),
    );
    expect(screen.getByText("snap-enc-alpha")).toBeInTheDocument();
    expect(screen.queryByText("snap-std-beta")).not.toBeInTheDocument();
  });
});
