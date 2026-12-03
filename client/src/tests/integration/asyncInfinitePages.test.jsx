import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider } from "../../hooks/useAuth.jsx";
import { ToastProvider } from "../../components/ui/toast.jsx";
import { ConversationsPage } from "../../pages/ConversationsPage.jsx";
import { ArtifactsPage } from "../../pages/ArtifactsPage.jsx";
import { SkillsPage } from "../../pages/SkillsPage.jsx";
import { TranscriptPage } from "../../pages/TranscriptPage.jsx";
import { HomePage } from "../../pages/HomePage.jsx";
import { SettingsPage } from "../../pages/SettingsPage.jsx";
import { SearchModal } from "../../components/modals/SearchModal.jsx";

function jsonResp(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? "OK" : "Error",
    headers: { get: () => "application/json" },
    json: async () => body,
  };
}

function createTestClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false },
    },
  });
}

function renderWithProviders(ui, initialEntry = "/") {
  const client = createTestClient();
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

describe("Async Boundaries, React Suspense & Infinite Scroll Pages", () => {
  const originalFetch = globalThis.fetch;
  const originalIntersectionObserver = window.IntersectionObserver;

  beforeEach(() => {
    vi.restoreAllMocks();
    // Use passive IntersectionObserver so manual Load More and intersection triggers can be tested explicitly
    window.IntersectionObserver = class PassiveIntersectionObserver {
      constructor(cb) {
        this._cb = cb;
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    window.IntersectionObserver = originalIntersectionObserver;
  });

  it("ConversationsPage suspends then paginates via InfiniteScrollSentinel and recovers from ErrorBoundary Retry", async () => {
    let failFirst = true;
    const pages = {
      1: {
        data: [
          {
            conversation_id: "conv-p1-1",
            title: "Page 1 Conversation",
            project_name: "Alpha",
            step_count: 10,
            source: "cli",
            last_modified_time: "2026-11-29T10:00:00.000Z",
          },
        ],
        pagination: {
          page: 1,
          pageSize: 15,
          total: 2,
          totalPages: 2,
          hasMore: true,
          nextPage: 2,
        },
      },
      2: {
        data: [
          {
            conversation_id: "conv-p2-1",
            title: "Page 2 Conversation",
            project_name: "Beta",
            step_count: 6,
            source: "ide",
            last_modified_time: "2026-11-28T10:00:00.000Z",
          },
        ],
        pagination: {
          page: 2,
          pageSize: 15,
          total: 2,
          totalPages: 2,
          hasMore: false,
          nextPage: null,
        },
      },
    };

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
        return jsonResp(200, {
          projects: [{ name: "Alpha" }, { name: "Beta" }],
          total: 2,
        });
      }
      if (urlStr.includes("/api/conversations")) {
        if (failFirst) {
          failFirst = false;
          return jsonResp(500, { error: { message: "Temporary DB failure" } });
        }
        const parsed = new URL(urlStr, "http://localhost");
        const pageNum = Number(parsed.searchParams.get("page") || 1);
        return jsonResp(200, pages[pageNum]);
      }
      return jsonResp(404, {});
    });

    const user = userEvent.setup();
    renderWithProviders(<ConversationsPage />, "/conversations");

    await waitFor(() => {
      expect(
        screen.getByText(/Failed to load conversations/i),
      ).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /Retry/i }));

    await waitFor(() => {
      expect(screen.getByText("Page 1 Conversation")).toBeInTheDocument();
    });
    expect(
      screen.getByText(/Showing 1 of 2 conversations/i),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: /Load More conversations/i }),
    );

    await waitFor(() => {
      expect(screen.getByText("Page 2 Conversation")).toBeInTheDocument();
    });
    expect(screen.getByText("Page 1 Conversation")).toBeInTheDocument();
    expect(
      screen.getByText(/Showing 2 of 2 conversations/i),
    ).toBeInTheDocument();
  });

  it("ArtifactsPage uses Suspense infinite scroll and loads multiple pages in grid mode", async () => {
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
        return jsonResp(200, { projects: [{ name: "Alpha" }], total: 1 });
      }
      if (urlStr.includes("/api/artifacts")) {
        const parsed = new URL(urlStr, "http://localhost");
        const pageNum = Number(parsed.searchParams.get("page") || 1);
        if (pageNum === 1) {
          return jsonResp(200, {
            data: [
              {
                conversation_id: "c1",
                relative_path: "plan.md",
                name: "plan.md",
                category: "plan",
                project_name: "Alpha",
                modified_at: "2026-11-29T10:00:00.000Z",
              },
            ],
            pagination: {
              page: 1,
              pageSize: 24,
              total: 2,
              totalPages: 2,
              hasMore: true,
              nextPage: 2,
            },
            stats: { total: 2, categories: { plan: 1, code: 1 } },
          });
        }
        return jsonResp(200, {
          data: [
            {
              conversation_id: "c2",
              relative_path: "utils.js",
              name: "utils.js",
              category: "code",
              project_name: "Alpha",
              modified_at: "2026-11-28T10:00:00.000Z",
            },
          ],
          pagination: {
            page: 2,
            pageSize: 24,
            total: 2,
            totalPages: 2,
            hasMore: false,
            nextPage: null,
          },
          stats: { total: 2, categories: { plan: 1, code: 1 } },
        });
      }
      return jsonResp(404, {});
    });

    const user = userEvent.setup();
    renderWithProviders(<ArtifactsPage />, "/artifacts?view=grid");

    await waitFor(() => {
      expect(screen.getByText("plan.md")).toBeInTheDocument();
    });

    await user.click(
      screen.getByRole("button", { name: /Load More artifacts/i }),
    );

    await waitFor(() => {
      expect(screen.getByText("utils.js")).toBeInTheDocument();
    });
    expect(screen.getByText("plan.md")).toBeInTheDocument();
  });

  it("SkillsPage uses Suspense infinite scroll to append additional pages cleanly", async () => {
    globalThis.fetch = vi.fn(async (url) => {
      const urlStr = String(url);
      if (urlStr.includes("/api/auth/session")) {
        return jsonResp(200, {
          authRequired: false,
          authenticated: true,
          user: null,
        });
      }
      if (urlStr.includes("/api/skills")) {
        const parsed = new URL(urlStr, "http://localhost");
        const pageNum = Number(parsed.searchParams.get("page") || 1);
        if (pageNum === 1) {
          return jsonResp(200, {
            data: [
              {
                name: "skill-alpha",
                slug: "skill-alpha",
                path: "/tmp/skills/skill-alpha/SKILL.md",
                description: "Alpha skill",
                source: "user",
              },
            ],
            pagination: {
              page: 1,
              pageSize: 24,
              total: 2,
              totalPages: 2,
              hasMore: true,
              nextPage: 2,
            },
            stats: { total: 2, userCount: 2, builtinCount: 0 },
          });
        }
        return jsonResp(200, {
          data: [
            {
              name: "skill-beta",
              slug: "skill-beta",
              path: "/tmp/skills/skill-beta/SKILL.md",
              description: "Beta skill",
              source: "user",
            },
          ],
          pagination: {
            page: 2,
            pageSize: 24,
            total: 2,
            totalPages: 2,
            hasMore: false,
            nextPage: null,
          },
          stats: { total: 2, userCount: 2, builtinCount: 0 },
        });
      }
      return jsonResp(404, {});
    });

    const user = userEvent.setup();
    renderWithProviders(<SkillsPage />, "/skills?view=grid");

    await waitFor(() => {
      expect(screen.getByText("skill-alpha")).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /Load More skills/i }));

    await waitFor(() => {
      expect(screen.getByText("skill-beta")).toBeInTheDocument();
    });
    expect(screen.getByText("skill-alpha")).toBeInTheDocument();
  });

  it("TranscriptPage streams paginated turn chunks and toggles cleanly into virtualized Raw Steps view", async () => {
    const requestedOffsets = [];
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
        const parsed = new URL(urlStr, "http://localhost");
        const offset = Number(parsed.searchParams.get("offset") || 0);
        requestedOffsets.push(offset);
        if (offset === 0) {
          return jsonResp(200, {
            conversation_id: "c1",
            total_turns: 2,
            turns: [
              {
                turn_number: 1,
                role: "user",
                clean_prompt: "First prompt chunk",
                content: "First prompt chunk",
                assistant_response: "First answer chunk",
              },
            ],
            pagination: {
              offset: 0,
              limit: 50,
              total: 2,
              hasMore: true,
              nextOffset: 1,
            },
            summary: { tool_calls_count: 0 },
          });
        }
        return jsonResp(200, {
          conversation_id: "c1",
          total_turns: 2,
          turns: [
            {
              turn_number: 2,
              role: "user",
              clean_prompt: "Second prompt chunk",
              content: "Second prompt chunk",
              assistant_response: "Second answer chunk",
            },
          ],
          pagination: {
            offset: 1,
            limit: 50,
            total: 2,
            hasMore: false,
            nextOffset: null,
          },
          summary: { tool_calls_count: 0 },
        });
      }
      if (urlStr.endsWith("/api/conversations/c1")) {
        return jsonResp(200, {
          conversation: {
            conversation_id: "c1",
            title: "Long Session",
            project_name: "Proj",
            step_count: 2,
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

    await waitFor(() => {
      expect(screen.getByText("First prompt chunk")).toBeInTheDocument();
    });
    expect(requestedOffsets).toEqual([0]);

    await user.click(screen.getByRole("button", { name: /Load More turns/i }));

    await waitFor(() => {
      expect(screen.getByText("Second prompt chunk")).toBeInTheDocument();
    });
    expect(requestedOffsets).toEqual([0, 1]);

    await user.click(screen.getByRole("button", { name: /Raw Steps/i }));
    await waitFor(() => {
      expect(screen.getByText("Turn #1")).toBeInTheDocument();
      expect(screen.getByText("Turn #2")).toBeInTheDocument();
    });
  });

  it("HomePage isolates stats failure via AsyncBoundary while keeping Recent Activity operational", async () => {
    let failStats = true;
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
        if (failStats) {
          failStats = false;
          return jsonResp(500, { error: { message: "Stats unavailable" } });
        }
        return jsonResp(200, {
          total_conversations: 42,
          active_presence_count: 1,
          total_steps: 900,
          top_projects: [{ name: "Alpha" }],
        });
      }
      if (urlStr.includes("/api/conversations")) {
        return jsonResp(200, {
          data: [
            {
              conversation_id: "recent-1",
              title: "Recent Working Chat",
              project_name: "Alpha",
              step_count: 8,
              source: "cli",
              last_modified_time: new Date().toISOString(),
            },
          ],
          pagination: {
            page: 1,
            pageSize: 25,
            total: 1,
            totalPages: 1,
            hasMore: false,
          },
        });
      }
      return jsonResp(404, {});
    });

    const user = userEvent.setup();
    renderWithProviders(<HomePage />, "/");

    await waitFor(() => {
      expect(screen.getByText("Recent Working Chat")).toBeInTheDocument();
      expect(
        screen.getByText(/Failed to load dashboard stats/i),
      ).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /Retry/i }));

    await waitFor(() => {
      expect(screen.getByText("Total Sessions")).toBeInTheDocument();
    });
  });

  it("SearchModal asynchronously paginates search results via useInfiniteQuery and Load More", async () => {
    globalThis.fetch = vi.fn(async (url) => {
      const urlStr = String(url);
      if (urlStr.includes("/api/search")) {
        const parsed = new URL(urlStr, "http://localhost");
        const pageNum = Number(parsed.searchParams.get("page") || 1);
        if (pageNum === 1) {
          return jsonResp(200, {
            data: [
              {
                conversation_id: "hit-1",
                title: "First Hit",
                project_name: "Alpha",
                snippet: "<mark>auth</mark> handler",
              },
            ],
            pagination: {
              page: 1,
              pageSize: 15,
              total: 2,
              totalPages: 2,
              hasMore: true,
            },
          });
        }
        return jsonResp(200, {
          data: [
            {
              conversation_id: "hit-2",
              title: "Second Hit",
              project_name: "Beta",
              snippet: "<mark>auth</mark> session",
            },
          ],
          pagination: {
            page: 2,
            pageSize: 15,
            total: 2,
            totalPages: 2,
            hasMore: false,
          },
        });
      }
      return jsonResp(200, {});
    });

    const user = userEvent.setup();
    const onClose = vi.fn();
    renderWithProviders(<SearchModal isOpen={true} onClose={onClose} />, "/");

    await user.type(
      screen.getByPlaceholderText(/Search all conversations, turns, and code/i),
      "auth",
    );

    await waitFor(() => {
      expect(screen.getByText("First Hit")).toBeInTheDocument();
    });

    await user.click(
      screen.getByRole("button", { name: /Load More matches/i }),
    );

    await waitFor(() => {
      expect(screen.getByText("Second Hit")).toBeInTheDocument();
    });
    expect(screen.getByText("First Hit")).toBeInTheDocument();
  });

  it("ProjectsView paginates project summaries via Suspense infinite scroll and SettingsPage lazy-loads tabs", async () => {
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
        const parsed = new URL(urlStr, "http://localhost");
        const pageNum = Number(parsed.searchParams.get("page") || 1);
        if (!parsed.searchParams.has("page")) {
          return jsonResp(200, {
            projects: [{ name: "Alpha" }, { name: "Beta" }],
            total: 2,
          });
        }
        if (pageNum === 1) {
          return jsonResp(200, {
            projects: [
              {
                name: "Alpha Workspace",
                conversation_count: 5,
                root_count: 4,
                subagent_count: 1,
                total_steps: 50,
                last_active: "2026-11-29T10:00:00.000Z",
              },
            ],
            pagination: {
              page: 1,
              pageSize: 12,
              total: 2,
              totalPages: 2,
              hasMore: true,
              nextPage: 2,
            },
          });
        }
        return jsonResp(200, {
          projects: [
            {
              name: "Beta Workspace",
              conversation_count: 2,
              root_count: 2,
              subagent_count: 0,
              total_steps: 20,
              last_active: "2026-11-28T10:00:00.000Z",
            },
          ],
          pagination: {
            page: 2,
            pageSize: 12,
            total: 2,
            totalPages: 2,
            hasMore: false,
            nextPage: null,
          },
        });
      }
      return jsonResp(200, {});
    });

    const user = userEvent.setup();
    renderWithProviders(<ConversationsPage />, "/conversations?view=projects");

    await waitFor(() => {
      expect(screen.getByText("Alpha Workspace")).toBeInTheDocument();
    });

    await user.click(
      screen.getByRole("button", { name: /Load More projects/i }),
    );

    await waitFor(() => {
      expect(screen.getByText("Beta Workspace")).toBeInTheDocument();
    });
  });

  it("SettingsPage lazy-loads tab panels inside AsyncBoundary", async () => {
    globalThis.fetch = vi.fn(async (url) => {
      const urlStr = String(url);
      if (urlStr.includes("/api/auth/session")) {
        return jsonResp(200, {
          authRequired: false,
          authenticated: true,
          user: null,
        });
      }
      return jsonResp(200, {});
    });

    const user = userEvent.setup();
    renderWithProviders(<SettingsPage />, "/settings");

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /Reading Defaults/i }),
      ).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /Reading Defaults/i }));

    await waitFor(() => {
      expect(screen.getByText(/Default Landing Page/i)).toBeInTheDocument();
    });
  });
});
