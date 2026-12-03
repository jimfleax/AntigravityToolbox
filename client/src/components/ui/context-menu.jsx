import * as React from "react";
import { createPortal } from "react-dom";
import {
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clipboard,
  Copy,
  Scissors,
  TextSelect,
} from "lucide-react";
import { cn } from "../../lib/utils.js";

const ContextMenuContext = React.createContext(null);

const NOOP_CONTEXT_MENU = {
  isOpen: false,
  openContextMenu: () => {},
  closeContextMenu: () => {},
  createContextMenuHandler: () => () => {},
};

const NON_TEXT_INPUT_TYPES = new Set([
  "button",
  "checkbox",
  "color",
  "file",
  "hidden",
  "image",
  "radio",
  "range",
  "reset",
  "submit",
]);

function isEditableTarget(target) {
  if (!target || typeof target !== "object") return false;
  const tagName = target.tagName?.toUpperCase();
  if (tagName === "TEXTAREA") return true;
  if (tagName === "INPUT") {
    const type = (target.type || "text").toLowerCase();
    return !NON_TEXT_INPUT_TYPES.has(type);
  }
  return Boolean(target.isContentEditable);
}

function setNativeControlValue(el, nextValue) {
  const proto =
    el.tagName?.toUpperCase() === "TEXTAREA"
      ? window.HTMLTextAreaElement?.prototype
      : window.HTMLInputElement?.prototype;
  const descriptor = proto
    ? Object.getOwnPropertyDescriptor(proto, "value")
    : null;
  if (descriptor?.set) {
    descriptor.set.call(el, nextValue);
  } else {
    el.value = nextValue;
  }
  el.dispatchEvent(new Event("input", { bubbles: true }));
}

function buildEditableItems(target, selectedText) {
  if (!isEditableTarget(target)) return [];

  const isReadOnly = Boolean(target.readOnly || target.disabled);
  const tagName = target.tagName?.toUpperCase();
  const isFormInput = tagName === "INPUT" || tagName === "TEXTAREA";
  const value = isFormInput ? String(target.value ?? "") : "";
  const start =
    isFormInput && typeof target.selectionStart === "number"
      ? target.selectionStart
      : 0;
  const end =
    isFormInput && typeof target.selectionEnd === "number"
      ? target.selectionEnd
      : 0;
  const currentSelected = isFormInput
    ? value.slice(start, end)
    : selectedText;
  const hasSelection = Boolean(currentSelected);
  const canSelectAll = isFormInput ? value.length > 0 : true;

  const items = [
    {
      id: "__edit_cut",
      label: "Cut",
      icon: Scissors,
      shortcut: "Ctrl+X",
      disabled: isReadOnly || !hasSelection,
      onSelect: async () => {
        if (!hasSelection || isReadOnly) return;
        try {
          await navigator.clipboard?.writeText?.(currentSelected);
        } catch {
          // Ignore clipboard write restrictions
        }
        if (isFormInput) {
          const next = value.slice(0, start) + value.slice(end);
          target.focus?.();
          setNativeControlValue(target, next);
          target.setSelectionRange?.(start, start);
        }
      },
    },
    {
      id: "__edit_copy",
      label: "Copy",
      icon: Copy,
      shortcut: "Ctrl+C",
      disabled: !hasSelection,
      onSelect: async () => {
        if (!hasSelection) return;
        try {
          await navigator.clipboard?.writeText?.(currentSelected);
        } catch {
          // Ignore clipboard write restrictions
        }
      },
    },
    {
      id: "__edit_paste",
      label: "Paste",
      icon: Clipboard,
      shortcut: "Ctrl+V",
      disabled: isReadOnly,
      onSelect: async () => {
        if (isReadOnly) return;
        try {
          const pasted = await navigator.clipboard?.readText?.();
          if (typeof pasted !== "string") return;
          if (isFormInput) {
            const next = value.slice(0, start) + pasted + value.slice(end);
            target.focus?.();
            setNativeControlValue(target, next);
            const caret = start + pasted.length;
            target.setSelectionRange?.(caret, caret);
          }
        } catch {
          // Ignore clipboard read restrictions
        }
      },
    },
    {
      id: "__edit_select_all",
      label: "Select All",
      icon: TextSelect,
      shortcut: "Ctrl+A",
      disabled: !canSelectAll,
      onSelect: () => {
        target.focus?.();
        if (typeof target.select === "function") {
          target.select();
        } else if (typeof window.getSelection === "function") {
          const range = document.createRange();
          range.selectNodeContents(target);
          const sel = window.getSelection();
          sel?.removeAllRanges();
          sel?.addRange(range);
        }
      },
    },
  ];

  return items;
}

