import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider } from "../../hooks/useAuth.jsx";
import { ToastProvider } from "../../components/ui/toast.jsx";
import { SETTINGS_STORAGE_KEY } from "../../hooks/useSettings.js";
import { AppRoutes } from "../../App.jsx";
import { HomePage } from "../../pages/HomePage.jsx";
import { getDynamicGreeting } from "../../lib/formatters.js";
import { ArtifactsPage } from "../../pages/ArtifactsPage.jsx";
import { TranscriptPage } from "../../pages/TranscriptPage.jsx";
import { TerminalSettingsTab } from "../../components/settings/TerminalSettingsTab.jsx";
import { StorageBreakdownTab } from "../../components/settings/StorageBreakdownTab.jsx";
import { StorageMaintenanceTab } from "../../components/settings/StorageMaintenanceTab.jsx";

function jsonResp(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? "OK" : "Error",
    headers: { get: () => "application/json" },
    json: async () => body,
  };
}

function renderWithProviders(ui, initialEntry = "/") {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false },
    },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <ToastProvider>
          <AuthProvider>{ui}</AuthProvider>
        </ToastProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("UX Cleanup & Wired Settings", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    window.localStorage.clear();
  });

  it("getDynamicGreeting returns time-adaptive morning, afternoon, and evening greetings", () => {
    expect(getDynamicGreeting(new Date(2026, 0, 1, 5, 0))).toBe("Good morning");
    expect(getDynamicGreeting(new Date(2026, 0, 1, 11, 59))).toBe(
      "Good morning",
    );
    expect(getDynamicGreeting(new Date(2026, 0, 1, 12, 0))).toBe(
      "Good afternoon",
    );
    expect(getDynamicGreeting(new Date(2026, 0, 1, 16, 59))).toBe(
      "Good afternoon",
    );
    expect(getDynamicGreeting(new Date(2026, 0, 1, 17, 0))).toBe(
      "Good evening",
    );
    expect(getDynamicGreeting(new Date(2026, 0, 1, 4, 59))).toBe(
      "Good evening",
    );
  });

  it("HomePage renders time-adaptive greeting header, 4 Google brand KPI links with accessible contrast on yellow, and submits search", async () => {
    globalThis.fetch = vi.fn(async (url) => {
      const urlStr = String(url);
      if (urlStr.includes("/api/auth/session")) {
        return jsonResp(200, {
          authRequired: false,
          authenticated: true,
          user: null,
        });
      }
      if (urlStr.includes("/api/conversations/stats")) {
        return jsonResp(200, {
          total_conversations: 12,
          active_presence_count: 1,
          total_steps: 340,
          top_projects: [{ name: "Alpha" }, { name: "Beta" }],
        });
      }
      if (urlStr.includes("/api/conversations")) {
        return jsonResp(200, {
          data: [],
          pagination: { page: 1, total: 0, totalPages: 1 },
        });
      }
      return jsonResp(404, {});
    });

    const user = userEvent.setup();
    renderWithProviders(
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route
          path="/conversations"
          element={<div data-testid="conversations-dest">Conversations</div>}
        />
      </Routes>,
      "/",
    );

    expect(
      screen.getByRole("heading", {
        name: /^Good (morning|afternoon|evening)!$/,
      }),
    ).toBeInTheDocument();

    const sessionsCard = await screen.findByRole("link", {
      name: /view all sessions/i,
    });
    const locksCard = screen.getByRole("link", {
      name: /view active sessions/i,
    });
    const turnsCard = screen.getByRole("link", {
      name: /view sessions ordered by turn count/i,
    });
    const workspacesCard = screen.getByRole("link", {
      name: /view workspace projects/i,
    });

    expect(sessionsCard).toHaveStyle({ backgroundColor: "rgb(66, 133, 244)" });
    expect(locksCard).toHaveStyle({ backgroundColor: "rgb(234, 67, 53)" });
    expect(turnsCard).toHaveStyle({ backgroundColor: "rgb(210, 157, 0)" });
    expect(workspacesCard).toHaveStyle({ backgroundColor: "rgb(52, 168, 83)" });

    // Amber turn-steps card uses white foreground on #d29d00
    expect(turnsCard.querySelector(".text-white")).not.toBeNull();
    // Active Sessions card does not render redundant Live pill
    expect(screen.queryByText("Live")).not.toBeInTheDocument();

    const searchInput = screen.getByPlaceholderText(
      "Search conversations, prompts, or tool calls...",
    );
    await user.type(searchInput, "auth{Enter}");
    expect(await screen.findByTestId("conversations-dest")).toBeInTheDocument();
  });

  it("AppRoutes respects defaultLandingPage setting on initial / visit and allows explicit Home navigation", async () => {
    window.localStorage.setItem(
      SETTINGS_STORAGE_KEY,
      JSON.stringify({ defaultLandingPage: "/conversations" }),
    );

    globalThis.fetch = vi.fn(async (url) => {
      const urlStr = String(url);
      if (urlStr.includes("/api/auth/session")) {
        return jsonResp(200, {
          authRequired: false,
          authenticated: true,
          user: { ownerId: "u1", name: "Dev", email: "dev@example.com" },
        });
      }
      if (urlStr.includes("/api/conversations/stats")) {
        return jsonResp(200, {
          total_conversations: 0,
          active_presence_count: 0,
          total_steps: 0,
          top_projects: [],
        });
      }
      if (urlStr.includes("/api/conversations")) {
        return jsonResp(200, {
          data: [],
          pagination: { page: 1, total: 0, totalPages: 1 },
        });
      }
      return jsonResp(200, {});
    });

    const user = userEvent.setup();
    renderWithProviders(<AppRoutes />, "/");

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: "Conversations" }),
      ).toBeInTheDocument();
    });

    await user.click(screen.getByRole("link", { name: /^Home$/i }));
    await waitFor(() => {
      expect(
        screen.getByRole("heading", {
          name: /^Good (morning|afternoon|evening)!$/,
        }),
      ).toBeInTheDocument();
    });
  });

  it("ArtifactsPage respects artifactsDefaultView setting when view query param is omitted", async () => {
    window.localStorage.setItem(
      SETTINGS_STORAGE_KEY,
      JSON.stringify({ artifactsDefaultView: "grid" }),
    );

    globalThis.fetch = vi.fn(async (url) => {
      const urlStr = String(url);
      if (urlStr.includes("/api/auth/session")) {
        return jsonResp(200, {
          authRequired: false,
          authenticated: true,
          user: null,
        });
      }
      if (urlStr.includes("/api/projects")) {
        return jsonResp(200, { projects: [] });
      }
      if (urlStr.includes("/api/artifacts")) {
        return jsonResp(200, {
          data: [
            {
              conversation_id: "c1",
              relative_path: "plan.md",
              name: "plan.md",
              category: "plan",
            },
          ],
          pagination: {
            page: 1,
            pageSize: 24,
            total: 1,
            totalPages: 1,
            hasMore: false,
          },
          stats: { total: 1, categories: { plan: 1 } },
        });
      }
      return jsonResp(404, {});
    });

    renderWithProviders(<ArtifactsPage />, "/artifacts");

    const gridBtn = await screen.findByRole("button", { name: /^Grid$/i });
    expect(gridBtn).toHaveAttribute("aria-pressed", "true");
  });

  it("TranscriptPage maps status enum, auto-expands ThoughtLine & CallChip from settings, and labels Clear search button", async () => {
    window.localStorage.setItem(
      SETTINGS_STORAGE_KEY,
      JSON.stringify({
        thoughtLinesAutoExpand: true,
        toolCallsAutoExpand: true,
        pollingIntervalMs: 0,
      }),
    );

    globalThis.fetch = vi.fn(async (url) => {
      const urlStr = String(url);
      if (urlStr.includes("/api/auth/session")) {
        return jsonResp(200, {
          authRequired: false,
          authenticated: true,
          user: null,
        });
      }
      if (urlStr.endsWith("/api/conversations/c1/tree")) {
        return jsonResp(200, { tree: null });
      }
      if (urlStr.includes("/api/conversations/c1/artifacts")) {
        return jsonResp(200, { artifacts: [] });
      }
      if (urlStr.includes("/api/conversations/c1/transcript")) {
        return jsonResp(200, {
          conversation_id: "c1",
          total_turns: 1,
          turns: [
            {
              turn_number: 1,
              role: "user",
              clean_prompt: "Inspect status",
              content: "Inspect status",
            },
            {
              turn_number: 2,
              role: "assistant",
              thinking: ["Analyzing request"],
              tool_calls: [
                {
                  id: "tc-1",
                  name: "read_file",
                  summary: "Read README.md",
                  args: { path: "README.md" },
                  output: "Hello",
                  status: "DONE",
                },
              ],
              content: "Done checking.",
            },
          ],
          pagination: { offset: 0, limit: 50, total: 1, hasMore: false },
          summary: { tool_calls_count: 1 },
        });
      }
      if (urlStr.endsWith("/api/conversations/c1")) {
        return jsonResp(200, {
          conversation: {
            conversation_id: "c1",
            title: "Status Check",
            project_name: "Proj",
            step_count: 1,
            status: "CASCADE_RUN_STATUS_DONE",
          },
        });
      }
      return jsonResp(404, {});
    });

    const user = userEvent.setup();
    renderWithProviders(
      <Routes>
        <Route path="/conversations/:id" element={<TranscriptPage />} />
      </Routes>,
      "/conversations/c1",
    );

    expect(await screen.findByText("Completed")).toBeInTheDocument();
    expect(
      screen.queryByText("CASCADE_RUN_STATUS_DONE"),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("CONVERSATIONAL")).not.toBeInTheDocument();

    // Auto-expanded ThoughtLine & CallChip contents are visible immediately
    expect(await screen.findByText("Analyzing request")).toBeInTheDocument();
    expect(screen.getByText("Input Arguments")).toBeInTheDocument();

    // Search clear button has accessible label
    const filterInput = screen.getByPlaceholderText(
      "Filter exchanges & tools...",
    );
    await user.type(filterInput, "Inspect");
    expect(
      screen.getByRole("button", { name: "Clear search" }),
    ).toBeInTheDocument();
  });

  it("TerminalSettingsTab validates template placeholders and StorageBreakdownTab displays live temp size", async () => {
    globalThis.fetch = vi.fn(async (url) => {
      const urlStr = String(url);
      if (urlStr.includes("/api/system/config")) {
        return jsonResp(200, {
          config: {
            terminal_emulator: "auto",
            custom_terminal_command: "",
            cli_resume_template: "agy --conversation {id}",
            launch_cwd_mode: "workspace",
          },
        });
      }
      if (urlStr.includes("/api/system/status")) {
        return jsonResp(200, {
          paths: { geminiRoot: "/tmp/gemini-test" },
          terminal: { detected: "ptyxis", available: ["ptyxis"] },
        });
      }
      if (urlStr.includes("/api/operations/open-terminal-directory")) {
        return jsonResp(200, {
          success: true,
          path: "/tmp/gemini-test",
          terminal: "ptyxis",
          pid: 12345,
        });
      }
      if (urlStr.includes("/api/system/storage")) {
        return jsonResp(200, {
          total_formatted: "420 MB",
          categories: [
            {
              id: "temp_cache",
              name: "Temp Cache",
              bytes: 44040192,
              formatted_size: "42 MB",
              percentage: 10,
              file_count: 3,
              cleanable: true,
            },
          ],
        });
      }
      return jsonResp(200, {});
    });

    const user = userEvent.setup();
    const first = renderWithProviders(<TerminalSettingsTab />, "/settings");

    await screen.findByText("Detected: ptyxis");
    expect(screen.getByText("Valid template")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Test Launcher/i }));
    await screen.findByText("Terminal Launched");
    expect(globalThis.fetch).toHaveBeenCalledWith(
      expect.stringContaining("/api/operations/open-terminal-directory"),
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ path: "/tmp/gemini-test" }),
      }),
    );

    const templateInput = screen.getByPlaceholderText(
      "agy --conversation {id}",
    );
    await user.clear(templateInput);
    await user.type(templateInput, "agy --no-id");
    expect(
      await screen.findByText("Include {id} placeholder"),
    ).toBeInTheDocument();
    first.unmount();

    renderWithProviders(<StorageBreakdownTab />, "/settings");
    expect(
      await screen.findByRole("button", { name: /Clear Temp \(42 MB\)/i }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/~1\.3 GB/i)).not.toBeInTheDocument();
  });

  it("StorageMaintenanceTab reflects real directory existence, IDE state.vscdb, and TerminalSettingsTab shows detection source", async () => {
    globalThis.fetch = vi.fn(async (url) => {
      const urlStr = String(url);
      if (urlStr.includes("/api/system/config")) {
        return jsonResp(200, {
          config: {
            terminal_emulator: "auto",
            custom_terminal_command: "",
            cli_resume_template: "agy --conversation {id}",
            launch_cwd_mode: "workspace",
          },
        });
      }
      if (urlStr.includes("/api/system/status")) {
        return jsonResp(200, {
          driver: "better-sqlite3",
          database: {
            available: false,
            profile: "missing",
            path: "/tmp/gemini-test/antigravity-cli/conversation_summaries.db",
            size_formatted: "0 B",
            wal_mode: false,
            total_conversations: 0,
          },
          ide_state_db: {
            path: "/home/u/.config/Antigravity/User/globalStorage/state.vscdb",
            available: true,
            profile: "vscdb",
            has_antigravity_sync_keys: true,
            size_formatted: "280 KB",
          },
          paths: {
            valid: false,
            geminiRoot: "/tmp/gemini-test",
            rootSource: "env:GEMINI_CLI_HOME",
            projectsJsonExists: false,
            summariesDbExists: false,
            cliBrainExists: false,
            cliPresenceExists: false,
            ideStateVscdb:
              "/home/u/.config/Antigravity/User/globalStorage/state.vscdb",
          },
          terminal: {
            detected: "kitty",
            source: "xdg-terminals.list",
            available: ["kitty", "ghostty"],
          },
          cli_tools: {
            detected: "agy",
            available: ["agy", "antigravity"],
          },
        });
      }
      return jsonResp(200, {});
    });

    const first = renderWithProviders(<StorageMaintenanceTab />, "/settings");
    expect(
      await screen.findByText("IDE Global State (state.vscdb)"),
    ).toBeInTheDocument();
    expect(screen.getByText(/env:GEMINI_CLI_HOME/)).toBeInTheDocument();
    // Should NOT show hardcoded "Mounted" or "Active" when cliBrainExists & cliPresenceExists are false
    expect(screen.queryByText("Mounted")).not.toBeInTheDocument();
    expect(screen.queryByText("Active")).not.toBeInTheDocument();
    first.unmount();

    renderWithProviders(<TerminalSettingsTab />, "/settings");
    await screen.findByText("Detected: kitty");
    expect(screen.getByText(/xdg-terminals\.list/)).toBeInTheDocument();
    expect(screen.getByText(/CLI tools: agy, antigravity/i)).toBeInTheDocument();
  });
});
