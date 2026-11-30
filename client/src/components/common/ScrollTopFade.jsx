import * as React from "react";
import { cn } from "../../lib/utils.js";

/**
 * Tracks whether a scrollable element has been scrolled past `threshold` pixels.
 * Returns `{ ref, setRef, isScrolled }` so callers can attach `setRef` as a callback ref
 * while still passing `ref` to consumers like IntersectionObserver or context providers.
 */
export function useScrollRefState(threshold = 2) {
  const ref = React.useRef(null);
  const [node, setNode] = React.useState(null);
  const [isScrolled, setIsScrolled] = React.useState(false);

  const setRef = React.useCallback((el) => {
    ref.current = el;
    setNode(el);
  }, []);

  React.useEffect(() => {
    if (!node) {
      setIsScrolled(false);
      return;
    }

    const update = () => {
      const next = node.scrollTop > threshold;
      setIsScrolled((prev) => (prev === next ? prev : next));
    };

    update();
    node.addEventListener("scroll", update, { passive: true });
    return () => node.removeEventListener("scroll", update);
  }, [node, threshold]);

  return { ref, setRef, isScrolled };
}

/**
 * Short white gradient shadow overlay pinned to the top of a scroll container.
 * Fades scrolled list items smoothly into the top edge without blocking pointer events.
 */
export function ScrollTopFade({
  visible = false,
  sticky = true,
  className,
  style,
  ...props
}) {
  return (
    <div
      aria-hidden="true"
      data-testid="scroll-top-fade"
      data-visible={visible ? "true" : "false"}
      className={cn(
        "pointer-events-none select-none z-20 transition-opacity duration-200 motion-reduce:transition-none",
        sticky
          ? "sticky top-0 left-0 right-0 h-10 -mb-10"
          : "absolute top-0 left-0 right-0 h-10",
        visible ? "opacity-100" : "opacity-0",
        className,
      )}
      style={{
        background:
          "linear-gradient(to bottom, rgba(255, 255, 255, 0.98) 0%, rgba(255, 255, 255, 0.78) 28%, rgba(255, 255, 255, 0.28) 64%, rgba(255, 255, 255, 0) 100%)",
        ...style,
      }}
      {...props}
    />
  );
}

export default ScrollTopFade;
