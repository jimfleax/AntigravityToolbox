export const MAX_BODIES = 55;

const MIN_ELEMENT_SIZE = 12;
const MAX_WIDTH_RATIO = 0.85;
const MAX_HEIGHT_RATIO = 0.65;
const MAX_DIV_CARD_WIDTH = 540;
const MAX_DIV_CARD_HEIGHT = 320;

const EXCLUDED_TAGS = new Set([
  "HTML",
  "BODY",
  "HEAD",
  "SCRIPT",
  "STYLE",
  "NOSCRIPT",
  "META",
  "LINK",
  "HEADER",
  "ASIDE",
  "MAIN",
  "NAV",
  "SVG",
  "PATH",
]);

const CANDIDATE_SELECTOR = [
  "header > div:first-child",
  "header button",
  "aside > div:first-child",
  "aside a",
  "aside button",
  'aside [role="status"]',
  "main h1",
  "main h2",
  "main article",
  "main pre",
  "main .recharts-wrapper",
  "main .glass-panel",
  'main [role="tab"]',
  "main button",
  "main a",
  "main input",
  "main textarea",
  "main select",
  "[data-gravity-target]",
  ".glass-panel",
  ".recharts-wrapper",
  "article",
  "pre",
  "h1",
  "button",
  "a",
  "input",
  "textarea",
  "select",
  '[role="tab"]',
  '[class*="rounded-"][class*="border"]',
  '[class*="rounded-"][class*="shadow"]',
].join(", ");

function isTransparentColor(color) {
  if (!color || color === "transparent") return true;
  if (color === "rgba(0, 0, 0, 0)" || color === "rgba(0,0,0,0)") return true;
  const rgbaMatch = color.match(/rgba\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*([\d.]+)\s*\)/i);
  if (rgbaMatch && Number.parseFloat(rgbaMatch[1]) === 0) return true;
  return false;
}

function hasVisibleSurface(el, style) {
  if (
    el.hasAttribute("data-gravity-target") ||
    el.classList.contains("glass-panel") ||
    el.classList.contains("recharts-wrapper") ||
    el.getAttribute("role") === "status"
  ) {
    return true;
  }

  if (!isTransparentColor(style.backgroundColor)) {
    return true;
  }

  const borderTop = Number.parseFloat(style.borderTopWidth) || 0;
  const borderLeft = Number.parseFloat(style.borderLeftWidth) || 0;
  if (
    (borderTop > 0 && style.borderTopStyle !== "none") ||
    (borderLeft > 0 && style.borderLeftStyle !== "none")
  ) {
    return true;
  }

  if (style.boxShadow && style.boxShadow !== "none") {
    return true;
  }

  // Fallback for card classes in environments without computed CSS stylesheets
  const className = typeof el.className === "string" ? el.className : "";
  if (
    /\bbg-(card|white|accent-|presence-)/.test(className) ||
    /\bborder\b/.test(className)
  ) {
    return true;
  }

  return false;
}

function isRoundShape(rect, style) {
  const rawRadius = style.borderTopLeftRadius || style.borderRadius || "0";
  if (!rawRadius) return false;

  const minDim = Math.min(rect.width, rect.height);
  if (rawRadius.trim().endsWith("%")) {
    return Number.parseFloat(rawRadius) >= 45;
  }

  const px = Number.parseFloat(rawRadius);
  return Number.isFinite(px) && px >= minDim * 0.5 - 1;
}

function sanitizeClone(clone, rect, style) {
  clone.removeAttribute("id");
  const descendantsWithId = clone.querySelectorAll("[id]");
  for (let i = 0; i < descendantsWithId.length; i += 1) {
    descendantsWithId[i].removeAttribute("id");
  }

  clone.setAttribute("aria-hidden", "true");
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
  cs.pointerEvents = "none";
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
 * Collects visible, non-overlapping UI elements using strictly batched DOM reads
 * followed by pure JS filtering/deduplication and a single batched write/clone pass.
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

  // Phase 1: Batched Read Pass (zero DOM writes)
  const candidates = root.querySelectorAll(CANDIDATE_SELECTOR);
  const measured = [];

  for (let i = 0; i < candidates.length; i += 1) {
    const el = candidates[i];
    if (EXCLUDED_TAGS.has(el.tagName)) continue;
    if (el.id === "root" || el.id === "app-main-scroll") continue;
    if (el.closest?.("[data-gravity-portal]")) continue;

    const rect = el.getBoundingClientRect();
    const style = window.getComputedStyle(el);

    measured.push({ el, rect, style });
  }

  // Phase 2: Filter, Ancestor/Descendant Deduplicate, and Cap
  const selected = [];

  for (let i = 0; i < measured.length; i += 1) {
    if (selected.length >= maxBodies) break;

    const { el, rect, style } = measured[i];

    if (style.display === "none" || style.visibility === "hidden") continue;
    if (style.opacity !== "" && Number.parseFloat(style.opacity) === 0) continue;

    if (rect.width < MIN_ELEMENT_SIZE || rect.height < MIN_ELEMENT_SIZE) continue;
    if (rect.right <= 0 || rect.left >= vw || rect.bottom <= 0 || rect.top >= vh) {
      continue;
    }
    if (rect.width > vw * MAX_WIDTH_RATIO || rect.height > vh * MAX_HEIGHT_RATIO) {
      continue;
    }

    if (el.tagName === "DIV") {
      const isSpecialSurface =
        el.classList.contains("glass-panel") ||
        el.classList.contains("recharts-wrapper") ||
        el.hasAttribute("data-gravity-target");

      if (!isSpecialSurface && (rect.width > MAX_DIV_CARD_WIDTH || rect.height > MAX_DIV_CARD_HEIGHT)) {
        continue;
      }

      if (!hasVisibleSurface(el, style)) {
        continue;
      }
    }

    // Strict no-ancestor / no-descendant overlap
    let overlapsHierarchy = false;
    for (let j = 0; j < selected.length; j += 1) {
      const existing = selected[j].el;
      if (existing === el || existing.contains(el) || el.contains(existing)) {
        overlapsHierarchy = true;
        break;
      }
    }
    if (overlapsHierarchy) continue;

    selected.push({ el, rect, style });
  }

  // Phase 3: Batched Write & Clone Pass
  const fragment = document.createDocumentFragment();
  const restorationMap = new Map();
  const items = [];

  for (let i = 0; i < selected.length; i += 1) {
    const { el, rect, style } = selected[i];

    restorationMap.set(el, {
      visibility: el.style.visibility,
      willChange: el.style.willChange,
    });

    const clone = el.cloneNode(true);
    sanitizeClone(clone, rect, style);
    el.style.visibility = "hidden";

    fragment.appendChild(clone);

    items.push({
      el,
      clone,
      rect,
      initialX: rect.left + rect.width * 0.5,
      initialY: rect.top + rect.height * 0.5,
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