function normalizeMenuItems(rawItems) {
  const cleaned = [];
  for (const item of rawItems) {
    if (!item) continue;
    if (item.hidden) continue;
    if (item.type === "submenu") {
      const subItems = normalizeMenuItems(item.items || []);
      if (subItems.length === 0) continue;
      cleaned.push({ ...item, items: subItems });
      continue;
    }
    if (item.type === "separator") {
      if (cleaned.length === 0) continue;
      if (cleaned[cleaned.length - 1].type === "separator") continue;
      cleaned.push(item);
      continue;
    }
    if (item.type === "label") {
      if (cleaned[cleaned.length - 1]?.type === "label") {
        cleaned.pop();
      }
      cleaned.push(item);
      continue;
    }
    cleaned.push(item);
  }

  while (
    cleaned.length > 0 &&
    (cleaned[cleaned.length - 1].type === "separator" ||
      cleaned[cleaned.length - 1].type === "label")
  ) {
    cleaned.pop();
  }

  return cleaned;
}

function clampMenuPosition(x, y, rect, maxHeight = 440, padding = 10) {
  if (typeof window === "undefined") return { left: x, top: y };
  const vw = window.innerWidth || 1280;
  const vh = window.innerHeight || 800;
  const width = rect?.width || 220;
  const height = Math.min(rect?.height || 260, maxHeight, vh - padding * 2);

  let left = x;
  let top = y;

  if (left + width + padding > vw) {
    left = Math.max(padding, x - width);
  }
  if (left + width + padding > vw) {
    left = Math.max(padding, vw - width - padding);
  }

  if (top + height + padding > vh) {
    top = Math.max(padding, y - height);
  }
  if (top + height + padding > vh) {
    top = Math.max(padding, vh - height - padding);
  }

  return {
    left: Math.max(padding, left),
    top: Math.max(padding, top),
  };
}

function ScrollableMenuContainer({
  containerRef,
  scrollRef,
  role = "menu",
  ariaLabel,
  testId,
  style,
  className,
  children,
}) {
  const [scrollIndicators, setScrollIndicators] = React.useState({
    top: false,
    bottom: false,
  });

  const updateScrollIndicators = React.useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const canUp = el.scrollTop > 4;
    const canDown = el.scrollTop + el.clientHeight < el.scrollHeight - 4;
    setScrollIndicators((prev) =>
      prev.top === canUp && prev.bottom === canDown
        ? prev
        : { top: canUp, bottom: canDown },
    );
  }, [scrollRef]);

  React.useLayoutEffect(() => {
    updateScrollIndicators();
  }, [children, updateScrollIndicators]);

  return (
    <div
      ref={containerRef}
      role={role}
      aria-label={ariaLabel}
      data-testid={testId}
      style={style}
      className={cn(
        "relative flex flex-col overflow-hidden rounded-xl border border-border-subtle bg-card/98 backdrop-blur-md text-text-main shadow-[0_12px_32px_-6px_rgba(15,23,42,0.18),0_4px_12px_-2px_rgba(26,115,232,0.08)]",
        className,
      )}
    >
      {scrollIndicators.top && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1.5 right-2.5 top-0 z-10 flex h-5 items-center justify-center bg-gradient-to-b from-card via-card/90 to-transparent text-text-muted"
        >
          <ChevronUp className="h-3 w-3" />
        </div>
      )}

      <div
        ref={scrollRef}
        onScroll={updateScrollIndicators}
        className="context-menu-scroll flex-1 min-h-0 overflow-y-auto overscroll-contain p-1.5 pr-1"
      >
        {children}
      </div>

      {scrollIndicators.bottom && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1.5 right-2.5 bottom-0 z-10 flex h-5 items-center justify-center bg-gradient-to-t from-card via-card/90 to-transparent text-text-muted"
        >
          <ChevronDown className="h-3 w-3" />
        </div>
      )}
    </div>
  );
}

