import * as React from "react";
import { m } from "framer-motion";
import {
  ArrowLeft,
  Calendar,
  FileText,
  Github,
  Heart,
  Mail,
  Scale,
  ShieldCheck,
} from "lucide-react";
import { DotGrid } from "../ui/dot-grid.jsx";
import { AuroraBackground, HeroTopAurora } from "../ui/aurora-background.jsx";
import { AntigravityIconBurst } from "../ui/antigravity-icon-burst.jsx";
import { Badge } from "../ui/badge.jsx";
import { Button } from "../ui/button.jsx";
import { SpotlightCard } from "../ui/spotlight-card.jsx";
import { LEGAL_META } from "../../data/legalContent.js";
import { ROUTES, ShowcaseLink } from "../../lib/router.jsx";
import { cn } from "../../lib/utils.js";
import {
  EASE_OUT_EXPO,
  ZERO_DURATION,
  useSafeReducedMotion,
} from "../../lib/motion.js";

const HERO_INITIAL = { opacity: 0, y: 12 };
const HERO_ANIMATE = { opacity: 1, y: 0 };
const HERO_TRANSITION = { duration: 0.28, ease: EASE_OUT_EXPO };

const CALLOUT_STYLES = {
  blue: "bg-accent-blue-surface/80 border-accent-blue-border text-text-main",
  amber: "bg-presence-warning-surface/85 border-presence-warning-border text-text-main",
};

const CALLOUT_TITLE_STYLES = {
  blue: "text-accent-blue",
  amber: "text-presence-warning",
};

