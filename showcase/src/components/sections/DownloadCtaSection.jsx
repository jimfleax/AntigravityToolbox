import * as React from "react";
import { m } from "framer-motion";
import {
  Download,
  Github,
  Heart,
  ArrowUpRight,
  Monitor,
  Package,
} from "lucide-react";
import { Button } from "../ui/button.jsx";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "../ui/dialog.jsx";
import { AuroraBackground } from "../ui/aurora-background.jsx";
import { ChoreoAnchor, useStageSection } from "../ui/choreography-stage.jsx";
import { SectionReveal } from "../ui/section-reveal.jsx";
import { cn } from "../../lib/utils.js";
import { ROUTES, ShowcaseLink } from "../../lib/router.jsx";
import { EASE_OUT_EXPO, ZERO_DURATION } from "../../lib/motion.js";

const RELEASES_URL =
  "https://github.com/jimfleax/AntigravityToolbox/releases";
const RELEASE_DOWNLOAD_BASE_URL = `${RELEASES_URL}/download/v1.0.0`;
const REPO_URL = "https://github.com/jimfleax/AntigravityToolbox";
const DEVELOPER_PORTFOLIO_URL = "https://jimfleax.in";
const DEVELOPER_GITHUB_URL = "https://github.com/jimfleax";

function buildDownloadHref(filename) {
  return `${RELEASE_DOWNLOAD_BASE_URL}/${encodeURIComponent(filename.replace(/\s+/g, "."))}`;
}

const OS_DOWNLOADS = [
  {
    id: "linux",
    os: "Linux",
    formats: "AppImage · .deb · .rpm · .tar.gz",
    description: "x86_64 & amd64 packages ready for every major distribution.",
    files: [
      {
        id: "linux-appimage",
        format: "AppImage",
        title: "Portable AppImage",
        filename: "antigravity-toolbox-1.0.0-x86_64.AppImage",
        arch: "x86_64",
        size: "140.0 MB",
        note: "Single executable binary — run directly with chmod +x.",
        recommended: true,
      },
      {
        id: "linux-deb",
        format: ".deb",
        title: "Debian / Ubuntu Package",
        filename: "antigravity-toolbox_1.0.0_amd64.deb",
        arch: "amd64",
        size: "114.9 MB",
        note: "Install via apt or dpkg on Debian, Ubuntu, and Pop!_OS.",
      },
      {
        id: "linux-rpm",
        format: ".rpm",
        title: "Fedora / RHEL Package",
        filename: "antigravity-toolbox-1.0.0.x86_64.rpm",
        arch: "x86_64",
        size: "101.9 MB",
        note: "Install via dnf or rpm on Fedora, RHEL, and openSUSE.",
      },
      {
        id: "linux-targz",
        format: ".tar.gz",
        title: "Compressed Archive",
        filename: "antigravity-toolbox-1.0.0.tar.gz",
        arch: "x86_64",
        size: "143.3 MB",
        note: "Portable tarball archive for custom installs and scripts.",
      },
    ],
  },
  {
    id: "macos",
    os: "macOS",
    formats: "App Bundle · arm64 & x64 .zip",
    description:
      "Pre-packaged macOS desktop application archives for Apple Silicon and Intel.",
    files: [
      {
        id: "macos-arm64-zip",
        format: ".zip",
        title: "Apple Silicon Application Bundle",
        filename: "Antigravity Toolbox-1.0.0-arm64-mac.zip",
        arch: "arm64",
        size: "141.3 MB",
        note: "For M-series Macs — unzip and drag Antigravity Toolbox.app into Applications.",
        recommended: true,
      },
      {
        id: "macos-zip",
        format: ".zip",
        title: "Intel Application Bundle",
        filename: "Antigravity Toolbox-1.0.0-mac.zip",
        arch: "x64",
        size: "145.2 MB",
        note: "For Intel Macs — unzip and drag Antigravity Toolbox.app into Applications.",
      },
    ],
  },
  {
    id: "windows",
    os: "Windows",
    formats: "Portable .exe · .zip",
    description: "64-bit standalone executable and unpacked archive builds.",
    files: [
      {
        id: "windows-exe",
        format: ".exe",
        title: "Portable Executable",
        filename: "Antigravity Toolbox-Portable-1.0.0-x64.exe",
        arch: "x64",
        size: "120.6 MB",
        note: "Zero-install executable — launch directly from anywhere.",
        recommended: true,
      },
      {
        id: "windows-zip",
        format: ".zip",
        title: "Windows Archive",
        filename: "Antigravity Toolbox-1.0.0-win.zip",
        arch: "x64",
        size: "175.4 MB",
        note: "Extracted application directory packaged as a zip archive.",
      },
    ],
  },
];

