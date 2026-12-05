import * as React from "react";
import { m, useMotionValue, useScroll, useSpring } from "framer-motion";
import { cn } from "../../lib/utils.js";
import {
  EASE_OUT_EXPO,
  ZERO_DURATION,
  clamp,
  useDocumentVisible,
  useSafeReducedMotion,
} from "../../lib/motion.js";
import { AntigravityIconBurst } from "./antigravity-icon-burst.jsx";

export const STAGE_IDS = [
  { id: "top", label: "Intro", numeral: "01", accent: "#4285f4" },
  { id: "hub", label: "Hub", numeral: "02", accent: "#4285f4" },
  { id: "features", label: "Features", numeral: "03", accent: "#8430ce" },
  { id: "workflow", label: "Workflow", numeral: "04", accent: "#34a853" },
  { id: "download", label: "Download", numeral: "05", accent: "#1a73e8" },
];

const SCROLL_SKIP_THRESHOLD_PX = 8;
const FALLBACK_MAX_SCROLL = 3600;
const FALLBACK_STAGE_Y = [0, 720, 1560, 2460, 3400];

const EMBLEM_GLIDE_SPRING = {
  type: "spring",
  stiffness: 205,
  damping: 24,
  mass: 0.72,
};

const STAGE_SETTLE_TIMEOUT_MS = {
  1: 280,
  2: 260,
  3: 220,
  4: 280,
};

const FLOAT_ANIMATE = { y: [-6, 6, -6], scale: [1, 1.02, 1] };
const FLOAT_REST = { y: 0, scale: 1 };
const FLOAT_TRANSITION = {
  y: { duration: 3.6, ease: "easeInOut", repeat: Infinity },
  scale: { duration: 3.6, ease: "easeInOut", repeat: Infinity },
};
const FLOAT_RESET_TRANSITION = { duration: 0.25 };

const SHADOW_PULSE_ANIMATE = {
  scale: [0.85, 1.1, 0.85],
  opacity: [0.2, 0.36, 0.2],
};
const SHADOW_HIDDEN = { opacity: 0, scale: 0.7 };
const SHADOW_REDUCED = { opacity: 0.28, scale: 1 };
const SHADOW_PAUSED = { opacity: 0.28, scale: 0.96 };
const SHADOW_PULSE_TRANSITION = {
  duration: 3.6,
  ease: "easeInOut",
  repeat: Infinity,
};
const SHADOW_INITIAL = { opacity: 0 };
const EMBLEM_PERSPECTIVE_STYLE = { transformPerspective: 1050 };

const STAGE_ENTRANCES = {
  1: {
    initial: { rotateY: -200, rotateX: 16, scale: 0.9 },
    animate: { rotateY: 0, rotateX: 0, scale: 1 },
    transition: { duration: 0.34, ease: EASE_OUT_EXPO },
  },
  2: {
    initial: { scale: 0.85, rotateY: 120 },
    animate: { scale: 1, rotateY: 0 },
    transition: { duration: 0.3, ease: EASE_OUT_EXPO },
  },
  3: {
    initial: false,
    animate: { scale: 1, rotateY: 0, y: 0 },
    transition: { type: "spring", stiffness: 320, damping: 24 },
  },
  4: {
    initial: { scale: 0.82, rotateY: -160 },
    animate: { scale: 1, rotateY: 0 },
    transition: { duration: 0.34, ease: EASE_OUT_EXPO },
  },
};

const REDUCED_ENTRANCE = { initial: false, animate: {}, transition: ZERO_DURATION };
const HERO_BOOT_ENTRANCE = {
  initial: false,
  animate: { y: 32 },
  transition: { type: "spring", stiffness: 150, damping: 20, mass: 0.9 },
};
const HERO_SETTLED_ENTRANCE = {
  initial: false,
  animate: { y: 0 },
  transition: { type: "spring", stiffness: 150, damping: 20, mass: 0.9 },
};

const ChoreographyStoreContext = React.createContext(null);

function setsEqual(a, b) {
  if (a === b) return true;
  if (a.size !== b.size) return false;
  for (const item of a) {
    if (!b.has(item)) return false;
  }
  return true;
}

function snapshotsEqual(a, b) {
  if (a === b) return true;
  if (a.maxScroll !== b.maxScroll || a.focusY.length !== b.focusY.length) {
    return false;
  }
  for (let i = 0; i < a.focusY.length; i += 1) {
    if (a.focusY[i] !== b.focusY[i]) return false;
  }
  return true;
}

