export const MAX_BODIES = 180;

const MIN_ELEMENT_SIZE = 10;
const MAX_WIDTH_RATIO = 0.94;
const MAX_HEIGHT_RATIO = 0.62;
const MAX_CARD_HEIGHT = 420;
const OVERLAP_TOLERANCE_PX = 6;

const SKIP_TAGS = new Set([
  "HEAD",
  "SCRIPT",
  "STYLE",
  "NOSCRIPT",
  "META",
  "LINK",
  "TEMPLATE",
  "BR",
  "WBR",
]);

const STRUCTURAL_SHELL_TAGS = new Set([
  "HTML",
  "BODY",
  "HEADER",
  "ASIDE",
  "MAIN",
  "NAV",
]);

const ATOMIC_INTERACTIVE_TAGS = new Set([
  "BUTTON",
  "A",
  "INPUT",
  "TEXTAREA",
  "SELECT",
  "KBD",
  "IMG",
  "PRE",
]);

const ATOMIC_ROLES = new Set([
  "button",
  "tab",
  "switch",
  "checkbox",
  "radio",
  "status",
]);

const ATOMIC_TEXT_TAGS = new Set(["H1", "H2", "H3", "H4", "P", "LABEL"]);

function isTransparentColor(color) {
  if (!color || color === "transparent") return true;
  if (color === "rgba(0, 0, 0, 0)" || color === "rgba(0,0,0,0)") return true;
  const rgbaMatch = color.match(
    /rgba\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*([\d.]+)\s*\)/i,
  );
  if (rgbaMatch && Number.parseFloat(rgbaMatch[1]) === 0) return true;
  return false;
}

function hasAllSidesBorder(style) {
  const sides = [
    [style.borderTopWidth, style.borderTopStyle],
    [style.borderRightWidth, style.borderRightStyle],
    [style.borderBottomWidth, style.borderBottomStyle],
    [style.borderLeftWidth, style.borderLeftStyle],
  ];
  return sides.every(
    ([w, s]) => (Number.parseFloat(w) || 0) > 0 && s && s !== "none",
  );
}

function parseBorderRadiusPx(rect, style) {
  const raw = style.borderTopLeftRadius || style.borderRadius || "0";
  if (!raw) return 0;
  const minDim = Math.min(rect.width, rect.height);
  if (raw.trim().endsWith("%")) {
    return (Number.parseFloat(raw) / 100) * minDim;
  }
  const px = Number.parseFloat(raw);
  return Number.isFinite(px) ? Math.min(px, minDim * 0.5) : 0;
}

function isRoundShape(rect, style) {
  const minDim = Math.min(rect.width, rect.height);
  const radiusPx = parseBorderRadiusPx(rect, style);
  return minDim > 0 && radiusPx >= minDim * 0.5 - 1;
}

function hasCardSurface(el, style, rect) {
  if (
    el.hasAttribute("data-gravity-target") ||
    el.tagName === "ARTICLE" ||
    el.classList.contains("glass-panel") ||
    el.classList.contains("recharts-wrapper")
  ) {
    return true;
  }

  const className = typeof el.className === "string" ? el.className : "";
  const radius = parseBorderRadiusPx(rect, style);
  const hasShadow = Boolean(style.boxShadow && style.boxShadow !== "none");
  const hasBg = !isTransparentColor(style.backgroundColor);
  const fullBorder = hasAllSidesBorder(style);
  const hasRoundedClass = /\brounded-(md|lg|xl|2xl|3xl|full)\b/.test(className);
  const hasCardClass =
    /\bbg-(card|white|surface|accent-|presence-)/.test(className) &&
    (/\bborder\b/.test(className) || hasRoundedClass || hasShadow);

  if (fullBorder && (hasBg || radius >= 4 || hasShadow || hasRoundedClass)) {
    return true;
  }

  if (hasBg && (radius >= 6 || hasShadow || hasRoundedClass)) {
    return true;
  }

  return hasCardClass;
}

function isMultiCardContainer(el) {
  // Avoid grabbing a grid/list wrapper that contains multiple distinct cards
  const nestedCards = el.querySelectorAll(
    'article, .glass-panel, [class*="rounded-xl"][class*="border"]',
  );
  let directOrSubCards = 0;
  for (let i = 0; i < nestedCards.length; i += 1) {
    if (nestedCards[i] !== el) {
      directOrSubCards += 1;
      if (directOrSubCards >= 2) return true;
    }
  }
  return false;
}

function hasDirectText(el) {
  const nodes = el.childNodes;
  for (let i = 0; i < nodes.length; i += 1) {
    if (nodes[i].nodeType === 3 && nodes[i].nodeValue?.trim()) {
      return true;
    }
  }
  return false;
}

