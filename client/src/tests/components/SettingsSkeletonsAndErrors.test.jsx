import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StorageBreakdownTab } from "../../components/settings/StorageBreakdownTab.jsx";
import { StorageMaintenanceTab } from "../../components/settings/StorageMaintenanceTab.jsx";
import { CloudAuthSettingsTab } from "../../components/settings/CloudAuthSettingsTab.jsx";

vi.mock("../../components/ui/toast.jsx", () => ({
  useToast: () => ({
    showSuccess: vi.fn(),
    showError: vi.fn(),
    showInfo: vi.fn(),
  }),
}));

vi.mock("../../hooks/useAuth.jsx", () => ({
  useAuth: () => ({
    authConfig: null,
    isConfigLoading: true,
  }),
}));

const neverResolve = () => new Promise(() => {});

vi.mock("../../api/system.js", () => ({
  fetchStorageBreakdown: vi.fn(() => neverResolve()),
  fetchSystemStatus: vi.fn(() => neverResolve()),
  checkDatabaseIntegrity: vi.fn(),
  refreshDatabaseConnection: vi.fn(),
  prunePresenceLocks: vi.fn(),
  openDirectoryInFileManager: vi.fn(),
  openDirectoryInTerminal: vi.fn(),
  executeStorageClean: vi.fn(),
}));

vi.mock("../../api/sync.js", () => ({
  fetchSyncConfig: vi.fn(() => neverResolve()),
  updateSyncConfig: vi.fn(),
  pruneRollbackSnapshots: vi.fn(),
}));

function renderWithQuery(ui) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>,
  );
}

describe("Settings skeleton loaders", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("StorageBreakdownTab shows exact-layout skeleton while loading", () => {
    renderWithQuery(<StorageBreakdownTab />);
    expect(
      screen.getByRole("status", { name: "Loading storage breakdown" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Quick Storage Reclamation"),
    ).not.toBeInTheDocument();
  });

  it("StorageMaintenanceTab shows skeleton without flashing fallback values while loading", () => {
    renderWithQuery(<StorageMaintenanceTab />);
    expect(
      screen.getByRole("status", {
        name: "Loading database and system diagnostics",
      }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Standard")).not.toBeInTheDocument();
    expect(screen.queryByText("Missing")).not.toBeInTheDocument();
  });

  it("CloudAuthSettingsTab shows skeleton while loading config", () => {
    renderWithQuery(<CloudAuthSettingsTab />);
    expect(
      screen.getByRole("status", { name: "Loading cloud and auth settings" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Google OAuth Credentials"),
    ).not.toBeInTheDocument();
  });
});
