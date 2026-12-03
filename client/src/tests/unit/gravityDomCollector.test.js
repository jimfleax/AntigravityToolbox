import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  collectGravityElements,
  MAX_BODIES,
} from "../../lib/gravity/domCollector.js";

function mockRect(el, rect) {
  el.getBoundingClientRect = vi.fn(() => ({
    left: rect.left,
    top: rect.top,
    width: rect.width,
    height: rect.height,
    right: rect.left + rect.width,
    bottom: rect.top + rect.height,
  }));
}

describe("gravity domCollector", () => {
  let root;
  const originalGetComputedStyle = window.getComputedStyle;
  let styleMap;

  beforeEach(() => {
    root = document.createElement("div");
    root.id = "root";
    document.body.appendChild(root);
    styleMap = new Map();

    window.getComputedStyle = vi.fn((el) => {
      return (
        styleMap.get(el) ?? {
          display: "block",
          visibility: "visible",
          opacity: "1",
          backgroundColor: "rgb(255, 255, 255)",
          borderTopWidth: "1px",
          borderTopStyle: "solid",
          borderRightWidth: "1px",
          borderRightStyle: "solid",
          borderBottomWidth: "1px",
          borderBottomStyle: "solid",
          borderLeftWidth: "1px",
          borderLeftStyle: "solid",
          boxShadow: "none",
          borderRadius: "8px",
          borderTopLeftRadius: "8px",
          fontFamily: "Product Sans",
          fontSize: "14px",
          fontWeight: "500",
          lineHeight: "20px",
          color: "rgb(32, 33, 36)",
        }
      );
    });
  });

  afterEach(() => {
    window.getComputedStyle = originalGetComputedStyle;
    root.remove();
    vi.restoreAllMocks();
  });

  it("collects wide cards and small components (badges, headings, kbd, buttons) while skipping hidden/tiny/oversized items", () => {
    const wideConversationCard = document.createElement("div");
    wideConversationCard.className = "rounded-xl border bg-card p-5";
    wideConversationCard.textContent = "Wide conversation card";
    mockRect(wideConversationCard, {
      left: 280,
      top: 220,
      width: 860,
      height: 150,
    });

    const heading = document.createElement("h1");
    heading.textContent = "Antigravity Toolbox";
    mockRect(heading, { left: 280, top: 20, width: 260, height: 34 });

    const pillBadge = document.createElement("span");
    pillBadge.className = "rounded-full border px-2 py-0.5";
    pillBadge.textContent = "Active";
    mockRect(pillBadge, { left: 280, top: 70, width: 64, height: 22 });
    styleMap.set(pillBadge, {
      display: "inline-flex",
      visibility: "visible",
      opacity: "1",
      backgroundColor: "rgb(230, 244, 234)",
      borderTopWidth: "1px",
      borderTopStyle: "solid",
      borderRightWidth: "1px",
      borderRightStyle: "solid",
      borderBottomWidth: "1px",
      borderBottomStyle: "solid",
      borderLeftWidth: "1px",
      borderLeftStyle: "solid",
      borderRadius: "9999px",
      borderTopLeftRadius: "9999px",
    });

    const kbdChip = document.createElement("kbd");
    kbdChip.textContent = "⌘K";
    mockRect(kbdChip, { left: 360, top: 70, width: 32, height: 22 });

    const offscreenBtn = document.createElement("button");
    mockRect(offscreenBtn, { left: -200, top: 20, width: 100, height: 36 });

    const tinyBtn = document.createElement("button");
    mockRect(tinyBtn, { left: 40, top: 80, width: 6, height: 6 });

    const oversizedPanel = document.createElement("article");
    mockRect(oversizedPanel, { left: 0, top: 0, width: 1260, height: 760 });

    const hiddenBtn = document.createElement("button");
    mockRect(hiddenBtn, { left: 60, top: 120, width: 100, height: 36 });
    styleMap.set(hiddenBtn, {
      display: "none",
      visibility: "visible",
      opacity: "1",
    });

    const transparentBtn = document.createElement("button");
    mockRect(transparentBtn, { left: 60, top: 180, width: 100, height: 36 });
    styleMap.set(transparentBtn, {
      display: "block",
      visibility: "visible",
      opacity: "0",
    });

    root.append(
      heading,
      pillBadge,
      kbdChip,
      wideConversationCard,
      offscreenBtn,
      tinyBtn,
      oversizedPanel,
      hiddenBtn,
      transparentBtn,
    );

    const { items, restore } = collectGravityElements({
      root,
      viewportWidth: 1280,
      viewportHeight: 800,
    });

    expect(items).toHaveLength(4);
    expect(items.map((i) => i.el)).toEqual([
      heading,
      pillBadge,
      kbdChip,
      wideConversationCard,
    ]);
    expect(items[1].isRound).toBe(true);

    restore();
  });

  it("descends into multi-card layout wrappers so every individual card drops", () => {
    const gridWrapper = document.createElement("div");
    gridWrapper.className = "rounded-xl border p-4 grid";
    mockRect(gridWrapper, { left: 260, top: 100, width: 960, height: 380 });

    const card1 = document.createElement("div");
    card1.className = "rounded-xl border bg-card p-4";
    card1.textContent = "Card 1";
    mockRect(card1, { left: 280, top: 120, width: 420, height: 150 });

    const card2 = document.createElement("div");
    card2.className = "rounded-xl border bg-card p-4";
    card2.textContent = "Card 2";
    mockRect(card2, { left: 720, top: 120, width: 420, height: 150 });

    gridWrapper.append(card1, card2);
    root.appendChild(gridWrapper);

    const { items, restore } = collectGravityElements({
      root,
      viewportWidth: 1280,
      viewportHeight: 800,
    });

    expect(items).toHaveLength(2);
    expect(items.map((i) => i.el)).toEqual([card1, card2]);

    restore();
  });

  it("deduplicates parent card and child button to the outer card only", () => {
    const card = document.createElement("div");
    card.className = "rounded-xl border bg-card p-4";
    mockRect(card, { left: 40, top: 40, width: 320, height: 180 });

    const childBtn = document.createElement("button");
    childBtn.textContent = "Action";
    mockRect(childBtn, { left: 60, top: 140, width: 90, height: 32 });

    card.appendChild(childBtn);
    root.appendChild(card);

    const { items, restore } = collectGravityElements({
      root,
      viewportWidth: 1280,
      viewportHeight: 800,
    });

    expect(items).toHaveLength(1);
    expect(items[0].el).toBe(card);
    expect(childBtn.style.visibility).toBe("");

    restore();
  });

  it("enforces MAX_BODIES=180 cap and batches all reads before writes", () => {
    const callOrder = [];

    for (let i = 0; i < 200; i += 1) {
      const btn = document.createElement("button");
      btn.id = `btn-${i}`;
      btn.textContent = `Item ${i}`;
      btn.getBoundingClientRect = vi.fn(() => {
        callOrder.push(`read:${i}`);
        return {
          left: (i % 15) * 80 + 10,
          top: Math.floor(i / 15) * 45 + 10,
          width: 70,
          height: 32,
          right: (i % 15) * 80 + 80,
          bottom: Math.floor(i / 15) * 45 + 42,
        };
      });

      const originalStyle = btn.style;
      Object.defineProperty(btn, "style", {
        get() {
          return new Proxy(originalStyle, {
            set(target, prop, value) {
              if (prop === "visibility" && value === "hidden") {
                callOrder.push(`write:${i}`);
              }
              target[prop] = value;
              return true;
            },
          });
        },
      });

      root.appendChild(btn);
    }

    const { items, restore } = collectGravityElements({
      root,
      viewportWidth: 1280,
      viewportHeight: 800,
    });

    expect(items).toHaveLength(MAX_BODIES);

    const firstWriteIdx = callOrder.findIndex((entry) =>
      entry.startsWith("write:"),
    );
    const lastReadIdx = callOrder.reduce(
      (acc, entry, idx) => (entry.startsWith("read:") ? idx : acc),
      -1,
    );
    expect(firstWriteIdx).toBeGreaterThan(lastReadIdx);

    restore();
  });

  it("sanitizes clones for grab interaction while disabling clicks/focus and restores exact styles", () => {
    const card = document.createElement("article");
    card.id = "card-main";
    card.style.visibility = "visible";
    card.style.willChange = "opacity";
    mockRect(card, { left: 100, top: 100, width: 280, height: 120 });

    const inner = document.createElement("button");
    inner.id = "inner-btn";
    inner.tabIndex = 0;
    card.appendChild(inner);

    const plainBtn = document.createElement("button");
    plainBtn.id = "plain-btn";
    mockRect(plainBtn, { left: 100, top: 260, width: 120, height: 40 });
    styleMap.set(plainBtn, {
      display: "block",
      visibility: "visible",
      opacity: "1",
      borderRadius: "9999px",
      borderTopLeftRadius: "9999px",
    });

    root.append(card, plainBtn);

    const { items, fragment, restore } = collectGravityElements({
      root,
      viewportWidth: 1280,
      viewportHeight: 800,
    });

    expect(items).toHaveLength(2);
    expect(fragment.childNodes).toHaveLength(2);

    expect(card.style.visibility).toBe("hidden");
    expect(plainBtn.style.visibility).toBe("hidden");

    const cardClone = items[0].clone;
    expect(cardClone.hasAttribute("id")).toBe(false);
    expect(cardClone.querySelector("[id]")).toBeNull();
    expect(cardClone.getAttribute("data-gravity-body")).toBe("true");
    expect(cardClone.tabIndex).toBe(-1);
    expect(cardClone.style.pointerEvents).toBe("auto");
    expect(cardClone.style.cursor).toBe("grab");
    expect(cardClone.style.position).toBe("fixed");
    expect(items[1].isRound).toBe(true);

    restore();
    expect(card.style.visibility).toBe("visible");
    expect(card.style.willChange).toBe("opacity");
    expect(plainBtn.style.visibility).toBe("");
    expect(plainBtn.style.willChange).toBe("");
  });
});