function getStageEntrance(stage, bootPhase, prefersReducedMotion) {
  if (prefersReducedMotion) return REDUCED_ENTRANCE;
  if (stage === 0) {
    return bootPhase === "booting" ? HERO_BOOT_ENTRANCE : HERO_SETTLED_ENTRANCE;
  }
  return STAGE_ENTRANCES[stage] || REDUCED_ENTRANCE;
}

function measureScrollLayout(sectionRefs) {
  if (typeof window === "undefined") {
    return { focusY: FALLBACK_STAGE_Y, maxScroll: FALLBACK_MAX_SCROLL };
  }

  const vh = window.innerHeight || 800;
  const scrollY = window.scrollY || window.pageYOffset || 0;
  const docHeight = Math.max(
    document.documentElement?.scrollHeight || 0,
    document.body?.scrollHeight || 0,
  );
  const maxScroll = Math.max(FALLBACK_MAX_SCROLL, docHeight - vh);

  let hasMeasuredDom = false;
  for (let idx = 0; idx < 5; idx += 1) {
    const el = sectionRefs.get(idx);
    if (el && el.getBoundingClientRect().height > 0) {
      hasMeasuredDom = true;
      break;
    }
  }

  if (!hasMeasuredDom) {
    return { focusY: FALLBACK_STAGE_Y, maxScroll: FALLBACK_MAX_SCROLL };
  }

  const focusY = new Array(5);
  for (let idx = 0; idx < 5; idx += 1) {
    if (idx === 0) {
      focusY[idx] = 0;
    } else if (idx === 4) {
      focusY[idx] = maxScroll;
    } else {
      const el = sectionRefs.get(idx);
      if (!el) {
        focusY[idx] = FALLBACK_STAGE_Y[idx];
        continue;
      }
      const rect = el.getBoundingClientRect();
      const docTop = rect.top + scrollY;
      if (rect.height > vh) {
        focusY[idx] = clamp(Math.round(docTop), 0, maxScroll);
      } else {
        const centeredOffset = Math.max(0, Math.round((vh - rect.height) / 2));
        focusY[idx] = clamp(Math.round(docTop - centeredOffset), 0, maxScroll);
      }
    }
  }

  return { focusY, maxScroll };
}

function computeSectionRatios(snapshot) {
  const denom = Math.max(1, snapshot.maxScroll);
  return snapshot.focusY.map((y, idx) => {
    if (idx === 0) return 0;
    if (idx === 4) return 1;
    return clamp(y / denom, 0.08, 0.94);
  });
}

function isElementOutOfViewport(el) {
  if (!el || typeof window === "undefined") return false;
  const rect = el.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) return false;
  const vh = window.innerHeight || 800;
  return rect.bottom <= -20 || rect.top >= vh + 20;
}

function isSectionFullyInView(rect, vh) {
  if (!rect || rect.height <= 0 || vh <= 0) return false;
  if (rect.height > vh) {
    return rect.top <= 24 && rect.bottom >= vh - 24;
  }
  const withinBounds = rect.top >= -24 && rect.bottom <= vh + 24;
  const visibleTop = Math.max(0, rect.top);
  const visibleBottom = Math.min(vh, rect.bottom);
  const visibleHeight = Math.max(0, visibleBottom - visibleTop);
  return withinBounds || visibleHeight / rect.height >= 0.96;
}

function inspectSectionsFromDom(sectionRefs, latestScrollY, maxScroll, prevStage = 0) {
  if (typeof window === "undefined") {
    return { nextStage: 0, measured: false, rects: [] };
  }

  const vh = window.innerHeight || 800;
  const docHeight = Math.max(
    document.documentElement?.scrollHeight || 0,
    document.body?.scrollHeight || 0,
  );

  const rects = new Array(5);
  let measured = false;
  for (let i = 0; i < 5; i += 1) {
    const el = sectionRefs.get(i);
    const rect = el ? el.getBoundingClientRect() : null;
    rects[i] = rect;
    if (rect && rect.height > 0) measured = true;
  }

  if (!measured) {
    let nextStage = 0;
    if (latestScrollY >= 3200) nextStage = 4;
    else if (latestScrollY >= 2300) nextStage = 3;
    else if (latestScrollY >= 1450) nextStage = 2;
    else if (latestScrollY >= 620) nextStage = 1;
    return { nextStage, measured: false, rects };
  }

  if (latestScrollY <= 24) return { nextStage: 0, measured: true, rects };
  if (docHeight > vh && latestScrollY + vh >= docHeight - 24) {
    return { nextStage: 4, measured: true, rects };
  }

  const viewportCenter = vh / 2;
  let fullMatchStage = null;
  let fullMatchDist = Infinity;
  let maxVisibleStage = null;
  let maxVisibleHeight = 0;

  for (let i = 0; i < 5; i += 1) {
    const rect = rects[i];
    if (!rect || rect.height <= 0) continue;

    const visibleHeight = Math.max(
      0,
      Math.min(vh, rect.bottom) - Math.max(0, rect.top),
    );
    if (visibleHeight > maxVisibleHeight) {
      maxVisibleHeight = visibleHeight;
      maxVisibleStage = i;
    }

    if (isSectionFullyInView(rect, vh)) {
      const center = (rect.top + rect.bottom) / 2;
      const dist = Math.abs(center - viewportCenter);
      if (dist < fullMatchDist) {
        fullMatchDist = dist;
        fullMatchStage = i;
      }
    }
  }

  if (fullMatchStage !== null) {
    return { nextStage: fullMatchStage, measured: true, rects };
  }

  const prevRect = rects[prevStage];
  if (prevRect && prevRect.height > 0 && prevRect.bottom > 0 && prevRect.top < vh) {
    return { nextStage: prevStage, measured: true, rects };
  }

  if (latestScrollY >= maxScroll - 24) return { nextStage: 4, measured: true, rects };
  return { nextStage: maxVisibleStage ?? prevStage, measured: true, rects };
}

