# Showcase Animation, Compositor & Efficiency Research Audit

> **Scope:** Primary-source performance audit of `/showcase/src` against installed `framer-motion@12.43.0` APIs and Motion React / CSS compositor best practices.  
> **Goal:** Eliminate off-screen continuous animations, stop scroll-driven React re-render storms, improve GPU compositor efficiency, and consolidate duplicated animation/UI code with **zero visual changes**.

---

## 1. Primary-Source Benchmarks & Constraints

### 1.1 Motion Best Practices (`/home/jimfleax/.gemini/skills/motion/best-practices/`)
- **`index.md`**:
  - Prefer hardware-accelerated transforms (`transform`, `x`, `y`, `scale`, `rotate`), `opacity`, `clipPath`, and `filter` (`L20`).
  - Inside per-frame callbacks (`useTransform`, pointer handlers, rAF, `onUpdate`), avoid object allocation and prefer `for` loops over `forEach`/`map` (`L24–28`).
  - Hardware-accelerated Motion animations de-optimize to the main thread on SVG elements, `layout` projections, `onUpdate`, or streaming `MotionValue`s (`L64`).
  - Do **not** add static `will-change` to elements animated by CSS `@keyframes` or hardware-accelerated Motion animations (browsers promote them automatically); excessive permanent `will-change` wastes GPU layer memory (`L68–70`).
- **`react.md`**:
  - Put **one** `<MotionConfig reducedMotion="user">` at the app root (`L44–52`)—nested duplicates add redundant context layers.
  - Never pass deprecated callback form `useTransform(value, (latest) => ...)` (`L36`).
- **`css-or-motion.md`**:
  - Use CSS `@keyframes` for non-interruptible infinite ambient loops (`L11`), and pause/disable them when off-screen or when `prefers-reduced-motion: reduce` applies.

### 1.2 Installed `framer-motion@12.43.0` (`showcase/node_modules/framer-motion/`)
- `package.json` (`L117–133`): full `motion` component runtime (~`34.9 kB`) vs `m` (~`6 kB`) + `<LazyMotion features={domMax}>` (~`29.8 kB`, required for `layoutId="antigravity-emblem"`, `layoutId="workflowViewToggle"`, and `RotatingText`).
- `useReducedMotion` (`dist/es/utils/reduced-motion/use-reduced-motion.mjs:32–45`): initializes module-cached `prefersReducedMotion.current` once without subscribing to live changes, which is why the showcase combines `useReducedMotion()` with `window.matchMedia("(prefers-reduced-motion: reduce)")` in tests.

---

## 2. Continuous / Infinite Animations Inventory (Off-Screen Waste)

### 2.1 Framer Motion `repeat: Infinity` Loops
| Component | File & Lines | Animation | Current Off-Screen Behavior |
| --- | --- | --- | --- |
| Scroll cue chevron | `HeroSection.jsx:275–281` | `y: [0, 5, 0]` (`1.8s`) | **Always running**, even on Stage 1–4 |
| Choreographed emblem float | `choreography-stage.jsx:752–770` | `y: [-6, 6, -6], scale: [1, 1.02, 1]` (`3.6s`) | Runs whenever Stage `0` or `4` active (even if scrolled out of full visibility or tab hidden) |
| Emblem floor shadow | `choreography-stage.jsx:780–805` | `scale/opacity` + `blur-[4px]` (`3.6s`) | Runs on Stage `0` or `4` regardless of document/viewport visibility |
| Frosted ambient orbs (×3) | `ambient-backdrop.jsx:19–64` | `x/y/scale/opacity` on `blur-[110px]` / `blur-[100px]` (`8–11s`) | **Always running** across entire page even when `#top` is offscreen |
| Architecture radial beams (×4) | `scroll-connecting-beams.jsx:123–151` | SVG `<motion.linearGradient>` `x1/x2` (`2.8s`) | Stops only if `settledStages` clears; still attaches `repeat: Infinity` transition |
| Sync flow beams (×2) | `animated-beam.jsx:99–121` via `CapabilitiesBento.jsx:97–147` | SVG `<motion.linearGradient>` `x1/x2` (`3.2s`) | **Always running from initial mount** (`y = 0`) even when `#features` is 2 viewports below |
| Footer heartbeat | `DownloadCtaSection.jsx:347–369` | `scale: [1, 1.24, 1, 1.18, 1]` (`1.4s`) | **Always running from initial mount** even when `#download` is 4+ viewports below |
| Caret blink | `typewriter-effect.jsx:185–202` | `opacity: [1, 0.15, 1]` (`0.95s`) | Unused in app bundle (`ReducedMotion.test.jsx` only) |

