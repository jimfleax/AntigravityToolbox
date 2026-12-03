import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ToastProvider } from "../../components/ui/toast.jsx";
import { ContextMenuProvider } from "../../components/ui/context-menu.jsx";
import { UsagePage } from "../../pages/UsagePage.jsx";
import * as usageApi from "../../api/usage.js";

function renderUsagePage() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <ContextMenuProvider>
          <MemoryRouter initialEntries={["/usage"]}>
            <UsagePage />
          </MemoryRouter>
        </ContextMenuProvider>
      </ToastProvider>
    </QueryClientProvider>,
  );
}

const SAMPLE_DATA = {
  account: {
    name: "Ada Lovelace",
    email: "ada@example.com",
    pro: true,
    tierName: "Google AI Pro",
    tierDescription: "Pro subscription",
  },
  plan: {
    planName: "Pro",
    teamsTier: "TEAMS_TIER_PRO",
    planStart: "2026-12-01T00:00:00Z",
    planEnd: "2027-01-01T00:00:00Z",
    maxNumPremiumChatMessages: 500,
    maxNumChatInputTokens: 1000000,
    features: {
      hasAutocompleteFastMode: true,
      allowStickyPremiumModels: true,
      allowPremiumCommandModels: true,
      hasForgeAccess: false,
      hasTabToJump: true,
      disableCodeSnippetTelemetry: false,
    },
  },
  credits: {
    prompt: { available: 400, used: 100, total: 500, remainingPercent: 80 },
    flow: { available: 800, used: 200, total: 1000, remainingPercent: 80 },
    flex: { available: 50, used: 10, total: 60, remainingPercent: 83.3 },
  },
  topUp: {
    enabled: true,
    transactionStatus: "TRANSACTION_STATUS_SUCCEEDED",
    monthlyAmount: 100,
    spent: 25,
    increment: 25,
    criteriaMet: true,
  },
  models: [
    {
      id: "gemini-3-pro",
      modelId: "gemini-3-pro",
      label: "Gemini 3 Pro",
      description: "Flagship reasoning model",
      provider: "Google",
      pricingType: "MODEL_PRICING_TYPE_STATIC_CREDIT",
      creditMultiplier: 1,
      isRecommended: true,
      isPremium: false,
      isBeta: false,
      disabled: false,
      supportsImages: true,
      supportsLegacy: false,
      supportsThinking: true,
      remainingFraction: 0.72,
      remainingPercent: 72,
      resetTime: "2026-12-04T08:00:00Z",
    },
    {
      id: "claude-sonnet",
      modelId: "claude-sonnet",
      label: "Claude Sonnet",
      description: "Coding assistant",
      provider: "Anthropic",
      pricingType: "MODEL_PRICING_TYPE_STATIC_CREDIT",
      creditMultiplier: 1.5,
      isRecommended: false,
      isPremium: true,
      isBeta: false,
      disabled: false,
      supportsImages: true,
      supportsLegacy: false,
      supportsThinking: true,
      remainingFraction: 0.15,
      remainingPercent: 15,
      resetTime: "2026-12-04T09:00:00Z",
    },
  ],
};

describe("UsagePage Integration Tests", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders live account, plan, credit pools, and model quota details with search filtering", async () => {
    vi.spyOn(usageApi, "fetchUsageStatus").mockResolvedValue({
      success: true,
      available: true,
      source: "live",
      reason: null,
      data: SAMPLE_DATA,
      fetchedAt: "2026-12-04T03:00:00Z",
      diagnostics: { pid: 24100, port: 41234, protocol: "https" },
    });

    const user = userEvent.setup();
    renderUsagePage();

    expect(await screen.findByText("Ada Lovelace")).toBeInTheDocument();
    expect(screen.getByText("ada@example.com")).toBeInTheDocument();
    expect(screen.getByText("Google AI Pro")).toBeInTheDocument();
    expect(screen.getByText("Prompt Credits")).toBeInTheDocument();
    expect(screen.getByText("Flow Credits")).toBeInTheDocument();
    expect(screen.getByText("Gemini 3 Pro")).toBeInTheDocument();
    expect(screen.getByText("Claude Sonnet")).toBeInTheDocument();
    expect(screen.getByText("72%")).toBeInTheDocument();
    expect(screen.getByText("15%")).toBeInTheDocument();

    const filterInput = screen.getByPlaceholderText(/filter models/i);
    await user.type(filterInput, "Claude");
    expect(screen.queryByText("Gemini 3 Pro")).not.toBeInTheDocument();
    expect(screen.getByText("Claude Sonnet")).toBeInTheDocument();

    const promptInfoBtn = screen.getByRole("button", {
      name: /about prompt credits/i,
    });
    expect(promptInfoBtn).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /about flow credits/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /about flex credits/i }),
    ).toBeInTheDocument();

    await user.hover(promptInfoBtn);
    expect(
      (await screen.findAllByText(/direct chat prompts/i)).length,
    ).toBeGreaterThan(0);
  });

  it("renders unavailability fallback screen when no instance is open and retries on click", async () => {
    const fetchSpy = vi
      .spyOn(usageApi, "fetchUsageStatus")
      .mockResolvedValue({
        success: true,
        available: false,
        source: "none",
        reason: "NO_RUNNING_INSTANCE",
        data: null,
        fetchedAt: null,
        cached: null,
        diagnostics: { processFound: false, unexposedCliRunning: false },
      });
    const launchSpy = vi
      .spyOn(usageApi, "launchAntigravityIde")
      .mockResolvedValue({ success: true, launched: true });

    const user = userEvent.setup();
    renderUsagePage();

    expect(
      await screen.findByText(/antigravity instance not running/i),
    ).toBeInTheDocument();

    const openBtn = screen.getByRole("button", { name: /open antigravity/i });
    await user.click(openBtn);
    await waitFor(() => {
      expect(launchSpy).toHaveBeenCalledTimes(1);
    });

    const retryBtn = screen.getByRole("button", { name: /retry connection/i });
    await user.click(retryBtn);

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        expect.objectContaining({ refresh: true }),
      );
    });
  });

  it("renders cached snapshot fallback with stale badge and supports clearing cache", async () => {
    vi.spyOn(usageApi, "fetchUsageStatus").mockResolvedValue({
      success: true,
      available: false,
      source: "cached",
      reason: "NO_CSRF_TOKEN_EXPOSED",
      data: null,
      fetchedAt: null,
      cached: {
        data: SAMPLE_DATA,
        fetchedAt: "2026-12-04T01:30:00Z",
        sourceIde: "antigravity",
      },
      diagnostics: { processFound: false, unexposedCliRunning: true },
    });
    const clearSpy = vi
      .spyOn(usageApi, "clearUsageCache")
      .mockResolvedValue({ success: true, cleared: true });

    const user = userEvent.setup();
    renderUsagePage();

    expect(
      await screen.findByText(/last cached snapshot/i),
    ).toBeInTheDocument();
    expect(screen.getByText("Gemini 3 Pro")).toBeInTheDocument();

    const clearBtn = screen.getByRole("button", { name: /clear cache/i });
    await user.click(clearBtn);

    await waitFor(() => {
      expect(clearSpy).toHaveBeenCalledTimes(1);
    });
  });
});