const OS_TABS = [
  { id: "linux", label: "Linux" },
  { id: "macos", label: "macOS" },
  { id: "windows", label: "Windows" },
  { id: "all", label: "All Files" },
];

const ALL_RELEASE_FILES = OS_DOWNLOADS.flatMap((group) =>
  group.files.map((file) => ({ ...file, osLabel: group.os })),
);

const OS_CARD_INITIAL = { opacity: 0, y: 18, scale: 0.96 };
const OS_CARD_SETTLED = { opacity: 1, y: 0, scale: 1 };
const CTA_INITIAL = { opacity: 0, y: 12 };
const CTA_SETTLED = { opacity: 1, y: 0 };
const CTA_TRANSITION = { duration: 0.22, delay: 0.12, ease: EASE_OUT_EXPO };
const FOOTER_INITIAL = { opacity: 0 };
const FOOTER_SETTLED = { opacity: 1 };
const FOOTER_TRANSITION = { duration: 0.22, delay: 0.18 };
const HEART_PULSE_ANIMATE = { scale: [1, 1.24, 1, 1.18, 1] };
const HEART_IDLE = { scale: 1 };
const HEART_PULSE_TRANSITION = {
  duration: 1.4,
  times: [0, 0.16, 0.32, 0.48, 1],
  ease: "easeInOut",
  repeat: Infinity,
  repeatDelay: 0.4,
};

/**
 * Section 5: The Antigravity emblem glides centered and grows back to 108px
 * first; only after it settles do the headline, OS cards, CTAs, and footer reveal.
 */