function ContextMenuList({
  items,
  onExecute,
  activeIndex,
  setActiveIndex,
  onOpenSubmenu,
  openSubmenuId,
}) {
  let actionCounter = -1;

  return (
    <div className="space-y-0.5">
      {items.map((item, idx) => {
        if (item.type === "separator") {
          return (
            <div
              key={item.id || `sep-${idx}`}
              role="separator"
              className="-mx-1 my-1 h-px bg-border-subtle"
            />
          );
        }

        if (item.type === "label") {
          return (
            <div
              key={item.id || `lbl-${idx}`}
              className="px-2.5 pt-1.5 pb-0.5 text-[10px] font-bold uppercase tracking-wider text-text-muted select-none"
            >
              {item.label}
            </div>
          );
        }

        actionCounter += 1;
        const myActionIndex = actionCounter;
        const Icon = item.icon;
        const isHighlighted = activeIndex === myActionIndex;

        if (item.type === "submenu") {
          const isSubOpen = openSubmenuId === (item.id || `sub-${idx}`);
          return (
            <div
              key={item.id || `sub-${idx}`}
              className="relative"
              onMouseEnter={() => {
                setActiveIndex(myActionIndex);
                onOpenSubmenu?.(item, myActionIndex);
              }}
            >
              <button
                type="button"
                role="menuitem"
                aria-haspopup="menu"
                aria-expanded={isSubOpen}
                disabled={item.disabled}
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenSubmenu?.(item, myActionIndex);
                }}
                className={cn(
                  "w-full flex items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-xs text-left outline-none transition-colors select-none cursor-pointer",
                  isHighlighted || isSubOpen
                    ? "bg-surface-hover text-text-main"
                    : "text-text-main hover:bg-surface-hover",
                  item.disabled && "opacity-45 pointer-events-none",
                )}
              >
                <span className="flex items-center gap-2 min-w-0">
                  {Icon && (
                    <Icon className="h-3.5 w-3.5 shrink-0 text-text-muted" />
                  )}
                  <span className="truncate">{item.label}</span>
                </span>
                <ChevronRight className="h-3.5 w-3.5 text-text-muted shrink-0" />
              </button>
            </div>
          );
        }

        const isDestructive = item.variant === "destructive";
        const isAccent = item.variant === "accent";

        return (
          <button
            key={item.id || `item-${idx}`}
            type="button"
            role="menuitem"
            data-menu-action-index={myActionIndex}
            disabled={item.disabled}
            onMouseEnter={() => {
              setActiveIndex(myActionIndex);
              onOpenSubmenu?.(null, -1);
            }}
            onClick={(e) => {
              e.stopPropagation();
              if (!item.disabled) {
                onExecute(item);
              }
            }}
            className={cn(
              "w-full flex items-center justify-between gap-3 rounded-md px-2.5 py-1.5 text-xs text-left outline-none transition-colors select-none cursor-pointer",
              isDestructive
                ? cn(
                    "text-presence-destructive",
                    isHighlighted
                      ? "bg-presence-destructive-surface"
                      : "hover:bg-presence-destructive-surface",
                  )
                : isAccent
                  ? cn(
                      "text-accent-blue font-medium",
                      isHighlighted
                        ? "bg-accent-blue-surface/80"
                        : "hover:bg-accent-blue-surface/70",
                    )
                  : cn(
                      "text-text-main",
                      isHighlighted
                        ? "bg-surface-hover"
                        : "hover:bg-surface-hover",
                    ),
              item.disabled && "opacity-45 pointer-events-none",
            )}
          >
            <span className="flex items-center gap-2 min-w-0 flex-1">
              {Icon ? (
                <Icon
                  className={cn(
                    "h-3.5 w-3.5 shrink-0",
                    isDestructive
                      ? "text-presence-destructive"
                      : isAccent || item.checked
                        ? "text-accent-blue"
                        : item.iconClassName || "text-text-muted",
                  )}
                />
              ) : item.checked !== undefined ? (
                <span className="w-3.5 h-3.5 inline-flex items-center justify-center shrink-0">
                  {item.checked && (
                    <Check className="h-3.5 w-3.5 text-accent-blue" />
                  )}
                </span>
              ) : null}
              <span className="truncate">{item.label}</span>
            </span>

            {item.checked && Icon && (
              <Check className="h-3.5 w-3.5 text-accent-blue shrink-0" />
            )}

            {item.shortcut && (
              <kbd className="ml-auto text-[10px] tracking-wider text-text-muted font-mono shrink-0">
                {item.shortcut}
              </kbd>
            )}
          </button>
        );
      })}
    </div>
  );
}

