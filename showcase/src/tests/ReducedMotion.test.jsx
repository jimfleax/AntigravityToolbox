import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import App from "../App.jsx";
import { TypewriterEffectSmooth } from "../components/ui/typewriter-effect.jsx";

describe("Showcase Reduced Motion & Inline Caret", () => {
  const originalMatchMedia = window.matchMedia;

  afterEach(() => {
    window.matchMedia = originalMatchMedia;
  });

  it("settles boot immediately, renders rotating subtitle cleanly, and keeps typewriter caret inline", () => {
    window.matchMedia = vi.fn().mockImplementation((query) => ({
      matches: query === "(prefers-reduced-motion: reduce)",
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }));

    render(<App />);

    expect(screen.getByTestId("hero-boot-section")).toHaveAttribute(
      "data-boot-phase",
      "settled",
    );
    expect(screen.getByTestId("hero-top-aurora")).toBeInTheDocument();
    expect(screen.getByText("Every Session.")).toBeInTheDocument();
    expect(screen.getByText("Searchable.")).toBeInTheDocument();
    expect(screen.getByText("60fps")).toBeInTheDocument();

    render(
      <TypewriterEffectSmooth
        words={[
          { text: "Every", className: "text-text-main" },
          { text: "Synced.", className: "text-presence-active" },
        ]}
      />,
    );

    const caret = screen.getByTestId("typewriter-caret");
    expect(caret.parentElement).toHaveClass("whitespace-nowrap");
    expect(caret.parentElement?.textContent).toBe("Synced.");
  });
});