export const DownloadCtaSection = React.memo(function DownloadCtaSection() {
  const { sectionRef, settled, isVisible, prefersReducedMotion } =
    useStageSection(4);
  const [selectedOs, setSelectedOs] = React.useState(null);

  const activeOsGroup = React.useMemo(
    () => OS_DOWNLOADS.find((group) => group.id === selectedOs) ?? null,
    [selectedOs],
  );

  const visibleFiles = React.useMemo(() => {
    if (!selectedOs) return [];
    if (selectedOs === "all") return ALL_RELEASE_FILES;
    return (activeOsGroup?.files ?? []).map((file) => ({
      ...file,
      osLabel: activeOsGroup?.os,
    }));
  }, [activeOsGroup, selectedOs]);

  const shouldBeatHeart = isVisible && settled && !prefersReducedMotion;

  return (
    <section
      id="download"
      ref={sectionRef}
      data-testid="download-cta-section"
      data-stage-settled={settled ? "true" : "false"}
      className="relative snap-end md:snap-always px-4 sm:px-6 pt-20 sm:pt-28 pb-24 sm:pb-28"
    >
      <AuroraBackground
        variant="cta"
        active={isVisible && !prefersReducedMotion}
        className="z-0"
      />

      <div className="max-w-5xl mx-auto relative z-10 space-y-16">
        <div className="flex flex-col items-center text-center">
          {/* Soft radial cushion wrapping the grown centered emblem + CTA headline */}
          <div className="w-full max-w-2xl mx-auto px-4 py-6 bg-[radial-gradient(ellipse_at_center,rgba(245,248,254,0.88)_30%,transparent_76%)] flex flex-col items-center">
            <div className="relative flex items-center justify-center mb-10">
              <ChoreoAnchor stage={4} size={108} showShadow />
            </div>

            <SectionReveal settled={settled}>
              <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-text-main">
                Take Control of Your Agent History
              </h2>
              <p className="mt-3 max-w-lg mx-auto text-sm sm:text-base text-text-muted leading-relaxed">
                Download the desktop app for your OS or inspect the open-source
                codebase on GitHub.
              </p>
            </SectionReveal>
          </div>

          <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-4 w-full">
            {OS_DOWNLOADS.map((item, idx) => (
              <m.button
                key={item.id}
                type="button"
                data-testid={`os-download-card-${item.id}`}
                onClick={() => setSelectedOs(item.id)}
                initial={prefersReducedMotion ? false : OS_CARD_INITIAL}
                animate={settled ? OS_CARD_SETTLED : OS_CARD_INITIAL}
                transition={{
                  type: "spring",
                  stiffness: 270,
                  damping: 23,
                  delay: prefersReducedMotion ? 0 : 0.04 + idx * 0.04,
                }}
                className="group rounded-xl border border-accent-blue-border/90 bg-white/85 backdrop-blur-md hover:bg-white hover:border-google-blue p-5 text-left transition-colors shadow-xs hover:shadow-md cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-blue"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-text-main group-hover:text-accent-blue transition-colors">
                      {item.os}
                    </span>
                    <span className="text-[11px] font-mono text-text-muted/80 px-1.5 py-0.5 rounded bg-canvas border border-border-subtle/70">
                      {item.files.length}{" "}
                      {item.files.length === 1 ? "file" : "files"}
                    </span>
                  </div>
                  <Download className="h-4 w-4 text-accent-blue transition-transform duration-200 group-hover:translate-y-0.5" />
                </div>
                <p className="text-xs font-mono text-text-muted mt-1.5">
                  {item.formats}
                </p>
              </m.button>
            ))}
          </div>

          <m.div
            initial={prefersReducedMotion ? false : CTA_INITIAL}
            animate={settled ? CTA_SETTLED : CTA_INITIAL}
            transition={prefersReducedMotion ? ZERO_DURATION : CTA_TRANSITION}
            className="mt-8 flex flex-wrap items-center justify-center gap-3.5"
          >
            <Button
              type="button"
              size="lg"
              onClick={() => setSelectedOs("all")}
              className="gap-2 rounded-xl"
            >
              <Download className="h-4 w-4" />
              <span>Browse All Releases</span>
            </Button>
            <Button
              asChild
              variant="outline"
              size="lg"
              className="gap-2 rounded-xl bg-white/85 backdrop-blur-md"
            >
              <a href={REPO_URL} target="_blank" rel="noopener noreferrer">
                <Github className="h-4 w-4" />
                <span>View Source on GitHub</span>
              </a>
            </Button>
          </m.div>
        </div>

        <m.footer
          data-testid="showcase-footer"
          initial={prefersReducedMotion ? false : FOOTER_INITIAL}
          animate={settled ? FOOTER_SETTLED : FOOTER_INITIAL}
          transition={prefersReducedMotion ? ZERO_DURATION : FOOTER_TRANSITION}
          className="border-t border-border-subtle/75 pt-6 flex flex-col gap-4 text-xs text-text-muted px-1"
        >
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-3 gap-y-1.5">
              <div className="flex items-center gap-1.5 font-semibold">
                <span className="text-text-main">Antigravity</span>
                <span className="text-accent-blue">Toolbox</span>
              </div>
              <span aria-hidden="true" className="text-border">
                ·
              </span>
              <nav
                aria-label="Legal policies"
                className="flex items-center gap-3.5"
              >
                <ShowcaseLink
                  to={ROUTES.PRIVACY}
                  className="hover:text-accent-blue transition-colors"
                >
                  Privacy Policy
                </ShowcaseLink>
                <ShowcaseLink
                  to={ROUTES.TERMS}
                  className="hover:text-accent-blue transition-colors"
                >
                  Terms &amp; Conditions
                </ShowcaseLink>
              </nav>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5">
              <div className="flex items-center gap-2">
                <img
                  src="/developer-icon.png"
                  alt="Reetabrata Bhandari (@jimfleax)"
                  className="w-5 h-5 rounded-md border border-border-subtle object-cover shrink-0 bg-canvas"
                />
                <span className="font-medium text-text-main">
                  Reetabrata Bhandari
                </span>
                <span className="font-mono text-[11px] text-text-muted/85">
                  @jimfleax
                </span>
              </div>
              <span aria-hidden="true" className="text-border">
                ·
              </span>
              <div className="flex items-center gap-4">
                <a
                  href={DEVELOPER_PORTFOLIO_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-accent-blue transition-colors"
                >
                  Portfolio
                </a>
                <a
                  href={DEVELOPER_GITHUB_URL}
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
            <m.span
              aria-hidden="true"
              data-testid="beating-heart-icon"
              animate={shouldBeatHeart ? HEART_PULSE_ANIMATE : HEART_IDLE}
              transition={
                shouldBeatHeart ? HEART_PULSE_TRANSITION : ZERO_DURATION
              }
              className="inline-flex items-center justify-center text-google-red"
            >
              <Heart className="h-3.5 w-3.5 fill-current" />
            </m.span>
            <span className="sr-only">love</span>
          </div>
        </m.footer>
      </div>

      <Dialog
        open={selectedOs !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedOs(null);
        }}
      >
        <DialogContent
          data-testid="download-files-modal"
          className="max-w-3xl sm:max-w-4xl p-0 gap-0 flex flex-col max-h-[88vh] overflow-hidden border-border-subtle/90 bg-white/95 backdrop-blur-xl shadow-2xl rounded-2xl"
        >
          <DialogHeader className="px-6 pt-6 pb-5 border-b border-border-subtle/75 bg-gradient-to-b from-canvas/85 to-white shrink-0">
            <div className="flex items-center gap-2 text-[11px] font-mono text-accent-blue">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-accent-blue/10 border border-accent-blue-border/70 px-2.5 py-0.5 font-semibold">
                <Monitor className="h-3 w-3" />
                <span>v1.0.0 · Desktop Builds</span>
              </span>
            </div>

            <DialogTitle className="mt-2.5 text-xl sm:text-2xl font-bold tracking-tight text-text-main">
              {selectedOs === "all"
                ? "All Desktop Release Packages"
                : `Download for ${activeOsGroup?.os ?? ""}`}
            </DialogTitle>
            <DialogDescription className="text-xs sm:text-sm text-text-muted">
              {selectedOs === "all"
                ? "Direct desktop builds verified and packaged for Linux, macOS, and Windows."
                : activeOsGroup?.description}
            </DialogDescription>

            <div
              role="tablist"
              aria-label="Target operating system"
              className="mt-4 inline-flex flex-wrap items-center gap-1.5 rounded-xl bg-canvas/90 p-1 border border-border-subtle/80 self-start"
            >
              {OS_TABS.map((tab) => {
                const isSelected = selectedOs === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    data-testid={`modal-os-tab-${tab.id}`}
                    onClick={() => setSelectedOs(tab.id)}
                    className={cn(
                      "px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-blue",
                      isSelected
                        ? "bg-white text-accent-blue shadow-2xs border border-accent-blue-border/70"
                        : "text-text-muted hover:text-text-main border border-transparent",
                    )}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </DialogHeader>

          <div className="p-6 overflow-y-auto bg-canvas/40 flex-1">
            <div
              className={cn(
                "grid gap-3.5",
                visibleFiles.length === 1
                  ? "grid-cols-1 max-w-xl mx-auto"
                  : "grid-cols-1 sm:grid-cols-2",
              )}
            >
              {visibleFiles.map((file) => (
                <article
                  key={file.id}
                  data-testid={`download-file-card-${file.id}`}
                  className="group flex flex-col justify-between gap-4 rounded-xl border border-border-subtle/90 bg-white p-5 transition-all duration-200 hover:border-google-blue/70 hover:shadow-[0_12px_28px_-14px_rgba(26,115,232,0.22)]"
                >
                  <div className="space-y-3 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 rounded-md bg-accent-blue/8 border border-accent-blue-border/65 px-2 py-0.5 font-mono text-[11px] font-semibold text-accent-blue">
                          <Package className="h-3 w-3" />
                          <span>{file.format}</span>
                        </span>
                        <span className="font-mono text-[11px] text-text-muted px-1.5 py-0.5 rounded bg-canvas border border-border-subtle/60">
                          {file.arch}
                        </span>
                        {selectedOs === "all" && file.osLabel && (
                          <span className="text-[11px] font-medium text-text-muted px-1.5 py-0.5 rounded bg-canvas/80">
                            {file.osLabel}
                          </span>
                        )}
                      </div>
                      <span className="font-mono text-xs font-medium text-text-muted tabular-nums shrink-0">
                        {file.size}
                      </span>
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-sm font-semibold text-text-main tracking-tight">
                          {file.title}
                        </h3>
                        {file.recommended && (
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-presence-active shrink-0">
                            Recommended
                          </span>
                        )}
                      </div>
                      <p className="mt-2 rounded-lg border border-border-subtle/75 bg-canvas/75 px-2.5 py-1.5 font-mono text-[11.5px] text-text-main/85 break-all select-all">
                        {file.filename}
                      </p>
                      <p className="mt-2 text-xs text-text-muted leading-relaxed">
                        {file.note}
                      </p>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-border-subtle/65">
                    <a
                      href={buildDownloadHref(file.filename)}
                      download={file.filename}
                      aria-label={`Download ${file.filename}`}
                      className={cn(
                        "inline-flex w-full items-center justify-between rounded-lg px-3.5 py-2 text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-blue",
                        file.recommended
                          ? "bg-accent-blue text-white hover:bg-accent-blue-hover shadow-2xs"
                          : "bg-canvas/75 text-text-main border border-border-subtle hover:border-google-blue hover:bg-white hover:text-accent-blue",
                      )}
                    >
                      <span className="inline-flex items-center gap-2">
                        <Download className="h-3.5 w-3.5" />
                        <span>Download</span>
                      </span>
                      <span className="font-mono text-[11px] opacity-85 tabular-nums">
                        {file.size}
                      </span>
                    </a>
                  </div>
                </article>
              ))}
            </div>
          </div>

          <div className="px-6 py-3.5 border-t border-border-subtle/75 bg-white flex flex-wrap items-center justify-between gap-3 text-xs text-text-muted shrink-0">
            <span className="font-mono text-[11px]">
              Direct packages hosted on GitHub Releases (v1.0.0)
            </span>
            <a
              href={RELEASES_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium text-text-muted hover:text-accent-blue transition-colors"
            >
              <span>GitHub Releases</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </a>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
});