function ContextMenuSurface({ menuState, onClose }) {
  const menuRef = React.useRef(null);
  const menuScrollRef = React.useRef(null);
  const submenuRef = React.useRef(null);
  const submenuScrollRef = React.useRef(null);
  const [coords, setCoords] = React.useState({
    left: menuState.x,
    top: menuState.y,
  });
  const [activeIndex, setActiveIndex] = React.useState(-1);
  const [submenuState, setSubmenuState] = React.useState(null);
  const [submenuCoords, setSubmenuCoords] = React.useState({
    left: 0,
    top: 0,
  });

  const actionItems = React.useMemo(
    () =>
      menuState.items.filter(
        (item) => item.type !== "separator" && item.type !== "label",
      ),
    [menuState.items],
  );

  React.useLayoutEffect(() => {
    setSubmenuState(null);
    setActiveIndex(-1);
    if (menuScrollRef.current) {
      menuScrollRef.current.scrollTop = 0;
    }
    const el = menuRef.current;
    if (!el) {
      setCoords(clampMenuPosition(menuState.x, menuState.y, null, 440));
      return;
    }
    const rect = el.getBoundingClientRect();
    setCoords(clampMenuPosition(menuState.x, menuState.y, rect, 440));
  }, [menuState]);

  React.useEffect(() => {
    if (activeIndex < 0) return;
    const activeEl = menuScrollRef.current?.querySelector(
      `[data-menu-action-index="${activeIndex}"]`,
    );
    activeEl?.scrollIntoView?.({ block: "nearest" });
  }, [activeIndex]);

  React.useLayoutEffect(() => {
    if (!submenuState || !menuRef.current) return;
    const parentRect = menuRef.current.getBoundingClientRect();
    const subRect = submenuRef.current?.getBoundingClientRect() || {
      width: 200,
      height: 200,
    };
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 800;

    let left = parentRect.right - 2;
    if (left + subRect.width + 8 > vw) {
      left = Math.max(8, parentRect.left - subRect.width + 2);
    }

    let top = parentRect.top + submenuState.offsetTop;
    const effectiveHeight = Math.min(subRect.height, 360, vh - 20);
    if (top + effectiveHeight + 10 > vh) {
      top = Math.max(10, vh - effectiveHeight - 10);
    }

    setSubmenuCoords({ left, top });
  }, [submenuState]);

  const handleExecute = React.useCallback(
    (item) => {
      onClose();
      try {
        item.onSelect?.();
      } catch (err) {
        console.error("[ContextMenu] Action failed:", err);
      }
    },
    [onClose],
  );

  const handleOpenSubmenu = React.useCallback((item, index) => {
    if (!item || item.type !== "submenu") {
      setSubmenuState(null);
      return;
    }
    const actionEl = menuScrollRef.current?.querySelector(
      `[data-menu-action-index="${index}"]`,
    );
    const parentRect = menuRef.current?.getBoundingClientRect();
    const itemRect = actionEl?.getBoundingClientRect();
    const offsetTop =
      parentRect && itemRect ? itemRect.top - parentRect.top : index * 28;
    setSubmenuState({
      id: item.id || item.label,
      items: item.items || [],
      offsetTop,
    });
  }, []);

  React.useEffect(() => {
    const handlePointerDown = (e) => {
      const target = e.target;
      if (
        menuRef.current?.contains(target) ||
        submenuRef.current?.contains(target)
      ) {
        return;
      }
      onClose();
    };

    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }

      if (actionItems.length === 0) return;

      const findNextEnabled = (start, delta) => {
        for (let step = 1; step <= actionItems.length; step += 1) {
          const next =
            (start + delta * step + actionItems.length) % actionItems.length;
          if (!actionItems[next]?.disabled) return next;
        }
        return -1;
      };

      if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIndex((prev) => findNextEnabled(prev, 1));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIndex((prev) =>
          findNextEnabled(prev === -1 ? 0 : prev, -1),
        );
      } else if (e.key === "Home") {
        e.preventDefault();
        setActiveIndex(findNextEnabled(-1, 1));
      } else if (e.key === "End") {
        e.preventDefault();
        setActiveIndex(findNextEnabled(0, -1));
      } else if (e.key === "Enter" || e.key === " ") {
        if (activeIndex >= 0 && activeIndex < actionItems.length) {
          const chosen = actionItems[activeIndex];
          if (chosen && !chosen.disabled) {
            e.preventDefault();
            if (chosen.type === "submenu") {
              handleOpenSubmenu(chosen, activeIndex);
            } else {
              handleExecute(chosen);
            }
          }
        }
      } else if (e.key === "ArrowRight") {
        if (activeIndex >= 0 && actionItems[activeIndex]?.type === "submenu") {
          e.preventDefault();
          handleOpenSubmenu(actionItems[activeIndex], activeIndex);
        }
      } else if (e.key === "ArrowLeft" && submenuState) {
        e.preventDefault();
        setSubmenuState(null);
      }
    };

    const handleScroll = (e) => {
      if (
        menuRef.current?.contains(e.target) ||
        submenuRef.current?.contains(e.target)
      ) {
        return;
      }
      onClose();
    };

    const handleWindowDismiss = () => onClose();

    window.addEventListener("pointerdown", handlePointerDown, { capture: true });
    window.addEventListener("keydown", handleKeyDown, { capture: true });
    window.addEventListener("scroll", handleScroll, {
      capture: true,
      passive: true,
    });
    window.addEventListener("resize", handleWindowDismiss);
    window.addEventListener("blur", handleWindowDismiss);

    return () => {
      window.removeEventListener("pointerdown", handlePointerDown, {
        capture: true,
      });
      window.removeEventListener("keydown", handleKeyDown, { capture: true });
      window.removeEventListener("scroll", handleScroll, { capture: true });
      window.removeEventListener("resize", handleWindowDismiss);
      window.removeEventListener("blur", handleWindowDismiss);
    };
  }, [
    actionItems,
    activeIndex,
    handleExecute,
    handleOpenSubmenu,
    onClose,
    submenuState,
  ]);

  const content = (
    <>
      <ScrollableMenuContainer
        containerRef={menuRef}
        scrollRef={menuScrollRef}
        ariaLabel={menuState.label || "Context menu"}
        testId="context-menu"
        style={{
          left: `${coords.left}px`,
          top: `${coords.top}px`,
          maxHeight: "min(440px, calc(100vh - 20px))",
        }}
        className="fixed z-[100] min-w-[215px] max-w-[300px]"
      >
        <ContextMenuList
          items={menuState.items}
          onExecute={handleExecute}
          activeIndex={activeIndex}
          setActiveIndex={setActiveIndex}
          onOpenSubmenu={handleOpenSubmenu}
          openSubmenuId={submenuState?.id}
        />
      </ScrollableMenuContainer>

      {submenuState && submenuState.items.length > 0 && (
        <ScrollableMenuContainer
          containerRef={submenuRef}
          scrollRef={submenuScrollRef}
          ariaLabel={submenuState.id || "Submenu"}
          testId="context-submenu"
          style={{
            left: `${submenuCoords.left}px`,
            top: `${submenuCoords.top}px`,
            maxHeight: "min(360px, calc(100vh - 20px))",
          }}
          className="fixed z-[101] min-w-[190px] max-w-[260px]"
        >
          <ContextMenuList
            items={submenuState.items}
            onExecute={handleExecute}
            activeIndex={-1}
            setActiveIndex={() => {}}
          />
        </ScrollableMenuContainer>
      )}
    </>
  );

  if (typeof document === "undefined") return null;
  return createPortal(content, document.body);
}

