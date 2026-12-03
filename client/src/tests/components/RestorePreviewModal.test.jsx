import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RestorePreviewModal } from "../../components/sync/RestorePreviewModal.jsx";

function jsonResp(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? "OK" : "Error",
    headers: { get: () => "application/json" },
    json: async () => body,
  };
}

function renderModal(props = {}) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <RestorePreviewModal
        open={true}
        onOpenChange={vi.fn()}
        snapshot={{
          snapshotId: "snap-enc-1",
          encrypted: true,
          machineName: "other-laptop",
          createdAt: "2026-11-29T10:00:00.000Z",
        }}
        onRestoreStarted={vi.fn()}
        {...props}
      />
    </QueryClientProvider>,
  );
}

describe("RestorePreviewModal & PathRemapperPanel", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("prompts for passphrase on encrypted snapshot, handles inline 400 INVALID_PASSPHRASE, and loads preview on valid passphrase", async () => {
    const previewMock = vi.fn(async (_url, options) => {
      const body = JSON.parse(options.body);
      if (body.passphrase !== "correct-pass") {
        return jsonResp(400, {
          error: {
            code: "INVALID_PASSPHRASE",
            message: "Incorrect decryption passphrase",
          },
        });
      }
      return jsonResp(200, {
        planId: "plan-1",
        snapshotId: "snap-enc-1",
        expiresAt: new Date(Date.now() + 600000).toISOString(),
        encryptionEnabled: true,
        summary: {
          newCount: 1,
          conflictCount: 1,
          blockedCount: 1,
          orphanedSubagentCount: 1,
        },
        items: {
          new: [
            {
              entityType: "chat",
              entityKey: "antigravity-cli:new-1",
              title: "New Chat",
              archiveBytes: 1024,
            },
          ],
          conflicts: [
            {
              entityType: "chat",
              entityKey: "antigravity-cli:conf-1",
              title: "Conflicting Chat",
              stepCount: 20,
              lastModifiedTime: "2026-11-29T11:00:00.000Z",
              local: {
                stepCount: 15,
                lastModifiedTime: "2026-11-29T09:00:00.000Z",
              },
            },
          ],
          blocked: [
            {
              entityType: "chat",
              entityKey: "antigravity-cli:lock-1",
              title: "Locked Chat",
              pid: 9912,
            },
          ],
          orphanedSubagents: [
            {
              entityType: "chat",
              entityKey: "antigravity-cli:sub-1",
              title: "Orphaned Subagent",
              appDataDir: "antigravity-cli",
              parentConversationId: "parent-1",
            },
          ],
        },
        warnings: [
          {
            code: "ORPHANED_SUBAGENT_PARENT",
            message: "Parent chat not selected",
          },
        ],
        unmappedPrefixes: ["/foreign/work"],
        suggestedRemaps: [
          { fromPrefix: "/foreign/work", toPrefix: "/home/user/work" },
        ],
      });
    });

    const executeMock = vi
      .fn()
      .mockResolvedValue(
        jsonResp(202, { jobId: "job-r1", restoreId: "rest-r1" }),
      );

    globalThis.fetch = vi.fn(async (url, options = {}) => {
      const urlStr = String(url);
      if (urlStr.includes("/api/restore/preview"))
        return previewMock(urlStr, options);
      if (urlStr.includes("/api/restore/execute"))
        return executeMock(urlStr, options);
      return jsonResp(200, {});
    });

    const user = userEvent.setup();
    const onRestoreStarted = vi.fn();
    renderModal({ onRestoreStarted });

    // 1. Passphrase prompt visible before preview
    const passInput = await screen.findByLabelText(/Decryption Passphrase/i);
    await user.type(passInput, "wrong-pass");
    await user.click(screen.getByRole("button", { name: /Unlock & Preview/i }));

    // 2. Inline error without closing modal
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        /Incorrect decryption passphrase/i,
      );
    });
    expect(screen.getByLabelText(/Decryption Passphrase/i)).toBeInTheDocument();

    // 3. Valid passphrase loads categorized preview
    await user.clear(passInput);
    await user.type(passInput, "correct-pass");
    await user.click(screen.getByRole("button", { name: /Unlock & Preview/i }));

    await waitFor(() => {
      expect(screen.getByText("New Chat")).toBeInTheDocument();
      expect(screen.getByText("Conflicting Chat")).toBeInTheDocument();
      expect(screen.getByText(/Backup: 20 steps/i)).toBeInTheDocument();
      expect(screen.getByText("Locked Chat")).toBeInTheDocument();
      expect(screen.getByText(/PID 9912/i)).toBeInTheDocument();
      expect(screen.getByText(/Stage 3 rollback/i)).toBeInTheDocument();
    });

    // 4. Test PathRemapperPanel validation (reject relative / .. paths)
    const remapInput = screen.getByDisplayValue("/home/user/work");
    await user.clear(remapInput);
    await user.type(remapInput, "../relative/bad");
    expect(
      screen.getByText(/must be an absolute path without/i),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Execute Restore/i }),
    ).toBeDisabled();

    // Fix remap path and submit
    await user.clear(remapInput);
    await user.type(remapInput, "/local/work");
    const execBtn = screen.getByRole("button", { name: /Execute Restore/i });
    expect(execBtn).toBeEnabled();
    await user.click(execBtn);

    await waitFor(() => {
      expect(executeMock).toHaveBeenCalledTimes(1);
      expect(onRestoreStarted).toHaveBeenCalledWith({
        jobId: "job-r1",
        restoreId: "rest-r1",
      });
    });

    const execPayload = JSON.parse(executeMock.mock.calls[0][1].body);
    expect(execPayload.planId).toBe("plan-1");
    expect(execPayload.pathRemaps).toEqual([
      { fromPrefix: "/foreign/work", toPrefix: "/local/work" },
    ]);
    expect(execPayload.passphrase).toBe("correct-pass");
  }, 15000);
});
