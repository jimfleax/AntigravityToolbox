import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter, Routes, Route, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ContextMenuProvider, useContextMenu } from "../../components/ui/context-menu.jsx";
import { ToastProvider } from "../../components/ui/toast.jsx";
import { AppLayout } from "../../components/layout/AppLayout.jsx";
import { TitleBar } from "../../components/layout/TitleBar.jsx";
import { ConversationCard } from "../../components/conversations/ConversationCard.jsx";
import { ProjectCard } from "../../components/projects/ProjectCard.jsx";
import { ArtifactCard } from "../../components/artifacts/ArtifactCard.jsx";
import { SkillCard } from "../../components/skills/SkillCard.jsx";
import { ExchangeCard } from "../../components/transcript/ExchangeCard.jsx";
import { DriveStatusCard } from "../../components/sync/DriveStatusCard.jsx";
import { SnapshotsList } from "../../components/sync/SnapshotsList.jsx";
import { RestoreHistoryTable } from "../../components/sync/RestoreHistoryTable.jsx";
import { SettingsPathRow } from "../../components/settings/SettingsPrimitives.jsx";

vi.mock("../../hooks/useAuth.jsx", () => ({
  useAuth: () => ({
    authenticated: true,
    user: { name: "Test User", email: "test@example.com" },
    driveConnected: true,
    offlineGrace: false,
    hasActiveSyncJob: false,
    authConfig: { configured: true },
    signOut: vi.fn(),
  }),
  AuthProvider: ({ children }) => children,
}));

function LocationEcho() {
  const loc = useLocation();
  return <div data-testid="location-echo">{loc.pathname + loc.search}</div>;
}

function renderWithProviders(ui, { route = "/", queryClient } = {}) {
  const qc =
    queryClient ||
    new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

  return {
    queryClient: qc,
    ...render(
      <QueryClientProvider client={qc}>
        <ToastProvider>
          <MemoryRouter initialEntries={[route]}>
            <ContextMenuProvider>
              {ui}
              <LocationEcho />
            </ContextMenuProvider>
          </MemoryRouter>
        </ToastProvider>
      </QueryClientProvider>,
    ),
  };
}

function ManyItemsHarness() {
  const { openContextMenu } = useContextMenu();
  const items = Array.from({ length: 30 }, (_, idx) => ({
    id: `item-${idx}`,
    label: `Menu Action ${idx + 1}`,
    onSelect: vi.fn(),
  }));

  return (
    <div onContextMenu={(e) => openContextMenu(e, [])}>
      <div
        data-testid="many-target"
        onContextMenu={(e) => openContextMenu(e, items)}
      >
        Right click me
      </div>
      <input data-testid="editable-input" defaultValue="hello world" />
    </div>
  );
}

