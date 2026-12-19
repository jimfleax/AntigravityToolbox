import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ContextMenuProvider } from "../../components/ui/context-menu.jsx";
import { ToastProvider } from "../../components/ui/toast.jsx";
import { SleekMarkdownReader } from "../../components/artifacts/SleekMarkdownReader.jsx";

function renderReader(artifact) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <MemoryRouter>
          <ContextMenuProvider>
            <SleekMarkdownReader artifact={artifact} />
          </ContextMenuProvider>
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
}

describe("SleekMarkdownReader code rendering", () => {
  it("renders inline code with inline styles while rendering fenced blocks with ModernCodeBlock", () => {
    const markdown = [
      "Run `npm test` and inspect `package.json`.",
      "",
      "```javascript",
      "const answer = 42;",
      "```",
      "",
      "```",
      "plain block",
      "```",
      "",
      "```",
      "```",
    ].join("\n");

    const { container } = renderReader({
      name: "README.md",
      extension: "md",
      category: "document",
      content: markdown,
    });

    // Inline code snippets should render as inline <code> elements, not ModernCodeBlock
    const inlineNpm = screen.getByText("npm test");
    expect(inlineNpm.tagName).toBe("CODE");
    expect(inlineNpm.className).toContain("inline");
    expect(inlineNpm.closest("pre")).toBeNull();

    const inlinePkg = screen.getByText("package.json");
    expect(inlinePkg.tagName).toBe("CODE");
    expect(inlinePkg.className).toContain("inline");
    expect(inlinePkg.closest("pre")).toBeNull();

    // Fenced blocks (with language, without language, and empty) should render via ModernCodeBlock
    expect(screen.getByText("javascript")).toBeInTheDocument();
    expect(screen.getAllByText("text")).toHaveLength(2);
    expect(screen.getAllByRole("button", { name: /^copy$/i })).toHaveLength(3);

    // ModernCodeBlock should not be wrapped in an outer <pre>
    const preElements = container.querySelectorAll("pre");
    expect(preElements).toHaveLength(3);
    preElements.forEach((pre) => {
      expect(pre.querySelector("pre")).toBeNull();
    });
  });

  it("renders non-markdown source files as a block in ModernCodeBlock", () => {
    const { container } = renderReader({
      name: "config.json",
      extension: "json",
      category: "code",
      content: '{"ok": true}',
    });

    expect(screen.getByText("json")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^copy$/i })).toBeInTheDocument();
    expect(container.querySelectorAll("pre")).toHaveLength(1);
  });
});