function containsInteractiveElement(el) {
  return Boolean(
    el.querySelector(
      'button, a, input, textarea, select, [role="button"], [role="tab"]',
    ),
  );
}

function isVisibleInViewport(rect, style, vw, vh) {
  if (style.display === "none" || style.visibility === "hidden") return false;
  if (style.opacity !== "" && Number.parseFloat(style.opacity) === 0) {
    return false;
  }
  if (rect.width < MIN_ELEMENT_SIZE || rect.height < MIN_ELEMENT_SIZE) {
    return false;
  }
  if (
    rect.right <= 0 ||
    rect.left >= vw ||
    rect.bottom <= 0 ||
    rect.top >= vh
  ) {
    return false;
  }
  return true;
}

function rectsOverlap(a, b, tolerance = OVERLAP_TOLERANCE_PX) {
  const overlapX = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  return overlapX > tolerance && overlapY > tolerance;
}

function sanitizeClone(clone, rect, style, gravityId) {
  clone.removeAttribute("id");
  const descendantsWithId = clone.querySelectorAll("[id]");
  for (let i = 0; i < descendantsWithId.length; i += 1) {
    descendantsWithId[i].removeAttribute("id");
  }

  clone.setAttribute("aria-hidden", "true");
  clone.setAttribute("data-gravity-body", "true");
  clone.setAttribute("data-gravity-id", gravityId);
  clone.tabIndex = -1;
  if ("disabled" in clone && typeof clone.disabled === "boolean") {
    clone.disabled = true;
  }

  const interactiveDescendants = clone.querySelectorAll(
    "a, button, input, textarea, select, [tabindex]",
  );
  for (let i = 0; i < interactiveDescendants.length; i += 1) {
    const child = interactiveDescendants[i];
    child.tabIndex = -1;
    if ("disabled" in child && typeof child.disabled === "boolean") {
      child.disabled = true;
    }
  }

  const cs = clone.style;
  cs.position = "fixed";
  cs.left = `${rect.left}px`;
  cs.top = `${rect.top}px`;
  cs.width = `${rect.width}px`;
  cs.height = `${rect.height}px`;
  cs.margin = "0";
  cs.boxSizing = "border-box";
  cs.pointerEvents = "auto";
  cs.cursor = "grab";
  cs.touchAction = "none";
  cs.userSelect = "none";
  cs.transformOrigin = "center center";
  cs.willChange = "transform";
  cs.transition = "none";
  cs.animation = "none";

  if (style.fontFamily) cs.fontFamily = style.fontFamily;
  if (style.fontSize) cs.fontSize = style.fontSize;
  if (style.fontWeight) cs.fontWeight = style.fontWeight;
  if (style.lineHeight) cs.lineHeight = style.lineHeight;
  if (style.color) cs.color = style.color;
}

/**
 * Collects all visible cards and small UI components using strictly batched
 * read-only tree traversal followed by overlap deduplication and batched
 * clone/hide writes.
 *
 * @param {{
 *   root?: Element | null,
 *   viewportWidth?: number,
 *   viewportHeight?: number,
 *   maxBodies?: number,
 * }} [options]
 */
