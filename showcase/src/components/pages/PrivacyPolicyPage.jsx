import * as React from "react";
import { Database } from "lucide-react";
import { LegalPageLayout } from "../legal/LegalPageLayout.jsx";
import {
  PRIVACY_AT_A_GLANCE,
  PRIVACY_DATA_MATRIX,
  PRIVACY_SECTIONS,
} from "../../data/legalContent.js";
import { ROUTES } from "../../lib/router.jsx";

const DataInventoryMatrix = React.memo(function DataInventoryMatrix() {
  return (
    <section
      aria-labelledby="data-inventory-heading"
      data-testid="privacy-data-matrix"
      className="rounded-2xl border border-accent-blue-border/90 bg-white/90 backdrop-blur-md p-5 sm:p-7 shadow-2xs space-y-4"
    >
      <div className="flex items-center gap-2.5">
        <span className="inline-flex items-center justify-center h-7 w-7 rounded-lg bg-accent-blue-surface border border-accent-blue-border text-accent-blue shrink-0">
          <Database className="h-4 w-4" />
        </span>
        <div>
          <h2
            id="data-inventory-heading"
            className="text-lg font-bold tracking-tight text-text-main"
          >
            Data Collection &amp; Storage Matrix
          </h2>
          <p className="text-xs text-text-muted">
            Verified directly from the Antigravity Toolbox source code across
            all four runtime surfaces.
          </p>
        </div>
      </div>

      <div className="overflow-x-auto -mx-1 px-1">
        <table className="w-full text-left border-collapse text-xs sm:text-sm">
          <thead>
            <tr className="border-b border-border-subtle text-[11px] font-semibold uppercase tracking-wider text-text-muted">
              <th className="py-2.5 pr-4">Surface</th>
              <th className="py-2.5 pr-4">Data Accessed</th>
              <th className="py-2.5 pr-4">Where Stored</th>
              <th className="py-2.5">Network Transmission</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-subtle/70">
            {PRIVACY_DATA_MATRIX.map((row) => (
              <tr key={row.surface} className="align-top">
                <td className="py-3 pr-4 font-semibold text-text-main whitespace-nowrap">
                  {row.surface}
                </td>
                <td className="py-3 pr-4 text-text-muted leading-relaxed">
                  {row.dataAccessed}
                </td>
                <td className="py-3 pr-4 text-text-muted leading-relaxed">
                  {row.storageLocation}
                </td>
                <td className="py-3 text-text-muted leading-relaxed">
                  {row.transmission}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
});

export const PrivacyPolicyPage = React.memo(function PrivacyPolicyPage() {
  return (
    <LegalPageLayout
      testId="privacy-policy-page"
      activeRoute={ROUTES.PRIVACY}
      badgeLabel="Privacy Policy"
      title="Privacy Policy"
      subtitle="Antigravity Toolbox runs locally on your machine with zero developer telemetry. Below is an exact inventory of what stays on disk, what is stored in local loopback cookies, and what is shared with Google only when you opt into Google Sign-In or Drive backup."
      atAGlance={PRIVACY_AT_A_GLANCE}
      beforeSections={<DataInventoryMatrix />}
      sections={PRIVACY_SECTIONS}
    />
  );
});
