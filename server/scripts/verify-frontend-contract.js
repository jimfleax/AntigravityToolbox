#!/usr/bin/env node

/**
 * verify-frontend-contract.js
 *
 * Audits the frontend codebase (client/src) to ensure that all 11 backend endpoints
 * and their corresponding API functions are actively implemented and consumed in UI components.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, "../..");
const clientSrcDir = path.join(rootDir, "client", "src");

const REQUIRED_ENDPOINTS = [
  {
    name: "Full-Text Search",
    endpoint: "/api/search",
    method: "GET",
    apiFile: "api/search.js",
    apiFunction: "searchConversations",
    uiUsages: ["components/modals/SearchModal.jsx"],
  },
  {
    name: "Conversation Stats",
    endpoint: "/api/conversations/stats",
    method: "GET",
    apiFile: "api/conversations.js",
    apiFunction: "fetchStats",
    uiUsages: ["components/layout/Sidebar.jsx", "pages/HomePage.jsx"],
  },
  {
    name: "Conversation Tree",
    endpoint: "/api/conversations/:id/tree",
    method: "GET",
    apiFile: "api/conversations.js",
    apiFunction: "fetchTree",
    uiUsages: ["pages/TranscriptPage.jsx"],
  },
  {
    name: "Conversation Transcript",
    endpoint: "/api/conversations/:id/transcript",
    method: "GET",
    apiFile: "api/transcript.js",
    apiFunction: "fetchTranscript",
    uiUsages: ["pages/TranscriptPage.jsx"],
  },
  {
    name: "Conversation Artifacts",
    endpoint: "/api/conversations/:id/artifacts",
    method: "GET",
    apiFile: "api/transcript.js",
    apiFunction: "fetchArtifacts",
    uiUsages: ["pages/TranscriptPage.jsx"],
  },
  {
    name: "Export Conversation",
    endpoint: "/api/conversations/:id/export",
    method: "GET",
    apiFile: "api/operations.js",
    apiFunction: "getExportUrl",
    uiUsages: ["pages/TranscriptPage.jsx"],
  },
  {
    name: "Get Single Conversation",
    endpoint: "/api/conversations/:id",
    method: "GET",
    apiFile: "api/conversations.js",
    apiFunction: "fetchConversation",
    uiUsages: ["pages/TranscriptPage.jsx"],
  },
  {
    name: "Launch Conversation in Terminal",
    endpoint: "/api/conversations/:id/launch",
    method: "POST",
    apiFile: "api/operations.js",
    apiFunction: "launchConversation",
    uiUsages: ["pages/ConversationsPage.jsx", "pages/TranscriptPage.jsx"],
  },
  {
    name: "Delete Conversation",
    endpoint: "/api/conversations/:id",
    method: "DELETE",
    apiFile: "api/operations.js",
    apiFunction: "deleteConversation",
    uiUsages: ["components/modals/DeleteModal.jsx"],
  },
  {
    name: "List Conversations",
    endpoint: "/api/conversations",
    method: "GET",
    apiFile: "api/conversations.js",
    apiFunction: "fetchConversations",
    uiUsages: ["pages/HomePage.jsx", "pages/ConversationsPage.jsx"],
  },
  {
    name: "List Projects",
    endpoint: "/api/projects",
    method: "GET",
    apiFile: "api/projects.js",
    apiFunction: "fetchProjects",
    uiUsages: ["components/projects/ProjectsView.jsx"],
  },
];

function runVerification() {
  console.log("=".repeat(70));
  console.log("ANTIGRAVITY FRONTEND API CONTRACT & USAGE VERIFIER");
  console.log(`Auditing workspace client source: ${clientSrcDir}`);
  console.log("=".repeat(70));

  let passedCount = 0;
  const failures = [];

  for (const item of REQUIRED_ENDPOINTS) {
    const apiFilePath = path.join(clientSrcDir, item.apiFile);
    if (!fs.existsSync(apiFilePath)) {
      failures.push(
        `[MISSING API FILE] ${item.apiFile} does not exist for endpoint ${item.endpoint}`,
      );
      continue;
    }

    const apiContent = fs.readFileSync(apiFilePath, "utf8");
    if (!apiContent.includes(item.apiFunction)) {
      failures.push(
        `[MISSING FUNCTION] ${item.apiFunction} not exported in ${item.apiFile}`,
      );
      continue;
    }

    // Check UI usage
    let wiredInUI = false;
    for (const uiRelative of item.uiUsages) {
      const uiPath = path.join(clientSrcDir, uiRelative);
      if (fs.existsSync(uiPath)) {
        const uiContent = fs.readFileSync(uiPath, "utf8");
        if (uiContent.includes(item.apiFunction)) {
          wiredInUI = true;
          break;
        }
      }
    }

    if (!wiredInUI) {
      failures.push(
        `[NOT WIRED IN UI] ${item.apiFunction} (${item.endpoint}) not used in expected UI components: ${item.uiUsages.join(", ")}`,
      );
      continue;
    }

    console.log(
      `[PASS] [${item.method.padEnd(6)}] ${item.endpoint.padEnd(34)} -> ${item.apiFunction} (wired)`,
    );
    passedCount++;
  }

  console.log("-".repeat(70));
  console.log(
    `Results: ${passedCount} / ${REQUIRED_ENDPOINTS.length} endpoints actively wired in frontend.`,
  );

  if (failures.length > 0) {
    console.error("\nFAILURES ENCOUNTERED:");
    for (const f of failures) {
      console.error(`  [FAIL] ${f}`);
    }
    process.exit(1);
  } else {
    console.log("\nContract Verification: ALL 11 ENDPOINTS PASS 100%!\n");
    process.exit(0);
  }
}

runVerification();