### 2.2 CSS `infinite` Animations & JS Interval Timers
- **`.animate-aurora-drift`** (`index.css:90–103`, `28s`): **6 simultaneous blurred instances** (`HeroTopAurora` + 5× `AuroraBackground`). All 6 run unconditionally regardless of scroll position.
- **`.animate-shiny-text`** (`index.css:88, 129–139`, `6s`): animates non-composited `background-position` infinitely in `HeroSection.jsx:187`; never pauses offscreen.
- **`.animate-border-beam`** (`index.css:89, 141–145`, `9s`): animates CSS `offset-distance` infinitely in `CapabilitiesBento.jsx:160`; never pauses offscreen.
- **`RotatingText` interval timer** (`rotating-text.jsx:253–257`, `2000ms`): triggers React state + `AnimatePresence` + `ResizeObserver` + `animateValue(width)` spring cycle every 2 seconds unconditionally, even when Hero is offscreen or `reduceMotion` is true.

---

## 3. React Re-Render & Scroll Pipeline Findings

1. **`scrollPercent` root context churn (`choreography-stage.jsx:265, 430–433, 566–615`):**
   - `ChoreographyProvider` holds `scrollPercent` (`0..100`) inside the single context `value`. Every 1% change in scroll position re-renders **every** section (`HeroSection`, `ArchitectureHubSection`, `CapabilitiesBento`, `WorkflowCliSection`, `DownloadCtaSection`) and all 7 `ChoreoAnchor` slots, even though **only `MagneticMetroRail` reads `scrollPercent`**.
2. **Triple scroll event execution (`choreography-stage.jsx:440–459`, `magnetic-metro-rail.jsx:168–183`):**
   - Both components bind `window.addEventListener("scroll", ...)` **and** `useMotionValueEvent(scrollY, "change", ...)`, while `ChoreographyProvider` runs `syncScrollTriggers` synchronously **and** schedules a redundant `requestAnimationFrame` copy per scroll event.
3. **Unmemoized tree & unstable inline props:**
   - Zero components use `React.memo`. Inline `ref={(node) => registerStepNode(idx, node)}` (`elastic-step-slider.jsx:146`), inline `onHoverChange` lambdas (`ArchitectureHubSection.jsx:210`), and inline animation/style object literals break child prop equality.
4. **Unchanged visual compositor waste:**
   - `AmbientBackdrop` applies a full-bleed `backdrop-blur-[50px]` scrim (`ambient-backdrop.jsx:10–11, 66`) directly on top of empty canvas `#f5f8fe` + orbs already blurred `110px`.
   - `MagneticMetroRail` (`L282, 374–377`) positions the scroll percentage bubble with animated CSS `top` percentage rather than composited GPU transform when feasible, and redundant permanent `will-change-transform` classes exist on `HeroSection.jsx:164`, `CapabilitiesBento.jsx:261`, `choreography-stage.jsx:750`, and `aurora-background.jsx:42, 73`.

---

## 4. DRY Consolidation Opportunities & Dead Exports

- **Duplicated reduced-motion logic (`4` places):** `choreography-stage.jsx:235–240`, `rotating-text.jsx:157–162`, `number-ticker.jsx:16–21`, `typewriter-effect.jsx:18–23`.
- **Nested `<MotionConfig>` (`2` places):** `App.jsx:13` + `rotating-text.jsx:370`.
- **Duplicated clipboard copy state/UI (`2` places, missing unmount timer cleanup):** `terminal.jsx:15–26, 48–66` & `modern-code-block.jsx:18, 32–40, 57–73`.
- **Duplicated section registration & header entrance motion (`5` & `4` places):** `sectionRef` callback in all 5 sections; header `<motion.div>` entrance in Sections 2–5.
- **Duplicated spotlight radial gradient handlers:** `tilted-card.jsx:62–96` & `spotlight-card.jsx:35–49`.
- **Duplicated `ResizeObserver` + `window.resize` SVG geometry hook:** `scroll-connecting-beams.jsx:28–105` & `animated-beam.jsx:28–67`.
- **Duplicated helpers/config:** `cn` (`rotating-text.jsx:22`), `clamp` (`choreography-stage.jsx:40` & `magnetic-metro-rail.jsx:65`), `STAGE_VISUALS` identical strings (`magnetic-metro-rail.jsx:22–63`).
- **Unused modules in `src/components/ui/`:** `marquee.jsx`, `tracing-beam.jsx`, `animated-list.jsx`, `badge.jsx`, `card.jsx`, plus unused exports `SplitText` (`text-effects.jsx:8`) and `BentoGrid` (`bento-grid.jsx:8`). (`typewriter-effect.jsx` is kept because `ReducedMotion.test.jsx` imports `TypewriterEffectSmooth`.)
