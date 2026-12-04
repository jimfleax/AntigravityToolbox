import {
  forwardRef,
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  m,
  AnimatePresence,
  animate as animateValue,
  useMotionValue,
} from "framer-motion";
import { cn } from "../../lib/utils.js";
import { EASE_OUT_EXPO, useSafeReducedMotion } from "../../lib/motion.js";
import "./RotatingText.css";

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

const segmenter =
  typeof Intl !== "undefined" && Intl.Segmenter
    ? new Intl.Segmenter("en", { granularity: "grapheme" })
    : null;

const splitIntoCharacters = (text) =>
  segmenter
    ? Array.from(segmenter.segment(text), (segment) => segment.segment)
    : Array.from(text);

const withFilter = (state, filter) =>
  state && typeof state === "object" && !Array.isArray(state)
    ? { ...state, filter }
    : state;

const LAYOUT_SPRING = { type: "spring", damping: 25, stiffness: 300 };
const WIDTH_SPRING = { type: "spring", damping: 34, stiffness: 320 };
const FLIP_STYLE = {
  transformOrigin: "50% 50% -0.45em",
  backfaceVisibility: "hidden",
};

const EFFECTS = {
  slide: (up) => ({
    initial: { y: up ? "100%" : "-100%", opacity: 0 },
    animate: { y: 0, opacity: 1 },
    exit: { y: up ? "-120%" : "120%", opacity: 0 },
    transition: { type: "spring", damping: 25, stiffness: 300 },
  }),
  flip: (up) => ({
    initial: { rotateX: up ? -90 : 90, opacity: 0, transformPerspective: 480 },
    animate: { rotateX: 0, opacity: 1, transformPerspective: 480 },
    exit: { rotateX: up ? 90 : -90, opacity: 0, transformPerspective: 480 },
    transition: { type: "tween", duration: 0.6, ease: [0.34, 1.4, 0.64, 1] },
    exitTransition: {
      type: "tween",
      duration: 0.32,
      ease: [0.5, 0, 0.75, 0],
    },
  }),
  blur: (up) => ({
    initial: { y: up ? "45%" : "-45%", opacity: 0 },
    animate: { y: 0, opacity: 1 },
    exit: { y: up ? "-45%" : "45%", opacity: 0 },
    transition: { type: "tween", duration: 0.55, ease: EASE_OUT_EXPO },
  }),
  scale: (up) => ({
    initial: { scale: up ? 0.35 : 1.7, opacity: 0 },
    animate: { scale: 1, opacity: 1 },
    exit: { scale: up ? 1.7 : 0.35, opacity: 0 },
    transition: { type: "spring", damping: 17, stiffness: 240 },
  }),
  drop: () => ({
    initial: { y: "-110%", opacity: 0 },
    animate: { y: 0, opacity: 1 },
    exit: { y: "110%", opacity: 0 },
    transition: { type: "spring", damping: 18, stiffness: 320, mass: 0.9 },
    exitTransition: {
      type: "tween",
      duration: 0.3,
      ease: [0.55, 0, 1, 0.45],
    },
  }),
};