export function ContextMenuProvider({ children }) {
  const [menuState, setMenuState] = React.useState(null);

  const closeContextMenu = React.useCallback(() => {
    setMenuState(null);
  }, []);

  const openContextMenu = React.useCallback(
    (event, itemsOrBuilder, options = {}) => {
      if (!event) return;
      if (event.shiftKey) return;

      event.preventDefault?.();
      if (!options.allowPropagation) {
        event.stopPropagation?.();
      }

      const rawTargetItems =
        typeof itemsOrBuilder === "function"
          ? itemsOrBuilder(event)
          : itemsOrBuilder;

      const selectedText =
        typeof window !== "undefined"
          ? String(window.getSelection?.()?.toString?.() || "").trim()
          : "";

      const editableItems = options.skipEditable
        ? []
        : buildEditableItems(event.target, selectedText);

      const selectionItems =
        !options.skipSelection &&
        selectedText &&
        !isEditableTarget(event.target)
          ? [
              {
                id: "__copy_selection",
                label: "Copy Selection",
                icon: Copy,
                shortcut: "Ctrl+C",
                onSelect: async () => {
                  try {
                    await navigator.clipboard?.writeText?.(selectedText);
                  } catch {
                    // Ignore clipboard write restrictions
                  }
                },
              },
            ]
          : [];

      const prefix = [...editableItems, ...selectionItems];
      const baseItems = Array.isArray(rawTargetItems) ? rawTargetItems : [];
      const merged =
        prefix.length > 0 && baseItems.length > 0
          ? [...prefix, { type: "separator", id: "__prefix_sep" }, ...baseItems]
          : [...prefix, ...baseItems];

      const normalized = normalizeMenuItems(merged);
      if (normalized.length === 0) {
        setMenuState(null);
        return;
      }

      setMenuState({
        x: event.clientX ?? 0,
        y: event.clientY ?? 0,
        items: normalized,
        label: options.label || "Context menu",
      });
    },
    [],
  );

  const createContextMenuHandler = React.useCallback(
    (itemsOrBuilder, options = {}) =>
      (event) =>
        openContextMenu(event, itemsOrBuilder, options),
    [openContextMenu],
  );

  const contextValue = React.useMemo(
    () => ({
      isOpen: Boolean(menuState),
      openContextMenu,
      closeContextMenu,
      createContextMenuHandler,
    }),
    [menuState, openContextMenu, closeContextMenu, createContextMenuHandler],
  );

  return (
    <ContextMenuContext.Provider value={contextValue}>
      {children}
      {menuState && (
        <ContextMenuSurface menuState={menuState} onClose={closeContextMenu} />
      )}
    </ContextMenuContext.Provider>
  );
}

export function useContextMenu() {
  const ctx = React.useContext(ContextMenuContext);
  return ctx || NOOP_CONTEXT_MENU;
}
