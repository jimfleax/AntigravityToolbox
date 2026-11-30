import React from "react";
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { ExchangeCard } from "../components/transcript/ExchangeCard.jsx";

describe("Transcript markdown code rendering", () => {
  it("renders inline code inline while keeping fenced code blocks as ModernCodeBlock", () => {
    const assistantMarkdown = [
      "Run `npm test` to verify.",
      "",
      "```javascript",
      "const answer = 42;",
      "```",
      "",
      "```",
      "plain block",
      "```",
    ].join("\n");

    const { container } = render(
      <ExchangeCard
        exchange={{
          id: "ex-1",
          exchange_index: 1,
          userPrompt: "Check `package.json` please.",
          assistantResponse: assistantMarkdown,
          activity: {
            hasActivity: false,
            totalActions: 0,
            thinking: [],
            toolCalls: [],
          },
          metrics: { step_count: 1 },
        }}
      />,
    );

    const inlineAssistantCode = screen.getByText("npm test");
    expect(inlineAssistantCode.tagName).toBe("CODE");
    expect(inlineAssistantCode.className).toContain("inline");
    expect(inlineAssistantCode.closest("pre")).toBeNull();

    // Fenced code blocks should render via ModernCodeBlock (with Copy buttons and language badges)
    expect(screen.getAllByRole("button", { name: /copy/i })).toHaveLength(2);
    expect(screen.getByText("javascript")).toBeInTheDocument();
    expect(screen.getByText("text")).toBeInTheDocument();

    // Ensure ModernCodeBlock's outer div is not nested inside an outer <pre>
    const preElements = container.querySelectorAll("pre");
    expect(preElements).toHaveLength(2);
    preElements.forEach((pre) => {
      expect(pre.querySelector("pre")).toBeNull();
    });
  });
});