const readableText = (color) => {
  const value = String(color ?? "").trim();
  let rgb = null;
  const hex = value.match(
    /^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i,
  );
  if (hex) {
    const digits =
      hex[1].length < 6
        ? [...hex[1].slice(0, 3)].map((c) => c + c).join("")
        : hex[1].slice(0, 6);
    rgb = [0, 2, 4].map((i) => parseInt(digits.slice(i, i + 2), 16));
  } else {
    const fn = value.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i);
    if (fn) rgb = fn.slice(1, 4).map(Number);
  }
  if (!rgb) return undefined;
  const [r, g, b] = rgb.map((channel) => {
    const c = Math.min(Math.max(channel / 255, 0), 1);
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.3 ? "#0b0b0c" : "#ffffff";
};

const RotatingText = memo(
  forwardRef((props, ref) => {
    const {
      texts,
      transition,
      initial,
      animate,
      exit,
      effect = "slide",
      direction = "up",
      highlight = false,
      highlightColor = "#a855f7",
      animatePresenceMode = "wait",
      animatePresenceInitial = false,
      rotationInterval = 2000,
      staggerDuration = 0,
      staggerFrom = "first",
      loop = true,
      auto = true,
      pauseOnHover = false,
      blur = 0,
      splitBy = "characters",
      onNext,
      onMouseEnter,
      onMouseLeave,
      mainClassName,
      splitLevelClassName,
      elementLevelClassName,
      style,
      ...rest
    } = props;

    const [currentTextIndex, setCurrentTextIndex] = useState(0);
    const [hovered, setHovered] = useState(false);
    const indexRef = useRef(0);
    const onNextRef = useRef(onNext);
    onNextRef.current = onNext;

    const contentRef = useRef(null);
    const width = useMotionValue("auto");
    const reduceMotion = useSafeReducedMotion();

    const lastIndex = Math.max(texts.length - 1, 0);
    const activeIndex = Math.min(currentTextIndex, lastIndex);

    const { elements, totalChars } = useMemo(() => {
      const currentText = texts[activeIndex] ?? "";
      let parts;
      if (splitBy === "characters") {
        const words = currentText.split(" ");
        parts = words.map((word, i) => ({
          characters: splitIntoCharacters(word),
          needsSpace: i !== words.length - 1,
        }));
      } else if (splitBy === "words") {
        parts = currentText.split(" ").map((word, i, arr) => ({
          characters: [word],
          needsSpace: i !== arr.length - 1,
        }));
      } else if (splitBy === "lines") {
        parts = currentText.split("\n").map((line, i, arr) => ({
          characters: [line],
          needsSpace: i !== arr.length - 1,
        }));
      } else {
        parts = currentText.split(splitBy).map((part, i, arr) => ({
          characters: [part],
          needsSpace: i !== arr.length - 1,
        }));
      }

      let offset = 0;
      const withOffsets = parts.map((item) => {
        const entry = { ...item, startOffset: offset };
        offset += item.characters.length;
        return entry;
      });
      return { elements: withOffsets, totalChars: offset };
    }, [texts, activeIndex, splitBy]);

    const shuffledOrder = useMemo(() => {
      if (staggerFrom !== "random") return null;
      return Array.from({ length: totalChars }, (_, i) => i).sort(
        () => Math.random() - 0.5,
      );
    }, [staggerFrom, totalChars]);

    const getStaggerDelay = useCallback(
      (index) => {
        if (staggerDuration <= 0) return 0;
        if (staggerFrom === "first") return index * staggerDuration;
        if (staggerFrom === "last") return (totalChars - 1 - index) * staggerDuration;
        if (staggerFrom === "center")
          return Math.abs(Math.floor(totalChars / 2) - index) * staggerDuration;
        if (staggerFrom === "random")
          return (shuffledOrder?.[index] ?? index) * staggerDuration;
        return Math.abs(staggerFrom - index) * staggerDuration;
      },
      [staggerDuration, staggerFrom, totalChars, shuffledOrder],
    );

    const goTo = useCallback((index) => {
      if (index === indexRef.current) return;
      indexRef.current = index;
      setCurrentTextIndex(index);
      onNextRef.current?.(index);
    }, []);

    const next = useCallback(() => {
      const current = Math.min(indexRef.current, lastIndex);
      goTo(current < lastIndex ? current + 1 : loop ? 0 : current);
    }, [lastIndex, loop, goTo]);

    const previous = useCallback(() => {
      const current = Math.min(indexRef.current, lastIndex);
      goTo(current > 0 ? current - 1 : loop ? lastIndex : current);
    }, [lastIndex, loop, goTo]);

    const jumpTo = useCallback(
      (index) => goTo(Math.max(0, Math.min(index, lastIndex))),
      [lastIndex, goTo],
    );

    const reset = useCallback(() => goTo(0), [goTo]);

    useImperativeHandle(
      ref,
      () => ({
        next,
        previous,
        jumpTo,
        reset,
      }),
      [next, previous, jumpTo, reset],
    );

    const paused = pauseOnHover && hovered;

    useEffect(() => {
      if (!auto || paused || reduceMotion || texts.length <= 1) return undefined;
      const timeoutId = setTimeout(next, rotationInterval);
      return () => clearTimeout(timeoutId);
    }, [next, rotationInterval, auto, paused, reduceMotion, texts.length, activeIndex]);

    useIsomorphicLayoutEffect(() => {
      const content = contentRef.current;
      if (!highlight || !content) {
        width.set("auto");
        return undefined;
      }
      let cancelled = false;
      let controls = null;
      let settled = false;
      let lastTarget = null;

      const fit = () => {
        if (cancelled) return;
        const rectWidth = content.getBoundingClientRect().width;
        if (rectWidth <= 0) return;
        const target = Math.ceil(rectWidth);
        if (target === lastTarget) return;
        lastTarget = target;
        controls?.stop();
        if (!settled || reduceMotion) {
          settled = true;
          width.set(target);
          return;
        }
        controls = animateValue(width, target, WIDTH_SPRING);
      };

      fit();
      const observer =
        typeof ResizeObserver !== "undefined" ? new ResizeObserver(fit) : null;
      observer?.observe(content);
      document.fonts?.ready?.then(fit).catch(() => {});

      return () => {
        cancelled = true;
        observer?.disconnect();
        controls?.stop();
      };
    }, [highlight, reduceMotion, width]);

    const handleMouseEnter = useCallback(
      (event) => {
        if (pauseOnHover) setHovered(true);
        onMouseEnter?.(event);
      },
      [pauseOnHover, onMouseEnter],
    );

    const handleMouseLeave = useCallback(
      (event) => {
        setHovered(false);
        onMouseLeave?.(event);
      },
      [onMouseLeave],
    );

    const { enterFrom, enterTo, leaveTo, charTransition, exitTransition } =
      useMemo(() => {
        const preset = (EFFECTS[effect] ?? EFFECTS.slide)(direction !== "down");
        const blurAmount = blur > 0 ? blur : effect === "blur" ? 10 : 0;
        const enterState = initial ?? preset.initial;
        const restState = animate ?? preset.animate;
        const leaveState = exit ?? preset.exit;
        return {
          enterFrom:
            blurAmount > 0
              ? withFilter(enterState, `blur(${blurAmount}px)`)
              : enterState,
          enterTo:
            blurAmount > 0 ? withFilter(restState, "blur(0px)") : restState,
          leaveTo:
            blurAmount > 0
              ? withFilter(leaveState, `blur(${blurAmount}px)`)
              : leaveState,
          charTransition: transition ?? preset.transition,
          exitTransition:
            transition || exit ? null : preset.exitTransition,
        };
      }, [effect, direction, blur, initial, animate, exit, transition]);

    const charStyle = effect === "flip" ? FLIP_STYLE : undefined;

    const blockStyle = useMemo(() => {
      if (!highlight) return style;
      return {
        ...style,
        width,
        backgroundColor: highlightColor,
        color: readableText(highlightColor) ?? style?.color,
      };
    }, [highlight, style, width, highlightColor]);

    const presence = (
      <AnimatePresence
        mode={animatePresenceMode}
        initial={animatePresenceInitial}
      >
        <m.span
          key={activeIndex}
          className={cn(splitBy === "lines" ? "text-rotate-lines" : "text-rotate")}
          layout={!highlight}
          aria-hidden="true"
        >
          {elements.map((wordObj, wordIndex) => (
            <span
              key={wordIndex}
              className={cn("text-rotate-word", splitLevelClassName)}
            >
              {wordObj.characters.map((char, charIndex) => {
                const delay = getStaggerDelay(wordObj.startOffset + charIndex);
                return (
                  <m.span
                    key={charIndex}
                    initial={enterFrom}
                    animate={enterTo}
                    exit={
                      exitTransition
                        ? { ...leaveTo, transition: { ...exitTransition, delay } }
                        : leaveTo
                    }
                    transition={{ ...charTransition, delay }}
                    className={cn("text-rotate-element", elementLevelClassName)}
                    style={charStyle}
                  >
                    {char}
                  </m.span>
                );
              })}
              {wordObj.needsSpace && <span className="text-rotate-space"> </span>}
            </span>
          ))}
        </m.span>
      </AnimatePresence>
    );

    return (
      <m.span
        className={cn(
          "text-rotate",
          highlight && "text-rotate-highlight",
          mainClassName,
        )}
        {...rest}
        style={blockStyle}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        layout={!highlight}
        transition={transition ?? LAYOUT_SPRING}
      >
        <span className="text-rotate-sr-only">{texts[activeIndex]}</span>
        {highlight ? (
          <span ref={contentRef} className="text-rotate-highlight-content">
            {presence}
          </span>
        ) : (
          presence
        )}
      </m.span>
    );
  }),
);

RotatingText.displayName = "RotatingText";
export default RotatingText;