function resolveStepFromDom(sectionRefs, stepRefs) {
  if (typeof window === "undefined") return null;
  const vh = window.innerHeight || 800;

  const wfEl = sectionRefs.get(3);
  if (wfEl) {
    const wfRect = wfEl.getBoundingClientRect();
    const pinTravel = wfRect.height - vh;
    if (pinTravel >= 180) {
      const progress = clamp(-wfRect.top / pinTravel, 0, 1);
      if (progress < 0.34) return 0;
      if (progress < 0.72) return 1;
      return 2;
    }
  }

  const focalY = vh * 0.48;
  let bestStep = 0;
  let bestDist = Infinity;
  let hasMeasured = false;

  for (let i = 0; i < 3; i += 1) {
    const el = stepRefs.get(i);
    if (!el) continue;
    const rect = el.getBoundingClientRect();
    if (rect.height <= 0) continue;
    hasMeasured = true;
    const center = (rect.top + rect.bottom) / 2;
    const dist = Math.abs(center - focalY);
    if (dist < bestDist) {
      bestDist = dist;
      bestStep = i;
    }
  }

  return hasMeasured ? bestStep : null;
}

function computeWorkflowProgressFromDom(sectionRefs, stepRefs, fallbackStep = 0) {
  const fallback = clamp(fallbackStep / 2, 0, 1);
  if (typeof window === "undefined") return fallback;
  const vh = window.innerHeight || 800;

  const wfEl = sectionRefs.get(3);
  if (wfEl) {
    const wfRect = wfEl.getBoundingClientRect();
    const pinTravel = wfRect.height - vh;
    if (pinTravel >= 180) {
      return clamp(-wfRect.top / pinTravel, 0, 1);
    }
  }

  const r0 = stepRefs.get(0)?.getBoundingClientRect?.();
  const r2 = stepRefs.get(2)?.getBoundingClientRect?.();
  if (r0 && r2 && r0.height > 0 && r2.height > 0) {
    const topCenter = (r0.top + r0.bottom) / 2;
    const botCenter = (r2.top + r2.bottom) / 2;
    const span = Math.max(1, botCenter - topCenter);
    const focalY = vh * 0.48;
    return clamp((focalY - topCenter) / span, 0, 1);
  }

  return fallback;
}

