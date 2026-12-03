import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { getArtifactRawUrl } from "../../api/artifacts.js";
import { getExportUrl } from "../../api/operations.js";
import { downloadBlobFile } from "../../lib/download.js";
import { buildChatPreselectToken } from "../../lib/preselect.js";

describe("Client API URL & Shared Helper Seams", () => {
  const originalApiBase = window.__API_BASE__;

  beforeEach(() => {
    window.__API_BASE__ = "http://127.0.0.1:4567";
  });

  afterEach(() => {
    if (originalApiBase === undefined) {
      delete window.__API_BASE__;
    } else {
      window.__API_BASE__ = originalApiBase;
    }
    vi.restoreAllMocks();
  });

  it("getArtifactRawUrl and getExportUrl prepend configured Electron/API base URL", () => {
    const rawUrl = getArtifactRawUrl("conv-1", "plan.md");
    const exportUrl = getExportUrl("conv-1", "json");

    expect(rawUrl.startsWith("http://127.0.0.1:4567/api/artifacts/raw")).toBe(
      true,
    );
    expect(rawUrl).toContain("conversationId=conv-1");
    expect(
      exportUrl.startsWith(
        "http://127.0.0.1:4567/api/conversations/conv-1/export",
      ),
    ).toBe(true);
    expect(exportUrl).toContain("format=json");
  });

  it("downloadBlobFile triggers download and revokes object URL", () => {
    const createSpy = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValue("blob:mock-123");
    const revokeSpy = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const clickSpy = vi.fn();
    const origCreateElement = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation((tag) => {
      const el = origCreateElement(tag);
      if (tag === "a") {
        el.click = clickSpy;
      }
      return el;
    });

    downloadBlobFile(new Blob(["hello"], { type: "text/plain" }), "out.txt");

    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(revokeSpy).toHaveBeenCalledWith("blob:mock-123");
  });

  it("buildChatPreselectToken maps ide and cli conversations consistently", () => {
    expect(
      buildChatPreselectToken({ conversation_id: "c1", source: "ide" }),
    ).toBe("chat:antigravity:c1");
    expect(
      buildChatPreselectToken({ conversation_id: "c2", source: "cli" }),
    ).toBe("chat:antigravity-cli:c2");
    expect(
      buildChatPreselectToken({
        conversation_id: "c3",
        app_data_dir: "antigravity",
      }),
    ).toBe("chat:antigravity:c3");
  });
});
