import * as React from "react";
import { LazyMotion, MotionConfig, domMax } from "framer-motion";
import { HeroSection } from "./components/sections/HeroSection.jsx";
import { ArchitectureHubSection } from "./components/sections/ArchitectureHubSection.jsx";
import { CapabilitiesBento } from "./components/sections/CapabilitiesBento.jsx";
import { WorkflowCliSection } from "./components/sections/WorkflowCliSection.jsx";
import { DownloadCtaSection } from "./components/sections/DownloadCtaSection.jsx";
import { ChoreographyProvider } from "./components/ui/choreography-stage.jsx";
import { MagneticMetroRail } from "./components/ui/magnetic-metro-rail.jsx";
import { DotGrid } from "./components/ui/dot-grid.jsx";
import { PrivacyPolicyPage } from "./components/pages/PrivacyPolicyPage.jsx";
import { TermsConditionsPage } from "./components/pages/TermsConditionsPage.jsx";
import { ROUTES, useShowcaseRoute } from "./lib/router.jsx";

const ROUTE_TITLES = Object.freeze({
  [ROUTES.HOME]:
    "Antigravity Toolbox — Local Agent Session Hub & Transcript Explorer",
  [ROUTES.PRIVACY]: "Privacy Policy — Antigravity Toolbox",
  [ROUTES.TERMS]: "Terms and Conditions — Antigravity Toolbox",
});

function ShowcaseHome() {
  return (
    <ChoreographyProvider>
      <div className="min-h-screen bg-canvas text-text-main font-sans relative">
        <MagneticMetroRail />

        <DotGrid>
          <main>
            <HeroSection />
            <ArchitectureHubSection />
            <CapabilitiesBento />
            <WorkflowCliSection />
            <DownloadCtaSection />
          </main>
        </DotGrid>
      </div>
    </ChoreographyProvider>
  );
}

export function App() {
  const route = useShowcaseRoute();
  const isLegalRoute = route === ROUTES.PRIVACY || route === ROUTES.TERMS;

  React.useLayoutEffect(() => {
    if (typeof document !== "undefined") {
      document.title = ROUTE_TITLES[route] || ROUTE_TITLES[ROUTES.HOME];
      document.documentElement.dataset.page = isLegalRoute
        ? "legal"
        : "showcase";
    }
    if (typeof window !== "undefined") {
      if (window.location.hash) {
        const target = document.getElementById(
          window.location.hash.slice(1),
        );
        if (target && typeof target.scrollIntoView === "function") {
          target.scrollIntoView({ behavior: "auto" });
          return;
        }
      }
      window.scrollTo?.({ top: 0, behavior: "auto" });
    }
  }, [isLegalRoute, route]);

  let page = <ShowcaseHome />;
  if (route === ROUTES.PRIVACY) {
    page = <PrivacyPolicyPage />;
  } else if (route === ROUTES.TERMS) {
    page = <TermsConditionsPage />;
  }

  return (
    <LazyMotion features={domMax}>
      <MotionConfig reducedMotion="user">{page}</MotionConfig>
    </LazyMotion>
  );
}

export default App;