export function ChoreographyProvider({ children }) {
  const prefersReducedMotion = useSafeReducedMotion();
  const documentVisible = useDocumentVisible();

  const sectionRefs = React.useRef(new Map());
  const nodeStageMapRef = React.useRef(new WeakMap());
  const observerRef = React.useRef(null);
  const stepRefs = React.useRef(new Map());
  const listenersRef = React.useRef(new Set());
  const manualStepLockUntilRef = React.useRef(0);
  const manualStageLockRef = React.useRef(null);

  const initialSnapshot = React.useRef({
    focusY: FALLBACK_STAGE_Y,
    maxScroll: FALLBACK_MAX_SCROLL,
  });

  const stateRef = React.useRef({
    snapshot: initialSnapshot.current,
    sectionRatios: computeSectionRatios(initialSnapshot.current),
    bootPhase:
      prefersReducedMotion ||
      (typeof window !== "undefined" &&
        (window.scrollY || 0) > SCROLL_SKIP_THRESHOLD_PX)
        ? "settled"
        : "booting",
    activeStage: 0,
    activeStep: 0,
    settledStages: prefersReducedMotion ? new Set([0, 1, 2, 3, 4]) : new Set(),
    visibleStages: new Set([0]),
    prefersReducedMotion,
    documentVisible,
  });

  const emitChange = React.useCallback(() => {
    listenersRef.current.forEach((listener) => listener());
  }, []);

  const updateState = React.useCallback(
    (updater) => {
      const prev = stateRef.current;
      const next = typeof updater === "function" ? updater(prev) : updater;
      if (!next || next === prev) return;
      stateRef.current = next;
      emitChange();
    },
    [emitChange],
  );

  // Sync reduced-motion and tab-visibility flags cleanly
  React.useEffect(() => {
    updateState((prev) => {
      const nextBoot = prefersReducedMotion ? "settled" : prev.bootPhase;
      const nextSettled = prefersReducedMotion
        ? prev.settledStages.size === 5
          ? prev.settledStages
          : new Set([0, 1, 2, 3, 4])
        : prev.settledStages;

      if (
        prev.prefersReducedMotion === prefersReducedMotion &&
        prev.documentVisible === documentVisible &&
        prev.bootPhase === nextBoot &&
        prev.settledStages === nextSettled
      ) {
        return prev;
      }

      return {
        ...prev,
        prefersReducedMotion,
        documentVisible,
        bootPhase: nextBoot,
        settledStages: nextSettled,
      };
    });
  }, [prefersReducedMotion, documentVisible, updateState]);

  const snapshotRef = React.useRef(stateRef.current.snapshot);
  snapshotRef.current = stateRef.current.snapshot;

  const { scrollY, scrollYProgress } = useScroll();
  const smoothedProgress = useSpring(scrollYProgress, {
    stiffness: 600,
    damping: 38,
    mass: 0.35,
    restDelta: 0.0005,
  });
  const workflowProgress = useMotionValue(0);

  const markStageSettled = React.useCallback(
    (stageIndex) => {
      updateState((prev) => {
        if (prev.settledStages.has(stageIndex)) return prev;
        const nextSettled = new Set(prev.settledStages);
        nextSettled.add(stageIndex);
        return { ...prev, settledStages: nextSettled };
      });
    },
    [updateState, workflowProgress],
  );

  const remeasure = React.useCallback(() => {
    const nextSnapshot = measureScrollLayout(sectionRefs.current);
    updateState((prev) => {
      if (snapshotsEqual(prev.snapshot, nextSnapshot)) return prev;
      return {
        ...prev,
        snapshot: nextSnapshot,
        sectionRatios: computeSectionRatios(nextSnapshot),
      };
    });
  }, [updateState]);

  // Single shared IntersectionObserver tracking strictly visible viewport sections
  React.useEffect(() => {
    if (typeof window === "undefined" || typeof IntersectionObserver === "undefined") {
      return undefined;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        updateState((prev) => {
          let changed = false;
          const nextVisible = new Set(prev.visibleStages);

          for (let i = 0; i < entries.length; i += 1) {
            const entry = entries[i];
            const stageIdx = nodeStageMapRef.current.get(entry.target);
            if (stageIdx === undefined) continue;

            // Ignore synthetic zero-height jsdom initial mock hits for below-the-fold sections
            const rect = entry.boundingClientRect ?? entry.target.getBoundingClientRect?.();
            if (!rect || rect.height === 0) continue;

            if (entry.isIntersecting) {
              if (!nextVisible.has(stageIdx)) {
                nextVisible.add(stageIdx);
                changed = true;
              }
            } else if (nextVisible.has(stageIdx)) {
              nextVisible.delete(stageIdx);
              changed = true;
            }
          }

          return changed ? { ...prev, visibleStages: nextVisible } : prev;
        });
      },
      { threshold: 0 },
    );

    observerRef.current = observer;
    sectionRefs.current.forEach((el) => observer.observe(el));

    return () => {
      observer.disconnect();
      observerRef.current = null;
    };
  }, [updateState]);

  const registerSection = React.useCallback(
    (index, node) => {
      const prevNode = sectionRefs.current.get(index);
      if (prevNode === node) return;

      if (prevNode) {
        observerRef.current?.unobserve(prevNode);
        sectionRefs.current.delete(index);
      }

      if (node) {
        sectionRefs.current.set(index, node);
        nodeStageMapRef.current.set(node, index);
        observerRef.current?.observe(node);
      }

      remeasure();
    },
    [remeasure],
  );

  const registerStepNode = React.useCallback((stepIndex, node) => {
    if (node) {
      stepRefs.current.set(stepIndex, node);
    } else {
      stepRefs.current.delete(stepIndex);
    }
  }, []);

  const skipBootIntro = React.useCallback(() => {
    updateState((prev) => {
      if (prev.bootPhase === "settled" && prev.settledStages.has(0)) return prev;
      const nextSettled = prev.settledStages.has(0)
        ? prev.settledStages
        : new Set(prev.settledStages).add(0);
      return { ...prev, bootPhase: "settled", settledStages: nextSettled };
    });
  }, [updateState]);

  const setBootPhase = React.useCallback(
    (updater) => {
      updateState((prev) => {
        const nextBoot =
          typeof updater === "function" ? updater(prev.bootPhase) : updater;
        if (nextBoot === prev.bootPhase) return prev;
        const nextSettled =
          nextBoot === "settled" && !prev.settledStages.has(0)
            ? new Set(prev.settledStages).add(0)
            : prev.settledStages;
        return { ...prev, bootPhase: nextBoot, settledStages: nextSettled };
      });
    },
    [updateState, workflowProgress],
  );

  const setActiveStep = React.useCallback(
    (stepIndex) => {
      updateState((prev) =>
        prev.activeStep === stepIndex ? prev : { ...prev, activeStep: stepIndex },
      );
    },
    [updateState, workflowProgress],
  );

  // Settle stages 1..4 strictly once emblem glide finishes
  const bootPhaseNow = stateRef.current.bootPhase;
  React.useLayoutEffect(() => {
    remeasure();
  }, [remeasure, bootPhaseNow]);

  React.useEffect(() => {
    const syncSettleTimer = () => {
      const curr = stateRef.current;
      if (curr.prefersReducedMotion || curr.activeStage === 0) return null;
      if (curr.settledStages.has(curr.activeStage)) return null;
      const targetStage = curr.activeStage;
      const timeoutMs = STAGE_SETTLE_TIMEOUT_MS[targetStage] ?? 280;
      return setTimeout(() => {
        markStageSettled(targetStage);
      }, timeoutMs);
    };

    let timer = syncSettleTimer();
    let lastStage = stateRef.current.activeStage;
    let lastSettled = stateRef.current.settledStages;
    let lastBoot = stateRef.current.bootPhase;

    const unsubscribe = () => {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
    };

    const listener = () => {
      const curr = stateRef.current;
      if (curr.bootPhase !== lastBoot) {
        lastBoot = curr.bootPhase;
        remeasure();
      }
      if (
        curr.activeStage !== lastStage ||
        curr.settledStages !== lastSettled
      ) {
        lastStage = curr.activeStage;
        lastSettled = curr.settledStages;
        unsubscribe();
        timer = syncSettleTimer();
      }
    };

    listenersRef.current.add(listener);
    return () => {
      listenersRef.current.delete(listener);
      unsubscribe();
    };
  }, [markStageSettled, remeasure]);

  React.useEffect(() => {
    if (typeof window === "undefined") return undefined;

    remeasure();
    const ro =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => remeasure())
        : null;
    if (ro && document.body) {
      ro.observe(document.body);
    }

    const onResize = () => remeasure();
    window.addEventListener("resize", onResize, { passive: true });
    document.fonts?.ready?.then(() => remeasure()).catch(() => {});

    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", onResize);
    };
  }, [remeasure]);

  const syncScrollTriggers = React.useCallback(
    (latestY) => {
      const curr = stateRef.current;
      const nextBootPhase =
        latestY > SCROLL_SKIP_THRESHOLD_PX ? "settled" : curr.bootPhase;

      const stageLock = manualStageLockRef.current;
      const { nextStage: resolvedStage, measured, rects } =
        inspectSectionsFromDom(
          sectionRefs.current,
          latestY,
          curr.snapshot.maxScroll,
          curr.activeStage,
        );

      let nextStage;
      if (
        stageLock &&
        Date.now() < stageLock.until &&
        Math.abs(latestY - stageLock.targetY) > 24
      ) {
        nextStage = stageLock.stage;
      } else {
        manualStageLockRef.current = null;
        nextStage = resolvedStage;
      }

      let nextSettled = curr.settledStages;
      if (nextBootPhase === "settled" && !nextSettled.has(0)) {
        nextSettled = new Set(nextSettled);
        nextSettled.add(0);
      }

      if (!curr.prefersReducedMotion && nextSettled.size > 0) {
        for (const stageIdx of nextSettled) {
          if (stageIdx === nextStage || stageIdx === 0) continue;
          const el = sectionRefs.current.get(stageIdx);
          const leftView = measured ? isElementOutOfViewport(el) : true;
          if (leftView) {
            if (nextSettled === curr.settledStages) {
              nextSettled = new Set(curr.settledStages);
            }
            nextSettled.delete(stageIdx);
          }
        }
      }

      const vh = typeof window !== "undefined" ? window.innerHeight || 800 : 800;
      let nextVisible = new Set();
      if (measured) {
        for (let i = 0; i < 5; i += 1) {
          const r = rects[i];
          if (r && r.height > 0 && r.bottom > 0 && r.top < vh) {
            nextVisible.add(i);
          }
        }
        if (nextVisible.size === 0) nextVisible.add(nextStage);
      } else {
        nextVisible.add(nextStage);
      }

      let nextStep = curr.activeStep;
      const stepLockExpired = Date.now() > manualStepLockUntilRef.current;
      if (nextStage === 3 && stepLockExpired) {
        const domStep = resolveStepFromDom(sectionRefs.current, stepRefs.current);
        if (domStep !== null) {
          nextStep = domStep;
        }
      }

      if (stepLockExpired || nextStage === 3) {
        workflowProgress.set(
          computeWorkflowProgressFromDom(
            sectionRefs.current,
            stepRefs.current,
            nextStep,
          ),
        );
      }

      updateState((prev) => {
        const visibleSame = setsEqual(prev.visibleStages, nextVisible);
        const settledSame = setsEqual(prev.settledStages, nextSettled);
        if (
          prev.bootPhase === nextBootPhase &&
          prev.activeStage === nextStage &&
          prev.activeStep === nextStep &&
          settledSame &&
          visibleSame
        ) {
          return prev;
        }
        return {
          ...prev,
          bootPhase: nextBootPhase,
          activeStage: nextStage,
          activeStep: nextStep,
          settledStages: settledSame ? prev.settledStages : nextSettled,
          visibleStages: visibleSame ? prev.visibleStages : nextVisible,
        };
      });
    },
    [updateState, workflowProgress],
  );

  // Single native passive scroll listener updating stage/step/visibility state cleanly
  React.useEffect(() => {
    if (typeof window === "undefined") return undefined;

    const handleScroll = () => {
      syncScrollTriggers(window.scrollY || window.pageYOffset || 0);
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, [syncScrollTriggers]);

  const scrollToStage = React.useCallback(
    (stageIndex) => {
      if (typeof window === "undefined") return;
      const clamped = clamp(stageIndex, 0, STAGE_IDS.length - 1);
      const curr = stateRef.current;

      const targetY =
        clamped === 0
          ? 0
          : clamped === 4
            ? curr.snapshot.maxScroll
            : curr.snapshot.focusY[clamped] ?? FALLBACK_STAGE_Y[clamped];

      manualStageLockRef.current = {
        stage: clamped,
        targetY,
        until: Date.now() + 750,
      };

      updateState((prev) => {
        const nextSettled = prev.settledStages.has(0)
          ? prev.settledStages
          : new Set(prev.settledStages).add(0);
        const nextVisible = new Set(prev.visibleStages).add(clamped);
        return {
          ...prev,
          bootPhase: "settled",
          activeStage: clamped,
          settledStages: nextSettled,
          visibleStages: nextVisible,
        };
      });

      window.scrollTo({
        top: targetY,
        behavior: curr.prefersReducedMotion ? "auto" : "smooth",
      });

      const sectionEl = sectionRefs.current.get(clamped);
      if (sectionEl && curr.snapshot.focusY[clamped] === FALLBACK_STAGE_Y[clamped]) {
        sectionEl.scrollIntoView?.({
          behavior: curr.prefersReducedMotion ? "auto" : "smooth",
          block: "start",
        });
      }
    },
    [updateState, workflowProgress],
  );

  const scrollToStep = React.useCallback(
    (stepIndex) => {
      if (typeof window === "undefined") return;
      const clamped = clamp(stepIndex, 0, 2);
      manualStepLockUntilRef.current = Date.now() + 750;
      workflowProgress.set(clamped / 2);
      const curr = stateRef.current;

      updateState((prev) => {
        const nextSettled = prev.settledStages.has(0)
          ? prev.settledStages
          : new Set(prev.settledStages).add(0);
        const nextVisible = new Set(prev.visibleStages).add(3);
        return {
          ...prev,
          bootPhase: "settled",
          activeStage: 3,
          activeStep: clamped,
          settledStages: nextSettled,
          visibleStages: nextVisible,
        };
      });

      const vh = window.innerHeight || 800;
      const currentY = window.scrollY || window.pageYOffset || 0;
      const wfEl = sectionRefs.current.get(3);
      if (wfEl) {
        const wfRect = wfEl.getBoundingClientRect();
        const pinTravel = wfRect.height - vh;
        if (pinTravel >= 180) {
          const wfDocTop = wfRect.top + currentY;
          const stepRatios = [0, 0.5, 1];
          const desiredY = Math.max(
            0,
            Math.round(wfDocTop + pinTravel * (stepRatios[clamped] ?? 0)),
          );
          window.scrollTo({
            top: desiredY,
            behavior: curr.prefersReducedMotion ? "auto" : "smooth",
          });
          return;
        }
      }

      const stepEl = stepRefs.current.get(clamped);
      if (stepEl) {
        const rect = stepEl.getBoundingClientRect();
        if (rect.height > 0) {
          const desiredY = Math.max(
            0,
            Math.round(rect.top + currentY - vh * 0.42 + rect.height / 2),
          );
          window.scrollTo({
            top: desiredY,
            behavior: curr.prefersReducedMotion ? "auto" : "smooth",
          });
          return;
        }
      }

      const targetY = curr.snapshot.focusY[3] ?? FALLBACK_STAGE_Y[3];
      window.scrollTo({
        top: targetY + clamped * 120,
        behavior: curr.prefersReducedMotion ? "auto" : "smooth",
      });
    },
    [updateState, workflowProgress],
  );

  const subscribe = React.useCallback((listener) => {
    listenersRef.current.add(listener);
    return () => listenersRef.current.delete(listener);
  }, []);

  const getSnapshot = React.useCallback(() => stateRef.current, []);

  const store = React.useMemo(
    () => ({
      stagesMeta: STAGE_IDS,
      snapshotRef,
      scrollY,
      scrollYProgress,
      smoothedProgress,
      workflowProgress,
      setBootPhase,
      skipBootIntro,
      setActiveStep,
      markStageSettled,
      registerSection,
      registerStepNode,
      scrollToStage,
      scrollToStep,
      subscribe,
      getSnapshot,
    }),
    [
      scrollY,
      scrollYProgress,
      smoothedProgress,
      workflowProgress,
      setBootPhase,
      skipBootIntro,
      setActiveStep,
      markStageSettled,
      registerSection,
      registerStepNode,
      scrollToStage,
      scrollToStep,
      subscribe,
      getSnapshot,
    ],
  );

  return (
    <ChoreographyStoreContext.Provider value={store}>
      {children}
    </ChoreographyStoreContext.Provider>
  );
}

export function useChoreographyActions() {
  const store = React.useContext(ChoreographyStoreContext);
  if (!store) {
    throw new Error(
      "useChoreographyActions must be used inside <ChoreographyProvider />",
    );
  }
  return store;
}

/**
 * Subscribes only to the selected derived slice from choreography state so
 * sections never re-render when unrelated stages or scroll percentages change.
 */
export function useChoreoSelector(selector, equalityFn = Object.is) {
  const store = useChoreographyActions();
  const cachedRef = React.useRef({ initialized: false, value: undefined });

  const getSelectedSnapshot = React.useCallback(() => {
    const next = selector(store.getSnapshot());
    if (
      cachedRef.current.initialized &&
      equalityFn(cachedRef.current.value, next)
    ) {
      return cachedRef.current.value;
    }
    cachedRef.current = { initialized: true, value: next };
    return next;
  }, [store, selector, equalityFn]);

  return React.useSyncExternalStore(
    store.subscribe,
    getSelectedSnapshot,
    getSelectedSnapshot,
  );
}

function shallowEqualSlice(a, b) {
  if (a === b) return true;
  if (!a || !b) return false;
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  for (let i = 0; i < keysA.length; i += 1) {
    const k = keysA[i];
    if (!Object.is(a[k], b[k])) return false;
  }
  return true;
}

/**
 * Returns section registration callback plus per-stage settled/visible state,
 * triggering re-renders ONLY when this stage's own flags change.
 */
export function useStageSection(stageIndex) {
  const { registerSection } = useChoreographyActions();

  const sectionRef = React.useCallback(
    (node) => {
      registerSection(stageIndex, node);
    },
    [registerSection, stageIndex],
  );

  const slice = useChoreoSelector(
    React.useCallback(
      (s) => ({
        settled: s.prefersReducedMotion || s.settledStages.has(stageIndex),
        isVisible: s.visibleStages.has(stageIndex) && s.documentVisible,
        isActiveStage: s.activeStage === stageIndex,
        prefersReducedMotion: s.prefersReducedMotion,
      }),
      [stageIndex],
    ),
    shallowEqualSlice,
  );

  return { sectionRef, ...slice };
}

/**
 * In-flow anchor slot mounting the shared `layoutId="antigravity-emblem"` when
 * active, notifying `markStageSettled(stage)` once layout/entrance completes.
 */
export const ChoreoAnchor = React.memo(function ChoreoAnchor({
  as: Component = "div",
  stage,
  stepIndex = null,
  size = 112,
  showShadow = false,
  className,
  children,
}) {
  const { markStageSettled } = useChoreographyActions();

  const state = useChoreoSelector(
    React.useCallback(
      (s) => ({
        isHere:
          s.activeStage === stage && (stage !== 3 || s.activeStep === stepIndex),
        bootPhase: stage === 0 ? s.bootPhase : "settled",
        prefersReducedMotion: s.prefersReducedMotion,
        stageSettled: s.prefersReducedMotion || s.settledStages.has(stage),
        stageVisible: s.visibleStages.has(stage) && s.documentVisible,
      }),
      [stage, stepIndex],
    ),
    shallowEqualSlice,
  );

  const { isHere, bootPhase, prefersReducedMotion, stageSettled, stageVisible } =
    state;

  const testId =
    stepIndex !== null
      ? `choreo-anchor-${stage}-step-${stepIndex}`
      : `choreo-anchor-${stage}`;

  const entrance = getStageEntrance(stage, bootPhase, prefersReducedMotion);
  const shouldFloat =
    (stage === 0 || stage === 4) && !prefersReducedMotion && stageVisible;
  const shouldPulseShadow =
    shouldFloat && (stage !== 4 || stageSettled);

  const handleLayoutComplete = React.useCallback(() => {
    if (stage === 3) {
      markStageSettled(stage);
    }
  }, [markStageSettled, stage]);

  const handleEntranceComplete = React.useCallback(() => {
    if (stage >= 1) {
      markStageSettled(stage);
    }
  }, [markStageSettled, stage]);

  const anchorStyle = React.useMemo(() => ({ width: size, height: size }), [size]);

  return (
    <Component
      data-testid={testId}
      data-choreo-anchor={String(stage)}
      style={anchorStyle}
      className={cn(
        "relative flex items-center justify-center shrink-0 select-none",
        className,
      )}
    >
      {children}

      {isHere && (
        <m.div
          layoutId={prefersReducedMotion ? undefined : "antigravity-emblem"}
          data-testid="choreographed-emblem"
          data-active-stage={String(stage)}
          data-active-step={stepIndex !== null ? String(stepIndex) : undefined}
          transition={
            prefersReducedMotion ? ZERO_DURATION : EMBLEM_GLIDE_SPRING
          }
          onLayoutAnimationComplete={handleLayoutComplete}
          style={anchorStyle}
          className="relative z-20 flex items-center justify-center pointer-events-none"
        >
          <m.div
            key={`emblem-stage-${stage}`}
            initial={entrance.initial}
            animate={entrance.animate}
            transition={entrance.transition}
            onAnimationComplete={handleEntranceComplete}
            style={EMBLEM_PERSPECTIVE_STYLE}
            className="relative w-full h-full flex items-center justify-center"
          >
            <m.div
              animate={shouldFloat ? FLOAT_ANIMATE : FLOAT_REST}
              transition={
                shouldFloat ? FLOAT_TRANSITION : FLOAT_RESET_TRANSITION
              }
              className="relative w-full h-full flex items-center justify-center"
            >
              {/* Interactive transparent icon surface with size-adapted gas burst */}
              <AntigravityIconBurst size={size} className="w-full h-full">
                <img
                  src="/icon-512x512.png"
                  alt="Antigravity Toolbox emblem"
                  className="relative z-10 w-full h-full object-contain drop-shadow-xs select-none pointer-events-none"
                  draggable={false}
                />
              </AntigravityIconBurst>

              {showShadow && (
                <m.div
                  aria-hidden="true"
                  initial={
                    stage === 4 && !prefersReducedMotion
                      ? SHADOW_INITIAL
                      : false
                  }
                  animate={
                    stage === 4 && !stageSettled
                      ? SHADOW_HIDDEN
                      : prefersReducedMotion
                        ? SHADOW_REDUCED
                        : shouldPulseShadow
                          ? SHADOW_PULSE_ANIMATE
                          : SHADOW_PAUSED
                  }
                  transition={
                    prefersReducedMotion || !shouldPulseShadow
                      ? ZERO_DURATION
                      : SHADOW_PULSE_TRANSITION
                  }
                  className="absolute -bottom-7 left-1/2 -translate-x-1/2 w-24 h-3 rounded-full bg-blue-950/20 blur-[4px] pointer-events-none"
                />
              )}
            </m.div>
          </m.div>
        </m.div>
      )}
    </Component>
  );
});