export const LegalPageLayout = React.memo(function LegalPageLayout({
  activeRoute,
  badgeLabel,
  title,
  subtitle,
  atAGlance,
  beforeSections = null,
  sections,
  testId,
}) {
  const prefersReducedMotion = useSafeReducedMotion();
  const isPrivacy = activeRoute === ROUTES.PRIVACY;
  const HeaderIcon = isPrivacy ? ShieldCheck : Scale;

  return (
    <div
      data-testid={testId}
      className="min-h-screen bg-canvas text-text-main font-sans relative"
    >
      <DotGrid>
        {/* Sticky glassmorphic top bar matching showcase visual tokens */}
        <header className="sticky top-0 z-40 glass-panel border-x-0 border-t-0">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <ShowcaseLink
                to={ROUTES.HOME}
                className="inline-flex items-center gap-2.5 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-blue rounded-lg px-1 py-0.5"
              >
                <AntigravityIconBurst size={28} className="h-7 w-7 shrink-0">
                  <img
                    src="/antigravity-icon.png"
                    alt="Antigravity Toolbox"
                    className="h-7 w-7 rounded-lg border border-border-subtle/80 bg-white p-0.5 object-contain shrink-0"
                  />
                </AntigravityIconBurst>
                <span className="text-sm sm:text-base font-bold tracking-tight truncate">
                  <span className="text-text-main">Antigravity</span>{" "}
                  <span className="text-accent-blue">Toolbox</span>
                </span>
              </ShowcaseLink>
            </div>

            <nav
              aria-label="Legal documents"
              className="hidden sm:inline-flex items-center gap-1 rounded-xl bg-canvas/90 p-1 border border-border-subtle/85"
            >
              <ShowcaseLink
                to={ROUTES.PRIVACY}
                aria-current={isPrivacy ? "page" : undefined}
                className={cn(
                  "px-3 py-1.5 rounded-lg text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-blue",
                  isPrivacy
                    ? "bg-white text-accent-blue shadow-2xs border border-accent-blue-border/70"
                    : "text-text-muted hover:text-text-main border border-transparent",
                )}
              >
                Privacy Policy
              </ShowcaseLink>
              <ShowcaseLink
                to={ROUTES.TERMS}
                aria-current={!isPrivacy ? "page" : undefined}
                className={cn(
                  "px-3 py-1.5 rounded-lg text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-blue",
                  !isPrivacy
                    ? "bg-white text-accent-blue shadow-2xs border border-accent-blue-border/70"
                    : "text-text-muted hover:text-text-main border border-transparent",
                )}
              >
                Terms &amp; Conditions
              </ShowcaseLink>
            </nav>

            <div className="flex items-center gap-2 shrink-0">
              <Button
                asChild
                variant="outline"
                size="sm"
                className="rounded-lg bg-white/85"
              >
                <ShowcaseLink to={ROUTES.HOME} data-testid="back-to-showcase">
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Showcase</span>
                </ShowcaseLink>
              </Button>
              <Button
                asChild
                variant="ghost"
                size="icon"
                className="rounded-lg hidden md:inline-flex"
              >
                <a
                  href={LEGAL_META.repoUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="View source on GitHub"
                >
                  <Github className="h-4 w-4" />
                </a>
              </Button>
            </div>
          </div>
        </header>

        <main className="relative">
          <HeroTopAurora active={!prefersReducedMotion} />

          {/* Document Hero */}
          <section className="relative px-4 sm:px-6 pt-12 sm:pt-16 pb-10 overflow-hidden">
            <AuroraBackground
              variant="subtle"
              active={!prefersReducedMotion}
              className="z-0"
            />

            <m.div
              initial={prefersReducedMotion ? false : HERO_INITIAL}
              animate={HERO_ANIMATE}
              transition={
                prefersReducedMotion ? ZERO_DURATION : HERO_TRANSITION
              }
              className="max-w-6xl mx-auto relative z-10 space-y-8"
            >
              <div className="max-w-3xl space-y-4">
                <div className="flex flex-wrap items-center gap-2.5">
                  <Badge variant="default" className="gap-1.5">
                    <HeaderIcon className="h-3.5 w-3.5" />
                    <span>{badgeLabel}</span>
                  </Badge>
                  <span className="inline-flex items-center gap-1.5 text-xs font-mono text-text-muted bg-white/80 border border-border-subtle/90 rounded-full px-2.5 py-0.5">
                    <Calendar className="h-3 w-3 text-accent-blue" />
                    <span>Updated {LEGAL_META.lastUpdated}</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-xs font-mono text-text-muted bg-white/80 border border-border-subtle/90 rounded-full px-2.5 py-0.5">
                    <FileText className="h-3 w-3 text-accent-purple" />
                    <span>v{LEGAL_META.version}</span>
                  </span>
                </div>

                <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-text-main leading-[1.12]">
                  {title}
                </h1>
                <p className="text-sm sm:text-base text-text-muted leading-relaxed max-w-2xl">
                  {subtitle}
                </p>

                {/* Mobile quick route switcher */}
                <div className="sm:hidden inline-flex items-center gap-1 rounded-xl bg-white/85 p-1 border border-border-subtle/85">
                  <ShowcaseLink
                    to={ROUTES.PRIVACY}
                    className={cn(
                      "px-3 py-1.5 rounded-lg text-xs font-semibold transition-all",
                      isPrivacy
                        ? "bg-accent-blue text-white"
                        : "text-text-muted hover:text-text-main",
                    )}
                  >
                    Privacy Policy
                  </ShowcaseLink>
                  <ShowcaseLink
                    to={ROUTES.TERMS}
                    className={cn(
                      "px-3 py-1.5 rounded-lg text-xs font-semibold transition-all",
                      !isPrivacy
                        ? "bg-accent-blue text-white"
                        : "text-text-muted hover:text-text-main",
                    )}
                  >
                    Terms &amp; Conditions
                  </ShowcaseLink>
                </div>
              </div>

              {/* Concrete-First Summary Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                {atAGlance.map((item) => (
                  <SpotlightCard
                    key={item.label}
                    accent={item.accent}
                    className="p-4"
                  >
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                      {item.label}
                    </div>
                    <div className="mt-1.5 text-lg font-bold font-mono tracking-tight text-text-main">
                      {item.value}
                    </div>
                    <p className="mt-1.5 text-xs text-text-muted leading-relaxed">
                      {item.detail}
                    </p>
                  </SpotlightCard>
                ))}
              </div>
            </m.div>
          </section>

          {/* Main Content: Sticky TOC + Structured Sections */}
          <section className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 pb-20">
            <div className="grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-8 items-start">
              <aside className="lg:sticky lg:top-24 space-y-4">
                <nav
                  aria-label="Document sections"
                  className="rounded-2xl border border-border-subtle/90 bg-white/85 backdrop-blur-md p-4 shadow-2xs"
                >
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-text-muted mb-3 px-2">
                    On this page
                  </div>
                  <ol className="space-y-1 text-xs">
                    {sections.map((section) => (
                      <li key={section.id}>
                        <a
                          href={`#${section.id}`}
                          className="flex items-start gap-2 rounded-lg px-2 py-1.5 text-text-muted hover:text-accent-blue hover:bg-accent-blue-surface/55 transition-colors"
                        >
                          <span className="font-mono text-[11px] text-accent-blue/85 shrink-0 mt-0.5">
                            {section.number.padStart(2, "0")}
                          </span>
                          <span className="leading-snug">{section.title}</span>
                        </a>
                      </li>
                    ))}
                  </ol>
                </nav>

                <div className="hidden lg:block rounded-2xl border border-border-subtle/90 bg-white/80 backdrop-blur-md p-4 text-xs space-y-2.5">
                  <div className="font-semibold text-text-main">
                    Questions or Verification?
                  </div>
                  <p className="text-text-muted leading-relaxed">
                    Inspect the open-source codebase or contact the maintainer
                    directly.
                  </p>
                  <div className="flex flex-col gap-1.5 pt-1">
                    <a
                      href={`mailto:${LEGAL_META.contactEmail}`}
                      className="inline-flex items-center gap-1.5 text-accent-blue hover:underline font-mono text-[11px] break-all"
                    >
                      <Mail className="h-3.5 w-3.5 shrink-0" />
                      <span>{LEGAL_META.contactEmail}</span>
                    </a>
                    <a
                      href={LEGAL_META.repoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-text-muted hover:text-accent-blue transition-colors"
                    >
                      <Github className="h-3.5 w-3.5 shrink-0" />
                      <span>GitHub Repository</span>
                    </a>
                  </div>
                </div>
              </aside>

              <article className="space-y-5 min-w-0">
                {beforeSections}

                {sections.map((section) => (
                  <section
                    key={section.id}
                    id={section.id}
                    className="scroll-mt-24 rounded-2xl border border-border-subtle/90 bg-white/88 backdrop-blur-md p-5 sm:p-7 shadow-2xs space-y-4"
                  >
                    <div className="flex items-center gap-3">
                      <span className="inline-flex items-center justify-center h-7 min-w-7 px-2 rounded-lg bg-accent-blue-surface border border-accent-blue-border font-mono text-xs font-semibold text-accent-blue shrink-0">
                        {section.number.padStart(2, "0")}
                      </span>
                      <h2 className="text-lg sm:text-xl font-bold tracking-tight text-text-main">
                        {section.title}
                      </h2>
                    </div>

                    {section.callout && (
                      <div
                        className={cn(
                          "rounded-xl border p-4 space-y-1.5",
                          CALLOUT_STYLES[section.callout.tone] ||
                            CALLOUT_STYLES.blue,
                        )}
                      >
                        <div
                          className={cn(
                            "text-xs font-semibold uppercase tracking-wider",
                            CALLOUT_TITLE_STYLES[section.callout.tone] ||
                              CALLOUT_TITLE_STYLES.blue,
                          )}
                        >
                          {section.callout.title}
                        </div>
                        <p className="text-sm leading-relaxed font-medium text-text-main">
                          {section.callout.body}
                        </p>
                      </div>
                    )}

                    <div className="space-y-3 text-sm text-text-muted leading-relaxed">
                      {section.paragraphs?.map((paragraph, idx) => (
                        <p key={`${section.id}-p-${idx}`}>{paragraph}</p>
                      ))}
                    </div>

                    {section.bullets && section.bullets.length > 0 && (
                      <ul className="space-y-2 pt-1 text-sm text-text-muted leading-relaxed">
                        {section.bullets.map((bullet, idx) => (
                          <li
                            key={`${section.id}-b-${idx}`}
                            className="flex items-start gap-2.5"
                          >
                            <span
                              aria-hidden="true"
                              className="w-1.5 h-1.5 rounded-full bg-accent-blue shrink-0 mt-2"
                            />
                            <span>{bullet}</span>
                          </li>
                        ))}
                      </ul>
                    )}

                    {section.codeBadges && section.codeBadges.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-2 border-t border-border-subtle/65">
                        {section.codeBadges.map((item) => (
                          <code
                            key={item}
                            className="px-2.5 py-1 rounded-lg bg-canvas border border-border-subtle/80 font-mono text-[11px] text-text-main"
                          >
                            {item}
                          </code>
                        ))}
                      </div>
                    )}
                  </section>
                ))}
              </article>
            </div>

            {/* Footer matching DownloadCtaSection */}
            <footer
              data-testid="legal-footer"
              className="mt-16 border-t border-border-subtle/75 pt-6 flex flex-col gap-4 text-xs text-text-muted px-1"
            >
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
                <div className="flex items-center gap-3 flex-wrap justify-center sm:justify-start">
                  <ShowcaseLink
                    to={ROUTES.HOME}
                    className="flex items-center gap-1.5 font-semibold hover:opacity-85 transition-opacity"
                  >
                    <span className="text-text-main">Antigravity</span>
                    <span className="text-accent-blue">Toolbox</span>
                  </ShowcaseLink>
                  <span aria-hidden="true" className="text-border">
                    ·
                  </span>
                  <div className="flex items-center gap-3.5">
                    <ShowcaseLink
                      to={ROUTES.HOME}
                      className="hover:text-accent-blue transition-colors"
                    >
                      Showcase
                    </ShowcaseLink>
                    <ShowcaseLink
                      to={ROUTES.PRIVACY}
                      className={cn(
                        "hover:text-accent-blue transition-colors",
                        isPrivacy && "text-accent-blue font-semibold",
                      )}
                    >
                      Privacy Policy
                    </ShowcaseLink>
                    <ShowcaseLink
                      to={ROUTES.TERMS}
                      className={cn(
                        "hover:text-accent-blue transition-colors",
                        !isPrivacy && "text-accent-blue font-semibold",
                      )}
                    >
                      Terms &amp; Conditions
                    </ShowcaseLink>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5">
                  <div className="flex items-center gap-2">
                    <img
                      src="/developer-icon.png"
                      alt="Reetabrata Bhandari (@jimfleax)"
                      className="w-5 h-5 rounded-md border border-border-subtle object-cover shrink-0 bg-canvas"
                    />
                    <span className="font-medium text-text-main">
                      {LEGAL_META.developerName}
                    </span>
                    <span className="font-mono text-[11px] text-text-muted/85">
                      {LEGAL_META.developerHandle}
                    </span>
                  </div>
                  <span aria-hidden="true" className="text-border">
                    ·
                  </span>
                  <div className="flex items-center gap-4">
                    <a
                      href={LEGAL_META.portfolioUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="hover:text-accent-blue transition-colors"
                    >
                      Portfolio
                    </a>
                    <a
                      href="https://github.com/jimfleax"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="hover:text-accent-blue transition-colors"
                    >
                      GitHub
                    </a>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-center gap-1.5 text-text-muted/90">
                <span>Made with</span>
                <span
                  aria-hidden="true"
                  className="inline-flex items-center justify-center text-google-red"
                >
                  <Heart className="h-3.5 w-3.5 fill-current" />
                </span>
                <span className="sr-only">love</span>
              </div>
            </footer>
          </section>
        </main>
      </DotGrid>
    </div>
  );
});
