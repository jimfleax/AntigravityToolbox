import * as React from "react";
import { LegalPageLayout } from "../legal/LegalPageLayout.jsx";
import {
  TERMS_AT_A_GLANCE,
  TERMS_SECTIONS,
} from "../../data/legalContent.js";
import { ROUTES } from "../../lib/router.jsx";

export const TermsConditionsPage = React.memo(function TermsConditionsPage() {
  return (
    <LegalPageLayout
      testId="terms-conditions-page"
      activeRoute={ROUTES.TERMS}
      badgeLabel="Terms & Conditions · MIT License"
      title="Terms and Conditions"
      subtitle="These Terms govern your use of the Antigravity Toolbox showcase website and downloadable desktop/CLI releases, complementing your rights under the open-source MIT License."
      atAGlance={TERMS_AT_A_GLANCE}
      sections={TERMS_SECTIONS}
    />
  );
});