describe("ContextMenu system", () => {
  const originalClipboard = navigator.clipboard;
  const originalElectronAPI = window.electronAPI;

  beforeEach(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      writable: true,
      value: {
        writeText: vi.fn().mockResolvedValue(),
        readText: vi.fn().mockResolvedValue("pasted"),
      },
    });
  });

  afterEach(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      writable: true,
      value: originalClipboard,
    });
    window.electronAPI = originalElectronAPI;
    vi.restoreAllMocks();
  });

  it("caps menu height with scrollable container, supports keyboard navigation, and bypasses on Shift+RightClick", () => {
    renderWithProviders(<ManyItemsHarness />);

    const target = screen.getByTestId("many-target");

    // Shift + Right-click should bypass custom context menu
    fireEvent.contextMenu(target, { shiftKey: true, clientX: 50, clientY: 50 });
    expect(screen.queryByTestId("context-menu")).not.toBeInTheDocument();

    // Normal right-click opens scrollable menu with maxHeight
    fireEvent.contextMenu(target, { clientX: 50, clientY: 50 });
    const menu = screen.getByTestId("context-menu");
    expect(menu).toBeInTheDocument();
    expect(menu.style.maxHeight).toBe("min(440px, calc(100vh - 20px))");
    const scrollArea = menu.querySelector(".context-menu-scroll");
    expect(scrollArea).toBeInTheDocument();

    // Escape closes the menu
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByTestId("context-menu")).not.toBeInTheDocument();
  });

  it("injects editable Cut/Copy/Paste/Select All and Copy Selection when applicable", () => {
    renderWithProviders(<ManyItemsHarness />);
    const input = screen.getByTestId("editable-input");
    input.setSelectionRange(0, 5);

    fireEvent.contextMenu(input, { clientX: 20, clientY: 20 });
    expect(screen.getByRole("menuitem", { name: /Cut/i })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /Copy/i })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /Paste/i })).toBeInTheDocument();
    expect(
      screen.getByRole("menuitem", { name: /Select All/i }),
    ).toBeInTheDocument();
  });

  it("renders global outside context menu with default nav, back/forward, reload, and utilities in AppLayout", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const invalidateSpy = vi
      .spyOn(queryClient, "invalidateQueries")
      .mockResolvedValue();

    render(
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <MemoryRouter initialEntries={["/"]}>
            <ContextMenuProvider>
              <Routes>
                <Route path="/" element={<AppLayout />}>
                  <Route
                    index
                    element={<div data-testid="blank-canvas">Home Body</div>}
                  />
                  <Route
                    path="artifacts"
                    element={<div>Artifacts Body</div>}
                  />
                </Route>
              </Routes>
              <LocationEcho />
            </ContextMenuProvider>
          </MemoryRouter>
        </ToastProvider>
      </QueryClientProvider>,
    );

    const blankCanvas = await screen.findByTestId("blank-canvas");
    fireEvent.contextMenu(blankCanvas, { clientX: 120, clientY: 120 });

    const menu = screen.getByTestId("context-menu");
    expect(menu).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /Back/i })).toBeInTheDocument();
    expect(
      screen.getByRole("menuitem", { name: /Forward/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("menuitem", { name: /Refresh Data/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("menuitem", { name: /Reload Window/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /^Home$/i })).toBeInTheDocument();
    expect(
      screen.getByRole("menuitem", { name: /^Conversations$/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("menuitem", { name: /^Artifacts$/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("menuitem", { name: /^Skills$/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("menuitem", { name: /^Cloud Sync$/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("menuitem", { name: /^Settings$/i }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("menuitem", { name: /Refresh Data/i }));
    expect(invalidateSpy).toHaveBeenCalledTimes(1);

    // Reopen and navigate to Artifacts via global menu
    fireEvent.contextMenu(blankCanvas, { clientX: 120, clientY: 120 });
    fireEvent.click(screen.getByRole("menuitem", { name: /^Artifacts$/i }));
    await waitFor(() => {
      expect(screen.getByTestId("location-echo")).toHaveTextContent(
        "/artifacts",
      );
    });
  });

  it("renders TitleBar context menu and invokes About / Minimize / Reload", async () => {
    window.electronAPI = {
      isElectron: true,
      isMaximized: vi.fn().mockResolvedValue(false),
      onMaximizedChange: vi.fn(() => () => {}),
      getAppVersion: vi.fn().mockResolvedValue("1.0.0"),
      reload: vi.fn(),
      minimize: vi.fn(),
      maximize: vi.fn(),
      close: vi.fn(),
    };

    renderWithProviders(<TitleBar />);
    const title = await screen.findByText("Antigravity Toolbox");
    fireEvent.contextMenu(title, { clientX: 100, clientY: 16 });

    expect(
      screen.getByRole("menuitem", { name: /About Antigravity Toolbox/i }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("menuitem", { name: /Minimize/i }));
    expect(window.electronAPI.minimize).toHaveBeenCalledTimes(1);
  });

  it("renders ConversationCard, ProjectCard, ArtifactCard, and SkillCard context menus", async () => {
    const onOpenConv = vi.fn();
    const onCopyId = vi.fn();
    const onFilterProj = vi.fn();
    const onSelectProj = vi.fn();
    const onSelectArt = vi.fn();
    const onSelectSkill = vi.fn();
    const onOpenEditor = vi.fn();

    renderWithProviders(
      <div>
        <ConversationCard
          conversation={{
            conversation_id: "conv-12345678",
            title: "My Chat",
            project_name: "demo-proj",
            step_count: 3,
            source: "cli",
            last_modified_time: new Date().toISOString(),
          }}
          onClick={onOpenConv}
          onCopyId={onCopyId}
          onCopyResume={vi.fn()}
          onFilterProject={onFilterProj}
          onDelete={vi.fn()}
        />
        <ProjectCard
          project={{
            name: "demo-proj",
            workspace_path: "/tmp/demo-proj",
            conversation_count: 5,
            last_activity: new Date().toISOString(),
          }}
          onSelectProject={onSelectProj}
          onCopyPath={vi.fn()}
        />
        <ArtifactCard
          artifact={{
            conversation_id: "conv-12345678",
            name: "plan.md",
            relative_path: "plan.md",
            category: "plan",
            project_name: "demo-proj",
            modified_at: new Date().toISOString(),
          }}
          onSelect={onSelectArt}
          onCopyPath={vi.fn()}
          onFilterProject={onFilterProj}
        />
        <SkillCard
          skill={{
            name: "tdd",
            source: "user",
            path: "/home/user/.gemini/skills/tdd/SKILL.md",
            description: "Test driven dev",
          }}
          onSelect={onSelectSkill}
          onOpenEditor={onOpenEditor}
          onRevealFolder={vi.fn()}
        />
      </div>,
    );

    // ConversationCard
    fireEvent.contextMenu(screen.getByText("My Chat"));
    expect(
      screen.getByRole("menuitem", { name: /Open Transcript/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("menuitem", { name: /Filter by Project: demo-proj/i }),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("menuitem", { name: /Copy Conversation ID/i }),
    );
    expect(onCopyId).toHaveBeenCalledWith("conv-12345678", expect.anything());

    // ProjectCard
    fireEvent.contextMenu(screen.getByText("/tmp/demo-proj"));
    expect(
      screen.getByRole("menuitem", { name: /Open in File Manager/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("menuitem", { name: /Open in Terminal/i }),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("menuitem", { name: /View Project Conversations/i }),
    );
    expect(onSelectProj).toHaveBeenCalledWith("demo-proj");

    // ArtifactCard
    fireEvent.contextMenu(screen.getByText("plan.md"));
    expect(
      screen.getByRole("menuitem", { name: /Open Source Conversation/i }),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("menuitem", { name: /Preview Artifact/i }),
    );
    expect(onSelectArt).toHaveBeenCalled();

    // SkillCard
    fireEvent.contextMenu(screen.getByText("tdd"));
    expect(
      screen.getByRole("menuitem", { name: /Copy "\/tdd"/i }),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("menuitem", { name: /Open in Code Editor/i }),
    );
    expect(onOpenEditor).toHaveBeenCalled();
  });

  it("overrides outer ExchangeCard menu when right-clicking CallChip, ThoughtLine, or ModernCodeBlock", () => {
    renderWithProviders(
      <ExchangeCard
        exchange={{
          id: "ex-1",
          exchange_index: 1,
          userPrompt: "Explain tests",
          assistantResponse: "```js\nconsole.log(1)\n```",
          activity: {
            hasActivity: true,
            totalActions: 1,
            thinking: ["Thinking step 1"],
            toolCalls: [
              {
                id: "tc-1",
                name: "read_file",
                summary: "Read app.js",
                args: { path: "app.js" },
                output: "ok",
                status: "DONE",
              },
            ],
          },
        }}
        isExpanded={true}
        onToggleExpand={vi.fn()}
      />,
    );

    // Inner CallChip wins over ExchangeCard
    fireEvent.contextMenu(screen.getByText("Read app.js"));
    expect(
      screen.getByRole("menuitem", { name: /Copy Input Arguments/i }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("menuitem", { name: /Copy Full Exchange/i }),
    ).not.toBeInTheDocument();

    // Inner ThoughtLine wins over ExchangeCard
    fireEvent.contextMenu(screen.getByText("Internal Reasoning"));
    expect(
      screen.getByRole("menuitem", { name: /Copy Thinking Trace/i }),
    ).toBeInTheDocument();

    // Inner ModernCodeBlock wins over ExchangeCard
    fireEvent.contextMenu(screen.getByText("console.log(1)"));
    expect(
      screen.getByRole("menuitem", { name: /Copy as Markdown Block/i }),
    ).toBeInTheDocument();

    // Outer ExchangeCard opens when right-clicking Exchange header
    fireEvent.contextMenu(screen.getByText("Exchange #1"));
    expect(
      screen.getByRole("menuitem", { name: /Copy Full Exchange/i }),
    ).toBeInTheDocument();
  });

  it("renders Sync and Settings component context menus", () => {
    renderWithProviders(
      <div>
        <DriveStatusCard
          user={{ email: "sync@example.com" }}
          driveStatus={{
            connected: true,
            folderUrl: "https://drive.google.com/drive/folders/123",
            quota: { limit: 1000, usedInDrive: 200, remaining: 800 },
          }}
          onRefreshStatus={vi.fn()}
        />
        <SnapshotsList
          snapshots={[
            {
              snapshotId: "snap-001",
              createdAt: new Date().toISOString(),
              encrypted: false,
              chatCount: 2,
              artifactCount: 1,
              skillCount: 0,
              totalBytes: 2048,
            },
          ]}
          networkOnline={true}
          onRestoreSnapshot={vi.fn()}
        />
        <RestoreHistoryTable
          jobs={[
            {
              restoreId: "rest-001",
              snapshotId: "snap-001",
              createdAt: new Date().toISOString(),
              conflictPolicy: "skip",
              status: "completed",
              canRollback: true,
            },
          ]}
        />
        <SettingsPathRow label="Gemini Root" path="/home/user/.gemini" />
      </div>,
    );

    // DriveStatusCard
    fireEvent.contextMenu(screen.getByText("Google Drive Backup Storage"));
    expect(
      screen.getByRole("menuitem", { name: /Open Drive Folder/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("menuitem", { name: /Copy Connected Email/i }),
    ).toBeInTheDocument();

    // SnapshotsList
    fireEvent.contextMenu(screen.getAllByText("snap-001")[0]);
    expect(
      screen.getByRole("menuitem", { name: /Verify Checksums/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("menuitem", { name: /Restore Entire Snapshot/i }),
    ).toBeInTheDocument();

    // RestoreHistoryTable
    fireEvent.contextMenu(screen.getAllByText("completed")[1]);
    expect(
      screen.getByRole("menuitem", { name: /Rollback Restore/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("menuitem", { name: /Copy Restore ID/i }),
    ).toBeInTheDocument();

    // SettingsPathRow
    fireEvent.contextMenu(screen.getByText("/home/user/.gemini"));
    expect(
      screen.getByRole("menuitem", { name: /Open in File Manager/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("menuitem", { name: /Open in Terminal/i }),
    ).toBeInTheDocument();
  });
});