export function collectGravityElements(options = {}) {
  const root =
    options.root ??
    (typeof document !== "undefined"
      ? document.getElementById("root") || document.body
      : null);

  if (!root || typeof window === "undefined") {
    return {
      items: [],
      fragment: null,
      restore: () => {},
    };
  }

  const vw = options.viewportWidth ?? window.innerWidth;
  const vh = options.viewportHeight ?? window.innerHeight;
  const maxBodies = options.maxBodies ?? MAX_BODIES;

  // Phase 1: Batched Read-Only Top-Down Tree Walk (zero DOM writes)
  const measuredCandidates = [];

  const visit = (el) => {
    if (!el || el.nodeType !== 1) return;
    const tag = el.tagName;
    if (SKIP_TAGS.has(tag)) return;
    if (el.hasAttribute("data-gravity-portal")) return;

    const style = window.getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden") return;
    if (style.opacity !== "" && Number.parseFloat(style.opacity) === 0) return;

    const isShell =
      STRUCTURAL_SHELL_TAGS.has(tag) ||
      el.id === "root" ||
      el.id === "app-main-scroll";

    if (isShell) {
      const children = el.children;
      for (let i = 0; i < children.length; i += 1) {
        visit(children[i]);
      }
      return;
    }

    const rect = el.getBoundingClientRect();
    const withinMaxBox =
      rect.width <= vw * MAX_WIDTH_RATIO &&
      rect.height <= Math.min(vh * MAX_HEIGHT_RATIO, MAX_CARD_HEIGHT);

    // 1. Atomic interactive controls, media, code blocks, charts
    const role = el.getAttribute("role");
    const isAtomic =
      ATOMIC_INTERACTIVE_TAGS.has(tag) ||
      ATOMIC_ROLES.has(role) ||
      el.classList.contains("recharts-wrapper") ||
      el.hasAttribute("data-gravity-target");

    if (isAtomic) {
      if (
        isVisibleInViewport(rect, style, vw, vh) &&
        rect.width <= vw * MAX_WIDTH_RATIO &&
        rect.height <= vh * MAX_HEIGHT_RATIO
      ) {
        measuredCandidates.push({ el, rect, style });
        return;
      }
      // Oversized wrapper with interactive role: descend instead
      const children = el.children;
      for (let i = 0; i < children.length; i += 1) {
        visit(children[i]);
      }
      return;
    }

    // 2. Standalone SVG icon
    if (tag === "SVG") {
      if (isVisibleInViewport(rect, style, vw, vh) && withinMaxBox) {
        measuredCandidates.push({ el, rect, style });
      }
      return;
    }

    // 3. Headings, paragraphs, standalone labels (only if no nested interactive controls)
    if (ATOMIC_TEXT_TAGS.has(tag)) {
      if (
        !containsInteractiveElement(el) &&
        isVisibleInViewport(rect, style, vw, vh) &&
        withinMaxBox &&
        el.textContent?.trim()
      ) {
        measuredCandidates.push({ el, rect, style });
        return;
      }
    }

    // 4. Pill / badge / leaf span or small inline-block chip
    if (tag === "SPAN" || tag === "SMALL" || tag === "STRONG" || tag === "TIME") {
      const hasSurface = hasCardSurface(el, style, rect);
      const isLeaf = el.children.length === 0 || hasSurface;
      if (
        isLeaf &&
        !containsInteractiveElement(el) &&
        isVisibleInViewport(rect, style, vw, vh) &&
        rect.width <= 360 &&
        rect.height <= 96 &&
        (hasSurface || el.textContent?.trim())
      ) {
        measuredCandidates.push({ el, rect, style });
        return;
      }
    }

    // 5. Card / visual surface container (ConversationCard, EntityCard, Settings/Sync cards, etc.)
    if (
      withinMaxBox &&
      isVisibleInViewport(rect, style, vw, vh) &&
      hasCardSurface(el, style, rect) &&
      !isMultiCardContainer(el)
    ) {
      measuredCandidates.push({ el, rect, style });
      return;
    }

    // 6. Leaf div with direct text and no element children (e.g. stat text or empty-state caption)
    if (
      el.children.length === 0 &&
      hasDirectText(el) &&
      isVisibleInViewport(rect, style, vw, vh) &&
      withinMaxBox
    ) {
      measuredCandidates.push({ el, rect, style });
      return;
    }

    // Otherwise, layout wrapper -> descend into children
    const children = el.children;
    for (let i = 0; i < children.length; i += 1) {
      visit(children[i]);
    }
  };

  visit(root);

  // Phase 2: Deduplicate ancestor/descendant & overlapping boxes, then cap
  const selected = [];

  for (let i = 0; i < measuredCandidates.length; i += 1) {
    if (selected.length >= maxBodies) break;

    const candidate = measuredCandidates[i];
    const { el, rect } = candidate;

    let conflicts = false;
    for (let j = 0; j < selected.length; j += 1) {
      const existing = selected[j];
      if (
        existing.el === el ||
        existing.el.contains(el) ||
        el.contains(existing.el) ||
        rectsOverlap(existing.rect, rect)
      ) {
        conflicts = true;
        break;
      }
    }
    if (conflicts) continue;

    selected.push(candidate);
  }

  // Phase 3: Batched Write & Clone Pass
  const fragment = document.createDocumentFragment();
  const restorationMap = new Map();
  const items = [];

  for (let i = 0; i < selected.length; i += 1) {
    const { el, rect, style } = selected[i];
    const gravityId = `gravity-body-${i + 1}`;

    restorationMap.set(el, {
      visibility: el.style.visibility,
      willChange: el.style.willChange,
    });

    const clone = el.cloneNode(true);
    sanitizeClone(clone, rect, style, gravityId);
    el.style.visibility = "hidden";

    fragment.appendChild(clone);

    items.push({
      id: gravityId,
      el,
      clone,
      rect,
      initialX: rect.left + rect.width * 0.5,
      initialY: rect.top + rect.height * 0.5,
      borderRadius: parseBorderRadiusPx(rect, style),
      isRound: isRoundShape(rect, style),
    });
  }

  const restore = () => {
    for (const [el, prev] of restorationMap.entries()) {
      el.style.visibility = prev.visibility;
      el.style.willChange = prev.willChange;
    }
    restorationMap.clear();
  };

  return {
    items,
    fragment,
    restore,
  };
}
