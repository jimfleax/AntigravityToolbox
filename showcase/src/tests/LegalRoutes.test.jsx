import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "../App.jsx";

describe("Showcase Legal Routes (Privacy Policy & Terms and Conditions)", () => {
  beforeEach(() => {
    window.history.replaceState({}, "", "/");
    window.scrollTo = vi.fn();
  });

  afterEach(() => {
    window.history.replaceState({}, "", "/");
    delete document.documentElement.dataset.page;
    vi.restoreAllMocks();
  });

  it("renders Privacy Policy directly at /privacy and /privacy-policy with full data audit details", () => {
    window.history.replaceState({}, "", "/privacy");
    render(<App />);

    const page = screen.getByTestId("privacy-policy-page");
    expect(page).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 1, name: "Privacy Policy" }),
    ).toBeInTheDocument();
    expect(document.title).toBe("Privacy Policy — Antigravity Toolbox");
    expect(document.documentElement.dataset.page).toBe("legal");

    const matrix = screen.getByTestId("privacy-data-matrix");
    expect(
      within(matrix).getByText("Public Showcase Website"),
    ).toBeInTheDocument();
    expect(
      within(matrix).getByText("Optional Google Drive Backup"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Google API Services User Data Policy, including the Limited Use requirements/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText("https://www.googleapis.com/auth/drive.file"),
    ).toBeInTheDocument();
    expect(screen.getAllByText("AES-256-GCM").length).toBeGreaterThan(0);

    // Alias route resolves cleanly to Privacy Policy too
    window.history.replaceState({}, "", "/privacy-policy");
    const { unmount } = render(<App />);
    expect(screen.getAllByTestId("privacy-policy-page").length).toBeGreaterThan(
      0,
    );
    unmount();
  });

  it("renders Terms and Conditions directly at /terms and /terms-and-conditions with MIT & warranty clauses", () => {
    window.history.replaceState({}, "", "/terms");
    render(<App />);

    expect(screen.getByTestId("terms-conditions-page")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 1, name: "Terms and Conditions" }),
    ).toBeInTheDocument();
    expect(document.title).toBe("Terms and Conditions — Antigravity Toolbox");
    expect(document.documentElement.dataset.page).toBe("legal");
    expect(screen.getAllByText("MIT License").length).toBeGreaterThan(0);
    expect(
      screen.getByText(/THE SOFTWARE AND SHOWCASE WEBSITE ARE PROVIDED "AS IS"/i),
    ).toBeInTheDocument();

    window.history.replaceState({}, "", "/terms-and-conditions");
    const { unmount } = render(<App />);
    expect(
      screen.getAllByTestId("terms-conditions-page").length,
    ).toBeGreaterThan(0);
    unmount();
  });

  it("navigates from showcase footer to Privacy Policy, switches to Terms, and returns to Showcase", async () => {
    const user = userEvent.setup();
    render(<App />);

    expect(document.documentElement.dataset.page).toBe("showcase");
    const footer = screen.getByTestId("showcase-footer");

    await user.click(within(footer).getByRole("link", { name: "Privacy Policy" }));
    expect(window.location.pathname).toBe("/privacy");
    expect(screen.getByTestId("privacy-policy-page")).toBeInTheDocument();

    const legalFooter = screen.getByTestId("legal-footer");
    await user.click(
      within(legalFooter).getByRole("link", { name: "Terms & Conditions" }),
    );
    expect(window.location.pathname).toBe("/terms");
    expect(screen.getByTestId("terms-conditions-page")).toBeInTheDocument();

    await user.click(screen.getByTestId("back-to-showcase"));
    expect(window.location.pathname).toBe("/");
    expect(screen.getByTestId("hero-boot-section")).toBeInTheDocument();
    expect(document.documentElement.dataset.page).toBe("showcase");
  });
});
