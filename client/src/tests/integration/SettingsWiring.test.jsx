import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  SETTINGS_STORAGE_KEY,
  resolvePollingInterval,
} from "../../hooks/useSettings.js";
import { ToastProvider } from "../../components/ui/toast.jsx";
import { ContextMenuProvider } from "../../components/ui/context-menu.jsx";
import { ConversationsPage } from "../../pages/ConversationsPage.jsx";
import { ArtifactsPage } from "../../pages/ArtifactsPage.jsx";
import { SkillsPage } from "../../pages/SkillsPage.jsx";
import { ProjectsView } from "../../components/projects/ProjectsView.jsx";
import { HomePage } from "../../pages/HomePage.jsx";
import * as conversationsApi from "../../api/conversations.js";
import * as artifactsApi from "../../api/artifacts.js";
import * as skillsApi from "../../api/skills.js";
import * as projectsApi from "../../api/projects.js";

function renderPage(ui, { route = "/", queryClient } = {}) {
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
            <ContextMenuProvider>{ui}</ContextMenuProvider>
          </MemoryRouter>
        </ToastProvider>
      </QueryClientProvider>,
    ),
  };
}

describe("End-to-end Settings Wiring", () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it("resolvePollingInterval maps 0 to false and defaults to 5000", () => {
    expect(resolvePollingInterval(undefined)).toBe(5000);
    expect(resolvePollingInterval({ pollingIntervalMs: 0 })).toBe(false);
    expect(resolvePollingInterval({ pollingIntervalMs: 15000 })).toBe(15000);
  });

  it("ConversationsPage respects hideSubagentsByDefault and allows overriding to all", async () => {
    window.localStorage.setItem(
      SETTINGS_STORAGE_KEY,
      JSON.stringify({ hideSubagentsByDefault: true, pageSize: 25 }),
    );

    const fetchSpy = vi
      .spyOn(conversationsApi, "fetchConversations")
      .mockResolvedValue({
        data: [],
        pagination: { page: 1, totalPages: 1, total: 0, hasMore: false },
      });

    renderPage(<ConversationsPage />, { route: "/conversations" });

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          nesting: "root",
          pageSize: 25,
        }),
      );
    });

    // Default nesting should NOT show an active filter chip
    expect(screen.queryByText(/Structure: Root Only/i)).not.toBeInTheDocument();

    // Clicking "All" overrides the default
    fireEvent.click(screen.getAllByRole("button", { name: /^All$/i })[1]);
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          nesting: "all",
        }),
      );
    });
  });

  it("ArtifactsPage, SkillsPage, and ProjectsView respect settings.pageSize", async () => {
    window.localStorage.setItem(
      SETTINGS_STORAGE_KEY,
      JSON.stringify({ pageSize: 50 }),
    );

    const artSpy = vi.spyOn(artifactsApi, "fetchArtifacts").mockResolvedValue({
      data: [],
      pagination: { page: 1, totalPages: 1, total: 0, hasMore: false },
      stats: { total: 0, categories: {} },
    });
    const projSpy = vi.spyOn(projectsApi, "fetchProjects").mockResolvedValue({
      projects: [],
      pagination: { page: 1, totalPages: 1, total: 0, hasMore: false },
    });
    const skillSpy = vi.spyOn(skillsApi, "fetchSkills").mockResolvedValue({
      data: [],
      pagination: { page: 1, totalPages: 1, total: 0, hasMore: false },
      stats: { total: 0, userCount: 0, builtinCount: 0 },
    });

    renderPage(<ArtifactsPage />, { route: "/artifacts" });
    await waitFor(() => {
      expect(artSpy).toHaveBeenCalledWith(
        expect.objectContaining({ pageSize: 50 }),
      );
    });

    renderPage(<SkillsPage />, { route: "/skills" });
    await waitFor(() => {
      expect(skillSpy).toHaveBeenCalledWith(
        expect.objectContaining({ pageSize: 50 }),
      );
    });

    renderPage(<ProjectsView onSelectProject={vi.fn()} />, {
      route: "/conversations?view=projects",
    });
    await waitFor(() => {
      expect(projSpy).toHaveBeenCalledWith(
        expect.objectContaining({ pageSize: 50 }),
      );
    });
  });

  it("HomePage and ConversationsPage wire pollingIntervalMs to React Query refetchInterval", async () => {
    window.localStorage.setItem(
      SETTINGS_STORAGE_KEY,
      JSON.stringify({ pollingIntervalMs: 3000 }),
    );

    vi.spyOn(conversationsApi, "fetchStats").mockResolvedValue({
      total_conversations: 1,
      active_presence_count: 0,
      total_steps: 2,
      top_projects: [],
    });
    vi.spyOn(conversationsApi, "fetchConversations").mockResolvedValue({
      data: [],
      pagination: { page: 1, totalPages: 1, total: 0, hasMore: false },
    });

    const { queryClient } = renderPage(<HomePage />, { route: "/" });

    await waitFor(() => {
      expect(screen.getByText(/No Recent Conversations/i)).toBeInTheDocument();
      const statsQuery = queryClient
        .getQueryCache()
        .find({ queryKey: ["stats"] });
      expect(statsQuery?.observers?.[0]?.options?.refetchInterval).toBe(3000);

      const recentQuery = queryClient
        .getQueryCache()
        .find({ queryKey: ["recentConversations", "root"] });
      expect(recentQuery?.observers?.[0]?.options?.refetchInterval).toBe(3000);
    });

    renderPage(<ConversationsPage />, {
      route: "/conversations",
      queryClient,
    });

    await waitFor(() => {
      expect(screen.getByText(/No Conversations Found/i)).toBeInTheDocument();
      const convsQuery = queryClient
        .getQueryCache()
        .findAll({ queryKey: ["conversations"] })[0];
      expect(convsQuery?.observers?.[0]?.options?.refetchInterval).toBe(3000);
    });
  });
});
